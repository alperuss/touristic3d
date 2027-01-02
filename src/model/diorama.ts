/**
 * The little scene of the start page: a street corner in our model look that plays the whole idea of the app in half a minute.
 * The traveller walks to the stop, the blue tram comes, he gets on, it rides round the bend, he gets off and goes up to a domed monument.
 * It has its own scene, light and camera (Engine.stage shows it instead of the city) and uses the materials of the city, so their shaders are ready
 * when a city opens. Nothing here jumps when the loop begins again: he steps out of a door at the start and into a door at the end.
 */
import * as THREE from 'three';
import { Plates, Ribbons, WAY, type Plate } from '../app/overlay';
import type { Sheet } from '../app/sheet';
import { Env, G } from '../core/env';
import { clamp, lerp, smoothstep } from '../core/math';
import { C, Kit, Part, Pool, blend, solid, type P3 } from './kit';

/** when each of the five steps begins, in seconds; the last value is the length of the loop */
const STEPS = [0, 7.6, 11.2, 14.2, 22.4, 36.5];
/** the moment shown to visitors who want no motion */
const STILL = 13.1;
const DOOR_A = 11.6, DOOR_B = 22.6, GONE = 13.7, BACK = 23.5; // the doors open at both stops; he is out of sight between GONE and BACK

// --- the street: along +x, round a bend, away along -z. Right of the way (+) is where the stops are ---
const X0 = -170, BX = 10, R = 16, L1 = BX - X0, L2 = (R * Math.PI) / 2, RX = BX + R, END = L1 + L2 + 260;
export interface Words { stop: string; goal: string; line: string }
interface Way { x: number; z: number; dx: number; dz: number }
function way(s: number, side = 0): Way {
  let x: number, z: number, dx: number, dz: number;
  if (s < L1) { x = X0 + s; z = 0; dx = 1; dz = 0; } else if (s < L1 + L2) { const a = (s - L1) / R; x = BX + Math.sin(a) * R; z = -R + Math.cos(a) * R; dx = Math.cos(a); dz = -Math.sin(a); } else { x = RX; z = -R - (s - L1 - L2); dx = 0; dz = -1; }
  return { x: x - dz * side, z: z + dx * side, dx, dz };
}
const A = L1 - 16, B = L1 + L2 + 36; // the tram stands with its middle door here
/** where he walks, from door to door */
const P0: P3[] = [[-13, 0, -12.6], [-13, 0, -9], [-13, 0, 3.4], [-11.5, 0, 4.4], [-6.6, 0, 4.3]], P1: P3[] = [[RX + 3.4, 0, -52], [RX + 6.5, 0, -53.6], [RX + 12, 0, -54.6], [RX + 18, 0, -55], [RX + 29.6, 0, -55]], LAST = 26.8 /* metres of P1 */, LOOK = 0.565 /* where he stops and looks up */;

