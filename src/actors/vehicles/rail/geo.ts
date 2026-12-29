/**
 * Geometry builder for rail vehicles and underground stations. One growing vertex buffer with colour, surface data and
 * rigid bones per vertex: a complete articulated train is one skinned mesh, so it costs a handful of draw calls.
 * `patch()` is the workhorse: any outline with holes, laid on any curved surface with exact normals (windows with real
 * rounded corners in a curved car body).
 */
import * as THREE from 'three';
import { surf, type Surf } from '../kit';

export type V3 = [number, number, number];
export type V2 = [number, number];

const F_INSIDE = 32, F_PAINT = 64;
/** Same surface with some values changed; `k` scales the colour. */
export const vary = (p: Surf, o: Partial<Surf> & { k?: number }): Surf => { const { k, ...q } = o, r = { ...p, ...q }; if (k !== undefined) r.color = new THREE.Color(r.color).multiplyScalar(k); return r; };

const TAU = Math.PI * 2;
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Builder {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private f: number[] = []; private t: number[] = []; private b: number[] = []; private w: number[] = []; private idx: number[] = [];
  private stack: { m: THREE.Matrix4; flip: boolean }[] = [];
  m = new THREE.Matrix4(); private nm = new THREE.Matrix3(); private flip = false;
  private last: Surf | null = null; private col = new THREE.Color(1, 1, 1); private sf = [0.6, 0, 1, 0];
  /** rigid bone of everything written from now on */
  bone = 0;
  /** optional second bone with weight 0..1 as a function of the final position (bellows) */
  blend: { bone: number; w: (x: number, y: number, z: number) => number } | null = null;
  /** ambient occlusion as a function of the final position and normal; multiplies Surf.occ */
  occ: ((x: number, y: number, z: number, nx: number, ny: number, nz: number) => number) | null = null;
  get triangles() { return this.idx.length / 3; }

  // --- transforms ------------------------------------------------------------------------
  push(m: THREE.Matrix4, f: () => void): this {
    this.stack.push({ m: this.m.clone(), flip: this.flip }); this.m.multiply(m); this.upd(); f();
    const s = this.stack.pop()!; this.m.copy(s.m); this.upd(); return this;
  }
  /** call after changing `m` directly */
  upd() { this.nm.getNormalMatrix(this.m); this.flip = this.m.determinant() < 0; }
  /** move then rotate (order Y X Z) then scale */
  at(x: number, y: number, z: number, f: () => void, ry = 0, rx = 0, rz = 0, s: number | V3 = 1): this {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
    if (s !== 1) m.scale(typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s)); return this.push(m, f);
  }
  /** runs f for the right side (+X) and mirrored for the left */
  sides(f: (side: 1 | -1) => void, only?: 1 | -1): this { for (const s of [1, -1] as const) if (!only || only === s) this.push(new THREE.Matrix4().makeScale(s, 1, 1), () => f(s)); return this; }
  /** current transform applied to a point */
  pt(x: number, y: number, z: number): V3 { const v = new THREE.Vector3(x, y, z).applyMatrix4(this.m); return [v.x, v.y, v.z]; }

  // --- raw -------------------------------------------------------------------------------
  use(p: Surf) { if (p === this.last) return this; this.last = p; this.col.set(p.color); this.sf = [p.rough ?? 0.6, p.metal ?? 0, p.occ ?? 1, (p.pat ?? p.lamp ?? 0) | (p.inside ? F_INSIDE : 0) | (p.paint ? F_PAINT : 0)]; return this; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, vv = 0, k = 1): number {
    const e = this.m.elements, q = this.nm.elements, C = this.col, F = this.sf;
    const X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
    let a = q[0] * nx + q[3] * ny + q[6] * nz, b = q[1] * nx + q[4] * ny + q[7] * nz, c = q[2] * nx + q[5] * ny + q[8] * nz; const l = Math.hypot(a, b, c) || 1; a /= l; b /= l; c /= l;
    this.p.push(X, Y, Z); this.n.push(a, b, c); this.c.push(C.r, C.g, C.b);
    this.f.push(F[0], F[1], F[2] * k * (this.occ ? this.occ(X, Y, Z, a, b, c) : 1), F[3]); this.t.push(u, vv);
    if (this.blend) { this.b.push(this.bone, this.blend.bone); this.w.push(1 - this.blend.w(X, Y, Z)); } else { this.b.push(this.bone, 0); this.w.push(1); }
    return this.p.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { this.flip ? this.idx.push(a, c, b) : this.idx.push(a, b, c); }
  /** Flat quad, counter-clockwise seen from the front. uv in metres along ab and ad unless given. */
  quad(a: V3, b: V3, c: V3, d: V3, p: Surf, uv?: [V2, V2, V2, V2]) {
    this.use(p); const n = norm(cross(sub(b, a), sub(d, a))), w = Math.hypot(...sub(b, a)), h = Math.hypot(...sub(d, a)), t = uv ?? [[0, 0], [w, 0], [w, h], [0, h]];
    const i = [a, b, c, d].map((q, k) => this.v(q[0], q[1], q[2], n[0], n[1], n[2], t[k][0], t[k][1])); this.tri(i[0], i[1], i[2]); this.tri(i[0], i[2], i[3]);
  }

  // --- surfaces --------------------------------------------------------------------------
  /**
   * Outline with holes in parameter space (a,b), mapped to 3D by `map`, normals by differentiation. Edges longer than da / db
   * are split, so the plate follows curvature. `face`: direction the plate looks at on average. `lift`: offset along the normal.
   */
  patch(outer: V2[], holes: V2[][], map: (a: number, b: number) => V3, face: V3, p: Surf, o: { da?: number; db?: number; lift?: number; uv?: (a: number, b: number) => V2; k?: (a: number, b: number) => number } = {}) {
    const vec = (r: V2[]) => r.map((q) => new THREE.Vector2(q[0], q[1])), A = vec(outer), H = holes.map(vec);
    if (THREE.ShapeUtils.isClockWise(A)) A.reverse(); for (const h of H) if (!THREE.ShapeUtils.isClockWise(h)) h.reverse();
    let tris = THREE.ShapeUtils.triangulateShape(A, H) as number[][]; const pts = [A, ...H].flat().map((q): V2 => [q.x, q.y]);
    const da = o.da ?? 1e9, db = o.db ?? 1e9;
    if (da < 1e9 || db < 1e9) for (let it = 0; it < 9; it++) {
      delaunay(tris, pts, da, db); let far2 = 1; for (const t of tris) for (let k = 0; k < 3; k++) { const p = pts[t[k]], q = pts[t[(k + 1) % 3]]; far2 = Math.max(far2, Math.abs(p[0] - q[0]) / da, Math.abs(p[1] - q[1]) / db); } const lim = Math.max(1.001, far2 * 0.5);
      const mid = new Map<number, number>(); let any = false;
      const split = (i: number, j: number) => {
        const L = Math.max(Math.abs(pts[i][0] - pts[j][0]) / da, Math.abs(pts[i][1] - pts[j][1]) / db); if (L <= lim) return -1;
        const key = Math.min(i, j) * 1e6 + Math.max(i, j); let m = mid.get(key); if (m === undefined) { m = pts.length; pts.push([(pts[i][0] + pts[j][0]) / 2, (pts[i][1] + pts[j][1]) / 2]); mid.set(key, m); } any = true; return m;
      };
      const next: number[][] = [];
      for (const [a, b, c] of tris) {
        const x = split(a, b), y = split(b, c), z = split(c, a), n = +(x >= 0) + +(y >= 0) + +(z >= 0);
        if (!n) next.push([a, b, c]);
        else if (n === 3) next.push([a, x, z], [x, b, y], [z, y, c], [x, y, z]);
        else if (n === 1) x >= 0 ? next.push([a, x, c], [x, b, c]) : y >= 0 ? next.push([b, y, a], [y, c, a]) : next.push([c, z, b], [z, a, b]);
        else if (x < 0) next.push([a, b, y], [a, y, z], [z, y, c]); else if (y < 0) next.push([b, c, z], [b, z, x], [x, z, a]); else next.push([c, a, x], [c, x, y], [y, x, b]);
      }
      tris = next; if (!any) break;
    }
    let cx = 0, cy = 0; for (const q of A) { cx += q.x; cy += q.y; } cx /= A.length; cy /= A.length;
    const e = 1e-3, N: V3[] = [], Q: V3[] = []; let s = 0;
    for (const [a, b] of pts) {
      const f = (x: number, y: number) => cross(sub(map(x + e, y), map(x - e, y)), sub(map(x, y + e), map(x, y - e)));
      let n = f(a, b); if (Math.hypot(...n) < 1e-10) n = f(a + (cx - a) * 0.04, b + (cy - b) * 0.04);
      n = norm(n); N.push(n); Q.push(map(a, b)); s += dot(n, face);
    }
    const sg = s < 0 ? -1 : 1, li = (o.lift ?? 0) * sg; this.use(p);
    const id = pts.map(([a, b], i) => { const n = N[i], q = Q[i], t = o.uv ? o.uv(a, b) : [a, b] as V2; return this.v(q[0] + n[0] * li, q[1] + n[1] * li, q[2] + n[2] * li, n[0] * sg, n[1] * sg, n[2] * sg, t[0], t[1], o.k ? o.k(a, b) : 1); });
    for (const [a, b, c] of tris) sg > 0 ? this.tri(id[a], id[b], id[c]) : this.tri(id[a], id[c], id[b]);
  }
  /** Ribbon between two equally long 3D polylines. `to`: the ribbon looks towards this point ('in') or away from it. */
  ribbon(A: V3[], B: V3[], p: Surf, o: { closed?: boolean; to?: V3; away?: boolean; smooth?: boolean } = {}) {
    const n = A.length, m = o.closed ? n : n - 1, fn: V3[] = [];
    for (let i = 0; i < m; i++) { const j = (i + 1) % n; let q = cross(sub(A[j], A[i]), sub(B[i], A[i])); if (Math.hypot(...q) < 1e-12) q = cross(sub(B[j], B[i]), sub(B[i], A[i])); fn.push(norm(q)); }
    let s = 0; if (o.to) for (let i = 0; i < m; i++) s += dot(fn[i], sub(o.to, A[i])); if (o.away) s = -s; const sg = s < 0 ? -1 : 1; this.use(p); let u = 0;
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % n, prev = o.closed ? fn[(i + m - 1) % m] : fn[Math.max(0, i - 1)], nxt = o.closed ? fn[(i + 1) % m] : fn[Math.min(m - 1, i + 1)], cr = o.smooth === false ? 2 : 0.55;
      const n0 = dot(fn[i], prev) > cr ? norm([fn[i][0] + prev[0], fn[i][1] + prev[1], fn[i][2] + prev[2]]) : fn[i], n1 = dot(fn[i], nxt) > cr ? norm([fn[i][0] + nxt[0], fn[i][1] + nxt[1], fn[i][2] + nxt[2]]) : fn[i];
      const L = Math.hypot(...sub(A[j], A[i])), W = Math.hypot(...sub(B[i], A[i]));
      const a = this.v(...A[i], n0[0] * sg, n0[1] * sg, n0[2] * sg, u, 0), b = this.v(...A[j], n1[0] * sg, n1[1] * sg, n1[2] * sg, u + L, 0), c = this.v(...B[j], n1[0] * sg, n1[1] * sg, n1[2] * sg, u + L, W), d = this.v(...B[i], n0[0] * sg, n0[1] * sg, n0[2] * sg, u, W);
      sg > 0 ? (this.tri(a, b, c), this.tri(a, c, d)) : (this.tri(a, c, b), this.tri(a, d, c)); u += L;
    }
  }
  /** Skin over rings of equal length (each ring closed), smooth both ways. `face` decides the outside; default: away from the ring centres. */
  loft(rings: V3[][], p: Surf, o: { caps?: boolean; open?: boolean; inside?: boolean } = {}) {
    const nr = rings.length, n = rings[0].length, C = rings.map((r) => { const c: V3 = [0, 0, 0]; for (const q of r) { c[0] += q[0] / n; c[1] += q[1] / n; c[2] += q[2] / n; } return c; });
    const at = (i: number, j: number) => rings[i][o.open ? Math.min(n - 1, Math.max(0, j)) : ((j % n) + n) % n], N: V3[][] = []; let s = 0;
    for (let i = 0; i < nr; i++) { N.push([]); for (let j = 0; j < n; j++) { const du = sub(at(i, j + 1), at(i, j - 1)), dv = sub(rings[Math.min(nr - 1, i + 1)][j], rings[Math.max(0, i - 1)][j]), q = norm(cross(du, dv)); N[i].push(q); s += dot(q, sub(rings[i][j], C[i])); } }
    const sg = (s < 0 ? -1 : 1) * (o.inside ? -1 : 1), m = o.open ? n - 1 : n; this.use(p); const id: number[][] = []; let v = 0;
    for (let i = 0; i < nr; i++) { if (i) v += Math.hypot(...sub(C[i], C[i - 1])); let u = 0; id.push([]); for (let j = 0; j <= m; j++) { if (j) u += Math.hypot(...sub(at(i, j), at(i, j - 1))); const q = at(i, j), k = N[i][o.open ? j : j % n]; id[i].push(this.v(q[0], q[1], q[2], k[0] * sg, k[1] * sg, k[2] * sg, u, v)); } }
    for (let i = 0; i < nr - 1; i++) for (let j = 0; j < m; j++) { const a = id[i][j], b = id[i][j + 1], c = id[i + 1][j + 1], d = id[i + 1][j]; sg > 0 ? (this.tri(a, b, c), this.tri(a, c, d)) : (this.tri(a, c, b), this.tri(a, d, c)); }
    if (o.caps) for (const e of [0, nr - 1]) { const q = norm(sub(C[e], C[e ? e - 1 : 1])), c = this.v(...C[e], ...q), r = rings[e].map((x) => this.v(...x, ...q)); for (let j = 0; j < n; j++) { const a = r[j], b = r[(j + 1) % n], g = cross(sub(rings[e][j], C[e]), sub(rings[e][(j + 1) % n], C[e])); dot(g, q) > 0 ? this.tri(c, a, b) : this.tri(c, b, a); } }
  }

  // --- solids ----------------------------------------------------------------------------
  /** Axis-aligned box by centre and size with an optional one-step bevel. `skip`: faces to leave out, e.g. '-y'. uv in metres. */
  box(cx: number, cy: number, cz: number, w: number, h: number, d: number, p: Surf, bevel = 0, skip = '') {
    const H = [w / 2, h / 2, d / 2], C = [cx, cy, cz], r = Math.min(bevel, H[0] * 0.98, H[1] * 0.98, H[2] * 0.98); this.use(p); const V: number[][] = [[], [], []], T = [[2, 1], [0, 2], [0, 1]];
    const pos: V3[][] = [[], [], []];
    for (let ax = 0; ax < 3; ax++) for (let k = 0; k < 8; k++) {
      const sg = [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1], q = sg.map((v, i) => C[i] + v * (H[i] - (i === ax ? 0 : r))) as V3, n: V3 = [0, 0, 0]; n[ax] = sg[ax];
      pos[ax].push(q); V[ax].push(this.v(...q, ...n, q[T[ax][0]], q[T[ax][1]]));
    }
    const face = (ids: [number, number][], n: V3) => { const q = ids.map(([a, k]) => pos[a][k]), g = cross(sub(q[1], q[0]), sub(q[2], q[0])), i = ids.map(([a, k]) => V[a][k]); for (let k = 1; k < i.length - 1; k++) dot(g, n) > 0 ? this.tri(i[0], i[k], i[k + 1]) : this.tri(i[0], i[k + 1], i[k]); };
    for (let ax = 0; ax < 3; ax++) for (const sg of [0, 1]) { if (skip.includes((sg ? '+' : '-') + 'xyz'[ax])) continue; const u = 1 << ((ax + 1) % 3), v = 1 << ((ax + 2) % 3), k = sg << ax, n: V3 = [0, 0, 0]; n[ax] = sg ? 1 : -1; face([[ax, k], [ax, k | u], [ax, k | u | v], [ax, k | v]], n); }
    if (r <= 0) return;
    for (let e = 0; e < 3; e++) { const a = (e + 1) % 3, b = (e + 2) % 3, E = 1 << e; for (let k = 0; k < 4; k++) { const f = ((k & 1) << a) | ((k >> 1) << b), n: V3 = [0, 0, 0]; n[a] = k & 1 ? 1 : -1; n[b] = k >> 1 ? 1 : -1; face([[a, f], [a, f | E], [b, f | E], [b, f]], n); } }
    for (let k = 0; k < 8; k++) face([[0, k], [1, k], [2, k]], [k & 1 ? 1 : -1, k & 2 ? 1 : -1, k & 4 ? 1 : -1]);
  }
  /** Box given by its corners. */
  boxc(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, p: Surf, bevel = 0, skip = '') { this.box((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0), Math.abs(y1 - y0), Math.abs(z1 - z0), p, bevel, skip); }
  /** Prism: outline in (x,y), extruded from z0 to z1 with soft edges; edges of the outline sharper than `crease` degrees stay crisp. */
  prism(outline: V2[], z0: number, z1: number, p: Surf, o: { bevel?: number; crease?: number; caps?: boolean; capPaint?: Surf } = {}) {
    let r = outline.map((q): V2 => [q[0], q[1]]); if (THREE.ShapeUtils.isClockWise(r.map((q) => new THREE.Vector2(...q)))) r = r.reverse();
    const n = r.length, bv = o.bevel ?? 0, cr = Math.cos((o.crease ?? 35) * Math.PI / 180), en = r.map((q, i): V2 => { const s = r[(i + 1) % n], dx = s[0] - q[0], dy = s[1] - q[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; });
    const shr = (k: number) => r.map((q, i): V2 => { const a = en[(i + n - 1) % n], b = en[i], x = a[0] + b[0], y = a[1] + b[1], d = x * a[0] + y * a[1]; const f = d > 0.2 ? k / d : k / 0.2; return [q[0] - x * f, q[1] - y * f]; });
    const lv: [V2[], number, number][] = bv > 0 ? [[shr(bv), z0, -0.7], [r, z0 + bv, 0], [r, z1 - bv, 0], [shr(bv), z1, 0.7]] : [[r, z0, 0], [r, z1, 0]]; this.use(p);
    for (let L = 0; L < lv.length - 1; L++) { let u = 0; for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = en[i], pv = en[(i + n - 1) % n], nx = en[j], mixn = (b: V2): V2 => { if (a[0] * b[0] + a[1] * b[1] < cr) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l]; }, n0 = mixn(pv), n1 = mixn(nx);
      const nz = (lv[L][2] + lv[L + 1][2]), l = Math.hypot(r[j][0] - r[i][0], r[j][1] - r[i][1]), A = lv[L], B = lv[L + 1], q = (S: [V2[], number, number], k: number, m: V2, uu: number) => this.v(S[0][k][0], S[0][k][1], S[1], m[0], m[1], nz, S[1], uu);
      const v0 = q(A, i, n0, u), v1 = q(A, j, n1, u + l), v2 = q(B, j, n1, u + l), v3 = q(B, i, n0, u); this.tri(v0, v1, v2); this.tri(v0, v2, v3); u += l;
    } }
    if (o.caps === false) return; this.use(o.capPaint ?? p);
    const cap = lv[0][0], T = THREE.ShapeUtils.triangulateShape(cap.map((q) => new THREE.Vector2(...q)), []) as number[][], c0 = cap.map((q) => this.v(q[0], q[1], z0, 0, 0, -1, q[0], q[1])), c1 = cap.map((q) => this.v(q[0], q[1], z1, 0, 0, 1, q[0], q[1]));
    for (const [a, b, c] of T) { this.tri(c0[a], c0[c], c0[b]); this.tri(c1[a], c1[b], c1[c]); }
  }
  /** Surface of revolution around +Y; profile = [radius, y], outside on the right when walking up. */
  lathe(profile: V2[], seg: number, p: Surf | ((i: number) => Surf), crease = 40) {
    const cr = Math.cos(crease * Math.PI / 180), nn = profile.slice(1).map((q, i): V2 => { const dr = q[0] - profile[i][0], dy = q[1] - profile[i][1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; });
    for (let i = 0; i < nn.length; i++) {
      this.use(typeof p === 'function' ? p(i) : p);
      const end = (k: number): V2 => { const a = nn[i], b = nn[k]; if (!b || a[0] * b[0] + a[1] * b[1] < cr) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; return [x / l, y / l]; }, n0 = end(i - 1), n1 = end(i + 1), A = profile[i], B = profile[i + 1], r0: number[] = [], r1: number[] = [];
      for (let k = 0; k <= seg; k++) { const a = TAU * k / seg, c = Math.cos(a), s = Math.sin(a), u = a * Math.max(A[0], B[0]); r0.push(this.v(A[0] * c, A[1], A[0] * s, n0[0] * c, n0[1], n0[0] * s, u, A[1])); r1.push(this.v(B[0] * c, B[1], B[0] * s, n1[0] * c, n1[1], n1[0] * s, u, B[1])); }
      for (let k = 0; k < seg; k++) { if (A[0] > 1e-5) this.tri(r0[k], r1[k], r0[k + 1]); if (B[0] > 1e-5) this.tri(r1[k], r1[k + 1], r0[k + 1]); }
    }
  }
  /** Cylinder with bevelled caps from a to b. */
  cyl(a: V3, b: V3, r: number, seg: number, p: Surf, r1 = r, bevel = Math.min(r, r1) * 0.15) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L = d.length(), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    this.push(new THREE.Matrix4().compose(new THREE.Vector3(...a), q, new THREE.Vector3(1, 1, 1)), () => this.lathe([[0, 0], [r - bevel, 0], [r, bevel], [r1, L - bevel], [r1 - bevel, L], [0, L]], seg, p));
  }
  /** Round bar along a path, bends filleted by `bend`. */
  tube(pts: V3[], r: number, seg: number, p: Surf, o: { bend?: number; caps?: boolean; flat?: number; steps?: number } = {}) {
    let Q = pts.map((q) => new THREE.Vector3(...q));
    if (o.bend) { const R = [Q[0]], st = o.steps ?? 4; for (let i = 1; i < Q.length - 1; i++) { const a = Q[i - 1], b = Q[i], c = Q[i + 1], k = Math.min(o.bend, a.distanceTo(b) * 0.48, b.distanceTo(c) * 0.48), p0 = b.clone().add(a.clone().sub(b).setLength(k)), p1 = b.clone().add(c.clone().sub(b).setLength(k)); for (let t = 0; t <= st; t++) { const u = t / st; R.push(p0.clone().multiplyScalar((1 - u) ** 2).addScaledVector(b, 2 * u * (1 - u)).addScaledVector(p1, u * u)); } } R.push(Q[Q.length - 1]); Q = R; }
    const T = Q.map((_, i) => Q[Math.min(i + 1, Q.length - 1)].clone().sub(Q[Math.max(i - 1, 0)]).normalize()); let U = Math.abs(T[0].y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); this.use(p); const rows: number[][] = [], f = o.flat ?? 1; let len = 0;
    for (let i = 0; i < Q.length; i++) { if (i) len += Q[i].distanceTo(Q[i - 1]); U = U.clone().addScaledVector(T[i], -U.dot(T[i])).normalize(); const W = T[i].clone().cross(U), row: number[] = []; for (let k = 0; k <= seg; k++) { const a = TAU * k / seg, c = Math.cos(a), s = Math.sin(a), q = Q[i].clone().addScaledVector(U, c * r).addScaledVector(W, s * r * f), n = U.clone().multiplyScalar(c).addScaledVector(W, s / f); row.push(this.v(q.x, q.y, q.z, n.x, n.y, n.z, a * r, len)); } rows.push(row); }
    for (let i = 0; i < Q.length - 1; i++) for (let k = 0; k < seg; k++) { const a = rows[i][k], b = rows[i][k + 1], c = rows[i + 1][k + 1], d = rows[i + 1][k]; this.tri(a, b, c); this.tri(a, c, d); }
    if (o.caps !== false) for (const e of [0, Q.length - 1]) { const n = T[e].clone().multiplyScalar(e ? 1 : -1), c = this.v(Q[e].x, Q[e].y, Q[e].z, n.x, n.y, n.z), W = T[e].clone().cross(U0(e, T)), Uu = U0(e, T), rr: number[] = []; for (let k = 0; k <= seg; k++) { const a = TAU * k / seg, q = Q[e].clone().addScaledVector(Uu, Math.cos(a) * r).addScaledVector(W, Math.sin(a) * r * f); rr.push(this.v(q.x, q.y, q.z, n.x, n.y, n.z)); } for (let k = 0; k < seg; k++) e ? this.tri(c, rr[k], rr[k + 1]) : this.tri(c, rr[k + 1], rr[k]); }
  }
  /** Ellipsoid; v0..v1 cuts it from bottom (0) to top (1). */
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, seg: number, p: Surf, v0 = 0, v1 = 1, rows = Math.max(3, seg >> 1)) {
    this.use(p); const id: number[][] = [];
    for (let j = 0; j <= rows; j++) { const f = Math.PI * (v0 + (v1 - v0) * j / rows), cy = -Math.cos(f), q = Math.sin(f), row: number[] = []; for (let k = 0; k <= seg; k++) { const a = TAU * k / seg, c = q * Math.cos(a), s = q * Math.sin(a); row.push(this.v(x + c * rx, y + cy * ry, z + s * rz, c / rx, cy / ry, s / rz)); } id.push(row); }
    for (let j = 0; j < rows; j++) for (let k = 0; k < seg; k++) { const a = id[j][k], b = id[j][k + 1], c = id[j + 1][k + 1], d = id[j + 1][k]; if (j > 0 || v0 > 0) this.tri(a, c, b); if (j < rows - 1 || v1 < 1) this.tri(a, d, c); }
  }

  /** Copies a finished geometry (made with the shared Geo kit) under the current transform and bone. */
  merge(g: THREE.BufferGeometry) {
    const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, s = g.attributes.aSurf, base = this.p.length / 3; this.last = null;
    for (let i = 0; i < p.count; i++) { this.col.setRGB(c.getX(i), c.getY(i), c.getZ(i)); this.sf = [s.getX(i), s.getY(i), s.getZ(i), Math.round(s.getW(i) * 255)]; this.v(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i)); }
    const ix = g.index!; for (let i = 0; i < ix.count; i += 3) this.tri(base + ix.getX(i), base + ix.getX(i + 1), base + ix.getX(i + 2));
  }
  /** position, normal, color, aSurf as in base.ts; `skin` adds the bones, `uv` texture coordinates in metres. */
  build(o: { skin?: boolean; uv?: boolean } = {}): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), nv = this.p.length / 3, n = new Int16Array(nv * 4), c = new Uint16Array(nv * 4), s = new Uint8Array(nv * 4), b1 = (v: number) => Math.min(1, Math.max(0, v));
    for (let i = 0; i < nv; i++) { for (let k = 0; k < 3; k++) { n[i * 4 + k] = Math.round(this.n[i * 3 + k] * 32767); c[i * 4 + k] = Math.round(b1(this.c[i * 3 + k]) * 65535); s[i * 4 + k] = Math.round(b1(this.f[i * 4 + k]) * 255); } c[i * 4 + 3] = 65535; s[i * 4 + 3] = this.f[i * 4 + 3]; }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(n, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(c, 4, true)); g.setAttribute('aSurf', new THREE.BufferAttribute(s, 4, true));
    if (o.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.t), 2));
    if (o.skin) { const si = new Uint8Array(nv * 4), sw = new Float32Array(nv * 4); for (let i = 0; i < nv; i++) { si[i * 4] = this.b[i * 2]; si[i * 4 + 1] = this.b[i * 2 + 1]; sw[i * 4] = this.w[i]; sw[i * 4 + 1] = 1 - this.w[i]; } g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); }
    g.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
