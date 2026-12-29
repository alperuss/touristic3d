/** Neck, face, ears, eyes, hair and sun hat. The relief is geometry; crisp paint (lips, brows, iris) is drawn by material.ts from the rest position. */
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/math';
import { add, cone, ell, mirrored, norm, smax, smin, solid, union, type SDF, type V3 } from './sdf';
import { fan, MeshBuilder, rings, type Ring, type Surface } from './mesh';
import { B, type Body, type weights } from './skeleton';
import { M, onSurface, shade, type Fields, type Look } from './body';

const tau = Math.PI * 2, X: V3 = [1, 0, 0], UP: V3 = [0, 1, 0];
const ss = smoothstep;

export function headField(b: Body): SDF {
  const f = b.female, E = b.eye;
  const skull = union(0.03, ell([0, 1.637, 0.008], [f ? 0.0725 : 0.0745, 0.0815, 0.095]), ell([0, 1.6, 0.03], [0.064, 0.06, 0.072]));
  const face = mirrored(union(0.024, ell([0, 1.573, -0.03], [f ? 0.056 : 0.06, 0.077, f ? 0.0585 : 0.0605]),
    cone([f ? 0.0375 : 0.0445, f ? 1.55 : 1.547, 0.0], f ? 0.0165 : 0.017, [f ? 0.0085 : 0.012, f ? 1.5085 : 1.5055, -0.071], f ? 0.0125 : 0.016), // jaw
    ell([0.043, 1.585, -0.055], [0.0215, 0.02, 0.022]), // cheek bone
    ell([0.027, 1.562, -0.066], [0.02, 0.022, 0.02])));
  const chin = ell([0, f ? 1.507 : 1.5055, -0.0765], [f ? 0.0155 : 0.0205, 0.0145, 0.0135]);
  const brow = mirrored(cone([0.008, 1.6275, -0.0835], f ? 0.0075 : 0.0095, [0.043, 1.63, -0.066], f ? 0.0075 : 0.009));
  const nose = mirrored(union(0.0065, cone([0, 1.614, -0.0865], 0.0062, [0, 1.578, -0.1035], f ? 0.0066 : 0.0082), ell([0, 1.5735, f ? -0.1045 : -0.1065], [f ? 0.0076 : 0.0092, 0.0075, 0.009]), ell([0.0105, 1.5685, -0.0965], [f ? 0.0058 : 0.007, 0.0064, 0.0085])));
  const muzzle = ell([0, 1.5405, -0.0715], [0.0275, 0.023, 0.0215]);
  const lipU = mirrored(cone([0.0035, 1.5455, -0.0915], 0.0042, [0.0195, 1.542, -0.0815], 0.0025)), lipL = mirrored(cone([0, 1.5345, -0.0905], f ? 0.0058 : 0.0052, [0.0165, 1.5385, -0.0825], 0.0026)), mouth = mirrored(cone([0, 1.5402, -0.0985], 0.0016, [0.0225, 1.5428, -0.0855], 0.0018));
  const philtrum = cone([0, 1.562, -0.0975], 0.0018, [0, 1.551, -0.0965], 0.002);
  const socket = mirrored(ell([E[0] + 0.0005, E[1], E[2] - 0.0175], [0.0205, 0.0115, 0.0135])), temple = mirrored(ell([0.088, 1.632, -0.04], [0.018, 0.03, 0.03]));
  return (x, y, z) => {
    let d = smin(skull(x, y, z), face(x, y, z), 0.032); d = smin(d, chin(x, y, z), 0.02); if (z > -0.035) return d;
    d = smin(d, brow(x, y, z), 0.02); d = smax(d, -temple(x, y, z), 0.03); d = smax(d, -socket(x, y, z), 0.013); d = smin(d, muzzle(x, y, z), 0.02); d = smin(d, nose(x, y, z), 0.0115);
    d = smin(d, lipU(x, y, z), 0.005); d = smin(d, lipL(x, y, z), 0.005); d = smax(d, -mouth(x, y, z), 0.0035); return smax(d, -philtrum(x, y, z), 0.004);
  };
}

