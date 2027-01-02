/** From two points to playable routes: loads the street networks it needs, asks the router, then replaces estimates by exact vehicle paths. No DOM, no three.js. */
import { Walk, type RouteOption, type TransitData, type TransitLine, type TransitPattern } from '../contracts';
import type { Frame } from '../geo/frame';
import { Nets, Part } from '../geo/nets';
import { ShapeBuilder } from '../geo/shapes';
import { quickest } from '../routing/choose';
import { Router, type Itinerary, type RouteEnd } from '../routing/router';
import { gridFor, Shores, type ShoreGrid } from '../routing/shores';
import { walkView } from '../routing/view';

export interface Disc { x: number; z: number; r: number }
export interface PlannerDeps { frame: Frame; nets: Nets; shapes: ShapeBuilder; transit: TransitData; 
  /** full street networks, as the city is built on them */ needNets(p: Disc[], progress?: Progress): Promise<void>;
  /** The same without the houses around, for a fifth of the bytes. With it the search gets streets of its own, and a trip along streets where nobody walks loads only its lanes (`exact`) or tracks */ needWays?(p: Disc[], into: Nets, part: number, exact?: boolean, progress?: Progress): Promise<void>;
  /** land, water and bridges of a part of the city as cells (routing/shores.ts), from the map that is in the picture; null = there is none */ shores?(g: Omit<ShoreGrid, 'cell'>): Promise<Uint8Array | null> }
type Progress = (done: number, all: number) => void;
const STREET = new Set<number>([Walk.Sidewalk, Walk.Shared, Walk.Pedestrian]);
/** metres of paths from which on a piece of the walking network is a quarter and not a garden */
const TOWN = 12000, NEAR = 4500 /* m, up to here all streets in between are loaded for the search */;
const ENDS = 900 /* m around both ends whose streets are loaded for the search */, CLOSE = 380 /* the same when estimates tell which stops are of use */, DOOR = 90 /* and what nobody can do without */;
type Valley = RouteEnd & { up: number; lift: string };
/** the ride in the cabin and the queue below belong to the time from door to door */
const byLift = (o: RouteOption, v: Valley) => { o.gap = v.up; o.lift = v.lift; o.duration += 300 + v.up / 5; return o; };
type Tracks = Pick<TransitPattern, 'shape' | 'under' | 'dist' | 'poses'>;
interface Found { option: RouteOption; itinerary: Itinerary; from: RouteEnd; to: RouteEnd; /** the exact trip is there or being worked out */ work?: Promise<Found | null>; /** its lines, as they were built for it: another trip may use another stretch of them */ tracks?: [TransitPattern, Tracks][] }
/** points every `step` metres along a line of x, y, z */
function along(p: ArrayLike<number>, step: number, r: number): Disc[] { const o: Disc[] = []; for (let i = 3, left = 0; i < p.length; i += 3) { const L = Math.hypot(p[i] - p[i - 3], p[i + 2] - p[i - 1]); for (; left <= L; left += step) { const t = left / (L || 1); o.push({ x: p[i - 3] + (p[i] - p[i - 3]) * t, z: p[i - 1] + (p[i + 2] - p[i - 1]) * t, r }); } left -= L; } const n = p.length; if (n >= 3) o.push({ x: p[n - 3], z: p[n - 1], r }); return o; }

const breath = () => new Promise<void>((r) => { setTimeout(r); });
/** streets, the stops as they stand on them, and a router for both */
class Desk {
  private refined = new Set<number>(); private lines = new Map<string, TransitLine>(); private made: Router | null = null;
  /** what the map of the city knows about the trip that is looked for */ shores: Shores | null = null;
  constructor(readonly nets: Nets, readonly shapes: ShapeBuilder, readonly transit: TransitData, private frame: Frame, private twin?: Desk /* only part of its streets are loaded, and this one has the same lines */) { for (const l of transit.lines) this.lines.set(l.id, l); }
  line(id: string | undefined) { return id === undefined ? undefined : this.lines.get(id); }
  has(x: number, z: number) { return this.nets.has(this.frame.blockAt(x, z)); }

