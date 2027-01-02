/**
 * The land beyond the loaded cells as a model maker cuts it from cardboard: big flat facets from open elevation tiles, sage low, rock
 * and snow high, the coast cut exactly along the waterline, a few clay blocks for the towns. A quadtree of map tiles (so its squares
 * are the cells of the city) with small facets near and big ones far; next to a loaded cell its edge takes the very heights of that cell.
 */
import { CELL_Z, GRID, Mat, type AreaDef } from '../../contracts';
import { hash2 } from '../../core/math';
import { decodePng, distance, fromSea, icy, rasterize, snowLine } from '../../geo/dem';
import { Frame, latOfTile, tileKey, tileX, tileY, wrapX } from '../../geo/frame';
import { decode } from '../../geo/tiles';
import type { LandLook } from './palette';
import { mix, Pen, type LandMesh } from './pen';
import { bridging, buildPrint, readGreens, readRoads, type Green, type PrintBox, type PrintMesh, type Road, Span } from './print';
import { ROW } from './ranges';
import { NEAR_Z, ROADS_Z, SHORE_Z, WIDE_Z } from './wave';

export { NEAR_Z, WIDE_Z };
const TOP = 8 /* biggest square of the tree */, M = 4 /* facets per side of a square */, U = GRID / M /* steps of the city's height grid per facet of a cell */, PX = 1024 /* pixels of the cover map of a tile, half of them for a fine one */;
/** metres around the visitor where a far town stands as dense as a real one */
const THICK = 1150;
const enum K { None, Town, Forest, Shrub, Crop, Bare, Snow }
const COVER: Record<string, K> = { urban: K.Town, forest: K.Forest, mangrove: K.Forest, shrub: K.Shrub, grass: K.Shrub, wetland: K.Shrub, moss: K.Shrub, crop: K.Crop, barren: K.Bare, snow: K.Snow };
export interface FarPlan {
  x: number; z: number; /** metres */ reach: number; /** within these metres every square is a cell, so that a new cell can take its place at once */ fine: number; /** size of a square per metre of distance */ split: number; /** clay blocks reach that far, 0 = none */ town: number;
  /** keys of the loaded cells; those with an open side bring the heights of their edges: north, south, west, east, GRID + 1 each */
  covered: Float64Array; rim: Float64Array; rims: Float32Array;
  /** the part of the world that is looked at from above: its banks are cut as fine as those of the city */ map?: { x: number; z: number; r: number };
}
export interface FarMesh { land: LandMesh; sea: LandMesh; /** z, x, y of every square and its first vertex and number of vertices in `land` */ spans: Float64Array; /** where the squares lie and which indices are theirs (ranges.ts); they stand in a circle around the visitor */ round: Float32Array; roundSea: Float32Array }
interface Cover { px: number; cls: Uint8Array; kind: Uint8Array /* 1 inland water, 2 sea */; sd: Float32Array /* metres to the waterline, negative on the water */ }

/** The open model holds broken points: needles of 300-4000 m in harbours and suburbs (Sydney, Rio, Hong Kong). What rises steeper than any real mountain of that size falls back to the land around it. */
export function despike(t: Float32Array, mpp: number): Float32Array {
  const S = 256, R = 3, a = 2.3 * mpp, b = a * Math.SQRT2, L = t.slice(), bad = new Uint8Array(S * S); let any = false;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = y * S + x; let v = L[i]; if (x) v = Math.min(v, L[i - 1] + a); if (y) { v = Math.min(v, L[i - S] + a); if (x) v = Math.min(v, L[i - S - 1] + b); if (x < S - 1) v = Math.min(v, L[i - S + 1] + b); } L[i] = v; }
  for (let y = S - 1; y >= 0; y--) for (let x = S - 1; x >= 0; x--) { const i = y * S + x; let v = L[i]; if (x < S - 1) v = Math.min(v, L[i + 1] + a); if (y < S - 1) { v = Math.min(v, L[i + S] + a); if (x) v = Math.min(v, L[i + S - 1] + b); if (x < S - 1) v = Math.min(v, L[i + S + 1] + b); } L[i] = v; }
  for (let i = 0; i < S * S; i++) if (t[i] - L[i] > 60) { any = true; const x = i % S, y = (i / S) | 0; for (let v = Math.max(0, y - R); v <= Math.min(S - 1, y + R); v++) bad.fill(1, v * S + Math.max(0, x - R), v * S + Math.min(S - 1, x + R) + 1); } if (!any) return t;
  return t.map((v, i) => (bad[i] ? Math.min(v, L[i]) : v));
}
/** Coastal plains: the model shows roofs and trees of 5-10 m where the streets lie 1-2 m above the sea (the same rule as in geo/dem.ts, so near and far agree). */
function plains(t: Float32Array, mpp: number): void {
  const S = 256, R = Math.max(1, Math.round(500 / mpp)); let a = t; if (R > 12) return; for (let axis = 0; axis < 2; axis++) { const o = new Float32Array(S * S), p = axis ? S : 1, q = axis ? 1 : S; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { let m = 0; for (let k = Math.max(0, i - R); k <= Math.min(S - 1, i + R); k++) m = Math.max(m, a[j * q + k * p]); o[j * q + i * p] = m; } a = o; }
  for (let i = 0; i < S * S; i++) { const f = Math.min(1, Math.max(0, 1 - (a[i] - 17) / 10)); if (f > 0 && t[i] > 1.4) t[i] = 1.4 + (t[i] - 1.4) * (1 - 0.8 * f * f * (3 - 2 * f)); }
}
const pixels = (z: number) => (z > NEAR_Z ? PX / 2 : PX);

