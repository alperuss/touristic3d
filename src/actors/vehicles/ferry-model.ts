/**
 * Geometry of the passenger ferry (own design, no real ship): hull, two passenger decks, wheelhouse, funnel, gear, interior.
 * Everything is built once per detail level and shared by all ferries; colours of the line come in through the tint channel.
 *
 * Decks (y above the water): main 1.6, upper 4.7, roof 7.25. Front = -Z. Saloon walls: main +-5.5, upper +-3.85.
 */
import * as THREE from 'three';
import { Geo, Pat, lifeRing, wall, type Opening, type P2, type P3, type Paint, type WallLook } from '../../world/life/marine-kit';
import { clamp, lerp, smooth } from '../../core/math';

export const MD = 1.6, UD = 4.7, RD = 7.25;
const MC = 4.42 /* main ceiling */, UC = 7.02;
export const DOOR = { z: -2, w: 3.2, y0: 1.62, y1: 4.02, x: 5.5 };

// --- palette ----------------------------------------------------------------------------
const C = {
  hull: { hex: 0xf0ede4, rough: 0.38, pat: Pat.Hull } as Paint, bottom: { hex: 0x6e2a22, rough: 0.7, pat: Pat.Hull } as Paint, boot: { hex: 0xffffff, rough: 0.4, tint: 1, pat: Pat.Hull } as Paint,
  white: { hex: 0xf3f0e8, rough: 0.42 } as Paint, whiteIn: { hex: 0xf0e8d6, rough: 0.55 } as Paint, trim: { hex: 0xffffff, rough: 0.42, tint: 1 } as Paint,
  teak: { hex: 0xb58e62, rough: 0.78, pat: Pat.Deck } as Paint, cap: { hex: 0x85552f, rough: 0.35, pat: Pat.Wood } as Paint, varnish: { hex: 0x8f5a30, rough: 0.3, pat: Pat.Wood } as Paint, slat: { hex: 0xb98a58, rough: 0.36, pat: Pat.Wood } as Paint,
  iron: { hex: 0x24463f, rough: 0.45 } as Paint, black: { hex: 0x1d1f21, rough: 0.6 } as Paint, rubber: { hex: 0x232323, rough: 0.85 } as Paint, steel: { hex: 0xaeb4b6, rough: 0.35, metal: 0.8 } as Paint, brass: { hex: 0xd6a758, rough: 0.3, metal: 0.65 } as Paint,
  roof: { hex: 0x8fa39a, rough: 0.8, pat: Pat.Steel } as Paint, cream: { hex: 0xecd9ae, rough: 0.42 } as Paint, orange: { hex: 0xe0622a, rough: 0.75, pat: Pat.Canvas } as Paint, canvas: { hex: 0xe9e2d0, rough: 0.9, pat: Pat.Canvas } as Paint, rope: { hex: 0xcdb98d, rough: 0.95 } as Paint,
};
const lamp = (hex = 0xffdca0): Paint => ({ hex, rough: 0.4, lit: 1 });

