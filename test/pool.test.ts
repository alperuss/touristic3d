/** The block workers: houses before streets, blocks built ahead of time, cities that change while something is on its way; and how a city gets its head start. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { City } from '../src/contracts';
import { Ahead, VIEW } from '../src/app/ahead';
import { Frame, makeArea } from '../src/geo/frame';
import type { FromWorker, ToWorker } from '../src/geo/worker';
import * as THREE from 'three';
import { CELL_Z, GRID, type BlockData, type CellData } from '../src/contracts';
import { keyTile, tileKey } from '../src/geo/frame';
import { BlockPool } from '../src/world/blocks';
import type { FrameInfo, TileLayer } from '../src/world/layer';
import { World } from '../src/world/world';

const hands: Hand[] = [];
class Hand { onmessage: ((e: { data: FromWorker }) => void) | null = null; onerror = null; got: ToWorker[] = []; constructor() { hands.push(this); } postMessage(m: ToWorker) { this.got.push(m); } terminate() {} say(m: object) { this.onmessage?.({ data: m as FromWorker }); } get blocks() { return this.got.filter((m) => m.type === 'block'); } }
beforeEach(() => { hands.length = 0; vi.stubGlobal('Worker', Hand); }); afterEach(() => { vi.unstubAllGlobals(); });
const map = { kind: 'live', release: '1' } as const, area = makeArea(29, 41, 0, 'TR'), tick = () => new Promise((r) => setTimeout(r, 5));

describe('block workers', () => {
  it('hands over the houses first and the whole block later', async () => {
    const p = new BlockPool(area, map, 1), log: string[] = [], done = p.block(7, 0, (b) => log.push(`early ${(b as unknown as { v: number }).v}`)).then((b) => log.push(`full ${(b as unknown as { v: number }).v}`)); const m = hands[0].blocks[0] as { id: number; early?: boolean };
    expect(m.early).toBe(true); hands[0].say({ id: m.id, early: { v: 1 } }); expect(log).toEqual(['early 1']); hands[0].say({ id: m.id, ok: true, data: { v: 2 } }); await done; expect(log).toEqual(['early 1', 'full 2']); expect(p.pending).toBe(0);
  });
  it('lends the streets of a block that is being built to a search', async () => {
    const p = new BlockPool(area, map, 1), done = p.block(7), m = hands[0].blocks[0] as { id: number }, a = p.ways(7), b = p.nets(7); expect(hands[0].got.filter((x) => x.type === 'ways' || x.type === 'nets').length).toBe(0); hands[0].say({ id: m.id, nets: { key: 7 } }); expect(await a).toEqual({ key: 7 }); expect(await b).toEqual({ key: 7 }); expect(await p.ways(7)).toEqual({ key: 7 });
    hands[0].say({ id: m.id, ok: true, data: { v: 2, nets: { key: 7 } } }); expect(await done).toEqual({ v: 2, nets: { key: 7 } }); void p.ways(8); expect(hands[0].got.filter((x) => x.type === 'ways').length).toBe(1);
    void p.block(9, -2); void p.block(10, -2); void p.block(11, -2); void p.nets(11, -5); expect(hands[0].got.filter((x) => x.type === 'nets').length).toBe(0); // in the queue already, and somebody waits for it
  });
  it('asks nobody for early houses when nobody wants them', () => { const p = new BlockPool(area, map, 1); void p.block(7); expect((hands[0].blocks[0] as { early?: boolean }).early).toBe(false); });
  it('keeps what was built ahead until somebody takes it', async () => {
    const of = (t: string) => hands[0].got.filter((m) => m.type === t) as unknown as { id: number }[], p = new BlockPool(area, map, 1); p.ahead(7, -3); expect(hands[0].blocks.length).toBe(0); /* houses and land only: trees and streets are many times their size */ hands[0].say({ id: of('houses')[0].id, ok: true, data: { v: 2 } }); await tick();
    expect(await p.houses(7)).toEqual({ v: 2 }); expect(of('houses').length).toBe(1); void p.houses(7); expect(of('houses').length).toBe(2); // taken once
  });
  it('holds the houses back while the map of the city is on its way, but not a search', () => {
    const p = new BlockPool(area, map, 2), sent = () => hands.flatMap((h) => h.got).filter((m) => m.type === 'houses' || m.type === 'ways').map((m) => m.type); p.hold(true); void p.houses(7, -3); void p.ways(8, -9); expect(sent()).toEqual(['ways']); p.hold(false); expect(sent().length).toBe(2);
  });
  it('keeps a worker free for a search while a film is loaded', () => {
    const p = new BlockPool(area, map, 3), full = () => hands.map((h) => h.got.filter((m) => m.type === 'houses').length); p.spare = true; for (let k = 1; k < 9; k++) void p.houses(k, 5); expect(full().sort()).toEqual([0, 2, 2]); void p.ways(20, -9); expect(hands[full().indexOf(0)].got.some((m) => m.type === 'ways')).toBe(true);
  });
  it('forgets the old city and keeps its workers', async () => {
    const p = new BlockPool(area, map, 2), old = p.block(7).then(() => 'came', (e: Error) => e.message), n = hands.length, m = hands.flatMap((h) => h.blocks)[0] as { id: number }; p.start(makeArea(2, 48, 0, 'FR'), map); expect(await old).toBe('dropped'); hands.forEach((h) => h.say({ id: m.id, ok: true, data: {} })); /* the late answer */
    expect(hands.length).toBe(n); expect(hands.every((h) => h.got.filter((x) => x.type === 'init').length === 2)).toBe(true); expect(p.pending).toBe(0); void p.block(9); expect(hands.flatMap((h) => h.blocks).length).toBe(2);
  });
});

