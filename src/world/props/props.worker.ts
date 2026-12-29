/** Builds tree and furniture models off the main thread. */
import { buildModel, type ModelRequest } from './models';
self.onmessage = (e: MessageEvent<{ id: number; q: ModelRequest }>) => {
  const g = buildModel(e.data.q); postMessage({ id: e.data.id, g }, { transfer: [g.position.buffer, g.normal.buffer, g.color.buffer, g.uv.buffer, g.fx.buffer, g.index.buffer] as Transferable[] });
};
