/**
 * Everything that is not simply lying on the land: which edges are on a deck, which are underground, the shape of every bridge,
 * viaduct, ramp and flight of stairs, and the rail tracks. Needs only the street edges, water and terrain, so the networks can
 * use it before (and without) the ground being built: `decksOf(ctx)` is computed once per context.
 *
 * Heights: a deck line is an elastic band under tension, held at its ends by the land, pushed up by what passes below
 * (roads, tracks, water, lower decks) as far as the permitted slope allows.
 */
import type { BridgeDef, RailDef } from '../contracts';
import type { BlockContext } from './context';
import { HUMPED, humpAt } from '../world/landmarks/hero/table';
import { arc, hyp, inRings, lengths, ribbon } from './polyops';
import { SegGrid, isFootClass, type RoadEdge } from './roads';
import { area2, type Feat } from './tiles';

/** where an edge runs */
export const enum Place { Land, Deck, Under /* not visible from the street */ }

/** Sorts the edges into land, decks and underground; the raw tags (bridge, tunnel, level) are too patchy to be used one by one. */
export function placeEdges(ctx: BlockContext): Map<string, Place> {
  const out = new Map<string, Place>(), at = new Map<string, RoadEdge[]>(), link = (k: string, e: RoadEdge) => { const l = at.get(k); if (l) l.push(e); else at.set(k, [e]); };
  const odd: RoadEdge[] = [];
  for (const e of ctx.edges) {
    if (e.kind === 'water') { out.set(e.id, Place.Under); continue; }
    link(e.a, e); link(e.b, e);
    // a "tunnel" at level 0 is a passage through a building; real tunnels carry a level below zero
    if (e.tunnel) { out.set(e.id, e.kind === 'road' && e.level === 0 ? Place.Land : Place.Under); continue; }
    if (e.bridge) { out.set(e.id, Place.Deck); continue; }
    if (e.kind === 'rail') { out.set(e.id, e.level > 0 ? Place.Deck : e.cls === 'subway' && e.level < 0 ? Place.Under : Place.Land); continue; }
    if (e.level === 0 || (e.level < 0 && e.car)) { out.set(e.id, Place.Land); continue; }
    if (e.level < -1) { out.set(e.id, Place.Under); continue; }
    odd.push(e);
  }
  // Paths at level -1: an underpass when it slips below a street, otherwise just a path under a bridge. Level > 0: part of a deck when joined to one, a corridor inside a building when not.
  let cars: SegGrid | null = null; const seen = new Set<string>();
  const under = (e: RoadEdge) => {
    if (!cars) { cars = new SegGrid(24); ctx.edges.forEach((c, i) => { if (c.car && c.level === 0 && !c.bridge && !c.tunnel) for (let k = 2; k < c.pts.length; k += 2) cars!.add(c.pts[k - 2], c.pts[k - 1], c.pts[k], c.pts[k + 1], i); }); }
    for (let k = 2; k < e.pts.length; k += 2) { const x = e.pts[k - 2], z = e.pts[k - 1], dx = e.pts[k] - x, dz = e.pts[k + 1] - z, l = hyp(dx, dz); if (l > 1 && cars.ray(x + (dx / l) * 0.4, z + (dz / l) * 0.4, dx / l, dz / l, l - 0.8) < l - 0.81) return true; }
    return false;
  };
  for (const e0 of odd) {
    if (seen.has(e0.id)) continue; const sg = Math.sign(e0.level), part = [e0]; seen.add(e0.id); let deck = false, land = 0, inside = 0, len = 0;
    for (let i = 0; i < part.length; i++) for (const k of [part[i].a, part[i].b]) for (const o of at.get(k)!) {
      if (o.bridge) deck = true; else if (!o.tunnel && o.level === 0 && o.cls !== 'steps') land++;
      if (!seen.has(o.id) && !o.bridge && !o.tunnel && Math.sign(o.level) === sg && o.kind === 'road' && (sg > 0 || !o.car)) { seen.add(o.id); part.push(o); }
    }
    let p: Place;
    if (sg < 0) p = part.some(under) ? Place.Under : Place.Land;
    else {
      for (const e of part) { len += e.len; if (isFootClass(e.cls)) inside += e.freeL < 2 && e.freeR < 2 ? e.len : 0; }
      const car = part.some((e) => e.car), high = Math.max(...part.map((e) => e.level)) > 1;
      p = deck ? Place.Deck : car ? (high && !land ? Place.Under : Place.Land) : high || !land || inside > len * 0.5 ? Place.Under : Place.Land;
    }
    for (const e of part) out.set(e.id, p);
  }
  // a short stretch without tags between two decks of the same street is a gap in the map, not a landing
  for (const [k0, l0] of at) for (const d of l0) {
    if (d.kind !== 'road' || out.get(d.id) !== Place.Deck) continue; const run: RoadEdge[] = []; let k = k0, len = 0;
    while (len < 120) { const e = at.get(k)!.find((o) => o !== d && !run.includes(o) && o.kind === 'road' && (o.id.slice(0, 36) === d.id.slice(0, 36) || (!!d.name && o.name === d.name)) && o.cls !== 'steps' && !o.tunnel); if (!e) break; if (out.get(e.id) === Place.Deck) { for (const o of run) out.set(o.id, Place.Deck); break; } if (out.get(e.id) !== Place.Land || at.get(k)!.some((o) => o !== e && o !== d && !run.includes(o) && o.kind === 'road' && out.get(o.id) === Place.Land)) break; run.push(e); len += e.len; k = e.a === k ? e.b : e.a; }
  }
  return out;
}
export const STREAM: Record<string, number> = { river: 12, canal: 8, stream: 2, ditch: 1.6, drain: 1.6, moat: 8, tidal_channel: 4 };
/** raster of water, 3 m pixels, with a margin: 1 = polygon, 2 = stream drawn as a line */
export class Wet {
  private n: number; private m: number; private g: Uint8Array; private d: Uint8Array; private readonly px = 3; private x0: number; private z0: number;
  constructor(ctx: BlockContext) {
    const M = 60; this.x0 = ctx.rect.x0 - M; this.z0 = ctx.rect.z0 - M; this.n = Math.ceil((ctx.rect.x1 - ctx.rect.x0 + 2 * M) / this.px); this.m = Math.ceil((ctx.rect.z1 - ctx.rect.z0 + 2 * M) / this.px); this.g = new Uint8Array(this.n * this.m); this.d = new Uint8Array(this.n * this.m);
    const hit: number[] = [];
    const poly = (rings: number[][], v = 1) => { let lo = Infinity, hi = -Infinity; for (const r of rings) for (let i = 1; i < r.length; i += 2) { lo = Math.min(lo, r[i]); hi = Math.max(hi, r[i]); }
      for (let j = Math.max(0, Math.floor((lo - this.z0) / this.px)); j < Math.min(this.m, (hi - this.z0) / this.px); j++) { const z = this.z0 + (j + 0.5) * this.px; hit.length = 0; for (const r of rings) for (let i = 0, k = r.length - 2; i < r.length; k = i, i += 2) { const a = r[k + 1], b = r[i + 1]; if (a <= z !== b <= z) hit.push(r[k] + ((z - a) / (b - a)) * (r[i] - r[k])); } hit.sort((a, b) => a - b); for (let k = 0; k + 1 < hit.length; k += 2) { const a = Math.max(0, Math.ceil((hit[k] - this.x0) / this.px - 0.5)), b = Math.min(this.n - 1, Math.floor((hit[k + 1] - this.x0) / this.px - 0.5)); if (b >= a) { if (v === 1) this.g.fill(1, j * this.n + a, j * this.n + b + 1); else for (let q = j * this.n + a; q <= j * this.n + b; q++) this.g[q] ||= v; }; } } };
    for (const p of [...ctx.sea, ...ctx.inland]) poly(p);
    for (const f of ctx.water) if (f.type === 2 && f.cls in STREAM && !(Number(f.p.level) < 0) && !f.tags.tunnel) for (const p of f.parts) ribbon(p, STREAM[f.cls] / 2 + 1, (r) => poly([r], 2));
    // grown by three pixels, first along the rows, then along the columns
    const { n, m, g, d } = this, t = new Uint8Array(n * m); for (let z = 0; z < m; z++) for (let x = 0, k = 0, o = z * n; x < n + 3; x++) { if (x < n && g[o + x]) k = 7; if (k > 0) { k--; if (x >= 3) t[o + x - 3] = 1; } }
    for (let z = 0; z < m; z++) { const a = Math.max(0, z - 3), b = Math.min(m - 1, z + 3); for (let v = a; v <= b; v++) { const o = z * n, q = v * n; for (let x = 0; x < n; x++) d[o + x] |= t[q + x]; } }
  }
  private at(g: Uint8Array, x: number, z: number) { const i = Math.floor((x - this.x0) / this.px), j = Math.floor((z - this.z0) / this.px); return i >= 0 && j >= 0 && i < this.n && j < this.m && g[j * this.n + i] > 0; }
  private any(g: Uint8Array, p: number[]) { for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], n = Math.max(1, Math.ceil(hyp(dx, dz) / 2)); for (let k = 0; k <= n; k++) if (this.at(g, p[i - 2] + (dx * k) / n, p[i - 1] + (dz * k) / n)) return true; } return false; }
  /** in water of a polygon / of any kind */
  poly(x: number, z: number) { const i = Math.floor((x - this.x0) / this.px), j = Math.floor((z - this.z0) / this.px); return i >= 0 && j >= 0 && i < this.n && j < this.m && this.g[j * this.n + i] === 1; }
  water(x: number, z: number) { return this.at(this.g, x, z); }
  near(p: number[]) { return this.any(this.d, p); }
  crosses(p: number[]) { return this.any(this.g, p); }
}

export const wetOf = (ctx: BlockContext): Wet => { let w = WET.get(ctx); if (!w) WET.set(ctx, (w = new Wet(ctx))); return w; };
const WET = new WeakMap<BlockContext, Wet>();

