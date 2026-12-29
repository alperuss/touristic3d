/** Fittings of rail vehicles: seats, rails, running gear, roof equipment, driver's cab. Local spaces: front = -Z, Y up. */
import * as THREE from 'three';
import { Geo, Lamp, Pat, surf, type Surf } from '../kit';
import { figure, figureColors } from '../base';
import { roundPoly, vary, type Builder, type V2, type V3 } from './geo';
import type { Nose } from './shell';

const IN = { inside: true };
export const M = {
  pole: surf(0xc4c8cc, 0.3, 0.75, { ...IN, occ: 0.7 }), yellow: surf(0xf0b52c, 0.45, 0, { ...IN, occ: 0.6 }), shell: surf(0x4a5058, 0.5, 0, { ...IN, occ: 0.5 }), dark: surf(0x23262a, 0.6, 0, { ...IN, occ: 0.45 }), red: surf(0xc8281f, 0.45, 0, { ...IN, occ: 0.6 }),
  strap: surf(0x2a2c2f, 0.7, 0, { ...IN, occ: 0.6 }), white: surf(0xe8e8e4, 0.5, 0, { ...IN, occ: 0.55 }), steel: surf(0x9aa0a5, 0.4, 0.7), frame: surf(0x43494f, 0.62, 0.15, { occ: 0.5 }), frameDark: surf(0x2a2d31, 0.75, 0.1, { occ: 0.35 }),
  tread: surf(0xb4b8bb, 0.25, 0.9, { occ: 0.6 }), web: surf(0x5a5450, 0.7, 0.35, { occ: 0.45 }), copper: surf(0x8c6a4a, 0.4, 0.7), insul: surf(0x6e3a2a, 0.35), carbon: surf(0x1c1c1e, 0.6), roofBox: surf(0xc9ccce, 0.55, 0.1), roofDark: surf(0x3b4045, 0.6, 0.1), louvre: surf(0x7d8388, 0.5, 0.3, { pat: Pat.Louvre }),
  lampW: surf(0xfff4e0, 0.4, 0, { lamp: Lamp.Cabin, ...IN }), screen: surf(0x9fd0e8, 0.2, 0, { lamp: Lamp.Screen }), green: surf(0x48e08a, 0.3, 0, { lamp: Lamp.Screen }), doorLamp: surf(0xff8a20, 0.3, 0, { lamp: Lamp.Door }),
};
/** Polyline with thickness as a closed outline. */
export function thick(p: V2[], t: number): V2[] {
  const n = p.map((q, i): V2 => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; });
  return [...p.map((q, i): V2 => [q[0] + n[i][0] * t / 2, q[1] + n[i][1] * t / 2]), ...p.map((q, i): V2 => [q[0] - n[i][0] * t / 2, q[1] - n[i][1] * t / 2]).reverse()];
}
/** Prism with its outline in (forward, up), extruded over the width: forward = -Z. */
const side = (b: Builder, out: V2[], w: number, s: Surf, bevel = 0.012, crease = 40) => b.at(0, 0, 0, () => b.prism(out, -w / 2, w / 2, s, { bevel, crease }), Math.PI / 2);

