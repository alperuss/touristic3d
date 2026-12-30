/**
 * Does a typed city name lead to the city the visitor means? Checks the first suggestion for every town of the guidebook and of check_cities, in English and Turkish.
 *   npx tsx tools/check-search.mts [-v]
 */
import { readFile } from 'node:fs/promises';
import { PlacesWorld, distanceKm } from '../src/geo/places';

const root = new URL('..', import.meta.url).pathname, v = process.argv.includes('-v'), want = new Map<string, [number, number]>();
const book = await readFile(`${root}tools/worlddata/guidebook.py`, 'utf8'), cities = await readFile(`${root}tools/worlddata/check_cities.mts`, 'utf8');
for (const m of book.matchAll(/^([^|\n#]+?) (-?\d+\.?\d*) (-?\d+\.?\d*)\|/gm)) want.set(m[1], [+m[3], +m[2]]);
for (const m of cities.matchAll(/\['([^']+)', (-?\d+\.?\d*), (-?\d+\.?\d*), '[A-Z]{2}'/g)) if (!want.has(m[1])) want.set(m[1], [+m[3], +m[2]]);
const w = new PlacesWorld(`${root}public/world`, async (u) => { const b = await readFile(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; }); let bad = 0;
for (const [name, [lon, lat]] of want) for (const lang of ['en', 'tr'] as const) {
  const l = await w.cities(name, lang, 6), k = l.findIndex((c) => distanceKm(lon, lat, c.lon, c.lat) < 30), c = l[k], shown = c && (c.names?.[lang] ?? c.name), odd = !!shown && (shown.length > 30 || /,/.test(shown));
  if (k !== 0 || odd) { bad++; console.log(`${name} [${lang}] ${k < 0 ? 'NOT FOUND' : k ? `only no. ${k + 1}` : 'odd name'}: ${l.slice(0, 3).map((x) => `${x.names?.[lang] ?? x.name} (${x.country})`).join(' / ')}${k > 2 ? ` ... ${shown}` : ''}`); } else if (v) console.log(`${name} [${lang}] ok: ${shown}`);
}
console.log(`${want.size} towns, ${bad} problems`); process.exit(bad ? 1 : 0);
