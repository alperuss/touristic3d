import { describe, expect, it } from 'vitest';
import { Mat } from '../src/contracts';
import { buildBlockFrom } from '../src/geo/block';
import type { BlockContext } from '../src/geo/context';
import { decksOf } from '../src/geo/decks';
import { Frame, keyTile, makeArea } from '../src/geo/frame';
import { Overlay, dissolve, triangulate } from '../src/geo/overlay';
import { lengths, strip } from '../src/geo/polyops';
import type { RoadEdge } from '../src/geo/roads';
import { area2, type Feat } from '../src/geo/tiles';
import { badNumbers, checkBridges, checkCell } from '../tools/check-blocks';

const box = (x0: number, z0: number, x1: number, z1: number) => [x0, z0, x1, z0, x1, z1, x0, z1]; // clockwise from above

describe('overlay', () => {
  it('is a partition: strongest layer wins, tiles are cut, areas add up', () => {
    const O = new Overlay({ x0: 0, z0: 0, x1: 4000, z1: 4000 }, [2000], [2000]); O.add(1, box(500, 500, 2500, 2500)); O.add(0, box(1500, 1000, 3500, 1700)); O.add(1, box(500, 500, 900, 900)); // the last one lies inside the first
    const A = O.run(), label = new Int32Array(A.nF); for (let f = 0; f < A.nF; f++) label[f] = A.tile[f] < 0 ? -1 : A.lo[f] & 1 ? 0 : A.lo[f] & 2 ? 1 : 2;
    const D = dissolve(A, label, 2), sum = [0, 0, 0]; for (const s of D.shapes) { const t: number[] = []; triangulate(A, s, t); for (let i = 0; i < t.length; i += 3) sum[s.label] += Math.abs((A.x[t[i + 1]] - A.x[t[i]]) * (A.z[t[i + 2]] - A.z[t[i]]) - (A.z[t[i + 1]] - A.z[t[i]]) * (A.x[t[i + 2]] - A.x[t[i]])) / 2; }
    expect(sum[0]).toBe(2000 * 700); expect(sum[1]).toBe(2000 * 2000 - 1000 * 700); expect(sum[0] + sum[1] + sum[2]).toBe(4000 * 4000);
  });
});

describe('strip', () => {
  it('has the right width and no needless points', () => {
    const p = [0, 0, 100, 0], r: number[][] = []; strip(p, lengths(p), [0, 5, 40, 5, 42, 7, 100, 7], [0, -3], (q) => r.push(q)); // left of eastwards is north (-z)
    expect(r.length).toBe(1); expect(area2(r[0]) / 2).toBeCloseTo(100 * 3 + 40 * 5 + 2 * 6 + 58 * 7, 1); expect(r[0].length / 2).toBe(6);
  });
});

