/** The application: glues the world, the router, the journey player and the interface together. */
import * as THREE from 'three';
import { BLOCK_Z, type AreaDef, type CameraMode, type City, type Lang, type Place, type Quality, type RouteOption, type TransitData, type Vec3 } from '../contracts';
import { CityAudio } from '../audio/audio';
import { CameraRig, type RigSubject } from '../camera/rig';
import { clamp, smoothstep } from '../core/math';
import { driveLeft } from '../core/region';
import { styleFor, type StyleProfile } from '../core/style';
import { describe } from '../geo/describe';
import { Frame, keyTile } from '../geo/frame';
import { Nets } from '../geo/nets';
import { nameIn, PlacesWorld } from '../geo/places';
import { ShapeBuilder } from '../geo/shapes';
import type { PackIndex } from '../geo/pack';
import { tidy } from '../geo/store';
import { TransitWorld } from '../geo/transit';
import type { SourceDef } from '../geo/worker';
import type { RouteEnd } from '../routing/router';
import { Tour, type TourLine } from '../tour/tour';
import type { AppActions, AppMode, CreateUi, Endpoint, Insets, LonLat, Playback, TourState, UiHandle } from '../ui/api';
import { POPULAR } from '../ui/cities';
import type { FrameInfo } from '../world/layer';
import { Scenery, buildLayers, preloadParts } from '../world/scenery';
import { World } from '../world/world';
import { Ahead, type Lead } from './ahead';
import { whenBack } from './gpu';
import { lightHall, loadUnderground, prepareTraveller, prepareVehicle } from './actors';
import { streetStairs } from '../model/street/plan';
import { frontOf, HEROES, widthOf } from '../world/landmarks/hero/table';
import { Planner } from './planner';
import { Engine } from './engine';
import { Diorama } from '../model/diorama';
import { dict, isRtl } from '../ui/i18n';
import { Plates, Puck, Ribbons, WAY, type Plate, type PlateRules } from './overlay';
import { JourneyPlayer, vehicleOf } from './player';
import { renewed } from './version';

export interface AppOptions { root: HTMLElement; canvas: HTMLCanvasElement; createUi: CreateUi; base: string /* folder with world/ */; source?: SourceDef; pack?: PackIndex /* the only cities there are */; start?: { lon: number; lat: number; country?: string; name?: string }; lang?: Lang /* asked for in the address */ }
interface AreaState { area: AreaDef; frame: Frame; style: StyleProfile; left: boolean; world: World; nets: Nets; plan: Planner; scenery: Scenery; transit: TransitData; sights: Place[]; city: City | null; reach: number; inside?: (x: number, z: number) => boolean /* a packed city ends before its lines do */ }
const REACH = 14000; // metres around the centre that belong to an area

const QUIET = { frame: null, pace: 1, height: 200, night: 0, coast: 0, green: 0, busy: 0, inside: false, vehicleDist: 1e3, playing: false };
export class App {
  readonly engine: Engine; readonly rig: CameraRig; readonly audio = new CityAudio(); ui!: UiHandle; private st: AreaState | null = null; private places: PlacesWorld; private transitW: TransitWorld; private ahead: Ahead; private mode: AppMode = 'landing';
  private ribbons = new Ribbons(); private plates = new Plates(); private puck = new Puck(); private player: JourneyPlayer | null = null; private route: RouteOption | null = null; private picker: ((e: Endpoint | null) => void) | null = null; private camMode: CameraMode = 'tps'; private token = 0; private wasStreaming = false; private keys = new Set<string>(); private hour = 10; private platesT = 0; private subject: RigSubject | null = null; private ends: { from?: RouteEnd; to?: RouteEnd } = {}; private lang: Lang = 'en'; private sceneKey = ''; private stern = new THREE.Vector3();

