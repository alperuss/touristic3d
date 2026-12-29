import { describe, expect, it } from 'vitest';
import type { Geo } from '../src/world/props/mesh';
import { inClearing } from '../src/world/props/pool';
import { propStyle } from '../src/world/props/regions';
import { buildStop, type Edge, type StopKind } from '../src/world/props/stopgen';

const bent: Edge = Array.from({ length: 11 }, (_, i) => { const x = 16 - i * 3.2; return [x, 0.82 + (x * x) / 400, x * 0.05]; });
const kinds: [string, StopKind][] = [
  ['shelter', { kind: 'bus', o: { shelter: true, bench: true, dir: 1, variant: 0 } }], ['vault', { kind: 'bus', o: { shelter: true, bench: true, dir: -1, variant: 1, back: 2.9 } }], ['pole', { kind: 'bus', o: { shelter: false, bench: false, dir: 1, variant: 0 } }],
  ['tram', { kind: 'platform', o: { edge: bent, length: 32, width: 2.4, drop: 0.2, canopy: 0, tram: true, gap: 0.82 } }], ['rail', { kind: 'platform', o: { length: 104, width: 4.2, drop: 1.1, canopy: 50, tram: false, gap: 0.82 } }], ['elevated', { kind: 'platform', o: { length: 86, width: 3.5, drop: 0.5, canopy: 40, tram: false, gap: 0.82, legs: 11 } }],
  ['ferry', { kind: 'ferry', land: [-3.7, 0.6, -19], gap: 0.68 }], ['ferry at the quay', { kind: 'ferry', land: [-3.7, 0, -8.72], gap: 0.68 }], ['metro', { kind: 'metro', o: { lift: true, slope: [0.05, -0.02] } }], ['totem', { kind: 'metro', o: { lift: false, slope: [0, 0], totem: true } }], ['taxi', { kind: 'taxi', dir: 1 }],
];
/** share of triangles whose winding contradicts the vertex normals */
function flipped(g: Geo): number { let bad = 0; const p = g.position, n = g.normal; for (let i = 0; i < g.index.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => g.index[i + k] * 3), u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]), x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if ([0, 1, 2].reduce((s, k) => s + x[k] * (n[a + k] + n[b + k] + n[c + k]), 0) < -1e-9) bad++; } return bad / (g.index.length / 3); }

describe('transit stop models', () => {
  for (const [name, kind] of kinds) for (const mid of [false, true]) it(`${name} ${mid ? 'mid' : 'near'}`, () => {
    const g = buildStop({ t: 'stop', mid, style: propStyle('TR'), colors: { main: 0x1f4e9e, accent: 0x1f9e9a }, ...kind }), tris = g.solid.index.length / 3;
    for (const q of [g.solid, g.glass, g.signs, g.pit]) if (q) { expect(q.position.every(Number.isFinite)).toBe(true); expect(q.normal.every(Number.isFinite)).toBe(true); expect(flipped(q)).toBeLessThan(0.01); }
    expect(tris).toBeGreaterThanOrEqual(12) /* at least a box: the distant totem has 16 */; expect(tris).toBeLessThan(mid ? 2500 : 20000); expect(g.signs.index.length).toBeGreaterThan(0); expect(g.lights.length % 5).toBe(0);
  });
  it('the walls of the metro stairs face the people on them', () => {
    const g = buildStop({ t: 'stop', mid: false, style: propStyle('TR'), colors: { main: 1, accent: 1 }, kind: 'metro', o: { lift: false, slope: [0, 0] } }).pit!; let walls = 0;
    for (let i = 0; i < g.normal.length; i += 3) if (Math.abs(g.normal[i]) > 0.99 && Math.abs(Math.abs(g.position[i]) - 1.3) < 0.001) { walls++; expect(g.normal[i] * g.position[i]).toBeLessThan(0); } expect(walls).toBeGreaterThan(20);
  });
  it('platforms leave the vehicle its room', () => { const g = buildStop({ t: 'stop', mid: true, style: propStyle('DE'), colors: { main: 1, accent: 1 }, kind: 'platform', o: { length: 60, width: 3, drop: 1, canopy: 0, tram: false, gap: 0.82 } }); let z = 0; for (let i = 2; i < g.solid.position.length; i += 3) z = Math.min(z, g.solid.position[i]); expect(z).toBeGreaterThan(-0.86); }); // front = -z
  it('clearings turn with the heading', () => { const q = { x: 10, z: 10, h: Math.PI / 2, r0: -1, r1: 1, f0: 0, f1: 5 }; expect(inClearing(q, 14, 10)).toBe(true); expect(inClearing(q, 10, 6)).toBe(false); expect(inClearing(q, 8, 10)).toBe(false); });
});
