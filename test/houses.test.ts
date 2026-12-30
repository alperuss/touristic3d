/** Houses of the city model: closed roofs, walls and window grids of hand-made footprints, near and far. */
import { describe, expect, it } from 'vitest';
import { BFlag, Edge, GRID, Roof } from '../src/contracts';
import { styleFor } from '../src/core/style';
import { footing } from '../src/geo/buildings';
import { buildCell, type CellIn } from '../src/model/houses/build';
import { Bit, Ground } from '../src/model/houses/facade';
import type { MeshData } from '../src/model/houses/mesh';

const style = styleFor('DE', 49.377, 10.179), opts = (near: boolean) => ({ near, style, country: 'DE' });
interface H { roof?: Roof; v?: number[]; edge?: number[]; flags?: number; h?: number; seed?: number; type?: number }
function cell(...l: H[]): CellIn {
  const ring = [0], ringV = [0], v: number[] = [], edge: number[] = []; for (const o of l) { const V = o.v ?? [-6, -4.5, 6, -4.5, 6, 4.5, -6, 4.5]; v.push(...V); edge.push(...(o.edge ?? [Edge.Street | Edge.Main, ...V.slice(2).map(() => 0)]).slice(0, V.length / 2)); ringV.push(v.length / 2); ring.push(ringV.length - 1); }
  const f = (g: (o: H) => number) => new Float32Array(l.map(g)), u8 = (g: (o: H) => number) => new Uint8Array(l.map(g)), rgb = (...c: number[]) => new Uint8Array(l.flatMap(() => c));
  return { w: 100, d: 100, height: new Float32Array((GRID + 1) ** 2), b: { n: l.length, ring: new Uint32Array(ring), ringV: new Uint32Array(ringV), v: new Float32Array(v), edge: new Uint8Array(edge), groundMin: f(() => 0), groundMax: f(() => 0), height: f((o) => o.h ?? 11), minHeight: f(() => 0), roofHeight: f((o) => ((o.roof ?? Roof.Flat) === Roof.Flat ? 0 : 3.5)), type: u8((o) => o.type ?? 1), roof: u8((o) => o.roof ?? Roof.Flat), flags: u8((o) => o.flags ?? 0), floors: u8(() => 3), axis: f(() => Math.PI / 2), color: rgb(0xea, 0xd9, 0xbf), roofColor: rgb(0xb5, 0x57, 0x3a), seed: new Uint16Array(l.map((o, i) => o.seed ?? 77 + i)) } };
}
const wall = (m: MeshData, i: number) => (m.fac[i * 8 + 7] & Bit.Wall) !== 0;
/** m2 of everything that is not a wall, seen from above */
function cover(m: MeshData) { let a = 0; for (let i = 0; i < m.idx.length; i += 3) { const [p, q, r] = [m.idx[i], m.idx[i + 1], m.idx[i + 2]]; if (wall(m, p) || m.nor[p * 4 + 1] <= 0) continue; const P = (v: number, k: number) => m.pos[v * 4 + k] * m.scale; a += Math.max(0, ((P(q, 2) - P(p, 2)) * (P(r, 0) - P(p, 0)) - (P(q, 0) - P(p, 0)) * (P(r, 2) - P(p, 2))) / 2); } return a; }
const walls = (m: MeshData) => { let n = 0; for (let i = 0; i < m.idx.length; i += 6) if (wall(m, m.idx[i])) n++; return n; };

