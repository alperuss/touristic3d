/**
 * A trip vehicle on a piece of road or track, several views in one picture.
 *   ?view=front,side,rear,doors,eye,eyel,eyer,eyeb,top,near  or  cam=x,y,z&look=x,y,z (vehicle at the origin, front -z)
 *   doors=0..1 side=1|-1 load=0..1 ref= head= next= ind=-1|1 brake=1 path=straight|curve|slope r=40 grade=0.3 mirror=1 country=TR hour=22 off=metres along the path
 */
import * as THREE from 'three';
import { VEHICLES, type VehicleKind } from '../src/contracts';
import { Polyline3 } from '../src/core/math';
import { styleFor } from '../src/core/style';
import { C, Kit, solid } from '../src/model/kit';
import type { Vehicle, VehicleOptions } from '../src/model/vehicles/base';
import { createStage } from './stage';

const FILES = import.meta.glob('../src/model/vehicles/*.ts') as Record<string, () => Promise<Record<string, (o: VehicleOptions) => Vehicle>>>;
export async function run(kind: VehicleKind) {
  const stage = createStage({ cam: [8, 3, -9], look: [0, 1.5, 0] }), { q, scene, camera, renderer, env } = stage, n = (k: string, d: number) => Number(q.get(k) ?? d), rail = kind !== 'bus' && kind !== 'taxi' && kind !== 'ferry';
  const pts: [number, number, number][] = [], type = q.get('path') ?? 'straight', R = n('r', 40), grade = type === 'slope' ? n('grade', 0.3) : 0; // path through the origin, northwards; a curve turns right
  for (let s = -160; s <= 160; s += 4) if (type === 'curve') pts.push([R - R * Math.cos(s / R), 0, -R * Math.sin(s / R)]); else pts.push([0, s * grade + (grade ? 30 : 0), -s]);
  const N = type === 'curve' ? Math.min(40, Math.floor((Math.PI * R) / 8)) : 40, path = new Polyline3(pts.slice(40 - N, 41 + N).flat()), mid = path.length / 2 + n('off', 0), p = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 };
  const v0 = VEHICLES[kind].length, k = new Kit(); for (let s = 0; s < path.length - 2; s += 2) { path.at(s + 1, p); if (kind === 'ferry') break; k.at(p.x, p.y + 0.07, p.z, -p.heading, () => { k.box(rail ? 3.4 : 8, 0.05, 2.06, 0, -0.12, 0, rail ? C.pave : C.road, { edge: false }); if (rail) k.both((e) => k.box(0.07, 0.06, 2.06, e * 0.75, -0.07, 0, C.shade, { edge: false })); else if (s % 6 < 2) k.box(0.12, 0.06, 2, 0, -0.115, 0, C.mark, { edge: false }); }, p.pitch); }
  if (kind !== 'ferry') for (const e of [-1, 1]) for (let i = -9; i < 10; i++) k.box(9, 7 + ((i * 7 + 90) % 5) * 2, 8, e * (type === 'curve' ? 30 + R : v0 > 20 ? 70 : 15), 0, i * 12, i % 3 ? C.clay : C.sand); if (k.triangles) scene.add(k.mesh(solid()));
  if (kind === 'ferry') { const w = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: C.water })); w.position.y = 0.02; w.receiveShadow = true; scene.add(w); }
  const make = (await FILES[`../src/model/vehicles/${kind}.ts`]())[`create${kind[0].toUpperCase()}${kind.slice(1)}`], t0 = performance.now(), v = make({ style: styleFor(q.get('country') ?? 'TR'), color: q.get('color') ?? '#d6283b', textColor: '#ffffff', mirror: q.get('mirror') === '1', seed: n('seed', 3) }), ms = performance.now() - t0; scene.add(v.group);
  v.setSigns(q.get('ref') ?? 'T1', q.get('head') ?? 'Bağcılar', q.get('color') ?? '#d6283b', '#ffffff'); v.setNextStop(q.get('next') ?? 'Sultanahmet'); v.setPassengers(n('seed', 3), n('load', 0.6)); v.setState({ braking: q.get('brake') === '1', indicator: n('ind', 0) as 1, interior: false, speed: 0 }); v.place(path, mid);
  const side = (n('side', q.get('mirror') === '1' ? -1 : 1) > 0 ? 1 : -1) as 1 | -1, L = v.spec.length, H = v.spec.height, W = v.spec.width, D = Math.min(Math.max(L * 0.62, 5), 24), dz = v.spec.doors.length ? v.spec.doors.reduce((a, b) => (Math.abs(b.z - n('dz', 0)) < Math.abs(a.z - n('dz', 0)) ? b : a)).z : 0, origin = v.toWorld([0, 0, 0], new THREE.Vector3()).clone(), eye = v.spec.fpsEye, h0 = v.headingAt(0);
  const V: Record<string, () => void> = {}, at = (c: readonly number[], l: readonly number[], fov = 40) => () => { const a = v.toWorld([c[0], c[1], c[2]], new THREE.Vector3()).clone(), b = v.toWorld([l[0], l[1], l[2]], new THREE.Vector3()).clone(); camera.fov = fov; camera.position.copy(a); camera.lookAt(b); };
  Object.assign(V, {
    front: at([D * 0.75, H * 1.1, -L / 2 - D * 0.55], [0, H * 0.4, -L / 2 + D * 0.4]), side: at([Math.min(L * 0.86 + 3, 60), H * 0.6, 0], [0, H * 0.5, 0]), left: at([-Math.min(L * 0.86 + 3, 60), H * 0.6, 0], [0, H * 0.5, 0]), rear: at([-D * 0.7, H * 1.1, L / 2 + D * 0.5], [0, H * 0.4, L / 2 - D * 0.4]), nose: at([1.6, 1.7, -L / 2 - 6], [0, H * 0.5, -L / 2]), near: at([W / 2 + 4, 1.7, -L / 2 - 2], [0, H * 0.5, -L / 2 + 4]),
    top: at([D * 0.5, L * 0.6 + 6, D * 0.5], [0, 1, 0]), doors: at([side * (W / 2 + 4), 1.8, dz - 3], [0, v.spec.floor + 1.1, dz]), in: at([0, v.spec.floor + 1.75, dz + 0.2], [0, v.spec.floor + 1.1, dz - 6], 65),
  });
  for (const [k2, yaw, pit] of [['eye', 0, -0.05], ['eyer', 1.35, -0.08], ['eyel', -1.35, -0.1], ['eyeb', Math.PI, -0.12]] as const) V[k2] = () => { camera.fov = 65; v.toWorld(eye, camera.position); const a = v.headingAt(eye[2]) + yaw; camera.lookAt(camera.position.x + Math.sin(a), camera.position.y + pit, camera.position.z - Math.cos(a)); };
  if (q.has('cam')) V.cam = at(q.get('cam')!.split(',').map(Number), (q.get('look') ?? '0,1.5,0').split(',').map(Number), n('fov', 40));
  const views = q.has('cam') ? ['cam'] : (q.get('view') ?? 'front').split(','), cols = views.length === 1 ? 1 : views.length < 5 ? 2 : 3, rows = Math.ceil(views.length / cols), w = innerWidth / cols, h = innerHeight / rows; const T = n('t', 1);
  v.setDoors(n('doors', views.includes('doors') ? 1 : 0), side); v.update(0.02, T); v.place(path, mid); renderer.setScissorTest(true); renderer.autoClear = true; let tri = 0, calls = 0;
  views.forEach((name, i) => { V[name](); camera.aspect = w / h; camera.near = 0.05; camera.updateProjectionMatrix(); const x = (i % cols) * w, y = innerHeight - (Math.floor(i / cols) + 1) * h; renderer.setViewport(x, y, w, h); renderer.setScissor(x, y, w, h); env.shadowRadius = Math.min(60, L * 0.7 + 6); env.update(T, origin, renderer); renderer.render(scene, camera); tri = renderer.info.render.triangles; calls = renderer.info.render.calls; });
  (window as never as Record<string, unknown>).__info = { kind, ms: +ms.toFixed(1), own: (v as unknown as { triangles?: number }).triangles, frame: tri, calls, programs: renderer.info.programs?.length, h0 }; (window as never as { __ready: boolean }).__ready = true;
}
