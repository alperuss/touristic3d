/**
 * Buildings layer. Walls and roofs are one indexed mesh per cell whose shader draws windows, shops and materials with true parallax.
 * Everything that sticks out (balconies, sills, cornices, awnings, chimneys...) is real geometry near the camera: near cells deliver it
 * as instance lists to one shared KitField; outside its circle the wall shader paints the same parts, so nothing pops.
 */
import * as THREE from 'three';
import type { CellData, Quality } from '../../contracts';
import { styleFor, type StyleProfile } from '../../core/style';
import type { FrameInfo, TileLayer } from '../layer';
import type { BuildOpts, CellIn } from './geometry';
import { buildLevels, TWINS, TWINS_FAR, type LeveledOut } from './twins';
import { palette } from './facade';
import { KitField, type KitCell } from './kit';
import { looks, setLook, setMsaa, shell } from './materials';
import { makeAtlas } from './signs';
import { forget, levels } from '../detail';

/** reach in metres of the relief around the camera: large parts, small parts */
const REACH: Record<Quality, [number, number]> = { low: [70, 25], medium: [120, 45], high: [170, 70], ultra: [205, 100] /* stays inside the radius of lod 0 */ };

class Pool {
  private w: Worker[] = []; private open = new Map<number, { ok(o: LeveledOut): void; cell: CellIn; opts: BuildOpts; w: number }>(); private seq = 0; private load: number[] = []; private dead = false;
  constructor(n: number) {
    if (typeof Worker === 'undefined') { this.dead = true; return; }
    try { for (let i = 0; i < n; i++) { const w = new Worker(new URL('./buildings.worker.ts', import.meta.url), { type: 'module' }); this.w.push(w); this.load.push(0); w.onmessage = (e: MessageEvent<{ id: number; out?: LeveledOut; error?: string }>) => { const j = this.open.get(e.data.id); if (!j) return; this.open.delete(e.data.id); this.load[j.w]--; if (e.data.error) console.warn('buildings', e.data.error); j.ok(e.data.out ?? buildLevels({ ...j.cell, b: { ...j.cell.b, n: 0 } }, j.opts)); }; w.onerror = () => this.fail(); } } catch { this.fail(); }
  }
  /** no worker (old browser, file://): the same functions run right here */
  private fail() { if (this.dead) return; this.dead = true; for (const w of this.w) w.terminate(); this.w = []; const all = [...this.open.values()]; this.open.clear(); for (const j of all) setTimeout(() => j.ok(buildLevels(j.cell, j.opts)), 0); }
  run(cell: CellIn, opts: BuildOpts): Promise<LeveledOut> {
    if (this.dead) return new Promise((ok) => setTimeout(() => ok(buildLevels(cell, opts)), 0));
    return new Promise((ok) => { const id = ++this.seq; let k = 0; for (let i = 1; i < this.load.length; i++) if (this.load[i] < this.load[k]) k = i; this.load[k]++; this.open.set(id, { ok, cell, opts, w: k }); this.w[k].postMessage({ id, cell, opts }); });
  }
  dispose() { for (const w of this.w) w.terminate(); this.w = []; this.dead = true; }
}

export interface BuildingsOptions { country: string; lat?: number; lon?: number; style?: StyleProfile; workers?: number; /** the scene is rendered into a multisampled target (default true) */ msaa?: boolean }

export class BuildingsLayer implements TileLayer {
  readonly name = 'buildings';
  readonly lods = [{ radius: 220 }, { radius: 900 }, { radius: Infinity }];
  readonly style: StyleProfile; private pool: Pool; private field = new KitField(); private near = new Map<THREE.Object3D, KitCell>(); private atlas: ReturnType<typeof makeAtlas>;
  constructor(private o: BuildingsOptions) {
    this.style = o.style ?? styleFor(o.country, o.lat, o.lon); this.pool = new Pool(o.workers ?? 1); this.atlas = makeAtlas(this.style.shopWords, this.style.lang); setLook(palette(this.style), this.atlas.texture, this.atlas.aspect); setMsaa(o.msaa ?? true);
  }
  options(lod: number): BuildOpts { return { lod, style: this.style, country: this.o.country, words: 16 }; }

  async build(cell: CellData, lod: number): Promise<THREE.Object3D | null> {
    if (!cell.buildings.n) return null; const { id: _id, ...b } = cell.buildings; void _id;
    const out = await this.pool.run({ w: cell.w, d: cell.d, height: cell.height, b }, this.options(lod)); return this.assemble(out, cell);
  }
  /** wraps finished arrays into meshes (also used by dev pages) */
  assemble(o: LeveledOut, cell: Pick<CellData, 'cx' | 'cz' | 'w' | 'd'>): THREE.Object3D | null {
    if (!o.shell.idx.length) return null; const s = o.shell, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(s.pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(s.nor, 4, true)); geo.setAttribute('aUv', new THREE.BufferAttribute(s.uv, 2)); geo.setIndex(new THREE.BufferAttribute(s.idx, 1));
    const ib = new THREE.InterleavedBuffer(s.dat, 8); geo.setAttribute('aA', new THREE.InterleavedBufferAttribute(ib, 4, 0)); geo.setAttribute('aB', new THREE.InterleavedBufferAttribute(ib, 4, 4)); geo.computeBoundingSphere(); geo.computeBoundingBox(); forget(geo);
    const m = new THREE.Mesh(geo, shell); m.name = 'buildings'; m.castShadow = true; m.receiveShadow = true; m.position.set(cell.cx, 0, cell.cz); m.matrixAutoUpdate = false; m.updateMatrix(); m.userData.stats = o.stats; if (o.cuts) levels(m, o.cuts, TWINS_FAR, TWINS);
    if (o.kit || o.cyl) { const k: KitCell = { x: cell.cx, z: cell.cz, box: o.kit, cyl: o.cyl, minY: o.minY }; this.near.set(m, k); this.field.add(k); }
    return m;
  }
  update(f: FrameInfo) {
    let host: THREE.Object3D | null = null, ground = Infinity; const p = f.camera.position;
    for (const [m, k] of this.near) { if (!host && m.parent) { host = m.parent; while (host.parent) host = host.parent; } if (Math.abs(k.x - p.x) < 450 && Math.abs(k.z - p.z) < 450) ground = Math.min(ground, k.minY); }
    looks.uWithin.value = f.within ? 1 : 0; const [a, b] = REACH[f.quality]; this.field.update(host, p.x, p.z, ground === Infinity ? 0 : Math.max(0, p.y - Math.max(ground, f.focus.y - 25) - 12), f.underground ? 0 : a, b);
  }
  get relief() { return { boxes: this.field.box.n, cylinders: this.field.cyl.n }; }
  release(o: THREE.Object3D) { const k = this.near.get(o); if (k) { this.near.delete(o); this.field.remove(k); } (o as THREE.Mesh).geometry?.dispose(); }
  dispose() { this.pool.dispose(); this.atlas.texture.dispose(); this.field.dispose(); }
}