// --- lines of decks -------------------------------------------------------------------------
type Fam = 'car' | 'foot' | 'rail';
interface Piece { e: RoadEdge; s0: number; s1: number; rev: boolean }
interface Line { pieces: Piece[]; pts: number[]; cum: Float64Array; len: number; fam: Fam; steep: boolean; tram: boolean; hw: number; l: number; r: number; level: number; weight: number; group: Group | null }
/** One real structure: a centre line with several streets, tracks and footways on it. Width data in bins of BIN metres. */
/** fixed height at a distance along a deck; `rim`: at the block border, agreed with the neighbour block */
interface Hold { s: number; y: number; rim?: boolean }
interface Group {
  id: string; lines: Line[]; main: Line; pts: number[]; cum: Float64Array; len: number; level: number; weight: number; fam: Fam; steep: boolean;
  n: number; d: number; h: Float64Array /* heights at stations i*d */; off: number;
  L: Float32Array; R: Float32Array; cL: Float32Array; cR: Float32Array; // deck edge and kerb, left and right of the centre line
  ramp: [number, number]; // length of the approach on land that was added at each end
  /** water span of a bridge that goes on beyond the block border, along pts */
  over?: [number, number]; great?: ReturnType<typeof great>; exact?: boolean /* pylons are mapped */; tower?: { top: number; stone: boolean };
  hold: Hold[]; joins: { s: number; g: Group; t: number }[];
  need: Float64Array; easy: Float64Array /* wishes that only gentle slopes may fulfil */; ground: Float64Array;
}
/** height of a deck of this level over the land; upper railway levels are lower than two road storeys */
export const storey = (fam: Fam, lv: number) => (fam === 'rail' ? 5.6 + 3.6 * (lv - 1) : 5.6 * lv);
const BIN = 3, famOf = (e: RoadEdge): Fam => (e.kind === 'rail' ? 'rail' : isFootClass(e.cls) ? 'foot' : 'car'), TRAM = new Set(['tram', 'light_rail']);
const RANK: Record<string, number> = { motorway: 6, trunk: 5, primary: 4, secondary: 3, tertiary: 2, residential: 1, unclassified: 1, living_street: 1 };
/** steepest slope a deck may take to clear an obstacle / to give ships room */
const steepest = (g: Group) => (g.steep ? 0.62 : g.fam === 'rail' ? (g.main.tram ? 0.07 : 0.035) : g.fam === 'foot' ? 0.16 : 0.105), gentle = (g: Group) => (g.steep ? 0.62 : g.fam === 'rail' ? 0.02 : g.fam === 'foot' ? 0.05 : 0.034);

function project(p: ArrayLike<number>, cum: ArrayLike<number>, x: number, z: number): { s: number; o: number; d: number; ux: number; uz: number } {
  let bd = Infinity, bs = 0, bo = 0, bx = 1, bz = 0;
  for (let i = 2; i < p.length; i += 2) {
    const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], l = cum[i / 2] - cum[i / 2 - 1]; if (l < 1e-6) continue; const px = x - p[i - 2], pz = z - p[i - 1], t = Math.min(1, Math.max(0, (px * dx + pz * dz) / (l * l))), ex = px - dx * t, ez = pz - dz * t, d = ex * ex + ez * ez;
    if (d < bd - 1e-9) { bd = d; bs = cum[i / 2 - 1] + t * l; bx = dx / l; bz = dz / l; bo = (px * dz - pz * dx) / l; }
  }
  return { s: bs, o: bo, d: Math.sqrt(bd), ux: bx, uz: bz }; // o > 0: left of the line
}

/** joins deck edges to long lines: at every node the straightest partner of the same kind goes on */
function linesOf(edges: RoadEdge[]): Line[] {
  const at = new Map<string, { i: number; end: 0 | 1 }[]>(), next = new Map<string, { i: number; end: 0 | 1 }>(); edges.forEach((e, i) => { for (const [k, end] of [[e.a, 0], [e.b, 1]] as const) { const l = at.get(k); if (l) l.push({ i, end }); else at.set(k, [{ i, end }]); } });
  const out = (i: number, end: 0 | 1): [number, number] => { const p = edges[i].pts, n = p.length; let k = end ? n - 4 : 2; const x = p[end ? n - 2 : 0], z = p[end ? n - 1 : 1]; while (k > 0 && k < n - 2 && hyp(p[k] - x, p[k + 1] - z) < 3) k += end ? -2 : 2; const l = hyp(p[k] - x, p[k + 1] - z) || 1; return [(p[k] - x) / l, (p[k + 1] - z) / l]; };
  for (const l of at.values()) {
    const c: { a: number; b: number; q: number }[] = []; for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) { const e = edges[l[a].i], f = edges[l[b].i]; if (e === f || famOf(e) !== famOf(f) || (e.cls === 'steps') !== (f.cls === 'steps')) continue; const [ax, az] = out(l[a].i, l[a].end), [bx, bz] = out(l[b].i, l[b].end), q = -(ax * bx + az * bz) + (e.cls === f.cls ? 0.06 : 0) + (e.seg === f.seg ? 0.05 : 0); if (q > 0.6) c.push({ a, b, q }); }
    c.sort((p, q) => q.q - p.q); const used = new Set<number>(); for (const { a, b } of c) if (!used.has(a) && !used.has(b)) { used.add(a); used.add(b); next.set(`${l[a].i}|${l[a].end}`, l[b]); next.set(`${l[b].i}|${l[b].end}`, l[a]); }
  }
  const used = new Uint8Array(edges.length), res: Line[] = [];
  for (let i0 = 0; i0 < edges.length; i0++) {
    if (used[i0]) continue; let i = i0, back: 0 | 1 = 0; for (;;) { const o = next.get(`${i}|${back}`); if (!o || o.i === i0) break; i = o.i; back = (1 - o.end) as 0 | 1; }
    const pts: number[] = [], pieces: Piece[] = []; let end = (1 - back) as 0 | 1, s = 0, hw = 0, l = 0, r = 0, lv = 0;
    for (;;) {
      used[i] = 1; const e = edges[i], rev = end === 0; for (let k = 0; k < e.pts.length; k += 2) { const q = rev ? e.pts.length - 2 - k : k, n = pts.length; if (n && hyp(pts[n - 2] - e.pts[q], pts[n - 1] - e.pts[q + 1]) < 0.02) continue; if (n) s += hyp(pts[n - 2] - e.pts[q], pts[n - 1] - e.pts[q + 1]); pts.push(e.pts[q], e.pts[q + 1]); }
      const s0 = pieces.length ? pieces[pieces.length - 1].s1 : 0; pieces.push({ e, s0, s1: s, rev }); hw += e.hw * (s - s0); l += (rev ? e.sr : e.sl) * (s - s0); r += (rev ? e.sl : e.sr) * (s - s0); lv += Math.max(1, e.level) * (s - s0);
      const o = next.get(`${i}|${end}`); if (!o || used[o.i]) break; i = o.i; end = (1 - o.end) as 0 | 1;
    }
    if (pts.length < 4 || s < 0.3) continue; const e = pieces[0].e, fam = famOf(e), rail = fam === 'rail';
    res.push({ pieces, pts, cum: lengths(pts), len: s, fam, steep: e.cls === 'steps', tram: TRAM.has(e.cls), hw: rail ? 2.1 : hw / s, l: rail ? 0 : l / s, r: rail ? 0 : r / s, level: Math.round(lv / s), weight: s * (fam === 'car' ? 1 + 0.35 * Math.max(...pieces.map((p) => RANK[p.e.cls] ?? 0)) : rail ? 1.6 : 0.35), group: null });
  }
  return res;
}

