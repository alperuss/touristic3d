/** Streams the city around the traveller: blocks from the workers, cells through the renderer layers, with levels of detail. */
import * as THREE from 'three';
import { CELLS, CELL_Z, GRID, type AreaDef, type BlockData, type CellData, type NetBlock, type Quality } from '../contracts';
import { Terrain } from '../geo/dem';
import { Frame, keyTile, tileKey } from '../geo/frame';
import { device } from '../app/device';
import { Part, type Nets } from '../geo/nets';
import { BLOCK_Z } from '../contracts';
import { clamp } from '../core/math';
import type { BlockPool } from './blocks';
import { detail } from './detail';
import type { FrameInfo, TileLayer } from './layer';
import { Obstacles } from './obstacles';

export interface Focus { x: number; z: number; r: number /* blocks touching this circle are needed */; w: number /* lower = more urgent */; /** the camera comes close: trees, paths and furniture as well */ fine?: boolean }
interface LayerState { lod: number; obj: THREE.Object3D | null; busy: boolean; want: number }
interface CellState { data: CellData; group: THREE.Group; layers: LayerState[]; block: number; dist: number; box: THREE.Box3; /** its houses have come up */ risen?: boolean }
export interface BlockHooks { add?(b: BlockData): void; remove?(key: number): void; nets?(n: NetBlock): void; /** streets of any kind have arrived, also those that only a search or a ride asked for: their names can be written on the map */ named?(n: NetBlock): void; /** houses and land of a block that is still on its way; `add` or `remove` follows */ early?(b: BlockData): void }

const RADIUS: Record<Quality, number> = { low: 650, medium: 950, high: 1300, ultra: 2000 };
const KEEP: Record<Quality, number> = { low: 8, medium: 12, high: 18, ultra: 30 };
const NEARBY = 340; // m: what lies further off is looked at from above or from afar, its houses and land will do until he comes closer
const FLIGHT = 140; // m between two plans (0.35 s): the view is on its way to another place
const LATER = 4000; // seen from above a city is houses, land and streets: these come first, for all of the view; trees, gardens and furniture follow when the line is free
const SEARCH = -1e6; // before every view, the most urgent ones have -500
const HOLD = 30000; // ms: planning a trip reads the houses round every station, also where nobody looks
const LODK: Record<Quality, number> = { low: 0.55, medium: 0.8, high: 1, ultra: 1.35 };

export class World {
  readonly group = new THREE.Group(); readonly frame: Frame; readonly terrain: Terrain; readonly obstacles = new Obstacles(); quality: Quality;
  private blocks = new Map<number, { data: BlockData; used: number; held: number /* somebody asked for it: not dropped before this time */ }>(); private cells = new Map<number, CellState>(); private netKeys = new Set<number>(); private failed = new Map<number, { t: number; n: number }>(); // blocks that could not be loaded: asked for again after a growing pause
  private focus: Focus[] = []; private clock = 0; private stamp = 0; private inflight = 0; private frustum = new THREE.Frustum(); private pv = new THREE.Matrix4(); private look = new THREE.Vector3();

