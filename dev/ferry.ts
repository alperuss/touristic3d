/** ?view=tps|fps|side  door=0..1 side=1|-1 load=0..1 speed=6 path=curve ref= head= next= color= lod=0|1|2 */
import * as THREE from 'three';
import { createStage } from './stage';
import { createFerry } from '../src/actors/vehicles/ferry';
import { DEFAULT_STYLE } from '../src/core/style';
import { Polyline3 } from '../src/core/math';
import { VEHICLES } from '../src/contracts';

const s = createStage({ cam: [38, 14, -34], look: [0, 4, 0], ground: false }), q = s.q, num = (k: string, d: number) => Number(q.get(k) ?? d);
const water = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1d5a6b, roughness: 0.18 })); water.receiveShadow = true; s.scene.add(water);
const color = q.get('color') ?? '#1f4e9e', f = createFerry({ style: DEFAULT_STYLE, color, textColor: '#ffffff', mirror: false, seed: num('seed', 3) }); s.scene.add(f.group);
const pts: number[] = []; if (q.get('path') === 'curve') for (let i = 0; i <= 60; i++) { const a = i / 60 * 2.4; pts.push(300 - Math.cos(a) * 300 - 163.9, 0, 300 * Math.sin(-a) + 267.4); } else pts.push(0, 0, 400, 0, 0, -400);
const path = new Polyline3(pts), at = num('s', q.get('path') === 'curve' ? 330 : 400);
f.setSigns(q.get('ref') ?? 'F2', q.get('head') ?? 'Old Harbour', color, '#ffffff'); f.setNextStop(q.get('next') ?? 'Castle Pier'); f.setPassengers(num('seed', 3), num('load', 0.7)); f.setDoors(num('door', 0), num('side', 1) as 1 | -1);
if (q.has('pier')) { const m = new THREE.Mesh(new THREE.BoxGeometry(14, 2, 30), new THREE.MeshStandardMaterial({ color: 0xa7a29a, roughness: 0.9 })); m.position.set(14.2, 0.45, 0); m.receiveShadow = m.castShadow = true; s.scene.add(m); }
if (q.has('lod')) f.ship.traverse((o) => { if (o instanceof THREE.LOD) { o.autoUpdate = false; o.levels.forEach((l, i) => { l.object.visible = i === num('lod', 0); }); } });
const sp = num('speed', 6), v = new THREE.Vector3();
s.onTick((dt, t) => {
  f.setState({ night: s.env.night, speed: sp }); f.place(path, at + (q.has('t') ? 0 : t * sp)); f.update(dt, t);
  if (q.get('view') === 'fps') { const e = VEHICLES.ferry.fpsEye; f.toWorld(e, s.camera.position); const h = num('yaw', 90) * Math.PI / 180, p = num('pitch', -6) * Math.PI / 180; f.toWorld([e[0] + Math.sin(h) * Math.cos(p), e[1] + Math.sin(p), e[2] - Math.cos(h) * Math.cos(p)], v); s.controls.target.copy(v); s.camera.lookAt(v); s.controls.enabled = false; }
});
if (q.has('info')) { s.renderer.info.autoReset = true; s.onTick(() => { (window as never as { __info: object }).__info = { calls: s.renderer.info.render.calls, tris: s.renderer.info.render.triangles }; }); }
s.ready();
Object.assign(window, { ferry: f, renderer: s.renderer });