/** a flat made-up block: a main street, a side street over a canal, and a flyover */
function fakeContext(): BlockContext {
  const area = makeArea(10, 50, 0, 'DE'), frame = new Frame(area), key = frame.blockAt(0, 0), [bx, by] = keyTile(14, key), rect = frame.rect(14, bx, by), cx = (rect.x0 + rect.x1) / 2, cz = (rect.z0 + rect.z1) / 2, n = 97; let id = 0;
  const edge = (a: string, b: string, p: number[], o: Partial<RoadEdge> = {}): RoadEdge => { const pts = p.map((v, i) => v + (i % 2 ? cz : cx)), c = lengths(pts); return { id: `e${id++}`, seg: `s${id}`, a, b, pts, len: c[c.length - 1], kind: 'road', cls: 'residential', sub: '', osm: [], bridge: false, tunnel: false, covered: false, level: 0, oneway: 0, car: true, foot: true, bus: true, hw: 2.9, sl: 1.6, sr: 1.6, freeL: 30, freeR: 30, speed: 30, lanes: 2, ...o }; };
  const big = { cls: 'primary', hw: 6, sl: 3, sr: 3, name: 'Main' }, fly = { cls: 'trunk', hw: 5, sl: 0, sr: 0 }, up = { ...fly, bridge: true, level: 1 }, over = { bridge: true, level: 1 };
  const edges = [
    edge('w', 'o', [-600, 0, 0, 0], big), edge('o', 'e', [0, 0, 600, 0], big), edge('o', 'c1', [0, 0, 0, 185]), edge('c1', 'c2', [0, 185, 0, 219], over), edge('c2', 's', [0, 219, 0, 500]), edge('o', 'n', [0, 0, 60, -400]),
    edge('f0', 'f1', [300, -450, 300, -90], fly), edge('f1', 'f2', [300, -90, 300, 90], up), edge('f2', 'f3', [300, 90, 300, 195], fly),
  ];
  const canal: Feat = { id: 'w1', type: 3, parts: [box(cx - 900, cz + 190, cx + 900, cz + 214)], cls: 'canal', sub: 'canal', name: '', p: {}, tags: {} } as unknown as Feat;
  return { key, bx, by, rect, area, frame, left: false, buildings: [], parts: [], edges, connectors: new Map(), infra: [], landUse: [], land: [], landCover: [], water: [canal], places: [], sea: [], inland: [canal.parts], dem: { n, rect, land: new Float32Array(n * n).fill(3), water: new Float32Array(n * n).fill(1.5), pin: new Uint8Array(n * n), doubt: new Float32Array(n * n) }, y: () => 3, waterY: () => 1.5 };
}
describe('block', () => {
  const ctx = fakeContext(), B = buildBlockFrom(ctx);
  it('partitions every cell, kerbs and shores the right way round', () => {
    expect(badNumbers(B)).toEqual([]); expect(B.cells.length).toBe(16);
    for (const c of B.cells) { const r = checkCell(c); expect(Math.abs(r.area / r.want - 1)).toBeLessThan(1e-3); expect(r.down + r.range + r.twice).toBe(0); expect(r.none).toBeLessThan(4); expect(r.curbBad + r.shoreBad).toBe(0); }
    const area = (m: Mat) => B.cells.reduce((s, c) => { for (let i = c.ground.range[m]; i < c.ground.range[m + 1]; i += 3) { const [a, b, d] = [0, 1, 2].map((k) => c.ground.index[i + k] * 2), v = c.ground.v; s += Math.abs((v[b] - v[a]) * (v[d + 1] - v[a + 1]) - (v[b + 1] - v[a + 1]) * (v[d] - v[a])) / 2; } return s; }, 0);
    expect(area(Mat.Asphalt)).toBeGreaterThan(1200 * 12 + 460 * 10); expect(area(Mat.Sidewalk)).toBeGreaterThan(1200 * 5); expect(B.cells.some((c) => c.water.index.length)).toBe(true); expect(B.cells.some((c) => c.markKind.length)).toBe(true);
  });
  it('lifts the flyover clear of the street and joins all decks to the land', () => {
    const cx = (ctx.rect.x0 + ctx.rect.x1) / 2, cz = (ctx.rect.z0 + ctx.rect.z1) / 2, D = decksOf(ctx), r = checkBridges(B.bridges, ctx); expect(B.bridges.length).toBe(2); expect(r.steep).toEqual([]); expect(r.loose + r.buried).toBe(0);
    expect(D.y('e7', cx + 300, cz)! - 3).toBeGreaterThan(5); expect(D.y('e3', cx, cz + 202)!).toBeGreaterThan(3); expect(D.y('e0', cx - 100, cz)).toBeUndefined(); expect(B.bridges.filter((b) => b.overWater).length).toBe(1);
  });
  it('has networks that use the decks', () => { expect(B.nets.drive.a.length).toBeGreaterThan(3); expect(B.nets.walk.a.length).toBeGreaterThan(10); expect(Math.max(...B.nets.drive.v.filter((_, i) => i % 3 === 1))).toBeGreaterThan(8); });
});
