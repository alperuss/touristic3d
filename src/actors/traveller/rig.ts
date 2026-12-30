/**
 * Pose solver. An animation fills a flat list of numbers (angles in radians, targets in metres, model space); lists can be
 * mixed linearly, so cross-fades and layers are trivial. The solver turns the list into bone rotations with analytic
 * two-bone IK for the legs (always) and for the arms (weighted).
 */
import * as THREE from 'three';
import { clamp } from '../../core/math';
import { ARM_DIR, B, SIDE, type Body, type restBones } from './skeleton';

export const enum P {
  HX, HY, HZ, HF, HW, HR,       // pelvis position (rest bone position 0, 0.94, 0), lean forward, yaw (left +), roll (right side up +)
  SF, SW, SR,                   // spine, spread over three joints
  NF, NW, NR, DF, DW, DR,       // neck, head
  CAM, PHONE, CARD, PACKY, PACKF, SWING, LID, BREATH,
  LEG,                          // two blocks of LN
  ARM = LEG + 14,               // two blocks of AN
  Count = ARM + 46,
}
export const LN = 7, AN = 23;
/** leg block: ankle position, foot pitch (toes up +), foot yaw (outwards +), toe bend, knee outwards */
export const enum L { X, Y, Z, PITCH, YAW, TOE, KNEE }
/** arm block: forward swing, sideways lift, inward turn, elbow, pronation, wrist flexion, clavicle up / forward, IK weight, wrist target, hand rotation, elbow direction, curls */
export const enum A { FLEX, ABD, ROT, ELBOW, PRON, WRIST, CUP, CFW, IK, TX, TY, TZ, QX, QY, QZ, QW, EX, EY, EZ, INDEX, FING, THUMB, SPLAY }
export const legAt = (side: 0 | 1) => P.LEG + side * LN, armAt = (side: 0 | 1) => P.ARM + side * AN;

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1), S = Math.SQRT1_2;
const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const m4 = new THREE.Matrix4(), b1 = V(), b2 = V(), b3 = V();
/** rotation whose first axis is `dir` and whose second lies in the plane of `dir` and `h` */
export function frame(dir: THREE.Vector3, h: THREE.Vector3, out: THREE.Quaternion) { b1.copy(dir).normalize(); b3.crossVectors(b1, h).normalize(); b2.crossVectors(b3, b1); return out.setFromRotationMatrix(m4.makeBasis(b1, b2, b3)); }
const inv = (d: THREE.Vector3, h: THREE.Vector3) => frame(d, h, Q()).invert();

/** rest directions of the arm per side: along, back of the hand, elbow hinge */
export const REST = [
  { dir: new THREE.Vector3(S, -S, 0), back: new THREE.Vector3(S, S, 0), hinge: new THREE.Vector3(S, S, 0) },
  { dir: new THREE.Vector3(-S, -S, 0), back: new THREE.Vector3(-S, S, 0), hinge: new THREE.Vector3(S, -S, 0) },
];
const HAND0 = REST.map((r) => inv(r.dir, r.back)), ARM0 = REST.map((r) => inv(r.dir, r.hinge));
/** hand rotation from the direction of the fingers and the direction the palm faces */
export function handQuat(side: 0 | 1, fingers: readonly number[], palm: readonly number[], out = Q()) { return frame(tmpA.fromArray(fingers as number[]), tmpB.fromArray(palm as number[]).negate(), out).multiply(HAND0[side]); }
const tmpA = V(), tmpB = V(), q1 = Q(), q2 = Q(), q3 = Q(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), v5 = V();

