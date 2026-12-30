/** Four-car metro with open gangways, sliding pocket doors and longitudinal seats. Our own neutral design, line colour on doors and front. */
import * as THREE from 'three';
import { VEHICLES } from '../../contracts';
import { inside, Pat, S, surf, type Vehicle, type VehicleOptions } from './base';
import { bodySection, vary, type V2 } from './rail/geo';
import { glassSurf, Nose, win, type Row, type Win } from './rail/shell';
import { bar, hvac, M, rail, screen, stopButton, straps } from './rail/parts';
import { buildConsist, cluster, type Tools } from './rail/consist';
import { cached, RailVehicle, signPlan, type RailModel } from './rail/rig';

const V = VEHICLES.metro, F = V.floor, SILL = 0.86, TOP = 3.13, CEIL = 3.3, H = Math.PI;
const SEC = bodySection([[1.37, SILL], [1.425, 0.98], [1.472, 1.3], [1.496, 1.75], [1.5, 2.2], [1.486, 2.75], [1.452, TOP], [1.41, 3.22]], 3.5, 2.7), INN = bodySection([[1.385, F], [1.4, 1.4], [1.405, 1.9], [1.39, 2.85], [1.35, 3.12]], CEIL, 3.4, 10);
const NOSE = new Nose(SEC, -43, { lean: [[SILL, 0.24], [1.0, 0.09], [1.4, 0], [1.86, 0.03], [2.6, 0.24], [TOP, 0.52], [3.22, 0.62]], leanTop: 1.35, depth: [[SILL, 0.5], [2, 0.54], [3.1, 0.52]], depthTop: 0.62, n: 3.3 });
const W0 = 1.92, W1 = 3.02, cabWin: Win = { pts: [[-42.05, W0], [-41.15, W0], [-41.15, W1], [-41.75, W1]], r: 0.09 };
const w = (a: number, b: number) => win(a, b, W0, W1, 0.12), WINS = [[w(-40.5, -38.98), w(-36.05, -33.45), w(-30.55, -28.25), w(-25.35, -22.35)], [w(-20.85, -17.48), w(-14.55, -12.15), w(-9.25, -6.85), w(-3.95, -0.75)]];

