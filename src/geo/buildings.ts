/**
 * Buildings of one block: Overture footprints and building parts -> clean rings, believable heights, roofs, facade roles.
 * Steps: collect -> drop duplicates -> rectify -> weld -> parts vs outline -> heights -> shrines -> clip -> party walls -> street / shop edges -> pack.
 * Frame independent: random choices are seeded from ids, so a building looks the same on every visit and from both blocks it touches.
 */
import { Clipper64, ClipType, FillRule, PathType, type Path64, type Paths64 } from 'clipper2-ts';
import { BFlag, BType, CELL_Z, CELLS, Edge, Roof, type CellData, type ShrineDef } from '../contracts';
import { clamp, headingOf, hash2, lerp, smoothstep } from '../core/math';
import type { StyleProfile } from '../core/style';
import { BlockRaster, EdgeGrid, hashStr, pointIn } from './blockraster';
import type { BlockContext } from './context';
import { bridgePart, storey } from './decks';
import { tileKey, type Rect } from './frame';
import { area2, type Feat } from './tiles';

type Out = CellData['buildings'];
interface Box { h: number /* heading of the long side */; L: number; W: number; x: number; z: number; fill: number }
interface B {
  f: Feat; id: string; seed: number; part: boolean; parent: number; ml: boolean; ghost: boolean /* outside the block: only a neighbour */; border: boolean;
  rings: number[][]; edge: number[][]; area: number; x: number; z: number; x0: number; z0: number; x1: number; z1: number; box: Box;
  type: BType; flags: number; dead: boolean;
  top: number; min: number; roofH: number; roof: Roof; axis: number; floors: number; known: boolean; ruin?: boolean; walk?: boolean /* roofed walk around a temple court */; high?: number /* way up of a lean-to roof */; mound?: boolean /* ruin of a Maya or Aztec town */; kura?: boolean /* white walled store house or turret of a Japanese castle */; // metres over the reference ground
  color: number; roofColor: number; // 0 = unknown
}

// --- vocabulary --------------------------------------------------------------------------
const TYPE: Record<string, BType> = {};
const put = (t: BType, s: string) => { for (const k of s.split(' ')) TYPE[k] = t; };
put(BType.Residential, 'apartments residential dormitory dwelling_house'); put(BType.House, 'house detached semidetached_house semi terrace bungalow cabin farm houseboat allotment_house static_caravan stilt_house trullo ger beach_hut');
put(BType.Commercial, 'commercial'); put(BType.Office, 'office'); put(BType.Hotel, 'hotel'); put(BType.Retail, 'retail supermarket kiosk'); put(BType.Civic, 'civic public government post_office library fire_station police townhall courthouse');
put(BType.Education, 'school university college kindergarten education'); put(BType.Religious, 'religious presbytery monastery convent'); put(BType.Mosque, 'mosque'); put(BType.Church, 'church cathedral chapel'); put(BType.Temple, 'temple shrine synagogue pagoda');
put(BType.Medical, 'hospital medical clinic'); put(BType.Industrial, 'industrial factory warehouse manufacture hangar digester silo slurry_tank storage_tank barn cowshed stable sty farm_auxiliary greenhouse glasshouse agricultural'); put(BType.Transport, 'train_station transportation parking');
put(BType.Roof, 'roof carport'); put(BType.Small, 'garage garages shed hut outbuilding service toilets transformer_tower shelter guardhouse wayside_shrine boathouse'); put(BType.Entertainment, 'stadium sports_centre sports_hall grandstand pavilion entertainment'); put(BType.Military, 'military bunker barracks'); put(BType.Tower, 'tower bell_tower water_tower minaret');
const ROOFS: Record<string, Roof> = { flat: Roof.Flat, hipped: Roof.Hipped, half_hipped: Roof.Hipped, side_hipped: Roof.Hipped, gabled: Roof.Gabled, saltbox: Roof.Gabled, gambrel: Roof.Gabled, sawtooth: Roof.Gabled, pyramidal: Roof.Pyramidal, dome: Roof.Dome, skillion: Roof.Skillion, mansard: Roof.Mansard, round: Roof.Round, onion: Roof.Onion, cone: Roof.Cone, conical: Roof.Cone, spherical: Roof.Dome };
const NAMED: Record<string, number> = { white: 0xf4f2ec, black: 0x2a2a2c, grey: 0x8c8c8c, gray: 0x8c8c8c, lightgrey: 0xc8c8c6, lightgray: 0xc8c8c6, darkgrey: 0x5c5c5e, darkgray: 0x5c5c5e, silver: 0xb9bcbf, red: 0xb03a2e, darkred: 0x7d2b22, maroon: 0x6f2a26, brown: 0x7a5138, beige: 0xe4d7bb, cream: 0xefe6cc, ivory: 0xefe9d8, yellow: 0xe3c04f, gold: 0xc79a3a, orange: 0xd08443, green: 0x5d7d55, darkgreen: 0x35543f, blue: 0x4a6f9c, lightblue: 0xa8c4d6, pink: 0xdba9a4, purple: 0x7c5f86, tan: 0xcdb48c };
const FACADE_MAT: Record<string, number> = { brick: 0xa5593f, stone: 0xd2c5ad, sandstone: 0xd6b988, limestone: 0xddd2bb, marble: 0xeae7e0, granite: 0xa3a09b, concrete: 0xb0aca4, glass: 0x9db4bf, mirror: 0x9db4bf, metal: 0x9aa0a5, steel: 0x9aa0a5, wood: 0x8a5f42, timber_framing: 0xe6d8bf, plaster: 0xe8dcc6, clay: 0xc49570, cement_block: 0xb5b0a8 };
const ROOF_MAT: Record<string, number> = { roof_tiles: 0xb0563a, tiles: 0xb0563a, clay: 0xb0563a, slate: 0x5b6168, metal: 0x8b9298, zinc: 0x8b9298, copper: 0x6fa58f, lead: 0x8f9aa3, glass: 0xa9c1ca, grass: 0x71904f, thatch: 0xa08657, concrete: 0xa7a29a, tar_paper: 0x5a5b5e, gravel: 0x9c978d, wood: 0x7a5138, stone: 0xa89a83, eternit: 0x90928f, gold: 0xd4a53c };
const FINE = /palace|palais|palazzo|palacio|pal[aá]cio|palau|paleis|pałac|schloss|castle|castell?o|castillo|castelo|ch[âa]teau|zamek|kasteel|\bkale(si)?\b|saray|museum|mus[ée]e|museo|museu|müze|muzeum|cathedral|basilica|theatre royal|opera|宮殿|城$|博物館|美術館|博物馆|พระที่นั่ง|พิพิธภัณฑ์|قصر|متحف|قلعة|μουσείο|музей|дворец/i;
/** built of stone to impress, wherever it stands: never a brick house with a front door */
const STATELY = /memorial\b(?! (hospital|school|clinic|h[ae]ll))|\bmonument|mausole|remembrance|denkmal|\banıt|parliament|parlament|\bcongreso\b|\bcapitol\b|panth?e[óo]n|\b(town|city) hall\b|rathaus|h[ôo]tel de ville|ayuntamiento|exhibition building|casa rosada|cabildo/i;
const CASTLE = /castle|castell?o|castillo|castelo|ch[âa]teau fort|kasteel|zamek|\bkale(si)?\b|burg\b|fort(ress|ezza)|citadel|قلعة|城$/i;
const RETAIL = /restaurant|eatery|bar$|^bar|pub|cafe|coffee|store|shop|bakery|market|mall|pharmacy|bank_or|food|ice_cream|beauty|salon|lounge|dessert|florist|gift|jewel|souvenir|optician|exchange/;
const FOOD = /restaurant|eatery|cafe|coffee|bar$|^bar|pub|bakery|ice_cream|dessert|food_and_drink|lounge/;
const memo = (f: (c: string) => boolean) => { const m = new Map<string, boolean>(); return (c: string) => { let v = m.get(c); if (v === undefined) m.set(c, (v = f(c))); return v; }; };
/** Overture basic_category -> has a shop window / serves food */
export const isRetail = memo((c) => RETAIL.test(c) && !/storage|supplier|b2b|barber|online/.test(c)), isFood = memo((c) => FOOD.test(c));

const num = (v: unknown): number => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '')); return Number.isFinite(n) ? n : NaN; };
/** mappers type #FF0000 for brick red: pull such values into the range of real paint */
function tame(c: number): number { const r = c >> 16, g = (c >> 8) & 255, b = c & 255, l = 0.3 * r + 0.59 * g + 0.11 * b, sat = (Math.max(r, g, b) - Math.min(r, g, b)) / 255, k = 0.08 + (g > r && g > b || b > r && b > g || r > g * 1.3 && b > g * 1.3 ? 0.55 : 0.3) * sat * sat /* poison green, pure blue, magenta: nobody paints houses like that */, f = (v: number) => Math.round(38 + (v + (l - v) * k) * 0.8); return (f(r) << 16) | (f(g) << 8) | f(b); }
/** 'red' on a roof means clay tiles, not signal red */
function tiled(c: number): number { const r = c >> 16, g = (c >> 8) & 255, b = c & 255; if (!(r > g * 1.7 && r > b * 1.5)) return c; const l = Math.min(1.25, Math.max(0.6, (0.3 * r + 0.59 * g + 0.11 * b) / 95)), f = (v: number, w: number) => Math.min(255, Math.round((v * 0.25 + w * 0.75) * l)); return (f(r, 0xb0) << 16) | (f(g, 0x5a) << 8) | f(b, 0x3e); }
function colour(v: unknown): number {
  if (typeof v !== 'string') return 0; const s = v.trim().toLowerCase(); let m = /^#?([0-9a-f]{6})/.exec(s); if (m) return tame(parseInt(m[1], 16));
  if ((m = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s))) return tame(parseInt(m[1] + m[1] + m[2] + m[2] + m[3] + m[3], 16)); return NAMED[s.replace(/[ _-]/g, '')] ?? 0;
}
const languages = (f: Feat) => Object.keys(f.json<{ common?: Record<string, string> }>('names')?.common ?? {}).length;

// --- geometry ----------------------------------------------------------------------------
/** Smallest rectangle around a ring, searched over its own edge directions. */
function minBox(r: number[], area: number): Box {
  const n = r.length; let best = Infinity, o: Box = { h: 0, L: 1, W: 1, x: r[0], z: r[1], fill: 1 };
  const step = n > 48 ? 2 * Math.ceil(n / 48) : 2;
  for (let i = 0; i < n; i += step) {
    const j = (i + 2) % n, dx = r[j] - r[i], dz = r[j + 1] - r[i + 1], l = Math.hypot(dx, dz); if (l < 0.6 && n > 8) continue;
    const ux = dx / (l || 1), uz = dz / (l || 1); let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (let k = 0; k < n; k += 2) { const a = r[k] * ux + r[k + 1] * uz, b = -r[k] * uz + r[k + 1] * ux; if (a < a0) a0 = a; if (a > a1) a1 = a; if (b < b0) b0 = b; if (b > b1) b1 = b; }
    const A = (a1 - a0) * (b1 - b0); if (A >= best - 1e-6) continue; best = A;
    const L = a1 - a0, W = b1 - b0, ca = (a0 + a1) / 2, cb = (b0 + b1) / 2, long = L >= W;
    o = { h: long ? headingOf(ux, uz) : headingOf(-uz, ux), L: Math.max(L, W), W: Math.min(L, W), x: ca * ux - cb * uz, z: ca * uz + cb * ux, fill: area / Math.max(A, 1e-6) };
  }
  o.h = ((o.h % Math.PI) + Math.PI) % Math.PI; return o;
}
function centroid(r: number[]): [number, number, number] {
  let a = 0, x = 0, z = 0; const n = r.length, ox = r[0], oz = r[1];
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) { const px = r[j] - ox, pz = r[j + 1] - oz, qx = r[i] - ox, qz = r[i + 1] - oz, c = px * qz - qx * pz; a += c; x += (px + qx) * c; z += (pz + qz) * c; }
  return Math.abs(a) < 1e-9 ? [ox, oz, 0] : [ox + x / (3 * a), oz + z / (3 * a), a / 2];
}
const MAXV = 200, LEN = new Float64Array(MAXV), ANG = new Float64Array(MAXV), HIST = new Float64Array(30), AXIS = new Int8Array(MAXV), UU = new Float64Array(MAXV), VV = new Float64Array(MAXV), OU = new Float64Array(MAXV), OV = new Float64Array(MAXV);
/** Where every vertex of the ring wants to be if the building has straight walls and right angles; null = leave it alone. */
function rectify(r: number[], relax: number): Float64Array | null {
  const n = r.length / 2; if (n < 4 || n > MAXV) return null;
  const len = LEN, ang = ANG, hist = HIST.fill(0); let per = 0; const Q = Math.PI / 2;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, dx = r[j * 2] - r[i * 2], dz = r[j * 2 + 1] - r[i * 2 + 1]; len[i] = Math.hypot(dx, dz); ang[i] = ((Math.atan2(dz, dx) % Q) + Q) % Q; per += len[i]; hist[Math.min(29, Math.floor((ang[i] / Q) * 30))] += len[i]; }
  let pk = 0, pv = -1; for (let i = 0; i < 30; i++) { const v = hist[(i + 29) % 30] + 1.3 * hist[i] + hist[(i + 1) % 30]; if (v > pv) { pv = v; pk = i; } }
  const c0 = ((pk + 0.5) / 30) * Q; let sx = 0, sz = 0, in_ = 0;
  for (let i = 0; i < n; i++) { let d = ang[i] - c0; if (d > Q / 2) d -= Q; if (d < -Q / 2) d += Q; if (Math.abs(d) < 0.12) { const w = len[i] * len[i]; sx += w * Math.cos(4 * ang[i]); sz += w * Math.sin(4 * ang[i]); in_ += len[i]; } }
  // round towers, columns and apses drawn as polygons: make them regular instead
  if (in_ < per * 0.45) {
    if (n < 8) return null; let cx = 0, cz = 0; for (let i = 0; i < n; i++) { cx += r[i * 2]; cz += r[i * 2 + 1]; } const ce = centroid(r); cx = ce[0]; cz = ce[1];
    let m = 0, s = 0; for (let i = 0; i < n; i++) m += Math.hypot(r[i * 2] - cx, r[i * 2 + 1] - cz) / n;
    for (let i = 0; i < n; i++) s = Math.max(s, Math.abs(Math.hypot(r[i * 2] - cx, r[i * 2 + 1] - cz) - m)); if (s > Math.max(0.55, m * 0.06) || maxOf(len, n) > m * 1.1) return null;
    const o = new Float64Array(n * 2); for (let i = 0; i < n; i++) { const a = Math.atan2(r[i * 2 + 1] - cz, r[i * 2] - cx); o[i * 2] = cx + Math.cos(a) * m; o[i * 2 + 1] = cz + Math.sin(a) * m; } return o;
  }
  const t = Math.atan2(sz, sx) / 4, ux = Math.cos(t), uz = Math.sin(t), o = new Float64Array(n * 2), ax = AXIS.fill(-1, 0, n);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, dx = r[j * 2] - r[i * 2], dz = r[j * 2 + 1] - r[i * 2 + 1], a = Math.abs(dx * ux + dz * uz), b = Math.abs(-dx * uz + dz * ux), dev = Math.min(a, b) / (len[i] || 1);
    if (dev < Math.min(0.32, 0.04 + (0.55 * relax) / Math.max(len[i], 0.3)) && Math.min(a, b) < 0.9 * relax) ax[i] = a >= b ? 0 : 1;
  }
  const U = UU, V = VV, ou = OU, ov = OV; for (let i = 0; i < n; i++) { ou[i] = U[i] = r[i * 2] * ux + r[i * 2 + 1] * uz; ov[i] = V[i] = -r[i * 2] * uz + r[i * 2 + 1] * ux; }
  // runs of edges on the same axis share one line
  let st = 0; while (st < n && ax[st] === ax[(st + n - 1) % n]) st++; if (st === n) return null;
  for (let k = 0; k < n;) {
    const i = (st + k) % n, a = ax[i]; let m = 1; while (k + m < n && ax[(i + m) % n] === a) m++;
    if (a >= 0) {
      const P = a === 0 ? V : U; let s = 0, w = 0; for (let q = 0; q < m; q++) { const e = (i + q) % n, f = (e + 1) % n; s += len[e] * (P[e] + P[f]) * 0.5; w += len[e]; } s /= w;
      let bad = 0; for (let q = 0; q <= m; q++) bad = Math.max(bad, Math.abs(P[(i + q) % n] - s));
      if (bad < 0.8 * relax) for (let q = 0; q <= m; q++) (a === 0 ? ov : ou)[(i + q) % n] = s;
    }
    k += m;
  }
  for (let i = 0; i < n; i++) { const du = clamp(ou[i] - U[i], -relax, relax), dv = clamp(ov[i] - V[i], -relax, relax), u = U[i] + du, v = V[i] + dv; o[i * 2] = u * ux - v * uz; o[i * 2 + 1] = u * uz + v * ux; }
  return o;
}
const maxOf = (a: Float64Array, n: number) => { let m = 0; for (let i = 0; i < n; i++) if (a[i] > m) m = a[i]; return m; };
/** drops repeated points, spikes and points in the middle of straight walls */
function tidy(r: number[], tol: number): number[] {
  let a = r;
  for (let pass = 0; pass < 2; pass++) {
    const o: number[] = [], n = a.length;
    for (let i = 0; i < n; i += 2) {
      const m = o.length, px = m ? o[m - 2] : a[n - 2], pz = m ? o[m - 1] : a[n - 1], x = a[i], z = a[i + 1], qx = a[(i + 2) % n], qz = a[(i + 3) % n];
      if (Math.hypot(x - px, z - pz) < 0.18) continue;
      const dx = qx - px, dz = qz - pz, l = Math.hypot(dx, dz), d = l < 1e-6 ? 0 : Math.abs((x - px) * dz - (z - pz) * dx) / l; if (d < tol) continue;
      o.push(x, z);
    }
    if (o.length < 6) return pass ? a : r; if (o.length === n) return o; a = o;
  }
  return a;
}
const S = 1000; // clipper works on millimetres
export function clipRings(rings: number[][], c: Rect): number[][][] {
  const k = new Clipper64(), toP = (r: number[]) => { const p: Path64 = []; for (let i = 0; i < r.length; i += 2) p.push({ x: Math.round(r[i] * S), y: Math.round(r[i + 1] * S) }); return p; };
  k.addPaths(rings.map(toP), PathType.Subject); k.addPaths([toP([c.x0, c.z0, c.x1, c.z0, c.x1, c.z1, c.x0, c.z1])], PathType.Clip);
  const sol: Paths64 = []; k.execute(ClipType.Intersection, FillRule.EvenOdd, sol); const out: number[][][] = [], holes: number[][] = [];
  for (const p of sol) { const r: number[] = []; for (const q of p) r.push(q.x / S, q.y / S); if (r.length < 6) continue; if (area2(r) > 0) out.push([r]); else holes.push(r); }
  for (const h of holes) (out.find((o) => pointIn([o[0]], (h[0] + h[2]) / 2, (h[1] + h[3]) / 2)) ?? out[0])?.push(h);
  return out;
}
export function cellRects(ctx: BlockContext): { key: number; r: Rect; cx: number; cz: number }[] {
  const o = []; for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) { const x = ctx.bx * CELLS + i, y = ctx.by * CELLS + j, r = ctx.frame.rect(CELL_Z, x, y); o.push({ key: tileKey(CELL_Z, x, y), r, cx: (r.x0 + r.x1) / 2, cz: (r.z0 + r.z1) / 2 }); } return o;
}
/** index 0..15 of the cell containing the point (points outside the block go to the nearest cell) */
export function cellIndex(ctx: BlockContext, x: number, z: number): number {
  const [tx, ty] = ctx.frame.tileAt(CELL_Z, x, z); return clamp(ty - ctx.by * CELLS, 0, CELLS - 1) * CELLS + clamp(tx - ctx.bx * CELLS, 0, CELLS - 1);
}