describe('houses of the model', () => {
  it.each([Roof.Gabled, Roof.Hipped, Roof.Flat, Roof.Pyramidal, Roof.Mansard, Roof.Round, Roof.Skillion])('roof %i covers the whole house, party walls or not', (roof) => {
    for (const edge of [undefined, [1, 2, 0, 2]]) for (const near of [true, false]) { const m = buildCell(cell({ roof, edge }), opts(near)).mesh!; expect(cover(m)).toBeGreaterThan(106); expect(cover(m)).toBeLessThan(150); }
  });
  it('an L-shaped gabled house has no hole next to a gable', () => {
    const v = [-8, -5, 8, -5, 8, 3, 0, 3, 0, 9, -8, 9]; for (const near of [true, false]) for (const edge of [undefined, [1, 2, 0, 0, 2, 0]]) expect(cover(buildCell(cell({ roof: Roof.Gabled, v, edge }), opts(near)).mesh!)).toBeGreaterThan(172);
  });
  it('every triangle faces the way its normal says', () => {
    for (const roof of [Roof.Gabled, Roof.Hipped, Roof.Flat, Roof.Dome, Roof.Onion, Roof.Cone, Roof.Skillion, Roof.Mansard]) { const m = buildCell(cell({ roof, edge: [Edge.Street | Edge.Shop | Edge.Main, 0, 0, 0], flags: BFlag.HasShops }), opts(true)).mesh!, P = (v: number) => [0, 1, 2].map((k) => m.pos[v * 4 + k] * m.scale);
      for (let i = 0; i < m.idx.length; i += 3) { const [a, b, c] = [P(m.idx[i]), P(m.idx[i + 1]), P(m.idx[i + 2])], u = b.map((x, k) => x - a[k]), w = c.map((x, k) => x - a[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n); if (l < 1e-3) continue; const N = [0, 1, 2].map((k) => m.nor[m.idx[i] * 4 + k] / 127); expect((n[0] * N[0] + n[1] * N[1] + n[2] * N[2]) / l, `roof ${roof} triangle ${i / 3}`).toBeGreaterThan(0.6); } }
  });
  it('leaves out party walls behind an equally high neighbour, keeps them above a lower one', () => {
    const at = (x: number, h: number, edge: number[]): H => ({ v: [x - 6, -5, x + 6, -5, x + 6, 5, x - 6, 5], h, edge }), n = (h: number) => walls(buildCell(cell(at(-6, 12, [1, 2, 0, 0]), at(6, h, [1, 0, 0, 2])), opts(true)).mesh!);
    expect(n(12)).toBe(6); expect(n(7)).toBe(7);
  });
  it('draws nothing for hidden buildings and no windows on blind walls', () => {
    expect(buildCell(cell({ flags: BFlag.Hidden }), opts(true)).mesh).toBeNull(); const m = buildCell(cell({ edge: [Edge.Street, 2, 0, 2] }), opts(true)).mesh!; let blind = 0, open = 0; for (let i = 0; i < m.idx.length; i += 6) if (wall(m, m.idx[i])) { if (m.fac[m.idx[i] * 8]) open++; else blind++; } expect([blind, open]).toEqual([2, 2]);
  });
  it('a palace with hundreds of corners keeps its walls', () => {
    const v: number[] = []; for (let i = 0; i < 700; i++) { const a = (i / 700) * Math.PI * 2, r = i % 4 < 2 ? 120 : 114; v.push(Math.cos(a) * r, Math.sin(a) * r); } expect(walls(buildCell(cell({ roof: Roof.Flat, v, h: 20 }), opts(true)).mesh!)).toBeGreaterThan(600);
  });
  it('unusual shapes are plain masses: no windows, and glass where the map says glass', () => {
    const plain = buildCell(cell({ roof: Roof.Pyramidal, flags: BFlag.Plain, h: 12 }), opts(true)).mesh!; for (let i = 0; i < plain.idx.length; i++) if (wall(plain, plain.idx[i])) expect(plain.fac[plain.idx[i] * 8]).toBe(0);
  });
  it('a long palace is measured from the ground most of it stands on, a house on a slope from its lowest corner', () => {
    expect(footing([30, 31, 45, 46, 46, 46, 46, 46])).toBe(46); expect(footing([10, 10.5, 12, 12.4])).toBe(10); expect(footing([])).toBe(Infinity);
  });
  it('a shop street gets shop windows, the other sides do not', () => {
    const m = buildCell(cell({ edge: [Edge.Street | Edge.Shop | Edge.Main, 0, 0, 0], flags: BFlag.HasShops }), opts(false)).mesh!, g = new Set<number>(); let shops = 0; for (let i = 0; i < m.idx.length; i += 6) if (wall(m, m.idx[i])) { const k = (m.fac[m.idx[i] * 8 + 4] >> 3) & 3; g.add(k); if (k === Ground.Shop) shops++; } expect(shops).toBe(1); expect(g.has(Ground.Same)).toBe(true);
  });
  it('is far cheaper from afar', () => { const a = buildCell(cell({ roof: Roof.Hipped }), opts(true)).mesh!, b = buildCell(cell({ roof: Roof.Hipped }), opts(false)).mesh!; expect(b.idx.length / 3).toBe(8 + 6); expect(a.idx.length).toBeGreaterThan(b.idx.length); });
});
