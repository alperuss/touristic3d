import * as THREE from 'three';
import type { BlockData } from '../../contracts';
import { detail, shadowReach } from '../../world/detail';
import { solid } from '../kit';
import { geometryOf, run } from './client';
import { lookOf, type LandLook } from './palette';
import type { LandMesh } from './pen';
import { sight, stretch, stretched } from './ranges';
import { blockBox, blockInput } from './surface';
import type { BlockPart } from './Water';

/** metres from which railings, steps, rails and lane lines are thinner than a pixel */
const REACH = 140;
/** Everything that follows a line through a block: bridges and viaducts, tram and railway tracks, outdoor stairs. One call per block, and one for each square around the camera. */
export class Bridges implements BlockPart {
  readonly object = new THREE.Group(); readonly look: LandLook; private blocks = new Map<number, THREE.Group>(); private material = solid();
  constructor(country: string, lat = 45, lon = NaN) { this.look = lookOf(country, lat, lon); this.object.name = 'bridges'; }
  async add(b: BlockData): Promise<void> {
    if (this.blocks.has(b.key)) return; const g = new THREE.Group(), q = blockBox(b); this.blocks.set(b.key, g); const walk = b.nets?.walk ?? null, drive = b.nets?.drive ?? null; if (!b.rails.length && !b.bridges.length && !walk) return;
    const d = await run('lines', { ...blockInput(b, q), rails: b.rails, bridges: b.bridges, walk: walk && { a: walk.a, kind: walk.kind, geo: walk.geo, v: walk.v }, roads: drive && { a: drive.a, kind: drive.kind, geo: drive.geo, v: drive.v, half: drive.half } }, this.look); if (this.blocks.get(b.key) !== g /* gone meanwhile, and perhaps asked for again */) return;
    g.name = `lines ${b.key}`; g.position.set(q.cx, 0, q.cz); const put = (m: LandMesh, name: string) => { const o = new THREE.Mesh(geometryOf(m), this.material); o.name = name; o.receiveShadow = true; g.add(o); return o; };
    if (d.body) { const o = put(d.body, 'bridges'), s: Seen = { rows: d.squares!, solid: d.solid, seen: [0, 0], dark: [0, 0] }; o.userData.seen = s; stretched(o, s.seen, s.dark); } for (const m of d.fine) put(m, 'railings and rails'); this.object.add(g);
  }
  update(f: { camera: THREE.Camera }) {
    const c = f.camera.position; for (const g of this.blocks.values()) for (const m of g.children as THREE.Mesh[]) {
      const s = m.userData.seen as Seen | undefined, o = g.position; if (!s) { m.visible = m.geometry.boundingBox!.distanceToPoint(p.set(c.x - o.x, c.y, c.z - o.z)) < REACH * detail.k; continue; }
      m.visible = stretch(s.rows, s.seen, sight(f.camera, o)) > 0; m.castShadow = s.solid && m.visible && stretch(s.rows, s.dark, (x, y, z, r) => shadowReach(p.set(x + o.x, y, z + o.z)) < detail.r * 3 + r) > 0;
    }
  }
  remove(key: number) { const g = this.blocks.get(key); if (g) { for (const m of g.children) (m as THREE.Mesh).geometry.dispose(); this.object.remove(g); } this.blocks.delete(key); }
  addBlock(b: BlockData) { return this.add(b); }
  removeBlock(key: number) { this.remove(key); }
  dispose() { for (const k of [...this.blocks.keys()]) this.remove(k); this.material.dispose(); this.object.removeFromParent(); }
}
const p = new THREE.Vector3();
interface Seen { rows: Float32Array; solid: boolean; seen: [number, number]; dark: [number, number] }
