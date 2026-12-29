/**
 * Tiny procedural modelling kit used by trees, furniture and stops. No three.js here, so it also runs in workers and tests.
 * Y up, metres, counter-clockwise front faces. Colours are given as sRGB hex and stored linear.
 */
export interface Geo { position: Float32Array; normal: Float32Array; color: Float32Array; uv: Float32Array; fx: Float32Array /* 4 per vertex, meaning belongs to the material */; index: Uint32Array }
export type V3 = readonly [number, number, number];
export type V4 = readonly [number, number, number, number];

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const linear = (hex: number): [number, number, number] => [lin(((hex >> 16) & 255) / 255), lin(((hex >> 8) & 255) / 255), lin((hex & 255) / 255)];
/** multiplies an sRGB hex colour (perceptual), handy for shades of one paint */
export const shade = (hex: number, k: number) => { const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k))); return (f((hex >> 16) & 255) << 16) | (f((hex >> 8) & 255) << 8) | f(hex & 255); };

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Quadratic bezier sampled at n+1 points */
export const bezier = (a: V3, c: V3, b: V3, n: number): V3[] => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, u = 1 - t; return [0, 1, 2].map((k) => a[k] * u * u + 2 * c[k] * u * t + b[k] * t * t) as unknown as V3; });
/** points of a circle arc in the plane spanned by u and v around c */
export const arc = (c: V3, u: V3, v: V3, r: number, a0: number, a1: number, n: number): V3[] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return add(add(c, u, r * Math.cos(a)), v, r * Math.sin(a)); });
/** 2D outlines, counter-clockwise */
export const ngon = (n: number, r: number, rot = 0): [number, number][] => Array.from({ length: n }, (_, i) => { const a = rot + (i / n) * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
export const roundRect = (w: number, h: number, r: number, n = 3): [number, number][] => {
  const o: [number, number][] = [], c: [number, number, number][] = [[w / 2 - r, h / 2 - r, 0], [-w / 2 + r, h / 2 - r, 1], [-w / 2 + r, -h / 2 + r, 2], [w / 2 - r, -h / 2 + r, 3]];
  for (const [x, y, q] of c) for (let i = 0; i <= n; i++) { const a = ((q + i / n) * Math.PI) / 2; o.push([x + r * Math.cos(a), y + r * Math.sin(a)]); }
  return o;
};

export class Mesh {
  readonly p: number[] = []; readonly n: number[] = []; readonly c: number[] = []; readonly t: number[] = []; readonly f: number[] = []; readonly i: number[] = [];
  private mtx = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; private stack: number[][] = [];
  private col: [number, number, number] = [1, 1, 1]; private fxv: [number, number, number, number] = [0, 0, 0, 0]; private uv0: [number, number] = [0, 0];
  /** @param plainUv given: every vertex without a picture uses it (atlas models). Omitted: tubes carry metric uv (bark) */
  constructor(private plainUv?: [number, number]) { if (plainUv) this.uv0 = [...plainUv]; }
  get verts() { return this.p.length / 3; }
  get tris() { return this.i.length / 3; }

  // --- state
  paint(hex: number, k = 1) { const c = linear(hex); this.col = [c[0] * k, c[1] * k, c[2] * k]; return this; }
  paintLinear(c: V3) { this.col = [c[0], c[1], c[2]]; return this; }
  fx(a: number, b = 0, c = 0, d = 0) { this.fxv = [a, b, c, d]; return this; }
  push() { this.stack.push(this.mtx.slice()); return this; }
  pop() { this.mtx = this.stack.pop() ?? this.mtx; return this; }
  private mul(b: number[]) { const a = this.mtx, o: number[] = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) o.push(a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0)); this.mtx = o; return this; }
  move(x: number, y: number, z: number) { return this.mul([1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]); }
  rotY(a: number) { const c = Math.cos(a), s = Math.sin(a); return this.mul([c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]); }
  rotX(a: number) { const c = Math.cos(a), s = Math.sin(a); return this.mul([1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]); }
  rotZ(a: number) { const c = Math.cos(a), s = Math.sin(a); return this.mul([c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]); }
  scale(x: number, y = x, z = x) { return this.mul([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0]); }
  /** run f with a local transform */
  at(x: number, y: number, z: number, ry: number, f: (m: this) => void) { this.push().move(x, y, z).rotY(ry); f(this); return this.pop(); }

  vert(p: V3, n: V3, uv?: readonly [number, number], c?: V3, fx?: V4): number {
    const m = this.mtx, id = this.p.length / 3;
    this.p.push(m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]);
    // normals are only rotated / uniformly scaled in practice; anisotropic scales use the cofactor for correctness
    const cx = [m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8]], cy = [m[2] * m[9] - m[1] * m[10], m[0] * m[10] - m[2] * m[8], m[1] * m[8] - m[0] * m[9]], cz = [m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4]];
    const q = norm([cx[0] * n[0] + cx[1] * n[1] + cx[2] * n[2], cy[0] * n[0] + cy[1] * n[1] + cy[2] * n[2], cz[0] * n[0] + cz[1] * n[1] + cz[2] * n[2]]);
    this.n.push(q[0], q[1], q[2]); const k = c ?? this.col; this.c.push(k[0], k[1], k[2]); const u = uv ?? this.uv0; this.t.push(u[0], u[1]); const x = fx ?? this.fxv; this.f.push(x[0], x[1], x[2], x[3]);
    return id;
  }
  tri(a: number, b: number, c: number) { this.i.push(a, b, c); return this; }
  /** flat triangle / quad from points, counter-clockwise; uv order a,b,c,d */
  face(pts: V3[], uv?: readonly (readonly [number, number])[], c?: V3) {
    const n = norm(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]))), id = pts.map((p, i) => this.vert(p, n, uv?.[i], c));
    for (let i = 2; i < id.length; i++) this.tri(id[0], id[i - 1], id[i]);
    return this;
  }
  /** upright rectangle centred at the origin looking to +Z (counter-clockwise from +Z), region = [u0,v0,u1,v1] with v up */
  panel(w: number, h: number, region?: readonly [number, number, number, number]) {
    const r = region; return this.face([[-w / 2, -h / 2, 0], [w / 2, -h / 2, 0], [w / 2, h / 2, 0], [-w / 2, h / 2, 0]], r && [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]);
  }

  // --- solids
  /** box centred in x,z, standing on y = 0. b = chamfer */
  box(w: number, h: number, d: number, b = 0, skipBottom = false) { this.push().move(0, h / 2, 0); this.cube(w, h, d, b, skipBottom); return this.pop(); }
  /** box centred on the origin */
  cube(w: number, h: number, d: number, b = 0, skipBottom = false) {
    const H = [w / 2, h / 2, d / 2], ax: [number, number, number][] = [[0, 1, 2], [1, 2, 0], [2, 0, 1]]; b = Math.min(b, H[0] * 0.98, H[1] * 0.98, H[2] * 0.98);
    const pt = (ks: [number, number][]): V3 => { const o = [0, 0, 0]; for (const [k, v] of ks) o[k] = v; return o as unknown as V3; };
    for (const [k, u, v] of ax) for (const s of [1, -1]) {
      if (skipBottom && k === 1 && s < 0) continue;
      const a = H[u] - b, c = H[v] - b, q: [number, number][] = [[-a, -c], [a, -c], [a, c], [-a, c]]; if (s < 0) q.reverse();
      this.face(q.map(([x, y]) => pt([[k, s * H[k]], [u, x], [v, y]])));
    }
    if (b <= 0) return this;
    for (const [k, u, v] of ax) for (const su of [1, -1]) for (const sv of [1, -1]) { // edges along k
      const e = H[k] - b, A = (z: number): V3 => pt([[k, z], [u, su * H[u]], [v, sv * (H[v] - b)]]), B = (z: number): V3 => pt([[k, z], [u, su * (H[u] - b)], [v, sv * H[v]]]);
      this.face(su * sv > 0 ? [A(-e), A(e), B(e), B(-e)].reverse() : [A(-e), A(e), B(e), B(-e)]);
    }
    for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) {
      const q: V3[] = [[sx * H[0], sy * (H[1] - b), sz * (H[2] - b)], [sx * (H[0] - b), sy * H[1], sz * (H[2] - b)], [sx * (H[0] - b), sy * (H[1] - b), sz * H[2]]];
      this.face(sx * sy * sz > 0 ? q : q.reverse());
    }
    return this;
  }
  /** surface of revolution around Y. profile = [radius, y] from bottom to top; corners sharper than ~35 degrees get split normals */
  lathe(profile: readonly (readonly [number, number])[], seg: number, a0 = 0, a1 = Math.PI * 2, uvScale = 0) {
    const P = profile, n = P.length, dir = P.slice(1).map((q, i) => { const dr = q[0] - P[i][0], dy = q[1] - P[i][1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; });
    let len = 0;
    for (let j = 0; j + 1 < n; j++) {
      const l = Math.hypot(P[j + 1][0] - P[j][0], P[j + 1][1] - P[j][1]); if (l < 1e-6) continue;
      const cur = dir[j], soft = (o: number[] | undefined) => (o && o[0] * cur[0] + o[1] * cur[1] > 0.8 ? [o[0] + cur[0], o[1] + cur[1]] : cur), na = soft(dir[j - 1]), nb = soft(dir[j + 1]);
      const row = (k: number, nn: number[]) => Array.from({ length: seg + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / seg, c = Math.cos(a), s = Math.sin(a), r = P[k][0]; return this.vert([r * c, P[k][1], -r * s], [nn[0] * c, nn[1], -nn[0] * s], uvScale ? [(i / seg) * 2 * Math.PI * Math.max(P[j][0], P[j + 1][0]) * uvScale, (len + (k === j ? 0 : l)) * uvScale] : undefined); });
      const A = row(j, na), B = row(j + 1, nb);
      for (let i = 0; i < seg; i++) { if (P[j][0] > 1e-5) this.tri(A[i], A[i + 1], B[i + 1]); if (P[j + 1][0] > 1e-5) this.tri(A[i], B[i + 1], B[i]); }
      len += l;
    }
    return this;
  }
  /** capped cylinder or cone frustum standing on y = 0, with optional chamfer on the top edge */
  cyl(r0: number, r1: number, h: number, seg = 12, b = 0) { return this.lathe(b > 0 ? [[0, 0], [r0, 0], [r1, h - b], [r1 - b, h], [0, h]] : [[0, 0], [r0, 0], [r1, h], [0, h]], seg); }
  sphere(rx: number, ry = rx, rz = rx, seg = 14, rings = 8, y0 = -1, y1 = 1) {
    const a0 = Math.asin(y0), a1 = Math.asin(y1); this.push().scale(rx, ry, rz);
    this.lathe(Array.from({ length: rings + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / rings; return [Math.max(0, Math.cos(a)), Math.sin(a)] as [number, number]; }), seg); return this.pop();
  }
  /** round tube through points; radius constant or per point. uv = metres around, metres along */
  tube(pts: readonly V3[], radius: number | readonly number[], seg = 8, caps = true, closed = false) {
    const n = pts.length, R = (i: number) => (typeof radius === 'number' ? radius : radius[i]), rings: number[][] = []; let u: V3 = [1, 0, 0], len = 0, first: V3 = [0, 1, 0], last: V3 = [0, 1, 0];
    for (let i = 0; i < n; i++) {
      const a = pts[closed ? (i - 1 + n) % n : Math.max(0, i - 1)], b = pts[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], d = norm(sub(b, a)); if (i) len += Math.hypot(...sub(pts[i], pts[i - 1]));
      if (!i) { u = norm(cross(Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], d)); first = d; } else u = norm(sub(u, [d[0] * dot(u, d), d[1] * dot(u, d), d[2] * dot(u, d)]));
      last = d; const v = cross(d, u), r = R(i), slope = i + 1 < n ? (R(i) - R(i + 1)) / (Math.hypot(...sub(pts[i + 1], pts[i])) || 1) : 0;
      rings.push(Array.from({ length: seg + 1 }, (_, k) => { const t = (k / seg) * Math.PI * 2, q: V3 = add([u[0] * Math.cos(t), u[1] * Math.cos(t), u[2] * Math.cos(t)], v, Math.sin(t)); return this.vert(add(pts[i], q, r), add(q, d, Math.min(1, Math.max(-1, slope))), this.plainUv ?? [(k / seg) * Math.PI * 2 * Math.max(r, 0.02), len]); }));
    }
    const link = (A: number[], B: number[]) => { for (let k = 0; k < seg; k++) this.tri(A[k], A[k + 1], B[k + 1]).tri(A[k], B[k + 1], B[k]); };
    for (let i = 0; i + 1 < n; i++) link(rings[i], rings[i + 1]);
    if (closed) link(rings[n - 1], rings[0]);
    else if (caps) for (const [i, d, s] of [[0, first, -1], [n - 1, last, 1]] as const) { if (R(i) < 0.004) continue; const nn: V3 = [d[0] * s, d[1] * s, d[2] * s], c = this.vert(pts[i], nn), ring = rings[i].map((id) => this.dup(id, nn)); for (let k = 0; k < seg; k++) s > 0 ? this.tri(c, ring[k], ring[k + 1]) : this.tri(c, ring[k + 1], ring[k]); }
    return this;
  }
  private dup(id: number, n: V3) { const o = this.p.length / 3; for (let k = 0; k < 3; k++) { this.p.push(this.p[id * 3 + k]); this.c.push(this.c[id * 3 + k]); } const m = this.mtx, q = norm([m[0] * n[0] + m[1] * n[1] + m[2] * n[2], m[4] * n[0] + m[5] * n[1] + m[6] * n[2], m[8] * n[0] + m[9] * n[1] + m[10] * n[2]]); this.n.push(...q); this.t.push(...this.uv0); for (let k = 0; k < 4; k++) this.f.push(this.f[id * 4 + k]); return o; }
  /** prism of a counter-clockwise convex-ish outline in XY, extruded along +Z from 0 to depth, chamfer b on the front rim; region maps the front face */
  prism(outline: readonly (readonly [number, number])[], depth: number, b = 0, region?: readonly [number, number, number, number], smoothSide = false) {
    const n = outline.length, N = outline.map((p, i) => { const q = outline[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l] as const; });
    const vn = outline.map((_, i) => { const a = N[(i - 1 + n) % n], c = N[i], l = Math.hypot(a[0] + c[0], a[1] + c[1]) || 1; return [(a[0] + c[0]) / l, (a[1] + c[1]) / l] as const; });
    const inner = outline.map((p, i) => { const k = b / Math.max(0.5, vn[i][0] * N[i][0] + vn[i][1] * N[i][1]); return [p[0] - vn[i][0] * k, p[1] - vn[i][1] * k] as const; });
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [x, y] of outline) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const uv = (p: readonly [number, number]) => region && ([region[0] + ((p[0] - x0) / (x1 - x0)) * (region[2] - region[0]), region[1] + ((p[1] - y0) / (y1 - y0)) * (region[3] - region[1])] as [number, number]);
    const front = inner.map((p) => this.vert([p[0], p[1], depth], [0, 0, 1], uv(p))), back = outline.map((p) => this.vert([p[0], p[1], 0], [0, 0, -1]));
    for (let i = 2; i < n; i++) this.tri(front[0], front[i - 1], front[i]).tri(back[0], back[i], back[i - 1]);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = outline[i], c = outline[j], na = smoothSide ? vn[i] : N[i], nb = smoothSide ? vn[j] : N[i];
      const q = [this.vert([a[0], a[1], 0], [na[0], na[1], 0]), this.vert([c[0], c[1], 0], [nb[0], nb[1], 0]), this.vert([c[0], c[1], depth - b], [nb[0], nb[1], 0]), this.vert([a[0], a[1], depth - b], [na[0], na[1], 0])]; this.tri(q[0], q[1], q[2]).tri(q[0], q[2], q[3]);
      if (b > 0) this.face([[a[0], a[1], depth - b], [c[0], c[1], depth - b], [inner[j][0], inner[j][1], depth], [inner[i][0], inner[i][1], depth]]);
    }
    return this;
  }
  /** straight bar with a rectangular section between two points */
  bar(a: V3, b: V3, w: number, h = w, bevel = 0) {
    const d = sub(b, a), l = Math.hypot(...d), yaw = Math.atan2(d[0], d[2]), pitch = Math.asin(d[1] / (l || 1));
    this.push().move(...mix(a, b, 0.5)).rotY(yaw).rotX(-pitch); this.cube(w, h, l, bevel); return this.pop();
  }
  append(g: Mesh) { const o = this.verts; for (let i = 0; i < g.verts; i++) this.vert([g.p[i * 3], g.p[i * 3 + 1], g.p[i * 3 + 2]], [g.n[i * 3], g.n[i * 3 + 1], g.n[i * 3 + 2]], [g.t[i * 2], g.t[i * 2 + 1]], [g.c[i * 3], g.c[i * 3 + 1], g.c[i * 3 + 2]], [g.f[i * 4], g.f[i * 4 + 1], g.f[i * 4 + 2], g.f[i * 4 + 3]]); for (const i of g.i) this.i.push(i + o); return this; }
  geo(): Geo { return { position: new Float32Array(this.p), normal: new Float32Array(this.n), color: new Float32Array(this.c), uv: new Float32Array(this.t), fx: new Float32Array(this.f), index: new Uint32Array(this.i) }; }
}
