/**
 * Traffic: instanced generic cars, vans, trucks, two- and three-wheelers. One near and one far mesh per kind that is
 * actually used, all with one shared program. Buffers are filled in commit().
 */
import * as THREE from 'three';
import { G } from '../../core/env';
import { clamp, hash2 } from '../../core/math';
import type { StyleProfile } from '../../core/style';
import type { CarMix } from '../../world/life/traffic';
import { CLOTHES, Geo, Lamp, PAL_MAIN, PAL_PARS, Pat, S, SignAtlas, beamGeometry, beamMaterial, blobGeometry, blobMaterial, figure, paintPlate, plateSize, roundRect, surf, surfaceMaterial, type FigureColors, type Surf, type V2, type V3 } from './base';
import { ROOF_SIGN, buildCarBody, dress, roofSign, trafficWheel, type CarShape, type CarSurfs } from './carbody';

export const enum CarKind { Sedan, Hatchback, Suv, Taxi, Minibus, Van, Truck, Scooter, Rickshaw, Bicycle, Count }
/** Bounding sizes in metres, for spacing in the traffic simulation. */
export const CAR_SIZE: readonly { length: number; width: number; height: number; speed: number /* share of the speed limit it likes */ }[] = [
  { length: 4.56, width: 1.8, height: 1.45, speed: 1 }, { length: 4.0, width: 1.76, height: 1.48, speed: 1 }, { length: 4.5, width: 1.88, height: 1.68, speed: 1 }, { length: 4.56, width: 1.8, height: 1.6, speed: 1 }, { length: 5.9, width: 2.0, height: 2.35, speed: 0.95 },
  { length: 5.6, width: 2.0, height: 2.4, speed: 0.95 }, { length: 6.9, width: 2.25, height: 3.05, speed: 0.85 }, { length: 1.85, width: 0.72, height: 1.65, speed: 0.95 }, { length: 2.75, width: 1.32, height: 1.75, speed: 0.75 }, { length: 1.78, width: 0.62, height: 1.75, speed: 0.4 },
];

const NOSE: V2[] = [[0, 0.1], [0.15, 0.02], [0.45, 0], [0.78, 0.05], [1, 0.2]], TAIL: V2[] = [[0, 0.1], [0.2, 0.01], [0.5, 0], [0.86, 0.03], [1, 0.09]];
export const SHAPES: Record<'sedan' | 'hatch' | 'suv' | 'minibus' | 'van' | 'cab', CarShape> = {
  sedan: { L: 2.28, w: 0.9, sill: 0.23, belt: [[-2.28, 0.68], [-1.75, 0.79], [-1.0, 0.905], [0.3, 0.935], [1.5, 0.975], [2.28, 0.93]], bowF: [0.44, 3.1], bowR: [0.32, 3.6], nose: NOSE, tail: TAIL, axF: -1.37, axR: 1.34, R: 0.325, tyre: 0.21, bonnet: 0.055, boot: 0.025, roof: { y: 1.45, w: 0.575, crown: 0.03 }, st: [[-1.04, -0.3, 'p'], [-0.9, -0.2, 'g'], [0.1, 0.14, 'b'], [0.2, 0.22, 'g'], [1.06, 0.84, 'p'], [1.62, 1.04, 'p']], lampF: [0.55, 0.52, 0.74, 0.84], lampR: [0.58, 0.55, 0.84, 0.9], grille: [0.2, 0.44] },
  hatch: { L: 2.0, w: 0.88, sill: 0.23, belt: [[-2.0, 0.7], [-1.5, 0.82], [-0.95, 0.92], [0.3, 0.95], [1.4, 1.0], [2.0, 1.0]], bowF: [0.4, 2.9], bowR: [0.26, 3.6], nose: NOSE, tail: [[0, 0.09], [0.2, 0.01], [0.5, 0], [0.86, 0.02], [1, 0.05]], axF: -1.24, axR: 1.24, R: 0.31, tyre: 0.2, bonnet: 0.05, boot: 0.01, roof: { y: 1.48, w: 0.58, crown: 0.035 }, st: [[-1.0, -0.36, 'p'], [-0.87, -0.26, 'g'], [0.06, 0.1, 'b'], [0.16, 0.18, 'g'], [1.0, 0.94, 'p'], [1.8, 1.48, 'p']], rearGlass: [0.12, 0.86], lampF: [0.56, 0.54, 0.78, 0.88], lampR: [0.68, 0.6, 0.97, 0.97], grille: [0.18, 0.38] },
  suv: { L: 2.25, w: 0.94, sill: 0.31, belt: [[-2.25, 0.86], [-1.7, 0.98], [-0.95, 1.05], [0.4, 1.07], [1.6, 1.12], [2.25, 1.12]], bowF: [0.38, 3.6], bowR: [0.26, 4.2], nose: [[0, 0.09], [0.15, 0.02], [0.45, 0], [0.82, 0.03], [1, 0.14]], tail: [[0, 0.09], [0.2, 0.01], [0.5, 0], [0.86, 0.02], [1, 0.05]], axF: -1.33, axR: 1.33, R: 0.36, tyre: 0.23, bonnet: 0.06, boot: 0.01, roof: { y: 1.68, w: 0.64, crown: 0.03 }, st: [[-1.0, -0.42, 'p'], [-0.87, -0.32, 'g'], [0.12, 0.14, 'b'], [0.22, 0.22, 'g'], [1.08, 1.02, 'b'], [1.2, 1.12, 'g'], [1.72, 1.52, 'p'], [2.06, 1.74, 'p']], rearGlass: [0.12, 0.84], lampF: [0.58, 0.62, 0.8, 0.86], lampR: [0.7, 0.55, 0.96, 0.96], grille: [0.36, 0.7], cladding: true },
  minibus: { L: 2.95, w: 1.0, sill: 0.28, belt: [[-2.95, 0.92], [-2.5, 1.06], [-2.0, 1.16], [0, 1.18], [2.95, 1.18]], bowF: [0.4, 3.6], bowR: [0.2, 5], nose: [[0, 0.08], [0.15, 0.01], [0.45, 0], [0.8, 0.05], [1, 0.2]], tail: [[0, 0.06], [0.2, 0], [1, 0.02]], axF: -1.95, axR: 1.6, R: 0.34, tyre: 0.22, bonnet: 0.04, boot: 0.005, roof: { y: 2.34, w: 0.84, crown: 0.02 }, st: [[-2.42, -1.55, 'p'], [-2.26, -1.42, 'g'], [-1.32, -1.2, 'b'], [-1.2, -1.1, 'g'], [0.1, 0.12, 'b'], [0.2, 0.2, 'g'], [1.42, 1.42, 'b'], [1.52, 1.52, 'g'], [2.6, 2.56, 'p'], [2.86, 2.8, 'p']], rearGlass: [0.1, 0.7], lampF: [0.6, 0.6, 0.86, 0.95], lampR: [0.82, 0.45, 0.98, 0.98], grille: [0.3, 0.55] },
  van: { L: 2.8, w: 1.0, sill: 0.28, belt: [[-2.8, 0.92], [-2.35, 1.06], [-1.85, 1.16], [0, 1.18], [2.8, 1.18]], bowF: [0.4, 3.6], bowR: [0.18, 6], nose: [[0, 0.08], [0.15, 0.01], [0.45, 0], [0.8, 0.05], [1, 0.2]], tail: [[0, 0.06], [0.2, 0], [1, 0.02]], axF: -1.83, axR: 1.6, R: 0.34, tyre: 0.22, bonnet: 0.04, boot: 0.005, roof: { y: 2.38, w: 0.86, crown: 0.02 }, st: [[-2.28, -1.42, 'p'], [-2.12, -1.3, 'g'], [-1.15, -1.02, 'f'], [2.45, 2.42, 'f'], [2.71, 2.66, 'p']], rearGlass: [0.14, 0.62], lampF: [0.6, 0.6, 0.86, 0.95], lampR: [0.84, 0.4, 0.95, 0.95], grille: [0.3, 0.55] },
  cab: { L: 0.95, w: 1.04, sill: 0.42, belt: [[-0.95, 1.18], [0.95, 1.26]], bowF: [0.26, 4.2], bowR: [0.08, 8], nose: [[0, 0.06], [0.15, 0], [0.6, 0.01], [1, 0.07]], tail: [[0, 0], [1, 0.01]], axF: 0.0, axR: 99, R: 0.38, tyre: 0.24, bonnet: 0.01, boot: 0, roof: { y: 2.2, w: 0.9, crown: 0.02 }, st: [[-0.82, -0.6, 'p'], [-0.66, -0.48, 'g'], [0.42, 0.42, 'f'], [0.87, 0.85, 'p']], rearGlass: [0, 0], lampF: [0.6, 0.2, 0.36, 0.38], lampR: [0.7, 0.1, 0.12, 0.12], grille: [0.42, 0.68] },
};

