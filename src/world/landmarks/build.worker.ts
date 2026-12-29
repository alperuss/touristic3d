import { type Job, run } from './run';

self.onmessage = (e: MessageEvent<{ id: number; job: Job }>) => {
  try { const o = run(e.data.job), d = o.d; (self as unknown as Worker).postMessage({ id: e.data.id, o }, d ? [d.pos.buffer, d.nor.buffer, d.uv.buffer, d.col.buffer, d.m.buffer, d.ht.buffer, d.idx.buffer] : []); }
  catch (x) { (self as unknown as Worker).postMessage({ id: e.data.id, error: String(x) }); }
};
