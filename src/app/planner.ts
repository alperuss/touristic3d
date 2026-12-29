/** From two points to playable routes: loads the street networks it needs, asks the router, then replaces estimates by exact vehicle paths. No DOM, no three.js. */
import type { RouteOption, TransitData, TransitLine } from '../contracts';
import type { Frame } from '../geo/frame';
import type { Nets } from '../geo/nets';
import type { ShapeBuilder } from '../geo/shapes';
import { Router, type Itinerary, type RouteEnd } from '../routing/router';
import { walkView } from '../routing/view';

export interface Disc { x: number; z: number; r: number }
export interface PlannerDeps { frame: Frame; nets: Nets; shapes: ShapeBuilder; transit: TransitData; needNets(p: Disc[], progress?: (done: number, all: number) => void): Promise<void> }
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
      this.refined.add(i); const p = this.lines.get(q.lines[0])?.patterns.find((x) => x.stops.includes(i)); if (p) try { shapes.refineStop(q, p); n++; } catch (e) { console.warn('stop', q.name, e); }
    }
    return n;
  }
  private router(): Router { const { nets, transit } = this.d; return new Router({ walk: walkView(nets), transit, nearest: (x, z, m) => nets.nearestWalk(x, z, m)?.node ?? -1, drive: (a, b) => nets.routeDrive([a.x, a.y, a.z], [b.x, b.y, b.z]) }); }

  async search(from: RouteEnd, to: RouteEnd): Promise<RouteOption[]> {
    const D = Math.hypot(from.x - to.x, from.z - to.z), pts: Disc[] = [{ x: from.x, z: from.z, r: 900 }, { x: to.x, z: to.z, r: 900 }]; if (D < 4500) for (let t = 0.2; t < 0.85; t += 0.2) pts.push({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t, r: 350 });
    await this.d.needNets(pts); this.refine(); this.found.clear(); const list = this.router().options(from, to); for (const { option, itinerary } of list) this.found.set(option.id, { option, itinerary, from, to, ready: false }); return list.map((l) => l.option);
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
    const again = this.router().realize(f.itinerary, f.from, f.to, true); if (!again) return null; again.id = r.id; again.tags = r.tags; f.option = again; f.ready = true; return f;
  }
}
