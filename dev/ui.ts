/**
 * Interface test page: the real UI on a mock app, with a still city block behind it.
 *   ?state=landing|search|loading|problem|explore|field|suggest|place|stop|pick|seek|routes|steps|notransit|walk|turn|cross|gate|wait|ride|last|taxi|arrive|settings|about|live
 *   routes = the film from above (without a picture of its own): &f=SECONDS stands still there, &step=N (0 ..) in the middle of that step, &over, &astray, &rough
 *   &lang=tr|en|de|...  &city=istanbul|paris|tokyo|newyork  &trip=0..3  &cam=tps|fps..  &hour=10  &pop=cam|speed|more  &scene=0  &at=SEC (landing: the little scene stands still at that second)
 * "live" (default without a state) is fully interactive.
 */
import * as THREE from 'three';
import type { CameraMode, City, JourneyFrame, Lang, RouteOption } from '../src/contracts';
import { hash2 } from '../src/core/math';
import { createUi, fold, loadLang, matchName, startLang, type AppActions, type Endpoint, type LoadStage } from '../src/ui';
import { POPULAR } from '../src/ui/cities';
import { createStage } from './stage';
import { CITIES, MockWorld } from './ui-mock';
import { Diorama } from '../src/model/diorama';
import { Tour, type TourLine } from '../src/tour/tour';
import type { TourState } from '../src/ui/api';
import { filmSteps } from '../src/ui/steps';

const q = new URLSearchParams(location.search), state = q.get('state') ?? 'live', lang = (q.get('lang') ?? undefined) as Lang | undefined, hour = Number(q.get('hour') ?? 10);
const journeyState = /^(walk|turn|cross|gate|wait|ride|last|taxi|arrive)$/.test(state), wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
if (state !== 'live') { localStorage.clear(); const st = document.createElement('style'); st.textContent = '*,*::before,*::after{transition-duration:0s!important;animation-duration:0s!important;animation-iteration-count:1!important;caret-color:transparent!important}vite-error-overlay{display:none}'; document.head.append(st); }

// --- still scene --------------------------------------------------------------------------
function scene() {
  const bird = q.get('cam') === 'bird' || !journeyState, s = createStage(bird ? { cam: [120, 170, 190], look: [0, 0, 0], hour } : { cam: [3.4, 2.9, 9], look: [1.2, 1.9, -30], hour });
  const walls = [0xead9bf, 0xe6c79c, 0xd9a679, 0xcf8a6b, 0xb9c4bd, 0xe9e4da], M = (c: number, r = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r }), road = M(0x4b4c4f), grass = M(0x7d9a5b), box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), add = (m: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => { const b = new THREE.Mesh(box, m); b.position.set(x, y, z); b.scale.set(w, h, d); b.castShadow = h > 0.5; b.receiveShadow = true; s.scene.add(b); return b; };
  const wm = walls.map((c) => M(c)), win = M(0x3f4c58, 0.3), roof = M(0xb5573a);
  for (let i = -5; i <= 5; i++) { add(road, i * 62 - 6, 0.02, 0, 9, 0.02, 700); add(road, 0, 0.03, i * 62 - 6, 700, 0.02, 9); }
  for (let gx = -5; gx < 5; gx++) for (let gz = -5; gz < 5; gz++) {
    const X = gx * 62 + 3, Z = gz * 62 + 3; if (hash2(gx, gz) < 0.12) { add(grass, X + 22, 0.05, Z + 22, 44, 0.1, 44); continue; }
    for (let k = 0; k < 4; k++) for (const [bx, bz, bw, bd] of [[k * 11, 0, 10.7, 13], [k * 11, 31, 10.7, 13]]) { const r = hash2(gx * 9 + k, gz * 7 + bz), h = 9 + r * 13, x = X + bx + bw / 2, z = Z + bz + bd / 2; add(wm[Math.floor(r * 6)], x, 0, z, bw, h, bd); if (bird) { add(roof, x, h, z, bw - 1, 1.2, bd - 1); } else for (let f = 0; f < Math.floor(h / 3.2); f++) for (let w = 0; w < 3; w++) add(win, X + bx + 2.2 + w * 3.2, 1 + f * 3.2, Z + bz + (bz ? bd : 0), 1.3, 1.7, 0.1); }
  }
  if (!bird) { add(M(0x1f4e9e, 0.5), -7, 0.4, -14, 2.5, 2.7, 11); add(win, -7, 1.6, -8.45, 2.2, 1.1, 0.12); add(M(0xd8452e), 1.2, 0.8, 2, 0.46, 0.62, 0.28); add(M(0x2a3b52), 1.2, 0, 2, 0.36, 0.8, 0.24); const hd = new THREE.Mesh(new THREE.SphereGeometry(0.13, 20, 14), M(0x3a2a20)); hd.position.set(1.2, 1.58, 2); s.scene.add(hd); }
  q.set('t', '0'); const r = s.renderer; r.setSize(innerWidth, innerHeight); s.env.update(0, s.controls.target, r); r.render(s.scene, s.camera); s.env.update(0.1, s.controls.target, r); r.render(s.scene, s.camera);
}
if (q.get('scene') !== '0' && !/^(landing|search|loading|problem)$/.test(state)) try { scene(); } catch (e) { console.warn('no scene', e); }