// --- lines of the hull ------------------------------------------------------------------
/** point on the hull at height y; t = 0 stem .. 1 stern centre, starboard side */
export function hullAt(y: number, t: number): P2 {
  const f = clamp(y / 3.4, -0.45, 1.25), zb = lerp(-27.1, -28.75, f), ze = lerp(27.5, 28.5, clamp(y / 2, -0.6, 1));
  const w = (1 - Math.cos(t * Math.PI)) / 2, z = lerp(zb, ze, lerp(w, t, 0.35));
  return [breadth(y, z), z];
}
/** half breadth of the hull at height y and station z */
export function breadth(y: number, z: number): number {
  const f = clamp(y / 3.4, -0.45, 1.25), zb = lerp(-27.1, -28.75, f), ze = lerp(27.5, 28.5, clamp(y / 2, -0.6, 1)), half = lerp(5.3, 5.6, clamp(y / 1.1, -0.7, 1));
  const u = clamp((-8 - z) / (-8 - zb), 0, 1), v = clamp((z - 16) / (ze - 16), 0, 1), p = lerp(1.95, 2.6, clamp(f, 0, 1)), q = lerp(0.86, 0.56, clamp(f, 0, 1));
  return half * Math.pow(Math.max(0, 1 - Math.pow(u, p)), q) * Math.pow(Math.max(0, 1 - Math.pow(v, 3.2)), 0.5);
}
/** full ring round the hull (positive area = outside on the right) pushed out by `off` */
export function hullRing(y: number, n: number, off = 0): P2[] {
  const s: P2[] = []; for (let i = 0; i <= n; i++) s.push(hullAt(y, i / n));
  const ring = [...s, ...s.slice(1, -1).reverse().map(([x, z]): P2 => [-x, z])]; return off ? offset(ring, off) : ring;
}
function offset(r: readonly P2[], d: number): P2[] {
  const n = r.length; return r.map((_, i) => { const a = r[(i + n - 1) % n], b = r[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [r[i][0] + dz / l * d, r[i][1] - dx / l * d]; });
}
const deckY = (z: number) => MD + 1.25 * Math.pow(clamp((-17.4 - z) / 11.4, 0, 1), 1.6);
const bulwarkTop = (z: number) => (z < 0 ? deckY(z) + 0.98 : MD + 0.98);
/** plan of a deck: parallel sides, super-elliptic ends. Starts at the bow centre, runs starboard, positive area */
function plan(hw: number, f0: number, f1: number, fp: number, a0: number, a1: number, ap: number, n = 8, fq = 0.5, aq = 0.5): P2[] {
  const s: P2[] = [];
  for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2, u = Math.cos(a); s.push([hw * Math.pow(Math.max(0, 1 - Math.pow(u, fp)), fq), f0 + (f1 - f0) * u]); }
  for (let i = 0; i <= n; i++) { const a = i / n * Math.PI / 2, u = Math.sin(a); s.push([hw * Math.pow(Math.max(0, 1 - Math.pow(u, ap)), aq), a0 + (a1 - a0) * u]); }
  return [...s, ...s.slice(1, -1).reverse().map(([x, z]): P2 => [-x, z])];
}
const upperPlan = (d = 0) => plan(5.62 - d, -12, -19.6 + d, 2.4, 17, 27.2 - d, 3, 9);
const roofPlan = (d = 0) => plan(4.12 - d, -9.5, -14.3 + d, 2.6, 21, 24.4 - d, 4, 7);
/** superstructure plan: facets of the rounded front (starboard half), then straight aft */
const MAIN_FRONT: P2[] = [[1.0, -17.2], [2.75, -16.85], [4.35, -15.85], [5.25, -14.4], [5.5, -12.6]], UPPER_FRONT: P2[] = [[0.95, -13], [2.4, -12.6], [3.4, -11.7], [3.85, -10.4]], WHEEL_FRONT: P2[] = [[0.85, -12.5], [1.95, -12.05], [2.5, -11.1]];
export const MAIN_AFT = 21.5, UPPER_AFT = 15.5, WHEEL_AFT = -8.4;
const housePlan = (front: P2[], aft: number, d = 0): P2[] => { const s: P2[] = [...front, [front[front.length - 1][0], aft]]; const r = [...s, ...[...s].reverse().map(([x, z]): P2 => [-x, z])]; return d ? inset(r, d) : r; };
/** exact inward offset of a convex contour with positive area */
function inset(r: P2[], d: number): P2[] {
  const n = r.length; return r.map((p, i) => { const a = r[(i + n - 1) % n], b = r[(i + 1) % n]; const u = [p[0] - a[0], p[1] - a[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(u[0], u[1]), lv = Math.hypot(v[0], v[1]); const nu = [-u[1] / lu, u[0] / lu], nv = [-v[1] / lv, v[0] / lv], k = 1 + nu[0] * nv[0] + nu[1] * nv[1]; return [p[0] + (nu[0] + nv[0]) / k * d, p[1] + (nu[1] + nv[1]) / k * d]; });
}

// --- parts --------------------------------------------------------------------------------
interface RailO { h?: number; gap?: number; spans?: number; bars?: number; cap?: boolean; r?: number; detail: number; ends?: boolean }
/** guard rail along a polyline of deck points */
export function rail(g: Geo, pts: P3[], o: RailO) {
  const h = o.h ?? 1.05, gap = o.gap ?? 1.5, bars = o.bars ?? 3, seg: number[] = [0]; for (let i = 1; i < pts.length; i++) seg.push(seg[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]));
  const L = seg[seg.length - 1], n = o.spans ?? Math.max(1, Math.round(L / (o.detail ? gap : gap * 2))), at = (s: number): P3 => { let i = 1; while (i < pts.length - 1 && seg[i] < s) i++; const t = (s - seg[i - 1]) / (seg[i] - seg[i - 1] || 1); return [lerp(pts[i - 1][0], pts[i][0], t), lerp(pts[i - 1][1], pts[i][1], t), lerp(pts[i - 1][2], pts[i][2], t)]; };
  g.paint(C.white);
  for (let i = 0; i <= n; i++) { const p = at(L * i / n); if (o.detail > 1) { g.cyl(p, [p[0], p[1] + h, p[2]], 0.026, 0.022, 6, false); g.cyl(p, [p[0], p[1] + 0.03, p[2]], 0.055, 0.045, 8); } else g.box(p[0], p[1] + h / 2, p[2], 0.05, h, 0.05); }
  if (o.detail > 1) for (let b = 1; b <= bars; b++) g.tube(pts.map((p): P3 => [p[0], p[1] + h * b / (bars + 1), p[2]]), 0.014, 5);
  else g.tube(pts.map((p): P3 => [p[0], p[1] + h * 0.5, p[2]]), 0.02, 3, false, false);
  if (o.cap !== false) { g.paint(C.cap); const w = 0.055, rows = pts.map((p, i): P3[] => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = (b[2] - a[2]) / l * w, nz = -(b[0] - a[0]) / l * w, y = p[1] + h; return [[p[0] + nx, y, p[2] + nz], [p[0] + nx, y + 0.03, p[2] + nz], [p[0] + nx * 0.6, y + 0.05, p[2] + nz * 0.6], [p[0] - nx * 0.6, y + 0.05, p[2] - nz * 0.6], [p[0] - nx, y + 0.03, p[2] - nz], [p[0] - nx, y, p[2] - nz]]; }); g.loft(rows, { closed: true }); }
  else { g.paint(C.white); g.tube(pts.map((p): P3 => [p[0], p[1] + h, p[2]]), 0.028, o.detail > 1 ? 7 : 4); }
}
/** slatted bench, length along x, sitter looks towards -z, origin on the floor under the sitter's hips */
function bench(len: number, lit: number, detail = 2, fine = lit < 0.2): Geo {
  const g = new Geo(), e = fine ? 1 : 0; g.indoor = lit;
  if (detail < 2) { g.paint(C.slat); g.box(0, 0.43, 0, len, 0.05, 0.46); g.box(0, 0.7, 0.28, len, 0.42, 0.04); return g; }
  g.paint(C.slat); for (let i = 0; i < 4; i++) g.box(0, 0.435 + (i === 0 ? -0.012 : 0), -0.2 + i * 0.122, len, 0.028, 0.105, 0.012 * e);
  for (let i = 0; i < 3; i++) g.push(0, 0.56 + i * 0.135, 0.262 + i * 0.028, 0, 0.2).box(0, 0, 0, len, 0.108, 0.026, 0.011 * e).pop();
  g.paint(C.iron); const n = len > 2.4 ? 3 : 2;
  for (let i = 0; i < n; i++) { const x = (i / (n - 1) - 0.5) * (len - 0.36);
    g.box(x, 0.4, -0.02, 0.05, 0.045, 0.5, 0); g.push(x, 0.2, -0.2, 0, 0.12).box(0, 0, 0, 0.045, 0.42, 0.05, 0).pop(); g.push(x, 0.2, 0.2, 0, -0.1).box(0, 0, 0, 0.045, 0.42, 0.05, 0).pop();
    g.push(x, 0.66, 0.305, 0, 0.2).box(0, 0, 0, 0.045, 0.52, 0.04, 0).pop(); g.box(x, 0.012, 0, 0.07, 0.024, 0.52, 0); }
  for (const s of [-1, 1]) { const x = s * (len / 2 - 0.05); g.paint(C.iron); g.box(x, 0.54, -0.19, 0.04, 0.2, 0.04, 0); g.paint(C.varnish); g.box(x, 0.655, 0.02, 0.065, 0.035, 0.52, 0.015); }
  return g;
}
/** cowl ventilator, mouth towards -z */
function cowl(h: number, detail: number): Geo {
  const g = new Geo(), n = detail > 1 ? 6 : 3, seg = detail > 1 ? 12 : 6, R = 0.18, B = 0.34, path: [number, number, number, number][] = [[h, 0, 0, R]]; // y, z, angle, r
  for (let i = 1; i <= n; i++) { const a = i / n * Math.PI / 2; path.push([h + Math.sin(a) * B, -B + Math.cos(a) * B, a, lerp(R, 0.34, Math.pow(i / n, 1.5))]); }
  path.push([h + B, -0.46, Math.PI / 2, 0.38], [h + B, -0.56, Math.PI / 2, 0.43]);
  const ring = ([y, z, a, r]: [number, number, number, number]): P3[] => Array.from({ length: seg }, (_, j) => { const b = j / seg * Math.PI * 2, u = Math.cos(b) * r, v = Math.sin(b) * r; return [u, y + v * Math.sin(a), z + v * Math.cos(a)] as P3; });
  g.paint(C.white); g.loft([ring([0, 0, 0, R]), ...path.map(ring)], { closed: true, flip: true }); g.lathe([[R + 0.05, 0], [R + 0.05, 0.08], [R, 0.1]], seg);
  g.paint({ hex: 0xb03a2a, rough: 0.6 }); g.loft([ring([h + B, -0.56, Math.PI / 2, 0.425]), ring([h + B, -0.44, Math.PI / 2, 0.36]), ring([h + B, -0.37, Math.PI / 2, 0.24])], { closed: true }); g.paint({ hex: 0x4a1712, rough: 0.8 }); g.loft([ring([h + B, -0.37, Math.PI / 2, 0.24]), ring([h + B, -0.36, Math.PI / 2, 0.005])], { closed: true });
  return g;
}
function bollard(): Geo {
  const g = new Geo(); g.paint(C.black); g.box(0, 0.03, 0, 0.32, 0.06, 0.95, 0.02);
  for (const s of [-1, 1]) g.push(0, 0.05, s * 0.27).lathe([[0.1, 0], [0.095, 0.3], [0.13, 0.36], [0.13, 0.42], [0, 0.44]], 12).pop();
  return g;
}
function lifeboat(detail: number): Geo {
  const g = new Geo(), n = detail > 1 ? 10 : 5, L = 5.4, half = 0.86, rows: P3[][] = [], cov: P3[][] = [], sheer = (u: number) => 0.92 + 0.22 * u * u;
  for (let i = 0; i <= n; i++) { const u = (i / n * 2 - 1), z = u * L / 2, b = half * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.6)), 0.62), y1 = sheer(u), k = 0.1 + 0.42 * Math.pow(Math.abs(u), 3), row: P3[] = [];
    for (let j = 0; j <= 8; j++) { const a = (j / 8 * 2 - 1), s = Math.sign(a) * Math.pow(Math.abs(a), 0.7); row.push([s * b, lerp(k, y1, Math.pow(Math.abs(a), 2.4)), z]); } rows.push(row);
    const c: P3[] = []; for (let j = 0; j <= 4; j++) { const a = j / 4 * 2 - 1; c.push([a * (b + 0.02), y1 - 0.03 + (1 - Math.abs(a)) * 0.34 * Math.sqrt(Math.max(0, 1 - u * u)) + (Math.abs(a) > 0.9 ? -0.12 : 0), z]); } cov.push(c); }
  g.paint({ hex: 0xf3f0e8, rough: 0.35 }); g.loft(rows, { flip: true }); g.paint(C.orange); g.loft(cov, { flip: false });
  g.paint(C.cap); for (const s of [0, 8]) g.tube(rows.map((r): P3 => [r[s][0] * 1.02, r[s][1] - 0.02, r[s][2]]), 0.035, detail > 1 ? 6 : 3);
  if (detail > 1) { g.paint(C.rope); for (const s of [0, 8]) for (let i = 1; i < n - 1; i++) { const a = rows[i][s], b = rows[i + 1][s]; g.tube([[a[0] * 1.05, a[1] - 0.1, a[2]], [(a[0] + b[0]) / 2 * 1.04, a[1] - 0.24, (a[2] + b[2]) / 2], [b[0] * 1.05, b[1] - 0.1, b[2]]], 0.012, 4, false, false); }
    g.paint(C.trim); g.box(0, 0.12, 0, 0.07, 0.16, L * 0.72, 0.02); }
  // chocks
  g.paint(C.black); for (const z of [-1.4, 1.4]) { g.box(0, 0.05, z, 1.3, 0.12, 0.14, 0.02); for (const s of [-1, 1]) g.push(s * 0.5, 0.2, z, 0, 0, s * 0.6).box(0, 0, 0, 0.5, 0.08, 0.12, 0.02).pop(); }
  return g;
}
function davit(): Geo { // foot at origin, arm curls towards +x
  const g = new Geo(); g.paint(C.cream); const pts: P3[] = [[-0.9, 0, 0], [-0.9, 1.1, 0]]; for (let i = 1; i <= 7; i++) { const a = i / 7 * 1.9; pts.push([-0.9 + (1 - Math.cos(a)) * 0.72, 1.1 + Math.sin(a) * 0.95, 0]); }
  g.tube(pts, 0.06, 8); g.box(-0.9, 0.05, 0, 0.34, 0.1, 0.34, 0.02); const e = pts[pts.length - 1]; g.paint(C.steel); g.cyl([e[0], e[1], 0], [e[0], e[1] - 0.24, 0], 0.05, 0.05, 8); g.paint(C.rope); g.cyl([e[0], e[1] - 0.2, 0], [e[0], 1.0, 0], 0.018, 0.018, 4, false); return g;
}

// --- assembly -------------------------------------------------------------------------------
export interface Seat { x: number; y: number; z: number; h: number; sit: boolean; out: boolean }
export interface FerryModel { ext: Geo; int: Geo; glass: Geo; seats: Seat[]; lights: [number, number, number, number, number][] /* x y z hex size */ }
const cache = new Map<number, FerryModel>();
/** detail 2 = close (real window openings, interior), 1 = across the harbour, 0 = horizon */
export function ferryModel(detail: 0 | 1 | 2): FerryModel { let m = cache.get(detail); if (!m) cache.set(detail, m = buildModel(detail)); return m; }

function buildModel(D: 0 | 1 | 2): FerryModel {
  const g = new Geo(), it = new Geo(), gl = new Geo(), seats: Seat[] = [], lights: FerryModel['lights'] = [];
  it.indoor = 0.4; gl.paint({ hex: 0xffffff, rough: 0.06 });
  hull(g, D); mainHouse(g, D ? gl : null, D); decks(g, D); upperHouse(g, D ? gl : null, D); roofDeck(g, D ? gl : null, D, lights);
  if (D) { foredeck(g, D); sternDeck(g, D, seats); promenade(g, D, seats, lights); rigging(g, D); }
  if (D === 2) { mainInterior(it, seats); upperInterior(it, seats); }
  return { ext: g, int: it, glass: gl, seats, lights };
}

