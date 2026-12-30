import type { Built, Job } from './jobs';

let worker: Worker | null = null, broken = false, next = 1; const open = new Map<number, { job: Job; ok: (b: Built) => void }>(), NOTHING: Built = { a: null, ranges: [] };
/** without a worker: the generators come to the page only then */
const local = (job: Job): Promise<Built> => import('./run').then((m) => m.run(job)).catch((e) => { console.warn('landmarks', e); return NOTHING; });
function fail() { broken = true; worker?.terminate(); worker = null; for (const p of open.values()) void local(p.job).then(p.ok); open.clear(); }
/** builds a model in the worker (started on first use); never rejects, a is null when there is nothing to show */
export function build(job: Job): Promise<Built> {
  if (!worker && !broken) try {
    worker = new Worker(new URL('./build.worker.ts', import.meta.url), { type: 'module' }); worker.onerror = fail;
    worker.onmessage = (e: MessageEvent<{ id: number; o?: Built; error?: string }>) => { const p = open.get(e.data.id); if (!p) return; open.delete(e.data.id); if (e.data.error) console.warn('landmarks', e.data.error); p.ok(e.data.o ?? NOTHING); };
  } catch { broken = true; }
  return new Promise((ok) => { if (!worker) { void local(job).then(ok); return; } const id = next++; open.set(id, { job, ok }); try { worker.postMessage({ id, job }); } catch { open.delete(id); void local(job).then(ok); } });
}
