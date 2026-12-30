/**
 * The skeleton (rest pose: arms 45 degrees down, all bones axis-aligned) and the skin weights as functions of the rest position.
 * Because the weights depend on position only, overlapping shells (sleeve over torso, leg under shirt) deform together.
 * Helper bones carry half of the bend at elbow, hip and knee, so joints keep their volume without corrective shapes.
 */
import { smoothstep } from '../../core/math';
import { add, dot, type V3 } from './sdf';

/** bone, weight, bone, weight ... */
export type Weights = number[];

export const enum B {
  Hips, Spine1, Spine2, Spine3, Neck, Head, EyeR, EyeL, Lids, Pack, Cam, Phone, Card,
  ClavR, ArmR, ElbR, ForeR, TwistR, HandR, ThumbR, Thumb2R, IndexR, Index2R, FingR, Fing2R, HipR, ThighR, KneeR, ShinR, FootR, ToeR,
  ClavL, ArmL, ElbL, ForeL, TwistL, HandL, ThumbL, Thumb2L, IndexL, Index2L, FingL, Fing2L, HipL, ThighL, KneeL, ShinL, FootL, ToeL,
  Count,
}
/** offset from a right-side bone to its left twin */
export const SIDE = B.ClavL - B.ClavR;
export const mirrorBone = (b: number) => (b >= B.ClavR && b < B.ClavL ? b + SIDE : b === B.EyeR ? B.EyeL : b);

export interface Body {
  female: boolean; scale: number;
  shoulder: V3; elbow: V3; wrist: V3; hip: V3; knee: V3; ankle: V3; ball: V3; eye: V3;
  upperArm: number; foreArm: number; thigh: number; shin: number;
}
const S = Math.SQRT1_2;
/** rest direction of the right arm, back of the hand, thumb side */
export const ARM_DIR: V3 = [S, -S, 0], ARM_BACK: V3 = [S, S, 0], ARM_THUMB: V3 = [0, 0, -1];

export function makeBody(female: boolean): Body {
  const upperArm = female ? 0.272 : 0.284, foreArm = female ? 0.236 : 0.248;
  const shoulder: V3 = female ? [0.154, 1.384, 0.012] : [0.174, 1.388, 0.012], elbow = add(shoulder, ARM_DIR, upperArm), wrist = add(elbow, ARM_DIR, foreArm);
  const hip: V3 = [female ? 0.09 : 0.088, 0.9, 0.004], knee: V3 = [female ? 0.088 : 0.094, 0.49, -0.004], ankle: V3 = [0.09, 0.095, 0.02];
  return {
    female, scale: female ? 0.977 : 1.02, shoulder, elbow, wrist, hip, knee, ankle, ball: [0.094, 0.028, -0.112], eye: [0.0315, 1.607, -0.0745], upperArm, foreArm,
    thigh: Math.hypot(hip[0] - knee[0], hip[1] - knee[1], hip[2] - knee[2]), shin: Math.hypot(ankle[0] - knee[0], ankle[1] - knee[1], ankle[2] - knee[2]),
  };
}
/** finger layout in hand space: distance along the hand, position across it (+ = thumb side) */
export const FINGERS = [{ x: 0.092, t: 0.030, len: 0.070, r: 0.0088 }, { x: 0.096, t: 0.010, len: 0.077, r: 0.0089 }, { x: 0.092, t: -0.0095, len: 0.071, r: 0.0085 }, { x: 0.084, t: -0.028, len: 0.056, r: 0.0076 }];
export const onHand = (b: Body, x: number, y: number, t: number): [number, number, number] => add(add(add(b.wrist, ARM_DIR, x), ARM_BACK, y), ARM_THUMB, t);

/** [parent, rest position] per bone */
export function restBones(b: Body): { parent: number; pos: V3 }[] {
  const out: { parent: number; pos: V3 }[] = new Array(B.Count);
  const set = (i: number, parent: number, pos: V3) => { out[i] = { parent, pos }; };
  set(B.Hips, -1, [0, 0.94, 0]); set(B.Spine1, B.Hips, [0, 1.02, 0.015]); set(B.Spine2, B.Spine1, [0, 1.14, 0.012]); set(B.Spine3, B.Spine2, [0, 1.26, 0.018]);
  set(B.Neck, B.Spine3, [0, 1.445, 0.022]); set(B.Head, B.Neck, [0, 1.535, 0.004]);
  set(B.EyeR, B.Head, b.eye); set(B.EyeL, B.Head, [-b.eye[0], b.eye[1], b.eye[2]]); set(B.Lids, B.Head, [0, b.eye[1], b.eye[2]]);
  set(B.Pack, B.Spine3, [0, 1.3, 0.12]); set(B.Cam, B.Spine3, [0, 1.17, -0.152]); set(B.Phone, B.HandR, onHand(b, 0.075, -0.026, 0.0)); set(B.Card, B.HandR, onHand(b, 0.13, -0.02, 0.03));
  const right = (k: number) => {
    const m = (p: V3): V3 => (k ? [-p[0], p[1], p[2]] : p), o = k * SIDE;
    set(B.ClavR + o, B.Spine3, m([0.022, 1.385, -0.005])); set(B.ArmR + o, B.ClavR + o, m(b.shoulder)); set(B.ElbR + o, B.ArmR + o, m(b.elbow)); set(B.ForeR + o, B.ArmR + o, m(b.elbow));
    set(B.TwistR + o, B.ForeR + o, m(add(b.elbow, ARM_DIR, b.foreArm * 0.5))); set(B.HandR + o, B.TwistR + o, m(b.wrist));
    set(B.ThumbR + o, B.HandR + o, m(onHand(b, 0.028, -0.008, 0.028))); set(B.Thumb2R + o, B.ThumbR + o, m(onHand(b, 0.066, -0.018, 0.052)));
    const f = FINGERS; set(B.IndexR + o, B.HandR + o, m(onHand(b, f[0].x, 0.002, f[0].t))); set(B.Index2R + o, B.IndexR + o, m(onHand(b, f[0].x + f[0].len * 0.52, -0.001, f[0].t)));
    set(B.FingR + o, B.HandR + o, m(onHand(b, 0.092, 0.002, -0.008))); set(B.Fing2R + o, B.FingR + o, m(onHand(b, 0.131, -0.001, -0.008)));
    set(B.HipR + o, B.Hips, m(b.hip)); set(B.ThighR + o, B.Hips, m(b.hip)); set(B.KneeR + o, B.ThighR + o, m(b.knee)); set(B.ShinR + o, B.ThighR + o, m(b.knee)); set(B.FootR + o, B.ShinR + o, m(b.ankle)); set(B.ToeR + o, B.FootR + o, m(b.ball));
  };
  right(0); right(1);
  return out;
}

