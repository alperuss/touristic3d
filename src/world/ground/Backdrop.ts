import * as THREE from 'three';
import type { AreaDef, Quality } from '../../contracts';
import { clamp } from '../../core/math';
import { styleOf } from '../../core/style';
import { Frame, keyTile } from '../../geo/frame';
import type { TileSource } from '../../geo/tiles';
import { makeSource, type SourceDef } from '../../geo/worker';
import { detail, forget, forgetOne, forgetPixels } from '../detail';
import type { FrameInfo, WorldPart } from '../layer';
import { CHUNKS, FAR_Z, MAP, patchIndex, type Patch } from './backdrop-geometry';
import { backdropUniforms, houseMaterial, landMaterial, type BackdropUniforms } from './backdrop-material';
import { run } from './client';
import { coverage } from './coverage';
import { lookFor } from './look';

const none = new Float32Array(0);
const REACH: Record<Quality, number> = { low: 15000, medium: 21000, high: 26000, ultra: 32000 }, HOUSES: Record<Quality, number> = { low: 0, medium: 4500, high: 7500, ultra: 10000 };
interface Entry { key: number; patch: Patch | null; land: THREE.Mesh | null; tex: THREE.DataTexture | null; houses: THREE.Mesh[]; rect: { x0: number; z0: number; x1: number; z1: number }; busy: boolean; withHouses: boolean; tries: number; rest: number /* not asked for again before this time */ }

/**
 * The land beyond the loaded blocks out to the horizon: real relief, real coastlines and land cover, towns with coarse houses,
 * the open sea. It follows the focus and leaves out every cell that `GroundLayer` shows in detail.
 */
export class Backdrop implements WorldPart {
  readonly object = new THREE.Group(); quality: Quality = 'high'; readonly uniforms: BackdropUniforms;
  private frame: Frame; private src: TileSource; private patches = new Map<number, Entry>(); private tiles = new Map<string, Promise<ArrayBuffer | null>>(); private index: THREE.BufferAttribute[]; private box: THREE.BufferGeometry; private houseMat: THREE.MeshStandardMaterial;
  private cover = new Uint8Array(65536); private coverTex: THREE.DataTexture; private seen = -1; private clock = 0; private busy = 0; private dead = false; private tall: number;

  constructor(readonly area: AreaDef, source: SourceDef | TileSource) {
    this.object.name = 'backdrop'; this.frame = new Frame(area); this.src = 'kind' in source ? makeSource(source) : source; const style = styleOf(area); this.tall = (style.floors.house + style.floors.street * 2) / 3 * style.floorHeight;
    this.uniforms = backdropUniforms(lookFor(area.country, area.lat0, area.lon0), style, area.lat0); this.index = [1, 2, 4].map((s) => new THREE.BufferAttribute(Uint16Array.from(patchIndex(s)), 1)); this.houseMat = houseMaterial(this.uniforms);
    const t = (this.coverTex = new THREE.DataTexture(this.cover, 256, 256, THREE.RedFormat)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; this.uniforms.uCover.value = t;
    this.box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); const id = this.box.index!, n = this.box.getAttribute('normal'), keep: number[] = []; for (let i = 0; i < id.count; i += 3) if (n.getX(id.getX(i)) + n.getY(id.getX(i)) + n.getZ(id.getX(i)) > 0.5 /* three faces: the shader turns their corner to the eye */) keep.push(id.getX(i), id.getX(i + 1), id.getX(i + 2)); this.box.setIndex(keep);
  }

