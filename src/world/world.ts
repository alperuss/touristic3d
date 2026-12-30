/** Streams the city around the traveller: blocks from the workers, cells through the renderer layers, with levels of detail. */
import * as THREE from 'three';
import { CELLS, CELL_Z, GRID, type AreaDef, type BlockData, type CellData, type NetBlock, type Quality } from '../contracts';
import { Terrain } from '../geo/dem';
import { Frame, keyTile, tileKey } from '../geo/frame';
import type { SourceDef } from '../geo/worker';
import { device } from '../app/device';
import { BLOCK_Z } from '../contracts';
import { BlockPool } from './blocks';
import type { FrameInfo, TileLayer } from './layer';
import { Obstacles } from './obstacles';

export interface Focus { x: number; z: number; r: number /* blocks touching this circle are needed */; w: number /* lower = more urgent */ }
interface LayerState { lod: number; obj: THREE.Object3D | null; busy: boolean; want: number }
interface CellState { data: CellData; group: THREE.Group; layers: LayerState[]; block: number; dist: number; box: THREE.Box3 }
export interface BlockHooks { add?(b: BlockData): void; remove?(key: number): void; nets?(n: NetBlock): void }

const RADIUS: Record<Quality, number> = { low: 700, medium: 1100, high: 1600, ultra: 2300 };
const KEEP: Record<Quality, number> = { low: 9, medium: 14, high: 22, ultra: 34 };
const HOLD = 30000; // ms: planning a trip reads the houses round every station, also where nobody looks
const LODK: Record<Quality, number> = { low: 0.55, medium: 0.8, high: 1, ultra: 1.35 };

export class World {
  readonly group = new THREE.Group(); readonly frame: Frame; readonly terrain: Terrain; readonly obstacles = new Obstacles(); readonly pool: BlockPool; quality: Quality;
  private blocks = new Map<number, { data: BlockData; used: number; held: number /* somebody asked for it: not dropped before this time */ }>(); private cells = new Map<number, CellState>(); private netKeys = new Set<number>(); private failed = new Map<number, { t: number; n: number }>(); // blocks that could not be loaded: asked for again after a growing pause
  private focus: Focus[] = []; private clock = 0; private stamp = 0; private inflight = 0; private frustum = new THREE.Frustum(); private pv = new THREE.Matrix4(); private look = new THREE.Vector3();

  constructor(readonly area: AreaDef, source: SourceDef, private layers: TileLayer[], private hooks: BlockHooks, quality: Quality) {
    this.quality = quality; this.frame = new Frame(area); this.terrain = new Terrain(this.frame); this.pool = new BlockPool(area, source); this.group.name = 'world'; window.addEventListener('online', this.back);
  }
  /** the line is back: no need to wait for the pauses */
  private back = () => { this.failed.clear(); };
  /** when a block or its streets last failed to arrive */ failedAt = -1;
  private fail(k: number, e: unknown) { this.failedAt = performance.now(); console.warn('block', k, e instanceof Error ? e.message : e); this.failed.set(k, { t: performance.now(), n: (this.failed.get(k)?.n ?? 0) + 1 }); }
  private asked = new Set<number>();
  private resting(k: number) { const f = this.failed.get(k); return !!f && performance.now() - f.t < Math.min(180000, 12000 * 2 ** f.n); }
  get radius() { return RADIUS[this.quality]; }
  /** a block of a dense quarter takes some seventy megabytes with all its geometry */
  private get keep() { const n = KEEP[this.quality]; return device.lean ? Math.min(n, 6) : n; }
  has(key: number) { return this.blocks.has(key); }
  blocksAround(x: number, z: number, r: number) { const k = this.frame.tilesAround(BLOCK_Z, x, z, r); return this.only ? k.filter(this.only) : k; }
  /** set when the map ends somewhere (packed cities): no other blocks are asked for */
  only: ((key: number) => boolean) | null = null;

  /** street networks only, much cheaper than the full block; resolves when everything around the points is there */
  async needNets(points: { x: number; z: number; r: number }[], progress?: (done: number, all: number) => void): Promise<void> {
    const keys = [...new Set(points.flatMap((p) => this.blocksAround(p.x, p.z, p.r)))].filter((k) => !this.netKeys.has(k)); let n = 0; progress?.(0, keys.length);
    await Promise.all(keys.map(async (k) => { try { this.addNets(await this.pool.nets(k, -5)); } catch (e) { this.failedAt = performance.now(); console.warn('nets', k, e); } progress?.(++n, keys.length); }));
  }
  /** full blocks; used for the first view and before a journey starts */
  async needBlocks(keys: number[], progress?: (done: number, all: number) => void): Promise<void> {
    const list = [...new Set(keys)].filter((k) => { const b = this.blocks.get(k); if (b) b.held = performance.now() + HOLD; return !b; }); let n = 0; progress?.(0, list.length); for (const k of list) this.awaited.set(k, (this.awaited.get(k) ?? 0) + 1);
    await Promise.all(list.map(async (k, i) => { try { this.addBlock(await this.pool.block(k, -2 + i * 0.01)); } catch (e) { this.fail(k, e); } const w = this.awaited.get(k)! - 1; if (w) this.awaited.set(k, w); else this.awaited.delete(k); progress?.(++n, list.length); }));
  }
  private awaited = new Map<number, number>(); // somebody waits for these, wherever the camera looks
  private addNets(n: NetBlock) { if (this.netKeys.has(n.key)) return; this.netKeys.add(n.key); this.hooks.nets?.(n); }