  constructor(readonly area: AreaDef, readonly pool: BlockPool /* started for this area */, private layers: TileLayer[], private hooks: BlockHooks, quality: Quality) {
    this.quality = quality; this.frame = new Frame(area); this.terrain = new Terrain(this.frame); this.group.name = 'world'; window.addEventListener('online', this.back);
  }
  /** the line is back: no need to wait for the pauses */
  private back = () => { this.failed.clear(); };
  /** when a block or its streets last failed to arrive */ failedAt = -1;
  private fail(k: number, e: unknown) { this.failedAt = performance.now(); console.warn('block', k, e instanceof Error ? e.message : e); this.failed.set(k, { t: performance.now(), n: (this.failed.get(k)?.n ?? 0) + 1 }); }
  /** the camera looks from above, nobody walks in the streets: see LATER. With a list of views (`setFocus`) only these are loaded, in their order */ above = true;
  /** nothing is on its way and nothing in the list of views is missing */ settled = false;
  /** the overview of the city is still on its way: the streets of the blocks, many times its size, leave it the line. A search gets its streets all the same */ drafting = false;
  private asked = new Set<number>(); /** blocks whose streets were fetched for the view from above */ private sketched = new Set<number>();
  private resting(k: number) { const f = this.failed.get(k); return !!f && performance.now() - f.t < Math.min(180000, 12000 * 2 ** f.n); }
  get radius() { return device.shaky ? (device.shaky > 1 ? 320 : 480) : RADIUS[this.quality]; }
  /** a block of a dense quarter takes some seventy megabytes with all its geometry */
  private get keep() { const n = KEEP[this.quality]; return (device.lean || device.shaky ? Math.min(n, 6) : n) * (this.above ? 1.5 : 1) /* without trees and furniture they are lighter */; }
  has(key: number) { return this.blocks.has(key); }
  /** at least its houses are there */ shown(key: number) { return this.blocks.has(key) || this.half.has(key); }
  blocksAround(x: number, z: number, r: number) { const k = this.frame.tilesAround(BLOCK_Z, x, z, r); return this.only ? k.filter(this.only) : k; }
  /** set when the map ends somewhere (packed cities): no other blocks are asked for */
  only: ((key: number) => boolean) | null = null;

  /** street networks only, much cheaper than the full block; resolves when everything around the points is there */
  async needNets(points: { x: number; z: number; r: number }[], progress?: (done: number, all: number) => void): Promise<void> {
    const keys = [...new Set(points.flatMap((p) => this.blocksAround(p.x, p.z, p.r)))].filter((k) => !this.netKeys.has(k)); let n = 0; progress?.(0, keys.length);
    await Promise.all(keys.map(async (k) => { try { this.addNets(await this.pool.nets(k, -5)); } catch (e) { this.failedAt = performance.now(); console.warn('nets', k, e); } progress?.(++n, keys.length); }));
  }
  /** streets or tracks for a search or along a ride, without the block around them, a fifth of its bytes. `exact`: as wide as its houses allow */
  async needWays(points: { x: number; z: number; r: number }[], into: Nets, part: number, exact = false, progress?: (done: number, all: number) => void): Promise<void> {
    const keys = [...new Set(points.flatMap((p) => this.blocksAround(p.x, p.z, p.r)))].filter((k) => !into.has(k, part)); for (const k of keys) { this.sketched.delete(k); this.searched.set(k, (this.searched.get(k) ?? 0) + 1); } /* somebody waits for them now */ let n = 0, line = Promise.resolve(); progress?.(0, keys.length);
    await Promise.all(keys.map(async (k) => {
      try { const b = this.blocks.get(k)?.data.nets ?? (await this.pool.ways(k, SEARCH, exact ? 'lanes' : part === Part.All ? 'ways' : 'roads' /* only a search wants all of them, in a network of its own */)); line = line.then(() => new Promise((r) => { setTimeout(r); })) /* one after the other, so that the picture moves on */; await line; if (!this.dead) { into.add(this.blocks.get(k)?.data.nets ?? b, part); this.hooks.named?.(b); this.sketched.add(k); /* its names are on the map: not once more for the view */ } }
      catch (e) { this.failedAt = performance.now(); console.warn('ways', k, e instanceof Error ? e.message : e); } const w = this.searched.get(k)! - 1; if (w > 0) this.searched.set(k, w); else this.searched.delete(k); progress?.(++n, keys.length);
    }));
  }
  /** full blocks; used for the first view and before a journey starts. With `early` their houses and land stand there as soon as they can, and `early` is told */
  async needBlocks(keys: number[], progress?: (done: number, all: number) => void, early?: (key: number) => void): Promise<void> {
    const list = [...new Set(keys)].filter((k) => { const b = this.blocks.get(k); if (b) b.held = performance.now() + HOLD; return !b; }); let n = 0; progress?.(0, list.length); for (const k of list) this.awaited.set(k, (this.awaited.get(k) ?? 0) + 1);
    await Promise.all(list.map(async (k, i) => { try { this.addBlock(await this.pool.block(k, -2 + i * 0.01, early && ((b) => { this.addEarly(b); early(k); }))); } catch (e) { this.fail(k, e); } const w = this.awaited.get(k)! - 1; if (w) this.awaited.set(k, w); else this.awaited.delete(k); progress?.(++n, list.length); }));
  }
  /** the least that a view from above needs: houses, land and streets. `heard` is told when houses and land of a block are there */
  async needSketch(keys: number[], heard?: (key: number) => void): Promise<void> {
    await Promise.all(keys.map(async (k, i) => { try { if (!this.drafting && !this.netKeys.has(k) && !this.sketched.has(k)) { this.sketched.add(k); void this.pool.ways(k, -2.5 + i * 0.01).then((n) => { if (!this.dead) this.hooks.named?.(n); }, () => { this.sketched.delete(k); }); } if (!this.shown(k)) { this.glimpsed.add(k); this.addEarly(await this.pool.houses(k, -3 + i * 0.01)); } heard?.(k); } catch (e) { if ((e as Error).message !== 'dropped') this.fail(k, e); } finally { this.glimpsed.delete(k); } }));
  }
  private awaited = new Map<number, number>(); /** a search waits for the streets of these: no view may put them back in the queue */ private searched = new Map<number, number>(); // somebody waits for these, wherever the camera looks
  private addNets(n: NetBlock) { if (this.netKeys.has(n.key)) return; this.netKeys.add(n.key); this.hooks.nets?.(n); this.hooks.named?.(n); }

