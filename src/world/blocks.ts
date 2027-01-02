/** Main-thread side of the block workers: a prioritised queue in front of a small pool. */
import type { AreaDef, BlockData, NetBlock, Quarter } from '../contracts';
import { device } from '../app/device';
import type { FromWorker, SourceDef, ToWorker } from '../geo/worker';

type Kind = 'block' | 'nets' | 'ways' | 'roads' | 'lanes' | 'houses' | 'quarters';
interface Job { key: number; kind: Kind; prio: number; resolve(v: unknown): void; reject(e: Error): void; promise: Promise<unknown>; tries: number; loaded?: boolean; /** wants houses and land before the rest */ hear?: ((b: BlockData) => void)[]; early?: BlockData; /** asked for ahead of time: stays until somebody takes it */ ahead?: boolean; ready?: boolean; parks?: boolean; /** its streets are there before the rest */ nets?: NetBlock; streets?: ((n: NetBlock) => void)[] }

/** from here on a job belongs to a search (world.ts: SEARCH) */
const SEARCHED = -1e5;
/** a worker, or the same code on the page where workers are forbidden (sandboxed frames): slow, but there is a city */
type Hand = Pick<Worker, 'postMessage' | 'terminate'> & { onmessage: ((e: MessageEvent<FromWorker>) => void) | null; onerror: ((e: ErrorEvent) => void) | null };
class Local implements Hand {
  onmessage: Hand['onmessage'] = null; onerror: Hand['onerror'] = null; private dead = false;
  private run = import('../geo/worker').then((m) => m.serve((d) => { if (!this.dead) this.onmessage?.({ data: d } as MessageEvent<FromWorker>); }));
  postMessage(m: unknown) { void this.run.then((f) => f(m as ToWorker)); }
  terminate() { this.dead = true; }
}

