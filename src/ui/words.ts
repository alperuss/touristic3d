/** One sentence for every step of the way, with what one needs to know in reality: metres, minutes, line, direction, stops. Pure: the film bar, the list of steps and the print show the same words. */
import type { Leg, Mode, RouteOption } from '../contracts';
import type { TourPart } from '../tour/tour';
import { MODE_KEY, badge, headOf, headSign, legEnd, lineOf, readable, roadName, roadSign, stopSign, type Ctx } from './ctx';
import { h, type Kid } from './dom';
import { haltOf } from './i18n';
import type { IconName } from './icons';

/** the time from door to door, marked while the walks are only estimated */
export const aboutDur = (c: Ctx, r: RouteOption) => (r.rough ? '≈\u2009' : '') + c.i.dur(r.duration);

export interface Words {
  icon: IconName; tone: 'open' | 'walk' | 'ride' | 'alert' | 'arrive'; /** {l} stands for the badge of `ride` */ title: string; sub: string[]; /** as it is written on the signs there, when that differs */ loc?: string; /** that sign hangs at the end of this walk: it stands before the streets, or it would read as the sign of the last one */ first?: boolean; ride?: { line: string | undefined; mode: Mode };
}
const turkish = (c: Ctx, l: Leg) => ['TR', 'CY'].includes(c.s.area?.country ?? '') || !!c.s.area?.sights.find((p) => p.id === l.to.place)?.names?.tr;
/** the streets of a walk, longest first chosen, in the order one walks them */
export function streetsOf(l: Leg, most = 2): string[] {
  const len = new Map<string, number>(); for (const s of l.steps ?? []) { const n = s.street ?? s.onto; if (n) len.set(n, (len.get(n) ?? 0) + s.length); } const keep = [...len].filter(([, m]) => m >= Math.min(40, l.distance * 0.2)).sort((a, b) => b[1] - a[1]).slice(0, most).map((x) => x[0]); return [...len.keys()].filter((s) => keep.includes(s));
}
/** metres a walk climbs in the end, when one feels it */
export function riseOf(l: Leg): number { const p = l.path; if (!p || p.length < 6) return 0; const up = p[p.length - 2] - p[1]; return up >= 15 && up / Math.max(1, l.distance) > 0.025 ? up : 0; }

