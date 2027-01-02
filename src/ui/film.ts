/**
 * The film from above, as the visitor holds it in the hand: one sentence for what happens now, the way as a bar of steps with the same
 * numbers as the pins on the map, play and pause, and at the end what one may want next. On phones it lies in the sheet, on wide screens below the picture.
 */
import type { RouteOption } from '../contracts';
import type { TourState } from './api';
import { lineOf, paint, type Ctx } from './ctx';
import { fillEl, h, setAttr, setText } from './dom';
import { icon, swapIcon } from './icons';
import { FilmBar, filmSteps, type FilmStep } from './steps';
import { aboutDur, plainWords, subOf, titleOf, wordsFor, type Words } from './words';

/** the last stretch of a ride already says where to get off: getting off itself is over in a second */
const SOON = 0.72;

export class Film {
  readonly el = h('section', { class: 'film', hidden: true }); /** lie on the picture, just above what covers it */ readonly fabs = h('div', { class: 'fabs', hidden: true });
  steps: FilmStep[] = []; /** the step of now */ at = -1;
  private s: TourState | null = null; private tourRef: unknown = null; private bar: FilmBar | null = null; private width = 0; private key = ''; private lastX = -1; private lastMin = ''; private over = false; private playing: boolean | null = null; private astray = false; private exact = true; private drag: { x: number; moved: boolean } | null = null;
  private tile!: HTMLElement; private title!: HTMLElement; private sub!: HTMLElement; private playBtn!: HTMLElement; private reel!: HTMLElement; private track!: HTMLElement; private head!: HTMLElement; private mins!: HTMLElement; private end!: HTMLElement; private run!: HTMLElement; private back!: HTMLElement; private bars: { el: HTMLElement; k: number }[] = [];
  private readonly ro = new ResizeObserver(() => { const w = this.track?.clientWidth ?? 0; if (w && w !== this.width) { this.width = w; this.build(); } this.c.layout(); });

  constructor(private readonly c: Ctx, private readonly onStep: (i: number) => void) {
    c.on.on('filmToggle', () => this.toggle()).on('filmBack', () => c.act.tourPlay(true)).on('closer', () => { const r = c.s.route; if (r) c.start(r, this.s?.frame.leg ?? 0); }).on<number>('filmStep', (k) => this.jump(k))
      .on('wayBack', () => { const { from, to } = c.s; c.s.from = to; c.s.to = from; c.findRoutes(); }).on('another', () => { const { to } = c.s; c.setEnd('from', to); c.setEnd('to', null); c.go('explore'); if (to?.kind === 'place') c.act.flyTo(to.place); });
    this.ro.observe(this.el); this.render();
  }
  dispose() { this.ro.disconnect(); }

  // --- drawing ---
  /** everything anew, e.g. in another language */
  render() {
    const { i } = this.c; this.tile = h('span', 'fm-i'); this.title = h('p', 'fm-t'); this.sub = h('p', 'fm-s'); this.playBtn = h('button', { class: 'sq big', a: 'filmToggle' }, icon('pause', 24)); this.track = h('div', 'segs'); this.head = h('i', 'fm-at'); this.mins = h('span', { class: 'fm-min', 'aria-hidden': 'true' }); this.run = h('div', { class: 'runner fm-run', hidden: true }, h('i'));
    this.reel = h('div', { class: 'reel', role: 'slider', tabindex: 0, dir: 'ltr', 'aria-label': i.t('timeline'), 'aria-valuemin': 0 }, this.track, this.head);
    this.reel.addEventListener('pointerdown', (e) => this.down(e)); this.reel.addEventListener('pointermove', (e) => this.move(e)); this.reel.addEventListener('pointerup', (e) => this.up(e)); this.reel.addEventListener('pointercancel', () => { this.drag = null; });
    this.end = h('div', { class: 'fm-end', hidden: true }, h('button', { class: 'btn go', a: 'filmToggle' }, icon('replay', 19), i.t('playAgain')), h('button', { class: 'btn', a: 'closer' }, icon('eye', 19), i.t('closer')), h('button', { class: 'btn', a: 'wayBack' }, icon('swap', 19), i.t('wayBack')), h('button', { class: 'btn', a: 'another' }, icon('suitcase', 19), i.t('anotherPlace')));
    fillEl(this.el, this.run, h('div', { class: 'fm-say', a: 'sheet' }, this.tile, h('div', 'fm-m', this.title, this.sub)), h('div', 'fm-row', this.playBtn, this.reel, this.mins), this.end);
    this.back = h('button', { class: 'btn go', a: 'filmBack', hidden: true }, icon('locate', 20), i.t('backToWay')); fillEl(this.fabs, this.back, h('button', { class: 'btn', a: 'closer' }, icon('eye', 20), i.t('closer')));
    this.key = this.lastMin = ''; this.lastX = this.at = -1; this.tourRef = null; this.playing = null; this.bars = []; const s = this.s; if (s) this.tour(s);
  }
  /** nothing to show yet: the place of the film with words in it */
  wait() {
    this.s = null; this.tourRef = null; this.key = ''; this.at = -1; this.steps = []; this.bar = null; this.bars = []; this.el.hidden = false; this.fabs.hidden = true; this.el.dataset.state = 'wait'; this.end.hidden = true; this.run.hidden = false; fillEl(this.tile, icon('map', 26)); delete this.tile.dataset.n; this.tile.dataset.tone = 'open'; setText(this.title, this.c.i.t('searching')); fillEl(this.sub, h('i', 'gh')); fillEl(this.track); setText(this.mins, '');
  }
  /** it has left the view of the whole way */
  get under() { return !!this.s && this.s.frame.part !== 'open'; }
  none() { this.s = null; this.tourRef = null; this.el.hidden = this.fabs.hidden = true; }
  /** the steps, once the film of this way is there */
  of(r: RouteOption) { return this.s?.route.id === r.id ? this.steps : []; }

