/** Building landmark models as plain jobs: the same code runs in the worker and, if workers fail, on the page. */
import type { ShrineDef } from '../../contracts';
import { coarse, facing } from '../../world/coarse';
import { MAKE } from '../../world/landmarks/hero/models';
import { HEROES, type HeroId } from '../../world/landmarks/hero/table';
import { addShrine } from '../../world/landmarks/shrines/make';
import type { SolidArrays } from '../kit';
import { CARE, Clean } from './clean';
import { convert, type Trim } from './convert';
import { type Built, type Job, SHRINE_CELLS } from './jobs';

export type { Built, Job } from './jobs';
/** most triangles of a far hero, of a near and a far shrine */
const HERO_FAR = 2900, SHRINE_NEAR = 8000, SHRINE_FEW = 1100;
/** how a hero is made: care (clean.ts), smallest loose part, thinnest part. Chosen by eye, near models have 3 000 to 22 000 triangles */
export type Fit = [care: number, crumb: number, thin: number];
const FIT: Partial<Record<HeroId, Fit>> = { eiffel: [4, 0.6, 0.14], khufu: [4, 0.6, 0.14], khafre: [4, 0.6, 0.14], menkaure: [4, 0.6, 0.14], colosseum: [4, 0.6, 0.14], parthenon: [4, 0.6, 0.14], notredame: [1, 2, 0.45], cologne: [1, 2.2, 0.45], vitus: [1, 1.6, 0.4], westminster: [2, 2, 0.45], florence: [4, 0.6, 0.14], doge: [1, 2.6, 0.5], pisadom: [1, 2.6, 0.5], pisa: [1, 1.2, 0.3],
  stpeter: [3, 3, 0.5], stpetersq: [3, 1.2, 0.3], taj: [3, 1.2, 0.3], bluemosque: [3, 1.2, 0.3], suleymaniye: [3, 1.2, 0.3], sacrecoeur: [1, 1.6, 0.4], harmony: [1, 1.2, 0.3], himeji: [1, 1.2, 0.3], chrysler: [4, 0.6, 0.14], angkor: [6, 3, 0.6] };
const NEAR: Trim = { crumb: 0.55, thin: 0.14, line: 1.1 }, FAR: Trim = { crumb: 1.6, thin: 0.4, line: 1e9 /* nobody sees lines from there, and without them corners are shared */ };

const tone = (C: Uint8Array, N: Int8Array, v: number) => ((C[v * 4] >> 4) << 11) | ((C[v * 4 + 1] >> 4) << 7) | ((C[v * 4 + 2] >> 4) << 3) | facing(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]);
export function hero(id: HeroId, lod: 0 | 1, fit = FIT[id] ?? [0, NEAR.crumb, NEAR.thin]): SolidArrays | null {
  const make = MAKE[id], h = HEROES.find((q) => q.id === id); if (!make || !h) return null; const b = new Clean(CARE[lod ? 6 : fit[0]]); make(b); b.finish(0, 0, h.height); if (!lod) return convert(b, { crumb: fit[1], thin: fit[2], line: NEAR.line }).a;
  return convert(b, { ...FAR, most: id === 'colosseum' ? 5400 /* what would it be without its arches */ : HERO_FAR }).a;
}
function twins(a: SolidArrays, ranges: number[]): Built['far'] {
  const N = a.normal, C = a.color, look = { position: a.position, index: a.index, tag: (v: number) => tone(C, N, v) };
  return SHRINE_CELLS.map((c) => { const list: Uint32Array[] = [], r: number[] = []; let n = 0; for (let i = 0; i < ranges.length; i += 2) { const l = coarse(look, c, ranges[i], ranges[i] + ranges[i + 1]); list.push(l); r.push(n, l.length); n += l.length; } const index = new Uint32Array(n); list.forEach((l, i) => index.set(l, r[i * 2])); return { index, ranges: r }; });
}
function shrine(b: Clean, s: ShrineDef, j: Extract<Job, { t: 'shrines' }>): void { const n = b.idx.length; try { addShrine(b, s, j.style, ...j.o, j.country); } catch (e) { b.idx.length = n; b.reset(); console.warn('shrine', s.id, s.kind, e); } } // bad map data must not take its neighbours down
export function run(j: Job): Built {
  if (j.t === 'hero') return { a: hero(j.id, j.lod), ranges: [] };
  if (j.lod === 0) for (let i = 0; ; i++) { const b = new Clean(CARE[i]), last = i === CARE.length - 1; for (const s of j.defs) shrine(b, s, j); if (!last && b.tris > SHRINE_NEAR * 2) continue; const { a, ranges } = convert(b, NEAR); if (last || a.index.length / 3 <= SHRINE_NEAR) return { a: a.index.length ? a : null, ranges }; }
  const b = new Clean(CARE[CARE.length - 1]), cuts: number[] = []; for (const s of j.defs) { const n = b.idx.length; shrine(b, s, j); cuts.push(n, b.idx.length - n); }
  const { a, ranges } = convert(b, { ...FAR, most: SHRINE_FEW }, cuts); return { a: a.index.length ? a : null, ranges, far: a.index.length ? twins(a, ranges) : undefined };
}
