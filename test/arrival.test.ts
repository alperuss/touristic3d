import { describe, expect, it } from 'vitest';
import { Walk } from '../src/contracts';
import { append, outside, type WalkPath } from '../src/routing/walk';

const way = (...p: [number, number][]): WalkPath => { const w: WalkPath = { pts: [p[0][0], 0, p[0][1]], kinds: [], names: [], length: 0, time: 100, climb: 0 }; for (const [x, z] of p.slice(1)) append(w, x, 0, z, Walk.Path, 'aisle'); return w; };
/** a hall from x = 0 to 60, 40 m deep */
const hall = (x: number, y: number, z: number) => y < 30 && x > 0 && x < 60 && Math.abs(z) < 20;

describe('the end of a walk', () => {
  it('stays in front of the door when the mapped way goes on inside', () => {
    const w = way([-50, 0], [-20, 0], [10, 0], [30, 0]), o = outside(w, hall, 30, 0, true)!, x = o.pts[o.pts.length - 3];
    expect(x).toBeLessThan(-8); expect(x).toBeGreaterThan(-13); expect(o.kinds.length).toBe(o.pts.length / 3 - 1); expect(o.names.length).toBe(o.kinds.length); expect(o.length).toBeCloseTo(x + 50, 3); expect(o.time).toBeLessThan(100);
  });
  it('starts there as well', () => { const o = outside(way([30, 0], [10, 0], [-20, 0], [-50, 0]), hall, 30, 0, false)!; expect(o.pts[0]).toBeLessThan(-8); expect(o.pts[o.pts.length - 3]).toBe(-50); expect(o.kinds.length).toBe(o.pts.length / 3 - 1); });
  it('leaves other ways alone', () => {
    expect(outside(way([-50, 0], [-5, 0]), hall, 30, 0, true)).toBeNull(); // ends in the street
    expect(outside(way([-50, 0], [10, 0]), hall, 70, 0, true)).toBeNull(); // a gateway to a court behind
    expect(outside(way([5, 0], [30, 0]), hall, 30, 0, true)).toBeNull(); // all of it indoors
  });
});
