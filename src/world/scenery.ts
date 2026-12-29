/** Everything in the city that is not cut into cells: water, bridges, far hills, stops, landmarks, traffic, people, boats and birds. */
import * as THREE from 'three';
import { BFlag, Mat, type AreaDef, type BlockData, type Place, type Quality, type ShrineDef, type TransitData, type TransitLine, type TransitStop } from '../contracts';
import { TrafficCars, carMix } from '../actors/vehicles/cars';
import { clamp } from '../core/math';
import type { StyleProfile } from '../core/style';
import type { Frame } from '../geo/frame';
import type { Nets } from '../geo/nets';
import type { SourceDef } from '../geo/worker';
import { BuildingsLayer } from './buildings';
import { GroundLayer } from './ground/GroundLayer';
import { Water } from './ground/Water';
import type { FrameInfo, TileLayer, WorldPart } from './layer';
import { People, type CrowdSink } from './life/people';
import { Traffic } from './life/traffic';
import { inHero, placeHeroes, type HeroId, type Placed } from './landmarks/hero/table';
import { PropsLayer } from './props/props';
import { cutGround, type StopsContext } from './props/stops';
import { TreesLayer } from './props/trees';
import type { World } from './world';

export function buildLayers(style: StyleProfile, _left: boolean, area: AreaDef, _q: Quality): TileLayer[] {
  const ground = new GroundLayer(area.country, area.lat0, 1, area.lon0); cutGround(ground.material); // openings for metro stairs and pontoons
  return [ground, new BuildingsLayer({ country: area.country, lat: area.lat0, lon: area.lon0, style }), new TreesLayer(), new PropsLayer(style, area.country)];
}

// --- parts that arrive as separate modules; each one is optional so that a broken part never takes the city down -----
type Mod = Record<string, new (...a: never[]) => unknown> & Record<string, unknown>;
const mods = import.meta.glob<Mod>(['./ground/index.ts', './props/stops.ts', './landmarks/shrines/field.ts', './landmarks/heroes.ts', './life/marine.ts', '../actors/crowd.ts']);
async function make<T>(path: string, name: string, ...args: unknown[]): Promise<T | null> {
  try { const m = await mods[path]?.(), C = m?.[name] as (new (...a: unknown[]) => T) | undefined; return C ? new C(...args) : null; } catch (e) { console.warn(`scenery: ${name} is missing`, e); return null; }
}
interface BlockPart extends WorldPart { addBlock(b: BlockData): void | Promise<void>; removeBlock(key: number): void; dispose?(): void }
interface StopsPart extends WorldPart { setStops(stops: TransitStop[], lines: TransitLine[], near: THREE.Vector3): void; connect(c: StopsContext): void; clear?(a: THREE.Vector3, b: THREE.Vector3): number; dispose?(): void }
interface ShrinePart { readonly object: THREE.Object3D; add(key: number, defs: ShrineDef[]): void; remove(key: number): void; update(focus: THREE.Vector3): void; setQuality(q: Quality): void; dispose?(): void }
interface HeroPart { readonly object: THREE.Object3D; update(focus: THREE.Vector3): void; setQuality(q: Quality): void; dispose?(): void }
interface FarPart extends WorldPart { load(x: number, z: number, reach?: number): Promise<void> }
interface MarinePart extends WorldPart { add(b: BlockData): void; remove(key: number): void; setGulls(p: THREE.Vector3 | null): void; dispose?(): void }
interface CrowdPart extends CrowdSink { readonly object: THREE.Object3D; update?(cam: THREE.Vector3): void; dispose?(): void }

const CARS: Record<Quality, [moving: number, parked: number, radius: number]> = { low: [26, 40, 170], medium: [60, 110, 240], high: [110, 200, 330], ultra: [170, 320, 460] };
const FOLK: Record<Quality, [count: number, radius: number]> = { low: [26, 70], medium: [60, 100], high: [120, 140], ultra: [190, 180] };