export function buildHead(m: MeshBuilder, b: Body, F: Fields, W: ReturnType<typeof weights>, c: Look) {
  const f = b.female, HF = headField(b), skin: Surface = { paint: c.skin, mat: M.Skin, weight: W.head }, C: V3 = [0, 1.602, -0.012];
  m.part('head');
  const neckHead: SDF = (x, y, z) => smin(F.neck(x, y, z), HF(x, y, z), 0.02);
  m.wrap({ ...skin, rings: rings([0, 1.4, 0.024], [0, 1.55, 0.01], 9, X), seg: 22, sdf: neckHead, rMax: 0.0655, ao: 1.15 });
  // columns crowd towards the face (front = 90 deg), rows towards eyes, nose and mouth
  const S = 42, front = 0.64, half = 0.155, theta = (k: number) => { const q = ((k + 0.5) % 1) - 0.5, a = Math.abs(q) * 2, r = a < front ? (a / front) * half * 2 : lerp(half * 2, 1, (a - front) / (1 - front)); return 0.25 + Math.sign(q) * r * 0.5; };
  // elevation chosen so that rows are evenly spaced in y on the front of the face
  const rowsY: number[] = []; const push = (a: number, z: number, n: number) => { for (let i = 0; i < n; i++) rowsY.push(Math.atan2(lerp(a, z, i / n) - C[1], 0.084)); };
  rowsY.push(-1.2, -1.04); push(1.497, 1.529, 5); push(1.529, 1.552, 7); push(1.552, 1.582, 7); push(1.582, 1.632, 9); push(1.632, 1.668, 3); for (const e of [0.78, 1.0, 1.3]) rowsY.push(e);
  const rs: Ring[] = rowsY.map((elev) => ({ o: C, n: UP, u: X, elev }));
  m.wrap({ ...skin, mat: M.Face, rings: rs, seg: S, sdf: neckHead, rMax: 0.128, theta, weight: W.head, ao: 0.9, paint: (p, n) => {
    const k = new THREE.Color(c.skin), warm = new THREE.Color(0xc65a48), ch = Math.exp(-(((Math.abs(p[0]) - 0.041) / 0.017) ** 2) - ((p[1] - 1.572) / 0.014) ** 2) * (p[2] < -0.03 ? 1 : 0), ns = Math.exp(-((p[0] / 0.013) ** 2) - ((p[1] - 1.573) / 0.011) ** 2) * (p[2] < -0.09 ? 1 : 0); void n; return k.lerp(warm, ch * (f ? 0.2 : 0.15) + ns * 0.14);
  } });
  ears(m, b, HF, skin, c);
  eyes(m, b, skin, c);
  // eyebrows as thin raised strokes
  const mk = m.mark(), brow: V3[] = f ? [[0.0125, 1.6225, -0.1], [0.024, 1.6275, -0.1], [0.036, 1.6285, -0.09], [0.0475, 1.6225, -0.075]] : [[0.0115, 1.6235, -0.1], [0.022, 1.6275, -0.1], [0.035, 1.6295, -0.09], [0.0485, 1.6245, -0.075]];
  m.strip({ paint: shade(c.hair, 0.9).getHex(), mat: M.Hair, weight: () => [B.Head, 1], path: brow, sdf: HF, width: (k) => (f ? 0.0048 : 0.0075) * Math.pow(Math.sin(Math.PI * clamp(k * 0.86 + 0.13, 0, 1)), 0.6), height: f ? 0.0008 : 0.0013, steps: 8, across: 3, ao: 0.4 });
  m.mirror(mk, (q) => q);
  const hair = f ? hairBob(m, b, HF, C, c) : hairShort(m, b, HF, C, c);
  if (f) hat(m, c);
  // scalp under the hair is never seen
  m.cull('head', (x, y, z) => (y > 1.6 ? hair(x, y, z) : 1), 0.008);
  return { head: HF, neckHead };
}

