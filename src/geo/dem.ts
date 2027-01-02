/** Elevation: terrarium PNG tiles -> clean land surface + water levels for a block. */
import { levelGround, placeHeroes } from '../world/landmarks/hero/table';
import { BLOCK_Z, CELLS, GRID, CELL_Z } from '../contracts';
import { type Frame, type Rect, keyTile, latOfTile, tileKey } from './frame';
import { decode, polygons, type TileSource } from './tiles';

/** Minimal PNG reader (8 bit RGB/RGBA, not interlaced): exact bytes, no colour management, works in Node too. */
export async function decodePng(buf: ArrayBuffer): Promise<{ w: number; h: number; ch: number; data: Uint8Array }> {
  const d = new DataView(buf), u = new Uint8Array(buf); let p = 8, w = 0, h = 0, ch = 3; const idat: Uint8Array[] = [];
  while (p < buf.byteLength) {
    const n = d.getUint32(p), t = String.fromCharCode(u[p + 4], u[p + 5], u[p + 6], u[p + 7]);
    if (t === 'IHDR') { w = d.getUint32(p + 8); h = d.getUint32(p + 12); ch = u[p + 17] === 6 ? 4 : u[p + 17] === 2 ? 3 : u[p + 17] === 0 ? 1 : 0; if (!ch || u[p + 16] !== 8 || u[p + 20]) throw new Error('unsupported png'); }
    else if (t === 'IDAT') idat.push(u.subarray(p + 8, p + 8 + n)); else if (t === 'IEND') break;
    p += 12 + n;
  }
  const raw = new Uint8Array(await new Response(new Blob(idat as BlobPart[]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  const s = w * ch, out = new Uint8Array(s * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (s + 1)], a = y * (s + 1) + 1, o = y * s;
    for (let i = 0; i < s; i++) {
      const L = i >= ch ? out[o + i - ch] : 0, U = y ? out[o + i - s] : 0, C = i >= ch && y ? out[o + i - s - ch] : 0; let v = raw[a + i];
      if (f === 1) v += L; else if (f === 2) v += U; else if (f === 3) v += (L + U) >> 1;
      else if (f === 4) { const q = L + U - C, pa = Math.abs(q - L), pb = Math.abs(q - U), pc = Math.abs(q - C); v += pa <= pb && pa <= pc ? L : pb <= pc ? U : C; }
      out[o + i] = v;
    }
  }
  return { w, h, ch, data: out };
}
const decoded = new WeakMap<ArrayBuffer, Promise<Float32Array>>(); // nine blocks read the same tile
export async function demTile(src: TileSource, z: number, x: number, y: number): Promise<Float32Array | null> {
  const b = await src.dem(z, x, y); if (!b) return null; let p = decoded.get(b); if (!p) decoded.set(b, (p = heights(b).then((h) => fromSea(h, z, x, y)))); return p;
}
/** The model behind the tiles has pixels of 25-30 m: this level (10-19 m) holds all of it, in a third of the tiles that the level of the blocks takes. */
export const DEM_Z = BLOCK_Z - 1;
/** the tiles that hold a block and its surroundings */
export function demTiles(bx: number, by: number): [number, number][] { const o: [number, number][] = []; for (let y = (by - 1) >> 1; y <= (by + 1) >> 1; y++) for (let x = (bx - 1) >> 1; x <= (bx + 1) >> 1; x++) o.push([x, y]); return o; }
const quarters = new WeakMap<Float32Array, Float32Array[]>();
/** one quarter of a tile, drawn out to the pixels of the next finer level */
function quarter(t: Float32Array, qx: number, qy: number): Float32Array {
  let l = quarters.get(t); if (!l) quarters.set(t, (l = [])); const k = qy * 2 + qx; if (l[k]) return l[k]; const o = (l[k] = new Float32Array(65536)), I = new Uint8Array(256), J = new Uint8Array(256);
  const at = (i: number, q: number) => Math.min(254.999, Math.max(0, i / 2 - 0.25 + q * 128)), W = new Float32Array(256), V = new Float32Array(256); for (let i = 0; i < 256; i++) { const u = at(i, qx), v = at(i, qy); I[i] = u; W[i] = u - I[i]; J[i] = v; V[i] = v - J[i]; }
  for (let y = 0; y < 256; y++) for (let x = 0, r = J[y] * 256, v = V[y]; x < 256; x++) { const i = r + I[x], u = W[x]; o[y * 256 + x] = (t[i] * (1 - u) + t[i + 1] * u) * (1 - v) + (t[i + 256] * (1 - u) + t[i + 257] * u) * v; } return o;
}
/** heights of a block and its eight neighbours */
async function around(src: TileSource, bx: number, by: number): Promise<(Float32Array | null)[]> {
  const T = new Map(await Promise.all(demTiles(bx, by).map(async ([x, y]) => [`${x}/${y}`, await demTile(src, DEM_Z, x, y)] as const))), nine = [-1, 0, 1].flatMap((dy) => [-1, 0, 1].map((dx) => [bx + dx, by + dy] as const));
  if (![...T.values()].some((t) => t)) return Promise.all(nine.map(([x, y]) => demTile(src, BLOCK_Z, x, y))); // a packed city from before
  return nine.map(([x, y]) => { const t = T.get(`${x >> 1}/${y >> 1}`); return t ? quarter(t, x & 1, y & 1) : null; });
}
/**
 * The Caspian lies 28 m below the oceans. Around it heights are counted from its own surface, so "the sea is at 0" holds in Baku too
 * and no quay becomes a cliff. The shift fades out over a degree and a half inland, where nobody sees the sea.
 */
export function fromSea(h: Float32Array, z: number, x: number, y: number): Float32Array {
  aboveSea(h, z, x, y); const n = 2 ** z, ramp = (v: number, a: number, b: number) => Math.min(1, Math.max(0, Math.min(v - a, b - v) / 1.5 + 1)), lon = (i: number) => ((x + i / 256) / n) * 360 - 180;
  if (lon(256) < 45 || lon(0) > 56) return h; const u = Float32Array.from({ length: 256 }, (_, i) => ramp(lon(i), 46.5, 54.5));
  for (let j = 0; j < 256; j++) { const k = 28 * ramp(latOfTile(y + j / 256, z), 36.3, 47.4); if (k) for (let i = 0; i < 256; i++) h[j * 256 + i] += k * u[i]; } return h;
}
/**
 * North of 60 degrees the elevation tiles take their land from satellite pictures measured against the ideal ellipsoid, not the sea: all of
 * Iceland stands on a cliff of 65 m, Helsinki on one of 17. Metres to take off; 0 where the tiles are right (Norway, Scotland, Alaska).
 */
export function lifted(lat: number, lon: number): number {
  if (lat < 60) return 0; if (lon > -25.5 && lon < -12.5 && lat > 62.8 && lat < 67.5) return 65 - (lon + 22) * 0.57; if (lon > -8.5 && lon < -5.5 && lat < 63) return 55; if (lon > -56 && lon < -42 && lat < 76) return 27; if (lat > 74 && lat < 82 && lon > 8 && lon < 36) return 36;
  if (lat > 68.8 && lon < 30 || lat > 71.5 || lon < 12.3 + Math.max(0, lat - 62) * 0.9 || lon > 60) return 0; return lon > 31 ? 14 : 17.5 + (25 - lon) * 0.8;
}
/** the sea in those tiles is at 0 already: what lies between it and the lifted shore becomes a low beach */
function aboveSea(h: Float32Array, z: number, x: number, y: number): void {
  const n = 2 ** z; if (latOfTile(y, z) < 60) return; for (let j = 0; j < 256; j++) { const lat = latOfTile(y + j / 256, z); if (lat < 60) return; for (let i = 0; i < 256; i++) { const k = j * 256 + i; if (h[k] <= 2) continue; const d = lifted(lat, ((x + i / 256) / n) * 360 - 180); if (d) h[k] = Math.max(2, h[k] - d); } }
}
async function heights(b: ArrayBuffer): Promise<Float32Array> {
  const { data, ch } = await decodePng(b), out = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) out[i] = data[i * ch] * 256 + data[i * ch + 1] + data[i * ch + 2] / 256 - 32768;
  return out;
}

// --- raster helpers on a square Float32 grid -------------------------------------------
/** three running means one after another look like the bell curve and cost the same at every width */
function boxes(src: Float32Array, n: number, sigma: number): Float32Array {
  const lo = Math.floor(Math.sqrt(4 * sigma * sigma + 1)), w0 = lo % 2 ? lo : lo - 1, few = Math.round((12 * sigma * sigma - 3 * w0 * w0 - 12 * w0 - 9) / (-4 * w0 - 4)); let a = new Float32Array(src), b = new Float32Array(n * n); const sum = new Float64Array(n);
  for (let k = 0; k < 3; k++) {
    const r = ((k < few ? w0 : w0 + 2) - 1) >> 1, f = 1 / (2 * r + 1);
    for (let y = 0; y < n; y++) { const q = y * n, e = q + n - 1; let s = a[q] * (r + 1); for (let i = 1; i <= r; i++) s += a[Math.min(e, q + i)]; for (let x = 0; x < n; x++) { b[q + x] = s * f; s += a[Math.min(e, q + x + r + 1)] - a[Math.max(q, q + x - r)]; } }
    for (let x = 0; x < n; x++) sum[x] = b[x] * (r + 1); for (let i = 1; i <= r; i++) for (let x = 0, q = Math.min(n - 1, i) * n; x < n; x++) sum[x] += b[q + x];
    for (let y = 0; y < n; y++) { const q = y * n, u = Math.min(n - 1, y + r + 1) * n, d = Math.max(0, y - r) * n; for (let x = 0; x < n; x++) { a[q + x] = sum[x] * f; sum[x] += b[u + x] - b[d + x]; } }
  }
  return a;
}
export function blur(src: Float32Array, n: number, sigma: number): Float32Array {
  if (sigma >= 3) return boxes(src, n, sigma);
  const r = Math.ceil(sigma * 2.6), k = new Float32Array(r + 1); let s = 0;
  for (let i = 0; i <= r; i++) { k[i] = Math.exp((-i * i) / (2 * sigma * sigma)); s += i ? 2 * k[i] : k[i]; }
  for (let i = 0; i <= r; i++) k[i] /= s;
  const t = new Float32Array(n * n), o = new Float32Array(n * n), row = new Float32Array(n + 2 * r), k0 = k[0]; // one line with its ends drawn out: no question about the border in the inner loop
  for (let y = 0; y < n; y++) { const a = y * n; row.set(src.subarray(a, a + n), r); row.fill(src[a], 0, r); row.fill(src[a + n - 1], r + n); for (let x = 0; x < n; x++) { const c = x + r; let v = row[c] * k0; for (let i = 1; i <= r; i++) v += k[i] * (row[c - i] + row[c + i]); t[a + x] = v; } }
  for (let y = 0; y < n; y++) { const a = y * n; for (let x = 0; x < n; x++) o[a + x] = t[a + x] * k0; for (let i = 1; i <= r; i++) { const u = Math.max(0, y - i) * n, d = Math.min(n - 1, y + i) * n, w = k[i]; for (let x = 0; x < n; x++) o[a + x] += w * (t[u + x] + t[d + x]); } }
  return o;
}
/** two-pass chamfer distance (in pixels) to the nearest set pixel, plus the index of that pixel */
export function distance(mask: Uint8Array, n: number): { d: Float32Array; near: Int32Array } {
  const d = new Float32Array(n * n).fill(1e9), near = new Int32Array(n * n).fill(-1);
  for (let i = 0; i < n * n; i++) if (mask[i]) { d[i] = 0; near[i] = i; }
  const relax = (i: number, j: number, c: number) => { if (d[j] + c < d[i]) { d[i] = d[j] + c; near[i] = near[j]; } };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; if (x) relax(i, i - 1, 1); if (y) { relax(i, i - n, 1); if (x) relax(i, i - n - 1, 1.414); if (x < n - 1) relax(i, i - n + 1, 1.414); } }
  for (let y = n - 1; y >= 0; y--) for (let x = n - 1; x >= 0; x--) { const i = y * n + x; if (x < n - 1) relax(i, i + 1, 1); if (y < n - 1) { relax(i, i + n, 1); if (x < n - 1) relax(i, i + n + 1, 1.414); if (x) relax(i, i + n - 1, 1.414); } }
  return { d, near };
}
/** even-odd scanline fill of rings (x,z metres) at pixel centres; every edge only visits the rows it crosses (towns have ten thousand houses, coasts ten thousand corners) */
const rows: number[][] = [];
export function rasterize(rings: number[][], n: number, x0: number, z0: number, sx: number, sz: number, out: Uint8Array, value: number) {
  let lo = n, hi = -1; while (rows.length < n) rows.push([]);
  for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const a = r[j + 1], b = r[i + 1]; if (a === b) continue; const y0 = Math.max(0, Math.floor(((a < b ? a : b) - z0) / sz - 1.5)), y1 = Math.min(n - 1, Math.ceil(((a < b ? b : a) - z0) / sz + 0.5));
    for (let y = y0; y <= y1; y++) { const zz = z0 + (y + 0.5) * sz; if (a <= zz === b <= zz) continue; rows[y].push(r[j] + ((zz - a) / (b - a)) * (r[i] - r[j])); if (y < lo) lo = y; if (y > hi) hi = y; }
  }
  for (let y = lo; y <= hi; y++) {
    const hits = rows[y]; if (!hits.length) continue; if (hits.length === 2) { if (hits[0] > hits[1]) { const t = hits[0]; hits[0] = hits[1]; hits[1] = t; } } else hits.sort((a, b) => a - b);
    for (let k = 0; k + 1 < hits.length; k += 2) { const a = Math.max(0, Math.ceil((hits[k] - x0) / sx - 0.5)), b = Math.min(n - 1, Math.floor((hits[k + 1] - x0) / sx - 0.5)); for (let x = a; x <= b; x++) out[y * n + x] = value; }
    hits.length = 0;
  }
}

