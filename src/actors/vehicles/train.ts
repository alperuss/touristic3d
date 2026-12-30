/** Four-car suburban / regional electric train: raked nose, big windows, seats in fours, plug doors, one raised pantograph. Our own neutral design. */
import * as THREE from 'three';
import { VEHICLES } from '../../contracts';
import { inside, Pat, S, surf, type Vehicle, type VehicleOptions } from './base';
import { bodySection, roundPoly, vary, type V2, type V3 } from './rail/geo';
import { decal, glassSurf, Nose, win, type Row, type Win } from './rail/shell';
import { bar, duct, hvac, M, pantograph, rail, screen, stopButton, straps } from './rail/parts';
import { buildConsist, cluster, type Tools } from './rail/consist';
import { cached, RailVehicle, signPlan, type RailModel } from './rail/rig';

const V = VEHICLES.train, F = V.floor, SILL = 0.82, TOP = 3.2, CEIL = 3.4, H = Math.PI;
const SEC = bodySection([[1.3, SILL], [1.372, 0.96], [1.425, 1.3], [1.446, 1.85], [1.45, 2.35], [1.432, 2.95], [1.392, TOP], [1.33, 3.36]], 3.72, 2.5), INN = bodySection([[1.335, F], [1.35, 1.5], [1.352, 1.9], [1.335, 2.95], [1.29, 3.19]], CEIL, 3.2, 10);
const NOSE = new Nose(SEC, -52, { lean: [[SILL, 0.42], [1.0, 0.16], [1.34, 0], [1.8, 0.12], [2.5, 0.82], [TOP, 1.72], [3.36, 1.98]], leanTop: 3.3, depth: [[SILL, 0.72], [2, 0.88], [3.2, 0.85]], depthTop: 1.0, n: 2.35 });
const W0 = 1.86, W1 = 3.08, w = (a: number, b: number) => win(a, b, W0, W1, 0.13), cabWin: Win = { pts: [[-50.42, W0], [-48.72, W0], [-48.72, 3.04], [-49.3, 3.04]], r: 0.1 };
const mid = (a: number) => [w(a + 0.25, a + 3.55), w(a + 3.8, a + 5.35)], end = (a: number) => [w(a + 0.4, a + 2.38), w(a + 2.6, a + 4.6)];
const WINS = [[w(-48.05, -46.98), ...mid(-45.3), ...mid(-38.3), ...end(-31.3)], [...end(-25.65), ...mid(-19.3), ...mid(-12.3), ...end(-5.3)]], GAPS = [[[-48.35, -46.7], [-45.3, -39.7], [-38.3, -32.7], [-31.3, -26.34]], [[-25.66, -20.7], [-19.3, -13.7], [-12.3, -6.7], [-5.3, -0.34]]];