function ears(m: MeshBuilder, b: Body, HF: SDF, skin: Surface, c: Look) {
  if (b.female) return; // covered by the bob
  const mk = m.mark(), o: V3 = [0.0735, 1.594, 0.012], tilt = 0.16, U = (a: number, c2: number): V3 => { const y = a * Math.cos(tilt) + c2 * -Math.sin(tilt) * -1, z = a * Math.sin(tilt) * 1 + c2 * Math.cos(tilt); return [0, y, z]; };
  // helix outline in (up, back); rows go from the attachment over the rim into the bowl
  const N = 13, out = (i: number): [number, number] => { const a = i / N * tau, y = Math.sin(a), z = Math.cos(a), ry = 0.031 - (y < 0 ? 0.001 : 0), rz = (z > 0 ? 0.0175 : 0.0125) * (y < 0 ? 1 - 0.38 * -y : 1); return [y * ry, z * rz + 0.002]; };
  const prof: [number, number][] = [[0.8, -0.012], [0.94, 0.002], [1.0, 0.0105], [0.95, 0.0142], [0.82, 0.0138], [0.7, 0.0112], [0.5, 0.0105], [0.3, 0.0062]];
  const rows = prof.map(([k, h]) => Array.from({ length: N }, (_, i) => { const [y, z] = out(i), back = clamp(z / 0.0175, -1, 1), flare = h > 0 ? 0.55 + 0.6 * (back * 0.5 + 0.5) : 1, q = add(o, U(y * k, z * k + (k < 0.5 ? -0.003 : 0))); return m.vertex(add(q, [1, 0, 0.12], h * flare), norm([0.5, y * 20, z * 30]), { ...skin, ao: 0.6, paint: () => new THREE.Color(c.skin).lerp(new THREE.Color(0xb4503c), k < 0.7 ? 0.32 : 0.12), weight: () => [B.Head, 1] }); }));
  m.smoothNormals(rows, true);
  // grid order is known: make all normals look away from the ear's inside
  for (let r = 0; r < rows.length; r++) for (let i = 0; i < N; i++) { const id = rows[r][i], [y, z] = out(i), want: V3 = r < 3 ? [0.1, y * 30, z * 50] : [1, 0, 0]; const n = [m.nor[id * 3], m.nor[id * 3 + 1], m.nor[id * 3 + 2]]; if (n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) for (let k = 0; k < 3; k++) m.nor[id * 3 + k] *= -1; }
  m.stitch(rows, true); const ctr = m.vertex(add(o, [0.0045, -0.001, -0.004]), [1, 0, 0], { ...skin, paint: () => shade(c.skin, 0.4), weight: () => [B.Head, 1] }); const last = rows[rows.length - 1]; for (let i = 0; i < N; i++) m.tri(last[i], last[(i + 1) % N], ctr);
  m.strip({ ...skin, ao: 0.6, weight: () => [B.Head, 1], path: [add(o, U(0.008, -0.012)), add(o, U(-0.002, -0.0115)), add(o, U(-0.013, -0.009))], sdf: HF, width: 0.008, height: 0.0045, steps: 4, across: 3 });
  m.mirror(mk, (q) => q);
}

