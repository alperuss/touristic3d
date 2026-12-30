/** Trees of the model look: every kind in a row (?far=1 the simple level) or ?field=N mixed trees on a lawn. */
import * as THREE from 'three';
import type { CellData, Quality } from '../src/contracts';
import { rng } from '../src/core/math';
import { KIND, TALL } from '../src/model/street/treekit';
import { TreesLayer } from '../src/model/street/trees';
import { createStage } from './stage';

const s = createStage({ cam: [0, 9, 42], look: [0, 4, 0] }), q = s.q, t: number[] = [], r = rng(4), N = Number(q.get('field') ?? 0);
if (N) for (let i = 0; i < N; i++) { const k = [0, 0, 1, 4, 8, 9, 7][Math.floor(r() * 7)]; t.push((r() - 0.5) * 500, 0, (r() - 0.5) * 500, TALL[KIND[k as 0].shape] * (0.7 + r() * 0.5), k, r() * 6.28); }
else [0, 4, 1, 9, 2, 10, 3, 8, 5, 6, 11, 7].forEach((k, i) => t.push((i % 6 - 2.5) * 9.5, 0, i < 6 ? 0 : 12, TALL[KIND[k as 0].shape] * (k === 6 ? 0.6 : k === 11 ? 0.6 : 1), k, i));
const layer = new TreesLayer(), cell = { key: 1, cx: 0, cz: 0, w: 500, d: 500, trees: new Float32Array(t) } as unknown as CellData, g = new THREE.Group(); const o = await layer.build(cell); if (o) g.add(o); s.scene.add(g);
if (q.has('far')) s.camera.position.multiplyScalar(1); s.onTick((dt, time) => layer.update({ dt, time, camera: s.camera, focus: s.controls.target, hour: s.env.hour, night: s.env.night, mode: 'free', underground: false, quality: (q.get('q') ?? 'high') as Quality }));
s.ready(); (window as never as { stat: unknown }).stat = { ...layer.stats, calls: s.renderer.info.render.calls, all: s.renderer.info.render.triangles };
