/** City name, start and destination fields with suggestions, the must-see list, and the card of one sight or stop. */
import type { Place } from '../contracts';
import { sightList } from '../geo/places';
import type { Description, Endpoint } from './api';
import { GROUPS, badge, catTile, cityName, endIcon, endName, groupOf, lineOf, localName, nameOf, position, stopName, type Ctx } from './ctx';
import { debounce, fillEl, h, setAttr } from './dom';
import { fold, haltOf, matchName, type TextKey } from './i18n';
import { icon } from './icons';
import { isPhone, type Panel } from './panel';

type Field = 'from' | 'to';
type StopEnd = Extract<Endpoint, { kind: 'stop' }>;
const LIST_STEP = 40;

export class Explore {
  private field: Field | null = null; private q = ''; private found: Endpoint[] = []; private cursor = -1; private status: 'idle' | 'busy' | 'error' | 'done' = 'idle'; private seq = 0;
  private group: string | null = null; private shown = LIST_STEP; private card: Place | null = null; private stop: StopEnd | null = null; private desc: Description | null | 'wait' = 'wait'; private descSeq = 0;
  private all: Place[] = []; private sorted: Place[] = []; private rank = new Map<string, number>(); private scroll = 0; private eager = false; /* Enter came before the answer */
  private readonly ask = debounce(200, () => void this.query());

  constructor(private readonly c: Ctx, private readonly p: Panel) {
    c.on.on('changeCity', () => c.go('landing')).on<Field>('clear', (f) => { c.setEnd(f, null); this.open(f); this.input(f)?.focus(); }).on('swap', () => { const { from, to } = c.s; c.s.from = to; c.s.to = from; this.head(); this.body(); })
      .on<Field>('pick', (f) => { this.close(); c.pick(f); }).on<Field>('here', (f) => { this.close(); c.toast(c.i.t('locating'), 'locate'); c.locate(f); }).on<Endpoint>('choose', (e) => this.choose(e))
      .on<string | null>('group', (g) => { this.group = g; this.shown = LIST_STEP; this.body(); }).on<Place>('place', (x) => this.openPlace(x, true)).on('cardBack', () => this.closeCard()).on('more', () => { this.shown += LIST_STEP; this.body(); })
      .on<Endpoint>('goTo', (e) => this.goTo(e)).on<Endpoint>('startAt', (e) => { c.setEnd('from', e); this.closeCard(); if (c.s.to) c.findRoutes(); else if (isPhone()) p.to('half'); }).on<Place>('look', (x) => { c.act.flyTo(x); if (isPhone()) p.to('low'); }).on('ways', () => c.findRoutes()).on('fieldClose', () => this.close());
    p.head.addEventListener('focusin', (e) => { const f = (e.target as HTMLElement).dataset.field as Field | undefined; if (f && c.s.screen === 'explore') this.open(f); });
    p.head.addEventListener('input', (e) => { const t = e.target as HTMLInputElement; if (!t.dataset.field) return; this.q = t.value; this.cursor = -1; this.eager = false; const f = t.dataset.field as Field; if (c.s[f]) { c.s[f] = null; this.sides(); } this.instant(); if (this.q.trim()) this.ask(); else { this.ask.cancel(); this.seq++; } });
    p.head.addEventListener('keydown', (e) => this.key(e));
  }

  /** new part of the world */
  area() {
    const a = this.c.s.area; this.all = [...(a?.sights ?? [])].sort((x, y) => y.fame - x.fame); this.sorted = sightList(this.all, (x) => Math.hypot(x.x, x.z) / 1000) /* stations and ferry lines have a filter of their own */; if (!this.sorted.length) this.sorted = this.all; this.rank = new Map(this.sorted.map((x, k) => [x.id, k + 1])); this.group = null; this.card = this.stop = null; this.field = null; this.shown = LIST_STEP; this.scroll = 0;
  }
  render() { this.head(); this.body(); fillEl(this.p.foot); this.p.setLow(isPhone() ? 24 + this.p.head.offsetHeight : 0); }
  get busy() { return this.field !== null || this.card !== null || this.stop !== null; }
  /** Esc: one step back. false = nothing to close */
  escape() { if (this.field) { this.close(); return true; } if (this.card || this.stop) { this.closeCard(); return true; } return false; }

