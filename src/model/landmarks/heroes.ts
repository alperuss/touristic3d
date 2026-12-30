/**
 * Landmarks everybody knows, in the look of the model (all of them in the public domain for a century at least).
 *   const heroes = new Heroes(frame, quality); scene.add(heroes.object);
 *   heroes.hides(x, z)      is a data building with this centre replaced by a model? Synchronous, valid from the start
 *   heroes.update(focus)    once per frame: loads what is in sight, swaps near and far models
 */
import * as THREE from 'three';
import type { Quality } from '../../contracts';
import type { Frame } from '../../geo/frame';
import { type HeroId, inHero, type Placed, placeHeroes } from '../../world/landmarks/hero/table';
import { LINES, type Solid, solid, toGeometry } from '../kit';
import { build } from './client';

export { HEROES, levelGround, placeHeroes, type Hero, type HeroId } from '../../world/landmarks/hero/table';

let shared: Solid | null = null;
/** the material of all landmarks: firmer pencil lines than the houses around, and more windows with light */
export function stone(): Solid { if (!shared) { shared = solid({ uniforms: { uLines: { get value() { return LINES.value * 1.45; } } } }); shared.uniforms2.uLit.value = 0.8; shared.name = 'landmarks'; } return shared; }

/** metres from the edge of the building; beyond the second one it is gone. At most FINE detailed models at once */
const RANGE: Record<Quality, [near: number, far: number]> = { low: [220, 5000], medium: [380, 8000], high: [600, 12000], ultra: [800, 18000] }, FINE = 3;
interface Slot { p: Placed; lods: [near: THREE.Mesh | null, far: THREE.Mesh | null]; busy: boolean; failed: boolean; r: number; d: number }

export class Heroes {
  readonly object = new THREE.Group(); private slots: Slot[]; private quality: Quality; private dead = false;
  constructor(frame: Frame, quality: Quality) { this.object.name = 'heroes'; this.quality = quality; this.slots = placeHeroes(frame).map((p) => ({ p, lods: [null, null], busy: false, failed: false, r: p.hero.radius + p.hero.height * 0.5, d: Infinity })); }
  setQuality(q: Quality) { this.quality = q; }
  get ids(): HeroId[] { return this.slots.map((s) => s.p.hero.id); }
  hides(x: number, z: number): boolean { return this.slots.some((s) => inHero(s.p, x, z)); }
  /** puts the heroes on the terrain as it is instead of the table's elevation; not needed when the terrain went through levelGround */
  settle(ground: (x: number, z: number) => number | null) { for (const s of this.slots) { const y = Number.isNaN(s.p.hero.elev) ? null : ground(s.p.x, s.p.z); if (y === null || !Number.isFinite(y)) continue; s.p.y = y; for (const m of s.lods) if (m) { m.position.y = y; m.updateMatrix(); } } }
  /** @param high metres the camera stands above the focus: from far up the simple model does */
  update(focus: THREE.Vector3, high = 0) {
    const [near, far] = RANGE[this.quality]; let fine = 0; for (const s of this.slots) s.d = Math.hypot(Math.max(0, Math.hypot(focus.x - s.p.x, focus.z - s.p.z) - s.r), Math.max(0, high - s.p.hero.height)) - (s.lods[0] ? 40 : 0); this.slots.sort((a, b) => a.d - b.d);
    for (const s of this.slots) {
      if (s.d > far * 1.1) { this.free(s, 0); this.free(s, 1); continue; } const close = s.d < near && fine < FINE; if (close) fine++;
      if (close && !s.lods[0]) void this.load(s, 0); else if (!close && !s.lods[1] && s.d < far) void this.load(s, 1); if (!close && s.lods[1]) this.free(s, 0); // the far model comes first, then the near one goes
      if (s.lods[1]) s.lods[1].visible = !s.lods[0];
    }
  }
  get counts() { return this.slots.map((s) => `${s.p.hero.id}:${s.lods[0] ? 'near' : s.lods[1] ? 'far' : '-'}`); }
  dispose() { this.dead = true; for (const s of this.slots) { this.free(s, 0); this.free(s, 1); } this.object.removeFromParent(); }
  private async load(s: Slot, lod: 0 | 1) {
    if (s.busy || s.failed) return; s.busy = true; const o = await build({ t: 'hero', id: s.p.hero.id, lod }); s.busy = false; if (this.dead || s.lods[lod]) return; if (!o.a) { s.failed = true; return; }
    const m = new THREE.Mesh(toGeometry(o.a), stone()); m.castShadow = m.receiveShadow = true; m.name = `hero:${s.p.hero.id}:${lod}`; m.position.set(s.p.x, s.p.y, s.p.z); m.rotation.y = -s.p.heading; m.matrixAutoUpdate = false; m.updateMatrix(); s.lods[lod] = m; this.object.add(m);
  }
  private free(s: Slot, lod: 0 | 1) { const m = s.lods[lod]; if (!m) return; this.object.remove(m); m.geometry.dispose(); s.lods[lod] = null; }
}
