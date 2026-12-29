/** Everything below the chin: shirt, collar, sleeves, forearms and hands, trousers, shoes. */
import * as THREE from 'three';
import { clamp, lerp, rng, smoothstep } from '../../core/math';
import { add, cone, cross, dot, ell, mirrored, mixV, norm, smax, smin, solid, table, union, type Fold, type Key, type SDF, type V3 } from './sdf';
import { fan, grad, MeshBuilder, rings, type Surface, type Weights } from './mesh';
import { ARM_BACK, ARM_DIR, ARM_THUMB, B, FINGERS, mirrorBone, onHand, type Body, type weights } from './skeleton';

/** material ids, read by material.ts */
export const enum M { Skin, Linen, Chino, Rubber, Canvas, Hair, Eye, Pack, Gloss, Screen, Straw, Leather, Face }

export interface Look {
  skin: number; hair: number; shirt: number; shirtTrim: number; trousers: number; shoe: number; shoeTrim: number; sole: number;
  pack: number; packDark: number; packLight: number; bottle: number; hat: number; ribbon: number; iris: number; lip: number; strap: number;
}
const tau = Math.PI * 2, mixC = (a: number, b: number, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);
export const shade = (h: number, k: number) => new THREE.Color(h).multiplyScalar(k);

export interface BodyFields { torso: SDF; shirt: SDF; sleeve: SDF; trousers: SDF; arm: SDF; neck: SDF; all: SDF }

function drape(seed: number, list: (f: (a0: number, s0: number, a1: number, s1: number, h: number, w: number, jit?: number) => void, r: () => number) => void): Fold[] {
  const out: Fold[] = [], r = rng(seed); list((a0, s0, a1, s1, h, w, jit = 0.02) => { const j = () => (r() - 0.5) * jit; out.push({ a0: a0 + j() * 6, s0: s0 + j(), a1: a1 + j() * 6, s1: s1 + j(), h: h * (0.8 + r() * 0.4), w: w * (0.85 + r() * 0.3) }); }, r);
  return out;
}

