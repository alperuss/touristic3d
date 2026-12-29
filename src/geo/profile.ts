/** Heights of everything that dives below the street: road tunnels, metro and railway tunnels. Slope limited, so vehicles never fall off a cliff at a portal. */
import type { BlockContext } from './context';
import type { Heights } from './netpart';
import { HitGrid, Line } from './netpart';
import type { RoadEdge } from './roads';

export interface TunnelOptions { depth: number /* cover below the land */; underWater: number /* below the water level */; slope: number; free?: (e: RoadEdge) => boolean /* straight between its ends, any slope */ }

/** Point-in-water for one block (sea and inland water polygons). */
export class WaterTest {
  private boxes: HitGrid; private g: number[][][] = [];
  constructor(private ctx: BlockContext) {
    this.boxes = new HitGrid(ctx.rect, 64);
    for (const p of [...ctx.sea, ...ctx.inland]) { const r = p[0]; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); } this.boxes.add(x0, z0, x1, z1, this.g.length); this.g.push(p); }
  }
  at(x: number, z: number): boolean {
    for (const id of this.boxes.query(x, z, x, z)) { let c = false; for (const r of this.g[id]) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; if (c) return true; }
    return false;
  }
  level(x: number, z: number) { return this.ctx.waterY(x, z); }
}

/**
 * Track or road heights for underground edges: sampled every ~12 m, pulled down to their depth, then slope limited over the whole
 * connected tunnel. Where the tunnel meets the surface the height is the surface height. Returns y(s) per edge id.
 */
export function tunnelHeights(edges: RoadEdge[], all: RoadEdge[], H: Heights, water: WaterTest | null, o: TunnelOptions): Map<string, (s: number) => number> {
  const ctx = H.ctx, out = new Map<string, (s: number) => number>(), id = new Map<string, number>(), X: number[] = [], Z: number[] = [], target: number[] = [], port: number[] = [], nb: [number, number][][] = [];
  const isT = new Set(edges), surface = new Map<string, number>();
  for (const e of all) if (!isT.has(e)) for (const [k, i] of [[e.a, 0], [e.b, e.pts.length - 2]] as const) if (!surface.has(k)) surface.set(k, H.at(e, e.pts[i], e.pts[i + 1]));
  const node = (x: number, z: number) => { X.push(x); Z.push(z); const wet = water?.at(x, z); target.push(wet ? Math.min(water!.level(x, z) - o.underWater, ctx.y(x, z) - o.depth) : ctx.y(x, z) - o.depth); port.push(NaN); nb.push([]); return X.length - 1; };
  const conn = (k: string, x: number, z: number) => { let i = id.get(k); if (i === undefined) { id.set(k, (i = node(x, z))); const s = surface.get(k); if (s !== undefined) port[i] = s; } return i; };
  const chains: { e: RoadEdge; line: Line; ids: number[]; s: number[] }[] = [];
  for (const e of edges) {
    const line = new Line(e.pts), n = Math.max(1, Math.round(line.len / 12)), p = e.pts, ids = [conn(e.a, p[0], p[1])], s = [0];
    for (let i = 1; i < n; i++) { const a = (line.len * i) / n, [x, z] = line.at(a); ids.push(node(x, z)); s.push(a); }
    ids.push(conn(e.b, p[p.length - 2], p[p.length - 1])); s.push(line.len); for (let i = 1; i < ids.length; i++) { const d = s[i] - s[i - 1]; nb[ids[i]].push([ids[i - 1], d]); nb[ids[i - 1]].push([ids[i], d]); } chains.push({ e, line, ids, s });
  }
  const n = X.length, y = target.slice();
  // hill tunnels: between two portals the line runs from mouth to mouth instead of following the hill above
  const mouth = new Array<number>(n).fill(Infinity), md = new Array<number>(n).fill(Infinity); spread(nb, md, port.map((p) => (Number.isNaN(p) ? Infinity : 0)), 1);
  if (port.some((p) => !Number.isNaN(p))) { const w = new Float64Array(n), v = new Float64Array(n), P = port.map((p, i) => [p, i] as const).filter(([p]) => !Number.isNaN(p)).slice(0, 40); for (let i = 0; i < n; i++) if (md[i] < 1500) { for (const [p, j] of P) { const q = 1 / (Math.hypot(X[i] - X[j], Z[i] - Z[j]) ** 2 + 25); w[i] += q; v[i] += q * p; } mouth[i] = v[i] / w[i]; } }
  for (let i = 0; i < n; i++) y[i] = Math.min(y[i], mouth[i]); spread(nb, y, y.slice(), o.slope);
  // but never steeper than allowed from a mouth: raise again near portals
  const up = new Array<number>(n).fill(Infinity); spread(nb, up, port.map((p) => (Number.isNaN(p) ? Infinity : -p)), o.slope); for (let i = 0; i < n; i++) y[i] = Math.max(y[i], -up[i]);
  for (let i = 0; i < n; i++) if (!Number.isNaN(port[i])) y[i] = port[i];
  for (const c of chains) { const ys = c.ids.map((i) => y[i]), L = c.line.len || 1; out.set(c.e.id, o.free?.(c.e) ? (s) => ys[0] + ((ys[ys.length - 1] - ys[0]) * s) / L : (s) => { let i = 0; while (i < c.s.length - 2 && c.s[i + 1] < s) i++; const l = c.s[i + 1] - c.s[i] || 1; return ys[i] + ((ys[i + 1] - ys[i]) * Math.min(1, Math.max(0, (s - c.s[i]) / l))); }); }
  return out;
}
/** d(i) = min over j of start(j) + k * distance(i, j) */
function spread(nb: [number, number][][], d: number[], start: number[], k: number) {
  const n = nb.length, q: number[] = [], inq = new Uint8Array(n); for (let i = 0; i < n; i++) { d[i] = start[i]; if (d[i] < Infinity) { q.push(i); inq[i] = 1; } } q.sort((a, b) => d[a] - d[b]);
  for (let h = 0; h < q.length && h < n * 60; h++) { const i = q[h]; inq[i] = 0; for (const [j, l] of nb[i]) if (d[i] + k * l < d[j] - 1e-6) { d[j] = d[i] + k * l; if (!inq[j]) { inq[j] = 1; q.push(j); } } }
}
