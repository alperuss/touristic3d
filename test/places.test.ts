import { readFile, readdir, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { PlacesWorld, distanceKm, fold, nameIn } from '../src/geo/places';

const root = fileURLToPath(new URL('../public/world/', import.meta.url));
const world = new PlacesWorld(root, async (u) => { const b = await readFile(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; });
const first = async (q: string, lang: Parameters<PlacesWorld['cities']>[1]) => { const c = (await world.cities(q, lang, 5))[0]; return c && `${c.names?.en ?? c.name}/${c.country}`; };

describe('fold', () => {
  it('ignores case, accents and the Turkish I', () => {
    expect(fold('İSTANBUL')).toBe('istanbul'); expect(fold('ıstanbul')).toBe('istanbul'); expect(fold('Kızılay  Meydanı')).toBe('kizilay meydani');
    expect(fold('São-Tomé')).toBe('sao tome'); expect(fold('Straße')).toBe('strasse'); expect(fold('القاهرة')).toBe(fold('القاهره'));
  });
});

describe('towns', () => {
  beforeAll(() => world.preloadCities(), 60000);
  it('are found in any language and script', async () => {
    for (const [q, lang, want] of [['ist', 'tr', 'Istanbul/TR'], ['İSTANBUL', 'tr', 'Istanbul/TR'], ['Londra', 'tr', 'London/GB'], ['東京', 'ja', 'Tokyo/JP'], ['القاهرة', 'ar', 'Cairo/EG'], ['Москва', 'ru', 'Moscow/RU'], ['muenchen', 'de', 'Munich/DE'], ['rom', 'de', 'Rome/IT'], ['göreme', 'tr', 'Göreme/TR'], ['istambul', 'en', 'Istanbul/TR'], ['hallstatt', 'de', 'Hallstatt/AT']] as const) expect(await first(q, lang), q).toBe(want);
  });
  it('can be narrowed by region or country', async () => { expect((await world.cities('paris texas', 'en', 3))[0].country).toBe('US'); expect((await world.cities('paris', 'en', 3))[0].country).toBe('FR'); });
  it('nearestCity prefers the big city over its suburbs', async () => { expect((await world.nearestCity(2.2945, 48.8583)).name).toBe('Paris'); expect((await world.nearestCity(28.98, 41.01)).name).toBe('İstanbul'); expect((await world.nearestCity(139.7965, 35.7101)).names?.en).toBe('Tokyo'); });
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
    expect(nameIn(world.search('kapali c', { lon: 28.98, lat: 41.01 }, 'tr')[0], 'tr')).toBe('Kapalı Çarşı'); expect(world.search('grand baz', null, 'en')[0].name).toBe('Kapalı Çarşı'); expect(world.search('', null, 'en')).toEqual([]);
  });
});