export function bodyFields(b: Body, W: ReturnType<typeof weights>) {
  void W; const f = b.female, up: V3 = [0, 1, 0], X: V3 = [1, 0, 0], Fw: V3 = [0, 0, -1], F0 = Math.PI / 2, BK = -Math.PI / 2;
  // --- shirt ---------------------------------------------------------------------------
  const tk: Key[] = f
    ? [[0.835, 0, -0.01, 0.193, 0.120, 0.138], [0.88, 0, -0.01, 0.19, 0.118, 0.14], [0.95, 0, -0.006, 0.174, 0.114, 0.124], [1.03, 0, -0.002, 0.151, 0.108, 0.106], [1.09, 0, 0, 0.145, 0.106, 0.1], [1.16, 0, 0, 0.149, 0.110, 0.102], [1.25, 0, 0, 0.157, 0.114, 0.112], [1.31, 0, -0.002, 0.158, 0.106, 0.113], [1.36, 0, -0.006, 0.148, 0.088, 0.103], [1.4, 0, -0.012, 0.118, 0.068, 0.084], [1.44, 0, -0.016, 0.078, 0.054, 0.062], [1.49, 0, -0.018, 0.05, 0.04, 0.045]]
    : [[0.835, 0, -0.006, 0.187, 0.126, 0.138], [0.9, 0, -0.006, 0.186, 0.126, 0.138], [0.98, 0, -0.004, 0.178, 0.124, 0.125], [1.06, 0, -0.002, 0.169, 0.121, 0.112], [1.15, 0, 0, 0.171, 0.124, 0.112], [1.24, 0, 0, 0.181, 0.131, 0.122], [1.31, 0, -0.002, 0.184, 0.126, 0.125], [1.36, 0, -0.006, 0.172, 0.104, 0.114], [1.4, 0, -0.012, 0.135, 0.078, 0.092], [1.44, 0, -0.016, 0.088, 0.06, 0.068], [1.49, 0, -0.018, 0.055, 0.045, 0.05]];
  const shirtFolds = drape(f ? 11 : 7, (a, r) => {
    for (const s of [0, Math.PI]) { const m = s ? -1 : 1, A = (x: number) => s + m * x;
      a(A(0.35), 1.27, A(0.95), 1.13, 0.0052, 0.014); a(A(0.2), 1.22, A(0.75), 1.04, 0.0046, 0.014); a(A(-0.3), 1.26, A(-0.9), 1.1, 0.005, 0.015); // from the armpit
      a(A(-0.5), 1.05, A(0.6), 1.0, 0.0055, 0.015); a(A(-0.7), 0.99, A(0.4), 1.045, 0.005, 0.014); a(A(0.1), 0.96, A(1.05), 1.0, 0.005, 0.016); // waist
      a(A(0.55), 1.0, A(0.75), 0.84, 0.0048, 0.018); a(A(1.0), 0.95, A(1.1), 0.83, 0.0042, 0.017); a(A(-0.8), 1.0, A(-0.95), 0.83, 0.0055, 0.02); a(A(0.05), 0.95, A(0.1), 0.83, 0.005, 0.02); // hanging hem
      a(A(1.15), 1.33, A(1.35), 1.18, 0.003, 0.016); void r;
    }
    a(BK - 0.3, 1.3, BK - 0.5, 1.0, 0.004, 0.02); a(BK + 0.3, 1.32, BK + 0.45, 0.98, 0.004, 0.02); a(BK - 0.7, 1.02, BK + 0.7, 1.0, 0.005, 0.016); a(BK, 0.98, BK + 0.1, 0.83, 0.005, 0.022);
  });
  const slim = f ? 0.985 : 0.95, trunk = solid([0, 0, 0], up, X, Fw, tk.map((q) => [q[0], q[1], q[2], q[3] * slim, q[4] * slim, q[5] * slim] as const), 2.25, shirtFolds), sh = b.shoulder, rS = f ? 0.047 : 0.055;
  const parts: SDF[] = [cone([0, 1.485, 0.026], f ? 0.034 : 0.042, [sh[0] * 0.72, 1.402, 0.017], f ? 0.034 : 0.04), cone([sh[0] * 0.5, 1.385, 0.012], rS, [sh[0], sh[1], sh[2]], rS)];
  if (f) parts.push(ell([0.072, 1.262, -0.082], [0.058, 0.06, 0.05])); else parts.push(ell([0.07, 1.292, -0.075], [0.08, 0.062, 0.05]));
  parts.push(ell([0.085, 1.29, 0.075], [0.075, 0.1, 0.045])); // shoulder blades
  const torsoRaw = mirrored(union(0.05, ...parts)), torso: SDF = (x, y, z) => smin(trunk(x, y, z), torsoRaw(x, y, z), 0.045);
  // --- sleeve --------------------------------------------------------------------------
  const L = b.upperArm, r0 = f ? 0.0535 : 0.061, end = L - (f ? 0.05 : 0.036);
  const sk: Key[] = [[-0.09, 0, 0.0, r0 * 0.9, r0 * 0.9, r0], [0, 0, 0, r0 * 1.02, r0, r0 * 1.05], [0.07, 0, 0, r0 * 0.98, r0 * 0.95, r0], [0.15, 0, -0.001, r0 * 0.935, r0 * 0.9, r0 * 0.95], [end - 0.02, 0, -0.002, r0 * 0.93, r0 * 0.9, r0 * 0.93], [end + 0.05, 0, -0.002, r0 * 0.95, r0 * 0.92, r0 * 0.94]];
  const sleeveFolds = drape(f ? 5 : 3, (a) => {
    a(-1.3, end - 0.055, 0.7, end - 0.075, 0.0036, 0.011); a(-0.7, end - 0.095, 1.3, end - 0.082, 0.0038, 0.012); a(1.9, end - 0.06, 3.5, end - 0.085, 0.003, 0.012);
    a(2.6, 0.06, 4.2, 0.1, 0.0045, 0.014); a(-0.6, 0.05, -1.6, 0.12, 0.0045, 0.013); a(0.3, 0.05, 0.9, 0.17, 0.0036, 0.013); a(2.2, 0.06, 1.9, 0.2, 0.003, 0.015); a(-0.2, 0.12, 0.5, 0.21, 0.003, 0.012); a(3.4, 0.14, 4.4, 0.2, 0.0035, 0.013);
  });
  const sleeve = solid(sh, ARM_DIR, ARM_THUMB, ARM_BACK, sk, 2, sleeveFolds);
  const sleeveFull: SDF = (x, y, z) => smin(torso(x, y, z), sleeve(x, y, z), 0.05);
  // --- skin of arm and hand, one loft from the elbow to the knuckles ----------------------
  const Fo = b.foreArm, k = f ? 0.88 : 1, hs = f ? 0.93 : 1, Wr = L + Fo;
  const ak: Key[] = [[L - 0.13, 0, -0.002, 0.0465 * k, 0.045 * k, 0.046 * k], [L - 0.05, 0, -0.002, 0.0435 * k, 0.041 * k, 0.042 * k], [L - 0.005, 0, 0.001, 0.0415 * k, 0.042 * k, 0.0415 * k], [L + 0.03, 0.001, -0.001, 0.0445 * k, 0.041 * k, 0.043 * k], [L + 0.08, 0.002, 0, 0.0435 * k, 0.038 * k, 0.041 * k], [L + 0.15, 0.001, 0, 0.036 * k, 0.03 * k, 0.034 * k], [Wr - 0.045, 0, 0, 0.0285 * k, 0.0215 * k, 0.0225 * k], [Wr - 0.008, 0, 0, 0.0272 * k, 0.0195 * k, 0.0195 * k],
    [Wr + 0.018, 0.003, 0, 0.0315 * hs, 0.0185 * hs, 0.0205 * hs], [Wr + 0.045, 0.004, 0.001, 0.0385 * hs, 0.0165 * hs, 0.019 * hs], [Wr + 0.075, 0.002, 0.001, 0.0415 * hs, 0.0145 * hs, 0.016 * hs], [Wr + 0.095, 0, 0, 0.0405 * hs, 0.012 * hs, 0.0125 * hs], [Wr + 0.108, 0, 0, 0.036 * hs, 0.0075, 0.0085]];
  const armSkin = solid(sh, ARM_DIR, ARM_THUMB, ARM_BACK, ak, 2.2);
  const H = (x: number, y: number, t: number) => onHand(b, x * hs, y * hs, t * hs), thenar = cone(H(0.026, -0.008, 0.024), 0.0145 * hs, H(0.05, -0.0155, 0.045), 0.0115 * hs), roots = union(0.003, ...FINGERS.map((q) => cone(H(q.x - 0.012, 0.0005, q.t), q.r * 1.04 * hs, H(q.x, 0.0005, q.t * 1.01), q.r * 1.06 * hs))), palm: SDF = (x, y, z) => smin(smin(armSkin(x, y, z), thenar(x, y, z), 0.016), roots(x, y, z), 0.007), palmNoRoots: SDF = (x, y, z) => smin(armSkin(x, y, z), thenar(x, y, z), 0.016);
  // --- trousers --------------------------------------------------------------------------
  const pk: Key[] = f
    ? [[0.76, 0, 0, 0.12, 0.05, 0.06], [0.82, 0, -0.004, 0.162, 0.09, 0.112], [0.88, 0, -0.006, 0.177, 0.106, 0.13], [0.95, 0, -0.004, 0.163, 0.102, 0.114], [1.03, 0, 0, 0.136, 0.094, 0.092]]
    : [[0.76, 0, 0, 0.115, 0.05, 0.06], [0.82, 0, -0.004, 0.158, 0.094, 0.11], [0.88, 0, -0.004, 0.17, 0.112, 0.124], [0.95, 0, -0.004, 0.164, 0.11, 0.114], [1.03, 0, 0, 0.152, 0.106, 0.098]];
  const hx = b.hip[0], kx = b.knee[0], crop = f ? 0.135 : 0.05;
  const lk: Key[] = f
    ? [[0.04, 0.09, -0.018, 0.057, 0.058, 0.055], [0.135, 0.09, -0.016, 0.055, 0.055, 0.054], [0.25, 0.09, -0.014, 0.057, 0.055, 0.06], [0.36, 0.09, -0.009, 0.0605, 0.057, 0.066], [0.46, kx, 0.001, 0.061, 0.063, 0.061], [0.52, kx, 0.003, 0.064, 0.066, 0.063], [0.63, 0.088, 0.003, 0.074, 0.075, 0.075], [0.74, 0.086, 0.002, 0.086, 0.086, 0.087], [0.82, hx - 0.002, 0, 0.092, 0.092, 0.097], [0.92, hx - 0.004, 0, 0.088, 0.09, 0.1]]
    : [[0.04, 0.092, -0.013, 0.064, 0.068, 0.061], [0.09, 0.092, -0.013, 0.062, 0.066, 0.06], [0.2, 0.092, -0.013, 0.0625, 0.062, 0.063], [0.34, 0.094, -0.009, 0.066, 0.062, 0.071], [0.45, kx, 0, 0.0645, 0.066, 0.065], [0.52, kx, 0.003, 0.067, 0.069, 0.066], [0.63, 0.092, 0.004, 0.076, 0.077, 0.076], [0.74, 0.088, 0.003, 0.086, 0.088, 0.087], [0.82, hx, 0, 0.091, 0.094, 0.096], [0.92, hx - 0.004, 0, 0.088, 0.092, 0.1]];
  const legFolds = drape(f ? 21 : 17, (a) => {
    a(BK - 1.2, 0.505, BK + 1.1, 0.515, 0.0046, 0.011); a(BK - 1.0, 0.475, BK + 1.25, 0.468, 0.005, 0.011); a(BK - 0.9, 0.44, BK + 0.8, 0.425, 0.0038, 0.012); a(BK - 0.8, 0.545, BK + 0.9, 0.56, 0.0034, 0.013); // back of the knee
    a(F0 - 1.1, 0.53, F0 - 0.1, 0.55, 0.0026, 0.012); a(F0 + 1.2, 0.545, F0 + 0.3, 0.53, 0.0026, 0.012); a(F0 - 1.2, 0.44, F0 + 0.3, 0.42, 0.003, 0.012); a(0.3, 0.4, 1.4, 0.33, 0.003, 0.014); a(2.9, 0.36, 1.9, 0.28, 0.003, 0.014);
    a(F0 - 0.9, 0.83, F0 + 0.5, 0.78, 0.0045, 0.013); a(F0 - 0.6, 0.795, F0 + 1.1, 0.755, 0.004, 0.012); a(F0 - 0.4, 0.745, F0 + 1.2, 0.72, 0.003, 0.012); a(BK - 0.9, 0.79, BK + 1.0, 0.775, 0.005, 0.014); a(BK - 0.7, 0.745, BK + 0.8, 0.73, 0.0035, 0.014); // crotch and seat
    a(0.2, 0.74, 0.35, 0.58, 0.0028, 0.016); a(BK + 0.6, 0.7, BK + 0.3, 0.6, 0.003, 0.016);
    if (!f) { a(F0 - 1.4, 0.15, F0 + 1.1, 0.135, 0.005, 0.011); a(F0 - 0.9, 0.115, F0 + 1.5, 0.108, 0.0055, 0.011); a(BK - 1.0, 0.125, BK + 1.1, 0.15, 0.004, 0.011); a(0.1, 0.2, 1.6, 0.17, 0.0036, 0.012); a(3.2, 0.19, 2.2, 0.225, 0.003, 0.013); a(BK - 0.5, 0.2, BK + 0.9, 0.23, 0.0032, 0.013); }
    else { a(F0 - 1.2, 0.22, F0 + 0.8, 0.205, 0.003, 0.012); a(BK - 0.9, 0.25, BK + 0.9, 0.235, 0.003, 0.012); }
  });
  const pelvis = solid([0, 0, 0], up, X, Fw, pk, 2.2), legR = solid([0, 0, 0], up, X, Fw, lk, 2.05, legFolds), glute = ell([0.078, 0.872, 0.068], [0.085, 0.085, 0.07]);
  const trousers: SDF = (x, y, z) => { const a = Math.abs(x); let d = smin(legR(a, y, z), legR(-a, y, z), 0.022); d = smin(d, pelvis(x, y, z), 0.05); return smin(d, glute(a, y, z), 0.045); };
  const neckR = f ? 0.0475 : 0.0565, neck = solid([0, 0, 0], up, X, Fw, [[1.38, 0, -0.024, neckR * 1.25, neckR * 1.2, neckR * 1.1], [1.43, 0, -0.022, neckR * 1.1, neckR * 1.08, neckR * 1.08], [1.47, 0, -0.018, neckR, neckR, neckR * 1.02], [1.52, 0, -0.012, neckR * 0.98, neckR, neckR], [1.58, 0, -0.008, neckR * 0.98, neckR, neckR]], 2);
  // the hanging shirt always clears the trousers; inside the open front the "shirt" surface is the chest and melts into the neck
  const over: SDF = (x, y, z) => { const d = torso(x, y, z); return y < 0.99 ? smin(d, trousers(x, y, z) - 0.0065, 0.012) : d; };
  const capSleeve: SDF = (x, y, z) => { const a = x - sh[0], c = y - sh[1], h = a * ARM_BACK[0] + c * ARM_BACK[1]; return Math.max(sleeve(x, y, z), a * ARM_DIR[0] + c * ARM_DIR[1] - 0.05) + 0.07 * smoothstep(0.012, -0.03, h); };
  const cloth: SDF = (x, y, z) => { let d = over(x, y, z); if (y > 1.28) d = smin(d, capSleeve(Math.abs(x), y, z), 0.05); if (y > 1.33 && z < 0) { const m = smoothstep(0.06, 0.035, Math.abs(x)) * smoothstep(0, -0.02, z) * smoothstep(1.475, 1.445, y); if (m > 0) d += (smin(d, neck(x, y, z), 0.04) - d) * m; } return d; };
  const mSleeve = mirrored(sleeveFull), mArm = mirrored(palm), all: SDF = (x, y, z) => Math.min(cloth(x, y, z), mSleeve(x, y, z), trousers(x, y, z), mArm(x, y, z));
  return { torso, trunk, shirt: cloth, sleeve: sleeveFull, sleeveSolid: sleeve, trousers, legR, pelvis, arm: palm, palmNoRoots, armSkin, neck, all, sleeveEnd: end, crop, H, hs };
}
export type Fields = ReturnType<typeof bodyFields>;