function eyes(m: MeshBuilder, b: Body, skin: Surface, c: Look) {
  const E = b.eye, R = 0.0128, sph = (o: V3, r: number, az: number, el: number): V3 => [o[0] + Math.sin(az) * Math.cos(el) * r, o[1] + Math.sin(el) * r, o[2] - Math.cos(az) * Math.cos(el) * r];
  for (const s of [1, -1]) {
    const o: V3 = [E[0] * s, E[1], E[2]], ball: Surface = { paint: 0xf4efe8, mat: M.Eye, weight: () => [s > 0 ? B.EyeR : B.EyeL, 1], ao: 0 };
    const rows: number[][] = []; for (let i = 0; i <= 5; i++) { const el = lerp(-0.7, 0.75, i / 5), row: number[] = []; for (let j = 0; j <= 7; j++) { const az = lerp(-1.15, 1.15, j / 7), p = sph(o, R, az, el); row.push(m.vertex(p, norm(add(p, o, -1)), ball)); } rows.push(row); } m.stitch(rows, false);
    // lids: shells just outside the ball; the opening is an almond, its outer corner slightly higher
    const lid = (up: boolean) => {
      const L: number[][] = [], n = 10, W: Surface = { ...skin, weight: () => [up ? B.Lids : B.Head, 1], ao: 0.5 };
      const edge = (az: number) => { const q = clamp(az * s / 1.0, -1, 1), k = Math.max(0, 1 - Math.pow(Math.abs(q), 2.1)), cant = 0.05 * q; return up ? cant + (b.female ? 0.43 : 0.37) * k - 0.05 : cant - (b.female ? 0.3 : 0.28) * k - 0.03; };
      const prof: [number, number, number][] = up ? [[0, R - 0.0002, 2], [0, R + 0.0011, 2], [0.09, R + 0.0017, 0], [0.32, R + 0.0016, 1], [0.6, R + 0.0002, 0], [1.05, R - 0.0025, 0]] : [[0, R - 0.0002, 1], [0, R + 0.0008, 0], [-0.12, R + 0.0014, 0], [-0.45, R + 0.0004, 0], [-0.85, R - 0.0025, 0]];
      for (const [de, r, dark] of prof) { const row: number[] = []; for (let j = 0; j <= n; j++) { const az = lerp(-1.28, 1.28, j / n), el = edge(az) + de, p = sph(o, r - (Math.abs(az) > 1.1 ? 0.0012 : 0), az, el); row.push(m.vertex(p, norm(add(p, o, -1)), { ...W, paint: () => (dark === 2 ? shade(c.hair, 0.55) : dark === 1 ? shade(c.skin, up ? 0.72 : 0.8) : new THREE.Color(c.skin).lerp(new THREE.Color(0xa85a48), 0.12)) })); } L.push(row); }
      m.stitch(L, false);
    };
    lid(true); lid(false);
  }
}

const noise = (a: number) => Math.sin(a) * 0.5 + Math.sin(a * 2.17 + 1.3) * 0.3 + Math.sin(a * 4.31 + 0.4) * 0.2;

/** short, textured cut: faded sides, swept volume on top */
function hairShort(m: MeshBuilder, b: Body, HF: SDF, C: V3, c: Look): SDF {
  void b; const thick = (p: V3, d: V3) => {
    const az = Math.atan2(d[0], -d[2]), a = Math.abs(az), y = p[1]; // az = 0 front
    // hairline height around the head: forehead, temple, sideburn, over the ear, nape
    const line = a < 0.62 ? lerp(1.6845, 1.680, a / 0.62) - 0.003 * Math.cos(a * 6) * (a < 0.5 ? 1 : 0) : a < 1.02 ? lerp(1.680, 1.657, (a - 0.62) / 0.4) : a < 1.3 ? lerp(1.657, 1.642, (a - 1.02) / 0.28) : a < 1.5 ? lerp(1.642, 1.586, ss(1.3, 1.42, a)) : a < 2.05 ? lerp(1.586, 1.6275, ss(1.5, 1.6, a)) : a < 2.35 ? lerp(1.6275, 1.572, ss(2.08, 2.3, a)) : lerp(1.572, 1.547, ss(2.35, 2.7, a));
    const m0 = ss(-0.0045, 0.0075, y - line); if (m0 <= 0) return -0.006;
    const top = ss(1.655, 1.7, y), side = lerp(0.0055, 0.0125, ss(1.6, 1.665, y)), frontUp = Math.exp(-((a / 0.75) ** 2)) * ss(1.678, 1.7, y);
    const clump = noise(p[0] * 210 + p[2] * 60 + 0.7) * 0.5 + noise((p[0] - p[2] * 0.7) * 330) * 0.3 + noise(az * 17 + y * 90) * 0.35;
    return -0.006 + m0 * (0.006 + lerp(side, 0.0175, top) + frontUp * 0.0095 * (1 + 0.35 * Math.sin(az * 2.2 + 0.8)) + clump * lerp(0.0008, 0.0034, top));
  };
  const s: Surface = { mat: M.Hair, weight: () => [B.Head, 1], ao: 0.6, paint: (p) => { const k = noise(p[0] * 260 + p[2] * 90) * 0.5 + 0.5; return shade(c.hair, 0.82 + 0.42 * k * ss(1.63, 1.72, p[1]) + 0.1 * k); } };
  const el: number[] = []; for (let i = 0; i < 17; i++) el.push(lerp(-0.6, 1.36, i / 16)); el.push(Math.PI / 2);
  m.wrap({ ...s, rings: el.map((e) => ({ o: C, n: UP, u: X, elev: e })), seg: 40, sdf: HF, rMax: 0.15, offset: (p, d) => thick(p, d) });
  return (x, y, z) => { const d = norm([x - C[0], y - C[1], z - C[2]]), t = thick([x, y, z], d); return t < 0.003 ? 1 : HF(x, y, z) - t; };
}