/** Puts parallel lines that are close together (carriageways, tracks, footways of one bridge) onto one deck. */
function groupsOf(lines: Line[], lands: (l: Line) => [number, number][] /* ends that meet the land */ = () => []): Group[] {
  const order = lines.slice().sort((a, b) => b.weight - a.weight), groups: Group[] = [], box = (p: number[], m: number) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < p.length; i += 2) { a = Math.min(a, p[i]); c = Math.max(c, p[i]); b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]); } return [a - m, b - m, c + m, d + m]; }, boxes = new Map(lines.map((l) => [l, box(l.pts, 0)]));
  for (const main of order) {
    if (main.group) continue; const g = { id: main.pieces[0].e.id, lines: [main], main, pts: main.pts, cum: main.cum, len: main.len, level: main.level, weight: main.weight, fam: main.fam, steep: main.steep, ramp: [0, 0], hold: [], joins: [] } as unknown as Group; main.group = g; groups.push(g);
    let ext: [number, number] = [0, 0]; const cover: { s0: number; s1: number; a: number; b: number; car: boolean }[] = [], put = (l: Line, S: { s: number; o: number; rev: boolean }[]) => { for (let i = 0; i < S.length; i++) { const { s, o, rev } = S[i], side = l.fam === 'car' ? 0.25 : l.fam === 'rail' ? 1 : 0.2, a = Math.max(rev ? l.r : l.l, side), b = Math.max(rev ? l.l : l.r, side); cover.push({ s0: s - 3.1, s1: s + 3.1, a: o + l.hw, b: o - l.hw, car: l.fam === 'car' }, { s0: s - 3.1, s1: s + 3.1, a: o + l.hw + a, b: o - l.hw - b, car: false }); } };
    const S0: { s: number; o: number; rev: boolean }[] = []; for (let s = 0; s <= main.len; s += BIN) S0.push({ s, o: 0, rev: false }); S0.push({ s: main.len, o: 0, rev: false }); put(main, S0);
    let hi = main.hw + main.l, lo = -main.hw - main.r; const B = box(main.pts, 45);
    if (!main.steep) for (let again = true; again;) {
      again = false; for (const c of order) {
        if (c.group || c.steep) continue; const b = boxes.get(c)!; if (b[0] > B[2] || b[2] < B[0] || b[1] > B[3] || b[3] < B[1]) continue; if (Math.abs(c.level - main.level) > 0 && c.fam !== 'foot' && main.fam !== 'foot') continue;
        // a path that comes down to the street halfway is not on the viaduct; it would pull the trains down with it
        if (main.fam === 'rail' && c.fam !== 'rail' && lands(c).some(([x, z]) => { const q = project(main.pts, main.cum, x, z).s; return q > 60 && q < main.len - 60; })) continue;
        const n = Math.max(2, Math.ceil(c.len / BIN)), S: { s: number; o: number; rev: boolean }[] = []; let ok = 0, over0 = 0, over1 = 0;
        for (let k = 0; k <= n; k++) {
          const s = (c.len * k) / n, [x, z] = arc(c.cum, c.pts, s), [x1, z1] = arc(c.cum, c.pts, Math.min(c.len, s + 1)), [x0, z0] = arc(c.cum, c.pts, Math.max(0, s - 1)), dl = hyp(x1 - x0, z1 - z0) || 1, q = project(main.pts, main.cum, x, z), cos = ((x1 - x0) * q.ux + (z1 - z0) * q.uz) / dl; if (Math.abs(cos) < 0.93) continue;
          let e = q.s; const m = main.pts.length; if (q.s <= 0) e = (x - main.pts[0]) * q.ux + (z - main.pts[1]) * q.uz; else if (q.s >= main.len - 1e-6) e = main.len + (x - main.pts[m - 2]) * q.ux + (z - main.pts[m - 1]) * q.uz; if (e < -30 || e > main.len + 30) continue;
          const gap = Math.max(q.o - c.hw - hi, lo - q.o - c.hw); if (gap > 3) continue; ok++; S.push({ s: e, o: q.o, rev: cos < 0 }); over0 = Math.min(over0, e); over1 = Math.max(over1, e - main.len);
        }
        if (ok < (n + 1) * 0.72) continue; c.group = g; g.lines.push(c); put(c, S); ext = [Math.min(ext[0], over0), Math.max(ext[1], over1)]; const os = S.map((q) => q.o).sort((a, b) => a - b), o = os[os.length >> 1]; hi = Math.max(hi, o + c.hw + (c.fam === 'foot' ? 0.2 : 0)); lo = Math.min(lo, o - c.hw - (c.fam === 'foot' ? 0.2 : 0)); again = true;
      }
    }
    // longer members stretch the deck
    const e0 = -ext[0] > 0.5 ? -ext[0] : 0, e1 = ext[1] > 0.5 ? ext[1] : 0; if (e0 || e1) { g.pts = stretch(main.pts, e0, e1); g.cum = lengths(g.pts); g.len = g.cum[g.cum.length - 1]; }
    const nb = Math.max(1, Math.ceil(g.len / BIN)); g.L = new Float32Array(nb).fill(NaN); g.R = new Float32Array(nb).fill(NaN); g.cL = new Float32Array(nb).fill(NaN); g.cR = new Float32Array(nb).fill(NaN);
    for (const c of cover) for (let i = Math.max(0, Math.floor((c.s0 + e0) / BIN)); i <= Math.min(nb - 1, Math.floor((c.s1 + e0) / BIN)); i++) { if (c.car) { g.cL[i] = Number.isNaN(g.cL[i]) ? c.a : Math.max(g.cL[i], c.a); g.cR[i] = Number.isNaN(g.cR[i]) ? -c.b : Math.max(g.cR[i], -c.b); } else { g.L[i] = Number.isNaN(g.L[i]) ? c.a : Math.max(g.L[i], c.a); g.R[i] = Number.isNaN(g.R[i]) ? -c.b : Math.max(g.R[i], -c.b); } }
    g.weight = g.lines.reduce((s, l) => s + l.weight, 0); if (g.lines.some((l) => l.fam === 'car')) g.fam = 'car';
  }
  return groups;
}
function stretch(p: number[], a: number, b: number): number[] {
  const n = p.length, o = p.slice(); if (a) { const l = hyp(p[0] - p[2], p[1] - p[3]) || 1; o[0] += ((p[0] - p[2]) / l) * a; o[1] += ((p[1] - p[3]) / l) * a; } if (b) { const l = hyp(p[n - 2] - p[n - 4], p[n - 1] - p[n - 3]) || 1; o[n - 2] += ((p[n - 2] - p[n - 4]) / l) * b; o[n - 1] += ((p[n - 1] - p[n - 3]) / l) * b; } return o;
}

/** Solves tension + bending + springs for one line (symmetric matrix with two side bands). */
function relax(n: number, d: number, stiff: number, w: Float64Array, t: Float64Array): Float64Array {
  const a = new Float64Array(n), b = new Float64Array(n), c = new Float64Array(n), y = new Float64Array(n), k = 1 / d, q = (stiff * stiff) / (d * d * d);
  for (let i = 0; i < n; i++) { a[i] = w[i] + 1e-7; y[i] = w[i] * t[i] + 1e-7 * t[i]; }
  for (let i = 0; i + 1 < n; i++) { a[i] += k; a[i + 1] += k; b[i] -= k; }
  for (let i = 0; i + 2 < n; i++) { a[i] += q; a[i + 1] += 4 * q; a[i + 2] += q; b[i] -= 2 * q; b[i + 1] -= 2 * q; c[i] += q; }
  for (let i = 0; i < n; i++) { // LDL^T in place: b,c become the multipliers
    if (i > 0) { const m = b[i - 1] / a[i - 1]; a[i] -= m * b[i - 1]; if (i < n - 1) b[i] -= m * c[i - 1]; y[i] -= m * y[i - 1]; }
    if (i > 1) { const m = c[i - 2] / a[i - 2]; a[i] -= m * c[i - 2]; y[i] -= m * y[i - 2]; }
  }
  for (let i = n - 1; i >= 0; i--) { let s = y[i]; if (i + 1 < n) s -= b[i] * y[i + 1]; if (i + 2 < n) s -= c[i] * y[i + 2]; y[i] = s / a[i]; } return y;
}

interface Stairs { pieces: Piece[]; pts: number[]; cum: Float64Array; len: number; y: [number, number]; hw: number; id: string; name?: string }
const heightAt = (g: Group, s: number) => { const f = Math.min(g.n - 1.000001, Math.max(0, s / g.d)), i = Math.floor(f); return g.h[i] + (g.h[i + 1] - g.h[i]) * (f - i); };

export interface DeckIndex {
  place: Map<string, Place>; bridges: BridgeDef[]; rails: RailDef[];
  /** surface height of a street or track that is on a deck, a ramp or stairs at (x,z); undefined where it lies on the land */
  y(edgeId: string, x: number, z: number): number | undefined;
  /** stretches of decks that lie almost on the land, for the ground to continue the street below them */
  low: { p: number[]; car: boolean; h: number }[];
}
const CACHE = new WeakMap<BlockContext, DeckIndex>();
/** decks, ramps, stairs and tracks of a block; computed once */
export function decksOf(ctx: BlockContext): DeckIndex { let d = CACHE.get(ctx); if (!d) CACHE.set(ctx, (d = buildDecks(ctx))); return d; }

/** heights where bridges leave the block over wide water, found by `prepareDecks` with a look into the next block */
export const HINTS = new WeakMap<BlockContext, { x: number; z: number; y: number }[]>();