  // --- fields ---
  private input(f: Field) { return this.p.head.querySelector<HTMLInputElement>(`[data-field="${f}"]`); }
  private head() {
    const { c } = this, { i } = c, a = c.s.area!, row = (f: Field) => {
      const e = c.s[f], label = i.t(f === 'from' ? 'fromLabel' : 'toLabel');
      return h('div', { class: 'fld', 'data-f': f }, h('i', f === 'from' ? 'ring' : 'pin'), h('input', { type: 'text', 'data-field': f, id: `t3-${f}`, role: 'combobox', 'aria-label': label, 'aria-autocomplete': 'list', 'aria-controls': 't3-found', 'aria-expanded': 'false', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'search', placeholder: label, value: endName(c, e) }), h('button', { class: 'sq clear', a: 'clear', p: f, 'aria-label': `${i.t('clear')}: ${label}`, hidden: !e }, icon('close', 16)));
    };
    fillEl(this.p.head, h('div', 'city', h('div', 'city-t'), h('button', { class: 'btn', a: 'changeCity' }, h('span', null, i.t('changeCity')))),
      h('form', { class: 'ends', role: 'search', onsubmit: null }, row('from'), row('to'), h('button', { class: 'sq swap', a: 'swap', 'aria-label': i.t('swap'), title: i.t('swap') }, icon('swap', 20))));
    this.p.head.querySelector('form')!.addEventListener('submit', (e) => e.preventDefault()); this.title();
  }
  /** the town, headed by its own name and never by that of the country while that is on its way */
  title() {
    const { c } = this, a = c.s.area, box = this.p.head.querySelector('.city-t'); if (!a || !box) return; const country = c.i.country(a.country), wait = c.s.naming && !a.city, n = cityName(c, a);
    fillEl(box, wait ? h('h1', { class: 'gh-t', 'aria-label': c.i.t('buildingHere') }, h('i', 'gh')) : h('h1', { class: (n.length > 14 ? 'long' : '') || null }, n), h('p', null, a.city || wait ? country : ''));
    const list = this.p.body.querySelector('h2[data-in]'); if (list && a.city) list.textContent = c.i.t('sightsIn', { city: n });
  }
  /** clear buttons follow the state without touching the input that has the focus */
  private sides() { for (const f of ['from', 'to'] as Field[]) this.p.head.querySelector<HTMLElement>(`[data-f="${f}"] .clear`)!.hidden = !this.c.s[f]; }
  private open(f: Field) {
    if (this.field === f) return; this.field = f; this.q = ''; this.cursor = -1; this.found = []; this.status = 'idle'; if (this.card || this.stop) { this.card = this.stop = null; }
    this.p.el.dataset.search = f; this.input(f)?.select(); this.instant(); this.p.body.scrollTop = 0; if (isPhone()) this.p.to('full');
  }
  private close() { if (!this.field) return; this.field = null; this.q = ''; this.seq++; this.ask.cancel(); delete this.p.el.dataset.search; this.p.body.focus({ preventScroll: true }) /* closes the keyboard of a phone; a real one goes on in the list */; this.head(); this.body(); if (isPhone()) this.p.to('half'); }
  private choose(e: Endpoint) {
    const f = this.field ?? 'to', { c } = this; c.setEnd(f, e); this.field = null; this.q = ''; this.seq++; delete this.p.el.dataset.search; this.p.body.focus({ preventScroll: true }) /* closes the keyboard of a phone; a real one goes on in the list */; this.head(); this.body();
    if (c.s.from && c.s.to) c.findRoutes(); else if (isPhone()) this.p.to('half');
  }
  private goTo(e: Endpoint) {
    const { c } = this; c.setEnd('to', e); this.card = this.stop = null; this.head();
    if (c.s.from) c.findRoutes(); else { this.body(); this.input('from')?.focus(); }
  }

