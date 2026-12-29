/**
 * Small modelling kit for everything that floats or flies: a mesh accumulator with chamfered boxes, tubes, lathes, lofts and
 * walls with real window openings, and one shared "marine" material whose surface patterns (planking, plating, canvas...) are
 * procedural, so a whole ship is a single draw call.
 *
 * Vertex layout: position, normal, color (linear) and
 *   aM = roughness, metalness, lit, pattern (Uint8 normalised, pattern = Pat / 255)
 *   aT = 0 own colour, 1 multiplied by tint A (line colour), 2 by tint B
 * lit: 0 outdoors, 0 < lit < 0.9 indoors (dimmed by day, glows warmly by night), >= 0.9 is a lamp of the vertex colour.
 */
import * as THREE from 'three';
import { GLSL_GLOBALS, extend, globalUniforms } from '../../core/env';

export const enum Pat { Paint, Deck /* teak planks along z */, Wood /* varnished */, Steel /* non-slip deck paint */, Panel /* saloon lining */, Hull /* plating, welds, wet waterline */, Canvas, DeckX /* planks along x */, Tile, Marble, Smooth, Window /* painted window of a far model: glows at night */ }
export interface Paint { hex: number; rough?: number; metal?: number; lit?: number; pat?: Pat; tint?: 0 | 1 | 2 }
export type P3 = readonly [number, number, number];
export type P2 = readonly [number, number];

const _v = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Color();
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3();

export class Geo {
  pos: number[] = []; nor: number[] = []; col: number[] = []; mat: number[] = []; tint: number[] = []; idx: number[] = [];
  readonly m = new THREE.Matrix4(); private nm = new THREE.Matrix3(); private stack: THREE.Matrix4[] = []; private flip = false;
  private r = 1; private g = 1; private b = 1; private mr = 153; private mm = 0; private ml = 0; private mp = 0; private mt = 0;