export class FarLand {
  private f: Frame; private dem = new Map<string, Float32Array>(); private cover = new Map<string, Cover>(); private green = new Map<string, Green[]>(); private roads = new Map<string, Road[]>(); private low: boolean;
  constructor(readonly area: AreaDef, readonly look: LandLook) { this.f = new Frame(area); this.low = area.country === 'NL'; /* land below the sea: only depths count as water */ }
  async addDem(z: number, x: number, y: number, b: ArrayBuffer): Promise<void> {
    const { data, ch } = await decodePng(b), o = new Float32Array(65536), r = this.f.rect(z, x, y), mpp = (r.x1 - r.x0) / 256; for (let i = 0; i < 65536; i++) o[i] = data[i * ch] * 256 + data[i * ch + 1] + data[i * ch + 2] / 256 - 32768;
    const t = despike(fromSea(o, z, wrapX(x, z), y), mpp); plains(t, mpp); this.dem.set(`${z}/${x}/${y}`, t);
  }
  addCover(x: number, y: number, b: ArrayBuffer, z = NEAR_Z): void {
    const PX = pixels(z), r = this.f.rect(z, x, y), sx = (r.x1 - r.x0) / PX, sz = (r.z1 - r.z0) / PX, cls = new Uint8Array(PX * PX), kind = new Uint8Array(PX * PX), L = decode(b, this.f, z, x, y, ['land_cover', 'land_use', 'land', 'water']); this.green.set(`${z}/${x}/${y}`, readGreens(L));
    for (const q of L.land_cover ?? []) { const k = q.type === 3 ? (COVER[q.sub] ?? COVER[q.cls]) : 0; if (k) rasterize(q.parts, PX, r.x0, r.z0, sx, sz, cls, k); }
    for (const q of L.water ?? []) if (q.type === 3 && q.sub !== 'human_made') rasterize(q.parts, PX, r.x0, r.z0, sx, sz, kind, q.sub === 'ocean' || /^(ocean|sea|strait|bay)$/.test(q.cls) ? 2 : 1);
    const land = new Uint8Array(PX * PX), wet = new Uint8Array(PX * PX); let nw = 0; for (let i = 0; i < PX * PX; i++) if (kind[i]) nw++; else land[i] = 1; const m = (sx + sz) / 2, sd = new Float32Array(PX * PX).fill(nw ? -5000 : 5000);
    if (nw && nw < PX * PX) { // brooks and narrow canals would only leave specks on the big facets
      const dl = distance(land, PX).d, core = new Uint8Array(PX * PX); let any = false; for (let i = 0; i < PX * PX; i++) if (dl[i] * m > 42) { core[i] = 1; any = true; } const dc = any ? distance(core, PX).d : null;
      for (let i = 0; i < PX * PX; i++) if (kind[i] && dc && dc[i] * m < 60) wet[i] = 1; const dw = any ? distance(wet, PX).d : null; for (let i = 0; i < PX * PX; i++) sd[i] = wet[i] ? (0.5 - dl[i]) * m : dw ? Math.min(5000, (dw[i] - 0.5) * m) : 5000;
    }
    this.cover.set(`${z}/${x}/${y}`, { px: PX, cls, kind, sd });
  }
  addRoads(z: number, x: number, y: number, b: ArrayBuffer): void { const r = this.f.rect(z, x, y); this.roads.set(`${z}/${x}/${y}`, readRoads(decode(b, this.f, z, x, y, ['segment']).segment ?? [], (a, c) => a >= r.x0 && a < r.x1 && c >= r.z0 && c < r.z1)); }
  /** the map on the land inside a box, with the roads of one level */
  print(box: PrintBox, z: number): PrintMesh {
    const f = this.f, y0 = this.area.y0, at = (x: number, q: number) => [tileX(f.lon(x), 0), tileY(f.lat(q), 0)] as const; return buildPrint(box, [...this.roads].flatMap(([k, l]) => (k.startsWith(`${z}/`) ? l : [])), [...this.green].flatMap(([k, l]) => (k.startsWith(`${z === ROADS_Z ? NEAR_Z : SHORE_Z}/`) ? l : [])), this.look, {
      y: (x, q) => Math.max(1.2, this.raw(...at(x, q))) - y0, shore: (x, q) => { const c = this.at(...at(x, q)); return c ? c.c.sd[c.i] : 0; }, cell: (x, q) => f.cellAt(x, q), rect: (k) => f.rect(CELL_Z, k % 2 ** CELL_Z, Math.floor(k / 2 ** CELL_Z)) });
  }
  has(kind: 'dem' | 'cover', k: string) { return this[kind].has(k); }

