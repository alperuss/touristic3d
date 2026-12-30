import { describe, expect, it } from 'vitest';
import { rounded } from '../src/app/overlay';

describe('the dotted way', () => {
  const len = (p: number[]) => { let s = 0; for (let i = 3; i < p.length; i += 3) s += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); return s; };
  it('goes round a corner and keeps its ends', () => {
    const p = rounded([0, 0, 0, 10, 0, 0, 10, 1, 10]); expect(p.slice(0, 3)).toEqual([0, 0, 0]); expect(p.slice(-3)).toEqual([10, 1, 10]); expect(p.length).toBe(15); expect(len(p)).toBeLessThan(20.1); expect(len(p)).toBeGreaterThan(18.8);
  });
  it('leaves a straight way and tiny steps as they are, and never overshoots a short piece', () => {
    const line = [0, 0, 0, 5, 0, 0, 9, 0, 0.1]; expect(rounded(line)).toEqual(line); const tiny = [0, 0, 0, 0.2, 0, 0, 0.2, 0, 5]; expect(rounded(tiny)).toEqual(tiny);
    const zig = rounded([0, 0, 0, 1, 0, 0, 1, 0, 1, 2, 0, 1]); for (let i = 3; i < zig.length; i += 3) expect(zig[i] + zig[i + 2]).toBeGreaterThanOrEqual(zig[i - 3] + zig[i - 1] - 1e-9);
  });
});
