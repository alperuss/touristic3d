/**
 * The busiest stops and lines of cities on tourists' lists, as a Turkish and an English visitor reads them. For reading; and no name may be in letters most of them cannot read.
 *   npx tsx tools/check-stops.mts [-n 10] [text = only cities that contain it]
 * Busy = many lines stop there (stops of one name count together); first the lines on rails and boats, then the buses with the most stops.
 */
import { readFile } from 'node:fs/promises';
import type { City, TransitLine } from '../src/contracts';
import { romanize } from '../src/core/romanize';
import { Frame, makeArea } from '../src/geo/frame';
import { nameIn } from '../src/geo/places';
import { TransitWorld } from '../src/geo/transit';

const CITIES = 'Istanbul 41.01 28.977 TR;Antalya 36.885 30.7 TR;Izmir 38.42 27.14 TR;Ankara 39.92 32.854 TR;Paris 48.858 2.34 FR;London 51.507 -0.125 GB;Rome 41.895 12.48 IT;Berlin 52.515 13.39 DE;Moscow 55.753 37.62 RU;Athens 37.976 23.73 GR;Tokyo 35.685 139.755 JP;Seoul 37.565 126.98 KR;Beijing 39.91 116.4 CN;Bangkok 13.745 100.51 TH;Dubai 25.2 55.28 AE;Cairo 30.045 31.236 EG;Tbilisi 41.69 44.8 GE;Jerusalem 31.777 35.23 IL;Sofia 42.697 23.322 BG;Delhi 28.62 77.22 IN;New York 40.74 -73.985 US;Prague 50.087 14.42 CZ;Barcelona 41.39 2.17 ES;Hong Kong 22.29 114.17 HK;Kyiv 50.45 30.52 UA;Yerevan 40.18 44.51 AM;Tashkent 41.31 69.28 UZ';
const args = process.argv.slice(2), opt = (o: string, d: string) => { const k = args.indexOf(o); return k < 0 ? d : args.splice(k, 2)[1]; }, n = +opt('-n', '10'), only = args[0]?.toLowerCase();
const world = new TransitWorld(new URL('../public/world/transit', import.meta.url).pathname, async (u) => { const b = await readFile(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; });
const ODD = /(?!\p{Script=Latin})\p{L}/u; let bad = 0, all = 0, odd = 0;
for (const c of CITIES.split(';')) {
  const m = /^(.+) (\S+) (\S+) (\w\w)$/.exec(c)!, cc = m[4]; if (only && !c.toLowerCase().includes(only)) continue;
  const a = makeArea(+m[3], +m[2], 0, cc), d = await world.load(a, new Frame(a), { x0: -8000, z0: -8000, x1: 8000, z1: 8000 }), at = new Map<string, { s: (typeof d.stops)[number]; l: Set<string>; mode: Set<string> }>();
  for (const s of d.stops) { if (!s.name) continue; const k = nameIn(s, 'tr'), e = at.get(k) ?? { s, l: new Set(), mode: new Set() }; s.lines.forEach((x) => e.l.add(x)); e.mode.add(s.mode); at.set(k, e); }
  const show = (o: Pick<City, 'name' | 'names'>) => { const r = (['tr', 'en'] as const).map((l) => nameIn(o, l)), x = r.map((t) => (ODD.test(t) ? romanize(t, cc) ?? t : t)), hard = x.some((t) => ODD.test(t)); if (hard) bad++; return `${x[0]}${x[1] === x[0] ? '' : ` = ${x[1]}`}${hard ? ' <<< script' : ''}`; };
  for (const s of d.stops) if (s.name) { all++; const t = nameIn(s, 'tr'); if (ODD.test(t) && ODD.test(romanize(t, cc) ?? t)) odd++; }
  const stops = [...at.values()].sort((x, y) => y.l.size - x.l.size).slice(0, n), size = (l: TransitLine) => (l.mode === 'bus' || l.mode === 'trolleybus' ? 0 : 1000) + Math.max(0, ...l.patterns.map((p) => p.stops.length)), seen = new Set<string>(), lines = [...d.lines].sort((x, y) => size(y) - size(x)).filter((l) => { const k = l.mode + (l.ref || l.name); return !seen.has(k) && !!seen.add(k); }).slice(0, n);
  console.log(`## ${m[1]}\n  stops: ${stops.map((e) => `${show(e.s)} (${[...e.mode].join('+')} ${e.l.size})`).join(' | ')}\n  lines: ${lines.map((l) => { const p = l.patterns[0], h = p?.headsign, own = h ? p.stops.map((i) => d.stops[i]).find((q) => q?.name === h) : undefined, s = own ?? (h && ODD.test(h) && !romanize(h, cc) ? d.stops[p.stops[p.stops.length - 1]] : undefined) /* as in headOf() of src/ui/ctx.ts */; return `${l.mode} [${l.ref}] ${show({ name: l.name, names: l.nameEn ? { en: l.nameEn } : undefined })} -> ${h ? show(s ?? { name: h }) : '-'}`; }).join(' | ')}`);
}
console.log(`${bad} names in foreign letters in these lists; ${odd} of ${all} stops`); process.exit(bad ? 1 : 0);
