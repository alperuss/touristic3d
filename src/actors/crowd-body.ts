/**
 * Body of a passer-by: one buffer that holds everything a person can wear. The vertex shader in crowd.ts poses it and folds
 * away the pieces an instance does not use, so any mix of people is a single draw call. Rest pose: 1.75 m, arms and legs
 * hanging straight down (limbs are easy to thicken around a vertical axis), facing -Z.
 */
import * as THREE from 'three';
import { coarse, stack } from '../world/coarse';
import { clamp, lerp } from '../core/math';

export const enum Bone { Torso, Leg, Arm, Head, Skirt }
export const enum Mat { Head, Hair, Top, Sleeve, Hand, Hips, Leg, Shoe, Skirt, Scarf, Hat, Bag, Phone, Neck }
/** pieces that can be switched per instance (bit numbers) and flags the shaders read */
export const enum Bit { Short, Long, Bun, Scarf, Sunhat, Cap, Skirt, Backpack, Bag, Carrier, Phone, Woman, Beard, Bald, Jacket, Belt, Vneck, Sash, Kufi, Loose, Cuffs, Band }
export const J = { ankle: 0.085, knee: 0.485, hip: 0.915, hipX: 0.092, waist: 1.05, shoulder: 1.43, armX: 0.182, elbow: 1.15, wrist: 0.895, neck: 1.51 } as const;

/** ring of a loft: height, half width, depth to the front and to the back, centre x and z */
type Ring = [y: number, rx: number, front: number, back: number, cz?: number];
const HEAD: Ring[] = [[1.522, 0.026, 0.05, 0.012, -0.018], [1.54, 0.046, 0.078, 0.04, -0.012], [1.57, 0.061, 0.087, 0.07], [1.605, 0.069, 0.088, 0.088], [1.65, 0.074, 0.09, 0.1], [1.695, 0.075, 0.088, 0.103], [1.728, 0.066, 0.074, 0.09], [1.75, 0.043, 0.047, 0.06]];
const TORSO: Ring[] = [[0.85, 0.189, 0.126, 0.142, 0.004], [0.95, 0.177, 0.12, 0.134, 0.004], [1.07, 0.152, 0.108, 0.106], [1.2, 0.163, 0.114, 0.109], [1.31, 0.181, 0.12, 0.119], [1.39, 0.192, 0.104, 0.112], [1.437, 0.176, 0.082, 0.098, 0.004], [1.47, 0.12, 0.068, 0.084, 0.008], [1.502, 0.066, 0.058, 0.064, 0.008]];
const NECK: Ring[] = [[1.45, 0.06, 0.054, 0.06, 0.01], [1.5, 0.053, 0.05, 0.058, 0.008], [1.55, 0.051, 0.05, 0.056, 0.006], [1.585, 0.05, 0.04, 0.056, 0.008]];
const HIPS: Ring[] = [[0.785, 0.07, 0.06, 0.07], [0.83, 0.142, 0.096, 0.114], [0.92, 0.158, 0.106, 0.12], [1.0, 0.15, 0.104, 0.11], [1.06, 0.138, 0.096, 0.094]];
const LEG: Ring[] = [[0.95, 0.06, 0.07, 0.08], [0.86, 0.073, 0.088, 0.096], [0.74, 0.077, 0.086, 0.09], [0.6, 0.065, 0.07, 0.072], [0.485, 0.057, 0.062, 0.058], [0.36, 0.052, 0.051, 0.066], [0.22, 0.045, 0.045, 0.053], [0.11, 0.042, 0.046, 0.048], [0.07, 0.042, 0.048, 0.049]];
const ARM: Ring[] = [[1.448, 0.022, 0.032, 0.036], [1.425, 0.041, 0.05, 0.054], [1.36, 0.049, 0.055, 0.057], [1.25, 0.043, 0.048, 0.047], [1.15, 0.038, 0.041, 0.041], [1.06, 0.038, 0.041, 0.039], [0.96, 0.031, 0.034, 0.032], [0.89, 0.024, 0.027, 0.026]];
const HAND: Ring[] = [[0.9, 0.021, 0.025, 0.024], [0.855, 0.019, 0.037, 0.032], [0.81, 0.017, 0.04, 0.034], [0.765, 0.014, 0.034, 0.028, -0.004], [0.715, 0.008, 0.016, 0.012, -0.008]];

