/** The poster: city search, popular cities, "use my location", the building progress and blocking problems. */
import type { City } from '../contracts';
import type { LoadStage, Problem } from './api';
import { POPULAR } from './cities';
import { cityName, nameOf, type Ctx } from './ctx';
import { debounce, fillEl, h, setAttr, setText } from './dom';
import { LANGS, fold, matchName, type TextKey } from './i18n';
import { icon, logoMark } from './icons';
import { poster } from './poster';

/** stations of the progress line, with the share of the whole that each step is expected to take (see LoadStage in api.ts) */
const STAGES: [LoadStage, TextKey, number][] = [['data', 'stData', 0], ['world', 'stWorld', 0.35], ['transit', 'stTransit', 0.75], ['finish', 'stFinish', 0.88], ['ready', 'stReady', 1]];
export const brand = () => h('span', { class: 'brand', dir: 'ltr' }, logoMark(), h('span', 'word', 'Touristic', h('b', null, '3D')));
/** language menu: a native select, so it works with every keyboard, screen reader and phone */
export function langSelect(c: Ctx, cls = '') {
  const s = h('select', { 'aria-label': c.i.t('language'), 'data-c': 'lang' }, ...LANGS.map(([k, n]) => h('option', { value: k, lang: k, selected: k === c.i.lang }, n)));
  return h('label', `pickbox ${cls}`, icon('globe', 20), s, icon('chevron', 16));
}

export class Landing {
  readonly el: HTMLElement; private readonly art = poster(); private readonly body = h('div', 'land-body'); private readonly top = h('header', 'land-top');
  private state: 'search' | 'build' | 'problem' = 'search'; private q = ''; private list: City[] = []; private cursor = -1; private status: 'idle' | 'busy' | 'error' | 'done' = 'idle'; private seq = 0;
  private frac = 0; private stage: LoadStage = 'data'; private name = ''; private bar: HTMLElement | null = null; private stops: HTMLElement[] = []; private now: HTMLElement | null = null; private pct: HTMLElement | null = null;
  private trouble: { kind: Problem; retry?: () => void } | null = null; private readonly ask: ReturnType<typeof debounce<[]>>;

  constructor(private readonly c: Ctx) {
    this.el = h('section', 'land', this.art, this.top, this.body);
    this.ask = debounce(180, () => void this.query());
    c.on.on<City>('city', (p) => this.choose(p)).on('landLocate', () => this.locate()).on('landRetry', () => { const r = this.trouble?.retry; this.trouble = null; if (r) r(); else this.search(); }).on('landSearch', () => this.search()).on('landBack', () => c.go('explore'));
    this.el.addEventListener('input', (e) => { const t = e.target as HTMLInputElement; if (t.id !== 't3-city') return; this.q = t.value; this.cursor = -1; if (!this.q.trim()) { this.ask.cancel(); this.seq++; this.list = []; this.status = 'idle'; this.options(); } else { this.instant(); this.ask(); } });
    this.el.addEventListener('keydown', (e) => this.key(e));
    this.render();
  }

  // --- states ---
  search() { this.state = 'search'; this.trouble = null; this.q = ''; this.list = []; this.status = 'idle'; this.render(); this.focus(); }
  focus() { if (matchMedia('(pointer: fine)').matches) this.el.querySelector<HTMLInputElement>('#t3-city')?.focus({ preventScroll: true }); }
  build(name: string) { this.state = 'build'; this.name = name; this.frac = 0; this.stage = 'data'; this.render(); this.c.say(this.title()); }
  progress(f: number, stage: LoadStage, name?: string) {
    if (this.state !== 'build') this.build(name ?? this.name); else if (name && name !== this.name) { this.name = name; this.render(); }
    this.frac = Math.max(0, Math.min(1, f)); if (stage !== this.stage) { this.stage = stage; this.c.say(this.c.i.t(STAGES.find((s) => s[0] === stage)![1])); } this.paint();
  }
  problem(kind: Problem, retry?: () => void) { this.state = 'problem'; this.trouble = { kind, retry }; this.render(); }
  get building() { return this.state === 'build'; }
  private title() { return this.name ? this.c.i.t('settingUp', { city: this.name }) : this.c.i.t('buildingHere'); }

  private choose(p: City) { this.c.openCity(p); }
  private locate() { this.c.toast(this.c.i.t('locating'), 'locate'); this.c.locate('from'); }

