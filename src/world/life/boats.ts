/**
 * Ambient water traffic: small ferries, fishing boats, motor and sailing yachts, canal and river tour boats, longboats,
 * lateen sailers, rowing boats and a cargo ship for wide water. All generic designs.
 *
 *   const boats = new Boats({ loops: [{ path, water: 'sea' }], moored: [{ x, z, heading, kind: 'fishing' }], country: 'GR', seed: 7 });
 *   scene.add(boats.object); boats.update(frame);           // frame = FrameInfo
 *   boats.set(key, loops, moored); boats.drop(key);         // or in groups that come and go, e.g. per block
 *
 * Every kind is one instanced mesh per level of detail, all wakes are one draw call, all lights another.
 */
import * as THREE from 'three';
import '../../core/env';
import { G } from '../../core/env';
import { clamp, damp, lerp, rng, smooth, type PathPoint, type Polyline3 } from '../../core/math';
import type { FrameInfo, WorldPart } from '../layer';
import { Geo, Pat, glowMaterial, instancedTint, lifeRing, marineMaterial, wakeGrid, wakeMaterial, type P2, type P3, type Paint } from './marine-kit';

export type BoatKind = 'shuttle' | 'fishing' | 'yacht' | 'sail' | 'tour' | 'cargo' | 'longboat' | 'lateen' | 'row';
export type Water = 'sea' | 'wide' /* straits, bays: also cargo ships */ | 'river' | 'canal';
/** closed route (first point = last point) on the water surface; count defaults to a density that suits the length */
export interface BoatLoop { path: Polyline3; water: Water; count?: number; mix?: Partial<Record<BoatKind, number>>; speed?: number; /** metres a boat may leave the path sideways; default by kind of water */ room?: number }
export interface MooredBoat { x: number; z: number; y?: number; heading: number; kind?: BoatKind }

// ---------------------------------------------------------------------------------------
// Models. Front -Z, waterline y = 0. d = 1 near, 0 far
// ---------------------------------------------------------------------------------------
const W: Record<string, Paint> = {
  white: { hex: 0xf2efe7, rough: 0.35 }, cream: { hex: 0xe9ddc2, rough: 0.5 }, tintA: { hex: 0xffffff, rough: 0.4, tint: 1 }, tintB: { hex: 0xffffff, rough: 0.6, tint: 2 }, red: { hex: 0x7a2c22, rough: 0.7 }, dark: { hex: 0x24282c, rough: 0.6 },
  teak: { hex: 0xb58e62, rough: 0.75, pat: Pat.Deck }, wood: { hex: 0x8a5a34, rough: 0.5, pat: Pat.Wood }, tarWood: { hex: 0x5a3b25, rough: 0.6, pat: Pat.Wood }, glass: { hex: 0x1c2f38, rough: 0.08, pat: Pat.Window }, steel: { hex: 0xb9bec0, rough: 0.3, metal: 0.7 }, sail: { hex: 0xf4efe2, rough: 0.9, pat: Pat.Canvas }, rope: { hex: 0xcdb98d, rough: 0.95 }, orange: { hex: 0xe0622a, rough: 0.7 }, deck: { hex: 0xc9c4b6, rough: 0.8 }, grey: { hex: 0x8b9298, rough: 0.6 },
};
interface HullO { L: number; B: number; fb: number /* freeboard amidships */; bow: number /* extra height at the bow */; stern: number; tail: number /* breadth at the stern 0..1 */; rake: number; draft?: number; fine?: number; n: number; side: Paint; bottom?: Paint; stripe?: Paint; cap?: Paint; deckY: number; deck: Paint; well?: boolean }
interface HullF { half(z: number, f?: number): number; top(z: number): number }
/** displacement hull as stacked plan curves; f = 0 waterline .. 1 gunwale */
function hull(g: Geo, o: HullO): HullF {
  const { L, B, n } = o, zs = L / 2, top = (z: number) => { const u = z / (L / 2); return o.fb + (u < 0 ? o.bow * u * u : o.stern * u * u); };
  const zb = (f: number) => -L / 2 + o.rake * (1 - f), fine = o.fine ?? 1;
  const half = (z: number, f = 1) => { const m = -L * 0.08, u = clamp((m - z) / (m - zb(f)), 0, 1), v = clamp((z - L * 0.05) / (zs - L * 0.05), 0, 1); return B / 2 * lerp(0.86, 1, f) * Math.pow(1 - Math.pow(u, lerp(1.7, 2.1, f)), lerp(1.05, 0.72, f) * fine) * (1 - (1 - o.tail) * Math.pow(v, o.tail < 0.2 ? 2.2 : 3)); };
  const ring = (f: number, y?: number, inset = 0): P3[] => { const s: P3[] = []; for (let i = 0; i <= n; i++) { const t = i / n, w = lerp((1 - Math.cos(t * Math.PI)) / 2, t, 0.45), z = lerp(zb(f) + inset, zs - inset, w); s.push([Math.max(i === 0 ? 0 : 0.004, half(z, f) - inset), y ?? f * top(z), z]); } return [...s, ...s.slice(1).reverse().map(([x, yy, z]): P3 => [-x, yy, z])]; };
  const low = (y: number, k: number): P3[] => ring(0).map(([x, , z]) => [x * k, y, z]), cr = { closed: true, crease: o.tail > 0.2 ? [n, n + 1] : [] };
  g.paint(o.bottom ?? W.red); g.loft([low(-(o.draft ?? 0.5), 0.6), low(-0.1, 0.97), ring(0.12)], cr); g.paint(o.stripe ?? o.side); g.loft([ring(0.12), ring(0.26)], cr); g.paint(o.side); g.loft([ring(0.26), ring(0.6), ring(1)], cr);
  g.paint(o.cap ?? W.wood); const lift = (r: P3[], d: number) => r.map(([x, y, z]) => [x, y + d, z] as P3); g.loft([ring(1).map(([x, y, z]) => [x * 1.02, y - 0.01, z] as P3), lift(ring(1).map(([x, y, z]) => [x * 1.02, y, z] as P3), 0.035), lift(ring(1, undefined, 0.09), 0.035), lift(ring(1, undefined, 0.09), -0.02)], cr);
  // the deck outline is the plan of the hull at deck height, further aft at the raked stem than the gunwale
  const at = (y: number, inset: number): P3[] => { const s: P3[] = []; for (let i = 0; i <= n; i++) { const t = i / n, w = lerp((1 - Math.cos(t * Math.PI)) / 2, t, 0.45); let z = lerp(zb(1), zs, w), f = 1; for (let k = 0; k < 3; k++) { f = clamp(y / top(z), 0, 1); z = lerp(zb(f) + inset * 1.5, zs - inset, w); } s.push([i === 0 ? 0 : Math.max(0.004, half(z, f) - inset), y, z]); } return [...s, ...s.slice(1).reverse().map(([x, yy, z]): P3 => [-x, yy, z])]; };
  const inner = ring(1, undefined, 0.09), dk = at(o.deckY, 0.07); g.paint(o.deck); g.loft([inner, dk], cr); g.slab(dk.map(([x, , z]) => [x, z] as P2), o.deckY - 0.05, o.deckY, { bottom: false, side: false });
  return { half, top };
}
/** stacked rounded outlines: cabins with raked fronts. x half width, z front and back per level */
function tier(g: Geo, lv: readonly { y: number; w: number; a: number; b: number }[], r = 0.35, n = 3) {
  const ring = (q: { y: number; w: number; a: number; b: number }): P3[] => { const out: P3[] = []; for (const [sx, z, a0] of [[1, q.a, -90], [1, q.b, 0], [-1, q.b, 90], [-1, q.a, 180]] as const) for (let i = 0; i <= n; i++) { const a = (a0 + 90 * i / n) * Math.PI / 180; out.push([sx * (q.w - r) + Math.cos(a) * r, q.y, (z === q.a ? q.a + r : q.b - r) + Math.sin(a) * r]); } return out; };
  g.loft(lv.map(ring), { closed: true });
}
const lid = (g: Geo, y: number, w: number, a: number, b: number, t = 0.08, r = 0.35) => { tier(g, [{ y, w: w - 0.03, a: a + 0.03, b: b - 0.03 }, { y: y + t * 0.4, w, a, b }, { y: y + t, w: w - 0.05, a: a + 0.05, b: b - 0.05 }], r); const q: P2[] = []; for (const [sx, z, a0] of [[1, a + 0.05, -90], [1, b - 0.05, 0], [-1, b - 0.05, 90], [-1, a + 0.05, 180]] as const) for (let i = 0; i <= 3; i++) { const k = (a0 + 30 * i) * Math.PI / 180; q.push([sx * (w - 0.05 - r) + Math.cos(k) * r, (z < (a + b) / 2 ? z + r : z - r) + Math.sin(k) * r]); } g.slab(q, y, y + t, { side: false }); };
const SHIRT = [0xb8432f, 0x2f5f86, 0xe3d9c4, 0x4c7a58, 0xd29a3c, 0x6b5a7c, 0x30343a];
/** tiny passenger, enough for 10 m and more */
function person(g: Geo, x: number, y: number, z: number, ry: number, sit: boolean, k: number) {
  const h = sit ? 0.45 : 0.86; g.push(x, y, z, ry); g.paint({ hex: [0x2b3340, 0x4a4238, 0x3c4a63][k % 3], rough: 0.85 });
  if (sit) { g.box(0, 0.5, -0.18, 0.32, 0.14, 0.48, 0.05); g.box(0, 0.24, -0.4, 0.28, 0.46, 0.13, 0.04); } else g.box(0, 0.44, 0, 0.28, 0.88, 0.18, 0.06);
  g.paint({ hex: SHIRT[k % 7], rough: 0.85 }); g.box(0, h + 0.3, 0, 0.42, 0.58, 0.24, 0.09); g.paint({ hex: [0xe0b490, 0xb98055, 0x8a5a3a][k % 3], rough: 0.7 }); g.sphere(0, h + 0.75, 0, 0.115, 8, 0.14); g.paint({ hex: [0x2a1d16, 0x4a3222, 0x171310][k % 3], rough: 0.8 }); g.sphere(0, h + 0.79, 0.02, 0.122, 8, 0.12); g.pop();
}
const guard = (g: Geo, pts: P3[], h = 0.75, step = 1.1, bars = 1) => { g.paint(W.steel); for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / step)); for (let k = i ? 1 : 0; k <= n; k++) { const p: P3 = [lerp(a[0], b[0], k / n), lerp(a[1], b[1], k / n), lerp(a[2], b[2], k / n)]; g.cyl(p, [p[0], p[1] + h, p[2]], 0.014, 0.014, 4, false); } } for (let q = 0; q <= bars; q++) g.tube(pts.map((p): P3 => [p[0], p[1] + h * (1 - q * 0.45), p[2]]), q ? 0.009 : 0.016, 4, false, false); };
/** thin double-sided cloth between a list of rows */
const cloth = (g: Geo, rows: P3[][]) => { g.loft(rows); g.loft(rows, { flip: true }); };
const windows = (g: Geo, x: number, y0: number, y1: number, zs: number[], w: number, d: number) => { g.paint(W.glass); for (const s of [-1, 1]) for (const z of zs) g.box(s * x, (y0 + y1) / 2, z, 0.03, y1 - y0, w, d ? 0.012 : 0); };
const tyre = (g: Geo, x: number, y: number, z: number) => { g.paint(W.dark); g.push(x, y, z, Math.PI / 2); const rows: P3[][] = []; for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI * 2, r: P3[] = []; for (let j = 0; j < 5; j++) { const b = j / 5 * Math.PI * 2, k = 0.21 + Math.cos(b) * 0.07; r.push([Math.cos(a) * k, Math.sin(a) * k, Math.sin(b) * 0.07]); } rows.push(r); } g.loft(rows, { closed: true }); g.pop(); };

