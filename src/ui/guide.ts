/** The sentence at the top of the journey: what to do now, where, and how far. Pure function of the playback state. */
import type { Leg, Mode, WalkStep } from '../contracts';
import type { Playback } from './api';
import { headOf, legEnd, lineOf, stopName, type Ctx } from './ctx';
import { turnIcon, type IconName } from './icons';
import { TURN_KEY } from './strip';

export interface Guide {
  /** changes when the visitor has to do something new: read out by screen readers */ id: string;
  icon: IconName; title: string; sub: string; subDir?: 'auto'; count: string; unit: string; note: string;
  tone: 'walk' | 'ride' | 'alert' | 'arrive'; ride: { line: string | undefined; mode: Mode } | null;
}
const FAR = 220;
export const walked = (p: Playback, l: Leg) => p.frame.legS ?? Math.max(0, l.distance - p.frame.remain);

export function guideFor(c: Ctx, p: Playback): Guide {
  const { i } = c, f = p.frame, legs = p.route.legs, l = legs[f.leg], next = legs[f.leg + 1];
  const g: Guide = { id: `${f.leg}`, icon: 'straight', title: '', sub: '', count: '', unit: '', note: '', tone: 'walk', ride: null }; if (!l) return g;
  if (f.phase === 'arrive') return { ...g, id: 'arrive', icon: 'arrive', title: i.t('goArrive'), sub: legEnd(c, l.to), tone: 'arrive' };
  if (l.kind === 'walk') {
    const d = walked(p, l), steps = l.steps ?? [], now = steps.filter((s) => s.at <= d + 0.5), street = [...now].reverse().find((s) => s.street)?.street ?? '', step: WalkStep | undefined = steps.find((s) => s.at > d + 0.5 && s.turn !== 'start'), last = now[now.length - 1];
    if (f.phase === 'crossing') return { ...g, id: `${f.leg}x${last?.at ?? 0}`, icon: 'cross', title: i.t('goCross'), sub: street, subDir: 'auto' };
    if (f.phase === 'stairs' && last && (last.turn === 'stairsUp' || last.turn === 'stairsDown')) return { ...g, id: `${f.leg}s${last.at}`, icon: turnIcon(last.turn), title: i.t(TURN_KEY[last.turn]), sub: street, subDir: 'auto', count: i.dist(Math.max(1, last.length - (d - last.at))) };
    if (!step || step.turn === 'arrive') { const toStop = next?.kind === 'ride' && next.mode !== 'taxi'; return { ...g, id: `${f.leg}e`, icon: toStop ? next.mode! : f.remain < 40 ? 'arrive' : 'straight', title: toStop ? i.t('goStop') : i.t('goStraight'), sub: legEnd(c, l.to), subDir: 'auto', count: i.dist(Math.max(1, f.remain)) }; }
    const gap = step.at - d; if (gap > FAR) return { ...g, id: `${f.leg}f${step.at}`, title: i.t('goStraight'), sub: street, subDir: 'auto', count: i.dist(gap) };
    return { ...g, id: `${f.leg}t${step.at}`, icon: turnIcon(step.turn), title: i.t(TURN_KEY[step.turn]), sub: step.street ?? street, subDir: 'auto', count: i.dist(Math.max(1, gap)) };
  }
  const mode = l.mode ?? 'bus', line = lineOf(c, l.line), pat = line?.patterns.find((x) => x.id === l.pattern), head = headOf(c, pat) ? i.t('towards', { h: headOf(c, pat) }) : '', to = legEnd(c, l.to), ride = { line: l.line, mode }, taxi = mode === 'taxi';
  const r: Guide = { ...g, id: `${f.leg}${f.phase}`, icon: mode, tone: 'ride', ride, subDir: 'auto' };
  switch (f.phase) {
    case 'gate': return { ...r, icon: 'card', title: i.t('gate'), sub: head };
    case 'descend': return { ...r, icon: 'stairsDown', title: i.t('descend'), sub: head };
    case 'ascend': return { ...r, icon: 'stairsUp', title: i.t('ascend'), sub: to };
    case 'wait': {
      const eta = Math.max(0, p.eta ?? l.t0 + (l.wait ?? 60) - p.t), known = !taxi && !!line?.headwayKnown;
      return { ...r, title: i.t(taxi ? 'taxiWait' : 'waitFor'), sub: taxi ? to : head, count: eta < 8 ? '' : i.minutes(eta), note: eta < 8 || known ? '' : i.t('approx') };
    }
    case 'board': return { ...r, icon: 'board', title: i.t('boardNow'), sub: head };
    case 'alight': return { ...r, icon: 'alight', title: i.t('alightNow'), sub: stopName(c, l.to.stop, to), tone: 'alert' };
    default: {
      if (taxi) return { ...r, id: `${f.leg}ride`, title: i.t('mTaxi'), sub: to, count: i.minutes(Math.max(30, l.t0 + l.duration - p.t)) };
      if (f.remain <= 1) return { ...r, id: `${f.leg}last`, icon: 'alight', title: i.t('nextIsYours'), sub: to, tone: 'alert' };
      return { ...r, id: `${f.leg}ride`, title: i.t('rideUntil', { n: to }), sub: head, count: i.num(f.remain), unit: i.n('stopsLeft', f.remain) };
    }
  }
}
