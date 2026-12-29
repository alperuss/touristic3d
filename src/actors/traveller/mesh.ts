/**
 * Mesh assembly for skinned characters: wraps loft rings around distance fields, lays strips (seams, straps, plackets) on them,
 * builds small rigid parts, mirrors limbs, bakes ambient occlusion and removes what other parts hide.
 */
import * as THREE from 'three';
import { clamp } from '../../core/math';
import { add, cross, dot, norm, type SDF, type V3 } from './sdf';

/** bone / weight pairs, any length; the strongest four are kept */
export type Weights = number[];
export type WeightFn = (p: V3) => Weights;
export type Paint = number | ((p: V3, n: V3) => number | THREE.Color);
export interface Ring { o: V3; n: V3; u: V3; elev?: number }

export interface Surface { paint: Paint; mat: number; weight: WeightFn; ao?: number /* 0..1 strength */ }
export interface WrapOpts extends Surface {
  rings: Ring[]; seg: number; sdf: SDF; rMax: number;
  theta?: (k: number) => number;               // 0..1 -> 0..1, distribution of the segments
  offset?: (p: V3, dir: V3, r: number) => number; // moves the found point along the ray; normals then come from the mesh
  lip?: number; lipDepth?: number;              // cloth edge: turns the last ring inwards by `lip`, then back along the axis by `lipDepth`
  capStart?: boolean; capEnd?: boolean;         // close with a fan
}

const col = new THREE.Color();
const colours = new Map<number, THREE.Color>();
const linear = (h: number) => { let c = colours.get(h); if (!c) colours.set(h, c = new THREE.Color(h)); return c; };

export class MeshBuilder {
  pos: number[] = []; nor: number[] = []; rgb: number[] = []; mat: number[] = []; ao: number[] = []; skin: Weights[] = [];
  /** index lists per part name, so a part can be shown, hidden or drawn on its own */
  parts = new Map<string, number[]>();
  private idx: number[] = [];
  constructor() { this.part('body'); }
  part(name: string) { let l = this.parts.get(name); if (!l) this.parts.set(name, l = []); this.idx = l; return this; }
  get count() { return this.pos.length / 3; }
  get triangles() { let n = 0; for (const l of this.parts.values()) n += l.length / 3; return n; }