// --- surroundings ------------------------------------------------------------------------
/** What the streets around a facade are: 0 nothing, then growing importance. */
const RANK: Record<string, number> = { service: 1, track: 1, path: 1, footway: 2, steps: 2, cycleway: 1, unknown: 2, unclassified: 3, residential: 3, living_street: 4, tertiary: 5, secondary: 6, primary: 7, trunk: 5, pedestrian: 8 };
const PLAZA = 9;
/** Low resolution statistics shared by the estimates: built-up share, retail and food density, land use. */
export class Surroundings {
  readonly g = 16; readonly nx: number; readonly nz: number; readonly built: Float32Array; readonly retail: Float32Array; readonly food: Float32Array;
  constructor(readonly rect: Rect) { this.nx = Math.ceil((rect.x1 - rect.x0) / this.g) + 5; this.nz = Math.ceil((rect.z1 - rect.z0) / this.g) + 5; const n = this.nx * this.nz; this.built = new Float32Array(n); this.retail = new Float32Array(n); this.food = new Float32Array(n); }
  idx(x: number, z: number) { return clamp(Math.floor((z - this.rect.z0) / this.g) + 2, 0, this.nz - 1) * this.nx + clamp(Math.floor((x - this.rect.x0) / this.g) + 2, 0, this.nx - 1); }
  /** sum over (2r+1)^2 cells */
  box(a: Float32Array, r: number): Float32Array {
    const { nx, nz } = this, t = new Float32Array(a.length), o = new Float32Array(a.length);
    for (let j = 0; j < nz; j++) { let s = 0; for (let i = -r; i < nx; i++) { if (i + r < nx) s += a[j * nx + i + r]; if (i - r - 1 >= 0) s -= a[j * nx + i - r - 1]; if (i >= 0) t[j * nx + i] = s; } }
    for (let i = 0; i < nx; i++) { let s = 0; for (let j = -r; j < nz; j++) { if (j + r < nz) s += t[(j + r) * nx + i]; if (j - r - 1 >= 0) s -= t[(j - r - 1) * nx + i]; if (j >= 0) o[j * nx + i] = s; } }
    return o;
  }
}
/** Points within `r` metres, for the shop decision which needs more precision than the 16 m statistics. */
export class PointGrid {
  private m = new Map<number, number[]>(); constructor(readonly size: number) {}
  private k(i: number, j: number) { return (i + 5000) * 20011 + (j + 5000); }
  add(x: number, z: number) { const k = this.k(Math.floor(x / this.size), Math.floor(z / this.size)), l = this.m.get(k); if (l) l.push(x, z); else this.m.set(k, [x, z]); }
  count(x: number, z: number, r: number): number { let c = 0; const s = this.size; for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++) for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) { const l = this.m.get(this.k(i, j)); if (l) for (let q = 0; q < l.length; q += 2) if ((l[q] - x) ** 2 + (l[q + 1] - z) ** 2 < r * r) c++; } return c; }
  nearest(x: number, z: number, r: number): number { let b = r; const s = this.size; for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++) for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) { const l = this.m.get(this.k(i, j)); if (l) for (let q = 0; q < l.length; q += 2) { const d = Math.hypot(l[q] - x, l[q + 1] - z); if (d < b) b = d; } } return b; }
}
const RELIGION: [RegExp, string][] = [[/muslim/, 'muslim'], [/christian|church|cathedral/, 'christian'], [/buddhist/, 'buddhist'], [/hindu/, 'hindu'], [/shinto/, 'shinto'], [/jewish|synagogue/, 'jewish'], [/sikh/, 'hindu']];
const religionOf = (s: string) => RELIGION.find(([r]) => r.test(s))?.[1];

