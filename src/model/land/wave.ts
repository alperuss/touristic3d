/** Which tiles of the world the overview needs for a place, the ones first that the picture must not open without. Pure: the start page asks for them before the land worker has an area. */
import type { Frame } from '../../geo/frame';

/** elevation and cover around the visitor, elevation out to the horizon: one or two dozen kilometres and 150 of them per tile */
export const NEAR_Z = 10, WIDE_Z = 7;
/** level of the road tiles: a city of 15 km across, and what is farther than one looks at once */
export const STREETS_Z = 11, ROADS_Z = 10;
/** Water and parks of a city: the same tiles that its houses need for their shores, a tenth of a megabyte each, with the true banks of its rivers. A wide view takes one tile of NEAR_Z instead of twenty of these */
export const SHORE_Z = 12;
/** what the overview covers around the visitor when nobody asked for more, metres; beyond `WIDE` only main roads */
export const AROUND = 3600, WIDE = 7600, MOST = 26000;
export type TileKind = 'dem' | 'base' | 'roads';
export type WorldTile = [kind: TileKind, z: number, x: number, y: number];

const near = (f: Frame, kind: TileKind, z: number, c: { x: number; z: number; r: number }, r = c.r): WorldTile[] => {
  const [ax, ay] = f.tileAt(z, c.x - r, c.z - r), [bx, by] = f.tileAt(z, c.x + r, c.z + r), o: WorldTile[] = []; for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) if (y >= 0 && y < 2 ** z) o.push([kind, z, x, y]);
  const far = ([, , x, y]: WorldTile) => { const q = f.rect(z, x, y); return Math.hypot((q.x0 + q.x1) / 2 - c.x, (q.z0 + q.z1) / 2 - c.z); }; return o.map((t) => [t, far(t)] as const).sort((a, b) => a[1] - b[1]).slice(0, 9).map((q) => q[0]);
};
/** `first`: without its hills and its water a city would be shown as something it is not, and without any road as nothing. `then`: more roads, the hills beyond, land and sea out to the horizon */
export function tilesFor(f: Frame, c: { x: number; z: number; r: number }): { first: WorldTile[]; then: WorldTile[]; roads: number } {
  const wide = c.r > WIDE, roads = wide ? ROADS_Z : STREETS_Z, R = near(f, 'roads', roads, c), first: WorldTile[] = [...near(f, 'dem', NEAR_Z, c), ...near(f, 'dem', WIDE_Z, c, 0), ...near(f, 'base', wide ? NEAR_Z : SHORE_Z, c, wide ? Math.min(c.r, 12000) : c.r), ...R.slice(0, 1)]; return { first, then: [...R.slice(1), ...near(f, 'base', NEAR_Z, c, 0)], roads };
}
