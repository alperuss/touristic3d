/**
 * Turns "stop, stop, stop" into the line a vehicle really drives, by matching the stops onto the loaded networks.
 *  - buses follow the streets between consecutive stops and keep to the kerb lane, trains and trams follow their tracks,
 *    ferries go alongside the pier and stay on the water;
 *  - `pattern.dist[i]` is the metre of the path exactly abreast of the waiting point of stop i. Whoever drives the vehicle adds
 *    the door offset (a 12 m bus halts with its centre 4.75 m before that point).
 */
import { MODE_VEHICLE, RailClass, VEHICLES, Walk, type AreaDef, type Mode, type TransitLine, type StopAccess, type TransitPattern, type TransitStop } from '../contracts';
import { angleDelta, hash2, Polyline3, smoothstep } from '../core/math';
import { driveLeft } from '../core/region';
import { planClimbs } from './climb';
import type { Graph } from './graph';
import { KERB_GAP, laneOffset, lanePath, resample, round, simplify3, type Leg } from './lane';
import { fold, legsOf, localHeading, Nets } from './nets';
import { search, straightOn, type SearchOptions, type Spot } from './search';

/** what is needed from src/geo/dem.ts Terrain */
export interface Land { at(x: number, z: number, fallback?: number): number; has(x: number, z: number): boolean }
/** main-line trains keep left here although cars may not */
const LEFT_RAIL = new Set('FR BE IT CH PT SE SI EG TN DZ MA AR CL IL GB IE JP AU NZ IN PK BD LK ZA KE MY'.split(' '));
const EXTEND = 300, UNDER = 16;
/** a stretch of path that covers some stops */
interface Piece { pts: number[]; under: [number, number][]; at: number[] /* metre of each covered stop on pts */; steep?: boolean /* cable railway: keep the slope of the track */ }
type OwnTrack = ((e: number) => boolean) & { known?: boolean /* the net near the line has such tracks */ };
interface Built { index: Map<string, number>; line: Polyline3 }

export class ShapeBuilder {
  readonly left: boolean; private built = new WeakMap<TransitPattern, Built>();
  private twin = new Map<number, number>(); private source = new WeakMap<TransitStop, TransitStop>();
  /** a building within a person's height above (x, y, z), where buildings are known already */
  blocked?: (x: number, y: number, z: number) => boolean;
  constructor(readonly nets: Nets, readonly terrain: Land, readonly area: AreaDef) { this.left = driveLeft(area.country); }

  /** The stop as the dataset has it. Refining moves the real object, and a station can serve an elevated and an underground line. */
  private mapped(s: TransitStop): TransitStop { let m = this.source.get(s); if (!m) this.source.set(s, (m = { ...s, access: [] })); return m; }
  /** @returns true when the whole stretch follows the network, false when some of it had to be guessed */
  build(line: TransitLine, pattern: TransitPattern, stops: TransitStop[], from: number, to: number, blind = false /* in a tunnel all the way and its tracks are not loaded: any smooth curve through the stations will do */): boolean {
    from = Math.max(0, Math.min(from, to)); to = Math.min(pattern.stops.length - 1, to); const real = pattern.stops.slice(from, to + 1).map((i) => stops[i]), S = real.map((s) => this.mapped(s)); if (!S.length) return false;
    const mode = line.mode; let r = mode === 'ferry' ? this.ferry(S) : mode === 'taxi' ? null : blind ? { piece: this.finish(mode, this.guess(mode, S), S), exact: true } : this.matched(line, S); if (mode === 'ferry' && !r?.exact) { const q = this.matched(line, S); if (q?.exact) r = q; } // boats on canals too narrow for our ship keep to the mapped line
    const P = r?.piece ?? this.guess(mode, S), poly = new Polyline3(P.pts); if (P.pts.length < 6 || P.pts.some((v) => !Number.isFinite(v))) return false;
    pattern.shape = P.pts; pattern.under = P.under.flat(); const dist = pattern.stops.map(() => 0); S.forEach((_, i) => (dist[from + i] = P.at[i]));
    const gap = (i: number) => { const a = stops[pattern.stops[i]], b = stops[pattern.stops[i + 1]]; return Math.hypot(a.x - b.x, a.z - b.z) * (mode === 'bus' || mode === 'trolleybus' ? 1.3 : 1.12); };
    for (let i = from - 1; i >= 0; i--) dist[i] = dist[i + 1] - gap(i); for (let i = to + 1; i < dist.length; i++) dist[i] = dist[i - 1] + gap(i - 1); pattern.dist = dist;
    const index = new Map<string, number>(); S.forEach((s, i) => { if (!index.has(s.id)) index.set(s.id, from + i); }); this.built.set(pattern, { index, line: poly }); for (const s of new Set(real)) this.refineStop(s, pattern); return !!r?.exact;
  }

