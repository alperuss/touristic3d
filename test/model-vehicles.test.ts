import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { VEHICLES, type VehicleKind } from '../src/contracts';
import { Polyline3 } from '../src/core/math';
import { placeSections } from '../src/model/vehicles/base';
import { build as bus } from '../src/model/vehicles/bus';
import { build as taxi } from '../src/model/vehicles/taxi';
import { build as tram } from '../src/model/vehicles/tram';
import { build as metro } from '../src/model/vehicles/metro';
import { build as train } from '../src/model/vehicles/train';
import { build as funicular } from '../src/model/vehicles/funicular';
import { build as ferry } from '../src/model/vehicles/ferry';
import { BONES, type Ctx, type Model } from '../src/model/vehicles/rig';
import { BOATS, boatGeometry, type BoatKind } from '../src/model/vehicles/boats';
import { CAR_SIZE, CarKind, carBody, TrafficCars } from '../src/model/vehicles/cars';
import { styleFor } from '../src/core/style';

const ALL: Record<VehicleKind, () => Model> = { bus: () => bus(1), taxi: () => taxi(1), tram, metro, train, funicular, ferry };
const ctx = (path: Polyline3, s: number, m: Model, open = 0): Ctx => { const rel = m.sections.map(() => new THREE.Matrix4()); placeSections(m.sections, path, s, rel); return { path, s, rel, inv: new THREE.Matrix4(), open: [open, 0], blink: [false, false], steer: 0, tilt: new THREE.Matrix4(), time: 0 }; };
const straight = new Polyline3([0, 0, 100, 0, 0, 0, 0, 0, -100]);

describe('trip vehicles', () => {
  for (const kind of Object.keys(ALL) as VehicleKind[]) it(`${kind} is light, inside its size, and leaves our traveller's place free`, () => {
    const m = ALL[kind](), S = VEHICLES[kind], g = m.body.build(), tri = m.body.triangles + m.glass.triangles; expect(tri).toBeGreaterThan(800); expect(tri).toBeLessThan(12000); expect(m.bones.length).toBeLessThanOrEqual(BONES);
    const b = new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute); expect(b.max.z - b.min.z).toBeLessThan(S.length + 0.4); expect(b.max.z - b.min.z).toBeGreaterThan(S.length - 0.5); expect(b.max.y).toBeLessThan(S.height + 0.7); expect([...(g.getAttribute('position').array as Float32Array)].every(Number.isFinite)).toBe(true);
    if (kind !== 'ferry') for (const p of m.places) expect(Math.hypot(p.x - S.ride.pos[0], p.z - S.ride.pos[2]), `${kind} ${p.x} ${p.z}`).toBeGreaterThan(0.4);
    expect(m.places.filter((p) => p.drive).length).toBe(kind === 'ferry' ? 0 : 1); for (const p of m.places) expect(p.section).toBeLessThan(m.bones.length);
  });
  it('doors open: every leaf leaves its opening', () => {
    for (const kind of ['bus', 'tram', 'metro', 'train', 'funicular'] as const) {
      const m = ALL[kind](), g = m.body.build(), pos = g.getAttribute('position'), bone = g.getAttribute('aBone'), M = (open: number) => { const c = ctx(straight, 100, m, open); return m.bones.map((f) => { const o = new THREE.Matrix4(); f(c, o); return o; }); }, A = M(0), B = M(1), v = new THREE.Vector3(), S = VEHICLES[kind];
      for (const d of S.doors) { const inside = (Q: THREE.Matrix4[]) => { let n = 0; for (let i = 0; i < pos.count; i++) { const k = bone.getX(i); if (k < m.sections.length || A[k].equals(B[k])) continue; v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(Q[k]); if (v.x > S.width / 2 - 0.2 && v.x < S.width / 2 + 0.05 && v.y > S.floor + 0.6 && v.y < S.floor + 1.9 && Math.abs(v.z - d.z) < d.w / 2 - 0.2) n++; } return n; }; expect(inside(A), `${kind} closed`).toBeGreaterThan(0); expect(inside(B), `${kind} open ${d.z}`).toBe(0); }
    }
  });
  it('sections of the tram stay joined in a bend', () => {
    const p: number[] = []; for (let a = 0; a < 3; a += 0.05) p.push(25 - 25 * Math.cos(a), 0, -25 * Math.sin(a)); const path = new Polyline3(p), m = tram(), F = ctx(path, 37, m).rel; for (let i = 0; i < 4; i++) { const z = m.sections[i].z1, a = new THREE.Vector3(0, 0, z).applyMatrix4(F[i]), b = new THREE.Vector3(0, 0, z).applyMatrix4(F[i + 1]); expect(a.distanceTo(b)).toBeLessThan(0.12); }
  });
});
describe('traffic and boats', () => {
  it('are small solids of the size the simulation counts on', () => {
    for (let k = 0; k < CarKind.Count; k++) { const c = new TrafficCars(4, styleFor('TR'), false), n = c.triangles(k as CarKind); expect(n, `car ${k}`).toBeLessThan(350); expect(n).toBeGreaterThan(80); }
    for (const [name, k] of [['sedan', CarKind.Sedan], ['hatch', CarKind.Hatchback], ['suv', CarKind.Suv], ['van', CarKind.Van], ['truck', CarKind.Truck], ['scooter', CarKind.Scooter], ['rickshaw', CarKind.Rickshaw], ['bicycle', CarKind.Bicycle]] as const) { const b = new THREE.Box3().setFromBufferAttribute(carBody(name).g.getAttribute('position') as THREE.BufferAttribute), S = CAR_SIZE[k]; expect(Math.abs(b.max.z - b.min.z - S.length), name).toBeLessThan(0.35); expect(b.max.x - b.min.x).toBeLessThan(S.width + 0.35); expect(b.max.y).toBeLessThan(S.height + 0.2); expect(b.min.y).toBeGreaterThan(-0.05); }
    for (const k of Object.keys(BOATS) as BoatKind[]) { const g = boatGeometry(k), n = (g.index!.count / 3), b = new THREE.Box3().setFromBufferAttribute(g.getAttribute('position') as THREE.BufferAttribute); expect(n, k).toBeLessThan(700); expect(b.max.z - b.min.z).toBeLessThan(BOATS[k].L + 0.8); }
  });
});
describe('build', () => { it('costs the main thread little', () => { let max = 0; for (let r = 0; r < 5; r++) for (const kind of Object.keys(ALL) as VehicleKind[]) { const t = process.cpuUsage(), m = ALL[kind](); m.body.build(); m.glass.build(); const c = process.cpuUsage(t), ms = (c.user + c.system) / 1000; if (r === 4) { max = Math.max(max, ms); if (process.env.SHOW) console.log(kind, ms.toFixed(1), 'ms', m.body.triangles + m.glass.triangles, 'tri', m.bones.length, 'bones', m.places.length, 'places'); } } expect(max).toBeLessThan(120); }); });