function fit(t: Tools, car: 0 | 1) {
  const { i, g } = t, G = GAPS[car], gl = glassSurf(0x2b3436, 0.2), z0 = G[0][0], z1 = G[3][1];
  const pair = (z: number, h: number) => { for (const s of [-1, 1]) { t.seat(s * 1.0, z, h, { high: true }); t.seat(s * 0.525, z, h, { high: true, handle: (h ? s : -s) as 1 }); } };
  const table = (z: number) => i.sides(() => { i.at(0, F + 0.7, z, () => i.push(new THREE.Matrix4().makeRotationX(Math.PI / 2), () => i.prism(roundPoly([[1.34, -0.17], [1.34, 0.17], [0.98, 0.12], [0.98, -0.12]], [0, 0, 0.09, 0.09], 4), -0.012, 0.012, t.surf.white, { bevel: 0.006 }))); i.tube([[1.33, F + 0.5, z], [1.12, F + 0.68, z]], 0.012, 5, M.pole); i.boxc(1.29, F + 0.42, z - 0.12, 1.345, F + 0.62, z + 0.12, t.surf.jamb, 0.012); }); // folding table with a litter bin under it
  G.forEach(([a, b], k) => {
    const L = b - a;
    if (L < 2) { for (const s of [1, -1]) for (const q of [0.55, 1.05]) t.seat(s * 1.07, a + q, s > 0 ? -H / 2 : H / 2); }
    else if (L > 5.3) {
      pair(a + 1.1, H); pair(a + 2.9, 0); pair(a + 3.75, H); pair(a + 5.2, 0); table(a + 2.0); table(a + 4.48);
      i.sides(() => { for (const y of [0.35, 1.0]) { i.boxc(0.62, F + y, a + 0.24, 1.33, F + y + 0.025, a + 0.78, t.surf.metal, 0.008); i.tube([[0.63, F + y + 0.1, a + 0.24], [0.63, F + y + 0.1, a + 0.78]], 0.01, 5, M.pole); } for (const z of [a + 0.24, a + 0.78]) i.boxc(0.61, F, z - 0.015, 0.65, F + 1.4, z + 0.015, t.surf.jamb, 0.006); if (!t.lite) { i.boxc(0.72, F + 0.375, a + 0.3, 1.2, F + 0.72, a + 0.7, inside(surf(0x7a3b34, 0.7), 0.45), 0.05); i.boxc(0.8, F + 1.025, a + 0.32, 1.28, F + 1.28, a + 0.66, inside(surf(0x38506a, 0.8), 0.45), 0.07); } }); // luggage stack
    } else { const o = k ? 0.05 : 0; pair(a + 0.36, H); pair(a + 1.92 + o, 0); pair(a + 2.76, H); pair(a + 4.52 + o, 0); table(a + 1.14); table(a + 3.64); }
    for (const [z, on] of [[a + 0.12, k > 0], [b - 0.1, k < 3]] as const) if (on) i.sides((s) => { screen(i, g, 0.78, 1.345, F, z, 1.5, gl); bar(i, [0.77, F, z], [0.77, CEIL - 0.03, z], M.pole, 0.019); if (!t.lite && s > 0) stopButton(i, 0.77, F + 1.1, z); });
    if (L > 3) i.sides(() => { // luggage rack: glass shelf on brackets
      for (let q = 0; q <= 4; q++) { const z = a + 0.3 + (L - 0.6) * q / 4; i.prism([[1.33, F + 2.08], [1.3, F + 1.95], [0.96, F + 1.93], [0.95, F + 1.96], [1.24, F + 1.99]], z - 0.012, z + 0.012, t.surf.metal); }
      i.tube([[0.955, F + 1.95, a + 0.25], [0.955, F + 1.95, b - 0.25]], 0.016, 6, M.pole); g.m.copy(i.m); g.upd(); g.bone = i.bone; g.quad([0.96, F + 1.965, b - 0.27], [1.3, F + 1.985, b - 0.27], [1.3, F + 1.985, a + 0.27], [0.96, F + 1.965, a + 0.27], gl);
    });
  });
  for (const d of t.door) { for (const s of [-1, 1]) { t.stand(s * 0.35, d.z - 0.35 * s, 1 + d.z); } i.sides(() => { rail(i, [[0.5, CEIL - 0.02, d.z - 0.55], [0.5, F + 2.02, d.z - 0.55], [0.5, F + 2.02, d.z + 0.55], [0.5, CEIL - 0.02, d.z + 0.55]], M.pole, 0.016, 0.1); if (!t.lite) straps(i, 0.5, F + 2.02, d.z - 0.3, d.z + 0.3, 0.3); }); }
  i.sides(() => { i.boxc(0.42, CEIL - 0.05, z0 + 0.1, 0.64, CEIL + 0.02, z1 - 0.1, vary(t.surf.ceil, { k: 0.92 }), 0.012); i.boxc(0.46, CEIL - 0.054, z0 + 0.15, 0.6, CEIL - 0.045, z1 - 0.15, M.lampW, 0.003); });
  i.boxc(-0.32, CEIL - 0.012, z0 + 0.1, 0.32, CEIL + 0.01, z1 - 0.1, inside(surf(0xd9dad8, 0.6, 0, { pat: Pat.Perf }), 0.5), 0.004);
  if (car === 1) i.sides(() => i.boxc(1.24, 2.88, -24.75, 1.31, 3.06, -23.81, M.dark, 0.012));
}

