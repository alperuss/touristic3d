import * as THREE from 'three';
import { BLOCK_Z, CELL_Z, GRID, type AreaDef, type Quality } from '../../contracts';
import { Frame, keyTile, tileKey, tileX, tileY, wrapX } from '../../geo/frame';
import type { TileSource } from '../../geo/tiles';
import type { SourceDef } from '../../geo/worker';
import type { FrameInfo, WorldPart } from '../../world/layer';
import { MAP, solid } from '../kit';
import { geometryOf, run } from './client';
import { coverage } from './coverage';
import type { FarMesh, FarPlan } from './far';
import { lookOf } from './palette';
import { SPREAD } from './print';
import { round, sight, stretched } from './ranges';
import { waterMaterial } from './water-material';
import { AROUND, MOST, NEAR_Z, tilesFor, WIDE_Z, type TileKind, type WorldTile } from './wave';

const PLAN: Record<Quality, Pick<FarPlan, 'reach' | 'fine' | 'split' | 'town'>> = { low: { reach: 34000, fine: 900, split: 0.4, town: 0 }, medium: { reach: 45000, fine: 1300, split: 0.36, town: 2500 }, high: { reach: 48000, fine: 1500, split: 0.3, town: 3600 }, ultra: { reach: 48000, fine: 2300, split: 0.17, town: 5500 } };
/** metres the visitor walks before the facets are laid out anew */
const STEP = 700;
let ids = 1;
/** the tiles of the first picture of a place, before anybody has opened it */
export const fetchAhead = (source: SourceDef, tiles: WorldTile[]) => run('farAhead', source, tiles);
/** m of the grid beyond the ends of the trip (`gridFor`) whose bridges are not worth a wait */
const ROOM = 2250;
/** ms after which the picture opens without what is still missing: a server that is silent must not keep the city back */
const PATIENCE = 9000;
/** where printed cells go that the city has replaced: behind the far plane, all corners in one point */
const AWAY = -9e6;
/** x: size of a pixel at one metre from the camera */
const LENS = { value: new THREE.Vector2(0.001, 0) };
/** middle and reach of the overview: towards its end the roads get thinner and paler, or they would stop as if they were cut off */
const SPOT = { value: new THREE.Vector3(0, 0, 1e6) };
// Pushed towards the camera along the line of sight, so that it stands in the same place of the picture but in front of the coarse facets it is printed on.
const PRINT = /* glsl */`
  { vec3 wp = ( modelMatrix * vec4( position, 1.0 ) ).xyz; float wd = distance( cameraPosition, wp ), px = wd * uLens.x, end = smoothstep( 0.62, 0.98, distance( wp.xz, uSpot.xy ) / uSpot.z );
    vColor.rgb = mix( vColor.rgb, uPaper[ 7 ], end ); transformed.xz += normal.xz * ${SPREAD.toFixed(1)} * ( max( aE.x, aE.y * px ) + aE.z * px ) * ( 1.0 - 0.8 * end ); vec3 to = cameraPosition - ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
    transformed += to * min( 0.4, 14.0 / wd + 0.022 + aE.w * 0.0012 ); vE = vec4( 99.0 ); }`;
/**
 * The land beyond the loaded blocks out to the horizon: real relief, real coastlines, towns as a few clay blocks, the open sea.
 * On it the map of the city: main roads, railways, woods (print.ts), wherever the real streets are not there yet.
 * Three draw calls and a dozen requests, in two waves (wave.ts): hills, water and the middle of the roads, which the first picture waits for; then the rest of the roads, four elevation tiles around the visitor and the land out to the horizon.
 * It leaves out every cell that `GroundLayer` shows; a new cell takes its place in the same frame, the edges follow a moment later.
 */
export class Backdrop implements WorldPart {
  readonly object = new THREE.Group(); quality: Quality = 'high';
  private id = ids++; private frame: Frame; private src: SourceDef | TileSource; private land = solid(); private sea = waterMaterial(false); private meshes: { land: THREE.Mesh; sea: THREE.Mesh; spans: Map<string, [number, number]>; covered: Set<number>; round: Float32Array; roundSea: Float32Array; seen: [number, number]; seenSea: [number, number]; of: object } | null = null;
  private tiles = new Map<string, 'busy' | 'here' | 'none' | number /* not asked for again before this time */>(); private making = false; private stale = true; private at = { x: NaN, z: NaN, quality: '' }; private seen = -1; private wait = 0; private dead = false; private opened: Promise<void>;

