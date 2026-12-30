/**
 * Runtime of a trip vehicle. The whole vehicle is one mesh for the body, one for the panes and one for the displays; whatever moves (sections of a
 * tram, door leaves, wheels, level platforms) is a rigid bone in a small uniform array. All bones are computed relative to the vehicle centre in
 * double precision, so nothing jitters far from the origin.
 */
import * as THREE from 'three';
import { VEHICLES, type VehicleKind, type VehicleSpec } from '../../contracts';
import { clamp, smooth, type PathPoint, type Polyline3 } from '../../core/math';
import { Kit, Part, shadowOf, solid, type Solid, type SolidOptions } from '../kit';
import { curvature, frameHeading, mirrorSpec, placeRigid, placeSections, sectionAt, type SectionDef, type V3, type Vehicle, type VehicleOptions, type VehicleState } from './base';
import { Passengers, type Place } from '../people/passengers';

export type { Place };
/** most bones a vehicle can have; the shader is the same for all */
export const BONES = 40;
export interface Ctx { path: Polyline3; s: number; /** section frames relative to the group */ rel: THREE.Matrix4[]; /** world -> group */ inv: THREE.Matrix4; /** right, left */ open: [number, number]; blink: [boolean, boolean]; steer: number; /** lean of a sprung body */ tilt: THREE.Matrix4; time: number }
export type Bone = (c: Ctx, out: THREE.Matrix4) => void;
export type Region = 'front' | 'num' | 'next' | 'word';
export interface Sign { r: Region; at: V3; w: number; h: number; nx: number; nz: number; bone?: number; /** > 0 looks down */ tilt?: number }
export interface Model {
  body: Kit; glass: Kit; signs: Sign[]; sections: SectionDef[]; bones: Bone[]; /** `section` = bone that carries the person */ places: Place[];
  /** bone that carries the floor at z where it is not the section */ level?: (z: number) => number;
  /** axles of a sprung road vehicle and how soft it is; nobody leans on rails */ road?: { zA: number; zB: number; soft: number; kneel: number };
}

// --- bone recipes ---------------------------------------------------------------------------
const T = new THREE.Matrix4(), E = new THREE.Euler();
export const section = (i: number): Bone => (c, o) => { o.copy(c.rel[i]); };
export const sprung: Bone = (c, o) => { o.multiplyMatrices(c.rel[0], c.tilt); };
/** running gear riding on the track between z - wb/2 and z + wb/2 */
export const bogie = (z: number, wb: number): Bone => (c, o) => { placeRigid(c.path, c.s, z - wb / 2, z + wb / 2, o); o.premultiply(c.inv); };
export const wheel = (x: number, z: number, r: number, steered: boolean): Bone => (c, o) => { o.copy(c.rel[0]).multiply(T.makeRotationFromEuler(E.set((-c.s / r) % (Math.PI * 2), steered ? -c.steer : 0, 0, 'YXZ')).setPosition(x, r, z)); };
/** leaf that slides towards dir; plug > 0: it first comes out by that much and runs outside */
export const slide = (parent: Bone, side: 1 | -1, dir: 1 | -1, travel: number, plug: number): Bone => (c, o) => { parent(c, o); const q = c.open[side > 0 ? 0 : 1]; if (q <= 0) return; const a = plug ? smooth(clamp(q / 0.24, 0, 1)) : 0, b = smooth(plug ? clamp((q - 0.14) / 0.86, 0, 1) : q); o.multiply(T.makeTranslation(side * plug * a, 0, dir * travel * b)); };
/** bus leaf of width w from the jamb at z towards dir: turns by a quarter and parks inside against the jamb */
export const swingIn = (parent: Bone, side: 1 | -1, x: number, z: number, dir: 1 | -1, w: number): Bone => (c, o) => {
  parent(c, o); const q = smooth(c.open[side > 0 ? 0 : 1]); if (q <= 0) return; const a = q * Math.PI * 0.49;
  o.multiply(T.makeRotationY(side * dir * a).setPosition(side * (x - (w * Math.sin(a)) / 2 - 0.03 * q), 0, z + dir * ((w * Math.cos(a)) / 2 + 0.02 * q))).multiply(T.makeTranslation(-side * x, 0, -(z + (dir * w) / 2)));
};
/** car door on a hinge at x, z */
export const hinge = (parent: Bone, side: 1 | -1, x: number, z: number, angle: number): Bone => (c, o) => { parent(c, o); const q = smooth(c.open[side > 0 ? 0 : 1]); if (q > 0) o.multiply(T.makeRotationY(side * angle * q).setPosition(side * x, 0, z)).multiply(T.makeTranslation(-side * x, 0, -z)); };
/** level platform around z in a leaning (sheared) body */
export const level = (i: number, z: number): Bone => (c, o) => { o.copy(c.rel[i]); const e = o.elements; e[13] += e[9] * z; e[9] = 0; };
/** lit indicator: the lamp is folded away while it is dark */
export const blinker = (parent: Bone, side: 1 | -1): Bone => (c, o) => { if (c.blink[side > 0 ? 0 : 1]) parent(c, o); else o.makeScale(0, 0, 0); };

