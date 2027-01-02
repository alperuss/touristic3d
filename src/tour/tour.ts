/**
 * The way as a short film from above: about half a minute from door to door, however long the trip is.
 * Pure geometry on the lines that are drawn on the map, so it can start the moment a route is known: no exact timetable,
 * no vehicle interiors, no stations. The walk through the streets (journey/timeline.ts) is a different thing.
 */
import type { Mode, RouteOption } from '../contracts';
import { angleDelta, clamp, lerp, smooth } from '../core/math';

/** one leg as it is drawn: xyz.. on or above the ground, also where the train runs below it */
export interface TourLine { pts: ArrayLike<number>; kind: 'walk' | 'ride'; mode?: Mode; /** metres along pts of the stops on the way, first and last included */ stops?: number[]; /** metres from, to, from, to .. where it runs below the ground */ under?: number[] }
/** open: the whole way; walk; board: at the stop, get in; ride; off: get out; arrive: at the sight */
export type TourPart = 'open' | 'walk' | 'board' | 'ride' | 'off' | 'arrive';
export interface TourPiece { part: TourPart; leg: number; /** film seconds */ f0: number; f1: number; /** metres in the leg */ m0: number; m1: number; /** seconds of the real trip */ t0: number; t1: number }
/** a place where something is to be done: start, get in, get out, arrive. n counts from 1; the start has none */
export interface TourMark { n: number; kind: 'start' | 'board' | 'off' | 'goal'; leg: number; /** film second at which it is reached */ f: number; x: number; y: number; z: number }
export interface TourFrame { f: number; part: TourPart; leg: number; /** 0..1 in this piece */ k: number; x: number; y: number; z: number; heading: number; /** metres done in the leg */ m: number; /** metres per film second */ speed: number; /** seconds since the real trip began */ trip: number; /** index into the stops of the ride: the next one */ stop?: number }
/** what the camera looks at, from how far, in which direction (heading) and how steeply (elevation) */
export interface TourView { x: number; y: number; z: number; dist: number; yaw: number; pitch: number }

const HZ = 10;
/** s with the whole way in the picture: the one map that answers everything at once */
export const OPENING = 3.2;
/** longest film, seconds */
export const LONGEST = 48;
/** shortest one: a walk round the corner is not rushed */
const SHORTEST = 20;
/** m: a walk that gets no scene of its own (across the square, from one platform to the other) */
const STEP = 60;
/** The distances of the film are those of a lens of 45 degrees whose whole height is free. The app sets them right for its own lens and panels. */
export const LENS = Math.tan(Math.PI / 8);

class Line {
  readonly cum: Float64Array; readonly length: number;
  constructor(readonly p: ArrayLike<number>) { const n = p.length / 3; this.cum = new Float64Array(Math.max(1, n)); for (let i = 1; i < n; i++) this.cum[i] = this.cum[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2], p[i * 3 + 2] - p[i * 3 - 1]); this.length = this.cum[Math.max(0, n - 1)]; }
  at(m: number, o: { x: number; y: number; z: number }) {
    const { p, cum } = this, n = p.length / 3; if (n < 2) { o.x = p[0] ?? 0; o.y = p[1] ?? 0; o.z = p[2] ?? 0; return o; } m = clamp(m, 0, this.length); let lo = 0, hi = n - 2; while (lo < hi) { const q = (lo + hi + 1) >> 1; if (cum[q] <= m) lo = q; else hi = q - 1; }
    const u = (m - cum[lo]) / Math.max(1e-6, cum[lo + 1] - cum[lo]), i = lo * 3; o.x = lerp(p[i], p[i + 3], u); o.y = lerp(p[i + 1], p[i + 4], u); o.z = lerp(p[i + 2], p[i + 5], u); return o;
  }
}

export interface TourGoal { x: number; y: number; z: number; /** metres of what stands there */ size?: number; tall?: number }
export class Tour {
  readonly pieces: TourPiece[] = []; readonly marks: TourMark[] = []; /** film seconds */ readonly length: number;
  private lines: Line[]; private a = { x: 0, y: 0, z: 0 }; private b = { x: 0, y: 0, z: 0 }; private views = new Map<number, Float32Array>(); /** direction from the start to the goal: it points upwards */ private ahead = 0;

