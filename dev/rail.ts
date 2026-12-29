/**
 * Test track for rail vehicles. ?v=tram|metro|train|funicular & path=straight|curve|slope & doors=0..1 & side=1|-1 & load=0..1
 * & s=metres & color=hex & ref & head & next & eye=yaw,pitch (first person at fpsEye, degrees) & seat=x,y,z (eye anywhere, local) & far=0|1|2 (level of detail)
 */
import * as THREE from 'three';
import { createStage } from './stage';
import { Polyline3 } from '../src/core/math';
import { DEFAULT_STYLE } from '../src/core/style';
import type { Vehicle, VehicleOptions } from '../src/actors/vehicles/base';

export async function run(def: string) {
  const st = createStage({ cam: [12, 4, -22], look: [0, 1.6, -6], ground: true }), q = st.q, kind = q.get('v') ?? def, color = '#' + (q.get('color') ?? ({ tram: 'c8322b', metro: '1f6fb5', train: '2a7f5f', funicular: 'b5402e' } as Record<string, string>)[kind]);
  const mods: Record<string, () => Promise<(o: VehicleOptions) => Vehicle>> = {
    tram: async () => (await import('../src/actors/vehicles/tram')).createTram, metro: async () => (await import('../src/actors/vehicles/metro')).createMetro,
    train: async () => (await import('../src/actors/vehicles/train')).createTrain, funicular: async () => (await import('../src/actors/vehicles/funicular')).createFunicular,
  };
  const make = await mods[kind](), t0 = performance.now(), v = make({ style: DEFAULT_STYLE, color, textColor: '#ffffff', mirror: false, seed: 5 }), ms = performance.now() - t0; st.scene.add(v.group);
  const p: number[] = [], mode = q.get('path') ?? 'straight';
  if (mode === 'straight') p.push(0, 0, 200, 0, 0, -200); else if (mode === 'curve') { p.push(0, 0, 200, 0, 0, 0); for (let a = 0; a <= 90; a += 3) { const R = Number(q.get('r') ?? 30), t = a * Math.PI / 180; p.push(R - R * Math.cos(t), 0, -R * Math.sin(t)); } p.push(250, 0, -Number(q.get('r') ?? 30)); } else { const k = Number(q.get('grade') ?? 0.22); p.push(0, -200 * k, 200, 0, 200 * k, -200); }
  const path = new Polyline3(p), s = Number(q.get('s') ?? (mode === 'curve' ? 215 : path.length / 2));
  if (mode === 'slope') { const k = Number(q.get('grade') ?? 0.22), g = new THREE.Mesh(new THREE.PlaneGeometry(12, 400).rotateX(-Math.PI / 2 + Math.atan(k)), new THREE.MeshStandardMaterial({ color: 0x8d8a83 })); g.receiveShadow = true; st.scene.add(g); }
  // rails, so the wheels stand on something
  for (const sd of [-1, 1]) { const pts: THREE.Vector3[] = []; for (let u = 0; u <= path.length; u += 2) { const a = path.at(u), h = path.smoothAt(u).heading; pts.push(new THREE.Vector3(a.x + Math.cos(h) * sd * 0.755, a.y - 0.03, a.z + Math.sin(h) * sd * 0.755)); } st.scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length, 0.035, 5), new THREE.MeshStandardMaterial({ color: 0x9a9a98, metalness: 0.7, roughness: 0.4 }))); }
  v.place(path, s); v.setSigns(q.get('ref') ?? 'T1', q.get('head') ?? 'Old Harbour', color, '#ffffff'); v.setNextStop(q.get('next') ?? 'Museum Square'); v.setPassengers(7, Number(q.get('load') ?? 0.6)); v.setDoors(Number(q.get('doors') ?? 0), Number(q.get('side') ?? 1) as 1); v.setState({ night: st.env.night, braking: q.get('brake') === '1', interior: q.has('eye') || q.has('seat'), indicator: Number(q.get('ind') ?? 0) as 1 });
  if (q.has('eye') || q.has('seat')) {
    const [yaw, pitch] = (q.get('eye') ?? '0,0').split(',').map(Number), e = q.get('seat')?.split(',').map(Number) as [number, number, number] ?? v.spec.fpsEye, w = v.toWorld(e, new THREE.Vector3()), base = q.has('seat') ? 0 : v.spec.ride.heading, h = v.headingAt(e[2]) + base + (yaw || 0) * Math.PI / 180, pt = (pitch || 0) * Math.PI / 180; st.controls.enabled = false;
    st.controls.target.set(w.x + Math.sin(h) * Math.cos(pt), w.y + Math.sin(pt), w.z - Math.cos(h) * Math.cos(pt)); st.camera.position.copy(w); st.camera.fov = Number(q.get('fov') ?? 65); st.camera.updateProjectionMatrix(); st.camera.lookAt(st.controls.target); st.controls.update();
    for (const [i, c] of [0xd9b48a, 0xb8452f, 0xe8e2d4, 0x3f7f86, 0xc9a86a, 0x9aa8a0].entries()) for (const sd of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(8, 9 + (i * 5) % 7, 11), new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 })); m.position.set(sd * 16, 4, i * 13 - 45); m.castShadow = m.receiveShadow = true; st.scene.add(m); }
  }
  if (q.has('far')) { const l = (v as unknown as { lod: THREE.LOD }).lod; l.autoUpdate = false; l.levels.forEach((x, i) => { x.object.visible = i === Number(q.get('far')); }); }
  const info = () => { const I = st.renderer.info.render; return { calls: I.calls, tris: I.triangles, build: Math.round(ms) }; }; (window as never as { info: unknown }).info = info;
  if (q.get('run') === '1') st.onTick((_dt, t) => v.place(path, s + ((t * 6) % 100) - 50)); st.onTick((dt, t) => v.update(dt, t));
  // ?sheet=x,y,z,lx,ly,lz,fov | i,x,y,z,yaw,pitch,fov (local eye); ... : several pictures in one
  if (q.has('sheet')) {
    const V = q.get('sheet')!.split(';').map((t) => t.split(',')), W = 640, H = 360, c = document.createElement('canvas'); c.width = W * 2; c.height = H * Math.ceil(V.length / 2); c.style.cssText = 'position:fixed;left:0;top:0;z-index:9'; st.renderer.setPixelRatio(1); st.renderer.setSize(W, H); st.camera.aspect = W / H; const x = c.getContext('2d')!; st.controls.enabled = false; v.update(0.1, 1);
    V.forEach((a, i) => { const n = a.map(Number), cam = st.camera, look = new THREE.Vector3(); if (a[0] === 'i') { const e = v.toWorld([n[1], n[2], n[3]], cam.position), h = v.headingAt(n[3]) + (n[4] || 0) * Math.PI / 180, b = (n[5] || 0) * Math.PI / 180; look.set(e.x + Math.sin(h) * Math.cos(b), e.y + Math.sin(b), e.z - Math.cos(h) * Math.cos(b)); cam.fov = n[6] || 70; v.setState({ interior: true }); } else { cam.position.set(n[0], n[1], n[2]); look.set(n[3], n[4], n[5]); cam.fov = n[6] || 45; v.setState({ interior: false }); }
      cam.near = 0.06; cam.updateProjectionMatrix(); cam.lookAt(look); st.env.shadowRadius = 60; for (let k = 0; k < 2; k++) { st.env.update(1, look, st.renderer); st.renderer.render(st.scene, cam); } x.drawImage(st.renderer.domElement, (i % 2) * W, (i >> 1) * H); });
    document.body.append(c); (window as never as { __ready: boolean }).__ready = true;
  } else st.ready();
}