const ss = smoothstep;
/** splits a 0..1 transition over parent, helper, child so that the helper peaks in the middle */
const three = (a: number): [number, number, number] => [Math.max(0, 1 - 2 * a), 1 - Math.abs(2 * a - 1), Math.max(0, 2 * a - 1)];

export function weights(b: Body) {
  const spine = (y: number): Weights => { const t = [1, ss(0.96, 1.08, y), ss(1.08, 1.2, y), ss(1.19, 1.33, y), ss(1.425, 1.48, y), ss(1.5, 1.555, y)], w: Weights = []; for (let i = 0; i < 6; i++) { const v = t[i] * (1 - (t[i + 1] ?? 0)); if (v > 0) w.push(i, v); } return w; };
  const scale = (w: Weights, k: number, out: Weights) => { if (k > 0) for (let i = 0; i < w.length; i += 2) out.push(w[i], w[i + 1] * k); };
  /** arm chain for a point on the right side, by distance along the arm */
  const armChain = (t: number, L: number): Weights => {
    const F = b.foreArm, e = three(ss(L - 0.05, L + 0.055, t)), tw = ss(L + 0.07, L + F * 0.85, t), h = ss(L + F - 0.022, L + F + 0.014, t);
    return [B.ArmR, e[0], B.ElbR, e[1], B.ForeR, e[2] * (1 - tw) * (1 - h), B.TwistR, e[2] * tw * (1 - h), B.HandR, h];
  };
  const legChain = (y: number): Weights => { const k = three(ss(b.knee[1] + 0.065, b.knee[1] - 0.06, y)); return [B.ThighR, k[0], B.KneeR, k[1], B.ShinR, k[2]]; };
  const flip = (w: Weights, left: boolean): Weights => (left ? w.map((v, i) => (i % 2 ? v : mirrorBone(v))) : w);

  /** shirt, trousers and neck: torso with a smooth hand-over to arms and thighs. `wide` = softer left/right split for hanging cloth */
  const torso = (wide = 0.03, arms = 1): ((p: V3) => Weights) => (p) => {
    const left = p[0] < 0, q: V3 = [Math.abs(p[0]), p[1], p[2]], out: Weights = [], r = add(q, b.shoulder, -1), t = dot(r, ARM_DIR), side = add(r, ARM_DIR, -t), under = dot(side, ARM_BACK), perp = Math.hypot(side[2], under < 0 ? under * 1.28 : under); // below the axis the chest begins sooner
    const arm = ss(-0.05, 0.055, t) * (1 - ss(0.078, 0.125, perp)) * arms, leg = 1 - ss(b.hip[1] - 0.095, b.hip[1] + 0.05, q[1]);
    if (arm > 0) scale(flip(armChain(t, b.upperArm), left), arm, out);
    const rest = 1 - arm;
    if (leg > 0) {
      const h = three(leg), rx = ss(-wide, wide, p[0]);
      out.push(B.Hips, h[0] * rest);
      for (const [k, w] of [[0, rx], [1, 1 - rx]] as const) if (w > 0) { out.push(B.HipR + k * SIDE, h[1] * w * rest); scale(flip(legChain(q[1]), k === 1), h[2] * w * rest, out); }
    } else {
      const clav = ss(0.045, 0.13, q[0]) * ss(1.27, 1.385, q[1]) * 0.85, sp = spine(q[1]);
      for (let i = 0; i < sp.length; i += 2) { const c = sp[i] === B.Spine3 || sp[i] === B.Neck ? clav : 0; out.push(sp[i], sp[i + 1] * (1 - c) * rest); if (c > 0) out.push(left ? B.ClavL : B.ClavR, sp[i + 1] * c * rest); }
    }
    return out;
  };
  const arm = (p: V3): Weights => armChain(dot(add(p, b.shoulder, -1), ARM_DIR), b.upperArm);
  const leg = (p: V3): Weights => legChain(p[1]);
  const foot = (p: V3): Weights => { const t = ss(b.ball[2] + 0.028, b.ball[2] - 0.022, p[2]), s = ss(0.1, 0.135, p[1]) * 0.6 * (p[2] > -0.06 ? 1 : 0); return [B.FootR, (1 - t) * (1 - s), B.ToeR, t, B.ShinR, s]; };
  const head = (p: V3): Weights => { const h = ss(1.475, 1.525, p[1] - p[2] * 0.45), n = ss(1.42, 1.465, p[1]); return [B.Head, h, B.Neck, (1 - h) * n, B.Spine3, (1 - h) * (1 - n)]; };
  const one = (bone: number) => { const w = [bone, 1]; return () => w; };
  return { torso, arm, leg, foot, head, one, spine };
}
