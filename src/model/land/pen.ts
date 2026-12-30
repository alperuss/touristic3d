/**
 * Draws in the vertex format of the one material (../kit.ts): position, normal, colour + part number, distance to the edges that get a
 * pencil line. Growable typed arrays, no three.js: a whole block of streets or a bridge takes milliseconds in the land worker.
 */
export interface LandMesh { position: Float32Array; normal: Int8Array /* xyz_ */; color: Uint8Array /* rgb sRGB, part */; aE: Uint16Array /* half floats */; index: Uint16Array | Uint32Array }
export type V3 = [number, number, number];

const f32 = new Float32Array(1), i32 = new Int32Array(f32.buffer);
/** half float of a number */
export const half = (v: number): number => { if (v < 0) return half(-v) | 0x8000; if (!(v > 6.2e-5)) return 0; f32[0] = v; const x = i32[0]; return ((((x >> 23) & 255) - 112) << 10) | ((x >> 13) & 1023); };
const NO = half(99);
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a: V3) => Math.hypot(a[0], a[1], a[2]), unit = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: number, b: number, t: number): number => { const f = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t); return (f(16) << 16) | (f(8) << 8) | f(0); };

export class Pen {
  private p = new Float32Array(3072); private n = new Int8Array(4096); private c = new Uint8Array(4096); private e = new Uint16Array(4096); private i = new Uint32Array(6144); nv = 0; nx = 0;
  private r = 200; private g = 200; private b = 200; private part = 0;
  /** colour of everything drawn from now on */
  ink(color: number, part = 0): this { this.r = (color >> 16) & 255; this.g = (color >> 8) & 255; this.b = color & 255; this.part = part; return this; }
  /** e0..e3 = metres to the lines along its faces, `k` = shade */
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, e0 = 99, e1 = 99, e2 = 99, e3 = 99, k = 1): number {
    const v = this.nv++, a = v * 4;
    if (this.nv * 3 > this.p.length) { const w = <T extends Float32Array | Int8Array | Uint8Array | Uint16Array>(o: T): T => { const q = new (o.constructor as new (n: number) => T)(o.length * 2); q.set(o); return q; }; this.p = w(this.p); this.n = w(this.n); this.c = w(this.c); this.e = w(this.e); }
    this.p[v * 3] = x; this.p[v * 3 + 1] = y; this.p[v * 3 + 2] = z; this.n[a] = Math.round(nx * 127); this.n[a + 1] = Math.round(ny * 127); this.n[a + 2] = Math.round(nz * 127);
    this.c[a] = this.r * k; this.c[a + 1] = this.g * k; this.c[a + 2] = this.b * k; this.c[a + 3] = this.part;
    this.e[a] = e0 >= 99 ? NO : half(e0); this.e[a + 1] = e1 >= 99 ? NO : half(e1); this.e[a + 2] = e2 >= 99 ? NO : half(e2); this.e[a + 3] = e3 >= 99 ? NO : half(e3); return v;
  }
  tri(a: number, b: number, c: number) { if (this.nx + 3 > this.i.length) { const q = new Uint32Array(this.i.length * 2); q.set(this.i); this.i = q; } this.i[this.nx++] = a; this.i[this.nx++] = b; this.i[this.nx++] = c; }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }
  /** flat face with 3 or 4 corners, counter-clockwise from outside. `lines`: bit k = pencil line on the side k -> k+1. `foot`: shade of the first two corners */
  face(q: readonly V3[], lines = 15, foot = 1) {
    const n = q.length, a = q[0], b = q[1], d = q[n - 1], N = unit(cross(sub(b, a), sub(d, a))), at = (k: number, p: V3) => { if (k >= n || !((lines >> k) & 1)) return 99; const s = q[k], e = q[(k + 1) % n], x = e[0] - s[0], y = e[1] - s[1], z = e[2] - s[2], l = x * x + y * y + z * z || 1, t = ((p[0] - s[0]) * x + (p[1] - s[1]) * y + (p[2] - s[2]) * z) / l; return Math.min(98, Math.hypot(p[0] - s[0] - x * t, p[1] - s[1] - y * t, p[2] - s[2] - z * t)); };
    const v = this.nv; for (let i = 0; i < n; i++) { const p = q[i]; this.vert(p[0], p[1], p[2], N[0], N[1], N[2], at(0, p), at(1, p), at(2, p), at(3, p), i < 2 ? foot : 1); } this.tri(v, v + 1, v + 2); if (n > 3) this.tri(v, v + 2, v + 3);
  }
  /** bar with a rectangular section from a to b; `w` across (horizontal), `h` along up */
  beam(a: V3, b: V3, w: number, h: number, up: V3 = [0, 1, 0], caps = true, lines = true) {
    const d = unit(sub(b, a)); let s = cross(d, up); if (len(s) < 1e-3) s = cross(d, [1, 0, 0]); s = unit(s); const u = unit(cross(s, d)), P = (p: V3, i: number, j: number): V3 => [p[0] + s[0] * i * w / 2 + u[0] * j * h / 2, p[1] + s[1] * i * w / 2 + u[1] * j * h / 2, p[2] + s[2] * i * w / 2 + u[2] * j * h / 2], L = lines ? 5 : 0;
    this.face([P(a, 1, 1), P(b, 1, 1), P(b, -1, 1), P(a, -1, 1)], L); this.face([P(a, -1, -1), P(b, -1, -1), P(b, 1, -1), P(a, 1, -1)], L); this.face([P(a, 1, -1), P(b, 1, -1), P(b, 1, 1), P(a, 1, 1)], L); this.face([P(a, -1, 1), P(b, -1, 1), P(b, -1, -1), P(a, -1, -1)], L);
    if (caps) { this.face([P(a, -1, -1), P(a, 1, -1), P(a, 1, 1), P(a, -1, 1)], lines ? 15 : 0); this.face([P(b, 1, -1), P(b, -1, -1), P(b, -1, 1), P(b, 1, 1)], lines ? 15 : 0); }
  }
  /** long flat strip that carries up to four lines along it, at `at[k]` metres from its middle (track beds: two edges, two rails): the price of a plain one */
  lined(a: V3, b: V3, e: V3, d: V3, w: number, at: readonly number[]) {
    const N = unit(cross(sub(b, a), sub(d, a))), v = this.nv; for (const [p, o] of [[a, -w], [b, -w], [e, w], [d, w]] as const) this.vert(p[0], p[1], p[2], N[0], N[1], N[2], o - (at[0] ?? 99), o - (at[1] ?? 99), o - (at[2] ?? 99), o - (at[3] ?? 99)); this.quad(v, v + 1, v + 2, v + 3);
  }
  /** thin rail from a to b seen from both sides and from above: two slopes that meet on top, `w` wide and `h` high below a and b */
  ridge(a: V3, b: V3, w: number, h: number) {
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, x = ((b[2] - a[2]) / l) * w * 0.5, z = (-(b[0] - a[0]) / l) * w * 0.5; this.face([[a[0] + x, a[1] - h, a[2] + z], [b[0] + x, b[1] - h, b[2] + z], b, a], 0); this.face([a, b, [b[0] - x, b[1] - h, b[2] - z], [a[0] - x, a[1] - h, a[2] - z]], 0);
  }
  /** upright thin post with three sides */
  stick(p: V3, h: number, r: number) { const C = [[0, 1], [0.87, -0.5], [-0.87, -0.5]]; for (let i = 0; i < 3; i++) { const a = C[i], b = C[(i + 1) % 3]; this.face([[p[0] + a[0] * r, p[1], p[2] + a[1] * r], [p[0] + b[0] * r, p[1], p[2] + b[1] * r], [p[0] + b[0] * r, p[1] + h, p[2] + b[1] * r], [p[0] + a[0] * r, p[1] + h, p[2] + a[1] * r]], 0); } }
  /** upright block: centre, half sizes along (tx,tz) and across it, narrower at the top by the shares `top` (along) and `top2` (across) */
  post(x: number, y0: number, y1: number, z: number, tx: number, tz: number, hl: number, hw: number, top = 1, top2 = top, foot = 0.92, lid = true) {
    const nx = -tz, nz = tx, P = (i: number, j: number, y: number, k: number, m: number): V3 => [x + tx * i * hl * k + nx * j * hw * m, y, z + tz * i * hl * k + nz * j * hw * m], C = [[1, 1], [1, -1], [-1, -1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const [a, b] = C[i], [c, d] = C[(i + 1) % 4]; this.face([P(a, b, y0, 1, 1), P(c, d, y0, 1, 1), P(c, d, y1, top, top2), P(a, b, y1, top, top2)], 15, foot); }
    if (lid) this.face([P(1, 1, y1, top, top2), P(1, -1, y1, top, top2), P(-1, -1, y1, top, top2), P(-1, 1, y1, top, top2)]);
  }
  /** round bar along a polyline: cables */
  tube(pts: readonly V3[], r: number, sides = 6) {
    let ref: V3 = [0, 1, 0], last = -1; const n = pts.length;
    for (let i = 0; i < n; i++) {
      const d = unit(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)])); if (Math.abs(d[0] * ref[0] + d[1] * ref[1] + d[2] * ref[2]) > 0.95) ref = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]; const s = unit(cross(d, ref)), u = cross(s, d), v = this.nv;
      for (let k = 0; k < sides; k++) { const a = (k / sides) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), x = s[0] * c + u[0] * q, y = s[1] * c + u[1] * q, z = s[2] * c + u[2] * q; this.vert(pts[i][0] + x * r, pts[i][1] + y * r, pts[i][2] + z * r, x, y, z); }
      if (last >= 0) for (let k = 0; k < sides; k++) { const j = (k + 1) % sides; this.quad(last + k, v + k, v + j, last + j); } last = v;
    }
  }
  done(): LandMesh { return { position: this.p.slice(0, this.nv * 3), normal: this.n.slice(0, this.nv * 4), color: this.c.slice(0, this.nv * 4), aE: this.e.slice(0, this.nv * 4), index: this.nv < 65536 ? Uint16Array.from(this.i.subarray(0, this.nx)) : this.i.slice(0, this.nx) }; }
}

/** one drawing in n x n squares over a block: what is only seen from nearby is culled square by square */
export class Sheets {
  private pens: Pen[];
  constructor(private n: number, private w: number, private d: number) { this.pens = Array.from({ length: n * n }, () => new Pen()); }
  at(x: number, z: number): Pen { const f = (v: number, s: number) => Math.min(this.n - 1, Math.max(0, Math.floor((v / s + 0.5) * this.n))); return this.pens[f(z, this.d) * this.n + f(x, this.w)]; }
  done(): LandMesh[] { return this.pens.filter((p) => p.nx).map((p) => p.done()); }
}
