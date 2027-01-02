/**
 * The interface above the 3D canvas. createUi() builds everything; the app talks to it through UiHandle (see api.ts).
 * Plain DOM, one delegated click listener, one state object. Views redraw themselves from the state, so changing the language is one redraw.
 */
import './fonts.css'; import './base.css'; import './landing.css'; import './panel.css'; import './film.css'; import './journey.css'; import './dialogs.css';
import type { City, Lang, Mode, Quality } from '../contracts';
import type { CreateUi, Endpoint, Insets, LonLat, UiHandle } from './api';
import { cityName, endName, nameOf, type Ctx, type Screen, type State } from './ctx';
import { Dialogs } from './dialogs';
import { Actions, fillEl, h, setAttr, store } from './dom';
import { Explore } from './explore';
import { I18n, LANGS, detectLang, loadLang, type TextKey } from './i18n';
import { icon, sprite, swapIcon, type IconName } from './icons';
import { Journey, hourSlider, isNight, syncHour } from './journey';
import { Landing } from './landing';
import { Panel, isPhone } from './panel';
import { Routes } from './routes';
import { Trail, linkHash, parseLink } from './trail';

export type * from './api';
export { fold, matchName, detectLang, loadLang } from './i18n';
export type { TextKey } from './i18n';

const QUALITIES: (Quality | 'auto')[] = ['auto', 'low', 'medium', 'high', 'ultra'];
/** the language of the last visit, otherwise the one of the browser. Its texts have to be there before createUi (loadLang). */
export const startLang = (): Lang => LANGS.find(([l]) => l === store.get('lang'))?.[0] /* other pages of this server write into the same drawer */ ?? detectLang();

/** A screen that is built when it is first needed: the start page stands sooner. */
class Later<T extends object> { made: T | null = null; constructor(private readonly make: () => T) {} get it(): T { return (this.made ??= this.make()); } }
const placed = <T extends { el: HTMLElement }>(v: T, before: Element): T => { before.before(v.el); return v; };

