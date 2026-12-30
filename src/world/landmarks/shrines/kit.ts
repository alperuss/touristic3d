/**
 * Geometry kit for places of worship and hero landmarks. A Builder collects one big vertex-coloured mesh for the shared
 * material in mat.ts. Local frame of every wall-like piece: x to the right as seen from outside, y up, +z towards the viewer.
 */
import { Box3, BufferAttribute, BufferGeometry, InterleavedBuffer, InterleavedBufferAttribute, Sphere, Vector3 } from 'three';
import earcut from 'earcut';
import { K } from './kinds';

export { K } from './kinds';
export type P2 = [number, number];
export type P3 = [number, number, number];
export const PI = Math.PI, TAU = Math.PI * 2;
const lin = (v: number) => { const c = (v & 255) / 255; return c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }, enc = (c: number) => Math.round(Math.min(1, Math.max(0, c < 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)) * 255), hexOf = (r: number, g: number, b: number) => (enc(r) << 16) | (enc(g) << 8) | enc(b);

export type Arch = 'flat' | 'round' | 'segment' | 'pointed' | 'horse' | 'ogee' | 'persian' | 'trefoil' | 'multi' | 'circle';
export type Fill = 'glass' | 'stained' | 'lattice' | 'door' | 'dark' | 'blind' | 'none';
/** An opening in a wall: x of its centre, y of its foot, total size w x h including the arch. */
export interface Op {
  x: number; y: number; w: number; h: number; arch?: Arch; /** height of the arch part */ rise?: number; depth?: number; fill?: Fill;
  /** moulded frame: width, projection, colour and kind */ frame?: number; frameOut?: number; frameCol?: number; frameK?: K;
  /** stepped portal */ orders?: number; orderW?: number; orderD?: number; /** number of tracery lights */ lights?: number; /** colour of the infill */ col?: number; sill?: boolean; bars?: boolean; noFar?: boolean; reveal?: number;
}