  private ink = solid({ key: 'print', uniforms: { uLens: LENS, uSpot: SPOT }, pars: 'uniform vec2 uLens; uniform vec3 uSpot;', normal: 'objectNormal = vec3( 0.0, 1.0, 0.0 );', vertex: PRINT, glow: 'if ( vPart < 0.5 ) totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.8, 0.5 ) * gEnv.y * 0.3;' });
  private sheet: { mesh: THREE.Mesh; cells: Float64Array; whole: Float32Array; gone: Uint8Array; of: object /* the spot it was made for */ } | null = null; private printing = false; private blot = true; private check = 0; private wish: { x: number; z: number; r: number } | null = null; private spot = { x: NaN, z: NaN, r: AROUND }; /** what the picture of the spot must not be drawn without; its roads, the middle ones first */ private first: string[] = []; private roads: string[] = []; private since = 0;
  /** the real streets of a block are drawn already: the printed ones leave it */ streets: (block: number) => boolean = () => false;

  constructor(readonly area: AreaDef, source: SourceDef | TileSource) { this.object.name = 'backdrop'; this.frame = new Frame(area); this.src = source; this.opened = run('farOpen', this.id, area, lookOf(area.country, area.lat0, area.lon0)); }

  update(f: Pick<FrameInfo, 'dt' | 'camera' | 'focus' | 'underground' | 'quality'>): void {
    this.object.visible = !f.underground; this.quality = f.quality; { const m = this.meshes; if (m && !f.underground) { const see = sight(f.camera); m.land.visible = round(m.round, m.seen, see) > 0; m.sea.visible = round(m.roundSea, m.seenSea, see) > 0; } }
    if (this.seen !== coverage.poll()) { this.seen = coverage.version; this.stepBack(); this.stale = true; this.wait = Math.max(this.wait, 0.35); /* cells come in groups */ }
    this.printed(f); if ((this.wait -= f.dt) > 0) return; this.plan(f.focus.x, f.focus.z);
  }
  /** loads what is needed around a point and resolves when it is there (first view, tests); the colours of the map may follow later */
  async load(x: number, z: number, _reach?: number): Promise<void> { this.plan(x, z); while ((this.waits || this.making || !this.meshes) && !this.dead) { await new Promise((r) => setTimeout(r, 40)); this.plan(x, z); if (!this.meshes && !this.waits && !this.making && ![...this.tiles.values()].includes('here')) return; } }
  /** the overview is wanted at once: resolves when it can be drawn with its water, with false when the map does not come */
  async chart(x: number, z: number): Promise<boolean> { for (; !this.dead; await new Promise((r) => setTimeout(r, 25))) { this.plan(x, z); if (this.sheet && this.sheet.of === this.spot && this.meshes?.of === this.spot) return true; if (this.roads.length && this.roads.every((k) => this.gone(k))) return false; } return false; }
  /** the part of the world that the visitor will see at once (a whole trip); null = what lies around him */
  survey(w: { x: number; z: number; r: number } | null): void { this.wish = w; this.wait = 0; }
  /** Land, water and bridges around a trip, for the search (routing/shores.ts). Waits for the map of the place; null = it does not come */
  async shores(g: { x0: number; z0: number; step: number; n: number; m: number }): Promise<Uint8Array | null> {
    const c = { x: g.x0 + (g.n * g.step) / 2, z: g.z0 + (g.m * g.step) / 2, r: (Math.max(g.n, g.m) * g.step) / 2 }, w = (g.n * g.step) / 2, d = (g.m * g.step) / 2, s = this.spot, own = Math.hypot(c.x - s.x, c.z - s.z) + c.r < s.r + 2500 /* the edge of the grid is only room to walk around the ends */, t0 = performance.now(), T = tilesFor(this.frame, own ? s : c), hit = ([k, z, x, y]: WorldTile) => { const q = this.frame.rect(z, x, y), e = k === 'roads' ? ROOM : 600; return Math.max(q.x0 - c.x, c.x - q.x1) < w - e && Math.max(q.z0 - c.z, c.z - q.z1) < d - e; }, list = [...T.first, ...T.then].filter((t) => t[0] !== 'dem' && hit(t)).map((t) => { this.fetch(...t); return t.join('/'); });
    while (!this.dead && list.some((k) => this.tiles.get(k) === 'busy') && performance.now() - t0 < PATIENCE) await new Promise((r) => setTimeout(r, 25)); return this.dead ? null : run('farShores', this.id, g.x0, g.z0, g.step, g.n, g.m);
  }
  private gone(k: string) { const v = this.tiles.get(k); return v === 'none' || typeof v === 'number'; }
  /** something that the first picture must show is still on its way */
  private get waits() { return performance.now() - this.since < PATIENCE && this.first.some((k) => this.tiles.get(k) === 'busy'); }
  /** once per frame: which printed cells the city has replaced */
  private printed(f: Pick<FrameInfo, 'dt' | 'camera' | 'underground'>) {
    const s = this.sheet; if (!s) return; s.mesh.visible = !f.underground && MAP.value > 0.03; if (!s.mesh.visible) return; const c = f.camera as THREE.PerspectiveCamera; LENS.value.x = (2 * Math.tan((c.fov * Math.PI) / 360)) / Math.max(300, globalThis.innerHeight ?? 800);
    if ((this.check -= f.dt) > 0) return; this.check = 0.3; const a = s.mesh.geometry.attributes.position as THREE.BufferAttribute, p = a.array as Float32Array, D = CELL_Z - BLOCK_Z; let any = false;
    for (let i = 0; i < s.gone.length; i++) { const k = s.cells[i * 5], [x, y] = keyTile(CELL_Z, k), own = this.streets(tileKey(BLOCK_Z, x >> D, y >> D)), g = (coverage.has(k) ? 1 : 0) | (own ? 2 : 0), was = s.gone[i]; if (g === was) continue; s.gone[i] = g; for (const b of [0, 1]) if ((g ^ was) & (1 << b)) { const o = s.cells[i * 5 + 1 + b * 2] * 3, n = s.cells[i * 5 + 2 + b * 2] * 3; if (!n) continue; if (g & (1 << b)) p.fill(AWAY, o, o + n); else p.set(s.whole.subarray(o, o + n), o); a.addUpdateRange(o, n); any = true; } }
    if (any) a.needsUpdate = true;
  }
  private async print() {
    this.printing = true; this.blot = false; const of = this.spot, { x, z, r } = of, box = { x0: x - r, z0: z - r, x1: x + r, z1: z + r }, Z = +this.roads[0].split('/')[1];
    try {
      const d = await run('farPrint', this.id, box, Z); if (this.dead || !d) return; const old = this.sheet, g = geometryOf(d, true); g.setAttribute('aE', new THREE.BufferAttribute(d.wide, 4)); /* whole floats: half ones are read wrongly by some drivers when a shader calculates with them */ const mesh = new THREE.Mesh(g, this.ink); mesh.name = 'overview'; mesh.renderOrder = 5; mesh.frustumCulled = false; mesh.visible = false; mesh.matrixAutoUpdate = false;
      this.sheet = { mesh, cells: d.cells, whole: d.whole, gone: new Uint8Array(d.cells.length / 5), of }; this.check = 0; SPOT.value.set(x, z, r); this.object.add(mesh); if (old) { old.mesh.geometry.dispose(); this.object.remove(old.mesh); }
    } catch (e) { console.warn('overview', e); } finally { this.printing = false; }
  }
  /** after a lost context: the arrays are gone, so everything is built again */
  renew() { this.drop(); if (this.sheet) { this.sheet.mesh.geometry.dispose(); this.object.remove(this.sheet.mesh); this.sheet = null; this.blot = true; } this.stale = true; this.wait = 0; }
  /** requests still on their way */
  get pending() { return this.first.filter((k) => this.tiles.get(k) === 'busy').length + (this.making ? 1 : 0); }
  dispose() { this.dead = true; this.drop(); this.sheet?.mesh.geometry.dispose(); this.ink.dispose(); this.land.dispose(); this.sea.dispose(); void run('farClose', this.id); this.object.removeFromParent(); }

