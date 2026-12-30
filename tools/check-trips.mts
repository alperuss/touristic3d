/**
 * Plays real trips in real cities without a browser and checks what a viewer would notice: jumps, vehicles off the ground or bending too hard,
 * walking through the air, doors open while moving. Tiles come from the disk cache.
 *   npx tsx tools/check-trips.mts [name filter]      one line per route, then the problems
 */
import { readFile } from 'node:fs/promises';
import { BLOCK_Z, MODE_VEHICLE, VEHICLES, Walk, type JourneyFrame, type RouteOption } from '../src/contracts';
import { Polyline3, angleDelta } from '../src/core/math';
import { driveLeft } from '../src/core/region';
import { Planner } from '../src/app/planner';
import { buildNets } from '../src/geo/block';
import { loadContext } from '../src/geo/context';
import { Terrain } from '../src/geo/dem';
import { Frame, keyTile, makeArea } from '../src/geo/frame';
import { Nets } from '../src/geo/nets';
import { ShapeBuilder } from '../src/geo/shapes';
import type { TileSource } from '../src/geo/tiles';
import { TransitWorld } from '../src/geo/transit';
import { Timeline } from '../src/journey/timeline';
import { DiskSource } from './disk-source';

type P = [lat: number, lon: number, name: string];
/** [id, country, from, to, what a local would suggest] */
const TRIPS: [string, string, P, P, RegExp][] = [
  ['istanbul-tram', 'TR', [41.0054, 28.9768, 'Blue Mosque'], [41.0256, 28.9741, 'Galata Tower'], /tram T1/],
  ['istanbul-ferry', 'TR', [41.0172, 28.971, 'Eminonu'], [40.9903, 29.0225, 'Kadikoy'], /ferry|rail|metro/],
  ['paris', 'FR', [48.8606, 2.3376, 'Louvre'], [48.8584, 2.2945, 'Eiffel Tower'], /metro|bus|rail/],
  ['london', 'GB', [51.5194, -0.127, 'British Museum'], [51.5055, -0.0754, 'Tower Bridge'], /metro|bus/],
  ['newyork', 'US', [40.758, -73.9855, 'Times Square'], [40.7061, -73.9969, 'Brooklyn Bridge'], /metro|bus/],
  ['tokyo', 'JP', [35.7148, 139.7967, 'Senso-ji'], [35.6586, 139.7454, 'Tokyo Tower'], /metro|rail/],
  ['rome', 'IT', [41.9022, 12.4539, 'Vatican'], [41.8902, 12.4922, 'Colosseum'], /metro|bus|tram/],
  ['cairo', 'EG', [30.0478, 31.2336, 'Egyptian Museum'], [30.0459, 31.2243, 'Cairo Tower'], /walk|metro|bus|taxi/],
  ['bangkok', 'TH', [13.75, 100.4915, 'Grand Palace'], [13.7437, 100.4888, 'Wat Arun'], /ferry|walk|metro|bus/],
  ['sydney', 'AU', [-33.8568, 151.2153, 'Opera House'], [-33.8908, 151.2743, 'Bondi Beach'], /bus|rail/],
  ['rio', 'BR', [-22.9868, -43.189, 'Copacabana'], [-22.9493, -43.1546, 'Sugarloaf'], /bus|metro/],
  ['amsterdam', 'NL', [52.3791, 4.9003, 'Centraal'], [52.36, 4.8852, 'Rijksmuseum'], /tram|metro|bus/],
  ['lisbon', 'PT', [38.7139, -9.1335, 'Castle'], [38.6916, -9.216, 'Belem'], /tram|bus|rail/],
  ['hongkong', 'HK', [22.2937, 114.1688, 'Star Ferry Pier'], [22.2871, 114.1575, 'Central'], /ferry|metro/],
  ['singapore', 'SG', [1.2868, 103.8545, 'Merlion'], [1.2816, 103.8636, 'Gardens by the Bay'], /metro|bus|walk/],
  // stations: viaducts, island platforms, changes between levels, cable railways
  ['rail-bangkok', 'TH', [13.7443, 100.5405, 'Erawan Shrine'], [13.7649, 100.5383, 'Victory Monument'], /metro BTS/],
  ['rail-yamanote', 'JP', [35.7142, 139.7741, 'Ueno'], [35.6595, 139.7005, 'Shibuya'], /rail|metro/],
  ['rail-akihabara', 'JP', [35.7148, 139.7967, 'Senso-ji'], [35.6812, 139.7671, 'Tokyo Station'], /rail|metro/],
  ['rail-paris6', 'FR', [48.8584, 2.2945, 'Eiffel Tower'], [48.8339, 2.3324, 'Catacombs'], /metro/],
  ['rail-london', 'GB', [51.5194, -0.127, 'British Museum'], [51.4826, -0.0077, 'Greenwich'], /metro|rail/],
  ['rail-berlin', 'DE', [52.5163, 13.3777, 'Brandenburg Gate'], [52.5054, 13.4394, 'East Side Gallery'], /rail|metro/],
  ['rail-taksim', 'TR', [41.0385, 28.9992, 'Dolmabahce'], [41.0369, 28.985, 'Taksim'], /funicular/],
  ['rail-montmartre', 'FR', [48.8839, 2.3437, 'Anvers'], [48.8867, 2.3431, 'Sacre-Coeur'], /funicular|walk/],
  ['rail-marmaray', 'TR', [41.0128, 28.9759, 'Topkapi'], [41.0235, 29.0147, 'Uskudar'], /rail/],
  ['marrakesh', 'MA', [31.6258, -7.9891, 'Jemaa el-Fnaa'], [31.6417, -8.003, 'Majorelle'], /bus|walk|taxi/],
];
const src = new DiskSource() as unknown as TileSource, only = process.argv[2] ?? '';
const read = async (u: string) => { const b = await readFile(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };

function check(o: RouteOption, left: boolean, transit: ConstructorParameters<typeof Timeline>[1]['transit'], ground: Terrain) {
  // stairs and platforms that really stand there: only on them may anybody be high above the street
  const poses = o.legs.flatMap((l) => { const q = l.kind === 'ride' && l.line ? transit.lines.find((x) => x.id === l.line)!.patterns.find((x) => x.id === l.pattern)! : null; return q ? [l.fromIdx!, l.toIdx!].map((i) => ({ p: q.poses?.[i] ?? transit.stops[q.stops[i]], half: VEHICLES[MODE_VEHICLE[l.mode!]].length / 2 + 4 })) : []; });
  const built = (x: number, y: number, z: number) => poses.some(({ p, half }) => { const s = Math.sin(p.heading), c = Math.cos(p.heading), u = (x - p.x) * c + (z - p.z) * s, f = (x - p.x) * s - (z - p.z) * c; if (Math.abs(u) < half && f > -6 && f < 3 && Math.abs(y - p.y) < 0.8) return true;
    return p.access.some(({ climb: w }) => { for (let i = 3; w && i < w.pts.length; i += 3) { const [ax, ay, az, bx, by, bz] = w.pts.slice(i - 3, i + 3), dx = bx - ax, dz = bz - az, k = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(ax + dx * k - x, az + dz * k - z) < 1.7 && Math.abs(ay + (by - ay) * k - y) < 0.8) return true; } return false; }); });
  const T = new Timeline(o, { transit, driveLeft: left }), bad = new Map<string, number>(), first = new Map<string, string>(), note = (k: string, d: string) => { bad.set(k, (bad.get(k) ?? 0) + 1); if (!first.has(k)) first.set(k, d); }, dt = 0.1; let p: JourneyFrame | null = null;
  for (let t = 0; t < T.duration; t += dt) {
    const f = T.sample(t), a = f.avatar, tag = `@${t.toFixed(0)}s ${f.phase}`; if (![a.x, a.y, a.z, a.heading].every(Number.isFinite)) { note('NaN', tag); break; }
    if (p) { const d = Math.hypot(a.x - p.avatar.x, a.y - p.avatar.y, a.z - p.avatar.z), v = (f.vehicle?.speed ?? 0) + 3; if (d > v * dt * 1.6 + 0.1 && Math.max(p.fade ?? 0, f.fade ?? 0) < 0.85) note('jump', `${d.toFixed(1)} m ${tag}`); if (f.vehicle && f.vehicle.doors > 0.02 && f.vehicle.speed > 0.05) note('doors open', tag); }
    if (f.vehicle && f.vehicle.speed > 60) note('too fast', `${(f.vehicle.speed * 3.6).toFixed(0)} km/h ${tag}`); const deck = o.legs[f.leg]?.kinds?.some((k) => k === Walk.Bridge || k === Walk.Underpass) || o.legs[f.leg]?.mode === 'taxi'; if (!deck && !a.inVehicle && !f.underground && !f.station && ground.has(a.x, a.z)) { const h = a.y - ground.at(a.x, a.z), top = o.legs[f.leg]?.kind === 'ride' ? 2.5 : 9; if ((h > top || h < -7) && !(h > 0 && built(a.x, a.y, a.z))) note(h > 0 ? 'walks high over the ground' : 'walks below the ground', `${h.toFixed(1)} m ${tag}`); } p = f;
  }
  for (const [i, q] of T.paths.entries()) {
    const L = new Polyline3(Array.from((q as unknown as { p: ArrayLike<number> }).p ?? [])); if (L.length < 5) continue; let turn = 0, slope = 0; for (let s = 6; s < L.length - 6; s += 3) { const A = L.at(s - 5), B = L.at(s + 5); turn = Math.max(turn, Math.abs(angleDelta(A.heading, B.heading))); slope = Math.max(slope, Math.abs(B.y - A.y) / 10); }
    if (turn > 1.9) note('hard bend', `path ${i} ${(turn * 57.3).toFixed(0)}° in 10 m`); if (slope > 0.2) note('steep', `path ${i} ${(slope * 100).toFixed(0)} %`);
  }
  return { T, bad: [...bad].map(([k, n]) => `${k} x${n} (${first.get(k)})`) };
}

