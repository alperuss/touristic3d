/** Web worker: downloads and builds blocks. One message in, one out; geometry travels as transferables. */
import type { AreaDef } from '../contracts';
import { buildBlockFrom, buildNets } from './block';
import { addPlaces, loadContext, type BlockContext } from './context';
import { FolderSource, LiveSource, type Theme, type TileSource } from './tiles';

export type SourceDef = { kind: 'live'; release: string } | { kind: 'folder'; base: string };
export type ToWorker = { type: 'init'; area: AreaDef; source: SourceDef } | { type: 'block' | 'nets'; id: number; key: number };
export type FromWorker = { id: number; ok: true; data: unknown } | { id: number; ok: false; error: string } | { id: number; loaded: true };

/** remembers the last tiles: a block also reads the shores and roofs beside it, which are the next blocks' own tiles */
export class RecentSource implements TileSource {
  private last = new Map<string, Promise<ArrayBuffer | null>>(); readonly release: string;
  constructor(private src: TileSource, private keep = 20) { this.release = src.release; }
  private get(k: string, f: () => Promise<ArrayBuffer | null>) { let p = this.last.get(k); if (p) this.last.delete(k); else { p = f(); p.catch(() => this.last.delete(k)); } this.last.set(k, p); while (this.last.size > this.keep) this.last.delete(this.last.keys().next().value!); return p; }
  vector(theme: Theme, z: number, x: number, y: number) { return this.get(`${theme}/${z}/${x}/${y}`, () => this.src.vector(theme, z, x, y)); }
  dem(z: number, x: number, y: number) { return this.get(`dem/${z}/${x}/${y}`, () => this.src.dem(z, x, y)); }
}
export const makeSource = (s: SourceDef): TileSource => new RecentSource(s.kind === 'live' ? new LiveSource(s.release) : new FolderSource(s.base));
const KEEP = ((globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory ?? 8) < 6 ? 2 : 5;
/** every distinct ArrayBuffer inside a plain data structure */
export function buffersOf(o: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (!o || typeof o !== 'object') return out;
  if (ArrayBuffer.isView(o)) { if (o.buffer instanceof ArrayBuffer) out.add(o.buffer); } else if (Array.isArray(o)) { if (o.length && typeof o[0] === 'object') for (const v of o) buffersOf(v, out); } else for (const v of Object.values(o)) buffersOf(v, out);
  return out;
}

if (typeof self !== 'undefined' && typeof (self as unknown as { importScripts?: unknown }).importScripts === 'function') {
  let area: AreaDef, src: TileSource; const ctx = new Map<number, { c: Promise<BlockContext>; full: boolean }>();
  // the same block is asked for twice (streets first for the route search, everything later), so keep a few inputs
  // (a context of a dense quarter takes some fifty megabytes)
  const context = async (key: number, full: boolean) => { let e = ctx.get(key); if (e) ctx.delete(key); else { const c = loadContext(src, area, key, { scenery: full }); e = { c, full }; c.catch(() => ctx.delete(key)); } ctx.set(key, e); while (ctx.size > KEEP) ctx.delete(ctx.keys().next().value!); const c = await e.c; if (full && !e.full) { e.full = true; await addPlaces(src, c); } return c; };
  self.onmessage = async (e: MessageEvent<ToWorker>) => {
    const m = e.data; if (m.type === 'init') { area = m.area; src = makeSource(m.source); ctx.clear(); return; }
    const post = self.postMessage.bind(self) as (msg: FromWorker, t?: Transferable[]) => void;
    try { const c = await context(m.key, m.type === 'block'); post({ id: m.id, loaded: true }); const data = m.type === 'nets' ? buildNets(c) : buildBlockFrom(c); if (m.type === 'block') ctx.delete(m.key); post({ id: m.id, ok: true, data }, [...buffersOf(data)]); }
    catch (err) { post({ id: m.id, ok: false, error: err instanceof Error ? `${err.message}\n${err.stack}` : String(err) }); }
  };
}