export class Rig {
  readonly local: THREE.Quaternion[] = Array.from({ length: B.Count }, Q);
  readonly pos: THREE.Vector3[]; readonly scale = new Float32Array(B.Count).fill(1);
  private w: THREE.Quaternion[] = Array.from({ length: B.Count }, Q); readonly wp: THREE.Vector3[] = Array.from({ length: B.Count }, V);
  private rest: THREE.Vector3[]; private off: THREE.Vector3[]; private parent: number[]; private thigh0: THREE.Quaternion[]; private shin0: THREE.Quaternion[];
  constructor(readonly body: Body, bones: ReturnType<typeof restBones>) {
    this.rest = bones.map((b) => new THREE.Vector3(...b.pos)); this.parent = bones.map((b) => b.parent);
    this.off = bones.map((b, i) => (b.parent < 0 ? this.rest[i].clone() : this.rest[i].clone().sub(this.rest[b.parent]))); this.pos = this.off.map((o) => o.clone());
    this.thigh0 = [0, 1].map((s) => inv(v1.copy(this.rest[B.KneeR + s * SIDE]).sub(this.rest[B.ThighR + s * SIDE]), X)); this.shin0 = [0, 1].map((s) => inv(v1.copy(this.rest[B.FootR + s * SIDE]).sub(this.rest[B.KneeR + s * SIDE]), X));
  }
  /** world (model space) rotation of a bone after solve() */
  world(b: number) { return this.w[b]; }
  private set(b: number, world: THREE.Quaternion) { this.w[b].copy(world); const p = this.parent[b]; if (p < 0) this.local[b].copy(world); else this.local[b].copy(q3.copy(this.w[p]).invert().multiply(world)); }
  private place(b: number) { const p = this.parent[b]; this.wp[b].copy(this.pos[b]).applyQuaternion(this.w[p]).add(this.wp[p]); }
  private euler(out: THREE.Quaternion, fwd: number, yaw: number, roll: number) { return out.setFromAxisAngle(Y, yaw).multiply(q1.setFromAxisAngle(X, -fwd)).multiply(q1.setFromAxisAngle(Z, roll)); }
  private rel(b: number, fwd: number, yaw: number, roll: number) { this.local[b].copy(this.euler(q2, fwd, yaw, roll)); this.w[b].copy(this.w[this.parent[b]]).multiply(this.local[b]); this.place(b); }

  solve(p: Float32Array) {
    const { w, wp, rest, body } = this;
    this.pos[B.Hips].set(p[P.HX], p[P.HY], p[P.HZ]); wp[B.Hips].copy(this.pos[B.Hips]); this.set(B.Hips, this.euler(q2, p[P.HF], p[P.HW], p[P.HR]));
    this.rel(B.Spine1, p[P.SF] * 0.36, p[P.SW] * 0.28, p[P.SR] * 0.34); this.rel(B.Spine2, p[P.SF] * 0.34, p[P.SW] * 0.34, p[P.SR] * 0.33); this.rel(B.Spine3, p[P.SF] * 0.3 - p[P.BREATH] * 0.012, p[P.SW] * 0.38, p[P.SR] * 0.33);
    this.rel(B.Neck, p[P.NF], p[P.NW], p[P.NR]); this.rel(B.Head, p[P.DF], p[P.DW], p[P.DR]);
    for (const s of [0, 1] as const) { this.leg(p, s); this.arm(p, s); }
    this.pos[B.Cam].copy(this.off[B.Cam]);
    const raise = p[P.CAM]; // the camera travels from the chest to the eyes
    q2.setFromAxisAngle(X, 0.1).multiply(q1.setFromAxisAngle(Z, p[P.SWING] * 0.5)); this.local[B.Cam].copy(q2); this.pos[B.Cam].x += p[P.SWING] * 0.012; this.pos[B.Cam].z -= Math.abs(p[P.SWING]) * 0.004;
    if (raise > 0) { v1.set(-0.004, body.eye[1] - 0.003, body.eye[2] - 0.062).sub(rest[B.Head]).applyQuaternion(w[B.Head]).add(wp[B.Head]).sub(wp[B.Spine3]).applyQuaternion(q1.copy(w[B.Spine3]).invert()); this.pos[B.Cam].lerp(v1, raise); this.pos[B.Cam].z -= Math.sin(Math.PI * raise) * 0.09; this.local[B.Cam].slerp(q1.multiply(w[B.Head]), raise); }
    this.scale[B.Phone] = Math.max(1e-4, p[P.PHONE]); this.scale[B.Card] = Math.max(1e-4, p[P.CARD]);
    this.pos[B.Pack].copy(this.off[B.Pack]); this.pos[B.Pack].y += p[P.PACKY]; this.local[B.Pack].setFromAxisAngle(X, -p[P.PACKF]); this.scale[B.Pack] = 1;
    this.local[B.Lids].setFromAxisAngle(X, -0.74 * clamp(p[P.LID], 0, 1));
  }
  /** the backpack on the knees of somebody sitting: flat, long side across */
  packOnLap(bottom: number) {
    const w = this.w[B.Hips]; void w; v1.set(0, bottom + 0.078, this.wp[B.Hips].z - 0.305); q2.setFromRotationMatrix(m4.makeBasis(v2.set(0, 0, -1), v3.set(-1, 0, 0), v4.set(0, 1, 0)));
    v2.set(0, 1.2, 0.195).sub(this.rest[B.Pack]).applyQuaternion(q2); v1.sub(v2).sub(this.wp[B.Spine3]); q1.copy(this.w[B.Spine3]).invert(); this.pos[B.Pack].copy(v1.applyQuaternion(q1)); this.local[B.Pack].copy(q1.multiply(q2));
  }

