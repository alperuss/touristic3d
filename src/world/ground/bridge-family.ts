/**
 * How the decks of a block belong together. Maps split one bridge into carriageways, cycle tracks and footways that lie side by
 * side; they must share one set of piers and one superstructure, and there must be no railing between them.
 */
import type { BridgeDef } from '../../contracts';
import type { BlockInput } from './block-surface';
import { stations, type Station } from './solid';

export interface Deck { d: BridgeDef; st: Station[]; L: number; W: number /* half width */; lead: Deck; /** only for leaders: middle and half width of the whole bridge, relative to the own centreline */ c: number; R: number; members: Deck[]; cutA: boolean; cutB: boolean }
export class Decks {
  readonly list: Deck[] = []; private grid = new Map<number, number[]>(); private readonly C = 32;
  constructor(b: BlockInput & { bridges: BridgeDef[] }) {
    const edge = (q: Station) => Math.min(b.w / 2 - Math.abs(q.x), b.d / 2 - Math.abs(q.z)) < 3;
    for (const d of b.bridges) { const st = stations(d.pts, b.cx, b.cz, 9); if (st.length < 2) continue; const k = { d, st, L: st[st.length - 1].s, W: Math.max(1.6, d.width) / 2, c: 0, R: 0, members: [] } as unknown as Deck; k.lead = k; k.cutA = edge(st[0]); k.cutB = edge(st[st.length - 1]); this.list.push(k); }
    this.list.forEach((k, i) => { const m = k.W + 10, C = this.C; for (let j = 0; j + 1 < k.st.length; j++) { const p = k.st[j], q = k.st[j + 1]; for (let gz = Math.floor((Math.min(p.z, q.z) - m) / C); gz <= Math.floor((Math.max(p.z, q.z) + m) / C); gz++) for (let gx = Math.floor((Math.min(p.x, q.x) - m) / C); gx <= Math.floor((Math.max(p.x, q.x) + m) / C); gx++) { const h = gz * 4096 + gx, l = this.grid.get(h); if (l) l.push(i, j); else this.grid.set(h, [i, j]); } } });
    // side by side for at least half of the shorter one: same bridge
    const order = [...this.list].sort((a, e) => e.L * e.W * (e.d.kind === 'foot' ? 0.2 : 1) - a.L * a.W * (a.d.kind === 'foot' ? 0.2 : 1));
    const run = (k: Deck) => k.d.id.split('~')[0];
    for (const a of order) for (const e of order) {
      if (e === a || e.lead !== e || a.lead !== a || e.members.length || e.d.id.startsWith('st') || e.L > a.L * 1.6 || (a.d.kind === 'foot' && e.d.kind !== 'foot') || run(e) === run(a) /* the next stretch of the same deck, not a neighbour */) continue; const same = !!a.d.name && a.d.name === e.d.name, gap = same ? 9 : 4.5, dy = same ? 9 : 3; let n = 0, all = 0, lo = 1e9, hi = -1e9;
      for (let i = 0; i < e.st.length; i += e.st.length > 24 ? 2 : 1) { const q = e.st[i], h = this.hit(q.x, q.z, a); all++; if (!h || Math.abs(h.o) > a.W + e.W + gap || Math.abs(h.y - q.y) > dy || Math.abs(h.tx * q.tx + h.tz * q.tz) < 0.9) continue; n++; lo = Math.min(lo, h.o - e.W); hi = Math.max(hi, h.o + e.W); }
      if (n < all * 0.5 || n < 2) continue; e.lead = a; a.members.push(e); const l0 = Math.min(a.c - a.R || -a.W, lo, -a.W), h0 = Math.max(a.c + a.R || a.W, hi, a.W); a.c = (l0 + h0) / 2; a.R = (h0 - l0) / 2;
    }
    for (const k of this.list) if (!k.R) k.R = k.W;
  }
  /** closest point of deck `of` (all decks except `not` when omitted): signed offset to its left, height, direction */
  hit(x: number, z: number, of: Deck | null, not?: Deck, y = 0, dy = 1e9): { o: number; y: number; tx: number; tz: number; deck: Deck } | null {
    const l = this.grid.get(Math.floor(z / this.C) * 4096 + Math.floor(x / this.C)); if (!l) return null; let b = 1e9, r: { o: number; y: number; tx: number; tz: number; deck: Deck } | null = null;
    for (let i = 0; i < l.length; i += 2) {
      const k = this.list[l[i]]; if (of ? k !== of : k === not) continue; const p = k.st[l[i + 1]], q = k.st[l[i + 1] + 1], dx = q.x - p.x, dz = q.z - p.z, L = Math.hypot(dx, dz) || 1e-6, t = ((x - p.x) * dx + (z - p.z) * dz) / (L * L); if (t < -0.02 && l[i + 1] === 0 || t > 1.02 && l[i + 1] === k.st.length - 2) continue; const u = Math.min(1, Math.max(0, t)), ex = x - p.x - dx * u, ez = z - p.z - dz * u, off = Math.abs((x - p.x) * dz - (z - p.z) * dx) / L; if (of && Math.abs(t - u) * L > 2 + off * 0.2) continue; /* beyond the end of this stretch, not beside it */ const d = Math.hypot(ex, ez) - (of ? 0 : k.W), yy = p.y + (q.y - p.y) * u; if (d >= b || Math.abs(yy - y) > dy) continue;
      b = d; r = { o: (ex * dz - ez * dx) / L >= 0 ? Math.hypot(ex, ez) : -Math.hypot(ex, ez), y: yy, tx: dx / L, tz: dz / L, deck: k };
    }
    return r;
  }
  /** middle and half width of the whole bridge at one station of its leader: members often run along for a part of the way only */
  extent(k: Deck, q: Station, dy = 9): { c: number; R: number } {
    let lo = -k.W, hi = k.W; for (const m of k.members) { const h = this.hit(q.x, q.z, m); if (!h || Math.abs(h.y - q.y) > dy || Math.abs(h.o) > k.W + m.W + 9) continue; lo = Math.min(lo, h.o - m.W); hi = Math.max(hi, h.o + m.W); }
    return { c: (lo + hi) / 2, R: (hi - lo) / 2 };
  }
  /** one set of towers and cables for all decks that cross side by side: middle and half width for the widest of them, null for the others */
  crown(k: Deck): { c: number; R: number } | null {
    const m = k.d.main; if (!m) return { c: k.c, R: k.R }; const run = (x: Deck) => x.d.id.split('~')[0], rank = (x: Deck) => (x.d.kind === 'road' ? 200 : x.d.kind === 'rail' ? 100 : 0) + x.d.width, s = Math.min(k.L, Math.max(0, (m[0] + m[1]) / 2)), q = k.st.reduce((a, b) => (Math.abs(b.s - s) < Math.abs(a.s - s) ? b : a)); let lo = -k.W, hi = k.W;
    for (const o of this.list) { if (o === k || !o.d.main || run(o) === run(k)) continue; const h = this.hit(q.x, q.z, o); if (!h || Math.abs(h.o) > k.W + o.W + 14 || Math.abs(h.y - q.y) > 10 || Math.abs(h.tx * q.tx + h.tz * q.tz) < 0.9) continue; const d = rank(o) - rank(k); if (d > 0.5 || (d > -0.5 && run(o) < run(k))) return null; lo = Math.min(lo, h.o - o.W); hi = Math.max(hi, h.o + o.W); }
    return { c: (lo + hi) / 2, R: (hi - lo) / 2 };
  }
  /** is the edge of `k` at this side joined by another deck, so that no railing may stand there? */
  joined(k: Deck, q: Station, side: number): boolean { const x = q.x + q.lx * side * (k.W + 0.45), z = q.z + q.lz * side * (k.W + 0.45), h = this.hit(x, z, null, k, q.y, 1.6); return !!h && Math.abs(h.o) < h.deck.W + 0.5; }
}
