/**
 * Transit stops. Without lon/lat: one of each kind on a flat stage (?country=TR &only=bus,tram &cut=1 cuts the stairs out of the ground).
 * ?lon=&lat=&country=: the real street with ground, buildings, trees, furniture and the refined stops of the transit dataset.
 * &at=N looks at the N-th nearest stop of &mode=bus|tram|...: cam/look are then right, up, forward of the waiting passenger.
 */
import * as THREE from 'three';
import { createStage } from './stage';
import { styleFor } from '../src/core/style';
import { driveLeft } from '../src/core/region';
import { Stops, cutGround, type StopsContext } from '../src/world/props/stops';
import type { FrameInfo, TileLayer } from '../src/world/layer';
import { BLOCK_Z, CELL_Z, CELLS, GRID, type Mode, type Quality, type TransitLine, type TransitStop } from '../src/contracts';

const q0 = new URLSearchParams(location.search), live = q0.has('lon'), S = createStage({ cam: [6, 3, 12], look: [0, 1.2, 0], ground: !live }), q = S.q, country = q.get('country') ?? 'TR', lat = Number(q.get('lat') ?? 41), lon = Number(q.get('lon') ?? 28.977), style = styleFor(country, lat);
const stat: Record<string, unknown> = {}; (window as never as { stat: unknown }).stat = stat; (window as never as { stage: unknown }).stage = S; const layers: TileLayer[] = []; let ctx: StopsContext = {}, stops: TransitStop[] = [], lines: TransitLine[] = [], near = new THREE.Vector3();

