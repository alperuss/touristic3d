/** Pieces shared by several faiths: small domes, minarets, bell towers, porticoes. */
import type { StyleProfile } from '../../../core/style';
import { type Arch, Builder, chamfer, type DomeShape, K, ngon, type Op, type P2, PI, polyN, rect, squareN, TAU, tint } from './kit';

export interface Ctx { b: Builder; near: boolean; w: number; d: number; h: number; r: () => number; cc: string /* ISO country or '' */; style: StyleProfile; towers: { x: number; z: number; h: number }[]; name: string; kind: string; /** heroes: no minarets from the generator, great window walls instead of side semi-domes */ bare?: boolean; tympana?: boolean }

export const LEAD = 0xa4acb1, STONE = 0xd2c5ac, MARBLE = 0xe9e5dc, GOLD = 0xd9a441, WHITE = 0xf0ece2;
export const pickOf = <T,>(r: number, l: readonly T[]): T => l[Math.min(l.length - 1, Math.floor(r * l.length))];
export const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/** cornice: small ogee ending in a lead or tile drip edge */
export const cornice = (h: number, o: number): P2[] => [[0, 0], [o * 0.25, h * 0.12], [o * 0.3, h * 0.34], [o * 0.75, h * 0.6], [o * 0.85, h * 0.78], [o, h * 0.8], [o, h], [0, h]];
export const stringc = (h: number, o: number): P2[] => [[0, 0], [o, h * 0.35], [o, h * 0.75], [0, h]];
export const plinthP = (h: number, o: number): P2[] => [[o, -2.5], [o, h * 0.85], [0, h]];

/** low drum + dome for porches, courts and corner bays */
export function miniDome(b: Builder, x: number, y: number, z: number, r: number, o: { shape?: DomeShape; hk?: number; k?: K; col?: number; drum?: number; drumK?: K; drumCol?: number; fin?: 'crescent' | 'cross' | 'balls' | 'spike' | 'lotus' | null; finH?: number; win?: number; seg?: number; ribs?: number } = {}) {
  b.at(x, y, z, 0, () => {
    const dr = o.drum ?? r * 0.28, n = b.q(o.seg ?? 18, 8); if (dr > 0) { const w = () => { if (o.win && b.near) b.drum(r, o.win, 0, dr, () => ({ y: dr * 0.25, w: r * 0.24, h: dr * 0.6, arch: 'round', depth: 0.12, fill: 'glass' })); else b.lathe([[r, 0], [r, dr]], n > 12 ? 12 : n, { flat: true }); b.lathe([[r * 1.0, dr - 0.02], [r * 1.05, dr + 0.03], [r * 1.05, dr + 0.09], [r * 0.96, dr + 0.12]], n); }; if (o.drumK !== undefined || o.drumCol !== undefined) b.as(o.drumK ?? b.cur.k, o.drumCol ?? b.cur.hex, w); else w(); }
    b.as(o.k ?? K.Lead, o.col ?? LEAD, () => b.dome(r * 0.97, r * (o.hk ?? 0.86), n, o.shape ?? 'ottoman', { rows: b.q(7, 4), y: dr + 0.1, ribs: o.ribs }));
    const f = o.fin === undefined ? 'crescent' : o.fin; if (f && b.near) b.at(0, dr + 0.06 + r * (o.hk ?? 0.86), 0, 0, () => b.finial(f, o.finH ?? Math.max(0.7, r * 0.5)));
  });
}

/** tiers of little hanging prisms under a balcony, as a stepped polygon */
export const muqarnas = (r0: number, r1: number, y: number, h: number, n = 4): P2[] => { const o: P2[] = [[r0, y]]; for (let i = 0; i < n; i++) { const a = r0 + ((r1 - r0) * (i + 1)) / n, y1 = y + (h * (i + 1)) / n; o.push([r0 + ((r1 - r0) * (i + 0.35)) / n, y1 - (h / n) * 0.35], [a, y1 - (h / n) * 0.1], [a, y1]); } return o; };