const bez = (a: P2, b: P2, c: P2, d: P2, n: number, out: P2[], first = false) => {
  for (let i = first ? 0 : 1; i <= n; i++) { const t = i / n, u = 1 - t, k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t; out.push([a[0] * k0 + b[0] * k1 + c[0] * k2 + d[0] * k3, a[1] * k0 + b[1] * k1 + c[1] * k2 + d[1] * k3]); }
};
export const archRise = (arch: Arch, w: number) => ({ flat: 0, round: w / 2, segment: w * 0.2, pointed: w * 0.8, horse: w * 0.78, ogee: w * 0.85, persian: w * 0.62, trefoil: w * 0.75, multi: w * 0.6, circle: w }[arch]);
/** Half outline from the right springing over the crown to the left one. */
export function archCurve(arch: Arch, w: number, rise: number, n: number): P2[] {
  const o: P2[] = [], h = w / 2;
  if (arch === 'flat' || rise <= 0) return [[h, 0], [-h, 0]];
  const half: P2[] = [];
  if (arch === 'round' || arch === 'circle') { for (let i = 0; i <= n; i++) { const a = (i / n) * PI; o.push([Math.cos(a) * h, Math.sin(a) * rise]); } return o; }
  if (arch === 'segment') { const R = (h * h + rise * rise) / (2 * rise), a0 = Math.asin(Math.min(1, h / R)); for (let i = 0; i <= n; i++) { const a = a0 - (i / n) * 2 * a0; o.push([Math.sin(a) * R, Math.cos(a) * R - (R - rise)]); } return o; }
  if (arch === 'horse') { const al = 0.52, c = h * Math.sin(al), k = rise / (h + c), hw = h; for (let i = 0; i <= n; i++) { const a = -al + (i / n) * (PI + 2 * al); o.push([Math.cos(a) * hw, (Math.sin(a) * h + c) * k]); } return o; }
  const m = Math.max(2, Math.ceil(n / 2));
  if (arch === 'pointed') { // two arcs through the springing, tangent vertical, meeting at the crown
    const R = (h * h + rise * rise) / (2 * h), a1 = Math.asin(Math.min(1, rise / R)), a = rise > R ? PI - a1 : a1; for (let i = 0; i <= m; i++) { const t = (i / m) * a; half.push([h - R + Math.cos(t) * R, Math.sin(t) * R]); }
  } else if (arch === 'ogee') bez([h, 0], [h, rise * 0.62], [h * 0.18, rise * 0.6], [0, rise], m, half, true);
  else if (arch === 'persian') bez([h, 0], [h, rise * 0.7], [h * 0.52, rise * 0.76], [0, rise], m, half, true);
  else { const L = arch === 'trefoil' ? 3 : 9, q = arch === 'trefoil' ? 10 : 5, all: P2[] = []; for (let i = 0; i <= L * q; i++) { const a = (i / (L * q)) * PI, s = Math.abs(Math.sin((i / q) * PI)), r = (arch === 'trefoil' ? 0.78 : 0.88) + (arch === 'trefoil' ? 0.24 : 0.12) * s; all.push([Math.cos(a) * h * (i === 0 || i === L * q ? 1 : r), Math.sin(a) * rise * r]); } return all; }
  half[half.length - 1][0] = 0; o.push(...half); for (let i = half.length - 2; i >= 0; i--) o.push([-half[i][0], half[i][1]]); return o;
}
/** Outline of an opening relative to (x, y): right foot, up, over the arch, down to the left foot (counter-clockwise). */
export function opOutline(op: Op, n: number): P2[] {
  const arch = op.arch ?? 'flat', w = op.w;
  if (arch === 'circle') { const o: P2[] = [], m = Math.max(8, n * 2); for (let i = 0; i < m; i++) { const a = -PI / 2 + (i / m) * TAU; o.push([Math.cos(a) * w / 2, w / 2 + Math.sin(a) * w / 2]); } return o; }
  const rise = Math.min(op.h, op.rise ?? archRise(arch, w)), hs = op.h - rise, c = archCurve(arch, w, rise, n), o: P2[] = [], foot = arch === 'horse' ? c[0][0] : w / 2;
  if (hs > 1e-4) o.push([foot, 0]); for (const p of c) o.push([p[0], p[1] + hs]); if (hs > 1e-4) o.push([-foot, 0]); return o;
}
/** parallel outline at distance d outside; the feet stay on the ground line unless closed */
export function offsetLine(p: P2[], d: number, closed = false): P2[] {
  const n = p.length, o: P2[] = [];
  for (let i = 0; i < n; i++) {
    const a = p[closed ? (i + n - 1) % n : Math.max(0, i - 1)], b = p[i], c = p[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    let ax = b[0] - a[0], ay = b[1] - a[1], cx = c[0] - b[0], cy = c[1] - b[1]; const la = Math.hypot(ax, ay), lc = Math.hypot(cx, cy);
    if (la > 1e-9) { ax /= la; ay /= la; } if (lc > 1e-9) { cx /= lc; cy /= lc; } if (la < 1e-9) { ax = cx; ay = cy; } if (lc < 1e-9) { cx = ax; cy = ay; }
    let nx = ay + cy, ny = -(ax + cx); const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; const k = 1 / Math.max(0.35, nx * ay - ny * ax);
    o.push([b[0] + nx * d * k, b[1] + ny * d * k]);
  }
  return o;
}

export interface LatheOpt { /** polygon with facets; radii are then apothems */ flat?: boolean; a0?: number; a1?: number; /** metres of u per radian */ u?: number; ao?: number; /** radius factor by angle and v 0..1 (ribs, gadroons) */ mod?: (a: number, t: number) => number; crease?: number }

export class Builder {
  readonly pos: number[] = []; readonly nor: number[] = []; readonly uv: number[] = []; readonly rgb: number[] = []; readonly am: number[] = []; readonly idx: number[] = [];
  private m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; private nm = [1, 0, 0, 0, 1, 0, 0, 0, 1]; private flip = false;
  protected r = 1; protected g = 1; protected b = 1; protected k: K = K.Plaster; protected seed = 0.5; private inv = false;
  flood = 0.5; occ = 1; du = 0; dv = 0;
  constructor(readonly near: boolean) {}
  /** pick a tessellation */
  q(near: number, far: number) { return this.near ? near : far; }
  /** back to the origin after a failed build */
  reset() { this.m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]; this.nm = [1, 0, 0, 0, 1, 0, 0, 0, 1]; this.flip = this.inv = false; }
  get tris() { return this.idx.length / 3; }

  mat(k: K, hex: number, seed = 0.5): this { this.k = k; this.r = lin(hex >> 16); this.g = lin(hex >> 8); this.b = lin(hex); this.seed = seed; return this; }
  /** run f with another material and restore the old one */
  as(k: K, hex: number, f: () => void, seed = 0.5) { const o = [this.k, this.r, this.g, this.b, this.seed] as const; this.mat(k, hex, seed); f(); [this.k, this.r, this.g, this.b, this.seed] = o; }
  get cur() { return { k: this.k, hex: hexOf(this.r, this.g, this.b) }; }

  at(x: number, y: number, z: number, ry: number, f: () => void, s: number | P3 = 1, rx = 0, rz = 0) {
    const m = this.m, nm = this.nm, fl = this.flip, [sx, sy, sz] = typeof s === 'number' ? [s, s, s] : s;
    const c = Math.cos(ry), n = Math.sin(ry); let R = [c, 0, n, 0, 1, 0, -n, 0, c];
    const mul = (A: number[], B: number[]) => { const o = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) o.push(A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]); return o; };
    if (rx) { const a = Math.cos(rx), b = Math.sin(rx); R = mul(R, [1, 0, 0, 0, a, -b, 0, b, a]); } if (rz) { const a = Math.cos(rz), b = Math.sin(rz); R = mul(R, [a, -b, 0, b, a, 0, 0, 0, 1]); }
    const A = [m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]], B = mul(A, R).map((v, i) => v * [sx, sy, sz][i % 3]);
    this.m = [B[0], B[1], B[2], m[0] * x + m[1] * y + m[2] * z + m[3], B[3], B[4], B[5], m[4] * x + m[5] * y + m[6] * z + m[7], B[6], B[7], B[8], m[8] * x + m[9] * y + m[10] * z + m[11]];
    const co = [B[4] * B[8] - B[5] * B[7], B[5] * B[6] - B[3] * B[8], B[3] * B[7] - B[4] * B[6], B[2] * B[7] - B[1] * B[8], B[0] * B[8] - B[2] * B[6], B[1] * B[6] - B[0] * B[7], B[1] * B[5] - B[2] * B[4], B[2] * B[3] - B[0] * B[5], B[0] * B[4] - B[1] * B[3]];
    const det = B[0] * co[0] + B[1] * co[1] + B[2] * co[2]; this.flip = det < 0; this.nm = det < 0 ? co.map((v) => -v) : co;
    f(); this.m = m; this.nm = nm; this.flip = fl;
  }
  /** n copies around the vertical axis */
  around(n: number, r: number, f: (i: number, a: number) => void, a0 = 0) { for (let i = 0; i < n; i++) { const a = a0 + (i / n) * TAU; this.at(Math.sin(a) * r, 0, Math.cos(a) * r, a, () => f(i, a)); } }
  /** the four walls of a w (x) by d (z) box; local frame at the foot of each wall. 0 front (-z), 1 right (+x), 2 back, 3 left */
  sides(w: number, d: number, f: (side: number, len: number) => void, which = [0, 1, 2, 3]) { for (const s of which) { const a = [PI, PI / 2, 0, -PI / 2][s], r = s % 2 ? w / 2 : d / 2; this.at(Math.sin(a) * r, 0, Math.cos(a) * r, a, () => f(s, s % 2 ? d : w)); } }
  /** f for the original and for its mirror image in x */
  mirror(f: (s: 1 | -1) => void) { f(1); this.at(0, 0, 0, 0, () => f(-1), [-1, 1, 1]); }

  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, ao = 1): number {
    const m = this.m, q = this.nm; this.pos.push(m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]);
    const a = q[0] * nx + q[1] * ny + q[2] * nz, b = q[3] * nx + q[4] * ny + q[5] * nz, c = q[6] * nx + q[7] * ny + q[8] * nz, l = (Math.hypot(a, b, c) || 1) * (this.inv ? -1 : 1); this.nor.push(a / l, b / l, c / l);
    this.uv.push(u + this.du, v + this.dv); this.rgb.push(this.r, this.g, this.b); this.am.push(this.k / 255, this.flood, this.seed, ao * this.occ); return this.pos.length / 3 - 1;
  }
  /** everything built by f shows its inner side: niches, interiors of domes */
  inside(f: () => void) { this.inv = !this.inv; f(); this.inv = !this.inv; }
  tri(a: number, b: number, c: number) { if (this.flip !== this.inv) this.idx.push(a, c, b); else this.idx.push(a, b, c); }
  /** planar convex polygon, counter-clockwise from outside. u runs along the first edge, v is height for walls and slope length otherwise. */
  fan(p: P3[], ao: number | number[] = 1, u0 = 0, v0?: number) {
    const n = p.length; let nx = 0, ny = 0, nz = 0; for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]); }
    const l = Math.hypot(nx, ny, nz); if (l < 1e-9) return; nx /= l; ny /= l; nz /= l;
    let ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2]; if (Math.abs(ny) < 0.98) { ux = nz; uy = 0; uz = -nx; } const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
    const vx = ny * uz - nz * uy, vy = nz * ux - nx * uz, vz = nx * uy - ny * ux, o = p[0], b0 = v0 ?? (Math.abs(ny) < 0.3 ? o[1] : 0), base = this.pos.length / 3;
    for (let i = 0; i < n; i++) { const a = p[i], dx = a[0] - o[0], dy = a[1] - o[1], dz = a[2] - o[2]; this.vert(a[0], a[1], a[2], nx, ny, nz, u0 + dx * ux + dy * uy + dz * uz, b0 + dx * vx + dy * vy + dz * vz, typeof ao === 'number' ? ao : ao[i]); }
    for (let i = 1; i < n - 1; i++) this.tri(base, base + i, base + i + 1);
  }
  quad(a: P3, b: P3, c: P3, d: P3, ao: number | number[] = 1, u0 = 0, v0?: number) { this.fan([a, b, c, d], ao, u0, v0); }
  /** polygon with holes in the plane z, facing +z (or -z when back) */
  face(out: P2[], holes: P2[][] = [], z = 0, back = false, ao = 1) {
    const flat: number[] = [], hi: number[] = []; for (const p of out) flat.push(p[0], p[1]); for (const h of holes) { hi.push(flat.length / 2); for (const p of h) flat.push(p[0], p[1]); }
    const t = earcut(flat, hi.length ? hi : undefined), base = this.pos.length / 3; for (let i = 0; i < flat.length; i += 2) this.vert(flat[i], flat[i + 1], z, 0, 0, back ? -1 : 1, flat[i], flat[i + 1], ao);
    for (let i = 0; i < t.length; i += 3) { const [a, b, c] = [t[i], t[i + 1], t[i + 2]], s = (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]) - (flat[b * 2 + 1] - flat[a * 2 + 1]) * (flat[c * 2] - flat[a * 2]); if ((s > 0) !== back) this.tri(base + a, base + b, base + c); else this.tri(base + a, base + c, base + b); }
  }
  /** strip along a 2D line between two depths, normal on the left (into an opening) or right */
  reveal(p: P2[], z0: number, z1: number, right = false, ao1 = 0.72, closed = false) {
    const n = p.length, e = closed ? n : n - 1;
    const nn = (i: number): P2 => { const a = p[i % n], b = p[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
    for (let i = 0; i < e; i++) {
      const a = p[i], b = p[(i + 1) % n], N = nn(i), P = i || closed ? nn((i + n - 1) % n) : N, Q = i + 1 < e || closed ? nn((i + 1) % n) : N, s = right ? -1 : 1;
      const mix = (M: P2): P2 => (M[0] * N[0] + M[1] * N[1] > 0.75 ? [M[0] + N[0], M[1] + N[1]] : N), na = mix(P), nb = mix(Q), L = Math.hypot(b[0] - a[0], b[1] - a[1]), v = Math.abs(N[1]) < 0.7;
      const i0 = this.vert(a[0], a[1], z0, na[0] * s, na[1] * s, 0, v ? 0 : a[0], v ? a[1] : 0), i1 = this.vert(b[0], b[1], z0, nb[0] * s, nb[1] * s, 0, v ? 0 : a[0] + L, v ? b[1] : 0);
      const i2 = this.vert(b[0], b[1], z1, nb[0] * s, nb[1] * s, 0, v ? z0 - z1 : a[0] + L, v ? b[1] : z0 - z1, ao1), i3 = this.vert(a[0], a[1], z1, na[0] * s, na[1] * s, 0, v ? z0 - z1 : a[0], v ? a[1] : z0 - z1, ao1);
      if (right === z0 > z1) { this.tri(i0, i2, i1); this.tri(i0, i3, i2); } else { this.tri(i0, i1, i2); this.tri(i0, i2, i3); }
    }
  }
  /** raised band between two parallel outlines */
  band(a: P2[], b: P2[], z: number, closed = false) { const n = a.length, e = closed ? n : n - 1; for (let i = 0; i < e; i++) { const j = (i + 1) % n; const p = [a[i], b[i], b[j], a[j]].map((q) => [q[0], q[1], z] as P3); this.fan(p); } }
  /** ribbon with a front and two flanks: mullions, tracery, mouldings lying on a wall */
  stroke(p: P2[], w: number, z0: number, z1: number, closed = false) { const a = offsetLine(p, w / 2, closed), b = offsetLine(p, -w / 2, closed); this.band(b, a, z1, closed); this.reveal(a, z1, z0, true, 0.8, closed); this.reveal(b, z1, z0, false, 0.8, closed); }

  /** fills an opening whose outline has been cut out of the wall (near) or lays it on the wall (far) */
  protected opening(op: Op, z = 0) {
    const fill = op.fill ?? 'glass', depth = op.depth ?? 0.28, K0 = this.k, C = [this.r, this.g, this.b, this.seed] as const, sd = (Math.abs(Math.sin(op.x * 12.9 + op.y * 78.2 + this.pos.length)) * 43.7) % 1;
    const infill = (o: P2[], zz: number) => { if (fill === 'none') return; const c = this.cur.hex; const [k, h] = ({ glass: [K.Glass, 0xffffff], stained: [K.Stained, 0xffffff], lattice: [K.Lattice, op.col ?? 0xe6dfd0], door: [K.Door, op.col ?? 0x5b3a24], dark: [K.Dark, op.col ?? 0x1c130d], blind: [K0, op.col ?? c] } as Record<string, [K, number]>)[fill]; this.as(k, h, () => this.face(o, [], zz, false, fill === 'blind' ? Math.max(0.5, 0.94 - depth * 0.34) : 0.95), sd); };
    this.at(op.x, op.y, z, 0, () => {
      const closed = op.arch === 'circle';
      if (!this.near) { if (fill === 'none') { if (depth) this.reveal(opOutline(op, 6), 0, -depth, false, 0.62, closed); } else if (!op.noFar) { const o = opOutline(op, 4); if (op.frame && op.w > 1.2) { const f = () => this.face(offsetLine(o, op.frame!, closed), [], 0.05); if (op.frameCol !== undefined || op.frameK !== undefined) this.as(op.frameK ?? K0, op.frameCol ?? this.cur.hex, f); else f(); } infill(o, 0.1); } return; }
      const n = Math.max(6, Math.min(20, Math.round(op.w * 5))) , o = opOutline(op, n); let zf = 0;
      if (op.orders) { const W = op.orderW ?? 0.18, D = op.orderD ?? 0.2; for (let i = op.orders; i >= 1; i--) { const a = offsetLine(o, i * W, closed), c = offsetLine(o, (i - 1) * W, closed); const zz = -(op.orders - i) * D; this.reveal(a, zz, zz - D, false, 0.85, closed); this.band(c, a, zz - D, closed); if (!closed) for (const s of [1, -1]) this.at(s * (op.w / 2 + (i - 0.5) * W), 0, zz - D + W * 0.42, 0, () => this.colonnette(W * 0.36, op.h - (op.rise ?? archRise(op.arch ?? 'flat', op.w)))); } zf = -op.orders * D; }
      if (op.frame) { const t = op.frame, out = op.frameOut ?? 0.06, ob = op.orders ? offsetLine(o, op.orders * (op.orderW ?? 0.18), closed) : o, a = offsetLine(ob, t, closed), f = () => { this.band(ob, a, out, closed); this.reveal(a, out, 0, true, 0.7, closed); this.reveal(ob, out, 0, false, 1, closed); }; if (op.frameCol !== undefined || op.frameK !== undefined) this.as(op.frameK ?? K0, op.frameCol ?? this.cur.hex, f); else f(); }
      this.reveal(o, zf, zf - depth, false, Math.max(0.42, 0.72 - depth * 0.2), closed);
      if (!closed && op.y > 0.01) { this.quad([o[o.length - 1][0], 0, zf], [o[0][0], 0, zf], [o[0][0], 0, zf - depth], [o[o.length - 1][0], 0, zf - depth], [1, 1, 0.7, 0.7]); if (op.sill !== false && op.w > 0.5) this.box(0, -0.1, 0.03, op.w + 0.24, 0.1, 0.16); }
      infill(o, zf - depth);
      if (op.lights && op.lights > 0) this.tracery(op, zf - depth);
      else if (op.bars && fill !== 'none') this.as(K.Timber, op.frameCol ?? 0xdad4c6, () => { const nx = Math.max(1, Math.round(op.w / 0.55)), ny = Math.max(2, Math.round(op.h / 0.7)), rise = op.rise ?? archRise(op.arch ?? 'flat', op.w), hs = op.h - rise; this.stroke(offsetLine(o, -0.045), 0.09, zf - depth, zf - depth + 0.06); for (let i = 1; i < nx; i++) { const x = -op.w / 2 + (op.w * i) / nx, t = Math.abs(x) / (op.w / 2); this.stroke([[x, 0], [x, hs + rise * Math.sqrt(Math.max(0, 1 - t * t)) * 0.97]], 0.045, zf - depth, zf - depth + 0.045); } for (let i = 1; i < ny; i++) { const y = (op.h * i) / ny; if (y > hs + rise * 0.6) break; this.stroke([[op.w / 2, y], [-op.w / 2, y]], 0.045, zf - depth, zf - depth + 0.045); } });
    });
    this.k = K0; [this.r, this.g, this.b, this.seed] = C;
  }
  /** window or panel laid on an existing surface: raised frame, infill a finger in front of the wall */
  applied(op: Op, z = 0) {
    const n = this.near ? Math.max(6, Math.min(18, Math.round(op.w * 5))) : 4, o = opOutline(op, n), out = op.frameOut ?? 0.1, closed = op.arch === 'circle', c = this.cur, fill = op.fill ?? 'glass', sd = (Math.abs(Math.sin(this.pos.length * 0.37 + op.x)) * 43.7) % 1;
    this.at(op.x, op.y, z, 0, () => { const [k, h] = ({ glass: [K.Glass, 0xffffff], stained: [K.Stained, 0xffffff], lattice: [K.Lattice, op.col ?? 0xe6dfd0], door: [K.Door, op.col ?? 0x5b3a24], dark: [K.Dark, op.col ?? 0x1c130d], blind: [c.k, op.col ?? c.hex], none: [c.k, c.hex] } as Record<string, [K, number]>)[fill]; this.as(k, h, () => this.face(o, [], this.near ? 0.02 : 0.08, false, 0.92), sd);
      if (this.near && op.frame) { const a = offsetLine(o, op.frame, closed); this.as(op.frameK ?? c.k, op.frameCol ?? c.hex, () => { this.band(o, a, out, closed); this.reveal(a, out, 0, true, 0.7, closed); this.reveal(o, out, 0.02, false, 0.7, closed); if (!closed && op.y > 0.01) this.box(0, -0.1, out * 0.6, op.w + op.frame! * 2 + 0.1, 0.1, out * 1.4); }); } });
  }
  /** stone mullions, lancet heads and foiled circles */
  private tracery(op: Op, z: number) {
    const n = op.lights!, w = op.w, rise = op.rise ?? archRise(op.arch ?? 'pointed', w), hs = op.h - rise, lw = w / n, t = Math.min(0.14, w * 0.055), z1 = z + 0.16, head = Math.min(lw * 0.95, rise), y0 = hs - (n > 2 ? lw * 0.4 : lw * 0.15);
    this.stroke(offsetLine(opOutline(op, 14), -t * 0.5), t, z, z1);
    for (let i = 1; i < n; i++) this.stroke([[-w / 2 + i * lw, 0], [-w / 2 + i * lw, y0]], t, z, z1);
    for (let i = 0; i < n; i++) { const c = archCurve('pointed', lw, head, 8).map(([x, y]) => [x - w / 2 + (i + 0.5) * lw, y + y0] as P2); this.stroke(c, t * 0.85, z, z1 - 0.02); }
    const ring = (x: number, y: number, r: number, foils: number) => { const c: P2[] = []; for (let i = 0; i < 20; i++) c.push([x + Math.cos((i / 20) * TAU) * r, y + Math.sin((i / 20) * TAU) * r]); this.stroke(c, t * 0.85, z, z1 - 0.01, true); if (r > 0.28) { const q: P2[] = []; for (let i = 0; i < foils * 6; i++) { const a = (i / (foils * 6)) * TAU + PI / 2, f = r * (0.56 + 0.32 * Math.abs(Math.sin((a - PI / 2) * foils / 2))); q.push([x + Math.cos(a) * f, y + Math.sin(a) * f]); } this.stroke(q, t * 0.5, z, z1 - 0.05, true); } };
    if (n === 2) ring(0, y0 + head + rise * 0.18, Math.min(w * 0.2, rise * 0.24), 4);
    else if (n === 3) { ring(-lw * 0.52, y0 + head + lw * 0.2, lw * 0.34, 4); ring(lw * 0.52, y0 + head + lw * 0.2, lw * 0.34, 4); ring(0, y0 + head + lw * 0.95, lw * 0.36, 4); }
    else if (n >= 4) { const h2 = head + lw * 0.5; for (const s of [-1, 1]) { const c = archCurve('pointed', w / 2, w * 0.42, 10).map(([x, y]) => [x + s * w / 4, y + y0 + lw * 0.2] as P2); this.stroke(c, t, z, z1); ring(s * w / 4, y0 + h2 + lw * 0.05, lw * 0.36, 4); } ring(0, hs + rise * 0.58, w * 0.16, 6); }
  }
  /** wheel window of radius r with n spokes, at the local origin */
  rose(r: number, n: number, z: number, depth = 0.45) {
    const c = (R: number, m = 40): P2[] => Array.from({ length: m }, (_, i) => [Math.cos((i / m) * TAU) * R, Math.sin((i / m) * TAU) * R]);
    if (!this.near) { this.as(K.Stained, 0xffffff, () => this.face(c(r, 12), [], z + 0.12)); this.stroke(c(r, 12), r * 0.08, z, z + 0.16, true); return; }
    const z0 = z - depth, z1 = z0 + 0.2, t = Math.max(0.08, r * 0.028);
    this.as(K.Stained, 0xffffff, () => this.face(c(r), [], z0, false, 0.95), 0.37); this.stroke(c(r * 0.985), t * 1.6, z0, z1 + 0.06, true); this.stroke(c(r * 0.24, 24), t * 1.3, z0, z1, true); this.stroke(c(r * 0.62, 40), t, z0, z1 - 0.02, true);
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU, u: P2 = [Math.cos(a), Math.sin(a)]; this.stroke([[u[0] * r * 0.24, u[1] * r * 0.24], [u[0] * r * 0.62, u[1] * r * 0.62]], t, z0, z1); }
    for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU, u: P2 = [Math.cos(a), Math.sin(a)]; this.stroke([[u[0] * r * 0.62, u[1] * r * 0.62], [u[0] * r * 0.8, u[1] * r * 0.8]], t * 0.8, z0, z1); const b = a + PI / (n * 2), q = r * Math.sin(PI / (n * 2)) * 0.88; this.stroke(c(q * 0.92, 10).map(([x, y]) => [x + Math.cos(b) * r * 0.86, y + Math.sin(b) * r * 0.86]), t * 0.75, z0, z1 - 0.03, true); }
    for (let i = 0; i < n; i++) { const b = ((i + 0.5) / n) * TAU, q = r * 0.5 * Math.sin(PI / n) * 0.9; this.stroke(archCurve('round', q * 2, q, 6).map(([x, y]) => { const R = r * 0.62 - q * 1.15 + y; return [Math.cos(b) * R + Math.sin(b) * x, Math.sin(b) * R - Math.cos(b) * x] as P2; }), t * 0.7, z0, z1 - 0.04); }
  }

  /**
   * Wall in the plane z=0, centred on x, from y=0 to h, with openings. `top` = extra outline points from the right top corner to
   * the left one (gables). `back` = thickness: adds the rear face (free-standing arcades, bell walls). Openings with y <= 0 and
   * all 'none' ones at the foot are cut from the lower edge.
   */
  wall(w: number, h: number, ops: Op[] = [], o: { top?: P2[]; back?: number; ao0?: number } = {}) {
    const n = (p: Op) => (this.near ? Math.max(6, Math.min(20, Math.round(p.w * 5))) : 6), cut = (p: Op) => { let l = opOutline(p, n(p)); if (p.orders && this.near) l = offsetLine(l, p.orders * (p.orderW ?? 0.18), p.arch === 'circle'); return l; };
    const real = ops.filter((p) => this.near || p.fill === 'none'), foot = real.filter((p) => p.y <= 1e-3).sort((a, b) => a.x - b.x), holes = real.filter((p) => p.y > 1e-3).map((p) => cut(p).map(([x, y]) => [x + p.x, y + p.y] as P2));
    const out: P2[] = [[-w / 2, 0]]; for (const p of foot) { const l = cut(p); for (let i = l.length - 1; i >= 0; i--) out.push([l[i][0] + p.x, Math.max(0, l[i][1] + p.y)]); }
    out.push([w / 2, 0], [w / 2, h]); if (o.top) out.push(...o.top); out.push([-w / 2, h]);
    const cl = out.filter((p, i) => { const q = out[(i + 1) % out.length]; return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 1e-5; });
    this.face(cl, holes); if (o.back) { this.face(cl, holes, -o.back, true); }
    for (const p of ops) this.opening(o.back ? { ...p, depth: p.fill === 'none' ? o.back : p.depth, sill: p.fill === 'none' ? false : p.sill } : p);
  }

  /** closed loft: walks a plan outline (outside on the right hand side) with a profile of [outwards, y] pairs from bottom to top */
  mould(path: P2[], closed: boolean, prof: P2[], o: { ao?: number[]; smooth?: boolean } = {}) {
    const n = path.length, e = closed ? n : n - 1, nor = (i: number): P2 => { const a = path[(i + n) % n], b = path[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
    const mit: P2[] = path.map((_, i) => { const a = !closed && i === 0 ? nor(0) : nor(i - 1), b = !closed && i === n - 1 ? nor(n - 2) : nor(i), x = a[0] + b[0], z = a[1] + b[1], k = 2 / Math.max(0.3, x * x + z * z); return [x * k, z * k]; });
    const v = [prof[0][1]]; for (let j = 1; j < prof.length; j++) v.push(v[j - 1] + Math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1])); let u = 0;
    for (let i = 0; i < e; i++) {
      const a = path[i], b = path[(i + 1) % n], ma = mit[i], mb = mit[(i + 1) % n], N = nor(i), L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-6) continue; const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
      for (let j = 0; j < prof.length - 1; j++) {
        const [o0, y0] = prof[j], [o1, y1] = prof[j + 1], l = Math.hypot(o1 - o0, y1 - y0); if (l < 1e-6) continue; const k = (y1 - y0) / l, ny = -(o1 - o0) / l, ao0 = o.ao?.[j] ?? 1, ao1 = o.ao?.[j + 1] ?? 1;
        const P = (q: P2, m: P2, off: number): P2 => [q[0] + m[0] * off, q[1] + m[1] * off], U = (p: P2) => u + (p[0] - a[0]) * dx + (p[1] - a[1]) * dz, p0 = P(a, ma, o0), p1 = P(b, mb, o0), p2 = P(b, mb, o1), p3 = P(a, ma, o1);
        const i0 = this.vert(p0[0], y0, p0[1], N[0] * k, ny, N[1] * k, U(p0), v[j], ao0), i1 = this.vert(p1[0], y0, p1[1], N[0] * k, ny, N[1] * k, U(p1), v[j], ao0), i2 = this.vert(p2[0], y1, p2[1], N[0] * k, ny, N[1] * k, U(p2), v[j + 1], ao1), i3 = this.vert(p3[0], y1, p3[1], N[0] * k, ny, N[1] * k, U(p3), v[j + 1], ao1); this.tri(i0, i1, i2); this.tri(i0, i2, i3);
      }
      u += L;
    }
  }
  /** horizontal polygon facing up (or down); path oriented like mould() */
  slab(path: P2[], y: number, down = false, ao = 1, holes: P2[][] = []) { this.at(0, y, 0, 0, () => this.face(path.map(([x, z]) => [x, -z] as P2), holes.map((h) => h.map(([x, z]) => [x, -z] as P2)), 0, down, ao), 1, -PI / 2); }
  prism(path: P2[], y0: number, y1: number, o: { cap?: boolean; bottom?: boolean; bevel?: number; ao0?: number } = {}) {
    const b = this.near ? o.bevel ?? 0 : 0; this.mould(path, true, b ? [[0, y0], [0, y1 - b], [-b, y1]] : [[0, y0], [0, y1]], { ao: b ? [o.ao0 ?? 1, 1, 1] : [o.ao0 ?? 1, 1] });
    if (o.cap !== false) this.slab(b ? path.map((_, i) => insetAt(path, i, b)) : path, y1); if (o.bottom) this.slab(path, y0, true, 0.6);
  }
  /** faceted loft between plan outlines with equal vertex counts */
  loft(rings: { p: P2[]; y: number }[], ao = 1) { let v = rings[0].y; for (let k = 0; k < rings.length - 1; k++) { const A = rings[k], B = rings[k + 1], n = A.p.length; let u = 0; for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = A.p[i], b = A.p[j], c = B.p[j], d = B.p[i]; const q: P3[] = [[a[0], A.y, a[1]], [b[0], A.y, b[1]], [c[0], B.y, c[1]], [d[0], B.y, d[1]]], g = q.filter((p, m) => { const o = q[(m + 1) % 4]; return Math.abs(p[0] - o[0]) + Math.abs(p[1] - o[1]) + Math.abs(p[2] - o[2]) > 1e-5; }); if (g.length > 2) this.fan(g, ao, u, v); u += Math.hypot(b[0] - a[0], b[1] - a[1]); } v += B.y - A.y; } }
  /** box standing on y; bevelled when near and big enough to matter */
  box(x: number, y: number, z: number, w: number, h: number, d: number, bevel = 0, o: { bottom?: boolean; cap?: boolean } = {}) {
    const p = this.near && bevel ? chamfer(w, d, bevel) : rect(w, d); this.at(x, 0, z, 0, () => this.prism(p, y, y + h, { bevel, bottom: o.bottom ?? y > 0.3, cap: o.cap }));
  }
  /** rectangular bar between two points; w is horizontal, h in the vertical plane */
  beam(a: P3, b: P3, w: number, h = w, caps = false) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz); if (L < 1e-6) return; const hl = Math.hypot(dx, dz); let sx = 1, sz = 0; if (hl > L * 0.02) { sx = -dz / hl; sz = dx / hl; }
    const f: P3 = [dx / L, dy / L, dz / L], up: P3 = [sz * f[1] * -1, sz * f[0] - sx * f[2], sx * f[1]].map((v) => v) as P3; const ul = Math.hypot(...up) || 1; const U = up.map((v) => (v / ul) * h / 2) as P3, S: P3 = [sx * w / 2, 0, sz * w / 2];
    const c = (p: P3, i: number, j: number): P3 => [p[0] + S[0] * i + U[0] * j, p[1] + S[1] * i + U[1] * j, p[2] + S[2] * i + U[2] * j], k: P2[] = [[1, -1], [1, 1], [-1, 1], [-1, -1]];
    const q = (a0: P3, a1: P3, a2: P3, a3: P3) => { const n = cross3(sub3(a1, a0), sub3(a3, a0)), m: P3 = [(a0[0] + a1[0] + a2[0] + a3[0]) / 4 - (a[0] + b[0]) / 2, (a0[1] + a1[1] + a2[1] + a3[1]) / 4 - (a[1] + b[1]) / 2, (a0[2] + a1[2] + a2[2] + a3[2]) / 4 - (a[2] + b[2]) / 2]; if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] > 0) this.quad(a0, a1, a2, a3); else this.quad(a0, a3, a2, a1); };
    for (let i = 0; i < 4; i++) { const [p, r] = [k[i], k[(i + 1) % 4]]; q(c(a, p[0], p[1]), c(b, p[0], p[1]), c(b, r[0], r[1]), c(a, r[0], r[1])); }
    if (caps) { q(c(a, 1, 1), c(a, 1, -1), c(a, -1, -1), c(a, -1, 1)); q(c(b, 1, 1), c(b, 1, -1), c(b, -1, -1), c(b, -1, 1)); }
  }
  /** round tube along points */
  tube(p: P3[], r: number | number[], seg = 6, caps = true) {
    const n = p.length, R = (i: number) => (typeof r === 'number' ? r : r[i]), rings: number[][] = []; let L = 0;
    for (let i = 0; i < n; i++) { const t = norm3(sub3(p[Math.min(n - 1, i + 1)], p[Math.max(0, i - 1)])), s = norm3(Math.abs(t[1]) > 0.95 ? cross3(t, [1, 0, 0]) : cross3(t, [0, 1, 0])), u = cross3(s, t); if (i) L += Math.hypot(...sub3(p[i], p[i - 1])); const g: number[] = []; for (let k = 0; k <= seg; k++) { const a = (k / seg) * TAU, c = Math.cos(a), q = Math.sin(a), nx = s[0] * c + u[0] * q, ny = s[1] * c + u[1] * q, nz = s[2] * c + u[2] * q; g.push(this.vert(p[i][0] + nx * R(i), p[i][1] + ny * R(i), p[i][2] + nz * R(i), nx, ny, nz, a * R(i), L)); } rings.push(g); }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const a = rings[i][k], b = rings[i][k + 1], c = rings[i + 1][k + 1], d = rings[i + 1][k]; this.tri(a, c, b); this.tri(a, d, c); }
    if (caps) for (const e of [0, n - 1]) { const t = norm3(sub3(p[e], p[e ? e - 1 : 1])), c = this.vert(p[e][0], p[e][1], p[e][2], t[0], t[1], t[2], 0, 0); for (let k = 0; k < seg; k++) { if (e) this.tri(rings[e][k + 1], rings[e][k], c); else this.tri(rings[e][k], rings[e][k + 1], c); } }
  }

  /** surface of revolution about y; profile [r, y] from bottom to top */
  lathe(prof: P2[], seg: number, o: LatheOpt = {}) {
    const n = prof.length, full = o.a0 === undefined, a0 = o.a0 ?? (o.flat ? -PI / seg : 0), a1 = o.a1 ?? a0 + TAU, k = o.flat ? 1 / Math.cos((a1 - a0) / seg / 2) : 1; let rm = 0; for (const p of prof) rm = Math.max(rm, p[0]); const U = o.u ?? rm, cr = o.crease ?? 0.8;
    if (o.mod) { const m = o.mod; this.surface(seg, n - 1, (i, j) => { const a = a0 + (i / seg) * (a1 - a0), r = prof[j][0] * m(a, j / (n - 1)); return [Math.sin(a) * r, prof[j][1], Math.cos(a) * r, a * U, prof[j][1]]; }, { wrap: full, ao: o.ao }); return; }
    const v = [prof[0][1]], sn: P2[] = []; for (let j = 1; j < n; j++) { const dr = prof[j][0] - prof[j - 1][0], dy = prof[j][1] - prof[j - 1][1], l = Math.hypot(dr, dy) || 1e-9; v.push(v[j - 1] + l); sn.push([dy / l, -dr / l]); }
    for (let j = 0; j < n - 1; j++) {
      if (Math.abs(prof[j + 1][0] - prof[j][0]) + Math.abs(prof[j + 1][1] - prof[j][1]) < 1e-7) continue; const N = sn[j], A = j ? sn[j - 1] : N, B = j < n - 2 ? sn[j + 1] : N, mix = (M: P2): P2 => { if (M[0] * N[0] + M[1] * N[1] < cr) return N; const x = M[0] + N[0], y = M[1] + N[1], l = Math.hypot(x, y); return [x / l, y / l]; }, na = mix(A), nb = mix(B), [r0, y0] = prof[j], [r1, y1] = prof[j + 1];
      const row = (r: number, y: number, nn: P2, vv: number) => { const g: number[] = []; for (let i = 0; i <= seg; i++) { const a = a0 + (i / seg) * (a1 - a0), s = Math.sin(a), c = Math.cos(a); g.push(this.vert(s * r, y, c * r, s * nn[0], nn[1], c * nn[0], a * U, vv, o.ao)); } return g; };
      if (o.flat) for (let i = 0; i < seg; i++) { const a = a0 + (i / seg) * (a1 - a0), b = a0 + ((i + 1) / seg) * (a1 - a0), h = (a + b) / 2, s = Math.sin(h), c = Math.cos(h), pv = (an: number, r: number, y: number, nn: P2, vv: number, sg: number) => this.vert(Math.sin(an) * r * k, y, Math.cos(an) * r * k, s * nn[0], nn[1], c * nn[0], h * U + sg * r * Math.tan((b - a) / 2), vv, o.ao); const p0 = pv(a, r0, y0, na, v[j], -1), p1 = pv(b, r0, y0, na, v[j], 1), p2 = pv(b, r1, y1, nb, v[j + 1], 1), p3 = pv(a, r1, y1, nb, v[j + 1], -1); if (r0 > 1e-6) this.tri(p0, p1, p2); if (r1 > 1e-6) this.tri(p0, p2, p3); }
      else { const g0 = row(r0, y0, na, v[j]), g1 = row(r1, y1, nb, v[j + 1]); for (let i = 0; i < seg; i++) { if (r0 > 1e-6) this.tri(g0[i], g0[i + 1], g1[i + 1]); if (r1 > 1e-6) this.tri(g0[i], g1[i + 1], g1[i]); } }
    }
  }
  /** grid surface with numeric normals; f returns x, y, z, u, v */
  surface(nu: number, nv: number, f: (i: number, j: number) => [number, number, number, number, number], o: { wrap?: boolean; ao?: number | ((i: number, j: number) => number); flip?: boolean } = {}) {
    const P: [number, number, number, number, number][] = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(f(i, j)); const W = nu + 1, base = this.pos.length / 3, s = o.flip ? -1 : 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const L = i ? P[j * W + i - 1] : o.wrap ? P[j * W + nu - 1] : P[j * W], R = i < nu ? P[j * W + i + 1] : o.wrap ? P[j * W + 1] : P[j * W + nu], D = P[Math.max(0, j - 1) * W + i], T = P[Math.min(nv, j + 1) * W + i], q = P[j * W + i]; let N = cross3([R[0] - L[0], R[1] - L[1], R[2] - L[2]], [T[0] - D[0], T[1] - D[1], T[2] - D[2]]);
      if (Math.hypot(...N) < 1e-9) { const jj = j ? j - 1 : 1, L2 = i ? P[jj * W + i - 1] : o.wrap ? P[jj * W + nu - 1] : P[jj * W], R2 = i < nu ? P[jj * W + i + 1] : o.wrap ? P[jj * W + 1] : P[jj * W + nu]; N = cross3([R2[0] - L2[0], R2[1] - L2[1], R2[2] - L2[2]], [T[0] - D[0], T[1] - D[1], T[2] - D[2]]); if (Math.hypot(...N) < 1e-9) N = [0, 1, 0]; }
      this.vert(q[0], q[1], q[2], N[0] * s, N[1] * s, N[2] * s, q[3], q[4], typeof o.ao === 'function' ? o.ao(i, j) : o.ao);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * W + i, b = a + 1, c = b + W, d = a + W; if (o.flip) { this.tri(a, c, b); this.tri(a, d, c); } else { this.tri(a, b, c); this.tri(a, c, d); } }
  }
  /** flat shape with thickness, both faces: crescents, crosses, battlements */
  plate(out: P2[], t: number, holes: P2[][] = []) { this.face(out, holes, t / 2); this.face(out, holes, -t / 2, true); this.reveal(out, t / 2, -t / 2, true, 1, true); for (const h of holes) this.reveal(h, t / 2, -t / 2, false, 1, true); }

  /** column with base and capital on y=0; square plinth and abacus */
  column(r: number, h: number, o: { cap?: 'cushion' | 'corinth' | 'doric' | 'muqarnas' | 'none'; seg?: number; flute?: boolean; base?: boolean; capCol?: number; capK?: K } = {}) {
    const s = o.seg ?? this.q(r > 0.35 ? 14 : 8, 5), cap = o.cap ?? 'cushion';
    if (!this.near) { this.lathe([[r * 1.25, 0], [r * 0.98, r * 1], [r * 0.9, h - r * 2], [r * 1.5, h]], s); return; }
    const b = o.base === false ? 0 : r * 0.7, ch = cap === 'corinth' ? r * 2.6 : cap === 'none' ? 0 : r * 1.5; if (b) { this.box(0, 0, 0, r * 2.9, b * 0.5, r * 2.9); }
    const top = h - ch, p: P2[] = b ? [[r * 1.4, b * 0.5], [r * 1.42, b * 0.75], [r * 1.18, b], [r * 1.25, b * 1.25], [r * 1.02, b * 1.5]] : [[r, 0]]; p.push([r * 1.0, top * 0.35], [r * 0.88, top]);
    if (o.flute) { const f = this.q(20, 0), pr: P2[] = Array.from({ length: 7 }, (_, i) => [r * (1 - 0.18 * Math.pow(i / 6, 1.5)), b * 1.5 + (top - b * 1.5) * (i / 6)]); this.lathe(p.slice(0, -2), s + 6); this.lathe(pr, f * 3, { mod: (a) => 1 - 0.055 * Math.abs(Math.sin(a * f / 2)) }); } else this.lathe(p, s);
    const c = () => { if (cap === 'cushion') { this.lathe([[r * 0.98, top], [r * 0.98, top + r * 0.12], [r * 0.9, top + r * 0.16], [r * 1.15, top + r * 0.6], [r * 1.42, top + r * 1.05]], s); this.box(0, top + r * 1.05, 0, r * 3, r * 0.45, r * 3, 0, { bottom: true }); } else if (cap === 'doric') { this.lathe([[r * 0.9, top], [r * 0.95, top + r * 0.35], [r * 1.36, top + r * 0.85], [r * 1.4, top + r * 0.95]], s + 4); this.box(0, top + r * 0.95, 0, r * 2.9, r * 0.55, r * 2.9, 0, { bottom: true }); } else if (cap === 'corinth') { for (const [y, q, e] of [[0, 1.0, 0.95], [0.75, 1.12, 1.0], [1.45, 1.2, 0.8]] as const) this.lathe([[r * 0.88, top + r * y], [r * q, top + r * (y + 0.45)], [r * (q + 0.32), top + r * (y + e * 0.8)], [r * (q + 0.24), top + r * (y + e * 0.9)], [r * 0.9, top + r * (y + e)]], s * 2, { mod: (a) => 1 - 0.09 * Math.abs(Math.sin(a * 4)) }); this.box(0, top + r * 2.3, 0, r * 2.9, r * 0.3, r * 2.9, 0, { bottom: true }); } else if (cap === 'muqarnas') { this.lathe([[r * 0.9, top], [r * 1.1, top + r * 0.1], [r * 1.0, top + r * 0.45], [r * 1.25, top + r * 0.5], [r * 1.15, top + r * 0.85], [r * 1.4, top + r * 0.9], [r * 1.4, top + r * 1.1]], 8, { flat: true }); this.box(0, top + r * 1.1, 0, r * 2.9, r * 0.4, r * 2.9, 0, { bottom: true }); } };
    if (o.capCol !== undefined) this.as(o.capK ?? this.k, o.capCol, c); else c();
  }
  colonnette(r: number, h: number) { this.lathe([[r * 1.5, 0], [r * 1.5, r * 1.2], [r, r * 2], [r, h - r * 3], [r * 1.6, h]], 6); }
  /**
   * n arches on columns between x=-len/2 and len/2, spandrel wall up to h. Foot at y=0, thickness t behind z=0.
   */
  arcade(n: number, len: number, h: number, o: { arch?: Arch; rise?: number; t?: number; r?: number; spring?: number; cap?: 'cushion' | 'corinth' | 'doric' | 'muqarnas' | 'none'; pier?: boolean; colCol?: number; colK?: K; ends?: boolean; clear?: number; frame?: number; frameCol?: number; capCol?: number; skip?: (i: number) => boolean }) {
    const bay = len / n, r = o.r ?? Math.min(0.28, bay * 0.08), t = o.t ?? r * 2.4, cw = o.clear ?? bay - r * 2.6, arch = o.arch ?? 'round', rise = o.rise ?? archRise(arch, cw), sp = o.spring ?? Math.max(0.5, h - rise - bay * 0.18), ops: Op[] = [];
    for (let i = 0; i < n; i++) ops.push({ x: -len / 2 + (i + 0.5) * bay, y: 0, w: cw, h: rise, rise, arch, fill: 'none', frame: o.frame, frameCol: o.frameCol, frameOut: 0.04 });
    this.at(0, sp, 0, 0, () => { this.dv += sp; this.wall(len, h - sp, ops, { back: t }); this.dv -= sp; for (let i = 0; i <= n; i++) { const x0 = i ? -len / 2 + (i - 0.5) * bay + cw / 2 : -len / 2, x1 = i < n ? -len / 2 + (i + 0.5) * bay - cw / 2 : len / 2; if (x1 > x0) this.quad([x0, 0, -t], [x1, 0, -t], [x1, 0, 0], [x0, 0, 0], 0.7); } });
    const put = () => { for (let i = o.ends === false ? 1 : 0; i <= (o.ends === false ? n - 1 : n); i++) { if (o.skip?.(i)) continue; this.at(-len / 2 + i * bay, 0, -t / 2, 0, () => { if (o.pier) this.box(0, 0, 0, bay - cw, sp, t, 0.04); else this.column(r, sp, { cap: o.cap }); }); } };
    if (o.colCol !== undefined) this.as(o.colK ?? this.k, o.colCol, put); else put();
  }

  /** dome shells by name, unit radius 1 and height 1 */
  dome(r: number, h: number, seg: number, shape: DomeShape, o: { rows?: number; ribs?: number; ribDepth?: number; a0?: number; a1?: number; y?: number } = {}) {
    const rows = o.rows ?? this.q(12, 6), pr = domeProfile(shape, rows).map(([a, b]) => [a * r, b * h + (o.y ?? 0)] as P2);
    if (o.ribs && this.near) { const n = o.ribs, d = o.ribDepth ?? 0.06; this.lathe(pr, n * 6, { a0: o.a0, a1: o.a1, mod: (a) => 1 + d * (Math.abs(Math.sin(a * n / 2)) - 0.6), u: r }); } else this.lathe(pr, seg, { a0: o.a0, a1: o.a1, crease: 0.3 });
  }
  /** row of windows on a drum: n facets, apothem r, from y0 to y1; every facet gets the opening (or null for blind ones) */
  drum(r: number, n: number, y0: number, y1: number, op: ((i: number) => Omit<Op, 'x'> | null) | null, o: { a0?: number; count?: number; pil?: number; pilOut?: number } = {}) {
    const w = 2 * r * Math.tan(PI / n), c = o.count ?? n; for (let i = 0; i < c; i++) { const a = (o.a0 ?? 0) + (i / n) * TAU; this.at(Math.sin(a) * r, y0, Math.cos(a) * r, a, () => { this.du += a * r; this.dv += y0; const q = op?.(i); this.wall(w, y1 - y0, q ? [{ ...q, x: 0 }] : []); if (o.pil && this.near) this.at(w / 2, 0, 0, PI / n, () => this.box(0, 0, 0, o.pil!, y1 - y0, (o.pilOut ?? o.pil!) * 2, 0)); this.dv -= y0; this.du -= a * r; }); }
  }

  /** pitched roof, ridge along z, centred, eaves at y: w x l is the wall size */
  gable(w: number, l: number, y: number, rise: number, over = 0.35, o: { verge?: number; t?: number; soffit?: number } = {}) {
    const v = o.verge ?? over, a = w / 2, s = rise / a, x = a + over, y0 = y - over * s, L = l / 2 + v, t = o.t ?? 0.14, top = y + rise;
    for (const m of [1, -1]) { this.at(0, 0, 0, m > 0 ? 0 : PI, () => { this.quad([x, y0 + t, L], [x, y0 + t, -L], [0, top + t, -L], [0, top + t, L]); if (this.near) { this.quad([x, y0, L], [0, top, L], [0, top, -L], [x, y0, -L], 0.6); } this.quad([x, y0, L], [x, y0, -L], [x, y0 + t, -L], [x, y0 + t, L], 0.85); for (const e of [1, -1]) { const p: P3[] = [[x, y0, e * L], [x, y0 + t, e * L], [0, top + t, e * L], [0, top, e * L]]; this.fan(e > 0 ? p : p.reverse(), 0.9); } }); }
    if (this.near) this.tube([[0, top + t, -L], [0, top + t, L]], 0.11, 6);
  }
  /** hipped roof (pyramid when square) with overhang */
  hip(w: number, l: number, y: number, rise: number, over = 0.35, t = 0.12) {
    const a = w / 2 + over, c = l / 2 + over, k = Math.min(a, c), rx = a - k, rz = c - k, top = y + rise, y0 = y - over * (rise / (k - over || 1)) * 0.6;
    this.mould(rect(a * 2, c * 2), true, [[0, y0], [0, y0 + t]]); this.slab(rect(a * 2, c * 2), y0, true, 0.6); const e = y0 + t;
    this.fan([[-a, e, c], [a, e, c], ...(rx > 1e-3 ? [[rx, top, rz], [-rx, top, rz]] : [[0, top, rz]]) as P3[]]); this.fan([[a, e, -c], [-a, e, -c], ...(rx > 1e-3 ? [[-rx, top, -rz], [rx, top, -rz]] : [[0, top, -rz]]) as P3[]]);
    this.fan([[a, e, c], [a, e, -c], ...(rz > 1e-3 ? [[rx, top, -rz], [rx, top, rz]] : [[rx, top, 0]]) as P3[]]); this.fan([[-a, e, -c], [-a, e, c], ...(rz > 1e-3 ? [[-rx, top, rz], [-rx, top, -rz]] : [[-rx, top, 0]]) as P3[]]);
    if (this.near) { for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) this.tube([[sx * a, e, sz * c], [sx * rx, top, sz * rz]], 0.09, 5); if (rx + rz > 1e-3) this.tube([[-rx, top + 0.03, -rz], [rx, top + 0.03, rz]], 0.1, 5); }
  }

  /** flight of n steps around a w x d platform, top at y */
  steps(w: number, d: number, y: number, n: number, tread = 0.34) { for (let i = 0; i < n; i++) { const e = i * tread * 2; this.box(0, i === n - 1 ? -1.5 : y - ((i + 1) * y) / n, 0, w + e, i === n - 1 ? y / n + 1.5 : y / n, d + e, 0.015, { bottom: false }); } }
  /** row of battlement-like plates along x */
  merlons(len: number, w: number, h: number, t: number, shape: 'step' | 'leaf' | 'square' | 'swallow', gap = 0.35) {
    const n = Math.max(1, Math.round(len / (w * (1 + gap)))), s = len / n, o: P2[] = shape === 'step' ? [[-w / 2, 0], [w / 2, 0], [w / 2, h * 0.34], [w / 3, h * 0.34], [w / 3, h * 0.67], [w / 6, h * 0.67], [w / 6, h], [-w / 6, h], [-w / 6, h * 0.67], [-w / 3, h * 0.67], [-w / 3, h * 0.34], [-w / 2, h * 0.34]]
      : shape === 'leaf' ? [[-w * 0.3, 0], [w * 0.3, 0], [w * 0.3, h * 0.2], [w * 0.5, h * 0.42], [w * 0.36, h * 0.66], [w * 0.16, h * 0.78], [0, h], [-w * 0.16, h * 0.78], [-w * 0.36, h * 0.66], [-w * 0.5, h * 0.42], [-w * 0.3, h * 0.2]] : shape === 'swallow' ? [[-w / 2, 0], [w / 2, 0], [w / 2, h], [0, h * 0.7], [-w / 2, h]] : [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]];
    if (!this.near) { this.box(0, 0, 0, len, h * 0.5, t); return; } for (let i = 0; i < n; i++) this.at(-len / 2 + (i + 0.5) * s, 0, 0, 0, () => this.plate(o, t));
  }

  /** gilded finials. All stand on y=0. */
  finial(kind: 'crescent' | 'cross' | 'orthodox' | 'balls' | 'spike' | 'lotus' | 'kalasha' | 'star', h: number, hex = 0xd9a441, face = 0) {
    this.as(K.Gold, hex, () => {
      const s = this.q(10, 4), ball = (y: number, r: number): P2[] => [[r * 0.3, y - r], [r * 0.8, y - r * 0.6], [r, y], [r * 0.8, y + r * 0.6], [r * 0.25, y + r]];
      if (!this.near) { this.lathe([[h * 0.035, 0], [h * 0.07, h * 0.2], [h * 0.03, h * 0.55], [0, h * 0.62]], 4); if (kind === 'cross' || kind === 'orthodox') { this.at(0, 0, 0, face, () => { this.box(0, h * 0.35, 0, h * 0.05, h * 0.65, h * 0.05); this.box(0, h * 0.72, 0, h * 0.36, h * 0.05, h * 0.05); }); } else if (kind === 'crescent') this.at(0, h * 0.8, 0, face, () => this.plate(crescent(h * 0.16, 6), h * 0.02)); return; }
      if (kind === 'crescent') { this.lathe([[h * 0.06, 0], [h * 0.03, h * 0.06], ...ball(h * 0.18, h * 0.085), [h * 0.018, h * 0.3], ...ball(h * 0.37, h * 0.055), [h * 0.014, h * 0.46], ...ball(h * 0.51, h * 0.036), [h * 0.01, h * 0.6], [0, h * 0.7]], s); this.at(0, h * 0.815, 0, face, () => this.plate(crescent(h * 0.15, 16), h * 0.022)); }
      else if (kind === 'cross' || kind === 'orthodox') { this.lathe([[h * 0.05, 0], [h * 0.03, h * 0.05], ...ball(h * 0.13, h * 0.07), [h * 0.02, h * 0.22]], s); this.at(0, 0, 0, face, () => { const t = h * 0.045; this.box(0, h * 0.2, 0, t, h * 0.8, t, t * 0.15); this.box(0, h * 0.66, 0, h * 0.42, t, t, t * 0.15); if (kind === 'orthodox') { this.box(0, h * 0.82, 0, h * 0.22, t * 0.9, t, 0); this.at(0, h * 0.42, 0, 0, () => this.box(0, -t / 2, 0, h * 0.26, t * 0.9, t), 1, 0, -0.42); } }); }
      else if (kind === 'balls') { this.lathe([[h * 0.03, 0], ...ball(h * 0.2, h * 0.16), [h * 0.02, h * 0.38], ...ball(h * 0.5, h * 0.12), [h * 0.018, h * 0.64], ...ball(h * 0.74, h * 0.085), [h * 0.012, h * 0.84], [0, h]], s + 2); }
      else if (kind === 'spike') this.lathe([[h * 0.07, 0], [h * 0.035, h * 0.1], ...ball(h * 0.2, h * 0.075), [h * 0.028, h * 0.3], [0, h]], s);
      else if (kind === 'lotus') this.lathe([[h * 0.3, 0], [h * 0.34, h * 0.04], [h * 0.2, h * 0.1], [h * 0.12, h * 0.14], [h * 0.17, h * 0.24], [h * 0.1, h * 0.36], [h * 0.05, h * 0.42], [h * 0.09, h * 0.52], [h * 0.03, h * 0.62], [h * 0.05, h * 0.7], [0, h]], s + 2);
      else if (kind === 'kalasha') this.lathe([[h * 0.12, 0], [h * 0.2, h * 0.06], [h * 0.12, h * 0.12], [h * 0.3, h * 0.3], [h * 0.3, h * 0.42], [h * 0.1, h * 0.56], [h * 0.2, h * 0.62], [h * 0.06, h * 0.7], [h * 0.07, h * 0.8], [0, h]], s + 2);
      else { this.lathe([[h * 0.04, 0], [h * 0.02, h * 0.5]], s); const p: P2[] = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * TAU + PI / 2, r = i % 2 ? h * 0.115 : h * 0.2; return [Math.cos(a) * r, Math.sin(a) * r + h * 0.7]; }); this.at(0, 0, 0, face, () => this.plate(p, h * 0.03, [p.map(([x, y]) => [x * 0.55, (y - h * 0.7) * 0.55 + h * 0.7] as P2)])); }
    });
  }

  private hts: number[] = [];
  /** tells the shader the foot and the height of a building (contact shade, floodlight); call once per vertex range */
  finish(from: number, y0: number, h: number) { for (let i = from; i < this.pos.length / 3; i++) { this.hts[i * 2] = this.pos[i * 3 + 1] - y0; this.hts[i * 2 + 1] = h; } }
  /** transferable arrays, so that models can be built in a worker */
  data(): MeshData {
    const n = this.pos.length / 3, m = new Uint8Array(n * 4), nor = new Int8Array(n * 4), col16 = new Uint16Array(n * 4), ht = new Uint16Array(n * 2), P = this.pos;
    for (let i = 0; i < n * 4; i++) m[i] = Math.max(0, Math.min(255, Math.round(this.am[i] * 255))); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { nor[i * 4 + k] = Math.round(this.nor[i * 3 + k] * 127); col16[i * 4 + k] = Math.round(Math.min(1, Math.max(0, this.rgb[i * 3 + k])) * 65535); }
    for (let i = 0; i < n * 2; i++) ht[i] = Math.max(0, Math.min(65535, Math.round((this.hts[i] ?? (i % 2 ? 20 : 5)) * 100)));
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < n * 3; i++) { const k = i % 3; if (P[i] < lo[k]) lo[k] = P[i]; if (P[i] > hi[k]) hi[k] = P[i]; }
    return { pos: new Float32Array(P), nor, uv: new Float32Array(this.uv), col: col16, m, ht, idx: n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), box: n ? [...lo, ...hi] : [0, 0, 0, 0, 0, 0] };
  }
}
export interface MeshData { pos: Float32Array<ArrayBuffer>; nor: Int8Array<ArrayBuffer>; uv: Float32Array<ArrayBuffer>; col: Uint16Array<ArrayBuffer>; m: Uint8Array<ArrayBuffer>; ht: Uint16Array<ArrayBuffer>; idx: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>; box: number[] }
export function toGeometry(d: MeshData): BufferGeometry {
  const g = new BufferGeometry(), ib = (a: Int8Array | Uint16Array, s: number) => new InterleavedBufferAttribute(new InterleavedBuffer(a, 4), s, 0, true), [a, b, c, x, y, z] = d.box;
  g.setAttribute('position', new BufferAttribute(d.pos, 3)); g.setAttribute('normal', ib(d.nor, 3)); g.setAttribute('uv', new BufferAttribute(d.uv, 2)); g.setAttribute('color', ib(d.col, 3)); g.setAttribute('aM', new BufferAttribute(d.m, 4, true)); g.setAttribute('aH', new BufferAttribute(d.ht, 2, true)); g.setIndex(new BufferAttribute(d.idx, 1));
  g.boundingBox = new Box3(new Vector3(a, b, c), new Vector3(x, y, z)); g.boundingSphere = g.boundingBox.getBoundingSphere(new Sphere()); return g;
}

