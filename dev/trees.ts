/** Species gallery. ?kinds=0,1,2 (Tree values) &row=4 variants per row &gap=11 &lod=0|1|2 &atlas=1 shows the leaf atlas &q=quality */
import * as THREE from 'three';
import { createStage } from './stage';
import { TreesLayer } from '../src/world/props/trees';
import { treeInstances, treeSize } from '../src/world/props/treegen';
import { leafAtlas } from '../src/world/props/textures';
import { rng } from '../src/core/math';
import type { CellData, Quality } from '../src/contracts';

const s = createStage({ cam: [0, 1.7, 22], look: [0, 4, 0] }), q = s.q, kinds = (q.get('kinds') ?? '0,1,2,3,4,5,6,7,8,9,10,11').split(',').map(Number), gap = Number(q.get('gap') ?? 11), t: number[] = [], n = Number(q.get('row') ?? 4), v0 = Number(q.get('v') ?? -1);
kinds.forEach((k, r) => { for (let i = 0; i < n; i++) {
  const v = v0 >= 0 ? v0 : i % 4, one = [(i - (n - 1) / 2) * gap, 0, -r * gap, treeSize(k, v).h, k, i * 1.3 + r]; // the layer picks variants by position: nudge until it is the wanted one
  for (let d = 0; d < 200; d++) { if (treeInstances(new Float32Array(one), 0, 0).key[0] % 4 === v) break; one[0] += 0.11; } t.push(...one);
} });
if (q.has('field')) { const r = rng(4), N = Number(q.get('field')); t.length = 0; for (let i = 0; i < N; i++) { const k = kinds[Math.floor(r() * kinds.length)]; t.push((r() - 0.5) * 380, 0, (r() - 0.5) * 380, treeSize(k, i % 4).h * (0.75 + r() * 0.4), k, r() * 6.28); } }
const layer = new TreesLayer(), cell = { key: 1, cx: 0, cz: 0, w: 400, d: 400, trees: new Float32Array(t), props: new Float32Array(0) } as unknown as CellData;
const o = await layer.build(cell, Number(q.get('lod') ?? 0)); if (o) s.scene.add(o);
if (q.has('atlas')) { const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ map: leafAtlas(), alphaTest: 0.42, side: 2, toneMapped: false, color: 0x7fb04f })); m.position.set(0, 4, 5); s.scene.add(m); }
s.onTick((dt, time) => layer.update({ dt, time, camera: s.camera, focus: s.controls.target, hour: s.env.hour, night: s.env.night, mode: 'free', underground: false, quality: (q.get('q') ?? 'high') as Quality }));
s.ready(); console.log(JSON.stringify(layer.stats));
