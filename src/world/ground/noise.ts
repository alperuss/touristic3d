/** Small tileable noise textures, computed once. Sampling them (with mipmaps) replaces per-pixel hash noise: cheaper and free of shimmer. */
import * as THREE from 'three';
import { rng } from '../../core/math';

const N = 512;
function lattice(n: number, seed: number) { const r = rng(seed), o = new Float32Array(n * n); for (let i = 0; i < o.length; i++) o[i] = r(); return o; }
/** adds one octave of periodic value noise with `n` cells per side (n divides N) */
function octave(out: Float32Array, size: number, n: number, amp: number, seed: number) {
  const g = lattice(n, seed), c = size / n, w = new Float32Array(c); for (let i = 0; i < c; i++) { const t = i / c; w[i] = t * t * (3 - 2 * t); }
  for (let y = 0; y < size; y++) { const j = (y / c) | 0, wy = w[y - j * c], a = j * n, b = ((j + 1) % n) * n; for (let i = 0; i < n; i++) { const i1 = (i + 1) % n, p = g[a + i] * (1 - wy) + g[b + i] * wy, q = g[a + i1] * (1 - wy) + g[b + i1] * wy, o = y * size + i * c; for (let x = 0; x < c; x++) out[o + x] += amp * (p + (q - p) * w[x] - 0.5); } }
}
function worley(size: number, n: number, seed: number): { f1: Float32Array; edge: Float32Array } {
  const r = rng(seed), px = new Float32Array(n * n), pz = new Float32Array(n * n), f1 = new Float32Array(size * size), edge = new Float32Array(size * size), c = size / n; for (let i = 0; i < n * n; i++) { px[i] = 0.12 + r() * 0.76; pz[i] = 0.12 + r() * 0.76; }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fx = (x + 0.5) / c, fy = (y + 0.5) / c, i = fx | 0, j = fy | 0; let a = 9, b = 9;
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const k = ((j + v + n) % n) * n + ((i + u + n) % n), dx = i + u + px[k] - fx, dy = j + v + pz[k] - fy, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    f1[y * size + x] = Math.sqrt(a); edge[y * size + x] = Math.sqrt(b) - Math.sqrt(a);
  }
  return { f1, edge };
}
const norm = (a: Float32Array) => { let m = 0, s = 0; for (const v of a) m += v; m /= a.length; for (const v of a) s += (v - m) ** 2; s = Math.sqrt(s / a.length) * 2.6 || 1; for (let i = 0; i < a.length; i++) a[i] = Math.min(1, Math.max(0, 0.5 + (a[i] - m) / s / 2)); return a; };
function texture(ch: Float32Array[], size: number) {
  const d = new Uint8Array(size * size * 4); ch.forEach((c, k) => { for (let i = 0; i < c.length; i++) d[i * 4 + k] = Math.round(Math.min(1, Math.max(0, c[i])) * 255); });
  const t = new THREE.DataTexture(d, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}
let a: THREE.DataTexture | undefined, w: THREE.DataTexture | undefined;
/** R soft fbm, G fine grain, B stone cells (0 centre .. 1 rim), A distance to cell borders of a coarse cell pattern (cracks). All centred on 0.5 except A. */
export function noiseTex(): THREE.DataTexture {
  if (a) return a; const s = N * N, f = new Float32Array(s), g = new Float32Array(s);
  for (const [n, amp] of [[4, 1], [8, 0.6], [16, 0.42], [32, 0.3], [64, 0.2], [128, 0.12]]) octave(f, N, n, amp, 11 + n);
  for (const [n, amp] of [[64, 0.5], [128, 0.9], [256, 1]]) octave(g, N, n, amp, 71 + n);
  const st = worley(N, 64, 5).f1, cr = worley(N, 10, 9).edge; for (let i = 0; i < s; i++) st[i] = Math.min(1, st[i] * 1.25);
  return (a = texture([norm(f), norm(g), st, cr], N));
}
/** water: RG slope, B height of a periodic wave field (many directional sines, so it never looks like clouds) */
export function waveTex(): THREE.DataTexture {
  if (w) return w; const n = 256, r = rng(77), h = new Float32Array(n * n), gx = new Float32Array(n * n), gz = new Float32Array(n * n), T = Math.PI * 2, cs = new Float32Array(n), sn = new Float32Array(n);
  for (let i = 0; i < n; i++) { cs[i] = Math.cos((T * i) / n); sn[i] = Math.sin((T * i) / n); }
  for (let k = 0; k < 56; k++) {
    const f = 2 + Math.pow(k / 56, 1.4) * 22, th = (r() - 0.5) * 2.5 + (k % 5 === 0 ? 1.7 : 0), kx = Math.round(Math.cos(th) * f), kz = Math.round(Math.sin(th) * f), ph = Math.floor(r() * n), q = Math.hypot(kx, kz); if (!q) continue; const am = 1 / Math.pow(q, 1.15);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (((kx * x + kz * y + ph) % n) + n) % n, o = y * n + x; h[o] += am * cs[i]; gx[o] -= am * kx * sn[i]; gz[o] -= am * kz * sn[i]; }
  }
  return (w = texture([norm(gx), norm(gz), norm(h), h.map(() => 1)], n));
}
