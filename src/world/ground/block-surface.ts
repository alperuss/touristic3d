/** Terrain, materials and water of a whole block in one frame (origin = block centre). */
import { CELLS, GRID, type BlockData } from '../../contracts';
import { NONE } from './geometry';
import { fillTri, Lattice } from './mesh';

export interface BlockInput {
  cx: number; cz: number; w: number; d: number; cells: { cx: number; cz: number; w: number; d: number; height: Float32Array; ground: { v: Float32Array; index: Uint32Array; range: Uint32Array }; water: { v: Float32Array; index: Uint32Array } }[];
}
export function blockInput(b: BlockData, box: { cx: number; cz: number; w: number; d: number }): BlockInput { return { ...box, cells: b.cells.map((c) => ({ cx: c.cx, cz: c.cz, w: c.w, d: c.d, height: c.height, ground: c.ground, water: { v: c.water.v, index: c.water.index } })) }; }
const WATER = 254;
export class BlockSurface {
  readonly lat: Lattice; readonly ras: Uint8Array; readonly N: number;
  constructor(readonly b: BlockInput, N = 1024) {
    const n = b.cells.length === 1 ? GRID + 1 : CELLS * GRID + 1, h = new Float32Array(n * n), g = GRID + 1, sx = b.w / (n - 1), sz = b.d / (n - 1); this.N = N; this.ras = new Uint8Array(N * N).fill(NONE);
    for (const c of b.cells) {
      const ox = c.cx - b.cx, oz = c.cz - b.cz, i0 = Math.round((ox - c.w / 2 + b.w / 2) / sx), j0 = Math.round((oz - c.d / 2 + b.d / 2) / sz); for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) h[(j0 + j) * n + i0 + i] = c.height[j * g + i];
      const { v, index, range } = c.ground; for (let m = 0; m + 1 < range.length; m++) for (let i = range[m]; i < range[m + 1]; i += 3) { const a = index[i] * 2, e = index[i + 1] * 2, f = index[i + 2] * 2; fillTri(this.ras, N, b.w, b.d, -b.w / 2, -b.d / 2, v[a] + ox, v[a + 1] + oz, v[e] + ox, v[e + 1] + oz, v[f] + ox, v[f + 1] + oz, m); }
      const w = c.water; for (let i = 0; i < w.index.length; i += 3) { const a = w.index[i] * 3, e = w.index[i + 1] * 3, f = w.index[i + 2] * 3; fillTri(this.ras, N, b.w, b.d, -b.w / 2, -b.d / 2, w.v[a] + ox, w.v[a + 2] + oz, w.v[e] + ox, w.v[e + 2] + oz, w.v[f] + ox, w.v[f + 2] + oz, WATER); for (const k of [a, e, f]) this.level.push(w.v[k] + ox, w.v[k + 1], w.v[k + 2] + oz); }
    }
    this.lat = new Lattice(h, n, n, b.w, b.d);
  }
  private level: number[] = [];
  mat(x: number, z: number): number { const i = Math.floor(((x + this.b.w / 2) / this.b.w) * this.N), j = Math.floor(((z + this.b.d / 2) / this.b.d) * this.N); return i < 0 || j < 0 || i >= this.N || j >= this.N ? NONE : this.ras[j * this.N + i]; }
  wet(x: number, z: number) { return this.mat(x, z) === WATER; }
  inside(x: number, z: number, m = 0) { return Math.abs(x) <= this.b.w / 2 + m && Math.abs(z) <= this.b.d / 2 + m; }
  waterY(x: number, z: number): number { let b = 1e12, y = this.lat.y(x, z) - 1.5; for (let i = 0; i < this.level.length; i += 3) { const d = (this.level[i] - x) ** 2 + (this.level[i + 2] - z) ** 2; if (d < b) { b = d; y = this.level[i + 1]; } } return y; }
}
