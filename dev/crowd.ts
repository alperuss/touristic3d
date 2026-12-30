/**
 * Crowd test page.
 *   ?c=TR&n=40&mode=row|walk|stand   row = line-up facing the camera, walk = two streams, stand = scattered waiting people
 *   ?mode=ride&load=0.8&seed=1       passengers and a driver on an open deck
 *   ?lod=far|near forces a body; ?q=high; ?gap=0.8; ?per=14 people per row; ?from=0 first person of the row
 * window.__shot("c=JP&mode=row&cam=..&look=..&fov=..&hour=..&t=..") rebuilds, simulates t seconds and renders.
 */
import * as THREE from 'three';
import { createStage } from './stage';
import type { Quality } from '../src/contracts';
import { hash2 } from '../src/core/math';
import { styleFor } from '../src/core/style';
import { C, Kit, solid } from '../src/model/kit';
import { Crowd } from '../src/model/people/crowd';
import { Passengers, type Place } from '../src/model/people/passengers';
import type { CrowdSink } from '../src/world/life/people';
const s = createStage({ cam: [0, 2.2, -9], look: [0, 0.95, 0] }), info = document.getElementById('i')!; let q = s.q, crowd: Crowd | null = null, n = 0, T = 0;
const AT: Record<string, [number, number]> = { TR: [41, 29], FR: [48.86, 2.3], GR: [36.4, 25.4], JP: [35.7, 139.8], IN: [28.6, 77.2], EG: [30, 31.2], SA: [24.6, 46.7], MA: [31.6, -8], NG: [6.5, 3.4], TH: [13.75, 100.5], KR: [37.6, 127], BO: [-16.5, -68.1], BT: [27.5, 89.6], SN: [14.7, -17.4], US: [40.76, -74], BR: [-22.97, -43.2], GB: [51.5, -0.1], TZ: [-6.8, 39.3], ET: [9, 38.7], ID: [-8.5, 115.2], AE: [25.2, 55.3], DE: [49.4, 10.2] };
function build() { crowd?.dispose(); const c = q.get('c') ?? 'TR', [la, lo] = AT[c] ?? [NaN, NaN]; n = Number(q.get('n') ?? 28); crowd = new Crowd(n, (q.get('q') ?? 'high') as Quality, styleFor(c, la, lo)); s.scene.add(crowd.object); T = 0; const sink: CrowdSink = crowd; void sink; if (q.has('lod')) crowd.update(new THREE.Vector3(0, q.get('lod') === 'far' ? 9999 : 1, 0)); }
let ride: Passengers | null = null;
function deck() {
  if ((q.get('mode') ?? '') !== 'ride') return false; if (ride) { ride.fill(Number(q.get('seed') ?? 1), Number(q.get('load') ?? 0.8)); return true; }
  const k = new Kit(), at: Place[] = [{ x: -0.7, y: 0.1, z: -4.6, heading: 0, sit: true, drive: true }]; k.box(2.5, 0.1, 11, 0, 0, 0, C.clay2);
  for (let i = 0; i < 6; i++) for (const x of [-0.95, -0.5, 0.5, 0.95]) at.push({ x, y: 0.1, z: -3 + i * 0.85, heading: 0, sit: true }); for (let i = 0; i < 5; i++) at.push({ x: 0.1 * (i % 2 ? 1 : -1), y: 0.1, z: 2.4 + i * 0.55, heading: 1.4 * (i % 2 ? 1 : -1), sit: false });
  for (const p of at) if (p.sit) k.box(0.42, 0.06, 0.42, p.x, 0.5, p.z + 0.02, C.blue).box(0.42, 0.55, 0.05, p.x, 0.56, p.z + 0.24, C.blue); s.scene.add(k.mesh(solid()));
  ride = new Passengers(at, styleFor(q.get('c') ?? 'TR').people); s.scene.add(ride.object); return deck();
}
function step(dt: number) {
  if (deck()) { if (crowd) crowd.object.visible = false; info.textContent = `${ride!.object.count} people, ${ride!.triangles} triangles`; return; }
  if (!crowd) return; T += dt; const mode = q.get('mode') ?? 'row', gap = Number(q.get('gap') ?? 0.8), per = Number(q.get('per') ?? 14), from = Number(q.get('from') ?? 0), rows = Math.ceil(n / per), v0 = Number(q.get('v') ?? 0);
  for (let i = 0; i < n; i++) {
    const ph = hash2(i + from, 5), r = hash2(i, 9), r2 = hash2(i, 13);
    if (mode === 'row') crowd.set(i, ((i % per) - (Math.min(per, n) - 1) / 2) * gap, 0, (Math.floor(i / per) - (rows - 1) / 2) * 1.6 - v0 * T, Number(q.get('h') ?? 0), v0, ph);
    else if (mode === 'stand') crowd.set(i, (r - 0.5) * 14, 0, (r2 - 0.5) * 12, hash2(i, 21) * 6.28, 0, ph);
    else { const back = i % 2 === 1, v = 0.95 + r * 0.6, L = 44, z = (((r2 * L + v * T) % L) + L) % L - L / 2; crowd.set(i, (back ? 0.4 : -2.6) + r * 2.4, 0, back ? z : -z, back ? Math.PI : 0, v, ph); }
  }
  crowd.count = n; crowd.commit(); info.textContent = `${q.get('c') ?? 'TR'} near ${crowd.stats.near} far ${crowd.stats.far} tris ${crowd.stats.triangles}`;
}
(window as never as { __shot(v: string): unknown }).__shot = (v) => {
  const p = new URLSearchParams(v), vec = (k: string) => p.get(k)!.split(',').map(Number) as [number, number, number]; q = new URLSearchParams([...s.q, ...p]); for (const [k, x] of p) q.set(k, x); build();
  if (p.has('cam')) s.camera.position.set(...vec('cam')); if (p.has('look')) s.controls.target.set(...vec('look')); if (p.has('fov')) { s.camera.fov = Number(p.get('fov')); s.camera.updateProjectionMatrix(); } if (p.has('hour')) s.env.setHour(Number(p.get('hour'))); s.camera.lookAt(s.controls.target); s.camera.updateMatrixWorld(); if (!q.has('lod')) crowd!.update(s.camera);
  const t = Number(p.get('t') ?? 1); for (let k = 0; k <= Math.round(t * 30); k++) { s.env.update(k / 30, s.controls.target, s.renderer); step(k ? 1 / 30 : 0); }
  s.env.shadowRadius = Math.max(5, s.camera.position.distanceTo(s.controls.target) * 1.1); s.env.update(t, s.controls.target, s.renderer); const t0 = performance.now(); for (let k = 0; k < 20; k++) crowd!.commit(); const ms = (performance.now() - t0) / 20; s.renderer.render(s.scene, s.camera); return { ...crowd!.stats, commitMs: +ms.toFixed(3) };
};
build(); s.onTick((dt) => { if (!q.has('lod')) crowd!.update(s.camera); step(dt); }); s.ready();
