/**
 * Ground test page. ?lon=&lat=&country= builds the block around the point; ?synth=1 shows a made-up cell with all materials.
 * cam / look are metres around the point; their y is height above the ground there. lod=0|1|2 forces a level. sync=1 avoids the worker.
 */
import * as THREE from 'three';
import { createStage } from './stage';
import { synthCell } from './ground-synth';
import type { AreaDef, BlockData, CellData } from '../src/contracts';
import type { TileSource } from '../src/geo/tiles';
import { Water, type BlockPart } from '../src/world/ground/Water';
import { GroundLayer } from '../src/world/ground/GroundLayer';
import { Bridges } from '../src/world/ground/Bridges';
import { Backdrop } from '../src/world/ground/Backdrop';

const S = createStage({ cam: [8, 1.7, 14], look: [0, 0.6, 0], ground: false }), q = S.q, num = (k: string, d: number) => Number(q.get(k) ?? d), country = q.get('country') ?? 'TR', lat = num('lat', 41), lon = num('lon', 28.977);
const stat: Record<string, unknown> = {}; (window as never as { stat: unknown }).stat = stat;

let cells: CellData[], block: BlockData | null = null, backdrop: Backdrop | null = null;
if (q.get('synth')) cells = [synthCell(num('hill', 1))];
else {
  const { makeArea, Frame } = await import('../src/geo/frame'), { FolderSource } = await import('../src/geo/tiles'), { buildBlock } = await (Object.values(import.meta.glob('../src/geo/block.ts'))[0]() as Promise<{ buildBlock: (s: TileSource, a: AreaDef, k: number) => Promise<BlockData> }>);
  const area = makeArea(lon, lat, 0, country), t = performance.now(); block = await buildBlock(new FolderSource('/__tiles'), area, new Frame(area).blockAt(0, 0)); stat.block = Math.round(performance.now() - t); cells = block.cells;
  if (q.get('far') !== '0') { backdrop = new Backdrop(area, new FolderSource('/__tiles')); S.scene.add(backdrop.object); S.onTick((dt) => backdrop!.update({ dt, camera: S.camera, focus: S.controls.target, underground: false, quality: 'high' })); }
}
const layer = new GroundLayer(country, lat), cam = S.camera.position, tgt = S.controls.target;
const cellAt = (x: number, z: number) => cells.find((c) => Math.abs(x - c.cx) <= c.w / 2 && Math.abs(z - c.cz) <= c.d / 2);
const { Lattice } = await import('../src/world/ground/mesh'), yAt = (x: number, z: number) => { const c = cellAt(x, z); return c ? new Lattice(c.height, 25, 25, c.w, c.d).y(x - c.cx, z - c.cz) : 0; };
const g0 = yAt(cam.x, cam.z); cam.y += g0; tgt.y += yAt(tgt.x, tgt.z); S.controls.update(); stat.groundY = g0;
let tris = 0, ms = 0;
for (const c of cells) {
  const d = Math.hypot(Math.max(0, Math.abs(cam.x - c.cx) - c.w / 2), cam.y - g0, Math.max(0, Math.abs(cam.z - c.cz) - c.d / 2)), lod = q.has('lod') ? num('lod', 0) : layer.lods.findIndex((l) => d <= l.radius), t = performance.now();
  const o = await layer.build(c, lod); ms += performance.now() - t; if (o) { S.scene.add(o); o.traverse((m) => { if (m instanceof THREE.Mesh) tris += m.geometry.index!.count / 3; }); }
}
const parts: BlockPart[] = [new Water(lat), new Bridges(country, lat)], data: BlockData = block ?? { key: 1, cells, nets: null as never, bridges: [], rails: [], shrines: [] };
for (const p of parts) { const t = performance.now(); S.scene.add(p.object); await p.addBlock(data); stat[p.object.name] = Math.round(performance.now() - t); }
if (backdrop) { const t = performance.now(); await backdrop.load(0, 0, num('reach', 26000)); stat.far = Math.round(performance.now() - t); }
stat.groundMs = Math.round(ms); stat.groundTris = tris;

const WALLS = [0xead9bf, 0xe6c79c, 0xd9a679, 0xcf8a6b, 0xb9c4bd, 0xe9e4da, 0xc4b499];
/** grey boxes for everything the other layers will draw */
function plainBuildings() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  for (const c of cells) {
    const B = c.buildings, pos: number[] = [], col: number[] = []; const C = new THREE.Color();
    for (let i = 0; i < B.n; i++) {
      if (B.flags[i] & 1) continue; const y0 = B.groundMin[i] + B.minHeight[i], y1 = B.groundMin[i] + B.height[i], r0 = B.ring[i]; if (B.color[i * 3] + B.color[i * 3 + 1] + B.color[i * 3 + 2] < 30) C.setHex(WALLS[(B.seed[i] ?? i) % WALLS.length]); else C.setRGB(B.color[i * 3] / 255, B.color[i * 3 + 1] / 255, B.color[i * 3 + 2] / 255, THREE.SRGBColorSpace);
      for (let r = r0; r < B.ring[i + 1]; r++) for (let k = B.ringV[r], e = B.ringV[r + 1]; k < e; k++) { const j = k + 1 < e ? k + 1 : B.ringV[r], x0 = B.v[k * 2], z0 = B.v[k * 2 + 1], x1 = B.v[j * 2], z1 = B.v[j * 2 + 1]; pos.push(x0, y0 - 1, z0, x0, y1, z0, x1, y1, z1, x0, y0 - 1, z0, x1, y1, z1, x1, y0 - 1, z1); for (let n = 0; n < 6; n++) col.push(C.r, C.g, C.b); }
      const a = B.ringV[r0], n = B.ringV[r0 + 1] - a, rings: THREE.Vector2[] = []; for (let k = 0; k < n; k++) rings.push(new THREE.Vector2(B.v[(a + k) * 2], B.v[(a + k) * 2 + 1])); for (const t of THREE.ShapeUtils.triangulateShape(rings, [])) for (const k of t) { pos.push(rings[k].x, y1, rings[k].y); col.push(C.r * 0.8, C.g * 0.7, C.b * 0.65); }
    }
    if (!pos.length) continue; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; m.position.set(c.cx, 0, c.cz); S.scene.add(m);
  }
}
if (q.get('plain') !== '0') plainBuildings();
(window as never as { stage: unknown }).stage = Object.assign(S, { THREE, cells });
/** several pictures from one page load: view('x,y,z', 'x,y,z', hour); heights are above the ground there */
(window as never as { view: unknown }).view = (a: string, b: string, hour?: number) => { const v = (t: string) => t.split(',').map(Number), c = v(a), l = v(b); cam.set(c[0], c[1] + yAt(c[0], c[2]), c[2]); tgt.set(l[0], l[1] + yAt(l[0], l[2]), l[2]); S.controls.update(); if (hour !== undefined) S.env.setHour(hour); S.ready(); };
S.ready();