  get tris() { return this.idx.length / 3; }
  /** indoor default for `lit` of the following paints */
  indoor = 0;
  paint(p: Paint): this {
    _c.set(p.hex); this.r = _c.r; this.g = _c.g; this.b = _c.b;
    this.mr = Math.round((p.rough ?? 0.55) * 255); this.mm = Math.round((p.metal ?? 0) * 255); this.ml = Math.round((p.lit ?? this.indoor) * 255); this.mp = p.pat ?? Pat.Paint; this.mt = p.tint ?? 0;
    return this;
  }
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1): this {
    this.stack.push(this.m.clone());
    return this.mul(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s)));
  }
  pushM(m: THREE.Matrix4): this { this.stack.push(this.m.clone()); return this.mul(m); }
  pop(): this { this.m.copy(this.stack.pop()!); return this.sync(); }
  private mul(m: THREE.Matrix4) { this.m.multiply(m); return this.sync(); }
  private sync() { this.nm.getNormalMatrix(this.m); this.flip = this.m.determinant() < 0; return this; }
  /** run f twice, the second time mirrored in x (winding fixed) */
  mirrorX(f: () => void): this { f(); this.pushM(new THREE.Matrix4().makeScale(-1, 1, 1)); f(); return this.pop(); }

  v(x: number, y: number, z: number, nx: number, ny: number, nz: number): number {
    _v.set(x, y, z).applyMatrix4(this.m); _n.set(nx, ny, nz).applyMatrix3(this.nm).normalize();
    this.pos.push(_v.x, _v.y, _v.z); this.nor.push(_n.x, _n.y, _n.z); this.col.push(this.r, this.g, this.b); this.mat.push(this.mr, this.mm, this.ml, this.mp); this.tint.push(this.mt);
    return this.pos.length / 3 - 1;
  }
  tri(a: number, b: number, c: number) { if (this.flip) this.idx.push(a, c, b); else this.idx.push(a, b, c); }
  /** flat quad, counter-clockwise seen from its front */
  quad(a: P3, b: P3, c: P3, d: P3, both = false): this {
    _a.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]); _b.set(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    if (_a.lengthSq() < 1e-10) _a.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    _d.crossVectors(_a, _b).normalize(); const { x, y, z } = _d;
    const i = this.v(...a, x, y, z); this.v(...b, x, y, z); this.v(...c, x, y, z); this.v(...d, x, y, z);
    this.tri(i, i + 1, i + 2); this.tri(i, i + 2, i + 3);
    return both ? this.quad(d, c, b, a) : this;
  }
  /** box with soft (chamfered, normal-interpolated) edges; r = 0 gives a plain box */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, r = 0): this {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2; r = Math.min(r, hx * 0.98, hy * 0.98, hz * 0.98);
    const id: number[] = []; // [axis][sign][u][v]
    const H = [hx, hy, hz], C = [cx, cy, cz];
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const u = (ax + 1) % 3, w = (ax + 2) % 3, n = [0, 0, 0]; n[ax] = s;
      for (const su of [-1, 1]) for (const sw of [-1, 1]) {
        const p = [0, 0, 0]; p[ax] = C[ax] + s * H[ax]; p[u] = C[u] + su * (H[u] - r); p[w] = C[w] + sw * (H[w] - r);
        id.push(this.v(p[0], p[1], p[2], n[0], n[1], n[2]));
      }
    }
    const at = (ax: number, s: number, su: number, sw: number) => id[ax * 8 + (s > 0 ? 4 : 0) + (su > 0 ? 2 : 0) + (sw > 0 ? 1 : 0)];
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const a = at(ax, s, -1, -1), b = at(ax, s, 1, -1), c = at(ax, s, 1, 1), d = at(ax, s, -1, 1);
      if (s > 0) { this.tri(a, b, c); this.tri(a, c, d); } else { this.tri(a, c, b); this.tri(a, d, c); }
    }
    if (r > 0) {
      // edges parallel to axis e between faces u and w
      for (let e = 0; e < 3; e++) { const u = (e + 1) % 3, w = (e + 2) % 3;
        for (const su of [-1, 1]) for (const sw of [-1, 1]) {
          // face u: its own (u,v) order is (w, e); face w: (e, u)
          const a = at(u, su, sw, -1), b = at(u, su, sw, 1), c = at(w, sw, 1, su), d = at(w, sw, -1, su);
          if (su * sw > 0) { this.tri(a, c, b); this.tri(a, d, c); } else { this.tri(a, b, c); this.tri(a, c, d); }
        } }
      for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
        const a = at(0, x, y, z), b = at(1, y, z, x), c = at(2, z, x, y);
        if (x * y * z > 0) this.tri(a, b, c); else this.tri(a, c, b);
      }
    }
    return this;
  }
  /** cone/cylinder between two points */
  cyl(p: P3, q: P3, r0: number, r1 = r0, seg = 8, caps = true): this {
    const A = new THREE.Vector3(...p), D = new THREE.Vector3(...q).sub(A), L = D.length(); if (L < 1e-6) return this; D.divideScalar(L);
    const U = new THREE.Vector3(Math.abs(D.y) > 0.9 ? 1 : 0, Math.abs(D.y) > 0.9 ? 0 : 1, 0).cross(D).normalize(), W = D.clone().cross(U), k = (r0 - r1) / L, s0 = this.pos.length / 3;
    for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), x = U.x * c + W.x * s, y = U.y * c + W.y * s, z = U.z * c + W.z * s;
      this.v(A.x + x * r0, A.y + y * r0, A.z + z * r0, x + D.x * k, y + D.y * k, z + D.z * k); this.v(q[0] + x * r1, q[1] + y * r1, q[2] + z * r1, x + D.x * k, y + D.y * k, z + D.z * k); }
    for (let i = 0; i < seg; i++) { const o = s0 + i * 2; this.tri(o, o + 2, o + 3); this.tri(o, o + 3, o + 1); }
    if (caps) for (const e of [0, 1]) { const r = e ? r1 : r0, P = e ? q : p, sg = e ? 1 : -1; if (r < 1e-4) continue; const c0 = this.v(P[0], P[1], P[2], D.x * sg, D.y * sg, D.z * sg);
      for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, c = Math.cos(a) * r, s = Math.sin(a) * r; this.v(P[0] + U.x * c + W.x * s, P[1] + U.y * c + W.y * s, P[2] + U.z * c + W.z * s, D.x * sg, D.y * sg, D.z * sg); if (i) { if (e) this.tri(c0, c0 + i, c0 + i + 1); else this.tri(c0, c0 + i + 1, c0 + i); } } }
    return this;
  }
  /** pipe along a polyline with mitred joints */
  tube(pts: P3[], r: number, seg = 6, closed = false, caps = true): this {
    const n = pts.length, P = pts.map((p) => new THREE.Vector3(...p)); if (n < 2) return this;
    const T = P.map((_, i) => { const a = P[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = P[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]; return b.clone().sub(a).normalize(); });
    let U = new THREE.Vector3(Math.abs(T[0].y) > 0.9 ? 1 : 0, Math.abs(T[0].y) > 0.9 ? 0 : 1, 0); U.sub(T[0].clone().multiplyScalar(U.dot(T[0]))).normalize();
    const s0 = this.pos.length / 3, m = closed ? n + 1 : n;
    for (let j = 0; j < m; j++) { const i = j % n; U = U.clone().sub(T[i].clone().multiplyScalar(U.dot(T[i]))).normalize(); const W = T[i].clone().cross(U);
      const prev = P[closed ? (i + n - 1) % n : Math.max(0, i - 1)], d = P[i].clone().sub(prev).normalize(), c = Math.abs(d.dot(T[i])); const k = d.lengthSq() > 0.5 && c > 0.3 ? 1 / c : 1;
      for (let q = 0; q <= seg; q++) { const a = q / seg * Math.PI * 2, co = Math.cos(a), si = Math.sin(a), x = U.x * co + W.x * si, y = U.y * co + W.y * si, z = U.z * co + W.z * si; this.v(P[i].x + x * r * Math.min(k, 1.4), P[i].y + y * r * Math.min(k, 1.4), P[i].z + z * r * Math.min(k, 1.4), x, y, z); } }
    for (let j = 0; j < m - 1; j++) for (let q = 0; q < seg; q++) { const o = s0 + j * (seg + 1) + q, e = o + seg + 1; this.tri(o, o + 1, e + 1); this.tri(o, e + 1, e); }
    if (!closed && caps) { for (const e of [0, n - 1]) { const sg = e ? 1 : -1, t = T[e], c = this.v(P[e].x, P[e].y, P[e].z, t.x * sg, t.y * sg, t.z * sg), o = s0 + e * (seg + 1);
      for (let q = 0; q < seg; q++) { if (e) this.tri(c, o + q, o + q + 1); else this.tri(c, o + q + 1, o + q); } } }
    return this;
  }
  /** surface of revolution about the local y axis; profile bottom to top [radius, y], outer side on the right hand of the walk. sx/sz squash it */
  lathe(profile: P2[], seg = 16, sx = 1, sz = 1): this {
    const s0 = this.pos.length / 3, n = profile.length;
    // hard edges: every profile segment gets its own normals unless the turn is soft
    const row: { r: number; y: number; nr: number; ny: number }[] = [];
    const segN = (i: number) => { const a = profile[i], b = profile[i + 1], dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l] as const; };
    for (let i = 0; i < n - 1; i++) { const N = segN(i), p = i > 0 ? segN(i - 1) : N, q = i < n - 2 ? segN(i + 1) : N, soft = (a: readonly [number, number], b: readonly [number, number]) => a[0] * b[0] + a[1] * b[1] > 0.7;
      const a = soft(N, p) ? [N[0] + p[0], N[1] + p[1]] : N, b = soft(N, q) ? [N[0] + q[0], N[1] + q[1]] : N;
      row.push({ r: profile[i][0], y: profile[i][1], nr: a[0], ny: a[1] }, { r: profile[i + 1][0], y: profile[i + 1][1], nr: b[0], ny: b[1] }); }
    for (const w of row) for (let j = 0; j <= seg; j++) { const a = j / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); this.v(w.r * c * sx, w.y, w.r * s * sz, w.nr * c / sx, w.ny, w.nr * s / sz); }
    for (let i = 0; i < row.length; i += 2) for (let j = 0; j < seg; j++) { const o = s0 + i * (seg + 1) + j, e = o + seg + 1; if (row[i + 1].r > 1e-5) this.tri(o, e, e + 1); if (row[i].r > 1e-5) this.tri(o, e + 1, o + 1); }
    return this;
  }
  sphere(cx: number, cy: number, cz: number, r: number, seg = 10, ry = r, rz = r): this {
    const k = Math.max(4, seg >> 1), prof: P2[] = []; for (let i = 0; i <= k; i++) { const a = -Math.PI / 2 + i / k * Math.PI; prof.push([Math.max(0, Math.cos(a)) * r, Math.sin(a) * ry]); }
    this.push(cx, cy, cz); this.lathe(prof, seg, 1, rz / r); return this.pop();
  }
  /**
   * Smooth skin through sections of equal point count. Front face: section direction (i+1) x point direction (j+1).
   * Consecutive identical points give a crease-free pole. `crease` lists point indices j where normals are split.
   */
  loft(rows: P3[][], o: { closed?: boolean; crease?: number[]; flip?: boolean } = {}): this {
    const m = rows.length, n = rows[0].length, cr = new Set(o.crease ?? []);
    const V = (i: number, j: number) => rows[i][o.closed ? (j + n) % n : j];
    const A = new THREE.Vector3(), B = new THREE.Vector3(), N = new THREE.Vector3(), F = new THREE.Vector3(), sg = o.flip ? -1 : 1;
    const normal = (i: number, j: number, j0: number, j1: number) => {
      N.set(0, 0, 0);
      for (let ii = Math.max(0, i - 1); ii < Math.min(m - 1, i + 1); ii++) for (let jj = Math.max(j0, j - 1); jj < Math.min(j1, j + 1); jj++) {
        const a = V(ii, jj), b = V(ii + 1, jj), c = V(ii + 1, jj + 1), d = V(ii, jj + 1);
        A.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); B.set(d[0] - b[0], d[1] - b[1], d[2] - b[2]); F.crossVectors(A, B); N.add(F);
      }
      if (N.lengthSq() < 1e-14) N.set(0, 1, 0); return N.normalize().multiplyScalar(sg);
    };
    const last = o.closed ? n : n - 1, cuts = [o.closed ? -1 : 0, ...[...cr].sort((a, b) => a - b), o.closed ? n + 1 : last];
    for (let c = 0; c < cuts.length - 1; c++) {
      const from = Math.max(0, cuts[c]), to = Math.min(last, cuts[c + 1]), lo = o.closed && c === 0 ? -1 : cuts[c], hi = o.closed && c === cuts.length - 2 ? n + 1 : cuts[c + 1], w = to - from + 1, s0 = this.pos.length / 3; if (w < 2) continue;
      for (let i = 0; i < m; i++) for (let j = from; j <= to; j++) { const p = V(i, j), q = normal(i, j, lo, hi); this.v(p[0], p[1], p[2], q.x, q.y, q.z); }
      for (let i = 0; i < m - 1; i++) for (let j = 0; j < w - 1; j++) { const a = s0 + i * w + j, b = a + w; if (sg > 0) { this.tri(a, b, b + 1); this.tri(a, b + 1, a + 1); } else { this.tri(a, b + 1, b); this.tri(a, a + 1, b + 1); } }
    }
    return this;
  }
  /** vertical prism over a plan contour [x,z][] (any winding), optional holes; top, bottom, sides selectable */
  slab(contour: P2[], y0: number, y1: number, o: { top?: boolean; bottom?: boolean; side?: boolean; holes?: P2[][]; smooth?: boolean } = {}): this {
    const area = (c: readonly P2[]) => { let a = 0; for (let i = 0; i < c.length; i++) { const p = c[i], q = c[(i + 1) % c.length]; a += p[0] * q[1] - q[0] * p[1]; } return a; };
    const cc = area(contour) > 0 ? contour : [...contour].reverse(), holes = (o.holes ?? []).map((h) => (area(h) < 0 ? h : [...h].reverse()));
    if (o.top !== false || o.bottom !== false) {
      const f = THREE.ShapeUtils.triangulateShape(cc.map((p) => new THREE.Vector2(...p)), holes.map((h) => h.map((p) => new THREE.Vector2(...p)))), all = [...cc, ...holes.flat()];
      if (o.top !== false) { const s = this.pos.length / 3; for (const p of all) this.v(p[0], y1, p[1], 0, 1, 0); for (const t of f) this.tri(s + t[0], s + t[2], s + t[1]); }
      if (o.bottom !== false) { const s = this.pos.length / 3; for (const p of all) this.v(p[0], y0, p[1], 0, -1, 0); for (const t of f) this.tri(s + t[0], s + t[1], s + t[2]); }
    }
    if (o.side !== false) for (const c of [cc, ...holes]) this.skirt(c, y0, y1, true, o.smooth);
    return this;
  }
  /** vertical band along a plan contour. Outer side: right of the walk direction seen from above with z down (contour with positive area = outside) */
  skirt(c: readonly P2[], y0: number, y1: number, closed = true, smooth = true): this {
    const n = c.length, m = closed ? n : n - 1, N = (i: number) => { const a = c[(i + n) % n], b = c[(i + 1 + n) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
    for (let i = 0; i < m; i++) {
      const a = c[i], b = c[(i + 1) % n], k = N(i), p = !closed && i === 0 ? k : N(i - 1), q = !closed && i === m - 1 ? k : N(i + 1);
      const na = smooth && k[0] * p[0] + k[1] * p[1] > 0.6 ? [k[0] + p[0], k[1] + p[1]] : k, nb = smooth && k[0] * q[0] + k[1] * q[1] > 0.6 ? [k[0] + q[0], k[1] + q[1]] : k;
      const s = this.v(a[0], y0, a[1], na[0], 0, na[1]); this.v(b[0], y0, b[1], nb[0], 0, nb[1]); this.v(b[0], y1, b[1], nb[0], 0, nb[1]); this.v(a[0], y1, a[1], na[0], 0, na[1]);
      this.tri(s, s + 2, s + 1); this.tri(s, s + 3, s + 2);
    }
    return this;
  }
  append(g: Geo, m?: THREE.Matrix4): this {
    if (m) this.pushM(m);
    const s = this.pos.length / 3, n = g.pos.length / 3;
    for (let i = 0; i < n; i++) { _v.fromArray(g.pos, i * 3).applyMatrix4(this.m); _n.fromArray(g.nor, i * 3).applyMatrix3(this.nm).normalize(); this.pos.push(_v.x, _v.y, _v.z); this.nor.push(_n.x, _n.y, _n.z); }
    for (const v of g.col) this.col.push(v); for (const v of g.mat) this.mat.push(v); for (const v of g.tint) this.tint.push(v);
    for (let i = 0; i < g.idx.length; i += 3) this.tri(s + g.idx[i], s + g.idx[i + 1], s + g.idx[i + 2]);
    return m ? this.pop() : this;
  }
  at(g: Geo, x: number, y: number, z: number, ry = 0, s = 1): this { this.push(x, y, z, ry, 0, 0, s); this.append(g); return this.pop(); }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.nor, (v) => Math.round(v * 127)), 3, true));
    // 16 bit keeps dark linear tones free of banding
    g.setAttribute('color', new THREE.BufferAttribute(Uint16Array.from(this.col, (v) => Math.round(Math.min(1, v) * 65535)), 3, true));
    g.setAttribute('aM', new THREE.BufferAttribute(Uint8Array.from(this.mat), 4, true));
    g.setAttribute('aT', new THREE.BufferAttribute(Uint8Array.from(this.tint), 1, false));
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? Uint32Array.from(this.idx) : Uint16Array.from(this.idx), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// ---------------------------------------------------------------------------------------
// Walls with windows
// ---------------------------------------------------------------------------------------
export interface Opening { u0: number; u1: number; y0: number; y1: number; r?: number; glass?: boolean; door?: boolean }
export interface WallLook { out: Paint; in: Paint; frame: Paint; thick: number; frameOut?: number; detail: number /* 2 real openings, 1 flat windows, 0 band */ }
const roundRect = (o: Opening, seg: number): P2[] => {
  const r = Math.min(o.r ?? 0.12, (o.u1 - o.u0) / 2, (o.y1 - o.y0) / 2), out: P2[] = [];
  if (r < 0.01) return [[o.u0, o.y0], [o.u1, o.y0], [o.u1, o.y1], [o.u0, o.y1]];
  for (const [cx, cy, a0] of [[o.u1 - r, o.y0 + r, -90], [o.u1 - r, o.y1 - r, 0], [o.u0 + r, o.y1 - r, 90], [o.u0 + r, o.y0 + r, 180]]) for (let i = 0; i <= seg; i++) { const a = (a0 + 90 * i / seg) * Math.PI / 180; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
};
/**
 * Straight wall panel from plan point a to b, outside on the right of a->b (seen from above with z down: normal = (dz,-dx)).
 * Openings are in metres along the wall and absolute y. Glass quads go to `glass`.
 */
export function wall(g: Geo, glass: Geo | null, a: P2, b: P2, y0: number, y1: number, ops: Opening[], k: WallLook): void {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-3) return;
  const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L, nx = dz, nz = -dx;
  // outside point (u, y) with inset w into the wall
  const P = (u: number, y: number, w: number): P3 => [a[0] + dx * u - nx * w, y, a[1] + dz * u - nz * w];
  const face = (w: number, side: 1 | -1, holes: P2[][]) => {
    const c: P2[] = [[0, y0], [L, y0], [L, y1], [0, y1]], hs = holes.map((h) => [...h].reverse()), all = [...c, ...hs.flat()], s = g.pos.length / 3;
    const f = THREE.ShapeUtils.triangulateShape(c.map((p) => new THREE.Vector2(...p)), hs.map((h) => h.map((p) => new THREE.Vector2(...p))));
    for (const p of all) { const q = P(p[0], p[1], w); g.v(q[0], q[1], q[2], nx * side, 0, nz * side); }
    for (const t of f) if (side > 0) g.tri(s + t[0], s + t[2], s + t[1]); else g.tri(s + t[0], s + t[1], s + t[2]);
  };
  // u runs a->b, y up, and the outside normal is (dz,-dx): (u, y) is left-handed seen from outside, hence the swaps above
  if (k.detail < 2) {
    g.paint(k.out); face(0, 1, ops.filter((o) => o.door).map((o) => roundRect({ ...o, r: 0 }, 1)));
    for (const o of ops) if (!o.door) { g.paint({ hex: 0x1c2f38, rough: 0.12, pat: Pat.Window }); const e = -0.02; g.quad(P(o.u1, o.y0, e), P(o.u0, o.y0, e), P(o.u0, o.y1, e), P(o.u1, o.y1, e)); }
    return;
  }
  const loops = ops.map((o) => roundRect(o.door ? { ...o, r: o.r ?? 0 } : o, 3));
  g.paint(k.out); face(0, 1, loops); g.paint(k.in); face(k.thick, -1, loops);
  for (let i = 0; i < ops.length; i++) {
    const h = loops[i], n = h.length;
    g.paint(k.frame);
    const cx = (ops[i].u0 + ops[i].u1) / 2, cy = (ops[i].y0 + ops[i].y1) / 2, fo = k.frameOut ?? 0.018, fw = 0.05;
    for (let j = 0; j < n; j++) {
      const p = h[j], q = h[(j + 1) % n]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-4) continue;
      const N = (v: P2): P2 => { const x = v[0] - cx, y = v[1] - cy, rx = (ops[i].u1 - ops[i].u0) / 2 - (ops[i].r ?? 0.12), ry = (ops[i].y1 - ops[i].y0) / 2 - (ops[i].r ?? 0.12); const ex = Math.sign(x) * Math.max(0, Math.abs(x) - Math.max(0, rx)), ey = Math.sign(y) * Math.max(0, Math.abs(y) - Math.max(0, ry)), l = Math.hypot(ex, ey) || 1; return [ex / l, ey / l]; };
      const np = N(p), nq = N(q), s = g.pos.length / 3;
      const put = (v: P2, nn: P2, off: number, w: number, kind: 0 | 1 | 2) => { const c = P(v[0] + nn[0] * off, v[1] + nn[1] * off, w); if (kind === 0) g.v(c[0], c[1], c[2], nx, 0, nz); else { const sg = kind === 1 ? -1 : 1; g.v(c[0], c[1], c[2], dx * nn[0] * sg, nn[1] * sg, dz * nn[0] * sg); } };
      // reveal through the wall, then a raised frame ring outside (front and outer rim)
      put(p, np, 0, -fo, 1); put(q, nq, 0, -fo, 1); put(q, nq, 0, k.thick, 1); put(p, np, 0, k.thick, 1);
      put(p, np, 0, -fo, 0); put(q, nq, 0, -fo, 0); put(q, nq, fw, -fo, 0); put(p, np, fw, -fo, 0);
      put(p, np, fw, -fo, 2); put(q, nq, fw, -fo, 2); put(q, nq, fw, 0, 2); put(p, np, fw, 0, 2);
      g.tri(s, s + 2, s + 1); g.tri(s, s + 3, s + 2); for (const o of [4, 8]) { g.tri(s + o, s + o + 1, s + o + 2); g.tri(s + o, s + o + 2, s + o + 3); }
    }
    if (glass && ops[i].glass !== false && !ops[i].door) {
      const w = k.thick * 0.45, s = glass.pos.length / 3; for (const p of h) { const q = P(p[0], p[1], w); glass.v(q[0], q[1], q[2], nx, 0, nz); }
      for (let j = 1; j < n - 1; j++) glass.tri(s, s + j + 1, s + j);
    }
  }
}

