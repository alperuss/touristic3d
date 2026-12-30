/** From two points to playable routes: loads the street networks it needs, asks the router, then replaces estimates by exact vehicle paths. No DOM, no three.js. */
import { Walk, type RouteOption, type TransitData, type TransitLine } from '../contracts';
import type { Frame } from '../geo/frame';
import type { Nets } from '../geo/nets';
import type { ShapeBuilder } from '../geo/shapes';
import { Router, type Itinerary, type RouteEnd } from '../routing/router';
import { walkView } from '../routing/view';

export interface Disc { x: number; z: number; r: number }
export interface PlannerDeps { frame: Frame; nets: Nets; shapes: ShapeBuilder; transit: TransitData; needNets(p: Disc[], progress?: (done: number, all: number) => void): Promise<void> }
const STREET = new Set<number>([Walk.Sidewalk, Walk.Shared, Walk.Pedestrian]);
/** metres of paths from which on a piece of the walking network is a quarter and not a garden */
const TOWN = 12000, NEAR = 4500 /* m, up to here all streets in between are loaded for the search */;
interface Found { option: RouteOption; itinerary: Itinerary; from: RouteEnd; to: RouteEnd; ready: boolean }

export class Planner {
  private refined = new Set<number>(); private found = new Map<string, Found>(); private lines = new Map<string, TransitLine>();
  constructor(private d: PlannerDeps) { for (const l of d.transit.lines) this.lines.set(l.id, l); }
  line(id: string | undefined) { return id === undefined ? undefined : this.lines.get(id); }
  clear() { this.found.clear(); }

  /** exact waiting points for the stops whose streets are known by now; returns how many changed */
  refine(max = Infinity): number {
    const { transit, nets, frame, shapes } = this.d, near = new Map<number, boolean>(); let n = 0;
    for (let i = 0; i < transit.stops.length && n < max; i++) {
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
      island: (n) => nets.walk.componentLength(n) < 2500,
      kerbs: (e) => nets.kerbs(e.x, e.z).filter((q) => D.componentLength(D.to[q.h]) > 1500).map((q) => { const [x, y, z] = D.piece(q.h, q.s, q.s + 0.5), w = nets.walk.nearest(x, z, 30), W = nets.walk; return { x, y, z, d: Math.hypot(x - e.x, z - e.z), nodes: w ? [W.to[w.edge * 2], W.to[w.edge * 2 + 1]] : [] }; }),
    }));
  }
  /** signs that carry no name in the data are called after the street */
  private name(i: number) { const q = this.d.transit.stops[i], { nets } = this.d; if (!q.name) q.name = (nets.nearestStreet(q.x, q.z, 90) ?? nets.nearestStreet(q.x, q.z, 260))?.name ?? ''; }

  async search(from: RouteEnd, to: RouteEnd): Promise<RouteOption[]> {
    const D = Math.hypot(from.x - to.x, from.z - to.z), S = this.d.transit.stops, pts: Disc[] = [{ x: from.x, z: from.z, r: 900 }, { x: to.x, z: to.z, r: 900 }]; if (D < NEAR) for (let t = 0.2; t < 0.85; t += 0.2) pts.push({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t, r: 350 });
    await this.d.needNets(pts); this.refine(); this.found.clear(); let list = this.router.options(from, to, 6, D < NEAR);
    // only a taxi: public transport may stop beyond the streets that are loaded, a long walk from the sight
    if (D > 1500 && list.every((l) => l.option.modes.includes('taxi')) && [from, to].every((e) => S.some((s) => s.lines.length && Math.hypot(s.x - e.x, s.z - e.z) < 3400))) { await this.d.needNets([from, to].map((e) => ({ x: e.x, z: e.z, r: 2600 }))); this.refine(); list = this.router.options(from, to, 6, D < NEAR); }
    // stops on the way where the traveller changes: their street gives them a name
    const legs = list.flatMap((l) => l.option.legs), blank = [...new Set(legs.flatMap((l) => [l.from.stop, l.to.stop]))].filter((i): i is number => i !== undefined && !S[i].name); if (blank.length) { await this.d.needNets(blank.map((i) => ({ x: S[i].x, z: S[i].z, r: 60 }))); this.refine(); for (const l of legs) for (const e of [l.from, l.to]) if (e.stop !== undefined && !e.name) e.name = S[e.stop].name; }
    for (const { option, itinerary } of list) this.found.set(option.id, { option, itinerary, from, to, ready: false }); return list.map((l) => l.option);
  }
  /** streets and vehicle paths along the whole route, then the final legs; null when the trip cannot be driven after all */
  async prepare(r: RouteOption, progress: (f: number) => void = () => {}): Promise<{ option: RouteOption; from: RouteEnd; to: RouteEnd } | null> {
    const f = this.found.get(r.id); if (!f) return null; if (f.ready) return f; const { transit, shapes } = this.d, pts: Disc[] = [];
    for (const l of r.legs) {
      if (l.kind === 'walk') { const p = l.path ?? []; for (let i = 0; i < p.length; i += 30) pts.push({ x: p[i], z: p[i + 2], r: 150 }); }
      else if (l.mode === 'taxi') { const n = Math.max(1, Math.ceil(Math.hypot(f.from.x - f.to.x, f.from.z - f.to.z) / 700)); for (let i = 0; i <= n; i++) pts.push({ x: f.from.x + ((f.to.x - f.from.x) * i) / n, z: f.from.z + ((f.to.z - f.from.z) * i) / n, r: 650 }); }
      else { const p = this.line(l.line)!.patterns.find((x) => x.id === l.pattern)!, q = p.stops.slice(l.fromIdx!, l.toIdx! + 1).map((i) => transit.stops[i]); q.forEach((a, i) => { const b = q[i + 1], n = b ? Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.z - b.z) / 600)) : 1; for (let k = 0; k < n; k++) pts.push({ x: b ? a.x + ((b.x - a.x) * k) / n : a.x, z: b ? a.z + ((b.z - a.z) * k) / n : a.z, r: 260 }); }); }
    }
    await this.d.needNets(pts, (n, all) => progress(all ? n / all : 1)); this.refine();
    for (const l of r.legs) if (l.kind === 'ride' && l.line) {
      const line = this.line(l.line)!, p = line.patterns.find((x) => x.id === l.pattern)!; try { shapes.build(line, p, transit.stops, l.fromIdx!, l.toIdx!); for (const i of [l.fromIdx!, l.toIdx!]) shapes.refineStop(transit.stops[p.stops[i]], p); } catch (e) { console.warn('shape', line.ref, e); }
    }
    // the road leaves the straight corridor (a bay, a mountain, a bridge upstream): follow the open ends of the roads from both sides
    if (r.modes.includes('taxi')) for (let i = 0; i < 7 && !this.d.nets.routeDrive([f.from.x, f.from.y, f.from.z], [f.to.x, f.to.y, f.to.z]); i++) { const more = [...this.d.nets.openRoads(f.from.x, f.from.z, f.to), ...this.d.nets.openRoads(f.to.x, f.to.z, f.from)]; if (!more.length) break; await this.d.needNets(more.map((q) => ({ ...q, r: 1 }))); }
    const again = this.router.realize(f.itinerary, f.from, f.to, true); if (!again) return null; again.id = r.id; again.tags = r.tags; f.option = again; f.ready = true; return f;
  }
}
