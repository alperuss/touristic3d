/**
 * Packs a few cities for a build that may not talk to other servers (a preview page, an exhibition kiosk, a flight without a connection):
 * `VITE_PACK=tiles npx vite build --outDir dist-pack`, then `npx tsx tools/pack-cities.mts dist-pack/tiles [city ...] --world=dist-pack/world` (`--dry` only measures).
 * One pack holds the tiles of one base tile (four blocks), compressed; index.json says where each tile is. See src/geo/pack.ts.
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { DiskSource } from './disk-source';
import { DEM_Z, demTiles } from '../src/geo/dem';
import type { Theme } from '../src/geo/tiles';
import type { PackCity, PackIndex } from '../src/geo/pack';
import { slim } from './slim-tile';

/** west, south, east, north of what may be visited; streets and houses reach one block further */
export const CITIES: PackCity[] = [
  { id: 'istanbul', country: 'TR', lon: 28.9767, lat: 41.0082, box: [28.945, 40.985, 29.045, 41.052] },
  { id: 'paris', country: 'FR', lon: 2.3364, lat: 48.8606, box: [2.284, 48.843, 2.372, 48.889] },
  { id: 'tokyo', country: 'JP', lon: 139.7671, lat: 35.6812, box: [139.74, 35.653, 139.803, 35.719] },
  { id: 'newyork', country: 'US', lon: -73.9857, lat: 40.758, box: [-74.018, 40.7, -73.962, 40.783] },
  { id: 'london', country: 'GB', lon: -0.1276, lat: 51.5072, box: [-0.182, 51.492, -0.068, 51.532] },
  { id: 'cairo', country: 'EG', lon: 31.2357, lat: 30.0444, box: [31.122, 29.968, 31.268, 30.064] },
  { id: 'rome', country: 'IT', lon: 12.483, lat: 41.8955, box: [12.451, 41.884, 12.504, 41.912] },
];
const argv = process.argv.slice(2), dry = argv.includes('--dry'), [out, ...names] = argv.filter((a) => !a.startsWith('--')), world = argv.find((a) => a.startsWith('--world='))?.slice(8);
const X = (lon: number, z: number) => Math.floor(((lon + 180) / 360) * 2 ** z), Y = (lat: number, z: number) => { const s = Math.sin((lat * Math.PI) / 180); return Math.floor((0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 2 ** z); };
const src = new DiskSource(), index: PackIndex = { version: 1, release: '', cities: [], packs: [], tiles: {} }, sum: Record<string, [number, number, number]> = {}; let total = 0;
const list = names.length ? CITIES.filter((c) => names.includes(c.id)) : CITIES;
for (const c of list) {
  const [w, s, e, n] = c.box, x0 = X(w, 14), x1 = X(e, 14), y0 = Y(n, 14), y1 = Y(s, 14), want = new Map<string, Set<string>>(), put = (pack: string, t: string) => (want.get(pack) ?? want.set(pack, new Set()).get(pack)!).add(t);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const p = `${c.id}-${x >> 1}-${y >> 1}`; put(p, `buildings/14/${x}/${y}`); put(p, `transportation/14/${x}/${y}`); put(`${c.id}-rim`, `transportation/11/${x >> 3}/${y >> 3}`); put(p, `base/13/${x >> 1}/${y >> 1}`);
    for (const [i, j] of demTiles(x, y)) put(`${c.id}-dem`, `dem/${DEM_Z}/${i}/${j}`);
  }
  for (let y = (y0 >> 2) - 1; y <= (y1 >> 2) + 1; y++) for (let x = (x0 >> 2) - 1; x <= (x1 >> 2) + 1; x++) put(`${c.id}-rim`, `base/12/${x}/${y}`); // the shores around (src/geo/context.ts)
  const fx = X(c.lon, 11), fy = Y(c.lat, 11), R = 2; for (let y = fy - R; y <= fy + R + 1; y++) for (let x = fx - R; x <= fx + R + 1; x++) { put(`${c.id}-far`, `dem/11/${x}/${y}`); if (x <= fx + R && y <= fy + R) put(`${c.id}-far`, `base/11/${x}/${y}`); }
  let city = 0; const have = new Set<string>();
  for (const [name, tiles] of want) {
    const body: Uint8Array[] = [], at: [string, number, number][] = []; let off = 0;
    for (const t of [...tiles].sort()) {
      if (have.has(t)) continue; have.add(t); const [theme, z, x, y] = t.split('/'), raw = theme === 'dem' ? await src.dem(+z, +x, +y) : await src.vector(theme as Theme, +z, +x, +y); if (!raw) { at.push([t, 0, 0]); continue; }
      const b = theme === 'dem' ? new Uint8Array(raw) : slim(new Uint8Array(raw), theme as Theme, name.endsWith('-rim') ? ['water'] /* only the shores behind the edge */ : name.endsWith('-far') ? ['land_cover', 'land_use', 'land', 'water'] : undefined), q = (sum[theme] ??= [0, 0, 0]); q[0]++; q[1] += raw.byteLength; q[2] += b.length; body.push(b); at.push([t, off, b.length]); off += b.length;
    }
    if (!at.length) continue; const all = new Uint8Array(off); let o = 0; for (const b of body) { all.set(b, o); o += b.length; }
    const gz = gzipSync(all, { level: 9 }), k = index.packs.push(`${name}.bin`) - 1; for (const [t, a, l] of at) index.tiles[t] = [k, a, l]; city += gz.length; if (!dry) { mkdirSync(out, { recursive: true }); writeFileSync(`${out}/${name}.bin`, gz); }
    console.log(name, tiles.size, 'tiles', (off / 1e6).toFixed(1), '->', (gz.length / 1e6).toFixed(2), 'MB');
  }
  index.cities.push(c); total += city; console.log('==', c.id, `${x1 - x0 + 1}x${y1 - y0 + 1} blocks`, (city / 1e6).toFixed(1), 'MB');
}
// a built copy of public/world needs only the shards around these cities
if (world) {
  const near = (w: number, s: number, e: number, n: number) => list.some((c) => w < c.lon + 0.25 && e > c.lon - 0.25 && s < c.lat + 0.2 && n > c.lat - 0.2), lonOf = (x: number, z: number) => (x / 2 ** z) * 360 - 180, latOf = (y: number, z: number) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;
  const T = JSON.parse(readFileSync(`${world}/transit/index.json`, 'utf8')) as { shards: [string, number, number, number, number][] }, keep = new Set(T.shards.filter((s) => near(s[1], s[2], s[3], s[4])).map((s) => s[0])); let n = 0;
  for (const f of readdirSync(`${world}/transit`)) if (f.endsWith('.bin') && !keep.has(f)) { rmSync(`${world}/transit/${f}`); n++; }
  for (const f of readdirSync(`${world}/places`)) { const m = /^(\d+)-(\d+)-(\d+)\.bin$/.exec(f); if (m) { const [z, x, y] = m.slice(1).map(Number); if (!near(lonOf(x, z), latOf(y + 1, z), lonOf(x + 1, z), latOf(y, z))) { rmSync(`${world}/places/${f}`); n++; } } }
  for (const f of ['cities.bin', 'cities-first.bin']) rmSync(`${world}/${f}`, { force: true }); console.log('world data:', n, 'shards of other places left out');
}
if (!dry) writeFileSync(`${out}/index.json`, JSON.stringify(index)); console.log(Object.entries(sum).map(([k, [n, a, b]]) => `${k}: ${n} tiles ${(a / 1e6).toFixed(1)} -> ${(b / 1e6).toFixed(1)} MB before gzip`).join('\n'), '\ntotal', (total / 1e6).toFixed(1), 'MB');