/** Land surface and water level of one block, sampled on the terrain node grid (CELLS*GRID+1 nodes per side). */
export interface BlockDem { n: number; rect: Rect; land: Float32Array; water: Float32Array /* level, only meaningful near water */; pin: Uint8Array /* 1 = levelled under a landmark, stays */; doubt: Float32Array /* metres of roofs that were taken off around here: how little the land height can be trusted */ }
const N = CELLS * GRID + 1;
/** Bilinear-free, two-triangle interpolation identical to the ground mesh. */
export function sampleGrid(g: Float32Array, n: number, r: Rect, x: number, z: number): number {
  const fx = Math.min(Math.max(((x - r.x0) / (r.x1 - r.x0)) * (n - 1), 0), n - 1.0001), fz = Math.min(Math.max(((z - r.z0) / (r.z1 - r.z0)) * (n - 1), 0), n - 1.0001);
  const ix = fx | 0, iz = fz | 0, u = fx - ix, v = fz - iz, i = iz * n + ix, a = g[i], d = g[i + n + 1];
  return u >= v ? a + (g[i + 1] - a) * u + (d - g[i + 1]) * v : a + (d - g[i + n]) * u + (g[i + n] - a) * v;
}

/** `sea`, `inland`: water polygon rings in local metres (may overhang the block; the DEM margin uses them). */
/** the lowest value within `r` pixels in x and y, in `a`; looks at every pixel a few times only, however wide */
function lowest(a: Float32Array, b: Float32Array, n: number, r: number): void {
  const w = 2 * r + 1, m = n + 2 * r, line = new Float32Array(m).fill(1e9), up = new Float32Array(m), down = new Float32Array(m);
  for (let axis = 0; axis < 2; axis++) { const [s, t] = axis ? [b, a] : [a, b], p = axis ? n : 1, q = axis ? 1 : n; // blocks of `w`: the best so far from the left and from the right
    for (let j = 0; j < n; j++) { for (let i = 0, k = j * q; i < n; i++, k += p) line[r + i] = s[k]; for (let i = 0; i < m; i++) up[i] = i % w && up[i - 1] < line[i] ? up[i - 1] : line[i]; for (let i = m - 1; i >= 0; i--) down[i] = i < m - 1 && (i + 1) % w && down[i + 1] < line[i] ? down[i + 1] : line[i]; for (let i = 0, k = j * q; i < n; i++, k += p) { const u = down[i], v = up[i + w - 1]; t[k] = u < v ? u : v; } } }
}
/** Elevation models see roofs and tree tops. A minimum followed by a maximum over r pixels keeps hills and drops everything narrower than that. */
function opened(h: Float32Array, ok: Uint8Array, n: number, r: number): Float32Array {
  const w = new Float32Array(n * n), v = new Float32Array(n * n); for (let i = 0; i < n * n; i++) if (ok[i]) { w[i] = 1; v[i] = h[i]; } // light smoothing first: single low pixels must not dig holes
  const bw = blur(w, n, 1.2), bv = blur(v, n, 1.2); const a = new Float32Array(n * n), b = new Float32Array(n * n); for (let i = 0; i < n * n; i++) a[i] = ok[i] ? bv[i] / bw[i] : 1e9;
  for (const sg of [1, -1]) {
    if (sg < 0) for (let i = 0; i < n * n; i++) if (a[i] > 1e8) a[i] = -1e9;
    if (sg < 0) for (let i = 0; i < n * n; i++) a[i] = -a[i]; // the highest is the lowest upside down
    lowest(a, b, n, r); if (sg < 0) for (let i = 0; i < n * n; i++) a[i] = -a[i];
  }
  return a;
}
/**
 * Coastal plains (Amsterdam, Venice, Copenhagen): the streets lie 1-2 m above the sea, the model shows 8-13 m of roofs between the canals.
 * Where nothing around rises above some twenty metres the relief is pressed down; what is lost of a real rise of a few metres nobody misses.
 */
