/** Geometry of a station hall: island platform under a wide vault, mezzanine with turnstiles over one end, stairs to the street. Built once per train length. */
import * as THREE from 'three';
import { VEHICLES, type VehicleKind } from '../../contracts';
import type { Surf } from '../../actors/vehicles/kit';
import { Builder, roundPoly, type V2, type V3 } from '../../actors/vehicles/rail/geo';
import { U, usurf } from './look';
import { PrintQuads } from './prints';
import { bore, boreArc, DECK, EXIT, GATE_X, PLATFORM, STAIR, Vault, ZC } from './space';

const T = {
  tile: usurf(0xeae6dc, U.Tile, 0.2), floor: usurf(0xc9c3b7, U.Terrazzo, 0.2), step: usurf(0xb9b3a8, U.Terrazzo, 0.3), stepRise: usurf(0x8f8a81, U.Plain, 0.6), edge: usurf(0xe8e4da, U.Plain, 0.5), tactile: usurf(0xe3b128, U.Tactile, 0.5), concrete: usurf(0x8e8a83, U.Concrete, 0.9), pit: usurf(0x4b4844, U.Concrete, 0.9), bed: usurf(0x57534e, U.Bed, 0.9),
  panel: usurf(0xf2efe8, U.Panel, 0.8), rib: usurf(0xf4f1ea, U.Plain, 0.7), steel: usurf(0xc3c7ca, U.Steel, 0.3, 1, 1), dark: usurf(0x2b2f33, U.Plain, 0.5), rubber: usurf(0x35383b, U.Rubber, 0.7), black: usurf(0x17191b, U.Plain, 0.5), lamp: usurf(0xfff6e6, U.Lamp), glow: usurf(0xffffff, U.AccentLamp), accent: usurf(0xffffff, U.Accent, 0.4), day: usurf(0xffffff, U.Day, 0.5), wood: usurf(0xb07a4c, U.Plain, 0.5), white: usurf(0xf1eee7, U.Plain, 0.4), green: usurf(0x3fd58a, U.Screen), red: usurf(0xe2503c, U.Screen), blue: usurf(0xcfe6ee, U.Screen), web: usurf(0x4c3f37, U.Plain, 0.9), void: usurf(0x4b4844, U.Concrete, 0.9, 0.13), pane: usurf(0xdfeceb),
};
/** mosaic band with its waves centred at height y */
const mosaic = (y: number) => usurf(0xffffff, U.Mosaic, y / 8);

export interface HallGeometry { solid: THREE.BufferGeometry; glass: THREE.BufferGeometry; prints: THREE.BufferGeometry; step: THREE.BufferGeometry; vault: Vault; track: number; half: number; floor: number; rows: [number, number]; benches: number[]; triangles: number }
const store = new Map<string, HallGeometry>();
export function hallGeometry(kind: VehicleKind, length: number): HallGeometry { const k = `${kind}|${length.toFixed(1)}`; let g = store.get(k); if (!g) store.set(k, g = build(kind, length)); return g; }