/** One pool for the whole visit: workers that are warm and know the tables of contents of the map open the next city twice as fast. */
export class BlockPool {
  private workers: { w: Hand; busy: number }[] = []; private queue: Job[] = []; private open = new Map<string, Job>(); private flying = new Map<number, { job: Job; w: number }>(); private seq = 0; private home = new Map<number, number>(); // block -> the worker that holds its input
  constructor(private area?: AreaDef, private source?: SourceDef, size = Math.max(1, Math.min(device.lean ? 2 : device.cores >= 8 ? 4 : 3 /* each keeps some fifty megabytes of map */, device.cores - 1))) {
    for (let i = 0; i < size; i++) this.workers.push({ w: this.hire(i), busy: 0 });
  }
  /** another place on Earth: whatever is on its way for the last one is forgotten */
  start(area: AreaDef, source: SourceDef) { this.stop(); this.area = area; this.source = source; for (const s of this.workers) this.init(s.w); }
  /** somebody may open a city soon: opens the archives, with `keys` also fetches the tiles of these blocks */
  warm(source: SourceDef, keys?: number[]) {
    if (!keys?.length) for (const s of this.workers.slice(0, 1)) s.w.postMessage({ type: 'warm', source, lean: device.lean } satisfies ToWorker); // one asks, the others find it in the store
    else keys.forEach((k, i) => { const h = i % this.workers.length; this.home.set(k, h); this.workers[h].w.postMessage({ type: 'warm', source, lean: device.lean, keys: [k] } satisfies ToWorker); });
  }
  private crashes = 0;
  private init(w: Hand) { if (this.area && this.source) w.postMessage({ type: 'init', area: this.area, source: this.source, lean: device.lean } satisfies ToWorker); }
  private hire(i: number): Hand {
    let w: Hand; try { w = this.crashes > 5 ? new Local() : new Worker(new URL('../geo/worker.ts', import.meta.url), { type: 'module' }); } catch { w = new Local(); } w.onmessage = (e: MessageEvent<FromWorker>) => this.done(e.data);
    // a worker that could not start or died answers nobody: hand its jobs back and hire another one
    w.onerror = (e) => { console.warn('block worker', e.message); const s = this.workers[i]; if (s?.w !== w) return; w.terminate(); setTimeout(() => { if (this.workers[i]?.w !== w) return; const lost = [...this.flying].filter(([, f]) => f.w === i).map(([id]) => id); /* counted now: until here jobs still went to the dead one */ if (this.crashes++ < 12) s.w = this.hire(i); for (const id of lost) this.done({ id, ok: false, error: 'the block worker stopped' }); }, 400); };
    this.init(w); if (this.hushed) w.postMessage({ type: 'hush', on: true } satisfies ToWorker); return w;
  }
  nets(key: number, prio = 0): Promise<NetBlock> { return this.coming(key, true) ?? (this.ask(key, 'nets', prio) as Promise<NetBlock>); }
  /** the streets of a block that is being built at this moment; `queued`: or that somebody waits for */
  private coming(key: number, queued = false): Promise<NetBlock> | null {
    const j = this.open.get(`block${key}`); if (!j || j.tries || (!(queued && j.prio < 0) && !j.ready && ![...this.flying.values()].some((f) => f.job === j))) return null; if (j.nets) return Promise.resolve(j.nets);
    return new Promise((ok, no) => { (j.streets ??= []).push(ok); j.promise.then((b) => ok((b as BlockData).nets), no); });
  }
  /** `early` is called with houses and land as soon as they are there and before the promise; never when the block was on its way already without them */
  block(key: number, prio = 0, early?: (b: BlockData) => void) { return this.ask(key, 'block', prio, early) as Promise<BlockData>; }
  /** streets and tracks without the houses: the fifth part of the bytes, good enough to look for a route. `roads`: to draw a ride on; `lanes`: as wide as the houses beside them allow */
  ways(key: number, prio = 0, kind: 'ways' | 'roads' | 'lanes' = 'ways'): Promise<NetBlock> { return this.coming(key) ?? (this.ask(key, kind, prio) as Promise<NetBlock>); }
  /** names of the quarters around a block, sixteen blocks at once */
  quarters(key: number) { return this.ask(key, 'quarters', 900) as Promise<Quarter[]>; }
  /** houses and land for the view from afar */
  houses(key: number, prio = 0, parks = false) { const j = this.job(key, 'houses', prio, false); if (j.ready) this.open.delete('houses' + key); j.ahead = false; j.parks = parks; this.pump(); return j.promise as Promise<BlockData>; }
  /** builds houses and land of a block before anybody needs them; the next call of `houses` gets them */
  ahead(key: number, prio: number) { const j = this.job(key, 'houses', prio, false); if (!j.ahead && !j.ready) j.ahead = true; this.pump(); }
  /** lower number = sooner; Infinity drops a job that has not started */
  prioritise(f: (key: number, kind: Kind) => number) {
    for (const j of this.queue) j.prio = f(j.key, j.kind);
    this.queue = this.queue.filter((j) => { if (j.prio !== Infinity) return true; this.open.delete(j.kind + j.key); j.reject(new Error('dropped')); return false; });
  }
  get pending() { return this.queue.length + this.flying.size; }
  /** tells everybody who waits; the workers stay */
  stop() { const old = [...this.open.values()]; this.queue = []; this.flying.clear(); this.open.clear(); this.home.clear(); for (const s of this.workers) s.busy = 0; this.hush(); for (const j of old) j.reject(new Error('dropped')); /* waiting, on their way or between two tries */ }
  dispose() { for (const s of this.workers) s.w.terminate(); this.stop(); this.workers = []; }

