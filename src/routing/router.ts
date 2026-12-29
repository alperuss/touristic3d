/**
 * Door-to-door route search: walking + frequency-based public transport (RAPTOR rounds with expected waits) + taxi.
 * search() needs only the streets around both ends; realize() turns an itinerary into drawable legs and is called again
 * once the streets, stops and vehicle paths along the chosen route are loaded.
 */
import { Walk, type Leg, type Mode, type RouteOption, type RouteTag, type TransitData, type TransitLine, type TransitStop } from '../contracts';
import { choose } from './choose';
import { walkSteps } from './steps';
import { append, straight, treePath, walkSeconds, walkTree, type WalkPath, type WalkTree, type WalkView } from './walk';

export interface RouteEnd { x: number; y: number; z: number; name: string; place?: string }
export type Hop = { kind: 'walk' } | { kind: 'ride'; pattern: number; from: number; to: number } | { kind: 'taxi' };
/** `ends`: pavement nodes where the trip starts and ends */
export interface Itinerary { hops: Hop[]; tags: RouteTag[]; score: number; ends: [number, number] }
export interface DrivePath { pts: number[]; length: number; time: number }

export interface RouterDeps {
  walk: WalkView; transit: TransitData;
  /** nearest pavement node, -1 when nothing is loaded nearby */
  nearest(x: number, z: number, max: number): number;
  /** the same, but only a real street of a network of some size: for a summit, a walled courtyard or a pier with a few paths of its own */
  mainland?(x: number, z: number, max: number): number;
  /** a node on a few paths that lead nowhere (a platform, a courtyard) */
  island?(node: number): boolean;
  drive?(a: RouteEnd, b: RouteEnd): DrivePath | null;
  /** places around where a taxi can stop, with the pavement nodes beside them. Without it a taxi stops everywhere */
  kerbs?(e: RouteEnd): Kerb[];
}
export interface Kerb { x: number; y: number; z: number; d: number /* from the place */; nodes: number[] }

interface Profile { tag: RouteTag; walk: number; wait: number; board: number; mode: Partial<Record<Mode, number>>; off?: Mode[] }
const PROFILES: Profile[] = [
  { tag: 'fastest', walk: 1.1, wait: 1.05, board: 90, mode: {} },
  { tag: 'lessWalking', walk: 2.8, wait: 1, board: 120, mode: {} },
  { tag: 'fewestTransfers', walk: 1.2, wait: 1, board: 420, mode: {} },
  { tag: 'scenic', walk: 1.05, wait: 0.9, board: 120, mode: { ferry: 0.35, tram: 0.6, funicular: 0.5, bus: 0.95, trolleybus: 0.95, metro: 1.7, rail: 1.3, monorail: 0.7 } },
  { tag: 'rail', walk: 1.15, wait: 1, board: 90, mode: {}, off: ['bus', 'trolleybus'] },
  { tag: 'bus', walk: 1.15, wait: 1, board: 90, mode: {}, off: ['metro', 'rail', 'tram', 'monorail', 'funicular', 'ferry'] },
];
const MAX_WALK = 1900 /* perceived seconds */, FAR_WALK = 3200 /* where nothing stops nearer */, ROUNDS = 4, TRANSFER = 420 /* m */, REACH = 1200 /* m to the nearest street from places without one */, LONG = 1.3e6 /* pattern * LONG + position */;
/** a few hundred metres to or from the car are walked, less is part of the taxi leg */
const KERB = 60;
export const expectedWait = (headway: number) => Math.min(headway / 2, 720);

interface Pat { line: number; stops: number[]; run: number[]; mode: Mode; headway: number }
type Parent = { round: number; stop: number; pat: number; from: number; to: number; walkFrom: number }; // walkFrom >= 0: reached on foot from that stop

