/**
 * Asks for the way between famous places in cities all over the world and compares the suggestions with what a local would take.
 * Search only (no vehicle paths, no film), so it is quick. Tiles come from the disk cache.
 *   npx tsx tools/check-routes.mts [name filter, e.g. paris or 0/6 for the first sixth]
 *   NETS=<dir>  keeps finished street graphs there, for work on the router alone (delete the folder after changes in src/geo)
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { deserialize, serialize } from 'node:v8';
import { BLOCK_Z, type NetBlock } from '../src/contracts';
import { Planner } from '../src/app/planner';
import { buildNets } from '../src/geo/block';
import { loadContext } from '../src/geo/context';
import { Terrain } from '../src/geo/dem';
import { Frame, keyTile, makeArea } from '../src/geo/frame';
import { Nets } from '../src/geo/nets';
import { ShapeBuilder } from '../src/geo/shapes';
import type { TileSource } from '../src/geo/tiles';
import { TransitWorld } from '../src/geo/transit';
import { DiskSource } from './disk-source';

type P = [lat: number, lon: number, name: string];
/** [id, country, from, to, what a local would suggest, minutes door to door a local would expect: at least, at most] */
const PAIRS: [string, string, P, P, RegExp, [number, number]?][] = [
  ['istanbul-galata', 'TR', [41.0054, 28.9768, 'Blue Mosque'], [41.0256, 28.9741, 'Galata Tower'], /tram T1 /, [18, 35]],
  ['istanbul-kadikoy', 'TR', [41.0172, 28.971, 'Eminonu'], [40.9903, 29.0225, 'Kadikoy'], /ferry /, [22, 50]],
  ['istanbul-taksim', 'TR', [41.037, 28.985, 'Taksim'], [41.0086, 28.9802, 'Hagia Sophia'], /funicular F1 .*tram T1|metro M2 /, [20, 40]],
  ['istanbul-dolmabahce', 'TR', [41.0391, 29.0005, 'Dolmabahce'], [41.0086, 28.9802, 'Hagia Sophia'], /tram T1 /, [18, 40]],
  ['melbourne-shrine', 'AU', [-37.8183, 144.9671, 'Flinders Street'], [-37.8305, 144.9734, 'Shrine of Remembrance'], /tram \S+ .*> Stop 19/, [10, 22]],
  ['paris-eiffel', 'FR', [48.8606, 2.3376, 'Louvre'], [48.8584, 2.2945, 'Eiffel Tower'], /metro 6 |metro 8 |metro 9 |rail C |bus (69|72) /, [20, 42]],
  ['paris-sacrecoeur', 'FR', [48.853, 2.3499, 'Notre-Dame'], [48.8867, 2.3431, 'Sacre-Coeur'], /metro (4|2|12) /, [20, 45]],
  ['paris-orsay', 'FR', [48.8738, 2.295, 'Arc de Triomphe'], [48.8606, 2.3376, 'Louvre'], /metro 1 [^|]*(Palais Royal|Louvre|Tuileries)/, [12, 28]],
  ['london-towerbridge', 'GB', [51.5194, -0.127, 'British Museum'], [51.5055, -0.0754, 'Tower Bridge'], /metro /, [22, 45]],
  ['london-tower', 'GB', [51.5014, -0.1419, 'Buckingham Palace'], [51.5081, -0.0759, 'Tower of London'], /metro (District|Circle)/, [22, 42]],
  ['london-camden', 'GB', [51.5007, -0.1246, 'Big Ben'], [51.5413, -0.1457, 'Camden Market'], /metro Northern/, [22, 45]],
  ['newyork-bridge', 'US', [40.758, -73.9855, 'Times Square'], [40.7061, -73.9969, 'Brooklyn Bridge'], /metro /, [22, 50]],
  ['newyork-met', 'US', [40.7527, -73.9772, 'Grand Central'], [40.7794, -73.9632, 'Metropolitan Museum'], /metro [456] |bus M[1-4] /, [15, 35]],
  ['newyork-battery', 'US', [40.7484, -73.9857, 'Empire State Building'], [40.7033, -74.017, 'Battery Park'], /metro (R|W|1|N) /, [20, 40]],
  ['sanfrancisco-wharf', 'US', [37.788, -122.4075, 'Union Square'], [37.808, -122.4177, "Fisherman's Wharf"], /tram |bus /, [15, 40]],
  ['sanfrancisco-goldengate', 'US', [37.808, -122.4177, "Fisherman's Wharf"], [37.8079, -122.4750, 'Golden Gate Bridge'], /bus /, [18, 60]],
  ['tokyo-tower', 'JP', [35.7148, 139.7967, 'Senso-ji'], [35.6586, 139.7454, 'Tokyo Tower'], /(metro|rail) (A|G|Al|KS-AE) /, [28, 50]],
  ['tokyo-shinjuku', 'JP', [35.6595, 139.7005, 'Shibuya Crossing'], [35.6896, 139.7006, 'Shinjuku'], /rail (JY|JA|JS)|metro F /, [10, 30]],
  ['tokyo-asakusa', 'JP', [35.6812, 139.7671, 'Tokyo Station'], [35.7148, 139.7967, 'Senso-ji'], /metro [GA] |rail .*metro / /* the Asakusa line from Nihombashi is as good */, [15, 40]],
  ['kyoto-inari', 'JP', [34.9858, 135.7588, 'Kyoto Station'], [34.9671, 135.7727, 'Fushimi Inari'], /rail /, [10, 30]],
  ['kyoto-kinkakuji', 'JP', [34.9858, 135.7588, 'Kyoto Station'], [35.0394, 135.7292, 'Kinkaku-ji'], /bus |metro /, [30, 65]],
  ['rome-colosseum', 'IT', [41.9022, 12.4539, 'Vatican'], [41.8902, 12.4922, 'Colosseum'], /metro A .*metro B|bus |tram /, [25, 50]],
  ['rome-vatican', 'IT', [41.901, 12.5015, 'Termini'], [41.9022, 12.4539, 'Vatican'], /metro A [^|]*(Ottaviano|Cipro|Lepanto)|bus (64|40)/, [18, 40]],
  ['venice-sanmarco', 'IT', [45.4384, 12.3190, 'Piazzale Roma'], [45.4340, 12.3388, 'Piazza San Marco'], /ferry /, [25, 60]],
  ['barcelona-guell', 'ES', [41.4036, 2.1744, 'Sagrada Familia'], [41.4145, 2.1527, 'Park Guell'], /bus |metro /, [18, 45]],
  ['barcelona-rambla', 'ES', [41.4036, 2.1744, 'Sagrada Familia'], [41.3809, 2.1735, 'La Rambla'], /metro (L2|L5)/, [12, 35]],
  ['berlin-alex', 'DE', [52.5163, 13.3777, 'Brandenburger Tor'], [52.5219, 13.4132, 'Alexanderplatz'], /metro U5 |rail S|bus (100|300)/, [10, 28]],
  ['vienna-schoenbrunn', 'AT', [48.2085, 16.3731, 'Stephansdom'], [48.1845, 16.3122, 'Schonbrunn'], /metro U4 /, [18, 42]],
  ['prague-castle', 'CZ', [50.0875, 14.4213, 'Old Town Square'], [50.0909, 14.4005, 'Prague Castle'], /tram |metro A /, [12, 38]],
  ['budapest-baths', 'HU', [47.5071, 19.0456, 'Parliament'], [47.5186, 19.0819, 'Szechenyi Baths'], /metro M?[12] |trolleybus /, [15, 40]],
  ['amsterdam-rijks', 'NL', [52.3791, 4.9003, 'Centraal'], [52.36, 4.8852, 'Rijksmuseum'], /tram |metro 52/, [12, 30]],
  ['lisbon-belem', 'PT', [38.7078, -9.1366, 'Praca do Comercio'], [38.6916, -9.216, 'Belem Tower'], /tram 15|rail |bus /, [20, 50]],
  ['athens-piraeus', 'GR', [37.9715, 23.7257, 'Acropolis'], [37.9429, 23.6469, 'Piraeus'], /metro [MΜ]?[13] |tram /, [25, 60]],
  ['santorini-oia', 'GR', [36.4166, 25.4324, 'Fira'], [36.4618, 25.3753, 'Oia'], /bus /, [20, 60]],
  ['stockholm-vasa', 'SE', [59.3301, 18.0586, 'T-Centralen'], [59.328, 18.0914, 'Vasa Museum'], /tram (7|7N)|bus (67|69)|ferry/, [10, 32]],
  ['moscow-vdnkh', 'RU', [55.7539, 37.6208, 'Red Square'], [55.8263, 37.6377, 'VDNKh'], /metro 6 /, [22, 45]],
  ['cairo-khan', 'EG', [30.0478, 31.2336, 'Egyptian Museum'], [30.0477, 31.2622, 'Khan el-Khalili'], /metro |walkall|taxi/, [10, 45]],
  ['cairo-pyramids', 'EG', [30.0444, 31.2357, 'Tahrir'], [29.9792, 31.1342, 'Pyramids of Giza'], /taxi/, [20, 60]],
  ['marrakesh-majorelle', 'MA', [31.6258, -7.9891, 'Jemaa el-Fnaa'], [31.6417, -8.003, 'Majorelle'], /bus |walkall|taxi/, [8, 45]],
  ['capetown-table', 'ZA', [-33.9036, 18.4205, 'V&A Waterfront'], [-33.9486, 18.4031, 'Table Mountain Cableway'], /bus |taxi/, [12, 60]],
  ['dubai-burj', 'AE', [25.2632, 55.2972, 'Dubai Creek'], [25.1972, 55.2744, 'Burj Khalifa'], /metro /, [22, 60]],
  ['bangkok-watarun', 'TH', [13.75, 100.4915, 'Grand Palace'], [13.7437, 100.4888, 'Wat Arun'], /ferry /, [12, 30]],
  ['bangkok-chatuchak', 'TH', [13.7462, 100.5347, 'Siam'], [13.7999, 100.5503, 'Chatuchak'], /metro /, [18, 40]],
  ['singapore-gardens', 'SG', [1.3048, 103.8318, 'Orchard'], [1.2816, 103.8636, 'Gardens by the Bay'], /metro /, [18, 40]],
  ['hongkong-star', 'HK', [22.2937, 114.1688, 'Star Ferry Pier'], [22.2871, 114.1575, 'Central'], /ferry /, [12, 30]],
  ['hongkong-peak', 'HK', [22.2819, 114.1582, 'Central'], [22.2711, 114.1499, 'Victoria Peak'], /funicular |bus (15|15C)/, [15, 45]],
  ['beijing-heaven', 'CN', [39.9087, 116.3975, 'Tiananmen'], [39.8822, 116.4066, 'Temple of Heaven'], /metro |bus /, [15, 42]],
  ['beijing-summer', 'CN', [39.9087, 116.3975, 'Tiananmen'], [39.9999, 116.2755, 'Summer Palace'], /metro .*metro 4|metro 4/, [40, 85]],
  ['shanghai-pudong', 'CN', [31.2304, 121.4737, "People's Square"], [31.2397, 121.4998, 'Oriental Pearl Tower'], /metro 2 /, [10, 28]],
  ['seoul-gangnam', 'KR', [37.5788, 126.977, 'Gyeongbokgung'], [37.4979, 127.0276, 'Gangnam'], /metro 3 |bus /, [30, 60]],
  ['delhi-qutub', 'IN', [28.6562, 77.241, 'Red Fort'], [28.5245, 77.1855, 'Qutub Minar'], /metro /, [35, 85]],
  ['sydney-bondi', 'AU', [-33.8568, 151.2153, 'Opera House'], [-33.8908, 151.2743, 'Bondi Beach'], /bus 333|rail T4 .*bus/, [30, 60]],
  ['sydney-manly', 'AU', [-33.8568, 151.2153, 'Opera House'], [-33.7988, 151.2855, 'Manly Beach'], /ferry /, [35, 65]],
  ['melbourne-stkilda', 'AU', [-37.818, 144.9691, 'Federation Square'], [-37.8676, 144.974, 'St Kilda Beach'], /tram (16|96|3|3a) /, [22, 50]],
  ['auckland-devonport', 'NZ', [-36.8485, 174.7622, 'Sky Tower'], [-36.8288, 174.7965, 'Devonport'], /ferry /, [20, 50]],
  ['rio-sugarloaf', 'BR', [-22.9868, -43.189, 'Copacabana'], [-22.9493, -43.1546, 'Sugarloaf'], /bus |metro /, [18, 60]], // the relations of the city buses only list streets, tools/worlddata puts the stops on them
  ['rio-maracana', 'BR', [-22.9836, -43.2045, 'Ipanema'], [-22.9121, -43.2302, 'Maracana'], /metro /, [30, 70]],
  ['buenosaires-palermo', 'AR', [-34.6083, -58.3712, 'Plaza de Mayo'], [-34.5808, -58.4206, 'Plaza Italia'], /metro D /, [18, 45]],
  ['mexico-chapultepec', 'MX', [19.4326, -99.1332, 'Zocalo'], [19.4204, -99.1819, 'Chapultepec Castle'], /metro |bus /, [20, 60]],
  // places that need more than a street: islands, summits, cable cars
  ['istanbul-camlica', 'TR', [41.0172, 28.971, 'Eminonu'], [41.0277, 29.069, 'Camlica Tower'], /metro M5 |bus 11/, [35, 75]],
  ['istanbul-buyukada', 'TR', [41.037, 28.985, 'Taksim'], [40.8745, 29.129, 'Buyukada'], /ferry /, [70, 140]],
  ['newyork-liberty', 'US', [40.758, -73.9855, 'Times Square'], [40.6892, -74.0445, 'Statue of Liberty'], /metro .*ferry SC-NY/, [50, 90]],
  ['sanfrancisco-alcatraz', 'US', [37.788, -122.4075, 'Union Square'], [37.8267, -122.423, 'Alcatraz'], /ferry /, [40, 80]],
  ['losangeles-griffith', 'US', [34.1016, -118.3269, 'Hollywood Boulevard'], [34.1184, -118.3004, 'Griffith Observatory'], /bus /, [25, 60]],
  ['venice-burano', 'IT', [45.4341, 12.3388, 'Piazza San Marco'], [45.4853, 12.4167, 'Burano'], /ferry 12/, [50, 90]],
  ['athens-lycabettus', 'GR', [37.9755, 23.7348, 'Syntagma'], [37.9819, 23.743, 'Lycabettus'], /funicular /, [15, 40]],
  ['dubrovnik-srd', 'HR', [42.641, 18.108, 'Old Town'], [42.65, 18.111, 'Srd'], /walkall .*cable car/, [12, 30]],
  ['capetown-summit', 'ZA', [-33.9036, 18.4205, 'V&A Waterfront'], [-33.9576, 18.403, 'Table Mountain summit'], /taxi .*cable car/, [25, 60]],
  ['zermatt-gornergrat', 'CH', [46.024, 7.749, 'Zermatt'], [45.9836, 7.7845, 'Gornergrat'], /rail /, [20, 55]],
  ['toronto-casaloma', 'CA', [43.6426, -79.3871, 'CN Tower'], [43.678, -79.4094, 'Casa Loma'], /metro 1 /, [22, 50]],
];
/** a door-to-door search may cost this much once the streets are there */
const SLOW = 1000;
/** milliseconds of work of this process: other programs on the machine do not count */
const busy = () => process.cpuUsage().user / 1000;

