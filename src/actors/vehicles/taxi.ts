/**
 * Taxi: a roomy generic four-door car in the local taxi colours. The traveller rides in the back on the kerb side, so the
 * cabin is complete: lined pillars and doors, bench, front seats, dashboard with map screen and meter, driver.
 * Modelled for right-hand traffic (driver on the left); Geo mirrors the build for left-hand traffic.
 */
import * as THREE from 'three';
import { VEHICLES } from '../../contracts';
import { clamp, lerp, smooth, type Polyline3 } from '../../core/math';
import { Geo, Lamp, Pat, RigidRig, S, SignAtlas, VehicleMaterials, beamGeometry, blobGeometry, blobMaterial, figure, figureColors, frameHeading, inside, mirrorSpec, paintPlate, plateSize, rad, roundRect, surf, wheel, type Surf, type V2, type V3, type Vehicle, type VehicleOptions, type VehicleState } from './base';
import { CarBody, ROOF_SIGN, buildCarBody, doorHandle, dress, roofSign, type CarShape } from './carbody';
import { SHAPES } from './cars';

const SPEC = VEHICLES.taxi;
/** a hand taller than the sedans of the traffic, with a longer rear door */
const SHAPE: CarShape = {
  ...SHAPES.sedan, L: 2.3, w: 0.925, sill: 0.19, belt: [[-2.3, 0.7], [-1.78, 0.82], [-1.02, 0.935], [0.3, 0.96], [1.5, 0.995], [2.3, 0.95]], bowF: [0.44, 3.1], bowR: [0.32, 3.6], axF: -1.41, axR: 1.41, R: 0.33, tyre: 0.21, bonnet: 0.055, boot: 0.025,
  roof: { y: 1.575, w: 0.61, crown: 0.03 }, st: [[-1.12, -0.36, 'p'], [-0.97, -0.25, 'g'], [0.12, 0.16, 'b'], [0.22, 0.25, 'g'], [1.17, 1.06, 'p'], [1.78, 1.28, 'p']],
};
const DOOR: V2 = [0.17, 1.2], F = 0.225, DX = -0.38 /* driver */;

/** depth of the door trim behind the skin over the height t of the flank */
const ti = [0.05, 0.12, 0.4, 0.56, 0.74, 0.9, 0.985], dep = [0.05, 0.075, 0.075, 0.095, 0.065, 0.06, 0.035];
const depth = (t: number) => { const i = Math.max(0, ti.findIndex((v) => v >= t) - 1), q = clamp((t - ti[i]) / (ti[i + 1] - ti[i]), 0, 1); return lerp(dep[i], dep[i + 1], q); };

