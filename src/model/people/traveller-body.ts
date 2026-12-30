/**
 * The figure of the traveller: orange jacket, navy backpack with an amber strap, light cap, slate trousers, white shoes. Built once in about five
 * milliseconds; every vertex belongs to one bone of the skeleton in actors/traveller (half-way bones at elbow, hip and knee keep the joints round).
 */
import type * as THREE from 'three';
import { B, SIDE, type Body } from '../../actors/traveller/skeleton';
import { C, Kit, Part, toGeometry, blend, type P3 } from '../kit';
import { tube } from './figure';

/** bones without a joint of their own, they go along with another one: straps vanish while the pack is on the knees */
export const STRAPS = B.Count, BONES = B.Count + 1;
export interface TravellerBody { geometry: THREE.BufferGeometry; /** index ranges: hands and what they hold come first */ hands: number; all: number; /** bones in use, aBone is an index into this list */ used: number[] }
export interface Palette { jacket: number; hem: number; pack: number; strap: number; trousers: number; shoe: number; sole: number; skin: number; hair: number; cap: number; /** long hair in a pony tail */ tail: boolean }
export const PALETTES: Record<'a' | 'b', Palette> = {
  a: { jacket: C.orange, hem: 0xd9632a, pack: 0x1b2c66, strap: C.amber, trousers: 0x5a6880, shoe: C.white, sole: 0xd4d6d6, skin: 0xdfae8c, hair: 0x5a4232, cap: 0xf1efe8, tail: false },
  b: { jacket: C.orange, hem: 0xd9632a, pack: 0x1b2c66, strap: C.amber, trousers: 0x5a6880, shoe: C.white, sole: 0xd4d6d6, skin: 0xd09a76, hair: 0x3a2a22, cap: 0xf1efe8, tail: true },
};
/** rounded box as an outline with n corners, counter-clockwise from above, first corner at the front right; `p` = 2 round, 4 boxy */
const round = (n: number, p: number) => Array.from({ length: n }, (_, i) => { const a = Math.PI / 2 - ((i - 0.5) / n) * -Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = Math.pow(Math.abs(c) ** p + Math.abs(s) ** p, -1 / p); return [c * k, -s * k] as const; });
const O14 = round(14, 2.9), O12 = round(12, 2.5), O10 = round(10, 2.3), O8 = round(8, 2.3), O6 = round(6, 2.2), PACK = round(12, 4.2), SHOE = round(12, 3.4);
type Tag = (x: number, y: number, z: number) => number;

