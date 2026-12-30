/**
 * Landmarks everybody knows, modelled after the real building (all of them in the public domain for a century at least).
 *   const heroes = new Heroes(frame, quality); scene.add(heroes.object);
 *   heroes.hides(x, z)      is a data building with this centre replaced by a model? Synchronous, valid from the start
 *   heroes.update(focus)    once per frame: loads what is in sight, swaps near and far models
 */
import * as THREE from 'three';
import type { Quality } from '../../contracts';
import type { Frame } from '../../geo/frame';
import { HEROES, type Hero, type HeroId, inHero, type Placed, placeHeroes } from './hero/table';
import { MAKE, buildHero } from './hero/models';
import { build } from './client';
import { toGeometry } from './shrines/kit';
import { shrineMaterial } from './shrines/mat';

export { HEROES, levelGround, placeHeroes, type Hero, type HeroId } from './hero/table';

export const heroIds = () => HEROES.filter((h) => MAKE[h.id]).map((h) => h.id);
/** Model with its origin on the ground in the middle of the building, front towards -z. One draw call. */
export function createHero(id: HeroId, lod: 0 | 1): THREE.Group {
  const g = new THREE.Group(), b = buildHero(id, lod); if (b) { const m = new THREE.Mesh(toGeometry(b.data()), shrineMaterial()); m.castShadow = m.receiveShadow = true; m.name = `hero:${id}:${lod}`; g.add(m); } return g;
}

const RANGE: Record<Quality, [near: number, far: number]> = { low: [160, 6000], medium: [330, 9000], high: [650, 14000], ultra: [1000, 20000] };
interface Slot { p: Placed; lods: [near: THREE.Mesh | null, far: THREE.Mesh | null]; busy: boolean; failed: boolean; r: number }

export class Heroes {
  readonly object = new THREE.Group(); private slots: Slot[]; private all: Placed[]; private quality: Quality; private dead = false;
  constructor(frame: Frame, quality: Quality) { this.object.name = 'heroes'; this.quality = quality; this.all = placeHeroes(frame).filter((p) => MAKE[p.hero.id]); this.slots = this.all.map((p) => ({ p, lods: [null, null], busy: false, failed: false, r: p.hero.radius + p.hero.height * 0.5 })); }
  setQuality(q: Quality) { this.quality = q; }
  get ids(): HeroId[] { return this.all.map((p) => p.hero.id); }
  hides(x: number, z: number): boolean { return this.all.some((p) => inHero(p, x, z)); }
  /** puts the heroes on the terrain as it is instead of the table's elevation; not needed when the terrain went through levelGround */
  settle(ground: (x: number, z: number) => number | null) { for (const s of this.slots) { const y = Number.isNaN(s.p.hero.elev) ? null : ground(s.p.x, s.p.z); if (y === null || !Number.isFinite(y)) continue; s.p.y = y; for (const m of s.lods) if (m) { m.position.y = y; m.updateMatrix(); } } }
  update(focus: THREE.Vector3) {
    const [near, far] = RANGE[this.quality];
    for (const s of this.slots) {
      const d = Math.hypot(focus.x - s.p.x, focus.z - s.p.z) - s.r; if (d > far * 1.1) { this.free(s, 0); this.free(s, 1); continue; }
      if (!s.lods[1] && d < far) void this.load(s, 1); else if (!s.lods[0] && d < near) void this.load(s, 0); if (s.lods[0] && d > near * 1.25 + 60) this.free(s, 0);
      if (s.lods[1]) s.lods[1].visible = !s.lods[0];
    }
  }
  get counts() { return this.slots.map((s) => `${s.p.hero.id}:${s.lods[0] ? 'near' : s.lods[1] ? 'far' : '-'}`); }
  dispose() { this.dead = true; for (const s of this.slots) { this.free(s, 0); this.free(s, 1); } this.object.removeFromParent(); }
  private async load(s: Slot, lod: 0 | 1) {
    if (s.busy || s.failed) return; s.busy = true; const o = await build({ t: 'hero', id: s.p.hero.id, lod }); s.busy = false; if (this.dead || s.lods[lod]) return; if (!o.d) { s.failed = true; return; }
    const m = new THREE.Mesh(toGeometry(o.d), shrineMaterial()); m.castShadow = m.receiveShadow = true; m.name = `hero:${s.p.hero.id}:${lod}`; m.position.set(s.p.x, s.p.y, s.p.z); m.rotation.y = -s.p.heading; m.matrixAutoUpdate = false; m.updateMatrix(); s.lods[lod] = m; this.object.add(m);
  }
  private free(s: Slot, lod: 0 | 1) { const m = s.lods[lod]; if (!m) return; this.object.remove(m); m.geometry.dispose(); s.lods[lod] = null; }
}
