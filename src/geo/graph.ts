/**
 * One growing network. Nodes and edges only ever get appended, so ids stay valid while blocks stream in.
 *
 * Fast iteration (this is what a router should do; `each` is the convenient form):
 *   for (let h = g.head[u]; h >= 0; h = g.next[h]) { const v = g.to[h], e = h >> 1, forward = !(h & 1); ... g.elen[e], g.ekind[e] ... }
 * A half edge h = 2e runs a -> b, h = 2e + 1 runs b -> a, h ^ 1 is the way back. Always read the arrays through `g`, they are replaced when they grow.
 */
import type { NetPart, Walk } from '../contracts';
import type { Rect } from './frame';

const CELL = 32;
const grow = <T extends Float32Array | Int32Array | Uint8Array | Float64Array>(a: T, n: number): T => { if (n <= a.length) return a; const b = new (a.constructor as new (n: number) => T)(Math.max(n, Math.ceil(a.length * 1.6), 1024)); b.set(a as never); return b; };

/** a point on an edge; reading `node` makes it a real node of the graph (the edge is split there unless a node is within 5 m) */
export interface EdgeHit { edge: number; s: number /* metres from node a */; x: number; y: number; z: number; d: number; name: string; kind: number; readonly node: number }
/** a border end waiting for the neighbour block */
interface Open { n: number; x: number; z: number; kind: number; name: number; block: number }

export class Graph {
  nodes = 0; edges = 0;
  /** xyz per node */
  pos = new Float32Array(0); head = new Int32Array(0);
  next = new Int32Array(0); to = new Int32Array(0);
  elen = new Float32Array(0); ekind = new Uint8Array(0); ename = new Int32Array(0);
  /** geometry of edge e: vertices g0[e] .. g1[e] (exclusive) of `v` (xyz) */
  g0 = new Int32Array(0); g1 = new Int32Array(0); v = new Float32Array(0); private nv = 0; private box = new Float32Array(0); // bounds of each edge x0 z0 x1 z1
  /** optional per-edge attributes of drive and rail nets; `bus`: 0 everybody, 1 buses only, 2 closed to traffic, used by a bus line only where nothing else connects its stops */
  oneway = new Uint8Array(0); half = new Float32Array(0); lanes = new Uint8Array(0); speed = new Uint8Array(0); bus = new Uint8Array(0); under = new Uint8Array(0);
  /** grows with every change; caches can compare it */
  version = 0;
  private parent = new Int32Array(0); private size = new Float64Array(0); private grid = new Map<number, number[]>(); private open: Open[] = []; private stamp = new Int32Array(0); private tick = 0;
  /** `family` groups edge kinds that may be welded at a block border */
  constructor(readonly names: string[], private nameId: Map<string, number>, private family: (kind: number) => number) {}

