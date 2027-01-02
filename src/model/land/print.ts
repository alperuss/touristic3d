/**
 * The overview: what a map of the whole city shows, for every view from high above and for the streets whose blocks have not arrived yet.
 * Main roads, railways and woods from one or two tiles of the map, printed on the far land as one light mesh.
 *
 * The coarse tiles have lost the class of nearly every road, but not its rank: a road is in the tile of level 10 because it is a main road,
 * in the one of level 11 because it leads through a quarter. So the level alone says what a city map would draw.
 */
import earcut from 'earcut';
import { CELL_Z, Mat } from '../../contracts';
import { lineLength, simplify } from '../../geo/roads';
import { polygons, type Feat } from '../../geo/tiles';
import type { LandLook } from './palette';
import { Pen, type LandMesh } from './pen';

export const enum Rank { Main, Second, Street, Track }
/** x,z pairs in local metres */
export interface Road { p: number[]; rank: Rank; /** carries a class of its own */ sure: boolean; /** not for people on foot */ fast?: boolean }
export interface Green { rings: number[][]; mat: Mat.Grass | Mat.Wood }
/** `cells`: key of a cell, first vertex and number of vertices of its woods, the same of its roads */
export interface PrintMesh extends LandMesh { cells: Float64Array }
export interface PrintBox { x0: number; z0: number; x1: number; z1: number }
export interface Ground { /** height of the land */ y(x: number, z: number): number; /** metres to the waterline, negative on the water */ shore(x: number, z: number): number; cell(x: number, z: number): number; rect(cell: number): PrintBox }

const CLASS: Record<string, Rank> = { motorway: Rank.Main, trunk: Rank.Main, primary: Rank.Main, secondary: Rank.Second, tertiary: Rank.Street, residential: Rank.Street, unclassified: Rank.Street, living_street: Rank.Street, pedestrian: Rank.Street };
const SMALL = new Set(['footway', 'path', 'steps', 'cycleway', 'bridleway', 'track', 'service']), DEEP = 320 /* m from the shore: no bridge without a class is that long, but ferries are */, STRAIGHT = 0.9 /* cosine */, CREEP = 700 /* m */;
/** half width in metres, least half width and edge in pixels, place in the pile, colours of band and edge */
const STYLE: Record<Rank, [half: number, px: number, edge: number, lay: number, ink: number, rim: number]> = {
  [Rank.Main]: [11, 1.7, 0.75, 4, 0xf1d79b, 0xb1884b], [Rank.Second]: [8, 1.3, 0.7, 3.5, 0xf6e7c3, 0xb1884b], [Rank.Street]: [5.5, 0.95, 0.55, 3, 0xfcfbf6, 0x9d927d], [Rank.Track]: [1.2, 0.55, 0, 5, 0x7a8596, 0],
};
/** the shader pushes corners aside by the normal times this */
export const SPREAD = 1.6;

