/** The motion library: every function fills one pose list. Right = side 0 (+X), left = side 1. The model faces -Z. */
import * as THREE from 'three';
import { clamp, lerp, smooth, smoothstep } from '../../core/math';
import { A, AN, armAt, handQuat, L, legAt, LN, P } from './rig';
import type { Body } from './skeleton';

const D2R = Math.PI / 180, TAU = Math.PI * 2, frac = (x: number) => x - Math.floor(x), cos = (x: number) => Math.cos(x * TAU);
/** slow irregular wave, about -1..1 */
export const drift = (t: number, k: number) => Math.sin(t * 0.61 + k) * 0.5 + Math.sin(t * 0.37 + k * 2.3) * 0.32 + Math.sin(t * 1.13 + k * 0.7) * 0.18;
const hermite = (a: number, ma: number, b: number, mb: number, t: number) => { const t2 = t * t, t3 = t2 * t; return a * (2 * t3 - 3 * t2 + 1) + ma * (t3 - 2 * t2 + t) + b * (3 * t2 - 2 * t3) + mb * (t3 - t2); };
const keys = (k: readonly (readonly [number, number])[], x: number) => { let i = 0; while (i < k.length - 2 && x > k[i + 1][0]) i++; const a = k[i], b = k[i + 1]; return a[1] + (b[1] - a[1]) * smooth((x - a[0]) / (b[0] - a[0])); };
const q = new THREE.Quaternion();

export interface Ctx { t: number /* since the animation started */; time: number; phase: number; v: number; body: Body; seed: number; slope: number }

/** arm to a target: wrist, finger direction, palm direction, where the elbow points */
function reach(p: Float32Array, side: 0 | 1, w: number, wrist: readonly number[], fingers: readonly number[], palm: readonly number[], elbow: readonly number[], curl: readonly [number, number, number]) {
  const o = armAt(side); p[o + A.IK] = w; for (let i = 0; i < 3; i++) { p[o + A.TX + i] = wrist[i]; p[o + A.EX + i] = elbow[i]; } handQuat(side, fingers, palm, q); p[o + A.QX] = q.x; p[o + A.QY] = q.y; p[o + A.QZ] = q.z; p[o + A.QW] = q.w;
  p[o + A.INDEX] = lerp(p[o + A.INDEX], curl[0], w); p[o + A.FING] = lerp(p[o + A.FING], curl[1], w); p[o + A.THUMB] = lerp(p[o + A.THUMB], curl[2], w);
}
const arm = (p: Float32Array, side: 0 | 1, flex: number, abd: number, rot: number, elbow: number, pron = 0.4, curl = 0.3) => { const o = armAt(side); p[o + A.FLEX] = flex; p[o + A.ABD] = abd; p[o + A.ROT] = rot; p[o + A.ELBOW] = elbow; p[o + A.PRON] = pron; p[o + A.WRIST] = 0.08; p[o + A.INDEX] = curl * 0.75; p[o + A.FING] = curl; p[o + A.THUMB] = 0.25; };
const foot = (p: Float32Array, side: 0 | 1, x: number, y: number, z: number, pitch = 0, yaw = 0.14, toe = 0, knee = 0) => { const o = legAt(side); p[o + L.X] = (side ? -1 : 1) * x; p[o + L.Y] = y; p[o + L.Z] = z; p[o + L.PITCH] = pitch; p[o + L.YAW] = yaw; p[o + L.TOE] = toe; p[o + L.KNEE] = knee; };
const head = (p: Float32Array, fwd: number, yaw: number, roll = 0) => { p[P.NF] = fwd * 0.45; p[P.DF] = fwd * 0.55; p[P.NW] = yaw * 0.45; p[P.DW] = yaw * 0.55; p[P.NR] = roll * 0.5; p[P.DR] = roll * 0.5; };

