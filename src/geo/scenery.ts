/**
 * Trees and street furniture of one block. What is mapped comes first; the rest is filled in the way a city does it: one tree
 * species per street, lamps in rhythm along the kerb, traffic lights per approach, terraces where people eat.
 * Every object is checked against two rasters (surface material, traffic lanes), so nothing stands on a carriageway, on rails, in
 * water, inside a house, on a crossing or in front of a door.
 *
 * Meaning of `variant` where it is more than decoration: RoadSign see SIGN; Fountain size (0 = 1.5 m .. 1 = 12 m across);
 * TrafficLight > 0.5 = second head on the far or median side; Planter > 0.5 = long box; PowerPole > 0.5 = with transformer.
 */
import { BFlag, BType, Edge, Mat, Prop, Tree, type CellData } from '../contracts';
import { clamp, hash2, headingOf, smoothstep, TAU } from '../core/math';
import { pick, type StyleProfile } from '../core/style';
import { BlockRaster, EdgeGrid, hashStr, pointIn } from './blockraster';
import { cellIndex, cellRects, isFood, PointGrid } from './buildings';
import type { BlockContext } from './context';
import type { RoadEdge } from './roads';
import { area2, polygons, type Feat } from './tiles';
import { stages } from '../world/landmarks/hero/table';

type B = CellData['buildings'];
type G = Pick<CellData, 'ground' | 'crossings'>;
/** RoadSign variants (use `variant < value` in ascending order) */
export const SIGN = { stop: 0.1, giveWay: 0.3, crossing: 0.5, noEntry: 0.7, parking: 0.9 } as const;

const PX = 0.75, VOID = 250 /* water, outside */, HOUSE = 251;
const enum Lane { Free, Car, Rail, Foot, Cross, Stop, Door }
const enum Zone { None, Forest, Needle, Park, Garden, Cemetery, Scrub, Orchard, Yard, Meadow, Bare }
// surfaces, as bit masks over Mat
const bits = (...m: Mat[]) => m.reduce((s, v) => s | (1 << v), 0);
const PAVED = bits(Mat.Sidewalk, Mat.Cobble, Mat.Plaza, Mat.Quay), SOFT = bits(Mat.Base, Mat.Grass, Mat.Wood, Mat.Cemetery, Mat.Dirt, Mat.Playground), STAND = PAVED | SOFT | bits(Mat.Sand, Mat.Rock, Mat.Farmland), GREEN = SOFT | bits(Mat.Farmland, Mat.Rock);

const HEIGHT: Record<Tree, [number, number]> = { [Tree.Broad]: [11, 3.5], [Tree.Plane]: [14, 3.5], [Tree.Pine]: [13, 3], [Tree.Cypress]: [12, 3], [Tree.Linden]: [12, 3], [Tree.Palm]: [9, 3], [Tree.Blossom]: [5.5, 1.3], [Tree.Shrub]: [1.6, 0.6], [Tree.Conifer]: [15, 4], [Tree.Birch]: [12, 3], [Tree.Acacia]: [8, 2], [Tree.Olive]: [5, 1.2] };
const GENUS: [RegExp, Tree][] = [[/platan/, Tree.Plane], [/cupress|cypress|thuja|juniper/, Tree.Cypress], [/pinus|\bpine/, Tree.Pine], [/picea|abies|cedr|taxus|sequoia|larix|metasequoia|pseudotsuga/, Tree.Conifer], [/tilia|linden/, Tree.Linden], [/palm|phoenix|washingtonia|trachycarpus|cocos|roystonea|chamaerops|syagrus|arec/, Tree.Palm], [/prunus|cerasus|magnolia|malus|pyrus|lagerstroemia|cercis|jacaranda|plumeria/, Tree.Blossom], [/betula|birch/, Tree.Birch], [/acacia|robinia|albizia|gleditsia|delonix|sophora|styphnolobium|prosopis|samanea/, Tree.Acacia], [/olea|olive/, Tree.Olive]];
const POLES = new Set('JP TH VN PH ID IN BD LK NP PK BR MX CO PE EC BO VE GT HN NI SV DO KR TW KH LA MM MY NG GH KE'.split(' ')), POLES_SUBURB = new Set('US CA AU NZ RO BG RU UA GR TR IE ZA AR CL'.split(' ')), BIKES = new Set('NL DK DE BE JP SE FI CH AT CN'.split(' ')), HYDRANTS = new Set('US CA MX JP KR TW CN BR'.split(' '));
const DRY = new Set('EG SA AE QA KW BH OM YE LY DZ JO IQ IR SD NE ML MR TD SY'.split(' ')), MEDIT = new Set('TR GR CY IT ES PT HR ME AL MT IL LB SY TN MA DZ LY FR MC'.split(' '));

/** things already standing, for minimum distances */
class Taken {
  private m = new Map<number, number[]>();
  constructor(private s: number) {}
  private k(i: number, j: number) { return (i + 5000) * 20011 + (j + 5000); }
  add(x: number, z: number, r: number) { const k = this.k(Math.floor(x / this.s), Math.floor(z / this.s)), l = this.m.get(k); if (l) l.push(x, z, r); else this.m.set(k, [x, z, r]); }
  /** true if nothing is closer than r + its own radius */
  free(x: number, z: number, r: number): boolean { const s = this.s, q = r + 2; for (let i = Math.floor((x - q) / s); i <= Math.floor((x + q) / s); i++) for (let j = Math.floor((z - q) / s); j <= Math.floor((z + q) / s); j++) { const l = this.m.get(this.k(i, j)); if (l) for (let c = 0; c < l.length; c += 3) if ((l[c] - x) ** 2 + (l[c + 1] - z) ** 2 < (r + l[c + 2]) ** 2) return false; } return true; }
}
/** consecutive edges of one mapped street, so that lamps and trees keep their rhythm across side streets */
interface Chain { e: RoadEdge[]; len: number; seed: number; cls: string }
function chains(edges: RoadEdge[]): Chain[] {
  const o: Chain[] = []; let c: Chain | null = null, last: RoadEdge | null = null;
  for (const e of edges) { if (e.kind !== 'road' || e.tunnel || e.bridge || e.level !== 0) { last = null; continue; } if (c && last && last.seg === e.seg && last.b === e.a && last.cls === e.cls) { c.e.push(e); c.len += e.len; } else o.push((c = { e: [e], len: e.len, seed: hashStr(e.name ?? e.seg), cls: e.cls })); last = e; }
  return o;
}
type Visit = (x: number, z: number, ux: number, uz: number, e: RoadEdge, k: number, toNode: number) => void;
/** calls f at regular steps along the chain */
function along(c: Chain, step: number, start: number, f: Visit) {
  let acc = 0, next = start, k = 0;
  for (const e of c.e) { const p = e.pts; let in_ = 0; for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], l = Math.hypot(dx, dz); while (next <= acc + l && l > 1e-6) { const t = (next - acc) / l, s = in_ + next - acc; f(p[i - 2] + dx * t, p[i - 1] + dz * t, dx / l, dz / l, e, k++, Math.min(s, e.len - s)); next += step; } acc += l; in_ += l; } }
}

