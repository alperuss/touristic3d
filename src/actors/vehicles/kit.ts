/**
 * Geometry kit for vehicles: one growing vertex buffer with colour + surface data per vertex, so a whole
 * vehicle becomes one mesh with one material. Re-exported by base.ts.
 *
 * Local space as in VehicleSpec: front = -Z, right = +X, Y up. With `mirror` the finished buffer is reflected in X
 * (positions, normals, winding), so left-hand-traffic builds need no second model.
 */
import * as THREE from 'three';

export type V3 = readonly [number, number, number];
export type V2 = readonly [number, number];

/** What glows on a vehicle. Index into the `uLamp` uniform of the vehicle material. */
export const enum Lamp { None, Head, Drl, Tail, Brake, IndL, IndR, Cabin /* interior ceiling light */, Screen /* always-on little displays */, Door /* lit while the doors are open */, Reverse, Marker /* small position lights at night */, Stop /* STOP requested */, Sign /* illuminated roof sign / line number box */, Window /* dark glass in far versions, glows warm at night */ }
/** Procedural surface patterns, drawn in the shader from the local position. */
export const enum Pat { Fabric = 16, Vinyl, Rib, Brushed, Perf, Louvre, Tread, Wood, Weave, Livery /* paint: vertex colour, crossed by the diagonal accent sweep */, /* figure colours, per instance */ Skin, Top, Bottom, Hair }
const F_INSIDE = 32, F_PAINT = 64;

export interface Surf {
  color: number | THREE.Color; rough?: number; metal?: number;
  /** ambient visibility 0..1: interiors about 0.35-0.55, wheel arches 0.15 */
  occ?: number;
  lamp?: Lamp; pat?: Pat;
  /** lit by the cabin lights at night */
  inside?: boolean;
  /** multiplied by the instance paint colour (TrafficCars) */
  paint?: boolean;
}
/** Shorthand for a surface. */
export const surf = (color: number | THREE.Color, rough = 0.6, metal = 0, o: Partial<Surf> = {}): Surf => ({ color, rough, metal, ...o });

export const shade = (hex: number | THREE.Color, k: number): THREE.Color => { const c = new THREE.Color(hex); return k <= 1 ? c.multiplyScalar(k) : c.lerp(new THREE.Color(1, 1, 1), k - 1); };

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Color();

export class Geo {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private s: number[] = []; private idx: number[] = []; private w: number[] = [];
  private m = new THREE.Matrix4(); private nm = new THREE.Matrix3(); private stack: THREE.Matrix4[] = [];
  private col = [1, 1, 1]; private sf = [0, 0, 0, 0]; private last: Surf | null = null;
  /** wheel data for vertices written from now on: centre y, z and 1 = rolls, 2 = also steers (used by the instanced traffic shader) */
  wheel: V3 = [0, 0, 0];
  constructor(readonly mirror = false) {}
  get triangles() { return this.idx.length / 3; }
  get vertices() { return this.p.length / 3; }

