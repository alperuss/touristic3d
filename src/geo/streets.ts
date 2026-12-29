/**
 * Street surfaces of one block: edges are joined to chains between real junctions, get smooth widths and pavements that reach to
 * the house fronts, and are emitted as many simple polygons per layer (`Overlay` turns them into areas). Junction corners are
 * built from the angles of the arms, so kerbs are rounded with a radius that fits the street.
 */
import type { BlockContext } from './context';
import { Place } from './decks';
import { lengths, sector, soften, strip, valueAt, type Profile } from './polyops';
import type { Rect } from './frame';
import { isFootClass, type RoadEdge } from './roads';

export const enum Paving { Asphalt, Cobble, Dirt, Plaza, Pavement }
export interface Run { e: RoadEdge; rev: boolean; s0: number; s1: number; hw: number; l: number; r: number /* pavement widths left/right of the chain */ }
export interface Chain {
  id: number; runs: Run[]; pts: number[]; cum: Float64Array; len: number; a: string; b: string;
  car: boolean; minor: boolean /* driveways, alleys: pavements run across them */; paving: Paving; hw: Profile;
  /** metres from each end that belong to the junction */
  set: [number, number]; /** the same for centre lines, which run past small side streets */ paint: [number, number]; ends: [Node, Node];
}
export interface Arm { c: Chain; end: 0 | 1; dx: number; dz: number; ang: number; hw: number; /** pavement on the clockwise / counter-clockwise side seen from the node */ cw: number; ccw: number }
export interface Node { id: string; x: number; z: number; arms: Arm[] /* clockwise */; signal: boolean }

/** Segments (house walls, mapped pavements) for short perpendicular looks from the street. */
export class Looks {
  private start: Int32Array; private item: Int32Array; private nx: number; private nz: number; private x0: number; private z0: number; private readonly k = 1 / 8;
  constructor(rect: Rect, private s: Float64Array) {
    this.x0 = rect.x0 - 60; this.z0 = rect.z0 - 60; this.nx = Math.ceil((rect.x1 - rect.x0 + 120) * this.k) + 1; this.nz = Math.ceil((rect.z1 - rect.z0 + 120) * this.k) + 1;
    const c = new Int32Array(this.nx * this.nz + 1), N = s.length / 4; for (let i = 0; i < N; i++) this.each(i, (q) => { c[q + 1]++; }); for (let i = 1; i < c.length; i++) c[i] += c[i - 1];
    this.item = new Int32Array(c[c.length - 1]); const at = c.slice(); for (let i = 0; i < N; i++) this.each(i, (q) => { this.item[at[q]++] = i; }); this.start = c;
  }
  static walls(ctx: BlockContext) {
    let n = 0; for (const b of ctx.buildings) n += b.rings[0].length / 2; const s = new Float64Array(n * 4); n = 0;
    for (const b of ctx.buildings) { const r = b.rings[0]; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { s[n++] = r[j]; s[n++] = r[j + 1]; s[n++] = r[i]; s[n++] = r[i + 1]; } } return new Looks(ctx.rect, s);
  }
  static lines(rect: Rect, l: ArrayLike<number>[]) { const s: number[] = []; for (const p of l) for (let i = 2; i < p.length; i += 2) s.push(p[i - 2], p[i - 1], p[i], p[i + 1]); return new Looks(rect, Float64Array.from(s)); }
  private each(i: number, f: (c: number) => void) {
    const s = this.s, q = i * 4, a = Math.max(0, Math.floor((Math.min(s[q], s[q + 2]) - this.x0) * this.k)), b = Math.min(this.nx - 1, Math.floor((Math.max(s[q], s[q + 2]) - this.x0) * this.k)), c = Math.max(0, Math.floor((Math.min(s[q + 1], s[q + 3]) - this.z0) * this.k)), d = Math.min(this.nz - 1, Math.floor((Math.max(s[q + 1], s[q + 3]) - this.z0) * this.k));
    for (let z = c; z <= d; z++) for (let x = a; x <= b; x++) f(z * this.nx + x);
  }
  /** distance to the first wall, or `max` */
  ray(x: number, z: number, dx: number, dz: number, max: number): number {
    let best = max; const s = this.s, ex = x + dx * max, ez = z + dz * max, a = Math.max(0, Math.floor((Math.min(x, ex) - this.x0) * this.k)), b = Math.min(this.nx - 1, Math.floor((Math.max(x, ex) - this.x0) * this.k)), c = Math.max(0, Math.floor((Math.min(z, ez) - this.z0) * this.k)), d = Math.min(this.nz - 1, Math.floor((Math.max(z, ez) - this.z0) * this.k));
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) for (let q = this.start[j * this.nx + i], e = this.start[j * this.nx + i + 1]; q < e; q++) {
      const w = this.item[q] * 4, vx = s[w + 2] - s[w], vz = s[w + 3] - s[w + 1], det = vx * dz - vz * dx; if (det < 1e-9 && det > -1e-9) continue;
      const px = s[w] - x, pz = s[w + 1] - z, t = (vx * pz - vz * px) / det; if (t < 0 || t >= best) continue; const u = (dx * pz - dz * px) / det; if (u >= 0 && u <= 1) best = t;
    }
    return best;
  }
}