  /** exact waiting points for the stops whose streets are known by now; returns how many changed */
  refine(ms = Infinity): number {
    const { transit, nets, frame, shapes } = this, near = new Map<number, boolean>(), t0 = performance.now(); let n = 0;
    for (let i = 0; i < transit.stops.length && !(n && performance.now() - t0 > ms); i++) {
      const q = transit.stops[i]; if (this.refined.has(i) || !q.lines.length) continue; const k = frame.blockAt(q.x, q.z); let ok = near.get(k); if (ok === undefined) near.set(k, (ok = nets.has(k))); if (!ok) continue;
      this.refined.add(i); this.name(i); const p = this.lines.get(q.lines[0])?.patterns.find((x) => x.stops.includes(i)); if (p) try { shapes.refineStop(q, p); n++; } catch (e) { console.warn('stop', q.name, e); }
    }
    return n;
  }
  /** all stops whose streets are there, in pieces that do not stop the picture */
  async settle(rest: () => Promise<void> = breath) { while (this.refine(8)) await rest(); }
  get router(): Router {
    if (this.made) return this.made; const { nets, transit, shapes } = this, D = nets.drive;
    return (this.made = new Router({
      walk: walkView(nets), transit, nearest: (x, z, m) => nets.nearestWalk(x, z, m)?.node ?? -1, mainland: (x, z, m) => nets.nearestWalk(x, z, m, (e) => STREET.has(nets.walk.ekind[e]), TOWN)?.node ?? -1, drive: (a, b) => nets.routeDrive([a.x, a.y, a.z], [b.x, b.y, b.z]), known: this.twin && ((x, z) => this.has(x, z)), guess: this.twin && ((a, b, car) => this.shores?.way(a, b, car)),
      island: (n) => nets.walk.componentLength(n) < 2500, solid: (x, y, z) => y < shapes.terrain.at(x, z, y) + 2.5 /* who walks higher walks on a deck, as over the Rialto between its shops */ && (shapes.blocked?.(x, y, z) ?? false),
      kerbs: (e) => nets.kerbs(e.x, e.z).filter((q) => D.componentLength(D.to[q.h]) > 1500).map((q) => { const [x, y, z] = D.piece(q.h, q.s, q.s + 0.5), w = nets.walk.nearest(x, z, 30), W = nets.walk; return { x, y, z, d: Math.hypot(x - e.x, z - e.z), nodes: w ? [W.to[w.edge * 2], W.to[w.edge * 2 + 1]] : [] }; }),
    }, this.twin?.router));
  }
  /** signs that carry no name in the data are called after the street */
  private name(i: number) { const q = this.transit.stops[i], { nets } = this; if (q.name) return; q.name = (nets.nearestStreet(q.x, q.z, 90) ?? nets.nearestStreet(q.x, q.z, 260))?.name ?? ''; const en = nets.latin(q.name); if (en) q.names = { ...q.names, en }; const o = this.twin?.transit.stops[i]; if (o && !o.name) { o.name = q.name; o.names = q.names; } }
}
export class Planner {
  private found = new Map<string, Found>(); private main: Desk; private second: Desk | null = null; private turn = 0;
  constructor(private d: PlannerDeps) { this.main = new Desk(d.nets, d.shapes, d.transit, d.frame); }
  line(id: string | undefined) { return this.main.line(id); }
  clear() { this.found.clear(); }
  /** a trip begins: a search that is still going on must not take its routes away */
  halt() { this.turn++; }
  /** where the trip really begins and ends (a cable car station instead of its summit) */
  endsOf(r: RouteOption): RouteEnd[] { const f = this.found.get(r.id); return f ? [f.from, f.to] : []; }
  refine(ms = Infinity): number { return this.main.refine(ms); }
  /** the streets there have arrived */
  knows(e: { x: number; z: number }) { return this.desk.has(e.x, e.z) || this.main.has(e.x, e.z); }
  /** The desk of the search. Streets without houses are a little wider than those the city is built on, so the two never mix: a trip that is played was worked out on the exact ones. */
  private get desk(): Desk {
    if (!this.d.needWays) return this.main; if (this.second) return this.second; const { transit: t, shapes: s, frame } = this.d, nets = new Nets(frame), shapes = new ShapeBuilder(nets, s.terrain, s.area); shapes.blocked = (x, y, z) => s.blocked?.(x, y, z) ?? false;
    return (this.second = new Desk(nets, shapes, { ...t, stops: t.stops.map((q) => ({ ...q, access: q.access.slice() })), lines: t.lines.map((l) => ({ ...l, patterns: l.patterns.map((p) => ({ ...p, poses: p.poses?.slice() })) })) }, frame, this.main));
  }
  /** somebody will start or arrive here: the streets in front of these places set off, the next search finds them */
  expect(p: { x: number; z: number }[]) { this.load(p.map((e) => ({ x: e.x, z: e.z, r: DOOR }))).catch(() => {}); }
  private load(p: Disc[]) { const k = this.desk; return k === this.main ? this.d.needNets(p) : this.d.needWays!(p, k.nets, Part.All); }

