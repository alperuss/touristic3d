/** Geometry jobs by name, run in a worker when there is one, otherwise right here. */
import { buildCell, type CellInput } from './geometry';
import { buildFar } from './far';
import type { GroundLook } from './look';
import { buildWater } from './water-geometry';

export const JOBS = {
  cell: (c: CellInput, look: GroundLook) => buildCell(c, look),
  water: (cells: CellInput[], cx: number, cz: number, w: number, d: number) => buildWater(cells, cx, cz, w, d),
  far: (c: CellInput, look: GroundLook, size: number) => buildFar(c, look, size),
};
export type Jobs = typeof JOBS;

/** every ArrayBuffer inside a plain result, for transfer */
export function buffers(o: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (!o || typeof o !== 'object') return out;
  if (ArrayBuffer.isView(o)) { if (o.buffer instanceof ArrayBuffer) out.add(o.buffer); } else for (const v of Array.isArray(o) ? o : Object.values(o)) if (typeof v === 'object') buffers(v, out);
  return out;
}
