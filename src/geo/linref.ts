/**
 * Where does the visible piece of a long segment lie on the whole segment?
 * Overture stores bridge / tunnel / level ranges as fractions of the full length, but a map tile only holds a clipped piece. Two
 * connectors inside the tile are enough to tell, and so are its true ends (a line that was cut ends in the margin of the tile). A metro
 * line often has neither, so we follow it into a much coarser tile that holds the long lines of a whole city in the bytes of half a block
 * (its points are some metres off, which does not matter here). Only small ways with bridges need the full neighbour; for the start of an
 * underpass or a crosswalk the estimate in roads.ts is good enough.
 */
import { BLOCK_Z } from '../contracts';
import { keyTile, tileKey, type Frame, type Rect } from './frame';
import { lineLength, locate, subLine } from './roads';
import { decode, type Feat, type TileSource } from './tiles';

interface Conn { connector_id: string; at: number }
/** "segment id # part" -> fraction of the full segment at both ends of the visible piece */
export type Placement = Map<string, [number, number]>;
const RANGED = ['level_rules', 'road_flags', 'rail_flags', 'width_rules', 'subclass_rules', 'access_restrictions'], MAX_TILES = 4;
/** zoom of the tiles in which long lines are followed: one or two serve a city */
export const LINES_Z = 11;
const bridged = (f: Feat) => /is_bridge/.test(String(f.p.road_flags ?? '')) && String(f.p.road_flags).includes('between":[');
type Tile = { seg: Map<string, number[][]>; at: Map<string, [number, number]>; r: Rect };
const within = (r: Rect, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1;

/** connectors lying on the line, in order */
function found(line: ArrayLike<number>, conns: Conn[], at: Map<string, [number, number]>, near = 1.3) {
  const o: { s: number; at: number }[] = []; let from = 0; for (const c of conns) { const p = at.get(c.connector_id); if (!p) continue; const q = locate(line, p[0], p[1], from); if (q.d < near) { o.push({ s: q.s, at: c.at }); from = q.s; } } return o;
}
/** the same with the true ends of the line */
function anchors(line: ArrayLike<number>, conns: Conn[], at: Map<string, [number, number]>, near: number, start: boolean, end: boolean) { let o = found(line, conns, at, near); const L = lineLength(line); if (start) o = [{ s: 0, at: 0 }, ...o.filter((q) => q.at > 1e-6 && q.s > 0.01)]; if (end) o = [...o.filter((q) => q.at < 1 - 1e-6 && q.s < L - 0.01), { s: L, at: 1 }]; return o; }
/** connectors far enough apart to extrapolate over `length` metres */
const enough = (f: { s: number; at: number }[], length: number) => f.length > 1 && f[f.length - 1].at - f[0].at > 1e-6 && f[f.length - 1].s - f[0].s >= Math.min(400, length * 0.25);

export async function placeSegments(src: TileSource, frame: Frame, key: number, segments: Feat[], connectors: Feat[], neighbours = true /* small ways may need them */): Promise<Placement> {
  const [kx, ky] = keyTile(BLOCK_Z, key), R = frame.rect(BLOCK_Z, kx, ky), ends = (l: ArrayLike<number>, r: Rect) => [within(r, l[0], l[1]), within(r, l[l.length - 2], l[l.length - 1])] as const;
  const out: Placement = new Map(), here = new Map(connectors.map((c) => [c.id, [c.parts[0][0], c.parts[0][1]] as [number, number]])), todo: { f: Feat; part: number; conns: Conn[] }[] = [];
  for (const f of segments) { if (f.type !== 2 || !RANGED.some((k) => String(f.p[k] ?? '').includes('between":['))) continue; const conns = f.json<Conn[]>('connectors') ?? []; f.parts.forEach((l, part) => { const [a, b] = ends(l, R); if (!enough(anchors(l, conns, here, 1.3, a, b), lineLength(l))) todo.push({ f, part, conns }); }); }
  if (!todo.length) return out; const ids = new Set(todo.map((t) => t.f.id)), wanted = new Set(todo.flatMap((t) => t.conns.map((c) => c.connector_id))), tiles = new Map<number, Promise<Tile | null>>();
  const tile = (z: number, x: number, y: number) => { const k = tileKey(z, x, y) * 32 + z; let p = tiles.get(k); if (!p) { p = (async () => { try { const b = await src.vector('transportation', z, x, y); if (!b) return null; const d = decode(b, frame, z, x, y, ['segment', 'connector'], (q, layer) => (layer === 'segment' ? ids : wanted).has(String(q.id))); return { r: frame.rect(z, x, y), seg: new Map((d.segment ?? []).map((f) => [f.id, f.parts])), at: new Map((d.connector ?? []).map((c) => [c.id, [c.parts[0][0], c.parts[0][1]] as [number, number]])) }; } catch { return null; } })(); tiles.set(k, p); } return p; };
  /** the tile that continues segment `f` beyond the point */
  const next = async (f: Feat, x: number, z: number) => { const [bx, by] = keyTile(BLOCK_Z, frame.blockAt(x, z)), d = BLOCK_Z - LINES_Z; if (!neighbours && (bx >> d !== kx >> d || by >> d !== ky >> d)) return null; /* a search does not fetch a quarter of a megabyte for the end of one line */ const T = await tile(LINES_Z, bx >> d, by >> d) ?? await tile(BLOCK_Z - 1, bx >> 1, by >> 1) /* a packed city from before */; return T?.seg.has(f.id) || !bridged(f) || !neighbours ? T : tile(BLOCK_Z, bx, by); };
  // ask for the first ones at the same time, a queue of round trips would take seconds
  await Promise.all(todo.flatMap(({ f, part }) => { const l = f.parts[part], n = l.length; const [a, b] = ends(l, R); return [a ? null : next(f, l[0], l[1]), b ? null : next(f, l[n - 2], l[n - 1])]; }));
  await Promise.all(todo.map(async ({ f, part, conns }) => { // side by side: a metro line alone can need four tiles in a row
    const own = f.parts[part], L = lineLength(own), at = new Map(here); let line = Array.from(own), lead = 0, [start, end] = ends(own, R), fwd = !end, back = !start;
    for (let n = 0; n < MAX_TILES && (fwd || back) && !enough(anchors(line, conns, at, 4, start, end), L); n++) {
      for (const dir of [1, -1]) {
        if (!(dir > 0 ? fwd : back)) continue; const e = line.length, ex = dir > 0 ? line[e - 2] : line[0], ez = dir > 0 ? line[e - 1] : line[1], T = await next(f, ex, ez); let grown = false;
        for (const c of T?.at ?? []) at.set(c[0], c[1]);
        for (const p of T?.seg.get(f.id) ?? []) { const q = locate(p, ex, ez, 0), l = lineLength(p); if (q.d > 14 /* coarse tiles are simplified */ || (dir > 0 ? l - q.s : q.s) < 2) continue; if (dir > 0) { line = [...line, ...subLine(p, q.s, l).slice(2)]; if (ends(p, T!.r)[1]) { end = true; fwd = false; } } else { if (ends(p, T!.r)[0]) { start = true; back = false; } const h = subLine(p, 0, q.s); lead += lineLength(h); line = [...h.slice(0, -2), ...line]; } grown = true; break; }
        if (!grown) { if (dir > 0) fwd = false; else back = false; }
      }
    }
    const c = anchors(line, conns, at, 4, start, end), a = c[0], b = c[c.length - 1]; if (!a || b.at - a.at < 1e-6) return; const per = (b.at - a.at) / (b.s - a.s), clamp = (v: number) => Math.min(1, Math.max(0, v)), r0 = clamp(a.at + (lead - a.s) * per), r1 = clamp(a.at + (lead + L - a.s) * per); if (r1 > r0 && Number.isFinite(per)) out.set(`${f.id}#${part}`, [r0, r1]);
  }));
  return out;
}
