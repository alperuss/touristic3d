/**
 * Polygon helpers on integer centimetres: clipper2-ts wrappers for one-off booleans and offsets, plus our own strip builder
 * (a line with independent, varying left and right offsets), which is what streets and pavements are made of.
 * Rings are flat x,z.. arrays; positive `area2` = clockwise seen from above. Bulk partitions belong into `overlay.ts`.
 */
import { EndType, FillRule, JoinType, difference as cDifference, inflatePaths, intersect as cIntersect, union as cUnion, type Paths64 } from 'clipper2-ts';
import earcut from 'earcut';
import { area2 } from './tiles';

export type Ring = number[];
export const UNIT = 100; // per metre
/** length of a flat vector; the built-in Math.hypot is ten times slower and allocates */
export const hyp = (x: number, z: number) => Math.sqrt(x * x + z * z);

/** metres <-> integer units around an origin, so that a block stays far inside the exact range */
export class Scale {
  constructor(readonly ox: number, readonly oz: number) {}
  ring(r: ArrayLike<number>): Ring { const o = new Array<number>(r.length); for (let i = 0; i < r.length; i += 2) { o[i] = Math.round((r[i] - this.ox) * UNIT); o[i + 1] = Math.round((r[i + 1] - this.oz) * UNIT); } return o; }
  x(v: number) { return v / UNIT + this.ox; }
  z(v: number) { return v / UNIT + this.oz; }
  back(r: ArrayLike<number>): number[] { const o = new Array<number>(r.length); for (let i = 0; i < r.length; i += 2) { o[i] = this.x(r[i]); o[i + 1] = this.z(r[i + 1]); } return o; }
}

const to64 = (rs: Ring[]): Paths64 => rs.map((r) => { const p = []; for (let i = 0; i < r.length; i += 2) p.push({ x: r[i], y: r[i + 1] }); return p; });
const from64 = (ps: Paths64): Ring[] => ps.filter((p) => p.length > 2).map((p) => p.flatMap((q) => [q.x, q.y]));
export const union = (...sets: Ring[][]): Ring[] => from64(cUnion(to64(sets.flat()), FillRule.NonZero));
export const difference = (a: Ring[], b: Ring[]): Ring[] => (b.length ? from64(cDifference(to64(a), to64(b), FillRule.NonZero)) : a);
export const intersection = (a: Ring[], b: Ring[]): Ring[] => from64(cIntersect(to64(a), to64(b), FillRule.NonZero));
/** grows (or shrinks) polygons by `d` units with round corners */
export const inflate = (a: Ring[], d: number): Ring[] => from64(inflatePaths(to64(a), d, JoinType.Round, EndType.Polygon, 2, 8));
/** open lines to polygons of half width `d` units */
export const bufferLines = (a: Ring[], d: number, cap: 'round' | 'butt' = 'butt'): Ring[] => from64(inflatePaths(to64(a), d, JoinType.Round, cap === 'round' ? EndType.Round : EndType.Butt, 2, 8));

/** Groups loose rings (outer clockwise, holes counter-clockwise) into polygons with holes. */
export function group(rs: Ring[]): Ring[][] {
  const outer = rs.filter((r) => area2(r) > 0).map((r) => [r]), box = outer.map(([r]) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); b = Math.min(b, r[i + 1]); d = Math.max(d, r[i + 1]); } return [a, b, c, d, area2(r)]; });
  for (const h of rs) { if (area2(h) >= 0) continue; let best = -1; for (let i = 0; i < outer.length; i++) { const b = box[i]; if (h[0] < b[0] || h[1] < b[1] || h[0] > b[2] || h[1] > b[3] || (best >= 0 && b[4] > box[best][4])) continue; if (inRing(outer[i][0], h[0], h[1])) best = i; } if (best >= 0) outer[best].push(h); }
  return outer;
}
export function inRing(r: ArrayLike<number>, x: number, z: number): boolean { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const a = r[i + 1], b = r[j + 1]; if (a > z !== b > z && x < ((r[j] - r[i]) * (z - a)) / (b - a) + r[i]) c = !c; } return c; }
export const inRings = (rs: ArrayLike<number>[], x: number, z: number) => { let c = false; for (const r of rs) if (inRing(r, x, z)) c = !c; return c; };