/** outline of the skull at a height; hair, scarves and hats are shells around it */
export function skull(y: number): { rx: number; f: number; b: number } {
  let i = 0; while (i < HEAD.length - 2 && HEAD[i + 1][0] < y) i++;
  const a = HEAD[i], b = HEAD[i + 1], t = clamp((y - a[0]) / (b[0] - a[0]), 0, 1), k = y > 1.75 ? Math.sqrt(clamp(1 - (y - 1.75) / 0.013, 0, 1)) : 1;
  return { rx: lerp(a[1], b[1], t) * k, f: lerp(a[2], b[2], t) * k, b: lerp(a[3], b[3], t) * k };
}

class Body {
  pos: number[] = []; part: number[] = []; idx: number[] = [];
  constructor(readonly lod: 0 | 1) {}
  private tag: [number, number, number, number] = [0, 0, -1, 0];
  on(bone: Bone, mat: Mat, bit = -1, side = 0) { this.tag = [bone, mat, bit, side]; return this; }
  v(x: number, y: number, z: number) { this.pos.push(x, y, z); this.part.push(...this.tag); return this.pos.length / 3 - 1; }
  /** closed tube around y; `rows` run up or down, caps are fans */
  loft(rows: Ring[], cols: number, o: { x?: number; pow?: number; bottom?: boolean; top?: boolean; at?: (x: number, y: number, z: number) => [number, number, number]; flip?: boolean } = {}) {
    if (rows[0][0] > rows[rows.length - 1][0]) rows = [...rows].reverse();
    const start = this.pos.length / 3, e = 2 / (o.pow ?? 2), at = o.at ?? ((x, y, z) => [x, y, z]), put = (x: number, y: number, z: number) => this.v(...at(x + (o.x ?? 0), y, z));
    for (const [y, rx, f, b, cz = 0] of rows) for (let i = 0; i < cols; i++) { const a = (i / cols) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), sx = Math.sign(s) * Math.abs(s) ** e, sz = Math.sign(c) * Math.abs(c) ** e; put(sx * rx, y, cz - sz * (c > 0 ? f : b)); }
    for (let r = 0; r + 1 < rows.length; r++) for (let i = 0; i < cols; i++) { const a = start + r * cols + i, b = start + r * cols + ((i + 1) % cols); o.flip ? this.idx.push(a, b, b + cols, a, b + cols, a + cols) : this.idx.push(a, b + cols, b, a, a + cols, b + cols); }
    const cap = (r: number, up: boolean) => { const [y, , f, b, cz = 0] = rows[r], c = put(0, y + (up ? 0.011 : -0.008), cz - (f - b) / 2); for (let i = 0; i < cols; i++) { const a = start + r * cols + i, n = start + r * cols + ((i + 1) % cols); up ? this.idx.push(a, c, n) : this.idx.push(a, n, c); } };
    if (o.bottom) cap(0, false); if (o.top) cap(rows.length - 1, true); return this;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 4)); g.setIndex(this.idx); g.computeVertexNormals(); return g;
  }
}
const TOP: Ring[] = [[1.75, 0.068, 0.079, 0.093], [1.771, 0.046, 0.055, 0.066]];
const thin = (r: Ring[], keep: number[]) => keep.map((i) => r[i]);

