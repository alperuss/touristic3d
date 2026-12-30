/** Landmarks and stations of the model: budgets, whole buffers, anchors with room to walk. */
import { expect, test } from 'vitest';
import type { ShrineDef } from '../src/contracts';
import { DEFAULT_STYLE } from '../src/core/style';
import { Polyline3 } from '../src/core/math';
import type { SolidArrays } from '../src/model/kit';
import { hero, run } from '../src/model/landmarks/run';
import { hallGeometry } from '../src/model/station/hall';
import { STATION_ANCHORS } from '../src/model/station/space';
import { createTunnel } from '../src/model/station/tunnel';

const NONE = 0x5630; // 99 as a half float
function sound(a: SolidArrays) { const n = a.position.length / 3; expect(a.normal.length).toBe(n * 3); expect(a.color.length).toBe(n * 4); expect(a.aE.length).toBe(n * 4); expect(a.index.length % 3).toBe(0); expect(Math.max(...a.index.subarray(0, 60000))).toBeLessThan(n); expect(a.position.every(Number.isFinite)).toBe(true); for (let i = 3; i < a.color.length; i += 4) { const p = a.color[i]; if (!(p === 0 || p === 2 || (p >= 32 && p < 64))) throw new Error(`part ${p}`); } }

test.each(['hagiasophia', 'bluemosque', 'eiffel', 'notredame', 'colosseum', 'angkor', 'taj'] as const)('%s keeps to its budget', (id) => {
  const near = hero(id, 0)!, far = hero(id, 1)!; sound(near); sound(far);
  expect(near.index.length / 3).toBeLessThan(25000); expect(near.index.length / 3).toBeGreaterThan(3000); expect(far.index.length / 3).toBeLessThan(5000); expect(near.aE.some((v) => v < NONE)).toBe(true); expect(far.aE.every((v) => v === NONE)).toBe(true);
  // the distance keeps the silhouette: nobody may lose a minaret or a spire
  const top = (a: SolidArrays) => { let y = 0; for (let i = 1; i < a.position.length; i += 3) y = Math.max(y, a.position[i]); return y; }; expect(top(far)).toBeGreaterThan(top(near) * 0.85);
}, 60000);

test('places of worship: near and far', () => {
  const defs = (['mosque', 'church', 'temple', 'pagoda'] as const).map((kind, i): ShrineDef => ({ kind, x: i * 100, y: 0, z: 0, heading: 0, sx: 24, sz: 36, h: 20, towers: [], seed: i + 1, id: `s${i}` }));
  for (const d of defs) { const r = run({ t: 'shrines', lod: 0, defs: [d], style: DEFAULT_STYLE, country: 'TR', o: [d.x, 0, 0] } as Parameters<typeof run>[0]); sound(r.a!); expect(r.a!.index.length / 3).toBeLessThan(8001); }
  const f = run({ t: 'shrines', lod: 1, defs, style: DEFAULT_STYLE, country: 'TR', o: [0, 0, 0] } as Parameters<typeof run>[0]); sound(f.a!); expect(f.ranges.length).toBe(8); expect(f.a!.index.length / 3).toBeLessThan(8000); expect(f.far!.length).toBe(2); for (const l of f.far!) expect(l.index.length).toBeLessThan(f.a!.index.length);
}, 60000);

test('a cap never floats: the distance keeps the tower below it', () => {
  const d = (lod: 0 | 1) => run({ t: 'shrines', lod, defs: [{ kind: 'temple', x: 0, y: 0, z: 0, heading: 0, sx: 24, sz: 30, h: 22, towers: [], seed: 1, id: 't' }], style: DEFAULT_STYLE, country: 'IN', o: [0, 0, 0] } as Parameters<typeof run>[0]).a!, near = d(0), far = d(1);
  // outline over the height: no gap in the far one where the near one has walls all the way
  const rows = (a: SolidArrays, top: number) => { const w = new Array(40).fill(0); for (let i = 0; i < a.index.length; i += 3) { const y = [0, 1, 2].map((k) => a.position[a.index[i + k] * 3 + 1]), lo = Math.max(0, Math.floor((Math.min(...y) / top) * 40)), hi = Math.min(39, Math.floor((Math.max(...y) / top) * 40)); for (let r = lo; r <= hi; r++) w[r]++; } return w; };
  const top = Math.max(...Array.from(far.position).filter((_, i) => i % 3 === 1)), a = rows(near, top), b = rows(far, top); expect(a.map((n, r) => (n && !b[r] ? r : -1)).filter((r) => r >= 0)).toEqual([]);
}, 60000);

test('a hall leaves the way of the traveller open', () => {
  const g = hallGeometry('metro', 100).solid, p = g.getAttribute('position'), I = g.index!, A = STATION_ANCHORS, way = [A.streetArrival, A.gate, A.gateOut, A.stairsTop, A.stairsBottom, A.wait]; expect(I.count / 3).toBeLessThan(12000);
  // knee-high line between the anchors against every triangle (Moeller-Trumbore)
  for (let w = 0; w + 1 < way.length; w++) for (const up of [0.7, 1.5]) {
    const o = [way[w][0], way[w][1] + up, way[w][2]], d = [way[w + 1][0] - o[0], way[w + 1][1] + up - o[1], way[w + 1][2] - o[2]];
    for (let i = 0; i < I.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => { const v = I.getX(i + k); return [p.getX(v), p.getY(v), p.getZ(v)]; }), e = b.map((v, k) => v - a[k]), f = c.map((v, k) => v - a[k]), h = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]], det = e[0] * h[0] + e[1] * h[1] + e[2] * h[2]; if (Math.abs(det) < 1e-9) continue;
      const s = o.map((v, k) => v - a[k]), u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / det; if (u < 0 || u > 1) continue; const q = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]], v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / det; if (v < 0 || u + v > 1) continue;
      const t = (f[0] * q[0] + f[1] * q[1] + f[2] * q[2]) / det; if (t > 0.001 && t < 0.999) throw new Error(`leg ${w}, ${up} m up, blocked at ${(o[0] + d[0] * t).toFixed(1)}, ${(o[1] + d[1] * t).toFixed(1)}, ${(o[2] + d[2] * t).toFixed(1)}`);
    }
  }
});

test('a tunnel is cheap and whole', () => { const g = (createTunnel(new Polyline3([0, 0, 0, 200, 0, 0, 380, -2, 60]), 10, 300, { kind: 'metro' }) as unknown as { geometry: import('three').BufferGeometry }).geometry; expect(g.index!.count / 3).toBeLessThan(6000); expect((g.getAttribute('position').array as Float32Array).every(Number.isFinite)).toBe(true); });
