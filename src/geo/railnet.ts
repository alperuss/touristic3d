/** Track graph (tram, light rail, metro, railway, funicular, monorail) plus ferry lines. */
import { RailClass, type RailNet } from '../contracts';
import { rasterize } from './dem';
import type { BlockContext } from './context';
import { blend } from './drivenet';
import { drape, Heights, mergeChains, PartBuilder, type DeckLike } from './netpart';
import { tunnelHeights, WaterTest } from './profile';
import type { RoadEdge } from './roads';

const CLASS: Record<string, RailClass> = { tram: RailClass.Tram, light_rail: RailClass.LightRail, subway: RailClass.Subway, funicular: RailClass.Funicular, monorail: RailClass.Monorail };
export const railClass = (e: RoadEdge): RailClass => e.kind === 'water' ? RailClass.Ferry : CLASS[e.cls] ?? RailClass.Rail;
export const railUnder = (e: RoadEdge) => e.kind === 'rail' && (e.tunnel || (e.level < 0 && !e.bridge));

/** Water of the block as a bitmap plus its level, carried along with the rails so that ferries can find their way without the ground being built. */
export interface WaterMask { n: number; bits: Uint8Array /* n*n, row-major z then x, 1 = navigable water */; level: Float32Array /* 9*9 samples of the surface height */ }
export interface RailBlock extends RailNet { water?: WaterMask }

export function buildRail(ctx: BlockContext, decks: DeckLike | null): RailBlock {
  const P = new PartBuilder(ctx.rect), H = new Heights(ctx, decks), use = ctx.edges.filter((e) => e.kind === 'rail' || e.kind === 'water'), rail = use.filter((e) => e.kind === 'rail'), down = rail.filter(railUnder);
  // shallow cover for trams and cable railways, deep tubes for the rest; the slope limit makes the ramps
  const tram = down.filter((e) => e.cls === 'tram'), cable = down.filter((e) => e.cls === 'funicular'), deep = down.filter((e) => e.cls !== 'tram' && e.cls !== 'funicular'), water = down.length ? new WaterTest(ctx) : null, prof = new Map([
    ...tunnelHeights(tram, rail, H, water, { depth: 7, underWater: 14, slope: 0.06 }),
    ...tunnelHeights(deep, rail, H, water, { depth: 16, underWater: 30, slope: 0.05 }),
    ...tunnelHeights(cable, rail, H, water, { depth: 8, underWater: 14, slope: 0.6, free: () => true }),
  ]);
  const at = new Map<string, number>(), nodeY = new Map<string, number>(), node = (k: string, x: number, z: number, y: number) => { if (!at.has(k)) { at.set(k, P.node(x, y, z)); nodeY.set(k, y); } return at.get(k)!; };
  const key = (e: RoadEdge, k: string) => (e.kind === 'water' ? 'w' : 'r') + k;
  const yOf = (e: RoadEdge) => { if (e.kind === 'water') return (x: number, z: number) => ctx.waterY(x, z); const f = prof.get(e.id); return f ? (_x: number, _z: number, s: number) => f(s) : (x: number, z: number) => H.at(e, x, z) + 0.05; };
  for (const e of [...use].sort((a, b) => Number(b.bridge) - Number(a.bridge))) { const y = yOf(e), p = e.pts, n = p.length; node(key(e, e.a), p[0], p[1], y(p[0], p[1], 0)); node(key(e, e.b), p[n - 2], p[n - 1], y(p[n - 2], p[n - 1], e.len)); }
  for (const e of use) { const ka = key(e, e.a), kb = key(e, e.b), p = drape(e.pts, yOf(e)), da = nodeY.get(ka)! - p[1], db = nodeY.get(kb)! - p[p.length - 2]; if (Math.abs(da) > 0.03 || Math.abs(db) > 0.03) blend(p, da, db); P.edge(at.get(ka)!, at.get(kb)!, railClass(e), p, P.name(e.name), [railUnder(e) ? 1 : 0]); }
  mergeChains(P, (x, y) => x[0] === y[0], () => false);
  const { part, extra } = P.finish(); return { ...part, under: Uint8Array.from(extra, (x) => x[0]), water: waterMask(ctx) };
}
const N = 256;
function waterMask(ctx: BlockContext): WaterMask | undefined {
  if (!ctx.sea.length && !ctx.inland.length) return undefined; const r = ctx.rect, a = new Uint8Array(N * N), sx = (r.x1 - r.x0) / N, sz = (r.z1 - r.z0) / N, level = new Float32Array(81), bits = new Uint8Array((N * N) / 8); let any = false;
  for (const p of [...ctx.sea, ...ctx.inland]) rasterize(p, N, r.x0, r.z0, sx, sz, a, 1); for (const f of ctx.infra) if (f.type === 3 && (f.sub === 'pier' || f.cls === 'pier' || f.cls === 'breakwater' || f.cls === 'quay')) rasterize(f.parts, N, r.x0, r.z0, sx, sz, a, 0);
  for (let i = 0; i < a.length; i++) if (a[i]) { bits[i >> 3] |= 1 << (i & 7); any = true; } if (!any) return undefined; for (let j = 0; j < 9; j++) for (let i = 0; i < 9; i++) level[j * 9 + i] = ctx.waterY(r.x0 + ((r.x1 - r.x0) * i) / 8, r.z0 + ((r.z1 - r.z0) * j) / 8); return { n: N, bits, level };
}
