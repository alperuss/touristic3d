import type { ShrineDef } from '../../../contracts';
import type { StyleProfile } from '../../../core/style';
import { rng } from '../../../core/math';
import type { Builder } from './kit';
import type { Ctx } from './parts';
import { countryOf, variantOf } from './variants';

/** adds the shrine to a builder, relative to (ox, oy, oz) */
export function addShrine(b: Builder, def: ShrineDef, style: StyleProfile, ox = 0, oy = 0, oz = 0, country?: string) {
  const w = Math.min(160, Math.max(4, def.sx)), d = Math.min(220, Math.max(4, def.sz)), h = Math.min(160, Math.max(3.5, def.h)), cc = countryOf(style, country), r = rng(def.seed ^ 0x5bd1e995), n0 = b.pos.length / 3;
  // map towers: world -> local (front = -z)
  const c = Math.cos(def.heading), s = Math.sin(def.heading), towers = def.towers.map((t) => { let x = t.x - def.x, z = t.z - def.z; if (Math.hypot(x, z) > 250) { x = t.x; z = t.z; } return { x: x * c + z * s, z: -x * s + z * c, h: t.h }; }).filter((t) => Math.hypot(t.x, t.z) < Math.max(w, d));
  const ctx: Ctx = { b, near: b.near, w, d, h, r, cc, style, towers, name: def.name ?? '', kind: def.kind };
  b.flood = 0.5; b.occ = 1; b.at(def.x - ox, def.y - oy, def.z - oz, -def.heading, () => variantOf(def, cc, r)(ctx)); b.finish(n0, def.y - oy, h * 1.4);
}
