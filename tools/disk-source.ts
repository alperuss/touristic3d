/** TileSource with a disk cache in .cache/tiles, for Node scripts and for the dev server (/__tiles/...). */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { LiveSource, latestRelease, type Theme, type TileSource } from '../src/geo/tiles';

const ROOT = resolve(import.meta.dirname, '../.cache/tiles');
export class DiskSource implements TileSource {
  private live?: Promise<LiveSource>; readonly release = 'cache';
  private src() { return (this.live ??= latestRelease().then((r) => new LiveSource(r))); }
  private async cached(path: string, get: () => Promise<ArrayBuffer | null>) {
    const f = resolve(ROOT, path); if (!f.startsWith(ROOT)) return null;
    try { const b = await readFile(f); return b.length ? (b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer) : null; } catch { /* miss */ }
    const d = await get(); await mkdir(dirname(f), { recursive: true }); const tmp = `${f}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`; await writeFile(tmp, d ? Buffer.from(d) : Buffer.alloc(0)); await rename(tmp, f); return d; // never leave half a tile behind
  }
  vector(t: Theme, z: number, x: number, y: number) { return this.cached(`${t}/${z}/${x}/${y}.bin`, async () => (await this.src()).vector(t, z, x, y)); }
  dem(z: number, x: number, y: number) { return this.cached(`dem/${z}/${x}/${y}.bin`, async () => (await this.src()).dem(z, x, y)); }
}
