/**
 * All networks of an area: one Graph each for walking, driving and rails (ferries included), fed block by block.
 * `nets.walk` can be handed to a router as it is (nodes, pos, each, len, kind, name, geometry); see graph.ts for the fast arrays.
 */
import { BLOCK_Z, RailClass, RoadClass, Walk, type Lift, type NetBlock } from '../contracts';
import { driveLeft } from '../core/region';
import { reading } from '../core/names';
import { keyTile, type Frame, type Rect } from './frame';
import { Graph, type EdgeHit } from './graph';
import { lanePath, type Leg } from './lane';
import type { RailBlock, WaterMask } from './railnet';
import { search, type SearchOptions, type Spot } from './search';

const PAVED: Record<number, number> = { [Walk.Sidewalk]: 0, [Walk.Shared]: 0, [Walk.Bridge]: 0, [Walk.Zebra]: 1, [Walk.Signal]: 1, [Walk.Unmarked]: 1, [Walk.Underpass]: 2 }; // the rest: footpaths
export interface WalkRoute { pts: number[] /* xyz */; kinds: Walk[] /* per segment */; names: string[] /* per segment */; length: number; cost: number }
export interface DriveRoute { pts: number[] /* xyz along the kerb lane, corners rounded */; length: number; time: number /* seconds, lights and turns included */; kinds: RoadClass[]; names: string[] /* streets in order of travel */ }
export interface StreetHit { name: string; x: number; z: number; d: number }

/** cost of walking a metre; crossings also cost a fixed wait */
const FEEL: Record<number, number> = { [Walk.Pedestrian]: 0.92, [Walk.Footway]: 0.95, [Walk.Steps]: 1.9, [Walk.Path]: 1.15, [Walk.Shared]: 1.12, [Walk.Unmarked]: 1.5, [Walk.Underpass]: 1.3 }, WAIT: Record<number, number> = { [Walk.Signal]: 14, [Walk.Unmarked]: 7, [Walk.Zebra]: 4 };
export const fold = (s: string) => s.toLocaleLowerCase('en').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss').replace(/ø/g, 'o').replace(/ł/g, 'l');

/** metres of connected paths below which a piece counts as an island (museum courtyards, roof terraces): used only when nothing else is near */
const MAINLAND = 2500;
/** what of a block is wanted: for a ride its lanes or its tracks are enough, wherever nobody walks */
export const Part = { Walk: 1, Drive: 2, Rail: 4, All: 7 } as const;
export class Nets {
  private names: string[] = ['']; private ids = new Map<string, number>([['', 0]]); private got = new Map<number, number>() /* block -> parts */;
  readonly walk = new Graph(this.names, this.ids, (k) => PAVED[k] ?? 3); readonly drive = new Graph(this.names, this.ids, () => 0); readonly rail = new Graph(this.names, this.ids, (k) => k);
  readonly left: boolean; private masks = new Map<number, WaterMask & { r: Rect }>(); /** the block that was asked about last: a ship asks a hundred thousand times */ private basin: (WaterMask & { r: Rect }) | null = null; private folded: string[] = [];
  constructor(readonly frame: Frame) { this.left = driveLeft(frame.a.country); }

  private lifts: Lift[] = []; private roman = new Map<string, string>();
  /** a street name in Latin letters, when it is written in another script and the spelling is known */
  latin(name: string): string | undefined { return this.roman.get(name); }