const PAINT = (r = 0.3): Surf => surf(0xffffff, r, 0, { paint: true }), GLASS = surf(0x11181a, 0.06), TRIM = surf(0x111214, 0.3);
const skinPal: FigureColors = { skin: surf(0xffffff, 0.6, 0, { pat: Pat.Skin }), top: surf(0xffffff, 0.85, 0, { pat: Pat.Top }), bottom: surf(0xffffff, 0.85, 0, { pat: Pat.Bottom }), hair: surf(0xffffff, 0.75, 0, { pat: Pat.Hair }), shoes: surf(0x26221f, 0.6) };


function build(kind: CarKind, lod: 0 | 1, style: StyleProfile, left: boolean): THREE.BufferGeometry {
  const g = new Geo(left), P: CarSurfs = { paint: PAINT(), glass: lod ? GLASS : { ...GLASS, lamp: Lamp.None }, trim: TRIM }, near = lod === 1;
  switch (kind) {
    case CarKind.Sedan: case CarKind.Taxi: {
      const c = SHAPES.sedan; if (kind === CarKind.Taxi && style.taxi.accent !== style.taxi.body) { P.accent = surf(style.taxi.accent, 0.3); P.accentBand = [0.55, 0.66]; } const B = buildCarBody(g, c, P, { lod });
      if (near) dress(g, c, B, [-0.92, 0.17, 1.12], [0.03, 0.98], { mirrorZ: -0.82 }); if (kind === CarKind.Taxi) near ? roofSign(g, c.roof.y - 0.004, 0.12) : g.box(0.54, 0.13, 0.12, surf(0xfff4d8, 0.4, 0, { lamp: Lamp.Sign }), 0, [0, c.roof.y + 0.06, 0.12]); break;
    }
    case CarKind.Hatchback: { const B = buildCarBody(g, SHAPES.hatch, P, { lod, rimStyle: 'steel' }); if (near) dress(g, SHAPES.hatch, B, [-0.86, 0.12, 1.0], [0, 0.88], { mirrorZ: -0.78 }); break; }
    case CarKind.Suv: { const c = SHAPES.suv, B = buildCarBody(g, c, P, { lod }); if (near) { dress(g, c, B, [-0.88, 0.18, 1.1], [0.04, 0.96], { mirrorZ: -0.78 }); for (const s of [-1, 1]) g.tube([[s * 0.55, 1.655, -0.25], [s * 0.56, 1.7, -0.15], [s * 0.56, 1.7, 1.35], [s * 0.55, 1.65, 1.45]], 0.014, 4, S.alu); } break; }
    case CarKind.Minibus: { const c = SHAPES.minibus, B = buildCarBody(g, c, P, { lod, rimStyle: 'steel' }); if (near) { dress(g, c, B, [-2.2, -1.22, 0.14], [-1.4, 0.0], { mirrorZ: -2.12 }); g.box(1.1, 0.12, 1.5, surf(0xffffff, 0.4, 0, { paint: true }), 0.05, [0, 2.36, 0.6]); } break; }
    case CarKind.Van: { const c = SHAPES.van, B = buildCarBody(g, c, P, { lod, rimStyle: 'steel' }); if (near) { dress(g, c, B, [-2.05, -1.08, 0.3], [-1.25, 0.18], { mirrorZ: -1.98 }); const seam = surf(0x15171a, 0.8); for (const s of [1, -1]) { for (const z of [-1.08, 0.3]) g.grid(1, 3, (u, v) => B.glassSide(s, z + u * 0.01, z + u * 0.01, v * 0.93, 0.003), seam, { face: [s, 0, 0] }); g.grid(4, 1, (u, v) => B.side(s, -1.0 + u * 3.3, 0.52 + v * 0.05, 0.004), surf(0x3a3d41, 0.7), { face: [s, 0, 0] }); } g.grid(1, 4, (u, v) => { const p = v < 0.5 ? B.end(false, (u - 0.5) * 0.01, v * 2, 0.004) : B.screen(false, (u - 0.5) * 0.01, v * 2 - 1, 0.006); return p; }, seam, { face: [0, 0, 1] }); } break; }
    case CarKind.Truck: {
      const c = SHAPES.cab; g.at(0, 0, -2.45, () => { const B = buildCarBody(g, c, P, { lod, rimStyle: 'steel' }); if (near) { dress(g, c, B, [-0.62, 0.5], [0.36], { mirrorZ: -0.7 }); } });
      const box = surf(0xe8e6df, 0.45), rib = surf(0x9a9ea2, 0.4, 0.5); g.box(2.2, 2.25, 4.75, box, near ? 0.03 : 0, [0, 1.92, 1.0]); if (near) { for (const s of [-1, 1]) { g.box(0.05, 0.08, 4.79, rib, 0.01, [s * 1.09, 0.82, 1.0]); g.box(0.05, 0.05, 4.79, rib, 0.01, [s * 1.09, 3.03, 1.0]); g.box(0.01, 0.42, 4.4, surf(0xffffff, 0.4, 0, { paint: true }), 0, [s * 1.102, 1.9, 1.0]); g.box(0.05, 2.25, 0.05, rib, 0.01, [s * 1.09, 1.92, 3.36]); g.box(0.04, 2.1, 0.03, rib, 0, [s * 0.04, 1.92, 3.385]); for (const y of [1.2, 2.5]) g.box(0.08, 0.1, 0.03, rib, 0, [s * 1.0, y, 3.385]); } g.box(1.9, 0.16, 0.1, S.blackMatt, 0.02, [0, 0.52, 3.2]); g.box(0.5, 0.42, 1.0, S.darkSteel, 0.05, [0.72, 0.62, -0.1]); g.box(0.4, 0.4, 0.7, S.blackMatt, 0.05, [-0.78, 0.6, -0.2]); }
      g.box(0.8, 0.22, 5.2, S.under, 0, [0, 0.66, 0.6]); for (const s of [-1, 1]) { g.box(0.16, 0.12, 0.05, S.tail, 0.01, [s * 0.84, 0.66, 3.24]); g.box(0.09, 0.12, 0.05, s > 0 ? S.indR : S.indL, 0.01, [s * 0.7, 0.66, 3.24]); g.wheel = [0.38, 1.75, 1]; g.at(s * 0.93, 0.38, 1.75, () => trafficWheel(g, 0.38, 0.3, 0.24, lod, 'steel'), s < 0 ? Math.PI : 0); g.wheel = [0, 0, 0]; if (near) g.box(0.34, 0.02, 1.0, S.blackMatt, 0, [s * 0.93, 0.79, 1.75]); } break;
    }
    case CarKind.Scooter: scooter(g, lod); break;
    case CarKind.Rickshaw: rickshaw(g, lod); break;
    case CarKind.Bicycle: bicycle(g, lod); break;
    default: break;
  }
  return g.build({ wheels: true });
}