// ---------------------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------------------
const PATTERNS = /* glsl */`
varying vec3 vObj; varying vec3 vObjN; varying vec4 vM;
float mkH( vec2 p ){ p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float mkN( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f*f*(3.0-2.0*f); return mix( mix( mkH(i), mkH(i+vec2(1,0)), f.x ), mix( mkH(i+vec2(0,1)), mkH(i+vec2(1,1)), f.x ), f.y ); }
/* anti-aliased groove: 1 on the line, fades out before it can alias */
float mkLineF( float x, float period, float w, float dx ){ float q = x / period, fw = dx / period + 1e-5, d = abs( fract( q + 0.5 ) - 0.5 ), hw = w / period * 0.5; return ( 1.0 - smoothstep( hw, hw + fw, d ) ) * clamp( 1.6 - fw * 5.0, 0.0, 1.0 ); }
float mkLine( float x, float period, float w ){ return mkLineF( x, period, w, fwidth( x ) ); }
/* dominant plane of the surface: xy = coordinates in it */
vec2 mkPlane(){ vec3 a = abs( vObjN ); return a.y > 0.6 ? vObj.xz : ( a.x > a.z ? vObj.zy : vObj.xy ); }
void mkSurface( inout vec3 c, inout float rough ){
  int p = int( vM.w * 255.0 + 0.5 ); vec2 q = mkPlane(); float fade = clamp( 1.3 - length( fwidth( q ) ) * 22.0, 0.0, 1.0 );
  if( p == 1 || p == 7 ){
    vec2 k = p == 1 ? vObj.xz : vObj.zx; float row = floor( k.x / 0.115 ), off = mkH( vec2( row, 3.0 ) ) * 3.6; float id = mkH( vec2( row, floor( ( k.y + off ) / 3.6 ) ) );
    float gr = mkN( vec2( k.x * 60.0, k.y * 2.5 + id * 40.0 ) ) * 0.6 + mkN( vec2( k.x * 160.0, k.y * 6.0 ) ) * 0.4;
    c *= mix( 1.0, 0.84 + 0.26 * id, 0.8 ) * mix( 1.0, 0.86 + 0.26 * gr, fade ); float l = max( mkLine( k.x, 0.115, 0.007 ), 0.55 * mkLineF( k.y + off, 3.6, 0.005, fwidth( k.y ) ) ); c = mix( c, c * 0.34, l );
    c *= 0.9 + 0.16 * mkN( vObj.xz * 0.5 );
  } else if( p == 2 ){
    float gr = mkN( vec2( q.x * 3.0 + q.y * 70.0, q.y * 6.0 + q.x * 1.7 ) ) * 0.5 + mkN( vec2( q.x * 5.0, q.y * 160.0 ) ) * 0.5; c *= mix( 1.0, 0.8 + 0.4 * gr, fade ); rough *= 0.9 + 0.3 * gr * fade;
  } else if( p == 3 ){
    float n = mkN( q * 90.0 ); c *= mix( 1.0, 0.9 + 0.2 * n, fade ) * ( 0.9 + 0.2 * mkN( q * 0.9 ) ); rough += ( n - 0.5 ) * 0.2 * fade; c = mix( c, c * 0.8, mkLine( vObj.z, 2.4, 0.02 ) * 0.7 );
  } else if( p == 4 ){
    float al = abs( vObjN.x ) > abs( vObjN.z ) ? vObj.z : vObj.x; float gr = mkN( vec2( al * 55.0, q.y * 2.2 + floor( al / 0.8 ) * 7.0 ) ); c *= mix( 1.0, 0.88 + 0.24 * gr, fade ); c = mix( c, c * 0.35, mkLine( al, 0.8, 0.008 ) * 0.8 );
  } else if( p == 5 ){
    float l = max( mkLine( vObj.y - 0.42, 1.15, 0.012 ), mkLineF( vObj.z + floor( vObj.y / 1.15 ) * 2.3, 6.0, 0.012, fwidth( vObj.z ) ) * smoothstep( 0.6, 0.9, abs( vObjN.x ) ) ); c *= 1.0 - 0.13 * l;
    float streak = mkN( vec2( vObj.z * 2.6, vObj.y * 0.35 ) ); c *= 1.0 - 0.09 * smoothstep( 0.55, 0.95, streak ) * smoothstep( 4.0, 0.4, vObj.y );
    float wet = 1.0 - smoothstep( 0.08, 0.34, vObj.y + 0.08 * mkN( vObj.zx * 1.3 ) ); c *= 1.0 - 0.38 * wet; rough = mix( rough, 0.12, wet * 0.8 );
  } else if( p == 6 ){
    float w = mkN( q * 14.0 ); c *= 0.92 + 0.13 * w; c *= 1.0 - 0.1 * mkLine( q.x, 0.6, 0.012 );
  } else if( p == 8 ){
    vec2 id = floor( q / 0.3 ); c *= 0.94 + 0.1 * mkH( id ); c = mix( c, c * 0.55, max( mkLine( q.x, 0.3, 0.008 ), mkLine( q.y, 0.3, 0.008 ) ) );
  } else if( p == 9 ){
    float v = abs( mkN( q * 3.0 + mkN( q * 7.0 ) * 1.6 ) - 0.5 ); c *= mix( 0.72, 1.0, smoothstep( 0.0, 0.08, v ) );
  } else if( p == 0 ){
    c *= 0.975 + 0.05 * mkN( q * 1.7 );
  }
}`;
const VPARS = (inst: boolean) => /* glsl */`${GLSL_GLOBALS}
attribute vec4 aM; attribute float aT; varying vec3 vObj; varying vec3 vObjN; varying vec4 vM;
${inst ? 'attribute vec3 iTintA; attribute vec3 iTintB;' : 'uniform vec3 uTintA; uniform vec3 uTintB;'}`;