  /** grows with every block that arrives: who was calculating meanwhile begins again */
  get size() { return this.sum; } private sum = 0;
  has(key: number, part: number = Part.All) { return ((this.got.get(key) ?? 0) & part) === part; }
  /** merges one block; parts that are there already are ignored */
  add(b: NetBlock, part: number = Part.All) {
    this.sum++;
    const old = this.got.get(b.key) ?? 0, fresh = part & ~old; if (!fresh) return; this.got.set(b.key, old | fresh); const [tx, ty] = keyTile(BLOCK_Z, b.key), r = this.frame.rect(BLOCK_Z, tx, ty), D = this.drive, R = this.rail;
    if (fresh & Part.Walk) this.walk.add(b.key, r, b.walk); if (fresh & Part.Drive) D.add(b.key, r, b.drive, (e, i) => { D.oneway[e] = b.drive.oneway[i]; D.half[e] = b.drive.half[i]; D.lanes[e] = b.drive.lanes[i]; D.speed[e] = b.drive.speed[i]; D.bus[e] = b.drive.bus[i]; D.under[e] = b.drive.under?.[i] ?? 0; }); if (fresh & Part.Rail) R.add(b.key, r, b.rail, (e, i) => { R.under[e] = b.rail.under[i]; }); const w = (b.rail as RailBlock).water; if (w) { this.basin = null; this.masks.set(b.key, { ...w, r }); }
    for (const [n, t] of b.latin ?? []) this.roman.set(n, reading(this.roman.get(n), t));
    for (const l of b.lifts ?? []) if (!this.lifts.some((o) => o.name === l.name && o.pts.length === l.pts.length && o.pts.every((v, i) => Math.abs(v - l.pts[i]) < 1))) this.lifts.push(l); // four blocks share a tile
    if (fresh & Part.Walk) this.walk.heal((x, z) => this.has(this.frame.blockAt(x, z), Part.Walk), Walk.Link);
  }

  /** 1 navigable water, 0 land, -1 block not loaded */
  water(x: number, z: number): 1 | 0 | -1 { let m = this.basin; if (!m || x < m.r.x0 || x >= m.r.x1 || z < m.r.z0 || z >= m.r.z1) { const k = this.frame.blockAt(x, z); this.basin = m = this.masks.get(k) ?? null; if (!m) return this.got.has(k) ? 0 : -1; } const i = Math.min(m.n - 1, Math.floor(((x - m.r.x0) / (m.r.x1 - m.r.x0)) * m.n)), j = Math.min(m.n - 1, Math.floor(((z - m.r.z0) / (m.r.z1 - m.r.z0)) * m.n)), q = j * m.n + i; return ((m.bits[q >> 3] >> (q & 7)) & 1) as 0 | 1; }
  waterLevel(x: number, z: number): number { const m = this.masks.get(this.frame.blockAt(x, z)); if (!m) return 0; const i = Math.round(((x - m.r.x0) / (m.r.x1 - m.r.x0)) * 8), j = Math.round(((z - m.r.z0) / (m.r.z1 - m.r.z0)) * 8); return m.level[Math.min(8, Math.max(0, j)) * 9 + Math.min(8, Math.max(0, i))]; }