// --- geometry -------------------------------------------------------------------------------
/** strip of ground along the street between two distances from the track */
function band(k: Kit, s0: number, s1: number, a: number, b: number, y: number, col: number, step = 0) {
  const cut = [s0]; for (let s = Math.ceil((L1 - 1e-6) / 2.1) * 2.1; s < L1 + L2; s += 2.1) if (s > s0 && s < s1) cut.push(s); for (const s of [L1, L1 + L2]) if (s > s0 && s < s1) cut.push(s); cut.push(s1); cut.sort((p, q) => p - q);
  for (let i = 0; i + 1 < cut.length; i++) { const p = way(cut[i], a), q = way(cut[i], b), r = way(cut[i + 1], b), t = way(cut[i + 1], a); if (cut[i + 1] - cut[i] < 0.01) continue; k.face([[p.x, y, p.z], [q.x, y, q.z], [r.x, y, r.z], [t.x, y, t.z]], col, { lines: [i === 0, true, i + 2 === cut.length, true] });
    if (step) { k.face([[t.x, y, t.z], [t.x, y - step, t.z], [p.x, y - step, p.z], [p.x, y, p.z]], C.kerb, { edge: false }); k.face([[q.x, y, q.z], [q.x, y - step, q.z], [r.x, y - step, r.z], [r.x, y, r.z]], C.kerb, { edge: false }); } }
}
interface House { w: number; d: number; n: number /* floors */; col: number; roof: 'tile' | 'flat' | 'slate'; shop?: number; sides?: string }
/** front at z = 0 facing -z, body behind it */
function house(k: Kit, x: number, z: number, ry: number, o: House) {
  const F = 3.1, H = 0.9 + o.n * F, { w, d } = o, cols = Math.max(2, Math.round(w / 2.7)), trim = blend(o.col, 0xffffff, 0.55);
  k.at(x, 0, z, ry, () => {
    k.box(w, H, d, 0, 0, d / 2, o.col, { skip: 'tb' }).box(w + 0.1, 0.5, d + 0.1, 0, 0, d / 2, blend(o.col, C.shade, 0.45), { skip: 'b', edge: false });
    for (let f = 0; f < o.n; f++) { const y = f * F + 2.2; if (!f && o.shop) { k.pane(w - 3.4, 1.9, 0.9, 1.75, 0, 0, -1).pane(1.1, 2.3, -w / 2 + 1.2, 1.5, 0, 0, -1, C.dark, { part: Part.Plain }).at(0.9, 2.95, 0, 0, () => k.face([[w / 2 - 1.5, 0, -0.02], [-w / 2 + 1.5, 0, -0.02], [-w / 2 + 1.5, -0.55, -1.25], [w / 2 - 1.5, -0.55, -1.25]], o.shop!)); continue; }
      for (let i = 0; i < cols; i++) { const u = -w / 2 + (w / cols) * (i + 0.5); if (!f && i === 0) k.pane(1.15, 2.3, u, 1.5, 0, 0, -1, C.timber, { part: Part.Plain }); else k.pane(1.15, 1.65, u, y, 0, 0, -1).box(1.4, 0.1, 0.2, u, y - 0.95, -0.08, trim, { edge: false, skip: 'ab' }); }
      if (f) for (const q of o.sides ?? 'lr') for (let i = 0; i < 2; i++) k.pane(1.05, 1.6, q === 'l' ? -w / 2 : w / 2, y, d * (0.28 + i * 0.44), q === 'l' ? -1 : 1, 0); }
    if (o.roof === 'flat') { k.box(w + 0.4, 0.45, d + 0.4, 0, H, d / 2, trim, { skip: 'b' }).box(w - 0.4, 0.1, d - 0.4, 0, H + 0.42, d / 2, C.clay2, { skip: 'b', edge: false }).box(2.2, 1.3, 2.4, w * 0.18, H + 0.4, d * 0.55, C.clay2, { skip: 'b' }); return; }
    const c = o.roof === 'tile' ? C.tile : C.slate, h = d * 0.3, X = w / 2 + 0.35, m = d / 2; k.box(w + 0.3, 0.25, d + 0.3, 0, H, m, trim, { skip: 'b' });
    k.face([[X, H + 0.25, -0.35], [-X, H + 0.25, -0.35], [-X, H + 0.25 + h, m], [X, H + 0.25 + h, m]], c).face([[-X, H + 0.25, d + 0.35], [X, H + 0.25, d + 0.35], [X, H + 0.25 + h, m], [-X, H + 0.25 + h, m]], c); k.both((q) => { const t: P3[] = [[q * X, H + 0.25, -0.35], [q * X, H + 0.25 + h, m], [q * X, H + 0.25, d + 0.35]]; k.face(q > 0 ? t : t.reverse(), o.col); }); k.box(0.8, 1.5, 0.8, w * 0.24, H + h * 0.55, m + 1, trim, { skip: 'b' });
  });
}
/** a domed building of no particular town or faith; front faces -z, middle of the front steps at the origin */
function monument(k: Kit) {
  const S = 0xeae4d6, S2 = 0xdcd4c3, D = 0xa9bccb; k.box(30, 0.45, 30, 0, 0, 15, C.stone, { skip: 'b' }).box(27.6, 0.45, 27.6, 0, 0.45, 15, C.stone, { skip: 'b' }).box(21, 9.4, 20, 0, 0.9, 17, S, { skip: 'b' }).box(21.8, 0.6, 20.8, 0, 10.3, 17, S2, { skip: 'b' });
  k.box(13, 0.5, 5, 0, 0.9, 4.8, C.stone, { skip: 'b' }); for (let i = 0; i < 6; i++) k.cyl(0.5, 0.42, 6.4, -5.5 + i * 2.2, 1.4, 3.2, C.white, { seg: 10, caps: false }).box(1.2, 0.3, 1.2, -5.5 + i * 2.2, 7.6, 3.2, S2, { edge: false }); k.box(13.4, 0.9, 5.4, 0, 7.9, 4.6, S, { skip: '' });
  k.face([[6.9, 8.8, 1.8], [-6.9, 8.8, 1.8], [0, 11.6, 1.8]], S2).face([[-6.9, 8.8, 1.8], [-6.9, 8.8, 9], [0, 11.6, 9], [0, 11.6, 1.8]], D).face([[6.9, 8.8, 9], [6.9, 8.8, 1.8], [0, 11.6, 1.8], [0, 11.6, 9]], D);
  k.pane(2.6, 4.4, 0, 3.6, 7, 0, -1, C.dark, { part: Part.Plain }); k.both((q) => { for (const u of [4.1, 7.9]) k.pane(1.5, 3.6, q * u, 4.6, 7, 0, -1); for (let i = 0; i < 5; i++) k.pane(1.5, 3.6, q * 10.5, 4.6, 10.4 + i * 3.4, q, 0); });
  k.cyl(8.3, 8.3, 0.7, 0, 10.9, 17, S2, { seg: 32 }).cyl(7.7, 7.7, 3.8, 0, 11.6, 17, S, { seg: 32, caps: false }).cyl(8.2, 8.2, 0.5, 0, 15.4, 17, S2, { seg: 32 }); for (let i = 0; i < 16; i++) { const a = ((i + 0.5) / 16) * Math.PI * 2; k.pane(1.1, 2.3, Math.cos(a) * 7.68, 13.6, 17 + Math.sin(a) * 7.68, Math.cos(a), Math.sin(a), C.glass, { lift: 0.04 }); }
  k.lathe(Array.from({ length: 10 }, (_, i) => { const a = (i / 9) * (Math.PI / 2) * 0.93; return [Math.cos(a) * 7.7, 15.9 + Math.sin(a) * 8.1] as const; }), 0, 0, 17, D, { seg: 32 }).cyl(1.3, 1.2, 1.9, 0, 23.8, 17, S, { seg: 12 }).lathe([[1.5, 25.7], [1.25, 26.6], [0.5, 27.3], [0, 27.5]], 0, 0, 17, D, { seg: 12 }).cyl(0.07, 0.03, 1.5, 0, 27.4, 17, C.amber, { seg: 6, edge: false }).ball(0.28, 0, 28.1, 17, C.amber);
  for (const [x, z] of [[-8.6, 8.9], [8.6, 8.9], [-8.6, 25.1], [8.6, 25.1]]) k.cyl(1.5, 1.5, 2.2, x, 10.9, z, S, { seg: 14 }).lathe([[1.75, 13.1], [1.6, 13.9], [1.05, 14.7], [0, 15.2]], x, 0, z, D, { seg: 14 }).ball(0.2, x, 15.4, z, C.amber, { seg: 6 });
}
/** hills far behind the houses: facets, woods below, rock and snow above. High edges stay out of the way of the sun */
function hills(k: Kit) {
  const n = (x: number, z: number) => { const f = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453; return f - Math.floor(f); }, N = 26, M = 11, S = 32, top = (i: number, j: number) => { const x = (i - N / 2) * S, r = j / (M - 1), ridge = Math.sin(r * Math.PI * 0.62); return (24 + 74 * Math.exp(-(((x - 170) / 150) ** 2)) + 92 * Math.exp(-(((x + 170) / 150) ** 2)) + n(i, j) * 30) * ridge * (0.72 + 0.28 * n(i + 9, j)) - 1; };
  const at = (i: number, j: number): P3 => [(i - N / 2) * S + (n(i, j + 3) - 0.5) * 16 + 10, j ? top(i, j) : -1, -118 - j * S * 0.8 - (n(i + 5, j) - 0.5) * 14];
  for (let i = 0; i < N; i++) for (let j = 0; j + 1 < M; j++) { const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1); for (const t of (i + j) & 1 ? [[a, b, c], [a, c, d]] : [[a, b, d], [b, c, d]]) { const y = (t[0][1] + t[1][1] + t[2][1]) / 3 + (n(i * 3, j * 7) - 0.5) * 12; k.face(t as P3[], y > 78 ? C.snow : y > 54 ? blend(C.rock, C.clay2, n(i, j)) : y > 22 ? blend(C.wood, C.leaf, n(j, i) * 0.4) : blend(C.park, C.wood, n(i, j)), { edge: false }); } }
}
function person(k: Kit, x: number, z: number, ry: number, coat: number, legs: number, hair: number) { k.at(x, 0.14, z, ry, () => k.box(0.34, 0.84, 0.2, 0, 0, 0, legs, { taper: [1.1, 1.1] }).box(0.48, 0.62, 0.26, 0, 0.82, 0, coat, { taper: [0.86, 0.9] }).both((q) => k.box(0.11, 0.6, 0.14, q * 0.3, 0.8, 0, blend(coat, 0, 0.08))).ball(0.145, 0, 1.6, 0, C.skin).ball(0.16, 0, 1.65, 0.015, hair, { squash: 0.8 })); }

