/** Generic modern 12 m three-door low-floor city bus. Own design, no real model or livery. */
import * as THREE from 'three';
import { clamp, lerp, type Polyline3 } from '../../core/math';
import { VEHICLES } from '../../contracts';
import {
  DoorLeaves, Geo, Lamp, Passengers, Pat, S, SignAtlas, VehicleMaterials, beamGeometry, blobGeometry, blobMaterial, curvature, densify, doorLeaves, figure, figureColors, frameHeading, inside, mirrorSpec, paintNextStop, paintPlate, placeRigid, plateSize, roundRect, setFrame, shade, surf, wheel,
  type PersonPlace, type Surf, type V2, type V3, type Vehicle, type VehicleOptions, type VehicleState,
} from './base';

// main dimensions (metres). Doors, reader and seat come from VEHICLES.bus.
const SPEC = VEHICLES.bus, FLOOR = SPEC.floor, HW = 1.275, WAIST = 1.02, BAND = 2.52, CANT = 2.66, ROOF = 2.88;
const ZF = -5.4, ZR = 5.65, NF = 0.6, NR = 0.35;         // where the flat sides end; depth of the bowed front and rear
const AXF = -3.25, AXR = 2.55, WR = 0.48, ARCH = 0.53, AY = 0.47;
const DOORS = SPEC.doors, DTOP = 2.4;
const half = (y: number) => (y <= WAIST ? HW : lerp(HW, 1.24, (y - WAIST) / (CANT - WAIST)));

/** bowed end as a table of [x, depth] by arc length, for a half width of HW */
function bow(depth: number, n: number) {
  const N = 240, pts: V2[] = []; for (let i = 0; i <= N; i++) { const f = (i / N - 0.5) * Math.PI, p = 2 / n; pts.push([Math.sign(Math.sin(f)) * Math.abs(Math.sin(f)) ** p * HW, Math.abs(Math.cos(f)) ** p * depth]); }
  const cum = [0]; for (let i = 1; i <= N; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); const L = cum[N] / 2;
  return { L, at(u: number): V2 { const s = clamp(u + L, 0, cum[N]); let lo = 0, hi = N - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; cum[m] <= s ? lo = m : hi = m - 1; } const t = (s - cum[lo]) / (cum[lo + 1] - cum[lo] || 1); return [lerp(pts[lo][0], pts[lo + 1][0], t), lerp(pts[lo][1], pts[lo + 1][1], t)]; } };
}
const FB = bow(NF, 4.2), RB = bow(NR, 5);
const rakeF = (y: number) => (y < 0.45 ? (0.45 - y) * 0.22 : y < 1 ? 0 : (y - 1) ** 1.35 * 0.115), rakeR = (y: number) => (y < 0.5 ? (0.5 - y) * 0.25 : y > 1.5 ? (y - 1.5) * 0.045 : 0);
type Skin = (u: number, y: number) => V3;
/** front / rear skin: u = metres along the bow from the centre line (+ = right), y = height */
const front: Skin = (u, y) => { const [x, d] = FB.at(u); return [x * half(y) / HW, y, ZF - d * (1 - rakeF(y) / NF)]; };
const rear: Skin = (u, y) => { const [x, d] = RB.at(u); return [x * half(y) / HW, y, ZR + d * (1 - rakeR(y) / NR)]; };
const FL = FB.L, RL = RB.L;
function skinNormal(P: Skin, u: number, y: number, sg: number): V3 { const e = 0.01, a = P(u - e, y), b = P(u + e, y), c = P(u, y - e), d = P(u, y + e), x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]], n = [x[1] * v[2] - x[2] * v[1], x[2] * v[0] - x[0] * v[2], x[0] * v[1] - x[1] * v[0]], l = Math.hypot(n[0], n[1], n[2]) || 1; return [n[0] / l * sg, n[1] / l * sg, n[2] / l * sg]; }
const off = (P: Skin, sg: number, d: number): Skin => (u, y) => { const p = P(u, y), n = skinNormal(P, u, y, sg); return [p[0] + n[0] * d, p[1] + n[1] * d, p[2] + n[2] * d]; };
const steps = (a: number, b: number, max: number, extra: number[] = []) => { const n = Math.max(1, Math.ceil((b - a) / max)), r = Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); for (const e of extra) if (e > a + 1e-4 && e < b - 1e-4 && !r.some((q) => Math.abs(q - e) < 1e-4)) r.push(e); return r.sort((x, y) => x - y); };

/** Patches on the bowed front (sg -1 looks to -Z because du x dy does) or rear. */
class SkinPainter {
  constructor(private g: Geo, private P: Skin, private sg: 1 | -1) {}
  /** rectangle in (u,y), rounded corners r, lifted by d; `th` > 0 closes the edges towards the body */
  patch(u0: number, u1: number, y0: number, y1: number, s: Surf, d = 0, r = 0, o: { th?: number; nv?: number; step?: number; edge?: Surf } = {}) {
    const Q = d ? off(this.P, this.sg, d) : this.P, c = r > 0 ? [0.08, 0.3, 0.62].map((k) => r * k) : [], us = steps(u0, u1, o.step ?? 0.11, r > 0 ? [...c, r, ...c.map((v) => u1 - u0 - v), u1 - u0 - r].map((v) => u0 + v) : []), ins = (u: number) => { const t = Math.min(u - u0, u1 - u); return t >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - t) ** 2)); };
    const n0 = skinNormal(this.P, (u0 + u1) / 2, (y0 + y1) / 2, this.sg), nv = o.nv ?? Math.max(1, Math.round((y1 - y0) / 0.4)), W = u1 - u0;
    this.g.grid(us.length - 1, nv, (a, v) => { const u = u0 + a * W, h = ins(u); return Q(u, lerp(y0 + h, y1 - h, v)); }, s, { face: n0, us: us.map((u) => (u - u0) / W) });
    if (o.th) { const B = off(this.P, this.sg, d - o.th), ring: V2[] = [...us.map((u) => [u, y0 + ins(u)] as V2), ...us.slice().reverse().map((u) => [u, y1 - ins(u)] as V2)]; ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-5) return; const A = Q(p[0], p[1]), C = Q(q[0], q[1]), D = B(q[0], q[1]), E = B(p[0], p[1]); this.sg > 0 ? this.g.quad(E, D, C, A, o.edge ?? s) : this.g.quad(A, C, D, E, o.edge ?? s); }); }
  }
  /** ring around a rounded opening, with an inward reveal */
  ring(u0: number, u1: number, y0: number, y1: number, hole: [number, number, number, number, number], s: Surf, depth = 0.05, back?: Surf) {
    const n = skinNormal(this.P, (u0 + u1) / 2, (y0 + y1) / 2, this.sg);
    this.g.plate(densify([[u0, y0], [u1, y0], [u1, y1], [u0, y1]], 0.1), [densify(roundRect(hole[0], hole[1], hole[2], hole[3], hole[4], 4), 0.1)], this.P, n, s, { thick: [0, 0, n[2] > 0 ? -depth : depth], rim: false, normal: (u, y) => skinNormal(this.P, u, y, this.sg), back: back ?? null });
  }
}

interface Paint { body: Surf; upper: Surf; dark: Surf; black: Surf; seam: Surf; trim: Surf }
const wallMap = (sd: 1 | -1, d = 0) => (z: number, y: number): V3 => [sd * (half(y) + d), y, z];