export interface MarineUniforms { uTintA: { value: THREE.Color }; uTintB: { value: THREE.Color }; uCabin: { value: number } }
/**
 * instanced = true expects per-instance vec3 attributes iTintA / iTintB (linear rgb), else uniforms uTintA / uTintB.
 * uCabin: 0..1 cabin lights (multiplied by night, plus a little by day).
 */
export function marineMaterial(instanced = false, cutaway = false, side: THREE.Side = THREE.FrontSide): THREE.MeshStandardMaterial & { u: MarineUniforms } {
  const u: MarineUniforms = { uTintA: { value: new THREE.Color(0x1f4e9e) }, uTintB: { value: new THREE.Color(0xffffff) }, uCabin: { value: 1 } };
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, side });
  const tA = instanced ? 'iTintA' : 'uTintA', tB = instanced ? 'iTintB' : 'uTintB';
  extend(m, {
    key: `marine-${instanced ? 1 : 0}${cutaway ? 'c' : ''}`, cutaway, uniforms: u as unknown as Record<string, THREE.IUniform>, vertexPars: VPARS(instanced),
    vertex: `vObj = position; vObjN = normal; vM = aM; if( aT > 1.5 ) vColor.rgb *= ${tB}; else if( aT > 0.5 ) vColor.rgb *= ${tA};`,
    fragmentPars: `${PATTERNS}\nuniform float uCabin; float mkRough;`,
    color: `mkRough = vM.x; mkSurface( diffuseColor.rgb, mkRough ); vec3 mkAlb = diffuseColor.rgb; bool mkIn = vM.z > 0.02 && vM.z < 0.9; float mkOcc = mkIn ? mix( 1.0, mix( 0.6, 0.32, gEnv.y ), min( vM.z * 2.4, 1.0 ) ) : 1.0;`,
    rough: 'roughnessFactor = clamp( mkRough, 0.04, 1.0 ); metalnessFactor = vM.y;',
    emissive: `if( vM.z >= 0.9 ) totalEmissiveRadiance += mkAlb * mix( 0.35, 2.6, gEnv.y ) * uCabin; else if( mkIn ) totalEmissiveRadiance += mkAlb * mix( vec3( 0.55, 0.52, 0.47 ), vec3( 1.15, 0.92, 0.63 ), gEnv.y ) * vM.z * uCabin * ( 0.8 + 0.2 * vObjN.y ) * ( vM.z < 0.15 ? 0.4 + 2.6 * gEnv.y : 1.0 ); if( int( vM.w * 255.0 + 0.5 ) == 11 ) totalEmissiveRadiance += vec3( 1.0, 0.68, 0.34 ) * 0.85 * gEnv.y * uCabin * ( 0.7 + 0.5 * mkH( floor( vObj.xz * 0.7 ) ) );`,
  });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= mkOcc; reflectedLight.indirectSpecular *= mkOcc * mkOcc;'); };
  return Object.assign(m, { u });
}
let glassMat: THREE.MeshStandardMaterial | null = null;
/** Slightly tinted window glass: single transparent pass, opacity grows at grazing angles. Shared, never disposed. */
export function marineGlass(): THREE.MeshStandardMaterial {
  if (glassMat) return glassMat;
  const m = new THREE.MeshStandardMaterial({ color: 0x35565c, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.2, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, envMapIntensity: 1.9 });
  extend(m, { key: 'marine-glass', normalFrag: `{ float f = pow( 1.0 - abs( dot( normalize( vViewPosition ), normal ) ), 3.0 ); diffuseColor.a = mix( 0.2, 0.86, f ) * mix( 1.0, 0.75, gEnv.y ); }` });
  return glassMat = m;
}
export const instancedTint = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);

