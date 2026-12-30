/** Model requests shared by the worker and its synchronous fallback. */
import type { Prop, Tree } from '../../contracts';
import type { Geo } from './mesh';
import { buildProp } from './propgen';
import type { PropStyle } from './regions';
import { buildStop, type StopGeo, type StopRequest } from './stopgen';
import type { Mip } from './textures';
import { buildTree } from './treegen';

export type ModelRequest = { t: 'tree'; kind: Tree; variant: number; mid: boolean } | { t: 'prop'; kind: Prop; variant: number; mid: boolean; style: PropStyle };
export type AnyRequest = ModelRequest | StopRequest; type Built<Q> = Q extends StopRequest ? StopGeo : Geo;
export interface LeafRequest { t: 'leaves' }
export function buildModel(q: AnyRequest): Geo | StopGeo { return q.t === 'stop' ? buildStop(q) : q.t === 'tree' ? buildTree(q.kind, q.variant, q.mid) : buildProp(q.kind, q.variant, q.mid, q.style); }

let worker: Worker | null | undefined, seq = 0; const waiting = new Map<number, { q: AnyRequest | null; ok: (g: Geo | StopGeo) => void }>();
function start(): Worker | null {
  if (typeof Worker === 'undefined' || location.search.includes('noleaf')) return null;
  try {
    const w = new Worker(new URL('./props.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ id: number; g: Geo | StopGeo }>) => { const p = waiting.get(e.data.id); waiting.delete(e.data.id); p?.ok(e.data.g); };
    w.onerror = () => { worker = null; w.terminate(); for (const p of waiting.values()) p.ok(p.q ? buildModel(p.q) : (null as never)); waiting.clear(); };
    return w;
  } catch { return null; }
}
/** the leaf atlas from the worker; null = it cannot paint, or there is none */
export function requestLeaves(): Promise<Mip[] | null> {
  if (worker === undefined) worker = start(); if (!worker) return Promise.resolve(null);
  return new Promise((ok) => { const id = ++seq; waiting.set(id, { q: null, ok: ok as never }); worker!.postMessage({ id, q: { t: 'leaves' } satisfies LeafRequest }); });
}
export function requestModel<Q extends AnyRequest>(q: Q): Promise<Built<Q>> {
  if (worker === undefined) worker = start();
  if (!worker) return Promise.resolve(buildModel(q) as Built<Q>);
  return new Promise((ok) => { const id = ++seq; waiting.set(id, { q, ok: ok as (g: Geo | StopGeo) => void }); worker!.postMessage({ id, q }); });
}
