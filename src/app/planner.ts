/** From two points to playable routes: loads the street networks it needs, asks the router, then replaces estimates by exact vehicle paths. No DOM, no three.js. */
import { Walk, type RouteOption, type TransitData, type TransitLine } from '../contracts';
import type { Frame } from '../geo/frame';
import type { Nets } from '../geo/nets';
import type { ShapeBuilder } from '../geo/shapes';
import { quickest } from '../routing/choose';
import { Router, type Itinerary, type RouteEnd } from '../routing/router';
import { walkView } from '../routing/view';

export interface Disc { x: number; z: number; r: number }
export interface PlannerDeps { frame: Frame; nets: Nets; shapes: ShapeBuilder; transit: TransitData; needNets(p: Disc[], progress?: (done: number, all: number) => void): Promise<void> }
const STREET = new Set<number>([Walk.Sidewalk, Walk.Shared, Walk.Pedestrian]);
/** metres of paths from which on a piece of the walking network is a quarter and not a garden */
const TOWN = 12000, NEAR = 4500 /* m, up to here all streets in between are loaded for the search */;
const ENDS = 900 /* m around both ends whose streets are loaded for the search */;
type Valley = RouteEnd & { up: number; lift: string };
/** the ride in the cabin and the queue below belong to the time from door to door */
const byLift = (o: RouteOption, v: Valley) => { o.gap = v.up; o.lift = v.lift; o.duration += 300 + v.up / 5; return o; };
interface Found { option: RouteOption; itinerary: Itinerary; from: RouteEnd; to: RouteEnd; ready: boolean }

const breath = () => new Promise<void>((r) => { setTimeout(r); });
export class Planner {
  private refined = new Set<number>(); private found = new Map<string, Found>(); private lines = new Map<string, TransitLine>();
  constructor(private d: PlannerDeps) { for (const l of d.transit.lines) this.lines.set(l.id, l); }
  line(id: string | undefined) { return id === undefined ? undefined : this.lines.get(id); }
  clear() { this.found.clear(); }
  /** where the trip really begins and ends (a cable car station instead of its summit) */
  endsOf(r: RouteOption): RouteEnd[] { const f = this.found.get(r.id); return f ? [f.from, f.to] : []; }

  /** exact waiting points for the stops whose streets are known by now; returns how many changed */
  refine(ms = Infinity): number {
    const { transit, nets, frame, shapes } = this.d, near = new Map<number, boolean>(), t0 = performance.now(); let n = 0;
    for (let i = 0; i < transit.stops.length && !(n && performance.now() - t0 > ms); i++) {
      const q = transit.stops[i]; if (this.refined.has(i) || !q.lines.length) continue; const k = frame.blockAt(q.x, q.z); let ok = near.get(k); if (ok === undefined) near.set(k, (ok = nets.has(k))); if (!ok) continue;
      this.refined.add(i); this.name(i); const p = this.lines.get(q.lines[0])?.patterns.find((x) => x.stops.includes(i)); if (p) try { shapes.refineStop(q, p); n++; } catch (e) { console.warn('stop', q.name, e); }
    }
    return n;
  }
  private routerOf: Router | null = null;
  private get router(): Router {
    if (this.routerOf) return this.routerOf; const { nets, transit } = this.d, D = nets.drive;
    return (this.routerOf = new Router({
      walk: walkView(nets), transit, nearest: (x, z, m) => nets.nearestWalk(x, z, m)?.node ?? -1, mainland: (x, z, m) => nets.nearestWalk(x, z, m, (e) => STREET.has(nets.walk.ekind[e]), TOWN)?.node ?? -1, drive: (a, b) => nets.routeDrive([a.x, a.y, a.z], [b.x, b.y, b.z]),
      island: (n) => nets.walk.componentLength(n) < 2500, solid: (x, y, z) => y < this.d.shapes.terrain.at(x, z, y) + 2.5 /* who walks higher walks on a deck, as over the Rialto between its shops */ && (this.d.shapes.blocked?.(x, y, z) ?? false),
      kerbs: (e) => nets.kerbs(e.x, e.z).filter((q) => D.componentLength(D.to[q.h]) > 1500).map((q) => { const [x, y, z] = D.piece(q.h, q.s, q.s + 0.5), w = nets.walk.nearest(x, z, 30), W = nets.walk; return { x, y, z, d: Math.hypot(x - e.x, z - e.z), nodes: w ? [W.to[w.edge * 2], W.to[w.edge * 2 + 1]] : [] }; }),
    }));
  }
  /** signs that carry no name in the data are called after the street */
  private name(i: number) { const q = this.d.transit.stops[i], { nets } = this.d; if (q.name) return; q.name = (nets.nearestStreet(q.x, q.z, 90) ?? nets.nearestStreet(q.x, q.z, 260))?.name ?? ''; const en = nets.latin(q.name); if (en) q.names = { ...q.names, en }; }

