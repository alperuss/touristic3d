/** Web worker: downloads and builds blocks. One message in, one out; geometry travels as transferables. */
import type { AreaDef } from '../contracts';
import { buildBlockFrom, buildNets } from './block';
import { loadContext, type BlockContext } from './context';
import { FolderSource, LiveSource, type TileSource } from './tiles';

export type SourceDef = { kind: 'live'; release: string } | { kind: 'folder'; base: string };
export type ToWorker = { type: 'init'; area: AreaDef; source: SourceDef } | { type: 'block' | 'nets'; id: number; key: number };
export type FromWorker = { id: number; ok: true; data: unknown } | { id: number; ok: false; error: string };

export const makeSource = (s: SourceDef): TileSource => (s.kind === 'live' ? new LiveSource(s.release) : new FolderSource(s.base));
/** every distinct ArrayBuffer inside a plain data structure */
export function buffersOf(o: unknown, out = new Set<ArrayBuffer>()): Set<ArrayBuffer> {
  if (!o || typeof o !== 'object') return out;
  if (ArrayBuffer.isView(o)) { if (o.buffer instanceof ArrayBuffer) out.add(o.buffer); } else if (Array.isArray(o)) { if (o.length && typeof o[0] === 'object') for (const v of o) buffersOf(v, out); } else for (const v of Object.values(o)) buffersOf(v, out);
  return out;
}

if (typeof self !== 'undefined' && typeof (self as unknown as { importScripts?: unknown }).importScripts === 'function') {
  let area: AreaDef, src: TileSource; const ctx = new Map<number, Promise<BlockContext>>();
  // the same block is asked for twice (streets first for the route search, everything later), so keep a few inputs
  const context = (key: number) => { let c = ctx.get(key); if (c) ctx.delete(key); else { c = loadContext(src, area, key); c.catch(() => ctx.delete(key)); } ctx.set(key, c); while (ctx.size > 8) ctx.delete(ctx.keys().next().value!); return c; };
  self.onmessage = async (e: MessageEvent<ToWorker>) => {
    const m = e.data; if (m.type === 'init') { area = m.area; src = makeSource(m.source); ctx.clear(); return; }
    const post = self.postMessage.bind(self) as (msg: FromWorker, t?: Transferable[]) => void;
    try { const c = await context(m.key), data = m.type === 'nets' ? buildNets(c) : buildBlockFrom(c); if (m.type === 'block') ctx.delete(m.key); post({ id: m.id, ok: true, data }, [...buffersOf(data)]); }
    catch (err) { post({ id: m.id, ok: false, error: err instanceof Error ? `${err.message}\n${err.stack}` : String(err) }); }
  };
}
