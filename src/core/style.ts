/**
 * What a place looks like: every country maps to a StyleProfile (walls, roofs, storeys, shops, vehicles, trees, people).
 * Buildings, scenery, vehicles and crowds all read from here, so Lisbon does not look like Osaka.
 */
import { Tree } from '../contracts';

export interface Weighted { hex: number; w: number }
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
}

export const DEFAULT_STYLE: StyleProfile = {
  id: 'default',
  walls: [{ hex: 0xead9bf, w: 3 }, { hex: 0xe6c79c, w: 2 }, { hex: 0xd9a679, w: 1.5 }, { hex: 0xcf8a6b, w: 1 }, { hex: 0xb9c4bd, w: 1 }, { hex: 0xe9e4da, w: 3 }],
  material: { plaster: 0.66, brick: 0.12, stone: 0.1, concrete: 0.08, glass: 0.04, timber: 0, tile: 0 },
  roofs: [{ hex: 0xb5573a, w: 3 }, { hex: 0xa44a32, w: 2 }, { hex: 0x6d6a66, w: 1 }], pitched: 0.6,
  floors: { house: 2, street: 4, centre: 5 }, floorHeight: 3.1,
  shutters: 0.3, balconies: 0.4, awnings: 0.5, acUnits: 0.3, roofTanks: 0.1, laundry: 0.05, window: 'tall',
  shopWords: ['CAFÉ', 'MARKET', 'BAKERY', 'PHARMACY', 'BOOKS', 'FLOWERS', 'HOTEL', 'SOUVENIRS'], stopWord: 'BUS', taxiWord: 'TAXI', metroWord: 'METRO',
  crossing: 'zebra', pavement: 0xa7a29a, asphalt: 0x4b4c4f, cobbles: 0.3,
  taxi: { body: 0xf2b91d, accent: 0x1b1b1b }, bus: [{ body: 0x1f4e9e, accent: 0x1f9e9a }], plate: 'eu',
  trees: [{ kind: Tree.Broad, w: 4 }, { kind: Tree.Linden, w: 2 }, { kind: Tree.Plane, w: 2 }],
  people: { skin: [0xf0c8a4, 0xd9a47c, 0xb97f56, 0x8a5a3a], hair: [0x2a1d16, 0x4a3222, 0x7a5533, 0x171310], headscarf: 0.05, sunhat: 0.1, bright: 0.4 },
};
/** Filled by the regional table; falls back to the default. `lat` lets one country span climates. */
export function styleFor(country: string, lat = 45): StyleProfile { void country; void lat; return DEFAULT_STYLE; }
export function pick<T extends { w: number }>(list: readonly T[], r: number): T { let s = 0; for (const i of list) s += i.w; let v = r * s; for (const i of list) if ((v -= i.w) <= 0) return i; return list[list.length - 1]; }
