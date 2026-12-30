/** Mesh building blocks for ground, water, rails and bridges. No three.js, no DOM: runs in workers and tests. */
export interface MeshData { position: Float32Array; normal: Int16Array /* xyz_ */; info: Uint8Array /* x4 */; uv: Float32Array; index: Uint32Array | Uint16Array; /** index lists one behind the other, see coarse.ts */ cuts?: number[] }

/** Growable vertex and index store. */
export class Mesh {
  p = new Float32Array(3072); n = new Int16Array(4096); i = new Uint8Array(4096); t = new Float32Array(2048); x = new Uint32Array(6144); nv = 0; nx = 0;
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, a: number, b: number, c: number, d: number, u: number, v: number): number {
    const k = this.nv++;
    if (this.nv * 3 > this.p.length) { const g = <T extends Float32Array | Int16Array | Uint8Array>(o: T): T => { const q = new (o.constructor as new (n: number) => T)(o.length * 2); q.set(o); return q; }; this.p = g(this.p); this.n = g(this.n); this.i = g(this.i); this.t = g(this.t); }
    this.p[k * 3] = x; this.p[k * 3 + 1] = y; this.p[k * 3 + 2] = z;
    this.n[k * 4] = nx * 32767; this.n[k * 4 + 1] = ny * 32767; this.n[k * 4 + 2] = nz * 32767;
    this.i[k * 4] = a; this.i[k * 4 + 1] = b; this.i[k * 4 + 2] = c; this.i[k * 4 + 3] = d; this.t[k * 2] = u; this.t[k * 2 + 1] = v;
    return k;
  }
  tri(a: number, b: number, c: number) {
    if (this.nx + 3 > this.x.length) { const q = new Uint32Array(this.x.length * 2); q.set(this.x); this.x = q; }
    this.x[this.nx++] = a; this.x[this.nx++] = b; this.x[this.nx++] = c;
  }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }
  /** flat quad a,b,c,d (counter-clockwise seen from outside) with its own vertices; uv = [ua,va, ub,vb, ...] */
  face(q: number[], info: number[], uv: number[]) {
    const ux = q[3] - q[0], uy = q[4] - q[1], uz = q[5] - q[2], vx = q[q.length - 3] - q[0], vy = q[q.length - 2] - q[1], vz = q[q.length - 1] - q[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const m = q.length / 3, v0 = this.nv; for (let k = 0; k < m; k++) this.vert(q[k * 3], q[k * 3 + 1], q[k * 3 + 2], nx, ny, nz, info[0], info[1] ?? 0, info[2] ?? 0, info[3] ?? 0, uv[k * 2], uv[k * 2 + 1]);
    for (let k = 2; k < m; k++) this.tri(v0, v0 + k - 1, v0 + k);
  }
  done(): MeshData { return { position: this.p.slice(0, this.nv * 3), normal: this.n.slice(0, this.nv * 4), info: this.i.slice(0, this.nv * 4), uv: this.t.slice(0, this.nv * 2), index: this.x.slice(0, this.nx) }; }
}

