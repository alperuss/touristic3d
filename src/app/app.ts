/** The application: glues the world, the router, the journey player and the interface together. */
import * as THREE from 'three';
import { type AreaDef, type BlockData, type CameraMode, type City, type Lang, type Place, type Quality, type RouteOption, type TransitData, type Vec3 } from '../contracts';
import { CityAudio } from '../audio/audio';
import { CameraRig, type RigSubject } from '../camera/rig';
import { clamp } from '../core/math';
import { driveLeft } from '../core/region';
import { styleFor, type StyleProfile } from '../core/style';
import { demTile } from '../geo/dem';
import { describe } from '../geo/describe';
import { Frame, makeArea, tileX, tileY } from '../geo/frame';
import { Nets } from '../geo/nets';
import { PlacesWorld } from '../geo/places';
import { ShapeBuilder } from '../geo/shapes';
import { latestRelease } from '../geo/tiles';
import { TransitWorld } from '../geo/transit';
import { makeSource, type SourceDef } from '../geo/worker';
import { Router, type Itinerary, type RouteEnd } from '../routing/router';
import { walkView } from '../routing/view';
import type { AppActions, AppMode, CreateUi, Endpoint, LonLat, Playback, UiHandle } from '../ui/api';
import type { FrameInfo } from '../world/layer';
import { Scenery, buildLayers } from '../world/scenery';
import { World } from '../world/world';
import { loadUnderground } from './actors';
import { Engine } from './engine';
import { Plates, Ribbons, type Plate } from './overlay';
import { JourneyPlayer } from './player';

export interface AppOptions { root: HTMLElement; canvas: HTMLCanvasElement; createUi: CreateUi; base: string /* folder with world/ */; source?: SourceDef; start?: { lon: number; lat: number; country?: string; name?: string } }
interface AreaState { area: AreaDef; frame: Frame; style: StyleProfile; left: boolean; world: World; nets: Nets; shapes: ShapeBuilder; scenery: Scenery; transit: TransitData; sights: Place[]; refined: Set<number>; city: City | null; reach: number }
interface Found { option: RouteOption; itinerary: Itinerary; from: RouteEnd; to: RouteEnd; ready: boolean }
const REACH = 14000; // metres around the centre that belong to an area

export class App {
  readonly engine: Engine; readonly rig: CameraRig; readonly audio = new CityAudio(); ui!: UiHandle; private st: AreaState | null = null; private places: PlacesWorld; private transitW: TransitWorld; private source: SourceDef | null; private mode: AppMode = 'landing';
  private ribbons = new Ribbons(); private plates = new Plates(); private found = new Map<string, Found>(); private player: JourneyPlayer | null = null; private route: RouteOption | null = null; private picker: ((e: Endpoint | null) => void) | null = null; private camMode: CameraMode = 'tps'; private token = 0; private wasStreaming = false; private keys = new Set<string>(); private hour = 10; private platesT = 0; private subject: RigSubject | null = null; private ends: { from?: RouteEnd; to?: RouteEnd } = {}; private lang: Lang = 'en'; private sceneKey = '';

  constructor(private o: AppOptions) {
    this.source = o.source ?? null; this.places = new PlacesWorld(o.base + 'world'); this.transitW = new TransitWorld(o.base + 'world/transit/');
    this.engine = new Engine(o.canvas, (dt) => this.frame(dt)); this.engine.scene.add(this.ribbons.object, this.plates.object);
    this.rig = new CameraRig(this.engine.camera, o.canvas, { ground: (x, z) => this.st?.world.terrain.at(x, z) ?? 0, clear: (a, b) => this.st?.world.obstacles.clear01(a.x, a.y, a.z, b.x, b.y, b.z) ?? 1 }); this.rig.onTap = (x, y) => this.tap(x, y); this.rig.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.engine.onQuality = (q) => { if (this.st) { this.st.world.quality = q; this.st.scenery.setQuality(q); } this.ui?.setQuality(q); };
    this.ui = o.createUi({ root: o.root, actions: this.actions(), hour: this.hour, dataDate: { overture: '2026-12', osm: '2026-12' } }); this.lang = this.ui.lang; this.engine.env.setHour(this.hour);
    window.addEventListener('keydown', (e) => { if (!(e.target as HTMLElement).closest?.('input,textarea,select')) this.keys.add(e.code); }); window.addEventListener('keyup', (e) => this.keys.delete(e.code)); window.addEventListener('blur', () => this.keys.clear()); this.engine.start();
    if (o.start) void this.goTo(o.start, o.start.country).catch((e) => { console.error(e); this.ui.problem('load', () => void this.goTo(o.start!)); });
  }
  private async src(): Promise<SourceDef> { return (this.source ??= { kind: 'live', release: await latestRelease() }); }