/** relaxed standing: the weight wanders from leg to leg, the chest breathes */
export function idle(p: Float32Array, c: Ctx, calm = 1) {
  p.fill(0); const t = c.time, w = Math.tanh(drift(t * 0.55, c.seed) * 2.2) * calm, br = Math.sin(t * 1.55), n = drift(t, c.seed + 4);
  p[P.BREATH] = br; p[P.HX] = w * 0.03; p[P.HY] = 0.94 - 0.012 - Math.abs(w) * 0.006; p[P.HZ] = 0.012 + n * 0.004; p[P.HR] = w * 0.055; p[P.HW] = -w * 0.05 + n * 0.02; p[P.HF] = 0.01; p[P.SF] = 0.025 - br * 0.006; p[P.SR] = -w * 0.075; p[P.SW] = w * 0.06; head(p, 0.0 + n * 0.02, w * 0.02, w * 0.03);
  foot(p, 0, 0.115, 0.095, 0.02 - w * 0.012, 0, 0.17, 0, 0.05); foot(p, 1, 0.115, 0.095, 0.02 + w * 0.03, 0, 0.21, 0, 0.05);
  for (const s of [0, 1] as const) { const m = drift(t * 0.8, c.seed + s * 9), o = armAt(s); arm(p, s, 0.03 + m * 0.03, 0.13 - (s ? w : -w) * 0.03, 0.1, 0.24 + m * 0.05, 0.45 + m * 0.1, 0.34 + m * 0.05); p[o + A.CUP] = br * 0.012; }
}

/** stride length in metres for a speed; the phase advances by distance / stride, so planted feet stay put */
export function strideOf(v: number) { const r = smoothstep(1.95, 2.75, v), s = Math.max(v, 0.3); return lerp(1.17 * Math.sqrt(s), Math.min(s / (1.24 + 0.045 * s), 4.9), r); }

const HEEL = 0.046, BALL = -0.134, H0 = 0.095; // foot pivots relative to the ankle
/** ankle position for a foot pitched about its heel (toes up) or ball (heel up), given the ankle of the flat foot */
function roll(z: number, pitch: number, y: number, out: [number, number]) {
  const pz = pitch > 0 ? HEEL : BALL, py = pitch > 0 ? H0 : H0 - 0.012, c = Math.cos(pitch), s = Math.sin(pitch); // rotate (0 - pz, H) about X
  out[0] = z + pz + (-pz * c + py * s); out[1] = y + (H0 - py) + (py * c + pz * s); return out;
}
const RA: [number, number] = [0, 0], RB: [number, number] = [0, 0], RC: [number, number] = [0, 0];

