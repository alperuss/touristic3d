import { readFile, readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Lang, PlaceCat } from '../src/contracts';
import { PlacesWorld, distanceKm, fold, nameIn, plain, sightList } from '../src/geo/places';
import { I18n, loadLang } from '../src/ui/i18n';

const root = fileURLToPath(new URL('../public/world/', import.meta.url));
const read = async (u: string) => { const b = await readFile(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
const world = new PlacesWorld(root, read);
const first = async (q: string, lang: Parameters<PlacesWorld['cities']>[1]) => { const c = (await world.cities(q, lang, 5))[0]; return c && `${c.names?.en ?? c.name}/${c.country}`; };

describe('fold', () => {
  it('ignores case, accents and the Turkish I', () => {
    expect(fold('İSTANBUL')).toBe('istanbul'); expect(fold('ıstanbul')).toBe('istanbul'); expect(fold('Kızılay  Meydanı')).toBe('kizilay meydani');
    expect(fold('São-Tomé')).toBe('sao tome'); expect(fold('Straße')).toBe('strasse'); expect(fold('القاهرة')).toBe(fold('القاهره'));
  });
});

describe('numbered translations', () => {
  it('lose the number that belongs to the data, and keep the one that belongs to the name', () => {
    expect(plain('Saint-Jacques Kulesi 2', 'Tour Saint-Jacques', 'Saint-Jacques Tower')).toBe('Saint-Jacques Kulesi'); expect(nameIn({ name: 'Tour Saint-Jacques', names: { en: 'Saint-Jacques Tower', tr: 'Saint-Jacques Kulesi 2' } }, 'tr')).toBe('Saint-Jacques Kulesi');
    for (const [t, name, en] of [['Terminal 2', 'Terminal 2'], ['Aérogare 2', 'Terminal II'], ['Martello Kulesi 1', 'Tour Martello 1', 'Martello Tower 1'], ['Terminal 3', '第三航站楼', 'Third Terminal'], ['Musée KODE 4', 'Lysverket']]) expect(plain(t, name, en)).toBe(t);
  });
});

describe('the list of sights', () => {
  const p = (name: string, cat: PlaceCat, fame: number, km = 0) => ({ name, cat, fame, km });
  it('has no stations, ferry lines and search words, and the next town comes later', () => {
    const l = [p('Bodrum - Datça', 'pier', 60), p('Palace', 'palace', 80, 12), p('Castle', 'castle', 75, 1), p('Station', 'station', 90), p('Hidden', 'other', 9), ...['a', 'b', 'c'].map((n, i) => p(n, 'museum', 40 - i))];
    expect(sightList(l, (x) => x.km).map((x) => x.name)).toEqual(['Castle', 'Palace', 'a', 'b', 'c']); expect(sightList(l.slice(0, 5), (x) => x.km).map((x) => x.name)).toEqual(['Castle', 'Palace', 'Hidden']); // a village shows what it has
  });
  it('names sights in English where the local words are hard to read, stops as on the sign', () => {
    const v = { name: 'Bảo tàng Điêu khắc Chăm', names: { en: 'Museum of Cham Sculpture' }, country: 'VN' }; expect(nameIn({ ...v, cat: 'museum' }, 'tr')).toBe('Museum of Cham Sculpture'); expect(nameIn({ ...v, cat: 'station' }, 'tr')).toBe(v.name);
    expect(nameIn({ name: 'Place de la Bourse', names: { en: 'Exchange Square' }, country: 'FR', cat: 'square' }, 'tr')).toBe('Place de la Bourse');
  });
  it('starts with what the guidebook names, in Turkish', async () => {
    for (const [lon, lat, want] of [[34.829, 38.643, ['Göreme Açık Hava Müzesi', 'Uçhisar Kalesi']], [32.854, 39.925, ['Anıtkabir', 'Kızılay Meydanı']], [29.12, 36.55, ['Ölüdeniz']], [-73.985, 40.75, ['Özgürlük Anıtı', 'Times Meydanı']], [106.83, -6.18, ['İstiklal Camii']], [7.85, 46.68, ['Harder Kulm']], [12.49, 41.9, ['Kolezyum']], [39.826, 21.42, ['Kâbe', 'Mescid-i Haram']]] as [number, number, string[]][]) {
      const l = sightList(await world.near(lon, lat, 14), (q) => distanceKm(lon, lat, q.lon, q.lat)).slice(0, 12), t = l.map((q) => nameIn(q, 'tr')); for (const w of want) expect(t).toContain(w);
      expect(t.join('; ')).not.toMatch(/listesi|Square|Mosque|İstikal|Stadı/); expect(new Set(t).size).toBe(t.length);
    }
  });
});

describe('towns', () => {
  it('a sight typed before the list of sights has arrived is found all the same', async () => {
    const slow = new PlacesWorld(root, async (u) => { if (u.endsWith('top.bin')) await new Promise((r) => setTimeout(r, 1900)); return read(u); });
    expect(nameIn((await slow.cities('times meydan', 'tr'))[0], 'tr')).toBe('Times Meydanı');
  });
  it('airports are found by the code on the ticket, towns keep their short names', async () => {
    for (const [code, rx] of [['JFK', /New York JFK/], ['SAW', /Sabiha Gökçen/], ['IST', /^İstanbul Havalimanı/], ['LHR', /Heathrow/], ['CDG', /Charles de Gaulle/]] as [string, RegExp][]) expect(nameIn((await world.cities(code, 'tr'))[0], 'tr')).toMatch(rx);
    expect((await world.cities('ist', 'tr'))[0].name).toBe('İstanbul'); expect((await world.cities('ber', 'tr'))[0].name).toBe('Berlin');
  });
  beforeAll(() => world.preloadCities(), 60000);
  it('are answered from the short list while the long one is on its way', async () => {
    let open = () => {}; const gate = new Promise<void>((r) => { open = r; }), w = new PlacesWorld(root, async (u) => { if (u.endsWith('/cities.bin')) await gate; return read(u); }), soon: string[][] = [], first = (q: string, lang: Lang) => { const i = soon.push([]) - 1; return w.cities(q, lang, 8, (l) => { soon[i] = l.map((c) => c.name); }); };
    const all = [first('istanb', 'tr'), first('東京', 'ja'), first('Greme', 'en'), first('мюнхен', 'ru'), first('Göreme', 'tr')]; await vi.waitFor(() => expect(soon[3].length).toBeGreaterThan(0)); expect(soon[0][0]).toBe('İstanbul'); expect(soon[1][0]).toMatch(/東京/); expect(soon[2]).toEqual([]); /* no guesses */ expect(soon[4]).toEqual([]); /* its museum is known, the town of that name not yet */ expect(soon[3][0]).toBe('München');
    open(); const l = await Promise.all(all); expect(l[0][0].name).toBe('İstanbul'); expect(l[2][0].name).toBe('Göreme'); const late: unknown[] = []; await w.cities('paris', 'en', 8, (r) => late.push(r)); expect(late).toEqual([]);
  }, 30000);
  it('are found in any language and script', async () => {
    for (const [q, lang, want] of [['ist', 'tr', 'Istanbul/TR'], ['İSTANBUL', 'tr', 'Istanbul/TR'], ['Londra', 'tr', 'London/GB'], ['東京', 'ja', 'Tokyo/JP'], ['القاهرة', 'ar', 'Cairo/EG'], ['Москва', 'ru', 'Moscow/RU'], ['muenchen', 'de', 'Munich/DE'], ['rom', 'de', 'Rome/IT'], ['göreme', 'tr', 'Göreme/TR'], ['istambul', 'en', 'Istanbul/TR'], ['hallstatt', 'de', 'Hallstatt/AT']] as const) expect(await first(q, lang), q).toBe(want);
  });
  it('can be narrowed by region or country', async () => { expect((await world.cities('paris texas', 'en', 3))[0].country).toBe('US'); expect((await world.cities('paris', 'en', 3))[0].country).toBe('FR'); });
  it('nearestCity prefers the big city over its suburbs', async () => { expect((await world.nearestCity(2.2945, 48.8583)).name).toBe('Paris'); expect((await world.nearestCity(28.98, 41.01)).name).toBe('İstanbul'); expect((await world.nearestCity(139.7965, 35.7101)).names?.en).toBe('Tokyo'); });
});

describe('the start page', () => {
  /** the first suggestion lies within 30 km of the point and is called so */
  const check = async (rows: [string, Parameters<PlacesWorld['cities']>[1], number, number, string?][]) => {
    for (const [q, lang, lat, lon, name] of rows) { const c = (await world.cities(q, lang, 6))[0]; expect(c, q).toBeTruthy(); expect(distanceKm(lon, lat, c.lon, c.lat), `${q} [${lang}] -> ${nameIn(c, lang)} (${c.country})`).toBeLessThan(30); if (name) expect(nameIn(c, lang), q).toBe(name); }
  };
  it('knows short, old and foreign names', () => check([['NYC', 'en', 40.71, -74.01], ['LA', 'en', 34.05, -118.24], ['Washington DC', 'en', 38.9, -77.04], ['Saigon', 'en', 10.78, 106.7], ['Bombay', 'en', 19.08, 72.88], ['Peking', 'de', 39.9, 116.4], ['St Petersburg', 'en', 59.94, 30.31], ['спб', 'ru', 59.94, 30.31],
    ['Selanik', 'tr', 40.64, 22.94], ['Atina', 'tr', 37.98, 23.73], ['cenevre', 'tr', 46.2, 6.15], ['viyana', 'tr', 48.21, 16.37], ['서울', 'en', 37.57, 126.98], ['saint moritz', 'en', 46.5, 9.84], ['amsterdm', 'en', 52.37, 4.9]]));
  it('of two places with one name it offers the one that travellers mean', () => check([['Cordoba', 'en', 37.88, -4.78], ['Cordoba', 'es', 37.88, -4.78], ['Rothenburg', 'tr', 49.38, 10.18], ['York', 'en', 53.96, -1.08], ['Cambridge', 'en', 52.2, 0.12], ['kas', 'tr', 36.2, 29.64], ['Monaco', 'en', 43.73, 7.42], ['Barcelona', 'tr', 41.38, 2.18], ['Naples', 'en', 40.84, 14.25]]));
  it('shows names that people use', async () => {
    await check([['Porto', 'en', 41.15, -8.61, 'Porto'], ['Sintra', 'tr', 38.8, -9.38, 'Sintra'], ['Valencia', 'tr', 39.47, -0.38], ['Toledo', 'tr', 39.86, -4.02, 'Toledo'], ['Podgorica', 'tr', 42.44, 19.26, 'Podgorica'], ['Cannes', 'tr', 43.55, 7.02, 'Cannes'], ['Caracas', 'tr', 10.5, -66.9], ['Santiago de Compostela', 'en', 42.88, -8.54, 'Santiago de Compostela']]);
    for (const [q, bad] of [['Valencia', /Belensiye/], ['Caracas', /Brez|Braz/]] as const) expect(nameIn((await world.cities(q, 'tr', 1))[0], 'tr')).not.toMatch(bad);
  });
  it('finds islands, regions and ruins at the point where a visit starts', async () => {
    await check([['Santorini', 'tr', 36.42, 25.43, 'Santorini'], ['Kapadokya', 'tr', 38.64, 34.83, 'Kapadokya'], ['cappadocia', 'en', 38.64, 34.83], ['Bali', 'en', -8.72, 115.17], ['Mauritius', 'en', -20.16, 57.5], ['Dubai Marina', 'en', 25.08, 55.14], ['Girit', 'tr', 35.34, 25.14, 'Girit'], ['Kreta', 'de', 35.34, 25.14, 'Kreta'],
      ['Machu Picchu', 'en', -13.16, -72.54], ['Efes', 'tr', 37.94, 27.35], ['Göbekli Tepe', 'tr', 37.22, 38.92], ['富士山', 'ja', 35.5, 138.76], ['bavyera', 'tr', 48.14, 11.57, 'Bavyera']]);
    expect((await world.cities('Bavyera', 'tr', 1))[0].region).toBe('Münih'); expect((await world.cities('Santorini', 'en', 1))[0].sort).toBe('area');
  });
  it('finds the great sights, and the towns of a country', async () => {
    await check([['Eiffel Tower', 'en', 48.858, 2.294], ['eyfel kulesi', 'tr', 48.858, 2.294], ['colosseum rome', 'en', 41.89, 12.49], ['opera house sydney', 'en', -33.857, 151.215], ['埃菲尔铁塔', 'zh', 48.858, 2.294], ['Italy', 'en', 41.89, 12.48], ['Japonya', 'tr', 35.68, 139.75], ['paris france', 'en', 48.86, 2.35], ['San Jose Costa Rica', 'en', 9.93, -84.08]]);
    const c = (await world.cities('Eyfel Kulesi', 'tr', 1))[0]; expect(c.sort).toBe('tower'); expect(c.region).toBe('Paris');
  });
  it('an island, a region or a quarter is never the town a visitor is in', async () => {
    for (const [lon, lat, want] of [[-73.98, 40.75, 'New York/US'], [25.4324, 36.4166, 'Fira/GR'], [2.17, 41.39, 'Barcelona/ES'], [-8.61, 41.145, 'Porto/PT'], [18.108, 42.641, 'Dubrovnik/HR']] as const) { const c = await world.nearestCity(lon, lat); expect(`${c.names?.en ?? c.name}/${c.country}`).toBe(want); expect(c.sort).toBeUndefined(); }
  });
  it('no list of parishes and no leftovers of a web page among the towns', async () => {
    const t = (await world.cities('', 'tr', 3000)); expect(t.length).toBe(3000);
    for (const c of t) for (const n of [c.name, c.names?.tr ?? '', c.names?.en ?? '']) { expect(n.length, n).toBeLessThan(41); expect(n).not.toMatch(/içindekiler|, .*, | e .* e /i); }
  });
  it('no country is called by a code of the map data', async () => { await loadLang('tr'); const i = new I18n('tr'); expect(i.country('XW')).toBe(''); expect(i.country('XU')).toBe(''); expect(i.country('XK')).toBe('Kosova'); expect(i.country('TR')).toBe('Türkiye'); });
  it('nonsense gives nothing and breaks nothing', async () => { for (const q of ['   ', '☕', '(((', '\\', 'x'.repeat(5000), '\t', 'zzqxv']) expect(Array.isArray(await world.cities(q, 'en', 5)), q.slice(0, 9)).toBe(true); });
});

describe('sights', () => {
  const top = async (lon: number, lat: number, km: number, n = 20) => (await world.near(lon, lat, km)).slice(0, n).map((p) => `${p.names?.en ?? ''}|${p.name}`).join(' # ');
  it('the best known ones come first', async () => {
    for (const [where, lon, lat, km, want] of [
      ['Istanbul', 28.978, 41.01, 6, [/Grand Bazaar/, /Hagia Sophia/, /Topkap/, /Galata Tower/]], ['Paris', 2.335, 48.858, 6, [/Eiffel/, /Louvre/, /Notre-Dame/, /Arc de Triomphe/i]],
      ['Rome', 12.483, 41.895, 5, [/Colosseum/, /Trevi/, /Pantheon/, /Saint Peter|St\.? Peter/]], ['London', -0.12, 51.507, 6, [/Tower of London/, /Buckingham/, /Westminster/]], ['Agra', 78.03, 27.18, 6, [/Taj Mahal/, /Agra Fort/]], ['Göreme', 34.83, 38.64, 6, [/Göreme Open Air Museum/, /U[cç]hisar/]], ['Cusco region', -72.545, -13.163, 5, [/Machu Picchu/]], ['Petra', 35.45, 30.33, 6, [/Petra/, /Treasury/]],
    ] as [string, number, number, number, RegExp[]][]) { const t = await top(lon, lat, km); for (const w of want) expect(t, where).toMatch(w); }
  });
  it('the first fifteen read like a guidebook', async () => {
    for (const [where, lon, lat, km, want] of [
      ['Istanbul', 28.978, 41.01, 6, [/Hagia Sophia/, /Blue Mosque/, /Topkap/, /Grand Bazaar/, /Basilica Cistern/, /Süleymaniye/, /Dolmabahçe/, /Galata Tower/]], ['New York', -73.98, 40.745, 9, [/Statue of Liberty/, /Central Park/, /Empire State/, /Times Square/, /Metropolitan Museum/]],
      ['Tokyo', 139.75, 35.68, 9, [/Sensō-ji/, /Meiji Shrine/, /Tokyo Tower/, /Shibuya Crossing/]], ['Cairo', 31.24, 30.03, 16, [/Great Pyramid/, /Sphinx/, /Khan el-Khalili/, /Egyptian Museum/]], ['Rio', -43.2, -22.93, 9, [/Christ the Redeemer/, /Sugarloaf/, /Copacabana/, /Selarón/]],
      ['Sydney', 151.21, -33.865, 7, [/Opera House/, /Harbour Bridge/, /Bondi/]], ['Bangkok', 100.5, 13.75, 8, [/Grand Palace/, /Wat Pho/, /Wat Arun/]], ['Barcelona', 2.17, 41.395, 6, [/Sagrada Família/, /Park Güell/, /Casa Batlló/, /Rambla/]], ['Prague', 14.42, 50.085, 5, [/Charles Bridge/, /Prague Castle/, /Old Town Square/]],
      ['Marrakesh', -7.99, 31.63, 5, [/Jemaa/, /Majorelle/, /Koutoubia/, /Bahia/]], ['Delhi', 77.22, 28.61, 10, [/Red Fort/, /Humayun/, /India Gate/, /Jama Masjid/]], ['Mexico City', -99.15, 19.42, 9, [/Anthropology/, /Bellas Artes/, /Zócalo/, /Templo Mayor/]],
      ['Cape Town', 18.42, -33.925, 9, [/Table Mountain/, /V&A Waterfront/, /Bo-Kaap/, /Kirstenbosch/]], ['Singapore', 103.853, 1.287, 9, [/Marina Bay/, /Gardens by the Bay/, /Merlion/]], ['Buenos Aires', -58.375, -34.608, 9, [/Plaza de Mayo/, /Casa Rosada/, /Caminito/, /Teatro Colón/]],
      ['Melbourne', 144.967, -37.815, 9, [/Flinders Street Station/, /Federation Square/, /Queen Victoria Market/]], ['Seoul', 126.98, 37.565, 9, [/Gyeongbokgung/, /Bukchon/, /N Seoul Tower/]], ['Vancouver', -123.12, 49.283, 9, [/Stanley Park/, /Gastown/, /Granville Island/]],
      ['Lima', -77.03, -12.08, 9, [/Plaza Mayor/, /Huaca Pucllana/]], ['Warsaw', 21.01, 52.24, 9, [/Royal Castle/, /Old Town/]], ['Berlin', 13.39, 52.516, 9, [/Brandenburg Gate/, /Reichstag/, /East Side Gallery/]], ['Kyoto', 135.765, 35.01, 9, [/Fushimi Inari/, /Kinkaku/, /Kiyomizu/]],
    ] as [string, number, number, number, RegExp[]][]) {
      const t = (await world.near(lon, lat, km)).slice(0, 15); for (const w of want) expect(t.map((p) => p.names?.en ?? p.name).join(' # '), where).toMatch(w);
      for (const p of t) { expect(['station', 'airport', 'pier', 'hotel']).not.toContain(p.cat); expect(p.name).not.toMatch(/wiew|selfie|starbucks|tussaud|\bmall\b|\bltd\b|gmbh/i); expect(p.names?.en ?? p.name).not.toMatch(/Bells of Happiness|(segment|piece) of|Wall segment|^Saint Louis$/); }
    }
  });
  it('advertising is found by search but never promoted', async () => {
    for (const [lon, lat, km, rx] of [[2.7836, 48.8674, 4, /disneyland/i], [11.558, 48.177, 3, /bmw/i], [-118.353, 34.138, 3, /universal studios/i], [11.6247, 48.2188, 3, /allianz/i]] as [number, number, number, RegExp][]) {
      const t = (await world.near(lon, lat, km)).filter((p) => rx.test(p.name) && p.cat !== 'station'); expect(t.length, String(rx)).toBeGreaterThan(0); expect(Math.max(...t.map((p) => p.fame)), String(rx)).toBeLessThanOrEqual(9);
    }
  });
  it('the well known ones have a name in every language', async () => {
    const t = (await world.near(28.978, 41.01, 6)).slice(0, 10); for (const p of t) for (const l of ['en', 'de', 'ru', 'ar', 'ja', 'zh'] as const) expect(p.names?.[l], `${p.name} ${l}`).toBeTruthy();
  });
  it('index and shards belong together and stay small', async () => {
    const dir = `${root}places/`, idx = JSON.parse(await readFile(dir + 'index.json', 'utf8')) as { n: number; tiles: number[][] }, files = await readdir(dir);
    expect(files.sort()).toEqual([...idx.tiles.map(([z, x, y]) => `${z}-${x}-${y}.bin`), 'index.json', 'top.bin'].sort()); expect(idx.tiles.reduce((s, t) => s + t[3], 0)).toBe(idx.n);
    let bytes = 0; for (const f of files) bytes += (await stat(dir + f)).size; expect(bytes).toBeLessThan(12.5e6);
  });
  it('near() keeps the radius, sorts by fame and puts start points last', async () => {
    const list = await world.near(-0.12, 51.507, 5), hub = (c: string) => ['station', 'airport', 'pier'].includes(c), k = list.findIndex((p) => hub(p.cat));
    expect(list.length).toBeGreaterThan(150); expect(list.every((p) => distanceKm(-0.12, 51.507, p.lon, p.lat) <= 5)).toBe(true); expect(k).toBeGreaterThan(50); expect(list.slice(k).every((p) => hub(p.cat))).toBe(true);
    for (let i = 1; i < k; i++) expect(list[i].fame).toBeLessThanOrEqual(list[i - 1].fame);
    expect(list.every((p) => p.fame >= 0 && p.fame <= 100 && p.name && p.id && p.country === 'GB')).toBe(true); expect(new Set(list.map((p) => p.id)).size).toBe(list.length);
  });
  it('search finds loaded places in the visitor\'s language', async () => {
    await world.ready(); await world.near(28.98, 41.01, 8);
    expect(nameIn(world.search('kapali c', { lon: 28.98, lat: 41.01 }, 'tr')[0], 'tr')).toBe('Kapalıçarşı'); expect(world.search('grand baz', null, 'en')[0].name).toBe('Kapalıçarşı'); expect(world.search('', null, 'en')).toEqual([]);
  });
});
