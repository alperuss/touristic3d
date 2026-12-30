/**
 * Facade design: which material, windows, ground floor and ornaments a building gets, and the exact position of every opening.
 * The same integer formulas exist in GLSL (glsl.ts), so relief geometry built here lands on the windows the shader draws.
 */
import { BFlag, BType } from '../../contracts';
import { clamp, rng } from '../../core/math';
import { pick, type StyleProfile } from '../../core/style';

export const enum Wall { Plaster, Brick, Ashlar, Concrete, Glass, Timber, Tile, Metal, Rubble, Paint, Bare }
export const enum RMat { Clay = 16, Slate, Seam, Membrane, Terrace, Gravel, Concrete, Shingle, Corrugated, Kawara, Garden, Soffit }
export const enum Win { None, Casement, Sash, Wide, Curtain, Ribbon, Arched, Small, Lattice }
export const enum Ground { Same, Shops, Base, Garage, Lobby }
export const enum Balc { None, All, Alternate, Centre, Noble, Slab, Random }

export const TRIM = [0xe9e4da, 0xe2d4bb, 0xd8cbb3, 0xc4b499, 0xa89a83, 0xb5b2ab, 0x5b6168, 0x34383c, 0x7a5138, 0x4a3325, 0x24463f, 0x3a5f8c, 0x202527, 0xf4f2ec, 0x8a4a35, 0xb5573a];
export const SHUTTER = [0x3c5a4a, 0x7f9a84, 0x3f6a8f, 0x8b9298, 0x6b4a35, 0xdedbd2, 0x7a3530, 0x2f7773];
export const AWNING = [0xb8452e, 0x2f5d4a, 0x27406e, 0xd9cdb2, 0x7c2b2b, 0xc99531, 0x6b7076, 0x1f8582];

/** colours a region paints its joinery with; the same numbers go to the shader (uniforms) and to the relief */
export interface Palette { trim: number[] /* 16, slots 13, 11, 10 = window frames */; shut: number[]; door: number[]; awn: number[]; frameW: number[] }
const spread = (l: { hex: number; w: number }[], n: number): number[] => { const sum = l.reduce((a, v) => a + v.w, 0), o: number[] = []; for (let i = 0; i < n; i++) o.push(pick(l, (((i * 5) % n) + 0.5) / n).hex); void sum; return o; };
export function palette(s: StyleProfile): Palette {
  const trim = [...TRIM], t = s.trim; let frameW = [0.7, 0.1, 0.12]; if (t?.length) { const l = [...t].sort((a, b) => b.w - a.w), sum = l.reduce((a, v) => a + v.w, 0); [13, 11, 10].forEach((k, i) => { trim[k] = (l[i] ?? l[0]).hex; }); frameW = [0, 1, 2].map((i) => (l[i]?.w ?? 0) / sum); }
  return { trim, frameW, shut: t?.length ? spread(t, 8) : SHUTTER, door: s.doors?.length ? spread(s.doors, 8) : [0x5a3a26, 0x24463f, 0x4a3325, 0x7a3530, 0x2c3f55, 0x6b4a35, 0x2e3133, 0x7a5138], awn: s.shopfront?.length ? [...spread(s.shopfront, 5), AWNING[0], AWNING[1], AWNING[3]] : AWNING };
}

/** integer hash, bit-identical in GLSL */
export function ih(a: number, b: number, c: number): number {
  let h = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 974634777)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; h = Math.imul(h, 1597334677); return (h ^ (h >>> 15)) >>> 0;
}
export const byteOf = (h: number, k: number) => ((h >>> (k * 8)) & 255) / 255;

export interface Spec {
  mat: Wall; rgb: number; trim: number; frame: number; win: Win; ground: Ground;
  pitch: number; ww: number; wh: number; sill: number; gh: number; fh: number; nf: number;
  surround: 0 | 1 | 2 | 3; shutters: boolean; balc: Balc; balcD: number; glassRail: boolean; ac: boolean; awn: boolean; attic: boolean; quoins: boolean; cornice: 0 | 1 | 2 | 3;
  shutCol: number; awnCol: number; age: number; lit: 0 | 1 | 2 | 3; parapet: number; old: boolean; blind: boolean;
}
export interface BInfo { type: BType; flags: number; H: number /* eaves above ground-floor line */; floors: number; area: number; color: number; seed: number; style: StyleProfile; pitched: boolean; maxEdge: number; edges: number; country: string; pal: Palette; bulk?: number /* parts: height of the whole building they belong to */; floating?: boolean }

