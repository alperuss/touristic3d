/** The card at the end of a trip: where one is, the trip in numbers, and what to do next. */
import type { RouteOption } from '../contracts';
import { cityName, endName, type Ctx } from './ctx';
import { fillEl, h } from './dom';
import { icon } from './icons';
import { strip } from './strip';

export class Arrival {
  readonly el = h('section', { class: 'arrive', tabindex: -1 }); private route: RouteOption | null = null;
  constructor(private readonly c: Ctx) {
    c.on.on('wayBack', () => { const { from, to } = c.s; c.s.from = to; c.s.to = from; c.findRoutes(); }).on('another', () => { c.setEnd('from', c.s.to); c.setEnd('to', null); c.go('explore'); if (c.s.from?.kind === 'place') c.act.flyTo(c.s.from.place); }).on('again', () => { if (this.route) c.start(this.route); });
  }
  show(r: RouteOption) { this.route = r; this.render(); this.c.say(`${this.c.i.t('arrived')}: ${endName(this.c, this.c.s.to)}`); this.el.focus({ preventScroll: true }); }
  render() {
    const { c } = this, { i } = c, r = this.route, to = c.s.to; if (!r) return; const last = r.legs[r.legs.length - 1], total = last ? last.t0 + last.duration : 0, stops = r.legs.reduce((s, l) => s + (l.kind === 'ride' && l.toIdx !== undefined ? l.toIdx - (l.fromIdx ?? 0) : 0), 0);
    const fact = (label: string, v: string) => h('div', null, h('dt', null, label), h('dd', null, v));
    fillEl(this.el, h('div', 'ar-top', h('span', 'ar-ok', icon('check', 26)), h('div', 'ar-t', h('p', null, [i.t('arrived'), cityName(c, c.s.area)].filter(Boolean).join(' · ')), h('h2', { dir: 'auto' }, endName(c, to)))),
      strip(c, r, true),
      h('dl', 'ar-f', fact(i.t('recapTime'), i.dur(total > 60 ? total : r.duration)), fact(i.t('recapWalk'), i.dist(r.walk)), r.climb >= 5 && fact(i.t('recapClimb'), i.metres(r.climb)), stops > 0 && fact(i.t('recapStops'), i.num(stops))),
      h('div', 'acts', h('button', { class: 'btn go', a: 'another' }, icon('suitcase', 20), i.t('anotherPlace')), h('button', { class: 'btn', a: 'wayBack' }, icon('swap', 20), i.t('wayBack')), h('button', { class: 'btn', a: 'again' }, icon('replay', 20), i.t('playAgain'))));
  }
}
