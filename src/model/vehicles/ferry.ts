/**
 * The ferry of the trip: a friendly white ship with a blue hull line, two decks, a wheelhouse and one funnel. Nobody's ship in particular. Water is
 * at y = 0. Ways on board (door, stairs, promenade, bench on the upper deck) are those of the timeline, see VEHICLES.ferry.
 */
import * as THREE from 'three';
import { VEHICLES } from '../../contracts';
import { clamp, lerp, smooth, type PathPoint, type Polyline3 } from '../../core/math';
import { C, Kit, Part, type P3 } from '../kit';
import type { V2, VehicleOptions } from './base';
import { foam } from './boats';
import { ModelVehicle, sprung, type Bone, type Model, type Place, type Sign } from './rig';
import { end, hang, IN, onWall, pole, seat, sides, V, wall, type Form, type Hole } from './parts';

const S = VEHICLES.ferry, D = S.doors[0], MD = S.floor, UD = 4.7, RD = 7.25, T = new THREE.Matrix4(), E = new THREE.Euler();
const WHITE = 0xf4f5f3, DECK = 0xe0d3ba, HULL = C.royal;
/** half breadth along the ship, bow first */
const PLAN: readonly V2[] = [[0.25, -29], [2.3, -27.2], [3.9, -24.6], [5.0, -21.4], [5.6, -17.5], [5.75, -13], [5.75, 21], [5.45, 26], [4.6, 29]];
export const beamAt = (z: number) => { let i = 0; while (i < PLAN.length - 2 && z > PLAN[i + 1][1]) i++; const [a, u] = PLAN[i], [b, v] = PLAN[i + 1]; return lerp(a, b, clamp((z - u) / (v - u), 0, 1)); };
/** outline of a deck, a little inside the hull */
const deck = (z0: number, z1: number, inset: number, zs = PLAN.map((p) => p[1])) => { const q = [z0, ...zs.filter((z) => z > z0 && z < z1), z1].map((z): V2 => [Math.max(0.05, beamAt(z) - inset), z]); return [...q.map(([x, z]): V2 => [-x, z]).reverse(), ...q]; };
const main: Form = { W: 5.5, y0: MD, sill: 2.45, head: 4.02, top: UD - 0.12, lean: 0, floor: MD, ceil: 4.5, t: 0.09 }, upper: Form = { W: 3.9, y0: UD, sill: 5.6, head: 6.85, top: RD, lean: 0, floor: UD, ceil: RD - 0.08, t: 0.08 }, bridge: Form = { W: 2.7, y0: RD + 0.14, sill: 8.3, head: 9.4, top: 9.7, lean: 0.1, floor: RD + 0.14, ceil: 9.62, t: 0.06 };

const doorLeaf = (side: 1 | -1, dir: 1 | -1): Bone => (c, o) => { sprung(c, o); const q = smooth(clamp(c.open[side > 0 ? 0 : 1] / 0.65, 0, 1)); o.multiply(T.makeTranslation(0, 0, dir * 1.6 * q)); };
const plank = (side: 1 | -1): Bone => (c, o) => { sprung(c, o); const q = smooth(clamp((c.open[side > 0 ? 0 : 1] - 0.35) / 0.65, 0, 1)); o.multiply(T.makeRotationZ(side * (1 - q) * 1.5).setPosition(side * 5.62, MD, D.z)); };

