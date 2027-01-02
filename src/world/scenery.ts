/** Everything in the city that is not cut into cells: water, bridges, far hills, stops, landmarks, traffic, people, boats and birds. */
import * as THREE from 'three';
import { BFlag, BType, Mat, Roof, type AreaDef, type BlockData, type Place, type Quality, type ShrineDef, type TransitData, type TransitLine, type TransitStop } from '../contracts';
import { TrafficCars, carMix } from '../model/vehicles/cars';
import { clamp, smoothstep } from '../core/math';
import type { StyleProfile } from '../core/style';
import type { Frame } from '../geo/frame';
import type { Nets } from '../geo/nets';
import type { Crowd } from '../model/people/crowd';
import type { SourceDef } from '../geo/worker';
import { HousesLayer } from '../model/houses';
import type { Backdrop } from '../model/land/Backdrop';
import type { ShoreGrid } from '../routing/shores';
import { GroundLayer } from '../model/land/GroundLayer';
import { Water } from '../model/land/Water';
import { Ways } from '../model/land/Ways';
import { MAP } from '../model/kit';
import { detail } from './detail';
import type { FrameInfo, TileLayer, WorldPart } from './layer';
import { updateLamps } from './life/lamps';
import type { ShrineField } from '../model/landmarks/field';
import type { Heroes } from '../model/landmarks/heroes';
import type { MarineLife } from './life/marine';
import { Squares } from './life/squares';
import { People } from './life/people';
import { Traffic } from './life/traffic';
import { inHero, placeHeroes, type HeroId, type Placed } from './landmarks/hero/table';
import { PropsLayer } from '../model/street/props';
import { cutGround } from '../model/street/ground';
import type { StopsContext } from '../model/street/plan';
import { Stops } from '../model/street/stops';
import { TreesLayer } from '../model/street/trees';
import type { World } from './world';

let trees: TreesLayer | null = null; // the same models and shaders in every city: they stay
export function buildLayers(style: StyleProfile, _left: boolean, area: AreaDef, _q: Quality): TileLayer[] {
  const ground = new GroundLayer(area.country, area.lat0, 1, area.lon0); cutGround(ground.material); cutGround(ground.decals); // openings for metro stairs and pontoons, in the paint and the paving as well
  return [ground, new HousesLayer({ country: area.country, lat: area.lat0, lon: area.lon0, style }), (trees ??= new TreesLayer()), new PropsLayer(style, area.country)];
}

/** the code of the parts that every city has, fetched while the start page is quiet */
export function preloadParts() { void import('../model/land').then((m) => m.wake(), () => {}); for (const p of [import('../model/land'), import('../model/landmarks/field'), import('../model/landmarks/heroes'), import('./life/marine'), import('../model/people/crowd')]) p.catch(() => {}); }
/** loads one part in its own chunk; a lost connection costs that part, never the city */
const part = <M, T>(load: Promise<M>, make: (m: M) => T): Promise<T | null> => load.then(make).catch((e) => { console.warn('scenery: a part is missing', e); return null; });
type BlockPart = WorldPart & { addBlock(b: BlockData): void | Promise<void>; removeBlock(key: number): void };

const CARS: Record<Quality, [moving: number, parked: number, radius: number]> = { low: [30, 40, 170], medium: [84, 120, 240], high: [140, 210, 320], ultra: [170, 320, 460] };
const FOLK: Record<Quality, [count: number, radius: number]> = { low: [40, 70], medium: [104, 110], high: [180, 140], ultra: [260, 180] };

