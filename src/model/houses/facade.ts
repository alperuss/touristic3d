/** Which windows, storeys, ground floor and colours a house gets. The panes themselves are drawn by the shader (glass.ts) from eight bytes per wall. */
import { BFlag, BType } from '../../contracts';
import { clamp, rng } from '../../core/math';
import { pick, type StyleProfile } from '../../core/style';

/** order = tables SILL / HIGH in glass.ts */
export const enum Win { None, Tall, Square, Wide, Ribbon, Curtain, Arch, Loft }
export const enum Ground { Same, Shop, Lobby, None }
/** soft colours of awnings and sign bands, `BANDS` in glass.ts reads them too */
export const BAND = [0xc98f78, 0x9db39c, 0x93abc0, 0xefeadf, 0xdcbf84, 0xa7b0b6, 0xb98a86, 0x86aaa6];

const CREAM = 0xe9e2d5, CLAY = 0xe3e2dc, STONE = 0xddd6c6, TILE = 0xb98a78 /* the kit's terracotta with some clay in it: a whole town of it */, SLATE = 0x8b97a3;
export const mix = (a: number, b: number, t: number) => { const f = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t); return (f(16) << 16) | (f(8) << 8) | f(0); };
export const dim = (c: number, k: number) => (Math.min(255, (c >> 16) * k) << 16) | (Math.min(255, ((c >> 8) & 255) * k) << 8) | Math.min(255, (c & 255) * k);
export const lum = (c: number) => (0.3 * (c >> 16) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255)) / 255;
const sat = (c: number) => { const r = c >> 16, g = (c >> 8) & 255, b = c & 255, M = Math.max(r, g, b); return M ? (M - Math.min(r, g, b)) / M : 0; };

/** at most this saturated: a hint of paint, the model stays clay */
const calm = (c: number, most: number) => { const S = sat(c); return S > most ? mix(c, Math.round(lum(c) * 255) * 0x10101, 1 - most / S) : c; };

/** paint and roofing of the map or the country as the clay model wears them (the far towns use the same, so that nobody sees where the houses begin) */
export const wallTone = (c: number, cream: boolean): number => { const w = calm(mix(c, cream ? CREAM : CLAY, lum(c) < 0.5 ? 0.62 : 0.5), 0.16), L = lum(w); return L < 0.8 ? mix(w, CREAM, clamp((0.8 - L) * 2.3, 0, 0.62)) : w; };
export const roofTone = (rc: number, pitched: boolean, wall: number): number => {
  const R = rc >> 16, G = (rc >> 8) & 255, B = rc & 255, red = R > G * 1.18 && R > B * 1.3; if (!pitched) return calm(mix(mix(rc, red ? 0xcdb5a4 : 0xc6c9c9, 0.7), wall, 0.12), 0.16);
  return red ? calm(mix(rc, TILE, 0.72), 0.34) : lum(rc) > 0.8 ? mix(rc, CREAM, 0.4) : G > R * 1.03 && G > B ? mix(rc, 0x9dbaa9, 0.65) : mix(rc, SLATE, 0.66);
};

export interface Front {
  wall: number; roof: number; trim: number; win: Win; ground: Ground; band: number;
  pitch: number; /** width of a pane */ ww: number; gh: number; fh: number; nf: number; parapet: number; blind: boolean; /** 0 homes, 1 offices and shops, 2 dark */ lit: 0 | 1 | 2; old: boolean; /** kit parts of walls and roof: 7 = glass, light inside at night */ skin: number; lid: number;
}
export interface FrontIn { type: BType; flags: number; H: number /* eaves above the ground floor */; floors: number; area: number; color: number; roofColor: number; seed: number; style: StyleProfile; pitched: boolean; maxEdge: number; bulk: number /* height of the whole building */; floating: boolean; spire: boolean }

/** what the map calls glass, on walls and on roofs (geo/buildings.ts), and how it looks here */
const GLASS = [0x9db4bf, 0xa9c1ca], PALE = 0xa3c4d0;
const SACRED = new Set<BType>([BType.Religious, BType.Mosque, BType.Church, BType.Temple]), GRAND = new Set<BType>([...SACRED, BType.Castle, BType.Tower]);
const LIVING = new Set<BType>([BType.Generic, BType.Residential, BType.House, BType.Hotel]);

