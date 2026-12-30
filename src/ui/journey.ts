/**
 * Everything on screen while the trip plays: the sign with the current instruction, the line diagram of the next stops, a tip,
 * and the player with the trip as a line diagram. Text is refreshed about ten times a second, only the play head moves every frame.
 */
import type { CameraMode, Leg, Mode, RouteOption } from '../contracts';
import type { Playback } from './api';
import { badge, lineOf, paint, stopName, type Ctx } from './ctx';
import { fillEl, h, setAttr, setText } from './dom';
import { guideFor, type Guide } from './guide';
import type { TextKey } from './i18n';
import { camIcon, icon, modeIcon, swapIcon } from './icons';
import { legMode } from './strip';
import { tipFor, type Tip } from './tips';

export const SPEEDS = [0.5, 1, 2, 4, 8];
export const CAMERAS: [CameraMode, TextKey][] = [['tps', 'camTps'], ['fps', 'camFps'], ['bird', 'camBird'], ['cinema', 'camCinema'], ['free', 'camFree']];
const TIP_MIN = 4000, TIP_MAX = 11000, TEXT_EVERY = 100;
const speedText = (c: Ctx, v: number) => `${c.i.num(v, 1)}×`;

/** time <-> place on the track. Short legs get a minimum width, so the scale is linear per leg only. */
class Scale {
  private readonly t: number[] = [0]; private readonly x: number[] = [0];
  constructor(legs: Leg[], duration: number, width: number) {
    const dur = legs.map((l, k) => Math.max(0.01, (legs[k + 1]?.t0 ?? duration) - l.t0)), min = legs.map((l) => Math.min(0.9 / legs.length, (l.kind === 'ride' ? 40 : 22) / Math.max(width, 1))), w = dur.map(() => 0), fixed = new Set<number>();
    for (let again = true; again;) {
      again = false; const room = 1 - [...fixed].reduce((s, k) => s + min[k], 0), sum = dur.reduce((s, d, k) => s + (fixed.has(k) ? 0 : d), 0);
      dur.forEach((d, k) => { if (fixed.has(k)) { w[k] = min[k]; return; } w[k] = (d / sum) * room; if (w[k] < min[k]) { fixed.add(k); again = true; } });
    }
    let t = 0, x = 0; dur.forEach((d, k) => { t += d; x += w[k]; this.t.push(t); this.x.push(x); });
  }
  span(k: number): [number, number] { return [this.x[k], this.x[k + 1]]; }
  private map(v: number, a: number[], b: number[]) { let k = 0; while (k < a.length - 2 && v > a[k + 1]) k++; return b[k] + ((v - a[k]) / Math.max(1e-9, a[k + 1] - a[k])) * (b[k + 1] - b[k]); }
  toX(t: number) { return Math.max(0, Math.min(1, this.map(t, this.t, this.x))); }
  toT(x: number) { return this.map(Math.max(0, Math.min(1, x)), this.x, this.t); }
}

export class Journey {
  readonly el = h('div', 'hud');
  private readonly sign = h('div', 'sign plate'); private readonly next = h('div', 'next'); private readonly tip = h('div', { class: 'tip', role: 'note' }); private readonly deck = h('div', 'deck');
  private p: Playback | null = null; private route: RouteOption | null = null; private legsRef: Leg[] | null = null; private duration = 0; private scale: Scale | null = null; private width = 0; private lastX = -1; private lastText = 0; private forced = true;
  private track!: HTMLElement; private head!: HTMLElement; private veil!: HTMLElement; private scrub!: HTMLElement; private times: HTMLElement[] = []; private playBtn!: HTMLElement; private camBtn!: HTMLElement; private speedBtn!: HTMLElement; private hourBtn!: HTMLElement;
  private guideKey = ''; private nextKey = ''; private signParts: Record<'icon' | 'title' | 'sub' | 'loc' | 'count' | 'unit' | 'note', Element> | null = null;
  private tipNow: Tip | null = null; private tipAt = 0; private tipHidden = true; private seen = new Set<string>(); private dragging = false; private dragT = 0; private pop: 'cam' | 'speed' | 'more' | null = null; private camera: CameraMode = 'tps'; private speed = 1; private playing = false;
  private readonly ro = new ResizeObserver(() => { const w = this.track?.clientWidth ?? 0; if (w && w !== this.width) { this.width = w; this.build(); } this.c.layout(); });