const MONU = new Set<BType>([BType.Religious, BType.Mosque, BType.Church, BType.Temple, BType.Castle, BType.Tower]);
const SACRED = new Set<BType>([BType.Religious, BType.Mosque, BType.Church, BType.Temple]);
const BIG = new Set<BType>([BType.Office, BType.Commercial, BType.Hotel, BType.Generic, BType.Residential, BType.Medical, BType.Civic]);
const lum = (c: number) => (0.3 * (c >> 16) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255)) / 255;
export const mixHex = (a: number, b: number, t: number) => { const f = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t); return (f(16) << 16) | (f(8) << 8) | f(0); };
const sat = (c: number) => { const r = c >> 16, g = (c >> 8) & 255, b = c & 255, M = Math.max(r, g, b); return M ? (M - Math.min(r, g, b)) / M : 0; };
const brickish = (c: number) => { const r = c >> 16, g = (c >> 8) & 255, b = c & 255; return r > g * 1.12 && g >= b * 0.95 && sat(c) > 0.28 && lum(c) < 0.68; };
const BRICKS = [0x9a5a40, 0x8a4a35, 0xa8694c, 0xa9875e, 0x7a4336, 0xb08c68], STONES = [0xd8cbb3, 0xcdbd9f, 0xc4b499, 0xb9ab93, 0xd9d2c4], GLASSES = [0x6f8894, 0x5f7a80, 0x50606c, 0x8a9aa0, 0x6b7f78];

