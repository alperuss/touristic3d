/** Far land of one z11 tile (10-20 km) from open elevation and land cover: a height mesh, a map of what covers it, and coarse houses for its towns. Runs in the ground worker. */
import type { AreaDef } from '../../contracts';
import { hash2 } from '../../core/math';
import { decodePng, distance, fromSea } from '../../geo/dem';
import { Frame, latOfTile } from '../../geo/frame';
import { decode, type Feat } from '../../geo/tiles';

export const FAR_Z = 11, SIDE = 128 /* quads per patch side */, CHUNKS = 4 /* groups of houses per side */;
export const MAP = 512, SHORE_M = 2 /* metres per step of the coded distance to the waterline */;
export interface PatchInput { area: AreaDef; x: number; y: number; dem: (ArrayBuffer | null)[] /* own, right, below, right below */; base: ArrayBuffer | null; houses: boolean; tall: number }
export interface Patch {
  cx: number; cz: number; w: number; d: number; position: Float32Array; normal: Int16Array; uv: Float32Array; sea: Uint8Array; lo: number; hi: number;
  /** RGBA: distance to the water (128 = shore, less = water), town, green, fields */
  map: Uint8Array;
  /** x, y, z, height | width, depth, turn, seed; `chunk[i]..chunk[i+1]` = houses of one group */
  houses: Float32Array; chunk: Uint32Array;
}

const heights = async (b: ArrayBuffer | null, x: number, y: number): Promise<Float32Array | null> => { if (!b) return null; try { const { data, ch } = await decodePng(b), o = new Float32Array(65536); for (let i = 0; i < 65536; i++) o[i] = data[i * ch] * 256 + data[i * ch + 1] + data[i * ch + 2] / 256 - 32768; return fromSea(o, FAR_Z, x, y); } catch { return null; } };
/** The open model holds broken points: needles of 300-4000 m in harbours and suburbs (Sydney, Rio, Hong Kong). What rises steeper than any real mountain of that size falls back to the land around it. */
export function despike(t: Float32Array, mpp: number): Float32Array {
  const S = 256, R = 4, a = 2.3 * mpp, b = a * Math.SQRT2, L = t.slice(), bad = new Uint8Array(S * S); let any = false; // L: the highest land with slopes of at most 66 degrees under the model (Sugarloaf, Lion's Head and the Santorini caldera stay)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x; let v = L[i]; if (x) v = Math.min(v, L[i - 1] + a); if (y) { v = Math.min(v, L[i - S] + a); if (x) v = Math.min(v, L[i - S - 1] + b); if (x < S - 1) v = Math.min(v, L[i - S + 1] + b); } L[i] = v; }
  for (let y = S - 1; y >= 0; y--) for (let x = S - 1; x >= 0; x--) { const i = y * S + x; let v = L[i]; if (x < S - 1) v = Math.min(v, L[i + 1] + a); if (y < S - 1) { v = Math.min(v, L[i + S] + a); if (x) v = Math.min(v, L[i + S - 1] + b); if (x < S - 1) v = Math.min(v, L[i + S + 1] + b); } L[i] = v; }
  for (let i = 0; i < S * S; i++) if (t[i] - L[i] > 60) { any = true; const x = i % S, y = (i / S) | 0; for (let v = Math.max(0, y - R); v <= Math.min(S - 1, y + R); v++) bad.fill(1, v * S + Math.max(0, x - R), v * S + Math.min(S - 1, x + R) + 1); } if (!any) return t;
  const run = (s: Float32Array, f: (a: number, b: number) => number) => { for (const [p, q] of [[1, S], [S, 1]]) { const o = new Float32Array(S * S); for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { let m = s[j * q + i * p]; for (let k = Math.max(0, i - R); k <= Math.min(S - 1, i + R); k++) m = f(m, s[j * q + k * p]); o[j * q + i * p] = m; } s = o; } return s; }, open = run(run(t, Math.min), Math.max);
  return t.map((v, i) => (bad[i] ? open[i] : v));
}
/** even-odd fill that only visits the rows an edge really crosses */
function fill(rings: number[][], n: number, x0: number, z0: number, sx: number, sz: number, out: Uint8Array, value: number) {
  const rows = new Map<number, number[]>();
  for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const a = (r[j + 1] - z0) / sz - 0.5, b = (r[i + 1] - z0) / sz - 0.5, lo = Math.max(0, Math.ceil(Math.min(a, b))), hi = Math.min(n - 1, Math.ceil(Math.max(a, b)) - 1); if (lo > hi) continue; const ax = (r[j] - x0) / sx, k = ((r[i] - r[j]) / sx) / (b - a);
    for (let y = lo; y <= hi; y++) { const q = rows.get(y), v = ax + (y - a) * k; if (q) q.push(v); else rows.set(y, [v]); }
  }
  for (const [y, h] of rows) { h.sort((a, b) => a - b); for (let k = 0; k + 1 < h.length; k += 2) { const a = Math.max(0, Math.ceil(h[k] - 0.5)), b = Math.min(n - 1, Math.floor(h[k + 1] - 0.5)); if (a <= b) out.fill(value, y * n + a, y * n + b + 1); } }
}
const h3 = (x: number, y: number, k: number) => hash2(x + k * 1013, y - k * 719);
const enum K { None, Town, Forest, Shrub, Crop, Bare }
const COVER: Record<string, K> = { urban: K.Town, forest: K.Forest, mangrove: K.Forest, shrub: K.Shrub, grass: K.Shrub, wetland: K.Shrub, moss: K.Shrub, crop: K.Crop, barren: K.Bare };
const USE: Record<string, K> = { residential: K.Town, developed: K.Town, commercial: K.Town, industrial: K.Town, education: K.Town, medical: K.Town, park: K.Shrub, cemetery: K.Shrub, golf: K.Shrub, forest: K.Forest };