  constructor(private readonly c: Ctx) {
    this.el.append(h('div', 'hud-top', this.sign, this.next, this.tip), h('button', { class: 'exit btn', a: 'exit' }), this.deck);
    c.on.on('toggle', () => this.toggle()).on('prevLeg', () => this.jump(-1)).on('nextLeg', () => this.jump(1)).on<number>('speed', (v) => this.setSpeed(v)).on<CameraMode>('camera', (m) => this.setCamera(m)).on<'cam' | 'speed' | 'more'>('pop', (k) => this.openPop(this.pop === k ? null : k)).on('tipClose', () => this.hideTip()).on('recenter', () => c.act.recenter());
    this.el.addEventListener('pointerdown', (e) => { if (this.pop && !(e.target as Element).closest('.pop,[data-a="pop"]')) this.openPop(null); });
    this.render(); this.ro.observe(this.deck); this.ro.observe(this.sign);
  }
  dispose() { this.ro.disconnect(); }
  /** a trip is being prepared: nothing of the one before may stay on the signs */
  fresh() { this.p = null; this.route = null; this.scale = null; fillEl(this.sign); this.sign.removeAttribute('data-tone'); fillEl(this.next); this.next.hidden = true; this.render(); }

  // --- fixed parts ---
  render() {
    const { i } = this.c, b = (a: string, ico: Parameters<typeof icon>[0], label: string, p?: unknown, cls = 'sq') => h('button', { class: cls, a, p, 'aria-label': label, title: label }, icon(ico, 22));
    fillEl(this.el.querySelector('.exit')!, icon('close', 18), h('span', null, i.t('exit'))); this.el.querySelector('.exit')!.setAttribute('aria-label', i.t('exit'));
    this.track = h('div', 'segs'); this.veil = h('i', 'veil'); this.head = h('i', 'playhead');
    this.scrub = h('div', { class: 'scrub', role: 'slider', tabindex: 0, dir: 'ltr', 'aria-label': i.t('timeline'), 'aria-valuemin': 0 }, this.track, this.veil, this.head);
    this.scrub.addEventListener('pointerdown', (e) => this.dragStart(e)); this.scrub.addEventListener('pointermove', (e) => this.dragMove(e)); for (const n of ['pointerup', 'pointercancel'] as const) this.scrub.addEventListener(n, () => this.dragEnd());
    this.playBtn = b('toggle', this.playing ? 'pause' : 'play', '', undefined, 'sq big'); this.speedBtn = h('button', { class: 'sq txt narrow', a: 'pop', p: 'speed', dir: 'ltr' }); this.camBtn = b('pop', camIcon(this.camera), i.t('camera'), 'cam', 'sq narrow camb'); this.hourBtn = b('pop', 'sun', i.t('dayTime'), 'more', 'sq narrow hourb');
    const a = h('span', 't-a'), z = h('span', 't-b'), ab = h('span', { class: 't-ab', dir: 'ltr' }); this.times = [a, z, ab];
    fillEl(this.deck, h('div', { class: 'row-scrub', dir: 'ltr' }, a, this.scrub, z),
      h('div', 'row-ctl', h('div', { class: 'grp', dir: 'ltr' }, b('prevLeg', 'prev', i.t('prevLeg')), this.playBtn, b('nextLeg', 'next', i.t('nextLeg'))), ab,
        h('div', { class: 'seg wide-only', role: 'group', 'aria-label': i.t('speed'), dir: 'ltr' }, SPEEDS.map((v) => h('button', { a: 'speed', p: v, 'data-speed': v, 'aria-pressed': v === this.speed }, speedText(this.c, v)))), h('span', 'grow'),
        h('div', { class: 'seg cams mid-up', role: 'group', 'aria-label': i.t('camera') }, CAMERAS.map(([m, k]) => h('button', { a: 'camera', p: m, 'data-cam': m, 'aria-pressed': m === this.camera, 'aria-label': i.t(k), title: i.t(k) }, icon(camIcon(m), 20), h('span', null, i.t(k))))),
        this.speedBtn, this.camBtn, h('div', 'wide-only hourbox', hourSlider(this.c)), this.hourBtn,
        h('button', { class: 'sq mid-up', a: 'mute', 'data-mute': '' }, icon('soundOn', 22)), h('button', { class: 'sq mid-up', a: 'settings', 'aria-label': i.t('settings'), title: i.t('settings') }, icon('settings', 22))),
      h('div', { class: 'pop', hidden: true }));
    this.signParts = null; this.guideKey = this.nextKey = ''; this.hideTip(); this.legsRef = null; this.lastX = -1; this.forced = true; this.pop = null; this.marks(); if (this.p) this.playback(this.p);
  }
  /** buttons that mirror a state */
  private marks() {
    const { i } = this.c; swapIcon(this.playBtn.querySelector('svg')!, this.playing ? 'pause' : 'play'); for (const k of ['aria-label', 'title']) setAttr(this.playBtn, k, i.t(this.playing ? 'pause' : 'play'));
    for (const e of this.deck.querySelectorAll<HTMLElement>('[data-speed]')) setAttr(e, 'aria-pressed', String(Number(e.dataset.speed) === this.speed));
    for (const e of this.deck.querySelectorAll<HTMLElement>('[data-cam]')) setAttr(e, 'aria-pressed', String(e.dataset.cam === this.camera));
    setText(this.speedBtn, speedText(this.c, this.speed)); setAttr(this.speedBtn, 'aria-label', `${i.t('speed')} ${speedText(this.c, this.speed)}`); swapIcon(this.camBtn.querySelector('svg')!, camIcon(this.camera));
    this.mute(this.c.s.muted); this.hour(this.c.s.hour);
  }
  mute(m: boolean) { for (const e of this.el.querySelectorAll<HTMLElement>('[data-mute]')) { swapIcon(e.querySelector('svg')!, m ? 'soundOff' : 'soundOn'); const t = this.c.i.t(m ? 'soundOff' : 'soundOn'); setAttr(e, 'aria-label', t); setAttr(e, 'title', t); const s = e.querySelector('span'); if (s) setText(s, t); } }
  hour(v: number) { swapIcon(this.hourBtn.querySelector('svg')!, isNight(v) ? 'moon' : 'sun'); syncHour(this.el, this.c, v); }