const OPEN = new Set<HeroId>(['eiffel', 'arc', 'brandenburg']);
export interface SceneryDeps { style: StyleProfile; left: boolean; quality: Quality; area: AreaDef; frame: Frame; source: SourceDef; nets: Nets }
export interface SceneryState { door: { x: number; z: number; since: number } | null; boss: { x: number; z: number; h: number; len: number; v: number } | null; avatar: THREE.Vector3 | null; pace: number; height: number; /** stern of the ferry the traveller is on */ stern: THREE.Vector3 | null }

export class Scenery {
  readonly object = new THREE.Group(); readonly ready: Promise<void>;
  private blocks = new Map<number, BlockData>(); private world: World | null = null; private quality: Quality; private dead = false;
  private water: Water; private parts: BlockPart[] = []; private stops: StopsPart | null = null; private shrines: ShrinePart | null = null; private heroes: HeroPart | null = null; private marine: MarinePart | null = null;
  private cars!: TrafficCars; private traffic!: Traffic; private crowd: CrowdPart | null = null; private people: People | null = null;
  private transit: TransitData | null = null; private sights: Place[] = []; private heroAt: Placed[]; private replan = 0; private stopsAt = new THREE.Vector3(1e9, 0, 0); private scene: { stop: TransitStop; arriving: boolean } | null = null;
  private tone = { coast: 0, green: 0, busy: 0 }; private toneT = 0; private toneAt = new THREE.Vector3(1e9, 0, 0);

  constructor(private d: SceneryDeps) {
    this.quality = d.quality; this.heroAt = placeHeroes(d.frame); this.object.name = 'scenery'; this.water = new Water(d.area.lat0); this.object.add(this.water.object); this.parts.push(this.water); this.makeTraffic(); this.ready = this.load();
  }
  private async load() {
    const { style, area, frame, source } = this.d, q = this.quality;
    const [bridges, backdrop, stops, shrines, heroes, marine, crowd] = await Promise.all([
      make<BlockPart>('./ground/index.ts', 'Bridges', area.country, area.lat0, area.lon0), make<FarPart>('./ground/index.ts', 'Backdrop', area, source), make<StopsPart>('./props/stops.ts', 'Stops', style, area.country),
      make<ShrinePart>('./landmarks/shrines/field.ts', 'ShrineField', style, q, area.country), make<HeroPart>('./landmarks/heroes.ts', 'Heroes', frame, q), make<MarinePart>('./life/marine.ts', 'MarineLife', { frame, quality: q, seed: 7, country: area.country }), make<CrowdPart>('../actors/crowd.ts', 'Crowd', FOLK.ultra[0] + 24, q, style)]);
    if (this.dead) return; const show = (p: { object: THREE.Object3D } | null) => { if (p?.object) this.object.add(p.object); };
    [bridges, backdrop, stops, shrines, heroes, marine, crowd].forEach(show); if (bridges?.addBlock) this.parts.push(bridges); this.backdrop = backdrop; this.stops = stops?.setStops ? stops : null; this.stops?.connect(this.around); this.shrines = shrines?.add ? shrines : null; this.heroes = heroes; this.marine = marine; this.crowd = crowd;
    if (crowd) { this.people = new People(crowd, FOLK[q][0]); this.people.setBusy((x, z) => this.busyAt(x, z)); }
    for (const b of this.blocks.values()) { if (bridges?.addBlock) void bridges.addBlock(b); this.addLate(b); } this.stopsAt.x = 1e9; if (this.scene) this.setScene(this.scene.stop, this.scene.arriving);
  }
  private backdrop: FarPart | null = null;
  /** the far hills and the sea of the first view; gives up after a while on slow lines */
  async horizon(ms = 7000) { await Promise.race([this.ready.then(() => this.backdrop?.load(0, 0, 8000)).catch(() => {}), new Promise((r) => setTimeout(r, ms))]); }
  /** what street furniture needs to know about its surroundings */
  get around(): StopsContext { const w = this.world; return { nets: this.d.nets, ...(w ? { ground: (x: number, z: number) => w.terrain.at(x, z), blocked: (x: number, z: number) => !!w.obstacles.at(x, z) } : {}) }; }
  private makeTraffic() {
    const [m, p] = CARS[this.quality]; if (this.cars) { this.object.remove(this.cars.object); this.cars.dispose(); } this.cars = new TrafficCars(m + p + 4, this.d.style, this.d.left); this.object.add(this.cars.object);
    this.traffic = new Traffic(this.cars, carMix(this.d.style, this.d.area.country), m, p, this.d.left); for (const b of this.blocks.values()) this.traffic.addBlock(b.nets); this.signals();
  }
  private signals() { const o: number[] = []; for (const b of this.blocks.values()) for (const c of b.cells) for (let i = 0; i < c.crossings.length; i += 6) if (c.crossings[i + 5] === 1) o.push(c.cx + c.crossings[i], c.cz + c.crossings[i + 1]); this.traffic.setSignals(Float32Array.from(o)); }