function hull(g: Geo, D: number) {
  const n = [14, 26, 44][D], ring = (y: number, off = 0): P3[] => hullRing(y, n, off).map(([x, z]) => [x, y, z] as P3), L = (ys: number[]) => g.loft(ys.map((y) => ring(y)), { closed: true });
  g.paint(C.bottom); L([-1.4, -0.7, 0.14]); g.paint(C.boot); L([0.14, 0.62]); g.paint({ ...C.white, hex: 0x2b2f33 }); g.loft([ring(0.62, 0.004), ring(0.67, 0.004)], { closed: true }); g.paint(C.hull); L([0.62, 1.1, MD]);
  // belting: timber fender all round
  if (D) { g.paint({ hex: 0x3b2a1f, rough: 0.7, pat: Pat.Wood }); g.loft([ring(1.13, -0.02), ring(1.18, 0.12), ring(1.24, 0.15), ring(1.38, 0.15), ring(1.44, 0.12), ring(1.49, -0.02)], { closed: true }); if (D > 1) { g.paint(C.steel); g.loft([ring(1.27, 0.151), ring(1.275, 0.162), ring(1.345, 0.162), ring(1.35, 0.151)], { closed: true }); } }
  g.paint(C.white); g.slab(hullRing(MD, n), MD - 0.1, MD - 0.004, { bottom: false, side: false }); // margin plate between plating and house
  // bulwarks fore and aft with thickness and timber cap; columns follow the rake of stem and stern
  const m = [8, 14, 26][D];
  for (const end of [-1, 1]) {
    const flip = end > 0, zc = end < 0 ? -12.5 : MAIN_AFT - 0.1, N = 2 * m + 1, tip = (y: number) => (end < 0 ? lerp(-27.1, -28.75, clamp(y / 3.4, -0.45, 1.25)) : lerp(27.5, 28.5, clamp(y / 2, -0.6, 1)));
    const pt = (i: number, k: number, off: number): P3 => {
      const u = Math.abs(i - m) / m, w = 1 - Math.cos(u * Math.PI / 2), top = bulwarkTop(lerp(tip(3), zc, w)), y = lerp(MD - 0.02, top, k), z = lerp(tip(y), zc, w), b = i === m ? 0 : breadth(y, z), f = Math.max(0, 1 - b / 2.2);
      return [Math.sign(i - m) * Math.max(0, b - off * Math.min(1, b / 1.2)), y, z - end * off * f];
    };
    const row = (k: number, off: number, dy = 0): P3[] => Array.from({ length: N }, (_, i) => { const p = pt(i, k, off); return [p[0], p[1] + dy, p[2]] as P3; });
    g.paint(C.hull); g.loft([0, 0.33, 0.66, 1].map((k) => row(k, 0)), { flip }); g.paint(C.white); g.loft([row(0, 0.1), row(1, 0.1)], { flip: !flip });
    for (const i of [0, N - 1]) { const q = [pt(i, 0, 0), pt(i, 0, 0.1), pt(i, 1, 0.1), pt(i, 1, 0)]; g.quad(q[0], q[1], q[2], q[3], true); }
    g.paint(C.cap); g.loft([row(1, -0.05, -0.02), row(1, -0.05, 0.035), row(1, -0.02, 0.06), row(1, 0.12, 0.06), row(1, 0.15, 0.035), row(1, 0.15, -0.02), row(1, -0.05, -0.02)], { flip });
    if (D > 1) { g.paint(C.white); for (let i = 1; i < N - 1; i += 2) if (Math.abs(pt(i, 0, 0)[0]) > 1.4) g.tube([pt(i, 0.02, 0.42), pt(i, 0.98, 0.1)], 0.028, 5); }
  }
}

function sideWalls(g: Geo, gl: Geo | null, hw: number, z0: number, z1: number, y0: number, y1: number, ops: (Omit<Opening, 'u0' | 'u1'> & { z: number; w: number })[], k: WallLook) {
  wall(g, gl, [hw, z0], [hw, z1], y0, y1, ops.map((o) => ({ ...o, u0: o.z - o.w / 2 - z0, u1: o.z + o.w / 2 - z0 })), k);
  wall(g, gl, [-hw, z1], [-hw, z0], y0, y1, ops.map((o) => ({ ...o, u0: z1 - o.z - o.w / 2, u1: z1 - o.z + o.w / 2 })), k);
}
function frontWalls(g: Geo, gl: Geo | null, f: P2[], y0: number, y1: number, w0: number, w1: number, r: number, k: WallLook, margin = 0.26) {
  const pts: P2[] = [...[...f].reverse().map(([x, z]): P2 => [-x, z]), ...f];
  for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]); wall(g, gl, a, b, y0, y1, [{ u0: margin, u1: L - margin, y0: w0, y1: w1, r }], k); }
}
const range = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + (b - a) * (i + 0.5) / n);
export const MAIN_WIN = [...range(-12.3, -5.5, 4), ...range(1.5, 21.2, 11)], UPPER_WIN = [...range(-10.2, 5.2, 8), ...range(6.8, 15.3, 5)];

function mainHouse(g: Geo, gl: Geo | null, D: number) {
  const k: WallLook = { out: C.white, in: { ...C.whiteIn, lit: 0.42 }, frame: C.varnish, thick: 0.1, detail: D };
  sideWalls(g, gl, 5.5, -12.6, MAIN_AFT, MD, MC, [...MAIN_WIN.map((z) => ({ z, w: 1.34, y0: 2.62, y1: 3.86, r: 0.2 })), { z: DOOR.z, w: DOOR.w, y0: DOOR.y0, y1: DOOR.y1, r: 0.12, door: true }], k);
  frontWalls(g, gl, MAIN_FRONT, MD, MC, 2.62, 3.86, 0.2, k);
  wall(g, gl, [5.5, MAIN_AFT], [-5.5, MAIN_AFT], MD, MC, [{ u0: 0.7, u1: 2.2, y0: 2.62, y1: 3.86, r: 0.2 }, { u0: 2.9, u1: 4.0, y0: DOOR.y0, y1: 3.75, r: 0.12, door: true }, { u0: 4.6, u1: 6.4, y0: 2.62, y1: 3.86, r: 0.2 }, { u0: 7.0, u1: 8.1, y0: DOOR.y0, y1: 3.75, r: 0.12, door: true }, { u0: 8.8, u1: 10.3, y0: 2.62, y1: 3.86, r: 0.2 }], k);
  if (D < 2) { g.paint({ ...C.white, hex: 0xe6e1d4 }); for (const s of [-1, 1]) for (const e of [0]) { void e; const x = s * 5.51, a: P3 = [x, DOOR.y0, DOOR.z - 1.6], b: P3 = [x, DOOR.y0, DOOR.z + 1.6], c: P3 = [x, DOOR.y1, DOOR.z + 1.6], d: P3 = [x, DOOR.y1, DOOR.z - 1.6]; if (s > 0) g.quad(b, a, d, c); else g.quad(a, b, c, d); } }
  if (D) { // a plain line under the windows ties the long wall together
    g.paint(C.trim); const r = housePlan(MAIN_FRONT, MAIN_AFT), off = offset(r, 0.012), i0 = 0; void i0;
    const cut = (z0: number, z1: number) => { for (const s of [1, -1]) { const x = s * 5.512; const a: P3 = [x, 2.3, z0], b: P3 = [x, 2.3, z1], c: P3 = [x, 2.38, z1], d: P3 = [x, 2.38, z0]; if (s > 0) g.quad(b, a, d, c); else g.quad(a, b, c, d); } };
    cut(-12.6, DOOR.z - 1.68); cut(DOOR.z + 1.68, MAIN_AFT); void off; const f = MAIN_FRONT, pts: P2[] = [...[...f].reverse().map(([x, z]): P2 => [-x, z]), ...f].map(([x, z]) => [x * 1.0015, z - 0.012]); g.skirt(pts, 2.3, 2.38, false, false);
  }
}

function decks(g: Geo, D: number) {
  // upper deck slab with the stair opening
  const o = upperPlan(), hole: P2[][] = D > 1 ? [[[STAIR.x0 - 0.06, STAIR.z0 + 0.35], [STAIR.x1 + 0.06, STAIR.z0 + 0.35], [STAIR.x1 + 0.06, STAIR.z1], [STAIR.x0 - 0.06, STAIR.z1]]] : [];
  g.paint({ ...C.teak, lit: 0.05 }); g.slab(o, MC, UD, { top: true, bottom: false, side: false, holes: hole });
  g.paint({ ...C.whiteIn, lit: 0.4 }); g.slab(o, MC, UD, { top: false, bottom: true, side: false, holes: hole });
  g.paint(C.white); if (D > 1) { // moulded edge
    const r = [[0, MC], [0.05, MC + 0.03], [0.05, MC + 0.2], [0.02, UD], [-0.06, UD + 0.02]].map(([d, y]) => offset(o, d).map(([x, z]) => [x, y, z] as P3)); g.loft(r, { closed: true });
    g.paint(C.trim); g.loft([[0.055, MC + 0.085], [0.055, MC + 0.145]].map(([d, y]) => offset(o, d).map(([x, z]) => [x, y, z] as P3)), { closed: true });
    g.paint({ ...C.white, lit: 0.4 }); g.loft([hole[0].map(([x, z]) => [x, MC, z] as P3), hole[0].map(([x, z]) => [x, UD, z] as P3)], { closed: true, crease: [0, 1, 2, 3], flip: true });
  } else g.skirt(o, MC, UD, true, true);
}

const STAIR = { x0: 1.05, x1: 2.15, z0: 0.35, z1: 4.95, n: 17 };
/** Walkable line from the starboard boarding port to the seat (mirror x of the first point for the port side). Deck heights included. */
export const FERRY_BOARDING: P3[] = [[5.6, MD, -2], [2.6, MD, -2], [1.6, MD, -1.2], [1.6, MD, STAIR.z0], [1.6, UD, STAIR.z1], [1.6, UD, 5.7], [2.4, UD, 6], [4.9, UD, 6], [4.95, UD, 8.6], [4.35, UD, 9]];

function upperHouse(g: Geo, gl: Geo | null, D: number) {
  const k: WallLook = { out: { ...C.white, lit: 0.09 }, in: { ...C.whiteIn, lit: 0.42 }, frame: C.varnish, thick: 0.09, detail: D };
  sideWalls(g, gl, 3.85, -10.4, UPPER_AFT, UD, UC, [...UPPER_WIN.map((z) => ({ z, w: 1.34, y0: 5.6, y1: 6.66, r: 0.18 })), { z: 6, w: 1.0, y0: UD + 0.02, y1: 6.7, r: 0.1, door: true }], k);
  frontWalls(g, gl, UPPER_FRONT, UD, UC, 5.55, 6.66, 0.18, k);
  wall(g, gl, [3.85, UPPER_AFT], [-3.85, UPPER_AFT], UD, UC, [{ u0: 0.5, u1: 2.0, y0: 5.6, y1: 6.66, r: 0.18 }, { u0: 3.0, u1: 4.7, y0: UD + 0.02, y1: 6.75, r: 0.1, door: true }, { u0: 5.7, u1: 7.2, y0: 5.6, y1: 6.66, r: 0.18 }], k);
  if (D < 2) { g.paint(C.varnish); for (const s of [-1, 1]) { const x = s * 3.86, a: P3 = [x, UD, 5.5], b: P3 = [x, UD, 6.5], c: P3 = [x, 6.7, 6.5], d: P3 = [x, 6.7, 5.5]; if (s > 0) g.quad(b, a, d, c); else g.quad(a, b, c, d); } }
  // varnished wainscot outside: a warm band behind the benches
  if (D) { g.paint({ hex: 0x9c6a40, rough: 0.34, pat: Pat.Panel, lit: 0.09 }); const y0 = UD + 0.1, y1 = 5.46; for (const s of [-1, 1]) for (const [a, b] of [[-10.35, 5.36], [6.64, UPPER_AFT - 0.05]]) { g.box(s * 3.862, (y0 + y1) / 2, (a + b) / 2, 0.03, y1 - y0, b - a, 0.008); g.paint(C.varnish); g.box(s * 3.87, y1 + 0.02, (a + b) / 2, 0.055, 0.045, b - a, 0.014); g.paint({ hex: 0x9c6a40, rough: 0.34, pat: Pat.Panel, lit: 0.09 }); } }
}

