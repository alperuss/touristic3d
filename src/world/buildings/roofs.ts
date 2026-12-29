/** Roof surfaces over arbitrary footprints. Rings: outer clockwise from above, holes counter-clockwise, outward normal (dz,-dx). */
import earcut from 'earcut';
import { Edge, Roof } from '../../contracts';
import { clamp, headingOf } from '../../core/math';
import { RMat, TRIM } from './facade';
import { K, type Kit, type Shell } from './mesh';
import { skeleton, type Skeleton } from './skeleton';

/** Simplified ring: nearly straight corners and tiny edges removed, every edge remembers the original edge it stands for. */
export interface Ring { p: number[]; src: number[]; fl: number[] }
export function tidy(p: ArrayLike<number>, fl: ArrayLike<number>, tol = 0.07): Ring {
  const n = p.length / 2, next = new Int32Array(n), prev = new Int32Array(n); let m = n, start = 0;
  for (let i = 0; i < n; i++) { next[i] = (i + 1) % n; prev[i] = (i + n - 1) % n; }
  for (let i = 0, calm = 0; calm < m && m > 3; i = next[i]) {
    const a = prev[i], b = next[i], dx = p[b * 2] - p[a * 2], dz = p[b * 2 + 1] - p[a * 2 + 1], l = Math.hypot(dx, dz), ex = p[i * 2] - p[a * 2], ez = p[i * 2 + 1] - p[a * 2 + 1];
    if (l > 1e-3 && (Math.abs(ex * dz - ez * dx) / l < tol || Math.hypot(ex, ez) < 0.18)) { next[a] = b; prev[b] = a; m--; calm = 0; if (start === i) start = b; } else calm++;
  }
  const o: Ring = { p: [], src: [], fl: [] };
  for (let i = start, k = 0; k < m; i = next[i], k++) {
    o.p.push(p[i * 2], p[i * 2 + 1]); let best = i, bl = -1, f = fl[i]; for (let j = i; ; j = (j + 1) % n) { const q = (j + 1) % n, l = Math.hypot(p[q * 2] - p[j * 2], p[q * 2 + 1] - p[j * 2 + 1]); if (l > bl) { bl = l; best = j; f = fl[j]; } if (q === next[i]) break; }
    o.src.push(best); o.fl.push(f);
  }
  return o;
}
export const ringArea = (p: ArrayLike<number>) => { let s = 0; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) s += p[j] * p[i + 1] - p[i] * p[j + 1]; return s / 2; };
/** moves every edge outwards by off[i] (negative = inwards) */
export function shift(p: number[], off: (i: number) => number): number[] {
  const n = p.length / 2, o: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i + n - 1) % n, b = (i + 1) % n; let ax = p[i * 2] - p[a * 2], az = p[i * 2 + 1] - p[a * 2 + 1], bx = p[b * 2] - p[i * 2], bz = p[b * 2 + 1] - p[i * 2 + 1]; const la = Math.hypot(ax, az) || 1, lb = Math.hypot(bx, bz) || 1; ax /= la; az /= la; bx /= lb; bz /= lb;
    const n1x = az, n1z = -ax, n2x = bz, n2z = -bx, c = n1x * n2x + n1z * n2z, oa = off(a), ob = off(i); let sx: number, sz: number;
    if (1 - c * c < 0.01) { const m = Math.abs(oa) > Math.abs(ob) ? oa : ob; sx = n1x * m; sz = n1z * m; } else { const A = (oa - c * ob) / (1 - c * c), B = (ob - c * oa) / (1 - c * c); sx = n1x * A + n2x * B; sz = n1z * A + n2z * B; }
    const l = Math.hypot(sx, sz), lim = 2.6 * Math.max(Math.abs(oa), Math.abs(ob)); if (l > lim && l > 0) { sx *= lim / l; sz *= lim / l; }
    o.push(p[i * 2] + sx, p[i * 2 + 1] + sz);
  }
  return o;
}
const keepsShape = (a: number[], b: number[]) => { const n = a.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; if ((a[j * 2] - a[i * 2]) * (b[j * 2] - b[i * 2]) + (a[j * 2 + 1] - a[i * 2 + 1]) * (b[j * 2 + 1] - b[i * 2 + 1]) <= 0) return false; } return true; };