/** two colours per dome */
const DOMES = [[0x2f7d5b, 0xe0b64a], [0x2c5fa8, 0xf0ece0], [0xb5402f, 0x3f8f6a], [0x3f9aa8, 0xf0ece0], [0xd9a441, 0x2f7d5b], [0x7a9a3c, 0xb5402f], [0xc96a35, 0x2c5fa8]];
const OPEN = new Set<HeroId>(['eiffel', 'arc', 'brandenburg', 'constantine', 'severus', 'carrousel', 'towerbridge', 'stpetersq', 'rialto', 'bridgetower']);
export interface SceneryDeps { style: StyleProfile; left: boolean; quality: Quality; area: AreaDef; frame: Frame; source: SourceDef; nets: Nets }
export interface SceneryState { door: { x: number; z: number; since: number } | null; boss: { x: number; z: number; h: number; len: number; v: number } | null; avatar: THREE.Vector3 | null; /** where he looks */ facing?: number; pace: number; height: number; /** stern of the ferry the traveller is on */ stern: THREE.Vector3 | null }

export class Scenery {
  readonly object = new THREE.Group(); readonly ready: Promise<void>;
  private blocks = new Map<number, BlockData>(); private world: World | null = null; private quality: Quality; private dead = false;
  private water: Water; /** streets as a map draws them */ readonly ways = new Ways(); private parts: BlockPart[] = []; private stops: Stops | null = null; private shrines: ShrineField | null = null; private heroes: Heroes | null = null; private marine: MarineLife | null = null; private squares: Squares | null = null; private backdrop: Backdrop | null = null;
  private cars!: TrafficCars; private traffic!: Traffic; private crowd: Crowd | null = null; private people: People | null = null;
  private transit: TransitData | null = null; private sights: Place[] = []; private heroAt: Placed[]; private replan = 0; private stopsAt = new THREE.Vector3(1e9, 0, 0); private scene: { stop: TransitStop; arriving: boolean; side: 1 | -1 } | null = null;
  private tone = { coast: 0, green: 0, busy: 0 }; private toneT = 0; private toneAt = new THREE.Vector3(1e9, 0, 0);

