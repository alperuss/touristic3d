/** How passers-by walk and stand: limb angles solved from planted feet, laid out as in figure.ts (`POSE`). */
import { clamp, lerp, smoothstep, TAU } from '../../core/math';
import { J } from './figure';
import { Idle, type Look } from './look';

const L1 = J.hip - J.knee, L2 = J.knee - J.ankle;
/** two-bone leg towards an ankle position relative to the hip; writes hip and knee angles */
function leg(o: Float32Array, at: number, y: number, z: number, foot: number) {
  const d = clamp(Math.hypot(y, z), 0.3, L1 + L2 - 0.0015), dir = Math.atan2(-z, -y), a = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)), k = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
  o[at] = dir + a; o[at + 1] = k; o[at + 2] = foot - (dir + a - k);
}
const DUTY = 0.61, BALL = 0.125;
function step(o: Float32Array, at: number, ph: number, len: number, hipY: number) {
  ph -= Math.floor(ph); let z: number, y: number = J.ankle, foot = 0; const a = (len * DUTY) / 2;
  if (ph < DUTY) {
    const u = ph / DUTY; z = lerp(-a, a, u); foot = 0.32 * (1 - smoothstep(0, 0.16, u)) - 0.62 * smoothstep(0.62, 1, u) ** 1.4;
    if (foot > 0) y += Math.sin(foot) * 0.04; else { const s = Math.sin(-foot), c = Math.cos(foot); y += BALL * s + 0.07 * (c - 1); z += -BALL + BALL * c + 0.07 * s; }
  } else {
    const u = (ph - DUTY) / (1 - DUTY), e = u * u * (3 - 2 * u), z0 = a - BALL + BALL * Math.cos(0.62) + 0.07 * Math.sin(0.62); z = lerp(z0, -a, e); y += 0.073 * (1 - smoothstep(0, 0.45, u)) + 0.062 * Math.sin(Math.PI * clamp(u * 1.12 + 0.02, 0, 1)); foot = lerp(-0.62, 0.32, smoothstep(0.06, 0.9, u));
  }
  leg(o, at, y - hipY, z, foot);
}
/** walking; `cyc` counts double steps, `len` = length of one in metres of the body, `hold`: 1 = leads a child, -1 = is the child */
export function walkPose(o: Float32Array, l: Look, cyc: number, v: number, len: number, hold: number) {
  const w = TAU * cyc, reach = len / 1.4, hip = J.hip - 0.008 - reach * reach * (0.019 - 0.019 * Math.cos(2 * w - 3.8)); // highest when the legs pass each other
  o[3] = hip - J.hip; step(o, 0, cyc, len, hip); step(o, 4, cyc + 0.5, len, hip); o[7] = l.lean + 0.015 + 0.02 * v;
  // left leg is in front at cyc = 0, so the right arm is too; the forearm lags a little
  const s = Math.cos(w), s2 = Math.cos(w - 0.35), A = (0.18 + 0.19 * v) * l.swing;
  o[8] = -A * s + 0.03; o[9] = 0.05; o[10] = 0.2 + 0.1 * v * (1 - s2); o[11] = 0.25; o[12] = A * s + 0.03; o[13] = 0.05; o[14] = 0.2 + 0.1 * v * (1 + s2); o[15] = 0.25;
  o[16] = -0.03 + l.lean * 0.7 + 0.012 * Math.sin(2 * w); o[17] = -0.05 * s * v; o[18] = 0.075 * s * v; o[19] = -0.07 * s * v;
  if (l.phone) phoneArm(o); if (l.carrier) { o[8] *= 0.3; o[9] = 0.07; o[10] = 0.06; o[11] = 0; } hand(o, hold);
}
const phoneArm = (o: Float32Array) => { o[12] = 0.42; o[13] = 0.02; o[14] = 1.62; o[15] = 0.45; o[16] = -0.3; };
const hand = (o: Float32Array, hold: number) => { if (hold > 0) { o[12] = 0.1 + o[12] * 0.2; o[13] = 0.17; o[14] = 0.12; o[15] = 0; } else if (hold < 0) { o[8] = 0.35 + o[8] * 0.15; o[9] = 0.62; o[10] = 0.5; o[11] = -0.2; } };
export function standPose(o: Float32Array, l: Look, seed: number, t: number, hold: number) {
  const T = t + seed * 97, side = Math.sin(T * 0.19 + seed * 40) > 0 ? 1 : -1, sh = Math.sin(T * 0.37), breath = Math.sin(T * 1.5), lazy = 0.05 + 0.05 * (0.5 + 0.5 * Math.sin(T * 0.23)) + seed * 0.05;
  const hip = J.hip - 0.006 - 0.004 * sh; o[3] = hip - J.hip; leg(o, side > 0 ? 0 : 4, J.ankle - hip, 0.005, 0); leg(o, side > 0 ? 4 : 0, J.ankle - hip, -lazy, 0); o[7] = l.lean + 0.006 * breath;
  const g = Math.sin(T * 0.31) + Math.sin(T * 0.53 + 1.7), look = Math.sign(g) * smoothstep(0.5, 1.5, Math.abs(g)) * 0.7;
  o[8] = 0.03 + 0.03 * sh; o[9] = 0.05; o[10] = 0.16; o[11] = 0.3; o[12] = 0.05 - 0.03 * sh; o[13] = 0.05; o[14] = 0.2; o[15] = 0.3; o[16] = l.lean * 0.7 - 0.03; o[17] = look; o[18] = look * 0.18; o[19] = 0.05 * side;
  switch (l.idle) {
    case Idle.Phone: phoneArm(o); o[12] += 0.02 * sh; o[16] = -0.42 + 0.02 * breath; o[17] = look * 0.12; break;
    case Idle.Clasped: o[8] = o[12] = 0.24; o[9] = o[13] = 0.0; o[10] = 0.75; o[14] = 0.72; o[11] = o[15] = 0.95; break;
    case Idle.Crossed: o[8] = 0.2; o[12] = 0.12; o[9] = o[13] = 0.11; o[10] = 1.4; o[14] = 1.58; o[11] = 1.03; o[15] = 1.12; break;
    default:
  }
  if (l.carrier) { o[8] = 0.02; o[9] = 0.07; o[10] = 0.05; o[11] = 0; } hand(o, hold);
}