function spokeWheel(g: Geo, R: number, w: number, z: number, lod: number, flag: number, rim: number) { g.wheel = [R, z, flag]; g.at(0, R, z, () => { if (lod) { const sg = 12; g.with(new THREE.Matrix4().makeRotationZ(-Math.PI / 2), () => { g.lathe([[rim, -w / 2], [R - 0.01, -w / 2], [R, 0], [R - 0.01, w / 2], [rim, w / 2], [rim, -w / 2]], sg, S.tyre, { crease: 60 }); if (R - rim > 0.06) { g.lathe([[rim, w * 0.3], [0.03, w * 0.42]], 8, S.rim); g.lathe([[0.03, -w * 0.42], [rim, -w * 0.3]], 8, S.rim); } }); if (R - rim <= 0.06) for (let i = 0; i < 6; i++) g.box(0.004, rim * 2, 0.004, S.alu, 0, [0, 0, 0]) } else g.box(w, R * 1.8, R * 1.8, S.tyre, 0); }); g.wheel = [0, 0, 0]; }

function scooter(g: Geo, lod: number) {
  const p = PAINT(); spokeWheel(g, 0.235, 0.11, -0.64, lod, 2, 0.14); spokeWheel(g, 0.235, 0.12, 0.62, lod, 1, 0.14);
  if (lod) {
    g.tube([[0, 0.24, -0.64], [0, 0.55, -0.56], [0, 1.0, -0.44]], [0.035, 0.03, 0.028], 6, S.darkSteel); g.at(0, 0.44, -0.64, () => g.box(0.13, 0.05, 0.34, p, 0.03), 0, -0.08);
    g.at(0, 0.62, -0.44, () => g.pad(roundRect(-0.19, -0.3, 0.19, 0.34, [0.13, 0.13, 0.09, 0.09], 3), -0.05, 0.02, 0.035, p, { back: true, bulge: 0.03 }), Math.PI, -0.22); // leg shield
    g.box(0.34, 0.06, 0.46, S.blackMatt, 0.02, [0, 0.3, -0.12]); g.at(0, 0.5, 0.44, () => g.pad(roundRect(-0.42, -0.16, 0.36, 0.16, [0.12, 0.08, 0.06, 0.12], 3), -0.15, 0.15, 0.05, p, { back: true }), Math.PI / 2); g.at(0, 0.72, 0.36, () => g.pad(roundRect(-0.14, -0.36, 0.14, 0.36, 0.1, 3), -0.05, 0.05, 0.035, surf(0x232020, 0.7)), 0, -Math.PI / 2 - 0.03);
    g.tube([[-0.33, 1.02, -0.32], [-0.12, 1.04, -0.42], [0.12, 1.04, -0.42], [0.33, 1.02, -0.32]], 0.014, 5, S.blackMatt); g.at(0, 1.03, -0.4, () => g.pad([[-0.13, -0.04], [0.13, -0.04], [0.16, 0.03], [0.09, 0.075], [-0.09, 0.075], [-0.16, 0.03]], -0.05, 0.05, 0.025, S.blackMatt, { back: true }), Math.PI, 0.3); g.at(0, 0.84, -0.475, () => { g.pad([[0, -0.09], [0.1, 0.0], [0.13, 0.07], [-0.13, 0.07], [-0.1, 0.0]], 0, 0.022, 0.008, S.gloss); for (const s of [-1, 1]) g.at(s * 0.055, 0.025, 0.022, () => g.pad(roundRect(-0.045, -0.02, 0.045, 0.02, 0.012, 2), 0, 0.005, 0.002, S.head)); g.at(0, -0.02, 0.022, () => g.pad(roundRect(-0.06, -0.006, 0.06, 0.006, 0, 0), 0, 0.004, 0, S.drl)); }, Math.PI, -0.18);
    for (const s of [-1, 1]) { g.tube([[s * 0.22, 1.04, -0.38], [s * 0.29, 1.17, -0.4]], 0.006, 4, S.blackMatt); g.box(0.1, 0.065, 0.02, S.blackMatt, 0.01, [s * 0.32, 1.19, -0.4]); g.box(0.05, 0.03, 0.03, s > 0 ? S.indR : S.indL, 0.008, [s * 0.17, 0.8, -0.44]); }
    g.box(0.18, 0.055, 0.03, S.tail, 0.01, [0, 0.62, 0.81]); g.box(0.17, 0.12, 0.008, surf(0xeceef0, 0.5), 0, [0, 0.46, 0.84]); g.box(0.34, 0.3, 0.32, surf(0x2a2c2f, 0.5), 0.05, [0, 0.94, 0.78]); g.tube([[0.12, 0.26, 0.35], [0.15, 0.3, 0.8]], [0.03, 0.045], 6, S.darkSteel, { caps: true });
  } else { g.box(0.3, 0.5, 0.75, p, 0, [0, 0.5, 0.35]); g.box(0.34, 0.6, 0.12, p, 0, [0, 0.65, -0.42]); }
  figure(g, 'scooter', { inside: false, lod: lod ? 1 : 2, seat: 0.76, lean: 0.06, hands: [[-0.31, 1.05, -0.33], [0.31, 1.05, -0.33]], feet: [[-0.12, 0.38, -0.2], [0.12, 0.38, -0.2]], colors: skinPal, helmet: surf(0xe4e2dc, 0.25) })
}

