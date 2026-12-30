/** Jobs of the land worker by name, run in a worker when there is one, otherwise right here. */
import type { AreaDef } from '../../contracts';
import { buildBridges, type BridgeInput } from './bridge';
import { buildCell } from './cell';
import { FarLand, type FarPlan } from './far';
import type { LandLook } from './palette';
import { Pen, Sheets } from './pen';
import { BlockSurface, type CellInput } from './surface';
import { buildStairs, buildTracks, type TrackInput } from './tracks';
import { buildWater } from './water-geometry';

const lands = new Map<number, FarLand>();
export const JOBS = {
  cell: (c: CellInput, look: LandLook, level: number) => buildCell(c, look, level),
  water: (cells: CellInput[], cx: number, cz: number) => buildWater(cells, cx, cz),
  /** tracks, stairs and bridges of a block; one job because they share the raster of the block */
  lines: (b: TrackInput & BridgeInput, look: LandLook) => { const S = new BlockSurface(b), K = new Pen(), R = new Pen(), F = new Sheets(4, b.w, b.d); buildBridges(b, S, K, F, look, R); buildStairs(b, S, F, look); const t = buildTracks(b, S, look); return { tracks: t.beds, ties: t.ties, body: K.nx ? [K.done()] : [], afar: R.nx ? [R.done()] : [], fine: F.done() }; },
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
