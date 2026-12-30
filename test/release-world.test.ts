/** The 3D side against rough use: blocks that leave and come back while they load, workers that die, land below the sea, houses across block borders. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { deflateSync } from 'node:zlib';
import { BFlag, GRID, type AreaDef, type BlockData } from '../src/contracts';
import { styleFor } from '../src/core/style';
import { buildBuildings, cellRects } from '../src/geo/buildings';
import type { BlockContext } from '../src/geo/context';
import { buildDem, demTile, lifted } from '../src/geo/dem';
import { Frame, keyTile, makeArea } from '../src/geo/frame';
import type { Feat, TileSource } from '../src/geo/tiles';
import { BlockPool } from '../src/world/blocks';
import { Backdrop } from '../src/model/land';
import { Bridges } from '../src/model/land';
import { Water } from '../src/model/land';

/** a height tile of the public model (terrarium), `h` in metres per pixel */
function png(h: (i: number, j: number) => number): ArrayBuffer {
  const raw = Buffer.alloc((256 * 3 + 1) * 256); for (let j = 0; j < 256; j++) for (let i = 0; i < 256; i++) { const v = h(i, j) + 32768, o = j * 769 + 1 + i * 3; raw[o] = v >> 8; raw[o + 1] = v & 255; raw[o + 2] = Math.floor((v % 1) * 256); }
  const part = (t: string, d: Buffer) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); return b; }, head = Buffer.alloc(13); head.writeUInt32BE(256, 0); head.writeUInt32BE(256, 4); head[8] = 8; head[9] = 2;
  const b = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', deflateSync(raw)), part('IEND', Buffer.alloc(0))]); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer;
}
const source = (h: number | ((x: number, y: number) => ArrayBuffer | null)): TileSource => { const flat = typeof h === 'number' ? png(() => h) : null; return { vector: async () => null, dem: async (z: number, x: number, y: number) => flat?.slice(0) ?? (z === 14 ? (h as (x: number, y: number) => ArrayBuffer | null)(x, y) : null /* a map that only has the level of the blocks */) } as unknown as TileSource; };
const at = (lon: number, lat: number, cc: string) => { const area = makeArea(lon, lat, 0, cc), frame = new Frame(area), key = frame.blockAt(0, 0), [x, y] = keyTile(14, key), r = frame.rect(14, x, y); return { area, frame, key, r }; };
const plate = (r: { x0: number; x1: number; z0: number; z1: number }, x1 = r.x1 + 3000) => [[r.x0 - 3000, r.z0 - 3000, x1, r.z0 - 3000, x1, r.z1 + 3000, r.x0 - 3000, r.z1 + 3000]];

describe('land below the oceans', () => {
  it('takes a deep valley for ground, with and without water in it', async () => {
    const p = at(35.46, 31.86, 'PS'), s = source(-250); for (const w of [[], [plate(p.r, p.r.x0 + 300)]]) { const d = await buildDem(s, p.frame, p.key, [], w); expect(Math.min(...d.land)).toBeGreaterThan(-252); expect(Math.max(...d.land)).toBeLessThan(-245); }
  });
  it('still leaves out the depths of a sea that reach over its shore', async () => {
    const p = at(151.2, -33.86, 'AU'), m = (p.r.x0 + p.r.x1) / 2, [bx] = keyTile(14, p.key), s = source((x) => png((i) => (x < bx || (x === bx && i < 135) ? -1800 : 6))), d = await buildDem(s, p.frame, p.key, [plate(p.r, m)], []); // the depths go some 50 m too far
    expect(Math.min(...d.land)).toBeGreaterThan(1);
  });
  it('counts heights at the Caspian from its own surface, and nowhere else', async () => {
    const t = async (lon: number, lat: number) => { const { key } = at(lon, lat, ''), [x, y] = keyTile(14, key); return (await demTile(source(-26), 14, x, y))![30000]; };
    expect(await t(49.84, 40.37)).toBeCloseTo(2, 3); expect(await t(48.03, 46.35)).toBeCloseTo(2, 3); for (const q of [[35.5, 31.5], [41.6, 41.6], [4.48, 51.92], [50.6, 26.2]] as const) expect(await t(q[0], q[1])).toBe(-26);
  });
  it('reads the same heights from a level less, without a step between the tiles', async () => {
    const p = at(6.86, 45.92, 'FR'), level = (z: number): TileSource => ({ vector: async () => null, dem: async (q: number, x: number, y: number) => (q === z ? png((i, j) => ((x * 256 + i + 0.5) * 2 ** (14 - z)) % 4096 / 4 + ((y * 256 + j + 0.5) * 2 ** (14 - z)) % 4096 / 8) : null) }) as unknown as TileSource;
    const [a, b] = await Promise.all([13, 14].map((z) => buildDem(level(z), p.frame, p.key, [], []))); let far = 0; for (let i = 0; i < a.land.length; i++) far = Math.max(far, Math.abs(a.land[i] - b.land[i])); expect(far).toBeLessThan(0.6);
  });
  it('does not carry a cliff out over the sea', async () => {
    const p = at(114.17, 22.29, 'HK'), m = (p.r.x0 + p.r.x1) / 2, [bx] = keyTile(14, p.key), s = source((x) => png((i) => (x < bx || (x === bx && i < 128) ? 0 : 60))), d = await buildDem(s, p.frame, p.key, [plate(p.r, m)], []), n = d.n, row = (n >> 1) * n;
    expect(d.land[row + (n >> 1) - 4]).toBeLessThan(2); expect(d.land[row]).toBeLessThan(2); expect(d.land[row + n - 1]).toBeGreaterThan(50);
  });
});