  /** a summit with a cable car is reached from its valley station, not from the nearest road, which may lie at the foot of a cliff on the wrong side */
  private async valley(e: RouteEnd, also = false /* although a road goes up as well */): Promise<Valley | null> {
    const { nets } = this.d, street = (x: number, z: number, r: number) => nets.nearestWalk(x, z, r, (k) => STREET.has(nets.walk.ekind[k]), TOWN), h = street(e.x, e.z, 250); if (!also && h && Math.abs(h.y - e.y) < 15 + h.d * 0.45) return null;
    for (const f of nets.liftFeet(e.x, e.z)) { await this.d.needNets([{ x: f.x, z: f.z, r: ENDS }]); const s = street(f.x, f.z, 180); if (s && s.y < e.y - (also ? 120 : 50)) return { ...e, x: f.x, y: s.y, z: f.z, up: Math.hypot(f.x - e.x, f.z - e.z), lift: f.name }; }
    return null;
  }

  /** The ground under an end of the trip. Its block is often not loaded when the visitor chooses it, and height 0 would let the way end in a pit or on a stilt. */
  private foot(e: RouteEnd) { if (!e.guess) return; const y = this.d.shapes.terrain.at(e.x, e.z, NaN); e.guess = Number.isNaN(y); e.y = e.guess ? this.d.nets.nearestWalk(e.x, e.z, 250)?.y ?? e.y : y; }