export function design(b: BInfo): Spec {
  const r = rng(b.seed * 7919 + 13), s = b.style, t = b.type, part = (b.flags & BFlag.Part) !== 0, known = (b.flags & BFlag.ColorKnown) !== 0, historic = (b.flags & BFlag.Historic) !== 0, bulk = Math.max(b.H, b.bulk ?? 0);
  const kura = t === BType.Small && historic && b.country === 'JP' && (b.flags & BFlag.Monument) !== 0; // turrets and store houses of a castle
  const monu = MONU.has(t) || ((b.flags & BFlag.Monument) !== 0 && !kura && bulk < 60 && t !== BType.Office), one = [...Array(12)].map(() => r());
  const tall = bulk > 42, shops = (b.flags & BFlag.HasShops) !== 0, house = t === BType.House || (t === BType.Residential && bulk < 8.5 && b.area < 260);
  let mat: Wall;
  if (monu || t === BType.Military) mat = t === BType.Castle ? Wall.Rubble : t === BType.Temple && b.H < 12 && lum(b.color) < 0.7 ? Wall.Timber : Wall.Ashlar;
  else if (t === BType.Industrial) mat = one[0] < 0.45 ? Wall.Metal : one[0] < 0.7 ? Wall.Brick : Wall.Concrete;
  else if (t === BType.Small) mat = one[0] < 0.5 || kura ? Wall.Plaster : one[0] < 0.75 ? Wall.Timber : Wall.Concrete;
  else if (tall && BIG.has(t)) mat = one[0] < (t === BType.Residential ? 0.18 : 0.5) ? Wall.Glass : one[0] < 0.75 ? Wall.Concrete : one[0] < 0.88 ? Wall.Ashlar : Wall.Brick;
  else if (t === BType.Office && bulk > 14 && !historic) mat = one[0] < 0.28 ? Wall.Glass : one[0] < 0.62 ? Wall.Concrete : one[0] < 0.8 ? Wall.Ashlar : Wall.Brick;
  else {
    const m = s.material, keys = [Wall.Plaster, Wall.Brick, Wall.Ashlar, Wall.Concrete, Wall.Glass, Wall.Timber, Wall.Tile], w = [m.plaster, m.brick, m.stone, m.concrete * (historic ? 0.2 : 1), bulk > 13 && !historic && !house ? m.glass : 0, bulk < 13 ? m.timber : 0, historic ? 0 : m.tile];
    mat = pick(keys.map((k, i) => ({ k, w: Math.max(w[i], 1e-4) })), one[0]).k;
  }
  let rgb = b.color;
  if (known) { if (mat === Wall.Glass && sat(rgb) > 0.3) mat = Wall.Concrete; else if (mat === Wall.Glass && lum(rgb) > 0.6 && (rgb >> 16) > (rgb & 255) + 10) mat = Wall.Ashlar; /* somebody tagged a cream or sand coloured front: stone, not a curtain wall */ if (mat === Wall.Brick && !brickish(rgb)) mat = lum(rgb) > 0.55 && sat(rgb) < 0.3 ? Wall.Ashlar : Wall.Plaster; }
  else if (mat === Wall.Brick && s.material.brick > 0.3) { if (lum(rgb) > 0.7) mat = Wall.Plaster; } // painted or rendered house in a brick town
  else if (mat === Wall.Brick) rgb = brickish(rgb) ? mixHex(rgb, BRICKS[(one[1] * 5) | 0], 0.35) : BRICKS[(one[1] * BRICKS.length) | 0];
  else if (mat === Wall.Ashlar) rgb = s.material.stone > 0.3 && !monu ? rgb : mixHex(rgb, STONES[(one[1] * STONES.length) | 0], monu ? 0.8 : 0.6);
  else if (mat === Wall.Rubble) rgb = mixHex(rgb, 0xa89a83, 0.6);
  else if (mat === Wall.Glass) rgb = GLASSES[(one[1] * GLASSES.length) | 0];
  else if (mat === Wall.Concrete) rgb = mixHex(rgb, 0xc9c4b9, 0.55);
  else if (mat === Wall.Metal) rgb = mixHex(rgb, [0xa9b0b2, 0x8d9aa3, 0xc2bba8, 0x7d8f86][(one[1] * 4) | 0], 0.75);
  else if (mat === Wall.Tile) rgb = mixHex(rgb, [0xd9d3c6, 0xb79f86, 0x9b6c55, 0xc9cdcb, 0x8f8a83][(one[1] * 5) | 0], 0.65);
  else if (mat === Wall.Timber && b.style.material.timber < 0.02) rgb = mixHex(rgb, 0x8a6547, 0.6);
  // no two neighbours exactly alike
  rgb = mixHex(rgb, one[2] < 0.5 ? 0x5c5148 : 0xffffff, 0.02 + 0.09 * one[3]);

  const modern = !historic && !monu && !(t === BType.Civic && b.pitched && bulk < 45) /* town halls */ && (tall || mat === Wall.Glass || mat === Wall.Concrete || mat === Wall.Tile || t === BType.Office || (mat === Wall.Plaster && s.window !== 'tall' && one[4] < 0.7) || (s.window === 'tall' && one[4] < 0.22 && b.H > 9));
  const old = !modern, q: Spec = {
    mat, rgb, trim: 0, frame: 0, win: Win.Casement, ground: Ground.Same, pitch: 2.7, ww: 1.1, wh: 1.75, sill: 0.82, gh: 3, fh: 3, nf: 1, surround: 0, shutters: false, balc: Balc.None, balcD: 0.9, glassRail: false,
    ac: false, awn: false, attic: false, quoins: false, cornice: 1, shutCol: (one[5] * 8) | 0, awnCol: (one[6] * 8) | 0, age: clamp(0.25 + 0.6 * one[7] + (historic ? 0.15 : 0), 0, 1), lit: 0, parapet: 0.9, old, blind: false,
  };
  q.lit = t === BType.Office || t === BType.Commercial || t === BType.Education || t === BType.Medical ? 1 : t === BType.Hotel ? 2 : t === BType.Industrial || t === BType.Small || monu ? 3 : 0;

  // storeys: trust the count when the resulting height is plausible
  const want = house ? Math.min(s.floorHeight, 2.9) : t === BType.Office ? 3.6 : s.floorHeight; let nf = b.floors || Math.max(1, Math.round(b.H / want));
  const gExtra = shops ? 0.9 : t === BType.Office || t === BType.Hotel || t === BType.Civic ? 0.8 : old && !house ? 0.35 : 0, top = house ? 0.15 : 0.45;
  const fhOf = (n: number) => (b.H - top - gExtra) / n; if (fhOf(nf) > 4.6 || fhOf(nf) < 2.35) nf = Math.max(1, Math.round((b.H - top - gExtra) / want));
  while (nf > 1 && fhOf(nf) < 2.3) nf--; while (fhOf(nf) > 5) nf++;
  q.nf = Math.min(nf, 250); q.fh = Math.floor(clamp(fhOf(nf), 2.2, 5.08) * 50) / 50; q.gh = Math.round((q.fh + gExtra) * 25) / 25;
  if (part) { q.nf = nf = Math.max(1, Math.min(250, Math.floor((b.H - 0.3 - gExtra) / want + 0.12))); q.fh = Math.floor(want * 50) / 50; q.gh = Math.round((q.fh + gExtra) * 25) / 25; } // one storey height for the whole building, so rows run through
  const walk = t === BType.Temple && !part && historic && b.floors === 1 && b.H < 8.5 && b.maxEdge > 7 && (b.flags & BFlag.Monument) !== 0; if (walk) q.nf = nf = 1; // roofed walks and gates of a temple or palace court
  if (nf === 1) q.gh = Math.round(clamp(b.H - top, 2.2, 10) * 25) / 25;

  // windows
  const F = q.fh;
  if (mat === Wall.Glass) { q.win = Win.Curtain; q.pitch = 1.3 + 0.5 * ((one[5] * 3) | 0) * 0.5; q.ww = 5; q.sill = one[8] < 0.5 ? 0.1 : 0.7; q.wh = F - q.sill - 0.35; q.frame = one[9] < 0.5 ? 7 : one[9] < 0.8 ? 6 : 5; q.surround = 0; }
  else if (kura) { q.win = Win.Small; q.pitch = 3.6 + one[5]; q.ww = 0.7; q.wh = 0.8; q.sill = Math.max(1.2, Math.min(F, b.H) - 1.6); q.frame = 9; q.surround = 0; q.cornice = 0; q.quoins = false; }
  else if (t === BType.Industrial) { q.win = Win.Small; q.pitch = 4.4; q.ww = 2.8; q.wh = Math.min(1.1, F * 0.35); q.sill = F - q.wh - 0.5; q.frame = 6; }
  else if (walk) { // posts with lattices between them all the way
    if (!known && b.country === 'JP') { q.mat = Wall.Plaster; q.rgb = 0xeae4d6; } q.win = Win.Lattice; q.pitch = 3.1 + one[5] * 0.3; q.ww = 2.35; q.sill = 0.75; q.wh = clamp(b.H - 1.5, 1.2, 2.5); q.frame = 9; q.surround = 0; q.cornice = 0; }
  else if (monu) { q.win = t === BType.Temple ? Win.Lattice : Win.Arched; q.pitch = 4.2 + one[5]; q.ww = 1.3; q.wh = Math.min(F * 0.62, 3); q.sill = F * 0.22; q.frame = 9; q.surround = 1; }
  else if (modern) {
    if ((t === BType.Office || t === BType.Commercial || tall) && one[5] < 0.45 && mat !== Wall.Brick) { q.win = Win.Ribbon; q.pitch = 1.5; q.ww = 5; q.sill = 0.85; q.wh = Math.min(F - 1.35, 2.2); }
    else { q.win = Win.Wide; q.pitch = 3 + 0.7 * one[5]; q.ww = 1.5 + 0.7 * one[8]; q.wh = clamp(F - 1.55, 1.2, 1.7); q.sill = 0.88; }
    q.frame = one[9] < 0.4 ? 7 : one[9] < 0.75 ? 13 : 6;
  } else {
    const sash = mat === Wall.Brick || (mat === Wall.Timber && s.window !== 'wide'); q.win = s.window === 'wide' ? Win.Wide : sash ? Win.Sash : Win.Casement;
    const sq = s.window === 'square' || house; q.pitch = (sq ? 2.9 : 2.35) + 0.65 * one[5]; q.ww = (sq ? 1.15 : 0.98) + 0.28 * one[8]; q.wh = clamp(sq ? F * 0.44 : F * 0.58 + 0.12, 1.1, 2.4); q.sill = clamp(F - q.wh - (sq ? 0.62 : 0.48), 0.45, 1.1);
    if (q.win === Win.Wide) { q.ww += 0.4; q.pitch += 0.3; }
    q.frame = one[9] < b.pal.frameW[0] ? 13 : one[9] < b.pal.frameW[0] + b.pal.frameW[1] ? 11 : one[9] < b.pal.frameW[0] + b.pal.frameW[1] + b.pal.frameW[2] ? 10 : 8; q.surround = one[10] < 0.18 ? 0 : one[10] < 0.62 ? 1 : one[10] < 0.85 || house ? 2 : 3; q.attic = nf >= 4 && one[11] < 0.6; q.quoins = mat !== Wall.Brick && nf >= 2 && r() < 0.24;
  }
  q.trim = mat === Wall.Brick ? (r() < 0.75 ? 2 : 0) : mat === Wall.Timber ? 13 : mat === Wall.Ashlar || mat === Wall.Rubble ? (r() < 0.5 ? 2 : 1) : modern ? (r() < 0.5 ? 5 : 0) : lum(rgb) > 0.8 ? (r() < 0.5 ? 3 : 2) : r() < 0.7 ? 0 : 2;
  q.cornice = modern ? 0 : monu ? 2 : house ? (b.pitched ? 0 : 1) : r() < 0.55 ? 2 : r() < 0.5 ? 3 : 1;
  q.parapet = modern ? 0.7 + 0.4 * r() : 0.45 + 0.5 * r();
  // ornaments that say where we are
  const living = t === BType.Residential || t === BType.Generic || t === BType.Hotel || t === BType.House || t === BType.Commercial || t === BType.Retail;
  if (living && !monu && q.win !== Win.Curtain && q.win !== Win.Ribbon) {
    q.shutters = old && r() < s.shutters && q.ww <= 1.36 && q.pitch >= q.ww * 2 + 0.12; if (!q.shutters && old && r() < s.shutters && q.ww <= 1.3) { q.pitch = q.ww * 2 + 0.3; q.shutters = true; }
    if (nf >= 2 && r() < s.balconies * (house ? 0.4 : 1.15)) q.balc = modern && !(s.ironBalconies && historic) ? (r() < 0.55 ? Balc.Slab : r() < 0.5 ? Balc.Alternate : Balc.All) : nf >= 5 && r() < (s.mansard ? 0.8 : 0.45) ? Balc.Noble : [Balc.Centre, Balc.Alternate, Balc.All, Balc.Random][(r() * 4) | 0];
    q.balcD = modern ? 1.0 + 0.4 * r() : 0.55 + 0.4 * r(); q.glassRail = modern && r() < 0.45; q.ac = r() < s.acUnits * 1.2; q.awn = r() < s.awnings;
  } else { q.awn = r() < s.awnings; void r(); }
  if (tall && q.balc !== Balc.None && t !== BType.Residential && t !== BType.Hotel) q.balc = Balc.None;
  q.ground = shops ? Ground.Shops : t === BType.Office || t === BType.Hotel || (tall && BIG.has(t)) ? Ground.Lobby : t === BType.Commercial || t === BType.Retail ? Ground.Shops : house && s.window === 'wide' && r() < 0.35 ? Ground.Garage : old && !house && nf >= 3 && r() < 0.6 ? Ground.Base : Ground.Same;
  if (part) {
    // pieces of ordinary buildings get the same facade as whole ones; spires, piers, arches, stands and the like stay plain
    const nave = SACRED.has(t) && !b.floating && b.H < 30 && b.H < Math.sqrt(b.area) * 1.6, block = b.H > 5.5 && (b.area > 45 ? b.maxEdge > 4.5 : b.area > 9 && b.maxEdge > 6.5 && !monu) /* fronts are often mapped as strips two metres deep */ && (nave || (MONU.has(t) && !SACRED.has(t) && b.area > 250 && b.H > 8 && !b.floating) /* the wings of a palace have windows */ || !(MONU.has(t) || t === BType.Roof || t === BType.Small || (t === BType.Entertainment && historic)));
    if (!block) { q.blind = true; if (mat !== Wall.Glass && mat !== Wall.Metal) q.mat = known && sat(rgb) > 0.45 ? Wall.Paint : known && sat(rgb) < 0.08 && lum(rgb) < 0.62 && lum(rgb) > 0.3 ? Wall.Metal : Wall.Ashlar; q.cornice = 0; q.balc = Balc.None; q.shutters = q.ac = false; q.parapet = 0; }
    else if (nave) { q.nf = 1; q.gh = Math.round(clamp(b.H - 0.4, 3, 10) * 25) / 25; q.sill = clamp(b.H * 0.26, 1.6, 4.6); q.wh = clamp(b.H * 0.42, 1.6, 5); q.ww = 1.5; q.cornice = 1; q.parapet = 0; }
    if (!block || nave || b.floating) q.ground = Ground.Same;
  }
  if (b.area < 14 || b.H < 2.1 || t === BType.Roof) { q.blind = true; q.cornice = 0; }
  if (monu && !part && b.H < 5 && t !== BType.Temple) q.blind = true;
  q.ww = Math.min(q.ww, q.win === Win.Curtain || q.win === Win.Ribbon ? 5 : q.pitch - 0.5);
  return q;
}

