/** Shared plumbing of walknet / drivenet / railnet: 2D line tools, building lookups, heights, and the NetPart writer with exact block clipping. */
import type { Lift, NetPart } from '../contracts';
import type { BlockContext } from './context';
import type { Rect } from './frame';
import type { RoadEdge } from './roads';

/** Bridge decks and approach ramps as built by src/geo/ground.ts; `undefined` = this edge lies on the land here. */
export interface DeckLike { y(edgeId: string, x: number, z: number): number | undefined }

const CABIN = new Set(['cable_car', 'gondola', 'mixed_lift']);
/** cable cars that carry visitors (no ski tows): the way up to places that no street reaches */
export const liftsOf = (ctx: BlockContext): Lift[] => ctx.infra.filter((f) => f.sub === 'aerialway' && f.type === 2 && CABIN.has(f.cls)).flatMap((f) => f.parts.map((p) => ({ name: f.name ?? '', pts: p.slice() })));

// --- 2D polylines (x,z pairs) ------------------------------------------------------------
export class Line {
  readonly n: number; readonly cum: Float64Array; readonly len: number;
  constructor(readonly p: number[]) {
    this.n = p.length >> 1; this.cum = new Float64Array(this.n);
    for (let i = 1; i < this.n; i++) this.cum[i] = this.cum[i - 1] + Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]);
    this.len = this.cum[this.n - 1] || 0;
  }
  seg(s: number) { let a = 0, b = this.n - 2; while (a < b) { const m = (a + b + 1) >> 1; if (this.cum[m] <= s) a = m; else b = m - 1; } return Math.max(0, a); }
  /** [x, z, ux, uz] at arc length s, clamped to the ends */
  at(s: number): [number, number, number, number] {
    const i = this.seg(s), p = this.p, l = this.cum[i + 1] - this.cum[i] || 1e-9, dx = (p[i * 2 + 2] - p[i * 2]) / l, dz = (p[i * 2 + 3] - p[i * 2 + 1]) / l, t = Math.min(Math.max(s - this.cum[i], 0), l);
    return [p[i * 2] + dx * t, p[i * 2 + 1] + dz * t, dx, dz];
  }
  /** x,z pairs between two arc lengths (reversed when s1 < s0) */
  cut(s0: number, s1: number): number[] {
    if (s1 < s0) { const r = this.cut(s1, s0), o: number[] = []; for (let i = r.length - 2; i >= 0; i -= 2) o.push(r[i], r[i + 1]); return o; }
    const a = this.at(s0), o = [a[0], a[1]];
    for (let i = this.seg(s0) + 1; i < this.n && this.cum[i] < s1 - 0.02; i++) if (this.cum[i] > s0 + 0.02) o.push(this.p[i * 2], this.p[i * 2 + 1]);
    const b = this.at(s1); o.push(b[0], b[1]); return o;
  }
  project(x: number, z: number, from = 0, to = this.len): { s: number; d: number } {
    let bs = from, bd = Infinity; const p = this.p;
    for (let i = this.seg(from); i < this.n - 1 && this.cum[i] <= to; i++) {
      const ax = p[i * 2], az = p[i * 2 + 1], dx = p[i * 2 + 2] - ax, dz = p[i * 2 + 3] - az, l = this.cum[i + 1] - this.cum[i] || 1e-9;
      const s = Math.min(Math.max(this.cum[i] + ((x - ax) * dx + (z - az) * dz) / l, this.cum[i], from), this.cum[i + 1], to), t = (s - this.cum[i]) / l, d = Math.hypot(ax + dx * t - x, az + dz * t - z);
      if (d < bd) { bd = d; bs = s; }
    }
    return { s: bs, d: bd };
  }
}
export const reversed = (p: number[]) => { const o: number[] = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };

/** crossing of segments a-b and c-d: [t on ab, u on cd] or null; `slack` lets both reach a little further */
export function cross(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, dx: number, dz: number, slack = 0): [number, number] | null {
  const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz, det = rx * sz - rz * sx; if (Math.abs(det) < 1e-9) return null;
  const qx = cx - ax, qz = cz - az, t = (qx * sz - qz * sx) / det, u = (qx * rz - qz * rx) / det;
  return t >= -slack && t <= 1 + slack && u >= -slack && u <= 1 + slack ? [t, u] : null;
}

