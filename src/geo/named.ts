/** What a city map writes along the streets: the named edges of one block, joined to lines as long as possible. Runs in the workers. */
import type { Quarter, StreetLines } from '../contracts';
import { quarterName } from '../core/names';
import { latinNames } from './context';
import { lineLength, simplify, type RoadEdge } from './roads';
import type { Feat } from './tiles';

/** 0 = motorway ... 7 = footpath. A pedestrian street is where visitors go: it comes before the side streets */
const RANK: Record<string, number> = { motorway: 0, trunk: 0, primary: 1, secondary: 2, tertiary: 3, pedestrian: 4, residential: 5, living_street: 5, unclassified: 5, steps: 6, footway: 7, path: 7, service: 7 };
const BEND = 0.95 /* rad: a street that turns more than this at a corner begins anew */, SHORT = 18 /* m */, STEP = 50 /* m between two points: the ground below a long straight street goes up and down */;

/** a name as the map has it, without what nobody writes on a map: a second value, the number of a platform */
const clean = (n: string) => { const t = n.split(';')[0].trim(); return t.length > 1 && t.length < 64 ? t : ''; };

export function namedLines(edges: RoadEdge[]): StreetLines {
  const by = new Map<string, RoadEdge[]>(); for (const e of edges) { if (e.kind !== 'road' || !e.name || e.tunnel || e.covered || !(e.cls in RANK) || e.sub === 'link' || e.sub === 'sidewalk' || e.sub === 'crosswalk') continue; const n = clean(e.name); if (!n) continue; const l = by.get(n); if (l) l.push(e); else by.set(n, [e]); }
  const names: string[] = [], name: number[] = [], rank: number[] = [], at: number[] = [0], v: number[] = [];
  for (const [n, list] of by) {
    let id = -1; for (const c of chains(list)) {
      const long = lineLength(c.pts); if (long < SHORT) continue; if (id < 0) { id = names.length; names.push(n); } const p = simplify(c.pts, 1.2); v.push(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], k = Math.ceil(Math.hypot(dx, dz) / STEP); for (let j = 1; j <= k; j++) v.push(p[i - 2] + (dx * j) / k, p[i - 1] + (dz * j) / k); }
      name.push(id); rank.push(c.rank === 4 && long > 350 ? 3 : c.rank); at.push(v.length / 2);
    }
  }
  return { names, name: Uint16Array.from(name), rank: Uint8Array.from(rank), at: Uint32Array.from(at), v: Float32Array.from(v) };
}

/** joins edges of one name end to end; at a fork the straightest pair goes on */
export function chains(list: RoadEdge[]): { pts: number[]; rank: number }[] {
  const ends = new Map<string, number[]>(), put = (k: string, h: number) => { const l = ends.get(k); if (l) l.push(h); else ends.set(k, [h]); }; list.forEach((e, i) => { put(e.a, i * 2); put(e.b, i * 2 + 1); }); // half 2i = the end a of edge i
  const out = (h: number) => { const p = list[h >> 1].pts, n = p.length; let i = 0; if (h & 1) { do i++; while (i * 2 + 2 < n && Math.hypot(p[n - 2] - p[n - 2 - i * 2], p[n - 1] - p[n - 1 - i * 2]) < 6); return Math.atan2(p[n - 1 - i * 2] - p[n - 1], p[n - 2 - i * 2] - p[n - 2]); } do i++; while (i * 2 + 2 < n && Math.hypot(p[i * 2] - p[0], p[i * 2 + 1] - p[1]) < 6); return Math.atan2(p[i * 2 + 1] - p[1], p[i * 2] - p[0]); }; // direction away from this end
  const mate = new Int32Array(list.length * 2).fill(-1);
  for (const l of ends.values()) { if (l.length < 2) continue; const pairs: [number, number, number][] = []; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { if (l[i] >> 1 === l[j] >> 1) continue; let d = Math.abs(out(l[i]) - out(l[j])); if (d > Math.PI) d = 2 * Math.PI - d; const bend = Math.PI - d; if (bend < BEND) pairs.push([bend, l[i], l[j]]); } for (const [, a, b] of pairs.sort((a, b) => a[0] - b[0])) if (mate[a] < 0 && mate[b] < 0) { mate[a] = b; mate[b] = a; } }
  const done = new Uint8Array(list.length), res: { pts: number[]; rank: number }[] = [];
  const run = (h: number) => { // h = the end at which the line begins
    const pts: number[] = [], share = new Float64Array(8); for (let q = h; q >= 0 && !done[q >> 1]; q = mate[q ^ 1]) { const e = list[q >> 1], p = e.pts; done[q >> 1] = 1; share[RANK[e.cls]] += e.len; for (let i = 0; i < p.length; i += 2) { const j = q & 1 ? p.length - 2 - i : i, m = pts.length; if (!m || Math.hypot(pts[m - 2] - p[j], pts[m - 1] - p[j + 1]) > 0.05) pts.push(p[j], p[j + 1]); } }
    if (pts.length >= 4) res.push({ pts, rank: share.indexOf(Math.max(...share)) });
  };
  for (let h = 0; h < mate.length; h++) if (mate[h] < 0 && !done[h >> 1]) run(h); for (let i = 0; i < list.length; i++) if (!done[i]) run(i * 2) /* a ring has no end */; return res;
}

/** squares and offices are no quarters: they have a plate of their own, or nobody says these names */
const NOT_ONE = /^(place|cour|rue|square|esplanade|rond-point|allée|piazza|piazzale|largo|plaza|plaça|praça|platz|πλατεία|пл\.|площадь|ميدان|แขวง|เขต|ชุมชน)(\s|(?=\p{Script=Thai}))|(\s|-)(square|meydanı|circle|platz|plein|kwartier \d+)$|(plein|platz|markt)$|arrondissement|community board|kommissariat|丁目|\d{2}/iu;
/** Quarters of a town, the best known first: those that many languages have a name for. Only what comes from OpenStreetMap. */
export function quartersOf(list: Feat[], country: string): Quarter[] {
  const best = new Map<string, Quarter>(), latin = new Map(latinNames(list, country)); for (const f of list) {
    const name = quarterName(f.name ?? ''); if (f.type !== 1 || !name || NOT_ONE.test(f.name!) || NOT_ONE.test(name) || !(/^(macrohood|neighborhood|microhood)$/.test(f.sub) || (f.sub === 'locality' && f.cls !== 'city' && f.cls !== 'hamlet')) || !/OpenStreetMap/.test(String(f.p.sources ?? '')) || /geoBoundaries/.test(String(f.p.sources))) continue;
    const w = Object.keys(f.json<{ common?: object }>('names')?.common ?? {}).length + (f.p.wikidata ? 5 : 0) + (f.sub === 'macrohood' ? 2 : f.sub === 'locality' ? 5 : 0) - (/mahallesi$/i.test(f.name!) ? 20 /* few visitors look for it */ : 0), l = latin.get(f.name!), o = best.get(name); if (!o || o.w < w) best.set(name, { name, latin: l && quarterName(l), x: f.parts[0][0], z: f.parts[0][1], w });
  } return [...best.values()].sort((a, b) => b.w - a.w).slice(0, 90);
}
