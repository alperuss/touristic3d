/** What a step has to tell when one opens it: the turns of a walk, the stops of a ride. */
import type { Leg } from '../contracts';
import { lineOf, roadName, roadSign, stopName, stopSign, type Ctx } from './ctx';
import { h } from './dom';
import { icon, turnIcon } from './icons';

export const TURN_KEY = { start: 'goStart', straight: 'goStraight', left: 'goLeft', right: 'goRight', slightLeft: 'goSlightLeft', slightRight: 'goSlightRight', cross: 'goCross', stairsUp: 'goStairsUp', stairsDown: 'goStairsDown', bridge: 'goBridge', underpass: 'goUnderpass', arrive: 'goArrive' } as const;
const fold = (head: string, body: HTMLElement) => h('details', null, h('summary', null, icon('chevron', 16), head), body);

export function turnsOf(c: Ctx, l: Leg): HTMLElement | null {
  const { i } = c, turns = (l.steps ?? []).filter((s) => s.turn !== 'start' && s.turn !== 'arrive'); if (!turns.length) return null;
  return fold(i.t('details'), h('ol', 'turns', turns.map((s) => h('li', null, icon(turnIcon(s.turn), 18), h('span', null, i.t(TURN_KEY[s.turn]), s.street ? h('small', { dir: 'auto' }, roadName(c, s.street), roadSign(c, s.street) && h('span', { class: 'signs', dir: 'auto' }, roadSign(c, s.street))) : null), h('small', null, i.dist(s.at))))));
}
export function stopsOf(c: Ctx, l: Leg): HTMLElement | null {
  const pat = lineOf(c, l.line)?.patterns.find((x) => x.id === l.pattern), all = pat && l.fromIdx !== undefined && l.toIdx !== undefined ? pat.stops.slice(l.fromIdx + 1, l.toIdx + 1) : []; if (all.length < 2) return null;
  return fold(c.i.n(l.mode === 'ferry' ? 'piersN' : 'stopsN', all.length), h('ol', 'mid', all.map((s) => h('li', { dir: 'auto' }, stopName(c, s), stopSign(c, s) && h('small', { class: 'signs', dir: 'auto' }, stopSign(c, s))))));
}
