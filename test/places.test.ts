import { readFile } from 'node:fs/promises';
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
  it('nearestCity prefers the big city over its suburbs', async () => { expect((await world.nearestCity(2.2945, 48.8583)).name).toBe('Paris'); expect((await world.nearestCity(28.98, 41.01)).name).toBe('İstanbul'); });
});

describe('sights', () => {
  const top = async (lon: number, lat: number, km: number, n = 20) => (await world.near(lon, lat, km)).slice(0, n).map((p) => `${p.names?.en ?? ''}|${p.name}`).join(' # ');
  it('the best known ones come first', async () => {
    for (const [where, lon, lat, km, want] of [
      ['Istanbul', 28.978, 41.01, 6, [/Grand Bazaar/, /Hagia Sophia/, /Topkap/, /Galata Tower/]], ['Paris', 2.335, 48.858, 6, [/Eiffel/, /Louvre/, /Notre-Dame/, /Arc de Triomphe/i]],
      ['Rome', 12.483, 41.895, 5, [/Colosseum/, /Trevi/, /Pantheon/, /Saint Peter|St\.? Peter/]], ['London', -0.12, 51.507, 6, [/Tower of London/, /Buckingham/, /Westminster/]], ['Agra', 78.03, 27.18, 6, [/Taj Mahal/, /Agra Fort/]], ['Göreme', 34.83, 38.64, 6, [/Göreme Open Air Museum/, /Uchisar/]], ['Cusco region', -72.545, -13.163, 5, [/Machu Picchu/]], ['Petra', 35.45, 30.33, 6, [/Petra/, /Treasury/]],
    ] as [string, number, number, number, RegExp[]][]) { const t = await top(lon, lat, km); for (const w of want) expect(t, where).toMatch(w); }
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