function bicycle(g: Geo, lod: number) {
  const p = PAINT(0.3), R = 0.34, zf = -0.54, zr = 0.52, bb: V3 = [0, 0.29, 0.08]; spokeWheel(g, R, 0.034, zf, lod, 2, R - 0.035); spokeWheel(g, R, 0.034, zr, lod, 1, R - 0.035); const seatT: V3 = [0, 0.86, 0.26], head: V3 = [0, 0.82, -0.36], headL: V3 = [0, 0.68, -0.4], k = lod ? 5 : 3;
  g.tube([bb, seatT], 0.017, k, p); g.tube([headL, bb], 0.02, k, p); g.tube([[0, 0.8, 0.24], head], 0.017, k, p);
  if (lod) { g.tube([headL, head, [0, 0.98, -0.33]], 0.02, 5, p); for (const s of [-1, 1]) { g.tube([[s * 0.03, 0.66, -0.41], [s * 0.05, R, zf]], 0.011, 4, p); g.tube([[s * 0.02, 0.78, 0.23], [s * 0.05, R, zr]], 0.009, 4, p); g.tube([[s * 0.03, 0.29, 0.08], [s * 0.05, R, zr]], 0.01, 4, p); } g.tube([[-0.29, 1.0, -0.2], [-0.24, 1.02, -0.33], [0.24, 1.02, -0.33], [0.29, 1.0, -0.2]], 0.012, 5, S.blackMatt, { bend: 0.05, steps: 2 }); g.pad(roundRect(-0.07, -0.13, 0.07, 0.13, 0.05, 2), 0, 0.01, 0, S.under); g.at(0, 0.89, 0.28, () => g.box(0.15, 0.06, 0.26, S.blackMatt, 0.028)); g.at(0.05, bb[1], bb[2], () => g.at(0, 0, 0, () => g.cyl(0.09, 0.008, 12, S.darkSteel, 0), 0, 0, -Math.PI / 2)); g.box(0.05, 0.05, 0.04, S.head, 0.012, [0, 0.88, -0.44]); g.box(0.05, 0.05, 0.03, S.tail, 0.01, [0, 0.72, 0.34]); for (const z of [zf, zr]) g.grid(6, 1, (u, v) => { const a = lerpA(0.15, Math.PI - 0.55, u); return [(v - 0.5) * 0.05, R + Math.sin(a) * (R + 0.02), z + Math.cos(a) * (R + 0.02)]; }, S.blackMatt, { face: [0, 1, 0] });
    // cranks turn with the wheels, the legs follow (shader, wheel flags 3 and 4)
    g.wheel = [bb[1], bb[2], 3]; for (const s of [-1, 1]) { g.tube([[s * 0.075, bb[1], bb[2]], [s * 0.09, bb[1] + s * 0.17, bb[2]]], 0.01, 4, S.darkSteel); g.box(0.09, 0.02, 0.07, S.blackMatt, 0, [s * 0.13, bb[1] + s * 0.17, bb[2]]); } g.wheel = [0, 0, 0]; }
  const f = { inside: false, lod: lod ? 1 : 2, seat: 0.8, lean: 0.36, hands: [[-0.27, 1.04, -0.22], [0.27, 1.04, -0.22]] as [V3, V3], feet: [[-0.12, 0.37, 0.12], [0.12, 0.37, 0.12]] as [V3, V3], colors: skinPal, helmet: surf(0x3a3d42, 0.4) }; g.at(0, 0, 0.24, () => figure(g, 'bike', { ...f, feet: [[-0.12, 0.34, -0.14], [0.12, 0.34, -0.14]], hands: [[-0.27, 1.04, -0.46], [0.27, 1.04, -0.46]], only: 'body' })); g.wheel = [bb[1], bb[2], 4]; g.at(0, 0, 0.24, () => figure(g, 'bike', { ...f, feet: [[-0.12, 0.34, -0.2], [0.12, 0.34, -0.2]], only: 'legs' })); g.wheel = [0, 0, 0];
}
const lerpA = (a: number, b: number, t: number) => a + (b - a) * t;

