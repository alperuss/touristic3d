/** Downloads and decodes everything one block needs, once, and hands it to the builders (ground, buildings, nets, scenery). */
import { BLOCK_Z, type AreaDef } from '../contracts';
import { driveLeft, roadScale } from '../core/region';
import { reading } from '../core/names';
import { romanize } from '../core/romanize';
import { buildDem, DEM_Z, demTiles, sampleGrid, type BlockDem } from './dem';
import { Frame, keyTile, latOfTile, type Rect } from './frame';
import { gradeTerrain } from './grade';
import { LINES_Z, placeSegments } from './linref';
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

/** what somebody wants of a block: everything, houses and land to look at from afar, the ways alone to draw a ride on, or the ways for a route search, which waits for no house at all */
export type Share = 'block' | 'houses' | 'ways' | 'search';
/** The map of land and water of sixteen blocks. The level below it (four blocks) also lists every tree and lamp and weighs up to four megabytes, this one a tenth of a megabyte. */
const WIDE_Z = 12, SHORE = 1100 /* m around a block whose water counts for its land and bridges */;
interface Piece { z: number; x: number; y: number; b: ArrayBuffer }
/** the wide tiles that a block and its surroundings touch */
function wideTiles(bx: number, by: number): [number, number][] {
  const m = SHORE / ((40075017 * Math.cos((latOfTile(by + 0.5, BLOCK_Z) * Math.PI) / 180)) / 2 ** BLOCK_Z), k = 2 ** (BLOCK_Z - WIDE_Z), o: [number, number][] = [];
  for (let y = Math.floor((by - m) / k); y <= Math.floor((by + 1 + m) / k); y++) for (let x = Math.floor((bx - m) / k); x <= Math.floor((bx + 1 + m) / k); x++) o.push([x, y]); return o;
}
/** The tiles a block is made of, asked for at once: browsers open six connections to a server, and the block waits for the last tile. `parks`: with every tree and garden, not only the large parks */
export function fetchBlock(src: TileSource, key: number, share: Share = 'block', parks = share === 'block') {
  const [bx, by] = keyTile(BLOCK_Z, key), hx = bx >> 1, hy = by >> 1, none = Promise.resolve(null), d = BLOCK_Z - LINES_Z, houses = share === 'ways' || share === 'search' ? none : src.vector('buildings', 14, bx, by);
  const wide = Promise.all(wideTiles(bx, by).map(async ([x, y]): Promise<Piece[]> => {
    const b = await src.vector('base', WIDE_Z, x, y).catch(() => null); if (b) return [{ z: WIDE_Z, x, y, b }]; // packed cities from before have the finer ones only
    return (await Promise.all([0, 1, 2, 3].map(async (i) => { const X = x * 2 + (i & 1), Y = y * 2 + (i >> 1); if (Math.abs(X - hx) > 1 || Math.abs(Y - hy) > 1) return []; const c = await src.vector('base', 13, X, Y).catch(() => null); return c ? [{ z: 13, x: X, y: Y, b: c }] : []; }))).flat();
  })).then((l) => l.flat());
  const base = parks ? src.vector('base', 13, hx, hy) : null, streets = share === 'houses' ? none : src.vector('transportation', 14, bx, by); streets.catch(() => {}); base?.catch(() => {});
  for (const [x, y] of demTiles(bx, by)) src.dem(DEM_Z, x, y).catch(() => null); if (share !== 'houses') src.vector('transportation', LINES_Z, bx >> d, by >> d).catch(() => null); /* where long lines go on (linref.ts): asked for now, or the streets wait for one round trip after the other */
  return { houses, wide, base, streets };
}
/** `early` gets what is there before the streets: houses, water, large parks and the raw land. The second half takes as long again. */
export async function loadContext(src: TileSource, area: AreaDef, key: number, early?: (c: BlockContext) => void, share: Share = 'block', parks = share === 'block'): Promise<BlockContext> {
  const frame = new Frame(area), [bx, by] = keyTile(BLOCK_Z, key), rect = frame.rect(BLOCK_Z, bx, by), M = 90, got = fetchBlock(src, key, share, parks), [tb, wide] = await Promise.all([got.houses, got.wide]);
  const dec = (b: ArrayBuffer | null, z: number, x: number, y: number, l: string[]) => (b ? decode(b, frame, z, x, y, l) : {}) as Record<string, Feat[]>, LAND = ['infrastructure', 'land', 'land_use', 'water', 'land_cover'];
  const B = dec(tb, 14, bx, by, ['building', 'building_part']), around = wide.map((n) => dec(n.b, n.z, n.x, n.y, n.z === WIDE_Z && n.x === bx >> 2 && n.y === by >> 2 ? LAND : ['water']));
  // the base tile covers several blocks: keep what touches this one
  const nearBy = (f: Feat, M: number) => f.parts.some((p) => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); } return x1 >= rect.x0 - M && x0 <= rect.x1 + M && z1 >= rect.z0 - M && z0 <= rect.z1 + M; }), near = (f: Feat) => nearBy(f, M);
  const poly = (l: Feat[] = []) => l.filter((f) => f.type === 3 && f.p.is_underground !== true).flatMap((f) => polygons(f).filter((r) => area2(r[0]) > 8).map((rings) => ({ f, rings }))), buildings = poly(B.building), parts = poly(B.building_part);
  const isSea = (f: Feat) => SEA.has(`${f.sub}|${f.cls}`), wet = (l: Feat[], ok: (f: Feat) => boolean, sea: boolean) => l.flatMap((f) => (f.type === 3 && !NOT_WATER.has(f.cls) && isSea(f) === sea && ok(f) ? polygons(f) : []));
  /** land, water and parks from the fine tile, or from the wide one where that is enough */
  const land = async (S: Record<string, Feat[]> | null): Promise<BlockContext> => {
    const L = S ?? around.find((a) => a.land_use || a.land || a.land_cover) ?? around[0] ?? {}, base = (k: string) => (S || k === 'water' ? S?.[k] ?? around.flatMap((a) => a.water ?? []) : L[k] ?? []).filter(near), water = base('water'), all = [...(S?.water ?? []), ...around.flatMap((a) => a.water ?? [])];
    const ring = (f: Feat) => nearBy(f, SHORE), seaN = wet(all, ring, true), inlandN = wet(all, ring, false), dem = await buildDem(src, frame, key, seaN, inlandN, share === 'search');
    return {
      draft: true, key, bx, by, rect, area, frame, left: driveLeft(area.country), buildings, parts, edges: [], connectors: new Map(),
      infra: base('infrastructure'), landUse: base('land_use'), land: base('land'), landCover: base('land_cover'), water, places: [], sea: wet(water, () => true, true), inland: wet(water, () => true, false), shores: [...seaN, ...inlandN], dem,
      y: (x, z) => sampleGrid(dem.land, dem.n, rect, x, z), waterY: (x, z) => sampleGrid(dem.water, dem.n, rect, x, z),
    };
  };
  const fine = async () => { const b = await got.base; return b ? dec(b, 13, bx >> 1, by >> 1, LAND) : null; }; let first: BlockContext | null = null, whole = !got.base;
  if (early || whole) { const b = got.base && (await Promise.race([got.base.catch(() => null), null])) /* here already? then there is no need for two versions */; whole ||= !!b; first = await land(b ? dec(b, 13, bx >> 1, by >> 1, LAND) : null); if (early) { early(first); await new Promise((r) => setTimeout(r)); /* the first look at the next block goes before the streets of this one */ } }
  const half = first && (whole || share === 'houses') ? first : await land(await fine()); if (share === 'houses') return half;
  const T = dec(await got.streets, 14, bx, by, ['segment', 'connector']), conn = T.connector ?? [], placed = await placeSegments(src, frame, key, T.segment ?? [], conn, share === 'block');
  const ctx: BlockContext = { ...half, draft: false, edges: buildEdges(T.segment ?? [], conn, buildings.map((b) => b.rings[0]), roadScale(area.country), placed), connectors: new Map(conn.map((c) => [c.id, [c.parts[0][0], c.parts[0][1]]])), latin: latinNames(T.segment ?? [], area.country) }; // an object of its own: what the builders remember about a context belongs to one of the two
  gradeTerrain(ctx); return ctx;
}
/** What the bilingual street sign says: the English name of the map, a transcription of the map, or one by rule. No entry when nobody knows. */
export function latinNames(roads: Feat[], country: string): [string, string][] {
  const out = new Map<string, string>(); for (const f of roads) {
    const n = f.name; if (!n || !OTHER_SCRIPT.test(n)) continue; const c = f.json<{ common?: Record<string, string> }>('names')?.common ?? {}, twin = /^[^(（]*[(（]([^)）]+)[)）]$/.exec(n)?.[1];
    const t = [c.en, ...Object.keys(c).filter((k) => /latn|_rm$/i.test(k)).map((k) => c[k]), twin, romanize(n, country)].find((q) => q && !OTHER_SCRIPT.test(q)); if (t) out.set(n, reading(out.get(n), t.trim()));
  } return [...out];
}
const OTHER_SCRIPT = /(?!\p{Script=Latin})\p{L}/u;