  // --- reading ---------------------------------------------------------------------------
  each(u: number, f: (e: number, v: number, forward: boolean) => void) { for (let h = this.head[u]; h >= 0; h = this.next[h]) f(h >> 1, this.to[h], !(h & 1)); }
  len(e: number) { return this.elen[e]; }
  kind(e: number): Walk { return this.ekind[e]; }
  name(e: number) { return this.names[this.ename[e]]; }
  geometry(e: number): Float32Array { return this.v.subarray(this.g0[e] * 3, this.g1[e] * 3); }
  from(h: number) { return this.to[h ^ 1]; }
  /** number of edges at a node */
  degree(u: number) { let n = 0; for (let h = this.head[u]; h >= 0; h = this.next[h]) n++; return n; }
  /** label of the connected component of a node; two nodes can reach each other (ignoring one-ways) when the labels are equal */
  component(n: number): number { const p = this.parent; while (p[n] !== n) n = p[n] = p[p[n]]; return n; }
  /** total metres of the component of a node */
  componentLength(n: number) { return this.size[this.component(n)]; }
  /** xyz along a half edge between two distances measured in its direction */
  piece(h: number, s0 = 0, s1 = Infinity): number[] {
    const e = h >> 1, L = this.elen[e], back = !!(h & 1), g = this.geometry(e), n = g.length / 3, o: number[] = []; s1 = Math.min(s1, L); let acc = 0;
    const put = (x: number, y: number, z: number) => { const k = o.length; if (!k || Math.hypot(o[k - 3] - x, o[k - 2] - y, o[k - 1] - z) > 1e-3) o.push(x, y, z); };
    for (let k = 1; k < n; k++) {
      const i = (back ? n - k : k - 1) * 3, j = (back ? n - k - 1 : k) * 3, l = Math.hypot(g[j] - g[i], g[j + 1] - g[i + 1], g[j + 2] - g[i + 2]); if (l < 1e-6) continue; const a = Math.max(s0, acc), b = Math.min(s1, acc + l);
      if (b >= a) for (const s of [a, b]) { const t = (s - acc) / l; put(g[i] + (g[j] - g[i]) * t, g[i + 1] + (g[j + 1] - g[i + 1]) * t, g[i + 2] + (g[j + 2] - g[i + 2]) * t); } acc += l;
    }
    if (!o.length) { const i = (back ? 0 : n - 1) * 3; o.push(g[i], g[i + 1], g[i + 2]); } // beyond the end by a rounding error
    if (o.length === 3) o.push(o[0], o[1], o[2]); return o;
  }
  /** heading (radians, 0 north, clockwise) at the start or at the end of a half edge, measured over about 5 m */
  heading(h: number, end: boolean): number {
    const e = h >> 1, g = this.geometry(e), n = g.length / 3, last = end !== !!(h & 1), step = last ? -1 : 1, i0 = (last ? n - 1 : 0) * 3; let k = i0, x = 0, z = 0;
    for (let i = 1; i < n; i++) { k = i0 + step * i * 3; x = g[k] - g[i0]; z = g[k + 2] - g[i0 + 2]; if (x * x + z * z > 25) break; } if (end) { x = -x; z = -z; } return Math.atan2(x, -z);
  }
  /** nearest point of the network, optionally only on edges accepted by `ok`. Tiny islands are skipped unless there is nothing else. */
  nearest(x: number, z: number, max: number, ok?: (e: number) => boolean, minComponent = 150): EdgeHit | null {
    type P = { e: number; d: number; s: number; x: number; y: number; z: number }; const best: { big?: P; small?: P } = {};
    this.around(x, z, max, (e) => {
      if ((best.big && this.off(e, x, z) > best.big.d) || (ok && !ok(e))) return; const q = this.project(e, x, z); if (q.d > max) return;
      if (this.componentLength(this.to[e * 2]) < minComponent) { if (!best.small || q.d < best.small.d) best.small = { e, ...q }; } else if (!best.big || q.d < best.big.d) best.big = { e, ...q };
    });
    const c = best.big ?? best.small; return c ? this.hit(c.e, c.s, c.d, c) : null;
  }
  hit(e: number, s: number, d: number, p: { x: number; y: number; z: number }): EdgeHit { const g = this; let n = -1; return { edge: e, s, x: p.x, y: p.y, z: p.z, d, name: g.name(e), kind: g.ekind[e], get node() { return n >= 0 ? n : (n = g.nodeAt(p.x, p.z, e)); } }; }
  /** visits every edge with a bounding cell within r of the point, once */
  around(x: number, z: number, r: number, f: (e: number) => void) {
    if (this.stamp.length < this.edges) this.stamp = grow(this.stamp, this.edges); const t = ++this.tick, i1 = Math.floor((x + r) / CELL), j1 = Math.floor((z + r) / CELL);
    for (let i = Math.floor((x - r) / CELL); i <= i1; i++) for (let j = Math.floor((z - r) / CELL); j <= j1; j++) { const l = this.grid.get(cell(i, j)); if (l) for (const e of l) if (this.stamp[e] !== t) { this.stamp[e] = t; if (this.off(e, x, z) <= r) f(e); } }
  }
  /** no point of the edge is nearer than this */
  private off(e: number, x: number, z: number): number { const B = this.box, q = e * 4, dx = Math.max(0, B[q] - x, x - B[q + 2]), dz = Math.max(0, B[q + 1] - z, z - B[q + 3]); return Math.sqrt(dx * dx + dz * dz); }
  project(e: number, x: number, z: number): { d: number; s: number; x: number; y: number; z: number } {
    const v = this.v, i0 = this.g0[e] * 3 + 3, n = this.g1[e] * 3; let best = Infinity, k = -1, at = 0; // asked very often, hence squares first and the length along the edge only for the winner
    for (let i = i0; i < n; i += 3) { const ax = v[i - 3], az = v[i - 1], dx = v[i] - ax, dz = v[i + 2] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9))), ex = ax + dx * t - x, ez = az + dz * t - z, q = ex * ex + ez * ez; if (q < best) { best = q; k = i; at = t; } }
    if (k < 0) return { d: Infinity, s: 0, x: 0, y: 0, z: 0 }; let s = 0; for (let i = i0; i <= k; i += 3) { const dx = v[i] - v[i - 3], dy = v[i + 1] - v[i - 2], dz = v[i + 2] - v[i - 1]; s += Math.sqrt(dx * dx + dy * dy + dz * dz) * (i < k ? 1 : at); }
    const d = Math.sqrt(best), px = v[k - 3] + (v[k] - v[k - 3]) * at, py = v[k - 2] + (v[k + 1] - v[k - 2]) * at, pz = v[k - 1] + (v[k + 2] - v[k - 1]) * at;
    return { d, s, x: px, y: py, z: pz };
  }

  // --- growing ---------------------------------------------------------------------------
  private addNode(x: number, y: number, z: number): number { const n = this.nodes++; this.pos = grow(this.pos, this.nodes * 3); this.head = grow(this.head, this.nodes); this.parent = grow(this.parent, this.nodes); this.size = grow(this.size, this.nodes); this.pos[n * 3] = x; this.pos[n * 3 + 1] = y; this.pos[n * 3 + 2] = z; this.head[n] = -1; this.parent[n] = n; this.size[n] = 0; return n; }
  private room(n: number) { this.box = grow(this.box, n * 4); this.next = grow(this.next, n * 2); this.to = grow(this.to, n * 2); this.elen = grow(this.elen, n); this.ekind = grow(this.ekind, n); this.ename = grow(this.ename, n); this.g0 = grow(this.g0, n); this.g1 = grow(this.g1, n); this.oneway = grow(this.oneway, n); this.half = grow(this.half, n); this.lanes = grow(this.lanes, n); this.speed = grow(this.speed, n); this.bus = grow(this.bus, n); this.under = grow(this.under, n); }
  private link(h: number, u: number) { this.next[h] = this.head[u]; this.head[u] = h; }
  private union(a: number, b: number, l: number) { a = this.component(a); b = this.component(b); if (a !== b) { if (this.size[a] < this.size[b]) [a, b] = [b, a]; this.parent[b] = a; this.size[a] += this.size[b]; } this.size[a] += l; }
  private index(e: number) { const v = this.v, seen = new Set<number>(), B = this.box, q = e * 4; B[q] = B[q + 1] = Infinity; B[q + 2] = B[q + 3] = -Infinity; for (let i = this.g0[e] * 3, n = this.g1[e] * 3; i < n; i += 3) { B[q] = Math.min(B[q], v[i]); B[q + 1] = Math.min(B[q + 1], v[i + 2]); B[q + 2] = Math.max(B[q + 2], v[i]); B[q + 3] = Math.max(B[q + 3], v[i + 2]); } for (let i = this.g0[e] * 3 + 3, n = this.g1[e] * 3; i < n; i += 3) { const i1 = Math.floor(Math.max(v[i], v[i - 3]) / CELL), j1 = Math.floor(Math.max(v[i + 2], v[i - 1]) / CELL); for (let a = Math.floor(Math.min(v[i], v[i - 3]) / CELL); a <= i1; a++) for (let b = Math.floor(Math.min(v[i + 2], v[i - 1]) / CELL); b <= j1; b++) { const k = cell(a, b); if (seen.has(k)) continue; seen.add(k); const l = this.grid.get(k); if (l) l.push(e); else this.grid.set(k, [e]); } } }
  addEdge(a: number, b: number, kind: number, name: string, p: ArrayLike<number>): number {
    const e = this.edges++; this.room(this.edges); this.v = grow(this.v, this.nv * 3 + p.length); this.v.set(p, this.nv * 3); this.g0[e] = this.nv; this.nv += p.length / 3; this.g1[e] = this.nv; let l = 0; for (let i = 3; i < p.length; i += 3) l += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]);
    this.elen[e] = l; this.ekind[e] = kind; this.ename[e] = this.nameOf(name); this.to[e * 2] = b; this.to[e * 2 + 1] = a; this.link(e * 2, a); this.link(e * 2 + 1, b); this.union(a, b, l); this.index(e); this.version++; return e;
  }
  private nameOf(s: string) { let i = this.nameId.get(s); if (i === undefined) { i = this.names.length; this.names.push(s); this.nameId.set(s, i); } return i; }
  /** adds one block and welds its border to what is already there; returns the range of new edges */
  add(block: number, rect: Rect, p: NetPart, extra?: (e: number, i: number) => void): [number, number] {
    const n = p.node.length / 3, m = p.a.length, id = new Int32Array(n), e0 = this.edges, kindAt = new Map<number, number>(); for (const b of p.border) kindAt.set(b, -1); for (let i = 0; i < m; i++) { if (kindAt.has(p.a[i])) kindAt.set(p.a[i], i); if (kindAt.has(p.b[i])) kindAt.set(p.b[i], i); }
    const name = p.names.map((s) => this.nameOf(s)), mine: Open[] = [...kindAt].filter(([, e]) => e >= 0).map(([b, e]) => ({ n: b, x: p.node[b * 3], z: p.node[b * 3 + 2], kind: p.kind[e], name: name[p.name[e]], block }));
    // pairs across the border, best first. Centre lines agree to half a metre; pavement offsets may differ by a metre or two because each side only sees its part of the street
    const pairs: [number, number, number][] = [], close = this.open.filter((o) => o.x > rect.x0 - 5 && o.x < rect.x1 + 5 && o.z > rect.z0 - 5 && o.z < rect.z1 + 5);
    close.forEach((o, i) => mine.forEach((q, j) => { const d = Math.hypot(o.x - q.x, o.z - q.z); if (d > 3.5 || o.block === block) return; const fam = this.family(o.kind) === this.family(q.kind); if (!fam && d > 0.8) return; pairs.push([d + (o.kind === q.kind ? 0 : 0.8) + (o.name === q.name ? 0 : 0.8), i, j]); }));
    pairs.sort((a, b) => a[0] - b[0]); id.fill(-1); const used = new Set<Open>(), done = new Set<Open>(); for (const [, i, j] of pairs) { const o = close[i], q = mine[j]; if (used.has(o) || done.has(q)) continue; used.add(o); done.add(q); id[q.n] = o.n; }
    for (let i = 0; i < n; i++) if (id[i] < 0) id[i] = this.addNode(p.node[i * 3], p.node[i * 3 + 1], p.node[i * 3 + 2]);
    this.open = this.open.filter((o) => !used.has(o)); for (const q of mine) if (!done.has(q)) this.open.push({ ...q, n: id[q.n] });
    this.v = grow(this.v, this.nv * 3 + p.v.length); this.v.set(p.v, this.nv * 3); this.room(e0 + m);
    for (let i = 0; i < m; i++) { const e = this.edges++, a = id[p.a[i]], b = id[p.b[i]]; this.g0[e] = this.nv + p.geo[i]; this.g1[e] = this.nv + p.geo[i + 1]; this.elen[e] = p.len[i]; this.ekind[e] = p.kind[i]; this.ename[e] = name[p.name[i]]; this.to[e * 2] = b; this.to[e * 2 + 1] = a; this.link(e * 2, a); this.link(e * 2 + 1, b); this.union(a, b, p.len[i]); this.index(e); extra?.(e, i); }
    this.nv += p.v.length / 3; this.version++; return [e0, this.edges];
  }
  /** border ends that found no partner although both blocks are there reach for the nearest line across the border */
  heal(loaded: (x: number, z: number) => boolean, kind: number) {
    const rest: Open[] = [];
    for (const o of this.open) {
      if (!loaded(o.x - 1, o.z - 1) || !loaded(o.x + 1, o.z + 1) || !loaded(o.x - 1, o.z + 1) || !loaded(o.x + 1, o.z - 1)) { rest.push(o); continue; }
      const h = this.nearest(o.x, o.z, 5, (e) => this.to[e * 2] !== o.n && this.to[e * 2 + 1] !== o.n && Math.abs(this.pos[this.to[e * 2] * 3 + 1] - this.pos[o.n * 3 + 1]) < 3, 0); if (!h) continue; const m = h.node; if (m !== o.n) { const p = this.pos; this.addEdge(o.n, m, kind, '', [p[o.n * 3], p[o.n * 3 + 1], p[o.n * 3 + 2], p[m * 3], p[m * 3 + 1], p[m * 3 + 2]]); }
    }
    this.open = rest;
  }
  /** a node at (or within 5 m of) a point of an edge */
  nodeAt(x: number, z: number, edge: number): number {
    // the edge may have been split since the hit was found: take the piece that contains the point now
    let e = edge, q = this.project(e, x, z); if (q.d > 0.1) this.around(x, z, 2, (o) => { const r = this.project(o, x, z); if (r.d < q.d - 0.01) { q = r; e = o; } });
    const a = this.to[e * 2 + 1], b = this.to[e * 2], L = this.elen[e]; if (q.s < 5 && q.s <= L / 2) return a; if (L - q.s < 5) return b; return this.split(e, q.s);
  }
  split(e: number, s: number): number {
    const b = this.to[e * 2], p0 = this.piece(e * 2, 0, s), p1 = this.piece(e * 2, s), n = this.addNode(p1[0], p1[1], p1[2]);
    // take the way back (b -> a) out of b's list, shorten e to a..n, then add n..b
    for (let h = this.head[b], prev = -1; h >= 0; prev = h, h = this.next[h]) if (h === e * 2 + 1) { if (prev < 0) this.head[b] = this.next[h]; else this.next[prev] = this.next[h]; break; }
    this.v = grow(this.v, this.nv * 3 + p0.length); this.v.set(p0, this.nv * 3); this.g0[e] = this.nv; this.nv += p0.length / 3; this.g1[e] = this.nv; this.to[e * 2] = n; this.link(e * 2 + 1, n); this.elen[e] = s; this.parent[n] = this.component(b);
    const f = this.addEdge(n, b, this.ekind[e], this.name(e), p1); this.size[this.component(n)] -= this.elen[f]; this.oneway[f] = this.oneway[e]; this.half[f] = this.half[e]; this.lanes[f] = this.lanes[e]; this.speed[f] = this.speed[e]; this.bus[f] = this.bus[e]; this.under[f] = this.under[e]; return n;
  }
}
const cell = (i: number, j: number) => (i + 50000) * 100003 + (j + 50000);