  private leg(p: Float32Array, side: 0 | 1) {
    const { w, wp, body } = this, o = legAt(side), k = side * SIDE, sg = side ? -1 : 1, L1 = body.thigh, L2 = body.shin, thigh = B.ThighR + k;
    this.place(B.HipR + k); wp[thigh].copy(wp[B.HipR + k]);
    const yaw = -sg * p[o + L.YAW], d = v1.set(p[o + L.X], p[o + L.Y], p[o + L.Z]).sub(wp[thigh]), D = clamp(d.length(), 0.2, (L1 + L2) * 0.9992); d.normalize();
    const pole = v2.set(Math.sin(sg * p[o + L.KNEE] - yaw * 0.7 - p[P.HW] * 0.3), 0.0, -Math.cos(sg * p[o + L.KNEE] - yaw * 0.7 - p[P.HW] * 0.3)); if (d.y > -0.35) pole.y = 0.8; // thighs level or higher: knees also point up
    const h = v3.crossVectors(d, pole).normalize(), e = v4.crossVectors(h, d), a = (L1 * L1 - L2 * L2 + D * D) / (2 * D), g = Math.sqrt(Math.max(0, L1 * L1 - a * a)), knee = v5.copy(wp[thigh]).addScaledVector(d, a).addScaledVector(e, g);
    this.set(thigh, frame(v2.copy(knee).sub(wp[thigh]), h, q2).multiply(this.thigh0[side])); this.set(B.HipR + k, q2.copy(w[B.Hips]).slerp(w[thigh], 0.5));
    this.set(B.ShinR + k, frame(v2.copy(wp[thigh]).addScaledVector(d, D).sub(knee), h, q2).multiply(this.shin0[side])); this.set(B.KneeR + k, q2.copy(w[thigh]).slerp(w[B.ShinR + k], 0.5)); wp[B.ShinR + k].copy(knee);
    q2.setFromAxisAngle(Y, yaw).multiply(q1.setFromAxisAngle(X, p[o + L.PITCH])); this.set(B.FootR + k, q2); this.local[B.ToeR + k].setFromAxisAngle(X, p[o + L.TOE]); w[B.ToeR + k].copy(w[B.FootR + k]).multiply(this.local[B.ToeR + k]);
  }

