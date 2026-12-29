/**
 * Turns a RouteOption into a film script: every instant of the trip is a pure function of time, so the viewer can scrub,
 * rewind and change speed freely. No three.js, no state.
 *
 * Vehicle local space: front -Z, right +X. A local point (lx, ly, lz) of a vehicle whose centre is at metre s sits at
 * path(s - lz) moved lx to the right, which also bends correctly through curves for articulated vehicles.
 */
import {
  MODE_VEHICLE, VEHICLES, Walk, mirrored,
  type Anim, type JourneyFrame, type Leg, type Mode, type Phase, type RouteOption, type StationAnchors, type StationPose, type TransitData, type TransitStop, type Vec3, type VehicleFrame, type VehicleKind, type VehicleSpec,
} from '../contracts';
import { Polyline3, angleDelta, clamp, hash2, headingOf, lerp, lerpAngle, smooth } from '../core/math';
import { WALK_SPEED } from '../routing/walk';
import { motion, scheduled, type Motion } from './motion';

export type JourneyEvent = { t: number; type: 'tap' | 'doorsOpen' | 'doorsClose' | 'depart' | 'arriveStop' | 'press' | 'gate' | 'fade' | 'signal' | 'arrive'; leg: number; stop?: number };
interface Seg { t0: number; t1: number; leg: number; phase: Phase; fill(f: JourneyFrame, u: number, t: number): void; pace(t: number): number }
interface StopTime { stop: number; idx: number; s: number; arr: number; open: number; close: number; dep: number }
interface Trip { t0: number; t1: number; leg: number; path: number; kind: VehicleKind; side: 1 | -1; mirror: boolean; line: string; pattern: string; headsign: string; stops: StopTime[]; under: number[]; at(t: number): { s: number; v: number; a: number } }

export const DEFAULT_ANCHORS: StationAnchors = { streetArrival: [44, 5, 3.4], gate: [37.6, 5, 3.4], gateOut: [35.4, 5, 3.4], stairsTop: [30, 5, 3.4], stairsBottom: [20, 0, 3.4], wait: [0, 0, 1.4] };
const DWELL: Record<Mode, number> = { bus: 11, trolleybus: 11, tram: 16, metro: 20, monorail: 20, rail: 28, funicular: 30, ferry: 60, taxi: 0 };
const LATERAL: Record<VehicleKind, number> = { bus: 1.1, taxi: 1.6, tram: 0.9, metro: 1.1, train: 1.1, funicular: 1, ferry: 0.25 };
const DOOR = 1.5; // seconds for a door leaf to travel
const INSIDE = 0.95; // walking speed on board
const dist3 = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

export interface TimelineOptions { transit: TransitData; driveLeft: boolean; anchors?: StationAnchors; /** heading in which the stairs of the station entrance at x, z go down */ stairs?(stop: TransitStop, x: number, z: number): number | null; /** what the traveller looks at after arriving */ target?: Vec3 }

export class Timeline {
  readonly paths: Polyline3[] = []; readonly stations: StationPose[] = []; readonly events: JourneyEvent[] = []; readonly legs: Leg[]; readonly duration: number;
  private segs: Seg[] = []; private trips: Trip[] = []; private now = 0; private pos: Vec3 = [0, 0, 0]; private head = 0; private A: StationAnchors;

  constructor(readonly route: RouteOption, private o: TimelineOptions) {
    this.A = o.anchors ?? DEFAULT_ANCHORS; this.legs = route.legs.map((l) => ({ ...l }));
    const first = this.legs[0]; if (first?.path) { this.pos = [first.path[0], first.path[1], first.path[2]]; const n = Math.min(first.path.length - 3, 6); this.head = headingOf(first.path[n] - this.pos[0], first.path[n + 2] - this.pos[2]); }
    this.legs.forEach((l, i) => { l.t0 = this.now; if (l.kind === 'walk') this.walk(l, i); else this.ride(l, i); l.duration = this.now - l.t0; });
    const T = this.o.target, last = Math.max(0, this.legs.length - 1), from = this.head, at = this.pos.slice() as Vec3, to = T ? headingOf(T[0] - at[0], T[2] - at[2]) : from;
    this.events.push({ t: this.now, type: 'arrive', leg: last });
    this.add(9, last, 'arrive', (f, u) => { this.stand(f, at, lerpAngle(from, to, smooth(u * 5)), u < 0.12 ? 'idle' : u < 0.62 ? 'lookUp' : 'photo'); }, 1);
    this.duration = this.now; this.events.sort((a, b) => a.t - b.t);
  }

