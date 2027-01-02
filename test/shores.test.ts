import { describe, expect, it } from 'vitest';
import type { TransitData } from '../src/contracts';
import { makeArea, Frame } from '../src/geo/frame';
import { lookOf } from '../src/model/land/palette';
import { FarLand } from '../src/model/land/far';
import { bridging, Rank, Span, type Road } from '../src/model/land/print';
import { AROUND, NEAR_Z, ROADS_Z, SHORE_Z, STREETS_Z, tilesFor, WIDE_Z } from '../src/model/land/wave';
import { Router, type RouteEnd } from '../src/routing/router';
import { gridFor, Shores, Sort } from '../src/routing/shores';

const end = (x: number, z: number, name = 'e'): RouteEnd => ({ x, y: 0, z, name, guess: true });
/** a river from north to south, `wide` metres, around x = 0; bridges at the given z */
function river(a: { x: number; z: number }, b: { x: number; z: number }, wide: number, bridges: { z: number; kind: Sort }[] = []): Shores {
  const g = gridFor(a, b), cell = new Uint8Array(g.n * g.m); for (let j = 0; j < g.m; j++) for (let i = 0; i < g.n; i++) { const x = g.x0 + (i + 0.5) * g.step, z = g.z0 + (j + 0.5) * g.step; if (Math.abs(x) < wide / 2 + g.step / 2) cell[j * g.n + i] = bridges.find((q) => Math.abs(q.z - z) <= g.step / 2)?.kind ?? Sort.Water; } return new Shores({ ...g, cell });
}
describe('a way that nobody has looked up yet', () => {
  const a = { x: -330, z: 0 }, b = { x: 330, z: 40 }, D = Math.hypot(660, 40);
  it('is the distance and a bit where no water lies', () => { const s = river({ x: 400, z: 0 }, { x: 1200, z: 0 }, 200), w = s.way({ x: 400, z: 0 }, { x: 1200, z: 0 })!; expect(w.length).toBeCloseTo(800 * 1.3); expect(w.pts).toEqual([400, 0, 1200, 0]); });
  it('does not lead through a river without a bridge', () => { const s = river(a, b, 250); expect(s.crosses(a, b)).toBe(true); expect(s.way(a, b)).toBeNull(); expect(s.way(a, b, true)).toBeNull(); });
  it('goes round by the bridge, dry all the way', () => {
    const s = river(a, b, 250, [{ z: 900, kind: Sort.Bridge }]), w = s.way(a, b)!, p = w.pts; expect(w.length).toBeGreaterThan(2 * 880); expect(w.length).toBeLessThan(3600); expect(p.slice(0, 2)).toEqual([a.x, a.z]); expect(p.slice(-2)).toEqual([b.x, b.z]); expect(p.length).toBeLessThan(24);
    for (let i = 2; i < p.length; i += 2) expect(s.crosses({ x: p[i - 2], z: p[i - 1] }, { x: p[i], z: p[i + 1] })).toBe(false); expect(s.metres(b, a)).toBeCloseTo(w.length, 0); expect(s.way(b, a)!.pts.slice(0, 2)).toEqual([b.x, b.z]);
  });
  it('a motorway bridge is there for the taxi alone', () => { const s = river(a, b, 250, [{ z: 900, kind: Sort.Fast }]); expect(s.way(a, b)).toBeNull(); expect(s.way(a, b, true)!.length).toBeGreaterThan(2 * 880); });
  it('a pier stands in the water, a brook is no river, and beyond the map nothing is known', () => { const s = river(a, b, 250), pier = { x: -90, z: 0 }; expect(s.crosses(a, pier)).toBe(false); expect(s.way(a, pier)!.length).toBeLessThan(400); expect(s.way(pier, b)).toBeNull(); expect(river(a, b, 1).way(a, b)).toBeTruthy(); expect(s.way(a, { x: 90000, z: 0 })).toBeUndefined(); expect(D).toBeGreaterThan(600); });
  it('the grid stays small on long trips', () => { const g = gridFor({ x: 0, z: 0 }, { x: 20000, z: 9000 }); expect(g.n).toBeLessThan(220); expect(g.m).toBeLessThan(220); });
});
describe('the first list of a search', () => {
  // a ferry from bank to bank, as between Wat Arun and Wat Pho
  const stop = (x: number, z: number) => ({ id: `s${x}`, name: `s${x}`, x, y: 0, z, lines: ['f'], modes: ['ferry'], heading: NaN, access: [] }), transit = { stops: [stop(-150, 30), stop(150, 30)], lines: [{ id: 'f', ref: '', name: '', mode: 'ferry', color: '#000', headway: 600, patterns: [{ id: 'f1', headsign: '', stops: [0, 1], run: [0, 240], dist: [0, 300], headway: 600 }, { id: 'f2', headsign: '', stops: [1, 0], run: [0, 240], dist: [0, 300], headway: 600 }] }] } as never as TransitData;
  const walk = { nodeCount: 0, pos: new Float32Array(0) } as never, from = end(-330, 0, 'Wat Arun'), to = end(330, 40, 'Wat Pho'), make = (s: Shores | null) => new Router({ walk, transit, nearest: () => -1, known: () => false, guess: (a, b, car) => s?.way(a, b, car) }).options(from, to);
  it('takes the ferry when no bridge is near, and does not walk on the water', () => { const l = make(river(from, to, 250)); expect(l.length).toBeGreaterThan(0); expect(l[0].option.modes).toEqual(['ferry']); expect(l.some((q) => !q.option.modes.length)).toBe(false); expect(l[0].itinerary.guess).toBe(true); });
  it('walks over a bridge with the metres that it takes', () => { const w = make(river(from, to, 250, [{ z: 1500, kind: Sort.Bridge }])).find((q) => !q.option.modes.length); if (w) { expect(w.option.walk).toBeGreaterThan(3000); expect(w.option.legs[0].path!.length).toBeGreaterThan(6); } const n = make(river(from, to, 250, [{ z: 60, kind: Sort.Bridge }]))[0]; expect(n.option.modes).toEqual([]); expect(n.option.walk).toBeLessThan(1100); });
  it('without any map of the city it is the distance, as before', () => { expect(make(null)[0].option.modes).toEqual([]); });
});
describe('the overview', () => {
  const f = new Frame(makeArea(28.98, 41.0086, 100, 'TR')), at = { x: 0, z: 0, r: AROUND };
  it('asks for hills, water and one tile of roads first', () => { const t = tilesFor(f, at), n = (k: string, z: number) => t.first.filter((q) => q[0] === k && q[1] === z).length; expect(n('base', SHORE_Z)).toBeGreaterThan(0); expect(n('base', NEAR_Z)).toBe(0); expect(n('dem', NEAR_Z)).toBeGreaterThan(0); expect(n('dem', WIDE_Z)).toBe(1); expect(n('roads', STREETS_Z)).toBe(1); expect(t.then.some((q) => q[0] === 'base' && q[1] === NEAR_Z)).toBe(true); });
  it('a wide one takes the coarse tiles', () => { const t = tilesFor(f, { ...at, r: 12000 }); expect(t.roads).toBe(ROADS_Z); expect(t.first.every((q) => q[0] !== 'base' || q[1] === NEAR_Z)).toBe(true); expect(t.first.length).toBeLessThan(16); });
  it('a road over deep water that has lost its class is a ferry', () => { const r = (o: Partial<Road>): Road => ({ p: [-1000, 0, 1000, 0], rank: Rank.Main, sure: true, ...o }), sea = (x: number) => Math.abs(x) - 900, brook = (x: number) => Math.abs(x) - 60; expect(bridging(r({}), sea)).toBe(Span.Bridge); expect(bridging(r({ sure: false }), sea)).toBe(Span.Boat); expect(bridging(r({ rank: Rank.Street }), sea)).toBe(Span.Boat); expect(bridging(r({ sure: false }), brook)).toBe(Span.Bridge); });
  it('a line from pier to pier is a boat, also on a river no wider than a bridge', () => { const river = (x: number) => Math.abs(x) - 100, way = (x0: number, x1: number): Road => ({ p: [x0, 0, x1, 0], rank: Rank.Street, sure: false }); expect(bridging(way(-90, 92), river)).toBe(Span.Boat); expect(bridging(way(-130, 150), river)).toBe(Span.Bridge); expect(bridging(way(-20, 150), river)).toBe(Span.Perhaps); /* along the quay, half a pixel in the water */ expect(bridging({ p: [95, 0, 95, 400], rank: Rank.Street, sure: false }, river)).toBe(Span.Perhaps); });
  it('what nobody knows is drawn as land, not as sea, and gives the search no map', () => { const land = new FarLand(makeArea(28.98, 41.0086, 100, 'TR'), lookOf('TR', 41, 29)), m = land.mesh({ x: 0, z: 0, reach: 9000, fine: 1500, split: 0.25, town: 0, covered: new Float64Array(), rim: new Float64Array(), rims: new Float32Array() } as never); expect(m.sea.index.length).toBe(0); expect(land.shores(-500, -500, 50, 20, 20)).toBeNull(); });
});