  /** @param like the film of the same trip on worse lines: this one keeps its seconds */
  constructor(readonly route: RouteOption, readonly legs: TourLine[], readonly goal: TourGoal | null = null, like: Tour | null = null) {
    this.lines = legs.map((l) => new Line(l.pts)); const plan: [TourPart, number, number, number, number, number][] = [['open', 0, OPENING, 0, 0, 0]], put = (...p: (typeof plan)[0]) => plan.push(p), moving = (p: TourPart) => p === 'walk' || p === 'ride';
    legs.forEach((l, i) => {
      const L = this.lines[i].length, sec = route.legs[i]?.duration ?? L / 1.25, wait = Math.min(route.legs[i]?.wait ?? 0, sec), next = legs[i + 1]; if (l.kind === 'walk') return void put('walk', i, L < STEP ? 0.6 + L / 120 : clamp(2.4 + L / 80, 3, 8.5) + clamp((L - 500) / 260, 0, 11), 0, L, sec);
      put('board', i, 2, 0, 0, wait); put('ride', i, clamp(3.2 + L / 1100 + 0.3 * Math.max(0, (l.stops?.length ?? 2) - 1), 4, 10), 0, L, sec - wait); put('off', i, next && (next.kind === 'ride' || this.lines[i + 1].length < STEP) ? 0.8 : 1.2, L, L, 0);
    });
    const last = Math.max(0, legs.length - 1), end = this.lines[last]?.length ?? 0; put('arrive', last, 3.8, end, end, 0);
    if (like && like.pieces.length === plan.length && plan.every((p, i) => like.pieces[i].part === p[0] && like.pieces[i].leg === p[1])) plan.forEach((p, i) => (p[2] = like.pieces[i].f1 - like.pieces[i].f0));
    else { const move = plan.reduce((n, p) => n + (moving(p[0]) ? p[2] : 0), 0), rest = plan.reduce((n, p) => n + p[2], 0) - move, k = clamp(1, (SHORTEST - rest) / Math.max(1, move), Math.max(8, LONGEST - rest) / Math.max(1, move)); for (const p of plan) if (moving(p[0])) p[2] *= Math.min(k, 1.5); }
    let f = 0, t = 0; for (const [part, leg, dur, m0, m1, sec] of plan) { this.pieces.push({ part, leg, f0: f, f1: f + dur, m0, m1, t0: t, t1: t + sec }); f += dur; t += sec; } this.length = f; this.places();
  }
  private places() {
    let n = 0; const put = (kind: TourMark['kind'], leg: number, m: number, f: number) => { this.lines[leg]?.at(m, this.a); this.marks.push({ n: kind === 'start' ? 0 : ++n, kind, leg, f, x: this.a.x, y: this.a.y, z: this.a.z }); };
    if (!this.legs.length) return; put('start', 0, 0, this.pieces[0].f1); for (const p of this.pieces) { if (p.part === 'board') put('board', p.leg, 0, p.f0); if (p.part === 'off') put('off', p.leg, p.m1, p.f0); } const last = this.pieces[this.pieces.length - 1]; put('goal', last.leg, last.m1, last.f0); if (this.goal) { const g = this.marks[this.marks.length - 1]; g.x = this.goal.x; g.y = this.goal.y; g.z = this.goal.z; }
    const s = this.marks[0], e = this.marks[this.marks.length - 1]; if (Math.hypot(e.x - s.x, e.z - s.z) > 30) this.ahead = Math.atan2(e.x - s.x, -(e.z - s.z));
  }