export interface BuildingStats { buildings: number; parts: number; shrines: number; known: number; dropped: number }
export function buildBuildings(ctx: BlockContext, style: StyleProfile): { cells: Map<number, Out>; shrines: ShrineDef[]; stats: BuildingStats } {
  const R = ctx.rect, FH = style.floorHeight, all: B[] = [], stats: BuildingStats = { buildings: 0, parts: 0, shrines: 0, known: 0, dropped: 0 };
  // ---- collect
  const make = (f: Feat, rings: number[][], part: boolean, parent: number): B | null => {
    const r = rings[0]; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < r.length; i += 2) { if (r[i] < x0) x0 = r[i]; if (r[i] > x1) x1 = r[i]; if (r[i + 1] < z0) z0 = r[i + 1]; if (r[i + 1] > z1) z1 = r[i + 1]; }
    const [x, z, a] = centroid(r); let area = a; for (let i = 1; i < rings.length; i++) area -= Math.abs(area2(rings[i])) / 2; if (area < (part ? 0.7 : 6)) return null;
    const id = part ? String(f.p.building_id ?? f.id) : f.id;
    return {
      f, id, seed: hashStr(id), part, parent, ml: false, ghost: x1 <= R.x0 || x0 >= R.x1 || z1 <= R.z0 || z0 >= R.z1, border: x0 < R.x0 || x1 > R.x1 || z0 < R.z0 || z1 > R.z1, rings: rings.map((q) => q.slice()), edge: [], area, x, z, x0, z0, x1, z1,
      box: { h: 0, L: 1, W: 1, x, z, fill: 1 }, type: BType.Generic, flags: 0, dead: false, top: NaN, min: 0, roofH: 0, roof: Roof.Flat, axis: 0, floors: 0, known: false, color: 0, roofColor: 0,
    };
  };
  const byId = new Map<string, number[]>();
  for (const { f, rings } of ctx.buildings) { const b = make(f, rings, false, -1); if (!b) continue; b.ml = f.p['@geometry_source'] !== 'OpenStreetMap' && /Microsoft|Google|Open Buildings/i.test(String(f.p['@geometry_source'])); const l = byId.get(b.id); if (l) l.push(all.length); else byId.set(b.id, [all.length]); all.push(b); }
  const nOut = all.length;
  for (const { f, rings } of ctx.parts) {
    const own = byId.get(String(f.p.building_id)) ?? [], b = make(f, rings, true, -1); if (!b) continue;
    b.parent = own.find((i) => pointIn(all[i].rings, b.x, b.z)) ?? own.sort((p, q) => all[q].area - all[p].area)[0] ?? -1; all.push(b);
  }
  // ---- duplicates: machine-learned footprints under surveyed ones, and copies of the same outline
  dropDuplicates(all, nOut);
  for (let i = 0; i < nOut; i++) if (!all[i].dead && bridgePart(ctx, all[i])) { all[i].dead = true; for (let k = nOut; k < all.length; k++) if (all[k].parent === i) all[k].dead = true; } // pylons are built with their bridge
  for (let i = nOut; i < all.length; i++) if (all[i].parent >= 0 && all[all[i].parent].dead) all[i].parent = -1;
  // ---- straight walls, right angles; shared corners stay shared, so rows stay closed
  if (!ctx.draft) straighten(all, ctx);
  for (const b of all) if (!b.dead) { const [x, z, a] = centroid(b.rings[0]); b.x = x; b.z = z; let s = a; for (let i = 1; i < b.rings.length; i++) s -= Math.abs(area2(b.rings[i])) / 2; b.area = s; b.box = minBox(b.rings[0], a); if (s < (b.part ? 0.6 : 5)) b.dead = true; }

  // ---- surroundings
  const sur = new Surroundings(R), retail = new PointGrid(20), relig = new Map<string, PointGrid>(), famous = new PointGrid(20);
  for (let i = 0; i < nOut; i++) { const b = all[i]; if (!b.dead) sur.built[sur.idx(b.x, b.z)] += b.area; }
  for (const p of ctx.places) { const c = String(p.p.basic_category ?? ''), x = p.parts[0][0], z = p.parts[0][1]; if (isRetail(c)) { retail.add(x, z); sur.retail[sur.idx(x, z)]++; continue; } if (/place_of_worship|religious_land/.test(c)) { const k = religionOf(c) ?? 'any'; let g = relig.get(k); if (!g) relig.set(k, (g = new PointGrid(20))); g.add(x, z); } if (/historic_site|monument/.test(c)) famous.add(x, z); }
  const cell = sur.g * sur.g, built = sur.box(sur.built, 3).map((v) => v / (49 * cell)), shops = sur.box(sur.retail, 3).map((v) => v / 1.2); // share of ground covered; retail places per hectare
  const rim = borderDensity(all, nOut, ctx.places, R), around = (b: B): [number, number] => { if (b.border) return rim(b); const c = sur.idx(b.x, b.z); return [built[c], shops[c]]; };
  const luType = new BlockRaster(R, 8, 40);
  for (const f of ctx.landUse) if (f.type === 3) { const t = f.sub === 'medical' ? BType.Medical : f.sub === 'education' ? BType.Education : f.cls === 'industrial' ? BType.Industrial : f.sub === 'religious' ? BType.Religious : f.sub === 'military' ? BType.Military : f.cls === 'railway' ? BType.Transport : 0; if (t) luType.polygon(f.parts, t); }

  // ---- ruins and free-standing walls: slivers without any attribute, many of them together (Forum Romanum, Pompeii, Ephesus)
  const thin = new PointGrid(30), dig = new BlockRaster(R, 8, 40); for (const f of [...ctx.landUse, ...ctx.land]) if (f.type === 3 && /archaeological_site|ruins/.test(String(f.p.source_tags))) dig.polygon(f.parts, 1);
  const slight = (b: B) => { let p = 0; for (const r of b.rings) for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; p += Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]); } return (2 * b.area) / p; };
  // mastabas, tombs and temples of an excavation are outlines without storeys: solid stone, never a block of flats
  const plain = (b: B) => !b.dead && !b.ml && !b.f.cls && !b.f.sub && b.f.p.height === undefined && b.f.p.num_floors === undefined && b.f.p.has_parts !== true, TOMB = /\btombs?\b|mastaba|tumulus|\btombe|مقبرة|مصطبة/i, ANCIENT = /^(EG|SD|GR|IT|TR|CY|JO|LB|SY|TN|LY|DZ|MA|MT|PE|MX|GT)$/.test(ctx.area.country);
  for (let i = 0; i < nOut; i++) {
    const b = all[i]; if (b.dead) continue; const old = dig.at(b.x, b.z) === 1, temple = ANCIENT && b.f.cls === 'temple' && b.f.p.height === undefined; if (!temple && !(plain(b) && (TOMB.test(b.f.name ?? '') || (old && b.area >= 60)))) continue;
    b.type = BType.Small; b.flags |= BFlag.Historic; b.floors = 1; b.ruin = true; b.top = (temple ? 3.4 : 1.5) + Math.min(3.2, Math.sqrt(b.area) * 0.09) + 1.3 * hash2(b.seed, 41);
  }
  // temple mounds, platforms and palaces of the Maya and their neighbours keep their shape: they become models (makeShrines). Only what bends around a court stays plain masonry
  const MESO = /^(MX|GT|BZ|HN|SV)$/.test(ctx.area.country), pyr: B[] = [], old: B[] = []; let site = (x: number, z: number) => dig.at(x, z) === 1;
  if (MESO) { // Teotihuacan is not outlined as an excavation: there the names tell
    for (let i = 0; i < nOut; i++) { const b = all[i], s = b.f.name ?? ''; if (b.dead || b.f.cls) continue; if (/pir[aá]mide|pyramid/i.test(s)) pyr.push(b); if (/pir[aá]mide|pyramid|templo|palacio|plataforma|conjunto|juego de pelota|ciudadela|murallas|basamento|adosada/i.test(s)) old.push(b); }
    if (pyr.length && old.length > 3) { const in0 = site; site = (x, z) => in0(x, z) || pyr.some((q) => Math.hypot(q.x - x, q.z - z) < 480) || old.some((q) => Math.hypot(q.x - x, q.z - z) < 130); }
  }
  if (MESO) for (let i = 0; i < nOut; i++) {
    const b = all[i], p = b.f.p, name = b.f.name ?? '', side = Math.sqrt(b.area), r = hash2(b.seed, 41); if (b.dead || (b.ml && !old.some((q) => Math.hypot(q.x - b.x, q.z - b.z) < 110) /* a roof seen from the air between ruins is one of them */) || !site(b.x, b.z) || p.has_parts === true || (b.f.cls && b.f.cls !== 'temple') || !/^(entertainment|religious|)$/.test(b.f.sub ?? '') || b.area < 60 || /museo|museum|visit|taquilla|ba[ñn]o|tienda|restauran/i.test(name)) continue;
    b.type = BType.Small; b.flags |= BFlag.Historic; b.floors = 1; b.ruin = true; b.mound = b.box.fill > 0.42; b.color = ctx.area.country === 'MX' ? 0xb7ad99 : 0xaaa390; b.flags |= BFlag.ColorKnown; const h = num(p.height);
    b.top = h > 1 && h < 80 ? h : !b.mound ? 1.4 + Math.min(2.6, side * 0.05) : b.box.L > 60 && b.box.L > b.box.W * 4.2 ? 7 : /pir[aá]mide|pyramid/i.test(name) ? clamp(side * 0.44, 7, 62) : /templo|temple|castillo|osario|acr[oó]polis/i.test(name) ? clamp(side * 0.29, 4.5, 26) : /plataf|platform|altar|adorat|cr[aá]neo|tzompan/i.test(name) ? clamp(side * 0.09, 1.3, 3) : name ? clamp(side * 0.17, 4.2, 9) : b.area < 160 ? 1 + 1.6 * r : clamp(side * (0.05 + 0.2 * r), 1.4, 12);
  }
  const mute = (b: B) => !b.dead && !b.ruin && !b.ml && !b.f.cls && !b.f.sub && !b.f.name && b.f.p.height === undefined && b.f.p.num_floors === undefined && b.f.p.has_parts !== true;
  for (let i = 0; i < nOut; i++) { const b = all[i]; if (mute(b) && b.area < 90 && slight(b) < 1.25) thin.add(b.x, b.z); }
  for (let i = 0; i < nOut; i++) { const b = all[i]; if (!mute(b)) continue; const t = slight(b), n = thin.count(b.x, b.z, 45); if (t < 0.95 || n >= 4 || (dig.at(b.x, b.z) && (n > 0 || b.area < 60))) { b.type = BType.Small; b.flags |= BFlag.Historic; b.floors = 1; b.top = n >= 4 || dig.at(b.x, b.z) ? 0.8 + 2.4 * hash2(b.seed, 41) * Math.min(1, 0.5 + t * 0.3) : 2.4; b.ruin = true; } }
  // ---- moles and breakwaters somebody outlined as a building: long, thin, nothing known about them and sea on both sides (Kadikoy)
  if (ctx.sea.length) for (let i = 0; i < nOut; i++) {
    const b = all[i]; if (!mute(b) || b.box.L < 90 || b.box.W > 34 || b.box.L < b.box.W * 6) continue; const { h, L, W, x, z } = b.box, ux = Math.sin(h), uz = -Math.cos(h); let wet = 0, n = 0;
    for (const t of [-0.4, -0.2, 0, 0.2, 0.4]) for (const s of [-1, 1]) { const px = x + ux * L * t + uz * s * (W / 2 + 14), pz = z + uz * L * t - ux * s * (W / 2 + 14); n++; if (ctx.sea.some((q) => pointIn(q, px, pz))) wet++; }
    if (wet >= n * 0.6) { b.type = BType.Small; b.flags |= BFlag.Historic; b.floors = 1; b.ruin = true; b.top = 2.3; }
  }
  // ---- types, names, colours, tagged roof
  for (let i = 0; i < all.length; i++) {
    const b = all[i]; if (b.dead || b.ruin) continue; const p = b.f.p, up = b.part && b.parent >= 0 ? all[b.parent] : null, name = b.f.name ?? '';
    b.type = TYPE[b.f.cls] ?? TYPE[b.f.sub] ?? (up ? up.type : BType.Generic); if (up && !b.f.cls) b.flags |= up.flags & (BFlag.Monument | BFlag.Historic);
    if (b.part) b.flags |= BFlag.Part;
    else {
      if (b.type === BType.Generic || b.type === BType.Civic) { if (CASTLE.test(name)) b.type = BType.Castle; else if (b.type === BType.Generic) { const t = luType.at(b.x, b.z); if (t && b.area > 60) b.type = t; } }
      const said = b.type === BType.Religious || (b.type === BType.Generic && worshipName(name)) ? FAITH.find(([r]) => r.test(name))?.[1] : undefined; if (said) b.type = said;
      if ((b.type === BType.Religious && !/monastery|presbytery|convent/.test(b.f.cls)) || (b.type === BType.Generic && name && worshipName(name))) for (const [k, g] of relig) if (g.count(b.x, b.z, Math.min(22, Math.sqrt(b.area))) > 0 && (b.type === BType.Religious || k !== 'any')) { b.type = k === 'muslim' ? BType.Mosque : k === 'christian' ? BType.Church : k === 'any' ? BType.Religious : BType.Temple; }
      if (b.type === BType.Generic && b.area < (around(b)[0] > 0.36 ? 13 : 26)) b.type = BType.Small; // in dense quarters 20 m2 is a full house
      if (languages(b.f) >= 8 || b.type === BType.Castle || (b.f.sub === 'religious' && b.area > 90) || (name && b.area > 150 && (FINE.test(name) || ((b.type === BType.Generic || b.type === BType.Civic || b.type === BType.Entertainment) && STATELY.test(name))))) b.flags |= BFlag.Monument;
      if (b.type === BType.Castle || b.flags & BFlag.Monument && (b.f.sub === 'religious' || famous.count(b.x, b.z, Math.sqrt(b.area)) > 0)) b.flags |= BFlag.Historic;
    }
    b.color = colour(p.facade_color) || (up ? up.color : 0); if (!b.color && p.facade_material) b.color = FACADE_MAT[String(p.facade_material)] ?? 0; if (b.color) b.flags |= BFlag.ColorKnown;
    b.roofColor = tiled(colour(p.roof_color)) || ROOF_MAT[String(p.roof_material ?? '')] || (up ? up.roofColor : 0) || (b.part ? b.color : 0); // untagged roofs of parts are of the same stuff as the walls
  }

  // ---- nameless buildings on temple ground are galleries, gates and priests' halls: low and roofed like the temple beside them, no stone towers (Todai-ji)
  const wats = new PointGrid(80); for (let i = 0; i < nOut; i++) { const b = all[i]; if (!b.dead && b.type === BType.Temple) wats.add(b.x, b.z); }
  for (let i = 0; i < nOut; i++) { const b = all[i]; if (!b.dead && b.type === BType.Religious && !b.f.cls && !b.f.sub && wats.count(b.x, b.z, 170)) { b.type = BType.Temple; b.flags |= BFlag.Historic; } }
  if (MESO) for (const b of all) if (!b.dead && b.part && !b.color && b.parent >= 0 && !all[b.parent].f.cls && site(b.x, b.z)) { b.type = BType.Small; b.color = b.roofColor = 0xb7ad99; b.flags |= BFlag.ColorKnown | BFlag.Historic; } // slopes and terraces of a pyramid drawn part by part
  // ---- palaces of East Asia (Gyeongbokgung, Forbidden City): most halls and galleries carry a name at best. Many hall names close together make a court of timber halls, not blocks of flats
  if (COURTLY.has(ctx.area.country)) {
    const halls = new PointGrid(60), hall = (b: B) => { const n = b.f.json<{ primary?: string; common?: Record<string, string> }>('names'); return !!n && [n.primary, n.common?.zh, n.common?.ja].some((t) => !!t && HALL.test(t) && !/[0-9]|大[門门]$/.test(t)); };
    for (let i = 0; i < nOut; i++) { const b = all[i]; if (!b.dead && b.area > 40 && b.area < 4000 && b.f.name && hall(b)) halls.add(b.x, b.z); }
    for (let i = 0; i < nOut; i++) { const b = all[i], p = b.f.p; if (b.dead || b.type !== BType.Generic || b.f.cls || b.f.sub || num(p.height) > 24 || num(p.num_floors) > 2 || halls.count(b.x, b.z, 180) < 6 || !halls.count(b.x, b.z, 70)) continue; b.type = BType.Temple; b.flags |= BFlag.Historic | BFlag.Monument; }
    // ---- the grounds of a Japanese castle: turrets, gates and store houses with white plaster and grey tiles, no brick cottages
    if (ctx.area.country === 'JP') {
      for (let i = 0; i < nOut; i++) { const b = all[i]; if (!b.dead && b.area < 200 && /手水|水舎|水屋/.test(b.f.name ?? '')) { b.type = BType.Roof; b.kura = true; b.flags |= BFlag.Historic; if (!b.roofColor) b.roofColor = 0x5e656b; } else if (!b.dead && b.area < 120 && (b.type === BType.Temple || b.f.sub === 'religious') && !(num(b.f.p.height) > 6)) { b.type = BType.Small; b.kura = true; b.flags |= BFlag.Historic | BFlag.Monument | BFlag.ColorKnown; b.color ||= 0xf1eee6; b.roofColor ||= 0x5e656b; } } // side chapels too small for a model; the basin where hands are washed stands under an open roof
      const keep = new PointGrid(60); for (let i = 0; i < nOut; i++) { const b = all[i]; if (!b.dead && /(櫓|天守閣?|[^寺大]城|多聞|^.の門)$/.test(b.f.name ?? '')) keep.add(b.x, b.z); }
      for (let i = 0; i < nOut; i++) {
        const b = all[i], p = b.f.p, own = /(櫓|[^大]門|番所|米蔵|土蔵)$/.test(b.f.name ?? ''); if (b.dead || (b.f.cls && b.f.cls !== 'roof' && b.f.cls !== 'shelter') || (b.f.sub && b.f.sub !== 'outbuilding') || num(p.height) > 16 || num(p.num_floors) > 3 || b.area > 1500 || keep.count(b.x, b.z, 230) < 4 || (!own && keep.count(b.x, b.z, 130) < 2)) continue;
        b.type = BType.Small; b.kura = true; b.flags = (b.flags & ~BFlag.HasShops) | BFlag.Historic | BFlag.Monument | BFlag.ColorKnown; if (!b.color) b.color = 0xf1eee6; if (!b.roofColor) b.roofColor = 0x5e656b;
      }
    }
    // ---- roofed walks around their courts: narrow wings that bend or run around a yard, or long rows in line with a great hall, mapped without a word (Gyeongbokgung, Todai-ji)
    const great: B[] = []; for (let i = 0; i < nOut; i++) { const b = all[i]; if (!b.dead && b.type === BType.Temple && b.area > 380 && b.box.W > 14) great.push(b); }
    if (great.length) for (let i = 0; i < nOut; i++) {
      const b = all[i], p = b.f.p; if (b.dead || b.f.name || b.f.cls || b.f.sub || b.area < 110 || num(p.height) > 9 || num(p.num_floors) > 1 || (b.type !== BType.Generic && b.type !== BType.Temple)) continue;
      const w = wingOf(b), bent = b.area < b.box.L * b.box.W * 0.72, long = b.area / w; if (w > 14 || w < 2.5 || long < w * (bent ? 3 : 5) || long < 30) continue;
      if (!great.some((g) => { const d = Math.hypot(g.x - b.x, g.z - b.z), t = Math.abs(Math.sin(2 * (g.box.h - b.box.h))); return d < (bent ? 120 : 85) && t < 0.12 && (bent || g.area > 800 || halls.count(b.x, b.z, 180) > 5); })) continue;
      b.type = BType.Temple; b.flags |= BFlag.Historic | BFlag.Monument; b.walk = true;
    }
    // side gates and corner pieces drawn on their own between two walks belong to them
    const walks = all.slice(0, nOut).filter((b) => b.walk), touch = (a: Float32Array | number[], c: Float32Array | number[]) => { for (let i = 0; i < a.length; i += 2) for (let j = 0, k = c.length - 2; j < c.length; k = j, j += 2) { const dx = c[j] - c[k], dz = c[j + 1] - c[k + 1], t = clamp(((a[i] - c[k]) * dx + (a[i + 1] - c[k + 1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); if (Math.hypot(a[i] - c[k] - dx * t, a[i + 1] - c[k + 1] - dz * t) < 2.2) return true; } return false; };
    if (walks.length) for (let i = 0; i < nOut; i++) {
      const b = all[i], p = b.f.p; if (b.dead || b.walk || b.f.name || b.f.cls || b.f.sub || b.area < 25 || b.area > 700 || num(p.height) > 9 || num(p.num_floors) > 1 || (b.type !== BType.Generic && b.type !== BType.Temple && b.type !== BType.Religious)) continue;
      if (walks.some((w) => Math.hypot(w.x - b.x, w.z - b.z) < w.box.L + b.box.L && (touch(b.rings[0], w.rings[0]) || touch(w.rings[0], b.rings[0])))) { b.type = BType.Temple; b.flags |= BFlag.Historic | BFlag.Monument; b.walk = true; }
    }
  }

  // ---- heights: what the data says
  const say = (b: B) => {
    const p = b.f.p; let h = num(p.height), fl = num(p.num_floors); if (!(h > 0.2 && h < 840)) h = NaN; if (!(fl >= 1 && fl < 170)) fl = NaN; const mf = num(p.min_floor); let m = num(p.min_height); if (!(m >= 0)) m = mf > 0 ? mf * FH : 0;
    b.roof = ROOFS[String(p.roof_shape ?? '')] ?? (b.roof = Roof.Flat); b.roofH = num(p.roof_height); b.min = m; b.floors = fl || 0;
    if (!Number.isNaN(h)) { b.top = Math.max(h, m + 0.2); b.known = true; }
    else if (!Number.isNaN(fl)) { b.top = fl * (!b.part && b.area > 4000 && fl <= 4 && (b.type === BType.Castle || b.type === BType.Entertainment || b.type === BType.Civic) ? Math.max(FH, 6.2) /* palaces and museums have high rooms */ : FH) + (b.type === BType.Commercial || b.type === BType.Office ? 1 : 0.4) + (Number.isNaN(b.roofH) ? 0 : b.roofH); if (b.top < m + 2) b.top = m + FH; b.known = true; }
    if (b.known && !b.part) b.top = Math.max(b.top, 2.2);
  };
  for (const b of all) if (!b.dead && !b.ruin) say(b);
  // houses on a bridge (Rialto, Ponte Vecchio): a storey above the ground without a lower edge must not dam up the river
  for (const b of all) if (!b.dead && b.known && b.part && num(b.f.p.level) >= 1 && !(b.min > 0) && b.top > 4) { const r = b.rings[0]; let k = 0, n = 0; for (let i = 0; i < r.length; i += 2) for (const t of [0.2, 0.6]) { n++; const x = r[i] + (b.x - r[i]) * t, z = r[i + 1] + (b.z - r[i + 1]) * t; if (ctx.water.some((w) => w.type === 3 && pointIn(w.parts, x, z))) k++; } if (k > n * 0.3) b.min = 1.5; }
  // ---- parts instead of the outline, when they really describe the building
  const kids = new Map<number, number[]>(); for (let i = nOut; i < all.length; i++) if (!all[i].dead && all[i].parent >= 0) { const l = kids.get(all[i].parent); if (l) l.push(i); else kids.set(all[i].parent, [i]); }
  // the sweeping upper roof of a hall is often mapped as a plain block that overhangs the storey below it (throne hall of Gyeongbokgung)
  if (COURTLY.has(ctx.area.country)) for (const list of kids.values()) for (const i of list) { const b = all[i]; if (b.known && b.min > 3 && b.top - b.min > 3 && b.f.p.roof_shape === undefined && b.f.p.roof_color && list.some((k) => k !== i && Math.abs(all[k].top - b.min) < 1.6 && all[k].area < b.area * 0.8 && all[k].area > b.area * 0.3)) { b.roof = Roof.Hipped; b.roofH = b.top - b.min - 0.5; } }
  // ---- an imperial court (Forbidden City): many roofs tagged orange stand for yellow glazed tiles; what carries no colour there is red timber on white marble, not brick
  if (/CN|VN/.test(ctx.area.country)) {
    const amber = (c: number) => (c >> 16) > 0xc8 && ((c >> 8) & 255) > 0x70 && ((c >> 8) & 255) < 0xc8 && (c & 255) < 0x80, tiles = new PointGrid(60); for (const b of all) if (!b.dead && amber(b.roofColor)) tiles.add(b.x, b.z);
    for (const b of all) {
      if (b.dead || tiles.count(b.x, b.z, 130) < 6 || (!b.part && !amber(b.roofColor) && !b.f.name)) continue; const gold = amber(b.roofColor), high = b.known ? b.top - b.min : NaN; if (gold) b.roofColor = 0xd8a036;
      if (b.type === BType.Generic || b.type === BType.Civic || b.type === BType.Castle || b.type === BType.Entertainment || b.type === BType.Religious) b.type = BType.Temple; if (b.type !== BType.Temple || (b.f.p.facade_color !== undefined && !amber(b.color))) continue;
      const base = b.part && b.min < 1 && high < 6 && !gold; b.color = base ? 0xe3ded1 : 0x8f2f25; b.flags |= BFlag.ColorKnown | BFlag.Historic | BFlag.Monument; if (base || (b.part && !gold && !b.roofColor)) b.roofColor = base ? 0xd3cdbf : 0xb9b0a2; if (base || (b.part && b.min < 1 && b.area > 2500)) b.type = BType.Small; /* terraces and gate bastions are solid */
    }
  }
  for (const [pi, list] of kids) partsOrOutline(all, all[pi], list);
  // ---- lean-to parts without a direction (eaves of Chinese halls, stairs and ramps drawn as sloping blocks) rise towards the part they lean on
  for (const list of kids.values()) for (const i of list) {
    const b = all[i]; if (b.dead || b.roof !== Roof.Skillion || !b.known || num(b.f.p.roof_direction) >= 0) continue; const { h, L, W, x, z } = b.box;
    const lean = (a: number, r: number) => { const px = x + Math.sin(a) * (r + 1), pz = z - Math.cos(a) * (r + 1); let t = 0; for (const k of list) { const q = all[k]; if (k !== i && !q.dead && q.roof !== Roof.Skillion && q.known && q.min < b.top && q.top > b.top - 0.8 && q.top > t && pointIn([q.rings[0]], px, pz)) t = q.top; } return t; };
    for (const [a, r] of [[h + Math.PI / 2, W / 2], [h, L / 2]] as const) { const p = lean(a, r), q = lean(a + Math.PI, r); if (!p === !q) continue; b.high = p ? a : a + Math.PI; if (!(b.roofH > 0) && (b.min > 2 || Math.abs((p || q) - b.top) < 0.8)) b.roofH = Math.max(0.4, b.top - b.min - 0.25); break; }
  }
  // columns and monuments whose shaft is not mapped: the capital must not hang in the air
  for (const [pi, list] of kids) { if (all[pi].area > 90) continue; const up = list.filter((i) => !all[i].dead && all[i].min > 5).sort((a, b) => all[a].min - all[b].min || all[a].area - all[b].area); if (up.length && !list.some((i) => !all[i].dead && all[i].min <= 5 && all[i].top >= all[up[0]].min - 1)) all[up[0]].min = 0; }
  for (let i = nOut; i < all.length; i++) { const b = all[i]; if (!b.dead && b.parent < 0 && !b.known) b.dead = true; }

  // ---- heights: estimate the rest
  estimate(all, nOut, ctx, style, around);

  // ---- roofs
  for (let i = 0; i < all.length; i++) { const b = all[i]; if (b.dead) continue; if (!(b.flags & BFlag.Hidden)) chooseRoof(b, ctx, style, around(b)[0]); else if (!(b.roofH > 0)) b.roofH = 0 /* untagged is NaN; an outline replaced by its parts or a shrine never gets a roof */; else b.roofH = Math.min(b.roofH, b.top - b.min); }

  // ---- facades and party walls
  for (const b of all) if (!b.dead && !b.ruin && unusual(b)) b.flags |= BFlag.Plain;
  const live = all.filter((b) => !b.dead && !(b.flags & BFlag.Hidden)), masks = streetMask(ctx, live);
  if (ctx.draft) for (const b of live) b.edge = b.rings.map((r) => new Array<number>(r.length / 2).fill(b.ghost ? 0 : Edge.Street)); else facades(live, ctx, masks, retail); // the first look: every wall is a front

  // ---- worship buildings become models
  const shrines = makeShrines(all, live, ctx, relig);
  stats.shrines = shrines.length;

  // ---- pack
  const cells = new Map<number, Out>(), rects = cellRects(ctx), per: Piece[][] = rects.map(() => []);
  for (const b of all) {
    if (b.dead || b.ghost) { stats.dropped++; continue; }
    if (b.part) stats.parts++; else stats.buildings++; if (b.known) stats.known++;
    // reference ground: both blocks must agree on it, so a building on the border takes it from the border itself
    const cut: number[] = [], { rings } = b;
    if (b.border) { const r = rings[0]; for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; for (const [a, c, k] of [[r[i], r[j], R.x0], [r[i], r[j], R.x1]] as const) if (a < k !== c < k) cut.push(ctx.y(k, r[i + 1] + ((r[j + 1] - r[i + 1]) * (k - a)) / (c - a))); for (const [a, c, k] of [[r[i + 1], r[j + 1], R.z0], [r[i + 1], r[j + 1], R.z1]] as const) if (a < k !== c < k) cut.push(ctx.y(r[i] + ((r[j] - r[i]) * (k - a)) / (c - a), k)); } }
    const pieces = b.border ? clipWithEdges(b, R) : [{ rings, edge: b.edge }];
    for (const q of pieces) {
      const [x, z, a] = centroid(q.rings[0]); if (a < (b.part ? 0.5 : b.area > 40 ? 1.5 : 5)) continue;
      let lo = Infinity, hi = -Infinity; const r = q.rings[0], at: number[] = []; for (let i = 0; i < r.length; i += 2) { const y = ctx.y(r[i], r[i + 1]); at.push(y); if (y < lo) lo = y; if (y > hi) hi = y; const j = (i + 2) % r.length; if (Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]) > 14) { const m = ctx.y((r[i] + r[j]) / 2, (r[i + 1] + r[j + 1]) / 2); at.push(m); if (m < lo) lo = m; if (m > hi) hi = m; if (a > 3000) for (let k = 14, L = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]); k < L; k += 14) at.push(ctx.y(r[i] + ((r[j] - r[i]) * k) / L, r[i + 1] + ((r[j + 1] - r[i + 1]) * k) / L)); } }
      per[cellIndex(ctx, x, z)].push({ b, rings: q.rings, edge: q.edge, lo, hi, ref: cut.length && !(a > 3000 && hi - lo > 4) /* a palace knows its own ground better than the few points on the border */ ? footing(cut) : footing(at), shared: cut.length > 0 });
    }
  }
  // all parts of one building stand on one level, or a stepped tower would come apart on a slope
  const group = new Map<string, number>(), whole = new Map<string, number>(), both = new Map<string, number>(), split = new Set<string>(); for (const l of per) for (const p of l) if (p.b.part) split.add(p.b.id); /* parts stand on the foot of the whole building, also on a slope */ for (const l of per) for (const p of l) if (p.b.part || p.b.flags & BFlag.Hidden || split.has(p.b.id)) { const m = p.shared ? both : p.b.part ? group : whole; m.set(p.b.id, Math.min(m.get(p.b.id) ?? Infinity, p.b.part && !p.shared ? p.lo : p.ref)); }
  for (const [id, y] of whole) group.set(id, y); // the outline knows the foot of all its parts
  for (const [id, y] of both) group.set(id, y); // on the border only the border counts: the next block does not know the parts on this side
  rects.forEach((c, i) => { cells.set(c.key, pack(per[i], c.cx, c.cz, group)); });
  return { cells, shrines, stats };
}
const GLASS = /glass|mirror/, TANK = /^(silo|storage_tank|digester|slurry_tank|stadium|grandstand)$/, HOTHOUSE = /^(greenhouse|glasshouse)$/;
/** Shapes that no row of windows fits: pyramids and halls of glass, greenhouses, tanks, stadiums, roofs that reach down to the ground. They stand as plain masses, of glass where the map says so. */
function unusual(b: B): boolean {
  const p = b.f.p, c = b.f.cls, wall = GLASS.test(String(p.facade_material ?? '')), H = b.top - b.min; if (HOTHOUSE.test(c)) { b.color = FACADE_MAT.glass; b.roofColor = ROOF_MAT.glass; return true; } if (TANK.test(c)) { if (!b.color) b.color = c === 'stadium' || c === 'grandstand' ? 0xd9dad6 : 0xe2e5e5; return true; }
  const whole = b.roofH > H * 0.7 && H > 3 && b.roof !== Roof.Gabled && b.roof !== Roof.Hipped && b.roof !== Roof.Mansard; if (wall && (whole || (H < 50 && (b.part || b.type === BType.Generic || b.type >= BType.Civic)))) { b.color = FACADE_MAT.glass; if (whole || !p.roof_material) b.roofColor = ROOF_MAT.glass; return true; }
  return whole && !b.part && b.type !== BType.House;
}
/** The level a building is measured from: its lowest corner, but a long palace whose far end reaches down to a river bank must not sink into the ground on all its other sides. */
export function footing(y: number[]): number { if (!y.length) return Infinity; y.sort((a, b) => a - b); const lo = y[0], mid = y[Math.floor(y.length * 0.65)]; return mid - lo > 4 ? mid : lo; }
interface Piece { b: B; rings: number[][]; edge: number[][]; lo: number; hi: number; ref: number /* level it is measured from */; shared: boolean /* taken from the border of the block */ }