// ---------------------------------------------------------------------------------------
// Foam and lights on the water
// ---------------------------------------------------------------------------------------
/** aW / vW = metres behind the bow, metres sideways, sheet (1 = thrown-up bow wave), across 0..1 ; wake numbers = length, beam, strength 0..1, visible trail */
const WAKE_FRAG = /* glsl */`varying vec4 vW; varying vec4 vWk;
float wkH( vec2 p ){ p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float wkN( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f*f*(3.0-2.0*f); return mix( mix( wkH(i), wkH(i+vec2(1,0)), f.x ), mix( wkH(i+vec2(0,1)), wkH(i+vec2(1,1)), f.x ), f.y ); }
float wake( vec2 w ){
  float L = vWk.x, B = vWk.y * 0.5, d = vW.x, a = abs( vW.y ), t = gEnv.x;
  float n = wkN( w * 0.9 + t * 0.07 ) * 0.5 + wkN( w * 2.7 - t * 0.12 ) * 0.32 + wkN( w * 7.0 + t * 0.2 ) * 0.18;
  if( vW.z > 0.5 ){ float k = exp( - d / ( B * 1.5 ) ) * ( 1.0 - vW.w * 0.35 ); return smoothstep( 0.8 - k * 0.55, 1.2 - k * 0.5, n + 0.2 * k + 0.25 * vW.w ) * ( 1.0 - smoothstep( 0.6, 1.0, vW.w ) ) * smoothstep( 0.0, 0.18, vW.w + 0.06 ) * smoothstep( 0.0, 0.8, d ) * 0.9; }
  float ya = B * 0.98 * ( 1.0 - exp( - d / ( B * 1.25 ) ) ) + 0.35 + d * 0.19, wa = 0.45 + 0.045 * d, arm = exp( - pow( ( a - ya ) / wa, 2.0 ) ) * exp( - d / ( L * 1.05 ) ) * smoothstep( 0.0, B * 0.35, d );
  float ds = d - L * 0.93, yb = B * 0.72 + ds * 0.24, wb = 0.4 + 0.045 * max( ds, 0.0 ); arm = max( arm, exp( - pow( ( a - yb ) / wb, 2.0 ) ) * exp( - ds / ( L * 0.6 ) ) * smoothstep( 0.0, 2.0, ds ) * 0.62 );
  float tw = B * 0.8 + ds * 0.05, trail = smoothstep( -1.5, 1.5, ds ) * ( 1.0 - smoothstep( tw * 0.55, tw, a ) );
  float side = ( 1.0 - smoothstep( 0.0, 1.1, abs( a - B * 0.98 ) ) ) * smoothstep( B, B * 2.2, d ) * ( 1.0 - smoothstep( L * 0.75, L * 0.95, d ) ) * 0.55;
  float churn = trail * exp( - ds / ( L * 0.42 ) ), f = max( max( arm, churn ), side );
  float foam = smoothstep( 0.78 - f * 0.62, 1.0 - f * 0.42, n + f * 0.22 ) * min( f * 1.6, 1.0 );
  return ( foam * 0.92 + trail * 0.16 * exp( - ds / ( L * 1.1 ) ) + arm * 0.1 ) * smoothstep( vWk.w, vWk.w - 18.0, d );
}`;
/** instanced: unit grid (x = -1..1 across, z = 0..1 along) with iWake = length, beam, strength, trail; else world-shaped geometry with attribute aW and uniform uWake */
export function wakeMaterial(instanced: boolean): THREE.MeshStandardMaterial & { u: { uWake: { value: THREE.Vector4 } } } {
  const u = { uWake: { value: new THREE.Vector4(58, 11, 0, 1e4) } };
  const m = new THREE.MeshStandardMaterial({ color: 0xf2f7f5, roughness: 0.85, transparent: true, depthWrite: false, envMapIntensity: 0.7 });
  extend(m, {
    key: `marine-wake-${instanced ? 1 : 0}`, uniforms: u, vertexPars: `varying vec4 vW; varying vec4 vWk; ${instanced ? 'attribute vec4 iWake;' : 'attribute vec4 aW; uniform vec4 uWake;'}`,
    vertex: instanced ? /* glsl */`vWk = iWake; { float d = position.z * iWake.x * 2.6, y = position.x * ( iWake.y * 0.75 + d * 0.36 ); transformed = vec3( y, position.y, d - iWake.x * 0.5 ); vW = vec4( d, y, 0.0, 0.0 ); }` : 'vW = aW; vWk = uWake;',
    fragmentPars: WAKE_FRAG, color: 'diffuseColor.a = clamp( wake( vFogW.xz ) * vWk.z, 0.0, 0.95 ); if( diffuseColor.a < 0.004 ) discard;',
  });
  const base = m.onBeforeCompile; // vFogW is declared by the fog chunk, which normally comes later
  m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <fog_pars_fragment>', '').replace('#include <common>', '#include <common>\n#include <fog_pars_fragment>');
    // scaling the view position moves the foam towards the eye without moving it on screen: no z-fighting with the water, whatever the depth buffer
    s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n{ float wd = length( mvPosition.xyz ); mvPosition.xyz *= 1.0 - min( 0.004, wd * 0.00008 ); gl_Position = projectionMatrix * mvPosition; }'); };
  return Object.assign(m, { u });
}
export function wakeGrid(rows = 20, cols = 10): THREE.BufferGeometry {
  const p: number[] = [], n: number[] = [], idx: number[] = []; for (let i = 0; i <= rows; i++) for (let j = 0; j <= cols; j++) { p.push(j / cols * 2 - 1, 0.05, Math.pow(i / rows, 1.5)); n.push(0, 1, 0); if (i < rows && j < cols) { const a = i * (cols + 1) + j, b = a + cols + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setIndex(idx); return g;
}
let glow: THREE.ShaderMaterial | null = null;
/** Night-time halos: Points with attributes position, color, aSize (metres). Visible from far away, off by day. Shared material. */
export function glowMaterial(): THREE.ShaderMaterial {
  return glow ??= new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: globalUniforms() as unknown as Record<string, THREE.IUniform>,
    vertexShader: `${GLSL_GLOBALS} attribute vec3 color; attribute float aSize; varying vec3 vC; void main(){ vec4 mv = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * mv; float d = length( mv.xyz ), px = aSize * projectionMatrix[1][1] * 420.0 / d; gl_PointSize = gEnv.y < 0.05 ? 0.0 : clamp( px, 3.0, 90.0 ); vC = color * gEnv.y * exp( - gEnv.z * d ) * min( 1.0, 0.25 + px / 8.0 ) * smoothstep( 0.6, 3.0, d ); if( gEnv.y < 0.05 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 ); }`,
    fragmentShader: `varying vec3 vC; void main(){ float r = length( gl_PointCoord - 0.5 ) * 2.0; float a = pow( max( 0.0, 1.0 - r ), 2.4 ) * 0.42 + smoothstep( 0.22, 0.06, r ) * 0.5; gl_FragColor = vec4( vC * a, 1.0 );
#include <colorspace_fragment>
}`,
  });
}
export function glowPoints(l: readonly (readonly [number, number, number, number, number])[]): THREE.Points {
  const g = new THREE.BufferGeometry(), c = new THREE.Color(); g.setAttribute('position', new THREE.Float32BufferAttribute(l.flatMap((q) => [q[0], q[1], q[2]]), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(l.flatMap((q) => { c.set(q[3]); return [c.r, c.g, c.b]; }), 3)); g.setAttribute('aSize', new THREE.Float32BufferAttribute(l.map((q) => q[4]), 1));
  const p = new THREE.Points(g, glowMaterial()); p.renderOrder = 5; return p;
}

/** Life ring: white torus with four coloured bands, axis = z */
export function lifeRing(R = 0.38, r = 0.075, seg = 24, side = 7): Geo {
  const g = new Geo();
  for (let q = 0; q < 8; q++) {
    g.paint({ hex: q % 2 ? 0xf2efe8 : 0xd8452e, rough: 0.6 }); const n = seg / 8, rows: P3[][] = [];
    for (let i = 0; i <= n; i++) { const a = (q + i / n + (q % 2 ? -0.18 + i / n * 0.36 : 0.18 - i / n * 0.36)) / 8 * Math.PI * 2, row: P3[] = []; for (let j = 0; j < side; j++) { const b = j / side * Math.PI * 2, k = R + Math.cos(b) * r * (q % 2 ? 1 : 1.08); row.push([Math.cos(a) * k, Math.sin(a) * k, Math.sin(b) * r * (q % 2 ? 1 : 1.08)]); } rows.push(row); }
    g.loft(rows, { closed: true });
  }
  return g;
}
