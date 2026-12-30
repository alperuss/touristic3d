/**
 * Ambient water traffic as simple solids: small ferries, fishing boats, motor and sailing yachts, canal and river tour boats, longboats, lateen
 * sailers, rowing boats and a cargo ship for wide water. No design of anybody in particular. Routes and motion are the tested ones; every kind in use
 * is one instanced mesh, all wakes are one draw call.
 *
 *   const boats = new Boats({ loops: [{ path, water: 'sea' }], moored: [{ x, z, heading, kind: 'fishing' }], country: 'GR', seed: 7 });
 *   scene.add(boats.object); boats.update(frame);           // frame = FrameInfo
 *   boats.set(key, loops, moored); boats.drop(key);         // or in groups that come and go, e.g. per block
 */
import * as THREE from 'three';
import { G } from '../../core/env';
import { clamp, damp, lerp, rng, smooth, type PathPoint, type Polyline3 } from '../../core/math';
import type { FrameInfo, WorldPart } from '../../world/layer';
import { C, Kit, Part, Pool, solid, type Look, type P3 } from '../kit';

export type BoatKind = 'shuttle' | 'fishing' | 'yacht' | 'sail' | 'tour' | 'cargo' | 'longboat' | 'lateen' | 'row';
export type Water = 'sea' | 'wide' /* straits, bays: also cargo ships */ | 'river' | 'canal';
/** closed route (first point = last point) on the water surface; count defaults to a density that suits the length */
export interface BoatLoop { path: Polyline3; water: Water; count?: number; mix?: Partial<Record<BoatKind, number>>; speed?: number; /** metres a boat may leave the path sideways; default by kind of water */ room?: number }
export interface MooredBoat { x: number; z: number; y?: number; heading: number; kind?: BoatKind }