function buildDecks(ctx: BlockContext): DeckIndex {
  const place = placeEdges(ctx), R = ctx.rect, wet = wetOf(ctx), at = new Map<string, RoadEdge[]>(); for (const e of ctx.edges) if (e.kind !== 'water') for (const k of [e.a, e.b]) { const l = at.get(k); if (l) l.push(e); else at.set(k, [e]); }
  const deck = ctx.edges.filter((e) => e.kind !== 'water' && place.get(e.id) === Place.Deck), index = new Map<string, { g: Group; s0: number; s1: number }[]>(), low: DeckIndex['low'] = [];
  const down = (k: string) => at.get(k)!.some((e) => e.kind !== 'rail' && e.cls !== 'steps' && place.get(e.id) === Place.Land), groups = groupsOf(linesOf(deck), (l) => l.pieces.flatMap((p) => [p.e.a, p.e.b].filter(down).map((k): [number, number] => (k === p.e.a ? [p.e.pts[0], p.e.pts[1]] : [p.e.pts[p.e.pts.length - 2], p.e.pts[p.e.pts.length - 1]])))), same = (a: RoadEdge, b: RoadEdge) => (a.kind === 'rail') === (b.kind === 'rail'), posOf = (e: RoadEdge, k: string): [number, number] => (k === e.a ? [e.pts[0], e.pts[1]] : [e.pts[e.pts.length - 2], e.pts[e.pts.length - 1]]);
  // --- stairs that hang on a deck --------------------------------------------------------
  const onDeck = new Map<string, Group[]>(); for (const g of groups) for (const l of g.lines) for (const p of l.pieces) for (const k of [p.e.a, p.e.b]) { const q = onDeck.get(k); if (!q) onDeck.set(k, [g]); else if (!q.includes(g)) q.push(g); }
  const stairEdges: RoadEdge[] = [], seen = new Set<string>(), todo = [...onDeck.keys()]; while (todo.length) for (const e of at.get(todo.pop()!) ?? []) if (e.cls === 'steps' && place.get(e.id) === Place.Land && !seen.has(e.id)) { seen.add(e.id); stairEdges.push(e); todo.push(e.a, e.b); }
  const stairs: Stairs[] = linesOf(stairEdges).map((l) => ({ pieces: l.pieces, pts: l.pts, cum: l.cum, len: l.len, y: [NaN, NaN], hw: l.hw, id: l.pieces[0].e.id, name: l.pieces[0].e.name })), endOf = (s: { pieces: Piece[] }, k: 0 | 1) => { const p = s.pieces[k ? s.pieces.length - 1 : 0]; return (k === 1) !== p.rev ? p.e.b : p.e.a; };
  // --- where decks meet the land or each other -------------------------------------------
  const landed = (k: string, rail: boolean) => at.get(k)!.filter((e) => (e.kind === 'rail') === rail && place.get(e.id) === Place.Land && !seen.has(e.id));
  const link = (g: Group) => {
    g.hold = []; g.joins = []; const done = new Set<string>();
    for (const l of g.lines) for (const p of l.pieces) for (const k of [p.e.a, p.e.b]) {
      if (done.has(k)) continue; done.add(k); const [x, z] = posOf(p.e, k), q = project(g.pts, g.cum, x, z); if (landed(k, l.fam === 'rail').length) { g.hold.push({ s: q.s, y: ctx.y(x, z) + 0.03 }); }
      for (const o of onDeck.get(k)!) if (o !== g && at.get(k)!.some((e) => same(e, p.e))) { const t = project(o.pts, o.cum, x, z); g.joins.push({ s: q.s, g: o, t: t.s }); }
    }
  };
  // --- what passes below -----------------------------------------------------------------
  const grid = new SegGrid(24), below: { e: RoadEdge; x0: number }[] = []; ctx.edges.forEach((e) => { if (place.get(e.id) !== Place.Land || e.kind === 'water' || e.cls === 'steps') return; for (let k = 2; k < e.pts.length; k += 2) { grid.add(e.pts[k - 2], e.pts[k - 1], e.pts[k], e.pts[k + 1], below.length); } below.push({ e, x0: 0 }); });
  const thick = (g: Group) => (g.fam === 'foot' ? 0.45 : 0.95), clear = (e: RoadEdge) => (e.kind === 'rail' ? (TRAM.has(e.cls) ? 5 : 5.5) : isFootClass(e.cls) ? 2.5 : (RANK[e.cls] ?? 0) > 0 ? 5 : 4.2);
  const over: { g: Group; s: number; w: number; y: number; c: number /* clearance over the land */ }[] = [];
  const obstacles = (g: Group) => {
    for (const l of g.lines) {
      const ends = new Set(l.pieces.flatMap((p) => [p.e.a, p.e.b])); for (let i = 2; i < l.pts.length; i += 2) {
        const ax = l.pts[i - 2], az = l.pts[i - 1], dx = l.pts[i] - ax, dz = l.pts[i + 1] - az, len = hyp(dx, dz) || 1;
        for (const id of grid.query(Math.min(ax, ax + dx), Math.min(az, az + dz), Math.max(ax, ax + dx), Math.max(az, az + dz))) {
          const e = below[grid.owner[id]].e, k = id * 4, vx = grid.s[k + 2] - grid.s[k], vz = grid.s[k + 3] - grid.s[k + 1], det = vx * dz - vz * dx; if (Math.abs(det) < 1e-6) continue; if (ends.has(e.a) || ends.has(e.b)) continue;
          const px = grid.s[k] - ax, pz = grid.s[k + 1] - az, t = (vx * pz - vz * px) / det, u = (dx * pz - dz * px) / det; if (t < 0 || t > 1 || u < 0 || u > 1) continue; const x = ax + dx * t, z = az + dz * t, sin = Math.abs(det) / (len * (hyp(vx, vz) || 1));
          over.push({ g, s: project(g.pts, g.cum, x, z).s, w: Math.min(30, ((e.kind === 'rail' ? 2 : e.hw + 0.6) + 0.5) / Math.max(0.25, sin)), y: ctx.y(x, z) + clear(e) + thick(g), c: clear(e) + thick(g) });
        }
      }
    }
  };
  for (const g of groups) { link(g); obstacles(g); }

  // --- approaches: where a deck cannot rise enough on its own length, the street climbs before it ---
  const follow = (k0: string, e0: RoadEdge, max: number): { pieces: { e: RoadEdge; rev: boolean }[]; pts: number[]; len: number } => {
    const res = { pieces: [] as { e: RoadEdge; rev: boolean }[], pts: [] as number[], len: 0 }; let k = k0, prev = e0; const [ox, oz] = posOf(e0, k0); res.pts.push(ox, oz);
    while (res.len < max) {
      const l = at.get(k)!.filter((e) => e !== prev && e.kind !== 'water' && place.get(e.id) !== Place.Under), go = l.filter((e) => famOf(e) === famOf(prev) && place.get(e.id) === Place.Land && e.cls !== 'steps' && !seen.has(e.id)); if (l.length !== 1 || go.length !== 1) break; const e = go[0], rev = e.b === k, n = e.pts.length, q = res.pts, m = q.length;
      if (e.a === e.b || !inside(...posOf(e, rev ? e.a : e.b))) break; const ax = m >= 4 ? q[m - 2] - q[m - 4] : prev.b === k ? prev.pts[prev.pts.length - 2] - prev.pts[prev.pts.length - 4] : prev.pts[0] - prev.pts[2], az = m >= 4 ? q[m - 1] - q[m - 3] : prev.b === k ? prev.pts[prev.pts.length - 1] - prev.pts[prev.pts.length - 3] : prev.pts[1] - prev.pts[3], bx = rev ? e.pts[n - 4] - e.pts[n - 2] : e.pts[2] - e.pts[0], bz = rev ? e.pts[n - 3] - e.pts[n - 1] : e.pts[3] - e.pts[1]; if (ax * bx + az * bz < 0.8 * hyp(ax, az) * hyp(bx, bz)) break;
      for (let i = 2; i < n; i += 2) { const c = rev ? n - 2 - i : i; q.push(e.pts[c], e.pts[c + 1]); } res.pieces.push({ e, rev }); res.len += e.len; prev = e; k = rev ? e.a : e.b;
    }
    return res;
  };
  const inside = (x: number, z: number) => x > R.x0 && x < R.x1 && z > R.z0 && z < R.z1;
  const sorted = groups.slice().sort((a, b) => b.weight - a.weight);
  for (const g of sorted) {
    if (g.steep || g.hold.length === 0) continue; const slope = g.fam === 'rail' ? 0.03 : g.fam === 'foot' ? 0.09 : 0.075; let ext: ReturnType<typeof follow>[] = [];
    const lift = [0, 0]; for (const o of over) { if (o.g !== g) continue; const y0 = Math.min(...g.hold.filter((h) => h.s < g.len / 2).map((h) => h.y)), y1 = Math.min(...g.hold.filter((h) => h.s >= g.len / 2).map((h) => h.y)), a = o.y - y0 - slope * Math.max(0, o.s - o.w), b = o.y - y1 - slope * Math.max(0, g.len - o.s - o.w); if (Number.isFinite(a)) lift[0] = Math.max(lift[0], a); if (Number.isFinite(b)) lift[1] = Math.max(lift[1], b); }
    for (const side of [0, 1] as const) {
      const m = g.main, k = endOf(m, side), e = m.pieces[side ? m.pieces.length - 1 : 0].e; if (lift[side] < 0.5 || Math.abs(project(g.pts, g.cum, ...posOf(e, k)).s - (side ? g.len : 0)) > 0.6 || !landed(k, m.fam === 'rail').length) { ext.push({ pieces: [], pts: [], len: 0 }); continue; }
      const f = follow(k, e, lift[side] / slope + 12), want = Math.min(f.len, lift[side] / slope + 12); let L = want;
      // everything else that lands here has to climb along
      const others: { f: ReturnType<typeof follow>; e: RoadEdge }[] = []; for (const l of g.lines) if (l !== m) for (const q of [0, 1] as const) { const e2 = l.pieces[q ? l.pieces.length - 1 : 0].e, k2 = endOf(l, q), p2 = posOf(e2, k2), s = project(g.pts, g.cum, ...p2).s; if (Math.abs(s - (side ? g.len : 0)) > 14) continue; if (!landed(k2, l.fam === 'rail').length) continue; const f2 = follow(k2, e2, want); others.push({ f: f2, e: e2 }); L = Math.min(L, f2.len + (l.fam === 'foot' ? 6 : 0)); }
      if (L < 8) { ext.push({ pieces: [], pts: [], len: 0 }); continue; } f.len = L; ext.push(f); for (const o of others) for (const p of o.f.pieces) (index.get(p.e.id) ?? index.set(p.e.id, []).get(p.e.id)!).push({ g, s0: side ? -1 : 0, s1: 0 }); // range filled in below
    }
    if (!ext[0].len && !ext[1].len) continue; const [A, B] = ext, cut = (f: typeof A) => { if (!f.len) return [] as number[]; const c = lengths(f.pts), o: number[] = []; for (let i = 0; i < c.length; i++) { if (c[i] < f.len - 0.05) o.push(f.pts[i * 2], f.pts[i * 2 + 1]); else { o.push(...arc(c, f.pts, f.len)); break; } } return o; };
    const a = cut(A), b = cut(B), pts: number[] = []; for (let i = a.length - 2; i > 0; i -= 2) pts.push(a[i], a[i + 1]); pts.push(...g.pts); for (let i = 2; i < b.length; i += 2) pts.push(b[i], b[i + 1]);
    for (const o of over) if (o.g === g) o.s += A.len; const nb = g.L.length, n0 = Math.round(A.len / BIN), old = g.len; g.pts = pts; g.cum = lengths(pts); g.len = g.cum[g.cum.length - 1]; g.ramp = [A.len, B.len]; const n1 = Math.max(1, Math.ceil(g.len / BIN));
    for (const key of ['L', 'R', 'cL', 'cR'] as const) { const v = g[key], w = new Float32Array(n1); for (let i = 0; i < n1; i++) w[i] = v[Math.min(nb - 1, Math.max(0, i - n0))]; g[key] = w; }
    link(g); g.hold = g.hold.filter((h) => !(A.len && h.s < A.len + 14) && !(B.len && h.s > g.len - B.len - 14)); for (const [i, s] of [[0, 0], [1, g.len]] as const) if (ext[i].len) { const [x, z] = arc(g.cum, g.pts, s); g.hold.push({ s, y: ctx.y(x, z) + 0.03 }); }
    for (const [i, f] of ext.entries()) for (const p of f.pieces) (index.get(p.e.id) ?? index.set(p.e.id, []).get(p.e.id)!).push({ g, s0: i ? -1 : 0, s1: 0 });
    for (const l of index.values()) for (const q of l) if (q.g === g && q.s1 === 0) { if (q.s0 < 0) { q.s0 = A.len + old - 1; q.s1 = g.len; } else q.s1 = A.len + 1; }
  }
  for (const g of groups) for (const l of g.lines) for (const p of l.pieces) (index.get(p.e.id) ?? index.set(p.e.id, []).get(p.e.id)!).push({ g, s0: -Infinity, s1: Infinity });
  for (const g of groups) for (const j of g.joins) { const [x, z] = arc(g.cum, g.pts, j.s); j.t = project(j.g.pts, j.g.cum, x, z).s; }

  // --- stations and wishes ---------------------------------------------------------------
  let total = 0; const hints = HINTS.get(ctx) ?? [], spanOf = new Map<Group, number>(), reach = new Map<Group, [number, number]>(), canals: { g: Group; s0: number; s1: number }[] = [];
  for (const g of groups) {
    g.n = Math.max(3, Math.ceil(g.len / 5) + 1); g.d = g.len / (g.n - 1); g.off = total; total += g.n; g.need = new Float64Array(g.n).fill(-Infinity); g.easy = new Float64Array(g.n).fill(-Infinity); g.ground = new Float64Array(g.n); g.h = new Float64Array(g.n);
    g.great = great(ctx, g);
    const lv = Math.min(3, g.level), long = g.len - g.ramp[0] - g.ramp[1] > 90 && g.fam !== 'foot' && g.main.pieces.some((p) => p.e.level > 0);
    for (let i = 0; i < g.n; i++) { const [x, z] = arc(g.cum, g.pts, i * g.d); g.ground[i] = ctx.y(x, z); if (!wet.poly(x, z)) g.need[i] = g.ground[i] + 0.05; if (long) g.easy[i] = g.ground[i] + storey(g.fam, lv); }
    // water: ships and boats want to pass
    const m = Math.max(1, Math.round(g.len / 2)), st = g.len / m; let run = -1; for (let i = 0; i <= m + 1; i++) {
      const p = i <= m ? arc(g.cum, g.pts, i * st) : null, w = p !== null && wet.water(p[0], p[1]); if (w && run < 0) run = i; if (w || run < 0) continue; const s0 = run * st, s1 = (i - 1) * st, W = s1 - s0 + 2, mid = arc(g.cum, g.pts, (s0 + s1) / 2), poly = wet.poly(mid[0], mid[1]), y = poly ? ctx.waterY(mid[0], mid[1]) : ctx.y(mid[0], mid[1]) - 0.8; if (W < 30) canals.push({ g, s0: s0 - st, s1: s1 + st }); run = -1; if (W > (spanOf.get(g) ?? 0)) { spanOf.set(g, W); reach.set(g, [s0 - 1, s1 + 1]); }
      const c = W < 8 ? 0.8 : W < 30 ? (g.fam === 'foot' ? 2 : 2.4) : g.great ? g.great.h - thick(g) : Math.min(g.fam === 'foot' ? 9 : 65, Math.max(4, 0.085 * W)); /* no ship asks a footbridge for more */ for (let k = Math.max(0, Math.ceil(s0 / g.d)); k * g.d <= s1; k++) { const u = (2 * (k * g.d - s0)) / Math.max(1, s1 - s0) - 1, v = y + thick(g) + c * (1 - 0.3 * u * u); if (W < 30) g.need[k] = Math.max(g.need[k], Math.min(v, g.ground[k] + thick(g) + (W < 8 ? 1 : 1.6)), g.ground[k] + (g.steep ? 0 : 0.4 * (1 - u * u))); /* a canal bridge starts from the banks, whatever the noisy water level says */ else g.easy[k] = Math.max(g.easy[k], v); if (W >= 30) g.need[k] = Math.max(g.need[k], y + thick(g) + 0.7); }
    }
  }
  // a viaduct that ends in a tunnel runs level into the hillside: it neither climbs the slope above its mouth nor hangs loose
  for (const g of groups) if (g.fam === 'rail') for (const side of [0, 1] as const) {
    const k = endOf(g.main, side), [x, z] = posOf(g.main.pieces[side ? g.main.pieces.length - 1 : 0].e, k), i0 = side ? g.n - 1 : 0, e = [...g.easy].filter(Number.isFinite).sort((a, b) => a - b); if (!inside(x, z) || !e.length || g.hold.some((h) => Math.abs(h.s - i0 * g.d) < 40) || Math.abs(project(g.pts, g.cum, x, z).s - i0 * g.d) > 8 || !at.get(k)!.some((q) => q.kind === 'rail' && place.get(q.id) === Place.Under)) continue;
    const y = Math.min(g.ground[i0], e[e.length >> 1]); g.hold.push({ s: i0 * g.d, y }); for (let n = 0, i = i0; n * g.d < 220 && i >= 0 && i < g.n && g.ground[i] > y - 1; n++, i += side ? -1 : 1) g.need[i] = -Infinity;
  }
  for (const o of over) for (let i = Math.max(0, Math.floor((o.s - o.w) / o.g.d)); i <= Math.min(o.g.n - 1, Math.ceil((o.s + o.w) / o.g.d)); i++) o.g.need[i] = Math.max(o.g.need[i], o.y);
  // the line crosses the block border: both blocks have to come to the same height from what both can see
  for (const g of groups) for (let i = 2; i < g.pts.length; i += 2) {
    const ax = g.pts[i - 2], az = g.pts[i - 1], dx = g.pts[i] - ax, dz = g.pts[i + 1] - az; for (const [t, q] of [[(R.x0 - ax) / dx, 0], [(R.x1 - ax) / dx, 0], [(R.z0 - az) / dz, 1], [(R.z1 - az) / dz, 1]]) {
      if (!(t >= 0 && t < 1)) continue; const x = ax + dx * t, z = az + dz * t; if (q ? x < R.x0 - 1 || x > R.x1 + 1 : z < R.z0 - 1 || z > R.z1 + 1) continue; const s = g.cum[i / 2 - 1] + t * (g.cum[i / 2] - g.cum[i / 2 - 1]), hint = hints.find((h) => hyp(h.x - x, h.z - z) < 25); if (hint) { g.hold.push({ s, y: hint.y, rim: true }); continue; }
      // only what is the same in both blocks: the edge itself, not the average of the group
      const here = pieceAt(g, x, z), V = 27, near = g.hold.filter((h) => Math.abs(h.s - s) < V), lv = Math.min(3, Math.max(1, here.level)), wetHere = wet.poly(x, z); let y = ctx.y(x, z) + (here.level > 0 || wetHere ? (g.fam === 'foot' ? 3.2 : storey(g.fam, lv)) : 0.05); if (wetHere) y = canals.some((c) => c.g === g && s >= c.s0 && s <= c.s1) ? ctx.y(x, z) + thick(g) + 0.8 : Math.max(ctx.y(x, z) + 0.2, ctx.waterY(x, z) + (g.fam === 'foot' ? 5 : 8));
      if (wetHere && !canals.some((c) => c.g === g && s >= c.s0 && s <= c.s1)) { // the bridge goes on: how far the water reaches on both sides tells how high it stands and where its towers are
        const l = hyp(dx, dz) || 1, [a, b] = crossing(ctx, x, z, dx / l, dz / l), W = a + b, form = formOf(ctx, g, s); if (g.great) y = ctx.waterY(x, z) + g.great.h; else if (W > 150 && (form ? form !== 'beam' : W > 350 && (g.fam !== 'car' || (RANK[here.cls] ?? 0) > 2))) { y = Math.max(y, ctx.waterY(x, z) + thick(g) + Math.min(65, 0.085 * W)); g.over = [s - a, s + b]; }
      }
      for (const o of over) if (o.g === g && Math.abs(o.s - s) < V) y = Math.max(y, ctx.y(x, z) + o.c) /* the land beyond the border is not known here */; for (const h of near) y = Math.min(y, h.y + steepest(g) * 0.7 * Math.abs(h.s - s)); g.hold.push({ s, y, rim: true });
    }
  }
  // nothing holds it: loose ends stand on the land, or in the air when the map says so
  const held = new Set<Group>(), comp = (g0: Group) => { const l = [g0]; held.add(g0); for (let i = 0; i < l.length; i++) for (const j of l[i].joins) if (!held.has(j.g)) { held.add(j.g); l.push(j.g); } return l; };
  const top = new Map<Group, number>(); for (const g0 of groups) {
    if (held.has(g0)) continue; const c = comp(g0); if (c.some((g) => g.hold.length)) continue; const st = stairs.filter((s) => c.some((g) => ([0, 1] as const).some((k) => onDeck.get(endOf(s, k))?.includes(g))));
    for (const g of c) { const est = st.length ? st.reduce((a, s) => a + 0.5 * s.len, 0) / st.length : 0, base = Math.max(...g.ground); top.set(g, base + (st.length ? Math.min(6, Math.max(2.5, est)) : g.fam === 'foot' ? 0.1 : storey(g.fam, Math.min(3, g.level)))); if (!st.length && g.fam === 'foot') for (const s of [0, g.len]) g.hold.push({ s, y: g.ground[s ? g.n - 1 : 0] + 0.03 }); }
  }
  // --- how high can every station get? shortest paths from all fixed points, slope as cost ---
  const cone = (f: (g: Group) => number): Float64Array => {
    const o = new Float64Array(total).fill(Infinity), heap = new Heap(), push = (i: number, v: number) => { if (v < o[i] - 1e-6) { o[i] = v; heap.push(v, i); } }, own: Group[] = []; for (const g of groups) for (let i = 0; i < g.n; i++) own.push(g);
    const st = (g: Group, s: number) => g.off + Math.min(g.n - 1, Math.max(0, Math.round(s / g.d))), links = new Map<number, [number, number][]>(), add = (a: number, b: number, c: number) => { for (const [p, q] of [[a, b], [b, a]]) { const l = links.get(p); if (l) l.push([q, c]); else links.set(p, [[q, c]]); } };
    for (const g of groups) { for (const h of g.hold) push(st(g, h.s), h.y + f(g) * Math.abs(h.s - Math.round(h.s / g.d) * g.d)); for (const j of g.joins) add(st(g, j.s), st(j.g, j.t), 0); }
    for (const s of stairs) { const e = ([0, 1] as const).map((k) => { const key = endOf(s, k), g = onDeck.get(key)?.[0], x = s.pts[k ? s.pts.length - 2 : 0], z = s.pts[k ? s.pts.length - 1 : 1]; return g ? { i: st(g, project(g.pts, g.cum, x, z).s), y: 0 } : { i: -1, y: ctx.y(x, z) }; }); if (e[0].i >= 0 && e[1].i >= 0) add(e[0].i, e[1].i, 0.62 * s.len); else for (const [a, b] of [e, [e[1], e[0]]]) if (a.i >= 0 && b.i < 0) push(a.i, b.y + 0.62 * s.len); }
    for (let i = heap.pop(); i >= 0; i = heap.pop()) { const v = heap.last; if (v > o[i] + 1e-9) continue; const g = own[i], c = f(g) * g.d; if (i > g.off) push(i - 1, v + c); if (i < g.off + g.n - 1) push(i + 1, v + c); for (const [j, w] of links.get(i) ?? []) push(j, v + w); } return o;
  };
  const hard = cone(steepest), soft = cone((g) => ((spanOf.get(g) ?? 0) > 280 && g.fam !== 'rail' ? 0.05 : gentle(g))), solved = new Set<Group>();
  for (let round = 0; round < 3; round++) {
    const prev = new Map(groups.map((g) => [g, g.h.slice()])); solved.clear();
    for (const g of sorted) {
      const n = g.n, w = new Float64Array(n), t = new Float64Array(n), lo = new Float64Array(n); const wish = new Float64Array(n), R0 = reach.get(g); for (let i = 0; i < n; i++) wish[i] = Math.min(g.easy[i], soft[g.off + i]);
      if (R0) { const a = Math.max(0, Math.ceil(R0[0] / g.d)), b = Math.min(n - 1, Math.floor(R0[1] / g.d)), m = (a + b) >> 1; for (let i = m + 1; i <= b; i++) wish[i] = Math.min(wish[i], wish[i - 1]); for (let i = m - 1; i >= a; i--) wish[i] = Math.min(wish[i], wish[i + 1]); } // over water a deck rises to its middle and falls again, stairs along it make no waves
      for (let i = 0; i < n; i++) lo[i] = Math.max(Math.min(g.need[i], hard[g.off + i]), wish[i]);
      if (round) for (const o of groups) { if (o === g || o.level >= g.level || o.weight < 1) continue; for (let i = 0; i < n; i++) { const [x, z] = arc(g.cum, g.pts, i * g.d); if (!nearBox(o, x, z)) continue; const q = project(o.pts, o.cum, x, z), b = Math.min(o.L.length - 1, Math.floor(q.s / BIN)); if (q.o > 0 ? q.d > o.L[b] + 2 : q.d > o.R[b] + 2) continue; const f = Math.min(o.n - 1.001, q.s / o.d), k = Math.floor(f), v = prev.get(o)!, y = v[k] + (v[k + 1] - v[k]) * (f - k) + (o.fam === 'rail' ? 5.5 : o.fam === 'car' ? 5 : 2.5) + thick(g); lo[i] = Math.max(lo[i], Math.min(y, hard[g.off + i])); } }
      const tgt = top.get(g); for (let i = 0; i < n; i++) if (tgt !== undefined) { w[i] = 2e-3; t[i] = Math.min(tgt, hard[g.off + i]); }
      const hold = (s: number, y: number, k: number) => { const f = Math.min(n - 1.000001, Math.max(0, s / g.d)), i = Math.floor(f), a = f - i; for (const [q, c] of [[i, 1 - a], [i + 1, a]]) if (c > 0.02) { const W = k * c; t[q] = (t[q] * w[q] + y * W) / (w[q] + W); w[q] += W; } };
      for (const h of g.hold) hold(h.s, h.y, 60); for (const j of g.joins) if (solved.has(j.g)) hold(j.s, heightAt(j.g, j.t), 60);
      const stiff = g.steep ? 1 : g.fam === 'rail' ? 26 : g.fam === 'foot' ? 5 : 12; let h = relax(n, g.d, stiff, w, t); for (let k = 0; k < 7; k++) { const w2 = w.slice(), t2 = t.slice(); let any = false; for (let i = 0; i < n; i++) if (h[i] < lo[i] - 0.01) { any = true; const W = 3; t2[i] = (t[i] * w[i] + (lo[i] + 0.02) * W) / (w[i] + W); w2[i] += W; } if (!any) break; const act = h; h = relax(n, g.d, stiff, w2, t2); void act; for (let i = 0; i < n; i++) if (w2[i] > w[i]) lo[i] = Math.max(lo[i], -Infinity); if (k === 6) break; for (let i = 0; i < n; i++) if (w2[i] > w[i]) { w[i] = w2[i]; t[i] = t2[i]; lo[i] = -Infinity; } }
      g.h = tame(h, g.d, (g.steep ? 0.8 : steepest(g) * 1.15), [...g.hold, ...g.joins.filter((j) => solved.has(j.g)).map((j) => ({ s: j.s, y: heightAt(j.g, j.t) }))]); solved.add(g);
    }
  }
  for (const g of groups) humped(ctx, g);
  // --- stairs between the finished decks and the land ------------------------------------
  const stairIndex = new Map<string, { s: Stairs; p: Piece }>();
  for (const s of stairs) { for (const k of [0, 1] as const) { const x = s.pts[k ? s.pts.length - 2 : 0], z = s.pts[k ? s.pts.length - 1 : 1], g = onDeck.get(endOf(s, k))?.[0]; s.y[k] = g ? heightAt(g, project(g.pts, g.cum, x, z).s) : ctx.y(x, z); } for (const p of s.pieces) stairIndex.set(p.e.id, { s, p }); }

  const y = (id: string, x: number, z: number): number | undefined => {
    const st = stairIndex.get(id); if (st) { const s = project(st.s.pts, st.s.cum, x, z).s / st.s.len; return st.s.y[0] + (st.s.y[1] - st.s.y[0]) * s; }
    for (const q of index.get(id) ?? []) { const p = project(q.g.pts, q.g.cum, x, z); if (p.s < q.s0 || p.s > q.s1 || (q.s1 < Infinity && (p.s <= 0 || p.s >= q.g.len))) continue; return heightAt(q.g, p.s); } return undefined;
  };
  // --- output ----------------------------------------------------------------------------
  const names = ctx.infra.filter((f) => f.name && (f.sub === 'bridge' || f.cls === 'bridge' || f.cls === 'viaduct')), bridges: BridgeDef[] = [];
  // a footway that goes straight up is a lift, not a deck
  const lift = (g: Group) => g.fam === 'foot' && !g.steep && g.len < 9 && Math.abs(g.h[g.n - 1] - g.h[0]) > 0.7 * g.len;
  // pylons are mapped as buildings: they tell where the main span begins and ends
  const towers = ctx.buildings.map((b) => pylonOf(ctx, b)).filter((t) => !!t);
  for (const g of groups) if (g.great) { g.over = g.great.over; g.exact = true; } else if ((spanOf.get(g) ?? 0) > 60) {
    const o = (g.over ??= reach.get(g)!), near = g.fam === 'foot' ? [] : towers.map((t) => ({ t: t!, q: project(g.pts, g.cum, t!.x, t!.z) })).filter(({ q, t }) => q.s > 1 && q.s < g.len - 1 && q.d < Math.max(g.L[Math.min(g.L.length - 1, Math.floor(q.s / BIN))] || 0, g.R[Math.min(g.R.length - 1, Math.floor(q.s / BIN))] || 0) + 6 + t.half * 0.5).sort((a, b) => a.q.s - b.q.s); if (!near.length) continue;
    const a = near[0].q.s, b = near[near.length - 1].q.s, c = (o[0] + o[1]) / 2; g.exact = true; g.tower = { top: near[0].t.y + near[0].t.h, stone: near[0].t.half > 13 };
    g.over = b - a > 60 ? [a, b] : a < c ? [a, o[1] - Math.max(0, a - o[0])] : [o[0] + Math.max(0, o[1] - a), a];
  }
  for (const g of groups) if (!lift(g)) emit(ctx, g, names, wet, spanOf.get(g) ?? 0, bridges, low);
  for (const s of stairs) if (Math.abs(s.y[0] - s.y[1]) > 0.5) { const p: number[] = []; for (let i = 0; i < s.cum.length; i++) p.push(s.pts[i * 2], s.y[0] + ((s.y[1] - s.y[0]) * s.cum[i]) / s.len, s.pts[i * 2 + 1]); bridges.push({ id: `steps:${s.id}`, name: s.name, kind: 'foot', width: Math.max(1.6, s.hw * 2), thickness: 0.3, pts: p, overWater: false, span: s.len, sidewalk: 0 }); }
  return { place, bridges, rails: railsOf(ctx, place, y), y, low };
}
/**
 * Limits the slope of a finished profile to `c`: halfway between the highest limited line below it and the lowest one above it,
 * kept inside the cones of the fixed points. If the fixed points themselves ask for more, the slope between them is what it takes.
 */
