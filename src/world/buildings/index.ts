/**
 * Buildings layer. Walls and roofs are one indexed mesh per cell whose shader draws windows, shops and materials with true parallax;
 * near cells add two instanced meshes (boxes, cylinders) with everything that sticks out: balconies, sills, cornices, awnings, chimneys...
 */
import * as THREE from 'three';
import type { CellData } from '../../contracts';
import { styleFor, type StyleProfile } from '../../core/style';
import type { FrameInfo, TileLayer } from '../layer';
import { buildCell, type BuildOpts, type CellIn, type CellOut } from './geometry';
import { kitBox, kitCyl, kitDepth, shellFar, shellNear, signUniforms, unitBox, unitCyl } from './materials';
import type { KitData } from './mesh';
import { isCjk, makeAtlas } from './signs';

/** distance in metres up to which the small parts (sills, brackets, gutters...) of a near cell are drawn */
const FINE = 110;

class Pool {
  private w: Worker[] = []; private open = new Map<number, { ok(o: CellOut): void; cell: CellIn; opts: BuildOpts; w: number }>(); private seq = 0; private load: number[] = []; private dead = false;
  constructor(n: number) {
    if (typeof Worker === 'undefined') { this.dead = true; return; }
    try { for (let i = 0; i < n; i++) { const w = new Worker(new URL('./buildings.worker.ts', import.meta.url), { type: 'module' }); this.w.push(w); this.load.push(0); w.onmessage = (e: MessageEvent<{ id: number; out?: CellOut; error?: string }>) => { const j = this.open.get(e.data.id); if (!j) return; this.open.delete(e.data.id); this.load[j.w]--; if (e.data.error) console.warn('buildings', e.data.error); j.ok(e.data.out ?? buildCell({ ...j.cell, b: { ...j.cell.b, n: 0 } }, j.opts)); }; w.onerror = () => this.fail(); } } catch { this.fail(); }
  }
  /** no worker (old browser, file://): the same functions run right here */
  private fail() { if (this.dead) return; this.dead = true; for (const w of this.w) w.terminate(); this.w = []; const all = [...this.open.values()]; this.open.clear(); for (const j of all) setTimeout(() => j.ok(buildCell(j.cell, j.opts)), 0); }
  run(cell: CellIn, opts: BuildOpts): Promise<CellOut> {
    if (this.dead) return new Promise((ok) => setTimeout(() => ok(buildCell(cell, opts)), 0));
    return new Promise((ok) => { const id = ++this.seq; let k = 0; for (let i = 1; i < this.load.length; i++) if (this.load[i] < this.load[k]) k = i; this.load[k]++; this.open.set(id, { ok, cell, opts, w: k }); this.w[k].postMessage({ id, cell, opts }); });
  }
  dispose() { for (const w of this.w) w.terminate(); this.w = []; this.dead = true; }
}

export interface BuildingsOptions { country: string; lat?: number; style?: StyleProfile; workers?: number }

export class BuildingsLayer implements TileLayer {
  readonly name = 'buildings';
  readonly lods = [{ radius: 220 }, { radius: 900 }, { radius: Infinity }];
  readonly style: StyleProfile; private pool: Pool; private near = new Set<THREE.Group>(); private atlas: ReturnType<typeof makeAtlas>; private vertical: boolean;
  constructor(private o: BuildingsOptions) {
    this.style = o.style ?? styleFor(o.country, o.lat); this.pool = new Pool(o.workers ?? 1); this.atlas = makeAtlas(this.style.shopWords); this.vertical = this.style.shopWords.some(isCjk);
    signUniforms.uSign.value = this.atlas.texture; signUniforms.uAspect.value.set(this.atlas.aspect);
  }
  options(lod: number): BuildOpts { return { lod, style: this.style, country: this.o.country, words: 16, verticalSigns: this.vertical }; }