  // --- areas -----------------------------------------------------------------------------
  /** for the screenshot tool */
  booted = false; stage = '';
  private async goTo(t: City | LonLat, country?: string): Promise<void> {
    const id = ++this.token; this.booted = false; const { lon, lat } = t, name = ('names' in t && t.names?.[this.lang]) || t.name || '', say = (f: number, s: 'data' | 'world' | 'transit' | 'finish') => { this.stage = `${s} ${Math.round(f * 100)}`; if (id === this.token) this.ui.loading(f, s, name || undefined); }; say(0.02, 'data');
    const [def, city] = await Promise.all([this.src(), 'pop' in t ? Promise.resolve(t) : this.places.nearestCity(lon, lat).catch(() => null)]), cc = country ?? ('country' in t ? t.country : city?.country) ?? ''; if (id !== this.token) return;
    const y0 = await this.baseline(def, lon, lat); if (id !== this.token) return; const area = makeArea(lon, lat, y0, cc, name || city?.name || ''), frame = new Frame(area), style = styleFor(cc, lat), left = driveLeft(cc);
    this.leave(); this.engine.relocate(lat, lon); const nets = new Nets(frame), scenery = new Scenery({ style, left, quality: this.engine.quality, area, frame, source: def, nets }), layers = buildLayers(style, left, area, this.engine.quality);
    const world = new World(area, def, layers, { add: (b: BlockData) => scenery.addBlock(b), remove: (k) => scenery.removeBlock(k), nets: (n) => nets.add(n) }, this.engine.quality);
    const st: AreaState = { area, frame, style, left, world, nets, shapes: null as never, scenery, transit: { stops: [], lines: [] }, sights: [], refined: new Set(), city, reach: REACH }; this.engine.scene.add(world.group, scenery.object); this.st = st; scenery.attach(world);
    const box = { x0: -REACH, z0: -REACH, x1: REACH, z1: REACH }, first = world.blocksAround(0, 0, 420); say(0.06, 'data'); this.rig.flyTo(0, 0, 760, { yaw: 0.35, pitch: 0.6, instant: true }); this.rig.setMode('free');
    const data = Promise.all([this.transitW.load(area, frame, box).catch((e: unknown) => { console.warn('transit', e); return { stops: [], lines: [] } as TransitData; }), this.places.near(lon, lat, REACH / 1000).catch(() => [] as Place[])]);
    await world.needBlocks(first, (n, all) => say(0.08 + (0.62 * n) / Math.max(1, all), n ? 'world' : 'data')); if (id !== this.token) return; if (!first.some((k) => world.has(k))) throw new Error('no map data');
    say(0.74, 'transit'); const [transit, sights] = await data; if (id !== this.token) return; st.transit = transit; for (const p of sights) { p.x = frame.x(p.lon); p.z = frame.z(p.lat); } st.sights = sights; st.shapes = new ShapeBuilder(nets, world.terrain, area); this.refineLoaded();
    scenery.setTransit(transit); scenery.setSights(sights); say(0.84, 'finish'); this.mode = 'explore'; const t0 = performance.now(); while (id === this.token && performance.now() - t0 < 9000) { await new Promise((r) => setTimeout(r, 120)); const m = world.missing; say(0.84 + 0.15 * clamp(1 - m / 120, 0, 1), 'finish'); if (!m && performance.now() - t0 > 500) break; } if (id !== this.token) return;
    this.found.clear(); this.ui.area({ city, country: cc, lon, lat, sights, hasTransit: transit.lines.length > 0 }); this.rig.flyTo(0, 0, 620, { yaw: -0.25, pitch: 0.52 }); this.refreshPlates(); this.booted = true;
  }
  /** the sea stays at 0; inland areas are lowered so that fog and shadows work with small numbers */
  private async baseline(def: SourceDef, lon: number, lat: number): Promise<number> { try { const z = 11, d = await demTile(makeSource(def), z, Math.floor(tileX(lon, z)), Math.floor(tileY(lat, z))); if (!d) return 0; let m = Infinity; for (let i = 0; i < d.length; i += 7) if (d[i] > -100 && d[i] < m) m = d[i]; return m > 25 ? Math.floor(m) : 0; } catch { return 0; } }
  private leave() { this.stopJourney(); const s = this.st; if (!s) return; s.world.dispose(); s.scenery.dispose(); this.engine.scene.remove(s.world.group, s.scenery.object); this.ribbons.clear(); this.plates.clear(); this.st = null; }
  private refineLoaded() { const s = this.st; if (!s?.shapes) return; s.transit.stops.forEach((q, i) => { if (s.refined.has(i) || !s.world.terrain.has(q.x, q.z) && !s.nets.has(s.frame.blockAt(q.x, q.z)) || !q.lines.length) return; s.refined.add(i); const l = s.transit.lines.find((x) => x.id === q.lines[0]), p = l?.patterns.find((x) => x.stops.includes(i)); if (p) try { s.shapes.refineStop(q, p); } catch (e) { console.warn('stop', q.name, e); } }); }

