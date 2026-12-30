import { type Job, run } from './run';

self.onmessage = (e: MessageEvent<{ id: number; job: Job }>) => {
  try { const o = run(e.data.job), a = o.a; (self as unknown as Worker).postMessage({ id: e.data.id, o }, a ? [a.position.buffer, a.normal.buffer, a.color.buffer, a.aE.buffer, a.index.buffer] as ArrayBuffer[] : []); }
  catch (x) { (self as unknown as Worker).postMessage({ id: e.data.id, error: String(x) }); }
};