/** nose or middle of the tram, 8 m long, front towards -z; white parts take the livery */
function car(nose: boolean): Kit {
  const k = new Kit(), W = 2.44, L = 7.9, T = { part: Part.Tint } as const; k.box(W, 1.05, nose ? L - 0.7 : L, 0, 0.34, nose ? 0.35 : 0, 0xffffff, { ...T, skip: 'b' }).box(W, 1.28, nose ? L - 0.7 : L, 0, 1.39, nose ? 0.35 : 0, C.glass, { part: Part.Glass, grad: 0, skip: 'tb', edge: false }).box(W, 0.34, nose ? L - 0.7 : L, 0, 2.67, nose ? 0.35 : 0, 0xffffff, { ...T, skip: 'b' }).box(W - 0.5, 0.26, L - 2.2, 0, 3.01, 0.3, C.clay, { skip: 'b' }).box(W - 0.3, 0.3, L - 0.9, 0, 0.06, 0, C.black, { edge: false });
  k.both((q) => { for (const z of nose ? [-1.1, 1.0, 3.9] : [-3.9, -1.15, 1.15, 3.9]) k.box(0.05, 1.3, 0.24, (q * W) / 2, 1.38, z, 0xffffff, { ...T, edge: false, skip: 'tb' }); k.box(0.02, 0.1, L - 0.9, (q * W) / 2 + 0.01, 0.98, nose ? 0.4 : 0, 0xdfe8ff, { edge: false }); });
  if (nose) { const f = -L / 2 + 0.7; k.box(W, 1.05, 0.9, 0, 0.34, f - 0.45, 0xffffff, { ...T, skip: 'ba', taper: [1, 1] }).at(0, 0, 0, 0, () => { const X = W / 2, a = f, b = f - 0.9, c = f - 0.32; k.face([[X, 1.39, b], [-X, 1.39, b], [-X * 0.94, 2.67, c], [X * 0.94, 2.67, c]], C.glass, { part: Part.Glass }).face([[-X, 1.39, b], [-X, 1.39, a], [-X, 2.67, a], [-X * 0.94, 2.67, c]], C.glass, { part: Part.Glass }).face([[X, 1.39, a], [X, 1.39, b], [X * 0.94, 2.67, c], [X, 2.67, a]], C.glass, { part: Part.Glass }); }).box(W * 0.95, 0.34, 0.36, 0, 2.67, f - 0.16, 0xffffff, { ...T, skip: 'ba' }).pane(1.5, 0.26, 0, 2.84, f - 0.34, 0, -1, C.amber, { part: Part.Glow }); k.both((q) => k.pane(0.42, 0.16, q * 0.82, 0.82, f - 0.9, 0, -1, 0xfff2c8, { part: Part.Lamp }).box(0.1, 0.42, 0.16, q * 1.42, 1.75, f - 0.35, C.ink, { edge: false })); }
  return k;
}
/** one leaf of the door, slides along the wall */
const leaf = () => new Kit().box(0.05, 2.02, 0.62, 0, 0.36, 0, 0xffffff, { part: Part.Tint, skip: 'b' }).pane(0.44, 1.3, 0.025, 1.65, 0, 1, 0);
function limb(w: number, h: number, d: number, col: number, shoe?: number) { const k = new Kit().box(w, h, d, 0, -h, 0, col, { taper: [1.1, 1.1] }); if (shoe !== undefined) k.box(w, 0.09, d + 0.1, 0, -h - 0.02, -0.05, shoe, { edge: false }); return k; }