describe('a house across a block border', () => {
  it('stands on one level with all its parts, seen from both blocks, on a slope too', () => {
    const p = at(10.179, 49.377, 'DE'), slope = (x: number) => (x - p.r.x1) * 0.2 + 100, n = 97, Z = (p.r.z0 + p.r.z1) / 2;
    const feat = (id: string, q: Feat['p'], ring: number[]) => ({ f: { id, layer: 'building', sub: '', cls: '', type: 3, parts: [ring], p: { id, ...q }, json: () => undefined, tags: {} } as Feat, rings: [ring] }), box = (x: number, w: number) => [x, Z, x + w, Z, x + w, Z + 20, x, Z + 20];
    const tops = (key: number) => {
      const [bx, by] = keyTile(14, key), rect = p.frame.rect(14, bx, by), X = p.r.x1, ctx = { key, bx, by, rect, area: p.area, frame: p.frame, left: false, buildings: [feat('A', { has_parts: true }, box(X - 40, 60))], parts: [feat('A1', { building_id: 'A', height: 20 }, box(X - 40, 25)), feat('A2', { building_id: 'A', height: 40 }, box(X - 15, 35))], edges: [], connectors: new Map(), infra: [], landUse: [], land: [], landCover: [], water: [], places: [], sea: [], inland: [], dem: { n, land: new Float32Array(n * n), water: new Float32Array(n * n) }, y: slope, waterY: () => -5 } as unknown as BlockContext, out: number[] = [];
      expect(cellRects(ctx).length).toBe(16); for (const b of buildBuildings(ctx, styleFor('DE', 49.4, 10.2)).cells.values()) for (let i = 0; i < b.n; i++) if (!(b.flags[i] & BFlag.Hidden)) out.push(b.groundMin[i] + b.height[i]); return out;
    };
    const a = Math.max(...tops(p.key)), b = Math.max(...tops(p.key + 1)); expect(Number.isFinite(a)).toBe(true); expect(a).toBeCloseTo(b, 3);
  });
  it('gets the same storeys from both, whatever stands on either side', () => {
    const p = at(28.977, 41.0256, 'TR'), X = p.r.x1, Z = (p.r.z0 + p.r.z1) / 2, all: { id: string; x: number; z: number; h?: number }[] = []; // tall and dense to the west, a few low houses to the east
    for (let j = 0; j < 12; j++) { const z = Z - 100 + j * 16; for (let i = 1; i < 9; i++) all.push({ id: `w${i}.${j}`, x: X - 8 - i * 14, z, h: 28 }); if (j % 3 === 0) for (let i = 1; i < 5; i++) all.push({ id: `e${i}.${j}`, x: X + i * 30, z, h: 4 }); all.push({ id: `b${j}`, x: X - 6, z }); }
    const tops = (key: number) => {
      const [bx, by] = keyTile(14, key), rect = p.frame.rect(14, bx, by), m = (rect.x1 - rect.x0) / 64, n = 97, seen = all.filter((b) => b.x < rect.x1 + m && b.x + 12 > rect.x0 - m).map((b) => { const ring = [b.x, b.z, b.x + 12, b.z, b.x + 12, b.z + 14, b.x, b.z + 14]; return { f: { id: b.id, layer: 'building', sub: '', cls: '', type: 3, parts: [ring], p: { id: b.id, ...(b.h ? { height: b.h } : {}) }, json: () => undefined, tags: {} } as unknown as Feat, rings: [ring] }; });
      const ctx = { key, bx, by, rect, area: p.area, frame: p.frame, left: false, buildings: seen, parts: [], edges: [], connectors: new Map(), infra: [], landUse: [], land: [], landCover: [], water: [], places: [], sea: [], inland: [], dem: { n, land: new Float32Array(n * n), water: new Float32Array(n * n) }, y: () => 0, waterY: () => -5 } as unknown as BlockContext, out: Record<string, number> = {};
      for (const b of buildBuildings(ctx, styleFor('TR', 41, 29)).cells.values()) for (let i = 0; i < b.n; i++) if (b.id[i][0] === 'b') out[b.id[i]] = Math.round(b.height[i] * 10); return out;
    };
    const w = tops(p.key), e = tops(p.key + 1); expect(Object.keys(w).length).toBe(12); expect(w).toEqual(e);
  });
});