function tame(h: Float64Array, d: number, c: number, hold: Hold[]): Float64Array {
  const n = h.length, A: (Hold & { k: number })[] = []; for (const q of hold.slice().sort((a, b) => a.s - b.s)) { const l = A[A.length - 1]; if (l && q.s - l.s < 9 && !(A.length === 1 && q.s > (n - 1) * d - 1)) { if (l.rim) continue; if (q.rim) A[A.length - 1] = { ...q, k: 1 }; else l.y = (l.y * l.k + q.y) / ++l.k; } else A.push({ ...q, k: 1 }); }
  for (let i = 1; i < A.length; i++) c = Math.max(c, (Math.abs(A[i].y - A[i - 1].y) / Math.max(1, A[i].s - A[i - 1].s)) * 1.01);
  let over = false; for (let i = 1; i < n && !over; i++) if (Math.abs(h[i] - h[i - 1]) > c * d + 1e-6) over = true; if (!over) return h;
  const lo = h.slice(), hi = h.slice(), k = c * d; for (let i = 1; i < n; i++) { lo[i] = Math.min(lo[i], lo[i - 1] + k); hi[i] = Math.max(hi[i], hi[i - 1] - k); } for (let i = n - 2; i >= 0; i--) { lo[i] = Math.min(lo[i], lo[i + 1] + k); hi[i] = Math.max(hi[i], hi[i + 1] - k); }
  for (let i = 0; i < n; i++) { let v = (lo[i] + hi[i]) / 2; for (const a of A) { const r = c * Math.abs(i * d - a.s) + 0.05; v = Math.min(a.y + r, Math.max(a.y - r, v)); } lo[i] = v; } return lo;
}
/** street edge of a group next to a point; the higher one where two meet */
function pieceAt(g: Group, x: number, z: number): RoadEdge { let b = g.main.pieces[0].e, bd = Infinity; for (const l of g.lines) for (const p of l.pieces) { const v = p.e.pts; for (let i = 2; i < v.length; i += 2) { const dx = v[i] - v[i - 2], dz = v[i + 1] - v[i - 1], t = Math.min(1, Math.max(0, ((x - v[i - 2]) * dx + (z - v[i - 1]) * dz) / (dx * dx + dz * dz || 1))), d = hyp(v[i - 2] + dx * t - x, v[i - 1] + dz * t - z); if (d < bd - 1.5 || (d < bd + 1.5 && p.e.level > b.level)) { bd = Math.min(d, bd); b = p.e; } else if (d < bd) { bd = d; if (p.e.level === b.level) b = p.e; } } } return b; }
const nearBox = (g: Group & { box?: number[] }, x: number, z: number) => { if (!g.box) { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < g.pts.length; i += 2) { a = Math.min(a, g.pts[i]); c = Math.max(c, g.pts[i]); b = Math.min(b, g.pts[i + 1]); d = Math.max(d, g.pts[i + 1]); } g.box = [a - 30, b - 30, c + 30, d + 30]; } return x > g.box[0] && z > g.box[1] && x < g.box[2] && z < g.box[3]; };