/** lod 1 = seen from near, 0 = from across the street */
export function crowdGeometry(lod: 0 | 1): THREE.BufferGeometry {
  const g = new Body(lod), near = lod === 1, n = (a: number, b: number) => (near ? a : b);
  // ---- body
  g.on(Bone.Torso, Mat.Top).loft(near ? TORSO : thin(TORSO, [0, 2, 4, 6, 8]), n(14, 6), { pow: near ? 2.3 : 2 });
  if (near) g.on(Bone.Torso, Mat.Hips).loft(HIPS, 10, { bottom: true, pow: 2.2 });
  g.on(Bone.Head, Mat.Neck).loft(near ? NECK : thin(NECK, [0, 3]), n(8, 4));
  g.on(Bone.Head, Mat.Head).loft(near ? HEAD : thin(HEAD, [0, 3, 5, 7]), n(12, 5), { bottom: near, top: true, at: near ? (x, y, z) => [x, y, z + (Math.abs(x) < 0.001 && z < 0 ? (y > 1.6 && y < 1.61 ? -0.017 : y > 1.64 && y < 1.66 ? 0.003 : 0) : 0)] : undefined });
  for (const s of [-1, 1]) {
    g.on(Bone.Leg, Mat.Leg, -1, s).loft(near ? LEG : thin(LEG, [1, 4, 8]), n(8, 4), { x: s * J.hipX });
    g.on(Bone.Arm, Mat.Sleeve, -1, s).loft(near ? ARM : thin(ARM, [0, 2, 4, 7]), n(7, 3), { x: s * J.armX, at: (x, y, z) => [x - s * 0.036 * clamp((y - 1.37) / 0.078, 0, 1) ** 1.6, y, z] }); // the deltoid rolls into the shoulder
    if (near) { g.on(Bone.Arm, Mat.Hand, -1, s).loft(HAND, 6, { x: s * J.armX, bottom: true }); g.loft([[0.87, 0.008, 0.012, 0.012, -0.03], [0.83, 0.009, 0.011, 0.011, -0.047], [0.79, 0.004, 0.005, 0.005, -0.052]], 4, { x: s * (J.armX - 0.012) }); }
    else g.on(Bone.Arm, Mat.Hand, -1, s).loft(thin(HAND, [0, 2, 4]), 3, { x: s * J.armX });
    // shoe: a loft along the foot, laid down (y of the loft = towards the heel)
    const S: Ring[] = near ? [[-0.192, 0.018, 0.022, 0], [-0.165, 0.037, 0.036, 0], [-0.11, 0.045, 0.05, 0], [-0.045, 0.041, 0.078, 0], [0.03, 0.037, 0.09, 0], [0.062, 0.026, 0.075, 0]] : [[-0.185, 0.03, 0.03, 0], [0.055, 0.035, 0.085, 0]];
    g.on(Bone.Leg, Mat.Shoe, -1, s).loft(S, n(8, 4), { bottom: true, top: true, pow: 2.6, at: (x, y, z) => [x + s * (J.hipX + clamp(-y, 0, 1) * 0.06), Math.max(0, -z), y] });
    if (near) g.on(Bone.Head, Mat.Neck).loft([[1.598, 0.005, 0.008, 0.008, 0.008], [1.618, 0.009, 0.012, 0.014, 0.01], [1.648, 0.011, 0.012, 0.02, 0.014], [1.663, 0.006, 0.006, 0.01, 0.014]], 5, { x: s * 0.075 });
  }
  // ---- skirts and robes: (sin a, 0 waist..1 hem, -cos a), the shader gives them length, flare and folds
  g.on(Bone.Skirt, Mat.Skirt, Bit.Skirt).loft((near ? [0, 0.14, 0.32, 0.55, 0.78, 1] : [0, 0.3, 1]).map((u): Ring => [u, 1, 1, 1]), n(20, 7), { flip: true }); // u runs downwards
  // ---- hair, scarf, hats: shells around the skull
  const shell = (ys: number[], off: (y: number) => [number, number, number], hang = 0): Ring[] => ys.map((y) => { const s = skull(Math.max(y, hang)), [a, f, b] = off(y); return [y, s.rx + a, s.f + f, s.b + b]; });
  g.on(Bone.Head, Mat.Hair, Bit.Short).loft([...shell(near ? [1.57, 1.62, 1.67, 1.715] : [1.6, 1.71], (y) => (y < 1.6 ? [0.004, 0.004, 0.004] : [0.009, 0.01, 0.013])), ...TOP], n(12, 5), { top: true });
  g.on(Bone.Head, Mat.Hair, Bit.Long).loft([...(near ? [[1.4, 0.07, 0.052, 0.105], [1.46, 0.082, 0.062, 0.118]] : [[1.42, 0.075, 0.055, 0.11]]) as Ring[], ...shell(near ? [1.54, 1.61, 1.67, 1.715] : [1.6, 1.71], () => [0.015, 0.009, 0.018], 1.61), ...TOP.map(([y, a, f, b]): Ring => [y + 0.004, a + 0.004, f + 0.002, b + 0.005])], n(12, 6), { top: true });
  g.on(Bone.Head, Mat.Hair, Bit.Bun).loft(near ? [[1.66, 0.018, 0.018, 0.018], [1.678, 0.036, 0.034, 0.034], [1.705, 0.043, 0.036, 0.04], [1.732, 0.034, 0.032, 0.032], [1.748, 0.012, 0.012, 0.012]] : [[1.67, 0.03, 0.03, 0.03], [1.735, 0.03, 0.03, 0.03]], n(7, 4), { top: true, bottom: true, at: (x, y, z) => [x, y, z + 0.118] });
  g.on(Bone.Head, Mat.Scarf, Bit.Scarf).loft([...(near ? [[1.345, 0.142, 0.134, 0.136], [1.4, 0.147, 0.122, 0.13], [1.452, 0.124, 0.1, 0.112], [1.495, 0.084, 0.083, 0.09], [1.53, 0.073, 0.09, 0.093]] : [[1.38, 0.15, 0.125, 0.13], [1.5, 0.082, 0.09, 0.09]]) as Ring[], ...shell(near ? [1.58, 1.63, 1.68, 1.717] : [1.65, 1.72], () => [0.014, 0.011, 0.018], 1.57), ...TOP.map(([y, a, f, b]): Ring => [y + 0.005, a + 0.006, f + 0.004, b + 0.006])], n(14, 7), { top: true });
  const crown: Ring[] = [[1.695, 0.088, 0.103, 0.118], [1.75, 0.084, 0.097, 0.111], [1.79, 0.074, 0.084, 0.097], [1.803, 0.05, 0.058, 0.068]];
  g.on(Bone.Head, Mat.Hat, Bit.Sunhat).loft(near ? [[1.672, 0.166, 0.182, 0.19], [1.683, 0.13, 0.146, 0.156], ...crown] : [[1.675, 0.165, 0.18, 0.19], [1.697, 0.09, 0.105, 0.12], [1.8, 0.07, 0.08, 0.092]], n(14, 6), { top: true });
  g.on(Bone.Head, Mat.Hat, Bit.Cap).loft([...shell(near ? [1.688, 1.72, 1.75] : [1.69, 1.73], () => [0.013, 0.014, 0.017]), [1.783, 0.04, 0.048, 0.056]], n(12, 5), { top: true });
  if (near) { const c = 7, a0 = g.pos.length / 3; for (let r = 0; r < 2; r++) for (let i = 0; i < c; i++) { const a = (i / (c - 1) - 0.5) * 2.3; g.v(Math.sin(a) * (r ? 0.078 : 0.084), 1.693 - r * 0.014 * Math.cos(a) - 0.012 * Math.abs(Math.sin(a)), -Math.cos(a) * (r ? 0.178 : 0.098)); } for (let i = 0; i + 1 < c; i++) { const p = a0 + i; g.idx.push(p, p + c, p + c + 1, p, p + c + 1, p + 1); } }
  // ---- luggage
  const loaf = (cx: number, cy: number, cz: number, w: number, h: number, d: number): Ring[] => (near ? [0, 0.1, 0.5, 0.86, 1] : [0, 1]).map((t) => { const k = t === 0 || t === 1 ? 0.8 : 1; return [cy + (t - 0.5) * h, (w / 2) * k, (d / 2) * (near && t < 0.2 ? 1 : k), (d / 2) * k * (t > 0.8 ? 0.8 : 1.05), cz]; });
  g.on(Bone.Torso, Mat.Bag, Bit.Backpack).loft(loaf(0, 1.215, 0.185, 0.29, 0.44, 0.15), n(10, 4), { bottom: true, top: true, pow: 3.4 });
  g.on(Bone.Torso, Mat.Bag, Bit.Bag).loft(loaf(0, 0.93, 0.01, 0.075, 0.2, 0.27), n(8, 4), { x: 0.228, bottom: true, top: true, pow: 3.4 });
  g.on(Bone.Arm, Mat.Bag, Bit.Carrier, -1).loft(loaf(0, 0.55, 0, 0.09, 0.32, 0.3), n(8, 4), { x: -J.armX, bottom: true, top: true, pow: 4 });
  if (near) g.on(Bone.Arm, Mat.Phone, Bit.Phone, 1).loft([[0.735, 0.005, 0.036, 0.036], [0.88, 0.005, 0.036, 0.036]], 4, { x: J.armX - 0.026, bottom: true, top: true, pow: 8, at: (x, y, z) => [x, y, z - 0.012] });
  return g.build();
}
/** triangles an average passer-by really shows (hidden pieces are folded away) */
/** the shadow of a person: the same body from a tenth of the triangles, joints and garments kept apart */
export function crowdShadow(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('aPart'), I = g.index!, s = stack([I.array, coarse({ position: g.getAttribute('position').array, index: I.array, tag: (v) => Math.round(p.getX(v)) * 64 + Math.round(p.getZ(v)) }, 0.07)], p.count); g.setIndex(new THREE.BufferAttribute(s.index, 1)); g.userData.cuts = s.cuts; g.setDrawRange(0, s.cuts[1]); return g;
}
export const crowdTriangles = (g: THREE.BufferGeometry, mask: number) => { const p = g.getAttribute('aPart'), ix = g.index!, all = (g.userData.cuts as number[] | undefined)?.[1] ?? ix.count; let n = 0; for (let i = 0; i < all; i += 3) { const b = p.getZ(ix.getX(i)); if (b < 0 || (mask >> b) & 1) n++; } return n; };