/** one bare cell with a triangle of water */
function pond(key = 5): BlockData {
  const none = new Float32Array(0), c = { key: 1, cx: 0, cz: 0, w: 600, d: 600, height: new Float32Array((GRID + 1) ** 2), ground: { v: none, edge: none, index: new Uint32Array(0), range: new Uint32Array(20) }, water: { v: Float32Array.of(0, 0, 0, 0, 0, 40, 40, 0, 0), index: Uint32Array.of(0, 1, 2), kind: new Uint8Array(3), edge: new Uint8Array(3) }, curb: none, shore: Float32Array.of(0, 0, 40, 0), marks: none, markKind: new Uint8Array(0), crossings: [], buildings: { n: 0, ring: new Uint32Array(1), ringV: new Uint32Array(1), v: none, edge: new Uint8Array(0) } };
  return { key, cells: [c], bridges: [], rails: [], nets: null, shrines: [] } as unknown as BlockData;
}
describe('a block that leaves and comes back while it is being made', () => {
  it('has one water, and none when it has left', async () => {
    const w = new Water(), b = pond(), first = w.add(b); w.remove(b.key); const second = w.add(b); await Promise.all([first, second]); expect(w.object.children.length).toBe(1); w.remove(b.key); expect(w.object.children.length).toBe(0);
  });
  it('has one set of bridges, and none when it has left', async () => {
    const w = new Bridges('DE', 50), b = { ...pond(), bridges: [{ id: 'a', kind: 'road' as const, width: 9, thickness: 1, pts: [-60, 9, 0, 0, 10, 0, 60, 9, 0], overWater: false, span: 30, sidewalk: 1.5 }] }, first = w.add(b); w.remove(b.key); const second = w.add(b); await Promise.all([first, second]); expect(w.object.children.length).toBe(1); w.remove(b.key); expect(w.object.children.length).toBe(0);
  });
  it('has the far land once', async () => {
    const wait: (() => void)[] = [], dem = png(() => 20), s = { vector: async () => null, dem: () => new Promise((r) => wait.push(() => r(dem.slice(0)))) } as unknown as TileSource, area: AreaDef = makeArea(10, 50, 0, 'DE'), b = new Backdrop(area, s);
    const done = b.load(0, 0, 100); b.renew(); const again = b.load(0, 0, 100); const pump = setInterval(() => { for (const f of wait.splice(0)) f(); }, 5); await Promise.all([done, again]); clearInterval(pump);
    const names = b.object.children.map((o) => o.name).filter((q) => q !== 'far houses'); expect(names.length).toBeGreaterThan(0); expect(new Set(names).size).toBe(names.length); b.renew(); expect(b.object.children.length).toBe(0); b.dispose();
  });
});

describe('elevation tiles of the north', () => {
  it('stand on the ellipsoid in Iceland and Finland, on the sea everywhere else', () => {
    expect(lifted(64.15, -21.94)).toBeCloseTo(65, 0); expect(lifted(65.68, -18.09)).toBeCloseTo(62.8, 0); expect(lifted(60.17, 24.95)).toBeGreaterThan(14); expect(lifted(60.17, 24.95)).toBeLessThan(20);
    for (const [lat, lon] of [[59.91, 10.75], [60.39, 5.32], [69.65, 18.96], [61.22, -149.9], [60.155, -1.145], [41, 29], [52.37, 4.89], [-54.8, -68.3]]) expect(lifted(lat, lon)).toBe(0);
  });
});
describe('the pool of block workers', () => {
  class Fake { static all: Fake[] = []; sent: { type: string; id: number; key: number }[] = []; dead = false; onmessage: ((e: { data: unknown }) => void) | null = null; onerror: ((e: { message: string }) => void) | null = null; constructor() { Fake.all.push(this); } postMessage(m: never) { this.sent.push(m); } terminate() { this.dead = true; } answer() { for (const m of this.sent.splice(0)) if (m.type !== 'init') this.onmessage?.({ data: { id: m.id, ok: true, data: m.key } }); } }
  const pool = () => { Fake.all = []; vi.stubGlobal('Worker', Fake); vi.useFakeTimers(); vi.spyOn(console, 'warn').mockImplementation(() => {}); return new BlockPool(makeArea(10, 50), { kind: 'live', release: '' }, 1); };
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
  it('gives the jobs of a dead worker to the next one, also those sent while it was dying', async () => {
    const p = pool(), a = p.block(1); Fake.all[0].onerror!({ message: 'gone' }); const b = p.block(2), got = Promise.all([a, b]); for (let i = 0; i < 20; i++) { await vi.advanceTimersByTimeAsync(300); for (const w of Fake.all) if (!w.dead) w.answer(); } expect(await Promise.race([got, vi.advanceTimersByTimeAsync(100).then(() => 'never')])).toEqual([1, 2]); p.dispose();
  });
  it('tells everybody who waits when it closes, also between two tries', async () => {
    const p = pool(), out: string[] = []; p.block(1).catch((e: Error) => out.push(e.message)); const w = Fake.all[0], m = w.sent.find((q) => q.type === 'block')!; w.onmessage!({ data: { id: m.id, ok: false, error: 'no line' } }); p.dispose(); await vi.advanceTimersByTimeAsync(0); expect(out).toEqual(['dropped']);
  });
});