const MINOR = new Set(['driveway', 'parking_aisle', 'alley']);
export const isMinor = (e: RoadEdge) => MINOR.has(e.sub) || ((e.cls === 'service' || e.cls === 'track') && !e.name);
const RANK: Record<string, number> = { motorway: 6, trunk: 5, primary: 4, secondary: 3, tertiary: 2, residential: 1, unclassified: 1, living_street: 1 };
export const rankOf = (c: Chain) => RANK[c.runs[0].e.cls] ?? 0;
/** joins edges into maximal chains; `same` decides whether two edges may share one */
export function buildChains(edges: RoadEdge[], paving: (e: RoadEdge) => Paving, same: (a: RoadEdge, b: RoadEdge) => boolean): { chains: Chain[]; nodes: Map<string, Node> } {
  const at = new Map<string, { i: number; end: 0 | 1 }[]>(), link = (k: string, i: number, end: 0 | 1) => { const l = at.get(k); if (l) l.push({ i, end }); else at.set(k, [{ i, end }]); };
  edges.forEach((e, i) => { link(e.a, i, 0); link(e.b, i, 1); });
  const dir = (e: RoadEdge, end: 0 | 1) => { const p = e.pts, n = p.length, dx = end ? p[n - 4] - p[n - 2] : p[2] - p[0], dz = end ? p[n - 3] - p[n - 1] : p[3] - p[1], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; };
  /** the edge that continues `i` beyond its end, or -1 */
  const onward = (i: number, end: 0 | 1): { i: number; end: 0 | 1 } | null => {
    const l = at.get(end ? edges[i].b : edges[i].a)!; if (l.length !== 2) return null; const o = l[0].i === i && l[0].end === end ? l[1] : l[0]; if (o.i === i || !same(edges[i], edges[o.i])) return null;
    const [ax, az] = dir(edges[i], end), [bx, bz] = dir(edges[o.i], o.end); return ax * bx + az * bz < -0.2 ? o : null; // not around hairpins
  };
  const used = new Uint8Array(edges.length), chains: Chain[] = [], nodes = new Map<string, Node>();
  for (let i0 = 0; i0 < edges.length; i0++) {
    if (used[i0]) continue; let i = i0, back: 0 | 1 = 0; for (let k = 0; k < 4000; k++) { const o = onward(i, back); if (!o || o.i === i0) break; i = o.i; back = (1 - o.end) as 0 | 1; }
    const list: { e: RoadEdge; rev: boolean }[] = []; let end = (1 - back) as 0 | 1; const a = back ? edges[i].b : edges[i].a; let b = a;
    for (;;) { used[i] = 1; list.push({ e: edges[i], rev: end === 0 }); b = end ? edges[i].b : edges[i].a; const o = onward(i, end); if (!o || used[o.i]) break; i = o.i; end = (1 - o.end) as 0 | 1; }
    const raw: number[] = [], runs: Run[] = []; let acc = 0;
    for (const { e, rev } of list) {
      const p = e.pts, n = p.length; let l = 0; for (let k = 0; k < n; k += 2) { const q = rev ? n - 2 - k : k, x = p[q], z = p[q + 1], m = raw.length; if (k) l += Math.hypot(x - raw[m - 2], z - raw[m - 1]); if (!m || Math.hypot(x - raw[m - 2], z - raw[m - 1]) > 1e-3) raw.push(x, z); }
      runs.push({ e, rev, s0: acc, s1: acc + l, hw: e.hw, l: rev ? e.sr : e.sl, r: rev ? e.sl : e.sr }); acc += l;
    }
    if (raw.length < 4 || acc < 0.3) continue;
    const pts = soften(raw), cum = lengths(pts), len = cum[cum.length - 1], k = len / acc; for (const r of runs) { r.s0 *= k; r.s1 *= k; }
    const e0 = list[0].e; chains.push({ id: chains.length, runs, pts, cum, len, a, b, car: e0.car, minor: e0.car && isMinor(e0), paving: paving(e0), hw: [0, e0.hw], set: [0, 0], paint: [0, 0], ends: null as unknown as [Node, Node] });
  }
  for (const c of chains) { evenOut(c); c.hw = widths(c, (r) => r.hw); }
  for (const c of chains) {
    const mk = (id: string, end: 0 | 1): Node => {
      const p = c.pts, n = p.length, x = end ? p[n - 2] : p[0], z = end ? p[n - 1] : p[1]; let N = nodes.get(id); if (!N) nodes.set(id, (N = { id, x, z, arms: [], signal: false }));
      // direction over the first metres, short first pieces are mostly digitising noise
      let k = end ? n - 4 : 2; while (Math.hypot(p[k] - x, p[k + 1] - z) < 1.5 && (end ? k > 1 : k < n - 2)) k += end ? -2 : 2; const l = Math.hypot(p[k] - x, p[k + 1] - z) || 1, dx = (p[k] - x) / l, dz = (p[k + 1] - z) / l, r = c.runs[end ? c.runs.length - 1 : 0];
      N.arms.push({ c, end, dx, dz, ang: Math.atan2(dz, dx), hw: r.hw, cw: end ? r.l : r.r, ccw: end ? r.r : r.l }); return N;
    };
    c.ends = [mk(c.a, 0), mk(c.b, 1)];
  }
  for (const n of nodes.values()) n.arms.sort((p, q) => p.ang - q.ang);
  return { chains, nodes };
}

