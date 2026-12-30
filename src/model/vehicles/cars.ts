/**
 * Traffic: quiet little models in white, clay, greys and a few soft colours, so that the visitor's own blue vehicle stands out. One instanced mesh per
 * body in use: a saloon with a roof lamp is a taxi, a van with side windows a minibus. Buffers are filled in commit().
 */
import * as THREE from 'three';
import { clamp } from '../../core/math';
import type { StyleProfile } from '../../core/style';
import type { CarMix } from '../../world/life/traffic';
import { C, Kit, Part, Pool, shadowOf, solid, type Look, type P3 } from '../kit';
import type { V2 } from './base';

export const enum CarKind { Sedan, Hatchback, Suv, Taxi, Minibus, Van, Truck, Scooter, Rickshaw, Bicycle, Count }
/** Bounding sizes in metres, for spacing in the traffic simulation. */
export const CAR_SIZE: readonly { length: number; width: number; height: number; speed: number /* share of the speed limit it likes */ }[] = [
  { length: 4.56, width: 1.8, height: 1.45, speed: 1 }, { length: 4.0, width: 1.76, height: 1.48, speed: 1 }, { length: 4.5, width: 1.88, height: 1.68, speed: 1 }, { length: 4.56, width: 1.8, height: 1.6, speed: 1 }, { length: 5.9, width: 2.0, height: 2.35, speed: 0.95 },
  { length: 5.6, width: 2.0, height: 2.4, speed: 0.95 }, { length: 6.9, width: 2.25, height: 3.05, speed: 0.85 }, { length: 1.85, width: 0.72, height: 1.65, speed: 0.95 }, { length: 2.75, width: 1.32, height: 1.75, speed: 0.75 }, { length: 1.78, width: 0.62, height: 1.75, speed: 0.4 },
];