  // --- small menus of the narrow layouts ---
  openPop(k: typeof this.pop) {
    this.pop = k; const box = this.deck.querySelector<HTMLElement>('.pop')!, { i } = this.c; box.hidden = !k; box.dataset.k = k ?? ''; for (const e of [this.speedBtn, this.camBtn, this.hourBtn]) setAttr(e, 'aria-expanded', 'false');
    if (!k) { fillEl(box); return; } setAttr(k === 'cam' ? this.camBtn : k === 'speed' ? this.speedBtn : this.hourBtn, 'aria-expanded', 'true');
    if (k === 'speed') fillEl(box, h('p', null, i.t('speed')), h('div', { class: 'seg', dir: 'ltr' }, SPEEDS.map((v) => h('button', { a: 'speed', p: v, 'data-speed': v, 'aria-pressed': v === this.speed }, speedText(this.c, v)))));
    else if (k === 'cam') fillEl(box, h('p', null, i.t('camera')), h('div', 'menu', CAMERAS.map(([m, t]) => h('button', { a: 'camera', p: m, 'data-cam': m, 'aria-pressed': m === this.camera }, icon(camIcon(m), 22), i.t(t)))));
    else { fillEl(box, h('p', null, i.t('dayTime')), hourSlider(this.c), h('div', 'menu', h('button', { a: 'mute', 'data-mute': '' }, icon('soundOn', 22), h('span', null, '')), h('button', { a: 'settings' }, icon('settings', 22), i.t('settings')))); this.mute(this.c.s.muted); syncHour(box, this.c, this.c.s.hour); }
  }
  escape() { if (this.pop) { this.openPop(null); return true; } return false; }

