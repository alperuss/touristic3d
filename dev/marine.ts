/**
 * Boats, birds and balloons on the real water of one block (or n=4 blocks).
 * ?lon=..&lat=..&country=..  at=KIND puts the camera next to the nearest boat of that kind (dist, high, side), at=gulls|pigeons|focus;  sim=SECONDS  sail=1 follows a ferry line with gulls
 */
import * as THREE from 'three';
import type { BlockData } from '../src/contracts';
import { Frame, makeArea } from '../src/geo/frame';
import { FolderSource } from '../src/geo/tiles';
import { GroundLayer } from '../src/world/ground/GroundLayer';
import { Bridges, Water } from '../src/world/ground/index';
import type { FrameInfo } from '../src/world/layer';
import { MarineLife } from '../src/world/life/marine';
import { createStage } from './stage';

const S = createStage({ cam: [0, 120, 260], look: [0, 0, 0], ground: false }), q = S.q, num = (k: string, d: number) => Number(q.get(k) ?? d), country = q.get('country') ?? 'TR', lat = num('lat', 41.0195), lon = num('lon', 28.977), stat: Record<string, unknown> = {};
const { buildBlock } = await import('../src/geo/block'), area = makeArea(lon, lat, 0, country), frame = new Frame(area), src = new FolderSource('/__tiles'), keys = frame.tilesAround(14, 0, 0, num('r', 1)), quality = (q.get('q') ?? 'high') as FrameInfo['quality'];
const life = new MarineLife({ frame, quality, seed: 7, country }), water = new Water(lat), bridges = new Bridges(country, lat), layer = new GroundLayer(country, lat), blocks: BlockData[] = []; S.scene.add(life.object, water.object, bridges.object);
for (const k of keys) { const b = await buildBlock(src, area, k); blocks.push(b); life.add(b); await water.addBlock(b); if (q.get('bridges') !== '0') await bridges.addBlock(b); for (const c of b.cells) { const o = await layer.build(c, 2); if (o) S.scene.add(o); } }
for (let i = 0; i < 400 && life.counts.plans < blocks.filter((b) => b.cells.some((c) => c.water.index.length)).length; i++) await new Promise((r) => setTimeout(r, 25));
const cam = S.camera, focus = new THREE.Vector3(num('fx', 0), 0, num('fz', 0)), info = (dt: number): FrameInfo => ({ dt, time: 0, camera: cam, focus, hour: S.env.hour, night: S.env.night, mode: 'tps', underground: false, quality });
for (let t = 0, n = num('sim', 20); t < n; t += 0.1) life.update(info(0.1));
type Any = { x: number; z: number; y: number; h: number; kind: string; loop: unknown };
/** view(what, dist, high, side in degrees, hour): several pictures from one page load */
const view = (at: string, dist = 22, high = 8, side = 40, hour?: number) => {
  let x = focus.x, y = 0, z = focus.z, h = 0; const [kind, nth] = at.split(':'), l = (life.boats.boats as unknown as Any[]).filter((b) => (kind === 'moored' ? !b.loop : b.kind === kind && b.loop)).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)); const b = l[Math.min(l.length - 1, Number(nth ?? 0))]; if (b) ({ x, y, z, h } = b); const L = life as unknown as Record<string, { centre: THREE.Vector3 } | null>; if (L[kind]?.centre) { const c = L[kind]!.centre; x = c.x; y = c.y; z = c.z; }
  const a = h + side * Math.PI / 180; cam.position.set(x + Math.sin(a) * dist, y + high, z - Math.cos(a) * dist); S.controls.target.set(x, y + Math.min(high * 0.4, 2), z); S.controls.update(); if (hour !== undefined) S.env.setHour(hour); life.update(info(0.001)); S.ready(); return l.length;
};
Object.assign(window, { view, life, stat, stage: S }); view(q.get('at') ?? 'focus', num('dist', 22), num('high', 8), num('side', 40)); S.onTick((dt) => { if (!q.has('t')) life.update(info(dt)); });
S.onTick(() => { (window as never as { __info: object }).__info = { ...life.counts, calls: S.renderer.info.render.calls, tris: S.renderer.info.render.triangles }; });
S.ready();