  private build() {
    const s = this.s; if (!s || !this.width) return; const { c } = this, B = this.bar = new FilmBar(this.steps, this.width), legs = this.way(s).legs; this.lastX = -1;
    /** "11′" on a narrow phone, and then everywhere: no number at all would look as if it took no time */
    let tight = false; const make = () => this.steps.map((p, k) => {
      const { x, w } = B.box[k], room = w - B.gap, l = legs[p.leg], at = `left:${x.toFixed(1)}px;width:${room.toFixed(1)}px`; if (p.part !== 'walk' && p.part !== 'ride') return { el: h('div', { class: `rl pin-n${p.part === 'arrive' ? ' goal' : ''}`, style: at }, h('b', null, room > 13 ? p.n || '' : '')), k: -1 };
      const min = c.i.minutes(p.part === 'ride' ? l.duration - (l.wait ?? 0) : l.duration), line = p.part === 'ride' ? lineOf(c, l.line) : null, q = p.part === 'ride' ? paint(line, l.mode) : null, ref = line?.ref ?? '', chip = q && (ref && ref.length * 8 + 12 < room + 10 ? h('span', { class: 'chipl', style: `background:${q.bg};color:${q.fg}` }, ref) : icon(l.mode ?? 'bus', 18)), used = chip ? (ref ? ref.length * 8 + 18 : 24) : 20, fits = (t: string) => room - used + 4 > t.length * 7.4 /* the pin behind it stands lower */, brief = min.replace(/^\D*(\d+)\D*$/, '$1′'), told = tight ? brief : min; if (!fits(min) && fits(brief)) tight = true;
      return { el: h('div', { class: `rl ${p.part}`, style: `${at}${q ? `;--line:${q.bg}` : ''}` }, h('span', 'st-l', chip ?? (room > 15 && icon('walk', 17)), fits(told) && h('small', null, told)), h('i', 'ln'), h('i', 'ln on')), k: -1 };
    });
    this.bars = make(); if (tight) this.bars = make(); fillEl(this.track, this.bars.map((b) => b.el)); setAttr(this.reel, 'aria-valuemax', String(Math.round(s.tour.length)));
  }

