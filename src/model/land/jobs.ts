/** Jobs of the land worker by name, run in a worker when there is one, otherwise right here. */
import type { AreaDef } from '../../contracts';
import { buildBridges, type BridgeInput } from './bridge';
import { buildCell } from './cell';
import { FarLand, type FarPlan } from './far';
import type { LandLook } from './palette';
import { Pen, Sheets } from './pen';
import { bySquare } from './ranges';
import { BlockSurface, type CellInput } from './surface';
import { buildStairs, buildTracks, type TrackInput } from './tracks';
import { buildWater } from './water-geometry';

const lands = new Map<number, FarLand>();
export const JOBS = {
  cell: (c: CellInput, look: LandLook, level: number) => buildCell(c, look, level),
  water: (cells: CellInput[], cx: number, cz: number) => buildWater(cells, cx, cz),
  /** tracks, stairs and bridges of a block; one job because they share the raster of the block. `body` is seen from everywhere, `squares` says where its triangles lie (ranges.ts), `solid` whether there is more than the beds of tracks, which throw no shadow; `fine` belongs to the surroundings of the camera, in squares */
  lines: (b: TrackInput & BridgeInput, look: LandLook) => { const S = new BlockSurface(b), K = new Pen(), F = new Sheets(6, b.w, b.d); buildBridges(b, S, K, F, look); buildStairs(b, S, K, F, look); const solid = K.nx > 0; buildTracks(b, S, K, F, look); const body = K.nx ? K.done() : null; return { body, solid, squares: body && bySquare(body, b.w, b.d), fine: F.done() }; },
  farOpen: (id: number, area: AreaDef, look: LandLook) => { lands.set(id, new FarLand(area, look)); },
  farDem: async (id: number, z: number, x: number, y: number, b: ArrayBuffer) => { await lands.get(id)?.addDem(z, x, y, b); },
  farCover: (id: number, x: number, y: number, b: ArrayBuffer) => { lands.get(id)?.addCover(x, y, b); },
  farMesh: (id: number, p: FarPlan) => lands.get(id)?.mesh(p) ?? null,
  farClose: (id: number) => { lands.delete(id); },
};
export type Jobs = typeof JOBS;

/** every ArrayBuffer inside a plain result, for transfer */
export function buffers(o: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (!o || typeof o !== 'object') return out;
  if (ArrayBuffer.isView(o)) { if (o.buffer instanceof ArrayBuffer) out.add(o.buffer); } else for (const v of Array.isArray(o) ? o : Object.values(o)) if (typeof v === 'object') buffers(v, out);
  return out;
}