/** Inner surfaces; `d` receives what belongs to the rear door on the kerb side. Returns nothing: seats are fixed by the spec. */
function cabin(g: Geo, d: Geo, B: CarBody, o: VehicleOptions) {
  const c = SHAPE, cloth = inside(surf(0xd2cabb, 0.9), 0.5), dark = inside(surf(0x4b4743, 0.75), 0.5), mid = inside(surf(0x77716a, 0.8), 0.48), soft = inside(surf(0x8c7d6b, 0.88, 0, { pat: Pat.Weave }), 0.5), hide = inside(surf(0x6a6159, 0.6), 0.52), insert = inside(surf(0x8b8175, 0.9, 0, { pat: Pat.Fabric }), 0.55), carpet = inside(surf(0x413e3b, 0.95), 0.38), steel = inside(S.steel, 0.5), gloss = inside(S.gloss, 0.6);
  // ---- floor with tunnel, firewall ----
  g.quad([-0.86, F, 1.3], [0.86, F, 1.3], [0.86, F, -1.2], [-0.86, F, -1.2], carpet); g.box(0.24, 0.13, 2.1, carpet, 0.03, [0, F + 0.04, -0.2]); g.quad([-0.86, F, -0.98], [0.86, F, -0.98], [0.86, 0.6, -1.12], [-0.86, 0.6, -1.12], carpet);
  for (const [x, z] of [[0.4, -0.55], [0.4, 0.5], [-0.4, 0.5], [-0.4, -0.7]]) g.box(0.46, 0.012, 0.4, inside(surf(0x1d1f21, 0.9, 0, { pat: Pat.Rib }), 0.4), 0.004, [x, F + 0.006, z]);
  // ---- door trims and lower walls: a soft panel with armrest, bin and speaker, and the sill cap up to the glass ----
  const wallAt = (sd: number, z: number, t: number): V3 => { const p = B.side(sd, z, t); return [p[0] - sd * depth(t), p[1], z]; };
  const arch = (z: number) => { const r = c.R + 0.06, q = Math.abs(z - c.axR); return q < r ? (c.R + 0.01 + Math.sqrt(r * r - q * q) - c.sill) / (B.belt(z) - c.sill) : 0; };
  const panel = (T: Geo, sd: number, z0: number, z1: number, arm: boolean) => {
    const n = Math.max(2, Math.round((z1 - z0) / 0.12)), zs = Array.from({ length: n + 1 }, (_, i) => i / n), Z = (u: number) => lerp(z0, z1, u);
    for (const [j0, j1, s] of [[0, 2, dark], [2, 5, soft], [5, 6, dark]] as [number, number, Surf][]) T.grid(0, 0, (u, t) => wallAt(sd, Z(u), Math.max(t, Math.min(arch(Z(u)), 0.95))), s, { us: zs, vs: ti.slice(j0, j1 + 1), face: [-sd, 0, 0] });
    T.grid(0, 1, (u, v) => { const a = wallAt(sd, Z(u), 0.985), b = B.glassSide(sd, Z(u), Z(u), 0.04, -0.006); return [lerp(a[0], b[0], v), lerp(a[1], b[1], v) + 0.004, a[2]]; }, dark, { us: zs, face: [0, 1, 0] });
    if (!arm) return; const L = Math.min(z1 - 0.12, z0 + 0.98) - z0 - 0.12, zc = z0 + 0.08 + L / 2, x = wallAt(sd, zc, 0.66)[0], y = wallAt(sd, zc, 0.62)[1];
    T.box(0.075, 0.055, L * 0.78, hide, 0.02, [x - sd * 0.015, y, zc]); T.box(0.05, 0.012, 0.11, gloss, 0.004, [x - sd * 0.018, y + 0.031, zc - L * 0.22]); for (const k of [-0.018, 0.018]) T.box(0.022, 0.01, 0.026, steel, 0.003, [x - sd * 0.018, y + 0.037, zc - L * 0.22 + k]);
    { const h = wallAt(sd, z0 + 0.17, 0.84); T.box(0.016, 0.034, 0.1, dark, 0.006, [h[0] - sd * 0.004, h[1], h[2]]); T.box(0.014, 0.016, 0.075, steel, 0.005, [h[0] - sd * 0.014, h[1], h[2]]); }
    { const p = wallAt(sd, z0 + 0.18, 0.3); T.at(p[0], p[1], p[2], () => T.pad(roundRect(-0.075, -0.075, 0.075, 0.075, 0.074, 6), 0, 0.008, 0.004, inside(surf(0x1d1f22, 0.7, 0, { pat: Pat.Perf }), 0.5)), -sd * Math.PI / 2); }
  };
  for (const sd of [-1, 1]) { panel(g, sd, -1.12, 0.12, true); g.grid(1, 0, (u, v) => wallAt(sd, lerp(0.12, sd > 0 ? DOOR[0] : 0.2, u), v), mid, { vs: ti, face: [-sd, 0, 0] }); panel(sd > 0 ? d : g, sd, sd > 0 ? DOOR[0] : 0.2, DOOR[1], true); panel(g, sd, DOOR[1], 1.8, false); g.box(0.09, 0.05, 2.4, dark, 0.012, [sd * 0.83, F + 0.02, 0.05]); }
  // ---- pillars, headliner, screen frames ----
  for (const sd of [-1, 1]) for (const [i, j] of [[0, 1], [2, 3], [4, 5]]) { const [a0, a1] = c.st[i], [b0, b1] = c.st[j]; g.grid(i === 4 ? 3 : 1, 5, (u, v) => B.glassSide(sd, lerp(a0, b0, u), lerp(a1, b1, u), lerp(-0.02, 0.99, v), -0.022), cloth, { face: [-sd, 0, 0] }); }
  g.grid(10, 8, (u, v) => { const a = (u * 2 - 1), p = B.roof(a * 0.985, v); return [p[0], p[1] - lerp(0.036, 0.02, Math.abs(a) ** 4), p[2]]; }, cloth, { face: [0, -1, 0] });
  for (const f of [true, false]) { const [v0, v1] = f ? [0.05, 0.93] : c.rearGlass ?? [0.1, 0.88], as = [-1, -0.95, -0.6, 0, 0.6, 0.95, 1], vs = [-0.02, v0, v1, 1]; g.grid(0, 0, (u, v) => B.screen(f, u * 2 - 1, v, -0.024), f ? dark : cloth, { us: as.map((a) => (a + 1) / 2), vs, face: [0, -0.3, f ? 1 : -1], skip: (i, k) => i > 0 && i < as.length - 2 && k === 1 }); }
  for (const sd of [-1, 1]) { g.tube(Array.from({ length: 7 }, (_, i) => { const p = B.roof(sd * 0.955, i / 6); return [p[0], p[1] - 0.022, p[2]] as V3; }), 0.022, 6, cloth, { caps: true }); for (const z of [-0.15, 0.55]) { if (sd < 0 && z < 0) continue; const p = B.roof(sd * 0.9, B.roofB(z)); g.tube([[p[0], p[1] - 0.03, z - 0.1], [p[0] - sd * 0.02, p[1] - 0.075, z - 0.08], [p[0] - sd * 0.02, p[1] - 0.075, z + 0.08], [p[0], p[1] - 0.03, z + 0.1]], 0.011, 6, mid, { bend: 0.03 }); } }
  g.at(0, 1.527, 0.1, () => { g.box(0.17, 0.02, 0.11, mid, 0.008); g.box(0.12, 0.006, 0.07, surf(0xfff6e6, 0.4, 0, { lamp: Lamp.Cabin, inside: true }), 0, [0, -0.011, 0]); });
  for (const s of [-1, 1]) g.at(s * 0.33, 1.475, -0.3, () => g.pad(roundRect(-0.21, -0.075, 0.21, 0.075, 0.03, 3), -0.006, 0.006, 0.005, cloth, { back: true }), 0, Math.PI / 2 + 0.38);
  g.at(0, 1.395, -0.41, () => { g.pad(roundRect(-0.115, -0.032, 0.115, 0.032, 0.026, 3), -0.018, 0.004, 0.006, gloss, { back: true }); g.pad(roundRect(-0.107, -0.025, 0.107, 0.025, 0.02, 3), 0.004, 0.006, 0.001, S.chrome); }, 0.12); g.tube([[0, 1.41, -0.42], [0, 1.47, -0.43]], 0.008, 5, dark);
  // ---- dashboard ----
  const prof: V2[] = [[-0.92, 0.42], [-0.79, 0.5], [-0.75, 0.68], [-0.735, 0.82], [-0.75, 0.905], [-0.8, 0.945]];
  g.grid(8, 0, (u, v) => { const q = prof[Math.round(v * (prof.length - 1))], x = u * 2 - 1; return [x * 0.85, q[1], q[0] - 0.05 * x * x]; }, dark, { vs: prof.map((_, i) => i / (prof.length - 1)), face: [0, 0, 1] });
  g.grid(10, 4, (u, v) => { const x = u * 2 - 1, p = B.screen(true, x, 0.01, -0.02), z0 = -0.8 - 0.05 * x * x; return [lerp(x * 0.85, p[0], v), lerp(0.945, p[1], v) + 0.012 * Math.sin(v * Math.PI), lerp(z0, p[2], v)]; }, inside(surf(0x3a3734, 0.92), 0.55), { face: [0, 1, 0] });
  g.box(1.62, 0.02, 0.012, steel, 0.004, [0, 0.79, -0.752]); for (const x of [-0.72, -0.13, 0.13, 0.72]) g.at(x, 0.865, -0.752 - 0.05 * x * x, () => { g.pad(roundRect(-0.06, -0.032, 0.06, 0.032, 0.015, 3), 0, 0.012, 0.005, gloss); for (const y of [-0.014, 0, 0.014]) g.box(0.1, 0.004, 0.006, mid, 0, [0, y, 0.013]); });
  g.at(0.42, 0.66, -0.742, () => g.pad(roundRect(-0.21, -0.07, 0.21, 0.07, 0.02, 3), 0, 0.012, 0.006, mid)); // glove box
  g.at(0, 1.03, -0.79, () => g.pad(roundRect(-0.135, -0.078, 0.135, 0.078, 0.012, 3), -0.018, 0.0, 0.004, gloss, { back: true }), 0, -0.12); g.box(0.1, 0.05, 0.05, dark, 0.01, [0, 0.94, -0.815]); g.box(0.17, 0.052, 0.05, gloss, 0.008, [0, 0.7, -0.735]);
  g.box(0.22, 0.24, 0.62, dark, 0.03, [0, F + 0.21, -0.36]); g.box(0.16, 0.05, 0.3, hide, 0.02, [0, F + 0.345, -0.1]); g.at(0, F + 0.33, -0.5, () => { g.tube([[0, 0, 0], [0, 0.1, 0.015]], [0.016, 0.01], 7, gloss); g.ball([0, 0.125, 0.018], [0.024, 0.032, 0.024], 8, hide); });
  // instruments and steering wheel
  g.at(DX, 0.955, -0.8, () => { g.pad(roundRect(-0.17, -0.06, 0.17, 0.05, 0.05, 4), -0.1, 0.0, 0.015, dark, { back: true }); for (const s of [-1, 1]) g.at(s * 0.075, -0.004, 0.002, () => { g.at(0, 0, 0, () => { g.cyl(0.043, 0.002, 16, surf(0x9fe0ff, 0.3, 0, { lamp: Lamp.Screen, inside: true }), 0); g.cyl(0.039, 0.004, 16, gloss, 0); }, 0, Math.PI / 2); g.at(0, 0, 0.006, () => g.box(0.003, 0.032, 0.002, surf(0xff7a30, 0.3, 0, { lamp: Lamp.Screen, inside: true }), 0, [0, 0.014, 0]), 0, 0, s * 0.8); }); }, 0, -0.3);
  g.at(DX, 0.88, -0.6, () => { const R = 0.182; g.tube(Array.from({ length: 25 }, (_, i) => { const a = i / 24 * Math.PI * 2; return [Math.cos(a) * R, Math.sin(a) * R, 0] as V3; }), 0.0145, 7, hide); g.pad(roundRect(-0.07, -0.05, 0.07, 0.045, 0.035, 3), -0.03, 0.0, 0.012, dark, { back: true }); for (const a of [0, Math.PI, -Math.PI / 2]) g.tube([[Math.cos(a) * 0.05, Math.sin(a) * 0.04, -0.018], [Math.cos(a) * R, Math.sin(a) * R, 0]], [0.018, 0.012], 5, dark); g.tube([[0, 0, -0.02], [0, -0.01, -0.2]], 0.03, 7, dark); for (const s of [-1, 1]) g.box(0.12, 0.012, 0.01, dark, 0.004, [s * 0.13, 0.02, -0.05]); }, 0, -0.42);
  // ---- seats ----
  const front = (x: number, z: number, lean: number, top: number) => g.at(x, F, z, () => {
    g.box(0.44, 0.13, 0.42, dark, 0.02, [0, 0.12, -0.02]); g.at(0, 0.24, -0.04, () => { g.pad(roundRect(-0.255, -0.27, 0.255, 0.25, 0.08, 3), -0.06, 0.055, 0.035, hide, { back: true }); g.pad(roundRect(-0.16, -0.24, 0.16, 0.22, 0.05, 3), 0.05, 0.068, 0.014, insert, { bulge: -0.012 }); }, 0, -Math.PI / 2 + 0.1);
    g.at(0, 0.28, 0.2, () => { const sh = roundRect(-0.25, -0.05, 0.25, top, [0.06, 0.06, 0.13, 0.13], 4); g.pad(sh, -0.02, 0.065, 0.04, hide, { bulge: -0.02 }); g.at(0, 0, 0, () => { g.pad(sh, 0.018, 0.05, 0.03, hide, { bulge: 0.012 }); g.pad(roundRect(-0.18, 0.02, 0.18, 0.27, 0.03, 3), 0.055, 0.075, 0.01, dark, { bulge: 0.012 }); g.box(0.36, 0.01, 0.016, mid, 0.004, [0, 0.272, 0.07]); }, Math.PI); g.pad(roundRect(-0.15, 0.02, 0.15, top - 0.08, 0.05, 3), 0.05, 0.075, 0.018, insert, { bulge: -0.01 }); if (top < 0.6) return; for (const s of [-1, 1]) g.tube([[s * 0.06, 0.58, 0.02], [s * 0.06, 0.66, 0.02]], 0.007, 6, steel); g.at(0, 0.725, 0.022, () => g.pad(roundRect(-0.135, -0.082, 0.135, 0.085, 0.05, 4), -0.045, 0.045, 0.035, hide, { back: true, bulge: 0.008 })); }, Math.PI, -lean, 0);
  });
  front(DX, -0.05, 0.3, 0.6); front(0.38, -0.32, 0.2, 0.52); // the kerb side seat stands forward and has its headrest taken out: leg room and a free view for the guest
  { const y = F + 0.3, zb = 0.93; g.at(0, y, zb, () => { g.pad(roundRect(-0.7, -0.27, 0.7, 0.27, 0.07, 3), -0.13, 0.05, 0.04, hide, { back: true }); for (const s of [-1, 1]) g.pad(roundRect(s * 0.38 - 0.19, -0.23, s * 0.38 + 0.19, 0.24, 0.05, 3), 0.045, 0.064, 0.015, insert, { bulge: -0.012 }); }, 0, -Math.PI / 2 + 0.09); g.box(1.36, 0.22, 0.05, dark, 0.01, [0, F + 0.11, 0.7]);
    g.at(0, y + 0.03, 1.14, () => { g.pad(roundRect(-0.68, -0.05, 0.68, 0.56, [0.05, 0.05, 0.12, 0.12], 4), -0.03, 0.07, 0.045, hide); for (const s of [-1, 1]) g.pad(roundRect(s * 0.38 - 0.18, 0.02, s * 0.38 + 0.18, 0.5, 0.05, 3), 0.062, 0.082, 0.018, insert, { bulge: -0.012 }); g.pad(roundRect(-0.12, 0.05, 0.12, 0.48, 0.03, 3), 0.066, 0.08, 0.012, hide); for (const x of [-0.4, 0.4]) { g.at(x, 0.63, 0.01, () => g.pad(roundRect(-0.13, -0.065, 0.13, 0.07, 0.045, 4), -0.04, 0.045, 0.032, hide, { back: true })); } }, Math.PI, -0.3);
    // parcel shelf, wheel housings
    g.grid(8, 1, (u, v) => { const x = u * 2 - 1, p = B.screen(false, x, 0.02, -0.02); return [lerp(x * 0.74, p[0], v), lerp(1.0, p[1] - 0.004, v), lerp(1.3, p[2], v)]; }, inside(surf(0x4b4743, 0.92, 0, { pat: Pat.Weave }), 0.5), { face: [0, 1, 0] });
    for (const s of [-1, 1]) g.box(0.18, 0.28, 0.6, mid, 0.05, [s * 0.73, 0.87, 1.44]); }
  // belts: from the pillars to the front seats, buckles on the bench
  const belt = inside(surf(0x8d877d, 0.85), 0.5); for (const s of [-1, 1]) { const p = B.glassSide(s, 0.17, 0.19, 0.55, -0.034); g.box(0.012, 0.07, 0.05, mid, 0.004, [p[0], p[1], p[2]]); g.tube([p, [s * 0.8, 0.4, 0.15]], 0.02, 4, belt, { flat: 0.12 }); } for (const x of [-0.2, 0.2]) g.box(0.026, 0.075, 0.018, inside(surf(0x8f2a22, 0.5), 0.5), 0.005, [x, F + 0.4, 1.08]);
  // ---- driver ----
  const ppl = o.style.people, k = Math.abs(o.seed), lum = (h: number) => (h >> 16) + (h >> 8 & 255) + (h & 255), hairs = [...ppl.hair].sort((a, b) => lum(a) - lum(b)).slice(0, Math.max(1, ppl.hair.length >> 1)); g.at(DX, F, -0.05, () => figure(g, 'drive', { fine: true, seat: 0.27, lean: -0.2, hands: [[-0.17, 0.71, -0.5], [0.17, 0.71, -0.5]], feet: [[-0.1, 0.06, -0.72], [0.12, 0.08, -0.78]], colors: figureColors({ skin: ppl.skin[(k + 2) % ppl.skin.length], top: [0xd9dcd8, 0x7f95a8, 0xb9a98c, 0x6d7a86][k % 4], bottom: 0x3a3f48, hair: hairs[k % hairs.length] }) }));
}