// ---------------------------------------------------------------------------------------
/** One wall, everything quantised exactly as the shader sees it. u = metres right of the wall centre seen from outside, v = metres above the ground-floor line. */
export interface Layout {
  L: number; H: number; gA: number; gB: number /* ground at the left / right end */;
  pitch: number; n: number; gh: number; fh: number; ww: number; wh: number; sill: number; nf: number; win: Win; ground: Ground; balc: Balc; attic: boolean; door: number; bayK: number; seed: number; street: boolean;
  w: Uint32Array; // the eight packed attribute words
}
const q8 = (v: number, u: number) => clamp(Math.round(v / u), 0, 255);
const DU = 0.02, DG = 0.04;
export const DOOR_NONE = 255;

export function layout(q: Spec, L: number, H: number, gA: number, gB: number, o: { street: boolean; party: boolean; shop: boolean; main: boolean; seed: number; doorAt?: number }): Layout {
  let pitch = q.pitch, n = 0, win = q.win, ww = q.ww;
  const full = win === Win.Curtain || win === Win.Ribbon, rim = full ? (win === Win.Ribbon ? 0.35 : 0.12) : Math.max(0.32, Math.min(0.6, L * 0.08));
  if (!q.blind && !o.party) {
    const room = L - 2 * rim;
    n = Math.floor(room / pitch + (full ? 0.5 : 0.12)); if (n < 1 && room > ww + 0.35) n = 1; if (n < 1 && room > 1.05 && !full) { n = 1; ww = 0.7; }
    n = Math.min(n, 254);
    if (n > 0) pitch = clamp(Math.floor((room / n) / DU) * DU, 0.6, Math.min(5.08, full ? 5 : Math.max(q.pitch * 1.3, ww + 0.6)));
    if (n > 0 && !full && n * pitch > L) pitch = Math.floor((L / n) / DU) * DU;
  }
  const PI = q8(pitch, DU), WW = full ? PI : q8(Math.min(ww, pitch - 0.24), DU), ground = o.shop && !q.blind ? Ground.Shops : q.ground === Ground.Shops ? Ground.Same : o.street || q.ground === Ground.Base ? q.ground : Ground.Same;
  pitch = PI * DU;
  let door = DOOR_NONE; if (o.main && n > 0 && q.win !== Win.Curtain) { const at = o.doorAt ?? 0.5; door = ground === Ground.Shops ? (at < 0.5 ? 0 : n - 1) : clamp(Math.floor(at * n), 0, n - 1); if (ground === Ground.Shops && n < 2) door = DOOR_NONE; }
  const bayK = clamp(Math.round(3.6 / pitch), 1, 7), balc = o.party || !n || (!o.street && q.balc !== Balc.Slab) ? Balc.None : q.balc, w = new Uint32Array(8), sh = q.shutters && n > 0 && WW * DU * 2 + 0.06 <= pitch;
  const lay: Layout = { L, H, gA, gB, pitch, n, gh: q8(q.gh, DG) * DG, fh: q8(q.fh, DU) * DU, ww: WW * DU, wh: q8(q.wh, DU) * DU, sill: q8(q.sill, DU) * DU, nf: q.nf, win: n ? win : Win.None, ground, balc, attic: q.attic, door, bayK, seed: o.seed & 255, street: o.street, w };
  w[0] = ((q.rgb >> 16) & 255) | (q.rgb & 0xff00) | ((q.rgb & 255) << 16) | ((o.party && q.mat !== Wall.Glass && q.mat !== Wall.Brick && !q.blind ? Wall.Bare : q.mat) << 24);
  w[1] = PI | (n << 8) | (q8(q.gh, DG) << 16) | (q8(q.fh, DU) << 24);
  w[2] = WW | (q8(q.wh, DU) << 8) | (q8(q.sill, DU) << 16) | (Math.min(q.nf, 255) << 24);
  w[3] = lay.win | (ground << 4) | ((q.surround | (sh ? 4 : 0) | (balc << 3) | (q.ac && o.street ? 64 : 0) | (q.awn ? 128 : 0)) << 8) | (q.trim << 16) | (q.frame << 20) | (lay.seed << 24);
  w[4] = door | (((bayK) | (q.attic ? 8 : 0) | (q.quoins && !o.party ? 16 : 0) | (o.street ? 32 : 0) | (q.cornice << 6)) << 8) | ((q.shutCol | (q.awnCol << 3) | (q.lit << 6)) << 16) | (Math.round(q.age * 255) << 24);
  const u16 = (v: number) => clamp(Math.round(v), 0, 65535);
  w[5] = u16(L * 100) | (u16((gA + 300) * 100) << 16); w[6] = u16((gB + 300) * 100) | (u16(H * 100) << 16); w[7] = (Math.round(q.balcD * 50) & 127) | (q.glassRail ? 128 : 0);
  return lay;
}
export const groundAt = (l: Layout, u: number) => l.gA + (l.gB - l.gA) * clamp(u / l.L + 0.5, 0, 1);
export const colU = (l: Layout, c: number) => (c - (l.n - 1) / 2) * l.pitch;
export const floorV = (l: Layout, f: number) => (f <= 0 ? f * l.fh : l.gh + (f - 1) * l.fh);
export function hasBalcony(l: Layout, c: number, f: number): boolean {
  if (f < 1 || f >= l.nf || l.balc === Balc.None) return false;
  switch (l.balc) {
    case Balc.All: return true;
    case Balc.Alternate: return ((Math.min(c, l.n - 1 - c) + (l.seed & 1)) & 1) === 0;
    case Balc.Centre: return Math.abs(2 * c - (l.n - 1)) <= 1;
    case Balc.Noble: return f === 2 || f === l.nf - 1;
    case Balc.Slab: return true;
    case Balc.Random: return (ih(l.seed, c + 91, f) & 255) < 90;
  }
  return false;
}
export interface Rect2 { u: number; v0: number; w: number; h: number }
/** opening of window column c on floor f, or null (door, shop floor, underground, no window) */
export function windowRect(l: Layout, c: number, f: number): Rect2 | null {
  if (!l.win || c < 0 || c >= l.n || f >= l.nf) return null;
  if (f === 0 && (l.ground === Ground.Shops || l.ground === Ground.Lobby || l.ground === Ground.Garage || c === l.door)) return null;
  const u = colU(l, c); let sill = l.sill, wh = l.wh;
  if (f === l.nf - 1 && l.attic) wh *= 0.72; if (f === 0 && l.ground === Ground.Base) { sill += 0.25; wh *= 0.85; }
  if (hasBalcony(l, c, f) && l.win !== Win.Ribbon) { wh += sill - 0.06; sill = 0.06; }
  const v0 = floorV(l, f) + sill; if (v0 < groundAt(l, u) + 0.22 || v0 + wh > l.H - 0.1) return null;
  return { u, v0, w: l.ww, h: wh };
}
/** shop bays: [first column, last column] groups; the entrance door keeps a column of its own */
export function bays(l: Layout): { c0: number; c1: number }[] {
  if (l.ground !== Ground.Shops || !l.n) return [];
  const a = l.door === 0 ? 1 : 0, b = l.door === l.n - 1 && l.door !== 0 ? l.n - 1 : l.n, m = b - a, nb = Math.max(1, Math.floor(m / l.bayK)), o: { c0: number; c1: number }[] = []; if (m < 1) return o;
  for (let i = 0; i < nb; i++) o.push({ c0: a + i * l.bayK, c1: i === nb - 1 ? b - 1 : a + (i + 1) * l.bayK - 1 });
  return o;
}
/** glazed opening of a bay */
export function bayRect(l: Layout, b: { c0: number; c1: number }): Rect2 | null {
  const u0 = colU(l, b.c0) - l.pitch / 2 + 0.16, u1 = colU(l, b.c1) + l.pitch / 2 - 0.16, base = Math.max(groundAt(l, u0), groundAt(l, u1)) + 0.03, top = l.gh - 0.85; if (top - base < 1.75) return null;
  return { u: (u0 + u1) / 2, v0: base, w: u1 - u0, h: top - base };
}
export const doorRect = (l: Layout): Rect2 | null => (l.door === DOOR_NONE ? null : { u: colU(l, l.door), v0: 0, w: Math.min(1.5, Math.max(0.95, l.pitch * 0.45)), h: Math.min(l.gh - 0.45, 2.75) });
