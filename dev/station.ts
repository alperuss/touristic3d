/** Station hall with a train and the tunnel behind it. ?v=metro|tram|train|funicular & at=wait|stairsTop|... (eye at that anchor) & yaw,pitch & train=metres from the stop | none & light=0 (street light) & people=0 & tun=metre (eye in the tunnel) & name & ref & color */
import * as THREE from 'three';
import { VEHICLES, type StationAnchors, type VehicleKind } from '../src/contracts';
import { Polyline3 } from '../src/core/math';
import { DEFAULT_STYLE } from '../src/core/style';
import type { Vehicle, VehicleOptions } from '../src/model/vehicles/base';
import { createStation, createTunnel, lightUnderground } from '../src/model/station';
import { hallGeometry } from '../src/model/station/hall';
import { createStage } from './stage';

const st = createStage({ cam: [-12, 2.6, 5], look: [8, 1.6, 2], ground: false }), q = st.q, kind = (q.get('v') ?? 'metro') as VehicleKind, spec = VEHICLES[kind], color = '#' + (q.get('color') ?? 'c8322b'), L = spec.length + 14;
const names = ['Harbour', 'Old Town', 'Central Station', 'Museum Square', 'City Park', 'University', 'Market Hall', 'Botanical Garden', 'Stadium', 'Riverside', 'West Gate', 'Airport'], g0 = performance.now(), hallMs = (hallGeometry(kind, L), performance.now() - g0), t0 = performance.now();
const s = createStation({ name: q.get('name') ?? 'Museum Square', lineRef: q.get('ref') ?? 'M2', color, textColor: '#ffffff', stops: q.has('name') ? [...names.slice(0, 3), q.get('name')!, ...names.slice(4)] : names, length: L, style: DEFAULT_STYLE }), ms = performance.now() - t0; st.scene.add(s.group);
// the track runs along +X in front of the platform (travel direction +X), slightly bent beyond the station
const w = spec.width / 2 + 0.08, p: number[] = [], y = -spec.floor; for (let x = -400; x <= 60; x += 20) p.push(x, y, -w); { let x = 60, z = -w, h = Math.PI / 2; for (let i = 0; i < 60; i++) { h += 6 / 260; x += Math.sin(h) * 6; z -= Math.cos(h) * 6; p.push(x, y, z); } } const path = new Polyline3(p), stop = 400;
const t1 = performance.now(), tubes = [createTunnel(path, stop + L / 2, stop + L / 2 + 180, { kind }), createTunnel(path, stop - L / 2 - 180, stop - L / 2, { kind })], mt = performance.now() - t1; for (const t of tubes) st.scene.add(t);
const env = st.env as unknown as { dome: THREE.Mesh }; env.dome.visible = false; if (q.get('light') !== '0') { lightUnderground(st.env, true); st.onTick(() => lightUnderground(st.env, true)); }
let v: Vehicle | null = null; const at = q.get('train') ?? '0';
if (at !== 'none') {
  const o: VehicleOptions = { style: DEFAULT_STYLE, color, textColor: '#ffffff', mirror: false, seed: 5 }; v = kind === 'tram' ? (await import('../src/model/vehicles/tram')).createTram(o) : kind === 'train' ? (await import('../src/model/vehicles/train')).createTrain(o) : kind === 'funicular' ? (await import('../src/model/vehicles/funicular')).createFunicular(o) : (await import('../src/model/vehicles/metro')).createMetro(o);
  v.setSigns(q.get('ref') ?? 'M2', 'Airport', color, '#fff'); v.setNextStop('City Park'); v.setPassengers(4, 0.45); v.setState({ interior: q.has('ride') }); v.place(path, stop + Number(at)); v.setDoors(Number(q.get('doors') ?? 0), 1); st.scene.add(v.group); st.onTick((dt, t) => v!.update(dt, t));
}
if (q.get('people') !== '0') { const m = await import('../src/model/people/traveller'), who = m.createTraveller({ style: 'a', seed: 3 }), a = s.anchors[(q.get('who') ?? 'stairsBottom') as keyof StationAnchors]; who.group.position.set(...a); who.group.rotation.y = Number(q.get('face') ?? 90) * Math.PI / 180; const anim = (q.get('anim') ?? 'idle') as 'idle'; who.setAnim(anim, 0); st.scene.add(who.group); st.onTick((dt) => who.update(dt)); }
const look = (e: THREE.Vector3, yaw: number, pitch: number) => { st.controls.enabled = false; st.camera.position.copy(e); st.controls.target.set(e.x + Math.sin(yaw) * Math.cos(pitch), e.y + Math.sin(pitch), e.z - Math.cos(yaw) * Math.cos(pitch)); st.camera.near = 0.06; st.camera.fov = Number(q.get('fov') ?? 68); st.camera.updateProjectionMatrix(); st.camera.lookAt(st.controls.target); st.controls.update(); }, rad = (k: string, d: number) => Number(q.get(k) ?? d) * Math.PI / 180;
if (q.has('at')) { const a = s.anchors[q.get('at') as keyof StationAnchors]; look(new THREE.Vector3(a[0], a[1] + 1.6, a[2]), rad('yaw', 0), rad('pitch', -2)); }
if (q.has('tun')) { const a = path.smoothAt(stop + Number(q.get('tun')), 3); look(new THREE.Vector3(a.x, a.y + 2.4, a.z), a.heading + rad('yaw', 0), rad('pitch', -2)); }
if (q.has('ride') && v) { const e = v.toWorld(v.spec.fpsEye, new THREE.Vector3()); look(e, v.headingAt(v.spec.fpsEye[2]) + v.spec.ride.heading + rad('yaw', 0), rad('pitch', -2)); }
st.onTick((dt, t) => s.update(dt, t));
(window as never as { info: unknown }).info = () => { const I = st.renderer.info.render; return { calls: I.calls, tris: I.triangles, geometry: Math.round(hallMs), hallTris: hallGeometry(kind, L).triangles, hall: Math.round(ms), tunnel: Math.round(mt), tunnelTris: ((tubes[0] as THREE.Mesh).geometry.index!.count / 3) | 0 }; }; 
// ?sheet=x,y,z,yaw,pitch,fov;... renders all these eyes into one picture (cheap contact sheets)
if (q.has('sheet')) {
  const V = q.get('sheet')!.split(';').map((t) => t.split(',').map(Number)), W = 640, H = 360, c = document.createElement('canvas'); c.width = W * 2; c.height = H * Math.ceil(V.length / 2); c.style.cssText = 'position:fixed;left:0;top:0;z-index:9'; st.renderer.setPixelRatio(1); st.renderer.setSize(W, H); st.camera.aspect = W / H; const x = c.getContext('2d')!; st.controls.enabled = false;
  st.env.shadowRadius = 40; st.env.update(1, new THREE.Vector3(10, 0, 0), st.renderer); if (q.get('light') !== '0') lightUnderground(st.env, true); s.update(0, 1); v?.update(0.1, 1);
  V.forEach(([ex, ey, ez, yaw = 90, pitch = -3, fov = 60], i) => { if (q.has('ride') && v) { v.place(path, stop + ex); v.setState({ interior: true }); const e = v.toWorld(v.spec.fpsEye, new THREE.Vector3()); yaw = (v.headingAt(v.spec.fpsEye[2]) + v.spec.ride.heading) * 180 / Math.PI + ey; ex = e.x; ey = e.y; ez = e.z; pitch = -2; fov = 68; } const a = yaw * Math.PI / 180, b = pitch * Math.PI / 180, cam = st.camera; cam.near = 0.06; cam.fov = fov; cam.updateProjectionMatrix(); cam.position.set(ex, ey, ez); cam.lookAt(ex + Math.sin(a) * Math.cos(b), ey + Math.sin(b), ez - Math.cos(a) * Math.cos(b)); st.renderer.render(st.scene, cam); x.drawImage(st.renderer.domElement, (i % 2) * W, (i >> 1) * H); });
  document.body.append(c); (window as never as { __ready: boolean }).__ready = true;
} else st.ready();