  private arm(p: Float32Array, side: 0 | 1) {
    const { w, wp, body } = this, o = armAt(side), k = side * SIDE, sg = side ? -1 : 1, R = REST[side], L1 = body.upperArm, L2 = body.foreArm, arm = B.ArmR + k, fore = B.ForeR + k, ik = clamp(p[o + A.IK], 0, 1);
    q2.setFromAxisAngle(Z, sg * p[o + A.CUP]).multiply(q1.setFromAxisAngle(Y, sg * p[o + A.CFW])); this.local[B.ClavR + k].copy(q2); w[B.ClavR + k].copy(w[B.Spine3]).multiply(q2); this.place(B.ClavR + k); this.place(arm);
    // hanging frame: turns with the chest, leans only a little with it
    const hang = QA.setFromAxisAngle(Y, p[P.HW] + p[P.SW]).multiply(q1.setFromAxisAngle(X, -(p[P.HF] + p[P.SF]) * 0.4)).multiply(q1.setFromAxisAngle(Z, (p[P.HR] + p[P.SR]) * 0.4)).multiply(q1.setFromAxisAngle(X, p[o + A.FLEX])).multiply(q1.setFromAxisAngle(Z, sg * p[o + A.ABD])).multiply(q1.setFromAxisAngle(Y, sg * p[o + A.ROT]));
    const dir = v1.set(0, -1, 0).applyQuaternion(hang), hinge = v2.copy(X).applyQuaternion(hang), fdir = v3.copy(dir).applyAxisAngle(hinge, p[o + A.ELBOW]);
    const qa = frame(dir, hinge, QB).multiply(ARM0[side]), qf = frame(fdir, hinge, QC).multiply(ARM0[side]); let twist = -sg * p[o + A.PRON]; const qh = QD.copy(qf).multiply(q1.setFromAxisAngle(R.dir, twist)).multiply(q1.setFromAxisAngle(Z, -sg * p[o + A.WRIST]));
    if (ik > 0) {
      const d = v1.set(p[o + A.TX], p[o + A.TY], p[o + A.TZ]).sub(wp[arm]), D = clamp(d.length(), Math.abs(L1 - L2) + 0.03, (L1 + L2) * 0.999); d.normalize();
      const flex = v2.set(-p[o + A.EX], -p[o + A.EY], -p[o + A.EZ]); flex.addScaledVector(d, -flex.dot(d)).normalize(); const h = v3.crossVectors(d, flex), a = (L1 * L1 - L2 * L2 + D * D) / (2 * D), g = Math.sqrt(Math.max(0, L1 * L1 - a * a)), up = v4.copy(d).multiplyScalar(a).addScaledVector(flex, -g), fo = v5.copy(d).multiplyScalar(D).sub(up);
      frame(up, h, q2).multiply(ARM0[side]); qa.slerp(q2, ik); frame(fo, h, q2).multiply(ARM0[side]); qf.slerp(q2, ik);
      q2.set(p[o + A.QX], p[o + A.QY], p[o + A.QZ], p[o + A.QW]).normalize(); qh.slerp(q2, ik); q1.copy(qf).invert().multiply(qh); if (q1.w < 0) q1.set(-q1.x, -q1.y, -q1.z, -q1.w); twist = 2 * Math.atan2(q1.x * R.dir.x + q1.y * R.dir.y + q1.z * R.dir.z, q1.w); if (twist > Math.PI) twist -= 2 * Math.PI; if (twist < -Math.PI) twist += 2 * Math.PI;
    }
    this.set(arm, qa); this.set(fore, qf); this.set(B.ElbR + k, q2.copy(qa).slerp(qf, 0.5)); this.set(B.TwistR + k, q2.copy(qf).multiply(q1.setFromAxisAngle(R.dir, twist * 0.88))); this.set(B.HandR + k, qh);
    this.place(fore); wp[B.TwistR + k].copy(this.pos[B.TwistR + k]).applyQuaternion(w[fore]).add(wp[fore]); this.place(B.HandR + k);
    const ix = p[o + A.INDEX], fi = p[o + A.FING], th = p[o + A.THUMB], sp = p[o + A.SPLAY];
    this.local[B.IndexR + k].setFromAxisAngle(Z, -sg * ix * 1.25).multiply(q1.setFromAxisAngle(R.back, sp * 0.2)); this.local[B.Index2R + k].setFromAxisAngle(Z, -sg * ix * 1.55); this.local[B.FingR + k].setFromAxisAngle(Z, -sg * fi * 1.3); this.local[B.Fing2R + k].setFromAxisAngle(Z, -sg * fi * 1.65);
    this.local[B.ThumbR + k].setFromAxisAngle(R.dir, -sg * th * 0.85).multiply(q1.setFromAxisAngle(R.back, -th * 0.25 * sg)); this.local[B.Thumb2R + k].setFromAxisAngle(THUMB_AXIS[side], sg * th * 0.7);
  }
}
const QA = Q(), QB = Q(), QC = Q(), QD = Q(), THUMB_AXIS = [new THREE.Vector3(-S * 0.5, -S * 0.5, 0.0).addScaledVector(REST[0].dir, -0.35).normalize(), new THREE.Vector3(S * 0.5, -S * 0.5, 0.0).addScaledVector(REST[1].dir, -0.35).normalize()];
void ARM_DIR;