/** chin-length bob with a side parting, tucked under the hat */
function hairBob(m: MeshBuilder, b: Body, HF: SDF, C: V3, c: Look): SDF {
  void b; const bob = solid([0, 0, 0], UP, X, [0, 0, -1], [[1.47, 0, -0.022, 0.066, 0.05, 0.062], [1.485, 0, -0.022, 0.079, 0.068, 0.076], [1.51, 0, -0.022, 0.0855, 0.078, 0.084], [1.56, 0, -0.022, 0.0885, 0.082, 0.091], [1.61, 0, -0.02, 0.0885, 0.084, 0.092], [1.655, 0, -0.016, 0.0855, 0.082, 0.09], [1.69, 0, -0.012, 0.071, 0.071, 0.076], [1.715, 0, -0.01, 0.047, 0.048, 0.052], [1.7315, 0, -0.01, 0.012, 0.012, 0.014]], 2.05);
  // where the face is free: half angle of the opening by height
  const open = (y: number, right: boolean) => lerp(0.92, right ? 0.5 : 0.78, ss(1.62, 1.683, y)) + 0.16 * Math.sin((y - 1.5) * 24) * ss(1.64, 1.6, y) - ss(1.682, 1.7, y) * 1.4 - 0.1 * ss(1.53, 1.49, y);
  const wave = (az: number, y: number) => noise(az * 13 + Math.sin(y * 34) * 1.1) * 0.0032 + noise(az * 27 + 2) * 0.0015;
  const s: Surface = { mat: M.Hair, weight: () => [B.Head, 1], ao: 0.7, paint: (p) => { const az = Math.atan2(p[0], -p[2]), k = noise(az * 31 + p[1] * 9) * 0.5 + 0.5; return shade(c.hair, 0.72 + 0.55 * k + 0.35 * ss(1.56, 1.49, p[1])); } };
  const off = (p: V3, d: V3) => { const az = Math.atan2(d[0], -d[2]), a = Math.abs(az), o = open(p[1], az > 0), k = ss(o - 0.07, o + 0.1, a); return wave(az, p[1]) - (1 - k) * 0.03; };
  const R: Ring[] = []; for (let i = 0; i < 12; i++) R.push({ o: [0, lerp(1.4795, 1.665, i / 11), -0.0 + 0.012], n: UP, u: X }); for (const e of [0.25, 0.55]) R.push({ o: [0, 1.665, 0.012], n: UP, u: X, elev: e });
  const rows = m.wrap({ ...s, rings: R, seg: 44, sdf: bob, rMax: 0.13, offset: off });
  // inside of the bob, seen from below
  const low = rows[0], inner = [0.004, 0.03].map((up, q) => low.map((i) => { const p: V3 = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], k = q ? 0.78 : 0.88; return m.vertex([p[0] * k, p[1] + up, 0.014 + (p[2] - 0.014) * k], q ? norm([-p[0], -0.02, -p[2]]) : [0, -1, 0], { ...s, paint: () => shade(c.hair, 0.45) }); }));
  m.stitch([low.map((i) => m.vertex([m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]], [0, -1, 0], { ...s, paint: () => shade(c.hair, 0.6) })), ...inner], true);
  void HF; void C;
  return (x, y, z) => { const a = Math.atan2(x, -z); return Math.abs(a) > open(y, a > 0) + 0.1 ? bob(x, y, z) : 1; };
}

