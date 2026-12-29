/**
 * The line diagram: the visual language of the whole app. A ride is a solid bar in the colour of its line, a walk is a row of
 * dots, the start is a ring and the destination a coral pin. Used in the route list, the player's timeline and the arrival card.
 */
import type { Leg, Mode, RouteOption } from '../contracts';
import { MODE_KEY, badge, headOf, legEnd, lineOf, paint, stopName, type Ctx } from './ctx';
import { h } from './dom';
import { icon, modeIcon, turnIcon } from './icons';

export const legMode = (l: Leg) => (l.kind === 'walk' ? 'walk' as const : l.mode ?? 'bus');
/** walks of a few steps between two platforms only make the diagram noisy */
export const shownLegs = (r: RouteOption) => r.legs.filter((l) => l.kind === 'ride' || l.duration >= 50 || r.legs.length === 1);

export function strip(c: Ctx, r: RouteOption, small = false): HTMLElement {
  const legs = shownLegs(r), total = legs.reduce((s, l) => s + l.duration, 0) || 1, { i } = c;
  const say = legs.map((l) => (l.kind === 'walk' ? `${i.t('mWalk')} ${i.minutes(l.duration)}` : `${i.t(MODE_KEY[legMode(l)])} ${lineOf(c, l.line)?.ref ?? ''} ${i.minutes(l.duration)}`)).join(', ');
  return h('div', { class: `strip${small ? ' small' : ''}`, role: 'img', 'aria-label': say }, h('i', 'ring'), legs.map((l) => {
    const grow = `flex-grow:${Math.round((l.duration / total) * 100)}`;
    if (l.kind === 'walk') return h('span', { class: 'sg walk', style: grow }, h('span', 'cap', icon('walk', 16), h('b', null, i.num(Math.max(1, Math.round(l.duration / 60))))), h('i', 'dots'));
    const line = lineOf(c, l.line), p = paint(line, legMode(l) as Mode);
    return h('span', { class: `sg ride${p.light ? ' light' : ''}`, style: `${grow};background:${p.bg};color:${p.fg}` }, icon(modeIcon(legMode(l)), 18), line?.ref ? h('b', { dir: 'ltr' }, line.ref) : null);
  }), h('i', 'pin'));
}

/** Leg by leg, as a vertical line diagram with every stop. */
export function details(c: Ctx, r: RouteOption): HTMLElement {
  const { i } = c, legs = r.legs;
  return h('ol', 'legs', legs.map((l, k) => {
    if (l.kind === 'walk') {
      const last = k === legs.length - 1, turns = (l.steps ?? []).filter((s) => s.turn !== 'start' && s.turn !== 'arrive'), names = [...new Set((l.steps ?? []).map((s) => s.street).filter((s): s is string => !!s))].slice(0, 3);
      return h('li', 'lg walk', h('i', 'rail'), h('div', 'lg-t', h('p', 'lg-main', h('b', null, i.t('walkTo', { n: legEnd(c, l.to) }))), h('p', 'lg-sub', `${i.minutes(l.duration)}, ${i.dist(l.distance)}`, names.length ? `, ${i.t('via', { s: names.join(', ') })}` : ''),
        turns.length > 0 && h('details', null, h('summary', null, icon('chevron', 16), i.t('details')), h('ol', 'turns', turns.map((s) => h('li', null, icon(turnIcon(s.turn), 18), h('span', null, i.t(TURN_KEY[s.turn]), s.street ? h('small', { dir: 'auto' }, s.street) : null), h('small', null, i.dist(s.at))))))), last && h('i', 'pin end'));
    }
    const line = lineOf(c, l.line), m = legMode(l) as Mode, p = paint(line, m), pat = line?.patterns.find((x) => x.id === l.pattern), mid = pat && l.fromIdx !== undefined && l.toIdx !== undefined ? pat.stops.slice(l.fromIdx + 1, l.toIdx) : [];
    const n = mid.length + 1, approx = m === 'taxi' || !line?.headwayKnown;
    return h('li', { class: 'lg ride', style: `--line:${p.bg}` }, h('i', 'rail'), h('div', 'lg-t', h('p', 'lg-main', m === 'taxi' ? h('b', null, i.t('mTaxi')) : h('b', { dir: 'auto' }, legEnd(c, l.from))),
      h('p', 'lg-line', badge(c, line, m), headOf(c, pat) ? h('span', { dir: 'auto' }, i.t('towards', { h: headOf(c, pat) })) : null),
      h('p', 'lg-sub', `${i.minutes(l.duration - (l.wait ?? 0))}`, m === 'taxi' ? `, ${i.dist(l.distance)}` : `, ${i.n('stopsN', n)}`, l.wait ? h('span', `wait${approx ? ' approx' : ''}`, icon('clock', 15), i.t('wait', { t: i.minutes(l.wait) }), approx ? ` (${i.t('approx')})` : null) : null),
      mid.length > 0 && h('details', null, h('summary', null, icon('chevron', 16), i.n('stopsN', n)), h('ol', 'mid', mid.map((s) => h('li', { dir: 'auto' }, stopName(c, s) || '\u00b7')))),
      m !== 'taxi' && h('p', 'lg-off', h('i', 'knob'), h('b', { dir: 'auto' }, legEnd(c, l.to)))));
  }));
}
export const TURN_KEY = { start: 'goStart', straight: 'goStraight', left: 'goLeft', right: 'goRight', slightLeft: 'goSlightLeft', slightRight: 'goSlightRight', cross: 'goCross', stairsUp: 'goStairsUp', stairsDown: 'goStairsDown', bridge: 'goBridge', underpass: 'goUnderpass', arrive: 'goArrive' } as const;
