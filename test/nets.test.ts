import { describe, expect, it } from 'vitest';
import { BLOCK_Z, Walk, type Mode, type NetBlock, type TransitData, type TransitLine, type TransitPattern, type TransitStop } from '../src/contracts';
import { Planner } from '../src/app/planner';
import { angleDelta, Polyline3 } from '../src/core/math';
import type { BlockContext } from '../src/geo/context';
import { buildDrive } from '../src/geo/drivenet';
import { Frame, latOfTile, lonOfTile, makeArea, tileKey } from '../src/geo/frame';
import { fold, Nets, Part } from '../src/geo/nets';
import { buildRail } from '../src/geo/railnet';
import type { RoadEdge } from '../src/geo/roads';
import { ShapeBuilder } from '../src/geo/shapes';
import { buildWalk } from '../src/geo/walknet';

/**
 * Two neighbouring blocks (border at x = 0) of an invented town: a street grid of 200 m on a gentle slope, a metro line below, a
 * viaduct line, and a harbour in the south.
 */
const TX = 9510, TY = 6142, Z = 14, SHORE = 460, ROWS = [-600, -300, 0, 300], NAMES = ['Kuzey Sokağı', 'Çınar Caddesi', 'Müller-Straße', 'Rıhtım Yolu'];
const slope = (x: number, z: number) => 12 - x * 0.004 - z * 0.012;
type Opt = Partial<RoadEdge> & { cls: string };
function town(country: string) {
  const area = makeArea(lonOfTile(TX, Z), (latOfTile(TY, Z) + latOfTile(TY + 1, Z)) / 2, 0, country, 'Test'), frame = new Frame(area), all: RoadEdge[] = [];
  const edge = (a: string, b: string, pts: number[], o: Opt) => { let len = 0; for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]); const road = (o.kind ?? 'road') === 'road'; all.push({ id: `e${all.length}`, seg: `s${all.length}`, a, b, pts, len, kind: 'road', sub: '', osm: [], bridge: false, tunnel: false, covered: false, level: 0, oneway: 0, car: road, foot: road, bus: road, hw: road ? 4.5 : 1, sl: road ? 2.4 : 0, sr: road ? 2.4 : 0, freeL: 20, freeR: 20, speed: 50, lanes: 2, ...o }); };
  const X: number[] = []; for (let x = -1500; x <= 1500; x += 200) X.push(x);
  ROWS.forEach((z, j) => { for (let i = 1; i < X.length; i++) edge(`j${i - 1},${j}`, `j${i},${j}`, [X[i - 1], z, X[i], z], { cls: 'secondary', name: NAMES[j], oneway: j === 1 ? 1 : 0 }); });
  X.forEach((x, i) => { for (let j = 1; j < ROWS.length; j++) edge(`j${i},${j - 1}`, `j${i},${j}`, [x, ROWS[j - 1], x, ROWS[j]], { cls: 'residential', name: `Sokak ${i}`, hw: 3, sl: 1.6, sr: 1.6 }); });
  for (const [k, dz] of [['A', 0], ['B', 4]] as const) edge(`m0${k}`, `m1${k}`, [-1700, -150 + dz, 1700, -150 + dz], { cls: 'subway', kind: 'rail', name: 'M2 Yeni Hat', tunnel: true, level: -2 });
  edge('v0', 'v1', [-1700, 160, 1700, 160], { cls: 'subway', kind: 'rail', name: 'M6' });
  const blocks: NetBlock[] = [], nets = new Nets(frame), Y = (x: number, z: number) => Math.max(1.5, slope(x, z)), terrain = { at: Y, has: () => true };
  // like a real tile: everything within 30 m of the block, cut there
  for (const tx of [TX - 1, TX]) {
    const rect = frame.rect(BLOCK_Z, tx, TY), lo = rect.x0 - 30, hi = rect.x1 + 30, edges = all.flatMap((e): RoadEdge[] => {
      const n = e.pts.length, x0 = Math.min(e.pts[0], e.pts[n - 2]), x1 = Math.max(e.pts[0], e.pts[n - 2]); if (x1 < lo || x0 > hi) return []; if (x0 >= lo && x1 <= hi) return [e]; const a = Math.max(x0, lo), b = Math.min(x1, hi); if (b - a < 1) return []; return [{ ...e, a: a > x0 ? `c:${e.id}a` : e.a, b: b < x1 ? `c:${e.id}b` : e.b, pts: [a, e.pts[1], b, e.pts[1]], len: b - a }];
    });
    const ctx = { key: tileKey(BLOCK_Z, tx, TY), bx: tx, by: TY, rect, area, frame, left: nets.left, buildings: [], parts: [], edges, connectors: new Map(), infra: [], landUse: [], land: [], landCover: [], water: [], places: [], sea: [[[rect.x0 - 40, SHORE, rect.x1 + 40, SHORE, rect.x1 + 40, rect.z1 + 40, rect.x0 - 40, rect.z1 + 40]]], inland: [], y: Y, waterY: () => 0 } as unknown as BlockContext;
    const b = { key: ctx.key, walk: buildWalk(ctx, null), drive: buildDrive(ctx, null), rail: buildRail(ctx, null) }; blocks.push(b); nets.add(b); const n = nets.walk.edges; nets.add(b); expect(nets.walk.edges).toBe(n);
  }
  return { nets, blocks, terrain, area, Y, shapes: new ShapeBuilder(nets, terrain, area) };
}
function ride(t: ReturnType<typeof town>, mode: Mode, ref: string, at: [string, number, number, boolean?][]) {
  const stops: TransitStop[] = at.map(([name, x, z, underground], i) => ({ id: `s${i}`, name, mode, x, y: 0, z, heading: NaN, shelter: false, bench: false, underground: !!underground, access: [], lines: [ref] }));
  const pattern: TransitPattern = { id: 'p', headsign: '', stops: stops.map((_, i) => i), shape: null, dist: [], under: [], run: [], circular: false }, line: TransitLine = { id: ref, ref, name: '', mode, color: '#000000', textColor: '#ffffff', headway: 600, headwayKnown: false, patterns: [pattern] };
  const ok = t.shapes.build(line, pattern, stops, 0, stops.length - 1), path = new Polyline3(pattern.shape!); let tight = Infinity, steep = 0, wet = 0;
  for (let s = 5; s < path.length - 5; s += 2) { const a = path.at(s - 3), b = path.at(s + 3), q = Math.abs(angleDelta(a.heading, b.heading)); if (q > 0.05) tight = Math.min(tight, 6 / q); steep = Math.max(steep, Math.abs(b.y - a.y) / 6); if (t.nets.water(a.x, a.z) === 0) wet++; }
  const side = (i: number) => { const p = path.at(pattern.dist[i]), s = stops[i]; return (s.x - p.x) * Math.cos(p.heading) + (s.z - p.z) * Math.sin(p.heading); };
  return { ok, path, stops, pattern, tight, steep, onLand: wet, side };
}
const tr = town('TR'), gb = town('GB');