function plains(tiles: (Float32Array | null)[], L: Float32Array, S: number, M: number, sx: number): void {
  const n = 96, c = new Float32Array(n * n); let low = false; tiles.forEach((t, k) => { if (!t) return; const X = (k % 3) * 32, Y = Math.floor(k / 3) * 32; for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) { let s = 0; for (let j = 0; j < 8; j += 2) for (let i = 0; i < 8; i += 2) s += Math.max(0, t[(y * 8 + j) * 256 + x * 8 + i]); c[(Y + y) * n + X + x] = s / 16; } });
  const r = Math.min(24, Math.round(500 / (8 * sx))); let a = c, b = new Float32Array(n * n); for (let axis = 0; axis < 2; axis++) { const p = axis ? n : 1, q = axis ? 1 : n; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let m = 0; for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) m = Math.max(m, a[j * q + k * p]); b[j * q + i * p] = m; } [a, b] = [b, axis ? b : new Float32Array(n * n)]; }
  for (let i = 0; i < n * n; i++) { const t = Math.min(1, Math.max(0, (a[i] - 17) / 10)); a[i] = 1 - t * t * (3 - 2 * t); low ||= a[i] > 0; } if (!low) return; const P = blur(a, n, 2.2);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x; if (!(L[i] > 1.4)) continue; const fx = (x - M + 256) / 8 - 0.5, fy = (y - M + 256) / 8 - 0.5, ix = fx | 0, iy = fy | 0, u = fx - ix, v = fy - iy, k = iy * n + ix, f = (P[k] * (1 - u) + P[k + 1] * u) * (1 - v) + (P[k + n] * (1 - u) + P[k + n + 1] * u) * v; L[i] = 1.4 + (L[i] - 1.4) * (1 - 0.8 * f); }
}
/**
 * Among towers the whole model is roof: Hong Kong's waterfront streets lie 40-80 m up. Such quarters stand on low, often reclaimed land,
 * so near the sea the land is held under a gentle rise from the shore, but only where many roofs were taken off AND tall buildings
 * really stand (a rock or an old town on a hill keeps its height). Everything comes from whole tiles, so neighbouring blocks agree.
 */