// --- materials ------------------------------------------------------------------------------
const PARS = `uniform vec4 uB[ ${BONES * 3} ];`, ROW = (v: string, s: string) => `vec3( dot( uB[ q ]${s}, ${v} ), dot( uB[ q + 1 ]${s}, ${v} ), dot( uB[ q + 2 ]${s}, ${v} ) )`;
const NORMAL = `{ int q = int( aBone + 0.5 ) * 3; objectNormal = ${ROW('objectNormal', '.xyz')}; }`, VERTEX = `{ int q = int( aBone + 0.5 ) * 3; vec4 h = vec4( transformed, 1.0 ); transformed = ${ROW('h', '')}; }`;
function patch(m: Solid, pars: string, end: string): Solid { const before = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${pars}`).replace('#include <opaque_fragment>', `${end}\n#include <opaque_fragment>`); }; return m; }
/** From outside a pane is a flat blue tone through which one sees the seats, from inside it is hardly there. */
export function paneMaterial(o: SolidOptions = {}): Solid {
  const m = solid({ ...o, key: `${o.key ?? ''}pane`, transparent: true, side: THREE.DoubleSide }); m.depthWrite = false; m.forceSinglePass = true;
  return patch(m, '', 'diffuseColor.a = gl_FrontFacing ? mix( mix( 0.5, 0.2, gEnv.y ), 0.86, pow( 1.0 - abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) ), 3.0 ) ) : 0.07;');
}
/** Displays: a small canvas for the writing, shines by itself. */
export class Board {
  static readonly W = 512; static readonly H = 176;
  static readonly R: Record<Region, readonly [number, number, number, number]> = { front: [0, 0, 400, 64], num: [404, 0, 108, 64], next: [0, 66, 512, 86], word: [0, 154, 96, 22] };
  readonly texture: THREE.CanvasTexture; private c: CanvasRenderingContext2D;
  constructor() { const q = document.createElement('canvas'); q.width = Board.W; q.height = Board.H; this.c = q.getContext('2d')!; this.texture = new THREE.CanvasTexture(q); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 4; }
  private font(px: number, w = 700) { this.c.font = `${w} ${px}px "Noto Sans","Noto Sans CJK SC","Noto Sans JP","Noto Sans Arabic",system-ui,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif`; }
  /** one line in a box: smaller first, then narrower, at last cut */
  private line(t: string, x: number, y: number, w: number, px: number, color: string, align: 'left' | 'center' = 'left', weight = 700) {
    const c = this.c; let s = px; this.font(s, weight); let m = c.measureText(t).width; if (m > w) { s = Math.max(px * 0.6, (px * w) / m); this.font(s, weight); m = c.measureText(t).width; } const k = Math.max(0.72, Math.min(1, w / (m || 1)));
    if (m * k > w + 1) { while (t.length > 2 && c.measureText(`${t}…`).width * k > w) t = t.slice(0, -1).trimEnd(); t += '…'; m = c.measureText(t).width; }
    c.save(); c.translate(align === 'center' ? x + (w - m * k) / 2 : x, y + s * 0.35); c.scale(k, 1); c.fillStyle = color; c.textAlign = 'left'; c.fillText(t, 0, 0); c.restore();
  }
  private chip(ref: string, x: number, y: number, h: number, max: number, back: string, ink: string): number { this.font(h * 0.78, 800); const c = this.c, w = Math.min(max, Math.max(h * 1.1, c.measureText(ref).width + h * 0.5)); c.fillStyle = back; c.beginPath(); c.roundRect(x, y, w, h, h * 0.16); c.fill(); this.line(ref, x + h * 0.14, y + h / 2, w - h * 0.28, h * 0.78, ink, 'center', 800); return w; }
  signs(ref: string, head: string, color: string, ink: string) {
    const c = this.c; for (const r of ['front', 'num'] as const) { const [x, y, w, h] = Board.R[r]; c.fillStyle = '#131a2b'; c.fillRect(x, y, w, h); let u = x + 8; if (ref) { if (r === 'num' || !head) { this.chip(ref, x + 8, y + 8, h - 16, w - 16, color, ink); continue; } u += this.chip(ref, u, y + 8, h - 16, w * 0.34, color, ink) + 12; } if (r === 'front') this.line(head, u, y + h / 2, x + w - u - 8, h * 0.62, '#ffbe45', u > x + 8 ? 'left' : 'center'); }
    this.texture.needsUpdate = true;
  }
  next(ref: string, name: string, color: string, ink: string) { const [x, y, w, h] = Board.R.next, c = this.c; c.fillStyle = '#eef2f8'; c.fillRect(x, y, w, h); let u = x + 14; if (ref) u += this.chip(ref, u, y + 17, h - 34, 130, color, ink) + 14; this.line(name, u, y + h / 2, x + w - u - 14, 42, '#14234f'); this.texture.needsUpdate = true; }
  /** the lamp on the roof of a taxi */
  word(t: string) { const [x, y, w, h] = Board.R.word, c = this.c; c.fillStyle = '#fff1c9'; c.fillRect(x, y, w, h); this.line(t, x + 5, y + h / 2, w - 10, h * 0.86, '#1b2338', 'center', 800); this.texture.needsUpdate = true; }
  dispose() { this.texture.dispose(); }
}
/** the display panes of a vehicle; `mx` = -1 for the mirrored bus, whose writing must not be mirrored */
function signGeometry(signs: readonly Sign[], mx: number): THREE.BufferGeometry {
  const k = new Kit(), uv: number[] = []; for (const q of signs) { const [x, y, w, h] = Board.R[q.r], u0 = x / Board.W, u1 = (x + w) / Board.W, v1 = 1 - y / Board.H, v0 = 1 - (y + h) / Board.H, nx = q.nx * mx; k.bone = q.bone ?? 0; k.at(q.at[0] * mx, q.at[1], q.at[2], Math.atan2(nx, q.nz), () => k.pane(q.w, q.h, 0, 0, 0, 0, 1, 0xffffff, { part: Part.Plain, edge: false, lift: 0 }), q.tilt ?? 0); uv.push(u0, v0, u1, v0, u1, v1, u0, v1); }
  const g = k.build(); g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}

// --- models are shared by all vehicles of one kind --------------------------------------------
interface Built { model: Model; body: THREE.BufferGeometry; glass: THREE.BufferGeometry; signs: THREE.BufferGeometry }
const built = new Map<string, Built>();
function geometry(key: string, make: () => Model, mx: number): Built { let b = built.get(key); if (!b) { const model = make(); b = { model, body: model.body.build(), glass: model.glass.build(), signs: signGeometry(model.signs, mx) }; built.set(key, b); } return b; }

const HERE: PathPoint = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 };
/** straight track, so that a fresh vehicle has a pose before the first place() */
const STRAIGHT = { at: (s: number, o: PathPoint) => Object.assign(o, { x: 0, y: 0, z: 100 - s, heading: 0, pitch: 0 }), smoothAt: (s: number, _n: number, o: PathPoint = { ...HERE }) => STRAIGHT.at(s, o) } as unknown as Polyline3;