// --- segment index with fast ray casts ---------------------------------------------------
/** Hash grid over segments, for ray casts and crossing tests that also tell WHAT was hit (SegGrid.ray only gives a distance). Allocation free per query. */
export class HitGrid {
  readonly s: number[] = []; readonly owner: number[] = [];
  private mark = new Uint32Array(1024); private stamp = 0; private q: number[] = [];
  private nx: number; private nz: number; private x0: number; private z0: number; private head: Int32Array; private next: number[] = []; private item: number[] = [];
  /** `r` = area of interest; anything outside lands in the outermost cells, which is slower but still correct */
  constructor(r: Rect, readonly size = 16, margin = 64) { this.x0 = r.x0 - margin; this.z0 = r.z0 - margin; this.nx = Math.ceil((r.x1 - r.x0 + 2 * margin) / size); this.nz = Math.ceil((r.z1 - r.z0 + 2 * margin) / size); this.head = new Int32Array(this.nx * this.nz).fill(-1); }
  private ci(x: number) { const i = Math.floor((x - this.x0) / this.size); return i < 0 ? 0 : i >= this.nx ? this.nx - 1 : i; }
  private cj(z: number) { const j = Math.floor((z - this.z0) / this.size); return j < 0 ? 0 : j >= this.nz ? this.nz - 1 : j; }
  add(x0: number, z0: number, x1: number, z1: number, owner: number) {
    const id = this.owner.length; this.s.push(x0, z0, x1, z1); this.owner.push(owner);
    const i0 = this.ci(Math.min(x0, x1)), i1 = this.ci(Math.max(x0, x1)), j0 = this.cj(Math.min(z0, z1)), j1 = this.cj(Math.max(z0, z1));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const c = j * this.nx + i; this.next.push(this.head[c]); this.head[c] = this.item.length; this.item.push(id); }
  }
  addLine(p: ArrayLike<number>, owner: number) { for (let i = 2; i < p.length; i += 2) this.add(p[i - 2], p[i - 1], p[i], p[i + 1], owner); }
  addRing(r: ArrayLike<number>, owner: number) { const n = r.length; for (let i = 0; i < n; i += 2) this.add(r[i], r[i + 1], r[(i + 2) % n], r[(i + 3) % n], owner); }
  /** ids of the segments whose cells touch the box; the result array is reused by the next query */
  query(x0: number, z0: number, x1: number, z1: number, out: number[] = this.q): number[] {
    if (this.mark.length < this.owner.length) { this.mark = new Uint32Array(this.owner.length * 2); this.stamp = 0; }
    const st = ++this.stamp, i0 = this.ci(x0), i1 = this.ci(x1), j0 = this.cj(z0), j1 = this.cj(z1); out.length = 0;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) for (let k = this.head[j * this.nx + i]; k >= 0; k = this.next[k]) { const id = this.item[k]; if (this.mark[id] !== st) { this.mark[id] = st; out.push(id); } }
    return out;
  }
  /** every segment met by the ray p + t*d (unit d), 0 <= t <= max: `f(t, owner, along, seg)`, along = cos of the angle between the segment and the normal of the ray, signed */
  hits(x: number, z: number, dx: number, dz: number, max: number, f: (t: number, owner: number, along: number, seg: number) => void) {
    const s = this.s, ex = x + dx * max, ez = z + dz * max;
    for (const id of this.query(Math.min(x, ex), Math.min(z, ez), Math.max(x, ex), Math.max(z, ez))) {
      const i = id * 4, sx = s[i + 2] - s[i], sz = s[i + 3] - s[i + 1], det = sx * dz - sz * dx; if (Math.abs(det) < 1e-9) continue;
      const px = s[i] - x, pz = s[i + 1] - z, t = (sx * pz - sz * px) / det, u = (dx * pz - dz * px) / det;
      if (t >= 0 && t <= max && u >= 0 && u <= 1) f(t, this.owner[id], (sx * -dz + sz * dx) / Math.hypot(sx, sz), id);
    }
  }
  ray(x: number, z: number, dx: number, dz: number, max: number): number { let b = max; this.hits(x, z, dx, dz, max, (t) => { if (t < b) b = t; }); return b; }
  /** does the segment cross anything accepted by `ok`? */
  blocked(ax: number, az: number, bx: number, bz: number, ok?: (owner: number, seg: number) => boolean): boolean {
    const s = this.s;
    for (const id of this.query(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz))) { const i = id * 4; if (cross(ax, az, bx, bz, s[i], s[i + 1], s[i + 2], s[i + 3]) && (!ok || ok(this.owner[id], id))) return true; }
    return false;
  }
}