  private half = new Map<number, BlockData>(); // houses and land are there, streets on their way
  /** blocks around the first view whose streets are still missing */
  get rough() { let n = 0; for (const k of this.half.keys()) if (this.asked.has(k) || this.awaited.has(k)) n++; return n; }
  private glimpsed = new Set<number>(); // houses and land alone are on their way
  private addEarly(b: BlockData) { if (this.dead || this.blocks.has(b.key) || this.half.has(b.key)) return; this.half.set(b.key, b); this.settle(b); this.hooks.early?.(b); }
  private addBlock(b: BlockData) {
    if (this.dead || this.blocks.has(b.key)) return; this.blocks.set(b.key, { data: b, used: ++this.stamp, held: this.awaited.has(b.key) ? performance.now() + HOLD : 0 }); this.half.delete(b.key); this.settle(b); this.addNets(b.nets); this.hooks.add?.(b);
  }
  /** heights, walls and cells of a block; cells that stand there already keep their picture until the better one is built */
  private settle(b: BlockData) {
    const [bx, by] = keyTile(BLOCK_Z, b.key), n = CELLS * GRID + 1, h = new Float32Array(n * n), g = GRID + 1;
    for (const c of b.cells) {
      const [cx, cy] = keyTile(CELL_Z, c.key), ox = (cx - bx * CELLS) * GRID, oz = (cy - by * CELLS) * GRID, H = c.height; let lo = Infinity, hi = -Infinity;
      for (let j = 0; j < g; j++) for (let i = 0, a = (oz + j) * n + ox, q = j * g; i < g; i++) { const y = H[q + i]; h[a + i] = y; if (y < lo) lo = y; if (y > hi) hi = y; }
      const box = new THREE.Box3(new THREE.Vector3(c.cx - c.w / 2 - 20, lo - 15, c.cz - c.d / 2 - 20), new THREE.Vector3(c.cx + c.w / 2 + 20, hi + 330, c.cz + c.d / 2 + 20)), old = this.cells.get(c.key);
      if (old) { old.data = c; old.box = box; old.layers.forEach((l, i) => { if (!l.obj || !this.stays(i, l.lod)) l.lod = -1; }); }
      else { const group = new THREE.Group(); group.name = `cell ${c.key}`; group.visible = false; this.group.add(group); this.cells.set(c.key, { data: c, group, block: b.key, dist: Infinity, layers: this.layers.map(() => ({ lod: -1, obj: null, busy: false, want: -1 })), box }); }
      this.obstacles.add(c);
    }
    this.terrain.add(b.key, this.frame.rect(BLOCK_Z, bx, by), h);
  }
  private dropBlock(key: number) {
    const b = this.blocks.get(key)?.data ?? this.half.get(key); if (!b) return; this.blocks.delete(key); this.half.delete(key); this.terrain.remove(key); this.hooks.remove?.(key);
    for (const c of b.cells) { const s = this.cells.get(c.key); if (!s) continue; s.layers.forEach((l, i) => { if (l.obj) this.layers[i].release(l.obj); l.obj = null; l.want = -2; }); this.group.remove(s.group); this.cells.delete(c.key); this.obstacles.remove(c.key); }
  }