export function front(b: FrontIn): Front {
  const r = rng(b.seed * 7919 + 13), s = b.style, t = b.type, part = (b.flags & BFlag.Part) !== 0, plain = (b.flags & BFlag.Plain) !== 0, historic = (b.flags & BFlag.Historic) !== 0, a = r(), c = r(), d = r(), e = r();
  const grand = GRAND.has(t) || ((b.flags & BFlag.Monument) !== 0 && b.bulk < 60 && t !== BType.Office), house = t === BType.House || (t === BType.Residential && b.bulk < 8.5 && b.area < 260), tall = b.bulk > 42, shops = (b.flags & BFlag.HasShops) !== 0 || t === BType.Retail;
  const modern = !historic && !grand && (tall || t === BType.Office || (s.window !== 'tall' && !house && a < 0.4) || (s.window === 'tall' && a < 0.15 && b.H > 9)), glassy = (b.color === GLASS[0] && !plain && !house) || modern && !house && !plain && (tall ? c < 0.42 : t === BType.Office ? c < 0.4 : c < s.material.glass);
  const f: Front = { wall: 0, roof: 0, trim: 0, win: Win.Tall, ground: Ground.Same, band: (d * 8) | 0, pitch: 2.7, ww: 1.1, gh: 3, fh: 3, nf: 1, parapet: grand ? 0.6 : modern ? 0.8 : 0.6, blind: false, lit: t === BType.Office || t === BType.Commercial || t === BType.Education || t === BType.Medical ? 1 : t === BType.Industrial || t === BType.Small || grand ? 2 : 0, old: !modern, skin: 0, lid: 0 };

  // --- colours: a hint of the country in clay and cream, every house a little lighter or darker than the next one
  let w = b.color || pick(s.walls, d).hex; if (glassy) w = mix(w, 0xd6dad9, 0.8); else if (grand) w = mix(w, STONE, 0.6); else if (t === BType.Industrial) w = mix(w, 0xcfd2d0, 0.6); else w = mix(w, c < 0.45 ? CREAM : CLAY, lum(w) < 0.5 ? 0.62 : 0.5);
  w = calm(w, 0.16); const L = lum(w); if (L < 0.8) w = mix(w, CREAM, clamp((0.8 - L) * 2.3, 0, 0.62));
  f.wall = dim(w, (part ? 0.96 : 0.91) + (part ? 0.02 : 0.09) * e); f.trim = mix(f.wall, 0xf1efe9, 0.6);
  const rc = b.roofColor || (b.spire ? 0x8f9aa3 : pick(b.pitched ? s.roofs : s.flatRoofs ?? s.roofs, a).hex); f.roof = roofTone(rc, b.pitched, f.wall);
  f.roof = dim(f.roof, 0.9 + 0.1 * r()); if (b.roofColor === GLASS[1]) { f.roof = PALE; f.lid = 7; } if (plain && b.color === GLASS[0]) { f.wall = PALE; f.skin = 7; f.trim = mix(PALE, 0xffffff, 0.3); }

  // --- storeys: the count of the map counts if the height that follows from it is believable
  const want = house ? Math.min(s.floorHeight, 2.9) : t === BType.Office ? 3.6 : s.floorHeight, extra = shops ? 0.9 : t === BType.Office || t === BType.Hotel || t === BType.Civic ? 0.8 : f.old && !house ? 0.35 : 0, top = house ? 0.15 : 0.45, fhOf = (n: number) => (b.H - top - extra) / n;
  let nf = b.floors || Math.max(1, Math.round(b.H / want)); if (part) nf = Math.max(1, Math.floor((b.H - 0.3 - extra) / want + 0.12)); else { if (fhOf(nf) > 4.6 || fhOf(nf) < 2.35) nf = Math.max(1, Math.round((b.H - top - extra) / want)); while (nf > 1 && fhOf(nf) < 2.3) nf--; while (fhOf(nf) > 5) nf++; }
  f.nf = Math.min(nf, 250); f.fh = part ? want : clamp(fhOf(nf), 2.2, 5.08); f.gh = f.fh + extra; if (f.nf === 1) { f.gh = clamp(b.H - top, 2.2, 10); f.fh = Math.min(f.gh, 3.4); }

  // --- windows
  if (glassy) { f.win = Win.Curtain; f.pitch = 1.5 + 0.5 * ((d * 3) | 0); }
  else if (t === BType.Industrial) { f.win = Win.Loft; f.pitch = 4.6; f.ww = 3; }
  else if (grand) { f.win = SACRED.has(t) || historic ? Win.Arch : Win.Tall; f.pitch = 4 + d; f.ww = 1.4; }
  else if (modern) { if ((t === BType.Office || t === BType.Commercial || tall) && d < 0.55) { f.win = Win.Ribbon; f.pitch = 1.6; } else { f.win = Win.Wide; f.pitch = 3.2 + 0.7 * d; f.ww = 1.7 + 0.6 * e; } }
  else { const sq = s.window === 'square' || house, wide = s.window === 'wide'; f.win = wide ? Win.Wide : sq ? Win.Square : Win.Tall; f.pitch = (sq ? 2.8 : wide ? 3 : 2.35) + 0.6 * d; f.ww = (sq ? 1.15 : wide ? 1.55 : 1.0) + 0.25 * e; }
  f.ground = shops ? Ground.Shop : t === BType.Office || t === BType.Hotel || (tall && !grand && LIVING.has(t)) ? Ground.Lobby : Ground.Same;
  if (part) { // pieces of ordinary buildings get the front of a whole one; spires, piers, arches and stands stay plain
    const nave = SACRED.has(t) && !b.floating && b.H < 30 && b.H < Math.sqrt(b.area) * 1.6, block = b.H > 5.5 && (b.area > 45 ? b.maxEdge > 4.5 : b.area > 9 && b.maxEdge > 6.5 && !grand) && (nave || (GRAND.has(t) && !SACRED.has(t) && b.area > 250 && b.H > 8 && !b.floating) || !(GRAND.has(t) || t === BType.Roof || t === BType.Small || (t === BType.Entertainment && historic)));
    if (!block) { f.blind = true; f.parapet = 0; } else if (nave) { f.nf = 1; f.gh = clamp(b.H - 0.4, 3, 10); f.fh = clamp(b.H * 0.7, 3, 5.08); f.ww = 1.5; f.pitch = 4.4; f.parapet = 0; }
    if (!block || nave || b.floating) f.ground = Ground.Same;
  }
  if (b.area < 14 || b.H < 2.1 || t === BType.Roof || t === BType.Tower || (t === BType.Small && b.area < 40) || (grand && !part && b.H < 5 && t !== BType.Temple)) f.blind = true; if (plain) { f.blind = true; f.parapet = 0; }
  return f;
}

// --- one wall ------------------------------------------------------------------------------
/** last byte: what the shader needs to know about the quad */
export const enum Bit { NoLeft = 1, NoRight = 2, Gable = 4, Lit = 8 /* offices and shops */, Dark = 16, Seed = 32, Wall = 128 }
/** metres between the corner and the first bay */
export const RIM = 0.35, RIM_FULL = 0.12;
export const bays = (f: Front, L: number): number => { const full = f.win === Win.Ribbon || f.win === Win.Curtain, room = L - 2 * (full ? RIM_FULL : RIM); return room < (full ? 0.8 : f.ww + 0.1) ? 0 : clamp(Math.round(room / f.pitch), 1, 250); };
/** writes the eight bytes: bays, storey height, ground floor height, storeys | kind + ground + band, pane width, door bay + 1, bits */
export function words(w: Uint8Array, f: Front, n: number, nf: number, ground: Ground, door: number, bits: number) {
  w[0] = n; w[1] = Math.round(f.fh * 50); w[2] = Math.min(255, Math.round(f.gh * 25)); w[3] = Math.min(255, nf); w[4] = f.win | (ground << 3) | (f.band << 5); w[5] = Math.round(f.ww * 50); w[6] = door + 1; w[7] = bits | Bit.Wall;
}