  constructor(private d: SceneryDeps) {
    this.quality = d.quality; this.heroAt = placeHeroes(d.frame); this.object.name = 'scenery'; this.water = new Water(d.area.lat0); this.object.add(this.water.object, this.ways.object); this.parts.push(this.water); this.makeTraffic(); this.ready = this.load();
  }
  private async load() {
    const { style, area, frame, source } = this.d, q = this.quality;
    const ground = import('../model/land'); this.land = part(ground, (m) => new m.Backdrop(area, source)).then((b) => { if (!b) return null; if (this.dead) { b.dispose(); return null; } b.streets = (k) => this.ways.has(k); b.survey(this.wish); this.backdrop = b; this.object.add(b.object); return b; }) /* the map of the whole city is the first thing in the picture: it waits for nobody */;
    const [bridges, shrines, heroes, marine, crowd] = await Promise.all([
      part(ground, (m) => new m.Bridges(area.country, area.lat0, area.lon0)),
      part(import('../model/landmarks/field'), (m) => new m.ShrineField(style, q, area.country)), part(import('../model/landmarks/heroes'), (m) => new m.Heroes(frame, q)),
      part(import('./life/marine'), (m) => new m.MarineLife({ frame, quality: q, seed: 7, country: area.country })), part(import('../model/people/crowd'), (m) => new m.Crowd(FOLK.ultra[0] + 24, q, style))]);
    if (this.dead) return; const stops = new Stops(style, area.country); for (const p of [bridges, stops, shrines, heroes, marine, crowd]) if (p) this.object.add(p.object);
    if (bridges) this.parts.push(bridges); this.stops = stops; stops.connect(this.around); this.shrines = shrines; this.heroes = heroes; this.marine = marine; this.crowd = crowd;
    if (crowd) { this.squares = new Squares({ ground: (x, z) => this.world?.terrain.at(x, z) ?? 0, blocked: (x, z) => !!this.world?.obstacles.at(x, z) }); this.people = new People(crowd, FOLK[q][0], this.squares); this.people.setBusy((x, z) => this.busyAt(x, z)); this.people.setTraffic((x, z) => this.traffic.coming(x, z)); }
    for (const b of this.drafts.values()) shrines?.add(b.key, this.ownShrines(b));
    this.loaded = true; for (const b of this.blocks.values()) { if (bridges) this.pass(() => void bridges.addBlock(b)); this.addLate(b); } this.stopsAt.x = 1e9; if (this.scene) this.setScene(this.scene.stop, this.scene.arriving, this.scene.side);
  }
  /** the far hills and the sea of the first view; gives up after a while on slow lines */
  async horizon(ms = 7000) { await Promise.race([this.land.then((b) => b?.load(0, 0, 8000)).catch(() => {}), new Promise((r) => setTimeout(r, ms))]); }
  private land: Promise<Backdrop | null> = Promise.resolve(null); private wish: { x: number; z: number; r: number } | null = null;
  /** resolves with true when the map of the city stands in the picture, with false when it will not come */
  async overview(): Promise<boolean> { const b = await this.land.catch(() => null); return !!b && b.chart(0, 0); }
  /** a way is being looked for: what is only a nicer view leaves the line to its streets */
  quiet(on: boolean) { if (this.backdrop) this.backdrop.quiet = on; }
  /** land, water and bridges of a part of the city, for the search */
  async shores(g: Omit<ShoreGrid, 'cell'>): Promise<Uint8Array | null> { const b = await this.land.catch(() => null); return b ? b.shores(g).catch(() => null) : null; }
  /** the way that is shown lies in this circle: the overview covers it, null = what is around the visitor */
  survey(w: { x: number; z: number; r: number } | null) { this.wish = w; this.backdrop?.survey(w); }
  /** what street furniture needs to know about its surroundings */
  get around(): StopsContext { const w = this.world; return { nets: this.d.nets, ...(w ? { ground: (x: number, z: number) => w.terrain.at(x, z), blocked: (x: number, z: number) => !!w.obstacles.at(x, z) } : {}) }; }
  private makeTraffic() {
    const [m, p] = CARS[this.quality]; if (this.cars) { this.object.remove(this.cars.object); this.cars.dispose(); } this.cars = new TrafficCars(m + p + 4, this.d.style, this.d.left); this.object.add(this.cars.object);
    this.traffic = new Traffic(this.cars, carMix(this.d.style, this.d.area.country), m, p, this.d.left); for (const b of this.blocks.values()) this.traffic.addBlock(b.nets); this.signals();
  }
  private signals() { this.noParking(); const o: number[] = []; for (const b of this.blocks.values()) for (const c of b.cells) for (let i = 0; i < c.crossings.length; i += 6) if (c.crossings[i + 5] === 1) o.push(c.cx + c.crossings[i], c.cz + c.crossings[i + 1]); this.traffic.setSignals(Float32Array.from(o)); }

  /** parked cars keep away from crossings and stops */
  private noParking() {
    const o: number[] = []; for (const b of this.blocks.values()) for (const c of b.cells) for (let i = 0; i < c.crossings.length; i += 6) o.push(c.cx + c.crossings[i], c.cz + c.crossings[i + 1], 5 + c.crossings[i + 3] / 2);
    for (const s of this.transit?.stops ?? []) if (!s.underground && s.mode !== 'ferry' && !Number.isNaN(s.heading)) o.push(s.x, s.z, 17); this.traffic.setNoParking(o);
  }
  private wasAt = new THREE.Vector3(); private onRoad: number[] = [];
  /** people in the way of cars: the traveller, where he is about to step, and everybody on a crossing */
  private walkers(p: THREE.Vector3 | null, dt: number): number[] {
    const o = this.onRoad; o.length = 0; for (const v of this.people?.crossing ?? []) o.push(v); if (!p) return o;
    const dx = p.x - this.wasAt.x, dz = p.z - this.wasAt.z, v = Math.hypot(dx, dz) / Math.max(dt, 1e-3); this.wasAt.copy(p); o.push(p.x, p.z); if (v > 0.3 && v < 30) { const k = 2.4 / (v * Math.max(dt, 1e-3)); o.push(p.x + dx * k, p.z + dz * k, p.x + dx * k * 0.5, p.z + dz * k * 0.5); } return o;
  }