describe('the head start of a city', () => {
  const paris = { name: 'Paris', country: 'FR', lon: 2.35, lat: 48.86, pop: 2e6 } as City, make = (town = vi.fn(async () => null as City | null)) => { const a = new Ahead({ source: map, known: () => null, town, name: (c) => ('name' in c && c.name) || '' }); vi.stubGlobal('fetch', async () => new Response(null, { status: 404 })); return { a, town }; };
  it('builds the middle of the marked city first, and only the last one marked', async () => {
    const { a } = make(), l = a.prime(paris); expect(l.keys[0]).toBe(new Frame(makeArea(2.35, 48.86)).blockAt(0, 0)); expect(l.keys.length).toBeGreaterThan(0); expect(VIEW).toBeLessThan(500); expect(a.prime(paris)).toBe(l);
    const m = a.prime({ ...paris, name: 'Lyon', lon: 4.83, lat: 45.76 }); await m.area; await tick(); const asked = hands.flatMap((h) => h.got.filter((x) => x.type === 'houses')).map((x) => (x as { key: number }).key); expect(asked.length).toBeGreaterThan(0); expect(asked.every((k) => m.keys.includes(k))).toBe(true); expect((await m.area).area.country).toBe('FR');
  });
  it('does not wait for the long list of towns when the country is known', async () => { const { a, town } = make(), l = a.prime({ lon: 2.35, lat: 48.86 }, 'FR', false); await l.area; expect(town).not.toHaveBeenCalled(); expect(l.late).toBe(true); const m = a.prime({ lon: 10, lat: 50 }, undefined, false); await m.area; expect(town).toHaveBeenCalled(); expect(m.late).toBe(false); });
});

describe('the first look and the complete block', () => {
  it('keeps far houses standing and builds the near ones and the ground again', async () => {
    vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} }); vi.stubGlobal('navigator', { onLine: true }); const built: string[] = [], gone: string[] = [], layer = (name: string, stays?: number): TileLayer => ({ name, stays, lods: [{ radius: 260 }, { radius: Infinity }], build: async (c, lod) => { built.push(`${name} ${lod} ${c.early ? 'early' : 'full'}`); const o = new THREE.Object3D(); o.name = `${name} ${lod}`; return o; }, release: (o) => { gone.push(o.name); } });
    const p = new BlockPool(area, map, 1), w = new World(area, p, [layer('buildings', 1), layer('ground')], {}, 'medium'), F = new Frame(area), key = F.blockAt(0, 0), [bx, by] = keyTile(14, key), cells: { key: number; r: ReturnType<Frame['rect']> }[] = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) cells.push({ key: tileKey(CELL_Z, bx * 4 + i, by * 4 + j), r: F.rect(CELL_Z, bx * 4 + i, by * 4 + j) });
    const none = { n: 0, ring: new Uint32Array(1), ringV: new Uint32Array(1), v: new Float32Array(), height: new Float32Array(), minHeight: new Float32Array() }, block = (early: boolean) => ({ key, bridges: [], rails: [], shrines: [], nets: { key }, cells: cells.map(({ key, r }) => ({ key, early, cx: (r.x0 + r.x1) / 2, cz: (r.z0 + r.z1) / 2, w: r.x1 - r.x0, d: r.z1 - r.z0, height: new Float32Array((GRID + 1) ** 2), buildings: none, trees: new Float32Array(), props: new Float32Array(), crossings: new Float32Array() }) as unknown as CellData) }) as unknown as BlockData;
    const all = w.needBlocks([key], undefined, () => {}), m = hands[0].blocks[0] as { id: number }, camera = new THREE.PerspectiveCamera(45, 1, 1, 9000); camera.position.set(cells[0].r.x0, 5, cells[0].r.z0); camera.lookAt(0, 0, 0); camera.updateMatrixWorld(); const f = { dt: 0.02, camera, focus: camera.position.clone(), underground: false } as unknown as FrameInfo, go = async () => { for (let i = 0; i < 20; i++) { w.update(f); await tick(); } };
    hands[0].say({ id: m.id, early: block(true) }); expect(w.rough).toBe(1); await go(); expect(built.filter((b) => b.endsWith('early')).length).toBe(32); expect(gone).toEqual([]); built.length = 0;
    hands[0].say({ id: m.id, ok: true, data: block(false) }); await all; expect(w.rough).toBe(0); await go(); const near = built.filter((b) => b === 'buildings 0 full').length; expect(near).toBeGreaterThan(0); expect(near).toBeLessThan(9); expect(built.filter((b) => b.startsWith('buildings 1')).length).toBe(0); expect(built.filter((b) => b.startsWith('ground')).length).toBe(16); expect(gone.length).toBe(16 + near); w.dispose();
  });
});

