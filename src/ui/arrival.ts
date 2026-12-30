/** The luggage label at the end of a trip: a stamp, the trip in numbers, and what to do next. */
import type { RouteOption } from '../contracts';
import { catTile, cityName, endIcon, endName, type Ctx } from './ctx';
import { constantSvg, fillEl, h } from './dom';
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
    fillEl(this.el, h('div', 'ar-top', to?.kind === 'place' ? catTile(to.place.cat, 56) : h('span', { class: 'tile', style: 'width:56px;height:56px;background:#1f4e9e' }, icon(to ? endIcon(to) : 'arrive', 32)), h('div', 'ar-t', h('p', null, i.t('arrived')), h('h2', { dir: 'auto' }, endName(c, to))), this.stamp()),
      strip(c, r, true),
      h('dl', 'ar-f', fact(i.t('recapTime'), i.dur(total > 60 ? total : r.duration)), fact(i.t('recapWalk'), i.dist(r.walk)), r.climb >= 5 && fact(i.t('recapClimb'), i.metres(r.climb)), stops > 0 && fact(i.t('recapStops'), i.num(stops))),
      h('div', 'acts', h('button', { class: 'btn go', a: 'another' }, icon('suitcase', 20), i.t('anotherPlace')), h('button', { class: 'btn', a: 'wayBack' }, icon('swap', 20), i.t('wayBack')), h('button', { class: 'btn', a: 'again' }, icon('replay', 20), i.t('playAgain'))));
  }
  /** a rubber stamp drawn by us: city around the rim, "arrived" across the middle */
  private stamp(): SVGElement {
    const { c } = this, s = constantSvg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" class="stamp" aria-hidden="true"><defs><path id="t3-rim" d="M60 60m-41 0a41 41 0 1 1 82 0"/><path id="t3-rim2" d="M60 60m-49 0a49 49 0 0 0 98 0"/></defs><g fill="none" stroke="currentColor"><circle cx="60" cy="60" r="56" stroke-width="3"/><circle cx="60" cy="60" r="36" stroke-width="1.600"/></g><rect x="3" y="45" width="114" height="30" fill="#fbf8f1" stroke="currentColor" stroke-width="3" rx="2"/><text class="st-m" x="60" y="68" text-anchor="middle"></text><text class="st-c"><textPath href="#t3-rim" startOffset="50%" text-anchor="middle"></textPath></text><text class="st-c"><textPath href="#t3-rim2" startOffset="50%" text-anchor="middle"></textPath></text></svg>');
    const [mid, rim, low] = s.querySelectorAll('text'); mid.textContent = c.i.t('stamp'); if (c.i.t('stamp').length > 8) { mid.setAttribute('textLength', '100'); mid.setAttribute('lengthAdjust', 'spacingAndGlyphs'); }
    const city = cityName(c, c.s.area), date = new Intl.DateTimeFormat(c.i.locale, { day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
    rim.firstElementChild!.textContent = c.i.rtl ? '' : city.slice(0, 18); low.firstElementChild!.textContent = date.replace(/[\u200e\u200f]/g, ''); return s;
  }
}