export class Router {
  private pats: Pat[] = []; private ref: [number, number][] = []; private at: number[][] = []; private near = new Map<number, [number, number][]>(); private grid = new Map<string, number[]>(); private waits = new Map<number, number>();
  private lines = new Map<string, TransitLine>(); private trees = new Map<string, WalkTree>(); private treesOf = -1; private span = MAX_WALK; private detour = 1.35; private stands = new Map<string, Kerb | null>();
  constructor(readonly d: RouterDeps) {
    this.at = d.transit.stops.map(() => []);
    d.transit.lines.forEach((l, li) => { this.lines.set(l.id, l); l.patterns.forEach((p, pi) => { const id = this.pats.length; this.pats.push({ line: li, stops: p.stops, run: p.run, mode: l.mode, headway: l.headway }); this.ref.push([li, pi]); for (const s of new Set(p.stops)) this.at[s].push(id); }); });
    d.transit.stops.forEach((s, i) => { const k = `${Math.floor(s.x / TRANSFER)},${Math.floor(s.z / TRANSFER)}`; const g = this.grid.get(k); if (g) g.push(i); else this.grid.set(k, [i]); });
  }
  line(pattern: number) { const [l, p] = this.ref[pattern]; const line = this.d.transit.lines[l]; return { line, pattern: line.patterns[p] }; }

  /** stops within transfer distance: [stop, walking seconds] */
  private transfers(s: number): [number, number][] {
    let r = this.near.get(s); if (r) return r; r = [];
    const S = this.d.transit.stops, a = S[s], ci = Math.floor(a.x / TRANSFER), cj = Math.floor(a.z / TRANSFER);
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (const t of this.grid.get(`${i},${j}`) ?? []) { if (t === s || !this.at[t].length) continue; const d = Math.hypot(S[t].x - a.x, S[t].z - a.z); if (d <= TRANSFER) r.push([t, walkSeconds(Walk.Sidewalk, d * 1.3, 0) + (a.underground ? 70 : 0) + (S[t].underground ? 70 : 0)]); }
    this.near.set(s, r); return r;
  }
  /** seconds until something comes that goes the same way: at a stop of three bus lines along one avenue nobody waits for a certain one */
  private wait(q: number, from: number, to: number): number {
    const t = this.pats[q], a = t.stops[from], b = t.stops[to], time = (t.run[to] - t.run[from]) * 1.25 + 60, best = new Map<number, number>([[t.line, t.headway]]);
    for (const r of this.at[a]) { const p = this.pats[r]; if (p.mode !== t.mode || best.has(p.line)) continue; const i = p.stops.indexOf(a), j = p.stops.indexOf(b, i + 1); if (j > 0 && p.run[j] - p.run[i] <= time) best.set(p.line, p.headway); }
    let rate = 0; for (const h of best.values()) rate += 1 / Math.max(60, h); return Math.max(75, expectedWait(1 / rate));
  }
  /** the same while the destination is still open: whoever also serves the third stop from here counts */
  private waitAt(q: number, i: number): number { const k = q * LONG + i; let w = this.waits.get(k); if (w === undefined) { const n = this.pats[q].stops.length - 1; this.waits.set(k, (w = i >= n ? 720 : this.wait(q, i, Math.min(n, i + 3)))); } return w; }

  /** pavement nodes of a stop: its entrances, or the nearest street */
  private accessNodes(s: TransitStop): number[] {
    const n = s.access.map((a) => a.node).filter((v) => v >= 0), out = n.filter((v) => !this.d.island?.(v)); if (out.length) return out;
    const k = this.d.nearest(s.x, s.z, s.underground || s.mode === 'rail' || s.mode === 'metro' || s.mode === 'ferry' ? 170 : 75); return k >= 0 ? [k] : n;
  }
  private stopsAround(e: RouteEnd, max: number): Map<number, number[]> { const o = new Map<number, number[]>(); this.d.transit.stops.forEach((s, i) => { if (this.at[i].length && Math.hypot(s.x - e.x, s.z - e.z) < max * 1.2) { const n = this.accessNodes(s); if (n.length) o.set(i, n); } }); return o; }
  /** perceived seconds between a walk tree root and each stop */
  private reach(tree: WalkTree, stops: Map<number, number[]>, max: number): Map<number, number> {
    const out = new Map<number, number>(), S = this.d.transit.stops;
    for (const [i, nodes] of stops) { let best = Infinity; for (const n of nodes) best = Math.min(best, tree.cost[n]); if (best < max) out.set(i, best + (S[i].underground ? 75 : 0)); }
    return out;
  }
  /** walk trees are kept until the street graph changes: ids stay, but a split edge would cut the paths short */
  private tree(node: number, reverse: boolean, max = MAX_WALK): WalkTree {
    const v = this.d.walk.version ?? 0; if (v !== this.treesOf) { this.trees.clear(); this.treesOf = v; } const k = `${node}${reverse ? 'r' : ''}`; let t = this.trees.get(k); if (!t || t.max < max) this.trees.set(k, (t = walkTree(this.d.walk, node, { reverse, max }))); return t;
  }

