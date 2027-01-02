/** The application: glues the world, the router, the journey player and the interface together. */
import * as THREE from 'three';
import { BLOCK_Z, type AreaDef, type CameraMode, type City, type Lang, type Place, type Quality, type RouteOption, type TransitData, type Vec3 } from '../contracts';
import { CityAudio } from '../audio/audio';
import { CameraRig, type RigSubject } from '../camera/rig';
import { G, LAMPS } from '../core/env';
import { clamp, lerp, lerpAngle, smooth, smoothstep } from '../core/math';
import { sameName } from '../core/names';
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
import { StreetNames, type Later } from '../tour/names';
import { drawn, type DrawnLeg } from '../tour/lines';
import type { Pin } from '../tour/pins';
import { Stage, through } from '../tour/stage';
import { Tour, type TourGoal, type TourView } from '../tour/tour';
import type { AppActions, AppMode, CreateUi, Endpoint, Insets, LonLat, Playback, TourState, UiHandle } from '../ui/api';
import { POPULAR } from '../ui/cities';
import { circle, wanted } from '../tour/need';
import { akin } from '../routing/choose';
import type { FrameInfo } from '../world/layer';
import { Scenery, buildLayers, preloadParts } from '../world/scenery';
import { World } from '../world/world';
import { Ahead, type Lead, slowLine } from './ahead';
import { device } from './device';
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

export interface AppOptions { root: HTMLElement; canvas: HTMLCanvasElement; createUi: CreateUi; base: string /* folder with world/ */; source?: SourceDef; pack?: PackIndex /* the only cities there are */; start?: { lon: number; lat: number; country?: string; name?: string; trip?: [string, string] }; lang?: Lang /* asked for in the address */ }
interface AreaState { area: AreaDef; frame: Frame; style: StyleProfile; left: boolean; world: World; nets: Nets; plan: Planner; scenery: Scenery; transit: TransitData; sights: Place[]; city: City | null; reach: number; inside?: (x: number, z: number) => boolean /* a packed city ends before its lines do */ }
const REACH = 14000; // metres around the centre that belong to an area

const QUIET = { frame: null, pace: 1, height: 200, night: 0, coast: 0, green: 0, busy: 0, inside: false, vehicleDist: 1e3, playing: false };
export class App {
  readonly engine: Engine; readonly rig: CameraRig; readonly audio = new CityAudio(); ui!: UiHandle; private st: AreaState | null = null; private places: PlacesWorld; private transitW: TransitWorld; private ahead: Ahead; private mode: AppMode = 'landing';
  private ribbons = new Ribbons(); private plates = new Plates(); private puck = new Puck(); private stage3 = new Stage(); private names = new StreetNames((x, z) => this.st?.world.terrain.at(x, z) ?? 0, device.lean); private player: JourneyPlayer | null = null; private route: RouteOption | null = null; private picker: ((e: Endpoint | null) => void) | null = null; private camMode: CameraMode = 'tps'; private token = 0; private wasStreaming = false; private keys = new Set<string>(); private hour = 10; private platesT = 0; private subject: RigSubject | null = null; private ends: { from?: RouteEnd; to?: RouteEnd } = {}; private lang: Lang = 'en'; private sceneKey = ''; private stern = new THREE.Vector3();