function build(color: string): RailModel {
  const acc = new THREE.Color(color), white = surf(0xdfe1e0, 0.32, 0.08), accent = surf(acc, 0.3, 0.05), sill = surf(0x41474c, 0.55, 0.1), band = surf(0x0e1012, 0.12), roof = surf(0x858c91, 0.6, 0.1);
  const rows = (cab: boolean): Row[] => [{ y0: SILL, y1: F - 0.015, s: cab ? accent : sill }, { y0: F - 0.015, y1: 1.58, s: white }, { y0: 1.58, y1: 1.79, s: accent }, { y0: 1.79, y1: TOP, s: band }, { y0: TOP, y1: 3.36, s: white }];
  return buildConsist({
    spec: V, sec: SEC, inn: INN, ceil: CEIL, cars: [[-52, -26.2, -48.6, -29.6], [-25.8, -0.2, -22.5, -3.5]], gap: 0.14, doorTop: TOP, leaf: { depth: 0.012, travel: 0.655, plug: 0.06, win: [F + 0.62, F + 1.93], margin: 0.085 }, wins: WINS, cabWin, split: -48.45,
    rowsCab: rows(true), rows: rows(false), band: 3, roof, rowsIn: [{ y0: F, y1: 1.79, s: inside(surf(0xb3b1a9, 0.6), 0.45) }, { y0: 1.79, y1: 3.19, s: inside(surf(0xe6e3da, 0.5), 0.5) }], nose: NOSE, screen: [[-0.8, 1.9], [0.8, 1.9], [0.76, 3.1], [-0.76, 3.1]], screenR: 0.07, sill: SILL,
    bogie: { r: 0.44, wb: 2.5, frameX: 1.02, bolster: 0.8 }, pass: { hw: 0.6, top: F + 2.0 }, cab: { z: -49.55, back: -50.25, desk: 1.98, wall: -48.4 }, accent, leafSkin: accent, floor: 0x5b5f66, panel: 0xd3c7b0, wall: 0xe6e3da,
    seats: { fabric: inside(surf(acc.clone().multiplyScalar(0.25).lerp(new THREE.Color(0x2a3342), 0.55), 0.92, 0, { pat: Pat.Fabric }), 0.5), shell: inside(surf(0x4c5259, 0.45), 0.5) }, fit, sign: { y: 2.99, z: -50.3 }, farLamp: [0.62, 1.36],
    roofFit(t, car) {
      const b = t.b; for (const z of car ? [-16.5, -9.0] : [-42.5, -34.5]) { b.at(0, 3.64, z, () => hvac(b, 1.8, 0.22, 3.0, { fans: 3 })); t.far.boxc(-0.9, 3.6, z - 1.5, 0.9, 3.86, z + 1.5, M.roofBox, 0, '-y'); } if (car === 0) duct(b, 0, 3.66, -31.5, -28.0, 1.2, 0.18);
      if (car === 1) { duct(b, -0.7, 3.56, -24.6, -19, 0.3, 0.14, M.roofDark); duct(b, 0.3, 3.68, -5.6, -1.2, 1.0, 0.15); if (!t.lite) { b.at(0, 3.7, -22.4, () => pantograph(b, 1.85, 1.1)); t.far.at(0, 3.7, -22.4, () => { const r = surf(0xa9382c, 0.5); t.far.tube([[0, 0.2, 0.42], [0, 0.95, -1.0]], 0.05, 4, r, { caps: false }); t.far.tube([[0, 0.95, -1.0], [0, 1.75, 0.3]], 0.05, 4, r, { caps: false }); t.far.box(0, 1.84, 0.34, 1.3, 0.04, 0.3, M.carbon); }); for (const x of [-0.45, 0.45]) b.tube([[x, 3.72, -20.9], [x, 3.86, -20.7], [x, 3.86, -18.4]] as V3[], 0.02, 5, M.copper, { bend: 0.1 }); } }
    },
    lamps(b, head) {
      b.sides(() => { const y = 1.36, k = 0.14; cluster(b, NOSE, [[0.44, y - 0.05], [0.8, y + 0.0], [0.86, y + 0.13], [0.42, y + 0.05]], [0, 1, 2].map((j) => ({ a: 0.5 + j * 0.085, y: y + 0.005 + j * k * 0.085, r: 0.038, s: head ? (j < 2 ? S.head : S.drl) : j < 2 ? S.tail : S.brake })), { pts: [[0.45, y + 0.032], [0.84, y + 0.105], [0.84, y + 0.118], [0.45, y + 0.044]] as V2[], s: head ? S.drl : S.tail }, 1.9); });
      decal(b, NOSE, Array.from({ length: 12 }, (_, j): V2 => [Math.cos(j * Math.PI / 6) * 0.045, 3.27 + Math.sin(j * Math.PI / 6) * 0.045]), 0, head ? S.head : S.tail, 0.012);
    },
  });
}
const PLAN = signPlan({
  front: { at: [0, 2.99, -50.3], w: 1.3, h: 0.19, curve: 0 }, side: { x: 1.325, y: 2.97, w: 0.9, h: 0.146, z: [-24.28, 24.28] },
  screens: [-47.3, -39, -32, -20, -13, -6, 6, 13, 20, 32, 39, 47.3].flatMap((z) => [{ at: [0, 3.22, z - 0.03] as V3, w: 0.84, face: 'front' as const }, { at: [0, 3.22, z + 0.03] as V3, w: 0.84, face: 'back' as const }]),
});
export function createTrain(o: VehicleOptions): Vehicle { return new RailVehicle('train', cached('train' + o.color, () => build(o.color)), PLAN, o); }