export interface SeatSurf { fabric: Surf; shell: Surf; leg?: Surf }
/** One seat facing -Z, origin on the floor under the hips. `far` = light version for carriages nobody walks through. */
export function seat(b: Builder, w: number, s: SeatSurf, o: { far?: boolean; handle?: -1 | 0 | 1; leg?: 'wall' | 'ped' | 'none'; high?: boolean } = {}) {
  const T = o.high ? 1.22 : 1.04;
  if (o.far) { side(b, [[0.25, 0.4], [0.25, 0.46], [-0.14, 0.45], [-0.19, T], [-0.25, T], [-0.21, 0.38]], w, s.fabric, 0.014, 25); if (o.leg !== 'none') b.box(0, 0.19, 0.04, w * 0.7, 0.38, 0.2, s.leg ?? s.shell, 0, '+y-y'); return; }
  side(b, roundPoly([[0.245, 0.385], [0.26, 0.445], [0.06, 0.462], [-0.15, 0.45], [-0.15, 0.39]], [0.03, 0.035, 0.08, 0.02, 0.01], 2), w - 0.024, s.fabric, 0.016);
  side(b, roundPoly([[-0.142, 0.485], [-0.13, 0.62], [-0.165, 0.85], [-0.195, T - 0.03], [-0.235, T - 0.03], [-0.2, 0.8], [-0.185, 0.485]], [0.015, 0.1, 0.2, 0.018, 0.018, 0.1, 0.01], 2), w - 0.05, s.fabric, 0.014);
  side(b, thick([[0.26, 0.382], [0.12, 0.368], [-0.1, 0.368], [-0.18, 0.4], [-0.212, 0.5], [-0.222, 0.75], [-0.25, T]], 0.022), w, s.shell, 0.007);
  if (o.leg !== 'none') b.box(0, o.leg === 'ped' ? 0.18 : 0.3, 0.05, o.leg === 'ped' ? 0.07 : w * 0.8, o.leg === 'ped' ? 0.36 : 0.09, 0.24, s.leg ?? s.shell, 0.01);
  if (o.handle) b.tube([[o.handle * (w / 2 - 0.1), T - 0.03, 0.235], [o.handle * (w / 2 - 0.1), T + 0.07, 0.25], [o.handle * (w / 2 + 0.005), T + 0.07, 0.25], [o.handle * (w / 2 + 0.005), T - 0.16, 0.235]], 0.013, 6, M.yellow, { bend: 0.04, steps: 2 });
}
/** Straight rail or pole with little end sockets. */
export function bar(b: Builder, p: V3, q: V3, s: Surf = M.pole, r = 0.017, seg = 8) { b.tube([p, q], r, seg, s, { caps: false }); for (const [e, f] of [[p, q], [q, p]]) { const d: V3 = [f[0] - e[0], f[1] - e[1], f[2] - e[2]], l = Math.hypot(...d); b.tube([e, [e[0] + d[0] / l * 0.022, e[1] + d[1] / l * 0.022, e[2] + d[2] / l * 0.022]], r * 1.7, seg, s); } }
export const rail = (b: Builder, pts: V3[], s: Surf = M.pole, r = 0.017, bend = 0.09, seg = 8) => b.tube(pts, r, seg, s, { bend });
/** Row of hanging grips along z. */
export function straps(b: Builder, x: number, y: number, z0: number, z1: number, step: number) {
  const n = Math.max(1, Math.round((z1 - z0) / step)); for (let i = 0; i <= n; i++) { const z = z0 + (z1 - z0) * i / n; b.box(x, y - 0.075, z, 0.006, 0.17, 0.026, M.strap, 0, '+y-y'); b.box(x, y, z, 0.044, 0.03, 0.034, M.strap, 0.006); b.tube([[x, y - 0.15, z], [x, y - 0.19, z - 0.05], [x, y - 0.265, z - 0.06], [x, y - 0.275, z], [x, y - 0.265, z + 0.06], [x, y - 0.19, z + 0.05], [x, y - 0.15, z]], 0.008, 4, M.yellow, { caps: false }); }
}
/** STOP button on a pole; looks to -Z or +Z of the current frame. */
export function stopButton(b: Builder, x: number, y: number, z: number) { b.box(x, y, z, 0.056, 0.1, 0.05, M.yellow, 0.01); for (const d of [-1, 1]) { b.box(x, y + 0.012, z + d * 0.026, 0.036, 0.036, 0.01, M.red, 0.004); b.box(x, y - 0.03, z + d * 0.026, 0.028, 0.008, 0.006, surf(0xff4030, 0.3, 0, { lamp: Lamp.Stop })); } }
/** Glass draught screen beside a door: pane between a pole and the wall. */
export function screen(b: Builder, g: Builder, x0: number, x1: number, y0: number, z: number, h: number, glass: Surf) { b.boxc(x0, y0, z - 0.02, x1, y0 + 0.62, z + 0.02, M.white, 0.012); g.m.copy(b.m); g.upd(); g.bone = b.bone; g.quad([x0, y0 + 0.62, z], [x1, y0 + 0.62, z], [x1, y0 + h, z], [x0, y0 + h, z], glass); b.boxc(x0, y0 + h, z - 0.014, x1, y0 + h + 0.028, z + 0.014, M.pole, 0.008); }

