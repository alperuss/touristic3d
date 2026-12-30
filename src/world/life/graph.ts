/** Small welded lane / path graph for ambient life, fed block by block. */
import type { NetPart } from '../../contracts';
import { Polyline3 } from '../../core/math';

export interface GEdge { id: number; block: number; i: number; a: number; b: number; len: number; kind: number; line: Polyline3; part: NetPart; mx: number; mz: number }

export class LifeGraph {
  readonly edges = new Map<number, GEdge>(); private at = new Map<number, number[]>(); private nodeAt = new Map<number, number[]>(); private pos: number[] = []; private blocks = new Map<number, number[]>(); private seq = 0; private grid = new Map<number, number[]>();
  private h(i: number, j: number) { return (i + 60000) * 131071 + j + 60000; }
  /** nodes closer than 0.8 m are the same node, also across block borders */
  private node(x: number, z: number): number {
    const i = Math.floor(x), j = Math.floor(z); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const n of this.nodeAt.get(this.h(i + u, j + v)) ?? []) if (Math.hypot(this.pos[n * 2] - x, this.pos[n * 2 + 1] - z) < 0.8) return n;
    const n = this.pos.length / 2; this.pos.push(x, z); const k = this.h(i, j), l = this.nodeAt.get(k); if (l) l.push(n); else this.nodeAt.set(k, [n]); return n;
  }
  add(block: number, p: NetPart, keep: (i: number) => boolean) { for (const _ of this.fill(block, p, keep)) void _; }
  /** the same in pieces of a few milliseconds: a dense block has thousands of ways */
  *fill(block: number, p: NetPart, keep: (i: number) => boolean): Generator<void> {
    if (this.blocks.has(block)) return; const ids: number[] = []; this.blocks.set(block, ids); const map = new Int32Array(p.node.length / 3).fill(-1), node = (i: number) => (map[i] < 0 ? (map[i] = this.node(p.node[i * 3], p.node[i * 3 + 2])) : map[i]);
    for (let i = 0; i < p.a.length; i++) {
      if (i % 500 === 499) { yield; if (this.blocks.get(block) !== ids) return; } if (!keep(i) || p.len[i] < 0.5) continue; const line = new Polyline3(p.v.subarray(p.geo[i] * 3, p.geo[i + 1] * 3)); if (line.n < 2) continue; const m = line.at(line.length / 2), id = this.seq++, e: GEdge = { id, block, i, a: node(p.a[i]), b: node(p.b[i]), len: line.length, kind: p.kind[i], line, part: p, mx: m.x, mz: m.z };
      this.edges.set(id, e); ids.push(id); for (const n of [e.a, e.b]) { const l = this.at.get(n); if (l) l.push(id); else this.at.set(n, [id]); } const g = this.h(Math.floor(m.x / 100), Math.floor(m.z / 100)), l = this.grid.get(g); if (l) l.push(id); else this.grid.set(g, [id]);
    }
  }
  remove(block: number) { for (const id of this.blocks.get(block) ?? []) { const e = this.edges.get(id)!; this.edges.delete(id); for (const n of [e.a, e.b]) { const l = this.at.get(n)!; l.splice(l.indexOf(id), 1); } const l = this.grid.get(this.h(Math.floor(e.mx / 100), Math.floor(e.mz / 100))); if (l) l.splice(l.indexOf(id), 1); } this.blocks.delete(block); }
  around(n: number): readonly number[] { return this.at.get(n) ?? []; }
  near(x: number, z: number, r: number): GEdge[] { const o: GEdge[] = [], q = Math.ceil(r / 100); const ci = Math.floor(x / 100), cj = Math.floor(z / 100); for (let i = -q; i <= q; i++) for (let j = -q; j <= q; j++) for (const id of this.grid.get(this.h(ci + i, cj + j)) ?? []) { const e = this.edges.get(id)!; if (Math.hypot(e.mx - x, e.mz - z) <= r + e.len / 2) o.push(e); } return o; }
}
