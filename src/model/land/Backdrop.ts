import * as THREE from 'three';
import { CELL_Z, GRID, type AreaDef, type Quality } from '../../contracts';
import { Frame, keyTile, tileKey, tileX, tileY, wrapX } from '../../geo/frame';
import type { TileSource } from '../../geo/tiles';
import { makeSource, type SourceDef } from '../../geo/worker';
import type { FrameInfo, WorldPart } from '../../world/layer';
import { solid } from '../kit';
import { geometryOf, run } from './client';
import { coverage } from './coverage';
import { NEAR_Z, WIDE_Z, type FarMesh, type FarPlan } from './far';
import { lookOf } from './palette';
import { round, sight, stretched } from './ranges';
import { waterMaterial } from './water-material';

const PLAN: Record<Quality, Pick<FarPlan, 'reach' | 'fine' | 'split' | 'town'>> = { low: { reach: 34000, fine: 900, split: 0.4, town: 0 }, medium: { reach: 45000, fine: 1300, split: 0.36, town: 2500 }, high: { reach: 48000, fine: 1500, split: 0.3, town: 3600 }, ultra: { reach: 48000, fine: 2300, split: 0.17, town: 5500 } };
/** metres the visitor walks before the facets are laid out anew */
const STEP = 700;
let ids = 1;
/**
 * The land beyond the loaded blocks out to the horizon: real relief, real coastlines, towns as a few clay blocks, the open sea.
 * Two draw calls and six to nine requests: four elevation tiles around the visitor, one for the horizon, one or two of the map.
 * It leaves out every cell that `GroundLayer` shows; a new cell takes its place in the same frame, the edges follow a moment later.
 */
export class Backdrop implements WorldPart {
  readonly object = new THREE.Group(); quality: Quality = 'high';
  private id = ids++; private frame: Frame; private src: TileSource; private land = solid(); private sea = waterMaterial(false); private meshes: { land: THREE.Mesh; sea: THREE.Mesh; spans: Map<string, [number, number]>; covered: Set<number>; round: Float32Array; roundSea: Float32Array; seen: [number, number]; seenSea: [number, number] } | null = null;
  private tiles = new Map<string, 'busy' | 'here' | 'none' | number /* not asked for again before this time */>(); private busy = 0; private making = false; private stale = true; private at = { x: NaN, z: NaN, quality: '' }; private seen = -1; private wait = 0; private dead = false; private opened: Promise<void>;

  constructor(readonly area: AreaDef, source: SourceDef | TileSource) { this.object.name = 'backdrop'; this.frame = new Frame(area); this.src = 'kind' in source ? makeSource(source) : source; this.opened = run('farOpen', this.id, area, lookOf(area.country, area.lat0, area.lon0)); }

  update(f: Pick<FrameInfo, 'dt' | 'camera' | 'focus' | 'underground' | 'quality'>): void {
    this.object.visible = !f.underground; this.quality = f.quality; { const m = this.meshes; if (m && !f.underground) { const see = sight(f.camera); m.land.visible = round(m.round, m.seen, see) > 0; m.sea.visible = round(m.roundSea, m.seenSea, see) > 0; } }
    if (this.seen !== coverage.poll()) { this.seen = coverage.version; this.stepBack(); this.stale = true; this.wait = Math.max(this.wait, 0.35); /* cells come in groups */ }
    if ((this.wait -= f.dt) > 0) return; this.plan(f.focus.x, f.focus.z);
  }
  /** loads what is needed around a point and resolves when it is there (first view, tests); the colours of the map may follow later */
  async load(x: number, z: number, _reach?: number): Promise<void> { this.plan(x, z); while ((this.busy || this.making || !this.meshes) && !this.dead) { await new Promise((r) => setTimeout(r, 40)); this.plan(x, z); if (!this.meshes && !this.busy && !this.making && ![...this.tiles.values()].includes('here')) return; } }
  /** after a lost context: the arrays are gone, so everything is built again */
  renew() { this.drop(); this.stale = true; this.wait = 0; }
  /** requests still on their way */
  get pending() { return this.busy + (this.making ? 1 : 0); }
  dispose() { this.dead = true; this.drop(); this.land.dispose(); this.sea.dispose(); void run('farClose', this.id); this.object.removeFromParent(); }