export interface BogieOpt { r: number; wb: number; gauge?: number; frameX: number; bolster: number /* height of the car body above the rail */; motor?: boolean; inboard?: boolean }
/** Bogie frame, suspension, brakes; the wheelsets go to their own bones. Origin on rail level under the pivot. */
export function bogie(b: Builder, o: BogieOpt) {
  const r = o.r, h = o.wb / 2, X = o.frameX;
  b.sides(() => {
    // side frame: gull-wing beam outboard of the wheels
    const f: V2[] = [[-h - 0.34, r + 0.17], [-h - 0.3, r + 0.26], [-h + 0.28, r + 0.26], [-0.42, r + 0.1], [0.42, r + 0.1], [h - 0.28, r + 0.26], [h + 0.3, r + 0.26], [h + 0.34, r + 0.17], [h - 0.22, r + 0.13], [0.46, r - 0.1], [-0.46, r - 0.1], [-h + 0.22, r + 0.13]];
    b.at(X, 0, 0, () => b.at(0, 0, 0, () => b.prism(roundPoly(f, 0.05, 2), -0.075, 0.075, M.frame, { bevel: 0.015 }), Math.PI / 2));
    for (const s of [-1, 1]) {
      const z = s * h; b.box(X, r, z, 0.2, 0.25, 0.27, M.frame, 0.035); b.at(X + 0.1, r, z, () => b.lathe([[0, 0.05], [0.07, 0.045], [0.1, 0.02], [0.1, 0]], 12, M.steel), 0, 0, -Math.PI / 2);
      b.tube([[X, r - 0.02, z - s * 0.12], [X, r - 0.04, z - s * 0.42], [X, r + 0.02, z - s * 0.5]], 0.045, 6, M.frame); // axle guide arm
      for (let k = 0; k < 4; k++) b.at(X, r + 0.13 + k * 0.03, z, () => b.lathe([[0.075, 0], [0.095, 0.011], [0.075, 0.022]], 10, k % 2 ? M.frameDark : M.frame)); // primary spring
      b.boxc(X - 0.42, r - 0.12, z + s * (r + 0.02), X - 0.2, r + 0.14, z + s * (r + 0.1), M.frameDark, 0.02); b.tube([[X - 0.3, r - 0.1, z + s * (r + 0.05)], [X - 0.3, 0.1, z + s * (r + 0.02)]], 0.018, 6, M.frameDark); // brake unit, sand pipe
      b.boxc(X - 0.33, 0.12, z + s * (r + 0.1), X - 0.24, r + 0.05, z + s * (r + 0.13), M.frameDark, 0.01); // rail guard
    }
    b.at(X - 0.06, r + 0.1, 0, () => b.lathe([[0.2, 0], [0.25, 0.03], [0.265, (o.bolster - r - 0.1) * 0.5], [0.25, o.bolster - r - 0.13], [0.27, o.bolster - r - 0.1]], 16, M.frameDark)); // air spring
    b.tube([[X + 0.13, r + 0.02, -0.38], [X + 0.13, r + 0.1, 0.52]], 0.035, 8, M.steel); b.tube([[X + 0.13, r + 0.02, -0.38], [X + 0.13, r + 0.065, 0.1]], 0.05, 8, M.frame); // damper
  });
  b.box(0, r + 0.12, 0, X * 2, 0.2, 0.42, M.frameDark, 0.04); if (o.motor !== false) for (const s of [-1, 1]) b.at(0.12, r + 0.02, s * (h - 0.42), () => b.cyl([-0.38, 0, 0], [0.38, 0, 0], 0.2, 10, M.frameDark));
}
/** Two wheels on their axle, centred on the axle at the origin. */
export function wheelset(b: Builder, r: number, gauge = 1.435, seg = 26, low = false) {
  const prof: V2[] = low ? [[0, 0.03], [r - 0.03, 0.05], [r, 0.04], [r, -0.05], [r + 0.03, -0.075], [r - 0.03, -0.09]] : [[0.0, 0.075], [0.1, 0.075], [0.115, 0.03], [r - 0.1, 0.012], [r - 0.07, 0.05], [r - 0.015, 0.052], [r - 0.002, 0.04], [r + 0.002, -0.045], [r + 0.028, -0.06], [r + 0.028, -0.078], [r - 0.06, -0.085], [r - 0.09, -0.03], [0.12, -0.05]];
  b.sides(() => b.at(gauge / 2 + 0.045, 0, 0, () => {
    b.lathe([...prof].reverse(), seg, (i) => { const k = prof.length - 2 - i; return low ? (k >= 1 && k <= 3 ? M.tread : M.web) : k >= 5 && k <= 9 ? M.tread : M.web; }, 30);
    if (!low) for (let i = 0; i < 4; i++) b.at(0, 0, 0, () => b.box(r - 0.043, 0.054, 0, 0.05, 0.006, 0.03, surf(0xe8c23a, 0.6, 0, { occ: 0.6 })), i * Math.PI / 2); // slip marks: rotation can be read
  }, 0, 0, -Math.PI / 2));
  b.cyl([-gauge / 2, 0, 0], [gauge / 2, 0, 0], 0.075, 10, M.web); if (!low) for (const s of [-1, 1]) b.at(s * 0.32, 0, 0, () => b.lathe([[0.1, -0.05], [0.3, -0.045], [0.3, 0.045], [0.1, 0.05]], 18, M.steel), 0, 0, Math.PI / 2);
}
/** Single-arm pantograph; origin on the roof, head at height h; the knee points to -Z. */
export function pantograph(b: Builder, h: number, s = 1) {
  const W = 0.44 * s, st = M.steel, red = surf(0xa9382c, 0.45, 0.1);
  b.sides(() => { for (const z of [-0.5, 0.5]) b.at(W, 0, z * s, () => b.lathe([[0.03, 0], [0.055, 0.02], [0.035, 0.04], [0.055, 0.06], [0.035, 0.08], [0.055, 0.1], [0.035, 0.12], [0.02, 0.14]], 10, M.insul)); b.tube([[W, 0.155, -0.62 * s], [W, 0.155, 0.62 * s]], 0.024, 6, red); });
  for (const z of [-0.5, 0.5]) b.tube([[-W, 0.155, z * s], [W, 0.155, z * s]], 0.024, 6, red);
  const knee: V3 = [0, h * 0.52, -0.92 * s], foot: V3 = [0, 0.2, 0.42 * s], head: V3 = [0, h - 0.09, 0.32 * s];
  b.tube([foot, knee], 0.045, 8, red); b.tube([[-0.11, 0.2, 0.2 * s], [-0.06, knee[1] - 0.06, knee[2] + 0.05]], 0.016, 6, st); b.at(0, 0.2, 0.42 * s, () => b.cyl([-0.3, 0, 0], [0.3, 0, 0], 0.04, 8, st));
  for (const x of [-1, 1]) b.tube([[x * 0.05, knee[1], knee[2]], [x * 0.33, h - 0.24, head[2] - 0.13]], 0.02, 6, red); b.tube([[-0.34, h - 0.24, head[2] - 0.13], [0.34, h - 0.24, head[2] - 0.13]], 0.018, 6, red); b.tube([[-0.04, knee[1] - 0.05, knee[2] - 0.02], [0.1, h - 0.24, head[2] - 0.1]], 0.012, 5, st);
  b.at(0, knee[1], knee[2], () => b.cyl([-0.09, 0, 0], [0.09, 0, 0], 0.055, 10, st)); b.tube([[-0.18, 0.2, 0.1 * s], [-0.18, 0.24, 0.5 * s]], 0.05, 8, M.frame);
  for (const z of [-0.14, 0.14]) { b.tube([[-0.8, h - 0.25, head[2] + z], [-0.62, h - 0.06, head[2] + z], [-0.5, h - 0.02, head[2] + z], [0.5, h - 0.02, head[2] + z], [0.62, h - 0.06, head[2] + z], [0.8, h - 0.25, head[2] + z]], 0.014, 6, st, { bend: 0.1 }); b.box(0, h - 0.004, head[2] + z, 1.0, 0.024, 0.045, M.carbon, 0.006); }
  b.sides(() => { b.tube([[0.33, h - 0.24, head[2] - 0.13], [0.36, h - 0.12, head[2]], [0.36, h - 0.03, head[2] - 0.13]], 0.012, 5, st); b.tube([[0.36, h - 0.12, head[2]], [0.36, h - 0.03, head[2] + 0.13]], 0.012, 5, st); });
}
/** Roof unit with grilles and fans. */
export function hvac(b: Builder, w: number, h: number, l: number, o: { fans?: number; body?: Surf } = {}) {
  const s = o.body ?? M.roofBox; b.at(0, 0, 0, () => b.prism(roundPoly([[-w / 2, 0], [w / 2, 0], [w / 2 - 0.12, h], [-w / 2 + 0.12, h]], [0, 0, 0.08, 0.08], 3), -l / 2, l / 2, s, { bevel: 0.03 }));
  b.sides(() => { const n = Math.max(1, Math.floor(l / 0.9)); for (let i = 0; i < n; i++) { const z = -l / 2 + l * (i + 0.5) / n, k = 0.12 / h, hw = l / n * 0.4; b.quad([w / 2 - 0.12 * 0.2 + 0.004, h * 0.2, z + hw], [w / 2 - 0.12 * 0.2 + 0.004, h * 0.2, z - hw], [w / 2 - 0.12 * 0.78 + 0.004, h * 0.78, z - hw], [w / 2 - 0.12 * 0.78 + 0.004, h * 0.78, z + hw], M.louvre); void k; } });
  const n = o.fans ?? 2; for (let i = 0; i < n; i++) b.at(0, h, -l / 2 + l * (i + 0.5) / n, () => { const R = Math.min(w * 0.3, l / n * 0.36); b.lathe([[R + 0.05, 0], [R + 0.045, 0.035], [R, 0.04], [R - 0.01, -0.0]], 20, M.roofDark); b.lathe([[R, 0.004], [0, 0.004]].reverse() as V2[], 20, M.carbon); for (let k = 0; k < 6; k++) b.at(0, 0.018, 0, () => b.box(R * 0.5, 0, 0, R * 0.86, 0.006, 0.05, M.roofDark), k * Math.PI / 3); b.lathe([[0.07, 0.01], [0.06, 0.035], [0, 0.04]], 10, M.roofDark); });
}
/** Ribbed cover plate on the roof, for resistors and cable ducts. */
export function duct(b: Builder, x: number, y: number, z0: number, z1: number, w: number, h: number, s: Surf = M.roofBox) { b.at(x, y, 0, () => b.prism(roundPoly([[-w / 2, 0], [w / 2, 0], [w / 2 - 0.03, h], [-w / 2 + 0.03, h]], [0, 0, 0.03, 0.03], 2), z0, z1, s, { bevel: 0.015 })); }

