/** What the ground of a cell or of a whole block is made of and how high it lies: shared by streets, water, tracks and bridges. Runs in the land worker. */
import { CELLS, GRID, Mat, type BlockData, type CellData } from '../../contracts';
import { chains, fillTri, Lattice, type Chain } from './lattice';

/** height of the pavement and of everything else that is no road over the carriageway */
export const LIFT = 0.14;
export const NONE = 255;
const LOW = new Set<number>([Mat.Asphalt, Mat.Cobble, Mat.TramBed, Mat.Ballast]), PAVED = new Set<number>([Mat.Sidewalk, Mat.Plaza, Mat.Quay, Mat.Base, Mat.Playground]);
/** carriageway level: +0 */ export const isLow = (m: number) => LOW.has(m);
/** a full kerb height up, with a kerb; the rest (grass, soil...) is flush with pavements and falls to roads without one */ export const isPaved = (m: number) => PAVED.has(m);
export const isRaised = (m: number) => !LOW.has(m);

/** What the worker needs of a cell, cheap to clone. */
export type CellInput = Pick<CellData, 'cx' | 'cz' | 'w' | 'd' | 'height' | 'ground' | 'water' | 'shore' | 'marks' | 'markKind' | 'crossings'> & { built: number /* share of the cell under houses */ };
export function cellInput(c: CellData): CellInput {
  let s = 0; const B = c.buildings; for (let i = 0; i < B.n; i++) { const r = B.ring[i], a = B.ringV[r], b = B.ringV[r + 1]; let q = 0; for (let k = a, p = b - 1; k < b; p = k++) q += B.v[p * 2] * B.v[k * 2 + 1] - B.v[k * 2] * B.v[p * 2 + 1]; s += Math.abs(q) / 2; }
  return { cx: c.cx, cz: c.cz, w: c.w, d: c.d, height: c.height, ground: c.ground, water: c.water, shore: c.shore, marks: c.marks, markKind: c.markKind, crossings: c.crossings, built: s / (c.w * c.d) };
}
export class Surface {
  readonly lat: Lattice; readonly ras: Uint8Array;
  constructor(readonly c: CellInput, readonly N = 512) {
    this.lat = new Lattice(c.height, GRID + 1, GRID + 1, c.w, c.d); const o = (this.ras = new Uint8Array(N * N).fill(NONE)), { v, index, range } = c.ground;
    for (let m = 0; m < Mat.Count; m++) for (let i = range[m]; i < range[m + 1]; i += 3) { const a = index[i] * 2, b = index[i + 1] * 2, e = index[i + 2] * 2; fillTri(o, N, c.w, c.d, -c.w / 2, -c.d / 2, v[a], v[a + 1], v[b], v[b + 1], v[e], v[e + 1], m); }
  }
  /** material at a point, NONE = water or outside */
  mat(x: number, z: number): number { const i = Math.floor(((x + this.c.w / 2) / this.c.w) * this.N), j = Math.floor(((z + this.c.d / 2) / this.c.d) * this.N); return i < 0 || j < 0 || i >= this.N || j >= this.N ? NONE : this.ras[j * this.N + i]; }
}

export type ShoreKind = 'wall' | 'bank' | 'beach';
export interface ShoreRun { chain: Chain; kind: ShoreKind; mat: number; top: number[]; water: number[]; out: number[] /* metres the land reaches out over the water polygon */ }
const NATURAL = new Set<number>([Mat.Grass, Mat.Wood, Mat.Farmland, Mat.Dirt, Mat.Rock, Mat.Snow, Mat.Pitch, Mat.Cemetery]);
/** Land/water edge as runs of one kind. Shared by the ground (walls, banks) and the water (the light band along it). */
export function shoreRuns(c: CellInput, s: Surface): ShoreRun[] {
  if (!c.shore.length) return [];
  const urban = c.built > 0.045, W = c.water.v, near = (x: number, z: number) => { let b = 1e9, y = NaN; for (let i = 0; i < W.length; i += 3) { const d = (W[i] - x) ** 2 + (W[i + 2] - z) ** 2; if (d < b) { b = d; y = W[i + 1]; } } return b < 900 ? y : NaN; };
  const n = c.shore.length / 4, kind = new Uint8Array(n), mat = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const x0 = c.shore[i * 4], z0 = c.shore[i * 4 + 1], x1 = c.shore[i * 4 + 2], z1 = c.shore[i * 4 + 3], l = Math.hypot(x1 - x0, z1 - z0) || 1, rx = -(z1 - z0) / l, rz = (x1 - x0) / l; let m = NONE;
    for (const d of [0.9, 1.8, 3.2]) { m = s.mat((x0 + x1) / 2 + rx * d, (z0 + z1) / 2 + rz * d); if (m !== NONE) break; }
    if (m === NONE) m = Mat.Base; mat[i] = m; kind[i] = m === Mat.Sand ? 2 : NATURAL.has(m) && !(urban && m !== Mat.Rock) ? 1 : 0;
  }
  const o: ShoreRun[] = [];
  for (let k = 0; k < 3; k++) {
    const ids: number[] = []; for (let i = 0; i < n; i++) if (kind[i] === k) ids.push(i); if (!ids.length) continue;
    const seg = new Float32Array(ids.length * 4); ids.forEach((id, i) => seg.set(c.shore.subarray(id * 4, id * 4 + 4), i * 4));
    for (const ch of chains(seg)) {
      const top: number[] = [], water: number[] = [], out: number[] = [], m = mat[ids[ch.seg[0]]];
      for (let i = 0; i < ch.pts.length; i += 2) { const x = ch.pts[i], z = ch.pts[i + 1], t = s.lat.y(x, z); let w = near(x, z); if (!(w < t - 0.05)) w = t - 0.6; top.push(t); water.push(w); const dr = t - w; out.push(k === 0 ? 0 : k === 1 ? Math.min(7, dr * 1.35) : Math.min(16, dr * 7)); }
      o.push({ chain: ch, kind: (['wall', 'bank', 'beach'] as const)[k], mat: m, top, water, out });
    }
  }
  return o;
}