function outsideShell(g: Geo, gl: Geo, P: Paint) {
  const F = new SkinPainter(g, front, -1), R = new SkinPainter(g, rear, 1), liner = inside(surf(0xc9ccca, 0.7), 0.5), linerD = inside(surf(0x868c8f, 0.7), 0.5), edge = surf(0x15171a, 0.6);
  // ---- sides ----
  const winR: [number, number][] = [[-4.03, -2.3], [-2.21, -0.5], [1.0, 3.24], [4.75, 5.52]], winL: [number, number][] = [[-5.28, -4.24], [-4.14, -2.3], [-2.21, -0.44], [-0.35, 1.42], [1.51, 3.24], [3.33, 4.98]];
  for (const sd of [1, -1] as const) {
    const cut = sd > 0 ? DOORS.map((d) => [d.z - d.w / 2 - 0.02, d.z + d.w / 2 + 0.02] as const) : [], segs: [number, number][] = []; let z = ZF; for (const [a, b] of cut) { segs.push([z, a]); z = b; } segs.push([z, ZR]);
    const face: V3 = [sd, 0, 0], th: V3 = [-0.065 * sd, 0, 0], M = wallMap(sd);
    for (const [a, b] of segs) {
      // lower panel with wheel arches
      const o: V2[] = [[a, 0.24]]; for (const ax of [AXF, AXR]) if (ax > a && ax < b) { const x0 = Math.sqrt(ARCH * ARCH - (AY - 0.24) ** 2), t0 = Math.atan2(0.24 - AY, x0); for (let i = 0; i <= 18; i++) { const t = lerp(Math.PI - t0, t0, i / 18); o.push([ax + Math.cos(t) * ARCH, AY + Math.sin(t) * ARCH]); } } o.push([b, 0.24], [b, WAIST], [a, WAIST]);
      g.plate(o, [], M, face, P.body, { thick: th, back: b - a > 0.2 ? liner : linerD, edge });
      const win = (sd > 0 ? winR : winL).filter(([p, q]) => p > a - 0.01 && q < b + 0.01);
      g.plate([[a, WAIST], [b, WAIST], [b, BAND], [a, BAND]], win.map(([p, q]) => roundRect(p, sd < 0 && p < -5 ? 1.0 + 0.09 : 1.09, q, 2.43, 0.055, 4)), M, face, P.black, { thick: th, back: linerD, edge });
      for (const [p, q] of win) {
        const big = q - p > 1.2; gl.plate(roundRect(p, 1.09, q, 2.43, 0.055, 4), [], wallMap(sd, -0.012), face, surf(0x0d1a1c, 0.05, 0, { occ: 0.34 }));
        if (big) { for (const s of [1, -1]) g.plate([[p, 2.055], [q, 2.055], [q, 2.075], [p, 2.075]], [], wallMap(sd, s > 0 ? -0.008 : -0.018), [sd * s, 0, 0], S.blackMatt); g.at(sd * (half(2.1) - 0.05), 2.1, (p + q) / 2, () => g.box(0.03, 0.03, 0.12, inside(S.blackMatt), 0.008)); }
      }
      for (let i = 1; i < win.length; i++) { const m = (win[i - 1][1] + win[i][0]) / 2; g.plate([[m - 0.006, WAIST + 0.01], [m + 0.006, WAIST + 0.01], [m + 0.006, BAND], [m - 0.006, BAND]], [], wallMap(sd, 0.0015), face, S.rubber); }
      // skirt joints and flaps
      for (const zz of [-5.05, -3.95, -2.55, -1.55, -0.55, 1.05, 1.85, 3.2, 3.95, 4.7, 5.3]) if (zz > a + 0.08 && zz < b - 0.08) g.plate([[zz - 0.004, 0.26], [zz + 0.004, 0.26], [zz + 0.004, 0.9], [zz - 0.004, 0.9]], [], wallMap(sd, 0.0015), face, P.seam);
    }
    for (const [a, b] of cut) { // sill and door header
      g.plate([[a, 0.24], [b, 0.24], [b, FLOOR - 0.025], [a, FLOOR - 0.025]], [], M, face, P.dark, { thick: th, edge }); g.plate([[a, DTOP + 0.01], [b, DTOP + 0.01], [b, BAND], [a, BAND]], [], M, face, P.black, { thick: th, back: linerD, edge });
      g.at(sd * (half(BAND) + 0.004), (DTOP + BAND) / 2 + 0.004, (a + b) / 2, () => g.box(0.012, 0.03, 0.3, surf(0x7dff9a, 0.3, 0, { lamp: Lamp.Door }), 0.005));
    }
    g.plate([[ZF, BAND], [ZR, BAND], [ZR, CANT], [ZF, CANT]], [], M, face, P.upper, { thick: th, back: null, edge });
    // rubber line between band and waist, accent bead, arch lips, side markers and indicators
    g.at(0, 0, 0, () => { for (const [a, b] of segs) if (b - a > 0.1) g.plate([[a, WAIST - 0.012], [b, WAIST - 0.012], [b, WAIST + 0.004], [a, WAIST + 0.004]], [], wallMap(sd, 0.003), face, S.blackMatt); });
    for (const ax of [AXF, AXR]) { const pts: V3[] = []; const t0 = Math.asin((0.25 - AY) / ARCH); for (let i = 0; i <= 20; i++) { const t = lerp(Math.PI - t0, t0, i / 20); pts.push([sd * (HW - 0.004), AY + Math.sin(t) * (ARCH + 0.004), ax + Math.cos(t) * (ARCH + 0.004)]); } g.tube(pts, 0.013, 5, S.rubber, { caps: true });
      g.grid(16, 2, (u, v) => { const t = lerp(-0.25, Math.PI + 0.25, u); return [sd * lerp(HW - 0.03, 0.62, v), AY + Math.sin(t) * (ARCH + 0.012), ax + Math.cos(t) * (ARCH + 0.012)]; }, S.under, { face: [0, -1, 0] }); g.plate(roundRect(ax - 0.62, 0.2, ax + 0.62, 1.03, 0.2), [], (a, y) => [sd * 0.62, y, a], face, S.under); }
    for (const zz of [-5.6 + 0.5, -1.0, 1.5, 4.85]) if (!(sd > 0 && cut.some(([a, b]) => zz > a - 0.1 && zz < b + 0.1))) g.at(sd * HW, 0.62, zz, () => g.pad(roundRect(-0.055, -0.016, 0.055, 0.016, 0.014, 3), 0, 0.012, 0.005, S.marker), sd * Math.PI / 2);
    g.at(sd * HW, 0.86, sd > 0 ? -4.0 : -3.95, () => { g.pad(roundRect(-0.075, -0.026, 0.075, 0.026, 0.022, 3), 0, 0.016, 0.006, sd > 0 ? S.indR : S.indL); }, sd * Math.PI / 2);
  }
  // service flap grilles at the engine (left rear) and fuel/charge flap
  g.at(-HW - 0.001, 0.62, 4.45, () => g.pad(roundRect(-0.52, -0.22, 0.52, 0.22, 0.03), 0, 0.01, 0.005, surf(0x2b2e31, 0.6, 0, { pat: Pat.Louvre })), -Math.PI / 2);
  g.at(-HW - 0.001, 1.45, 5.32, () => g.pad(roundRect(-0.24, -0.3, 0.24, 0.3, 0.03), 0, 0.01, 0.005, surf(0x2b2e31, 0.6, 0, { pat: Pat.Louvre })), -Math.PI / 2);
  g.at(HW, 0.62, 2.0 - 0.55, () => { g.pad(roundRect(-0.12, -0.12, 0.12, 0.12, 0.03), 0, 0.006, 0.003, P.body); }, Math.PI / 2);

  // ---- front mask ----
  F.patch(-FL, FL, 0.24, 0.38, P.dark, 0, 0, { nv: 1 }); F.patch(-FL, FL, 0.38, WAIST, P.body, 0, 0, { nv: 3 });
  const uw = 1.12; F.patch(-FL, -uw, WAIST, CANT, P.black, 0, 0, { nv: 4 }); F.patch(uw, FL, WAIST, CANT, P.black, 0, 0, { nv: 4 });
  F.ring(-uw, uw, WAIST, CANT, [-1.07, 1.1, 1.07, 2.6, 0.1], P.black, 0.05, linerD);
  { const G = new SkinPainter(gl, front, -1); G.patch(-1.07, 1.07, 1.1, 2.6, surf(0x0d1a1c, 0.04, 0, { occ: 0.16 }), -0.012, 0.1, { nv: 4, step: 0.12 }); G.patch(-1.0, 1.0, 2.2, 2.6, surf(0x050607, 0.05, 0, { occ: 0.3 }), -0.016, 0.02, { nv: 1, step: 0.12 }); }
  // black valance under the windscreen, wiper bay, headlight bands
  F.patch(-0.98, 0.98, 0.93, 1.03, P.black, 0.006, 0.03, { nv: 1, th: 0.008 }); F.patch(-1.32, 1.32, 0.868, 0.9, P.trim, 0.005, 0.014, { nv: 1, th: 0.006 });
  for (const s of [-1, 1] as const) {
    const U = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a]), ind = s > 0 ? S.indR : S.indL;
    F.patch(...U(0.66, 1.34), 0.585, 0.795, S.gloss, 0.012, 0.075, { nv: 2, th: 0.02, step: 0.05 });
    F.patch(...U(0.73, 1.27), 0.608, 0.624, S.drl, 0.0145, 0.007, { nv: 1, step: 0.05 }); F.patch(...U(1.262, 1.278), 0.615, 0.755, S.drl, 0.0145, 0.007, { nv: 2 }); F.patch(...U(0.75, 1.2), 0.755, 0.77, ind, 0.0145, 0.007, { nv: 1, step: 0.05 });
    for (const u of [0.83, 1.0, 1.14]) { const p = front(s * u, 0.69), n = skinNormal(front, s * u, 0.69, -1); g.at(p[0] + n[0] * 0.004, p[1], p[2] + n[2] * 0.004, () => g.at(0, 0, 0, () => { const R = u === 1.14 ? 0.035 : 0.052; g.lathe([[R + 0.008, 0.002], [R + 0.008, 0.016], [R, 0.018], [R - 0.006, 0.01]], 18, S.chrome); g.ball([0, 0.003, 0], [R, 0.018, R], 14, u === 1.14 ? S.drl : S.head, { v0: 0.5, rows: 3 }); }, 0, Math.PI / 2), Math.atan2(n[0], n[2])); }
    F.patch(...U(0.8, 1.06), 0.445, 0.515, S.blackMatt, 0.004, 0.03, { nv: 1, th: 0.01 }); F.patch(...U(0.86, 1.0), 0.458, 0.502, S.markerWhite, 0.008, 0.02, { nv: 1 });
  }
  F.patch(-0.6, 0.6, 0.29, 0.37, surf(0x222427, 0.6, 0, { pat: Pat.Louvre }), 0.004, 0.02, { nv: 1, th: 0.008 }); F.patch(-0.36, 0.36, 0.425, 0.565, P.dark, 0.006, 0.02, { nv: 1, th: 0.012 });
  F.patch(-0.62, -0.612, 0.42, 0.88, P.seam, 0.0015); F.patch(0.612, 0.62, 0.42, 0.88, P.seam, 0.0015); F.patch(-0.612, 0.612, 0.572, 0.578, P.seam, 0.0015, 0, { nv: 1 });
  for (const s of [-1, 1]) F.patch(s * 0.5 - 0.055, s * 0.5 + 0.055, 2.625, 2.645, S.markerWhite, 0.008, 0.008, { nv: 1, th: 0.008 });
  // wipers, parked low
  for (const [u, dir, len] of [[0.62, -1, 0.92], [-0.42, -1, 0.6]] as const) {
    const W = off(front, -1, 0.045), B = off(front, -1, 0.016), a = W(u, 1.03), e = W(u + dir * len * 0.62, 1.2); g.tube([off(front, -1, 0.01)(u, 1.0), a, W(u + dir * len * 0.3, 1.13), e], [0.02, 0.016, 0.011, 0.008], 6, S.blackMatt, { caps: true });
    const bl: V3[] = []; for (let i = 0; i <= 6; i++) { const t = i / 6; bl.push(B(u + dir * (len * 0.12 + len * t), 1.135 + 0.1 * t)); } g.tube(bl, 0.009, 5, S.rubber, { caps: true, flat: 2 });
  }

  // ---- rear ----
  const uy = [-1.0, 1.0]; R.patch(-RL, RL, 0.24, 0.42, P.dark, 0, 0, { nv: 1 }); R.patch(-RL, RL, 0.42, 1.5, P.body, 0, 0, { nv: 2 }); R.patch(-RL, RL, 2.5, CANT, P.upper, 0, 0, { nv: 1 });
  R.patch(-RL, uy[0], 1.5, 2.5, P.body, 0, 0, { nv: 2 }); R.patch(uy[1], RL, 1.5, 2.5, P.body, 0, 0, { nv: 2 }); R.ring(-1, 1, 1.5, 2.5, [-0.93, 1.57, 0.93, 2.2, 0.08], P.black, 0.06, linerD);
  new SkinPainter(gl, rear, 1).patch(-0.93, 0.93, 1.57, 2.2, surf(0x0a1214, 0.05, 0, { occ: 0.5 }), -0.012, 0.08, { nv: 2, step: 0.15 }); 
  R.patch(-0.78, 0.78, 0.62, 1.28, P.seam, 0.002, 0.04, { nv: 2 }); R.patch(-0.77, 0.77, 0.63, 1.27, P.body, 0.004, 0.035, { nv: 2 }); R.patch(-0.62, 0.62, 0.72, 1.0, surf(0x24272a, 0.6, 0, { pat: Pat.Louvre }), 0.009, 0.03, { nv: 1, th: 0.008 });
  R.patch(-0.34, 0.34, 1.06, 1.22, P.dark, 0.008, 0.02, { nv: 1, th: 0.008 });
  for (const s of [-1, 1] as const) {
    const U = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a]); R.patch(...U(1.0, 1.2), 0.62, 1.42, S.gloss, 0.01, 0.06, { nv: 3, th: 0.014, step: 0.04 });
    const lampAt = (y: number, sf: Surf, r = 0.072) => { const u = s * 1.1, p = rear(u, y), n = skinNormal(rear, u, y, 1); g.at(p[0] + n[0] * 0.01, y, p[2] + n[2] * 0.01, () => g.at(0, 0, 0, () => { g.lathe([[r + 0.008, 0], [r + 0.008, 0.012], [r, 0.014], [r - 0.004, 0.006]], 20, S.chrome); g.ball([0, 0.002, 0], [r - 0.003, 0.014, r - 0.003], 16, sf, { v0: 0.5, rows: 3 }); if (sf === S.tail) g.lathe([[r * 0.62, 0.012], [r * 0.6, 0.02], [r * 0.36, 0.021], [r * 0.34, 0.012]], 16, S.brake); }, 0, Math.PI / 2), Math.atan2(n[0], n[2])); };
    lampAt(1.32, S.tail); lampAt(1.15, S.tail); lampAt(0.98, s > 0 ? S.indR : S.indL); lampAt(0.81, S.reverse, 0.06); R.patch(...U(1.03, 1.17), 0.655, 0.695, S.markerRed, 0.014, 0.012, { nv: 1 });
    R.patch(...U(0.86, 0.96), 0.33, 0.37, S.markerRed, 0.006, 0.012, { nv: 1 }); R.patch(s * 0.7 - 0.05, s * 0.7 + 0.05, 2.6, 2.625, S.markerRed, 0.006, 0.01, { nv: 1, th: 0.006 });
  }
  R.patch(-0.24, 0.24, 2.535, 2.565, S.brake, 0.008, 0.012, { nv: 1, th: 0.008 });

  // ---- roof ----
  const loop: { x: number; z: number; nx: number; nz: number }[] = []; const add = (P0: Skin, sg: 1 | -1, L: number, rev: boolean) => { const us = steps(-L, L, 0.22, [-L + 0.05, -L + 0.12, -L + 0.2, L - 0.05, L - 0.12, L - 0.2]); for (const u of rev ? us.reverse() : us) { const p = P0(u, CANT), n = skinNormal(P0, u, CANT, sg), l = Math.hypot(n[0], n[2]); loop.push({ x: p[0], z: p[2], nx: n[0] / l, nz: n[2] / l }); } };
  add(front, -1, FL, false); add(rear, 1, RL, true); loop.push(loop[0]); const NL = loop.length - 1;
  const cove = (o: number, i: number, y: number, k = 1): V3 => { const q = loop[i]; return [q.x - q.nx * o * k, y, q.z - q.nz * o * (Math.abs(q.nz) > 0.5 ? 1.5 : 1) * k]; };
  g.grid(NL, 4, (u, v) => { const a = v * Math.PI / 2; return cove(0.2 * (1 - Math.cos(a)), Math.round(u * NL), CANT + (ROOF - CANT) * Math.sin(a)); }, P.upper, { face: [0, 1, 0], wrapU: true });
  // lid: strips between mirrored outline points, from the nose to the tail
  const nf = steps(-FL, FL, 0.22, [-FL + 0.05, -FL + 0.12, -FL + 0.2, FL - 0.05, FL - 0.12, FL - 0.2]).length, lid: [V3, V3][] = []; for (let k = (nf - 1) >> 1; k >= 0; k--) lid.push([cove(0.2, k, ROOF), cove(0.2, nf - 1 - k, ROOF)]); for (let i = nf, j = NL - 1; i <= j; i++, j--) lid.push([cove(0.2, j, ROOF), cove(0.2, i, ROOF)]);
  g.grid(1, lid.length - 1, (u, v) => lid[Math.round(v * (lid.length - 1))][u > 0.5 ? 1 : 0], P.upper, { face: [0, 1, 0] });
  const unit = (z: number, w: number, d: number, h: number, s: Surf, f: () => void) => g.at(0, ROOF - 0.005, z, () => { g.at(0, 0, 0, () => g.pad(roundRect(-w / 2, -d / 2, w / 2, d / 2, 0.14, 4), 0, h, 0.05, s), 0, -Math.PI / 2); f(); });
  const cover = surf(shade(P.upper.color, 0.93), 0.5), gr = surf(0x33373b, 0.6, 0, { pat: Pat.Perf });
  unit(-2.1, 1.7, 2.3, 0.2, cover, () => { for (const x of [-0.42, 0.42]) for (const z of [-0.6, 0.35]) g.at(x, 0.2, z, () => { g.cyl(0.26, 0.012, 20, S.blackMatt, 0.004); g.lathe([[0.21, 0.013], [0.05, 0.013]], 20, gr); g.cyl(0.05, 0.02, 10, S.darkSteel); }); for (const s of [-1, 1]) g.at(s * 0.852, 0.09, 0, () => g.pad(roundRect(-0.9, -0.045, 0.9, 0.045, 0.02), 0, 0.004, 0.002, surf(0x33373b, 0.6, 0, { pat: Pat.Louvre })), s * Math.PI / 2); });
  unit(3.1, 1.9, 3.6, 0.21, cover, () => { for (const z of [-0.9, 0, 0.9]) g.at(0, 0.211, z, () => { g.box(1.7, 0.004, 0.012, P.seam); }); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) g.at(s * 0.952, 0.1, -1.3 + i * 0.86, () => g.pad(roundRect(-0.28, -0.05, 0.28, 0.05, 0.02), 0, 0.004, 0.002, surf(0x33373b, 0.6, 0, { pat: Pat.Louvre })), s * Math.PI / 2); });
  unit(0.35, 0.8, 0.8, 0.07, surf(shade(P.upper.color, 0.86), 0.5), () => { for (const s of [-1, 1]) g.at(s * 0.44, 0.03, 0, () => g.box(0.05, 0.03, 0.14, S.blackMatt, 0.008)); }); unit(-4.5, 0.75, 0.75, 0.06, surf(shade(P.upper.color, 0.86), 0.5), () => {});
  g.tube([[0.45, ROOF, -3.75], [0.45, ROOF + 0.05, -3.75], [0.45, ROOF + 0.2, -3.62]], [0.03, 0.012, 0.004], 6, S.blackMatt); g.at(-0.4, ROOF, -3.8, () => g.pad(roundRect(-0.06, -0.09, 0.06, 0.09, 0.05), 0, 0.05, 0.025, S.blackMatt), 0, -Math.PI / 2);

  // ---- mirrors: arms from the top corners ----
  for (const s of [-1, 1] as const) {
    const p = front(s * 1.2, 2.56), mx = s * 1.47, mz = -6.02; g.tube([[p[0] - s * 0.03, 2.56, p[2] + 0.03], [p[0] + s * 0.1, 2.62, p[2] - 0.22], [mx, 2.56, mz], [mx, 2.36, mz]], [0.034, 0.03, 0.026, 0.024], 8, S.blackMatt, { bend: 0.1, caps: true });
    g.at(mx, 2.08, mz, () => { g.at(0, 0, 0, () => { g.pad(roundRect(-0.125, -0.27, 0.125, 0.27, 0.07, 4), -0.02, 0.09, 0.05, surf(0x141618, 0.35), { back: true }); }, Math.PI); g.at(0, 0.07, 0.022, () => g.pad(roundRect(-0.105, -0.165, 0.105, 0.17, 0.05), 0, 0.002, 0, S.chrome)); g.at(0, -0.185, 0.022, () => g.pad(roundRect(-0.105, -0.06, 0.105, 0.055, 0.04), 0, 0.002, 0, S.chrome, { bulge: 0.012 })); }, s * -0.12);
  }
  // underbody; the inner tyres of the twin rear wheels never show their rotation
  for (const s of [-1, 1]) g.at(s * 0.68, WR, AXR, () => g.at(0, 0, 0, () => g.lathe([[0.2, 0], [WR - 0.02, 0], [WR, 0.03], [WR, 0.22], [WR - 0.02, 0.25], [0.2, 0.25]], 20, S.tyre), 0, 0, -s * Math.PI / 2));
  for (const [a, b, w] of [[-5.75, AXF - 0.6, 1.2], [AXF - 0.6, AXF + 0.6, 0.62], [AXF + 0.6, AXR - 0.6, 1.2], [AXR - 0.6, AXR + 0.6, 0.5], [AXR + 0.6, 5.8, 1.2]]) g.quad([-w, 0.235, b], [-w, 0.235, a], [w, 0.235, a], [w, 0.235, b], S.under); g.at(0, 0.23, -1.5, () => g.box(0.7, 0.1, 2.2, S.under)); g.at(0, 0.25, 4.6, () => g.box(1.6, 0.18, 1.6, S.under));
}

