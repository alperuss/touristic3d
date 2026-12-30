/** Directed street graph for buses, taxis and ambient traffic. */
import { RoadClass, type DriveNet } from '../contracts';
import type { BlockContext } from './context';
import { drape, Heights, mergeChains, PartBuilder, type DeckLike } from './netpart';
import { tunnelHeights, WaterTest } from './profile';
import type { RoadEdge } from './roads';

const CLASS: Record<string, RoadClass> = { motorway: RoadClass.Motorway, trunk: RoadClass.Trunk, primary: RoadClass.Primary, secondary: RoadClass.Secondary, tertiary: RoadClass.Tertiary, residential: RoadClass.Residential, unclassified: RoadClass.Residential, living_street: RoadClass.Residential };
export const roadClass = (e: RoadEdge): RoadClass => CLASS[e.cls] ?? RoadClass.Service;
/** order of the per-edge extras */
const enum X { Oneway, Half, Lanes, Speed, Bus, Under }

/** closed to cars, but the data rarely says that buses may pass (Via dei Fori Imperiali): kept as a last resort for bus lines, bus = 2 */
const ROAD: Record<string, 1> = { trunk: 1, primary: 1, secondary: 1, tertiary: 1, unclassified: 1, residential: 1, living_street: 1, service: 1 };
export function buildDrive(ctx: BlockContext, decks: DeckLike | null): DriveNet {
  const P = new PartBuilder(ctx.rect), H = new Heights(ctx, decks), at = new Map<string, number>(), use = ctx.edges.filter((e) => e.kind === 'road' && (e.car || e.bus || e.cls in ROAD) && e.sub !== 'parking_aisle' && e.sub !== 'driveway' && e.cls !== 'track' && !(e.cls === 'pedestrian' && !(e.bus && e.hw > 1.5)) && !(e.cls in { footway: 1, steps: 1, path: 1, cycleway: 1, bridleway: 1 }));
  const down = use.filter((e) => e.tunnel && e.level < 0), prof = down.length ? tunnelHeights(down, use, H, new WaterTest(ctx), { depth: 6.2, underWater: 12, slope: 0.075 }) : new Map<string, (s: number) => number>();
  const nodeY = new Map<string, number>(), node = (k: string, x: number, z: number, y: number) => { let n = at.get(k); if (n === undefined) { at.set(k, (n = P.node(x, y, z))); nodeY.set(k, y); } return n; };
  const yOf = (e: RoadEdge) => { const f = prof.get(e.id); return f ? (_x: number, _z: number, s: number) => f(s) : (x: number, z: number) => H.at(e, x, z) + 0.02; };
  // a deck decides the height of the node it touches
  for (const e of [...use].sort((a, b) => Number(b.bridge) - Number(a.bridge))) { const y = yOf(e), p = e.pts, n = p.length; node(e.a, p[0], p[1], y(p[0], p[1], 0)); node(e.b, p[n - 2], p[n - 1], y(p[n - 2], p[n - 1], e.len)); }
  for (const e of use) {
    const back = e.oneway === -1, y = yOf(e), a = at.get(e.a)!, b = at.get(e.b)!; let p = drape(e.pts, y); const ya = nodeY.get(e.a)!, yb = nodeY.get(e.b)!, da = ya - p[1], db = yb - p[p.length - 2];
    if (Math.abs(da) > 0.03 || Math.abs(db) > 0.03) blend(p, da, db);
    if (back) { const q: number[] = []; for (let i = p.length - 3; i >= 0; i -= 3) q.push(p[i], p[i + 1], p[i + 2]); p = q; }
    P.edge(back ? b : a, back ? a : b, roadClass(e), p, P.name(e.name), [e.oneway ? 1 : 0, e.hw, Math.min(12, Math.max(1, e.lanes)), Math.min(130, e.speed), e.car ? 0 : e.bus ? 1 : 2, p.length > 5 && prof.has(e.id) && H.at(e, p[(p.length / 6 | 0) * 3], p[(p.length / 6 | 0) * 3 + 2]) - p[(p.length / 6 | 0) * 3 + 1] > 1.5 ? 1 : 0]);
  }
  mergeChains(P, (x, y) => x[X.Oneway] === y[X.Oneway] && x[X.Bus] === y[X.Bus] && Math.abs(x[X.Half] - y[X.Half]) < 0.5 && x[X.Lanes] === y[X.Lanes] && x[X.Speed] === y[X.Speed] && x[X.Under] === y[X.Under], (x) => x[X.Oneway] === 1);
  const { part, extra } = P.finish();
  return { ...part, oneway: Uint8Array.from(extra, (x) => x[X.Oneway]), half: Float32Array.from(extra, (x) => x[X.Half]), lanes: Uint8Array.from(extra, (x) => x[X.Lanes]), speed: Uint8Array.from(extra, (x) => x[X.Speed]), bus: Uint8Array.from(extra, (x) => Math.round(x[X.Bus])), under: Uint8Array.from(extra, (x) => x[X.Under]) };
}
/** spreads a height difference at the ends over an 8 percent ramp */
export function blend(p: number[], da: number, db: number) {
  let L = 0; const n = p.length, s = [0]; for (let i = 3; i < n; i += 3) s.push((L += Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]))); const ra = Math.min(L, Math.max(4, Math.abs(da) / 0.08)), rb = Math.min(L, Math.max(4, Math.abs(db) / 0.08));
  for (let i = 0; i < n; i += 3) { const q = s[i / 3]; p[i + 1] += (L ? da * Math.max(0, 1 - q / ra) + db * Math.max(0, 1 - (L - q) / rb) : da); }
}
