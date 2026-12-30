/** Downloads and decodes everything one block needs, once, and hands it to the builders (ground, buildings, nets, scenery). */
import { BLOCK_Z, type AreaDef } from '../contracts';
import { driveLeft, roadScale } from '../core/region';
import { romanize } from '../core/romanize';
import { buildDem, DEM_Z, demTiles, sampleGrid, type BlockDem } from './dem';
import { Frame, keyTile, type Rect } from './frame';
import { gradeTerrain } from './grade';
import { placeSegments } from './linref';
import { buildEdges, type RoadEdge } from './roads';
import { area2, decode, polygons, type Feat, type TileSource } from './tiles';

export interface BlockContext {
  /** streets are still missing: builders take the short way */ draft?: boolean;
  key: number; bx: number; by: number; rect: Rect; area: AreaDef; frame: Frame; left: boolean /* traffic keeps left */;
  /** outer+holes in local metres, clipped by the tile buffer (~35 m overhang), so builders must clip to `rect` */
  buildings: { f: Feat; rings: number[][] }[]; parts: { f: Feat; rings: number[][] }[];
  edges: RoadEdge[]; connectors: Map<string, [number, number]>;
  infra: Feat[]; landUse: Feat[]; land: Feat[]; landCover: Feat[]; water: Feat[]; places: Feat[] /* shops and the like: no longer loaded, in Manhattan they weighed more than all the rest */;
  sea: number[][][]; inland: number[][][];
  /** street names in other scripts -> in Latin letters */
  latin?: [string, string][];
  /** all water around the block, up to about a kilometre beyond its border */
  shores?: number[][][];
  dem: BlockDem;
  /** land height at any point of the block (local y) and water level */
  y(x: number, z: number): number; waterY(x: number, z: number): number;
}
const SEA = new Set(['ocean|ocean', 'physical|sea', 'physical|strait', 'physical|bay', 'physical|ocean', 'physical|fjord']);
const NOT_WATER = new Set(['swimming_pool', 'fountain', 'spring', 'hot_spring', 'waterfall', 'cape', 'wastewater', 'reflecting_pool']);