  /** Ends must lie in loaded areas. Places that no street reaches are served from the nearest one. */
  search(from: RouteEnd, to: RouteEnd): Itinerary[] {
    this.stands.clear(); const { nearest, mainland } = this.d, dist = Math.hypot(from.x - to.x, from.z - to.z), snap = (e: RouteEnd) => { const n = nearest(e.x, e.z, 250); return n >= 0 ? n : nearest(e.x, e.z, REACH); };
    let a = snap(from), b = snap(to), out = this.between(a, b, from, to, dist);
    // nothing on foot and nothing that stops near: walk further, and if the place is an island of paths, go to the street below it
    const none = () => !out.some((i) => i.hops.length > 1) && !(dist < 4500 && out.length); if (none()) { const o = this.between(a, b, from, to, dist, FAR_WALK); if (o.length) out = o; }
    if (none() && mainland) { const a2 = mainland(from.x, from.z, REACH), b2 = mainland(to.x, to.z, REACH), o = a2 >= 0 && b2 >= 0 && (a2 !== a || b2 !== b) ? this.between(a2, b2, from, to, dist, FAR_WALK) : []; if (o.length) { out = o; a = a2; b = b2; } }
    if (dist > 700 && (!this.d.kerbs || (this.kerb(from, a, false) && this.kerb(to, b, true)))) out.push({ hops: [{ kind: 'walk' }, { kind: 'taxi' }, { kind: 'walk' }], tags: ['taxi'], score: dist, ends: [a, b] });
    // the same chain of rides found by several profiles becomes one option with several tags
    const uniq = new Map<string, Itinerary>();
    for (const it of out) for (const h of it.hops) if (h.kind === 'ride') this.usual(h);
    for (const it of out) { const k = it.hops.map((h) => (h.kind === 'ride' ? `${this.pats[h.pattern].line}:${this.pats[h.pattern].stops[h.from]}>${this.pats[h.pattern].stops[h.to]}` : h.kind)).join('|'), q = uniq.get(k); if (q) { for (const t of it.tags) if (!q.tags.includes(t)) q.tags.push(t); } else uniq.set(k, it); }
    return [...uniq.values()];
  }
  /** where the taxi waits: the kerb with the shortest way on foot, which is not always the nearest one (a palace garden with one gate) */
  private kerb(e: RouteEnd, node: number, reverse: boolean): Kerb | null {
    const id = `${e.x},${e.z},${node},${reverse}`; let r = this.stands.get(id); if (r === undefined) this.stands.set(id, (r = this.findKerb(e, node, reverse))); return r;
  }
  private findKerb(e: RouteEnd, node: number, reverse: boolean): Kerb | null {
    const t = node >= 0 ? this.tree(node, reverse) : null; let best: Kerb | null = null, bc = Infinity;
    for (const k of this.d.kerbs?.(e) ?? []) { let c = 1500 + k.d * 6; for (const n of k.nodes) if (t && n < t.cost.length) c = Math.min(c, t.cost[n]); if (c + k.d * 0.3 < bc) { bc = c + k.d * 0.3; best = k; } } return best;
  }
  /** of all lines between the same two stops the one that people take: the one that comes most often */
  private usual(h: Extract<Hop, { kind: 'ride' }>) {
    const t = this.pats[h.pattern], a = t.stops[h.from], b = t.stops[h.to]; let best = t.run[h.to] - t.run[h.from] + expectedWait(t.headway) * 1.2 - 30;
    for (const q of this.at[a]) { const p = this.pats[q]; if (p.mode !== t.mode || p.line === t.line) continue; const i = p.stops.indexOf(a), j = p.stops.indexOf(b, i + 1); if (j < 0) continue; const c = p.run[j] - p.run[i] + expectedWait(p.headway) * 1.2; if (c < best) { best = c; h.pattern = q; h.from = i; h.to = j; } }
  }
  /** walking and public transport between two pavement nodes */
  private between(a: number, b: number, from: RouteEnd, to: RouteEnd, dist: number, max = MAX_WALK): Itinerary[] {
    if (a < 0 || b < 0) return []; this.span = max; const near = dist > 350, sa = near ? this.stopsAround(from, max) : new Map(), sb = near ? this.stopsAround(to, max) : new Map(), out: Itinerary[] = []; // first all nodes, then the trees
    const ta = this.tree(a, false, dist < 6000 ? 9000 : max), tb = this.tree(b, true, max), all = ta.cost[b]; if (Number.isFinite(all)) out.push({ hops: [{ kind: 'walk' }], tags: ['walkOnly'], score: ta.time[b], ends: [a, b] });
    if (near) { const A = this.reach(ta, sa, max), B = this.reach(tb, sb, max); if (A.size && B.size) { for (const p of PROFILES) for (const it of this.raptor(p, A, B, all)) out.push({ ...it, ends: [a, b] }); for (const it of this.direct(A, B)) out.push({ ...it, ends: [a, b] }); } }
    return out;
  }

