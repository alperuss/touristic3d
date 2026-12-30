/** Web worker: downloads and builds blocks. One message in, one out; geometry travels as transferables. */
import type { AreaDef } from '../contracts';
import { buildBlockFrom, buildNets } from './block';
import { addPlaces, loadContext, type BlockContext } from './context';
import { wrapX } from './frame';
import { PackSource } from './pack';
import { FolderSource, LiveSource, type Theme, type TileSource } from './tiles';

export type SourceDef = { kind: 'live'; release: string; flat?: boolean /* no terrain server today */ } | { kind: 'folder' | 'pack'; base: string };
export type ToWorker = { type: 'init'; area: AreaDef; source: SourceDef; lean?: boolean /* small caches */ } | { type: 'block' | 'nets'; id: number; key: number };
export type FromWorker = { id: number; ok: true; data: unknown } | { id: number; ok: false; error: string } | { id: number; loaded: true };

/** remembers the last tiles: a block also reads the shores and roofs beside it, which are the next blocks' own tiles */
export class RecentSource implements TileSource {
  private last = new Map<string, Promise<ArrayBuffer | null>>(); readonly release: string;
  constructor(private src: TileSource, private keep = 20) { this.release = src.release; }
  private get(k: string, f: () => Promise<ArrayBuffer | null>) { let p = this.last.get(k); if (p) this.last.delete(k); else { p = f(); p.catch(() => this.last.delete(k)); } this.last.set(k, p); while (this.last.size > this.keep) this.last.delete(this.last.keys().next().value!); return p; }
  vector(theme: Theme, z: number, x: number, y: number) { x = wrapX(x, z); /* the neighbour across the date line */ return this.get(`${theme}/${z}/${x}/${y}`, () => this.src.vector(theme, z, x, y)); }
  dem(z: number, x: number, y: number) { x = wrapX(x, z); return this.get(`dem/${z}/${x}/${y}`, () => this.src.dem(z, x, y)); }
  forget() { this.last.clear(); }
}
export const makeSource = (s: SourceDef, keep?: number): RecentSource => new RecentSource(s.kind === 'live' ? new LiveSource(s.release, s.flat) : s.kind === 'pack' ? new PackSource(s.base) : new FolderSource(s.base), keep);
const IDLE = 12000; // ms without work until the caches are emptied: the tiles are still in the browser's store
/** every distinct ArrayBuffer inside a plain data structure */
export function buffersOf(o: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (!o || typeof o !== 'object') return out;
  if (ArrayBuffer.isView(o)) { if (o.buffer instanceof ArrayBuffer) out.add(o.buffer); } else if (Array.isArray(o)) { if (o.length && typeof o[0] === 'object') for (const v of o) buffersOf(v, out); } else for (const v of Object.values(o)) buffersOf(v, out);
  return out;
}

/** answers the messages of a block pool: in the worker, or on the page where no worker can start */
export function serve(post: (msg: FromWorker, t?: Transferable[]) => void): (m: ToWorker) => Promise<void> {
  let area: AreaDef, src: RecentSource, keep = 5, busy = 0, rest: ReturnType<typeof setTimeout> | undefined; const ctx = new Map<number, { c: Promise<BlockContext>; full: boolean }>();
  // the same block is asked for twice (streets first for the route search, everything later), so keep a few inputs
  // (a context of a dense quarter takes some fifty megabytes)
  const context = async (key: number, full: boolean) => { let e = ctx.get(key); if (e) ctx.delete(key); else { const c = loadContext(src, area, key, { scenery: full }); e = { c, full }; c.catch(() => ctx.delete(key)); } ctx.set(key, e); while (ctx.size > keep) ctx.delete(ctx.keys().next().value!); const c = await e.c; if (full && !e.full) { e.full = true; await addPlaces(src, c); } return c; };
  return async (m) => {
    if (m.type === 'init') { area = m.area; src = makeSource(m.source, m.lean ? 10 : undefined); keep = m.lean ? 2 : 5; ctx.clear(); return; }
    busy++; clearTimeout(rest);
    try { const c = await context(m.key, m.type === 'block'); post({ id: m.id, loaded: true }); const data = m.type === 'nets' ? buildNets(c) : buildBlockFrom(c); if (m.type === 'block') ctx.delete(m.key); post({ id: m.id, ok: true, data }, [...buffersOf(data)]); }
    catch (err) { post({ id: m.id, ok: false, error: err instanceof Error ? `${err.message}\n${err.stack}` : String(err) }); }
    if (!--busy) rest = setTimeout(() => { ctx.clear(); src.forget(); }, IDLE);
  };
}
if (typeof self !== 'undefined' && typeof (self as unknown as { importScripts?: unknown }).importScripts === 'function') { const f = serve(self.postMessage.bind(self) as (msg: FromWorker, t?: Transferable[]) => void); self.onmessage = (e: MessageEvent<ToWorker>) => f(e.data); }
