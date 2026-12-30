/**
 * Runtime of a rail vehicle: one skinned mesh per material for the whole articulated train. Bones are rigid frames
 * (sections, bogies, axles, door leaves, funicular terraces) computed relative to the vehicle centre in double precision,
 * so nothing jitters far from the origin.
 */
import * as THREE from 'three';
import type { VehicleKind, VehicleSpec } from '../../../contracts';
import { VEHICLES } from '../../../contracts';
import { clamp, smooth, type PathPoint, type Polyline3 } from '../../../core/math';
import { beamGeometry, frameBetween, frameHeading, Lamp, paintNextStop, Passengers, SignAtlas, surfaceMaterial, VehicleMaterials, type PersonPlace, type Vehicle, type VehicleOptions, type VehicleState } from '../base';
import { extend } from '../../../core/env';
import type { V3 } from './geo';

export interface PoseCtx { path: Polyline3; s: number; /** section frames relative to the group */ rel: THREE.Matrix4[]; /** world -> group */ inv: THREE.Matrix4; open: [number, number] }
export type Bone = (c: PoseCtx, out: THREE.Matrix4) => void;
export interface SectionDef { z0: number; z1: number; gear: 'bogie' | 'hung' | 'path'; a?: number; b?: number; /** keep the vertical axis upright and shear along the slope instead of pitching (funicular) */ shear?: boolean }
export interface RailModel {
  solid: THREE.BufferGeometry; inside: THREE.BufferGeometry; glass: THREE.BufferGeometry; far: THREE.BufferGeometry;
  sections: SectionDef[]; bones: Bone[]; places: PersonPlace[];
}
export interface SignPlan { w: number; h: number; regions: ConstructorParameters<typeof SignAtlas>[2]; build(a: SignAtlas): void; paint(a: SignAtlas, s: SignState): void; /** optional bone per sign vertex */ bone?: (x: number, y: number, z: number) => number }
export interface SignState { ref: string; headsign: string; color: string; textColor: string; next: string; stop: boolean }

const pp = (): PathPoint => ({ x: 0, y: 0, z: 0, heading: 0, pitch: 0 }), A = pp(), B = pp(), T1 = new THREE.Matrix4(), T2 = new THREE.Matrix4(), VA = new THREE.Vector3(), VB = new THREE.Vector3();

// --- bone recipes ------------------------------------------------------------------------------
export const sectionBone = (i: number): Bone => (c, o) => { o.copy(c.rel[i]); };
/** rigid part riding on the track between z - wb/2 and z + wb/2 */
export const bogieBone = (z: number, wb: number): Bone => (c, o) => { c.path.at(c.s - z + wb / 2, A); c.path.at(c.s - z - wb / 2, B); frameBetween(A.x, A.y, A.z, B.x, B.y, B.z, z - wb / 2, z + wb / 2, 0, o); o.premultiply(c.inv); };
/** wheelset turning with the distance; the wheels are modelled at (0, r, z) */
export const axleBone = (zBogie: number, wb: number, z: number, r: number): Bone => { const base = bogieBone(zBogie, wb); return (c, o) => { base(c, o); o.multiply(T1.makeTranslation(0, r, z)).multiply(T1.makeRotationX(-(c.s / r) % (Math.PI * 2))).multiply(T1.makeTranslation(0, -r, -z)); }; };
/** Door leaves of one side of one section moving towards dir. plug: pops out, then slides outside; pocket: slides into the wall. */
export const doorBone = (parent: (c: PoseCtx, o: THREE.Matrix4) => void, side: 1 | -1, dir: 1 | -1, travel: number, plug: number): Bone => (c, o) => {
  const q = c.open[side > 0 ? 0 : 1]; parent(c, o); if (q <= 0) return; const e0 = plug ? smooth(clamp(q / 0.24, 0, 1)) : 0, e1 = smooth(plug ? clamp((q - 0.14) / 0.86, 0, 1) : q);
  o.multiply(T1.makeTranslation(side * plug * e0, 0, dir * travel * e1));
};

class RigSkeleton extends THREE.Skeleton { constructor(n: number) { super(Array.from({ length: n }, () => { const b = new THREE.Bone(); b.matrixAutoUpdate = b.matrixWorldAutoUpdate = false; return b; }), Array.from({ length: n }, () => new THREE.Matrix4())); } }