async function lowShore(src: TileSource, frame: Frame, bx: number, by: number, M: number, S: number, sx: number, tiles: (Float32Array | null)[], v: Float32Array, off: Float32Array, guess = false): Promise<void> {
  const F = new Uint8Array(768 * 768), d = new Float32Array(S * S), sea = new Uint8Array(S * S); let any = false; // the sea is looked for on all nine tiles, else a block would not know of a shore that its neighbour sees
  tiles.forEach((t, k) => { if (!t) return; const X = (k % 3) * 256, Y = Math.floor(k / 3) * 256; for (let i = 0; i < 65536; i++) if (t[i] < 0.5) { F[(Y + (i >> 8)) * 768 + X + (i & 255)] = 1; any = true; } }); if (!any) return;
  { const D = distance(F, 768).d; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const k = (y - M + 256) * 768 + x - M + 256; d[y * S + x] = D[k]; sea[y * S + x] = F[k]; } }
  const doubt = blur(off, S, 60 / sx), top = (m: number) => (m > 1000 ? 1e9 : 4 + 0.1 * Math.max(0, m - 330) + 0.25 * Math.max(0, m - 700)), ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  let n = 0; for (let i = 0; i < S * S; i++) if (doubt[i] > 2.5 && v[i] > top(d[i] * sx) + 1) n++; if (n * sx * sx < 5000) return;
  const mass = new Float32Array(S * S).fill(guess ? 1e3 : 0), reach = Math.ceil(156 / sx), ask = new Set<number>(); // only the tiles whose houses count for a doubtful pixel
  if (!guess) for (let y = 0; y < S; y += 3) for (let x = 0; x < S; x += 3) { const i = y * S + x; if (doubt[i] > 1.4 && v[i] > top(d[i] * sx)) for (const p of [-reach, reach]) for (const q of [-reach, reach]) ask.add((Math.floor((y - M + q) / 256) + 1) * 3 + Math.floor((x - M + p) / 256) + 1); }
  await Promise.all([-1, 0, 1].flatMap((dy) => [-1, 0, 1].map(async (dx) => {
    if (!ask.has((dy + 1) * 3 + dx + 1)) return; const b = await src.vector('buildings', BLOCK_Z, bx + dx, by + dy); if (!b) return; const r = frame.rect(BLOCK_Z, bx + dx, by + dy), g = new Uint8Array(65536);
    for (const f of decode(b, frame, BLOCK_Z, bx + dx, by + dy, ['building']).building ?? []) if (f.type === 3) { const h = Math.min(60, Number(f.p.height ?? (Number(f.p.num_floors) || 3) * 3.2)); for (const p of polygons(f)) rasterize(p, 256, r.x0, r.z0, (r.x1 - r.x0) / 256, (r.z1 - r.z0) / 256, g, h); }
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { const X = x + dx * 256 + M, Y = y + dy * 256 + M; if (X >= 0 && Y >= 0 && X < S && Y < S) mass[Y * S + X] = g[y * 256 + x]; }
  })));
  const m = blur(mass, S, 60 / sx), cut = new Float32Array(S * S); for (let i = 0; i < S * S; i++) { const t = top(d[i] * sx); if (v[i] > t) cut[i] = (t - v[i]) * ss(1.5, 5, doubt[i]) * ss(2.5, 6.5, m[i]); }
  const soft = blur(cut, S, 45 / sx); for (let i = 0; i < S * S; i++) if (!sea[i]) v[i] = Math.max(v[i] + soft[i], Math.min(v[i], 3)); // no cliff where the towers end
}
export async function buildDem(src: TileSource, frame: Frame, key: number, sea: number[][][], inland: number[][][], guess = false /* a search does not wait for megabytes of houses: where many roofs were taken off near the sea, they are taken for towers */): Promise<BlockDem> {
  const [bx, by] = keyTile(BLOCK_Z, key), rect = frame.rect(BLOCK_Z, bx, by), y0 = frame.a.y0, sx = (rect.x1 - rect.x0) / 256, sz = (rect.z1 - rect.z0) / 256, OPEN = 70 / sx; // metres -> pixels
  const M = Math.min(120, Math.max(40, Math.ceil(2 * OPEN + 78 / sx) + 5)), S = 256 + 2 * M; // the margin holds the reach of all filters, so neighbouring blocks agree
  const tiles = await around(src, bx, by);
  const h = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const gx = x - M + 256, gy = y - M + 256, t = tiles[(gy >> 8) * 3 + (gx >> 8)] ?? tiles[4]; h[y * S + x] = t ? t[(gy & 255) * 256 + (gx & 255)] : 0; }
  const ox = rect.x0 - M * sx, oz = rect.z0 - M * sz;
  const wet = new Uint8Array(S * S); // 1 inland, 2 sea
  for (const p of inland) rasterize(p, S, ox, oz, sx, sz, wet, 1);
  for (const p of sea) rasterize(p, S, ox, oz, sx, sz, wet, 2);
  // land smoothed without letting water pull it down; the source is a 25-30 m model with roof noise in dense quarters
  const land = new Uint8Array(S * S), w = new Float32Array(S * S), v = new Float32Array(S * S); let any = false, anySea = false, anyInland = false;
  for (let i = 0; i < S * S; i++) { if (wet[i] === 2) anySea = true; else if (wet[i] === 1) anyInland = true; } // both flags first: they decide what a depth means
  const q: number[] = []; if (anyInland) for (let i = 0; i < S * S; i += 7) if (!wet[i] && h[i] > -500) q.push(h[i]); q.sort((a, b) => a - b); const p = q.length > 50 ? q[Math.floor(q.length * 0.05)] : NaN;
  // the depths of a sea reach over its shores and are no ground; without a sea it is a valley below its level (Dead Sea, Death Valley)
  const valley = !anySea && (!anyInland || p < -30), bottom = valley ? -500 : -30; for (let i = 0; i < S * S; i++) if (!wet[i] && !(h[i] < bottom)) { land[i] = 1; w[i] = 1; v[i] = h[i]; any = true; }
  // harbours and lakes carry depths (or plain rubbish, -1800 m in Sydney) in the source: water never lies below its lowest shores
  if (anyInland) { const low = p > 0.3 ? 0 : (valley ? q[0] /* its slopes go far below the twentieth part */ : p) - 1.5; if (low < 0.1) for (let i = 0; i < S * S; i++) if (h[i] < low) h[i] = low; }
  const off = new Float32Array(S * S); if (any) { const o = opened(h, land, S, Math.round(OPEN)); for (let i = 0; i < S * S; i++) if (land[i] && o[i] > -1e8) { off[i] = Math.max(0, h[i] - o[i]); v[i] = o[i]; } await lowShore(src, frame, bx, by, M, S, sx, tiles, v, off, guess); }
  const sig = 26 / sx, bw = blur(w, S, sig), bv = blur(v, S, sig), L = new Float32Array(S * S);
  const shore = any ? distance(land, S) : null, near = shore?.near;
  for (let i = 0; i < S * S; i++) L[i] = bw[i] > 0.03 ? bv[i] / bw[i] : NaN;
  for (let i = 0; i < S * S; i++) if (Number.isNaN(L[i])) L[i] = near && near[i] >= 0 && bw[near[i]] > 0.03 ? bv[near[i]] / bw[near[i]] : 1.5;
  plains(tiles, L, S, M, sx);
  // inland water level: local minimum of the raw model, smoothed along the water
  const W = new Float32Array(S * S);
  if (anyInland) {
    const r = Math.max(2, Math.round(45 / sx)), m1 = new Float32Array(S * S), m2 = new Float32Array(S * S), ww = new Float32Array(S * S), wv = new Float32Array(S * S);
    m2.set(h); lowest(m2, m1, S, r);
    for (let i = 0; i < S * S; i++) { ww[i] = wet[i] === 1 ? 1 : 0.0005; wv[i] = m2[i] * ww[i]; }
    const a = blur(ww, S, sig * 1.6), b = blur(wv, S, sig * 1.6);
    const mask = new Uint8Array(S * S); for (let i = 0; i < S * S; i++) { W[i] = b[i] / a[i]; mask[i] = wet[i] === 1 ? 1 : 0; }
    const { d, near: nw } = distance(mask, S);
    for (let i = 0; i < S * S; i++) { const lvl = W[nw[i] < 0 ? i : nw[i]], k = Math.min(1, (d[i] * sx) / 30); L[i] = Math.max(L[i], lvl + 0.55 - Math.max(0, d[i] * sx - 12) * 0.35 /* banks only: a pool on a hill must not lift the valley */); const b = lvl < 1.2 ? 1.5 : 3 /* canals at sea level run just below their quays */; if (k < 1 && L[i] > lvl + b) L[i] = lvl + b + (L[i] - lvl - b) * (b < 2 ? k * k * (3 - 2 * k) : 0.35 + 0.65 * k); }
  }
  if (anySea) {
    const mask = new Uint8Array(S * S); for (let i = 0; i < S * S; i++) { mask[i] = wet[i] === 2 ? 1 : 0; if (mask[i]) W[i] = 0; }
    const { d } = distance(mask, S);
    for (let i = 0; i < S * S; i++) { const q = 1.5, t = Math.min(1, (d[i] * sx) / 60), k = t * t * (3 - 2 * t), out = wet[i] === 2 && shore ? Math.min(1, Math.max(0, (shore.d[i] * sx - 25) / 35)) : 0 /* a cliff ends at its foot: piers and ferry houses in front of it stand at the water */, hi = q + (Math.max(L[i], q) - q) * (1 - out); L[i] = q + (hi - q) * (hi < 12 ? k : Math.max(k, Math.min(1, (hi - 12) / 10))); if (d[i] * sx < 40) W[i] = wet[i] === 1 ? W[i] : 0; }
  }
  const LL = blur(L, S, 1), DD = blur(off, S, 60 / sx), out = new Float32Array(N * N), wo = new Float32Array(N * N), doubt = new Float32Array(N * N), pin = new Uint8Array(N * N), step = 256 / (N - 1);
  const bil = (g: Float32Array, fx: number, fy: number) => { const x = Math.floor(fx), y = Math.floor(fy), a = fx - x, b = fy - y, i = y * S + x; return (g[i] * (1 - a) + g[i + 1] * a) * (1 - b) + (g[i + S] * (1 - a) + g[i + S + 1] * a) * b; };
  const H = placeHeroes(frame).filter((p) => { const r = Math.max(300, p.hero.soft); return p.x > rect.x0 - r && p.x < rect.x1 + r && p.z > rect.z0 - r && p.z < rect.z1 + r; });
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const fx = M + i * step - 0.5, fy = M + j * step - 0.5; out[j * N + i] = levelGround(H, rect.x0 + (i / (N - 1)) * (rect.x1 - rect.x0), rect.z0 + (j / (N - 1)) * (rect.z1 - rect.z0), bil(LL, fx, fy) - y0); wo[j * N + i] = bil(W, fx, fy) - y0; doubt[j * N + i] = bil(DD, fx, fy); const x = rect.x0 + (i / (N - 1)) * (rect.x1 - rect.x0), z = rect.z0 + (j / (N - 1)) * (rect.z1 - rect.z0); if (H.some((p) => p.hero.flat && Math.hypot(p.x - x, p.z - z) < p.hero.soft)) pin[j * N + i] = 1; }
  return { n: N, rect, land: out, water: wo, pin, doubt };
}

