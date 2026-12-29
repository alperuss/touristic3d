/** Growable typed-array writers. `Shell` = indexed triangles with packed facade words, `Kit` = oriented boxes/cylinders drawn by instancing. */
export const UVU = 50 /* units per metre */, UV0 = 300 /* v offset, m */;
const grow = <T extends Float32Array | Int8Array | Int16Array | Uint16Array | Uint32Array | Uint8Array>(a: T, n: number): T => { if (n <= a.length) return a; const b = new (a.constructor as new (n: number) => T)(Math.max(n, a.length * 2)); b.set(a as never); return b; };

export class Shell {
  pos = new Float32Array(3 * 8192); nor = new Int8Array(4 * 8192); uv = new Int16Array(2 * 8192); dat = new Uint32Array(8 * 8192); idx = new Uint32Array(3 * 8192); nv = 0; ni = 0;
  readonly w = new Uint32Array(8); minY = Infinity; maxY = -Infinity;
  set(w: Uint32Array) { this.w.set(w); }
  /** plain surface: colour and material id only */
  plain(rgb: number, mat: number, age = 128) { this.w.fill(0); this.w[0] = ((rgb >> 16) & 255) | (rgb & 0xff00) | ((rgb & 255) << 16) | (mat << 24); this.w[4] = age << 24; }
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
  pos = new Float32Array(3 * 1024); rot = new Int16Array(4 * 1024); size = new Uint16Array(4 * 1024); col = new Uint8Array(4 * 1024); n = 0; /** instances that matter from afar come first after sort() */ major = 0; rank = new Uint8Array(1024);
  /** (tx,tz) = local x axis (to the right seen from outside), outward = local z */
  add(rank: 0 | 1, x: number, y: number, z: number, tx: number, tz: number, w: number, h: number, d: number, kind: K, rgb: number, param = 0, pitch = 0) {
    if (w < 0.004 || h < 0.004 || d < 0.004) return; const i = this.n++;
    if (i >= this.rank.length) { const m = i * 2; this.pos = grow(this.pos, m * 3); this.rot = grow(this.rot, m * 4); this.size = grow(this.size, m * 4); this.col = grow(this.col, m * 4); this.rank = grow(this.rank, m); }
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.rot[i * 4] = Math.round(tx * 32767); this.rot[i * 4 + 1] = Math.round(tz * 32767); this.rot[i * 4 + 2] = Math.round(Math.cos(pitch) * 32767); this.rot[i * 4 + 3] = Math.round(Math.sin(pitch) * 32767);
    this.size[i * 4] = Math.min(65535, Math.round(w / SQ)); this.size[i * 4 + 1] = Math.min(65535, Math.round(h / SQ)); this.size[i * 4 + 2] = Math.min(65535, Math.round(d / SQ)); this.size[i * 4 + 3] = kind;
    this.col[i * 4] = rgb >> 16; this.col[i * 4 + 1] = (rgb >> 8) & 255; this.col[i * 4 + 2] = rgb & 255; this.col[i * 4 + 3] = param; this.rank[i] = rank;
  }
  done() {
    const o = { pos: new Float32Array(this.n * 3), rot: new Int16Array(this.n * 4), size: new Uint16Array(this.n * 4), col: new Uint8Array(this.n * 4), n: this.n, major: 0 }; let k = 0;
    for (let r = 0; r < 2; r++) { for (let i = 0; i < this.n; i++) if (this.rank[i] === r) { o.pos.set(this.pos.subarray(i * 3, i * 3 + 3), k * 3); o.rot.set(this.rot.subarray(i * 4, i * 4 + 4), k * 4); o.size.set(this.size.subarray(i * 4, i * 4 + 4), k * 4); o.col.set(this.col.subarray(i * 4, i * 4 + 4), k * 4); k++; } if (!r) o.major = k; }
    return o;
  }
}
export interface ShellData { pos: Float32Array<ArrayBuffer>; nor: Int8Array<ArrayBuffer>; uv: Int16Array<ArrayBuffer>; dat: Uint32Array<ArrayBuffer>; idx: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer> }
export type KitData = ReturnType<Kit['done']>;

/** bakes a box into a shell (far lods have no instanced parts); bottom face omitted */
export function bakeBox(s: Shell, x: number, y: number, z: number, tx: number, tz: number, w: number, h: number, d: number) {
  const nx = -tz, nz = tx; // outward = right x up turned: T = up x N  =>  N = (-Tz, Tx)
  const P = (a: number, b: number, c: number) => [x + tx * w * a + nx * d * c, y + h * b, z + tz * w * a + nz * d * c] as const;
  const F = (p: readonly (readonly number[])[], n: number[], us: number, vs: number) => { const uv = [[0, 0], [us, 0], [us, vs], [0, vs]], i = p.map((q, k) => s.v(q[0], q[1], q[2], n[0], n[1], n[2], uv[k][0], uv[k][1])); s.q(i[0], i[1], i[2], i[3]); };
  F([P(-0.5, 0, 1), P(0.5, 0, 1), P(0.5, 1, 1), P(-0.5, 1, 1)], [nx, 0, nz], w, h); F([P(0.5, 0, 0), P(-0.5, 0, 0), P(-0.5, 1, 0), P(0.5, 1, 0)], [-nx, 0, -nz], w, h);
  F([P(0.5, 0, 1), P(0.5, 0, 0), P(0.5, 1, 0), P(0.5, 1, 1)], [tx, 0, tz], d, h); F([P(-0.5, 0, 0), P(-0.5, 0, 1), P(-0.5, 1, 1), P(-0.5, 1, 0)], [-tx, 0, -tz], d, h);
  F([P(-0.5, 1, 1), P(0.5, 1, 1), P(0.5, 1, 0), P(-0.5, 1, 0)], [0, 1, 0], w, d);
}
