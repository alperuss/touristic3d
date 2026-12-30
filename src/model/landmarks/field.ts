/**
 * All places of worship of the loaded blocks, in the look of the model. Far models of a block are one merged mesh; shrines near the visitor are replaced
 * by detailed models. Everything is built in a worker. A shrine inside the merged mesh is switched off by an index range.
 */
import * as THREE from 'three';
import type { Quality, ShrineDef } from '../../contracts';
import type { StyleProfile } from '../../core/style';
import { part } from '../../world/chunks';
import { stack } from '../../world/coarse';
import { forget, levels } from '../../world/detail';
import { toGeometry } from '../kit';
import { build } from './client';
import { stone } from './heroes';
import { type Built, SHRINE_CELLS, SHRINE_FAR } from './jobs';

/** near models: radius in, radius out, how many at once; the size of the building adds to the radius */
const NEAR: Record<Quality, [inn: number, out: number, max: number]> = { low: [70, 100, 1], medium: [120, 160, 3], high: [170, 220, 4], ultra: [240, 300, 6] };
/** far models of one quarter of a block: small enough to leave the view and the shadow. `full` = the index lists of all levels as they were built */
interface Part { mesh: THREE.Mesh; full: Uint16Array | Uint32Array }
/** beyond this only the famous ones (landmark models) remain */
const SEE: Record<Quality, number> = { low: 900, medium: 1600, high: 3000, ultra: 6000 };
interface Item { def: ShrineDef; block: Block; part: Part | null; /** start and count in the index of `part` for every level */ at: number[]; near: THREE.Mesh | null; size: number; dud: boolean }
interface Block { key: number; items: Item[]; parts: Part[] | null; cx: number; cy: number; cz: number }

export class ShrineField {
  readonly object = new THREE.Group();
  private blocks = new Map<number, Block>(); private queue: Block[] = []; private near = new Set<Item>(); private busy = false; private quality: Quality; private wanted = new Set<Item>();
  constructor(private style: StyleProfile, quality: Quality, private country?: string) { this.object.name = 'shrines'; this.quality = quality; }

  setQuality(q: Quality) { this.quality = q; }
  add(blockKey: number, defs: ShrineDef[]) {
    this.remove(blockKey); if (!defs.length) return; let x = 0, y = 0, z = 0; for (const d of defs) { x += d.x; y += d.y; z += d.z; }
    const n = defs.length, b: Block = { key: blockKey, items: [], parts: null, cx: x / n, cy: y / n, cz: z / n };
    b.items = defs.map((def) => ({ def, block: b, part: null, at: [], near: null, size: Math.hypot(def.sx, def.sz) / 2, dud: false })); this.blocks.set(blockKey, b); this.queue.push(b);
  }
  remove(blockKey: number) {
    const b = this.blocks.get(blockKey); if (!b) return; this.blocks.delete(blockKey); this.queue = this.queue.filter((q) => q !== b);
    for (const i of b.items) { this.drop(i, false); this.wanted.delete(i); } for (const p of b.parts ?? []) { this.object.remove(p.mesh); p.mesh.geometry.dispose(); } b.parts = null;
  }
  /** Call once per frame; cheap. One model is in the works at a time, nearest first. */
  update(focus: THREE.Vector3) {
    const see = SEE[this.quality]; for (const b of this.blocks.values()) for (const p of b.parts ?? []) { const s = p.mesh.geometry.boundingSphere!; p.mesh.visible = Math.hypot(b.cx + s.center.x - focus.x, b.cz + s.center.z - focus.z) - s.radius < see; }
    const [inn, out, max] = NEAR[this.quality], d2 = (b: Block) => (b.cx - focus.x) ** 2 + (b.cz - focus.z) ** 2, list: { i: Item; d: number }[] = [];
    for (const b of this.blocks.values()) { if (!b.parts || d2(b) > (out + 2600) ** 2) continue; for (const i of b.items) { if (i.dud) continue; const d = Math.hypot(i.def.x - focus.x, i.def.z - focus.z) - i.size * 1.6; if (d < (i.near ? out : inn)) list.push({ i, d: i.near ? d - 15 : d }); } }
    list.sort((a, b) => a.d - b.d); if (list.length > max) list.length = max; this.wanted.clear(); for (const w of list) this.wanted.add(w.i); for (const i of this.near) if (!this.wanted.has(i)) this.drop(i, true);
    if (this.busy) return; const next = list.find((w) => !w.i.near);
    if (next) void this.raise(next.i); else if (this.queue.length) { if (this.queue.length > 1) this.queue.sort((a, b) => d2(a) - d2(b)); void this.base(this.queue.shift()!); }
  }
  /** nothing left to build around the last focus */
  get idle() { return !this.busy && !this.queue.length && [...this.wanted].every((i) => i.near || i.dud); }
  get counts() { let shrines = 0, tris = 0; for (const b of this.blocks.values()) { shrines += b.items.length; for (const i of b.items) tris += (i.at[1] ?? 0) / 3; } for (const i of this.near) tris += (i.near?.geometry.index?.count ?? 0) / 3; return { shrines, near: this.near.size, queued: this.queue.length, tris: Math.round(tris) }; }
  dispose() { for (const k of [...this.blocks.keys()]) this.remove(k); this.object.removeFromParent(); }