export interface MinaretOpt { balconies: number; k?: K; col?: number; base?: number /* height of the square base */; cap?: number; capCol?: number; capK?: K }
/** slender Ottoman minaret with pencil cap; r = shaft radius, H = total height without the finial */
export function pencilMinaret(b: Builder, H: number, r: number, o: MinaretOpt) {
  const n = 16, bh = o.base ?? H * 0.2, bw = r * 1.42, cap = o.cap ?? clamp(r * 5.6, H * 0.12, H * 0.26), top = H - cap, y1 = bh + r * 1.9, k = o.k ?? K.Ashlar, c = o.col ?? STONE, seg = b.q(n, 6), flat = { flat: true, a0: 0, a1: TAU } as const;
  b.mat(k, c);
  b.prism(b.near ? chamfer(bw * 2, bw * 2, 0.05) : rect(bw * 2, bw * 2), -2.5, bh, { cap: false });
  if (b.near) { b.mould(rect(bw * 2, bw * 2), true, plinthP(0.9, 0.14)); b.mould(rect(bw * 2, bw * 2), true, stringc(0.22, 0.1).map(([a, y]) => [a, y + bh - 0.3])); b.at(0, 0.6, -bw - 0.001, PI, () => b.wall(bw * 1.1, 2.4, [{ x: 0, y: 0.15, w: Math.min(0.9, bw * 0.7), h: 1.9, arch: 'pointed', rise: 0.45, fill: 'door', depth: 0.2, frame: 0.12 }])); }
  b.loft([{ p: squareN(bw, 16), y: bh }, { p: polyN(r * 1.12, 16), y: y1 - 0.25 }, { p: polyN(r * 1.12, 16), y: y1 }]);
  b.lathe([[r * 1.12, y1], [r * 1.18, y1 + 0.1], [r * 1.18, y1 + 0.26], [r, y1 + 0.36]], seg, flat);
  const nb = Math.max(1, o.balconies), span = (top - y1) / (nb + 0.75); let y = y1 + 0.3, rr = r;
  for (let i = 0; i < nb; i++) {
    const yb = y1 + span * (i + 1), R = r * (i ? 1.62 : 1.72), ch = r * 1.5, r2 = rr * 0.93;
    if (b.near) b.lathe([[rr, y], [rr * 0.985, yb - ch]], n, { ...flat, mod: undefined }); else b.lathe([[rr, y], [rr * 0.985, yb - ch]], seg, flat);
    if (b.near) { b.lathe([[rr, yb - ch - 0.35], [rr * 1.05, yb - ch - 0.3], [rr * 1.05, yb - ch - 0.15], [rr, yb - ch - 0.08]], n, flat); b.lathe(muqarnas(rr, R, yb - ch, ch, 4), n * 2, { flat: true, ao: 0.86 }); } else b.lathe([[rr, yb - ch], [R, yb]], seg, flat);
    b.lathe([[R, yb], [R * 1.03, yb + 0.04], [R * 1.03, yb + 0.16], [R * 0.6, yb + 0.16]], seg, flat);
    if (b.near) { const f = b.flood; b.flood = 1; b.as(K.Lattice, tint(c, 1.08), () => { b.lathe([[R * 0.98, yb + 0.16], [R * 0.98, yb + 1.1]], n, flat); b.inside(() => b.lathe([[R * 0.92, yb + 0.16], [R * 0.92, yb + 1.1]], n, flat)); }); b.lathe([[R * 0.9, yb + 1.1], [R * 1.03, yb + 1.1], [R * 1.03, yb + 1.2], [R * 0.9, yb + 1.2], [R * 0.9, yb + 1.1]], n, flat); b.flood = f; for (let q = 0; q < n; q += 2) { const a = (q / n) * TAU; b.box(Math.sin(a) * R * 0.97, yb + 0.16, Math.cos(a) * R * 0.97, 0.12, 1.12, 0.12); } b.at(0, yb + 0.16, 0, 0.2, () => b.as(K.Door, 0x5a3b26, () => b.box(0, 0, r2 * 0.92, 0.62, 1.75, 0.2))); }
    else b.lathe([[R, yb], [R, yb + 1.15], [r2, yb + 1.15]], seg, flat);
    y = yb + 0.14; rr = r2;
  }
  b.lathe([[rr, y], [rr * 0.98, top - 0.5], [rr * 1.1, top - 0.35], [rr * 1.1, top - 0.2], [rr * 1.18, top - 0.1], [rr * 1.18, top]], seg, flat);
  b.as(o.capK ?? K.Lead, o.capCol ?? 0x8f999f, () => b.lathe([[rr * 1.26, top], [rr * 1.24, top + 0.1], [rr * 0.62, top + cap * 0.5], [0.04, H]], b.q(16, 6), { crease: 0.9 }));
  b.at(0, H - 0.1, 0, 0, () => b.finial('crescent', clamp(r * 1.7, 1.1, 3.2)));
}