// --- motion ---------------------------------------------------------------------------------
const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
function along(p: readonly P3[], u: number): { x: number; z: number; dx: number; dz: number } {
  const l = p.slice(1).map((q, i) => Math.hypot(q[0] - p[i][0], q[2] - p[i][2])), all = l.reduce((a, b) => a + b, 0); let s = clamp(u, 0, 1) * all, i = 0; while (i < l.length - 1 && s > l[i]) s -= l[i++]; const k = s / l[i];
  return { x: lerp(p[i][0], p[i + 1][0], k), z: lerp(p[i][2], p[i + 1][2], k), dx: (p[i + 1][0] - p[i][0]) / l[i], dz: (p[i + 1][2] - p[i][2]) / l[i] };
}
/** where the tram is: rolls in, waits, rides to the second stop, waits, leaves */
function tramAt(t: number): number {
  const a = STEPS[1] - 1.4, b = STEPS[2] + 0.1, c = STEPS[3], d = STEPS[4], e = 25.9;
  if (t < a) return A - 74 - (a - t) * 14; if (t < b) { const u = 1 - (t - a) / (b - a); return A - 74 * u * u; } if (t < c) return A; if (t < d) { const u = (t - c) / (d - c); return lerp(A, B, lerp(u, ease(u), 0.82)); } if (t < e) return B; return B + (t - e) ** 2 * 2.2;
}
/** t, camera, target; the last flies back over the roofs to the first */
type Shot = readonly [number, P3, P3];
const WIDE: Shot[] = [[0, [27, 21, 40], [-1, 0.5, -8]], [6, [10, 8, 25.5], [-8.6, 2.2, -1]], [12.6, [8, 6.6, 21.5], [-6.6, 2.4, -0.4]], [16.6, [40, 14, 29], [6, 2.5, -6]], [20.4, [56, 17, 3], [24, 3, -33]], [24.6, [50, 9, -30], [28.6, 3, -53]], [29, [21, 9.5, -12], [49, 9.4, -55]], [33, [18, 12, -5], [51, 9.6, -55]], [34.8, [20, 17.5, 14], [28, 6, -36]]];
const V = () => new THREE.Vector3(), a1 = V(), a2 = V(), m1 = V(), m2 = V();
function shot(t: number, k: 1 | 2, out: THREE.Vector3): THREE.Vector3 { // cubic through the keys, round the end of the loop
  const S = WIDE, T = STEPS[5], n = S.length; let i = n - 1; while (i > 0 && S[i][0] > t) i--; const g = (j: number): [number, P3] => { const q = Math.floor(j / n), s = S[((j % n) + n) % n]; return [s[0] + q * T, s[k]]; }, [t0, p0] = g(i - 1), [t1, p1] = g(i), [t2, p2] = g(i + 1), [t3, p3] = g(i + 2), d = t2 - t1, u = (t - t1) / d, u2 = u * u, u3 = u2 * u;
  m1.fromArray(p2).sub(a1.fromArray(p0)).multiplyScalar((d / (t2 - t0)) * 0.9); m2.fromArray(p3).sub(a1.fromArray(p1)).multiplyScalar((d / (t3 - t1)) * 0.9);
  return out.set(0, 0, 0).addScaledVector(a1.fromArray(p1), 2 * u3 - 3 * u2 + 1).addScaledVector(m1, u3 - 2 * u2 + u).addScaledVector(a2.fromArray(p2), -2 * u3 + 3 * u2).addScaledVector(m2, u3 - u2);
}

export class Diorama {
  readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(34, 1.6, 0.5, 4000); time = 0; /** no motion wanted */ still = false; /** the words stand on the right */ rtl = false; triangles = 0; /** called every frame: the step bar of the page follows */ onTime?: () => void;
  private readonly env = new Env(this.scene, { lat: 41, lon: 29, tz: 3, shadowMap: 2048 }); private readonly look = new THREE.Vector3(); private readonly way = new Ribbons(); private readonly plates = new Plates();
  private tram: THREE.Object3D[] = []; private readonly doors: THREE.Object3D[] = []; private readonly man = new THREE.Group(); private readonly limbs: THREE.Object3D[] = []; private head!: THREE.Object3D; private cars: THREE.Object3D[] = []; private pools: Pool[] = [];

