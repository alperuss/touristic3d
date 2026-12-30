/** What strangers and the outside world may throw at the page: odd addresses, lost requests, late answers, the date line. */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readAddress } from '../src/app/address';
import { styleFor } from '../src/core/style';
import { Frame, keyTile, makeArea } from '../src/geo/frame';
import { PlacesWorld } from '../src/geo/places';
import { TransitWorld } from '../src/geo/transit';
import { RecentSource } from '../src/geo/worker';
import { Timeline } from '../src/journey/timeline';
import { Router } from '../src/routing/router';
import { linkHash, parseLink } from '../src/ui/trail';
import { fakeTransit, gridWalk } from './fake-city';

const root = fileURLToPath(new URL('../public/world/', import.meta.url)), bytes = async (u: string) => { const b = await readFile(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
vi.stubGlobal('location', { search: '' }); const { App } = await import('../src/app/app'); // the app looks at the address while it is loaded
afterEach(() => vi.unstubAllGlobals());

describe('the address of the page', () => {
  const site = 'https://example.org/touristic3d/', at = (s: string) => readAddress(site + s);
  it('takes map tiles from its own server only', () => {
    for (const t of ['https://elsewhere.test/tiles', '//elsewhere.test/tiles', 'data:text/plain,x', 'javascript:alert(1)', 'http://example.org/__tiles', 'http://[']) expect(at(`?tiles=${encodeURIComponent(t)}`).tiles, t).toBeUndefined();
    expect(at('?tiles=/__tiles').tiles).toBe('https://example.org/__tiles'); expect(at('').tiles).toBeUndefined();
  });
  it('opens places on this planet only', () => {
    for (const h of ['#999,500', '#89.9,0', '#1.2.3,4', '#-,-', '#.,.', '#41', '#NaN,NaN', '#41.0,181']) expect(at(h).start, h).toBeUndefined();
    expect(at('#41.0055,28.9769').start).toMatchObject({ lat: 41.0055, lon: 28.9769 }); expect(at('#-16.8,-180').start).toMatchObject({ lon: -180 });
  });
  it('survives what messengers do to a link', () => {
    expect(parseLink('#41.0055%2C28.9769')).toMatchObject({ lat: 41.0055, lon: 28.9769 }); expect(parseLink('#41.0055,28.9769.')).toMatchObject({ lon: 28.9769 });
    const trip = { lat: 41.0055, lon: 28.9769, trip: ['Q12506', 'Q80541'] as [string, string] }; expect(parseLink(`${linkHash(trip)}).`)).toMatchObject(trip);
  });
  it('knows countries and languages by their codes', () => {
    for (const c of ['constructor', '__proto__', 'toString', '<b>', 'TUR']) { const { start } = at(`?country=${c}#41,29`); expect(start?.country, c).toBeUndefined(); expect(() => styleFor(start?.country ?? '')).not.toThrow(); }
    expect(at('?country=tr#41,29').start?.country).toBe('TR'); expect(at('?lang=tr').lang).toBe('tr'); expect(at('?lang=constructor').lang).toBeUndefined();
  });
});

describe('a lost request', () => {
  /** the first request for each file breaks off */
  const shaky = () => { const seen = new Set<string>(); vi.stubGlobal('fetch', async (u: string) => { if (!seen.has(u)) { seen.add(u); throw new TypeError('Failed to fetch'); } return new Response(await bytes(u.replace('https://x.test/', root))); }); };
  it('does not cost the sights', async () => { shaky(); expect((await new PlacesWorld('https://x.test').near(28.977, 41.006, 14)).length).toBeGreaterThan(300); }, 20000);
  it('does not cost the lines', async () => { shaky(); const a = makeArea(28.977, 41.006); expect((await new TransitWorld('https://x.test/transit/').load(a, new Frame(a), { x0: -9000, z0: -9000, x1: 9000, z1: 9000 })).lines.length).toBeGreaterThan(50); }, 20000);
});

describe('the date line', () => { // Taveuni in Fiji lies on it
  it('has land on both sides', () => {
    for (const lon of [179.998, -179.998, 180, -180]) {
      const f = new Frame(makeArea(lon, -16.8)), keys = f.tilesAround(14, 0, 0, 420).map((k) => keyTile(14, k)); expect(keys.map(([x]) => x).sort((a, b) => a - b), `${lon}`).toEqual([0, 16383]);
      expect(new Set(keys.map(([, y]) => y)).size).toBe(1); for (const [x, y] of keys) { const r = f.rect(14, x, y); expect(r.x1 - r.x0).toBeCloseTo(2341, -2); expect(Math.min(Math.abs(r.x0), Math.abs(r.x1))).toBeLessThan(420); }
      expect(keyTile(14, f.blockAt(600, 0))[0]).toBe(0); expect(keyTile(14, f.blockAt(-600, 0))[0]).toBe(16383);
    }
    const f = new Frame(makeArea(179.95, -16.85)); expect(Math.round(f.x(-179.87) / 1000)).toBe(19); expect(f.x(179.9)).toBeLessThan(0);
  });
  it('asks for the neighbour tile that exists', async () => { const asked: number[] = [], s = new RecentSource({ release: '', vector: async (_t, _z, x) => (asked.push(x), null), dem: async (_z, x) => (asked.push(x), null) }); await s.vector('base', 14, 16384, 1); await s.vector('base', 14, -1, 1); await s.dem(13, 8192, 1); expect(asked).toEqual([0, 16383, 0]); });
  it('does not cut the lines of an island', async () => { const a = makeArea(179.998, -16.8), f = new Frame(a), t = await new TransitWorld(`${root}transit/`, bytes).load(a, f, { x0: -30000, z0: -30000, x1: 30000, z1: 30000 }); expect(t.stops.some((s) => s.x > 1000)).toBe(true); expect(t.stops.some((s) => s.x < -1000)).toBe(true); for (const s of t.stops) expect(Math.abs(s.x)).toBeLessThan(200000); });
});

describe('the visitor', () => {
  it('may paste a whole page into the search', async () => { const w = new PlacesWorld(root, bytes); await w.preloadCities(); const t = performance.now(); expect(await w.cities('Lorem ipsum dolor sit amet '.repeat(120), 'en')).toEqual([]); expect(performance.now() - t).toBeLessThan(1500); }, 20000);

  type Hidden = { locate(): Promise<{ x: number } | null>; dark(): void }; const app = App.prototype as unknown as Hidden;
  const area = (lon: number, lat: number) => ({ frame: new Frame(makeArea(lon, lat)), reach: 14000 });
  const gps = () => { let give!: () => void; vi.stubGlobal('navigator', { geolocation: { getCurrentPosition: (ok: (p: unknown) => void) => { give = () => ok({ coords: { longitude: 29, latitude: 41 } }); } } }); return () => give(); };
  it('keeps the city chosen while the position was still being looked for', async () => {
    const give = gps(), opened: unknown[] = [], me = { token: 3, st: null as unknown, goTo: async (t: { lon: number; lat: number }) => { opened.push(t); me.st = area(t.lon, t.lat); }, streetAt: () => undefined };
    let p = app.locate.call(me); me.token++; /* Paris was tapped */ give(); expect(await p).toBeNull(); expect(opened).toEqual([]);
    p = app.locate.call(me); give(); expect((await p)?.x).toBeCloseTo(0); expect(opened.length).toBe(1);
  });
  it('gets no position in a city that was swapped while it loaded', async () => { for (const other of [null, area(2.35, 48.85)]) { const give = gps(), me = { token: 0, st: null as unknown, goTo: async () => { me.st = other; }, streetAt: () => undefined }, p = app.locate.call(me); give(); expect(await p).toBeNull(); } });
  it('is not reloaded for ever on a device that cannot hold the picture', () => {
    const box = new Map<string, string>(), said: string[] = []; let reloads = 0; vi.stubGlobal('sessionStorage', { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) }); vi.stubGlobal('location', { reload: () => { reloads++; } });
    const me = { token: 0, leave() {}, ui: { problem: (k: string) => said.push(k) } }; app.dark.call(me); expect([reloads, said.length]).toEqual([1, 0]); app.dark.call(me); expect([reloads, said.length]).toEqual([1, 1]);
  });
});

describe('odd ground', () => {
  const walk = gridWalk(), transit = fakeTransit(), none = { stops: [], lines: [] }, at = (x: number, z: number) => ({ x, y: 0, z, name: '' });
  const ways = (o: object, a: ReturnType<typeof at>, b: ReturnType<typeof at>, t: typeof transit = transit) => new Router({ walk, transit: t, nearest: walk.nearest, ...o } as never).options(a, b).map((r) => r.option);
  const whole = (T: Timeline) => { for (let i = 0; i <= 200; i++) { const f = T.sample((T.duration * i) / 200); for (const v of [f.avatar.x, f.avatar.y, f.avatar.z, f.avatar.heading, f.avatar.speed, f.vehicle?.s ?? 0]) expect(Number.isFinite(v)).toBe(true); } };
  it('gives ways that can be played, or none', () => {
    const cases: [string, ReturnType<typeof ways>][] = [['the same point', ways({}, at(100, 100), at(100, 100))], ['next door', ways({}, at(101, 101), at(99, 98))], ['no stops', ways({}, at(100, 0), at(2000, 100), none as never)], ['no streets', ways({ nearest: () => -1 }, at(100, 0), at(2000, 100), none as never)], ['nowhere', ways({}, at(NaN, 0), at(2000, 100))]];
    for (const [name, o] of cases) for (const r of o) { expect(Number.isFinite(r.duration), name).toBe(true); whole(new Timeline(r, { transit: name === 'no stops' ? none as never : transit, driveLeft: false })); }
    expect(cases[0][1]).toEqual([]); expect(cases[4][1]).toEqual([]);
  });
});