/** removes width noise: the per-edge widths come from measuring house fronts and jump at every connector */
function evenOut(c: Chain) {
  const R = c.runs, n = R.length; if (n < 2) return;
  // near junctions no house front is in sight and the raw data drops the pavement there
  for (const k of ['l', 'r'] as const) for (let i = 0; i < n; i++) if (R[i][k] < 0.3 && R[i].s1 - R[i].s0 < 28) { const p = i ? R[i - 1][k] : 0, q = i < n - 1 ? R[i + 1][k] : 0; if (p || q) R[i][k] = p && q ? Math.min(p, q) : p || q; }
  for (const k of ['hw', 'l', 'r'] as const) {
    const tol = k === 'hw' ? 0.45 : 0.6;
    // stretches too short to be a real change take over from the longer neighbour
    for (let i = 0; i < n; i++) if (R[i].s1 - R[i].s0 < 7) { const p = R[i - 1], q = R[i + 1], o = !p ? q : !q ? p : p.s1 - p.s0 > q.s1 - q.s0 ? p : q; if (k === 'hw' ? o.hw < R[i].hw || o.hw - R[i].hw < 0.8 : true) R[i][k] = o[k]; }
    for (let i = 0; i < n;) { let j = i, w = 0, s = 0, lo = R[i][k], hi = lo; while (j < n && Math.max(hi, R[j][k]) - Math.min(lo, R[j][k]) < tol && R[j][k] > 0 === R[i][k] > 0) { const l = R[j].s1 - R[j].s0; hi = Math.max(hi, R[j][k]); lo = Math.min(lo, R[j][k]); w += l; s += l * R[j][k]; j++; } for (let q = i; q < j; q++) R[q][k] = s / (w || 1); i = Math.max(j, i + 1); }
  }
}
/** piecewise constant values with short tapers between them */
export function widths(c: Chain, f: (r: Run) => number): Profile {
  const o: number[] = [0, f(c.runs[0])];
  for (let i = 1; i < c.runs.length; i++) { const p = c.runs[i - 1], q = c.runs[i], a = f(p), b = f(q); if (Math.abs(a - b) < 0.01) continue; const t = Math.min(0.8 + 2 * Math.abs(a - b), (p.s1 - p.s0) * 0.45, (q.s1 - q.s0) * 0.45); o.push(q.s0 - t, a, q.s0 + t, b); }
  o.push(c.len, f(c.runs[c.runs.length - 1])); return o;
}