/** normal frame of a tube at point e */
function U0(e: number, T: THREE.Vector3[]) { let U = Math.abs(T[0].y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0); for (let i = 0; i <= e; i++) U = U.clone().addScaledVector(T[i], -U.dot(T[i])).normalize(); return U; }

/** Flips interior edges until every triangle is locally Delaunay in the scaled parameter plane, so later splits stay few and well shaped. */
function delaunay(tris: number[][], pts: V2[], da: number, db: number) {
  const X = (i: number) => pts[i][0] / Math.min(da, 1e3), Y = (i: number) => pts[i][1] / Math.min(db, 1e3), orient = (a: number, b: number, c: number) => (X(b) - X(a)) * (Y(c) - Y(a)) - (Y(b) - Y(a)) * (X(c) - X(a));
  for (let pass = 0; pass < 8; pass++) {
    const edge = new Map<number, number>(); let n = 0; const dirty = new Set<number>();
    for (let i = 0; i < tris.length; i++) for (let k = 0; k < 3; k++) {
      const a = tris[i][k], b = tris[i][(k + 1) % 3], key = Math.min(a, b) * 1e6 + Math.max(a, b), j = edge.get(key); if (j === undefined) { edge.set(key, i); continue; } if (dirty.has(i) || dirty.has(j)) continue;
      const c = tris[i][(k + 2) % 3], d = tris[j].find((v) => v !== a && v !== b)!; if (orient(c, d, b) <= 1e-9 || orient(d, c, a) <= 1e-9) continue; // not convex
      const ax = X(a) - X(d), ay = Y(a) - Y(d), bx = X(b) - X(d), by = Y(b) - Y(d), cx = X(c) - X(d), cy = Y(c) - Y(d), det = (ax * ax + ay * ay) * (bx * cy - cx * by) - (bx * bx + by * by) * (ax * cy - cx * ay) + (cx * cx + cy * cy) * (ax * by - bx * ay);
      if (det > 1e-9) { tris[i] = [c, d, b]; tris[j] = [d, c, a]; dirty.add(i); dirty.add(j); n++; break; }
    }
    if (!n) break;
  }
}