  // --- search ---
  private instant() { const f = fold(this.q); this.list = f ? POPULAR.filter((x) => matchName(f, x.name, ...Object.values(x.names ?? {})) >= 2) : []; this.status = 'busy'; this.options(); }
  private async query() {
    const n = ++this.seq; this.status = 'busy';
    try { const r = await this.c.act.searchCities(this.q.trim()); if (n !== this.seq || this.state !== 'search') return; this.list = r.slice(0, 8); this.status = 'done'; } catch { if (n !== this.seq) return; this.list = []; this.status = 'error'; }
    this.options();
  }
  private key(e: KeyboardEvent) {
    if ((e.target as Element).id !== 't3-city') return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!this.list.length) return; e.preventDefault(); this.cursor = (this.cursor + (e.key === 'ArrowDown' ? 1 : -1) + this.list.length) % this.list.length; this.options(); }
    else if (e.key === 'Enter') { const p = this.list[Math.max(0, this.cursor)]; if (p) { e.preventDefault(); this.choose(p); } }
    else if (e.key === 'Escape' && this.q) { e.stopPropagation(); this.q = ''; (e.target as HTMLInputElement).value = ''; this.list = []; this.status = 'idle'; this.options(); }
  }
  private options() {
    const box = this.el.querySelector<HTMLElement>('#t3-cities'), inp = this.el.querySelector<HTMLInputElement>('#t3-city'); if (!box || !inp) return; const { i } = this.c;
    const none = this.status === 'done' && !this.list.length, open = this.list.length > 0 || none || this.status === 'error';
    fillEl(box, this.list.map((p, k) => { const n = nameOf(this.c, p), loc = p.name !== n ? p.name : ''; return h('button', { class: 'opt', role: 'option', id: `t3-c${k}`, tabindex: -1, 'aria-selected': k === this.cursor, a: 'city', p }, icon('suitcase', 22), h('span', 'opt-t', h('b', null, n), h('small', null, [loc, p.region, i.country(p.country)].filter(Boolean).join(', ')))); }),
      none && h('p', 'opt-note', i.t('cityNone', { q: this.q.trim() })), this.status === 'error' && h('p', 'opt-note', i.t('cityErr')));
    box.hidden = !open; setAttr(inp, 'aria-expanded', String(open)); setAttr(inp, 'aria-activedescendant', this.cursor >= 0 ? `t3-c${this.cursor}` : null);
  }

  // --- drawing ---
  render() {
    const { c } = this, { i } = c; this.el.dataset.state = this.state; this.art.classList.toggle('run', this.state === 'build');
    fillEl(this.top, brand(), h('span', 'grow'), langSelect(c, 'on-blue'));
    this.bar = this.now = this.pct = null; this.stops = [];
    if (this.state === 'search') {
      fillEl(this.body, h('h1', null, i.t('landTitle')), h('p', 'lead', i.t('landSub')),
        h('div', 'combo', h('label', { class: 'field', for: 't3-city' }, icon('search', 24), h('span', 'sr', i.t('cityLabel')), h('input', { id: 't3-city', type: 'text', role: 'combobox', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'go', placeholder: i.t('cityPh'), 'aria-controls': 't3-cities', 'aria-expanded': 'false', 'aria-autocomplete': 'list', value: this.q })),
          h('div', { id: 't3-cities', class: 'opts', role: 'listbox', 'aria-label': i.t('cityLabel'), hidden: true }),
          h('button', { class: 'btn on-blue', a: 'landLocate' }, icon('locate', 20), i.t('useLocation'))),
        c.s.area && h('div', 'land-row', h('button', { class: 'btn on-blue', a: 'landBack' }, icon('back', 20, 'flip'), i.t('backTo', { city: cityName(c, c.s.area) }))),
        h('div', { class: 'tags', role: 'group', 'aria-label': i.t('popular') }, POPULAR.map((p) => h('button', { class: 'tag', a: 'city', p }, nameOf(c, p)))));
      this.options();
    } else if (this.state === 'build') {
      this.pct = h('b', { class: 'pct', dir: 'ltr' }); this.bar = h('i', 'fill'); this.now = h('p', 'stage-now');
      this.stops = STAGES.map(([, k]) => h('li', null, h('span', null, i.t(k))));
      fillEl(this.body, h('h1', 'small', this.title()), h('div', { class: 'strip-sign', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-label': this.title() }, h('div', 'strip-head', this.now, this.pct), h('div', 'track', this.bar), h('ol', null, this.stops)), h('p', 'lead', i.t('buildNote')));
      this.paint();
    } else {
      const k: TextKey = this.trouble?.kind === 'offline' ? 'problemOffline' : this.trouble?.kind === 'webgl' ? 'problemWebgl' : 'problemLoad';
      fillEl(this.body, h('h1', 'small', i.t('problemTitle')), h('div', { class: 'strip-sign trouble', role: 'alert' }, icon('warn', 32), h('p', null, i.t(k)), this.trouble?.kind !== 'webgl' && h('div', 'land-row', h('button', { class: 'btn go', a: 'landRetry' }, icon('replay', 20), i.t('retry')), h('button', { class: 'btn', a: 'landSearch' }, i.t('otherCity')))));
    }
  }
  private paint() {
    if (!this.bar) return; const at = STAGES.findIndex((s) => s[0] === this.stage), pct = Math.round(this.frac * 100);
    const a = STAGES[at][2], b = STAGES[at + 1]?.[2] ?? 1, part = at === 4 ? 0 : Math.max(0, Math.min(1, (this.frac - a) / (b - a)));
    this.bar.style.transform = `scaleX(${(at + part) / 4})`; setText(this.pct!, this.c.i.percent(pct / 100)); setText(this.now!, this.c.i.t(STAGES[at][1])); setAttr(this.bar.closest('.strip-sign')!, 'aria-valuenow', String(pct));
    this.stops.forEach((s, k) => { s.className = k < at || this.stage === 'ready' ? 'done' : k === at ? 'now' : ''; });
  }
}