  setFocus(list: Focus[]) { this.focus = list; }

  update(f: FrameInfo) {
    this.clock -= f.dt; const cam = f.camera.position;
    if (this.clock <= 0) { this.clock = 0.35; this.plan(f); }
    // lod choice and culling per frame; the build queue is worked off a few cells at a time, nearest first
    this.pv.multiplyMatrices(f.camera.projectionMatrix, f.camera.matrixWorldInverse); this.frustum.setFromProjectionMatrix(this.pv, f.camera.coordinateSystem, f.camera.reversedDepth);
    const k = LODK[this.quality] * detail.reach, todo: { s: CellState; i: number; prio: number }[] = [];
    for (const s of this.cells.values()) {
      const c = s.data, dx = Math.max(Math.abs(cam.x - c.cx) - c.w / 2, 0), dz = Math.max(Math.abs(cam.z - c.cz) - c.d / 2, 0), dy = Math.max(cam.y - (this.terrain.at(c.cx, c.cz) + 25), 0); s.dist = Math.hypot(dx, dz, dy);
      s.group.visible = !f.underground && this.frustum.intersectsBox(s.box);
      this.layers.forEach((L, i) => {
        const l = s.layers[i]; let want = L.lods.length;
        for (let q = 0; q < L.lods.length; q++) { const r = L.lods[q].radius * k * (l.lod === q ? 1.15 : 1); if (s.dist <= r) { want = q; break; } }
        if (want >= L.lods.length) { if (l.obj && !l.busy) { s.group.remove(l.obj); L.release(l.obj); l.obj = null; l.lod = -1; } l.want = -1; return; }
        l.want = want; if (l.lod !== want && !l.busy) todo.push({ s, i, prio: s.dist + (s.group.visible ? 0 : 400) + (l.obj && l.lod >= 0 ? 250 : 0) + i * 3 });
      });
    }
    todo.sort((a, b) => a.prio - b.prio); const room = (this.quality === 'low' ? 3 : 6) - this.inflight; for (const t of todo.slice(0, Math.max(0, room))) void this.make(t.s, t.i);
    this.rise(f.dt); for (const L of this.layers) L.update?.(f);
  }
  /** number of cell parts that are still missing near the camera; 0 = the picture is complete */
  get missing() { let n = 0; for (const s of this.cells.values()) if (s.dist < 700) for (const l of s.layers) if (l.want >= 0 && !l.obj && l.lod !== l.want) n++; return n; }

  /** the same for the cells around a point */
  missingAt(x: number, z: number, r: number) { let n = 0; for (const s of this.cells.values()) { const c = s.data; if (Math.abs(x - c.cx) - c.w / 2 > r || Math.abs(z - c.cz) - c.d / 2 > r) continue; for (const l of s.layers) if (l.want >= 0 && !l.obj && l.lod !== l.want) n++; } return n; }

  private stays(i: number, lod: number) { return lod >= (this.layers[i].stays ?? Infinity); }
  private async make(s: CellState, i: number) {
    const L = this.layers[i], l = s.layers[i], lod = l.want, data = s.data, first = !l.obj && !s.risen; l.busy = true; this.inflight++;
    let obj: THREE.Object3D | null = null; try { obj = await L.build(data, lod); } catch (e) { console.warn(L.name, data.key, e); }
    this.inflight--; l.busy = false;
    if (this.cells.get(data.key) !== s || l.want === -2) { if (obj) L.release(obj); return; }
    const up = l.obj && this.rising.find((r) => r.obj === l.obj); if (l.obj) { s.group.remove(l.obj); L.release(l.obj); } l.obj = obj; l.lod = data === s.data || (obj && this.stays(i, lod)) ? lod : -1 /* the better data came meanwhile */; if (!obj) return; s.group.add(obj);
    if (up) { up.obj = obj; up.y = obj.position.y; this.lift(up); } else if ((L.rises ?? L.name === 'buildings') && first && s.dist > 60) { let h = 0; const b = data.buildings; for (let k = 0; k < b.n; k++) if (b.height[k] > h) h = b.height[k]; if (h) { s.risen = true; this.rising.push({ obj, y: obj.position.y, h: h + 2, t: -clamp(s.dist / 1600, 0, 0.35) }); this.lift(this.rising[this.rising.length - 1]); } }
  }
  /** Houses that have just been built come up out of the ground, the near ones first: a city that is being set up instead of one that pops in. */
  private rising: { obj: THREE.Object3D; /** where it stands in the end */ y: number; h: number; t: number }[] = [];
  private rise(dt: number) { if (this.rising.length) this.rising = this.rising.filter((r) => { r.t += Math.min(dt, 0.05) / 0.55; this.lift(r); return r.t < 1; }); }
  private lift(r: { obj: THREE.Object3D; y: number; h: number; t: number }) { const k = 1 - clamp(r.t, 0, 1); r.obj.position.y = r.y - r.h * k * k * k; r.obj.updateMatrix(); r.obj.matrixWorldNeedsUpdate = true; }