export function build(): Model {
  const k = new Kit(), g = new Kit(), places: Place[] = [], signs: Sign[] = [], bones: Bone[] = [sprung], who = (x: number, y: number, z: number, heading: number, sit = true) => places.push({ x, y, z, heading, sit, section: 0 });
  // hull: blue below, a white strake above, flaring towards the bow
  const N = PLAN.length, X = (i: number, y: number) => PLAN[i][0] * (i < 5 ? lerp(0.62 + i * 0.07, 1, clamp((y + 0.6) / 3, 0, 1)) : 1), rake = (i: number, y: number) => PLAN[i][1] + (i < 2 ? (2 - i) * 0.5 * (1 - clamp((y + 0.6) / 3.3, 0, 1)) : 0);
  sides(k, k, () => { for (let i = 0; i < N - 1; i++) { const top = i < 4 ? 2.7 : MD, strip = (a: number, b: number, col: number) => k.face([[X(i + 1, a), a, rake(i + 1, a)], [X(i, a), a, rake(i, a)], [X(i, b), b, rake(i, b)], [X(i + 1, b), b, rake(i + 1, b)]], col, { grad: 0, lines: [true, false, true, false] }); strip(-0.6, 0.95, HULL); strip(0.95, 1.12, C.amber); strip(1.12, top, WHITE); if (top > MD) k.face([[X(i, MD) - 0.1, MD, PLAN[i][1] + 0.1], [X(i + 1, MD) - 0.1, MD, PLAN[i + 1][1]], [X(i + 1, top) - 0.1, top, PLAN[i + 1][1]], [X(i, top) - 0.1, top, PLAN[i][1] + 0.1]], C.clay2, { edge: false }); }
    const [b, z] = PLAN[N - 1]; k.face([[0, -0.6, z], [b, -0.6, z], [b, 0.95, z], [0, 0.95, z]], HULL, { lines: [true, true, true, false] }).face([[0, 0.95, z], [b, 0.95, z], [b, MD, z], [0, MD, z]], WHITE, { lines: [false, true, true, false] }); });
  k.prism(deck(-28.6, 29, 0.06), MD - 0.12, 0.12, DECK, { grad: 0 }).cyl(0.2, 0.2, 0.5, 0, MD, -25.6, C.shade, { seg: 8 }).box(1.2, 0.5, 0.9, 0, MD, -23.6, C.clay2);
  // saloon on the main deck
  const door: Hole = { a: D.z - D.w / 2, b: D.z + D.w / 2, door: true }, win: Hole[] = []; for (let i = 0; i < 3; i++) win.push({ a: -15.4 + i * 3.6, b: -12.3 + i * 3.6 }); for (let i = 0; i < 6; i++) win.push({ a: 1.7 + i * 3.6, b: 4.8 + i * 3.6 }); const ZF = -16.4, ZR = 24;
  sides(k, g, () => wall(k, g, main, ZF, ZR, [...win, door].sort((p, q) => p.a - q.a), { skin: WHITE, frame: V.frame, seam: 7.2 }));
  end(k, g, main, { plan: [[-5.5, ZF, 0], [-3.4, -19.8, 1], [3.4, -19.8, 1], [5.5, ZF, 0]], levels: [[MD, 0], [2.6, 0], [3.9, 0], [main.top, 0]], cell: (_i, j) => (j === 1 ? 'pane' : WHITE), lining: V.lining }); k.at(0, 0, 0, Math.PI, () => k.face([[-5.5, MD, ZR], [5.5, MD, ZR], [5.5, main.top, ZR], [-5.5, main.top, ZR]].map(([x, y, z]): P3 => [x, y, -z]).reverse(), WHITE)); k.face([[5.4, MD, ZR - 0.1], [-5.4, MD, ZR - 0.1], [-5.4, main.top, ZR - 0.1], [5.4, main.top, ZR - 0.1]], V.lining, IN);
  k.box(1.6, 2.2, 0.05, 0, MD, ZR + 0.02, V.light); k.face([[-5.4, MD + 0.01, ZR - 0.1], [5.4, MD + 0.01, ZR - 0.1], [5.4, MD + 0.01, ZF], [-5.4, MD + 0.01, ZF]], V.floor, { ...IN, edge: false }).face([[-5.4, 4.5, ZF], [5.4, 4.5, ZF], [5.4, 4.5, 0.2], [-5.4, 4.5, 0.2]], V.lining, { ...IN, edge: false }).face([[-5.4, 4.5, 5.2], [5.4, 4.5, 5.2], [5.4, 4.5, ZR - 0.1], [-5.4, 4.5, ZR - 0.1]], V.lining, { ...IN, edge: false }); for (const [a, b] of [[-5.4, 0.95], [2.25, 5.4]]) k.face([[a, 4.5, 0.2], [b, 4.5, 0.2], [b, 4.5, 5.2], [a, 4.5, 5.2]], V.lining, { ...IN, edge: false });
  k.both((s) => { for (const [a, b] of [[-15, -4.6], [0.6, 23]]) k.face([[s * 3 - 0.1, 4.49, a], [s * 3 + 0.1, 4.49, a], [s * 3 + 0.1, 4.49, b], [s * 3 - 0.1, 4.49, b]], 0xffffff, { part: Part.Glow, edge: false }); });
  const row = (z: number, xs: readonly number[], h: number, y: number, full = true) => { for (const x of xs) { seat(k, x, y, z, h, 1.5); if (full) for (const e of [-0.48, 0.02, 0.5]) who(x + e, y, z, h); } };
  for (const z of [-14.6, -12.7, -10.8, -8.9]) row(z, [-4.4, -2.5, 2.5, 4.4], 0, MD); for (const z of [7.2, 9.2, 11.2, 13.2, 15.2, 17.2, 19.2]) row(z, [-4.4, -2.5, 2.5, 4.4], z > 16 ? Math.PI : 0, MD); k.box(2.6, 1.05, 0.7, -3, MD, 2.2, V.light, IN).box(2.7, 0.06, 0.8, -3, MD + 1.05, 2.2, V.lining, IN); who(-3, MD, 3, 0, false); who(-3.4, MD, 1.3, Math.PI, false);
  // stairs between the decks
  for (let i = 0; i < 14; i++) k.box(1.1, 0.07, 0.36, 1.6, lerp(MD, UD, (i + 1) / 15) - 0.07, lerp(0.35, 4.95, (i + 0.5) / 14), DECK, IN); for (const x of [1.03, 2.17]) k.beam([x, MD + 0.05, 0.35], [x, UD - 0.05, 4.95], 0.06, V.light, { ...IN, h: 0.24 }).beam([x, MD + 1, 0.35], [x, UD + 0.95, 4.95], 0.045, V.pole, { ...IN, edge: false });
  // upper deck around the stair well
  const slab = (o: V2[]) => k.prism(o, UD - 0.14, 0.14, DECK, { floor: true, grad: 0 }), cut = (a: number, b: number, x0: number, x1: number): V2[] => [[x0, a], [x1, a], [x1, b], [x0, b]]; slab(deck(-20.6, 0.3, 0.12)); slab(cut(0.3, 5.05, -5.63, 1.0)); slab(cut(0.3, 5.05, 2.2, 5.63)); slab(deck(5.05, 26.5, 0.12)); sides(k, k, () => { const zs = [-20.6, -17.5, -13, 21, 26, 26.5]; for (let i = 0; i < zs.length - 1; i++) { const a = beamAt(zs[i]) - 0.1, b = beamAt(zs[i + 1]) - 0.1; k.face([[b, UD - 0.34, zs[i + 1]], [a, UD - 0.34, zs[i]], [a, UD + 0.02, zs[i]], [b, UD + 0.02, zs[i + 1]]], V.light, { grad: 0, lines: [true, false, true, false] }); } });
  // house on the upper deck; the way out to the promenade is at z = 6
  const uw: Hole[] = [-13.4, -10.4, -7.4, -4.4, -1.4, 1.6].map((a) => ({ a, b: a + 2.6 })), out: Hole = { a: 5.35, b: 6.65, door: true }; sides(k, g, () => wall(k, g, upper, -14, 15.5, [...uw, out, { a: 7.4, b: 10.2 }, { a: 10.6, b: 13.4 }], { skin: WHITE, frame: V.frame, seam: 7.4 }));
  for (const [z, d] of [[-14, 1], [15.5, -1]] as const) k.at(0, 0, 0, d > 0 ? 0 : Math.PI, () => { const w = d > 0 ? z : -z; k.face([[3.9, UD, w], [-3.9, UD, w], [-3.9, RD, w], [3.9, RD, w]], WHITE); for (const x of [-2.4, 0, 2.4]) k.pane(1.9, 1.2, x, 6.2, w, 0, -1, C.glass); k.face([[-3.8, UD, w + 0.08], [3.8, UD, w + 0.08], [3.8, RD, w + 0.08], [-3.8, RD, w + 0.08]], V.lining, IN); });
  k.face([[-3.8, upper.ceil, -14], [3.8, upper.ceil, -14], [3.8, upper.ceil, 15.5], [-3.8, upper.ceil, 15.5]], V.lining, { ...IN, edge: false }); k.both((s) => k.face([[s * 2 - 0.1, upper.ceil - 0.01, -13], [s * 2 + 0.1, upper.ceil - 0.01, -13], [s * 2 + 0.1, upper.ceil - 0.01, 14.6], [s * 2 - 0.1, upper.ceil - 0.01, 14.6]], 0xffffff, { part: Part.Glow, edge: false })); for (const z of [-12, -10, -8, -6]) row(z, [-2.6, 2.6], 0, UD); for (const z of [9, 11, 13]) row(z, [-2.6, 2.6], Math.PI, UD, false);
  // promenade: benches with the back to the house, railing, posts under the roof
  k.both((s) => { for (const z of [-11, -7.6, -4.2, -0.8, 9, 12.4]) { seat(k, s * 4.35, UD, z, (s * Math.PI) / 2, 1.9, { col: V.light }); for (const e of [-0.6, 0, 0.6]) if (!(s > 0 && z === 9)) who(s * 4.35, UD, z + e, (s * Math.PI) / 2); } });
  const rail = (a: P3, b: P3, n: number) => { for (const h of [0.55, 1.05]) k.beam([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], h > 1 ? 0.06 : 0.035, h > 1 ? C.white : C.clay2, { edge: h > 1 }); for (let i = 0; i <= n; i++) k.box(0.045, 1.05, 0.045, lerp(a[0], b[0], i / n), a[1], lerp(a[2], b[2], i / n), C.white, { edge: false, skip: 'tb' }); };
  k.both((s) => { const zs = [-20.4, -17.5, -13, 21, 26, 26.3], x = (z: number) => s * (beamAt(z) - 0.22); for (let i = 0; i < zs.length - 1; i++) rail([x(zs[i]), UD, zs[i]], [x(zs[i + 1]), UD, zs[i + 1]], Math.max(1, Math.round((zs[i + 1] - zs[i]) / 1.7))); for (const [a, b] of [[24.2, 26], [26, 28.8]]) rail([x(a), MD, a], [x(b), MD, b], 2); for (const z of [-16, -12, -8, -4, 0, 4, 16]) /* none in front of our bench */ k.box(0.1, RD - UD, 0.1, s * 5.3, UD, z, C.white, { edge: false, skip: 'tb' }); }); rail([-5.15, UD, 26.3], [5.15, UD, 26.3], 6); rail([-4.9, UD, -20.4], [4.9, UD, -20.4], 6); rail([-4.4, MD, 28.8], [4.4, MD, 28.8], 5);
  for (const x of [0.92, 2.28]) rail([x, UD, 0.25], [x, UD, 3.6], 3); rail([0.92, UD, 0.25], [2.28, UD, 0.25], 1);
  for (const z of [18.4, 20.4, 22.4]) row(z, [-3.4, -1.2, 1.2, 3.4], Math.PI, UD); for (const [x, z, h] of [[5.0, 14.4, 1.5], [-5.0, 4, -1.6], [-5.0, 14.8, -1.4], [2, 25.4, 3.1], [2.6, 25.5, 3.3], [-2.2, -19.6, 0.1]]) who(x, UD, z, h, false);
  // roof, wheelhouse, funnel, mast, boats
  k.prism([[-5.45, -17], [-4.2, -18.6], [4.2, -18.6], [5.45, -17], [5.45, 17], [-5.45, 17]], RD, 0.14, WHITE, { floor: true, grad: 0 });
  sides(k, g, () => wall(k, g, bridge, -15.4, -11, [{ a: -15.2, b: -13.4 }, { a: -13.2, b: -11.5 }], { skin: WHITE, frame: V.frame })); end(k, g, bridge, { plan: [[-2.7, -15.4, 0], [-1.5, -16.6, 1], [1.5, -16.6, 1], [2.7, -15.4, 0]], levels: [[bridge.y0, 0.1], [8.3, 0], [9.4, 0.18], [9.7, 0.22]], cell: (_i, j) => (j === 1 ? 'pane' : WHITE), lining: V.lining }); k.face([[-2.7, bridge.y0, -11], [2.7, bridge.y0, -11], [2.6, 9.7, -11], [-2.6, 9.7, -11]], WHITE).face([[-2.6, bridge.y0 + 0.02, -11], [2.6, bridge.y0 + 0.02, -11], [2.6, bridge.y0 + 0.02, -15.4], [-2.6, bridge.y0 + 0.02, -15.4]], V.floor, IN); k.prism([[-3, -15.6], [-1.7, -16.9], [1.7, -16.9], [3, -15.6], [3, -10.8], [-3, -10.8]], 9.68, 0.14, WHITE, { floor: true, grad: 0 }); k.box(2.6, 0.95, 0.5, 0, bridge.y0, -15.6, V.dash, IN); places.push({ x: 0.3, y: bridge.y0, z: -14.7, heading: 0, sit: false, drive: false, section: 0 });
  k.box(2.0, 2.3, 3.4, 0, RD + 0.14, 5, HULL, { taper: [0.86, 0.82], shift: 0.3 }).box(1.95, 0.36, 3.2, 0, RD + 1.3, 5.16, C.amber, { taper: [0.97, 0.97] }).box(1.5, 0.3, 2.4, 0, RD + 2.44, 5.3, V.frame, { taper: [0.95, 0.95] }); k.beam([0, 9.8, -12.6], [0, S.height, -12.2], 0.13, C.white, { edge: false }).beam([-1.2, 11.3, -12.35], [1.2, 11.3, -12.35], 0.07, C.white, { edge: false }).box(1.7, 0.09, 0.2, 0, 10.5, -13, C.clay2).box(0.12, 0.12, 0.12, 0, S.height - 0.1, -12.2, 0xfff4d2, { part: Part.Lamp, edge: false });
  k.both((s) => { k.at(s * 4.1, RD + 0.5, 10.5, 0, () => k.box(1.3, 0.8, 4.4, 0, 0, 0, C.orange, { taper: [0.6, 0.8] }).box(0.1, 0.4, 3.4, 0.4, -0.4, 0, C.clay2).box(0.1, 0.4, 3.4, -0.4, -0.4, 0, C.clay2)); for (const z of [-9, 3, 17.2]) k.cyl(0.36, 0.36, 0.06, s * 5.53, 5.25, z, C.coral, { axis: 'x', seg: 12, edge: false }).cyl(0.2, 0.2, 0.07, s * 5.53, 5.25, z, C.white, { axis: 'x', seg: 8, edge: false }); k.box(0.12, 0.18, 0.2, s * 2.75, 9.45, -15, s > 0 ? 0x3fbf7a : 0xd8402c, { part: Part.Lamp, edge: false }); });
  for (const x of [-0.5, 0.5]) k.pane(0.3, 0.2, x, 9.58, -16.6, 0, -1, 0xfff4d2, { part: Part.Lamp });
  // doors, gangways, displays
  for (const s of [1, -1] as const) k.at(0, 0, 0, 0, () => g.at(0, 0, 0, 0, () => {
    for (const d of [1, -1] as const) { k.bone = g.bone = bones.length; bones.push(doorLeaf(s, d)); const a = d > 0 ? D.z : D.z - 1.6, b = a + 1.6, F = { ...main, y0: MD + 0.02 }; for (const [u, v, p, q] of [[a, b, F.y0, 2.6], [a, b, 3.8, 4.0], [a, a + 0.12, 2.6, 3.8], [b - 0.12, b, 2.6, 3.8]]) { onWall(k, F, u, v, p, q, V.light, { d: -0.03 }); onWall(k, F, u, v, p, q, V.light, { ...IN, d: -0.07, into: true, edge: false }); } onWall(g, F, a + 0.12, b - 0.12, 2.6, 3.8, C.glass, { d: -0.05, edge: false }); }
    k.bone = g.bone = bones.length; bones.push(plank(s)); k.box(2.3, 0.09, 2.2, 1.15, -0.09, 0, DECK, {}); for (const z of [-1.05, 1.05]) { k.beam([0.1, 1, z], [2.2, 1, z], 0.05, V.pole, { edge: false }); for (const x of [0.15, 1.15, 2.15]) k.box(0.05, 1, 0.05, x, 0, z, V.pole, { edge: false, skip: 'tb' }); } k.bone = g.bone = 0;
  }, 0, 0, s, 1, 1), 0, 0, s, 1, 1);
  for (const s of [1, -1]) signs.push({ r: 'front', at: [s * 5.52, 4.3, D.z], w: 3.0, h: 0.48, nx: s, nz: 0 }, { r: 'front', at: [s * 5.52, 4.3, 14], w: 3.0, h: 0.48, nx: s, nz: 0 }); signs.push({ r: 'front', at: [0, 5.25, -14.02], w: 4, h: 0.64, nx: 0, nz: -1 });
  for (const z of [-5.4, 5.6]) { hang(k, 3.4, 4.2, z, 1.4, 0.24, 4.5); for (const e of [-1, 1]) signs.push({ r: 'next', at: [3.4, 4.2, z + e * 0.028], w: 1.4, h: 0.235, nx: 0, nz: e }); } for (const x of [-3.4, 3.4]) for (const z of [-5.2, 0.9, 6.2, 21.6]) pole(k, x, MD, 4.5, z);
  return { body: k, glass: g, signs, sections: [{ z0: -29, z1: 29, gear: 'track', a: -17, b: 17 }], bones, places };
}