/** Underframe box with service doors, for the space between bogies. */
export function chest(b: Builder, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, s: Surf = M.frame) {
  b.boxc(x0, y0, z0, x1, y1, z1, s, 0.03); const n = Math.max(1, Math.round((z1 - z0) / 0.75)); for (let i = 0; i < n; i++) { const a = z0 + (z1 - z0) * (i + 0.08) / n, c = z0 + (z1 - z0) * (i + 0.92) / n, out = Math.abs(x1) > Math.abs(x0) ? x1 : x0, d = Math.sign(out) * 0.008; b.boxc(out, y0 + 0.05, a, out + d, y1 - 0.05, c, i % 3 === 1 ? vary(M.louvre, { occ: 0.55 }) : vary(s, { k: 1.18 }), 0.004); b.boxc(out, (y0 + y1) / 2 - 0.02, c - 0.09, out + d * 2.4, (y0 + y1) / 2 + 0.02, c - 0.05, M.steel); }
}

/** Driver's workplace behind the nose: dashboard following the windscreen, screens, handles, seat, driver. `floor` = cab floor height, `y` = desk height. */
export function cab(b: Builder, N: Nose, o: { floor: number; y: number; z: number /* driver's seat, local z */; x?: number; driver: boolean; back: number /* z of the desk edge */; hw: number; seed?: number }) {
  const S = surf(0x2b2f34, 0.75, 0, { inside: true, occ: 0.4 }), S2 = surf(0x3b4147, 0.6, 0, { inside: true, occ: 0.45 }), x = o.x ?? 0, n = 16, t = N.sec.y(o.y), front = Array.from({ length: n + 1 }, (_, i): V3 => { const p = N.map(-0.96 + 1.92 * i / n, t); return [p[0] * 0.955, o.y, p[2] + 0.06]; }), edge = front.map((p): V3 => [Math.max(-o.hw, Math.min(o.hw, p[0])), o.y + 0.03, Math.max(p[2] + 0.05, o.back)]);
  b.ribbon(front, edge, S, { to: [0, o.y + 9, o.back] }); b.ribbon(edge, edge.map((p): V3 => [p[0], o.y - 0.16, p[2] - 0.02]), S2, { to: [0, o.y, o.back + 9] }); b.ribbon(edge.map((p): V3 => [p[0], o.y - 0.16, p[2] - 0.02]), edge.map((p): V3 => [p[0], o.floor, p[2] - 0.32]), S, { to: [0, o.y, o.back + 9] });
  // instrument hood with three screens, levers, telephone
  b.at(x, o.y + 0.03, o.back - 0.13, () => { b.at(0, 0, 0, () => { b.box(0, 0.09, -0.03, 0.98, 0.22, 0.05, S2, 0.015); for (const [px, w] of [[-0.31, 0.27], [0, 0.29], [0.31, 0.27]]) { b.box(px, 0.095, -0.001, w, 0.17, 0.012, M.dark, 0.004); b.quad([px - w / 2 + 0.015, 0.025, 0.008], [px + w / 2 - 0.015, 0.025, 0.008], [px + w / 2 - 0.015, 0.165, 0.008], [px - w / 2 + 0.015, 0.165, 0.008], vary(M.screen, { color: px ? 0x2f5d73 : 0x4d8a68 })); } }, 0, -0.35); });
  for (const s of [-1, 1]) { b.cyl([x + s * 0.36, o.y + 0.02, o.back - 0.1], [x + s * 0.36, o.y + 0.11, o.back - 0.07], 0.014, 8, M.pole); b.ball(x + s * 0.36, o.y + 0.125, o.back - 0.065, 0.03, 0.026, 0.03, 8, s > 0 ? M.red : M.dark); } for (let i = 0; i < 5; i++) b.box(x - 0.2 + i * 0.1, o.y + 0.035, o.back - 0.05, 0.03, 0.012, 0.03, i % 2 ? M.yellow : M.red, 0.004);
  b.at(x, o.floor, o.z, () => {
    b.lathe([[0.2, 0], [0.2, 0.03], [0.06, 0.05], [0.05, 0.36]], 12, M.dark); b.at(0, 0, 0, () => seat(b, 0.52, { fabric: surf(0x2e3338, 0.9, 0, { inside: true, occ: 0.45, pat: Pat.Weave }), shell: M.dark }, { leg: 'none', high: true })); b.sides(() => b.box(0.29, 0.66, -0.02, 0.05, 0.035, 0.28, M.dark, 0.012));
    if (o.driver) { const g = new Geo(), h = o.y - o.floor + 0.12, dz = o.back - o.z - 0.06; figure(g, 'drive', { colors: figureColors({ skin: 0xc8946c, top: 0x36506e, bottom: 0x252a31, hair: 0x2a1d16 }), hands: [[-0.36, h, dz], [0.34, h, dz]], feet: [[-0.11, 0.06, -0.62], [0.12, 0.06, -0.66]] }); b.merge(g.build()); }
  });
}
/** Windscreen wiper lying on the nose. */
export function wiper(b: Builder, N: Nose, a0: number, y0: number, a1: number, y1: number) {
  const o = (a: number, y: number, l: number): V3 => { const p = N.at(a, y), q = N.at(a + 0.01, y), dx = q[0] - p[0], dz = q[2] - p[2], L = Math.hypot(dx, dz); return [p[0] + dz / L * l, p[1], p[2] - dx / L * l]; }, s = surf(0x141517, 0.6);
  b.tube([o(a0, y0, 0.012), o(a0, y0, 0.05), o((a0 + a1) / 2, (y0 + y1) / 2, 0.055), o(a1, y1, 0.032)], 0.012, 5, s); const d = (y1 - y0) * 0.42; b.tube([0, 1, 2, 3, 4].map((i): V3 => o(a1 + (i - 2) * 0.012, y1 - d + d * 2 * i / 4, 0.02)), 0.011, 4, s, { flat: 0.6 }); b.ball(...o(a0, y0, 0.03), 0.03, 0.03, 0.03, 8, s);
}
void THREE;
