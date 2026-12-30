/** What a mesh draws at which distance, and what the sun sees of it: the shadow map is coarser than the eye. */
import * as THREE from 'three';
import { coarse, stack } from './coarse';

const c = new THREE.Vector3(), p = new THREE.Vector3();
/** texel of the shadow map in metres */
const texel = (s: THREE.Camera, light: number) => ((s as THREE.OrthographicCamera).right * 2) / light;
/** how much coarser everything may be than on a big screen (small screens and the low levels save here) */
export const detail = { k: 1, /** 1 = as far as the level allows; less when pictures get too heavy (app/pace.ts, Guard) */ reach: 1, shadow: 2048, /** centre and radius of the shadow map on the ground */ x: 0, y: 0, z: 0, r: 90 };
/** farther than this from `p` nothing throws a shadow into the picture; half a radius more for long shadows from outside */
export const shadowReach = (p: { x: number; y: number; z: number }) => Math.hypot(p.x - detail.x, p.y - detail.y, p.z - detail.z) + detail.r * 1.5;
/** how many of the ascending distances lie within `r` */
export function within(d: ArrayLike<number>, n: number, r: number): number { let a = 0, b = n; while (a < b) { const m = (a + b) >> 1; if (d[m] < r) a = m + 1; else b = m; } return a; }

/**
 * Picks one of the stacked index lists of a mesh (coarse.ts) before every draw call. `far[i]` = metres from which level i + 1 is good enough,
 * `cells[i]` = its cube size in metres: the shadow takes the coarsest one that is not much bigger than its own texels.
 */
export function levels(m: THREE.Mesh, cuts: number[], far: number[], cells: number[]): void {
  if (cuts.length < 3) return; const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); const use = (k: number) => g.setDrawRange(cuts[k], cuts[k + 1] - cuts[k]);
  m.onBeforeRender = (_r, _s, cam) => { const b = g.boundingBox!, d = b.distanceToPoint(c.copy(cam.position).sub(p.setFromMatrixPosition(m.matrixWorld))) / detail.k; let k = 0; while (k < far.length && d > far[k]) k++; use(k); }; // cells and blocks are never turned
  m.onBeforeShadow = (_r, _o, _c, s) => { const t = (texel(s, detail.shadow) * 4) / Math.min(1, detail.k); let k = 0; while (k < cells.length && cells[k] < t) k++; use(k); };
}
/** a body of small smooth parts throws its shadow with a tenth of its triangles; `part` keeps limbs apart that touch in the resting pose */
export function shadowTwin(m: THREE.Mesh, cell: number, part?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): void {
  const g = m.geometry, I = g.index; if (!I) return; const n = I.count, s = stack([I.array, coarse({ position: g.attributes.position.array, index: I.array, tag: (v) => (part ? part.getX(v) : 0) }, cell)], g.attributes.position.count);
  g.setIndex(new THREE.BufferAttribute(s.index, 1)); g.setDrawRange(0, n); m.onBeforeShadow = () => g.setDrawRange(n, s.cuts[2] - n); m.onAfterShadow = () => g.setDrawRange(0, n);
}
const drop = function (this: { array: unknown }) { this.array = null; };
/** The CPU copy is only needed until the graphics card has it: half the memory of a city. After a lost context the world builds these parts anew. */
export function forgetOne(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | THREE.GLBufferAttribute): void { (((a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data : a) as THREE.BufferAttribute).onUpload(drop as never); }
export function forget(g: THREE.BufferGeometry, keepIndex = false): THREE.BufferGeometry { for (const a of Object.values(g.attributes)) forgetOne(a); if (g.index && !keepIndex) forgetOne(g.index); return g; }
/** the same for the pixels of a texture that is never changed again */
export function forgetPixels<T extends THREE.Texture>(t: T): T { t.onUpdate = () => { const i = t.image as { width: number; height: number; data: unknown }; t.source.data = { width: i.width, height: i.height, data: null }; }; return t; }