export function walk(p: Float32Array, c: Ctx) {
  const v = clamp(c.v, 0.35, 7.6), r = smoothstep(1.95, 2.75, v), rv = clamp((v - 2.6) / 4.4, 0, 1), stride = strideOf(c.v), ph = c.phase, tan = Math.tan(clamp(c.slope, -0.6, 0.6)), brisk = clamp(v / 1.4, 0.3, 1.6);
  const duty = lerp(0.62 - 0.028 * (v - 1.35), lerp(0.36, 0.225, rv), r), S = duty * stride, zc = lerp(0.035, lerp(0.05, 0.1, rv), r), sw = (1 - duty) * stride, gy = (z: number) => -z * tan;
  p.fill(0); const lean = lerp(0.03 + 0.012 * v, lerp(0.12, 0.2, rv), r), hf = lerp(0.35, 0.45, r) * lean;
  const low = lerp((duty - 0.5) / 2, duty / 2, r), amp = lerp(0.007 + 0.0105 * brisk, 0.024 + 0.008 * rv, r), bob = -amp * cos(2 * (ph - low));
  const yawP = lerp(0.085 * Math.min(brisk, 1.3), 0.12, r) * cos(ph), latR = cos(ph - duty / 2);
  p[P.HX] = latR * lerp(0.02, 0.008, r); p[P.HZ] = lerp(0.008, 0.02, r) - 0.006 * cos(2 * (ph - low + 0.2)); p[P.HF] = hf + 0.012 * cos(2 * ph); p[P.HW] = yawP; p[P.HR] = lerp(0.062, 0.05, r) * cos(ph - duty * 0.4) * Math.min(1, brisk);
  let hip = 0.94 - lerp(0.014 + 0.008 * v, 0.036, r) + bob;
  for (const s of [0, 1] as const) {
    const u = frac(ph + s * 0.5), o = legAt(s), sg = s ? -1 : 1, width = lerp(0.078, 0.045, r), strike = lerp(0.3, 0.07, r) * Math.min(1, brisk), off = lerp(0.72 + 0.16 * brisk, 1.15, r); let pitch: number, z: number, y: number, toe = 0;
    if (u < duty) {
      const k = u / duty, up = lerp(0.5, 0.36, r); pitch = k < 0.16 ? strike * (1 - smooth(k / 0.16)) : k > up ? -off * Math.pow((k - up) / (1 - up), lerp(1.75, 1.5, r)) : 0;
      const ref = zc - S / 2 + k * S; roll(ref, pitch, gy(ref), RC); z = RC[0]; y = RC[1]; toe = Math.max(0, -pitch) * 0.94;
      // the pelvis may not be higher than the standing leg allows
      const dx = p[P.HX] + sg * 0.088 - sg * width, reachL = c.body.thigh + c.body.shin - 0.0035, max = y + Math.sqrt(Math.max(0.2, reachL * reachL - z * z - dx * dx)) + 0.04 - 0.012 * r * 0; const d = hip - max; if (d > -0.03) hip -= Math.max(d, 0) + 0.25 * (0.03 - Math.min(0.03, Math.abs(d))) * (0.03 - Math.min(0.03, Math.abs(d))) / 0.03;
    } else {
      const k = (u - duty) / (1 - duty); roll(zc + S / 2, -off, gy(zc + S / 2), RA); roll(zc - S / 2, strike, gy(zc - S / 2), RB);
      z = hermite(RA[0], sw * lerp(0.1, 0.42, r), RB[0], sw * lerp(0.28, 0.5, r), k); const lift = lerp(0.028 + 0.012 * brisk, lerp(0.14, 0.37, rv), r);
      y = lerp(RA[1], RB[1], smooth(k)) + lift * Math.pow(Math.sin(Math.PI * Math.pow(k, lerp(0.95, 0.72, r))), 1.25) + gy(z) * 0.0;
      const wk = keys([[0, -off], [0.12, -off * 1.05], [0.58, -0.02], [0.86, strike * 1.05], [1, strike]], k), rn = keys([[0, -off], [0.28, -lerp(1.35, 1.75, rv)], [0.72, -0.35], [1, strike]], k); pitch = lerp(wk, rn, r); toe = off * 0.94 * (1 - smoothstep(0, 0.3, k)) + 0.12 * Math.sin(Math.PI * k);
    }
    p[o + L.X] = sg * width + p[P.HX] * 0.25; p[o + L.Y] = y; p[o + L.Z] = z; p[o + L.PITCH] = pitch + (u < duty ? c.slope * smoothstep(-0.2, 0, pitch) : c.slope * 0.5); p[o + L.YAW] = lerp(0.11, 0.04, r); p[o + L.TOE] = toe; p[o + L.KNEE] = 0.03;
    // arms swing against the legs, the elbow follows a little later
    const a = -cos(u), al = -cos(u - 0.055), swing = lerp(0.1 + 0.2 * brisk, lerp(0.42, 0.78, rv), r), q0 = armAt(s);
    p[q0 + A.FLEX] = lerp(0.02 + 0.03 * brisk, -0.12, r) + a * swing; p[q0 + A.ABD] = lerp(0.115, 0.2, r) + 0.02 * Math.abs(a); p[q0 + A.ROT] = lerp(0.12, 0.28, r) + 0.12 * Math.max(0, a); p[q0 + A.ELBOW] = lerp(0.22 + 0.1 * brisk + al * 0.13 * brisk, lerp(1.42, 1.62, rv) + al * 0.26, r); p[q0 + A.PRON] = lerp(0.38, 0.1, r); p[q0 + A.WRIST] = 0.06 + al * 0.05; p[q0 + A.FING] = lerp(0.36, 0.62, r); p[q0 + A.INDEX] = lerp(0.27, 0.55, r); p[q0 + A.THUMB] = lerp(0.25, 0.5, r); p[q0 + A.CFW] = a * 0.05; p[q0 + A.CUP] = lerp(0, 0.03, r);
  }
  p[P.HY] = hip;
  const chest = lerp(0.1 * Math.min(1.3, brisk), 0.2, r) * -cos(ph - 0.03); p[P.SW] = chest - yawP; p[P.SF] = lean - hf + 0.012 * cos(2 * (ph - low - 0.08)); p[P.SR] = -p[P.HR] * 1.05 + 0.012 * latR;
  head(p, -(p[P.HF] + p[P.SF]) * 0.86 + 0.03 - bob * 0.35, -chest * 0.94, -(p[P.HR] + p[P.SR]) * 0.8);
  p[P.PACKY] = 0.0045 * lerp(Math.min(brisk, 1.2), 2.2, r) * cos(2 * (ph - low - 0.11)); p[P.PACKF] = -0.012 * lerp(1, 2.4, r) * cos(2 * (ph - low - 0.2)); p[P.SWING] = 0.16 * Math.min(1.5, brisk) * cos(ph - 0.12) + 0.05 * r * cos(2 * ph); p[P.BREATH] = Math.sin(c.time * lerp(1.7, 4.5, r)) * lerp(0.7, 1.4, r);
}

