/**
 * The way as a short film from above: about half a minute from door to door, however long the trip is.
 * Pure geometry on the lines that are drawn on the map, so it can start the moment a route is known: no exact timetable,
 * no vehicle interiors, no stations. The walk through the streets (journey/timeline.ts) is a different thing.
 */
import type { Mode, RouteOption } from '../contracts';
import { angleDelta, clamp, lerp, smooth } from '../core/math';

/** one leg as it is drawn: xyz.. on or above the ground, also where the train runs below it */
export interface TourLine { pts: ArrayLike<number>; kind: 'walk' | 'ride'; mode?: Mode; /** metres along pts of the stops on the way, first and last included */ stops?: number[] }
/** open: the whole way; walk; board: at the stop, get in; ride; off: get out; arrive: at the sight */
export type TourPart = 'open' | 'walk' | 'board' | 'ride' | 'off' | 'arrive';
export interface TourPiece { part: TourPart; leg: number; /** film seconds */ f0: number; f1: number; /** metres in the leg */ m0: number; m1: number; /** seconds of the real trip */ t0: number; t1: number }
/** a place where something is to be done: start, get in, get out, arrive. n counts from 1; the start has none */
export interface TourMark { n: number; kind: 'start' | 'board' | 'off' | 'goal'; leg: number; /** film second at which it is reached */ f: number; x: number; y: number; z: number }
export interface TourFrame { f: number; part: TourPart; leg: number; /** 0..1 in this piece */ k: number; x: number; y: number; z: number; heading: number; /** metres done in the leg */ m: number; /** metres per film second */ speed: number; /** seconds since the real trip began */ trip: number; /** index into the stops of the ride: the next one */ stop?: number }
/** what the camera looks at, from how far, in which direction (heading) and how steeply (elevation) */
export interface TourView { x: number; y: number; z: number; dist: number; yaw: number; pitch: number }

const HZ = 10, REST = 0.9;
/** longest film, seconds */
export const LONGEST = 48;

class Line {
  readonly cum: Float64Array; readonly length: number;
  constructor(readonly p: ArrayLike<number>) { const n = p.length / 3; this.cum = new Float64Array(Math.max(1, n)); for (let i = 1; i < n; i++) this.cum[i] = this.cum[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2], p[i * 3 + 2] - p[i * 3 - 1]); this.length = this.cum[Math.max(0, n - 1)]; }
  at(m: number, o: { x: number; y: number; z: number }) {
    const { p, cum } = this, n = p.length / 3; if (n < 2) { o.x = p[0] ?? 0; o.y = p[1] ?? 0; o.z = p[2] ?? 0; return o; } m = clamp(m, 0, this.length); let lo = 0, hi = n - 2; while (lo < hi) { const q = (lo + hi + 1) >> 1; if (cum[q] <= m) lo = q; else hi = q - 1; }
    const u = (m - cum[lo]) / Math.max(1e-6, cum[lo + 1] - cum[lo]), i = lo * 3; o.x = lerp(p[i], p[i + 3], u); o.y = lerp(p[i + 1], p[i + 4], u); o.z = lerp(p[i + 2], p[i + 5], u); return o;
  }
}

export class Tour {
  readonly pieces: TourPiece[] = []; readonly marks: TourMark[] = []; /** film seconds */ readonly length: number;
  private lines: Line[]; private a = { x: 0, y: 0, z: 0 }; private b = { x: 0, y: 0, z: 0 }; private views = new Map<number, Float32Array>(); /** middle and size of the whole way */ private box = { x: 0, y: 0, z: 0, w: 0, h: 0 }; private ahead = 0;