/** small binary heap of (value, item) */
class Heap {
  private v: number[] = []; private k: number[] = []; last = 0;
  push(v: number, k: number) { let i = this.v.length; this.v.push(v); this.k.push(k); while (i) { const p = (i - 1) >> 1; if (this.v[p] <= v) break; this.v[i] = this.v[p]; this.k[i] = this.k[p]; i = p; } this.v[i] = v; this.k[i] = k; }
  pop(): number { const n = this.v.length; if (!n) return -1; const r = this.k[0]; this.last = this.v[0]; const v = this.v.pop()!, k = this.k.pop()!; if (n > 1) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n - 1) break; if (c + 1 < n - 1 && this.v[c + 1] < this.v[c]) c++; if (this.v[c] >= v) break; this.v[i] = this.v[c]; this.k[i] = this.k[c]; i = c; } this.v[i] = v; this.k[i] = k; } return r; }
}

/** water in front of and behind a point on a line: both blocks at a border come to the same answer */
function crossing(ctx: BlockContext, x: number, z: number, tx: number, tz: number): [number, number] {
  const F = 1500, near = (ctx.shores ?? []).filter((p) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; const r = p[0]; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); b = Math.min(b, r[i + 1]); d = Math.max(d, r[i + 1]); } return Math.max(a, Math.min(x - F * tx, x + F * tx)) <= Math.min(c, Math.max(x - F * tx, x + F * tx)) && Math.max(b, Math.min(z - F * tz, z + F * tz)) <= Math.min(d, Math.max(z - F * tz, z + F * tz)); });
  const go = (k: number) => { let s = 0, last = 0; for (; s < F && s - last < 45 /* piers and islets of the bridge itself */; s += 6) if (near.some((p) => inRings(p, x + tx * k * s, z + tz * k * s))) last = s; return last; }; return [go(-1), go(1)];
}
/** buildings that are parts of a bridge: tall slim ones are its pylons (their height and place are known), low ones its piers and anchorages */
export function bridgePart(ctx: BlockContext, b: BlockContext['buildings'][number]): boolean {
  if (b.f.cls === 'bridge_structure') return true; const h = Number(b.f.p.height ?? 0); if (h < 30 || b.f.cls || b.f.name) return false; const c = mean(b.rings[0]); if (h < 2.2 * Math.sqrt(Math.abs(area2(b.rings[0])))) return false; return ctx.infra.some((f) => f.type === 3 && f.cls === 'bridge' && inRings(f.parts, c[0], c[1]));
}
const mean = (r: number[]): [number, number] => { let x = 0, z = 0; for (let i = 0; i < r.length; i += 2) { x += r[i]; z += r[i + 1]; } return [(2 * x) / r.length, (2 * z) / r.length]; };
function pylonOf(ctx: BlockContext, b: BlockContext['buildings'][number]): { x: number; z: number; y: number; h: number; half: number } | null {
  const h = Number(b.f.p.height ?? 0); if (h < 30 || !bridgePart(ctx, b)) return null; const [x, z] = mean(b.rings[0]); return { x, z, y: ctx.y(x, z), h, half: Math.sqrt(Math.abs(area2(b.rings[0]))) / 2 };
}
const FORM: Record<string, BridgeDef['form']> = { beam: 'beam', arch: 'arch', humpback: 'arch', truss: 'truss', cantilever: 'truss', suspension: 'suspension', 'cable-stayed': 'stayed' };
/** Great bridges are cut by block borders and seldom tagged in full: middle of the main span (lat, lon), its length, height of the deck over the water, colour of the steel. */
const GREAT: [number, number, number, number, NonNullable<BridgeDef['form']>, number][] = [
  [-33.85222, 151.21056, 503, 49, 'arch', 0x59646a], [37.81972, -122.47861, 1280, 67, 'suspension', 0xb2452f], [41.04556, 29.03444, 1074, 64, 'suspension', 0xb9bfc2], [41.09111, 29.06111, 1090, 64, 'suspension', 0xb9bfc2], [41.20278, 29.11167, 1408, 64, 'suspension', 0xc9ccca],
  [38.6892, -9.1771, 1013, 70, 'suspension', 0xa8402f], [35.6365, 139.7636, 570, 52, 'suspension', 0xe2e4e2], [22.3514, 114.0744, 1377, 62, 'suspension', 0xc6cac9], [40.8517, -73.9527, 1067, 65, 'suspension', 0x9aa2a4], [40.6066, -74.0447, 1298, 69, 'suspension', 0x97a3a6],
  [34.6162, 135.0216, 1991, 66, 'suspension', 0xa9b8b0], [53.7064, -0.45, 1410, 30, 'suspension', 0xcfcbc0], [47.49889, 19.04361, 202, 11, 'suspension', 0x7d8a80], [47.49028, 19.04889, 290, 12, 'suspension', 0xe8e8e4], [55.575, 12.8267, 490, 57, 'stayed', 0xc4c2ba], [-36.8292, 174.7458, 243, 43, 'truss', 0x8d989c],
];
/** gives the walks over a stepped stone bridge the line of its landmark model */
function humped(ctx: BlockContext, g: Group) {
  if (g.fam !== 'foot') return; const f = ctx.frame; for (const h of HUMPED) { const x0 = f.x(h.lon), z0 = f.z(h.lat); if (hyp(g.pts[0] - x0, g.pts[1] - z0) > 80) continue; const a = (h.heading * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), loc = (x: number, z: number): [number, number] => [(x - x0) * c + (z - z0) * s, -(x - x0) * s + (z - z0) * c], m = arc(g.cum, g.pts, g.len / 2), q = loc(m[0], m[1]);
    if (Math.abs(q[0]) > h.half + 8 || Math.abs(q[1]) > h.wide) continue; g.n = Math.max(3, Math.ceil(g.len / 1.2) + 1); g.d = g.len / (g.n - 1); g.ground = new Float64Array(g.n); g.h = new Float64Array(g.n);
    for (let i = 0; i < g.n; i++) { const [x, z] = arc(g.cum, g.pts, i * g.d), l = loc(x, z), y = ctx.y(x, z); g.ground[i] = y; g.h[i] = Math.abs(l[0]) > h.half || Math.abs(l[1]) > h.wide ? y + 0.05 : humpAt(h, l[0]) - f.a.y0; } }
}
/** the great bridge a deck belongs to: main span along pts and wanted height */
function great(ctx: BlockContext, g: Group): { over: [number, number]; h: number; form: NonNullable<BridgeDef['form']>; paint: number } | null {
  for (const [lat, lon, span, h, form, paint] of GREAT) { const x = ctx.frame.x(lon), z = ctx.frame.z(lat), n = g.cum.length; if (Math.abs(x - g.pts[0]) > 4000 || Math.abs(z - g.pts[1]) > 4000) continue; let q = project(g.pts, g.cum, x, z);
    if (q.s < 0.5 || q.s > g.len - 0.5) { const e = q.s < 1 ? 0 : 1, i = e ? n - 1 : 0, j = e ? n - 2 : 1, dx = g.pts[i * 2] - g.pts[j * 2], dz = g.pts[i * 2 + 1] - g.pts[j * 2 + 1], l = hyp(dx, dz) || 1, a = ((x - g.pts[i * 2]) * dx + (z - g.pts[i * 2 + 1]) * dz) / l; q = { ...q, s: e ? g.len + a : -a, d: Math.abs((x - g.pts[i * 2]) * dz - (z - g.pts[i * 2 + 1]) * dx) / l }; if (a > span) continue; }
    if (q.d < 90 && g.fam !== 'foot' || q.d < 45) return { over: [q.s - span / 2, q.s + span / 2], h, form, paint }; } return null;
}
/** structure of the mapped bridge outline below the deck */
function formOf(ctx: BlockContext, g: Group, s0?: number): BridgeDef['form'] {
  const S = g.over ? [0.5, 0.2, 0.8, 0.02, 0.98].map((t) => g.over![0] + (g.over![1] - g.over![0]) * t).filter((s) => s > 0 && s < g.len) : []; if (s0 !== undefined) S.unshift(s0, s0 - 20, s0 + 20);
  for (const s of [...S, g.len * 0.5, g.len * 0.3, g.len * 0.7]) { const [x, z] = arc(g.cum, g.pts, Math.min(g.len, Math.max(0, s))); for (const f of ctx.infra) { if (f.type !== 3 || f.cls !== 'bridge' || !inRings(f.parts, x, z)) continue; const m = /"bridge:structure":\s*"([a-z-]+)"/.exec(String(f.p.source_tags ?? '')), k = m && FORM[m[1]]; if (k) return k; } } return undefined;
}
/** cuts a deck into pieces of constant width */
function emit(ctx: BlockContext, g: Group, names: Feat[], wet: Wet, water: number, out: BridgeDef[], low: DeckIndex['low']) {
  const nb = g.L.length, runs: { a: number; b: number; L: number; R: number }[] = []; for (let i = 1; i < nb; i++) for (const k of ['L', 'R'] as const) if (Number.isNaN(g[k][i])) g[k][i] = g[k][i - 1]; for (let i = nb - 2; i >= 0; i--) for (const k of ['L', 'R'] as const) if (Number.isNaN(g[k][i])) g[k][i] = g[k][i + 1];
  for (let i = 0; i < nb; i++) { const r = runs[runs.length - 1], L = g.L[i], R = g.R[i]; if (r && Math.abs(r.L - L) < 0.9 && Math.abs(r.R - R) < 0.9) { r.b = i + 1; r.L = Math.max(r.L, L); r.R = Math.max(r.R, R); } else runs.push({ a: i, b: i + 1, L, R }); }
  for (let i = 0; i < runs.length;) { const r = runs[i]; if (runs.length > 1 && (r.b - r.a) * BIN < 15) { const p = runs[i - 1], q = runs[i + 1], t = !p ? q : !q ? p : Math.abs(p.L + p.R - r.L - r.R) < Math.abs(q.L + q.R - r.L - r.R) ? p : q; t.a = Math.min(t.a, r.a); t.b = Math.max(t.b, r.b); t.L = Math.max(t.L, r.L); t.R = Math.max(t.R, r.R); runs.splice(i, 1); i = Math.max(0, i - 1); } else i++; }
  const mid = arc(g.cum, g.pts, g.len / 2), e = g.main.pieces.reduce((a, p) => (p.e.name && (!a.name || p.e.len > a.len) ? p.e : a), g.main.pieces[0].e), f = names.find((n) => (n.type === 3 ? inRings(n.parts, mid[0], mid[1]) : n.type === 2 ? n.parts.some((p) => project(p, lengths(p), mid[0], mid[1]).d < 12) : false)), kind = g.fam === 'car' ? 'road' : g.fam;
  let rise = 0, wetH = 0, isWet = false; for (let i = 0; i < g.n; i++) { const [x, z] = arc(g.cum, g.pts, i * g.d); rise = Math.max(rise, g.h[i] - g.ground[i]); if (wet.water(x, z)) { isWet = true; wetH = Math.max(wetH, g.h[i] - ctx.waterY(x, z)); } }
  let form = g.great ? g.great.form : g.fam === 'rail' || isWet ? formOf(ctx, g) : undefined; if (form === 'arch' && !g.great && g.fam === 'rail' && g.level > 1) form = 'beam'; /* the arches carry the street below the railway */
  const most = form === 'stayed' ? Math.max(60, 9 * wetH) : form === 'suspension' ? Math.max(70, 18 * wetH) : form === 'arch' && wetH > 11 ? 10 * wetH : form === 'truss' ? Math.max(30, 6 * wetH) : 0; // tall decks span far
  const main: [number, number] | undefined = !g.over || !(g.exact || most > 0 || wetH > 20) ? undefined : ((c, l) => [c - l / 2, c + l / 2] as [number, number])((g.over[0] + g.over[1]) / 2, Math.min(g.over[1] - g.over[0], (!g.exact && most) || Infinity));
  const span = main ? main[1] - main[0] : isWet && most ? Math.min(water, most) : isWet ? (wetH > 20 || water < 28 ? water : Math.min(water, Math.max(12, Math.min(60, 7 * wetH)))) : Math.min(g.len, Math.max(12, Math.min(40, 6 * rise)));
  for (const [k, r] of runs.entries()) {
    const s0 = k ? r.a * BIN : 0, s1 = k < runs.length - 1 ? r.b * BIN : g.len, o = (r.L - r.R) / 2, S = [s0]; for (let i = Math.floor(s0 / g.d) + 1; i * g.d < s1 - 0.3; i++) if (i * g.d > s0 + 0.3) S.push(i * g.d); for (let i = 1; i < g.cum.length - 1; i++) if (g.cum[i] > s0 + 0.3 && g.cum[i] < s1 - 0.3) S.push(g.cum[i]); S.push(s1); S.sort((a, b) => a - b);
    const p: number[] = []; let last = -1; for (const s of S) { if (s - last < 0.25 && s !== s1) continue; last = s; const [x, z] = arc(g.cum, g.pts, s), [nx, nz] = normal(g, s); p.push(x + nx * o, heightAt(g, s), z + nz * o); }
    let sw = Infinity, kerb = false; for (let i = r.a; i < r.b; i++) if (!Number.isNaN(g.cL[i])) { kerb = true; sw = Math.min(sw, (r.L - g.cL[i] + r.R - g.cR[i]) / 2); }
    out.push({ id: runs.length > 1 ? `${g.id}~${k}` : g.id, name: f?.name ?? e.name, kind, width: r.L + r.R, thickness: Math.min(2.4, Math.max(g.fam === 'foot' ? 0.35 : 0.7, span / 24)), pts: thin(p), overWater: isWet, span, sidewalk: kerb && sw > 0.7 ? sw : 0, ...(form ? { form } : {}), ...(main ? { main: [main[0] - s0, main[1] - s0] as [number, number] } : {}), ...(g.tower ? { tower: g.tower } : {}), ...(g.great ? { paint: g.great.paint } : {}) });
  }
  // where the deck still lies on the land the street goes on below it
  const line = (p: number[], car: boolean, h: number) => { if (p.length >= 4) low.push({ p, car, h }); };
  for (const l of g.lines) { if (l.fam === 'rail') continue; let p: number[] = []; const n = Math.max(1, Math.round(l.len / 2)); for (let i = 0; i <= n; i++) { const [x, z] = arc(l.cum, l.pts, (l.len * i) / n), hh = heightAt(g, project(g.pts, g.cum, x, z).s) - ctx.y(x, z); if (hh < 0.5) p.push(x, z); else { line(p, l.fam === 'car', l.hw); p = []; } } line(p, l.fam === 'car', l.hw); }
}
function normal(g: Group, s: number): [number, number] { let i = 1; while (i < g.cum.length - 1 && g.cum[i] < s - 1e-4) i++; const f = (k: number): [number, number] => { const l = g.cum[k] - g.cum[k - 1] || 1; return [(g.pts[k * 2 + 1] - g.pts[k * 2 - 1]) / l, -(g.pts[k * 2] - g.pts[k * 2 - 2]) / l]; }, a = f(i); if (i < g.cum.length - 1 && Math.abs(g.cum[i] - s) < 1e-3) { const b = f(i + 1), k = 1 / Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]); return [(a[0] + b[0]) * k, (a[1] + b[1]) * k]; } return a; }
/** drops points of an xyz line that lie on it within 2 cm */
function thin(p: number[]): number[] {
  const n = p.length / 3; if (n < 3) return p; const keep = new Uint8Array(n), st: [number, number][] = [[0, n - 1]]; keep[0] = keep[n - 1] = 1;
  while (st.length) { const [a, b] = st.pop()!, dx = p[b * 3] - p[a * 3], dy = p[b * 3 + 1] - p[a * 3 + 1], dz = p[b * 3 + 2] - p[a * 3 + 2], l2 = dx * dx + dz * dz || 1e-9; let m = -1, md = 0.02; for (let i = a + 1; i < b; i++) { const ex = p[i * 3] - p[a * 3], ez = p[i * 3 + 2] - p[a * 3 + 2], t = (ex * dx + ez * dz) / l2, d = Math.max(hyp(ex - dx * t, ez - dz * t), Math.abs(p[i * 3 + 1] - p[a * 3 + 1] - dy * t)); if (d > md) { md = d; m = i; } } if (m > 0) { keep[m] = 1; st.push([a, m], [m, b]); } }
  const o: number[] = []; for (let i = 0; i < n; i++) if (keep[i]) o.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); return o;
}