export function buildTraveller(body: Body, c: Palette): TravellerBody { const g = buildInSteps(body, c); for (;;) { const s = g.next(); if (s.done) return s.value; } }
/** the same with a halt between the parts: the first run is slow, no picture should wait for all of it */
export function* buildInSteps(body: Body, c: Palette): Generator<void, TravellerBody> {
  const k = new Kit(), tags: Tag[] = [], part = Part.Plain, paint = (col: number) => () => ({ c: col, part });
  /** faces drawn inside `f` get their bone from `t`, a function of the resting position */
  const on = (t: number | Tag, f: () => void) => { tags.push(typeof t === 'number' ? () => t : t); k.bone = tags.length; f(); };
  const L1 = body.upperArm, W = L1 + body.foreArm, sx = body.shoulder[0], sy = body.shoulder[1], S = Math.SQRT1_2;
  // --- arms: drawn hanging from the origin, x = back of the hand, -z = thumb; the resting pose holds them 45 degrees away
  for (const s of [0, 1] as const) {
    if (s) yield; const o = s * SIDE, m = s ? -1 : 1, along = (x: number, y: number) => (Math.abs(x) - sx) * S - (y - sy) * S, arm = (f: () => void) => k.at(m * sx, sy, body.shoulder[2], 0, f, 0, (m * Math.PI) / 4, m, 1, 1);
    on((x, y) => { const t = along(x, y); return t < L1 - 0.03 ? B.ArmR + o : t < L1 + 0.03 ? B.ElbR + o : t < L1 + 0.12 ? B.ForeR + o : B.TwistR + o; }, () => arm(() => {
      tube(k, O10, [[0.05, 0.022, 0.03], [0.034, 0.044, 0.052], [-0.02, 0.058, 0.066], [-L1 * 0.6, 0.053, 0.06], [-L1 + 0.05, 0.049, 0.055], [-L1, 0.048, 0.055], [-L1 - 0.05, 0.047, 0.052], [-W + 0.055, 0.042, 0.048]], paint(c.jacket), { top: true, line: () => false, y: [-W - 0.1, -0.05], grad: 0.1 });
      tube(k, O10, [[-W + 0.055, 0.044, 0.05], [-W + 0.012, 0.041, 0.046]], paint(c.hem), { bottom: true, y: [-9, -8] });
    }));
    on(B.HandR + o, () => arm(() => tube(k, O8, [[-W + 0.03, 0.026, 0.031], [-W - 0.02, 0.0245, 0.037], [-W - 0.07, 0.022, 0.045], [-W - 0.098, 0.018, 0.044]], paint(c.skin), { bottom: true, line: () => false })));
    const tip = -W - 0.09, two = (a: number, b: number, at: number): Tag => (x, y) => (along(x, y) < at + W ? a : b);
    on(two(B.FingR + o, B.Fing2R + o, 0.128), () => arm(() => tube(k, O6, [[tip, 0.0135, 0.031, 0.013], [tip - 0.04, 0.0125, 0.03, 0.0135], [tip - 0.075, 0.0095, 0.024, 0.0135]], paint(c.skin), { bottom: true, line: () => false })));
    on(two(B.IndexR + o, B.Index2R + o, 0.125), () => arm(() => tube(k, O6, [[tip, 0.0125, 0.0125, -0.031], [tip - 0.037, 0.0115, 0.0115, -0.031], [tip - 0.072, 0.0085, 0.0085, -0.03]], paint(c.skin), { bottom: true, line: () => false })));
    on((_x, _y, z) => (z > -0.062 ? B.ThumbR : B.Thumb2R) + o, () => arm(() => k.at(-0.008, -W - 0.024, -0.026, 0, () => tube(k, O6, [[0.012, 0.013, 0.013], [-0.044, 0.0125, 0.0125], [-0.082, 0.0085, 0.009]], paint(c.skin), { bottom: true, line: () => false }), 0.62)));
    if (s) continue;
    // phone with the map on it, and the card: both lie along the right hand, the screen looks out of the palm (-x)
    on(B.Phone, () => arm(() => { const y = -W - 0.075, q = (z0: number, y0: number, z1: number, y1: number, x: number, col: number, p: Part) => k.face([[x, y + y0, z1], [x, y + y0, z0], [x, y + y1, z0], [x, y + y1, z1]].reverse() as unknown as P3[], col, { part: p, edge: false });
      k.box(0.009, 0.154, 0.075, -0.026, y - 0.077, 0, C.ink, { grad: 0 }); q(-0.034, -0.072, 0.034, 0.072, -0.0312, 0xb9cdd4, Part.Glow);
      q(-0.028, -0.06, -0.018, 0.012, -0.0318, 0x1f9fa8, Part.Glow); q(-0.028, 0.004, 0.02, 0.014, -0.0318, 0x1f9fa8, Part.Glow); q(0.01, 0.004, 0.02, 0.046, -0.0318, 0x1f9fa8, Part.Glow); q(0.006, 0.042, 0.024, 0.06, -0.0322, 0xc98a1e, Part.Glow); }));
    on(B.Card, () => arm(() => k.box(0.0022, 0.0856, 0.054, -0.02, -W - 0.13 - 0.0428, -0.03, C.cyan, { grad: 0 }).box(0.0028, 0.014, 0.0542, -0.02, -W - 0.148, -0.03, C.white, { grad: 0, edge: false })));
  }
  const hands = k.triangles * 3;
  yield;
  // --- jacket
  on((_x, y) => (y < 0.95 ? B.Hips : y < 1.07 ? B.Spine1 : y < 1.2 ? B.Spine2 : B.Spine3), () => {
    tube(k, O14, [[0.8, 0.183, 0.141, 0.004], [0.845, 0.182, 0.138, 0.004]], paint(c.hem), { bottom: true, y: [-9, -8] });
    tube(k, O14, [[0.845, 0.179, 0.135, 0.004], [0.93, 0.173, 0.128, 0.004], [1.03, 0.168, 0.124, 0.002], [1.14, 0.174, 0.127], [1.27, 0.187, 0.132], [1.36, 0.19, 0.124, 0.004], [1.415, 0.172, 0.104, 0.008], [1.45, 0.118, 0.084, 0.012], [1.468, 0.074, 0.072, 0.014]], paint(c.jacket), { y: [0.7, 1.35], grad: 0.12, line: (j) => j === 0 });
const zip: [number, number][] = [[0.8, -0.1385], [0.845, -0.1325], [0.93, -0.1255], [1.03, -0.1235], [1.14, -0.1285], [1.27, -0.1335], [1.36, -0.1215], [1.415, -0.0975], [1.442, -0.082]]; for (let i = 0; i < zip.length - 1; i++) { const [y0, z0] = zip[i], [y1, z1] = zip[i + 1], w = 0.005; k.face([[w, y0, z0], [-w, y0, z0], [-w, y1, z1], [w, y1, z1]], C.white, { edge: false }); }
  });
  on(B.Spine3, () => { // collar and hood
    tube(k, O12, [[1.44, 0.074, 0.074, 0.012], [1.5, 0.066, 0.066, 0.006], [1.496, 0.056, 0.056, 0.006], [1.46, 0.052, 0.052, 0.006]], (_i, j) => ({ c: j === 0 ? c.hem : 0xb04f22, part }), { line: (j) => j === 1, y: [-9, -8] });
    k.at(0, 1.43, 0.105, 0, () => k.ball(0.1, 0, 0, 0, c.hem, { seg: 12, squash: 0.62, grad: 0 }), -0.35, 0, 1.12, 1, 0.62);
  });
  on(STRAPS, () => { for (const s of [1, -1] as const) { // over the shoulders, down to the ribs
    const p: P3[] = [[0.088, 1.385, 0.142], [0.092, 1.45, 0.07], [0.097, 1.458, 0.012], [0.102, 1.425, -0.07], [0.107, 1.36, -0.119], [0.112, 1.24, -0.1275], [0.126, 1.12, -0.113]];
    for (let i = 0; i < p.length - 1; i++) { const a = p[i], b = p[i + 1], w = 0.021, q: P3[] = [[s * (a[0] - w), a[1], a[2]], [s * (a[0] + w), a[1], a[2]], [s * (b[0] + w), b[1], b[2]], [s * (b[0] - w), b[1], b[2]]]; k.face(s > 0 ? q : q.reverse(), blend(c.pack, C.blue, 0.12), { lines: [false, true, false, true] }); }
  } });
  yield;
  // --- legs
  on(B.Hips, () => tube(k, O12, [[0.775, 0.13, 0.095, 0.004], [0.9, 0.165, 0.115, 0.004]], paint(c.trousers), { bottom: true, line: () => false }));
  for (const s of [0, 1] as const) {
    const o = s * SIDE, m = s ? -1 : 1, at = (y: number) => m * (y > 0.49 ? body.hip[0] + ((body.hip[1] - y) / (body.hip[1] - 0.49)) * (body.knee[0] - body.hip[0]) : body.knee[0] + ((0.49 - y) / 0.395) * (body.ankle[0] - body.knee[0]));
    const R = (y: number, w: number, d: number, z: number): [number, number, number, number, number] => [y, w, d, z, at(y)];
    on((_x, y) => (y > 0.86 ? B.HipR : y > 0.52 ? B.ThighR : y > 0.46 ? B.KneeR : B.ShinR) + o, () => {
      tube(k, O10, [R(0.9, 0.078, 0.1, 0.004), R(0.8, 0.081, 0.097, 0.002), R(0.66, 0.075, 0.09, 0), R(0.54, 0.068, 0.078, -0.002), R(0.49, 0.066, 0.076, -0.003), R(0.44, 0.064, 0.074, 0), R(0.27, 0.06, 0.07, 0.008), R(0.118, 0.056, 0.064, 0.014)], paint(c.trousers), { y: [0.05, 0.75], line: () => false });
      tube(k, O10, [R(0.118, 0.059, 0.067, 0.014), R(0.082, 0.058, 0.066, 0.014)], paint(blend(c.trousers, C.ink, 0.25)), { bottom: true, y: [-9, -8], line: (j) => j === 0 });
    });
    on((_x, y, z) => (z > body.ball[2] - 0.004 || y > 0.09 ? B.FootR : B.ToeR) + o, () => { // it bends at the ball of the foot
      const x = m * 0.092, sole = (y: number, w: number, z0: number, z1: number): [number, number, number, number, number] => [y, w, (z1 - z0) / 2, (z0 + z1) / 2, x];
      tube(k, SHOE, [sole(0, 0.043, -0.186, 0.066), sole(0.026, 0.048, -0.19, 0.07)], paint(c.sole), { bottom: true, line: (j) => j === 1, y: [-9, -8] });
      tube(k, SHOE, [sole(0.026, 0.046, -0.188, 0.068), sole(0.052, 0.044, -0.176, 0.067), sole(0.074, 0.039, -0.13, 0.065), sole(0.094, 0.036, -0.066, 0.062), sole(0.12, 0.034, -0.03, 0.056)], paint(c.shoe), { top: true, line: () => false, y: [0, 0.1], grad: 0.06 });
    });
  }
  yield;
  // --- backpack
  on(B.Pack, () => {
    tube(k, PACK, [[0.985, 0.118, 0.06, 0.2], [1.0, 0.138, 0.076, 0.2], [1.12, 0.145, 0.083, 0.203], [1.275, 0.142, 0.081, 0.2], [1.375, 0.128, 0.07, 0.195], [1.405, 0.1, 0.05, 0.19]], paint(c.pack), { top: true, bottom: true, y: [0.9, 1.3], grad: 0.12, line: (j) => j === 3 });
    tube(k, PACK, [[1.02, 0.1, 0.034, 0.276], [1.035, 0.11, 0.042, 0.276], [1.17, 0.108, 0.04, 0.276], [1.19, 0.098, 0.03, 0.272]], paint(blend(c.pack, C.blue, 0.2)), { top: true, bottom: true, y: [0.9, 1.1], line: (j) => j === 2 });
    // the amber strap over the lid with its buckle, a loop to carry it by
    const w = 0.017, path: readonly (readonly [number, number])[] = [[1.411, 0.15], [1.411, 0.232], [1.38, 0.27], [1.305, 0.285], [1.2, 0.291]]; for (let i = 0; i < path.length - 1; i++) { const [y0, z0] = path[i], [y1, z1] = path[i + 1]; k.face([[w, y0, z0], [-w, y0, z0], [-w, y1, z1], [w, y1, z1]], c.strap, { lines: [false, true, i === path.length - 2, true] }); }
    k.box(0.05, 0.026, 0.012, 0, 1.216, 0.294, C.white, { grad: 0 }); for (const s of [-1, 1]) k.box(0.01, 0.034, 0.014, s * 0.034, 1.4, 0.135, c.pack, { grad: 0, edge: false }); k.box(0.078, 0.01, 0.014, 0, 1.43, 0.135, c.pack, { grad: 0, edge: false });
  });
  // --- camera, only there while taking a picture
  on(B.Cam, () => k.box(0.112, 0.066, 0.036, 0, 1.137, -0.152, C.ink, { grad: 0 }).box(0.04, 0.016, 0.028, 0, 1.203, -0.152, C.steel, { grad: 0 }).cyl(0.027, 0.025, 0.036, 0.004, 1.167, -0.188, 0x4a5364, { axis: 'z', seg: 12, grad: 0 }).cyl(0.018, 0.018, 0.004, 0.004, 1.167, -0.207, C.glass, { axis: 'z', seg: 10, grad: 0, edge: false }));
  yield;
  // --- head: a hint of a face under the cap
  on((_x, y) => (y < 1.5 ? B.Neck : B.Head), () => tube(k, O10, [[1.45, 0.05, 0.052, 0.012], [1.56, 0.049, 0.052, 0.006]], paint(blend(c.skin, 0x8a5a40, 0.18)), { line: () => false }));
  on(B.Head, () => {
    const back = (i: number) => i >= 4 && i <= 10, H = 0.004; // sides of O14 that look backwards
    tube(k, O14, [[1.512, 0.04, 0.048, -0.022], [1.527, 0.062, 0.074, -0.018], [1.56, 0.08, 0.094, -0.01], [1.605, 0.088, 0.102, -0.003], [1.65, 0.091, 0.106, 0], [1.7, 0.09, 0.105, 0.002]], paint(c.skin), { bottom: true, line: () => false, y: [1.4, 1.54] });
    tube(k, O14, [[1.545, 0.07, 0.082, 0.004], [1.575, 0.09, 0.106, 0.004], [1.63, 0.0965, 0.113, H], [1.7, 0.097, 0.113, H]], (i) => (back(i) ? { c: c.hair, part } : null), { bottom: false, line: (j) => j === 0, y: [1.5, 1.7] });
    for (const s of [-1, 1]) { k.ball(0.019, s * 0.093, 1.602, 0.006, c.skin, { seg: 8 }); k.at(s * 0.0335, 1.612, -0.1015, -s * 0.32, () => k.pane(0.012, 0.02, 0, 0, 0, 0, -1, 0x3a302c, { part, edge: false, lift: 0.0015 })); }
    k.face([[0.013, 1.572, -0.1], [-0.013, 1.572, -0.1], [0, 1.603, -0.103]], c.skin, { edge: false }).face([[0, 1.576, -0.121], [0, 1.603, -0.103], [0.013, 1.572, -0.1]], blend(c.skin, 0xffffff, 0.12), { edge: false }).face([[0, 1.576, -0.121], [-0.013, 1.572, -0.1], [0, 1.603, -0.103]], blend(c.skin, 0xffffff, 0.04), { edge: false }).face([[0, 1.576, -0.121], [0.013, 1.572, -0.1], [-0.013, 1.572, -0.1]], blend(c.skin, 0x8a5a40, 0.3), { edge: false });
    // cap: crown, band and visor
    tube(k, O14, [[1.662, 0.101, 0.117, 0.004], [1.69, 0.102, 0.118, 0.004]], paint(blend(c.cap, C.shade, 0.3)), { line: (j) => j === 0, bottom: true, y: [-9, -8] });
    tube(k, O14, [[1.69, 0.101, 0.117, 0.004], [1.73, 0.096, 0.112, 0.006], [1.763, 0.078, 0.092, 0.008], [1.784, 0.046, 0.056, 0.01], [1.791, 0.02, 0.024, 0.011]], paint(c.cap), { top: true, line: () => false, y: [1.5, 1.7] }); k.cyl(0.011, 0.008, 0.008, 0, 1.79, 0.011, c.strap, { seg: 8, grad: 0, edge: false });
    const n = 8, inner = (i: number): P3 => { const a = Math.PI * (0.14 + (0.72 * i) / n); return [Math.cos(a) * 0.1, 1.672, -Math.sin(a) * 0.115 + 0.004]; }, outer = (i: number): P3 => { const a = Math.PI * (0.14 + (0.72 * i) / n); return [Math.cos(a) * 0.098, 1.652 + Math.abs(Math.cos(a)) * 0.004, -0.02 - Math.sin(a) * 0.178]; };
    for (let i = 0; i < n; i++) { const a = inner(i), b = inner(i + 1), d = outer(i + 1), e = outer(i), low = (p: P3): P3 => [p[0], p[1] - 0.007, p[2]]; k.face([e, d, b, a], c.cap, { lines: [true, false, true, false] }).face([low(a), low(b), low(d), low(e)], blend(c.cap, C.shade, 0.5), { edge: false }).face([low(e), low(d), d, e], blend(c.cap, C.shade, 0.25), { edge: false }); }
    if (c.tail) { k.at(0, 1.6, 0.118, 0, () => tube(k, O8, [[0.03, 0.022, 0.02], [0, 0.034, 0.03, 0.012], [-0.09, 0.034, 0.028, 0.03], [-0.17, 0.01, 0.01, 0.03]], paint(c.hair), { top: true, line: () => false })); }
  });
  yield;
  // bones: from the tag to the list of those in use
  const a = k.arrays(), used: number[] = [], slot = new Map<number, number>(), p = a.position, bone = a.aBone!; for (let i = 0; i < bone.length; i++) { const b = tags[bone[i] - 1](p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); let n = slot.get(b); if (n === undefined) { slot.set(b, (n = used.length)); used.push(b); } bone[i] = n; }
  return { geometry: toGeometry(a), hands, all: a.index.length, used };
}