  // --- building blocks -------------------------------------------------------------------
  private add(dur: number, leg: number, phase: Phase, fill: Seg['fill'], pace: number | ((t: number) => number)) {
    if (dur <= 0) return; const t0 = this.now, t1 = t0 + dur; this.now = t1; this.segs.push({ t0, t1, leg, phase, fill, pace: typeof pace === 'number' ? () => pace : pace });
  }
  private stand(f: JourneyFrame, p: Vec3, heading: number, anim: Anim) { const a = f.avatar; a.x = p[0]; a.y = p[1]; a.z = p[2]; a.heading = heading; a.anim = anim; a.speed = 0; }
  /** walk along points at a steady pace, turning smoothly, ending with `face` */
  private go(pts: Vec3[], leg: number, phase: Phase, o: { speed?: number; face?: number; pace?: number; extra?: (f: JourneyFrame, u: number) => void; minus?: boolean } = {}) {
    const clean = pts.filter((p, i) => !i || dist3(p, pts[i - 1]) > 0.05); const h0 = this.head;
    if (clean.length < 2) { if (o.face !== undefined && Math.abs(o.face - h0) > 0.05) { const p = this.pos.slice() as Vec3, h1 = o.face; this.add(0.6, leg, phase, (f, u) => { this.stand(f, p, lerpAngle(h0, h1, smooth(u)), 'idle'); o.extra?.(f, u); }, o.pace ?? 1.2); this.head = h1; } return; }
    const line = new Polyline3(clean.flat()), speed = o.speed ?? 1.15, T = line.length / speed + 0.35, end = clean[clean.length - 1], hEnd = o.face ?? line.at(line.length).heading, turn = Math.min(0.9, line.length * 0.4);
    this.add(T, leg, phase, (f, u) => {
      const s = line.length * ease(u, 0.3 / T), p = line.smoothAt(s, 0.7), a = f.avatar, dy = line.at(s + 0.2).y - line.at(s - 0.2).y;
      a.x = p.x; a.y = p.y; a.z = p.z; a.speed = speed; a.anim = Math.abs(dy) > 0.12 ? (dy > 0 ? 'stairsUp' : 'stairsDown') : 'walk';
      a.heading = s < turn ? lerpAngle(h0, p.heading, smooth(s / turn)) : line.length - s < 0.5 && o.face !== undefined ? lerpAngle(p.heading, hEnd, smooth(1 - (line.length - s) / 0.5)) : p.heading;
      o.extra?.(f, u);
    }, o.pace ?? 1.3);
    this.pos = [...end] as Vec3; this.head = hEnd;
  }
  private hold(dur: number, leg: number, phase: Phase, anim: Anim, face: number, pace: Seg['pace'] | number, extra?: Seg['fill']) {
    const p = this.pos.slice() as Vec3, h0 = this.head; this.head = face;
    this.add(dur, leg, phase, (f, u, t) => { this.stand(f, p, lerpAngle(h0, face, smooth((u * dur) / 0.7)), anim); extra?.(f, u, t); }, pace);
  }

