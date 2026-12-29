/**
 * Places of worship generated from a ShrineDef: footprint sx (across) by sz (along the heading), height h of the roof or dome.
 * The front (portal, west towers, torii) faces the heading. Towers known from the map are placed where they stand.
 */
import * as THREE from 'three';
import type { ShrineDef } from '../../../contracts';
import type { StyleProfile } from '../../../core/style';
import { rng } from '../../../core/math';
import { Builder } from './kit';
import { shrineMaterial } from './mat';
import type { Ctx } from './parts';
import { countryOf, variantOf } from './variants';

export { shrineMaterial } from './mat';
export { Builder } from './kit';
export { ShrineField } from './field';
export { variantOf } from './variants';

/** adds the shrine to a builder, relative to (ox, oy, oz) */
export function addShrine(b: Builder, def: ShrineDef, style: StyleProfile, ox = 0, oy = 0, oz = 0, country?: string) {
  const w = Math.min(160, Math.max(4, def.sx)), d = Math.min(220, Math.max(4, def.sz)), h = Math.min(160, Math.max(3.5, def.h)), cc = countryOf(style, country), r = rng(def.seed ^ 0x5bd1e995), n0 = b.pos.length / 3;
  // map towers: world -> local (front = -z)
  const c = Math.cos(def.heading), s = Math.sin(def.heading), towers = def.towers.map((t) => { let x = t.x - def.x, z = t.z - def.z; if (Math.hypot(x, z) > 250) { x = t.x; z = t.z; } return { x: x * c + z * s, z: -x * s + z * c, h: t.h }; }).filter((t) => Math.hypot(t.x, t.z) < Math.max(w, d));
  const ctx: Ctx = { b, near: b.near, w, d, h, r, cc, style, towers, name: def.name ?? '', kind: def.kind };
  b.flood = 0.5; b.occ = 1; b.at(def.x - ox, def.y - oy, def.z - oz, -def.heading, () => variantOf(def, cc, r)(ctx)); b.finish(n0, def.y - oy, h * 1.4);
}
/** One mesh in world position. lod 0 near (10-60k triangles), 1 far (0.5-4k). One draw call. */
export function createShrine(def: ShrineDef, style: StyleProfile, lod: 0 | 1, country?: string): THREE.Group {
  const b = new Builder(lod === 0); addShrine(b, def, style, def.x, def.y, def.z, country); const g = new THREE.Group(), m = new THREE.Mesh(b.geometry(), shrineMaterial()); m.castShadow = m.receiveShadow = true; m.name = `shrine:${def.kind}:${lod}`; g.position.set(def.x, def.y, def.z); g.add(m); return g;
}