export interface BlockBox { cx: number; cz: number; w: number; d: number }
export const blockBox = (b: BlockData): BlockBox => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const c of b.cells) { x0 = Math.min(x0, c.cx - c.w / 2); x1 = Math.max(x1, c.cx + c.w / 2); z0 = Math.min(z0, c.cz - c.d / 2); z1 = Math.max(z1, c.cz + c.d / 2); } return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 }; };
export interface BlockInput extends BlockBox { cells: { cx: number; cz: number; w: number; d: number; height: Float32Array; ground: { v: Float32Array; index: Uint32Array; range: Uint32Array }; water: { v: Float32Array; index: Uint32Array } }[] }
export const blockInput = (b: BlockData, box: BlockBox): BlockInput => ({ ...box, cells: b.cells.map((c) => ({ cx: c.cx, cz: c.cz, w: c.w, d: c.d, height: c.height, ground: c.ground, water: { v: c.water.v, index: c.water.index } })) });
const WATER = 254;
/** Terrain, materials and water of a whole block in one frame (origin = block centre). */
export class BlockSurface {
  readonly lat: Lattice; readonly ras: Uint8Array; private level: number[] = [];
  constructor(readonly b: BlockInput, readonly N = 1024) {
    const n = b.cells.length === 1 ? GRID + 1 : CELLS * GRID + 1, h = new Float32Array(n * n), g = GRID + 1, sx = b.w / (n - 1), sz = b.d / (n - 1); this.ras = new Uint8Array(N * N).fill(NONE);
    for (const c of b.cells) {
      const ox = c.cx - b.cx, oz = c.cz - b.cz, i0 = Math.round((ox - c.w / 2 + b.w / 2) / sx), j0 = Math.round((oz - c.d / 2 + b.d / 2) / sz); for (let j = 0; j < g; j++) for (let i = 0; i < g; i++) h[(j0 + j) * n + i0 + i] = c.height[j * g + i];
      const { v, index, range } = c.ground; for (let m = 0; m + 1 < range.length; m++) for (let i = range[m]; i < range[m + 1]; i += 3) { const a = index[i] * 2, e = index[i + 1] * 2, f = index[i + 2] * 2; fillTri(this.ras, N, b.w, b.d, -b.w / 2, -b.d / 2, v[a] + ox, v[a + 1] + oz, v[e] + ox, v[e + 1] + oz, v[f] + ox, v[f + 1] + oz, m); }
      const w = c.water; for (let i = 0; i < w.index.length; i += 3) { const a = w.index[i] * 3, e = w.index[i + 1] * 3, f = w.index[i + 2] * 3; fillTri(this.ras, N, b.w, b.d, -b.w / 2, -b.d / 2, w.v[a] + ox, w.v[a + 2] + oz, w.v[e] + ox, w.v[e + 2] + oz, w.v[f] + ox, w.v[f + 2] + oz, WATER); for (const k of [a, e, f]) this.level.push(w.v[k] + ox, w.v[k + 1], w.v[k + 2] + oz); }
    }
    this.lat = new Lattice(h, n, n, b.w, b.d);
  }
  mat(x: number, z: number): number { const i = Math.floor(((x + this.b.w / 2) / this.b.w) * this.N), j = Math.floor(((z + this.b.d / 2) / this.b.d) * this.N); return i < 0 || j < 0 || i >= this.N || j >= this.N ? NONE : this.ras[j * this.N + i]; }
  wet(x: number, z: number) { return this.mat(x, z) === WATER; }
  inside(x: number, z: number, m = 0) { return Math.abs(x) <= this.b.w / 2 + m && Math.abs(z) <= this.b.d / 2 + m; }
  waterY(x: number, z: number): number { let b = 1e12, y = this.lat.y(x, z) - 1.5; for (let i = 0; i < this.level.length; i += 3) { const d = (this.level[i] - x) ** 2 + (this.level[i + 2] - z) ** 2; if (d < b) { b = d; y = this.level[i + 1]; } } return y; }
}
