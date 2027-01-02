/**
 * World search: about 165 000 towns and 450 000 sights, stations, airports and piers, from two static
 * datasets built by tools/worlddata/build_places.py out of Overture Maps (OpenStreetMap part: ODbL) and Wikidata (CC0).
 *   <base>/cities-first.bin    the fifteen hundred best known ones, a twentieth of it: the first search is answered from them while the long list is on its way
 *   <base>/cities.bin          every town, loaded on the first search
 *   <base>/places/index.json   list of quadtree shards; places/top.bin = the most famous places on Earth; places/<z>-<x>-<y>.bin
 * No DOM, no three.js: works in the page, in workers and in Node.
 */
import type { City, Lang, Place, PlaceCat } from '../contracts';
import { spelled } from '../core/names';
import { inflate, parseZpk, type TypedArray } from '../core/pack';
import { tileX, tileY } from './frame';
import { fetchFile } from './store';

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
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
/** "Saint-Jacques Kulesi 2": some translations carry a number because two things of the data had the same name. It is dropped when neither the local nor the English name has it. */
export function plain(t: string, name: string, en?: string): string {
  const m = /^(.*\S) ([2-9])$/.exec(t); if (!m || !en || en === t) return t;
  return /\p{Nd}/u.test(name + en) || new RegExp(`\\b${ROMAN[Number(m[2])]}\\b|\\b(second|third|fourth|fifth|two|three|four|five)\\b`, 'i').test(`${name} ${en}`) ? t : m[1];
}
/** Latin letters, but few visitors can say or remember the words: "Bảo tàng Nghệ thuật Điêu khắc Chăm Đà Nẵng". Sights there have their English name (stations keep the one on the sign). */
const HARD = new Set('VN HU CZ SK PL HR SI RS ME BA MK AL XK LV LT EE FI RO MT UZ TM IS ID MY KE TZ'.split(' '));
export const hard = (p: { name: string; cat?: PlaceCat; country?: string }) => !!p.cat && !HUB.has(p.cat) && HARD.has(p.country ?? '');
/** The name to show: in the visitor's language if known, the local name if they can read it, otherwise English. */
export function nameIn(p: { name: string; names?: Partial<Record<Lang, string>>; cat?: PlaceCat; country?: string }, lang: Lang): string {
  const t = p.names?.[lang]; return t !== undefined ? ('pop' in p ? t /* towns: Istanbul, Zurich */ : spelled(plain(t, p.name, p.names?.en), p.name)) : (LATIN.test(p.name) && !(p.names?.en && hard(p)) || READABLE[lang]?.test(p.name) ? p.name : p.names?.en ?? p.name);
}

/** The sights of a town for a first reading: famous ones first, a far one (the next town) a little later than one at the door. Stations, airports and ferry lines are means, not sights; fame below 10 is for the search only. */
export function sightList<T extends { cat: PlaceCat; fame: number }>(all: readonly T[], km: (p: T) => number): T[] {
  const l = all.filter((p) => !HUB.has(p.cat)), best = l.filter((p) => p.fame > 9), s = new Map<T, number>(); for (const p of l) s.set(p, p.fame - 1.5 * Math.max(0, km(p) - 3));
  return (best.length > 4 ? best : l).sort((a, b) => s.get(b)! - s.get(a)!);
}

