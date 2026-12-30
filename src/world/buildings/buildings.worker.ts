import type { BuildOpts, CellIn } from './geometry';
import { buildLevels } from './twins';

self.onmessage = (e: MessageEvent<{ id: number; cell: CellIn; opts: BuildOpts }>) => {
  const { id, cell, opts } = e.data;
  try {
    const o = buildLevels(cell, opts), t: Transferable[] = [...Object.values(o.shell), ...[o.kit, o.cyl].flatMap((k) => (k ? [k.pos, k.rot, k.size, k.col] : []))].map((a) => a.buffer as ArrayBuffer);
    (self.postMessage as (m: unknown, t: Transferable[]) => void)({ id, out: o }, t);
  } catch (err) { self.postMessage({ id, error: String((err as Error)?.stack ?? err) }); }
};
