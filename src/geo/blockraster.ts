/** Byte raster over one block: constant-time "what is at this point" for the building and scenery builders. */
import type { Rect } from './frame';

const pool = new Map<string, Uint8Array>();
const HITS = new Float64Array(4096);
export class BlockRaster {
  readonly nx: number; readonly nz: number; readonly data: Uint8Array;
  readonly x0: number; readonly z0: number; private readonly k: number;
  /** @param reuse name of a buffer that is recycled from block to block (big rasters cost more to allocate than to fill) */
  constructor(rect: Rect, readonly px: number, margin = 0, fill = 0, reuse?: string) {
    this.x0 = rect.x0 - margin; this.z0 = rect.z0 - margin; this.k = 1 / px;
    this.nx = Math.ceil((rect.x1 - rect.x0 + 2 * margin) / px); this.nz = Math.ceil((rect.z1 - rect.z0 + 2 * margin) / px);
    const n = this.nx * this.nz, old = reuse ? pool.get(reuse) : undefined; if (old && old.length >= n) this.data = old.subarray(0, n).fill(fill); else { this.data = new Uint8Array(n); if (fill) this.data.fill(fill); if (reuse) pool.set(reuse, this.data); }
  }
  /** index of the pixel containing the point, -1 outside */
  index(x: number, z: number): number {
    const i = Math.floor((x - this.x0) * this.k), j = Math.floor((z - this.z0) * this.k);
    return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i;
  }
  at(x: number, z: number, outside = 0): number { const i = this.index(x, z); return i < 0 ? outside : this.data[i]; }

  private span(row: number, a: number, b: number, v: number, max: boolean) {
    const i0 = Math.max(0, Math.ceil(a)), i1 = Math.min(this.nx - 1, Math.floor(b)); if (i1 < i0) return;
    const o = row * this.nx, d = this.data;
    if (!max) { d.fill(v, o + i0, o + i1 + 1); return; }
    for (let i = o + i0; i <= o + i1; i++) if (d[i] < v) d[i] = v;
  }
  /** even-odd fill at pixel centres; with `max` a pixel only ever grows */
  polygon(rings: ArrayLike<number>[], v: number, max = false) {
    let lo = Infinity, hi = -Infinity; const h = HITS, k = this.k;
    for (const r of rings) for (let i = 1; i < r.length; i += 2) { const z = r[i]; if (z < lo) lo = z; if (z > hi) hi = z; }
    const j0 = Math.max(0, Math.ceil((lo - this.z0) * k - 0.5)), j1 = Math.min(this.nz - 1, Math.floor((hi - this.z0) * k - 0.5));
    for (let j = j0; j <= j1; j++) {
      const z = this.z0 + (j + 0.5) * this.px; let n = 0;
      for (let q = 0; q < rings.length; q++) {
        const r = rings[q], m = r.length; let px = r[m - 2], pz = r[m - 1];
        for (let i = 0; i < m; i += 2) {
          const x = r[i], y = r[i + 1];
          if (pz <= z !== y <= z && n < 4096) { const t = (px + ((z - pz) / (y - pz)) * (x - px) - this.x0) * k - 0.5; let a = n++; while (a > 0 && h[a - 1] > t) { h[a] = h[a - 1]; a--; } h[a] = t; }
          px = x; pz = y;
        }
      }
      for (let q = 0; q + 1 < n; q += 2) this.span(j, h[q], h[q + 1], v, max);
    }
  }
  /** one triangle; made for ground meshes with 100k small ones */
  triangle(ax: number, az: number, bx: number, bz: number, cx: number, cz: number, v: number) {
    const k = this.k, ox = this.x0, oz = this.z0; let t: number; ax = (ax - ox) * k - 0.5; bx = (bx - ox) * k - 0.5; cx = (cx - ox) * k - 0.5; az = (az - oz) * k - 0.5; bz = (bz - oz) * k - 0.5; cz = (cz - oz) * k - 0.5;
    if (bz < az) { t = ax; ax = bx; bx = t; t = az; az = bz; bz = t; } if (cz < az) { t = ax; ax = cx; cx = t; t = az; az = cz; cz = t; } if (cz < bz) { t = bx; bx = cx; cx = t; t = bz; bz = cz; cz = t; }
    const j0 = Math.max(0, Math.ceil(az)), j1 = Math.min(this.nz - 1, Math.floor(cz)), d = this.data, nx = this.nx;
    for (let j = j0; j <= j1; j++) {
      const p = cz > az ? ax + ((cx - ax) * (j - az)) / (cz - az) : ax, q = j < bz ? ax + ((bx - ax) * (j - az)) / (bz - az) : cz > bz ? bx + ((cx - bx) * (j - bz)) / (cz - bz) : bx;
      const i0 = Math.max(0, Math.ceil(p < q ? p : q)), i1 = Math.min(nx - 1, Math.floor(p < q ? q : p)), o = j * nx; for (let i = o + i0; i <= o + i1; i++) d[i] = v;
    }
  }
  private q = new Float64Array(8);
  line(pts: ArrayLike<number>, half: number, v: number, max = false) {
    const q = this.q, one = [q];
    for (let i = 2; i < pts.length; i += 2) {
      const ax = pts[i - 2], az = pts[i - 1], bx = pts[i], bz = pts[i + 1], l = Math.hypot(bx - ax, bz - az); if (l < 1e-6) continue;
      const nx = (-(bz - az) / l) * half, nz = ((bx - ax) / l) * half;
      q[0] = ax + nx; q[1] = az + nz; q[2] = bx + nx; q[3] = bz + nz; q[4] = bx - nx; q[5] = bz - nz; q[6] = ax - nx; q[7] = az - nz; this.polygon(one, v, max);
      if (i > 2) this.disc(ax, az, half, v, max);
    }
  }
  disc(x: number, z: number, r: number, v: number, max = false) {
    const j0 = Math.max(0, Math.ceil((z - r - this.z0) * this.k - 0.5)), j1 = Math.min(this.nz - 1, Math.floor((z + r - this.z0) * this.k - 0.5));
    for (let j = j0; j <= j1; j++) { const dz = this.z0 + (j + 0.5) * this.px - z, w = Math.sqrt(Math.max(0, r * r - dz * dz)); this.span(j, (x - w - this.x0) * this.k - 0.5, (x + w - this.x0) * this.k - 0.5, v, max); }
  }
}

