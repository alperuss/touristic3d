/**
 * Bytes of the world tiles, kept by the browser (Cache API): all workers share them, so nothing is downloaded twice, the next visit starts
 * at once, and a city seen before works without a connection. Where a browser offers no such storage it all still works, straight from the net.
 */
const PREFIX = 't3d-tiles-', LIMIT = 1.2e9; // bytes on the visitor's disk
const STALL = 12000; // ms without a single byte: the line is dead, better ask again

export class Store {
  private cache: Promise<Cache | null>;
  constructor(readonly name: string, private tiles = true) { this.cache = open(tiles ? PREFIX + name : name); }
  /** forgets everything */
  async drop() { try { await caches.delete(this.tiles ? PREFIX + this.name : this.name); } catch { /* there was none */ } }
  /** the stored bytes, or what `load` brings; null = there is no such tile */
  async bytes(key: string, load: () => Promise<ArrayBuffer | null>): Promise<ArrayBuffer | null> {
    const c = await this.cache; if (!c) return load(); const url = `https://tiles.invalid/${key}`, old = await read(c, url); if (old) return old.b;
    return new Promise((ok, no) => {
      const work = async () => { // whoever comes second waits for the first one instead of downloading it as well
        const now = await read(c, url); if (now) return ok(now.b); let b: ArrayBuffer | null; try { b = await load(); } catch (e) { return no(e); }
        const r = new Response(b, { headers: { 'x-none': b ? '' : '1' } }); ok(b); await c.put(url, r).catch(() => {});
      };
      if (navigator.locks) navigator.locks.request(`t3d ${url}`, work).catch(no); else void work();
    });
  }
}
async function open(name: string): Promise<Cache | null> { try { return typeof caches === 'undefined' ? null : await caches.open(name); } catch { return null; } } // private windows, sandboxed frames
/** Takes away last month's map, and everything when the disk is full. Counting what is stored takes the browser up to a second: the page does it once, when nobody waits. */
export async function tidy(release: string): Promise<void> {
  try {
    if (typeof caches === 'undefined') return; const all = await caches.keys(), use = await navigator.storage?.estimate?.().catch(() => null), full = !!use && (use.usage ?? 0) > Math.min(LIMIT, (use.quota ?? Infinity) * 0.6);
    for (const k of all) if (k.startsWith('t3d-') && (full || (k.startsWith(PREFIX) && k !== PREFIX + release))) await caches.delete(k);
  } catch { /* nothing to tidy */ }
}
async function read(c: Cache, url: string): Promise<{ b: ArrayBuffer | null } | null> { try { const r = await c.match(url); return r ? { b: r.headers.get('x-none') ? null : await r.arrayBuffer() } : null; } catch { return null; } }

export class HttpError extends Error { constructor(readonly status: number, url: string) { super(`HTTP ${status} ${url.split('/').slice(-2).join('/')}`); } }
/** Megabytes that only make the picture finer leave the line while somebody waits for the answer of a search, and go on where they stopped when it is free again. */
class Line {
  private shut = false; private waiting: (() => void)[] = []; private flying = new Set<AbortController>();
  hush(on: boolean) { if (on === this.shut) return; this.shut = on; if (on) for (const c of this.flying) c.abort(); else for (const f of this.waiting.splice(0)) f(); }
  free(): Promise<void> | null { return this.shut ? new Promise((r) => { this.waiting.push(r); }) : null; }
  async run<T>(f: (off: AbortSignal) => Promise<T>): Promise<T> { for (;;) { await this.free(); const c = new AbortController(); this.flying.add(c); try { return await f(c.signal); } catch (e) { if (!c.signal.aborted) throw e; } finally { this.flying.delete(c); } } }
}
/** one per worker */
export const line = new Line();
/** part of a file; what has arrived before the line broke, or had to be left to others, is not asked for again */
export async function range(url: string, from: number, length: number, later = false): Promise<ArrayBuffer> {
  const o = new Uint8Array(length); let n = 0; const get = async (off?: AbortSignal) => { if (n < length) await download(url, { range: `bytes=${from + n}-${from + length - 1}` }, off, (v) => { const q = v.subarray(0, length - n); o.set(q, n); n += q.length; }); };
  await retry(async () => { await (later ? line.run(get) : get()); }); return n < length ? o.buffer.slice(0, n) : o.buffer;
}
/** a download that gives up when nothing arrives any more. `take` gets the bytes as they come, then none are returned */
export async function download(url: string, headers: Record<string, string> = {}, off?: AbortSignal, take?: (v: Uint8Array) => void): Promise<{ b: ArrayBuffer; etag?: string }> {
  const stop = new AbortController(); if (off?.aborted) stop.abort(); off?.addEventListener('abort', () => stop.abort(), { once: true }); let t = setTimeout(() => stop.abort(), STALL); const alive = () => { clearTimeout(t); t = setTimeout(() => stop.abort(), STALL); };
  try {
    const r = await fetch(url, { headers, signal: stop.signal, cache: headers.range ? 'no-store' : 'default' /* the browser's own cache lets only one request at a time into a file: parts of one archive would queue up for seconds. They are kept here anyway */ }); alive(); if (!r.ok || (headers.range && r.status !== 206)) { stop.abort(); throw new HttpError(r.status, url); } /* never the whole archive */ const etag = r.headers.get('etag') ?? undefined; if (!r.body) { const b = await r.arrayBuffer(); take?.(new Uint8Array(b)); return { b, etag }; }
    const parts: Uint8Array[] = [], q = r.body.getReader(); let n = 0; for (;;) { const { done, value } = await q.read(); if (done) break; alive(); if (take) { take(value); continue; } parts.push(value); n += value.length; } if (take) return { b: new ArrayBuffer(0), etag };
    if (parts.length === 1 && parts[0].byteLength === parts[0].buffer.byteLength) return { b: parts[0].buffer as ArrayBuffer, etag }; const o = new Uint8Array(n); let at = 0; for (const p of parts) { o.set(p, at); at += p.length; } return { b: o.buffer, etag };
  } finally { clearTimeout(t); }
}
/** tries again with growing pauses; without a connection it waits for one first. A plain "no" of the server is final, and so are two attempts in silence: each costs STALL. */
export async function retry<T>(f: () => Promise<T>, n = 3): Promise<T> {
  for (let i = 0, silent = 0; ; i++) try { return await f(); } catch (e) {
    if (i >= n || ((e as Error)?.name === 'AbortError' && ++silent > 1) || (e instanceof HttpError && e.status < 500 && e.status !== 429 && e.status !== 408)) throw e;
    if (!i && typeof navigator !== 'undefined' && navigator.onLine === false) await online(8000); await new Promise((r) => setTimeout(r, 300 * 2 ** i * (0.7 + Math.random() * 0.6)));
  }
}
/** a file of our own site: one lost request must not cost the sights or the lines of a city */
export const fetchFile = async (url: string, off?: AbortSignal): Promise<ArrayBuffer> => (await retry(() => download(url, {}, off), off ? 0 : undefined)).b;
const online = (ms: number) => new Promise<void>((r) => { const t = setTimeout(r, ms); globalThis.addEventListener?.('online', () => { clearTimeout(t); r(); }, { once: true }); });
