/**
 * World tiles, straight from the public Overture Maps archives (PMTiles on S3, no key, no server of our own).
 * Runs in the browser, in workers and in Node.
 */
import { PMTiles, type Source } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import type { Frame } from './frame';
import { download, HttpError, range, retry, Store } from './store';

export type Theme = 'buildings' | 'transportation' | 'base' | 'places' | 'divisions';
export const THEME_Z: Record<Theme, number> = { buildings: 14, transportation: 14, base: 13, places: 14, divisions: 12 };
const BUCKET = 'https://overturemaps-extras-us-west-2.s3.amazonaws.com';
const DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';

export interface TileSource {
  readonly release: string;
  vector(theme: Theme, z: number, x: number, y: number): Promise<ArrayBuffer | null>;
  dem(z: number, x: number, y: number): Promise<ArrayBuffer | null>;
}

const LAST = 't3d.release'; // the map of the last visit still works when the listing cannot be reached
/** every release in the bucket, newest first */
async function releases(): Promise<string[]> {
  const t = new TextDecoder().decode((await retry(() => download(`${BUCKET}/?list-type=2&prefix=tiles/&delimiter=/`), 2)).b), all = [...t.matchAll(/<Prefix>tiles\/([^/<]+)\/<\/Prefix>/g)].map((m) => m[1]).sort().reverse(); if (!all.length) throw new Error('no Overture tile release found'); return all;
}
const box = () => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
/** The release this version of the page was made with. They are replaced monthly: it is only the first guess of a visitor who has never been here, LiveSource goes on with the newest one when it is gone. */
export const KNOWN = '2026-12-16.0';
/** the release to begin with at once, without asking the bucket */
export function lastRelease(): string { const r = box()?.getItem(LAST) ?? ''; return /^\d{4}-\d\d-\d\d\.\d+$/.test(r) && r > KNOWN ? r : KNOWN; }
/** Newest release present in the bucket. */
export async function latestRelease(): Promise<string> {
  try { const [r] = await releases(); try { box()?.setItem(LAST, r); } catch { /* full or forbidden */ } return r; }
  catch (e) { const r = box()?.getItem(LAST); if (r) return r; throw e; }
}

/** one archive, read in ranges through the store */
/** bytes from which on houses wait for a search; the fine map of land and trees weighs up to a megabyte as well */
const BULK = 1e5;
class Archive implements Source {
  constructor(private url: string, private name: string, private store: Store) {}
  getKey() { return this.url; }
  async getBytes(offset: number, length: number) { const b = await this.store.bytes(`${this.name}/${offset}-${length}`, () => range(this.url, offset, length, this.name === 'buildings' ? length > BULK : this.name === 'base' && length > 4 * BULK)); return { data: b! }; } // a release never changes: no need to compare versions
}
/** answers for an archive that is not there (any more) or got other contents */
const GONE = new Set([403, 404, 410, 416]);
export class LiveSource implements TileSource {
  private archives = new Map<Theme, PMTiles>(); private store?: Store; private hills = new Store('t3d-dem', false); private bad = new Set<string>(); private again = false; private moving?: Promise<boolean>;
  /** `flat`: the terrain server cannot be reached, so there is a city without hills instead of none */
  constructor(public release: string, private flat = false) {}
  async vector(theme: Theme, z: number, x: number, y: number) {
    for (;;) { const r = this.release; try { return await this.read(theme, z, x, y); } catch (e) { if (!(e instanceof HttpError && GONE.has(e.status)) || !(await this.move(r))) throw e; } }
  }
  private archive(theme: Theme) { let p = this.archives.get(theme); if (!p) this.archives.set(theme, (p = new PMTiles(new Archive(`${BUCKET}/tiles/${this.release}/${theme}.pmtiles`, theme, (this.store ??= new Store(this.release)))))); return p; }
  /** the tables of contents, before anybody asks for a tile */
  async warm() { await Promise.all((['buildings', 'transportation', 'base'] as const).map((t) => this.archive(t).getHeader().catch(() => this.archives.delete(t)))); }
  private async read(theme: Theme, z: number, x: number, y: number) {
    const p = this.archive(theme);
    try { const t = await p.getZxy(z, x, y); return t ? (t.data as ArrayBuffer) : null; }
    catch (e) { if (this.archives.get(theme) === p) this.archives.delete(theme); throw e; } // the library remembers a failed answer for good: the next try needs a new reader
  }
  /** Releases are deleted after a month or two, also under a page that stays open, and a brand-new one may still be on its way into the bucket: go on with the newest other one. */
  private move(from: string): Promise<boolean> {
    if (this.release !== from) return Promise.resolve(true);
    return (this.moving ??= (async () => {
      this.bad.add(from); const all = await releases(), next = all.find((r) => !this.bad.has(r)) ?? (all.includes(from) && !this.again ? from : undefined); if (!next) return false;
      if (next === from) { this.again = true; await this.store?.drop(); } /* the only one there is: then what was kept of it is wrong */ console.warn(`map ${from} is gone, using ${next}`); this.archives.clear(); this.store = undefined; this.release = next; return true;
    })().catch(() => false).finally(() => { this.moving = undefined; }));
  }
  async dem(z: number, x: number, y: number) {
    if (this.flat) return null;
    return this.hills.bytes(`${z}/${x}/${y}`, () => retry(async () => { try { return (await download(`${DEM}/${z}/${x}/${y}.png`)).b; } catch (e) { if (e instanceof HttpError && (e.status === 404 || e.status === 403)) return null; throw e; } }));
  }
}
/** Same tiles from a plain folder/server: `<base>/<theme>/<z>/<x>/<y>` (dev disk cache, bundled demo cities). */
export class FolderSource implements TileSource {
  constructor(private base: string, readonly release = 'folder') {}
  private async get(u: string) {
    let b: ArrayBuffer; try { b = (await retry(() => download(`${this.base}/${u}`))).b; } catch (e) { if (e instanceof HttpError && e.status < 500) return null; throw e; }
    const h = new Uint8Array(b, 0, Math.min(2, b.byteLength));
    if (!b.byteLength) return null;
    return h[0] === 0x1f && h[1] === 0x8b ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b;
  }
  vector(theme: Theme, z: number, x: number, y: number) { return this.get(`${theme}/${z}/${x}/${y}.bin`); }
  dem(z: number, x: number, y: number) { return this.get(`dem/${z}/${x}/${y}.bin`); }
}