  // --- walking ---------------------------------------------------------------------------
  private walk(l: Leg, li: number) {
    const prev = this.legs[li - 1], next = this.legs[li + 1], S = this.o.transit.stops;
    const under = (x?: Leg, end?: 'from' | 'to') => x?.kind === 'ride' && x.mode !== 'taxi' && S[x[end!].stop!]?.underground;
    if (under(prev, 'to') && under(next, 'from')) return; // change inside the station: both rides handle their half
    const { pts, kinds } = rounded(l.path ?? [], l.kinds ?? []), first: Vec3 = [pts[0], pts[1], pts[2]];
    if (!pts.length) return;
    if (dist3(this.pos, first) > 0.3 && dist3(this.pos, first) < 60) this.go([this.pos, first], li, 'walk');
    const line = new Polyline3(pts), total = line.length;
    // knots of the time/distance curve; waits at signals are flat pieces
    let i = 0; const h0 = this.head, pace = walkPace(line);
    while (i < kinds.length) {
      const k = kinds[i]; let j = i; while (j < kinds.length && phaseOf(kinds[j]) === phaseOf(k) && kinds[j] === k) j++;
      const s0 = line.cum[i], s1 = line.cum[j], phase = phaseOf(k), a = line.at(s0 + 0.01), steps = k === Walk.Steps;
      if (k === Walk.Signal || k === Walk.Unmarked) {
        const w = k === Walk.Signal ? 3 + 9 * hash2(Math.round(a.x), Math.round(a.z)) : 1.6, p = line.at(s0), face = line.smoothAt(Math.min(s0 + 1, total), 1).heading, from = i ? line.smoothAt(Math.max(0, s0 - 0.5), 1).heading : h0;
        if (k === Walk.Signal) this.events.push({ t: this.now, type: 'signal', leg: li });
        this.add(w, li, 'crossing', (f, u) => { this.stand(f, [p.x, p.y, p.z], lerpAngle(from, face, smooth(u * 3)), 'idle'); f.legS = s0; f.remain = total - s0; }, Math.max(1.5, w / 2.2));
      }
      const T = [0], D = [s0]; for (let q = i; q < j; q++) { const len = line.cum[q + 1] - line.cum[q], dy = pts[q * 3 + 4] - pts[q * 3 + 1], g = clamp(dy / Math.max(len, 0.3), -0.4, 0.4); const v = steps ? 0.68 : WALK_SPEED * (k === Walk.Unmarked ? 1.15 : 1) / (g > 0 ? 1 + 3.2 * g : 1 - 1.2 * g); T.push(T[T.length - 1] + len / v); D.push(line.cum[q + 1]); }
      const dur = T[T.length - 1], start = this.now;
      this.add(dur, li, phase, (f, _u, t) => {
        const q = clamp(t - start, 0, dur); let lo = 0, hi = T.length - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (T[m] <= q) lo = m; else hi = m - 1; }
        const v = (D[lo + 1] - D[lo]) / Math.max(T[lo + 1] - T[lo], 1e-6), s = D[lo] + v * (q - T[lo]), p = line.smoothAt(s, 1.5), av = f.avatar;
        av.x = p.x; av.y = line.at(s).y; av.z = p.z; av.heading = s < 1 && li === 0 ? lerpAngle(h0, p.heading, smooth(s)) : p.heading; av.speed = v; av.anim = steps ? (p.pitch >= 0 ? 'stairsUp' : 'stairsDown') : 'walk'; f.legS = s; f.remain = total - s;
      }, (t) => { const at = s0 + (s1 - s0) * clamp((t - start) / Math.max(dur, 1e-3), 0, 1), v = pace(at); return steps ? Math.min(v, 2.2) : phase === 'crossing' ? Math.min(v, 2.6) : v; });
      i = j;
    }
    const e = line.at(total - 0.01); this.pos = [pts[pts.length - 3], pts[pts.length - 2], pts[pts.length - 1]]; this.head = e.heading;
  }

  // --- riding ----------------------------------------------------------------------------
  private ride(l: Leg, li: number) {
    const mode = l.mode!, kind = MODE_VEHICLE[mode], spec = VEHICLES[kind], taxi = mode === 'taxi', S = this.o.transit.stops, mirror = mirrored(kind, this.o.driveLeft), mx = mirror ? -1 : 1;
    const line = taxi ? null : this.o.transit.lines.find((x) => x.id === l.line)!, pat = taxi ? null : line!.patterns.find((p) => p.id === l.pattern)!;
    let raw: number[], dist: number[], stopIdx: number[], run: number[];
    if (taxi) { raw = l.path && l.path.length >= 6 ? l.path : [this.pos[0], this.pos[1], this.pos[2], this.pos[0] + l.distance, this.pos[1], this.pos[2]]; const len = new Polyline3(raw).length, lead = Math.min(3, len * 0.1); dist = [lead, len - lead]; stopIdx = [-1, -1]; run = [0, Math.max(20, l.duration - (l.wait ?? 0))]; }
    else {
      const a = l.fromIdx!, b = l.toIdx!; stopIdx = pat!.stops.slice(a, b + 1); run = pat!.run.slice(a, b + 1);
      if (pat!.shape && pat!.shape.length >= 6) { raw = pat!.shape; dist = pat!.dist.slice(a, b + 1); }
      else { raw = pat!.stops.flatMap((s) => [S[s].x, S[s].y, S[s].z]); const q = new Polyline3(raw); dist = [...q.cum].slice(a, b + 1); }
    }
    const path = new Polyline3(raw), pi = this.paths.push(path) - 1, from = taxi ? null : S[stopIdx[0]], to = taxi ? null : S[stopIdx[stopIdx.length - 1]];
    // doors: taxis and buses open towards the kerb, everything else towards the platform
    const kerb: 1 | -1 = this.o.driveLeft ? -1 : 1;
    const sideAt = (k: number): 1 | -1 => { const s = stopIdx[k] >= 0 ? S[stopIdx[k]] : null; if (!s || !spec.bothSides || s.underground) return kerb; const p = path.at(dist[k]), d = (s.x - p.x) * Math.cos(p.heading) + (s.z - p.z) * Math.sin(p.heading); return Math.abs(d) < 0.6 ? kerb : d > 0 ? 1 : -1; };
    const ride: Vec3 = [spec.ride.pos[0] * mx, spec.ride.pos[1], spec.ride.pos[2]], rideHead = spec.ride.heading * mx;
    const nearest = (key: 'board' | 'alight') => spec.doors.filter((d) => d[key]).reduce((a, b) => (Math.abs(b.z - ride[2]) < Math.abs(a.z - ride[2]) ? b : a));
    const bd = nearest('board'), ad = nearest('alight'), align = kind === 'bus' || taxi ? bd.z : 0; // buses put the front door at the stop pole, trains centre on the platform
    const cs = dist.map((d) => d + align), W = (s: number, p: Vec3): Vec3 => { const q = path.smoothAt(s - p[2], 1.2); return [q.x + p[0] * Math.cos(q.heading), q.y + p[1], q.z + p[0] * Math.sin(q.heading)]; };
    const head = (s: number, z: number) => path.smoothAt(s - z, 2).heading, last = cs.length - 1, s0 = cs[0], s1 = cs[last], sd0 = sideAt(0), sd1 = sideAt(last);
    const out = (s: number, side: number, z: number, y: number, off: number): Vec3 => { const p = W(s, [side * (spec.width / 2 + off), 0, z]); p[1] = y; return p; };
    const face0 = head(s0, bd.z) - (Math.PI / 2) * sd0, inside = (f: JourneyFrame, loc: Vec3, h: number, trip: Trip, t: number) => { const s = trip.at(t).s, w = W(s, loc), a = f.avatar; a.x = w[0]; a.y = w[1]; a.z = w[2]; a.inVehicle = true; a.local = loc; a.localHeading = h; a.heading = head(s, loc[2]) + h; };

    // --- to the platform ---
    const poseOf = (k: number, side: number): number => { const p = path.smoothAt(dist[k], 4), h = p.heading, d = side * (spec.width / 2 + 0.08); return this.stations.push({ stop: stopIdx[k], line: l.line!, x: p.x + d * Math.cos(h), y: p.y + spec.floor, z: p.z + d * Math.sin(h), heading: h - (Math.PI / 2) * side, leg: li, path: pi, s: dist[k] }) - 1; };
    const halls = dist.map((_, k) => (stopIdx[k] >= 0 && S[stopIdx[k]].underground ? poseOf(k, sideAt(k)) : -1)); // also the stations we only pass
    const inHall = (st: number, p: Vec3): Vec3 => { const q = this.stations[st], c = Math.cos(q.heading), s = Math.sin(q.heading); return [q.x + p[0] * c - p[2] * s, q.y + p[1], q.z + p[0] * s + p[2] * c]; };
    const A = this.A, before = this.legs[li - 1], beforeRide = before?.kind === 'walk' ? this.legs[li - 2] : before, changeIn = !!from?.underground && beforeRide?.kind === 'ride' && beforeRide.mode !== 'taxi' && !!S[beforeRide.to.stop!]?.underground;
    let platformY: number;
    if (from?.underground) {
      const st = halls[0], show = (f: JourneyFrame) => { f.underground = true; f.station = st; };
      if (!changeIn) {
        // down the street stairs, cut to the hall
        const a = this.pos.slice() as Vec3, h = this.o.stairs?.(from, a[0], a[2]) ?? this.head, b: Vec3 = [a[0] + Math.sin(h) * 4.2, a[1] - 2.6, a[2] - Math.cos(h) * 4.2]; this.events.push({ t: this.now + 4, type: 'fade', leg: li });
        this.go([a, b], li, 'descend', { speed: 0.85, pace: 1.3, extra: (f, u) => { f.fade = smooth((u - 0.7) / 0.3); } });
        this.pos = inHall(st, A.streetArrival); this.head = headTo(this.pos, inHall(st, A.gate));
        this.go([this.pos, inHall(st, A.gate)], li, 'descend', { extra: (f, u) => { show(f); f.fade = 1 - smooth(u * 4); } });
        this.events.push({ t: this.now + 0.9, type: 'gate', leg: li }); this.hold(1.9, li, 'gate', 'tap', this.head, 1, show);
        this.go([this.pos, inHall(st, A.gateOut), inHall(st, A.stairsTop)], li, 'descend', { extra: show });
      } else { this.pos = inHall(st, A.stairsTop); this.head = headTo(this.pos, inHall(st, A.stairsBottom)); }
      const sb = inHall(st, A.stairsBottom); platformY = this.stations[st].y;
      this.go([this.pos, sb], li, 'descend', { speed: 0.75, pace: 1.5, extra: (f, u) => { show(f); if (changeIn) f.fade = 1 - smooth(u * 5); } });
      const w = out(s0, sd0, bd.z, platformY, 1.25); this.go([sb, w], li, 'wait', { face: face0, pace: 1.6, extra: show });
    } else if (from) {
      platformY = from.y; const w: Vec3 = kind === 'bus' ? [from.x, from.y, from.z] : kind === 'ferry' ? [from.x, from.y, from.z] : out(s0, sd0, bd.z, from.y, 1.15);
      const far = dist3(this.pos, w); if (far > 80) this.pos = w.slice() as Vec3;
      else if (Math.abs(this.pos[1] - w[1]) > 2) this.go([this.pos, w], li, w[1] > this.pos[1] ? 'ascend' : 'descend', { face: face0, speed: 0.8 });
      else this.go([this.pos, w], li, 'wait', { face: face0 });
      if (!spec.reader) { this.events.push({ t: this.now + 0.8, type: 'gate', leg: li }); this.hold(1.7, li, 'gate', 'tap', face0, 1); }
    } else { platformY = this.pos[1]; const w = out(s0, sd0, bd.z, this.pos[1], 1.0); if (dist3(this.pos, w) < 80) this.go([this.pos, w], li, 'wait', { face: face0 }); else { this.pos = w; this.head = face0; } }

    // --- waiting; the vehicle rolls in during the last seconds ---
    const cruise = spec.maxSpeed * (kind === 'bus' ? 0.75 : kind === 'taxi' ? 0.7 : 0.85), lo = { accel: spec.accel, brake: spec.accel * 1.05, lateral: LATERAL[kind] };
    const lead = Math.min(kind === 'ferry' ? 170 : 40 + cruise * 11, s0 + (taxi ? 60 : 120)), inn = motion(path, s0 - lead, s0, { v0: cruise, v1: 0, cruise, ...lo });
    const waitT = Math.max(l.wait ?? 60, inn.T + 4), t0w = this.now, arr0 = t0w + waitT, showIn = Math.min(inn.T, kind === 'ferry' ? 24 : 15), idleT = waitT - showIn;
    const board = this.boarding(spec, kind, bd, ride, sd0, mx), dw = DWELL[mode];
    const trip: Trip = { t0: arr0 - inn.T, t1: 0, leg: li, path: pi, kind, side: sd0, mirror, line: l.line ?? '', pattern: l.pattern ?? '', headsign: pat?.headsign ?? l.to.name, stops: [], under: pat?.under ?? [], at: () => ({ s: s0, v: 0, a: 0 }) };
    const moves: { t0: number; m: Motion }[] = [{ t0: trip.t0, m: inn }];
    let clock = arr0; const push = (k: number, dwell: number) => { trip.stops.push({ stop: stopIdx[k], idx: k, s: cs[k], arr: clock, open: clock + 0.5, close: clock + 0.5 + DOOR + dwell, dep: clock + 0.5 + DOOR + dwell + DOOR + 0.8 }); clock = trip.stops[k].dep; };
    push(0, Math.max(dw * 0.5, board.need));
    for (let k = 1; k <= last; k++) {
      const m = scheduled(path, cs[k - 1], cs[k], Math.max(8, run[k] - run[k - 1] - dw - 4), { max: spec.maxSpeed, ...lo });
      moves.push({ t0: clock, m }); clock += m.T; push(k, k === last ? 9 : dw);
    }
    const gone = motion(path, s1, Math.min(s1 + cruise * 16, Math.max(path.length, s1 + 60)), { v0: 0, v1: cruise, cruise, ...lo }); moves.push({ t0: clock, m: gone }); trip.t1 = clock + gone.T;
    trip.at = (t) => { let q = moves[0]; for (const m of moves) if (m.t0 <= t) q = m; else break; return q.m.at(t - q.t0); };
    this.trips.push(trip);
    const hall = halls[0], inStation = (f: JourneyFrame) => { if (hall >= 0) { f.underground = true; f.station = hall; } if (stopIdx[0] >= 0) f.nextStop = stopIdx[0]; f.remain = last; };
    const waiting: Anim = taxi ? 'phone' : idleT > 20 ? 'phone' : 'idle';
    this.hold(idleT, li, 'wait', waiting, face0, Math.max(1.5, idleT / 5), inStation);
    this.hold(showIn + 0.5 + DOOR, li, 'wait', taxi || (kind === 'bus' && showIn > 6) ? 'wave' : 'idle', face0, 1.15, inStation);
    // --- boarding ---
    const step = out(s0, sd0, bd.z, platformY, 0.3), sill: Vec3 = [sd0 * (spec.width / 2 - 0.3), spec.floor, bd.z];
    this.go([this.pos, step, W(s0, sill)], li, 'board', { speed: kind === 'ferry' ? 1.1 : 0.9, pace: 1, extra: inStation });
    let cur = sill, hh = -Math.PI / 2 * sd0;
    const local = (pts: Vec3[], phase: Phase, face: number, speed = INSIDE, end?: Anim) => { const pl = new Polyline3([cur, ...pts].filter((p, i, a) => !i || dist3(p, a[i - 1]) > 0.03).flat()); if (pl.n < 2) return; const T = pl.length / speed + (end ? 0.8 : 0.2), h0 = hh; cur = pts[pts.length - 1]; hh = face;
      this.add(T, li, phase, (f, u, t) => { const w = end ? clamp((u * T) / (T - 0.8), 0, 1) : u, s = pl.length * ease(w, 0.12), p = pl.smoothAt(s, 0.5), dy = pl.at(s + 0.2).y - pl.at(s - 0.2).y, d = pl.length - s; inside(f, [p.x, p.y, p.z], w >= 1 || d < 0.35 ? lerpAngle(p.heading, face, w >= 1 && end ? smooth((u * T - (T - 0.8)) / 0.8) * 0.5 + 0.5 : smooth(1 - d / 0.35) * (end ? 0.5 : 1)) : s < 0.4 ? lerpAngle(h0, p.heading, smooth(s / 0.4)) : p.heading, trip, t); f.avatar.speed = w >= 1 ? 0 : speed; f.avatar.anim = w >= 1 && end ? end : Math.abs(dy) > 0.12 ? (dy > 0 ? 'stairsUp' : 'stairsDown') : 'walk'; common(f, t); }, 1.1); };
    const common = (f: JourneyFrame, t: number) => { const i = trip.stops.findIndex((q) => q.dep > t), k = i < 0 ? last : i; f.nextStop = stopIdx[k] >= 0 ? stopIdx[k] : undefined; f.remain = last - k + (t < trip.stops[k].arr ? 1 : 0); };
    const still = (until: number, phase: Phase, anim: Anim, pace: Seg['pace'] | number, extra?: (f: JourneyFrame, t: number) => void) => { const p = cur, h = hh; this.add(until - this.now, li, phase, (f, _u, t) => { inside(f, p, h, trip, t); f.avatar.anim = anim; common(f, t); extra?.(f, t); }, pace); };
    if (board.reader) { local([board.reader], 'board', board.readerHead); this.events.push({ t: this.now + 0.7, type: 'tap', leg: li }); still(this.now + 1.5, 'board', 'tap', 1); }
    local(board.path, 'board', rideHead, taxi ? 0.7 : INSIDE, spec.ride.sit ? 'sit' : 'stand');
    // --- on board ---
    const rest: Anim = spec.ride.sit ? 'sit' : 'stand', st = trip.stops, get = this.leaving(spec, kind, ad, ride, sd1), rise = get.time + 1.2, end = st[last];
    if (this.now < st[0].dep) still(st[0].dep, 'ride', rest, 1.4);
    for (let k = 1; k <= last; k++) {
      const a = st[k - 1].dep, stopAt = k === last ? Math.max(a + 3, end.arr - (taxi ? 0 : rise)) : st[k].arr, T = stopAt - Math.max(this.now, a), edge = k === 1 || k === last ? 7 : 3, budget = Math.min(clamp(66 / last, 4.5, 46), 7 + 1.5 * Math.sqrt(Math.max(0, T))), mid = Math.max(1.4, (T - 2 * edge) / Math.max(2.5, budget - (2 * edge) / 1.5)), ta = a, tb = st[k].arr;
      const pace = (t: number) => { const e = Math.min(t - ta, tb - t); return e < edge ? 1.5 : lerp(1.5, mid, smooth((e - edge) / 9)); };
      const pressAt = kind === 'bus' && k === last ? Math.max(a + 2, end.arr - rise - 9) : -1;
      if (pressAt > this.now && pressAt + 1.6 < stopAt) { still(pressAt, 'ride', rest, pace); this.events.push({ t: this.now + 0.6, type: 'press', leg: li, stop: stopIdx[k] }); still(this.now + 1.6, 'ride', 'press', 1.1); }
      still(stopAt, 'ride', rest, pace);
      if (k < last) still(st[k].dep, 'dwell', rest, Math.max(1.2, (st[k].dep - st[k].arr) / 4.5));
    }
    st.forEach((q) => { this.events.push({ t: q.arr, type: 'arriveStop', leg: li, stop: q.stop }, { t: q.open, type: 'doorsOpen', leg: li, stop: q.stop }, { t: q.close, type: 'doorsClose', leg: li, stop: q.stop }, { t: q.dep, type: 'depart', leg: li, stop: q.stop }); });
    // --- getting off ---
    if (!taxi) local(get.path, 'ride', (Math.PI / 2) * sd1);
    if (this.now < end.open + DOOR * 0.8) still(end.open + DOOR * 0.8, 'ride', taxi ? 'sit' : 'idle', 1);
    const hall2 = halls[last]; let y1: number; if (hall2 >= 0) { y1 = this.stations[hall2].y; } else y1 = to ? to.y : pathEndY(this.legs[li + 1], path.at(s1).y);
    const show2 = (f: JourneyFrame) => { if (hall2 >= 0) { f.underground = true; f.station = hall2; } };
    const landing = out(s1, sd1, ad.z, y1, 1.1); this.pos = W(s1, cur); this.head = head(s1, cur[2]) + hh;
    this.go([this.pos, out(s1, sd1, ad.z, y1, 0.15), landing], li, 'alight', { speed: 0.9, pace: 1, extra: (f) => { show2(f); f.remain = 0; } });
    // --- up to the street, or half way to the next platform ---
    if (hall2 >= 0) {
      const next = this.legs[li + 1], nr = next?.kind === 'walk' ? this.legs[li + 2] : next, change = nr?.kind === 'ride' && nr.mode !== 'taxi' && S[nr.from.stop!]?.underground;
      this.go([this.pos, inHall(hall2, A.stairsBottom)], li, 'ascend', { pace: 1.6, extra: show2 });
      this.go([this.pos, inHall(hall2, A.stairsTop)], li, 'ascend', { speed: 0.75, pace: 1.5, extra: (f, u) => { show2(f); if (change) f.fade = smooth((u - 0.8) * 5); } });
      if (!change) {
        this.go([this.pos, inHall(hall2, A.gateOut), inHall(hall2, A.gate), inHall(hall2, A.streetArrival)], li, 'ascend', { pace: 1.6, extra: (f, u) => { show2(f); f.fade = smooth((u - 0.85) / 0.15); } });
        const np = next?.kind === 'walk' && next.path?.length ? next.path : null, a: Vec3 = np ? [np[0], np[1], np[2]] : [to!.x, to!.y + 16, to!.z], down = this.o.stairs?.(to!, a[0], a[2]), h = down != null ? down + Math.PI : np && np.length >= 6 ? headingOf(np[3] - np[0], np[5] - np[2]) : this.head;
        this.pos = [a[0] - Math.sin(h) * 4.2, a[1] - 2.6, a[2] + Math.cos(h) * 4.2]; this.head = h;
        this.go([this.pos, a], li, 'ascend', { speed: 0.8, pace: 1.3, extra: (f, u) => { f.fade = 1 - smooth(u * 3); } });
      }
    } else if (to && Math.abs(y1 - pathEndY(this.legs[li + 1], y1)) > 2) { const np = this.legs[li + 1]!.path!; this.go([this.pos, [np[0], np[1], np[2]]], li, np[1] < y1 ? 'descend' : 'ascend', { speed: 0.8 }); }
  }

  /** way from the door to the seat, via the card reader */
  private boarding(spec: VehicleSpec, kind: VehicleKind, door: { z: number }, ride: Vec3, side: number, mx: number) {
    const f = spec.floor, r = spec.reader, reader: Vec3 | null = r ? [r[0] * mx - 0.42 * mx, f, r[2] + 0.28] : null, readerHead = r ? headingOf(r[0] * mx - reader![0], r[2] - reader![2]) : 0;
    const path: Vec3[] = kind === 'taxi' ? [ride] : kind === 'ferry' ? [[0, f, door.z], [0, f, 1.5], [0, ride[1], 7], [ride[0] * 0.7, ride[1], ride[2]], ride] : [[0, f, reader ? reader[2] + 0.5 : door.z], [0, f, ride[2]], ride];
    let len = 1.6, p: Vec3 = [side, f, door.z]; for (const q of reader ? [reader, ...path] : path) { len += dist3(p, q); p = q; }
    return { reader, readerHead, path, need: kind === 'ferry' ? 14 : reader ? 6.5 : kind === 'taxi' ? 3.4 : Math.min(len / INSIDE, 8) };
  }
  private leaving(spec: VehicleSpec, kind: VehicleKind, door: { z: number }, ride: Vec3, side: number) {
    const f = spec.floor, path: Vec3[] = kind === 'ferry' ? [[ride[0] * 0.7, ride[1], ride[2]], [0, ride[1], 7], [0, f, 1.5], [0, f, door.z], [side * (spec.width / 2 - 0.8), f, door.z]] : [[0, f, ride[2]], [0, f, door.z], [side * (spec.width / 2 - 0.5), f, door.z]];
    let len = 0, p = ride; for (const q of path) { len += dist3(p, q); p = q; } return { path, time: kind === 'taxi' ? 0 : len / INSIDE + 0.4 };
  }

  // --- playback --------------------------------------------------------------------------
  private find(t: number): Seg { const s = this.segs; let lo = 0, hi = s.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s[m].t0 <= t) lo = m; else hi = m - 1; } return s[lo]; }
  sample(time: number): JourneyFrame {
    const t = clamp(time, 0, this.duration - 1e-4), g = this.find(t), u = clamp((t - g.t0) / (g.t1 - g.t0), 0, 1);
    const f: JourneyFrame = { t, leg: g.leg, phase: g.phase, phaseT: u, avatar: { x: 0, y: 0, z: 0, heading: 0, anim: 'idle', speed: 0, visible: true, inVehicle: false }, vehicle: null, underground: false, remain: 0 };
    g.fill(f, u, t); f.vehicle = this.vehicle(t, g.leg, f); return f;
  }
  private vehicle(t: number, leg: number, f: JourneyFrame): VehicleFrame | null {
    let q: Trip | null = null; for (const x of this.trips) if (t >= x.t0 && t <= x.t1 && (!q || x.leg <= leg)) q = x; if (!q) return null;
    const m = q.at(t); let doors = 0, side = q.side;
    for (const s of q.stops) if (t >= s.open && t <= s.dep) { doors = Math.min(clamp((t - s.open) / DOOR, 0, 1), clamp((s.close + DOOR - t) / DOOR, 0, 1)); break; }
    if (t > q.stops[0].dep && q.stops.length > 1) { const s = q.stops.find((x) => x.dep >= t) ?? q.stops[q.stops.length - 1]; side = this.sides(q, s); }
    const dd = m.s; if (f.avatar.inVehicle) for (let i = 0; i + 1 < q.under.length; i += 2) if (dd > q.under[i] && dd < q.under[i + 1]) f.underground = true;
    return { kind: q.kind, line: q.line, pattern: q.pattern, path: q.path, s: m.s, speed: m.v, doors: smooth(doors), side, mirror: q.mirror, braking: m.a < -0.15 || (m.v < 0.05 && doors > 0), headsign: q.headsign };
  }
  private sides(q: Trip, s: StopTime): 1 | -1 {
    const spec = VEHICLES[q.kind], kerb: 1 | -1 = this.o.driveLeft ? -1 : 1, st = s.stop >= 0 ? this.o.transit.stops[s.stop] : null; if (!st || !spec.bothSides || st.underground) return kerb;
    const p = this.paths[q.path].at(s.s), d = (st.x - p.x) * Math.cos(p.heading) + (st.z - p.z) * Math.sin(p.heading); return Math.abs(d) < 0.6 ? kerb : d > 0 ? 1 : -1;
  }
  /** how many journey seconds pass per second of film at normal speed: real time where something happens, time-lapse in between */
  pace(t: number): number { return this.find(clamp(t, 0, this.duration - 1e-4)).pace(t); }
  /** film length at normal speed */
  filmLength(): number { let s = 0; for (const g of this.segs) { const n = 24, d = (g.t1 - g.t0) / n; for (let i = 0; i < n; i++) s += d / g.pace(g.t0 + (i + 0.5) * d); } return s; }
  phases(): { t0: number; t1: number; leg: number; phase: Phase }[] { return this.segs.map(({ t0, t1, leg, phase }) => ({ t0, t1, leg, phase })); }
}

