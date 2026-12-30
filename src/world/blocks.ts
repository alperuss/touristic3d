/** Main-thread side of the block workers: a prioritised queue in front of a small pool. */
import type { AreaDef, BlockData, NetBlock } from '../contracts';
import { device } from '../app/device';
import type { FromWorker, SourceDef, ToWorker } from '../geo/worker';

type Kind = 'block' | 'nets';
interface Job { key: number; kind: Kind; prio: number; resolve(v: unknown): void; reject(e: Error): void; promise: Promise<unknown>; tries: number; loaded?: boolean }

/** a worker, or the same code on the page where workers are forbidden (sandboxed frames): slow, but there is a city */
type Hand = Pick<Worker, 'postMessage' | 'terminate'> & { onmessage: ((e: MessageEvent<FromWorker>) => void) | null; onerror: ((e: ErrorEvent) => void) | null };
class Local implements Hand {
  onmessage: Hand['onmessage'] = null; onerror: Hand['onerror'] = null; private dead = false;
  private run = import('../geo/worker').then((m) => m.serve((d) => { if (!this.dead) this.onmessage?.({ data: d } as MessageEvent<FromWorker>); }));
  postMessage(m: unknown) { void this.run.then((f) => f(m as ToWorker)); }
  terminate() { this.dead = true; }
}

export class BlockPool {
  private workers: { w: Hand; busy: number }[] = []; private queue: Job[] = []; private open = new Map<string, Job>(); private flying = new Map<number, { job: Job; w: number }>(); private seq = 0;
  constructor(private area: AreaDef, private source: SourceDef, size = Math.max(1, Math.min(device.lean ? 2 : 3 /* each keeps some fifty megabytes of map */, device.cores - 1))) {
    for (let i = 0; i < size; i++) this.workers.push({ w: this.hire(i), busy: 0 });
  }
  private crashes = 0;
  private hire(i: number): Hand {
    let w: Hand; try { w = this.crashes > 5 ? new Local() : new Worker(new URL('../geo/worker.ts', import.meta.url), { type: 'module' }); } catch { w = new Local(); } w.onmessage = (e: MessageEvent<FromWorker>) => this.done(e.data);
    // a worker that could not start or died answers nobody: hand its jobs back and hire another one
    w.onerror = (e) => { console.warn('block worker', e.message); const s = this.workers[i]; if (s?.w !== w) return; w.terminate(); setTimeout(() => { if (this.workers[i]?.w !== w) return; const lost = [...this.flying].filter(([, f]) => f.w === i).map(([id]) => id); /* counted now: until here jobs still went to the dead one */ if (this.crashes++ < 12) s.w = this.hire(i); for (const id of lost) this.done({ id, ok: false, error: 'the block worker stopped' }); }, 400); };
    w.postMessage({ type: 'init', area: this.area, source: this.source, lean: device.lean } satisfies ToWorker); return w;
  }
  nets(key: number, prio = 0) { return this.ask(key, 'nets', prio) as Promise<NetBlock>; }
  block(key: number, prio = 0) { return this.ask(key, 'block', prio) as Promise<BlockData>; }
  /** lower number = sooner; Infinity drops a job that has not started */
  prioritise(f: (key: number, kind: Kind) => number) {
    for (const j of this.queue) j.prio = f(j.key, j.kind);
    this.queue = this.queue.filter((j) => { if (j.prio !== Infinity) return true; this.open.delete(j.kind + j.key); j.reject(new Error('dropped')); return false; });
  }
  get pending() { return this.queue.length + this.flying.size; }
  dispose() { for (const s of this.workers) s.w.terminate(); for (const j of this.open.values()) j.reject(new Error('dropped')); /* waiting, on their way or between two tries */ this.queue = []; this.workers = []; this.flying.clear(); this.open.clear(); }

  private ask(key: number, kind: Kind, prio: number): Promise<unknown> {
    const id = kind + key, o = this.open.get(id); if (o) { o.prio = Math.min(o.prio, prio); return o.promise; }
    const j = { key, kind, prio, tries: 0 } as Job; j.promise = new Promise((a, b) => { j.resolve = a; j.reject = b; }); j.promise.catch(() => {}); this.open.set(id, j); this.queue.push(j); this.pump(); return j.promise;
  }
  private pump() {
    this.queue.sort((a, b) => a.prio - b.prio); let urgent = false; for (const f of this.flying.values()) urgent ||= f.job.prio < 0 && !f.job.loaded; // what somebody waits for has the line for itself
    for (let i = 0; i < this.queue.length;) {
      // a block sticks to one worker, which may still hold its decoded input; two jobs overlap so that one downloads while one computes
      const j = this.queue[i]; if (j.prio < 0) urgent = true; else if (urgent) break; const h = (j.key * 7) % this.workers.length, s = this.workers[h].busy < 2 ? h : j.kind === 'nets' ? -1 : this.workers.findIndex((w) => w.busy < 2);
      if (s < 0) { i++; continue; }
      this.queue.splice(i, 1); const id = ++this.seq; this.flying.set(id, { job: j, w: s }); this.workers[s].busy++; this.workers[s].w.postMessage({ type: j.kind, id, key: j.key } satisfies ToWorker);
    }
  }
  private done(m: FromWorker) {
    const f = this.flying.get(m.id); if (!f) return; if ('loaded' in m) { f.job.loaded = true; this.pump(); return; } this.flying.delete(m.id); this.workers[f.w].busy--; const j = f.job;
    if (m.ok) { this.open.delete(j.kind + j.key); j.resolve(m.data); }
    else if (++j.tries < 2) { j.loaded = false; setTimeout(() => { if (this.open.get(j.kind + j.key) === j) { this.queue.push(j); this.pump(); } }, 600 * j.tries); }
    else { this.open.delete(j.kind + j.key); j.reject(new Error(m.error)); }
    this.pump();
  }
}
