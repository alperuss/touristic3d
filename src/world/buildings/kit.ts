/**
 * All relief around the camera in two draw calls. Cells deliver sorted instance lists; whenever the camera has moved a few metres the
 * field copies what lies within reach into one shared buffer. The wall shader gets the same circle and paints the parts outside it.
 */
import * as THREE from 'three';
import { kitBox, kitCyl, kitDepth, looks, unitBox, unitCyl } from './materials';
import type { KitData } from './mesh';

export interface KitCell { x: number; z: number; box: KitData | null; cyl: KitData | null; minY: number }
const STEP = 9;

class Batch {
  readonly mesh: THREE.Mesh; private geo!: THREE.InstancedBufferGeometry; private cap = 0; private pos!: THREE.InstancedBufferAttribute; private rot!: THREE.InstancedBufferAttribute; private size!: THREE.InstancedBufferAttribute; private col!: THREE.InstancedBufferAttribute; n = 0; /** the first ones, close to the eye, throw shadows */ near = 0;
  constructor(private unit: THREE.BufferGeometry, mat: THREE.Material) { this.reserve(4096); this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.customDepthMaterial = kitDepth; this.mesh.matrixAutoUpdate = false; this.mesh.name = 'buildings-relief'; this.mesh.onBeforeShadow = () => { this.geo.instanceCount = this.near; }; this.mesh.onAfterShadow = () => { this.geo.instanceCount = this.n; }; }
  private reserve(n: number) {
    if (n <= this.cap) return; while (this.cap < n) this.cap = Math.max(4096, this.cap * 2); const old = this.geo as THREE.InstancedBufferGeometry | undefined, g = new THREE.InstancedBufferGeometry(), keep = old ? [this.pos, this.rot, this.size, this.col] : null; g.setIndex(this.unit.index); g.setAttribute('position', this.unit.getAttribute('position')); g.setAttribute('normal', this.unit.getAttribute('normal'));
    const mk = (a: Float32Array | Int16Array | Uint16Array | Uint8Array, k: number, norm: boolean, i: number) => { if (keep) a.set(keep[i].array.subarray(0, this.n * k) as never); const b = new THREE.InstancedBufferAttribute(a, k, norm); b.setUsage(THREE.DynamicDrawUsage); return b; };
    g.setAttribute('iPos', (this.pos = mk(new Float32Array(this.cap * 3), 3, false, 0))); g.setAttribute('iRot', (this.rot = mk(new Int16Array(this.cap * 4), 4, true, 1))); g.setAttribute('iSize', (this.size = mk(new Uint16Array(this.cap * 4), 4, false, 2))); g.setAttribute('iCol', (this.col = mk(new Uint8Array(this.cap * 4), 4, false, 3)));
    this.geo = g; if (this.mesh) this.mesh.geometry = g; if (old) { old.deleteAttribute('position'); old.deleteAttribute('normal'); old.setIndex(null); old.dispose(); }
  }
  begin() { this.n = this.near = 0; }
  add(c: KitCell, k: KitData, cx: number, cz: number, R0: number, R1: number, I0 = 0, I1 = 0 /* what lies within these radii is in the list already */) {
    const ch = k.chunk, x = cx - c.x, z = cz - c.z;
    for (let i = 0; i < ch.length; i += 7) {
      const dx = Math.max(ch[i + 3] - x, 0, x - ch[i + 4]), dz = Math.max(ch[i + 5] - z, 0, z - ch[i + 6]), near = Math.hypot(dx, dz); if (near > R0) continue; const far = Math.hypot(Math.max(x - ch[i + 3], ch[i + 4] - x), Math.max(z - ch[i + 5], ch[i + 6] - z));
      if (far > I0) this.run(c, k, ch[i], ch[i + 1], x, z, far > R0 ? R0 : Infinity, near < I0 ? I0 : 0); if (near < R1 && far > I1) this.run(c, k, ch[i + 1], ch[i + 2], x, z, far > R1 ? R1 : Infinity, near < I1 ? I1 : 0);
    }
  }
  private run(c: KitCell, k: KitData, a: number, b: number, x: number, z: number, R: number, I: number) {
    if (b <= a) return; this.reserve(this.n + b - a); const P = this.pos.array as Float32Array, p = k.pos; let n = this.n;
    if (R === Infinity && !I) { (this.rot.array as Int16Array).set(k.rot.subarray(a * 4, b * 4), n * 4); (this.size.array as Uint16Array).set(k.size.subarray(a * 4, b * 4), n * 4); (this.col.array as Uint8Array).set(k.col.subarray(a * 4, b * 4), n * 4); for (let i = a; i < b; i++, n++) { P[n * 3] = p[i * 3] + c.x; P[n * 3 + 1] = p[i * 3 + 1]; P[n * 3 + 2] = p[i * 3 + 2] + c.z; } this.n = n; return; }
    const rot = this.rot.array as Int16Array, size = this.size.array as Uint16Array, col = this.col.array as Uint8Array, R2 = R * R, I2 = I * I;
    for (let i = a; i < b; i++) { const dx = p[i * 3] - x, dz = p[i * 3 + 2] - z; const d = dx * dx + dz * dz; if (d > R2 || (I && d <= I2)) continue; P[n * 3] = p[i * 3] + c.x; P[n * 3 + 1] = p[i * 3 + 1]; P[n * 3 + 2] = p[i * 3 + 2] + c.z; for (let j = 0; j < 4; j++) { rot[n * 4 + j] = k.rot[i * 4 + j]; size[n * 4 + j] = k.size[i * 4 + j]; col[n * 4 + j] = k.col[i * 4 + j]; } n++; }
    this.n = n;
  }
  end() { this.geo.instanceCount = this.n; this.mesh.visible = this.n > 0; for (const [a, k] of [[this.pos, 3], [this.rot, 4], [this.size, 4], [this.col, 4]] as [THREE.InstancedBufferAttribute, number][]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.n * k); a.needsUpdate = true; } }
  dispose() { this.geo.deleteAttribute('position'); this.geo.deleteAttribute('normal'); this.geo.setIndex(null); this.geo.dispose(); this.mesh.removeFromParent(); }
}