  /** free part 0..1 of a camera ray between shelters */
  clear(a: THREE.Vector3, b: THREE.Vector3): number { return this.stops?.clear?.(a, b) ?? 1; }
  attach(world: World) { this.world = world; this.stops?.connect(this.around); }
  addBlock(b: BlockData) {
    this.hideUnderHeroes(b); this.blocks.set(b.key, b); this.replan = 1.2; for (const p of this.parts) void p.addBlock(b); this.traffic.addBlock(b.nets); this.signals(); this.addLate(b);
  }
  /** data buildings that a landmark model replaces; gates and towers on legs stay open for walkers */
  private hideUnderHeroes(b: BlockData) {
    if (!this.heroAt.length) return; for (const c of b.cells) { const q = c.buildings; for (let i = 0; i < q.n; i++) { const k = q.ringV[q.ring[i]], n = q.ringV[q.ring[i] + 1]; let x = 0, z = 0; for (let v = k; v < n; v++) { x += q.v[v * 2]; z += q.v[v * 2 + 1]; } const h = this.heroAt.find((p) => inHero(p, c.cx + x / (n - k), c.cz + z / (n - k))); if (h) q.flags[i] = (q.flags[i] | BFlag.Hidden | BFlag.Monument) & (OPEN.has(h.hero.id) ? ~BFlag.Monument : ~0); } }
  }
  /** what depends on modules that load after the first blocks */
  private addLate(b: BlockData) {
    this.people?.addBlock(b.nets); this.marine?.add(b);
    this.shrines?.add(b.key, b.shrines.filter((s) => !this.heroAt.some((p) => inHero(p, s.x, s.z))));
  }
  removeBlock(k: number) { this.blocks.delete(k); for (const p of this.parts) p.removeBlock(k); this.traffic.removeBlock(k); this.people?.removeBlock(k); this.marine?.remove(k); this.shrines?.remove(k); }

  setTransit(t: TransitData) { this.transit = t; this.stopsAt.x = 1e9; }
  setSights(s: Place[]) { this.sights = [...s].sort((a, b) => b.fame - a.fame).slice(0, 150); }
  setQuality(q: Quality) { if (q === this.quality) return; this.quality = q; this.shrines?.setQuality(q); this.heroes?.setQuality(q); this.makeTraffic(); if (this.crowd) { this.people = new People(this.crowd, FOLK[q][0]); this.people.setBusy((x, z) => this.busyAt(x, z)); for (const b of this.blocks.values()) this.people.addBlock(b.nets); } if (this.scene) this.setScene(this.scene.stop, this.scene.arriving); }
  /** the stop where the traveller boards or gets off: other passengers gather there */
  setScene(stop: TransitStop | null, arriving: boolean) { this.scene = stop ? { stop, arriving } : null; this.people?.setStop(stop, stop ? [...stop.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7) >>> 0 : 0, arriving); }