function fit(t: Tools, car: 0 | 1) {
  const { i, g } = t, z0 = car ? -21.2 : -40.7, z1 = car ? -0.4 : -22.0, D = t.door.map((d) => d.z), gaps = [[z0, D[0] - 0.7], [D[0] + 0.7, D[1] - 0.7], [D[1] + 0.7, D[2] - 0.7], [D[2] + 0.7, z1]], gl = glassSurf(0x2b3436, 0.2);
  for (const side of [1, -1]) gaps.forEach(([a, b], k) => {
    const x = side * 1.105, l = b - a, bay = side > 0 ? k === 2 : k === 1; // one open bay per side: prams, wheelchairs, and the traveller's window
    if (!bay) { const n = Math.floor((l - 0.42) / 0.475), m = (a + b) / 2; for (let j = 0; j < n; j++) t.seat(x, m + (j - (n - 1) / 2) * 0.475, side > 0 ? -H / 2 : H / 2, { leg: 'none', w: 0.465 }); i.boxc(side * 1.0, F + 0.2, m - n * 0.2375, side * 1.38, F + 0.36, m + n * 0.2375, t.surf.metal, 0.02, side > 0 ? '+x' : '-x'); for (const q of [-0.3, 0.3]) i.boxc(side * 1.12, F, m + q * l - 0.05, side * 1.38, F + 0.21, m + q * l + 0.05, t.surf.jamb); }
    else { i.at(0, 0, 0, () => { rail(i, [[side * 1.4, F + 0.98, a + 0.5], [side * 1.32, F + 0.98, a + 0.5], [side * 1.32, F + 0.98, b - 0.5], [side * 1.4, F + 0.98, b - 0.5]]); i.boxc(side * 1.33, F + 0.68, a + 0.6, side * 1.4, F + 0.88, b - 0.6, t.seats.fabric, 0.02); }); for (const q of [0.3, 0.7]) t.stand(side * 0.75, a + l * q, side * 0.9); }
    // draught screens at the doors
    for (const [z, on] of [[a + 0.13, k > 0], [b - 0.13, k < 3]] as const) if (on) { i.at(0, 0, 0, () => { if (side > 0) screen(i, g, 0.84, 1.4, F, z, 1.45, gl); else screen(i, g, -1.4, -0.84, F, z, 1.45, gl); }); bar(i, [side * 0.83, F, z], [side * 0.83, CEIL - 0.03, z], M.pole, 0.019); if (!t.lite) stopButton(i, side * 0.83, F + 1.1, z); }
    if (l > 3 && !bay) { const m = (a + b) / 2; rail(i, [[side * 0.86, F + 0.42, m], [side * 0.8, F + 0.62, m], [side * 0.72, F + 1.5, m], [side * 0.72, CEIL - 0.02, m]], M.pole, 0.017, 0.2); }
  });
  for (const z of D) { const Y = F + 1.3; bar(i, [0, F, z], [0, Y - 0.35, z]); for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.3, x = Math.cos(a) * 0.13, q = Math.sin(a) * 0.13; rail(i, [[0, Y - 0.37, z], [x, Y - 0.22, z + q], [x, Y + 0.45, z + q], [0, Y + 0.62, z]], M.pole, 0.015, 0.09, 7); } bar(i, [0, Y + 0.6, z], [0, CEIL, z]); t.stand(0.42, z - 0.3, 2); t.stand(-0.45, z + 0.35, 5); }
  i.sides(() => { rail(i, [[0.64, CEIL - 0.02, z0 + 0.25], [0.64, F + 2.03, z0 + 0.25], [0.64, F + 2.03, z1 - 0.25], [0.64, CEIL - 0.02, z1 - 0.25]], M.pole, 0.017, 0.12); for (const z of gaps.slice(1).map((q) => q[0])) bar(i, [0.64, F + 2.03, z + 0.7], [0.64, CEIL, z + 0.7]); for (const [a, b] of gaps) if (b - a > 2) straps(i, 0.64, F + 2.03, a + 0.5, b - 0.5, t.lite ? 0.95 : 0.5);
    // light line, air slots and the information strip over the doors
    i.boxc(0.74, CEIL - 0.055, z0 + 0.1, 0.94, CEIL + 0.02, z1 - 0.1, t.surf.metal, 0.012); i.boxc(0.77, CEIL - 0.06, z0 + 0.14, 0.91, CEIL - 0.05, z1 - 0.14, M.lampW, 0.003); i.boxc(0.4, CEIL - 0.012, z0 + 0.1, 0.5, CEIL + 0.01, z1 - 0.1, vary(t.surf.jamb, { k: 0.6 })); });
  i.boxc(-0.36, CEIL - 0.014, z0 + 0.1, 0.36, CEIL + 0.01, z1 - 0.1, inside(surf(0xd4d6d5, 0.6, 0, { pat: Pat.Perf }), 0.5), 0.004);
  if (car === 1) i.sides(() => i.boxc(1.3, 2.83, -19.6, 1.37, 3.0, -18.74, M.dark, 0.012));
}