export interface SceneryStats { mapped: number; street: number; scattered: number; props: Record<number, number> }
export function buildScenery(ctx: BlockContext, style: StyleProfile, ground: Map<number, G>, b: Map<number, B>): Map<number, { trees: Float32Array; props: Float32Array }> { return buildSceneryWithStats(ctx, style, ground, b).cells; }
export function buildSceneryWithStats(ctx: BlockContext, style: StyleProfile, ground: Map<number, G>, blds: Map<number, B>): { cells: Map<number, { trees: Float32Array; props: Float32Array }>; stats: SceneryStats; /** the two rasters, for tests and debug pictures; overwritten by the next block */ mat: BlockRaster; lane: BlockRaster } {
  const R = ctx.rect, cc = ctx.area.country, lat = ctx.area.lat0, W = R.x1 - R.x0, D = R.z1 - R.z0, rects = cellRects(ctx), dry = DRY.has(cc) ? 0.3 : 1;
  const stats: SceneryStats = { mapped: 0, street: 0, scattered: 0, props: {} };
  const inside = (x: number, z: number) => x > R.x0 && x < R.x1 && z > R.z0 && z < R.z1;

  // ---- rasters: surface, lanes, land use zone, built share
  const mat = new BlockRaster(R, PX, 0, VOID, 'mat'), lane = new BlockRaster(R, PX, 0, 0, 'lane'), zone = new BlockRaster(R, 3);
  if (![...ground.values()].some((g) => g.ground.index.length)) sketchGround(ctx, mat);
  else for (const c of rects) { const g = ground.get(c.key)?.ground; if (!g) continue; const { v, index, range } = g; for (let m = 0; m < Mat.Count; m++) for (let i = range[m]; i < range[m + 1]; i += 3) { const p = index[i] * 2, q = index[i + 1] * 2, r = index[i + 2] * 2; mat.triangle(v[p] + c.cx, v[p + 1] + c.cz, v[q] + c.cx, v[q + 1] + c.cz, v[r] + c.cx, v[r + 1] + c.cz, m); } }
  const G16 = 16, bn = Math.ceil(Math.max(W, D) / G16) + 2, built = new Float32Array(bn * bn); const bi = (x: number, z: number) => clamp(Math.floor((z - R.z0) / G16), 0, bn - 1) * bn + clamp(Math.floor((x - R.x0) / G16), 0, bn - 1);
  interface Wall { ax: number; az: number; bx: number; bz: number; f: number; t: BType; fl: number; seed: number; i: number }
  const walls: Wall[] = [], fronts: { x: number; z: number; nx: number; nz: number; l: number; t: BType; fl: number; seed: number; h: number }[] = [];
  let bid = 0; const low = new PointGrid(60), high = new PointGrid(60);
  for (const c of rects) {
    const q = blds.get(c.key); if (!q) continue;
    for (let i = 0; i < q.n; i++, bid++) {
      const fl = q.flags[i], hidden = !!(fl & BFlag.Hidden); if (hidden && !(fl & BFlag.Monument)) continue; const solid = q.minHeight[i] < 2.4 && q.type[i] !== BType.Roof, rings: number[][] = [];
      for (let r = q.ring[i]; r < q.ring[i + 1]; r++) { const o: number[] = []; for (let v = q.ringV[r]; v < q.ringV[r + 1]; v++) o.push(q.v[v * 2] + c.cx, q.v[v * 2 + 1] + c.cz); rings.push(o); }
      if (solid && q.height[i] > 13) high.add(rings[0][0], rings[0][1]); else if (solid && !(fl & BFlag.Part) && q.type[i] !== BType.Small) low.add(rings[0][0], rings[0][1]);
      if (solid) { mat.polygon(rings, HOUSE); if (!(fl & BFlag.Part)) built[bi(rings[0][0], rings[0][1])] += area2(rings[0]) / 2; }
      let v = q.ringV[q.ring[i]]; const r = rings[0]; for (let k = 0; k < r.length; k += 2, v++) {
        const e = q.edge[v]; if (!(e & (Edge.Main | Edge.Shop))) continue; const j = (k + 2) % r.length, dx = r[j] - r[k], dz = r[j + 1] - r[k + 1], l = Math.hypot(dx, dz); if (l < 0.5) continue;
        if (e & Edge.Shop) walls.push({ ax: r[k], az: r[k + 1], bx: r[j], bz: r[j + 1], f: e, t: q.type[i], fl, seed: q.seed[i], i: bid });
        if (e & Edge.Main) fronts.push({ x: (r[k] + r[j]) / 2, z: (r[k + 1] + r[j + 1]) / 2, nx: dz / l, nz: -dx / l, l, t: q.type[i], fl, seed: q.seed[i], h: q.height[i] });
      }
    }
  }
  const share = boxBlur(built, bn, 2).map((v) => v / (25 * G16 * G16)), dens = (x: number, z: number) => share[bi(x, z)], quarter = boxBlur(built, bn, 8).map((v) => v / (289 * G16 * G16));
  // lanes
  for (const e of ctx.edges) { if (e.tunnel || e.level < 0) continue; if (e.kind === 'rail') { if (e.level === 0 || e.bridge) lane.line(e.pts, 1.9, Lane.Rail); } else if (e.kind === 'road' && !e.car && e.cls !== 'pedestrian') lane.line(e.pts, Math.min(e.hw, 1.1), Lane.Foot); else if (e.cls === 'pedestrian') lane.line(e.pts, Math.min(1.5, e.hw * 0.55), Lane.Foot); }
  for (const e of ctx.edges) if (e.kind === 'road' && e.car && !e.tunnel && e.level >= 0 && e.cls !== 'pedestrian') lane.line(e.pts, e.hw + 0.1, Lane.Car);
  for (const f of fronts) { const x = f.x + f.nx * 0.9, z = f.z + f.nz * 0.9; if (lane.at(x, z) === Lane.Free) lane.disc(x, z, 0.95, Lane.Door); }
  // crossings and stops stay clear
  const cross: number[] = []; for (const c of rects) { const g = ground.get(c.key)?.crossings; if (g) for (let i = 0; i < g.length; i += 6) cross.push(g[i] + c.cx, g[i + 1] + c.cz, g[i + 2], g[i + 3], g[i + 4], g[i + 5]); }
  for (let i = 0; i < cross.length; i += 6) { const s = Math.sin(cross[i + 2]), k = -Math.cos(cross[i + 2]), h = cross[i + 3] / 2 + 2.4; lane.line([cross[i] - s * h, cross[i + 1] - k * h, cross[i] + s * h, cross[i + 1] + k * h], cross[i + 4] / 2 + 0.35, Lane.Cross); }
  for (const f of ctx.infra) if (f.type === 1 && f.sub === 'transit' && /bus_stop|platform|tram_stop|stop$/.test(f.cls)) lane.disc(f.parts[0][0], f.parts[0][1], 5.2, Lane.Stop, true); else if (f.type !== 1 && f.cls === 'platform') for (const p of f.parts) lane.line(p, 1.6, Lane.Stop, true);
  // land use
  const zp: [number, Feat, Zone][] = []; const needle = (f: Feat) => /needleleaved/.test(String(f.tags.leaf_type));
  for (const f of ctx.landCover) if (f.type === 3 && (f.sub === 'forest' || f.sub === 'shrub')) zp.push([0, f, f.sub === 'forest' ? Zone.Forest : Zone.Scrub]);
  for (const f of ctx.landUse) if (f.type === 3) { const z = f.sub === 'park' ? Zone.Park : f.cls === 'garden' ? Zone.Garden : f.sub === 'cemetery' ? Zone.Cemetery : f.sub === 'residential' ? Zone.Yard : f.cls === 'orchard' || f.cls === 'vineyard' ? Zone.Orchard : f.cls === 'grass' || f.cls === 'meadow' ? Zone.Meadow : f.sub === 'recreation' || f.sub === 'pedestrian' || f.sub === 'construction' || f.cls === 'farmland' || f.cls === 'railway' ? Zone.Bare : f.sub === 'golf' || f.sub === 'education' || f.sub === 'medical' || f.cls === 'zoo' ? Zone.Garden : -1; if (z >= 0) zp.push([f.sub === 'residential' || f.sub === 'education' ? 1 : f.sub === 'park' ? 2 : 3, f, z as Zone]); }
  for (const f of ctx.land) if (f.type === 3) { const z = f.sub === 'forest' ? (needle(f) ? Zone.Needle : Zone.Forest) : f.sub === 'shrub' ? Zone.Scrub : f.sub === 'grass' ? Zone.Meadow : f.sub === 'sand' || f.sub === 'wetland' ? Zone.Bare : -1; if (z >= 0) zp.push([4, f, z as Zone]); }
  zp.sort((p, q) => p[0] - q[0]); for (const [, f, z] of zp) zone.polygon(f.parts, z);

  // ---- placement tests
  const D8: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];
  /** centre on an allowed surface, nothing solid within r, no lane within q (bit mask `pass` lets lane kinds through) */
  const ok = (x: number, z: number, r: number, q: number, allow: number, pass = 0): boolean => {
    const i = mat.index(x, z); if (i < 0) return false; const m = mat.data[i], l = lane.data[i]; if (m >= VOID || !((allow >> m) & 1) || (l && !((pass >> l) & 1))) return false;
    for (let k = 0; k < 8; k++) { const a = mat.at(x + D8[k][0] * r, z + D8[k][1] * r, VOID); if (a === HOUSE || (a === VOID && r > 0.5) || a === Mat.Asphalt && r < 0.6) return false; const c = lane.at(x + D8[k][0] * q, z + D8[k][1] * q, 0); if (c && !((pass >> c) & 1)) return false; }
    return true;
  };
  /** the nearest acceptable spot within `reach` metres, or null; mapped points are often half a metre off */
  const settle = (x: number, z: number, r: number, q: number, allow: number, reach: number, pass = 0): [number, number] | null => {
    if (ok(x, z, r, q, allow, pass)) return [x, z]; for (let d = 0.6; d <= reach; d += 0.6) for (let k = 0; k < 8; k++) { const a = x + D8[k][0] * d, c = z + D8[k][1] * d; if (ok(a, c, r, q, allow, pass)) return [a, c]; } return null;
  };
  const T: number[][] = rects.map(() => []), P: number[][] = rects.map(() => []), treeAt = new Taken(8), propAt = new Taken(4), lampAt = new PointGrid(20), mappedLamps = new PointGrid(40);
  const stage = stages(ctx.frame), BULKY = new Set<Prop>([Prop.Statue, Prop.Column, Prop.Planter, Prop.Kiosk, Prop.FoodCart, Prop.Fountain, Prop.Umbrella, Prop.InfoTotem, Prop.PhoneMast, Prop.Recycling]);
  const plant = (x: number, z: number, h: number, kind: Tree) => { if (stage(x, z)) return; const i = cellIndex(ctx, x, z), c = rects[i], r = hash2(Math.round((x - R.x0) * 10), Math.round((z - R.z0) * 10)); T[i].push(x - c.cx, ctx.y(x, z), z - c.cz, h, kind, r * TAU); };
  const put = (k: Prop, x: number, z: number, heading: number, variant = hash2(Math.round((x - R.x0) * 10), Math.round((z - R.z0) * 10) + 7), r = 0.5) => { if (!inside(x, z) || (BULKY.has(k) && stage(x, z))) return; const i = cellIndex(ctx, x, z), c = rects[i]; P[i].push(x - c.cx, ctx.y(x, z), z - c.cz, ((heading % TAU) + TAU) % TAU, k, clamp(variant, 0, 0.9999)); propAt.add(x, z, r); stats.props[k] = (stats.props[k] ?? 0) + 1; };
  const rnd = (a: number, b2: number) => hash2(a, b2);

  // ---- roads around a point
  const segs: number[] = [], segE: RoadEdge[] = []; for (const e of ctx.edges) if (e.kind === 'road' && !e.tunnel && e.level >= 0) for (let i = 2; i < e.pts.length; i += 2) { segs.push(e.pts[i - 2], e.pts[i - 1], e.pts[i], e.pts[i + 1]); segE.push(e); }
  const roads = new EdgeGrid({ x0: R.x0 - 40, z0: R.z0 - 40, x1: R.x1 + 40, z1: R.z1 + 40 }, 16, Float64Array.from(segs), segE.length);
  interface Near { e: RoadEdge; x: number; z: number; ux: number; uz: number; d: number }
  const nearest = (x: number, z: number, r: number, want: (e: RoadEdge) => boolean): Near | null => { let best: Near | null = null, bd = r; for (const i of roads.query(x - r, z - r, x + r, z + r)) { if (!want(segE[i])) continue; const ax = segs[i * 4], az = segs[i * 4 + 1], dx = segs[i * 4 + 2] - ax, dz = segs[i * 4 + 3] - az, l = Math.hypot(dx, dz) || 1, t = clamp(((x - ax) * dx + (z - az) * dz) / (l * l), 0, 1), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; best = { e: segE[i], x: px, z: pz, ux: dx / l, uz: dz / l, d }; } } return best; };
  const carRoad = (e: RoadEdge) => e.car, anyWay = () => true, toward = (x: number, z: number, n: Near | null, or: number) => (n && n.d > 0.2 ? headingOf(n.x - x, n.z - z) : or);
  const deg = new Map<string, RoadEdge[]>(); for (const e of ctx.edges) if (e.kind === 'road' && e.car && !e.tunnel && !e.bridge && e.level === 0 && e.sub !== 'driveway' && e.sub !== 'parking_aisle') for (const n of [e.a, e.b]) { const l = deg.get(n); if (l) l.push(e); else deg.set(n, [e]); }

  // =========================================================== traffic lights, pedestrian lights, signs
  const C = chains(ctx.edges), side = ctx.left ? -1 : 1; // +1: the light stands to the right of the direction of travel
  /** driver travels with (dx,dz), stop position (x,z) on the centre line */
  const light = (x: number, z: number, dx: number, dz: number, e: RoadEdge) => {
    const off = e.hw + 0.55, wide = e.lanes >= 3 || (e.oneway !== 0 && e.lanes >= 2 && e.hw > 3.8);
    for (const [s, v] of [[side, 0.2], ...(wide ? [[-side, 0.8]] : [])]) for (let back = 0; back < 6; back += 0.75) { const px = x - dx * back - dz * off * s, pz = z - dz * back + dx * off * s, p = settle(px, pz, 0.2, 0.25, STAND, 0.6, 1 << Lane.Door | 1 << Lane.Foot | 1 << Lane.Stop); if (!p) continue; const h = headingOf(-dx, -dz); if (signals.some((q) => (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 < 16 && Math.cos(q[2] - h) > 0.5)) break; if (!propAt.free(p[0], p[1], 0.2)) continue; signals.push([p[0], p[1], h]); put(Prop.TrafficLight, p[0], p[1], h, v, 0.25); break; }
  };
  const signals: [number, number, number][] = [], sigPts = ctx.infra.filter((f) => f.type === 1 && f.cls === 'traffic_signals').map((f) => ({ x: f.parts[0][0], z: f.parts[0][1], t: f.tags })), junction = new PointGrid(20);
  const approach = (n: [number, number], id: string, list: RoadEdge[]) => {
    for (const e of list) {
      const inB = e.b === id; if (inB ? e.oneway === -1 : e.oneway === 1) continue; const p = e.pts, m = p.length, q = inB ? [p[m - 4], p[m - 3], p[m - 2], p[m - 1]] : [p[2], p[3], p[0], p[1]], l = Math.hypot(q[2] - q[0], q[3] - q[1]) || 1, dx = (q[2] - q[0]) / l, dz = (q[3] - q[1]) / l;
      let back = 3; for (const o of list) if (o !== e) { const om = o.pts.length, od = o.a === id ? [o.pts[2] - o.pts[0], o.pts[3] - o.pts[1]] : [o.pts[om - 4] - o.pts[om - 2], o.pts[om - 3] - o.pts[om - 1]], ol = Math.hypot(od[0], od[1]) || 1, sin = Math.abs((od[0] * dz - od[1] * dx) / ol); if (sin > 0.35) back = Math.max(back, Math.min(14, (o.hw + (dx * 0 + 1.2)) / sin + 1.6)); }
      light(n[0] - dx * Math.min(back, e.len * 0.95), n[1] - dz * Math.min(back, e.len * 0.95), dx, dz, e);
    }
  };
  for (const s of sigPts) {
    let node: string | null = null, nd = 3; const near = nearest(s.x, s.z, 5, (e) => e.car && e.level === 0 && !e.bridge); if (!near) continue; for (const id of [near.e.a, near.e.b]) { const c = ctx.connectors.get(id); if (!c || (deg.get(id)?.length ?? 0) < 3) continue; const d = Math.hypot(c[0] - s.x, c[1] - s.z); if (d < nd) { nd = d; node = id; } }
    if (node) { const c = ctx.connectors.get(node)!; if (junction.count(c[0], c[1], 1) === 0) { junction.add(c[0], c[1]); approach(c, node, deg.get(node)!); } continue; }
    const e = near.e, tag = s.t['traffic_signals:direction'] ?? s.t.direction; let dir = e.oneway || (tag === 'forward' ? 1 : tag === 'backward' ? -1 : 0);
    if (!dir) { const b2 = ctx.connectors.get(e.b), a = ctx.connectors.get(e.a), da = a && (deg.get(e.a)?.length ?? 0) > 2 ? Math.hypot(a[0] - s.x, a[1] - s.z) : 1e3, db = b2 && (deg.get(e.b)?.length ?? 0) > 2 ? Math.hypot(b2[0] - s.x, b2[1] - s.z) : 1e3; if (Math.min(da, db) > 40) { light(near.x, near.z, near.ux, near.uz, e); light(near.x, near.z, -near.ux, -near.uz, e); continue; } dir = db < da ? 1 : -1; }
    light(near.x, near.z, near.ux * dir, near.uz * dir, e);
  }
  for (let i = 0; i < cross.length; i += 6) {
    const [x, z, h, L, w, kind] = cross.slice(i, i + 6), s = Math.sin(h), c = -Math.cos(h);
    if (kind === 1) for (const d of [1, -1]) { const p = settle(x + s * d * (L / 2 + 0.55) - c * d * (w / 2 + 0.45), z + c * d * (L / 2 + 0.55) + s * d * (w / 2 + 0.45), 0.2, 0.1, STAND, 0.6, 1 << Lane.Door | 1 << Lane.Foot | 1 << Lane.Stop | 1 << Lane.Cross); if (p && propAt.free(p[0], p[1], 0.15)) put(Prop.PedestrianLight, p[0], p[1], d > 0 ? h + Math.PI : h, undefined, 0.2); }
    else { const n = nearest(x, z, 4, carRoad); if (!n || n.e.hw < 2.4 || rnd(Math.round(x), Math.round(z)) > 0.75) continue; for (const d of n.e.oneway ? [n.e.oneway] : [1, -1]) { const dx = n.ux * d, dz = n.uz * d, o = n.e.hw + 0.45, p = settle(n.x - dx * (w / 2 + 0.9) - dz * o * side, n.z - dz * (w / 2 + 0.9) + dx * o * side, 0.2, 0.15, STAND, 0.6, 1 << Lane.Foot); if (p && propAt.free(p[0], p[1], 0.3)) put(Prop.RoadSign, p[0], p[1], headingOf(-dx, -dz), 0.4, 0.2); } }
  }

  // =========================================================== mapped furniture
  const wallAt = (x: number, z: number, reach: number): [number, number, number] | null => { let b1: [number, number, number] | null = null, bd = reach; for (let k = 0; k < 16; k++) { const s = Math.sin((k * TAU) / 16), c = -Math.cos((k * TAU) / 16); for (let d = 0; d < bd; d += 0.4) if (mat.at(x + s * d, z + c * d) === HOUSE) { bd = d; b1 = [x + s * d, z + c * d, (k * TAU) / 16 + Math.PI]; break; } } return b1; };
  const compass = (v: string | undefined) => { if (!v) return NaN; const n = parseFloat(v); if (Number.isFinite(n)) return (n * Math.PI) / 180; const i = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].indexOf(v.toUpperCase()); return i < 0 ? NaN : (i * Math.PI) / 4; };
  const place = (k: Prop, x: number, z: number, r: number, face: 'road' | 'path' | 'wall' | number, reach = 2.4, variant?: number, allow = STAND, pass = 1 << Lane.Door) => {
    if (!inside(x, z)) return; const p = settle(x, z, r, Math.min(r, 0.45), allow, reach, pass); if (!p || !propAt.free(p[0], p[1], r * 0.6)) return; let h: number;
    if (typeof face === 'number') h = face; else if (face === 'wall') { const w = wallAt(p[0], p[1], 5); h = w ? w[2] : toward(p[0], p[1], nearest(p[0], p[1], 20, anyWay), 0); } else h = toward(p[0], p[1], nearest(p[0], p[1], 25, face === 'road' ? carRoad : anyWay), (wallAt(p[0], p[1], 6)?.[2] ?? rnd(Math.round(x), Math.round(z)) * TAU));
    put(k, p[0], p[1], h, variant, r);
  };
  for (const f of ctx.infra) {
    const c = f.cls, t = f.tags, q = f.parts[0]; let x = q[0], z = q[1]; if (f.type === 3) { x = z = 0; for (let i = 0; i < q.length; i += 2) { x += q[i] / (q.length / 2); z += q[i + 1] / (q.length / 2); } } else if (f.type === 2) { const m = (q.length >> 2) << 1; x = q[m]; z = q[m + 1]; }
    if (!inside(x, z) && f.type !== 2) continue; const dir = compass(t.direction);
    switch (c) {
      case 'bench': { const h = Number.isNaN(dir) ? 'path' : dir; place(Prop.Bench, x, z, 0.55, h); break; }
      case 'waste_basket': place(Prop.Bin, x, z, 0.3, 'path'); break;
      case 'fire_hydrant': if (!/underground|wall/.test(String(t['fire_hydrant:type']))) place(Prop.Hydrant, x, z, 0.25, 'road'); break;
      case 'post_box': place(Prop.PostBox, x, z, 0.35, 'path'); break;
      case 'bicycle_parking': case 'bicycle_rental': if (/informal|building|shed/.test(String(t.bicycle_parking))) break; { const n = nearest(x, z, 12, anyWay), cap = Math.min(4, Math.max(1, Math.round(Number(t.capacity || 8) / 8))), ux = n?.ux ?? 1, uz = n?.uz ?? 0; for (let k = 0; k < cap; k++) place(Prop.BikeRack, x + ux * (k - (cap - 1) / 2) * 2.6, z + uz * (k - (cap - 1) / 2) * 2.6, 0.7, n ? headingOf(n.x - x || 1e-3, n.z - z) : 0, 2.4); } break;
      case 'atm': { const w = wallAt(x, z, 9); if (w) { const nx = Math.sin(w[2]), nz = -Math.cos(w[2]), px = w[0] + nx * 0.55, pz = w[1] + nz * 0.55; if (mat.at(px, pz, VOID) < VOID && lane.at(px, pz) !== Lane.Car && propAt.free(px, pz, 0.5)) put(Prop.Atm, px, pz, w[2], undefined, 0.5); } break; }
      case 'fountain': { const size = f.type === 3 ? Math.sqrt(Math.abs(area2(q)) / 2) : 3; if (f.type === 3 && size > 14) break; const p = settle(x, z, 1.4, 0.6, STAND, 5, 1 << Lane.Foot | 1 << Lane.Door); if (p) put(Prop.Fountain, p[0], p[1], 0, clamp((size - 1.5) / 10.5, 0, 0.99), Math.max(1.4, size * 0.55)); break; }
      case 'artwork': case 'statue': if (/mural|graffiti|mosaic|painting|installation|tilework|stencil/.test(String(t.artwork_type))) break; place(/column|obelisk|stele/.test(String(t.artwork_type)) ? Prop.Column : Prop.Statue, x, z, 0.9, 'path', 3); break;
      case 'information': if (/board|map|guidepost|terminal/.test(String(t.information ?? 'board'))) place(Prop.InfoTotem, x, z, 0.4, 'path'); break;
      case 'advertising': place(Prop.InfoTotem, x, z, 0.5, 'path'); break;
      case 'vending_machine': if (/ticket/.test(String(t.vending))) place(Prop.TicketMachine, x, z, 0.4, 'path'); break;
      case 'street_lamp': { mappedLamps.add(x, z); const p = settle(x, z, 0.2, 0.15, STAND, 2.4, 1 << Lane.Foot | 1 << Lane.Stop); if (p && propAt.free(p[0], p[1], 0.3)) { const old = /historic|lantern|gas/.test(`${t.lamp_type} ${t.lamp_mount} ${t['lamp_model']}`) || lane.at(x, z) === Lane.Foot || !nearest(x, z, 12, carRoad); lampAt.add(p[0], p[1]); put(old ? Prop.HistoricLamp : Prop.StreetLamp, p[0], p[1], Number.isNaN(dir) ? toward(p[0], p[1], nearest(p[0], p[1], 30, old ? anyWay : carRoad), 0) : dir, undefined, 0.3); } break; }
      case 'recycling': case 'waste_disposal': place(Prop.Recycling, x, z, 0.8, 'road'); break;
      case 'planter': place(Prop.Planter, x, z, 0.6, 'road'); break;
      case 'power_pole': case 'utility_pole': { const p = settle(x, z, 0.25, 0.15, STAND, 2.4, 1 << Lane.Foot | 1 << Lane.Door); if (p) { mappedLamps.add(p[0], p[1]); lampAt.add(p[0], p[1]); put(Prop.PowerPole, p[0], p[1], toward(p[0], p[1], nearest(p[0], p[1], 20, carRoad), 0), undefined, 0.3); } break; }
      case 'communication_tower': case 'mobile_phone_tower': case 'communication_pole': if (f.type === 1) place(Prop.PhoneMast, x, z, 1, 0, 6); break;
      case 'flagpole': place(Prop.Flag, x, z, 0.3, 'path'); break;
      case 'stop': case 'give_way': { const n = nearest(x, z, 3, carRoad); if (!n) break; const ew = n.e, d = ew.oneway || (t.direction === 'backward' ? -1 : t.direction === 'forward' ? 1 : (() => { const a = ctx.connectors.get(ew.a), e2 = ctx.connectors.get(ew.b); return a && e2 && Math.hypot(a[0] - x, a[1] - z) < Math.hypot(e2[0] - x, e2[1] - z) ? -1 : 1; })()), dx = n.ux * d, dz = n.uz * d, o = ew.hw + 0.45, p = settle(n.x - dx - dz * o * side, n.z - dz + dx * o * side, 0.2, 0.15, STAND, 1.2, 1 << Lane.Foot | 1 << Lane.Door); if (p && propAt.free(p[0], p[1], 0.3)) put(Prop.RoadSign, p[0], p[1], headingOf(-dx, -dz), c === 'stop' ? 0.05 : 0.2, 0.2); break; }
      case 'bollard': case 'block': if (f.type === 1) { const p = settle(x, z, 0.15, 0.1, STAND | bits(Mat.Asphalt), 1.2, 1 << Lane.Foot | 1 << Lane.Door | 1 << Lane.Car); const n = nearest(x, z, 0.75, (e) => e.foot && (!e.car || e.hw < 2)); if (p && !(n && n.d < 0.7) && propAt.free(p[0], p[1], 0.3)) put(Prop.Bollard, p[0], p[1], 0, undefined, 0.15); } else for (const l of f.parts) { let acc = 0; for (let i = 2; i < l.length; i += 2) { const dx = l[i] - l[i - 2], dz = l[i + 1] - l[i - 1], L = Math.hypot(dx, dz); for (; acc < L; acc += 1.6) { const px = l[i - 2] + (dx * acc) / L, pz = l[i - 1] + (dz * acc) / L; if (inside(px, pz) && ok(px, pz, 0.15, 0.1, STAND, 1 << Lane.Door) && propAt.free(px, pz, 0.4)) put(Prop.Bollard, px, pz, 0, undefined, 0.15); } acc -= L; } } break;
    }
  }

  // =========================================================== mapped trees and rows
  const species = (t: Record<string, string>, or: Tree): Tree => { const s = `${t.genus ?? ''} ${t.species ?? ''} ${t.taxon ?? ''} ${t['genus:en'] ?? ''} ${t['species:en'] ?? ''}`.toLowerCase(); if (s.length > 4) for (const [r, k] of GENUS) if (r.test(s)) return k === Tree.Blossom && !bloom && !/prunus|cerasus|cercis/.test(s) ? Tree.Broad /* pears, magnolias and jacarandas are green for most of the year */ : k; if (t.leaf_type === 'palm' || t.type === 'palm') return Tree.Palm; if (t.leaf_type === 'needleleaved') return MEDIT.has(cc) ? Tree.Pine : Tree.Conifer; return s.trim() ? Tree.Broad : or; };
  // flowering trees stand for spring in East Asia; elsewhere they are a rare accent, and a whole street must not turn pink because its name drew the lot
  const bloom = /^(JP|KR|CN|TW)$/.test(cc), total = style.trees.reduce((s, t) => s + (t.kind === Tree.Blossom ? 0 : t.w), 0), kinds = bloom ? style.trees : style.trees.map((t) => (t.kind === Tree.Blossom ? { ...t, w: Math.min(t.w, total * 0.02) } : t));
  const urban = kinds.filter((t) => t.kind !== Tree.Shrub && t.kind !== Tree.Conifer), local = urban.length ? urban : kinds, tall = (k: Tree, r: number, f = 1) => (HEIGHT[k][0] + (r * 2 - 1) * HEIGHT[k][1]) * f;
  const streetKind = (x: number, z: number): Tree => { const n = nearest(x, z, 14, carRoad); return pick(local, n ? rnd(hashStr(n.e.name ?? n.e.seg), 3) : rnd(Math.round(x - R.x0), Math.round(z - R.z0))).kind; };
  let nTree = 0, listed = 0; for (const f of ctx.land) if (f.type === 1 && f.sub === 'tree' && inside(f.parts[0][0], f.parts[0][1])) listed++; const keep = Math.min(1, 5600 / Math.max(1, listed)), CAP = 6000, treeMap = new PointGrid(40), TREE_PASS = 1 << Lane.Door | 1 << Lane.Foot;
  const mappedTree = (x: number, z: number, t: Record<string, string>, kind?: Tree) => {
    if (!inside(x, z) || nTree >= CAP) return; if (keep < 1 && !nearest(x, z, 14, carRoad) && rnd(Math.round(x * 2), Math.round(z * 2)) > keep * keep) return; const p = settle(x, z, 0.5, 0.35, STAND, 2.4, TREE_PASS); if (!p || !treeAt.free(p[0], p[1], 0.7)) return; const r = rnd(Math.round((p[0] - R.x0) * 4), Math.round((p[1] - R.z0) * 4)); let h = parseFloat(t.height); const k = kind ?? species(t, streetKind(x, z)); if (!(h > 1.5 && h < 60)) h = tall(k, r, k === Tree.Plane || k === Tree.Broad || k === Tree.Linden ? (dens(x, z) > 0.45 ? 0.75 : 0.9) : 1);
    plant(p[0], p[1], h, k); treeAt.add(p[0], p[1], 0.8); treeMap.add(p[0], p[1]); nTree++; stats.mapped++;
  };
  for (const f of ctx.land) if (f.type === 1 && f.sub === 'tree') mappedTree(f.parts[0][0], f.parts[0][1], f.tags); else if (f.type === 1 && f.sub === 'shrub') mappedTree(f.parts[0][0], f.parts[0][1], {}, Tree.Shrub);
  for (const f of ctx.land) if (f.type === 2 && f.sub === 'tree') { const t = f.tags, n0 = f.parts[0], kind = species(t, streetKind(n0[0], n0[1])), step = kind === Tree.Cypress ? 4 : kind === Tree.Plane ? 9 : 7.5; for (const l of f.parts) { let acc = 0; for (let i = 2; i < l.length; i += 2) { const dx = l[i] - l[i - 2], dz = l[i + 1] - l[i - 1], L = Math.hypot(dx, dz) || 1; for (; acc < L; acc += step) mappedTree(l[i - 2] + (dx * acc) / L, l[i - 1] + (dz * acc) / L, t, kind); acc -= L; } } }
  const wellMapped = stats.mapped > 160;

  // =========================================================== along the streets
  const food = new PointGrid(20), famous = new PointGrid(40); for (const p of ctx.places) { const c = String(p.p.basic_category ?? ''), x = p.parts[0][0], z = p.parts[0][1]; if (isFood(c)) food.add(x, z); else if (/historic_site|monument|museum|public_plaza|tourist/.test(c)) famous.add(x, z); }
  const poleCity = POLES.has(cc), poleSub = POLES_SUBURB.has(cc), LAMPED = /^(motorway|trunk|primary|secondary|tertiary|residential|living_street|unclassified|pedestrian)$/;
  /** puts something beside the centre line; tries a little further out when the kerb is not where the width says */
  const beside = (x: number, z: number, ux: number, uz: number, s: number, off: number, r: number, q: number, allow: number, pass = 1 << Lane.Door): [number, number] | null => { for (const d of [0, 0.35, 0.8, 1.3]) { const px = x - uz * s * (off + d), pz = z + ux * s * (off + d); if (ok(px, pz, r, q, allow, pass)) return [px, pz]; } return null; };
  for (const c of C) {
    const e0 = c.e[0], cls = c.cls, foot = cls === 'pedestrian' || cls === 'footway'; if (c.len < 9) continue;
    const midE = c.e[c.e.length >> 1], mx = midE.pts[0], mz = midE.pts[1], d = dens(mx, mz), old = foot || cls === 'living_street' || (d > 0.42 && midE.hw + Math.min(midE.freeL, midE.freeR) < 8 && !/US|CA|AU|JP|KR|CN|TW|HK|AE/.test(cc)), poles = (poleCity || (poleSub && d < 0.22 && d > 0.03 && quarter[bi(mx, mz)] < 0.24 && low.count(mx, mz, 120) >= 8 && high.count(mx, mz, 170) < 3 /* rows of low houses: a park or a gap between towers is not a suburb */)) && /^(residential|tertiary|unclassified|living_street|secondary)$/.test(cls) && (cc !== 'JP' ? midE.hw < 6 : midE.hw < 4.6);
    // --- lamps
    const park = zone.at(mx, mz) === Zone.Park; const lit = LAMPED.test(cls) ? d > 0.05 || /primary|secondary|trunk|motorway/.test(cls) : cls === 'footway' && park && c.len > 40;
    if (lit && !e0.sub.includes('sidewalk')) {
      const both = e0.hw > 6.2, step = foot ? 26 : old ? 24 : 30, n = Math.max(1, Math.round(c.len / step));
      along(c, c.len / n, c.len / n / 2, (x, z, ux, uz, e, k, toNode) => {
        void toNode; if (!inside(x, z) || (poles && k % 2) || mappedLamps.nearest(x, z, 42) < 42 || lampAt.nearest(x, z, 13) < 13) return;
        const first = both ? 1 : (k + (c.seed & 1)) % 2 ? 1 : -1;
        for (const s of both ? [1, -1] : [first, -first]) { const p = beside(x, z, ux, uz, s, cls === 'pedestrian' ? Math.max(1.8, e.hw - 0.7) : e.hw + 0.45, 0.2, 0.15, STAND); if (!p || !propAt.free(p[0], p[1], 0.7) || !treeAt.free(p[0], p[1], 0.4)) continue; const h = headingOf(x - p[0], z - p[1]); put(old ? Prop.HistoricLamp : Prop.StreetLamp, p[0], p[1], h, undefined, 0.3); if (!both) break; }
        lampAt.add(x, z);
      });
    }
    if (poles && mappedLamps.count(mx, mz, 120) < 6) { const s = c.seed & 2 ? 1 : -1, n = Math.max(1, Math.round(c.len / 33)); along(c, c.len / n, c.len / n * 0.98, (x, z, ux, uz, e) => { if (!inside(x, z)) return; const p = beside(x, z, ux, uz, s, e.hw + 0.35, 0.2, 0.1, STAND) ?? beside(x, z, ux, uz, -s, e.hw + 0.35, 0.2, 0.1, STAND); if (p && propAt.free(p[0], p[1], 1.4)) put(Prop.PowerPole, p[0], p[1], headingOf(x - p[0], z - p[1]), undefined, 0.3); }); }
    // --- trees at the kerb: one species per street
    const want = /primary|secondary/.test(cls) ? 0.75 : /tertiary/.test(cls) ? 0.6 : /residential|unclassified|living_street/.test(cls) ? 0.42 : cls === 'pedestrian' && e0.hw > 4.5 ? 0.35 : 0;
    if (want && c.len > 24 && rnd(c.seed, 17) < want * (wellMapped ? 0.3 : 1) * (dry < 1 ? 0.6 : 1)) {
      const kind = pick(local, rnd(c.seed, 3)).kind, step = kind === Tree.Plane ? 10 : kind === Tree.Cypress ? 7 : 8.5, f = 0.72 + 0.2 * rnd(c.seed, 5), gap = rnd(c.seed, 9) * 4;
      for (const s of [1, -1]) along(c, step, 5 + gap, (x, z, ux, uz, e, k, toNode) => {
        const sw = s > 0 ? e.sr : e.sl, fr = s > 0 ? e.freeR : e.freeL; if (cls !== 'pedestrian' && (sw < 2.3 || fr - e.hw < 3)) return; if (nTree >= CAP || !inside(x, z) || (toNode < 7 && (deg.get(e.a)?.length ?? 0) > 2) || treeMap.nearest(x, z, 26) < 26 || rnd(c.seed + k, 21 + s) < 0.1) return;
        const p = beside(x, z, ux, uz, s, cls === 'pedestrian' ? e.hw - 1.6 : e.hw + 0.95, 1.5, 0.6, PAVED | SOFT, 0); if (!p || !treeAt.free(p[0], p[1], 3) || !propAt.free(p[0], p[1], 0.9)) return;
        plant(p[0], p[1], Math.min(tall(kind, rnd(c.seed + k * 7, 23 + s), f), 5 + (fr + e.hw) * 1.1), kind); treeAt.add(p[0], p[1], 1); nTree++; stats.street++;
      });
    }
    // --- bins, racks, hydrants
    if (!foot || cls === 'pedestrian') {
      const busy = food.count(mx, mz, 60) + famous.count(mx, mz, 60);
      if (busy > 3) along(c, 68, 14 + (c.seed % 17), (x, z, ux, uz, e, k) => { const s = k % 2 ? 1 : -1, p = beside(x, z, ux, uz, s, cls === 'pedestrian' ? Math.max(1.8, e.hw - 0.8) : e.hw + 0.5, 0.3, 0.2, PAVED); if (p && propAt.free(p[0], p[1], 1)) put(Prop.Bin, p[0], p[1], headingOf(p[0] - x, p[1] - z), undefined, 0.35); });
      if (BIKES.has(cc) && d > 0.18 && !old) along(c, cc === 'NL' || cc === 'DK' ? 44 : 110, 20 + (c.seed % 23), (x, z, ux, uz, e, k) => { const s = k % 2 ? -1 : 1; if ((s > 0 ? e.sr : e.sl) < 2.2) return; const p = beside(x, z, ux, uz, s, e.hw + 0.95, 0.7, 0.5, PAVED, 0); if (p && propAt.free(p[0], p[1], 1.2) && treeAt.free(p[0], p[1], 0.5)) put(Prop.BikeRack, p[0], p[1], headingOf(x - p[0], z - p[1]), undefined, 1); });
      if (HYDRANTS.has(cc) && (cc === 'US' || cc === 'CA') && e0.car) along(c, 95, 30 + (c.seed % 31), (x, z, ux, uz, e) => { const p = beside(x, z, ux, uz, c.seed & 4 ? 1 : -1, e.hw + 0.6, 0.25, 0.2, STAND); if (p && propAt.free(p[0], p[1], 1)) put(Prop.Hydrant, p[0], p[1], headingOf(x - p[0], z - p[1]), undefined, 0.3); });
    }
    // --- benches along park paths
    if (cls === 'footway' && park && c.len > 30) along(c, 38, 12 + (c.seed % 13), (x, z, ux, uz, e, k) => { const s = (k + c.seed) % 2 ? 1 : -1, p = beside(x, z, ux, uz, s, Math.max(1.2, e.hw) + 0.7, 0.6, 0.3, STAND); if (!p || !propAt.free(p[0], p[1], 2) || !treeAt.free(p[0], p[1], 0.3)) return; put(Prop.Bench, p[0], p[1], headingOf(x - p[0], z - p[1]), undefined, 0.8); if (k % 2) { const bx = p[0] + ux * 1.5, bz = p[1] + uz * 1.5; if (ok(bx, bz, 0.3, 0.2, STAND) && treeAt.free(bx, bz, 0.2)) put(Prop.Bin, bx, bz, headingOf(x - bx, z - bz), undefined, 0.3); } });
    // --- bollards where a pedestrian street meets traffic, with a gap in the middle to walk through
    if (cls === 'pedestrian' && e0.hw > 1.6) for (const [e, atB] of [[e0, false], [c.e[c.e.length - 1], true]] as const) {
      const l = deg.get(atB ? e.b : e.a); if (!l?.length) continue; const p = e.pts, m = p.length, q = atB ? [p[m - 2], p[m - 1], p[m - 4], p[m - 3]] : [p[0], p[1], p[2], p[3]], L = Math.hypot(q[2] - q[0], q[3] - q[1]) || 1, ux = (q[2] - q[0]) / L, uz = (q[3] - q[1]) / L, back = Math.max(...l.map((r) => r.hw)) + 1.6; if (e.len < back + 1) continue;
      for (let o = 0.85; o < e.hw + 1.2; o += 1.6) for (const s of [1, -1]) { const x = q[0] + ux * back - uz * o * s, z = q[1] + uz * back + ux * o * s; if (ok(x, z, 0.2, 0.1, PAVED | bits(Mat.Base, Mat.Asphalt), 1 << Lane.Foot | 1 << Lane.Door) && propAt.free(x, z, 0.35)) put(Prop.Bollard, x, z, 0, 0.5, 0.15); }
    }
  }

  // =========================================================== terraces
  let tables = 0; const TERRACE = PAVED | bits(Mat.Asphalt);
  const ranked = walls.map((w) => { const mx = (w.ax + w.bx) / 2, mz = (w.az + w.bz) / 2, n = inside(mx, mz) ? food.count(mx, mz, 16) : 0; return { w, s: n ? n * 0.4 + Math.min(6, famous.count(mx, mz, 70)) * 0.35 + (mat.at(mx + (w.bz - w.az) * 0.02, mz) === Mat.Plaza ? 1.5 : 0) + rnd(w.seed, 49) : 0 }; }).filter((q) => q.s > 0).sort((p, q) => q.s - p.s);
  for (const { w } of ranked) {
    let L = Math.hypot(w.bx - w.ax, w.bz - w.az); if (L < 3.6 || tables > 460) continue; if (L > 15) { const t0 = rnd(w.seed, 47) * (1 - 13 / L), dx = w.bx - w.ax, dz = w.bz - w.az; w.ax += dx * t0; w.az += dz * t0; w.bx = w.ax + (dx * 13) / L; w.bz = w.az + (dz * 13) / L; L = 13; } const ux = (w.bx - w.ax) / L, uz = (w.bz - w.az) / L, nx = uz, nz = -ux, mx = (w.ax + w.bx) / 2 + nx * 3, mz = (w.az + w.bz) / 2 + nz * 3; if (!inside(mx, mz)) continue;
    const n = food.count(mx, mz, 14); if (!n || rnd(w.seed, 51 + (w.i & 7)) > Math.min(0.85, n * 0.3)) continue;
    let depth = 0; for (; depth < 11; depth += 0.5) { const x = (w.ax + w.bx) / 2 + nx * (0.6 + depth), z = (w.az + w.bz) / 2 + nz * (0.6 + depth), m = mat.at(x, z, VOID), l = lane.at(x, z); if (m >= VOID || l === Lane.Car || l === Lane.Rail || l === Lane.Cross || l === Lane.Stop || !((TERRACE >> m) & 1)) break; }
    const use = Math.min(depth - 2.9, 4.6), rows = Math.floor((use + 0.35) / 1.95); if (rows < 1) continue; const mid = L / 2, brolly = rnd(w.seed, 53) < 0.35 + style.awnings * 0.5, m0 = 1.0, cnt = Math.floor((L - 2 * m0) / 2.15) + 1, gap = cnt > 1 ? (L - 2 * m0) / (cnt - 1) : 0; let any = 0;
    for (let r = 0; r < rows; r++) for (let k = 0; k < cnt; k++) {
      const s = m0 + k * gap; if (Math.abs(s - mid) < 1.05 && cnt > 2) continue; const o = 1.25 + r * 1.95, x = w.ax + ux * s + nx * o, z = w.az + uz * s + nz * o; if (!ok(x, z, 0.75, 0.75, TERRACE, 1 << Lane.Foot) || lane.at(x, z) === Lane.Foot || !propAt.free(x, z, 0.75) || !treeAt.free(x, z, 0.2)) continue;
      put(Prop.CafeTable, x, z, headingOf(nx, nz) + (rnd(w.seed + k, r) < 0.5 ? 0 : Math.PI / 2), undefined, 0.8); if (brolly && (k + r) % 2 === 0) put(Prop.Umbrella, x, z, headingOf(nx, nz), rnd(w.seed, 57), 0.2); tables++; any++;
    }
    if (any > 1 && rows > 0) for (const s of [0.35, L - 0.35]) { const o = Math.min(use, 1.95 * rows) * 0.62 + 0.4, x = w.ax + ux * s + nx * o, z = w.az + uz * s + nz * o; if (ok(x, z, 0.35, 0.3, TERRACE) && propAt.free(x, z, 0.3)) put(Prop.Planter, x, z, headingOf(ux, uz), 0.75, 0.5); }
  }

  // =========================================================== squares
  for (const f of ctx.landUse) if (f.type === 3 && f.sub === 'pedestrian') for (const rings of polygons(f)) {
    const A = Math.abs(area2(rings[0])) / 2; if (A < 500) continue; const r = rings[0], seed = hashStr(f.id), step = 13; let acc = 6, k = 0, cx = 0, cz = 0; for (let i = 0; i < r.length; i += 2) { cx += (r[i] * 2) / r.length; cz += (r[i + 1] * 2) / r.length; }
    for (let i = 0; i < r.length; i += 2) { const j = (i + 2) % r.length, dx = r[j] - r[i], dz = r[j + 1] - r[i + 1], L = Math.hypot(dx, dz); if (L < 1e-3) continue; for (; acc < L; acc += step, k++) { const x = r[i] + (dx * acc) / L - (dz / L) * 2.4, z = r[i + 1] + (dz * acc) / L + (dx / L) * 2.4, h = headingOf(-dz, dx); if (!inside(x, z) || !ok(x, z, 1, 0.5, PAVED | bits(Mat.Grass), 0) || !propAt.free(x, z, 1.2) || !treeAt.free(x, z, 0.6)) continue; if (k % 2 === 0) { if (lampAt.nearest(x, z, 15) >= 15 && mappedLamps.nearest(x, z, 40) >= 40) { put(Prop.HistoricLamp, x, z, h, undefined, 0.35); lampAt.add(x, z); } } else if (k % 4 === 1) put(Prop.Bench, x, z, h, undefined, 0.9); else if (rnd(seed, k) < 0.6) put(Prop.Planter, x, z, h, 0.3, 0.7); } acc -= L; }
    const fame = famous.count(cx, cz, Math.min(140, Math.sqrt(A) + 25)); if (A < 1200 || fame < 3 || !inside(cx, cz)) continue; let left = clamp(Math.round(A / 2600), 1, 4), box = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < r.length; i += 2) box = [Math.min(box[0], r[i]), Math.min(box[1], r[i + 1]), Math.max(box[2], r[i]), Math.max(box[3], r[i + 1])];
    let kiosk = A > 5000; for (let t = 0; t < 60 && left > 0; t++) { const x = box[0] + (box[2] - box[0]) * rnd(seed, t * 2), z = box[1] + (box[3] - box[1]) * rnd(seed, t * 2 + 1); if (!inside(x, z) || !pointIn(rings, x, z) || !ok(x, z, 2.2, 1.7, PAVED, 0) || !propAt.free(x, z, 3) || !treeAt.free(x, z, 1.6)) continue; put(kiosk ? Prop.Kiosk : Prop.FoodCart, x, z, toward(x, z, nearest(x, z, 30, anyWay), headingOf(cx - x, cz - z)), undefined, 1.8); kiosk = false; left--; }
  }

  // =========================================================== in front of famous and public buildings
  let totems = 0; for (const f of fronts) {
    const tx = f.nz, tz = -f.nx; // along the wall
    if (f.fl & BFlag.Monument && !(f.fl & BFlag.Part) && totems < 26 && f.l > 3 && rnd(f.seed, 61) < 0.7) for (const s of [f.l * 0.5 + 0.8, -f.l * 0.5 - 0.8, 3, -3]) { const x = f.x + f.nx * 2.2 + tx * s, z = f.z + f.nz * 2.2 + tz * s; if (inside(x, z) && ok(x, z, 0.7, 0.5, STAND, 0) && propAt.free(x, z, 0.7) && treeAt.free(x, z, 0.5)) { put(Prop.InfoTotem, x, z, headingOf(f.nx, f.nz), undefined, 0.5); totems++; break; } }
    if ((f.t === BType.Civic || (f.t === BType.Hotel && f.h > 24)) && f.l > 9 && rnd(f.seed, 63) < 0.6) for (const s of [-2.6, 2.6, -4.2]) { const x = f.x + f.nx * 1.5 + tx * s, z = f.z + f.nz * 1.5 + tz * s; if (inside(x, z) && ok(x, z, 0.4, 0.4, STAND, 0) && propAt.free(x, z, 0.4) && treeAt.free(x, z, 0.8)) put(Prop.Flag, x, z, headingOf(f.nx, f.nz), rnd(f.seed, 65), 0.3); }
  }

  // =========================================================== woods, parks, gardens, yards
  // jittered lattice anchored to the block, thinned by zone density and minimum distance: looks like blue noise and never changes
  const N = Math.round(W / 3.1), sx = W / N, NZ = Math.round(D / sx), sz = D / NZ, cell = sx * sz;
  //                                None Forest Needle Park Garden Cemetery Scrub Orchard Yard Meadow Bare : trees per m2, distance
  const RATE = [0, 1 / 26, 1 / 22, 1 / 130, 1 / 95, 1 / 85, 1 / 20, 1 / 34, 1 / 150, 1 / 700, 0], DIST = [0, 1.9, 1.7, 2.6, 2.1, 2, 1.1, 2.5, 2.6, 3, 9];
  const cherry = cc === 'JP' ? 0.12 : cc === 'KR' ? 0.1 : /CN|TW|VN/.test(cc) ? 0.06 : MEDIT.has(cc) ? 0.01 : 0.02; // ornamental cherries are the mark of Japan, elsewhere one garden in fifty has a flowering tree
  const wild = MEDIT.has(cc) && lat < 44 ? 1 : Math.abs(lat) > 54 ? 2 : Math.abs(lat) < 24 ? 3 : 0, WOODS: { kind: Tree; w: number }[][] = [[{ kind: Tree.Broad, w: 6 }, { kind: Tree.Linden, w: 2 }, { kind: Tree.Conifer, w: 2 }, { kind: Tree.Birch, w: 1 }], [{ kind: Tree.Pine, w: 5 }, { kind: Tree.Broad, w: 4 }, { kind: Tree.Cypress, w: 1 }], [{ kind: Tree.Conifer, w: 5 }, { kind: Tree.Birch, w: 3 }, { kind: Tree.Broad, w: 2 }], [{ kind: Tree.Broad, w: 7 }, { kind: Tree.Acacia, w: 1.5 }, { kind: Tree.Palm, w: 1 }]];
  const noise = (x: number, z: number, s: number) => { const u = (x - R.x0) / s, v = (z - R.z0) / s, i = Math.floor(u), j = Math.floor(v), a = smoothstep(0, 1, u - i), b2 = smoothstep(0, 1, v - j), h = (p: number, q: number) => hash2(p + ctx.bx * 131, q + ctx.by * 137); return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b2) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b2; };
  const zoneAt = (x: number, z: number, m: number): Zone => { let q = zone.at(x, z) as Zone; if (m === Mat.Wood && q !== Zone.Needle) q = Zone.Forest; else if (m === Mat.Cemetery) q = Zone.Cemetery; else if (q === Zone.None && (m === Mat.Base || m === Mat.Dirt)) q = Zone.Yard; else if (q === Zone.None && m === Mat.Grass) q = Zone.Garden; return q; };
  const rate = (q: Zone, x: number, z: number): number => { let r = RATE[q]; if (q === Zone.Park) r *= 0.35 + 2.2 * smoothstep(0.45, 0.8, noise(x, z, 34)); else if (q === Zone.Forest || q === Zone.Needle) r *= 0.7 + 0.5 * noise(x, z, 50); else if (q === Zone.Yard) { const d = dens(x, z); r *= d < 0.015 ? 0.12 : d < 0.3 ? 1 : 0.55; } else if (q === Zone.Garden) r *= 0.6 + noise(x, z, 22); return r * (q === Zone.Forest ? 1 : dry); };
  let expect = 0; for (let j = 0; j < NZ; j += 3) for (let i = 0; i < N; i += 3) { const x = R.x0 + (i + 0.5) * sx, z = R.z0 + (j + 0.5) * sz, m = mat.at(x, z, VOID); if (m < VOID && (GREEN >> m) & 1) expect += rate(zoneAt(x, z, m), x, z) * cell * 9; }
  const room = Math.max(0, 5000 - nTree), thin = Math.min(1, room / Math.max(1, expect * 0.82));
  for (let j = 0; j < NZ; j++) for (let i = 0; i < N; i++) {
    const h0 = hash2(i + ctx.bx * 977, j + ctx.by * 991), x = R.x0 + (i + 0.1 + 0.8 * hash2(i + 7919, j + ctx.by)) * sx, z = R.z0 + (j + 0.1 + 0.8 * hash2(i + ctx.bx, j + 7907)) * sz, mi = mat.index(x, z); if (mi < 0) continue; const m = mat.data[mi]; if (m >= VOID || !((GREEN >> m) & 1)) continue;
    const q = zoneAt(x, z, m); if (!RATE[q]) continue; const p = rate(q, x, z) * cell * thin; if (h0 > p) continue;
    const r1 = h0 / Math.max(p, 1e-9), r2 = hash2(i + 31, j + 37); let kind: Tree;
    if (q === Zone.Forest) kind = pick(WOODS[wild], r1).kind; else if (q === Zone.Needle) kind = wild === 1 ? (r1 < 0.85 ? Tree.Pine : Tree.Cypress) : r1 < 0.88 ? Tree.Conifer : Tree.Birch; else if (q === Zone.Cemetery) kind = wild === 1 ? (r1 < 0.7 ? Tree.Cypress : Tree.Pine) : cc === 'JP' ? (r1 < 0.5 ? Tree.Blossom : Tree.Shrub) : r1 < 0.45 ? Tree.Linden : r1 < 0.7 ? Tree.Conifer : Tree.Broad;
    else if (q === Zone.Scrub) kind = r1 < 0.88 ? Tree.Shrub : wild === 1 ? Tree.Olive : wild === 3 ? Tree.Acacia : Tree.Birch; else if (q === Zone.Orchard) kind = wild === 1 ? Tree.Olive : Tree.Blossom; else if (q === Zone.Garden || q === Zone.Yard) kind = r1 < 0.3 ? Tree.Shrub : r1 < 0.3 + cherry && wild !== 3 ? Tree.Blossom : pick(kinds, (r1 - 0.3 - cherry) / (0.7 - cherry)).kind; else kind = r1 < 0.16 ? Tree.Shrub : r1 < 0.16 + cherry / 2 ? Tree.Blossom : r1 < 0.55 ? pick(WOODS[wild], (r1 - 0.16 - cherry / 2) / (0.39 - cherry / 2)).kind : pick(kinds, (r1 - 0.55) / 0.45).kind;
    const shrub = kind === Tree.Shrub, wall = shrub ? 0.8 : q === Zone.Yard ? 1.8 : 2.2; if (!ok(x, z, wall, shrub ? 0.6 : 0.9, GREEN, 0) || !treeAt.free(x, z, shrub ? 0.5 : DIST[q] * 0.75) || !propAt.free(x, z, 0.6)) continue;
    plant(x, z, tall(kind, r2, q === Zone.Forest || q === Zone.Needle ? 1.1 : q === Zone.Yard || q === Zone.Garden ? 0.68 : 0.9), kind); treeAt.add(x, z, shrub ? 0.5 : DIST[q] * 0.75); stats.scattered++;
  }

  const cells = new Map<number, { trees: Float32Array; props: Float32Array }>(); rects.forEach((c, i) => cells.set(c.key, { trees: Float32Array.from(T[i]), props: Float32Array.from(P[i]) }));
  return { cells, stats, mat, lane };
}