  // --- commands, also reached by keyboard ---
  toggle() { this.playing = !this.playing; if (this.playing) this.c.act.play(); else this.c.act.pause(); this.marks(); }
  setSpeed(v: number) { this.speed = v; this.c.act.setSpeed(v); this.marks(); if (this.pop === 'speed') this.openPop(null); }
  setCamera(m: CameraMode) { this.camera = m; this.c.act.setCamera(m); this.marks(); this.c.say(this.c.i.t(CAMERAS.find((x) => x[0] === m)![1])); if (this.pop === 'cam') this.openPop(null); if (m === 'free') this.c.toast(this.c.i.t('hintFree'), 'free'); }
  nextCamera() { this.setCamera(CAMERAS[(CAMERAS.findIndex((x) => x[0] === this.camera) + 1) % CAMERAS.length][0]); }
  nudge(sec: number) { const p = this.p; if (p) this.c.act.seek(Math.max(0, Math.min(p.duration, p.t + sec))); }
  jump(dir: 1 | -1) {
    const p = this.p, legs = p?.route.legs; if (!p || !legs) return; const k = p.frame.leg;
    // "previous" first returns to the beginning of the current part
    const to = dir > 0 ? legs[k + 1]?.t0 ?? p.duration : p.t - legs[k].t0 > 6 ? legs[k].t0 : legs[Math.max(0, k - 1)].t0; this.c.act.seek(to);
  }

  // --- scrubbing ---
  private atPointer(e: PointerEvent) { const r = this.track.getBoundingClientRect(); return this.scale!.toT((e.clientX - r.left) / r.width); }
  private dragStart(e: PointerEvent) { if (!this.scale || e.button > 0) return; this.scrub.setPointerCapture(e.pointerId); this.dragging = true; this.scrub.classList.add('drag'); this.dragMove(e); }
  private dragMove(e: PointerEvent) { if (!this.dragging) return; this.dragT = this.atPointer(e); this.place(this.dragT); this.c.act.seek(this.dragT); }
  private dragEnd() { this.dragging = false; this.scrub.classList.remove('drag'); }
  private place(t: number) {
    if (!this.scale) return; const x = this.scale.toX(t), px = Math.round(x * this.width * 4) / 4; if (px === this.lastX) return; this.lastX = px;
    this.head.style.transform = `translateX(${px}px)`; this.veil.style.transform = `scaleX(${1 - x})`;
  }
  /** the trip as a line diagram */
  private build() {
    const p = this.p; if (!p || !this.width) return; const legs = p.route.legs, { c } = this, S = this.scale = new Scale(legs, p.duration, this.width), pc = (v: number) => `${(v * 100).toFixed(3)}%`; this.lastX = -1; this.legsRef = legs; this.duration = p.duration;
    fillEl(this.track, legs.map((l, k) => {
      const [a, b] = S.span(k), pos = `left:${pc(a)};width:${pc(b - a)}`; if (l.kind === 'walk') return h('span', { class: 'ts walk', style: pos }, h('i', 'dots'), (b - a) * this.width > 34 && h('em', null, icon('walk', 16)));
      const m = legMode(l) as Mode, q = paint(lineOf(c, l.line), m), wait = Math.min(0.6, (l.wait ?? 0) / Math.max(l.duration, 1)), pat = lineOf(c, l.line)?.patterns.find((x) => x.id === l.pattern), ticks: HTMLElement[] = [];
      if (pat && l.fromIdx !== undefined && l.toIdx !== undefined && (b - a) * this.width > (l.toIdx - l.fromIdx) * 7) { const r0 = pat.run[l.fromIdx], rr = pat.run[l.toIdx] - r0 || 1; for (let s = l.fromIdx + 1; s < l.toIdx; s++) ticks.push(h('i', { class: 'tick', style: `left:${pc(wait + (1 - wait) * ((pat.run[s] - r0) / rr))}` })); }
      return h('span', { class: `ts ride${q.light ? ' light' : ''}`, style: `${pos};--line:${q.bg};--on:${q.fg}` }, h('i', { class: 'waitbar', style: `width:${pc(wait)}` }), h('i', { class: 'bar', style: `left:${pc(wait)}` }), ticks, h('em', null, icon(modeIcon(m), 16)));
    }));
    setAttr(this.scrub, 'aria-valuemax', String(Math.round(p.duration))); this.place(p.t);
  }

