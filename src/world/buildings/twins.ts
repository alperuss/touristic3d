/** Coarser index lists for the shell of a cell (world/coarse.ts): cornices, chimneys and roof edges go where they are thinner than a pixel, walls and roofs stay. */
import { coarse, facing, stack } from '../coarse';
import { buildCell, type BuildOpts, type CellIn, type CellOut } from './geometry';

/** cube sizes in metres and the distances from which they are good enough on a big screen */
export const TWINS = [0.8, 2], TWINS_FAR = [260, 620];
export type LeveledOut = CellOut & { cuts?: number[] };
export function buildLevels(c: CellIn, o: BuildOpts): LeveledOut {
  const out: LeveledOut = buildCell(c, o), s = out.shell; if (o.lod > 1 || !s.idx.length) return out; // the last level has nothing left to leave out
  const N = s.nor, D = s.dat, tag = (v: number) => { let h = facing(N[v * 4], N[v * 4 + 1], N[v * 4 + 2]); for (let i = 0; i < 8; i++) h = Math.imul(h, 31) + D[v * 8 + i]; return h; }, m = { position: s.pos, index: s.idx, tag };
  const { index, cuts } = stack([s.idx, ...TWINS.map((k) => coarse(m, k))], s.pos.length / 3); s.idx = index as typeof s.idx; out.cuts = cuts; return out;
}