// --- 2D outlines ------------------------------------------------------------------------------
/** Polygon with filleted corners. r: one radius or one per corner. */
export function roundPoly(q: V2[], r: number | number[], seg = 4): V2[] {
  const n = q.length, out: V2[] = [];
  for (let i = 0; i < n; i++) {
    const a = q[(i + n - 1) % n], b = q[i], c = q[(i + 1) % n], R = Math.min(typeof r === 'number' ? r : r[i], Math.hypot(a[0] - b[0], a[1] - b[1]) * 0.49, Math.hypot(c[0] - b[0], c[1] - b[1]) * 0.49);
    if (R < 1e-4) { out.push([b[0], b[1]]); continue; }
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), p0: V2 = [b[0] + (a[0] - b[0]) / la * R, b[1] + (a[1] - b[1]) / la * R], p1: V2 = [b[0] + (c[0] - b[0]) / lc * R, b[1] + (c[1] - b[1]) / lc * R];
    for (let k = 0; k <= seg; k++) { const u = k / seg, w = 0.83; const A = (1 - u) ** 2, B = 2 * u * (1 - u) * w, C = u * u, s = A + B + C; out.push([(p0[0] * A + b[0] * B + p1[0] * C) / s, (p0[1] * A + b[1] * B + p1[1] * C) / s]); }
  }
  return out;
}
export const rect = (x0: number, y0: number, x1: number, y1: number, r: number | number[] = 0, seg = 4): V2[] => roundPoly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], r, seg);
/** Outline with long edges cut into pieces, so neighbouring curved patches share their edge vertices. */
export function dense(q: V2[], da: number, db: number): V2[] { const out: V2[] = []; q.forEach((a, i) => { const b = q[(i + 1) % q.length], k = Math.max(1, Math.ceil(Math.max(Math.abs(a[0] - b[0]) / da, Math.abs(a[1] - b[1]) / db) - 1e-6)); for (let j = 0; j < k; j++) out.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]); }); return out; }

