/** All furniture side by side. ?kinds=0,1 (Prop values) &country=FR &gap=3 &atlas=1 &lod=0|1 &poles=1 (a street of power poles) */
import * as THREE from 'three';
import { createStage } from './stage';
import { PropsLayer } from '../src/world/props/props';
import { propAtlas } from '../src/world/props/propatlas';
import { Prop, type CellData, type Quality } from '../src/contracts';

const s = createStage({ cam: [0, 1.7, 9], look: [0, 1.2, 0] }), q = s.q, kinds = (q.get('kinds') ?? '0,1').split(',').map(Number), gap = Number(q.get('gap') ?? 3), P: number[] = [];
const N: Record<number, number> = { 0: 2, 1: 3, 2: 3, 3: 3, 4: 4, 5: 2, 9: 3, 10: 2, 12: 4, 13: 2, 14: 2, 16: 3, 17: 3, 18: 2, 19: 3, 20: 2, 21: 2, 22: 7, 23: 2, 25: 3, 26: 3 }, items = kinds.flatMap((k) => Array.from({ length: N[k] ?? 1 }, (_, v) => [k, (v + 0.5) / (N[k] ?? 1)]));
if (q.has('poles')) for (let i = 0; i < 6; i++) P.push(-60 + i * 30, 0, -6, 0, Prop.PowerPole, (i % 3) / 3 + 0.1); else items.forEach(([k, v], i) => P.push((i - (items.length - 1) / 2) * gap, 0, 0, Math.PI, k, v)); // heading PI = facing the camera (+Z)
const layer = new PropsLayer(undefined, q.get('country') ?? 'FR'), cell = { key: 1, cx: 0, cz: 0, w: 300, d: 300, height: new Float32Array(0), trees: new Float32Array(0), props: new Float32Array(P) } as unknown as CellData;
const o = await layer.build(cell, Number(q.get('lod') ?? 0)); if (o) s.scene.add(o);
if (q.has('atlas')) { const m = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ map: propAtlas(), toneMapped: false })); m.position.set(0, 4, 5); s.scene.add(m); }
s.onTick((dt, time) => layer.update({ dt, time, camera: s.camera, focus: s.controls.target, hour: s.env.hour, night: s.env.night, mode: 'free', underground: false, quality: (q.get('q') ?? 'high') as Quality }));
s.ready();
