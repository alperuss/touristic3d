/** Jobs of the land worker by name, run in a worker when there is one, otherwise right here. */
import type { AreaDef } from '../../contracts';
import { makeSource, type RecentSource, type SourceDef } from '../../geo/worker';
import { buildBridges, type BridgeInput } from './bridge';
import { buildCell } from './cell';
import { FarLand, type FarPlan } from './far';
import { floats } from '../kit';
import type { LandLook } from './palette';
import { Pen, Sheets } from './pen';
import type { PrintBox } from './print';
import { bySquare } from './ranges';
import { BlockSurface, type CellInput } from './surface';
import { buildStairs, buildTracks, type TrackInput } from './tracks';
import { buildWater } from './water-geometry';
import type { TileKind, WorldTile } from './wave';
import { buildWays, type WayInput } from './bands';

const sources = new Map<string, RecentSource>(), lands = new Map<number, FarLand>();
/** one per map, for all cities: what was fetched before a city is opened is there when it is */
const sourceOf = (d: SourceDef): RecentSource => { const k = JSON.stringify(d); let s = sources.get(k); if (!s) { sources.clear(); sources.set(k, (s = makeSource(d, 12))); } return s; };
export const JOBS = {
  cell: (c: CellInput, look: LandLook, level: number) => buildCell(c, look, level),
  water: (cells: CellInput[], cx: number, cz: number) => buildWater(cells, cx, cz),
  /** tracks, stairs and bridges of a block; one job because they share the raster of the block. `body` is seen from everywhere, `squares` says where its triangles lie (ranges.ts), `solid` whether there is more than the beds of tracks, which throw no shadow; `fine` belongs to the surroundings of the camera, in squares */
  lines: (b: TrackInput & BridgeInput, look: LandLook) => { const S = new BlockSurface(b), K = new Pen(), F = new Sheets(6, b.w, b.d); buildBridges(b, S, K, F, look); buildStairs(b, S, K, F, look); const solid = K.nx > 0; buildTracks(b, S, K, F, look); const body = K.nx ? K.done() : null; return { body, solid, squares: body && bySquare(body, b.w, b.d), fine: F.done() }; },
  ways: (o: WayInput) => buildWays(o),
  farOpen: (id: number, area: AreaDef, look: LandLook) => { lands.set(id, new FarLand(area, look)); },
  farDem: async (id: number, z: number, x: number, y: number, b: ArrayBuffer) => { await lands.get(id)?.addDem(z, x, y, b); },
  farCover: (id: number, z: number, x: number, y: number, b: ArrayBuffer) => { lands.get(id)?.addCover(x, y, b, z); },
  farRoads: (id: number, z: number, x: number, y: number, b: ArrayBuffer) => { lands.get(id)?.addRoads(z, x, y, b); },
  /** fetches a tile and takes it in; false = there is none. Here and not on the page: finding a tile takes three or four answers one after the other, and on the page each waits for the picture that is being drawn */
  farTile: async (id: number, source: SourceDef, kind: TileKind, z: number, X: number /* x around the date line */, x: number, y: number): Promise<boolean> => {
    const s = sourceOf(source), b = kind === 'dem' ? await s.dem(z, X, y) : await s.vector(kind === 'base' ? 'base' : 'transportation', z, X, y), l = lands.get(id); if (!b) return false; if (kind === 'dem') await l?.addDem(z, x, y, b); else if (kind === 'base') l?.addCover(x, y, b, z); else l?.addRoads(z, x, y, b); return true;
  },
  /** somebody may open this place in a moment */
  farAhead: (source: SourceDef, tiles: WorldTile[]) => { const s = sourceOf(source); for (const [kind, z, x, y] of tiles) (kind === 'dem' ? s.dem(z, x, y) : s.vector(kind === 'base' ? 'base' : 'transportation', z, x, y)).catch(() => {}); },
  /** with the copies that the page would otherwise have to make while it draws */
  farPrint: (id: number, box: PrintBox, z: number) => { const m = lands.get(id)?.print(box, z); return m ? { ...m, wide: floats(m.aE), whole: m.position.slice() } : null; },
  farShores: (id: number, x0: number, z0: number, step: number, n: number, m: number) => lands.get(id)?.shores(x0, z0, step, n, m) ?? null,
  farMesh: (id: number, p: FarPlan) => lands.get(id)?.mesh(p) ?? null,
  farClose: (id: number) => { lands.delete(id); for (const s of sources.values()) s.forget(); /* they are in the browser's store */ },
};
export type Jobs = typeof JOBS;

/** every ArrayBuffer inside a plain result, for transfer */
export function buffers(o: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (!o || typeof o !== 'object') return out;
  if (ArrayBuffer.isView(o)) { if (o.buffer instanceof ArrayBuffer) out.add(o.buffer); } else for (const v of Array.isArray(o) ? o : Object.values(o)) if (typeof v === 'object') buffers(v, out);
  return out;
}