// --- tracks -------------------------------------------------------------------------------------
function railsOf(ctx: BlockContext, place: Map<string, Place>, y: DeckIndex['y']): RailDef[] {
  const kindOf = (c: string): RailDef['kind'] => (TRAM.has(c) ? 'tram' : c === 'subway' ? 'subway' : c === 'funicular' ? 'funicular' : c === 'monorail' ? 'monorail' : 'rail'), out: RailDef[] = [], E = ctx.edges.filter((e) => e.kind === 'rail' && place.get(e.id) !== Place.Under);
  const all = new Map<string, RoadEdge[]>(); for (const e of E) { const k = `${kindOf(e.cls)}|${place.get(e.id)}`, l = all.get(k); if (l) l.push(e); else all.set(k, [e]); }
  for (const [k, l] of all) for (const c of linesOf(l)) { const n = Math.max(1, Math.ceil(c.len / 7)), S: number[] = []; for (let i = 0; i <= n; i++) S.push((c.len * i) / n); for (const v of c.cum) if (!S.some((s) => Math.abs(s - v) < 0.4)) S.push(v); S.sort((a, b) => a - b); const p: number[] = []; let j = 0; for (const s of S) { while (j < c.pieces.length - 1 && c.pieces[j].s1 < s) j++; const [x, z] = arc(c.cum, c.pts, s); p.push(x, y(c.pieces[j].e.id, x, z) ?? ctx.y(x, z), z); } out.push({ kind: k.split('|')[0] as RailDef['kind'], pts: thin(p), bridge: Number(k.split('|')[1]) === Place.Deck }); }
  return out;
}
void ribbon;
