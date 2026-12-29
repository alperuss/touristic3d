import { describe, expect, it } from 'vitest';
import type { BridgeDef } from '../src/contracts';
import { makeArea } from '../src/geo/frame';
import { buildPatch, patchIndex, SIDE } from '../src/world/ground/backdrop-geometry';
import { Decks } from '../src/world/ground/bridge-family';
import { buildBridges, superOf } from '../src/world/ground/bridge-geometry';
import type { BlockInput } from '../src/world/ground/block-surface';
import { lookFor } from '../src/world/ground/look';

const cell = (x: number, z: number) => ({ cx: x, cz: z, w: 400, d: 400, height: new Float32Array(625).fill(2), ground: { v: new Float32Array(), index: new Uint32Array(), range: new Uint32Array(19) }, water: { v: new Float32Array(), index: new Uint32Array() } });
const block: BlockInput = { cx: 0, cz: 0, w: 1600, d: 1600, cells: Array.from({ length: 16 }, (_, i) => cell((i % 4) * 400 - 600, (i >> 2) * 400 - 600)) };
const deck = (id: string, z: number, width: number, kind: BridgeDef['kind'] = 'road'): BridgeDef => ({ id, kind, width, thickness: 1, pts: [-60, 9, z, 0, 10, z, 60, 9, z], overWater: false, span: 30, sidewalk: kind === 'road' ? 1.5 : 0 });

describe('bridges', () => {
  const pair = [deck('a', 0, 9), deck('b', 6.3, 3, 'foot'), deck('far', 80, 9)];
  it('treats decks side by side as one bridge', () => { const [a, b, far] = new Decks({ ...block, bridges: pair }).list; expect(b.lead).toBe(a); expect(a.members).toEqual([b]); expect(far.lead).toBe(far); expect(a.R * 2).toBeCloseTo(4.5 + 7.8, 1); });
  it('leaves out railings only between them', () => { const D = new Decks({ ...block, bridges: pair }), [a] = D.list, q = a.st[1], s = q.lz > 0 ? 1 : -1; expect(D.joined(a, q, s)).toBe(true); expect(D.joined(a, q, -s)).toBe(false); });
  it('builds finite geometry with the deck exactly on the centreline', () => {
    const m = buildBridges({ ...block, bridges: pair, roads: null }, lookFor('TR', 41), true); for (const g of [m.ground!, m.solid!, m.decal!]) { expect(g.index.length).toBeGreaterThan(10); expect(g.position.every(Number.isFinite)).toBe(true); expect(Math.max(...g.index)).toBeLessThan(g.position.length / 3); }
    const P = m.ground!.position; let ok = 0; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i]) < 0.01 && Math.abs(Math.abs(P[i + 2]) - 3) < 0.01 && Math.abs(P[i + 1] - 10) < 0.002) ok++; expect(ok).toBeGreaterThanOrEqual(2);
  });
  it('picks a structure that suits the span', () => { const b = { kind: 'road' as const, overWater: true, width: 20, id: 'x' }; expect(superOf({ ...b, span: 900 }, 1500, true, 60)).toBe('suspension'); expect(superOf({ ...b, span: 55 }, 160, true, 6)).toBe('arch-stone'); expect(superOf({ ...b, span: 20, overWater: false }, 60, true)).toBe('none'); });
});
describe('far land', () => {
  it('turns missing tiles into flat ground and never fails', async () => { const p = await buildPatch({ area: makeArea(29, 41, 0, 'TR'), x: 1188, y: 767, dem: [null, null, null, null], base: null, houses: true, tall: 12 }); expect(p.position.every(Number.isFinite)).toBe(true); expect(p.houses.length).toBe(0); expect(p.w).toBeGreaterThan(9000); });
  it('has a closed index at every level', () => { for (const s of [1, 2, 4]) { const i = patchIndex(s), q = SIDE / s; expect(i.length).toBe(q * q * 6 + 4 * q * 12); expect(Math.max(...i)).toBeLessThan((SIDE + 1) ** 2 + 4 * (SIDE + 1)); } });
});
