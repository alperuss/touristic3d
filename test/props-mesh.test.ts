import { describe, expect, it } from 'vitest';
import { Mesh, ngon, roundRect, type Geo } from '../src/world/props/mesh';

/** signed volume and share of triangles whose winding agrees with the vertex normals */
export function check(g: Geo) {
  let vol = 0, ok = 0, bad = 0; const p = g.position, n = g.normal;
  for (let i = 0; i < g.index.length; i += 3) {
    const [a, b, c] = [g.index[i] * 3, g.index[i + 1] * 3, g.index[i + 2] * 3], u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]);
    const x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (Math.hypot(...x) < 1e-9) continue;
    vol += (x[0] * p[a] + x[1] * p[a + 1] + x[2] * p[a + 2]) / 6;
    if ([0, 1, 2].reduce((s, k) => s + x[k] * (n[a + k] + n[b + k] + n[c + k]), 0) > 0) ok++; else bad++;
  }
  return { vol, ok, bad };
}

describe('mesh kit', () => {
  const near = (v: number, w: number) => expect(Math.abs(v - w)).toBeLessThan(Math.abs(w) * 0.06 + 1e-6);
  it('builds closed, outward facing solids', () => {
    const t: [string, Geo, number][] = [
      ['box', new Mesh().box(2, 1, 3).geo(), 6], ['chamfered box', new Mesh().box(2, 1, 3, 0.02).geo(), 6], ['cylinder', new Mesh().cyl(1, 1, 2, 32).geo(), Math.PI * 2], ['sphere', new Mesh().sphere(1, 1, 1, 32, 16).geo(), (4 / 3) * Math.PI],
      ['tube', new Mesh().tube([[0, 0, 0], [0, 1, 0], [0, 2, 0]], 0.5, 32).geo(), Math.PI * 0.5], ['tube x', new Mesh().tube([[0, 0, 0], [1, 0, 0], [2, 0.3, 0]], 0.5, 32).geo(), Math.PI * 0.51],
      ['prism', new Mesh().prism(roundRect(2, 1, 0.2), 0.5).geo(), 0.98], ['prism chamfer', new Mesh().prism(ngon(24, 1), 0.5, 0.03).geo(), Math.PI * 0.49], ['bar', new Mesh().bar([0, 0, 0], [1, 1, 1], 0.1).geo(), 0.01 * Math.sqrt(3)],
      ['moved', new Mesh().move(3, 1, 2).rotY(1).scale(1, 2, 1).box(1, 1, 1, 0.05).geo(), 2],
    ];
    for (const [name, g, v] of t) { const c = check(g); expect(c.bad, name).toBe(0); near(c.vol, v); }
  });
});