  private addBlock(b: BlockData) {
    if (this.blocks.has(b.key)) return; this.blocks.set(b.key, { data: b, used: ++this.stamp, held: this.awaited.has(b.key) ? performance.now() + HOLD : 0 });
    const [bx, by] = keyTile(BLOCK_Z, b.key), n = CELLS * GRID + 1, h = new Float32Array(n * n), g = GRID + 1;
    for (const c of b.cells) {
      const [cx, cy] = keyTile(CELL_Z, c.key), ox = (cx - bx * CELLS) * GRID, oz = (cy - by * CELLS) * GRID;
      for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) h[(oz + j) * n + ox + i] = c.height[j * g + i];
      let lo = Infinity, hi = -Infinity; for (const y of c.height) { if (y < lo) lo = y; if (y > hi) hi = y; }
      const group = new THREE.Group(); group.name = `cell ${c.key}`; group.visible = false; this.group.add(group);
      this.cells.set(c.key, { data: c, group, block: b.key, dist: Infinity, layers: this.layers.map(() => ({ lod: -1, obj: null, busy: false, want: -1 })), box: new THREE.Box3(new THREE.Vector3(c.cx - c.w / 2 - 20, lo - 15, c.cz - c.d / 2 - 20), new THREE.Vector3(c.cx + c.w / 2 + 20, hi + 330, c.cz + c.d / 2 + 20)) });
      this.obstacles.add(c);
    }
    this.terrain.add(b.key, this.frame.rect(BLOCK_Z, bx, by), h); this.addNets(b.nets); this.hooks.add?.(b);
  }
  private dropBlock(key: number) {
    const b = this.blocks.get(key); if (!b) return; this.blocks.delete(key); this.hooks.remove?.(key);
    for (const c of b.data.cells) { const s = this.cells.get(c.key); if (!s) continue; s.layers.forEach((l, i) => { if (l.obj) this.layers[i].release(l.obj); l.obj = null; l.want = -2; }); this.group.remove(s.group); this.cells.delete(c.key); this.obstacles.remove(c.key); }
  }

  setFocus(list: Focus[]) { this.focus = list; }

  update(f: FrameInfo) {
    this.clock -= f.dt; const cam = f.camera.position;
    if (this.clock <= 0) { this.clock = 0.35; this.plan(f); }
    // lod choice and culling per frame; the build queue is worked off a few cells at a time, nearest first
    this.pv.multiplyMatrices(f.camera.projectionMatrix, f.camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.pv, f.camera.coordinateSystem, f.camera.reversedDepth);
    const k = LODK[this.quality], todo: { s: CellState; i: number; prio: number }[] = [];
    for (const s of this.cells.values()) {
      const c = s.data, dx = Math.max(Math.abs(cam.x - c.cx) - c.w / 2, 0), dz = Math.max(Math.abs(cam.z - c.cz) - c.d / 2, 0), dy = Math.max(cam.y - (this.terrain.at(c.cx, c.cz) + 25), 0); s.dist = Math.hypot(dx, dz, dy);
      s.group.visible = !f.underground && this.frustum.intersectsBox(s.box);
      this.layers.forEach((L, i) => {
        const l = s.layers[i]; let want = L.lods.length;
        for (let q = 0; q < L.lods.length; q++) { const r = L.lods[q].radius * k * (l.lod === q ? 1.15 : 1); if (s.dist <= r) { want = q; break; } }
        if (want >= L.lods.length) { if (l.obj && !l.busy) { s.group.remove(l.obj); L.release(l.obj); l.obj = null; l.lod = -1; } l.want = -1; return; }
        l.want = want; if (l.lod !== want && !l.busy) todo.push({ s, i, prio: s.dist + (s.group.visible ? 0 : 400) + (l.obj ? 250 : 0) + i * 3 });
      });
    }
    todo.sort((a, b) => a.prio - b.prio); const room = (this.quality === 'low' ? 3 : 6) - this.inflight; for (const t of todo.slice(0, Math.max(0, room))) void this.make(t.s, t.i);
    for (const L of this.layers) L.update?.(f);
  }
  /** number of cell parts that are still missing near the camera; 0 = the picture is complete */
  get missing() { let n = 0; for (const s of this.cells.values()) if (s.dist < 700) for (const l of s.layers) if (l.want >= 0 && !l.obj && l.lod !== l.want) n++; return n; }

  /** the same for the cells around a point */
  missingAt(x: number, z: number, r: number) { let n = 0; for (const s of this.cells.values()) { const c = s.data; if (Math.abs(x - c.cx) - c.w / 2 > r || Math.abs(z - c.cz) - c.d / 2 > r) continue; for (const l of s.layers) if (l.want >= 0 && !l.obj && l.lod !== l.want) n++; } return n; }

  private async make(s: CellState, i: number) {
    const L = this.layers[i], l = s.layers[i], lod = l.want; l.busy = true; this.inflight++;
    let obj: THREE.Object3D | null = null; try { obj = await L.build(s.data, lod); } catch (e) { console.warn(L.name, s.data.key, e); }
    this.inflight--; l.busy = false;
    if (!this.cells.has(s.data.key) || l.want === -2) { if (obj) L.release(obj); return; }
    if (l.obj) { s.group.remove(l.obj); L.release(l.obj); } l.obj = obj; l.lod = lod; if (obj) s.group.add(obj);
  }

  /** the graphics card lost everything: parts whose arrays were freed after the upload are built again */
  renew() { for (const s of this.cells.values()) s.layers.forEach((l, i) => { if (l.obj) { s.group.remove(l.obj); this.layers[i].release(l.obj); l.obj = null; } l.lod = -1; }); for (const b of this.blocks.values()) { this.hooks.remove?.(b.data.key); this.hooks.add?.(b.data); } }

  private plan(f: FrameInfo) {
    const want = new Map<number, number>();
    for (const p of [{ x: f.focus.x, z: f.focus.z, r: this.radius, w: 0 }, ...this.focus]) for (const k of this.blocksAround(p.x, p.z, p.r)) {
      const [tx, ty] = keyTile(BLOCK_Z, k), q = this.frame.rect(BLOCK_Z, tx, ty), d = Math.hypot(Math.max(q.x0 - p.x, 0, p.x - q.x1), Math.max(q.z0 - p.z, 0, p.z - q.z1)), v = p.w * 1000 + d; if (v < (want.get(k) ?? Infinity)) want.set(k, v);
    }
    const list = [...want].sort((a, b) => a[1] - b[1]).slice(0, this.keep), keep = new Set(list.map((l) => l[0]));
    // what lies behind the camera comes last: the first look at a city shall be complete soon
    const c = f.camera.position, q = f.camera.getWorldDirection(this.look); for (const [k] of list) { const [tx, ty] = keyTile(BLOCK_Z, k), r = this.frame.rect(BLOCK_Z, tx, ty), v = want.get(k)!; if (v > 0 && v < 1000 && Math.max((r.x0 - c.x) * q.x, (r.x1 - c.x) * q.x) + Math.max((r.z0 - c.z) * q.z, (r.z1 - c.z) * q.z) < 0) want.set(k, v + 2000); }
    for (const [k] of list) { const b = this.blocks.get(k); if (b) b.used = ++this.stamp; }
    this.pool.prioritise((k, kind) => (kind === 'nets' ? -5 : this.awaited.has(k) ? -2 : keep.has(k) ? want.get(k)! : want.has(k) ? 1e6 : Infinity));
    for (const [k] of list) if (!this.blocks.has(k) && !this.asked.has(k) && !this.resting(k)) { this.asked.add(k); this.pool.block(k, want.get(k)!).then((b) => { this.asked.delete(k); this.addBlock(b); }, (e: Error) => { this.asked.delete(k); if (e.message !== 'dropped') this.fail(k, e); }); }
    const now = performance.now(); if (this.blocks.size > this.keep) for (const [k] of [...this.blocks].filter(([k, b]) => !keep.has(k) && b.held < now).sort((a, b) => a[1].used - b[1].used).slice(0, this.blocks.size - this.keep)) this.dropBlock(k);
  }
  cellData(x: number, z: number): CellData | undefined { return this.cells.get(this.frame.cellAt(x, z))?.data; }
  allCells(): Iterable<CellData> { return [...this.cells.values()].map((s) => s.data); }
  dispose() { window.removeEventListener('online', this.back); this.pool.dispose(); for (const k of [...this.blocks.keys()]) this.dropBlock(k); for (const L of this.layers) L.dispose?.(); this.group.removeFromParent(); }
}
export { tileKey };
