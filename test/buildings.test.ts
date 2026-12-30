/** Buildings: generator on a hand-made block, and the meshes of a cell in all three levels of detail. */
import { describe, expect, it } from 'vitest';
import { BFlag, Edge, GRID, Roof } from '../src/contracts';
import { styleFor } from '../src/core/style';
import { buildBuildings, cellRects } from '../src/geo/buildings';
import type { BlockContext } from '../src/geo/context';
import { Frame, makeArea } from '../src/geo/frame';
import type { Feat } from '../src/geo/tiles';
import { buildCell, type CellIn } from '../src/world/buildings/geometry';
import { buildLevels } from '../src/world/buildings/twins';

type P = Record<string, string | number | boolean>;
const area = makeArea(10.179, 49.377, 0, 'DE', 'test'), frame = new Frame(area), key = frame.blockAt(0, 0), [bx, by] = frame.tileAt(14, 0, 0), rect = frame.rect(14, bx, by), X = (rect.x0 + rect.x1) / 2 + 60, Z = (rect.z0 + rect.z1) / 2 + 60, style = styleFor('DE', 49.377, 10.179);
const feat = (id: string, p: P, ring: number[]): Feat => ({ id, layer: 'building', sub: '', cls: '', type: 3, parts: [ring], p: { id, ...p }, json: () => undefined, tags: {} });
const box = (x: number, z: number, w: number, d: number) => [x, z, x + w, z, x + w, z + d, x, z + d].map((v, i) => v + (i % 2 ? Z : X));
const item = (id: string, p: P, r: number[]) => ({ f: feat(id, p, r), rings: [r] });
function block(buildings: ReturnType<typeof item>[], parts: ReturnType<typeof item>[] = []): BlockContext {
  const n = 97; return { key, bx, by, rect, area, frame, left: false, buildings, parts, edges: [], connectors: new Map(), infra: [], landUse: [], land: [], landCover: [], water: [], places: [], sea: [], inland: [], dem: { n, land: new Float32Array(n * n), water: new Float32Array(n * n) } as BlockContext['dem'], y: () => 0, waterY: () => -5 };
}
function all(ctx: BlockContext) {
  const out: { id: string; flags: number; edges: number[]; nums: number[]; x: number[] }[] = [];
  for (const [k, b] of buildBuildings(ctx, style).cells) for (let i = 0; i < b.n; i++) { const c = cellRects(ctx).find((r) => r.key === k)!, v0 = b.ringV[b.ring[i]], v1 = b.ringV[b.ring[i] + 1]; out.push({ id: b.id[i], flags: b.flags[i], edges: [...b.edge.subarray(v0, v1)], nums: [b.groundMin[i], b.groundMax[i], b.height[i], b.minHeight[i], b.roofHeight[i], b.axis[i], ...b.v.subarray(v0 * 2, v1 * 2)], x: [...b.v.subarray(v0 * 2, v1 * 2)].filter((_, j) => j % 2 === 0).map((v) => v + c.cx - X) }); }
  return out;
}

describe('building generator', () => {
  it('gives finite numbers to outlines that are replaced by their parts', () => {
    const o = all(block([item('A', { has_parts: true }, box(0, 0, 30, 20))], [item('A1', { building_id: 'A', height: 30 }, box(0, 0, 15, 20)), item('A2', { building_id: 'A', height: 12, roof_shape: 'gabled' }, box(15, 0, 15, 20))]));
    expect(o.filter((b) => b.flags & BFlag.Hidden).length).toBe(1); expect(o.length).toBe(3); for (const b of o) for (const v of b.nums) expect(Number.isFinite(v)).toBe(true);
  });
  it('blinds the wall between neighbours, on both sides', () => {
    const o = all(block([item('A', { height: 12 }, box(0, 0, 12, 14)), item('B', { height: 12 }, box(12, 0, 12, 14))])); for (const b of o) expect(b.edges.filter((e) => e & Edge.Party).length).toBe(1);
  });
  it('keeps one facade where two volumes share a front, and moves the other one behind it', () => {
    const o = all(block([item('A', { has_parts: true }, box(0, 0, 40, 20))], [item('low', { building_id: 'A', height: 10 }, box(0, 0, 40, 20)), item('high', { building_id: 'A', height: 40 }, box(0, 0, 16, 20))])).filter((b) => !(b.flags & BFlag.Hidden));
    const high = o.find((b) => b.nums[2] > 30)!, low = o.find((b) => b.nums[2] < 15)!; expect(high.edges.some((e) => e & Edge.Party)).toBe(false); expect(low.edges.some((e) => e & Edge.Party)).toBe(true); expect(Math.min(...low.x) - Math.min(...high.x)).toBeGreaterThan(0.05);
  });
});