/** One regular height grid, split into triangles along the (i,j)->(i+1,j+1) diagonal exactly like `sampleGrid`. Centred on the origin. */
export class Lattice {
  readonly sx: number; readonly sz: number; private gx: Float32Array; private gz: Float32Array;
  constructor(readonly h: Float32Array, readonly nx: number, readonly nz: number, readonly w: number, readonly d: number, readonly ox = -w / 2, readonly oz = -d / 2) {
    this.sx = w / (nx - 1); this.sz = d / (nz - 1);
    const n = nx * nz, gx = (this.gx = new Float32Array(n)), gz = (this.gz = new Float32Array(n));
    // second-order one-sided differences on the rim, so both cells of a border get (nearly) the same normal
    const g = (i: number, k: number, m: number, st: number) => (k === 0 ? (-3 * h[i] + 4 * h[i + st] - h[i + 2 * st]) / 2 : k === m - 1 ? (3 * h[i] - 4 * h[i - st] + h[i - 2 * st]) / 2 : (h[i + st] - h[i - st]) / 2);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; gx[k] = g(k, i, nx, 1) / this.sx; gz[k] = g(k, j, nz, nx) / this.sz; }
  }
  y(x: number, z: number): number {
    const fx = Math.min(Math.max((x - this.ox) / this.sx, 0), this.nx - 1.00001), fz = Math.min(Math.max((z - this.oz) / this.sz, 0), this.nz - 1.00001), ix = fx | 0, iz = fz | 0, u = fx - ix, v = fz - iz, i = iz * this.nx + ix, g = this.h, a = g[i], c = g[i + this.nx + 1];
    return u >= v ? a + (g[i + 1] - a) * u + (c - g[i + 1]) * v : a + (c - g[i + this.nx]) * u + (g[i + this.nx] - a) * v;
  }
  /** smooth surface normal (bilinear gradient) */
  normal(x: number, z: number, o: number[]): number[] {
    const fx = Math.min(Math.max((x - this.ox) / this.sx, 0), this.nx - 1.00001), fz = Math.min(Math.max((z - this.oz) / this.sz, 0), this.nz - 1.00001), ix = fx | 0, iz = fz | 0, u = fx - ix, v = fz - iz, i = iz * this.nx + ix, n = this.nx;
    const f = (g: Float32Array) => (g[i] * (1 - u) + g[i + 1] * u) * (1 - v) + (g[i + n] * (1 - u) + g[i + n + 1] * u) * v, a = -f(this.gx), b = -f(this.gz), l = 1 / Math.sqrt(a * a + b * b + 1);
    o[0] = a * l; o[1] = l; o[2] = b * l; return o;
  }
  private a = new Float64Array(96); private b = new Float64Array(96); private c = new Float64Array(96); private e = new Float64Array(96);
  /**
   * Cuts a convex polygon (x,z pairs) so that every piece lies inside one lattice triangle; pieces go to `out` (consume at once, the buffer is reused).
   * Polygons that follow the surface within `tol` metres anyway stay whole, which saves most triangles in flat cities.
   */
  cut(P: ArrayLike<number>, n: number, out: (p: ArrayLike<number>, n: number) => void, tol = 0.006) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const { ox, oz, sx, sz, h, nx } = this;
    for (let i = 0; i < n; i++) { const x = P[i * 2], z = P[i * 2 + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    const e = 1e-6, i0 = Math.max(0, Math.floor((x0 - ox) / sx + e)), i1 = Math.min(nx - 2, Math.max(i0, Math.ceil((x1 - ox) / sx - e) - 1)), j0 = Math.max(0, Math.floor((z0 - oz) / sz + e)), j1 = Math.min(this.nz - 2, Math.max(j0, Math.ceil((z1 - oz) / sz - e) - 1));
    // plane through the three most useful corners against all lattice nodes around
    const ax = P[0], az = P[1]; let best = 0, bi = 1; for (let i = 1; i + 1 < n; i++) { const s = Math.abs((P[i * 2] - ax) * (P[i * 2 + 3] - az) - (P[i * 2 + 1] - az) * (P[i * 2 + 2] - ax)); if (s > best) { best = s; bi = i; } }
    if (best < 1e-5) return;
    const bx = P[bi * 2] - ax, bz = P[bi * 2 + 1] - az, cx = P[bi * 2 + 2] - ax, cz = P[bi * 2 + 3] - az, det = bx * cz - bz * cx, ya = this.y(ax, az), yb = this.y(P[bi * 2], P[bi * 2 + 1]) - ya, yc = this.y(P[bi * 2 + 2], P[bi * 2 + 3]) - ya, px = (yb * cz - yc * bz) / det, pz = (yc * bx - yb * cx) / det;
    let flat = true; for (let j = j0; j <= j1 + 1 && flat; j++) for (let i = i0; i <= i1 + 1; i++) if (Math.abs(h[j * nx + i] - ya - px * (ox + i * sx - ax) - pz * (oz + j * sz - az)) > tol) { flat = false; break; }
    if (flat) return out(P, n);
    for (let j = j0; j <= j1; j++) {
      let A: ArrayLike<number> = P, na = n;
      if (j1 > j0) { na = clip(A, na, 0, 1, -(oz + j * sz), this.a); if (na < 3) continue; na = clip(this.a, na, 0, -1, oz + (j + 1) * sz, this.b); if (na < 3) continue; A = this.b; }
      let p = i0, q = i1; if (i1 > i0) { let a = 1e9, b = -1e9; for (let i = 0; i < na; i++) { a = Math.min(a, A[i * 2]); b = Math.max(b, A[i * 2]); } p = Math.max(i0, Math.floor((a - ox) / sx + e)); q = Math.min(i1, Math.ceil((b - ox) / sx - e) - 1); }
      for (let i = p; i <= q; i++) {
        let B: ArrayLike<number> = A, nb = na;
        if (q > p) { nb = clip(B, nb, 1, 0, -(ox + i * sx), this.a); if (nb < 3) continue; nb = clip(this.a, nb, -1, 0, ox + (i + 1) * sx, this.c); if (nb < 3) continue; B = this.c; }
        const k = j * nx + i; if (Math.abs(h[k] + h[k + nx + 1] - h[k + 1] - h[k + nx]) < tol) { out(B, nb); continue; }
        const da = 1 / sx, db = -1 / sz, dc = -(ox + i * sx) / sx + (oz + j * sz) / sz;
        let m = clip(B, nb, da, db, dc, this.e); if (m > 2) out(this.e, m);
        m = clip(B, nb, -da, -db, -dc, this.e); if (m > 2) out(this.e, m);
      }
    }
  }
  /** parameters 0..1 where the segment crosses lattice lines, ascending, ends included */
  crossings(x0: number, z0: number, x1: number, z1: number, tol = 0.006): number[] {
    const { ox, oz, sx, sz } = this, a = (x0 - ox) / sx, b = (z0 - oz) / sz, dx = (x1 - x0) / sx, dz = (z1 - z0) / sz, t = [0, 1];
    const add = (p: number, d: number) => { if (Math.abs(d) < 1e-9) return; const lo = Math.ceil(Math.min(p, p + d)), hi = Math.floor(Math.max(p, p + d)); for (let k = lo; k <= hi; k++) { const s = (k - p) / d; if (s > 1e-3 && s < 1 - 1e-3) t.push(s); } };
    add(a, dx); add(b, dz); add(a - b, dx - dz); t.sort((p, q) => p - q);
    // drop the ones that do not bend the line
    const o = [0]; for (let k = 1; k < t.length - 1; k++) { const p = o[o.length - 1], q = t[k + 1], y = (s: number) => this.y(x0 + (x1 - x0) * s, z0 + (z1 - z0) * s), f = (t[k] - p) / Math.max(1e-9, q - p); if (Math.abs(y(p) + (y(q) - y(p)) * f - y(t[k])) > tol) o.push(t[k]); }
    o.push(1); return o;
  }
}
/** keeps the part of a convex polygon where a*x + b*z + c >= 0; returns the new vertex count */
export function clip(P: ArrayLike<number>, n: number, a: number, b: number, c: number, out: Float64Array): number {
  let m = 0, px = P[n * 2 - 2], pz = P[n * 2 - 1], ps = a * px + b * pz + c;
  for (let i = 0; i < n; i++) {
    const x = P[i * 2], z = P[i * 2 + 1], s = a * x + b * z + c;
    if (ps >= 0 !== s >= 0) { const t = ps / (ps - s); out[m * 2] = px + (x - px) * t; out[m * 2 + 1] = pz + (z - pz) * t; m++; }
    if (s >= 0) { out[m * 2] = x; out[m * 2 + 1] = z; m++; }
    px = x; pz = z; ps = s;
  }
  return m;
}