describe('street search', () => {
  it('ignores accents, case and spelling variants', () => {
    expect(fold('ÇINAR')).toBe(fold('çinar')); const s = tr.nets.streets(fold('CINAR'), 5); expect(s[0].name).toBe('Çınar Caddesi'); expect(tr.nets.streets('muller-strasse')[0].name).toBe('Müller-Straße');
    expect(tr.nets.streets('sokak', 4).length).toBe(4); expect(tr.nets.streets('x')).toEqual([]); const n = tr.nets.nearestWalk(s[0].x, s[0].z, 20)!; expect(n.name).toBe('Çınar Caddesi');
  });
});
describe('walking', () => {
  const W = tr.nets.walk;
  it('puts people on the pavement and welds the blocks', () => {
    const a = tr.nets.nearestWalk(-700, 2, 30)!, b = tr.nets.nearestWalk(700, -4, 30)!; expect(Math.abs(Math.abs(a.z) - 5.7)).toBeLessThan(0.3); expect(a.kind).toBe(Walk.Sidewalk); expect(a.y).toBeCloseTo(tr.Y(a.x, a.z) + 0.14, 1);
    expect(W.component(a.node)).toBe(W.component(b.node)); let total = 0; const seen = new Set<number>(); for (let n = 0; n < W.nodes; n++) { const c = W.component(n); if (!seen.has(c)) { seen.add(c); total += W.componentLength(n); } } expect(W.componentLength(a.node) / total).toBeGreaterThan(0.98);
    expect(tr.nets.nearestWalk(0, 5000, 100)).toBeNull();
  });
  it('finds a sensible way with names', () => {
    const r = tr.nets.routeWalk([-650, 0, 10], [650, 0, -290])!; expect(r.length).toBeGreaterThan(1580); expect(r.length).toBeLessThan(1680); expect(r.names).toContain('Çınar Caddesi'); expect(r.kinds.length).toBe(r.pts.length / 3 - 1);
    for (let i = 3; i < r.pts.length; i += 3) expect(Math.hypot(r.pts[i] - r.pts[i - 3], r.pts[i + 2] - r.pts[i - 1])).toBeLessThan(220);
  });
  it('gives routers the same neighbours through the arrays and through each()', () => {
    const n = tr.nets.nearestWalk(-700, 0, 30)!.node, a: number[] = [], b: number[] = []; for (let h = W.head[n]; h >= 0; h = W.next[h]) a.push(W.to[h]); W.each(n, (_, v) => b.push(v)); expect(a).toEqual(b); expect(a.length).toBeGreaterThan(1);
  });
});
describe('cable cars', () => {
  // summit 700 m south of the last street, middle station on a hill without streets, valley station at a corner of the town; the tile border cuts the upper cable
  const t = town('TR'), none = { node: new Float32Array(), a: new Uint32Array(), b: new Uint32Array(), kind: new Uint8Array(), len: new Float32Array(), geo: new Uint32Array(1), v: new Float32Array(), name: new Uint16Array(), names: [''], border: [] }, u = new Uint8Array();
  const lifts = [{ name: 'Teleferik', pts: [310, 1010, 420, 700] }, { name: 'Teleferik', pts: [400, 760, 480, 620] }, { name: '', pts: [500, 600, 400, 310] }, { name: 'elsewhere', pts: [-900, 900, -900, 310] }];
  t.nets.add({ key: tileKey(BLOCK_Z, TX, TY + 1), walk: none, drive: { ...none, oneway: u, half: new Float32Array(), lanes: u, speed: u, bus: u }, rail: { ...none, under: u }, lifts } as unknown as NetBlock);
  it('are followed down to the valley, over a change and a tile border', () => {
    const f = t.nets.liftFeet(300, 1020); expect(f.map((q) => [q.x, q.z])).toContainEqual([400, 310]); expect(f.every((q) => q.name === 'Teleferik')).toBe(true); expect(t.nets.liftFeet(-300, 0)).toEqual([]);
  });
  it('takes the height of the ground as soon as it is known', async () => { // Rio: the theatre lies four metres above the level of the beach where the trip was planned
    const plan = new Planner({ frame: new Frame(t.area), nets: t.nets, shapes: t.shapes, transit: { stops: [], lines: [] } as unknown as TransitData, needNets: async () => {} }), to = { x: 100, y: -30, z: 10, name: 'B', guess: true };
    await plan.search({ x: -650, y: 12, z: 10, name: 'A' }, to); expect(to.y).toBeCloseTo(t.shapes.terrain.at(100, 10), 3);
  });
  it('estimates first and plays on the exact streets', async () => {
    const asked: string[] = [], plan = new Planner({ frame: new Frame(t.area), nets: t.nets, shapes: t.shapes, transit: { stops: [], lines: [] } as unknown as TransitData, needNets: async () => { asked.push('full'); }, needWays: async (_, into) => { asked.push('ways'); expect(into).not.toBe(t.nets); await new Promise((r) => setTimeout(r, 30)); for (const b of t.blocks) into.add(b); } });
    const seen: { rough?: boolean; n: number }[] = [], l = await plan.search({ x: -650, y: 12, z: 10, name: 'A' }, { x: 100, y: 11, z: 10, name: 'B' }, (r) => { const o = r.find((q) => !q.modes.length)!; seen.push({ rough: o.rough, n: o.legs[0].path!.length }); return o.id; }); expect(seen[0]).toEqual({ rough: true, n: 6 }); /* then once more with the streets of this one way */ expect(seen.length).toBe(2); expect(seen[1].rough).toBeUndefined(); expect(seen[1].n).toBeGreaterThan(6); expect(asked).not.toContain('full'); const w = l.find((o) => !o.modes.length)!; expect(w.rough).toBeUndefined(); expect(w.legs[0].path!.length).toBeGreaterThan(6);
    let built = false; const f = (await plan.prepare(w, undefined, new Promise<void>((ok) => { setTimeout(() => { built = true; ok(); }, 20); })))!; expect(built).toBe(true); expect(asked).toContain('full'); expect(f.option.id).toBe(w.id); expect(f.option.legs[0].path!.length).toBeGreaterThan(6); expect(await plan.prepare(w)).toBe(f);
  });
  it('end a trip to a summit at the valley station', async () => {
    const plan = new Planner({ frame: new Frame(t.area), nets: t.nets, shapes: t.shapes, transit: { stops: [], lines: [] } as unknown as TransitData, needNets: async () => {} }), from = { x: -650, y: 12, z: 10, name: 'A' };
    const walk = (await plan.search(from, { x: 300, y: 220, z: 1020, name: 'Summit' })).find((o) => !o.modes.length)!, p = walk.legs[0].path!, n = p.length; expect(Math.hypot(p[n - 3] - 400, p[n - 1] - 310)).toBeLessThan(25); expect(walk.lift).toBe('Teleferik'); expect(walk.gap).toBeCloseTo(Math.hypot(100, 710), 0);
    expect(walk.duration).toBeGreaterThan(walk.legs[0].duration + 300);
    const low = (await plan.search(from, { x: 380, y: 9, z: 330, name: 'Shop at the station' })).find((o) => !o.modes.length)!; expect(low.lift).toBeUndefined();
  });
});
describe('parts of a block', () => {
  it('come one after the other: tracks for a ride first, the pavements when somebody walks there', () => {
    const n = new Nets(new Frame(tr.area)), [a] = tr.blocks; n.add(a, Part.Rail); expect(n.has(a.key)).toBe(false); expect(n.has(a.key, Part.Rail)).toBe(true); expect([n.rail.edges > 0, n.drive.edges, n.walk.edges]).toEqual([true, 0, 0]); const r = n.rail.edges;
    n.add(a); expect(n.has(a.key)).toBe(true); expect(n.rail.edges).toBe(r); expect(n.walk.edges).toBeGreaterThan(0); const w = n.walk.edges; n.add(a); expect(n.walk.edges).toBe(w);
  });
  it('are not needed in a tunnel: a smooth line through the stations will do', () => {
    const t = town('TR'), stops = [-900, -100, 700].map((x, i) => ({ id: `u${i}`, name: `U${i}`, mode: 'metro', x, y: 0, z: i * 40, heading: NaN, shelter: false, bench: false, underground: true, access: [], lines: ['M9'] }) as TransitStop), p: TransitPattern = { id: 'p', headsign: '', stops: [0, 1, 2], shape: null, dist: [], under: [], run: [], circular: false };
    expect(t.shapes.build({ id: 'M9', ref: 'M9', name: '', mode: 'metro', color: '', textColor: '', headway: 300, headwayKnown: false, patterns: [p] }, p, stops, 0, 2, true)).toBe(true); const l = new Polyline3(p.shape!); expect(p.dist[2] - p.dist[0]).toBeGreaterThan(1590); expect(p.dist[2] - p.dist[0]).toBeLessThan(1680);
    for (let s = p.dist[0]; s < p.dist[2]; s += 20) { const q = l.at(s); expect(q.y).toBeLessThan(t.Y(q.x, q.z) - 5); } expect(p.under[0]).toBeLessThanOrEqual(p.dist[0]); expect(p.under[1]).toBeGreaterThanOrEqual(p.dist[2]);
  });
});
describe('driving', () => {
  it.each([['TR', tr, 1], ['GB', gb, -1]] as const)('keeps to the right side in %s', (_, t, sg) => {
    const r = t.nets.routeDrive([-690, 0, 8 * sg], [690, 0, 8 * sg])!; expect(r.length).toBeGreaterThan(1300); expect(r.length).toBeLessThan(1500); expect(r.time).toBeGreaterThan(90); expect(r.names).toEqual(['Müller-Straße']);
    const p = new Polyline3(r.pts), m = p.at(p.length / 2); expect(Math.sign(m.z)).toBe(sg); expect(Math.abs(m.z)).toBeLessThan(4.5);
  });
  it('never drives against a one-way street', () => { const r = tr.nets.routeDrive([600, 0, -300], [-600, 0, -300])!; expect(r.length).toBeGreaterThan(1700); expect(tr.nets.routeDrive([0, 0, 9000], [600, 0, 0])).toBeNull(); });
});
describe('lines', () => {
  it.each([['TR', tr, 1], ['GB', gb, -1]] as const)('bus halts at the kerb in %s and takes corners a bus can take', (_, t, sg) => {
    const r = ride(t, 'bus', '28', [['A', -1100, 7 * sg], ['B', -400, 7 * sg], ['C', 100 - 6 * sg, 150], ['D', 500, 300 + 7 * sg]]); expect(r.ok).toBe(true); expect(r.tight).toBeGreaterThan(5.5); expect(r.steep).toBeLessThan(0.05);
    r.stops.forEach((s, i) => { expect(r.side(i) * sg).toBeGreaterThan(1.6); expect(r.side(i) * sg).toBeLessThan(3.4); expect(s.access.length).toBe(1); expect(s.y - t.Y(s.x, s.z)).toBeCloseTo(0.14, 1); if (i) expect(r.pattern.dist[i]).toBeGreaterThan(r.pattern.dist[i - 1]); }); expect(r.pattern.dist[0]).toBeGreaterThan(200);
  });
  it('metro runs below and is reached from the street', () => {
    const r = ride(tr, 'metro', 'M2', [['A', -1200, -148, true], ['B', 0, -148, true], ['C', 1200, -148, true]]); expect(r.ok).toBe(true); expect(r.pattern.under.length).toBe(2); expect(r.steep).toBeLessThan(0.055);
    for (const s of r.stops) { expect(s.underground).toBe(true); expect(tr.Y(s.x, s.z) - s.y).toBeGreaterThan(9); expect(s.access.length).toBeGreaterThanOrEqual(2); for (const a of s.access) { expect(Math.abs(a.y - tr.Y(a.x, a.z))).toBeLessThan(0.5); expect(Math.hypot(a.x - s.x, a.z - s.z)).toBeLessThan(170); } }
  });
  it('a station shared with a surface line follows the line built last', () => {
    const at: [string, number, number, boolean?][] = [['A', -1200, 0, true], ['B', 0, 0, true]], up = ride(tr, 'metro', 'M6', at); expect(up.ok).toBe(true); expect(up.pattern.under).toEqual([]); expect(up.stops[1].underground).toBe(false); expect(Math.abs(up.stops[1].z - 160)).toBeLessThan(5);
    const line: TransitLine = { id: 'M2', ref: 'M2', name: '', mode: 'metro', color: '', textColor: '', headway: 600, headwayKnown: false, patterns: [] }, p: TransitPattern = { ...up.pattern, id: 'q', shape: null, dist: [], under: [] }; expect(tr.shapes.build(line, p, up.stops, 0, 1)).toBe(true); expect(up.stops[1].underground).toBe(true); expect(Math.abs(up.stops[1].z + 150)).toBeLessThan(8);
    tr.shapes.refineStop(up.stops[1], up.pattern); expect(up.stops[1].underground).toBe(false);
  });
  it('ferry stays on the water and lies alongside', () => {
    const r = ride(tr, 'ferry', 'F', [['Pier 1', -900, SHORE - 2], ['Pier 2', 900, SHORE - 2]]); expect(r.ok).toBe(true); expect(r.onLand).toBe(0); expect(r.steep).toBeLessThan(0.01); expect(r.tight).toBeGreaterThan(12); r.stops.forEach((s, i) => { expect(Math.abs(r.side(i))).toBeLessThan(8); expect(Math.hypot(s.x - (i ? 900 : -900), s.z - SHORE)).toBeLessThan(25); });
  });
  it('still gives a path where no track is known', () => { const r = ride(tr, 'monorail', 'X', [['A', -500, -480], ['B', 0, -520], ['C', 500, -480]]); expect(r.pattern.dist[2]).toBeGreaterThan(r.pattern.dist[1]); expect(r.path.length).toBeGreaterThan(1000); });
});