/** one free-standing 12 x 9 m house in a 100 m cell */
function house(o: { roof: Roof; v?: number[]; edge?: number[]; flags?: number; h?: number }): CellIn {
  const V = o.v ?? [-6, -4.5, 6, -4.5, 6, 4.5, -6, 4.5], f = (v: number) => new Float32Array([v]), u8 = (...v: number[]) => new Uint8Array(v);
  return { w: 100, d: 100, height: new Float32Array((GRID + 1) ** 2), b: { n: 1, ring: new Uint32Array([0, 1]), ringV: new Uint32Array([0, V.length / 2]), v: new Float32Array(V), edge: u8(...(o.edge ?? [Edge.Street | Edge.Main, ...V.slice(2).map(() => 0)]).slice(0, V.length / 2)), groundMin: f(0), groundMax: f(0), height: f(o.h ?? 11), minHeight: f(0), roofHeight: f(o.roof === Roof.Flat ? 0 : 3.5), type: u8(1), roof: u8(o.roof), flags: u8(o.flags ?? 0), floors: u8(3), axis: f(Math.PI / 2), color: u8(0xea, 0xd9, 0xbf), roofColor: u8(0xb5, 0x57, 0x3a), seed: new Uint16Array([77]) } };
}
describe('building meshes', () => {
  const opts = (lod: number) => ({ lod, style, country: 'DE', words: 16 });
  /** m2 of roof material seen from above */
  const roofArea = (c: CellIn, lod: number) => { const s = buildCell(c, opts(lod)).shell; let a = 0; for (let i = 0; i < s.idx.length; i += 3) { const [p, q, r] = [s.idx[i], s.idx[i + 1], s.idx[i + 2]]; if (s.dat[p * 8] >>> 24 < 16) continue; const P = (v: number, k: number) => s.pos[v * 3 + k]; a += Math.max(0, ((P(q, 2) - P(p, 2)) * (P(r, 0) - P(p, 0)) - (P(q, 0) - P(p, 0)) * (P(r, 2) - P(p, 2))) / 2); } return a; };
  it.each([[Roof.Gabled], [Roof.Hipped], [Roof.Flat], [Roof.Pyramidal]])('roof %i covers the house in roof material at every lod, party walls or not', (roof) => {
    for (const edge of [undefined, [1, 2, 0, 2]]) for (const lod of [0, 1, 2]) expect(roofArea(house({ roof, edge }), lod)).toBeGreaterThan(roof === Roof.Flat ? 85 : 104);
  });
  it('an L-shaped gabled house keeps its tiles next to every gable', () => {
    const v = [-8, -5, 8, -5, 8, 3, 0, 3, 0, 9, -8, 9]; for (const lod of [0, 1, 2]) for (const edge of [undefined, [1, 2, 0, 0, 2, 0]]) expect(roofArea(house({ roof: Roof.Gabled, v, edge }), lod)).toBeGreaterThan(170);
  });
  it('has no NaN, delivers relief only near the camera and draws nothing for hidden buildings', () => {
    for (const lod of [0, 1, 2]) { const o = buildCell(house({ roof: Roof.Gabled }), opts(lod)); expect(o.shell.pos.every(Number.isFinite)).toBe(true); expect(!!o.kit?.n).toBe(lod === 0); }
    expect(buildCell(house({ roof: Roof.Gabled, flags: BFlag.Hidden }), opts(0)).shell.idx.length).toBe(0);
  });
  it('gets simpler with the distance without losing its walls', () => {
    const o = buildLevels(house({ roof: Roof.Gabled }), opts(1)), c = o.cuts!, p = o.shell.pos, top = (a: number, b: number) => { let h = -Infinity, w = 0; for (let i = a; i < b; i++) { const v = o.shell.idx[i] * 3; h = Math.max(h, p[v + 1]); w = Math.max(w, Math.abs(p[v])); } return [h, w]; }; expect(c.length).toBe(4); expect(c[1]).toBe(buildCell(house({ roof: Roof.Gabled }), opts(1)).shell.idx.length);
    for (const k of [1, 2]) { expect(c[k + 1] - c[k]).toBeGreaterThan(0); expect(c[k + 1] - c[k]).toBeLessThanOrEqual(c[k] - c[k - 1]); const [h, w] = top(c[k], c[k + 1]), [H, W] = top(0, c[1]); expect(Math.abs(h - H)).toBeLessThan(2); expect(Math.abs(w - W)).toBeLessThan(2); }
  });
});