function build(kind: VehicleKind, length: number): HallGeometry {
  const spec = VEHICLES[kind], B = bore(kind), t = spec.width / 2 + 0.08, V = new Vault(t, B.r + 0.25), h = length / 2, yr = -spec.floor, bed = yr + B.bed, D = DECK.y, X1 = DECK.end, xd = Math.min(h, DECK.x), short = h < DECK.x, tracks = [-t, PLATFORM + t];
  const b = new Builder(), g = new Builder(), s = new PrintQuads(), z0 = V.z0, z1 = V.z1, rowZ = 3.4, rowY = V.y(ZC + rowZ) - 0.34;
  // --- flat faces ---
  const up = (x0: number, a0: number, x1: number, a1: number, y: number, p: Surf) => b.quad([x0, y, a1], [x1, y, a1], [x1, y, a0], [x0, y, a0], p), down = (x0: number, a0: number, x1: number, a1: number, y: number, p: Surf) => b.quad([x0, y, a0], [x1, y, a0], [x1, y, a1], [x0, y, a1], p);
  const wz = (x0: number, x1: number, y0: number, y1: number, z: number, d: number, p: Surf, q = b) => (d > 0 ? q.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], p) : q.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z], p)), wx = (a0: number, a1: number, y0: number, y1: number, x: number, d: number, p: Surf, q = b) => (d > 0 ? q.quad([x, y0, a1], [x, y0, a0], [x, y1, a0], [x, y1, a1], p) : q.quad([x, y0, a0], [x, y0, a1], [x, y1, a1], [x, y1, a0], p));
  const pole = (p: V3[], r = 0.022, m: Surf = T.steel, bend = 0.08) => b.tube(p, r, 8, m, { bend, steps: 3 });

  // --- tracks ---
  for (const z of tracks) for (const [a, c] of [[-h - 14, h + 14]]) {
    up(-h, z < 0 ? z0 : PLATFORM, h, z < 0 ? 0 : z1, bed, T.bed); for (const e of [-1, 1]) up(e < 0 ? a : h, z - 2.4, e < 0 ? -h : c, z + 2.4, bed - 0.02, T.void);
    for (const q of [-0.755, 0.755]) { b.boxc(-h, yr - 0.045, z + q - 0.036, h, yr, z + q + 0.036, T.steel, 0.006, '-y-x+x'); b.boxc(-h, bed + 0.03, z + q - 0.02, h, yr - 0.045, z + q + 0.02, T.web, 0, '-y-x+x+y'); b.boxc(-h, bed, z + q - 0.075, h, bed + 0.03, z + q + 0.075, T.web, 0, '-y-x+x'); }
    // dark sleeves behind the portals: the running tunnel is drawn inside them, the other bore has nothing else
    const A = boreArc(B, 20, 0.35); for (const e of [-1, 1]) b.ribbon(A.map((q): V3 => [e * h, yr + q[1], z + q[0]]), A.map((q): V3 => [e * (h + 14), yr + q[1], z + q[0]]), T.void, { to: [e * (h + 7), yr + B.cy, z] }); if (z > 0) for (const e of [-1, 1]) b.patch(A.map((q): V2 => [z + q[0], yr + q[1]]), [], (a, y) => [e * (h + 14), y, a], [-e, 0, 0], T.void);
  }
  // --- platform ---
  for (const [z, d] of [[0, 1], [PLATFORM, -1]] as const) {
    const q = (a: number, c: number, p: Surf) => up(-h, Math.min(z + d * a, z + d * c), h, Math.max(z + d * a, z + d * c), 0, p); q(0, 0.14, T.edge); q(0.14, 0.62, T.floor); q(0.62, 1.02, T.tactile);
    wz(-h, h, -0.16, 0, z, -d, T.edge); if (d > 0) down(-h, 0, h, 0.42, -0.16, T.pit); else down(-h, PLATFORM - 0.42, h, PLATFORM, -0.16, T.pit); wz(-h, h, bed, -0.16, z + d * 0.42, -d, T.pit);
  }
  up(-h, 1.02, h, PLATFORM - 1.02, 0, T.floor);
  // --- walls beside the tracks and vault ---
  const xe = Math.max(h, X1), low = 1.72;
  for (const [z, d] of [[z0, 1], [z1, -1]] as const) {
    wz(-h, h, bed, 0.12, z, d, T.concrete); wz(-h, h, 0.12, low, z, d, T.tile); wz(-h, h, low, V.spring, z, d, mosaic((low + V.spring) / 2)); b.boxc(-h, low - 0.02, z, h, low + 0.02, z + d * 0.03, T.steel, 0, '-x+x');
    b.boxc(-h, V.spring, z, h, V.spring + 0.1, z + d * 0.16, T.white, 0.01, '-x+x'); b.boxc(-h, V.spring - 0.012, z + d * 0.05, h, V.spring + 0.001, z + d * 0.12, T.glow, 0, '-x+x+y');
    for (let k = 0; k < 3; k++) pole([[-h, yr + 0.5 + k * 0.14, z + d * 0.06], [h, yr + 0.5 + k * 0.14, z + d * 0.06]], 0.028, T.black, 0);
  }
  const arc = V.arc(30), rib = V.arc(30, 0.13), nb = Math.round((X1 + h) / 4), L = (X1 + h) / nb, P = (a: V2[], x: number) => a.map((q): V3 => [x, q[1], q[0]]);
  for (let i = 0; i < nb; i++) { const x = -h + i * L; b.ribbon(P(arc, x), P(arc, x + L), T.panel, { to: [x + L / 2, 2, ZC] }); }
  for (let i = 0; i <= nb; i++) { const x = -h + i * L, a = i ? x - 0.17 : x, c = i < nb ? x + 0.17 : x; b.ribbon(P(rib, a), P(rib, c), T.rib, { to: [x, 2, ZC] }); for (const [q, o] of [[a, a - 1], [c, c + 1]]) b.ribbon(P(rib, q), P(arc, q), T.rib, { to: [o, 5, ZC], smooth: false }); }
  // light rows under the crown and along the mezzanine ceiling
  const trough = (x0: number, x1: number, y: number, z: number) => { b.boxc(x0, y, z - 0.2, x1, y + 0.13, z + 0.2, T.white, 0.02); b.boxc(x0 + 0.05, y - 0.012, z - 0.11, x1 - 0.05, y + 0.005, z + 0.11, T.lamp, 0, '+y'); };
  for (const d of [-1, 1]) { trough(-h + 0.4, X1 - 0.4, rowY, ZC + d * rowZ); for (let i = 1; i < nb; i++) for (const o of [-0.13, 0.13]) b.cyl([-h + i * L, rowY + 0.12, ZC + d * rowZ + o], [-h + i * L, rowY + 0.5, ZC + d * rowZ + o], 0.012, 6, T.steel); }

  // --- end walls ---
  const outline = (y0: number, top: number | null): V2[] => { const w: V2[] = []; const arcT = V.arc(40); if (top === null) return [[z1, y0], ...arcT, [z0, y0]]; const half = V.half(top); w.push([z1, y0], ...arcT.filter((q) => q[0] > ZC && q[1] < top - 0.01), [ZC + half, top], [ZC - half, top], ...arcT.filter((q) => q[0] < ZC && q[1] < top - 0.01), [z0, y0]); return w; };
  const hole = (z: number, grow = -0.1): V2[] => boreArc(B, 22, grow).map((q): V2 => [z + q[0], yr + q[1]]), wall = (o: V2[], H: V2[][], x: number, d: number, p: Surf) => b.patch(o, H, (z, y) => [x, y, z], [d, 0, 0], p);
  const portal = (x: number, d: number) => { for (const z of tracks) { const a = boreArc(B, 22, -0.1), c = boreArc(B, 22, 0.2), m = (q: V2[], o: number): V3[] => q.map((v): V3 => [x + d * o, yr + v[1], z + v[0]]); b.ribbon(m(a, 0.07), m(c, 0.07), T.accent, { to: [x + d * 9, 1, z] }); b.ribbon(m(c, 0), m(c, 0.07), T.accent, { to: [x, yr + B.cy, z], away: true }); b.ribbon(m(a, -0.3), m(a, 0.07), T.concrete, { to: [x, yr + B.cy, z] }); } };
  wall(outline(bed - 0.25, null), tracks.map((z) => hole(z)), -h, 1, T.tile); portal(-h, 1);
  if (short) { const o = outline(bed - 0.25, DECK.under), cut = (lo: number, hi: number): V2[] => { const q = o.filter((v) => v[0] >= lo && v[0] <= hi); return lo < 0 ? [[hi, bed - 0.25], [hi, DECK.under], ...q] : [...q, [lo, DECK.under], [lo, bed - 0.25]]; }; wall(cut(-99, STAIR.block0), [hole(tracks[0])], h, -1, T.tile); wall(cut(STAIR.block1, 99), [hole(tracks[1])], h, -1, T.tile); }
  else wall(outline(bed - 0.25, DECK.under), tracks.map((z) => hole(z)), h, -1, T.tile); portal(h, -1);
  const e0 = EXIT.z0, e1 = EXIT.z1, eh = D + EXIT.h, half5 = V.half(D);
  wall([[ZC + half5, D], ...V.arc(40).filter((q) => q[1] > D), [ZC - half5, D], [e0, D], [e0, eh], [e1, eh], [e1, D]], [], X1, -1, T.tile);
  b.boxc(X1 - 0.05, D, e0 - 0.16, X1 + 0.02, eh + 0.16, e0, T.accent, 0.01); b.boxc(X1 - 0.05, D, e1, X1 + 0.02, eh + 0.16, e1 + 0.16, T.accent, 0.01); b.boxc(X1 - 0.05, eh, e0, X1 + 0.02, eh + 0.16, e1, T.accent, 0.01);

  // --- mezzanine ---
  const ds = (x0: number, x1: number, a0: number, a1: number) => { if (x1 - x0 < 0.05) return; up(x0, a0, x1, a1, D, T.floor); down(x0, a0, x1, a1, DECK.under, T.panel); };
  ds(DECK.x, xe, z0, z1); if (short) { ds(xd, DECK.x, z0, STAIR.block0); ds(xd, DECK.x, STAIR.block1, z1); for (const [z, d] of [[STAIR.block0, 1], [STAIR.block1, -1]] as const) { wz(h, DECK.x, 0, DECK.under, z, d, T.tile); wz(h, DECK.x, DECK.under, D, z, d, T.white); } }
  const fascia = (a0: number, a1: number, x: number) => { wx(a0, a1, DECK.under, D + 0.12, x - 0.05, -1, T.accent); b.boxc(x - 0.05, D, a0, x + 0.12, D + 0.12, a1, T.white, 0.01, '-y-x-z+z'); down(x - 0.05, a0, x + 0.01, a1, DECK.under, T.white); };
  fascia(z0, STAIR.block0, xd); fascia(STAIR.block1, z1, xd);
  if (!short) { for (const z of [1.15, PLATFORM - 1.15]) trough(DECK.x + 0.5, h - 0.4, 4.43, z); for (let x = DECK.x + 5; x < h - 2; x += 7) for (const z of [2.9, PLATFORM - 2.9]) b.at(x, 0, z, () => b.lathe([[0.36, 0], [0.36, 0.16], [0.26, 0.18], [0.26, 2.1], [0.28, 2.11], [0.28, 2.17], [0.26, 2.18], [0.26, 4.2], [0.42, 4.45], [0.42, DECK.under]], 24, (i) => i < 2 ? T.dark : i >= 4 && i < 6 ? T.accent : T.white)); }
  // glass balustrade with a steel rail
  const guard = (p: V3, q: V3) => { const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[2] - p[2]) / 1.3)), at = (k: number, y: number): V3 => [p[0] + (q[0] - p[0]) * k / n, p[1] + (q[1] - p[1]) * k / n + y, p[2] + (q[2] - p[2]) * k / n]; pole([at(0, 1.06), at(n, 1.06)], 0.026, T.steel, 0); for (let k = 0; k <= n; k++) { const c = at(k, 0); b.boxc(c[0] - 0.02, c[1], c[2] - 0.02, c[0] + 0.02, c[1] + 1.05, c[2] + 0.02, T.steel, 0, '-y'); } for (let k = 0; k < n; k++) { const a = at(k + 0.05, 0.14), c = at(k + 0.95, 0.14), d = at(k + 0.95, 0.98), e = at(k + 0.05, 0.98); g.quad(a, c, d, e, T.pane); } };
  const gz = V.half(6.2); guard([xd + 0.05, D, ZC - gz], [xd + 0.05, D, STAIR.block0 - 0.05]); guard([xd + 0.05, D, STAIR.block1 + 0.05], [xd + 0.05, D, ZC + gz]); if (short) for (const z of [STAIR.block0 - 0.05, STAIR.block1 + 0.05]) guard([xd + 0.05, D, z], [DECK.x, D, z]);

  // --- stairs: the centre of every tread lies on the straight line between the anchors ---
  const N = 30, rise = D / N, run = (STAIR.x1 - STAIR.x0) / N; const flight = (x: number, y: number, n: number, a0: number, a1: number) => { for (let k = 1; k <= n; k++) { const x0 = x + (k - 0.5) * run, y1 = y + k * rise; wx(a0, a1, y1 - rise, y1, x0, -1, T.stepRise); up(x0, a0, x0 + run, a1, y1, T.step); up(x0 + 0.02, a0, x0 + 0.075, a1, y1 + 0.003, T.black); } };
  flight(STAIR.x0, 0, N, STAIR.z0, STAIR.z1); up(STAIR.x0 - 0.75, STAIR.z0, STAIR.x0 - 0.25, STAIR.z1, 0.003, T.tactile); up(STAIR.x1 + 0.3, STAIR.z0, STAIR.x1 + 0.8, STAIR.z1, D + 0.003, T.tactile);
  const cheek = (a0: number, a1: number, lift: number, p: Surf, cap: Surf | null, x0 = 19.55, base = 0) => { const y = (x: number) => Math.max(0, (x - 20) * 0.5) + lift, x1 = 30.15; b.prism([[x0, base], [x0, y(x0)], [20, y(20)], [x1, D + lift], [x1, base]], a0, a1, p, { crease: 10 }); if (cap) b.ribbon([[x0 - 0.01, y(x0) + 0.02, a0 - 0.015], [20, y(20) + 0.02, a0 - 0.015], [x1, D + lift + 0.02, a0 - 0.015]], [[x0 - 0.01, y(x0) + 0.02, a1 + 0.015], [20, y(20) + 0.02, a1 + 0.015], [x1, D + lift + 0.02, a1 + 0.015]], cap, { to: [25, 20, a0] }); };
  cheek(STAIR.block0, STAIR.z0, 0.22, T.tile, T.steel); cheek(STAIR.z1, STAIR.esc[0] - 0.61, 0.22, T.tile, T.steel); cheek(STAIR.esc[1] + 0.61, STAIR.block1, 0.3, T.tile, T.steel); if (!short) { wx(STAIR.block0, STAIR.block1, 0, DECK.under, 30.15, 1, T.tile); for (const z of [3.6, 5.9]) { b.boxc(30.15, 0, z - 0.75, 30.2, 2.3, z + 0.75, T.steel, 0.01); b.boxc(30.2, 0.02, z - 0.6, 30.215, 2.12, z - 0.006, T.steel, 0.003); b.boxc(30.2, 0.02, z + 0.006, 30.215, 2.12, z + 0.6, T.steel, 0.003); b.boxc(30.2, 2.16, z - 0.16, 30.22, 2.26, z + 0.16, T.green, 0); } }
  const slope = (z: number, y: number, a = 19.45, c = 30.5): V3[] => [[a - 0.12, y - 0.24, z], [a - 0.12, y, z], [20, y, z], [30, D + y, z], [c + 0.12, D + y, z], [c + 0.12, D + y - 0.24, z]];
  for (const [z, d] of [[STAIR.z0 + 0.07, 1], [STAIR.z1 - 0.07, -1]] as const) { for (const y of [0.92, 0.68]) pole(slope(z, y), 0.02); for (let k = 0; k <= 5; k++) { const x = 20 + k * 2, y = k; b.cyl([x, y + 0.2, z - d * 0.1], [x, y + 0.92, z], 0.014, 6, T.steel); } }
  for (const z of STAIR.esc) { // escalators
    for (const e of [-1, 1]) { const zz = z + e * 0.52; b.prism([[18.75, 0], [18.75, 0.2], [20, 0.2], [30, 5.2], [31.25, 5.2], [31.25, 4.98], [30.1, 4.98], [20.1, -0.02]], zz - 0.09, zz + 0.09, T.steel, { bevel: 0.012, crease: 10 }); const tr = roundPoly([[18.7, 0.2], [18.55, 0.62], [18.8, 0.98], [20, 0.98], [30, 5.98], [31.2, 5.98], [31.45, 5.62], [31.3, 5.2]], [0, 0.2, 0.2, 0.4, 0.4, 0.2, 0.2, 0], 4); b.tube(tr.map((q): V3 => [q[0], q[1], zz]), 0.034, 8, T.black, { caps: false });
      for (let k = 0; k < 8; k++) { const a = 20 + k * 1.25 + 0.01, c = a + 1.23, f = (x: number) => (x - 20) * 0.5; g.quad([a, f(a) + 0.2, zz], [c, f(c) + 0.2, zz], [c, f(c) + 0.95, zz], [a, f(a) + 0.95, zz], T.pane); } for (const [a, c, y] of [[18.7, 19.99, 0], [30.01, 31.3, D]]) g.quad([a, y + 0.2, zz], [c, y + 0.2, zz], [c, y + 0.95, zz], [a, y + 0.95, zz], T.pane); }
    b.prism([[20.1, 0], [30.1, 5], [30.1, 0]], z - 0.62, z + 0.62, T.dark); for (const [a, c, y] of [[18.75, 20.02, 0.006], [29.95, 31.2, D + 0.006]]) up(a, z - 0.43, c, z + 0.43, y, T.rubber); for (const [x, y, u] of [[18.72, 0.1, 0], [31.28, D + 0.1, 1]]) b.boxc(x - 0.02, y - 0.05, z - 0.59, x + 0.02, y + 0.05, z - 0.45, (z === STAIR.esc[1]) === (u === 0) ? T.green : T.red, 0.004);
  }

  // --- turnstiles: the lane of the anchors stands open, its reader is to the right of someone walking in ---
  const lanes = [-1, 0, 1, 2, 3, 4, 5], lane = (k: number) => 3.4 + k * 0.92, cabs = [...lanes.map((k) => lane(k) - 0.46), lane(5) + 0.46], G = GATE_X;
  for (const [i, z] of cabs.entries()) {
    b.prism(roundPoly([[G - 0.78, D], [G + 0.78, D], [G + 0.78, D + 1.0], [G - 0.78, D + 1.0]], [0.01, 0.01, 0.16, 0.16], 5), z - 0.115, z + 0.115, T.steel, { bevel: 0.014 }); b.boxc(G - 0.6, D + 0.995, z - 0.1, G + 0.6, D + 1.012, z + 0.1, T.dark, 0.006); b.boxc(G - 0.5, D + 0.2, z - 0.122, G + 0.5, D + 0.72, z + 0.122, T.dark, 0.004);
    for (const d of [1, -1]) { if ((d > 0 && i === cabs.length - 1) || (d < 0 && i === 0)) continue; const x = G + d * 0.62; b.at(x, D + 1.02, z, () => { b.lathe([[0.088, 0], [0.085, 0.012], [0.07, 0.016]], 20, T.glow); b.lathe([[0.07, 0.016], [0, 0.017]], 20, T.dark); }); const open = i === 2 || i === 1, my = d > 0 ? i : i - 1; b.boxc(G + d * 0.78, D + 0.78, z - 0.06, G + d * 0.788, D + 0.9, z + 0.06, my % 3 === 1 || open ? T.green : T.red, 0); }
  }
  for (const k of lanes) if (k !== 0) for (const d of [-1, 1]) { const z = lane(k); g.quad([G, D + 0.28, z + d * 0.34], [G, D + 0.28, z + d * 0.02], [G, D + 0.98, z + d * 0.08], [G, D + 0.98, z + d * 0.34], T.pane); }
  for (const d of [-1, 1]) guard([G, D, d < 0 ? cabs[0] - 0.14 : cabs[cabs.length - 1] + 0.14], [G, D, ZC + d * gz]);
  // --- ticket machines, plans ---
  for (const z of [9.15, 10.1, 11.05]) { b.boxc(X1 - 0.5, D + 0.08, z - 0.41, X1, D + 1.86, z + 0.41, T.accent, 0.03); b.boxc(X1 - 0.46, D, z - 0.38, X1, D + 0.08, z + 0.38, T.dark); const x = X1 - 0.5; b.boxc(x - 0.012, D + 0.95, z - 0.33, x + 0.01, D + 1.72, z + 0.33, T.dark, 0.004); b.boxc(x - 0.016, D + 1.16, z - 0.29, x, D + 1.58, z + 0.12, T.blue, 0); b.boxc(x - 0.03, D + 1.2, z + 0.17, x, D + 1.34, z + 0.3, T.green, 0.004); b.boxc(x - 0.02, D + 1.42, z + 0.19, x, D + 1.45, z + 0.28, T.steel); b.boxc(x - 0.05, D + 0.42, z - 0.2, x, D + 0.62, z + 0.2, T.dark, 0.012); b.boxc(x - 0.03, D + 1.76, z - 0.38, x, D + 1.82, z + 0.38, T.glow, 0); }
  const frame = (x: number, y: number, z: number, w: number, hh: number, k: Parameters<PrintQuads['add']>[0], f: '+x' | '-x' | '+z' | '-z', m: Surf = T.steel) => { const d = f[0] === '+' ? 1 : -1; if (f[1] === 'z') b.boxc(x - w / 2 - 0.05, y - hh / 2 - 0.05, z, x + w / 2 + 0.05, y + hh / 2 + 0.05, z + d * 0.05, m, 0.012); else b.boxc(x, y - hh / 2 - 0.05, z - w / 2 - 0.05, x + d * 0.05, y + hh / 2 + 0.05, z + w / 2 + 0.05, m, 0.012); s.add(k, f[1] === 'z' ? [x, y, z + d * 0.054] : [x + d * 0.054, y, z], w, hh, f); };
  frame(X1, D + 1.7, -0.75, 2.9, 1.0, 'map', '-x'); s.add('word', [X1 - 0.03, eh + 0.46, ZC + 0.29], 2.12, 0.55, '-x'); s.add('badge', [X1 - 0.03, eh + 0.46, ZC - 1.06], 0.55, 0.55, '-x');

  // --- street stairs, daylight at the top ---
  const n2 = Math.round(EXIT.rise / rise), sx = X1 + 0.35, x2 = sx + (n2 + 0.5) * run, yt = D + n2 * rise, x3 = x2 + 1.2; up(X1 - 0.02, e0, sx + 0.5 * run + 0.01, e1, D, T.floor); flight(sx, D, n2, e0, e1); up(x2, e0, x3, e1, yt + 0.001, T.floor);
  for (const [z, d] of [[e0, 1], [e1, -1]] as const) { const q: V3[] = [[X1, D, z], [x3, yt - 0.4, z], [x3, yt + EXIT.h, z], [X1, eh, z]]; if (d > 0) b.quad(q[0], q[1], q[2], q[3], T.tile); else b.quad(q[1], q[0], q[3], q[2], T.tile); wz(X1, sx + 1, D, D + 0.5, z, d, T.tile); }
  b.quad([X1, eh, e0], [x3, yt + EXIT.h, e0], [x3, yt + EXIT.h, e1], [X1, eh, e1], T.white); wx(e0, e1, yt - 0.1, yt + EXIT.h + 0.1, x3, -1, T.day);
  for (const z of [e0 + 0.08, 5.2, e1 - 0.08]) { pole([[X1 + 0.1, D + 0.7, z], [X1 + 0.1, D + 0.95, z], [sx, D + 0.95, z], [x2, yt + 0.95, z], [x3, yt + 0.95, z]], 0.022); if (z === 5.2) for (let k = 0; k <= 6; k++) { const f = k / 6; b.cyl([sx + (x2 - sx) * f, D + (yt - D) * f, z], [sx + (x2 - sx) * f, D + (yt - D) * f + 0.94, z], 0.016, 6, T.steel); } }
  for (const f of [0.18, 0.5, 0.82]) { const x = X1 + (x3 - X1) * f, y = eh + (yt - D) * f - 0.08; b.at(x, y, ZC, () => b.box(0, 0, 0, 0.9, 0.06, 0.24, T.lamp, 0.01), 0, 0, Math.atan2(yt - D, x3 - X1)); }

  // --- furniture on the platform: a service beam on slim columns, benches, boards ---
  const cols: number[] = [], benches: number[] = []; for (let x = 6; x > -h + 4; x -= 12) cols.push(x); const bx0 = Math.max(-h + 2.5, cols[cols.length - 1] - 5), bx1 = Math.min(14.5, h - 4);
  b.boxc(bx0, 3.3, ZC - 0.26, bx1, 3.62, ZC + 0.26, T.white, 0.03); b.boxc(bx0 + 0.1, 3.288, ZC - 0.07, bx1 - 0.1, 3.302, ZC + 0.07, T.lamp, 0, '+y'); for (const d of [-1, 1]) b.boxc(bx0 + 0.02, 3.31, ZC + d * 0.262, bx1 - 0.02, 3.35, ZC + d * 0.266, T.accent, 0);
  for (const [i, x] of cols.entries()) {
    b.at(x, 0, ZC, () => b.lathe([[0.24, 0], [0.24, 0.12], [0.15, 0.14], [0.14, 3.0], [0.24, 3.3]], 20, (k) => k < 2 ? T.dark : T.white)); s.add('name', [x + 6 > bx1 ? x : x + 6, 3.02, ZC + 0.062], 2.9, 0.425, '+z'); s.add('name', [x + 6 > bx1 ? x : x + 6, 3.02, ZC - 0.062], 2.9, 0.425, '-z'); { const c = x + 6 > bx1 ? x : x + 6; b.boxc(c - 1.47, 2.79, ZC - 0.06, c + 1.47, 3.25, ZC + 0.06, T.dark, 0.012); for (const o of [-1.1, 1.1]) b.boxc(c + o - 0.02, 3.2, ZC - 0.02, c + o + 0.02, 3.31, ZC + 0.02, T.steel); }
    const cx = x - 3.1; if (cx > -h + 3) { for (const [f, k] of [['+x', 'outL'], ['-x', 'outR']] as const) for (const z of [ZC - 2.05, ZC + 2.05]) s.add(k, [cx + (f === '+x' ? 0.052 : -0.052), 2.98, z], 2.3, 0.413, f); for (const d of [-1, 1]) { b.boxc(cx - 0.05, 2.76, ZC + d * 2.05 - 1.17, cx + 0.05, 3.2, ZC + d * 2.05 + 1.17, T.dark, 0.012); b.boxc(cx - 0.05, 3.42, ZC, cx + 0.05, 3.5, ZC + d * 3.1, T.white, 0.01); for (const o of [1.1, 3.0]) b.boxc(cx - 0.015, 3.18, ZC + d * o - 0.015, cx + 0.015, 3.44, ZC + d * o + 0.015, T.steel); } }
    const q = x - 8.6; if (q > -h + 4) { benches.push(q); for (const d of [-1, 1]) { for (let k = 0; k < 4; k++) b.boxc(q - 1.1, 0.43, ZC + d * (0.12 + k * 0.105), q + 1.1, 0.465, ZC + d * (0.21 + k * 0.105), T.wood, 0.01); for (let k = 0; k < 3; k++) b.at(q, 0.56 + k * 0.11, ZC + d * (0.085 - k * 0.012), () => b.box(0, 0, 0, 2.2, 0.085, 0.03, T.wood, 0.01), 0, -d * 0.12); } for (const o of [-0.95, 0, 0.95]) { b.boxc(q + o - 0.03, 0, ZC - 0.5, q + o + 0.03, 0.04, ZC + 0.5, T.steel, 0.01); b.boxc(q + o - 0.03, 0.03, ZC - 0.05, q + o + 0.03, 0.84, ZC + 0.05, T.steel, 0.01); b.boxc(q + o - 0.03, 0.38, ZC - 0.53, q + o + 0.03, 0.43, ZC + 0.53, T.steel, 0.01); } b.at(q + 1.9, 0, ZC, () => { b.lathe([[0.2, 0.03], [0.21, 0.8], [0.19, 0.84], [0.13, 0.845], [0.12, 0.7], [0, 0.7]], 20, (k) => k > 2 ? T.black : T.steel); }); }
    if (i === 0) { frame(x - 0.0, 1.62, ZC + 0.2, 1.5, 0.52, 'map', '+z'); frame(x, 1.62, ZC - 0.2, 1.5, 0.52, 'map', '-z'); }
  }
  // --- walls across the tracks: name, line diagram, posters ---
  for (const [z, f, o] of [[z0, '+z', 0], [z1, '-z', 6]] as const) { let k = o ? 2 : 0; for (let x = -Math.floor((h - 4) / 6) * 6 + o * 0; x < h - 2.5; x += 6) { const m = ((Math.round(x / 6) % 4) + 4) % 4; if (m === 0) frame(x, 1.16, z, 4.1, 0.6, 'name', f, T.white); else if (m === 2) frame(x, 0.96, z, 4.6, 1.06, 'line', f); else for (const d of [-0.72, 0.72]) frame(x + d, 0.93, z, 1.0, 1.4, (['p0', 'p1', 'p2', 'p3'] as const)[k++ % 4], f, T.dark); } }
  s.add('badge', [-h + 0.03, 6.35, ZC], 1.7, 1.7, '+x'); s.add('name', [-h + 0.03, 4.95, ZC], 5.2, 0.76, '+x'); if (!short) s.add('name', [h - 0.03, 3.1, ZC], 5.2, 0.76, '-x');
  { const x = xd - 0.056; for (const z of [ZC - 4.9, ZC + 4.9]) s.add('next', [x, 4.8, z], 1.5, 0.39, '-x'); }
  // escalator step, top at the origin
  const st = new Builder(); st.boxc(-0.21, -0.3, -0.42, 0.21, 0, 0.42, T.rubber, 0.008); for (const d of [-1, 1]) st.boxc(-0.205, 0, d * 0.42, 0.2, 0.004, d * 0.38, T.tactile); st.boxc(-0.212, -0.02, -0.42, -0.17, 0.004, 0.42, usurf(0xd9a52a), 0);
  return { solid: b.build(), glass: g.build(), prints: s.build(), step: st.build(), vault: V, track: t, half: h, floor: yr, rows: [rowY, rowZ], benches, triangles: Math.round(b.triangles + g.triangles) };
}
