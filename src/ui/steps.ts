/** The trip as a few steps on one line: to the stop, wait, ride, change, walk, arrive. Pure functions, so they can be tested. */
import type { Leg, Mode } from '../contracts';
import type { TextKey } from './i18n';
import type { IconName } from './icons';

export interface Step { key: TextKey; icon: IconName; /** seconds */ t0: number; t1: number; leg: number; ride?: { line: string | undefined; mode: Mode } }
/** a wait or a walk shorter than this is not worth a step of its own */
const SHORT = 8;

export function stepsOf(legs: readonly Leg[], duration: number): Step[] {
  const out: Step[] = [], end = legs.length ? legs[legs.length - 1].t0 + legs[legs.length - 1].duration : 0, last = Math.max(end, duration);
  legs.forEach((l, k) => {
    const t0 = l.t0, t1 = legs[k + 1]?.t0 ?? end, next = legs[k + 1];
    if (l.kind === 'walk') { const change = legs[k - 1]?.kind === 'ride' && next?.kind === 'ride' && next.mode !== 'taxi'; out.push({ key: change ? 'sChange' : next?.kind === 'ride' && next.mode !== 'taxi' ? 'sToStop' : 'sWalk', icon: change ? 'transfer' : 'walk', t0, t1, leg: k }); return; }
    const mode = l.mode ?? 'bus', wait = Math.min(l.wait ?? 0, t1 - t0), cut = wait >= SHORT ? t0 + wait : t0; if (cut > t0) out.push({ key: 'sWait', icon: 'clock', t0, t1: cut, leg: k }); out.push({ key: 'sRide', icon: mode, t0: cut, t1, leg: k, ride: { line: l.line, mode } });
  });
  for (let i = out.length - 2; i > 0; i--) { const s = out[i]; if (s.key === 'sChange' && s.t1 - s.t0 < SHORT) { out[i + 1].t0 = s.t0; out.splice(i, 1); } } // from one platform to the next
  out.push({ key: 'sArrive', icon: 'arrive', t0: end, t1: last, leg: Math.max(0, legs.length - 1) }); return out;
}

/** time <-> place on the bar. Long steps are wider, but far less than in proportion: every step wants to be read. */
export class Scale {
  /** left edge and width of every step in pixels; the gap behind a step belongs to it */
  readonly box: { x: number; w: number }[] = [];
  constructor(readonly steps: readonly Step[], readonly width: number, readonly gap = 6) {
    const min = Math.min(26, width / Math.max(1, steps.length) / 1.4), w = steps.map((s) => (s.key === 'sArrive' ? 5 : Math.sqrt(Math.max(9, s.t1 - s.t0)))), sum = w.reduce((a, b) => a + b, 0) || 1, room = width - min * steps.length; let x = 0;
    for (const v of w) { const q = min + (v / sum) * room; this.box.push({ x, w: q }); x += q; }
  }
  /** which step, and how much of it is done */
  at(t: number): { i: number; k: number } { const S = this.steps; let i = 0; while (i < S.length - 1 && t >= S[i + 1].t0) i++; const s = S[i]; return { i, k: s.t1 > s.t0 ? Math.max(0, Math.min(1, (t - s.t0) / (s.t1 - s.t0))) : 1 }; }
  toX(t: number): number { const { i, k } = this.at(t), b = this.box[i]; return b.x + k * Math.max(1, b.w - this.gap); }
  toT(x: number): number { let i = 0; while (i < this.box.length - 1 && x >= this.box[i + 1].x) i++; const b = this.box[i], s = this.steps[i]; return s.t0 + Math.max(0, Math.min(1, (x - b.x) / Math.max(1, b.w - this.gap))) * (s.t1 - s.t0); }
}