function rickshaw(g: Geo, lod: number) {
  const p = PAINT(0.35), canvas = surf(0xe8b93a, 0.75), dark = surf(0x2a2b2d, 0.7), steel = S.alu, seat = surf(0x3a2f2c, 0.6); const hw = 0.62;
  // tub: loft of rounded sections from the nose to the tail
  const sec: [number, number, number, number][] = [[-1.35, 0.002, 0.48, 0.7], [-1.33, 0.12, 0.42, 0.76], [-1.26, 0.25, 0.36, 0.86], [-1.05, 0.4, 0.3, 0.98], [-0.78, 0.53, 0.28, 1.0], [-0.6, 0.6, 0.27, 0.62], [-0.2, hw, 0.27, 0.44], [0.2, hw, 0.27, 0.44], [0.32, hw, 0.27, 0.86], [1.1, hw, 0.27, 0.9], [1.28, hw * 0.96, 0.32, 0.88]];
  for (const s of [1, -1]) g.grid(0, lod ? 5 : 2, (u, v) => { const [z, w, y0, y1] = sec[Math.round(u * (sec.length - 1))]; return [s * w * (0.94 + 0.06 * Math.sin(v * Math.PI)), y0 + (y1 - y0) * v, z]; }, p, { us: sec.map((_, i) => i / (sec.length - 1)), face: [s, 0, 0] });
  g.grid(2, 0, (u, v) => { const [z, w, , y1] = sec[Math.round(v * 4)]; return [(u * 2 - 1) * w * 0.94, y1 + 0.02 * Math.sin(u * Math.PI), z]; }, p, { vs: [0, 0.25, 0.5, 0.75, 1], face: [0, 1, -0.2] }); g.plate(roundRect(-0.6, 0.32, 0.6, 0.9, 0.05, 2), [], (x, y) => [x, y, 1.28], [0, 0, 1], p);
  g.quad([-hw, 0.3, 1.25], [hw, 0.3, 1.25], [hw * 0.8, 0.3, -1.0], [-hw * 0.8, 0.3, -1.0], dark); 
  // canopy on hoops
  const ro: [number, number, number][] = [[-0.62, 0.56, 1.56], [-0.5, 0.58, 1.68], [0.3, 0.6, 1.74], [1.0, 0.6, 1.7], [1.22, 0.6, 1.55], [1.29, 0.6, 1.2], [1.3, 0.6, 0.88]];
  g.grid(lod ? 6 : 2, 0, (u, v) => { const [z, w, y] = ro[Math.round(v * (ro.length - 1))], a = u * 2 - 1; return [a * w, y - 0.16 * Math.abs(a) ** 4, z]; }, canvas, { vs: ro.map((_, i) => i / (ro.length - 1)), face: [0, 1, 0.3] }); if (lod) g.grid(4, 0, (u, v) => { const [z, w, y] = ro[Math.round(v * 5)], a = u * 2 - 1; return [a * w * 0.98, y - 0.03 - 0.16 * Math.abs(a) ** 4, z]; }, dark, { vs: [0, 1, 2, 3, 4, 5].map((i) => i / 5), face: [0, -1, -0.3] });
  for (const s of [1, -1]) { g.grid(2, 1, (u, v) => { const a = ([[0.62, 1.55], [1.05, 1.53], [1.28, 1.2]] as V2[])[Math.round(u * 2)], b = ([[0.62, 0.86], [1.05, 0.88], [1.28, 0.88]] as V2[])[Math.round(u * 2)]; return [s * 0.6, b[1] + (a[1] - b[1]) * v, a[0] + (b[0] - a[0]) * (1 - v)]; }, canvas, { face: [s, 0, 0] }); g.tube([[s * 0.5, 0.98, -0.8], [s * 0.56, 1.5, -0.62]], 0.018, lod ? 6 : 3, dark); g.tube([[s * 0.6, 0.44, 0.24], [s * 0.6, 1.56, 0.24]], 0.016, lod ? 6 : 3, steel); if (lod) { g.box(0.09, 0.12, 0.03, dark, 0.01, [s * 0.7, 1.12, -0.72]); g.tube([[s * 0.52, 1.05, -0.76], [s * 0.7, 1.12, -0.74]], 0.008, 4, dark); g.box(0.09, 0.06, 0.03, s > 0 ? S.indR : S.indL, 0.01, [s * 0.44, 0.78, -1.1]); g.box(0.12, 0.09, 0.03, S.tail, 0.01, [s * 0.48, 0.62, 1.29]); g.box(0.06, 0.09, 0.03, s > 0 ? S.indR : S.indL, 0.01, [s * 0.36, 0.62, 1.29]); } }
  g.grid(2, 1, (u, v) => { const a = u * 2 - 1; return [a * lerpA(0.49, 0.55, v), lerpA(1.0, 1.52, v), lerpA(-0.82, -0.64, v) - 0.06 * (1 - a * a)]; }, GLASS, { face: [0, 0, -1] }); if (lod) g.tube([[0, 1.03, -0.9], [-0.2, 1.3, -0.79]], 0.007, 3, S.blackMatt);
  if (lod) { g.at(0, 0.74, -1.33, () => { g.at(0, 0, 0, () => { g.cyl(0.085, 0.05, 12, S.chrome, 0.012); g.at(0, 0.05, 0, () => g.ball([0, 0, 0], [0.068, 0.02, 0.068], 10, S.head, { v0: 0.5, rows: 2 })); }, 0, -Math.PI / 2); }); g.box(1.12, 0.1, 0.44, seat, 0.04, [0, 0.62, 0.72]); g.box(1.12, 0.46, 0.1, seat, 0.04, [0, 0.9, 0.98]); g.box(0.5, 0.09, 0.32, seat, 0.03, [0, 0.62, -0.02]); g.tube([[-0.24, 0.98, -0.52], [0, 1.0, -0.6], [0.24, 0.98, -0.52]], 0.014, 5, S.blackMatt); g.box(0.26, 0.14, 0.01, surf(0xeceef0, 0.5), 0, [0, 0.46, 1.29]); g.box(0.3, 0.3, 0.35, surf(0x2c2e31, 0.6), 0.03, [0.2, 0.5, 1.12]); }
  spokeWheel(g, 0.22, 0.1, -1.02, lod, 2, 0.13); for (const s of [-1, 1]) { g.at(s * 0.52, 0, 0, () => spokeWheel(g, 0.22, 0.11, 0.86, lod, 1, 0.13)); if (lod) g.grid(5, 1, (u, v) => { const a = lerpA(0, Math.PI, u); return [s * (0.6 - v * 0.2), 0.24 + Math.sin(a) * 0.27, 0.86 + Math.cos(a) * 0.29]; }, S.under, { face: [0, -1, 0] }); }
  g.at(0, 0, 0.02, () => figure(g, 'scooter', { inside: false, lod: lod ? 1 : 2, seat: 0.64, lean: 0, hands: [[-0.23, 0.99, -0.54], [0.23, 0.99, -0.54]], feet: [[-0.14, 0.34, -0.45], [0.14, 0.34, -0.45]], colors: skinPal }));
}