interface Spec { L: number; B: number; speed: number; roll: number; heel?: number; wake: number; lights: [number, number, number, number, number][]; tintA: number[]; tintB: number[]; make(g: Geo, d: number): void; near: number }
const RED = 0xff3524, GREEN = 0x35d06a, WARM = 0xffd596, WHITE = 0xfff2d8;
export const BOATS: Record<BoatKind, Spec> = {
  fishing: { L: 9.2, B: 3.1, speed: 3, roll: 1, wake: 0.6, near: 110, tintA: [0x2a6a9e, 0xf0ece2, 0x2f7d6e, 0xb8432f, 0x1f4e7a, 0xe2b13c], tintB: [0xd8452e, 0x1f4e9e, 0x24463f], lights: [[0, 5.1, -0.6, WHITE, 0.7], [0.75, 2.7, 0.6, GREEN, 0.4], [-0.75, 2.7, 0.6, RED, 0.4], [0, 2.4, 2.1, WARM, 0.7]],
    make(g, d) {
      const h = hull(g, { L: 9.2, B: 3.1, fb: 0.78, bow: 0.95, stern: 0.35, tail: 0.12, rake: 0.75, n: d ? 16 : 7, side: W.tintA, stripe: W.white, deckY: 0.5, deck: W.teak });
      g.paint(W.white); tier(g, [{ y: 0.5, w: 0.72, a: 0.1, b: 1.75 }, { y: 1.45, w: 0.72, a: 0.12, b: 1.75 }], 0.12, 2); g.paint(W.glass); tier(g, [{ y: 1.45, w: 0.7, a: 0.15, b: 1.72 }, { y: 1.98, w: 0.68, a: 0.22, b: 1.7 }], 0.12, 2); g.paint(W.white); for (const x of [-1, 1]) for (const z of [0.24, 0.95, 1.67]) g.box(x * 0.695, 1.72, z, 0.06, 0.56, 0.09); g.box(0, 1.72, 0.18, 0.07, 0.56, 0.06); g.paint(W.tintB); lid(g, 1.98, 0.86, -0.06, 1.9, 0.09, 0.14);
      g.paint(W.wood); g.cyl([0, 0.5, -0.6], [0, 5.0, -0.5], 0.06, 0.04, d ? 7 : 4); g.cyl([0, 1.5, -0.62], [0, 3.6, -3.1], 0.035, 0.03, d ? 6 : 3); g.box(0, 0.68, -2.2, 1.0, 0.36, 0.95, 0.03);
      if (!d) return; g.paint(W.dark); for (const a of [[0, 4.8, -0.5, 0, 1.6, -4.3], [0, 4.8, -0.5, 0, 1.1, 4.3], [0, 3.6, -3.1, 0, 4.8, -0.5], [0, 4.7, -0.5, 1.4, 0.95, 0.8], [0, 4.7, -0.5, -1.4, 0.95, 0.8]]) g.cyl([a[0], a[1], a[2]], [a[3], a[4], a[5]], 0.008, 0.008, 3, false);
      // net drum, crates, floats, tyres, a man at the rail
      g.paint(W.steel); for (const s of [-1, 1]) { g.box(s * 0.62, 0.85, 3.1, 0.06, 0.75, 0.3); g.push(s * 0.52, 1.05, 3.1, 0, 0, Math.PI / 2).lathe([[0, -0.02], [0.34, -0.02], [0.34, 0.02], [0, 0.02]], 14).pop(); } g.paint({ hex: 0x2f8a72, rough: 0.95, pat: Pat.Canvas }); g.push(0, 1.05, 3.1, 0, 0, Math.PI / 2).lathe([[0.2, -0.5], [0.27, -0.3], [0.29, 0.1], [0.24, 0.5]], 12).pop();
      for (const [x, y, z, c] of [[-0.85, 0.62, 2.3, 0x2f6fa8], [-0.85, 0.84, 2.32, 0xd8452e], [0.9, 0.62, 2.35, 0xe8e2d2], [0.75, 0.62, -1.2, 0x2f6fa8]]) { g.paint({ hex: c, rough: 0.6 }); g.box(x, y, z, 0.62, 0.2, 0.42, 0.02); }
      g.paint(W.orange); for (const [x, y, z] of [[1.0, 0.68, 1.6], [1.05, 0.66, 1.25], [-1.0, 0.68, -1.6], [-0.75, 0.66, -1.9]]) g.sphere(x, y, z, 0.17, 9); for (const s of [-1, 1]) for (const z of [-1.6, 0.4, 2.2]) tyre(g, s * (h.half(z) + 0.06), 0.55, z);
      g.at(lifeRing(0.3, 0.06, 16, 5), 0.75, 1.15, 0.9, Math.PI / 2); person(g, 0.15, 0.5, 2.5, 2.4, false, 4);
    } },
  shuttle: { L: 18, B: 5, speed: 4.6, roll: 0.45, wake: 0.95, near: 170, tintA: [0x1f4e9e, 0x1f9e9a, 0xb8432f, 0x2f6d4e], tintB: [0xffffff], lights: [[0, 6.5, -2, WHITE, 0.9], [2.2, 3.9, -3, GREEN, 0.5], [-2.2, 3.9, -3, RED, 0.5], [1.9, 3.1, 3, WARM, 0.8], [-1.9, 3.1, 3, WARM, 0.8]],
    make(g, d) {
      hull(g, { L: 18, B: 5, fb: 1.0, bow: 0.95, stern: 0.1, tail: 0.8, rake: 1.3, n: d ? 18 : 8, side: W.white, stripe: W.tintA, deckY: 0.75, deck: W.teak });
      g.paint(W.white); tier(g, [{ y: 0.75, w: 2.1, a: -4.6, b: 6.2 }, { y: 1.5, w: 2.1, a: -4.5, b: 6.2 }], 0.5); tier(g, [{ y: 1.5, w: 2.1, a: -4.5, b: 6.2 }, { y: 2.75, w: 2.06, a: -4.2, b: 6.2 }], 0.5); windows(g, 2.09, 1.55, 2.4, d ? [-3.2, -1.9, -0.6, 0.7, 2.0, 3.3, 4.6] : [-2.5, 0, 2.5, 4.6], d ? 1.05 : 1.8, d); g.paint(W.glass); for (const x of [-1.05, 0, 1.05]) g.box(x, 2.0, -4.36, 0.9, 0.8, 0.06, 0.01);
      g.paint(W.white); lid(g, 2.75, 2.35, -4.9, 6.9, 0.12, 0.5); g.paint(W.tintA); g.box(0, 2.62, 6.23, 3.4, 0.1, 0.03);
      // wheelhouse on the upper deck, benches under an awning
      g.paint(W.wood); tier(g, [{ y: 2.87, w: 1.15, a: -4.0, b: -2.1 }, { y: 3.5, w: 1.15, a: -3.95, b: -2.1 }], 0.2, 2); g.paint(W.glass); tier(g, [{ y: 3.5, w: 1.13, a: -3.92, b: -2.12 }, { y: 4.2, w: 1.08, a: -3.7, b: -2.12 }], 0.2, 2); g.paint(W.white); for (const x of [-1, 1]) for (const z of [-3.78, -2.18]) g.box(x * 1.09, 3.85, z, 0.08, 0.72, 0.1); lid(g, 4.2, 1.35, -4.2, -1.9, 0.1, 0.25);
      g.paint(W.tintA); g.box(0, 4.75, 2.4, 3.9, 0.07, 6.2, 0.02); g.paint(W.steel); for (const s of [-1, 1]) for (const z of [-0.5, 2.4, 5.3]) g.cyl([s * 1.85, 2.87, z], [s * 1.85, 4.73, z], 0.03, 0.03, d ? 6 : 3, false); g.paint(W.white); g.cyl([0, 4.3, -2.2], [0, 6.4, -2], 0.05, 0.03, 6); if (d) g.box(0, 5.5, -2.1, 1.2, 0.05, 0.05);
      if (!d) { g.paint(W.wood); g.box(0, 3.2, 2.4, 2.9, 0.5, 5); return; }
      for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const z = -0.1 + i * 1.0; g.paint(W.wood); g.box(s * 0.95, 3.28, z, 1.3, 0.05, 0.4, 0.015); g.box(s * 0.95, 3.6, z + 0.2, 1.3, 0.32, 0.04, 0.015); g.paint(W.dark); for (const k of [-0.5, 0.5]) g.box(s * 0.95 + k, 3.07, z, 0.04, 0.4, 0.34); if ((i * 7 + s) % 5 < 3) person(g, s * 0.95 + (i % 2 ? 0.3 : -0.3), 2.85, z, 0, true, i + s + 1); if ((i * 3 + s) % 4 === 1) person(g, s * 0.95 - (i % 2 ? 0.3 : -0.3), 2.85, z, 0, true, i * 2 + 3); }
      guard(g, [[2.2, 2.87, -1.5], [2.2, 2.87, 6.6], [-2.2, 2.87, 6.6], [-2.2, 2.87, -1.5]], 0.95, 1.4); guard(g, [[2.25, 1.02, -4.4], [1.7, 1.45, -6.9], [0.35, 1.85, -8.6], [-0.35, 1.85, -8.6], [-1.7, 1.45, -6.9], [-2.25, 1.02, -4.4]], 0.75, 1.2);
      const lr = lifeRing(0.34, 0.07, 16, 5); for (const s of [-1, 1]) for (const z of [0.6, 4.2]) g.at(lr, s * 2.22, 3.35, z, Math.PI / 2); person(g, 0.5, 0.75, -5.6, 0.3, false, 1); for (const s of [-1, 1]) for (const z of [-3.5, 1, 5.5]) tyre(g, s * 2.6, 0.62, z);
      g.paint(W.tintA); cloth(g, [0, 1, 2].map((j) => Array.from({ length: 7 }, (_, i): P3 => [Math.sin(i * 1.3) * 0.02 * i, 3.55 - j * 0.28 - i * 0.02, 7.15 + i * 0.16]))); g.paint(W.white); g.cyl([0, 2.8, 6.85], [0, 3.75, 7.15], 0.02, 0.015, 5);
    } },
  yacht: { L: 14.5, B: 4.3, speed: 6.5, roll: 0.5, wake: 1, near: 140, tintA: [0x1c2b45, 0x6d2430, 0x34474f, 0xf0ece2], tintB: [0xffffff], lights: [[0, 5.2, 2.0, WHITE, 0.7], [1.9, 1.9, -2.5, GREEN, 0.4], [-1.9, 1.9, -2.5, RED, 0.4], [0, 2.3, 5.2, WARM, 0.9]],
    make(g, d) {
      const h = hull(g, { L: 14.5, B: 4.3, fb: 1.2, bow: 0.65, stern: -0.25, tail: 0.88, rake: 2.0, n: d ? 18 : 8, fine: 1.05, side: W.white, stripe: W.tintA, bottom: W.dark, cap: W.white, deckY: 1.02, deck: W.deck });
      // long dark windows in the topsides
      g.paint(W.glass); for (const s of [-1, 1]) for (const [a, b] of [[-3.4, -1.2], [-0.8, 1.4]]) { const q = (z: number, f: number): P3 => [s * (h.half(z, f) + 0.012), h.top(z) * f, z]; const A = q(a, 0.6), B2 = q(b, 0.6), C = q(b - 0.12, 0.82), D = q(a + 0.3, 0.82); if (s > 0) g.quad(B2, A, D, C); else g.quad(A, B2, C, D); }
      g.paint(W.white); tier(g, [{ y: 1.0, w: 1.62, a: -4.4, b: 3.2 }, { y: 1.55, w: 1.55, a: -3.7, b: 3.2 }], 0.45); g.paint(W.glass); tier(g, [{ y: 1.55, w: 1.53, a: -3.65, b: 3.15 }, { y: 2.35, w: 1.38, a: -1.9, b: 3.1 }], 0.42); g.paint(W.white); lid(g, 2.33, 1.6, -2.3, 4.7, 0.14, 0.45);
      for (const s of [-1, 1]) { g.push(s * 1.45, 1.95, 1.0, 0, -0.35).box(0, 0, 0, 0.07, 0.86, 0.12).pop(); g.push(s * 1.5, 1.95, 3.1, 0, 0.3).box(0, 0, 0, 0.09, 1.0, 0.35, 0.02).pop(); }
      // flybridge with windscreen, seats and radar arch; aft cockpit and bathing platform
      tier(g, [{ y: 2.47, w: 1.45, a: -1.5, b: 4.4 }, { y: 2.8, w: 1.42, a: -1.2, b: 4.4 }], 0.4); g.paint({ hex: 0x9c968a, rough: 0.8 }); g.box(0, 2.52, 1.5, 2.6, 0.03, 5.2); g.paint(W.glass); if (d) for (const s of [-1, 0, 1]) g.push(s * 0.92, 3.02, -0.95 + Math.abs(s) * 0.25, -s * 0.45, 0.6).box(0, 0, 0, 0.92, 0.5, 0.025).pop();
      g.paint(W.white); for (const s of [-1, 1]) g.push(s * 1.36, 3.3, 3.0, 0, -0.35).box(0, 0, 0, 0.09, 1.25, 0.45, 0.03).pop(); g.box(0, 3.92, 3.22, 2.8, 0.1, 0.55, 0.04); g.cyl([0, 3.95, 3.2], [0, 5.1, 3.4], 0.025, 0.015, 5); if (d) { g.sphere(0.6, 4.12, 3.2, 0.2, 10, 0.17); g.box(-0.55, 4.05, 3.2, 0.9, 0.08, 0.1, 0.02); }
      g.paint(W.teak); g.box(0, 0.98, 5.0, 3.3, 0.06, 3.4); g.box(0, 0.42, 7.5, 3.5, 0.1, 0.9, 0.03); if (!d) return;
      g.paint({ hex: 0xe6dfcf, rough: 0.8 }); g.box(0, 1.25, 6.2, 2.9, 0.45, 0.65, 0.12); g.box(0, 1.6, 6.5, 2.9, 0.45, 0.16, 0.07); g.box(0.75, 2.75, 1.6, 1.0, 0.4, 1.5, 0.1); g.box(0, 2.75, 3.5, 2.5, 0.42, 0.7, 0.12); g.box(0, 1.24, -4.9, 1.7, 0.16, 1.6, 0.07); person(g, -0.5, 2.32, 0.35, 0, true, 2); person(g, 0.6, 0.8, 6.15, 0.2, true, 6); person(g, -0.5, 0.8, 6.2, -0.4, true, 0);
      const r: P3[] = []; for (let i = 0; i <= 8; i++) { const z = -6.7 + i * 0.75; r.push([h.half(z) - 0.1, h.top(z) + 0.02, z]); } guard(g, [...[...r].reverse(), ...r.map((p): P3 => [-p[0], p[1], p[2]])], 0.62, 1.0); g.paint(W.steel); g.box(0, 1.88, -7.1, 0.16, 0.1, 0.6, 0.02); g.paint(W.tintA); for (const s of [-1, 1]) for (const z of [-0.8, 2.6]) g.push(s * (h.half(z) + 0.1), 0.72, z).lathe([[0, -0.36], [0.1, -0.28], [0.11, 0.25], [0.03, 0.36], [0, 0.36]], 8).pop();
    } },
  sail: { L: 11, B: 3.4, speed: 2.6, roll: 0.7, heel: 0.15, wake: 0.45, near: 170, tintA: [0x1f4e7a, 0xf0ece2, 0x8a2c34, 0x2f6d5e, 0x22272c], tintB: [0xffffff, 0xd8452e, 0x1f9e9a, 0xf0b23c, 0x2a5a94], lights: [[0, 15.2, -0.9, WHITE, 0.8], [0, 1.7, -5.3, RED, 0.4], [0, 1.5, 3.4, WARM, 0.6]],
    make(g, d) {
      const h = hull(g, { L: 11, B: 3.4, fb: 0.98, bow: 0.4, stern: 0.05, tail: 0.68, rake: 1.2, n: d ? 16 : 7, fine: 1.15, side: W.tintA, stripe: W.white, bottom: W.dark, deckY: 0.93, deck: W.teak });
      g.paint(W.white); tier(g, [{ y: 0.92, w: 1.0, a: -2.6, b: 1.5 }, { y: 1.3, w: 0.86, a: -2.1, b: 1.5 }, { y: 1.38, w: 0.7, a: -1.8, b: 1.4 }], 0.3, 2); g.box(0, 1.37, -0.2, 1.42, 0.03, 3.0); windows(g, 0.945, 1.05, 1.2, [-1.3, 0.1, 1.0], 0.7, d); g.paint(W.cream); g.box(0, 0.98, 3.2, 1.9, 0.06, 2.6, 0.02); if (d) for (const s of [-1, 1]) g.box(s * 1.05, 1.12, 3.1, 0.4, 0.3, 2.5, 0.05);
      g.paint(W.steel); g.cyl([0, 1.3, -0.9], [0, 15, -0.75], 0.08, 0.05, d ? 8 : 4); g.cyl([0, 2.35, -0.85], [0.35, 2.3, 3.7], 0.055, 0.05, d ? 7 : 4); if (d) for (const s of [-1, 1]) for (const y of [5.6, 10]) g.cyl([0, y, -0.85], [s * 0.95, y + 0.1, -0.7], 0.025, 0.02, 5);
      // main and jib, bellied to leeward
      const N = d ? 7 : 3; g.paint(W.sail); cloth(g, Array.from({ length: N + 1 }, (_, j) => { const v = j / N, y = lerp(2.5, 14.6, v), c = lerp(4.35, 0.12, Math.pow(v, 1.12)) + Math.sin(v * Math.PI) * 0.35; return Array.from({ length: N + 1 }, (_, i): P3 => { const u = i / N; return [Math.sin(u * Math.PI * 0.86) * c * 0.11 + u * 0.3 * (1 - v), y - u * 0.05, -0.76 + u * c]; }); }));
      const T: P3 = [0, 12.6, -0.9], K: P3 = [0, 1.6, -5.25], C: P3 = [0.95, 2.1, 0.3]; g.paint(W.tintB); cloth(g, Array.from({ length: N + 1 }, (_, j) => { const v = j / N; return Array.from({ length: N + 1 }, (_, i): P3 => { const u = i / N, a = K.map((k, q) => lerp(k, T[q], v)), b = C.map((k, q) => lerp(k, T[q], v)), s = Math.sin(u * Math.PI) * (1 - v) * 0.55; return [lerp(a[0], b[0], u) + s, lerp(a[1], b[1], u), lerp(a[2], b[2], u)]; }); }));
      if (!d) return; g.paint(W.dark); for (const a of [[0, 14.8, -0.75, 0, 1.1, 5.3], [0, 13, -0.85, 0, 1.45, -5.4], ...[-1, 1].flatMap((s) => [[0, 14.6, -0.75, s * 0.95, 10.1, -0.7], [s * 0.95, 10.1, -0.7, s * 0.95, 5.7, -0.7], [s * 0.95, 5.7, -0.7, s * 1.55, 1.0, -0.6]])]) g.cyl([a[0], a[1], a[2]], [a[3], a[4], a[5]], 0.008, 0.008, 3, false);
      g.paint(W.steel); { const w: P3[] = []; for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2; w.push([Math.cos(a) * 0.42, 1.6 + Math.sin(a) * 0.42, 3.9]); } g.tube(w, 0.018, 4, true); for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI; g.cyl([Math.cos(a) * 0.42, 1.6 + Math.sin(a) * 0.42, 3.9], [-Math.cos(a) * 0.42, 1.6 - Math.sin(a) * 0.42, 3.9], 0.01, 0.01, 3, false); } g.cyl([0, 1.0, 3.98], [0, 1.6, 3.95], 0.05, 0.04, 6); }
      const r: P3[] = []; for (let i = 0; i <= 6; i++) { const z = -5.0 + i * 1.6; r.push([h.half(z) - 0.08, h.top(z), z]); } for (const s of [-1, 1]) guard(g, r.map((p): P3 => [s * p[0], p[1], p[2]]), 0.6, 1.7); person(g, -0.2, 0.98, 4.55, 0, false, 1); person(g, 1.05, 0.82, 2.7, -Math.PI / 2, true, 4); person(g, -1.05, 0.82, 3.2, Math.PI / 2, true, 2);
    } },
  tour: { L: 19, B: 4.2, speed: 2.4, roll: 0.15, wake: 0.55, near: 130, tintA: [0x1b3556, 0x1f6e6b, 0x7a2f2c, 0x27483a], tintB: [0xffffff, 0xf0b23c, 0xe9ddc2], lights: [[1.7, 1.15, -7.6, GREEN, 0.35], [-1.7, 1.15, -7.6, RED, 0.35], ...[-5, -1.5, 2, 5.5].map((z): [number, number, number, number, number] => [0, 1.95, z, WARM, 0.75])],
    make(g, d) { // low enough for old canal bridges
      hull(g, { L: 19, B: 4.2, fb: 0.82, bow: 0.32, stern: 0.08, tail: 0.86, rake: 0.9, fine: 0.72, n: d ? 18 : 8, side: W.tintA, stripe: W.white, bottom: W.dark, deckY: 0.24, deck: W.teak });
      g.paint(W.white); lid(g, 2.12, 1.92, -6.6, 7.2, 0.1, 0.4); g.paint(W.tintB); g.box(0, 2.2, 0.3, 3.0, 0.05, 12.8, 0.02); g.paint(W.white); const n = d ? 9 : 4; for (const s of [-1, 1]) for (let i = 0; i <= n; i++) g.box(s * 1.84, 1.5, -5.6 + i * 12.6 / n, 0.06, 1.3, 0.1, d ? 0.015 : 0);
      g.paint(W.glass); tier(g, [{ y: 0.85, w: 1.8, a: -7.7, b: -5.8 }, { y: 2.12, w: 1.78, a: -6.5, b: -5.75 }], 0.35, 2); g.paint(W.white); for (const x of [-0.62, 0.62]) g.push(x, 1.5, -7.12, 0, 0.75).box(0, 0, 0, 0.06, 1.75, 0.05).pop(); g.paint(W.glass); if (d) for (let i = 0; i < 5; i++) g.box(0, 2.235, -4.4 + i * 2.35, 1.6, 0.03, 1.6, 0.01);
      g.paint(W.cream); g.box(0, 0.62, 7.9, 3.2, 0.5, 0.5, 0.06); if (!d) { g.paint({ hex: 0x9a4a3a }); g.box(0, 0.9, 0.6, 2.9, 0.7, 11); return; }
      for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const z = -4.6 + i * 1.3; g.paint({ hex: 0x9a4436, rough: 0.8, lit: 0.1 }); g.box(s * 1.05, 0.68, z, 1.2, 0.1, 0.46, 0.03); g.box(s * 1.05, 1.02, z + 0.24, 1.2, 0.55, 0.09, 0.03); if ((i * 5 + s * 2 + 7) % 5 < 3) person(g, s * 1.05 + 0.3 * (i % 2 ? 1 : -1), 0.24, z, 0, true, i * 3 + s + 2); if ((i * 3 + s + 4) % 5 < 2) person(g, s * 1.05 - 0.3 * (i % 2 ? 1 : -1), 0.24, z, 0, true, i + 4); }
      person(g, 0.5, 0.24, -5.35, 0, true, 6); g.paint(W.steel); g.cyl([0, 0.95, -9.0], [0, 1.6, -9.15], 0.015, 0.012, 4); g.paint(W.tintB); cloth(g, [0, 1].map((j) => Array.from({ length: 5 }, (_, i): P3 => [Math.sin(i * 1.4) * 0.02 * i, 2.15 - j * 0.42, 8.9 + i * 0.15]))); g.paint(W.white); g.cyl([0, 0.9, 8.75], [0, 2.2, 8.9], 0.02, 0.015, 5); g.at(lifeRing(0.3, 0.06, 16, 5), 0, 1.15, 7.62, 0); for (const s of [-1, 1]) for (const z of [-4, 0, 4]) { g.paint(W.dark); g.cyl([s * 2.14, 0.35, z], [s * 2.14, 0.8, z], 0.07, 0.07, 7); }
    } },
  longboat: { L: 13.5, B: 1.95, speed: 3.6, roll: 0.6, wake: 0.6, near: 110, tintA: [0x2f7d6e, 0xb8432f, 0x2a6a9e, 0xe2b13c], tintB: [0xd8452e, 0xf0b23c, 0x2f8a72, 0x2a6ab0], lights: [[0, 1.9, 0, WARM, 0.7], [0, 2.0, 3.4, WHITE, 0.5]],
    make(g, d) {
      hull(g, { L: 13.5, B: 1.95, fb: 0.55, bow: 1.5, stern: 0.35, tail: 0.5, rake: 1.6, n: d ? 18 : 8, fine: 0.95, draft: 0.3, side: W.wood, stripe: W.tintA, bottom: W.tarWood, cap: W.tintA, deckY: 0.18, deck: W.wood });
      const N = 5; g.paint(W.tintB); cloth(g, [-2.9, 0.2, 3.3].map((z) => Array.from({ length: N + 1 }, (_, i): P3 => { const a = (i / N - 0.5) * 2; return [a * 1.02, 2.12 - a * a * 0.24, z]; }))); g.paint(W.white); for (const s of [-1, 1]) g.box(s * 1.02, 1.87, 0.2, 0.03, 0.06, 6.2); g.paint(W.wood); for (const s of [-1, 1]) for (const z of [-2.7, 0.2, 3.1]) g.cyl([s * 0.84, 0.5, z], [s * 0.98, 1.9, z], 0.022, 0.022, d ? 5 : 3, false);
      // engine on a pivot with its long shaft
      g.paint(W.grey); g.box(0, 1.05, 5.7, 0.42, 0.4, 0.7, 0.05); g.paint(W.steel); g.cyl([0, 1.0, 6.0], [0.3, -0.15, 9.4], 0.035, 0.03, d ? 6 : 3); g.cyl([0, 1.1, 5.4], [-0.1, 1.35, 4.5], 0.02, 0.02, 4); if (!d) return;
      for (let i = 0; i < 6; i++) { const z = -2.6 + i * 1.05; g.paint(W.wood); g.box(0, 0.5, z, 1.5, 0.05, 0.3, 0.01); for (const s of [-1, 1]) if ((i * 3 + s) % 4 !== 0) person(g, s * 0.4, 0.06, z, 0, true, i * 2 + s + 2); } person(g, -0.1, 0.32, 4.9, 0, false, 3);
      const cs = [0xd8452e, 0xf0c24a, 0xf6f1e6, 0x2f8a72]; cs.forEach((c, i) => { g.paint({ hex: c, rough: 0.9 }); const x = (i - 1.5) * 0.06; cloth(g, [0, 1].map((k) => Array.from({ length: 5 }, (_, j): P3 => [x + k * 0.09, 1.95 - j * 0.22, -6.62 + 0.22 * Math.pow(j / 4, 2) + Math.sin(j + i) * 0.04]))); });
    } },
  lateen: { L: 10, B: 3, speed: 2.2, roll: 0.6, heel: 0.1, wake: 0.35, near: 150, tintA: [0xf0ece2, 0x2a6a9e, 0x2f7d6e], tintB: [0xffffff, 0xf3e6c8], lights: [[0, 5.6, -2, WHITE, 0.7], [0, 1.5, 3.2, WARM, 0.6]],
    make(g, d) {
      hull(g, { L: 10, B: 3, fb: 0.7, bow: 0.75, stern: 0.35, tail: 0.6, rake: 0.8, n: d ? 16 : 7, side: W.tintA, stripe: W.wood, bottom: W.tarWood, deckY: 0.45, deck: W.wood });
      g.paint(W.wood); g.cyl([0, 0.45, -1.6], [0, 6.2, -2.1], 0.1, 0.06, d ? 8 : 4); const A: P3 = [-0.15, 1.5, -4.9], Bp: P3 = [-0.35, 11.2, 2.4]; g.cyl(A, Bp, 0.07, 0.035, d ? 7 : 4);
      const C: P3 = [1.3, 1.5, 3.9], N = d ? 8 : 3; g.paint({ ...W.sail, tint: 2 }); cloth(g, Array.from({ length: N + 1 }, (_, j) => { const v = j / N, a = A.map((q, k) => lerp(q, Bp[k], v)); return Array.from({ length: N + 1 }, (_, i): P3 => { const u = i / N, b = C.map((q, k) => lerp(q, Bp[k], v)), s = Math.sin(u * Math.PI * 0.95) * (1 - v) * 0.9; return [lerp(a[0], b[0], u) + s, lerp(a[1], b[1], u), lerp(a[2], b[2], u)]; }); }));
      if (!d) return; g.paint(W.rope); g.cyl([0, 6.1, -2.1], [-1.35, 0.8, -0.6], 0.012, 0.012, 3, false); g.cyl([0, 6.1, -2.1], [1.35, 0.8, -0.6], 0.012, 0.012, 3, false); g.cyl(C, [0.5, 0.9, 4.4], 0.012, 0.012, 3, false);
      for (const s of [-1, 1]) { g.paint(W.wood); g.box(s * 1.0, 0.75, 1.2, 0.42, 0.06, 4.4, 0.015); g.paint({ hex: 0xb8432f, rough: 0.9, pat: Pat.Canvas }); g.box(s * 1.0, 0.82, 1.2, 0.44, 0.09, 4.2, 0.03); } person(g, 0.2, 0.45, 4.1, 0, false, 5); person(g, 1.0, 0.36, 0.4, -Math.PI / 2, true, 2); person(g, -1.0, 0.36, 1.6, Math.PI / 2, true, 0); g.paint(W.wood); g.box(0, 0.7, 4.95, 0.06, 1.1, 0.45, 0.02);
    } },
  row: { L: 4.6, B: 1.5, speed: 1.1, roll: 1.2, wake: 0.15, near: 70, tintA: [0x2f7d6e, 0xb8432f, 0x2a6a9e, 0xf0ece2], tintB: [0xffffff], lights: [[0, 0.9, 1.6, WARM, 0.4]],
    make(g, d) {
      hull(g, { L: 4.6, B: 1.5, fb: 0.48, bow: 0.3, stern: 0.1, tail: 0.62, rake: 0.45, draft: 0.2, n: d ? 12 : 6, side: W.tintA, bottom: W.tarWood, stripe: W.white, deckY: 0.15, deck: W.wood }); g.paint(W.wood); for (const z of [-1.0, 0.25, 1.6]) g.box(0, 0.4, z, 1.25, 0.05, 0.28, 0.01);
      person(g, 0, -0.03, 0.25, Math.PI, true, 2); person(g, 0, -0.03, 1.65, 0, true, 4); for (const s of [-1, 1]) { g.paint(W.wood); g.cyl([s * 0.15, 0.72, 0.75], [s * 2.1, 0.02, 0.35], 0.025, 0.025, d ? 6 : 3); g.push(s * 2.15, 0.0, 0.34, 0, 0, -s * 0.34).box(0, 0, 0, 0.5, 0.02, 0.15).pop(); }
    } },
  cargo: { L: 128, B: 19, speed: 5, roll: 0.05, wake: 0.8, near: 700, tintA: [0x24435e, 0x6a2a26, 0x2f4a3c, 0x23272b], tintB: [0xffffff], lights: [[0, 22, -56, WHITE, 2.5], [0, 31, 50, WHITE, 2.5], [9.6, 22, 46, GREEN, 1.4], [-9.6, 22, 46, RED, 1.4], [4, 17, 56, WARM, 2], [-4, 17, 56, WARM, 2]],
    make(g, d) {
      hull(g, { L: 128, B: 19, fb: 6.4, bow: 3.6, stern: 1.4, tail: 0.86, rake: 5, fine: 0.62, draft: 3, n: d ? 22 : 10, side: W.tintA, stripe: W.tintA, bottom: W.red, cap: W.white, deckY: 6, deck: { hex: 0x7a4a3e, rough: 0.9 } });
      const r = rng(5), CC = [0x9a3f2e, 0x2f5f86, 0x3f7a5c, 0xb98a3c, 0x7c7f82, 0xc7c2b6, 0x6b3f5a], rows = 12; // containers in blocks, colours without names
      for (let i = 0; i < rows; i++) { const z = -46 + i * 7.0; for (let q = 0; q < (d ? 6 : 1); q++) { const h = Math.floor(1 + r() * 3.4); for (let k = 0; k < (d ? h : 1); k++) { g.paint({ hex: CC[Math.floor(r() * 7)], rough: 0.7, pat: d ? Pat.Panel : Pat.Paint }); if (d) g.box(-6.25 + q * 2.5, 7.4 + k * 2.6, z, 2.42, 2.55, 6.2); else g.box(0, 8.6 + r() * 1.5, z, 15, 5, 6.2); } } }
      g.paint(W.white); g.box(0, 13.5, 51, 15, 15, 9, d ? 0.3 : 0); g.box(0, 22.2, 49.5, 19.2, 2.8, 6, d ? 0.2 : 0); g.box(0, 9, 57.5, 14, 6, 5); g.paint(W.glass); g.box(0, 22.5, 46.45, 17.5, 1.3, 0.1); for (let k = 0; k < 4; k++) if (d) for (let q = 0; q < 6; q++) g.box(-5.6 + q * 2.24, 9.4 + k * 2.8, 46.45, 1.1, 0.9, 0.1);
      g.paint(W.tintA); g.box(0, 24.5, 57, 4.2, 9, 4.6, 0.3); g.paint(W.dark); g.box(0, 29.2, 57, 4.3, 0.9, 4.7, 0.2); g.paint(W.cream); g.cyl([0, 23.6, 50], [0, 31, 50.5], 0.35, 0.2, 6); g.cyl([0, 9.5, -56], [0, 22, -56], 0.4, 0.2, 6); if (d) { g.paint(W.orange); g.push(0, 12, 63.5, 0, 0.5).box(0, 0, 0, 2.2, 2.2, 6.5, 0.5).pop(); guard(g, [[-9.2, 7, 44], [-9.2, 7, -30]], 1.1, 6, 1); guard(g, [[9.2, 7, 44], [9.2, 7, -30]], 1.1, 6, 1); }
    } },
};
const LONG = new Set(['TH', 'VN', 'LA', 'KH', 'MM', 'ID', 'MY', 'PH', 'BD', 'IN', 'LK']), LATEEN = new Set(['EG', 'SD', 'OM', 'AE', 'QA', 'KW', 'BH', 'YE', 'SA', 'IQ', 'IR', 'KE', 'TZ', 'MZ', 'MG', 'SO', 'DJ', 'ER', 'PK', 'MV']);
/** which boats one expects on a kind of water in a country */
export function boatMix(water: Water, country = ''): Partial<Record<BoatKind, number>> {
  const m: Partial<Record<BoatKind, number>> = water === 'canal' ? { tour: 3, row: 1.6, longboat: 0 } : water === 'river' ? { tour: 4, shuttle: 1, yacht: 0.7, row: 0.5 } : { shuttle: 1.8, fishing: 2.6, yacht: 1.4, sail: 3, ...(water === 'wide' ? { cargo: 0.7 } : {}) };
  if (LONG.has(country)) { m.longboat = water === 'canal' ? 4 : 3; if (water !== 'canal' && m.sail) m.sail = 0.8; } if (LATEEN.has(country)) { m.lateen = 3.5; m.sail = 0.4; }
  return m;
}