function roofDeck(g: Geo, gl: Geo | null, D: number, lights: FerryModel['lights']) {
  const o = roofPlan();
  g.paint(C.roof); g.slab(o, UC, RD, { bottom: false, side: false }); g.paint({ ...C.whiteIn, lit: 0.36 }); g.slab(o, UC, RD, { top: false, side: false });
  g.paint(C.white);
  if (D > 1) { g.loft([[0, UC], [0.05, UC + 0.03], [0.05, RD - 0.03], [0.02, RD + 0.03], [-0.05, RD + 0.03], [-0.06, RD]].map(([d, y]) => offset(o, d).map(([x, z]) => [x, y, z] as P3)), { closed: true }); g.paint(C.trim); g.loft([[0.054, UC + 0.08], [0.054, UC + 0.14]].map(([d, y]) => offset(o, d).map(([x, z]) => [x, y, z] as P3)), { closed: true }); }
  else g.skirt(o, UC, RD);
  // --- wheelhouse
  const y0 = RD, y1 = 9.62, k: WallLook = { out: { hex: 0x9c6a40, rough: 0.32, pat: Pat.Panel }, in: { hex: 0x9a6b42, rough: 0.5, pat: Pat.Panel, lit: 0.16 }, frame: { hex: 0xf3f0e8, rough: 0.4 }, thick: 0.08, detail: D };
  frontWalls(g, gl, WHEEL_FRONT, y0, y1, 8.22, 9.36, 0.1, k, 0.12);
  sideWalls(g, gl, 2.5, -11.1, WHEEL_AFT, y0, y1, [{ z: -10.35, w: 1.2, y0: 8.22, y1: 9.36, r: 0.1 }, { z: -9.15, w: 0.86, y0: RD + 0.05, y1: 9.3, r: 0.08, door: true }], k);
  wall(g, gl, [2.5, WHEEL_AFT], [-2.5, WHEEL_AFT], y0, y1, [{ u0: 0.5, u1: 1.9, y0: 8.3, y1: 9.3, r: 0.1 }, { u0: 3.1, u1: 4.5, y0: 8.3, y1: 9.3, r: 0.1 }], k);
  const wr = offset(housePlan(WHEEL_FRONT, WHEEL_AFT), 0.34);
  g.paint(C.white); g.loft([[0.0, y1 - 0.02], [0.02, y1 + 0.05], [0, y1 + 0.15], [-0.3, y1 + 0.2]].map(([d, y]) => offset(wr, d).map(([x, z]) => [x, y, z] as P3)), { closed: true });
  g.slab(offset(wr, -0.3), y1 + 0.1, y1 + 0.2, { bottom: false, side: false }); g.paint({ ...C.whiteIn, lit: 0.12 }); g.slab(wr, y1 - 0.02, y1 + 0.1, { top: false, side: false });
  if (D < 2) { g.paint({ hex: 0x6e4526, rough: 0.4 }); for (const s of [-1, 1]) { const x = s * 2.51, a: P3 = [x, RD, -9.58], b: P3 = [x, RD, -8.72], c: P3 = [x, 9.3, -8.72], d: P3 = [x, 9.3, -9.58]; if (s > 0) g.quad(b, a, d, c); else g.quad(a, b, c, d); } }
  // --- funnel: oval, raked aft, cream with two stripes of the line colour
  const fz = 8, prof: [number, number, Paint][] = [[0, 0.3, C.cream], [0.3, 1.75, C.cream], [1.75, 2.13, C.trim], [2.13, 2.42, C.cream], [2.42, 2.8, C.trim], [2.8, 3.25, C.cream], [3.25, 3.9, C.black]];
  const seg = [10, 18, 32][D], fr = (h: number, d = 0): P3[] => { const t = h / 3.9, sx = lerp(1.12, 0.98, t) + d, sz = lerp(1.75, 1.5, t) + d; return Array.from({ length: seg }, (_, i) => { const a = i / seg * Math.PI * 2; return [Math.cos(a) * sx, RD + h, fz + h * 0.13 + Math.sin(a) * sz] as P3; }); };
  for (const [a, b, p] of prof) { g.paint(p); g.loft([fr(a), fr(b)], { closed: true, flip: true }); }
  if (D) { g.paint(C.white); g.loft([fr(0, 0.14), fr(0.16, 0.14), fr(0.2, 0)], { closed: true, flip: true }); g.paint(C.black); g.loft([fr(3.78, 0.0), fr(3.82, 0.07), fr(3.9, 0.07), fr(3.93, 0), fr(3.93, -0.1), fr(3.5, -0.12)], { closed: true, flip: true });
    for (const h of [1.75, 2.13, 2.42, 2.8]) { g.paint({ hex: 0x2b2f33, rough: 0.5 }); g.loft([fr(h - 0.012, 0.004), fr(h + 0.012, 0.004)], { closed: true, flip: true }); } }
  g.paint(C.black); const top = fr(3.6, -0.12), cen: P3 = [0, RD + 3.6, fz + 3.6 * 0.13]; for (let i = 0; i < seg; i++) g.quad(cen, top[(i + 1) % seg], top[i], top[i]);
  if (D) { g.paint(C.steel); for (const z of [-0.5, 0.35]) g.push(0, RD + 3.4, fz + 0.45 + z).lathe([[0.2, 0], [0.2, 0.75], [0.17, 0.76], [0.16, 0.2]], 12).pop(); }
  // --- masts
  const ms = D > 1 ? 10 : 5; g.paint(C.white); g.cyl([0, y1 + 0.18, -9.3], [0, 12.45, -9.1], 0.085, 0.045, ms); g.cyl([0, RD, 15], [0, 12.2, 15.6], 0.1, 0.05, ms);
  if (D) { g.cyl([-1.1, 11.3, -9.17], [1.1, 11.3, -9.17], 0.035, 0.035, 6); g.cyl([-0.9, 11.0, 15.45], [0.9, 11.0, 15.45], 0.035, 0.035, 6); g.box(0, 10.75, -9.45, 0.5, 0.05, 0.55, 0.01); g.paint(C.steel); g.cyl([0, 10.78, -9.6], [0, 10.98, -9.6], 0.1, 0.09, 10);
    g.paint(C.black); g.tube([[0, y1 + 0.18, -8.4], [0, 11.4, -9.2]], 0.012, 3, false, false); }
  const NL = (x: number, y: number, z: number, hex: number, s = 1) => { lights.push([x, y, z, hex, s]); if (D) { g.paint(lamp(hex)); g.cyl([x, y - 0.07, z], [x, y + 0.07, z], 0.05, 0.05, 8); g.paint(C.black); g.cyl([x, y - 0.1, z], [x, y - 0.07, z], 0.065, 0.065, 8); g.cyl([x, y + 0.07, z], [x, y + 0.1, z], 0.065, 0.05, 8); } };
  NL(0, 12.5, -9.1, 0xfff2d8, 1.2); NL(0, 12.25, 15.62, 0xfff2d8, 1.2); NL(2.62, 8.05, -11.2, 0x35d06a, 1); NL(-2.62, 8.05, -11.2, 0xff3524, 1); NL(0, 5.95, 27.0, 0xfff2d8, 0.9);
  if (!D) { g.paint({ hex: 0xf3f0e8 }); for (const s of [-1, 1]) for (const z of [-1.5, 15.5]) { g.box(s * 3.1, 7.85, z, 1.5, 0.8, 4.8, 0.3); g.paint(C.orange); g.box(s * 3.1, 8.3, z, 1.3, 0.25, 4.4, 0.1); g.paint({ hex: 0xf3f0e8 }); }
    // deck side as a light band: reads as the railing from far away
    g.paint({ hex: 0xe8e4da, rough: 0.6 }); const r = upperPlan(0.1); g.skirt(r, UD + 0.75, UD + 1.05); g.skirt(offset([...r], -0.05).reverse(), UD + 0.75, UD + 1.05, true); return; }
  // --- lifeboats in davits, raft canisters, ventilators, lockers, rails
  const lb = lifeboat(D), dv = davit(), cw = cowl(1.15, D);
  for (const s of [-1, 1]) for (const z of [-1.6, 15.2]) { g.at(lb, s * 3.08, RD, z); for (const e of [-1.75, 1.75]) { g.push(s * 3.0, RD, z + e, s > 0 ? 0 : Math.PI); g.append(dv); g.pop(); } }
  for (const s of [-1, 1]) for (const z of [3.4, 5.2, 20.2]) { g.paint(C.white); g.cyl([s * 3.3, RD + 0.52, z - 0.62], [s * 3.3, RD + 0.52, z + 0.62], 0.32, 0.32, D > 1 ? 14 : 7); g.paint({ hex: 0x2b2f33 }); for (const e of [-0.32, 0.32]) g.cyl([s * 3.3, RD + 0.52, z + e - 0.02], [s * 3.3, RD + 0.52, z + e + 0.02], 0.328, 0.328, D > 1 ? 14 : 7, false); g.paint(C.iron); for (const e of [-0.4, 0.4]) g.box(s * 3.3, RD + 0.11, z + e, 0.6, 0.22, 0.07, 0.01); }
  for (const [x, z] of [[1.6, 3.6], [-1.6, 3.6], [1.75, 11.2], [-1.75, 11.2], [2.0, -6.6], [-2.0, -6.6]]) g.at(cw, x, RD, z);
  g.paint(C.white); g.box(0, RD + 0.45, -4.2, 2.6, 0.9, 2.4, 0.05); g.box(0, RD + 0.42, 1.2, 1.9, 0.84, 2.6, 0.05); g.box(0, RD + 0.3, 12.6, 1.5, 0.6, 2.2, 0.05); g.paint({ hex: 0x24343a, rough: 0.12, lit: 0.45 }); for (const s of [-1, 1]) for (let i = 0; i < 3; i++) g.push(s * 0.42, RD + 0.9 - 0.02, 0.35 + i * 0.85, 0, 0, s * -0.16).box(0, 0, 0, 0.7, 0.04, 0.7, 0.01).pop();
  g.paint(C.varnish); g.box(-1.32, RD + 0.45, -4.2, 0.03, 0.75, 0.8, 0.01); g.paint(C.steel); g.box(0, RD + 0.92, -4.2, 2.7, 0.05, 2.5, 0.02);
  const r = roofPlan(0.14), mid = r.length / 2, s1 = r.filter(([x, z]) => x > 0.01 && z > -14 && z < 23.9); void mid;
  for (const s of [1, -1]) rail(g, [[s * r[0][0], RD, r[0][1]] as P3, ...s1.map(([x, z]): P3 => [s * x, RD, z])], { detail: D, bars: 2, cap: false, h: 0.98, gap: 1.8 });
  rail(g, [...s1.slice(-3).map(([x, z]): P3 => [x, RD, z]), ...s1.slice(-3).reverse().map(([x, z]): P3 => [-x, RD, z])], { detail: D, bars: 2, cap: false, h: 0.98, gap: 1.8 });
  // wheelhouse details
  if (D > 1) {
    g.paint(C.steel); for (const s of [-1, 1]) { g.push(s * 1.5, y1 + 0.3, -11.3).cyl([0, 0, 0.18], [0, 0, -0.18], 0.15, 0.2, 12).pop(); g.paint(lamp(0xfff2d8)); g.cyl([s * 1.5, y1 + 0.3, -11.47], [s * 1.5, y1 + 0.3, -11.49], 0.18, 0.18, 12); g.paint(C.steel); g.cyl([s * 1.5, y1 + 0.15, -11.3], [s * 1.5, y1 + 0.3, -11.3], 0.03, 0.03, 6); }
    g.paint(C.brass); g.push(0.9, y1 + 0.25, -10.2).cyl([0, 0, 0], [0, 0.35, 0], 0.03, 0.03, 6).cyl([0, 0.35, 0.05], [0, 0.35, -0.5], 0.03, 0.09, 10).pop();
    // captain's console, wheel, figure space
    const i = g; i.indoor = 0.14; i.paint({ hex: 0x4c3320, rough: 0.4, pat: Pat.Wood, lit: 0.14 }); i.box(0, RD + 0.5, -11.6, 3.0, 1.0, 0.55, 0.03); i.paint({ hex: 0x23282b, rough: 0.5, lit: 0.14 }); i.push(0, RD + 1.04, -11.62, 0, 0.35).box(0, 0, 0, 2.8, 0.06, 0.5, 0.01).pop();
    for (const [x, c] of [[-0.95, 0x2fae8a], [-0.45, 0x3b8bd0], [0.75, 0xe0a030]] as const) { i.paint({ hex: c, rough: 0.2, lit: 0.95 }); i.push(x, RD + 1.09, -11.6, 0, 0.35).box(0, 0, 0, 0.34, 0.012, 0.24, 0).pop(); }
    i.paint({ hex: 0x8f5a30, rough: 0.3, pat: Pat.Wood, lit: 0.14 }); { const c: P3 = [0, RD + 1.06, -11.15], w: P3[] = []; for (let q = 0; q < 20; q++) { const a = q / 20 * Math.PI * 2; w.push([Math.cos(a) * 0.36, c[1] + Math.sin(a) * 0.36, c[2]]); } i.tube(w, 0.025, 6, true); for (let q = 0; q < 8; q++) { const a = q / 8 * Math.PI * 2; i.cyl([Math.cos(a) * 0.05, c[1] + Math.sin(a) * 0.05, c[2]], [Math.cos(a) * 0.47, c[1] + Math.sin(a) * 0.47, c[2]], 0.014, 0.018, 5); } i.paint(C.brass); i.cyl([0, c[1], c[2] - 0.15], [0, c[1], c[2] + 0.04], 0.06, 0.06, 10); }
    i.paint({ hex: 0x7a5a3c, rough: 0.7, pat: Pat.Deck, lit: 0.14 }); i.slab(housePlan(WHEEL_FRONT, WHEEL_AFT, 0.08), RD, RD + 0.02, { bottom: false, side: false }); i.indoor = 0;
    // helmsman's chair
    i.paint({ hex: 0x2d3f4a, rough: 0.7, lit: 0.14 }); i.box(-1.4, RD + 0.62, -10.4, 0.5, 0.1, 0.5, 0.04); i.box(-1.4, RD + 0.98, -10.15, 0.5, 0.65, 0.09, 0.04); i.paint(C.steel); i.cyl([-1.4, RD, -10.4], [-1.4, RD + 0.6, -10.4], 0.05, 0.05, 8);
  }
  const ring = D > 1 ? lifeRing() : lifeRing(0.38, 0.08, 8, 4);
  for (const s of [-1, 1]) g.at(ring, s * 2.6, RD + 0.72, -10.35, Math.PI / 2);
}

