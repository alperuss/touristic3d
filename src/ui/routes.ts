/** The ways to get there: options as line diagrams, details of the chosen one, and the big play button. */
import type { RouteOption, RouteTag } from '../contracts';
import { quickest } from '../routing/choose';
import type { Endpoint } from './api';
import { endName, position, type Ctx } from './ctx';
import { fillEl, h } from './dom';
import type { TextKey } from './i18n';
import { icon } from './icons';
import { isPhone, type Panel } from './panel';
import { details, strip } from './strip';

const TAG_KEY: Record<RouteTag, TextKey> = { fastest: 'fastest', fastestPublic: 'fastestPublic', lessWalking: 'lessWalking', fewestTransfers: 'fewestTransfers', scenic: 'scenic', walkOnly: 'walkOnly', rail: 'rail', bus: 'busTag', ferry: 'ferryTag', taxi: 'taxiTag' };

export class Routes {
  private status: 'busy' | 'rough' | 'error' | 'done' = 'busy'; private seq = 0; private open = false; private chosen = false; // by the visitor, not by us
  constructor(private readonly c: Ctx, private readonly p: Panel) {
    c.on.on<RouteOption>('route', (r) => { this.chosen = true; if (c.s.route === r) { this.open = !this.open; } else { c.s.route = r; this.open = false; c.act.preview(r); } this.draw(); this.p.body.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' }); })
      .on('routesBack', () => c.go('explore')).on('routesRetry', () => c.findRoutes()).on('playTrip', () => { if (c.s.route) c.start(c.s.route); });
  }
  async search() {
    const { c } = this, n = ++this.seq, { from, to } = c.s; if (!from || !to) return; this.status = 'busy'; this.open = this.chosen = false; c.s.routes = []; c.s.route = null; c.s.gone = null; this.render(); c.say(c.i.t('searching'));
    const named = (e: Endpoint): Endpoint => (e.kind === 'point' && !e.label ? { ...e, label: endName(c, e) } : e); c.s.said = [from, to].filter((e) => e.kind === 'point' && !e.label).map((e) => endName(c, e));
    try { const r = await c.act.search(named(from), named(to), (l) => { if (n !== this.seq || c.s.screen !== 'routes') return; this.status = 'rough'; c.s.routes = l; c.s.route = l[0]; c.act.preview(l[0]); this.render(); }); if (n !== this.seq || c.s.screen !== 'routes') return; this.status = 'done'; c.s.routes = r; const was = c.s.route as RouteOption | null; c.s.route = (this.chosen && r.find((x) => x.id === was?.id)) || (r[0] ?? null); c.act.preview(c.s.route); } catch { if (n !== this.seq || c.s.screen !== 'routes') return; this.status = 'error'; c.s.routes = []; c.s.route = null; c.act.preview(null); }
    this.render(); if (c.s.routes.length) c.say(`${c.i.t('waysTitle')}: ${c.s.routes.map((x) => c.i.dur(x.duration)).join(', ')}`);
  }
  cancel() { this.seq++; }
  /** the trip turned out not to be playable: it leaves the list, the next best is shown and a line says why */
  drop(r: RouteOption) {
    const { c } = this, s = c.s; s.routes = s.routes.filter((x) => x.id !== r.id); s.gone = r.modes.includes('taxi') ? 'goneTaxi' : 'goneTrip'; s.route = s.routes[0] ?? null; this.open = false; quickest(s.routes); c.act.preview(s.route);
  }
  render() {
    const { c } = this, { i } = c;
    fillEl(this.p.head, h('div', 'ways', h('button', { class: 'sq', a: 'routesBack', 'aria-label': i.t('back') }, icon('back', 24, 'flip')), h('div', 'ways-t', h('h1', null, i.t('waysTitle')), h('p', null, h('span', { dir: 'auto' }, endName(c, c.s.from)), icon('back', 14, 'fwd'), h('span', { dir: 'auto' }, endName(c, c.s.to))))));
    this.draw(); if (isPhone()) { this.p.setLow(24 + this.p.head.offsetHeight + this.p.foot.offsetHeight); }
  }
  private draw() {
    const { c } = this, { i } = c, sel = c.s.route, keep = this.p.body.scrollTop;
    if (this.status === 'busy') { fillEl(this.p.body, h('div', { class: 'wait-line', role: 'status' }, h('div', 'runner', h('i')), h('p', null, i.t('searching')))); fillEl(this.p.foot); return; }
    if (this.status === 'error' || !c.s.routes.length) { fillEl(this.p.body, h('div', 'empty', h('p', null, i.t(this.status === 'error' ? 'searchErr' : c.s.gone ?? 'noRoutes')), h('div', 'acts', this.status === 'error' && h('button', { class: 'btn go', a: 'routesRetry' }, icon('replay', 20), i.t('retry')), h('button', { class: 'btn', a: 'routesBack' }, i.t('back'))))); fillEl(this.p.foot); return; }
    const a = position(c, c.s.from), b = position(c, c.s.to), far = !!a && !!b && Math.hypot(a.x - b.x, a.z - b.z) > 1800, thin = far && !c.s.routes.some((r) => r.modes.some((m) => m !== 'taxi')) /* a city whose lines are not in the open data yet */;
    fillEl(this.p.body, this.status === 'rough' && h('div', { class: 'wait-line', role: 'status' }, h('div', 'runner', h('i')), h('p', null, i.t('searching'))), c.s.area && (!c.s.area.hasTransit || thin) && h('p', 'note with', icon('info', 22), i.t(c.s.area.hasTransit ? 'fewTransit' : 'noTransit')),
      c.s.gone && h('p', { class: 'note with', role: 'status' }, icon('info', 22), i.t(c.s.gone)), c.s.routes.length > 1 && !c.s.routes[0].modes.includes('taxi') && h('p', 'order', i.t(c.s.routes.some((r) => r.modes.includes('taxi')) ? 'orderTaxi' : 'orderEasy')),
      h('ul', 'options', c.s.routes.map((r) => {
        const on = r === sel, wait = r.legs.reduce((s, l) => s + (l.wait ?? 0), 0);
        return h('li', { class: on ? 'on' : null }, h('button', { class: 'route', a: 'route', p: r, 'aria-current': on ? 'true' : null, 'aria-expanded': on ? String(this.open) : null },
          h('span', 'r-top', h('b', 'r-time', i.dur(r.duration)), h('span', 'r-tags', r.tags.slice(0, 2).map((t) => h('span', { class: `rt ${t}` }, i.t(TAG_KEY[t]))))),
          strip(c, r),
          h('span', 'r-facts', r.walk >= 5 && h('span', null, icon('walk', 16), i.t('onFoot', { d: i.dist(r.walk) })), r.modes.length > 0 && !r.modes.includes('taxi') && h('span', null, icon('transfer', 16), r.transfers ? i.n('transfersN', r.transfers) : i.t('direct')), r.climb >= 8 && h('span', null, icon('climb', 16), i.t('uphill', { n: i.metres(r.climb) })), r.lift !== undefined && !!r.gap && h('span', null, icon('funicular', 16), i.t('lastByCable', { d: i.dist(r.gap) })), wait > 90 && h('span', null, icon('clock', 16), i.t('wait', { t: i.minutes(wait) }))),
          on && h('span', { class: `r-more${this.open ? ' open' : ''}` }, i.t('details'), icon('chevron', 16))),
          on && this.open && details(c, r));
      })), h('p', 'fine', i.t('estimate')));
    fillEl(this.p.foot, sel && h('button', { class: 'btn go play', a: 'playTrip' }, icon('play', 24), i.t('playTrip')));
    this.p.body.scrollTop = keep;
  }
}
