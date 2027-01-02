/**
 * What an estimate has to know about water: a way that nobody has looked up yet must not lead across a river where there is no bridge.
 * A grid of land, water and bridges, read from the map of the whole city that is in the picture anyway. Pure.
 */

export const enum Sort { Land, Water, /** a bridge that people walk over */ Bridge, /** a bridge for cars alone */ Fast }
export interface ShoreGrid { x0: number; z0: number; /** metres */ step: number; n: number; m: number; /** Sort, row by row */ cell: Uint8Array }
interface Spot { x: number; z: number }
/** cells that come from cells: metres from the start, and where from */
interface Field { d: Float32Array; via: Int32Array; at: number }

/** m of street per m of distance, along a way that is bent already */
const WINDING = 1.22;
/** a pier, or a sight at the edge of the water: so far the nearest land may lie */
const OFF = 320;
const HOPS = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1], [-1, -1], [1, -1]] as const;

/** the grid for a trip: both ends with room to walk around them, never more than a few ten thousand squares */
export function gridFor(a: Spot, b: Spot, room = 2300, most = 210): Omit<ShoreGrid, 'cell'> {
  const x0 = Math.min(a.x, b.x) - room, z0 = Math.min(a.z, b.z) - room, w = Math.abs(a.x - b.x) + 2 * room, d = Math.abs(a.z - b.z) + 2 * room, step = Math.max(30, Math.max(w, d) / most); return { x0, z0, step, n: Math.ceil(w / step), m: Math.ceil(d / step) };
}