if (!live) {
  const L = (id: string, ref: string, mode: Mode, color: string, n: number, sign: string): TransitLine => ({ id, ref, name: ref, mode, color, textColor: '#ffffff', headway: 600, headwayKnown: true, patterns: [{ id: `${id}p`, headsign: sign, stops: [n, 0], shape: null, dist: [0, 500], under: [], run: [0, 60], circular: false }] });
  const names: Record<string, [string, string?]> = { TR: ['Çemberlitaş'], JP: ['浅草雷門', 'Asakusa-Kaminarimon'], EG: ['ميدان التحرير', 'Tahrir Square'], GB: ['Westminster Bridge'], FR: ['Pont de l’Alma – Rive Gauche'], TH: ['ท่าช้าง', 'Tha Chang'] }, [name, en] = names[country] ?? ['Marktplatz'];
  const A: [Mode, number, boolean, boolean, number][] = [['bus', -24, true, true, 3], ['bus', -13, false, true, 9], ['taxi', -5, false, false, 0], ['metro', 6, false, false, 4], ['tram', 34, true, true, 2], ['ferry', 66, true, true, 3], ['rail', 130, true, true, 1]], only = q.get('only')?.split(',');
  let n = 0; for (const [mode, x, shelter, bench, k] of A) { if (only && !only.includes(mode)) continue; const under = mode === 'metro', y = mode === 'rail' ? 1.1 : 0, s: TransitStop = { id: `s${n}`, name, names: en ? { en } : undefined, mode, x: only ? n * 14 : x, y: under ? -14 : y, z: 0, heading: Math.PI, shelter, bench, underground: under, access: under ? [{ x: only ? n * 14 : x, y: 0, z: 0, node: -1 }] : [], lines: [] }; if (under) s.z = 60; for (let i = 0; i < k; i++) { const id = `${mode}${n}-${i}`; lines.push(L(id, mode === 'metro' ? `M${i + 1}` : String([28, 5, 'T1', 36, '99A', 44, 145, 'N7', 61][i]), mode, ['#c8303a', '#1f4e9e', '#2f8a4c', '#d9822b', '#7a3f9e'][i % 5], n, ['Kabataş', 'Bağcılar', 'Sultanahmet'][i % 3])); s.lines.push(id); } stops.push(s); n++; }
  ctx = { ground: () => 0 }; if (q.has('cut')) S.scene.traverse((o) => { if (o instanceof THREE.Mesh && o.geometry.type === 'PlaneGeometry') cutGround(o.material as THREE.Material); });
} else {
  const [{ makeArea, Frame, keyTile }, { FolderSource }, { buildBlock }, { Nets }, { TransitWorld }, { ShapeBuilder }, { Terrain }, { Obstacles }, { GroundLayer }, { Water }, { BuildingsLayer }, { TreesLayer }, { PropsLayer }] = await Promise.all([import('../src/geo/frame'), import('../src/geo/tiles'), import('../src/geo/block'), import('../src/geo/nets'), import('../src/geo/transit'), import('../src/geo/shapes'), import('../src/geo/dem'), import('../src/world/obstacles'), import('../src/world/ground/GroundLayer'), import('../src/world/ground/Water'), import('../src/world/buildings/index'), import('../src/world/props/trees'), import('../src/world/props/props')]);
  const area = makeArea(lon, lat, 0, country), frame = new Frame(area), block = await buildBlock(new FolderSource('/__tiles'), area, frame.blockAt(0, 0)), nets = new Nets(frame), terrain = new Terrain(frame), obs = new Obstacles(), n = CELLS * GRID + 1, H = new Float32Array(n * n), [bx, by] = keyTile(BLOCK_Z, block.key); nets.add(block.nets);
  for (const c of block.cells) { obs.add(c); const [cx, cy] = keyTile(CELL_Z, c.key), g = GRID + 1; for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) H[((cy - by * CELLS) * GRID + j) * n + (cx - bx * CELLS) * GRID + i] = c.height[j * g + i]; } terrain.add(block.key, frame.rect(BLOCK_Z, bx, by), H);
  ({ stops, lines } = await new TransitWorld('/world/transit').load(area, frame, { x0: -1500, x1: 1500, z0: -1500, z1: 1500 })); const sh = new ShapeBuilder(nets, terrain, area), kb = frame.blockAt(0, 0);
  stops.forEach((s, i) => { if (frame.blockAt(s.x, s.z) !== kb) return; const l = lines.find((x) => x.id === s.lines[0]), p = l?.patterns.find((x) => x.stops.includes(i)); if (p) sh.refineStop(s, p); });
  ctx = { nets, ground: (x, z) => terrain.at(x, z, 0), blocked: (x, z) => !!obs.at(x, z) };
  const g = new GroundLayer(country, lat), w = new Water(lat); cutGround(g.material); S.scene.add(w.object); await w.addBlock(block); layers.push(g, new BuildingsLayer({ country, lat, lon, style }), new TreesLayer(), new PropsLayer(style, country));
  const mode = q.get('mode'), at = stops.filter((s) => frame.blockAt(s.x, s.z) === kb && Number.isFinite(s.heading) && (!mode || s.mode === mode)).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[Number(q.get('at') ?? 0)]; stat.stops = stops.length;
  if (at) { const a = at.underground ? at.access[0] ?? at : at, h = at.underground ? (await import('../src/world/props/stops')).entranceHeading(at.access[0], at, ctx).heading : at.heading, put = (v: THREE.Vector3) => v.set(a.x + v.x * Math.cos(h) + v.z * Math.sin(h), a.y + v.y, a.z + v.x * Math.sin(h) - v.z * Math.cos(h)); put(S.camera.position); put(S.controls.target); S.controls.update(); stat.stop = { name: at.name, mode: at.mode, lines: at.lines.length, y: at.y, ground: terrain.at(at.x, at.z, 0), access: at.access.length }; near.set(a.x, a.y, a.z); }
  const cam = S.camera.position; await Promise.all(block.cells.flatMap((c) => { const d = Math.hypot(Math.max(0, Math.abs(cam.x - c.cx) - c.w / 2), Math.max(0, Math.abs(cam.z - c.cz) - c.d / 2)); if (d > Number(q.get('r') ?? 160)) return []; return layers.map(async (l) => { const o = await l.build(c, 0); if (o) S.scene.add(o); }); }));
}
const part = new Stops(style, country, ctx); S.scene.add(part.object); part.setStops(stops, lines, near); stat.left = driveLeft(country);
const info = (dt: number, time: number): FrameInfo => ({ dt, time, camera: S.camera, focus: S.controls.target, hour: S.env.hour, night: S.env.night, mode: 'free', underground: false, quality: (q.get('q') ?? 'high') as Quality });
S.onTick((dt, t) => { const f = info(dt, t); for (const l of layers) l.update?.(f); part.update(f); });
// models arrive from the worker: give them a moment before the picture is taken
const t0 = performance.now(); part.update(info(0, 0)); stat.firstPlanMs = Math.round(performance.now() - t0); const t1 = performance.now(); part.update(info(0, 3)); stat.nextPlanMs = Math.round(performance.now() - t1);
for (let i = 3; i < 15; i++) { part.update(info(0, i * 2)); await new Promise((r) => setTimeout(r, 120)); }
stat.draw = part.stats; if (q.has('person')) { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 1.25, 4, 12), new THREE.MeshStandardMaterial({ color: 0xd8452e })); m.position.copy(near).setY(near.y + 0.86); m.castShadow = true; S.scene.add(m); }
S.ready();
