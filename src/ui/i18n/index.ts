import { getOffTr, walkToTr } from './suffix';
import type { Lang, Mode } from '../../contracts';
import type { Dict, Plural, PluralKey, TextKey } from './types';
export type { Dict, Plural, PluralKey, TextKey } from './types';

/** Every language is a file of its own, and only the one in use is loaded. index.html asks for it ahead (see `texts` in vite.config.ts). */
const FILES: Record<Lang, () => Promise<Dict>> = {
  tr: () => import('./tr').then((m) => m.tr), en: () => import('./en').then((m) => m.en), de: () => import('./de').then((m) => m.de), fr: () => import('./fr').then((m) => m.fr), es: () => import('./es').then((m) => m.es),
  it: () => import('./it').then((m) => m.it), ru: () => import('./ru').then((m) => m.ru), ar: () => import('./ar').then((m) => m.ar), ja: () => import('./ja').then((m) => m.ja), zh: () => import('./zh').then((m) => m.zh),
};
const dicts: Partial<Record<Lang, Dict>> = {};
/** has to be done before the first I18n of that language */
export async function loadLang(l: Lang): Promise<void> { dicts[l] ??= await FILES[l](); }
export const dict = (l: Lang): Dict => { const d = dicts[l]; if (!d) throw new Error(`texts not loaded: ${l}`); return d; };
/** own name of each language, in menu order */
export const LANGS: [Lang, string][] = [['tr', 'Türkçe'], ['en', 'English'], ['de', 'Deutsch'], ['fr', 'Français'], ['es', 'Español'], ['it', 'Italiano'], ['ru', 'Русский'], ['ar', 'العربية'], ['ja', '日本語'], ['zh', '简体中文']];
/** Latin digits in Arabic too: line numbers, clocks and street signs then look the same everywhere in the app. */
export const LOCALE: Record<Lang, string> = { tr: 'tr', en: 'en-GB', de: 'de', fr: 'fr', es: 'es', it: 'it', ru: 'ru', ar: 'ar-u-nu-latn', ja: 'ja', zh: 'zh-Hans' };
export const isRtl = (l: Lang) => l === 'ar';

export function detectLang(): Lang {
  for (const c of navigator.languages ?? [navigator.language]) { const l = c.slice(0, 2).toLowerCase() as Lang; if (l in FILES) return l; }
  return 'en';
}

export type Params = Record<string, string | number>;
const fill = (s: string, p?: Params) => (p ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in p ? String(p[k]) : m)) : s);

/** what people call the place where one gets in: a stop in the street, a station of the metro, one of the railway, a pier */
export type Halt = 'stop' | 'station' | 'rail' | 'pier';
export const haltOf = (m: Mode | undefined): Halt => (m === 'ferry' ? 'pier' : m === 'rail' ? 'rail' : m === 'metro' || m === 'monorail' || m === 'funicular' ? 'station' : 'stop');
export const GO: Record<Halt, TextKey> = { stop: 'goStop', station: 'goStation', rail: 'goStation', pier: 'goPier' };
const WALK: Record<Halt, TextKey> = { stop: 'fWalkStop', station: 'fWalkStation', rail: 'fWalkRail', pier: 'fWalkPier' };
/** names that say already what they are */
const STATION = /(^|[\s-])(station|stop|pier|terminal|gare|bahnhof|hauptbahnhof|hbf|stazione|estaci[oó]n|iskelesi|durağı|istasyonu|вокзал|станция)($|[\s)-])|bahnhof$|[駅站]$|^محطة/iu;