/** steps of about 17 x 29 cm; the group moves along the slope line, `dir` = +1 up, -1 down */
const RUN = 0.29, RISE = 0.17;
export const STAIR_STRIDE = 2 * Math.hypot(RUN, RISE);
export function stairs(p: Float32Array, c: Ctx, dir: 1 | -1) {
  p.fill(0); const ph = c.phase, duty = 0.6, stride = 2 * RUN, S = duty * stride, tan = RISE / RUN * dir, up = dir > 0, zc = up ? -0.03 : 0.02, quick = clamp(c.v / 0.6, 0.6, 1.8), latR = cos(ph - 0.3);
  p[P.HX] = latR * 0.026; p[P.HR] = 0.05 * cos(ph - 0.24); p[P.HW] = 0.07 * cos(ph); p[P.HF] = up ? 0.12 : 0.0; p[P.SF] = up ? 0.1 : 0.03; p[P.HZ] = up ? -0.02 : 0.045; p[P.SR] = -p[P.HR]; p[P.SW] = -0.12 * cos(ph);
  let hip = 0.94 - (up ? 0.05 : 0.075) - 0.016 * cos(2 * (ph - (up ? 0.04 : 0.1)));
  for (const s of [0, 1] as const) {
    const u = frac(ph + s * 0.5), sg = s ? -1 : 1, z0 = zc - S / 2, z1 = zc + S / 2; let z: number, y: number, pitch: number, toe = 0;
    const land = up ? 0.05 : -0.32, off = up ? -0.62 : -0.5;
    if (u < duty) { const k = u / duty, ref = z0 + k * S; pitch = k < 0.18 ? land * (1 - smooth(k / 0.18)) : k > 0.62 ? off * Math.pow((k - 0.62) / 0.38, 1.6) : 0; roll(ref, pitch, -ref * tan, RC); z = RC[0]; y = RC[1]; toe = Math.max(0, -pitch) * 0.95;
      const R = c.body.thigh + c.body.shin - 0.004, m = y + Math.sqrt(Math.max(0.15, R * R - (z - p[P.HZ]) ** 2)) + 0.036; if (hip > m) hip = m;
    } else { const k = (u - duty) / (1 - duty); roll(z1, off, -z1 * tan, RA); roll(z0, land, -z0 * tan, RB); z = hermite(RA[0], 0.03, RB[0], up ? 0.02 : 0.05, up ? smoothstep(0.12, 1, k) * 0.6 + k * 0.4 : k); y = lerp(RA[1], RB[1], up ? smoothstep(0, 0.72, k) : smoothstep(0.35, 1, k)) + (up ? 0.085 : 0.045) * Math.sin(Math.PI * Math.pow(k, up ? 0.75 : 0.7)); pitch = keys(up ? [[0, off], [0.3, -0.75], [0.75, 0.08], [1, land]] : [[0, off], [0.35, -0.3], [0.7, -0.12], [1, land]], k); toe = -off * (1 - smoothstep(0, 0.3, k)); }
    foot(p, s, 0.085, y, z, pitch, 0.1, toe, 0.04); p[legAt(s) + L.X] = sg * 0.085 + p[P.HX] * 0.3;
    const a = -cos(u), o = armAt(s); arm(p, s, (up ? 0.12 : 0.02) + a * 0.2 * quick, 0.15 + (up ? 0 : 0.05), 0.15, 0.42 + a * 0.12, 0.4, 0.36); p[o + A.CFW] = a * 0.03;
  }
  p[P.HY] = hip; head(p, up ? -0.02 : 0.24, 0.1 * cos(ph), 0); p[P.PACKY] = 0.004 * cos(2 * (ph - 0.15)); p[P.SWING] = 0.14 * cos(ph - 0.1); p[P.BREATH] = Math.sin(c.time * 2.2);
}