export async function buildPatch(p: PatchInput): Promise<Patch> {
  const f = new Frame(p.area), r = f.rect(FAR_Z, p.x, p.y), cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, w = r.x1 - r.x0, d = r.z1 - r.z0, H = (await Promise.all(p.dem.map((b, i) => heights(b, p.x + (i & 1), p.y + (i >> 1))))).map((t) => t && despike(t, w / 256)), y0 = p.area.y0;
  const px = (i: number, j: number) => { const t = H[(j > 255 ? 2 : 0) + (i > 255 ? 1 : 0)] ?? H[0]; if (!t) return 0; const own = t === H[0]; return t[(own ? Math.min(255, j) : j & 255) * 256 + (own ? Math.min(255, i) : i & 255)]; };

  // --- what covers the land ----------------------------------------------------------------
  const N = MAP * 2, sx = w / N, sz = d / N, cls = new Uint8Array(N * N), wet = new Uint8Array(N * N);
  if (p.base) {
    const L = decode(p.base, f, FAR_Z, p.x, p.y, ['land_cover', 'land_use', 'land', 'water']), poly = (q: Feat) => q.type === 3, put = (l: Feat[] | undefined, t: Record<string, K>) => { for (const q of l ?? []) if (poly(q)) { const k = t[q.sub] ?? t[q.cls]; if (k) fill(q.parts, N, r.x0, r.z0, sx, sz, cls, k); } };
    put(L.land_cover, COVER); put(L.land_use, USE); put(L.land, { forest: K.Forest });
    for (const q of L.water ?? []) if (poly(q) && q.sub !== 'human_made') fill(q.parts, N, r.x0, r.z0, sx, sz, wet, q.sub === 'ocean' || q.cls === 'ocean' || q.cls === 'sea' || q.cls === 'strait' || q.cls === 'bay' ? 2 : 1);
  } else if (H[0]) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (px(x >> 2, y >> 2) <= 0) wet[y * N + x] = 2;
  const land = new Uint8Array(N * N); let anyWet = false, anyDry = false; for (let i = 0; i < N * N; i++) if (wet[i]) anyWet = true; else { land[i] = 1; anyDry = true; }
  const dl = anyWet && anyDry ? distance(land, N).d : null, dw = anyWet && anyDry ? distance(wet, N).d : null, map = new Uint8Array(MAP * MAP * 4), m = Math.min(sx, sz) / SHORE_M;
  for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) {
    let s = 0, t = 0, g = 0, c = 0; for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const k = (y * 2 + j) * N + x * 2 + i, v = cls[k]; s += dl && dw ? (wet[k] ? 0.5 - dl[k] : dw[k] - 0.5) * m : anyWet ? -128 : 127; if (v === K.Town) t++; else if (v === K.Forest) g += 1; else if (v === K.Shrub) g += 0.45; else if (v === K.Crop) c++; else if (v === K.None) g += 0.25; }
    const o = (y * MAP + x) * 4; map[o] = Math.max(0, Math.min(255, 128 + s / 4)); map[o + 1] = t * 63; map[o + 2] = g * 63; map[o + 3] = c * 63;
  }

  // --- height mesh with a skirt --------------------------------------------------------------
  const n = SIDE + 1, step = 256 / SIDE, V = n * n + 4 * n, position = new Float32Array(V * 3), normal = new Int16Array(V * 4), uv = new Float32Array(V * 2), sea = new Uint8Array(V), h = new Float32Array(n * n); let lo = 1e9, hi = -1e9;
  const wetAt = (i: number, j: number) => { const x = Math.min(N - 1, i * (N / SIDE)), y = Math.min(N - 1, j * (N / SIDE)); let o = 0, q = 0; for (const [a, b] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) { const v = wet[Math.max(0, y + b) * N + Math.max(0, x + a)]; if (v === 2) o++; else if (v) q++; } return { o, q }; };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const { o } = wetAt(i, j); let y = Math.max(px(i * step, j * step), -430); if (o >= 2) y = 0; else if (o && y < 0.4) y = 0.4; h[j * n + i] = y; sea[j * n + i] = o ? 255 : 0; }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, y = h[k] - y0, gx = (h[j * n + Math.min(SIDE, i + 1)] - h[j * n + Math.max(0, i - 1)]) / ((w / SIDE) * (i && i < SIDE ? 2 : 1)), gz = (h[Math.min(SIDE, j + 1) * n + i] - h[Math.max(0, j - 1) * n + i]) / ((d / SIDE) * (j && j < SIDE ? 2 : 1)), l = 32767 / Math.hypot(gx, 1, gz);
    position[k * 3] = (w * i) / SIDE - w / 2; position[k * 3 + 1] = y; position[k * 3 + 2] = f.z(latOfTile(p.y + j / SIDE, FAR_Z)) - cz; normal[k * 4] = -gx * l; normal[k * 4 + 1] = l; normal[k * 4 + 2] = -gz * l; uv[k * 2] = i / SIDE; uv[k * 2 + 1] = j / SIDE; if (y < lo) lo = y; if (y > hi) hi = y;
  }
  for (let e = 0; e < 4; e++) for (let i = 0; i < n; i++) { const k = e === 0 ? i : e === 1 ? SIDE * n + i : e === 2 ? i * n : i * n + SIDE, q = n * n + e * n + i; for (let c = 0; c < 3; c++) position[q * 3 + c] = position[k * 3 + c] - (c === 1 ? 90 : 0); for (let c = 0; c < 4; c++) normal[q * 4 + c] = normal[k * 4 + c]; uv[q * 2] = uv[k * 2]; uv[q * 2 + 1] = uv[k * 2 + 1]; sea[q] = sea[k]; }

  // --- coarse houses ---------------------------------------------------------------------------
  const groups: number[][] = Array.from({ length: CHUNKS * CHUNKS }, () => []);
  if (p.houses) {
    const g = 50, X0 = Math.ceil(r.x0 / g), X1 = Math.floor(r.x1 / g), Z0 = Math.ceil(r.z0 / g), Z1 = Math.floor(r.z1 / g);
    for (let b = Z0; b < Z1; b++) for (let a = X0; a < X1; a++) {
      const r0 = h3(a, b, 1), r1 = h3(a, b, 2), r2 = h3(a, b, 3), r3 = h3(a, b, 4), qx = Math.floor(a / 9), qz = Math.floor(b / 9), x0 = (a + 0.5 + (r0 - 0.5) * 0.4) * g, z0 = (b + 0.5 + (r1 - 0.5) * 0.4) * g, x = x0 + 80 * Math.sin(z0 / 190 + 2 * Math.sin(x0 / 900)) + 60 * Math.sin(z0 / 71), z = z0 + 90 * Math.sin(x0 / 230 + 2 * Math.sin(z0 / 1100)), turn = Math.atan((80 / 190) * Math.cos(z0 / 190 + 2 * Math.sin(x0 / 900)) + (60 / 71) * Math.cos(z0 / 71)) * 0.8 + (h3(qx, qz, 7) > 0.6 ? 1.57 : 0), u = (x - r.x0) / w, v = (z - r.z0) / d; if (u <= 0 || v <= 0 || u >= 1 || v >= 1) continue;
      const o = (Math.floor(v * MAP) * MAP + Math.floor(u * MAP)) * 4; if (map[o] < 142 || map[o + 1] / 252 < 0.3 + r2 * 0.55) continue;
      const fx = u * SIDE, fz = v * SIDE, i = Math.floor(fx), j = Math.floor(fz), y = (h[j * n + i] * (1 - fx + i) + h[j * n + i + 1] * (fx - i)) * (1 - fz + j) + (h[(j + 1) * n + i] * (1 - fx + i) + h[(j + 1) * n + i + 1] * (fx - i)) * (fz - j) - y0, dense = h3(Math.floor(a / 26), Math.floor(b / 26), 5), tower = dense > 0.8 && r3 > 0.75;
      const tall = tower ? p.tall * (1.6 + 3 * r2 * dense) : p.tall * (0.65 + 0.7 * r3 * (0.6 + 0.6 * dense)); groups[Math.floor(v * CHUNKS) * CHUNKS + Math.floor(u * CHUNKS)].push(x - cx, y - 2, z - cz, tall + 2, tower ? 18 + 10 * r0 : 20 + 22 * r0, tower ? 18 + 8 * r1 : 12 + 14 * r1, turn + (r2 > 0.8 ? 0.6 : 0), r2);
    }
  }
  const chunk = new Uint32Array(groups.length + 1); groups.forEach((q, i) => { chunk[i + 1] = chunk[i] + q.length / 8; }); const houses = new Float32Array(chunk[groups.length] * 8); groups.forEach((q, i) => houses.set(q, chunk[i] * 8));
  return { cx, cz, w, d, position, normal, uv, sea, lo, hi, map, houses, chunk };
}
/** triangles of a patch at every `step`-th vertex, plus its skirt */
export function patchIndex(step: number): Uint32Array {
  const n = SIDE + 1, o: number[] = []; for (let j = 0; j < SIDE; j += step) for (let i = 0; i < SIDE; i += step) { const a = j * n + i, b = a + step, c = a + step * n, e = c + step; o.push(a, c, b, b, c, e); }
  for (let s = 0; s < 4; s++) for (let i = 0; i < SIDE; i += step) { const k = (q: number) => (s === 0 ? q : s === 1 ? SIDE * n + q : s === 2 ? q * n : q * n + SIDE), a = k(i), b = k(i + step), c = n * n + s * n + i, e = c + step; o.push(a, b, c, b, e, c, a, c, b, b, c, e); /* seen from both sides */ }
  return Uint32Array.from(o);
}