interface Fit { seats: PersonPlace[]; stands: PersonPlace[] }
function interior(g: Geo, gl: Geo, o: VehicleOptions, at: { fabric: Surf; rail: Surf }): Fit {
  const grey = inside(surf(0xbfc3c2, 0.65)), shell = inside(surf(0x34383e, 0.55), 0.4), dark = inside(surf(0x23262a, 0.6), 0.35), floor = inside(surf(0x5c6467, 0.7, 0, { pat: Pat.Vinyl }), 0.42), rail = inside(at.rail, 0.55), fabric = inside(at.fabric, 0.45), yellow = inside(surf(0xe9b11e, 0.6), 0.5), steel = inside(S.steel, 0.5), white = inside(surf(0xe6e6e1, 0.6), 0.5), glassP = surf(0x9fc0c0, 0.05, 0, { occ: 0.1 }), F = FLOOR;
  const seats: PersonPlace[] = [], stands: PersonPlace[] = [];
  // floor, raised rear, ceiling
  g.plate([[-1.18, -5.35], [-0.7, -5.75], [0.7, -5.75], [1.18, -5.35], [1.215, -5.3], [1.215, 5.6], [-1.215, 5.6], [-1.215, -5.3]], [], (x, z) => [x, F, z], [0, 1, 0], floor);
  for (const d of DOORS) { g.at(1.16, F, d.z, () => { g.box(0.12, 0.008, d.w, yellow, 0.003, [0, 0.002, 0]); g.box(0.16, 0.006, d.w, inside(surf(0x2a2d30, 0.8, 0, { pat: Pat.Rib })), 0, [-0.15, 0.002, 0]); }); }
  const ceil = inside(surf(0xd9dad5, 0.75), 0.4); g.quad([-0.62, 2.68, 5.6], [-0.62, 2.68, -5.6], [0.62, 2.68, -5.6], [0.62, 2.68, 5.6], ceil);
  for (const s of [-1, 1] as const) {
    g.grid(1, 4, (u, v) => { const t = v * Math.PI / 2; return [s * lerp(0.62, 1.19, Math.sin(t) ** 0.9), lerp(2.68, 2.445, 1 - Math.cos(t)), lerp(-5.6, 5.6, u)]; }, inside(surf(0xcfd1cd, 0.7), 0.42), { face: [-s, -1, 0] });
    for (let z = -4.6; z < 5.2; z += 1.32) g.at(s * 0.6, 2.672, z, () => { g.box(0.13, 0.02, 1.2, white, 0.006); g.box(0.09, 0.008, 1.14, surf(0xfff6e6, 0.4, 0, { lamp: Lamp.Cabin, inside: true }), 0, [0, -0.011, 0]); });
    for (let z = -3.4; z < 5.2; z += 1.65) g.at(s * 0.98, 2.585, z, () => g.pad(roundRect(-0.5, -0.09, 0.5, 0.09, 0.01, 1), 0, 0.006, 0.003, inside(surf(0xf0efe8, 0.4), 0.5), { side: steel }), -s * Math.PI / 2, 0.72);
  }
  g.at(0, 2.68, 0.35, () => { g.box(0.78, 0.05, 0.78, white, 0.02); g.box(0.5, 0.02, 0.5, inside(surf(0x9fb0b4, 0.3)), 0.01, [0, -0.03, 0]); });
  // inner linings of the ends
  g.plate(roundRect(-1.2, 0.34, 1.2, 1.57, 0.02), [], (x, y) => [x, y, 5.6], [0, 0, -1], grey); g.plate([[-1.2, 2.2], [1.2, 2.2], [1.2, 2.7], [-1.2, 2.7]], [], (x, y) => [x, y, 5.6], [0, 0, -1], dark); for (const s of [-1, 1]) g.plate([[s * 0.94, 1.57], [s * 1.21, 1.57], [s * 1.21, 2.2], [s * 0.94, 2.2]], [], (x, y) => [x, y, 5.6], [0, 0, -1], dark);
  g.plate([[-1.1, 2.24], [1.1, 2.24], [1.1, 2.72], [-1.1, 2.72]], [], (x, y) => [x, y, -5.45], [0, 0, 1], dark); g.quad([-1.1, 2.24, -5.45], [1.1, 2.24, -5.45], [1.0, 2.24, -5.8], [-1.0, 2.24, -5.8], dark); g.box(1.94, 0.36, 0.02, dark, 0, [0, 2.42, -5.62]);

  // wheel boxes
  const boxW = inside(surf(0x8f9698, 0.65), 0.42), pod = inside(surf(0x4e5659, 0.7, 0, { pat: Pat.Vinyl }), 0.42);
  // open hoods, so nothing pokes into the wheel wells from inside
  const hood = (s: number, z0: number, z1: number, xi: number) => { const h = 0.73, r = 0.05, pr: V2[] = [[z0, 0], [z0, h - r], [z0 + r * 0.3, h - r * 0.3], [z0 + r, h], [z1 - r, h], [z1 - r * 0.3, h - r * 0.3], [z1, h - r], [z1, 0]]; g.plate(pr, [], (z, y) => [s * xi, F + y, z], [-s, 0, 0], boxW); for (let i = 0; i < pr.length - 1; i++) { const [a, b] = [pr[i], pr[i + 1]], q: [V3, V3, V3, V3] = [[s * xi, F + a[1], a[0]], [s * xi, F + b[1], b[0]], [s * 1.21, F + b[1], b[0]], [s * 1.21, F + a[1], a[0]]]; s > 0 ? g.quad(q[0], q[3], q[2], q[1], boxW) : g.quad(q[0], q[1], q[2], q[3], boxW); } };
  for (const s of [-1, 1]) { hood(s, AXF - 0.6, AXF + 0.6, 0.6); hood(s, AXR - 0.59, AXR + 0.59, 0.6); g.box(0.4, 0.3, 1.22, pod, 0.02, [s * 0.42, F + 0.15, 2.6]); g.box(0.02, 0.022, 1.22, yellow, 0.004, [s * 0.232, F + 0.294, 2.6]); g.box(0.38, 0.022, 0.02, yellow, 0.004, [s * 0.42, F + 0.294, 1.99]); }
  g.box(2.4, 0.3, 1.0, pod, 0.015, [0, F + 0.15, 5.18]); g.box(2.4, 0.024, 0.03, yellow, 0.004, [0, F + 0.293, 4.69]);

  // ---- seats ----
  const seat = (x: number, z: number, y: number, o2: { place?: boolean; legs?: boolean; handle?: boolean; ride?: boolean } = {}) => {
    g.at(x, y, z, () => {
      g.at(0, 0.41, -0.08, () => g.at(0, 0, 0, () => { g.pad(roundRect(-0.215, -0.21, 0.215, 0.21, 0.06, 2), -0.035, 0.005, 0, shell, { back: true }); g.pad(roundRect(-0.2, -0.2, 0.2, 0.195, 0.06, 2), 0.005, 0.05, 0.022, fabric, { bulge: -0.012 }); }, 0, -Math.PI / 2 + 0.06));
      g.at(0, 0.47, 0.17, () => { g.pad(roundRect(-0.198, -0.03, 0.198, 0.575, [0.05, 0.05, 0.1, 0.1], 2), 0, 0.045, 0.022, fabric, { bulge: -0.01 }); }, Math.PI, -0.13); g.at(0, 0.47, 0.17, () => g.pad(roundRect(-0.215, -0.08, 0.215, 0.6, [0.05, 0.05, 0.11, 0.11], 2), 0, 0.034, 0.014, shell, { bulge: 0.012 }), 0, 0.13);
      if (o2.handle !== false) { const tz = 0.17 + 0.6 * 0.13, h = 1.07; g.tube([[-0.13, h - 0.03, tz + 0.012], [-0.13, h + 0.035, tz + 0.02], [0.13, h + 0.035, tz + 0.02], [0.13, h - 0.03, tz + 0.012]], 0.012, 5, rail, { bend: 0.035, steps: 2 }); }
      if (o2.legs !== false) { g.box(0.05, 0.4, 0.05, dark, 0.01, [0, 0.2, -0.02]); g.box(0.3, 0.03, 0.05, dark, 0.01, [0, 0.375, -0.02]); }
    });
    if (!o2.ride && o2.place !== false) seats.push({ x, y, z, heading: 0, sit: true });
  };
  const X = [0.85, 0.4];
  for (const z of [-1.95, -1.12]) for (const s of [-1, 1]) for (const x of X) seat(s * x, z, F);
  for (const x of X) { seat(x, SPEC.ride.pos[2], F, { ride: x === SPEC.ride.pos[0] }); seat(-x, 1.75, F); for (const s of [-1, 1]) seat(s * x, 2.82, F + 0.3, { legs: x < 0.6 }); for (const z of [3.78, 4.52]) seat(-x, z, F); }
  for (const x of [-0.97, -0.485, 0, 0.485, 0.97]) seat(x, 5.22, F + 0.3, { legs: false }); g.box(2.4, 0.42, 0.36, boxW, 0.02, [0, F + 0.5, 5.36]);
  seat(-0.93, AXF + 0.2, F + 0.62, { legs: false }); // above the front wheel, driver side
  // luggage shelf above the other front wheel
  for (const [y, z] of [[1.24, AXF - 0.55], [1.24, AXF + 0.55]] as const) g.tube([[0.72, 1.06, z], [0.72, y, z], [1.18, y, z]], 0.014, 6, rail, { bend: 0.05 }); g.tube([[0.72, 1.24, AXF - 0.55], [0.72, 1.24, AXF + 0.55]], 0.014, 6, rail); g.box(0.46, 0.012, 1.1, inside(S.rubber), 0.004, [0.95, 1.066, AXF]);
  g.at(0.94, 1.07, AXF - 0.1, () => { g.box(0.24, 0.36, 0.5, inside(surf(0x8c3b30, 0.7)), 0.05, [0, 0.19, 0]); g.tube([[0, 0.37, -0.1], [0, 0.42, -0.09], [0, 0.42, 0.09], [0, 0.37, 0.1]], 0.01, 5, dark, { bend: 0.03 }); });

  // wheelchair / pram bay on the left, opposite the middle door
  g.at(-1.0, F, 1.2, () => { g.pad(roundRect(-0.2, 0.55, 0.2, 1.5, 0.08, 3), -0.03, 0.03, 0.02, shell, { back: true }); g.pad(roundRect(-0.17, 0.75, 0.17, 1.46, 0.07, 3), 0.03, 0.07, 0.025, fabric); g.box(0.06, 0.6, 0.05, dark, 0.01, [0, 0.3, 0]); }, Math.PI);
  g.tube([[-1.2, 1.2, -0.35], [-1.13, 1.2, -0.35], [-1.13, 1.2, 1.05], [-1.2, 1.2, 1.05]], 0.016, 7, rail, { bend: 0.04 }); for (const z of [-0.12, 0.36]) g.at(-1.17, F + 0.62, z, () => { g.pad(roundRect(-0.2, -0.18, 0.2, 0.2, 0.05, 3), 0, 0.06, 0.02, fabric, { side: shell }); }, Math.PI / 2);
  g.at(-1.198, 1.0, 0.7, () => g.pad(roundRect(-0.11, -0.11, 0.11, 0.11, 0.02), 0, 0.004, 0.001, inside(surf(0x1f4e9e, 0.5), 0.5)), Math.PI / 2);

  // ---- rails, poles, straps, STOP buttons ----
  const RY = 2.2, stop = (x: number, y: number, z: number, ry: number) => g.at(x, y, z, () => { g.pad(roundRect(-0.03, -0.05, 0.03, 0.05, 0.02, 3), 0.008, 0.045, 0.01, yellow, { back: true }); g.at(0, 0.005, 0.045, () => g.at(0, 0, 0, () => { g.cyl(0.02, 0.008, 12, inside(surf(0xc8281e, 0.35)), 0.003); g.lathe([[0.026, 0.0], [0.026, 0.003], [0.021, 0.003]], 12, surf(0xff4030, 0.3, 0, { lamp: Lamp.Stop, inside: true })); }, 0, Math.PI / 2)); }, ry);
  for (const s of [-1, 1]) { g.tube([[s * 0.4, RY, -3.6], [s * 0.4, RY, 4.85]], 0.016, 8, rail, { caps: true }); for (const z of [-3.0, -0.45, 0.95, 2.3, 4.7]) g.tube([[s * 0.4, RY, z], [s * 0.4, 2.69, z]], 0.012, 6, rail);
    for (const z of [-2.75, -2.4, -1.55, -0.75, 0.1, 0.5, 2.05, 3.35, 3.75, 4.3]) g.at(s * 0.4, RY, z, () => { g.box(0.036, 0.05, 0.03, yellow, 0.008, [0, 0, 0]); g.box(0.024, 0.2, 0.004, yellow, 0, [0, -0.115, 0]); g.tube([[0, -0.2, 0], [0, -0.24, -0.055], [0, -0.31, -0.06], [0, -0.31, 0.06], [0, -0.24, 0.055], [0, -0.2, 0]], 0.01, 5, yellow, { bend: 0.03, steps: 1 }); }); }
  const pole = (x: number, z: number, y0 = F, y1 = 2.69, r = 0.0165) => { g.tube([[x, y0, z], [x, y1, z]], r, 9, rail); g.at(x, y0, z, () => g.lathe([[0.034, 0], [0.03, 0.016], [0.016, 0.02]], 9, rail)); g.at(x, y1 - 0.02, z, () => g.lathe([[0.016, 0], [0.032, 0.008], [0.032, 0.02]], 9, rail)); };
  for (const [x, z] of [[0.7, -4.02], [0.7, -0.46], [0.41, 0.96], [0.7, 3.31], [0.7, 4.69]] as const) pole(x, z); for (const [x, z] of [[-0.17, -1.72], [0.17, -0.86], [-0.17, 2.0], [-0.17, 3.98], [0.2, 2.06], [-0.7, -0.46], [0.2, 3.31]] as const) pole(x, z, z === 2.06 || z === 2.0 ? F + 0.3 : F);
  for (const [x, z, r] of [[0.7, -0.46, 0], [0.7, 3.31, 0], [-0.17, -1.72, 0], [0.17, -0.86, Math.PI], [-0.17, 2.0, Math.PI], [0.2, 2.06, Math.PI], [-0.17, 3.98, 0], [0.41, 0.96, Math.PI]] as const) stop(x, z === 0.96 ? 1.22 : 1.5, z + (r ? -0.012 : 0.012), r);
  stop(1.19, 1.02, 1.62, -Math.PI / 2); // next to the traveller's seat
  // draught screens beside the doors
  for (const z of [-4.02, -0.46, 0.96, 3.31, 4.69]) { gl.quad([0.72, F + 0.66, z], [1.19, F + 0.66, z], [1.19, 2.02, z], [0.72, 2.02, z], glassP); g.box(0.48, 0.56, 0.022, grey, 0.008, [0.95, F + 0.36, z]); g.box(0.47, 0.008, 0.012, steel, 0, [0.955, 2.02, z]); { const y = z === 0.96 ? 1.12 : 1.6; g.tube([[z === 0.96 ? 0.41 : 0.7, y, z], [1.19, y, z]], 0.012, 6, rail); } }

  // ---- card reader ----
  const [rx, ry, rz] = SPEC.reader!; pole(rx, rz + 0.05);
  g.at(rx, ry, rz, () => { g.at(0, 0, 0, () => { g.pad(roundRect(-0.075, -0.13, 0.075, 0.13, 0.025, 4), -0.045, 0.028, 0.014, inside(surf(0xf0c02a, 0.45), 0.6), { back: true }); g.pad(roundRect(-0.062, -0.115, 0.062, 0.115, 0.018, 4), 0.028, 0.032, 0.003, inside(S.gloss, 0.8)); g.at(0, 0.055, 0.033, () => g.pad(roundRect(-0.05, -0.036, 0.05, 0.036, 0.004, 1), 0, 0.001, 0, surf(0x58d6e8, 0.3, 0, { lamp: Lamp.Screen, inside: true }))); g.at(0, 0.055, 0.0345, () => { g.pad(roundRect(-0.035, -0.008, 0.02, -0.002, 0, 0), 0, 0.0005, 0, surf(0x0c2f3a, 0.4)); g.pad(roundRect(-0.035, 0.008, 0.035, 0.02, 0, 0), 0, 0.0005, 0, surf(0x0c2f3a, 0.4)); });
      const glow = surf(0x59ff8a, 0.3, 0, { lamp: Lamp.Screen, inside: true }); g.at(0, -0.05, 0.032, () => g.at(0, 0, 0, () => { g.lathe([[0.045, 0], [0.045, 0.004], [0.038, 0.004], [0.038, 0]], 24, glow); g.cyl(0.012, 0.003, 12, glow, 0.001); g.lathe([[0.026, 0], [0.026, 0.003], [0.022, 0.003], [0.022, 0]], 18, glow); }, 0, Math.PI / 2)); }, 0, -0.32); }, Math.atan2(0.8, -0.6));

  // ---- driver's cab ----
  const cz = -4.88, cx = -0.64, py = F + 0.16; g.box(0.95, 0.16, 1.45, pod, 0.01, [-0.7, F + 0.08, -4.95]);
  g.box(1.0, 0.94, 0.03, grey, 0.01, [-0.68, F + 0.47, -4.17]); g.box(0.03, 0.82, 1.05, grey, 0.01, [-0.16, F + 0.41, -4.7]); gl.quad([-1.18, 1.28, -4.17], [-0.18, 1.28, -4.17], [-0.18, 2.25, -4.17], [-1.18, 2.25, -4.17], { ...glassP, occ: 0.16 }); gl.quad([-0.16, 1.16, -4.18], [-0.16, 1.16, -5.22], [-0.16, 1.95, -5.05], [-0.16, 2.1, -4.18], glassP); pole(-0.16, -4.17); g.tube([[-0.16, 1.95, -5.05], [-0.16, 1.16, -5.22]], 0.012, 6, dark); g.tube([[-1.18, 2.25, -4.17], [-0.16, 2.25, -4.17]], 0.014, 6, dark);
  g.at(cx, py, cz, () => { // suspended seat
    g.box(0.34, 0.26, 0.36, dark, 0.03, [0, 0.13, 0]); g.at(0, 0.36, -0.04, () => g.pad(roundRect(-0.25, -0.25, 0.25, 0.25, 0.08, 3), -0.06, 0.07, 0.035, inside(surf(0x2b3440, 0.85, 0, { pat: Pat.Weave }), 0.42), { back: true }), 0, -Math.PI / 2 + 0.05); g.at(0, 0.4, 0.2, () => { g.pad(roundRect(-0.25, 0, 0.25, 0.72, [0.05, 0.05, 0.12, 0.12], 3), -0.04, 0.07, 0.035, inside(surf(0x2b3440, 0.85, 0, { pat: Pat.Weave }), 0.42), { back: true }); g.pad(roundRect(-0.14, 0.75, 0.14, 0.93, 0.05, 3), -0.02, 0.05, 0.025, dark, { back: true }); }, Math.PI, -0.14); for (const s of [-1, 1]) g.box(0.06, 0.05, 0.3, dark, 0.02, [s * 0.3, 0.6, 0.02]);
  });
  // dashboard: binnacle around the wheel, ledge along the windscreen
  const dash = inside(surf(0x25282c, 0.75), 0.55); g.plate([[-5.8, F], [-5.35, F], [-5.35, 0.92], [-5.42, 1.1], [-5.62, 1.16], [-5.8, 1.08]], [], (z, y) => [-0.12, y, z], [1, 0, 0], dash, { thick: [-1.04, 0, 0] }); g.plate([[-5.82, F], [-5.52, F], [-5.52, 0.9], [-5.6, 0.98], [-5.82, 1.04]], [], (z, y) => [1.02, y, z], [1, 0, 0], dash, { thick: [-1.14, 0, 0] });
  g.at(cx, 1.17, -5.5, () => { g.pad(roundRect(-0.3, -0.09, 0.3, 0.09, 0.05, 3), -0.03, 0.02, 0.012, dash); for (const s of [-1, 1]) g.at(s * 0.13, 0.005, 0.021, () => { g.at(0, 0, 0, () => { g.cyl(0.062, 0.002, 18, surf(0x9fe0ff, 0.3, 0, { lamp: Lamp.Screen, inside: true }), 0); g.cyl(0.056, 0.004, 18, inside(S.gloss), 0); }, 0, Math.PI / 2); g.at(0, 0, 0.006, () => g.box(0.004, 0.045, 0.002, surf(0xff7a30, 0.3, 0, { lamp: Lamp.Screen, inside: true }), 0, [0, 0.02, 0]), 0, 0, s * 0.8); }); }, 0, -0.6);
  g.at(-0.14 - 0.12, 1.2, -5.42, () => { g.pad(roundRect(-0.09, -0.06, 0.09, 0.06, 0.01, 1), 0, 0.02, 0.005, dark); g.at(0, 0, 0.0205, () => g.pad(roundRect(-0.08, -0.05, 0.08, 0.05, 0.004, 1), 0, 0.001, 0, surf(0x2f6f88, 0.3, 0, { lamp: Lamp.Screen, inside: true }))); }, -0.35, -0.3);
  g.at(cx, 1.12, -5.27, () => { g.add(new THREE.TorusGeometry(0.225, 0.016, 8, 26), inside(S.blackMatt, 0.5)); for (const a of [0.2, Math.PI - 0.2, -Math.PI / 2]) g.at(0, 0, 0, () => g.box(0.2, 0.03, 0.014, inside(S.blackMatt), 0.005, [0.11, 0, 0]), 0, 0, a); g.at(0, 0, 0, () => g.pad(roundRect(-0.06, -0.06, 0.06, 0.06, 0.05, 3), -0.02, 0.018, 0.01, dark)); g.tube([[0, 0, 0], [0, -0.02, -0.25]], 0.03, 7, dark); }, 0, -0.95);
  const ppl = o.style.people; g.at(cx, py, cz, () => figure(g, 'drive', { seat: 0.44, hands: [[-0.2, 0.68, -0.35], [0.2, 0.68, -0.35]], feet: [[-0.1, 0.05, -0.56], [0.12, 0.05, -0.6]], colors: figureColors({ skin: ppl.skin[(o.seed + 1) % ppl.skin.length], top: 0xb9cbe0, bottom: 0x232a3a, hair: ppl.hair[o.seed % ppl.hair.length] }) }));
  g.at(0.02, 2.3, -5.35, () => { g.box(0.46, 0.13, 0.03, dark, 0.02); g.at(0, 0, 0.017, () => g.pad(roundRect(-0.21, -0.05, 0.21, 0.05, 0.03), 0, 0.001, 0, inside(S.chrome, 0.7))); }, -0.5, -0.25); // inner mirror
  // hanging screens
  for (const z of [-3.5, -0.55]) { g.box(0.72, 0.24, 0.05, dark, 0.012, [0, 2.43, z - 0.03]); for (const x of [-0.25, 0.25]) g.box(0.03, 0.16, 0.03, dark, 0, [x, 2.61, z - 0.03]); }

  // people standing in the aisle; none near the traveller's window
  for (const [x, z, h] of [[0.12, -2.75, 0.4], [-0.22, -2.45, 2.6], [0.18, -1.5, 1.2], [-0.1, -0.62, 3.4], [-0.62, -0.05, 1.4], [-0.72, 0.62, 1.7], [-0.2, 0.3, 0.6], [0.0, 3.55, 0.2], [0.24, 3.95, 4.4], [-0.02, 4.4, 3.0], [0.1, -3.45, 0.1], [-0.3, 1.25, 5.6]] as const) stands.push({ x, y: F, z, heading: h, sit: false });
  return { seats, stands };
}