  /** a summit with a cable car is reached from its valley station, not from the nearest road, which may lie at the foot of a cliff on the wrong side */
  private async valley(e: RouteEnd, also = false /* although a road goes up as well */): Promise<Valley | null> {
    const { nets } = this.desk, street = (x: number, z: number, r: number) => nets.nearestWalk(x, z, r, (k) => STREET.has(nets.walk.ekind[k]), TOWN), h = street(e.x, e.z, 250); if (!also && h && Math.abs(h.y - e.y) < 15 + h.d * 0.45) return null;
    for (const f of nets.liftFeet(e.x, e.z)) { await this.load([{ x: f.x, z: f.z, r: this.d.needWays ? CLOSE : ENDS }]); const s = street(f.x, f.z, 180); if (s && s.y < e.y - (also ? 120 : 50)) return { ...e, x: f.x, y: s.y, z: f.z, up: Math.hypot(f.x - e.x, f.z - e.z), lift: f.name }; }
    return null;
  }

  /** The ground under an end of the trip. Its block is often not loaded when the visitor chooses it, and height 0 would let the way end in a pit or on a stilt. */
  private foot(e: RouteEnd, nets = this.desk.nets) { if (!e.guess) return; const y = this.d.shapes.terrain.at(e.x, e.z, NaN); e.guess = Number.isNaN(y); e.y = e.guess ? nets.nearestWalk(e.x, e.z, 250)?.y ?? e.y : y; }