/** Window glass: aSurf.z = tint seen from outside; from inside the pane is much clearer, so the ride has a clean view. */
function railGlass(): THREE.MeshStandardMaterial {
  const m = extend(new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }), {
    key: 'rail-glass', vertexPars: 'attribute vec4 aSurf; varying vec2 vG;', vertex: 'vG = aSurf.xz;', fragmentPars: 'varying vec2 vG;', rough: 'roughnessFactor = vG.x; metalnessFactor = 0.0;',
  }), base = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', /* glsl */`{ float fr = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 4.0 ), inn = gl_FrontFacing ? 1.0 : 0.22;
    float a = clamp( vG.y * ( gl_FrontFacing ? 1.0 : 0.26 ) + ( 0.05 + 0.6 * fr ) * inn, 0.0, 1.0 ); diffuseColor.a = a; outgoingLight = totalDiffuse * 0.6 + totalSpecular * inn * ( 1.0 + fr * 1.5 ) / max( a, 0.12 ); }
    #include <opaque_fragment>`); };
  return m;
}
/** The same panes from further away: opaque, dark by day, lit from inside at night. */
const railPane = () => extend(new THREE.MeshStandardMaterial({ color: 0x1b2126, roughness: 0.1 }), { key: 'rail-pane', emissive: 'totalEmissiveRadiance += vec3( 0.95, 0.8, 0.58 ) * gEnv.y * 0.55;' });

/** Windows glow at night in the far model: lamp code 15. */
export const FAR_WINDOW = 15 as Lamp;

