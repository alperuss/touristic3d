/**
 * One mesh for a whole block or the whole horizon, but only the stretch of its index list that is in sight is drawn: the triangles are
 * sorted so that what lies together is listed together. No extra draw calls, no copies.
 */
import * as THREE from 'three';
import type { LandMesh } from './pen';

/** numbers per piece: first index, number of indices, middle x, y, z, radius */
export const ROW = 6;
/** place of a square on a curve that visits all n x n (a power of two) neighbour by neighbour */
export function curve(n: number, x: number, y: number): number { let d = 0; for (let s = n >> 1; s > 0; s >>= 1) { const a = x & s ? 1 : 0, b = y & s ? 1 : 0; d += s * s * ((3 * a) ^ b); if (!b) { if (a) { x = n - 1 - x; y = n - 1 - y; } [x, y] = [y, x]; } } return d; }

/** sorts the triangles of a block of w x d metres around the origin into 8 x 8 squares. @returns the squares that hold something, in order */
export function bySquare(m: LandMesh, w: number, d: number, n = 8): Float32Array {
  const I = m.index, P = m.position, nt = I.length / 3, at = new Uint16Array(nt), size = new Uint32Array(n * n + 1), q = (v: number, s: number) => Math.min(n - 1, Math.max(0, Math.floor((v / s + 0.5) * n)));
  for (let t = 0; t < nt; t++) { const a = I[t * 3] * 3, b = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3, k = curve(n, q((P[a] + P[b] + P[c]) / 3, w), q((P[a + 2] + P[b + 2] + P[c + 2]) / 3, d)); at[t] = k; size[k + 1]++; }
  for (let k = 0; k < n * n; k++) size[k + 1] += size[k]; const next = size.slice(), O = I.slice(), box = new Float32Array(n * n * 6); for (let k = 0; k < n * n; k++) box.set([1e9, 1e9, 1e9, -1e9, -1e9, -1e9], k * 6);
  for (let t = 0; t < nt; t++) { const k = at[t], o = next[k]++ * 3; for (let e = 0; e < 3; e++) { const v = (O[o + e] = I[t * 3 + e]) * 3; for (let j = 0; j < 3; j++) { const s = P[v + j]; if (s < box[k * 6 + j]) box[k * 6 + j] = s; if (s > box[k * 6 + j + 3]) box[k * 6 + j + 3] = s; } } }
  m.index = O; const rows: number[] = []; for (let k = 0; k < n * n; k++) if (size[k + 1] > size[k]) { const [a, b, c, x, y, z] = box.subarray(k * 6); rows.push(size[k] * 3, (size[k + 1] - size[k]) * 3, (a + x) / 2, (b + y) / 2, (c + z) / 2, Math.hypot(x - a, y - b, z - c) / 2); } return Float32Array.from(rows);
}
/** from the first to the last piece that passes the test. @returns the number of indices, `out` = first index and that number */
export function stretch(rows: Float32Array, out: [number, number], test: (x: number, y: number, z: number, r: number) => boolean): number {
  let a = -1, b = 0; for (let i = 0; i < rows.length; i += ROW) if (test(rows[i + 2], rows[i + 3], rows[i + 4], rows[i + 5])) { if (a < 0) a = rows[i]; b = rows[i] + rows[i + 1]; } out[0] = Math.max(0, a); return (out[1] = a < 0 ? 0 : b - a);
}
/** The same for pieces that lie around the viewer in a circle and an index list that stands there twice: the longest gap out of sight is left out, so what is drawn may run over the end into the second copy. */
export function round(rows: Float32Array, out: [number, number], test: (x: number, y: number, z: number, r: number) => boolean): number {
  const n = rows.length / ROW; let first = -1, last = -1, gap = 0, from = 0, to = 0; for (let k = 0; k < n; k++) { const i = k * ROW; if (!rows[i + 1] || !test(rows[i + 2], rows[i + 3], rows[i + 4], rows[i + 5])) continue; if (first < 0) first = k; else if (k - last > gap) { gap = k - last; from = k; to = last; } last = k; }
  if (first < 0) return (out[0] = out[1] = 0); if (first + n - last >= gap) { from = first; to = last; } const all = rows[(n - 1) * ROW] + rows[(n - 1) * ROW + 1], a = rows[from * ROW], b = rows[to * ROW] + rows[to * ROW + 1]; out[0] = a; return (out[1] = from <= to ? b - a : all - a + b);
}
const pv = new THREE.Matrix4(), ball = new THREE.Sphere(), F = new THREE.Frustum();
/** what a camera sees of things around `o` */
export function sight(c: THREE.Camera, o: { x: number; y: number; z: number } = zero): (x: number, y: number, z: number, r: number) => boolean { F.setFromProjectionMatrix(pv.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem, (c as THREE.PerspectiveCamera).reversedDepth); return (x, y, z, r) => { ball.center.set(x + o.x, y + o.y, z + o.z); ball.radius = r; return F.intersectsSphere(ball); }; }
const zero = { x: 0, y: 0, z: 0 };
/** a mesh that draws the stretch `seen`, and `dark` for the sun */
export function stretched(m: THREE.Mesh, seen: [number, number], dark = seen): void { const g = m.geometry; m.onBeforeRender = () => g.setDrawRange(seen[0], seen[1]); m.onBeforeShadow = () => g.setDrawRange(dark[0], dark[1]); }
