/**
 * Landmarks of the model in isolation.
 *   ?hero=eiffel,galata&lod=0 | 1 | s (switch by triangles)      contact sheet of heroes, one picture each; &view=front|street|high|air &night
 *   ?k=mosque&cc=TR,MA&seed=1,2&sx=24&sz=30&h=22                 generated shrines, one picture each
 * window.__info: triangles, vertices, care, milliseconds
 */
import * as THREE from 'three';
import type { ShrineDef } from '../src/contracts';
import { DEFAULT_STYLE } from '../src/core/style';
import { HEROES, type HeroId } from '../src/world/landmarks/hero/table';
import { hero, run } from '../src/model/landmarks/run';
import { stone } from '../src/model/landmarks/heroes';
import { toGeometry, type SolidArrays } from '../src/model/kit';
import { createStage } from './stage';

const s = createStage({ cam: [30, 12, -45], look: [0, 8, 0] }), q = s.q, num = (k: string, d: number) => Number(q.get(k) ?? d), lod = num('lod', 0) as 0 | 1, info: string[] = [], list: { a: SolidArrays; r: number; h: number }[] = [];
for (const id of (q.get('hero') === 'all' ? HEROES.map((h) => h.id) : (q.get('hero')?.split(',') ?? [])).slice(num('from', 0), num('from', 0) + num('n', 99)) as HeroId[]) { const t0 = performance.now(), o = hero(id, lod, q.has('fit') ? (q.get('fit')!.split(',').map(Number) as [number, number, number]) : undefined), h = HEROES.find((x) => x.id === id)!; if (!o) continue; list.push({ a: o, r: h.radius, h: h.height }); info.push(`${id} ${o.index.length / 3} tris ${o.position.length / 3} v ${Math.round(performance.now() - t0)}ms`); }
if (q.has('k')) for (const k of q.get('k')!.split(',')) for (const cc of (q.get('cc') ?? 'TR').split(',')) for (const seed of (q.get('seed') ?? '1').split(',')) {
  const def: ShrineDef = { kind: k as ShrineDef['kind'], x: 0, y: 0, z: 0, heading: 0, sx: num('sx', 24), sz: num('sz', 30), h: num('h', 22), towers: [], seed: +seed, id: 't' }, t0 = performance.now(), o = run({ t: 'shrines', defs: [def], style: { ...DEFAULT_STYLE, id: cc }, country: q.has('c') ? cc : undefined, lod, o: [0, 0, 0] }); if (o.a) { list.push({ a: o.a, r: Math.hypot(def.sx, def.sz) / 2, h: def.h * 1.5 }); info.push(`${k} ${cc} ${seed}: ${o.a.index.length / 3} tris far ${o.far?.map((f) => f.index.length / 3).join('/')} ${Math.round(performance.now() - t0)}ms`); }
}
(window as never as { __info: string[] }).__info = info;
const W = num('W', 480), H = num('H', 320), cols = Math.max(1, Math.floor(innerWidth / W)), c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = cols * W; c.height = Math.ceil(list.length / cols) * H; c.style.cssText = 'position:fixed;left:0;top:0;z-index:9'; s.renderer.setPixelRatio(1); s.renderer.setSize(W, H); s.camera.aspect = W / H; s.controls.enabled = false; if (q.has('night')) s.env.setHour(21.5);
const V = { front: [0.55, 0.1], street: [0.3, -1], side: [1.2, 0.25], high: [0.7, 0.55], air: [0.8, 0.9], back: [2.6, 0.3] }[q.get('view') ?? 'front'] ?? [0.55, 0.1], az = q.has('az') ? num('az', 0) : V[0];
list.forEach((l, i) => {
  const m = new THREE.Mesh(toGeometry(l.a), stone()); m.castShadow = m.receiveShadow = true; s.scene.add(m); m.geometry.computeBoundingSphere(); const S = m.geometry.boundingSphere!.radius, e = V[1], cam = s.camera, R = (e < 0 ? Math.max(l.r + 14, l.h * 0.75) : (S / Math.tan(21 * Math.PI / 180)) * 0.95) * num('zoom', 1), k = Math.hypot(1, Math.max(0, e));
  cam.near = 0.3; cam.fov = e < 0 ? 62 : 42; cam.updateProjectionMatrix(); cam.position.set(Math.sin(az) * R / k, e < 0 ? 1.7 : Math.max(2, (R * e) / k + l.h * 0.12), -Math.cos(az) * R / k); cam.lookAt(0, e < 0 ? Math.min(l.h * 0.42, R * 0.4) : l.h * num('at', 0.42), 0);
  s.env.shadowRadius = Math.max(l.r * 1.3, l.h * 0.8); s.env.update(1, new THREE.Vector3(0, l.h * 0.3, 0), s.renderer); s.renderer.render(s.scene, cam); x.drawImage(s.renderer.domElement, (i % cols) * W, Math.floor(i / cols) * H, W, H); x.fillStyle = q.has('night') ? '#fff' : '#223'; x.font = '12px sans-serif'; x.fillText(info[i], (i % cols) * W + 6, Math.floor(i / cols) * H + 14); m.removeFromParent(); m.geometry.dispose();
});
document.body.append(c); (window as never as { __ready: boolean }).__ready = true;
