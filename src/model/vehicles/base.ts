/**
 * What the app needs to know about a vehicle, and how a body follows a road or a track. No geometry and no material in here, so it can be
 * imported from anywhere. Vehicle space: origin on the ground under the centre, front -Z, right +X, Y up (see VEHICLES in contracts.ts).
 */
import * as THREE from 'three';
import type { VehicleKind, VehicleSpec } from '../../contracts';
import type { PathPoint, Polyline3 } from '../../core/math';
import type { StyleProfile } from '../../core/style';

export type V3 = readonly [number, number, number];
export type V2 = readonly [number, number];
export interface VehicleState { braking?: boolean; indicator?: -1 | 0 | 1; night?: number; interior?: boolean /* camera is inside */; speed?: number }
export interface VehicleOptions { style: StyleProfile; color: string; textColor: string; mirror: boolean; seed: number }
export interface Vehicle {
  readonly kind: VehicleKind; readonly spec: VehicleSpec; readonly group: THREE.Group;
  /** centre at arc length s; axles follow the path */
  place(path: Polyline3, s: number): void;
  setDoors(open: number, side: 1 | -1): void;
  setSigns(ref: string, headsign: string, color: string, textColor: string): void;
  setNextStop(name: string): void;
  setState(o: VehicleState): void;
  setPassengers(seed: number, load: number): void;
  /** local point (as in VehicleSpec, already mirrored if the vehicle is) -> world */
  toWorld(local: V3, out: THREE.Vector3): THREE.Vector3;
  headingAt(localZ: number): number;
  update(dt: number, time: number): void;
  dispose(): void;
}
/** VehicleSpec with doors, reader, ride position and eye flipped to the left side. */
export function mirrorSpec(s: VehicleSpec): VehicleSpec {
  const f = (p: V3): [number, number, number] => [-p[0], p[1], p[2]];
  return { ...s, reader: s.reader && f(s.reader), ride: { ...s.ride, pos: f(s.ride.pos), heading: -s.ride.heading }, fpsEye: f(s.fpsEye) };
}

// --- path following ------------------------------------------------------------------------
const pp = (): PathPoint => ({ x: 0, y: 0, z: 0, heading: 0, pitch: 0 }), A = pp(), B = pp();
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), VA = new THREE.Vector3(), VB = new THREE.Vector3();
/** Frame of a rigid body whose points (0,0,zA) and (0,0,zB), zA < zB, sit at a and b; its origin is the vehicle centre. */
export function frameBetween(ax: number, ay: number, az: number, bx: number, by: number, bz: number, zA: number, zB: number, out: THREE.Matrix4): THREE.Matrix4 {
  _f.set(ax - bx, ay - by, az - bz).normalize(); _r.crossVectors(_f, UP).normalize(); _u.crossVectors(_r, _f); const k = (zA + zB) / 2;
  return out.set(_r.x, _u.x, -_f.x, (ax + bx) / 2 + _f.x * k, _r.y, _u.y, -_f.y, (ay + by) / 2 + _f.y * k, _r.z, _u.z, -_f.z, (az + bz) / 2 + _f.z * k, 0, 0, 0, 1);
}
/** Rigid body with its running gear at local zA (front) and zB (rear) on the path, vehicle centre at s. */
export function placeRigid(path: Polyline3, s: number, zA: number, zB: number, out: THREE.Matrix4): THREE.Matrix4 { path.at(s - zA, A); path.at(s - zB, B); return frameBetween(A.x, A.y, A.z, B.x, B.y, B.z, zA, zB, out); }
/** Same, but the walls stay upright and the body is sheared along the slope (funicular). */
function placeSheared(path: Polyline3, s: number, za: number, zb: number, out: THREE.Matrix4) {
  path.at(s - za, A); path.at(s - zb, B); const L = zb - za, h = Math.hypot(A.x - B.x, A.z - B.z) || 1e-6, fx = (A.x - B.x) / h, fz = (A.z - B.z) / h, zx = (B.x - A.x) / L, zy = (B.y - A.y) / L, zz = (B.z - A.z) / L, k = (za + zb) / 2;
  out.set(-fz, 0, zx, (A.x + B.x) / 2 - zx * k, 0, 1, zy, (A.y + B.y) / 2 - zy * k, fx, 0, zz, (A.z + B.z) / 2 - zz * k, 0, 0, 0, 1);
}
/** heading (0 = north, clockwise) of a frame */
export const frameHeading = (m: THREE.Matrix4) => Math.atan2(-m.elements[8], m.elements[10]);
/** signed curvature of the path at s (1/m), > 0 turns right */
export function curvature(path: Polyline3, s: number, span = 6): number { const a = path.smoothAt(s - span / 2, span * 0.6).heading, b = path.smoothAt(s + span / 2, span * 0.6).heading; let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d / span; }

export interface SectionDef {
  z0: number; z1: number; // front and back end, local metres when straight
  /** 'track': the points at a and b run on the path. 'hung': carried by the ends of its neighbours (suspended tram module) */
  gear: 'track' | 'hung'; a?: number; b?: number; shear?: boolean;
}
/** Places all sections: every frame has its origin at the VEHICLE centre when straight, so parts keep VehicleSpec coordinates. */
export function placeSections(S: readonly SectionDef[], path: Polyline3, s: number, frames: readonly THREE.Matrix4[]): void {
  S.forEach((d, i) => { if (d.gear === 'track') (d.shear ? placeSheared : placeRigid)(path, s, d.a ?? d.z0, d.b ?? d.z1, frames[i]); });
  S.forEach((d, i) => { if (d.gear !== 'hung') return; VA.set(0, 0, d.z0).applyMatrix4(frames[i - 1]); VB.set(0, 0, d.z1).applyMatrix4(frames[i + 1]); frameBetween(VA.x, VA.y, VA.z, VB.x, VB.y, VB.z, d.z0, d.z1, frames[i]); });
}
export const sectionAt = (S: readonly SectionDef[], z: number): number => { for (let i = 0; i < S.length - 1; i++) if (z < (S[i].z1 + S[i + 1].z0) / 2) return i; return S.length - 1; };
