/** Water surface of one block and the light band along its shore. Runs in the land worker. */
import { mitres } from './lattice';
import { shoreRuns, Surface, type CellInput } from './surface';

export interface WaterMesh { position: Float32Array; band: Uint8Array /* 255 = at the shore; in fours */; index: Uint16Array | Uint32Array }
/** metres of lighter water in front of a quay, a bank, a beach */
const WIDE = { wall: 6, bank: 9, beach: 24 };
/** points of a shore line that matter to a soft band: the rest lies within `tol` of the line between its neighbours (Douglas-Peucker) */
function calm(p: number[], y: ArrayLike<number>, tol: number): number[] {
  const n = p.length / 2, on = new Uint8Array(n), todo: [number, number][] = []; on[0] = on[n - 1] = 1; const mid = n >> 1; if (mid) { on[mid] = 1; todo.push([0, mid], [mid, n - 1]); } // a closed line has no length from end to end
  while (todo.length) { const [a, e] = todo.pop()!, dx = p[e * 2] - p[a * 2], dz = p[e * 2 + 1] - p[a * 2 + 1], l = dx * dx + dz * dz || 1e-9; let w = tol, k = -1; for (let i = a + 1; i < e; i++) { const x = p[i * 2] - p[a * 2], z = p[i * 2 + 1] - p[a * 2 + 1], f = Math.min(1, Math.max(0, (x * dx + z * dz) / l)), d = Math.max(Math.hypot(x - dx * f, z - dz * f), Math.abs(y[a] + (y[e] - y[a]) * f - y[i]) * 20); if (d > w) { w = d; k = i; } } if (k > 0) { on[k] = 1; todo.push([a, k], [k, e]); } }
  const o: number[] = []; for (let i = 0; i < n; i++) if (on[i]) o.push(i); return o;
}
export function buildWater(cells: CellInput[], cx: number, cz: number): { water: WaterMesh | null; band: WaterMesh | null } {
  const P: number[] = [], I: number[] = [], bp: number[] = [], bb: number[] = [], bi: number[] = [];
  for (const c of cells) {
    const ox = c.cx - cx, oz = c.cz - cz, { v, index } = c.water, v0 = P.length / 3; for (let i = 0; i < v.length; i += 3) P.push(v[i] + ox, v[i + 1], v[i + 2] + oz);
    for (let t = 0; t < index.length; t += 3) { const a = index[t], b = index[t + 1], e = index[t + 2]; if ((v[b * 3] - v[a * 3]) * (v[e * 3 + 2] - v[a * 3 + 2]) - (v[b * 3 + 2] - v[a * 3 + 2]) * (v[e * 3] - v[a * 3]) > 0) I.push(v0 + a, v0 + e, v0 + b); else I.push(v0 + a, v0 + b, v0 + e); }
    if (!c.shore.length || !index.length) continue;
    for (const r of shoreRuns(c, new Surface(c, 256))) {
      const M = mitres(r.chain, 1.3), p = r.chain.pts, W = WIDE[r.kind], keep = calm(p, r.water, W * 0.05); let q = -1;
      for (const i of keep) { const k = bp.length / 3; for (const [o, b] of [[r.out[i] - 1.2, 255], [r.out[i] + W * 0.4, 110], [r.out[i] + W, 0]]) { bp.push(p[i * 2] + M.x[i] * o + ox, r.water[i] + 0.02, p[i * 2 + 1] + M.z[i] * o + oz); bb.push(b, 0, 0, 255); } if (q >= 0) for (let j = 0; j < 2; j++) bi.push(q + j, k + j, k + j + 1, q + j, k + j + 1, q + j + 1); q = k; }
    }
  }
  const make = (p: number[], b: number[] | null, i: number[]): WaterMesh | null => (i.length ? { position: Float32Array.from(p), band: b ? Uint8Array.from(b) : new Uint8Array((p.length / 3) * 4), index: p.length < 196605 ? Uint16Array.from(i) : Uint32Array.from(i) } : null); return { water: make(P, null, I), band: make(bp, bb, bi) };
}