  /** elevation in metres above the sea at a point given in tiles of level 0 */
  private raw(u: number, v: number): number {
    for (const z of [NEAR_Z, WIDE_Z]) { const n = 2 ** z * 256, gx = u * n - 0.5, gy = v * n - 0.5, ix = Math.floor(gx), iy = Math.floor(gy), a = gx - ix, b = gy - iy, own = this.dem.get(`${z}/${Math.floor(u * 2 ** z)}/${Math.floor(v * 2 ** z)}`); if (!own) continue;
      const tx = Math.floor(u * 2 ** z) * 256, ty = Math.floor(v * 2 ** z) * 256, p = (x: number, y: number) => { const t = this.dem.get(`${z}/${x >> 8}/${y >> 8}`); return t ? t[(y & 255) * 256 + (x & 255)] : own[Math.min(255, Math.max(0, y - ty)) * 256 + Math.min(255, Math.max(0, x - tx))]; };
      return (p(ix, iy) * (1 - a) + p(ix + 1, iy) * a) * (1 - b) + (p(ix, iy + 1) * (1 - a) + p(ix + 1, iy + 1) * a) * b; } return 0;
  }
  /** neither the hills nor the map of this place are there */
  private blank(u: number, v: number): boolean { return ![NEAR_Z, WIDE_Z].some((z) => this.dem.has(`${z}/${Math.floor(u * 2 ** z)}/${Math.floor(v * 2 ** z)}`)); }
  /** the finest map of a place */
  private at(u: number, v: number): { c: Cover; i: number } | null { for (const z of [SHORE_Z, NEAR_Z]) { const x = u * 2 ** z, y = v * 2 ** z, tx = Math.floor(x), ty = Math.floor(y), c = this.cover.get(`${z}/${tx}/${ty}`); if (c) return { c, i: Math.min(c.px - 1, Math.floor((y - ty) * c.px)) * c.px + Math.min(c.px - 1, Math.floor((x - tx) * c.px)) }; } return null; }
  /** Land, water and bridges as a grid (routing/shores.ts): what an estimated way must not cross. A square counts as water when any part of it is; null = no map of the place yet */
  shores(x0: number, z0: number, step: number, n: number, m: number): Uint8Array | null {
    const f = this.f, K = 3, U = Array.from({ length: n * K }, (_, i) => tileX(f.lon(x0 + ((i + 0.5) / K) * step), 0)), W = Array.from({ length: m * K }, (_, i) => tileY(f.lat(z0 + ((i + 0.5) / K) * step), 0)), o = new Uint8Array(n * m); let known = false;
    W.forEach((v, j) => U.forEach((u, i) => { const q = this.at(u, v), k = Math.floor(j / K) * n + Math.floor(i / K); if (q) known = true; if (o[k]) return; if (q ? q.c.sd[q.i] < 0 : !this.blank(u, v) && this.raw(u, v) <= (this.low ? -7 : 0)) o[k] = 1; })); if (!known) return null;
    const shore = (x: number, z: number) => { const c = this.at(tileX(f.lon(x), 0), tileY(f.lat(z), 0)); return c ? c.c.sd[c.i] : 0; };
    for (const l of this.roads.values()) for (const r of l) { if (bridging(r, shore) !== Span.Bridge) continue; const p = r.p; for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], N = Math.ceil(Math.hypot(dx, dz) / (step * 0.4)) || 1; for (let k = 0; k <= N; k++) { const a = Math.floor((p[i - 2] + (dx * k) / N - x0) / step), b = Math.floor((p[i - 1] + (dz * k) / N - z0) / step), q = b * n + a; if (a >= 0 && b >= 0 && a < n && b < m && o[q]) o[q] = r.fast ? (o[q] === 2 ? 2 : 3) : 2; } } }
    return o;
  }

  mesh(p: FarPlan): FarMesh {
    const f = this.f, { look } = this, L = look.far, y0 = this.area.y0, W = 2 ** CELL_Z * GRID, cov = new Set<number>(p.covered), rim = new Map<number, number>(); p.rim.forEach((k, i) => rim.set(k, i * 4 * (GRID + 1)));
    // --- the tree ---------------------------------------------------------------------------
    const leaves = new Map<number, 1 | 2 /* loaded */>(), id = (z: number, x: number, y: number) => (y * 2 ** z + x) * 32 + z, list: [number, number, number][] = [], gone = (z: number, x: number, y: number) => z === CELL_Z && cov.has(tileKey(z, wrapX(x, z), y));
    const cellRange = [...cov].map((k) => [k % 2 ** CELL_Z, Math.floor(k / 2 ** CELL_Z)]), holds = (z: number, x: number, y: number) => { const s = CELL_Z - z; for (const [a, b] of cellRange) if (Math.floor(b / 2 ** s) === y && Math.floor(a / 2 ** s) === wrapX(x, z)) return true; return false; };
    const walk = (z: number, x: number, y: number) => {
      if (y < 0 || y >= 2 ** z) return; const r = f.rect(z, x, y), d = Math.hypot(Math.max(r.x0 - p.x, 0, p.x - r.x1), Math.max(r.z0 - p.z, 0, p.z - r.z1)), s = r.x1 - r.x0; if (d > p.reach) return;
      let deep = z < TOP + 1 || (z < CELL_Z && (d < p.fine || s > Math.max(300, d * p.split))); if (!deep && z < CELL_Z && d < 16000) { // a shore and a rugged mountain need smaller facets
        const u0 = x / 2 ** z, v0 = y / 2 ** z, e = 1 / 2 ** z, h = [0, 0.5, 1].flatMap((b) => [0, 0.5, 1].map((a) => this.raw(u0 + e * a, v0 + e * b))), bend = Math.max(Math.abs(h[4] - (h[0] + h[8]) / 2), Math.abs(h[4] - (h[2] + h[6]) / 2), Math.abs(h[1] - (h[0] + h[2]) / 2), Math.abs(h[5] - (h[2] + h[8]) / 2)); deep = bend > d * 0.03 + 25;
        if (!deep && s > Math.max(300, d * p.split * 0.45)) { const c = this.at(u0 + e / 2, v0 + e / 2), n = this.at(u0 + e * 0.25, v0 + e * 0.25), o = this.at(u0 + e * 0.75, v0 + e * 0.75); for (const q of [c, n, o]) if (q && Math.abs(q.c.sd[q.i]) < s * 0.45) deep = true; }
        const m = p.map; if (!deep && m && Math.hypot((r.x0 + r.x1) / 2 - m.x, (r.z0 + r.z1) / 2 - m.z) < Math.min(m.r, 9000) + s * 0.7) for (const a of [0.17, 0.5, 0.83]) for (const b of [0.17, 0.5, 0.83]) { const q = this.at(u0 + e * a, v0 + e * b); if (q && Math.abs(q.c.sd[q.i]) < s * 0.25) deep = true; }
      }
      if (!deep && z < CELL_Z && holds(z, x, y)) deep = true;
      if (!deep) { if (gone(z, x, y)) leaves.set(id(z, x, y), 2); else { leaves.set(id(z, x, y), 1); list.push([z, x, y]); } return; } for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) walk(z + 1, x * 2 + i, y * 2 + j);
    };
    const [t0x, t0y] = f.tileAt(TOP, p.x - p.reach, p.z - p.reach), [t1x, t1y] = f.tileAt(TOP, p.x + p.reach, p.z + p.reach); for (let y = t0y; y <= t1y; y++) for (let x = t0x; x <= t1x; x++) walk(TOP, x, y);
    /** the square around a point (in steps of the city's height grid) */
    const find = (u: number, v: number): [number, number, number, 1 | 2] | null => { for (let z = TOP; z <= CELL_Z; z++) { const s = GRID * 2 ** (CELL_Z - z), x = Math.floor(u / s), y = Math.floor(v / s), k = leaves.get(id(z, x, y)); if (k) return [z, x, y, k]; } return null; };
    // --- corners ------------------------------------------------------------------------------
    const X: number[] = [], Y: number[] = [], Z: number[] = [], S: number[] = [], Q: number[] = [] /* water level */, memo = new Map<number, number>(), rows = new Map<number, number>();
    const zOf = (v: number) => { let z = rows.get(v); if (z === undefined) { const c = Math.floor(v / GRID), a = f.z(latOfTile(c, CELL_Z)); z = v % GRID ? a + ((f.z(latOfTile(c + 1, CELL_Z)) - a) * (v % GRID)) / GRID : a; rows.set(v, z); } return z; }, xOf = (u: number) => f.x((u / W) * 360 - 180);
    const add = (x: number, y: number, z: number, s: number, q: number) => { X.push(x); Y.push(y); Z.push(z); S.push(s); Q.push(q); return X.length - 1; };
    const field = (u: number, v: number, x: number, z: number): number => {
      const a = u / W, b = v / W, h = this.raw(a, b), c = this.at(a, b); let s: number, q = 0; if (c) { s = c.c.sd[c.i]; if (s < 0 && c.c.kind[c.i] !== 2) q = h < -20 ? h : Math.max(this.low ? -0.5 : 0, h); } else s = this.blank(a, b) ? 400 /* nobody knows: rather land than a sea that is not there */ : h <= (this.low ? -7 : 0) ? -60 : Math.min(400, h * 12 + 6);
      return add(x, (s < 0 ? q : Math.max(h, h < -20 && c ? -440 : 1.2)) - y0, z, s, q - y0);
    };
    /** corner on the grid; on the edge of a bigger neighbour it lies on that neighbour's line, on the edge of a loaded cell on its very ground */
    const V = (u: number, v: number, edge: boolean): number => {
      const key = v * 4194304 + u; let i = memo.get(key); if (i !== undefined) return i; const x = xOf(u), z = zOf(v);
      if (edge) {
        let big: [number, number, number, 1 | 2] | null = null, own: [number, number, number, 1 | 2] | null = null; for (const [a, b] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) { const q = find(u + a, v + b); if (!q) continue; if (q[3] === 2) own = q; else if (!big || q[0] < big[0]) big = q; }
        if (own) { const o = rim.get(tileKey(CELL_Z, wrapX(own[1], CELL_Z), own[2])), a = u - own[1] * GRID, b = v - own[2] * GRID; if (o !== undefined) { const h = p.rims[o + (b === 0 ? a : b === GRID ? GRID + 1 + a : a === 0 ? 2 * (GRID + 1) + b : 3 * (GRID + 1) + b)]; i = field(u, v, x, z); if (S[i] > 0) Y[i] = h; memo.set(key, i); return i; } }
        else if (big) { const q = U * 2 ** (CELL_Z - big[0]), a = u % q, b = v % q; if (a || b) { const A = a ? V(u - a, v, true) : V(u, v - b, true), B = a ? V(u - a + q, v, true) : V(u, v - b + q, true), t = a ? a / q : (z - Z[A]) / (Z[B] - Z[A]), l = (o: number[]) => o[A] + (o[B] - o[A]) * t, s = l(S); i = add(x, S[A] < 0 === S[B] < 0 ? l(Y) : edgeY(A, B, t), z, s, S[A] < 0 ? Q[A] : S[B] < 0 ? Q[B] : l(Q)); memo.set(key, i); return i; } }
      }
      i = field(u, v, x, z); memo.set(key, i); return i;
    };
    /** height on a line that runs into the water: land falls to the waterline, water is level */
    const edgeY = (A: number, B: number, t: number) => { const k = S[A] / (S[A] - S[B]), q = S[A] < 0 ? Q[A] : Q[B]; return S[A] < 0 ? (t < k ? q : q + ((Y[B] - q) * (t - k)) / (1 - k)) : t > k ? q : Y[A] + ((q - Y[A]) * t) / k; };
    // --- facets ---------------------------------------------------------------------------------
    const G = new Pen(), sea = new Pen(), snow = snowLine(this.area.lat0), dry = mix(L.wood, L.bare, 0.75), pale = 0xc3d0dc; sea.ink(0);
    const flat = (x: number[], y: number[], z: number[]) => {
      const ax = x[1] - x[0], ay = y[1] - y[0], az = z[1] - z[0], bx = x[2] - x[0], by = y[2] - y[0], bz = z[2] - z[0]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz); if (l < 1e-3) return; nx /= l; ny /= l; nz /= l;
      const mx = (x[0] + x[1] + x[2]) / 3, my = (y[0] + y[1] + y[2]) / 3 + y0, mz = (z[0] + z[1] + z[2]) / 3, d = Math.hypot(mx - p.x, mz - p.z), c = this.at(tileX(f.lon(mx), 0), tileY(f.lat(mz), 0)), k = c ? c.c.cls[c.i] : d < 9000 ? K.Town /* the map is still on its way: paper, not meadows that turn into a city */ : K.None, r = hash2(Math.round(mx * 0.37), Math.round(mz * 0.37)), high = my + (r - 0.5) * 260, steep = 1 - ny;
      let t = k === K.Town ? L.town : k === K.Forest ? L.wood : k === K.Crop ? L.crop : k === K.Bare ? L.bare : k === K.Shrub ? L.grass : k === K.Snow ? (icy(this.area.lat0, my) ? L.snow : mix(L.bare, L.snow, 0.25)) : steep > 0.035 ? (L.bare === dry ? L.bare : mix(L.wood, L.grass, r * 0.6)) : c ? L.land : mix(L.land, L.town, Math.max(0, 1 - d / 9000)) /* nobody knows yet: a city goes on beyond its loaded part */;
      if (k !== K.Town) { const green = k === K.Shrub || k === K.Forest; if (high > snow - 700) t = mix(t, L.rock, Math.min(1, (high - snow + 700) / 500)); const s0 = green ? 0.32 : 0.2; if (steep > s0) t = mix(t, L.rock, Math.min(1, (steep - s0) * 3.5)); if (high > snow && steep < 0.42) t = L.snow; }
      if (k === K.Town && steep < 0.1) t = mix(t, r > 0.62 ? 0xb4b9bb : 0xd9c9bd, 0.22); /* the roofs of many houses nobody can tell apart */ t = mix(t, r < 0.5 ? 0x4f6a5a : 0xffffff, Math.abs(r - 0.5) * 0.1); if (d > 22000) t = mix(t, pale, Math.min(0.85, (d - 22000) / 26000)); G.ink(t, steep > 0.22 || high > snow - 700 || d > 22000 ? 0 : k === K.Town ? look.print[Mat.Count] /* street lamps nobody can tell apart */ : k === K.Forest ? look.print[Mat.Wood] : k === K.Shrub ? look.print[Mat.Grass] : k === K.Crop ? look.print[Mat.Farmland] : 0); { const q = Math.hypot(nx * RELIEF, ny, nz * RELIEF); nx *= RELIEF / q; nz *= RELIEF / q; ny /= q; } const v = G.vert(x[0], y[0], z[0], nx, ny, nz); G.vert(x[1], y[1], z[1], nx, ny, nz); G.vert(x[2], y[2], z[2], nx, ny, nz); G.tri(v, v + 1, v + 2);
    };
    const wetV = new Map<number, number>(), cut = new Map<number, number>(), swim = (i: number) => { let v = wetV.get(i); if (v === undefined) wetV.set(i, (v = sea.vert(X[i], Q[i], Z[i], 0, 1, 0))); return v; };
    /** where the waterline crosses the side a-b */
    const cross = (a: number, b: number): number => { if (a > b) [a, b] = [b, a]; const k = a * 4194304 + b; let i = cut.get(k); if (i === undefined) { const t = S[a] / (S[a] - S[b]), q = S[a] < 0 ? Q[a] : Q[b]; i = add(X[a] + (X[b] - X[a]) * t, q, Z[a] + (Z[b] - Z[a]) * t, 0, q); cut.set(k, i); } return i; };
    const facet = (a: number, b: number, c: number) => {
      const n = (S[a] < 0 ? 1 : 0) + (S[b] < 0 ? 1 : 0) + (S[c] < 0 ? 1 : 0), T = (i: number, j: number, k: number) => flat([X[i], X[j], X[k]], [Y[i], Y[j], Y[k]], [Z[i], Z[j], Z[k]]); if (!n) return T(a, b, c); if (n === 3) return sea.tri(swim(a), swim(b), swim(c));
      while (S[a] < 0 !== (n === 1) || S[b] < 0 === S[a] < 0) [a, b, c] = [b, c, a]; const u = cross(a, b), v = cross(a, c); // a is alone on its side of the waterline
      if (n === 1) { sea.tri(swim(a), swim(u), swim(v)); T(u, b, c); T(u, c, v); } else { T(a, u, v); sea.tri(swim(u), swim(b), swim(c)); sea.tri(swim(u), swim(c), swim(v)); }
    };
    // --- clay blocks for the towns nearby -----------------------------------------------------------
    const blocks = new Map<number, number[]>(); if (p.town > 0) { const g = 50, R = p.town; for (let b = Math.ceil((p.z - R) / g); b * g < p.z + R; b++) for (let a = Math.ceil((p.x - R) / g); a * g < p.x + R; a++) { const r = hash2(a, b), q = hash2(b + 77, a - 31), x = (a + r * 0.5) * g, z = (b + q * 0.5) * g, d = Math.hypot(x - p.x, z - p.z); if (d > R || hash2(a - 9, b + 5) > (THICK / Math.max(THICK, d)) ** 2 * 0.94) continue; const u = tileX(f.lon(x), 0), v = tileY(f.lat(z), 0), c = this.at(u, v); if (!c || c.c.cls[c.i] !== K.Town || c.c.sd[c.i] < 45) continue; const s = find(u * W, v * W); if (!s || s[3] === 2) continue; const k = id(s[0], s[1], s[2]), l = blocks.get(k); if (l) l.push(x, z, r, q); else blocks.set(k, [x, z, r, q]); } }
    // --- square by square ----------------------------------------------------------------------------
    const angle = new Map(list.map((q) => { const r = f.rect(...q); return [q, Math.atan2((r.z0 + r.z1) / 2 - p.z, (r.x0 + r.x1) / 2 - p.x)]; })), around = new Float32Array(list.length * ROW), aroundSea = new Float32Array(list.length * ROW); list.sort((a, b) => angle.get(a)! - angle.get(b)!);
    const spans = new Float64Array(list.length * 5), edgeOf = (z: number, x: number, y: number) => leaves.get(id(z, x, y)) === 2; list.forEach(([z, tx, ty], n) => {
      const from = G.nv, i0 = G.nx, s0 = sea.nx, q = U * 2 ** (CELL_Z - z), u0 = tx * q * M, v0 = ty * q * M, near = z === CELL_Z ? [edgeOf(z, tx, ty - 1), edgeOf(z, tx, ty + 1), edgeOf(z, tx - 1, ty), edgeOf(z, tx + 1, ty)] : [false, false, false, false], g: number[] = [];
      for (let j = 0; j <= M; j++) for (let i = 0; i <= M; i++) { const e = i % M === 0 || j % M === 0, v = V(u0 + i * q, v0 + j * q, e); g.push(v); if (!e && S[v] > 90) { const s = (xOf(u0 + q) - xOf(u0)) * 0.42; X[v] += (hash2(u0 + i * q, v0 + j) - 0.5) * s; Z[v] += (hash2(v0 + j * q, u0 + i) - 0.5) * s; } } // corners inside a square wander a little: nobody sees a grid
      if (g.every((v) => S[v] < 0 && Q[v] === -y0)) { const [a, b, c, d] = [g[0], g[M], g[M * (M + 1)], g[M * (M + 1) + M]].map(swim); sea.tri(a, c, b); sea.tri(b, c, d); }
      else for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
        const a = g[j * (M + 1) + i], b = g[j * (M + 1) + i + 1], c = g[(j + 1) * (M + 1) + i], d = g[(j + 1) * (M + 1) + i + 1], side = [near[0] && j === 0, near[1] && j === M - 1, near[2] && i === 0, near[3] && i === M - 1];
        if (!side.some((s) => s)) { if (Math.abs(Y[a] - Y[d]) < Math.abs(Y[b] - Y[c])) { facet(a, c, d); facet(a, d, b); } else { facet(a, c, b); facet(b, c, d); } continue; }
        const u = u0 + i * q, v = v0 + j * q, ring: number[] = [], put = (k: number, U0: number, V0: number, du: number, dv: number, first: number) => { ring.push(first); if (side[k]) for (let e = 1; e < q; e++) ring.push(V(U0 + du * e, V0 + dv * e, true)); }; put(2, u, v, 0, 1, a); put(1, u, v + q, 1, 0, c); put(3, u + q, v + q, 0, -1, d); put(0, u + q, v, -1, 0, b);
        const m = add((X[a] + X[d]) / 2, (Y[a] + Y[b] + Y[c] + Y[d]) / 4, (Z[a] + Z[d]) / 2, (S[a] + S[b] + S[c] + S[d]) / 4, Math.min(Q[a], Q[b], Q[c], Q[d])); if (S[m] < 0) Y[m] = Q[m]; for (let e = 0; e < ring.length; e++) facet(m, ring[e], ring[(e + 1) % ring.length]);
      }
      // the sea reaches a little under the water of the loaded cells: no hairline between the two
      near.forEach((on, k) => { if (on) for (let e = 0; e < GRID; e++) { const P = (t: number) => (k === 0 ? V(u0 + t, v0, true) : k === 1 ? V(u0 + GRID - t, v0 + GRID, true) : k === 2 ? V(u0, v0 + GRID - t, true) : V(u0 + GRID, v0 + t, true)), a = P(e), b = P(e + 1), ox = k === 2 ? -4 : k === 3 ? 4 : 0, oz = k === 0 ? -4 : k === 1 ? 4 : 0; if (S[a] > 60 && S[b] > 60) continue; const v = [a, b].map((i) => sea.vert(X[i], Q[i], Z[i], 0, 1, 0)), w = [a, b].map((i) => sea.vert(X[i] + ox, Q[i] - 0.12, Z[i] + oz, 0, 1, 0)); sea.quad(v[1], v[0], w[0], w[1]); sea.quad(v[0], v[1], w[1], w[0]); } });
      const B = blocks.get(id(z, tx, ty)); if (B) for (let i = 0; i < B.length; i += 4) {
        const [x, zz, r, s] = [B[i], B[i + 1], B[i + 2], B[i + 3]], y = this.raw(tileX(f.lon(x), 0), tileY(f.lat(zz), 0)) - y0, tall = look.tall * (0.7 + 0.7 * r) * (hash2(Math.round(x / 700), Math.round(zz / 700)) > 0.8 && s > 0.6 ? 2.2 : 1), turn = hash2(Math.round(x / 520), Math.round(zz / 520)) * 1.57, big = Math.min(1.7, Math.max(1, Math.hypot(x - p.x, zz - p.z) / 1300)) /* fewer and larger with the distance: rows of houses */, w = (10 + 11 * r) * big, d = (7.5 + 6.5 * s) * Math.sqrt(big), base = look.walls[Math.floor(r * 997) % look.walls.length], up = look.roofs[Math.floor(s * 991) % look.roofs.length]; boxy(G, x, y - 8, y + tall, zz, Math.cos(turn), Math.sin(turn), w, d, base, shade(up, 0.9 + 0.12 * hash2(Math.round(x), Math.round(zz) + 3)), Math.floor(r * 7919));
      }
      spans.set([z, tx, ty, from, G.nv - from], n * 5); const r = f.rect(z, tx, ty); let lo = Infinity, hi = -Infinity; for (const v of g) { lo = Math.min(lo, Y[v]); hi = Math.max(hi, Y[v]); } if (B) hi += look.tall * 4;
      const ball = [(r.x0 + r.x1) / 2, (lo + hi) / 2, (r.z0 + r.z1) / 2, Math.hypot(r.x1 - r.x0, hi - lo, r.z1 - r.z0) / 2 + 40]; around.set([i0, G.nx - i0, ...ball], n * ROW); aroundSea.set([s0, sea.nx - s0, ...ball], n * ROW);
    });
    return { land: twice(G.done()), sea: twice(sea.done()), spans, round: around, roundSea: aroundSea };
  }
}
/** the index list two times in a row, see `round` in ranges.ts */
function twice(m: LandMesh): LandMesh { const i = m.index, d = new (i.constructor as Uint32ArrayConstructor)(i.length * 2); d.set(i); d.set(i, i.length); m.index = d; return m; }
const LIT = [0, 1, 15, 0, 2, 0, 1, 6, 0, 22, 0, 1, 0, 3, 11, 0];
/** From above a valley of a hundred metres is only a breath of shadow: light falls on the far land as if it were this much steeper, as on a printed map. Its form stays true. */
const RELIEF = 2.4;
const shade = (c: number, k: number) => (Math.min(255, (c >> 16) * k) << 16) | (Math.min(255, ((c >> 8) & 255) * k) << 8) | Math.min(255, (c & 255) * k);
/** a house of the far town: four walls and a lid. At night some of the walls are lit (parts from 32 on glow, see ../kit.ts) */
function boxy(G: Pen, x: number, y0: number, y1: number, z: number, tx: number, tz: number, hl: number, hw: number, wall: number, roof: number, seed: number) {
  const C = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => [x + tx * i * hl - tz * j * hw, z + tz * i * hl + tx * j * hw]); for (let i = 0; i < 4; i++) { const a = C[i], b = C[(i + 1) % 4]; G.ink(wall, 32 + LIT[(seed + i * 5) & 15]); G.face([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], 0); } G.ink(roof); G.face(C.map((c) => [c[0], y1, c[1]] as [number, number, number]), 0);
}