export interface RoofIn {
  /** > 0: steep band of this depth around a flat top */ band: number; capRgb: number;
  outer: ArrayLike<number>; outerFl: ArrayLike<number>; holes: { p: ArrayLike<number>; fl: ArrayLike<number> }[];
  roof: Roof; top: number; rise: number; axis: number; rgb: number; mat: RMat; age: number; lod: number; part: boolean; parapet: number; trim: number; wallRgb: number; seed: number; gableFront: boolean; overhang: number; canopy: boolean;
}
/** Decides the construction first, so that walls know how high they go; `emit` then writes the surfaces. */
export class RoofPlan {
  eave: number; kind: 'flat' | 'band' | 'skel' | 'quad' | 'lathe' | 'skillion'; rings: Ring[]; sk: Skeleton | null = null; deck: number /* walkable roof surface */; cx = 0; cz = 0; area: number;
  private dirX = 0; private dirZ = 0; private s0 = 0; private s1 = 1; steep: { e: number; t1: number; y1: number }[] = [];
  /** slopes useful for dormers and skylights: eave line start (left end), direction, length, rise over run */
  slopes: { x: number; z: number; tx: number; tz: number; L: number; k: number; depth: number; y: number; fl: number; ring: number; src: number }[] = []; ridges: { a: number[]; b: number[] }[] = [];
  constructor(readonly o: RoofIn) {
    this.rings = [tidy(o.outer, o.outerFl), ...o.holes.map((h) => tidy(h.p, h.fl))]; const p = this.rings[0].p, n = p.length / 2; this.area = ringArea(p); for (const h of this.rings.slice(1)) this.area += ringArea(h.p);
    let cx = 0, cz = 0, a = 0; for (let i = 0, j = n - 1; i < n; j = i++) { const c = p[j * 2] * p[i * 2 + 1] - p[i * 2] * p[j * 2 + 1]; a += c; cx += (p[j * 2] + p[i * 2]) * c; cz += (p[j * 2 + 1] + p[i * 2 + 1]) * c; } this.cx = cx / (3 * a || 1); this.cz = cz / (3 * a || 1);
    let kind: RoofPlan['kind'] = 'flat', rise = o.rise; const R = o.roof;
    if (o.band && this.bandRings(o.band, 0)) kind = 'band';
    else if (rise > 0.25 && this.area > 3) {
      if (R === Roof.Skillion) kind = 'skillion';
      else if (R === Roof.Dome || R === Roof.Onion || R === Roof.Cone || (R === Roof.Pyramidal && !o.holes.length)) kind = this.starShaped() ? 'lathe' : 'skel';
      else if (n === 4 && (R === Roof.Gabled || R === Roof.Round) && !o.holes.length && keepsShape(p, shift(p, () => -0.3))) kind = 'quad';
      else if (R !== Roof.Flat) kind = 'skel';
      if (kind === 'skel') { this.sk = skeleton(this.rings.map((r) => r.p)); if (!this.sk) { kind = 'flat'; for (const k of [1.4, 0.8, 0.45]) if (this.bandRings(rise * k, o.overhang)) { kind = 'band'; break; } } else { const k = rise / this.sk.tmax; if (k > 2.4 && R !== Roof.Mansard && R !== Roof.Pyramidal) rise = this.sk.tmax * 2.4; } }
    }
    if (kind === 'flat') rise = 0; this.kind = kind; this.eave = o.top - rise; this.rise = rise; this.deck = kind === 'flat' ? o.top - (o.canopy ? 0 : o.parapet) : NaN;
    if (kind === 'skillion') { const h = o.axis + Math.PI / 2; this.dirX = Math.sin(h); this.dirZ = -Math.cos(h); if (o.seed & 1) { this.dirX *= -1; this.dirZ *= -1; } this.s0 = Infinity; this.s1 = -Infinity; for (let i = 0; i < n; i++) { const s = p[i * 2] * this.dirX + p[i * 2 + 1] * this.dirZ; this.s0 = Math.min(this.s0, s); this.s1 = Math.max(this.s1, s); } }
  }
  readonly rise: number; inner: number[][] | null = null /* flat part of a truncated roof */; private bandD = 0;
  /** inset rings of a truncated roof; party walls keep their line */
  private bandRings(d: number, _over: number): boolean { void _over; const r = this.rings.map((g) => shift(g.p, (i) => (g.fl[i] & Edge.Party ? 0 : -d))); if (r.some((q, i) => !keepsShape(this.rings[i].p, q) || ringArea(q) * ringArea(this.rings[i].p) <= 0) || ringArea(r[0]) < 6) return false; this.inner = r; this.bandD = d; return true; }
  private band(s: Shell, kit: Kit | null, gable: (ring: number, src: number, pts: number[]) => void) {
    const o = this.o, d = this.bandD, k = this.rise / d, q = 1 / Math.hypot(1, k), top = this.eave + this.rise, steep = k > 1.2, ov = steep ? 0 : o.overhang;
    this.rings.forEach((g, ri) => { const p = g.p, w = this.inner![ri], n = p.length / 2, out = ov ? shift(p, (i) => (g.fl[i] & Edge.Party ? 0 : ov)) : p;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1], L = Math.hypot(bx - ax, bz - az), ox = (bz - az) / L, oz = -(bx - ax) / L;
        if (g.fl[i] & Edge.Party) { gable(ri, g.src[i], [bx, this.eave, bz, ax, this.eave, az, w[i * 2], top, w[i * 2 + 1], w[j * 2], top, w[j * 2 + 1]]); s.plain(o.rgb, o.mat, Math.round(o.age * 255)); continue; }
        const U = (x: number, z: number) => x * oz - z * ox, A = [out[i * 2], out[i * 2 + 1]], B = [out[j * 2], out[j * 2 + 1]], C = [w[j * 2], w[j * 2 + 1]], D = [w[i * 2], w[i * 2 + 1]], y = this.eave - ov * k, V = (P: number[], yy: number, v: number) => s.v(P[0], yy, P[1], ox * k * q, q, oz * k * q, U(P[0], P[1]), v), sl = (d + ov) / q; s.q(V(A, y, 0), V(D, top, sl), V(C, top, sl), V(B, y, 0));
        if (L > 1.5) this.slopes.push({ x: bx, z: bz, tx: (ax - bx) / L, tz: (az - bz) / L, L, k, depth: d, y: this.eave, fl: g.fl[i], ring: ri, src: g.src[i] });
        if (ov && o.lod === 0) { this.rim(s, A[0], y, A[1], B[0], y, B[1], ax, az, bx, bz, 0.14); s.plain(o.rgb, o.mat, Math.round(o.age * 255)); if (kit && L > 1.5) gutter(kit, A[0], A[1], B[0], B[1], { ox, oz }, y - 0.1); }
        if (steep && kit && L > 1) kit.add(0, (C[0] + D[0]) / 2 - ox * 0.1, top - 0.08, (C[1] + D[1]) / 2 - oz * 0.1, oz, -ox, Math.hypot(C[0] - D[0], C[1] - D[1]) + 0.1, 0.16, 0.22, K.Zinc, mixGrey(o.rgb)); } });
    this.deck = top; if (!steep) s.plain(o.capRgb, RMat.Membrane, 128); this.cap(s, this.inner!, () => top);
  }
  private starShaped() { const p = this.rings[0].p, n = p.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; if ((p[i * 2] - this.cx) * (p[j * 2 + 1] - this.cz) - (p[j * 2] - this.cx) * (p[i * 2 + 1] - this.cz) < 0) return false; } return true; }
  /** top of the wall at a point */
  wallTop(x: number, z: number) { return this.kind === 'skillion' ? this.eave + this.rise * clamp((x * this.dirX + z * this.dirZ - this.s0) / (this.s1 - this.s0 || 1), 0, 1) : this.eave; }

  emit(s: Shell, kit: Kit | null, gable: (ring: number, src: number, pts: number[]) => void) {
    const o = this.o; s.plain(o.rgb, o.mat, Math.round(o.age * 255));
    if (this.kind === 'flat') this.flat(s); else if (this.kind === 'band') this.band(s, kit, gable); else if (this.kind === 'lathe') this.lathe(s, kit); else if (this.kind === 'skillion') this.skillion(s, kit); else if (this.kind === 'quad') this.quad(s, kit, gable); else this.skel(s, kit, gable);
  }
  private cap(s: Shell, rings: number[][], y: (x: number, z: number) => number, down = false, uv?: (x: number, z: number) => [number, number], N?: [number, number, number]) {
    const flat: number[] = [], holes: number[] = []; for (const r of rings) { if (flat.length) holes.push(flat.length / 2); for (const v of r) flat.push(v); }
    const t = earcut(flat, holes), c = Math.cos(o_(this.o.axis)), q = Math.sin(o_(this.o.axis)), id: number[] = [], n = N ?? [0, 1, 0];
    for (let i = 0; i < flat.length; i += 2) { const x = flat[i], z = flat[i + 1], u = uv ? uv(x, z) : [x * c + z * q, -x * q + z * c]; id.push(s.v(x, y(x, z), z, down ? -n[0] : n[0], down ? -n[1] : n[1], down ? -n[2] : n[2], u[0], u[1])); }
    for (let i = 0; i < t.length; i += 3) { const a = t[i], b = t[i + 1], d = t[i + 2], cr = (flat[b * 2] - flat[a * 2]) * (flat[d * 2 + 1] - flat[a * 2 + 1]) - (flat[b * 2 + 1] - flat[a * 2 + 1]) * (flat[d * 2] - flat[a * 2]); if ((cr > 0) === down) s.t(id[a], id[b], id[d]); else s.t(id[a], id[d], id[b]); }
  }
  soffit(s: Shell, y: number) { this.cap(s, this.rings.map((r) => r.p), () => y, true); }
  private flat(s: Shell) {
    const o = this.o, rs = this.rings.map((r) => r.p), H = o.parapet; let inner: number[][] | null = null;
    if (o.lod < 2 && H > 0.12 && !o.canopy && (o.lod === 0 || rs.length * 1 && rs[0].length <= 24)) { inner = rs.map((r) => shift(r, () => -0.24)); if (inner.some((r, i) => !keepsShape(rs[i], r) || ringArea(r) * ringArea(rs[i]) <= 0)) inner = null; }
    if (!inner) { this.deck = o.top; this.cap(s, rs, () => o.top); return; }
    this.cap(s, inner, () => this.deck);
    for (let k = 0; k < rs.length; k++) { const a = rs[k], b = inner[k], n = a.length / 2;
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, L = Math.hypot(a[j * 2] - a[i * 2], a[j * 2 + 1] - a[i * 2 + 1]), dx = (a[j * 2] - a[i * 2]) / L, dz = (a[j * 2 + 1] - a[i * 2 + 1]) / L;
        s.plain(TRIM[o.trim], 9); const y = o.top, t = [s.v(a[i * 2], y, a[i * 2 + 1], 0, 1, 0, 0, 0), s.v(a[j * 2], y, a[j * 2 + 1], 0, 1, 0, L, 0), s.v(b[j * 2], y, b[j * 2 + 1], 0, 1, 0, L, 0.24), s.v(b[i * 2], y, b[i * 2 + 1], 0, 1, 0, 0, 0.24)]; s.q(t[0], t[3], t[2], t[1]);
        s.plain(o.wallRgb, 9); const nx = -dz, nz = dx, w = [s.v(b[i * 2], this.deck, b[i * 2 + 1], nx, 0, nz, 0, 0), s.v(b[j * 2], this.deck, b[j * 2 + 1], nx, 0, nz, L, 0), s.v(b[j * 2], y, b[j * 2 + 1], nx, 0, nz, L, H), s.v(b[i * 2], y, b[i * 2 + 1], nx, 0, nz, 0, H)]; s.q(w[0], w[1], w[2], w[3]); } }
    s.plain(o.rgb, o.mat, Math.round(o.age * 255));
  }
  private skillion(s: Shell, kit: Kit | null) {
    const o = this.o, k = this.rise / (this.s1 - this.s0 || 1), q = 1 / Math.hypot(1, k), off = o.part ? 0.05 : o.overhang * 0.7, r = this.rings.map((g) => shift(g.p, (i) => (g.fl[i] & Edge.Party ? 0 : off))), T = [-this.dirZ, this.dirX];
    const y = (x: number, z: number) => this.eave + k * (x * this.dirX + z * this.dirZ - this.s0) + 0.02;
    this.cap(s, r, y, false, (x, z) => [x * T[0] + z * T[1], (x * this.dirX + z * this.dirZ - this.s0) / q], [-this.dirX * k * q, q, -this.dirZ * k * q]);
    this.rims(s, kit, r, y, 0.16);
  }
  /** visible thickness of a roof edge: fascia, and the underside back to the wall */
  private rims(s: Shell, kit: Kit | null, r: number[][], y: (x: number, z: number) => number, th: number) {
    if (this.o.lod > 0) return; void kit; const o = this.o;
    r.forEach((q, k) => { const w = this.rings[k].p, n = q.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = q[i * 2], az = q[i * 2 + 1], bx = q[j * 2], bz = q[j * 2 + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.05) continue; this.rim(s, ax, y(ax, az), az, bx, y(bx, bz), bz, w[i * 2], w[i * 2 + 1], w[j * 2], w[j * 2 + 1], th); } }); s.plain(o.rgb, o.mat, Math.round(o.age * 255));
  }
  private rim(s: Shell, ax: number, ay: number, az: number, bx: number, by: number, bz: number, wax: number, waz: number, wbx: number, wbz: number, th: number) {
    const L = Math.hypot(bx - ax, bz - az) || 1, nx = (bz - az) / L, nz = -(bx - ax) / L; s.plain(this.o.mat === RMat.Clay || this.o.mat === RMat.Kawara ? TRIM[8] : TRIM[this.o.trim], 9);
    const f = [s.v(bx, by - th, bz, nx, 0, nz, 0, 0), s.v(ax, ay - th, az, nx, 0, nz, L, 0), s.v(ax, ay, az, nx, 0, nz, L, th), s.v(bx, by, bz, nx, 0, nz, 0, th)]; s.q(f[0], f[1], f[2], f[3]);
    if (Math.hypot(ax - wax, az - waz) + Math.hypot(bx - wbx, bz - wbz) < 0.04) return;
    const g = [s.v(ax, ay - th, az, 0, -1, 0, 0, 0), s.v(bx, by - th, bz, 0, -1, 0, L, 0), s.v(wbx, by - th, wbz, 0, -1, 0, L, 0.4), s.v(wax, ay - th, waz, 0, -1, 0, 0, 0.4)]; s.q(g[0], g[1], g[2], g[3]);
  }
  /** profile height over the eaves at distance t from the wall, as knots */
  private knots(tmax: number): [number, number][] {
    const R = this.rise; if (this.o.roof === Roof.Mansard) { const t1 = Math.min(0.42 * tmax, Math.max(0.7, R * 0.36)); return [[0, 0], [t1, R * 0.72], [tmax, R]]; }
    if (this.o.roof === Roof.Round) { const k = this.o.lod ? 4 : 8, o: [number, number][] = []; for (let i = 0; i <= k; i++) { const a = (i / k) * Math.PI / 2; o.push([tmax * (1 - Math.cos(a)), R * Math.sin(a)]); } return o; }
    return [[0, 0], [tmax, R]];
  }
  private at(kn: [number, number][], t: number) { let i = 0; while (i < kn.length - 2 && t > kn[i + 1][0]) i++; const [a, ya] = kn[i], [b, yb] = kn[i + 1]; return ya + ((yb - ya) * (t - a)) / (b - a || 1); }
  /** one roof plane: polygon with t = distance from the eave line of an edge, cut into the bands of the profile */
  private plane(s: Shell, x: number[], z: number[], t: number[], ox: number, oz: number, kn: [number, number][]) {
    const Tx = oz, Tz = -ox, smooth = this.o.roof === Roof.Round; let sv = 0;
    for (let b = 0; b + 1 < kn.length; b++) {
      const lo = b ? kn[b][0] : -1e9, hi = b + 2 < kn.length ? kn[b + 1][0] : 1e9, dy = kn[b + 1][1] - kn[b][1], dt = kn[b + 1][0] - kn[b][0] || 1e-6, k = dy / dt, q = 1 / Math.hypot(1, k); let X = x, Z = z, S = t;
      if (kn.length > 2) { [X, Z, S] = clipT(X, Z, S, lo, 1); [X, Z, S] = clipT(X, Z, S, hi, -1); } if (X.length < 3) { sv += dt / q; continue; }
      const kAt = (tt: number) => { if (!smooth) return k; const i0 = Math.max(0, b - 1), i1 = Math.min(kn.length - 2, b + 1), sl = (i: number) => (kn[i + 1][1] - kn[i][1]) / (kn[i + 1][0] - kn[i][0] || 1e-6); return tt < (kn[b][0] + kn[b + 1][0]) / 2 ? (sl(i0) + k) / 2 : (k + sl(i1)) / 2; };
      const id = X.map((_, i) => { const kk = kAt(S[i]), qq = 1 / Math.hypot(1, kk); return s.v(X[i], this.eave + kn[b][1] + (S[i] - kn[b][0]) * k, Z[i], ox * kk * qq, qq, oz * kk * qq, X[i] * Tx + Z[i] * Tz, sv + (S[i] - kn[b][0]) / q); }); fill(s, id, X, Z); sv += dt / q;
    }
  }
  private skel(s: Shell, kit: Kit | null, gable: (ring: number, src: number, pts: number[]) => void) {
    const o = this.o, sk = this.sk!, N = sk.nodes, kn = this.knots(sk.tmax), k0 = kn[1][1] / (kn[1][0] || 1), gables = new Map<number, number[]>(), moved = new Map<number, [number, number, number]>();
    const E: { ax: number; az: number; bx: number; bz: number; ox: number; oz: number; L: number; ring: number; i: number; fl: number; src: number; n: number; base: number }[] = [];
    this.rings.forEach((r, ri) => { const n = r.p.length / 2, base = E.length; for (let i = 0; i < n; i++) { const j = (i + 1) % n, ax = r.p[i * 2], az = r.p[i * 2 + 1], bx = r.p[j * 2], bz = r.p[j * 2 + 1], L = Math.hypot(bx - ax, bz - az); E.push({ ax, az, bx, bz, ox: (bz - az) / L, oz: -(bx - ax) / L, L, ring: ri, i, fl: r.fl[i], src: r.src[i], n, base }); } });
    if (o.roof === Roof.Gabled || o.roof === Roof.Round) for (const f of sk.faces) { // hip ends become gables: pull the end of the ridge out to the wall
      if (f.loop.length !== 3) continue; const e = E[f.edge], a = f.loop[2]; if (moved.has(a)) continue; let rx = 0, rz = 0, rt = 0, found = 0;
      for (const g of sk.faces) if (g !== f) { const l = g.loop, i = l.indexOf(a); if (i < 0) continue; for (const nb of [l[(i + 1) % l.length], l[(i + l.length - 1) % l.length]]) if (nb >= E.length && nb !== a) { const x = N[nb * 3], z = N[nb * 3 + 1]; if (!found || Math.hypot(x - rx, z - rz) > 0.01) { rx = x; rz = z; rt = N[nb * 3 + 2]; found++; } } }
      if (found !== 1) continue; const ax = N[a * 3], az = N[a * 3 + 1], at = N[a * 3 + 2], dx = ax - rx, dz = az - rz, l = Math.hypot(dx, dz), vn = (dx * e.ox + dz * e.oz) / (l || 1); if (l < 0.05 || vn < 0.5) continue;
      const m = at / vn, px = ax + (dx / l) * m, pz = az + (dz / l) * m, u = ((px - e.ax) * (e.bx - e.ax) + (pz - e.az) * (e.bz - e.az)) / (e.L * e.L); if (u < 0.12 || u > 0.88) continue;
      const pt = clamp(at + ((at - rt) / l) * m, 0.2, sk.tmax), rake = e.fl & Edge.Party || o.part ? 0 : Math.min(0.28, o.overhang); gables.set(f.edge, [px, pz, pt]); moved.set(a, [px + (dx / l) * (rake / vn), pz + (dz / l) * (rake / vn), pt]);
    }
    const off = (i: number) => { const e = E[i]; return e.fl & Edge.Party ? 0 : gables.has(i) ? (o.part ? 0 : Math.min(0.28, o.overhang)) : o.part ? Math.min(0.12, o.overhang) : o.overhang; };
    const out: number[][] = []; { let b = 0; for (const r of this.rings) { const bb = b; out.push(shift(r.p, (i) => off(bb + i))); b += r.p.length / 2; } }
    for (const f of sk.faces) {
      const e = E[f.edge], q = out[e.ring], j = (e.i + 1) % e.n, gb = gables.get(f.edge);
      if (gb) { // gable wall up to the profile
        const pts = [e.bx, this.eave, e.bz, e.ax, this.eave, e.az], T = gb[2], ys = kn.filter((v) => v[0] > 1e-6 && v[0] < T - 1e-3).map((v) => v[0]);
        for (const t of ys) pts.push(e.ax + ((gb[0] - e.ax) * t) / T, this.eave + this.at(kn, t), e.az + ((gb[1] - e.az) * t) / T); pts.push(gb[0], this.eave + this.at(kn, T), gb[1]); for (const t of ys.reverse()) pts.push(e.bx + ((gb[0] - e.bx) * t) / T, this.eave + this.at(kn, t), e.bz + ((gb[1] - e.bz) * t) / T);
        gable(e.ring, e.src, pts); if (o.lod === 0 && !(e.fl & Edge.Party)) this.verge(s, e, [q[e.i * 2], q[e.i * 2 + 1], q[j * 2], q[j * 2 + 1]], gb, kn, k0, off(f.edge)); continue;
      }
      const X = [q[e.i * 2], q[j * 2]], Z = [q[e.i * 2 + 1], q[j * 2 + 1]], o0 = off(f.edge), pa = e.base + ((e.i + e.n - 1) % e.n), pb = e.base + j, t0 = -(gables.has(pa) ? o0 : Math.min(o0, off(pa))), t1 = -(gables.has(pb) ? o0 : Math.min(o0, off(pb))), S = [t0, t1];
      for (let i = 2; i < f.loop.length; i++) { const n = f.loop[i], m = moved.get(n); X.push(m ? m[0] : N[n * 3]); Z.push(m ? m[1] : N[n * 3 + 1]); S.push(m ? m[2] : N[n * 3 + 2]); }
      this.plane(s, X, Z, S, e.ox, e.oz, kn);
      const depth = Math.max(...S); if (e.L > 1.8) this.slopes.push({ x: e.bx, z: e.bz, tx: (e.ax - e.bx) / e.L, tz: (e.az - e.bz) / e.L, L: e.L, k: k0, depth: kn.length > 2 ? kn[1][0] : depth, y: this.eave, fl: e.fl, ring: e.ring, src: e.src });
      if (o.lod === 0 && o0 > 0.02) { this.rim(s, X[0], this.eave + k0 * t0, Z[0], X[1], this.eave + k0 * t1, Z[1], e.ax, e.az, e.bx, e.bz, 0.14); s.plain(o.rgb, o.mat, Math.round(o.age * 255)); if (kit && !o.part && e.L > 1.5) gutter(kit, X[0], Z[0], X[1], Z[1], e, this.eave + k0 * Math.max(t0, t1) - 0.1); }
    }
    if (o.lod === 0) for (let i = 0; i < sk.faces.length; i++) { const f = sk.faces[i]; if (gables.has(f.edge)) continue; for (let a = 2; a + 1 < f.loop.length; a++) { const p = f.loop[a], q = f.loop[a + 1]; if (p > q) continue; const P = moved.get(p) ?? [N[p * 3], N[p * 3 + 1], N[p * 3 + 2]], Q = moved.get(q) ?? [N[q * 3], N[q * 3 + 1], N[q * 3 + 2]]; this.ridges.push({ a: [P[0], this.eave + this.at(kn, P[2]), P[1]], b: [Q[0], this.eave + this.at(kn, Q[2]), Q[1]] }); }
      // hips and valleys start at the eaves corner; only convex corners carry ridge tiles
      const e = E[f.edge], c = f.loop[f.loop.length - 1], pv = e.base + ((e.i + e.n - 1) % e.n), P = E[pv]; if (!gables.has(pv) && c >= E.length && (e.ax - P.ax) * (e.bz - e.az) - (e.az - P.az) * (e.bx - e.ax) > 0.02 * e.L * P.L) { const M = moved.get(c) ?? [N[c * 3], N[c * 3 + 1], N[c * 3 + 2]], q = out[e.ring], t0 = -Math.min(off(f.edge), off(pv)); let y0 = this.eave + k0 * t0, x0 = q[e.i * 2], z0 = q[e.i * 2 + 1]; for (let b = 1; b < kn.length; b++) { const T = Math.min(kn[b][0], M[2]), w = clamp((T - t0) / (M[2] - t0 || 1), 0, 1), x = q[e.i * 2] + (M[0] - q[e.i * 2]) * w, z = q[e.i * 2 + 1] + (M[1] - q[e.i * 2 + 1]) * w, y = this.eave + this.at(kn, T); this.ridges.push({ a: [x0, y0, z0], b: [x, y, z] }); x0 = x; z0 = z; y0 = y; if (T >= M[2]) break; } }
    }
  }
  /** barge board along a gable */
  private verge(s: Shell, e: { ax: number; az: number; bx: number; bz: number; ox: number; oz: number }, q: number[], gb: number[], kn: [number, number][], k0: number, rake: number) {
    const o = this.o, th = 0.17, eo = o.part ? 0 : o.overhang, ap = [gb[0] + e.ox * rake, gb[1] + e.oz * rake], kt = [-eo, ...kn.map((v) => v[0]).filter((t) => t > 1e-6 && t < gb[2] - 1e-3), gb[2]], Y = (t: number) => this.eave + (t < 0 ? t * k0 : this.at(kn, t)), col = o.mat === RMat.Clay || o.mat === RMat.Kawara ? TRIM[8] : TRIM[o.trim]; s.plain(col, 9);
    for (const [x0, z0, sgn] of [[q[0], q[1], 1], [q[2], q[3], -1]]) for (let i = 0; i + 1 < kt.length; i++) {
      const w = (t: number) => (t + eo) / (gb[2] + eo), P = (t: number) => [x0 + (ap[0] - x0) * w(t), z0 + (ap[1] - z0) * w(t)], [a, b] = [P(kt[i]), P(kt[i + 1])], ya = Y(kt[i]), yb = Y(kt[i + 1]), L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const v = [s.v(a[0], ya - th, a[1], e.ox, 0, e.oz, 0, 0), s.v(b[0], yb - th, b[1], e.ox, 0, e.oz, L, 0), s.v(b[0], yb, b[1], e.ox, 0, e.oz, L, th), s.v(a[0], ya, a[1], e.ox, 0, e.oz, 0, th)]; if (sgn < 0) s.q(v[0], v[1], v[2], v[3]); else s.q(v[1], v[0], v[3], v[2]);
      const c = [a[0] - e.ox * rake, a[1] - e.oz * rake], d = [b[0] - e.ox * rake, b[1] - e.oz * rake], u = [s.v(a[0], ya - th, a[1], 0, -1, 0, 0, 0), s.v(b[0], yb - th, b[1], 0, -1, 0, L, 0), s.v(d[0], yb - th, d[1], 0, -1, 0, L, rake), s.v(c[0], ya - th, c[1], 0, -1, 0, 0, rake)]; if (sgn > 0) s.q(u[0], u[1], u[2], u[3]); else s.q(u[1], u[0], u[3], u[2]);
    }
    s.plain(o.rgb, o.mat, Math.round(o.age * 255));
  }
  /** gabled or barrel roof on four corners, ridge along the axis (or towards the street in gable-front towns) */
  private quad(s: Shell, kit: Kit | null, gable: (ring: number, src: number, pts: number[]) => void) {
    const o = this.o, r = this.rings[0], p = r.p, ex = (i: number) => p[((i + 1) % 4) * 2] - p[i * 2], ez = (i: number) => p[((i + 1) % 4) * 2 + 1] - p[i * 2 + 1], len = (i: number) => Math.hypot(ex(i), ez(i));
    const along = (i: number) => { const h = headingOf(ex(i), ez(i)) - o.axis; return Math.abs(Math.cos(h)); }; let g = along(0) + along(2) > along(1) + along(3) ? 1 : 0; // g, g+2 are the gable edges
    const party = (i: number) => (r.fl[i] & Edge.Party) !== 0, street = (i: number) => (r.fl[i] & (Edge.Street | Edge.Main)) !== 0;
    const pg = +party(g) + +party(g + 2), pe = +party((g + 1) % 4) + +party((g + 3) % 4); if (o.gableFront) { if (street((g + 1) % 4) !== street((g + 3) % 4) && !street(g) && !street((g + 2) % 4) && (len(g) > len((g + 1) % 4) * 0.9 || true) && len((g + 1) % 4) < 11) g = (g + 1) % 4; } else if (pe === 2 && pg < 2 && len((g + 1) % 4) < 1.7 * 11) g = (g + 1) % 4;
    const e1 = (g + 1) % 4, e2 = (g + 3) % 4, g2 = (g + 2) % 4, A = g, B = (g + 1) % 4, C = (g + 2) % 4, D = (g + 3) % 4, mid = (i: number) => [(p[i * 2] + p[((i + 1) % 4) * 2]) / 2, (p[i * 2 + 1] + p[((i + 1) % 4) * 2 + 1]) / 2], n = (i: number) => [ez(i) / len(i), -ex(i) / len(i)];
    const half = (len(g) + len(g2)) / 4, kn = this.knots(half), k0 = kn[1][1] / (kn[1][0] || 1), rk = (i: number) => (party(i) || o.part ? 0 : Math.min(0.28, o.overhang)), ov = (i: number) => (party(i) ? 0 : o.part ? 0.05 : o.overhang), q = shift(p, (i) => (i === g || i === g2 ? rk(i) : ov(i)));
    const m1 = mid(g), m2 = mid(g2), n1 = n(g), n2 = n(g2), r1 = [m1[0] + n1[0] * rk(g), m1[1] + n1[1] * rk(g)], r2 = [m2[0] + n2[0] * rk(g2), m2[1] + n2[1] * rk(g2)];
    // slope planes: edge e1 runs B -> C, e2 runs D -> A
    for (const [e, a, b, ra, rb] of [[e1, B, C, r2, r1], [e2, D, A, r1, r2]] as [number, number, number, number[], number[]][]) { const nn = n(e); this.plane(s, [q[a * 2], q[b * 2], ra[0], rb[0]], [q[a * 2 + 1], q[b * 2 + 1], ra[1], rb[1]], [-ov(e), -ov(e), half, half], nn[0], nn[1], kn);
      this.slopes.push({ x: p[((e + 1) % 4) * 2], z: p[((e + 1) % 4) * 2 + 1], tx: -ex(e) / len(e), tz: -ez(e) / len(e), L: len(e), k: k0, depth: half, y: this.eave, fl: r.fl[e], ring: 0, src: r.src[e] });
      if (o.lod === 0 && ov(e) > 0.02) { this.rim(s, q[a * 2], this.eave - k0 * ov(e), q[a * 2 + 1], q[b * 2], this.eave - k0 * ov(e), q[b * 2 + 1], p[a * 2], p[a * 2 + 1], p[b * 2], p[b * 2 + 1], 0.14); s.plain(o.rgb, o.mat, Math.round(o.age * 255)); if (kit && !o.part) gutter(kit, q[a * 2], q[a * 2 + 1], q[b * 2], q[b * 2 + 1], { ox: nn[0], oz: nn[1] }, this.eave - k0 * ov(e) - 0.1); } }
    for (const [e, m] of [[g, m1], [g2, m2]] as [number, number[]][]) {
      const j = (e + 1) % 4, ax = p[e * 2], az = p[e * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1], ks = kn.filter((v) => v[0] > 1e-6 && v[0] < half - 1e-3), pts = [bx, this.eave, bz, ax, this.eave, az];
      for (const [t, y] of ks) pts.push(ax + ((m[0] - ax) * t) / half, this.eave + y, az + ((m[1] - az) * t) / half); pts.push(m[0], this.eave + this.rise, m[1]); for (const [t, y] of [...ks].reverse()) pts.push(bx + ((m[0] - bx) * t) / half, this.eave + y, bz + ((m[1] - bz) * t) / half);
      gable(0, r.src[e], pts); const nn = n(e); if (o.lod === 0 && !party(e)) this.verge(s, { ax, az, bx, bz, ox: nn[0], oz: nn[1] }, [q[e * 2], q[e * 2 + 1], q[j * 2], q[j * 2 + 1]], [m[0], m[1], half], kn, k0, rk(e));
    }
    if (o.lod === 0 && o.roof === Roof.Gabled) this.ridges.push({ a: [r1[0], this.eave + this.rise, r1[1]], b: [r2[0], this.eave + this.rise, r2[1]] });
  }
  /** domes, onions, cones, pyramids: the footprint shrinks towards the centre along a profile */
  private lathe(s: Shell, kit: Kit | null) {
    const o = this.o, R = o.roof, src = this.rings[0].p; let p = src, n = p.length / 2, y0 = this.eave, h = this.rise, cx = this.cx, cz = this.cz, rmin = Infinity; for (let i = 0; i < n; i++) { const j = (i + 1) % n, L = Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1]); rmin = Math.min(rmin, Math.abs((p[j * 2] - p[i * 2]) * (cz - p[i * 2 + 1]) - (p[j * 2 + 1] - p[i * 2 + 1]) * (cx - p[i * 2])) / (L || 1)); }
    const curved = R === Roof.Dome || R === Roof.Onion;
    if (curved && n < 7 && !(o.part && n > 4)) { // a round dome on a square house stands on a drum over a flat roof
      this.cap(s, this.rings.map((r) => r.p), () => y0); const m = o.lod ? 14 : 28, rad = rmin * 0.86, dr = Math.min(h * 0.22, rad * 0.35), q: number[] = []; for (let i = 0; i < m; i++) { const a = (i / m) * Math.PI * 2; q.push(cx + Math.cos(a) * rad, cz + Math.sin(a) * rad); }
      s.plain(o.wallRgb, 9); const w = q.flatMap((_, i) => (i % 2 ? [] : [[q[i], q[i + 1]]])); for (let i = 0; i < m; i++) { const j = (i + 1) % m, A = (i / m) * Math.PI * 2, B = ((i + 1) / m) * Math.PI * 2, a = w[i], b = w[j]; s.q(s.v(b[0], y0, b[1], Math.cos(B), 0, Math.sin(B), 0, 0), s.v(a[0], y0, a[1], Math.cos(A), 0, Math.sin(A), 1, 0), s.v(a[0], y0 + dr, a[1], Math.cos(A), 0, Math.sin(A), 1, dr), s.v(b[0], y0 + dr, b[1], Math.cos(B), 0, Math.sin(B), 0, dr)); }
      s.plain(o.rgb, o.mat, Math.round(o.age * 255)); p = q; n = m; y0 += dr; h -= dr; rmin = rad;
    }
    const round = n >= 9 || R === Roof.Cone, pr: [number, number][] = []; if (R === Roof.Dome) { const k = o.lod === 0 ? 10 : o.lod === 1 ? 6 : 4; for (let i = 0; i <= k; i++) { const a = (i / k) * Math.PI / 2; pr.push([Math.cos(a), Math.sin(a)]); } pr[k][0] = 0; }
    else if (R === Roof.Onion) for (const v of o.lod === 2 ? [[0.9, 0], [1.16, 0.24], [0.7, 0.55], [0.12, 0.85], [0, 1]] : [[0.88, 0], [1.05, 0.07], [1.17, 0.17], [1.2, 0.26], [1.1, 0.38], [0.86, 0.5], [0.55, 0.61], [0.3, 0.71], [0.14, 0.82], [0.05, 0.92], [0, 1]]) pr.push([v[0], v[1]]); else pr.push([1 + (o.part ? 0.02 : clamp(o.overhang / (rmin || 1), 0, 0.3)), -(o.part ? 0.02 : clamp(o.overhang / (rmin || 1), 0, 0.3))], [0, 1]);
    const mr = Math.max(rmin, 0.5), per: number[] = [0]; for (let i = 0; i < n; i++) { const j = (i + 1) % n; per.push(per[i] + Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1])); } let arc = 0;
    for (let k = 0; k + 1 < pr.length; k++) {
      const [a, ya] = pr[k], [b, yb] = pr[k + 1], sl = Math.hypot((a - b) * mr, (yb - ya) * h), nrm = (i: number, lev: number) => { // profile normal
        const u = pr[Math.max(0, lev - 1)], v = pr[Math.min(pr.length - 1, lev + 1)], dr = curved ? (v[0] - u[0]) * mr : (b - a) * mr, dy = curved ? (v[1] - u[1]) * h : (yb - ya) * h, l = Math.hypot(dr, dy) || 1; let dx: number, dz: number; if (round) { dx = p[i * 2] - cx; dz = p[i * 2 + 1] - cz; } else { dx = 0; dz = 0; } const q = Math.hypot(dx, dz) || 1; return [dy / l, -dr / l, dx / q, dz / q]; };
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, L = Math.hypot(p[j * 2] - p[i * 2], p[j * 2 + 1] - p[i * 2 + 1]) || 1, fx = (p[j * 2 + 1] - p[i * 2 + 1]) / L, fz = -(p[j * 2] - p[i * 2]) / L; const V = (ii: number, r: number, y: number, lev: number, u: number, v: number) => { const N = nrm(ii, lev), hx = round ? N[2] : fx, hz = round ? N[3] : fz; return s.v(cx + (p[ii * 2] - cx) * r, y0 + y * h, cz + (p[ii * 2 + 1] - cz) * r, hx * N[0], N[1], hz * N[0], u, v); };
        const u0 = -per[i + 1], u1 = -per[i], x = V(j, a, ya, k, u0, arc), y = V(i, a, ya, k, u1, arc); if (b > 0) s.q(x, y, V(i, b, yb, k + 1, u1, arc + sl), V(j, b, yb, k + 1, u0, arc + sl)); else s.t(x, y, V(i, 0, yb, k + 1, (u0 + u1) / 2, arc + sl)); }
      arc += sl;
    }
    if (kit && o.lod === 0 && curved && rmin > 0.8) { const t = y0 + h - 0.05, q = clamp(rmin * 0.05, 0.05, 0.3); this.finials.push([cx, t, cz, q]); }
  }
  finials: number[][] = [];
}
const o_ = (h: number) => h;
const mixGrey = (c: number) => { const f = (k: number) => ((((c >> k) & 255) * 0.75 + 30) | 0) << k; return f(16) | f(8) | f(0); };
function clipT(X: number[], Z: number[], T: number[], lim: number, sgn: 1 | -1): [number[], number[], number[]] {
  const x: number[] = [], z: number[] = [], t: number[] = [], n = X.length;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = (T[i] - lim) * sgn, b = (T[j] - lim) * sgn; if (a >= 0) { x.push(X[i]); z.push(Z[i]); t.push(T[i]); } if ((a > 1e-9 && b < -1e-9) || (a < -1e-9 && b > 1e-9)) { const w = a / (a - b); x.push(X[i] + (X[j] - X[i]) * w); z.push(Z[i] + (Z[j] - Z[i]) * w); t.push(lim); } }
  return [x, z, t];
}
/** triangulates a plan polygon given clockwise from above; output faces up */
function fill(s: Shell, id: number[], X: number[], Z: number[]) {
  const n = id.length, cr = (a: number, b: number, c: number) => (X[b] - X[a]) * (Z[c] - Z[a]) - (Z[b] - Z[a]) * (X[c] - X[a]);
  if (n === 3) { s.t(id[0], id[2], id[1]); return; }
  if (n === 4 && cr(0, 1, 2) >= 0 && cr(0, 2, 3) >= 0) { s.t(id[0], id[2], id[1]); s.t(id[0], id[3], id[2]); return; }
  if (n === 4 && cr(1, 2, 3) >= 0 && cr(1, 3, 0) >= 0) { s.t(id[1], id[3], id[2]); s.t(id[1], id[0], id[3]); return; }
  const f: number[] = []; for (let i = 0; i < n; i++) f.push(X[i], Z[i]); const t = earcut(f); for (let i = 0; i < t.length; i += 3) { if (cr(t[i], t[i + 1], t[i + 2]) > 0) s.t(id[t[i]], id[t[i + 2]], id[t[i + 1]]); else s.t(id[t[i]], id[t[i + 1]], id[t[i + 2]]); }
}
function gutter(kit: Kit, ax: number, az: number, bx: number, bz: number, e: { ox: number; oz: number }, y: number) {
  const L = Math.hypot(bx - ax, bz - az); if (L < 0.8) return; kit.add(1, (ax + bx) / 2, y, (az + bz) / 2, e.oz, -e.ox, L, 0.11, 0.12, K.Zinc, 0x8b8f90);
}