export class KitField {
  readonly box = new Batch(unitBox, kitBox); readonly cyl = new Batch(unitCyl, kitCyl); private cells = new Set<KitCell>(); private dirty = true; private x = Infinity; private z = 0; private r = 0;
  add(c: KitCell) { this.cells.add(c); this.dirty = true; }
  remove(c: KitCell) { if (this.cells.delete(c)) this.dirty = true; }
  /** @param h height of the camera over the ground, @param R0 reach of balconies, awnings, roof tops, @param R1 reach of sills, brackets, pots */
  update(host: THREE.Object3D | null, x: number, z: number, h: number, R0: number, R1: number) {
    if (host && this.box.mesh.parent !== host) host.add(this.box.mesh, this.cyl.mesh);
    const r0 = Math.sqrt(Math.max(0, R0 * R0 - h * h)), r1 = Math.sqrt(Math.max(0, R1 * R1 - h * h)); if (!this.dirty && Math.hypot(x - this.x, z - this.z) < STEP && Math.abs(r0 - this.r) < 6) return;
    this.dirty = false; this.x = x; this.z = z; this.r = r0; this.box.begin(); this.cyl.begin();
    const s0 = Math.min(r0, R0 * 0.4), s1 = Math.min(r1, s0), all = (a: number, b: number, p: number, q: number) => { for (const c of this.cells) { if (c.box?.n) this.box.add(c, c.box, x, z, a, b, p, q); if (c.cyl?.n) this.cyl.add(c, c.cyl, x, z, a, b, p, q); } };
    if (r0 > 0) { all(s0, s1, 0, 0); this.box.near = this.box.n; this.cyl.near = this.cyl.n; all(r0, r1, s0, s1); } this.box.end(); this.cyl.end(); looks.uKit.value.set(x, z, r0, r1);
  }
  dispose() { this.box.dispose(); this.cyl.dispose(); looks.uKit.value.set(0, 0, 0, 0); }
}
