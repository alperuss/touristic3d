/** The ways to get there: a compact choice, the film of the chosen one (film.ts) and its steps to read or to print. */
import type { Mode, RouteOption, RouteTag } from '../contracts';
import { goesOn, quickest } from '../routing/choose';
import type { Endpoint } from './api';
import { MODE_KEY, badge, endName, lineOf, position, type Ctx } from './ctx';
import { fillEl, h, reducedMotion } from './dom';
import { Film } from './film';
import type { TextKey } from './i18n';
import { icon } from './icons';
import { isPhone, type Panel } from './panel';
import { stopsOf, turnsOf } from './strip';
import { aboutDur, subOf, titleOf, wordsFor } from './words';

const TAG_KEY: Record<RouteTag, TextKey> = { fastest: 'fastest', fastestPublic: 'fastestPublic', lessWalking: 'lessWalking', fewestTransfers: 'fewestTransfers', scenic: 'scenic', walkOnly: 'walkOnly', rail: 'rail', bus: 'busTag', ferry: 'ferryTag', taxi: 'taxiTag' };

/** a head has no room for a second name in brackets */
const short = (n: string) => n.replace(/(\S)\s*\([^)]*\)$/, '$1');

export class Routes {
  readonly film: Film; /** where from, where to: the head of the column, on phones on the picture */ readonly trip = h('header', 'trip'); private readonly picks = h('div', { class: 'picks', role: 'group' });
  private status: 'busy' | 'rough' | 'error' | 'done' = 'busy'; private seq = 0; private chosen = false; /* by the visitor, not by us */ private list: HTMLElement[] = []; private listed: RouteOption | null = null; private shown: RouteOption | null = null;
  private readonly ro = new ResizeObserver(() => { this.low(); this.fit(); this.follow(); }); private read = -1e5; /* when somebody last scrolled in the list */
  private readonly cut = new IntersectionObserver((l) => { for (const e of l) e.target.classList.toggle('cut', isPhone() && e.intersectionRatio < 0.97); }, { root: this.picks, threshold: [0.97] });
  constructor(private readonly c: Ctx, private readonly p: Panel) {
    this.film = new Film(c, (k) => this.mark(k)); this.ro.observe(p.head); this.ro.observe(p.body); for (const t of ['wheel', 'touchmove', 'pointerdown', 'keydown']) p.body.addEventListener(t, () => { this.read = performance.now(); }, { passive: true });
    c.on.on<RouteOption>('route', (r) => { this.chosen = true; if (c.s.route === r) { c.act.tourPlay(true); return; } c.s.route = r; c.act.preview(r); this.draw(); if (isPhone()) p.to('low'); this.picks.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); })
      .on('routesBack', () => c.go('explore')).on('routesRetry', () => c.findRoutes()).on('print', () => window.print()).on('sheet', () => { if (isPhone()) p.to(p.at === 'low' ? 'half' : 'low'); });
  }
  dispose() { this.ro.disconnect(); this.cut.disconnect(); this.film.dispose(); }
  /** `prefer`: an example trip that shows this kind of vehicle */
  async search(prefer?: Mode) {
    const { c } = this, n = ++this.seq, { from, to } = c.s; if (!from || !to) return; this.status = 'busy'; this.chosen = false; this.read = -1e5; if (c.s.route) c.act.preview(null); /* or the film of the last way would go on under the new search */ c.s.routes = []; c.s.route = null; c.s.gone = null; this.render(); c.say(c.i.t('searching')); const best = (l: RouteOption[]) => (prefer && l.find((r) => r.modes.includes(prefer))) || l[0] || null, next = (l: RouteOption[]) => { const was = c.s.route as RouteOption | null, top = best(l), now = was && l.find((x) => x.id === was.id); c.s.routes = l; c.s.route = now && top && (this.chosen || (this.film.under && goesOn(now, top))) ? now : top; c.act.preview(c.s.route); }, gone = () => n !== this.seq || c.s.screen !== 'routes';
    const named = (e: Endpoint): Endpoint => (e.kind === 'point' && !e.label ? { ...e, label: endName(c, e) } : e); c.s.said = [from, to].filter((e) => e.kind === 'point' && !e.label).map((e) => endName(c, e));
    try {
      const r = await c.act.search(named(from), named(to), (l) => { if (gone() || !l.length) return; this.status = 'rough'; next(l); this.render(); return c.s.route?.id; }); if (gone()) return; this.status = 'done'; next(r);
    } catch { if (gone()) return; this.status = 'error'; c.s.routes = []; c.s.route = null; c.act.preview(null); }
    this.render(); if (isPhone() && !c.s.routes.length) this.p.to('half');
  }
  cancel() { this.seq++; }
  /** the trip turned out not to be playable on the street: it leaves the list, the next best is shown and a line says why */
  drop(r: RouteOption) {
    const { c } = this, s = c.s; s.routes = s.routes.filter((x) => x.id !== r.id); s.gone = r.modes.includes('taxi') ? 'goneTaxi' : 'goneTrip'; s.route = s.routes[0] ?? null; quickest(s.routes); c.act.preview(s.route); c.toast(c.i.t(s.gone));
  }
  relabel() { this.film.render(); if (this.c.s.screen === 'routes') this.render(); }
  render() {
    const { c } = this, { i } = c, phone = isPhone(); this.picks.setAttribute('aria-label', i.t('waysTitle'));
    fillEl(this.trip, h('button', { class: 'sq', a: 'routesBack', 'aria-label': i.t('back') }, icon('back', 22, 'flip')), h('h1', { 'aria-label': `${endName(c, c.s.from)} – ${endName(c, c.s.to)}` }, h('span', { dir: 'auto' }, short(endName(c, c.s.from))), icon('back', 14, 'fwd'), h('span', { dir: 'auto' }, short(endName(c, c.s.to)))));
    // the film lies in the sheet of a phone, and below the picture everywhere else
    fillEl(this.p.head, phone ? this.film.el : this.trip, this.picks); if (phone) this.p.el.before(this.trip); else this.p.el.after(this.film.el); if (!this.film.fabs.isConnected) this.p.el.after(this.film.fabs); this.draw(); this.low();
  }
  private low() { if (this.c.s.screen === 'routes' && isPhone()) this.p.setLow(this.p.head.offsetHeight + 6); }
  /** On phones the row of ways goes on behind the edge. The one that stands there shows its whole time or only its rim, never half a number. */
  private fit() {
    const row = this.picks, L = [...row.children] as HTMLElement[]; for (const e of L) e.style.minWidth = ''; if (!isPhone() || L.length < 2 || row.scrollWidth <= row.clientWidth + 2) return;
    const R = row.getBoundingClientRect(), at = (e: Element, end: boolean) => { const b = e.getBoundingClientRect(), s = Math.abs(row.scrollLeft); return (this.c.i.rtl ? R.right - (end ? b.left : b.right) : (end ? b.right : b.left) - R.left) + s; }, k = L.findIndex((e) => at(e, true) > R.width), t = k > 0 && L[k].querySelector('.pk-t'); if (!t || at(t, true) + 5 <= R.width) return;
    const more = (R.width - 16 - at(L[k], false)) / k; if (more > 0) for (const e of L.slice(0, k)) e.style.minWidth = `${(e.offsetWidth + more).toFixed(1)}px`;
  }
  /** what a screen reader says of a way: "25 min, Tram T1, 870 m on foot, Fastest" */
  private spoken(r: RouteOption): string { const { c } = this, { i } = c, rides = r.legs.filter((l) => l.kind === 'ride').map((l) => `${i.t(MODE_KEY[l.mode ?? 'bus'])} ${lineOf(c, l.line)?.ref ?? ''}`.trim()); return [aboutDur(c, r), ...(rides.length ? rides : [i.t('walkOnly')]), r.walk >= 5 && i.t('onFoot', { d: i.dist(r.walk) }), r.tags[0] && r.tags[0] !== 'walkOnly' && !r.modes.includes('taxi') && i.t(TAG_KEY[r.tags[0]])].filter(Boolean).join(', '); }
  private lines(r: RouteOption) {
    const { c } = this, rides = r.legs.filter((l) => l.kind === 'ride'), show = rides.slice(0, rides.length > 4 ? 3 : 4); if (!rides.length) return h('span', 'badge foot', icon('walk', 16), h('b', null, c.i.t('walkOnly')));
    return [show.map((l) => badge(c, lineOf(c, l.line), l.mode ?? 'bus')), rides.length > show.length && h('small', null, `+${rides.length - show.length}`)];
  }
  private draw() {
    const { c } = this, { i } = c, sel = c.s.route, body = this.p.body; this.listed = null; this.list = []; fillEl(this.p.foot);
    if (this.status === 'busy') { this.film.wait(); fillEl(this.picks, [0, 1, 2].map(() => h('span', { class: 'pick gh-p', 'aria-hidden': 'true' }, h('i', 'gh'), h('i', 'gh')))); fillEl(body, h('div', { class: 'ghost', 'aria-hidden': 'true' }, [0, 1, 2, 3, 4].map(() => h('i')))); return; }
    if (this.status === 'error' || !c.s.routes.length) { this.film.none(); fillEl(this.picks); fillEl(body, h('div', { class: 'empty', role: 'status' }, h('p', null, i.t(this.status === 'error' ? 'searchErr' : c.s.gone ?? 'noRoutes')), h('div', 'acts', this.status === 'error' && h('button', { class: 'btn go', a: 'routesRetry' }, icon('replay', 20), i.t('retry')), h('button', { class: 'btn', a: 'routesBack' }, i.t('back'))))); return; }
    const keep = this.picks.scrollLeft; fillEl(this.picks, c.s.routes.map((r) => h('button', { class: 'pick', a: 'route', p: r, 'aria-pressed': r === sel, 'aria-label': this.spoken(r) }, h('b', 'pk-t', aboutDur(c, r)), h('span', 'pk-l', this.lines(r)), h('span', 'pk-w', r.walk >= 5 && [icon('walk', 15), i.dist(r.walk)]), r.tags[0] && !r.modes.includes('taxi') && r.tags[0] !== 'walkOnly' && h('small', 'pk-g', i.t(TAG_KEY[r.tags[0]])))));
    this.fit(); this.cut.disconnect(); for (const e of this.picks.querySelectorAll('.pk-t, .pk-w')) this.cut.observe(e); this.picks.scrollLeft = keep; if (sel !== this.shown) { this.shown = sel; const e = this.picks.querySelector<HTMLElement>('[aria-pressed="true"]'); if (e && this.picks.scrollWidth > this.picks.clientWidth + 4) this.picks.scrollLeft += e.getBoundingClientRect().left - this.picks.getBoundingClientRect().left - (this.picks.clientWidth - e.offsetWidth) / 2; /* the chosen one may lie outside the row of a phone */ } if (sel) this.write(sel);
  }
  /** the steps to read; the numbers are those of the pins on the map */
  private write(r: RouteOption) {
    const { c } = this, { i } = c, a = position(c, c.s.from), b = position(c, c.s.to), far = !!a && !!b && Math.hypot(a.x - b.x, a.z - b.z) > 1800, thin = far && !c.s.routes.some((x) => x.modes.some((m) => m !== 'taxi')) /* a city whose lines are not in the open data yet */, S = this.film.of(r); this.listed = S.length ? r : null;
    this.list = S.map((s, k) => {
      const w = wordsFor(c, r, s.part, s.leg, true), l = r.legs[s.leg], more = s.part === 'walk' ? turnsOf(c, l) : s.part === 'ride' ? stopsOf(c, l) : null;
      return h('li', `fs ${s.part}`, h('button', { class: 'fs-b', a: 'filmStep', p: k }, h('span', { class: 'fs-i', 'data-tone': w.tone, 'data-n': s.n ? '' : null }, s.n ? h('b', null, s.n) : icon(w.icon, 20)), h('span', 'fs-t', h('b', null, titleOf(c, w)), (w.sub.length > 0 || w.loc) && h('small', null, subOf(w)))), more);
    });
    fillEl(this.p.body, h('h1', 'pr-h', `${endName(c, c.s.from)} → ${endName(c, c.s.to)}: ${i.dur(r.duration)}`), c.s.area && (!c.s.area.hasTransit || thin) && h('p', 'note with', icon('info', 22), i.t(c.s.area.hasTransit ? 'fewTransit' : 'noTransit')), c.s.gone && h('p', { class: 'note with', role: 'status' }, icon('info', 22), i.t(c.s.gone)),
      h('h2', null, i.t('stepsTitle')), S.length ? h('ol', 'fs-l', this.list) : h('div', { class: 'ghost', 'aria-hidden': 'true' }, [0, 1, 2, 3].map(() => h('i'))), h('div', 'quick', h('button', { class: 'btn down', a: 'closer' }, icon('eye', 20), i.t('closer')), h('button', { class: 'btn', a: 'print' }, icon('print', 20), i.t('print'))), h('p', 'fine', i.t('estimate'))); if (this.film.at >= 0) this.mark(this.film.at);
  }
  /** the film is at this step (-1: another film) */
  private mark(k: number) {
    const r = this.c.s.route; if (k < 0) { if (r && this.status !== 'busy' && this.c.s.screen === 'routes') this.write(r); return; } if (!this.listed) return; this.list.forEach((e, j) => { if (j === k) e.firstElementChild!.setAttribute('aria-current', 'step'); else e.firstElementChild!.removeAttribute('aria-current'); });
    this.follow(k);
  }
  /** the step of now stays in sight, unless somebody reads elsewhere in the list */
  private follow(k = this.film.at) {
    const e = this.listed && this.list[k], b = this.p.body; if (!e || this.c.s.screen !== 'routes' || performance.now() - this.read < 8000 || b.querySelector(':focus-visible')) return; /* somebody reads there */ const y = e.offsetTop - b.offsetTop, top = b.scrollTop, room = b.clientHeight; /* with the step after it in sight too */ if (y < top + 8 || y + e.offsetHeight + 44 > top + room) b.scrollTo({ top: Math.max(0, y - room * 0.3), behavior: reducedMotion() ? 'auto' : 'smooth' });
  }
}
