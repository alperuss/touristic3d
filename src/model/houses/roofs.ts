/**
 * Roofs of the model: clean planes over any footprint, each edge with a pencil line. Rings: outer clockwise from above, holes the other
 * way round, outward normal (dz,-dx). The plan comes first, so that walls know how high they go; `emit` writes the surfaces.
 */
import earcut from 'earcut';
import { Edge, Roof } from '../../contracts';
import { clamp, headingOf } from '../../core/math';
import { FAR, type Shell } from './mesh';
import { skeleton, type Skeleton } from './skeleton';

/** Simplified ring: nearly straight corners and tiny edges are gone; an edge keeps the flags of its longest piece. */
export interface Ring { p: number[]; fl: number[] }
export function tidy(p: ArrayLike<number>, fl: ArrayLike<number>, tol: number, min: number, party: boolean): Ring {
  const n = p.length / 2, X: number[] = [], Z: number[] = [], F: number[] = [], W: number[] = [];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; X.push(p[i * 2]); Z.push(p[i * 2 + 1]); F.push(fl[i]); W.push(Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1])); }
  for (let i = 0, calm = 0; calm < X.length && X.length > 3;) {
    const m = X.length; i %= m; const a = (i + m - 1) % m, b = (i + 1) % m, dx = X[b] - X[a], dz = Z[b] - Z[a], l = Math.hypot(dx, dz), ex = X[i] - X[a], ez = Z[i] - Z[a], off = l > 1e-3 ? Math.abs(ex * dz - ez * dx) / l : 0;
    if (l > 1e-3 && (off < tol && !(party && (F[a] ^ F[i]) & Edge.Party && W[a] > 1.5 && W[i] > 1.5) || Math.hypot(ex, ez) < min || off < 0.012 && party === false)) { if (W[i] > W[a]) { F[a] = F[i]; W[a] = W[i]; } X.splice(i, 1); Z.splice(i, 1); F.splice(i, 1); W.splice(i, 1); calm = 0; if (i > 0) i--; } else { i++; calm++; }
  }
  const o: number[] = []; for (let i = 0; i < X.length; i++) o.push(X[i], Z[i]); return { p: o, fl: F };
}
export const ringArea = (p: ArrayLike<number>) => { let s = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) s += p[j] * p[i + 1] - p[i] * p[j + 1]; return s / 2; };
/** From afar a nearly rectangular outline is a rectangle of the same area (along its longest edge); null when it would change the house. */
export function boxed(g: Ring, full: number): Ring | null {
  const p = g.p, n = g.fl.length; let L = 0, ux = 1, uz = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], l = Math.hypot(dx, dz); if (l > L) { L = l; ux = dx / l; uz = dz / l; } }
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity; for (let i = 0; i < n; i++) { const u = p[i * 2] * ux + p[i * 2 + 1] * uz, v = p[i * 2 + 1] * ux - p[i * 2] * uz; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
  const k = ringArea(p) / ((u1 - u0) * (v1 - v0)); if (!(k > full)) return null; const w = [0, 0, 0, 0], F = [0, 0, 0, 0], best = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], a = dx * ux + dz * uz, b = dz * ux - dx * uz, s = Math.abs(a) > Math.abs(b) ? (a > 0 ? 0 : 2) : b > 0 ? 1 : 3, l = Math.hypot(dx, dz); if (g.fl[i] & Edge.Party) w[s] += l; else if (l > best[s]) { best[s] = l; F[s] = g.fl[i]; } }
  for (let s = 0; s < 4; s++) if (w[s] > (s & 1 ? v1 - v0 : u1 - u0) * 0.5) F[s] = Edge.Party;
  const f = (1 - Math.sqrt(k)) / 2, du = (u1 - u0) * f, dv = (v1 - v0) * f; u0 += du; u1 -= du; v0 += dv; v1 -= dv; const P = (u: number, v: number) => [u * ux - v * uz, u * uz + v * ux]; return { p: [...P(u0, v0), ...P(u1, v0), ...P(u1, v1), ...P(u0, v1)], fl: F };
}
/** moves every edge outwards by off(i) (negative = inwards) */
export function shift(p: number[], off: (i: number) => number): number[] {
  const n = p.length / 2, o: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n; let ax = p[i * 2] - p[a * 2], az = p[i * 2 + 1] - p[a * 2 + 1], bx = p[b * 2] - p[i * 2], bz = p[b * 2 + 1] - p[i * 2 + 1]; const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1; ax /= la; az /= la; bx /= lb; bz /= lb;
    const c = az * bz + ax * bx, oa = off(a), ob = off(i); let sx: number, sz: number;
    if (1 - c * c < 0.01) { const m = Math.abs(oa) > Math.abs(ob) ? oa : ob; sx = az * m; sz = -ax * m; } else { const A = (oa - c * ob) / (1 - c * c), B = (ob - c * oa) / (1 - c * c); sx = az * A + bz * B; sz = -ax * A - bx * B; }
    const l = Math.hypot(sx, sz), lim = 2.6 * Math.max(Math.abs(oa), Math.abs(ob)); if (l > lim && l > 0) { sx *= lim / l; sz *= lim / l; }
    o.push(p[i * 2] + sx, p[i * 2 + 1] + sz);
  }
  return o;
}
const keepsShape = (a: number[], b: number[]) => { const n = a.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; if ((a[j * 2] - a[i * 2]) * (b[j * 2] - b[i * 2]) + (a[j * 2 + 1] - a[i * 2 + 1]) * (b[j * 2 + 1] - b[i * 2 + 1]) <= 0) return false; } return true; };