export function buildShirt(m: MeshBuilder, b: Body, F: Fields, W: ReturnType<typeof weights>, c: Look) {
  const X: V3 = [1, 0, 0], up: V3 = [0, 1, 0], linen: Surface = { paint: c.shirt, mat: M.Linen, weight: W.torso(0.1) }, f = b.female, hem = 0.845, y1 = 1.33;
  m.part('body');
  const down = rings([0, y1, 0], [0, hem, 0], 17, X).map((r) => ({ ...r, n: [0, -1, 0] as V3 }));
  // the hem dips at front and back and rises over the hips
  m.wrap({ ...linen, rings: [...fan([0, y1, 0.012], [0, -1, 0], X, -1.32, -0.07, 9, (k) => Math.pow(k, 0.8)), ...down], seg: 32, sdf: F.shirt, rMax: 0.26, lip: 0.0035, lipDepth: 0.035, offset: undefined });
  const T1 = W.torso(), T0 = W.torso(0.03, 0), inTorso = (p: V3): Weights => { const k = smoothstep(0.003, 0.022, -F.torso(p[0], p[1], p[2])); if (k <= 0) return T1(p); return [...T1(p).map((v, i) => (i % 2 ? v * (1 - k) : v)), ...T0(p).map((v, i) => (i % 2 ? v * k : v))]; };
  // what hides inside the chest stays there when the arm goes up
  const linenArm: Surface = { ...linen, weight: inTorso }, sEnd = F.sleeveEnd, at = (s: number) => add(b.shoulder, ARM_DIR, s);
  const mk = m.mark(); m.part('armsR');
  m.wrap({ ...linenArm, rings: rings(at(-0.03), at(sEnd - 0.02), 11, ARM_THUMB), seg: 16, sdf: F.sleeve, rMax: 0.082 }); m.cull('armsR', F.torso, 0.006);
  // rolled cuff: two turns of cloth
  const r0 = F.sleeveSolid, prof: [number, number][] = [[-0.052, -0.004], [-0.048, 0.0036], [-0.028, 0.005], [-0.0255, 0.0068], [-0.005, 0.0078], [0.001, 0.004], [-0.0, -0.004], [-0.022, -0.006]];
  m.loft(prof.map(([s, o]) => Array.from({ length: 16 }, (_, j) => { const a = -j / 16 * tau, d = add([ARM_THUMB[0] * Math.cos(a), ARM_THUMB[1] * Math.cos(a), ARM_THUMB[2] * Math.cos(a)], ARM_BACK, Math.sin(a)), ax = at(sEnd + s), wob = Math.sin(a * 3 + s * 60) * 0.0009; let lo = 0, hi = 0.09; for (let i = 0; i < 16; i++) { const t = (lo + hi) / 2, q = add(ax, d, t); if (r0(q[0], q[1], q[2]) > 0) hi = t; else lo = t; } return add(ax, d, lo + o + wob); })), { ...linenArm, paint: (p) => mixC(c.shirt, c.shirtTrim, clamp((dot(add(p, b.shoulder, -1), ARM_DIR) - sEnd + 0.0268) * 4000, 0, 1) * 0.55) });
  m.mirror(mk, mirrorBone, (p) => (p === 'armsR' ? 'armsL' : p));

  m.part('body');
  // placket, buttons, breast pocket
  const vy = f ? 1.325 : 1.335, front = (x: number, y: number): V3 => [x, y, -0.13], trim: Surface = { ...linen, paint: c.shirtTrim };
  m.strip({ ...linen, paint: mixC(c.shirt, c.shirtTrim, 0.25).getHex(), path: [front(0, vy + 0.004), front(0, 1.2), front(0, 1.05), front(0, 0.92), front(0, hem + 0.003)], sdf: F.shirt, width: 0.034, height: 0.0022, steps: 12, across: 3 });
  for (let i = 0; i < 6; i++) { const p0 = onSurface(F.shirt, front(0, vy - 0.028 - i * 0.082)), n = grad(F.shirt, p0); disc(m, add(p0, n, 0.0022), n, 0.0056, 0.0022, 6, { paint: 0xd9cdb8, mat: M.Gloss, weight: linen.weight }); }
  if (!f) { m.strip({ ...linen, path: [front(-0.082, 1.292), front(-0.082, 1.24), front(-0.082, 1.172)], sdf: F.shirt, width: 0.098, height: (k) => 0.0024 * smoothstep(1, 0.96, k) + 0.0002, steps: 6, across: 7 }); m.strip({ ...trim, paint: mixC(c.shirt, c.shirtTrim, 0.5).getHex(), path: [front(-0.082, 1.293), front(-0.082, 1.278)], sdf: F.shirt, width: 0.1, height: 0.0034, steps: 2, across: 7 }); }
  collar(m, b, F, linen, c);
}
export const onSurface = (f: SDF, p: V3): V3 => { let q = p; for (let i = 0; i < 24; i++) { const d = f(q[0], q[1], q[2]); if (Math.abs(d) < 1e-5) break; q = add(q, grad(f, q), -clamp(d, -0.03, 0.03) * 0.9); } return q; };

