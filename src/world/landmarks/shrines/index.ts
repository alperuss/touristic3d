/**
 * Places of worship generated from a ShrineDef: footprint sx (across) by sz (along the heading), height h of the roof or dome.
 * The front (portal, west towers, torii) faces the heading. Towers known from the map are placed where they stand.
 */
import * as THREE from 'three';
import type { ShrineDef } from '../../../contracts';
import type { StyleProfile } from '../../../core/style';
import { Builder, toGeometry } from './kit';
import { shrineMaterial } from './mat';
import { addShrine } from './make';

export { addShrine } from './make';
export { shrineMaterial } from './mat';
export { Builder } from './kit';
export { ShrineField } from './field';
export { variantOf } from './variants';

/** One mesh in world position. lod 0 near (10-60k triangles), 1 far (0.5-4k). One draw call. */
export function createShrine(def: ShrineDef, style: StyleProfile, lod: 0 | 1, country?: string): THREE.Group {
  const b = new Builder(lod === 0); addShrine(b, def, style, def.x, def.y, def.z, country); const g = new THREE.Group(), m = new THREE.Mesh(toGeometry(b.data()), shrineMaterial()); m.castShadow = m.receiveShadow = true; m.name = `shrine:${def.kind}:${lod}`; g.position.set(def.x, def.y, def.z); g.add(m); return g;
}
