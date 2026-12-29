/**
 * Places of worship and hero landmarks in isolation.
 *   ?k=mosque&cc=TR&sx=24&sz=30&h=22&seed=1&lod=0      one shrine (front faces the camera when the camera is at -z)
 *   ?k=mosque&cc=TR,MA,EG&...                          several side by side
 *   ?hero=eiffel&lod=0                                 a hero landmark
 *   ?field=1                                           ShrineField with a random village of shrines
 */
import * as THREE from 'three';
import { createStage } from './stage';
import { DEFAULT_STYLE } from '../src/core/style';
import type { Quality, ShrineDef } from '../src/contracts';
import { Frame, makeArea } from '../src/geo/frame';
import { createHero, Heroes, type HeroId } from '../src/world/landmarks/heroes';
import { createShrine, ShrineField } from '../src/world/landmarks/shrines';

const s = createStage({ cam: [30, 12, -45], look: [0, 8, 0] }), q = s.q, num = (k: string, d: number) => Number(q.get(k) ?? d), lod = num('lod', 0) as 0 | 1;
const info: string[] = [];
const tris = (o: THREE.Object3D) => { let t = 0, c = 0; o.traverse((m) => { const g = (m as THREE.Mesh).geometry; if (g) { t += (g.index?.count ?? g.attributes.position.count) / 3; c++; } }); return `${Math.round(t)} tris ${c} draws`; };
if (q.has('k')) {
  const ccs = (q.get('cc') ?? 'TR').split(','), sx = num('sx', 24), sz = num('sz', 30), h = num('h', 22), seeds = (q.get('seed') ?? '1').split(',').map(Number), n = Math.max(ccs.length, seeds.length), gap = num('gap', sx * 1.4);
  for (let i = 0; i < n; i++) {
    const def: ShrineDef = { kind: q.get('k') as ShrineDef['kind'], x: (i - (n - 1) / 2) * -gap, y: 0, z: 0, heading: num('head', 0), sx, sz, h, towers: [], seed: seeds[i % seeds.length], id: `t${i}`, name: q.get('name') ?? undefined }, t0 = performance.now();
    const g = createShrine(def, { ...DEFAULT_STYLE, id: ccs[i % ccs.length] }, lod); info.push(`${ccs[i % ccs.length]}#${def.seed} ${tris(g)} ${Math.round(performance.now() - t0)}ms`); s.scene.add(g);
    if (q.has('box')) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(sx, h, sz)), new THREE.LineBasicMaterial({ color: 0xff0000 })); e.position.set(def.x, h / 2, 0); s.scene.add(e); }
  }
}
if (q.has('hero')) {
  const id = q.get('hero') as HeroId, t0 = performance.now(), g = createHero(id, lod); g.rotation.y = -num('head', 0); s.scene.add(g); info.push(`${id} ${tris(g)} ${Math.round(performance.now() - t0)}ms`);
}
void (async () => {
if (q.has('area')) {
  // Heroes class: ?area=lon,lat  all heroes of an area, camera relative to the first one
  const [lon, lat] = q.get('area')!.split(',').map(Number), h = new Heroes(new Frame(makeArea(lon, lat)), 'high'), p = new THREE.Vector3(); s.scene.add(h.object); const t0 = performance.now();
  for (let i = 0; i < 400; i++) { h.update(p); await new Promise((r) => setTimeout(r, 10)); } info.push(h.ids.join(), h.counts.join(' '), `${Math.round(performance.now() - t0)} ms`, `hides(0,0)=${h.hides(0, 0)}`);
}
if (q.has('field')) {
  // a village: rows of every faith, two blocks, visitor at ?at=x,z
  const kinds: ShrineDef['kind'][] = ['mosque', 'church', 'cathedral', 'orthodox', 'temple', 'pagoda', 'hindu', 'synagogue'], f = new ShrineField({ ...DEFAULT_STYLE, id: q.get('cc') ?? 'TR' }, (q.get('field') === '1' ? 'high' : q.get('field')) as Quality), n = num('n', 24), at = (q.get('at') ?? '0,0').split(',').map(Number);
  for (let b = 0; b < 2; b++) f.add(b, Array.from({ length: n / 2 }, (_, i) => ({ kind: kinds[(i + b * 4) % 8], x: ((i % 6) - 2.5) * 70, y: 0, z: (Math.floor(i / 6) + b * 2) * 90, heading: 0.15 * i, sx: 14 + (i % 3) * 5, sz: 22 + (i % 4) * 5, h: 14 + (i % 3) * 3, towers: [], seed: i * 7 + b, id: `${b}:${i}` })));
  s.scene.add(f.object); const p = new THREE.Vector3(at[0], 0, at[1]), t0 = performance.now(); do { f.update(p); await new Promise((r) => setTimeout(r, 5)); } while (!f.idle);
  info.push(JSON.stringify(f.counts), `${Math.round(performance.now() - t0)} ms`, `${f.object.children.length} meshes`);
  if (q.has('drop')) { f.update(new THREE.Vector3(5000, 0, 5000)); info.push('dropped ' + JSON.stringify(f.counts)); }
}
(window as never as { __info: string[] }).__info = info;
s.ready();
})();
