/** Runs all builders for one block: BlockContext -> BlockData. Every builder is guarded, so one bad feature never costs the whole block. */
import { BLOCK_Z, type AreaDef, type BlockData, type BridgeDef, type CellData, type NetBlock, type RailDef, type ShrineDef } from '../contracts';
import { styleFor } from '../core/style';
import { buildBuildings, cellRects } from './buildings';
import { loadContext, type BlockContext } from './context';
import { cellHeights } from './dem';
import { buildDrive } from './drivenet';
import { keyTile } from './frame';
import { buildGround, type GroundCell } from './ground';
import { buildRail } from './railnet';
import type { TileSource } from './tiles';
import { buildWalk } from './walknet';

const guard = <T>(name: string, f: () => T, none: () => T): T => { try { return f(); } catch (e) { console.warn(`block builder "${name}" failed`, e); return none(); } };
const emptyPart = () => ({ node: new Float32Array(), a: new Uint32Array(), b: new Uint32Array(), kind: new Uint8Array(), len: new Float32Array(), geo: new Uint32Array(1), v: new Float32Array(), name: new Uint16Array(), names: [''], border: new Uint32Array() });
const u8 = () => new Uint8Array();
const emptyGround = (): GroundCell => ({ ground: { v: new Float32Array(), index: new Uint32Array(), range: new Uint32Array(19) }, water: { v: new Float32Array(), index: new Uint32Array(), kind: u8() }, curb: new Float32Array(), shore: new Float32Array(), marks: new Float32Array(), markKind: u8(), crossings: new Float32Array() });
const emptyBuildings = (): CellData['buildings'] => ({ n: 0, ring: new Uint32Array(1), ringV: new Uint32Array(1), v: new Float32Array(), edge: u8(), groundMin: new Float32Array(), groundMax: new Float32Array(), height: new Float32Array(), minHeight: new Float32Array(), roofHeight: new Float32Array(), type: u8(), roof: u8(), flags: u8(), floors: u8(), axis: new Float32Array(), color: u8(), roofColor: u8(), seed: new Uint16Array(), id: [] });

/** the three street graphs only: much cheaper, enough for a route search */
export function buildNets(ctx: BlockContext): NetBlock {
  return {
    key: ctx.key, walk: guard('walk', () => buildWalk(ctx, null), emptyPart),
    drive: guard('drive', () => buildDrive(ctx, null), () => ({ ...emptyPart(), oneway: u8(), half: new Float32Array(), lanes: u8(), speed: u8(), bus: u8() })),
    rail: guard('rail', () => buildRail(ctx, null), () => ({ ...emptyPart(), under: u8() })),
  };
}
export function buildBlockFrom(ctx: BlockContext): BlockData {
  const style = styleFor(ctx.area.country, ctx.area.lat0), [bx, by] = keyTile(BLOCK_Z, ctx.key); void bx; void by;
  const g = guard('ground', () => buildGround(ctx), () => ({ cells: new Map<number, GroundCell>(), bridges: [] as BridgeDef[], rails: [] as RailDef[] }));
  const b = guard('buildings', () => buildBuildings(ctx, style), () => ({ cells: new Map<number, CellData['buildings']>(), shrines: [] as ShrineDef[], stats: null as never }));
  const cells = cellRects(ctx).map(({ key, r, cx, cz }, i): CellData => ({
    key, cx, cz, w: r.x1 - r.x0, d: r.z1 - r.z0, height: cellHeights(ctx.dem, i % 4, i >> 2), buildings: b.cells.get(key) ?? emptyBuildings(), ...(g.cells.get(key) ?? emptyGround()),
    trees: new Float32Array(), props: new Float32Array(), // filled by the scenery builder
  }));
  return { key: ctx.key, cells, nets: buildNets(ctx), bridges: g.bridges, rails: g.rails, shrines: b.shrines };
}
export async function buildBlock(src: TileSource, area: AreaDef, key: number): Promise<BlockData> { return buildBlockFrom(await loadContext(src, area, key)); }