const W = 0xffffff, PAINT: Look = { part: Part.Tint, grad: 0 }, JACKET: Look = { part: Part.Tint2, grad: 0, edge: false }, UNDER = 0x4a5566, lerp2 = (a: V2, b: V2, t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
/** faces shown only when the instance flag is 1 (`On`) or 0 (`Off`) */
const enum Show { Always, On, Off }
/** side view (z, y): bumper foot, bonnet edge, foot of the windscreen, roof front, roof rear, foot of the rear window, boot edge */
interface Car { L: number; W: number; y0: number; nose: number; tail: number; A0: V2; A1: V2; B1: V2; B0: V2; roofW: number; R: number; ax: V2; /** split of the side windows, 0..1 along the glasshouse */ split: readonly V2[] }
const CARS: Record<'sedan' | 'hatch' | 'suv' | 'van', Car> = {
  sedan: { L: 4.56, W: 1.8, y0: 0.24, nose: 0.74, tail: 0.86, A0: [-1.0, 0.9], A1: [-0.28, 1.43], B1: [0.86, 1.43], B0: [1.62, 0.94], roofW: 1.24, R: 0.33, ax: [-1.37, 1.34], split: [[0.13, 0.47], [0.53, 0.82]] },
  hatch: { L: 4.0, W: 1.76, y0: 0.24, nose: 0.78, tail: 0.9, A0: [-0.95, 0.94], A1: [-0.32, 1.46], B1: [1.45, 1.46], B0: [1.88, 0.96], roofW: 1.24, R: 0.32, ax: [-1.24, 1.24], split: [[0.13, 0.46], [0.52, 0.86]] },
  suv: { L: 4.5, W: 1.88, y0: 0.32, nose: 0.94, tail: 1.06, A0: [-0.95, 1.08], A1: [-0.4, 1.66], B1: [1.8, 1.66], B0: [2.12, 1.1], roofW: 1.36, R: 0.37, ax: [-1.33, 1.33], split: [[0.12, 0.4], [0.45, 0.7], [0.75, 0.9]] },
  van: { L: 5.75, W: 2.0, y0: 0.3, nose: 0.96, tail: 1.12, A0: [-2.25, 1.14], A1: [-1.5, 2.36], B1: [2.78, 2.36], B0: [2.86, 1.14], roofW: 1.78, R: 0.35, ax: [-1.88, 1.6], split: [[0.1, 0.25]] },
};
/** disc of n corners looking out to the side s */
function fan(k: Kit, n: number, r: number, x: number, y: number, z: number, s: number, col: number) { const P = (i: number): P3 => { const a = ((i + 0.5) / n) * Math.PI * 2; return [x, y + Math.sin(a) * r, z - Math.cos(a) * r * s]; }; for (let i = 1; i < n - 1; i += 2) { const q = [P(0), P(i), P(i + 1), ...(i + 2 < n ? [P(i + 2)] : [])]; k.face(q, col, { edge: false, grad: 0 }); } }
/** a wheel seen from outside: tread, side, hub */
function round(k: Kit, r: number, w: number, x: number, z: number, s: number, n = 8) { k.cyl(r, r, w, x, r, z, C.black, { axis: 'x', seg: n, caps: false, edge: false, grad: 0 }); fan(k, n, r, x + (s * w) / 2, r, z, s, C.black); fan(k, 6, r * 0.55, x + s * (w / 2 + 0.012), r, z, s, C.clay2); }
function car(k: Kit, o: Car, van = false) {
  const h = o.W / 2, r = o.roofW / 2, F = -o.L / 2, B = o.L / 2, c = 0.3, belt = o.A0[1];
  k.both((s) => {
    const f = (q: P3[], col: number, l: Look & { lines?: readonly boolean[]; y?: V2 } = PAINT) => { const p = q.map((v): P3 => [v[0] * s, v[1], v[2]]); k.face(s > 0 ? p : p.reverse(), col, l); };
    // sides with the bevelled corners, dark sill
    f([[h, o.y0, B - c], [h, o.y0, F + c], [h, belt, o.A0[0]], [h, belt, o.B0[0]]], W, { ...PAINT, grad: 0.1, y: [o.y0, belt] }); f([[h, o.y0, F + c], [h - 0.22, o.y0, F], [h - 0.22, o.nose, F + 0.05], [h, o.nose, F + c]], W); f([[h, o.y0, F + c], [h, o.nose, F + c], [h, belt, o.A0[0]]], W, { ...PAINT, edge: false }); f([[h - 0.22, o.y0, B], [h, o.y0, B - c], [h, o.tail, B - c], [h - 0.22, o.tail, B - 0.04]], W); f([[h, o.y0, B - c], [h, belt, o.B0[0]], [h, o.tail, B - c]], W, { ...PAINT, edge: false });
    f([[h - 0.22, o.y0, F], [0, o.y0, F], [0, o.nose, F + 0.05], [h - 0.22, o.nose, F + 0.05]], W, { ...PAINT, lines: [true, false, true, true] }); f([[0, o.y0, B], [h - 0.22, o.y0, B], [h - 0.22, o.tail, B - 0.04], [0, o.tail, B - 0.04]], W, { ...PAINT, lines: [true, true, true, false] });
    f([[0, belt, o.A0[0]], [h, belt, o.A0[0]], [h, o.nose, F + c], [h - 0.22, o.nose, F + 0.05]], W, { ...PAINT, edge: false }); f([[0, belt, o.A0[0]], [h - 0.22, o.nose, F + 0.05], [0, o.nose, F + 0.05]], W, { ...PAINT, edge: false }); f([[h, belt, o.B0[0]], [0, belt, o.B0[0]], [h - 0.22, o.tail, B - 0.04], [h, o.tail, B - c]], W, { ...PAINT, edge: false }); f([[0, belt, o.B0[0]], [0, o.tail, B - 0.04], [h - 0.22, o.tail, B - 0.04]], W, { ...PAINT, edge: false });
    // glasshouse: painted, windows laid on
    const X = (y: number, d = 0) => h + ((r - h) * (y - belt)) / (o.A1[1] - belt) + d, side = (u0: number, u1: number, t0: number, t1: number, d: number): P3[] => { const at = (u: number, t: number): P3 => { const a = lerp2(o.A0, o.A1, t), b = lerp2(o.B0, o.B1, t), y = a[1] + (b[1] - a[1]) * u; return [X(y, d), y, a[0] + (b[0] - a[0]) * u]; }; return [at(u1, t0), at(u0, t0), at(u0, t1), at(u1, t1)]; };
    f(side(0, 1, 0, 1, 0), W); for (const [a, b] of o.split) f(side(a, b, 0.12, 0.86, 0.012), C.glass, { part: Part.Glass, grad: 0 });
    f([[0, o.A1[1] + 0.03, o.B1[0]], [r, o.B1[1], o.B1[0]], [r, o.A1[1], o.A1[0]], [0, o.A1[1] + 0.03, o.A1[0]]], W, { ...PAINT, lines: [true, true, true, false] }); const w0 = h - 0.1, w1 = r - 0.05;
    f([[X(belt), belt, o.A0[0]], [0, belt, o.A0[0]], [0, o.A1[1] + 0.03, o.A1[0]], [r, o.A1[1], o.A1[0]]], W, { ...PAINT, edge: false }); f([[0, belt, o.B0[0]], [X(belt), belt, o.B0[0]], [r, o.B1[1], o.B1[0]], [0, o.B1[1] + 0.03, o.B1[0]]], W, { ...PAINT, edge: false });
    const pane = (a: V2, b: V2, d: number) => { const p = lerp2(a, b, 0.08), q = lerp2(a, b, 0.92), v: P3[] = [[w0, p[1], p[0] + d], [0, p[1], p[0] + d], [0, q[1] + 0.012, q[0] + d], [w1, q[1] + 0.012, q[0] + d]]; f(d < 0 ? v : [v[1], v[0], v[3], v[2]], C.glass, { part: Part.Glass, grad: 0, lines: [true, d > 0, true, d < 0] }); }; pane(o.A0, o.A1, -0.02); if (!van) pane(o.B0, o.B1, 0.02);
    // lamps, wheels, mirror
    k.pane(0.34, 0.12, s * (h - 0.42), o.nose - 0.12, F + 0.03, 0, -1, 0xfff4d2, { part: Part.Lamp }).pane(0.3, 0.12, s * (h - 0.4), o.tail - 0.12, B - 0.02, 0, 1, 0xc4493c, { part: Part.Lamp }).pane(0.14, 0.12, s * (h - 0.64), o.tail - 0.12, B - 0.02, 0, 1, W, { part: Part.Tint2 });
    for (const z of o.ax) { fan(k, 8, o.R + 0.07, s * (h + 0.006), o.R + 0.03, z, s, UNDER); round(k, o.R, 0.2, s * (h - 0.09), z, s); }
    k.box(0.14, 0.1, 0.08, s * (h + 0.07), belt + 0.02, o.A0[0] + 0.3, W, { ...PAINT, edge: false, skip: s > 0 ? 'bl' : 'br' });
  });
  k.box(o.W - 0.3, 0.12, 0.02, 0, o.y0 + 0.02, F - 0.012, UNDER, { edge: false, skip: 'b' }).box(o.W - 0.3, 0.12, 0.02, 0, o.y0 + 0.02, B + 0.012, UNDER, { edge: false, skip: 'b' });
}
/** somebody on two or three wheels: jacket in the second colour */
function rider(k: Kit, y: number, z: number, lean: number, helmet: boolean, feet: number) {
  k.at(0, y, z, 0, () => { k.box(0.36, 0.56, 0.22, 0, 0, 0, W, { ...JACKET, taper: [1.1, 0.9] }).box(0.2, 0.2, 0.2, 0, 0.62, -0.01, C.skin, { edge: false, grad: 0 }).box(0.26, 0.17, 0.27, 0, 0.74, 0.01, helmet ? C.white : 0x5b4636, { edge: false, grad: 0, taper: [0.7, 0.7] }); k.both((s) => k.beam([s * 0.2, 0.48, 0], [s * 0.24, 0.2, -0.46], 0.09, W, JACKET)); }, -lean);
  k.both((s) => k.beam([s * 0.1, y + 0.05, z], [s * 0.13, y - 0.02, z - 0.4], 0.14, 0x4a566a, { edge: false }).beam([s * 0.13, y - 0.02, z - 0.4], [s * 0.13, feet, z - 0.32], 0.11, 0x4a566a, { edge: false }));
}
const disc = (k: Kit, r: number, w: number, z: number, x = 0) => { k.cyl(r, r, w, x, r, z, C.black, { axis: 'x', seg: 8, caps: false, edge: false, grad: 0 }); k.both((s) => { fan(k, 8, r, x + (s * w) / 2, r, z, s, C.black); fan(k, 6, r * 0.5, x + s * (w / 2 + 0.01), r, z, s, C.clay2); }); };

/** kinds that share a mesh, and the flag that tells them apart */
const BODY: Record<number, readonly [body: string, flag: 0 | 1]> = { [CarKind.Sedan]: ['sedan', 0], [CarKind.Taxi]: ['sedan', 1], [CarKind.Hatchback]: ['hatch', 0], [CarKind.Suv]: ['suv', 0], [CarKind.Van]: ['van', 0], [CarKind.Minibus]: ['van', 1], [CarKind.Truck]: ['truck', 0], [CarKind.Scooter]: ['scooter', 0], [CarKind.Rickshaw]: ['rickshaw', 0], [CarKind.Bicycle]: ['bicycle', 0] };
const MAKE: Record<string, (k: Kit) => void> = {
  sedan(k) { car(k, CARS.sedan); k.bone = Show.On; k.box(0.46, 0.14, 0.18, 0, 1.45, 0.25, 0xffe9b0, { part: Part.Lamp, taper: [0.9, 0.7], skip: 'b' }); k.bone = 0; },
  hatch(k) { car(k, CARS.hatch); }, suv(k) { car(k, CARS.suv); k.both((s) => k.box(0.05, 0.05, 1.7, s * 0.6, 1.7, 0.7, UNDER, { edge: false, skip: 'b' })); },
  van(k) { car(k, CARS.van, true); k.bone = Show.On; k.both((s) => { for (let i = 0; i < 4; i++) k.pane(0.86, 0.62, s * 0.925, 1.78, -0.5 + i * 0.94, s, 0); }); k.bone = Show.Off; k.both((s) => k.pane(1.3, 1.5, s * 0.96, 1.26, 0.2, s, 0, 0xf2f2f2, { part: Part.Tint, lift: 0.045 })); k.bone = 0; k.pane(1.5, 0.6, 0, 1.8, 2.83, 0, 1); },
  truck(k) { k.box(0.9, 0.24, 6.6, 0, 0.5, 0.05, UNDER, { skip: 't' }).box(2.1, 1.75, 1.7, 0, 0.5, -2.55, W, { ...PAINT, taper: [0.94, 0.86], shift: 0.1 }).pane(1.75, 0.66, 0, 1.72, -3.32, 0, -1).box(2.2, 2.2, 4.7, 0, 0.82, 1.05, C.white, { grad: 0.05 }); k.both((s) => { k.pane(0.7, 0.6, s * 1.0, 1.72, -2.6, s, 0).pane(0.36, 0.14, s * 0.72, 0.78, -3.4, 0, -1, 0xfff4d2, { part: Part.Lamp }).pane(0.3, 0.12, s * 0.8, 0.68, 3.4, 0, 1, 0xc4493c, { part: Part.Lamp }).pane(0.14, 0.12, s * 0.56, 0.68, 3.4, 0, 1, W, { part: Part.Tint2 }); for (const z of [-2.5, 2.2]) round(k, 0.45, 0.26, s * 0.94, z, s, 10); }); k.box(1.9, 0.1, 0.1, 0, 0.6, 3.36, UNDER, { edge: false }); },
  scooter(k) { disc(k, 0.25, 0.11, -0.62); disc(k, 0.25, 0.12, 0.58); k.box(0.3, 0.34, 0.8, 0, 0.36, 0.44, W, { ...PAINT, taper: [0.8, 0.9] }).box(0.28, 0.08, 0.76, 0, 0.7, 0.34, UNDER, { edge: false }).box(0.3, 0.08, 0.7, 0, 0.26, -0.2, W, PAINT).box(0.36, 0.62, 0.1, 0, 0.32, -0.5, W, { ...PAINT, taper: [0.8, 1], shift: 0.06 }).beam([0, 0.28, -0.62], [0, 1.0, -0.4], 0.08, UNDER, { edge: false }).beam([-0.32, 1.02, -0.4], [0.32, 1.02, -0.4], 0.05, UNDER, { edge: false }).pane(0.16, 0.12, 0, 0.84, -0.52, 0, -1, 0xfff4d2, { part: Part.Lamp }).pane(0.16, 0.08, 0, 0.62, 0.86, 0, 1, 0xc4493c, { part: Part.Lamp }); rider(k, 0.78, 0.22, 0.05, true, 0.3); },
  bicycle(k) { for (const z of [-0.52, 0.52]) k.both((s) => { fan(k, 10, 0.34, s * 0.02, 0.34, z, s, C.black); fan(k, 10, 0.29, s * 0.026, 0.34, z, s, C.clay2); }); const t = (a: P3, b: P3) => k.beam(a, b, 0.045, W, { ...PAINT, edge: false }); t([0, 0.34, 0.52], [0, 0.3, 0.05]); t([0, 0.3, 0.05], [0, 0.88, 0.2]); t([0, 0.3, 0.05], [0, 0.8, -0.36]); t([0, 0.78, 0.18], [0, 0.82, -0.36]); t([0, 0.34, -0.52], [0, 1.02, -0.32]); k.beam([-0.27, 1.02, -0.36], [0.27, 1.02, -0.36], 0.04, UNDER, { edge: false }).box(0.16, 0.06, 0.26, 0, 0.88, 0.2, UNDER, { edge: false }); rider(k, 0.94, 0.2, 0.3, false, 0.3); },
  rickshaw(k) { disc(k, 0.24, 0.1, -1.05); disc(k, 0.24, 0.1, 0.8, -0.52); disc(k, 0.24, 0.1, 0.8, 0.52); k.box(0.7, 0.62, 0.5, 0, 0.36, -0.98, W, { ...PAINT, taper: [0.8, 0.8], shift: 0.06 }).box(1.24, 0.12, 2.0, 0, 0.32, 0.25, W, PAINT).box(1.24, 0.5, 0.7, 0, 0.44, 0.94, W, PAINT).box(1.1, 0.1, 0.5, 0, 0.72, 0.5, UNDER, { edge: false }).box(1.3, 0.12, 2.2, 0, 1.6, 0.18, W, { ...PAINT, taper: [0.9, 0.94] }).box(1.24, 0.62, 0.05, 0, 0.98, 1.24, W, PAINT); k.both((s) => { k.beam([s * 0.34, 0.95, -1.0], [s * 0.56, 1.62, -0.72], 0.05, UNDER, { edge: false }).beam([s * 0.58, 0.44, 0.1], [s * 0.6, 1.62, 0.1], 0.05, UNDER, { edge: false }).pane(0.16, 0.1, s * 0.46, 0.66, 1.31, 0, 1, 0xc4493c, { part: Part.Lamp }); }); k.pane(0.56, 0.5, 0, 1.28, -0.86, 0, -1).pane(0.18, 0.14, 0, 0.74, -1.23, 0, -1, 0xfff4d2, { part: Part.Lamp }); rider(k, 0.66, -0.1, 0.1, false, 0.42); },
};
const shapes = new Map<string, { g: THREE.BufferGeometry; n: number }>();
/** model of a body, shared by all who draw it */
export function carBody(name: string) { let s = shapes.get(name); if (!s) { const k = new Kit(); MAKE[name](k); const g = k.build(); if (!g.getAttribute('aBone')) g.setAttribute('aBone', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count), 1)); shapes.set(name, (s = { g, n: k.triangles })); } return s; }