/** hips over the origin, floor at y = 0, seat top at about 0.44; bag on the knees, hands on the bag */
export const SEAT = { hip: 0.565, lap: 0.585 };
export function sit(p: Float32Array, c: Ctx) {
  p.fill(0); const t = c.time, n = drift(t, c.seed), br = Math.sin(t * 1.4), sway = drift(t * 1.7, c.seed + 2) * 0.012; p[P.BREATH] = br; p[P.HX] = 0; p[P.HY] = SEAT.hip; p[P.HZ] = 0.03; p[P.HF] = -0.16; p[P.SF] = 0.17 + n * 0.012; p[P.SW] = n * 0.03; p[P.SR] = sway; head(p, 0.03 - n * 0.02, n * 0.05, -sway);
  foot(p, 0, 0.105, 0.095, -0.385 + 0.0, 0, 0.12, 0, 0.1); foot(p, 1, 0.115, 0.095, -0.345, 0, 0.14, 0, 0.12);
  const y = SEAT.lap + 0.195 + br * 0.002; for (const s of [0, 1] as const) { const m = s ? -1 : 1; arm(p, s, 0.5, 0.1, 0.4, 1.1); reach(p, s, 1, [m * (s ? 0.125 : 0.135), y + (s ? 0 : 0.012), -0.235 + (s ? 0 : 0.02)], [-m * 0.62, -0.16, -0.76], [0.0, -1, 0.05], [m * 0.75, -0.6, 0.35], [0.12, 0.14, 0.2]); }
}

/** right hand round a vertical pole at x = 0.28, z = 0, feet braced */
export function stand(p: Float32Array, c: Ctx, scale: number) {
  idle(p, c, 0.35); const t = c.time, s1 = drift(t * 1.6, c.seed) * 0.016, s2 = drift(t * 1.3, c.seed + 5) * 0.014; p[P.HX] = -0.055 + s1; p[P.HZ] = 0.115 + s2; p[P.HY] = 0.918; p[P.HR] = 0.02 - s1; p[P.SR] = -0.03 + s1 * 1.5; p[P.SF] = 0.03 + s2; p[P.SW] = -0.1; head(p, 0.02, 0.08);
  foot(p, 0, 0.09, 0.095, 0.05, 0, 0.12, 0, 0.05); foot(p, 1, 0.19, 0.095, 0.15, 0, 0.3, 0, 0.1);
  const px = 0.28 / scale, py = 1.45 / scale, f = [-0.42, 0.06, -0.9], n = [-0.9, 0, 0.42]; reach(p, 0, 1, [px - f[0] * 0.075 - n[0] * 0.034, py - 0.03, -f[2] * 0.075 - n[2] * 0.034], f, n, [0.42, -0.86, 0.3], [0.72, 0.74, 0.9]);
  arm(p, 1, 0.05, 0.13, 0.1, 0.28, 0.4, 0.36);
}

/** transit card held flat to a reader ahead on the right, 1.15 m high */
export function tap(p: Float32Array, c: Ctx, scale: number) {
  idle(p, c, 0.3); const k = smoothstep(0, 0.42, c.t), dip = Math.exp(-(((c.t - 0.62) / 0.13) ** 2)); p[P.SW] = 0.1 * k; p[P.HF] = 0.03 * k; p[P.SF] = 0.07 * k; p[P.HX] = 0.015 * k; p[P.CARD] = smoothstep(0.02, 0.12, c.t); head(p, 0.2 * k, -0.24 * k);
  const y = 1.15 / scale; reach(p, 0, k, [0.215, lerp(y - 0.12, y + 0.045, k) - dip * 0.012, lerp(-0.22, -0.335, k) - dip * 0.012], [-0.05, -0.12, -0.99], [-0.12, -0.99, 0.12], [0.55, -0.75, 0.35], [0.12, 0.42, 0.62]);
}

/** index finger on a stop button ahead on the right */
export const PRESS = [0.28, 1.25, -0.27];
export function press(p: Float32Array, c: Ctx, scale: number) {
  idle(p, c, 0.3); const t = c.t, k = smoothstep(0, 0.38, t), push = smoothstep(0.42, 0.52, t) * (1 - smoothstep(0.72, 0.9, t)); p[P.HX] = -0.03; p[P.HZ] = 0.1; foot(p, 0, 0.1, 0.095, 0.09, 0, 0.12); foot(p, 1, 0.14, 0.095, 0.15, 0, 0.2); p[P.SW] = 0.12 * k; p[P.SF] = 0.05 + 0.03 * push; head(p, 0.12 * k, -0.42 * k);
  const f = [0.3, 0.12, -0.95], w = 0.03 - push * 0.016, tip = 0.166; reach(p, 0, k, [PRESS[0] / scale - f[0] * (tip + w), PRESS[1] / scale - f[1] * tip, PRESS[2] / scale - f[2] * (tip + w)], f, [-0.3, -0.92, -0.2], [0.5, -0.84, 0.2], [0.02, 0.72, 0.75]);
}

