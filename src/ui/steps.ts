/** The trip as a few steps on one line: to the stop, wait, ride, change, walk, arrive. Pure functions, so they can be tested. */
import type { Leg, Mode } from '../contracts';
import type { Tour, TourPart } from '../tour/tour';
import { haltOf, type TextKey } from './i18n';
import type { IconName } from './icons';

export interface Step { key: TextKey; icon: IconName; /** seconds */ t0: number; t1: number; leg: number; ride?: { line: string | undefined; mode: Mode } }
/** a wait or a walk shorter than this is not worth a step of its own */
const SHORT = 8;

export function stepsOf(legs: readonly Leg[], duration: number): Step[] {
  const out: Step[] = [], end = legs.length ? legs[legs.length - 1].t0 + legs[legs.length - 1].duration : 0, last = Math.max(end, duration);
  legs.forEach((l, k) => {
    const t0 = l.t0, t1 = legs[k + 1]?.t0 ?? end, next = legs[k + 1];
    if (l.kind === 'walk') { const change = legs[k - 1]?.kind === 'ride' && next?.kind === 'ride' && next.mode !== 'taxi'; out.push({ key: change ? 'sChange' : next?.kind === 'ride' && next.mode !== 'taxi' ? ({ stop: 'sToStop', station: 'sToStation', rail: 'sToStation', pier: 'sToPier' } as const)[haltOf(next.mode)] : 'sWalk', icon: change ? 'transfer' : 'walk', t0, t1, leg: k }); return; }
    const mode = l.mode ?? 'bus', wait = Math.min(l.wait ?? 0, t1 - t0), cut = wait >= SHORT ? t0 + wait : t0; if (cut > t0) out.push({ key: 'sWait', icon: 'clock', t0, t1: cut, leg: k }); out.push({ key: 'sRide', icon: mode, t0: cut, t1, leg: k, ride: { line: l.line, mode } });
  });
  for (let i = out.length - 2; i > 0; i--) { const s = out[i]; if (s.key === 'sChange' && s.t1 - s.t0 < SHORT) { out[i + 1].t0 = s.t0; out.splice(i, 1); } } // from one platform to the next
  out.push({ key: 'sArrive', icon: 'arrive', t0: end, t1: last, leg: Math.max(0, legs.length - 1) }); return out;
}

/** time <-> place on a bar of steps: every step gets its smallest width and a share of the rest */
export class Bar<S extends { t0: number; t1: number }> {
  /** left edge and width of every step in pixels; the gap behind a step belongs to it */
  readonly box: { x: number; w: number }[] = [];
  constructor(readonly steps: readonly S[], readonly width: number, readonly gap: number, least: (s: S) => number, share: (s: S) => number) {
    const min = steps.map(least), all = min.reduce((a, b) => a + b, 0), k = Math.min(1, (width * 0.86) / Math.max(1, all)) /* a trip of many parts on a small phone */, w = steps.map(share), sum = w.reduce((a, b) => a + b, 0) || 1, room = Math.max(0, width - all * k); let x = 0;
    w.forEach((v, i) => { const q = min[i] * k + (v / sum) * room; this.box.push({ x, w: q }); x += q; });
  }
  /** which step, and how much of it is done */
  at(t: number): { i: number; k: number } { const S = this.steps; let i = 0; while (i < S.length - 1 && t >= S[i + 1].t0) i++; const s = S[i]; return { i, k: s.t1 > s.t0 ? Math.max(0, Math.min(1, (t - s.t0) / (s.t1 - s.t0))) : 1 }; }
  toX(t: number): number { const { i, k } = this.at(t), b = this.box[i]; return b.x + k * Math.max(1, b.w - this.gap); }
  toT(x: number): number { let i = 0; while (i < this.box.length - 1 && x >= this.box[i + 1].x) i++; const b = this.box[i], s = this.steps[i]; return s.t0 + Math.max(0, Math.min(1, (x - b.x) / Math.max(1, b.w - this.gap))) * (s.t1 - s.t0); }
}
/** The bar of the walk through the streets. Long steps are wider, but far less than in proportion: every step wants to be read. */
export class Scale extends Bar<Step> {
  constructor(steps: readonly Step[], width: number, gap = 6) { const min = Math.min(26, width / Math.max(1, steps.length) / 1.4); super(steps, width, gap, () => min, (s) => (s.key === 'sArrive' ? 5 : Math.sqrt(Math.max(9, s.t1 - s.t0)))); }
}

/** a part of the film from above; t0, t1 are film seconds */
export interface FilmStep { part: Exclude<TourPart, 'open'>; leg: number; t0: number; t1: number; /** the number of its pin on the map, 0 = none */ n: number }
/** a walk of so few metres between two vehicles is told by getting out and in */
const HOP = 25;
export function filmSteps(T: Pick<Tour, 'pieces' | 'marks' | 'route'>): FilmStep[] {
  const out: FilmStep[] = [], P = T.pieces, L = T.route.legs; let from: number | null = null;
  P.forEach((p, i) => {
    if (p.part === 'open' || (p.part === 'walk' && P[i - 1]?.part === 'off' && P[i + 1]?.part === 'board' && (L[p.leg]?.distance ?? 0) < HOP)) { from ??= p.f0; return; }
    const kind = p.part === 'arrive' ? 'goal' : p.part; out.push({ part: p.part, leg: p.leg, t0: from ?? p.f0, t1: p.f1, n: T.marks.find((m) => m.kind === kind && (kind === 'goal' || m.leg === p.leg))?.n ?? 0 }); from = null;
  });
  return out;
}
/** Widths by film time; a place with a number is as wide as its pin, a ride has room for the name of its line. */
export class FilmBar extends Bar<FilmStep> {
  constructor(steps: readonly FilmStep[], width: number) { super(steps, width, 4, (s) => (s.part === 'ride' ? 34 : s.part === 'walk' ? 20 : 26), (s) => (s.part === 'ride' || s.part === 'walk' ? s.t1 - s.t0 : 0.01)); }
}
