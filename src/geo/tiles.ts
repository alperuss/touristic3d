/**
 * World tiles, straight from the public Overture Maps archives (PMTiles on S3, no key, no server of our own).
 * Runs in the browser, in workers and in Node.
 */
import { PMTiles } from 'pmtiles';
import { VectorTile } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';
import type { Frame } from './frame';

export type Theme = 'buildings' | 'transportation' | 'base' | 'places' | 'divisions';
export const THEME_Z: Record<Theme, number> = { buildings: 14, transportation: 14, base: 13, places: 14, divisions: 12 };
const BUCKET = 'https://overturemaps-extras-us-west-2.s3.amazonaws.com';
const DEM = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium';

export interface TileSource {
  readonly release: string;
  vector(theme: Theme, z: number, x: number, y: number): Promise<ArrayBuffer | null>;
  dem(z: number, x: number, y: number): Promise<ArrayBuffer | null>;
}

async function retry<T>(f: () => Promise<T>, n = 3): Promise<T> {
  for (let i = 0; ; i++) try { return await f(); } catch (e) { if (i >= n) throw e; await new Promise((r) => setTimeout(r, 300 * 2 ** i)); }
}

/** Newest release present in the bucket (they are replaced monthly, so nothing may be hard-coded). */
export async function latestRelease(): Promise<string> {
  const t = await retry(async () => (await fetch(`${BUCKET}/?list-type=2&prefix=tiles/&delimiter=/`)).text());
  const all = [...t.matchAll(/<Prefix>tiles\/([^/<]+)\/<\/Prefix>/g)].map((m) => m[1]).sort();
  if (!all.length) throw new Error('no Overture tile release found');
  return all[all.length - 1];
}

export class LiveSource implements TileSource {
  private archives = new Map<Theme, PMTiles>();
  constructor(readonly release: string) {}
  async vector(theme: Theme, z: number, x: number, y: number) {
    let p = this.archives.get(theme);
    if (!p) this.archives.set(theme, (p = new PMTiles(`${BUCKET}/tiles/${this.release}/${theme}.pmtiles`)));
    const t = await retry(() => p!.getZxy(z, x, y));
    return t ? (t.data as ArrayBuffer) : null;
  }
  async dem(z: number, x: number, y: number) {
    return retry(async () => { const r = await fetch(`${DEM}/${z}/${x}/${y}.png`); if (r.status === 404 || r.status === 403) return null; if (!r.ok) throw new Error(`dem ${r.status}`); return r.arrayBuffer(); });
  }
}
/** Same tiles from a plain folder/server: `<base>/<theme>/<z>/<x>/<y>` (dev disk cache, bundled demo cities). */
export class FolderSource implements TileSource {
  constructor(private base: string, readonly release = 'folder') {}
  private async get(u: string) {
    const r = await retry(() => fetch(`${this.base}/${u}`)); if (!r.ok) return null;
    const b = await r.arrayBuffer(), h = new Uint8Array(b, 0, Math.min(2, b.byteLength));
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
