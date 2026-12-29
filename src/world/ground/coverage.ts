/** Which part of the world the detailed ground covers right now. The far terrain steps back exactly there, and nowhere earlier. */
import { CELL_Z } from '../../contracts';
import { keyTile } from '../../geo/frame';

const cells = new Map<number, number>(); let version = 0;
export const coverage = {
  /** changes whenever a cell comes or goes */
  get version() { return version; },
  add(cell: number) { cells.set(cell, (cells.get(cell) ?? 0) + 1); version++; },
  remove(cell: number) { const n = (cells.get(cell) ?? 0) - 1; if (n > 0) cells.set(cell, n); else cells.delete(cell); version++; },
  has: (cell: number) => cells.has(cell),
  /** tile column and row (z16) of every covered cell */
  each(f: (x: number, y: number) => void) { for (const k of cells.keys()) { const [x, y] = keyTile(CELL_Z, k); f(x, y); } },
};