export class Shores {
  private fields = new Map<string, Field | null>();
  constructor(readonly g: ShoreGrid) {}
  private cell(x: number, z: number): number { const { x0, z0, step, n, m } = this.g, i = Math.floor((x - x0) / step), j = Math.floor((z - z0) / step); return i < 0 || j < 0 || i >= n || j >= m ? -1 : j * n + i; }
  private open(k: number, car: boolean) { const c = this.g.cell[k]; return c === Sort.Land || c === Sort.Bridge || (car && c === Sort.Fast); }
  /** The straight line leads over open water. What lies in front of the ends does not count: a pier stands in it */
  crosses(a: Spot, b: Spot, car = false): boolean {
    const L = Math.hypot(b.x - a.x, b.z - a.z), N = Math.ceil(L / (this.g.step * 0.5)), s = L / (N || 1); let run = 0, from = 0; const long = Math.max(70, this.g.step * 1.6);
    for (let i = 0; i <= N; i++) { const k = this.cell(a.x + ((b.x - a.x) * i) / (N || 1), a.z + ((b.z - a.z) * i) / (N || 1)); if (k >= 0 && !this.open(k, car)) { if (!run) from = i; run++; if (i < N) continue; } if (run && run * s > (from === 0 || i === N ? Math.max(long, 180) : long)) return true; run = 0; }
    return false;
  }
  /** the nearest square that one can stand on */
  private land(p: Spot, car: boolean): { k: number; off: number } | null {
    const { x0, z0, step, n, m } = this.g, c = this.cell(p.x, p.z); if (c < 0) return null; if (this.open(c, car)) return { k: c, off: 0 }; const R = Math.ceil(OFF / step), ci = c % n, cj = (c - ci) / n; let best = -1, off = OFF;
    for (let j = Math.max(0, cj - R); j <= Math.min(m - 1, cj + R); j++) for (let i = Math.max(0, ci - R); i <= Math.min(n - 1, ci + R); i++) { const d = Math.hypot(x0 + (i + 0.5) * step - p.x, z0 + (j + 0.5) * step - p.z); if (d < off && this.g.cell[j * n + i] === Sort.Land) { off = d; best = j * n + i; } } return best < 0 ? null : { k: best, off };
  }
  /** metres over land and bridges from a place to every other one */
  private field(p: Spot, car: boolean): Field | null {
    const key = this.key(p, car), old = this.fields.get(key); if (old !== undefined) return old; const s = this.land(p, car); if (!s) { this.fields.set(key, null); return null; }
    const { n, m, step, cell } = this.g, d = new Float32Array(n * m).fill(Infinity), via = new Int32Array(n * m).fill(-1), done = new Uint8Array(n * m), K: number[] = [], V: number[] = [];
    const push = (k: number, v: number) => { let i = K.length; K.push(k); V.push(v); while (i) { const q = (i - 1) >> 1; if (K[q] <= k) break; K[i] = K[q]; V[i] = V[q]; i = q; } K[i] = k; V[i] = v; };
    const pop = () => { const r = V[0], k = K.pop()!, v = V.pop()!, l = K.length; if (l) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= l) break; if (c + 1 < l && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; } return r; };
    d[s.k] = s.off; push(s.off, s.k); while (K.length) {
      const u = pop(); if (done[u]) continue; done[u] = 1; const i = u % n, j = (u - i) / n;
      for (const [a, b] of HOPS) { const x = i + a, y = j + b; if (x < 0 || y < 0 || x >= n || y >= m) continue; const v = y * n + x; if (done[v] || !this.open(v, car)) continue; if (a && b && cell[v] === Sort.Land && cell[u] === Sort.Land && !this.open(j * n + x, car) && !this.open(y * n + i, car)) continue; /* between two squares of water */ const c = d[u] + (a && b ? Math.SQRT2 : 1) * step; if (c < d[v]) { d[v] = c; via[v] = u; push(c, v); } }
    }
    const f = { d, via, at: s.k }; this.fields.set(key, f); if (this.fields.size > 8) this.fields.delete(this.fields.keys().next().value!); return f;
  }
  private key(p: Spot, car: boolean) { return `${Math.round(p.x)},${Math.round(p.z)}${car ? 'c' : ''}`; }

  /** Metres of street from a to b as far as the map of the city can tell. null = water lies between them and no bridge, undefined = it does not know. Asked for many places around one, that one comes first */
  metres(a: Spot, b: Spot, car = false): number | null | undefined {
    if (this.cell(a.x, a.z) < 0 || this.cell(b.x, b.z) < 0) return undefined; if (!this.crosses(a, b, car)) return Math.hypot(a.x - b.x, a.z - b.z) * 1.3; if (!this.fields.has(this.key(a, car)) && this.fields.has(this.key(b, car))) [a, b] = [b, a];
    const f = this.field(a, car), e = this.land(b, car); return !f || !e || !Number.isFinite(f.d[e.k]) ? null : Math.max(Math.hypot(a.x - b.x, a.z - b.z) * 1.3, (f.d[e.k] + e.off) * WINDING);
  }
  /** the same as a line on the map: x,z pairs from a to b */
  way(a: Spot, b: Spot, car = false): { length: number; pts: number[] } | null | undefined {
    const length = this.metres(a, b, car); if (length === undefined || length === null) return length; if (!this.crosses(a, b, car)) return { length, pts: [a.x, a.z, b.x, b.z] };
    const turn = !this.fields.has(this.key(a, car)), [s, t] = turn ? [b, a] : [a, b], f = this.field(s, car)!, { x0, z0, step, n } = this.g, p: Spot[] = [t]; for (let k = this.land(t, car)!.k; k >= 0; k = f.via[k]) p.push({ x: x0 + ((k % n) + 0.5) * step, z: z0 + (Math.floor(k / n) + 0.5) * step }); p.push(s);
    // a stair of squares becomes a few straight lines, as long as none of them gets wet
    const o: Spot[] = [p[0]]; for (let i = 0; i < p.length - 1;) { let j = p.length - 1; while (j > i + 1 && (Math.hypot(p[i].x - p[j].x, p[i].z - p[j].z) > 900 || this.crosses(p[i], p[j], car))) j--; o.push(p[j]); i = j; } if (!turn) o.reverse();
    return { length, pts: o.flatMap((q) => [q.x, q.z]) };
  }
}