  update(f: Pick<FrameInfo, 'dt' | 'camera' | 'focus' | 'underground' | 'quality'>): void {
    this.object.visible = !f.underground; this.quality = f.quality; const reach = (this.uniforms.uReach.value = REACH[f.quality]), cam = f.camera.position;
    if (this.seen !== coverage.poll()) { this.seen = coverage.version; this.cover.fill(0); coverage.each((x, y) => { this.cover[(y & 255) * 256 + (x & 255)] = 255; }); this.coverTex.needsUpdate = true; }
    if ((this.clock -= f.dt) <= 0) { this.clock = 0.7; this.plan(f.focus.x, f.focus.z, reach); }
    for (const e of this.patches.values()) {
      if (!e.land) continue; const d = this.dist(e, cam.x, cam.z), up = Math.max(0, cam.y - (e.patch?.hi ?? 0)), q = Math.hypot(d, up) / Math.min(1, detail.k), k = q < (detail.k > 0.5 ? 7000 : 2500) /* small screens: hills a kilometre away may be plainer */ ? 0 : q < 15000 ? 1 : 2; if (e.land.geometry.index !== this.index[k]) e.land.geometry.setIndex(this.index[k]);
      for (const h of e.houses) { const s = h.geometry.boundingSphere!; const D = Math.hypot(e.patch!.cx + s.center.x - cam.x, e.patch!.cz + s.center.z - cam.z, up) - s.radius, R = HOUSES[f.quality]; h.visible = R > 0 /* the low level has none, not even around the eye */ && D < R; if (h.visible) (h.geometry as THREE.InstancedBufferGeometry).instanceCount = Math.ceil((h.userData.n as number) * clamp(1 - ((D - 1800) / (R - 1500)) * 0.75, 0.25, 1)); } // the list starts with the big ones: far off only these are more than a dot
    }
  }
  /** loads everything needed around a point and resolves when it is there (first view, tests) */
  async load(x: number, z: number, reach = REACH[this.quality]): Promise<void> { this.plan(x, z, reach, 99); while (this.busy && !this.dead) { await new Promise((r) => setTimeout(r, 60)); this.plan(x, z, reach, 99); } }
  /** after a lost context: the arrays are gone, so everything is built again */
  renew() { for (const e of this.patches.values()) this.drop(e); this.patches.clear(); this.clock = 0; }
  /** patches still on their way */
  get pending() { return this.busy; }
  dispose() { this.dead = true; for (const e of this.patches.values()) this.drop(e); this.patches.clear(); this.houseMat.dispose(); this.coverTex.dispose(); this.box.dispose(); this.object.removeFromParent(); }