  /** all stops whose streets are there, in pieces that do not stop the picture */
  private async settle() { while (this.refine(8)) await breath(); }
  async search(from: RouteEnd, to: RouteEnd): Promise<RouteOption[]> {
    const D = Math.hypot(from.x - to.x, from.z - to.z), S = this.d.transit.stops, pts: Disc[] = [{ x: from.x, z: from.z, r: ENDS }, { x: to.x, z: to.z, r: ENDS }]; if (D < NEAR) for (let t = 0.2; t < 0.85; t += 0.2) pts.push({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t, r: 350 });
    await this.d.needNets(pts); this.foot(from); this.foot(to); const a = await this.valley(from), b = await this.valley(to); from = a ?? from; to = b ?? to; await this.settle(); this.found.clear(); await breath(); let list = this.router.options(from, to, 6, D < NEAR);
    // the road takes a long way round (up a mountain, around a bay) where a taxi would really help: follow the open ends of the streets, as for the trip itself
    const dull = () => D > 700 && !list.some((l) => l.option.modes.includes('taxi') || (l.option.duration < 1500 && l.option.climb < 150));
    for (let i = 0; i < 4 && D < NEAR && dull(); i++) { const more = [...this.d.nets.openRoads(from.x, from.z, to), ...this.d.nets.openRoads(to.x, to.z, from)]; if (!more.length) break; await this.d.needNets(more.map((q) => ({ ...q, r: 1 }))); if (this.d.nets.routeDrive([from.x, from.y, from.z], [to.x, to.y, to.z])) { await this.settle(); await breath(); list = this.router.options(from, to, 6, true); } }
    // only a taxi: public transport may stop beyond the streets that are loaded, a long walk from the sight
    if (D > 1500 && list.every((l) => l.option.modes.includes('taxi')) && [from, to].every((e) => S.some((s) => s.lines.length && Math.hypot(s.x - e.x, s.z - e.z) < 3400))) { await this.d.needNets([from, to].map((e) => ({ x: e.x, z: e.z, r: 2600 }))); await this.settle(); await breath(); list = this.router.options(from, to, 6, D < NEAR); }
    // stops on the way where the traveller changes: their street gives them a name
    const legs = list.flatMap((l) => l.option.legs), blank = [...new Set(legs.flatMap((l) => [l.from.stop, l.to.stop]))].filter((i): i is number => i !== undefined && !S[i].name); if (blank.length) { await this.d.needNets(blank.map((i) => ({ x: S[i].x, z: S[i].z, r: 60 }))); await this.settle(); for (const l of legs) for (const e of [l.from, l.to]) if (e.stop !== undefined && !e.name) e.name = S[e.stop].name; }
    if (b) for (const { option } of list) byLift(option, b);
    for (const { option, itinerary } of list) this.found.set(option.id, { option, itinerary, from, to, ready: false }); const out = list.map((l) => l.option);
    // a road goes up as well, but most people take the cable car
    const v = b ? null : await this.valley(to, true), best = v && this.router.options(from, v, 6, D < NEAR).find((l) => !l.option.modes.includes('taxi'));
    if (v && best) { const o = byLift(best.option, v); if (out.every((q) => q.modes.includes('taxi') || q.duration > o.duration * 1.1)) { o.id = `lift_${o.id}`; this.found.set(o.id, { option: o, itinerary: best.itinerary, from, to: v, ready: false }); out.unshift(o); } }
    quickest(out); return out;
  }
  /** streets and vehicle paths along the whole route, then the final legs; null when the trip cannot be driven after all */
  async prepare(r: RouteOption, progress: (f: number) => void = () => {}): Promise<{ option: RouteOption; from: RouteEnd; to: RouteEnd } | null> {
    const f = this.found.get(r.id); if (!f) return null; if (f.ready) return f; const { transit, shapes } = this.d, pts: Disc[] = [];
    for (const l of r.legs) {
      if (l.kind === 'walk') { const p = l.path ?? []; for (let i = 0; i < p.length; i += 30) pts.push({ x: p[i], z: p[i + 2], r: 150 }); }
      else if (l.mode === 'taxi') { const n = Math.max(1, Math.ceil(Math.hypot(f.from.x - f.to.x, f.from.z - f.to.z) / 700)); for (let i = 0; i <= n; i++) pts.push({ x: f.from.x + ((f.to.x - f.from.x) * i) / n, z: f.from.z + ((f.to.z - f.from.z) * i) / n, r: 650 }); }
      else { const p = this.line(l.line)!.patterns.find((x) => x.id === l.pattern)!, q = p.stops.slice(l.fromIdx!, l.toIdx! + 1).map((i) => transit.stops[i]); q.forEach((a, i) => { const b = q[i + 1], n = b ? Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.z - b.z) / 600)) : 1; for (let k = 0; k < n; k++) pts.push({ x: b ? a.x + ((b.x - a.x) * k) / n : a.x, z: b ? a.z + ((b.z - a.z) * k) / n : a.z, r: 260 }); }); }
    }
    await this.d.needNets(pts, (n, all) => progress(all ? n / all : 1)); await this.settle();
    for (const l of r.legs) if (l.kind === 'ride' && l.line) {
      const line = this.line(l.line)!, p = line.patterns.find((x) => x.id === l.pattern)!; try { shapes.build(line, p, transit.stops, l.fromIdx!, l.toIdx!); for (const i of [l.fromIdx!, l.toIdx!]) shapes.refineStop(transit.stops[p.stops[i]], p); } catch (e) { console.warn('shape', line.ref, e); }
    }
    // the road leaves the straight corridor (a bay, a mountain, a bridge upstream): follow the open ends of the roads from both sides
    if (r.modes.includes('taxi')) for (let i = 0; i < 7 && !this.d.nets.routeDrive([f.from.x, f.from.y, f.from.z], [f.to.x, f.to.y, f.to.z]); i++) { const more = [...this.d.nets.openRoads(f.from.x, f.from.z, f.to), ...this.d.nets.openRoads(f.to.x, f.to.z, f.from)]; if (!more.length) break; await this.d.needNets(more.map((q) => ({ ...q, r: 1 }))); }
    this.foot(f.from); this.foot(f.to); const again = this.router.realize(f.itinerary, f.from, f.to, true); if (!again) return null; again.id = r.id; again.tags = r.tags; if (r.lift !== undefined) byLift(again, f.to as Valley); f.option = again; f.ready = true; return f;
  }
}