/** a rectangle, near enough for one ridge and four even hips */
const right = (p: number[]) => { const e = (i: number) => [p[((i + 1) & 3) * 2] - p[i * 2], p[((i + 1) & 3) * 2 + 1] - p[i * 2 + 1]], a = e(0), b = e(1), c = e(2), d = e(3), A = Math.hypot(...a), B = Math.hypot(...b); return Math.abs(a[0] * b[0] + a[1] * b[1]) < 0.05 * A * B && Math.abs(Math.hypot(...c) / A - 1) < 0.05 && Math.abs(Math.hypot(...d) / B - 1) < 0.05; };

export interface RoofIn {
  rings: Ring[]; roof: Roof; top: number; rise: number; axis: number; near: boolean; /** eaves and parapets */ trim: boolean; part: boolean; canopy: boolean; gableFront: boolean;
  /** > 0: steep band of this depth around a flat top (Paris) */ band: number; overhang: number; parapet: number;
  roofRgb: number; trimRgb: number; wallRgb: number; capRgb: number; /** parts of the kit: glass that is lit from inside at night */ roofPart?: number; wallPart?: number;
}
/** a gable wall: `pts` = its outline from the eave line upwards, x,y,z.. */
export type Gable = (ring: number, edge: number, pts: number[]) => void;
/** steep side of a truncated roof that may carry a row of windows: corners left foot, right foot, right top, left top */
export type Steep = (ring: number, edge: number, c: number[], nx: number, ny: number, nz: number) => void;

