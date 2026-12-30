/**
 * World search: about 165 000 towns and 450 000 sights, stations, airports and piers, from two static
 * datasets built by tools/worlddata/build_places.py out of Overture Maps (OpenStreetMap part: ODbL) and Wikidata (CC0).
 *   <base>/cities.bin          every town, loaded on the first search
 *   <base>/places/index.json   list of quadtree shards; places/top.bin = the most famous places on Earth; places/<z>-<x>-<y>.bin
 * No DOM, no three.js: works in the page, in workers and in Node.
 */
import type { City, Lang, Place, PlaceCat } from '../contracts';
import { fetchBytes, inflate, parseZpk, type TypedArray } from '../core/pack';
import { tileX, tileY } from './frame';

export const LANGS: readonly Lang[] = ['tr', 'en', 'de', 'fr', 'es', 'it', 'ru', 'ar', 'ja', 'zh'];
export const CATS: readonly PlaceCat[] = ['mosque', 'church', 'temple', 'palace', 'castle', 'museum', 'tower', 'monument', 'market', 'square', 'bridge', 'park', 'viewpoint', 'beach', 'street', 'stadium', 'theatre', 'zoo', 'ruins', 'station', 'airport', 'pier', 'hotel', 'building', 'nature', 'other'];
/** start points rather than sights: near() lists them after everything else */
const HUB = new Set<PlaceCat>(['station', 'airport', 'pier']);

