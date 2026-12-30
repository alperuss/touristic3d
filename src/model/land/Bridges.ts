import * as THREE from 'three';
import type { BlockData } from '../../contracts';
import { detail } from '../../world/detail';
import { solid } from '../kit';
import { geometryOf, run } from './client';
import { lookOf, type LandLook } from './palette';
import type { LandMesh } from './pen';
import { blockBox, blockInput } from './surface';
import type { BlockPart } from './Water';

/** metres from which they are not drawn any more */
const REACH: Record<string, number> = { tracks: 1500, rails: 260, 'railings and stairs': 330, bridges: 300 };
/** Everything that follows a line through a block: bridges and viaducts, tram and railway tracks, outdoor stairs. */
export class Bridges implements BlockPart {
  readonly object = new THREE.Group(); readonly look: LandLook; private blocks = new Map<number, THREE.Group>(); private material = solid();
  constructor(country: string, lat = 45, lon = NaN) { this.look = lookOf(country, lat, lon); this.object.name = 'bridges'; }
  async add(b: BlockData): Promise<void> {
    if (this.blocks.has(b.key)) return; const g = new THREE.Group(), q = blockBox(b); this.blocks.set(b.key, g); const walk = b.nets?.walk ?? null, drive = b.nets?.drive ?? null; if (!b.rails.length && !b.bridges.length && !walk) return;
    const d = await run('lines', { ...blockInput(b, q), rails: b.rails, bridges: b.bridges, walk: walk && { a: walk.a, kind: walk.kind, geo: walk.geo, v: walk.v }, roads: drive && { a: drive.a, kind: drive.kind, geo: drive.geo, v: drive.v, half: drive.half } }, this.look); if (this.blocks.get(b.key) !== g /* gone meanwhile, and perhaps asked for again */) return;
    const put = (l: LandMesh[], name: string, cast: boolean) => { for (const m of l) { const o = new THREE.Mesh(geometryOf(m), this.material); o.name = name; o.receiveShadow = true; o.castShadow = cast; g.add(o); } }; g.name = `lines ${b.key}`; g.position.set(q.cx, 0, q.cz); put(d.tracks, 'tracks', false); put(d.ties, 'rails', false); put(d.body, 'bridges', true); put(d.afar, 'bridges from afar', true); put(d.fine, 'railings and stairs', false); this.object.add(g);
  }
  update(f: { camera: THREE.Camera }) {
    const c = f.camera.position; for (const g of this.blocks.values()) for (const m of g.children as THREE.Mesh[]) { const afar = m.name === 'bridges from afar', far = REACH[afar ? 'bridges' : m.name]; m.visible = (m.geometry.boundingBox!.distanceToPoint(p.set(c.x - g.position.x, c.y, c.z - g.position.z)) < far * detail.k) !== afar; }
  }
  remove(key: number) { const g = this.blocks.get(key); if (g) { for (const m of g.children) (m as THREE.Mesh).geometry.dispose(); this.object.remove(g); } this.blocks.delete(key); }
  addBlock(b: BlockData) { return this.add(b); }
  removeBlock(key: number) { this.remove(key); }
  dispose() { for (const k of [...this.blocks.keys()]) this.remove(k); this.material.dispose(); this.object.removeFromParent(); }
}
const p = new THREE.Vector3();