function foredeck(g: Geo, D: number) {
  // cambered deck following the sheer
  const zs = [-12.4, -14.2, -16, -17.4, -19, -20.5, -22, -23.5, -25, -26.3, -27.3, -28.1, -28.5], rows = zs.map((z): P3[] => { const y = deckY(z), b = Math.max(0.02, breadth(y, z) - 0.09); return [-1, -0.5, 0, 0.5, 1].map((k): P3 => [k * b, y + 0.05 * (1 - k * k), z]); });
  g.paint(C.teak); g.loft(rows, { flip: true });
  // white waterway along the edge
  const Y = (z: number) => deckY(z) + 0.06, bo = bollard();
  if (D > 1) for (const s of [-1, 1]) { g.at(bo, s * 3.3, Y(-20.4) - 0.02, -20.4, s * -0.32); g.at(bo, s * 1.75, Y(-25) - 0.04, -25, s * -0.6); }
  // windlass
  g.paint(C.iron); g.box(0, Y(-22.6) + 0.09, -22.6, 2.0, 0.18, 1.1, 0.03); for (const s of [-1, 1]) g.box(s * 0.62, Y(-22.6) + 0.5, -22.6, 0.14, 0.75, 0.7, 0.05); g.paint(C.black); g.push(0, Y(-22.6) + 0.62, -22.6, 0, 0, Math.PI / 2).lathe([[0, -1.05], [0.26, -1.05], [0.26, -1.0], [0.16, -0.92], [0.16, -0.76], [0.26, -0.7], [0.08, -0.68], [0.08, -0.35], [0.3, -0.34], [0.2, -0.22], [0.3, -0.1], [0.08, -0.09], [0.08, 0.09], [0.3, 0.1], [0.2, 0.22], [0.3, 0.34], [0.08, 0.35], [0.08, 0.68], [0.26, 0.7], [0.16, 0.76], [0.16, 0.92], [0.26, 1.0], [0.26, 1.05], [0, 1.05]], D > 1 ? 14 : 6).pop();
  g.paint(C.white); g.box(0, Y(-19.6) + 0.25, -19.6, 1.3, 0.5, 1.2, 0.05); g.paint(C.cap); g.box(0, Y(-19.6) + 0.53, -19.6, 1.42, 0.07, 1.32, 0.025);
  if (D > 1) {
    g.paint({ hex: 0x3c4043, rough: 0.55, metal: 0.5 }); for (const s of [-1, 1]) g.tube([[s * 0.22, Y(-22.8) + 0.86, -22.9], [s * 0.3, Y(-23.6) + 0.25, -23.6], [s * 0.5, Y(-24.6) + 0.05, -24.6], [s * 0.8, Y(-25.6) + 0.02, -25.7]], 0.045, 6);
    // coils of rope
    for (const [x, z] of [[2.1, -21.6], [-2.3, -21.3], [-0.9, -26]]) { g.paint(C.rope); for (let k = 0; k < 3; k++) g.push(x, Y(z) + 0.05 + k * 0.075, z).append(torus(0.36 - k * 0.03, 0.045)).pop(); }
    // anchors in the hawse pipes
    for (const s of [-1, 1]) { const y = 2.55, z = -26.1, b = breadth(y, z), dx = breadth(y, z + 0.4) - breadth(y, z - 0.4), a = Math.atan2(0.8, dx) - Math.PI / 2; g.push(s * (b + 0.02), y, z, s * (Math.PI / 2 + a)); g.paint(C.black); g.push(0, 0, 0, 0, Math.PI / 2).append(torus(0.24, 0.06, 16, 6, C.steel)).pop(); g.box(0, -0.35, 0.06, 0.1, 0.95, 0.1, 0.03); g.push(0, -0.8, 0.09).box(0, 0, 0, 0.75, 0.16, 0.14, 0.05).pop(); for (const e of [-1, 1]) g.push(e * 0.36, -0.58, 0.12, 0, 0, e * -0.2).box(0, 0, 0, 0.14, 0.5, 0.07, 0.03).pop(); g.pop(); }
    // fairleads on the bulwark cap
    g.paint(C.steel); for (const s of [-1, 1]) for (const z of [-19.6, -24]) { const y = bulwarkTop(z) + 0.1, b = breadth(y, z); g.box(s * (b - 0.05), y, z, 0.16, 0.09, 0.42, 0.03); for (const e of [-0.14, 0.14]) g.cyl([s * (b - 0.05), y, z + e], [s * (b - 0.05), y + 0.12, z + e], 0.05, 0.05, 8); }
  }
  g.paint(C.white); g.cyl([0, Y(-28), -27.9], [0, 7.4, -28.5], 0.045, 0.03, 8);
}
export function torus(R: number, r: number, seg = 16, side = 6, p: Paint = C.rope): Geo { // lies flat in xz
  const g = new Geo(), rows: P3[][] = []; for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, row: P3[] = []; for (let j = 0; j < side; j++) { const b = j / side * Math.PI * 2, k = R + Math.cos(b) * r; row.push([Math.cos(a) * k, Math.sin(b) * r, Math.sin(a) * k]); } rows.push(row); }
  g.paint(p); g.loft(rows, { closed: true, flip: true }); return g;
}