/** Film speed along a walk: unhurried at both ends and where the way turns, fast on the straight stretches in between. */
function walkPace(line: Polyline3): (s: number) => number {
  const L = line.length, turns: number[] = []; for (let s = 14; s < L - 14; s += 4) { const d = Math.abs(angleDelta(line.at(s - 7).heading, line.at(s + 7).heading)); if (d > 0.85 && s - (turns[turns.length - 1] ?? -99) > 45) turns.push(s); }
  const film = clamp(L / 7, 10, 80), top = clamp(L / WALK_SPEED / film, 2, 11);
  return (s) => { let near = 1e9; for (const t of turns) near = Math.min(near, Math.abs(t - s)); const end = Math.min(s, L - s); return Math.min(lerp(1.7, top, smooth((end - 5) / 22)), lerp(Math.min(2.8, top), top, smooth((near - 7) / 16))); };
}

const ease = (u: number, r: number) => { r = clamp(r, 0.001, 0.49); const k = 1 / (1 - r); return u < r ? (k * u * u) / (2 * r) : u > 1 - r ? 1 - (k * (1 - u) ** 2) / (2 * r) : k * (u - r / 2); };
const headTo = (a: Vec3, b: Vec3) => headingOf(b[0] - a[0], b[2] - a[2]);
const pathEndY = (l: Leg | undefined, y: number) => (l?.kind === 'walk' && l.path?.length ? l.path[1] : y);
const phaseOf = (k: number): Phase => (k === Walk.Steps ? 'stairs' : k === Walk.Zebra || k === Walk.Signal || k === Walk.Unmarked ? 'crossing' : 'walk');

