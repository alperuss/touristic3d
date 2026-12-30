/** What the page asks the landmark worker for, and what it gets. Of its own, so that the page does not load the generators. */
import type { ShrineDef } from '../../contracts';
import type { StyleProfile } from '../../core/style';
import type { HeroId } from '../../world/landmarks/hero/table';
import type { SolidArrays } from '../kit';

export type Job = { t: 'hero'; id: HeroId; lod: 0 | 1 } | { t: 'shrines'; defs: ShrineDef[]; style: StyleProfile; country?: string; lod: 0 | 1; o: [number, number, number] };
/** cube size in metres of the coarse twins of far shrines, and the distance from which each will do */
export const SHRINE_CELLS = [1.6, 4], SHRINE_FAR = [260, 800];
/** ranges: index start and count of every shrine; far: for every coarse level the triangles of all shrines and start and count of each */
export interface Built { a: SolidArrays | null; ranges: number[]; far?: { index: Uint32Array; ranges: number[] }[] }
