/**
 * World tiles of a few cities, packed by tools/pack-cities.mts, for a build that may not talk to other servers: a preview page, a kiosk,
 * a phone without a connection. index.json says in which pack a tile lies; a pack covers one base tile and is loaded as a whole.
 */
import { download, retry } from './store';
import type { Theme, TileSource } from './tiles';

export interface PackCity { id: string; country: string; lon: number; lat: number; box: [w: number, s: number, e: number, n: number] /* what may be visited */ }
export interface PackIndex { version: 1; release: string; cities: PackCity[]; packs: string[]; tiles: Record<string, [pack: number, at: number, length: number]> }

const KEEP = ((globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory ?? 4) < 6 ? 3 : 6; // packs held unpacked, per worker (ten megabytes each)
export async function packIndex(base: string): Promise<PackIndex> { return JSON.parse(new TextDecoder().decode((await retry(() => download(`${base}/index.json`))).b)) as PackIndex; }
export class PackSource implements TileSource {
  readonly release = 'pack'; private index?: Promise<PackIndex>; private packs = new Map<number, Promise<ArrayBuffer>>();
  constructor(private base: string) {}
  private pack(k: number, name: string): Promise<ArrayBuffer> {
    let p = this.packs.get(k); if (p) this.packs.delete(k); else { p = retry(() => download(`${this.base}/${name}`)).then(({ b }) => { const h = new Uint8Array(b, 0, 2); return h[0] === 0x1f && h[1] === 0x8b ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : b; }); p.catch(() => this.packs.delete(k)); }
    this.packs.set(k, p); while (this.packs.size > KEEP) this.packs.delete(this.packs.keys().next().value!); return p;
  }
  private async get(t: string): Promise<ArrayBuffer | null> { const I = await (this.index ??= packIndex(this.base)), e = I.tiles[t]; if (!e || !e[2]) return null; const b = await this.pack(e[0], I.packs[e[0]]); return b.slice(e[1], e[1] + e[2]); }
  vector(theme: Theme, z: number, x: number, y: number) { return this.get(`${theme}/${z}/${x}/${y}`); }
  dem(z: number, x: number, y: number) { return this.get(`dem/${z}/${x}/${y}`); }
}