function sternDeck(g: Geo, D: number, seats: Seat[]) {
  // main deck aft, under the upper deck
  const z0 = MAIN_AFT - 0.2, side: P2[] = []; for (let i = 0; i <= 10; i++) { const z = lerp(z0, 28.3, 1 - Math.pow(1 - i / 10, 1.6)); side.push([Math.max(0.05, breadth(MD, z) - 0.09), z]); }
  g.paint({ ...C.teak, lit: 0.07 }); g.slab([...side, ...[...side].reverse().map(([x, z]): P2 => [-x, z])], MD - 0.1, MD + 0.005, { bottom: false, side: false });
  g.paint(C.white); for (const s of [-1, 1]) for (const [x, z] of [[4.7, 22.6], [4.35, 25.2], [2.6, 26.7]]) g.cyl([s * x, MD, z], [s * x, MC, z], 0.06, 0.06, D > 1 ? 10 : 5, false);
  if (D > 1) { const bo = bollard(); for (const s of [-1, 1]) g.at(bo, s * 4.0, MD, 24, s * 0.12); g.paint(C.rope); g.push(2.2, MD + 0.06, 26.2).append(torus(0.4, 0.05)).pop(); g.push(2.2, MD + 0.15, 26.2).append(torus(0.36, 0.05)).pop();
    g.paint({ ...C.varnish, lit: 0.07 }); g.box(0, MD + 0.3, 22.0, 2.0, 0.6, 0.6, 0.03); g.paint({ ...C.white, lit: 0.07 }); g.box(0, MD + 0.63, 22.0, 2.1, 0.05, 0.7, 0.02);
    for (const s of [-1, 1]) { g.paint({ hex: 0xb8322a, rough: 0.5, lit: 0.07 }); g.box(s * 5.0, MD + 1.2, MAIN_AFT + 0.12, 0.5, 0.7, 0.18, 0.03); } }
  // upper open deck aft: canopy posts and rows of benches
  g.paint({ ...C.white, lit: 0.07 }); for (const s of [-1, 1]) for (const z of [18.2, 21, 23.6]) g.cyl([s * 3.75, UD, z], [s * 3.75, UC, z], 0.05, 0.05, D > 1 ? 10 : 5, false);
  const b = bench(3.0, 0.07, D);
  for (const [z, h] of [[17.6, Math.PI], [19.5, 0], [19.98, Math.PI], [21.9, 0], [22.38, Math.PI]] as const) for (const s of [-1, 1]) { g.at(b, s * 2.05, UD, z, -h); for (const k of [-1.1, -0.4, 0.35, 1.05]) seats.push({ x: s * 2.05 + k, y: UD, z, h, sit: true, out: true }); }
}