/** cut sharp corners so that people walk curves instead of pivoting on the spot */
function rounded(p: number[], kinds: number[]): { pts: number[]; kinds: number[] } {
  const n = p.length / 3; if (n < 3) return { pts: p, kinds: kinds.length ? kinds : [Walk.Sidewalk] };
  const o: number[] = [p[0], p[1], p[2]], k: number[] = [];
  for (let i = 1; i < n - 1; i++) {
    const a = i * 3 - 3, b = i * 3, c = i * 3 + 3, l1 = Math.hypot(p[b] - p[a], p[b + 2] - p[a + 2]), l2 = Math.hypot(p[c] - p[b], p[c + 2] - p[b + 2]), r = Math.min(0.9, l1 * 0.45, l2 * 0.45), k0 = kinds[i - 1] ?? Walk.Sidewalk, k1 = kinds[i] ?? k0;
    const cos = l1 && l2 ? ((p[b] - p[a]) * (p[c] - p[b]) + (p[b + 2] - p[a + 2]) * (p[c + 2] - p[b + 2])) / (l1 * l2) : 1;
    if (r < 0.15 || cos > 0.97) { o.push(p[b], p[b + 1], p[b + 2]); k.push(k0); continue; }
    const q = (from: number, l: number, j: number) => p[b + j] + ((p[from + j] - p[b + j]) * r) / l;
    for (let s = 0; s <= 4; s++) { const t = s / 4, w0 = (1 - t) ** 2, w1 = 2 * t * (1 - t), w2 = t * t; o.push(...([0, 1, 2] as const).map((j) => w0 * q(a, l1, j) + w1 * p[b + j] + w2 * q(c, l2, j))); k.push(s < 3 ? k0 : k1); }
  }
  o.push(p[n * 3 - 3], p[n * 3 - 2], p[n * 3 - 1]); k.push(kinds[n - 2] ?? Walk.Sidewalk);
  return { pts: o, kinds: k };
}