// ---------------------------------------------------------------------------------------
const INST_PARS = PAL_PARS + /* glsl */`attribute vec3 aWheel; attribute vec3 iPaint; attribute vec4 iState; flat varying vec4 vState;
vec2 rot2( vec2 p, float a ){ float c = cos( a ), s = sin( a ); return vec2( p.x * c - p.y * s, p.x * s + p.y * c ); }`;
const INST_NORMAL = /* glsl */`if ( aWheel.z > 0.5 && aWheel.z < 2.5 ) { float a = - iState.x / aWheel.x; objectNormal.yz = rot2( objectNormal.yz, a ); if ( aWheel.z > 1.5 ) objectNormal.xz = rot2( objectNormal.xz, iState.w ); }`;
const INST_MAIN = PAL_MAIN + /* glsl */`vState = iState; if ( ( vCode & 64 ) != 0 ) vColor.rgb *= iPaint;
if ( aWheel.z > 0.5 ) { vec2 c = aWheel.xy;
  if ( aWheel.z < 2.5 ) { float a = - iState.x / aWheel.x; transformed.yz = c + rot2( transformed.yz - c, a ); if ( aWheel.z > 1.5 ) { vec2 k = vec2( abs( position.x ) > 0.4 ? sign( position.x ) * 0.79 : 0.0, c.y ); transformed.xz = k + rot2( transformed.xz - k, iState.w ); } }
  else { float a = - iState.x * 1.15; if ( aWheel.z < 3.5 ) transformed.yz = c + rot2( transformed.yz - c, a ); else { float w = clamp( ( 0.86 - transformed.y ) / 0.5, 0.0, 1.0 ), k = sign( position.x ); transformed.yz += w * 0.17 * k * vec2( cos( a ), sin( a ) ) * vec2( 1.0, w ); } } }`;
const LAMPS = /* glsl */`flat varying vec4 vState; float trafficLamp( int id ){ float n = gEnv.y, b = vState.y, bl = step( fract( gEnv.x * 1.25 ), 0.55 );
  if ( id == 1 ) return mix( 0.02, 5.5, n ); if ( id == 2 ) return mix( 0.9, 2.2, n ); if ( id == 3 ) return mix( 0.1, 0.95, n ) + b * 1.1; if ( id == 4 ) return 0.05 + b * 2.4;
  if ( id == 5 ) return 0.03 + step( vState.z, -0.5 ) * bl * 1.9; if ( id == 6 ) return 0.03 + step( 0.5, vState.z ) * bl * 1.9; if ( id == 11 ) return mix( 0.03, 1.1, n ); if ( id == 13 ) return mix( 0.25, 1.5, n ); if ( id == 14 ) return 25.0 * n; return 0.0; }`;

/** factory finish, most common first; index with any integer */
export const CAR_COLORS = [0xe9e8e4, 0xb9bdc0, 0x5a5f64, 0x26282b, 0x7d8287, 0xe9e8e4, 0x35567d, 0x9c2f2a, 0xb9bdc0, 0x26282b, 0x6b7f8c, 0xc9b99a, 0x2f5f56, 0x7a2f3a, 0xd88a3a];
const SCOOT = [0xb5352c, 0x2d6f8e, 0xe9e4d6, 0x2a2c30, 0x6f8f76, 0xd9a13a, 0x8a9094], RICK = [0x1f7a4c, 0x1f7a4c, 0x2563a8, 0x1f7a4c, 0xb5352c], BOXY = [0xefeee9, 0xefeee9, 0xc9ccd0, 0x3d5a7d, 0xefeee9, 0xb0443a, 0x4f7a6a];
const RADIUS = [0.325, 0.31, 0.36, 0.325, 0.34, 0.34, 0.38, 0.235, 0.22, 0.34];