  // --- transform stack -------------------------------------------------------------------
  with(m: THREE.Matrix4, f: () => void): this { this.stack.push(this.m.clone()); this.m.multiply(m); this.nm.getNormalMatrix(this.m); f(); this.m.copy(this.stack.pop()!); this.nm.getNormalMatrix(this.m); return this; }
  /** move, then rotate (radians, order Y X Z) */
  at(x: number, y: number, z: number, f: () => void, ry = 0, rx = 0, rz = 0): this { return this.with(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z), f); }

  // --- raw -------------------------------------------------------------------------------
  use(s: Surf) {
    if (s === this.last) return; this.last = s;
    _c.set(s.color); this.col = [_c.r, _c.g, _c.b];
    this.sf = [s.rough ?? 0.6, s.metal ?? 0, s.occ ?? 1, ((s.pat ?? s.lamp ?? 0) | (s.inside ? F_INSIDE : 0) | (s.paint ? F_PAINT : 0)) / 255];
  }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, k = 1): number {
    _v.set(x, y, z).applyMatrix4(this.m); _n.set(nx, ny, nz).applyMatrix3(this.nm).normalize();
    this.p.push(_v.x, _v.y, _v.z); this.n.push(_n.x, _n.y, _n.z); this.c.push(this.col[0] * k, this.col[1] * k, this.col[2] * k); this.s.push(...this.sf); this.w.push(...this.wheel);
    return this.p.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.idx.push(a, b, c); }

  // --- surfaces --------------------------------------------------------------------------
  /** Flat quad a,b,c,d counter-clockwise seen from outside. */
  quad(a: V3, b: V3, c: V3, d: V3, s: Surf) {
    this.use(s);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const i = [a, b, c, d].map((q) => this.vert(q[0], q[1], q[2], nx, ny, nz)); this.idx.push(i[0], i[1], i[2], i[0], i[2], i[3]);
  }
  /**
   * Smooth surface fn(u,v), u and v in 0..1, normals from neighbours. `face` = a direction the surface must look at on
   * average, or a function giving it per point (e.g. away from a centre line); without it the front is du x dv.
   */
  grid(nu: number, nv: number, fn: (u: number, v: number) => V3, s: Surf | ((u: number, v: number) => Surf), o: { face?: V3; wrapU?: boolean; k?: (u: number, v: number) => number; us?: readonly number[]; vs?: readonly number[]; skip?: (iu: number, iv: number) => boolean } = {}) {
    const us = o.us ?? Array.from({ length: nu + 1 }, (_, i) => i / nu), vs = o.vs ?? Array.from({ length: nv + 1 }, (_, i) => i / nv); nu = us.length - 1; nv = vs.length - 1;
    const P: V3[] = []; for (const v of vs) for (const u of us) P.push(fn(u, v));
    const g = (i: number, j: number) => P[j * (nu + 1) + i], N: V3[] = []; let dot = 0;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const i0 = i > 0 ? i - 1 : o.wrapU ? nu - 1 : 0, i1 = i < nu ? i + 1 : o.wrapU ? 1 : nu;
      let a = g(i0, j), b = g(i1, j); const c = g(i, Math.max(0, j - 1)), d = g(i, Math.min(nv, j + 1));
      if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1e-6) { const jj = j === 0 ? 1 : j === nv ? nv - 1 : j; a = g(i0, jj); b = g(i1, jj); } // pole
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - c[0], vy = d[1] - c[1], vz = d[2] - c[2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z) || 1; N.push([x / l, y / l, z / l]);
      if (o.face) dot += (x * o.face[0] + y * o.face[1] + z * o.face[2]) / l;
    }
    const flip = o.face ? dot < 0 : false, id: number[] = [];
    if (typeof s !== 'function') {
      this.use(s);
      for (let j = 0, k = 0; j <= nv; j++) for (let i = 0; i <= nu; i++, k++) { const n = N[k], q = P[k], f = flip ? -1 : 1; id.push(this.vert(q[0], q[1], q[2], n[0] * f, n[1] * f, n[2] * f, o.k ? o.k(us[i], vs[j]) : 1)); }
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { if (o.skip?.(i, j)) continue; const a = id[j * (nu + 1) + i], b = a + 1, c = b + nu + 1, d = a + nu + 1; this.pair(a, b, c, d, flip); }
    } else for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { // one surface per cell
      if (o.skip?.(i, j)) continue; this.use(s((us[i] + us[i + 1]) / 2, (vs[j] + vs[j + 1]) / 2));
      const q = [j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i].map((k) => this.vert(P[k][0], P[k][1], P[k][2], ...(flip ? [-N[k][0], -N[k][1], -N[k][2]] : N[k]) as [number, number, number]));
      this.pair(q[0], q[1], q[2], q[3], flip);
    }
  }
  private area(a: number, b: number, c: number) { const p = this.p, i = a * 3, j = b * 3, k = c * 3, ux = p[j] - p[i], uy = p[j + 1] - p[i + 1], uz = p[j + 2] - p[i + 2], vx = p[k] - p[i], vy = p[k + 1] - p[i + 1], vz = p[k + 2] - p[i + 2]; return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx); }
  private pair(a: number, b: number, c: number, d: number, flip: boolean) {
    const t = (x: number, y: number, z: number) => { if (this.area(x, y, z) > 1e-10) flip ? this.idx.push(x, z, y) : this.idx.push(x, y, z); }; t(a, b, c); t(a, c, d);
  }
  /**
   * Flat or gently bent plate: outline and holes in (a,b), mapped to 3D. With `thick` (vector from front to back) it gets a
   * back face and closed edges, so door and window openings show real wall thickness.
   */
  plate(outline: readonly V2[], holes: readonly (readonly V2[])[], map: (a: number, b: number) => V3, face: V3, s: Surf, o: { thick?: V3; back?: Surf | null; edge?: Surf; rim?: boolean; normal?: (a: number, b: number) => V3; holeEdge?: Surf } = {}) {
    const ring = (r: readonly V2[]) => r.map(([x, y]) => new THREE.Vector2(x, y)), c = ring(outline), h = holes.map(ring);
    if (THREE.ShapeUtils.isClockWise(c)) c.reverse(); for (const q of h) if (!THREE.ShapeUtils.isClockWise(q)) q.reverse();
    const tris = THREE.ShapeUtils.triangulateShape(c, h), all = [c, ...h].flat(), P = all.map((q) => map(q.x, q.y));
    // orientation of the map: does counter-clockwise in (a,b) look at `face`?
    const e = 1e-3, q0 = map(c[0].x, c[0].y), qa = map(c[0].x + e, c[0].y), qb = map(c[0].x, c[0].y + e);
    const cr: V3 = [(qa[1] - q0[1]) * (qb[2] - q0[2]) - (qa[2] - q0[2]) * (qb[1] - q0[1]), (qa[2] - q0[2]) * (qb[0] - q0[0]) - (qa[0] - q0[0]) * (qb[2] - q0[2]), (qa[0] - q0[0]) * (qb[1] - q0[1]) - (qa[1] - q0[1]) * (qb[0] - q0[0])];
    const flip = cr[0] * face[0] + cr[1] * face[1] + cr[2] * face[2] < 0;
    const nor = (i: number): V3 => o.normal ? o.normal(all[i].x, all[i].y) : face;
    this.use(s); const id = P.map((q, i) => this.vert(q[0], q[1], q[2], ...nor(i))); for (const [x, y, z] of tris) flip ? this.idx.push(id[x], id[z], id[y]) : this.idx.push(id[x], id[y], id[z]);
    if (!o.thick) return; const t = o.thick;
    if (o.back !== null) { this.use(o.back ?? s); const ib = P.map((q, i) => { const n = nor(i); return this.vert(q[0] + t[0], q[1] + t[1], q[2] + t[2], -n[0], -n[1], -n[2]); }); for (const [x, y, z] of tris) flip ? this.idx.push(ib[x], ib[y], ib[z]) : this.idx.push(ib[x], ib[z], ib[y]); }
    let base = 0;
    [c, ...h].forEach((r, ri) => {
      if (ri > 0 || o.rim !== false) for (let i = 0; i < r.length; i++) {
        const j = (i + 1) % r.length, A = P[base + i], B = P[base + j], C: V3 = [B[0] + t[0], B[1] + t[1], B[2] + t[2]], D: V3 = [A[0] + t[0], A[1] + t[1], A[2] + t[2]], es = (ri ? o.holeEdge : undefined) ?? o.edge ?? s;
        flip ? this.quad(A, B, C, D, es) : this.quad(B, A, D, C, es);
      }
      base += r.length;
    });
  }

  // --- solids ----------------------------------------------------------------------------
  /** Box centred at the origin; r > 0 gives a soft 1-step bevel (44 triangles), r = 0 is sharp (12). */
  box(w: number, h: number, d: number, s: Surf, r = 0, at: V3 = [0, 0, 0]) {
    const [cx, cy, cz] = at, H = [w / 2, h / 2, d / 2]; this.use(s); r = Math.min(r, H[0], H[1], H[2]);
    // corner vertices per face: V[axis][signs] = the corner on the face with normal `axis`
    const V: number[][] = [[], [], []];
    for (let ax = 0; ax < 3; ax++) for (let k = 0; k < 8; k++) {
      const sg = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1], q = sg.map((v, i) => v * (H[i] - (i === ax ? 0 : r))), n = [0, 0, 0]; n[ax] = sg[ax];
      V[ax].push(this.vert(cx + q[0], cy + q[1], cz + q[2], n[0], n[1], n[2]));
    }
    const dir = (a: number, b: number, c: number, want: number[]) => { const p = this.p, n = this.n; void want; const i = a * 3, j = b * 3, k = c * 3, ux = p[j] - p[i], uy = p[j + 1] - p[i + 1], uz = p[j + 2] - p[i + 2], vx = p[k] - p[i], vy = p[k + 1] - p[i + 1], vz = p[k + 2] - p[i + 2]; const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const d2 = x * (n[i] + n[j] + n[k]) + y * (n[i + 1] + n[j + 1] + n[k + 1]) + z * (n[i + 2] + n[j + 2] + n[k + 2]); d2 >= 0 ? this.idx.push(a, b, c) : this.idx.push(a, c, b); };
    for (let ax = 0; ax < 3; ax++) for (const sg of [0, 1]) { const u = 1 << ((ax + 1) % 3), v = 1 << ((ax + 2) % 3), k = sg << ax; dir(V[ax][k], V[ax][k | u], V[ax][k | u | v], []); dir(V[ax][k], V[ax][k | u | v], V[ax][k | v], []); }
    if (r <= 0) return;
    for (let e = 0; e < 3; e++) { const a = (e + 1) % 3, b = (e + 2) % 3, E = 1 << e; for (let k = 0; k < 4; k++) { const f = ((k & 1) << a) | ((k >> 1) << b); dir(V[a][f], V[a][f | E], V[b][f | E], []); dir(V[a][f], V[b][f | E], V[b][f], []); } }
    for (let k = 0; k < 8; k++) dir(V[0][k], V[1][k], V[2][k], []);
  }
  /** Surface of revolution around +Y. profile = [radius, y] from bottom to top on the outside; edges sharper than ~40 degrees stay crisp. */
  lathe(profile: readonly V2[], seg: number, s: Surf | ((i: number) => Surf), o: { a0?: number; a1?: number; crease?: number } = {}) {
    const a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2, cr = Math.cos((o.crease ?? 40) * Math.PI / 180), nrm: V2[] = [];
    for (let i = 0; i < profile.length - 1; i++) { const dr = profile[i + 1][0] - profile[i][0], dy = profile[i + 1][1] - profile[i][1], l = Math.hypot(dr, dy) || 1; nrm.push([dy / l, -dr / l]); }
    for (let i = 0; i < nrm.length; i++) {
      this.use(typeof s === 'function' ? s(i) : s);
      const end = (k: number): V2 => { const a = nrm[i], b = nrm[k]; if (!b || a[0] * b[0] + a[1] * b[1] < cr) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
      const n0 = end(i - 1), n1 = end(i + 1), A = profile[i], B = profile[i + 1], row: number[][] = [[], []];
      for (let k = 0; k <= seg; k++) { const a = a0 + (a1 - a0) * k / seg, c = Math.cos(a), sn = Math.sin(a); row[0].push(this.vert(A[0] * c, A[1], A[0] * sn, n0[0] * c, n0[1], n0[0] * sn)); row[1].push(this.vert(B[0] * c, B[1], B[0] * sn, n1[0] * c, n1[1], n1[0] * sn)); }
      for (let k = 0; k < seg; k++) { if (A[0] > 1e-5) this.idx.push(row[0][k], row[1][k], row[0][k + 1]); if (B[0] > 1e-5) this.idx.push(row[1][k], row[1][k + 1], row[0][k + 1]); }
    }
  }
  /** Cylinder with small bevelled caps along +Y from y=0 to h. */
  cyl(r: number, h: number, seg: number, s: Surf, bevel = Math.min(r, h) * 0.12, r1 = r) { this.lathe([[0, 0], [r - bevel, 0], [r, bevel], [r1, h - bevel], [r1 - bevel, h], [0, h]], seg, s); }
  /** Round bar along a path; `r` may vary per point. Bends are filleted when `bend` > 0. */
  tube(pts: readonly V3[], r: number | readonly number[], seg: number, s: Surf, o: { bend?: number; steps?: number /* per bend, default 3 */; caps?: boolean; flat?: number /* squash of the second axis */; round?: boolean } = {}) {
    let P = pts.map((q) => new THREE.Vector3(...q)), R = typeof r === 'number' ? P.map(() => r) : [...r];
    if (o.bend) {
      const Q: THREE.Vector3[] = [P[0]], RR = [R[0]];
      for (let i = 1; i < P.length - 1; i++) { const a = P[i - 1], b = P[i], c = P[i + 1], k = Math.min(o.bend, a.distanceTo(b) * 0.45, b.distanceTo(c) * 0.45), p0 = b.clone().add(a.clone().sub(b).setLength(k)), p1 = b.clone().add(c.clone().sub(b).setLength(k)); const st = o.steps ?? 3; for (let t = 0; t <= st; t++) { const u = t / st; Q.push(p0.clone().multiplyScalar((1 - u) ** 2).addScaledVector(b, 2 * u * (1 - u)).addScaledVector(p1, u * u)); RR.push(R[i]); } }
      Q.push(P[P.length - 1]); RR.push(R[R.length - 1]); P = Q; R = RR;
    }
    if (o.round) { // hemispherical ends
      const a = P[0], b = P[P.length - 1], da = a.clone().sub(P[1]).normalize(), db = b.clone().sub(P[P.length - 2]).normalize(), ra = R[0], rb = R[R.length - 1];
      P = [a.clone().addScaledVector(da, ra), a.clone().addScaledVector(da, ra * 0.7), ...P, b.clone().addScaledVector(db, rb * 0.7), b.clone().addScaledVector(db, rb)]; R = [0, ra * 0.7, ...R, rb * 0.7, 0];
    }
    const T = P.map((_, i) => (P[Math.min(i + 1, P.length - 1)]).clone().sub(P[Math.max(i - 1, 0)]).normalize());
    let U = Math.abs(T[0].y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); this.use(s); const rows: number[][] = [];
    for (let i = 0; i < P.length; i++) {
      U = U.clone().addScaledVector(T[i], -U.dot(T[i])).normalize(); const W = T[i].clone().cross(U), f = o.flat ?? 1, slope = i === 0 || i === P.length - 1 ? 0 : (R[i + 1] - R[i - 1]) / (P[i + 1].distanceTo(P[i - 1]) || 1), row: number[] = [];
      for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a), x = U.x * c + W.x * sn * f, y = U.y * c + W.y * sn * f, z = U.z * c + W.z * sn * f, e = T[i], cap = R[i] === 0 ? (i ? 1 : -1) : 0; row.push(cap ? this.vert(P[i].x, P[i].y, P[i].z, e.x * cap, e.y * cap, e.z * cap) : this.vert(P[i].x + x * R[i], P[i].y + y * R[i], P[i].z + z * R[i], U.x * c + W.x * sn / f - e.x * slope, U.y * c + W.y * sn / f - e.y * slope, U.z * c + W.z * sn / f - e.z * slope)); }
      rows.push(row);
    }
    for (let i = 0; i < P.length - 1; i++) for (let k = 0; k < seg; k++) { const a = rows[i][k], b = rows[i][k + 1], c = rows[i + 1][k + 1], d = rows[i + 1][k]; if (R[i] > 0) this.idx.push(a, b, c); if (R[i + 1] > 0) this.idx.push(a, c, d); }
    if (o.caps && !o.round) for (const e of [0, P.length - 1]) { const t = T[e], sg = e ? 1 : -1, c = this.vert(P[e].x, P[e].y, P[e].z, t.x * sg, t.y * sg, t.z * sg), rr = rows[e].map((i) => this.vertAt(i, t.x * sg, t.y * sg, t.z * sg)); for (let k = 0; k < seg; k++) e ? this.idx.push(c, rr[k], rr[k + 1]) : this.idx.push(c, rr[k + 1], rr[k]); }
  }
  /** copy of a finished vertex with another (local) normal */
  private vertAt(i: number, nx: number, ny: number, nz: number) { _n.set(nx, ny, nz).applyMatrix3(this.nm).normalize(); this.p.push(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]); this.n.push(_n.x, _n.y, _n.z); this.c.push(...this.col); this.s.push(...this.sf); this.w.push(...this.wheel); return this.p.length / 3 - 1; }
  /** Ellipsoid / soft blob. */
  ball(at: V3, r: V3, seg: number, s: Surf, o: { v0?: number; v1?: number; rows?: number } = {}) {
    const v0 = o.v0 ?? 0, v1 = o.v1 ?? 1, rows = o.rows ?? Math.max(4, seg >> 1); this.use(s); const id: number[][] = [];
    for (let j = 0; j <= rows; j++) { const f = Math.PI * (v0 + (v1 - v0) * j / rows), y = -Math.cos(f), q = Math.sin(f), row: number[] = []; for (let k = 0; k <= seg; k++) { const a = k / seg * Math.PI * 2, x = q * Math.cos(a), z = q * Math.sin(a); row.push(this.vert(at[0] + x * r[0], at[1] + y * r[1], at[2] + z * r[2], x / r[0], y / r[1], z / r[2])); } id.push(row); }
    for (let j = 0; j < rows; j++) for (let k = 0; k < seg; k++) { const a = id[j][k], b = id[j][k + 1], c = id[j + 1][k + 1], d = id[j + 1][k]; if (j > 0 || v0 > 0) this.idx.push(a, c, b); if (j < rows - 1 || v1 < 1) this.idx.push(a, d, c); }
  }
  /**
   * Soft-edged slab: outline in XY (counter-clockwise seen from +Z) extruded from z0 to z1, the +Z rim rounded by `bevel`.
   * Cushions, housings, lamp lenses, buttons. Turn it with at(). `bulge` lifts the middle of the front.
   */
  pad(outline: readonly V2[], z0: number, z1: number, bevel: number, s: Surf, o: { back?: boolean; bulge?: number; side?: Surf } = {}) {
    const n = outline.length, N: V2[] = outline.map((p, i) => { const a = outline[(i + n - 1) % n], b = outline[(i + 1) % n], d1 = [p[1] - a[1], a[0] - p[0]], d2 = [b[1] - p[1], p[0] - b[0]], l1 = Math.hypot(d1[0], d1[1]) || 1, l2 = Math.hypot(d2[0], d2[1]) || 1, x = d1[0] / l1 + d2[0] / l2, y = d1[1] / l1 + d2[1] / l2, l = Math.hypot(x, y) || 1; return [x / l, y / l]; });
    this.use(o.side ?? s); const ring = (z: number, e: number, k: number, c = 0) => outline.map((p, i) => this.vert(p[0] - N[i][0] * e, p[1] - N[i][1] * e, z + c, N[i][0] * k, N[i][1] * k, Math.sqrt(Math.max(0, 1 - k * k))));
    const A = ring(z0, 0, 1), B = ring(z1 - bevel, 0, 1), link = (R: number[], Q: number[]) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; this.idx.push(R[i], R[j], Q[j], R[i], Q[j], Q[i]); } }; link(A, B); this.last = null; this.use(s);
    const B2 = o.side ? ring(z1 - bevel, 0, 1) : B, C = bevel > 0 ? ring(z1 - bevel * 0.29, bevel * 0.29, 0.7) : B2; if (bevel > 0) link(B2, C); const D = ring(z1, bevel, 0); if (bevel > 0) link(C, D);
    let cx = 0, cy = 0; for (const p of outline) { cx += p[0] / n; cy += p[1] / n; } const c = this.vert(cx, cy, z1 + (o.bulge ?? 0), 0, 0, 1); for (let i = 0; i < n; i++) this.idx.push(c, D[i], D[(i + 1) % n]);
    if (o.back) { const E = outline.map((p) => this.vert(p[0], p[1], z0, 0, 0, -1)), e = this.vert(cx, cy, z0, 0, 0, -1); for (let i = 0; i < n; i++) this.idx.push(e, E[(i + 1) % n], E[i]); }
  }
  /** Any indexed or plain three geometry, positions and normals only. */
  add(g: THREE.BufferGeometry, s: Surf) {
    this.use(s); if (!g.attributes.normal) g.computeVertexNormals(); const p = g.attributes.position, n = g.attributes.normal, b = this.vertices;
    for (let i = 0; i < p.count; i++) this.vert(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i));
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(b + g.index.getX(i)); else for (let i = 0; i < p.count; i++) this.idx.push(b + i);
  }

  /** Ready geometry: position, normal, color (linear), aSurf; `wheels` adds aWheel. */
  build(o: { wheels?: boolean } = {}): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), p = new Float32Array(this.p), n = new Int16Array(this.n.length / 3 * 4), nv = p.length / 3, idx = nv > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx);
    for (let i = 0; i < nv; i++) for (let k = 0; k < 3; k++) n[i * 4 + k] = Math.round(this.n[i * 3 + k] * 32767);
    if (this.mirror) { for (let i = 0; i < nv; i++) { p[i * 3] = -p[i * 3]; n[i * 4] = -n[i * 4]; } for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; } }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 4, true));
    const c = new Uint16Array(nv * 4); for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) c[i * 4 + k] = Math.round(Math.min(1, Math.max(0, this.c[i * 3 + k])) * 65535); c[i * 4 + 3] = 65535; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 4, true));
    const s = new Uint8Array(this.s.length); for (let i = 0; i < s.length; i++) s[i] = Math.round(Math.min(1, Math.max(0, this.s[i])) * 255); g.setAttribute('aSurf', new THREE.BufferAttribute(s, 4, true));
    if (o.wheels) g.setAttribute('aWheel', new THREE.BufferAttribute(new Float32Array(this.w), 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}

// --- 2D helpers -------------------------------------------------------------------------------
/** Rounded rectangle outline, counter-clockwise. r may be one radius or [x0y0, x1y0, x1y1, x0y1]. */
export function roundRect(x0: number, y0: number, x1: number, y1: number, r: number | readonly number[], seg = 4): V2[] {
  const R = typeof r === 'number' ? [r, r, r, r] : r, out: V2[] = [], lim = Math.min(Math.abs(x1 - x0), Math.abs(y1 - y0)) / 2, c = [[x0, y0, 1, 1, Math.PI], [x1, y0, -1, 1, Math.PI * 1.5], [x1, y1, -1, -1, 0], [x0, y1, 1, -1, Math.PI / 2]];
  c.forEach(([x, y, sx, sy, a], i) => { const q = Math.min(R[i], lim); if (q < 1e-4) return void out.push([x, y]); for (let k = 0; k <= seg; k++) { const t = a + (Math.PI / 2) * k / seg; out.push([x + sx * q + q * Math.cos(t), y + sy * q + q * Math.sin(t)]); } });
  return out;
}
/** Band between an outline and the same outline shrunk by w: use as [outer, [inner]] with Geo.plate for rubber seals and frames. */
export const inset = (x0: number, y0: number, x1: number, y1: number, w: number, r: number, seg = 4): V2[] => roundRect(x0 + w, y0 + w, x1 - w, y1 - w, Math.max(0, r - w), seg);
/** Splits long edges of an outline, for plates on curved surfaces. */
export function densify(r: readonly V2[], step: number): V2[] { const out: V2[] = []; r.forEach((a, i) => { const b = r[(i + 1) % r.length], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let j = 0; j < k; j++) out.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]); }); return out; }
export const rad = (d: number) => d * Math.PI / 180;
