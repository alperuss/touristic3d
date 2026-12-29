/**
 * What a place looks like: every country maps to a StyleProfile (walls, roofs, storeys, shops, vehicles, trees, people), and
 * well-known districts refine it (Paris inside France, the Cyclades inside Greece, Kyoto inside Japan...).
 * Buildings, scenery, vehicles and crowds all read from here, so Lisbon does not look like Osaka.
 * Data: styles/looks.ts (regional profiles), styles/words.ts (signs per language), styles/countries.ts (who uses what).
 */
import type { AreaDef, Tree } from '../contracts';
import { COUNTRY, DISTRICTS } from './styles/countries';
import { LOOKS } from './styles/looks';
import { WORDS, type Script } from './styles/words';

export type { Script };
export interface Weighted { hex: number; w: number }
export type RoofKind = 'tile' | 'slate' | 'zinc' | 'metal' | 'shingle' | 'membrane' /* flat concrete terraces */;
/** garments that shape a silhouette; `w` = share of the crowd wearing one, everybody else dresses in everyday clothes */
export type Dress = 'thobe' | 'abaya' | 'djellaba' | 'galabeya' | 'kurta' | 'sari' | 'lungi' | 'sarong' | 'gho' | 'kimono' | 'hanbok' | 'boubou' | 'wax' /* bright printed cotton */ | 'kanzu' | 'pollera' | 'netela';
export interface StyleProfile {
  id: string;
  walls: Weighted[];                           // plaster / paint / brick colours of ordinary buildings
  material: { plaster: number; brick: number; stone: number; concrete: number; glass: number; timber: number; tile: number }; // shares
  roofs: Weighted[]; pitched: number;          // share of pitched roofs on small and medium buildings, 0..1
  floors: { house: number; street: number; centre: number }; floorHeight: number; // typical storeys when the data is silent
  shutters: number; balconies: number; awnings: number; acUnits: number; roofTanks: number; laundry: number; // 0..1
  window: 'tall' | 'wide' | 'square';
  shopWords: string[];                         // generic shop types in the local language and script, never brands
  stopWord: string; taxiWord: string; metroWord: string; // what is written on a bus stop, a taxi roof, a metro entrance
  crossing: 'zebra' | 'ladder' | 'lines'; pavement: number; asphalt: number; cobbles: number; // cobbles: share of old-town lanes that are paved with setts
  taxi: { body: number; accent: number }; bus: { body: number; accent: number }[]; // our own neutral liveries
  plate: 'eu' | 'us' | 'jp' | 'plain';
  trees: { kind: Tree; w: number }[];
  people: { skin: number[]; hair: number[]; headscarf: number; sunhat: number; bright: number };

  // --- optional refinements, all shares 0..1; missing = 0 / "use the default" ---
  /** BCP 47 tag and script of the sign words: set it as canvas `lang`/font hint (Han differs between ja, zh-CN and zh-TW) and for right-to-left layout */
  lang?: string; script?: Script;
  roofKind?: RoofKind; flatRoofs?: Weighted[]; mansard?: number;
  trim?: Weighted[];                           // window frames, shutters, cornices
  doors?: Weighted[]; shopfront?: Weighted[];  // painted joinery
  tilePattern?: Weighted[];                    // figure colours of glazed facade tiles (azulejos)
  chimneys?: number; halfTimber?: number; stepGables?: number; bayWindows?: number; narrowHouses?: number; ornament?: number; arches?: number; weathered?: number;
  ironBalconies?: number; enclosedBalconies?: number; verandas?: number; arcades?: number /* covered walk under the first floor */; outsideStairs?: number; fireEscapes?: number; waterTowers?: number; windTowers?: number;
  corrugated?: number; carvedWood?: number; exposedFrame?: number /* unfinished top floors */; exposedBeams?: number; flowerBoxes?: number;
  brickPaving?: number; mosaicPavement?: number; // streets of clinker, pavements of black and white stone
  overheadWires?: number; verticalSigns?: number; satDishes?: number; vending?: number; noren?: number;
  scooters?: number; bikes?: number;           // how many stand along the kerb
  umbrellas?: number;                          // parasols against the sun
  dress?: { kind: Dress; w: number }[];
}

const C = 0xead9bf, neutral: StyleProfile = {
  ...LOOKS.central, id: 'default',
  walls: [{ hex: C, w: 3 }, { hex: 0xe6c79c, w: 2 }, { hex: 0xd9a679, w: 1.5 }, { hex: 0xcf8a6b, w: 1 }, { hex: 0xb9c4bd, w: 1 }, { hex: 0xe9e4da, w: 3 }],
  material: { plaster: 0.66, brick: 0.12, stone: 0.1, concrete: 0.08, glass: 0.04, timber: 0, tile: 0 },
  taxi: { body: 0xf2b91d, accent: 0x1b1b1b }, bus: [{ body: 0x1f4e9e, accent: 0x1f9e9a }], people: LOOKS.usa.people, pitched: 0.6, ornament: 0.2,
  shopWords: ['CAFÉ', 'MARKET', 'BAKERY', 'PHARMACY', 'BOOKS', 'FLOWERS', 'HOTEL', 'SOUVENIRS', 'RESTAURANT', 'ICE CREAM', 'SHOES', 'BARBER'], stopWord: 'BUS', taxiWord: 'TAXI', metroWord: 'METRO', lang: 'en', script: 'latin',
};
export const DEFAULT_STYLE: StyleProfile = neutral;

const cache = new Map<string, StyleProfile>();
/**
 * Profile of a place. `lat`/`lon` let one country span climates and old towns; without `lon` only the country and its
 * latitude bands apply. The same object is returned for the same style, so it can key material caches.
 */
export function styleFor(country: string, lat = NaN, lon = NaN): StyleProfile {
  const c = COUNTRY[country]; if (!c) return DEFAULT_STYLE;
  const inside = (r: [number, number] | undefined, v: number) => !r || (v >= r[0] && v <= r[1]);
  const i = DISTRICTS.findIndex((d) => d.c === country && inside(d.lat, lat) && inside(d.lon, lon)), d = i < 0 ? undefined : DISTRICTS[i];
  const id = d ? `${country}-${d.id}-${i}` : country, hit = cache.get(id); if (hit) return hit;
  const look = LOOKS[d?.look ?? c.look], w = WORDS[d?.words ?? c.words];
  // a district with a look of its own only inherits the plate of its country, not its colours
  const own = d?.look ? (c.set?.plate ? { plate: c.set.plate } : {}) : c.set, crowd = d?.people && LOOKS[d.people];
  const s: StyleProfile = { ...look, ...own, ...d?.set, ...(crowd ? { people: crowd.people, dress: crowd.dress } : {}), id, lang: w.lang, script: w.script, shopWords: w.shop, stopWord: w.stop, taxiWord: w.taxi, metroWord: w.metro };
  cache.set(id, s); return s;
}
export const styleOf = (a: Pick<AreaDef, 'country' | 'lat0' | 'lon0'>) => styleFor(a.country, a.lat0, a.lon0);
export function pick<T extends { w: number }>(list: readonly T[], r: number): T { let s = 0; for (const i of list) s += i.w; let v = r * s; for (const i of list) if ((v -= i.w) <= 0) return i; return list[list.length - 1]; }
