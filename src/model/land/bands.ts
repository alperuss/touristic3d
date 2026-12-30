/**
 * The streets as a printed map draws them, for every view from above: a pale band with a fine edge along the middle line of each street, main roads
 * in a warm tone, tracks as thin dark lines. The bands never get thinner than a few pixels (the shader widens them, see Ways.ts), so a main road still
 * leads through the picture from kilometres away. Made from the street networks alone: a block needs neither houses nor ground for it. Runs in the land worker.
 */
import { RailClass, RoadClass, Walk, type NetBlock } from '../../contracts';
import { Pen, type LandMesh } from './pen';

type Lines = { kind: Uint8Array; geo: Uint32Array; v: Float32Array };
export interface WayInput { cx: number; cz: number; drive: Lines & { half: Float32Array; under?: Uint8Array }; walk: Lines; rail: Lines & { under: Uint8Array } }
/** `cuts`: index counts up to and including the main roads and tracks, the ordinary streets, everything */
export interface WayMesh extends LandMesh { cuts: number[]; /** per corner: half width, least pixels, extra pixels, place in the pile */ lens: Float32Array }
export const wayInput = (n: NetBlock, cx: number, cz: number): WayInput => ({ cx, cz, drive: { kind: n.drive.kind, geo: n.drive.geo, v: n.drive.v, half: n.drive.half, under: n.drive.under }, walk: { kind: n.walk.kind, geo: n.walk.geo, v: n.walk.v }, rail: { kind: n.rail.kind, geo: n.rail.geo, v: n.rail.v, under: n.rail.under } });

/** sRGB: what the bands are printed in */
export const INK = { main: 0xf1d79b, second: 0xf6e7c3, street: 0xfcfbf6, foot: 0xf4eee1, edge: 0x9d927d, edgeMain: 0xb1884b, track: 0x7a8596, tram: 0x8d97a6 };
/** half width in metres (0 = as the map says), least half width in pixels, edge in pixels, place in the pile, rank for `cuts` */
interface Style { half: number; px: number; edge: number; ink: number; rim: number; lay: number; rank: 0 | 1 | 2 }
const ROAD: Record<number, Style> = {
  [RoadClass.Motorway]: { half: 0, px: 1.9, edge: 1.05, ink: INK.main, rim: INK.edgeMain, lay: 4, rank: 0 }, [RoadClass.Trunk]: { half: 0, px: 1.8, edge: 1.05, ink: INK.main, rim: INK.edgeMain, lay: 4, rank: 0 }, [RoadClass.Primary]: { half: 0, px: 1.6, edge: 1, ink: INK.main, rim: INK.edgeMain, lay: 4, rank: 0 },
  [RoadClass.Secondary]: { half: 0, px: 1.3, edge: 0.95, ink: INK.second, rim: INK.edgeMain, lay: 3.5, rank: 0 }, [RoadClass.Tertiary]: { half: 0, px: 1, edge: 0.85, ink: INK.street, rim: INK.edge, lay: 3, rank: 0 },
  [RoadClass.Residential]: { half: 0, px: 0.6, edge: 0.75, ink: INK.street, rim: INK.edge, lay: 2.5, rank: 1 }, [RoadClass.Service]: { half: 0, px: 0, edge: 0.55, ink: INK.street, rim: INK.edge, lay: 2, rank: 2 },
};
const FOOT: Partial<Record<Walk, Style>> = { [Walk.Pedestrian]: { half: 2.6, px: 0.5, edge: 0.65, ink: INK.foot, rim: INK.edge, lay: 2.2, rank: 1 }, [Walk.Steps]: { half: 1.1, px: 0, edge: 0.5, ink: INK.foot, rim: INK.edge, lay: 2, rank: 2 } };
const TRACK: Partial<Record<RailClass, Style>> = { [RailClass.Tram]: { half: 0.5, px: 0.55, edge: 0, ink: INK.tram, rim: 0, lay: 5, rank: 0 }, [RailClass.LightRail]: { half: 0.7, px: 0.6, edge: 0, ink: INK.track, rim: 0, lay: 5, rank: 0 }, [RailClass.Subway]: { half: 0.7, px: 0.6, edge: 0, ink: INK.track, rim: 0, lay: 5, rank: 0 }, [RailClass.Rail]: { half: 0.8, px: 0.65, edge: 0, ink: INK.track, rim: 0, lay: 5, rank: 0 }, [RailClass.Funicular]: { half: 0.7, px: 0.6, edge: 0, ink: INK.track, rim: 0, lay: 5, rank: 0 }, [RailClass.Monorail]: { half: 0.7, px: 0.6, edge: 0, ink: INK.track, rim: 0, lay: 5, rank: 0 } };
/** longest offset of a corner in half widths; the normals carry it as a part of this */
export const REACH = 1.6;