/** Solid building footprints of a block: walls for rays, and point-in-building. */
export class Walls {
  readonly grid: HitGrid; private boxes: HitGrid; private rings: number[][][] = [];
  constructor(ctx: BlockContext) {
    this.grid = new HitGrid(ctx.rect); this.boxes = new HitGrid(ctx.rect, 32);
    for (const { f, rings } of ctx.buildings) {
      if (f.cls === 'roof' || f.cls === 'carport' || f.p.is_underground === true || Number(f.p.min_height ?? 0) > 2 || Number(f.p.min_floor ?? 0) > 0) continue; // canopies: people walk below
      const id = this.rings.length; this.rings.push(rings); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const r of rings) this.grid.addRing(r, id); const r = rings[0];
      for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); }
      this.boxes.add(x0, z0, x1, z1, id);
    }
  }
  inside(x: number, z: number): boolean {
    const b = this.boxes.s;
    for (const id of this.boxes.query(x, z, x, z)) {
      if (x < b[id * 4] || z < b[id * 4 + 1] || x > b[id * 4 + 2] || z > b[id * 4 + 3]) continue; let c = false;
      for (const r of this.rings[id]) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
      if (c) return true;
    }
    return false;
  }
  /** metres of a line that run inside buildings */
  insideLength(p: number[]): number { const l = new Line(p), n = Math.max(1, Math.ceil(l.len / 2)); let c = 0; for (let i = 0; i < n; i++) { const [x, z] = l.at(((i + 0.5) * l.len) / n); if (this.inside(x, z)) c++; } return (c * l.len) / n; }
}

// --- heights -----------------------------------------------------------------------------
/** is this edge below the street (as opposed to `tunnel` at level 0, which means a passage through a building) */
export const isUnder = (e: RoadEdge) => e.level < 0 && (e.tunnel || e.covered || e.kind === 'rail' || !e.car) || (e.tunnel && e.kind === 'rail') || (e.tunnel && e.level < 0);
/** Surface height of an edge: deck where there is one, otherwise land. Bridges without a deck get a straight deck between their abutments. */
export class Heights {
  private flat = new Map<string, { x: number; z: number; y: number }[]>();
  constructor(readonly ctx: BlockContext, readonly decks: DeckLike | null) {
    const at = new Map<string, RoadEdge[]>(), link = (k: string, e: RoadEdge) => { const l = at.get(k); if (l) l.push(e); else at.set(k, [e]); };
    for (const e of ctx.edges) if (e.kind !== 'water') { link(e.a, e); link(e.b, e); }
    const seen = new Set<string>();
    for (const e0 of ctx.edges) {
      if (!e0.bridge || seen.has(e0.id)) continue;
      const group = [e0], ends: { x: number; z: number; y: number }[] = []; seen.add(e0.id);
      for (let i = 0; i < group.length; i++) { const e = group[i]; for (const [k, j] of [[e.a, 0], [e.b, e.pts.length - 2]] as const) { const l = at.get(k)!; if (l.length === 1 || l.some((o) => !o.bridge)) { const x = e.pts[j], z = e.pts[j + 1]; ends.push({ x, z, y: ctx.y(x, z) }); } for (const o of l) if (o.bridge && !seen.has(o.id)) { seen.add(o.id); group.push(o); } } }
      if (ends.length) for (const e of group) this.flat.set(e.id, ends);
    }
  }
  at(e: RoadEdge, x: number, z: number): number {
    const d = this.decks?.y(e.id, x, z); if (d !== undefined && Number.isFinite(d)) return d;
    const f = e.bridge ? this.flat.get(e.id) : undefined; if (!f) return this.ctx.y(x, z);
    let w = 0, s = 0; for (const p of f) { const q = 1 / (Math.hypot(p.x - x, p.z - z) + 0.5); w += q; s += q * p.y; } return s / w;
  }
}