interface Slot { mesh: THREE.InstancedMesh; paint: THREE.InstancedBufferAttribute; state: THREE.InstancedBufferAttribute; pal: THREE.InstancedBufferAttribute; n: number }
export class TrafficCars {
  readonly object = new THREE.Group();
  /** number of vehicles drawn; slots 0..count-1 */
  count = 0;
  /** metres beyond which the coarse model is used, and beyond which nothing is drawn */
  nearDistance = 55; maxDistance = 900;
  private pos: Float32Array; private ang: Float32Array; private info: Int32Array; private st: Float32Array; private slots = new Map<number, Slot>(); private geos = new Map<number, THREE.BufferGeometry>();
  private mat: THREE.MeshStandardMaterial; private beam: THREE.InstancedMesh; private blob: THREE.InstancedMesh; private sign: SignAtlas; private signMesh: THREE.InstancedMesh; private plates: THREE.InstancedMesh[];
  private eye = new THREE.Vector3(); private seen = false;
  private m = new THREE.Matrix4(); private m2 = new THREE.Matrix4(); private e = new THREE.Euler(); private c = new THREE.Color(); private paintCache = new Map<number, V3>();
  constructor(readonly max: number, private style: StyleProfile, private left: boolean) {
    this.pos = new Float32Array(max * 3); this.ang = new Float32Array(max * 2); this.info = new Int32Array(max * 2); this.st = new Float32Array(max * 4);
    this.mat = surfaceMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, shadowSide: THREE.DoubleSide }), { key: 'traffic', uniforms: { uCabin: { value: new THREE.Color(0, 0, 0) }, uAccent: { value: new THREE.Color(style.taxi.accent) }, uSweep: { value: new THREE.Vector4() }, uRear: { value: new THREE.Color() } }, vertexPars: INST_PARS, normal: INST_NORMAL, vertex: INST_MAIN, fragmentPars: '', lamps: 'trafficLamp( sid )' });
    const base = this.mat.onBeforeCompile; this.mat.onBeforeCompile = (s, r) => { base.call(this.mat, s, r); s.fragmentShader = s.fragmentShader.replace('float sHash(', `${LAMPS}\nfloat sHash(`); };
    const quad = (geo: THREE.BufferGeometry, mat: THREE.Material, order: number, cap = max) => { const im = new THREE.InstancedMesh(geo, mat, cap); im.frustumCulled = false; im.count = 0; im.renderOrder = order; this.object.add(im); return im; };
    this.blob = quad(blobGeometry(1, 1), blobMaterial(), 0); this.beam = quad(beamGeometry(0, 0.9, 10), beamMaterial(), 1);
    // roof sign text and plates share one atlas
    const [pw, ph] = plateSize(style), K = (this.sign = new SignAtlas(256, 256, { taxi: { x: 0, y: 0, w: 160, h: 34, led: false }, ...Object.fromEntries([0, 1, 2, 3].map((k) => [`plate${k}`, { x: pw > 0.4 ? 0 : (k & 1) * 128, y: 38 + (pw > 0.4 ? k * 40 : (k >> 1) * 66), w: pw > 0.4 ? 160 : 124, h: Math.round((pw > 0.4 ? 160 : 124) * ph / pw), led: false }])) }, false));
    K.paint('taxi', (c, w, h, f) => { c.fillStyle = '#fff3d6'; c.fillRect(0, 0, w, h); c.fillStyle = '#16181b'; c.font = f(h * 0.86, 800); c.textAlign = 'center'; c.textBaseline = 'middle'; SignAtlas.fit(c, style.taxiWord, w / 2, h * 0.56, w * 0.94); }); for (let k = 0; k < 4; k++) paintPlate(K, `plate${k}`, style, 5 + k * 17);
    const R = ROOF_SIGN, y = SHAPES.sedan.roof.y - 0.004 + R.y; K.quad('taxi', [0, y, 0.12 - R.z - 0.001], R.w, R.h, 'front'); K.quad('taxi', [0, y, 0.12 + R.z + 0.001], R.w, R.h, 'back'); this.signMesh = quad(K.build(), K.material, 0);
    this.plates = [0, 1, 2, 3].map((k) => { K.quad(`plate${k}`, [0, 0, 0], pw, ph, 'front'); return quad(K.build(), K.material, 0, max * 2); });
    this.object.name = 'traffic-cars';
    this.blob.onBeforeRender = (_r, _s, cam) => { cam.getWorldPosition(this.eye); this.object.worldToLocal(this.eye); this.seen = true; };
  }
  /**
   * x,y,z = road surface under the centre; heading as everywhere; pitch > 0 climbs. wheelSpin = metres rolled so far (the arc length works).
   * colorIndex = any stable integer. Optional: indicator -1 | 0 | 1, steer angle (radians, > 0 right).
   */
  set(i: number, x: number, y: number, z: number, heading: number, pitch: number, kind: CarKind, colorIndex: number, braking: boolean, wheelSpin: number, indicator = 0, steer = 0): void {
    if (i < 0 || i >= this.max) return; const p = this.pos, s = this.st; p[i * 3] = x; p[i * 3 + 1] = y; p[i * 3 + 2] = z; this.ang[i * 2] = heading; this.ang[i * 2 + 1] = pitch; this.info[i * 2] = kind; this.info[i * 2 + 1] = colorIndex; const loop = Math.PI * 2 * (RADIUS[kind] ?? 0.33) * 23; s[i * 4] = kind === CarKind.Bicycle ? wheelSpin % (Math.PI * 2 * 0.34 * 1000) : wheelSpin % loop; s[i * 4 + 1] = braking ? 1 : 0; s[i * 4 + 2] = indicator; s[i * 4 + 3] = steer; if (i >= this.count) this.count = i + 1;
  }
  private slot(kind: number, far: boolean, n: number): Slot {
    const key = kind * 2 + (far ? 1 : 0); let s = this.slots.get(key); if (s && s.mesh.instanceMatrix.count >= n) return s;
    let g = this.geos.get(key); if (!g) { g = build(kind, far ? 0 : 1, this.style, this.left); this.geos.set(key, g); }
    if (s) { this.object.remove(s.mesh); s.mesh.dispose(); s.mesh.geometry.dispose(); } const cap = Math.min(this.max, Math.max(8, n * 2)), h = new THREE.BufferGeometry(); h.index = g.index; for (const k of Object.keys(g.attributes)) h.setAttribute(k, g.attributes[k]); h.boundingSphere = g.boundingSphere;
    const at = (name: string, k: number) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * k), k); a.setUsage(THREE.DynamicDrawUsage); h.setAttribute(name, a); return a; }, paint = at('iPaint', 3), state = at('iState', 4), pal = at('iPal', 4), mesh = new THREE.InstancedMesh(h, this.mat, cap); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.castShadow = !far; mesh.receiveShadow = true; this.object.add(mesh); s = { mesh, paint, state, pal, n: 0 }; this.slots.set(key, s); return s;
  }
  private paintOf(kind: number, ci: number): V3 {
    const k = Math.abs(ci), hex = kind === CarKind.Taxi ? this.style.taxi.body : kind === CarKind.Scooter || kind === CarKind.Bicycle ? SCOOT[k % SCOOT.length] : kind === CarKind.Rickshaw ? RICK[k % RICK.length] : kind === CarKind.Van || kind === CarKind.Minibus || kind === CarKind.Truck ? BOXY[k % BOXY.length] : CAR_COLORS[k % CAR_COLORS.length];
    let v = this.paintCache.get(hex); if (!v) { this.c.set(hex); v = [this.c.r, this.c.g, this.c.b]; this.paintCache.set(hex, v); } return v;
  }
  /** Fills the instance buffers. `eye` = camera position for the level of detail; by default where the last frame was seen from. */
  commit(eye: { x: number; y: number; z: number } | undefined = this.seen ? this.eye : undefined): void {
    const N = Math.min(this.count, this.max), lv = new Uint8Array(N), need = new Map<number, number>(), { pos, ang, info, st } = this;
    for (let i = 0; i < N; i++) { const d = eye ? Math.hypot(pos[i * 3] - eye.x, pos[i * 3 + 1] - eye.y, pos[i * 3 + 2] - eye.z) : 0; lv[i] = d > this.maxDistance ? 2 : d > this.nearDistance ? 1 : 0; if (lv[i] < 2) { const k = info[i * 2] * 2 + lv[i]; need.set(k, (need.get(k) ?? 0) + 1); } }
    for (const s of this.slots.values()) s.n = 0; const P = this.style.people; let nb = 0, nl = 0, ns = 0; const np = [0, 0, 0, 0], night = G.gEnv[1] > 0.02;
    for (let i = 0; i < N; i++) {
      if (lv[i] > 1) continue; const kind = info[i * 2], ci = info[i * 2 + 1], s = this.slot(kind, lv[i] === 1, need.get(kind * 2 + lv[i])!), k = s.n++, dim = CAR_SIZE[kind]; if (!dim) { s.n--; continue; }
      const m = this.m.makeRotationFromEuler(this.e.set(ang[i * 2 + 1], -ang[i * 2], 0, 'YXZ')).setPosition(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); s.mesh.setMatrixAt(k, m); s.paint.setXYZ(k, ...this.paintOf(kind, ci)); s.state.setXYZW(k, st[i * 4], st[i * 4 + 1], st[i * 4 + 2], st[i * 4 + 3]);
      if (kind >= CarKind.Scooter) { const h = (q: number) => hash2(ci * 7 + q, 91); s.pal.setXYZW(k, P.skin[Math.floor(h(1) * P.skin.length)], CLOTHES[Math.floor(h(2) * CLOTHES.length)], CLOTHES[Math.floor(h(3) * 6) * 2], P.hair[Math.floor(h(4) * P.hair.length)]); }
      this.blob.setMatrixAt(nb++, this.m2.copy(m).scale(new THREE.Vector3(dim.width, 1, dim.length)));
      if (night && kind !== CarKind.Bicycle && lv[i] === 0) this.beam.setMatrixAt(nl++, this.m2.makeTranslation(0, 0, -dim.length / 2).premultiply(m));
      if (kind === CarKind.Taxi) this.signMesh.setMatrixAt(ns++, m);
      if (lv[i] === 0 && kind < CarKind.Scooter) for (const f of PLATE_AT[kind]) this.plates[ci & 3].setMatrixAt(np[ci & 3]++, this.m2.makeRotationY(f[2] > 0 ? Math.PI : 0).setPosition(f[0], f[1], f[2]).premultiply(m));
    }
    for (const s of this.slots.values()) { s.mesh.count = s.n; s.mesh.visible = s.n > 0; if (s.n) { s.mesh.instanceMatrix.needsUpdate = true; s.paint.needsUpdate = s.state.needsUpdate = s.pal.needsUpdate = true; } }
    for (const [q, n] of [[this.blob, nb], [this.beam, nl], [this.signMesh, ns], ...this.plates.map((p, k) => [p, np[k]] as const)] as const) { q.count = n; q.visible = n > 0; q.instanceMatrix.needsUpdate = true; }
  }
  /** triangles of one instance, for budgets and tests */
  triangles(kind: CarKind, far: boolean): number { return this.slot(kind, far, 1).mesh.geometry.index!.count / 3; }
  dispose(): void { this.object.removeFromParent(); for (const s of this.slots.values()) { s.mesh.geometry.dispose(); s.mesh.dispose(); } for (const g of this.geos.values()) g.dispose(); this.mat.dispose(); this.sign.dispose(); for (const q of [this.beam, this.blob, this.signMesh, ...this.plates]) { q.geometry.dispose(); q.dispose(); } (this.beam.material as THREE.Material).dispose(); (this.blob.material as THREE.Material).dispose(); }
}
const RICKSHAWS: Record<string, number> = { IN: 4, BD: 6, LK: 4, PK: 4, NP: 2, TH: 1.2, KH: 4, LA: 2.5, MM: 1.5, ID: 0.5, PH: 3, EG: 1, PE: 1.2, GT: 1.2, ET: 1.5, KE: 0.5, TZ: 1.5, MG: 1.5 };
const SUV_LAND = new Set(['US', 'CA', 'AU', 'NZ', 'AE', 'SA', 'QA', 'KW', 'BH', 'OM', 'ZA', 'IL']), SMALL_CARS = new Set(['IT', 'FR', 'ES', 'PT', 'GR', 'MT', 'CY', 'HR', 'IN', 'JP', 'MA', 'TN', 'DZ', 'EG', 'BR', 'AR', 'PE']);
/** shared taxis and minibuses shape the street here */
const MINIBUS_LAND = new Set(['TR', 'EG', 'MA', 'TN', 'JO', 'LB', 'RU', 'UA', 'GE', 'AM', 'ZA', 'KE', 'NG', 'GH', 'SN', 'TZ', 'PE', 'MX', 'PH', 'ID', 'TH', 'VN', 'BR']);
/** two-wheelers rule the road here: least weight against about 9 for everything else */
const MOPEDS: Record<string, number> = { VN: 16, TW: 7, ID: 9, TH: 5, KH: 8, LA: 7, MM: 5, PH: 4, MY: 3, IN: 6, LK: 3, NP: 6, PK: 6, BD: 2.5, UG: 5, RW: 4 };
/** What drives and what stands at the kerb in a country, in the format of world/life/traffic.ts. */
export function carMix(style: StyleProfile, country: string): CarMix {
  const s = clamp(style.scooters ?? 0.1, 0, 2), b = clamp(style.bikes ?? 0.1, 0, 2), suv = SUV_LAND.has(country), small = SMALL_CARS.has(country), ri = RICKSHAWS[country] ?? 0;
  const moving: [CarKind, number][] = [[CarKind.Sedan, small ? 2 : 3], [CarKind.Hatchback, small ? 4 : suv ? 1.3 : 3], [CarKind.Suv, suv ? 3.4 : 1.9], [CarKind.Taxi, 1.3], [CarKind.Minibus, MINIBUS_LAND.has(country) ? 0.8 : 0.25], [CarKind.Van, 0.8], [CarKind.Truck, 0.35], [CarKind.Scooter, Math.max(4 * s, MOPEDS[country] ?? 0)], [CarKind.Rickshaw, ri], [CarKind.Bicycle, 3 * b]];
  const kerb: [CarKind, number][] = [[CarKind.Sedan, small ? 2 : 3], [CarKind.Hatchback, small ? 4.5 : suv ? 1.5 : 3.2], [CarKind.Suv, suv ? 3.4 : 2], [CarKind.Van, 0.45], [CarKind.Minibus, 0.12]];
  return { kinds: moving.filter(([, w]) => w > 0).map(([kind, w]) => ({ kind, w, len: CAR_SIZE[kind].length })), parked: kerb.map(([kind, w]) => ({ kind, w })), colors: CAR_COLORS.length * 8 };
}
/** plate centres, front and rear */
const PLATE_AT: V3[][] = [[[0, 0.36, -2.295], [0, 0.64, 2.3]], [[0, 0.36, -2.015], [0, 0.66, 2.02]], [[0, 0.48, -2.265], [0, 0.76, 2.27]], [[0, 0.36, -2.295], [0, 0.64, 2.3]], [[0, 0.42, -2.965], [0, 0.78, 2.965]], [[0, 0.42, -2.815], [0, 0.78, 2.815]], [[0, 0.52, -3.415], [0, 0.52, 3.265]]];