// ---------------------------------------------------------------------------------------
const geos = new Map<string, THREE.BufferGeometry>();
const geometry = (k: BoatKind, d: number) => { let g = geos.get(k + d); if (!g) { const b = new Geo(); BOATS[k].make(b, d); geos.set(k + d, g = b.build()); } return g; };
interface Lane { path: Polyline3; v: number; room: number }
interface Boat { kind: BoatKind; group: number; loop: Lane | null; s0: number; lane: number; v: number; ph: number; a: THREE.Color; b: THREE.Color; size: number; push: number; x: number; y: number; z: number; h: number; seen: number }
interface Batch { near: THREE.InstancedMesh; far: THREE.InstancedMesh }

const DEF = { sea: 3.6, wide: 4.2, river: 2.5, canal: 1.7 }, GAP = { sea: 130, wide: 170, river: 120, canal: 70 }, ROOM = { sea: 30, wide: 60, river: 6, canal: 1 }, NLIGHT = Math.max(...Object.values(BOATS).map((b) => b.lights.length));

export class Boats implements WorldPart {
  readonly object = new THREE.Group(); boats: Boat[] = []; readonly max: number;
  private mat = marineMaterial(true); private wakeMat = wakeMaterial(true); private batches = new Map<BoatKind, Batch>(); private wakes: THREE.InstancedMesh; private glow: THREE.Points; private country: string; private seed: number;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private sc = new THREE.Vector3(1, 1, 1); private p = new THREE.Vector3(); private o: PathPoint = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 }; private t = 0;
  /** keep-clear circle, usually the traveller's ferry: boats give way to it, boats at the quay make room */
  avoid: { x: number; z: number; r: number } | null = null;

  /** max = boats drawn at the same time, the nearest win */
  constructor(o: { loops?: BoatLoop[]; moored?: MooredBoat[]; country?: string; seed?: number; max?: number } = {}) {
    this.object.name = 'boats'; this.max = o.max ?? 60; this.country = o.country ?? ''; this.seed = o.seed ?? 1; const n = this.max;
    const wg = wakeGrid(); wg.setAttribute('iWake', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); this.wakes = new THREE.InstancedMesh(wg, this.wakeMat, n); this.wakes.frustumCulled = false; this.wakes.renderOrder = 1; this.wakes.count = 0; this.object.add(this.wakes);
    const gl = new THREE.BufferGeometry(); for (const [k, s] of [['position', 3], ['color', 3], ['aSize', 1]] as const) gl.setAttribute(k, new THREE.BufferAttribute(new Float32Array(n * NLIGHT * s), s).setUsage(THREE.DynamicDrawUsage)); this.glow = new THREE.Points(gl, glowMaterial()); this.glow.frustumCulled = false; this.glow.renderOrder = 5; this.object.add(this.glow);
    if (o.loops?.length || o.moored?.length) this.set(0, o.loops ?? [], o.moored);
  }

  /**
   * (Re)places a group of boats. keep: boats of the group that are still on one of the new loops sail on from where they are,
   * for loops that grow while the map loads.
   */
  set(group: number, loops: BoatLoop[], moored: MooredBoat[] = [], keep = false) {
    const r = rng((this.seed * 6151 + 17) ^ Math.imul(group | 0, 2654435761)), old = keep ? this.boats.filter((b) => b.group === group && b.loop) : []; this.drop(group);
    const make = (kind: BoatKind, b: Partial<Boat>): Boat => { const S = BOATS[kind]; return { kind, group, loop: null, s0: 0, lane: 0, v: 0, ph: r() * 100, a: new THREE.Color(S.tintA[Math.floor(r() * S.tintA.length)]), b: new THREE.Color(S.tintB[Math.floor(r() * S.tintB.length)]), size: kind === 'cargo' ? 1 : lerp(0.92, 1.1, r()), push: 0, x: 0, y: 0, z: 0, h: 0, seen: 0, ...b }; };
    const p = this.o, stay = new Map<BoatLoop, { b: Boat; at: number }[]>(); let left = this.max;
    for (const b of old) { let best = 18, at = -1, on: BoatLoop | null = null; for (const l of loops) for (let s = 0; s < l.path.length; s += 5) { l.path.at(s, p); const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < best && Math.cos(p.heading - b.h) > 0.5) { best = d; at = s; on = l; } } if (on) { for (let s = at - 2.5, e = at + 2.5; s <= e; s += 0.25) { on.path.at(s, p); const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < best) { best = d; at = s; } } const q = stay.get(on); if (q) q.push({ b, at }); else stay.set(on, [{ b, at }]); } }
    for (const l of loops) {
      const len = l.path.length, L: Lane = { path: l.path, v: l.speed ?? DEF[l.water], room: l.room ?? ROOM[l.water] }, n = Math.min(Math.max(left, stay.get(l)?.length ?? 0), l.count ?? clamp(Math.round(len / GAP[l.water]), 1, 14)), mix = Object.entries(l.mix ?? boatMix(l.water, this.country)) as [BoatKind, number][], sum = mix.reduce((a, [, w]) => a + w, 0); if (!mix.length || n <= 0 || len < 20) continue; let cargo = 0, have = 0; const taken: number[] = [];
      for (const { b, at } of stay.get(l) ?? []) { this.boats.push({ ...b, loop: L, s0: at - L.v * this.t - Math.sin(this.t * 0.021 + b.ph) * 14, lane: clamp(b.lane, -L.room, L.room) }); taken.push(at); have++; left--; }
      for (let k = have; k < n; k++) {
        let v = r() * sum, kind = mix[0][0]; for (const [q, w] of mix) if ((v -= w) <= 0) { kind = q; break; } if (kind === 'cargo' && (cargo++ || len < 900)) kind = mix.some((q) => q[0] === 'sail') ? 'sail' : mix[0][0]; const s0 = (k + 0.25 + r() * 0.5) / n * len, wide = Math.min(l.water === 'canal' ? 0.6 : l.water === 'river' ? 6 : 16, L.room); if (taken.some((q) => Math.abs(q - s0) < 60)) continue;
        this.boats.push(make(kind, { loop: L, s0: s0 - L.v * this.t, lane: (r() - 0.5) * wide })); left--; }
    }
    for (const w of moored) { if (left-- <= 0) break; const ks: BoatKind[] = ['fishing', 'yacht', 'sail', 'fishing', 'row']; this.boats.push(make(w.kind ?? ks[Math.floor(r() * ks.length)], { x: w.x, y: w.y ?? 0, z: w.z, h: w.heading })); }
    this.grow();
  }
  drop(group: number) { this.boats = this.boats.filter((b) => b.group !== group); }
  /** instance buffers for every kind in use */
  private grow() {
    const count = new Map<BoatKind, number>(); for (const b of this.boats) count.set(b.kind, (count.get(b.kind) ?? 0) + 1);
    for (const [k, c] of count) {
      const old = this.batches.get(k), need = Math.min(c, this.max); if (old && old.near.instanceMatrix.count >= need) continue; const n = Math.min(this.max, Math.max(4, Math.ceil(need * 1.5))); if (old) this.free(old);
      const mk = (d: number) => { const g = new THREE.BufferGeometry().copy(geometry(k, d)); g.setAttribute('iTintA', instancedTint(n)); g.setAttribute('iTintB', instancedTint(n)); const x = new THREE.InstancedMesh(g, this.mat, n); x.name = k; x.frustumCulled = false; x.castShadow = d > 0; x.receiveShadow = true; x.count = 0; this.object.add(x); return x; }; this.batches.set(k, { near: mk(1), far: mk(0) });
    }
  }
  private free(b: Batch) { for (const x of [b.near, b.far]) { this.object.remove(x); x.geometry.dispose(); x.dispose(); } }

  update(f: Pick<FrameInfo, 'dt' | 'time' | 'camera'>) {
    this.t = f.time; const t = f.time, cam = f.camera.position, used = new Map<BoatKind, [number, number]>(), night = G.gEnv[1] > 0.05, wind = G.gEnv[3]; let w = 0, l = 0; const wa = this.wakes.geometry.getAttribute('iWake') as THREE.InstancedBufferAttribute, gp = this.glow.geometry.attributes, c = new THREE.Color();
    for (const k of this.batches.keys()) used.set(k, [0, 0]);
    const close = this.boats.filter((b) => b.seen < 900), list = this.boats.length > this.max ? [...this.boats].sort((a, b) => a.seen - b.seen) : this.boats; let drawn = 0;
    for (const b of list) {
      const S = BOATS[b.kind], B = this.batches.get(b.kind)!, u = used.get(b.kind)!; let v = 0;
      if (b.loop) {
        const L = b.loop.path, len = L.length, V = b.loop.v, room = b.loop.room, s = (((b.s0 + V * t + Math.sin(t * 0.021 + b.ph) * 14) % len) + len) % len; v = V + Math.cos(t * 0.021 + b.ph) * 0.29;
        const span = Math.max(8, S.L * 0.9), at = (q: number) => L.at(((q % len) + len) % len, this.o), a = at(s - span / 2), ax = a.x, az = a.z, e = at(s + span / 2), dx = e.x - ax, dz = e.z - az, d = Math.hypot(dx, dz) || 1, m = at(s);
        b.h = Math.atan2(dx, -dz); b.y = m.y; let x = m.x - dz / d * b.lane, z = m.z + dx / d * b.lane;
        // give way: slide sideways as far as the water allows, never jump
        let want = 0; const from = (qx: number, qz: number, near: number) => { const px = x - qx, pz = z - qz, dd = Math.hypot(px, pz); if (dd < near) want += (near - dd) * (px * -dz + pz * dx >= 0 ? 1 : -1); }; if (this.avoid) from(this.avoid.x, this.avoid.z, this.avoid.r + S.L * 0.5 + 25);
        if (b.seen < 900) for (const c of close) if (c !== b) from(c.x, c.z, (S.L + BOATS[c.kind].L) * 0.5 + 6);
        b.push += (clamp(want, -room - b.lane, room - b.lane) - b.push) * damp(0.5, f.dt); x += -dz / d * b.push; z += dx / d * b.push; b.x = x; b.z = z;
      }
      const dist = Math.hypot(b.x - cam.x, b.z - cam.z), near = dist < S.near ? 0 : 1; b.seen = dist; if (dist > (b.kind === 'cargo' ? 9000 : 3500) || drawn >= this.max) continue;
      if (!b.loop && this.avoid && Math.hypot(b.x - this.avoid.x, b.z - this.avoid.z) < this.avoid.r + S.L * 0.5) continue; drawn++;
      const R = S.roll * (0.5 + wind), tt = t + b.ph; this.e.set(R * Math.sin(tt * 0.9) * 0.018, -b.h, R * Math.sin(tt * 1.15 + 1) * 0.045 - (S.heel && b.loop ? S.heel : 0)); this.q.setFromEuler(this.e); this.sc.setScalar(b.size); this.m.compose(this.p.set(b.x, b.y + R * Math.sin(tt * 1.3) * 0.05, b.z), this.q, this.sc);
      const im = near ? B.far : B.near, i = u[near]++; im.setMatrixAt(i, this.m); (im.geometry.getAttribute('iTintA') as THREE.InstancedBufferAttribute).setXYZ(i, b.a.r, b.a.g, b.a.b); (im.geometry.getAttribute('iTintB') as THREE.InstancedBufferAttribute).setXYZ(i, b.b.r, b.b.g, b.b.b);
      if (night) for (const q of S.lights) { this.p.set(q[0], q[1], q[2]).applyMatrix4(this.m); c.set(q[3]); gp.position.setXYZ(l, this.p.x, this.p.y, this.p.z); gp.color.setXYZ(l, c.r, c.g, c.b); gp.aSize.setX(l++, q[4]); }
      if (v > 0.8 && dist < 1500) { this.e.set(0, -b.h, 0); this.m.compose(this.p.set(b.x, b.y, b.z), this.q.setFromEuler(this.e), this.sc.set(1, 1, 1)); this.wakes.setMatrixAt(w, this.m); wa.setXYZW(w++, S.L * b.size * 0.97, S.B * b.size, S.wake * smooth(v / 3.2), 1e5); }
    }
    for (const [k, B] of this.batches) { const u = used.get(k)!; [B.near, B.far].forEach((x, i) => { x.count = u[i]; x.visible = u[i] > 0; if (u[i]) { x.instanceMatrix.needsUpdate = true; x.geometry.getAttribute('iTintA').needsUpdate = true; x.geometry.getAttribute('iTintB').needsUpdate = true; } }); }
    this.wakes.count = w; this.wakes.visible = w > 0; this.wakes.instanceMatrix.needsUpdate = true; wa.needsUpdate = true;
    this.glow.visible = night && l > 0; if (night) { this.glow.geometry.setDrawRange(0, l); for (const k of ['position', 'color', 'aSize']) gp[k].needsUpdate = true; }
  }
  /** shared model geometry stays cached; everything per instance is freed */
  dispose() { this.object.removeFromParent(); this.mat.dispose(); this.wakeMat.dispose(); for (const b of this.batches.values()) this.free(b); this.batches.clear(); this.boats = []; this.wakes.geometry.dispose(); this.wakes.dispose(); this.glow.geometry.dispose(); }
}
