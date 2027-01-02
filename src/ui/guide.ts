/** The sentence at the top of the journey: what to do now, where, and how far. Pure function of the playback state. */
import type { Leg, Mode, WalkStep } from '../contracts';
import type { Playback } from './api';
import { headOf, headSign, legEnd, lineOf, roadName, roadSign, stopName, stopSign, type Ctx } from './ctx';
import { GO, haltOf } from './i18n';
import { turnIcon, type IconName } from './icons';
import { TURN_KEY } from './strip';

export interface Guide {
  /** changes when the visitor has to do something new: read out by screen readers */ id: string;
  icon: IconName; title: string; sub: string; subDir?: 'auto'; /** `sub` as it is written on the signs there, when that differs */ loc?: string; count: string; unit: string; note: string;
  tone: 'walk' | 'ride' | 'alert' | 'arrive'; ride: { line: string | undefined; mode: Mode } | null;
}
const FAR = 220;
export const walked = (p: Playback, l: Leg) => p.frame.legS ?? Math.max(0, l.distance - p.frame.remain);

export function guideFor(c: Ctx, p: Playback): Guide {
  const { i } = c, f = p.frame, legs = p.route.legs, l = legs[f.leg], next = legs[f.leg + 1];
  const g: Guide = { id: `${f.leg}`, icon: 'straight', title: '', sub: '', count: '', unit: '', note: '', tone: 'walk', ride: null }; if (!l) return g;
  if (f.phase === 'arrive') return { ...g, id: 'arrive', icon: 'arrive', title: i.t('goArrive'), sub: legEnd(c, l.to), tone: 'arrive' };
  if (l.kind === 'walk') {
    const d = walked(p, l), steps = l.steps ?? [], now = steps.filter((s) => s.at <= d + 0.5), street = [...now].reverse().map((s) => s.street ?? s.onto).find(Boolean) ?? '', on = (s: string) => ({ sub: roadName(c, s), loc: roadSign(c, s), subDir: 'auto' as const }), step: WalkStep | undefined = steps.find((s) => s.at > d + 0.5 && s.turn !== 'start'), last = now[now.length - 1];
    if (f.phase === 'crossing') return { ...g, id: `${f.leg}x${last?.at ?? 0}`, icon: 'cross', title: i.t('goCross'), ...on(street) };
    if (f.phase === 'stairs' && last && (last.turn === 'stairsUp' || last.turn === 'stairsDown')) return { ...g, id: `${f.leg}s${last.at}`, icon: turnIcon(last.turn), title: i.t(TURN_KEY[last.turn]), ...on(street), count: i.dist(Math.max(1, last.length - (d - last.at))) };
    if (!step || step.turn === 'arrive') { const toStop = next?.kind === 'ride' && next.mode !== 'taxi'; return { ...g, id: `${f.leg}e`, icon: toStop ? next.mode! : f.remain < 40 ? 'arrive' : 'straight', title: toStop ? i.t(GO[haltOf(next.mode)]) : i.t('goStraight'), sub: legEnd(c, l.to), loc: stopSign(c, l.to.stop), subDir: 'auto', count: i.dist(Math.max(1, f.remain)) }; }
    const gap = step.at - d; if (gap > FAR) return { ...g, id: `${f.leg}f${step.at}`, title: i.t('goStraight'), ...on(street), count: i.dist(gap) };
    return { ...g, id: `${f.leg}t${step.at}`, icon: turnIcon(step.turn), title: i.t(TURN_KEY[step.turn]), ...on(step.street ?? street), count: i.dist(Math.max(1, gap)) };
  }
  const mode = l.mode ?? 'bus', line = lineOf(c, l.line), pat = line?.patterns.find((x) => x.id === l.pattern), head = headOf(c, pat) ? i.t('towards', { h: headOf(c, pat) }) : '', to = legEnd(c, l.to), ride = { line: l.line, mode }, taxi = mode === 'taxi';
  const sign = headSign(c, pat), r: Guide = { ...g, id: `${f.leg}${f.phase}`, icon: mode, tone: 'ride', ride, subDir: 'auto' };
  switch (f.phase) {
    case 'gate': return { ...r, icon: 'card', title: i.t('gate'), sub: head, loc: sign };
    case 'descend': return { ...r, icon: 'stairsDown', title: i.t('descend'), sub: head, loc: sign };
    case 'ascend': return { ...r, icon: 'stairsUp', title: i.t('ascend'), sub: to };
    case 'wait': {
      const eta = Math.max(0, p.eta ?? l.t0 + (l.wait ?? 60) - p.t), known = !taxi && !!line?.headwayKnown;
      return { ...r, title: i.t(taxi ? 'taxiWait' : 'waitFor'), sub: taxi ? to : head, loc: taxi ? '' : sign, count: eta < 8 ? '' : i.minutes(eta), note: eta < 8 || known ? '' : i.t('approx') };
    }
    case 'board': return { ...r, icon: 'board', title: i.t('boardNow'), sub: head, loc: sign };
    case 'alight': return { ...r, icon: 'alight', title: i.t('alightNow'), sub: stopName(c, l.to.stop, to), loc: stopSign(c, l.to.stop), tone: 'alert' };
    default: {
      if (taxi) return { ...r, id: `${f.leg}ride`, title: i.t('mTaxi'), sub: to, count: i.minutes(Math.max(30, l.t0 + l.duration - p.t)) };
      if (f.remain <= 1) return { ...r, id: `${f.leg}last`, icon: 'alight', title: i.t(mode === 'ferry' ? 'nextPierIsYours' : 'nextIsYours'), sub: to, loc: stopSign(c, l.to.stop), tone: 'alert' };
      return { ...r, id: `${f.leg}ride`, title: i.getOff(to, haltOf(mode)), sub: head, count: i.num(f.remain), unit: i.n(mode === 'ferry' ? 'piersLeft' : 'stopsLeft', f.remain) };
    }
  }
}
