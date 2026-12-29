/** Pedestrian shortest paths with human costs (slopes, stairs, crossings). Pure; works on any graph behind WalkView. */
import { Walk } from '../contracts';

/** Read-only view of the merged pavement graph. Edge ids are stable; geometry runs a -> b. */
export interface WalkView {
  readonly nodes: number;
  /** changes whenever edges are added or split */
  readonly version?: number;
  readonly pos: ArrayLike<number>;                                   // xyz per node
  /** calls f(edge, neighbour, forward) for each edge at u */
  each(u: number, f: (e: number, v: number, forward: boolean) => void): void;
  len(e: number): number; kind(e: number): Walk; name(e: number): string;
  /** xyz... from a to b, both ends included */
  geometry(e: number): ArrayLike<number>;
}

export const WALK_SPEED = 1.32;
const FEEL: Record<number, number> = { [Walk.Sidewalk]: 1, [Walk.Zebra]: 1, [Walk.Signal]: 1, [Walk.Unmarked]: 1.6, [Walk.Pedestrian]: 0.92, [Walk.Footway]: 0.95, [Walk.Steps]: 1.45, [Walk.Path]: 1.15, [Walk.Link]: 1, [Walk.Shared]: 1.12, [Walk.Underpass]: 1.25, [Walk.Bridge]: 1 };
const PAUSE: Record<number, number> = { [Walk.Signal]: 12, [Walk.Unmarked]: 5, [Walk.Zebra]: 3 };

/** real seconds to walk a stretch of `len` metres climbing `dy` */
export function walkSeconds(kind: Walk, len: number, dy: number): number {
  if (kind === Walk.Steps) return len / 0.62 + Math.max(0, dy) * 0.6;
  const s = dy / Math.max(len, 0.5);
  return (len / WALK_SPEED) * (s > 0 ? 1 + 5.5 * Math.min(s, 0.35) : 1 + 1.8 * Math.min(-s, 0.35)) + (PAUSE[kind] ?? 0);
}

class Heap {
  private k: number[] = []; private v: number[] = [];
  get size() { return this.k.length; }
  push(key: number, val: number) { const { k, v } = this; let i = k.length; k.push(key); v.push(val); while (i) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; } k[i] = key; v[i] = val; }
  pop(): [number, number] {
    const { k, v } = this, rk = k[0], rv = v[0], lk = k.pop()!, lv = v.pop()!, n = k.length;
    if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= lk) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = lk; v[i] = lv; }
    return [rk, rv];
  }
}

/** Result of a one-to-many search. `cost` is perceived seconds, `time` real seconds. */
export interface WalkTree { root: number; reverse: boolean; max: number; cost: Float64Array; time: Float32Array; prevEdge: Int32Array; prevNode: Int32Array }

/** `reverse`: costs of walking TOWARDS root (slopes are directional). Stops at `max` perceived seconds or when all targets are settled. */
export function walkTree(g: WalkView, root: number, o: { reverse?: boolean; max?: number; targets?: Set<number> } = {}): WalkTree {
  const n = g.nodes, cost = new Float64Array(n).fill(Infinity), time = new Float32Array(n), prevEdge = new Int32Array(n).fill(-1), prevNode = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n), h = new Heap(), rev = !!o.reverse, max = o.max ?? Infinity; let left = o.targets?.size ?? -1;
  cost[root] = 0; h.push(0, root);
  while (h.size) {
    const [c, u] = h.pop(); if (done[u]) continue; done[u] = 1;
    if (left > 0 && o.targets!.has(u) && --left === 0) break;
    g.each(u, (e, v) => {
      if (done[v]) return;
      const k = g.kind(e), dy = (g.pos[v * 3 + 1] - g.pos[u * 3 + 1]) * (rev ? -1 : 1), t = walkSeconds(k, g.len(e), dy), nc = c + t * (FEEL[k] ?? 1);
      if (nc < cost[v] && nc <= max) { cost[v] = nc; time[v] = time[u] + t; prevEdge[v] = e; prevNode[v] = u; h.push(nc, v); }
    });
  }
  return { root, reverse: rev, max, cost, time, prevEdge, prevNode };
}

export interface WalkPath { pts: number[]; kinds: Walk[] /* per segment */; names: string[] /* per segment */; length: number; time: number; climb: number }

/** Path from the tree root to `node` (or from `node` to the root for reverse trees). */
export function treePath(g: WalkView, t: WalkTree, node: number): WalkPath | null {
  if (!Number.isFinite(t.cost[node])) return null;
  const hops: { e: number; from: number }[] = [];
  for (let v = node; v !== t.root; v = t.prevNode[v]) hops.push(t.reverse ? { e: t.prevEdge[v], from: v } : { e: t.prevEdge[v], from: t.prevNode[v] });
  if (!t.reverse) hops.reverse();
  const start = t.reverse ? node : t.root, out: WalkPath = { pts: [g.pos[start * 3], g.pos[start * 3 + 1], g.pos[start * 3 + 2]], kinds: [], names: [], length: 0, time: t.time[node], climb: 0 };
  for (const { e, from } of hops) {
    const v = g.geometry(e), m = v.length / 3, fx = g.pos[from * 3], fz = g.pos[from * 3 + 2];
    const fwd = Math.hypot(v[0] - fx, v[2] - fz) <= Math.hypot(v[m * 3 - 3] - fx, v[m * 3 - 1] - fz), k = g.kind(e), nm = g.name(e);
    for (let i = 1; i < m; i++) { const j = (fwd ? i : m - 1 - i) * 3; append(out, v[j], v[j + 1], v[j + 2], k, nm); }
  }
  return out;
}
export function append(p: WalkPath, x: number, y: number, z: number, kind: Walk, name = '') {
  const n = p.pts.length, d = Math.hypot(x - p.pts[n - 3], y - p.pts[n - 2], z - p.pts[n - 1]); if (d < 0.02) return;
  p.climb += Math.max(0, y - p.pts[n - 2]); p.length += d; p.pts.push(x, y, z); p.kinds.push(kind); p.names.push(name);
}
/** straight placeholder, used until the streets between two points are loaded */
export function straight(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, factor = 1.28): WalkPath {
  const p: WalkPath = { pts: [a.x, a.y, a.z], kinds: [], names: [], length: 0, time: 0, climb: 0 };
  append(p, b.x, b.y, b.z, Walk.Link); p.length *= factor; p.time = walkSeconds(Walk.Sidewalk, p.length, b.y - a.y); return p;
}
