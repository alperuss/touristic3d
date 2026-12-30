import { describe, expect, it } from 'vitest';
import { BFlag, type CellData } from '../src/contracts';
import { Obstacles } from '../src/world/obstacles';

/** squares around the middle of a cell of 200 m: [half side, bottom, top, seed] */
function cell(list: [number, number, number, number][]): CellData {
  const n = list.length, f = (k: number) => Float32Array.from(list.map((l) => l[k]));
  return { key: 1, cx: 0, cz: 0, w: 200, d: 200, trees: new Float32Array(0), buildings: { n, ring: Uint32Array.from({ length: n + 1 }, (_, i) => i), ringV: Uint32Array.from({ length: n + 1 }, (_, i) => i * 4), v: Float32Array.from(list.flatMap(([r]) => [-r, -r, r, -r, r, r, -r, r])), groundMin: new Float32Array(n), height: f(2), minHeight: f(1), flags: new Uint8Array(n).fill(BFlag.Part), seed: Uint32Array.from(list.map((l) => l[3])) } } as unknown as CellData;
}

describe('walls of stacked buildings', () => {
  const o = new Obstacles(); o.add(cell([[10, 120, 150, 1], [15, 40, 60, 2], [40, 0, 21, 3]])); // the map lists the top of the tower first
  it('finds the part at the height that is asked for', () => {
    expect(o.at(0, 0, 1, 2.2)).toMatchObject({ i: 2, base: 0, top: 21 }); expect(o.at(0, 0, 50)?.i).toBe(1); expect(o.at(0, 0, 130)?.i).toBe(0); expect(o.at(0, 0, 80)).toBeNull(); expect(o.at(60, 0, 1)).toBeNull();
    expect(o.at(0, 0, 19, 30)?.i).not.toBe(0);
  });
  it('takes the lowest part when no height is given', () => { expect(o.at(0, 0)?.i).toBe(2); expect(o.at(60, 0)).toBeNull(); });
  it('knows the top of the tower over a hall', () => { expect(o.topAt(0, 0)).toBe(150); expect(o.topAt(30, 0)).toBe(21); expect(o.topAt(60, 0)).toBe(-Infinity); });
  it('stops a view at the wall of the hall below the tower', () => { expect(o.clear01(60, 2, 0, 0, 2, 0)).toBeLessThan(0.36); expect(o.clear01(60, 90, 0, -60, 90, 0)).toBe(1); });
});