/** straw sun hat: soft brim with a wave, tall-ish crown, ribbon */
export const HAT = { c: [0, 1.676, 0.016] as V3, tilt: -0.13 };
function hat(m: MeshBuilder, c: Look) {
  const N = 32, ct = Math.cos(HAT.tilt), st = Math.sin(HAT.tilt), W = () => [B.Head, 1];
  const pt = (a: number, r: number, y: number): V3 => { const x = Math.sin(a) * r * 0.94, z = -Math.cos(a) * r * 1.06, yy = y; return [HAT.c[0] + x, HAT.c[1] + yy * ct - z * st, HAT.c[2] + yy * st + z * ct]; };
  const brim = (a: number, r: number) => { const k = clamp((r - 0.096) / 0.082, 0, 1); return -0.012 * k * k - 0.004 * k + k * k * (0.009 * Math.sin(a * 2 + 0.6) + 0.004 * Math.sin(a * 3 + 2)); };
  const straw: Surface = { paint: c.hat, mat: M.Straw, weight: W, ao: 0.7 };
  const crown: [number, number][] = [[0.0945, 0.018], [0.0925, 0.03], [0.0905, 0.048], [0.0855, 0.062], [0.074, 0.0708], [0.05, 0.0745]];
  m.loft(crown.map(([r, y]) => Array.from({ length: N }, (_, i) => pt(i / N * tau, r, y))), straw, { capEnd: true });
  const rad = [0.0935, 0.112, 0.134, 0.157, 0.178];
  const loop = (r: number, dy: number) => Array.from({ length: N }, (_, i) => { const a = i / N * tau; return pt(a, r, brim(a, r) + dy); });
  const surf = (list: V3[][], up: number, paint: THREE.Color | number) => { const rows = list.map((l) => l.map((p) => m.vertex(p, [0, up, 0], { ...straw, paint: () => paint }))); m.smoothNormals(rows, true); for (const r of rows) for (const i of r) if (m.nor[i * 3 + 1] * up < 0) for (let k = 0; k < 3; k++) m.nor[i * 3 + k] *= -1; m.stitch(rows, true); return rows; };
  surf(rad.map((r) => loop(r, 0.0016)), 1, c.hat); surf(rad.slice().map((r) => loop(r - 0.001, -0.0016)), -1, shade(c.hat, 0.78)); surf([loop(0.0925, -0.0016), loop(0.09, 0.03)], -1, shade(c.hat, 0.4));
  m.loft([loop(0.177, -0.0018), loop(0.1797, -0.0008), loop(0.1797, 0.001), loop(0.177, 0.0018)], { ...straw, paint: shade(c.hat, 0.86).getHex() });
  const rib: Surface = { paint: c.ribbon, mat: M.Linen, weight: W, ao: 0.4 };
  m.loft([[0.0945, 0.001], [0.0962, 0.003], [0.095, 0.022], [0.0925, 0.0232]].map(([r, y]) => Array.from({ length: N }, (_, i) => pt(i / N * tau, r + 0.0006 * Math.sin(i * 1.7), y))), rib);
}
void onSurface; void fan;