const FAITH: [RegExp, BType][] = [[/mosque|camii?\b|mescid|masjid|mezquita|moschee|mosqu[ée]e|مسجد|جامع|มัสยิด/i, BType.Mosque], [/寺|神社|วัด|พระที่นั่ง|วิหาร|อุโบสถ|ศาลเจ้า|temple|tempel|tempio|templo|mandir|kovil|gurdwara|synagog|sinagog|pagod|shrine|chùa|đền/i, BType.Temple], [/church|kirche|kapelle|[ée]glise|chapelle|chiesa|iglesia|bas[ií]lic|igreja|capela|capilla|cappella|kerk\b|kilise|храм|церковь|собор|εκκλησ|άγι|αγί|cathedr|parroqu|santuari|โบสถ์|教会|教堂/i, BType.Church]];
/** width of a gallery, also when it runs around a courtyard */
const wingOf = (b: B) => { let p = 0; for (const r of b.rings) for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length; p += Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]); } return (p / 2 - Math.sqrt(Math.max(0, (p * p) / 4 - 4 * b.area))) / 2; };
/** hall, pavilion, gate, palace at the end of a name in Chinese characters */
const HALL = /[殿閣阁門门宮宫樓亭軒轩齋斋閤]$/, COURTLY = new Set(['CN', 'KR', 'JP', 'TW', 'VN']);
const worshipName = (n: string) => n !== '' && FAITH.some(([r]) => r.test(n));

function dropDuplicates(all: B[], n: number) {
  // sample points of each footprint against the footprints around it
  const G = 40, grid = new Map<number, number[]>(), key = (i: number, j: number) => (i + 5000) * 20011 + (j + 5000);
  for (let i = 0; i < n; i++) { const b = all[i]; for (let a = Math.floor(b.x0 / G); a <= Math.floor(b.x1 / G); a++) for (let c = Math.floor(b.z0 / G); c <= Math.floor(b.z1 / G); c++) { const k = key(a, c), l = grid.get(k); if (l) l.push(i); else grid.set(k, [i]); } }
  const share = (b: B, o: B) => { let hit = 0, tot = 0; const r = b.rings[0], s = Math.max(1, Math.floor(r.length / 2 / 12)); for (let i = 0; i < r.length; i += 2 * s) for (const t of [0.35, 0.8]) { const x = b.x + (r[i] - b.x) * t, z = b.z + (r[i + 1] - b.z) * t; tot++; if (pointIn(o.rings, x, z)) hit++; } return hit / tot; };
  for (let i = 0; i < n; i++) {
    const b = all[i]; if (b.dead) continue; const l = grid.get(key(Math.floor(b.x / G), Math.floor(b.z / G))); if (!l) continue;
    for (const j of l) {
      const o = all[j]; if (j === i || o.dead || o.x1 < b.x0 || o.x0 > b.x1 || o.z1 < b.z0 || o.z0 > b.z1) continue;
      if (b.ml && !o.ml) { if (share(b, o) > 0.22 || share(o, b) > 0.5) { b.dead = true; break; } continue; }
      if (!b.ml && o.ml) continue; if (b.area > o.area || (b.area === o.area && i < j)) continue;
      const s = share(b, o); if (s > 0.85) { const hb = num(b.f.p.height), ho = num(o.f.p.height); if (hb > (ho || 25) * 1.1) continue; if (/roof/.test(o.f.cls) || o.f.p.has_parts === true) continue; b.dead = true; break; } // a tower standing on its podium stays
      if (b.ml && s > 0.45) { b.dead = true; break; }
    }
  }
}