/** white, clay, greys, and now and then a soft colour; never the blue of the trip */
const CAR_COLORS = [C.white, C.white, 0xd9dcdc, C.clay, C.clay2, 0xb4bdc6, C.shade, 0x7f8b97, C.dark, 0xf3f4f3, 0xa9bccb, 0xc9d3bf, 0xdcb8a4, 0xe8dcbf], BOXY = [C.white, C.white, C.clay, 0xd9dcdc, C.clay2, 0xc9d3bf], SCOOT = [C.white, 0xc98e78, C.dark, 0x8fa6bd, C.clay, 0xe6c98a], RICK = [0xe6c98a, 0x9db39a, 0xe6c98a, 0x8fa6bd];
const JACKETS = [0x8fa6bd, 0xd9a58c, 0x9db39a, 0x7f8b97, 0xe6c98a, 0xb7a5bd, 0xcfd6dc, 0x5f6975];
/** taxis of the street are calmer than the one of the trip */
const taxiColor = (body: number) => { const h = new THREE.Color(body).getHSL({ h: 0, s: 0, l: 0 }); return h.s > 0.4 && h.h > 0.05 && h.h < 0.19 && h.l > 0.3 ? 0xe8c678 : C.white; };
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

const SHOW = { bones: true, instanced: true, key: 'car', pars: 'attribute float iFlag;', vertex: `if ( ( aBone > ${Show.On}.5 && iFlag > 0.5 ) || ( aBone > 0.5 && aBone < ${Show.On}.5 && iFlag < 0.5 ) ) transformed = vec3( 0.0, 0.5, 0.0 );` };
interface Slot { pool: Pool; flag: THREE.InstancedBufferAttribute; n: number }
export class TrafficCars {
  readonly object = new THREE.Group();
  /** number of vehicles drawn; slots 0..count-1 */
  count = 0;
  /** one level of detail is enough for these; nothing is drawn beyond maxDistance */
  nearDistance = 55; maxDistance = 900;
  private pos: Float32Array; private info: Int32Array; private slots = new Map<string, Slot>(); private mat = solid(SHOW); private depth = shadowOf(SHOW); private taxi: number; private m = new THREE.Matrix4(); private e = new THREE.Euler();
  private eye = new THREE.Vector3(); private seen = false;
  /** `left` (side of the road) makes no difference to models as simple as these */
  constructor(readonly max: number, style: StyleProfile, _left: boolean) { this.pos = new Float32Array(max * 5); this.info = new Int32Array(max * 3); this.taxi = taxiColor(style.taxi.body); this.mat.uniforms2.uLit.value = 0; /* cars drive with the light off inside */ this.object.name = 'traffic-cars'; }
  /** x,y,z = road surface under the centre; heading as everywhere; pitch > 0 climbs. colorIndex = any stable integer */
  set(i: number, x: number, y: number, z: number, heading: number, pitch: number, kind: CarKind, colorIndex: number, braking: boolean, _wheelSpin = 0, _indicator = 0, _steer = 0): void { if (i < 0 || i >= this.max) return; this.pos.set([x, y, z, heading, pitch], i * 5); this.info.set([kind, colorIndex, braking ? 1 : 0], i * 3); if (i >= this.count) this.count = i + 1; }
  private slot(body: string, n: number): Slot {
    let s = this.slots.get(body); if (s && s.pool.max >= n) return s; s?.pool.dispose(); const cap = Math.min(this.max, Math.max(8, Math.ceil(n * 1.5))), g = new THREE.BufferGeometry().copy(carBody(body).g), flag = new THREE.InstancedBufferAttribute(new Uint8Array(cap), 1); g.setAttribute('iFlag', flag);
    const pool = new Pool(g, this.mat, cap); pool.mesh.name = body; pool.mesh.customDepthMaterial = this.depth; pool.mesh.onBeforeRender = (_r, _s, cam) => { cam.getWorldPosition(this.eye); this.object.worldToLocal(this.eye); this.seen = true; }; this.object.add(pool.mesh); this.slots.set(body, (s = { pool, flag, n: 0 })); return s;
  }
  private paint(kind: number, ci: number): number { const k = Math.abs(ci), of = (l: number[]) => l[k % l.length]; return kind === CarKind.Taxi ? this.taxi : kind === CarKind.Scooter || kind === CarKind.Bicycle ? of(SCOOT) : kind === CarKind.Rickshaw ? of(RICK) : kind === CarKind.Van || kind === CarKind.Minibus || kind === CarKind.Truck ? of(BOXY) : of(CAR_COLORS); }
  /** Fills the instance buffers. `eye` = camera position, by default where the last frame was seen from */
  commit(eye: { x: number; y: number; z: number } | undefined = this.seen ? this.eye : undefined): void {
    const N = Math.min(this.count, this.max), { pos, info } = this, on = new Uint8Array(N), need = new Map<string, number>();
    for (let i = 0; i < N; i++) { const b = BODY[info[i * 3]]; if (!b || (eye && Math.hypot(pos[i * 5] - eye.x, pos[i * 5 + 2] - eye.z) > this.maxDistance)) continue; on[i] = 1; need.set(b[0], (need.get(b[0]) ?? 0) + 1); }
    for (const s of this.slots.values()) s.n = 0;
    for (let i = 0; i < N; i++) {
      if (!on[i]) continue; const p = i * 5, kind = info[i * 3], ci = info[i * 3 + 1], [body, flag] = BODY[kind], s = this.slot(body, need.get(body)!), k = s.n++, two = kind >= CarKind.Scooter;
      s.pool.set(k, 0, 0, 0, 0, this.paint(kind, ci), two ? JACKETS[Math.abs(ci * 7 + 3) % JACKETS.length] : info[i * 3 + 2] ? 0xff3b2a : 0x9c4a42); s.pool.mesh.setMatrixAt(k, this.m.makeRotationFromEuler(this.e.set(pos[p + 4], -pos[p + 3], 0, 'YXZ')).setPosition(pos[p], pos[p + 1], pos[p + 2])); s.flag.setX(k, flag);
    }
    for (const s of this.slots.values()) { s.pool.commit(s.n); s.flag.needsUpdate = true; }
  }
  /** triangles of one instance, for budgets and tests */
  triangles(kind: CarKind, _far = false): number { return carBody(BODY[kind][0]).n; }
  dispose(): void { this.object.removeFromParent(); for (const s of this.slots.values()) s.pool.dispose(); this.slots.clear(); this.mat.dispose(); this.depth.dispose(); }
}