  constructor(private o: AppOptions) {
    this.places = new PlacesWorld(o.base + 'world'); this.transitW = new TransitWorld(o.base + 'world/transit/');
    const known = (lon: number, lat: number) => POPULAR.find((c) => Math.hypot(c.lat - lat, c.lon - lon) < 0.1) ?? null;
    this.ahead = new Ahead({ source: o.source, known, town: async (lon, lat) => (o.pack ? null : this.places.nearestCity(lon, lat)), name: (t) => ('names' in t && t.names?.[this.lang]) || t.name || '', only: o.pack && ((k) => { const [bx, by] = keyTile(BLOCK_Z, k); return `buildings/14/${bx}/${by}` in o.pack!.tiles; }) });
    this.engine = new Engine(o.canvas, (dt) => this.frame(dt)); this.engine.scene.add(this.ribbons.object, this.plates.object, this.puck.object);
    this.rig = new CameraRig(this.engine.camera, o.canvas, { ground: (x, z) => this.st?.world.terrain.at(x, z) ?? 0, clear: (a, b) => (this.st ? Math.min(this.st.world.obstacles.clear01(a.x, a.y, a.z, b.x, b.y, b.z), this.st.scenery.clear(a, b)) : 1), folk: (a, b) => this.st?.scenery.folk(a, b) ?? false, leafy: (p) => this.st?.world.obstacles.crown(p.x, p.y, p.z) ?? false }); this.rig.onTap = (x, y) => this.tap(x, y); this.rig.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.engine.onQuality = (q) => { if (this.st) { this.st.world.quality = q; this.st.scenery.setQuality(q); } this.ui?.setQuality(q); };
    this.rig.onGrab = () => { if (this.show && !this.player) this.show.astray = true; };
    this.engine.onLost = () => this.dark(); this.engine.onLate = () => this.ui.pause(true);
    this.engine.onGone = () => { this.audio.update(0.1, QUIET); this.table?.dispose(); this.table = null; this.engine.stage = null; this.st?.world.empty(); this.st?.scenery.renew(); if (this.st) this.ui.streaming(true); };
    this.engine.onRestored = () => { this.ui.pause(false); const s = this.st; if (s) { s.world.empty(); s.scenery.renew(); s.world.renew(); this.wasStreaming = false; this.ui.streaming(false); this.rig.hardCut(); } if (this.atHome) { this.atHome = false; this.home(true); } };
    this.ui = o.createUi({ root: o.root, actions: this.actions(), lang: o.lang, hour: this.hour, dataDate: this.dates, packed: o.pack?.cities }); this.lang = this.ui.lang; this.engine.env.setHour(this.hour);
    window.addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; /* a shortcut of the browser; a Mac never reports that its letter was let go */ if (!(e.target as HTMLElement).closest?.('input,textarea,select')) this.keys.add(e.code); }); window.addEventListener('keyup', (e) => { if (e.key === 'Meta') this.keys.clear(); else this.keys.delete(e.code); }); window.addEventListener('blur', () => this.keys.clear()); window.addEventListener('offline', () => { if (this.st) this.ui.hint('problemOffline'); }); this.engine.start();
    const first = () => { if (o.start) void this.goTo(o.start, o.start.country).catch((e) => { console.error(e); this.ui.problem(navigator.onLine === false ? 'offline' : 'load', first); }); else this.idle(); }; first();
  }
  private dates = { overture: '2026-12', osm: '2026-12' }; // the interface reads it when the credits open

  // --- areas -----------------------------------------------------------------------------
  /** for the screenshot tool */
  booted = false; stage = '';
  private async goTo(t: City | LonLat, country?: string, own = false): Promise<void> {
    try { await this.open(t, country, own); } catch (e) { this.ahead.forget(); if (await renewed()) await new Promise(() => {}); throw e; }
  }
  private async open(t: City | LonLat, country?: string, own = false, flat = false /* the terrain server is out of reach: rather a city without hills than none */): Promise<void> {
    const id = ++this.token; this.booted = false; const { lon, lat } = t, name = ('names' in t && t.names?.[this.lang]) || t.name || '', say = (f: number, s: 'data' | 'world' | 'transit' | 'finish') => { this.stage = `${s} ${Math.round(f * 100)}`; this.engine.calm(); if (id === this.token) this.ui.loading(f, s, name || undefined); }; say(0.02, 'data');
    const lead = flat ? this.ahead.flat(t, country) : this.ahead.prime(t, country, !this.st), { area, def } = await lead.area; if (id !== this.token) return; const cc = area.country, frame = new Frame(area), style = styleFor(cc, lat, lon), left = driveLeft(cc), first = lead.keys, pk = this.o.pack; if (def.kind === 'live') this.dates.overture = def.release;
    this.leave(); this.ahead.take(lead, area, def); this.engine.relocate(lat, lon, cc); const nets = new Nets(frame), scenery = new Scenery({ style, left, quality: this.engine.quality, area, frame, source: def, nets }), layers = buildLayers(style, left, area, this.engine.quality);
    const world = new World(area, this.ahead.pool, layers, { add: (b) => scenery.addBlock(b), early: (b) => scenery.addEarly(b), remove: (k) => scenery.removeBlock(k), nets: (n) => nets.add(n) }, this.engine.quality); if (pk) world.only = (k) => { const [bx, by] = keyTile(BLOCK_Z, k); return `buildings/14/${bx}/${by}` in pk.tiles; };
    const st: AreaState = { area, frame, style, left, world, nets, plan: null as never, scenery, transit: { stops: [], lines: [] }, sights: [], city: null, reach: REACH }; this.engine.scene.add(world.group, scenery.object); this.st = st; scenery.attach(world);
    const box = { x0: -REACH, z0: -REACH, x1: REACH, z1: REACH }; say(0.08, 'data'); this.rig.flyTo(0, 0, 760, { yaw: 0.35, pitch: 0.6, instant: true }); this.rig.setMode('free');
    const data = Promise.all([this.transitW.load(area, frame, box).catch((e: unknown) => { console.warn('transit', e); return { stops: [], lines: [] } as TransitData; }), this.places.near(lon, lat, REACH / 1000).catch(() => [] as Place[])]);
    // the picture opens with the houses in the middle; streets, trees and the blocks around come while the visitor already looks and searches
    let there = false; const middle = new Promise<void>((r) => { void world.needBlocks(first, (n, all) => { if (!there) say(0.1 + (0.5 * n) / Math.max(1, all), n ? 'world' : 'data'); if (n === all) r(); }, (k) => { if (k === first[0]) r(); }); });
    const silent = lead.hills.then((h) => (h.flat && !flat && def.kind === 'live' && !def.flat ? undefined : new Promise<void>(() => {}))); // the terrain server fell silent: no block will ever be ready
    await Promise.race([new Promise<void>((r) => setTimeout(r, 150000)) /* a line that only drips: go with what is there, or say so */, middle, silent]); there = true; if (id !== this.token) return;
    if (!first.some((k) => world.shown(k))) { if (def.kind === 'live' && !def.flat && (await Promise.race([lead.hills, undefined]))?.flat) return this.open(t, country, own, true); throw new Error('no map data'); }
    void scenery.horizon(); /* far hills share the line with the first blocks: they come second */ say(0.62, 'transit'); const [[transit, sights], city] = await Promise.all([data, Promise.race([lead.city, new Promise<null>((r) => setTimeout(r, 1200, null))])]); if (id !== this.token) return; st.transit = transit; st.city = city; const only = pk?.cities.find((c) => Math.hypot(c.lat - lat, c.lon - lon) < 0.1)?.box; if (only) { const inside = (q: { lon: number; lat: number }) => q.lon > only[0] && q.lat > only[1] && q.lon < only[2] && q.lat < only[3]; sights.splice(0, sights.length, ...sights.filter(inside)); st.inside = (x, z) => inside({ lon: frame.lon(x), lat: frame.lat(z) }); } for (const p of sights) { p.x = frame.x(p.lon); p.z = frame.z(p.lat); } for (const h of HEROES) { const p = sights.find((q) => q.id === h.wikidata || q.wikidata === h.wikidata); if (p) { p.lon = h.lon; p.lat = h.lat; p.x = frame.x(h.lon); p.z = frame.z(h.lat); p.height = h.height; p.fame = Math.max(p.fame, 92); } } st.sights = sights; const shapes = new ShapeBuilder(nets, world.terrain, area); shapes.blocked = (x, y, z) => !!world.obstacles.at(x, z, y, 2.2); st.plan = new Planner({ frame, nets, transit, shapes, needNets: (p, f) => world.needNets(p, f), needWays: (p, into, part, exact, f) => world.needWays(p, into, part, exact, f) }); st.plan.refine();
    scenery.setTransit(transit); scenery.setSights(sights); say(0.7, 'finish'); this.mode = 'explore'; const t0 = performance.now(); let all = 0; while (id === this.token && performance.now() - t0 < 4000) { await new Promise((r) => setTimeout(r, 40)); const m = world.missingAt(0, 0, 260) + this.engine.compiling; /* the middle of the picture; what lies around fills in while the camera moves */ all = Math.max(all, m, 1); say(0.7 + 0.29 * clamp(1 - m / all, 0, 1), 'finish'); if (!m && performance.now() - t0 > 80) break; } if (id !== this.token) return;
    this.ui.area({ city, country: cc, lon, lat, own, sights, hasTransit: transit.lines.length > 0 }); this.rig.flyTo(0, 0, 620, { yaw: -0.25, pitch: 0.52 }); this.refreshPlates(); this.booted = true; this.later(id, st, lead);
  }
  /** what nobody waits for */
  private later(id: number, st: AreaState, l: Lead) {
    const quiet = (ms: number, f: () => void) => setTimeout(() => { if (id === this.token || this.st === st) f(); }, ms); quiet(1500, () => void prepareTraveller()); quiet(8000, () => { void this.ahead.news(); void tidy(this.dates.overture); });
    if (l.late && !this.o.pack) quiet(1200, () => void this.places.nearestCity(l.lon, l.lat).then((c) => { if (this.st === st && c && Math.hypot(c.lat - l.lat, c.lon - l.lon) < 0.6) { st.city = c; this.ui.town?.(c); } }, () => {}));
  }
  /** the start page is open: when it has come to rest, everything that every city needs is fetched */
  private idle() { setTimeout(() => { if (this.st || this.mode !== 'landing' || this.stage) return; void this.ahead.warm(); preloadParts(); setTimeout(() => { if (!this.o.pack && !this.st && !this.stage) void this.places.preloadCities().catch(() => {}); }, 1500); }, 600); }
  private leave() { this.stopJourney(); const s = this.st; if (!s) return; s.world.dispose(); s.scenery.dispose(); this.engine.scene.remove(s.world.group, s.scenery.object); this.ribbons.clear(); this.plates.clear(); this.st = null; this.route = null; this.ends = {}; /* its stops and lines are numbers of the old city */ this.mode = 'landing'; }
  private refineLoaded() { this.st?.plan?.refine(5); }

  private typed = 0; // the last search on the start page: its best answer is fetched ahead
  // --- interface actions -------------------------------------------------------------------
  private actions(): AppActions {
    const near = (e: Endpoint): { x: number; z: number } => (e.kind === 'place' ? e.place : e.kind === 'stop' ? this.st!.transit.stops[e.stop] : e);
    return {
      searchCities: async (q) => { const n = ++this.typed, l = await this.places.cities(q, this.lang, 12); if (l[0]) setTimeout(() => { if (n === this.typed && this.mode === 'landing') this.ahead.prime(l[0], undefined, !this.st); }, 300); return l; }, prime: (t) => { this.typed++; this.ahead.prime(t, undefined, !this.st); }, goTo: (t) => this.goTo(t),
      locate: () => this.locate(), sights: () => this.st?.sights ?? [], searchPlaces: (q) => Promise.resolve(this.findPlaces(q)), describe: (p) => describe(p, this.lang), latin: (n) => this.st?.nets.latin(n), transit: () => this.st?.transit ?? { stops: [], lines: [] },
      flyTo: (p) => { this.rig.setMode('free'); this.rig.flyTo(p.x, p.z, clamp((p.size ?? 60) * 3.2, 170, 700), { pitch: 0.5 }); },
      pickOnMap: () => new Promise((r) => { this.picker?.(null); this.picker = r; this.o.canvas.style.cursor = 'crosshair'; }), cancelPick: () => { this.picker?.(null); this.picker = null; this.o.canvas.style.cursor = ''; },
      search: (a, b, first) => this.search(this.end(a, near(a)), this.end(b, near(b)), first), preview: (r) => this.preview(r), tourPlay: (on) => this.tourPlay(on), tourTo: (f) => { const T = this.show; if (T) { T.f = f; T.over = false; T.astray = false; T.playing = true; this.rig.cut(1.1); } }, start: (r, leg) => void this.begin(r, leg ?? 0), exit: () => this.exit(),
      play: () => { void this.audio.start(); this.player?.play(); }, pause: () => this.player?.pause(), seek: (t) => { this.player?.seek(t); this.rig.hardCut(); }, setSpeed: (m) => { if (this.player) this.player.speed = m; }, setCamera: (m) => this.setCamera(m), recenter: () => this.rig.recenter(),
      setHour: (h) => { this.hour = h; this.engine.env.setHour(h); }, setQuality: (q) => this.engine.setQuality(q), setMuted: (m) => this.audio.setOn(!m), setLang: (l) => { this.lang = l; this.refreshPlates(); if (this.table) { this.table.words(this.words()); this.table.rtl = isRtl(l); } }, home: (on) => this.home(on), setLabels: (on) => { this.plates.enabled = on; }, setInsets: (i) => { this.engine.setInsets(i); this.plates.cover = i; }, setWords: (i) => { this.beside = i; if (this.table) this.table.cover = i; },
    };
  }
  /** The little scene of the start page plays in the same canvas and with the same materials as the city. It is built anew each time: nothing of it stays in memory beside a city. */
  private table: Diorama | null = null; private atHome = false; private beside: Insets | null = null;
  private words() { const d = dict(this.lang); return { stop: d.stopPlain, goal: d.destination, line: 'T1' }; }
  private home(on: boolean) {
    if (on === this.atHome) return; this.atHome = on; const e = this.engine; if (!on) { e.stage = null; this.table?.dispose(); this.table = null; e.env.setHour(this.hour); return; }
    void Diorama.make(this.words()).then(async (t) => { if (!this.atHome || this.table) return t.dispose(); this.table = t; t.still = matchMedia('(prefers-reduced-motion: reduce)').matches; t.rtl = isRtl(this.lang); if (this.beside) t.cover = this.beside; t.words(this.words()); await e.renderer.compileAsync(t.scene, t.camera).catch(() => {}); if (this.table !== t) return; t.onTime = () => this.ui?.story(t.step, t.part); e.stage = t; });
  }
  private title(p: Pick<Place, 'name' | 'names'>) { return nameIn(p, this.lang); }
  /** the name as it stands on the sign there, small below the readable one */
  private onSign(p: Pick<Place, 'name' | 'names'>) { return p.name && p.name !== this.title(p) ? p.name : undefined; }
  /** in the language of now, not of the search */
  private endTitle(e: RouteEnd) { const p = e.place && this.st?.sights.find((q) => q.id === e.place); return this.title(p || e) || '•'; }
  private end(e: Endpoint, at: { x: number; z: number }): RouteEnd { const s = this.st!, p = (e.kind === 'place' && frontOf(e.place.wikidata ?? e.place.id, s.frame)) || at, y = s.world.terrain.at(p.x, p.z), guess = !s.world.terrain.has(p.x, p.z); return e.kind === 'place' ? { x: p.x, y, z: p.z, guess, name: this.title(e.place), place: e.place.id, size: p === at ? e.place.size : undefined /* a landmark with a front of its own needs no other */ } : e.kind === 'stop' ? { x: p.x, y, z: p.z, guess, name: e.name, names: s.transit.stops[e.stop]?.names } : { x: p.x, y, z: p.z, guess, name: e.label ?? '', names: this.latin(e.label) }; }
  private latin(street: string | undefined) { const en = street && this.st?.nets.latin(street); return en ? { en } : undefined; }
  private async locate(): Promise<Endpoint | null> {
    const id = this.token, pos = await new Promise<GeolocationPosition | null>((r) => { if (!navigator.geolocation) return r(null); navigator.geolocation.getCurrentPosition(r, () => r(null), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }); }); if (!pos || id !== this.token /* a city was opened or a trip begun before the answer came */) return null; const { longitude: lon, latitude: lat } = pos.coords, near = () => !!this.st && Math.hypot(this.st.frame.x(lon), this.st.frame.z(lat)) <= this.st.reach * 0.8;
    if (!near()) await this.goTo({ lon, lat }, undefined, true); if (!near()) return null; const f = this.st!.frame; return { kind: 'point', x: f.x(lon), z: f.z(lat), from: 'gps', label: this.streetAt(f.x(lon), f.z(lat)) };
  }
  private streetAt(x: number, z: number): string | undefined { const n = this.st?.nets.nearestWalk(x, z, 90); return n?.name || undefined; }
  private findPlaces(q: string): Endpoint[] {
    const s = this.st; if (!s) return []; const k = norm(q), out: { e: Endpoint; w: number }[] = [], score = (t: string) => { const n = norm(t), i = n.indexOf(k); return i < 0 ? 0 : i === 0 ? 3 : /[\s\-'’(]/.test(n[i - 1]) ? 2 : k.length > 2 ? 0.7 : 0; };
    for (const p of s.sights) { const w = Math.max(score(p.name), ...Object.values(p.names ?? {}).map((n) => score(n!))); if (w) out.push({ e: { kind: 'place', place: p }, w: w + p.fame / 30 }); }
    const seen = new Set<string>(); s.transit.stops.forEach((q2, i) => { const w = Math.max(score(q2.name), ...Object.values(q2.names ?? {}).map((n) => score(n!))); if (!w || (s.inside && !s.inside(q2.x, q2.z)) || seen.has(q2.name + q2.mode)) return; seen.add(q2.name + q2.mode); out.push({ e: { kind: 'stop', stop: i, name: q2.name, mode: q2.mode, lines: q2.lines }, w: w + (q2.mode === 'bus' ? 0 : 0.8) + Math.min(q2.lines.length, 8) * 0.05 - Math.hypot(q2.x, q2.z) / 9000 }); });
    for (const n of s.nets.streets(k, 12)) out.push({ e: { kind: 'point', x: n.x, z: n.z, label: n.name, from: 'street' }, w: Math.max(score(n.name), score(s.nets.latin(n.name) ?? '')) - 0.2 }); return out.sort((a, b) => b.w - a.w).slice(0, 14).map((o) => o.e);
  }

  // --- routes ------------------------------------------------------------------------------
  private async search(from: RouteEnd, to: RouteEnd, first?: (r: RouteOption[]) => void): Promise<RouteOption[]> {
    const s = this.st!; this.ends = { from, to }; const list = await s.plan.search(from, to, first && ((l) => { if (this.st !== s) return; this.mode = 'routes'; first(l); })); if (this.st !== s) return []; if (!list.length && [from, to].some((e) => !s.plan.knows(e))) throw new Error('the streets there did not arrive'); /* not the same as "there is no way" */ this.mode = 'routes'; this.refreshPlates(); return list;
  }
  private legLines(r: RouteOption, live = false) {
    const s = this.st!, out: { pts: ArrayLike<number>; color: string; dotted: boolean; width?: number }[] = r.legs.map((l) => {
      if (l.path && l.path.length >= 6) return { pts: l.path, color: WAY, dotted: l.kind === 'walk' }; const line = s.transit.lines.find((x) => x.id === l.line), p = line?.patterns.find((x) => x.id === l.pattern); if (!line || !p) { const a = this.ends.from, b = this.ends.to; return { pts: a && b ? [a.x, a.y, a.z, b.x, b.y, b.z] : [], color: WAY, dotted: false }; }
      if (p.shape) { const o: number[] = [], S = p.shape; let acc = 0; const a = p.dist[l.fromIdx!], b = p.dist[l.toIdx!]; for (let i = 0; i < S.length; i += 3) { if (i) acc += Math.hypot(S[i] - S[i - 3], S[i + 1] - S[i - 2], S[i + 2] - S[i - 1]); if (acc >= a - 5 && acc <= b + 5) { const g = s.world.terrain.at(S[i], S[i + 2], S[i + 1]); o.push(S[i], live ? S[i + 1] : Math.max(S[i + 1], g), S[i + 2]); } } if (o.length >= 6 && a > -6 && b < acc + 6 /* an earlier trip on this line built another stretch of it */) return { pts: o, color: WAY, dotted: false }; }
      return { pts: p.stops.slice(l.fromIdx!, l.toIdx! + 1).flatMap((i) => { const q = s.transit.stops[i]; return [q.x, Math.max(q.y, s.world.terrain.at(q.x, q.z)), q.z]; }), color: WAY, dotted: false };
    });
    const e = this.ends.to, q = out[out.length - 1]?.pts, m = q?.length ?? 0; if (r.gap && e && m >= 3) { const a = [q[m - 3], q[m - 1]], N = Math.max(2, Math.ceil(r.gap / 12)), pts: number[] = []; for (let k = 0; k <= N; k++) { const x = a[0] + ((e.x - a[0]) * k) / N, z = a[1] + ((e.z - a[1]) * k) / N; pts.push(x, s.world.terrain.at(x, z), z); } out.push({ pts, color: '#8a8f98', dotted: true, width: 3.5 }); } // no street goes on to the sight itself: the last metres as a thin link
    return out;
  }
  /** the city around both ends and around the stations of a trip */
  private blocksOf(r: RouteOption, s: AreaState): number[] { const [from, to] = s.plan.endsOf(r).map((e) => s.world.blocksAround(e.x, e.z, 45)); return [...(from ?? []), ...r.legs.flatMap((l) => (l.kind === 'ride' && l.line && !['bus', 'trolleybus', 'tram', 'ferry'].includes(l.mode!) ? [l.from.stop!, l.to.stop!] : [])).flatMap((i) => s.world.blocksAround(s.transit.stops[i].x, s.transit.stops[i].z, 70)), ...(to ?? [])]; }
  /** Everything a trip needs before its first step. Begun when the map with its line stands still, so that the play button finds it done. */
  private getReady(r: RouteOption, s: AreaState): ReturnType<Planner['prepare']> {
    if (this.packing?.r === r) return this.packing.done; const done = (async () => { const a = this.ends.from; return s.plan.prepare(r, undefined, s.world.needBlocks([...(a ? s.world.blocksAround(a.x, a.z, 260) : []), ...this.blocksOf(r, s)])); })(); const own = (this.packing = { r, done }); done.catch(() => { if (this.packing === own) this.packing = null; }); return done;
  }
  private packing: { r: RouteOption; done: ReturnType<Planner['prepare']> } | null = null;
  /** once the map stands still, the vehicles of the shown route are built one by one and its first streets fetched */
  private readyFor(r: RouteOption, s: AreaState) {
    clearTimeout(this.soon); clearTimeout(this.soonMap); if (r.rough) return; /* the exact one follows in a moment */ this.soonMap = window.setTimeout(() => { if (this.route === r && this.st === s && !this.player) this.getReady(r, s).catch(() => {}); }, 500); const legs = r.legs.map((l, i) => [l, i] as const).filter(([l]) => l.kind === 'ride').slice(0, 3), next = () => { const e = legs.shift(); if (!e || this.route !== r || this.st !== s || this.player) return; void prepareVehicle(...vehicleOf(e[0], e[1], { transit: s.transit, style: s.style, driveLeft: s.left })).then(() => { this.soon = window.setTimeout(next, 500); }); }; this.soon = window.setTimeout(next, 1500);
  }
  private soon = 0; private soonMap = 0;
  private preview(r: RouteOption | null) {
    this.route = r; if (!this.st || !r) { this.show = null; this.ribbons.clear(); this.refreshPlates(); return; } this.readyFor(r, this.st); const lines = this.legLines(r); this.ribbons.set(lines, 2.5); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const l of lines) for (let i = 0; i < l.pts.length; i += 3) { x0 = Math.min(x0, l.pts[i]); x1 = Math.max(x1, l.pts[i]); z0 = Math.min(z0, l.pts[i + 2]); z1 = Math.max(z1, l.pts[i + 2]); }
    for (const e of [this.ends.from, this.ends.to]) if (e && x1 > x0) { const q = this.st.sights.find((p) => p.id === e.place) ?? e; x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); } // the plate of a large sight stands in its middle, not where the way ends
void x0; void x1; void z0; void z1; this.film(r, lines); this.refreshPlates();
  }

  // --- the film from above -------------------------------------------------------------------
  /** the film of the route on the screen */
  private show: (TourState & { f: number; over: boolean }) | null = null;
  private film(r: RouteOption, lines: { pts: ArrayLike<number> }[]) {
    const s = this.st!, old = this.show, legs = r.legs.map((l, i): TourLine => { const pts = lines[i]?.pts ?? []; if (l.kind === 'walk') return { kind: 'walk', pts }; const p = s.transit.lines.find((x) => x.id === l.line)?.patterns.find((x) => x.id === l.pattern), d0 = p ? p.dist[l.fromIdx!] : 0; return { kind: 'ride', mode: l.mode, pts, stops: p?.dist.slice(l.fromIdx!, l.toIdx! + 1).map((d) => d - d0) }; }), to = this.ends.to, place = to && s.sights.find((q) => q.id === to.place), g = place ? { x: place.x, y: s.world.terrain.at(place.x, place.z), z: place.z, size: place.size, tall: place.height } : to ? { x: to.x, y: to.y, z: to.z } : null;
    const tour = new Tour(r, legs, g), same = old && old.route.id === r.id ? old : null, f = same ? (same.f / same.tour.length) * tour.length : 0; this.show = { route: r, tour, frame: tour.frame(f), playing: same?.playing ?? true, astray: same?.astray ?? false, exact: !r.rough, f, over: same?.over ?? false }; this.rig.setMode('free'); if (!same || !same.astray) this.rig.cut(same ? 0.8 : 1.4);
  }
  private tourPlay(on: boolean) { const T = this.show; if (!T) return; if (on && T.over) { T.f = 0; T.over = false; } if (on && (T.astray || !T.f)) this.rig.cut(1.1); if (on) T.astray = false; T.playing = on; }
  private showTour(dt: number) {
    const T = this.show; if (!T || this.player || this.mode !== 'routes') { if (this.shown) { this.shown = false; this.ui.tour?.(null); } return; } const v = this.engine.view; if (T.playing) { T.f += dt; if (T.f >= T.tour.length) { T.f = T.tour.length; T.playing = false; T.over = true; } }
    T.frame = T.tour.frame(T.f); if (!T.astray) this.rig.follow(T.tour.view(T.f, v.w / v.h)); this.shown = true; this.ui.tour?.(T);
    if ((this.lead -= 1) <= 0) { this.lead = 20; const list = []; for (let k = 0; k <= 8; k++) { const q = T.tour.view(Math.min(T.tour.length, T.f + k * 1.5), v.w / v.h); list.push({ x: q.x, z: q.z, r: clamp(q.dist * 0.7, 240, 900), w: 0.3 + k * 0.3 }); } this.st!.world.setFocus(list); }
  }
  private shown = false; private spot = new THREE.Vector3();
  /** metre of the drawn line up to which the film is */
  private tourDone(): number { const T = this.show; return T ? (this.ribbons.starts[T.frame.leg] ?? 0) + T.frame.m : -1; }

  // --- journey ------------------------------------------------------------------------------
  private async begin(r: RouteOption, leg: number) {
    const s = this.st; if (!s) return; const id = ++this.token, t0 = performance.now(), fail = () => { this.exit(); if (s.world.failedAt < t0) return this.ui.unplayable(r); /* part of the map did not arrive: the trip stays in the list for another try */ this.ui.setMode('routes'); this.ui.hint(navigator.onLine === false ? 'problemOffline' : 'problemLoad'); }; void this.audio.start(); this.stopJourney(); s.plan.halt(); this.mode = 'journey'; this.ui.streaming(true); const slow = setTimeout(() => { if (id === this.token) this.ui.streaming(true, 'tripSoon'); }, 900); try {
      const f = await this.getReady(r, s).then((q) => q && s.plan.prepare(r)) /* again, because another trip may have used the same line since */; if (id !== this.token) return; if (!f) return fail(); const place = s.sights.find((p) => p.id === f.to.place); if (place) { const t = s.world.obstacles.topAt(place.x, place.z) - s.world.terrain.at(place.x, place.z); if (t > (place.height ?? 0) + 3) place.height = t; } /* the list of sights knows the hall below a tower, the houses know the tower */ const goal = (this.goal = place ? this.standing(place) : null), target: Vec3 | undefined = goal ? [goal.x, s.world.terrain.at(goal.x, goal.z) + clamp(goal.tall * 0.55, 6, 90), goal.z] : undefined; if (f.option.legs.some((l) => l.kind === 'ride' && ((l.from.stop !== undefined && s.transit.stops[l.from.stop].underground) || (l.to.stop !== undefined && s.transit.stops[l.to.stop].underground)))) await loadUnderground();
      const p = new JourneyPlayer(f.option, { scene: this.engine.scene, transit: s.transit, style: s.style, driveLeft: s.left, ground: (x, z) => s.world.terrain.at(x, z), target, sight: goal ?? undefined, stairs: (q, x, z) => streetStairs(q, x, z, s.scenery.around), onEvent: (e) => this.audio.event(e), onEnd: () => this.ui.finished(f.option) }, leg);
      const a = p.frame.avatar; await Promise.all([p.prepare(), s.world.needBlocks(s.world.blocksAround(a.x, a.z, 260))]); if (id !== this.token) { p.dispose(); return; } this.player = p; this.route = f.option; this.ribbons.set(this.legLines(f.option, true), 0.35); this.rig.setMode(this.camMode); p.setFirstPerson(this.camMode === 'fps'); this.rig.cut(2.2); this.refreshPlates(); await this.engine.compiled(1500); if (id !== this.token) return; this.engine.calm(); p.play();
    } catch (e) { if (id !== this.token) return; /* the visitor is somewhere else already: exit() would stop the new city */ console.error(e); fail(); } finally { clearTimeout(slow); if (id === this.token) this.ui.streaming(false); }
  }
  /** What the trip ends at, as it stands in the model: the landmark itself, the tallest thing on the ground of a temple, or the houses there. A height from the lists alone would send the camera to look at the sky. */
  private goal: { x: number; z: number; tall: number; size: number } | null = null;
  private standing(p: Place): { x: number; z: number; tall: number; size: number } {
    const s = this.st!, size = widthOf([p.wikidata, p.id], p.size) ?? 40, own = { x: p.x, z: p.z, tall: p.height ?? 24, size }; if (HEROES.some((h) => h.wikidata === p.wikidata || h.wikidata === p.id)) return own; const m = s.scenery.monument(p.x, p.z, clamp(size / 2, 25, 170)); if (m && m.tall > Math.min(own.tall, 40) * 0.7) return m;
    let top = -Infinity; const g = s.world.terrain.at(p.x, p.z), R = clamp(size / 2, 4, 30); for (const r of [0, R * 0.5, R]) for (let k = 0; k < (r ? 8 : 1); k++) top = Math.max(top, s.world.obstacles.topAt(p.x + Math.sin(k * 0.785) * r, p.z + Math.cos(k * 0.785) * r) - g); return { ...own, tall: top > 3 ? Math.min(own.tall, top * 1.2) : Math.min(own.tall, 24) };
  }
  private setCamera(m: CameraMode) { this.camMode = m; if (this.player) { this.rig.setMode(m); this.player.setFirstPerson(m === 'fps'); } }
  /** The device took the 3D picture away and does not give it back. Loading the page again by ourselves makes it worse: the browser then refuses every new picture for two minutes. So the visitor is told, and the page comes back when 3D does. */
  private dark() { this.token++; this.leave(); const again = () => location.reload() /* the address knows the place; the light level is remembered (gpu.ts) */; whenBack(again); this.ui.problem('gpu', again); }
  private stopJourney() { this.player?.dispose(); this.player = null; this.subject = null; this.st?.scenery.setScene(null, false); this.st?.world.setFocus([]); this.engine.setCutaway(null); if (this.st) this.st.world.group.visible = true; }
  private exit() { this.token++; const r = this.route; this.ui.streaming(false); this.stopJourney(); this.mode = 'routes'; this.rig.setMode('free'); if (r) this.preview(r); }

  // --- picking and plates --------------------------------------------------------------------
  private ground(px: number, py: number): THREE.Vector3 | null {
    const r = this.o.canvas.getBoundingClientRect(), c = this.engine.camera, d = new THREE.Vector3(((px - r.left) / r.width) * 2 - 1, 1 - ((py - r.top) / r.height) * 2, 0.5).unproject(c).sub(c.position).normalize(), p = c.position.clone(), T = this.st!.world.terrain; if (d.y > -0.01) return null; let s = Math.max(1, (p.y - 200) * 0.2);
    for (let i = 0; i < 700; i++) { p.addScaledVector(d, s); const g = T.at(p.x, p.z); if (p.y <= g) { p.addScaledVector(d, -s); if (s < 0.3) return p.setY(g); s *= 0.35; } else s = Math.max(0.2, Math.min((p.y - g) * 0.6, 60)); } return null;
  }
  private tap(x: number, y: number) {
    const s = this.st; if (!s || (this.mode === 'journey' && !this.picker)) return; const r = this.o.canvas.getBoundingClientRect(), plate = this.plates.hit(x - r.left, y - r.top), g = this.ground(x, y);
    const sight = plate?.kind === 'sight' ? s.sights.find((p) => p.id === plate.id) : g ? this.sightAt(g) : undefined;
    if (this.picker) { const done = this.picker; this.picker = null; this.o.canvas.style.cursor = ''; if (sight) done({ kind: 'place', place: sight }); else if (g) done({ kind: 'point', x: g.x, z: g.z, from: 'map', label: this.streetAt(g.x, g.z) }); else done(null); return; }
    if (sight) this.ui.placeTapped(sight); else if (plate?.kind === 'stop') { const i = Number(plate.id.slice(1)), q = s.transit.stops[i]; this.ui.stopTapped({ kind: 'stop', stop: i, name: q.name, mode: q.mode, lines: q.lines }); }
  }
  private sightAt(g: THREE.Vector3): Place | undefined { let b: Place | undefined, bd = 1e9; for (const p of this.st!.sights) { const d = Math.hypot(p.x - g.x, p.z - g.z) - Math.min((p.size ?? 30) / 2, 90); if (d < 14 && d - p.fame * 0.1 < bd) { bd = d - p.fame * 0.1; b = p; } } return b; }
  private refreshPlates() {
    const s = this.st; if (!s) return; if (this.player) return this.journeyPlates(this.player); const out: Plate[] = [], T = s.world.terrain, y = (x: number, z: number, h: number) => T.at(x, z) + h, c = this.rig.at, onRoute = this.route && this.mode !== 'explore';
    for (const p of s.sights.filter((q) => q.cat !== 'station' && q.fame > 9) /* the stops have plates of their own, brands (theme parks, company museums) get none */.sort((a, b) => b.fame - Math.hypot(b.x - c.x, b.z - c.z) / 60 - a.fame + Math.hypot(a.x - c.x, a.z - c.z) / 60).slice(0, 90)) out.push({ id: p.id, text: this.title(p), x: p.x, z: p.z, y: y(p.x, p.z, (p.height ?? 14) + 5), prio: p.fame, kind: 'sight', far: 500 + p.fame * 55 });
    if (onRoute) { const { from, to } = this.ends; if (from) out.push({ id: 'from', text: this.endTitle(from), sub: this.onSign(from), x: from.x, z: from.z, y: y(from.x, from.z, 4), prio: 900, kind: 'from' }); if (to) { const p = s.sights.find((q) => q.id === to.place), o = p ?? to; out.push({ id: 'to', text: this.endTitle(to), sub: this.onSign(o), x: o.x, z: o.z, y: y(o.x, o.z, (p?.height ?? 6) + 6), prio: 950, kind: 'to' }); }
      for (const l of this.route!.legs) if (l.kind === 'ride' && l.line) { const line = s.transit.lines.find((x) => x.id === l.line)!; for (const i of [l.from.stop!, l.to.stop!]) { const q = s.transit.stops[i]; out.push({ id: `s${i}`, text: this.title(q) || '•', sub: this.onSign(q), x: q.x, z: q.z, y: Math.max(q.y, T.at(q.x, q.z)) + 4.2, prio: 800, kind: 'stop', color: line.color, chip: line.ref }); } } }
    else for (const [i, q] of s.transit.stops.entries()) { const d = Math.hypot(q.x - c.x, q.z - c.z); if (q.name && d < (q.mode === 'bus' ? 350 : 1100)) out.push({ id: `s${i}`, text: this.title(q), x: q.x, z: q.z, y: Math.max(q.y, T.at(q.x, q.z)) + 4.2, prio: q.mode === 'bus' ? 5 : 18, kind: 'stop', ...this.chip(q.lines[0]), far: q.mode === 'bus' ? 330 : 1300 }); }
    this.plates.set(out);
  }

  private chip(line: string | undefined) { const l = this.st!.transit.lines.find((x) => x.id === line); return { color: l?.color, chip: l?.ref }; }
  /** On the way: the destination, the next stop and a few famous neighbours. */
  private journeyPlates(p: JourneyPlayer) {
    const s = this.st!, out: Plate[] = [], T = s.world.terrain, f = p.frame, map = this.rig.mode === 'bird', { from, to } = this.ends, c = this.subject?.head ?? this.rig.at, leg = p.timeline.legs[f.leg], next = p.timeline.legs[f.leg + 1], near = (x: number, z: number) => Math.hypot(x - c.x, z - c.z);
    if (to) { const q = this.goal, o = q ?? to; out.push({ id: 'to', text: this.endTitle(to), x: o.x, z: o.z, y: T.at(o.x, o.z) + (q?.tall ?? 6) + 6, foot: q && q.tall > 20 ? T.at(q.x, q.z) + 12 : undefined, prio: 950, kind: 'to' }); } if (map && from) out.push({ id: 'from', text: this.endTitle(from), x: from.x, z: from.z, y: T.at(from.x, from.z) + 4, prio: 900, kind: 'from' });
    const stop = f.avatar.inVehicle ? f.nextStop : leg?.kind === 'walk' && next?.kind === 'ride' ? next.from.stop : undefined, ride = f.avatar.inVehicle ? leg : next; if (stop !== undefined && !(s.transit.stops[stop].underground && f.avatar.inVehicle)) { const q = s.transit.stops[stop]; if (q.name) out.push({ id: `s${stop}`, text: this.title(q), sub: this.onSign(q), x: q.x, z: q.z, y: Math.max(q.y, T.at(q.x, q.z)) + 4.6, prio: 800, kind: 'stop', ...this.chip(ride?.line) }); }
    for (const q of s.sights.filter((k) => k.fame >= (map ? 30 : 42) && k.id !== to?.place && k.cat !== 'station' && near(k.x, k.z) < (map ? 1500 : 150 + k.fame * 14)).sort((a, b) => b.fame - near(b.x, b.z) / 40 - a.fame + near(a.x, a.z) / 40).slice(0, 12)) out.push({ id: q.id, text: this.title(q), x: q.x, z: q.z, y: T.at(q.x, q.z) + (q.height ?? 14) + 5, prio: q.fame - near(q.x, q.z) / 40, kind: 'sight' });
    this.plates.set(out);
  }
  /** plates never hang in front of the traveller, over the vehicle or over a house that hides the place */
  private rules(sub: RigSubject | null): PlateRules {
    if (!sub || !this.st || this.rig.mode === 'bird') return this.player ? { sights: 8, top: Math.max(70, this.plates.cover.top + 6) } : {}; const w = this.st.world, c = this.engine.camera, { w: W, h: H } = this.engine.size, a = this.ray.copy(sub.head).setY(sub.head.y + 0.25).project(c), x = (a.x * 0.5 + 0.5) * W, y = (0.5 - a.y * 0.5) * H, b = this.ray.copy(sub.head).setY(sub.head.y - 1.6).project(c), y1 = (0.5 - b.y * 0.5) * H, r = Math.max(14, (y1 - y) * 0.32), e = c.position;
    return { sights: 3, top: Math.max(70, this.plates.cover.top + (sub.vehicle && W < 720 ? 70 /* the next stop or a tip hangs there */ : 6)), keep: this.rig.mode === 'fps' ? null : [x - r, y - 14, x + r, y1], see: (p) => { if (this.rig.behindVehicle(p)) return false; const d = p.distanceTo(e); for (let k = 1; k < 14; k++) { const t = k / 14; if (w.terrain.at(e.x + (p.x - e.x) * t, e.z + (p.z - e.z) * t) > e.y + (p.y - e.y) * t + 1) return false; } const q = Math.min(1, 34 / d) /* long rays take wide steps: look at the near part closely */; if (w.obstacles.clear01(e.x, e.y, e.z, e.x + (p.x - e.x) * q, e.y + (p.y - e.y) * q, e.z + (p.z - e.z) * q) < (q < 1 ? 1 : 0.5)) return false; return w.obstacles.clear01(e.x, e.y, e.z, p.x, p.y, p.z) > 1 - Math.min(0.5, 30 / d); } };
  }
  private ray = new THREE.Vector3();
  /** metre of the drawn route up to which the trip is done */
  private done(p: JourneyPlayer): number {
    const f = p.frame, l = p.timeline.legs[f.leg], s0 = this.ribbons.starts[f.leg] ?? 0; if (l?.kind !== 'ride') return f.legS === undefined ? s0 + (f.phase === 'arrive' ? 1e6 : 0) : this.ribbons.closest(f.avatar.x, f.avatar.z, s0 + f.legS) + 0.5; if (f.phase === 'alight' || f.phase === 'ascend') return this.ribbons.starts[f.leg + 1] ?? 1e6;
    if (!f.avatar.inVehicle || !f.vehicle) return s0; const pat = this.st?.transit.lines.find((x) => x.id === l.line)?.patterns.find((x) => x.id === l.pattern); return s0 + Math.max(0, f.vehicle.s - (pat ? Math.max(0, pat.dist[l.fromIdx!] - 5) : 0));
  }

  // --- frame ----------------------------------------------------------------------------------
  private frame(dt: number) {
    const s = this.st, e = this.engine; if (!s) { this.audio.update(dt, QUIET); return; } if (this.rig.mode === 'free') for (const k of this.keys) this.rig.key(k, dt);
    this.showTour(dt); const p = this.player, film = !p && this.shown ? this.show : null, sub = (this.subject = p ? p.update(dt) : null), f = sub?.frame ?? null; this.rig.update(dt, sub); const under = !!f?.underground, roam = !!sub && !under && this.rig.mode === 'free' /* looks around on its own: the city is needed where it looks */, cam = e.camera, focus = sub && !roam ? sub.head : this.rig.at, height = cam.position.y - s.world.terrain.at(cam.position.x, cam.position.z);
    if (p && f) this.foresee(p, roam); const info: FrameInfo = { dt, time: e.time, camera: cam, focus, hour: this.hour, night: e.env.night, mode: this.rig.mode, underground: under, quality: s.world.quality, within: !!p && this.within(cam.position) };
    e.env.shadowRadius = clamp(sub && !roam && this.rig.mode !== 'bird' ? 34 + height * 1.6 : cam.position.distanceTo(focus) * 1.05, 34, 520); e.env.sun.shadow.intensity = 1 - smoothstep(300, 480, height); /* from there up the city is a map: no shadows, and half of the triangles stay away (engine.ts) */ e.env.dome.visible = !under; lightHall(e.env, under); e.env.update(e.time, focus, e.renderer);
    const riding = !!f?.avatar.inVehicle && !under; e.setCutaway(sub && !roam && this.rig.mode !== 'fps' && this.rig.mode !== 'bird' /* the map marks him anyway */ && !under && !this.rig.indoors && !this.rig.aboard && !(riding && f?.vehicle?.kind === 'ferry') ? (riding ? this.seen.copy(sub.vehicle?.pos ?? sub.head).setY((sub.vehicle?.pos ?? sub.head).y + 1.7) : sub.head) : null, riding ? 2.6 : f?.phase === 'arrive' ? 0.62 * clamp(1.6 - cam.position.distanceTo(focus) / 25, 0, 1) : 0.62, this.rig.indoors && this.rig.mode !== 'fps');
    s.world.update(info); const sc = p?.scene() ?? null, key = sc ? `${sc.stop.id}${sc.arriving}` : ''; if (key !== this.sceneKey) { this.sceneKey = key; s.scenery.setScene(sc?.stop ?? null, sc?.arriving ?? false, sc?.side); } s.scenery.update(info, { door: p?.door ?? null, boss: sub?.vehicle && f?.vehicle ? { x: sub.vehicle.pos.x, z: sub.vehicle.pos.z, h: sub.vehicle.heading, len: sub.vehicle.spec.length, v: f.vehicle.speed } : null, avatar: sub && f && !f.avatar.inVehicle ? sub.head : null, facing: sub?.heading, pace: p?.playing ? sub!.pace : 1, height, stern: f?.vehicle?.kind === 'ferry' && f.avatar.inVehicle && sub?.vehicle ? this.stern.set(sub.vehicle.pos.x - Math.sin(sub.vehicle.heading) * 26, sub.vehicle.pos.y + 6, sub.vehicle.pos.z + Math.cos(sub.vehicle.heading) * 26) : null });
    const map = this.rig.mode === 'bird' || this.rig.mode === 'free', cabin = this.rig.indoors; this.ribbons.update(e.size.w, e.size.h, map); this.ribbons.ghost(!f || (map && height > 30), !p); this.ribbons.setDone(p ? this.done(p) : film ? this.tourDone() : -1); this.ribbons.object.visible = !under && !cabin && !(p && this.rig.mode === 'cinema');
    this.puck.update(film ? this.spot.set(film.frame.x, film.frame.y + 2, film.frame.z) : sub && f && this.rig.mode === 'bird' && !under ? sub.head : null, film ? film.frame.heading : sub?.heading ?? 0, cam, e.size.h); if (p && (this.platesT -= dt) < 0) { this.platesT = 0.6; this.refreshPlates(); } this.plates.update(dt, cam, e.size.w, e.size.h, under || cabin || !!(sub?.low && this.rig.mode !== 'bird') || (!!p && this.rig.mode === 'cinema'), this.rules(sub)); if (!p && (this.platesT -= dt) < 0 && this.mode === 'explore') { this.platesT = 1.2; this.refreshPlates(); this.refineLoaded(); }
    if (p && f) { this.pb.playing = p.playing; this.pb.speed = p.speed; this.pb.t = p.t; this.pb.duration = p.timeline.duration; this.pb.frame = f; this.pb.route = this.routeOf(p); this.pb.camera = this.camMode; this.pb.upcoming = p.upcoming(99); this.ui.playback(this.pb); }
    const busy = !p && s.world.missing > 6; if (busy !== this.wasStreaming) { this.wasStreaming = busy; this.ui.streaming(busy); }
    this.audio.update(dt, { frame: f, pace: sub?.pace ?? 1, height, night: e.env.night, ...s.scenery.mood(focus), inside: !!f?.avatar.inVehicle && (this.rig.mode === 'fps' || under), vehicleDist: sub?.vehicle ? cam.position.distanceTo(sub.vehicle.pos) : 1e3, playing: !p || p.playing });
  }
  private seen = new THREE.Vector3();
  private within(c: THREE.Vector3) { return !!this.st!.world.obstacles.at(c.x, c.z, c.y); }
  private pb = {} as Playback; private routeCache: { p: JourneyPlayer; r: RouteOption } | null = null;
  /** the option as played: same route, exact leg times */
  private routeOf(p: JourneyPlayer) { if (this.routeCache?.p !== p) this.routeCache = { p, r: { ...p.route, legs: p.timeline.legs, duration: p.timeline.duration } }; return this.routeCache.r; }
  /** what the trip will need in the next moments gets loaded first */
  private lead = 0; private foresee(p: JourneyPlayer, roam: boolean) { if ((this.lead -= 1) > 0) return; this.lead = 20; const list = []; let t = p.t; if (roam) list.push({ x: p.frame.avatar.x, z: p.frame.avatar.z, r: 340, w: 0.3 }); for (let k = 1; k <= 9 && t < p.timeline.duration; k++) { t += Math.max(4, p.timeline.pace(t) * 5 * Math.max(1, p.speed)); const f = p.timeline.sample(t), ug = f.underground; list.push({ x: f.avatar.x, z: f.avatar.z, r: ug ? 60 : 340, w: 0.4 + k * 0.35 }); } this.st!.world.setFocus(list); }
  /** test hook */
  get debug() { return { st: this.st, player: this.player, search: (a: Endpoint, b: Endpoint) => this.actions().search(a, b), begin: (r: RouteOption, l = 0) => this.begin(r, l), info: this.engine.renderer.info }; }
}
const norm = (s: string) => s.replace(/[İIı]/g, 'i').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
