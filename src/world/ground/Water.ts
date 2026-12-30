import * as THREE from 'three';
import type { BlockData } from '../../contracts';
import type { FrameInfo } from '../layer';
import { geometryOf, run } from './client';
import { cellInput } from './geometry';
import { waterMaterial, waterUniforms } from './water-material';
import { FAR_SHORE, splat, type ShoreMap } from './water-geometry';

/** Content built per block. Hook `add` / `remove` to the block stream and put `object` in the scene once (`addBlock` / `removeBlock` are the same calls). */
export interface BlockPart { readonly object: THREE.Object3D; add(b: BlockData): Promise<void>; remove(key: number): void; addBlock(b: BlockData): Promise<void>; removeBlock(key: number): void; update?(f: FrameInfo): void; dispose(): void }
export interface BlockBox { cx: number; cz: number; w: number; d: number }
export const blockBox = (b: BlockData): BlockBox => { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const c of b.cells) { x0 = Math.min(x0, c.cx - c.w / 2); x1 = Math.max(x1, c.cx + c.w / 2); z0 = Math.min(z0, c.cz - c.d / 2); z1 = Math.max(z1, c.cz + c.d / 2); } return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 }; };

interface Entry extends BlockBox { mesh: THREE.Mesh | null; tex: THREE.DataTexture | null; map: ShoreMap; shore: Float32Array; beach: Uint8Array }
/** Seas, lakes, rivers and canals: one mesh per block, one shader. */
export class Water implements BlockPart {
  readonly object = new THREE.Group(); readonly uniforms: ReturnType<typeof waterUniforms>; private blocks = new Map<number, Entry | null>(); private turns = new Map<number, object>() /* a block can go and come back while its first water is still being made */;
  constructor(lat = 45) { this.uniforms = waterUniforms(lat); this.object.name = 'water'; }
  async add(b: BlockData): Promise<void> {
    if (this.blocks.has(b.key)) return; this.blocks.set(b.key, null); const turn = {}; this.turns.set(b.key, turn); const cells = b.cells.filter((c) => c.water.index.length || c.shore.length); if (!cells.length) return;
    const box = blockBox(b), d = await run('water', cells.map(cellInput), box.cx, box.cz, box.w, box.d); if (this.turns.get(b.key) !== turn) return;
    const me: Entry = { ...box, mesh: null, tex: null, map: d.map, shore: d.shore, beach: d.beach };
    // shores just across the border count too, for both sides
    for (const o of this.blocks.values()) if (o && Math.abs(o.cx - me.cx) < (o.w + me.w) / 2 + 5 && Math.abs(o.cz - me.cz) < (o.d + me.d) / 2 + 5) { this.merge(me, o); this.merge(o, me); }
    if (d.mesh) {
      const t = (me.tex = new THREE.DataTexture(me.map.data, me.map.size, me.map.size, THREE.RGFormat)); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
      me.mesh = new THREE.Mesh(geometryOf(d.mesh), waterMaterial(this.uniforms, t, box.w, box.d, box.cx, box.cz)); me.mesh.position.set(box.cx, 0, box.cz); me.mesh.name = `water ${b.key}`; this.object.add(me.mesh);
    }
    this.blocks.set(b.key, me);
  }
  private merge(to: Entry, from: Entry) {
    const ox = from.cx - to.cx, oz = from.cz - to.cz, s: number[] = [], k: number[] = [], X = to.w / 2 + FAR_SHORE, Z = to.d / 2 + FAR_SHORE;
    for (let i = 0; i < from.shore.length; i += 4) if (Math.abs(from.shore[i] + ox) < X && Math.abs(from.shore[i + 1] + oz) < Z) { s.push(from.shore[i], from.shore[i + 1], from.shore[i + 2], from.shore[i + 3]); k.push(from.beach[i / 4]); }
    if (s.length && splat(to.map, Float32Array.from(s), Uint8Array.from(k), ox, oz) && to.tex) to.tex.needsUpdate = true;
  }
  addBlock(b: BlockData) { return this.add(b); }
  removeBlock(key: number) { this.remove(key); }
  dispose() { for (const k of [...this.blocks.keys()]) this.remove(k); this.object.removeFromParent(); }
  remove(key: number) { const b = this.blocks.get(key); if (b?.mesh) { b.mesh.geometry.dispose(); (b.mesh.material as THREE.Material).dispose(); b.tex?.dispose(); this.object.remove(b.mesh); } this.blocks.delete(key); this.turns.delete(key); }
}