/** Height field over all loaded blocks. */
export class Terrain {
  private blocks = new Map<number, { rect: Rect; h: Float32Array }>();
  constructor(readonly frame: Frame) {}
  add(key: number, rect: Rect, h: Float32Array) { this.blocks.set(key, { rect, h }); }
  remove(key: number) { this.blocks.delete(key); }
  has(x: number, z: number) { return this.blocks.has(this.frame.blockAt(x, z)); }
  /** metres; `fallback` where nothing is loaded */
  at(x: number, z: number, fallback = 0): number { const b = this.blocks.get(this.frame.blockAt(x, z)); return b ? sampleGrid(b.h, N, b.rect, x, z) : fallback; }
}
/** cuts the block grid into the (GRID+1)^2 height array of one cell */
export function cellHeights(dem: BlockDem, cx: number, cy: number): Float32Array {
  const g = GRID + 1, o = new Float32Array(g * g);
  for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) o[j * g + i] = dem.land[(cy * GRID + j) * dem.n + cx * GRID + i];
  return o;
}
export const cellKeysOf = (key: number): number[] => { const [x, y] = keyTile(BLOCK_Z, key), o: number[] = []; for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) o.push(tileKey(CELL_Z, x * CELLS + i, y * CELLS + j)); return o; };
/** metres above which snow stays all year */
export const snowLine = (lat: number) => Math.max(500, 5000 - Math.max(0, Math.abs(lat) - 18) * 88);
/** Satellites take pale ground for snow: the tuff of Göreme, salt lakes. Glaciers come down far only where it is cold */
export const icy = (lat: number, high: number) => high > snowLine(lat) - (Math.abs(lat) < 42 ? 900 : 3000);
