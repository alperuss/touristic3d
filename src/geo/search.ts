/** Shortest paths on a Graph over half edges, so that turns, one-ways and U-turns can be judged. Used for buses, taxis and trains. */
import { angleDelta } from '../core/math';
import type { Graph } from './graph';

/** a position on a half edge, `s` metres from its start, reached at `cost` */
export interface Spot { h: number; s: number; cost: number }
export interface SearchOptions {
  /** cost per metre of a half edge, Infinity = not allowed */
  weight(h: number): number;
  /** extra cost of continuing from half edge h onto k (turn = signed angle, positive to the right), Infinity = impossible */
  turn(h: number, k: number, turn: number): number;
  max: number;
}
export interface Found { target: number; source: number; cost: number; path: number[] /* half edges from source to target */ }

class Heap {
  private k = new Float64Array(1024); private v = new Int32Array(1024); n = 0;
  push(key: number, val: number) { if (this.n === this.k.length) { const k = new Float64Array(this.n * 2), v = new Int32Array(this.n * 2); k.set(this.k); v.set(this.v); this.k = k; this.v = v; } const { k, v } = this; let i = this.n++; while (i) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; } k[i] = key; v[i] = val; }
  key = 0;
  pop(): number { const { k, v } = this, r = v[0]; this.key = k[0]; const n = --this.n; if (n) { const lk = k[n], lv = v[n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && k[c + 1] < k[c]) c++; if (k[c] >= lk) break; k[i] = k[c]; v[i] = v[c]; i = c; } k[i] = lk; v[i] = lv; } return r; }
}

/** the notes of a search, one place per half edge, kept for the next one: what is not marked with the number of the running search is old */
const make = (n: number) => ({ cost: new Float64Array(n), prev: new Int32Array(n), src: new Int32Array(n), seen: new Uint32Array(n), done: new Uint32Array(n) });
let notes = make(0), round = 0;
function board(n: number) { if (notes.cost.length < n) notes = make(Math.ceil(n * 1.3)); return notes; }

/** One Dijkstra from all sources to all targets (source costs included), which makes stop-to-stop map matching exact and cheap. */
export function search(g: Graph, sources: Spot[], targets: Spot[], o: SearchOptions): (Found | null)[] {
  const { cost: D, prev, src, seen, done } = board(g.edges * 2), now = ++round, heap = new Heap(), best: ({ cost: number; via: number; source: number } | null)[] = targets.map(() => null), on = new Map<number, number[]>();
  targets.forEach((t, i) => { const l = on.get(t.h); if (l) l.push(i); else on.set(t.h, [i]); });
  const reach = (i: number, cost: number, via: number, source: number) => { const b = best[i]; if (!b || cost < b.cost) best[i] = { cost, via, source }; };
  sources.forEach((q, i) => {
    const w = o.weight(q.h), L = g.elen[q.h >> 1]; if (w === Infinity) return; for (const t of on.get(q.h) ?? []) if (targets[t].s >= q.s - 0.5) reach(t, q.cost + Math.max(0, targets[t].s - q.s) * w + targets[t].cost, -1, i);
    const c = q.cost + (L - q.s) * w; if (seen[q.h] !== now || c < D[q.h]) { seen[q.h] = now; D[q.h] = c; prev[q.h] = -1; src[q.h] = i; heap.push(c, q.h); }
  });
  // a source edge may be entered again from its start (loops), which needs its own label: keep it simple and forbid it
  while (heap.n) {
    const h = heap.pop(), c = heap.key; if (done[h] === now) continue; done[h] = now; if (c > o.max || best.every((b) => b && b.cost <= c)) break; const end = g.heading(h, true);
    for (let k = g.head[g.to[h]]; k >= 0; k = g.next[k]) {
      const w = o.weight(k); if (w === Infinity) continue; const t = o.turn(h, k, k === (h ^ 1) ? Math.PI : angleDelta(end, g.heading(k, false))); if (t === Infinity) continue; const s = src[h];
      for (const i of on.get(k) ?? []) reach(i, c + t + targets[i].s * w + targets[i].cost, h, s);
      const q = c + t + g.elen[k >> 1] * w; if (done[k] !== now && (seen[k] !== now || q < D[k])) { seen[k] = now; D[k] = q; prev[k] = h; src[k] = s; heap.push(q, k); }
    }
  }
  return best.map((b, i) => { if (!b) return null; const path = [targets[i].h]; for (let h = b.via; h >= 0; h = prev[h]) path.push(h); path.reverse(); return { target: i, source: b.source, cost: b.cost, path }; });
}

/** half edges that follow (dir 1) or lead to (dir -1) h as straight as possible, for `metres` */
export function straightOn(g: Graph, h: number, metres: number, ok: (h: number) => boolean, dir: 1 | -1, maxTurn = 1.2): number[] {
  const o: number[] = [], used = new Set([h >> 1]); let l = 0, c = h;
  while (l < metres) { let b = -1, ba = maxTurn; const n = dir > 0 ? g.to[c] : g.from(c); for (let k = g.head[n]; k >= 0; k = g.next[k]) { const q = dir > 0 ? k : k ^ 1; if (used.has(q >> 1) || !ok(q)) continue; const a = Math.abs(dir > 0 ? angleDelta(g.heading(c, true), g.heading(q, false)) : angleDelta(g.heading(q, true), g.heading(c, false))); if (a < ba) { ba = a; b = q; } } if (b < 0) break; used.add(b >> 1); o.push(b); l += g.elen[b >> 1]; c = b; }
  return dir > 0 ? o : o.reverse();
}