/** xz pairs -> xyz with points at most `step` apart where the height bends, `y` sampled along the way */
export function drape(p: number[], y: (x: number, z: number, s: number) => number, step = 12, tol = 0.06): number[] {
  const o: number[] = [], y0 = y(p[0], p[1], 0); o.push(p[0], y0, p[1]); let acc = 0, py = y0;
  const split = (ax: number, ay: number, az: number, bx: number, by: number, bz: number, s0: number, s1: number, depth: number) => {
    const mx = (ax + bx) / 2, mz = (az + bz) / 2, sm = (s0 + s1) / 2, my = y(mx, mz, sm);
    if (s1 - s0 > step && (Math.abs(ay - by) > 0.02 || Math.abs(my - ay) > 0.02) || (depth < 4 && s1 - s0 > 3 && Math.abs(my - (ay + by) / 2) > tol)) { split(ax, ay, az, mx, my, mz, s0, sm, depth + 1); o.push(mx, my, mz); split(mx, my, mz, bx, by, bz, sm, s1, depth + 1); }
  };
  for (let i = 2; i < p.length; i += 2) {
    const ax = p[i - 2], az = p[i - 1], bx = p[i], bz = p[i + 1], l = Math.hypot(bx - ax, bz - az); if (l < 0.01 && i < p.length - 2) continue;
    const by = y(bx, bz, acc + l); split(ax, py, az, bx, by, bz, acc, acc + l, 0); o.push(bx, by, bz); acc += l; py = by;
  }
  return o;
}

// --- writer ------------------------------------------------------------------------------
export interface PartEdge { a: number; b: number; kind: number; p: number[] /* xyz.. */; name: number; x?: number[] /* extra per-edge attributes */ }
/** Collects nodes and edges in world space, then clips them exactly to the block and packs typed arrays. */
export class PartBuilder {
  readonly pos: number[] = []; readonly edges: PartEdge[] = []; readonly names: string[] = ['']; private nameId = new Map<string, number>([['', 0]]);
  constructor(readonly rect: Rect) {}
  node(x: number, y: number, z: number): number { this.pos.push(x, y, z); return this.pos.length / 3 - 1; }
  name(s: string | undefined): number { const t = s ?? ''; let i = this.nameId.get(t); if (i === undefined) { if (this.names.length > 65000) return 0; this.nameId.set(t, (i = this.names.length)); this.names.push(t); } return i; }
  edge(a: number, b: number, kind: number, p: number[], name: number, x?: number[]) { if (p.length >= 6) this.edges.push({ a, b, kind, p, name, x }); }
  finish(): { part: NetPart; extra: number[][] } {
    const { x0, z0, x1, z1 } = this.rect, inside = (x: number, z: number) => x >= x0 && x <= x1 && z >= z0 && z <= z1, out: PartEdge[] = [], P = this.pos, border: number[] = [];
    const bnode = (q: number[], i: number) => { const n = this.node(q[i], q[i + 1], q[i + 2]); border.push(n); return n; };
    for (const e of this.edges) {
      const p = e.p; let all = true; for (let i = 0; i < p.length && all; i += 3) all = inside(p[i], p[i + 2]);
      if (all) { out.push(e); continue; }
      let cur: number[] | null = null, a = -1; const flush = (b: number) => { if (cur && cur.length >= 6) out.push({ ...e, a, b, p: cur }); cur = null; };
      for (let i = 3; i < p.length; i += 3) {
        const ax = p[i - 3], ay = p[i - 2], az = p[i - 1], dx = p[i] - ax, dy = p[i + 1] - ay, dz = p[i + 2] - az; let t0 = 0, t1 = 1, k0 = -1, k1 = -1; // Liang-Barsky; k = side hit
        const side = [ax - x0, x1 - ax, az - z0, z1 - az], dir = [-dx, dx, -dz, dz];
        for (let k = 0; k < 4 && t0 <= t1; k++) { if (Math.abs(dir[k]) < 1e-12) { if (side[k] < 0) t0 = 2; } else { const t = side[k] / dir[k]; if (dir[k] < 0) { if (t > t0) { t0 = t; k0 = k; } } else if (t < t1) { t1 = t; k1 = k; } } }
        if (t0 > t1) { flush(-1); continue; }
        const pt = (t: number, k: number) => [k === 0 ? x0 : k === 1 ? x1 : ax + dx * t, ay + dy * t, k === 2 ? z0 : k === 3 ? z1 : az + dz * t];
        if (!cur) { cur = pt(t0, k0); a = k0 < 0 && i === 3 ? e.a : bnode(cur, 0); }
        cur.push(...pt(t1, k1));
        if (k1 >= 0) flush(bnode(cur, cur.length - 3));
      }
      if (cur) flush(e.b);
    }
    // compact
    const E = out.filter((e) => e.a >= 0 && e.b >= 0), map = new Int32Array(P.length / 3).fill(-1); let n = 0, nv = 0;
    for (const e of E) { if (map[e.a] < 0) map[e.a] = n++; if (map[e.b] < 0) map[e.b] = n++; nv += e.p.length / 3; }
    const part: NetPart = { node: new Float32Array(n * 3), a: new Uint32Array(E.length), b: new Uint32Array(E.length), kind: new Uint8Array(E.length), len: new Float32Array(E.length), geo: new Uint32Array(E.length + 1), v: new Float32Array(nv * 3), name: new Uint16Array(E.length), names: this.names, border: new Uint32Array(border.filter((b) => map[b] >= 0).map((b) => map[b])) };
    for (let i = 0; i < map.length; i++) if (map[i] >= 0) part.node.set([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], map[i] * 3);
    let v = 0;
    E.forEach((e, i) => {
      part.a[i] = map[e.a]; part.b[i] = map[e.b]; part.kind[i] = e.kind; part.name[i] = e.name; part.geo[i] = v; let l = 0; const p = e.p;
      for (let k = 3; k < p.length; k += 3) l += Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2], p[k + 2] - p[k - 1]);
      part.len[i] = l; part.v.set(p, v * 3); v += p.length / 3;
    });
    part.geo[E.length] = v;
    return { part, extra: E.map((e) => e.x ?? []) };
  }
}

