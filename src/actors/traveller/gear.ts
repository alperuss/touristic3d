/** Backpack with straps, side pocket and bottle; travel camera on a neck strap; phone and transit card. */
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/math';
import { add, norm, solid, type Key, type SDF, type V3 } from './sdf';
import { fan, grad, MeshBuilder, rings, type Surface } from './mesh';
import { ARM_BACK, ARM_DIR, ARM_THUMB, B, onHand, type Body, type weights } from './skeleton';
import { disc, M, shade, type Fields, type Look } from './body';

export const CAM_Z = -0.152;
const tau = Math.PI * 2, UP: V3 = [0, 1, 0], X: V3 = [1, 0, 0], Zb: V3 = [0, 0, 1];
/** rest frame of the props, also used by the animation to place them */
export const PACK_BACK = 0.118;

export function buildPack(m: MeshBuilder, b: Body, F: Fields, W: ReturnType<typeof weights>, c: Look): SDF {
  const w = () => [B.Pack, 1], zb = b.female ? 0.112 : 0.122, k = b.female ? 0.92 : 1, y0 = b.female ? 1.0 : 0.985;
  // the bag: rounded, softly stuffed; u = X, v = back (+Z). Axis upwards
  const keys: Key[] = ([[0, 0, 0.075, 0.1, 0.045, 0.045], [0.012, 0, 0.076, 0.124, 0.062, 0.06], [0.04, 0, 0.078, 0.138, 0.074, 0.07], [0.12, 0, 0.08, 0.146, 0.08, 0.073], [0.23, 0, 0.078, 0.147, 0.077, 0.072], [0.33, 0, 0.074, 0.141, 0.07, 0.069], [0.4, 0, 0.068, 0.125, 0.06, 0.063], [0.435, 0, 0.062, 0.098, 0.046, 0.054], [0.45, 0, 0.057, 0.06, 0.028, 0.035]] as const).map((q) => [q[0] * k, 0, q[2], q[3] * k, q[4] * k, q[5]] as const);
  const o: V3 = [0, y0, zb], bag = solid(o, UP, X, Zb, keys, 3.4, [{ a0: 0.3, s0: 0.1, a1: 0.9, s1: 0.2, h: 0.003, w: 0.02 }, { a0: 2.7, s0: 0.12, a1: 2.2, s1: 0.25, h: 0.003, w: 0.02 }, { a0: 1.2, s0: 0.36, a1: 2, s1: 0.35, h: 0.003, w: 0.018 }]);
  // equal arc lengths on a rounded rectangle
  const rr = (q: number) => { const a = q * tau; return Math.atan2(Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.62) * 0.55, Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.62)) / tau; };
  const nylon: Surface = { paint: (p) => (p[1] < y0 + 0.07 * k ? c.packDark : c.pack), mat: M.Pack, weight: w };
  m.part('pack');
  const ax = (s: number) => add(add(o, UP, s * k), Zb, 0.075);
  m.wrap({ ...nylon, rings: [...fan(ax(0.05), UP, X, -1.35, -0.7, 2), ...rings(ax(0.045), ax(0.375), 7, X), ...fan(ax(0.375), UP, X, 0.3, 1.4, 4)], seg: 26, theta: rr, sdf: bag, rMax: 0.2, capStart: true, capEnd: true });
  // front pocket
  const po: V3 = [0, y0 + 0.052 * k, zb + 0.13 * k], pocket = solid(po, UP, X, Zb, ([[0, 0, 0, 0.07, 0.025, 0.05], [0.012, 0, 0.002, 0.096, 0.042, 0.05], [0.05, 0, 0.004, 0.107, 0.052, 0.05], [0.12, 0, 0.002, 0.107, 0.046, 0.05], [0.17, 0, -0.001, 0.1, 0.032, 0.05], [0.187, 0, -0.004, 0.078, 0.016, 0.04]] as const).map((q) => [q[0] * k, q[1], q[2], q[3] * k, q[4] * k, q[5]] as const), 3.2);
  const pa = (s: number) => add(po, UP, s * k), th = (q: number) => 0.02 + q * 0.46;
  const pocketWrap = m.wrap({ ...nylon, paint: c.pack, rings: [...fan(pa(0.04), UP, X, -1.3, -0.4, 2), ...rings(pa(0.035), pa(0.15), 4, X), ...fan(pa(0.15), UP, X, 0.35, 1.3, 3)], seg: 20, sdf: pocket, rMax: 0.13 }); void pocketWrap; void th;
  const both: SDF = (x, y, z) => Math.min(bag(x, y, z), pocket(x, y, z));
  /** point on a bag seen from its axis at height s, angle 0 = right side, 90 deg = away from the back */
  const on = (f: SDF, axis: V3, deg: number, tilt = 0): V3 => { const a = deg * Math.PI / 180, d: V3 = [Math.cos(a) * Math.cos(tilt), Math.sin(tilt), Math.sin(a) * Math.cos(tilt)]; let lo = 0, hi = 0.26; for (let i = 0; i < 18; i++) { const t = (lo + hi) / 2, q = add(axis, d, t); if (f(q[0], q[1], q[2]) > 0) hi = t; else lo = t; } return add(axis, d, lo); };
  const both2 = (f: SDF, list: readonly (readonly [number, number])[], axis: (s: number) => V3) => { const r = list.map(([s, d]) => on(f, axis(s), d)); return [...r, ...r.slice(0, -1).reverse().map((q): V3 => [-q[0], q[1], q[2]])]; };
  // zips: a dark tape with a bright line, pullers
  const zip = (path: V3[], f: SDF, steps: number, width = 0.013) => { m.strip({ paint: c.packDark, mat: M.Pack, weight: w, path, sdf: f, width, height: 0.0014, steps, across: 2, ao: 0.4 }); m.strip({ paint: 0x9da2a4, mat: M.Gloss, weight: w, path, sdf: f, width: 0.0034, height: 0.0026, steps, across: 2, ao: 0.4 }); };
  const zy = (s: number) => y0 + s * k, zz = zb + 0.2;
  zip(both2(bag, [[0.17, 26], [0.22, 26], [0.27, 26], [0.32, 27], [0.36, 32], [0.39, 42], [0.405, 58], [0.41, 74], [0.411, 90]], ax), bag, 26);
  zip(both2(pocket, [[0.13, 38], [0.142, 48], [0.15, 62], [0.153, 77], [0.154, 90]], pa), pocket, 10);
  for (const [x, s] of [[0.03, 0.411], [-0.05, 0.203]] as const) { const p = surf(both, [x, zy(s), zz]), n = grad(both, p); m.slab(add(add(p, n, 0.004), UP, -0.012), [0.0035, 0.013, 0.0016], 0.0015, { paint: c.packLight, mat: M.Gloss, weight: w, ao: 0 }, { x: norm([n[2], 0, -n[0]]), y: UP, z: n, seg: 1 }); }
  // light patch and a reflective loop, both plain
  m.strip({ paint: c.packLight, mat: M.Leather, weight: w, path: [[-0.022, zy(0.118), zz], [0.022, zy(0.118), zz]], sdf: pocket, width: 0.03, height: 0.0018, steps: 3, across: 4 });
  // compression strap
  m.strip({ paint: c.packDark, mat: M.Pack, weight: w, path: both2(bag, [[0.275, -12], [0.275, 6], [0.275, 22], [0.275, 34], [0.275, 48], [0.275, 68], [0.275, 90]], ax), sdf: bag, width: 0.018, height: 0.003, lift: 0.0012, steps: 18, across: 2 });
  // grab handle
  m.tube(Array.from({ length: 7 }, (_, i) => { const a = i / 6 * Math.PI; return [Math.cos(a) * 0.036, zy(0.43) + Math.sin(a) * 0.028, zb + 0.022] as V3; }), 0.0052, 5, { paint: c.packDark, mat: M.Pack, weight: w });
  // side pockets (mesh) and the bottle in the right one
  for (const s of [1, -1]) {
    const cx = s * (0.147 * k + 0.004), N = 7, sec = (r: number, y: number) => Array.from({ length: N + 1 }, (_, i) => { const a = lerp(-0.62, 0.62, i / N) * Math.PI, d = r * 0.036; return [cx + s * Math.cos(a) * d * (s > 0 ? 1.15 : 0.55) - s * 0.012, y, zb + 0.076 + Math.sin(a) * r * 0.052] as V3; });
    m.loft([sec(0.8, zy(0.028)), sec(1, zy(0.05)), sec(0.98, zy(0.138)), sec(1.03, zy(0.14)), sec(1.03, zy(0.148)), sec(0.92, zy(0.149)), sec(0.88, zy(0.12))], { paint: (p) => (p[1] > zy(0.1385) ? c.packLight : c.packDark), mat: M.Pack, weight: w }, { closed: false });
  }
  const bx = 0.147 * k + 0.018, by = zy(0.04), bz = zb + 0.076, R = 0.0325;
  const prof: [number, number][] = [[R, 0.006], [R, 0.14], [R * 0.95, 0.154], [R * 0.6, 0.174], [R * 0.6, 0.18], [R * 0.73, 0.181], [R * 0.73, 0.206], [R * 0.6, 0.2115]];
  m.loft(prof.map(([r, h]) => Array.from({ length: 11 }, (_, i) => [bx + Math.cos(i / 11 * tau) * r, by + h, bz + Math.sin(i / 11 * tau) * r] as V3)), { paint: (p) => (p[1] - by > 0.1795 ? 0x2b3135 : p[1] - by > 0.174 ? 0xb7bdc0 : c.bottle), mat: M.Gloss, weight: w }, { capEnd: true });
  // shoulder straps: padded over the chest, webbing below, both follow the shirt
  m.part('straps'); const mk = m.mark(), T = W.torso(0.03), sw = b.shoulder[0], strapW = (p: V3) => { const t = T(p), r = smoothstep(0.075, 0.12, p[2]); return r > 0 ? [...t.map((v, i) => (i % 2 ? v * (1 - r) : v)), B.Pack, r] : t; };
  const sx = sw * 0.53, path: V3[] = [[sx * 0.8, 1.385, zb + 0.02], [sx * 0.86, 1.435, 0.095], [sx * 0.95, 1.468, 0.045], [sx, 1.47, -0.01], [sx * 1.03, 1.42, -0.075], [sx * 1.08, 1.35, -0.13], [sx * 1.2, 1.27, -0.14], [sx * 1.42, 1.2, -0.115], [sw * 0.92, 1.145, -0.055], [sw * 0.98, 1.1, 0.02], [sw * 0.86, 1.06, 0.095], [sw * 0.7, y0 + 0.05, zb + 0.03]];
  const pad = (q: number) => smoothstep(0.0, 0.06, q) * (1 - smoothstep(0.64, 0.68, q));
  const under: SDF = F.shirt;
  m.strip({ paint: (p) => (p[1] < 1.2 && p[1] > 1.19 ? c.packDark : c.packDark), mat: M.Pack, weight: strapW, path, sdf: under, width: (q) => lerp(0.02, b.female ? 0.05 : 0.056, pad(q)), height: (q) => lerp(0.003, 0.0115, pad(q)), steps: 30, across: 5, free: (q) => Math.max(1 - smoothstep(0, 0.08, q), smoothstep(0.9, 1, q)) });
  m.strip({ paint: c.packLight, mat: M.Pack, weight: strapW, path, sdf: under, width: (q) => (q > 0.2 && q < 0.6 ? 0.012 : 0), height: 0.0024, lift: 0.0112, steps: 30, across: 2, ao: 0.5 });
  const bk = surf(under, [sx * 1.36, 1.215, -0.12]), bn = grad(under, bk); m.slab(add(bk, bn, 0.009), [0.017, 0.011, 0.0045], 0.003, { paint: 0x24282b, mat: M.Gloss, weight: strapW, ao: 0 }, { x: norm([bn[2] * -1, -0.4, bn[0]]), y: norm([-0.35, 1, 0]), z: bn, seg: 1 });
  m.mirror(mk, (q) => (q >= B.ClavR && q < B.ClavL ? q + (B.ClavL - B.ClavR) : q));
  void THREE; void clamp;
  return both;
}
const surf = (f: SDF, p: V3): V3 => { let q = p; for (let i = 0; i < 24; i++) { const d = f(q[0], q[1], q[2]); if (Math.abs(d) < 1e-5) break; q = add(q, grad(f, q), -clamp(d, -0.03, 0.03) * 0.9); } return q; };

