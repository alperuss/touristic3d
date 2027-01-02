import { describe, expect, it } from 'vitest';
import { inland, there } from '../src/model/houses/edge';

describe('the border of the loaded city', () => {
  const has = (x: number, y: number) => x >= 0 && x < 8 && y >= 0 && y < 8 && !(x === 5 && y === 5);
  it('is half a cell away from the outermost cells and far from the middle', () => {
    expect(inland(has, 0, 3)).toBe(0.5); expect(inland(has, 0, 0)).toBe(0.5); expect(inland(has, 1, 3)).toBe(1.5); expect(inland(has, 2, 2)).toBe(2.5);
  });
  it('also runs around a gap, and is nearer across a side than across a corner', () => { expect(inland(has, 5, 4)).toBe(0.5); expect(inland(has, 4, 4)).toBeCloseTo(Math.SQRT1_2); expect(inland(has, 3, 4)).toBeCloseTo(Math.hypot(1.5, 0.5)); });
  it('does not run through the city while the ground of a cell is exchanged', () => {
    const away = new Map<number, number>(); expect(there([1, 2, 3], [], away, 0.1).size).toBe(3); expect([...there([1, 3], [1, 2, 3], away, 0.1)].sort()).toEqual([1, 2, 3]); there([1, 2, 3], [1, 2, 3], away, 0.1); expect(away.size).toBe(0);
    let n = 0; while (there([1, 3], [1, 2, 3], away, 0.1).has(2)) n++; expect(n).toBeGreaterThan(4); expect(n).toBeLessThan(9); expect(away.size).toBe(0);
  });
});