const src = new DiskSource() as unknown as TileSource, only = process.argv[2] ?? '', dir = process.env.NETS, part = /^(\d+)\/(\d+)$/.exec(only);
const read = async (u: string) => { const b = await readFile(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer; };
interface Kept { r: ReturnType<Frame['rect']>; land: Parameters<Terrain['add']>[2]; nets: NetBlock }
/** `ways`: the streets without their houses, as the search in the app gets them; `lanes` for a ride */
async function block(F: Frame, k: number, share: 'block' | 'ways' | 'lanes' = 'block'): Promise<Kept> {
  const f = dir && `${dir}/${F.a.lat0}_${F.a.lon0}_${k}${share === 'block' ? '' : `_${share}`}.v8`; if (f) try { return deserialize(await readFile(f)) as Kept; } catch { /* not kept yet */ }
  const c = await loadContext(src, F.a, k, undefined, share === 'ways' ? 'ways' : 'block', share === 'block'), [x, y] = keyTile(BLOCK_Z, k), b: Kept = { r: F.rect(BLOCK_Z, x, y), land: c.dem.land, nets: buildNets(c) }; if (f) { await mkdir(dir, { recursive: true }); await writeFile(f, serialize(b)); } return b;
}

let misses = 0, n = 0;
for (const [id, cc, A, B, want, span] of part ? PAIRS.filter((_, i) => i % +part[2] === +part[1]) : PAIRS.filter((t) => t[0].includes(only))) {
  const area = makeArea((A[1] + B[1]) / 2, (A[0] + B[0]) / 2, 0, cc, id), F = new Frame(area), nets = new Nets(F), ground = new Terrain(F), R = 14000, seen = new Set<number>(), light = new Set<number>(), warn: string[] = [], old = console.warn, t0 = performance.now(); let load = 0, loadCpu = 0; n++;
  console.warn = (...x: unknown[]) => { warn.push(x.map((y) => (y instanceof Error ? y.message : String(y))).join(' ').slice(0, 160)); };
  try {
    const transit = await new TransitWorld('public/world/transit/', read).load(area, F, { x0: -R, z0: -R, x1: R, z1: R }), needNets = async (l: { x: number; z: number; r: number }[]) => { const t = performance.now(), t2 = busy(); for (const k of new Set(l.flatMap((q) => F.tilesAround(BLOCK_Z, q.x, q.z, q.r)))) { if (seen.has(k)) continue; seen.add(k); const b = await block(F, k); ground.add(k, b.r, b.land); nets.add(b.nets); } load += performance.now() - t; loadCpu += busy() - t2; };
    const needWays = async (l: { x: number; z: number; r: number }[], into: Nets, part: number, exact = false) => { const t = performance.now(), t2 = busy(); for (const k of new Set(l.flatMap((q) => F.tilesAround(BLOCK_Z, q.x, q.z, q.r)))) if (!into.has(k, part)) { const b = await block(F, k, seen.has(k) ? 'block' : exact ? 'lanes' : 'ways'); light.add(k); into.add(b.nets, part); } load += performance.now() - t; loadCpu += busy() - t2; };
    const plan = new Planner({ frame: F, nets, transit, shapes: new ShapeBuilder(nets, ground, area), needNets, needWays }), end = async (p: P) => { const x = F.x(p[1]), z = F.z(p[0]); await needNets([{ x, z, r: 60 }]); return { x, y: ground.at(x, z), z, name: p[2] }; };
    const a = await end(A), b = await end(B), t1 = busy(), l0 = loadCpu, list = await plan.search(a, b), cpu = busy() - t1 - (loadCpu - l0), bad: string[] = [];
    const text = list.map((o) => o.legs.map((l) => (l.kind === 'walk' ? `${o.modes.length ? 'walk' : 'walkall'} ${Math.round(l.distance)}m` : `${l.mode} ${plan.line(l.line)?.ref || plan.line(l.line)?.name || ''} ${l.from.name || "''"} > ${l.to.name || "''"}${l.mode === 'taxi' ? '' : ` (${l.toIdx! - l.fromIdx!} stops, wait ${Math.round((l.wait ?? 0) / 60)})`} ${Math.round(l.duration / 60)}'`)).join(' | ') + (o.lift === undefined ? '' : ` | cable car ${o.lift}`));
    const hit = text.findIndex((t) => want.test(t)), first = list[0]; if (hit < 0) bad.push(`nothing like ${want}`); else if (hit > 2) bad.push(`the local's choice comes only as number ${hit + 1}`);
    if (hit >= 0 && span) { const m = Math.min(...list.filter((_, i) => want.test(text[i])).map((o) => o.duration)) / 60; if (m < span[0] || m > span[1]) bad.push(`takes ${m.toFixed(0)} min, expected ${span[0]}-${span[1]}`); }
    if (!first) bad.push('no option at all'); if (text.some((t) => t.includes("''"))) bad.push('stop without a name'); if (cpu > SLOW) bad.push(`slow: ${cpu.toFixed(0)} ms`); if (bad.length) misses++;
    console.log(`${id}: ${bad.length ? `!! ${bad.join('; ')}` : 'ok'}  (${light.size} blocks ${(load / 1000).toFixed(1)} s, search ${cpu.toFixed(0)} ms, all ${((performance.now() - t0) / 1000).toFixed(1)} s)\n${list.map((o, i) => `   ${Math.round(o.duration / 60)} min${i === hit ? ' *' : ''} [${o.tags.join('+')}] ${text[i]}${o.climb > 15 ? ` ^${Math.round(o.climb)} m` : ''}${o.gap ? ` ... ${Math.round(o.gap)} m short` : ''}`).join('\n')}`);
  } catch (e) { misses++; console.log(`${id}: !! ${(e as Error).stack?.slice(0, 500)}`); }
  console.warn = old; if (warn.length) console.log(`   warnings ${warn.length}: ${[...new Set(warn)].slice(0, 3).join(' / ')}`);
}
console.log(misses ? `${misses} of ${n} to look at` : `all ${n} as a local would go`);
