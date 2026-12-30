import * as THREE from 'three';
import { detail, levels } from '../detail';
import type { BlockData } from '../../contracts';
import { blockInput } from './block-surface';
import { geometriesOf, run } from './client';
import { COARSE, type Cut } from './jobs';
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
    if (this.blocks.has(b.key)) return; const g = new THREE.Group(); this.blocks.set(b.key, g); const n = b.nets, walk = n?.walk ?? null, drive = n?.drive ?? null;
    const d = await run('lines', { ...blockInput(b, blockBox(b)), rails: b.rails, bridges: b.bridges, walk: walk && { a: walk.a, kind: walk.kind, geo: walk.geo, v: walk.v }, drive: drive && { a: drive.a, kind: drive.kind, geo: drive.geo, v: drive.v, half: drive.half, lanes: drive.lanes, oneway: drive.oneway }, roads: drive && { a: drive.a, kind: drive.kind, geo: drive.geo, v: drive.v, half: drive.half } }, this.look, this.old);
    if (this.blocks.get(b.key) !== g /* gone meanwhile, and perhaps asked for again */) return; const q = blockBox(b); g.name = `lines ${b.key}`; g.position.set(q.cx, 0, q.cz);
    const put = (m: Cut | null, mat: THREE.Material, name: string, cast: boolean, more?: (o: THREE.Mesh) => void) => { if (m) for (const { geo, cuts } of geometriesOf(m)) { const o = new THREE.Mesh(geo, mat); o.name = name; o.receiveShadow = true; o.castShadow = cast; levels(o, cuts, [180, 600, 1500], COARSE.lines); more?.(o); g.add(o); } }, solid = (o: THREE.Mesh) => { o.customDepthMaterial = structureDepth(); }, flat = (o: THREE.Mesh) => { o.renderOrder = -11; };
    put(d.ground, this.ground, 'tracks and decks', true); put(d.solid, structureMaterial(), 'rails and bridge parts', true, solid);
    put(d.wear, this.decals, 'wear', false, flat); put(d.lanes, this.decals, 'lane lines', false, flat); this.object.add(g);
  }
  /** paint and wear only exist near the eye */
  update(f: { camera: THREE.Camera }) {
    const c = f.camera.position, dy = Math.max(c.y - 300, 0); for (const g of this.blocks.values()) if (g) for (const m of g.children as THREE.Mesh[]) { const far = m.name === 'wear' ? 420 * detail.k : m.name === 'lane lines' ? 900 * detail.k : 0; if (!far) continue; const b = m.geometry.boundingSphere ?? (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere!); m.visible = Math.hypot(c.x - g.position.x - b.center.x, c.z - g.position.z - b.center.z, dy) - b.radius < far; }
  }
  remove(key: number) { const g = this.blocks.get(key); if (g) { for (const m of g.children) (m as THREE.Mesh).geometry.dispose(); this.object.remove(g); } this.blocks.delete(key); }
  addBlock(b: BlockData) { return this.add(b); }
  removeBlock(key: number) { this.remove(key); }
  dispose() { for (const k of [...this.blocks.keys()]) this.remove(k); this.ground.dispose(); this.decals.dispose(); this.object.removeFromParent(); }
}