/** one symmetric door leaf, 1 m reference width is not used: built for the real width */
function leaf(w: number, mirror: boolean): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const g = new Geo(mirror), gl = new Geo(mirror), h = DTOP - FLOOR + 0.01, t = 0.036, r = 0.05, fr = 0.045;
  const top = half(DTOP) - half(FLOOR); // follow the slight tumblehome
  const M = (z: number, y: number): V3 => [top * clamp((y + FLOOR - WAIST) / (DTOP - WAIST), 0, 1), y, z];
  g.plate(roundRect(-w / 2, 0, w / 2, h, 0.015, 1), [roundRect(-w / 2 + fr, 0.1, w / 2 - fr, h - 0.07, r, 3)], M, [1, 0, 0], surf(0x121315, 0.22), { thick: [-t, 0, 0], back: inside(surf(0x1d1f22, 0.5)), edge: S.rubber });
  gl.plate(roundRect(-w / 2 + fr, 0.1, w / 2 - fr, h - 0.07, r, 3), [], (z, y) => { const p = M(z, y); return [p[0] - 0.012, p[1], p[2]]; }, [1, 0, 0], surf(0x0d1a1c, 0.05, 0, { occ: 0.3 }));
  for (const s of [-1, 1]) g.box(t + 0.012, h - 0.02, 0.012, S.rubber, 0.004, [-t / 2, h / 2, s * (w / 2 - 0.004)]);
  const rail = inside(surf(0xe9b11e, 0.45), 0.55); g.tube([[-t, 0.62, 0], [-t - 0.06, 0.66, 0], [-t - 0.06, 1.35, 0], [-t, 1.39, 0]], 0.013, 7, rail, { bend: 0.04 }); g.box(t + 0.004, 0.02, w - 0.06, S.blackMatt, 0, [-t / 2, 1.0, 0]);
  return [g.build(), gl.build()];
}

