/**
 * Where does the visible piece of a long segment lie on the whole segment?
 * Overture stores bridge / tunnel / level ranges as fractions of the full length, but a map tile only holds a clipped piece. Two
 * connectors inside the tile are enough to tell; a metro line often has none, so we follow it into the neighbouring tiles.
 */
import { BLOCK_Z } from '../contracts';
import { keyTile, type Frame } from './frame';
import { lineLength, locate, subLine } from './roads';
import { decode, type Feat, type TileSource } from './tiles';

interface Conn { connector_id: string; at: number }
/** "segment id # part" -> fraction of the full segment at both ends of the visible piece */
export type Placement = Map<string, [number, number]>;
const RANGED = ['level_rules', 'road_flags', 'rail_flags', 'width_rules', 'subclass_rules', 'access_restrictions'], MAX_TILES = 6;
type Tile = { seg: Map<string, number[][]>; at: Map<string, [number, number]> };

/** connectors lying on the line, in order */
function found(line: ArrayLike<number>, conns: Conn[], at: Map<string, [number, number]>) {
  const o: { s: number; at: number }[] = []; let from = 0; for (const c of conns) { const p = at.get(c.connector_id); if (!p) continue; const q = locate(line, p[0], p[1], from); if (q.d < 1.3) { o.push({ s: q.s, at: c.at }); from = q.s; } } return o;
}
/** connectors far enough apart to extrapolate over `length` metres */
const enough = (f: { s: number; at: number }[], length: number) => f.length > 1 && f[f.length - 1].at - f[0].at > 1e-6 && f[f.length - 1].s - f[0].s >= Math.min(400, length * 0.25);

export async function placeSegments(src: TileSource, frame: Frame, key: number, segments: Feat[], connectors: Feat[]): Promise<Placement> {
  const out: Placement = new Map(), here = new Map(connectors.map((c) => [c.id, [c.parts[0][0], c.parts[0][1]] as [number, number]])), todo: { f: Feat; part: number; conns: Conn[] }[] = [];
  for (const f of segments) { if (f.type !== 2 || !RANGED.some((k) => String(f.p[k] ?? '').includes('between":['))) continue; const conns = f.json<Conn[]>('connectors') ?? []; f.parts.forEach((l, part) => { if (!enough(found(l, conns, here), lineLength(l))) todo.push({ f, part, conns }); }); }
  if (!todo.length) return out; const ids = new Set(todo.map((t) => t.f.id)), wanted = new Set(todo.flatMap((t) => t.conns.map((c) => c.connector_id))), tiles = new Map<number, Promise<Tile | null>>();
  const tile = (k: number) => { let p = tiles.get(k); if (!p) { p = (async () => { try { const [x, y] = keyTile(BLOCK_Z, k), b = await src.vector('transportation', BLOCK_Z, x, y); if (!b) return null; const d = decode(b, frame, BLOCK_Z, x, y, ['segment', 'connector'], (q, layer) => (layer === 'segment' ? ids : wanted).has(String(q.id))); return { seg: new Map((d.segment ?? []).map((f) => [f.id, f.parts])), at: new Map((d.connector ?? []).map((c) => [c.id, [c.parts[0][0], c.parts[0][1]] as [number, number]])) }; } catch { return null; } })(); tiles.set(k, p); } return p; };
  for (const { f, part, conns } of todo) {
    const own = f.parts[part], L = lineLength(own), at = new Map(here); let line = Array.from(own), lead = 0, fwd = true, back = true;
    for (let n = 0; n < MAX_TILES && (fwd || back) && !enough(found(line, conns, at), L); n++) {
      for (const dir of [1, -1]) {
        if (!(dir > 0 ? fwd : back)) continue; const e = line.length, ex = dir > 0 ? line[e - 2] : line[0], ez = dir > 0 ? line[e - 1] : line[1], T = await tile(frame.blockAt(ex, ez)); let grown = false;
        for (const c of T?.at ?? []) at.set(c[0], c[1]);
        for (const p of T?.seg.get(f.id) ?? []) { const q = locate(p, ex, ez, 0), l = lineLength(p); if (q.d > 1.6 || (dir > 0 ? l - q.s : q.s) < 2) continue; if (dir > 0) line = [...line, ...subLine(p, q.s, l).slice(2)]; else { const h = subLine(p, 0, q.s); lead += lineLength(h); line = [...h.slice(0, -2), ...line]; } grown = true; break; }
        if (!grown) { if (dir > 0) fwd = false; else back = false; }
      }
    }
    const c = found(line, conns, at), a = c[0], b = c[c.length - 1]; if (!a || b.at - a.at < 1e-6) continue; const per = (b.at - a.at) / (b.s - a.s), clamp = (v: number) => Math.min(1, Math.max(0, v)), r0 = clamp(a.at + (lead - a.s) * per), r1 = clamp(a.at + (lead + L - a.s) * per); if (r1 > r0 && Number.isFinite(per)) out.set(`${f.id}#${part}`, [r0, r1]);
  }
  return out;
}