export interface Chain { pts: number[] /* x,z.. */; closed: boolean; seg: number[] /* source segment index per edge */ }
/** Joins loose directed segments (x0,z0,x1,z1) into polylines. */
export function chains(s: ArrayLike<number>, eps = 0.02): Chain[] {
  const n = s.length / 4, K = (x: number, z: number) => Math.round(x / eps) * 4194304 + Math.round(z / eps), from = new Map<number, number[]>(), indeg = new Map<number, number>(), used = new Uint8Array(n), out: Chain[] = [];
  for (let i = 0; i < n; i++) { if (Math.hypot(s[i * 4 + 2] - s[i * 4], s[i * 4 + 3] - s[i * 4 + 1]) < 1e-3) { used[i] = 1; continue; } const a = K(s[i * 4], s[i * 4 + 1]), b = K(s[i * 4 + 2], s[i * 4 + 3]), l = from.get(a); if (l) l.push(i); else from.set(a, [i]); indeg.set(b, (indeg.get(b) ?? 0) + 1); }
  const run = (i: number) => {
    const pts = [s[i * 4], s[i * 4 + 1]], seg: number[] = [], k0 = K(pts[0], pts[1]); let closed = false;
    for (let c: number | undefined = i; c !== undefined;) {
      used[c] = 1; seg.push(c); const x = s[c * 4 + 2], z = s[c * 4 + 3], k = K(x, z), dx = x - s[c * 4], dz = z - s[c * 4 + 1]; pts.push(x, z); if (k === k0) { closed = true; break; }
      let best: number | undefined, bs = -2; for (const j of from.get(k) ?? []) if (!used[j]) { const ex = s[j * 4 + 2] - s[j * 4], ez = s[j * 4 + 3] - s[j * 4 + 1], q = (dx * ex + dz * ez) / (Math.hypot(dx, dz) * Math.hypot(ex, ez) || 1); if (q > bs) { bs = q; best = j; } }
      c = best;
    }
    out.push({ pts, closed, seg });
  };
  for (let i = 0; i < n; i++) if (!used[i] && !indeg.get(K(s[i * 4], s[i * 4 + 1]))) run(i);
  for (let i = 0; i < n; i++) if (!used[i]) run(i);
  return out;
}
/** Per point: mitre direction to the LEFT (dz,-dx) of the walking direction, scaled so that an offset of 1 keeps a distance of 1 to both edges (limited at sharp corners). */
export function mitres(c: Chain, limit = 2): { x: Float32Array; z: Float32Array; turn: Float32Array } {
  const n = c.pts.length / 2, x = new Float32Array(n), z = new Float32Array(n), turn = new Float32Array(n), p = c.pts;
  const dir = (i: number): [number, number] => { const a = p[i * 2 + 2] - p[i * 2], b = p[i * 2 + 3] - p[i * 2 + 1], l = Math.hypot(a, b) || 1; return [a / l, b / l]; };
  for (let i = 0; i < n; i++) {
    const A = i > 0 ? dir(i - 1) : c.closed ? dir(n - 2) : dir(0), B = i < n - 1 ? dir(i) : c.closed ? dir(0) : dir(n - 2);
    let mx = A[1] + B[1], mz = -A[0] - B[0]; const l = Math.hypot(mx, mz); if (l < 1e-3) { mx = B[1]; mz = -B[0]; } else { mx /= l; mz /= l; }
    const k = Math.min(limit, 1 / Math.max(0.05, mx * B[1] - mz * B[0])); x[i] = mx * k; z[i] = mz * k; turn[i] = A[0] * B[1] - A[1] * B[0];
  }
  return { x, z, turn };
}
/** triangle scan conversion at pixel centres on a square grid covering [ox,ox+w]x[oz,oz+d] */
export function fillTri(out: Uint8Array, N: number, w: number, d: number, ox: number, oz: number, ax: number, az: number, bx: number, bz: number, cx: number, cz: number, value: number) {
  const kx = N / w, kz = N / d; ax = (ax - ox) * kx - 0.5; bx = (bx - ox) * kx - 0.5; cx = (cx - ox) * kx - 0.5; az = (az - oz) * kz - 0.5; bz = (bz - oz) * kz - 0.5; cz = (cz - oz) * kz - 0.5;
  const y0 = Math.max(0, Math.ceil(Math.min(az, bz, cz))), y1 = Math.min(N - 1, Math.floor(Math.max(az, bz, cz)));
  for (let y = y0; y <= y1; y++) {
    let l = 1e9, r = -1e9; const e = (x0: number, z0: number, x1: number, z1: number) => { if (z0 <= y !== z1 <= y || z0 === y || z1 === y) { const x = z0 === z1 ? x0 : x0 + ((y - z0) / (z1 - z0)) * (x1 - x0); if (z0 === z1) { l = Math.min(l, x1); r = Math.max(r, x1); } l = Math.min(l, x); r = Math.max(r, x); } };
    e(ax, az, bx, bz); e(bx, bz, cx, cz); e(cx, cz, ax, az); const a = Math.max(0, Math.ceil(l)), b = Math.min(N - 1, Math.floor(r)); if (b >= a) out.fill(value, y * N + a, y * N + b + 1);
  }
}
