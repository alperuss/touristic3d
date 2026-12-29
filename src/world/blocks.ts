/** Main-thread side of the block workers: a prioritised queue in front of a small pool. */
import type { AreaDef, BlockData, NetBlock } from '../contracts';
import type { FromWorker, SourceDef, ToWorker } from '../geo/worker';

type Kind = 'block' | 'nets';
interface Job { key: number; kind: Kind; prio: number; resolve(v: unknown): void; reject(e: Error): void; promise: Promise<unknown>; tries: number }

export class BlockPool {
  private workers: { w: Worker; busy: number }[] = []; private queue: Job[] = []; private open = new Map<string, Job>(); private flying = new Map<number, { job: Job; w: number }>(); private seq = 0;
  constructor(area: AreaDef, source: SourceDef, size = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 1))) {
    for (let i = 0; i < size; i++) {
      const w = new Worker(new URL('../geo/worker.ts', import.meta.url), { type: 'module' }), slot = { w, busy: 0 };
      w.onmessage = (e: MessageEvent<FromWorker>) => this.done(e.data); w.onerror = (e) => console.warn('block worker', e.message);
      w.postMessage({ type: 'init', area, source } satisfies ToWorker); this.workers.push(slot);
    }
  }
  nets(key: number, prio = 0) { return this.ask(key, 'nets', prio) as Promise<NetBlock>; }
  block(key: number, prio = 0) { return this.ask(key, 'block', prio) as Promise<BlockData>; }
  /** lower number = sooner; Infinity drops a job that has not started */
  prioritise(f: (key: number, kind: Kind) => number) {
    for (const j of this.queue) j.prio = f(j.key, j.kind);
    this.queue = this.queue.filter((j) => { if (j.prio !== Infinity) return true; this.open.delete(j.kind + j.key); j.reject(new Error('dropped')); return false; });
  }
  get pending() { return this.queue.length + this.flying.size; }
  dispose() { for (const s of this.workers) s.w.terminate(); for (const j of this.queue) j.reject(new Error('dropped')); for (const f of this.flying.values()) f.job.reject(new Error('dropped')); this.queue = []; this.flying.clear(); this.open.clear(); }

  private ask(key: number, kind: Kind, prio: number): Promise<unknown> {
    const id = kind + key, o = this.open.get(id); if (o) { o.prio = Math.min(o.prio, prio); return o.promise; }
    const j = { key, kind, prio, tries: 0 } as Job; j.promise = new Promise((a, b) => { j.resolve = a; j.reject = b; }); j.promise.catch(() => {}); this.open.set(id, j); this.queue.push(j); this.pump(); return j.promise;
  }
  private pump() {
    this.queue.sort((a, b) => a.prio - b.prio);
    for (let i = 0; i < this.queue.length;) {
      // a block sticks to one worker, which may still hold its decoded input; two jobs overlap so that one downloads while one computes
      const j = this.queue[i], h = (j.key * 7) % this.workers.length, s = this.workers[h].busy < 2 ? h : j.kind === 'nets' ? -1 : this.workers.findIndex((w) => w.busy < 2);
      if (s < 0) { i++; continue; }
      this.queue.splice(i, 1); const id = ++this.seq; this.flying.set(id, { job: j, w: s }); this.workers[s].busy++; this.workers[s].w.postMessage({ type: j.kind, id, key: j.key } satisfies ToWorker);
    }
  }
  private done(m: FromWorker) {
    const f = this.flying.get(m.id); if (!f) return; this.flying.delete(m.id); this.workers[f.w].busy--; const j = f.job;
    if (m.ok) { this.open.delete(j.kind + j.key); j.resolve(m.data); }
    else if (++j.tries < 3) { setTimeout(() => { this.queue.push(j); this.pump(); }, 600 * j.tries); }
    else { this.open.delete(j.kind + j.key); j.reject(new Error(m.error)); }
    this.pump();
  }
}