export const createUi: CreateUi = (init) => {
  const act = init.actions, q0 = store.get('quality') as Quality | 'auto' | null;
  const root = h('div', 't3'), live = h('div', { class: 'sr', 'aria-live': 'polite', role: 'status' }), toastEl = h('div', { class: 'toast', role: 'status' }), pickBar = h('div', { class: 'pickbar', hidden: true }), tools = h('div', 'tools'), credit = h('footer', 'credit'), stream = h('i', { class: 'stream', 'aria-hidden': 'true' });
  const on = new Actions(root), off = new AbortController();
  const s: State = { screen: 'landing', area: null, from: null, to: null, routes: [], route: null, hour: init.hour, quality: q0 && QUALITIES.includes(q0) ? q0 : 'auto', labels: store.get('labels') !== '0', muted: store.get('muted') === '1', said: [], gone: null, naming: false };
  let toastTimer = 0, sayTimer = 0, nameTimer = 0, loadingCity = '', goSeq = 0, picking: 'from' | 'to' | null = null, lastInsets = '', layoutQueued = false, hourPop = false, lastT = 0, target: LonLat | null = null, wanted = true /* false: the visitor went back while a city was being built */, linked = parseLink(location.hash)?.trip;

  const c: Ctx = {
    root, init, act, on, i: new I18n(init.lang ?? startLang()), s,
    go, say(t) { clearTimeout(sayTimer); sayTimer = window.setTimeout(() => { live.textContent = t; }, 60); },
    toast(t, ico = 'info') { fillEl(toastEl, icon(ico, 20), h('span', null, t)); toastEl.classList.add('on'); clearTimeout(toastTimer); toastTimer = window.setTimeout(() => toastEl.classList.remove('on'), 4200); toastEl.classList.remove('hold', 'soon'); },
    setEnd(f, e) { s[f] = e; if (e) act.chosen?.(e); },
    openCity(p) { load(nameOf(c, p), p); },
    openDemo(d) {
      const n = `${nameOf(c, d.from)} → ${nameOf(c, d.to)}`, run = () => { void openTrip([d.from.id, d.to.id], d.mode); }, a = s.area;
      if (a && Math.hypot(a.lat - d.city.lat, a.lon - d.city.lon) < 0.02) run(); else load(nameOf(c, d.city), d.city, run, n, [d.from.id, d.to.id]);
    },
    findRoutes() { if (!s.from || !s.to) { go('explore'); return; } go('routes'); void routes.it.search().then(place); },
    start(r, at) { s.route = r; go('journey'); act.start(r, at); },
    pick(f) {
      picking = f; pickBar.hidden = false; fillEl(pickBar, icon('arrive', 24), h('p', null, h('b', null, c.i.t('pickHint')), h('small', null, c.i.t(f === 'from' ? 'fromLabel' : 'toLabel'))), h('button', { class: 'btn', a: 'pickCancel' }, c.i.t('cancel'))); root.classList.add('picking'); c.say(c.i.t('pickHint')); c.layout();
      act.pickOnMap().catch(() => null).then((e) => { if (picking !== f) return; endPick(); if (e) took(f, e); });
    },
    locate(f) {
      const n = goSeq, was = s[f]; wanted = true; target = null; act.locate().then((e) => { // the answer takes up to twelve seconds: who has filled the field or set off meanwhile is left alone
        if (n !== goSeq || s.screen === 'journey' || (s[f] && s[f] !== was)) return; if (!e) { c.toast(c.i.t('hintLocation'), 'warn'); return; } if (s.screen === 'landing') go('explore'); took(f, e);
      }, () => { if (n !== goSeq) return; if (s.screen === 'landing' && landing.building) landing.problem(navigator.onLine === false ? 'offline' : 'load', () => c.locate(f)); else c.toast(c.i.t('hintLocation'), 'warn'); });
    },
    layout() { if (layoutQueued) return; layoutQueued = true; requestAnimationFrame(() => { layoutQueued = false; const v = insets(), k = JSON.stringify(v); if (k !== lastInsets) { lastInsets = k; act.setInsets?.(v); } root.style.setProperty('--covered', `${v.bottom - shelf}px`); if (s.screen === 'landing') act.setWords?.(landing.words()); }); },
  };
  const landing = new Landing(c), panel = new Panel(c), explore = new Later(() => new Explore(c, panel)), routes = new Later(() => new Routes(c, panel)), journey = new Later(() => placed(new Journey(c), tools));
  const dialogs = new Later(() => placed(new Dialogs(c, {
    quality(q) { s.quality = q; store.set('quality', q); act.setQuality(q); }, labels(v) { s.labels = v; store.set('labels', v ? '1' : '0'); act.setLabels(v); }, mute: setMute,
  }), live));
  root.append(sprite(), panel.el, tools, pickBar, toastEl, landing.el, credit, stream, live);
  init.root.append(root);

  // --- screens ---------------------------------------------------------------------------
  function took(f: 'from' | 'to', e: Endpoint) { c.setEnd(f, e); if (s.from && s.to) c.findRoutes(); else { go('explore'); if (isPhone()) panel.to('half'); } }
  function endPick() { picking = null; pickBar.hidden = true; root.classList.remove('picking'); c.layout(); }
  function go(x: Screen) {
    const was = s.screen; if (picking) { endPick(); act.cancelPick(); }
    if (x === 'explore' && !s.area) x = 'landing'; s.screen = x; root.dataset.screen = x; panel.el.hidden = x !== 'explore' && x !== 'routes'; if (x === 'journey') journey.it.el.hidden = false; else if (journey.made) journey.made.el.hidden = true; landing.el.hidden = x !== 'landing'; tools.hidden = x === 'landing' || x === 'journey'; if (hourPop) toggleHour(false); act.home?.(x === 'landing');
    if (was === 'routes' && x !== 'routes') { routes.it.cancel(); if (x !== 'journey') act.preview(null); }
    if (x === 'journey' && was !== 'journey') journey.it.fresh();
    if (was !== x && (x === 'explore' || x === 'routes')) panel.body.scrollTop = 0; /* both write into the same sheet: how far one was read says nothing about the other */
    if (x === 'explore') { if (was === 'journey') act.preview(null) /* the trip is over: its line leaves the map */; explore.it.render(); if (isPhone()) panel.to(was === 'explore' ? panel.at : 'half'); else panel.apply(); }
    else if (x === 'routes') { routes.it.render(); if (isPhone()) panel.to('low') /* the picture tells it; what there is to read comes up with a swipe */; else panel.apply(); }
    else if (x === 'landing' && was !== 'landing') landing.search();
    c.layout(); place(); if (x !== was && x !== 'landing' && !document.activeElement?.closest('.t3 *')?.getClientRects().length) root.querySelector<HTMLElement>(x === 'journey' ? '.hud .sq.big' : '.panel .p-body')?.focus({ preventScroll: true }); /* what was used is gone with its page: keyboards and screen readers go on in the new one */
  }
  /** address, history entry and window title of what is on screen now */
  function place() {
    const { from, to, area: a } = s, x = s.screen, level = x === 'landing' ? (landing.idle ? 0 : 1) : x === 'explore' ? 1 : x === 'routes' ? 2 : 3, both = from?.kind === 'place' && to?.kind === 'place' && level > 1;
    trail.go(level, !level ? '' : x === 'landing' ? (target ? linkHash(target) : location.hash) : a ? linkHash({ lat: a.lat, lon: a.lon, own: a.own, trip: both ? [from.place.id, to.place.id] : undefined }) : '');
    document.title = level > 1 && from && to ? `${endName(c, from)} → ${endName(c, to)} | Touristic3D` : level && (a || loadingCity) ? `${a && !s.naming ? cityName(c, a) : loadingCity || c.i.t('buildingHere')} | Touristic3D` : `Touristic3D | ${c.i.t('tagline')}`;
  }
  /** back and forward buttons of the browser */
  function move(level: number) {
    const live = s.screen === 'journey'; if (dialogs.made?.isOpen) dialogs.made.el.close(); if (level < 3 && live) act.exit();
    if (!level) { goSeq++; wanted = false; if (s.screen === 'landing') { landing.search(); place(); } else { go('landing'); act.preview(null); } }
    else if (level === 1) go('explore'); else if (level === 2 && s.routes.length) { go('routes'); if (!live) act.preview(s.route); } else if (level === 2) c.findRoutes();
    else if (s.route && s.area) c.start(s.route); else place();
  }
  /** from the street back into the air: the film goes on where the walk was */
  function above() { act.exit(); go(s.route ? 'routes' : 'explore'); }
  /** a trip between two known sights, from a link or an example of the first page: its film plays as soon as a way is known */
  async function openTrip(ids: [string, string], play?: Mode) {
    const [from, to] = ids.map((id) => s.area?.sights.find((p) => p.id === id || p.wikidata === id)); if (!from || !to) { go('explore'); return; } s.from = { kind: 'place', place: from }; s.to = { kind: 'place', place: to };
    go('routes'); await routes.it.search(play); place();
  }
  function load(name: string, to: City | LonLat, then?: () => void, note = '', trip?: [string, string]) {
    const n = ++goSeq; loadingCity = name; target = to; wanted = true; s.from = s.to = s.area = s.route = null; s.routes = []; if (s.screen !== 'landing') go('landing'); landing.build(name, note); place();
    act.goTo(to, trip).then(() => { if (n === goSeq) then?.(); }, () => { if (n === goSeq) landing.problem(navigator.onLine === false ? 'offline' : 'load', () => load(name, to, then, note, trip)); });
  }

  // --- settings --------------------------------------------------------------------------
  /** the graphics card has given up once: the next start asks little of it, until the visitor chooses otherwise in the settings */
  function light() { s.quality = 'low'; store.set('quality', 'low'); act.setQuality('low'); }
  function setMute(m: boolean) { s.muted = m; store.set('muted', m ? '1' : '0'); act.setMuted(m); journey.made?.mute(m); }
  function setHour(v: number, tell: boolean) { s.hour = v; journey.made?.hour(v); syncHour(tools, c, v); const b = tools.querySelector('[data-a="hour"] svg'); if (b) swapIcon(b as SVGSVGElement, isNight(v) ? 'moon' : 'sun'); if (tell) act.setHour(v); }
  let langSeq = 0;
  function setLang(l: Lang) {
    const n = ++langSeq, now = (x: Lang) => { c.i = new I18n(x); act.setLang(x); relabel(); if (dialogs.made?.isOpen) dialogs.made.render(); };
    loadLang(l).then(() => { if (n !== langSeq || off.signal.aborted) return; store.set('lang', l); now(l); }, () => { if (n === langSeq) { now(c.i.lang); c.toast(c.i.t('cityErr'), 'warn'); } });
  }
  function toggleHour(v = !hourPop) { hourPop = v; const p = tools.querySelector<HTMLElement>('.tpop'); if (p) { p.hidden = !v; setAttr(tools.querySelector('[data-a="hour"]')!, 'aria-expanded', String(v)); } }
  function relabel() {
    const { i } = c; root.lang = i.locale.split('-u-')[0]; root.dir = i.rtl ? 'rtl' : 'ltr'; document.documentElement.lang = root.lang;
    fillEl(tools, h('button', { class: 'sq', a: 'settings', 'aria-label': i.t('settings'), title: i.t('settings') }, icon('settings', 22)), h('button', { class: 'sq', a: 'hour', 'aria-label': i.t('dayTime'), title: i.t('dayTime'), 'aria-expanded': 'false' }, icon(isNight(s.hour) ? 'moon' : 'sun', 22)), h('div', { class: 'tpop', hidden: true }, h('p', null, i.t('dayTime')), hourSlider(c)));
    fillEl(credit, h('span', { dir: 'ltr' }, h('a', { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' }, '© OpenStreetMap contributors'), ', ', h('a', { href: 'https://docs.overturemaps.org/attribution/', target: '_blank', rel: 'noopener' }, 'Overture Maps')), h('button', { a: 'about', 'aria-label': i.t('about') }, icon('info', 16), h('span', null, i.t('about'))));
    landing.render(); panel.relabel(); journey.made?.render(); if (s.screen === 'explore') { explore.it.render(); explore.it.relang(); } if (routes.made) routes.made.relabel(); c.layout(); place();
  }

  const trail = new Trail({ move, link: (l) => { if (l.trip) load('', l, () => { void openTrip(l.trip!); }, '', l.trip); else load('', l); } }, off.signal);

  // --- input -----------------------------------------------------------------------------
  on.on('exit', () => above()).on('mute', () => setMute(!s.muted)).on('hour', () => toggleHour()).on('settings', () => dialogs.it.open('settings')).on('about', () => dialogs.it.open('about')).on('landCancel', () => move(0)).on('pickCancel', () => { act.cancelPick(); endPick(); });
  root.addEventListener('input', (e) => { const t = e.target as HTMLInputElement; if (t.dataset.c === 'hour') setHour(Number(t.value), true); });
  root.addEventListener('change', (e) => { const t = e.target as HTMLSelectElement; if (t.dataset.c === 'lang') setLang(t.value as Lang); });
  document.addEventListener('pointerdown', (e) => { if (hourPop && !tools.contains(e.target as Node)) toggleHour(false); }, { signal: off.signal });
  window.addEventListener('keydown', (e) => {
    if (dialogs.made?.isOpen || e.ctrlKey || e.metaKey || e.altKey) return; const t = e.target as HTMLElement, typing = t.matches?.('input:not([type="range"]):not([type="checkbox"]):not([type="radio"]),textarea,select'), key = e.key.toLowerCase();
    if (e.key === 'Escape') { if (hourPop) toggleHour(false); else if (picking) { act.cancelPick(); endPick(); } else if (s.screen === 'journey') { if (!journey.it.escape()) above(); } else if (s.screen === 'explore') { if (!explore.it.escape()) return; } else if (s.screen === 'routes') go('explore'); else if (landing.building) move(0); else return; e.preventDefault(); return; }
    if (typing) return; if (key === 'm') { setMute(!s.muted); c.toast(c.i.t(s.muted ? 'soundOff' : 'soundOn'), s.muted ? 'soundOff' : 'soundOn'); return; }
    if (s.screen === 'routes') { const F = routes.it.film; if (e.key === ' ' && !t.closest?.('button,a,summary')) { e.preventDefault(); F.toggle(); } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); F.nudge(e.key === 'ArrowRight' ? 1 : -1, e.shiftKey); } else if ((e.key === 'Home' || e.key === 'End') && t.closest?.('.reel')) { e.preventDefault(); F.jump(e.key === 'Home' ? 0 : F.steps.length - 1); } return; }
    if (s.screen !== 'journey') return; const range = t.matches?.('input[type="range"]');
    if (e.key === ' ' && !t.closest?.('button,a,summary')) { e.preventDefault(); journey.it.toggle(); }
    else if (key === 'c') journey.it.nextCamera();
    else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !range) { e.preventDefault(); const d = e.key === 'ArrowRight' ? 1 : -1; if (e.shiftKey) journey.it.jump(d); else journey.it.nudge(d * 10); }
    else if (e.key === 'Home' && t.closest?.('.scrub')) { e.preventDefault(); act.seek(0); }
  }, { signal: off.signal });
  for (const t of ['pointerover', 'focusin']) root.addEventListener(t, (e) => { if ((e.target as Element).closest?.('[data-a="closer"]')) act.nearStart?.(); }, { signal: off.signal }); // whoever points at it will soon stand in the street
  window.addEventListener('resize', () => { if (s.screen === 'routes' && isPhone() !== !!panel.head.querySelector('.film')) routes.it.render(); panel.apply(); c.layout(); }, { signal: off.signal });
  panel.el.addEventListener('transitionend', () => c.layout());

  /** what is left of the canvas between the panels */
  /** On phones the button into the street stands on the lower edge of the picture, just where a film begins: the picture ends above it. It stays so when the button is gone, or the picture would jump at the end. */
  let shelf = 0;
  function insets(): Insets {
    shelf = 0;
    const v: Insets = { top: 0, right: 0, bottom: 0, left: 0 }, R = root.getBoundingClientRect(), box = (e: Element) => e.getBoundingClientRect();
    if (s.screen === 'landing') return v;
    if (picking) { v.top = box(pickBar).bottom - R.top; return v; }
    if (s.screen === 'journey') { v.bottom = R.bottom - box(journey.it.el.querySelector('.deck')!).top; if (R.width < 720) v.top = box(journey.it.el.querySelector('.sign')!).bottom - R.top; }
    else {
      const p = box(panel.el), way = s.screen === 'routes' ? routes.it : null; if (R.width < 720) v.bottom = Math.min(R.height * 0.75, (parseFloat(panel.el.style.height) || p.height) /* where it is going, not where it is */ + R.bottom - p.bottom); else if (c.i.rtl) v.right = R.right - p.left; else v.left = p.right - R.left;
      if (way && R.width < 720) { v.top = box(way.trip).bottom - R.top; if (!way.film.el.hidden && panel.at === 'low') v.bottom += shelf = 50; } else if (way && !way.film.el.hidden) v.bottom = R.bottom - box(way.film.el).top;
    }
    for (const k of ['top', 'right', 'bottom', 'left'] as const) v[k] = Math.max(0, Math.round(v[k]));
    v.boxes = [...root.querySelectorAll('.hud:not([hidden]) > :is(.hud-top, .exit), .tools:not([hidden]) > *, .fabs > :not([hidden])')].map(box).filter((b) => b.width).map((b) => [b.left - R.left, b.top - R.top, b.right - R.left, b.bottom - R.top].map(Math.round)); return v;
  }

  act.setLang(c.i.lang); relabel(); go('landing'); act.setQuality(s.quality); act.setMuted(s.muted); act.setLabels(s.labels); requestAnimationFrame(() => { landing.focus(); void document.fonts?.ready.then(() => c.layout()); }) /* both ask for the layout of the page at once: in the picture it is made anyway */;

  const handle: UiHandle = {
    loading(f, stage, name) { if (stage === 'ready' && s.screen !== 'landing') return; if (!wanted) return; if (s.screen !== 'landing') go('landing'); const was = landing.building; loadingCity = name ?? loadingCity; landing.progress(f, stage, loadingCity); if (!was) place(); },
    area(a) { s.area = a; s.naming = !a.city; /* a town behind a link gets its name a moment later */ clearTimeout(nameTimer); if (s.naming) nameTimer = window.setTimeout(() => { s.naming = false; if (s.screen === 'explore') explore.it.title(); place(); }, 5000); s.from = s.to = null; s.route = null; s.routes = []; explore.it.area(); if (!wanted) return; if (s.screen === 'landing') { go('explore'); c.say(cityName(c, a)); const t = linked; linked = undefined; if (t) void openTrip(t); } else if (s.screen === 'explore') explore.it.render(); },
    town(c1) { if (!s.area || s.area.city) return; s.area.city = c1; s.naming = false; if (s.screen === 'explore') explore.it.title(); place(); },
    streaming(v, k) { stream.classList.toggle('on', v); if (v && k) { c.toast(c.i.t(k), 'clock'); clearTimeout(toastTimer); toastEl.classList.add('soon'); c.say(c.i.t(k)); } else if (!v && toastEl.classList.contains('soon')) toastEl.classList.remove('on', 'soon'); },
    setMode(m) { if (m !== s.screen && !(m === 'routes' && !s.routes.length)) go(m); },
    playback(p) { if (s.screen !== 'journey') return; if (p.t < lastT - 2) journey.it.seekedBack(); lastT = p.t; s.route = s.routes.includes(p.route) ? p.route : s.route ?? p.route; journey.it.playback(p); },
    finished() { if (s.screen === 'journey') /* otherwise another city is being opened already */ above(); },
    tour(t) { if (s.screen === 'routes') routes.it.film.tour(t); },
    placeTapped(p) { if (picking || s.screen === 'journey' || s.screen === 'landing') return; if (s.screen !== 'explore') go('explore'); explore.it.openPlace(p, false); },
    stopTapped(e) { if (picking || s.screen === 'journey' || s.screen === 'landing') return; if (s.screen !== 'explore') go('explore'); explore.it.openStop(e); },
    unplayable(r) { if (s.screen !== 'journey') return; routes.it.drop(r); go('routes'); c.say(c.i.t(s.gone!)); },
    hint(k: TextKey, params) { const ico: Partial<Record<TextKey, IconName>> = { hintLocation: 'warn', hintFree: 'free' }; c.toast(c.i.t(k, params), ico[k] ?? 'info'); },
    problem(k, retry) { const was = location.hash; if (s.screen !== 'landing') go('landing'); if (k === 'gpu' && was) trail.go(1, was); /* the fresh start opens the same city, or the same trip */ stream.classList.remove('on'); handle.pause(false); landing.problem(k, k === 'gpu' ? () => { light(); (retry ?? (() => location.reload()))(); } : retry); }, story(n, k) { if (s.screen === 'landing') landing.story(n, k); },
    pause(on) { if (on) { landing.dark(); c.toast(c.i.t('gpuPause'), 'pause'); clearTimeout(toastTimer); toastEl.classList.add('hold'); c.say(c.i.t('gpuPause')); } else if (toastEl.classList.contains('hold')) toastEl.classList.remove('on', 'hold'); },
    setHour(v) { setHour(v, false); }, setQuality(q) { if (s.quality === 'auto') return; s.quality = q; if (dialogs.made?.isOpen) dialogs.made.render(); },
    insets, get lang() { return c.i.lang; },
    dispose() { off.abort(); on.dispose(); journey.made?.dispose(); routes.made?.dispose(); panel.dispose(); clearTimeout(nameTimer); clearTimeout(toastTimer); clearTimeout(sayTimer); root.remove(); },
  };
  return handle;
};
export type { City };