/** roads and railways of one tile; `inside` keeps what the neighbour has as well out */
export function readRoads(segments: Feat[], inside: (x: number, z: number) => boolean): Road[] {
  const out: Road[] = [], yard = new Set<number>(), at = (x: number, z: number) => Math.round(x / 30) * 1e6 + Math.round(z / 30), blank: Road[] = [];
  for (const f of segments) {
    if (f.type !== 2 || f.sub === 'water' || SMALL.has(f.cls)) continue; const rail = f.sub === 'rail'; if (rail && /subway|funicular/.test(f.cls)) continue;
    if (`${f.p.road_flags ?? ''}${f.p.rail_flags ?? ''}`.includes('is_tunnel') && [...(f.json<{ values?: string[]; between?: number[] }[]>('road_flags') ?? []), ...(f.json<{ values?: string[]; between?: number[] }[]>('rail_flags') ?? [])].some((q) => q.values?.includes('is_tunnel') && (!q.between || q.between[1] - q.between[0] > 0.5))) continue;
    for (const p of f.parts) {
      const r: Road = { p, rank: rail ? Rank.Track : CLASS[f.cls] ?? Rank.Street, sure: !!f.cls || rail, fast: rail || f.cls === 'motorway' || f.cls === 'trunk' }; if (rail && f.cls !== 'tram') for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], n = Math.ceil(Math.hypot(dx, dz) / 15) || 1; for (let k = 0; k <= n; k++) { const q = at(p[i - 2] + (dx * k) / n, p[i - 1] + (dz * k) / n); for (const o of [0, 1, -1, 1e6, -1e6]) yard.add(q + o); } }
      (r.sure ? out : blank).push(r);
    }
  }
  // what runs along the rails all the way is another track of the same yard
  for (const r of blank) { let on = yard.size > 0; for (let i = 0; i < r.p.length && on; i += 2) { on = yard.has(at(r.p[i], r.p[i + 1])); if (on && i) on = yard.has(at((r.p[i] + r.p[i - 2]) / 2, (r.p[i + 1] + r.p[i - 1]) / 2)); } if (!on) out.push(r); }
  goOn(out); const cut: Road[] = [];
  for (const r of out) { let p: number[] = []; for (let i = 2; i < r.p.length; i += 2) { const on = inside((r.p[i] + r.p[i - 2]) / 2, (r.p[i + 1] + r.p[i - 1]) / 2); if (on) { if (!p.length) p.push(r.p[i - 2], r.p[i - 1]); p.push(r.p[i], r.p[i + 1]); } if ((!on || i + 2 >= r.p.length) && p.length) { cut.push({ ...r, p: simplify(p, 5) }); p = []; } } } return cut;
}
/** Only long pieces kept their class. The short ones between them are the same road where it goes straight on. */
function goOn(roads: Road[]) {
  const ends = new Map<string, number[]>(), key = (p: number[], b: boolean) => { const i = b ? p.length - 2 : 0; return `${Math.round(p[i] / 3)},${Math.round(p[i + 1] / 3)}`; }, way = (p: number[], b: boolean) => { const n = p.length, i = b ? n - 2 : 0, j = b ? n - 4 : 2, l = Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]) || 1; return [(p[i] - p[j]) / l, (p[i + 1] - p[j + 1]) / l]; };
  roads.forEach((r, i) => { if (r.rank !== Rank.Track) for (const b of [false, true]) { const k = key(r.p, b), l = ends.get(k); if (l) l.push(i * 2 + +b); else ends.set(k, [i * 2 + +b]); } });
  const todo: [half: number, left: number][] = []; roads.forEach((r, i) => { if (r.sure && r.rank < Rank.Street) todo.push([i * 2, CREEP], [i * 2 + 1, CREEP]); });
  while (todo.length) { const [h, left] = todo.shift()!, a = roads[h >> 1], d = way(a.p, !!(h & 1)); let best = -1, most = STRAIGHT; for (const q of ends.get(key(a.p, !!(h & 1))) ?? []) { const b = roads[q >> 1]; if (b === a || b.sure || b.rank <= a.rank) continue; const e = way(b.p, !!(q & 1)), c = -(d[0] * e[0] + d[1] * e[1]); if (c > most) { most = c; best = q; } } if (best < 0) continue; const b = roads[best >> 1], rest = left - lineLength(b.p); b.rank = a.rank; if (rest > 0) todo.push([best ^ 1, rest]); }
}
const WOOD = /^(forest|mangrove|wood)$/, LAWN = /^(grass|shrub|park|recreation|cemetery|golf|scrub|garden)$/; // no protected areas: many of them are sea or a whole old town
/** woods and parks of one tile of land; outer rings and their holes */
export function readGreens(L: Record<string, Feat[]>): Green[] {
  const out: Green[] = []; for (const k of ['land_cover', 'land_use', 'land']) for (const f of L[k] ?? []) { if (f.type !== 3 || f.cls === 'national_park' || /landscape/.test(f.cls)) continue; const mat = WOOD.test(f.sub) || WOOD.test(f.cls) ? Mat.Wood : LAWN.test(f.sub) || LAWN.test(f.cls) ? Mat.Grass : null; if (mat === null) continue;
    for (const r of polygons(f)) { let s = 0; const o = r[0]; for (let i = 0, j = o.length - 2; i < o.length; j = i, i += 2) s += o[j] * o[i + 1] - o[i] * o[j + 1]; if (s > 9000) out.push({ mat, rings: r.map((q) => (q.length > 12 ? simplify([...q, q[0], q[1]], 8).slice(0, -2) : q)).filter((q) => q.length > 5) }); } }
  return out;
}
/** part of a ring inside a box */
export function clip(r: number[], b: PrintBox): number[] {
  let a = r; for (let s = 0; s < 4 && a.length; s++) { const ax = s & 1, lim = [b.x0, b.z0, b.x1, b.z1][s], up = s < 2, o: number[] = [], on = (i: number) => (up ? a[i + ax] >= lim : a[i + ax] <= lim); for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) { const p = on(i), q = on(j); if (p !== q) { const t = (lim - a[j + ax]) / (a[i + ax] - a[j + ax]); const c = a[j + 1 - ax] + (a[i + 1 - ax] - a[j + 1 - ax]) * t; if (ax) o.push(c, lim); else o.push(lim, c); } if (p) o.push(a[i], a[i + 1]); } a = o; } return a.length > 5 ? a : [];
}

