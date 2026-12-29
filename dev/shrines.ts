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
import type { ShrineDef } from '../src/contracts';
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
(window as never as { __info: string[] }).__info = info; void ShrineField;
s.ready();