  constructor(readonly route: RouteOption, readonly legs: TourLine[], private goal: { x: number; y: number; z: number; /** metres of what stands there */ size?: number; tall?: number } | null = null) {
    this.lines = legs.map((l) => new Line(l.pts)); let f = 0, t = 0; const put = (part: TourPart, leg: number, dur: number, m0: number, m1: number, sec: number) => { this.pieces.push({ part, leg, f0: f, f1: f + dur, m0, m1, t0: t, t1: t + sec }); f += dur; t += sec; };
    const move = legs.map((l, i) => { const L = this.lines[i].length; return l.kind === 'walk' ? clamp(1.6 + L / 70, 1.2, 8) : clamp(2.2 + L / 900 + 0.35 * Math.max(0, (l.stops?.length ?? 2) - 1), 3, 9.5); }), fixed = 1.8 + 3.4 + legs.reduce((n, l) => n + (l.kind === 'ride' ? 2.8 : 0), 0), sum = move.reduce((n, v) => n + v, 0), k = Math.min(1, Math.max(8, LONGEST - fixed) / Math.max(1, sum));
    put('open', 0, 1.8, 0, 0, 0);
    legs.forEach((l, i) => {
      const L = this.lines[i].length, sec = route.legs[i]?.duration ?? L / 1.25, wait = route.legs[i]?.wait ?? 0;
      if (l.kind === 'walk') put('walk', i, move[i] * k, 0, L, sec); else { put('board', i, 1.9, 0, 0, Math.min(wait, sec)); put('ride', i, move[i] * k, 0, L, Math.max(0, sec - wait)); put('off', i, REST, L, L, 0); }
    });
    put('arrive', Math.max(0, legs.length - 1), 3.4, this.lines[this.lines.length - 1]?.length ?? 0, this.lines[this.lines.length - 1]?.length ?? 0, 0); this.length = f; this.places(); this.measure();
  }
  private places() {
    let n = 0; const put = (kind: TourMark['kind'], leg: number, m: number, f: number) => { this.lines[leg]?.at(m, this.a); this.marks.push({ n: kind === 'start' ? 0 : ++n, kind, leg, f, x: this.a.x, y: this.a.y, z: this.a.z }); };
    if (!this.legs.length) return; put('start', 0, 0, this.pieces[0].f1); for (const p of this.pieces) { if (p.part === 'board') put('board', p.leg, 0, p.f0); if (p.part === 'off') put('off', p.leg, p.m1, p.f0); } const last = this.pieces[this.pieces.length - 1]; put('goal', last.leg, last.m1, last.f0); if (this.goal) { const g = this.marks[this.marks.length - 1]; g.x = this.goal.x; g.y = this.goal.y; g.z = this.goal.z; }
  }
  private measure() { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y = 0, n = 0; const add = (x: number, z: number) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }; for (const l of this.legs) for (let i = 0; i < l.pts.length; i += 3) { add(l.pts[i], l.pts[i + 2]); y += l.pts[i + 1]; n++; } if (this.goal) add(this.goal.x, this.goal.z); if (!n) return; const s = this.marks[0], e = this.marks[this.marks.length - 1]; this.ahead = Math.hypot(e.x - s.x, e.z - s.z) > 30 ? Math.atan2(e.x - s.x, -(e.z - s.z)) : 0; this.box = { x: (x0 + x1) / 2, y: y / n, z: (z0 + z1) / 2, w: x1 - x0, h: z1 - z0 }; }

  piece(f: number): TourPiece { const P = this.pieces; let i = 0; while (i < P.length - 1 && f >= P[i].f1) i++; return P[i]; }
  /** film second at which a leg begins (its first piece), for a tap on a step of the list */
  startOf(leg: number, part?: TourPart): number { return this.pieces.find((p) => p.leg === leg && p.part !== 'open' && (!part || p.part === part))?.f0 ?? 0; }
  /** share of the way through a piece: soft at both ends, and on a ride a breath at every stop */
  private run(p: TourPiece, k: number): number {
    if (p.part === 'walk') { const r = Math.min(0.18, 0.7 / (p.f1 - p.f0)), v = 1 / (1 - r); return k < r ? (v * k * k) / (2 * r) : k > 1 - r ? 1 - (v * (1 - k) ** 2) / (2 * r) : v * (k - r / 2); }
    const S = this.legs[p.leg].stops, L = p.m1 - p.m0; if (p.part !== 'ride' || L < 1) return k; if (!S || S.length < 3 || S.length > 14) return smooth(k) * 0.6 + k * 0.4;
    const n = S.length - 1, w = (i: number) => Math.sqrt(Math.max(60, S[i + 1] - S[i])); let sum = 0; for (let i = 0; i < n; i++) sum += w(i); let u = k * sum; for (let i = 0; i < n; i++) { if (u <= w(i) || i === n - 1) { const q = clamp(u / w(i), 0, 1); return clamp((S[i] - S[0] + (S[i + 1] - S[i]) * lerp(q, smooth(q), 0.8)) / Math.max(1, S[n] - S[0]), 0, 1); } u -= w(i); } return 1;
  }
  frame(f: number): TourFrame {
    f = clamp(f, 0, this.length); const p = this.piece(f), k = clamp((f - p.f0) / Math.max(1e-6, p.f1 - p.f0), 0, 1), m = p.m0 + (p.m1 - p.m0) * this.run(p, k), l = this.lines[p.leg], o = { f, part: p.part, leg: p.leg, k, x: 0, y: 0, z: 0, heading: this.ahead, m, speed: 0, trip: lerp(p.t0, p.t1, k), stop: undefined as number | undefined }; if (!l) return o;
    l.at(m, this.a); o.x = this.a.x; o.y = this.a.y; o.z = this.a.z; const span = clamp(l.length * 0.02, 1.5, 12); l.at(m - span, this.a); l.at(m + span, this.b); if (Math.hypot(this.b.x - this.a.x, this.b.z - this.a.z) > 0.05) o.heading = Math.atan2(this.b.x - this.a.x, -(this.b.z - this.a.z));
    if (p.part === 'walk' || p.part === 'ride') o.speed = ((p.m1 - p.m0) * (this.run(p, Math.min(1, k + 0.01)) - this.run(p, Math.max(0, k - 0.01)))) / ((Math.min(1, k + 0.01) - Math.max(0, k - 0.01)) * (p.f1 - p.f0)); const S = this.legs[p.leg].stops; if (S && (p.part === 'board' || p.part === 'ride')) { let i = 1; while (i < S.length - 1 && S[i] <= m + 1) i++; o.stop = i; } return o;
  }

  /** The camera of a film second. `aspect`: width / height of the part of the picture that no panel covers. */
  view(f: number, aspect: number): TourView {
    const key = Math.round(clamp(aspect, 0.4, 3) * 10); let V = this.views.get(key); if (!V) this.views.set(key, (V = this.shoot(key / 10))); const n = V.length / 6 - 1, u = clamp(f * HZ, 0, n), i = Math.min(n - 1, Math.floor(u)), k = u - i, g = (j: number) => lerp(V[i * 6 + j], V[i * 6 + 6 + j], k); return { x: g(0), y: g(1), z: g(2), dist: g(3), yaw: g(4), pitch: g(5) };
  }
  /** the whole way from above, north where the trip points upwards */
  whole(aspect: number): TourView { const { box } = this, c = Math.abs(Math.cos(this.ahead)), s = Math.abs(Math.sin(this.ahead)), w = box.w * c + box.h * s, h = box.w * s + box.h * c; return { x: box.x, y: box.y, z: box.z, dist: clamp(Math.max(w / Math.max(0.4, aspect), h * 0.95) * 1.75 + 130, 320, 16000), yaw: this.ahead, pitch: 1.05 }; }
  /** every tenth of a second: aim, distance and direction as the moment wants them, then smoothed over time, so that nothing ever jerks */
  private shoot(aspect: number): Float32Array {
    const n = Math.max(2, Math.ceil(this.length * HZ) + 1), raw = new Float64Array(n * 6), W = this.whole(aspect), slim = aspect < 1 ? 1.25 : 1, end = this.pieces[this.pieces.length - 1], g = this.goal, big = Math.max(g?.size ?? 40, (g?.tall ?? 12) * 1.4); let yaw = this.ahead;
    for (let i = 0; i < n; i++) {
      const f = i / HZ, q = this.frame(f), e = this.frame(Math.min(this.length, f + 1.2)), far = this.frame(Math.min(this.length, f + 4)), o = i * 6, d = Math.hypot(far.x - q.x, far.z - q.z), dir = d > 12 ? Math.atan2(far.x - q.x, -(far.z - q.z)) : yaw; yaw = d > 12 ? this.ahead + clamp(angleDelta(this.ahead, dir), -1.1, 1.1) * 0.6 : yaw;
      raw[o] = lerp(q.x, e.x, 0.45); raw[o + 1] = q.y; raw[o + 2] = lerp(q.z, e.z, 0.45); raw[o + 3] = clamp(210 + q.speed * 3.4, 240, 3200) * slim; raw[o + 4] = yaw; raw[o + 5] = 0.92 + clamp((raw[o + 3] - 500) / 4000, 0, 0.25);
      if (q.part === 'open') { raw[o] = W.x; raw[o + 1] = W.y; raw[o + 2] = W.z; raw[o + 3] = W.dist; raw[o + 4] = W.yaw; raw[o + 5] = W.pitch; }
      if (q.part === 'arrive') { const u = (f - end.f0) / (end.f1 - end.f0); if (g) { raw[o] = lerp(q.x, g.x, 0.75); raw[o + 2] = lerp(q.z, g.z, 0.75); raw[o + 1] = g.y; } raw[o + 3] = clamp(big * 2.6 + 70, 170, 900) * slim; raw[o + 4] = yaw + u * 0.5; raw[o + 5] = 0.62; }
    }
    const out = new Float32Array(n * 6), S = [0.55, 0.8, 0.55, 1.05, 1.3, 0.9]; for (let j = 0; j < 6; j++) { const r = Math.ceil(S[j] * HZ * 2.2), s = S[j] * HZ, log = j === 3; for (let i = 0; i < n; i++) { let a = 0, w = 0; for (let q = -r; q <= r; q++) { const v = raw[clamp(i + q, 0, n - 1) * 6 + j], e = Math.exp(-(q * q) / (2 * s * s)); a += (log ? Math.log(v) : v) * e; w += e; } out[i * 6 + j] = log ? Math.exp(a / w) : a / w; } }
    // farther away where the traveller would otherwise leave the picture, and that softly as well
    const need = new Float64Array(n), p: TourView = { x: 0, y: 0, z: 0, dist: 0, yaw: 0, pitch: 0 }; for (let i = 0; i < n; i++) { p.x = out[i * 6]; p.y = out[i * 6 + 1]; p.z = out[i * 6 + 2]; p.dist = out[i * 6 + 3]; p.yaw = out[i * 6 + 4]; p.pitch = out[i * 6 + 5]; const q = this.frame(i / HZ); for (let k = 0; k < 60 && inPicture(p, q.x, q.y, q.z, aspect) > 0.72; k++) p.dist *= 1.05; need[i] = Math.log(p.dist); }
    const R = 9; for (let i = 0; i < n; i++) { let a = 0, w = 0; for (let q = -R; q <= R; q++) { let top = -Infinity; for (let j = -4; j <= 4; j++) top = Math.max(top, need[clamp(i + q + j, 0, n - 1)]); const e = Math.exp(-(q * q) / 40); a += top * e; w += e; } out[i * 6 + 3] = Math.exp(a / w); }
    return out;
  }
}

/** how far from the middle of the picture a point lies: 0 in the middle, 1 at the edge, more outside */
export function inPicture(v: TourView, x: number, y: number, z: number, aspect: number): number {
  const half = Math.tan(((aspect < 0.8 ? 56 : 45) * Math.PI) / 360), c = Math.cos(v.pitch), n = Math.sin(v.pitch), dx = x - v.x, dy = y - v.y, dz = z - v.z, along = dx * Math.sin(v.yaw) - dz * Math.cos(v.yaw), across = dx * Math.cos(v.yaw) + dz * Math.sin(v.yaw), depth = v.dist + along * c - dy * n;
  return depth < 1 ? 9 : Math.max(Math.abs(across) / (depth * half * aspect), Math.abs(along * n + dy * c) / (depth * half));
}
