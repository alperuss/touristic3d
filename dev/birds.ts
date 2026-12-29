/** ?kind=gull|pigeon  view=flock|ferry|model|balloons|kites  sim=SECONDS of simulation before the first frame */
import * as THREE from 'three';
import { createStage } from './stage';
import { Birds, type BirdKind } from '../src/world/life/gulls';
import { Balloons, Kites } from '../src/world/life/sky';
import { createFerry } from '../src/actors/vehicles/ferry';
import { DEFAULT_STYLE } from '../src/core/style';
import { Polyline3 } from '../src/core/math';

const q = new URLSearchParams(location.search), view = q.get('view') ?? 'flock', kind = (q.get('kind') ?? 'gull') as BirdKind, s = createStage({ cam: [10, 4, 12], look: [0, 2, 0], ground: kind === 'pigeon' && view === 'flock' || view === 'model' || view === 'balloons' || view === 'kites' }), sim = Number(q.get('sim') ?? 12);
if (view === 'balloons') { const b = new Balloons({ centre: [0, 0, 0], radius: 700, count: Number(q.get('count') ?? 16), seed: 5 }); s.scene.add(b.object); s.onTick((dt, t) => b.update({ time: t + sim })); }
else if (view === 'kites') { const b = new Kites({ centre: [0, 0, 0], radius: 40, count: 7, seed: 5 }); s.scene.add(b.object); s.onTick((dt, t) => b.update({ time: t + sim })); }
else {
  if (kind === 'gull' && view !== 'model') { const w = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1d5a6b, roughness: 0.18 })); w.receiveShadow = true; s.scene.add(w); }
  const birds = new Birds({ kind, count: Number(q.get('count') ?? 60), seed: 3, centre: [0, 0, 0], radius: view === 'ferry' ? 60 : kind === 'gull' ? 26 : 16, sitting: view === 'model' ? 1 : undefined }); s.scene.add(birds.object);
  let step = (dt: number) => birds.update({ dt, time: 0 });
  if (view === 'ferry') { const f = createFerry({ style: DEFAULT_STYLE, color: '#1f4e9e', textColor: '#fff', mirror: false, seed: 1 }), path = new Polyline3([0, 0, 3000, 0, 0, -3000]), v = new THREE.Vector3(); f.setSigns('F2', 'Old Harbour', '#1f4e9e', '#fff'); s.scene.add(f.group); let at = 3000 - sim * 6.5; step = (dt) => { at += dt * 6.5; f.setState({ speed: 6.5, night: s.env.night }); f.place(path, at); f.update(dt, at); birds.follow(f.toWorld([0, 6, 26], v), f.headingAt()); birds.update({ dt, time: 0 }); }; }
  if (q.has('scatter')) { for (let t = 0; t < sim - 1.2; t += 0.05) step(0.05); birds.scatter(0, 0, 99); for (let t = 0; t < 1.2; t += 0.05) step(0.05); } else for (let t = 0; t < sim; t += 0.05) step(0.05);
  if (q.get('fly') === '0') void 0; s.onTick((dt) => { if (!q.has('t')) step(dt); }); Object.assign(window, { birds });
}
s.onTick(() => { (window as never as { __info: object }).__info = { calls: s.renderer.info.render.calls, tris: s.renderer.info.render.triangles }; });
s.ready();