export function buildCamera(m: MeshBuilder, b: Body, F: Fields, W: ReturnType<typeof weights>) {
  m.part('cam'); const w = () => [B.Cam, 1], c: V3 = [0, 1.17, CAM_Z], body: Surface = { paint: 0x23262a, mat: M.Leather, weight: w, ao: 0 }, metal: Surface = { paint: 0xb6babd, mat: M.Gloss, weight: w, ao: 0 };
  m.slab(add(c, [0, -0.006, 0]), [0.054, 0.024, 0.0165], 0.007, body); m.slab(add(c, [0, 0.0235, 0]), [0.053, 0.0075, 0.0155], 0.005, metal, { seg: 1 }); m.slab(add(c, [0, 0.036, 0.001]), [0.017, 0.0075, 0.013], 0.004, metal, { seg: 1 }); m.slab(add(c, [-0.046, -0.003, -0.018]), [0.0085, 0.02, 0.006], 0.004, body, { seg: 1 });
  const N = 16, ring = (r: number, z: number) => Array.from({ length: N }, (_, i) => [c[0] + 0.004 + Math.cos(i / N * tau) * r, c[1] - 0.003 + Math.sin(i / N * tau) * r, c[2] + z] as V3);
  m.loft([ring(0.0262, -0.014), ring(0.0262, -0.024), ring(0.0245, -0.025), ring(0.0252, -0.049), ring(0.0225, -0.0505), ring(0.018, -0.043)], { ...body, mat: M.Gloss, paint: (p) => (p[2] - c[2] > -0.0238 ? 0xb6babd : p[2] - c[2] < -0.0485 ? 0x3c4146 : 0x1b1d20) });
  disc(m, add(c, [0.004, -0.003, -0.0435]), [0, 0, -1], 0.0185, 0.002, 12, { paint: 0x1a2f4a, mat: M.Gloss, weight: w, ao: 0 });
  disc(m, add(c, [0.036, 0.033, 0]), UP, 0.0075, 0.007, 8, metal); disc(m, add(c, [-0.036, 0.033, 0]), UP, 0.0095, 0.008, 9, metal); disc(m, add(c, [-0.0225, 0.0325, -0.003]), UP, 0.0045, 0.005, 8, { ...body, paint: 0x8f1f1a });
  m.slab(add(c, [0, -0.004, 0.0172]), [0.036, 0.019, 0.001], 0.001, { ...body, paint: 0x0d1115, mat: M.Gloss }, { seg: 1 });
  // neck strap: from the lugs up over the collar, in front of the backpack straps
  const lug: V3 = [0.054, 1.19, CAM_Z], T = W.torso(0.03), under = F.shirt, g = b.female ? 0.94 : 1;
  const st = (p: V3) => { const k = smoothstep(1.32, 1.2, p[1]); return k > 0 && p[2] < 0 ? [...T(p).map((v, i) => (i % 2 ? v * (1 - k) : v)), B.Cam, k] : T(p); };
  const mk = m.mark(), path: V3[] = [lug, [0.053, 1.23, -0.146], [0.056 * g, 1.3, -0.14], [0.06 * g, 1.37, -0.115], [0.067 * g, 1.425, -0.055], [0.0705 * g, 1.462, 0.005], [0.056 * g, 1.476, 0.06], [0.03 * g, 1.474, 0.087], [0, 1.472, 0.093]];
  m.strip({ paint: 0x4a3326, mat: M.Leather, weight: st, path, sdf: under, width: (q) => lerp(0.007, 0.017, smoothstep(0.3, 0.55, q)), height: 0.0028, lift: 0.0006, steps: 18, across: 2, ao: 0.5, free: (q) => 1 - smoothstep(0.12, 0.3, q) });
  m.mirror(mk, (q) => (q >= B.ClavR && q < B.ClavL ? q + (B.ClavL - B.ClavR) : q));
}