/** Smooth 2D curve through points with arc length, tangent-based normals and lookup by y. Used for car body cross-sections (x half width, y height). */
export class Section2 {
  readonly L: number; private cum: number[] = [0];
  constructor(readonly pts: V2[]) { for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); this.L = this.cum[pts.length - 1]; }
  at(t: number): V2 { const c = this.cum, n = c.length; let i = 0; if (t >= this.L) i = n - 2; else while (i < n - 2 && c[i + 1] < t) i++; const u = (t - c[i]) / (c[i + 1] - c[i] || 1), a = this.pts[i], b = this.pts[i + 1]; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; }
  /** arc length at height y (the curve must rise monotonically up to there) */
  y(y: number): number { const q = this.pts; for (let i = 0; i < q.length - 1; i++) if (y >= q[i][1] && y <= q[i + 1][1]) return this.cum[i] + (this.cum[i + 1] - this.cum[i]) * (y - q[i][1]) / (q[i + 1][1] - q[i][1] || 1); return y < q[0][1] ? 0 : this.L; }
  x(y: number): number { return this.at(this.y(y))[0]; }
  /** Same curve moved inwards by d. */
  inset(d: number): Section2 { const q = this.pts, n = q.length; return new Section2(q.map((p, i): V2 => { const a = q[Math.max(0, i - 1)], b = q[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [Math.max(0, p[0] - dy / l * d), p[1] + dx / l * d]; })); }
}
/** Body side through (x,y) points (Catmull-Rom smoothed) followed by a superelliptic roof up to (0, top). */
export function bodySection(side: V2[], top: number, n = 2.5, steps = 18): Section2 {
  const out: V2[] = []; for (let i = 0; i < side.length - 1; i++) { const a = side[Math.max(0, i - 1)], b = side[i], c = side[i + 1], d = side[Math.min(side.length - 1, i + 2)]; for (let k = 0; k < 5; k++) { const t = k / 5, h = (p0: number, p1: number, p2: number, p3: number) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3); out.push([h(a[0], b[0], c[0], d[0]), h(a[1], b[1], c[1], d[1])]); } }
  const [xc, yc] = side[side.length - 1]; for (let k = 0; k <= steps; k++) { const u = k / steps, a = (u * u * (3 - 2 * u) * 0.35 + u * 0.65) * Math.PI / 2; out.push([xc * Math.max(0, Math.cos(a)) ** (2 / n), yc + (top - yc) * Math.sin(a) ** (2 / n)]); }
  return new Section2(out);
}
