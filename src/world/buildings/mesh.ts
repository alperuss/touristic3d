/** Growable typed-array writers. `Shell` = indexed triangles with packed facade words, `Kit` = oriented boxes/cylinders drawn by instancing. */
export const UVU = 50 /* units per metre */, UV0 = 300 /* v offset, m */;
const grow = <T extends Float32Array | Int8Array | Int16Array | Uint16Array | Uint32Array | Uint8Array>(a: T, n: number): T => { if (n <= a.length) return a; const b = new (a.constructor as new (n: number) => T)(Math.max(n, a.length * 2)); b.set(a as never); return b; };

export class Shell {
  pos = new Float32Array(3 * 8192); nor = new Int8Array(4 * 8192); uv = new Int16Array(2 * 8192); dat = new Uint32Array(8 * 8192); idx = new Uint32Array(3 * 8192); nv = 0; ni = 0;
  readonly w = new Uint32Array(8); minY = Infinity; maxY = -Infinity;
  /** the buffers are kept from cell to cell, done() hands out copies */
  reset() { this.nv = this.ni = 0; this.minY = Infinity; this.maxY = -Infinity; return this; }
  set(w: Uint32Array) { this.w.set(w); }
  /** plain surface: colour and material id only */
  plain(rgb: number, mat: number, age = 128) { this.w.fill(0); this.w[0] = ((rgb >> 16) & 255) | (rgb & 0xff00) | ((rgb & 255) << 16) | (mat << 24); this.w[4] = age << 24; }
  /** call after plain(): these faces stand in for the relief part anchored at x,z and vanish while the relief field draws it */
  twin(x: number, z: number) { const u = (v: number) => Math.max(0, Math.min(65535, Math.round((v + 327) * 100))); this.w[5] = u(x) | (u(z) << 16); this.w[7] = 0x80000000; }
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    const i = this.nv++; if (i * 8 + 8 > this.dat.length) { this.pos = grow(this.pos, i * 3 + 3); this.nor = grow(this.nor, i * 4 + 4); this.uv = grow(this.uv, i * 2 + 2); this.dat = grow(this.dat, i * 8 + 8); }
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.nor[i * 4] = Math.round(nx * 127); this.nor[i * 4 + 1] = Math.round(ny * 127); this.nor[i * 4 + 2] = Math.round(nz * 127);
    this.uv[i * 2] = Math.max(-32767, Math.min(32767, Math.round(u * UVU))); this.uv[i * 2 + 1] = Math.max(-32767, Math.min(32767, Math.round((v - UV0) * UVU))); this.dat.set(this.w, i * 8);
    if (y < this.minY) this.minY = y; if (y > this.maxY) this.maxY = y; return i;
  }
  t(a: number, b: number, c: number) { const n = this.ni; if (n + 3 > this.idx.length) this.idx = grow(this.idx, n + 3); this.idx[n] = a; this.idx[n + 1] = b; this.idx[n + 2] = c; this.ni += 3; }
  q(a: number, b: number, c: number, d: number) { this.t(a, b, c); this.t(a, c, d); }
  done(): ShellData { return { pos: new Float32Array(this.pos.subarray(0, this.nv * 3)), nor: new Int8Array(this.nor.subarray(0, this.nv * 4)), uv: new Int16Array(this.uv.subarray(0, this.nv * 2)), dat: new Uint32Array(this.dat.subarray(0, this.nv * 8)), idx: this.nv < 65536 ? new Uint16Array(this.idx.subarray(0, this.ni)) : new Uint32Array(this.idx.subarray(0, this.ni)) }; }
}