  private plan(x: number, z: number) {
    // the overview: of the trip that is shown, or of what lies around. A trip that lies inside the part that is there already needs no other one
    const w = this.wish ?? { x, z, r: AROUND }, r = Math.min(MOST, w.r), o = this.spot, d = Math.hypot(w.x - o.x, w.z - o.z), stays = this.wish ? (d < 60 && Math.abs(r - o.r) < 60) || (d + r < o.r * 1.06 && r > o.r * 0.5) : d < 1500 && Math.abs(r - o.r) < 60;
    if (!stays) { this.spot = { x: w.x, z: w.z, r }; this.blot = this.stale = true; this.since = performance.now(); }
    const T = tilesFor(this.frame, this.spot), name = (t: readonly unknown[]) => t.join('/'); this.first = T.first.filter(([k]) => k !== 'roads').map(name); this.roads = [...T.first, ...T.then].filter(([k]) => k === 'roads').map(name); for (const t of T.first) this.fetch(...t); for (const t of T.then) this.fetch(...t, true);
    const u = tileX(this.frame.lon(x), NEAR_Z), v = tileY(this.frame.lat(z), NEAR_Z), a = Math.floor(u), b = Math.floor(v), i = u - a < 0.5 ? -1 : 1, j = v - b < 0.5 ? -1 : 1; // the four tiles whose common corner is nearest reach at least half a tile in every direction
    for (const [p, q] of [[0, 0], [i, 0], [0, j], [i, j]]) this.fetch('dem', NEAR_Z, a + p, b + q, true); const U = tileX(this.frame.lon(x), WIDE_Z), V = tileY(this.frame.lat(z), WIDE_Z); this.fetch('dem', WIDE_Z, Math.floor(U), Math.floor(V)); this.fetch('base', NEAR_Z, a, b, true);
    if (this.blot && !this.printing && this.meshes && !this.waits && this.roads.some((k) => this.tiles.get(k) === 'here') && (this.sheet?.of !== this.spot || !this.roads.some((k) => this.tiles.get(k) === 'busy'))) void this.print();
    if (this.meshes && this.sheet) { // everything below only sharpens what is there already
      for (const [w, A, B] of [[U, 1, 0], [V, 0, 1]] as const) { const t = w - Math.floor(w), d = t < 0.12 ? -1 : t > 0.88 ? 1 : 0; if (d) this.fetch('dem', WIDE_Z, Math.floor(U) + A * d, Math.floor(V) + B * d); }
      for (const [t, A, B] of [[u - a, 1, 0], [v - b, 0, 1]] as const) { const d = t < 0.17 ? -1 : t > 0.83 ? 1 : 0; if (d) this.fetch('base', NEAR_Z, a + A * d, b + B * d); } // five kilometres to the next tile of the map
    }
    if (Math.hypot(x - this.at.x, z - this.at.z) > (this.wish ? STEP * 2 : STEP) || Number.isNaN(this.at.x) || this.at.quality !== `${this.quality}${MAP.value > 0.5}`) this.stale = true;
    if (this.stale && !this.making && !this.waits && (this.meshes || this.first.some((k) => this.tiles.get(k) === 'here'))) void this.make(x, z);
  }
  /** what lies farther off, and the rest of the roads, leave the line to the first picture */
  private async after(road: boolean) { for (const t = performance.now(), open = () => !!this.sheet || (!!this.meshes && this.roads.every((k) => this.gone(k))); !this.dead && (this.quiet && !road ? performance.now() - t < 3 * PATIENCE : !open() && performance.now() - t < PATIENCE); ) await new Promise((r) => setTimeout(r, 30)); }
  /** a way is being looked for: its streets have the line for themselves */ quiet = false;
  private fetch(kind: TileKind, z: number, x: number, y: number, later = false) {
    const k = `${kind}/${z}/${x}/${y}`, s = this.tiles.get(k); if (y < 0 || y >= 2 ** z || s === 'busy' || s === 'here' || s === 'none' || (typeof s === 'number' && performance.now() < s)) return; this.tiles.set(k, 'busy');
    void (async () => { try {
      const X = wrapX(x, z), src = this.src; await this.opened; if (later) await this.after(kind === 'roads'); if (this.dead) return; let here = true;
      if ('kind' in src) here = await run('farTile', this.id, src, kind, z, X, x, y); else { const b = kind === 'dem' ? await src.dem(z, X, y) : await src.vector(kind === 'base' ? 'base' : 'transportation', z, X, y); if (this.dead) return; if (!b) here = false; else if (kind === 'dem') await run('farDem', this.id, z, x, y, b); else if (kind === 'base') await run('farCover', this.id, z, x, y, b); else await run('farRoads', this.id, z, x, y, b); }
      this.tiles.set(k, here ? 'here' : 'none'); if (!here) return; if (kind !== 'roads') this.stale = true; if (kind !== 'dem') this.blot = true; if (!this.sheet) this.wait = 0;
    } catch { this.tiles.set(k, performance.now() + 15000); /* the line may be back later */ } })();
  }
  private async make(x: number, z: number) {
    const of = this.spot; this.making = true; this.stale = false; this.at = { x, z, quality: `${this.quality}${MAP.value > 0.5}` }; const keys = coverage.keys(), set = new Set(keys), rim: number[] = [], n = GRID + 1; for (const k of keys) { const [a, b] = keyTile(CELL_Z, k); if ([[0, -1], [0, 1], [-1, 0], [1, 0]].some(([i, j]) => !set.has(tileKey(CELL_Z, wrapX(a + i, CELL_Z), b + j)))) rim.push(k); }
    const rims = new Float32Array(rim.length * 4 * n); rim.forEach((k, i) => { const h = coverage.heights(k); if (h) for (let e = 0, o = i * 4 * n; e < n; e++) { rims[o + e] = h[e]; rims[o + n + e] = h[(n - 1) * n + e]; rims[o + 2 * n + e] = h[e * n]; rims[o + 3 * n + e] = h[e * n + n - 1]; } });
    try { const d = await run('farMesh', this.id, { x, z, ...PLAN[this.quality], ...(MAP.value > 0.5 ? { town: 0 } /* a map needs no houses that nobody lives in */ : {}), covered: Float64Array.from(keys), rim: Float64Array.from(rim), rims, ...(MAP.value > 0.5 || !this.meshes ? { map: of } : {}) }); if (this.dead || !d) return; this.show(d, set, of); } catch (e) { console.warn('far land', e); } finally { this.making = false; this.wait = this.sheet?.of === this.spot ? 0.9 : 0; }
  }
  private show(d: FarMesh, covered: Set<number>, of: object) {
    this.drop(); const land = new THREE.Mesh(geometryOf(d.land, true), this.land), g = new THREE.BufferGeometry(); land.name = 'far land'; land.receiveShadow = false; land.renderOrder = 3; g.setAttribute('position', new THREE.BufferAttribute(d.sea.position, 3)); g.setAttribute('aBand', new THREE.BufferAttribute(new Uint8Array((d.sea.position.length / 3) * 4), 4, true)); g.setIndex(new THREE.BufferAttribute(d.sea.index, 1)); g.computeBoundingSphere();
    const sea = new THREE.Mesh(g, this.sea), spans = new Map<string, [number, number]>(); sea.name = 'far sea'; sea.renderOrder = 4; for (let i = 0; i < d.spans.length; i += 5) spans.set(`${d.spans[i]}/${wrapX(d.spans[i + 1], d.spans[i])}/${d.spans[i + 2]}`, [d.spans[i + 3], d.spans[i + 4]]); this.meshes = { land, sea, spans, covered, round: d.round, roundSea: d.roundSea, seen: [0, d.land.index.length / 2], seenSea: [0, d.sea.index.length / 2], of }; stretched(land, this.meshes.seen); stretched(sea, this.meshes.seenSea); this.object.add(land, sea); this.stepBack();
  }
  /** squares that a new cell of the city covers disappear at once */
  private stepBack() {
    const m = this.meshes; if (!m) return; const p = m.land.geometry.attributes.position as THREE.BufferAttribute; for (const k of coverage.keys()) { if (m.covered.has(k)) continue; m.covered.add(k); const [x, y] = keyTile(CELL_Z, k); for (let z = CELL_Z; z > 7; z--) { const s = m.spans.get(`${z}/${x >> (CELL_Z - z)}/${y >> (CELL_Z - z)}`); if (!s) continue; if (z >= CELL_Z - 2 && s[1]) { (p.array as Float32Array).fill(0, s[0] * 3, (s[0] + s[1]) * 3); p.addUpdateRange(s[0] * 3, s[1] * 3); p.needsUpdate = true; s[1] = 0; } break; } }
  }
  private drop() { if (!this.meshes) return; for (const m of [this.meshes.land, this.meshes.sea]) { m.geometry.dispose(); this.object.remove(m); } this.meshes = null; }
}