describe('what lies further off', () => {
  it('shows its houses only, and gets its streets when he comes closer', async () => {
    vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} }); vi.stubGlobal('navigator', { onLine: true }); const p = new BlockPool(area, map, 1), w = new World(area, p, [], {}, 'medium'), F = new Frame(area), r = F.rect(14, ...keyTile(14, F.blockAt(0, 0))), camera = new THREE.PerspectiveCamera(45, 1, 1, 9000); camera.position.set(0, 300, 0); camera.lookAt(0, 0, -1); camera.updateMatrixWorld(); w.above = false; // he walks
    const at = (x: number, z: number, underground = false) => w.update({ dt: 1, camera, focus: new THREE.Vector3(x, 0, z), underground } as unknown as FrameInfo), all = (t: string) => hands.flatMap((h) => h.got).filter((m) => m.type === t).map((m) => (m as unknown as { key: number }).key), say = () => { for (const h of hands) for (const m of h.got.splice(0)) if ('id' in m) h.say({ id: m.id, ok: true, data: { key: (m as unknown as { key: number }).key, cells: [], nets: { key: 0 } } }); };
    const x = r.x1 - 600, z = (r.z0 + r.z1) / 2, own = F.blockAt(x, z), next = F.blockAt(x + 700, z); at(x, z); const seen = new Set<string>(); for (let i = 0; i < 6; i++) { for (const k of all('block')) seen.add(`block ${k}`); for (const k of all('houses')) seen.add(`houses ${k}`); say(); await tick(); }
    expect(seen.has(`block ${own}`)).toBe(true); expect(seen.has(`houses ${next}`)).toBe(true); expect(seen.has(`block ${next}`)).toBe(false); expect(w.shown(next)).toBe(true); expect(w.has(next)).toBe(false); expect(w.rough).toBe(0);
    at(x + 400, z); expect(all('block')).not.toContain(next); /* the view flies past */ for (let i = 0; i < 6; i++) { say(); await tick(); } expect(w.has(next)).toBe(false); at(x + 400, z); for (let i = 0; i < 6; i++) { say(); await tick(); } expect(w.has(next)).toBe(true);
    at(x + 6000, z, true); expect(all('block').length + all('houses').length).toBe(0); /* under the ground nobody sees a city */ w.dispose();
  });
  it('asks from above for houses first, for streets when the overview is there, and for trees when the line is free', async () => {
    vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} }); vi.stubGlobal('navigator', { onLine: true }); const p = new BlockPool(area, map, 1), w = new World(area, p, [], {}, 'medium'), F = new Frame(area), camera = new THREE.PerspectiveCamera(45, 1, 1, 9000); camera.position.set(0, 300, 0); camera.lookAt(0, 0, -1); camera.updateMatrixWorld(); w.drafting = true; w.setFocus([{ x: 0, z: 0, r: 240, w: -0.5, fine: true }, { x: 2600, z: 0, r: 240, w: 0.4 }]);
    const start = F.blockAt(0, 0), goal = F.blockAt(2600, 0), log: string[] = [], go = async (n = 6) => { for (let i = 0; i < n; i++) { w.update({ dt: 1, camera, focus: new THREE.Vector3(), underground: false } as unknown as FrameInfo); for (const h of hands) for (const m of h.got.splice(0)) if ('id' in m) { log.push(`${m.type} ${(m as unknown as { key: number }).key}`); h.say({ id: m.id, ok: true, data: { key: (m as unknown as { key: number }).key, cells: [], nets: { key: 0 } } }); } await tick(); } };
    await go(); expect(log[0]).toBe(`houses ${start}`); expect(log).toContain(`houses ${goal}`); expect(log.filter((l) => !l.startsWith('houses'))).toEqual([]); expect(w.settled).toBe(false);
    w.drafting = false; await go(12); const trees = log.indexOf(`block ${start}`); expect(log).toContain(`ways ${goal}`); expect(trees).toBeGreaterThan(log.indexOf(`houses ${goal}`)); expect(log).not.toContain(`block ${goal}`); /* nobody looks at it from nearby */ expect(w.settled).toBe(true); w.dispose();
  });
});