/** coarse body for distance: about 1000 triangles */
function farShell(g: Geo, P: Paint) {
  const glass = surf(0x1c2222, 0.12, 0, { lamp: Lamp.Window });
  for (const sd of [1, -1] as const) {
    const face: V3 = [sd, 0, 0], o: V2[] = [[ZF, 0.24]]; for (const ax of [AXF, AXR]) for (let i = 0; i <= 6; i++) { const t = lerp(Math.PI + 0.4, -0.4, i / 6); o.push([ax + Math.cos(t) * ARCH, Math.max(0.24, AY + Math.sin(t) * ARCH)]); } o.push([ZR, 0.24], [ZR, WAIST], [ZF, WAIST]);
    g.plate(o, [], wallMap(sd), face, P.body); g.plate([[ZF, WAIST], [ZR - 0.1, WAIST], [ZR - 0.1, BAND], [ZF, BAND]], [], wallMap(sd), face, glass); g.plate([[ZR - 0.1, WAIST], [ZR, WAIST], [ZR, BAND], [ZR - 0.1, BAND]], [], wallMap(sd), face, P.body); g.plate([[ZF, BAND], [ZR, BAND], [ZR, CANT], [ZF, CANT]], [], wallMap(sd), face, P.upper);
    if (sd > 0) for (const d of DOORS) { g.plate([[d.z - d.w / 2, 0.3], [d.z + d.w / 2, 0.3], [d.z + d.w / 2, DTOP], [d.z - d.w / 2, DTOP]], [], wallMap(sd, 0.004), face, glass); g.plate([[d.z - 0.02, 0.3], [d.z + 0.02, 0.3], [d.z + 0.02, DTOP], [d.z - 0.02, DTOP]], [], wallMap(sd, 0.008), face, S.blackMatt); }
    for (const ax of [AXF, AXR]) g.plate([[ax - 0.6, 0.2], [ax + 0.6, 0.2], [ax + 0.6, 1.0], [ax - 0.6, 1.0]], [], (z, y) => [sd * 1.0, y, z], face, S.under);
  }
  for (const [Pf, sg, L] of [[front, -1, FL], [rear, 1, RL]] as const) { const K = new SkinPainter(g, Pf, sg), q = { step: 0.42 }; K.patch(-L, L, 0.24, 0.4, P.dark, 0, 0, { ...q, nv: 1 }); K.patch(-L, L, 0.4, WAIST, P.body, 0, 0, { ...q, nv: 1 });
    if (sg < 0) { K.patch(-L, L, WAIST, CANT, glass, 0, 0, { ...q, nv: 2 }); for (const s of [-1, 1]) K.patch(s > 0 ? 0.7 : -1.3, s > 0 ? 1.3 : -0.7, 0.6, 0.78, S.head, 0.012, 0, { step: 0.3, nv: 1 }); }
    else { K.patch(-L, L, WAIST, CANT, P.body, 0, 0, { ...q, nv: 1 }); K.patch(-0.95, 0.95, 1.55, 2.45, glass, 0.012, 0, { ...q, nv: 1 }); for (const s of [-1, 1]) { K.patch(s > 0 ? 1.0 : -1.2, s > 0 ? 1.2 : -1.0, 1.05, 1.42, S.tail, 0.012, 0, { step: 0.2, nv: 1 }); K.patch(s > 0 ? 1.0 : -1.2, s > 0 ? 1.2 : -1.0, 0.9, 1.04, s > 0 ? S.indR : S.indL, 0.012, 0, { step: 0.2, nv: 1 }); } } }
  // roof as one inset lid
  const lp: V2[] = []; for (const u of steps(-FL, FL, 0.5)) { const p = front(u, CANT); lp.push([p[0], p[2]]); } for (const u of steps(-RL, RL, 0.5).reverse()) { const p = rear(u, CANT); lp.push([p[0], p[2]]); }
  g.at(0, 0, 0, () => g.pad(lp.map(([x, z]) => [x, -z] as V2).reverse(), CANT, ROOF, 0.14, P.upper), 0, -Math.PI / 2);
  for (const [z, w, d] of [[-2.1, 1.7, 2.3], [3.1, 1.9, 3.6]]) g.box(w, 0.2, d, surf(shade(P.upper.color, 0.93), 0.5), 0, [0, ROOF + 0.09, z]);
  g.quad([-1.2, 0.235, 5.7], [-1.2, 0.235, -5.7], [1.2, 0.235, -5.7], [1.2, 0.235, 5.7], S.under);
  for (const s of [-1, 1]) g.box(0.2, 0.5, 0.1, S.black, 0, [s * 1.45, 2.1, -6.0]);
  for (const s of [-1, 1]) for (const z of [AXF, AXR]) g.at(s * 1.09, WR, z, () => wheel(g, { r: WR, w: 0.28, rim: 0.29, style: 'steel', seg: 12, cap: 0x9aa0a5 }), s < 0 ? Math.PI : 0);
}