// ---------------------------------------------------------------------------------------
export const sub3 = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross3 = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm3 = (a: P3): P3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** plan outlines for mould / slab / prism: outside on the right of the walking direction, as seen from above (x right, z down) */
export const rect = (w: number, d: number, x = 0, z = 0): P2[] => [[x - w / 2, z + d / 2], [x + w / 2, z + d / 2], [x + w / 2, z - d / 2], [x - w / 2, z - d / 2]];
export const chamfer = (w: number, d: number, c: number, x = 0, z = 0): P2[] => { const a = w / 2, b = d / 2; return ([[-a + c, b], [a - c, b], [a, b - c], [a, -b + c], [a - c, -b], [-a + c, -b], [-a, -b + c], [-a, b - c]] as P2[]).map(([p, q]) => [p + x, q + z]); };
export const ngon = (r: number, n: number, a0 = -PI / n): P2[] => Array.from({ length: n }, (_, i) => { const a = a0 + (i / n) * TAU, k = r / Math.cos(PI / n); return [Math.sin(a) * k, Math.cos(a) * k]; });
/** points of a square of half size s in the directions of an n-gon with corners on the axes: lofts square to polygon without gaps */
export const squareN = (s: number, n: number): P2[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU, x = Math.sin(a), z = Math.cos(a), k = s / Math.max(Math.abs(x), Math.abs(z)); return [x * k, z * k]; });
export const polyN = (r: number, n: number): P2[] => Array.from({ length: n }, (_, i) => { const a = (i / n) * TAU; return [Math.sin(a) * r, Math.cos(a) * r]; });
export const ellipse = (a: number, b: number, n: number): P2[] => Array.from({ length: n }, (_, i) => { const t = (i / n) * TAU; return [Math.sin(t) * a, Math.cos(t) * b]; });
export const arcPath = (r: number, a0: number, a1: number, n: number): P2[] => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n; return [Math.sin(a) * r, Math.cos(a) * r]; });
export const cruciform = (w: number, d: number, aw: number, ad: number): P2[] => { const a = w / 2, b = d / 2, p = aw / 2, q = ad / 2; return [[-p, b], [p, b], [p, q], [a, q], [a, -q], [p, -q], [p, -b], [-p, -b], [-p, -q], [-a, -q], [-a, q], [-p, q]]; };
function insetAt(p: P2[], i: number, d: number): P2 { const n = p.length, a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1, n1 = [-(b[1] - a[1]) / l1, (b[0] - a[0]) / l1], n2 = [-(c[1] - b[1]) / l2, (c[0] - b[0]) / l2], x = n1[0] + n2[0], z = n1[1] + n2[1], k = 2 / Math.max(0.3, x * x + z * z); return [b[0] - x * k * d, b[1] - z * k * d]; }
export const crescent = (r: number, n: number): P2[] => { const o: P2[] = [], g = 0.42; for (let i = 0; i <= n; i++) { const a = PI / 2 + g + (i / n) * (TAU - 2 * g); o.push([Math.cos(a) * r, Math.sin(a) * r]); } const cy = r * 0.26, R = Math.hypot(o[0][0], o[0][1] - cy), b0 = Math.atan2(o[0][1] - cy, o[0][0]); for (let i = n - 1; i >= 1; i--) { const b1 = PI - b0 + TAU, a = b0 + ((b1 - b0) * i) / n; o.push([Math.cos(a) * R, cy + Math.sin(a) * R]); } return o; };