export class RoofPlan {
  eave: number; kind: 'flat' | 'band' | 'skel' | 'quad' | 'lathe' | 'skillion'; sk: Skeleton | null = null; deck: number /* flat part, NaN = none */; cx = 0; cz = 0; area: number; readonly rise: number; /** highest line, for a chimney: x,y,z,dx,dz,length */ ridge: number[] | null = null;
  private dirX = 0; private dirZ = 0; private s0 = 0; private s1 = 1; private inner: number[][] | null = null; private bandD = 0;
  constructor(readonly o: RoofIn) {
    const p = o.rings[0].p, n = p.length / 2; this.area = ringArea(p); for (let i = 1; i < o.rings.length; i++) this.area += ringArea(o.rings[i].p);
    let cx = 0, cz = 0, a = 0; for (let i = 0, j = n - 1; i < n; j = i++) { const c = p[j * 2] * p[i * 2 + 1] - p[i * 2] * p[j * 2 + 1]; a += c; cx += (p[j * 2] + p[i * 2]) * c; cz += (p[j * 2 + 1] + p[i * 2 + 1]) * c; } this.cx = cx / (3 * a || 1); this.cz = cz / (3 * a || 1);
    let kind: RoofPlan['kind'] = 'flat', rise = o.rise; const R = o.roof, holes = o.rings.length > 1;
    if (o.band && this.bandRings(o.band)) kind = 'band';
    else if (rise > 0.25 && this.area > 3) {
      if (R === Roof.Skillion) kind = 'skillion';
      else if (R === Roof.Dome || R === Roof.Onion || R === Roof.Cone || (R === Roof.Pyramidal && !holes)) kind = this.starShaped() ? 'lathe' : 'skel';
      else if (n === 4 && (R === Roof.Gabled || R === Roof.Round) && !holes && keepsShape(p, shift(p, () => -0.3))) kind = 'quad';
      else if (R === Roof.Hipped && n === 4 && !holes && right(p)) kind = 'quad';
      else if (R !== Roof.Flat) kind = 'skel';
      if (kind === 'skel') { this.sk = skeleton(o.rings.map((r) => r.p), o.near ? 60 : 36); if (!this.sk) { kind = 'flat'; for (const k of [1.4, 0.8, 0.45]) if (this.bandRings(rise * k)) { kind = 'band'; break; } } else { const k = rise / this.sk.tmax; if (k > 2.4 && R !== Roof.Mansard && R !== Roof.Pyramidal) rise = this.sk.tmax * 2.4; } }
    }
    if (kind === 'flat') rise = 0; this.kind = kind; this.eave = o.top - rise; this.rise = rise; this.deck = kind === 'flat' ? o.top : kind === 'band' ? o.top : NaN;
    if (kind === 'skillion') { const h = o.axis + Math.PI / 2; this.dirX = Math.sin(h); this.dirZ = -Math.cos(h); this.s0 = Infinity; this.s1 = -Infinity; for (let i = 0; i < n; i++) { const s = p[i * 2] * this.dirX + p[i * 2 + 1] * this.dirZ; this.s0 = Math.min(this.s0, s); this.s1 = Math.max(this.s1, s); } }
  }
  /** inset rings of a truncated roof; party walls keep their line */
  private bandRings(d: number): boolean { const g = this.o.rings, r = g.map((q) => shift(q.p, (i) => (q.fl[i] & Edge.Party ? 0 : -d))); if (r.some((q, i) => !keepsShape(g[i].p, q) || ringArea(q) * ringArea(g[i].p) <= 0) || ringArea(r[0]) < 6) return false; this.inner = r; this.bandD = d; return true; }
  private starShaped() { const p = this.o.rings[0].p, n = p.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; if ((p[i * 2] - this.cx) * (p[j * 2 + 1] - this.cz) - (p[j * 2] - this.cx) * (p[i * 2 + 1] - this.cz) < 0) return false; } return true; }
  /** top of the wall at a point */
  wallTop(x: number, z: number) { return this.kind === 'skillion' ? this.eave + this.rise * clamp((x * this.dirX + z * this.dirZ - this.s0) / (this.s1 - this.s0 || 1), 0, 1) : this.eave; }
  emit(s: Shell, gable: Gable, steep: Steep) {
    s.w.fill(0); s.ink(this.o.roofRgb, this.o.roofPart);
    if (this.kind === 'flat') this.flat(s); else if (this.kind === 'band') this.band(s, gable, steep); else if (this.kind === 'lathe') this.lathe(s); else if (this.kind === 'skillion') this.skillion(s); else if (this.kind === 'quad') this.quad(s, gable); else this.skel(s, gable);
  }
  /** level or evenly sloping surface over whole rings, without lines */
  cap(s: Shell, rings: number[][], y: (x: number, z: number) => number, down = false, nx = 0, ny = 1, nz = 0) {
    const r0 = rings[0]; let F = r0, holes: number[] | undefined; if (rings.length > 1) { F = r0.slice(); holes = []; for (let k = 1; k < rings.length; k++) { holes.push(F.length / 2); for (const v of rings[k]) F.push(v); } }
    if (down) { nx = -nx; ny = -ny; nz = -nz; } const at = s.nv; for (let i = 0; i < F.length; i += 2) s.v(F[i], y(F[i], F[i + 1]), F[i + 1], nx, ny, nz, FAR, FAR, FAR, FAR);
    const cr = (a: number, b: number, d: number) => (F[b * 2] - F[a * 2]) * (F[d * 2 + 1] - F[a * 2 + 1]) - (F[b * 2 + 1] - F[a * 2 + 1]) * (F[d * 2] - F[a * 2]), put = (a: number, b: number, d: number) => { if (cr(a, b, d) > 0 === down) s.t(at + a, at + b, at + d); else s.t(at + a, at + d, at + b); };
    if (F.length === 8 && !holes && cr(0, 1, 2) > 0 && cr(0, 2, 3) > 0 && cr(1, 2, 3) > 0) { put(0, 1, 2); put(0, 2, 3); return; } if (F.length === 6) { put(0, 1, 2); return; }
    const t = earcut(F, holes); for (let i = 0; i < t.length; i += 3) put(t[i], t[i + 1], t[i + 2]);
  }
  soffit(s: Shell, y: number) { this.cap(s, this.o.rings.map((r) => r.p), () => y, true); }
  private flat(s: Shell) {
    const o = this.o, rs = o.rings.map((r) => r.p), H = o.parapet; let inner: number[][] | null = null;
    if (o.trim && H > 0.12 && !o.canopy && this.area > 40) { inner = rs.map((r) => shift(r, () => -0.3)); if (inner.some((r, i) => !keepsShape(rs[i], r) || ringArea(r) * ringArea(rs[i]) <= 0)) inner = null; }
    if (!inner) { this.cap(s, rs, () => o.top); return; } this.deck = o.top - H; this.cap(s, inner, () => this.deck);
    for (let k = 0; k < rs.length; k++) { const a = rs[k], b = inner[k], n = a.length / 2, y = o.top;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n; s.ink(o.trimRgb); s.q(s.v(a[i * 2], y, a[i * 2 + 1], 0, 1, 0, 0.3, 0, FAR, FAR), s.v(b[i * 2], y, b[i * 2 + 1], 0, 1, 0, 0, 0.3, FAR, FAR), s.v(b[j * 2], y, b[j * 2 + 1], 0, 1, 0, 0, 0.3, FAR, FAR), s.v(a[j * 2], y, a[j * 2 + 1], 0, 1, 0, 0.3, 0, FAR, FAR));
        s.ink(o.wallRgb, o.wallPart); s.strip(b[j * 2], b[j * 2 + 1], b[i * 2], b[i * 2 + 1], this.deck, y, y, { left: false, right: false, top: false, foot: true }); } }
    s.ink(o.roofRgb, o.roofPart);
  }
  private skillion(s: Shell) {
    const o = this.o, k = this.rise / (this.s1 - this.s0 || 1), q = 1 / Math.hypot(1, k), off = !o.trim ? 0.03 : o.overhang * 0.7, r = o.rings.map((g) => shift(g.p, (i) => (g.fl[i] & Edge.Party ? 0 : off))), y = (x: number, z: number) => this.eave + k * (x * this.dirX + z * this.dirZ - this.s0) + 0.02;
    if (r.length === 1 && r[0].length <= 12) this.plane3(s, r[0], y, -this.dirX * k * q, q, -this.dirZ * k * q); else this.cap(s, r, y, false, -this.dirX * k * q, q, -this.dirZ * k * q);
    if (o.trim) r.forEach((g, ri) => { const w = o.rings[ri].p, n = g.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.under(s, g[i * 2], y(g[i * 2], g[i * 2 + 1]), g[i * 2 + 1], g[j * 2], y(g[j * 2], g[j * 2 + 1]), g[j * 2 + 1], w[i * 2], w[i * 2 + 1], w[j * 2], w[j * 2 + 1]); } });
  }
  private plane3(s: Shell, p: number[], y: (x: number, z: number) => number, nx: number, ny: number, nz: number) { const X: number[] = [], Y: number[] = [], Z: number[] = []; for (let i = 0; i < p.length; i += 2) { X.push(p[i]); Z.push(p[i + 1]); Y.push(y(p[i], p[i + 1])); } facet(s, X, Y, Z, nx, ny, nz); }
  /** boxed eaves: one sloping board from the edge of the roof back to the wall, edge a -> b, wall points behind */
  private under(s: Shell, ax: number, ay: number, az: number, bx: number, by: number, bz: number, wax: number, waz: number, wbx: number, wbz: number, th = 0.34) {
    const L = Math.hypot(bx - ax, bz - az), g = Math.max(Math.hypot(ax - wax, az - waz), 0) , o = this.o; if (L < 0.05 || Math.hypot((ax + bx - wax - wbx) / 2, (az + bz - waz - wbz) / 2) < 0.03) return; const nx = (bz - az) / L, nz = -(bx - ax) / L, d = Math.max(0.05, (ax - wax) * nx + (az - waz) * nz), q = 1 / Math.hypot(th, d); void g;
    s.ink(o.trimRgb); s.q(s.v(wbx, by - th, wbz, nx * th * q, -d * q, nz * th * q, FAR, FAR, FAR, d), s.v(wax, ay - th, waz, nx * th * q, -d * q, nz * th * q, FAR, FAR, FAR, d), s.v(ax, ay, az, nx * th * q, -d * q, nz * th * q, FAR, FAR, FAR, 0), s.v(bx, by, bz, nx * th * q, -d * q, nz * th * q, FAR, FAR, FAR, 0)); s.ink(o.roofRgb, o.roofPart);
  }
  private band(s: Shell, gable: Gable, steepf: Steep) {
    const o = this.o, d = this.bandD, k = this.rise / d, q = 1 / Math.hypot(1, k), top = this.eave + this.rise, steep = k > 1.2, ov = steep || !o.trim ? 0 : o.overhang;
    o.rings.forEach((g, ri) => { const p = g.p, w = this.inner![ri], n = p.length / 2, out = ov ? shift(p, (i) => (g.fl[i] & Edge.Party ? 0 : ov)) : p;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1], L = Math.hypot(bx - ax, bz - az) || 1, ox = (bz - az) / L, oz = -(bx - ax) / L;
        if (g.fl[i] & Edge.Party) { gable(ri, i, [bx, this.eave, bz, ax, this.eave, az, w[i * 2], top, w[i * 2 + 1], w[j * 2], top, w[j * 2 + 1]]); s.w.fill(0); s.ink(o.roofRgb, o.roofPart); continue; }
        const y = this.eave - ov * k, c = [out[j * 2], y, out[j * 2 + 1], out[i * 2], y, out[i * 2 + 1], w[i * 2], top, w[i * 2 + 1], w[j * 2], top, w[j * 2 + 1]];
        if (steep) { steepf(ri, i, c, ox * k * q, q, oz * k * q); s.w.fill(0); s.ink(o.roofRgb, o.roofPart); } else { facet(s, [c[3], c[6], c[9], c[0]].reverse(), [c[4], c[7], c[10], c[1]].reverse(), [c[5], c[8], c[11], c[2]].reverse(), ox * k * q, q, oz * k * q); if (ov) this.under(s, out[i * 2], y, out[i * 2 + 1], out[j * 2], y, out[j * 2 + 1], ax, az, bx, bz); } } });
    this.deck = top; if (steep) s.ink(o.capRgb); this.cap(s, this.inner!, () => top); s.ink(o.roofRgb, o.roofPart);
  }
  /** profile height over the eaves at distance t from the wall, as knots */
  private knots(tmax: number): [number, number][] {
    const R = this.rise; if (this.o.roof === Roof.Mansard) { const t1 = Math.min(0.42 * tmax, Math.max(0.7, R * 0.36)); return [[0, 0], [t1, R * 0.72], [tmax, R]]; }
    if (this.o.roof === Roof.Round) { const k = this.o.near ? 5 : 3, o: [number, number][] = []; for (let i = 0; i <= k; i++) { const a = (i / k) * Math.PI / 2; o.push([tmax * (1 - Math.cos(a)), R * Math.sin(a)]); } return o; }
    return [[0, 0], [tmax, R]];
  }
  private at(kn: [number, number][], t: number) { let i = 0; while (i < kn.length - 2 && t > kn[i + 1][0]) i++; const [a, ya] = kn[i], [b, yb] = kn[i + 1]; return ya + ((yb - ya) * (t - a)) / (b - a || 1); }
  /** one roof plane: polygon with t = distance from the eave line of an edge, cut into the bands of the profile */
  private plane(s: Shell, x: number[], z: number[], t: number[], ox: number, oz: number, kn: [number, number][]) {
    for (let b = 0; b + 1 < kn.length; b++) {
      const lo = b ? kn[b][0] : -1e9, hi = b + 2 < kn.length ? kn[b + 1][0] : 1e9, dt = kn[b + 1][0] - kn[b][0] || 1e-6, k = (kn[b + 1][1] - kn[b][1]) / dt, q = 1 / Math.hypot(1, k); let X = x, Z = z, S = t;
      if (kn.length > 2) { [X, Z, S] = clipT(X, Z, S, lo, 1); [X, Z, S] = clipT(X, Z, S, hi, -1); } if (X.length < 3) continue;
      facet(s, X, S.map((v) => this.eave + kn[b][1] + (v - kn[b][0]) * k), Z, ox * k * q, q, oz * k * q, this.o.roof !== Roof.Round);
    }
  }
  private skel(s: Shell, gable: Gable) {
    const o = this.o, sk = this.sk!, N = sk.nodes, kn = this.knots(sk.tmax), k0 = kn[1][1] / (kn[1][0] || 1), gables = new Map<number, number[]>(), moved = new Map<number, [number, number, number]>(), ov = o.near && (o.trim || o.part) ? o.overhang : 0, rk = Math.min(0.28, ov);
    const E: { ax: number; az: number; bx: number; bz: number; ox: number; oz: number; L: number; ring: number; i: number; fl: number; n: number; base: number }[] = [];
    o.rings.forEach((r, ri) => { const n = r.p.length / 2, base = E.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = r.p[i * 2], az = r.p[i * 2 + 1], bx = r.p[j * 2], bz = r.p[j * 2 + 1], L = Math.hypot(bx - ax, bz - az); E.push({ ax, az, bx, bz, ox: (bz - az) / L, oz: -(bx - ax) / L, L, ring: ri, i, fl: r.fl[i], n, base }); } });
    if (o.roof === Roof.Gabled || o.roof === Roof.Round) for (const f of sk.faces) { // hip ends become gables: pull the end of the ridge out to the wall
      if (f.loop.length !== 3) continue; const e = E[f.edge], a = f.loop[2]; if (moved.has(a)) continue; let rx = 0, rz = 0, rt = 0, found = 0;
      for (const g of sk.faces) if (g !== f) { const l = g.loop, i = l.indexOf(a); if (i < 0) continue; for (const nb of [l[(i + 1) % l.length], l[(i + l.length - 1) % l.length]]) if (nb >= E.length && nb !== a) { const x = N[nb * 3], z = N[nb * 3 + 1]; if (!found || Math.hypot(x - rx, z - rz) > 0.01) { rx = x; rz = z; rt = N[nb * 3 + 2]; found++; } } }
      if (found !== 1) continue; const ax = N[a * 3], az = N[a * 3 + 1], at = N[a * 3 + 2], dx = ax - rx, dz = az - rz, l = Math.hypot(dx, dz), vn = (dx * e.ox + dz * e.oz) / (l || 1); if (l < 0.05 || vn < 0.5) continue;
      const m = at / vn, px = ax + (dx / l) * m, pz = az + (dz / l) * m, u = ((px - e.ax) * (e.bx - e.ax) + (pz - e.az) * (e.bz - e.az)) / (e.L * e.L); if (u < 0.12 || u > 0.88) continue;
      const pt = clamp(at + ((at - rt) / l) * m, 0.2, sk.tmax), rake = e.fl & Edge.Party || o.part ? 0 : rk; gables.set(f.edge, [px, pz, pt]); moved.set(a, [px + (dx / l) * (rake / vn), pz + (dz / l) * (rake / vn), pt]);
    }
    const off = (i: number) => { const e = E[i]; return e.fl & Edge.Party ? 0 : gables.has(i) ? (o.part ? 0 : rk) : o.part ? Math.min(0.12, ov) : ov; };
    const out: number[][] = []; { let b = 0; for (const r of o.rings) { const bb = b; out.push(shift(r.p, (i) => off(bb + i))); b += r.p.length / 2; } }
    let best = 0;
    for (const f of sk.faces) {
      const e = E[f.edge], q = out[e.ring], j = (e.i + 1) % e.n, gb = gables.get(f.edge);
      if (gb) { // gable wall up to the profile
        const pts = [e.bx, this.eave, e.bz, e.ax, this.eave, e.az], T = gb[2], ys = kn.filter((v) => v[0] > 1e-6 && v[0] < T - 1e-3).map((v) => v[0]);
        for (const t of ys) pts.push(e.ax + ((gb[0] - e.ax) * t) / T, this.eave + this.at(kn, t), e.az + ((gb[1] - e.az) * t) / T); pts.push(gb[0], this.eave + this.at(kn, T), gb[1]); for (const t of ys.reverse()) pts.push(e.bx + ((gb[0] - e.bx) * t) / T, this.eave + this.at(kn, t), e.bz + ((gb[1] - e.bz) * t) / T);
        gable(e.ring, e.i, pts); s.w.fill(0); s.ink(o.roofRgb, o.roofPart); if (o.trim && !(e.fl & Edge.Party)) this.verge(s, e, [q[e.i * 2], q[e.i * 2 + 1], q[j * 2], q[j * 2 + 1]], gb, kn, k0, off(f.edge)); continue;
      }
      const X = [q[e.i * 2], q[j * 2]], Z = [q[e.i * 2 + 1], q[j * 2 + 1]], o0 = off(f.edge), pa = e.base + ((e.i + e.n - 1) % e.n), pb = e.base + j, t0 = -(gables.has(pa) ? o0 : Math.min(o0, off(pa))), t1 = -(gables.has(pb) ? o0 : Math.min(o0, off(pb))), S = [t0, t1];
      for (let i = 2; i < f.loop.length; i++) { const n = f.loop[i], m = moved.get(n); X.push(m ? m[0] : N[n * 3]); Z.push(m ? m[1] : N[n * 3 + 1]); S.push(m ? m[2] : N[n * 3 + 2]); }
      this.plane(s, X, Z, S, e.ox, e.oz, kn); if (o0 > 0.02) this.under(s, X[0], this.eave + k0 * t0, Z[0], X[1], this.eave + k0 * t1, Z[1], e.ax, e.az, e.bx, e.bz);
      if (o.near) for (let i = 2; i + 1 < X.length; i++) if (S[i] > sk.tmax * 0.8 && S[i + 1] > sk.tmax * 0.8) { const dx = X[i + 1] - X[i], dz = Z[i + 1] - Z[i], l = Math.hypot(dx, dz); if (l > best) { best = l; this.ridge = [X[i], this.eave + this.at(kn, S[i]), Z[i], dx / l, dz / l, l]; } }
    }
  }
  /** underside of the roof along a gable */
  private verge(s: Shell, e: { ax: number; az: number; bx: number; bz: number; ox: number; oz: number }, q: number[], gb: number[], kn: [number, number][], k0: number, rake: number) {
    const o = this.o, th = 0.3, ap = [gb[0] + e.ox * rake, gb[1] + e.oz * rake], Y = (t: number) => this.eave + (t < 0 ? t * k0 : this.at(kn, t)), kt = [-o.overhang, ...kn.map((v) => v[0]).filter((t) => t > 1e-6 && t < gb[2] - 1e-3), gb[2]], l = Math.hypot(th, rake), n = [e.ox * th / l, -rake / l, e.oz * th / l]; s.ink(o.trimRgb);
    for (const [x0, z0, sg] of [[q[0], q[1], 1], [q[2], q[3], -1]]) for (let i = 0; i + 1 < kt.length; i++) {
      const P = (t: number, back: number, y: number, d: number) => { const w = (t + o.overhang) / (gb[2] + o.overhang); return s.v(x0 + (ap[0] - x0) * w - e.ox * back, Y(t) + y, z0 + (ap[1] - z0) * w - e.oz * back, n[0], n[1], n[2], FAR, FAR, FAR, d); };
      const a = P(kt[i], 0, 0, 0), b = P(kt[i + 1], 0, 0, 0), c = P(kt[i + 1], rake, -th, l), d = P(kt[i], rake, -th, l); if (sg > 0) s.q(a, b, c, d); else s.q(a, d, c, b);
    }
    s.ink(o.roofRgb, o.roofPart);
  }
  /** gabled or barrel roof on four corners, ridge along the axis (or towards the street in gable-front towns) */
  private quad(s: Shell, gable: Gable) {
    const o = this.o, r = o.rings[0], p = r.p, ex = (i: number) => p[((i + 1) % 4) * 2] - p[i * 2], ez = (i: number) => p[((i + 1) % 4) * 2 + 1] - p[i * 2 + 1], len = (i: number) => Math.hypot(ex(i), ez(i)), along = (i: number) => Math.abs(Math.cos(headingOf(ex(i), ez(i)) - o.axis));
    if (o.roof === Roof.Hipped) { this.hip4(s, p, r.fl); return; }
    let g = along(0) + along(2) > along(1) + along(3) ? 1 : 0; const party = (i: number) => (r.fl[i] & Edge.Party) !== 0, street = (i: number) => (r.fl[i] & (Edge.Street | Edge.Main)) !== 0; // g, g+2 are the gable edges
    const pg = +party(g) + +party(g + 2), pe = +party((g + 1) % 4) + +party((g + 3) % 4); if (o.gableFront) { if (street((g + 1) % 4) !== street((g + 3) % 4) && !street(g) && !street((g + 2) % 4) && len((g + 1) % 4) < 11) g = (g + 1) % 4; } else if (pe === 2 && pg < 2 && len((g + 1) % 4) < 18) g = (g + 1) % 4;
    const e1 = (g + 1) % 4, e2 = (g + 3) % 4, g2 = (g + 2) % 4, A = g, mid = (i: number) => [(p[i * 2] + p[((i + 1) % 4) * 2]) / 2, (p[i * 2 + 1] + p[((i + 1) % 4) * 2 + 1]) / 2], nrm = (i: number) => [ez(i) / len(i), -ex(i) / len(i)];
    const half = (len(g) + len(g2)) / 4, kn = this.knots(half), k0 = kn[1][1] / (kn[1][0] || 1), OV = o.trim ? o.overhang : 0, rk = (i: number) => (party(i) || o.part ? 0 : Math.min(0.28, OV)), ov = (i: number) => (party(i) ? 0 : o.part ? 0.03 : OV), q = shift(p, (i) => (i === g || i === g2 ? rk(i) : ov(i)));
    const m1 = mid(g), m2 = mid(g2), n1 = nrm(g), n2 = nrm(g2), r1 = [m1[0] + n1[0] * rk(g), m1[1] + n1[1] * rk(g)], r2 = [m2[0] + n2[0] * rk(g2), m2[1] + n2[1] * rk(g2)];
    for (const [e, a, b, ra, rb] of [[e1, e1, g2, r2, r1], [e2, e2, A, r1, r2]] as [number, number, number, number[], number[]][]) { const nn = nrm(e); this.plane(s, [q[a * 2], q[b * 2], ra[0], rb[0]], [q[a * 2 + 1], q[b * 2 + 1], ra[1], rb[1]], [-ov(e), -ov(e), half, half], nn[0], nn[1], kn);
      if (o.near && ov(e) > 0.1) this.under(s, q[a * 2], this.eave - k0 * ov(e), q[a * 2 + 1], q[b * 2], this.eave - k0 * ov(e), q[b * 2 + 1], p[a * 2], p[a * 2 + 1], p[b * 2], p[b * 2 + 1]); }
    for (const [e, m] of [[g, m1], [g2, m2]] as [number, number[]][]) {
      const j = (e + 1) % 4, ax = p[e * 2], az = p[e * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1], ks = kn.filter((v) => v[0] > 1e-6 && v[0] < half - 1e-3), pts = [bx, this.eave, bz, ax, this.eave, az];
      for (const [t, y] of ks) pts.push(ax + ((m[0] - ax) * t) / half, this.eave + y, az + ((m[1] - az) * t) / half); pts.push(m[0], this.eave + this.rise, m[1]); for (const [t, y] of [...ks].reverse()) pts.push(bx + ((m[0] - bx) * t) / half, this.eave + y, bz + ((m[1] - bz) * t) / half);
      gable(0, e, pts); s.w.fill(0); s.ink(o.roofRgb, o.roofPart); const nn = nrm(e); if (o.near && rk(e) > 0) this.verge(s, { ax, az, bx, bz, ox: nn[0], oz: nn[1] }, [q[e * 2], q[e * 2 + 1], q[j * 2], q[j * 2 + 1]], [m[0], m[1], half], kn, k0, rk(e));
    }
    const l = Math.hypot(r2[0] - r1[0], r2[1] - r1[1]); if (l > 0.5) this.ridge = [r1[0], this.eave + this.rise, r1[1], (r2[0] - r1[0]) / l, (r2[1] - r1[1]) / l, l];
  }
  private hip4(s: Shell, p: number[], fl: number[]) {
    const o = this.o, len = (i: number) => Math.hypot(p[((i + 1) & 3) * 2] - p[i * 2], p[((i + 1) & 3) * 2 + 1] - p[i * 2 + 1]), g = len(0) + len(2) > len(1) + len(3) ? 1 : 0, half = (len(g) + len(g + 2)) / 4, OV = o.trim ? o.overhang : 0, ov = (i: number) => (fl[i] & Edge.Party ? 0 : OV), k = this.rise / half, q = shift(p, ov), L = (len(g + 1) + len((g + 3) & 3)) / 2, d = Math.min(half, L / 2 - 0.05);
    const end = (i: number) => { const j = (i + 1) & 3, l = len(i); return [(p[i * 2] + p[j * 2]) / 2 - ((p[j * 2 + 1] - p[i * 2 + 1]) / l) * d, (p[i * 2 + 1] + p[j * 2 + 1]) / 2 + ((p[j * 2] - p[i * 2]) / l) * d]; }, r1 = end(g), r2 = end(g + 2), kn: [number, number][] = [[0, 0], [half, this.rise]];
    for (let e = 0; e < 4; e++) { const j = (e + 1) & 3, l = len(e), nx = (p[j * 2 + 1] - p[e * 2 + 1]) / l, nz = -(p[j * 2] - p[e * 2]) / l, side = (e & 1) !== (g & 1), t = -Math.min(ov(e), ov((e + 3) & 3)), u = -Math.min(ov(e), ov(j)), A = e === g ? r1 : e === g + 2 ? r2 : e === ((g + 1) & 3) ? r2 : r1, B = e === ((g + 1) & 3) ? r1 : r2;
      this.plane(s, side ? [q[e * 2], q[j * 2], A[0], B[0]] : [q[e * 2], q[j * 2], A[0]], side ? [q[e * 2 + 1], q[j * 2 + 1], A[1], B[1]] : [q[e * 2 + 1], q[j * 2 + 1], A[1]], side ? [t, u, half, half] : [t, u, half], nx, nz, kn); if (OV && ov(e)) this.under(s, q[e * 2], this.eave + k * t, q[e * 2 + 1], q[j * 2], this.eave + k * u, q[j * 2 + 1], p[e * 2], p[e * 2 + 1], p[j * 2], p[j * 2 + 1]); }
    const l = Math.hypot(r2[0] - r1[0], r2[1] - r1[1]); if (o.near && l > 0.8) this.ridge = [r1[0], this.eave + this.rise, r1[1], (r2[0] - r1[0]) / l, (r2[1] - r1[1]) / l, l];
  }
  /** domes, onions, cones, pyramids: the footprint shrinks towards the centre along a profile */
  private lathe(s: Shell) {
    const o = this.o, R = o.roof, near = o.near, src = o.rings[0].p, cx = this.cx, cz = this.cz; let p = src, n = p.length / 2, y0 = this.eave, h = this.rise, rmin = Infinity; for (let i = 0; i < n; i++) { const j = (i + 1) % n, L = Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1]); rmin = Math.min(rmin, Math.abs((p[j * 2] - p[i * 2]) * (cz - p[i * 2 + 1]) - (p[j * 2 + 1] - p[i * 2 + 1]) * (cx - p[i * 2])) / (L || 1)); }
    const curved = R === Roof.Dome || R === Roof.Onion;
    if (curved && n < 7 && !(o.part && n > 4)) { // a round dome on a square house stands on a drum over a flat roof
      s.ink(o.trimRgb); this.cap(s, o.rings.map((r) => r.p), () => y0); const m = near ? 20 : 10, rad = rmin * 0.86, dr = Math.min(h * 0.22, rad * 0.35), q: number[] = []; for (let i = 0; i < m; i++) { const a = (i / m) * Math.PI * 2; q.push(cx + Math.cos(a) * rad, cz + Math.sin(a) * rad); }
      s.ink(o.wallRgb, o.wallPart); for (let i = 0; i < m; i++) { const j = (i + 1) % m, A = (i / m) * Math.PI * 2, B = ((i + 1) / m) * Math.PI * 2; s.q(s.v(q[j * 2], y0, q[j * 2 + 1], Math.cos(B), 0, Math.sin(B), FAR, FAR, dr, FAR), s.v(q[i * 2], y0, q[i * 2 + 1], Math.cos(A), 0, Math.sin(A), FAR, FAR, dr, FAR), s.v(q[i * 2], y0 + dr, q[i * 2 + 1], Math.cos(A), 0, Math.sin(A), FAR, FAR, 0, FAR), s.v(q[j * 2], y0 + dr, q[j * 2 + 1], Math.cos(B), 0, Math.sin(B), FAR, FAR, 0, FAR)); }
      s.ink(o.roofRgb, o.roofPart); p = q; n = m; y0 += dr; h -= dr; rmin = rad;
    }
    const round = n >= 9 || R === Roof.Cone && n > 6, pr: [number, number][] = [], ov = o.part || !near ? 0.02 : clamp(o.overhang / (rmin || 1), 0, 0.3);
    if (R === Roof.Dome) { const k = near ? 6 : 3; for (let i = 0; i <= k; i++) { const a = (i / k) * Math.PI / 2; pr.push([Math.cos(a), Math.sin(a)]); } pr[k][0] = 0; }
    else if (R === Roof.Onion) for (const v of near ? [[0.88, 0], [1.13, 0.12], [1.2, 0.26], [1.0, 0.44], [0.55, 0.61], [0.2, 0.78], [0, 1]] : [[0.9, 0], [1.16, 0.24], [0.7, 0.55], [0, 1]]) pr.push([v[0], v[1]]); else pr.push([1 + ov, -ov], [0, 1]);
    const mr = Math.max(rmin, 0.5), K = pr.length - 1, dirs: number[] = []; for (let i = 0; i < n; i++) { const dx = p[i * 2] - cx, dz = p[i * 2 + 1] - cz, l = Math.hypot(dx, dz) || 1; dirs.push(dx / l, dz / l); }
    for (let k = 0; k < K; k++) {
      const [a, ya] = pr[k], [b, yb] = pr[k + 1], N = (lev: number) => { const u = curved ? pr[Math.max(0, lev - 1)] : pr[k], v = curved ? pr[Math.min(K, lev + 1)] : pr[k + 1], dr = (v[0] - u[0]) * mr, dy = (v[1] - u[1]) * h, l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; }, n0 = N(k), n1 = N(k + 1), rim = k === 0 ? 0 : FAR, sl = Math.hypot((a - b) * mr, (yb - ya) * h);
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, L = Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1]) || 1, fx = (p[j * 2 + 1] - p[i * 2 + 1]) / L, fz = -(p[j * 2] - p[i * 2]) / L;
        const V = (ii: number, r: number, y: number, m: number[], e0: number, e1: number, e2: number) => s.v(cx + (p[ii * 2] - cx) * r, y0 + y * h, cz + (p[ii * 2 + 1] - cz) * r, (round ? dirs[ii * 2] : fx) * m[0], m[1], (round ? dirs[ii * 2 + 1] : fz) * m[0], e0, e1, e2, FAR), side = round ? FAR : 0, w0 = L * a, w1 = L * b;
        const x = V(j, a, ya, n0, side, side + w0, rim), y = V(i, a, ya, n0, side + w0, side, rim); if (b > 0) s.q(x, y, V(i, b, yb, n1, side + w1, side, rim + sl), V(j, b, yb, n1, side, side + w1, rim + sl)); else { s.t(x, y, s.v(cx, y0 + yb * h, cz, (round ? 0 : fx) * n1[0], round ? 1 : n1[1], (round ? 0 : fz) * n1[0], side, side, rim + sl, FAR)); } }
    }
    if (near && curved && rmin > 0.8) { const q = clamp(rmin * 0.06, 0.06, 0.35), t = y0 + h; s.ink(o.trimRgb); for (let i = 0; i < 4; i++) { const A = (i * Math.PI) / 2, B = A + Math.PI / 2, nx = Math.cos(A + Math.PI / 4), nz = Math.sin(A + Math.PI / 4); s.t(s.v(cx + Math.cos(B) * q, t - q * 0.4, cz + Math.sin(B) * q, nx, 0, nz, FAR, FAR, FAR, FAR), s.v(cx + Math.cos(A) * q, t - q * 0.4, cz + Math.sin(A) * q, nx, 0, nz, FAR, FAR, FAR, FAR), s.v(cx, t + q * 7, cz, nx, 0, nz, FAR, FAR, FAR, FAR)); } s.ink(o.roofRgb, o.roofPart); }
  }
}
function clipT(X: number[], Z: number[], T: number[], lim: number, sgn: 1 | -1): [number[], number[], number[]] {
  const x: number[] = [], z: number[] = [], t: number[] = [], n = X.length;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = (T[i] - lim) * sgn, b = (T[j] - lim) * sgn; if (a >= 0) { x.push(X[i]); z.push(Z[i]); t.push(T[i]); } if ((a > 1e-9 && b < -1e-9) || (a < -1e-9 && b > 1e-9)) { const w = a / (a - b); x.push(X[i] + (X[j] - X[i]) * w); z.push(Z[i] + (Z[j] - Z[i]) * w); t.push(lim); } }
  return [x, z, t];
}
const LX = new Float64Array(4), LY = new Float64Array(4), LZ = new Float64Array(4), LA = new Float64Array(4);
/** flat polygon given clockwise from above, facing up; pencil lines along its four longest outer edges */
export function facet(s: Shell, X: number[], Y: number[], Z: number[], nx: number, ny: number, nz: number, lines = true) {
  const n = X.length, at = s.nv; let m = 0;
  if (lines) for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, dx = X[j] - X[i], dy = Y[j] - Y[i], dz = Z[j] - Z[i], l = Math.hypot(dx, dy, dz); if (l < 0.05) continue;
    const ux = (dy * nz - dz * ny) / l, uy = (dz * nx - dx * nz) / l, uz = (dx * ny - dy * nx) / l; let lo = 0, hi = 0; for (let k = 0; k < n; k++) { const q = (X[k] - X[i]) * ux + (Y[k] - Y[i]) * uy + (Z[k] - Z[i]) * uz; if (q < lo) lo = q; if (q > hi) hi = q; } if (lo < -0.05 && hi > 0.05) continue;
    const w = hi > 0.05 ? 1 : -1; let to = m; if (m === 4) { to = 0; for (let k = 1; k < 4; k++) if (LA[k] < LA[to]) to = k; if (LA[to] >= l) continue; } else m++; LX[to] = ux * w; LY[to] = uy * w; LZ[to] = uz * w; LA[to] = l; OX[to] = X[i]; OY[to] = Y[i]; OZ[to] = Z[i];
  }
  const D = (k: number, i: number) => (k < m ? Math.max(0, (X[i] - OX[k]) * LX[k] + (Y[i] - OY[k]) * LY[k] + (Z[i] - OZ[k]) * LZ[k]) : FAR);
  for (let i = 0; i < n; i++) s.v(X[i], Y[i], Z[i], nx, ny, nz, D(0, i), D(1, i), D(2, i), D(3, i));
  const cr = (a: number, b: number, c: number) => (X[b] - X[a]) * (Z[c] - Z[a]) - (Z[b] - Z[a]) * (X[c] - X[a]);
  if (n === 3) { s.t(at, at + 2, at + 1); return; }
  if (n === 4 && cr(0, 1, 2) >= 0 && cr(0, 2, 3) >= 0) { s.t(at, at + 2, at + 1); s.t(at, at + 3, at + 2); return; }
  if (n === 4 && cr(1, 2, 3) >= 0 && cr(1, 3, 0) >= 0) { s.t(at + 1, at + 3, at + 2); s.t(at + 1, at, at + 3); return; }
  const f: number[] = []; for (let i = 0; i < n; i++) f.push(X[i], Z[i]); const t = earcut(f); for (let i = 0; i < t.length; i += 3) { if (cr(t[i], t[i + 1], t[i + 2]) > 0) s.t(at + t[i], at + t[i + 2], at + t[i + 1]); else s.t(at + t[i], at + t[i + 1], at + t[i + 2]); }
}
const OX = new Float64Array(4), OY = new Float64Array(4), OZ = new Float64Array(4);
