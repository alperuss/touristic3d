import { buildCell, type BuildOpts, type CellIn } from './build';

self.onmessage = (e: MessageEvent<{ id: number; cell: CellIn; opts: BuildOpts }>) => {
  const { id, cell, opts } = e.data, post = self.postMessage as (m: unknown, t?: Transferable[]) => void;
  try { const o = buildCell(cell, opts), m = o.mesh; post({ id, out: o }, m ? [m.pos, m.nor, m.col, m.edge, m.fac, m.idx].map((a) => a.buffer) : []); } catch (err) { post({ id, error: String((err as Error)?.stack ?? err) }); }
};