/** up-facing triangles (indices into the concatenated rings) of one polygon with holes */
export function triangles(poly: ArrayLike<number>[]): { v: number[]; index: number[] } {
  const v: number[] = [], holes: number[] = []; for (const [i, r] of poly.entries()) { if (i) holes.push(v.length / 2); for (let k = 0; k < r.length; k++) v.push(r[k]); }
  const t = earcut(v, holes); for (let i = 0; i < t.length; i += 3) { const a = t[i] * 2, b = t[i + 1] * 2, c = t[i + 2] * 2; if ((v[b] - v[a]) * (v[c + 1] - v[a + 1]) - (v[b + 1] - v[a + 1]) * (v[c] - v[a]) > 0) { const s = t[i + 1]; t[i + 1] = t[i + 2]; t[i + 2] = s; } }
  return { v, index: t };
}

// --- lines with width --------------------------------------------------------------------
/** Offsets along a line, piecewise linear in arc length: s0,v0,s1,v1.. (s ascending). Positive = left = (dz,-dx). */
export type Profile = number[];
export function valueAt(p: Profile, s: number): number {
  const n = p.length; if (s <= p[0]) return p[1]; if (s >= p[n - 2]) return p[n - 1];
  let i = 2; while (p[i] < s) i += 2; const a = p[i - 2], b = p[i]; return b - a < 1e-9 ? p[i + 1] : p[i - 1] + ((p[i + 1] - p[i - 1]) * (s - a)) / (b - a);
}
export function arc(cum: ArrayLike<number>, p: ArrayLike<number>, s: number): [number, number] {
  let i = 1; const n = p.length / 2; while (i < n - 1 && cum[i] < s) i++; const a = cum[i - 1], t = Math.min(1, Math.max(0, (s - a) / (cum[i] - a || 1e-9))); return [p[i * 2 - 2] + (p[i * 2] - p[i * 2 - 2]) * t, p[i * 2 - 1] + (p[i * 2 + 1] - p[i * 2 - 1]) * t];
}
export function lengths(p: ArrayLike<number>): Float64Array { const n = p.length / 2, c = new Float64Array(n); for (let i = 1; i < n; i++) c[i] = c[i - 1] + hyp(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]); return c; }

/** Replaces corners by short curves where the line bends 8..40 degrees, so kerbs and paint do not look like a polygon. */
export function soften(p: number[], cut = 4): number[] {
  const n = p.length / 2; if (n < 3) return p; const o = [p[0], p[1]];
  for (let i = 1; i < n - 1; i++) {
    const x = p[i * 2], z = p[i * 2 + 1], ax = x - p[i * 2 - 2], az = z - p[i * 2 - 1], bx = p[i * 2 + 2] - x, bz = p[i * 2 + 3] - z, la = hyp(ax, az), lb = hyp(bx, bz), th = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz)), d = Math.min(cut, la * 0.42, lb * 0.42);
    if (th < 0.12 || th > 0.72 || d < 0.8) { o.push(x, z); continue; }
    const px = x - (ax / la) * d, pz = z - (az / la) * d, qx = x + (bx / lb) * d, qz = z + (bz / lb) * d, k = th > 0.35 ? 3 : 2;
    for (let j = 0; j <= k; j++) { const t = j / k, u = 1 - t; o.push(u * u * px + 2 * u * t * x + t * t * qx, u * u * pz + 2 * u * t * z + t * t * qz); }
  }
  o.push(p[n * 2 - 2], p[n * 2 - 1]); return o;
}

/** pie from (x,z): radius r0 at angle a0 to r1 at a0+sweep (angles as atan2(dz,dx), sweep > 0 = clockwise from above) */
export function sector(x: number, z: number, a0: number, sweep: number, r0: number, r1: number): number[] {
  const n = Math.max(1, Math.ceil(sweep / 0.32)), o = [x, z]; for (let i = 0; i <= n; i++) { const t = i / n, a = a0 + sweep * t, r = (r0 + (r1 - r0) * t) / (i === 0 || i === n ? 1 : Math.cos(sweep / n / 2) ** 0.5); o.push(x + Math.cos(a) * r, z + Math.sin(a) * r); } return o;
}

/**
 * Area between two offset lines of `p` (left offset `hi` >= `lo`), as one or more clockwise rings. Outer bends are rounded, inner
 * bends mitred; where a bend is tighter than the offset allows, the strip is cut there and the gap closed with a pie.
 */