// --- mock app -----------------------------------------------------------------------------
let world = new MockWorld(CITIES[q.get('city') ?? 'istanbul'], state !== 'notransit');
const ALL: City[] = [...POPULAR, ...[['Ankara', 'TR', 5747000], ['Antalya', 'TR', 2620000], ['San Francisco', 'US', 873000], ['Santorini', 'GR', 15500], ['São Paulo', 'BR', 12330000], ['Santiago', 'CL', 6257000], ['Sankt-Peterburg', 'RU', 5602000], ['Stockholm', 'SE', 984000], ['Rothenburg ob der Tauber', 'DE', 11200]].map(([name, country, pop]) => ({ name: name as string, country: country as string, pop: pop as number, lon: 10, lat: 45 }))];
let T = 0, playing = false, speed = 1, camera = (q.get('cam') ?? 'tps') as CameraMode, route: RouteOption | null = null, frozen = false, picked: ((e: Endpoint | null) => void) | null = null;
const log = (...a: unknown[]) => { if (state === 'live') console.info('app', ...a); };
const info = () => ({ city: world.m.city, country: world.m.city.country, lon: world.m.city.lon, lat: world.m.city.lat, sights: world.sights, hasTransit: world.transit.lines.length > 0 });
const actions: AppActions = {
  latin: () => undefined, tourPlay(on) { if (!film) return; if (on && film.f >= film.tour.length) film.f = 0; film.playing = on; if (on) film.astray = false; }, tourTo(f, held) { if (film) { film.f = f; film.playing = !held; film.astray = false; } }, async searchCities(s) { await wait(state === 'live' ? 220 : 0); const f = fold(s); return ALL.map((c) => [c, matchName(f, c.name, ...Object.values(c.names ?? {}))] as const).filter((x) => x[1]).sort((a, b) => b[1] - a[1] || b[0].pop - a[0].pop).map((x) => x[0]); },
  async goTo(t) { const m = Object.values(CITIES).find((c) => 'country' in t && c.city.country === t.country) ?? CITIES.istanbul; world = new MockWorld(m); const st: [LoadStage, number][] = [['data', 0.35], ['world', 0.75], ['transit', 0.88], ['finish', 1]]; let f = 0; for (const [g, to] of st) while (f < to) { f = Math.min(to, f + 0.02); ui.loading(f, g); await wait(60); } ui.loading(1, 'ready'); await wait(250); ui.area(info()); },
  async locate() { await wait(500); if (!document.querySelector('.t3[data-screen="explore"]')) await actions.goTo({ lon: 0, lat: 0 }); return { kind: 'point', x: 120, z: -60, from: 'gps' }; },
  sights: () => world.sights, transit: () => world.transit,
  async searchPlaces(s) { await wait(state === 'live' ? 150 : 0); const f = fold(s), seen = new Set<string>(); return [...world.transit.stops.map((x, k) => ({ kind: 'stop' as const, stop: k, name: x.name, mode: x.mode, lines: world.transit.lines.filter((l) => l.patterns[0].stops.some((j) => world.transit.stops[j].name === x.name)).map((l) => l.id) })).filter((x) => matchName(f, x.name) && !seen.has(x.name) && seen.add(x.name)), ...world.m.streets.filter((x) => matchName(f, x)).map((x, k) => ({ kind: 'point' as const, x: k * 300, z: 200, label: x, from: 'street' as const }))]; },
  async describe() { await wait(state === 'live' ? 700 : 0); return { text: world.m.text, source: 'Wikipedia', url: 'https://www.wikipedia.org/', licence: 'CC BY-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/' }; },
  flyTo: (p) => log('fly', p.name), pickOnMap: () => new Promise((r) => { picked = r; }), cancelPick() { picked?.(null); picked = null; },
  async search() { await wait(state === 'live' ? 900 : state === 'seek' ? 1e8 : 0); return world.routes; }, preview(r) { log('preview', r?.id); film = r ? filmOf(r) : null; }, start(r, leg = 0) { route = r; T = r.legs[leg]?.t0 ?? 0; playing = true; }, exit() { playing = false; route = null; },
  play() { playing = true; }, pause() { playing = false; }, seek(t) { T = t; }, setSpeed(v) { speed = v; }, setCamera(m) { camera = m; }, recenter() {},
  setHour: (h) => log('hour', h), setQuality: (v) => log('quality', v), setMuted: (m) => log('muted', m), setLang: (l) => { log('lang', l); document.documentElement.lang = l; }, setLabels: (v) => log('labels', v), setInsets: (i) => { (window as never as { insets: unknown }).insets = i; log('insets', JSON.stringify(i)); },
};
/** a film without a picture: straight lines as long as the legs */
let film: (TourState & { f: number }) | null = null;
function filmOf(r: RouteOption): TourState & { f: number } { let z = 0; const lines = r.legs.map((l): TourLine => { const z0 = z, n = l.kind === 'ride' && l.toIdx !== undefined ? l.toIdx - l.fromIdx! : 0; z -= l.distance; return { kind: l.kind, mode: l.mode, pts: [0, 0, z0, 0, 0, z], stops: n ? Array.from({ length: n + 1 }, (_, k) => (k * l.distance) / n) : undefined }; }), tour = new Tour(r, lines), same = film?.route === r ? film.f : 0; return { route: r, tour, frame: tour.frame(same), playing: true, astray: false, exact: !q.has('rough'), f: same }; }
await loadLang(lang ?? startLang());
const root = document.getElementById('app')!, ui = createUi({ root, actions, lang, hour, dataDate: { overture: '2026-12-16.0', osm: '2026-12-21' }, attribution: state === 'about' ? ['Building outlines: İstanbul Büyükşehir Belediyesi open data'] : [] });
root.addEventListener('pointerdown', (e) => { if (picked && e.target === root) { const r = picked; picked = null; r({ kind: 'point', x: 40, z: 80, from: 'map' }); } });
const total = (r: RouteOption) => { const l = r.legs[r.legs.length - 1]; return l.t0 + l.duration + 9; };
const push = () => { if (!route) return; const f = world.frame(route, T); ui.playback({ playing, speed, t: T, duration: total(route), route, camera, ...f }); };
let still = false, last = performance.now(); const loop = () => { const n = performance.now(), dt = Math.min(0.1, (n - last) / 1000); last = n; if (route && playing && !frozen) { T += dt * speed * 6; if (T >= total(route)) { playing = false; T = total(route) - 0.01; push(); ui.finished(route); route = null; } } push(); if (film && !route) { if (film.playing && !still) { film.f = Math.min(film.tour.length, film.f + dt); if (film.f >= film.tour.length) film.playing = false; } film.frame = film.tour.frame(film.f); ui.tour?.(film); } requestAnimationFrame(loop); }; loop();