/** corners that matter from above: a hand's breadth on the ground, half a metre up and down */
export function plain(v: ArrayLike<number>, a: number, b: number, tol = 0.4): number[] {
  const n = b - a, keep = new Uint8Array(n), S: [number, number][] = [[0, n - 1]]; if (n < 2) return []; keep[0] = keep[n - 1] = 1;
  while (S.length) { const [i, j] = S.pop()!; let m = tol, k = -1; const p = (a + i) * 3, q = (a + j) * 3, dx = v[q] - v[p], dy = v[q + 1] - v[p + 1], dz = v[q + 2] - v[p + 2], L = dx * dx + dz * dz; for (let e = i + 1; e < j; e++) { const r = (a + e) * 3, x = v[r] - v[p], z = v[r + 2] - v[p + 2], t = L > 1e-6 ? Math.min(1, Math.max(0, (x * dx + z * dz) / L)) : 0, d = Math.max(Math.hypot(x - dx * t, z - dz * t), Math.abs(v[r + 1] - v[p + 1] - dy * t) * 0.8); if (d > m) { m = d; k = e; } } if (k > 0) { keep[k] = 1; S.push([i, k], [k, j]); } }
  const o: number[] = []; for (let i = 0; i < n; i++) if (keep[i]) { const r = (a + i) * 3, l = o.length; if (l && Math.hypot(v[r] - o[l - 3], v[r + 2] - o[l - 1]) < 0.05) continue; o.push(v[r], v[r + 1], v[r + 2]); } return o;
}
/** one band: two corners per point, pushed aside by the shader */
function band(P: Pen, E: number[], p: number[], half: number, px: number, extra: number, lay: number, ink: number, ox: number, oz: number, part = 0, end = 0.55 /* how far it goes on beyond its ends, in half widths: corners of crossings close */): void {
  const n = p.length / 3; if (n < 2) return; P.ink(ink, part); let last = -1;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1) * 3, b = Math.min(n - 1, i + 1) * 3, c = i * 3, u = [p[c] - p[a], p[c + 2] - p[a + 2]], w = [p[b] - p[c], p[b + 2] - p[c + 2]], lu = Math.hypot(u[0], u[1]), lw = Math.hypot(w[0], w[1]); if (!lu) { u[0] = w[0]; u[1] = w[1]; } if (!lw) { w[0] = u[0]; w[1] = u[1]; } const l0 = lu || lw || 1, l1 = lw || lu || 1;
    let sx = -(u[1] / l0 + w[1] / l1), sz = u[0] / l0 + w[0] / l1; const l = Math.hypot(sx, sz) || 1; sx /= l; sz /= l; const k = Math.min(1.45, 1 / Math.max(0.2, Math.abs(sx * -(w[1] / l1) + sz * (w[0] / l1)))) / REACH, e = (i ? (i === n - 1 ? end : 0) : -end) / REACH, dx = (w[0] / l1) * e, dz = (w[1] / l1) * e;
    const q = P.vert(p[c] - ox, p[c + 1], p[c + 2] - oz, sx * k + dx, 1, sz * k + dz); P.vert(p[c] - ox, p[c + 1], p[c + 2] - oz, -sx * k + dx, 1, -sz * k + dz); E.push(half, px, extra, lay, half, px, extra, lay); if (last >= 0) P.quad(last, q, q + 1, last + 1); last = q;
  }
}
export function buildWays(o: WayInput): WayMesh | null {
  const jobs: { p: number[]; s: Style; half: number }[][] = [[], [], []], take = (L: Lines, i: number, s: Style | undefined, half: number) => { if (s) jobs[s.rank].push({ p: plain(L.v, L.geo[i], L.geo[i + 1]), s, half }); };
  for (let i = 0; i < o.drive.kind.length; i++) if (!o.drive.under?.[i]) take(o.drive, i, ROAD[o.drive.kind[i]], Math.max(1.6, o.drive.half[i]));
  for (let i = 0; i < o.walk.kind.length; i++) { const s = FOOT[o.walk.kind[i] as Walk]; if (s) take(o.walk, i, s, s.half); }
  for (let i = 0; i < o.rail.kind.length; i++) if (!o.rail.under[i]) { const s = TRACK[o.rail.kind[i] as RailClass]; if (s) take(o.rail, i, s, s.half); }
  const P = new Pen(), E: number[] = [], cuts: number[] = []; for (const l of jobs) { for (const { p, s, half } of l) { if (s.edge) band(P, E, p, half, s.px, s.edge, s.rank ? 0 : 0.5, s.rim, o.cx, o.cz, 0, 0); band(P, E, p, half, s.px, 0, s.lay, s.ink, o.cx, o.cz, 1); } cuts.push(P.nx); }
  return P.nx ? { ...P.done(), cuts, lens: Float32Array.from(E) } : null;
}
