/** A few people waiting for the train on the other side and resting on the benches: seated and standing figures, two draw calls. */
import * as THREE from 'three';
import { rng } from '../../core/math';
import type { StyleProfile } from '../../core/style';
import { CLOTHES, figure, Geo, TROUSERS, VehicleMaterials } from '../../actors/vehicles/base';
import { DECK, PLATFORM, ZC } from './space';

let shapes: THREE.BufferGeometry[] | null = null;
/** `benches`: x of the bench centres */
export function waitingPeople(seed: number, half: number, benches: number[], style: StyleProfile['people']): { group: THREE.Group; dispose(): void } {
  shapes ??= (['stand', 'sit', 'sitPhone'] as const).map((p) => { const g = new Geo(); figure(g, p); return g.build(); });
  const r = rng(seed * 7919 + 13), at: [number, number, number, number, number][] = []; // pose, x, y, z, turn about y (0 = looking at our track)
  for (let x = -half + 5; x < Math.min(half - 5, 17); x += 3.4 + r() * 5) { const z = PLATFORM - 1.45 - r() * 0.9; at.push([0, x, 0, z, Math.PI + (r() - 0.5) * 1.1]); if (r() < 0.35) at.push([0, x + 0.62, 0, z - 0.15 - r() * 0.3, r() < 0.6 ? Math.PI / 2 : Math.PI]); }
  for (const x of benches) for (const o of [-0.75, 0.05, 0.75]) for (const d of [-1, 1]) if (r() < 0.32) at.push([r() < 0.45 ? 2 : 1, x + o, 0, ZC + d * 0.3, d < 0 ? 0 : Math.PI]);
  at.push([0, DECK.end - 1.05, DECK.y, 10.05, -Math.PI / 2]); // someone buying a ticket
  const group = new THREE.Group(), mats = new VehicleMaterials(), C = new THREE.Matrix4(); mats.lamps.night = 0.6; mats.updateLamps(0); const pick = (l: readonly number[]) => l[Math.floor(r() * l.length) % l.length], meshes: THREE.InstancedMesh[] = [];
  shapes.forEach((g, k) => {
    const list = at.filter((a) => a[0] === k); if (!list.length) return; const h = g.clone(), pal = new Float32Array(list.length * 4), m = new THREE.InstancedMesh(h, mats.people, list.length); h.setAttribute('iPal', new THREE.InstancedBufferAttribute(pal, 4)); m.frustumCulled = false; m.castShadow = true; m.receiveShadow = false;
    list.forEach((a, i) => { const s = k ? 1 : 0.92 + r() * 0.13, w = 0.94 + r() * 0.14; m.setMatrixAt(i, C.makeRotationY(a[4]).scale(new THREE.Vector3(w, s, w)).setPosition(a[1], a[2], a[3])); const scarf = r() < style.headscarf * 0.5; pal.set([pick(style.skin), pick(CLOTHES), pick(TROUSERS), scarf ? pick(CLOTHES) : pick(style.hair)], i * 4); }); meshes.push(m); group.add(m);
  });
  return { group, dispose() { for (const m of meshes) { m.geometry.dispose(); m.dispose(); } mats.dispose(); } };
}