  // --- every frame ---
  tour(s: TourState | null) {
    if (!s) { this.s = null; return; } this.s = s; const { c } = this, T = s.tour, f = s.frame.f;
    if (T !== this.tourRef) { this.tourRef = T; this.steps = filmSteps(T); this.el.hidden = this.fabs.hidden = false; this.el.dataset.state = 'on'; this.width = this.track.clientWidth; this.key = ''; this.at = -1; this.playing = null; this.build(); this.onStep(-1); }
    if (this.exact !== s.exact || this.run.hidden !== s.exact) { this.exact = s.exact; this.run.hidden = s.exact; }
    const over = !s.playing && f >= T.length - 0.02; if (s.playing !== this.playing || over !== this.over || s.astray !== this.astray) this.marks(s, over);
    if (!this.width) { const w = this.track.clientWidth; if (w) { this.width = w; this.build(); } } this.place(f); this.text(s);
  }
  private marks(s: TourState, over: boolean) {
    const { i } = this.c, t = i.t(over ? 'playAgain' : s.playing ? 'pause' : 'play'); this.playing = s.playing; this.astray = s.astray; swapIcon(this.playBtn.querySelector('svg')!, over ? 'replay' : s.playing ? 'pause' : 'play'); for (const k of ['aria-label', 'title']) setAttr(this.playBtn, k, t);
    this.back.hidden = !s.astray; if (over !== this.over) { this.over = over; this.el.classList.toggle('over', over); } this.end.hidden = !over; this.fabs.classList.toggle('over', over); this.c.layout();
  }
  private place(f: number) {
    const B = this.bar; if (!B) return; const x = Math.round(B.toX(f) * 4) / 4, { i, k } = B.at(f); if (x !== this.lastX) { this.lastX = x; this.head.style.transform = `translateX(${x}px)`; }
    this.bars.forEach((b, j) => { const v = j < i ? 1 : j > i ? 0 : this.steps[j].part === 'walk' || this.steps[j].part === 'ride' ? Math.round(k * 200) / 200 : 1; if (v !== b.k) { b.k = v; b.el.style.setProperty('--k', String(v)); b.el.classList.toggle('done', v >= 1); } });
    if (i !== this.at) { this.at = i; this.bars.forEach((b, j) => b.el.classList.toggle('now', j === i)); this.reel.classList.toggle('at-pin', this.bars[i]?.el.classList.contains('pin-n') ?? false); this.onStep(i); }
  }
  /** the way as it stands in the list: after a look from the street the app may hand over a copy with the minutes of the walk, and the card and the sentence would differ */
  private way(s: TourState) { return this.c.s.routes.find((r) => r.id === s.route.id) ?? s.route; }
  private text(s: TourState) {
    const { c } = this, r = this.way(s), q = s.frame, step = this.steps[this.at], part = q.part === 'open' ? 'open' : q.part === 'ride' && q.k > SOON ? 'off' : step?.part ?? q.part, leg = q.part === 'open' ? 0 : step?.leg ?? q.leg, key = `${part}${leg}`, trip = s.tour.pieces[s.tour.pieces.length - 1].t1, m = c.i.minutes(Math.max(60, q.trip * Math.min(1, r.duration / Math.max(1, trip)) /* never 26 of 25 */)).replace(/\D+/g, ''), min = part === 'open' ? aboutDur(c, r) : `${m} / ${aboutDur(c, r)}`;
    if (min !== this.lastMin) { this.lastMin = min; setText(this.mins, min); setAttr(this.reel, 'aria-valuenow', String(Math.round(q.f))); } if (key === this.key) return; this.key = key;
    const w = wordsFor(c, r, part, leg), n = part === 'off' ? this.steps.find((p) => p.part === 'off' && p.leg === leg)?.n : part === 'open' ? 0 : step?.n; this.say(w, n ?? 0); setAttr(this.reel, 'aria-valuetext', plainWords(c, w)); c.say(plainWords(c, w));
  }
  private say(w: Words, n: number) {
    this.tile.dataset.tone = w.tone; fillEl(this.tile, n ? h('b', null, n) : icon(w.icon, 28)); setAttr(this.tile, 'data-n', n ? '' : null); const long = w.title.length + w.sub.length; this.title.classList.toggle('long', long > 44); fillEl(this.title, titleOf(this.c, w, true)); fillEl(this.sub, subOf(w)); this.sub.classList.toggle('two', this.title.offsetHeight < 30) /* a title of one line leaves room for the names of the streets */;
  }

  // --- commands ---
  toggle() { const s = this.s; if (s) this.c.act.tourPlay(this.over || !s.playing); }
  jump(k: number) { const p = this.steps[k]; if (p) this.c.act.tourTo(p.t0); }
  /** one step or some seconds of the film */
  nudge(d: 1 | -1, step: boolean) { const s = this.s; if (!s) return; if (step) this.jump(Math.max(0, Math.min(this.steps.length - 1, d < 0 && s.frame.f - (this.steps[this.at]?.t0 ?? 0) > 1.5 ? this.at : this.at + d))); else this.c.act.tourTo(Math.max(0, Math.min(s.tour.length, s.frame.f + d * 2))); }
  private down(e: PointerEvent) { if (!this.bar || e.button > 0) return; this.reel.setPointerCapture(e.pointerId); this.drag = { x: e.clientX, moved: false }; }
  private atX(e: PointerEvent) { return this.bar!.toT(e.clientX - this.track.getBoundingClientRect().left); }
  private move(e: PointerEvent) { const d = this.drag; if (!d || !this.bar) return; if (!d.moved && Math.abs(e.clientX - d.x) < 5) return; d.moved = true; this.reel.classList.add('drag'); this.c.act.tourTo(this.atX(e), true); }
  /** a tap goes to the beginning of that step, a drag to exactly there */
  private up(e: PointerEvent) { const d = this.drag; this.drag = null; this.reel.classList.remove('drag'); if (!d || !this.bar) return; if (d.moved) this.c.act.tourTo(this.atX(e)); else this.jump(this.bar.at(this.atX(e)).i); }
}
