/**
 * All places of worship of the loaded blocks. Far models of a block are one merged mesh; shrines near the visitor are replaced
 * by detailed models. Everything is built in a worker. A shrine inside the merged mesh is switched off by an index range.
 */
import * as THREE from 'three';
import type { Quality, ShrineDef } from '../../../contracts';
import type { StyleProfile } from '../../../core/style';
import { build } from '../client';
import type { Built } from '../run';
import { toGeometry } from './kit';
import { shrineMaterial } from './mat';

/** near models: radius in, radius out, how many at once; the size of the building adds to the radius */
const NEAR: Record<Quality, [inn: number, out: number, max: number]> = { low: [70, 100, 2], medium: [120, 160, 4], high: [190, 240, 7], ultra: [280, 340, 12] };
interface Item { def: ShrineDef; block: Block; from: number; count: number; near: THREE.Mesh | null; size: number; dud: boolean }
interface Block { key: number; items: Item[]; mesh: THREE.Mesh | null; cx: number; cy: number; cz: number; full: Uint16Array | Uint32Array | null }

export class ShrineField {
  readonly object = new THREE.Group();
  private blocks = new Map<number, Block>(); private queue: Block[] = []; private near = new Set<Item>(); private busy = false; private quality: Quality; private wanted = new Set<Item>();
  constructor(private style: StyleProfile, quality: Quality, private country?: string) { this.object.name = 'shrines'; this.quality = quality; }

  setQuality(q: Quality) { this.quality = q; }
  add(blockKey: number, defs: ShrineDef[]) {
    this.remove(blockKey); if (!defs.length) return; let x = 0, y = 0, z = 0; for (const d of defs) { x += d.x; y += d.y; z += d.z; }
    const n = defs.length, b: Block = { key: blockKey, items: [], mesh: null, cx: x / n, cy: y / n, cz: z / n, full: null };
    b.items = defs.map((def) => ({ def, block: b, from: 0, count: 0, near: null, size: Math.hypot(def.sx, def.sz) / 2, dud: false })); this.blocks.set(blockKey, b); this.queue.push(b);
  }
  remove(blockKey: number) {
    const b = this.blocks.get(blockKey); if (!b) return; this.blocks.delete(blockKey); this.queue = this.queue.filter((q) => q !== b);
    for (const i of b.items) { this.drop(i, false); this.wanted.delete(i); } if (b.mesh) { this.object.remove(b.mesh); b.mesh.geometry.dispose(); b.mesh = null; }
  }
  /** Call once per frame; cheap. One model is in the works at a time, nearest first. */
  update(focus: THREE.Vector3) {
    const [inn, out, max] = NEAR[this.quality], d2 = (b: Block) => (b.cx - focus.x) ** 2 + (b.cz - focus.z) ** 2, list: { i: Item; d: number }[] = [];
    for (const b of this.blocks.values()) { if (!b.mesh || d2(b) > (out + 2600) ** 2) continue; for (const i of b.items) { if (i.dud) continue; const d = Math.hypot(i.def.x - focus.x, i.def.z - focus.z) - i.size * 1.6; if (d < (i.near ? out : inn)) list.push({ i, d: i.near ? d - 15 : d }); } }
    list.sort((a, b) => a.d - b.d); if (list.length > max) list.length = max; this.wanted.clear(); for (const w of list) this.wanted.add(w.i); for (const i of this.near) if (!this.wanted.has(i)) this.drop(i, true);
    if (this.busy) return; const next = list.find((w) => !w.i.near);
    if (next) void this.raise(next.i); else if (this.queue.length) { if (this.queue.length > 1) this.queue.sort((a, b) => d2(a) - d2(b)); void this.base(this.queue.shift()!); }
  }
  /** nothing left to build around the last focus */
  get idle() { return !this.busy && !this.queue.length && [...this.wanted].every((i) => i.near || i.dud); }
  get counts() { let shrines = 0, tris = 0; for (const b of this.blocks.values()) { shrines += b.items.length; tris += (b.mesh?.geometry.index?.count ?? 0) / 3; } for (const i of this.near) tris += (i.near?.geometry.index?.count ?? 0) / 3; return { shrines, near: this.near.size, queued: this.queue.length, tris: Math.round(tris) }; }
  dispose() { for (const k of [...this.blocks.keys()]) this.remove(k); this.object.removeFromParent(); }

  private async job(defs: ShrineDef[], lod: 0 | 1, o: [number, number, number]): Promise<Built> { this.busy = true; const r = await build({ t: 'shrines', defs, style: this.style, country: this.country, lod, o }); this.busy = false; return r; }
  private mesh(r: Built, name: string, x: number, y: number, z: number) { const m = new THREE.Mesh(toGeometry(r.d!), shrineMaterial()); m.castShadow = m.receiveShadow = true; m.position.set(x, y, z); m.name = name; m.matrixAutoUpdate = false; m.updateMatrix(); this.object.add(m); return m; }
  private async base(b: Block) {
    const r = await this.job(b.items.map((i) => i.def), 1, [b.cx, b.cy, b.cz]); if (this.blocks.get(b.key) !== b || !r.d) return;
    b.items.forEach((i, k) => { i.from = r.ranges[k * 2]; i.count = r.ranges[k * 2 + 1]; }); b.full = r.d.idx.slice(); b.mesh = this.mesh(r, 'shrines:far', b.cx, b.cy, b.cz);
  }
  private async raise(i: Item) {
    const d = i.def, r = await this.job([d], 0, [d.x, d.y, d.z]); if (!r.d) { i.dud = true; return; } if (this.blocks.get(i.block.key) !== i.block || !this.wanted.has(i) || i.near) return;
    i.near = this.mesh(r, `shrine:${d.kind}`, d.x, d.y, d.z); this.near.add(i); this.show(i, false);
  }
  private drop(i: Item, back: boolean) { if (!i.near) return; this.object.remove(i.near); i.near.geometry.dispose(); i.near = null; this.near.delete(i); if (back) this.show(i, true); }
  /** degenerate triangles hide the far copy without splitting the draw call */
  private show(i: Item, on: boolean) {
    const m = i.block.mesh, full = i.block.full; if (!m || !full || !i.count) return; const ix = m.geometry.index!, a = ix.array as Uint16Array | Uint32Array, e = i.from + i.count;
    if (on) a.set(full.subarray(i.from, e), i.from); else a.fill(0, i.from, e); ix.addUpdateRange(i.from, i.count); ix.needsUpdate = true;
  }
}
