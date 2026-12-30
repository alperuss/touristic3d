import { BLOCK_Z, CELL_Z, type AreaDef } from '../contracts';

export const tileKey = (z: number, x: number, y: number) => y * 2 ** z + x;
export const keyTile = (z: number, key: number): [number, number] => [key % 2 ** z, Math.floor(key / 2 ** z)];
export const lonOfTile = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
export const latOfTile = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
export const tileX = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z;
export const tileY = (lat: number, z: number) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z;

/** column of a tile counted around the globe: what lies east of longitude 180 begins at 0 again (Fiji, Chukotka) */
export const wrapX = (x: number, z: number) => ((x % 2 ** z) + 2 ** z) % 2 ** z;

export interface Rect { x0: number; z0: number; x1: number; z1: number }

export function makeArea(lon: number, lat: number, y0 = 0, country = '', name = ''): AreaDef {
  const p = (lat * Math.PI) / 180;
  return { lon0: lon, lat0: lat, y0, country, name, kx: 111412.84 * Math.cos(p) - 93.5 * Math.cos(3 * p) + 0.118 * Math.cos(5 * p), ky: 111132.92 - 559.82 * Math.cos(2 * p) + 1.175 * Math.cos(4 * p) };
}

/** Local flat frame of an area. Good to about 1 m over 15 km. */
export class Frame {
  constructor(readonly a: AreaDef) {}
  x(lon: number) { const d = lon - this.a.lon0; return (d > 180 ? d - 360 : d < -180 ? d + 360 : d) * this.a.kx; } // the short way, also across the date line
  z(lat: number) { return -(lat - this.a.lat0) * this.a.ky; }
  lon(x: number) { return x / this.a.kx + this.a.lon0; }
  lat(z: number) { return -z / this.a.ky + this.a.lat0; }
  rect(tz: number, tx: number, ty: number): Rect { return { x0: this.x(lonOfTile(tx, tz)), x1: this.x(lonOfTile(tx + 1, tz)), z0: this.z(latOfTile(ty, tz)), z1: this.z(latOfTile(ty + 1, tz)) }; }
  tileAt(tz: number, x: number, z: number): [number, number] { return [Math.floor(tileX(this.lon(x), tz)), Math.floor(tileY(this.lat(z), tz))]; }
  blockAt(x: number, z: number) { const [tx, ty] = this.tileAt(BLOCK_Z, x, z); return tileKey(BLOCK_Z, wrapX(tx, BLOCK_Z), ty); }
  cellAt(x: number, z: number) { const [tx, ty] = this.tileAt(CELL_Z, x, z); return tileKey(CELL_Z, wrapX(tx, CELL_Z), ty); }
  /** keys of all tiles of a level touching a circle */
  tilesAround(tz: number, x: number, z: number, r: number): number[] {
    const [x0, y0] = this.tileAt(tz, x - r, z - r), [x1, y1] = this.tileAt(tz, x + r, z + r), out: number[] = [];
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const q = this.rect(tz, tx, ty), dx = Math.max(q.x0 - x, 0, x - q.x1), dz = Math.max(q.z0 - z, 0, z - q.z1);
      if (dx * dx + dz * dz <= r * r) out.push(tileKey(tz, wrapX(tx, tz), ty));
    }
    return out;
  }
}
