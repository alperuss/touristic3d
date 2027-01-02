import { bySquare, ROW, round, stretch } from '../src/model/land/ranges';
import { describe, expect, it } from 'vitest';
import earcut from 'earcut';
import { DataUtils } from 'three';
import { synthCell } from '../dev/ground-synth';
import { CELL_Z, GRID, Mat, type BridgeDef } from '../src/contracts';
import { makeArea, Frame, keyTile, tileKey } from '../src/geo/frame';
import { superOf } from '../src/model/land/bridge';
import { thin, type Station } from '../src/model/land/stations';
import { buildCell, buildSheet, single } from '../src/model/land/cell';
import { Decks } from '../src/model/land/family';
import { icy, snowLine } from '../src/geo/dem';
import { FarLand } from '../src/model/land/far';
import { lookOf } from '../src/model/land/palette';
import { partition } from '../src/model/land/partition';
import { half, Pen, type LandMesh } from '../src/model/land/pen';
import { cellInput, type BlockInput } from '../src/model/land/surface';

const look = lookOf('TR', 41, 29), area = (m: LandMesh, up = 0.3) => { let s = 0; const P = m.position, I = m.index; for (let i = 0; i < I.length; i += 3) { const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], y = (P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]); if (m.normal[I[i] * 4 + 1] > up * 127) s += y / 2; } return s; };
describe('pen', () => {
  it('writes the half floats three.js reads', () => { for (const v of [0, 0.01, 0.12, 1, 2.5, 13.7, 60, 98]) expect(half(v)).toBe(DataUtils.toHalfFloat(v)); });
  it('keeps the distance to the lines of a face', () => { const p = new Pen(); p.face([[0, 0, 0], [0, 0, 2], [3, 0, 2], [3, 0, 0]], 1); const m = p.done(), e = Array.from({ length: 4 }, (_, i) => DataUtils.fromHalfFloat(m.aE[i * 4])); expect(e).toEqual([0, 0, 3, 3]); expect(m.normal[1]).toBe(127); expect(m.index).toBeInstanceOf(Uint16Array); });
});
describe('ground of a cell', () => {
  const c = cellInput(synthCell(1)), whole = (() => { const { v, index } = c.ground; let s = 0; for (let i = 0; i < index.length; i += 3) { const [a, b, e] = [index[i] * 2, index[i + 1] * 2, index[i + 2] * 2]; s += Math.abs((v[b] - v[a]) * (v[e + 1] - v[a + 1]) - (v[b + 1] - v[a + 1]) * (v[e] - v[a])) / 2; } return s; })();
  it('covers the land once, however plain', () => {
    const p = partition(c, 0.1, 0, 0.4), sum = p.list.reduce((s, r) => s + r.area, 0); expect(Math.abs(sum - whole) / whole).toBeLessThan(0.01);
    const near = area(buildCell(c, look, 0).ground) - 0 /* the sheet below lies there a second time */; expect(near).toBeGreaterThan(whole * 1.4); expect(near).toBeLessThan(whole * 2.15);
  });
  it('needs far fewer triangles with every level', () => { const n = [0, 1, 2].map((l) => buildCell(c, look, l).ground.index.length / 3); expect(n[1]).toBeLessThan(n[0] * 0.6); expect(n[2]).toBeLessThanOrEqual(n[1]); });
  it('borders of two areas share their corners', () => {
    // a round lawn in a square: both sides must straighten the circle in the same way
    const n = 96, v = [-100, -100, 100, -100, 100, 100, -100, 100], hole: number[] = []; for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; v.push(Math.cos(a) * 60, Math.sin(a) * 60); hole.push(4 + i); } v.push(0, 0);
    const out = earcut(v.slice(0, -2), [4]), disc = hole.flatMap((h, i) => [h, hole[(i + 1) % n], v.length / 2 - 1]), range = new Uint32Array(Mat.Count + 1).fill(out.length); range[0] = 0; for (let m = Mat.Grass + 1; m <= Mat.Count; m++) range[m] = out.length + disc.length;
    const p = partition({ ...c, w: 200, d: 200, ground: { v: Float32Array.from(v), index: Uint32Array.from([...out, ...disc]), range } }, 0.5), [base, lawn] = [Mat.Base, Mat.Grass].map((m) => p.list.find((r) => r.mat === m)!), round = base.ids.find((q) => q.length > 4)!; expect(lawn.ids[0].length).toBeLessThan(40); expect(lawn.ids[0].length).toBeGreaterThan(12); expect([...round].sort()).toEqual([...lawn.ids[0]].sort());
  });
  it('a cell without streets is a sheet', () => { const s = buildSheet(c.height, c.w, c.d, look); expect(Math.abs(area(s.ground) - c.w * c.d)).toBeLessThan(c.w * c.d * 0.02); expect(s.ground.index.length / 3).toBeLessThan(1400); });
});
describe('far land', () => {
  const A = makeArea(9, 46, 100, 'CH'), F = new Frame(A), land = new FarLand(A, lookOf('CH', 46, 9)), at = (z: number) => { const [x, y] = F.tileAt(z, 0, 0); return [x, y]; };
  const put = (z: number, f: (x: number, y: number) => number) => { const [x, y] = at(z); for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) (land as never as { dem: Map<string, Float32Array> }).dem.set(`${z}/${x + i}/${y + j}`, Float32Array.from({ length: 65536 }, (_, k) => f(i * 256 + (k & 255), j * 256 + (k >> 8)))); };
  put(10, (x, y) => 400 + 300 * Math.sin(x / 9) * Math.cos(y / 11)); put(7, () => 900);
  const plan = { x: 0, z: 0, reach: 20000, fine: 1500, split: 0.25, town: 0 }, key = F.cellAt(0, 0), [cx, cy] = keyTile(CELL_Z, key), covered = [key, tileKey(CELL_Z, cx + 1, cy)], n = GRID + 1, rims = new Float32Array(2 * 4 * n).fill(777);
  it('closes the land around loaded cells, at their very height', () => {
    const m = land.mesh({ ...plan, covered: Float64Array.from(covered), rim: Float64Array.from(covered), rims }), r = F.rect(CELL_Z, cx, cy), P = m.land.position; let inside = 0, edge = 0;
    for (let i = 0; i < P.length; i += 3) { if (P[i] > r.x0 + 1 && P[i] < r.x1 - 1 && P[i + 2] > r.z0 + 1 && P[i + 2] < r.z1 - 1) inside++; if (Math.abs(P[i] - r.x0) < 0.05 && P[i + 2] > r.z0 - 0.05 && P[i + 2] < r.z1 + 0.05) { edge++; expect(P[i + 1]).toBeCloseTo(777, 1); } } expect(inside).toBe(0); expect(edge).toBeGreaterThan(20);
    let sum = 0; for (let i = 0; i < m.spans.length; i += 5) { expect(m.spans[i + 3]).toBe(sum); sum += m.spans[i + 4]; } expect(sum).toBe(P.length / 3); expect(P.length / 9).toBeLessThan(60000);
  });
  it('leaves no crack where big and small facets meet', () => {
    const { land: m } = land.mesh({ ...plan, covered: new Float64Array(), rim: new Float64Array(), rims: new Float32Array() }), P = m.position, E = new Map<string, number>(), K = (i: number) => `${Math.round(P[i * 3] * 4)},${Math.round(P[i * 3 + 1] * 4)},${Math.round(P[i * 3 + 2] * 4)}`; let area2 = 0;
    for (let i = 0; i < P.length / 3; i += 3) { for (let k = 0; k < 3; k++) { const a = K(i + k), b = K(i + ((k + 1) % 3)); if (a !== b && !E.delete(`${b}|${a}`)) E.set(`${a}|${b}`, 1); } area2 += (P[i * 3 + 5] - P[i * 3 + 2]) * (P[i * 3 + 6] - P[i * 3]) - (P[i * 3 + 3] - P[i * 3]) * (P[i * 3 + 8] - P[i * 3 + 2]); }
    // what is left over are the outer rim and long sides that lie exactly on two short ones: every open corner must lie on an open side
    const open = [...E.keys()].map((e) => e.split('|').map((p) => p.split(',').map((v) => +v / 4))).filter(([a, b]) => Math.hypot(a[0], a[2]) < 12000 && Math.hypot(b[0], b[2]) < 12000), long = open.map(([a, b]) => ({ a, b, l: Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) })); let bad = 0;
    for (const { a } of long) if (!long.some(({ a: p, b: q, l }) => { if (p === a) return false; const t = ((a[0] - p[0]) * (q[0] - p[0]) + (a[1] - p[1]) * (q[1] - p[1]) + (a[2] - p[2]) * (q[2] - p[2])) / (l * l); return t > -0.01 && t < 1.01 && Math.hypot(a[0] - p[0] - (q[0] - p[0]) * t, a[1] - p[1] - (q[1] - p[1]) * t, a[2] - p[2] - (q[2] - p[2]) * t) < 0.8; })) bad++; expect(area2).toBeGreaterThan(0); expect(bad).toBe(0);
  });
  it('snow comes down towards the poles', () => { expect(snowLine(0)).toBe(5000); expect(snowLine(46)).toBeGreaterThan(2300); expect(snowLine(46)).toBeLessThan(2800); expect(snowLine(70)).toBeLessThan(700); });
  it('pale ground in warm lands is no snow', () => { expect(icy(38.6, 1150)).toBe(false); expect(icy(-20, 3650)).toBe(false); expect(icy(27.9, 5200)).toBe(true); expect(icy(46.5, 1700)).toBe(true); expect(icy(-50.5, 200)).toBe(true); expect(icy(64, 100)).toBe(true); });
});
describe('only what is in sight is drawn', () => {
  const n = 40, position = new Float32Array(n * n * 9), index = new Uint16Array(n * n * 3).map((_, i) => i); for (let t = 0; t < n * n; t++) { const x = ((t * 7) % n) * 20 - 390, z = Math.floor(((t * 7) % (n * n)) / n) * 20 - 390; position.set([x, 0, z, x + 5, 0, z, x, 0, z + 5], t * 9); }
  const at = (i: number) => [position[index2[i] * 3], position[index2[i] * 3 + 2]]; const m = { position, index } as never as LandMesh, rows = bySquare(m, 800, 800), index2 = m.index;
  it('squares follow each other on the curve and hold every triangle once', () => { expect(rows.length / ROW).toBe(64); expect([...index2].sort((a, b) => a - b)).toEqual([...index]); for (let i = ROW; i < rows.length; i += ROW) { expect(rows[i]).toBe(rows[i - ROW] + rows[i - ROW + 1]); expect(Math.hypot(rows[i + 2] - rows[i - ROW + 2], rows[i + 4] - rows[i - ROW + 4])).toBeLessThan(110); } });
  it('a stretch holds all that passes, and little more', () => { const out: [number, number] = [0, 0]; stretch(rows, out, (x, _y, z, r) => Math.hypot(x + 300, z + 300) < 60 + r); let near = 0; for (let i = 0; i < index2.length; i += 3) { const [x, z] = at(i); if (Math.hypot(x + 300, z + 300) < 60) { near++; expect(i >= out[0] && i < out[0] + out[1]).toBe(true); } } expect(near).toBeGreaterThan(10); expect(out[1]).toBeLessThan(index2.length / 2); expect(stretch(rows, out, () => false)).toBe(0); });
  it('a circle leaves out its longest gap, over the end if need be', () => {
    const r = new Float32Array(10 * ROW); for (let i = 0; i < 10; i++) r.set([i * 6, 6, i, 0, 0, 0], i * ROW); const see = (l: number[]) => { const o: [number, number] = [0, 0]; round(r, o, (x) => l.includes(x)); return o; };
    expect(see([3, 4, 6])).toEqual([18, 24]); expect(see([0, 1, 9])).toEqual([54, 18]); expect(see([])).toEqual([0, 0]); expect(see([5])).toEqual([30, 6]); expect(see([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])[1]).toBe(60);
  });
});
it('bridges keep their form', () => { const b = { kind: 'road' as const, overWater: true, width: 20, id: 'x', name: undefined }; expect(superOf({ ...b, form: 'suspension', span: 1074 } as never, 1500, true)).toBe('suspension'); expect(superOf({ ...b, form: 'arch', span: 30 } as never, 120, true)).toBe('arch-stone'); expect(superOf({ ...b, form: 'beam', span: 300 } as never, 900, true)).toBe('none'); });
it('two crossings on the same metres are painted once, the two halves around an island both', () => {
  const c = (x: number, z: number, h: number, l: number) => [x, z, h, l, 4, 0]; // walking north
  expect(single([...c(0, 0, 0, 10), ...c(2, 0.5, 0.2, 12)])).toEqual([6]); expect(single([...c(0, 0, 0, 7), ...c(0, -8, 0, 7)])).toHaveLength(2); expect(single([...c(0, 0, 0, 10), ...c(0, 0, Math.PI / 2, 10)])).toHaveLength(2);
});
it('a straight line keeps its ends only, a bend and a hump stay', () => {
  const st = (f: (i: number) => [number, number]) => Array.from({ length: 21 }, (_, i) => ({ s: i * 5, x: i * 5, z: f(i)[0], y: f(i)[1] }) as Station), far = () => 1000;
  expect(thin(st(() => [0, 3]), 0.05, 0.03, far)).toEqual([0, 20]); expect(thin(st(() => [0, 3]), 0.05, 0.03, () => 26)).toEqual([0, 5, 10, 15, 20]); expect(thin(st((i) => [i === 7 ? 1 : 0, 0]), 0.05, 0.03, far)).toContain(7); expect(thin(st((i) => [0, i === 9 ? 0.5 : 0]), 0.05, 0.03, far)).toContain(9);
});

