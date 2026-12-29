/** Solid parts for bridges, rails and stairs. Vertices carry a kind and their own colour, see `structure-material.ts`. */
import { Mesh } from './mesh';

/** first info byte of the structure material */
export const enum Kd { Paint /* painted steel */, Concrete, Cable, Baluster /* railing infill, holes cut in the shader */, Steel /* bare, worn bright */, Rail /* rail set in the street: head and groove */, Timber, Stone, Joint, Mesh /* fine wire infill */ }
export type V3 = [number, number, number];
export const rgb = (hex: number): V3 => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Solid extends Mesh {
  private info: number[] = [0, 200, 200, 200];
  pen(kind: Kd, color: number | V3) { const c = typeof color === 'number' ? rgb(color) : color; this.info = [kind, ...c]; return this; }
  /** flat quad, counter-clockwise from outside; uv in metres */
  q(a: V3, b: V3, c: V3, d: V3, uv?: number[]) { const u = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), v = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]); this.face([...a, ...b, ...c, ...d], this.info, uv ?? [0, 0, u, 0, u, v, 0, v]); }
  /** beam with a rectangular section from a to b; `w` across (horizontal), `h` along up */
  beam(a: V3, b: V3, w: number, h: number, up: V3 = [0, 1, 0], caps = true) {
    const d = unit(sub(b, a)); let s = cross(d, up); if (len(s) < 1e-3) s = cross(d, [1, 0, 0]); s = unit(s); const u = unit(cross(s, d)), P = (p: V3, i: number, j: number): V3 => [p[0] + s[0] * i * w / 2 + u[0] * j * h / 2, p[1] + s[1] * i * w / 2 + u[1] * j * h / 2, p[2] + s[2] * i * w / 2 + u[2] * j * h / 2];
    // order chosen so that every face looks outwards: s is to the right of d when up is up
    this.q(P(a, 1, 1), P(b, 1, 1), P(b, -1, 1), P(a, -1, 1)); this.q(P(a, -1, -1), P(b, -1, -1), P(b, 1, -1), P(a, 1, -1)); this.q(P(a, 1, -1), P(b, 1, -1), P(b, 1, 1), P(a, 1, 1)); this.q(P(a, -1, 1), P(b, -1, 1), P(b, -1, -1), P(a, -1, -1));
    if (caps) { this.q(P(a, -1, -1), P(a, 1, -1), P(a, 1, 1), P(a, -1, 1)); this.q(P(b, 1, -1), P(b, -1, -1), P(b, -1, 1), P(b, 1, 1)); }
  }
  /** vertical box with a base centre, half sizes along (tx,tz) and across it, optional taper at the top */
  post(x: number, y0: number, y1: number, z: number, tx: number, tz: number, hl: number, hw: number, top = 1, top2 = top) {
    const nx = -tz, nz = tx, P = (i: number, j: number, y: number, k: number, m: number): V3 => [x + tx * i * hl * k + nx * j * hw * m, y, z + tz * i * hl * k + nz * j * hw * m], C = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const [a, b] = C[i], [c, d] = C[(i + 1) % 4], w = Math.hypot((a - c) * hl, (b - d) * hw), h = y1 - y0; this.q(P(a, b, y0, 1, 1), P(c, d, y0, 1, 1), P(c, d, y1, top, top2), P(a, b, y1, top, top2), [0, y0, w, y0, w, y0 + h, 0, y0 + h]); }
    this.q(P(1, 1, y1, top, top2), P(1, -1, y1, top, top2), P(-1, -1, y1, top, top2), P(-1, 1, y1, top, top2));
  }
  /** round column or tube along a polyline, smooth normals */
  tube(pts: V3[], r: number, sides = 8, r1 = r) {
    let ref: V3 = [0, 1, 0]; const n = pts.length, ring: number[] = []; let acc = 0;
    for (let i = 0; i < n; i++) {
      const d = unit(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])); if (Math.abs(d[0] * ref[0] + d[1] * ref[1] + d[2] * ref[2]) > 0.95) ref = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; const s = unit(cross(d, ref)), u = cross(s, d), R = r + ((r1 - r) * i) / Math.max(1, n - 1); if (i) acc += len(sub(pts[i], pts[i - 1]));
      for (let k = 0; k <= sides; k++) { const a = (k / sides) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), N: V3 = [s[0] * c + u[0] * q, s[1] * c + u[1] * q, s[2] * c + u[2] * q]; const id = this.vert(pts[i][0] + N[0] * R, pts[i][1] + N[1] * R, pts[i][2] + N[2] * R, N[0], N[1], N[2], this.info[0], this.info[1], this.info[2], this.info[3], acc, (k / sides) * R * 6.283); if (!k) ring.push(id); }
      if (i) for (let k = 0; k < sides; k++) { const a = ring[i - 1] + k, b = ring[i] + k; this.tri(a, b, b + 1); this.tri(a, b + 1, a + 1); }
    }
  }
}
/** centreline with arc length, heading and the offset direction to the left at every station */
export interface Station { s: number; x: number; y: number; z: number; tx: number; tz: number; lx: number; lz: number }
export function stations(p: ArrayLike<number>, ox: number, oz: number, step: number, extra: number[] = []): Station[] {
  const n = p.length / 3, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 2] - p[i * 3 - 1])); const L = cum[n - 1]; if (!(L > 0.05)) return [];
  const S = new Set<number>([0, L]); for (const c of cum) S.add(c); const k = Math.max(1, Math.round(L / step)); for (let i = 1; i < k; i++) S.add((L * i) / k); for (const e of extra) if (e > 0 && e < L) S.add(e);
  const ss = [...S].sort((a, b) => a - b).filter((s, i, a) => !i || s - a[i - 1] > 0.02 || s === L), dir = (i: number): [number, number] => { const dx = p[i * 3 + 3] - p[i * 3], dz = p[i * 3 + 5] - p[i * 3 + 2], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; }; let i = 0; const o: Station[] = [];
  for (const s of ss) {
    while (i < n - 2 && cum[i + 1] < s - 1e-6) i++; while (i < n - 2 && cum[i + 1] - cum[i] < 1e-6) i++; const l = cum[i + 1] - cum[i] || 1e-6, t = Math.min(1, Math.max(0, (s - cum[i]) / l)), [ax, az] = dir(i); let tx = ax, tz = az, k = 1;
    if (t > 1 - 1e-6 && i < n - 2) { const [bx, bz] = dir(i + 1), m = Math.hypot(ax + bx, az + bz); if (m > 0.3) { tx = (ax + bx) / m; tz = (az + bz) / m; k = Math.min(1.6, 1 / (tx * ax + tz * az)); } }
    o.push({ s, x: p[i * 3] + (p[i * 3 + 3] - p[i * 3]) * t - ox, y: p[i * 3 + 1] + (p[i * 3 + 4] - p[i * 3 + 1]) * t, z: p[i * 3 + 2] + (p[i * 3 + 5] - p[i * 3 + 2]) * t - oz, tx, tz, lx: tz * k, lz: -tx * k });
  }
  return o;
}