/** the tiles a block is made of, asked for at once: browsers open six connections to a server, and the block waits for the last tile */
export function fetchBlock(src: TileSource, key: number) {
  const [bx, by] = keyTile(BLOCK_Z, key), hx = bx >> 1, hy = by >> 1, houses = src.vector('buildings', 14, bx, by), base = src.vector('base', 13, hx, hy); for (const [x, y] of demTiles(bx, by)) src.dem(DEM_Z, x, y).catch(() => null);
  // the block touches two borders of its base tile: the shores behind them shape the land on this side too
  const ox = bx & 1 ? 1 : -1, oy = by & 1 ? 1 : -1, beside = [[ox, 0], [0, oy], [ox, oy]].map(([i, j]) => ({ x: hx + i, y: hy + j, b: src.vector('base', 13, hx + i, hy + j).catch(() => null) })), streets = src.vector('transportation', 14, bx, by); streets.catch(() => {}); src.vector('transportation', 13, hx, hy).catch(() => null); /* where long lines go on (linref.ts): asked for now, or the streets wait for one round trip after the other */ return { houses, base, beside, streets };
}
/** `early` gets what is there before the streets: houses, water, parks and the raw land. The second half takes as long again. */
export async function loadContext(src: TileSource, area: AreaDef, key: number, early?: (c: BlockContext) => void): Promise<BlockContext> {
  const frame = new Frame(area), [bx, by] = keyTile(BLOCK_Z, key), rect = frame.rect(BLOCK_Z, bx, by), M = 90, { houses, base: own, beside, streets } = fetchBlock(src, key), [tb, ts] = await Promise.all([houses, own]);
  const dec = (b: ArrayBuffer | null, z: number, x: number, y: number, l: string[]) => (b ? decode(b, frame, z, x, y, l) : {}) as Record<string, Feat[]>;
  const B = dec(tb, 14, bx, by, ['building', 'building_part']), S = dec(ts, 13, bx >> 1, by >> 1, ['infrastructure', 'land', 'land_use', 'water', 'land_cover']);
  // the base tile covers four blocks: keep what touches this one
  const nearBy = (f: Feat, M: number) => f.parts.some((p) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } return x1 >= rect.x0 - M && x0 <= rect.x1 + M && z1 >= rect.z0 - M && z0 <= rect.z1 + M; }), near = (f: Feat) => nearBy(f, M);
  const base = (k: string) => (S[k] ?? []).filter(near), poly = (l: Feat[] = []) => l.filter((f) => f.type === 3 && f.p.is_underground !== true).flatMap((f) => polygons(f).filter((r) => area2(r[0]) > 8).map((rings) => ({ f, rings })));
  const buildings = poly(B.building), parts = poly(B.building_part), water = base('water');
  const sea: number[][][] = [], inland: number[][][] = [];
  for (const f of water) if (f.type === 3 && !NOT_WATER.has(f.cls)) (SEA.has(`${f.sub}|${f.cls}`) ? sea : inland).push(...polygons(f));
  const seaN: number[][][] = [], inlandN: number[][][] = [], shore = (f: Feat) => { if (f.type === 3 && !NOT_WATER.has(f.cls) && nearBy(f, 1100)) (SEA.has(`${f.sub}|${f.cls}`) ? seaN : inlandN).push(...polygons(f)); }; (S.water ?? []).forEach(shore);
  for (const n of beside) for (const f of dec(await n.b, 13, n.x, n.y, ['water']).water ?? []) shore(f);
  const dem = await buildDem(src, frame, key, seaN, inlandN);
  const half: BlockContext = {
    draft: true, key, bx, by, rect, area, frame, left: driveLeft(area.country), buildings, parts, edges: [], connectors: new Map(),
    infra: base('infrastructure'), landUse: base('land_use'), land: base('land'), landCover: base('land_cover'), water, places: [], sea, inland, shores: [...seaN, ...inlandN], dem,
    y: (x, z) => sampleGrid(dem.land, dem.n, rect, x, z), waterY: (x, z) => sampleGrid(dem.water, dem.n, rect, x, z),
  };
  if (early) { early(half); await new Promise((r) => setTimeout(r)); /* the first look at the next block goes before the streets of this one */ }
  const T = dec(await streets, 14, bx, by, ['segment', 'connector']), conn = T.connector ?? [], placed = await placeSegments(src, frame, key, T.segment ?? [], conn);
  const ctx: BlockContext = { ...half, draft: false, edges: buildEdges(T.segment ?? [], conn, buildings.map((b) => b.rings[0]), roadScale(area.country), placed), connectors: new Map(conn.map((c) => [c.id, [c.parts[0][0], c.parts[0][1]]])), latin: latinNames(T.segment ?? [], area.country) }; // an object of its own: what the builders remember about a context belongs to one of the two
  gradeTerrain(ctx); return ctx;
}
/** What the bilingual street sign says: the English name of the map, a transcription of the map, or one by rule. No entry when nobody knows. */
export function latinNames(roads: Feat[], country: string): [string, string][] {
  const out = new Map<string, string>(); for (const f of roads) {
    const n = f.name; if (!n || !OTHER_SCRIPT.test(n) || out.has(n)) continue; const c = f.json<{ common?: Record<string, string> }>('names')?.common ?? {}, twin = /^[^(（]*[(（]([^)）]+)[)）]$/.exec(n)?.[1];
    const t = [c.en, ...Object.keys(c).filter((k) => /latn|_rm$/i.test(k)).map((k) => c[k]), twin, romanize(n, country)].find((q) => q && !OTHER_SCRIPT.test(q)); if (t) out.set(n, t.trim());
  } return [...out];
}
const OTHER_SCRIPT = /(?!\p{Script=Latin})\p{L}/u;