  // --- interface actions -------------------------------------------------------------------
  private actions(): AppActions {
    const near = (e: Endpoint): { x: number; z: number } => (e.kind === 'place' ? e.place : e.kind === 'stop' ? this.st!.transit.stops[e.stop] : e);
    return {
      searchCities: (q) => this.places.cities(q, this.lang, 12), goTo: async (t) => { await this.goTo(t); history.replaceState(null, '', `#${t.lat.toFixed(4)},${t.lon.toFixed(4)}`); },
      locate: () => this.locate(), sights: () => this.st?.sights ?? [], searchPlaces: (q) => Promise.resolve(this.findPlaces(q)), describe: (p) => describe(p, this.lang), transit: () => this.st?.transit ?? { stops: [], lines: [] },
      flyTo: (p) => { this.rig.setMode('free'); this.rig.flyTo(p.x, p.z, clamp((p.size ?? 60) * 3.2, 170, 700), { pitch: 0.5 }); },
      pickOnMap: () => new Promise((r) => { this.picker?.(null); this.picker = r; this.o.canvas.style.cursor = 'crosshair'; }), cancelPick: () => { this.picker?.(null); this.picker = null; this.o.canvas.style.cursor = ''; },
      search: (a, b) => this.search(this.end(a, near(a)), this.end(b, near(b))), preview: (r) => this.preview(r), start: (r, leg) => void this.begin(r, leg ?? 0), exit: () => this.exit(),
      play: () => { void this.audio.start(); this.player?.play(); }, pause: () => this.player?.pause(), seek: (t) => { this.player?.seek(t); this.rig.hardCut(); }, setSpeed: (m) => { if (this.player) this.player.speed = m; }, setCamera: (m) => this.setCamera(m), recenter: () => this.rig.recenter(),
      setHour: (h) => { this.hour = h; this.engine.env.setHour(h); }, setQuality: (q) => this.engine.setQuality(q), setMuted: (m) => this.audio.setOn(!m), setLang: (l) => { this.lang = l; this.refreshPlates(); }, setLabels: (on) => { this.plates.enabled = on; }, setInsets: (i) => this.engine.setInsets(i),
    };
  }
  private title(p: Place) { return p.names?.[this.lang] ?? p.name; }
  private end(e: Endpoint, p: { x: number; z: number }): RouteEnd { const s = this.st!, y = s.world.terrain.at(p.x, p.z); return e.kind === 'place' ? { x: p.x, y, z: p.z, name: this.title(e.place), place: e.place.id } : { x: p.x, y, z: p.z, name: e.kind === 'stop' ? e.name : e.label ?? '' }; }
  private async locate(): Promise<Endpoint | null> {
    const pos = await new Promise<GeolocationPosition | null>((r) => { if (!navigator.geolocation) return r(null); navigator.geolocation.getCurrentPosition(r, () => r(null), { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }); }); if (!pos) return null; const { longitude: lon, latitude: lat } = pos.coords;
    if (!this.st || Math.hypot(this.st.frame.x(lon), this.st.frame.z(lat)) > this.st.reach * 0.8) await this.goTo({ lon, lat }); const f = this.st!.frame; return { kind: 'point', x: f.x(lon), z: f.z(lat), from: 'gps', label: this.streetAt(f.x(lon), f.z(lat)) };
  }
  private streetAt(x: number, z: number): string | undefined { const n = this.st?.nets.nearestWalk(x, z, 90); return n?.name || undefined; }
  private findPlaces(q: string): Endpoint[] {
    const s = this.st; if (!s) return []; const k = norm(q), out: { e: Endpoint; w: number }[] = [], score = (t: string) => { const n = norm(t), i = n.indexOf(k); return i < 0 ? 0 : i === 0 ? 3 : /[\s\-'’(]/.test(n[i - 1]) ? 2 : k.length > 2 ? 0.7 : 0; };
    for (const p of s.sights) { const w = Math.max(score(p.name), ...Object.values(p.names ?? {}).map((n) => score(n!))); if (w) out.push({ e: { kind: 'place', place: p }, w: w + p.fame / 30 }); }
    const seen = new Set<string>(); s.transit.stops.forEach((q2, i) => { const w = score(q2.name); if (!w || seen.has(q2.name + q2.mode)) return; seen.add(q2.name + q2.mode); out.push({ e: { kind: 'stop', stop: i, name: q2.name, mode: q2.mode, lines: q2.lines }, w: w + (q2.mode === 'bus' ? 0 : 0.8) + Math.min(q2.lines.length, 8) * 0.05 - Math.hypot(q2.x, q2.z) / 20000 }); });
    for (const n of s.nets.streets(k, 12)) out.push({ e: { kind: 'point', x: n.x, z: n.z, label: n.name, from: 'street' }, w: score(n.name) - 0.2 }); return out.sort((a, b) => b.w - a.w).slice(0, 14).map((o) => o.e);
  }

  // --- routes ------------------------------------------------------------------------------
  private router(): Router { const s = this.st!; return new Router({ walk: walkView(s.nets), transit: s.transit, nearest: (x, z, m) => s.nets.nearestWalk(x, z, m)?.node ?? -1, drive: (a, b) => s.nets.routeDrive([a.x, a.y, a.z], [b.x, b.y, b.z]) }); }
  private async search(from: RouteEnd, to: RouteEnd): Promise<RouteOption[]> {
    const s = this.st!, d = Math.hypot(from.x - to.x, from.z - to.z), pts = [{ x: from.x, z: from.z, r: 900 }, { x: to.x, z: to.z, r: 900 }]; if (d < 4500) for (let t = 0.2; t < 0.85; t += 0.2) pts.push({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t, r: 350 }); this.ends = { from, to };
    await s.world.needNets(pts); if (this.st !== s) return []; this.refineLoaded(); const list = this.router().options(from, to); this.found.clear(); for (const { option, itinerary } of list) this.found.set(option.id, { option, itinerary, from, to, ready: false }); this.mode = 'routes'; this.refreshPlates(); return list.map((l) => l.option);
  }
  private legLines(r: RouteOption, live = false) {
    const s = this.st!; return r.legs.map((l) => {
      if (l.path && l.path.length >= 6) return { pts: l.path, color: l.kind === 'walk' ? '#d8452e' : '#f2b91d', dotted: l.kind === 'walk' }; const line = s.transit.lines.find((x) => x.id === l.line), p = line?.patterns.find((x) => x.id === l.pattern); if (!line || !p) { const a = this.ends.from, b = this.ends.to; return { pts: a && b ? [a.x, a.y, a.z, b.x, b.y, b.z] : [], color: '#f2b91d', dotted: false }; }
      if (p.shape) { const o: number[] = [], S = p.shape; let acc = 0; const a = p.dist[l.fromIdx!], b = p.dist[l.toIdx!]; for (let i = 0; i < S.length; i += 3) { if (i) acc += Math.hypot(S[i] - S[i - 3], S[i + 1] - S[i - 2], S[i + 2] - S[i - 1]); if (acc >= a - 5 && acc <= b + 5) { const g = s.world.terrain.at(S[i], S[i + 2], S[i + 1]); o.push(S[i], live ? S[i + 1] : Math.max(S[i + 1], g), S[i + 2]); } } if (o.length >= 6) return { pts: o, color: line.color, dotted: false }; }
      return { pts: p.stops.slice(l.fromIdx!, l.toIdx! + 1).flatMap((i) => { const q = s.transit.stops[i]; return [q.x, Math.max(q.y, s.world.terrain.at(q.x, q.z)), q.z]; }), color: line.color, dotted: false };
    });
  }
  private preview(r: RouteOption | null) {
    this.route = r; if (!this.st || !r) { this.ribbons.clear(); this.refreshPlates(); return; } const lines = this.legLines(r); this.ribbons.set(lines, 2.5); let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const l of lines) for (let i = 0; i < l.pts.length; i += 3) { x0 = Math.min(x0, l.pts[i]); x1 = Math.max(x1, l.pts[i]); z0 = Math.min(z0, l.pts[i + 2]); z1 = Math.max(z1, l.pts[i + 2]); }
    if (x1 > x0) { this.rig.setMode('free'); const asp = this.engine.camera.aspect; this.rig.flyTo((x0 + x1) / 2, (z0 + z1) / 2, clamp(Math.max((x1 - x0) / Math.min(asp, 1.4), z1 - z0) * 1.55 + 160, 260, 7000), { yaw: 0, pitch: 0.95 }); } this.refreshPlates();
  }
  /** streets and vehicle paths along the whole route, then the final legs */
  private async prepare(r: RouteOption, progress: (f: number) => void): Promise<Found | null> {
    const s = this.st!, f = this.found.get(r.id); if (!f) return null; if (f.ready) return f; const pts: { x: number; z: number; r: number }[] = [];
    for (const l of r.legs) { if (l.kind === 'walk') { const p = l.path ?? []; for (let i = 0; i < p.length; i += 30) pts.push({ x: p[i], z: p[i + 2], r: 150 }); } else if (l.mode === 'taxi') { const n = Math.ceil(Math.hypot(f.from.x - f.to.x, f.from.z - f.to.z) / 700); for (let i = 0; i <= n; i++) pts.push({ x: f.from.x + ((f.to.x - f.from.x) * i) / n, z: f.from.z + ((f.to.z - f.from.z) * i) / n, r: 650 }); } else { const p = s.transit.lines.find((x) => x.id === l.line)!.patterns.find((x) => x.id === l.pattern)!, q = p.stops.slice(l.fromIdx!, l.toIdx! + 1).map((i) => s.transit.stops[i]); q.forEach((a, i) => { const b = q[i + 1]; const n = b ? Math.max(1, Math.ceil(Math.hypot(a.x - b.x, a.z - b.z) / 600)) : 1; for (let k = 0; k < n; k++) pts.push({ x: b ? a.x + ((b.x - a.x) * k) / n : a.x, z: b ? a.z + ((b.z - a.z) * k) / n : a.z, r: 260 }); }); } }
    await s.world.needNets(pts, (n, all) => progress(all ? n / all : 1)); if (this.st !== s) return null; this.refineLoaded();
    for (const l of r.legs) if (l.kind === 'ride' && l.line) { const line = s.transit.lines.find((x) => x.id === l.line)!, p = line.patterns.find((x) => x.id === l.pattern)!; try { s.shapes.build(line, p, s.transit.stops, l.fromIdx!, l.toIdx!); } catch (e) { console.warn('shape', line.ref, e); } }
    const again = this.router().realize(f.itinerary, f.from, f.to); if (again) { again.id = r.id; again.tags = r.tags; f.option = again; } f.ready = true; return f;
  }

  // --- journey ------------------------------------------------------------------------------
  private async begin(r: RouteOption, leg: number) {
    const s = this.st; if (!s) return; const id = ++this.token; void this.audio.start(); this.stopJourney(); this.mode = 'journey'; this.ui.streaming(true); try {
      const f = await this.prepare(r, () => {}); if (id !== this.token || !f) return; const place = s.sights.find((p) => p.id === f.to.place), h = place ? s.world.terrain.at(place.x, place.z) + clamp((place.height ?? 24) * 0.55, 6, 90) : 0, target: Vec3 | undefined = place ? [place.x, h, place.z] : undefined; if (f.option.legs.some((l) => l.kind === 'ride' && ((l.from.stop !== undefined && s.transit.stops[l.from.stop].underground) || (l.to.stop !== undefined && s.transit.stops[l.to.stop].underground)))) await loadUnderground();
      const p = new JourneyPlayer(f.option, { scene: this.engine.scene, transit: s.transit, style: s.style, driveLeft: s.left, ground: (x, z) => s.world.terrain.at(x, z), target, onEvent: (e) => this.audio.event(e), onEnd: () => this.ui.finished(f.option) }, leg);
      const a = p.frame.avatar; await Promise.all([p.prepare(), s.world.needBlocks(s.world.blocksAround(a.x, a.z, 260))]); if (id !== this.token) { p.dispose(); return; } this.player = p; this.route = f.option; this.ribbons.set(this.legLines(f.option, true), 0.35); this.rig.setMode(this.camMode); this.rig.cut(2.2); this.refreshPlates(); p.play();
    } catch (e) { console.error(e); this.ui.hint('error' as never); this.exit(); } finally { this.ui.streaming(false); }
  }
  private setCamera(m: CameraMode) { this.camMode = m; if (this.player) { this.rig.setMode(m); this.player.setFirstPerson(m === 'fps'); } }
  private stopJourney() { this.player?.dispose(); this.player = null; this.subject = null; this.st?.scenery.setScene(null, false); this.st?.world.setFocus([]); this.engine.setCutaway(null); if (this.st) this.st.world.group.visible = true; }
  private exit() { this.token++; const r = this.route; this.stopJourney(); this.mode = 'routes'; this.rig.setMode('free'); if (r) this.preview(r); }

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
    const s = this.st; if (!s) return; const out: Plate[] = [], T = s.world.terrain, y = (x: number, z: number, h: number) => T.at(x, z) + h, c = this.rig.at, onRoute = this.route && this.mode !== 'explore';
    for (const p of [...s.sights].sort((a, b) => b.fame - Math.hypot(b.x - c.x, b.z - c.z) / 60 - a.fame + Math.hypot(a.x - c.x, a.z - c.z) / 60).slice(0, 90)) out.push({ id: p.id, text: this.title(p), x: p.x, z: p.z, y: y(p.x, p.z, (p.height ?? 14) + 5), prio: p.fame, kind: 'sight', far: 500 + p.fame * 55 });
    if (onRoute) { const { from, to } = this.ends; if (from) out.push({ id: 'from', text: from.name || '•', x: from.x, z: from.z, y: y(from.x, from.z, 4), prio: 900, kind: 'from' }); if (to) { const p = s.sights.find((q) => q.id === to.place); out.push({ id: 'to', text: to.name || '•', x: to.x, z: to.z, y: y(to.x, to.z, (p?.height ?? 6) + 6), prio: 950, kind: 'to' }); }
      for (const l of this.route!.legs) if (l.kind === 'ride' && l.line) { const line = s.transit.lines.find((x) => x.id === l.line)!; for (const i of [l.from.stop!, l.to.stop!]) { const q = s.transit.stops[i]; out.push({ id: `s${i}`, text: q.name, x: q.x, z: q.z, y: Math.max(q.y, T.at(q.x, q.z)) + 4.2, prio: 800, kind: 'stop', color: line.color }); } } }
    else for (const [i, q] of s.transit.stops.entries()) { const d = Math.hypot(q.x - c.x, q.z - c.z); if (d < (q.mode === 'bus' ? 350 : 1100)) out.push({ id: `s${i}`, text: q.name, x: q.x, z: q.z, y: Math.max(q.y, T.at(q.x, q.z)) + 4.2, prio: q.mode === 'bus' ? 5 : 18, kind: 'stop', color: s.transit.lines.find((l) => l.id === q.lines[0])?.color, far: q.mode === 'bus' ? 330 : 1300 }); }
    this.plates.set(out);
  }