  /** the start page must answer while this is built: in slices of a few milliseconds each */
  static async make(words: Words): Promise<Diorama> { const d = new Diorama(); for (const _ of d.build(words)) await new Promise((r) => setTimeout(r)); return d; }
  *build(words: Words): Generator<void> {
    const town = new Kit(), far = new Kit(), plain = solid(), blue = solid({ tint: C.royal }), many = solid({ instanced: true }), add = (k: Kit, m: THREE.Material, o: { cast?: boolean } = {}) => { const q = k.mesh(m); this.triangles += k.triangles; q.castShadow = o.cast ?? true; return q; };
    // ground
    for (let i = -9; i < 9; i++) for (let j = -7; j < 5; j++) far.face([[i * 60, -0.05, j * 60], [i * 60, -0.05, j * 60 + 60], [i * 60 + 60, -0.05, j * 60 + 60], [i * 60 + 60, -0.05, j * 60]], C.land, { edge: false }); /* in tiles: the depth of one huge face is too coarse for a street 7 cm above it */ hills(far);
    band(town, 0, END, -7.4, 2.1, 0.02, C.road); band(town, 0, END, 2.1, 7.4, 0.14, C.pave, 0.14); band(town, 0, END, -11.4, -7.4, 0.14, C.pave, 0.14);
    for (const q of [-0.72, 0.72]) band(town, 0, END, q - 0.05, q + 0.05, 0.04, C.steel); for (let s = 4; s < END - 90; s += 5.2) if (Math.abs(s - (L1 - 23)) > 4) band(town, s, s + 2.2, -4.72, -4.58, 0.035, C.amber); for (let i = 0; i < 7; i++) town.face([[-14.6, 0.035, -6.9 + i * 1.3], [-14.6, 0.035, -6.2 + i * 1.3], [-11.4, 0.035, -6.2 + i * 1.3], [-11.4, 0.035, -6.9 + i * 1.3]], C.mark, { edge: false });
    for (const [x0, z0, x1, z1, y, c] of [[7.4, -84, 62, -34, 0.13, C.stone], [9, -45, 20, -36.2, 0.22, C.park], [9, -80, 20, -65, 0.22, C.park]] as const) town.prism([[RX + x0, z0], [RX + x1, z0], [RX + x1, z1], [RX + x0, z1]], -0.1, y + 0.1, c);
    yield;
    // houses: along the first street, round the corner, along the second
    const row: [number, House][] = [[-62, { w: 11, d: 11, n: 2, col: 0xe5cfc0, roof: 'tile' }], [-50.6, { w: 11, d: 11, n: 3, col: C.clay, roof: 'flat', shop: C.sky }], [-39, { w: 11.6, d: 11, n: 2, col: 0xead9c4, roof: 'tile' }], [-27.2, { w: 11.4, d: 12, n: 4, col: C.white, roof: 'slate', shop: 0x8fb0a0 }], [-15.6, { w: 11, d: 11, n: 3, col: 0xeed8c2, roof: 'tile' }], [-4.4, { w: 11, d: 12, n: 4, col: C.clay, roof: 'flat', shop: C.coral }]];
    for (const [x, o] of row) house(town, x, -11.6, Math.PI, o); house(town, 8.2, -11.6, Math.PI, { w: 13.6, d: 12, n: 3, col: 0xf0e6d6, roof: 'flat', shop: C.amber, sides: 'l' }); /* the corner: its windows towards the second street */ for (let f = 0; f < 3; f++) for (let i = 0; i < 4; i++) town.pane(1.15, 1.65, 15, f * 3.1 + 2.2, -13.4 - i * 2.8, 1, 0);
    [[-30.4, 3, 0xe5cfc0, 'tile'], [-42, 4, C.white, 'slate'], [-53.6, 3, C.clay, 'flat'], [-65.4, 2, 0xead9c4, 'tile'], [-77, 4, 0xe9ddd0, 'flat'], [-88.6, 3, C.white, 'tile'], [-100, 4, 0xe5cfc0, 'slate']].forEach(([z, n, col, roof], i) => house(town, RX - 11.2, z as number, -Math.PI / 2, { w: 11.2, d: 11, n: n as number, col: col as number, roof: roof as House['roof'], shop: i % 2 ? undefined : [C.sky, C.coral, 0x8fb0a0, C.amber][i >> 1] }));
    yield;
    [[-58, -36, 3], [-40, -40, 5], [-22, -35, 3], [-8, -48, 4], [-34, -62, 3], [-70, -60, 4], [-14, -74, 3]].forEach(([x, z, n], i) => house(town, x, z, Math.PI, { w: 13, d: 12, n, col: [C.clay, 0xead9c4, C.white][i % 3], roof: i & 1 ? 'flat' : 'tile' }));
    [[RX + 14, -98, 3], [RX + 28, -99, 4], [RX + 42, -98, 2], [RX + 56, -100, 4]].forEach(([x, z, n], i) => house(town, x, z, Math.PI, { w: 12.4, d: 11, n, col: [0xead9c4, C.white, 0xe5cfc0, C.clay][i], roof: i & 1 ? 'flat' : 'tile' })); town.at(RX + 23, 0.1, -55, Math.PI / 2, () => monument(town));
    yield;
    // stops: roof on two posts, back wall of glass, bench, sign
    for (const s of [A - 13.6, B + 12]) { const p = way(s, 5.6), y = Math.atan2(-p.dz, p.dx); town.at(p.x, 0.14, p.z, y, () => { town.box(6, 0.14, 1.9, 0, 2.55, 0, C.white).both((q) => town.box(0.12, 2.55, 0.12, q * 2.7, 0, 0.7, C.dark)).box(5.3, 1.7, 0.05, 0, 0.6, 0.78, 0xa9c6d2, { part: Part.Glass, grad: 0 }).box(2.6, 0.1, 0.45, 0.6, 0.5, 0.35, C.timber).both((q) => town.box(0.1, 0.5, 0.4, 0.6 + q, 0, 0.35, C.dark)); }); }
    for (const s of [A + 5.4, B - 5.6]) { const p = way(s, 5.2), y = Math.atan2(-p.dz, p.dx); town.at(p.x, 0.14, p.z, y, () => town.cyl(0.06, 0.06, 3.3, 0, 0, 0, C.dark, { seg: 8, edge: false }).box(0.84, 0.84, 0.12, 0, 2.6, 0, C.royal).both((q) => town.at(0, 0, 0, q > 0 ? 0 : Math.PI, () => town.pane(0.5, 0.16, 0, 3.1, -0.06, 0, -1, C.white, { part: Part.Plain, edge: false }).pane(0.42, 0.3, 0, 2.86, -0.06, 0, -1, C.white, { part: Part.Plain, edge: false })))); }
    for (const s of [40, 74, 108, L1 - 38, L1 + 8, B - 22, B + 22, B + 60]) { const p = way(s, 6.9); town.cyl(0.09, 0.06, 5.6, p.x, 0.14, p.z, C.dark, { seg: 6, edge: false }).at(p.x, 5.7, p.z, Math.atan2(-p.dz, p.dx), () => town.box(0.14, 0.1, 1.7, 0, 0, -0.7, C.dark, { edge: false }).box(0.3, 0.07, 0.6, 0, -0.07, -1.35, 0xfff0c8, { part: Part.Lamp, edge: false })); }
    person(town, -20.6, 4.3, 0.3, 0x7f9bb0, 0x47546a, 0x4a3a2c); person(town, -19.4, 4.5, -0.4, C.clay2, 0x5b6675, 0x8a6a48); person(town, RX + 15, -49, 2, 0xc9b8a2, 0x46546b, 0x3a3330); person(town, RX + 15.9, -48.6, -2.2, 0x9db3a2, 0x5a5a66, 0x6b4e34); person(town, RX + 15.5, -61.5, 1, 0xb7a6c0, 0x46546b, 0x4a3a2c); person(town, 13.4, -9.8, -2, C.clay2, 0x46546b, 0x3a3330);
    yield;
    this.scene.add(add(far, plain, { cast: false })); yield; this.scene.add(add(town, plain)); yield;
    // trees
    const round = new Kit().cyl(0.14, 0.11, 1.7, 0, 0, 0, C.trunk, { seg: 6, edge: false, caps: false }).cyl(1.35, 0.85, 1.5, 0, 1.45, 0, C.leaf2, { seg: 7, edge: false }).cyl(1.1, 0.24, 1.5, 0, 2.75, 0, C.leaf, { seg: 7, edge: false }), pine = new Kit().cyl(0.14, 0.12, 0.9, 0, 0, 0, C.trunk, { seg: 5, edge: false, caps: false }).cyl(1.3, 0.3, 2.3, 0, 0.8, 0, C.pine, { seg: 7, edge: false }).cyl(1, 0.12, 2.2, 0, 2.3, 0, blend(C.pine, C.leaf, 0.5), { seg: 7, edge: false }).cyl(0.62, 0, 1.9, 0, 3.8, 0, C.leaf, { seg: 7, edge: false });
    const T: number[][] = [], N: number[][] = [], rnd = (() => { let a = 7; return () => ((a = (a * 16807) % 2147483647) - 1) / 2147483646; })(); for (const x of [-46, -36, -26.5]) T.push([x, 6.7, 1]); for (const z of [-20, -27, -72, -80, -90]) T.push([RX + 6.6, z, 1]); for (const [x, z] of [[17.5, -39], [12, -68], [17, -76], [18, -68], [12, -77]]) T.push([RX + x, z, 1.25]);
    for (let i = 0; i < 46; i++) { const x = -70 + rnd() * 150, z = 15 + rnd() * 34, n = Math.hypot(x - 8, z - 19); if (n > 13 && !(x > -10 && x < 48 && z < 27)) (rnd() < 0.6 ? T : N).push([x, z, 0.9 + rnd() * 0.7]); } for (let i = 0; i < 30; i++) (rnd() < 0.5 ? T : N).push([RX + 20 + rnd() * 70, -26 + rnd() * 30, 1 + rnd() * 0.8]);
    for (let i = 0; i < 150; i++) N.push([-300 + rnd() * 600, -116 - rnd() * rnd() * 90, 1.8 + rnd() * 1.8]);
    for (const [k, l] of [[round, T], [pine, N]] as const) { const p = new Pool(k.build(), many, l.length); l.forEach(([x, z, s], i) => p.set(i, x, z < -115 ? Math.max(0, (-z - 122) * 0.2) : 0.1, z, x * 7, 0xffffff, 0xffffff, [s, s * (0.92 + (i % 5) * 0.05), s])); p.commit(l.length); this.triangles += k.triangles * l.length; this.pools.push(p); this.scene.add(p.mesh); }
    yield;
    // tram, traveller, two cars
    const nose = car(true), mid = car(false); this.tram = [add(nose, blue), add(mid, blue), add(nose, blue)]; for (const q of [-1, 1]) { const d = add(leaf(), blue); d.userData.q = q; this.doors.push(d); this.tram[1].add(d); }
    const body = new Kit().box(0.46, 0.64, 0.27, 0, 0.8, 0, C.orange, { taper: [0.88, 0.92] }).box(0.36, 0.48, 0.21, 0, 0.9, 0.23, C.navy).box(0.24, 0.2, 0.06, 0, 0.94, 0.35, 0x1d3378, { edge: false }), hd = new Kit().ball(0.15, 0, 0.16, 0, C.skin).ball(0.167, 0, 0.215, 0.012, 0x5b4636, { squash: 0.8 }); this.head = add(hd, plain); this.head.position.set(0, 1.46, 0); this.man.add(add(body, plain), this.head);
    for (const [x, y, k] of [[0.105, 0.82, limb(0.16, 0.8, 0.19, 0x3d4a61, C.ink)], [-0.105, 0.82, limb(0.16, 0.8, 0.19, 0x3d4a61, C.ink)], [0.29, 1.4, limb(0.11, 0.6, 0.14, C.orange)], [-0.29, 1.4, limb(0.11, 0.6, 0.14, C.orange)]] as const) { const m = add(k, plain); m.position.set(x, y, 0); this.limbs.push(m); this.man.add(m); }
    const auto = new Kit().box(1.75, 0.62, 4.2, 0, 0.3, 0, 0xffffff, { part: Part.Tint, skip: 'b' }).box(1.6, 0.58, 2.3, 0, 0.92, 0.2, C.glass, { part: Part.Glass, taper: [0.86, 0.72], skip: 'b' }).box(1.3, 0.05, 1.5, 0, 1.5, 0.2, 0xffffff, { part: Part.Tint, edge: false }); auto.both((q) => { for (const z of [-1.3, 1.3]) auto.cyl(0.32, 0.32, 0.2, q * 0.82, 0.32, z, C.black, { axis: 'x', seg: 12 }); auto.pane(0.34, 0.14, q * 0.6, 0.68, -2.1, 0, -1, 0xfff2c8, { part: Part.Lamp }).pane(0.34, 0.14, q * 0.6, 0.7, 2.1, 0, 1, 0xd8402c, { part: Part.Brake }); });
    this.cars = [solid({ tint: C.white }), solid({ tint: 0xb9c4bd })].map((m) => add(auto, m)); this.scene.add(...this.tram, this.man, ...this.cars, this.way.object);
    yield;
    // the way: dotted on foot, solid by tram
    const ride: number[] = []; for (let s = A; s <= B; s += s > L1 - 2 && s < L1 + L2 ? 1.6 : 4) { const p = way(s); ride.push(p.x, 0.05, p.z); } this.way.set([{ pts: P0.slice(1).flat(), color: WAY, dotted: true }, { pts: ride, color: WAY, dotted: false }, { pts: P1.flat(), color: WAY, dotted: true }], 0.16);
    this.words(words); this.place(0);
  }
  words(w: Words) { const s = way(A + 5.4, 5.2); this.plates.set([this.sign = { id: 'stop', text: w.stop, chip: w.line, x: s.x, y: 3.7, z: s.z, prio: 5, kind: 'stop', color: '#1746cc' }, { id: 'goal', text: w.goal, x: RX + 40, y: 29.2, z: -55, foot: 20, prio: 9, kind: 'to' }]); }
  private sign: Plate | null = null; /** what the words of the page cover: the scene stands beside them, and no name lies over them */ cover = { top: 0, right: 0, bottom: 0, left: 0 }; private aside: number | null = null;
  /** which of the five steps plays, and how far */
  get step(): number { let i = 0; while (i < 4 && this.time >= STEPS[i + 1]) i++; return i; }
  get part(): number { const i = this.step, end = i === 4 ? 34.2 /* then the camera flies back */ : STEPS[i + 1]; return clamp((this.time - STEPS[i]) / (end - STEPS[i]), 0, 1); }