  private dist(e: Entry, x: number, z: number) { const r = e.rect; return Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1)); }
  private plan(x: number, z: number, reach: number, room = 3) {
    for (const k of this.frame.tilesAround(FAR_Z, x, z, reach)) if (!this.patches.has(k)) { const [tx, ty] = keyTile(FAR_Z, k); this.patches.set(k, { key: k, patch: null, land: null, tex: null, houses: [], rect: this.frame.rect(FAR_Z, tx, ty), busy: false, withHouses: false, tries: 0, rest: 0 }); }
    const list = [...this.patches.values()].map((e) => ({ e, d: this.dist(e, x, z) })).sort((a, b) => a.d - b.d), far = HOUSES[this.quality];
    for (const { e, d } of list) if (d > reach + 9000) { this.drop(e); this.patches.delete(e.key); }
      else if (!e.busy && this.busy < room && performance.now() >= e.rest && (!e.land || (!e.withHouses && d < far))) void this.build(e, d < far);
  }
  private tile(kind: 'dem' | 'base', x: number, y: number): Promise<ArrayBuffer | null> {
    const n = 2 ** FAR_Z, X = ((x % n) + n) % n, k = `${kind}${X}/${y}`; if (y < 0 || y >= n) return Promise.resolve(null); let p = this.tiles.get(k);
    if (!p) { p = kind === 'dem' ? this.src.dem(FAR_Z, X, y) : this.src.vector('base', FAR_Z, X, y); this.tiles.set(k, p); p.catch(() => this.tiles.delete(k)); if (this.tiles.size > 90) this.tiles.delete(this.tiles.keys().next().value!); } return p;
  }
  private async build(e: Entry, houses: boolean) {
    e.busy = true; this.busy++; const [x, y] = keyTile(FAR_Z, e.key);
    try {
      const [dem, base] = await Promise.all([Promise.all([[0, 0], [1, 0], [0, 1], [1, 1]].map(([a, b]) => this.tile('dem', x + a, y + b).catch(() => null))), this.tile('base', x, y)]); if (this.dead || this.patches.get(e.key) !== e /* dropped meanwhile, and perhaps asked for again */) return;
      const p = await run('patch', { area: this.area, x, y, dem, base, houses, tall: this.tall }); if (this.dead || this.patches.get(e.key) !== e) return; this.drop(e); this.show(e, p); e.withHouses = houses;
    } catch (err) { e.rest = performance.now() + Math.min(60000, 1500 * 4 ** e.tries++) /* the line may be back later */; if (e.tries === 3) console.warn('far land', e.key, err); } finally { e.busy = false; this.busy--; }
  }
  private show(e: Entry, p: Patch) {
    const [x, y] = keyTile(FAR_Z, e.key), g = new THREE.BufferGeometry(), cell = new THREE.Vector2((x * 32) & 255, (y * 32) & 255); e.patch = p;
    g.setAttribute('position', new THREE.BufferAttribute(p.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(p.normal, 4, true)); g.setAttribute('aUv', new THREE.BufferAttribute(p.uv, 2)); g.setAttribute('aSea', new THREE.BufferAttribute(p.sea, 1, true)); g.setIndex(this.index[2]); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (p.lo + p.hi) / 2, 0), Math.hypot(p.w / 2, p.d / 2, (p.hi - p.lo) / 2 + 90));
    const t = (e.tex = new THREE.DataTexture(p.map, MAP, MAP, THREE.RGBAFormat)); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; forgetPixels(t);
    forget(g, true); e.land = new THREE.Mesh(g, landMaterial(this.uniforms, t, cell)); e.land.position.set(p.cx, 0, p.cz); e.land.name = `far ${e.key}`; e.land.renderOrder = 5; this.object.add(e.land);
    for (let i = 0; i < CHUNKS * CHUNKS; i++) {
      const a = p.chunk[i], n = p.chunk[i + 1] - a; if (!n) continue; const q = new THREE.InstancedBufferGeometry(), H = p.houses, at = new Float32Array(n * 4), size = new Float32Array(n * 4), c = new Float32Array(n * 2), big = (k: number) => H[(a + k) * 8 + 4] * H[(a + k) * 8 + 5] * H[(a + k) * 8 + 3] * (0.25 + H[(a + k) * 8 + 7]), order = Array.from({ length: n }, (_, k) => k), rank = Float32Array.from(order, big); order.sort((p, q) => rank[q] - rank[p]);
      for (let k = 0; k < n; k++) { const o = (a + order[k]) * 8; for (let j = 0; j < 4; j++) { at[k * 4 + j] = H[o + j]; size[k * 4 + j] = H[o + 4 + j]; } c[k * 2] = cell.x + ((H[o] + p.w / 2) / p.w) * 32; c[k * 2 + 1] = cell.y + ((H[o + 2] + p.d / 2) / p.d) * 32; }
      q.setIndex(this.box.index); q.setAttribute('position', this.box.getAttribute('position')); q.setAttribute('normal', this.box.getAttribute('normal')); q.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4)); q.setAttribute('aSize', new THREE.InstancedBufferAttribute(size, 4)); q.setAttribute('aCell', new THREE.InstancedBufferAttribute(c, 2)); q.instanceCount = n;
      for (const k of ['aAt', 'aSize', 'aCell']) forgetOne(q.getAttribute(k)); const w = p.w / CHUNKS, d = p.d / CHUNKS; q.boundingSphere = new THREE.Sphere(new THREE.Vector3((i % CHUNKS + 0.5) * w - p.w / 2, (p.lo + p.hi) / 2, (Math.floor(i / CHUNKS) + 0.5) * d - p.d / 2), Math.hypot(w / 2, d / 2, (p.hi - p.lo) / 2 + 60));
      const m = new THREE.Mesh(q, this.houseMat); m.position.copy(e.land.position); m.visible = false; m.userData.n = n; m.name = 'far houses'; this.object.add(m); e.houses.push(m); for (const k of ['aAt', 'aSize', 'aCell']) forgetOne(q.getAttribute(k));
    }
    e.patch = { ...p, position: none, normal: none, uv: none, sea: none, houses: none, map: none } as never; // the numbers stay, the arrays are the graphics card's now
  }
  private drop(e: Entry) {
    if (e.land) { e.land.geometry.setIndex(null); e.land.geometry.dispose(); (e.land.material as THREE.Material).dispose(); this.object.remove(e.land); e.land = null; } e.tex?.dispose(); e.tex = null;
    for (const h of e.houses) { h.geometry.setIndex(null); h.geometry.deleteAttribute('position'); h.geometry.deleteAttribute('normal'); h.geometry.dispose(); this.object.remove(h); } e.houses = []; e.patch = null;
  }
}