  /** the best lines that need no change at all, one trip per line: what most visitors want to know first */
  private direct(A: Map<number, number>, B: Map<number, number>): Omit<Itinerary, 'ends'>[] {
    const best = new Map<number, Omit<Itinerary, 'ends'>>(), seen = new Set<number>();
    for (const s of A.keys()) for (const q of this.at[s]) {
      if (seen.has(q)) continue; seen.add(q); const t = this.pats[q]; let on = -1, val = Infinity, top = Infinity, f = 0, g = 0;
      for (let i = 0; i < t.stops.length; i++) { const e = B.get(t.stops[i]); if (on >= 0 && e !== undefined && val + t.run[i] + e * 1.4 < top) { top = val + t.run[i] + e * 1.4; f = on; g = i; } const c = A.get(t.stops[i]); if (c !== undefined && c * 1.4 - t.run[i] < val) { val = c * 1.4 - t.run[i]; on = i; } }
      if (top === Infinity) continue; const score = top + this.wait(q, f, g), o = best.get(t.line); if (!o || score < o.score) best.set(t.line, { hops: [{ kind: 'walk' }, { kind: 'ride', pattern: q, from: f, to: g }, { kind: 'walk' }], tags: ['fewestTransfers'], score });
    }
    return [...best.values()].sort((x, y) => x.score - y.score).slice(0, 7);
  }
  private raptor(p: Profile, A: Map<number, number>, B: Map<number, number>, walkAll: number): Omit<Itinerary, 'ends'>[] {
    const nS = this.at.length, INF = Infinity, L = [new Float64Array(nS).fill(INF)], P: (Parent | null)[][] = [new Array(nS).fill(null)], best = new Float64Array(nS).fill(INF);
    let marked = new Set<number>(); for (const [s, c] of A) { L[0][s] = best[s] = c * p.walk; marked.add(s); }
    let bound = walkAll * p.walk; const res: Omit<Itinerary, 'ends'>[] = [];
    for (let k = 1; k <= ROUNDS && marked.size; k++) {
      L.push(Float64Array.from(L[k - 1])); P.push(P[k - 1].slice()); const cur = L[k], prev = L[k - 1], par = P[k];
      const Q = new Map<number, number>(); for (const s of marked) for (const q of this.at[s]) { if (p.off?.includes(this.pats[q].mode)) continue; const i = this.pats[q].stops.indexOf(s), o = Q.get(q); if (o === undefined || i < o) Q.set(q, i); }
      const hit = new Set<number>();
      for (const [q, start] of Q) {
        const t = this.pats[q], w = p.mode[t.mode] ?? 1; let on = -1, val = INF;
        for (let i = start; i < t.stops.length; i++) {
          const s = t.stops[i];
          if (on >= 0) { val += w * (t.run[i] - t.run[i - 1]); if (val < best[s] && val < bound) { cur[s] = best[s] = val; par[s] = { round: k, stop: s, pat: q, from: on, to: i, walkFrom: -1 }; hit.add(s); } }
          if (prev[s] + p.board < val) { const b = prev[s] + p.board + p.wait * this.waitAt(q, i); if (b < val) { val = b; on = i; } }
        }
      }
      const extra: [number, number, number][] = [];
      for (const s of hit) for (const [t, sec] of this.transfers(s)) { const c = cur[s] + sec * p.walk; if (c < best[t] && c < bound) extra.push([t, c, s]); }
      for (const [t, c, s] of extra) if (c < best[t]) { cur[t] = best[t] = c; par[t] = { round: k, stop: t, pat: -1, from: 0, to: 0, walkFrom: s }; hit.add(t); }
      let bs = -1, bc = bound; for (const [s, e] of B) { if (!par[s] || par[s]!.pat < 0) continue; const c = cur[s] + e * p.walk; if (c < bc - 1) { bc = c; bs = s; } }
      if (bs >= 0) { bound = bc; const h = this.trace(P, k, bs); if (h) res.push({ hops: h, tags: [p.tag], score: bc }); }
      marked = hit;
    }
    return res; // every number of changes that made it better: what is worth showing is decided later, with exact walks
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
  private walkBetween(a: { p: RouteEnd | TransitStop; nodes: number[] }, b: { p: RouteEnd | TransitStop; nodes: number[] }): WalkPath | null {
    let best: { t: WalkTree; n: number } | null = null; const v = this.d.walk.version ?? 0, kept = (n: number, r: string) => (v === this.treesOf ? this.trees.get(`${n}${r}`) : undefined), take = (t: WalkTree, n: number) => { if (Number.isFinite(t.cost[n]) && (!best || t.time[n] < best.t.time[best.n])) best = { t, n }; };
    const fa = a.nodes.length === 1 ? kept(a.nodes[0], '') : undefined, fb = b.nodes.length === 1 ? kept(b.nodes[0], 'r') : undefined;
    if (fa) for (const e of b.nodes) take(fa, e); if (!best && fb) for (const s of a.nodes) take(fb, s); if (!best) for (const s of a.nodes) { const t = walkTree(this.d.walk, s, { targets: new Set(b.nodes) }); for (const e of b.nodes) take(t, e); }
    const f = best as { t: WalkTree; n: number } | null, path = f && treePath(this.d.walk, f.t, f.n); if (!path) return null;
    // walk the last metres from the pavement line to the exact point (door, stop pole)
    const indoors = (p: RouteEnd | TransitStop) => 'underground' in p && (p.underground || p.access.some((q) => q.climb)), n = path.pts.length, end = indoors(b.p) ? null : b.p; // stairs belong to the ride
    if (end && Math.hypot(end.x - path.pts[n - 3], end.z - path.pts[n - 1]) < 40) append(path, end.x, 'underground' in b.p ? end.y : path.pts[n - 2], end.z, Walk.Link);
    if (!indoors(a.p) && Math.hypot(a.p.x - path.pts[0], a.p.z - path.pts[2]) < 40) { const q: WalkPath = { pts: [a.p.x, 'underground' in a.p ? a.p.y : path.pts[1], a.p.z], kinds: [], names: [], length: 0, time: 0, climb: 0 }; for (let i = 0; i < path.pts.length; i += 3) append(q, path.pts[i], path.pts[i + 1], path.pts[i + 2], i ? path.kinds[i / 3 - 1] : Walk.Link, i ? path.names[i / 3 - 1] : ''); q.time = path.time + 2; return q; }
    return path;
  }

  /** null when the itinerary turns out to be impossible. `exact`: all streets are loaded, so a taxi without a drivable way counts as impossible. */
  realize(it: Itinerary, from: RouteEnd, to: RouteEnd, exact = false): RouteOption | null {
    type Point = { p: RouteEnd | TransitStop; nodes: number[]; name: string; stop?: number; place?: string };
    const legs: Leg[] = [], S = this.d.transit.stops; let t = 0, climb = 0, walk = 0, end: { x: number; z: number } = to;
    const door = (e: RouteEnd, i: 0 | 1): Point => ({ p: e, nodes: it.ends[i] >= 0 ? [it.ends[i]] : [], name: e.name, place: e.place });
    const point = (i: number, side: 'start' | 'end'): Point => { // the hop after (side end) or before (side start) this walk
      const h = it.hops[i]; if (!h || h.kind !== 'ride') return side === 'start' ? door(from, 0) : door(to, 1);
      const k = side === 'end' ? h.from : h.to, s = this.pats[h.pattern].stops[k], pose = this.line(h.pattern).pattern.poses?.[k], p = pose ? { ...S[s], ...pose } : S[s]; return { p, nodes: this.accessNodes(p), name: S[s].name, stop: s };
    };
    const stroll = (a: Point, b: Point, car = false): void => {
      const known = (p: Point) => p.stop === undefined || !Number.isNaN(S[p.stop].heading), w = this.walkBetween(a, b) ?? (car ? null : straight(a.p, known(a) && known(b) ? b.p : { ...b.p, y: a.p.y })); // heights of stops are unknown until their streets are loaded
      if (!w || w.length < 1 || (car && w.length > Math.max(1200, 3 * Math.hypot(a.p.x - b.p.x, a.p.z - b.p.z)))) return; // nobody leaves a taxi to walk around a mountain
      legs.push({ kind: 'walk', from: { name: a.name, stop: a.stop, place: a.place }, to: { name: b.name, stop: b.stop, place: b.place }, duration: w.time, distance: w.length, t0: t, path: w.pts, kinds: w.kinds, steps: walkSteps(w) });
      t += w.time; climb += w.climb; walk += w.length; end = { x: w.pts[w.pts.length - 3], z: w.pts[w.pts.length - 1] };
    };
    for (let i = 0; i < it.hops.length; i++) {
      const h = it.hops[i];
      if (h.kind === 'walk') {
        if (it.hops[i - 1]?.kind === 'taxi' || it.hops[i + 1]?.kind === 'taxi') continue; // see there
        const a = point(i - 1, 'start'), b = point(i + 1, 'end'); if (a.stop === undefined || a.stop !== b.stop) stroll(a, b);
      } else if (h.kind === 'ride') {
        const { line, pattern } = this.line(h.pattern), a = pattern.stops[h.from], b = pattern.stops[h.to], wait = this.wait(h.pattern, h.from, h.to), ride = pattern.run[h.to] - pattern.run[h.from] + this.uphill(line.mode, S[a], S[b], pattern.dist[h.to] - pattern.dist[h.from]);
        const access = (S[a].underground ? 70 : 0) + (S[b].underground ? 70 : 0);
        legs.push({ kind: 'ride', from: { name: S[a].name, stop: a }, to: { name: S[b].name, stop: b }, duration: wait + ride + access, distance: pattern.dist[h.to] - pattern.dist[h.from], t0: t, line: line.id, pattern: pattern.id, mode: line.mode, fromIdx: h.from, toIdx: h.to, wait, stopsBetween: h.to - h.from - 1 });
        t += wait + ride + access;
      } else {
        // out of a pedestrian quarter or a park to the next street a car can reach, and the same at the other end
        const c0 = this.kerb(from, it.ends[0], false), c1 = this.kerb(to, it.ends[1], true), dr = this.d.drive?.(c0 ? { ...from, ...c0 } : from, c1 ? { ...to, ...c1 } : to), n = dr?.pts.length ?? 0; if (exact && !dr) return null;
        const k0 = dr && n >= 6 ? { x: dr.pts[0], y: dr.pts[1], z: dr.pts[2] } : c0 ?? from, k1 = dr && n >= 6 ? { x: dr.pts[n - 3], y: dr.pts[n - 2], z: dr.pts[n - 1] } : c1 ?? to, far = (e: RouteEnd, k: { x: number; z: number }) => Math.hypot(e.x - k.x, e.z - k.z) > KERB, at = (k: { x: number; y: number; z: number }): Point => { const m = this.d.nearest(k.x, k.z, 80); return { p: { x: k.x, y: k.y, z: k.z, name: '' }, nodes: m >= 0 ? [m] : [], name: '' }; };
        if (far(from, k0)) stroll(door(from, 0), at(k0), true); end = k1;
        const d = dr?.length ?? Math.hypot(k0.x - k1.x, k0.z - k1.z) * this.detour, ride = dr?.time ?? d / (6.2 + Math.min(2.5, Math.max(0, d - 9000) / 9000)), wait = 240;
        legs.push({ kind: 'ride', mode: 'taxi', from: { name: from.name, place: from.place }, to: { name: to.name, place: to.place }, duration: wait + ride, distance: d, t0: t, wait, stopsBetween: 0, path: dr?.pts }); t += wait + ride;
        if (far(to, k1)) stroll(at(k1), door(to, 1), true);
      }
    }
    if (!legs.length) return null;
    const rides = legs.filter((l) => l.kind === 'ride'), gap = Math.hypot(to.x - end.x, to.z - end.z);
    return { id: it.hops.map((h) => (h.kind === 'ride' ? `${this.line(h.pattern).pattern.id}.${h.from}-${h.to}` : h.kind)).join('_'), legs, duration: t, walk, transfers: Math.max(0, rides.length - 1), climb, tags: it.tags.slice(), modes: rides.map((l) => l.mode!), ...(gap > KERB ? { gap } : {}) };
  }
  private length(h: Extract<Hop, { kind: 'ride' }>): number { const d = this.line(h.pattern).pattern.dist; return d[h.to] - d[h.from]; }
  /** extra seconds of a bus that climbs in hairpins between two stops: the straight line knows nothing of them */
  private uphill(mode: Mode, a: TransitStop, b: TransitStop, dist: number): number { if ((mode !== 'bus' && mode !== 'trolleybus') || Number.isNaN(a.heading) || Number.isNaN(b.heading)) return 0; return Math.max(0, Math.abs(a.y - b.y) / 0.06 - dist) / 7; }

  /** search + realize + choose the handful worth showing, with tags that are actually true */
  options(from: RouteEnd, to: RouteEnd, max = 6, exact = false): { option: RouteOption; itinerary: Itinerary }[] {
    const list = this.search(from, to), S = this.d.transit.stops, D = Math.hypot(from.x - to.x, from.z - to.z);
    // where people take a ferry the road goes round by a bridge
    this.detour = list.some((it) => it.hops.some((h) => h.kind === 'ride' && this.pats[h.pattern].mode === 'ferry' && this.length(h) > D * 0.4)) ? 2.1 : 1.35;
    for (const it of list) for (const h of it.hops) if (h.kind === 'ride') for (const i of [h.from, h.to]) this.accessNodes(S[this.pats[h.pattern].stops[i]]); // may split streets: before the walks are measured
    const a = list[0]?.ends; if (a && a[0] >= 0 && a[1] >= 0) { this.tree(a[0], false, D < 6000 ? 9000 : this.span); this.tree(a[1], true, this.span); }
    return choose(list.map((itinerary) => ({ itinerary, option: this.realize(itinerary, from, to, exact)! })).filter((r) => r.option), { line: (id) => this.lines.get(id), stop: (i) => S[i] }, max);
  }
}
