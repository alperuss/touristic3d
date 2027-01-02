/** Web worker: downloads and builds blocks. One message in, one out; geometry travels as transferables. */
import { BLOCK_Z, type AreaDef, type BlockData, type NetBlock } from '../contracts';
import { buildBlockFrom, buildEarly, buildNets } from './block';
import { fetchBlock, loadContext, type BlockContext, type Share } from './context';
import { Frame, keyTile, wrapX } from './frame';
import { quartersOf } from './named';
import { PackSource } from './pack';
import { line } from './store';
import { decode, FolderSource, LiveSource, THEME_Z, type Theme, type TileSource } from './tiles';

export type SourceDef = { kind: 'live'; release: string; flat?: boolean /* no terrain server today */ } | { kind: 'folder' | 'pack'; base: string };
export type ToWorker = { type: 'init'; area: AreaDef; source: SourceDef; lean?: boolean /* small caches */ }
  | { type: 'warm'; source: SourceDef; lean?: boolean; keys?: number[] } /* somebody may open a city soon: tables of contents, and the tiles of these blocks. Their heights need no area yet */
  | { type: 'hush'; on: boolean } /* a search waits for its streets: houses leave it the line (store.ts) */
  | { type: 'block'; id: number; key: number; early?: boolean /* send houses and land first */ } | { type: 'nets'; id: number; key: number }
  | { type: 'ways' | 'roads' | 'lanes'; id: number; key: number } /* streets and tracks alone: `ways` for a route search, `roads` as high as the city stands, to draw a ride on; `lanes` also as wide as the houses beside them allow, for a ride */ | { type: 'quarters'; id: number; key: number } | { type: 'houses'; id: number; key: number; parks: boolean } /* what is looked at from afar; `parks`: the fine map of the land is there anyway */;
export type FromWorker = { id: number; ok: true; data: unknown } | { id: number; ok: false; error: string } | { id: number; loaded: true } | { id: number; early: BlockData } | { id: number; nets: NetBlock } /* the streets of a block that is still being built: a search may wait for them */;

/** remembers the last tiles: a block also reads the shores and roofs beside it, which are the next blocks' own tiles */
export class RecentSource implements TileSource {
  private last = new Map<string, Promise<ArrayBuffer | null>>(); readonly release: string;
  constructor(private src: TileSource, private keep = 20) { this.release = src.release; }
  private get(k: string, f: () => Promise<ArrayBuffer | null>) { let p = this.last.get(k); if (p) this.last.delete(k); else { p = f(); p.catch(() => this.last.delete(k)); } this.last.set(k, p); while (this.last.size > this.keep) this.last.delete(this.last.keys().next().value!); return p; }
  vector(theme: Theme, z: number, x: number, y: number) { x = wrapX(x, z); /* the neighbour across the date line */ return this.get(`${theme}/${z}/${x}/${y}`, () => this.src.vector(theme, z, x, y)); }
  dem(z: number, x: number, y: number) { x = wrapX(x, z); return this.get(`dem/${z}/${x}/${y}`, () => this.src.dem(z, x, y)); }
  forget() { this.last.clear(); }
  warm() { return this.src instanceof LiveSource ? this.src.warm() : Promise.resolve(); }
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
  let area: AreaDef, src: RecentSource, from = '', keep = 5, busy = 0, rest: ReturnType<typeof setTimeout> | undefined; const ctx = new Map<number, Promise<BlockContext>>();
  /** the same map as before keeps its tables of contents and what was fetched ahead */
  const use = (s: SourceDef, lean?: boolean) => { const k = JSON.stringify(s); if (k !== from) { from = k; src = makeSource(s, lean ? 12 : undefined); } keep = lean ? 2 : 5; };
  // the same block is asked for twice (streets first for a trip, everything later), so keep a few inputs
  // (a context of a dense quarter takes some fifty megabytes)
  const context = (key: number, early?: (c: BlockContext) => void) => { let c = ctx.get(key); if (c) ctx.delete(key); else { c = loadContext(src, area, key, early); c.catch(() => ctx.delete(key)); } ctx.set(key, c); while (ctx.size > keep) ctx.delete(ctx.keys().next().value!); return c; };
  return async (m) => {
    if (m.type === 'init') { area = m.area; use(m.source, m.lean); ctx.clear(); return; }
    if (m.type === 'warm') { use(m.source, m.lean); if (!m.keys?.length) void src.warm(); for (const k of m.keys ?? []) { const t = fetchBlock(src, k, 'houses'); t.houses.catch(() => {}); /* the first picture: streets and trees must not share the line with it */ } return; }
    if (m.type === 'hush') { line.hush(m.on); return; }
    busy++; clearTimeout(rest); const mine = area; // a worker outlives its city
    try {
      if (m.type === 'quarters') { const [x, y] = keyTile(BLOCK_Z, m.key), d = BLOCK_Z - THEME_Z.divisions, b = await src.vector('divisions', THEME_Z.divisions, x >> d, y >> d); if (mine !== area) return; post({ id: m.id, ok: true, data: b ? quartersOf(decode(b, new Frame(area), THEME_Z.divisions, x >> d, y >> d, ['division']).division ?? [], area.country) : [] }); return; }
      if (m.type === 'ways' || m.type === 'roads' || m.type === 'lanes' || m.type === 'houses') { const share: Share = m.type === 'lanes' ? 'block' : m.type === 'roads' ? 'ways' : m.type === 'ways' ? 'search' : m.type, c = await loadContext(src, area, m.key, undefined, share, m.type === 'houses' && m.parks); if (mine !== area) return; post({ id: m.id, loaded: true }); const data = m.type === 'houses' ? buildEarly(c) : buildNets(c); post({ id: m.id, ok: true, data }, [...buffersOf(data)]); return; }
      const c = await context(m.key, m.type === 'block' && m.early ? (h) => { if (mine !== area) throw new Error('another city'); const early = buildEarly(h); post({ id: m.id, early }, [...buffersOf(early)]); } : undefined); if (mine !== area) return;
      post({ id: m.id, loaded: true }); const nets = buildNets(c); if (m.type === 'block') { post({ id: m.id, nets }); await new Promise((r) => setTimeout(r)); if (mine !== area) return; } const data = m.type === 'nets' ? nets : buildBlockFrom(c, undefined, nets); if (m.type === 'block') ctx.delete(m.key); post({ id: m.id, ok: true, data }, [...buffersOf(data)]);
    } catch (err) { if (mine === area) post({ id: m.id, ok: false, error: err instanceof Error ? `${err.message}\n${err.stack}` : String(err) }); }
    finally { if (!--busy) rest = setTimeout(() => { ctx.clear(); src.forget(); }, IDLE); }
  };
}
if (typeof self !== 'undefined' && typeof (self as unknown as { importScripts?: unknown }).importScripts === 'function') { const f = serve(self.postMessage.bind(self) as (msg: FromWorker, t?: Transferable[]) => void); self.onmessage = (e: MessageEvent<ToWorker>) => f(e.data); }