/** joins edges at nodes where only two alike edges meet (pedestrian crossings split streets into dozens of pieces) */
export function mergeChains(P: PartBuilder, same: (x: number[], y: number[]) => boolean, directed: (x: number[]) => boolean) {
  const at = new Map<number, number[]>(), E = P.edges, dead = new Set<number>(), link = (n: number, i: number) => { const l = at.get(n); if (l) l.push(i); else at.set(n, [i]); };
  E.forEach((e, i) => { link(e.a, i); link(e.b, i); });
  const flip = (e: PartEdge) => { const q: number[] = []; for (let i = e.p.length - 3; i >= 0; i -= 3) q.push(e.p[i], e.p[i + 1], e.p[i + 2]); e.p = q; [e.a, e.b] = [e.b, e.a]; };
  for (const [n, l] of at) {
    if (l.length !== 2 || l[0] === l[1]) continue; let i = l[0], j = l[1]; const e = E[i], f = E[j]; if (e.kind !== f.kind || e.name !== f.name || !same(e.x ?? [], f.x ?? []) || e.a === e.b || f.a === f.b) continue;
    const dir = directed(e.x ?? []); if (dir) { if (e.b === n && f.a === n) { /* in order */ } else if (f.b === n && e.a === n) [i, j] = [j, i]; else continue; } else { if (e.b !== n) flip(e); if (f.a !== n) flip(f); }
    const A = E[i], B = E[j]; if (A.a === B.b) continue; const la = A.p.length, lb = B.p.length; if (A.x && B.x) A.x = A.x.map((v, k) => (v * la + B.x![k] * lb) / (la + lb)); // widths may differ a little: average
    A.p.push(...B.p.slice(3)); A.b = B.b; dead.add(j); const k = at.get(B.b)!; k[k.indexOf(j)] = i; at.set(n, []);
  }
  if (dead.size) { const k = E.filter((_, i) => !dead.has(i)); E.length = 0; for (const e of k) E.push(e); }
}
