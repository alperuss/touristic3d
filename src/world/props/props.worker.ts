/** Builds tree, furniture and stop models off the main thread. */
import { buildModel, type AnyRequest, type LeafRequest } from './models';
import { paintLeaves } from './textures';
self.onmessage = (e: MessageEvent<{ id: number; q: AnyRequest | LeafRequest }>) => {
  if (e.data.q.t === 'leaves') { let g: ReturnType<typeof paintLeaves> = null; try { g = paintLeaves(); } catch { /* the page paints them */ } return postMessage({ id: e.data.id, g }, { transfer: (g ?? []).map((m) => m.data.buffer as ArrayBuffer) }); }
  const g = buildModel(e.data.q), t: Transferable[] = []; for (const o of [g, ...Object.values(g)] as unknown[]) if (o && typeof o === 'object') for (const a of Object.values(o)) if (ArrayBuffer.isView(a)) t.push(a.buffer as ArrayBuffer);
  postMessage({ id: e.data.id, g }, { transfer: [...new Set(t)] });
};
