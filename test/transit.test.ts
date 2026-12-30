import { readFile, readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Mode, TransitData, TransitLine } from '../src/contracts';
import { pinyin } from '../src/core/pinyin';
import { Frame, makeArea } from '../src/geo/frame';
import { dwellSeconds, inkOn, isTour, legSeconds, TransitWorld } from '../src/geo/transit';

const DIR = fileURLToPath(new URL('../public/world/transit/', import.meta.url));
const world = new TransitWorld(DIR, async (u) => { const b = await readFile(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; });
const near = (lon: number, lat: number, r = 8000) => { const a = makeArea(lon, lat); return world.load(a, new Frame(a), { x0: -r, z0: -r, x1: r, z1: r }); };
const find = (d: TransitData, mode: Mode, re: RegExp): TransitLine | undefined => d.lines.find((l) => l.mode === mode && (re.test(l.ref) || re.test(l.name)));
/** Is there a pattern that calls at a stop like `a` and later at one like `b`? Returns the stops in between. */
const ride = (d: TransitData, l: TransitLine | undefined, a: RegExp, b: RegExp): number => {
  let best = -1;
  for (const p of l?.patterns ?? []) { const n = p.stops.map((s) => d.stops[s]!.name), i = n.findIndex((x) => a.test(x)), j = n.findIndex((x, k) => k > i && b.test(x)); if (i >= 0 && j > i) best = Math.max(best, j - i); }
  return best;
};

/** city, centre, trips: mode, line, from, to (both directions are checked), least number of stops ridden */
const TRIPS: [string, number, number, [Mode, RegExp, RegExp, RegExp, number][]][] = [
  ['Istanbul', 28.977, 41.006, [['tram', /^T1$/, /^Sultanahmet/, /^Kabataş/, 7], ['metro', /^M2$/, /^Taksim/, /^Yenikapı/, 4], ['rail', /Marmaray|^B1$/, /^Sirkeci/, /^Üsküdar/, 1], ['ferry', /Emin.n.*Kad.k|Kad.k.y.*Emin/, /^Emin/, /^Kad/, 1], ['funicular', /^F1$/, /^Taksim/, /^Kabataş/, 1], ['funicular', /F2/, /^Karaköy/, /^Beyoğlu/, 1]]],
  ['Paris', 2.32, 48.858, [['metro', /^6$/, /^Trocad/, /^Bir-Hakeim/, 2], ['rail', /^B$/, /Gare du Nord/, /^Denfert/, 5], ['bus', /^69$/, /^Hôtel de Ville/, /^Champ de Mars/, 5]]],
  ['London', -0.1246, 51.5007, [['metro', /Victoria/, /^Victoria/, /^King's Cross/, 5], ['bus', /^24$/, /Camden Town/, /Westminster/, 5], ['bus', /^11$/, /^Victoria/, /Westminster/, 1]]],
  ['Tokyo', 139.76, 35.69, [['rail', /山手|^JY$/, /^新宿/, /^渋谷/, 3], ['metro', /銀座|^G$/, /^浅草/, /^銀座/, 10]]],
  ['New York', -74.0, 40.71, [['metro', /^7$/, /^Times Square/, /^Flushing/, 15], ['bus', /^M42$/, /8th Avenue/, /1st Avenue/, 5], ['ferry', /^SIF$/, /^Whitehall/, /^St\. George/, 1]]],
  ['Rome', 12.48, 41.895, [['bus', /^64$/, /^Termini/, /Venezia/, 4]]],
  ['Berlin', 13.39, 52.515, [['bus', /^100$/, /Alexanderplatz/, /Zoologischer Garten/, 12]]],
  ['Bangkok', 100.53, 13.745, [['metro', /สุขุมวิท/, /^สยาม/, /^อโศก/, 4]]],
  ['Sydney', 151.21, -33.86, [['ferry', /^F1$/, /^Circular Quay/, /^Manly/, 1]]],
  ['Venice', 12.335, 45.437, [['ferry', /^1$/, /^Ferrovia/, /^San Marco|^San Zaccaria/, 10]]],
  ['Rio de Janeiro', -43.18, -22.935, [['metro', /^1$/, /^Uruguai/, /Ipanema|General Osório/, 10], ['tram', /^1$/, /Santos Dumont/, /Rodoviária|Praia Formosa|Gentileza/, 6]]],
  ['Marseille', 5.38, 43.297, [['metro', /M1$/, /^Vieux/, /Saint.Charles/, 2], ['tram', /^T2$/, /Arenc|Jolie/, /Canebière|Noailles/, 4]]],
  ['Lisbon', -9.137, 38.713, [['tram', /^28E?$/, /^Martim Moniz/, /^Estrela/, 15]]],
];

describe('transit dataset', () => {
  it('index and shards belong together and stay small', async () => {
    const ix = JSON.parse(await readFile(`${DIR}index.json`, 'utf8')) as { shards: [string][] }, files = (await readdir(DIR)).filter((f) => f.endsWith('.bin'));
    expect(files.sort()).toEqual(ix.shards.map((s) => s[0]).sort());
    const size = await Promise.all(files.map(async (f) => (await stat(DIR + f)).size));
    expect(Math.max(...size)).toBeLessThan(400_000); expect(size.reduce((a, b) => a + b)).toBeLessThan(60e6);
  });

  it.each(TRIPS)('%s: known trips in both directions', async (_, lon, lat, list) => {
    const d = await near(lon, lat);
    for (const [mode, line, a, b, least] of list) {
      const l = find(d, mode, line); expect(l, `${mode} ${line}`).toBeTruthy();
      expect(ride(d, l, a, b), `${l!.ref} ${a} -> ${b}`).toBeGreaterThanOrEqual(least); expect(ride(d, l, b, a), `${l!.ref} ${b} -> ${a}`).toBeGreaterThanOrEqual(1);
    }
  });

  it('knows which stations are underground', async () => {
    const at = (d: TransitData, mode: Mode, name: RegExp) => d.stops.find((s) => s.mode === mode && name.test(s.name))?.underground;
    const p = await near(2.32, 48.858), b = await near(100.53, 13.745), i = await near(28.977, 41.006);
    expect(at(p, 'metro', /^Bir-Hakeim/)).toBe(false); expect(at(p, 'metro', /^Trocadéro/)).toBe(true); expect(at(p, 'rail', /^Saint-Michel/)).toBe(true);
    expect(at(b, 'metro', /^สยาม/)).toBe(false); expect(at(i, 'metro', /^Taksim/)).toBe(true); expect(at(i, 'tram', /^Sultanahmet/)).toBe(false); expect(at(i, 'tram', /^Topkapı/)).toBe(false); // only a road bridge above
  });

  it('is internally consistent, also across shard borders', async () => {
    const d = await near(139.75, 35.684, 6000);                                               // four shards meet here
    expect(new Set(d.stops.map((s) => s.id)).size).toBe(d.stops.length); expect(new Set(d.lines.map((l) => l.id)).size).toBe(d.lines.length);
    const ids = d.lines.flatMap((l) => l.patterns.map((p) => p.id)); expect(new Set(ids).size).toBe(ids.length);
    for (const l of d.lines) {
      expect(l.color).toMatch(/^#[0-9a-f]{6}$/); expect(l.headway).toBeGreaterThan(0);
      for (const p of l.patterns) {
        expect(p.stops.length).toBeGreaterThan(1); expect(p.dist.length).toBe(p.stops.length); expect(p.run.length).toBe(p.stops.length);
        expect(p.dist.every((v, i) => i === 0 || v > p.dist[i - 1]!) && p.run.every((v, i) => i === 0 || v > p.run[i - 1]!)).toBe(true);
        expect(p.stops.every((s) => d.stops[s]!.lines.includes(l.id))).toBe(true);
        expect(p.stops.filter((s) => Math.abs(d.stops[s]!.x) <= 6001 && Math.abs(d.stops[s]!.z) <= 6001).length).toBeGreaterThan(1);
      }
    }
  });

  it('puts the buses of Rio on the map although their relations only list streets', async () => {
    const d = await near(-43.18, -22.955, 4000), bus = d.lines.filter((l) => l.mode === 'bus'), s = d.stops, by = (re: RegExp) => new Set(s.flatMap((x, i) => (re.test(x.name) ? [i] : [])));
    expect(bus.length).toBeGreaterThan(40); expect(by(/./).size).toBeGreaterThan(100);
  });

  it('names the end of the line the train really goes to, also where the map tags both directions alike', async () => {
    for (const [lon, lat] of [[-43.19, -22.95], [-99.13, 19.43]]) { const t = await near(lon, lat, 12000); for (const l of t.lines.filter((q) => q.mode === 'metro')) for (const p of l.patterns) if (!p.circular && p.headsign) expect(p.headsign, `${l.ref} ${p.id}`).not.toBe(t.stops[p.stops[0]].name); }
    const one = (await near(-43.19, -22.95, 12000)).lines.find((l) => l.mode === 'metro' && l.ref === '1')!; expect(one.patterns.map((p) => p.headsign.split(' / ')[0]).sort()).toEqual(['General Osório', 'Uruguai']);
  });
  it('has the short railways up a hill that no route relation describes', async () => {
    for (const [n, lon, lat, want] of [['Salzburg', 13.045, 47.797, 1], ['Zagreb', 15.973, 45.8143, 1], ['Québec', -71.204, 46.8126, 1], ['Valparaíso', -71.62, -33.043, 3], ['Capri', 14.241, 40.553, 1]] as const) expect((await near(lon, lat, 2500)).lines.filter((l) => l.mode === 'funicular').length, n).toBeGreaterThanOrEqual(want);
  });

  it('shows the letters and names that are painted on the stations', async () => {
    const t = await near(139.76, 35.69), refs = new Set(t.lines.filter((l) => l.mode === 'metro' || l.mode === 'rail').map((l) => l.ref));
    for (const r of ['A', 'C', 'E', 'F', 'G', 'H', 'I', 'M', 'N', 'S', 'T', 'Y', 'Z', 'JY', 'JC']) expect(refs, r).toContain(r);
    expect([...refs].filter((r) => /^[A-Z]{1,2}[-/][A-Z]/.test(r))).toEqual([]); expect(find(t, 'metro', /^G$/)!.nameEn).toMatch(/Ginza/);
    const k = await near(126.98, 37.565); expect(k.lines.filter((l) => l.mode === 'rail').map((l) => l.ref)).toContain('Gyeongchun');
  });

  it('calls a pier by the place it stands in', async () => {
    const d = await near(28.995, 41.01), l = find(d, 'ferry', /^Karaköy - Kadıköy/)!; expect(l).toBeTruthy(); expect(l.patterns[0]!.stops.map((i) => d.stops[i]!.name)).toEqual(expect.arrayContaining(['Karaköy', 'Kadıköy']));
    const kadikoy = d.stops.filter((s) => s.mode === 'ferry' && /^Kadıköy/.test(s.name)), f = new Frame(makeArea(28.995, 41.01)); expect(kadikoy.length).toBeGreaterThan(0); for (const s of kadikoy) expect(Math.hypot(s.x - f.x(29.0215), s.z - f.z(40.9915)), s.name).toBeLessThan(1500);
  });

  it('knows the boats of a large port', async () => { const n = (await near(14.255, 40.7, 40000)).lines.filter((l) => l.mode === 'ferry').map((l) => l.name).join(' # '); for (const w of [/Capri/, /Ischia/, /Procida/, /Sorrento/]) expect(n).toMatch(w); });

  it('is empty in the middle of the ocean', async () => { expect(await near(-140, 40)).toEqual({ stops: [], lines: [] }); });
});

describe('names of stops for people who cannot read the signs', () => {
  it('Chinese names in pinyin', async () => {
    const p = pinyin(await readFile(`${DIR}pinyin.txt`, 'utf8'));
    for (const [han, latin] of [['左家庄', 'Zuojiazhuang'], ['北京西站', 'Beijing Xizhan'], ['重庆北站', 'Chongqing Beizhan'], ['西安', "Xi'an"], ['六里桥东', 'Liuliqiao Dong'], ['人民医院', 'Renmin Yiyuan'], ['招商银行', 'Zhaoshang Yinhang'], ['地铁2号线', 'Ditie 2 Haoxian'], ['旅游中心(南门)', 'Luyou Zhongxin (Nanmen)']]) expect(p(han)).toBe(latin);
    expect(p('Central')).toBeNull(); expect(p('สาทร')).toBeNull();
  });
  it('hardly a stop or line of Beijing, Cairo or Jerusalem stays in foreign letters', async () => {
    const odd = /(?!\p{Script=Latin})\p{L}/u, bad = (o: { name: string; en?: string }) => odd.test(o.en ?? o.name);
    for (const [lon, lat, cc] of [[116.4, 39.91, 'CN'], [31.236, 30.045, 'EG'], [35.23, 31.777, 'IL']] as [number, number, string][]) {
      const a = makeArea(lon, lat, 0, cc), d = await world.load(a, new Frame(a), { x0: -4000, z0: -4000, x1: 4000, z1: 4000 }); expect(d.stops.length).toBeGreaterThan(20);
      expect(d.stops.filter((s) => s.name && bad({ name: s.name, en: s.names?.en })).length / d.stops.length, cc).toBeLessThan(0.02); expect(d.lines.filter((l) => bad({ name: l.name, en: l.nameEn })).length / d.lines.length, `lines ${cc}`).toBeLessThan(0.05);
    }
  });
});

describe('motion and colours', () => {
  it('runs at believable speeds', () => {
    const kmh = (m: Mode, d: number) => d / (legSeconds(m, d) + dwellSeconds(m)) * 3.6;
    expect(kmh('bus', 350)).toBeGreaterThan(12); expect(kmh('bus', 350)).toBeLessThan(20); expect(kmh('metro', 1000)).toBeGreaterThan(28); expect(kmh('metro', 1000)).toBeLessThan(40); expect(kmh('ferry', 6000)).toBeLessThan(30);
  });
  it('picks readable text', () => { expect(inkOn('#ffd400')).toBe('#14181c'); expect(inkOn('#1f4e9e')).toBe('#ffffff'); });
  it('crosses the water in the time the timetables give', () => {
    const min = (d: number) => legSeconds('ferry', d) / 60; // quay to quay
    expect(min(5500)).toBeGreaterThan(14); expect(min(5500)).toBeLessThan(22); // Eminönü - Kadıköy: 20
    expect(min(1700)).toBeGreaterThan(5); expect(min(1700)).toBeLessThan(9);   // Star Ferry: 8
    expect(min(11500)).toBeGreaterThan(24); expect(min(11500)).toBeLessThan(36); // Circular Quay - Manly: 30
    expect((legSeconds('ferry', 300) + dwellSeconds('ferry', 300)) / 60).toBeLessThan(4); // one stop of a water bus in Venice
  });
  it('leaves out round trips for sightseers, not the lines of everyday life', () => {
    const l = (mode: Mode, name: string, ref = '') => ({ mode, name, ref });
    for (const q of [l('bus', 'Hop-on Hop-off Red Route'), l('bus', 'City Sightseeing Roma'), l('ferry', 'Harbour Cruise'), l('bus', 'Bus Turístic: ruta blava')]) expect(isTour(q)).toBe(true);
    for (const q of [l('bus', 'Tour Eiffel - Gare de Lyon', '87'), l('bus', 'City Hall - Museum', '12'), l('ferry', 'Eminönü - Kadıköy'), l('ferry', 'Statue Cruises-New York Ferry'), l('tram', 'Tour de Ville', 'T2'), l('metro', 'Red Line')]) expect(isTour(q)).toBe(false);
  });
  it('has Latin names for stops in alphabets that can be spelled by rule', async () => {
    const d = await world.load({ ...makeArea(23.7257, 37.9763), country: 'GR' }, new Frame(makeArea(23.7257, 37.9763)), { x0: -3000, z0: -3000, x1: 3000, z1: 3000 }), greek = d.stops.filter((s) => /\p{Script=Greek}/u.test(s.name)); expect(greek.length).toBeGreaterThan(100);
    expect(greek.filter((s) => s.names?.en).length / greek.length).toBeGreaterThan(0.95); expect(d.stops.find((s) => s.name === 'Μοναστηράκι')?.names?.en).toMatch(/^Monastir/);
  });
});
