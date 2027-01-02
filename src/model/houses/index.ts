/**
 * The houses of the city model: clay and cream volumes with flat blue-grey panes. One mesh per near cell and one for the far cells of a block
 * (herd.ts), built in a worker; all share one material (glass.ts). Near the traveller roofs have eaves, parapets and chimneys, farther away the same volumes stand without them.
 */
import * as THREE from 'three';
import type { CellData } from '../../contracts';
import { styleFor, type StyleProfile } from '../../core/style';
import { forget } from '../../world/detail';
import { Herd, sparing } from '../../world/herd';
import type { FrameInfo, TileLayer } from '../../world/layer';
import { buildCell, type BuildOpts, type CellIn, type CellOut } from './build';
import { CityEdge } from './edge';
import { houseMaterial, houseShadow } from './glass';

class Crew {
  private w: Worker[] = []; private open = new Map<number, { ok(o: CellOut): void; cell: CellIn; opts: BuildOpts; w: number }>(); private seq = 0; private load: number[] = []; private dead = false;
  constructor(n: number) {
    if (typeof Worker === 'undefined') { this.dead = true; return; }
    try { for (let i = 0; i < n; i++) { const w = new Worker(new URL('./houses.worker.ts', import.meta.url), { type: 'module' }); this.w.push(w); this.load.push(0); w.onmessage = (e: MessageEvent<{ id: number; out?: CellOut; error?: string }>) => { const j = this.open.get(e.data.id); if (!j) return; this.open.delete(e.data.id); this.load[j.w]--; if (e.data.error) console.warn('houses', e.data.error); j.ok(e.data.out ?? { mesh: null, houses: 0, ms: 0 }); }; w.onerror = () => this.fail(); } } catch { this.fail(); }
  }
  /** no worker (old browser, file://): the same functions run right here */
  private fail() { if (this.dead) return; this.dead = true; for (const w of this.w) w.terminate(); this.w = []; const all = [...this.open.values()]; this.open.clear(); for (const j of all) setTimeout(() => j.ok(buildCell(j.cell, j.opts)), 0); }
  run(cell: CellIn, opts: BuildOpts): Promise<CellOut> {
    if (this.dead) return new Promise((ok) => setTimeout(() => ok(buildCell(cell, opts)), 0));
    return new Promise((ok) => { const id = ++this.seq; let k = 0; for (let i = 1; i < this.load.length; i++) if (this.load[i] < this.load[k]) k = i; this.load[k]++; this.open.set(id, { ok, cell, opts, w: k }); this.w[k].postMessage({ id, cell, opts }); });
  }
  dispose() { for (const w of this.w) w.terminate(); this.w = []; this.dead = true; }
}

export interface HousesOptions { country: string; lat?: number; lon?: number; style?: StyleProfile; workers?: number }
let shared: THREE.Material | null = null, dark: THREE.Material | null = null; // the same shader in every city: it stays

export class HousesLayer implements TileLayer {
  readonly name = 'buildings'; readonly lods = [{ radius: 260 }, { radius: Infinity }]; readonly stays = 1;
  readonly style: StyleProfile; private crew: Crew; readonly material: THREE.Material; private herd = new Herd('houses', () => true /* see `stays` */, { sinks: true });
  constructor(private o: HousesOptions) { this.style = o.style ?? styleFor(o.country, o.lat, o.lon); this.crew = new Crew(o.workers ?? 1); this.material = shared ??= houseMaterial(); dark ??= houseShadow(); }
  private edge = new CityEdge();
  options(lod: number): BuildOpts { return { near: lod === 0, style: this.style, country: this.o.country }; }
  async build(cell: CellData, lod: number): Promise<THREE.Object3D | null> {
    this.edge.place(cell); if (!cell.buildings.n) return null; const own = lod ? this.herd.take(cell, lod) : null; if (own) return own; const { id: _id, ...b } = cell.buildings; void _id; const d = await this.crew.run({ w: cell.w, d: cell.d, height: cell.height, b }, this.options(lod)), m = this.assemble(d, cell, lod > 0); if (!m || !lod) return m;
    const o = new THREE.Group(); o.add(m); sparing(m, d.mesh!.cut); this.herd.put(cell, lod, o, m, d.mesh!.cut); return o;
  }
  /** wraps finished arrays into a mesh (also used by dev pages) */
  assemble(o: CellOut, cell: Pick<CellData, 'cx' | 'cz'>, keep = false): THREE.Mesh | null {
    const a = o.mesh; if (!a) return null; const g = new THREE.BufferGeometry(), F = (d: Uint8Array, at: number) => new THREE.InterleavedBufferAttribute(fac, 4, at, true); const fac = new THREE.InterleavedBuffer(a.fac, 8);
    g.setAttribute('position', new THREE.BufferAttribute(a.pos, 4)); g.setAttribute('normal', new THREE.BufferAttribute(a.nor, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(a.col, 4, true)); g.setAttribute('aE', new THREE.BufferAttribute(a.edge, 4)); g.setAttribute('aF', F(a.fac, 0)); g.setAttribute('aG', F(a.fac, 4)); g.setIndex(new THREE.BufferAttribute(a.idx, 1));
    const [x, y, z] = a.box; g.boundingBox = new THREE.Box3(new THREE.Vector3(-x, -y, -z), new THREE.Vector3(x, y, z)); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.hypot(x, y, z)); if (!keep) forget(g);
    const m = new THREE.Mesh(g, this.material); m.name = 'houses'; m.castShadow = m.receiveShadow = true; m.customDepthMaterial = dark!; m.position.set(cell.cx, a.y0, cell.cz); m.scale.setScalar(a.scale); m.matrixAutoUpdate = false; m.updateMatrix(); m.userData.stats = { houses: o.houses, triangles: a.idx.length / 3, ms: o.ms, bytes: (a.pos.length / 4) * 32 + a.idx.byteLength }; return m;
  }
  update(f: FrameInfo) { this.edge.update(f.dt); this.herd.update(f); }
  empty() { this.herd.clear(); }
  release(o: THREE.Object3D) { if (!this.herd.leave(o)) o.traverse((m) => { (m as THREE.Mesh).geometry?.dispose(); }); }
  dispose() { this.herd.clear(); this.crew.dispose(); }
}
