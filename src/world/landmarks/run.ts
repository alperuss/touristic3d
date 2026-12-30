/** Model building as plain jobs: the same code runs in the worker and, if workers fail, on the page. */
import type { ShrineDef } from '../../contracts';
import type { StyleProfile } from '../../core/style';
import { coarse, facing } from '../coarse';
import type { HeroId } from './hero/table';
import { buildHero } from './hero/models';
import { Builder, type MeshData } from './shrines/kit';
import { addShrine } from './shrines/make';

export type Job = { t: 'hero'; id: HeroId; lod: 0 | 1 } | { t: 'shrines'; defs: ShrineDef[]; style: StyleProfile; country?: string; lod: 0 | 1; o: [number, number, number] };
/** cube size in metres of the coarse twins of far shrines, and the distance from which each will do */
export const SHRINE_CELLS = [0.5, 1.4, 3.2], SHRINE_FAR = [380, 1000, 2200];
/** ranges: index start and count of every shrine; far: for every coarse level the triangles of all shrines and start and count of each */
export interface Built { d: MeshData | null; ranges: number[]; far?: { index: Uint32Array; ranges: number[] }[] }
function twins(d: MeshData, ranges: number[]): Built['far'] {
  const N = d.nor, C = d.col, M = d.m, look = { position: d.pos, index: d.idx, tag: (v: number) => (((C[v * 4] >> 12) << 11) | ((C[v * 4 + 1] >> 12) << 7) | ((C[v * 4 + 2] >> 12) << 3) | facing(N[v * 4], N[v * 4 + 1], N[v * 4 + 2])) ^ Math.imul(M[v * 4], 40503) };
  return SHRINE_CELLS.map((c) => { const list: Uint32Array[] = [], r: number[] = []; let n = 0; for (let i = 0; i < ranges.length; i += 2) { const l = coarse(look, c, ranges[i], ranges[i] + ranges[i + 1]); list.push(l); r.push(n, l.length); n += l.length; } const index = new Uint32Array(n); list.forEach((l, i) => index.set(l, r[i * 2])); return { index, ranges: r }; });
}
export function run(j: Job): Built {
  if (j.t === 'hero') return { d: buildHero(j.id, j.lod)?.data() ?? null, ranges: [] };
  const b = new Builder(j.lod === 0), ranges: number[] = []; // bad map data must not take its neighbours down
  for (const s of j.defs) { const n = b.idx.length; try { addShrine(b, s, j.style, ...j.o, j.country); } catch (e) { b.idx.length = n; b.reset(); console.warn('shrine', s.id, s.kind, e); } ranges.push(n, b.idx.length - n); }
  const d = b.idx.length ? b.data() : null; return { d, ranges, far: d && j.lod === 1 ? twins(d, ranges) : undefined };
}
