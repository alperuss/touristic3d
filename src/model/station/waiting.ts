/** A few people who wait on the other side, rest on the benches or buy a ticket: the figures of the crowd in still poses, one draw call. */
import type * as THREE from 'three';
import { hash2, rng } from '../../core/math';
import type { StyleProfile } from '../../core/style';
import { Figures, Has, has, STILL, type Still } from '../people/figure';
import { makeLook } from '../people/look';
import { DECK, PLATFORM, ZC } from './space';

const P = new Float32Array(20);
/** `benches`: x of the bench centres */
export function waitingPeople(seed: number, half: number, benches: readonly number[], style: StyleProfile): { object: THREE.Object3D; dispose(): void } {
  const r = rng(seed * 7919 + 13), at: [pose: Still, x: number, y: number, z: number, heading: number /* 0 = looks at our track */][] = [];
  for (let x = -half + 5; x < Math.min(half - 5, 17); x += 3.6 + r() * 5) { const z = PLATFORM - 1.5 - r() * 0.9; at.push(['stand', x, 0, z, Math.PI + (r() - 0.5) * 1.1]); if (r() < 0.35) at.push(['stand', x + 0.66, 0, z - 0.15 - r() * 0.3, r() < 0.6 ? -Math.PI / 2 : Math.PI]); }
  for (const x of benches) for (const o of [-0.75, 0.05, 0.75]) for (const d of [-1, 1]) if (r() < 0.3) at.push([r() < 0.5 ? 'read' : 'sit', x + o, 0, ZC + d * 0.34, d < 0 ? 0 : Math.PI]);
  at.push(['stand', DECK.end - 1.15, DECK.y, 10.05, Math.PI / 2]);
  const f = new Figures(at.length, 2, { shade: true }); at.forEach(([pose, x, y, z, h], i) => {
    const L = makeLook(hash2(seed + i * 17, 9), style.people, style.dress), w = { ...L.wear }, sit = pose !== 'stand', k = Math.max(0.93, L.scale); w.flags &= ~has(Has.Carrier); if (sit) w.flags &= ~has(Has.Skirt, Has.Pack); if (pose !== 'read') w.flags &= ~has(Has.Phone); else w.flags |= has(Has.Phone);
    P.set(STILL[pose]); P[17] += (r() - 0.5) * 0.9; f.at(i, x, y + (sit ? 0.46 - 0.46 * k : 0), z, h, k); f.pose(i, P, w);
  });
  f.commit(at.length); f.mesh.name = 'waiting'; return { object: f.mesh, dispose: () => f.dispose() };
}
