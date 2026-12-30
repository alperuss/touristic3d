/** Runs all builders for one block: BlockContext -> BlockData. Every builder is guarded, so one bad feature never costs the whole block. */
import { type AreaDef, type BlockData, type BridgeDef, type CellData, type NetBlock, type RailDef, type ShrineDef } from '../contracts';
import { styleOf } from '../core/style';
import { buildBuildings, cellRects } from './buildings';
import { loadContext, type BlockContext } from './context';
import { decksOf, type DeckIndex } from './decks';
import { cellHeights } from './dem';
import { buildDrive } from './drivenet';
import { buildGround, type GroundCell } from './ground';
import { namedLines } from './named';
import { liftsOf } from './netpart';
import { buildRail } from './railnet';
import { buildScenery } from './scenery';
import type { TileSource } from './tiles';
import { buildWalk } from './walknet';

const guard = <T>(name: string, f: () => T, none: () => T): T => { try { return f(); } catch (e) { console.warn(`block builder "${name}" failed`, e); return none(); } };
const emptyPart = () => ({ node: new Float32Array(), a: new Uint32Array(), b: new Uint32Array(), kind: new Uint8Array(), len: new Float32Array(), geo: new Uint32Array(1), v: new Float32Array(), name: new Uint16Array(), names: [''], border: new Uint32Array() });
const u8 = () => new Uint8Array();
const emptyGround = (): GroundCell => ({ ground: { v: new Float32Array(), index: new Uint32Array(), range: new Uint32Array(19) }, water: { v: new Float32Array(), index: new Uint32Array(), kind: u8() }, curb: new Float32Array(), shore: new Float32Array(), marks: new Float32Array(), markKind: u8(), crossings: new Float32Array() });
const emptyBuildings = (): CellData['buildings'] => ({ n: 0, ring: new Uint32Array(1), ringV: new Uint32Array(1), v: new Float32Array(), edge: u8(), groundMin: new Float32Array(), groundMax: new Float32Array(), height: new Float32Array(), minHeight: new Float32Array(), roofHeight: new Float32Array(), type: u8(), roof: u8(), flags: u8(), floors: u8(), axis: new Float32Array(), color: u8(), roofColor: u8(), seed: new Uint16Array(), id: [] });

/** the decks are shared by ground and networks (computed once per context), so a street and its bridge have the same height everywhere */
const decksOr = (ctx: BlockContext): DeckIndex | null => guard<DeckIndex | null>('decks', () => decksOf(ctx), () => null);

/** the three street graphs only: much cheaper than the whole block, enough for a route search */
export function buildNets(ctx: BlockContext): NetBlock {
  const decks = decksOr(ctx);
  return {
    key: ctx.key, walk: guard('walk', () => buildWalk(ctx, decks), emptyPart),
    drive: guard('drive', () => buildDrive(ctx, decks), () => ({ ...emptyPart(), oneway: u8(), half: new Float32Array(), lanes: u8(), speed: u8(), bus: u8() })),
    rail: guard('rail', () => buildRail(ctx, decks), () => ({ ...emptyPart(), under: u8() })), lifts: liftsOf(ctx), latin: ctx.latin, streets: guard('names', () => namedLines(ctx.edges), () => undefined),
  };
}
/** `laps` collects milliseconds per builder, for profiling */
export function buildBlockFrom(ctx: BlockContext, laps?: Record<string, number>, streets?: NetBlock /* built already */): BlockData {
  let t = performance.now(); const lap = (n: string) => { if (laps) { const q = performance.now(); laps[n] = q - t; t = q; } };
  const style = styleOf(ctx.area); decksOr(ctx); lap('decks');
  const g = guard('ground', () => buildGround(ctx), () => ({ cells: new Map<number, GroundCell>(), bridges: [] as BridgeDef[], rails: [] as RailDef[] })); lap('ground');
  const b = guard('buildings', () => buildBuildings(ctx, style), () => ({ cells: new Map<number, CellData['buildings']>(), shrines: [] as ShrineDef[], stats: null as never })); lap('buildings');
  const s = guard('scenery', () => buildScenery(ctx, style, g.cells, b.cells), () => new Map<number, Pick<CellData, 'trees' | 'props'>>()); lap('scenery');
  const nets = streets ?? buildNets(ctx); lap('nets');
  const cells = cellRects(ctx).map(({ key, r, cx, cz }, i): CellData => ({
    key, cx, cz, w: r.x1 - r.x0, d: r.z1 - r.z0, height: cellHeights(ctx.dem, i % 4, i >> 2), buildings: b.cells.get(key) ?? emptyBuildings(), ...(g.cells.get(key) ?? emptyGround()),
    ...(s.get(key) ?? { trees: new Float32Array(), props: new Float32Array() }),
  }));
  lap('cells'); return { key: ctx.key, cells, nets, bridges: g.bridges, rails: g.rails, shrines: b.shrines };
}
/** What can be shown before the streets are there: land, water, parks and houses. The complete block replaces it cell by cell. */
export function buildEarly(ctx: BlockContext): BlockData {
  const g = guard('ground', () => buildGround(ctx).cells, () => new Map<number, GroundCell>()), b = guard('buildings', () => buildBuildings(ctx, styleOf(ctx.area)), () => ({ cells: new Map<number, CellData['buildings']>(), shrines: [] as ShrineDef[], stats: null as never }));
  return { key: ctx.key, nets: { key: ctx.key, walk: emptyPart(), drive: { ...emptyPart(), oneway: u8(), half: new Float32Array(), lanes: u8(), speed: u8(), bus: u8() }, rail: { ...emptyPart(), under: u8() } }, bridges: [], rails: [], shrines: b.shrines,
    cells: cellRects(ctx).map(({ key, r, cx, cz }, i): CellData => ({ early: true, key, cx, cz, w: r.x1 - r.x0, d: r.z1 - r.z0, height: cellHeights(ctx.dem, i % 4, i >> 2), buildings: b.cells.get(key) ?? emptyBuildings(), ...(g.get(key) ?? emptyGround()), trees: new Float32Array(), props: new Float32Array() })) };
}
export async function buildBlock(src: TileSource, area: AreaDef, key: number): Promise<BlockData> { return buildBlockFrom(await loadContext(src, area, key)); }