// --- models: front -z, waterline y = 0 ---------------------------------------------------------
const T1: Look = { part: Part.Tint, grad: 0 }, T2: Look = { part: Part.Tint2, grad: 0 }, W = 0xffffff, SH = [0x8fa6bd, 0xd9a58c, 0xe3e2dc, 0x9db39a, 0xe6c98a, 0x7d8a9a];
interface Hull { L: number; B: number; /** freeboard amidships, sheer of bow and stern */ fb: number; bow: number; stern: number; /** share of the breadth at the stern */ tail: number; rake: number; deck: number; deckCol?: number; side?: Look; strake?: Look; col?: number; draft?: number }
/** hull of four pieces a side with a coloured strake along the edge, deck and transom; returns the half breadth along the ship */
function hull(k: Kit, o: Hull) {
  const A = -o.L / 2, P: [number, number, number][] = [[0.03, A, o.fb + o.bow], [0.62, A + o.L * 0.16, o.fb + o.bow * 0.55], [0.96, A + o.L * 0.36, o.fb + o.bow * 0.12], [1, A + o.L * 0.68, o.fb], [o.tail, -A, o.fb + o.stern]], h = o.B / 2, d = o.draft ?? 0.3, col = o.col ?? W, part = o.side ?? T1;
  const at = (i: number, t: number): P3 => { const [w, z, top] = P[i]; return [h * w * lerp(0.72, 1, Math.min(1, t * 1.3)), lerp(-d, top, t), z + (i === 0 ? o.rake * (1 - t) : i === 1 ? o.rake * 0.3 * (1 - t) : 0)]; };
  k.both((s) => { const f = (q: P3[], c: number, l: Look & { lines?: boolean[] }) => { const p = q.map((v): P3 => [v[0] * s, v[1], v[2]]); k.face(s > 0 ? p : p.reverse(), c, l); };
    for (let i = 0; i < 4; i++) { f([at(i + 1, 0), at(i, 0), at(i, 0.78), at(i + 1, 0.78)], col, { ...part, lines: [false, false, true, false] }); f([at(i + 1, 0.78), at(i, 0.78), at(i, 1), at(i + 1, 1)], W, { ...(o.strake ?? { grad: 0 }), lines: [true, false, true, false] }); const y = o.deck, a = P[i], b = P[i + 1]; f([[h * b[0] * 0.96, y, b[1]], [h * a[0] * 0.96, y, a[1] + (i ? 0 : 0.2)], [0, y, a[1] + (i ? 0 : 0.2)], [0, y, b[1]]], o.deckCol ?? 0xd8c9ae, { edge: false, grad: 0 }); f([at(i, 1), at(i + 1, 1), [at(i + 1, 1)[0] * 0.95, y, P[i + 1][1]], [at(i, 1)[0] * 0.95, y, P[i][1] + 0.1]], C.clay2, { edge: false, grad: 0 }); }
    f([[0, -d, -A], [at(4, 0)[0], -d, -A], at(4, 1), [0, P[4][2], -A]], col, { ...part, lines: [false, true, true, false] }); });
  return (z: number) => { let i = 0; while (i < 3 && z > P[i + 1][1]) i++; return h * lerp(P[i][0], P[i + 1][0], clamp((z - P[i][1]) / (P[i + 1][1] - P[i][1]), 0, 1)); };
}
const lamp = (k: Kit, x: number, y: number, z: number, c = 0xfff4d2, r = 0.12) => k.box(r, r, r, x, y, z, c, { part: Part.Lamp, edge: false });
/** a person of two boxes, in the colour of a shirt */
const man = (k: Kit, x: number, y: number, z: number, sit: boolean, i: number) => { const u = sit ? 0.42 : 0.82; k.box(0.34, u, sit ? 0.5 : 0.22, x, y, z - (sit ? 0.12 : 0), 0x4a566a, { edge: false, grad: 0, skip: 'b' }).box(0.4, 0.58, 0.24, x, y + u, z, SH[Math.abs(i) % SH.length], { edge: false, grad: 0, skip: 'b' }).box(0.2, 0.24, 0.2, x, y + u + 0.62, z, C.skin, { edge: false, grad: 0, skip: 'b' }); };
/** cloth seen from both sides */
const cloth = (k: Kit, q: P3[], c: number, l: Look) => { k.face(q, c, l).face([...q].reverse(), c, { ...l, edge: false }); };
/** house with a dark band of windows */
const house = (k: Kit, w: number, l: number, z: number, y: number, h: number, n: number, o: Look & { col?: number; nose?: number } = {}) => { k.box(w, h, l, 0, y, z, o.col ?? W, { grad: 0, part: o.part, taper: [0.94, o.nose ?? 0.94], shift: o.nose ? (l * (1 - o.nose)) / 2 : 0, skip: 'b' }); const t = 0.55, x = (w / 2) * (1 - 0.06 * t); k.both((s) => { for (let i = 0; i < n; i++) k.pane((l / n) * 0.74, h * 0.42, s * x, y + h * t, z + (o.nose ? l * (1 - o.nose) * 0.25 : 0) + (i - (n - 1) / 2) * (l / n) * 0.92, s, 0); }); k.pane(w * 0.78, h * 0.44, 0, y + h * t, z - (l / 2) * (1 - (1 - (o.nose ?? 0.94)) * (o.nose ? 1.9 : 1) * t), 0, -1); };