export interface TowerWin { arch: Arch; w: number; h: number; n: number }
/** square masonry tower with storeys, string courses and belfry openings; returns the height of the wall top */
export function squareTower(b: Builder, w: number, H: number, o: { storeys: number; wins?: (i: number, n: number, side: number) => Op[]; belfry?: Op[]; belH?: number; butt?: number; butH?: number; batter?: number; course?: P2[]; corn?: P2[]; quoins?: number; clockY?: number; sidesOf?: number[] }) {
  const n = o.storeys, bel = o.belH ?? H / n, hs = n > 1 ? (H - bel) / (n - 1) : 0; let y = 0;
  for (let i = 0; i < n; i++) { const last = i === n - 1, hh = last ? bel : hs; b.at(0, y, 0, 0, () => { b.dv += y; b.sides(w, w, (s, len) => { if (o.sidesOf && !o.sidesOf.includes(s) && !last) b.wall(len, hh); else b.wall(len, hh, last ? o.belfry ?? [] : o.wins?.(i, n, s) ?? []); }); b.dv -= y; }); y += hh; if (i < n - 1 && o.course) { const c = o.course; b.mould(rect(w, w), true, c.map(([a, q]) => [a, q + y - 0.15])); } }
  b.mould(rect(w, w), true, [[0.02, -2.5], [0.02, 0]]);
  if (o.quoins !== undefined && b.near) b.as(K.Ashlar, o.quoins, () => { for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) for (let q = 0, yy = 0; yy < H - 0.5; q++, yy += 0.5) b.box(x * (w / 2 - (q % 2 ? 0.2 : 0.3)) + x * 0.04, yy, z * (w / 2 - (q % 2 ? 0.3 : 0.2)) + z * 0.04, q % 2 ? 0.44 : 0.64, 0.46, q % 2 ? 0.64 : 0.44, 0, { bottom: false }); });
  if (o.corn) b.mould(rect(w, w), true, o.corn.map(([a, q]) => [a, q + H - 0.1])); return H;
}
/** clock face on the wall plane z=0 */
export function clock(b: Builder, x: number, y: number, r: number, z = 0.02) {
  const c = (R: number, n: number): P2[] => Array.from({ length: n }, (_, i) => [x + Math.cos((i / n) * TAU) * R, y + Math.sin((i / n) * TAU) * R]);
  const f = b.flood; b.flood = 1; b.as(K.Plaster, 0xf3efe2, () => b.face(c(r, b.q(28, 10)), [], z + 0.05)); b.flood = f; if (!b.near) return;
  b.as(K.Iron, 0x23242a, () => { b.stroke(c(r, 28), r * 0.09, z, z + 0.1, true); for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU; b.stroke([[x + Math.sin(a) * r * 0.74, y + Math.cos(a) * r * 0.74], [x + Math.sin(a) * r * 0.9, y + Math.cos(a) * r * 0.9]], r * (i % 3 ? 0.05 : 0.09), z + 0.05, z + 0.07); } b.stroke([[x, y], [x - r * 0.42, y + r * 0.28]], r * 0.09, z + 0.05, z + 0.09); b.stroke([[x, y], [x + r * 0.16, y + r * 0.78]], r * 0.06, z + 0.05, z + 0.11); });
}
/** bell hanging at y (its crown) */
export function bell(b: Builder, x: number, y: number, z: number, r: number) { if (!b.near) return; b.at(x, y, z, 0, () => b.as(K.Iron, 0x6b5a36, () => { b.lathe([[r, -r * 1.5], [r * 0.96, -r * 1.4], [r * 0.62, -r * 0.9], [r * 0.5, -r * 0.3], [r * 0.34, -r * 0.05], [0, 0]], 12); b.inside(() => b.lathe([[r * 0.92, -r * 1.5], [r * 0.5, -r * 0.5], [0, -r * 0.2]], 12)); b.box(0, 0, 0, r * 0.2, r * 0.3, r * 1.8); })); }
/** evenly spaced copies of an opening along a wall */
export const row = (len: number, n: number, op: Omit<Op, 'x'>, margin = 0): Op[] => Array.from({ length: n }, (_, i) => ({ ...op, x: -len / 2 + margin + ((len - 2 * margin) * (i + 0.5)) / n }));
/** polygonal or round turret with a cap */
export function turret(b: Builder, r: number, h: number, n: number, o: { cap: DomeShape; capH: number; capK: K; capCol: number; win?: boolean; fin?: 'crescent' | 'cross' | 'spike' | 'balls' | 'lotus' | null; finH?: number; over?: number }) {
  b.lathe([[r, -1], [r, h]], b.q(n, Math.min(n, 6)), { flat: true }); if (b.near) { b.lathe(stringc(0.2, 0.09).map(([a, y]) => [r + a, y + h - 0.25] as P2), n, { flat: true }); }
  const c = r * (o.over ?? 1.06); b.as(o.capK, o.capCol, () => b.dome(c, o.capH, b.q(o.cap === 'cone' ? n : 14, 6), o.cap, { rows: b.q(8, 4), y: h })); if (o.fin && (b.near || r > 1.2)) b.at(0, h + o.capH, 0, 0, () => b.finial(o.fin!, o.finH ?? r * 0.9));
}
export const octa = (r: number) => ngon(r, 8);