  /** free part 0..1 of a camera ray between shelters */
  clear(a: THREE.Vector3, b: THREE.Vector3): number { return this.stops?.clear(a, b) ?? 1; }
  /** the tallest place of worship with a model of its own within R metres: what people come to see on the ground of a temple */
  monument(x: number, z: number, R: number): { x: number; z: number; tall: number; size: number } | null {
    let o = null, best = 0; for (const b of this.blocks.values()) for (const s of this.ownShrines(b)) { const d = Math.hypot(s.x - x, s.z - z), tall = Math.max(s.h, ...s.towers.map((t) => t.h)); if (d > R || tall - d * 0.1 <= best) continue; best = tall - d * 0.1; o = { x: s.x, z: s.z, tall, size: Math.max(s.sx, s.sz) }; } return o;
  }
  /** somebody stands between a and b */
  folk(a: THREE.Vector3, b: THREE.Vector3): boolean { return this.people?.hides(a, b) ?? false; }
  attach(world: World) { this.world = world; this.stops?.connect(this.around); }
  addBlock(b: BlockData) {
    this.hideUnderHeroes(b); this.aroundShrines(b, [b, ...this.blocks.values()].flatMap((q) => q.shrines)); if (b.shrines.length) for (const q of this.blocks.values()) this.aroundShrines(q, b.shrines); /* a temple across the border of two blocks: only one of them has the model */ this.blocks.set(b.key, b); this.replan = 1.2;
    for (const p of this.parts) this.pass(() => void p.addBlock(b)); this.pass(() => void this.ways.add(b.nets)); this.pass(() => { this.traffic.addBlock(b.nets); this.signals(); }); this.addLate(b);
  }
  /** Which houses stay hidden has to be known at once; the rest of a new block waits for its turn, one piece a frame: two blocks that arrive together would stop the picture. */
  private turns: (() => void)[] = []; private pass(f: () => void) { this.turns.push(f); }
  /** a long piece of work, for some milliseconds now and the rest with the next pictures */
  private steps(g: Generator<void>) { const t0 = performance.now(); while (!g.next().done) if (performance.now() - t0 > 6) { this.turns.unshift(() => this.steps(g)); return; } }
  /** houses and water of a block whose streets are still on their way; addBlock follows */
  addEarly(b: BlockData) { this.hideUnderHeroes(b); this.aroundShrines(b, b.shrines); this.drafts.set(b.key, b); this.pass(() => void this.water.addBlock(b)); this.pass(() => { if (this.drafts.get(b.key) === b) this.shrines?.add(b.key, this.ownShrines(b)); }); }
  private drafts = new Map<number, BlockData>();
  private ownShrines(b: BlockData) { return b.shrines.filter((s) => !this.heroAt.some((p) => inHero(p, s.x, s.z))); }
  /** the same places of worship at the same height stand there already */
  private same(b: BlockData) { const d = this.drafts.get(b.key)?.shrines; return !!d && !!this.shrines && d.length === b.shrines.length && d.every((s, i) => s.id === b.shrines[i].id && Math.abs(s.y - b.shrines[i].y) < 0.6); }
  /** data buildings that a landmark model replaces; gates and towers on legs stay open for walkers */
  private hideUnderHeroes(b: BlockData) {
    if (!this.heroAt.length) return; for (const c of b.cells) { const q = c.buildings; for (let i = 0; i < q.n; i++) { const k = q.ringV[q.ring[i]], n = q.ringV[q.ring[i] + 1]; let x = 0, z = 0; for (let v = k; v < n; v++) { x += q.v[v * 2]; z += q.v[v * 2 + 1]; } const h = this.heroAt.find((p) => inHero(p, c.cx + x / (n - k), c.cz + z / (n - k))); if (h) q.flags[i] = (q.flags[i] | BFlag.Hidden | BFlag.Monument) & (OPEN.has(h.hero.id) ? ~BFlag.Monument : ~0); } }
  }
  /** The map often has halls inside the outline of a temple that is now a model, and cloisters around it without a height; onion domes come without a colour. */
  private aroundShrines(b: BlockData, shrines: ShrineDef[]) {
    const slav = /^(RU|UA|BY|KZ)$/.test(this.d.area.country); if (!slav && !shrines.length) return; const parts: { q: BlockData['cells'][number]['buildings']; i: number; x: number; z: number }[] = [];
    const all = shrines; for (const c of b.cells) { const q = c.buildings, shrines = all.filter((s) => Math.abs(s.x - c.cx) < c.w / 2 + 500 && Math.abs(s.z - c.cz) < c.d / 2 + 500); /* an old town has a hundred of them */ if (!slav && !shrines.length) continue; for (let i = 0; i < q.n; i++) {
      if (q.flags[i] & BFlag.Hidden) continue; const k = q.ringV[q.ring[i]], n = q.ringV[q.ring[i] + 1]; if (!slav) { const ax = c.cx + q.v[k * 2], az = c.cz + q.v[k * 2 + 1]; let near = false; for (const s of shrines) if (Math.abs(ax - s.x) < 400 && Math.abs(az - s.z) < 400) { near = true; break; } if (!near) continue; } let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let v = k; v < n; v++) { const x = c.cx + q.v[v * 2], z = c.cz + q.v[v * 2 + 1]; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
      const x = (x0 + x1) / 2, z = (z0 + z1) / 2; if (slav && q.type[i] === BType.Church && !(q.flags[i] & BFlag.ColorKnown)) parts.push({ q, i, x, z });
      for (const s of shrines) {
        if (Math.abs(x - s.x) > 90 || Math.abs(z - s.z) > 90) continue; const sh = Math.sin(s.heading), ch = Math.cos(s.heading), inside = (px: number, pz: number, m: number) => Math.abs((px - s.x) * sh - (pz - s.z) * ch) < s.sz / 2 + m && Math.abs((px - s.x) * ch + (pz - s.z) * sh) < s.sx / 2 + m;
        let hit = 0; for (let v = k; v < n; v++) if (inside(c.cx + q.v[v * 2], c.cz + q.v[v * 2 + 1], 2.5)) hit++; if (hit > (n - k) * 0.75) q.flags[i] |= BFlag.Hidden | BFlag.Monument; else if (q.ring[i + 1] - q.ring[i] > 1 && q.height[i] > 7 && inside(x, z, 0)) { q.height[i] = 6.2; q.floors[i] = 1; } else continue; break;
      }
    } }
    if (parts.length < 2) return; const paint = (a: Uint8Array, i: number, c: number) => a.set([c >> 16, (c >> 8) & 255, c & 255], i * 3);
    for (const { q, i } of parts) if (q.roof[i] === Roof.Onion) paint(q.roofColor, i, 0xd9a441);
    // cathedrals drawn as piles of thin slices: every pile is a dome in two colours of its own, the walls below are red brick
    const piles = new Map<string, typeof parts>(); for (const p of parts) if (p.q.height[p.i] - p.q.minHeight[p.i] < 1.6 && p.q.minHeight[p.i] > 8) { const k = `${Math.round(p.x / 5)},${Math.round(p.z / 5)}`, l = piles.get(k); if (l) l.push(p); else piles.set(k, [p]); }
    const domes = [...piles.values()].filter((l) => l.length > 4); if (domes.length < 3) return;
    for (const p of parts) if (domes.some((l) => Math.hypot(l[0].x - p.x, l[0].z - p.z) < 26)) { paint(p.q.color, p.i, 0xb2583f); p.q.flags[p.i] |= BFlag.ColorKnown; if (!p.q.roofColor[p.i * 3 + 1]) paint(p.q.roofColor, p.i, 0x4e7d5a); }
    domes.forEach((l, k) => l.sort((a, c) => a.q.minHeight[a.i] - c.q.minHeight[c.i]).forEach((p, j) => { const c = DOMES[k % DOMES.length][j % 2]; paint(p.q.color, p.i, c); paint(p.q.roofColor, p.i, c); }));
  }
  /** what depends on modules that load after the first blocks */
  private loaded = false; private addLate(b: BlockData) {
    if (!this.loaded) return; // load() hands over everything that came before
    const here = () => this.blocks.get(b.key) === b; this.pass(() => { if (here() && this.people) this.steps(this.people.fill(b.nets)); }); this.pass(() => { if (here() && this.squares) this.steps(this.squares.fill(b.key, b.cells)); }); this.pass(() => { if (here()) this.marine?.add(b); });
    this.pass(() => { if (here() && !this.same(b)) this.shrines?.add(b.key, this.ownShrines(b)); this.drafts.delete(b.key); });
  }
  removeBlock(k: number) { this.blocks.delete(k); this.drafts.delete(k); this.pass(() => { for (const p of this.parts) p.removeBlock(k); this.traffic.removeBlock(k); this.people?.removeBlock(k); this.squares?.removeBlock(k); this.marine?.remove(k); this.shrines?.remove(k); }); }