  /** w, h: canvas in CSS pixels */
  update(dt: number, w: number, h: number) {
    this.onTime?.();
    const t = (this.time = this.still ? STILL : (this.time + dt) % STEPS[5]); this.place(t);
    // the light belongs to this table, whatever hour the city behind it has
    this.env.setHour(10.7); G.gEnv[2] = 0.0021; G.gFocus[3] = 0;
    const c = this.camera, narrow = w < 720; c.aspect = w / h; c.fov = narrow ? 44 : clamp(34 * Math.sqrt(1.6 / c.aspect), 30, 40); shot(t, 1, c.position); shot(t, 2, this.look); if (narrow) c.position.lerp(this.look, -0.3); c.lookAt(this.look);
    // the words take the left part of a wide page, the lower half of a narrow one
    const v = this.cover, side = narrow ? 0 : v.left || v.right ? (0.36 - 0.18 * (smoothstep(20, 25, t) - smoothstep(34, 36, t)) /* the goal stands far to the right already */) * (v.right - v.left) : clamp((w - 700) / 900, 0.1, 1) * 0.2 * w * (this.rtl ? 1 : -1), sx = (this.aside = this.aside === null || narrow || this.still ? side : this.aside + (side - this.aside) * Math.min(1, dt * 3)), sy = narrow ? h * 0.24 : -h * 0.02; c.setViewOffset(w, h, sx, sy, w, h); c.updateProjectionMatrix(); c.updateMatrixWorld();
    if (this.sign) this.sign.far = t < 1.8 || (t > 14.8 && t < 34.5) ? 1 : 1e9; /* comes when he has passed behind it, fades once he has left; it would shine through the words */ this.env.shadowRadius = 46; this.env.update(t, this.look); this.way.update(w, h); this.way.ghost(false); this.plates.cover = v; this.plates.update(this.still ? 1 : dt, c, w, h, false, { top: 76 });
  }
  write(s: Sheet) { this.plates.draw(s); }
  /** share of the last walk */
  private last(t: number) { return t < 29.2 ? ((t - 25) / 4.2) * LOOK : t < 31 ? LOOK : Math.min(1, LOOK + ((t - 31) / 3.3) * (1 - LOOK)); }
  private place(t: number) {
    const s = tramAt(t), put = (o: THREE.Object3D, s0: number, half: number, side = 0, back = false) => { const a = way(s0 + half, side), b = way(s0 - half, side); o.position.set((a.x + b.x) / 2, 0.06, (a.z + b.z) / 2); o.rotation.y = Math.atan2(-(a.x - b.x), -(a.z - b.z)) + (back ? Math.PI : 0); };
    put(this.tram[0], s + 8.05, 2.6); put(this.tram[1], s, 2.6); put(this.tram[2], s - 8.05, 2.6, 0, true); for (const o of this.tram) o.visible = s < END - 14 && s > 14;
    const open = smoothstep(DOOR_A - 0.4, DOOR_A + 0.3, t) * (1 - smoothstep(STEPS[3] - 0.6, STEPS[3] - 0.05, t)) + smoothstep(DOOR_B - 0.3, DOOR_B + 0.4, t) * (1 - smoothstep(25.1, 25.7, t)); for (const d of this.doors) d.position.set(1.235 + open * 0.05, 0, d.userData.q * (0.32 + open * 0.58));
    this.cars.forEach((o, i) => { const L = END - 60, q = L - ((t * 7.4 + i * 118 + 40) % L) + 20; put(o, q, 1.4, -5.9 + 1.2, true); o.position.y = 0.02; });
    // the traveller
    const m = this.man, door = way(A, 1.2), out = way(B, 1.2); let x: number, z: number, dx: number, dz: number, v = 1, y = 0.14, up = 0;
    if (t < STEPS[1]) { ({ x, z, dx, dz } = along(P0, t / STEPS[1])); if (z > -7.4 && z < 2.1) y = 0.03; v = clamp((STEPS[1] - t) * 3, 0, 1); }
    else if (t < DOOR_A + 0.5) { [x, , z] = P0[P0.length - 1]; dx = -0.75; dz = -0.35; v = 0; } else if (t < GONE + 1) { const u = clamp((t - DOOR_A - 0.5) / (GONE - DOOR_A - 0.5), 0, 1), p = P0[P0.length - 1]; x = lerp(p[0], door.x, u); z = lerp(p[2], door.z - 0.5, u); dx = door.x - p[0]; dz = door.z - p[2]; y = lerp(0.14, 0.4, smoothstep(0.7, 0.95, u)); }
    else if (t < 25) { const u = clamp((t - BACK) / (25 - BACK), 0, 1), p = P1[0]; x = lerp(out.x - 0.5, p[0], u); z = lerp(out.z, p[2], u); dx = 1; dz = 0; y = lerp(0.4, 0.14, smoothstep(0, 0.3, u)); }
    else { const u = this.last(t); ({ x, z, dx, dz } = along(P1, u)); v = t > 29.2 && t < 31 ? 0 : 1; up = smoothstep(29, 29.6, t) * (1 - smoothstep(30.8, 31.4, t)); y = 0.14 + clamp((x - RX - 22.8) / 1.6, 0, 1) * 0.9 + clamp((x - RX - 24.8) / 1.4, 0, 1) * 0.5; }
    m.visible = (t > 0.05 && t < GONE) || (t > BACK && t < 34.3); m.position.set(x, y, z); const want = Math.atan2(-dx, -dz), turn = Math.atan2(Math.sin(want - m.rotation.y), Math.cos(want - m.rotation.y)); m.rotation.y = this.still || v === 1 && Math.abs(turn) > 2.4 ? want : m.rotation.y + turn * 0.14;
    const swing = Math.sin(t * 8.6) * 0.52 * v; [swing, -swing, -swing * 0.8, swing * 0.8].forEach((r, i) => { this.limbs[i].rotation.x = r; }); m.position.y += Math.abs(Math.cos(t * 8.6)) * 0.035 * v; this.head.rotation.x = up * 0.62;
    const S = this.way.starts; this.way.setDone(t < STEPS[1] ? (t / STEPS[1]) * S[1] : t < STEPS[3] ? S[1] : t < STEPS[4] ? S[1] + s - A : t < 25 ? S[2] : S[2] + this.last(t) * LAST);
  }
  dispose() { this.way.clear(); for (const p of this.pools) p.dispose(); this.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose(); }); this.env.dispose(); this.scene.clear(); }
}
