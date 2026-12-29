/** Last stage of the pavement graph: emits edges with clean kerb steps, adds crossings only where the network needs them, and sews loose ends together. */
import { Walk } from '../contracts';
import { HitGrid, type PartBuilder, type PartEdge, type Walls } from './netpart';

const KERB = 0.12;
export class Weaver {
  private adj: number[][] = []; private dead = new Set<number>();
  constructor(private P: PartBuilder, private walls: Walls, private ground: (x: number, z: number) => number) {}
  private xyz(n: number): [number, number, number] { const p = this.P.pos; return [p[n * 3], p[n * 3 + 1], p[n * 3 + 2]]; }

  /** straight connection of two nodes */
  link(a: number, b: number, kind: Walk, name: string | undefined) {
    if (a === b) return; const [ax, ay, az] = this.xyz(a), [bx, by, bz] = this.xyz(b), l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 6), p = [ax, ay, az];
    for (let i = 1; i < n; i++) { const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, y = ay + (by - ay) * t, g = this.ground(x, z) + 0.02; p.push(x, Math.abs(g - y) < 1.2 ? g : y, z); }
    p.push(bx, by, bz); this.P.edge(a, b, kind, p, this.P.name(name));
  }
  /** a -> b across the carriageway centred at (cx,cz): down the kerb, over the road, up the kerb. a or b may be the centre itself. */
  crossing(a: number, b: number, kind: Walk, name: string | undefined, cx: number, cz: number, hw: number, y: number) {
    const [ax, ay, az] = this.xyz(a), [bx, by, bz] = this.xyz(b), p = [ax, ay, az], road = y + 0.02;
    const down = (x: number, h: number, z: number, out: boolean) => { // the two points of a kerb between a node on the pavement and the centre
      const dx = cx - x, dz = cz - z, l = Math.hypot(dx, dz), k = l - hw; if (l < 0.6 || k < 0.2 || h - road < 0.05 - Math.abs(h - road) * 0) return; const f = (t: number, yy: number) => [x + (dx * t) / l, yy, z + (dz * t) / l], u = f(Math.max(k - 0.1, 0.1), h), v = f(k + 0.08, h - KERB); p.push(...(out ? [...u, ...v] : [...v, ...u]));
    };
    down(ax, ay, az, true); if (Math.hypot(ax - cx, az - cz) > 0.6 && Math.hypot(bx - cx, bz - cz) > 0.6) p.push(cx, road, cz); down(bx, by, bz, false); p.push(bx, by, bz); this.P.edge(a, b, kind, p, this.P.name(name));
  }
  /** adds a polyline whose ends snap to the nodes; a height difference is taken as one small step half a metre from the end */
  emit(a: number, b: number, kind: Walk, p: number[], name: number) {
    const A = this.xyz(a), B = this.xyz(b), n = p.length, ya = p[1], yb = p[n - 2]; p[0] = A[0]; p[1] = A[1]; p[2] = A[2]; p[n - 3] = B[0]; p[n - 2] = B[1]; p[n - 1] = B[2];
    const step = (i: number, j: number, y: number): number[] => { const dx = p[j] - p[i], dz = p[j + 2] - p[i + 2], l = Math.hypot(dx, dz); return Math.abs(y - p[i + 1]) > 0.05 && Math.abs(y - p[i + 1]) < 0.4 && l > 1.2 ? [p[i] + (dx * 0.5) / l, y, p[i + 2] + (dz * 0.5) / l] : []; };
    const s0 = step(0, 3, ya), s1 = step(n - 3, n - 6, yb); if (s1.length) p.splice(n - 3, 0, ...s1); if (s0.length) p.splice(3, 0, ...s0); this.P.edge(a, b, kind, p, name);
  }

  private L: number[] = [];
  private index() { this.L = this.P.edges.map((e) => this.measure(e)); this.adj = Array.from({ length: this.P.pos.length / 3 }, () => []); this.P.edges.forEach((e, i) => { this.adj[e.a].push(i); this.adj[e.b].push(i); }); }
  private grow() { for (let i = this.L.length; i < this.P.edges.length; i++) this.L.push(this.measure(this.P.edges[i])); }
  private measure(e: PartEdge) { let l = 0; const p = e.p; for (let i = 3; i < p.length; i += 3) l += Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]); return l; }
  /** nodes within `limit` walking metres of a, stops early at `goal` */
  private around(a: number, limit: number, goal = -1): Map<number, number> {
    const D = new Map<number, number>([[a, 0]]), open = [a], od = [0];
    while (open.length) {
      let bi = 0; for (let i = 1; i < od.length; i++) if (od[i] < od[bi]) bi = i; const n = open[bi], d = od[bi], last = open.pop()!, ld = od.pop()!; if (bi < open.length) { open[bi] = last; od[bi] = ld; } if (n === goal) return D; if (d > D.get(n)!) continue;
      const l = this.adj[n]; if (l) for (const i of l) { const e = this.P.edges[i], m = e.a === n ? e.b : e.a, q = d + this.L[i]; if (q <= limit && q < (D.get(m) ?? Infinity)) { D.set(m, q); open.push(m); od.push(q); } }
    }
    return D;
  }
  /** makes each candidate only when its two ends are not connected within `limit` metres otherwise */
  crossLater<T extends { a: number; b: number }>(list: T[], make: (c: T) => void, limit: number) {
    this.index();
    for (const c of list) if (!this.around(c.a, limit, c.b).has(c.b)) { const n0 = this.P.edges.length; make(c); this.grow(); for (let i = n0; i < this.P.edges.length; i++) { this.adj[this.P.edges[i].a].push(i); this.adj[this.P.edges[i].b].push(i); } }
  }

  /** splits an edge at the point of it nearest to (x,z) and returns the node there */
  private splitAt(i: number, x: number, z: number): number {
    const e = this.P.edges[i], p = e.p; let bd = 1e9, k = 3, t = 0;
    for (let j = 3; j < p.length; j += 3) { const dx = p[j] - p[j - 3], dz = p[j + 2] - p[j - 1], u = Math.min(1, Math.max(0, ((x - p[j - 3]) * dx + (z - p[j - 1]) * dz) / (dx * dx + dz * dz || 1e-9))), d = Math.hypot(p[j - 3] + dx * u - x, p[j - 1] + dz * u - z); if (d < bd) { bd = d; k = j; t = u; } }
    const q = [0, 1, 2].map((c) => p[k - 3 + c] + (p[k + c] - p[k - 3 + c]) * t), A = this.xyz(e.a), B = this.xyz(e.b);
    if (Math.hypot(q[0] - A[0], q[2] - A[2]) < 0.8) return e.a; if (Math.hypot(q[0] - B[0], q[2] - B[2]) < 0.8) return e.b;
    const n = this.P.node(q[0], q[1], q[2]), rest: PartEdge = { ...e, a: n, p: [...q, ...p.slice(k)] }, b = e.b; e.p = [...p.slice(0, k), ...q]; e.b = n;
    const j = this.P.edges.push(rest) - 1; this.L[i] = this.measure(e); this.grow(); this.adj[n] = [i, j]; this.adj[b] = this.adj[b].map((o) => (o === i ? j : o)); (this.kids.get(i) ?? this.kids.set(i, []).get(i)!).push(j); return n;
  }
  private kids = new Map<number, number[]>();
  /** the piece of a (maybe split) edge that contains a point */
  private piece(i: number, x: number, z: number): number {
    const all = [i]; for (let k = 0; k < all.length; k++) all.push(...(this.kids.get(all[k]) ?? [])); if (all.length === 1) return i; let b = i, bd = 1e9;
    for (const j of all) { const p = this.P.edges[j].p; for (let k = 3; k < p.length; k += 3) { const dx = p[k] - p[k - 3], dz = p[k + 2] - p[k - 1], u = Math.min(1, Math.max(0, ((x - p[k - 3]) * dx + (z - p[k - 1]) * dz) / (dx * dx + dz * dz || 1e-9))), d = Math.hypot(p[k - 3] + dx * u - x, p[k - 1] + dz * u - z); if (d < bd) { bd = d; b = j; } } }
    return b;
  }
  /** loose ends reach for the nearest line (12 m), islands for the nearest other part (30 m); tiny leftovers are removed */
  stitch(cars: HitGrid, mayCross: (car: number) => boolean) {
    this.index(); const P = this.P, E = P.edges, g = new HitGrid(P.rect); E.forEach((e, i) => { if (e.kind !== Walk.Underpass) for (let k = 3; k < e.p.length; k += 3) g.add(e.p[k - 3], e.p[k - 1], e.p[k], e.p[k + 2], i); });
    const buried = (n: number) => { const [x, y, z] = this.xyz(n); return y < this.ground(x, z) - 1.5; }, { x0, z0, x1, z1 } = P.rect, near = (x: number, z: number) => x > x0 - 20 && x < x1 + 20 && z > z0 - 20 && z < z1 + 20;
    const cand = (n: number, R: number, ok: (edge: number) => boolean) => {
      const [x, y, z] = this.xyz(n), o: { d: number; x: number; z: number; e: number }[] = [], s = g.s;
      for (const id of g.query(x - R, z - R, x + R, z + R)) { const i = id * 4, dx = s[i + 2] - s[i], dz = s[i + 3] - s[i + 1], u = Math.min(1, Math.max(0, ((x - s[i]) * dx + (z - s[i + 1]) * dz) / (dx * dx + dz * dz || 1e-9))), px = s[i] + dx * u, pz = s[i + 1] + dz * u, d = Math.hypot(px - x, pz - z); if (d < R) o.push({ d, x: px, z: pz, e: g.owner[id] }); }
      o.sort((a, b) => a.d - b.d); let tries = 0;
      for (const c of o) {
        c.e = this.piece(c.e, c.x, c.z); if (!ok(c.e) || this.dead.has(c.e)) continue; if (++tries > 6) return null; const e = E[c.e]; if (Math.abs(e.p[1] - y) > 2.5 && Math.abs(e.p[e.p.length - 2] - y) > 2.5) continue;
        let car = false, bad = false; cars.blocked(x, z, c.x, c.z, (w) => { car = true; if (!mayCross(w)) bad = true; return false; }); if (bad || this.walls.grid.blocked(x, z, c.x, c.z)) continue; return { ...c, car };
      }
      return null;
    };
    const join = (n: number, c: { x: number; z: number; e: number; car: boolean }) => { const m = this.splitAt(c.e, c.x, c.z); if (m === n) return; const i = E.length; this.link(n, m, c.car ? Walk.Unmarked : Walk.Link, ''); if (E.length > i) { this.grow(); this.adj[n].push(i); this.adj[m].push(i); } };
    const N0 = this.adj.length;
    for (let n = 0; n < N0; n++) {
      if (this.adj[n].length !== 1) continue; const [x, , z] = this.xyz(n); if (!near(x, z) || buried(n)) continue; const own = this.adj[n][0];
      let R: Map<number, number> | null = null; const c = cand(n, 12, (e) => { if (e === own) return false; R ??= this.around(n, 45); return !R.has(E[e].a) && !R.has(E[e].b); }); if (c) join(n, c);
    }
    for (let round = 0; round < 3; round++) {
      const comp = new Int32Array(this.adj.length).fill(-1), size: number[] = [], nodes: number[][] = [], edge: boolean[] = [];
      for (let i = 0; i < comp.length; i++) { if (comp[i] >= 0 || !this.adj[i].length) continue; const c = size.length, st = [i]; comp[i] = c; let l = 0, out = false; for (let k = 0; k < st.length; k++) { const [x, , z] = this.xyz(st[k]); if (!near(x, z)) out = true; for (const j of this.adj[st[k]]) { const e = E[j]; l += this.L[j] / 2; for (const m of [e.a, e.b]) if (comp[m] < 0) { comp[m] = c; st.push(m); } } } size.push(l); nodes.push(st); edge.push(out); }
      let main = 0; size.forEach((s, i) => { if (s > size[main]) main = i; }); let joined = 0;
      size.forEach((s, c) => {
        if (c === main || edge[c] || !nodes[c].some((n) => !buried(n))) return; let best: { n: number; c: { d: number; x: number; z: number; e: number; car: boolean } } | null = null; const L = nodes[c], step = Math.max(1, Math.floor(L.length / 60));
        for (let i = 0; i < L.length; i += step) { if (buried(L[i])) continue; const q = cand(L[i], best ? best.c.d : round ? 30 : 20, (e) => comp[E[e].a] !== c && comp[E[e].b] !== c); if (q && (!best || q.d < best.c.d)) best = { n: L[i], c: q }; }
        if (best) { join(best.n, best.c); joined++; } else if (s < 25 && round === 2) for (const n of L) for (const j of this.adj[n]) this.dead.add(j);
      });
      if (!joined && round) break;
    }
    if (this.dead.size) { const k = E.filter((_, i) => !this.dead.has(i)); E.length = 0; for (const e of k) E.push(e); }
  }
}
