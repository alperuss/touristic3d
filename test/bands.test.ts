import { describe, expect, it } from 'vitest';
import { RailClass, RoadClass, Walk } from '../src/contracts';
import { overTracks } from '../src/geo/buildings';
import { buildWays, INK, plain, REACH, type WayInput } from '../src/model/land/bands';

const lines = (kind: number[], ...l: number[][]) => ({ kind: Uint8Array.from(kind), geo: Uint32Array.from([0, ...l.map((_, i) => l.slice(0, i + 1).reduce((s, p) => s + p.length / 3, 0))]), v: Float32Array.from(l.flat()) });
const input = (o: Partial<WayInput>): WayInput => ({ cx: 0, cz: 0, drive: { ...lines([]), half: new Float32Array() }, walk: lines([]), rail: { ...lines([]), under: new Uint8Array() }, ...o });
const east = [0, 0, 0, 50, 0, 0, 100, 0, 0];

describe('streets from above', () => {
  it('keeps the corners that matter', () => {
    expect(plain(east, 0, 3)).toEqual([0, 0, 0, 100, 0, 0]); expect(plain([0, 0, 0, 50, 0, 6, 100, 0, 0], 0, 3)).toHaveLength(9); expect(plain([0, 0, 0, 50, 4, 0, 100, 0, 0], 0, 3)).toHaveLength(9) /* a hump is a corner too */; expect(plain([1, 2, 3], 0, 1)).toEqual([]);
  });
  it('looks up, never down', () => {
    const m = buildWays(input({ drive: { ...lines([RoadClass.Residential, RoadClass.Primary], east, [0, 0, 0, 40, 0, 0, 60, 0, 35, 20, 0, 80]), half: Float32Array.of(3, 6) } }))!, at = (i: number) => [m.position[i * 3] + (m.normal[i * 4] / 127) * REACH * m.lens[i * 4], m.position[i * 3 + 2] + (m.normal[i * 4 + 2] / 127) * REACH * m.lens[i * 4]];
    for (let t = 0; t < m.index.length; t += 3) { const [a, b, c] = [at(m.index[t]), at(m.index[t + 1]), at(m.index[t + 2])]; expect((b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1])).toBeGreaterThan(0); }
  });
  it('sorts the main roads first and leaves tunnels out', () => {
    const m = buildWays(input({ drive: { ...lines([RoadClass.Service, RoadClass.Residential, RoadClass.Primary, RoadClass.Primary], east, east, east, east), half: Float32Array.of(2, 3, 6, 6), under: Uint8Array.of(0, 0, 0, 1) }, rail: { ...lines([RailClass.Subway, RailClass.Tram], east, east), under: Uint8Array.of(1, 0) } }))!;
    expect(m.cuts).toEqual([18, 30, 42]) /* edge and band of the main road and one tram line, then the street, then the lane */; expect(m.index).toHaveLength(42); expect([m.color[0], m.color[1], m.color[2]]).toEqual([INK.edgeMain >> 16, (INK.edgeMain >> 8) & 255, INK.edgeMain & 255]);
  });
  it('draws steps and pedestrian streets, but no pavements', () => { expect(buildWays(input({ walk: lines([Walk.Pedestrian], east) }))!.index).toHaveLength(12); expect(buildWays(input({ walk: lines([Walk.Sidewalk], east) }))).toBeNull(); expect(buildWays(input({}))).toBeNull(); });
});
describe('roofs over raised tracks', () => {
  const roof = [0, 0, 60, 0, 60, 8, 0, 8], flat = () => 3;
  it('stand above the train, however low the map lets them be guessed', () => { expect(overTracks(roof, [{ level: 1, pts: [-50, -3, 200, -3] }], flat)).toBeCloseTo(10.8); expect(overTracks(roof, [{ level: 2, pts: [-50, 12, 200, 12] }], flat)).toBeCloseTo(14.4); });
  it('are left alone beside tracks on the ground or far away', () => { expect(overTracks(roof, [{ level: 0, pts: [-50, -3, 200, -3] }, { level: 1, pts: [-50, 40, 200, 40] }], flat)).toBe(0); });
  it('measure from their own foot on a slope', () => { expect(overTracks(roof, [{ level: 1, pts: [55, -3, 58, -3] }], (x) => x / 20)).toBeCloseTo(2.75 + 5.6 + 5.2); });
});
