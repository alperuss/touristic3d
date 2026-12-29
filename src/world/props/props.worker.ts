/** Builds tree, furniture and stop models off the main thread. */
import { buildModel, type AnyRequest } from './models';
self.onmessage = (e: MessageEvent<{ id: number; q: AnyRequest }>) => {
  const g = buildModel(e.data.q), t: Transferable[] = []; for (const o of [g, ...Object.values(g)] as unknown[]) if (o && typeof o === 'object') for (const a of Object.values(o)) if (ArrayBuffer.isView(a)) t.push(a.buffer as ArrayBuffer);
  postMessage({ id: e.data.id, g }, { transfer: [...new Set(t)] });
};
