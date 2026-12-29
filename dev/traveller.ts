/**
 * Traveller test page.
 *   ?rest=1&style=ab           bind pose          ?rest=1&part=head&wire=1
 *   ?style=ab&anim=walk&speed=1.35                live, walks on the spot (orbit with the mouse)
 *   ?style=a&n=8&gap=1.0                          n copies along the walking direction, one phase step apart
 * window.__shot("anim=..&speed=..&t=..&cam=..&look=..&fov=..&hour=..&fp=1&slope=0.1&lookat=x,y,z") simulates t seconds and renders.
 */
import * as THREE from 'three';
import { createStage } from './stage';
import type { Anim } from '../src/contracts';
import { createTraveller, type Traveller } from '../src/actors/traveller';
import { strideOf, STAIR_STRIDE } from '../src/actors/traveller/anims';
import { acquireModel, type StyleId } from '../src/actors/traveller/model';
const s = createStage({ cam: [1.2, 1.6, -3.2], look: [0, 0.95, 0] }), q = s.q, info = document.getElementById('i')!;
const styles = (q.get('style') ?? 'a').split('') as StyleId[], n = Number(q.get('n') ?? 1), gap = Number(q.get('gap') ?? 1), list: Traveller[] = [];
const extra = new THREE.Group(); s.scene.add(extra);
styles.forEach((st, i) => {
  const t0 = performance.now(), m = acquireModel(st), ms = performance.now() - t0; info.textContent += `${st}: ${m.triangles} tris ${ms.toFixed(0)} ms ${JSON.stringify(m.counts)}  `; const x = (i - (styles.length - 1) / 2) * 1.1;
  if (q.has('rest')) {
    const g = m.geometry.clone(); g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight'); if (q.has('part')) { const r = m.ranges[q.get('part')!]; g.setDrawRange(r.start, r.count); }
    const me = new THREE.Mesh(g, q.has('wire') ? new THREE.MeshBasicMaterial({ wireframe: true, color: 0x222222 }) : m.material); me.castShadow = me.receiveShadow = true; me.position.x = x; s.scene.add(me); return;
  }
  for (let j = 0; j < n; j++) { const t = createTraveller({ style: st, seed: 3 }); t.group.position.set(x, 0, (j - (n - 1) / 2) * gap); s.scene.add(t.group); list.push(t); }
});
if (n > 1) info.textContent = '';
const sim = (t: Traveller, secs: number) => { for (let r = secs; r > 1e-6; r -= 1 / 60) t.update(Math.min(r, 1 / 60)); };
(window as never as { __shot(v: string): unknown }).__shot = (v) => {
  const p = new URLSearchParams(v), vec = (k: string) => p.get(k)!.split(',').map(Number) as [number, number, number];
  if (p.has('cam')) s.camera.position.set(...vec('cam')); if (p.has('look')) s.controls.target.set(...vec('look')); if (p.has('fov')) { s.camera.fov = Number(p.get('fov')); s.camera.updateProjectionMatrix(); } if (p.has('hour')) s.env.setHour(Number(p.get('hour')));
  s.camera.lookAt(s.controls.target); extra.clear();
  if (p.has('pole')) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 2.2, 12), new THREE.MeshStandardMaterial({ color: 0xe0b030, roughness: 0.4 })); m.position.set(0.28, 1.1, 0); extra.add(m); }
  if (p.has('seat')) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.06, 0.42), new THREE.MeshStandardMaterial({ color: 0x35506b })); m.position.set(0, 0.41, 0.0); const b = m.clone(); b.geometry = new THREE.BoxGeometry(0.45, 0.62, 0.05); b.position.set(0, 0.76, 0.225); extra.add(m, b); }
  if (p.has('reader')) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.16), new THREE.MeshStandardMaterial({ color: 0x30363c })); m.position.set(0.21, 1.11, -0.5); extra.add(m); }
  if (p.has('button')) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.017, 2.2, 12), new THREE.MeshStandardMaterial({ color: 0xe0b030, roughness: 0.4 })), b = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.03), new THREE.MeshStandardMaterial({ color: 0xb03020 })); m.position.set(0.28, 1.1, -0.3); b.position.set(0.28, 1.25, -0.28); extra.add(m, b); }
  const a = (p.get('anim') ?? 'idle') as Anim, speed = Number(p.get('speed') ?? 0), secs = Number(p.get('t') ?? 1);
  if (n > 1) list.forEach((t, i) => { const c = createTraveller({ style: styles[Math.floor(i / n)], seed: 3 }); c.group.position.copy(t.group.position); t.dispose(); s.scene.add(c.group); list[i] = c; });
  list.forEach((t, i) => { const cyc = speed > 0 ? (a === 'walk' ? strideOf(speed) : STAIR_STRIDE) / speed : 0; t.slope = Number(p.get('slope') ?? 0); t.setAnim(a, speed); t.lookAt(p.has('lookat') ? new THREE.Vector3(...vec('lookat')) : null); sim(t, secs + (n > 1 ? (i % n) * cyc / n : 0)); });
  if (p.has('fp')) { const t = list[0]; t.setFirstPerson(p.get('fp') === '1'); if (p.get('fp') === '1') { t.headWorld(s.camera.position); s.camera.position.z -= 0.02; s.camera.near = 0.05; s.camera.updateProjectionMatrix(); s.camera.lookAt(s.controls.target); } }
  s.env.shadowRadius = Math.max(3, s.camera.position.distanceTo(s.controls.target) * 1.1); s.env.update(1, s.controls.target, s.renderer); s.renderer.render(s.scene, s.camera); return null;
};
const a0 = (q.get('anim') ?? 'idle') as Anim, v0 = Number(q.get('speed') ?? 0); for (const t of list) t.setAnim(a0, v0);
s.onTick((dt) => { for (const t of list) sim(t, dt); });
s.ready();