  private job(key: number, kind: Kind, prio: number, early: boolean): Job {
    const id = kind + key, o = this.open.get(id); if (o) { o.prio = Math.min(o.prio, prio); return o; }
    const j = { key, kind, prio, tries: 0, hear: early ? [] : undefined } as unknown as Job; j.promise = new Promise((a, b) => { j.resolve = a; j.reject = b; }); j.promise.catch(() => {}); this.open.set(id, j); this.queue.push(j); return j;
  }
  private ask(key: number, kind: Kind, prio: number, early?: (b: BlockData) => void): Promise<unknown> {
    const j = this.job(key, kind, prio, !!early); j.ahead = false; if (j.ready) { this.open.delete(kind + key); return j.promise; }
    if (early) { if (j.early) { early(j.early); j.early = undefined; } else j.hear?.push(early); } this.pump(); return j.promise;
  }
  /** the map of the whole city is on its way: a megabyte of houses waits until it is there. A search does not */ held = false;
  hold(on: boolean) { this.held = on; if (!on) this.pump(); }
  /** views leave the last worker alone: a search that starts meanwhile must not queue behind seconds of roofs. Otherwise it takes one block of houses at a time, so that a search waits for that one at most */ spare = false;
  /** the worker that knows this block, or the one with the least to do; -1 = all have their hands full */
  private hand(j: Job): number {
    const h = this.home.get(j.key), n = this.workers.length, view = (j.kind === 'houses' || j.kind === 'block') && j.prio > -1e3, m = this.spare && n > 2 && view ? n - 1 : n, free = (i: number) => this.workers[i]?.busy < (view && n > 1 && i === n - 1 ? 1 : this.hushed && j.kind === 'ways' ? 4 /* the houses in there only wait for the line */ : 2); if (h !== undefined && h < m && free(h) && (!this.workers[h].busy || (j.kind !== 'ways' && j.kind !== 'roads' && j.kind !== 'lanes') /* a search does not queue behind roofs while another one rests */)) return h; if (h !== undefined && j.kind === 'nets') return -1;
    let b = -1; this.workers.forEach((w, i) => { if (i < m && free(i) && (b < 0 || w.busy < this.workers[b].busy)) b = i; }); return b;
  }
  /** somebody waits for an answer and its streets are not there yet: what is only to be looked at leaves the line */
  private hushed = false;
  private hush() { let on = false; for (const j of this.open.values()) on ||= j.kind === 'ways' && j.prio <= SEARCHED && !j.loaded; if (on === this.hushed) return; this.hushed = on; for (const s of this.workers) s.w.postMessage({ type: 'hush', on } satisfies ToWorker); }
  private pump() {
    this.hush(); this.queue.sort((a, b) => a.prio - b.prio); let urgent = false; for (const f of this.flying.values()) urgent ||= f.job.prio < 0 && !f.job.loaded; // what somebody waits for has the line for itself
    for (let i = 0; i < this.queue.length;) {
      // two jobs overlap in a worker, so that one downloads while one computes
      const j = this.queue[i]; if (this.held && (j.kind === 'houses' || j.kind === 'block')) { i++; continue; } if (j.prio < 0) urgent = true; else if (urgent) break; const s = this.hand(j); if (s < 0) { i++; continue; }
      this.queue.splice(i, 1); this.home.set(j.key, s); if (this.home.size > 200) this.home.delete(this.home.keys().next().value!); const id = ++this.seq; this.flying.set(id, { job: j, w: s }); this.workers[s].busy++; this.workers[s].w.postMessage(j.kind === 'houses' ? { type: 'houses', id, key: j.key, parks: !!j.parks } satisfies ToWorker : j.kind !== 'block' ? { type: j.kind, id, key: j.key } satisfies ToWorker : { type: 'block', id, key: j.key, early: !!j.hear } satisfies ToWorker);
    }
  }
  private done(m: FromWorker) {
    const f = this.flying.get(m.id); if (!f) return; const j = f.job; if ('loaded' in m) { j.loaded = true; this.pump(); return; }
    if ('nets' in m) { j.nets = m.nets; const l = j.streets ?? []; j.streets = undefined; for (const f of l) f(m.nets); return; }
    if ('early' in m) { const l = j.hear ?? []; j.hear = undefined; if (l.length) for (const h of l) h(m.early); else j.early = m.early; return; }
    this.flying.delete(m.id); this.workers[f.w].busy--; j.early = j.nets = undefined;
    if (m.ok) { if (j.ahead) j.ready = true; else this.open.delete(j.kind + j.key); j.resolve(m.data); }
    else if (++j.tries < 2) { j.loaded = false; setTimeout(() => { if (this.open.get(j.kind + j.key) === j) { this.queue.push(j); this.pump(); } }, 600 * j.tries); }
    else { this.open.delete(j.kind + j.key); j.reject(new Error(m.error)); }
    this.pump();
  }
}