type Emit = (ring: number[]) => void;
/** clockwise gaps between neighbouring arms: rounded kerb where they meet at an angle, pies on the outside of bends */
export function junction(n: Node, road: (ring: number[], a: Arm, b: Arm) => void, pavement: ((ring: number[]) => void) | null) {
  const A = n.arms, m = A.length; if (m < 2) return;
  for (let i = 0; i < m; i++) {
    const a = A[i], b = A[(i + 1) % m], ph = b.ang - a.ang + (i === m - 1 ? Math.PI * 2 : 0);
    const ha = a.hw, hb = b.hw;
    if (ph > Math.PI + 0.03) {
      const sw = Math.min(ph - Math.PI, Math.PI * 1.2), a0 = a.ang + Math.PI / 2; road(sector(n.x, n.z, a0, sw, ha, hb), a, b);
      if (pavement && a.cw > 0.3 && b.ccw > 0.3) pavement(sector(n.x, n.z, a0, sw, ha + a.cw, hb + b.ccw)); continue;
    }
    if (ph > Math.PI - 0.12 || ph < 0.2) continue;
    // kerb lines meet at P: da along arm a, db along arm b
    const s = Math.sin(ph), k = Math.cos(ph), da = Math.max(0, (hb + ha * k) / s), db = Math.max(0, (ha + hb * k) / s), la = a.c.len * 0.5, lb = b.c.len * 0.5, tn = Math.tan(ph / 2);
    if (!a.c.minor || b.c.minor) b.c.set[b.end] = Math.max(b.c.set[b.end], Math.min(db, lb, 30)); if (!b.c.minor || a.c.minor) a.c.set[a.end] = Math.max(a.c.set[a.end], Math.min(da, la, 30));
    if (!a.c.minor && (rankOf(a.c) > 1 || rankOf(b.c) < 2)) b.c.paint[b.end] = b.c.set[b.end]; if (!b.c.minor && (rankOf(b.c) > 1 || rankOf(a.c) < 2)) a.c.paint[a.end] = a.c.set[a.end];
    const hw = Math.min(ha, hb); let r = hw > 3.4 ? 4 : hw > 2.4 ? 2.4 : 1.2; if (pavement) { const w = Math.min(a.cw, b.ccw); r = Math.min(r, w > 0 ? 0.8 + 1.3 * w : r); } r = Math.min(r, (la - da) * tn, (lb - db) * tn); if (r < 0.35) continue;
    const px = n.x + a.dx * da - a.dz * ha, pz = n.z + a.dz * da + a.dx * ha, t = r / tn, bx = a.dx + b.dx, bz = a.dz + b.dz, bl = Math.hypot(bx, bz) || 1, cd = r / Math.sin(ph / 2), cx = px + (bx / bl) * cd, cz = pz + (bz / bl) * cd, q = 0.35;
    // arc around C from the tangent point on a to the one on b; the polygon reaches a little into both carriageways
    const ring = [px - (bx / bl) * q, pz - (bz / bl) * q, px + a.dx * t + a.dz * q, pz + a.dz * t - a.dx * q], a0 = Math.atan2(-a.dx, a.dz), sweep = Math.PI - ph, ns = Math.max(2, Math.ceil(sweep / 0.3));
    for (let j = 0; j <= ns; j++) { const w = a0 - (sweep * j) / ns; ring.push(cx + Math.cos(w) * r, cz + Math.sin(w) * r); }
    ring.push(px + b.dx * t - b.dz * q, pz + b.dz * t + b.dx * q); road(ring, a, b);
  }
}

export interface Around { walls: Looks; walks: Looks /* centre lines of mapped pavements */; verge: boolean /* grass between kerb and pavement is customary */ }
/**
 * What lies along one side of a street, as offsets from the centre line: `road` = edge of the carriageway (pulled to a wall that
 * almost touches the kerb), `walk` = outer edge of the pavement, reaching to mapped pavements and to the house fronts, `verge` =
 * outer edge of a green strip next to the kerb.
 */