  /** nearest walkable point. `name` is the street; reading `.node` turns the point into a node of the graph. */
  nearestWalk(x: number, z: number, max = 100, ok?: (e: number) => boolean, main = MAINLAND): EdgeHit | null {
    // not on a crossing or in an underpass, and pavements win over carriageway centre lines at about the same distance
    const W = this.walk, h = W.nearest(x, z, max, (e) => { const k = W.ekind[e]; return k !== Walk.Underpass && k !== Walk.Unmarked && k !== Walk.Zebra && k !== Walk.Signal && (!ok || ok(e)); }, main) ?? W.nearest(x, z, max, ok, main); if (h && !h.name) { const s = this.nearestStreet(x, z, 60); if (s) return Object.defineProperty(h, 'name', { value: s.name }); } return h;
  }
  /** where the cable cars that end near a place come from, nearest station first; they may change halfway (the middle hill of the Sugarloaf) or be cut by the edge of a map tile */
  liftFeet(x: number, z: number, max = 400): { x: number; z: number; name: string }[] {
    const ends = (l: Lift) => [[l.pts[0], l.pts[1]], [l.pts[l.pts.length - 2], l.pts[l.pts.length - 1]]], off = (l: Lift, p: number[]) => { let d = Infinity; for (let i = 2; i < l.pts.length; i += 2) { const ax = l.pts[i - 2], az = l.pts[i - 1], dx = l.pts[i] - ax, dz = l.pts[i + 1] - az, t = Math.min(1, Math.max(0, ((p[0] - ax) * dx + (p[1] - az) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(ax + dx * t - p[0], az + dz * t - p[1])); } return d; };
    const run = this.lifts.filter((l) => ends(l).some(([a, b]) => Math.hypot(a - x, b - z) < max)), JOINT = 190; for (let i = 0; i < run.length; i++) for (const l of this.lifts) if (!run.includes(l) && (ends(l).some((p) => off(run[i], p) < JOINT) || ends(run[i]).some((p) => off(l, p) < JOINT))) run.push(l);
    return run.flatMap((l) => ends(l).map(([a, b]) => ({ x: a, z: b, name: l.name || run.find((r) => r.name)?.name || '' }))).filter((p) => Math.hypot(p.x - x, p.z - z) >= max).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  }
  /** nearest named street or path */
  nearestStreet(x: number, z: number, max = 80): StreetHit | null { const f = (g: Graph) => g.nearest(x, z, max, (e) => g.ename[e] !== 0, 0), a = f(this.walk), b = f(this.drive), h = a && b ? (a.d <= b.d + 6 ? a : b) : a ?? b; return h ? { name: h.name, x: h.x, z: h.z, d: h.d } : null; }
  /** streets whose name contains the text (accents and case ignored), nearest to the area centre first */
  streets(text: string, limit = 12): StreetHit[] {
    const q = fold(text.trim()); if (q.length < 2) return []; for (let i = this.folded.length; i < this.names.length; i++) this.folded.push(fold(this.names[i])); const best = new Map<number, StreetHit & { w: number }>();
    const at = (s: string) => { const k = s.indexOf(q); return k < 0 ? 0 : k === 0 ? 3 : /[\s\-'’(]/.test(s[k - 1]) ? 2 : 1; }, hit = this.folded.map((s, i) => { const t = i ? this.roman.get(this.names[i]) : undefined; return i ? Math.max(at(s), t ? at(fold(t)) : 0) : 0; });
    for (const g of [this.drive, this.walk]) for (let e = 0; e < g.edges; e++) { const n = g.ename[e]; if (!hit[n]) continue; const m = ((g.g0[e] + g.g1[e]) >> 1) * 3, x = g.v[m], z = g.v[m + 2], d = Math.hypot(x, z), b = best.get(n); if (!b || d < b.d) best.set(n, { name: g.names[n], x, z, d, w: hit[n] }); }
    return [...best.values()].sort((a, b) => b.w - a.w || a.d - b.d).slice(0, limit).map(({ name, x, z, d }) => ({ name, x, z, d }));
  }

  /** reference A* between two points on foot */
  routeWalk(from: ArrayLike<number>, to: ArrayLike<number>, o: { max?: number; reach?: number } = {}): WalkRoute | null {
    const g = this.walk, A = this.nearestWalk(from[0], from[2], o.reach ?? 250), B = this.nearestWalk(to[0], to[2], o.reach ?? 250); if (!A || !B) return null; const a = A.node, b = B.node, n = g.nodes, D = new Float64Array(n).fill(Infinity), via = new Int32Array(n).fill(-1), done = new Uint8Array(n), q: [number, number][] = [], bx = g.pos[b * 3], bz = g.pos[b * 3 + 2];
    const push = (k: number, v: number) => { let i = q.length; q.push([k, v]); while (i) { const p = (i - 1) >> 1; if (q[p][0] <= k) break; q[i] = q[p]; i = p; } q[i] = [k, v]; };
    const pop = () => { const r = q[0], l = q.pop()!, m = q.length; if (m) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && q[c + 1][0] < q[c][0]) c++; if (q[c][0] >= l[0]) break; q[i] = q[c]; i = c; } q[i] = l; } return r[1]; };
    D[a] = 0; push(0, a);
    while (q.length) {
      const u = pop(); if (done[u]) continue; done[u] = 1; if (u === b) break; if (D[u] > (o.max ?? 20000)) return null;
      for (let h = g.head[u]; h >= 0; h = g.next[h]) { const v = g.to[h]; if (done[v]) continue; const e = h >> 1, k = g.ekind[e], c = D[u] + g.elen[e] * (FEEL[k] ?? 1) + (WAIT[k] ?? 0) + Math.max(0, g.pos[v * 3 + 1] - g.pos[u * 3 + 1]) * 4; if (c < D[v]) { D[v] = c; via[v] = h; push(c + Math.hypot(g.pos[v * 3] - bx, g.pos[v * 3 + 2] - bz) * 0.92, v); } }
    }
    if (D[b] === Infinity) return null; const hs: number[] = []; for (let v = b; v !== a; v = g.from(via[v])) hs.push(via[v]); hs.reverse(); const R: WalkRoute = { pts: [], kinds: [], names: [], length: 0, cost: D[b] };
    const add = (p: ArrayLike<number>, kind: Walk, name: string) => { for (let i = 0; i < p.length; i += 3) { const k = R.pts.length; if (k) { const d = Math.hypot(p[i] - R.pts[k - 3], p[i + 1] - R.pts[k - 2], p[i + 2] - R.pts[k - 1]); if (d < 0.02) continue; R.length += d; R.kinds.push(kind); R.names.push(name); } R.pts.push(p[i], p[i + 1], p[i + 2]); } };
    add([g.pos[a * 3], g.pos[a * 3 + 1], g.pos[a * 3 + 2]], Walk.Link, ''); for (const h of hs) add(g.piece(h), g.ekind[h >> 1], g.name(h >> 1)); if (R.pts.length === 3) add([B.x, B.y, B.z], Walk.Link, ''); return R;
  }

  /** rules of the road for a search on the drive net. `relax`: against one-way signs and through bus streets at a high price, for places the map locks in */
  driveRules(who: 'car' | 'bus', max: number, relax = false): SearchOptions {
    const g = this.drive, near = this.left ? -1 : 1, slow = who === 'bus' ? [1, 1, 1, 1, 1.05, 1.3, 1.7] : null;
    return {
      max, weight: (h) => { const e = h >> 1, no = (h & 1 && g.oneway[e]) || (who === 'car' && g.bus[e]); if (no && !relax) return Infinity; const f = no ? 7 : 1; return slow ? slow[g.ekind[e]] * [1, 0.85, 1.8][g.bus[e]] * (g.half[e] < 2 ? 1.5 : 1) * f : f * 3.6 / Math.max(8, g.speed[e] * 0.72) * (g.ekind[e] === RoadClass.Service ? 1.6 : 1); },
      turn: (h, k, t) => { const u = who === 'bus' ? 1 : 0.12, a = Math.abs(t); if (k === (h ^ 1)) return g.degree(g.to[h]) === 1 ? 260 * u : 1200 * u; return a > 2.7 ? 900 * u : a > 1.9 ? 120 * u : a > 0.6 ? (t * near > 0 ? 14 : 24) * u : 0; },
    };
  }
  /** positions a vehicle can take near a point: both directions, the kerb side of the point preferred */
  spots(x: number, z: number, max: number, who: 'car' | 'bus', wrongSide: number, most = 10, relax = false): Spot[] {
    const g = this.drive, o: (Spot & { d: number })[] = [], rules = this.driveRules(who, 1, relax), sg = this.left ? -1 : 1;
    g.around(x, z, max, (e) => {
      const q = g.project(e, x, z); if (q.d > max || (who === 'car' && (g.ekind[e] === RoadClass.Motorway || g.under[e]))) return; const L = g.elen[e];
      for (const h of [e * 2, e * 2 + 1]) { if (rules.weight(h) === Infinity) continue; const s = h & 1 ? L - q.s : q.s, a = g.heading(h, false), hd = localHeading(g, h, s) ?? a, lat = ((x - q.x) * Math.cos(hd) + (z - q.z) * Math.sin(hd)) * sg, side = lat < -1.2 ? (g.oneway[e] ? wrongSide * 0.6 : wrongSide) : lat < 1.2 && !g.oneway[e] ? wrongSide * 0.05 : 0; o.push({ h, s, d: q.d, cost: Math.max(0, q.d - g.half[e]) * 4 + Math.max(0, q.d - 30) * 5 + side + (g.ekind[e] === RoadClass.Service && who === 'bus' ? 12 : 0) + (g.bus[e] === 2 ? 25 : 0) }); }
    });
    return o.sort((a, b) => a.cost - b.cost).slice(0, most).map(({ h, s, cost }) => ({ h, s, cost }));
  }
  /** where a taxi can stop: streets that lead somewhere, looking further and further (a castle hill, a car-free island, a summit). Nearest first, one spot per street */
  kerbs(x: number, z: number, max = 1200): Spot[] {
    const g = this.drive; let any: Spot[] = [];
    for (const d of [90, 240, 600, 1200]) { if (d > max && any.length) break; const s = this.spots(x, z, d, 'car', 12, 120).filter((q, i, l) => l.findIndex((o) => o.h >> 1 === q.h >> 1) === i), m = s.filter((q) => g.componentLength(g.to[q.h]) > 2500).slice(0, 40); if (m.length) return m; if (!any.length) any = s; } return any;
  }
  /** points just beyond the loaded blocks where roads that can be reached from (x, z) go on, those that lead towards the goal first: where to load next when a way is missing */
  openRoads(x: number, z: number, goal: { x: number; z: number }, most = 2): { x: number; z: number }[] {
    const g = this.drive, k = this.kerbs(x, z)[0]; if (!k) return []; const c = g.component(g.to[k.h]), best = new Map<number, { x: number; z: number; d: number }>();
    for (let n = 0; n < g.nodes; n++) {
      if (g.head[n] < 0 || g.component(n) !== c) continue; const X = g.pos[n * 3], Z = g.pos[n * 3 + 2]; if (g.degree(n) !== 1) continue;
      for (const [dx, dz] of [[15, 0], [-15, 0], [0, 15], [0, -15]]) { const b = this.frame.blockAt(X + dx, Z + dz); if (this.has(b, Part.Drive)) continue; const e = g.head[n] >> 1, d = Math.hypot(X - x, Z - z) * 0.8 + Math.hypot(X - goal.x, Z - goal.z) + (g.ekind[e] <= RoadClass.Tertiary ? 0 : 1500), o = best.get(b); if (!o || d < o.d) best.set(b, { x: X + dx, z: Z + dz, d }); }
    }
    return [...best.values()].sort((a, b) => a.d - b.d).slice(0, most);
  }
  /** taxi ride: from kerb to kerb, ready to drive on */
  routeDrive(from: ArrayLike<number>, to: ArrayLike<number>, o: { max?: number; reach?: number } = {}): DriveRoute | null {
    const g = this.drive, r = o.reach ?? 1200, near = (p: ArrayLike<number>) => { const main = (q: Spot) => g.componentLength(g.to[q.h]) > 2500, clear = (q: Spot): Spot => { const L = g.elen[q.h >> 1], a = g.degree(g.from(q.h)) > 2 ? 15 : 0, b = g.degree(g.to[q.h]) > 2 ? 15 : 0; return { ...q, s: L > a + b + 4 ? Math.min(L - b, Math.max(a, q.s)) : L / 2 }; } /* not in the mouth of a junction: the kerb turns away there and the traveller would wait on the carriageway */; let any: Spot[] = []; for (const d of [40, 90, 180, 450, 1200]) { if (d > r) break; const s = this.spots(p[0], p[2], d, 'car', 12).map(clear), m = s.filter(main); if (m.length) return m.map((q) => ({ ...q, cost: q.cost * 0.25 })); if (!any.length) any = s; } return any; }, best = (relax: boolean) => (A.length && B.length ? search(g, A, B, this.driveRules('car', o.max ?? 7200, relax)).filter((q) => q).sort((a, b) => a!.cost - b!.cost)[0] : undefined); let A = near(from), B = near(to), f = best(false);
    // car parks behind a barrier, one-way pockets, pedestrian quarters: first look further around, then bend the rules
    for (const relax of [false, true]) if (!f) { const wide = (p: ArrayLike<number>) => this.spots(p[0], p[2], 306, 'car', 12, 70, relax).map((q) => ({ ...q, cost: q.cost * 0.25 })); A = wide(from); B = wide(to); f = best(relax); } if (!f) return null; const legs: Leg[] = legsOf(g, f.path, A[f.source].s, B[f.target].s), pts = lanePath(g, legs, { left: this.left, halfWidth: 0.93, offset: true, radius: 5.5 }); if (pts.length < 6) return null;
    let length = 0; for (let i = 3; i < pts.length; i += 3) length += Math.hypot(pts[i] - pts[i - 3], pts[i + 1] - pts[i - 2], pts[i + 2] - pts[i - 1]); const names: string[] = []; for (const h of f.path) { const n = g.name(h >> 1); if (n && names[names.length - 1] !== n) names.push(n); }
    let time = 0; legs.forEach((l, i) => { const e = l.h >> 1; time += ((l.s1 - l.s0) * 3.6) / Math.max(8, g.speed[e] * 0.72); if (i && g.degree(g.from(l.h)) > 2) time += g.ekind[e] <= RoadClass.Tertiary ? 5 : 2; }); return { pts, length, time, kinds: f.path.map((h) => g.ekind[h >> 1]), names };
  }
  /** rails that a mode may use */
  static readonly RAILS: Record<string, RailClass[]> = { tram: [RailClass.Tram, RailClass.LightRail, RailClass.Funicular], metro: [RailClass.Subway, RailClass.LightRail, RailClass.Rail, RailClass.Monorail], rail: [RailClass.Rail, RailClass.LightRail, RailClass.Subway], funicular: [RailClass.Funicular, RailClass.Rail, RailClass.Tram], monorail: [RailClass.Monorail, RailClass.LightRail, RailClass.Subway], ferry: [RailClass.Ferry] };
}

/** path of half edges -> legs with the partial first and last piece */
export function legsOf(g: Graph, path: number[], s0: number, s1: number): Leg[] {
  if (path.length === 1) return [{ h: path[0], s0: Math.min(s0, s1), s1: Math.max(s0, s1) }]; return path.map((h, i) => ({ h, s0: i ? 0 : s0, s1: i === path.length - 1 ? s1 : g.elen[h >> 1] }));
}
/** heading of a half edge at a distance along it */
export function localHeading(g: Graph, h: number, s: number): number | null {
  const e = h >> 1, back = !!(h & 1), v = g.geometry(e), n = v.length / 3, at = back ? g.elen[e] - s : s; let acc = 0;
  for (let i = 1; i < n; i++) { const dx = v[i * 3] - v[i * 3 - 3], dz = v[i * 3 + 2] - v[i * 3 - 1], l = Math.hypot(dx, v[i * 3 + 1] - v[i * 3 - 2], dz); acc += l; if ((acc >= at - 1e-6 || i === n - 1) && l > 0.05) return back ? Math.atan2(-dx, dz) : Math.atan2(dx, -dz); } return null;
}
