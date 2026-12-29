/**
 * Door-to-door route search: walking + frequency-based public transport (RAPTOR rounds with expected waits) + taxi.
 * search() needs only the streets around both ends; realize() turns an itinerary into drawable legs and is called again
 * once the streets, stops and vehicle paths along the chosen route are loaded.
 */
import { Walk, type Leg, type Mode, type RouteOption, type RouteTag, type TransitData, type TransitStop } from '../contracts';
import { walkSteps } from './steps';
import { append, straight, treePath, walkSeconds, walkTree, type WalkPath, type WalkTree, type WalkView } from './walk';

export interface RouteEnd { x: number; y: number; z: number; name: string; place?: string }
export type Hop = { kind: 'walk' } | { kind: 'ride'; pattern: number; from: number; to: number } | { kind: 'taxi' };
export interface Itinerary { hops: Hop[]; tags: RouteTag[]; score: number }
export interface DrivePath { pts: number[]; length: number; time: number }

export interface RouterDeps {
  walk: WalkView; transit: TransitData;
  /** nearest pavement node, -1 when nothing is loaded nearby */
  nearest(x: number, z: number, max: number): number;
  drive?(a: RouteEnd, b: RouteEnd): DrivePath | null;
}

interface Profile { tag: RouteTag; walk: number; wait: number; board: number; mode: Partial<Record<Mode, number>>; off?: Mode[] }
const PROFILES: Profile[] = [
  { tag: 'fastest', walk: 1.1, wait: 1.05, board: 60, mode: {} },
  { tag: 'lessWalking', walk: 2.8, wait: 1, board: 90, mode: {} },
  { tag: 'fewestTransfers', walk: 1.2, wait: 1, board: 420, mode: {} },
  { tag: 'scenic', walk: 1.05, wait: 0.9, board: 90, mode: { ferry: 0.35, tram: 0.6, funicular: 0.5, bus: 0.95, trolleybus: 0.95, metro: 1.7, rail: 1.3, monorail: 0.7 } },
  { tag: 'rail', walk: 1.15, wait: 1, board: 60, mode: {}, off: ['bus', 'trolleybus'] },
  { tag: 'bus', walk: 1.15, wait: 1, board: 60, mode: {}, off: ['metro', 'rail', 'tram', 'monorail', 'funicular', 'ferry'] },
];
const MAX_WALK = 1900 /* perceived seconds */, ROUNDS = 4, TRANSFER = 420 /* m */;
export const expectedWait = (headway: number) => Math.min(headway / 2, 720);

interface Pat { line: number; stops: number[]; run: number[]; mode: Mode; wait: number }
type Parent = { round: number; stop: number; pat: number; from: number; to: number; walkFrom: number }; // walkFrom >= 0: reached on foot from that stop

export class Router {
  private pats: Pat[] = []; private ref: [number, number][] = []; private at: number[][] = []; private near = new Map<number, [number, number][]>(); private grid = new Map<string, number[]>();
  constructor(readonly d: RouterDeps) {
    this.at = d.transit.stops.map(() => []);
    d.transit.lines.forEach((l, li) => l.patterns.forEach((p, pi) => { const id = this.pats.length; this.pats.push({ line: li, stops: p.stops, run: p.run, mode: l.mode, wait: expectedWait(l.headway) }); this.ref.push([li, pi]); for (const s of new Set(p.stops)) this.at[s].push(id); }));
    d.transit.stops.forEach((s, i) => { const k = `${Math.floor(s.x / TRANSFER)},${Math.floor(s.z / TRANSFER)}`; const g = this.grid.get(k); if (g) g.push(i); else this.grid.set(k, [i]); });
  }
  line(pattern: number) { const [l, p] = this.ref[pattern]; const line = this.d.transit.lines[l]; return { line, pattern: line.patterns[p] }; }