interface Spec { L: number; B: number; speed: number; roll: number; heel?: number; wake: number; tintA: number[]; tintB: number[]; make(k: Kit): void }
const SOFT = [C.white, C.white, C.clay, 0x8fa6bd, 0x5d7896, 0xc98e78, 0x9db39a];
export const BOATS: Record<BoatKind, Spec> = {
  fishing: { L: 9.2, B: 3.1, speed: 3, roll: 1, wake: 0.6, tintA: SOFT, tintB: [0xc98e78, 0x5d7896, 0xe6c98a, 0x7fa08c], make(k) { hull(k, { L: 9.2, B: 3.1, fb: 0.95, bow: 0.8, stern: 0.15, tail: 0.75, rake: 0.8, deck: 0.7, strake: T2 }); house(k, 1.8, 2.0, -0.7, 0.7, 1.9, 2); k.box(2.0, 0.09, 2.5, 0, 2.55, -0.6, W, T2).box(1.3, 0.4, 1.1, 0, 0.7, 1.7, C.clay2).beam([0, 2.6, -0.4], [0, 5.0, -0.4], 0.09, C.white, { edge: false }).beam([0, 3.0, -0.3], [0, 4.2, 3.4], 0.07, C.white, { edge: false }); man(k, 0.6, 0.7, 3.1, false, 1); lamp(k, 0, 5.0, -0.4); } },
  shuttle: { L: 18, B: 5, speed: 4.6, roll: 0.45, wake: 0.95, tintA: [C.white], tintB: [0x8fa6bd, 0x9db39a, 0xe6c98a, 0x5d7896], make(k) { hull(k, { L: 18, B: 5, fb: 1.0, bow: 0.95, stern: 0.1, tail: 0.8, rake: 1.3, deck: 0.8, strake: T2 }); house(k, 4.1, 11, 1.2, 0.8, 2.3, 6); k.box(4.7, 0.12, 12.6, 0, 3.1, 1.6, W); house(k, 2.5, 2.4, -3, 3.22, 1.9, 1, { nose: 0.8 }); k.box(2.8, 0.1, 2.8, 0, 5.12, -2.9, W).box(1.1, 1.3, 1.2, 0, 3.2, 1.2, W, { ...T2, taper: [0.8, 0.8] }).beam([0, 5.2, -2.6], [0, 6.6, -2.4], 0.08, C.white, { edge: false }); for (const [i, z] of [3.4, 4.6, 5.8].entries()) for (const x of [-1.3, -0.4, 0.5, 1.4]) if ((i * 5 + x * 10) % 3 > -2) man(k, x, 3.22, z, true, i * 3 + Math.round(x * 4)); lamp(k, 0, 6.5, -2.4); k.both((s) => lamp(k, s * 2.1, 3.0, -4.2, s > 0 ? 0x3fbf7a : 0xd8402c)); } },
  yacht: { L: 14.5, B: 4.3, speed: 6.5, roll: 0.5, wake: 1, tintA: [C.white, C.white, C.clay, 0x5f6975], tintB: [C.white], make(k) { hull(k, { L: 14.5, B: 4.3, fb: 1.35, bow: 0.75, stern: -0.15, tail: 0.9, rake: 2.2, deck: 1.2 }); house(k, 3.1, 6.6, 0.8, 1.2, 1.5, 3, { nose: 0.72 }); k.box(3.2, 0.1, 5.4, 0, 2.7, 1.8, W).box(2.6, 0.5, 1.2, 0, 2.8, 0.2, W, { taper: [0.9, 0.5] }); k.both((s) => k.beam([s * 1.4, 2.8, 3.6], [s * 1.1, 4.0, 3.0], 0.12, W, { edge: false })); k.box(2.4, 0.12, 0.5, 0, 4.0, 3.0, W); man(k, 0.5, 2.8, 1.4, false, 2); lamp(k, 0, 4.15, 3); } },
  sail: { L: 11, B: 3.4, speed: 2.6, roll: 0.7, heel: 0.15, wake: 0.45, tintA: [C.white, C.white, 0x5d7896, C.clay], tintB: [C.white, C.white, C.white, 0xc98e78, 0x8fa6bd], make(k) { hull(k, { L: 11, B: 3.4, fb: 0.95, bow: 0.4, stern: 0, tail: 0.7, rake: 1.4, deck: 0.92 }); k.box(1.7, 0.45, 3.6, 0, 0.92, -0.4, W, { taper: [0.85, 0.8] }); k.cyl(0.08, 0.05, 14.0, 0, 0.95, -1.0, C.clay2, { seg: 6, edge: false }).beam([0, 2.1, -0.9], [0, 2.1, 3.9], 0.12, C.clay2, { edge: false }); cloth(k, [[0, 2.25, -0.88], [0.25, 2.25, 3.8], [0.5, 6.5, 2.5], [0, 14.6, -0.85]], W, { grad: 0.05 }); cloth(k, [[0, 1.5, -5.2], [0.55, 1.6, -0.9], [0.4, 6.4, -1.8], [0, 13.0, -1.05]], W, T2); man(k, 0.7, 0.75, 3.4, true, 3); man(k, -0.7, 0.75, 2.5, true, 0); lamp(k, 0, 15.0, -1.0); } },
  tour: { L: 19, B: 4.2, speed: 2.4, roll: 0.15, wake: 0.55, tintA: [0x5d7896, C.white, 0x7fa08c, 0x98a1a8], tintB: [C.white, 0xe6c98a], make(k) { hull(k, { L: 19, B: 4.2, fb: 0.82, bow: 0.3, stern: 0.08, tail: 0.86, rake: 0.9, deck: 0.3, strake: T2 }); house(k, 3.5, 12.4, 1, 0.3, 1.75, 7, { nose: 0.9 }); k.box(3.3, 0.08, 11, 0, 2.03, 1.6, W); for (let i = 0; i < 4; i++) k.box(2.4, 0.03, 1.9, 0, 2.11, -2 + i * 2.5, C.glass, { part: Part.Glass, skip: 'b' }); man(k, 0.4, 0.3, -6.6, false, 4); lamp(k, 0, 1.3, -8.9); } },
  longboat: { L: 13.5, B: 1.95, speed: 3.6, roll: 0.6, wake: 0.6, tintA: [0xa98258, 0xb99a72, 0x8a6f52], tintB: [0xc98e78, 0xe6c98a, 0x9db39a, 0x8fa6bd], make(k) { hull(k, { L: 13.5, B: 1.95, fb: 0.55, bow: 1.4, stern: 0.35, tail: 0.5, rake: 1.6, deck: 0.18, strake: T2, deckCol: 0xb99a72 }); k.both((s) => { for (const z of [-3, 0, 3]) k.beam([s * 0.8, 0.5, z], [s * 0.75, 1.95, z], 0.06, C.timber, { edge: false }); }); k.both((s) => cloth(k, s > 0 ? [[0.95, 1.9, 3.3], [0.95, 1.9, -3.3], [0, 2.25, -3.3], [0, 2.25, 3.3]] : [[0, 2.25, 3.3], [0, 2.25, -3.3], [-0.95, 1.9, -3.3], [-0.95, 1.9, 3.3]], W, T2)); for (let i = 0; i < 5; i++) man(k, i % 2 ? 0.4 : -0.4, 0.18, -2.2 + i * 1.1, true, i); man(k, 0, 0.35, 5.2, false, 2); lamp(k, 0, 1.8, 3.2); } },
  lateen: { L: 10, B: 3, speed: 2.2, roll: 0.6, heel: 0.1, wake: 0.35, tintA: [C.white, C.clay, 0x8fa6bd, 0xb99a72], tintB: [C.white, 0xf3e6c8], make(k) { hull(k, { L: 10, B: 3, fb: 0.7, bow: 0.75, stern: 0.35, tail: 0.6, rake: 0.8, deck: 0.45, strake: { grad: 0 }, deckCol: 0xb99a72 }); k.cyl(0.1, 0.07, 6.6, 0, 0.45, -1.8, C.timber, { seg: 6, edge: false }).beam([0, 1.5, -5.4], [0, 11.2, 2.2], 0.12, C.timber, { edge: false }); cloth(k, [[0, 1.6, -5.2], [0.7, 1.9, 2.6], [0.3, 6.6, 2.5], [0, 11.0, 2.05]], W, T2); for (let i = 0; i < 3; i++) man(k, i % 2 ? 0.8 : -0.8, 0.45, 0.4 + i * 1.1, true, i + 2); lamp(k, 0, 1.6, 4.2); } },
  row: { L: 4.6, B: 1.5, speed: 1.1, roll: 1.2, wake: 0.15, tintA: [C.white, 0x8fa6bd, 0xc98e78, 0x9db39a], tintB: [C.white], make(k) { hull(k, { L: 4.6, B: 1.5, fb: 0.48, bow: 0.3, stern: 0.1, tail: 0.62, rake: 0.45, draft: 0.2, deck: 0.15, deckCol: 0xb99a72 }); man(k, 0, 0.15, 0.25, true, 0); man(k, 0, 0.15, 1.5, true, 3); k.both((s) => k.beam([s * 0.2, 0.7, 0.3], [s * 2.0, 0.02, -0.2], 0.05, C.timber, { edge: false })); lamp(k, 0, 0.7, 2.1, 0xfff4d2, 0.08); } },
  cargo: { L: 128, B: 19, speed: 5, roll: 0.05, wake: 0.8, tintA: [0x5d7896, 0x98a1a8, 0xb98370, 0x5f6975], tintB: [C.white], make(k) { hull(k, { L: 128, B: 19, fb: 6.4, bow: 3.6, stern: 1.4, tail: 0.86, rake: 5, draft: 1, deck: 6, deckCol: C.clay2 }); const r = rng(5); for (let i = 0; i < 12; i++) for (const x of [-5.6, 0, 5.6]) { const h = Math.floor(1 + r() * 3.4) * 2.6; k.box(5.2, h, 5.9, x * (i ? 1 : 0.62), 6.2, -46 + i * 7, [C.clay, 0x8fa6bd, C.clay2, 0xd9a58c, C.white, 0x9db39a, 0xe6c98a][Math.floor(r() * 7)], { skip: 'b' }); } k.box(16, 14, 9, 0, 6.4, 46.5, W); for (let i = 0; i < 4; i++) k.pane(14, 1.2, 0, 9.4 + i * 2.8, 42, 0, -1); k.box(19, 2.6, 6, 0, 20.4, 46, W); k.pane(17.5, 1.3, 0, 21.9, 43, 0, -1).box(4, 6, 4, 0, 20, 54, C.shade, { taper: [0.9, 0.8] }).beam([0, 23, 46], [0, 31, 46], 0.4, C.white, { edge: false }); lamp(k, 0, 31, 46, 0xfff4d2, 0.7); lamp(k, 0, 22, -57, 0xfff4d2, 0.7); k.beam([0, 9, -57], [0, 22, -57], 0.35, C.white, { edge: false }); } },
};
const LONG = new Set(['TH', 'VN', 'LA', 'KH', 'MM', 'ID', 'MY', 'PH', 'BD', 'IN', 'LK']), LATEEN = new Set(['EG', 'SD', 'OM', 'AE', 'QA', 'KW', 'BH', 'YE', 'SA', 'IQ', 'IR', 'KE', 'TZ', 'MZ', 'MG', 'SO', 'DJ', 'ER', 'PK', 'MV']);
/** which boats one expects on a kind of water in a country */
export function boatMix(water: Water, country = ''): Partial<Record<BoatKind, number>> {
  const m: Partial<Record<BoatKind, number>> = water === 'canal' ? { tour: 3, row: 1.6, longboat: 0 } : water === 'river' ? { tour: 4, shuttle: 1, yacht: 0.7, row: 0.5 } : { shuttle: 1.8, fishing: 2.6, yacht: 1.4, sail: 3, ...(water === 'wide' ? { cargo: 0.7 } : {}) };
  if (LONG.has(country)) { m.longboat = water === 'canal' ? 4 : 3; if (water !== 'canal' && m.sail) m.sail = 0.8; } if (LATEEN.has(country)) { m.lateen = 3.5; m.sail = 0.4; }
  return m;
}

