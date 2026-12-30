/**
 * Traveller test page.
 *   ?style=ab&anim=walk&speed=1.35                live, walks on the spot (orbit with the mouse)
 *   ?style=a&n=8&gap=1.0                          n copies along the walking direction, one phase step apart
 *   ?sheet=1                                      all poses side by side, each with what it needs (pole, seat, reader)
 * window.__shot("anim=..&speed=..&t=..&cam=..&look=..&fov=..&hour=..&fp=1&slope=0.1&lookat=x,y,z") simulates t seconds and renders.
 */
import * as THREE from 'three';
import { createStage } from './stage';
import type { Anim } from '../src/contracts';
import { C, Kit, solid } from '../src/model/kit';
import { createTraveller, type StyleId, type Traveller } from '../src/model/people/traveller';
import { strideOf, STAIR_STRIDE } from '../src/actors/traveller/anims';
const s = createStage({ cam: [1.2, 1.6, -3.2], look: [0, 0.95, 0] }), q = s.q, info = document.getElementById('i')!;
const styles = (q.get('style') ?? 'a').split('') as StyleId[], n = Number(q.get('n') ?? 1), gap = Number(q.get('gap') ?? 1), list: Traveller[] = [];
const extra = new THREE.Group(); s.scene.add(extra); const steel = solid({ side: THREE.DoubleSide }), prop = (f: (k: Kit) => void, x = 0) => { const k = new Kit(); f(k); const m = k.mesh(steel); m.position.x = x; extra.add(m); };
const PROPS: Record<string, (k: Kit) => void> = {
  pole: (k) => k.cyl(0.017, 0.017, 2.2, 0.28, 0, 0, C.amber), seat: (k) => k.box(0.45, 0.06, 0.42, 0, 0.38, 0, C.blue).box(0.45, 0.62, 0.05, 0, 0.45, 0.225, C.blue),
  reader: (k) => k.box(0.12, 0.05, 0.16, 0.21, 1.085, -0.5, C.ink), button: (k) => k.cyl(0.017, 0.017, 2.2, 0.28, 0, -0.3, C.amber).box(0.05, 0.08, 0.03, 0.28, 1.21, -0.28, C.coral),
};
styles.forEach((st, i) => {
  const t0 = performance.now(), one = createTraveller({ style: st, seed: 3 }), ms = performance.now() - t0; one.dispose(); info.textContent += `${st}: ${one.triangles} tris ${ms.toFixed(1)} ms  `; const x = (i - (styles.length - 1) / 2) * 1.1;
  for (let j = 0; j < n; j++) { const t = createTraveller({ style: st, seed: 3 }); t.group.position.set(x, 0, (j - (n - 1) / 2) * gap); s.scene.add(t.group); list.push(t); }
});
const POSES: [Anim, number, string?][] = [['idle', 0], ['walk', 1.35], ['walk', 2.6], ['stairsUp', 0.6], ['stairsDown', 0.6], ['sit', 0, 'seat'], ['stand', 0, 'pole'], ['tap', 0, 'reader'], ['press', 0, 'button'], ['phone', 0], ['photo', 0], ['lookUp', 0], ['wave', 0]];
const sheet = () => { while (list.length < POSES.length) { const t = createTraveller({ style: styles[0], seed: 3 }); s.scene.add(t.group); list.push(t); } extra.clear(); POSES.forEach(([a, v, p], i) => { const t = list[i], x = (i - (POSES.length - 1) / 2) * 1.05; t.group.position.set(x, 0, 0); t.setAnim(a, v); sim(t, 1.3); if (p) prop(PROPS[p], x); }); };
if (n > 1) info.textContent = '';
function sim(t: Traveller, secs: number) { for (let r = secs; r > 1e-6; r -= 1 / 60) t.update(Math.min(r, 1 / 60)); }
(window as never as { __shot(v: string): unknown }).__shot = (v) => {
  const p = new URLSearchParams(v), vec = (k: string) => p.get(k)!.split(',').map(Number) as [number, number, number];
  if (p.has('cam')) s.camera.position.set(...vec('cam')); if (p.has('look')) s.controls.target.set(...vec('look')); if (p.has('fov')) { s.camera.fov = Number(p.get('fov')); s.camera.updateProjectionMatrix(); } if (p.has('hour')) s.env.setHour(Number(p.get('hour')));
  s.camera.lookAt(s.controls.target); extra.clear(); if (p.has('sheet')) { sheet(); s.env.shadowRadius = 9; s.env.update(1, s.controls.target, s.renderer); s.renderer.render(s.scene, s.camera); return null; }
  for (const [name, f] of Object.entries(PROPS)) if (p.has(name)) prop(f);
  const a = (p.get('anim') ?? 'idle') as Anim, speed = Number(p.get('speed') ?? 0), secs = Number(p.get('t') ?? 1);
  if (n > 1) list.forEach((t, i) => { const c = createTraveller({ style: styles[Math.floor(i / n)], seed: 3 }); c.group.position.copy(t.group.position); t.dispose(); s.scene.add(c.group); list[i] = c; });
  list.forEach((t, i) => { const cyc = speed > 0 ? (a === 'walk' ? strideOf(speed) : STAIR_STRIDE) / speed : 0; t.slope = Number(p.get('slope') ?? 0); t.setAnim(a, speed); t.lookAt(p.has('lookat') ? new THREE.Vector3(...vec('lookat')) : null); sim(t, secs + (n > 1 ? (i % n) * cyc / n : 0)); });
  if (p.has('fp')) { const t = list[0]; t.setFirstPerson(p.get('fp') === '1'); if (p.get('fp') === '1') { t.headWorld(s.camera.position); s.camera.position.z -= 0.02; s.camera.near = 0.05; s.camera.updateProjectionMatrix(); s.camera.lookAt(s.controls.target); } }
  s.env.shadowRadius = Math.max(3, s.camera.position.distanceTo(s.controls.target) * 1.1); s.env.update(1, s.controls.target, s.renderer); s.renderer.render(s.scene, s.camera); return null;
};
const a0 = (q.get('anim') ?? 'idle') as Anim, v0 = Number(q.get('speed') ?? 0); for (const t of list) t.setAnim(a0, v0); if (q.has('sheet')) sheet();
s.onTick((dt) => { for (const t of list) sim(t, dt); });
s.ready();