  // --- frame ----------------------------------------------------------------------------------
  private frame(dt: number) {
    const s = this.st, e = this.engine; if (!s) { this.audio.update(dt, { frame: null, pace: 1, height: 200, night: 0, coast: 0, green: 0, busy: 0, inside: false, vehicleDist: 1e3, playing: false }); return; } if (this.rig.mode === 'free') for (const k of this.keys) this.rig.key(k, dt);
    const p = this.player, sub = (this.subject = p ? p.update(dt) : null), f = sub?.frame ?? null; this.rig.update(dt, sub); const cam = e.camera, focus = sub ? sub.head : this.rig.at, height = cam.position.y - s.world.terrain.at(cam.position.x, cam.position.z), under = !!f?.underground;
    if (p && f) this.ahead(p); const info: FrameInfo = { dt, time: e.time, camera: cam, focus, hour: this.hour, night: e.env.night, mode: this.rig.mode, underground: under, quality: s.world.quality };
    e.env.shadowRadius = clamp(sub && this.rig.mode !== 'bird' ? 34 + height * 1.6 : cam.position.distanceTo(focus) * 1.05, 34, 900); e.env.dome.visible = !under; e.env.update(e.time, focus, e.renderer);
    const riding = !!f?.avatar.inVehicle && !under; e.setCutaway(sub && this.rig.mode !== 'fps' && !under ? (riding ? sub.vehicle!?.pos ?? sub.head : sub.head) : null, this.rig.mode === 'bird' ? 0.8 : 1);
    s.world.update(info); const sc = p?.scene() ?? null, key = sc ? `${sc.stop.id}${sc.arriving}` : ''; if (key !== this.sceneKey) { this.sceneKey = key; s.scenery.setScene(sc?.stop ?? null, sc?.arriving ?? false); } s.scenery.update(info, { door: p?.door ?? null, boss: sub?.vehicle && f?.vehicle ? { x: sub.vehicle.pos.x, z: sub.vehicle.pos.z, h: sub.vehicle.heading, len: sub.vehicle.spec.length, v: f.vehicle.speed } : null, avatar: sub && f && !f.avatar.inVehicle ? sub.head : null, pace: p?.playing ? sub!.pace : 1, height });
    this.ribbons.update(e.size.w, e.size.h); this.ribbons.object.visible = !under && !(p && this.rig.mode === 'cinema'); this.plates.update(dt, cam, e.size.w, e.size.h, under || (!!p && this.rig.mode === 'cinema')); if ((this.platesT -= dt) < 0 && this.mode === 'explore') { this.platesT = 1.2; this.refreshPlates(); this.refineLoaded(); }
    if (p && f) { this.pb.playing = p.playing; this.pb.speed = p.speed; this.pb.t = p.t; this.pb.duration = p.timeline.duration; this.pb.frame = f; this.pb.route = this.routeOf(p); this.pb.camera = this.camMode; this.pb.upcoming = p.upcoming(); this.ui.playback(this.pb); }
    const busy = !p && s.world.missing > 6; if (busy !== this.wasStreaming) { this.wasStreaming = busy; this.ui.streaming(busy); }
    this.audio.update(dt, { frame: f, pace: sub?.pace ?? 1, height, night: e.env.night, ...s.scenery.mood(focus), inside: !!f?.avatar.inVehicle && (this.rig.mode === 'fps' || under), vehicleDist: sub?.vehicle ? cam.position.distanceTo(sub.vehicle.pos) : 1e3, playing: !p || p.playing });
  }
  private pb = {} as Playback; private routeCache: { p: JourneyPlayer; r: RouteOption } | null = null;
  /** the option as played: same route, exact leg times */
  private routeOf(p: JourneyPlayer) { if (this.routeCache?.p !== p) this.routeCache = { p, r: { ...p.route, legs: p.timeline.legs, duration: p.timeline.duration } }; return this.routeCache.r; }
  /** what the trip will need in the next moments gets loaded first */
  private lead = 0; private ahead(p: JourneyPlayer) { if ((this.lead -= 1) > 0) return; this.lead = 20; const list = []; let t = p.t; for (let k = 1; k <= 9 && t < p.timeline.duration; k++) { t += Math.max(4, p.timeline.pace(t) * 5 * Math.max(1, p.speed)); const f = p.timeline.sample(t), ug = f.underground; list.push({ x: f.avatar.x, z: f.avatar.z, r: ug ? 60 : 420, w: 0.4 + k * 0.35 }); } this.st!.world.setFocus(list); }
  /** test hook */
  get debug() { return { st: this.st, player: this.player, found: this.found, search: (a: Endpoint, b: Endpoint) => this.actions().search(a, b), begin: (r: RouteOption, l = 0) => this.begin(r, l), info: this.engine.renderer.info }; }
}
const norm = (s: string) => s.replace(/[İIı]/g, 'i').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ß/g, 'ss');
