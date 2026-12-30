import * as THREE from 'three';
import { chunks } from '../chunks';
import type { BlockData } from '../../contracts';
import { blockInput } from './block-surface';
import { geometryOf, run } from './client';
import type { MeshData } from './mesh';
import { lookFor, type GroundLook } from './look';
import { decalMaterial, groundMaterial, lookUniforms } from './material';
import { structureDepth, structureMaterial } from './structure-material';
import { blockBox, type BlockPart } from './Water';

/** countries whose short river bridges in old towns are mostly masonry arches */
const STONE = new Set(['TR', 'FR', 'IT', 'ES', 'PT', 'GB', 'IE', 'DE', 'AT', 'CH', 'CZ', 'BE', 'NL', 'LU', 'HU', 'PL', 'GR', 'HR', 'SI', 'BA', 'RS', 'RO', 'BG', 'MK', 'AL', 'RU', 'EE', 'LV', 'LT', 'DK', 'SE', 'CN', 'IR']);

/** Everything that follows a line through a block: bridges and viaducts, tram and railway tracks, outdoor stairs, lane wear and manholes. */
export class Bridges implements BlockPart {
  readonly object = new THREE.Group(); readonly look: GroundLook; private old: boolean; private blocks = new Map<number, THREE.Group | null>();
  private ground: THREE.MeshStandardMaterial; private decals: THREE.MeshStandardMaterial;
  constructor(country: string, lat = 45, lon = NaN) { this.look = lookFor(country, lat, lon); const u = lookUniforms(this.look); this.ground = groundMaterial(u); this.decals = decalMaterial(u); this.old = STONE.has(country); this.object.name = 'bridges'; }
  async add(b: BlockData): Promise<void> {
    if (this.blocks.has(b.key)) return; this.blocks.set(b.key, null); const n = b.nets, walk = n?.walk ?? null, drive = n?.drive ?? null;
    const d = await run('lines', { ...blockInput(b, blockBox(b)), rails: b.rails, bridges: b.bridges, walk: walk && { a: walk.a, kind: walk.kind, geo: walk.geo, v: walk.v }, drive: drive && { a: drive.a, kind: drive.kind, geo: drive.geo, v: drive.v, half: drive.half, lanes: drive.lanes, oneway: drive.oneway }, roads: drive && { a: drive.a, kind: drive.kind, geo: drive.geo, v: drive.v, half: drive.half } }, this.look, this.old);
    if (!this.blocks.has(b.key)) return; const g = new THREE.Group(), q = blockBox(b); g.name = `lines ${b.key}`; g.position.set(q.cx, 0, q.cz);
    const put = (m: MeshData | null, mat: THREE.Material, name: string, cast: boolean, more?: (o: THREE.Mesh) => void) => { if (m) for (const q of chunks(geometryOf(m), name === 'wear' ? 460 : 850, name === 'wear' ? 3000 : 8000)) { const o = new THREE.Mesh(q, mat); o.name = name; o.receiveShadow = true; o.castShadow = cast; more?.(o); g.add(o); } }, solid = (o: THREE.Mesh) => { o.customDepthMaterial = structureDepth(); }, flat = (o: THREE.Mesh) => { o.renderOrder = -11; };
    put(d.details.ground, this.ground, 'tracks', false); put(d.bridges.ground, this.ground, 'decks', true);
    put(d.details.solid, structureMaterial(), 'rails', true, solid); put(d.bridges.solid, structureMaterial(), 'bridge-parts', true, solid);
    put(d.details.decal, this.decals, 'wear', false, flat); put(d.bridges.decal, this.decals, 'lane lines', false, flat); this.blocks.set(b.key, g); this.object.add(g);
  }
  /** paint and wear only exist near the eye, rails up to a kilometre or two */
  update(f: { camera: THREE.Camera }) {
    const c = f.camera.position, dy = Math.max(c.y - 300, 0); for (const g of this.blocks.values()) if (g) for (const m of g.children as THREE.Mesh[]) { const far = m.name === 'wear' ? 450 : m.name === 'lane lines' ? 900 : m.name === 'rails' ? 1300 : 0; if (!far) continue; const b = m.geometry.boundingSphere ?? (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere!); m.visible = Math.hypot(c.x - g.position.x - b.center.x, c.z - g.position.z - b.center.z, dy) - b.radius < far; }
  }
  remove(key: number) { const g = this.blocks.get(key); if (g) { for (const m of g.children) (m as THREE.Mesh).geometry.dispose(); this.object.remove(g); } this.blocks.delete(key); }
  addBlock(b: BlockData) { return this.add(b); }
  removeBlock(key: number) { this.remove(key); }
  dispose() { for (const k of [...this.blocks.keys()]) this.remove(k); this.ground.dispose(); this.decals.dispose(); this.object.removeFromParent(); }
}