  constructor(private o: AppOptions) {
    this.places = new PlacesWorld(o.base + 'world'); this.transitW = new TransitWorld(o.base + 'world/transit/');
    const known = (lon: number, lat: number) => POPULAR.find((c) => Math.hypot(c.lat - lat, c.lon - lon) < 0.1) ?? null;
    this.ahead = new Ahead({ source: o.source, known, town: async (lon, lat) => (o.pack ? null : this.places.nearestCity(lon, lat)), name: (t) => ('names' in t && t.names?.[this.lang]) || t.name || '', only: o.pack && ((k) => { const [bx, by] = keyTile(BLOCK_Z, k); return `buildings/14/${bx}/${by}` in o.pack!.tiles; }) });
    this.engine = new Engine(o.canvas, (dt) => this.frame(dt)); this.engine.scene.add(this.ribbons.object, this.stage3.object);
    this.rig = new CameraRig(this.engine.camera, o.canvas, { ground: (x, z) => this.st?.world.terrain.at(x, z) ?? 0, clear: (a, b) => (this.st ? Math.min(this.st.world.obstacles.clear01(a.x, a.y, a.z, b.x, b.y, b.z), this.st.scenery.clear(a, b)) : 1), folk: (a, b) => this.st?.scenery.folk(a, b) ?? false, leafy: (p) => this.st?.world.obstacles.crown(p.x, p.y, p.z) ?? false }); this.rig.onTap = (x, y) => this.tap(x, y); this.rig.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.engine.onQuality = (q) => { if (this.st) { this.st.world.quality = q; this.st.scenery.setQuality(q); } this.ui?.setQuality(q); };
    this.rig.onGrab = () => { if (!this.show) this.st?.world.setFocus([]); if (this.show && !this.player) this.show.astray = true; this.hand = null; };
    this.engine.onLost = () => this.dark(); this.engine.onLate = () => this.ui.pause(true);
    this.engine.onGone = () => { this.audio.update(0.1, QUIET); this.table?.dispose(); this.table = null; this.engine.stage = null; this.st?.world.empty(); this.st?.scenery.renew(); if (this.st) this.ui.streaming(true); };
    this.engine.onRestored = () => { this.ui.pause(false); const s = this.st; if (s) { s.world.empty(); s.scenery.renew(); s.world.renew(); this.wasStreaming = false; this.ui.streaming(false); this.rig.hardCut(); } if (this.atHome) { this.atHome = false; this.home(true); } };
    this.ui = o.createUi({ root: o.root, actions: this.actions(), lang: o.lang, hour: this.hour, dataDate: this.dates, packed: o.pack?.cities }); this.lang = this.ui.lang; this.names.setLang(this.lang); this.engine.env.setHour(this.hour);
    window.addEventListener('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey) return; /* a shortcut of the browser; a Mac never reports that its letter was let go */ if (!(e.target as HTMLElement).closest?.('input,textarea,select')) this.keys.add(e.code); }); window.addEventListener('keyup', (e) => { if (e.key === 'Meta') this.keys.clear(); else this.keys.delete(e.code); }); window.addEventListener('blur', () => this.keys.clear()); window.addEventListener('offline', () => { if (this.st) this.ui.hint('problemOffline'); }); this.engine.start();
    const first = () => { if (o.start) void this.goTo(o.start, o.start.country, false, o.start.trip).catch((e) => { console.error(e); this.ui.problem(navigator.onLine === false ? 'offline' : 'load', first); }); else this.idle(); }; first();
  }
  private dates = { overture: '2026-12', osm: '2026-12' }; // the interface reads it when the credits open

  // --- areas -----------------------------------------------------------------------------
  /** for the screenshot tool */
  booted = false; stage = '';
  private async goTo(t: City | LonLat, country?: string, own = false, trip?: [string, string]): Promise<void> {
    this.typed++; /* the last search shall not fetch another city now */ this.places.yield(); this.trip = trip ?? null; try { await this.open(t, country, own); } catch (e) { this.ahead.forget(); if (await renewed()) await new Promise(() => {}); throw e; }
  }
  private async open(t: City | LonLat, country?: string, own = false, flat = false /* the terrain server is out of reach: rather a city without hills than none */): Promise<void> {
    const id = ++this.token; this.booted = false; const { lon, lat } = t, name = ('names' in t && t.names?.[this.lang]) || t.name || '', say = (f: number, s: 'data' | 'world' | 'transit' | 'finish') => { this.stage = `${s} ${Math.round(f * 100)}`; this.engine.calm(); if (id === this.token) this.ui.loading(f, s, name || undefined); }; say(0.02, 'data');
    const pool = this.ahead.pool, go = () => { if (this.opening === id) { this.opening = -1; pool.hold(false); } }; this.opening = id; pool.hold(true); setTimeout(go, 4000);
    const lead = flat ? this.ahead.flat(t, country) : this.ahead.prime(t, country, !this.st), { area, def } = await lead.area; if (id !== this.token) return; const cc = area.country, frame = new Frame(area), style = styleFor(cc, lat, lon), left = driveLeft(cc), first = lead.keys, pk = this.o.pack; if (def.kind === 'live') this.dates.overture = def.release;
    this.leave(); this.ahead.take(lead, area, def); this.engine.relocate(lat, lon, cc); const nets = new Nets(frame), scenery = new Scenery({ style, left, quality: this.engine.quality, area, frame, source: def, nets }), layers = buildLayers(style, left, area, this.engine.quality);
    const world = new World(area, this.ahead.pool, layers, { add: (b) => scenery.addBlock(b), early: (b) => scenery.addEarly(b), remove: (k) => scenery.removeBlock(k), nets: (n) => nets.add(n), named: (n) => { this.names.add(n); void scenery.ways.add(n, false); } }, this.engine.quality); if (pk) world.only = (k) => { const [bx, by] = keyTile(BLOCK_Z, k); return `buildings/14/${bx}/${by}` in pk.tiles; };
    const st: AreaState = { area, frame, style, left, world, nets, plan: null as never, scenery, transit: { stops: [], lines: [] }, sights: [], city: null, reach: REACH }; this.engine.scene.add(world.group, scenery.object); this.st = st; scenery.attach(world);
    const box = { x0: -REACH, z0: -REACH, x1: REACH, z1: REACH }, trip = this.trip; say(0.08, 'data'); this.rig.flyTo(0, 0, 2600, { yaw: -0.25, pitch: 1, instant: true }); this.rig.setMode('free');
    const data = Promise.all([this.transitW.load(area, frame, box).catch((e: unknown) => { console.warn('transit', e); return { stops: [], lines: [] } as TransitData; }), this.places.near(lon, lat, REACH / 1000).catch(() => [] as Place[])]);
    // the picture opens with the map of the whole city or with the houses in the middle, whichever is there first; the rest comes while the visitor already looks and searches
    let map = false; world.drafting = true; setTimeout(() => { world.drafting = false; }, 2500); setTimeout(go, slowLine() ? 2500 : 300); const chart = scenery.overview().then((ok) => { go(); world.drafting = false; return ok ? void (map = true) : trip ? world.needSketch(first) /* no map of the city: then its houses open the picture, also for a trip */ : new Promise<void>(() => {}); });
    // the ends of a trip are known as soon as the sights are: their houses do not wait for the map
    if (trip) void data.then(([, sights]) => { if (id !== this.token) return; const l = trip.map((q) => sights.find((p) => p.id === q || p.wikidata === q)).filter((p) => !!p).map((p) => ({ x: frame.x(p.lon), z: frame.z(p.lat), r: 260, w: -0.1 })); if (l.length > 1) { world.setFocus(l); const c = circle(l); scenery.survey({ ...c, r: c.r * 1.25 /* the film looks a little farther than the two ends, and must not have the map drawn again */ }); } else void world.needSketch(first); }, () => {});
    let there = false; const middle = new Promise<void>((r) => { if (trip) return; /* the houses around its ends come first, see below */ void world.needSketch(first, (k) => { if (!there) say(0.4, 'world'); if (k === first[0]) r(); }).then(r); });
    const silent = lead.hills.then((h) => (h.flat && !flat && def.kind === 'live' && !def.flat ? undefined : new Promise<void>(() => {}))); // the terrain server fell silent: no block will ever be ready
    await Promise.race([new Promise<void>((r) => setTimeout(r, 150000)) /* a line that only drips: go with what is there, or say so */, middle, chart, silent]); there = true; if (id !== this.token) return;
    if (!map && !first.some((k) => world.shown(k))) { if (def.kind === 'live' && !def.flat && (await Promise.race([lead.hills, undefined]))?.flat) return this.open(t, country, own, true); throw new Error('no map data'); }
    say(0.62, 'transit'); const [[transit, sights], city] = await Promise.all([data, Promise.race([lead.city, new Promise<null>((r) => setTimeout(r, map ? 150 : 1200, null)) /* the name may follow: Lead.late */])]); if (id !== this.token) return; st.transit = transit; st.city = city; const only = pk?.cities.find((c) => Math.hypot(c.lat - lat, c.lon - lon) < 0.1)?.box; if (only) { const inside = (q: { lon: number; lat: number }) => q.lon > only[0] && q.lat > only[1] && q.lon < only[2] && q.lat < only[3]; sights.splice(0, sights.length, ...sights.filter(inside)); st.inside = (x, z) => inside({ lon: frame.lon(x), lat: frame.lat(z) }); } for (const p of sights) { p.x = frame.x(p.lon); p.z = frame.z(p.lat); } for (const h of HEROES) { const p = sights.find((q) => q.id === h.wikidata || q.wikidata === h.wikidata); if (p) { p.lon = h.lon; p.lat = h.lat; p.x = frame.x(h.lon); p.z = frame.z(h.lat); p.height = h.height; p.fame = Math.max(p.fame, 92); } } st.sights = sights; const shapes = new ShapeBuilder(nets, world.terrain, area); shapes.blocked = (x, y, z) => !!world.obstacles.at(x, z, y, 2.2); st.plan = new Planner({ frame, nets, transit, shapes, needNets: (p, f) => world.needNets(p, f), needWays: (p, into, part, exact, f) => world.needWays(p, into, part, exact, f), shores: (g) => scenery.shores(g) }); st.plan.refine(); if (trip) st.plan.expect(sights.filter((p) => trip.some((q) => p.id === q || p.wikidata === q)));
    scenery.setTransit(transit); scenery.setSights(sights); if (!st.city && !own) lead.late = true; say(0.7, 'finish'); this.mode = 'explore'; const t0 = performance.now(); let all = 0; while (id === this.token && performance.now() - t0 < (map ? 200 : 4000)) { await new Promise((r) => setTimeout(r, 40)); const m = (map ? 0 : world.missingAt(0, 0, 260)) + this.engine.compiling; /* the middle of the picture; what lies around fills in while the camera moves */ all = Math.max(all, m, 1); say(0.7 + 0.29 * clamp(1 - m / all, 0, 1), 'finish'); if (!m && performance.now() - t0 > (map ? 20 : 80)) break; } if (id !== this.token) return;
    this.ui.area({ city, country: cc, lon, lat, own, sights, hasTransit: transit.lines.length > 0 }); if (!trip) this.rig.flyTo(0, 0, first.some((k) => world.shown(k)) ? 760 : 1250, { yaw: -0.25, pitch: 0.72 }); this.refreshPlates(); this.booted = true; this.later(id, st, lead);
  }
  /** what nobody waits for */
  private later(id: number, st: AreaState, l: Lead) {
    const quiet = (ms: number, f: () => void) => setTimeout(() => { if (id === this.token || this.st === st) f(); }, ms); quiet(1500, () => void prepareTraveller()); quiet(900, () => this.names.ask([{ x: 0, z: 0 }], st.frame, (k) => st.world.pool.quarters(k))); quiet(8000, () => { void this.ahead.news(); void tidy(this.dates.overture); });
    if (l.late && !this.o.pack) quiet(1200, () => void this.places.nearestCity(l.lon, l.lat).then((c) => { if (this.st === st && c && Math.hypot(c.lat - l.lat, c.lon - l.lon) < 0.6) { st.city = c; this.ui.town?.(c); } }, () => {}));
  }
  /** the start page is open: when it has come to rest, everything that every city needs is fetched */
  private idle() { setTimeout(() => { if (this.st || this.mode !== 'landing' || this.stage) return; void this.ahead.warm(); preloadParts(); setTimeout(() => { if (!this.o.pack && !this.st && !this.stage) void this.places.preloadCities().catch(() => {}); }, 1500); }, 600); }
  private leave() { this.stopJourney(); const s = this.st; if (!s) return; s.world.dispose(); s.scenery.dispose(); this.engine.scene.remove(s.world.group, s.scenery.object); this.ribbons.clear(); this.stage3.clear(); this.show = null; this.plates.clear(); this.names.clear(); this.st = null; this.route = null; this.ends = {}; /* its stops and lines are numbers of the old city */ this.mode = 'landing'; }
  private refineLoaded() { this.st?.plan?.refine(5); }

  private typed = 0; // the last search on the start page: its best answer is fetched ahead
  // --- interface actions -------------------------------------------------------------------
  private actions(): AppActions {
    const near = (e: Endpoint): { x: number; z: number } => (e.kind === 'place' ? e.place : e.kind === 'stop' ? this.st!.transit.stops[e.stop] : e);
    return {
      searchCities: async (q, soon) => { const n = ++this.typed, prime = (l: City[]) => { if (l[0]) setTimeout(() => { if (n === this.typed && this.mode === 'landing') this.ahead.prime(l[0], undefined, !this.st); }, 300); }, l = await this.places.cities(q, this.lang, 12, (l) => { if (n === this.typed) { soon?.(l); prime(l); } }); prime(l); return l; }, prime: (t) => { this.typed++; this.ahead.prime(t, undefined, !this.st); }, goTo: (t, trip) => this.goTo(t, undefined, false, trip),
      locate: () => this.locate(), sights: () => this.st?.sights ?? [], searchPlaces: (q) => Promise.resolve(this.findPlaces(q)), describe: (p) => describe(p, this.lang), latin: (n) => this.st?.nets.latin(n), transit: () => this.st?.transit ?? { stops: [], lines: [] },
      flyTo: (p) => { this.rig.setMode('free'); this.rig.flyTo(p.x, p.z, clamp((p.size ?? 60) * 3.2, 170, 700), { pitch: 0.5 }); },
      pickOnMap: () => new Promise((r) => { this.picker?.(null); this.picker = r; this.o.canvas.style.cursor = 'crosshair'; }), cancelPick: () => { this.picker?.(null); this.picker = null; this.o.canvas.style.cursor = ''; },
      search: (a, b, first) => this.search(this.end(a, near(a)), this.end(b, near(b)), first), preview: (r) => this.preview(r), tourPlay: (on) => this.tourPlay(on), tourTo: (f, held) => this.tourTo(f, held), nearStart: () => this.nearStart(), chosen: (e) => this.st?.plan.expect([near(e)]), start: (r, leg) => void this.begin(r, leg ?? this.show?.frame.leg ?? 0), exit: () => this.exit(),
      play: () => { void this.audio.start(); this.player?.play(); }, pause: () => this.player?.pause(), seek: (t) => { this.player?.seek(t); this.rig.hardCut(); }, setSpeed: (m) => { if (this.player) this.player.speed = m; }, setCamera: (m) => this.setCamera(m), recenter: () => this.rig.recenter(),
      setHour: (h) => { this.hour = h; this.engine.env.setHour(h); }, setQuality: (q) => this.engine.setQuality(q), setMuted: (m) => this.audio.setOn(!m), setLang: (l) => { this.lang = l; this.names.setLang(l); this.refreshPlates(); if (this.table) { this.table.words(this.words()); this.table.rtl = isRtl(l); } }, home: (on) => this.home(on), setLabels: (on) => { this.plates.enabled = this.names.enabled = on; }, setInsets: (i) => { this.engine.setInsets(i); this.plates.cover = i; }, setWords: (i) => { this.beside = i; if (this.table) this.table.cover = i; },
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
  private onSign(p: Pick<Place, 'name' | 'names'>) { const t = this.title(p); return p.name && p.name !== t && !sameName(p.name, t) ? p.name : undefined; }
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
  private looking = 0;
  private async search(from: RouteEnd, to: RouteEnd, first?: (r: RouteOption[]) => string | void): Promise<RouteOption[]> {
    const s = this.st!; this.ends = { from, to }; const n = ++this.looking; s.scenery.quiet(true); const list = await s.plan.search(from, to, first && ((l) => (this.st === s ? first(l) : undefined))).finally(() => { if (n === this.looking) s.scenery.quiet(false); }); if (this.st !== s) return []; if (!list.length && [from, to].some((e) => !s.plan.knows(e))) throw new Error('the streets there did not arrive'); /* not the same as "there is no way" */ this.refreshPlates(); return list;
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
    if (this.nearId !== r.id) { this.nearId = r.id; this.near = false; } /* the exact version of a trip keeps the wish */ void this.calm(r, s).then((on) => { if (on) this.readyNow(r, s); });
  }
  private near = false; private nearId = ''; /** the visitor points at the button that leads into the streets: what the walk needs is fetched now */
  private nearStart() { this.near = true; }
  /** Resolves when the film needs nothing more from the line and the computer, or when the visitor wants to look closer; false when another trip is on the screen by then. */
  private async calm(r: RouteOption, s: AreaState): Promise<boolean> {
    for (let still = 0; ; ) { await new Promise((q) => setTimeout(q, 300)); if (this.route !== r || this.st !== s || this.player) return false; if (this.near) return true; const T = this.show; still = s.world.settled && (T?.over || !T?.playing || T.f > 6) ? still + 1 : 0; if (still > 5) return true; }
  }
  private readyNow(r: RouteOption, s: AreaState) {
    clearTimeout(this.soon); clearTimeout(this.soonMap); if (r.rough) return; /* the exact one follows in a moment */ this.soonMap = window.setTimeout(() => { if (this.route === r && this.st === s && !this.player) this.getReady(r, s).catch(() => {}); }, 500); const legs = r.legs.map((l, i) => [l, i] as const).filter(([l]) => l.kind === 'ride').slice(0, 3), next = () => { const e = legs.shift(); if (!e || this.route !== r || this.st !== s || this.player) return; void prepareVehicle(...vehicleOf(e[0], e[1], { transit: s.transit, style: s.style, driveLeft: s.left })).then(() => { this.soon = window.setTimeout(next, 500); }); }; this.soon = window.setTimeout(next, 1500);
  }
  private soon = 0; private soonMap = 0;
  private preview(r: RouteOption | null) {
    if (this.st && this.mode !== 'journey') { if (r) this.mode = 'routes'; else if (this.mode === 'routes') this.mode = 'explore'; /* or the names and stops of the map would stay those of the place where the search began */ } this.route = r; this.names.way(r && r.legs.flatMap((l) => (l.kind === 'walk' && l.path ? [l.path] : []))); this.ribbons.clear(); if (!this.st || !r) { this.show = null; this.surveyed = false; if (this.st) { this.st.world.setFocus([]); this.st.scenery.survey(null); } this.stage3.clear(); this.refreshPlates(); return; } this.film(r); this.refreshPlates(); this.readyFor(r, this.st); void this.trace(r, this.st);
  }

  // --- the film from above -------------------------------------------------------------------
  /** the film of the route on the screen */
  private show: (TourState & { f: number; over: boolean; drawn: DrawnLeg[]; /** the trip its lines come from */ best: RouteOption; /** the ground under the pins at that time */ floor: number[]; /** the house of the goal was there to be measured */ met: boolean }) | null = null;
  /** @param best the same trip as it will be played: its walks lie exactly on the pavements that are drawn */
  private film(r: RouteOption, best: RouteOption = r) {
    const s = this.st!, old = this.show, T = s.world.terrain; if (best.legs.length !== r.legs.length || best.legs.some((l, i) => l.kind !== r.legs[i].kind)) best = r; const legs = drawn(best, s.transit, this.ends, (x, z, y) => T.at(x, z, y ?? 0)), to = this.ends.to, place = to && s.sights.find((q) => q.id === to.place), stand = place && s.world.shown(s.frame.blockAt(place.x, place.z)) ? this.standing(place) : null;
    const g: TourGoal | null = place ? { x: stand?.x ?? place.x, y: T.at(place.x, place.z), z: stand?.z ?? place.z, size: stand?.size ?? place.size, tall: stand?.tall ?? place.height } : to ? { x: to.x, y: T.at(to.x, to.z, to.y), z: to.z } : null, foot = legs[legs.length - 1]?.pts, deck = g && foot && foot.length > 2 && Math.hypot(foot[foot.length - 3] - g.x, foot[foot.length - 1] - g.z) < 90 ? foot[foot.length - 2] : NaN, same = old && (old.route.id === r.id || (old.route.rough && akin(old.route, r, old.frame.leg))) ? old : null; if (g && deck > g.y + 3) g.y = deck; /* a bridge: its middle is not the bed of the river */ const tour = new Tour(r, legs, g, same?.tour), f = same ? Math.min(same.f, tour.length) : 0;
    if (!same) { if (!old?.route.rough) this.patience = 9; this.glide(1.2); const [a, b] = [tour.marks[0], tour.marks[tour.marks.length - 1]]; if (a && b) this.names.ask([a, b, { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }], s.frame, (k) => s.world.pool.quarters(k)); } else if (!same.astray && !this.hand) { const a = same.tour.view(f, this.free.a), b = tour.view(f, this.free.a); if (Math.hypot(a.x - b.x, a.z - b.z) + Math.abs(a.dist - b.dist) > b.dist * 0.01 || Math.abs(a.yaw - b.yaw) > 0.01) this.glide(1.4); } this.rig.setMode('free');
    this.show = { route: r, tour, frame: tour.frame(f), playing: same?.playing ?? true, astray: same?.astray ?? false, exact: !r.rough && legs.every((l) => l.exact), f, over: same?.over ?? false, drawn: legs, best, floor: tour.marks.map((m) => T.at(m.x, m.z)), met: !place || !!stand }; this.stage3.set(tour, legs, this.pins(this.show), this.gap(best, legs)); this.names.rides(legs.filter((l) => l.kind === 'ride' && l.exact && !l.under?.length && Math.hypot(l.pts[l.pts.length - 3] - l.pts[0], l.pts[l.pts.length - 1] - l.pts[2]) < 4000).map((l) => l.pts)); if (!same || !this.surveyed) { this.surveyed = true; const w = tour.whole(1.5); s.scenery.survey({ x: w.x, z: w.z, r: Math.max(2200, w.dist * 0.72) }); } this.lead = 0;
  }
  /** no street goes on to the sight itself: the last metres as a thin link */
  private gap(r: RouteOption, legs: DrawnLeg[]): number[] | null { const e = this.ends.to, q = legs[legs.length - 1]?.pts, m = q?.length ?? 0; if (!r.gap || !e || m < 3) return null; const N = Math.max(2, Math.ceil(r.gap / 12)), o: number[] = []; for (let k = 0; k <= N; k++) { const x = q[m - 3] + ((e.x - q[m - 3]) * k) / N, z = q[m - 1] + ((e.z - q[m - 1]) * k) / N; o.push(x, this.st!.world.terrain.at(x, z, q[m - 2]), z); } return o; }
  /** names and words of the pins, in the language of now */
  private pins(T: NonNullable<App['show']>): Pin[] {
    const s = this.st!, g = T.tour.goal, d = dict(this.lang), { from, to } = this.ends; return T.tour.marks.map((m): Pin => { const l = T.route.legs[m.leg], at = { n: m.n, kind: m.kind, x: m.x, y: m.y + 2.5, z: m.z }; if (m.kind === 'start') return { ...at, name: from ? this.endTitle(from) : '', word: d.start }; if (m.kind === 'goal') return { ...at, y: at.y + (g && (g.tall ?? 0) > 9 ? Math.min(g.tall!, 115) + 2 : 0) /* on top of the sight: there it hides neither the way nor who arrives */, rise: g ? Math.max(0, Math.min(g.tall ?? 0, 330) - 115) : 0, name: to ? this.endTitle(to) : '', word: d.destination };
      const e = m.kind === 'board' ? l.from : l.to, q = e.stop !== undefined ? s.transit.stops[e.stop] : null, L = T.drawn[m.leg]; return { ...at, name: q ? this.title(q) : l.mode === 'taxi' ? (m.kind === 'off' && this.streetAt(m.x, m.z)) || d.mTaxi : e.name, word: m.kind === 'board' ? d.boardNow : d.alightNow, chip: m.kind === 'board' ? L.ref : undefined, color: L.color }; });
  }
  /** The real streets and tracks of the rides, one after the other, while the film already runs; then the whole trip as it will be played. */
  private async trace(r: RouteOption, s: AreaState) {
    if (r.rough) return; /* the exact trip follows; until then the line belongs to the search */ const here = () => this.route === r && this.st === s && !this.player && this.mode === 'routes'; await new Promise((q) => setTimeout(q, 60));
    for (let i = 0; i < r.legs.length && here(); i++) if (r.legs[i].line && !this.show?.drawn[i]?.exact) try { if (await s.plan.track(r, i) && here()) this.film(r); } catch (e) { console.warn('way of the ride', e); }
    if (!here() || !(await this.calm(r, s)) || !here()) return; const p = await this.getReady(r, s).catch(() => null); if (p && here()) this.film(r, p.option);
  }
  private tourTo(f: number, held = false) { const T = this.show; if (!T) return; T.f = clamp(f, 0, T.tour.length); T.over = T.astray = false; T.playing = !held; if (!held || !this.held) this.glide(held ? 0.5 : 1.1); this.held = held; }
  private tourPlay(on: boolean) { const T = this.show; if (!T) return; if (on && T.over) { T.f = 0; T.over = false; this.glide(1.4); } else if (on && T.astray) this.glide(1.1); if (on) T.astray = false; T.playing = on; }
  /** the camera goes over from where it is to that of the film */
  private hand: { v: TourView; t: number; long: number } | null = null; private glide(long: number) { const r = this.rig; this.hand = r.reducedMotion ? null : { v: { x: r.at.x, y: r.at.y, z: r.at.z, dist: r.dist, yaw: r.yaw, pitch: r.pitch }, t: 0, long }; }
  /** `w` on the way from where the camera was */
  private over(w: TourView, H: NonNullable<App['hand']>, t: number) { const k = smooth(Math.min(1, t)), a = H.v; w.x = lerp(a.x, w.x, k); w.y = lerp(a.y, w.y, k); w.z = lerp(a.z, w.z, k); w.dist = Math.exp(lerp(Math.log(a.dist), Math.log(w.dist), k)); w.yaw = lerpAngle(a.yaw, w.yaw, k); w.pitch = lerp(a.pitch, w.pitch, k); }
  /** The next two seconds of the film: names begin only where they can stay long enough to be read. */
  private soonSeen = (): Later[] => {
    const T = this.show!, e = this.engine, { w: W, h: H } = e.size, c = this.eye, calm = this.rig.reducedMotion, L = T.tour.length, stands = !T.playing || (T.route.rough && T.frame.part === 'open'); return [0.6, 1.2, 2].map((t) => {
      const f = stands ? T.f : Math.min(L, T.f + t), q = calm && f < L ? T.tour.still(f) : f, v = this.tourView(T.tour, q), h = this.hand; if (h) this.over(v, h, h.t + t / h.long); this.rig.foresee(v, c); const m = new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).elements, [boxes, line] = this.stage3.foresee(T.tour.frame(q), m, W, H); this.plates.foresee(m, W, H, boxes); boxes.push(...this.goalBox(T.tour.goal, c), ...this.plates.cover.boxes ?? [] /* buttons stay where they are */); return { t, m, boxes, line };
    });
  };
  private eye = new THREE.PerspectiveCamera();
  /** the part of the picture that no panel covers, gently: panels open and close */ private free = { a: 1.5, h: 1 };
  private tourView(T: Tour, f: number): TourView { return through(T.view(f, this.free.a), this.engine.camera.aspect < 0.8 ? 56.25 : 45, this.free.h); }
  private showTour(dt: number) {
    const T = this.show; if (!T || this.player || this.mode !== 'routes') { if (this.shown) { this.shown = false; this.ui.tour?.(null); if (!this.player) this.st?.world.setFocus([]); } return; } const v = this.engine.view, u = this.shown ? 1 - Math.exp(-dt * 4) : 1; this.free.a = lerp(this.free.a, v.w / v.h, u); this.free.h = lerp(this.free.h, Math.min(1, v.h), u); const calm = this.rig.reducedMotion, now = calm && T.playing ? T.tour.piece(T.f) : null; if (T.playing && !this.pause(T, dt)) { T.f += Math.min(dt, 0.1) * (now ? Math.min(1, (now.f1 - now.f0) / 3) /* no picture leaves before one has read it */ : 1); if (T.f >= T.tour.length) { T.f = T.tour.length; T.playing = false; T.over = true; } }
    const f = calm && !T.over && !this.held && T.f < T.tour.length ? T.tour.still(T.f) : T.f; T.frame = T.tour.frame(f); if (!T.astray) { const w = this.tourView(T.tour, f), H = this.hand; if (H) { H.t += dt / H.long; this.over(w, H, H.t); if (H.t >= 1) this.hand = null; } this.rig.follow(w); } this.shown = true; this.ui.tour?.(T);
    if ((this.lead -= 1) <= 0) { this.lead = 20; const land = this.st!.world.terrain; if (T.tour.marks.some((m, i) => Math.abs(land.at(m.x, m.z) - T.floor[i]) > 2) || (!T.met && this.metGoal())) return this.film(T.route, T.best); /* the hills have arrived: the line goes up with them; or the sight, and the camera learns how tall it is */ const list = wanted((f) => this.tourView(T.tour, f), T.over ? 0 : T.f, T.tour.length); if (T.astray) list.unshift({ x: this.rig.at.x, z: this.rig.at.z, r: clamp(this.rig.dist * 0.7, 240, 900), w: 0, fine: this.rig.dist < 450 }); this.st!.world.setFocus(list); }
  }
  /** While the walks are only straight lines the picture stays with the whole way: nobody is led across a river. Not for long, on a slow line the film goes on with them. */
  private pause(T: NonNullable<App['show']>, dt: number) { if (!T.route.rough || T.frame.part !== 'open' || T.f < 1.2 || this.patience <= 0) return false; this.patience -= dt; return true; }
  private patience = 0; private held = false; private shown = false; private surveyed = false; private opening = -1; private trip: [string, string] | null = null;

  // --- journey ------------------------------------------------------------------------------
  private async begin(r: RouteOption, leg: number) {
    const s = this.st; if (!s) return; const T = this.show, from = T && T.route.id === r.id && T.frame.leg === leg && T.f > 0.1 && !T.over ? { ...T.frame } : null; /* the film stands there: the walk goes on from the same place */ const id = ++this.token, t0 = performance.now(), fail = () => { this.exit(); if (s.world.failedAt < t0) return this.ui.unplayable(r); /* part of the map did not arrive: the trip stays in the list for another try */ this.ui.setMode('routes'); this.ui.hint(navigator.onLine === false ? 'problemOffline' : 'problemLoad'); }; void this.audio.start(); this.stopJourney(); s.plan.halt(); this.mode = 'journey'; this.ui.streaming(true); const slow = setTimeout(() => { if (id === this.token) this.ui.streaming(true, 'tripSoon'); }, 900), cut = setTimeout(() => { if (id !== this.token || navigator.onLine !== false) return; /* it would wait for ever: back to the film, which is there */ this.exit(); this.ui.setMode('routes'); this.ui.hint('problemOffline'); }, 7000); try {
      const f = await this.getReady(r, s).then((q) => q && s.plan.prepare(r)) /* again, because another trip may have used the same line since */; if (id !== this.token) return; if (!f) return fail(); const place = s.sights.find((p) => p.id === f.to.place); const goal = (this.goal = place ? this.standing(place) : null), target: Vec3 | undefined = goal ? [goal.x, s.world.terrain.at(goal.x, goal.z) + clamp(goal.tall * 0.55, 6, 90), goal.z] : undefined; if (f.option.legs.some((l) => l.kind === 'ride' && ((l.from.stop !== undefined && s.transit.stops[l.from.stop].underground) || (l.to.stop !== undefined && s.transit.stops[l.to.stop].underground)))) await loadUnderground();
      const p = new JourneyPlayer(f.option, { scene: this.engine.scene, transit: s.transit, style: s.style, driveLeft: s.left, ground: (x, z) => s.world.terrain.at(x, z), target, sight: goal ?? undefined, stairs: (q, x, z) => streetStairs(q, x, z, s.scenery.around), onEvent: (e) => this.audio.event(e), onEnd: () => this.ui.finished(f.option) }, leg);
      if (from) p.seek(this.momentOf(p, from)); const a = p.frame.avatar; await Promise.all([p.prepare(), s.world.needBlocks(s.world.blocksAround(a.x, a.z, 260))]); if (id !== this.token) { p.dispose(); return; } this.player = p; this.route = f.option; this.stage3.clear(); this.ribbons.set(this.legLines(f.option, true), 0.35); this.rig.setMode(this.camMode); p.setFirstPerson(this.camMode === 'fps'); this.rig.cut(2.2); this.refreshPlates(); await this.engine.compiled(1500); if (id !== this.token) return; this.engine.calm(); p.play();
    } catch (e) { if (id !== this.token) return; /* the visitor is somewhere else already: exit() would stop the new city */ console.error(e); fail(); } finally { clearTimeout(slow); clearTimeout(cut); if (id === this.token) this.ui.streaming(false); }
  }
  /** What the trip ends at, as it stands in the model: the landmark itself, the tallest thing on the ground of a temple, or the houses there. A height from the lists alone would send the camera to look at the sky. */
  private goal: { x: number; z: number; tall: number; size: number } | null = null;
  private metGoal() { const s = this.st!, id = this.ends.to?.place, p = id && s.sights.find((q) => q.id === id); return !!p && s.world.shown(s.frame.blockAt(p.x, p.z)); }
  private standing(p: Place): { x: number; z: number; tall: number; size: number } {
    const s = this.st!, h = s.world.obstacles.topAt(p.x, p.z) - s.world.terrain.at(p.x, p.z), size = widthOf([p.wikidata, p.id], p.size) ?? 40; if (h > (p.height ?? 0) + 3) p.height = h; /* the list of sights knows the hall below a tower, the houses know the tower */ const own = { x: p.x, z: p.z, tall: p.height ?? 24, size }; if (HEROES.some((h) => h.wikidata === p.wikidata || h.wikidata === p.id)) return own; const m = s.scenery.monument(p.x, p.z, clamp(size / 2, 25, 170)); if (m && m.tall > Math.min(own.tall, 40) * 0.7) return m;
    let top = -Infinity; const g = s.world.terrain.at(p.x, p.z), R = clamp(size / 2, 4, 30); for (const r of [0, R * 0.5, R]) for (let k = 0; k < (r ? 8 : 1); k++) top = Math.max(top, s.world.obstacles.topAt(p.x + Math.sin(k * 0.785) * r, p.z + Math.cos(k * 0.785) * r) - g); return { ...own, tall: top > 3 ? Math.min(own.tall, top * 1.2) : Math.min(own.tall, 24) };
  }
  /** second of the real trip at which the traveller is where the film shows him */
  private momentOf(p: JourneyPlayer, q: { leg: number; part: string; x: number; z: number }): number {
    const G = p.timeline.phases().filter((g) => g.leg === q.leg), t0 = p.timeline.legs[q.leg]?.t0 ?? 0; if (!G.length || q.part === 'open') return t0; if (q.part === 'arrive') { const g = G.find((k) => k.phase === 'arrive'); if (g) return g.t0; } if (q.part === 'board') { const w = G.find((g) => g.phase === 'wait'); if (w) return Math.max(w.t0, w.t1 - 9); }
    let best = Infinity, t = t0; const a = G[0].t0, b = G[G.length - 1].t1, N = 160; for (let k = 0; k <= N; k++) { const u = a + ((b - a) * k) / N, f = p.timeline.sample(Math.min(u, b - 0.01)), at = q.part === 'walk' || !f.vehicle || !f.avatar.inVehicle ? f.avatar : null; let x = at?.x ?? NaN, z = at?.z ?? NaN; if (!at) { const o = this.show, m = f.vehicle!.s, l = p.timeline.legs[q.leg], pat = this.st!.transit.lines.find((y) => y.id === l.line)?.patterns.find((y) => y.id === l.pattern), w = o?.tour.point(q.leg, m - (pat?.dist[l.fromIdx!] ?? 0), { x: 0, y: 0, z: 0 }); if (w) { x = w.x; z = w.z; } } const d = Math.hypot(x - q.x, z - q.z); if (d < best - 0.5) { best = d; t = u; } } return t;
  }
  /** film second of the place where the walk through the streets was left */
  private secondOf(p: JourneyPlayer, T: Tour): number {
    const f = p.frame, l = p.timeline.legs[f.leg]; if (!l) return 0; if (p.ended || f.phase === 'arrive') return T.pieces[T.pieces.length - 1].f0 + 0.6; if (l.kind === 'walk') return T.secondAt(f.leg, T.metreAt(f.leg, f.avatar.x, f.avatar.z)); if (!f.avatar.inVehicle || !f.vehicle) return f.phase === 'alight' || f.phase === 'ascend' ? T.startOf(f.leg, 'off') : T.startOf(f.leg, 'board');
    const q = this.st?.transit.lines.find((x) => x.id === l.line)?.patterns.find((x) => x.id === l.pattern); return T.secondAt(f.leg, Math.max(1, f.vehicle.s - (q?.dist[l.fromIdx!] ?? 0)));
  }
  private setCamera(m: CameraMode) { this.camMode = m; if (this.player) { this.rig.setMode(m); this.player.setFirstPerson(m === 'fps'); } }
  /** The device took the 3D picture away and does not give it back. Loading the page again by ourselves makes it worse: the browser then refuses every new picture for two minutes. So the visitor is told, and the page comes back when 3D does. */
  private dark() { this.token++; this.leave(); const again = () => location.reload() /* the address knows the place; the light level is remembered (gpu.ts) */; whenBack(again); this.ui.problem('gpu', again); }
  private stopJourney() { this.player?.dispose(); this.player = null; this.subject = null; this.st?.scenery.setScene(null, false); this.st?.world.setFocus([]); this.engine.setCutaway(null); if (this.st) this.st.world.group.visible = true; }
  private exit() { this.token++; const r = this.route, p = this.player; this.ui.streaming(false); const at = p && this.show ? this.secondOf(p, this.show.tour) : -1; this.stopJourney(); this.mode = 'routes'; this.rig.setMode('free'); this.rig.hardCut(); if (!r) return; this.preview(r); const T = this.show; if (T && at >= 0) { T.f = at; T.over = T.astray = false; T.playing = true; this.glide(1.6); } }

  // --- picking and plates --------------------------------------------------------------------
  private ground(px: number, py: number): THREE.Vector3 | null {
    const r = this.o.canvas.getBoundingClientRect(), c = this.engine.camera, d = new THREE.Vector3(((px - r.left) / r.width) * 2 - 1, 1 - ((py - r.top) / r.height) * 2, 0.5).unproject(c).sub(c.position).normalize(), p = c.position.clone(), T = this.st!.world.terrain; if (d.y > -0.01) return null; let s = Math.max(1, (p.y - 200) * 0.2);
    for (let i = 0; i < 700; i++) { p.addScaledVector(d, s); const g = T.at(p.x, p.z); if (p.y <= g) { p.addScaledVector(d, -s); if (s < 0.3) return p.setY(g); s *= 0.35; } else s = Math.max(0.2, Math.min((p.y - g) * 0.6, 60)); } return null;
  }
  private tap(x: number, y: number) {
    const s = this.st; if (!s || (this.mode === 'journey' && !this.picker)) return; const r = this.o.canvas.getBoundingClientRect(), pin = this.shown && !this.picker ? this.stage3.pins.hit(x - r.left, y - r.top) : -1, m = pin < 0 ? null : this.show!.tour.marks[pin]; if (m) return this.tourTo(m.kind === 'start' ? 0 : m.f); const plate = this.plates.hit(x - r.left, y - r.top), g = this.ground(x, y);
    const sight = plate?.kind === 'sight' ? s.sights.find((p) => p.id === plate.id) : g ? this.sightAt(g) : undefined;
    if (this.picker) { const done = this.picker; this.picker = null; this.o.canvas.style.cursor = ''; if (sight) done({ kind: 'place', place: sight }); else if (g) done({ kind: 'point', x: g.x, z: g.z, from: 'map', label: this.streetAt(g.x, g.z) }); else done(null); return; }
    if (sight) this.ui.placeTapped(sight); else if (plate?.kind === 'stop') { const i = Number(plate.id.slice(1)), q = s.transit.stops[i]; this.ui.stopTapped({ kind: 'stop', stop: i, name: q.name, mode: q.mode, lines: q.lines }); }
  }
  private sightAt(g: THREE.Vector3): Place | undefined { let b: Place | undefined, bd = 1e9; for (const p of this.st!.sights) { const d = Math.hypot(p.x - g.x, p.z - g.z) - Math.min((p.size ?? 30) / 2, 90); if (d < 14 && d - p.fame * 0.1 < bd) { bd = d - p.fame * 0.1; b = p; } } return b; }
  private refreshPlates() {
    const s = this.st; if (!s) return; if (this.player) return this.journeyPlates(this.player); const out: Plate[] = [], T = s.world.terrain, y = (x: number, z: number, h: number) => T.at(x, z) + h, c = this.rig.at, onRoute = this.route && this.mode !== 'explore', film = !!this.show && this.mode === 'routes' /* stops, start and goal are pins there */;
    for (const p of s.sights.filter((q) => q.cat !== 'station' && q.fame > (film ? 34 : 9) && !(film && (q.id === this.ends.to?.place || q.id === this.ends.from?.place))) /* the stops have plates of their own, brands (theme parks, company museums) get none */.sort((a, b) => b.fame - Math.hypot(b.x - c.x, b.z - c.z) / 60 - a.fame + Math.hypot(a.x - c.x, a.z - c.z) / 60).slice(0, 90)) out.push({ id: p.id, text: this.title(p), x: p.x, z: p.z, y: y(p.x, p.z, (p.height ?? 14) + 5), prio: p.fame, kind: 'sight', far: 500 + p.fame * 55 });
    if (film) { this.plates.set(out); return; } if (onRoute) { const { from, to } = this.ends; if (from) out.push({ id: 'from', text: this.endTitle(from), sub: this.onSign(from), x: from.x, z: from.z, y: y(from.x, from.z, 4), prio: 900, kind: 'from' }); if (to) { const p = s.sights.find((q) => q.id === to.place), o = p ?? to; out.push({ id: 'to', text: this.endTitle(to), sub: this.onSign(o), x: o.x, z: o.z, y: y(o.x, o.z, (p?.height ?? 6) + 6), prio: 950, kind: 'to' }); }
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
    if (!sub || !this.st || this.rig.mode === 'bird') return this.player ? { sights: 8, top: Math.max(70, this.plates.cover.top + 6) } : this.shown ? { sights: this.engine.size.w < 720 ? 2 : 4, away: [...this.stage3.taken, ...this.stage3.dots, ...this.names.kept] } : {}; const w = this.st.world, c = this.engine.camera, { w: W, h: H } = this.engine.size, a = this.ray.copy(sub.head).setY(sub.head.y + 0.25).project(c), x = (a.x * 0.5 + 0.5) * W, y = (0.5 - a.y * 0.5) * H, b = this.ray.copy(sub.head).setY(sub.head.y - 1.6).project(c), y1 = (0.5 - b.y * 0.5) * H, r = Math.max(14, (y1 - y) * 0.32), e = c.position;
    return { sights: 3, top: Math.max(70, this.plates.cover.top + (sub.vehicle && W < 720 ? 70 /* the next stop or a tip hangs there */ : 6)), keep: this.rig.mode === 'fps' ? null : [x - r, y - 14, x + r, y1], see: (p) => { if (this.rig.behindVehicle(p)) return false; const d = p.distanceTo(e); for (let k = 1; k < 14; k++) { const t = k / 14; if (w.terrain.at(e.x + (p.x - e.x) * t, e.z + (p.z - e.z) * t) > e.y + (p.y - e.y) * t + 1) return false; } const q = Math.min(1, 34 / d) /* long rays take wide steps: look at the near part closely */; if (w.obstacles.clear01(e.x, e.y, e.z, e.x + (p.x - e.x) * q, e.y + (p.y - e.y) * q, e.z + (p.z - e.z) * q) < (q < 1 ? 1 : 0.5)) return false; return w.obstacles.clear01(e.x, e.y, e.z, p.x, p.y, p.z) > 1 - Math.min(0.5, 30 / d); } };
  }
  private ray = new THREE.Vector3();
  /** At night the goal stands in warm light, or from above it would be one dark block among many. The street lamps are out up there, so it takes the places of four of them (world/life/lamps.ts empties them before each picture). */
  private flood(g: TourGoal | null, height: number) {
    const k = g ? smoothstep(70, 130, height) * smoothstep(0.2, 0.45, G.gEnv[1]) : 0; if (!g || !k) return; const tall = g.tall ?? 12, r = clamp((g.size ?? 40) / 2 + 8, 14, 75), R = clamp(Math.max(tall * 1.25, r * 2.1), 45, 260);
    for (let i = 0; i < 4; i++) { const o = (LAMPS - 4 + i) * 4, a = 0.6 + i * 1.571; G.gLamp.set([g.x + Math.sin(a) * r, g.y + clamp(tall * 0.3, 5, 45), g.z + Math.cos(a) * r, R], o); G.gLampCol.set([1.5 * k, 0.98 * k, 0.5 * k, 1], o); }
  }
  /** where the sight itself stands in the picture: no street name is written across it */
  private goalBox(g: TourGoal | null, c = this.engine.camera): number[][] {
    if (!g?.tall || g.tall < 14) return []; const { w: W, h: H } = this.engine.size, r = Math.min(g.size ?? g.tall, g.tall, 130) / 2, d = this.ray.set(g.x, g.y, g.z).distanceTo(c.position), px = H / (2 * Math.tan((c.fov * Math.PI) / 360) * Math.max(1, d)), a = this.ray.project(c), x = (a.x * 0.5 + 0.5) * W, y1 = (0.5 - a.y * 0.5) * H; if (a.z > 1) return []; const b = this.ray.set(g.x, g.y + g.tall, g.z).project(c), y0 = (0.5 - b.y * 0.5) * H; return [[x - r * px, Math.min(y0, y1), x + r * px, Math.max(y0, y1)]];
  }
  /** metre of the drawn route up to which the trip is done */
  private done(p: JourneyPlayer): number {
    const f = p.frame, l = p.timeline.legs[f.leg], s0 = this.ribbons.starts[f.leg] ?? 0; if (l?.kind !== 'ride') return f.legS === undefined ? s0 + (f.phase === 'arrive' ? 1e6 : 0) : this.ribbons.closest(f.avatar.x, f.avatar.z, s0 + f.legS) + 0.5; if (f.phase === 'alight' || f.phase === 'ascend') return this.ribbons.starts[f.leg + 1] ?? 1e6;
    if (!f.avatar.inVehicle || !f.vehicle) return s0; const pat = this.st?.transit.lines.find((x) => x.id === l.line)?.patterns.find((x) => x.id === l.pattern); return s0 + Math.max(0, f.vehicle.s - (pat ? Math.max(0, pat.dist[l.fromIdx!] - 5) : 0));
  }

  // --- frame ----------------------------------------------------------------------------------
  private frame(dt: number) {
    const s = this.st, e = this.engine; if (!s) { this.audio.update(dt, QUIET); return; } if (this.rig.mode === 'free') for (const k of this.keys) this.rig.key(k, dt);
    this.showTour(dt); if (this.st) this.st.world.above = !this.player && this.mode !== 'journey'; const p = this.player, film = !p && this.shown ? this.show : null, sub = (this.subject = p ? p.update(dt) : null), f = sub?.frame ?? null; this.rig.update(dt, sub); const under = !!f?.underground, roam = !!sub && !under && this.rig.mode === 'free' /* looks around on its own: the city is needed where it looks */, cam = e.camera, focus = sub && !roam ? sub.head : this.rig.at, height = cam.position.y - s.world.terrain.at(cam.position.x, cam.position.z);
    if (p && f) this.foresee(p, roam); const info: FrameInfo = { dt, time: e.time, camera: cam, focus, hour: this.hour, night: e.env.night, mode: this.rig.mode, underground: under, quality: s.world.quality, within: !!p && this.within(cam.position) };
    e.env.shadowRadius = clamp(sub && !roam && this.rig.mode !== 'bird' ? 34 + height * 1.6 : cam.position.distanceTo(focus) * 1.05, 34, 520); e.env.sun.shadow.intensity = 1 - smoothstep(300, 480, height); /* from there up the city is a map: no shadows, and half of the triangles stay away (engine.ts) */ e.env.dome.visible = !under; lightHall(e.env, under); e.env.update(e.time, focus, e.renderer);
    const riding = !!f?.avatar.inVehicle && !under; e.setCutaway(sub && !roam && this.rig.mode !== 'fps' && this.rig.mode !== 'bird' /* the map marks him anyway */ && !under && !this.rig.indoors && !this.rig.aboard && !(riding && f?.vehicle?.kind === 'ferry') ? (riding ? this.seen.copy(sub.vehicle?.pos ?? sub.head).setY((sub.vehicle?.pos ?? sub.head).y + 1.7) : sub.head) : null, riding ? 2.6 : f?.phase === 'arrive' ? 0.62 * clamp(1.6 - cam.position.distanceTo(focus) / 25, 0, 1) : 0.62, this.rig.indoors && this.rig.mode !== 'fps');
    s.world.update(info); const sc = p?.scene() ?? null, key = sc ? `${sc.stop.id}${sc.arriving}` : ''; if (key !== this.sceneKey) { this.sceneKey = key; s.scenery.setScene(sc?.stop ?? null, sc?.arriving ?? false, sc?.side); } s.scenery.update(info, { door: p?.door ?? null, boss: sub?.vehicle && f?.vehicle ? { x: sub.vehicle.pos.x, z: sub.vehicle.pos.z, h: sub.vehicle.heading, len: sub.vehicle.spec.length, v: f.vehicle.speed } : null, avatar: sub && f && !f.avatar.inVehicle ? sub.head : null, facing: sub?.heading, pace: p?.playing ? sub!.pace : 1, height, stern: f?.vehicle?.kind === 'ferry' && f.avatar.inVehicle && sub?.vehicle ? this.stern.set(sub.vehicle.pos.x - Math.sin(sub.vehicle.heading) * 26, sub.vehicle.pos.y + 6, sub.vehicle.pos.z + Math.cos(sub.vehicle.heading) * 26) : null }); if (film) this.flood(film.tour.goal, height);
    const map = this.rig.mode === 'bird' || this.rig.mode === 'free', cabin = this.rig.indoors; this.ribbons.update(e.size.w, e.size.h, map); this.ribbons.ghost(!f || (map && height > 30), !p); this.ribbons.setDone(p ? this.done(p) : -1); this.ribbons.object.visible = !under && !cabin && !(p && this.rig.mode === 'cinema');
    this.puck.update(sub && f && this.rig.mode === 'bird' && !under ? sub.head : null, sub?.heading ?? 0, cam, e.size.w, e.size.h); this.stage3.update(dt, film?.frame ?? null, cam, e.size.w, e.size.h, e.renderer.getPixelRatio(), this.plates.cover); if (p && (this.platesT -= dt) < 0) { this.platesT = 0.6; this.refreshPlates(); } this.plates.update(dt, cam, e.size.w, e.size.h, under || cabin || !!(sub?.low && this.rig.mode !== 'bird') || (!!p && this.rig.mode === 'cinema'), this.rules(sub)); if (!p && (this.platesT -= dt) < 0 && (this.mode === 'explore' || film)) { this.platesT = 1.2; this.refreshPlates(); if (!film) this.refineLoaded(); }
    this.names.update(dt, cam, e.size.w, e.size.h, { on: map && !under && !cabin && height > 45, boxes: [...(this.plates.visible ? this.plates.taken : []), ...this.plates.cover.boxes ?? [], ...this.puck.box, ...this.stage3.taken, ...(film ? this.goalBox(film.tour.goal) : [])], mover: this.stage3.who, line: this.stage3.dots, later: film && !film.astray ? this.soonSeen : undefined, calm: !!this.show, said: this.plates.visible ? this.plates.said : [], edge: this.plates.cover });
    { const ink = e.sheet; this.stage3.glow(ink); this.names.draw(ink); this.puck.draw(ink); this.plates.draw(ink); this.stage3.draw(ink); }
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