// ---------------------------------------------------------------------------------------
const geos = new Map<BoatKind, THREE.BufferGeometry>();
export const boatGeometry = (k: BoatKind) => { let g = geos.get(k); if (!g) { const b = new Kit(); BOATS[k].make(b); geos.set(k, (g = b.build())); } return g; };
interface Lane { path: Polyline3; v: number; room: number }
interface Boat { kind: BoatKind; group: number; loop: Lane | null; s0: number; lane: number; v: number; ph: number; a: number; b: number; size: number; push: number; x: number; y: number; z: number; h: number; seen: number }

const DEF = { sea: 3.6, wide: 4.2, river: 2.5, canal: 1.7 }, GAP = { sea: 130, wide: 170, river: 120, canal: 70 }, ROOM = { sea: 30, wide: 60, river: 6, canal: 1 };
/** the material of all foam on the water */
export const foam = () => new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true });
/** foam of a moving boat: two arms and a churned strip, in units of its breadth and length; fades out behind */
function wakeGeometry(): THREE.BufferGeometry {
  const p: number[] = [], c: number[] = [], ix: number[] = [], strip = (rows: readonly (readonly [x0: number, x1: number, z: number, a: number])[]) => { rows.forEach(([x0, x1, z, a], i) => { if (i) { const n = p.length / 3; ix.push(n - 2, n, n - 1, n - 1, n, n + 1); } p.push(x0, 0.06, z, x1, 0.06, z); c.push(1, 1, 1, a, 1, 1, 1, a); }); };
  strip([[-0.36, 0.36, 0.44, 0.75], [-0.42, 0.42, 0.9, 0.45], [-0.5, 0.5, 2.2, 0]]); for (const s of [-1, 1]) strip([[s * 0.3, s * 0.42, -0.36, 0.1], [s * 0.5, s * 0.72, 0.1, 0.7], [s * 0.85, s * 1.15, 0.8, 0.5], [s * 1.9, s * 2.35, 2.6, 0]]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 4)); g.setIndex(ix); return g;
}