/** Text and number formatting of one language. */
export class I18n {
  readonly locale: string; readonly rtl: boolean;
  private readonly d: Dict; private rules?: Intl.PluralRules; private region?: Intl.DisplayNames | null; // made when first needed: together they cost 20 ms
  private readonly nf = new Map<string, Intl.NumberFormat>();
  constructor(readonly lang: Lang) {
    this.d = dict(lang); this.locale = LOCALE[lang]; this.rtl = isRtl(lang);
  }
  t = (k: TextKey, p?: Params): string => fill(this.d[k], p);
  /** walk to a stop or a place; `turkish`: the name is spelled the Turkish way, so its case ending is known */
  /** the same with the distance: "Walk 370 m to the Karaköy stop" */
  walkFor(d: string, n: string, halt: Halt | null, turkish: boolean): string { return !n ? `${this.t(halt ? GO[halt] : 'mWalk')}, ${d}` : this.lang === 'tr' ? walkToTr(n, halt, turkish, d) : this.t(halt && !STATION.test(n) ? WALK[halt] : 'fWalk', { d, n }); }
  /** `n` empty: the name cannot be read by this visitor */
  getOff(n: string, halt: Halt = 'stop'): string { return !n ? this.t('alightNow') : this.lang === 'tr' ? getOffTr(n, halt) : this.t('getOff', { n }); }
  /** text for a count; {n} is the count */
  n = (k: PluralKey, n: number, p?: Params): string => { const f: Plural = this.d[k]; this.rules ??= new Intl.PluralRules(this.locale); return fill(f[this.rules.select(n)] ?? f.other, { n: this.num(n), ...p }); };
  private fmt(key: string, o: Intl.NumberFormatOptions) { let f = this.nf.get(key); if (!f) this.nf.set(key, f = new Intl.NumberFormat(this.locale, o)); return f; }
  num(v: number, digits = 0) { return this.fmt(`d${digits}`, { maximumFractionDigits: digits }).format(v); }
  /** 0.58 -> 58%, %58, 58 % */
  percent(v: number) { return this.fmt('pct', { style: 'percent', maximumFractionDigits: 0 }).format(v); }
  /** walking distances: 40 m, 450 m, 1.2 km */
  dist(m: number) {
    if (m < 995) { const r = m < 20 ? Math.round(m) : m < 100 ? Math.round(m / 5) * 5 : Math.round(m / 10) * 10; return this.fmt('m', { style: 'unit', unit: 'meter', unitDisplay: 'short', maximumFractionDigits: 0 }).format(r); }
    return this.fmt('km', { style: 'unit', unit: 'kilometer', unitDisplay: 'short', maximumFractionDigits: 1 }).format(m / 1000);
  }
  metres(m: number) { return this.fmt('m', { style: 'unit', unit: 'meter', unitDisplay: 'short', maximumFractionDigits: 0 }).format(Math.round(m)); }
  minutes(sec: number) { return this.bare(this.fmt('min', { style: 'unit', unit: 'minute', unitDisplay: 'short' }).format(Math.max(1, Math.round(sec / 60)))); }
  /** Turkish signs and timetables write "15 dk", without the full stop that would fall before a comma here */
  private bare(s: string) { return this.lang === 'tr' ? s.replace(/\.$/, '') : s; }
  /** 7 min, 1 h 12 min */
  dur(sec: number) {
    const m = Math.max(1, Math.round(sec / 60)); if (m < 60) return this.minutes(sec);
    const h = this.bare(this.fmt('h', { style: 'unit', unit: 'hour', unitDisplay: 'short' }).format(Math.floor(m / 60))); return m % 60 ? `${h} ${this.minutes((m % 60) * 60)}` : h;
  }
  /** elapsed time on the player: 4:07, 1:02:33 */
  clock(sec: number) { const s = Math.max(0, Math.floor(sec)), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`; }
  hour(h: number) { const m = Math.round(((h % 24) + 24) % 24 * 60) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; }
  /** The map data have codes of their own (XW, XG, XU ...) for areas that several states claim: the interface names none rather than "XW". */
  country(code: string) { if (!code || (/^X[A-Z]$/.test(code) && code !== 'XK')) return ''; if (this.region === undefined) try { this.region = new Intl.DisplayNames([this.locale], { type: 'region' }); } catch { this.region = null; /* very old browser: codes are shown */ } try { return this.region?.of(code) ?? code; } catch { return code; } }
  coords(lat: number, lon: number) { const half = (v: number, k: TextKey) => `\u2066${this.num(Math.abs(v), 2)}° ${this.t(k)}\u2069`; /* isolated, or Arabic letters swap the numbers */ return `${half(lat, lat < 0 ? 'south' : 'north')}  ${half(lon, lon < 0 ? 'west' : 'east')}`; }
}

/** Lower case, no accents, Turkish dotless i and friends flattened: "Sultanahmet Camii" == "sultanahmet camıı". */
const SPECIAL: Record<string, string> = { ı: 'i', ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', þ: 'th', ł: 'l', ħ: 'h', ŋ: 'n', ё: 'е', й: 'и', أ: 'ا', إ: 'ا', آ: 'ا', ة: 'ه', ى: 'ي' };
export function fold(s: string) { return s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f\u064b-\u065f\u0640]/g, '').replace(/[ıßæœøđðþłħŋёйأإآةى]/g, (c) => SPECIAL[c]).replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }
/** 0 = no match; whole name 4 > start of name 3 > start of a word 2 > inside 1. Several query words must all match. */
export function matchName(foldedQuery: string, ...names: (string | undefined)[]): number {
  let best = 0;
  for (const n of names) {
    if (!n) continue; const f = fold(n); if (f === foldedQuery) return 4;
    if (f.startsWith(foldedQuery)) { best = Math.max(best, 3); continue; }
    const words = foldedQuery.split(' '); let s = 2;
    for (const w of words) { const i = f.indexOf(w); if (i < 0) { s = 0; break; } if (i > 0 && f[i - 1] !== ' ' && !f.includes(` ${w}`)) s = 1; }
    best = Math.max(best, s);
  }
  return best;
}