  // --- suggestions ---
  private key(e: KeyboardEvent) {
    const t = e.target as HTMLElement; if (!t.dataset.field || e.isComposing) return; // see Landing.key
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!this.found.length) return; e.preventDefault(); e.stopPropagation(); this.cursor = (this.cursor + (e.key === 'ArrowDown' ? 1 : -1) + this.found.length) % this.found.length; this.results(); this.p.body.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); const x = this.found[Math.max(0, this.cursor)]; if (x && (this.q.trim() || this.cursor >= 0)) this.choose(x); else this.eager = !x && this.status === 'busy'; }
  }
  private localHits(): Endpoint[] {
    const f = fold(this.q), other = this.c.s[this.field === 'from' ? 'to' : 'from'], skip = other?.kind === 'place' ? other.place.id : '';
    if (!f) return this.sorted.filter((p) => p.id !== skip).slice(0, 8).map((place) => ({ kind: 'place', place }));
    return this.all.map((p) => [p, matchName(f, p.name, ...Object.values(p.names ?? {}))] as const).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1] || b[0].fame - a[0].fame).slice(0, 12).map(([place]) => ({ kind: 'place', place }));
  }
  private instant() { this.found = this.localHits(); this.status = this.q.trim() ? 'busy' : 'idle'; this.results(); }
  private async query() {
    const n = ++this.seq, q = this.q.trim(); let more: Endpoint[] = [];
    try { more = await this.c.act.searchPlaces(q); this.status = 'done'; } catch { this.status = 'error'; }
    if (n !== this.seq || !this.field) return; const have = new Set<string>(), id = (e: Endpoint) => (e.kind === 'place' ? `p${e.place.id}` : e.kind === 'stop' ? `s${e.stop}` : `${e.label}${Math.round(e.x / 200)}${Math.round(e.z / 200)}`), all = [...this.localHits(), ...more].filter((e) => !have.has(id(e)) && have.add(id(e)));
    // sights, then stops, then streets; but a group whose names begin with the text goes before one that has it only somewhere inside: Enter takes the first
    const f = fold(q), hit = (e: Endpoint) => { const o = e.kind === 'place' ? e.place : e.kind === 'stop' ? this.c.act.transit().stops[e.stop] : { name: e.label ?? '', names: { en: this.c.act.latin(e.label ?? '') } }; return o ? Math.min(3, matchName(f, o.name, ...Object.values(o.names ?? {}))) : 0; };
    const part = (k: Endpoint['kind'], n: number) => { const l = all.filter((e) => e.kind === k).map((e) => [e, hit(e)] as const).sort((a, b) => b[1] - a[1]); return { best: Math.min(2, l[0]?.[1] ?? 0) /* the start of any word will do */, list: l.slice(0, n).map((x) => x[0]) }; };
    this.found = [part('place', 10), part('stop', 8), part('point', 8)].sort((a, b) => b.best - a.best).flatMap((g) => g.list); const first = this.found[0]; if (this.eager && first) { this.eager = false; this.choose(first); return; } this.results();
  }
  private results() {
    const { c } = this, { i } = c, f = this.field; if (!f) return; const from = position(c, c.s[f === 'from' ? 'to' : 'from']); let last = '';
    const rows = this.found.flatMap((e, k) => {
      const head: TextKey = !this.q.trim() ? 'suggestions' : e.kind === 'place' ? 'grpSights' : e.kind === 'stop' ? 'grpStops' : 'grpStreets', title = head !== last ? h('h3', { role: 'presentation' }, i.t(head)) : null; last = head;
      const at = position(c, e), d = from && at ? i.dist(Math.hypot(from.x - at.x, from.z - at.z)) : '', loc = e.kind === 'place' ? localName(c, e.place) : '';
      const lines = e.kind === 'stop' ? (e.lines ?? []).slice(0, 4).map((l) => { const x = lineOf(c, l); return x && badge(c, x, x.mode); }) : null;
      return [title, h('button', { class: 'opt', role: 'option', id: `t3-f${k}`, tabindex: -1, 'aria-selected': k === this.cursor, a: 'choose', p: e }, e.kind === 'place' ? catTile(e.place.cat, 36) : h('span', 'tile plain', icon(endIcon(e), 22)),
        h('span', 'opt-t', h('b', null, endName(c, e)), h('small', null, e.kind === 'place' ? [loc && h('span', { dir: 'auto' }, loc), i.t(e.place.cat)] : lines), d && h('small', 'far', d)))];
    });
    fillEl(this.p.body, h('div', 'quick', h('button', { class: 'btn', a: 'pick', p: f }, icon('map', 20), i.t('pickMap')), f === 'from' && !this.c.init.packed && h('button', { class: 'btn', a: 'here', p: f }, icon('locate', 20), i.t('useLocation'))),
      h('div', { id: 't3-found', class: 'opts flat', role: 'listbox', 'aria-label': i.t(f === 'from' ? 'fromLabel' : 'toLabel') }, rows),
      this.status === 'busy' && h('div', { class: 'seek', role: 'status' }, h('div', 'runner', h('i')), !this.found.length && h('p', null, i.t('seeking'))), this.status === 'done' && !this.found.length && h('p', 'note', i.t('noMatch', { q: this.q.trim() })), this.status === 'error' && h('p', 'note', i.t('searchErr')));
    for (const x of ['from', 'to'] as Field[]) { const el = this.input(x); if (el) { setAttr(el, 'aria-expanded', String(x === f && this.found.length > 0)); setAttr(el, 'aria-activedescendant', x === f && this.cursor >= 0 ? `t3-f${this.cursor}` : null); } }
  }

  // --- list of sights ---
  private body() {
    if (this.field) return this.results(); if (this.card) return this.drawCard(); if (this.stop) return this.drawStop();
    const { c } = this, { i } = c, a = c.s.area; if (!a) return; const start = position(c, c.s.from);
    const groups = GROUPS.map((g) => [g, this.all.filter((p) => g.cats.includes(p.cat)).length] as const).filter((g) => g[1] > 0), list = this.group ? this.all.filter((p) => groupOf(p.cat).key === this.group) : this.sorted, keep = this.p.body.firstChild ? this.p.body.scrollTop : 0;
    fillEl(this.p.body,
      c.s.from && c.s.to && h('div', 'quick', h('button', { class: 'btn go wide', a: 'ways' }, i.t('showWays'))),
      h('h2', { 'data-in': '' }, a.city ? i.t('sightsIn', { city: cityName(c, a) }) : i.t('sightsHere')),
      !this.sorted.length && h('p', 'note', i.t('noSights')),
      groups.length > 1 && h('div', { class: 'chips', role: 'group' }, h('button', { class: 'chip', a: 'group', p: null, 'aria-pressed': this.group === null }, i.t('cAll')), groups.map(([g]) => h('button', { class: 'chip', a: 'group', p: g.key, 'aria-pressed': this.group === g.key }, icon(g.icon, 18), i.t(g.key)))),
      h('ol', 'sights', list.slice(0, this.shown).map((p) => { const loc = localName(c, p), d = start ? i.dist(Math.hypot(start.x - p.x, start.z - p.z)) : ''; return h('li', null, h('button', { class: 'sight', a: 'place', p }, h('span', { class: 'no', dir: 'ltr' }, this.rank.get(p.id)), catTile(p.cat, 44), h('span', 'opt-t', h('b', null, nameOf(c, p)), h('small', null, h('span', null, i.t(p.cat)), loc && h('span', { dir: 'auto' }, loc)), d && h('small', 'far', d)))); })),
      list.length > this.shown && h('div', 'quick', h('button', { class: 'btn wide', a: 'more' }, icon('chevron', 18), `${i.t('panelMore')} (${i.num(list.length - this.shown)})`)));
    if (this.scroll || keep) this.p.body.scrollTop = this.scroll || keep; /* asking and setting for nothing makes the browser lay out the whole page here */ this.scroll = 0;
  }

  // --- cards ---
  openPlace(p: Place, fly: boolean) {
    this.field = null; delete this.p.el.dataset.search; if (!this.card && !this.stop) this.scroll = this.p.body.scrollTop; this.card = p; this.stop = null; this.desc = 'wait'; this.head(); this.body(); this.p.body.scrollTop = 0; if (fly) this.c.act.flyTo(p); if (isPhone()) this.p.to('half'); this.p.body.focus({ preventScroll: true });
    const n = ++this.descSeq; this.c.act.describe(p).catch(() => null).then((d) => { if (n !== this.descSeq || this.card !== p) return; this.desc = d; this.body(); });
  }
  openStop(e: StopEnd) { this.field = null; delete this.p.el.dataset.search; this.stop = e; this.card = null; this.head(); this.body(); this.p.body.scrollTop = 0; if (isPhone()) this.p.to('half'); }
  closeCard() { const s = this.scroll; this.card = this.stop = null; this.descSeq++; this.scroll = s; this.head(); this.body(); }
  /** the language changed: names and description have to be asked for again */
  relang() { if (this.card) { const p = this.card, s = this.scroll; this.openPlace(p, false); this.scroll = s; } }
  private drawCard() {
    const { c } = this, { i } = c, p = this.card!, loc = localName(c, p), start = position(c, c.s.from), d = start ? Math.hypot(start.x - p.x, start.z - p.z) : 0, end: Endpoint = { kind: 'place', place: p }, a = c.s.area!, de = this.desc;
    fillEl(this.p.body, h('article', 'card', h('div', 'card-top', h('button', { class: 'sq', a: 'cardBack', 'aria-label': i.t('back') }, icon('back', 22, 'flip')), h('span', 'card-cat', i.t(p.cat)), h('span', 'grow'), h('span', 'card-rank', a.city && this.rank.has(p.id) ? i.t('rankIn', { n: this.rank.get(p.id)!, city: cityName(c, a) }) : '')),
      h('div', 'card-name', catTile(p.cat, 52), h('h2', null, nameOf(c, p))),
      h('div', 'acts', h('button', { class: 'btn go', a: 'goTo', p: end }, icon('arrive', 22), i.t('takeMe')), h('button', { class: 'btn', a: 'startAt', p: end }, icon('start', 20), i.t('startHere')), h('button', { class: 'btn', a: 'look', p }, icon('eye', 20), i.t('lookAt'))),
      (loc || p.height || d > 30) && h('dl', 'facts', loc && [h('dt', null, i.t('localSigns')), h('dd', { dir: 'auto', class: 'signs' }, loc)], !!p.height && p.height >= 8 && h('dd', null, icon('tower', 18), i.t('heightM', { n: i.metres(p.height) })), d > 30 && h('dd', null, icon('distance', 18), i.t('distFrom', { d: i.dist(d) }))),
      de === 'wait' ? h('div', { class: 'ghost', role: 'status', 'aria-label': i.t('descLoading') }, h('i'), h('i'), h('i')) : de ? h('div', 'desc', h('p', { dir: 'auto' }, de.text), h('p', 'src', `${i.t('source')}: `, h('a', { href: safeUrl(de.url), target: '_blank', rel: 'noopener' }, de.source, icon('external', 13)), ', ', de.licenceUrl ? h('a', { href: safeUrl(de.licenceUrl), target: '_blank', rel: 'license noopener' }, de.licence) : de.licence)) : h('p', 'note', i.t('descNone'))));
  }
  private drawStop() {
    const { c } = this, { i } = c, e = this.stop!, lines = (e.lines ?? c.act.transit().stops[e.stop]?.lines ?? []).map((l) => lineOf(c, l)).filter((x) => x !== null);
    fillEl(this.p.body, h('article', 'card', h('div', 'card-top', h('button', { class: 'sq', a: 'cardBack', 'aria-label': i.t('back') }, icon('back', 22, 'flip')), h('span', 'card-cat', i.t(({ stop: 'stopPlain', station: 'station', rail: 'station', pier: 'pier' } as const)[haltOf(e.mode ?? c.act.transit().stops[e.stop]?.mode)]))),
      h('div', 'card-name', h('span', { class: 'tile', style: 'width:52px;height:52px' }, icon(endIcon(e), 30)), h('h2', { dir: 'auto' }, stopName(c, e.stop, e.name))),
      h('div', 'acts', h('button', { class: 'btn go', a: 'goTo', p: e }, icon('arrive', 22), i.t('takeMe')), h('button', { class: 'btn', a: 'startAt', p: e }, icon('start', 20), i.t('startHere'))),
      lines.length > 0 && [h('h3', null, i.t('linesHere')), h('ul', 'lines', lines.slice(0, 24).map((l) => h('li', null, badge(c, l, l.mode), h('span', { dir: 'auto' }, nameOf(c, { name: l.name, names: { en: l.nameEn } })))))]));
  }
}
/** links come from data: only web addresses are allowed */
export const safeUrl = (u: string) => (/^https?:\/\//i.test(u) ? u : '#');
