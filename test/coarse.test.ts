import { describe, expect, it } from 'vitest';
import { coarse, pieces, stack, weld } from '../src/world/coarse';
import { treeInstances, TREE_VARIANTS } from '../src/world/props/treegen';

/** axis-aligned boxes, eight corners each */
function boxes(list: [x: number, y: number, z: number, w: number, h: number, d: number][]) {
  const position: number[] = [], index: number[] = [], F = [0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3];
  for (const [x, y, z, w, h, d] of list) { const v = position.length / 3; for (let i = 0; i < 8; i++) position.push(x + (i & 1 ? w : 0), y + (i & 2 ? h : 0), z + (i & 4 ? d : 0)); index.push(...F.map((i) => i + v)); } return { position, index };
}

describe('coarse twins of meshes', () => {
  it('keeps the house and drops the chimney pot', () => {
    const m = { ...boxes([[0, 0, 0, 12, 9, 10], [3.1, 9.1, 3.1, 0.3, 0.5, 0.3]]), tag: () => 0 }, far = coarse(m, 1); expect(far.length / 3).toBe(12); expect(Math.max(...far)).toBeLessThan(8); // only corners of the house
    expect(coarse(m, 0.05).length).toBe(m.index.length);
  });
  it('never melts two materials into one', () => {
    const m = boxes([[0, 0, 0, 5, 5, 5], [0.01, 0.01, 0.01, 5, 5, 5]]); expect(coarse({ ...m, tag: () => 0 }, 1).length).toBeGreaterThan(0);
    const far = coarse({ ...m, tag: (v) => (v < 8 ? 1 : 2) }, 1); for (let i = 0; i < far.length; i += 3) expect(new Set([far[i] < 8, far[i + 1] < 8, far[i + 2] < 8]).size).toBe(1); expect(far.length).toBe(m.index.length);
  });
  it('welds equal corners only', () => {
    const P = [0, 1, 2, 1, 2, 3], w = weld(P.length, [0, 1, 2, 3, 4, 5], 1, (v, o) => { o[0] = P[v]; }); expect([...w.from]).toEqual([0, 1, 2, 5]); expect([...w.index]).toEqual([0, 1, 2, 1, 2, 3]);
  });
  it('stacks levels and cuts a wide mesh into squares without losing a triangle', () => {
    const s = stack([[0, 1, 2, 3, 4, 5], [0, 1, 2]], 6); expect(s.cuts).toEqual([0, 6, 9]); expect(s.index).toBeInstanceOf(Uint16Array); expect(stack([[0, 1, 2]], 70000).index).toBeInstanceOf(Uint32Array);
    const list = Array.from({ length: 64 }, (_, i) => [(i % 8) * 100, 0, Math.floor(i / 8) * 100, 6, 6, 6] as [number, number, number, number, number, number]), m = { ...boxes(list), tag: () => 0 }, p = pieces(m, 200, 0, [1, 20]);
    expect(p.length).toBeGreaterThan(8); expect(p.reduce((n, q) => n + q.cuts[1], 0)).toBe(m.index.length); for (const q of p) { expect(q.cuts[2] - q.cuts[1]).toBeLessThanOrEqual(q.cuts[1]); expect(q.cuts[3]).toBe(q.cuts[2]); expect(q.box[3] - q.box[0]).toBeLessThan(260); }
  });
});

describe('tree shapes', () => {
  it('small devices draw fewer shapes of the same trees', () => {
    const n = 60, t = new Float32Array(n * 6); for (let i = 0; i < n; i++) t.set([i * 7, 2, i * 3, 6 + (i % 9), i % 3, i], i * 6);
    const all = treeInstances(t, 0, 0), few = treeInstances(t, 0, 0, 2), shapes = (o: typeof all) => new Set([...o.key].map((k) => k % TREE_VARIANTS)); expect(shapes(all).size).toBe(4); expect([...shapes(few)].sort()).toEqual([0, 2]);
    for (let i = 0; i < n; i++) { expect(Math.floor(few.key[i] / TREE_VARIANTS)).toBe(Math.floor(all.key[i] / TREE_VARIANTS)); expect(few.far[i * 4 + 1]).toBeCloseTo(all.far[i * 4 + 1], 3); }
  });
});
