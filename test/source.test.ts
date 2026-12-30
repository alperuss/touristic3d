/** The public map servers have bad days: answers fail, last month's release is taken away, the newest one is not complete yet. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { zxyToTileId } from 'pmtiles';
import { LiveSource } from '../src/geo/tiles';

const varint = (v: number) => { const o: number[] = []; while (v > 127) { o.push((v % 128) | 128); v = Math.floor(v / 128); } o.push(v); return o; };
/** the smallest archive there is: one tile, nothing compressed */
function archive(z: number, x: number, y: number, tile: number[]): Uint8Array {
  const dir = [1, ...varint(zxyToTileId(z, x, y)), 1, tile.length, 1], b = new Uint8Array(127 + dir.length + tile.length), d = new DataView(b.buffer), at = 127 + dir.length;
  b.set([...'PMTiles'].map((c) => c.charCodeAt(0))); b[7] = 3; [127, dir.length, at, 0, at, 0, at, tile.length, 1, 1, 1].forEach((v, i) => d.setUint32(8 + i * 8, v, true)); b.set([1, 1, 1, 1, z, z], 96); b.set(dir, 127); b.set(tile, at); return b;
}
const A = archive(14, 9000, 6000, [7, 7, 7]);
/** a bucket: which releases it lists, and what an archive answers (a status, or null for the file) */
function bucket(list: string[], answer: (release: string, n: number) => number | null) {
  const seen: string[] = []; let n = 0;
  vi.stubGlobal('fetch', async (url: string, o: RequestInit) => {
    if (url.includes('list-type')) { seen.push('list'); return new Response(list.map((r) => `<Prefix>tiles/${r}/</Prefix>`).join('')); }
    const r = /tiles\/([^/]+)\//.exec(url)![1], s = answer(r, n++); seen.push(r); if (s) return new Response('', { status: s });
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec((o.headers as Record<string, string>).range)!; return new Response(A.slice(Number(a), Number(b) + 1), { status: 206 });
  });
  return seen;
}
afterEach(() => { vi.unstubAllGlobals(); });
const bytes = async (s: LiveSource) => [...new Uint8Array((await s.vector('base', 14, 9000, 6000))!)];

describe('map tiles from the public bucket', () => {
  it('survives a header that fails, and does not remember the failure', async () => {
    bucket(['2'], (_, n) => (n < 5 ? 503 : null)); const s = new LiveSource('2');
    await expect(s.vector('base', 14, 9000, 6000)).rejects.toThrow('503'); expect(await bytes(s)).toEqual([7, 7, 7]);
  }, 15000);
  it('goes on with the newest release when its own was taken away', async () => {
    const seen = bucket(['1', '2', '3'], (r) => (r === '0' ? 404 : null)), s = new LiveSource('0');
    expect(await Promise.all([bytes(s), bytes(s)])).toEqual([[7, 7, 7], [7, 7, 7]]); expect(s.release).toBe('3'); expect(seen.filter((k) => k === 'list')).toHaveLength(1);
  });
  it('steps back when the newest release is not complete yet', async () => {
    bucket(['1', '2', '3'], (r) => (r === '3' ? 404 : null)); const s = new LiveSource('3'); expect(await bytes(s)).toEqual([7, 7, 7]); expect(s.release).toBe('2');
  });
  it('gives up with the reason when nothing is there', async () => {
    bucket(['1', '2'], () => 404); await expect(new LiveSource('2').vector('base', 14, 9000, 6000)).rejects.toThrow('404');
    bucket(['2'], () => 416); await expect(new LiveSource('2').vector('base', 14, 9000, 6000)).rejects.toThrow('416');
  });
  it('knows places without a tile', async () => { bucket(['1'], () => null); expect(await new LiveSource('1').vector('base', 14, 1, 1)).toBeNull(); });
  it('asks nobody for heights when the terrain server is out of reach', async () => { const seen = bucket(['1'], () => null); expect(await new LiveSource('1', true).dem(14, 1, 1)).toBeNull(); expect(seen).toEqual([]); });
});
