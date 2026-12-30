import * as THREE from 'three';
import type { BlockData } from '../../contracts';
import { forget } from '../../world/detail';
import type { FrameInfo } from '../../world/layer';
import { run } from './client';
import { coverage } from './coverage';
import { blockBox, cellInput } from './surface';
import type { WaterMesh } from './water-geometry';
import { waterMaterial } from './water-material';

/** Content built per block. Hook `add` / `remove` to the block stream and put `object` in the scene once (`addBlock` / `removeBlock` are the same calls). */
export interface BlockPart { readonly object: THREE.Object3D; add(b: BlockData): Promise<void>; remove(key: number): void; addBlock(b: BlockData): Promise<void>; removeBlock(key: number): void; update?(f: FrameInfo): void; dispose(): void }
const geometry = (m: WaterMesh) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.position, 3)); g.setAttribute('aBand', new THREE.BufferAttribute(m.band, 4, true)); g.setIndex(new THREE.BufferAttribute(m.index, 1)); g.computeBoundingBox(); g.boundingSphere = g.boundingBox!.getBoundingSphere(new THREE.Sphere()); return forget(g); };
/** Seas, lakes, rivers and canals: one mesh per block, a second one for the light band along the shore. */
export class Water implements BlockPart {
  readonly object = new THREE.Group(); private material = waterMaterial(false); private shore = waterMaterial(true); private blocks = new Map<number, THREE.Group | null>(); private turns = new Map<number, object>() /* a block can go and come back while its first water is still being made */;
  constructor(_lat = 45) { this.object.name = 'water'; }
  async add(b: BlockData): Promise<void> {
    if (this.from.get(b.key) === b) return; this.from.set(b.key, b); if (!this.blocks.has(b.key)) this.blocks.set(b.key, null); const turn = {}; this.turns.set(b.key, turn); const cells = b.cells.filter((c) => c.water.index.length); if (!cells.length) { this.drop(b.key); this.blocks.set(b.key, null); return; } if (!this.blocks.get(b.key)) for (const c of cells) coverage.dry.add(c.key);
    const q = blockBox(b), d = await run('water', cells.map(cellInput), q.cx, q.cz); if (this.turns.get(b.key) !== turn) return; const g = new THREE.Group(); g.position.set(q.cx, 0, q.cz); g.name = `water ${b.key}`;
    if (d.water) { const m = new THREE.Mesh(geometry(d.water), this.material); m.name = 'water'; m.receiveShadow = true; g.add(m); } if (d.band) { const m = new THREE.Mesh(geometry(d.band), this.shore); m.name = 'shore'; m.receiveShadow = true; m.renderOrder = 2; g.add(m); } this.drop(b.key); /* the first look of this block, without quays */ this.blocks.set(b.key, g); this.object.add(g); for (const c of cells) coverage.dry.delete(c.key);
  }
  addBlock(b: BlockData) { return this.add(b); }
  removeBlock(key: number) { this.remove(key); }
  private from = new Map<number, BlockData>(); private drop(key: number) { const g = this.blocks.get(key); if (g) { for (const m of g.children) (m as THREE.Mesh).geometry.dispose(); this.object.remove(g); } }
  remove(key: number) { for (const c of this.from.get(key)?.cells ?? []) coverage.dry.delete(c.key); this.drop(key); this.blocks.delete(key); this.turns.delete(key); this.from.delete(key); }
  dispose() { for (const k of [...this.blocks.keys()]) this.remove(k); this.material.dispose(); this.shore.dispose(); this.object.removeFromParent(); }
}