export class ModelVehicle implements Vehicle {
  readonly spec: VehicleSpec; readonly group = new THREE.Group(); readonly model: Model;
  protected readonly bones: THREE.Matrix4[]; protected readonly ctx: Ctx; protected readonly mx: 1 | -1; protected speed = 0;
  private uB = { value: new Float32Array(BONES * 12) }; private body: Solid; private glass: Solid; private sign: Solid; private depth: THREE.Material; protected board = new Board(); private crew: Passengers; private frames: THREE.Matrix4[]; private meshes: THREE.Mesh[] = [];
  private info = { ref: '', head: '', next: '', color: '#1746cc', ink: '#ffffff' }; private ind: -1 | 0 | 1 = 0; private pitch = 0; private pitchV = 0; private last = 0; private roll = 0; private dirty = true;
  constructor(readonly kind: VehicleKind, make: () => Model, o: VehicleOptions, tint?: number, tint2?: number) {
    this.mx = o.mirror ? -1 : 1; this.spec = o.mirror ? mirrorSpec(VEHICLES[kind]) : VEHICLES[kind]; const b = geometry(kind + this.mx, make, this.mx), M = (this.model = b.model), opt = { bones: true, pars: PARS, vertex: VERTEX, normal: NORMAL, uniforms: { uB: this.uB } };
    this.bones = M.bones.map(() => new THREE.Matrix4()); this.frames = M.sections.map(() => new THREE.Matrix4()); this.ctx = { path: STRAIGHT, s: 100, rel: M.sections.map(() => new THREE.Matrix4()), inv: new THREE.Matrix4(), open: [0, 0], blink: [false, false], steer: 0, tilt: new THREE.Matrix4(), time: 0 };
    this.body = solid({ ...opt, key: 'veh', tint: tint ?? new THREE.Color(o.color).getHex(), tint2 }); this.glass = paneMaterial({ ...opt, key: 'veh' }); this.depth = shadowOf({ ...opt, key: 'veh' });
    this.sign = patch(solid({ ...opt, key: 'vehsign', pars: `${PARS} attribute vec2 aUv; varying vec2 vSg;`, vertex: `${VERTEX} vSg = aUv;`, uniforms: { ...opt.uniforms, uSign: { value: this.board.texture } } }), 'uniform sampler2D uSign; varying vec2 vSg;', 'outgoingLight = texture2D( uSign, vSg ).rgb * mix( 1.0, 0.9, gEnv.y );');
    const R = this.spec.length / 2 + 6, add = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => { g.boundingSphere ??= new THREE.Sphere(new THREE.Vector3(0, 2, 0), R); const q = new THREE.Mesh(g, m); q.renderOrder = order; q.receiveShadow = order === 0; this.meshes.push(q); this.group.add(q); return q; };
    const main = add(b.body, this.body, 0); main.castShadow = true; main.customDepthMaterial = this.depth; add(b.glass, this.glass, 3); add(b.signs, this.sign, 0);
    this.crew = new Passengers(M.places, o.style.people); this.group.add(this.crew.object); this.group.name = kind; this.info.color = o.color; this.info.ink = o.textColor; this.setSigns('', '', o.color, o.textColor); this.place(STRAIGHT, 100); this.setPassengers(o.seed, 0.5);
  }
  get triangles() { return this.model.body.triangles + this.model.glass.triangles + this.model.signs.length * 2; }
  /** where the group stands and how it is turned; the bones then follow the path relative to it */
  protected stand(path: Polyline3, s: number) { path.at(s, HERE); this.group.position.set(HERE.x, HERE.y, HERE.z); this.group.rotation.set(0, -path.smoothAt(s, Math.min(12, this.spec.length * 0.4), HERE).heading, 0); }
  place(path: Polyline3, s: number) {
    const c = this.ctx, M = this.model, r = M.road; c.path = path; c.s = s; this.stand(path, s); this.group.updateMatrix(); this.group.updateMatrixWorld(true); placeSections(M.sections, path, s, this.frames); c.inv.copy(this.group.matrix).invert(); this.frames.forEach((f, i) => c.rel[i].multiplyMatrices(c.inv, f));
    if (r) { c.steer = clamp(Math.atan(curvature(path, s - r.zA, 5) * (r.zB - r.zA)), -0.7, 0.7); this.roll = clamp(-curvature(path, s, 12) * this.speed * this.speed * 0.006 * r.soft, -0.035, 0.035); } this.pose();
  }
  /** all bones into the uniform array and the people onto their seats */
  protected pose() {
    const c = this.ctx, r = this.model.road; if (r) { const k = Math.max(...c.open) * r.kneel, side = c.open[0] ? 1 : -1; c.tilt.makeRotationFromEuler(E.set(this.pitch, 0, -(this.roll + k * 0.78 * side), 'XYZ')); c.tilt.elements[13] = -k; }
    const a = this.uB.value; this.model.bones.forEach((f, i) => { const m = this.bones[i]; f(c, m); const e = m.elements, k = i * 12; for (let j = 0; j < 3; j++) { a[k + j * 4] = e[j]; a[k + j * 4 + 1] = e[j + 4]; a[k + j * 4 + 2] = e[j + 8]; a[k + j * 4 + 3] = e[j + 12]; } }); this.crew.setSections(this.bones); this.dirty = false;
  }
  setDoors(open: number, side: 1 | -1) { open = clamp(open, 0, 1); const q = this.ctx.open, i = side > 0 ? 0 : 1; if (q[i] === open && q[1 - i] === 0) return; q[i] = open; q[1 - i] = 0; this.dirty = true; }
  setSigns(ref: string, head: string, color: string, ink: string) { Object.assign(this.info, { ref, head, color: color || this.info.color, ink: ink || '#ffffff' }); this.board.signs(ref, head, this.info.color, this.info.ink); this.screen(); }
  private screen() { const i = this.info; this.board.next(i.ref, i.next || i.head, i.color, i.ink); }
  setNextStop(name: string) { if (name === this.info.next) return; this.info.next = name; this.screen(); }
  setState(o: VehicleState) { if (o.braking !== undefined) this.body.uniforms2.uBrake.value = o.braking ? 1 : 0; if (o.indicator !== undefined) this.ind = o.indicator; if (o.speed !== undefined) this.speed = o.speed; }
  setPassengers(seed: number, load: number) { this.crew.fill(seed, load); }
  protected carrier(z: number): THREE.Matrix4 { return this.bones[this.model.level ? this.model.level(z) : sectionAt(this.model.sections, z)]; }
  toWorld(l: V3, out: THREE.Vector3) { if (this.dirty) this.pose(); return out.set(l[0], l[1], l[2]).applyMatrix4(this.carrier(l[2])).applyMatrix4(this.group.matrix); }
  headingAt(z: number) { return frameHeading(T.multiplyMatrices(this.group.matrix, this.bones[sectionAt(this.model.sections, z)])); }
  update(dt: number, time: number) {
    const c = this.ctx, r = this.model.road, on = time % 0.8 < 0.44, b = c.blink, R = on && this.ind > 0, L = on && this.ind < 0; if (b[0] !== R || b[1] !== L) { b[0] = R; b[1] = L; this.dirty = true; } c.time = time;
    if (r && dt > 0) { const a = clamp((this.speed - this.last) / dt, -3, 3), h = Math.min(dt, 0.05); this.last = this.speed; this.pitchV += ((a * 0.005 * r.soft - this.pitch) * 30 - this.pitchV * 7) * h; const p = clamp(this.pitch + this.pitchV * h, -0.03, 0.03); if (Math.abs(p - this.pitch) > 1e-5) { this.pitch = p; this.dirty = true; } }
    if (this.dirty) this.pose();
  }
  dispose() { this.group.removeFromParent(); for (const m of [this.body, this.glass, this.sign, this.depth]) m.dispose(); this.board.dispose(); this.crew.dispose(); /* geometry stays for the next one of its kind */ }
}