export class Boats implements WorldPart {
  readonly object = new THREE.Group(); boats: Boat[] = []; readonly max: number;
  private mat = solid({ instanced: true }); private wakeMat = foam(); private batches = new Map<BoatKind, Pool>(); private wakes: THREE.InstancedMesh; private country: string; private seed: number;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private sc = new THREE.Vector3(1, 1, 1); private p = new THREE.Vector3(); private o: PathPoint = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 }; private t = 0;
  /** keep-clear circle, usually the traveller's ferry: boats give way to it, boats at the quay make room */
  avoid: { x: number; z: number; r: number } | null = null;

  /** max = boats drawn at the same time, the nearest win */
  constructor(o: { loops?: BoatLoop[]; moored?: MooredBoat[]; country?: string; seed?: number; max?: number } = {}) {
    this.object.name = 'boats'; this.max = o.max ?? 60; this.country = o.country ?? ''; this.seed = o.seed ?? 1; this.wakes = new THREE.InstancedMesh(wakeGeometry(), this.wakeMat, this.max); this.wakes.frustumCulled = false; this.wakes.renderOrder = 1; this.wakes.count = 0; this.wakes.visible = false; this.object.add(this.wakes);
    if (o.loops?.length || o.moored?.length) this.set(0, o.loops ?? [], o.moored);
  }

  /**
   * (Re)places a group of boats. keep: boats of the group that are still on one of the new loops sail on from where they are,
   * for loops that grow while the map loads.
   */
  set(group: number, loops: BoatLoop[], moored: MooredBoat[] = [], keep = false) {
    const r = rng((this.seed * 6151 + 17) ^ Math.imul(group | 0, 2654435761)), old = keep ? this.boats.filter((b) => b.group === group && b.loop) : []; this.drop(group);
    const make = (kind: BoatKind, b: Partial<Boat>): Boat => { const S = BOATS[kind]; return { kind, group, loop: null, s0: 0, lane: 0, v: 0, ph: r() * 100, a: S.tintA[Math.floor(r() * S.tintA.length)], b: S.tintB[Math.floor(r() * S.tintB.length)], size: kind === 'cargo' ? 1 : lerp(0.92, 1.1, r()), push: 0, x: 0, y: 0, z: 0, h: 0, seen: 0, ...b }; };
    const p = this.o, stay = new Map<BoatLoop, { b: Boat; at: number }[]>(); let left = this.max;
    for (const b of old) { let best = 18, at = -1, on: BoatLoop | null = null; for (const l of loops) for (let s = 0; s < l.path.length; s += 5) { l.path.at(s, p); const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < best && Math.cos(p.heading - b.h) > 0.5) { best = d; at = s; on = l; } } if (on) { for (let s = at - 2.5, e = at + 2.5; s <= e; s += 0.25) { on.path.at(s, p); const d = Math.hypot(p.x - b.x, p.z - b.z); if (d < best) { best = d; at = s; } } const q = stay.get(on); if (q) q.push({ b, at }); else stay.set(on, [{ b, at }]); } }
    for (const l of loops) {
      const len = l.path.length, L: Lane = { path: l.path, v: l.speed ?? DEF[l.water], room: l.room ?? ROOM[l.water] }, n = Math.min(Math.max(left, stay.get(l)?.length ?? 0), l.count ?? clamp(Math.round(len / GAP[l.water]), 1, 14)), mix = Object.entries(l.mix ?? boatMix(l.water, this.country)) as [BoatKind, number][], sum = mix.reduce((a, [, w]) => a + w, 0); if (!mix.length || n <= 0 || len < 20) continue; let cargo = 0, have = 0; const taken: number[] = [];
      for (const { b, at } of stay.get(l) ?? []) { this.boats.push({ ...b, loop: L, s0: at - L.v * this.t - Math.sin(this.t * 0.021 + b.ph) * 14, lane: clamp(b.lane, -L.room, L.room) }); taken.push(at); have++; left--; }
      for (let k = have; k < n; k++) {
        let v = r() * sum, kind = mix[0][0]; for (const [q, w] of mix) if ((v -= w) <= 0) { kind = q; break; } if (kind === 'cargo' && (cargo++ || len < 900)) kind = mix.some((q) => q[0] === 'sail') ? 'sail' : mix[0][0]; const s0 = (k + 0.25 + r() * 0.5) / n * len, wide = Math.min(l.water === 'canal' ? 0.6 : l.water === 'river' ? 6 : 16, L.room); if (taken.some((q) => Math.abs(q - s0) < 60)) continue;
        this.boats.push(make(kind, { loop: L, s0: s0 - L.v * this.t, lane: (r() - 0.5) * wide })); left--; }
    }
    for (const w of moored) { if (left-- <= 0) break; const ks: BoatKind[] = ['fishing', 'yacht', 'sail', 'fishing', 'row']; this.boats.push(make(w.kind ?? ks[Math.floor(r() * ks.length)], { x: w.x, y: w.y ?? 0, z: w.z, h: w.heading })); }
    this.grow();
  }
  drop(group: number) { this.boats = this.boats.filter((b) => b.group !== group); }
  /** instance buffers for every kind in use */
  private grow() {
    const count = new Map<BoatKind, number>(); for (const b of this.boats) count.set(b.kind, (count.get(b.kind) ?? 0) + 1);
    for (const [k, c] of count) { const old = this.batches.get(k), need = Math.min(c, this.max); if (old && old.max >= need) continue; old?.dispose(); const p = new Pool(new THREE.BufferGeometry().copy(boatGeometry(k)), this.mat, Math.min(this.max, Math.max(4, Math.ceil(need * 1.5)))); p.mesh.name = k; p.mesh.visible = false; this.object.add(p.mesh); this.batches.set(k, p); }
  }

  update(f: Pick<FrameInfo, 'dt' | 'time' | 'camera'>) {
    this.t = f.time; const t = f.time, cam = f.camera.position, used = new Map<BoatKind, number>(), wind = G.gEnv[3]; let w = 0;
    const close = this.boats.filter((b) => b.seen < 900), list = this.boats.length > this.max ? [...this.boats].sort((a, b) => a.seen - b.seen) : this.boats; let drawn = 0;
    for (const b of list) {
      const S = BOATS[b.kind], B = this.batches.get(b.kind)!; let v = 0;
      if (b.loop) {
        const L = b.loop.path, len = L.length, V = b.loop.v, room = b.loop.room, s = (((b.s0 + V * t + Math.sin(t * 0.021 + b.ph) * 14) % len) + len) % len; v = V + Math.cos(t * 0.021 + b.ph) * 0.29;
        const span = Math.max(8, S.L * 0.9), at = (q: number) => L.at(((q % len) + len) % len, this.o), a = at(s - span / 2), ax = a.x, az = a.z, e = at(s + span / 2), dx = e.x - ax, dz = e.z - az, d = Math.hypot(dx, dz) || 1, m = at(s);
        b.h = Math.atan2(dx, -dz); b.y = m.y; let x = m.x - dz / d * b.lane, z = m.z + dx / d * b.lane;
        // give way: slide sideways as far as the water allows, never jump
        let want = 0; const from = (qx: number, qz: number, near: number) => { const px = x - qx, pz = z - qz, dd = Math.hypot(px, pz); if (dd < near) want += (near - dd) * (px * -dz + pz * dx >= 0 ? 1 : -1); }; if (this.avoid) from(this.avoid.x, this.avoid.z, this.avoid.r + S.L * 0.5 + 25);
        if (b.seen < 900) for (const c of close) if (c !== b) from(c.x, c.z, (S.L + BOATS[c.kind].L) * 0.5 + 6);
        b.push += (clamp(want, -room - b.lane, room - b.lane) - b.push) * damp(0.5, f.dt); x += -dz / d * b.push; z += dx / d * b.push; b.x = x; b.z = z;
      }
      const dist = Math.hypot(b.x - cam.x, b.z - cam.z); b.seen = dist; if (dist > (b.kind === 'cargo' ? 9000 : 3500) || drawn >= this.max) continue;
      if (!b.loop && this.avoid && Math.hypot(b.x - this.avoid.x, b.z - this.avoid.z) < this.avoid.r + S.L * 0.5) continue; const i = used.get(b.kind) ?? 0; if (i >= B.max) continue; drawn++; used.set(b.kind, i + 1);
      const R = S.roll * (0.5 + wind), tt = t + b.ph; this.e.set(R * Math.sin(tt * 0.9) * 0.018, -b.h, R * Math.sin(tt * 1.15 + 1) * 0.045 - (S.heel && b.loop ? S.heel : 0)); this.q.setFromEuler(this.e); this.sc.setScalar(b.size); this.m.compose(this.p.set(b.x, b.y + R * Math.sin(tt * 1.3) * 0.05, b.z), this.q, this.sc);
      B.set(i, b.x, b.y, b.z, b.h, b.a, b.b); B.mesh.setMatrixAt(i, this.m);
      if (v > 0.8 && dist < 1500) { const k = smooth(v / 3.2) * S.wake; this.e.set(0, -b.h, 0); this.m.compose(this.p.set(b.x, b.y, b.z), this.q.setFromEuler(this.e), this.sc.set(S.B * b.size * (0.7 + 0.3 * k), 1, S.L * b.size * (0.5 + 0.6 * k))); this.wakes.setMatrixAt(w++, this.m); }
    }
    for (const [k, B] of this.batches) B.commit(used.get(k) ?? 0); this.wakes.count = w; this.wakes.visible = w > 0; this.wakes.instanceMatrix.needsUpdate = true;
  }
  /** shared model geometry stays cached; everything per instance is freed */
  dispose() { this.object.removeFromParent(); this.mat.dispose(); this.wakeMat.dispose(); for (const b of this.batches.values()) b.dispose(); this.batches.clear(); this.boats = []; this.wakes.geometry.dispose(); this.wakes.dispose(); }
}