export class RailVehicle implements Vehicle {
  readonly spec: VehicleSpec; readonly group = new THREE.Group(); readonly lod = new THREE.LOD(); readonly frames: THREE.Matrix4[];
  private skeleton: RigSkeleton; private mats: VehicleMaterials; private farMat: THREE.MeshStandardMaterial; private glass = railGlass(); private paneMat = railPane(); private signs: SignAtlas; private pax: Passengers; private meshes: THREE.SkinnedMesh[] = [];
  private level?: (z: number) => number; private beam?: THREE.Mesh; private ctx: PoseCtx; private night: number | null = null; private speed = 0; private inside = false; private s: SignState; private signGeo: THREE.BufferGeometry; private near = new THREE.Group();
  constructor(readonly kind: VehicleKind, private model: RailModel, private plan: SignPlan, o: VehicleOptions, x: { /** bone that carries the floor at z, default the section */ level?: (z: number) => number; /** headlight pool on the road in front of this local z */ beam?: number } = {}) {
    this.level = x.level;
    this.spec = VEHICLES[kind]; this.frames = model.sections.map(() => new THREE.Matrix4()); this.ctx = { path: null as never, s: 0, rel: model.sections.map(() => new THREE.Matrix4()), inv: new THREE.Matrix4(), open: [0, 0] };
    this.skeleton = new RigSkeleton(model.bones.length); const m = this.mats = new VehicleMaterials({ accent: new THREE.Color(o.color).getHex() });
    this.farMat = surfaceMaterial(new THREE.MeshStandardMaterial({ vertexColors: true }), { key: 'rail-far', uniforms: { uLamp: { value: m.lamp }, uCabin: { value: m.cabin }, uAccent: { value: m.accent } }, fragmentPars: 'uniform float uLamp[16];', lamps: `( sid == 15 ? 22.0 * uLamp[ 11 ] : uLamp[ sid ] )` });
    this.signs = new SignAtlas(plan.w, plan.h, plan.regions); plan.build(this.signs); const sg = this.signGeo = this.signs.build(), P = sg.attributes.position, nv = P.count, si = new Uint8Array(nv * 4), sw = new Float32Array(nv * 4);
    for (let i = 0; i < nv; i += 1) { si[i * 4] = plan.bone ? plan.bone(P.getX(i), P.getY(i), P.getZ(i)) : this.index(P.getZ(i)); sw[i * 4] = 1; } sg.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); sg.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
    const add = (g: THREE.BufferGeometry, mat: THREE.Material, to: THREE.Object3D, cast: boolean, order = 0) => { const k = new THREE.SkinnedMesh(g, mat); k.bindMode = THREE.DetachedBindMode; k.bind(this.skeleton, new THREE.Matrix4()); k.boundingSphere = new THREE.Sphere(new THREE.Vector3(), this.spec.length / 2 + 4); k.castShadow = cast; k.receiveShadow = true; k.renderOrder = order; this.meshes.push(k); to.add(k); return k; };
    add(model.solid, m.solid, this.near, true); add(model.inside, m.solid, this.near, false); add(sg, this.signs.material, this.near, false); add(model.glass, this.glass, this.near, false, 2);
    const R = this.spec.ride.pos; /* nobody stands in the traveller's place or in front of the eye */ this.pax = new Passengers(model.places.filter((q) => Math.hypot(q.x - R[0], q.z - R[2]) > (q.sit ? 0.62 /* nor beside him: he would vanish behind them */ : 1.7)), m, o.style.people); this.near.add(this.pax.group);
    const mid = new THREE.Group(), far = new THREE.Group(), L = this.spec.length / 2; add(model.solid, m.solid, mid, true); add(sg, this.signs.material, mid, false); add(model.glass, this.paneMat, mid, false); add(model.far, this.farMat, far, true);
    this.lod.addLevel(this.near, 0); this.lod.addLevel(mid, L + 40, 0.05); this.lod.addLevel(far, L + 120, 0.05); this.group.add(this.lod); this.group.name = kind;
    if (x.beam) { const k = this.beam = new THREE.Mesh(beamGeometry(x.beam, this.spec.width), m.beam); k.matrixAutoUpdate = false; k.frustumCulled = false; k.renderOrder = 3; this.near.add(k); }
    this.s = { ref: '', headsign: '', color: o.color, textColor: o.textColor, next: '', stop: false }; plan.paint(this.signs, this.s);
    const straight = [0, 0, 100, 0, 0, -100]; this.place(new StraightPath(straight) as unknown as Polyline3, 100);
  }
  private index(z: number): number { const S = this.model.sections; for (let i = 0; i < S.length - 1; i++) if (z < (S[i].z1 + S[i + 1].z0) / 2) return i; return S.length - 1; }

  place(path: Polyline3, s: number) {
    const c = this.ctx, S = this.model.sections; c.path = path; c.s = s;
    S.forEach((d, i) => { if (d.gear === 'hung') return; const za = d.a ?? d.z0, zb = d.b ?? d.z1; path.at(s - za, A); path.at(s - zb, B); if (d.shear) shearFrame(A, B, za, zb, this.frames[i]); else frameBetween(A.x, A.y, A.z, B.x, B.y, B.z, za, zb, 0, this.frames[i]); });
    S.forEach((d, i) => { if (d.gear !== 'hung') return; VA.set(0, 0, d.z0).applyMatrix4(this.frames[i - 1]); VB.set(0, 0, d.z1).applyMatrix4(this.frames[i + 1]); frameBetween(VA.x, VA.y, VA.z, VB.x, VB.y, VB.z, d.z0, d.z1, 0, this.frames[i]); });
    path.at(s, A); const g = this.group; g.position.set(A.x, A.y, A.z); g.rotation.set(0, -path.smoothAt(s, Math.min(12, this.spec.length * 0.4), B).heading, 0); g.updateMatrixWorld(true);
    c.inv.copy(T2.compose(g.position, g.quaternion, g.scale)).invert(); for (let i = 0; i < S.length; i++) c.rel[i].multiplyMatrices(c.inv, this.frames[i]); this.pose(); if (this.beam) { this.beam.matrix.copy(c.rel[0]); this.beam.matrixWorldNeedsUpdate = true; }
    this.pax.write(this.level ? this.levels() : c.rel);
  }
  private levels() { const L: THREE.Matrix4[] = []; this.skeleton.bones.forEach((b, i) => { L[i] = b.matrixWorld; }); return L; }
  private pose() { const B = this.skeleton.bones, F = this.model.bones; for (let i = 0; i < F.length; i++) F[i](this.ctx, B[i].matrixWorld); }
  setDoors(open: number, side: 1 | -1) { const q = this.ctx.open, k = side > 0 ? 0 : 1; open = clamp(open, 0, 1); if (q[k] === open && q[1 - k] === 0) return; q[k] = open; q[1 - k] = 0; this.mats.lamps.doors = open; this.pose(); }
  setSigns(ref: string, headsign: string, color: string, textColor: string) { Object.assign(this.s, { ref, headsign, color, textColor }); this.plan.paint(this.signs, this.s); }
  setNextStop(name: string) { if (name === this.s.next) return; this.s.next = name; this.plan.paint(this.signs, this.s); }
  setState(o: VehicleState) {
    const l = this.mats.lamps; if (o.braking !== undefined) l.braking = o.braking; if (o.indicator !== undefined) l.indicator = o.indicator; if (o.night !== undefined) l.night = this.night = o.night; if (o.speed !== undefined) this.speed = o.speed;
    if (o.interior !== undefined && o.interior !== this.inside) { this.inside = o.interior; this.lod.autoUpdate = !o.interior; if (o.interior) this.lod.levels.forEach((v, i) => { v.object.visible = i === 0; }); }
  }
  setPassengers(seed: number, load: number) { this.pax.set(seed, load, this.level ? this.levels() : this.ctx.rel); }
  /** the frame that carries a passenger at local z */
  private carrier(z: number): THREE.Matrix4 { return this.level ? T1.copy(this.group.matrixWorld).multiply(this.skeleton.bones[this.level(z)].matrixWorld) : this.frames[this.index(z)]; }
  toWorld(l: readonly [number, number, number], out: THREE.Vector3) { return out.set(l[0], l[1], l[2]).applyMatrix4(this.carrier(l[2])); }
  headingAt(z: number) { return frameHeading(this.frames[this.index(z)]); }
  update(_dt: number, time: number) { this.mats.updateLamps(time); this.signs.update(time); void this.speed; }
  dispose() { this.group.removeFromParent(); this.skeleton.dispose(); this.signGeo.dispose(); this.signs.dispose(); this.pax.dispose(); this.mats.dispose(); this.farMat.dispose(); this.glass.dispose(); this.beam?.geometry.dispose(); this.paneMat.dispose(); }
}
/** minimal straight track so a fresh vehicle is posed before the first place() */
class StraightPath { constructor(private p: number[]) {} at(s: number, o: PathPoint) { o.x = 0; o.y = 0; o.z = this.p[2] - s; o.heading = 0; o.pitch = 0; return o; } smoothAt(s: number, _n: number, o: PathPoint) { return this.at(s, o); } }
/** Frame whose z axis follows the slope while y stays vertical. */
function shearFrame(a: PathPoint, b: PathPoint, za: number, zb: number, out: THREE.Matrix4) {
  const L = zb - za, h = Math.hypot(a.x - b.x, a.z - b.z) || 1e-6, fx = (a.x - b.x) / h, fz = (a.z - b.z) / h, zx = (b.x - a.x) / L, zy = (b.y - a.y) / L, zz = (b.z - a.z) / L, k = (za + zb) / 2;
  out.set(-fz, 0, zx, (a.x + b.x) / 2 - zx * k, 0, 1, zy, (a.y + b.y) / 2 - zy * k, fx, 0, zz, (a.z + b.z) / 2 - zz * k, 0, 0, 0, 1);
}