/** surface look of a box, see kit shader */
export const enum K { Paint, Stone, Iron, Louvre, Fabric, Rail, Sign, Glass, AcFront, Door, Solar, Window, Plant, Concrete, Cloth, Lamp, Clay, GlassRail, Brick, Zinc, Dark, Slate, FabricPlain }
/** size quantum: 4 mm, up to 262 m */
export const SQ = 0.004;
/** Unit solids: x -0.5..0.5, y 0..1, z 0..1 (z = away from the wall), scaled by size, pitched about local x, turned to the wall. */
export class Kit {
  pos = new Float32Array(3 * 1024); rot = new Int16Array(4 * 1024); size = new Uint16Array(4 * 1024); col = new Uint8Array(4 * 1024); n = 0; rank = new Uint8Array(1024);
  reset() { this.n = 0; return this; }
  /** (tx,tz) = local x axis (to the right seen from outside), outward = local z */
  add(rank: 0 | 1, x: number, y: number, z: number, tx: number, tz: number, w: number, h: number, d: number, kind: K, rgb: number, param = 0, pitch = 0) {
    if (w < 0.004 || h < 0.004 || d < 0.004) return; const i = this.n++;
    if (i >= this.rank.length) { const m = i * 2; this.pos = grow(this.pos, m * 3); this.rot = grow(this.rot, m * 4); this.size = grow(this.size, m * 4); this.col = grow(this.col, m * 4); this.rank = grow(this.rank, m); }
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.rot[i * 4] = Math.round(tx * 32767); this.rot[i * 4 + 1] = Math.round(tz * 32767); this.rot[i * 4 + 2] = Math.round(Math.cos(pitch) * 32767); this.rot[i * 4 + 3] = Math.round(Math.sin(pitch) * 32767);
    this.size[i * 4] = Math.min(65535, Math.round(w / SQ)); this.size[i * 4 + 1] = Math.min(65535, Math.round(h / SQ)); this.size[i * 4 + 2] = Math.min(65535, Math.round(d / SQ)); this.size[i * 4 + 3] = kind;
    this.col[i * 4] = rgb >> 16; this.col[i * 4 + 1] = (rgb >> 8) & 255; this.col[i * 4 + 2] = rgb & 255; this.col[i * 4 + 3] = param; this.rank[i] = rank;
  }
  /** sorted by 40 m chunk, important parts first inside each chunk */
  done(): KitData {
    const n = this.n, C = 40, key = new Float64Array(n), ord = new Uint32Array(n); for (let i = 0; i < n; i++) { key[i] = ((Math.floor(this.pos[i * 3] / C) + 512) * 1024 + Math.floor(this.pos[i * 3 + 2] / C) + 512) * 2 + this.rank[i]; ord[i] = i; }
    ord.sort((a, b) => key[a] - key[b]); const o: KitData = { n, pos: new Float32Array(n * 3), rot: new Int16Array(n * 4), size: new Uint16Array(n * 4), col: new Uint8Array(n * 4), chunk: new Float32Array(0) }, ch: number[] = [];
    let cur = -1, major = 0, x0 = 0, x1 = 0, z0 = 0, z1 = 0, start = 0; const close = (end: number) => { if (cur >= 0) ch.push(start, start + major, end, x0, x1, z0, z1); };
    for (let k = 0; k < n; k++) { const i = ord[k], c = Math.floor(key[i] / 2), x = this.pos[i * 3], z = this.pos[i * 3 + 2]; if (c !== cur) { close(k); cur = c; start = k; major = 0; x0 = x1 = x; z0 = z1 = z; } if (!this.rank[i]) major++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
      o.pos.set(this.pos.subarray(i * 3, i * 3 + 3), k * 3); o.rot.set(this.rot.subarray(i * 4, i * 4 + 4), k * 4); o.size.set(this.size.subarray(i * 4, i * 4 + 4), k * 4); o.col.set(this.col.subarray(i * 4, i * 4 + 4), k * 4); }
    close(n); o.chunk = new Float32Array(ch); return o;
  }
}
/** chunk = [start, end of important parts, end, x0, x1, z0, z1] * chunks */
export interface KitData { n: number; pos: Float32Array<ArrayBuffer>; rot: Int16Array<ArrayBuffer>; size: Uint16Array<ArrayBuffer>; col: Uint8Array<ArrayBuffer>; chunk: Float32Array<ArrayBuffer> }
export interface ShellData { pos: Float32Array<ArrayBuffer>; nor: Int8Array<ArrayBuffer>; uv: Int16Array<ArrayBuffer>; dat: Uint32Array<ArrayBuffer>; idx: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer> }

/** bakes a box into a shell (far lods have no instanced parts); bottom face omitted */
export function bakeBox(s: Shell, x: number, y: number, z: number, tx: number, tz: number, w: number, h: number, d: number) {
  const nx = -tz, nz = tx, ax = tx * w / 2, az = tz * w / 2, bx = nx * d, bz = nz * d, y1 = y + h; // outward = right x up turned: T = up x N  =>  N = (-Tz, Tx)
  const lx = x - ax, lz = z - az, rx = x + ax, rz = z + az, side = (px: number, pz: number, qx: number, qz: number, ux: number, uz: number, l: number) => { const i = s.v(px, y, pz, ux, 0, uz, 0, 0); s.v(qx, y, qz, ux, 0, uz, l, 0); s.v(qx, y1, qz, ux, 0, uz, l, h); s.v(px, y1, pz, ux, 0, uz, 0, h); s.q(i, i + 1, i + 2, i + 3); };
  side(lx + bx, lz + bz, rx + bx, rz + bz, nx, nz, w); side(rx, rz, lx, lz, -nx, -nz, w); side(rx + bx, rz + bz, rx, rz, tx, tz, d); side(lx, lz, lx + bx, lz + bz, -tx, -tz, d);
  const i = s.v(lx + bx, y1, lz + bz, 0, 1, 0, 0, 0); s.v(rx + bx, y1, rz + bz, 0, 1, 0, w, 0); s.v(rx, y1, rz, 0, 1, 0, w, d); s.v(lx, y1, lz, 0, 1, 0, 0, d); s.q(i, i + 1, i + 2, i + 3);
}