/** Tile coordinates are quantised to ~0.45 m. Each ring votes where its corners should be; a corner used by several rings gets one common position. */
function straighten(all: B[], ctx: BlockContext) {
  const { rect: R } = ctx, q = 4096 / (R.x1 - R.x0), qz = 4096 / (R.z1 - R.z0), nv0 = all.reduce((s, b) => s + (b.dead ? 0 : b.rings.reduce((t, r) => t + r.length / 2, 0)), 0), cap = 2 ** Math.ceil(Math.log2(nv0 * 2 + 16)), hk = new Int32Array(cap).fill(-1), hv = new Int32Array(cap), sum: number[] = [], per: Int32Array[] = [], want: (Float64Array | null)[] = [], own: number[] = [];
  let k = 0;
  for (let i = 0; i < all.length; i++) {
    const b = all[i]; if (b.dead) continue;
    for (const r of b.rings) {
      const m = r.length / 2, id = new Int32Array(m), w = rectify(r, b.ml ? 1.6 : 1), weight = Math.min(60, Math.sqrt(b.area) * 2) * (b.part ? 0.7 : 1);
      for (let v = 0; v < m; v++) { const key = (Math.round((r[v * 2] - R.x0) * q) + 2048) * 16384 + Math.round((r[v * 2 + 1] - R.z0) * qz) + 2048; let s = Math.imul(key, 0x9e3779b1) >>> 7 & (cap - 1), g: number; while (hk[s] !== -1 && hk[s] !== key) s = (s + 1) & (cap - 1); if (hk[s] === -1) { hk[s] = key; hv[s] = g = k++; sum.push(0, 0, 0); own.push(i); } else { g = hv[s]; if (own[g] !== i) own[g] = -1; } id[v] = g; sum[g * 3 + 2] += weight; if (w) { sum[g * 3] += (w[v * 2] - r[v * 2]) * weight; sum[g * 3 + 1] += (w[v * 2 + 1] - r[v * 2 + 1]) * weight; } }
      per.push(id); want.push(w);
    }
  }
  let c = 0; const seg: number[] = [], who: number[] = [];
  for (let i = 0; i < all.length; i++) { const b = all[i]; if (b.dead) continue; for (const r of b.rings) { const id = per[c++]; for (let v = 0; v < id.length; v++) { const g = id[v] * 3; r[v * 2] += sum[g] / sum[g + 2]; r[v * 2 + 1] += sum[g + 1] / sum[g + 2]; } for (let v = 0; v < r.length; v += 2) { const n = (v + 2) % r.length; seg.push(r[v], r[v + 1], r[n], r[n + 1]); who.push(i); } } }
  // T-junctions: a corner that ends on the neighbour's wall is put exactly on it, so no slits open between houses
  const grid = new EdgeGrid({ x0: R.x0 - 40, z0: R.z0 - 40, x1: R.x1 + 40, z1: R.z1 + 40 }, 7, Float64Array.from(seg), who.length); c = 0;
  for (let i = 0; i < all.length; i++) {
    const b = all[i]; if (b.dead) continue;
    for (const r of b.rings) {
      const id = per[c++];
      for (let v = 0; v < id.length; v++) {
        if (own[id[v]] !== i) continue; const x = r[v * 2], z = r[v * 2 + 1]; let best = 0.55, bx = 0, bz = 0;
        for (const e of grid.query(x - 0.6, z - 0.6, x + 0.6, z + 0.6)) { if (who[e] === i) continue; const o = all[who[e]]; if (b.part && !o.part) continue; const ax = seg[e * 4], az = seg[e * 4 + 1], dx = seg[e * 4 + 2] - ax, dz = seg[e * 4 + 3] - az, l2 = dx * dx + dz * dz; if (l2 < 1) continue; const t = ((x - ax) * dx + (z - az) * dz) / l2; if (t < 0.01 || t > 0.99) continue; const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - x, pz - z); if (d < best) { best = d; bx = px; bz = pz; } }
        if (best < 0.55) { r[v * 2] = bx; r[v * 2 + 1] = bz; }
      }
    }
    b.rings = b.rings.map((r, i) => { const t = tidy(r, b.part ? 0.07 : 0.14); return Math.abs(area2(t)) > (i ? 3 : 0.5) ? t : r; }).filter((r, i) => !i || Math.abs(area2(r)) > 3);
    if (area2(b.rings[0]) <= 0) b.dead = true;
  }
}

function partsOrOutline(all: B[], o: B, list: number[]) {
  // a concert hall whose many curved roofs are mapped without heights (Sydney): its outline is a trademark, so it stays a neutral mass: a podium with plain, low, flat halls
  const shells = list.filter((i) => !all[i].known && all[i].area > 60 && (all[i].roof === Roof.Round || all[i].roof === Roof.Dome));
  if (shells.length >= 4 && (o.type === BType.Civic || o.type === BType.Entertainment) && Number.isNaN(num(o.f.p.height)) && shells.reduce((s, i) => s + all[i].area, 0) > o.area * 0.15) {
    o.top = 4.7; o.floors = 1; o.known = true; o.roof = Roof.Flat; o.flags |= BFlag.Monument; if (!o.color) { o.color = 0xb9aa9a; o.flags |= BFlag.ColorKnown; }
    for (const i of list) { const b = all[i]; if (b.known) continue; if (!shells.includes(i)) { b.dead = true; continue; } b.min = 4.6; b.roof = Roof.Flat; b.roofH = 0; b.top = 10; b.floors = 1; b.color = b.roofColor = 0xcbc2b3; b.flags |= BFlag.ColorKnown; b.known = true; b.flags |= BFlag.Monument; }
    return;
  }
  const useful = (b: B) => b.known || b.min > 0 || b.roof !== Roof.Flat; let good = 0, sum = 0, top = 0;
  for (const i of list) { const b = all[i]; sum += b.area; if (b.known) { good += b.area; top = Math.max(top, b.top); } }
  // share of the outline covered by parts, on a point lattice
  const { x0, z0, x1, z1 } = o, st = Math.max(0.7, Math.sqrt(((x1 - x0) * (z1 - z0)) / 160)); let tot = 0, any = 0, low = 0;
  const tiled = list.every((i) => all[i].min <= 3) && sum > o.area * 0.93 && sum < o.area * 1.04; if (tiled) tot = any = low = 1; // cadastre style: parts are a clean partition
  else for (let z = z0 + st / 2; z < z1; z += st) for (let x = x0 + st / 2; x < x1; x += st) { if (!pointIn(o.rings, x, z)) continue; tot++; let a = 0; for (const i of list) { const b = all[i]; if (x < b.x0 || x > b.x1 || z < b.z0 || z > b.z1 || (a & 1 && b.min > 3) || !pointIn(b.rings, x, z)) continue; a |= b.min <= 3 ? 3 : 1; if (a === 3) break; } if (a & 1) any++; if (a & 2) low++; }
  const cover = tot ? any / tot : 0, ground = tot ? low / tot : 0, isRoof = o.type === BType.Roof || o.f.cls === 'train_station';
  if (good > sum * 0.5 && (ground > 0.55 || (cover > 0.6 && (isRoof || ground > 0.3 || o.area < 400)))) {
    o.flags |= BFlag.Hidden; const hs = list.filter((i) => all[i].known && all[i].min < 3).map((i) => all[i].top).sort((a, b) => a - b), mid = hs[Math.floor(hs.length * 0.4)] ?? top * 0.5;
    let rich = 0; for (const i of list) { const b = all[i]; if (b.roof !== Roof.Flat || b.min > 3 || b.f.p.facade_color) rich++; if (!b.known) { if (!useful(b) && b.area < 30) { b.dead = true; continue; } b.top = b.min + (b.min > 3 ? 3 : o.type >= BType.Religious && o.type <= BType.Temple ? Math.min(mid, clamp(3.5 + b.box.W * 0.55, 4.5, 24)) /* a sacristy or a chapel leans on the nave, it does not rise with it */ : mid) + (b.roof === Roof.Dome ? b.box.W * 0.4 : 0); } }
    if (o.flags & BFlag.Monument || rich >= 10) for (const i of list) all[i].flags |= BFlag.Monument | (o.flags & BFlag.Historic);
    o.flags &= ~BFlag.Monument; // Hidden + Monument means "a solid model stands here"; an outline made of parts is just a name for picking
    if (Number.isNaN(o.top)) { o.top = top; o.known = true; }
    return;
  }
  // the outline stays: keep only parts that stick out of it, or its shaped roofs
  let rest = 0; const lows = list.filter((i) => all[i].known && all[i].min > 2.5).map((i) => all[i].min), alone = list.some((i) => all[i].known && all[i].area > o.area * 0.08);
  if (o.known && alone && top >= o.top * 0.9 && !(num(o.f.p.num_floors) >= 1 && !(num(o.f.p.height) > num(o.f.p.num_floors) * 7.5))) o.top = lows.length ? Math.max(o.min + 2.5, Math.min(...lows)) : o.min + (o.top - o.min) * 0.62; // the tagged height was that of the tower or dome
  for (const i of list) { const b = all[i]; if (!useful(b)) b.dead = true; else rest++; if (o.flags & BFlag.Monument) b.flags |= BFlag.Monument; }
  if (rest) o.flags |= 256; // resolved in estimate(): parts are compared with the final outline height
}

/**
 * What both blocks know around a house on their border: their tiles reach 1/64 of a side beyond it. All that is guessed from the
 * neighbourhood looks at this strip only, or the one half of the house gets two storeys and the other one six.
 */
