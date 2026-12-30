/** Growing arrays of one cell. 32 bytes per corner; no three.js in here, the worker shall start quickly. */
type Arr = Float32Array | Int8Array | Uint8Array | Uint16Array | Uint32Array;
const grow = <T extends Arr>(a: T, n: number): T => { if (n <= a.length) return a; const b = new (a.constructor as new (n: number) => T)(Math.max(n, a.length * 2)); b.set(a as never); return b; };
/** units per metre of the edge distances; `FAR` = no line; heights above the ground floor are stored with this offset, they may be negative */
export const EU = 64, FAR = 1000, V0 = 100;

export interface MeshData { /** x,y,z,0 in units of `scale` metres, y over `y0` */ pos: Int16Array<ArrayBuffer>; nor: Int8Array<ArrayBuffer>; col: Uint8Array<ArrayBuffer>; edge: Uint16Array<ArrayBuffer>; fac: Uint8Array<ArrayBuffer>; idx: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>; scale: number; y0: number; /** half extents in units */ box: number[]; /** number of indices of the big houses, which come first (far cells) */ cut: number }

export class Shell {
  private p = new Float32Array(3 * 16384); private n = new Int8Array(4 * 16384); private c = new Uint8Array(4 * 16384); private e = new Uint16Array(4 * 16384); private f = new Uint32Array(2 * 16384); private i = new Uint32Array(3 * 16384); nv = 0; ni = 0;
  private r = 0; private g = 0; private b = 0; private part = 0; /** facade bytes of the next corners, see glass.ts */ readonly w = new Uint8Array(8); private w2 = new Uint32Array(this.w.buffer);
  /** the buffers are kept from cell to cell, done() hands out copies */
  reset() { this.nv = this.ni = 0; this.w.fill(0); return this; }
  ink(rgb: number, part = 0) { this.r = rgb >> 16; this.g = (rgb >> 8) & 255; this.b = rgb & 255; this.part = part; }
  /** a..d = metres to up to four edges with a pencil line, k = brightness */
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, a: number, b: number, c: number, d: number, k = 1): number {
    const i = this.nv++; if (i * 2 + 2 > this.f.length) { this.p = grow(this.p, i * 3 + 3); this.n = grow(this.n, i * 4 + 4); this.c = grow(this.c, i * 4 + 4); this.e = grow(this.e, i * 4 + 4); this.f = grow(this.f, i * 2 + 2); }
    const p = this.p, n = this.n, q = this.c, e = this.e, i3 = i * 3, i4 = i * 4; p[i3] = x; p[i3 + 1] = y; p[i3 + 2] = z; n[i4] = Math.round(nx * 127); n[i4 + 1] = Math.round(ny * 127); n[i4 + 2] = Math.round(nz * 127); q[i4] = this.r * k; q[i4 + 1] = this.g * k; q[i4 + 2] = this.b * k; q[i4 + 3] = this.part;
    e[i4] = a * EU; e[i4 + 1] = b * EU; e[i4 + 2] = c * EU; e[i4 + 3] = d * EU; this.f[i * 2] = this.w2[0]; this.f[i * 2 + 1] = this.w2[1]; return i;
  }
  t(a: number, b: number, c: number) { const n = this.ni; if (n + 3 > this.i.length) this.i = grow(this.i, n + 3); this.i[n] = a; this.i[n + 1] = b; this.i[n + 2] = c; this.ni = n + 3; }
  q(a: number, b: number, c: number, d: number) { this.t(a, b, c); this.t(a, c, d); }
  /** upright quad between two points, outside on the left of b -> a; lines on the chosen sides */
  strip(ax: number, az: number, bx: number, bz: number, y0: number, ya: number, yb: number, o: { left?: boolean; right?: boolean; top?: boolean; foot?: boolean; grad?: number } = {}) {
    const L = Math.hypot(bx - ax, bz - az) || 1, nx = (bz - az) / L, nz = -(bx - ax) / L, l = o.left === false ? FAR : 0, r = o.right === false ? FAR : 0, k = 1 - (o.grad ?? 0), t = o.top === false ? FAR : 0, f = o.foot ? 0 : FAR;
    this.q(this.v(bx, y0, bz, nx, 0, nz, l, l + L, t + yb - y0, f, k), this.v(ax, y0, az, nx, 0, nz, l + L, r, t + ya - y0, f, k), this.v(ax, ya, az, nx, 0, nz, l + L, r, t, f + ya - y0), this.v(bx, yb, bz, nx, 0, nz, l, l + L, t, f + yb - y0));
  }
  /** box without underside: centre x,z, foot y, (tx,tz) = direction of its length */
  box(x: number, y: number, z: number, tx: number, tz: number, l: number, h: number, w: number, grad = 0.08) {
    const ax = (tx * l) / 2, az = (tz * l) / 2, bx = (-tz * w) / 2, bz = (tx * w) / 2, P = [x - ax - bx, z - az - bz, x + ax - bx, z + az - bz, x + ax + bx, z + az + bz, x - ax + bx, z - az + bz], Y = y + h;
    for (let i = 0; i < 4; i++) { const j = (i + 1) & 3; this.strip(P[i * 2], P[i * 2 + 1], P[j * 2], P[j * 2 + 1], y, Y, Y, { grad }); }
const T = (i: number, a: number, c: number) => this.v(P[i * 2], Y, P[i * 2 + 1], 0, 1, 0, a, l - a, c, w - c); this.q(T(3, 0, w), T(2, l, w), T(1, l, 0), T(0, 0, 0));
  }
  done(): MeshData | null {
    const n = this.nv; if (!this.ni) return null; const p = this.p; let y0 = Infinity, y1 = -Infinity, r = 0; for (let i = 0; i < n * 3; i += 3) { const x = Math.abs(p[i]), y = p[i + 1], z = Math.abs(p[i + 2]); if (x > r) r = x; if (z > r) r = z; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const mid = (y0 + y1) / 2, scale = Math.max(r, y1 - mid, 1) / 32760, pos = new Int16Array(n * 4), k = 1 / scale, box = [0, 0, 0]; for (let i = 0, j = 0; i < n * 3; i += 3, j += 4) { const X = Math.round(p[i] * k), Y = Math.round((p[i + 1] - mid) * k), Z = Math.round(p[i + 2] * k); pos[j] = X; pos[j + 1] = Y; pos[j + 2] = Z; if (Math.abs(X) > box[0]) box[0] = Math.abs(X); if (Math.abs(Y) > box[1]) box[1] = Math.abs(Y); if (Math.abs(Z) > box[2]) box[2] = Math.abs(Z); }
    return { pos, nor: this.n.slice(0, n * 4), col: this.c.slice(0, n * 4), edge: this.e.slice(0, n * 4), fac: new Uint8Array(this.f.slice(0, n * 2).buffer), idx: n < 65536 ? new Uint16Array(this.i.subarray(0, this.ni)) : this.i.slice(0, this.ni), scale, y0: mid, box, cut: this.ni };
  }
}