  /** the graphics card lost everything: whatever was drawn is given back at once, because its arrays were thrown away after the upload */
  empty() { this.rising = []; for (const s of this.cells.values()) s.layers.forEach((l, i) => { if (l.obj) { s.group.remove(l.obj); this.layers[i].release(l.obj); l.obj = null; } l.lod = -1; }); for (const L of this.layers) L.empty?.(); for (const k of [...this.blocks.keys(), ...this.half.keys()]) this.hooks.remove?.(k); }
  /** the card is back: the parts beside the cells (bridges, water, landmarks) are made again; the cells follow with the next `update`, the near ones first */
  renew() { this.empty(); for (const b of this.blocks.values()) this.hooks.add?.(b.data); for (const b of this.half.values()) this.hooks.early?.(b); }

  private over = { x: NaN, z: NaN }; // where the view was at the last plan
  private plan(f: FrameInfo) {
    const want = new Map<number, number>(), near = new Set<number>(this.awaited.keys()), guided = this.above && !!this.focus.length, flight = !this.focus.length && Math.hypot(f.focus.x - this.over.x, f.focus.z - this.over.z) > FLIGHT; this.over.x = f.focus.x; this.over.z = f.focus.z;
    const map = flight || f.camera.position.y - this.terrain.at(f.focus.x, f.focus.z) > 900; // from so high up nobody makes out a street or a tree, and what the view only flies over is not worth its megabytes
    for (const p of [...(f.underground || guided ? [] /* nobody sees the city; where he comes up is on the list */ : [{ x: f.focus.x, z: f.focus.z, r: this.radius, w: 0 }]), ...this.focus]) for (const k of this.blocksAround(p.x, p.z, p.r)) {
      const [tx, ty] = keyTile(BLOCK_Z, k), q = this.frame.rect(BLOCK_Z, tx, ty), d = Math.hypot(Math.max(q.x0 - p.x, 0, p.x - q.x1), Math.max(q.z0 - p.z, 0, p.z - q.z1)), v = p.w * 1000 + d; if (v < (want.get(k) ?? Infinity)) want.set(k, v); if (d <= NEARBY && ('fine' in p ? p.fine : (p.w || !map) && !guided)) near.add(k);
    }
    const list = [...want].sort((a, b) => a[1] - b[1]).slice(0, this.keep), keep = new Set(list.map((l) => l[0]));
    // what lies behind the camera comes last: the first look at a city shall be complete soon
    const c = f.camera.position, q = f.camera.getWorldDirection(this.look); for (const [k] of list) { const [tx, ty] = keyTile(BLOCK_Z, k), r = this.frame.rect(BLOCK_Z, tx, ty), v = want.get(k)!; if (!guided && v > 0 && v < 1000 && Math.max((r.x0 - c.x) * q.x, (r.x1 - c.x) * q.x) + Math.max((r.z0 - c.z) * q.z, (r.z1 - c.z) * q.z) < 0) want.set(k, v + 2000); }
    for (const [k] of list) { const b = this.blocks.get(k); if (b) b.used = ++this.stamp; }
    const later = this.above ? LATER : 0, rank = (k: number, kind: string): number => {
      if (kind === 'quarters') return 900;
      const v = want.get(k); if (kind === 'ways' && this.sketched.has(k) && !this.blocks.has(k)) return (v ?? 1e6) + 60; /* after its houses */ if (kind === 'nets' || kind === 'ways' || kind === 'roads' || kind === 'lanes') return SEARCH; // somebody waits for the answer
      if (kind === 'block' && this.awaited.has(k)) return -2; if (v === undefined || (kind === 'block' ? !near.has(k) : near.has(k) && !this.above /* the complete one is on its way */)) return Infinity; return keep.has(k) ? v + (kind === 'block' ? later : 0) : 1e6;
    };
    this.pool.spare = guided; this.pool.prioritise(rank);
    // from above a low rank is not enough: any free worker would start on them, and four megabytes of trees share the line with the map of the city
    let turn = !this.above || (!this.drafting && !this.pool.pending && list.every(([k]) => this.shown(k) || this.resting(k)));
    for (const [k] of list) if ((turn || this.awaited.has(k)) && near.has(k) && !this.blocks.has(k) && !this.asked.has(k) && !this.resting(k)) { if (this.above) turn = false; /* one at a time */ this.asked.add(k); this.pool.block(k, want.get(k)! + later).then((b) => { this.asked.delete(k); this.addBlock(b); }, (e: Error) => { this.asked.delete(k); if (e.message !== 'dropped') this.fail(k, e); }); }
    for (const [k] of list) if ((this.above ? !this.awaited.has(k) : !near.has(k) && !this.asked.has(k)) && !this.shown(k) && !this.glimpsed.has(k) && !this.resting(k)) { this.glimpsed.add(k); this.pool.houses(k, want.get(k)!, this.parksOf(k)).then((b) => { this.glimpsed.delete(k); this.addEarly(b); }, (e: Error) => { this.glimpsed.delete(k); if (e.message !== 'dropped') this.fail(k, e); }); }
    // seen from above a town without streets is a heap of boxes: they come alone, a fifth of the bytes of a block
    if (!this.drafting) for (const [k] of list) if ((this.above || !near.has(k)) && !this.blocks.has(k) && !this.netKeys.has(k) && !this.sketched.has(k) && !this.searched.has(k) && !this.resting(k)) { this.sketched.add(k); this.pool.ways(k, want.get(k)! + 60).then((n) => { if (!this.dead) this.hooks.named?.(n); }, () => { this.sketched.delete(k); }); }
    if (this.sketched.size > 44) for (const k of [...this.sketched].filter((k) => !keep.has(k)).slice(0, this.sketched.size - 44)) this.sketched.delete(k);
    this.settled = !this.drafting && !this.pool.pending && !this.awaited.size && list.every(([k]) => this.shown(k) || this.resting(k));
    const now = performance.now(), over = this.blocks.size + this.half.size - this.keep; if (over > 0) for (const k of [...[...this.half.keys()].filter((k) => !keep.has(k) && !this.awaited.has(k)), ...[...this.blocks].filter(([k, b]) => !keep.has(k) && b.held < now).sort((a, b) => a[1].used - b[1].used).map(([k]) => k)].slice(0, over)) this.dropBlock(k);
  }
  /** the fine map of land and trees comes in pieces of four blocks: one of them has it already */
  private parksOf(k: number) { const [x, y] = keyTile(BLOCK_Z, k), a = x & ~1, b = y & ~1; return [[a, b], [a + 1, b], [a, b + 1], [a + 1, b + 1]].some(([i, j]) => this.blocks.has(tileKey(BLOCK_Z, i, j))); }
  cellData(x: number, z: number): CellData | undefined { return this.cells.get(this.frame.cellAt(x, z))?.data; }
  allCells(): Iterable<CellData> { return [...this.cells.values()].map((s) => s.data); }
  private dead = false;
  dispose() { this.dead = true; window.removeEventListener('online', this.back); this.pool.stop(); this.rising = []; for (const k of [...this.blocks.keys(), ...this.half.keys()]) this.dropBlock(k); for (const L of this.layers) L.dispose?.(); this.group.removeFromParent(); }
}
export { tileKey };