function common(b: B, R: Rect): Rect & { x: number; z: number } {
  const m = (R.x1 - R.x0) / 64 - 0.3, x0 = b.x1 > R.x1 ? R.x1 - m : R.x0 - m, x1 = b.x0 < R.x0 ? R.x0 + m : R.x1 + m, z0 = b.z1 > R.z1 ? R.z1 - m : R.z0 - m, z1 = b.z0 < R.z0 ? R.z0 + m : R.z1 + m;
  return { x0, x1, z0, z1, x: (Math.max(b.x0, x0) + Math.min(b.x1, x1)) / 2, z: (Math.max(b.z0, z0) + Math.min(b.z1, z1)) / 2 }; // a big one is cut off where the tile ends: its middle is that of the common piece
}
/** share of built ground and shops per 0.8 ha around a house on the border, from the common strip */
function borderDensity(all: B[], nOut: number, places: Feat[], R: Rect): (b: B) => [number, number] {
  const m = (R.x1 - R.x0) / 64, inner = (x0: number, x1: number, z0: number, z1: number) => x0 > R.x0 + m && x1 < R.x1 - m && z0 > R.z0 + m && z1 < R.z1 - m, rim: B[] = [], shop: number[] = [], done = new Map<B, [number, number]>();
  for (let i = 0; i < nOut; i++) { const b = all[i]; if (!b.dead && !inner(b.x0, b.x1, b.z0, b.z1)) rim.push(b); } for (const p of places) { const [x, z] = p.parts[0]; if (!inner(x, x, z, z) && isRetail(String(p.p.basic_category ?? ''))) shop.push(x, z); }
  return (b) => {
    let d = done.get(b); if (d) return d; const q = common(b, R), x0 = Math.max(q.x0, q.x - 56), x1 = Math.min(q.x1, q.x + 56), z0 = Math.max(q.z0, q.z - 56), z1 = Math.min(q.z1, q.z + 56), near = rim.filter((o) => o.x0 < x1 && o.x1 > x0 && o.z0 < z1 && o.z1 > z0); let n = 0, hit = 0, s = 0;
    for (let z = z0 + 3; z < z1; z += 6) for (let x = x0 + 3; x < x1; x += 6) { n++; if (near.some((o) => x > o.x0 && x < o.x1 && z > o.z0 && z < o.z1 && pointIn(o.rings, x, z))) hit++; }
    for (let i = 0; i < shop.length; i += 2) if (shop[i] > x0 && shop[i] < x1 && shop[i + 1] > z0 && shop[i + 1] < z1) s++;
    done.set(b, (d = [hit / Math.max(1, n), (s * 112 * 112) / Math.max(1, (x1 - x0) * (z1 - z0)) / 1.2])); return d;
  };
}
/** Roofs over the platforms of a raised railway: the map has no height for them, and one that is guessed from the ground ends below the tracks. Metres above the foot of the roof, 0 = no raised track along it. */
export function overTracks(ring: ArrayLike<number>, tracks: { level: number; pts: ArrayLike<number> }[], y: (x: number, z: number) => number): number {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, deck = -Infinity; const foot: number[] = [], BY = 7 /* m from the edge of the roof to the middle of the track */; for (let i = 0; i < ring.length; i += 2) { x0 = Math.min(x0, ring[i]); x1 = Math.max(x1, ring[i]); z0 = Math.min(z0, ring[i + 1]); z1 = Math.max(z1, ring[i + 1]); foot.push(y(ring[i], ring[i + 1])); }
  const near = (x: number, z: number) => { for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) { const dx = ring[i] - ring[j], dz = ring[i + 1] - ring[j + 1], t = clamp(((x - ring[j]) * dx + (z - ring[j + 1]) * dz) / (dx * dx + dz * dz || 1), 0, 1); if (Math.hypot(ring[j] + dx * t - x, ring[j + 1] + dz * t - z) < BY) return true; } return false; };
  for (const e of tracks) if (e.level > 0) for (let i = 2; i < e.pts.length; i += 2) { const dx = e.pts[i] - e.pts[i - 2], dz = e.pts[i + 1] - e.pts[i - 1], n = Math.ceil(Math.hypot(dx, dz) / 12) || 1; for (let k = 0; k < n; k++) { const x = e.pts[i - 2] + (dx * k) / n, z = e.pts[i - 1] + (dz * k) / n; if (x < x0 - BY || x > x1 + BY || z < z0 - BY || z > z1 + BY) continue; const h = y(x, z) + storey('rail', e.level); if (h > deck && near(x, z)) deck = h; } }
  return Number.isFinite(deck) ? deck + 5.2 /* a train and its wires pass below */ - footing(foot) : 0;
}
function estimate(all: B[], nOut: number, ctx: BlockContext, style: StyleProfile, around: (b: B) => [number, number]) {
  const FH = style.floorHeight, C = 60, grid = new Map<number, number[]>(), key = (i: number, j: number) => (i + 5000) * 20011 + (j + 5000), R = ctx.rect;
  const X: number[] = [], Z: number[] = [], F: number[] = [], A: number[] = [], K: number[] = [], own: B[] = [];
  const kind = (b: B) => (b.type === BType.House ? 1 : b.type === BType.Small || b.type === BType.Roof ? 2 : b.type === BType.Industrial ? 3 : b.type >= BType.Religious && b.type <= BType.Temple ? 4 : 0);
  for (let i = 0; i < nOut; i++) { const b = all[i]; if (b.dead || !b.known || b.area < 20) continue; const k = kind(b); if (k > 2) continue; const n = X.length; X.push(b.x); Z.push(b.z); F.push(clamp(b.floors || (b.top - (b.roofH > 0 ? b.roofH : 0) - 0.6) / FH, 1, 60)); A.push(Math.log(b.area)); K.push(k); own.push(b); const q = key(Math.floor(b.x / C), Math.floor(b.z / C)), l = grid.get(q); if (l) l.push(n); else grid.set(q, [n]); }
  const raised = ctx.edges.filter((e) => e.kind === 'rail' && e.level > 0 && !e.tunnel), ancient: B[] = []; for (let i = 0; i < nOut; i++) { const b = all[i]; if (b.area > 1500 && (b.type === BType.Mosque || b.type === BType.Church || b.type === BType.Temple || b.type === BType.Castle) && (languages(b.f) >= 20 || (ctx.area.country === 'JP' && b.type === BType.Temple))) ancient.push(b); }
  for (let i = 0; i < all.length; i++) {
    const b = all[i]; if (b.dead) continue;
    if (!b.part && Number.isNaN(b.top)) {
      const [cov, sh] = around(b), t = b.type, r1 = hash2(b.seed, 11), r2 = hash2(b.seed, 23), f = style.floors, minW = b.box.W; let fl: number;
      if (t === BType.Roof) { b.top = Math.max(b.area > 900 ? 9 : b.area > 160 ? 6 : 4 + r1 * 0.6, b.area > 60 ? overTracks(b.rings[0], raised, ctx.y) : 0); b.floors = 1; continue; }
      const urban = smoothstep(0.16, 0.4, cov), centre = smoothstep(1.5, 14, sh) * smoothstep(0.2, 0.42, cov); let prior = lerp(lerp(f.house, f.street, urban), f.centre, centre);
      if (t === BType.House) prior = Math.min(prior, f.house + 0.8); else if (t === BType.Residential) prior = Math.max(prior, f.street - 0.5); else if (t === BType.Hotel || t === BType.Office) prior = Math.max(prior, f.street) + 0.5; else if (t === BType.Medical || t === BType.Education || t === BType.Civic) prior = clamp(prior, 2, 4);
      if (t === BType.Generic && b.area > 1800) prior = Math.min(prior, lerp(1.6, 4, urban)); if (b.area < 45) prior = Math.min(prior, 2.2);
      let W = 0, s = 0; const q = b.border ? common(b, R) : null, mx = q ? q.x : b.x, mz = q ? q.z : b.z, gi = Math.floor(mx / C), gj = Math.floor(mz / C), la = Math.log(b.area), kb = kind(b);
      if (kb < 3) for (let a = gi - 2; a <= gi + 2; a++) for (let d = gj - 2; d <= gj + 2; d++) for (const n of grid.get(key(a, d)) ?? []) { const o = own[n]; if ((q && (o.x0 < q.x0 || o.x1 > q.x1 || o.z0 < q.z0 || o.z1 > q.z1)) || (K[n] !== kb && (K[n] === 2 || kb === 2))) continue; const e2 = (X[n] - mx) ** 2 + (Z[n] - mz) ** 2; if (e2 > 19600) continue; const w = Math.exp(-0.9 * Math.abs(A[n] - la)) / (1 + e2 / 1200); W += w; s += w * Math.log(Math.min(F[n], prior * 2.6)); }
      fl = W > 0 ? Math.exp(lerp(Math.log(prior), s / W, W / (W + 0.55))) : prior;
      if (b.kura) { b.top = /櫓$/.test(b.f.name ?? '') ? 5.2 : clamp(2.7 + Math.min(minW, wingOf(b)) * 0.12, 3, 4.6); b.floors = 1; continue; }
      if (t === BType.Small) { b.top = b.area > 120 ? 4 + r1 : 2.5 + r1 * 0.8; b.floors = 1; continue; }
      if (t === BType.Industrial) { b.top = clamp(4.5 + Math.sqrt(b.area) * 0.07, 5, 13) + r1; b.floors = Math.max(1, Math.round(b.top / 5)); continue; }
      if (b.walk) { b.top = 4.2 + Math.min(wingOf(b), 12) * 0.3; b.floors = 1; continue; }
      if (t === BType.Mosque || t === BType.Church || t === BType.Temple || t === BType.Religious) { b.top = clamp(3.5 + (t === BType.Temple ? Math.min(minW, wingOf(b)) : minW) * 0.55, 4.5, t === BType.Temple ? 15 : 24) + r1; b.floors = Math.max(1, Math.round(b.top / (t === BType.Temple ? 8 : 5))); continue; }
      if (t === BType.Castle) { b.top = 9 + r1 * 4; b.floors = 2; continue; }
      if (t === BType.Transport || t === BType.Entertainment) { b.top = clamp(6 + Math.sqrt(b.area) * 0.1, 6, 20); b.floors = Math.max(1, Math.round(b.top / 5)); continue; }
      fl = clamp(Math.floor(fl + 0.12 + r1 * 0.76), 1, 60); fl = Math.min(fl, Math.max(1, Math.floor((minW * 3.4) / FH))); if (minW < 4) fl = Math.min(fl, 3);
      if ((fl > 2 || ctx.area.country === 'JP') && b.area < 900 && ancient.some((q) => { const dx = b.x - q.box.x, dz = b.z - q.box.z, u = Math.abs(dx * Math.sin(q.box.h) - dz * Math.cos(q.box.h)), v = Math.abs(dx * Math.cos(q.box.h) + dz * Math.sin(q.box.h)); return u < q.box.L / 2 + 55 && v < q.box.W / 2 + 55; })) { if (ctx.area.country === 'JP') { b.kura = true; b.type = BType.Small; b.flags = (b.flags & ~BFlag.HasShops) | BFlag.Historic | BFlag.Monument | BFlag.ColorKnown; b.color ||= 0xf1eee6; b.roofColor ||= 0x5e656b; b.floors = 1; b.top = clamp(2.7 + minW * 0.12, 3, 4.6); continue; } fl = Math.min(fl, 3); b.flags |= BFlag.Historic; } // what stands at the foot of a great old monument and carries no height is no new block of flats
      b.floors = fl; b.top = fl * FH + 0.5 + r2 * 0.5 + (centre > 0.4 && fl > 2 ? 0.7 : 0);
    }
    if (!b.floors) b.floors = clamp(Math.round((b.top - b.min - (b.roofH > 0 ? b.roofH : 0) - 0.4) / FH), 1, 255);
  }
  for (let i = nOut; i < all.length; i++) {
    const b = all[i]; if (b.dead || b.parent < 0) continue; const o = all[b.parent]; if (!(o.flags & 256) || o.flags & BFlag.Hidden) continue; const wall = o.top;
    if (!b.known) { b.min = Math.max(b.min, wall - 0.05); b.top = b.min + (b.roof === Roof.Flat ? 2.6 : b.roofH > 0 ? b.roofH : clamp(b.box.W * (b.roof === Roof.Dome ? 0.5 : 0.28), 1, 9)); if (Number.isNaN(b.roofH) && b.roof !== Roof.Flat) b.roofH = b.top - b.min - 0.02; }
    else if (b.top <= wall + 0.3) b.dead = true; else if (b.min < wall - 0.1) b.min = wall - 0.1;
    b.floors = clamp(Math.round((b.top - b.min) / FH), 1, 255);
  }
  for (let i = 0; i < nOut; i++) all[i].flags &= ~256;
}

