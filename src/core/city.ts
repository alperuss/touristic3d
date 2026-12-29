import type { BridgeDef, CityMeta, LandmarkDef, MosqueDef, Place, RailDef, TransitData } from '../contracts';
import { loadJson, loadZpk, type TypedArray, type Zpk } from './pack';
import { Terrain } from './terrain';

/** Everything the app knows about a city. Read-only after loading. */
export interface CityData {
  meta: CityMeta;
  tiles: Record<string, TypedArray>;
  terrain: Terrain; backdrop: Int16Array;
  walk: Zpk<{ names: string[] }>; roads: Zpk;
  bridges: BridgeDef[]; rails: RailDef[];
  transit: TransitData; places: Place[]; landmarks: LandmarkDef[]; mosques: MosqueDef[];
}

export async function loadCity(base: string, onProgress?: (fraction: number) => void): Promise<CityData> {
  const files = ['city.json', 'tiles.zpk', 'terrain.zpk', 'backdrop.zpk', 'walk.zpk', 'roads.zpk', 'structures.json', 'transit.json', 'places.json', 'landmarks.json'];
  const weight = [1, 60, 4, 2, 14, 8, 2, 8, 1, 1], total = weight.reduce((a, b) => a + b);
  const part = files.map(() => 0);
  const tick = (i: number) => (got: number, size: number) => { part[i] = size ? Math.min(1, got / size) : Math.min(0.95, got / 4e6); onProgress?.(part.reduce((s, p, k) => s + p * weight[k], 0) / total); };
  const u = (i: number) => `${base}/${files[i]}`;
  const [meta, tiles, terrain, backdrop, walk, roads, structures, transit, places, landmarks] = await Promise.all([
    loadJson<CityMeta>(u(0), tick(0)), loadZpk(u(1), tick(1)), loadZpk(u(2), tick(2)), loadZpk(u(3), tick(3)), loadZpk<{ names: string[] }>(u(4), tick(4)), loadZpk(u(5), tick(5)),
    loadJson<{ bridges: BridgeDef[]; rails: RailDef[] }>(u(6), tick(6)), loadJson<TransitData>(u(7), tick(7)), loadJson<Place[]>(u(8), tick(8)), loadJson<{ landmarks: LandmarkDef[]; mosques: MosqueDef[] }>(u(9), tick(9)),
  ]);
  onProgress?.(1);
  return { meta, tiles: tiles.a, terrain: Terrain.from(terrain.a.h as Int16Array, meta), backdrop: backdrop.a.h as Int16Array, walk, roads, ...structures, transit, places, ...landmarks };
}