  /** stops within transfer distance: [stop, walking seconds] */
  private transfers(s: number): [number, number][] {
    let r = this.near.get(s); if (r) return r; r = [];
    const S = this.d.transit.stops, a = S[s], ci = Math.floor(a.x / TRANSFER), cj = Math.floor(a.z / TRANSFER);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const t of this.grid.get(`${i},${j}`) ?? []) { if (t === s) continue; const d = Math.hypot(S[t].x - a.x, S[t].z - a.z); if (d <= TRANSFER) r.push([t, walkSeconds(Walk.Sidewalk, d * 1.3, 0) + (a.underground ? 70 : 0) + (S[t].underground ? 70 : 0)]); }
    this.near.set(s, r); return r;
  }
  /** perceived cost and time between a walk tree root and each stop */
  private reach(tree: WalkTree, end: RouteEnd): Map<number, number> {
    const out = new Map<number, number>();
    this.d.transit.stops.forEach((s, i) => {
      if (Math.hypot(s.x - end.x, s.z - end.z) > 2300 || !this.at[i].length) return;
      let best = Infinity;
      for (const a of this.accessNodes(s)) best = Math.min(best, tree.cost[a]);
      if (best < MAX_WALK) out.set(i, best + (s.underground ? 75 : 0));
    });
    return out;
  }
  private accessNodes(s: TransitStop): number[] {
    const n = s.access.map((a) => a.node).filter((v) => v >= 0); if (n.length) return n;
    const k = this.d.nearest(s.x, s.z, s.underground ? 160 : 70); return k >= 0 ? [k] : [];
  }

  /** `allowTransit`/`allowTaxi` let the caller drop modes. Ends must lie on loaded streets. */
  search(from: RouteEnd, to: RouteEnd): Itinerary[] {
    const a = this.d.nearest(from.x, from.z, 250), b = this.d.nearest(to.x, to.z, 250), dist = Math.hypot(from.x - to.x, from.z - to.z), out: Itinerary[] = [];
    if (a >= 0 && b >= 0) {
      const ta = walkTree(this.d.walk, a, { max: Math.max(MAX_WALK, dist < 6000 ? 9000 : 0) }), tb = walkTree(this.d.walk, b, { reverse: true, max: MAX_WALK });
      if (Number.isFinite(ta.cost[b])) out.push({ hops: [{ kind: 'walk' }], tags: ['walkOnly'], score: ta.time[b] });
      if (dist > 350) { const A = this.reach(ta, from), B = this.reach(tb, to); for (const p of PROFILES) for (const it of this.raptor(p, A, B, ta.cost[b])) out.push(it); }
    }
    if (dist > 700) out.push({ hops: [{ kind: 'walk' }, { kind: 'taxi' }, { kind: 'walk' }], tags: ['taxi'], score: dist });
    // the same chain of rides found by several profiles becomes one option with several tags
    const uniq = new Map<string, Itinerary>();
    for (const it of out) { const k = it.hops.map((h) => (h.kind === 'ride' ? `${this.pats[h.pattern].line}:${this.pats[h.pattern].stops[h.from]}>${this.pats[h.pattern].stops[h.to]}` : h.kind)).join('|'), q = uniq.get(k); if (q) { for (const t of it.tags) if (!q.tags.includes(t)) q.tags.push(t); } else uniq.set(k, it); }
    return [...uniq.values()];
  }

  private raptor(p: Profile, A: Map<number, number>, B: Map<number, number>, walkAll: number): Itinerary[] {
    const nS = this.at.length, INF = Infinity, L = [new Float64Array(nS).fill(INF)], P: (Parent | null)[][] = [new Array(nS).fill(null)], best = new Float64Array(nS).fill(INF);
    let marked = new Set<number>(); for (const [s, c] of A) { L[0][s] = best[s] = c * p.walk; marked.add(s); }
    let bound = walkAll * p.walk; const res: Itinerary[] = [];
    for (let k = 1; k <= ROUNDS && marked.size; k++) {
      L.push(Float64Array.from(L[k - 1])); P.push(P[k - 1].slice()); const cur = L[k], prev = L[k - 1], par = P[k];
      const Q = new Map<number, number>(); for (const s of marked) for (const q of this.at[s]) { const i = this.pats[q].stops.indexOf(s), o = Q.get(q); if (o === undefined || i < o) Q.set(q, i); }
      const hit = new Set<number>();
      for (const [q, start] of Q) {
        const t = this.pats[q]; if (p.off?.includes(t.mode)) continue; const w = p.mode[t.mode] ?? 1; let on = -1, val = INF;
        for (let i = start; i < t.stops.length; i++) {
          const s = t.stops[i];
          if (on >= 0) { val += w * (t.run[i] - t.run[i - 1]); if (val < best[s] && val < bound) { cur[s] = best[s] = val; par[s] = { round: k, stop: s, pat: q, from: on, to: i, walkFrom: -1 }; hit.add(s); } }
          const b = prev[s] + p.board + p.wait * t.wait; if (b < val) { val = b; on = i; }
        }
      }
      const extra: [number, number, number][] = [];
      for (const s of hit) for (const [t, sec] of this.transfers(s)) { const c = cur[s] + sec * p.walk; if (c < best[t] && c < bound) extra.push([t, c, s]); }
      for (const [t, c, s] of extra) if (c < best[t]) { cur[t] = best[t] = c; par[t] = { round: k, stop: t, pat: -1, from: 0, to: 0, walkFrom: s }; hit.add(t); }
      let bs = -1, bc = bound; for (const [s, e] of B) { if (!par[s] || par[s]!.pat < 0) continue; const c = cur[s] + e * p.walk; if (c < bc - 1) { bc = c; bs = s; } }
      if (bs >= 0) { bound = bc; const h = this.trace(P, k, bs); if (h) res.push({ hops: h, tags: [p.tag], score: bc }); }
      marked = hit;
    }
    return res.slice(-1).concat(p.tag === 'fastest' && res.length > 1 ? [{ ...res[0], tags: ['fewestTransfers'] }] : []);
  }
  private trace(P: (Parent | null)[][], k: number, s: number): Hop[] | null {
    const h: Hop[] = [{ kind: 'walk' }]; let guard = 0;
    for (let r = k; ;) {
      const p = P[r][s]; if (++guard > 20) return null;
      if (!p) break;
      if (p.pat < 0) { s = p.walkFrom; r = p.round; const q = P[r][s]; if (!q || q.pat < 0) return null; if (h[h.length - 1].kind !== 'walk') h.push({ kind: 'walk' }); h.push({ kind: 'ride', pattern: q.pat, from: q.from, to: q.to }); s = this.pats[q.pat].stops[q.from]; r = q.round - 1; }
      else { h.push({ kind: 'ride', pattern: p.pat, from: p.from, to: p.to }); s = this.pats[p.pat].stops[p.from]; r = p.round - 1; }
    }
    if (h[h.length - 1].kind !== 'walk') h.push({ kind: 'walk' });
    return h.reverse();
  }

  // -------------------------------------------------------------------------------------
  /** Best walk between two sets of pavement nodes; falls back to a straight line where streets are missing. */
  private walkBetween(a: { p: RouteEnd | TransitStop; nodes: number[] }, b: { p: RouteEnd | TransitStop; nodes: number[] }): WalkPath {
    let best: WalkPath | null = null;
    for (const s of a.nodes) { const t = walkTree(this.d.walk, s, { targets: new Set(b.nodes) }); for (const e of b.nodes) if (Number.isFinite(t.cost[e]) && (!best || t.time[e] < best.time)) best = treePath(this.d.walk, t, e); }
    if (!best) return straight(a.p, b.p);
    // walk the last metres from the pavement line to the exact point (door, stop pole)
    const n = best.pts.length, end = 'underground' in b.p && b.p.underground ? null : b.p;
    if (end && Math.hypot(end.x - best.pts[n - 3], end.z - best.pts[n - 1]) < 40) append(best, end.x, 'underground' in b.p ? end.y : best.pts[n - 2], end.z, Walk.Link);
    if (!('underground' in a.p && a.p.underground) && Math.hypot(a.p.x - best.pts[0], a.p.z - best.pts[2]) < 40) { const q: WalkPath = { pts: [a.p.x, 'underground' in a.p ? a.p.y : best.pts[1], a.p.z], kinds: [], names: [], length: 0, time: 0, climb: 0 }; for (let i = 0; i < best.pts.length; i += 3) append(q, best.pts[i], best.pts[i + 1], best.pts[i + 2], i ? best.kinds[i / 3 - 1] : Walk.Link, i ? best.names[i / 3 - 1] : ''); q.time = best.time + 2; return q; }
    return best;
  }

  /** null when the itinerary turns out to be impossible. `exact`: all streets are loaded, so a taxi without a drivable way counts as impossible. */
  realize(it: Itinerary, from: RouteEnd, to: RouteEnd, exact = false): RouteOption | null {
    const legs: Leg[] = [], S = this.d.transit.stops; let t = 0, climb = 0, walk = 0;
    const endNodes = (e: RouteEnd) => { const n = this.d.nearest(e.x, e.z, 250); return n >= 0 ? [n] : []; };
    const point = (i: number, side: 'start' | 'end'): { p: RouteEnd | TransitStop; nodes: number[]; name: string; stop?: number; place?: string } => {
      const h = it.hops[i]; // the hop after (side end) or before (side start) this walk
      if (!h) { const e = side === 'start' ? from : to; return { p: e, nodes: endNodes(e), name: e.name, place: e.place }; }
      if (h.kind === 'taxi') { const e = side === 'end' ? from : to; return { p: e, nodes: endNodes(e), name: e.name }; }
      const r = h as Extract<Hop, { kind: 'ride' }>, s = this.pats[r.pattern].stops[side === 'end' ? r.from : r.to]; return { p: S[s], nodes: this.accessNodes(S[s]), name: S[s].name, stop: s };
    };
    for (let i = 0; i < it.hops.length; i++) {
      const h = it.hops[i];
      if (h.kind === 'walk') {
        const a = point(i - 1, 'start'), b = point(i + 1, 'end'), taxi = it.hops[i - 1]?.kind === 'taxi' || it.hops[i + 1]?.kind === 'taxi';
        if (taxi) continue; // the car picks up and drops at the door; its leg brings its own few steps
        if (a.stop !== undefined && b.stop !== undefined && a.stop === b.stop) continue;
        const w = this.walkBetween(a, b); if (w.length < 1) continue;
        legs.push({ kind: 'walk', from: { name: a.name, stop: a.stop, place: a.place }, to: { name: b.name, stop: b.stop, place: b.place }, duration: w.time, distance: w.length, t0: t, path: w.pts, kinds: w.kinds, steps: walkSteps(w) });
        t += w.time; climb += w.climb; walk += w.length;
      } else if (h.kind === 'ride') {
        const { line, pattern } = this.line(h.pattern), ride = pattern.run[h.to] - pattern.run[h.from], wait = expectedWait(line.headway), a = pattern.stops[h.from], b = pattern.stops[h.to];
        const access = (S[a].underground ? 70 : 0) + (S[b].underground ? 70 : 0);
        legs.push({ kind: 'ride', from: { name: S[a].name, stop: a }, to: { name: S[b].name, stop: b }, duration: wait + ride + access, distance: pattern.dist[h.to] - pattern.dist[h.from], t0: t, line: line.id, pattern: pattern.id, mode: line.mode, fromIdx: h.from, toIdx: h.to, wait, stopsBetween: h.to - h.from - 1 });
        t += wait + ride + access;
      } else {
        const dr = this.d.drive?.(from, to); if (exact && !dr) return null; const d = dr?.length ?? Math.hypot(from.x - to.x, from.z - to.z) * 1.35, ride = dr?.time ?? d / (d > 9000 ? 10.5 : 6.2), wait = 240;
        legs.push({ kind: 'ride', mode: 'taxi', from: { name: from.name, place: from.place }, to: { name: to.name, place: to.place }, duration: wait + ride, distance: d, t0: t, wait, stopsBetween: 0, path: dr?.pts }); t += wait + ride;
      }
    }
    if (!legs.length) return null;
    const rides = legs.filter((l) => l.kind === 'ride');
    return { id: it.hops.map((h) => (h.kind === 'ride' ? `${this.line(h.pattern).pattern.id}.${h.from}-${h.to}` : h.kind)).join('_'), legs, duration: t, walk, transfers: Math.max(0, rides.length - 1), climb, tags: it.tags, modes: rides.map((l) => l.mode!) };
  }

  /** search + realize + choose the handful worth showing, with tags that are actually true */
  options(from: RouteEnd, to: RouteEnd, max = 6): { option: RouteOption; itinerary: Itinerary }[] {
    const all = this.search(from, to).map((itinerary) => ({ itinerary, option: this.realize(itinerary, from, to)! })).filter((r) => r.option);
    if (!all.length) return [];
    const pub = all.filter((r) => !r.option.modes.includes('taxi')), best = Math.min(...pub.map((r) => r.option.duration), Infinity);
    const keep = all.filter((r) => { const o = r.option; if (o.modes.includes('taxi')) return true; if (!o.modes.length) return o.walk < 6500; return o.duration <= best * 1.9 + 480 && !pub.some((q) => q !== r && q.option.modes.length && q.option.duration <= o.duration && q.option.walk <= o.walk && q.option.transfers <= o.transfers && (q.option.duration < o.duration - 60 || q.option.walk < o.walk - 60) && !o.tags.includes('scenic')); });
    for (const r of keep) r.option.tags = r.option.tags.filter((t) => t === 'scenic' ? r.option.modes.some((m) => m === 'ferry' || m === 'tram' || m === 'funicular') : t === 'taxi' || t === 'walkOnly');
    const mark = (tag: RouteTag, f: (o: RouteOption) => number, among = keep.filter((r) => r.option.modes.length && !r.option.modes.includes('taxi'))) => { if (among.length > 1) { const m = among.reduce((a, b) => (f(b.option) < f(a.option) ? b : a)); if (!m.option.tags.includes(tag)) m.option.tags.unshift(tag); } };
    mark('fewestTransfers', (o) => o.transfers * 1e5 + o.duration); mark('lessWalking', (o) => o.walk); mark('fastest', (o) => o.duration, keep.filter((r) => !r.option.modes.includes('taxi')));
    const seen = new Set<string>();
    return keep.sort((a, b) => Number(a.option.modes.includes('taxi')) - Number(b.option.modes.includes('taxi')) || a.option.duration + a.option.walk * 0.25 - b.option.duration - b.option.walk * 0.25)
      .filter((r) => { const k = r.option.legs.filter((l) => l.kind === 'ride').map((l) => l.line ?? l.mode).join('>'); if (seen.has(k)) return false; seen.add(k); return true; }).filter((r, i, l) => i < max - 1 || r.option.modes.includes('taxi') || l.length <= max).slice(0, max);
  }
}