  private busyAt(x: number, z: number) { let b = 0.7; for (const s of this.sights) { const d = Math.hypot(s.x - x, s.z - z); if (d < 160) b += (s.fame / 100) * 2.6 * (1 - d / 160); } return Math.min(3, b); }

  update(f: FrameInfo, o: SceneryState) {
    for (const p of this.parts) p.update?.(f); this.backdrop?.update?.(f); this.object.visible = true; const day = !f.underground, live = { ...f, dt: f.dt * Math.max(1, o.pace) };
    if (this.stops && this.transit) { if (Math.hypot(f.focus.x - this.stopsAt.x, f.focus.z - this.stopsAt.z) > 60) { this.stopsAt.copy(f.focus); this.stops.setStops(this.transit.stops, this.transit.lines, f.focus); } if (this.replan > 0 && (this.replan -= f.dt) <= 0) this.stops.connect(this.around); /* walls and streets of new blocks */ this.stops.update?.(f); }
    this.shrines?.update(f.focus); this.heroes?.update(f.focus); this.marine?.setGulls(o.stern); this.marine?.update?.(live);
    const [, , R] = CARS[this.quality], wide = clamp(R + o.height * 0.9, R, 950), far = o.height > 1500; this.traffic.setEnabled(day && !far); this.traffic.setBoss(o.boss);
    this.cars.nearDistance = this.quality === 'low' ? 30 : 60; this.traffic.update(f.dt * o.pace, f.time, f.focus, { night: f.night, radius: wide });
    if (this.people) { const [, r] = FOLK[this.quality]; this.crowd?.update?.(f.camera.position); this.people.update(f.dt * Math.min(o.pace, 3), f.focus, { night: f.night, radius: clamp(r + o.height * 0.4, r, 260), avoid: o.avatar ?? undefined, door: o.door, hide: !day || o.height > 420 }); }
    if ((this.toneT -= f.dt) < 0 || f.focus.distanceTo(this.toneAt) > 40) { this.toneT = 1.5; this.toneAt.copy(f.focus); this.listen(f.focus); }
  }
  /** what the surroundings sound like */
  private listen(p: THREE.Vector3) {
    const n = this.d.nets; let coast = 0; for (const [r, w] of [[25, 1], [70, 0.7], [150, 0.4], [260, 0.18]] as const) { let hit = 0; for (let k = 0; k < 8; k++) if (n.water(p.x + Math.cos(k * 0.785) * r, p.z + Math.sin(k * 0.785) * r) === 1) hit++; if (hit) coast = Math.max(coast, w * Math.min(1, hit / 2)); }
    const c = this.world?.cellData(p.x, p.z); let green = 0, busy = 0.4;
    if (c) { let t = 0; for (let i = 0; i < c.trees.length; i += 6) if (Math.hypot(c.cx + c.trees[i] - p.x, c.cz + c.trees[i + 2] - p.z) < 90) t++; green = clamp(t / 70, 0, 1); busy = clamp(c.buildings.n / 260, 0.1, 1); const a = c.ground.range; if (a[Mat.Grass + 1] - a[Mat.Grass] > (a[Mat.Count] - a[0]) * 0.4) green = Math.max(green, 0.6); }
    this.tone = { coast, green, busy };
  }
  mood(_focus: THREE.Vector3) { return this.tone; }
  get counts() { return { cars: this.cars.count, people: this.crowd?.count ?? 0, parts: { bridges: this.parts.length > 1, backdrop: !!this.backdrop, stops: !!this.stops, shrines: !!this.shrines, heroes: !!this.heroes, marine: !!this.marine } }; }
  dispose() { this.dead = true; for (const k of [...this.blocks.keys()]) this.removeBlock(k); this.cars.dispose(); for (const p of [this.stops, this.shrines, this.heroes, this.marine, this.crowd]) p?.dispose?.(); this.object.removeFromParent(); }
}