/** the stop of a leg's end in letters this visitor can read, and as it stands on its sign when that tells more: a name nobody could read is only shown to compare */
function haltAt(c: Ctx, e: Leg['to']): { n: string; loc?: string } { const n = legEnd(c, e); return readable(c, n) ? { n, loc: stopSign(c, e.stop) || undefined } : { n: '', loc: n }; }
/** `list`: for the written steps, where the next line tells what the film has to say at once */
export function wordsFor(c: Ctx, r: RouteOption, part: TourPart, leg: number, list = false): Words {
  const { i } = c, l = r.legs[leg], goal = r.legs.length ? legEnd(c, r.legs[r.legs.length - 1].to) : '', all = aboutDur(c, r), cable = r.lift !== undefined && r.gap ? [i.t('lastByCable', { d: i.dist(r.gap) })] : [];
  if (part === 'open' || !l) return { icon: 'map', tone: 'open', title: i.t('fOpen', { n: goal, t: all }), sub: [r.walk >= 5 ? i.t('onFoot', { d: i.dist(r.walk) }) : '', r.modes.length && !r.modes.includes('taxi') ? (r.transfers ? i.n('transfersN', r.transfers) : i.t('direct')) : '', ...cable].filter(Boolean) };
  if (part === 'arrive') return { icon: 'arrive', tone: 'arrive', title: i.t('fDone', { t: all }), sub: [goal, ...cable].filter(Boolean) };
  if (l.kind === 'walk') { const S = streetsOf(l, list ? 4 : i.rtl ? 1 /* a cut line would lose the beginning of the names */ : 2).filter((s) => readable(c, roadName(c, s))), up = riseOf(l), to = haltAt(c, l.to); return { icon: 'walk', tone: 'walk', title: r.legs[leg - 1]?.kind === 'ride' && r.legs[leg + 1]?.kind === 'ride' && l.from.name === l.to.name ? `${i.t('sChange')}: ${i.dist(l.distance)}` : r.legs[leg + 1]?.mode === 'taxi' ? i.t('fWalkTaxi', { d: i.dist(l.distance) }) : i.walkFor(i.dist(l.distance), to.n, l.to.stop !== undefined ? haltOf(r.legs[leg + 1]?.mode ?? c.act.transit().stops[l.to.stop]?.mode) : null, turkish(c, l)), sub: [i.minutes(l.duration), up ? i.t('uphill', { n: i.metres(up) }) : '', S.length ? i.t('via', { s: S.map((s) => roadName(c, s)).join(', ') }) : ''].filter(Boolean), loc: to.loc ?? ((list && S.length === 1 && roadSign(c, S[0])) || undefined), first: !!to.loc }; }
  const mode = l.mode ?? 'bus', line = lineOf(c, l.line), pat = line?.patterns.find((x) => x.id === l.pattern), end = headOf(c, pat), head = readable(c, end) ? end : '', taxi = mode === 'taxi', ride = { line: l.line, mode }, halt = haltOf(mode), to = haltAt(c, l.to), hops = Math.max(1, (l.toIdx ?? 1) - (l.fromIdx ?? 0)), time = i.minutes(l.duration - (l.wait ?? 0));
  if (part === 'board') return { icon: taxi ? 'taxi' : 'board', tone: 'ride', ride: taxi ? undefined : ride, title: taxi ? i.t('fTaxi') : !line?.ref ? [`${i.t('boardNow')}: ${i.t(MODE_KEY[mode])}`, head && i.t('towards', { h: head })].filter(Boolean).join(', ') : head ? i.t('fTake', { h: head }) : i.t('fTakeLine'), sub: [line?.headwayKnown && line.headway >= 60 ? i.t('fEvery', { t: i.minutes(line.headway) }) : '', l.wait ? i.t('fWait', { t: i.minutes(l.wait) }) : ''].filter(Boolean), loc: headSign(c, pat) || (head ? undefined : end || undefined) };
  if (part === 'ride') return { icon: mode, tone: 'ride', ride, title: taxi ? i.t('fDrive', { d: i.dist(l.distance), t: time }) : halt !== 'pier' ? i.n('fRide', hops, { t: time }) : hops < 2 ? i.t('fCross', { t: time }) : i.n('fRidePier', hops, { t: time }), sub: list || taxi ? [] : [to.n ? i.getOff(to.n, halt) : i.t(halt === 'pier' ? 'yourPier' : 'yourStop')], loc: list || taxi || to.n ? undefined : to.loc };
  return { icon: 'alight', tone: 'alert', title: taxi ? `${i.t('alightNow')}${to.n && !r.legs[leg + 1] /* or he would walk to where he is already */ ? `: ${to.n}` : ''}` : i.getOff(to.n, halt), sub: [], loc: taxi ? undefined : to.loc };
}
/** the small line below: "5 min · via Divan Yolu Caddesi" */
export const subOf = (w: Words): Kid[] => { const a = w.sub.join(' · '), b = w.loc && h('span', { class: 'signs', dir: 'auto' }, w.loc), dot = !!a && !!b && ' · '; return w.first ? [b, dot, a] : [a, dot, b]; };
/** what a screen reader says */
export const plainWords = (c: Ctx, w: Words) => [w.title.replace('{l}', (w.ride && lineOf(c, w.ride.line)?.ref) ?? ''), ...w.sub].filter(Boolean).join(', ');
/** the title with the badge of the line in it */
export const titleOf = (c: Ctx, w: Words, big = false): Kid[] => { const [a, b] = w.title.split('{l}'); if (b === undefined || !w.ride) return [w.title]; const chip = badge(c, lineOf(c, w.ride.line), w.ride.mode, big), p = /^[,.:;،、，。]+/.exec(b)?.[0] ?? ''; return [a, p ? h('span', 'nobr', chip, p) /* no line begins with a comma */ : chip, b.slice(p.length)]; };