/** what carries a way over the water. `Perhaps` is drawn, but nobody is sent over it */
export const enum Span { Boat, Perhaps, Bridge }
/** A road over water is a bridge, unless it is one of the ferries that have lost their class: they begin and end at a pier, in the water, and a bridge on both banks. `shore`: metres to the waterline, negative on the water */
export function bridging({ p, rank, sure }: Road, shore: (x: number, z: number) => number): Span {
  if (sure && rank !== Rank.Street) return Span.Bridge; const e = p.length - 2, a = shore(p[0], p[1]), b = shore(p[e], p[e + 1]); let deep = 0;
  for (let i = 2; i < p.length; i += 2) { const n = Math.ceil(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) / 60) || 1; for (let k = 1; k <= n; k++) deep = Math.max(deep, -shore(p[i - 2] + ((p[i] - p[i - 2]) * k) / n, p[i - 1] + ((p[i + 1] - p[i - 1]) * k) / n)); if (deep > DEEP) return Span.Boat; }
  return a > 0 && b > 0 ? Span.Bridge : deep > 30 && Math.max(a, b) < 12 ? Span.Boat : Span.Perhaps;
}
/** everything inside the box, cell by cell, so that each can leave when the real streets come */
export function buildPrint(box: PrintBox, roads: Road[], greens: Green[], look: LandLook, g: Ground): PrintMesh {
  const cells = new Map<number, { green: [number[][], Mat][]; way: [number, number, number, number, Rank][] }>(), at = (k: number) => { let c = cells.get(k); if (!c) cells.set(k, (c = { green: [], way: [] })); return c; }, M = 2 ** CELL_Z, inBox = (x: number, z: number) => x > box.x0 && x < box.x1 && z > box.z0 && z < box.z1;
  for (const { rings, mat } of greens) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const o = rings[0]; for (let i = 0; i < o.length; i += 2) { x0 = Math.min(x0, o[i]); x1 = Math.max(x1, o[i]); z0 = Math.min(z0, o[i + 1]); z1 = Math.max(z1, o[i + 1]); } x0 = Math.max(x0, box.x0); x1 = Math.min(x1, box.x1); z0 = Math.max(z0, box.z0); z1 = Math.min(z1, box.z1); if (x0 >= x1 || z0 >= z1) continue;
    const a = g.cell(x0, z0), b = g.cell(x1, z1); for (let y = Math.floor(a / M); y <= Math.floor(b / M); y++) for (let x = a % M; x <= b % M; x++) { const k = y * M + x, r = g.rect(k), c = rings.map((q) => clip(q, r)); if (c[0].length) at(k).green.push([c.filter((q) => q.length), mat]); }
  }
  for (const { p, rank, sure } of roads) {
    if (bridging({ p, rank, sure }, g.shore) === Span.Boat) continue;
    for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], n = Math.ceil(Math.hypot(dx, dz) / 160) || 1; for (let k = 0; k < n; k++) { const a = k / n, b = (k + 1) / n, x = p[i - 2] + dx * (a + b) / 2, z = p[i - 1] + dz * (a + b) / 2; if (inBox(x, z)) at(g.cell(x, z)).way.push([p[i - 2] + dx * a, p[i - 1] + dz * a, p[i - 2] + dx * b, p[i - 1] + dz * b, rank]); } }
  }
  const P = new Pen(), list = new Float64Array(cells.size * 5); let n = 0;
  for (const [k, c] of cells) {
    const v0 = P.nv; for (const [rings, mat] of c.green) { const data: number[] = [], hole: number[] = []; rings.forEach((r, i) => { if (i) hole.push(data.length / 2); for (const v of r) data.push(v); }); const all = earcut(data, hole.length ? hole : undefined, 2), t: number[] = [], v = P.nv; for (let i = 0; i < all.length; i += 3) { const [a, b, c] = [all[i] * 2, all[i + 1] * 2, all[i + 2] * 2]; if (g.shore((data[a] + data[b] + data[c]) / 3, (data[a + 1] + data[b + 1] + data[c + 1]) / 3) > -25) t.push(all[i], all[i + 1], all[i + 2]); /* a coarse outline reaches across a river */ } if (!t.length) continue; P.ink(look.col[mat], look.print[mat]); for (let i = 0; i < data.length; i += 2) P.vert(data[i], g.y(data[i], data[i + 1]), data[i + 1], 0, 1, 0, 0, 0, 0, mat === Mat.Wood ? 0.1 : 0); for (let i = 0; i < t.length; i += 3) P.tri(v + t[i], v + t[i + 2], v + t[i + 1]); }
    const v1 = P.nv; for (const [ax, az, bx, bz, rank] of c.way) { const l = Math.hypot(bx - ax, bz - az); if (l < 0.5) continue; const [half, px, edge, lay, ink, rim] = STYLE[rank], x = (bx - ax) / l, z = (bz - az) / l, ya = g.y(ax, az), yb = g.y(bx, bz), e = 0.45 / SPREAD, s = 1 / SPREAD;
      for (const low of edge ? [true, false] : [false]) { P.ink(low ? rim : ink, 0); const E: [number, number, number, number] = [half, px, low ? edge : 0, low ? 0.5 : lay], q = P.vert(ax, ya, az, -z * s - x * e, 1, x * s - z * e, ...E); P.vert(ax, ya, az, z * s - x * e, 1, -x * s - z * e, ...E); P.vert(bx, yb, bz, z * s + x * e, 1, -x * s + z * e, ...E); P.vert(bx, yb, bz, -z * s + x * e, 1, x * s + z * e, ...E); P.quad(q, q + 3, q + 2, q + 1); } }
    list.set([k, v0, v1 - v0, v1, P.nv - v1], n++ * 5);
  }
  return { ...P.done(), cells: list };
}