export function strip(p: ArrayLike<number>, cum: ArrayLike<number>, hi: Profile, lo: Profile, emit: (ring: number[]) => void) {
  const n = p.length / 2, L = cum[n - 1]; if (n < 2 || L < 0.02) return;
  // stations: line vertices + profile breaks
  const st: number[] = []; { let a = 0, b = 0, c = 0, last = -1; const A = hi.length, B = lo.length; while (a < n || b < A || c < B) { const u = a < n ? cum[a] : Infinity, v = b < A ? hi[b] : Infinity, w = c < B ? lo[c] : Infinity, s = Math.min(u, v, w); if (u === s) a++; if (v === s) b += 2; if (w === s) c += 2; if (s < 0 || s > L) continue; if (s - last > 5e-3 || last < 0) { st.push(s); last = s; } } if (L - last > 1e-6) { if (L - last < 5e-3 && st.length > 1) st[st.length - 1] = L; else st.push(L); } }
  const up: number[] = [], dn: number[] = [], flush = () => { if (up.length >= 4) { const r = up.slice(); for (let i = dn.length - 2; i >= 0; i -= 2) r.push(dn[i], dn[i + 1]); emit(r); } up.length = dn.length = 0; };
  let seg = 1, ih = 2, il = 2; const val = (q: Profile, s: number, i: number) => { const m = q.length; if (s <= q[0]) return q[1]; if (s >= q[m - 2]) return q[m - 1]; const a = q[i - 2], b = q[i]; return b - a < 1e-9 ? q[i + 1] : q[i - 1] + ((q[i + 1] - q[i - 1]) * (s - a)) / (b - a); };
  const breaks = (q: Profile, s: number, i: number) => { for (let k = Math.max(0, i - 2); k < q.length && q[k] <= s + 5e-3; k += 2) if (q[k] >= s - 5e-3) { const a = k ? (q[k + 1] - q[k - 1]) / (q[k] - q[k - 2] || 1e-9) : 0, b = k < q.length - 2 ? (q[k + 3] - q[k + 1]) / (q[k + 2] - q[k] || 1e-9) : 0; if (Math.abs(a - b) > 1e-6) return true; } return false; };
  for (const s of st) {
    while (seg < n - 1 && cum[seg] < s - 5e-3) seg++; while (ih < hi.length - 2 && hi[ih] < s) ih += 2; while (il < lo.length - 2 && lo[il] < s) il += 2;
    const h = val(hi, s, ih), l = val(lo, s, il), j = seg * 2, dx = p[j] - p[j - 2], dz = p[j + 1] - p[j - 1], len = hyp(dx, dz) || 1e-9, nx = dz / len, nz = -dx / len, corner = seg < n - 1 && Math.abs(cum[seg] - s) <= 5e-3;
    if (!corner) { // on a straight piece only the side that changes its offset needs a point
      const t = (s - cum[seg - 1]) / (cum[seg] - cum[seg - 1] || 1e-9), x = p[j - 2] + dx * t, z = p[j - 1] + dz * t, end = s < 5e-3 || s > L - 5e-3 || !up.length;
      if (end || breaks(hi, s, ih)) up.push(x + nx * h, z + nz * h); if (end || breaks(lo, s, il)) dn.push(x + nx * l, z + nz * l); continue;
    }
    const x = p[j], z = p[j + 1], ex = p[j + 2] - x, ez = p[j + 3] - z, le = hyp(ex, ez) || 1e-9, mx = ez / le, mz = -ex / le, c = nx * mx + nz * mz, turn = nx * mz - nz * mx; // turn > 0: to the right
    const inner = turn > 0 ? Math.max(0, -Math.min(h, l)) : Math.max(0, h, l), th = Math.abs(Math.atan2(turn, c)), reach = inner * Math.tan(th / 2);
    if (th > 0.05 && (th > 2.6 || reach > 0.92 * Math.min(len, le))) {
      up.push(x + nx * h, z + nz * h); dn.push(x + nx * l, z + nz * l); flush();
      const out = turn > 0 ? h : -l; if (out > 0) { const a = turn > 0 ? Math.atan2(nz, nx) : Math.atan2(-mz, -mx); emit(sector(x, z, a, th, out, out)); }
      up.push(x + mx * h, z + mz * h); dn.push(x + mx * l, z + mz * l); continue;
    }
    const k = 1 / (1 + c), bx = (nx + mx) * k, bz = (nz + mz) * k, m = th > 0.42 ? Math.ceil(th / 0.32) : 0;
    const side = (o: number, to: number[]) => { // outer side of a real corner: arc, else mitre
      if (!m || o * turn <= 0) { to.push(x + bx * o, z + bz * o); return; }
      const a0 = Math.atan2(nz, nx), sg = Math.sign(turn); for (let i = 0; i <= m; i++) { const a = a0 + (sg * th * i) / m, r = i === 0 || i === m ? o : o / Math.sqrt(Math.cos(th / m / 2)); to.push(x + Math.cos(a) * r, z + Math.sin(a) * r); }
    };
    side(h, up); side(l, dn);
  }
  flush();
}
/** constant width ribbon, half width `h` */
export const ribbon = (p: ArrayLike<number>, h: number, emit: (ring: number[]) => void) => { const c = lengths(p); strip(p, c, [0, h], [0, -h], emit); };