  // --- every frame ---
  playback(p: Playback) {
    if (!this.p || p.route !== this.route) { this.route = p.route; this.seen.clear(); this.guideKey = this.nextKey = ''; this.hideTip(); this.legsRef = null; this.forced = true; }
    this.p = p; const w = this.width || (this.width = this.track.clientWidth); if (w && (p.route.legs !== this.legsRef || Math.abs(p.duration - this.duration) > 0.5)) this.build();
    if (!this.dragging) this.place(p.t);
    if (p.playing !== this.playing || p.speed !== this.speed || p.camera !== this.camera) { this.playing = p.playing; this.speed = p.speed; this.camera = p.camera; this.marks(); }
    const now = performance.now(); if (now - this.lastText < TEXT_EVERY && !this.forced) return; this.lastText = now; this.forced = false; this.text(p, now);
  }
  private text(p: Playback, now: number) {
    const { i } = this.c, a = i.clock(this.dragging ? this.dragT : p.t), b = i.clock(p.duration); setText(this.times[0], a); setText(this.times[1], b); setText(this.times[2], `${a} / ${b}`);
    const g = guideFor(this.c, p); this.drawSign(g); setAttr(this.scrub, 'aria-valuenow', String(Math.round(p.t))); setAttr(this.scrub, 'aria-valuetext', `${i.t('ofTotal', { a, b })}. ${g.title}`); this.drawNext(p); this.drawTip(p, now);
  }
  private drawSign(g: Guide) {
    const { c } = this; if (g.id !== this.guideKey || !this.signParts) {
      this.guideKey = g.id; const line = g.ride ? lineOf(c, g.ride.line) : null, P = { icon: h('span', 'sg-i', icon(g.icon, 44)), title: h('b', 'sg-t'), sub: h('span', { dir: g.subDir }), loc: h('small', { class: 'signs', dir: 'auto' }), count: h('b', 'sg-n'), unit: h('small'), note: h('small', 'nt') }; this.signParts = P;
      const b = g.ride && g.ride.mode !== 'taxi' ? badge(c, line, g.ride.mode, true) : null; this.sign.dataset.tone = g.tone;
      fillEl(this.sign, P.icon, h('div', 'sg-m', P.title, h('span', 'sg-2', b, h('span', 'sg-s', P.sub, P.loc))), h('div', 'sg-c', P.count, P.unit, P.note));
      c.say([g.title, line?.ref, g.sub, g.count, g.unit].filter(Boolean).join(', '));
    }
    const P = this.signParts!; setText(P.title, g.title); setText(P.sub, g.sub); setText(P.loc, g.loc ?? ''); setText(P.count, g.count); setText(P.unit, g.unit); setText(P.note, g.note);
    (P.count.parentElement as HTMLElement).hidden = !g.count; (P.sub.parentElement as HTMLElement).hidden = !g.sub; (P.loc as HTMLElement).hidden = !g.loc;
  }
  private upcoming(p: Playback): { name: string; last: boolean }[] {
    const f = p.frame, l = p.route.legs[f.leg]; if (!l || l.kind !== 'ride' || l.mode === 'taxi' || (f.phase !== 'ride' && f.phase !== 'dwell')) return [];
    if (p.upcoming) return p.upcoming.map((u) => ({ name: stopName(this.c, u.stop, u.name), last: u.last }));
    const pat = lineOf(this.c, l.line)?.patterns.find((x) => x.id === l.pattern); if (!pat || l.toIdx === undefined) return [];
    return pat.stops.slice(Math.max(0, l.toIdx - Math.max(0, Math.ceil(f.remain) - 1)), l.toIdx + 1).map((s, k, all) => ({ name: stopName(this.c, s), last: k === all.length - 1 }));
  }
  private drawNext(p: Playback) {
    const up = this.upcoming(p), key = up.length ? `${p.frame.leg}|${up.map((u) => u.name).join('|')}` : ''; this.next.hidden = !up.length; if (key === this.nextKey) return; this.nextKey = key; if (!up.length) { fillEl(this.next); return; }
    const l = p.route.legs[p.frame.leg], q = paint(lineOf(this.c, l.line), l.mode), show = up.length > 4 ? [...up.slice(0, 2), null, up[up.length - 1]] : up; this.next.style.setProperty('--line', q.bg);
    fillEl(this.next, h('span', 'nx-h', this.c.i.t(up.length === 1 ? 'yourStop' : 'nextStop')), h('ol', { 'data-n': show.length }, show.map((u) => (u ? h('li', { class: u.last ? 'last' : null }, h('i'), h('span', { dir: 'auto' }, u.name)) : h('li', 'gap', h('i'), h('span', null, `+${up.length - 3}`))))));
  }
  private drawTip(p: Playback, now: number) {
    const t = tipFor(this.c, p), id = t ? `${p.frame.leg}:${t.key}` : '', cur = this.tipNow ? this.tip.dataset.id : '', age = now - this.tipAt;
    if (cur && !this.tipHidden && (p.playing ? age > TIP_MAX || (id !== cur && age > TIP_MIN) : id !== cur /* paused and moved to another part of the trip */)) this.hideTip();
    if (!t || id === cur || this.seen.has(id) || (!this.tipHidden && age < TIP_MIN)) return;
    this.seen.add(id); this.tipNow = t; this.tipAt = now; this.tipHidden = false; this.tip.dataset.id = id; const text = this.c.i.t(t.key, t.params).replace(/(^|[.!?] )(\p{Ll})/gu, (_, x: string, l: string) => x + l.toLocaleUpperCase(this.c.i.locale)) /* a kind of vehicle may begin the sentence */;
    fillEl(this.tip, icon(t.icon, 26), h('p', null, h('span', 'sr', `${this.c.i.t('tip')}: `), text), h('button', { class: 'sq', a: 'tipClose', 'aria-label': this.c.i.t('close') }, icon('close', 14))); this.tip.classList.add('on'); this.c.say(text);
  }
  private hideTip() { this.tipHidden = true; this.tipNow = null; delete this.tip.dataset.id; this.tip.classList.remove('on'); }
  /** the visitor jumped back: tips may be shown again */
  seekedBack() { this.seen.clear(); }
}

// --- time of day --------------------------------------------------------------------------
export const isNight = (v: number) => v < 6 || v >= 19.5;
export function hourSlider(c: Ctx): HTMLElement {
  return h('label', { class: 'hour', dir: 'ltr' }, h('span', 'sr', c.i.t('dayTime')), icon('sun', 20), h('input', { type: 'range', min: 0, max: 24, step: 0.25, value: c.s.hour, 'data-c': 'hour', 'aria-valuetext': c.i.hour(c.s.hour) }), h('output', null, c.i.hour(c.s.hour)));
}
export function syncHour(root: Element, c: Ctx, v: number) {
  for (const e of root.querySelectorAll<HTMLInputElement>('input[data-c="hour"]')) { if (document.activeElement !== e || Number(e.value) !== v) e.value = String(v); const s = c.i.hour(v); setAttr(e, 'aria-valuetext', s); setText(e.parentElement!.querySelector('output')!, s); swapIcon(e.parentElement!.querySelector('svg')!, isNight(v) ? 'moon' : 'sun'); }
}