describe('decks side by side', () => {
  const cell = (x: number, z: number) => ({ cx: x, cz: z, w: 400, d: 400, height: new Float32Array(625).fill(2), ground: { v: new Float32Array(), index: new Uint32Array(), range: new Uint32Array(19) }, water: { v: new Float32Array(), index: new Uint32Array() } });
  const block: BlockInput = { cx: 0, cz: 0, w: 1600, d: 1600, cells: Array.from({ length: 16 }, (_, i) => cell((i % 4) * 400 - 600, (i >> 2) * 400 - 600)) };
  const deck = (id: string, z: number, width: number, kind: BridgeDef['kind'] = 'road'): BridgeDef => ({ id, kind, width, thickness: 1, pts: [-60, 9, z, 0, 10, z, 60, 9, z], overWater: false, span: 30, sidewalk: kind === 'road' ? 1.5 : 0 }), pair = [deck('a', 0, 9), deck('b', 6.3, 3, 'foot'), deck('far', 80, 9)];
  it('are one bridge', () => { const [a, b, far] = new Decks({ ...block, bridges: pair }).list; expect(b.lead).toBe(a); expect(a.members).toEqual([b]); expect(far.lead).toBe(far); expect(a.R * 2).toBeCloseTo(4.5 + 7.8, 1); });
  it('have no railing between them', () => { const D = new Decks({ ...block, bridges: pair }), [a] = D.list, q = a.st[1], s = q.lz > 0 ? 1 : -1; expect(D.joined(a, q, s)).toBe(true); expect(D.joined(a, q, -s)).toBe(false); });
});