// ---------------------------------------------------------------------------------------
export interface Feat {
  id: string; layer: string; sub: string /* Overture subtype */; cls: string /* class */; name?: string;
  /** 1 point, 2 line, 3 polygon. Coordinates x,z in local metres. Lines: one array per part. Polygons: one array per ring, outer rings positive area in (x right, z down) = clockwise from above, followed by their holes */
  type: 1 | 2 | 3; parts: number[][];
  p: Record<string, string | number | boolean>;
  /** lazily parsed JSON properties */
  json<T>(key: string): T | undefined; tags: Record<string, string>;
}
class F implements Feat {
  id: string; sub: string; cls: string; name?: string; private c?: Record<string, unknown>;
  constructor(readonly layer: string, readonly p: Record<string, string | number | boolean>, readonly type: 1 | 2 | 3, readonly parts: number[][]) {
    this.id = String(p.id ?? ''); this.sub = String(p.subtype ?? ''); this.cls = String(p.class ?? ''); this.name = p['@name'] as string | undefined;
  }
  json<T>(k: string): T | undefined {
    if (!(k in this.p)) return undefined; this.c ??= {};
    if (!(k in this.c)) try { this.c[k] = JSON.parse(String(this.p[k])); } catch { this.c[k] = undefined; }
    return this.c[k] as T;
  }
  get tags() { return this.json<Record<string, string>>('source_tags') ?? {}; }
}
/** twice the signed area; positive = clockwise seen from above (x east, z south) */
export function area2(r: ArrayLike<number>): number {
  let s = 0; const n = r.length;
  for (let i = 0, j = n - 2; i < n; j = i, i += 2) s += r[j] * r[i + 1] - r[i] * r[j + 1];
  return s;
}

/** Decodes the wanted layers of one tile into local metres. */
export function decode(buf: ArrayBuffer, frame: Frame, z: number, x: number, y: number, layers?: string[], keep?: (p: Record<string, string | number | boolean>, layer: string) => boolean): Record<string, Feat[]> {
  const vt = new VectorTile(new PbfReader(new Uint8Array(buf))), r = frame.rect(z, x, y), out: Record<string, Feat[]> = {};
  for (const [name, l] of Object.entries(vt.layers)) {
    if (layers && !layers.includes(name)) continue;
    const sx = (r.x1 - r.x0) / l.extent, sz = (r.z1 - r.z0) / l.extent, list: Feat[] = (out[name] = []);
    for (let i = 0; i < l.length; i++) {
      const f = l.feature(i), p = f.properties as Record<string, string | number | boolean>;
      if (keep && !keep(p, name)) continue;
      const parts: number[][] = [];
      for (const ring of f.loadGeometry()) {
        const q: number[] = [];
        for (const pt of ring) { const px = r.x0 + pt.x * sx, pz = r.z0 + pt.y * sz, n = q.length; if (n && q[n - 2] === px && q[n - 1] === pz) continue; q.push(px, pz); }
        if (f.type === 3) { if (q.length > 4 && q[0] === q[q.length - 2] && q[1] === q[q.length - 1]) q.length -= 2; if (q.length < 6) continue; }
        else if (f.type === 2 && q.length < 4) continue;
        parts.push(q);
      }
      if (parts.length) list.push(new F(name, p, f.type as 1 | 2 | 3, parts));
    }
  }
  return out;
}
/** Splits a multi-polygon feature into [outer, ...holes] groups (outer clockwise from above, holes counter-clockwise). */
export function polygons(f: Feat): number[][][] {
  const out: number[][][] = [];
  for (const r of f.parts) { if (area2(r) > 0 || !out.length) out.push([r]); else out[out.length - 1].push(r); }
  return out;
}
export const osmIds = (f: Feat): string[] => (f.json<{ record_id?: string }[]>('sources') ?? []).map((s) => (s.record_id ?? '').split('@')[0]).filter((s) => /^[nwr]\d/.test(s));
