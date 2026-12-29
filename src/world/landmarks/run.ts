/** Model building as plain jobs: the same code runs in the worker and, if workers fail, on the page. */
import type { ShrineDef } from '../../contracts';
import type { StyleProfile } from '../../core/style';
import type { HeroId } from './hero/table';
import { buildHero } from './hero/models';
import { Builder, type MeshData } from './shrines/kit';
import { addShrine } from './shrines/make';

export type Job = { t: 'hero'; id: HeroId; lod: 0 | 1 } | { t: 'shrines'; defs: ShrineDef[]; style: StyleProfile; country?: string; lod: 0 | 1; o: [number, number, number] };
/** ranges: index start and count of every shrine */
export interface Built { d: MeshData | null; ranges: number[] }
export function run(j: Job): Built {
  if (j.t === 'hero') return { d: buildHero(j.id, j.lod)?.data() ?? null, ranges: [] };
  const b = new Builder(j.lod === 0), ranges: number[] = []; // bad map data must not take its neighbours down
  for (const s of j.defs) { const n = b.idx.length; try { addShrine(b, s, j.style, ...j.o, j.country); } catch (e) { b.idx.length = n; b.reset(); console.warn('shrine', s.id, s.kind, e); } ranges.push(n, b.idx.length - n); }
  return { d: b.idx.length ? b.data() : null, ranges };
}