let fails = 0;
for (const [id, cc, A, B, want] of TRIPS.filter((t) => t[0].includes(only))) {
  const t0 = performance.now(), area = makeArea((A[1] + B[1]) / 2, (A[0] + B[0]) / 2, 0, cc, id), F = new Frame(area), nets = new Nets(F), ground = new Terrain(F), R = 14000, seen = new Set<number>(), warn: string[] = [], old = console.warn; console.warn = (...x: unknown[]) => { warn.push(x.map((y) => (y instanceof Error ? y.message : String(y))).join(' ').slice(0, 160)); };
  try {
    const transit = await new TransitWorld('public/world/transit/', read).load(area, F, { x0: -R, z0: -R, x1: R, z1: R }), needNets = async (l: { x: number; z: number; r: number }[]) => { for (const k of new Set(l.flatMap((q) => F.tilesAround(BLOCK_Z, q.x, q.z, q.r)))) { if (seen.has(k)) continue; seen.add(k); const c = await loadContext(src, area, k), [x, y] = keyTile(BLOCK_Z, k); ground.add(k, F.rect(BLOCK_Z, x, y), c.dem.land); nets.add(buildNets(c)); } };
    const needWays = async (l: { x: number; z: number; r: number }[], into: Nets, part: number, exact = false) => { for (const k of new Set(l.flatMap((q) => F.tilesAround(BLOCK_Z, q.x, q.z, q.r)))) if (!into.has(k, part)) into.add(buildNets(await loadContext(src, area, k, undefined, exact ? 'block' : 'ways', false)), part); }; // as the app does it: the search on streets without houses, the trip on the exact ones
    const plan = new Planner({ frame: F, nets, transit, shapes: new ShapeBuilder(nets, ground, area), needNets, needWays }), end = async (p: P) => { const x = F.x(p[1]), z = F.z(p[0]); await needNets([{ x, z, r: 60 }]); return { x, y: ground.at(x, z), z, name: p[2] }; };
    const list = await plan.search(await end(A), await end(B)), t1 = performance.now(); let ok = false; const out: string[] = [];
    for (const r of list) {
      const f = await plan.prepare(r); if (!f) { out.push('   not preparable'); continue; } const o = f.option, text = o.legs.map((l) => (l.kind === 'walk' ? `walk ${Math.round(l.distance)}m` : `${l.mode} ${plan.line(l.line)?.ref ?? ''} ${l.from.name} > ${l.to.name}${l.mode === 'taxi' ? '' : ` (${l.toIdx! - l.fromIdx!})`}`)).join(' | '); if (want.test(text)) ok = true;
      let line = ''; try { const c = check(o, driveLeft(cc), transit, ground); if (c.bad.length) fails++; line = `film ${(c.T.filmLength() / 60).toFixed(1)}  ${c.bad.length ? '!! ' + c.bad.join('; ') : 'ok'}`; } catch (e) { fails++; line = `!! exception ${(e as Error).stack?.slice(0, 300)}`; }
      out.push(`   ${Math.round(o.duration / 60)} min [${o.tags.join('+')}] ${text}\n        ${line}`);
    }
    if (!ok) fails++; console.log(`${id}: ${ok ? '' : `!! nothing like ${want}; `}${seen.size} blocks, ${transit.stops.length} stops, search ${((t1 - t0) / 1000).toFixed(1)} s, all ${((performance.now() - t0) / 1000).toFixed(1)} s\n${out.join('\n')}`);
  } catch (e) { fails++; console.log(`${id}: !! ${(e as Error).stack?.slice(0, 500)}`); }
  console.warn = old; if (warn.length) console.log(`   warnings ${warn.length}: ${[...new Set(warn)].slice(0, 4).join(' / ')}`);
}
console.log(fails ? `${fails} problems` : 'all good')