/** Segments bucketed in a flat grid (no maps, no sets): neighbour queries for ~200k building edges. */
export class EdgeGrid {
  readonly nx: number; readonly nz: number; private start: Uint32Array; private items: Uint32Array;
  constructor(readonly rect: Rect, readonly size: number, readonly seg: Float64Array, readonly n: number) {
    this.nx = Math.ceil((rect.x1 - rect.x0) / size) + 1; this.nz = Math.ceil((rect.z1 - rect.z0) / size) + 1;
    const cnt = new Uint32Array(this.nx * this.nz + 1), nx = this.nx, box = new Int32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const a = i * 4, xa = seg[a], za = seg[a + 1], xb = seg[a + 2], zb = seg[a + 3], c0 = (box[a] = this.col(xa < xb ? xa : xb)), c1 = (box[a + 1] = this.col(xa < xb ? xb : xa)), r0 = (box[a + 2] = this.row(za < zb ? za : zb)), r1 = (box[a + 3] = this.row(za < zb ? zb : za));
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) cnt[r * nx + c + 1]++;
    }
    for (let i = 1; i < cnt.length; i++) cnt[i] += cnt[i - 1];
    this.start = cnt; this.items = new Uint32Array(cnt[cnt.length - 1]); const at = cnt.slice();
    for (let i = 0; i < n; i++) { const a = i * 4; for (let r = box[a + 2]; r <= box[a + 3]; r++) for (let c = box[a]; c <= box[a + 1]; c++) this.items[at[r * nx + c]++] = i; }
  }
  private col(x: number) { const i = Math.floor((x - this.rect.x0) / this.size); return i < 0 ? 0 : i >= this.nx ? this.nx - 1 : i; }
  private row(z: number) { const i = Math.floor((z - this.rect.z0) / this.size); return i < 0 ? 0 : i >= this.nz ? this.nz - 1 : i; }
  private seen = new Uint32Array(0); private stamp = 0;
  /** ids of segments whose buckets touch the box; the returned array is reused */
  readonly out: number[] = [];
  query(x0: number, z0: number, x1: number, z1: number): number[] {
    if (this.seen.length < this.n) this.seen = new Uint32Array(this.n);
    const t = ++this.stamp, o = this.out, c0 = this.col(x0), c1 = this.col(x1), r1 = this.row(z1); o.length = 0;
    for (let r = this.row(z0); r <= r1; r++) for (let c = c0; c <= c1; c++) { const k = r * this.nx + c; for (let q = this.start[k]; q < this.start[k + 1]; q++) { const i = this.items[q]; if (this.seen[i] !== t) { this.seen[i] = t; o.push(i); } } }
    return o;
  }
}

export function pointIn(rings: ArrayLike<number>[], x: number, z: number): boolean {
  let c = false;
  for (const r of rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const a = r[i + 1], b = r[j + 1]; if (a > z !== b > z && x < ((r[j] - r[i]) * (z - a)) / (b - a) + r[i]) c = !c; }
  return c;
}
/** FNV-1a */
export function hashStr(s: string): number { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); return (h ^ (h >>> 12)) >>> 0; }
