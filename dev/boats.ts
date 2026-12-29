/** ?view=line (one of each, side by side) | traffic ; kind=fishing (one boat at the origin) ; country=TH ; water=sea|wide|river|canal */
import * as THREE from 'three';
import { createStage } from './stage';
import { BOATS, Boats, type BoatKind, type Water } from '../src/world/life/boats';
import { Polyline3 } from '../src/core/math';

const s = createStage({ cam: [30, 12, 34], look: [0, 2, 0], ground: false }), q = s.q;
const water = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x1d5a6b, roughness: 0.18 })); water.receiveShadow = true; s.scene.add(water);
const kind = q.get('kind') as BoatKind | null, circle = (r: number, x = 0, z = 0, n = 64) => { const p: number[] = []; for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; p.push(x + Math.sin(a) * r, 0, z - Math.cos(a) * r * 0.6); } return new Polyline3(p); };
let boats: Boats;
if (kind) boats = q.has('run') ? new Boats({ loops: [{ path: new Polyline3([0, 0, 500, 0, 0, -500]), water: 'sea', count: 1, mix: { [kind]: 1 } }], seed: 4 }) : new Boats({ loops: [], moored: [{ x: 0, z: 0, heading: 0, kind }], seed: Number(q.get('seed') ?? 4) });
else if (q.get('view') === 'line') { let x = -46; boats = new Boats({ loops: [], seed: 3, moored: (Object.keys(BOATS) as BoatKind[]).filter((k) => k !== 'cargo').map((k) => { const w = BOATS[k].B; x += w / 2 + 3; const m = { x, z: 0, heading: 0.5, kind: k }; x += w / 2 + 3; return m; }) }); }
else { const w = (q.get('water') ?? 'wide') as Water; boats = new Boats({ loops: [{ path: circle(160), water: w }, { path: circle(320, 60, -60), water: w, count: 12 }], country: q.get('country') ?? 'TR', seed: Number(q.get('seed') ?? 2) }); }
if (kind && q.has('run')) { boats.boats[0].s0 = 500; boats.boats[0].lane = 0; boats.boats[0].ph = 0; }
s.scene.add(boats.object);
s.onTick((dt, t) => boats.update({ dt, time: q.has('run') ? 0.01 : t, camera: s.camera }));
s.onTick(() => { (window as never as { __info: object }).__info = { calls: s.renderer.info.render.calls, tris: s.renderer.info.render.triangles }; });
s.ready();