export type DomeShape = 'hemi' | 'ottoman' | 'saucer' | 'pointed' | 'onion' | 'mughal' | 'persian' | 'bell' | 'cone' | 'helm' | 'pear';
/** [radius, height] from springing to crown, both 0..1 (radius may exceed 1 where the dome bulges) */
export function domeProfile(s: DomeShape, n: number): P2[] {
  const o: P2[] = [], h = Math.ceil(n / 2);
  if (s === 'hemi' || s === 'ottoman' || s === 'saucer') { const e = s === 'ottoman' ? 0.94 : 1; for (let i = 0; i <= n; i++) { const a = (i / n) * PI / 2; o.push([Math.cos(a), Math.pow(Math.sin(a), e)]); } }
  else if (s === 'pointed') { bez([1, 0], [1, 0.1], [1, 0.22], [1, 0.3], 2, o, true); bez([1, 0.3], [1, 0.68], [0.5, 0.86], [0, 1], n - 2, o); }
  else if (s === 'onion') { bez([0.68, 0], [0.98, 0.06], [1.06, 0.18], [1.02, 0.31], h, o, true); bez([1.02, 0.31], [0.92, 0.6], [0.2, 0.62], [0.045, 1], h + 2, o); o.push([0, 1]); }
  else if (s === 'mughal') { bez([0.9, 0], [1.02, 0.08], [1.05, 0.2], [1.02, 0.33], h, o, true); bez([1.02, 0.33], [0.97, 0.7], [0.42, 0.84], [0.05, 1], h + 1, o); o.push([0, 1]); }
  else if (s === 'persian') { bez([0.93, 0], [1.02, 0.12], [1.04, 0.26], [1.0, 0.38], h, o, true); bez([1.0, 0.38], [0.94, 0.7], [0.5, 0.86], [0, 1], h + 1, o); }
  else if (s === 'bell') { bez([1, 0], [0.9, 0.12], [0.8, 0.4], [0.72, 0.62], h, o, true); bez([0.72, 0.62], [0.64, 0.9], [0.4, 1], [0.16, 1], h, o); }
  else if (s === 'helm') { bez([1, 0], [1.02, 0.1], [0.98, 0.3], [0.62, 0.42], h, o, true); bez([0.62, 0.42], [0.36, 0.5], [0.3, 0.56], [0.3, 0.62], 2, o); bez([0.3, 0.62], [0.42, 0.68], [0.36, 0.84], [0.06, 1], h, o); o.push([0, 1]); }
  else if (s === 'pear') { bez([0.86, 0], [1.08, 0.1], [1.06, 0.3], [0.66, 0.44], h, o, true); bez([0.66, 0.44], [0.4, 0.55], [0.4, 0.66], [0.05, 1], h, o); o.push([0, 1]); }
  else o.push([1, 0], [0, 1]);
  return o;
}
/** simple hex colour maths for tint variation */
export const tint = (hex: number, f: number) => hexOf(lin(hex >> 16) * f, lin(hex >> 8) * f, lin(hex) * f);
export const blend = (a: number, b: number, t: number) => { const m = (s: number) => lin(a >> s) + (lin(b >> s) - lin(a >> s)) * t; return hexOf(m(16), m(8), m(0)); };