const GABLE_FRONT = new Set(['NL', 'BE', 'DE', 'DK', 'PL', 'LU', 'EE', 'LV', 'LT', 'CZ', 'SE', 'NO']); // medieval rows show their gable to the street
function chooseRoof(b: B, ctx: BlockContext, style: StyleProfile, cov: number) {
  const p = b.f.p, tag = p.roof_shape !== undefined, { L, W, fill, h } = b.box, n = b.rings[0].length / 2, r = hash2(b.seed, 5), wall = b.top - b.min; let across = p.roof_orientation === 'across'; const dir = num(p.roof_direction);
  if (!tag && !b.part && !b.ruin) {
    let q = style.pitched; if (b.type === BType.House) q = q > 0.15 ? Math.min(1, q * 1.3) : q; if (b.type === BType.Roof || b.type === BType.Tower) q = 0; if (b.type === BType.Industrial) q = Math.max(q * 0.5, 0.25);
    if (b.type === BType.Church) q = 1; if (b.type === BType.Temple && b.area > 40) q = 1; if (b.type === BType.Office || b.type === BType.Transport || b.type === BType.Medical) q *= 0.35; if (b.floors > 6) q *= 0.25; if (b.area > 900) q *= 0.4; if (b.area < 22) q *= 0.5; if (b.kura) q = 1;
    const simple = fill > 0.8 && n <= 9 && b.rings.length === 1 && W > 2.6 && W < 24 && b.area < 1600;
    // blocks with wings and courtyards are roofed like their neighbours: old towns are red or slate grey from above, not concrete
    let per = 0; const court = b.type === BType.Temple || b.kura === true; if (!simple && ((style.pitched > 0.55 && cov > 0.25) || court) && b.floors <= 6 && b.area > 40 && b.area < 5000 && b.rings.length < 8) for (const s of b.rings) for (let i = 0, j = s.length - 2; i < s.length; j = i, i += 2) per += Math.hypot(s[i] - s[j], s[i + 1] - s[j + 1]);
    const wing = per ? (4 * b.area) / per : 0, winged = wing > 3 && wing < 34 && b.rings.reduce((s, q) => s + q.length, 0) < 160 && !(b.type === BType.Office || b.type === BType.Roof || b.type === BType.Tower || b.type === BType.Medical || b.type === BType.Industrial || b.type === BType.Transport) && (court || r < style.pitched);
    if (ctx.area.country === 'FR' && cov > 0.33 && b.floors >= 4 && b.floors <= 8 && b.area > 90 && fill > 0.72 && n <= 12 && b.rings.length === 1 && W > 7 && r < 0.8) b.roof = Roof.Mansard;
    else if (simple && r < q) b.roof = b.type === BType.Church || b.type === BType.Industrial || L / W > 1.9 ? Roof.Gabled : L / W < 1.12 && hash2(b.seed, 6) < 0.35 ? Roof.Pyramidal : hash2(b.seed, 7) < 0.5 ? Roof.Hipped : Roof.Gabled;
    else if (winged) { b.roof = Roof.Hipped; b.roofH = clamp(wing * 0.24, 1.1, 4.6); if (!b.known || Number.isNaN(num(p.height))) b.top += b.roofH; else b.roofH = Math.min(b.roofH, wall * 0.4); }
  }
  if (b.roof === Roof.Mansard && (W < 5 || wall < 5)) b.roof = Roof.Hipped;
  b.axis = across ? h + Math.PI / 2 : h;
  if (!Number.isNaN(dir)) { const d = (dir * Math.PI) / 180; b.axis = d + Math.PI / 2; } // the tag is the way the roof looks down, the ridge is square to it; a lean-to rises towards axis + 90 degrees
  else if (b.roof === Roof.Skillion) b.axis = b.high !== undefined ? b.high - Math.PI / 2 : b.seed & 1 ? b.axis + Math.PI : b.axis;
  b.axis = b.roof === Roof.Skillion ? ((b.axis % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) : ((b.axis % Math.PI) + Math.PI) % Math.PI;
  if (b.roof === Roof.Flat) { b.roofH = 0; return; }
  if (!(b.roofH > 0)) {
    const w = across ? L : W, slope = 0.5 + hash2(b.seed, 8) * 0.3;
    switch (b.roof) {
      case Roof.Gabled: case Roof.Hipped: b.roofH = clamp((w / 2) * slope, 0.8, b.part ? 9 : 6.5); break;
      case Roof.Pyramidal: case Roof.Cone: b.roofH = W < 13 && b.top > W * 2.2 ? W * 1.15 : clamp((W / 2) * 0.7, 0.8, 9); break;
      case Roof.Dome: b.roofH = W / 2; break; case Roof.Onion: b.roofH = W * 1.05; break; case Roof.Round: b.roofH = Math.min(W * 0.35, 9); break;
      case Roof.Skillion: b.roofH = clamp((dir >= 0 ? Math.min(L, W * 1.2) : W) * 0.22, 0.4, 5); break; case Roof.Mansard: b.roofH = clamp(W * 0.34, 3, 5.2); break;
    }
    // where only storeys were known (or guessed) the roof comes on top, a tagged height already contains it
    if (Number.isNaN(num(p.height)) && !(b.part && b.top - b.min < 6)) b.top += b.roof === Roof.Mansard ? b.roofH - style.floorHeight : b.roofH;
    else b.roofH = Math.min(b.roofH, wall * (b.part && b.min > 3 ? 1 : 0.48));
  }
  b.roofH = Math.min(b.roofH, b.top - b.min);
}

/** Houses in a row: no hips over the party walls, and south of the gable-front countries the ridge follows the street. */
function rowRoof(b: B, country: string) {
  if (b.f.p.roof_shape !== undefined || (b.roof !== Roof.Gabled && b.roof !== Roof.Hipped && b.roof !== Roof.Pyramidal)) return;
  const ux = Math.sin(b.axis), uz = -Math.cos(b.axis), r = b.rings[0]; let along = 0, across = 0; for (let i = 0; i < r.length; i += 2) if (b.edge[0][i / 2] & Edge.Party) { const j = (i + 2) % r.length, dx = r[j] - r[i], dz = r[j + 1] - r[i + 1], l = Math.hypot(dx, dz); if (Math.abs(dx * ux + dz * uz) > 0.8 * l) along += l; else across += l; }
  const { L, W } = b.box; if (along + across < W) return; b.roof = Roof.Gabled; if (along < L * 1.25 || GABLE_FRONT.has(country) || L > 17) return;
  const old = b.roofH; b.axis = (b.axis + Math.PI / 2) % Math.PI; b.roofH = clamp((L / 2) * 0.52, 1, 4.8); if (b.known && !Number.isNaN(num(b.f.p.height))) b.roofH = Math.min(b.roofH, (b.top - b.min) * 0.45); else b.top += b.roofH - old;
}
/** 1 m masks around the facades */
interface Masks { street: BlockRaster; solid: BlockRaster }
function streetMask(ctx: BlockContext, live: B[]): Masks {
  const street = new BlockRaster(ctx.rect, 1, 36, 0, 'street'), solid = new BlockRaster(ctx.rect, 1, 36, 0, 'solid');
  for (const f of ctx.landUse) if (f.type === 3 && f.sub === 'pedestrian') street.polygon(f.parts, PLAZA, true);
  for (const e of ctx.edges) { if (e.kind !== 'road' || e.tunnel || e.level < 0) continue; const k = RANK[e.cls] ?? 0; if (!k || e.sub === 'driveway' || e.sub === 'parking_aisle') continue; street.line(e.pts, Math.max(0.8, e.hw), k, true); }
  for (const b of live) if (b.type !== BType.Roof && b.min < 3) solid.polygon(b.rings, 1);
  return { street, solid };
}

function facades(live: B[], ctx: BlockContext, masks: Masks, retail: PointGrid) {
  let n = 0; for (const b of live) for (const r of b.rings) n += r.length / 2;
  const seg = new Float64Array(n * 4), who = new Uint32Array(n); n = 0;
  live.forEach((b, i) => { for (const r of b.rings) for (let v = 0; v < r.length; v += 2) { const w = (v + 2) % r.length; seg[n * 4] = r[v]; seg[n * 4 + 1] = r[v + 1]; seg[n * 4 + 2] = r[w]; seg[n * 4 + 3] = r[w + 1]; who[n++] = i; } });
  const R = ctx.rect, grid = new EdgeGrid({ x0: R.x0 - 40, z0: R.z0 - 40, x1: R.x1 + 40, z1: R.z1 + 40 }, 7, seg, n), cut: number[] = [];
  const { street, solid } = masks, NEAR = 0.42, country = ctx.area.country;
  for (let bi = 0; bi < live.length; bi++) {
    const b = live[bi]; if (b.ghost) { b.edge = b.rings.map((r) => new Array<number>(r.length / 2).fill(0)); continue; }
    const wallTop = b.top - b.roofH; let best = 0, bestRing = 0, bestEdge = -1, hasShop = false;
    for (let ri = 0; ri < b.rings.length; ri++) {
      const r = b.rings[ri], out: number[] = [], fl: number[] = [], back: number[] = [];
      for (let v = 0; v < r.length; v += 2) {
        const w = (v + 2) % r.length, ax = r[v], az = r[v + 1], dx = r[w] - ax, dz = r[w + 1] - az, l = Math.hypot(dx, dz); if (l < 1e-6) continue; const ux = dx / l, uz = dz / l, nx = uz, nz = -ux; cut.length = 0; let twin = 0;
        for (const e of grid.query(Math.min(ax, r[w]) - NEAR, Math.min(az, r[w + 1]) - NEAR, Math.max(ax, r[w]) + NEAR, Math.max(az, r[w + 1]) + NEAR)) {
          if (who[e] === bi) continue; const o = live[who[e]], q = e * 4; let t0 = (seg[q] - ax) * ux + (seg[q + 1] - az) * uz, t1 = (seg[q + 2] - ax) * ux + (seg[q + 3] - az) * uz; if (Math.max(t0, t1) < 0.05 || Math.min(t0, t1) > l - 0.05) continue;
          let d0 = (seg[q] - ax) * nx + (seg[q + 1] - az) * nz, d1 = (seg[q + 2] - ax) * nx + (seg[q + 3] - az) * nz; const same = t0 < t1 /* a neighbour's wall runs the other way; the same way means the two volumes overlap and share a front */; if (!same) { let t = t0; t0 = t1; t1 = t; t = d0; d0 = d1; d1 = t; } const s = t1 - t0; if (s < 0.3) continue;
          const at = (t: number) => d0 + ((d1 - d0) * (t - t0)) / s; let a = Math.max(0, t0), c = Math.min(l, t1); const k = (d1 - d0) / s; if (Math.abs(k) > 0.35) continue;
          if (Math.abs(k) > 1e-6) { const p = t0 + (-NEAR - d0) / k, g = t0 + (NEAR - d0) / k; a = Math.max(a, Math.min(p, g)); c = Math.min(c, Math.max(p, g)); } else if (Math.abs(at(a)) > NEAR) continue; if (c - a < 0.35) continue;
          // a much lower neighbour does not blind the wall; stacked parts do not touch at all
          const oTop = o.top - o.roofH * 0.5, mine = wallTop - b.min, both = Math.min(oTop, wallTop) - Math.max(o.min, b.min); if (both < mine * (b.part && o.part && b.id === o.id ? 0.75 : 0.45)) continue;
          if (same) { const oWall = o.top - o.roofH; if (wallTop > oWall + 0.05 || (wallTop > oWall - 0.05 && (b.area > o.area || (b.area === o.area && bi < who[e])))) continue; twin = Math.max(twin, c - a); } // one of them keeps the facade, the other steps back behind it
          cut.push(a, c);
        }
        // merge the touching stretches, then split the wall where it changes from blind to open
        const iv: number[] = []; if (cut.length) { const p: [number, number][] = []; for (let i = 0; i < cut.length; i += 2) p.push([cut[i], cut[i + 1]]); p.sort((q, g) => q[0] - g[0]); for (const [a, c] of p) { const m = iv.length; if (m && a <= iv[m - 1] + 0.9) iv[m - 1] = Math.max(iv[m - 1], c); else iv.push(a, c); } }
        if (iv.length && iv[0] < 1.1) iv[0] = 0; if (iv.length && iv[iv.length - 1] > l - 1.1) iv[iv.length - 1] = l;
        let pos = 0; const emit = (a: number, c: number, party: boolean) => { if (c - a < 0.02) return; out.push(ax + ux * a, az + uz * a); fl.push(party ? Edge.Party : open(ax + ux * a, az + uz * a, ux, uz, nx, nz, c - a, out.length / 2 - 1, ri)); };
        for (let i = 0; i < iv.length; i += 2) { if (iv[i + 1] - iv[i] < 1.1 && l > 2) continue; emit(pos, iv[i], false); emit(iv[i], iv[i + 1], true); pos = iv[i + 1]; } emit(pos, l, false); if (twin > l * 0.6) back.push(out.length / 2 - 1);
      }
      for (const k of back) { const j = (k + 1) % fl.length, dx = out[j * 2] - out[k * 2], dz = out[j * 2 + 1] - out[k * 2 + 1], l = Math.hypot(dx, dz) || 1; for (const q of [k, j]) { out[q * 2] -= (dz / l) * 0.07; out[q * 2 + 1] += (dx / l) * 0.07; } }
      b.rings[ri] = out; b.edge[ri] = fl;
    }
    if (!b.part && b.roof !== Roof.Flat) rowRoof(b, country);
    if (bestEdge >= 0) b.edge[bestRing][bestEdge] |= Edge.Main; if (hasShop) b.flags |= BFlag.HasShops;

    /** role of a free stretch of wall */
    function open(x: number, z: number, ux: number, uz: number, nx: number, nz: number, l: number, index: number, ring: number): number {
      let rank = 0, dist = 14, free = 0; const m = l < 7 ? 1 : 3;
      for (let k = 0; k < m; k++) {
        const t = m === 1 ? l / 2 : l * (0.2 + 0.3 * k), px = x + ux * t, pz = z + uz * t;
        for (let d = 1.2; d <= 14; d += 0.9) { const i = street.index(px + nx * d, pz + nz * d); if (i < 0) break; if (solid.data[i]) break; free += 0.9 / m; const s = street.data[i]; if (s) { if (s > rank || (s === rank && d < dist)) { rank = s; dist = d; } break; } }
      }
      let f = 0; if (rank) f |= Edge.Street;
      const score = Math.pow(l, 0.7) * (rank ? (1 + Math.min(rank, 8)) * (1.3 - dist / 20) * (ring ? 0.2 : 1) : ring ? 0.02 : 0.05 + free * 0.02); if (l > 1.2 && score > best) { best = score; bestRing = ring; bestEdge = index; }
      if (rank >= 2 && !ring && l > 2.4 && b.min < 0.5 && b.top > 2.8 && !(b.part && b.flags & BFlag.Monument)) {
        const t = b.type; if (t === BType.Mosque || t === BType.Church || t === BType.Temple || t === BType.Religious || t === BType.Castle || t === BType.Small || t === BType.Roof || t === BType.Education || t === BType.Medical || t === BType.Military || t === BType.Industrial || t === BType.Civic || t === BType.Tower || t === BType.Transport) return f;
        const c = retail.count(x + ux * l * 0.5 + nx * 4, z + uz * l * 0.5 + nz * 4, 20), q = hash2(b.seed, 31 + (rank >= 5 ? 0 : 1));
        const p = t === BType.Retail || t === BType.Commercial ? (c > 0 || rank >= 5 ? 1 : 0.6) : t === BType.House ? (c >= 3 && b.floors > 1 ? 0.3 : 0) : t === BType.Hotel || t === BType.Office ? (c > 2 ? 0.6 : 0.15) : rank >= PLAZA - 1 ? clamp(c / 2.5, 0, 1) : clamp((c - 0.6) / 5, 0, 0.95) * (rank === 2 ? 0.6 : 1);
        if (q < p) { f |= Edge.Shop; hasShop = true; }
      }
      return f;
    }
  }
}

/** Cuts a building at the block border. Edge flags survive; the cut itself is a blind wall. */
function clipWithEdges(b: B, R: Rect): { rings: number[][]; edge: number[][] }[] {
  const E = 0.004, src: number[] = [], fl: number[] = []; b.rings.forEach((r, k) => { for (let v = 0; v < r.length; v += 2) { const w = (v + 2) % r.length; src.push(r[v], r[v + 1], r[w], r[w + 1]); fl.push(b.edge[k]?.[v / 2] ?? 0); } });
  return clipRings(b.rings, R).map((rings) => ({
    rings, edge: rings.map((r) => {
      const o: number[] = [];
      for (let v = 0; v < r.length; v += 2) {
        const w = (v + 2) % r.length, x = (r[v] + r[w]) / 2, z = (r[v + 1] + r[w + 1]) / 2; if ((Math.abs(r[v] - r[w]) < E && (Math.abs(x - R.x0) < E || Math.abs(x - R.x1) < E)) || (Math.abs(r[v + 1] - r[w + 1]) < E && (Math.abs(z - R.z0) < E || Math.abs(z - R.z1) < E))) { o.push(Edge.Party); continue; }
        let best = 0.05, f = 0; for (let i = 0; i < fl.length; i++) { const ax = src[i * 4], az = src[i * 4 + 1], dx = src[i * 4 + 2] - ax, dz = src[i * 4 + 3] - az, l = Math.hypot(dx, dz) || 1, t = ((x - ax) * dx + (z - az) * dz) / l; if (t < -0.01 || t > l + 0.01) continue; const d = Math.abs((x - ax) * dz - (z - az) * dx) / l; if (d < best) { best = d; f = fl[i]; } } o.push(f);
      }
      return o;
    }),
  }));
}

function pack(list: Piece[], cx: number, cz: number, group: Map<string, number>): Out {
  const n = list.length; let nr = 0, nv = 0; for (const p of list) { nr += p.rings.length; for (const r of p.rings) nv += r.length / 2; }
  const o: Out = {
    n, ring: new Uint32Array(n + 1), ringV: new Uint32Array(nr + 1), v: new Float32Array(nv * 2), edge: new Uint8Array(nv), groundMin: new Float32Array(n), groundMax: new Float32Array(n), height: new Float32Array(n), minHeight: new Float32Array(n), roofHeight: new Float32Array(n),
    type: new Uint8Array(n), roof: new Uint8Array(n), flags: new Uint8Array(n), floors: new Uint8Array(n), axis: new Float32Array(n), color: new Uint8Array(n * 3), roofColor: new Uint8Array(n * 3), seed: new Uint16Array(n), id: new Array<string>(n),
  };
  let r = 0, v = 0;
  list.forEach((p, i) => {
    const b = p.b, g = group.get(b.id); o.ring[i] = r; for (let k = 0; k < p.rings.length; k++) { o.ringV[r++] = v; const q = p.rings[k]; for (let j = 0; j < q.length; j += 2) { o.v[v * 2] = q[j] - cx; o.v[v * 2 + 1] = q[j + 1] - cz; o.edge[v++] = p.edge[k]?.[j / 2] ?? 0; } }
    const lo = g !== undefined && b.part ? Math.min(g, p.lo) : p.lo, ref = g !== undefined && b.part ? g : p.ref, lift = ref - lo; // keep roofs level across the border and across parts
    o.groundMin[i] = lo; o.groundMax[i] = Math.max(p.hi, lo); o.height[i] = Math.max(b.top + lift, p.hi - lo + 2 * (b.part ? 0 : 1)); o.minHeight[i] = b.min > 0 ? b.min + lift : b.type === BType.Roof && !b.part ? Math.max(0, b.top - Math.max(0.45, b.roofH)) : 0; o.roofHeight[i] = Math.min(b.roofH, o.height[i] - o.minHeight[i]);
    o.type[i] = b.type; o.roof[i] = b.roof; o.flags[i] = (b.flags & 255) | (b.known ? BFlag.HeightKnown : 0); o.floors[i] = clamp(b.floors, 1, 255); o.axis[i] = b.axis; o.seed[i] = b.seed & 0xffff; o.id[i] = b.id;
    for (let k = 0; k < 3; k++) { o.color[i * 3 + k] = (b.color >> (16 - 8 * k)) & 255; o.roofColor[i * 3 + k] = (b.roofColor >> (16 - 8 * k)) & 255; }
  });
  o.ring[n] = r; o.ringV[r] = v; return o;
}

// --- worship -----------------------------------------------------------------------------
const ORTHODOX = new Set('GR CY RU BY UA RS BG RO MD MK ME GE AM ET'.split(' ')), CAMPANILE = new Set('IT GR CY HR MT SM VA ME AL'.split(' ')), TWIN = new Set('FR DE ES PT BR MX AR CO PE CL EC BO AT CH BE PL CZ HU SK SI PH LT GT CU UY VE'.split(' ')), EASTWARD = new Set('GB IE FR DE AT CH NL BE DK SE NO FI PL CZ SK HU RO GR CY RU UA BY RS BG GE AM EE LV LT PT'.split(' ')), HINDU = new Set(['IN', 'NP', 'MU', 'BD']), FAREAST = new Set(['JP', 'CN', 'KR', 'TW', 'VN', 'HK', 'MO', 'MN', 'SG', 'MY']);
const COURT = new Set('EG MA TN DZ LY SY IQ IR SA YE OM AE QA KW BH JO PS IL LB SD UZ PK IN'.split(' ')); // hypostyle and courtyard mosques: wide, not tall
const ORTHO_NAME = /orthodox|ortodoks|ορθόδ|άγι|αγί|ι\.ν\.|храм|церковь|собор|црква|църква|biserica/i, CATHEDRAL = /cathedral|cath[ée]drale|catedral|cattedrale|duomo|kathedrale?|\bdom\b|m[üu]nster|basili|bas[ií]lica|sé\b|minster|katedrali?|notre-dame/i, PAGODA = /pagoda|三重塔|五重塔|多宝塔|寺塔|เจดีย์|พระปรางค์|stupa|chedi|chùa.*tháp/i;
/** Initial bearing towards Mecca. */
export function qibla(lon: number, lat: number): number { const r = Math.PI / 180, dl = (39.8262 - lon) * r, a = lat * r, b = 21.4225 * r; const q = Math.atan2(Math.sin(dl) * Math.cos(b), Math.cos(a) * Math.sin(b) - Math.sin(a) * Math.cos(b) * Math.cos(dl)); return (q + 2 * Math.PI) % (2 * Math.PI); }

/**
 * Mosques, churches and temples that nobody has modelled in parts are handed over to the landmark generator as oriented boxes.
 * `heading` = towards qibla (mosque), apse (church, synagogue), or the way the front looks (temple, pagoda, hindu); `sz` runs along the heading.
 * What is wedged into a row of houses stays an ordinary building and only gets a slim tower on top.
 */
function makeShrines(all: B[], live: B[], ctx: BlockContext, relig: Map<string, PointGrid>): ShrineDef[] {
  const cc = ctx.area.country, R = ctx.rect, out: ShrineDef[] = [], temples: { b: B; s: ShrineDef }[] = [], kids = new Map<string, B[]>(); for (const b of live) if (b.part) { const l = kids.get(b.id); if (l) l.push(b); else kids.set(b.id, [b]); }
  const near = (k: string, b: B) => (relig.get(k)?.count(b.x, b.z, Math.min(30, Math.sqrt(b.area) * 0.8)) ?? 0) > 0, extra: B[] = [];
  const marks: { x: number; z: number; h: number; minaret: boolean; used: boolean }[] = [];
  for (const f of ctx.infra) if (f.sub === 'tower' && (f.cls === 'minaret' || f.cls === 'bell_tower')) { const q = f.parts[0], [x, z] = f.type === 1 ? [q[0], q[1]] : centroid(q); marks.push({ x, z, h: num(f.p.height ?? f.tags.height), minaret: f.cls === 'minaret', used: false }); }
  const todo = live.filter((b) => !b.part && !b.ghost && b.area > 60 && (b.type === BType.Mosque || b.type === BType.Church || b.type === BType.Temple) && !/wayside|shelter|library|school|presbytery/.test(b.f.cls)).sort((a, b) => b.area - a.area);
  // ruined mounds: the stair looks at the middle of the site, the walls of a ball court look at each other
  const mounds = live.filter((b) => b.mound && !b.part && !b.ghost); let gx = 0, gz = 0, gw = 0; for (const b of mounds) { gx += b.x * b.area; gz += b.z * b.area; gw += b.area; } gx /= gw || 1; gz /= gw || 1;
  for (const b of mounds) {
    if (b.box.fill < 0.72) { extra.push({ ...b, mound: false, top: 1.3, roofH: 0, roof: Roof.Flat }); b.box = trimBox(b); } // wings and courts: a low terrace with the mapped outline carries the model
    const { h, L, W, x, z } = b.box, long = L > W * 1.35, twin = L > W * 4.2 ? mounds.find((q) => q !== b && q.box.L > q.box.W * 4.2 && Math.hypot(q.x - x, q.z - z) < 75 && Math.abs(Math.sin(q.box.h - h)) < 0.2) : undefined, tx = (twin ? twin.x : gx) - x, tz = (twin ? twin.z : gz) - z;
    const hd = (long ? [h + Math.PI / 2, h - Math.PI / 2] : [h, h + Math.PI / 2, h + Math.PI, h - Math.PI / 2]).reduce((a, c) => (tx * Math.sin(c) - tz * Math.cos(c) > tx * Math.sin(a) - tz * Math.cos(a) ? c : a)), across = Math.abs(Math.sin(hd - h)) > 0.5; let y = Infinity; for (let i = 0; i < b.rings[0].length; i += 2) y = Math.min(y, ctx.y(b.rings[0][i], b.rings[0][i + 1]));
    take(b, { kind: 'maya', x, y, z, heading: ((hd % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI), sx: across ? L : W, sz: across ? W : L, h: b.top, towers: [], seed: b.seed & 0xffff, name: b.f.name, id: b.id });
  }
  for (const b of todo) {
    const own = kids.get(b.id) ?? []; if (own.length >= 5) continue; let { L, W } = b.box; const { fill, h: axis } = b.box, name = b.f.name ?? '', tagged = b.known ? b.top : NaN;
    let per = 0, blind = 0, nx = 0, nz = 0; b.rings[0].forEach((_, i, r) => { if (i & 1) return; const j = (i + 2) % r.length, l = Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]), e = b.edge[0][i / 2]; per += l; if (e & Edge.Party) blind += l; if (e & Edge.Main && e & Edge.Street) { nx = (r[j + 1] - r[i + 1]) / l; nz = -(r[j] - r[i]) / l; } });
    const mosque = b.type === BType.Mosque, church = b.type === BType.Church, q = qibla(ctx.frame.lon(b.x), ctx.frame.lat(b.z));
    if (b.area < 120 || blind / per > 0.42 || fill < (b.type === BType.Temple ? 0.72 : 0.6) || W < 7.5 || L / W > 4.5) { if (mosque && !b.known && b.top > 9 + b.roofH) { b.top = 9 + b.roofH; b.floors = 1; } /* arcades around a court, not eight storeys as wide as the court */ if ((mosque || church) && b.area > 70 && b.border === false) extra.push(...slimTower(b, mosque, ORTHODOX.has(cc) || ORTHO_NAME.test(name), marks)); continue; }
    b.box = trimBox(b); L = Math.max(b.box.L, 1); W = b.box.W; const dirs = [axis, axis + Math.PI / 2, axis + Math.PI, axis + Math.PI * 1.5]; let kind: ShrineDef['kind'], hd = axis, best = -Infinity, body: number, towers: ShrineDef['towers'] = [];
    const facing = (h: number) => nx * Math.sin(h) - nz * Math.cos(h); // 1 = this way looks at the main street
    const along = (h: number) => (Math.abs(Math.sin(h - axis)) < 0.5 ? L : W), at = (h: number, f: number, r: number) => ({ x: b.box.x + Math.sin(h) * f + Math.cos(h) * r, z: b.box.z - Math.cos(h) * f + Math.sin(h) * r });
    if (mosque) {
      kind = 'mosque'; for (const h of dirs) { const c = Math.cos(h - q); if (c > best) { best = c; hd = h; } }
      const sz = along(hd), sx = sz === L ? W : L; const span = Math.min(sx, sz, b.rings.length > 1 || fill < 0.75 || COURT.has(cc) ? 28 : 46); body = clamp(5 + span * 0.62, 8, 34); let mh = clamp(body * 1.55 + 6, 17, 62); if (tagged > body * 1.5) mh = tagged; else if (tagged > 6) body = tagged;
      const n = b.area > 2600 ? 4 : b.area > 1000 ? 2 : 1, back = L / W > 1.5 && sz === L ? 0 : -sz / 2 + 2; for (const [f, r] of [[back, sx / 2 - 2], [back, -sx / 2 + 2], [sz / 2 - 2, sx / 2 - 2], [sz / 2 - 2, -sx / 2 + 2]].slice(0, n)) towers.push({ ...at(hd, f, r), h: mh });
    } else if (church) {
      const ortho = !/catholic|katolik|protestan|anglican/i.test(name) && (ORTHODOX.has(cc) || ORTHO_NAME.test(name)); kind = ortho ? 'orthodox' : CATHEDRAL.test(name) || (b.area > 2400 && L / W > 1.4 && fill > 0.68) ? 'cathedral' : 'church';
      // apse: east end, the narrow end, the end away from the street
      const ends = (h: number) => { let lo = Infinity, hi = -Infinity, m = 0; const l = along(h), r = b.rings[0], n = r.length; for (let i = 0; i < n; i += 2) { const j = (i + 2) % n; for (const t of [0, 0.5]) { const x = r[i] + (r[j] - r[i]) * t - b.box.x, z = r[i + 1] + (r[j + 1] - r[i + 1]) * t - b.box.z, f = x * Math.sin(h) - z * Math.cos(h); if (f < l * 0.36) continue; const s = x * Math.cos(h) + z * Math.sin(h); lo = Math.min(lo, s); hi = Math.max(hi, s); m++; } } return m ? (hi - lo) / W : 1; };
      const east = EASTWARD.has(cc) ? 1.3 : 0.55; for (const h of L / W < 1.18 ? dirs : [dirs[0], dirs[2]]) { const c = Math.sin(h) * east - facing(h) * 0.8 + (ends(h + Math.PI) - ends(h)) * 1.1; if (c > best) { best = c; hd = h; } }
      body = clamp(5.5 + Math.min(W, 42) * 0.6, 8, kind === 'cathedral' ? 36 : 26); let th = clamp(body * (kind === 'cathedral' ? 2 : 1.9) + 3, 14, 78); if (tagged > body * 1.45) th = tagged; else if (tagged > 6) { body = tagged; th = Math.max(th, body * 1.6); }
      const sz = along(hd), sx = sz === L ? W : L, tw = clamp(W * 0.13, 1.8, 5); if (b.area < 170 && !ortho) th = body * 1.5;
      if (TWIN.has(cc) && b.area > 1100 && kind !== 'orthodox') towers.push({ ...at(hd, -sz / 2 + tw, sx / 2 - tw), h: th }, { ...at(hd, -sz / 2 + tw, -sx / 2 + tw), h: th }); else if (CAMPANILE.has(cc)) towers.push({ ...at(hd, sz * (hash2(b.seed, 3) < 0.5 ? 0.22 : -0.5) + (sz * 0 + 2.5), (sx / 2 - 2.4) * (hash2(b.seed, 4) < 0.5 ? 1 : -1)), h: th * 0.9 }); else towers.push({ ...at(hd, -sz / 2 + tw, 0), h: th });
    } else {
      const jew = /synagog|sinagog|shul\b|בית/i.test(name) || b.f.cls === 'synagogue' || near('jewish', b); kind = jew ? 'synagogue' : PAGODA.test(name) || (tagged > W * 2.2 && L / W < 1.3) ? 'pagoda' : near('hindu', b) || /mandir|kovil|gurdwara/i.test(name) || (HINDU.has(cc) && !near('buddhist', b)) ? 'hindu' : 'temple';
      const fe = FAREAST.has(cc); for (const h of dirs) { const short = along(h) === L, c = facing(h) * 1.1 + (fe ? (short ? 0 : 0.35) - Math.cos(h) * 0.25 : (short ? 0.45 : 0) + Math.sin(h) * 0.4); if (c > best) { best = c; hd = h; } }
      if (kind === 'synagogue') { hd = dirs.reduce((a, h) => (-facing(h) + 0.4 * Math.sin(h) > -facing(a) + 0.4 * Math.sin(a) ? h : a)); body = tagged > 6 ? tagged : clamp(6 + W * 0.45, 8, 22); }
      else body = tagged > 4 ? tagged : kind === 'pagoda' ? clamp(W * 3, 14, 50) : kind === 'hindu' ? clamp(6 + W * 0.9, 9, 40) : b.area < 170 ? 5.8 : clamp(4.5 + Math.min(W, 28) * 0.52, 7, 22);
    }
    hd = ((hd % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); const sz = along(hd), sx = sz === L ? W : L;
    const real = mosque || church ? marks.filter((m) => { if (m.used || m.minaret !== mosque) return false; const dx = m.x - b.box.x, dz = m.z - b.box.z, f = Math.abs(dx * Math.sin(hd) - dz * Math.cos(hd)), r = Math.abs(dx * Math.cos(hd) + dz * Math.sin(hd)); return f < sz / 2 + 12 && r < sx / 2 + 12; }) : [];
    if (real.length) { const th = Math.max(...towers.map((t) => t.h)); towers = real.map((m) => { m.used = true; return { x: m.x, z: m.z, h: m.h > 6 ? m.h : th }; }); }
    let y = Infinity; for (let i = 0; i < b.rings[0].length; i += 2) y = Math.min(y, ctx.y(b.rings[0][i], b.rings[0][i + 1]));
    const s: ShrineDef = { kind, x: b.box.x, y, z: b.box.z, heading: hd, sx, sz, h: body, towers, seed: b.seed & 0xffff, name: b.f.name, id: b.id };
    if (kind === 'temple' || kind === 'hindu' || kind === 'pagoda') { temples.push({ b, s }); continue; }
    take(b, s);
  }
  // a Thai or Japanese temple town has hundreds of halls: the biggest ones become models, the rest keeps its pitched roof
  for (const { b, s } of temples.slice(0, 36)) take(b, s);
  all.push(...extra); live.push(...extra); return out;

  function take(b: B, s: ShrineDef) {
    b.flags |= BFlag.Hidden | BFlag.Monument; for (const k of kids.get(b.id) ?? []) k.dead = true;
    if (s.x >= R.x0 && s.x < R.x1 && s.z >= R.z0 && s.z < R.z1) out.push(s); // the block that owns the centre delivers the model, both hide the box
  }
}
/** pulls the sides of the box in until they rest on real walls: porches, sacristies and garden walls must not blow up the model */
function trimBox(b: B): Box {
  const o = b.box, ux = Math.sin(o.h), uz = -Math.cos(o.h); let a0 = -o.L / 2, a1 = o.L / 2, c0 = -o.W / 2, c1 = o.W / 2;
  const cover = (f0: number, f1: number, r0: number, r1: number) => { let n = 0, k = 0; for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) { const f = f0 + ((f1 - f0) * (i + 0.5)) / 6, r = r0 + ((r1 - r0) * (j + 0.5)) / 6; n++; if (pointIn([b.rings[0]], o.x + ux * f - uz * r, o.z + uz * f + ux * r)) k++; } return k / n; };
  for (let pass = 0; pass < 7; pass++) { const s = (a1 - a0) * 0.07, t = (c1 - c0) * 0.07, v = [cover(a0, a0 + s, c0, c1), cover(a1 - s, a1, c0, c1), cover(a0, a1, c0, c0 + t), cover(a0, a1, c1 - t, c1)], w = v.indexOf(Math.min(...v)); if (v[w] > 0.42) break; if (w === 0) a0 += s; else if (w === 1) a1 -= s; else if (w === 2) c0 += t; else c1 -= t; }
  const f = (a0 + a1) / 2, r = (c0 + c1) / 2, L = a1 - a0, W = c1 - c0; return { ...o, L, W, x: o.x + ux * f - uz * r, z: o.z + uz * f + ux * r };
}
/** minaret or bell tower rising from a small worship building that stays an ordinary house */
function slimTower(b: B, mosque: boolean, ortho: boolean, marks: { x: number; z: number; h: number; minaret: boolean; used: boolean }[]): B[] {
  const m = marks.find((q) => !q.used && q.minaret === mosque && q.x > b.x0 - 6 && q.x < b.x1 + 6 && q.z > b.z0 - 6 && q.z < b.z1 + 6), r = b.rings[0], n = mosque ? 10 : 4, w = mosque ? 1.15 : clamp(b.box.W * 0.17, 1.7, 2.8); let x = 0, z = 0, a = b.box.h, ok = false;
  if (m) { x = m.x; z = m.z; m.used = ok = true; }
  else for (let i = 0; i < r.length && !ok; i += 2) if (b.edge[0][i / 2] & Edge.Main) { const j = (i + 2) % r.length, dx = r[j] - r[i], dz = r[j + 1] - r[i + 1], l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, t = mosque ? l - w - 0.4 : l / 2; if (l < 2 * w + 1) break; x = r[i] + ux * t - uz * (w + 0.35); z = r[i + 1] + uz * t + ux * (w + 0.35); a = headingOf(ux, uz); ok = pointIn(b.rings, x, z); }
  if (!ok) return []; const ring: number[] = []; for (let k = 0; k < n; k++) { const q = a + (mosque ? 0 : Math.PI / 4) + (k * 2 * Math.PI) / n, s = mosque ? w : w * Math.SQRT2; ring.push(x + Math.sin(q) * s, z - Math.cos(q) * s); }
  const roofH = mosque ? 4.2 : ortho ? w * 2.2 : w * 2.6, top = m && m.h > 6 ? m.h : b.top + (mosque ? 11 : 5) + roofH;
  return [{ ...b, rings: [ring], edge: [new Array<number>(n).fill(0)], part: true, border: false, area: 4 * w * w, x, z, x0: x - w, x1: x + w, z0: z - w, z1: z + w, box: { h: a % Math.PI, L: 2 * w, W: 2 * w, x, z, fill: 1 }, flags: (b.flags & (BFlag.ColorKnown | BFlag.Historic)) | BFlag.Part | BFlag.Monument, top, min: 0, roofH, roof: mosque ? Roof.Cone : ortho ? Roof.Onion : Roof.Pyramidal, axis: a, floors: Math.max(1, Math.round(top / 4)), known: false }];
}