function promenade(g: Geo, D: number, seats: Seat[], lights: FerryModel['lights']) {
  // side benches look out over the water; z = 9 is the traveller's
  const b = bench(1.9, 0.07, D), ring = D > 1 ? lifeRing() : lifeRing(0.38, 0.08, 8, 4);
  for (const s of [-1, 1]) for (const z of [-7.8, -5.4, -3, -0.6, 1.8, 4.2, 9, 11.4, 13.8]) { const h = s * Math.PI / 2; g.at(b, s * 4.35, UD, z, -h); if (s > 0 && z === 9) continue; for (const k of [-0.62, 0, 0.62]) seats.push({ x: s * 4.35, y: UD, z: z + k, h, sit: true, out: true }); }
  for (const s of [-1, 1]) { g.at(b, s * 1.9, UD, -15.2, 0); for (const k of [-0.62, 0, 0.62]) seats.push({ x: s * 1.9 + k, y: UD, z: -15.2, h: 0, sit: true, out: true }); }
  for (const [x, z, h] of [[5.05, -10.2, 1.4], [5.05, 2.9, 1.7], [-5.05, -4.2, -1.5], [-5.05, 7.4, -1.6], [-5.0, 12.4, -1.4], [0.6, -17.9, 0.2], [-1.4, -17.6, -0.3], [2.2, 25.7, 3.0], [-1.1, 26.1, 3.3], [4.95, 16.2, 1.7]]) seats.push({ x, y: UD, z, h, sit: false, out: true });
  // guard rail all round the upper deck: a closed bulwark forward, open bars from the saloon front aft
  const o = upperPlan(0.13), half = o.filter(([x, z], i) => i <= o.length / 2 && x >= -1e-6 && z < 28), fwd = half.filter(([, z]) => z <= -12), aft = half.filter(([, z]) => z >= -12);
  const F: P2[] = [...[...fwd].reverse().map(([x, z]): P2 => [-x, z]), ...fwd.slice(1)];
  g.paint(C.white); g.skirt(F, UD, UD + 1.02, false); g.skirt([...inset3(F, 0.07)].reverse(), UD, UD + 1.02, false); g.paint(C.trim); g.skirt(offOpen(F, 0.008), UD + 0.62, UD + 0.7, false);
  { g.paint(C.cap); const y = UD + 1.02, rows = ([[0.04, 0], [0.04, 0.035], [0.02, 0.055], [-0.09, 0.055], [-0.11, 0.035], [-0.11, 0]] as const).map(([d, h]) => offOpen(F, d).map(([x, z]): P3 => [x, y + h, z])); rows.push(rows[0]); g.loft(rows); }
  // a little lower along the benches, with a gap between the posts at the traveller's seat (z = 9)
  const run = aft.filter(([, z]) => z <= 17.01), end = aft.filter(([, z]) => z >= 16.99); for (const s of [1, -1]) { rail(g, run.map(([x, z]): P3 => [s * x, UD, z]), { detail: D, h: 0.93, spans: 20, bars: 3 }); rail(g, end.map(([x, z]): P3 => [s * x, UD, z]), { detail: D, h: 0.93, bars: 3 }); }
  // life rings and lamps, clear of the traveller's view
  for (const s of [-1, 1]) { for (const z of [-9.6, -1.7, 4.2 + 1.6, 15.2]) { if (z > 4 && z < 14) continue; g.at(ring, s * 5.42, UD + 0.55, z, Math.PI / 2); } }
  for (const s of [-1, 1]) for (const z of [-9.4, -5.45, -1.6, 2.3, 7.6, 10.4, 14.4]) { g.paint({ ...C.brass, lit: 0 }); g.box(s * 3.9, 6.84, z, 0.09, 0.13, 0.2, 0.02); g.paint(lamp()); g.sphere(s * 3.97, 6.82, z, 0.065, D > 1 ? 8 : 4); lights.push([s * 4.02, 6.82, z, 0xffcf8a, 0.55]); }
  // small lights along the edge of the roof
  const r = roofPlan(-0.07); for (let i = 0; i < r.length; i++) { const a = r[i], c = r[(i + 1) % r.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.max(1, Math.round(L / 1.9)); for (let k = 0; k < n; k++) { const x = lerp(a[0], c[0], k / n), z = lerp(a[1], c[1], k / n); g.paint(lamp(0xffe2ae)); g.box(x, UC - 0.03, z, 0.07, 0.09, 0.07, 0.02); if ((k + i) % 2 === 0) lights.push([x, UC - 0.03, z, 0xffd596, 0.3]); } }
}
const offOpen = (r: readonly P2[], d: number): P2[] => r.map((_, i) => { const a = r[Math.max(0, i - 1)], b = r[Math.min(r.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [r[i][0] + dz / l * d, r[i][1] - dx / l * d]; });
const inset3 = (r: readonly P2[], d: number) => offOpen(r, -d);

function rigging(g: Geo, D: number) {
  // dressing lines from stem to stern with plain pennants
  const P: P3[] = [[0, 7.35, -28.48], [0, 12.3, -9.1], [0, 12.05, 15.58], [0, 8.2, 26.9]], cols: Paint[] = [{ hex: 0xffffff, tint: 1 }, { hex: 0xf6f1e6 }, { hex: 0xd8452e }, { hex: 0xf0c24a }, { hex: 0x1f9e9a }];
  let q = 0;
  for (let i = 0; i < 3; i++) {
    const a = P[i], b = P[i + 1], L = Math.hypot(b[1] - a[1], b[2] - a[2]), sag = L * 0.045, n = Math.round(L / 0.62), at = (t: number): P3 => [0, lerp(a[1], b[1], t) - sag * 4 * t * (1 - t), lerp(a[2], b[2], t)];
    g.paint(C.rope); const line: P3[] = []; for (let k = 0; k <= 10; k++) line.push(at(k / 10)); g.tube(line, 0.012, 3, false, false);
    for (let k = 1; k < n; k++) { const p = at((k - 0.36) / n), r = at((k + 0.36) / n), c = cols[q++ % cols.length], d: P3 = [0.05 * Math.sin(k * 2.1), (p[1] + r[1]) / 2 - 0.52, (p[2] + r[2]) / 2 + 0.06]; g.paint({ ...c, rough: 0.9, pat: Pat.Canvas }); g.quad(p, d, r, r, true); }
  }
  g.paint(C.white); g.cyl([0, UD, 26.95], [0, 8.4, 27.35], 0.035, 0.022, 6); // ensign staff
  { const at = (u: number, v: number): P3 => { const w = Math.sin(u * 7.5 + v * 0.8) * 0.13 * u; return [w, 8.3 - v * 1.05 - u * u * 0.28, 27.33 - v * 0.04 + u * 1.7 * (u > 0.99 ? 1 - 0.16 * (1 - Math.abs(v - 0.5) * 2) : 1)]; }, N = D > 1 ? 14 : 5;
    for (const [v0, v1, p] of [[0, 0.3, { hex: 0xffffff, tint: 1 }], [0.3, 0.7, { hex: 0xf6f1e6 }], [0.7, 1, { hex: 0xffffff, tint: 1 }]] as [number, number, Paint][]) { g.paint({ ...p, rough: 0.9, pat: Pat.Canvas }); const rows = [v0, (v0 + v1) / 2, v1].map((v) => Array.from({ length: N + 1 }, (_, i) => at(i / N, v))); g.loft(rows); g.loft(rows, { flip: true }); } }
  if (D > 1) { g.paint(C.steel); for (const s of [-1, 1]) { g.tube([[s * 1.05, 11.3, -9.17], [s * 2.3, 9.8, -8.6]], 0.01, 3, false, false); g.tube([[s * 0.05, 11.8, 15.5], [s * 3.4, RD, 12.6]], 0.012, 3, false, false); g.tube([[s * 0.05, 11.8, 15.5], [s * 3.4, RD, 18.6]], 0.012, 3, false, false); } }
}

// --- interior --------------------------------------------------------------------------------
function stairs(g: Geo) {
  const { x0, x1, z0, z1, n } = STAIR, rise = (UD - MD) / n, run = (z1 - z0) / n, xm = (x0 + x1) / 2, w = x1 - x0;
  for (let i = 0; i < n; i++) { const y = MD + rise * (i + 1), z = z0 + run * (i + 0.5); g.paint({ hex: 0x9c6b42, rough: 0.6, pat: Pat.Wood }); g.box(xm, y - 0.02, z, w - 0.06, 0.04, run + 0.03, 0.01); g.paint(C.brass); g.box(xm, y - 0.004, z - run / 2 - 0.008, w - 0.1, 0.014, 0.035, 0.004); g.paint({ hex: 0xe9dfc9, rough: 0.6, lit: 0.36 }); g.box(xm, y - rise / 2 - 0.02, z - run / 2 + 0.02, w - 0.08, rise - 0.03, 0.015); }
  const sl = Math.atan2(UD - MD, z1 - z0), L = Math.hypot(UD - MD, z1 - z0);
  for (const x of [x0, x1]) { g.paint({ hex: 0x7a4a28, rough: 0.4, pat: Pat.Wood, lit: 0.36 }); g.push(x, (MD + UD) / 2 + 0.02, (z0 + z1) / 2, 0, -sl).box(0, 0, 0, 0.05, 0.3, L + 0.1, 0.012).pop();
    g.paint(C.brass); g.tube([[x, MD + 0.02, z0 - 0.15], [x, MD + 0.95, z0 - 0.15], [x, UD + 0.75, z1 - 0.1], [x, UD + 0.95, z1 + 0.05]], 0.024, 7); for (let i = 1; i < 5; i++) { const t = i / 5; g.cyl([x, lerp(MD, UD, t) + 0.1, lerp(z0, z1, t)], [x, lerp(MD, UD, t) + 0.86, lerp(z0, z1, t)], 0.014, 0.014, 6, false); } }
  // guard round the opening upstairs
  g.indoor = 0.36; rail(g, [[x0 - 0.1, UD, z1], [x0 - 0.1, UD, z0 + 0.3], [x1 + 0.1, UD, z0 + 0.3], [x1 + 0.1, UD, z1]], { detail: 2, h: 0.95, gap: 1.1 });
}
function saloonShell(g: Geo, front: P2[], aft: number, y0: number, sill: number, floor: Paint, hole?: P2[], cut: [number, number][] = [], hw = 5.5, thick = 0.1) {
  const inner = housePlan(front, aft, thick + 0.005); g.paint(floor); g.slab(inner, y0, y0 + 0.012, { bottom: false, side: false, holes: hole ? [hole] : [] });
  // wainscot and dado rail; runs broken at the doors
  const w = inset(housePlan(front, aft), thick + 0.012), band = (pts: P2[]) => { const r = [...pts].reverse(); g.paint({ hex: 0xa8794f, rough: 0.42, pat: Pat.Panel }); g.skirt(r, y0 + 0.12, sill - 0.1, false, false); g.paint({ hex: 0x7a4a28, rough: 0.4, pat: Pat.Wood }); g.skirt(offOpen(r, 0.012), y0, y0 + 0.13, false, false); const t = offOpen(r, 0.035); g.skirt(t, sill - 0.12, sill - 0.05, false, false); for (let i = 0; i < r.length - 1; i++) g.quad([r[i][0], sill - 0.05, r[i][1]], [t[i][0], sill - 0.05, t[i][1]], [t[i + 1][0], sill - 0.05, t[i + 1][1]], [r[i + 1][0], sill - 0.05, r[i + 1][1]], true); };
  const f = front.length, port = w.slice(w.length - f), star = w.slice(0, f), zs = [star[f - 1][1], ...cut.flat(), aft - thick - 0.012], x = hw - thick - 0.012; void port;
  const fr: P2[] = [...star.map(([a, b]): P2 => [-a, b]).reverse(), ...star]; band(fr);
  for (let i = 0; i < zs.length; i += 2) { band([[x, zs[i]], [x, zs[i + 1]]]); band([[-x, zs[i + 1]], [-x, zs[i]]]); }
}
function ceilingLamps(g: Geo, xs: number[], zs: number[], y: number) { for (const x of xs) for (const z of zs) { g.paint(C.brass); g.push(x, y - 0.05, z).lathe([[0.2, 0], [0.2, 0.05]], 14).pop(); g.paint(lamp(0xffe3b5)); g.push(x, y - 0.13, z).lathe([[0, 0], [0.1, 0.012], [0.16, 0.05], [0.18, 0.09]], 14).pop(); } }

function mainInterior(g: Geo, seats: Seat[]) {
  const S = (x: number, z: number, h: number, sit = true) => seats.push({ x, y: MD, z, h, sit, out: false });
  saloonShell(g, MAIN_FRONT, MAIN_AFT, MD, 2.62, { hex: 0xb08a63, rough: 0.5, pat: Pat.Deck }, undefined, [[DOOR.z - 1.72, DOOR.z + 1.72]]);
  g.paint({ hex: 0xd8cbb3, rough: 0.35, pat: Pat.Tile }); g.box(0, MD + 0.012, -2, 10.7, 0.012, 4.6); g.paint({ hex: 0x5b6b62, rough: 0.9, pat: Pat.Canvas }); for (const s of [-1, 1]) g.box(s * 4.5, MD + 0.022, -2, 1.3, 0.014, 3.0, 0.005);
  stairs(g);
  // rows of benches
  const b = bench(3.5, 0.4); b.indoor = 0.4;
  const rows: [number, number][] = [[-14.0, Math.PI], [-12.1, 0], [-11.62, Math.PI], [-9.72, 0], [-9.24, Math.PI], [-7.34, 0], [10.4, Math.PI], [12.3, 0], [12.78, Math.PI], [14.68, 0], [15.16, Math.PI], [17.06, 0], [17.54, Math.PI], [19.44, 0]];
  for (const [z, h] of rows) for (const s of [-1, 1]) { const x = s * (z < -13 ? 2.75 : 3.1); g.at(b, x, MD, z, -h); for (const k of [-1.35, -0.65, 0.05, 0.75, 1.35]) S(x + k, z, h); }
  const lb = bench(2.4, 0.4); for (const s of [-1, 1]) for (const z of [3.4, 6.2, 8.4 + 0.1]) { if (s < 0 && z < 7) continue; g.at(lb, s * 4.95, MD, z, s * Math.PI / 2); for (const k of [-0.75, 0, 0.75]) S(s * 4.95, z + k, -s * Math.PI / 2); }
  // engine casing through both decks, panelled
  casing(g, MD, MC);
  // tea and coffee counter on the port side of the hall
  const cz = 4.3, cx = -2.6; g.paint({ hex: 0x7a4a28, rough: 0.38, pat: Pat.Panel }); g.box(cx, MD + 0.52, cz, 4.2, 1.0, 0.6, 0.02); g.paint({ hex: 0xffffff, rough: 0.4, tint: 1 }); g.box(cx, MD + 0.16, cz - 0.31, 4.1, 0.16, 0.02); g.paint({ hex: 0xe8e2d8, rough: 0.15, pat: Pat.Marble }); g.box(cx, MD + 1.05, cz - 0.03, 4.36, 0.06, 0.78, 0.015);
  g.paint({ hex: 0x7a4a28, rough: 0.38, pat: Pat.Panel }); g.box(cx, (MD + MC) / 2, 6.45, 4.2, MC - MD, 0.1); g.paint(C.varnish); for (const y of [2.75, 3.15, 3.55]) g.box(cx, y, 6.25, 3.9, 0.035, 0.28, 0.01); g.box(cx, MD + 0.45, 6.15, 4.0, 0.9, 0.5, 0.02);
  // samovar-like urns, glasses, cups, jars, pastries under glass
  for (const x of [-3.9, -3.35]) { g.paint({ hex: 0xc9ccce, rough: 0.18, metal: 0.95, lit: 0.36 }); g.push(x, MD + 1.08, cz + 0.05).lathe([[0.14, 0], [0.14, 0.05], [0.08, 0.08], [0.17, 0.16], [0.19, 0.3], [0.17, 0.46], [0.09, 0.52], [0.1, 0.6], [0.04, 0.64], [0, 0.65]], 16).pop(); g.paint(C.brass); g.cyl([x, MD + 1.27, cz - 0.12], [x, MD + 1.24, cz - 0.24], 0.014, 0.014, 6); g.box(x, MD + 1.29, cz - 0.2, 0.05, 0.05, 0.02, 0.006); }
  for (let i = 0; i < 12; i++) { const x = -2.9 + (i % 6) * 0.11, z = cz - 0.1 + Math.floor(i / 6) * 0.13; g.paint({ hex: 0xb5441e, rough: 0.12, lit: 0.4 }); g.push(x, MD + 1.085, z).lathe([[0.024, 0], [0.019, 0.035], [0.027, 0.08], [0, 0.08]], 8).pop(); g.paint({ hex: 0xf4f0e8, rough: 0.3 }); g.push(x, MD + 1.08, z).lathe([[0, 0.004], [0.048, 0.008], [0.05, 0]], 8).pop(); }
  g.paint(C.brass); g.box(-1.35, MD + 1.11, cz, 1.25, 0.05, 0.52, 0.01); for (let i = 0; i < 10; i++) { g.paint({ hex: [0xc98b3e, 0xb06a2c, 0xd9a95e][i % 3], rough: 0.7 }); g.push(-1.85 + (i % 5) * 0.25, MD + 1.17, cz - 0.12 + Math.floor(i / 5) * 0.24, i * 0.7).append(torus(0.055, 0.032, 10, 6, { hex: [0xc98b3e, 0xb06a2c, 0xd9a95e][i % 3], rough: 0.7, lit: 0.4 })).pop(); }
  g.paint(C.brass); for (const x of [-1.96, -0.74]) for (const z of [cz - 0.24, cz + 0.24]) g.cyl([x, MD + 1.12, z], [x, MD + 1.5, z], 0.012, 0.012, 5); g.box(-1.35, MD + 1.51, cz, 1.26, 0.02, 0.52, 0.006);
  for (let i = 0; i < 33; i++) { const y = [2.77, 3.17, 3.57][i % 3], x = -4.4 + Math.floor(i / 3) * 0.35, c = [0xd8452e, 0xf0ece0, 0x1f9e9a, 0xe0a83c, 0x5a3a22, 0x3f6d4e][(i * 7) % 6]; g.paint({ hex: c, rough: 0.3 }); if (i % 4 === 1) for (let k = 0; k < 3; k++) g.push(x + k * 0.1 - 0.1, y, 6.24).lathe([[0.03, 0], [0.04, 0.09], [0, 0.09]], 8).pop(); else g.push(x, y, 6.24).lathe([[0.07, 0], [0.075, 0.02], [0.075, 0.17], [0.05, 0.2], [0.05, 0.24], [0, 0.24]], 10).pop(); }
  S(-2.4, 5.35, 0, false); // the person behind the counter
  // hanging lamps over the counter
  for (const x of [-3.9, -2.6, -1.3]) { g.paint(C.black); g.cyl([x, MC, cz], [x, 3.75, cz], 0.008, 0.008, 4, false); g.paint(C.brass); g.push(x, 3.5, cz).lathe([[0.19, 0], [0.16, 0.12], [0.05, 0.22], [0.02, 0.26]], 14).pop(); g.paint(lamp(0xffd79a)); g.push(x, 3.5, cz).lathe([[0, 0.015], [0.18, 0.02]], 12).pop(); }
  // small round tables by the windows
  for (const [x, z] of [[-4.4, 1.9]] as const) { g.paint(C.iron); g.push(x, MD, z).lathe([[0.22, 0], [0.22, 0.02], [0.03, 0.05], [0.03, 0.7]], 12).pop(); g.paint({ hex: 0xe8e2d8, rough: 0.15, pat: Pat.Marble }); g.push(x, MD + 0.7, z).lathe([[0, 0], [0.34, 0], [0.35, 0.015], [0.34, 0.035], [0, 0.035]], 20).pop(); }
  pillars(g, [[0.7, -5], [-0.7, -5], [0.75, 10], [-0.75, 10], [0.75, 14.9], [-0.75, 14.9], [0.75, 19.9], [-0.75, 19.9], [0.7, -10.7], [-0.7, -10.7]], MD, MC);
  ceilingLamps(g, [-3, 0, 3], [-14, -11.6, -9.2, -6.8, -3.4, -0.6, 9.8, 12.2, 14.6, 17, 19.6], MC); ceilingLamps(g, [3.6], [2, 5, 7.6], MC);
  // ceiling beams give the long room a rhythm
  g.paint({ hex: 0xe6dbc2, rough: 0.6 }); for (const z of [-12.8, -10.4, -8, -5.4, 0.1, 11, 13.4, 15.8, 18.2, 20.6]) g.box(0, MC - 0.06, z, 10.6, 0.12, 0.12, 0.015);
  // life jacket lockers and framed charts
  g.paint({ hex: 0xe0622a, rough: 0.6 }); for (const s of [-1, 1]) g.box(s * 0.0 + s * 1.3, MD + 0.25, -15.9, 1.6, 0.5, 0.45, 0.03);
  for (const [x, z, ry] of [[-0.6, 6.62 - 0.03, 0]] as const) { g.push(x, 3.0, z, ry); g.pop(); }
}
function casing(g: Geo, y0: number, y1: number) {
  const x = 1.15, z0 = 6.6, z1 = 9.7; g.paint({ hex: 0xa8794f, rough: 0.4, pat: Pat.Panel }); g.box(0, (y0 + y1) / 2, (z0 + z1) / 2, x * 2, y1 - y0, z1 - z0, 0.02); g.paint({ hex: 0x6f4324, rough: 0.4, pat: Pat.Wood }); g.box(0, y0 + 0.07, (z0 + z1) / 2, x * 2 + 0.05, 0.14, z1 - z0 + 0.05, 0.015); g.box(0, y1 - 0.05, (z0 + z1) / 2, x * 2 + 0.06, 0.1, z1 - z0 + 0.06, 0.015);
  // framed chart of an imaginary bay on the forward and aft face
  for (const [z, s] of [[z0 - 0.02, -1], [z1 + 0.02, 1]] as const) { g.paint(C.brass); g.box(0, y0 + 1.6, z, 1.5, 1.0, 0.04, 0.012); g.paint({ hex: 0xbfd6d3, rough: 0.35 }); g.box(0, y0 + 1.6, z + s * 0.013, 1.38, 0.88, 0.03); g.paint({ hex: 0xe6d3a4, rough: 0.5 }); for (const [a, b, r, q] of [[-0.45, 0.22, 0.28, 0.2], [0.4, -0.2, 0.32, 0.22], [0.1, 0.32, 0.14, 0.09]]) g.push(a, y0 + 1.6 + b, z + s * 0.03).push(0, 0, 0, 0, Math.PI / 2 * s).lathe([[r, 0], [r * 0.98, 0.003], [0, 0.003]], 12, 1, q / r).pop().pop(); g.paint(C.trim); g.tube([[-0.3, y0 + 1.5, z + s * 0.035], [0, y0 + 1.72, z + s * 0.035], [0.25, y0 + 1.55, z + s * 0.035]], 0.009, 4); }
}
function pillars(g: Geo, at: [number, number][], y0: number, y1: number) { for (const [x, z] of at) { g.paint({ hex: 0xf1ead9, rough: 0.4 }); g.push(x, y0, z).lathe([[0.1, 0], [0.1, 0.06], [0.055, 0.1], [0.055, y1 - y0 - 0.12], [0.1, y1 - y0 - 0.04], [0.1, y1 - y0]], 10).pop(); g.paint(C.brass); g.push(x, y0 + 1.15, z).lathe([[0.066, 0], [0.066, 0.12]], 10).pop(); } }

function upperInterior(g: Geo, seats: Seat[]) {
  const hole: P2[] = [[STAIR.x0 - 0.06, STAIR.z0 + 0.35], [STAIR.x1 + 0.06, STAIR.z0 + 0.35], [STAIR.x1 + 0.06, STAIR.z1], [STAIR.x0 - 0.06, STAIR.z1]];
  saloonShell(g, UPPER_FRONT, UPPER_AFT, UD, 5.6, { hex: 0xa88058, rough: 0.5, pat: Pat.Deck }, hole, [[5.38, 6.62]], 3.85, 0.09);
  const b = bench(2.5, 0.4); const S = (x: number, z: number, h: number, sit = true) => seats.push({ x, y: UD, z, h, sit, out: false });
  for (const [z, h] of [[-10.0, Math.PI], [-8.1, 0], [-7.62, Math.PI], [-5.72, 0], [-5.24, Math.PI], [-3.34, 0], [-2.86, Math.PI], [-0.96, 0], [10.6, Math.PI], [12.5, 0], [12.98, Math.PI], [14.88, 0]] as const) for (const s of [-1, 1]) { g.at(b, s * 2.3, UD, z, -h); for (const k of [-0.85, 0, 0.85]) S(s * 2.3 + k, z, h); }
  const lb = bench(2.4, 0.4); for (const z of [1.8, 4.4]) { g.at(lb, -3.3, UD, z, -Math.PI / 2); for (const k of [-0.75, 0, 0.75]) S(-3.3, z + k, Math.PI / 2); }
  casing(g, UD, UC); pillars(g, [[0.8, -8], [-0.8, -8], [0.8, -3.1], [-0.8, -3.1], [0.8, 12.7], [-0.8, 12.7]], UD, UC);
  ceilingLamps(g, [-2.2, 2.2], [-9, -6.7, -4.4, -2.1, 0.2, 2.6, 5.4, 11.4, 13.8], UC);
  g.paint({ hex: 0xe6dbc2, rough: 0.6 }); for (const z of [-10.3, -8, -5.5, -3.1, -0.7, 1.5, 6.2, 10.2, 12.7, 15.1]) g.box(0, UC - 0.05, z, 7.5, 0.1, 0.1, 0.012);
}

// --- moving parts ------------------------------------------------------------------------------
/** one leaf of a boarding port, 1.62 m wide, centred on its middle, outside = +x */
export function doorLeaf(): Geo {
  const g = new Geo(); g.indoor = 0.05; const h = DOOR.y1 - DOOR.y0 + 0.06; g.paint(C.white); wall(g, null, [0.03, -0.81], [0.03, 0.81], -h / 2, h / 2, [{ u0: 0.42, u1: 1.2, y0: 0.1, y1: 0.86, r: 0.16 }], { out: C.white, in: C.white, frame: C.varnish, thick: 0.06, detail: 2 });
  g.paint({ hex: 0x24343a, rough: 0.08, lit: 0.3 }); g.box(0, 0.48, 0, 0.012, 0.78, 0.8);
  g.paint(C.trim); g.box(0.034, -0.5, 0, 0.01, 0.08, 1.62); g.paint(C.white); for (const z of [-0.8, 0.8]) g.box(0, 0, z, 0.06, h, 0.03); g.paint(C.brass); g.box(0.05, -0.12, -0.62, 0.03, 0.26, 0.04, 0.01); g.paint(C.steel); g.box(0, h / 2 + 0.03, 0, 0.05, 0.05, 1.6, 0.01);
  return g;
}
/** hinged gangway, hinge at the origin along z, lies towards +x when open */
export function gangway(): Geo {
  const g = new Geo(); const L = 1.75, w = 2.5; g.paint({ hex: 0x9aa0a2, rough: 0.55, metal: 0.4, pat: Pat.Steel }); g.box(L / 2 + 0.03, 0.03, 0, L, 0.05, w, 0.015); g.paint({ hex: 0xf0b92e, rough: 0.6 }); g.box(L - 0.02, 0.06, 0, 0.1, 0.012, w - 0.04); g.box(0.1, 0.06, 0, 0.06, 0.012, w - 0.04);
  g.paint(C.white); g.box(L / 2 + 0.03, -0.01, 0, L - 0.02, 0.04, w - 0.02, 0.015); g.paint(C.trim); g.box(0.7, -0.032, 0, 0.09, 0.012, w - 0.02); g.paint({ hex: 0xd9d4c6, rough: 0.5 }); for (const z of [-0.95, -0.32, 0.32, 0.95]) g.box(L / 2 + 0.03, -0.045, z, L - 0.16, 0.05, 0.06, 0.012);
  g.paint(C.black); for (let i = 1; i < 8; i++) g.box(0.14 + i * 0.2, 0.06, 0, 0.025, 0.014, w - 0.2); g.paint(C.steel); g.cyl([0, 0.02, -w / 2], [0, 0.02, w / 2], 0.05, 0.05, 8); for (const s of [-1, 1]) g.box(L / 2, 0.09, s * (w / 2 - 0.03), L - 0.1, 0.09, 0.04, 0.01);
  return g;
}
/** radar scanner, turns about y */
export function radarArm(): Geo { const g = new Geo(); g.paint({ hex: 0xe9e6de, rough: 0.4 }); g.box(0, 0.06, 0, 1.5, 0.12, 0.14, 0.04); g.paint({ hex: 0x33383b }); g.box(0, 0.06, -0.075, 1.4, 0.07, 0.01); return g; }
export { C as FERRY_PAINT, smooth };