function build(color: string): RailModel {
  const acc = new THREE.Color(color), steel = surf(0xbcc2c6, 0.36, 0.42, { pat: Pat.Brushed }), accent = surf(acc, 0.3, 0.05), sill = surf(0x3b4146, 0.55, 0.1), band = surf(0x0e1012, 0.12), roof = surf(0x9da3a7, 0.55, 0.15), light = surf(0xe6e8e8, 0.32, 0.1);
  const rows = (cab: boolean): Row[] => [{ y0: SILL, y1: F - 0.015, s: sill }, { y0: F - 0.015, y1: 1.84, s: cab ? accent : steel }, { y0: 1.84, y1: TOP, s: band }, { y0: TOP, y1: 3.22, s: cab ? accent : light }];
  return buildConsist({
    spec: V, sec: SEC, inn: INN, ceil: CEIL, cars: [[-43, -21.7, -39.5, -25.1], [-21.5, -0.1, -18.2, -3.4]], gap: 0.22, doorTop: TOP, leaf: { depth: 0.042, travel: 0.655, plug: 0, win: [F + 0.62, F + 1.93], margin: 0.085, thick: 0.034 }, wins: WINS, cabWin, split: -40.95,
    rowsCab: rows(true), rows: rows(false), band: 2, roof, rowsIn: [{ y0: F, y1: 1.84, s: inside(surf(0xaab2b6, 0.55), 0.45) }, { y0: 1.84, y1: 3.12, s: inside(surf(0xe3e4e1, 0.5), 0.5) }], nose: NOSE, screen: [[-0.82, 1.93], [0.82, 1.93], [0.8, 3.04], [-0.8, 3.04]], screenR: 0.06, sill: SILL,
    bogie: { r: 0.42, wb: 2.1, frameX: 1.04, bolster: 0.84 }, pass: { hw: 0.86, top: F + 2.0 }, cab: { z: -41.62, back: -42.15, desk: 1.86, wall: -40.82 }, accent, leafSkin: accent, floor: 0x565d64, panel: 0xd6d9d8, wall: 0xe3e4e1,
    seats: { fabric: inside(surf(acc.clone().multiplyScalar(0.3).lerp(new THREE.Color(0x20303c), 0.5), 0.92, 0, { pat: Pat.Fabric }), 0.5), shell: inside(surf(0x59616a, 0.45), 0.5) }, fit, sign: { y: 2.9, z: -42.52 }, farLamp: [0.6, 1.5],
    roofFit(t, car) { const c = car ? [-15.6, -6.0] : [-34.8, -27.6]; for (const z of c) { t.b.at(0, 3.45, z, () => hvac(t.b, 1.9, 0.16, 2.6, { fans: 3, body: roof })); t.far.boxc(-0.95, 3.4, z - 1.3, 0.95, 3.61, z + 1.3, roof, 0, '-y'); } for (const x of [-0.8, 0.8]) t.b.boxc(x - 0.05, 3.42, car ? -21 : -40.6, x + 0.05, 3.485, car ? -0.6 : -22.2, vary(roof, { k: 0.85 }), 0.01); },
    lamps(b, head) {
      b.sides((s) => { const y = 1.5; cluster(b, NOSE, [[0.36, y - 0.07], [0.76, y - 0.05], [0.79, y + 0.09], [0.34, y + 0.09]], [{ a: 0.43, y, r: 0.045, s: head ? S.head : S.tail }, { a: 0.52, y, r: 0.045, s: head ? S.head : S.brake }, { a: 0.6, y: y + 0.003, r: 0.032, s: head ? S.drl : S.reverse }], { pts: [[0.37, y + 0.062], [0.77, y + 0.068], [0.77, y + 0.08], [0.37, y + 0.074]] as V2[], s: head ? S.drl : S.tail }, 1.75); void s; });
    },
  });
}
const doorsS = V.doors.map((d) => d.z), PLAN = signPlan({
  front: { at: [0, 2.9, -42.52], w: 1.36, h: 0.2, curve: 0 }, side: { x: 1.38, y: 2.915, w: 0.84, h: 0.136, z: [-19.17, 19.17] },
  screens: [...doorsS.flatMap((z) => ([1, -1] as const).map((s) => ({ at: [s * 1.27, 3.2, z] as [number, number, number], w: 0.62, face: (s > 0 ? 'left' : 'right') as 'left', tilt: 0.45 }))), { at: [0, 3.12, -21.15], w: 0.8, face: 'back' }, { at: [0, 3.12, -0.45], w: 0.8, face: 'front' }, { at: [0, 3.12, 0.45], w: 0.8, face: 'back' }, { at: [0, 3.12, 21.15], w: 0.8, face: 'front' }],
});
export function createMetro(o: VehicleOptions): Vehicle { return new RailVehicle('metro', cached('metro' + o.color, () => build(o.color)), PLAN, o); }