/** foam behind the ship: a ribbon that lies on the path it came along */
class Wake {
  readonly mesh: THREE.Mesh; private pos: THREE.BufferAttribute; private col: THREE.BufferAttribute; private p: PathPoint = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 }; static readonly N = 26;
  constructor() { const n = Wake.N, ix: number[] = []; for (let i = 0; i < n; i++) for (const o of [0, 2]) { const a = i * 4 + o; ix.push(a, a + 4, a + 1, a + 1, a + 4, a + 5); } const g = new THREE.BufferGeometry(); g.setAttribute('position', (this.pos = new THREE.BufferAttribute(new Float32Array((n + 1) * 12), 3))); g.setAttribute('color', (this.col = new THREE.BufferAttribute(new Float32Array((n + 1) * 16), 4))); g.setIndex(ix); const m = new THREE.InstancedMesh(g, foam(), 1); m.setMatrixAt(0, m.matrix); this.mesh = m; /* one of many: the program of the boats draws it too */ this.mesh.frustumCulled = false; this.mesh.renderOrder = 1; this.mesh.visible = false; }
  follow(path: Polyline3, s: number, k: number, inv: THREE.Matrix4) {
    this.mesh.visible = k > 0.03; if (!this.mesh.visible) return; const v = new THREE.Vector3(), n = Wake.N; for (let i = 0; i <= n; i++) { const t = i / n, back = -22 + t * 100, q = this.p; path.smoothAt(Math.max(0, s - back), 34, q); const c = Math.cos(q.heading), h = Math.sin(q.heading), w = (back < 24 ? 5.6 : 5.6 + (back - 24) * 0.16) * (back < -14 ? 0.8 : 1), f = 0.7 + t * 3.2; [-w - f, -w + 0.3, w - 0.3, w + f].forEach((x, j) => { v.set(q.x + c * x, q.y + 0.07, q.z + h * x).applyMatrix4(inv); this.pos.setXYZ(i * 4 + j, v.x, v.y, v.z); this.col.setXYZW(i * 4 + j, 1, 1, 1, (j === 1 || j === 2 ? 0.75 : 0) * k * (1 - t) * Math.min(1, t * 6)); }); } this.pos.needsUpdate = this.col.needsUpdate = true;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
class Ferry extends ModelVehicle {
  private wake = new Wake(); private at?: [Polyline3, number]; private foam = 0;
  constructor(o: VehicleOptions) { super('ferry', build, o); this.group.add(this.wake.mesh); }
  override place(path: Polyline3, s: number) { this.at = [path, s]; super.place(path, s); }
  override update(dt: number, time: number) { // slow swell; at the pier the ropes hold her
    const k = 1 - 0.85 * Math.max(...this.ctx.open), t = this.ctx.tilt.makeRotationFromEuler(E.set(Math.sin(time * 0.55) * 0.0045 * k, 0, Math.sin(time * 0.71 + 1) * 0.009 * k, 'XYZ')); t.elements[13] = Math.sin(time * 0.83) * 0.05 * k; this.pose(); super.update(dt, time); this.foam += (clamp(this.speed / S.maxSpeed, 0, 1) - this.foam) * Math.min(1, dt * 0.6); /* foam lives longer than the speed: it fades at the pier and in a pause */ if (this.at) this.wake?.follow(...this.at, this.foam, this.ctx.inv);
  }
  override dispose() { super.dispose(); this.wake.dispose(); }
}
export const createFerry = (o: VehicleOptions) => new Ferry(o);
