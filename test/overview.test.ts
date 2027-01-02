import * as THREE from 'three';
/** The film from above: in which order it loads the city, and the map of the whole city that is there before any house. */
import { describe, expect, it, vi } from 'vitest';
import { floats } from '../src/model/kit';
import { CELL_Z, Mat } from '../src/contracts';
import { Frame, makeArea } from '../src/geo/frame';
import { PlacesWorld } from '../src/geo/places';
import type { Feat } from '../src/geo/tiles';
import { lookOf } from '../src/model/land/palette';
import { buildPrint, clip, Rank, readGreens, readRoads, type Ground } from '../src/model/land/print';
import { circle, CLOSE, FINE, HIGH, wanted } from '../src/tour/need';

describe('what the film needs', () => {
  // the whole way, down to the start, a ride of 6 km seen from above, down to the goal
  const L = 40, view = (f: number) => (f < 1.5 ? { x: 3000, z: 0, dist: 7000 } : f < 8 ? { x: f * 10, z: 0, dist: 420 } : f < 32 ? { x: ((f - 8) / 24) * 6000, z: 0, dist: 1200 } : { x: 6000, z: 0, dist: 400 });
  it('takes the start first, then the goal, then what lies between', () => {
    const l = wanted(view, 0, L), goal = l.findIndex((q) => q.x > 5900 && q.fine), between = l.findIndex((q) => !q.fine && q.x > 1500 && q.x < 4500); expect(l[0].x).toBeLessThan(100); expect(l[0].fine).toBe(true); expect(goal).toBeGreaterThan(0); expect(goal).toBeLessThan(between); expect(l.every((q, i) => !i || q.w >= l[i - 1].w)).toBe(true);
  });
  it('leaves the views from high above to the overview and trees to the views from nearby', () => { const l = wanted(view, 0, L); expect(HIGH).toBeGreaterThan(CLOSE); expect(CLOSE).toBeGreaterThan(FINE); expect(l.some((q) => q.x === 3000 && q.r > 1000)).toBe(false); expect(l.filter((q) => q.fine).every((q) => q.x < 100 || q.x > 5900)).toBe(true); });
  it('does not name a place twice and forgets what has passed', () => { expect(wanted(view, 0, L).length).toBeLessThan(30); expect(wanted(view, 33, L).every((q) => q.x > 5900)).toBe(true); expect(wanted(view, L, L).length).toBe(1); expect(wanted(() => ({ x: 0, z: 0, dist: 9000 }), 0, L)).toEqual([]); });
  it('draws a circle around both ends', () => { const c = circle([{ x: 0, z: 0 }, { x: 6000, z: 0 }]); expect(c.x).toBe(3000); expect(c.r).toBeGreaterThan(3600); expect(circle([{ x: 0, z: 0 }]).r).toBe(2200); });
});