  private async job(defs: ShrineDef[], lod: 0 | 1, o: [number, number, number]): Promise<Built> { this.busy = true; const r = await build({ t: 'shrines', defs, style: this.style, country: this.country, lod, o }); this.busy = false; return r; }
  private mesh(g: THREE.BufferGeometry, name: string, x: number, y: number, z: number) { const m = new THREE.Mesh(g, stone()); m.castShadow = m.receiveShadow = true; m.position.set(x, y, z); m.name = name; m.matrixAutoUpdate = false; m.updateMatrix(); this.object.add(m); return m; }
  private async base(b: Block) {
    const r = await this.job(b.items.map((i) => i.def), 1, [b.cx, b.cy, b.cz]); if (this.blocks.get(b.key) !== b || !r.a) return;
    const g = toGeometry(r.a), all = [{ index: r.a.index, ranges: r.ranges }, ...(r.far ?? [])], sets = new Map<number, number[]>(), nv = r.a.position.length / 3;
    b.items.forEach((i, k) => { const q = (i.def.x > b.cx ? 1 : 0) + (i.def.z > b.cz ? 2 : 0), l = sets.get(q); if (l) l.push(k); else sets.set(q, [k]); });
    b.parts = [...sets.values()].map((l) => {
      let base = 0; for (const k of l) b.items[k].at = []; const lists = all.map((a) => { const o = new Uint32Array(l.reduce((s, k) => s + a.ranges[k * 2 + 1], 0)); let n = 0; for (const k of l) { const c = a.ranges[k * 2 + 1]; o.set(a.index.subarray(a.ranges[k * 2], a.ranges[k * 2] + c), n); b.items[k].at.push(base + n, c); n += c; } base += n; return o; });
      const { index, cuts } = stack(lists, nv), geo = part(g, index.slice()); geo.setDrawRange(0, cuts[1]); const p: Part = { mesh: this.mesh(forget(geo, true), 'shrines:far', b.cx, b.cy, b.cz), full: index }; levels(p.mesh, cuts, SHRINE_FAR, SHRINE_CELLS); for (const k of l) b.items[k].part = p; return p;
    });
  }
  private async raise(i: Item) {
    const d = i.def, r = await this.job([d], 0, [d.x, d.y, d.z]); if (!r.a) { i.dud = true; return; } if (this.blocks.get(i.block.key) !== i.block || !this.wanted.has(i) || i.near) return;
    i.near = this.mesh(forget(toGeometry(r.a)), `shrine:${d.kind}`, d.x, d.y, d.z); this.near.add(i); this.show(i, false);
  }
  private drop(i: Item, back: boolean) { if (!i.near) return; this.object.remove(i.near); i.near.geometry.dispose(); i.near = null; this.near.delete(i); if (back) this.show(i, true); }
  /** degenerate triangles hide the far copy without splitting the draw call */
  private show(i: Item, on: boolean) {
    if (!i.part) return; const { mesh, full } = i.part, ix = mesh.geometry.index!, a = ix.array as Uint16Array | Uint32Array;
    for (let k = 0; k < i.at.length; k += 2) { const from = i.at[k], n = i.at[k + 1]; if (!n) continue; if (on) a.set(full.subarray(from, from + n), from); else a.fill(0, from, from + n); ix.addUpdateRange(from, n); } ix.needsUpdate = true;
  }
}