  // --- streets and tracks ------------------------------------------------------------------
  private matched(line: TransitLine, S: TransitStop[]): { piece: Piece; exact: boolean } | null {
    const mode = line.mode, road = mode === 'bus' || mode === 'trolleybus', g = road ? this.nets.drive : this.nets.rail, own = road ? undefined : this.ownTrack(line); if (own) own.known = S.some((s) => { let y = false; g.around(s.x, s.z, 60, (e) => { y ||= own(e); }); return y; });
    const spots = S.map((s) => this.spotsFor(mode, s, own)); if (!spots.some((s) => s.length)) return null;
    interface Step { spot: Spot; prev: number; path: number[] } const chains: { a: number; steps: Step[][] }[] = []; let cur: { a: number; steps: Step[][] } | null = null;
    for (let i = 0; i < S.length; i++) {
      if (!spots[i].length) { cur = null; continue; }
      if (cur) {
        let last = cur.steps[cur.steps.length - 1]; const src = last.map((t) => t.spot), min = Math.min(...src.map((q) => q.cost)), d = Math.hypot(S[i].x - S[i - 1].x, S[i].z - S[i - 1].z), rules = road ? this.nets.driveRules('bus', min + d * 3.2 + 900) : this.railRules(mode, min + d * 2.2 + 900, own), next: Step[] = []; let f = search(g, src, spots[i], rules);
        if (!road && !f.some((q) => q)) { // the nearest tracks belong to another line (T6 above Marmaray): look further for some that are connected
          const parts = (l: Spot[]) => new Set(l.map((q) => g.component(g.to[q.h]))); if (cur.steps.length === 1) { const other = this.spotsFor(mode, S[i - 1], own, parts(spots[i])); if (other.length && (f = search(g, other, spots[i], rules)).some((q) => q)) cur.steps[0] = last = other.map((spot) => ({ spot, prev: -1, path: [spot.h] })); }
          if (!f.some((q) => q)) { const other = this.spotsFor(mode, S[i], own, parts(src)); if (other.length && (f = search(g, src, other, rules)).some((q) => q)) spots[i] = other; }
        }
        f.forEach((q, k) => { if (q) next.push({ spot: { ...spots[i][k], cost: q.cost }, prev: q.source, path: q.path }); }); if (next.length) { cur.steps.push(next); continue; }
        if (S[i].name === S[i - 1].name && d < (road ? 60 : 300)) { cur.steps.push(last.map((t, prev) => ({ spot: t.spot, prev, path: [t.spot.h] }))); continue; } // a terminus listed twice: hall and platform
      }
      cur = { a: i, steps: [spots[i].map((spot) => ({ spot, prev: -1, path: [spot.h] }))] }; chains.push(cur);
    }
    const spec = VEHICLES[MODE_VEHICLE[mode]], pieces: { p: number[]; a: number; b: number; at: number[]; under: [number, number][] }[] = []; let exact = chains.length === 1 && chains[0].steps.length === S.length, steep = mode === 'funicular';
    for (const c of chains) {
      if (chains.length > 1 && c.steps.length === 1 && S.length > 1) { exact = false; continue; } // a lone stop between two gaps tells nothing about direction
      let k = 0; const end = c.steps[c.steps.length - 1]; end.forEach((t, i) => { if (t.spot.cost < end[k].spot.cost) k = i; }); const pick: Step[] = []; for (let i = c.steps.length - 1; i >= 0; i--) { const t = c.steps[i][k]; pick.unshift(t); k = t.prev; }
      // one list of legs through all stops; `mark` = metre of every stop along the centre line
      const legs: Leg[] = [], mark: number[] = []; let len = 0; const add = (l: Leg) => { const q = legs[legs.length - 1]; if (q && q.h === l.h && Math.abs(q.s1 - l.s0) < 0.01) { len += l.s1 - l.s0; q.s1 = l.s1; } else { legs.push({ ...l }); len += l.s1 - l.s0; } };
      const ok = (h: number) => (road ? this.nets.driveRules('bus', 1) : this.railRules(mode, 1, own)).weight(h) !== Infinity, first = pick[0].spot, final = pick[pick.length - 1].spot; let run = 0;
      if (c === chains[0]) { const before = straightOn(g, first.h, EXTEND - first.s, ok, -1, road ? 1.2 : 0.6), all = before.reduce((q, h) => q + g.elen[h >> 1], 0); let skip = Math.max(0, all + first.s - EXTEND); for (const h of before) { const L = g.elen[h >> 1]; if (skip < L) add({ h, s0: Math.max(0, skip), s1: L }); skip = Math.max(0, skip - L); } add({ h: first.h, s0: Math.max(0, first.s - EXTEND), s1: first.s }); }
      mark.push(len); for (let i = 1; i < pick.length; i++) { for (const l of legsOf(g, pick[i].path, pick[i - 1].spot.s, pick[i].spot.s)) add(l); mark.push(len); }
      if (c === chains[chains.length - 1]) { const L = g.elen[final.h >> 1]; run = Math.min(L - final.s, EXTEND); add({ h: final.h, s0: final.s, s1: final.s + run }); for (const h of straightOn(g, final.h, EXTEND - run, ok, 1, road ? 1.2 : 0.6)) { if (run >= EXTEND) break; const l = Math.min(g.elen[h >> 1], EXTEND - run); add({ h, s0: 0, s1: l }); run += l; } }
      const T = this.terrain, p = lanePath(g, legs.filter((l) => l.s1 - l.s0 > 0.02), { left: this.left, halfWidth: spec.width / 2, offset: road, radius: road ? 8.5 : mode === 'tram' ? 16 : 40, ground: road ? (x, z, y) => { const t = T.has(x, z) ? T.at(x, z) : NaN; return Math.abs(t + 0.02 - y) < 0.6 ? t + 0.02 : y; } : undefined }); if (p.length < 6) { exact = false; continue; }
      const poly = new Polyline3(p), f = poly.length / (len || 1), near = (m: number, x: number, z: number, slack: number, lo: number) => { const q = poly.project(x, z, Math.max(lo, m * f - slack), Math.min(poly.length, m * f + slack)); return q.d < Infinity ? q.s : Math.min(poly.length, Math.max(lo, m * f)); };
      const at: number[] = []; mark.forEach((m, i) => { const s = S[c.a + i]; at.push(near(m, s.x, s.z, 45, i ? at[i - 1] + 1 : 0)); });
      const under: [number, number][] = []; if (!road) { let m = 0; for (const l of legs) { const a = m; m += l.s1 - l.s0; if (!g.under[l.h >> 1]) continue; const q = under[under.length - 1]; if (q && a * f - q[1] < 4) q[1] = m * f; else under.push([a * f, m * f]); } }
      if (!road && legs.some((l) => g.ekind[l.h >> 1] === RailClass.Funicular)) steep = true;
      pieces.push({ p, a: c.a, b: c.a + c.steps.length - 1, at, under });
    }
    if (!pieces.length) return null; const G = this.assemble(mode, S, pieces); G.steep = steep; return { piece: this.finish(mode, G, S), exact };
  }
  /** glues matched pieces together, guessing across the gaps */
  private assemble(mode: Mode, S: TransitStop[], pieces: { p: number[]; a: number; b: number; at: number[]; under: [number, number][] }[]): Piece {
    const pts: number[] = [], at: number[] = new Array(S.length).fill(NaN), under: [number, number][] = []; let len = 0;
    const push = (q: number[]) => { for (let i = 0; i < q.length; i += 3) { const n = pts.length; if (n) { const d = Math.hypot(q[i] - pts[n - 3], q[i + 1] - pts[n - 2], q[i + 2] - pts[n - 1]); if (d < 0.05) continue; len += d; } pts.push(q[i], q[i + 1], q[i + 2]); } };
    const gap = (a: number, b: number) => { for (let i = a; i <= b; i++) { const s = S[i], y = this.guessY(mode, s), n0 = len; if (pts.length) { const n = pts.length, q = resample([pts[n - 3], pts[n - 2], pts[n - 1], s.x, y, s.z], 25); if (!this.deep(mode, s)) for (let k = 3; k < q.length; k += 3) q[k + 1] = this.terrain.at(q[k], q[k + 2], q[k + 1]) + 0.05; push(q); } else push([s.x, y, s.z]); at[i] = len; if (this.deep(mode, s) && len > n0) under.push([n0, len]); } };
    if (pieces[0].a > 0) gap(0, pieces[0].a - 1);
    pieces.forEach((q, k) => { const start = len; push(q.p.slice(0, 3)); if (len - start > 30 && this.deep(mode, S[q.a])) under.push([start, len]); const base = len; q.at.forEach((s, i) => (at[q.a + i] = base + s)); for (const [a, b] of q.under) under.push([base + a, base + b]); push(q.p); const nx = pieces[k + 1]?.a ?? S.length; if (nx > q.b + 1) gap(q.b + 1, nx - 1); });
    under.sort((a, b) => a[0] - b[0]); const U: [number, number][] = []; for (const u of under) { const l = U[U.length - 1]; if (l && u[0] - l[1] < 30) l[1] = Math.max(l[1], u[1]); else if (u[1] - u[0] > 1) U.push([...u]); } return { pts, at, under: U };
  }
  /** underground heights: level platforms, slopes a train can climb; plus a run-out long enough for the whole vehicle */
  /** Station halls are straight, so the track is too: inside +-wing metres of every stop it runs on the chord, and eases back into its curve in the tunnel. Moves the points (every d metres) in place, returns their new positions along the path. */
  private alignHalls(q: number[], d: number, stops: number[], wing: number, tunnel: Uint8Array): number[] {
    const n = q.length / 3, src = q.slice(), at = (m: number) => { const i = Math.min(n - 1, Math.max(0, Math.round(m / d))); return [src[i * 3], src[i * 3 + 2]]; };
    stops.forEach((m, j) => {
      const [ax, az] = at(m - wing), [bx, bz] = at(m + wing), l = Math.hypot(bx - ax, bz - az); if (l < 0.6 * (Math.min(d * (n - 1), m + wing) - Math.max(0, m - wing))) return; const tx = (bx - ax) / l, tz = (bz - az) / l; let off = 0, c = 0; for (let u = -wing; u <= wing; u += d) { const [x, z] = at(m + u); off += (z - az) * tx - (x - ax) * tz; c++; } off /= c; // the mean of the curve
      const [sx, sz] = at(m), along = (sx - ax) * tx + (sz - az) * tz, cx = ax + tx * along - tz * off, cz = az + tz * along + tx * off;
      for (const g of [1, -1]) {
        const next = stops[j + g], room = Math.min(110, next === undefined ? 110 : Math.max(0, Math.abs(next - m) / 2 - wing)); let ease = room; for (let u = 0; u < room; u += d) { const i = Math.round((m + g * (wing + u)) / d); if (i >= 0 && i < n && !tunnel[i]) { ease = u; break; } } if (ease < 25) ease = Math.min(25, room); // never beyond the middle of the way to the next stop
        for (let u = g > 0 ? 0 : d; ; u += d) { const i = Math.round((m + g * u) / d), r = Math.abs(i * d - m); if (i < 0 || i >= n || r > wing + ease) break; if (!tunnel[i]) break; const e = r <= wing || ease <= 0 ? 0 : smoothstep(0, 1, (r - wing) / ease), v = i * d - m; q[i * 3] = (cx + tx * v) * (1 - e) + src[i * 3] * e; q[i * 3 + 2] = (cz + tz * v) * (1 - e) + src[i * 3 + 2] * e; }
      }
    });
    const m = [0]; for (let i = 1; i < n; i++) m.push(m[i - 1] + Math.hypot(q[i * 3] - q[i * 3 - 3], q[i * 3 + 1] - q[i * 3 - 2], q[i * 3 + 2] - q[i * 3 - 1])); return m;
  }
  private finish(mode: Mode, P: Piece, S: TransitStop[]): Piece {
    const L0 = new Polyline3(P.pts), spec = VEHICLES[MODE_VEHICLE[mode]], half = spec.length / 2 + 12; let { pts, at, under } = P;
    if (under.length && mode !== 'bus' && mode !== 'trolleybus') {
      const step = 5, n = Math.max(2, Math.round(L0.length / step) + 1), q: number[] = [], s = (i: number) => (L0.length * i) / (n - 1), isU = (m: number) => under.some(([a, b]) => m >= a && m <= b), k = P.steep ? 0.62 : mode === 'tram' ? 0.065 : 0.045, y = new Float64Array(n), o = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 }; for (let i = 0; i < n; i++) { L0.at(s(i), o); q.push(o.x, o.y, o.z); y[i] = o.y; }
      const cover = (m: number) => { const v = L0.at(m), g = this.terrain.at(v.x, v.z, NaN); return Number.isNaN(g) ? v.y : Math.min(v.y, g - 9.5); } /* the hall and its concourse fit below the street */, flat = at.map((m) => ({ m, y: isU(m) ? cover(m) : L0.at(m).y, deep: isU(m), whole: isU(Math.max(0.5, m - half)) && isU(Math.min(L0.length - 0.5, m + half)) })).filter((f) => f.deep); for (const f of flat) for (let i = Math.max(0, Math.floor(((f.m - half) / L0.length) * (n - 1))); i < n && s(i) <= f.m + half; i++) if (isU(s(i))) y[i] = f.y;
      // only the tunnel gives way: raised where it is too deep next to something higher, lowered towards a portal; platforms stay level. Then the kinks between them are softened
      const d = L0.length / (n - 1), U = Uint8Array.from({ length: n }, (_, i) => (isU(s(i)) ? 1 : 0)), hall = (i: number) => flat.findIndex((f) => f.whole && Math.abs(s(i) - f.m) < half), H = Int16Array.from({ length: n }, (_, i) => hall(i)), drop = (a: number, b: number) => (H[a] >= 0 && H[a] === H[b] ? 0 : k * d);
      for (const g of [1, -1]) { for (let i = 1; i < n; i++) if (U[i]) y[i] = g * Math.max(g * y[i], g * y[i - 1] - drop(i, i - 1)); for (let i = n - 2; i >= 0; i--) if (U[i]) y[i] = g * Math.max(g * y[i], g * y[i + 1] - drop(i, i + 1)); }
      const lock = new Uint8Array(n); for (let i = 0; i < n; i++) lock[i] = !U[i] || flat.some((f) => Math.abs(s(i) - f.m) < half - 3) ? 1 : 0; for (let it = 0; it < 24; it++) for (let i = 1; i < n - 1; i++) if (!lock[i]) y[i] = (y[i - 1] + 2 * y[i] + y[i + 1]) / 4;
      for (let i = 0; i < n; i++) q[i * 3 + 1] = y[i]; const m1 = this.alignHalls(q, d, flat.filter((f) => f.whole).map((f) => f.m), spec.length / 2 + 7, U), to = (m: number) => { const i = Math.min(n - 2, Math.max(0, Math.floor(m / d))); return m1[i] + (m1[i + 1] - m1[i]) * (m / d - i); };
      pts = simplify3(q, 0.05, 15); const f = new Polyline3(pts).length / m1[n - 1]; at = at.map((m) => to(m) * f); under = under.map(([a, b]) => [to(a) * f, to(b) * f]);
    }
    const tail = Math.max(60, half + 15), A = new Polyline3(pts), lack0 = tail - at[0], lack1 = tail - (A.length - at[at.length - 1]), out = pts.slice(); // the track may end right behind the last stop
    if (lack1 > 0) { const e = A.smoothAt(A.length - 0.5, 1), h = e.heading, m = out.length; for (let d = 15; d <= Math.ceil(lack1 / 15) * 15; d += 15) out.push(out[m - 3] + Math.sin(h) * d, out[m - 2], out[m - 1] - Math.cos(h) * d); if (under.length && Math.abs(under[under.length - 1][1] - A.length) < 2) under[under.length - 1][1] += lack1 + 15; }
    if (lack0 > 0) { const e = A.smoothAt(0.5, 1), h = e.heading, k = Math.ceil(lack0 / 15), head: number[] = []; for (let d = k; d >= 1; d--) head.push(out[0] - Math.sin(h) * d * 15, out[1], out[2] + Math.cos(h) * d * 15); out.unshift(...head); const w = k * 15; at = at.map((m) => m + w); under = under.map(([a, b]) => [a < 2 ? 0 : a + w, b + w]); }
    return { pts: out, at, under: under.map(([a, b]) => [Math.round(a * 10) / 10, Math.round(b * 10) / 10]) };
  }

  private spotsFor(mode: Mode, s: TransitStop, own?: OwnTrack, only?: Set<number> /* components of the track graph */): Spot[] {
    if (mode === 'bus' || mode === 'trolleybus') {
      // a stop drawn in the middle of a square: do not insist on the nearest lane, the search picks what lies on the way
      for (const r of [28, 50, 90]) { const o = this.nets.spots(s.x, s.z, r, 'bus', 70); if (o.length) return o[0].cost < 10 ? o : this.nets.spots(s.x, s.z, r === 28 ? 60 : 110, 'bus', 70); }
      return [];
    }
    const g = this.nets.rail, ks = Nets.RAILS[mode] ?? [RailClass.Rail], o: Spot[] = [];
    // big interchanges are one stop although their lines lie far apart: a track named after the line counts more than a near one
    let fit = false; const seen = new Set<number>(); for (const r of only ? [300] : mode === 'tram' ? [30, 70, 120] : [130, 220]) {
      g.around(s.x, s.z, r, (e) => {
        const k = ks.indexOf(g.ekind[e]); if (k < 0 || seen.has(e) || (only && !only.has(g.component(g.to[e * 2])))) return; const q = g.project(e, s.x, s.z); if (q.d > r) return; seen.add(e); const L = g.elen[e], same = s.underground === !!g.under[e], mine = !!own?.(e); if (own?.known ? mine : same) fit = true;
        for (const h of [e * 2, e * 2 + 1]) o.push({ h, s: h & 1 ? L - q.s : q.s, cost: q.d * (mine ? 0.35 : 1.1) + k * 40 + (same ? 0 : 60) });
      }); if (fit) break;
    }
    o.sort((a, b) => a.cost - b.cost); return o.filter((q) => q.cost <= o[0].cost + (mode === 'tram' ? 75 : 140)).slice(0, 24);
  }
  /** recognises tracks that carry the name or number of the line ("Métro 6", "Victoria Line", "T1 Kabataş - Bağcılar") */
  private ownTrack(line: TransitLine): OwnTrack {
    const g = this.nets.rail, words = [line.ref, line.ref ? '' : line.name].map((w) => fold(w).trim()).filter((w) => w), memo = new Map<number, boolean>(), test = words.map((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u'));
    const f: OwnTrack = (e) => { const n = g.ename[e]; if (!n || !test.length) return false; let v = memo.get(n); if (v === undefined) memo.set(n, (v = test.some((t) => t.test(fold(g.names[n]))))); return v; }; f.known = false; return f;
  }
  private railRules(mode: Mode, max: number, own?: OwnTrack): SearchOptions {
    const g = this.nets.rail, ks = Nets.RAILS[mode] ?? [RailClass.Rail], run = (mode === 'rail' ? LEFT_RAIL.has(this.area.country) : this.left) ? -1 : 1;
    // on double track the neighbour lies on the left when trains keep right
    return { max, weight: (h) => { const k = ks.indexOf(g.ekind[h >> 1]); if (k < 0) return Infinity; const t = this.pair(h >> 1) * (h & 1 ? -1 : 1); return (1 + k * 0.4) * (t * run > 0 ? 1.18 : 1) * (own?.(h >> 1) ? 0.8 : 1); }, turn: (h, k, t) => { const a = Math.abs(t); return k === (h ^ 1) || a > 0.95 ? Infinity : a > 0.45 ? 60 : 0; } };
  }
  /** side on which a parallel track lies, seen along a -> b: 1 right, -1 left, 0 none or both */
  private pair(e: number): number {
    let t = this.twin.get(e); if (t !== undefined) return t; const g = this.nets.rail, L = g.elen[e]; let r = 0, l = 0; const m = g.piece(e * 2, L * 0.5, L * 0.5 + 0.5), x = m[0], z = m[2], h = localHeading(g, e * 2, L * 0.5) ?? 0;
    g.around(x, z, 9, (o) => { if (o === e || g.ekind[o] !== g.ekind[e]) return; const q = g.project(o, x, z); if (q.d < 2 || q.d > 8.5) return; const a = localHeading(g, o * 2, q.s) ?? 0; if (Math.abs(Math.sin(a - h)) > 0.25) return; const lat = (q.x - x) * Math.cos(h) + (q.z - z) * Math.sin(h); if (lat > 0) r++; else l++; });
    t = r && !l ? 1 : l && !r ? -1 : 0; this.twin.set(e, t); return t;
  }

  // --- without tracks ------------------------------------------------------------------------
  private deep(mode: Mode, s: TransitStop) { return s.underground || (mode === 'metro' && !Number.isFinite(s.y)); }
  private guessY(mode: Mode, s: TransitStop) { const t = this.terrain.at(s.x, s.z, s.y || 0); return this.deep(mode, s) ? t - UNDER : t + 0.05; }
  /** smooth curve through the stops */
  private guess(mode: Mode, S: TransitStop[]): Piece {
    const q = S.filter((s, i) => !i || Math.hypot(s.x - S[i - 1].x, s.z - S[i - 1].z) > 1).map((s) => [s.x, this.guessY(mode, s), s.z]); if (q.length === 1) q.push([q[0][0] + 80, q[0][1], q[0][2]]); const n = q.length, dry = (p?: number[]) => !!p && this.terrain.has(p[0], p[2]); if (q.some(dry)) q.forEach((p, i) => { if (dry(p)) return; let a = i - 1, b = i + 1; while (a >= 0 && !dry(q[a])) a--; while (b < n && !dry(q[b])) b++; const A = q[a], B = q[b]; p[1] = A && B ? A[1] + ((B[1] - A[1]) * (i - a)) / (b - a) : (A ?? B)[1]; }); /* the ground there is not loaded: between the heights of its neighbours */ const ext = (a: number[], b: number[]) => { const l = Math.hypot(a[0] - b[0], a[2] - b[2]) || 1; return [a[0] + ((a[0] - b[0]) / l) * EXTEND, a[1], a[2] + ((a[2] - b[2]) / l) * EXTEND]; }, K = [ext(q[0], q[1]), ...q, ext(q[n - 1], q[n - 2])], pts: number[] = [], deep = S.some((s) => this.deep(mode, s));
    for (let i = 0; i + 1 < K.length; i++) { const a = K[Math.max(0, i - 1)], b = K[i], c = K[i + 1], d = K[Math.min(K.length - 1, i + 2)], l = Math.hypot(c[0] - b[0], c[2] - b[2]), m = Math.max(2, Math.ceil(l / 12)), ta = Math.min(1, l / (Math.hypot(b[0] - a[0], b[2] - a[2]) || l)), tb = Math.min(1, l / (Math.hypot(d[0] - c[0], d[2] - c[2]) || l)); for (let k = i ? 1 : 0; k <= m; k++) { const t = k / m, h1 = 2 * t ** 3 - 3 * t ** 2 + 1, h2 = t ** 3 - 2 * t ** 2 + t, h3 = 1 - h1, h4 = t ** 3 - t ** 2, v = [0, 2].map((j) => h1 * b[j] + h2 * ((c[j] - a[j]) / 2) * ta + h3 * c[j] + h4 * ((d[j] - b[j]) / 2) * tb), y = b[1] + (c[1] - b[1]) * t; pts.push(v[0], deep ? y : this.terrain.at(v[0], v[1], y) + 0.05, v[1]); } }
    const L = new Polyline3(pts), at: number[] = []; S.forEach((s, i) => at.push(L.project(s.x, s.z, i ? at[i - 1] : 0).s)); return { pts, at, under: deep ? [[0, L.length]] : [] };
  }

  // --- ferries -------------------------------------------------------------------------------
  private sea = new Map<string, { piece: Piece; exact: boolean } | null>();
  private ferry(S: TransitStop[]): { piece: Piece; exact: boolean } | null { const k = S.map((s) => s.id).join(' '), had = this.sea.get(k); if (had !== undefined) { this.sea.delete(k); return had; } const g = this.sailing(S); for (;;) { const r = g.next(); if (r.done) return r.value; } }
  /** finds the way of a boat in small pieces, so that the picture moves on; the `build` that follows takes it over */
  async chart(pattern: TransitPattern, stops: TransitStop[], from: number, to: number, rest: () => Promise<void>): Promise<void> {
    const S = pattern.stops.slice(Math.max(0, Math.min(from, to)), to + 1).map((i) => this.mapped(stops[i])), g = this.sailing(S); for (let t = performance.now(); ;) { const r = g.next(); if (r.done) { this.sea.set(S.map((s) => s.id).join(' '), r.value); return; } if (performance.now() - t > 7) { await rest(); t = performance.now(); } }
  }
  private *sailing(S: TransitStop[]): Generator<void, { piece: Piece; exact: boolean } | null> {
    const nets = this.nets, wet = (x: number, z: number) => nets.water(x, z), berth = S.map((s, i) => this.berth(s, S[i - 1] ?? S[i + 1], S[i + 1] ?? S[i - 1])); if (S.length < 2 || !berth.some((b) => b)) return null; let exact = berth.every((b) => b);
    const B = berth.map((b, i) => b ?? { x: S[i].x, z: S[i].z, h: Math.atan2((S[i + 1] ?? S[i]).x - (S[i - 1] ?? S[i]).x, -((S[i + 1] ?? S[i]).z - (S[i - 1] ?? S[i]).z)) });
    // sail through every berth in the direction that needs the smaller turn
    B.forEach((b, i) => { const p = B[i - 1], n = B[i + 1]; let c = 0; if (p) c += Math.cos(angleDelta(b.h, Math.atan2(b.x - p.x, -(b.z - p.z)))); if (n) c += Math.cos(angleDelta(b.h, Math.atan2(n.x - b.x, -(n.z - b.z)))); if (c < 0) b.h += Math.PI; });
    const pts: number[] = [], put = (x: number, z: number) => { const n = pts.length; if (n && Math.hypot(pts[n - 3] - x, pts[n - 1] - z) < 0.5) return; pts.push(x, nets.waterLevel(x, z), z); }, on = (b: { x: number; z: number; h: number }, d: number) => [b.x + Math.sin(b.h) * d, b.z - Math.cos(b.h) * d];
    // straight stretch along the pier, longer where there is room, so that the turn into the channel can be wide
    const room = (b: { x: number; z: number; h: number }, sg: number) => { let d = 34; for (; d < 76; d += 7) { const [x, z] = on(b, (d + 26) * sg), cx = Math.cos(b.h) * 9, cz = Math.sin(b.h) * 9; if (wet(x, z) === 0 || wet(x + cx, z + cz) === 0 || wet(x - cx, z - cz) === 0) break; } return d; }, ahead = B.map((b) => room(b, 1)), back = B.map((b) => room(b, -1));
    { const far = [1, -1].map((q) => { let d = 0; while (d < EXTEND && wet(...(on(B[0], -d - 40) as [number, number])) !== 0) d += 20; return q * d; })[0]; for (let d = far; d > back[0]; d -= 20) put(...(on(B[0], -d) as [number, number])); }
    for (let i = 0; i < B.length; i++) { put(...(on(B[i], -back[i]) as [number, number])); put(B[i].x, B[i].z); put(...(on(B[i], ahead[i]) as [number, number])); if (i + 1 < B.length) { const a = on(B[i], ahead[i]), b = on(B[i + 1], -back[i + 1]), way = (yield* this.sail(a[0], a[1], b[0], b[1], 0.45)) ?? (yield* this.sail(a[0], a[1], b[0], b[1], 1.7)) /* around a cape */; if (!way) exact = false; else for (const [x, z] of way) put(x, z); } }
    { const b = B[B.length - 1]; let d = ahead[B.length - 1]; while (d < EXTEND && wet(...(on(b, d + 40) as [number, number])) !== 0) { d += 20; put(...(on(b, d) as [number, number])); } }
    // big ships turn slowly, but the straight stretch along the pier must stay straight
    let q = resample(pts, 4); const lock = (x: number, z: number) => B.some((b) => Math.hypot(b.x - x, b.z - z) < 22), n = q.length / 3; for (let it = 0; it < 110; it++) { yield; const o = q.slice(); for (let i = 1; i < n - 1; i++) { if (lock(q[i * 3], q[i * 3 + 2])) continue; const nx = (q[i * 3 - 3] + 2 * q[i * 3] + q[i * 3 + 3]) / 4, nz = (q[i * 3 - 1] + 2 * q[i * 3 + 2] + q[i * 3 + 5]) / 4; if (wet(nx, nz) === 0 && wet(q[i * 3], q[i * 3 + 2]) !== 0) continue; o[i * 3] = nx; o[i * 3 + 2] = nz; } q = o; }
    { const y = q.filter((_, i) => i % 3 === 1); for (let it = 0; it < 400; it++, yield) for (let i = 1; i < n - 1; i++) y[i] = (y[i - 1] + 2 * y[i] + y[i + 1]) / 4; y.forEach((v, i) => (q[i * 3 + 1] = v)); }
    yield; const bent = round(resample(q, 1), 18); yield; const out = simplify3(bent, 0.08, 15); yield; const L = new Polyline3(out), at: number[] = []; B.forEach((b, i) => at.push(L.project(b.x, b.z, i ? at[i - 1] + 1 : 0).s)); return { piece: { pts: out, at, under: [] }, exact };
  }
  /** a place alongside the pier: hull on the water, side as close as possible to the waiting passengers */
  private berth(s: TransitStop, from?: TransitStop, to?: TransitStop): { x: number; z: number; h: number } | null {
    const spec = VEHICLES.ferry, hw = spec.width / 2, wet = (x: number, z: number) => this.nets.water(x, z) === 1, dir = from && to ? Math.atan2(to.x - from.x, -(to.z - from.z)) : 0; let best: { x: number; z: number; h: number } | null = null, cost = 1e9;
    for (let k = 0; k < 16; k++) { const h = (k * Math.PI) / 16, fx = Math.sin(h), fz = -Math.cos(h); for (const R of [0, 7, 14, 21, 28, 36, 44, 54, 66, 80, 100, 125]) for (let a = 0; a < (R ? 16 : 1); a++) { const x = s.x + Math.cos((a * Math.PI) / 8) * R, z = s.z + Math.sin((a * Math.PI) / 8) * R, lat = (s.x - x) * -fz + (s.z - z) * fx, lon = (s.x - x) * fx + (s.z - z) * fz, c = Math.max(0, Math.abs(lat) - hw) + Math.abs(lon) * 0.8 + (Math.abs(lat) < hw ? 15 : 0) + 6 * (1 - Math.abs(Math.cos(angleDelta(h, dir)))); if (c >= cost) continue; let ok = true; for (let i = -4; i <= 4 && ok; i++) for (const j of [-1, 0, 1]) if (!wet(x + fx * i * 7.4 - fz * j * (hw + 0.8), z + fz * i * 7.4 + fx * j * (hw + 0.8))) { ok = false; break; } if (ok) { cost = c; best = { x, z, h }; } } } return best;
  }
  /** shortest way over water on a coarse grid; mapped ferry lines are cheaper, so the ship follows them where they exist */
  private *sail(ax: number, az: number, bx: number, bz: number, margin: number): Generator<void, [number, number][] | null> {
    const D = Math.hypot(bx - ax, bz - az), M = Math.max(400, D * margin), x0 = Math.min(ax, bx) - M, z0 = Math.min(az, bz) - M, W = Math.abs(ax - bx) + 2 * M, H = Math.abs(az - bz) + 2 * M, c = Math.max(15, Math.max(W, H) / 260), nx = Math.ceil(W / c), nz = Math.ceil(H / c), wet = new Int8Array(nx * nz), like = new Uint8Array(nx * nz), g = this.nets.rail;
    for (let j = 0; j < nz; j++, yield) for (let i = 0; i < nx; i++) wet[j * nx + i] = this.nets.water(x0 + (i + 0.5) * c, z0 + (j + 0.5) * c); for (let e = 0; e < g.edges; e++) if (g.ekind[e] === RailClass.Ferry) { const p = resample(Array.from(g.geometry(e)), c * 0.7); for (let k = 0; k < p.length; k += 3) { const i = Math.floor((p[k] - x0) / c), j = Math.floor((p[k + 2] - z0) / c); if (i >= 0 && j >= 0 && i < nx && j < nz) like[j * nx + i] = 1; } }
    const clear = new Float32Array(nx * nz).fill(1); for (let j = 0; j < nz; j++, yield) for (let i = 0; i < nx; i++) { const q = j * nx + i; if (wet[q] === 0) { clear[q] = 60; continue; } for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) { const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= nx || v >= nz || wet[v * nx + u] === 0) clear[q] = Math.max(clear[q], Math.max(Math.abs(a), Math.abs(b)) < 2 ? 4 : 2); } if (like[q]) clear[q] *= 0.55; if (wet[q] < 0) clear[q] *= 1.2; }
    const id = (x: number, z: number) => Math.min(nz - 1, Math.max(0, Math.floor((z - z0) / c))) * nx + Math.min(nx - 1, Math.max(0, Math.floor((x - x0) / c))), A = id(ax, az), Z = id(bx, bz), cost = new Float64Array(nx * nz).fill(Infinity), prev = new Int32Array(nx * nz).fill(-1), done = new Uint8Array(nx * nz), key: number[] = [], val: number[] = [];
    const push = (k: number, v: number) => { let i = key.length; key.push(k); val.push(v); while (i) { const p = (i - 1) >> 1; if (key[p] <= k) break; key[i] = key[p]; val[i] = val[p]; i = p; } key[i] = k; val[i] = v; }, pop = () => { const r = val[0], k = key.pop()!, v = val.pop()!, n = key.length; if (n) { let i = 0; for (;;) { let q = 2 * i + 1; if (q >= n) break; if (q + 1 < n && key[q + 1] < key[q]) q++; if (key[q] >= k) break; key[i] = key[q]; val[i] = val[q]; i = q; } key[i] = k; val[i] = v; } return r; };
    cost[A] = 0; push(0, A); for (let turn = 1; key.length; turn++) { if (!(turn & 511)) yield; const q = pop(); if (done[q]) continue; done[q] = 1; if (q === Z) break; const i = q % nx, j = (q - i) / nx; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { if (!a && !b) continue; const u = i + a, v = j + b; if (u < 0 || v < 0 || u >= nx || v >= nz) continue; const r = v * nx + u, d = cost[q] + (a && b ? 1.414 : 1) * (clear[r] + clear[q]) * 0.5; if (d < cost[r]) { cost[r] = d; prev[r] = q; push(d + Math.hypot(u - (Z % nx), v - Math.floor(Z / nx)) * 0.55, r); } } }
    if (prev[Z] < 0) return null; const way: [number, number][] = []; let land = 0; for (let q = Z; q >= 0; q = prev[q]) { if (wet[q] === 0) land++; way.push([x0 + ((q % nx) + 0.5) * c, z0 + (Math.floor(q / nx) + 0.5) * c]); } if (land * c > 120) return null; way.reverse();
    // drop the staircase: keep a corner only where the straight view would touch land or leave the lane
    const open = (p: [number, number], q: [number, number]) => { const n = Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / c); let w = 0; for (let k = 0; k <= n; k++) { const v = clear[id(p[0] + ((q[0] - p[0]) * k) / (n || 1), p[1] + ((q[1] - p[1]) * k) / (n || 1))]; if (v >= 3) return false; w += v; } return w / (n + 1) < 1.6; }, o: [number, number][] = [way[0]]; let a = 0; while (a < way.length - 1) { let b = a + 1; while (b + 1 < way.length && b - a < 40 && open(way[a], way[b + 1])) b++; o.push(way[b]); a = b; } return o.slice(1, -1);
  }

  // --- stops ---------------------------------------------------------------------------------
  /** Exact waiting point, heading towards the vehicle, height and the ways in from the street. Works before the shape exists, and better
   *  after. Where several lines share a station the stop shows the platform of the pattern refined last; call it again to switch. */
  refineStop(stop: TransitStop, pattern: TransitPattern): void {
    this.place(stop, pattern); const i = this.built.get(pattern)?.index.get(stop.id); if (i === undefined) return;
    (pattern.poses ??= [])[i] = { x: stop.x, y: stop.y, z: stop.z, heading: stop.heading, underground: stop.underground, access: stop.access };
  }
  /** shows a shared station as this line uses it, exactly as it was when the trip was planned */
  show(stop: TransitStop, pattern: TransitPattern): void { const i = this.built.get(pattern)?.index.get(stop.id), q = i === undefined ? undefined : pattern.poses?.[i]; if (q) Object.assign(stop, q); }
  private place(stop: TransitStop, pattern: TransitPattern): void {
    const raw = this.mapped(stop), mode = stop.mode, spec = VEHICLES[MODE_VEHICLE[mode]], road = mode === 'bus' || mode === 'trolleybus' || mode === 'taxi', kerb = this.left ? -1 : 1, b = this.built.get(pattern), i = b?.index.get(stop.id), W = this.nets.walk; let x = raw.x, z = raw.z, y = NaN, h = NaN, under = raw.underground, lateral = spec.width / 2 + 0.9;
    if (b && i !== undefined && pattern.shape) { const s = pattern.dist[i], p = b.line.smoothAt(s, 5); x = p.x; y = p.y; z = p.z; h = p.heading; if (!road && mode !== 'ferry') { under = false; for (let k = 0; k < pattern.under.length; k += 2) if (s >= pattern.under[k] && s <= pattern.under[k + 1]) under = true; } if (road) lateral = this.kerbAt(x, z, h, spec.width / 2); }
    else {
      const g = road ? this.nets.drive : this.nets.rail, q = mode === 'ferry' ? null : this.spotsFor(mode, raw).sort((a, c) => a.cost - c.cost)[0];
      if (q) { const p = g.piece(q.h, q.s, q.s + 0.5), e = q.h >> 1; h = localHeading(g, q.h, q.s) ?? 0; x = p[0]; y = p[1]; z = p[2]; if (road) lateral = g.half[e] + 0.85; else under = !!g.under[e]; } else if (mode === 'ferry') { const v = this.berth(raw); if (v) { x = v.x; z = v.z; h = v.h; y = this.nets.waterLevel(x, z); } }
    }
    if (Number.isNaN(h)) { const w = this.nets.nearestWalk(x, z, 60); stop.y = w ? w.y : this.terrain.at(x, z, stop.y); if (w && w.d < 25) stop.access = [{ x: w.x, y: w.y, z: w.z, node: w.node }]; if (Number.isNaN(stop.heading)) stop.heading = 0; return; }
    // side of the vehicle: the kerb for buses; for the rest the side on which the platform is mapped
    const own = (raw.x - x) * Math.cos(h) + (raw.z - z) * Math.sin(h); let side = road ? kerb : Math.abs(own) > 1.2 ? Math.sign(own) : kerb; if (mode === 'ferry') lateral = spec.width / 2 + 0.8;
    const spot = (sd: number) => [x + Math.cos(h) * lateral * sd, z + Math.sin(h) * lateral * sd] as const, onTrack = (sd: number) => { const [px, pz] = spot(sd), g = this.nets.rail; return !!g.nearest(px, pz, 1.5, (e) => g.ekind[e] !== RailClass.Ferry && !!g.under[e] === under, 0); }; if (!road && mode !== 'ferry' && onTrack(side) && !onTrack(-side)) side = -side;
    // no room for a platform between two running tracks: it lies on the outside
    if (!road && mode !== 'ferry' && mode !== 'tram' && !under) { const g = this.nets.rail, tight = (sd: number) => { for (const f of [-20, 0, 20]) for (const b of [1.2, 2.4]) if (g.nearest(x + Math.sin(h) * f + Math.cos(h) * (lateral + b) * sd, z - Math.cos(h) * f + Math.sin(h) * (lateral + b) * sd, 1.5, (e) => g.ekind[e] !== RailClass.Ferry && !g.under[e], 0)) return true; return false; }; if (tight(side) && !tight(-side)) side = -side; }
    [x, z] = spot(side); stop.x = x; stop.z = z; stop.heading = h - (side * Math.PI) / 2; stop.underground = under; if (under) { stop.y = y + spec.floor; stop.access = this.entrances(stop); return; }
    const w = this.nets.nearestWalk(x, z, mode === 'ferry' ? 140 : 60), t = this.terrain.at(x, z, y); stop.y = mode === 'rail' || mode === 'metro' || mode === 'monorail' || mode === 'funicular' ? y + spec.floor - 0.03 : mode === 'ferry' ? Math.max(t, y + 1.2) : w && w.d < 5 ? w.y : Math.abs(t - y) < 1.5 ? t + 0.14 : y + 0.14;
    if (mode === 'rail' || mode === 'metro' || mode === 'monorail' || mode === 'funicular') { // up from the street by stairs of our own
      const c = planClimbs({ x, y: stop.y, z, heading: stop.heading, length: spec.length, floor: spec.floor, clear: mode === 'metro' || mode === 'monorail' ? 4.3 : 5.6, nets: this.nets, ground: (a, b) => this.terrain.at(a, b, y), blocked: this.blocked }).filter((q) => q.node >= 0); stop.access = c.length ? c : this.entrances(stop, 110);
    } else stop.access = w ? [{ x: w.x, y: w.y, z: w.z, node: w.node }] : [];
  }
  /** distance from the driving line to a person waiting 0.85 m behind the kerb */
  private kerbAt(x: number, z: number, h: number, half: number): number {
    const g = this.nets.drive, e = g.nearest(x, z, 14, (q) => { const p = g.project(q, x, z), a = localHeading(g, q * 2, p.s) ?? 0; return Math.abs(Math.cos(a - h)) > 0.85; }, 0); if (!e) return half + KERB_GAP + 0.85; return Math.max(half + 0.3, g.half[e.edge] - laneOffset(g.half[e.edge], g.oneway[e.edge] === 1, half)) + 0.85;
  }
  /** street entrances of a station: mapped stairs if there are any, else two or three plausible places on the pavements around */
  private entrances(s: TransitStop, reach = 170): StopAccess[] {
    const W = this.nets.walk, P = W.pos, o: { x: number; y: number; z: number; node: number; d: number }[] = [], seen = new Set<number>(), T = this.terrain;
    W.around(s.x, s.z, reach, (e) => { if (W.ekind[e] !== Walk.Steps) return; const a = W.to[e * 2 + 1], b = W.to[e * 2]; for (const [lo, hi] of [[a, b], [b, a]]) if (P[lo * 3 + 1] < P[hi * 3 + 1] - 2 && P[lo * 3 + 1] < T.at(P[lo * 3], P[lo * 3 + 2], 0) - 2 && W.degree(lo) === 1 && !seen.has(hi) && W.componentLength(hi) > 150) { const x = P[hi * 3], z = P[hi * 3 + 2], d = Math.hypot(x - s.x, z - s.z); if (d < reach) { seen.add(hi); o.push({ x, y: P[hi * 3 + 1], z, node: hi, d }); } } });
    const far = (list: typeof o, q: { x: number; z: number }, m: number) => list.every((c) => Math.hypot(c.x - q.x, c.z - q.z) > m), pick: typeof o = []; for (const q of o.sort((a, b) => a.d - b.d)) if (pick.length < 5 && far(pick, q, 14)) pick.push(q);
    const mapped = pick.length, r0 = hash2(Math.round(s.x), Math.round(s.z)) * Math.PI * 2, want = mapped ? 2 : 3, plain = new Set<number>([Walk.Sidewalk, Walk.Pedestrian, Walk.Footway, Walk.Shared]);
    const street = (e: number) => { const n = W.to[e * 2]; return plain.has(W.ekind[e]) && Math.abs(P0(W, n, 1) - T.at(P0(W, n, 0), P0(W, n, 2), 0)) < 2; };
    for (const [R, near, max, apart] of [[46, 42, 95, 32], [85, 75, 160, 45]]) for (let k = 0; k < 6 && pick.length < (R > 50 ? 2 : want); k++) {
      const a = r0 + (k * Math.PI * 2) / 3 + (k > 2 ? Math.PI / 3 : 0), w = this.nets.nearestWalk(s.x + Math.cos(a) * R, s.z + Math.sin(a) * R, near, street); if (!w) continue; const d = Math.hypot(w.x - s.x, w.z - s.z); if (d < 14 || d > max || !far(pick, w, apart)) continue;
      const n = w.node; pick.push({ x: P0(W, n, 0), y: P0(W, n, 1), z: P0(W, n, 2), node: n, d });
    }
    if (!pick.length) { const w = this.nets.nearestWalk(s.x, s.z, 260); if (w) pick.push({ x: w.x, y: w.y, z: w.z, node: w.node, d: w.d }); } return pick.map(({ x, y, z, node }) => ({ x, y, z, node }));
  }
}
const P0 = (g: Graph, n: number, k: number) => g.pos[n * 3 + k];
