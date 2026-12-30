/** Downloads and decodes everything one block needs, once, and hands it to the builders (ground, buildings, nets, scenery). */
import { BLOCK_Z, type AreaDef } from '../contracts';
import { driveLeft, roadScale } from '../core/region';
import { buildDem, sampleGrid, type BlockDem } from './dem';
import { Frame, keyTile, type Rect } from './frame';
import { gradeTerrain } from './grade';
import { placeSegments } from './linref';
import { buildEdges, type RoadEdge } from './roads';
import { area2, decode, polygons, type Feat, type TileSource } from './tiles';

export interface BlockContext {
  key: number; bx: number; by: number; rect: Rect; area: AreaDef; frame: Frame; left: boolean /* traffic keeps left */;
  /** outer+holes in local metres, clipped by the tile buffer (~35 m overhang), so builders must clip to `rect` */
  buildings: { f: Feat; rings: number[][] }[]; parts: { f: Feat; rings: number[][] }[];
  edges: RoadEdge[]; connectors: Map<string, [number, number]>;
  infra: Feat[]; landUse: Feat[]; land: Feat[]; landCover: Feat[]; water: Feat[]; places: Feat[];
  sea: number[][][]; inland: number[][][];
  dem: BlockDem;
  /** land height at any point of the block (local y) and water level */
  y(x: number, z: number): number; waterY(x: number, z: number): number;
}
const SEA = new Set(['ocean|ocean', 'physical|sea', 'physical|strait', 'physical|bay', 'physical|ocean', 'physical|fjord']);
const NOT_WATER = new Set(['swimming_pool', 'fountain', 'spring', 'hot_spring', 'waterfall', 'cape', 'wastewater', 'reflecting_pool']);

export async function loadContext(src: TileSource, area: AreaDef, key: number, need: { scenery: boolean } = { scenery: true }): Promise<BlockContext> {
  const frame = new Frame(area), [bx, by] = keyTile(BLOCK_Z, key), rect = frame.rect(BLOCK_Z, bx, by), M = 90;
  const [tb, tt, ts, tp] = await Promise.all([src.vector('buildings', 14, bx, by), src.vector('transportation', 14, bx, by), src.vector('base', 13, bx >> 1, by >> 1), need.scenery ? src.vector('places', 14, bx, by) : null]);
  const dec = (b: ArrayBuffer | null, z: number, x: number, y: number, l: string[]) => (b ? decode(b, frame, z, x, y, l) : {}) as Record<string, Feat[]>;
  const B = dec(tb, 14, bx, by, ['building', 'building_part']), T = dec(tt, 14, bx, by, ['segment', 'connector']), S = dec(ts, 13, bx >> 1, by >> 1, ['infrastructure', 'land', 'land_use', 'water', 'land_cover']), P = dec(tp, 14, bx, by, ['place']);
  // the base tile covers four blocks: keep what touches this one
  const near = (f: Feat) => f.parts.some((p) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } return x1 >= rect.x0 - M && x0 <= rect.x1 + M && z1 >= rect.z0 - M && z0 <= rect.z1 + M; });
  const base = (k: string) => (S[k] ?? []).filter(near), poly = (l: Feat[] = []) => l.filter((f) => f.type === 3 && f.p.is_underground !== true).flatMap((f) => polygons(f).filter((r) => area2(r[0]) > 8).map((rings) => ({ f, rings })));
  const buildings = poly(B.building), parts = poly(B.building_part), water = base('water');
  const sea: number[][][] = [], inland: number[][][] = [];
  for (const f of water) if (f.type === 3 && !NOT_WATER.has(f.cls)) (SEA.has(`${f.sub}|${f.cls}`) ? sea : inland).push(...polygons(f));
  const dem = await buildDem(src, frame, key, sea, inland);
  const conn = T.connector ?? [], edges = buildEdges(T.segment ?? [], conn, buildings.map((b) => b.rings[0]), roadScale(area.country), await placeSegments(src, frame, key, T.segment ?? [], conn));
  const ctx: BlockContext = {
    key, bx, by, rect, area, frame, left: driveLeft(area.country), buildings, parts, edges, connectors: new Map(conn.map((c) => [c.id, [c.parts[0][0], c.parts[0][1]]])),
    infra: base('infrastructure'), landUse: base('land_use'), land: base('land'), landCover: base('land_cover'), water, places: P.place ?? [], sea, inland, dem,
    y: (x, z) => sampleGrid(dem.land, dem.n, rect, x, z), waterY: (x, z) => sampleGrid(dem.water, dem.n, rect, x, z),
  };
  gradeTerrain(ctx); return ctx;
}