class Bus implements Vehicle {
  readonly kind = 'bus' as const; readonly spec; readonly group = new THREE.Group();
  private mats: VehicleMaterials; private body = new THREE.Group(); private near = new THREE.Group(); private far = new THREE.Group(); private lod = new THREE.LOD(); private geos: THREE.BufferGeometry[] = [];
  private sign: SignAtlas; private doors: DoorLeaves; private people: Passengers; private wheels: THREE.InstancedMesh; private wheelPos: { x: number; z: number; steer: boolean; flip: boolean }[] = [];
  private frame = new THREE.Matrix4(); private tilt = new THREE.Matrix4(); private full = new THREE.Matrix4(); private s = 0; private steer = 0; private roll = 0; private open = 0; private side: 1 | -1 = 1; private speed = 0; private pitch = 0; private pitchV = 0;
  private info = { ref: '', headsign: '', next: '', color: '#1f4e9e', textColor: '#ffffff' }; private m = new THREE.Matrix4(); private e = new THREE.Euler();
  constructor(o: VehicleOptions) {
    this.spec = o.mirror ? mirrorSpec(SPEC) : SPEC; const liv = o.style.bus[Math.abs(o.seed) % o.style.bus.length], white = 0xefe9dc, mk = () => new Geo(o.mirror);
    this.mats = new VehicleMaterials({ accent: liv.accent, rear: liv.body, sweep: [2.75, 0.95, 0.3] }); const lp = (c: number | THREE.Color) => surf(c, 0.26, 0, { pat: Pat.Livery });
    const P: Paint = { body: lp(liv.body), upper: lp(white), dark: surf(0x24272b, 0.6), black: surf(0x08090b, 0.07), seam: surf(shade(liv.body, 0.32), 0.7), trim: surf(liv.accent, 0.3) };
    const fab = new THREE.Color(liv.body).lerp(new THREE.Color(0x24344e), 0.5).multiplyScalar(0.75), rail = surf(0xe9b11e, 0.42);
    // signs
    const [pw, ph] = plateSize(o.style); this.sign = new SignAtlas(512, 256, { front: { x: 0, y: 0, w: 168, h: 26, led: true }, side: { x: 176, y: 0, w: 168, h: 26, led: true }, rear: { x: 352, y: 0, w: 60, h: 26, led: true }, tft: { x: 0, y: 32, w: 352, h: 96, led: false }, plate: { x: 360, y: 32, w: 148, h: Math.round(148 * ph / pw), led: false } }, o.mirror);
    const K = this.sign, fz = off(front, -1, -0.075); K.quad('front', [0, 2.4, fz(1.0, 2.4)[2]], 1.94, 0.3, 'front', { curve: Math.abs(fz(0, 2.4)[2] - fz(1.0, 2.4)[2]) * 0.8, tilt: -0.02 });
    K.quad('side', [half(2.3) - 0.075, 2.29, -3.165], 1.5, 0.232, 'right'); K.quad('rear', [0, 2.36, rear(0, 2.36)[2] + 0.004], 0.62, 0.27, 'back'); for (const z of [-3.5, -0.55]) K.quad('tft', [0, 2.43, z - 0.0035], 0.68, 0.185, 'back');
    const pf = front(0, 0.495), pr = rear(0, 1.14); K.quad('plate', [0, 0.495, pf[2] - 0.018], pw, ph, 'front'); K.quad('plate', [0, 1.14, pr[2] + 0.02], pw, ph, 'back'); paintPlate(K, 'plate', o.style, o.seed);
    // body
    const g = mk(), gl = mk(); outsideShell(g, gl, P); const fit = interior(g, gl, o, { fabric: surf(fab, 0.9, 0, { pat: Pat.Fabric }), rail });
    const solid = this.mesh(g, this.mats.solid), glass = this.mesh(gl, this.mats.glass); glass.castShadow = false; glass.renderOrder = 3; const signs = new THREE.Mesh(this.keep(K.build()), K.material); const [ls, lg] = leaf(DOORS[0].w / 2 - 0.006, o.mirror); this.keep(ls); this.keep(lg);
    this.doors = new DoorLeaves(ls, lg, doorLeaves(DOORS, half(FLOOR) - 0.008, FLOOR - 0.005), 'glideIn', this.mats, { mirror: o.mirror });
    const mx = (p: PersonPlace): PersonPlace => (o.mirror ? { ...p, x: -p.x, heading: -p.heading } : p); this.people = new Passengers([...fit.seats, ...fit.stands].map(mx), this.mats, o.style.people);
    this.near.add(solid, glass, signs, this.doors.group, this.people.group);
    // wheels
    const w = new Geo(); wheel(w, { r: WR, w: 0.27, rim: 0.295, style: 'truck', seg: 30 }); for (const s of [-1, 1]) { this.wheelPos.push({ x: s * 1.1, z: AXF, steer: true, flip: s < 0 }, { x: s * 1.1, z: AXR, steer: false, flip: s < 0 }); }
    this.wheels = new THREE.InstancedMesh(this.keep(w.build()), this.mats.solid, this.wheelPos.length); this.wheels.castShadow = this.wheels.receiveShadow = true; this.wheels.frustumCulled = false; this.poseWheels();
    // far version, headlight pool
    const f = mk(); farShell(f, P); this.far.add(this.mesh(f, this.mats.solid)); const K2 = this.sign; K2.quad('front', [0, 2.4, front(1.0, 2.4)[2] - 0.05], 1.94, 0.3, 'front', { curve: 0.1 }); K2.quad('side', [half(2.3) + 0.012, 2.29, -3.165], 1.5, 0.232, 'right'); K2.quad('rear', [0, 2.3, rear(0, 2.3)[2] + 0.03], 0.62, 0.27, 'back'); this.far.add(new THREE.Mesh(this.keep(K2.build()), K.material));
    const beam = new THREE.Mesh(this.keep(beamGeometry(5.9, 1.2, 13)), this.mats.beam); beam.renderOrder = 1; const blob = new THREE.Mesh(this.keep(blobGeometry(2.55, 12)), (this.blobMat = blobMaterial())); const nearAll = new THREE.Group(); this.body.add(this.near); this.body.matrixAutoUpdate = false; nearAll.add(this.body, this.wheels); this.lod.addLevel(nearAll, 0); this.lod.addLevel(this.far, 85, 0.05); this.group.add(this.lod, blob, beam); this.group.matrixAutoUpdate = false;
    this.info.color = o.color; this.info.textColor = o.textColor; this.setSigns('', '', o.color, o.textColor); this.setPassengers(o.seed, 0.5); this.compose();
    this.triangles = { near: g.triangles + gl.triangles + w.triangles * 4 + (ls.index!.count + lg.index!.count) / 3 * 6, far: f.triangles };
  }
  /** for tests: triangles without passengers */
  readonly triangles: { near: number; far: number };
  private keep(g: THREE.BufferGeometry) { this.geos.push(g); return g; }
  private mesh(g: Geo, m: THREE.Material) { const q = new THREE.Mesh(this.keep(g.build()), m); q.castShadow = q.receiveShadow = true; return q; }
  private compose() {
    // kneeling at the stop, pitch from braking, roll in bends: body only, wheels stay on the road
    const kneel = this.open * 0.022 * this.side; this.tilt.makeRotationFromEuler(this.e.set(-this.pitch, 0, -(this.roll + kneel))); this.tilt.elements[13] = -this.open * 0.028; this.body.matrix.copy(this.tilt); this.body.matrixWorldNeedsUpdate = true; this.full.multiplyMatrices(this.frame, this.tilt);
  }
  private poseWheels() { const spin = -this.s / WR; this.wheelPos.forEach((w, i) => { this.m.makeRotationFromEuler(this.e.set(w.flip ? -spin : spin, (w.steer ? -this.steer : 0) + (w.flip ? Math.PI : 0), 0, 'YXZ')).setPosition(w.x, WR, w.z); this.wheels.setMatrixAt(i, this.m); }); this.wheels.instanceMatrix.needsUpdate = true; }
  place(path: Polyline3, s: number) {
    placeRigid(path, s, AXF, AXR, this.frame); this.s = s; const k = curvature(path, s - AXF, 5); this.steer = clamp(Math.atan(k * (AXR - AXF)), -0.75, 0.75); this.roll = clamp(-curvature(path, s, 12) * this.speed * this.speed * 0.006, -0.03, 0.03);
    setFrame(this.group, this.frame); this.poseWheels(); this.compose();
  }
  setDoors(open: number, side: 1 | -1) { this.open = clamp(open, 0, 1); this.side = side; this.doors.set(this.open, side); this.mats.lamps.doors = this.open; this.compose(); }
  setSigns(ref: string, headsign: string, color: string, textColor: string) { Object.assign(this.info, { ref, headsign, color, textColor }); this.sign.ledText('front', ref, headsign); this.sign.ledText('side', ref, headsign); this.sign.ledText('rear', ref, ''); this.tft(); }
  private tft() { paintNextStop(this.sign, 'tft', { ref: this.info.ref, headsign: this.info.headsign, next: this.info.next, color: this.info.color, textColor: this.info.textColor, stop: this.mats.lamps.stop }); }
  setNextStop(name: string) { if (name === this.info.next) return; this.info.next = name; this.tft(); }
  /** lights the STOP lamps and the sign on the screens */
  setStopRequested(on: boolean) { if (on === this.mats.lamps.stop) return; this.mats.lamps.stop = on; this.tft(); }
  setState(o: VehicleState) { const L = this.mats.lamps; if (o.braking !== undefined) L.braking = o.braking; if (o.indicator !== undefined) L.indicator = o.indicator; if (o.night !== undefined) L.night = o.night; if (o.speed !== undefined) this.speed = o.speed; if (o.interior !== undefined) { for (const l of this.lod.levels) if (l.object === this.far) l.distance = o.interior ? 1e6 : 85; } }
  setPassengers(seed: number, load: number) { this.people.set(seed, load); }
  toWorld(l: V3, out: THREE.Vector3) { return out.set(l[0], l[1], l[2]).applyMatrix4(this.full); }
  headingAt() { return frameHeading(this.full); }
  private lastSpeed = 0; private blobMat: THREE.Material;
  update(dt: number, time: number) {
    if (dt > 0) { const a = clamp((this.speed - this.lastSpeed) / dt, -3, 3); this.lastSpeed = this.speed; const h = Math.min(dt, 0.05); this.pitchV += ((a * 0.005 - this.pitch) * 30 - this.pitchV * 7) * h; this.pitch = clamp(this.pitch + this.pitchV * h, -0.03, 0.03); this.compose(); }
    this.mats.updateLamps(time); this.sign.update(time);
  }
  dispose() { this.group.removeFromParent(); for (const g of this.geos) g.dispose(); this.doors.dispose(); this.people.dispose(); this.wheels.dispose(); this.sign.dispose(); this.mats.dispose(); this.blobMat.dispose(); }
}
export function createBus(o: VehicleOptions): Bus { return new Bus(o); }
export type { Bus };
