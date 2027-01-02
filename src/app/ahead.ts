/**
 * Everything about a city that can be done before the visitor has decided: the start page hires the workers and opens the archives of the
 * map, and as soon as a suggestion is marked its first houses are fetched and built. Whoever then clicks waits for the rest only.
 */
import { BLOCK_Z, type AreaDef, type City } from '../contracts';
import { demTile } from '../geo/dem';
import { Frame, keyTile, makeArea, tileX, tileY } from '../geo/frame';
import { lastRelease, latestRelease } from '../geo/tiles';
import { makeSource, type SourceDef } from '../geo/worker';
import { AROUND, NEAR_Z, tilesFor } from '../model/land/wave';
import type { LonLat } from '../ui/api';
import { BlockPool } from '../world/blocks';

/** metres around the middle that the first picture needs */
export const VIEW = 420;
export interface Lead {
  id: string; lon: number; lat: number; /** the blocks of the first picture, the one in the middle first */ keys: number[];
  /** the town, null in open country */ city: Promise<City | null>; /** the town needs the long list of towns: ask after the picture is open */ late: boolean;
  /** `flat`: the terrain server is out of reach */ hills: Promise<{ y0: number; flat: boolean }>;
  area: Promise<{ area: AreaDef; def: SourceDef }>;
  /** its blocks are on their way */ begun: boolean;
}
const wait = <T>(ms: number, v: T) => new Promise<T>((r) => { setTimeout(r, ms, v); });

export class Ahead {
  private crew: BlockPool | null = null; private lead: Lead | null = null; private source: SourceDef | null = null; private asked = 0;
  constructor(private o: { source?: SourceDef /* fixed: a packed preview or a development cache */; /** well-known towns, at once */ known(lon: number, lat: number): City | null; town(lon: number, lat: number): Promise<City | null>; name(c: City | LonLat): string; /** keeps to these blocks, when there are no others */ only?: (key: number) => boolean }) {}
  get pool(): BlockPool { return (this.crew ??= new BlockPool()); }
  /** the map to use, known at once: last visit's or the one this page was made with */
  get map(): SourceDef { return this.o.source ?? (this.source ??= { kind: 'live', release: lastRelease() }); }
  /** a new map appears every month, and a page can stay open for days: asks for it when nobody waits. The next city takes it. */
  async news(): Promise<void> { if (this.o.source || Date.now() - this.asked < 6 * 3600e3) return; this.asked = Date.now(); try { const release = await latestRelease(); if (this.map.kind === 'live' && this.map.release !== release) { this.source = { kind: 'live', release }; this.lead = null; } } catch { this.asked = 0; } }
  /** after a failure everything is asked again */
  forget() { this.asked = 0; this.lead = null; }

  /** the start page is open and quiet */
  async warm(): Promise<void> { await this.news(); this.pool.warm(this.map); }
  /** the visitor looks at this place. `build` = no other city uses the workers */
  prime(t: City | LonLat, country?: string, build = true): Lead {
    const { lon, lat } = t, id = `${lon.toFixed(5)},${lat.toFixed(5)}`, old = this.lead; if (old?.id === id) { if (build) this.begin(old); return old; }
    const def = this.map, f = new Frame(makeArea(lon, lat)), far = (k: number) => { const [x, y] = keyTile(BLOCK_Z, k), r = f.rect(BLOCK_Z, x, y); return Math.hypot(Math.max(r.x0, 0, -r.x1), Math.max(r.z0, 0, -r.z1)); }, own = f.blockAt(0, 0);
    const keys = f.tilesAround(BLOCK_Z, 0, 0, VIEW).filter((k) => this.o.only?.(k) ?? true).sort((a, b) => (a === own ? -1 : b === own ? 1 : far(a) - far(b)));
    const known = 'pop' in t && (!t.sort || t.sort === 'area') ? t : this.o.known(lon, lat), cc = country || ('country' in t && t.country) || '', late = !!cc && !known, city = known || late ? Promise.resolve(known) : this.o.town(lon, lat).catch(() => null), hills = this.baseline(def, lon, lat); this.chart(def, f);
    const area = Promise.all([cc ? null : city, Promise.race([hills, wait(2500, { y0: 0, flat: false }) /* only a comfort for the numbers, not worth a longer wait */])]).then(([c, low]) => ({ area: makeArea(lon, lat, low.y0, cc || c?.country || '', this.o.name(t) || c?.name || ''), def: low.flat && def.kind === 'live' ? { ...def, flat: true } : def }));
    void area.then(() => { if (!this.pool.held) this.pool.warm(def, keys); }); // not before: on a slow line they would hold up the one tile that everything waits for
    const l: Lead = { id, lon, lat, keys, city, late, hills, area, begun: false }; this.lead = l; if (build) this.begin(l); return l;
  }
  /** the map of the whole city, water first */
  private chart(def: SourceDef, f: Frame) { if (def.kind === 'live' && typeof Worker !== 'undefined') void import('../model/land').then((m) => m.fetchAhead(def, tilesFor(f, { x: 0, z: 0, r: AROUND }).first)).catch(() => {}); }
  private begin(l: Lead) { if (l.begun) return; l.begun = true; void l.area.then(({ area, def }) => { if (this.lead !== l) return; this.pool.start(area, def); l.keys.forEach((k, i) => this.pool.ahead(k, -3 + i * 0.01)); /* houses and land; the streets follow when the city is really opened */ }); }
  /** the city is being opened, the last one is gone: the lead belongs to it now */
  take(l: Lead, area: AreaDef, def: SourceDef) { if (this.lead === l) this.lead = null; if (!l.begun) { l.begun = true; this.pool.start(area, def); } }
  /** without a terrain server: the same place on flat land */
  flat(t: City | LonLat, country?: string): Lead { this.lead = null; const l = this.prime(t, country, false); this.lead = null; l.hills = Promise.resolve({ y0: 0, flat: true }); l.area = l.area.then(({ area, def }) => ({ area: { ...area, y0: 0 }, def: def.kind === 'live' ? { ...def, flat: true } : def })); return l; }
  /** The sea stays at 0; inland areas are lowered so that fog and shadows work with small numbers. The tile is one that the map of the city needs anyway, of it the twenty kilometres around */
  private async baseline(def: SourceDef, lon: number, lat: number): Promise<{ y0: number; flat: boolean }> {
    try { const u = tileX(lon, NEAR_Z), v = tileY(lat, NEAR_Z), x = Math.floor(u), y = Math.floor(v), d = await demTile(makeSource(def), NEAR_Z, x, y), i = (u - x) * 256, j = (v - y) * 256; let m = Infinity; for (let b = Math.max(0, Math.floor(j - 64)); d && b < Math.min(256, j + 64); b += 2) for (let a = Math.max(0, Math.floor(i - 64)); a < Math.min(256, i + 64); a += 2) { const h = d[b * 256 + a]; if (h > -100 && h < m) m = h; } return { y0: d && m > 25 ? Math.floor(m) : 0, flat: false }; }
    catch { return { y0: 0, flat: (globalThis.navigator as Navigator | undefined)?.onLine !== false }; }
  }
}
/** how the line was with the last elevation tile, a hundred kilobytes: then the houses wait longer for the map of the city. The browser measures it, so a busy page does not count */
export function slowLine(): boolean { const l = performance.getEntriesByType?.('resource').filter((e) => /\.png$|terrarium/.test(e.name)) ?? [], e = l[l.length - 1]; return !!e && e.duration > 700; }