  /** @param first Gets the same list with estimated ways (`rough`), long before the streets are there, and once more when the way that it shows is exact; its answer = that way. A way through water is no estimate: without a map of the shores it is not called. */
  async search(from: RouteEnd, to: RouteEnd, first?: (r: RouteOption[]) => string | void): Promise<RouteOption[]> {
    const turn = ++this.turn, rest = async () => { await breath(); if (turn !== this.turn) throw new Error('another search has begun'); }; this.found.clear(); await rest(); const desk = this.desk, near = desk === this.main ? ENDS : CLOSE;
    const D = Math.hypot(from.x - to.x, from.z - to.z), S = desk.transit.stops, pts: Disc[] = [{ x: from.x, z: from.z, r: near }, { x: to.x, z: to.z, r: near }]; if (D < NEAR) for (let t = 0.2; t < 0.85; t += 0.2) pts.push({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t, r: desk === this.main ? 350 : 150 });
    const ways = async (exact: boolean, hasty = false) => { for (const t = performance.now(); ;) { await rest(); const n = desk.nets.size, l = await desk.router.calmly(from, to, 6, exact, rest); if (n === desk.nets.size || (hasty && l.length && performance.now() - t > 250)) return l; } /* or streets have arrived meanwhile; an estimate does not wait for the last of them */ }, keep = (l: { option: RouteOption; itinerary: Itinerary }[]) => {
      // a trip that is being worked out already, and has not changed, stays the same one
      const was = new Map(this.found); this.found.clear(); return l.map(({ option, itinerary }) => { const o = was.get(option.id); if (o?.work && !option.rough && Math.abs(o.option.duration - option.duration) < 5) { o.option.tags = option.tags; this.found.set(option.id, o); return o.option; } this.found.set(option.id, { option, itinerary, from, to }); return option; });
    };
    /** the walks to and from the vehicles that lead through streets nobody has seen yet */
    const blank = (l: { option: RouteOption }[]) => l.flatMap(({ option: o }) => (o.modes.length ? o.legs : []).filter((q) => q.kind === 'walk' && (q.from.stop === undefined || q.to.stop === undefined)).flatMap((q) => along(q.path ?? [], 220, 120)));
    const quick = (l: { option: RouteOption }[]) => Math.min(...l.filter((q) => q.option.modes.length && !q.option.modes.includes('taxi')).map((q) => q.option.duration)); let hoped = Infinity, held: { option: RouteOption; itinerary: Itinerary } | undefined;
    if (desk !== this.main) {
      // the streets in front of both ends are needed whatever comes out: they set off while the map of the city is asked about the water
      this.expect([from, to]);
      const { shores } = this.d, g = shores && gridFor(from, to), cell = g ? await shores(g).catch(() => null) : null; await rest(); desk.shores = g && cell ? new Shores({ ...g, cell }) : null;
      const l = await ways(false, true); hoped = quick(l); pts.push(...blank(l)); if (first && l.length && (cell || !shores)) {
        const show = (l: { option: RouteOption; itinerary: Itinerary }[]) => { for (const q of l) if (q.itinerary.guess) q.option.rough = true; const o = keep(l); quickest(o); return first(o); }; let id = show(l), now = l;
        // the streets of the one that is in the picture first: its film can begin while the others are still looked at
        if (!desk.nets.liftFeet(to.x, to.z).length) for (let i = 0; i < 3; i++) {
          const top = now.find((q) => q.option.id === id) ?? now[0]; if (!top || (i && !top.itinerary.guess)) break; const need = top.option.legs.filter((q) => q.kind === 'walk').flatMap((q) => along(q.path ?? [], 200, 40)); if (!top.option.legs.length || top.option.modes.includes('taxi') || (i && need.every((q) => desk.has(q.x, q.z)))) break;
          await this.load(need); await rest(); this.foot(from); this.foot(to); await desk.settle(rest); now = await ways(false, true); const t = now.find((q) => q.option.id === id) ?? now[0]; if (t && !t.itinerary.guess) { id = show(now); if (!now.find((q) => q.option.id === id)?.itinerary.guess) break; }
        }
        held = now.find((q) => q.option.id === id && !q.itinerary.guess);
      }
    }
    await this.load(pts); await rest(); this.foot(from); this.foot(to); const a = await this.valley(from), b = await this.valley(to); from = a ?? from; to = b ?? to; await desk.settle(rest); let list = await ways(D < NEAR);
    // The exact walks made another stop the better one; or the way there is much longer than hoped, perhaps only because it leads through streets that are not loaded (onto a bridge from behind)
    if (desk !== this.main) for (let i = 0, wide = false; i < 4; i++) { let more = blank(list).filter((q) => !desk.has(q.x, q.z)); if (!more.length && !wide && quick(list) > hoped * 1.15 + 120) { wide = true; more = [from, to].map((e) => ({ x: e.x, z: e.z, r: ENDS })); } if (!more.length) break; await this.load(more); await desk.settle(rest); list = await ways(D < NEAR); }
    // the road takes a long way round (up a mountain, around a bay) where a taxi would really help: follow the open ends of the streets, as for the trip itself
    const dull = () => D > 700 && !list.some((l) => l.option.modes.includes('taxi') || (l.option.duration < 1500 && l.option.climb < 150));
    for (let i = 0; i < 4 && D < NEAR && dull(); i++) { const more = [...desk.nets.openRoads(from.x, from.z, to), ...desk.nets.openRoads(to.x, to.z, from)]; if (!more.length) break; await this.load(more.map((q) => ({ ...q, r: 1 }))); if (desk.nets.routeDrive([from.x, from.y, from.z], [to.x, to.y, to.z])) { await desk.settle(rest); list = await ways(true); } }
    // only a taxi: public transport may stop beyond the streets that are loaded, a long walk from the sight
    if (D > 1500 && list.every((l) => l.option.modes.includes('taxi')) && [from, to].every((e) => S.some((s) => s.lines.length && Math.hypot(s.x - e.x, s.z - e.z) < 3400))) { await this.load([from, to].map((e) => ({ x: e.x, z: e.z, r: 2600 }))); await desk.settle(rest); list = await ways(D < NEAR); }
    // stops on the way where the traveller changes: their street gives them a name
    const legs = list.flatMap((l) => l.option.legs), mute = [...new Set(legs.flatMap((l) => [l.from.stop, l.to.stop]))].filter((i): i is number => i !== undefined && !S[i].name); if (mute.length) { await this.load(mute.map((i) => ({ x: S[i].x, z: S[i].z, r: 60 }))); await desk.settle(rest); for (const l of legs) for (const e of [l.from, l.to]) if (e.stop !== undefined && !e.name) e.name = S[e.stop].name; }
    // its film is running, on streets that are known: it stays, unless something much better has turned up
    if (held && !list.some((l) => l.option.id === held!.option.id) && held.option.duration < 180 + 1.1 * Math.min(...list.filter((l) => !l.option.modes.includes('taxi')).map((l) => l.option.duration))) list = [held, ...list.slice(0, 5)];
    await rest(); if (b) for (const { option } of list) byLift(option, b); const out = keep(list);
    // a road goes up as well, but most people take the cable car
    const v = b ? null : await this.valley(to, true), best = v && (await desk.router.calmly(from, v, 6, D < NEAR, rest)).find((l) => !l.option.modes.includes('taxi'));
    if (v && best) { const o = byLift(best.option, v); if (out.every((q) => q.modes.includes('taxi') || q.duration > o.duration * 1.1)) { o.id = `lift_${o.id}`; this.found.set(o.id, { option: o, itinerary: best.itinerary, from, to: v }); out.unshift(o); } }
    quickest(out); return out;
  }
  /** streets and vehicle paths along the whole route, then the final legs; null when the trip cannot be driven after all. Begun ahead of time it is there when it is asked for again.
   *  @param houses the city around both ends and the stations, which comes at the same time: ways into stations and to doors are planned round it */
  async prepare(r: RouteOption, progress: (f: number) => void = () => {}, houses?: Promise<unknown>): Promise<{ option: RouteOption; from: RouteEnd; to: RouteEnd } | null> {
    const f = this.found.get(r.id); if (!f) return null; const got = await (f.work ??= this.exact(f, r, progress, houses).catch((e) => { f.work = undefined; throw e; })); for (const [p, t] of got?.tracks ?? []) Object.assign(p, t); return got;
  }
  /** The real street or track of one ride, for the map: long before the whole trip is ready. false: nothing better is known than a curve through its stops. */
  async track(r: RouteOption, leg: number): Promise<boolean> {
    const l = r.legs[leg], { transit, shapes, nets, needWays } = this.d, line = this.line(l?.line), p = line?.patterns.find((x) => x.id === l.pattern); if (!line || !p) return false; const s = p.stops.slice(l.fromIdx!, l.toIdx! + 1).map((i) => transit.stops[i]), way = along(s.flatMap((q) => [q.x, 0, q.z]), 500, 230), road = line.mode === 'bus' || line.mode === 'trolleybus';
    if (!needWays || line.mode === 'ferry') await this.d.needNets(way); else await needWays(way, nets, road ? Part.Drive : Part.Rail, road); const deep = s.every((q) => q.underground), blind = deep && !!needWays && !s.every((q) => nets.has(this.d.frame.blockAt(q.x, q.z), Part.Rail)); await breath(); if (line.mode === 'ferry') await shapes.chart(p, transit.stops, l.fromIdx!, l.toIdx!, breath); shapes.build(line, p, transit.stops, l.fromIdx!, l.toIdx!, blind); return !!p.shape;
  }
  private async exact(f: Found, r: RouteOption, progress: (f: number) => void, houses?: Promise<unknown>): Promise<Found | null> {
    const { transit, shapes, nets, needWays } = this.d, main = this.main, walks: Disc[] = [], lanes: Disc[] = [], roads: Disc[] = [], rails: Disc[] = [], blind = new Set<object>(), deep = (i: number) => transit.stops[i].underground, seen = (i: number) => nets.has(this.d.frame.blockAt(transit.stops[i].x, transit.stops[i].z), Part.Rail);
    for (const l of r.legs) {
      if (l.kind === 'walk') { const p = l.path ?? []; walks.push(...along(p, p.length > 6 ? 150 : 200, p.length > 6 ? 130 : 260 /* an estimate */)); }
      else if (l.mode === 'taxi') { const p = l.path ?? [f.from.x, 0, f.from.z, f.to.x, 0, f.to.z]; (needWays ? roads : walks).push(...(l.path && needWays ? along(p, 200, 130) : along(p, 700, needWays ? 450 : 650))); }
      else { const p = this.line(l.line)!.patterns.find((x) => x.id === l.pattern)!, s = p.stops.slice(l.fromIdx!, l.toIdx! + 1), way = along(s.flatMap((i) => [transit.stops[i].x, 0, transit.stops[i].z]), 500, 230);
        if (!needWays || l.mode === 'ferry') walks.push(...way); else if (l.mode === 'bus' || l.mode === 'trolleybus') lanes.push(...way); else if (s.every(deep) && !s.every(seen)) blind.add(l); else rails.push(...way); }
    }
    const at = [0, 0, 0, 0], of = [0, 0, 0, 0], tell = (i: number) => (n: number, all: number) => { at[i] = n; of[i] = all; progress(at.reduce((a, b) => a + b) / Math.max(1, of.reduce((a, b) => a + b))); }, end = () => { this.foot(f.from, nets); this.foot(f.to, nets); };
    await Promise.all([houses, this.d.needNets(walks, tell(0)), lanes.length && needWays?.(lanes, nets, Part.Drive, true, tell(1)), roads.length && needWays?.(roads, nets, Part.Drive, false, tell(2)), rails.length && needWays?.(rails, nets, Part.Rail, false, tell(3))]); await main.settle();
    f.tracks = []; for (const l of r.legs) if (l.kind === 'ride' && l.line) {
      const line = this.line(l.line)!, p = line.patterns.find((x) => x.id === l.pattern)!; try { if (line.mode === 'ferry') await shapes.chart(p, transit.stops, l.fromIdx!, l.toIdx!, breath); shapes.build(line, p, transit.stops, l.fromIdx!, l.toIdx!, blind.has(l)); for (const i of [l.fromIdx!, l.toIdx!]) shapes.refineStop(transit.stops[p.stops[i]], p); } catch (e) { console.warn('shape', line.ref, e); } f.tracks.push([p, { shape: p.shape, under: p.under, dist: p.dist, poses: p.poses?.slice() }]); await breath();
    }
    // the road leaves the straight corridor (a bay, a mountain, a bridge upstream): follow the open ends of the roads from both sides
    if (r.modes.includes('taxi')) for (let i = 0; i < 7 && !nets.routeDrive([f.from.x, f.from.y, f.from.z], [f.to.x, f.to.y, f.to.z]); i++) { const more = [...nets.openRoads(f.from.x, f.from.z, f.to), ...nets.openRoads(f.to.x, f.to.z, f.from)].map((q) => ({ ...q, r: 1 })); if (!more.length) break; await (needWays ? needWays(more, nets, Part.Drive) : this.d.needNets(more)); }
    end(); const make = () => { const it = needWays ? main.router.anchor(f.itinerary, f.from, f.to) : f.itinerary; return main.router.realize(it, f.from, f.to, true); }; let again = make(); if (!again) return null;
    // the way leads around a corner that was not expected: a straight line through the houses is no way
    const lost = again.legs.filter((l) => l.kind === 'walk' && l.path?.length === 6 && l.distance > 120); if (lost.length && needWays) { await this.d.needNets(lost.flatMap((l) => along(l.path!, 300, 600))); await main.settle(); end(); again = make() ?? again; }
    again.id = r.id; again.tags = r.tags; if (r.lift !== undefined) byLift(again, f.to as Valley); f.option = again; return f;
  }
}