  vertex(p: V3, n: V3, s: Surface): number {
    this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]);
    const c = typeof s.paint === 'number' ? s.paint : s.paint(p, n); const l = typeof c === 'number' ? linear(c) : c;
    this.rgb.push(l.r, l.g, l.b); this.mat.push(s.mat); this.ao.push(s.ao ?? 1); this.skin.push(s.weight(p));
    return this.pos.length / 3 - 1;
  }
  /** adds a triangle, turned so that it faces along its vertex normals */
  tri(a: number, b: number, c: number) {
    if (a === b || b === c || a === c) return;
    const P = this.pos, N = this.nor, i = a * 3, j = b * 3, k = c * 3;
    const ux = P[j] - P[i], uy = P[j + 1] - P[i + 1], uz = P[j + 2] - P[i + 2], vx = P[k] - P[i], vy = P[k + 1] - P[i + 1], vz = P[k + 2] - P[i + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (nx * nx + ny * ny + nz * nz < 1e-18) return;
    const d = nx * (N[i] + N[j] + N[k]) + ny * (N[i + 1] + N[j + 1] + N[k + 1]) + nz * (N[i + 2] + N[j + 2] + N[k + 2]);
    if (d >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  quad(a: number, b: number, c: number, d: number) {
    // the shorter diagonal keeps creases crisp
    const P = this.pos, l = (i: number, j: number) => (P[i * 3] - P[j * 3]) ** 2 + (P[i * 3 + 1] - P[j * 3 + 1]) ** 2 + (P[i * 3 + 2] - P[j * 3 + 2]) ** 2;
    if (l(a, c) <= l(b, d)) { this.tri(a, b, c); this.tri(a, c, d); } else { this.tri(a, b, d); this.tri(b, c, d); }
  }
  /** joins rows of equal length; `closed` = the rows are loops */
  stitch(rows: number[][], closed: boolean) {
    for (let i = 0; i + 1 < rows.length; i++) { const a = rows[i], b = rows[i + 1], n = a.length; for (let j = 0; j < (closed ? n : n - 1); j++) { const k = (j + 1) % n; this.quad(a[j], a[k], b[k], b[j]); } }
  }

  wrap(o: WrapOpts): number[][] {
    const rows: number[][] = [], hit = (org: V3, d: V3) => {
      let r = 0, f = o.sdf(org[0], org[1], org[2]); if (f > 0) return 0;
      let r0 = 0; while (r < o.rMax) { r0 = r; r += clamp(-f * 0.85, 0.0012, 0.03); f = o.sdf(org[0] + d[0] * r, org[1] + d[1] * r, org[2] + d[2] * r); if (f > 0) break; }
      if (f <= 0) return o.rMax;
      let a = r0, b = r; for (let i = 0; i < 9; i++) { const m = (a + b) / 2; if (o.sdf(org[0] + d[0] * m, org[1] + d[1] * m, org[2] + d[2] * m) > 0) b = m; else a = m; }
      return (a + b) / 2;
    };
    const first = this.count;
    for (const ring of o.rings) {
      const n = norm(ring.n), u = norm(add(ring.u, n, -dot(ring.u, n))), v = cross(n, u), e = ring.elev ?? 0, ce = Math.cos(e), se = Math.sin(e), row: number[] = [];
      if (Math.abs(ce) < 1e-3) { const d: V3 = [n[0] * se, n[1] * se, n[2] * se]; let r = hit(ring.o, d), p = add(ring.o, d, r); if (o.offset) p = add(p, d, o.offset(p, d, r)); const id = this.vertex(p, o.offset ? d : grad(o.sdf, p), o); for (let j = 0; j < o.seg; j++) row.push(id); rows.push(row); continue; }
      for (let j = 0; j < o.seg; j++) {
        const th = (o.theta ? o.theta(j / o.seg) : j / o.seg) * Math.PI * 2, c = Math.cos(th) * ce, s = Math.sin(th) * ce;
        const d: V3 = [u[0] * c + v[0] * s + n[0] * se, u[1] * c + v[1] * s + n[1] * se, u[2] * c + v[2] * s + n[2] * se];
        const r = hit(ring.o, d); let p = add(ring.o, d, r); if (o.offset) p = add(p, d, o.offset(p, d, r));
        row.push(this.vertex(p, o.offset || r >= o.rMax || r === 0 ? d : grad(o.sdf, p), o));
      }
      rows.push(row);
    }
    if (o.offset) this.smoothNormals(rows, true);
    if (o.lip) {
      const last = o.rings[o.rings.length - 1], prev = o.rings[o.rings.length - 2], back = norm(add(prev.o, last.o, -1)), src = rows[rows.length - 1];
      const mk = (inset: number, depth: number, turn: number) => src.map((i) => {
        const p: V3 = [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]], n: V3 = [this.nor[i * 3], this.nor[i * 3 + 1], this.nor[i * 3 + 2]], q = add(add(p, n, -inset), back, depth);
        return this.vertex(q, norm(add([n[0] * -turn, n[1] * -turn, n[2] * -turn], back, -(1 - Math.abs(turn)))), o); });
      const rim0 = mk(0.0006, -0.0012, -0.45), rim1 = mk(o.lip, 0, 0.45), inner = mk(o.lip * 1.25, o.lipDepth ?? 0.03, 1);
      for (const i of inner) { this.rgb[i * 3] *= 0.45; this.rgb[i * 3 + 1] *= 0.45; this.rgb[i * 3 + 2] *= 0.45; }
      this.stitch([src, rim0, rim1, inner], true); // lips face away from the shell, the triangle test uses their own normals
    }
    this.stitch(rows, true);
    if (o.capStart) this.fan(rows[0], o); if (o.capEnd) this.fan(rows[rows.length - 1], o);
    void first; return rows;
  }
  private fan(row: number[], s: Surface) {
    const c: [number, number, number] = [0, 0, 0], n: [number, number, number] = [0, 0, 0];
    for (const i of row) for (let k = 0; k < 3; k++) { c[k] += this.pos[i * 3 + k] / row.length; n[k] += this.nor[i * 3 + k]; }
    const id = this.vertex(c, norm(n), s); for (let j = 0; j < row.length; j++) this.tri(row[j], row[(j + 1) % row.length], id);
  }
  /** normals from the triangle grid of `rows` */
  smoothNormals(rows: number[][], closed: boolean, flip = false) {
    const P = this.pos, at = (i: number): V3 => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], R = rows.length;
    for (let i = 0; i < R; i++) for (let j = 0, n = rows[i].length; j < n; j++) {
      const l = at(rows[i][closed ? (j + n - 1) % n : Math.max(0, j - 1)]), r = at(rows[i][closed ? (j + 1) % n : Math.min(n - 1, j + 1)]);
      const up = at(rows[Math.min(R - 1, i + 1)][j]), dn = at(rows[Math.max(0, i - 1)][j]); const m = cross(add(r, l, -1), add(up, dn, -1)), id = rows[i][j];
      if (m[0] * m[0] + m[1] * m[1] + m[2] * m[2] < 1e-16) continue;
      const q = norm(m), old: V3 = [this.nor[id * 3], this.nor[id * 3 + 1], this.nor[id * 3 + 2]], s = (dot(q, old) < 0 ? -1 : 1) * (flip ? -1 : 1);
      this.nor[id * 3] = q[0] * s; this.nor[id * 3 + 1] = q[1] * s; this.nor[id * 3 + 2] = q[2] * s;
    }
  }

  /**
   * A strip lying on a field: straps, plackets, hems, laces, eyebrows. `path` points are pulled to the surface.
   * width/height may vary along the strip (k = 0..1). The profile is a flattened arch, so edges catch the light.
   */
  strip(o: Surface & { path: V3[]; sdf: SDF; width: number | ((k: number) => number); height: number | ((k: number) => number); steps: number; lift?: number; closed?: boolean; across?: number; free?: (k: number) => number }) {
    const { path, steps } = o, P = (t: number): V3 => {
      const n = path.length, m = o.closed ? n : n - 1, x = clamp(t, 0, 1) * m, i = Math.min(m - 1, Math.floor(x)), f = x - i, g = (k: number) => o.closed ? path[(k + n) % n] : path[clamp(k, 0, n - 1)];
      const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2), h = (q: number) => 0.5 * (2 * b[q] + (c[q] - a[q]) * f + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * f * f + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * f * f * f);
      return [h(0), h(1), h(2)];
    };
    const pull = (p: V3, off: number): V3 => { let q: V3 = p; for (let i = 0; i < 6; i++) { const d = o.sdf(q[0], q[1], q[2]) - off; if (Math.abs(d) < 2e-5) break; q = add(q, grad(o.sdf, q), -clamp(d, -0.02, 0.02)); } return q; };
    const W = (k: number) => typeof o.width === 'number' ? o.width : o.width(k), H = (k: number) => typeof o.height === 'number' ? o.height : o.height(k), rows: number[][] = [], na = o.across ?? 5, N = o.closed ? steps : steps + 1;
    const mid: V3[] = []; for (let i = 0; i < N; i++) { const k = i / steps, p = P(k), fr = o.free?.(k) ?? 0; mid.push(fr >= 1 ? p : fr > 0 ? add([p[0] * fr, p[1] * fr, p[2] * fr], pull(p, 0), 1 - fr) : pull(p, 0)); }
    for (let i = 0; i < N; i++) {
      const k = i / steps, c = mid[i], a = o.closed ? mid[(i + N - 1) % N] : mid[Math.max(0, i - 1)], b = o.closed ? mid[(i + 1) % N] : mid[Math.min(N - 1, i + 1)], t = norm(add(b, a, -1)), n0 = grad(o.sdf, c), side = norm(cross(n0, t)), w = W(k) / 2, h = H(k), row: number[] = [], fr = o.free?.(k) ?? 0;
      for (let j = 0; j <= na; j++) {
        const s = (j / na) * 2 - 1, edge = Math.abs(s) > 0.999, prof = edge ? -0.35 : Math.pow(1 - Math.pow(Math.abs(s), 4), 0.6);
        const q0 = add(c, side, s * w * (edge ? 1 : 0.94)), q = fr > 0.5 ? add(q0, n0, h * prof + (o.lift ?? 0)) : pull(q0, h * prof + (o.lift ?? 0));
        row.push(this.vertex(q, norm(add(grad(o.sdf, q), side, Math.sign(s) * Math.pow(Math.abs(s), 3) * 1.3)), o));
      }
      rows.push(row);
    }
    if (o.closed) rows.push(rows[0]);
    this.stitch(rows, false);
    return rows;
  }

  /** Loft through explicit closed sections (lists of points); normals from the grid, optional flat caps. */
  loft(sections: V3[][], s: Surface, o: { capStart?: boolean; capEnd?: boolean; closed?: boolean } = {}) {
    const closed = o.closed ?? true, rows = sections.map((sec) => { const c = sec.reduce((a, p) => add(a, p, 1 / sec.length), [0, 0, 0] as V3); return sec.map((p) => this.vertex(p, norm(add(p, c, -1)), s)); });
    this.smoothNormals(rows, closed); this.stitch(rows, closed);
    const cap = (row: number[], dir: V3) => { const ids = row.map((i) => this.vertex([this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]], dir, s)), c = ids.reduce((a, i) => add(a, [this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]], 1 / ids.length), [0, 0, 0] as V3), m = this.vertex(c, dir, s); for (let j = 0; j < ids.length; j++) this.tri(ids[j], ids[(j + 1) % ids.length], m); };
    const centre = (sec: V3[]) => sec.reduce((a, p) => add(a, p, 1 / sec.length), [0, 0, 0] as V3), S = sections.length;
    if (o.capStart) cap(rows[0], norm(add(centre(sections[0]), centre(sections[1]), -1))); if (o.capEnd) cap(rows[S - 1], norm(add(centre(sections[S - 1]), centre(sections[S - 2]), -1)));
    return rows;
  }
  /** Round tube along points. */
  tube(path: V3[], r: number | ((k: number) => number), seg: number, s: Surface, cap = true) {
    let u: V3 = [0, 0, 0]; const secs: V3[][] = [];
    path.forEach((p, i) => {
      const t = norm(add(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)], -1)); if (i === 0) u = norm(cross(t, Math.abs(t[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0])); u = norm(add(u, t, -dot(u, t)));
      const v = cross(t, u), R = typeof r === 'number' ? r : r(i / (path.length - 1)); secs.push(Array.from({ length: seg }, (_, j) => { const a = j / seg * Math.PI * 2; return add(add(p, u, Math.cos(a) * R), v, Math.sin(a) * R); }));
    });
    return this.loft(secs, s, { capStart: cap, capEnd: cap });
  }
  /** Rounded box in a local frame (ex, ey, ez = unit axes), bevelled by r. */
  slab(c: V3, h: V3, r: number, s: Surface, f: { x?: V3; y?: V3; z?: V3; seg?: number } = {}) {
    const X = f.x ?? [1, 0, 0], Y = f.y ?? [0, 1, 0], Z = f.z ?? [0, 0, 1], cs = f.seg ?? 2, at = (x: number, y: number, z: number) => add(add(add(c, X, x), Y, y), Z, z);
    const loop = (inset: number, z: number) => { const pts: V3[] = []; for (let q = 0; q < 4; q++) { const sx = q === 0 || q === 3 ? 1 : -1, sy = q < 2 ? 1 : -1; for (let i = 0; i <= cs; i++) { const a = (q + i / cs) * Math.PI / 2; pts.push(at(sx * (h[0] - r) + Math.cos(a) * (r - inset), sy * (h[1] - r) + Math.sin(a) * (r - inset), z)); } } return pts; };
    const b = Math.min(r, h[2]) * 0.7; this.loft([loop(b, -h[2]), loop(b * 0.3, -h[2] + b * 0.3), loop(0, -h[2] + b), loop(0, h[2] - b), loop(b * 0.3, h[2] - b * 0.3), loop(b, h[2])], s, { capStart: true, capEnd: true });
  }

  mark() { return { v: this.count, i: new Map([...this.parts].map(([k, l]) => [k, l.length])) }; }
  /** Copies everything added since `m` to the other side of the x = 0 plane. */
  mirror(m: { v: number; i: Map<string, number> }, bone: (b: number) => number, rename?: (part: string) => string) {
    const end = this.count, d = end - m.v;
    for (let i = m.v; i < end; i++) {
      this.pos.push(-this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]); this.nor.push(-this.nor[i * 3], this.nor[i * 3 + 1], this.nor[i * 3 + 2]);
      this.rgb.push(this.rgb[i * 3], this.rgb[i * 3 + 1], this.rgb[i * 3 + 2]); this.mat.push(this.mat[i]); this.ao.push(this.ao[i]); this.skin.push(this.skin[i].map((v, k) => k % 2 ? v : bone(v)));
    }
    for (const [k, l] of [...this.parts]) { const from = m.i.get(k) ?? 0, to = l.length, dst = rename ? (this.part(rename(k)), this.idx) : l; for (let i = from; i < to; i += 3) dst.push(l[i] + d, l[i + 2] + d, l[i + 1] + d); }
  }

  /** Drops triangles whose corners all lie deeper than `depth` inside a field. */
  cull(part: string, inside: SDF, depth: number, from = 0) {
    const l = this.parts.get(part)!, P = this.pos, hid = (i: number) => inside(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]) < -depth, out = l.slice(0, from);
    for (let i = from; i < l.length; i += 3) if (!(hid(l[i]) && hid(l[i + 1]) && hid(l[i + 2]))) out.push(l[i], l[i + 1], l[i + 2]);
    l.length = 0; for (const v of out) l.push(v);
  }
  /** Multiplies the colours by occlusion sampled from the field along the normals. */
  bakeAO(f: SDF, strength = 0.6) {
    const D = [0.008, 0.022, 0.05, 0.1], WG = [0.2, 0.3, 0.3, 0.2];
    for (let i = 0; i < this.count; i++) {
      const k = this.ao[i]; if (k <= 0) continue; const p = i * 3, n = this.nor; let o = 0;
      for (let j = 0; j < 4; j++) o += WG[j] * clamp((D[j] - f(this.pos[p] + n[p] * D[j], this.pos[p + 1] + n[p + 1] * D[j], this.pos[p + 2] + n[p + 2] * D[j])) / D[j], 0, 1.2);
      const a = 1 - clamp(o, 0, 1) * strength * k; this.rgb[p] *= a; this.rgb[p + 1] *= a * (0.985 + 0.015 * a); this.rgb[p + 2] *= a * (0.97 + 0.03 * a);
    }
  }

  /** One vertex buffer; the parts become index ranges in the given order. */
  build(order: string[]): { geometry: THREE.BufferGeometry; ranges: Record<string, { start: number; count: number }> } {
    const used = new Int32Array(this.count).fill(-1), index: number[] = [], ranges: Record<string, { start: number; count: number }> = {}; let n = 0; const keep: number[] = [];
    for (const name of order) { const l = this.parts.get(name) ?? [], start = index.length; for (const i of l) { if (used[i] < 0) { used[i] = n++; keep.push(i); } index.push(used[i]); } ranges[name] = { start, count: index.length - start }; }
    const pos = new Float32Array(n * 3), nor = new Int16Array(n * 4), rgb = new Float32Array(n * 3), mat = new Uint8Array(n * 4), si = new Uint8Array(n * 4), sw = new Float32Array(n * 4);
    keep.forEach((s, d) => {
      const l = Math.hypot(this.nor[s * 3], this.nor[s * 3 + 1], this.nor[s * 3 + 2]) || 1;
      for (let k = 0; k < 3; k++) { pos[d * 3 + k] = this.pos[s * 3 + k]; nor[d * 4 + k] = Math.round(this.nor[s * 3 + k] / l * 32767); rgb[d * 3 + k] = this.rgb[s * 3 + k]; }
      mat[d * 4] = this.mat[s];
      const w = this.skin[s], best: [number, number][] = []; for (let k = 0; k < w.length; k += 2) if (w[k + 1] > 1e-3) { const e = best.find((x) => x[0] === w[k]); if (e) e[1] += w[k + 1]; else best.push([w[k], w[k + 1]]); }
      best.sort((a, b) => b[1] - a[1]); best.length = Math.min(best.length, 4); const sum = best.reduce((a, b) => a + b[1], 0) || 1; best.forEach(([b, v], k) => { si[d * 4 + k] = b; sw[d * 4 + k] = v / sum; });
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    g.setAttribute('aMat', new THREE.BufferAttribute(mat, 4, false)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); g.setIndex(n < 65536 ? new THREE.BufferAttribute(new Uint16Array(index), 1) : new THREE.BufferAttribute(new Uint32Array(index), 1));
    void col; return { geometry: g, ranges };
  }
}

const EPS = 0.0011;
export function grad(f: SDF, p: V3): [number, number, number] {
  const [x, y, z] = p; return norm([f(x + EPS, y, z) - f(x - EPS, y, z), f(x, y + EPS, z) - f(x, y - EPS, z), f(x, y, z + EPS) - f(x, y, z - EPS)]);
}
/** Rings with a common axis direction, spread between two axis points. */
export function rings(from: V3, to: V3, count: number, u: V3, ease: (k: number) => number = (k) => k): Ring[] {
  const n = norm(add(to, from, -1)); return Array.from({ length: count }, (_, i) => ({ o: add(from, add(to, from, -1), ease(i / (count - 1))), n, u }));
}
/** Rings fanning out from one origin: elevation from e0 to e1 (radians, +-PI/2 = pole). */
export function fan(o: V3, n: V3, u: V3, e0: number, e1: number, count: number, ease: (k: number) => number = (k) => k): Ring[] {
  return Array.from({ length: count }, (_, i) => ({ o, n, u, elev: e0 + (e1 - e0) * ease(i / (count - 1)) }));
}