  async build(cell: CellData, lod: number): Promise<THREE.Object3D | null> {
    if (!cell.buildings.n) return null; const { id: _id, ...b } = cell.buildings; void _id;
    const out = await this.pool.run({ w: cell.w, d: cell.d, height: cell.height, b }, this.options(lod)); return this.assemble(out, cell, lod);
  }
  /** wraps finished arrays into meshes (also used by tests and dev pages) */
  assemble(o: CellOut, cell: Pick<CellData, 'cx' | 'cz' | 'w' | 'd'>, lod: number): THREE.Object3D | null {
    if (!o.shell.idx.length) return null; const near = lod === 0, g = new THREE.Group(), s = o.shell, geo = new THREE.BufferGeometry(); g.name = `buildings-${lod}`; g.position.set(cell.cx, 0, cell.cz);
    geo.setAttribute('position', new THREE.BufferAttribute(s.pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(s.nor, 4, true)); geo.setAttribute('aUv', new THREE.BufferAttribute(s.uv, 2)); geo.setIndex(new THREE.BufferAttribute(s.idx, 1));
    const ib = new THREE.InterleavedBuffer(s.dat, 8); geo.setAttribute('aA', new THREE.InterleavedBufferAttribute(ib, 4, 0)); geo.setAttribute('aB', new THREE.InterleavedBufferAttribute(ib, 4, 4)); geo.computeBoundingSphere(); geo.computeBoundingBox();
    const m = new THREE.Mesh(geo, near ? shellNear : shellFar); m.castShadow = true; m.receiveShadow = true; g.add(m);
    if (near) { const ball = geo.boundingSphere!.clone(); ball.radius += 2; for (const [k, unit, mat] of [[o.kit, unitBox, kitBox], [o.cyl, unitCyl, kitCyl]] as [KitData | null, THREE.BufferGeometry, THREE.Material][]) { if (!k?.n) continue; const i = new THREE.InstancedBufferGeometry(); i.setIndex(unit.index); i.setAttribute('position', unit.getAttribute('position')); i.setAttribute('normal', unit.getAttribute('normal')); i.setAttribute('iPos', new THREE.InstancedBufferAttribute(k.pos, 3)); i.setAttribute('iRot', new THREE.InstancedBufferAttribute(k.rot, 4, true)); i.setAttribute('iSize', new THREE.InstancedBufferAttribute(k.size, 4)); i.setAttribute('iCol', new THREE.InstancedBufferAttribute(k.col, 4)); i.instanceCount = k.n; i.boundingSphere = ball; const q = new THREE.Mesh(i, mat); q.castShadow = true; q.receiveShadow = true; q.customDepthMaterial = kitDepth; q.userData = { all: k.n, major: k.major }; g.add(q); } this.near.add(g); g.userData.box = geo.boundingBox; }
    g.userData.stats = o.stats; g.matrixAutoUpdate = false; g.updateMatrix(); g.updateMatrixWorld(true); return g;
  }
  update(f: FrameInfo) {
    const p = f.camera.position, lim = f.quality === 'low' ? FINE * 0.4 : f.quality === 'medium' ? FINE * 0.7 : FINE;
    for (const g of this.near) { const b = g.userData.box as THREE.Box3, x = p.x - g.position.x, z = p.z - g.position.z, d = Math.hypot(Math.max(b.min.x - x, 0, x - b.max.x), Math.max(b.min.y - p.y, 0, p.y - b.max.y), Math.max(b.min.z - z, 0, z - b.max.z)); for (const c of g.children) if (c.userData.all) ((c as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).instanceCount = d < lim ? c.userData.all : c.userData.major; }
  }
  release(o: THREE.Object3D) {
    this.near.delete(o as THREE.Group); o.traverse((c) => { const g = (c as THREE.Mesh).geometry as THREE.BufferGeometry | undefined; if (!g) return; if ((g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) { for (const k of ['position', 'normal']) g.deleteAttribute(k); g.setIndex(null); } g.dispose(); });
  }
  dispose() { this.pool.dispose(); this.atlas.texture.dispose(); }
}