/** phone and card are modelled in the rest pose of the right hand */
export function buildHandProps(m: MeshBuilder, b: Body) {
  m.part('props'); const back: V3 = [-ARM_BACK[0], -ARM_BACK[1], -ARM_BACK[2]];
  // phone: long side along the hand, screen facing away from the palm; its bone turns it into place
  const pc = onHand(b, 0.075, -0.026, 0), w = () => [B.Phone, 1], f = { x: ARM_THUMB, y: ARM_DIR, z: back };
  m.slab(pc, [0.0365, 0.076, 0.004], 0.009, { paint: 0x1c2024, mat: M.Gloss, weight: w, ao: 0 }, { ...f, seg: 2 }); m.slab(add(pc, back, 0.0042), [0.0342, 0.0735, 0.0004], 0.007, { paint: 0xdfe9ea, mat: M.Screen, weight: w, ao: 0 }, { ...f, seg: 1 });
  m.slab(add(add(add(pc, back, -0.0045), ARM_DIR, -0.056), ARM_THUMB, 0.018), [0.012, 0.014, 0.0012], 0.004, { paint: 0x2c3237, mat: M.Gloss, weight: w, ao: 0 }, { ...f, seg: 1 });
  const cc = onHand(b, 0.13, -0.02, 0.03), wc = () => [B.Card, 1], g = { x: ARM_THUMB, y: ARM_DIR, z: back };
  m.slab(cc, [0.027, 0.0428, 0.0005], 0.004, { paint: 0x1f9e9a, mat: M.Gloss, weight: wc, ao: 0 }, { ...g, seg: 1 }); for (const s of [1, -1]) m.slab(add(add(cc, back, 0.00062 * s), ARM_DIR, 0.014), [0.0268, 0.007, 0.0001], 0.0005, { paint: 0xf1ead9, mat: M.Gloss, weight: wc, ao: 0 }, { ...g, seg: 1 });
}
/** frame of the phone at rest: x = across (thumb side), y = towards the finger tips (top edge is -y), z = out of the screen */
export const PHONE_AXES = { x: ARM_THUMB, y: ARM_DIR, z: [-ARM_BACK[0], -ARM_BACK[1], -ARM_BACK[2]] as V3 };
void shade;