describe('the overview', () => {
  const area = makeArea(29, 41, 0, 'TR'), F = new Frame(area), ground = (shore = 500): Ground => ({ y: () => 0, shore: () => shore, cell: (x, z) => F.cellAt(x, z), rect: (k) => F.rect(CELL_Z, k % 2 ** CELL_Z, Math.floor(k / 2 ** CELL_Z)) }), look = lookOf('TR', 41, 29), box = { x0: -2000, z0: -2000, x1: 2000, z1: 2000 };
  const line = (parts: number[][], cls = '', sub = 'road', p: Record<string, unknown> = {}) => ({ type: 2, cls, sub, parts, p, json: (k: string) => (p[k] ? JSON.parse(p[k] as string) : undefined) }) as unknown as Feat, all = () => true;
  it('takes the rank of a road without a class from where it leads on', () => {
    const l = readRoads([line([[0, 0, 500, 0]], 'primary'), line([[500, 0, 900, 0]]), line([[500, 0, 500, 400]])], all); expect(l.map((r) => r.rank).sort()).toEqual([Rank.Main, Rank.Main, Rank.Street]);
  });
  it('leaves out what is under the ground, on the water or only for feet', () => { expect(readRoads([line([[0, 0, 900, 0]], 'subway', 'rail'), line([[0, 0, 900, 0]], '', 'water'), line([[0, 0, 900, 0]], 'footway'), line([[0, 0, 900, 0]], 'primary', 'road', { road_flags: JSON.stringify([{ values: ['is_tunnel'] }]) })], all)).toEqual([]); });
  it('cuts a park at the edge of a cell', () => { const r = clip([-10, -10, 10, -10, 10, 10, -10, 10], { x0: 0, z0: 0, x1: 100, z1: 100 }); const x = r.filter((_, i) => !(i & 1)), z = r.filter((_, i) => i & 1); expect([Math.min(...x), Math.max(...x), Math.min(...z), Math.max(...z)]).toEqual([0, 10, 0, 10]); expect(clip([-10, -10, -5, -10, -5, -5], box.x0 < 0 ? { x0: 0, z0: 0, x1: 9, z1: 9 } : box)).toEqual([]); });
  it('gives every cell its own part of the mesh, so that it can leave when the real streets come', () => {
    const m = buildPrint(box, [{ p: [-1500, 0, 1500, 0], rank: Rank.Main, sure: true }], [{ mat: Mat.Grass, rings: [[-300, -300, 300, -300, 300, 300, -300, 300]] }], look, ground()), n = m.position.length / 3; expect(m.cells.length % 5).toBe(0); expect(m.cells.length / 5).toBeGreaterThan(3); let sum = 0; for (let i = 0; i < m.cells.length; i += 5) sum += m.cells[i + 2] + m.cells[i + 4]; expect(sum).toBe(n); for (const i of m.index) expect(i).toBeLessThan(n);
  });
  it('prints no park and no ferry on the sea', () => { const m = buildPrint(box, [{ p: [-1500, 0, 1500, 0], rank: Rank.Street, sure: false }], [{ mat: Mat.Grass, rings: [[-300, -300, 300, -300, 300, 300, -300, 300]] }], look, ground(-900)); expect(m.index.length).toBe(0); expect(readGreens({ land_use: [{ type: 3, cls: 'protected', sub: 'protected', parts: [[0, 0, 900, 0, 900, 900, 0, 900]] } as unknown as Feat] })).toEqual([]); });
});

describe('the long list of towns', () => {
  const make = () => { const off: (AbortSignal | undefined)[] = [], p = new PlacesWorld('x', (url, s) => (url.endsWith('cities.bin') ? (off.push(s), new Promise(() => {})) : Promise.reject(new Error('none')))); return { p, off }; };
  it('leaves the line to a city that is opened, and comes back when somebody asks', async () => { const { p, off } = make(), ahead = p.preloadCities().then(() => 'came', (e: Error) => e.message); await vi.waitFor(() => expect(off.length).toBe(1)); p.yield(); expect(await ahead).toBe('yielded'); expect(off[0]!.aborted).toBe(true); void p.cities('par', 'en').catch(() => {}); expect(off.length).toBe(2); expect(off[1]).toBeUndefined(); });
  it('goes on when somebody waits for it already', async () => { const { p, off } = make(); void p.preloadCities().catch(() => {}); await vi.waitFor(() => expect(off.length).toBe(1)); void p.cities('par', 'en').catch(() => {}); p.yield(); expect(off.length).toBe(1); expect(off[0]!.aborted).toBe(false); });
});

describe('half floats of a map', () => {
  it('become whole ones by table, the same as one by one', () => { const v = [0, 1, -2.5, 99, 0.333, 65504, 6e-8], b = new Uint16Array(v.map((q) => THREE.DataUtils.toHalfFloat(q))); expect([...floats(b)]).toEqual([...b].map((q) => Math.fround(THREE.DataUtils.fromHalfFloat(q)))); });
});
