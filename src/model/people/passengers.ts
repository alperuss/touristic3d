/**
 * People inside vehicles: seated, standing at a rail, and the driver. One draw call per vehicle, about 130 triangles each.
 *   const p = new Passengers(places, style.people); vehicle.add(p.object); p.fill(seed, 0.6);
 * `places` are in the coordinates of the vehicle; a driver is always there, the others come and go with the load.
 */
import * as THREE from 'three';
import { hash2, lerp, rng } from '../../core/math';
import { Figures, Has, has, STILL, type Still } from './figure';
import { ANYONE, makeLook, type PeopleStyle } from './look';

export interface Place { x: number; /** floor under the feet */ y: number; z: number; /** 0 = towards the front (-z), clockwise from above */ heading: number; sit: boolean; /** at the wheel, in every load */ drive?: boolean; /** top of the seat above the floor, default 0.46 */ seat?: number; /** articulated vehicles: index of the frame in setSections */ section?: number }

export class Passengers {
  readonly object: THREE.InstancedMesh; private f: Figures; private who: { p: Place; m: THREE.Matrix4 }[] = []; private t = new THREE.Matrix4(); private frames: readonly THREE.Matrix4[] | null = null;
  constructor(private readonly places: readonly Place[], private readonly style: PeopleStyle = ANYONE) { this.f = new Figures(Math.max(1, places.length), 1, { cast: false }); this.object = this.f.mesh; this.object.name = 'passengers'; }
  get triangles() { return this.f.triangles * this.object.count; }
  /** the same seed and load give the same people; `load` 0..1 = share of the seats taken, people stand once most seats are gone */
  fill(seed: number, load: number): void {
    const r = rng(Math.floor(seed * 2654435) + 77); this.who = [];
    for (const [i, p] of this.places.entries()) {
      const roll = r(), a = r(), b = r(), c = r(); if (!p.drive && roll > (p.sit ? Math.min(0.96, load * 1.25) : Math.min(0.9, load * 1.5 - 0.55))) continue;
      const L = makeLook(hash2(i * 31 + Math.floor(seed * 977), 5), this.style), n = this.who.length, pose: Still = p.drive ? 'drive' : p.sit ? (a < 0.35 ? 'read' : 'sit') : a < 0.75 ? 'hold' : 'stand', w = { ...L.wear }, k = lerp(0.95, L.scale, 0.8);
      w.flags &= ~has(Has.Skirt, Has.Pack); if (pose === 'read') w.flags |= has(Has.Phone); else w.flags &= ~has(Has.Phone); if (p.drive) { w.top = 0x6f86a3; w.bottom = 0x454f62; w.flags &= ~has(Has.HatTop, Has.Visor, Has.ShortSleeve, Has.BareLegs); }
      const m = new THREE.Matrix4().makeRotationY(-(p.heading + (p.drive ? 0 : (b - 0.5) * (p.sit ? 0.14 : 0.7)))); m.scale(v.set(k, k, k)); m.setPosition(p.x, p.y + (p.sit || p.drive ? (p.seat ?? 0.46) - 0.46 * k : 0), p.z);
      this.f.pose(n, turned(STILL[pose], (c - 0.5) * (p.drive ? 0.1 : 0.9)), w); this.who.push({ p, m });
    }
    this.place(); this.f.commit(this.who.length);
  }
  /** frames of the sections of an articulated vehicle in its own coordinates; call after they changed */
  setSections(m: readonly THREE.Matrix4[]): void { this.frames = m; this.place(); this.object.instanceMatrix.needsUpdate = true; }
  private place() { this.who.forEach(({ p, m }, i) => this.f.place(i, this.frames && p.section !== undefined && this.frames[p.section] ? this.t.multiplyMatrices(this.frames[p.section], m) : m)); }
  dispose(): void { this.f.dispose(); }
}
const v = new THREE.Vector3(), P = new Float32Array(20);
/** everybody looks somewhere else */
const turned = (p: Float32Array, yaw: number) => { P.set(p); P[17] += yaw; return P; };