// --- signs shared by all rail vehicles ----------------------------------------------------------
/** Front, rear and side destination displays plus interior next-stop screens. Positions in vehicle space. */
export function signPlan(o: { front: { at: V3; w: number; h: number; curve: number; tilt?: number }; side: { x: number; y: number; w: number; h: number; z: number[] }; screens: { at: V3; w: number; face: 'front' | 'back' | 'left' | 'right'; tilt?: number }[]; bone?: SignPlan['bone'] }): SignPlan {
  const R = { front: { x: 0, y: 0, w: 176, h: 26, led: true }, side: { x: 180, y: 0, w: 136, h: 22, led: true }, next: { x: 0, y: 32, w: 512, h: 96, led: false } };
  return {
    w: 512, h: 128, regions: R, bone: o.bone,
    build(a) {
      const f = o.front; a.quad('front', f.at, f.w, f.h, 'front', { curve: f.curve, tilt: f.tilt }); a.quad('front', [-f.at[0], f.at[1], -f.at[2]], f.w, f.h, 'back', { curve: f.curve, tilt: f.tilt });
      for (const z of o.side.z) { a.quad('side', [o.side.x, o.side.y, z], o.side.w, o.side.h, 'right'); a.quad('side', [-o.side.x, o.side.y, z], o.side.w, o.side.h, 'left'); }
      for (const s of o.screens) a.quad('next', s.at, s.w, s.w * 96 / 512, s.face, { tilt: s.tilt ?? 0.12 });
    },
    paint(a, s) { a.ledText('front', s.ref, s.headsign); a.ledText('side', s.ref, s.headsign); paintNextStop(a, 'next', { ref: s.ref, headsign: s.headsign, next: s.next || s.headsign, color: s.color, textColor: s.textColor, stop: s.stop }); },
  };
}

// --- geometry cache ------------------------------------------------------------------------------
const cache = new Map<string, RailModel>();
/** Models are shared by all vehicles of one kind and line colour; the oldest is dropped after eight. */
export function cached(key: string, make: () => RailModel): RailModel {
  let m = cache.get(key); if (m) { cache.delete(key); cache.set(key, m); return m; } m = make(); cache.set(key, m);
  if (cache.size > 8) { const [k, v] = cache.entries().next().value!; cache.delete(k); for (const g of [v.solid, v.inside, v.glass, v.far]) g.dispose(); } return m;
}
