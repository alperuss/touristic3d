/** Geometry jobs by name, run in a worker when there is one, otherwise right here. */
import { coarse, facing, pieces, stack, weld, type Lookup, type Piece } from '../coarse';
import { buildPatch, type PatchInput } from './backdrop-geometry';
import { BlockSurface } from './block-surface';
import { buildBridges, type BridgeInput } from './bridge-geometry';
import { buildDetails, type DetailInput } from './details-geometry';
import { buildCell, type CellInput } from './geometry';
import { buildFar } from './far';
import type { GroundLook } from './look';
import type { MeshData } from './mesh';
import { buildWater } from './water-geometry';

/** cube size of the coarse twins in metres: near ground of a cell; tracks, bridges and rails of a block */
export const COARSE = { cell: [0.45, 1.6], lines: [0.35, 1.1, 3] };
/** material and colour stay apart, and so do faces that look different ways */
const lookup = (m: MeshData): Lookup => { const I = m.info, N = m.normal; return { position: m.position, index: m.index, tag: (v) => Math.imul((I[v * 4] << 24) | (I[v * 4 + 1] << 16) | (I[v * 4 + 2] << 8) | I[v * 4 + 3], 8) + facing(N[v * 4], N[v * 4 + 1], N[v * 4 + 2]) }; };
const levelled = (m: MeshData, cells: number[]): MeshData => { const l = lookup(m); return { ...m, ...stack([m.index, ...cells.map((c) => coarse(l, c))], m.position.length / 3) }; };
/** strips and boxes built piece by piece repeat every corner: a third of the memory is enough */
function tight(m: MeshData): MeshData {
  const P = m.position, N = m.normal, I = m.info, T = m.uv, { index, from } = weld(P.length / 3, m.index, 7, (v, o) => { o[0] = Math.round(P[v * 3] * 1000); o[1] = Math.round(P[v * 3 + 1] * 1000); o[2] = Math.round(P[v * 3 + 2] * 1000); o[3] = ((N[v * 4] >> 9) << 20) ^ ((N[v * 4 + 1] >> 9) << 10) ^ (N[v * 4 + 2] >> 9); o[4] = (I[v * 4] << 24) | (I[v * 4 + 1] << 16) | (I[v * 4 + 2] << 8) | I[v * 4 + 3]; o[5] = Math.round(T[v * 2] * 500); o[6] = Math.round(T[v * 2 + 1] * 500); });
  const n = from.length, r: MeshData = { position: new Float32Array(n * 3), normal: new Int16Array(n * 4), info: new Uint8Array(n * 4), uv: new Float32Array(n * 2), index };
  for (let k = 0; k < n; k++) { const v = from[k]; for (let i = 0; i < 3; i++) r.position[k * 3 + i] = P[v * 3 + i]; for (let i = 0; i < 4; i++) { r.normal[k * 4 + i] = N[v * 4 + i]; r.info[k * 4 + i] = I[v * 4 + i]; } r.uv[k * 2] = T[v * 2]; r.uv[k * 2 + 1] = T[v * 2 + 1]; } return r;
}
/** two meshes of one material: one set of draw calls */
function join(a: MeshData | null, b: MeshData | null): MeshData | null {
  if (!a || !b) return a ?? b; const f = <T extends Float32Array | Int16Array | Uint8Array | Uint32Array>(p: T, q: T): T => { const o = new (p.constructor as new (n: number) => T)(p.length + q.length); o.set(p); o.set(q, p.length); return o; }, n = a.position.length / 3, m = Uint32Array.from(b.index, (i) => i + n);
  return { position: f(a.position, b.position), normal: f(a.normal, b.normal), info: f(a.info, b.info), uv: f(a.uv, b.uv), index: f(Uint32Array.from(a.index), m) };
}
/** a mesh over a whole block in squares that can be culled one by one */
export interface Cut { mesh: MeshData; parts: Piece[] }
function cut(a: MeshData | null, size: number, whole: number, cells: number[]): Cut | null { if (!a || !a.index.length) return null; const m = tight(a); return { mesh: { ...m, index: new Uint32Array(0) }, parts: pieces(lookup(m), a.index.length > 360000 ? size * 0.66 : size /* a railway yard or viaducts: around the camera everything is drawn in full, so keep that square small */, whole, cells) }; }

export const JOBS = {
  cell: (c: CellInput, look: GroundLook) => { const o = buildCell(c, look); return { ground: levelled(o.ground, COARSE.cell), decal: tight(o.decal) }; },
  water: (cells: CellInput[], cx: number, cz: number, w: number, d: number) => buildWater(cells, cx, cz, w, d),
  far: (c: CellInput, look: GroundLook, size: number) => buildFar(c, look, size),
  patch: (p: PatchInput) => buildPatch(p),
  /** rails, stairs, lane wear and bridges of a block; one job because they share the block raster */
  lines: (b: DetailInput & BridgeInput, look: GroundLook, old: boolean) => { const s = new BlockSurface(b), d = buildDetails(b, look, s), q = buildBridges(b, look, old, s), L = COARSE.lines;
    return { ground: cut(join(d.ground, q.ground), 850, 8000, L), solid: cut(join(d.solid, q.solid), 900, 12000, L), wear: cut(d.decal, 460, 3000, []), lanes: cut(q.decal, 850, 8000, []) }; },
};
export type Jobs = typeof JOBS;

/** every ArrayBuffer inside a plain result, for transfer */
export function buffers(o: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (!o || typeof o !== 'object') return out;
  if (ArrayBuffer.isView(o)) { if (o.buffer instanceof ArrayBuffer) out.add(o.buffer); } else for (const v of Array.isArray(o) ? o : Object.values(o)) if (typeof v === 'object') buffers(v, out);
  return out;
}