  piece(f: number): TourPiece { const P = this.pieces; let i = 0; while (i < P.length - 1 && f >= P[i].f1) i++; return P[i]; }
  /** film second at which a leg begins (its first piece), for a tap on a step of the list */
  startOf(leg: number, part?: TourPart): number { return this.pieces.find((p) => p.leg === leg && p.part !== 'open' && (!part || p.part === part))?.f0 ?? 0; }
  /** film second at which the traveller is at this metre of a leg: where the film goes on after a look from close by */
  secondAt(leg: number, m: number): number { const p = this.pieces.find((q) => q.leg === leg && (q.part === 'walk' || q.part === 'ride')); if (!p) return 0; const k = p.m1 > p.m0 ? (m - p.m0) / (p.m1 - p.m0) : 0; if (k <= 0) return p.part === 'ride' ? this.startOf(leg, 'board') : p.f0; let a = 0, b = 1; for (let i = 0; i < 24; i++) { const c = (a + b) / 2; if (this.run(p, c) < k) a = c; else b = c; } return lerp(p.f0, p.f1, Math.min(b, 0.999)); }
  /** metre of a leg closest to a point */
  metreAt(leg: number, x: number, z: number): number { const l = this.lines[leg]; if (!l) return 0; let best = Infinity, m = 0; for (let i = 3; i < l.p.length; i += 3) { const ax = l.p[i - 3], az = l.p[i - 1], dx = l.p[i] - ax, dz = l.p[i + 2] - az, u = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1), d = Math.hypot(ax + dx * u - x, az + dz * u - z); if (d < best) { best = d; m = lerp(l.cum[i / 3 - 1], l.cum[i / 3], u); } } return m; }
  /** a point of a leg, also a little before its first and behind its last metre: a long vehicle stands there */
  point(leg: number, m: number, o: { x: number; y: number; z: number }) { const l = this.lines[leg]; if (!l) return o; const n = m < 0 ? m : m > l.length ? m - l.length : 0; l.at(m, o); if (!n) return o; const q = { x: 0, y: 0, z: 0 }, e = Math.min(8, l.length), a = l.at(n < 0 ? 0 : l.length - e, { x: 0, y: 0, z: 0 }), b = l.at(n < 0 ? e : l.length, q), d = Math.hypot(b.x - a.x, b.z - a.z) || 1; o.x += ((b.x - a.x) / d) * n; o.z += ((b.z - a.z) / d) * n; return o; }
  /** metres of a leg */
  long(leg: number) { return this.lines[leg]?.length ?? 0; }
  /** share of the way through a piece: soft at both ends, and on a ride a breath at every stop */
  private run(p: TourPiece, k: number): number {
    if (p.part === 'walk') { const r = Math.min(0.18, 0.7 / (p.f1 - p.f0)), v = 1 / (1 - r); return k < r ? (v * k * k) / (2 * r) : k > 1 - r ? 1 - (v * (1 - k) ** 2) / (2 * r) : v * (k - r / 2); }
    const S = this.legs[p.leg].stops, L = p.m1 - p.m0; if (p.part !== 'ride' || L < 1) return k; if (!S || S.length < 3 || S.length > 14) return smooth(k) * 0.6 + k * 0.4;
    const n = S.length - 1, w = (i: number) => Math.sqrt(Math.max(60, S[i + 1] - S[i])); let sum = 0; for (let i = 0; i < n; i++) sum += w(i); let u = k * sum; for (let i = 0; i < n; i++) { if (u <= w(i) || i === n - 1) { const q = clamp(u / w(i), 0, 1); return clamp((S[i] - S[0] + (S[i + 1] - S[i]) * lerp(q, smooth(q), 0.8)) / Math.max(1, S[n] - S[0]), 0, 1); } u -= w(i); } return 1;
  }
  /** For visitors who asked their device for less movement: the film as still pictures, the middle of every step; a long step in several. */
  still(f: number): number { const p = this.piece(f), d = p.f1 - p.f0; if (p.part === 'open') return p.f0; if (p.part !== 'walk' && p.part !== 'ride') return p.f1 - d * 0.05; const n = Math.max(1, Math.round(d / 4.5)), k = Math.min(n - 1, Math.floor(((f - p.f0) / d) * n)); return p.f0 + ((k + 0.5) / n) * d; }
  frame(f: number): TourFrame {
    f = clamp(f, 0, this.length); const p = this.piece(f), k = clamp((f - p.f0) / Math.max(1e-6, p.f1 - p.f0), 0, 1), m = p.m0 + (p.m1 - p.m0) * this.run(p, k), l = this.lines[p.leg], o = { f, part: p.part, leg: p.leg, k, x: 0, y: 0, z: 0, heading: this.ahead, m, speed: 0, trip: lerp(p.t0, p.t1, k), stop: undefined as number | undefined }; if (!l) return o;
    l.at(m, this.a); o.x = this.a.x; o.y = this.a.y; o.z = this.a.z; const span = clamp(l.length * 0.02, 1.5, 12); l.at(m - span, this.a); l.at(m + span, this.b); if (Math.hypot(this.b.x - this.a.x, this.b.z - this.a.z) > 0.05) o.heading = Math.atan2(this.b.x - this.a.x, -(this.b.z - this.a.z));
    if (p.part === 'walk' || p.part === 'ride') o.speed = ((p.m1 - p.m0) * (this.run(p, Math.min(1, k + 0.01)) - this.run(p, Math.max(0, k - 0.01)))) / ((Math.min(1, k + 0.01) - Math.max(0, k - 0.01)) * (p.f1 - p.f0)); const S = this.legs[p.leg].stops; if (S && (p.part === 'board' || p.part === 'ride')) { let i = 1; while (i < S.length - 1 && S[i] <= m + 1) i++; o.stop = i; } return o;
  }

  /** The camera of a film second. `aspect`: width / height of the part of the picture that no panel covers. */
  view(f: number, aspect: number): TourView {
    const u = clamp(aspect, 0.4, 3) * 5, a = Math.floor(u), k = u - a, p = this.shot(f, a / 5); if (k < 0.02) return p; const q = this.shot(f, (a + 1) / 5); return { x: lerp(p.x, q.x, k), y: lerp(p.y, q.y, k), z: lerp(p.z, q.z, k), dist: lerp(p.dist, q.dist, k), yaw: lerp(p.yaw, q.yaw, k), pitch: lerp(p.pitch, q.pitch, k) };
  }
  private shot(f: number, aspect: number): TourView {
    const key = Math.round(aspect * 5); let V = this.views.get(key); if (!V) { if (this.views.size > 7) this.views.clear(); this.views.set(key, (V = this.shoot(aspect))); } const n = V.length / 6 - 1, u = clamp(f * HZ, 0, n), i = Math.min(n - 1, Math.floor(u)), k = u - i, W = V, g = (j: number) => lerp(W[i * 6 + j], W[i * 6 + 6 + j], k); return { x: g(0), y: g(1), z: g(2), dist: g(3), yaw: g(4), pitch: g(5) };
  }
  /** the whole way from above, the goal at the top */
  whole(aspect: number): TourView {
    const c = Math.cos(this.ahead), s = Math.sin(this.ahead), P: number[] = []; let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9, y = 0, n = 0; const add = (x: number, h: number, z: number) => { const u = x * c + z * s, v = x * s - z * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); y += h; n++; P.push(x, h, z); };
    for (const l of this.legs) { const N = l.pts.length / 3, by = Math.max(1, Math.floor(N / 120)); for (let i = 0; i < N; i += by) add(l.pts[i * 3], l.pts[i * 3 + 1], l.pts[i * 3 + 2]); } for (const m of this.marks) add(m.x, m.y, m.z); if (this.goal) add(this.goal.x, this.goal.y + Math.min(this.goal.tall ?? 0, 115), this.goal.z); if (!n) return { x: 0, y: 0, z: 0, dist: 400, yaw: 0, pitch: 1.05 };
    const u = (u0 + u1) / 2, v = (v0 + v1) / 2, o: TourView = { x: u * c + v * s, y: y / n, z: u * s - v * c, dist: 0, yaw: this.ahead, pitch: 1.08 }; o.dist = 320; for (let i = 0; i < P.length; i += 3) o.dist = Math.max(o.dist, reach(o, P[i], P[i + 1], P[i + 2], aspect, 0.74)); o.dist = Math.min(o.dist, 30000); return o;
  }
  /**
   * Every tenth of a second: aim and distance so that the next seconds of the way are in the picture, then smoothed over time, so that nothing ever jerks.
   * The direction stays the same all the way, as on a map in the hand. Only at the end the camera turns to the side from which one comes to the sight.
   */
  private shoot(aspect: number): Float32Array {
    const n = Math.max(2, Math.ceil(this.length * HZ) + 1), raw = new Float64Array(n * 6), W = this.whole(aspect), end = this.pieces[this.pieces.length - 1], g = this.goal, tall = Math.min(g?.tall ?? 12, 330), big = Math.max(Math.min(g?.size ?? 40, 420) * 1.4, tall * 1.6), e = this.frame(this.length), off = g ? Math.hypot(g.x - e.x, g.z - e.z) : 0, turn = off > 12 && off < 900 ? clamp(angleDelta(this.ahead, Math.atan2(g!.x - e.x, -(g!.z - e.z))), -1.5, 1.5) : 0, way = turn < 0 ? -1 : 1, v: TourView = { x: 0, y: 0, z: 0, dist: 0, yaw: 0, pitch: 0 };
    for (let i = 0; i < n; i++) {
      const f = i / HZ, q = this.frame(f), o = i * 6, p = this.piece(f), L = this.lines[q.leg]?.length ?? 0; v.yaw = this.ahead; v.y = q.y;
      if (q.part === 'open') Object.assign(v, W);
      else if (q.part === 'arrive') { const u = (f - end.f0) / (end.f1 - end.f0); v.pitch = 0.64; v.yaw = this.ahead + turn + way * (u - 0.5) * 0.24; v.x = e.x; v.z = e.z; v.dist = clamp(big + 90, 190, 900); if (g) { v.x = lerp(e.x, g.x, 0.7); v.z = lerp(e.z, g.z, 0.7); v.y = g.y + tall * 0.42; v.dist = Math.max(v.dist, reach(v, e.x, e.y, e.z, aspect, 0.66), reach(v, g.x, g.y + tall, g.z, aspect, 0.7), reach(v, g.x, g.y, g.z, aspect, 0.66)); } }
      else {
        // on foot all that is left up to the next thing to do, unless it is far; on a ride the next moments
        const near = q.part === 'walk' && L - q.m < 520, T = near ? Math.max(0, p.f1 - f) + 0.2 : q.part === 'walk' ? 3.6 : q.part === 'board' ? 2.6 : 1.9, N = 6, pts: number[] = []; let fx = q.x, fz = q.z, far = 0; for (let k = 1; k <= N; k++) { const a = this.frame(Math.min(this.length, f + (T * k) / N)); pts.push(a.x, a.y, a.z); const d = Math.hypot(a.x - q.x, a.z - q.z); if (d > far) { far = d; fx = a.x; fz = a.z; } }
        v.x = lerp(q.x, fx, 0.42); v.z = lerp(q.z, fz, 0.42); v.dist = q.part === 'walk' ? 260 : 330; v.pitch = 0.94; v.dist = Math.max(v.dist, reach(v, q.x, q.y, q.z, aspect, 0.6)); for (let k = 0; k < pts.length; k += 3) v.dist = Math.max(v.dist, reach(v, pts[k], pts[k + 1], pts[k + 2], aspect, 0.6)); v.dist = Math.min(v.dist, 6500, Math.max(500, W.dist)); v.pitch += clamp((v.dist - 500) / 5000, 0, 0.16);
      }
      raw[o] = v.x; raw[o + 1] = v.y; raw[o + 2] = v.z; raw[o + 3] = v.dist; raw[o + 4] = v.yaw; raw[o + 5] = v.pitch;
    }
    const out = new Float32Array(n * 6), S = [0.6, 0.9, 0.6, 1, 1.35, 1]; for (let j = 0; j < 6; j++) { const r = Math.ceil(S[j] * HZ * 2.4), s = S[j] * HZ, log = j === 3, w: number[] = []; let sum = 0; for (let q = -r; q <= r; q++) { const k = Math.exp(-(q * q) / (2 * s * s)); w.push(k); sum += k; } for (let i = 0; i < n; i++) { let a = 0; for (let q = -r; q <= r; q++) { const x = raw[clamp(i + q, 0, n - 1) * 6 + j]; a += (log ? Math.log(x) : x) * w[q + r]; } out[i * 6 + j] = log ? Math.exp(a / sum) : a / sum; } }
    // farther away where the traveller would otherwise leave the picture, and that softly as well
    const need = new Float64Array(n); for (let i = 0; i < n; i++) { v.x = out[i * 6]; v.y = out[i * 6 + 1]; v.z = out[i * 6 + 2]; v.yaw = out[i * 6 + 4]; v.pitch = out[i * 6 + 5]; const q = this.frame(i / HZ); need[i] = Math.log(Math.max(out[i * 6 + 3], reach(v, q.x, q.y, q.z, aspect, 0.72))); }
    const R = 9; for (let i = 0; i < n; i++) { let a = 0, w = 0; for (let q = -R; q <= R; q++) { let top = -Infinity; for (let j = -4; j <= 4; j++) top = Math.max(top, need[clamp(i + q + j, 0, n - 1)]); const k = Math.exp(-(q * q) / 40); a += top * k; w += k; } out[i * 6 + 3] = Math.exp(a / w); }
    return out;
  }
}

/** where a point lies as seen by the camera: forward of the aim, to the side, upwards */
const seen = (v: TourView, x: number, y: number, z: number) => { const c = Math.cos(v.pitch), n = Math.sin(v.pitch), dx = x - v.x, dy = y - v.y, dz = z - v.z, along = dx * Math.sin(v.yaw) - dz * Math.cos(v.yaw); return { deep: along * c - dy * n, side: Math.abs(dx * Math.cos(v.yaw) + dz * Math.sin(v.yaw)), up: Math.abs(along * n + dy * c) }; };
/** distance from which a point lies `part` of the way from the middle to the edge of the picture */
function reach(v: TourView, x: number, y: number, z: number, aspect: number, part: number): number { const s = seen(v, x, y, z); return Math.max(s.side / (part * LENS * aspect), s.up / (part * LENS)) - s.deep; }
/** how far from the middle of the picture a point lies: 0 in the middle, 1 at the edge, more outside */
export function inPicture(v: TourView, x: number, y: number, z: number, aspect: number): number { const s = seen(v, x, y, z), d = v.dist + s.deep; return d < 1 ? 9 : Math.max(s.side / (d * LENS * aspect), s.up / (d * LENS)); }