/** the start page with its little scene, as the app shows it */
async function table() {
  const r = new THREE.WebGLRenderer({ antialias: true, reversedDepthBuffer: true, preserveDrawingBuffer: true }), i = ui.lang; r.setPixelRatio(devicePixelRatio); r.setSize(innerWidth, innerHeight); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.domElement.style.cssText = 'position:fixed;inset:0'; document.body.prepend(r.domElement);
  const d = await Diorama.make({ stop: i === 'tr' ? 'Durak' : 'Stop', goal: i === 'tr' ? 'Varış noktası' : 'Destination', line: 'T1' }), at = q.get('at'); d.rtl = i === 'ar'; d.onTime = () => ui.story(d.step, d.part); if (at !== null) { d.time = Number(at) - 1.2; for (let k = 0; k < 24; k++) d.update(0.05, innerWidth, innerHeight); r.render(d.scene, d.camera); return; }
  let l = performance.now(); r.setAnimationLoop((n) => { d.update(Math.min(0.1, (n - l) / 1000), innerWidth, innerHeight); l = n; r.render(d.scene, d.camera); });
}
if (q.get('scene') !== '0' && /^(landing|search|loading|problem|live)$/.test(state) && !(state === 'problem' && q.get('kind') === 'webgl')) await table();

// --- drive the interface into the wanted state --------------------------------------------
const $ = <E extends HTMLElement>(s: string) => document.querySelector<E>(s)!, click = async (s: string) => { const e = $(s); if (!e) throw new Error(`nothing at ${s}`); e.click(); await wait(30); };
const type = async (s: string, v: string) => { const e = $<HTMLInputElement>(s); e.focus(); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); await wait(330); };
async function ends() {
  const pick = async (f: string, name: string) => { await type(`[data-field="${f}"]`, name); await click('#t3-found .opt'); };
  await pick('from', world.m.from); await pick('to', world.m.to); await wait(60);
}
async function drive() {
  if (state === 'landing' || state === 'live') return; if (state === 'search') return void await type('#t3-city', q.get('q') ?? 'san'); if (state === 'problem') return ui.problem((q.get('kind') ?? 'offline') as 'offline', () => {});
  if (state === 'loading') { const c = world.m.city; ui.loading(0.1, 'data', c.names?.[ui.lang] ?? c.name); ui.loading(Number(q.get('f') ?? 0.58), (q.get('stage') ?? 'world') as LoadStage); return; }
  ui.area(info()); await wait(40); if (state === 'explore') { if (q.has('from')) { await type('[data-field="from"]', world.m.from); await click('#t3-found .opt'); } if (q.has('group')) await click(`.chip:nth-child(${q.get('group')})`); if (q.has('low')) { await wait(50); } return; }
  if (state === 'settings' || state === 'about') { await click(`[data-a="${state}"]`); if (q.has('scroll')) $('.dlg-b').scrollTop = Number(q.get('scroll')); return; }
  if (state === 'field') return void $('[data-field="from"]').focus(); if (state === 'suggest') return void await type('[data-field="to"]', q.get('q') ?? world.m.to.slice(0, 2)); if (state === 'place') { ui.placeTapped(world.sights.find((p) => p.name === world.m.to)!); return; } if (state === 'stop') return ui.stopTapped({ kind: 'stop', stop: 4, name: world.transit.stops[4].name, mode: world.transit.stops[4].mode, lines: world.transit.lines.map((l) => l.id) });
  if (state === 'pick') { $('[data-field="from"]').focus(); await wait(30); return void await click('[data-a="pick"]'); }
  await ends(); const trip = Number(q.get('trip') ?? (state === 'taxi' ? world.routes.length - 1 : 0)); if (trip) await click(`.picks > :nth-child(${trip + 1})`); if (/^(routes|steps|notransit|seek)$/.test(state)) {
    if (!film) return; still = true; if (q.has('step')) { const s = filmSteps(film.tour)[Number(q.get('step'))]; film.f = s.t0 + (s.t1 - s.t0) * 0.5; } if (q.has('f')) film.f = Number(q.get('f')); if (q.has('over')) { film.f = film.tour.length; film.playing = false; } film.astray = q.has('astray'); if (state === 'steps' && innerWidth < 720) await click('[data-a="grip"]'); if (q.has('scroll')) $('.p-body').scrollTop = Number(q.get('scroll')); return;
  }
  await click('.fabs [data-a="closer"]'); frozen = true; const r = route!; const leg = q.has('leg') ? Number(q.get('leg')) : -1;
  const is: Record<string, (f: JourneyFrame, t: number) => boolean> = { walk: (f) => f.phase === 'walk' && f.legS! > 12, turn: (f) => f.phase === 'walk' && f.legS! > 50, cross: (f) => f.phase === 'crossing', gate: (f) => f.phase === 'gate', wait: (f, t) => f.phase === 'wait' && t - r.legs[f.leg].t0 > 60, ride: (f) => f.phase === 'ride' && f.remain > 1 && r.legs[f.leg].mode !== 'funicular', last: (f) => f.phase === 'ride' && f.remain === 1 && r.legs[f.leg].mode !== 'funicular', taxi: (f) => f.phase === 'ride' || f.phase === 'wait', arrive: (f) => f.phase === 'arrive' };
  const want = is[state] ?? is.arrive; for (let t = 0; t < total(r); t += 1) { const f = world.frame(r, t).frame; if (want(f, t) && (leg < 0 || f.leg === leg)) { T = t + Number(q.get('dt') ?? 0); break; } }
  playing = !q.has('paused'); speed = 2; ui.setHour(hour); await wait(160); if (q.has('pop')) { document.querySelectorAll<HTMLElement>('.row-ctl > [data-a="pop"]')[['speed', 'cam', 'more'].indexOf(q.get('pop')!)].click(); await wait(30); }
  if (state === 'free') ui.hint('hintFree');
}
void drive().catch((e) => console.error(e)).finally(async () => { await document.fonts.ready; await wait(260); (window as never as { __ready: boolean }).__ready = true; });
Object.assign(window, { ui, actions });