export function disc(m: MeshBuilder, c: V3, n: V3, r: number, h: number, seg: number, s: Surface) {
  const u = norm(cross(n, Math.abs(n[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0])), v = cross(n, u), loop = (R: number, z: number) => Array.from({ length: seg }, (_, i) => add(add(add(c, n, z), u, Math.cos(i / seg * tau) * R), v, Math.sin(i / seg * tau) * R));
  m.loft(r < 0.007 ? [loop(r, 0), loop(r * 0.85, h)] : [loop(r, -h * 0.5), loop(r, h * 0.55), loop(r * 0.8, h)], s, { capEnd: true });
}

function collar(m: MeshBuilder, b: Body, F: Fields, s: Surface, c: Look) {
  const f = b.female, N = 22, secs: V3[][] = [], open = f ? 0.44 : 0.36, cz = 0.019, R = (f ? 0.0475 : 0.0565) + 0.0075, lift = 0.0052;
  const clear = (p: V3, off: number): V3 => { let q = p; for (let i = 0; i < 10; i++) { const d = F.shirt(q[0], q[1], q[2]) - off; if (d >= -1e-5) break; q = add(q, grad(F.shirt, q), -d); } return q; };
  const tip = onSurface(F.shirt, f ? [0.06, 1.366, -0.12] : [0.066, 1.372, -0.12]);
  for (let i = 0; i <= N; i++) {
    const k = i / N * 2 - 1, ak = Math.abs(k), sg = Math.sign(k) || 1, a = k * (Math.PI - open), dx = Math.sin(a), dz = Math.cos(a), fr = (1 - dz) / 2; // a = 0 at the nape
    const at = (r: number, y: number): V3 => [dx * r, y, cz + dz * r], yT = 1.487 - 0.058 * Math.pow(fr, 1.25), base = at(R - 0.002, yT - 0.03), top0 = at(R + 0.0005, yT - 0.003), crest = at(R + 0.003, yT), top1 = at(R + 0.0062, yT - 0.0025);
    let edge = at(R + 0.013 + 0.012 * fr, yT - 0.036); edge = mixV(edge, [tip[0] * sg, tip[1], tip[2]], smoothstep(0.52, 1, ak)); edge = clear(edge, lift);
    const bow = add(mixV(top1, edge, 0.45), norm([dx, 0.35, dz]), 0.006), bez = (t: number) => clear(mixV(mixV(top1, bow, t), mixV(bow, edge, t), t), lift), n = grad(F.shirt, edge);
    secs.push([base, top0, crest, top1, bez(0.35), bez(0.7), edge, add(edge, n, -0.0032), add(bez(0.6), n, -0.0034)]);
  }
  const sheet = (ids: number[], dir: 1 | -1, paint: THREE.Color) => { const rows = secs.map((sec) => ids.map((j) => m.vertex(sec[j], norm([sec[j][0] * dir, 0.02 * dir, (sec[j][2] - cz) * dir]), { ...s, paint: () => paint }))); m.smoothNormals(rows, false); m.stitch(rows, false); };
  const tint = (k: number) => mixC(c.shirt, c.shirtTrim, k); sheet([2, 3, 4, 5, 6], 1, tint(0.14)); sheet([0, 1, 2], -1, tint(0.3).multiplyScalar(0.9)); sheet([6, 7], 1, shade(c.shirt, 0.86)); sheet([7, 8], -1, shade(c.shirt, 0.6));
  for (const [sec, sg] of [[secs[0], -1], [secs[N], 1]] as const) { const id = sec.map((p) => m.vertex(p, norm([-0.7 * sg, 0, -0.7]), { ...s, paint: () => shade(c.shirt, 0.9) })); m.quad(id[1], id[2], id[3], id[0]); m.quad(id[3], id[4], id[8], id[0]); m.quad(id[4], id[5], id[8], id[4]); m.quad(id[5], id[6], id[7], id[8]); }
}

export function buildArms(m: MeshBuilder, b: Body, F: Fields, W: ReturnType<typeof weights>, c: Look) {
  const at = (s: number) => add(b.shoulder, ARM_DIR, s), Wr = b.upperArm + b.foreArm, mk = m.mark(), s0 = F.sleeveEnd - 0.03, H = F.H, hs = F.hs;
  m.part('armsR');
  const skin: Surface = { paint: c.skin, mat: M.Skin, weight: W.arm };
  m.wrap({ ...skin, rings: rings(at(s0), at(Wr + 0.1 * hs), 17, ARM_THUMB, (k) => k), seg: 14, sdf: F.arm, rMax: 0.07, capEnd: true });
  const rot = (v: V3, up: V3, a: number): V3 => norm(add([v[0] * Math.cos(a), v[1] * Math.cos(a), v[2] * Math.cos(a)], up, Math.sin(a)));
  FINGERS.forEach((fi, n) => {
    const root = H(fi.x - 0.012, 0.0005, fi.t), len = fi.len * hs, r = fi.r * hs, spread = (fi.t - 0.002) * 1.6, d0 = norm(add(ARM_DIR, ARM_THUMB, spread)), palmDir: V3 = [-ARM_BACK[0], -ARM_BACK[1], -ARM_BACK[2]];
    const d1 = rot(d0, palmDir, 0.14), d2 = rot(d0, palmDir, 0.36), d3 = rot(d0, palmDir, 0.55), j1 = add(root, d0, 0.012 * hs), j2 = add(j1, d1, len * 0.46), j3 = add(j2, d2, len * 0.29), tip = add(j3, d3, len * 0.25 - r * 0.7);
    const field: SDF = union(0.004, cone(root, r * 1.04, j1, r * 1.06), cone(j1, r * 1.04, j2, r * 0.98), cone(j2, r, j3, r * 0.9), cone(j3, r * 0.92, tip, r * 0.8)), sdf: SDF = (x, y, z) => smin(field(x, y, z), F.palmNoRoots(x, y, z), 0.007);
    const b1 = n === 0 ? B.IndexR : B.FingR, b2 = n === 0 ? B.Index2R : B.Fing2R, wf = (p: V3): Weights => { const t = dot(add(p, j1, -1), d1), k = smoothstep(-0.008, 0.006, t), q = smoothstep(len * 0.46 - 0.006, len * 0.46 + 0.006, t); return [B.HandR, 1 - k, b1, k * (1 - q), b2, k * q]; };
    const pts: [V3, V3][] = [[root, d0], [j1, d0], [add(j1, d1, len * 0.22), d1], [add(j1, d1, len * 0.4), d1], [add(j2, d2, len * 0.03), d2], [j3, d3], [add(j3, d3, len * 0.12), d3], [tip, d3]];
    m.wrap({ paint: (p, nn) => { const nail = dot(nn, ARM_BACK) > 0.75 && dot(add(p, j3, -1), d3) > len * 0.09, knuckle = Math.abs(dot(add(p, j2, -1), d2)) < 0.004 && dot(nn, ARM_BACK) > 0.3; return nail ? mixC(c.skin, 0xf6d9cb, 0.55) : knuckle ? mixC(c.skin, 0xa8593f, 0.18) : mixC(c.skin, 0xd07a5e, 0.06); }, mat: M.Skin, weight: wf, ao: 0.8, rings: [...pts.map(([o, d]) => ({ o, n: d, u: ARM_THUMB })), ...fan(tip, d3, ARM_THUMB, 0.75, Math.PI / 2, 2)], seg: 8, sdf, rMax: 0.02 });
  });
  { // thumb
    const p0 = H(0.026, -0.008, 0.024), p1 = H(0.052, -0.016, 0.047), p2 = H(0.078, -0.02, 0.061), p3 = H(0.098, -0.0225, 0.066), u = norm(add(ARM_BACK, ARM_THUMB, -0.4)), field = union(0.006, cone(p0, 0.0145 * hs, p1, 0.0112 * hs), cone(p1, 0.011 * hs, p2, 0.0098 * hs), cone(p2, 0.0098 * hs, p3, 0.0078 * hs)), sdf: SDF = (x, y, z) => smin(field(x, y, z), F.armSkin(x, y, z), 0.016);
    const d1 = norm(add(p1, p0, -1)), d2 = norm(add(p2, p1, -1)), d3 = norm(add(p3, p2, -1)), wf = (p: V3): Weights => { const k = smoothstep(-0.004, 0.02, dot(add(p, p0, -1), d1)), q = smoothstep(0.012, 0.026, dot(add(p, p1, -1), d2)); return [B.HandR, 1 - k, B.ThumbR, k * (1 - q), B.Thumb2R, k * q]; };
    m.wrap({ paint: (p, nn) => (dot(nn, u) > 0.7 && dot(add(p, p2, -1), d3) > 0.006 ? mixC(c.skin, 0xf6d9cb, 0.55) : mixC(c.skin, 0xd07a5e, 0.05)), mat: M.Skin, weight: wf, ao: 0.8, rings: [...[0, 0.35, 0.7, 1].map((k) => ({ o: add(p0, add(p1, p0, -1), k), n: d1, u })), ...[0.35, 0.7, 1].map((k) => ({ o: add(p1, add(p2, p1, -1), k), n: d2, u })), ...[0.4, 0.75, 1].map((k) => ({ o: add(p2, add(p3, p2, -1), k), n: d3, u })), ...fan(p3, d3, u, 0.75, Math.PI / 2, 2)], seg: 8, sdf, rMax: 0.022 });
  }
  m.mirror(mk, mirrorBone, (p) => (p === 'armsR' ? 'armsL' : p));
  // wrist watch on the left arm
  m.part('armsL'); const wr = F.armSkin, left: SDF = (x, y, z) => wr(-x, y, z), WL = (p: V3): Weights => W.arm([-p[0], p[1], p[2]]).map((v, i) => (i % 2 ? v : mirrorBone(v)));
  const ax = at(Wr - 0.03), loop = Array.from({ length: 12 }, (_, i): V3 => { const a = i / 12 * tau, q = add(add(ax, ARM_THUMB, Math.cos(a) * 0.028), ARM_BACK, Math.sin(a) * 0.022); return [-q[0], q[1], q[2]]; });
  const band: Surface = { paint: b.female ? 0xb98a4a : 0x3a2c24, mat: M.Leather, weight: WL };
  m.strip({ ...band, path: loop, sdf: left, width: b.female ? 0.008 : 0.017, height: 0.0028, steps: 18, across: 3, closed: true });
  if (!b.female) { const n: V3 = [-ARM_BACK[0], ARM_BACK[1], 0], p = onSurface(left, [-(ax[0] + ARM_BACK[0] * 0.022), ax[1] + ARM_BACK[1] * 0.022, ax[2]]); disc(m, add(p, n, 0.0035), n, 0.0175, 0.0055, 16, { paint: 0xb9bec2, mat: M.Gloss, weight: WL }); disc(m, add(p, n, 0.0072), n, 0.0145, 0.0022, 14, { paint: 0x15212c, mat: M.Gloss, weight: WL }); }
}

export function buildTrousers(m: MeshBuilder, b: Body, F: Fields, W: ReturnType<typeof weights>, c: Look) {
  const X: V3 = [1, 0, 0], up: V3 = [0, 1, 0], cloth: Surface = { paint: c.trousers, mat: M.Chino, weight: W.torso(0.03) };
  m.part('legs');
  m.wrap({ ...cloth, rings: rings([0, 0.9, 0], [0, 0.815, 0], 6, X), seg: 32, sdf: F.trousers, rMax: 0.25 });
  const mk = m.mark(), half: SDF = (x, y, z) => Math.max(F.trousers(x, y, z), -x - 0.0004), bot = F.crop, ys: V3[] = [];
  const n = 20; for (let i = 0; i < n; i++) { const y = 0.835 + (bot - 0.835) * i / (n - 1); ys.push(F.legR.axis(y)); }
  const wLeg = (p: V3): Weights => (p[1] < 0.7 ? W.leg(p) : W.torso(0.03)(p));
  m.wrap({ ...cloth, weight: wLeg, rings: ys.map((o) => ({ o, n: [0, -1, 0] as V3, u: X })), seg: 17, sdf: half, rMax: 0.13, lip: 0.003, lipDepth: 0.03 });
  if (b.female) { // turned-up hem
    const prof: [number, number][] = [[0.0, -0.004], [-0.001, 0.002], [0.002, 0.004], [0.026, 0.0046], [0.029, 0.003], [0.03, -0.003]];
    m.loft(prof.map(([dy, o]) => Array.from({ length: 18 }, (_, j) => { const a = -j / 18 * tau, ax = F.legR.axis(bot + dy), d: V3 = [Math.cos(a), 0, Math.sin(a)]; let lo = 0, hi = 0.12; for (let i = 0; i < 16; i++) { const t = (lo + hi) / 2, q = add(ax, d, t); if (F.legR(q[0], q[1], q[2]) > 0) hi = t; else lo = t; } return add(ax, d, lo + o); })), { ...cloth, paint: mixC(c.trousers, 0xffffff, 0.12).getHex(), weight: W.leg });
    const shin = solid([0, 0, 0], up, X, [0, 0, -1], [[0.05, 0.09, -0.022, 0.035, 0.036, 0.034], [0.1, 0.09, -0.02, 0.033, 0.036, 0.034], [0.16, 0.09, -0.018, 0.034, 0.036, 0.038], [0.2, 0.09, -0.016, 0.038, 0.038, 0.044]]);
    m.wrap({ paint: c.skin, mat: M.Skin, weight: W.leg, rings: rings(shin.axis(0.175), shin.axis(0.06), 5, X), seg: 14, sdf: shin, rMax: 0.07 });
  }
  shoe(m, b, W, c);
  m.mirror(mk, mirrorBone);
}

/** foot frame of the right shoe, shared with the shader: origin at the heel, `n` forwards, `u` to the inner side */
export const SHOE = { o: [0.086, 0, 0.079] as V3, n: [Math.sin(0.09), 0, -Math.cos(0.09)] as V3, u: [-Math.cos(0.09), 0, -Math.sin(0.09)] as V3 };
function shoe(m: MeshBuilder, b: Body, W: ReturnType<typeof weights>, c: Look) {
  const { o, n, u } = SHOE, up: V3 = [0, 1, 0], wide = b.female ? 0.93 : 1, L = b.female ? 0.268 : 0.283, k = L / 0.283, weight = W.foot;
  // half width and centre line of the footprint, both ends rounded
  const T = table([[0, 0.033, 0], [0.03, 0.0345, 0], [0.07, 0.0355, 0], [0.11, 0.0385, 0.001], [0.15, 0.0445, 0.003], [0.19, 0.0495, 0.0045], [0.225, 0.0485, 0.0065], [0.255, 0.044, 0.009], [0.283, 0.039, 0.011]]);
  const half = (s: number) => { const e = s < 0.034 ? 1 - s / 0.034 : s > 0.226 ? (s - 0.226) / 0.057 : 0; return T(s, 0) * wide * Math.sqrt(Math.max(0, 1 - e * e)); };
  const S: [number, number][] = [[0.0035, 0.030], [0.012, 0.047], [0.03, 0.06], [0.055, 0.0655], [0.085, 0.066], [0.112, 0.056], [0.145, 0.042], [0.18, 0.0335], [0.215, 0.028], [0.245, 0.0245], [0.268, 0.019], [0.2805, 0.010]];
  const upper = solid(add(o, up, 0.028), n, u, up, S.map(([s, h]) => [s * k, T(s, 1), 0, Math.max(0.006, half(s) - 0.0034), h, 0.012] as const), 2.35), uf: SDF = (x, y, z) => smax(upper(x, y, z), 0.02 - y, 0.004), ax = (s: number) => add(add(o, up, 0.034), n, s * k);
  const spring = (s: number) => 0.0105 * Math.pow(clamp((s - 0.19) / 0.093, 0, 1), 2) + 0.003 * Math.pow(clamp((0.03 - s) / 0.03, 0, 1), 2);
  const lifted: SDF = (x, y, z) => uf(x, y - spring(((x - o[0]) * n[0] + (z - o[2]) * n[2]) / k), z);
  m.wrap({ paint: c.shoe, mat: M.Canvas, weight, rings: [...fan(ax(0.03), n, u, -1.4, -0.3, 3), ...rings(ax(0.032), ax(0.236), 10, u), ...fan(ax(0.238), n, u, 0.35, 1.4, 3)], seg: 14, sdf: lifted, rMax: 0.09, capStart: true, capEnd: true });
  const Q = 13, outline = (inset: number, y: number) => { const pts: V3[] = []; for (const side of [1, -1]) for (let i = 0; i < Q; i++) { const q = (side > 0 ? i : Q - i) / Q, s = 0.283 * (0.5 - 0.5 * Math.cos(q * Math.PI)), s1 = lerp(inset, 0.283 - inset, s / 0.283); pts.push(add(add(add(o, n, s1 * k), u, T(s, 1) + side * Math.max(0, half(s) + 0.0012 - inset)), up, y + spring(s))); } return pts; };
  const rubber: Surface = { paint: (p, nn) => (nn[1] < -0.7 ? shade(c.shoeTrim, 0.8) : new THREE.Color(c.sole)), mat: M.Rubber, weight };
  m.loft([outline(0.005, 0), outline(0, 0.003), outline(0, 0.0125), outline(0.0014, 0.0142), outline(0, 0.016), outline(-0.0004, 0.0285), outline(0.0035, 0.032), outline(0.0095, 0.031)], rubber, { capStart: true });
  for (let i = 0; i < 4; i++) { const w = 0.0195 + i * 0.0012, mid = add(ax(0.106 + i * 0.0165), up, 0.05), p = (q: number, dz = 0): V3 => add(add(mid, u, q * w), n, dz); m.strip({ paint: 0xf2ede2, mat: M.Linen, weight, path: [p(-1), p(-0.45, 0.003), p(0.45, -0.003), p(1)], sdf: lifted, width: 0.0062, height: 0.0032, steps: 4, across: 2 }); }
}