export function frontage(c: Chain, side: 1 | -1, A: Around): { road: Profile; walk: Profile | null; verge: Profile | null } {
  const n = Math.max(1, Math.round(c.len / 3)), h = c.len / n, w = new Float64Array(n), t = new Float64Array(n), g = new Float64Array(n), df = new Float64Array(n), dm = new Float64Array(n), hw = new Float64Array(n), b = new Float64Array(n), W = widths(c, (r) => (side > 0 ? r.l : r.r));
  const street = !c.minor && c.paving !== Paving.Dirt && c.car; let wall = 0, any = false;
  for (let i = 0, j = 1; i < n; i++) {
    const s = (i + 0.5) * h; while (j < c.cum.length - 1 && c.cum[j] < s) j++; const x0 = c.pts[j * 2 - 2], z0 = c.pts[j * 2 - 1], l = c.cum[j] - c.cum[j - 1] || 1e-9, dx = (c.pts[j * 2] - x0) / l, dz = (c.pts[j * 2 + 1] - z0) / l, u = s - c.cum[j - 1], nx = dz * side, nz = -dx * side, x = x0 + dx * u, z = z0 + dz * u;
    hw[i] = valueAt(c.hw, s); b[i] = street ? valueAt(W, s) : 0; if (b[i] < 0.3) b[i] = 0; const a = Math.max(0, hw[i] - 0.6), m = street ? A.walks.ray(x + nx * a, z + nz * a, nx, nz, 9.6) + a : Infinity; dm[i] = m < a + 9.59 ? m : Infinity;
    const max = hw[i] + (street ? Math.max(b[i], dm[i] < 1e3 ? dm[i] - hw[i] + 1.2 : 0) + 6 : 1.6), d = a + A.walls.ray(x + nx * a, z + nz * a, nx, nz, max - a); df[i] = d < max - 1e-3 && d > a + 0.05 ? d : Infinity; if (df[i] < 1e3) wall++;
  }
  const urban = wall > n * 0.55, reach = urban ? 6 : 2.6;
  for (let i = 0; i < n; i++) {
    let o = b[i]; t[i] = hw[i]; const gap = dm[i] - 1.2 - hw[i];
    if (dm[i] < 1e3) { if (A.verge && !urban && gap > 0.9) { g[i] = gap + 0.2; o = 0; } else if (b[i] || gap < 3) o = Math.max(o, gap + 2.4); }
    const d = df[i] - hw[i]; if (d < o + reach && (o > 0 || d < 1.6)) { if (o > 0 && d > 0.55) o = d + 0.25; else if (d < 1.6) { o = 0; t[i] = Math.max(hw[i] - 0.2, hw[i] + d + 0.25); } }
    w[i] = o; if (o || t[i] !== hw[i] || g[i]) any = true;
  }
  if (!any) return { road: c.hw, walk: null, verge: null };
  // past the last house the pavement keeps its width up to the corner
  if (urban) for (const [i0, st] of [[0, 1], [n - 1, -1]]) { let k = i0; while (k >= 0 && k < n && df[k] === Infinity && Math.abs(k - i0) < 6) k += st; if (k !== i0 && k >= 0 && k < n && df[k] < 1e3 && w[k] > 0) for (let i = i0; i !== k; i += st) w[i] = Math.max(w[i], w[k]); }
  // little gaps between houses do not bring the plain width back
  for (let k = 0; k < 2; k++) for (let i = 1; i < n - 1; i++) if (w[i] < w[i - 1] - 0.4 && w[i] < w[i + 1] - 0.4 && w[i] > 0) w[i] = Math.min(w[i - 1], w[i + 1]);
  const steps = (v: Float64Array, add: boolean): Profile => {
    const o: Profile = []; for (let i = 0; i < n;) { let j = i, lo = v[i], hi = v[i]; while (j < n && Math.max(hi, v[j]) - Math.min(lo, v[j]) < 0.35 && v[j] > 0 === v[i] > 0) { lo = Math.min(lo, v[j]); hi = Math.max(hi, v[j]); j++; } const p = i ? i * h + 0.02 : 0, q = j < n ? j * h : c.len; o.push(p, (add ? valueAt(c.hw, p) : 0) + hi, q, (add ? valueAt(c.hw, q) : 0) + hi); i = j; }
    return o;
  };
  return { road: t.some((v, i) => v !== hw[i]) ? steps(t, false) : c.hw, walk: w.some((v) => v > 0) ? steps(w, true) : null, verge: g.some((v) => v > 0) ? steps(g, true) : null };
}
const neg = (p: Profile): Profile => p.map((v, i) => (i % 2 ? -v : v)), less = (p: Profile, d: number): Profile => p.map((v, i) => (i % 2 ? v - d : v));

/** polygons of one street chain */
export function pave(c: Chain, A: Around, road: Emit, pavement: Emit, verge: Emit) {
  const L = frontage(c, 1, A), R = frontage(c, -1, A), inner = less(c.hw, 0.3); strip(c.pts, c.cum, L.road, neg(R.road), road);
  if (L.walk) strip(c.pts, c.cum, L.walk, inner, pavement); if (R.walk) strip(c.pts, c.cum, neg(inner), neg(R.walk), pavement);
  if (L.verge) strip(c.pts, c.cum, L.verge, inner, verge); if (R.verge) strip(c.pts, c.cum, neg(inner), neg(R.verge), verge);
}
/** footway of constant width that may grow to a wall next to it */
export function pavePath(c: Chain, A: Around | null, emit: Emit) {
  if (!A) { strip(c.pts, c.cum, c.hw, neg(c.hw), emit); return; } const L = frontage(c, 1, A), R = frontage(c, -1, A); strip(c.pts, c.cum, L.road, neg(R.road), emit);
}
export const onLand = (place: Map<string, Place>) => (e: RoadEdge) => place.get(e.id) === Place.Land;
export { isFootClass };
