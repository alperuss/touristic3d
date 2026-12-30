/**
 * Land and water of the model with real data: ?lon=&lat=&country= builds the block around the point (blocks=3: the ones around it too).
 * cam / look are metres around the point; their y is height above the ground there. lod=0|1|2 forces a level, plain=0 leaves the houses out.
 * view(cam, look, hour) moves the camera, for several pictures from one page.
 */
import * as THREE from 'three';
import { GRID, type BlockData, type CellData } from '../src/contracts';
import { buildBlock } from '../src/geo/block';
import { Frame, makeArea } from '../src/geo/frame';
import { FolderSource } from '../src/geo/tiles';
import { C, solid } from '../src/model/kit';
import { Backdrop, Bridges, GroundLayer, Water, type BlockPart } from '../src/model/land';
import { Lattice } from '../src/model/land/lattice';
import { Pen } from '../src/model/land/pen';
import { geometryOf } from '../src/model/land/client';
import { createStage } from './stage';

const S = createStage({ cam: [8, 1.7, 14], look: [0, 0.6, 0], ground: false }), q = S.q, num = (k: string, d: number) => Number(q.get(k) ?? d), country = q.get('country') ?? 'TR', lat = num('lat', 41), lon = num('lon', 28.977), stat: Record<string, unknown> = {}, src = new FolderSource('/__tiles');
const area = makeArea(lon, lat, 0, country), frame = new Frame(area), blocks: BlockData[] = []; for (const k of num('blocks', 1) > 1 ? frame.tilesAround(14, 0, 0, num('r', 700)) : [frame.blockAt(0, 0)]) { const t = performance.now(); blocks.push(await buildBlock(src, area, k)); stat.block = Math.round(performance.now() - t); }
const cells: CellData[] = blocks.flatMap((b) => b.cells), backdrop = q.get('far') === '0' ? null : new Backdrop(area, src), layer = new GroundLayer(country, lat, 1, lon), cam = S.camera.position, tgt = S.controls.target;
const yAt = (x: number, z: number) => { const c = cells.find((c) => Math.abs(x - c.cx) <= c.w / 2 && Math.abs(z - c.cz) <= c.d / 2); return c ? new Lattice(c.height, GRID + 1, GRID + 1, c.w, c.d).y(x - c.cx, z - c.cz) : 0; };
cam.y += yAt(cam.x, cam.z); tgt.y += yAt(tgt.x, tgt.z); S.controls.update(); let tris = 0, ms = 0; const each: string[] = [];
const size = (o: THREE.Object3D) => { let n = 0; o.traverse((m) => { if (m instanceof THREE.Mesh) n += m.geometry.index!.count / 3; }); return n; };
for (const c of cells) { const d = Math.hypot(Math.max(0, Math.abs(c.cx) - c.w / 2), Math.max(0, Math.abs(c.cz) - c.d / 2)), lod = q.has('lod') ? num('lod', 0) : layer.lods.findIndex((l) => d <= l.radius), t = performance.now(), o = await layer.build(c, lod); const dt = performance.now() - t; ms += dt; if (o) { S.scene.add(o); const n = size(o); tris += n; each.push(`${lod}:${n}/${Math.round(dt)}ms`); } }
stat.cells = each.join(' '); const parts: BlockPart[] = [new Water(lat), new Bridges(country, lat, lon)]; for (const p of parts) { const t = performance.now(); S.scene.add(p.object); for (const b of blocks) await p.addBlock(b); stat[p.object.name] = `${size(p.object)} triangles ${Math.round(performance.now() - t)} ms`; p.object.traverse((m) => { if (m instanceof THREE.Mesh) stat[`  ${m.name}`] = ((stat[`  ${m.name}`] as number) ?? 0) + m.geometry.index!.count / 3; }); }
if (backdrop) { S.scene.add(backdrop.object); for (let i = 0; i < 3; i++) backdrop.update({ dt: 1, camera: S.camera, focus: new THREE.Vector3(), underground: false, quality: 'high' }); const t = performance.now(); await backdrop.load(0, 0); stat.far = `${size(backdrop.object)} triangles ${Math.round(performance.now() - t)} ms`; await new Promise((r) => setTimeout(r, 1500)); await backdrop.load(0, 0); stat.far2 = `${size(backdrop.object)} triangles`; S.onTick((dt) => backdrop.update({ dt, camera: S.camera, focus: new THREE.Vector3(), underground: false, quality: 'high' })); }
stat.ground = `${tris} triangles ${Math.round(ms)} ms`;
if (q.get('plain') !== '0') for (const c of cells) {
  const B = c.buildings, G = new Pen(); for (let i = 0; i < B.n; i++) {
    if (B.flags[i] & 1) continue; const y0 = B.groundMin[i] + B.minHeight[i], y1 = B.groundMin[i] + B.height[i], r0 = B.ring[i]; G.ink([C.clay, C.white, C.stone, C.clay2, 0xead9bf][(B.seed[i] ?? i) % 5]);
    for (let r = r0; r < B.ring[i + 1]; r++) for (let k = B.ringV[r], e = B.ringV[r + 1]; k < e; k++) { const j = k + 1 < e ? k + 1 : B.ringV[r], x0 = B.v[k * 2], z0 = B.v[k * 2 + 1], x1 = B.v[j * 2], z1 = B.v[j * 2 + 1]; if (Math.hypot(x1 - x0, z1 - z0) > 0.02) G.face([[x1, y0 - 1, z1], [x0, y0 - 1, z0], [x0, y1, z0], [x1, y1, z1]], 4, 0.92); }
    const a = B.ringV[r0], n = B.ringV[r0 + 1] - a, ring: THREE.Vector2[] = []; for (let k = 0; k < n; k++) ring.push(new THREE.Vector2(B.v[(a + k) * 2], B.v[(a + k) * 2 + 1])); G.ink(C.clay); for (const t of THREE.ShapeUtils.triangulateShape(ring, [])) { const v = t.map((k) => G.vert(ring[k].x, y1, ring[k].y, 0, 1, 0)), up = (ring[t[1]].x - ring[t[0]].x) * (ring[t[2]].y - ring[t[0]].y) - (ring[t[1]].y - ring[t[0]].y) * (ring[t[2]].x - ring[t[0]].x) < 0; if (up) G.tri(v[0], v[1], v[2]); else G.tri(v[0], v[2], v[1]); }
  }
  if (!G.nx) continue; const m = new THREE.Mesh(geometryOf(G.done()), solid()); m.castShadow = m.receiveShadow = true; m.position.set(c.cx, 0, c.cz); S.scene.add(m);
}
S.onTick(() => parts[1].update?.({ camera: S.camera } as never));
Object.assign(window, { stat, stage: S, view: (a: string, b: string, hour?: number) => { const v = (t: string) => t.split(',').map(Number), c = v(a), l = v(b); cam.set(c[0], c[1] + yAt(c[0], c[2]), c[2]); tgt.set(l[0], l[1] + yAt(l[0], l[2]), l[2]); S.controls.update(); if (hour !== undefined) S.env.setHour(hour); S.ready(); stat.calls = S.renderer.info.render.calls; stat.drawn = S.renderer.info.render.triangles; stat.programs = S.renderer.info.programs?.length; } });
S.ready();
