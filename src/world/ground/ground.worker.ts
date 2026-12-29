import { buffers, JOBS } from './jobs';
self.onmessage = async (e: MessageEvent<{ id: number; job: keyof typeof JOBS; args: unknown[] }>) => {
  const { id, job, args } = e.data, post = self.postMessage.bind(self) as (m: unknown, t?: Transferable[]) => void;
  try { const data = await (JOBS[job] as (...a: unknown[]) => unknown)(...args); post({ id, data }, [...buffers(data)]); } catch (err) { post({ id, error: err instanceof Error ? err.stack ?? err.message : String(err) }); }
};
