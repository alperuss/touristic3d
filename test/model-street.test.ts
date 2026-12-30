import { describe, expect, it } from 'vitest';
import { clearWays, clearings, inClearing } from '../src/model/street/ground';
import { metroLetter } from '../src/model/street/signs';
import { AREA, HOLE, SLOT, stopModel, type StopKind } from '../src/model/street/stopkit';
import { grove } from '../src/model/street/trees';
import { KIND, SHAPES, treeModel } from '../src/model/street/treekit';

const kinds: Record<string, StopKind> = {
  bus: { kind: 'bus', o: { shelter: true, bench: true, dir: 1, variant: 0 } }, pole: { kind: 'bus', o: { shelter: false, bench: false, dir: -1, variant: 0 } },
  tram: { kind: 'platform', o: { length: 34, width: 3, drop: 0.3, canopy: 0, tram: true, gap: 1.1 } }, rail: { kind: 'platform', o: { length: 120, width: 4.4, drop: 1, canopy: 60, tram: false, gap: 1.2, legs: 6, open: [20] } },
  ferry: { kind: 'ferry', land: [-3.7, 0.8, -16], gap: 1.1 }, metro: { kind: 'metro', o: { lift: true, slope: [0.02, -0.01] } }, totem: { kind: 'metro', o: { lift: false, slope: [0, 0], totem: true } }, taxi: { kind: 'taxi', dir: 1 },
};
const each = (m: ReturnType<typeof stopModel>, f: (x: number, y: number, z: number) => void) => { for (const a of [m.solid, m.clear, m.signs]) if (a) for (let i = 0; i < a.position.length; i += 3) f(a.position[i], a.position[i + 1], a.position[i + 2]); };

describe('stops of the model look', () => {
  it('are small, finite and lighter from afar', () => { for (const [k, q] of Object.entries(kinds)) { const n = stopModel(q, false), m = stopModel(q, true); expect(n.tris, k).toBeLessThan(k === 'rail' ? 2600 : 1050); expect(m.tris, k).toBeLessThanOrEqual(n.tris); each(n, (x, y, z) => expect(Number.isFinite(x + y + z), k).toBe(true)); } });
  it('leave the person who waits and the vehicle at the edge alone', () => {
    for (const [k, q] of Object.entries(kinds)) for (const a of [stopModel(q, false).solid, stopModel(q, false).clear]) { if (!a) continue; const P = a.position, I = a.index;
      for (let t = 0; t < I.length; t += 3) { const c = [0, 1, 2].map((j) => [0, 1, 2].reduce((s, v) => s + P[I[t + v] * 3 + j] / 3, 0)); expect(Math.hypot(c[0], c[2]) < 0.35 && c[1] > 0.1 && c[1] < 1.9, `${k} stands in the way at ${c.map((v) => v.toFixed(2))}`).toBe(false); if (q.kind === 'platform') expect(c[1] > 0.1 && c[1] < 3.3 && c[2] < -q.o.gap - 0.02, `${k} reaches over the edge`).toBe(false); } }
  });
  it('metro stairs stay inside the hole in the ground until they are under it', () => { const p = stopModel(kinds.metro, false).solid.position; for (let i = 0; i < p.length; i += 3) if (p[i + 1] < -0.8) { expect(Math.abs(p[i])).toBeLessThan(HOLE[0] + 0.01); expect(-p[i + 2]).toBeGreaterThan(HOLE[1] - 0.05); } });
  it('signs name one of the areas of the slot at each corner', () => { for (const q of Object.values(kinds)) { const s = stopModel(q, false).signs!; expect(s.position.length % 12).toBe(0); for (let i = 0; i < s.position.length / 3; i++) expect(AREA[s.color[i * 4] as 0]).toBeDefined(); } for (const [x, y, w, h] of Object.values(AREA)) expect(x + w <= SLOT[0] && y + h <= SLOT[1]).toBe(true); });
  it('light falls where the people stand', () => { const l = stopModel(kinds.tram, false).lights; expect(l.length % 5).toBe(0); let best = 9; for (let i = 0; i < l.length; i += 5) if (l[i + 3] < 3) best = Math.min(best, Math.hypot(l[i], l[i + 2])); expect(best).toBeLessThan(2.6); });
  it('letter of the metro follows the word of the country', () => { expect([metroLetter('U-Bahn'), metroLetter('T-bane'), metroLetter('Tunnelbana'), metroLetter('Metro'), metroLetter('Subway'), metroLetter('地下鉄')]).toEqual(['U', 'T', 'T', 'M', 'M', 'M']); });
});

describe('trees of the model look', () => {
  it('every kind of tree has a light model', () => { for (const k of Object.values(KIND)) expect(k.shape).toBeLessThan(SHAPES); for (let s = 0; s < SHAPES; s++) { const n = treeModel(s, false).triangles, f = treeModel(s, true).triangles; expect(n).toBeLessThan(145); expect(f).toBeLessThan(n + 1); } });
  it('woods are thinned out, avenues are not', () => {
    const wood: number[] = [], row: number[] = []; for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) wood.push(i * 2.5 - 50, 0, j * 2.5 - 50, 8, 0, 0); for (let i = 0; i < 20; i++) row.push(i * 8 - 80, 0, 3, 8, 0, 0);
    expect(grove(new Float32Array(wood), 0, 0, 200, 200).n).toBeLessThan(330); expect(grove(new Float32Array(row), 0, 0, 200, 200).n).toBe(20);
  });
});

it('the way of the traveller is kept clear', () => { const v = clearings.version; clearWays([[0, 0, 0, 0, 0, -10]]); expect(clearings.version).toBe(v + 1); expect(clearings.way.some((q) => inClearing(q, 0.4, -5))).toBe(true); expect(clearings.way.some((q) => inClearing(q, 3, -5))).toBe(false); clearWays([]); });