class Taxi implements Vehicle {
  readonly kind = 'taxi' as const; readonly spec; readonly group = new THREE.Group(); readonly triangles: { near: number; far: number };
  private mats: VehicleMaterials; private body = new THREE.Group(); private lod = new THREE.LOD(); private far = new THREE.Group(); private hinge = new THREE.Group(); private geos: THREE.BufferGeometry[] = []; private sign: SignAtlas; private wheels: THREE.InstancedMesh; private rig: RigidRig; private blobMat: THREE.Material;
  private mirror: boolean; private go = ''; private near = ''; private color = '#1f9e9a'; private last = NaN; private km = 0; private shown = -1;
  constructor(o: VehicleOptions) {
    this.mirror = o.mirror; this.spec = o.mirror ? mirrorSpec(SPEC) : SPEC; const t = o.style.taxi, mk = () => new Geo(o.mirror), c = SHAPE, paint = surf(t.body, 0.28, 0, { pat: Pat.Livery }), trim = surf(0x111214, 0.3);
    this.mats = new VehicleMaterials({ accent: 0x4d6470 }); const surfs = { paint, trim, glass: surf(0x9dbcba, 0.04, 0, { occ: 0.2 }), ...(t.accent !== t.body ? { accent: surf(t.accent, 0.3), accentBand: [0.55, 0.66] as V2 } : {}) };
    // signs: roof, plates, map screen, meter
    const [pw, ph] = plateSize(o.style), K = (this.sign = new SignAtlas(256, 256, { roof: { x: 0, y: 0, w: 160, h: 34, led: false }, plate: { x: 0, y: 40, w: 160, h: Math.round(160 * ph / pw), led: false }, map: { x: 0, y: 124, w: 224, h: 128, led: false }, meter: { x: 164, y: 0, w: 90, h: 26, led: false } }, o.mirror));
    K.paint('roof', (x, w, h, f) => { x.fillStyle = '#fff3d6'; x.fillRect(0, 0, w, h); x.fillStyle = '#16181b'; x.font = f(h * 0.86, 800); x.textAlign = 'center'; x.textBaseline = 'middle'; SignAtlas.fit(x, o.style.taxiWord, w / 2, h * 0.56, w * 0.94); }); paintPlate(K, 'plate', o.style, o.seed + 11);
    const R = ROOF_SIGN, ry = c.roof.y - 0.004, rz = 0.2, roof = () => { K.quad('roof', [0, ry + R.y, rz - R.z - 0.001], R.w, R.h, 'front'); K.quad('roof', [0, ry + R.y, rz + R.z + 0.001], R.w, R.h, 'back'); }; roof();
    // body
    const g = mk(), gl = mk(), d = mk(), dg = mk(), B = buildCarBody(g, c, surfs, { lod: 2, glassGeo: gl, door: d, doorGlass: dg, doorZ: DOOR, doorSide: 1, wheels: false }); dress(g, c, B, [-0.98, 0.17, 1.2], [0.0, 1.05], { mirrorZ: -0.86, paint, skip: (s, z) => s > 0 && z > 0.5 }); doorHandle(d, B, 1, 1.05, paint); roofSign(g, ry, rz);
    const pf = B.end(true, 0, 0.27, 0.02), pr = B.end(false, 0, 0.58, 0.014); K.quad('plate', pf, pw, ph, 'front'); K.quad('plate', pr, pw, ph, 'back'); K.quad('map', [0, 1.03, -0.7892], 0.246, 0.14, 'back', { tilt: -0.12 }); K.quad('meter', [0, 0.7, -0.7095], 0.15, 0.043, 'back');
    // door edges and jambs
    const lining = inside(surf(0x4b4743, 0.75), 0.5), edge = (T: Geo, z: number, f: number, t0: number) => { for (const [a, b, s] of [[0, 0.026, paint], [0.026, 1, lining]] as [number, number, Surf][]) T.grid(1, 8, (u, v) => { const t = lerp(t0, 0.985, v), p = B.side(1, z, t); return [p[0] - 0.002 - Math.min(depth(t), lerp(a, b, u)), p[1], z]; }, s, { face: [0, 0, f] }); }; edge(d, DOOR[0], -1, 0.12); edge(d, DOOR[1], 1, 0.62); edge(g, DOOR[0], 1, 0.1); edge(g, DOOR[1], -1, 0.58);
    g.grid(3, 1, (u, v) => { const z = lerp(DOOR[0], 1.04, u), p = B.side(1, z, 0.12); return [p[0] - 0.003 - v * 0.14, p[1], z]; }, paint, { face: [0, 1, 0] }); d.grid(3, 1, (u, v) => { const z = lerp(DOOR[0], 1.04, u), p = B.side(1, z, 0.12); return [p[0] - 0.003 - v * 0.075, p[1] + 0.003, z]; }, paint, { face: [0, -1, 0] });
    cabin(g, d, B, o);
    const nearAll = new THREE.Group(), glass = this.mesh(gl, this.mats.glass), solidD = this.mesh(d, this.mats.solid), glassD = this.mesh(dg, this.mats.glass), signs = new THREE.Mesh(this.keep(K.build()), K.material); for (const m of [glass, glassD]) { m.castShadow = false; m.renderOrder = 3; }
    const hp = B.side(1, DOOR[0], 0.6); this.hinge.position.set((o.mirror ? -1 : 1) * (hp[0] - 0.03), 0, DOOR[0] + 0.01); for (const m of [solidD, glassD]) { m.position.copy(this.hinge.position).negate(); this.hinge.add(m); }
    this.body.add(this.mesh(g, this.mats.solid), glass, signs, this.hinge);
    const w = new Geo(); wheel(w, { r: c.R, w: c.tyre, rim: 0.222, style: 'alloy', seg: 28 }); const x = c.w * 0.955 - c.tyre / 2, at = [-1, 1].flatMap((s) => [{ x: s * x, z: c.axF, steer: true }, { x: s * x, z: c.axR, steer: false }]);
    this.wheels = new THREE.InstancedMesh(this.keep(w.build()), this.mats.solid, 4); this.wheels.castShadow = this.wheels.receiveShadow = true; this.wheels.frustumCulled = false;
    const f = mk(); buildCarBody(f, c, { ...surfs, glass: surf(0x11181a, 0.06) }, { lod: 1 }); roofSign(f, ry, rz); roof(); this.far.add(this.mesh(f, this.mats.solid), new THREE.Mesh(this.keep(K.build()), K.material));
    const beam = new THREE.Mesh(this.keep(beamGeometry(2.25, 0.9, 11)), this.mats.beam); beam.renderOrder = 1; const blob = new THREE.Mesh(this.keep(blobGeometry(c.w * 2, c.L * 2)), (this.blobMat = blobMaterial()));
    nearAll.add(this.body, this.wheels); this.lod.addLevel(nearAll, 0); this.lod.addLevel(this.far, 60, 0.05); this.group.add(this.lod, blob, beam); this.rig = new RigidRig({ zA: c.axF, zB: c.axR, R: c.R, group: this.group, body: this.body, wheels: this.wheels, at, softness: 1.3 });
    this.triangles = { near: g.triangles + gl.triangles + d.triangles + dg.triangles + w.triangles * 4, far: f.triangles }; this.map(); this.meter(); this.setDoors(0, 1);
  }
  private keep(g: THREE.BufferGeometry) { this.geos.push(g); return g; }
  private mesh(g: Geo, m: THREE.Material) { const q = new THREE.Mesh(this.keep(g.build()), m); q.castShadow = q.receiveShadow = true; return q; }
  /** navigation screen: a neutral street plan with the route in the accent colour and the destination */
  private map() {
    this.sign.paint('map', (c, w, h, f) => {
      c.fillStyle = '#1b2733'; c.fillRect(0, 0, w, h); c.strokeStyle = '#33485a'; for (const [k, l] of [[7, [[-10, 40, 240, 18], [-10, 92, 240, 74], [40, -10, 62, 140], [120, -10, 138, 140], [190, -10, 200, 140]]], [3, [[-10, 66, 240, 46], [84, -10, 100, 140], [160, -10, 168, 140], [10, -10, 16, 140]]]] as [number, number[][]][]) { c.lineWidth = k; for (const [a, b, d, e] of l) { c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); } }
      c.strokeStyle = '#2fd0c4'; c.lineWidth = 6; c.lineJoin = 'round'; c.beginPath(); c.moveTo(56, 100); c.lineTo(48, 35); c.lineTo(127, 28); c.lineTo(124, 0); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(56, 74); c.lineTo(66, 98); c.lineTo(56, 92); c.lineTo(46, 98); c.fill();
      c.fillStyle = '#f3f5f7'; c.fillRect(0, h - 30, w, 30); c.fillStyle = '#d8452e'; c.beginPath(); c.arc(15, h - 17, 6, 0, 7); c.fill(); c.fillStyle = '#10243c'; c.textBaseline = 'middle'; c.textAlign = 'left'; c.font = f(19, 700); SignAtlas.fit(c, this.near || this.go, 28, h - 15, w - 36);
    });
  }
  /** a bare number that grows with the way: no currency, no tariff */
  private meter() { const v = Math.floor(this.km * 5); if (v === this.shown) return; this.shown = v; this.sign.paint('meter', (c, w, h, f) => { c.fillStyle = '#0b0606'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff4a34'; c.font = f(23, 700); c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillText((3 + v * 0.3).toFixed(2), w - 6, h * 0.56); }); }
  place(path: Polyline3, s: number) { const d = s - this.last; if (d > 0 && d < 200) this.km += d / 1000; this.last = s; this.rig.place(path, s); this.meter(); }
  /** the rear door on the kerb side swings open; the other side has no moving door */
  setDoors(open: number, side: 1 | -1) { const k = side === (this.mirror ? -1 : 1) ? smooth(clamp(open, 0, 1)) : 0; this.hinge.rotation.y = (this.mirror ? -1 : 1) * rad(64) * k; this.mats.lamps.doors = k; this.mats.lamps.cabin = lerp(0.45, 1, k); /* the dome light is up while somebody gets in */ }
  setSigns(_ref: string, headsign: string, color: string, _textColor: string) { this.go = headsign; this.color = color; this.near = ''; this.km = 0; this.shown = -1; this.map(); this.meter(); void this.color; }
  setNextStop(name: string) { if (name === this.near) return; this.near = name; this.map(); }
  setState(o: VehicleState) { const L = this.mats.lamps; if (o.braking !== undefined) L.braking = o.braking; if (o.indicator !== undefined) L.indicator = (this.mirror ? -o.indicator || 0 : o.indicator) as -1 | 0 | 1; if (o.night !== undefined) L.night = o.night; if (o.speed !== undefined) this.rig.speed = o.speed; if (o.interior !== undefined) for (const l of this.lod.levels) if (l.object === this.far) l.distance = o.interior ? 1e6 : 60; }
  setPassengers() { /* the traveller has the car to themselves */ }
  toWorld(l: V3, out: THREE.Vector3) { return out.set(l[0], l[1], l[2]).applyMatrix4(this.rig.full); }
  headingAt() { return frameHeading(this.rig.full); }
  update(dt: number, time: number) { this.rig.update(dt); this.mats.updateLamps(time); this.sign.update(time); }
  dispose() { this.group.removeFromParent(); for (const g of this.geos) g.dispose(); this.wheels.dispose(); this.sign.dispose(); this.mats.dispose(); this.blobMat.dispose(); }
}
export function createTaxi(o: VehicleOptions): Vehicle { return new Taxi(o); }