function boxBlur(a: Float32Array, n: number, r: number): Float32Array {
  const t = new Float32Array(a.length), o = new Float32Array(a.length);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let s = 0; for (let k = -r; k <= r; k++) if (i + k >= 0 && i + k < n) s += a[j * n + i + k]; t[j * n + i] = s; }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let s = 0; for (let k = -r; k <= r; k++) if (j + k >= 0 && j + k < n) s += t[(j + k) * n + i]; o[j * n + i] = s; }
  return o;
}
/** rough surface map from the raw context, used when no ground mesh is available (tests, nets-only builds) */
function sketchGround(ctx: BlockContext, m: BlockRaster) {
  m.data.fill(Mat.Base);
  for (const f of ctx.landUse) if (f.type === 3) { const v = f.sub === 'park' || f.cls === 'grass' || f.cls === 'garden' || f.cls === 'meadow' ? Mat.Grass : f.sub === 'cemetery' ? Mat.Cemetery : f.sub === 'pedestrian' ? Mat.Plaza : f.cls === 'pitch' ? Mat.Pitch : f.cls === 'playground' ? Mat.Playground : f.cls === 'railway' ? Mat.Ballast : -1; if (v >= 0) m.polygon(f.parts, v); }
  for (const f of ctx.land) if (f.type === 3 && f.sub === 'forest') m.polygon(f.parts, Mat.Wood);
  for (const w of [...ctx.sea, ...ctx.inland]) m.polygon(w, VOID);
  const road = (e: RoadEdge) => e.kind === 'road' && !e.tunnel && e.level >= 0;
  for (const e of ctx.edges) if (road(e)) m.line(e.pts, e.car ? e.hw + Math.max(e.sl, e.sr) : e.hw, e.car ? (e.sl || e.sr ? Mat.Sidewalk : m.at(e.pts[0], e.pts[1], Mat.Base) % VOID) : e.cls === 'pedestrian' ? Mat.Plaza : Mat.Sidewalk);
  for (const e of ctx.edges) if (road(e) && e.car) m.line(e.pts, e.hw, Mat.Asphalt);
}