  /** after a lost context everything that waits is done at once: nothing may stay that cannot be drawn again. The blocks themselves are handed over by the world */
  renew() { while (this.turns.length) this.turns.shift()!(); this.backdrop?.renew(); }

  setTransit(t: TransitData) { this.transit = t; this.stopsAt.x = 1e9; this.noParking(); }
  setSights(s: Place[]) { this.sights = [...s].sort((a, b) => b.fame - a.fame).slice(0, 150); }
  setQuality(q: Quality) { if (q === this.quality) return; this.quality = q; this.shrines?.setQuality(q); this.heroes?.setQuality(q); this.makeTraffic(); if (this.crowd) { this.people = new People(this.crowd, FOLK[q][0], this.squares ?? undefined); this.people.setBusy((x, z) => this.busyAt(x, z)); this.people.setTraffic((x, z) => this.traffic.coming(x, z)); for (const b of this.blocks.values()) this.people.addBlock(b.nets); } if (this.scene) this.setScene(this.scene.stop, this.scene.arriving, this.scene.side); }
  /** the stop where the traveller boards or gets off: other passengers gather there */
  setScene(stop: TransitStop | null, arriving: boolean, side: 1 | -1 = -1) { this.scene = stop ? { stop, arriving, side } : null; this.people?.setStop(stop, stop ? [...stop.id].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7) >>> 0 : 0, arriving, side); }

  private busyAt(x: number, z: number) { let b = 0.7; for (const s of this.sights) { const d = Math.hypot(s.x - x, s.z - z); if (d < 160) b += (s.fame / 100) * 2.6 * (1 - d / 160); } return Math.min(3, b); }

  update(f: FrameInfo, o: SceneryState) {
    MAP.value = f.underground ? 0 : smoothstep(45, 100, o.height); this.ways.update(f, typeof window === 'undefined' ? 800 : window.innerHeight);
    this.turns.shift()?.(); for (const p of this.parts) p.update?.(f); this.backdrop?.update(f); updateLamps(f.focus, f.camera, o.height, !f.underground); this.object.visible = !f.underground /* water and rails of the street would cut through the station below */; const day = !f.underground, live = { ...f, dt: f.dt * Math.max(1, o.pace) };
    if (this.stops && this.transit) { if (Math.hypot(f.focus.x - this.stopsAt.x, f.focus.z - this.stopsAt.z) > 60) { this.stopsAt.copy(f.focus); this.stops.setStops(this.transit.stops, this.transit.lines, f.focus); } if (this.replan > 0 && (this.replan -= f.dt) <= 0) this.stops.connect(this.around); /* walls and streets of new blocks */ this.stops.update(f); }
    for (const [o, r] of [[this.cars.object, 260], [this.marine?.object, 260], [this.crowd?.object, 110]] as const) o?.traverse((m) => { m.castShadow = (m.userData.casts ??= m.castShadow) && detail.r < r; }); /* small things seen from high up: their shadows are a pixel or two, and cost as much as they do */
    this.shrines?.update(f.focus); this.heroes?.update(f.focus, f.camera.position.y - f.focus.y); this.marine?.setGulls(o.stern); this.marine?.update(live);
    const [, , R] = CARS[this.quality], wide = clamp(R + o.height * 0.9, R, 950) * detail.reach, far = o.height > 1500; this.traffic.setEnabled(day && !far); this.traffic.setBoss(o.boss); this.traffic.setWalkers(this.walkers(o.avatar, f.dt));
    this.cars.nearDistance = this.quality === 'low' ? 30 : 60; this.traffic.update(f.dt * o.pace, f.time, f.focus, { night: f.night, radius: wide });
    if (this.people) { const [, r] = FOLK[this.quality]; this.crowd?.update(f.camera.position); this.people.update(f.dt * Math.min(o.pace, 3), f.focus, { night: f.night, radius: clamp(r + o.height * 0.4, r, 260), avoid: o.avatar ?? undefined, facing: o.facing, eye: f.mode === 'tps' || f.mode === 'cinema' ? f.camera.position : null, door: o.door, hide: !day || o.height > 420, time: f.time }); }
    if ((this.toneT -= f.dt) < 0 || f.focus.distanceTo(this.toneAt) > 40) { this.toneT = 1.5; this.toneAt.copy(f.focus); this.listen(f.focus); }
  }
  /** what the surroundings sound like */
  private listen(p: THREE.Vector3) {
    const n = this.d.nets; let coast = 0; for (const [r, w] of [[25, 1], [70, 0.7], [150, 0.4], [260, 0.18]] as const) { let hit = 0; for (let k = 0; k < 8; k++) if (n.water(p.x + Math.cos(k * 0.785) * r, p.z + Math.sin(k * 0.785) * r) === 1) hit++; if (hit) coast = Math.max(coast, w * Math.min(1, hit / 2)); }
    const c = this.world?.cellData(p.x, p.z); let green = 0, busy = 0.4;
    if (c) { let t = 0; for (let i = 0; i < c.trees.length; i += 6) if (Math.hypot(c.cx + c.trees[i] - p.x, c.cz + c.trees[i + 2] - p.z) < 90) t++; green = clamp(t / 70, 0, 1); busy = clamp(c.buildings.n / 260, 0.1, 1); const a = c.ground.range; if (a[Mat.Grass + 1] - a[Mat.Grass] > (a[Mat.Count] - a[0]) * 0.4) green = Math.max(green, 0.6); }
    this.tone = { coast, green, busy };
  }
  mood(_focus: THREE.Vector3) { return { ...this.tone, gulls: this.marine?.calling ?? 0 }; }
  get counts() { return { cars: this.cars.count, people: this.crowd?.count ?? 0, parts: { bridges: this.parts.length > 1, backdrop: !!this.backdrop, stops: !!this.stops, shrines: !!this.shrines, heroes: !!this.heroes, marine: !!this.marine } }; }
  dispose() { this.dead = true; for (const k of [...this.blocks.keys(), ...this.drafts.keys()]) this.removeBlock(k); for (const t of this.turns.splice(0)) t(); this.ways.dispose(); this.cars.dispose(); for (const p of [this.water, ...this.parts.filter((p) => p !== this.water) as { dispose?(): void }[], this.backdrop, this.stops, this.shrines, this.heroes, this.marine, this.crowd]) p?.dispose?.(); this.object.removeFromParent(); }
}
