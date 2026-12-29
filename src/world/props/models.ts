/** Model requests shared by the worker and its synchronous fallback. */
import type { Prop, Tree } from '../../contracts';
import type { Geo } from './mesh';
import { buildProp } from './propgen';
import type { PropStyle } from './regions';
import { buildTree } from './treegen';

export type ModelRequest = { t: 'tree'; kind: Tree; variant: number; mid: boolean } | { t: 'prop'; kind: Prop; variant: number; mid: boolean; style: PropStyle };
export function buildModel(q: ModelRequest): Geo { return q.t === 'tree' ? buildTree(q.kind, q.variant, q.mid) : buildProp(q.kind, q.variant, q.mid, q.style); }

let worker: Worker | null | undefined, seq = 0; const waiting = new Map<number, { q: ModelRequest; ok: (g: Geo) => void }>();
function start(): Worker | null {
  if (typeof Worker === 'undefined' || location.search.includes('noleaf')) return null;
  try {
    const w = new Worker(new URL('./props.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ id: number; g: Geo }>) => { const p = waiting.get(e.data.id); waiting.delete(e.data.id); p?.ok(e.data.g); };
    w.onerror = () => { worker = null; w.terminate(); for (const p of waiting.values()) p.ok(buildModel(p.q)); waiting.clear(); };
    return w;
  } catch { return null; }
}
export function requestModel(q: ModelRequest): Promise<Geo> {
  if (worker === undefined) worker = start();
  if (!worker) return Promise.resolve(buildModel(q));
  return new Promise((ok) => { const id = ++seq; waiting.set(id, { q, ok }); worker!.postMessage({ id, q }); });
}