// ---------------------------------------------------------------------------------------- text
const SPECIAL: Record<string, string> = { ı: 'i', ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', þ: 'th', ł: 'l', ħ: 'h', ŋ: 'n', ə: 'e', 'ة': 'ه', 'ى': 'ي', 'ی': 'ي', 'ک': 'ك', 'ـ': '' };
/**
 * Folds text for matching: case, accents and the Turkish dotted/dotless I disappear (ISTANBUL = İstanbul = ıstanbul),
 * Arabic vowel signs and Hebrew points too; punctuation becomes one blank. Hangul splits into letters, so half typed syllables match.
 */
export function fold(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u0591-\u05c7\u0610-\u061a\u064b-\u065f\u0670'’‘ʻʼʿʾ`´]/g, '')
    .replace(/[ıßæœøđðþłħŋəةىیکـ]/g, (c) => SPECIAL[c]).replace(/[\s\-‐‑–—_.,;:/\\()[\]"“”„«»·・!?&+|]+/g, ' ').trim();
}
const READABLE: Partial<Record<Lang, RegExp>> = { ru: /[\u0400-\u04ff]/, ar: /[\u0600-\u06ff]/, ja: /[\u3040-\u30ff\u4e00-\u9fff]/, zh: /[\u4e00-\u9fff]/ };
const LATIN = /^[\u0000-\u024f\u1e00-\u1eff\u2000-\u206f\s]*$/;
/** The name to show: in the visitor's language if known, the local name if they can read it, otherwise English. */
export function nameIn(p: { name: string; names?: Partial<Record<Lang, string>> }, lang: Lang): string {
  return p.names?.[lang] ?? (LATIN.test(p.name) || READABLE[lang]?.test(p.name) ? p.name : p.names?.en ?? p.name);
}

/** Search text of a list of things: "\n<name>\t<name in tr>\t...": one line per thing, best things first. */
class Index {
  private hay: string; private start: Uint32Array;
  constructor(lines: string[]) { // the lines are still raw; one big fold is much faster than many small ones
    this.hay = foldBlock('\n' + lines.join('\n')) + '\n';
    this.start = new Uint32Array(lines.length + 1); let p = 0;
    for (let i = 0; i < lines.length; i++) { this.start[i] = p; p = this.hay.indexOf('\n', p + 1); if (p < 0) p = this.hay.length - 1; }
    this.start[lines.length] = this.hay.length;
  }
  private line(pos: number) { let a = 0, b = this.start.length - 2; while (a < b) { const m = (a + b + 1) >> 1; if (this.start[m] <= pos) a = m; else b = m - 1; } return a; }
  /** up to `max` lines per kind of match -> quality: 4 a name equals q, 3 starts with it, 2 a word starts with it, 1 inside a word */
  find(q: string, max: number): Map<number, number> {
    const out = new Map<number, number>(); if (!q) return out;
    const scan = (needle: string, quality: number) => {
      let n = 0;
      for (let p = this.hay.indexOf(needle); p >= 0 && n < max; p = this.hay.indexOf(needle, p + needle.length)) {
        const i = this.line(p), c = this.hay[p + needle.length], k = quality === 3 && (c === '\t' || c === '\n') ? 4 : quality, old = out.get(i);
        if (old === undefined) n++; if ((old ?? 0) < k) out.set(i, k);
      }
    };
    scan('\n' + q, 3); scan('\t' + q, 3); scan(' ' + q, 2);
    if (out.size < 5 && (q.length > 2 || /[^\u0000-\u024f]/.test(q))) scan(q, 1);
    return out;
  }
  /** one typing error: a letter wrong, missing or too many. Only tried when nothing else matches. */
  fuzzy(q: string, max: number): Map<number, number> {
    const out = new Map<number, number>(); if (q.length < 5) return out;
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), alt: string[] = [];
    for (let i = 1; i < q.length; i++) { alt.push(`${esc(q.slice(0, i))}[^\\n\\t]${esc(q.slice(i + 1))}`, `${esc(q.slice(0, i))}[^\\n\\t]${esc(q.slice(i))}`, esc(q.slice(0, i) + q.slice(i + 1))); if (i < q.length - 1 && q[i] !== q[i + 1]) alt.push(esc(q.slice(0, i) + q[i + 1] + q[i] + q.slice(i + 2))); }
    const re = new RegExp(`[\\n\\t ](?:${alt.join('|')})`, 'g');
    for (let m = re.exec(this.hay); m && out.size < max; m = re.exec(this.hay)) { const i = this.line(m.index); out.set(i, m[0][0] === ' ' ? 0.5 : 1.5); }
    return out;
  }
}
/** fold() for many lines at once, keeping \n and \t */
function foldBlock(s: string): string {
  return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u0591-\u05c7\u0610-\u061a\u064b-\u065f\u0670'’‘ʻʼʿʾ`´]/g, '')
    .replace(/[ıßæœøđðþłħŋəةىیکـ]/g, (c) => SPECIAL[c]).replace(/[ \u00a0\-‐‑–—_.,;:/\\()[\]"“”„«»·・!?&+|]+/g, ' ').replace(/ ?([\n\t]) ?/g, '$1');
}
/** "muenchen" also finds "München" (folded to "munchen") */
const variants = (q: string) => { const v = q.replace(/([aou])e/g, '$1'); return v !== q && v.length > 2 ? [q, v] : [q]; };

// ---------------------------------------------------------------------------------------- decoding
export type Reader = (url: string) => Promise<ArrayBuffer>;
const text = (a: TypedArray) => new TextDecoder().decode(a as Uint8Array).split('\n');
/** zigzag LEB128 deltas -> running sum */
function deltas(a: TypedArray, n: number): Int32Array { const o = new Int32Array(n); let p = 0, v = 0; for (let i = 0; i < n; i++) { let r = 0, s = 0, b: number; do { b = a[p++]; r += (b & 127) * 2 ** s; s += 7; } while (b & 128); v += r % 2 ? -(r + 1) / 2 : r / 2; o[i] = v; } return o; }
function varints(a: TypedArray, n: number): Float64Array { const o = new Float64Array(n); let p = 0; for (let i = 0; i < n; i++) { let r = 0, s = 0, b: number; do { b = a[p++]; r += (b & 127) * 2 ** s; s += 7; } while (b & 128); o[i] = r; } return o; }
/** Name columns: '' = same as the local name or unknown, '=' = same as English. */
function namesAt(col: Partial<Record<Lang, string[]>>, i: number): Partial<Record<Lang, string>> | undefined {
  let out: Partial<Record<Lang, string>> | undefined; const en = col.en?.[i];
  for (const l of LANGS) { const v = col[l]?.[i]; if (!v) continue; (out ??= {})[l] = v === '=' ? en! : v; }
  return out;
}
const nameCols = (a: Record<string, TypedArray>) => Object.fromEntries(LANGS.filter((l) => a[`n_${l}`]).map((l) => [l, text(a[`n_${l}`])])) as Partial<Record<Lang, string[]>>;
const line = (name: string, col: Partial<Record<Lang, string[]>>, i: number, extra?: string) => { let s = name; for (const l of LANGS) { const v = col[l]?.[i]; if (v && v !== '=') s += '\t' + v; } return extra ? s + '\t' + extra : s; };

interface Shard { list: Place[]; index: Index }
function decodePlaces(buf: ArrayBuffer): Shard {
  const { meta, a } = parseZpk<{ n: number; countries: string[] }>(buf), n = meta.n, name = text(a.name), col = nameCols(a), alt = a.alt ? text(a.alt) : undefined;
  const lon = deltas(a.lon, n), lat = deltas(a.lat, n), h = varints(a.height, n), size = varints(a.size, n), q = varints(a.wd, n), list: Place[] = new Array(n), lines: string[] = new Array(n), seen = new Set<number>();
  for (let i = 0; i < n; i++) {
    const here = `${lon[i].toString(36)}_${lat[i].toString(36)}`, id = !q[i] ? here : seen.has(q[i]) ? `Q${q[i]}_${here}` : `Q${q[i]}`; seen.add(q[i]); // a station can share the item of its sight
    const p: Place = { id, cat: CATS[a.cat[i]], name: name[i], lon: lon[i] / 1e5, lat: lat[i] / 1e5, x: 0, z: 0, fame: a.fame[i] };
    const names = namesAt(col, i); if (names) p.names = names;
    if (q[i]) p.wikidata = `Q${q[i]}`; const c = meta.countries[a.country[i]]; if (c) p.country = c; if (h[i]) p.height = h[i] / 2; if (size[i]) p.size = size[i];
    list[i] = p; lines[i] = line(name[i], col, i, alt?.[i]);
  }
  return { list, index: new Index(lines) };
}

const RAD = Math.PI / 180;
/** kilometres */
export function distanceKm(lon0: number, lat0: number, lon1: number, lat1: number): number {
  const a = Math.sin(((lat1 - lat0) * RAD) / 2) ** 2 + Math.cos(lat0 * RAD) * Math.cos(lat1 * RAD) * Math.sin(((lon1 - lon0) * RAD) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

interface CityTable { n: number; name: string[]; col: Partial<Record<Lang, string[]>>; country: string[]; ci: TypedArray; region: string[]; ri: TypedArray; lon: Int32Array; lat: Int32Array; pop: Float64Array; weight: TypedArray; order: Uint32Array; index: Index; grid: Map<number, number[]> }

export class PlacesWorld {
  private table?: Promise<CityTable>; private tiles?: Promise<{ z: number; x: number; y: number; n: number }[]>; private topJob?: Promise<Shard>;
  private shards = new Map<string, Promise<Shard>>(); private loaded = new Map<string, Shard>(); private objs = new Map<number, City>();
  /** `base` = URL of public/world (no trailing slash needed). `read` can be replaced in Node. */
  constructor(private base: string, private read: Reader = fetchBytes) { this.base = base.replace(/\/+$/, ''); }

  /** Loads the shard list and the world's most famous places (small). search() works on what is loaded. */
  async ready(): Promise<void> { await Promise.all([this.list(), this.top()]); }
  /** downloads the town list ahead of the first keystroke */
  async preloadCities(): Promise<void> { await this.cityTable(); }

  // --- towns ---
  private cityTable(): Promise<CityTable> {
    return (this.table ??= (async () => {
      const { meta, a } = parseZpk<{ n: number; countries: string[] }>(await inflate(await this.read(`${this.base}/cities.bin`))), n = meta.n, name = text(a.name), col = nameCols(a), alt = text(a.alt);
      const lon = deltas(a.lon, n), lat = deltas(a.lat, n), order = new Uint32Array(n).map((_, i) => i).sort((i, j) => a.weight[j] - a.weight[i]), grid = new Map<number, number[]>();
      for (let i = 0; i < n; i++) { const k = cellOf(lon[i] / 1e4, lat[i] / 1e4), g = grid.get(k); if (g) g.push(i); else grid.set(k, [i]); }
      const lines = Array.from(order, (i) => line(name[i], col, i, alt[i]));
      return { n, name, col, country: meta.countries, ci: a.country, region: text(a.regions), ri: a.region, lon, lat, pop: varints(a.pop, n), weight: a.weight, order, index: new Index(lines), grid };
    })().catch((e) => { this.table = undefined; throw e; }));
  }
  private city(t: CityTable, i: number): City {
    let c = this.objs.get(i); if (c) return c;
    c = { name: t.name[i], country: t.country[t.ci[i]], lon: t.lon[i] / 1e4, lat: t.lat[i] / 1e4, pop: t.pop[i] };
    const names = namesAt(t.col, i), r = t.region[t.ri[i]]; if (names) c.names = names; if (r && r !== c.name && r !== names?.en) c.region = r;
    this.objs.set(i, c); return c;
  }
  /** Towns matching `q` in any language, best first. An empty query gives the best known cities. "paris, us" or "paris texas" narrows by country or region. */
  async cities(q: string, lang: Lang, limit = 8): Promise<City[]> {
    const t = await this.cityTable(), f = fold(q);
    if (!f) return Array.from(t.order.subarray(0, limit), (i) => this.city(t, i));
    const rank = (hits: Map<number, number>, want?: string) => {
      const s: { i: number; s: number }[] = [];
      for (const [k, quality] of hits) {
        const i = t.order[k]; let v = quality * 26 + t.weight[i] * 0.62;
        if (quality >= 2) { const names = namesAt(t.col, i), mine = fold(nameIn({ name: t.name[i], names }, lang)); if (mine === f || fold(t.name[i]) === f || (names?.en && fold(names.en) === f)) v += 14; /* the name of the place itself counts like the visitor's own: Barcelona is not only the one in Venezuela for a Turk */ else if (mine.startsWith(f)) v += 6; }
        if (want) { const cc = t.country[t.ci[i]].toLowerCase(), region = fold(t.region[t.ri[i]] ?? ''); if (cc !== want && !region.startsWith(want) && !region.includes(' ' + want)) continue; }
        s.push({ i, s: v });
      }
      return s.sort((a, b) => b.s - a.s).slice(0, limit).map((e) => this.city(t, e.i));
    };
    const merged = new Map<number, number>(); for (const v of variants(f)) for (const [k, x] of t.index.find(v, 80)) merged.set(k, Math.max(x, merged.get(k) ?? 0));
    let out = rank(merged);
    const cut = f.lastIndexOf(' '); // "paris texas"
    if (cut > 1 && out.length < limit) { const want = f.slice(cut + 1), more = rank(t.index.find(f.slice(0, cut), 400), want); out = [...new Set([...out, ...more])].slice(0, limit); }
    return out.length ? out : rank(t.index.fuzzy(f, 60));
  }
  /** The town a point belongs to: a big city reaches further than a village next to it. */
  async nearestCity(lon: number, lat: number): Promise<City> {
    const t = await this.cityTable(); let best = -1, bs = Infinity;
    for (let ring = 1; ring <= 64 && best < 0; ring *= 4) for (const k of cellsAround(lon, lat, ring)) for (const i of t.grid.get(k) ?? []) {
      const d = distanceKm(lon, lat, t.lon[i] / 1e4, t.lat[i] / 1e4), s = (d + 0.3) / (2 + Math.sqrt(t.pop[i]) * 0.017) * (/[区區]$|구$/.test(t.name[i]) ? 4 : 1) /* a ward (Shibuya, Sumida): the visitor is in Tokyo */; if (s < bs) { bs = s; best = i; }
    }
    return this.city(t, Math.max(0, best));
  }

  // --- sights ---
  private list() { return (this.tiles ??= this.read(`${this.base}/places/index.json`).then(inflate).then((b) => (JSON.parse(new TextDecoder().decode(b)) as { tiles: [number, number, number, number][] }).tiles.map(([z, x, y, n]) => ({ z, x, y, n }))).catch((e) => { this.tiles = undefined; throw e; })); }
  private top() { return (this.topJob ??= this.shard('top').catch((e) => { this.topJob = undefined; throw e; })); }
  private shard(id: string): Promise<Shard> {
    let s = this.shards.get(id);
    if (!s) { s = this.read(`${this.base}/places/${id}.bin`).then(inflate).then(decodePlaces); this.shards.set(id, s); s.then((v) => this.loaded.set(id, v), () => this.shards.delete(id)); }
    return s;
  }
  /** Everything within the radius, most famous first (at most `limit` sights); then up to `limit` / 2 airports, stations and piers, nearest first (they are where trips start). */
  async near(lon: number, lat: number, radiusKm: number, limit = 400): Promise<Place[]> {
    const dLat = radiusKm / 111, dLon = dLat / Math.max(0.05, Math.cos(lat * RAD)), clampLat = (v: number) => Math.max(-85, Math.min(85, v));
    const x0 = tileX(lon - dLon, 0), x1 = tileX(lon + dLon, 0), y0 = tileY(clampLat(lat + dLat), 0), y1 = tileY(clampLat(lat - dLat), 0);
    const hit = (await this.list()).filter((t) => { const k = 2 ** t.z; return [-1, 0, 1].some((w) => t.x / k <= x1 + w && (t.x + 1) / k >= x0 + w) && t.y / k <= y1 && (t.y + 1) / k >= y0; });
    const got = await Promise.all(hit.map((t) => this.shard(`${t.z}-${t.x}-${t.y}`).catch(() => null))), out: Place[] = [];
    for (const s of got) for (const p of s?.list ?? []) if (distanceKm(lon, lat, p.lon, p.lat) <= radiusKm) out.push(p);
    const sights = out.filter((p) => !HUB.has(p.cat)).sort((a, b) => b.fame - a.fame).slice(0, limit), far = (p: Place) => distanceKm(lon, lat, p.lon, p.lat) * (p.cat === 'airport' ? 0.1 : 1);
    return sights.concat(out.filter((p) => HUB.has(p.cat)).map((p) => ({ p, d: far(p) })).sort((a, b) => a.d - b.d).slice(0, limit >> 1).map((e) => e.p));
  }
  /** Instant search in the areas loaded by near() plus the world's most famous places. Closer and more famous first. */
  search(q: string, near: { lon: number; lat: number } | null, lang: Lang, limit = 12): Place[] {
    const f = fold(q); if (!f) return [];
    const run = (fuzzy: boolean) => {
      const best = new Map<string, { p: Place; s: number }>();
      for (const sh of this.loaded.values()) for (const v of variants(f)) for (const [i, quality] of fuzzy ? sh.index.fuzzy(v, 30) : sh.index.find(v, 80)) {
        const p = sh.list[i], km = near ? distanceKm(near.lon, near.lat, p.lon, p.lat) : 0, mine = fold(nameIn(p, lang));
        const s = quality * 22 + p.fame * 0.75 - (near ? Math.min(45, 9 * Math.log2(1 + km / 4)) : 0) + (mine === f ? 12 : mine.startsWith(f) ? 5 : 0);
        const o = best.get(p.id); if (!o || o.s < s) best.set(p.id, { p, s });
      }
      return [...best.values()].sort((a, b) => b.s - a.s).slice(0, limit).map((e) => e.p);
    };
    const out = run(false); return out.length ? out : run(true);
  }
}
const cellOf = (lon: number, lat: number) => (Math.floor(lat) + 90) * 360 + (((Math.floor(lon) + 180) % 360) + 360) % 360;
function* cellsAround(lon: number, lat: number, r: number) { const s = Math.min(180, Math.ceil(r / Math.max(0.1, Math.cos(lat * RAD)))); for (let y = -r; y <= r; y++) for (let x = -s; x <= s; x++) if (Math.abs(lat + y) < 91) yield cellOf(lon + x, Math.max(-90, Math.min(89.9, lat + y))); }