/** both hands around a phone; `up` lifts it to eye level for a picture */
export function phone(p: Float32Array, c: Ctx, scale: number) {
  idle(p, c, 0.5); const k = smoothstep(0, 0.4, c.t), t = c.time, n = drift(t, c.seed + 1), tau = 0.66, sc = [0.0 + n * 0.004, 1.235 / scale + n * 0.004, -0.295]; p[P.PHONE] = smoothstep(0.02, 0.14, c.t); p[P.SF] = 0.06 * k; head(p, 0.46 * k + n * 0.015, 0.0, 0); p[P.LID] = 0.24 * k;
  const N = [0, Math.sin(tau), Math.cos(tau)], U = [0, Math.cos(tau), -Math.sin(tau)], ph = 0.62, tapT = Math.max(0, Math.sin(t * 2.1 + c.seed)) ** 8;
  for (const s of [0, 1] as const) { const m = s ? 1 : -1, f = [m * Math.sin(ph), U[1] * Math.cos(ph), U[2] * Math.cos(ph)], back = s ? 0.036 : 0.026, w = [0, 1, 2].map((i) => sc[i] - f[i] * 0.075 - N[i] * back - (i === 0 ? m * (s ? 0.026 : 0) : 0)); reach(p, s, k, w, f, N, [-m * 0.62, -0.75, 0.25], [0.1, 0.16, s ? 0.35 : 0.42 + tapT * 0.25]); }
}
export const PHONE_TURN = 0.62;

export function photo(p: Float32Array, c: Ctx) {
  idle(p, c, 0.25); const k = smoothstep(0, 0.5, c.t), t = c.time, n = drift(t, c.seed + 3) * 0.004, click = Math.exp(-((((c.t % 4.2) - 1.5) / 0.09) ** 2)); p[P.CAM] = k; p[P.SF] = -0.02 * k; head(p, -0.02 * k, 0, 0); p[P.HF] = 0.01; const eye = c.body.eye, cy = eye[1] - 0.012 + n, cz = eye[2] - 0.085; foot(p, 0, 0.12, 0.095, 0.06, 0, 0.3); foot(p, 1, 0.12, 0.095, -0.02, 0, 0.1);
  reach(p, 0, k, [0.098, cy - 0.088, cz + 0.062], [-0.2, 0.66, -0.72], [-0.93, 0.05, 0.3], [0.5, -0.85, -0.1], [0.5 + click * 0.12, 0.62, 0.3]);
  reach(p, 1, k, [-0.02, cy - 0.082, cz + 0.052], [0.2, 0.16, -0.95], [0.2, 0.93, 0.26], [-0.4, -0.9, -0.05], [0.16, 0.18, 0.35]);
}

/** taking in something tall */
export function lookUp(p: Float32Array, c: Ctx) {
  idle(p, c, 0.5); const k = smoothstep(0, 0.6, c.t), n = drift(c.time * 0.7, c.seed); p[P.HF] = -0.04 * k; p[P.SF] = -0.12 * k; p[P.HZ] = -0.01; head(p, -0.42 * k + n * 0.04 * k, n * 0.16 * k);
  // thumbs hooked behind the shoulder straps
  for (const s of [0, 1] as const) { const m = s ? -1 : 1; reach(p, s, k * 0.999, [m * 0.142, 1.168, -0.178], [-m * 0.3, 0.93, 0.12], [-m * 0.35, -0.14, 0.92], [m * 0.55, -0.72, 0.42], [0.55, 0.6, 0.35]); }
}

export function wave(p: Float32Array, c: Ctx) {
  idle(p, c, 0.4); const k = smoothstep(0, 0.35, c.t), sw = Math.sin(c.t * 8.2) * k; p[P.SR] = 0.05 * k; p[P.SW] = 0.06 * k; head(p, -0.02, -0.06 * k, -0.05 * k); const o = armAt(0);
  reach(p, 0, k, [0.33 + sw * 0.055, 1.62 - Math.abs(sw) * 0.01, -0.19], [sw * 0.38 + 0.06, 1, -0.06], [0, 0.05, -1], [0.75, -0.65, 0.12], [0.03, 0.05, 0.05]); p[o + A.CUP] = 0.12 * k; p[o + A.SPLAY] = 0.6 * k;
}
void AN; void LN; void D2R;