/** Search text of a list of things: "\n<name>\t<name in tr>\t...": one line per thing, best things first. */
class Index {
  private hay: string; private start: Uint32Array;
  /** the same for a long list, without stopping the page */
  static async slowly(lines: string[], rest: () => Promise<void> | null): Promise<Index> { let hay = ''; for (let i = 0; i < lines.length; i += 3000) { hay += foldBlock('\n' + lines.slice(i, i + 3000).join('\n')); await rest(); } return new Index(lines, hay + '\n'); }
  constructor(lines: string[], hay?: string) { // the lines are still raw; one big fold is much faster than many small ones
    this.hay = hay ?? foldBlock('\n' + lines.join('\n')) + '\n';
    this.start = new Uint32Array(lines.length + 1); let p = 0;
    for (let i = 0; i < lines.length; i++) { this.start[i] = p; p = this.hay.indexOf('\n', p + 1); if (p < 0) p = this.hay.length - 1; }
    this.start[lines.length] = this.hay.length;
  }
  private line(pos: number) { let a = 0, b = this.start.length - 2; while (a < b) { const m = (a + b + 1) >> 1; if (this.start[m] <= pos) a = m; else b = m - 1; } return a; }
  /** up to `max` lines per kind of match -> quality: 4 a name equals q, 3 starts with it, 2 a word starts with it, 1 inside a word */
  find(q: string, max: number, inside = true): Map<number, number> {
    const out = new Map<number, number>(); if (!q) return out;
    const scan = (needle: string, quality: number) => {
      let n = 0;
      for (let p = this.hay.indexOf(needle); p >= 0 && n < max; p = this.hay.indexOf(needle, p + needle.length)) {
        const i = this.line(p), c = this.hay[p + needle.length], k = quality === 3 && (c === '\t' || c === '\n') ? 4 : quality, old = out.get(i);
        if (old === undefined) n++; if ((old ?? 0) < k) out.set(i, k);
      }
    };
    scan('\n' + q, 3); scan('\t' + q, 3); scan(' ' + q, 2);
    if (inside && out.size < 5 && (q.length > 2 || /[^\u0000-\u024f]/.test(q))) scan(q, 1);
    return out;
  }
  /** one typing error: a letter wrong, missing or too many. Only tried when nothing else matches. */
  fuzzy(q: string, max: number): Map<number, number> {
    const out = new Map<number, number>(); if (q.length < 5 || q.length > 60) return out; // a pasted page is no typing error, and the pattern grows with the square of its length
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
/** "muenchen" also finds "München" (folded to "munchen"), "st petersburg" Saint Petersburg, "mt fuji" Mount Fuji */
const variants = (q: string) => {
  const v = [q], add = (a: string) => { if (a.length > 2 && !v.includes(a)) v.push(a); }; add(q.replace(/([aou])e/g, '$1'));
  if (/\b(st|saint|sankt|mt)\b/.test(q)) { add(q.replace(/\bst\b/g, 'saint')); add(q.replace(/\b(st|saint)\b/g, 'sankt')); add(q.replace(/\b(saint|sankt)\b/g, 'st')); add(q.replace(/\bmt\b/g, 'mount')); }
  return v;
};
/** where a language is at home: there people know the small towns too (Kaş for a Turk, though Kazan is larger) */
const HOME: Partial<Record<Lang, string>> = { tr: 'TR CY', de: 'DE AT CH', fr: 'FR', es: 'ES', it: 'IT', ru: 'RU', ja: 'JP', zh: 'CN TW HK' };
/** what people say for a country besides its proper names, folded */
const LANDS: Record<string, string> = { US: 'usa,america,amerika,abd,birlesik devletler,etats unis,estados unidos,stati uniti,сша,америка,米国,アメリカ', GB: 'uk,great britain,britain,ingiltere', TR: 'turkey,turkiye,turkei', NL: 'holland,hollanda,pays bas', CZ: 'czech republic,cek cumhuriyeti', AE: 'uae,emirates,bae', KR: 'korea,guney kore', RU: 'russia', MM: 'burma,myanmar', CI: 'ivory coast', XK: 'kosovo', XW: 'palestine,filistin', CD: 'congo', MK: 'macedonia,makedonya' };

// ---------------------------------------------------------------------------------------- decoding
export type Reader = (url: string, off?: AbortSignal) => Promise<ArrayBuffer>;
/** long work on the page in small pieces: the picture goes on. Nothing to wait for = null */
function breather(ms = 8): () => Promise<void> | null { let t = performance.now(); return () => (performance.now() - t < ms ? null : new Promise((r) => setTimeout(() => { t = performance.now(); r(); }))); }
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

/** `towns` of the n lines are towns, the rest islands, regions and ancient sites (tools/worlddata/areas.py) */
interface CityTable { n: number; towns: number; lands: Map<string, string>; best: Map<string, number[]>; regionIds: Map<string, number[]>; name: string[]; col: Partial<Record<Lang, string[]>>; country: string[]; ci: TypedArray; region: string[]; ri: TypedArray; lon: Int32Array; lat: Int32Array; pop: Float64Array; weight: TypedArray; order: Uint32Array; index: Index; grid: Map<number, number[]>; objs: Map<number, City> }

export class PlacesWorld {
  private table?: Promise<CityTable>; /** the long list is there */ private whole = false; private brief?: Promise<CityTable>; private tiles?: Promise<{ z: number; x: number; y: number; n: number }[]>; private topJob?: Promise<Shard>;
  private shards = new Map<string, Promise<Shard>>(); private loaded = new Map<string, Shard>();
  /** `base` = URL of public/world (no trailing slash needed). `read` can be replaced in Node. */
  constructor(private base: string, private read: Reader = fetchFile) { this.base = base.replace(/\/+$/, ''); }

  /** Loads the shard list and the world's most famous places (small). search() works on what is loaded. */
  async ready(): Promise<void> { await Promise.all([this.list(), this.top()]); }
  /** downloads the town list ahead of the first keystroke */
  async preloadCities(): Promise<void> { const off = this.table ? null : (this.early = new AbortController()); await this.short().catch(() => {}); if (off?.signal.aborted && !this.table) throw new Error('yielded'); void this.top().catch(() => {}); await this.cityTable(off?.signal); this.early = null; }
  private early: AbortController | null = null;
  /** a city is being opened: three megabytes that nobody has asked for yet must not share the line with it */
  yield(): void { this.early?.abort(); this.early = null; }

  // --- towns ---
  /** the best known towns (tools/worlddata/first_cities.py) */
  private short(): Promise<CityTable> { return (this.brief ??= this.read(`${this.base}/cities-first.bin`).then((b) => this.decodeCities(b)).catch((e) => { this.brief = undefined; throw e; })); }
  private cityTable(ahead?: AbortSignal): Promise<CityTable> {
    if (!ahead) this.early = null; /* somebody waits for it now */ return (this.table ??= (async () => {
      const t = await this.decodeCities(await (ahead ? Promise.race([this.read(`${this.base}/cities.bin`, ahead), new Promise<never>((_, no) => ahead.addEventListener('abort', () => no(new Error('yielded')), { once: true }))]) : this.read(`${this.base}/cities.bin`))); this.whole = true; return t;
    })().catch((e) => { this.table = undefined; throw e; }));
  }
  private async decodeCities(b: ArrayBuffer): Promise<CityTable> {
      const rest = breather(), { meta, a } = parseZpk<{ n: number; areas?: number; countries: string[] }>(await inflate(b)), n = meta.n, towns = n - (meta.areas ?? 0), name = text(a.name); await rest();
      const col: Partial<Record<Lang, string[]>> = {}; for (const l of LANGS) if (a[`n_${l}`]) { col[l] = text(a[`n_${l}`]); await rest(); } const alt = text(a.alt); await rest();
      const lon = deltas(a.lon, n), lat = deltas(a.lat, n), pop = varints(a.pop, n), known = (i: number) => a.weight[i] / 2.3 + 12 * Math.log10(1 + pop[i]) /* of a country people mean New York and Istanbul rather than its capital */, order = new Uint32Array(n).map((_, i) => i), grid = new Map<number, number[]>(); await rest();
      { const w = Array.from({ length: 256 }, () => [] as number[]); for (let i = 0; i < n; i++) w[a.weight[i]].push(i); let k = 0; for (let v = 255; v >= 0; v--) for (const i of w[v]) order[k++] = i; } await rest(); // best first; 256 weights need no comparing
      for (let i = 0; i < towns; i++) { if (pop[i] !== 1) /* a quarter: who stands in Manhattan is in New York */ { const k = cellOf(lon[i] / 1e4, lat[i] / 1e4), g = grid.get(k); if (g) g.push(i); else grid.set(k, [i]); } if (!(i & 4095)) await rest(); }
      const lines = new Array<string>(n), region = text(a.regions), regionEn = text(a.regions_en), regionIds = new Map<string, number[]>(), best = new Map<string, number[]>(); for (let k = 0; k < n; k++) { const i = order[k]; lines[k] = line(name[i], col, i, alt[i]); if (!(k & 2047)) await rest(); }
      for (let k = 0; k < region.length; k++) { for (const v of new Set([fold(region[k]), fold(regionEn[k])])) if (v) { const l = regionIds.get(v); if (l) l.push(k); else regionIds.set(v, [k]); } if (!(k & 255)) await rest(); }
      for (let q = 0; q < n; q++) { const i = order[q]; if (i < towns) for (const k of [meta.countries[a.country[i]], String(a.region[i])]) { const l = best.get(k); if (!l) best.set(k, [i]); else if (l.length < 12) l.push(i); } if (!(q & 4095)) await rest(); }
      for (const cc of meta.countries) best.get(cc)?.sort((i, j) => known(j) - known(i));
      return { n, towns, lands: landNames(meta.countries), best, regionIds, name, col, country: meta.countries, ci: a.country, region, ri: a.region, lon, lat, pop, weight: a.weight, order, index: await Index.slowly(lines, rest), grid, objs: new Map() };
  }
  private city(t: CityTable, i: number): City {
    let c = t.objs.get(i); if (c) return c;
    c = { name: t.name[i], country: t.country[t.ci[i]], lon: t.lon[i] / 1e4, lat: t.lat[i] / 1e4, pop: t.pop[i] }; if (i >= t.towns) c.sort = 'area';
    const names = namesAt(t.col, i), r = t.region[t.ri[i]]; if (names) c.names = names; if (r && r !== c.name && r !== names?.en) c.region = r;
    t.objs.set(i, c); return c;
  }
  /**
   * What the start page offers for `q` in any language, best first: towns, islands and regions, the towns of a country or region, and the most famous sights on Earth (City.sort tells which).
   * An empty query gives the best known cities. "paris, us", "paris texas" or "eiffel tower paris" narrows by country, region or town.
   * @param soon Gets what the short list knows while the long one is still on its way: what is found by the beginning of its name or a word, no guesses
   */
  async cities(q: string, lang: Lang, limit = 8, soon?: (l: City[]) => void): Promise<City[]> {
    let said: City[] | null = null; const brief = soon && !this.whole ? this.short() : null; if (brief) { // the long list does not share the line with the short one
      const tell = async (top: Shard | null) => { const s = await brief; if (this.whole) return; const l = await this.look(s, top, q, lang, limit, true); if (!this.whole && l.length) soon!((said = l)); };
      void tell(this.loaded.get('top') ?? null).then(() => (this.loaded.has('top') ? undefined : this.top().then(tell))).catch(() => {}); await brief.then(() => new Promise((r) => setTimeout(r)), () => {});
    }
    /* who has found his town goes there: then the rest of the three megabytes is given up */ const all = (): Promise<CityTable | null> => (said ? this.cityTable((this.early ??= new AbortController()).signal).catch((e) => { if ((e as Error).message === 'yielded' || (e as Error).name === 'AbortError') return null; throw e; }) : this.cityTable());
    const [t, top] = await Promise.all([all(), Promise.race([this.top().catch(() => null), new Promise<null>((r) => setTimeout(r, 1500, null)) /* towns do not wait for the sights */])]); return !t ? said! : this.look(t, top, q, lang, limit);
  }
  private async look(t: CityTable, top: Shard | null, q: string, lang: Lang, limit: number, quick = false): Promise<City[]> {
    const f = fold(q), vs = variants(f);
    if (!f) return Array.from(t.order.filter((i) => i < t.towns).subarray(0, limit), (i) => this.city(t, i));
    type Hit = { s: number; c: City };
    const own = (mine: string, name: string, en: string | undefined, all: string[], quality: number) => { const n = [mine, fold(name), en ? fold(en) : '']; return all.some((v) => n.includes(v)) ? (all[0].length > 3 ? 26 : quality === 4 ? 32 : 14) : all.some((v) => mine.startsWith(v)) ? (quality === 4 ? 18 : 6) /* Rothenburg is also the short name of Rothenburg ob der Tauber */ : all.some((v) => n.some((x) => x.startsWith(v))) ? 0 : -10; };
    const home = HOME[lang] ?? '', wide = (i: number) => t.weight[i] * 0.674;
    const rank = (hits: Map<number, number>, all = vs, want?: (i: number) => boolean) => {
      const s: Hit[] = [];
      for (const [k, quality] of hits) {
        const i = t.order[k]; if (want && !want(i)) continue; let v = quality * 26 + wide(i);
        // the name of the place itself counts like the visitor's own: Barcelona is not only the one in Venezuela for a Turk
        if (quality >= 2) { const names = namesAt(t.col, i), o = own(fold(nameIn({ name: t.name[i], names }, lang)), t.name[i], names?.en, all, quality); v += quality === 4 && o < 0 ? (f.length < 4 ? 14 : 0) /* NYC, LA */ : o; if (o >= 14 && home.includes(t.country[t.ci[i]])) v += 20; }
        s.push({ c: this.city(t, i), s: v });
      }
      return s;
    };
    /** "Göreme" finds its open-air museum first: whoever is about to tap there wants the town, which only the long list knows */
    let vague = false; const small = (p: Place) => [p.name, ...Object.values(p.names ?? {})].some((n) => !!n && fold(n).startsWith(`${f} `)) && ((n) => distanceKm(p.lon, p.lat, n.lon, n.lat) > 15)(this.nearest(t, p.lon, p.lat));
    const sights = async (hits: Iterable<[number, number]>, all = vs, want?: (p: City, town: City) => boolean) => {
      const s: Hit[] = [];
      for (const [i, quality] of hits) { const p = top!.list[i]; if (quick && (quality < 3 || (HUB.has(p.cat) && q.trim().length !== 3))) continue; /* a town of that name may still come */ if (quick && quality < 4 && small(p)) vague = true; const v = quality * 26 + p.fame * 0.9 + (p.cat === 'airport' && quality >= 3 ? (/^[A-Z]{3}$/.test(q.trim()) ? 64 : 20) /* LHR is Heathrow, "ber" the start of Berlin */ : HUB.has(p.cat) ? -25 : 0) + (quality >= 2 ? own(fold(nameIn(p, lang)), p.name, p.names?.en, all, quality) : 0); if (quality >= 3 || all[0].length > 3) s.push({ s: v, c: { name: p.name, names: p.names, country: p.country ?? '', lon: p.lon, lat: p.lat, pop: 0, sort: p.cat } }); }
      const out = s.sort((a, b) => b.s - a.s).slice(0, limit); if (!want) return out;
      const town = out.map((h) => this.nearest(t, h.c.lon, h.c.lat)); return out.filter((h, k) => want(h.c, town[k]));
    };
    const find = (ix: Index, all: string[], max: number) => { const m = new Map<number, number>(); for (const v of all) { if (m.size > 9 && !all[0].startsWith('st ')) break; /* enough: every spelling costs a pass over all names */ for (const [k, x] of ix.find(v, max, !quick && v === all[0])) m.set(k, Math.max(x, m.get(k) ?? 0)); } return m; };
    const list = (h: Hit[]) => {
      const out: City[] = [], names: string[] = [];
      for (const { c } of h.sort((a, b) => b.s - a.s)) { const n = fold(nameIn(c, lang)); if (out.some((o, k) => o === c || (names[k] === n && (o.sort || c.sort) && distanceKm(o.lon, o.lat, c.lon, c.lat) < 60))) continue; /* Petra the region and Petra the sight */ out.push(c); names.push(n); if (out.length >= limit) break; }
      return out;
    };
    const hits = rank(find(t.index, vs, 80)); if (top) hits.push(...(await sights(find(top.index, vs, 40))));
    // the name of a country or a region leads to its best known towns
    const lead = (k: string, n: number, points: number) => { const l = (t.best.get(k) ?? []).slice(0, n), top = Math.max(...l.map(wide)); l.forEach((i, r) => hits.push({ c: this.city(t, i), s: points + top - 6 * r })); };
    const land = t.lands.get(f); if (land) lead(land, 5, 118); else if (f.length > 3 || /[^\u0000-\u024f]/.test(f)) { const seen = new Set<string>(); for (const [n, cc] of t.lands) if (n.startsWith(f) && !seen.has(cc)) { seen.add(cc); lead(cc, 2, 60); } }
    for (const r of t.regionIds.get(f) ?? []) lead(String(r), 3, 50);
    let out = list(hits);
    for (let cut = f.indexOf(' ', 2); cut > 0 && out.length < 3; cut = f.indexOf(' ', cut + 1)) { // "paris texas", "san jose costa rica"
      const want = f.slice(cut + 1), all = variants(f.slice(0, cut)), cc = t.lands.get(want) ?? (want.length === 2 ? want.toUpperCase() : ''), part = new Set<number>(), more: Hit[] = [];
      if (want.length > 2) for (const [n, ids] of t.regionIds) if (n.startsWith(want) || n.includes(' ' + want)) for (const r of ids) part.add(r);
      if (part.size || t.best.has(cc)) more.push(...rank(find(t.index, all, 400), all, (i) => t.country[t.ci[i]] === cc || part.has(t.ri[i])));
      if (top) more.push(...(await sights([...find(top.index, all, 40)].filter((e) => e[1] >= 2), all, (p, town) => p.country === cc || fold(nameIn(town, lang)) === want || fold(town.name) === want || (!!town.names?.en && fold(town.names.en) === want))));
      out = [...new Set([...out, ...list(more)])].slice(0, limit);
    }
    // the town of a sight, and the start town of an island or region in the visitor's language: Bavaria (Münih)
    const tell = (l: City[]) => l.map((c) => { if (!c.sort || (c.sort === 'area' && !c.region)) return c; const n = this.nearest(t, c.lon, c.lat); if (quick && distanceKm(c.lon, c.lat, n.lon, n.lat) > 15) return c; /* its own town is not on the short list */ return c.sort !== 'area' || n.name === c.region || n.names?.en === c.region ? { ...c, region: nameIn(n, lang) } : c; });
    if (vague && out[0]?.sort && out[0].sort !== 'area') return [];
    if (out.length || quick) return tell(out);
    if (!top && (await this.top().catch(() => null))) return this.cities(q, lang, limit); // "Times Square" typed before the sights are there: no town has that name, so wait for them
    const near = rank(t.index.fuzzy(f, 60)); if (top) near.push(...(await sights(top.index.fuzzy(f, 20)))); return tell(list(near));
  }
  /** The town a point belongs to: a big city reaches further than a village next to it. */
  async nearestCity(lon: number, lat: number): Promise<City> { return this.nearest(await this.cityTable(), lon, lat); }
  private nearest(t: CityTable, lon: number, lat: number): City {
    let best = -1, bs = Infinity;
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
/** folded name of a country in our languages -> its code */
function landNames(codes: string[]): Map<string, string> {
  const out = new Map<string, string>(); for (const cc in LANDS) for (const n of LANDS[cc].split(',')) out.set(n, cc);
  for (const l of LANGS) { let d: Intl.DisplayNames; try { d = new Intl.DisplayNames([l], { type: 'region', fallback: 'none' }); } catch { continue; } for (const cc of codes) { let n: string | undefined; try { n = d.of(cc); } catch { /* the data has codes of its own */ } if (n) { const v = fold(n); if (v && !out.has(v)) out.set(v, cc); } } }
  return out;
}
const cellOf = (lon: number, lat: number) => (Math.floor(lat) + 90) * 360 + (((Math.floor(lon) + 180) % 360) + 360) % 360;
function* cellsAround(lon: number, lat: number, r: number) { const s = Math.min(180, Math.ceil(r / Math.max(0.1, Math.cos(lat * RAD)))); for (let y = -r; y <= r; y++) for (let x = -s; x <= s; x++) if (Math.abs(lat + y) < 91) yield cellOf(lon + x, Math.max(-90, Math.min(89.9, lat + y))); }