  private plan(x: number, z: number) {
    const u = tileX(this.frame.lon(x), NEAR_Z), v = tileY(this.frame.lat(z), NEAR_Z), a = Math.floor(u), b = Math.floor(v), i = u - a < 0.5 ? -1 : 1, j = v - b < 0.5 ? -1 : 1; // the four tiles whose common corner is nearest reach at least half a tile in every direction
    for (const [p, q] of [[0, 0], [i, 0], [0, j], [i, j]]) this.fetch('dem', NEAR_Z, a + p, b + q); const U = tileX(this.frame.lon(x), WIDE_Z), V = tileY(this.frame.lat(z), WIDE_Z); this.fetch('dem', WIDE_Z, Math.floor(U), Math.floor(V));
    this.fetch('base', NEAR_Z, a, b); // the first picture does not wait for it, but the towns should follow at once
    if (this.meshes) { // everything below only sharpens what is there already
      for (const [w, A, B] of [[U, 1, 0], [V, 0, 1]] as const) { const t = w - Math.floor(w), d = t < 0.12 ? -1 : t > 0.88 ? 1 : 0; if (d) this.fetch('dem', WIDE_Z, Math.floor(U) + A * d, Math.floor(V) + B * d); }
      for (const [t, A, B] of [[u - a, 1, 0], [v - b, 0, 1]] as const) { const d = t < 0.17 ? -1 : t > 0.83 ? 1 : 0; if (d) this.fetch('base', NEAR_Z, a + A * d, b + B * d); } // five kilometres to the next tile of the map
    }
    if (Math.hypot(x - this.at.x, z - this.at.z) > STEP || Number.isNaN(this.at.x) || this.at.quality !== this.quality) this.stale = true;
    if (this.stale && !this.making && (this.meshes || !this.busy)) void this.make(x, z);
  }
  private fetch(kind: 'dem' | 'base', z: number, x: number, y: number) {
    const k = `${kind}/${z}/${x}/${y}`, s = this.tiles.get(k); if (y < 0 || y >= 2 ** z || s === 'busy' || s === 'here' || s === 'none' || (typeof s === 'number' && performance.now() < s)) return; this.tiles.set(k, 'busy'); const first = kind === 'dem' && !this.meshes; if (first) this.busy++;
    void (async () => { try { const X = wrapX(x, z), b = kind === 'dem' ? await this.src.dem(z, X, y) : await this.src.vector('base', z, X, y); await this.opened; if (this.dead) return; if (!b) { this.tiles.set(k, 'none'); return; } if (kind === 'dem') await run('farDem', this.id, z, x, y, b); else await run('farCover', this.id, x, y, b); this.tiles.set(k, 'here'); this.stale = true; } catch { this.tiles.set(k, performance.now() + 15000); /* the line may be back later */ } finally { if (first) this.busy--; } })();
  }
  private async make(x: number, z: number) {
    this.making = true; this.stale = false; this.at = { x, z, quality: this.quality }; const keys = coverage.keys(), set = new Set(keys), rim: number[] = [], n = GRID + 1; for (const k of keys) { const [a, b] = keyTile(CELL_Z, k); if ([[0, -1], [0, 1], [-1, 0], [1, 0]].some(([i, j]) => !set.has(tileKey(CELL_Z, wrapX(a + i, CELL_Z), b + j)))) rim.push(k); }
    const rims = new Float32Array(rim.length * 4 * n); rim.forEach((k, i) => { const h = coverage.heights(k); if (h) for (let e = 0, o = i * 4 * n; e < n; e++) { rims[o + e] = h[e]; rims[o + n + e] = h[(n - 1) * n + e]; rims[o + 2 * n + e] = h[e * n]; rims[o + 3 * n + e] = h[e * n + n - 1]; } });
    try { const d = await run('farMesh', this.id, { x, z, ...PLAN[this.quality], covered: Float64Array.from(keys), rim: Float64Array.from(rim), rims }); if (this.dead || !d) return; this.show(d, set); } catch (e) { console.warn('far land', e); } finally { this.making = false; this.wait = 0.9; }
  }
  private show(d: FarMesh, covered: Set<number>) {
    this.drop(); const land = new THREE.Mesh(geometryOf(d.land, true), this.land), g = new THREE.BufferGeometry(); land.name = 'far land'; land.receiveShadow = false; land.renderOrder = 3; g.setAttribute('position', new THREE.BufferAttribute(d.sea.position, 3)); g.setAttribute('aBand', new THREE.BufferAttribute(new Uint8Array((d.sea.position.length / 3) * 4), 4, true)); g.setIndex(new THREE.BufferAttribute(d.sea.index, 1)); g.computeBoundingSphere();
    const sea = new THREE.Mesh(g, this.sea), spans = new Map<string, [number, number]>(); sea.name = 'far sea'; sea.renderOrder = 4; for (let i = 0; i < d.spans.length; i += 5) spans.set(`${d.spans[i]}/${wrapX(d.spans[i + 1], d.spans[i])}/${d.spans[i + 2]}`, [d.spans[i + 3], d.spans[i + 4]]); this.meshes = { land, sea, spans, covered, round: d.round, roundSea: d.roundSea, seen: [0, d.land.index.length / 2], seenSea: [0, d.sea.index.length / 2] }; stretched(land, this.meshes.seen); stretched(sea, this.meshes.seenSea); this.object.add(land, sea); this.stepBack();
  }
  /** squares that a new cell of the city covers disappear at once */
  private stepBack() {
    const m = this.meshes; if (!m) return; const p = m.land.geometry.attributes.position as THREE.BufferAttribute; for (const k of coverage.keys()) { if (m.covered.has(k)) continue; m.covered.add(k); const [x, y] = keyTile(CELL_Z, k); for (let z = CELL_Z; z > 7; z--) { const s = m.spans.get(`${z}/${x >> (CELL_Z - z)}/${y >> (CELL_Z - z)}`); if (!s) continue; if (z >= CELL_Z - 2 && s[1]) { (p.array as Float32Array).fill(0, s[0] * 3, (s[0] + s[1]) * 3); p.addUpdateRange(s[0] * 3, s[1] * 3); p.needsUpdate = true; s[1] = 0; } break; } }
  }
  private drop() { if (!this.meshes) return; for (const m of [this.meshes.land, this.meshes.sea]) { m.geometry.dispose(); this.object.remove(m); } this.meshes = null; }
}
