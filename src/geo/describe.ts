/**
 * One or two sentences about a sight, fetched when the visitor opens it. Nothing of this is stored in the app:
 * the facts come live from Wikidata (CC0) and the Wikipedia of the visitor's language (CC BY-SA 4.0, so source, link and
 * licence always travel with the text and must be shown next to it). Every failure is silent: the caller gets null.
 */
import type { Lang, Place } from '../contracts';

export interface Description { text: string; source: string; url: string; licence: string; licenceUrl: string; lang: Lang }
type Target = Pick<Place, 'id' | 'name' | 'names' | 'lon' | 'lat' | 'wikidata'>;

const TIMEOUT = 5000, MAX = 280, RETRY_AFTER = 60_000;
const cache = new Map<string, Promise<Description | null>>();

export function describe(place: Target, lang: Lang): Promise<Description | null> {
  const key = `${lang}|${place.wikidata ?? place.id}`, hit = cache.get(key); if (hit) return hit;
  const job = load(place, lang).catch(() => null);
  cache.set(key, job);
  if (cache.size > 400) cache.delete(cache.keys().next().value!);
  void job.then((d) => { if (!d) setTimeout(() => { if (cache.get(key) === job) cache.delete(key); }, RETRY_AFTER); });
  return job;
}

async function json<T>(url: string, lang?: Lang): Promise<T | null> {
  try {
    // Accept-Language is a safelisted header: no CORS preflight. Chinese articles are converted to simplified script by it.
    const r = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT), headers: lang === 'zh' ? { 'accept-language': 'zh-hans' } : undefined });
    return r.ok ? ((await r.json()) as T) : null;
  } catch { return null; }
}

interface Entity { descriptions?: Record<string, { value: string }>; sitelinks?: Record<string, { title: string }> }
interface Summary { type?: string; title?: string; extract?: string; description?: string; coordinates?: { lat: number; lon: number }; content_urls?: { desktop?: { page?: string } } }

async function load(p: Target, lang: Lang): Promise<Description | null> {
  const q = /^Q\d+$/.test(p.wikidata ?? '') ? p.wikidata! : undefined, langs: Lang[] = lang === 'en' ? ['en'] : [lang, 'en'];
  let e: Entity | undefined;
  if (q) {
    const u = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${q}&props=descriptions%7Csitelinks&languages=${langs.join('%7C')}&sitefilter=${langs.map((l) => `${l}wiki`).join('%7C')}&format=json&origin=*`;
    e = (await json<{ entities?: Record<string, Entity> }>(u))?.entities?.[q];
  }
  const fact = (l: Lang): Description | null => { const v = e?.descriptions?.[l]?.value; return v && v.length > 8 ? { text: v[0].toLocaleUpperCase(l) + v.slice(1), source: 'Wikidata', url: `https://www.wikidata.org/wiki/${q}`, licence: 'CC0 1.0', licenceUrl: 'https://creativecommons.org/publicdomain/zero/1.0/', lang: l } : null; };
  for (const l of langs) {
    const title = e?.sitelinks?.[`${l}wiki`]?.title;
    const d = title ? await summary(l, title) : e?.sitelinks ? null : await byName(p, l);
    if (d) return d;
    const f = fact(l); if (f) return f; // a short fact in the visitor's own language beats a paragraph in English
  }
  return null;
}

async function summary(l: Lang, title: string, near?: Target): Promise<Description | null> {
  const s = await json<Summary>(`https://${l}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/ /g, '_'))}?redirect=true`, l);
  if (!s?.extract || s.type !== 'standard') return null;
  if (near && (!s.coordinates || metres(near, s.coordinates) > 1500)) return null; // same name, other town
  const text = shorten(s.extract, l); if (text.length < 20) return null;
  return { text, source: `Wikipedia: ${s.title ?? title}${text === s.extract.trim() ? '' : ' (shortened)'}`, url: s.content_urls?.desktop?.page ?? `https://${l}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`, licence: 'CC BY-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-sa/4.0/', lang: l };
}

/** No (usable) Wikidata id: try the article with the same name, then articles about something within 300 m with a matching title. */
async function byName(p: Target, l: Lang): Promise<Description | null> {
  const names = [...new Set([p.names?.[l], p.name, p.names?.en].filter((n): n is string => !!n && n.length > 2))];
  if (!names.length) return null;
  const d = await summary(l, names[0], p); if (d) return d;
  const g = await json<{ query?: { geosearch?: { title: string; dist: number }[] } }>(`https://${l}.wikipedia.org/w/api.php?action=query&list=geosearch&gscoord=${p.lat.toFixed(5)}%7C${p.lon.toFixed(5)}&gsradius=300&gslimit=20&format=json&origin=*`);
  let best: string | undefined, score = 0.6;
  for (const c of g?.query?.geosearch ?? []) for (const n of names) { const s = alike(c.title.replace(/\s*\(.*\)$/, ''), n) - c.dist / 3000; if (s > score) { score = s; best = c.title; } }
  return best ? summary(l, best, p) : null;
}

function metres(a: { lon: number; lat: number }, b: { lon: number; lat: number }) { const k = 111320; return Math.hypot((a.lon - b.lon) * k * Math.cos((a.lat * Math.PI) / 180), (a.lat - b.lat) * k); }
/** Dice coefficient of character pairs */
export function alike(a: string, b: string): number {
  const f = (s: string) => { const t = s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), m = new Map<string, number>(); for (let i = 0; i < t.length - 1; i++) m.set(t.slice(i, i + 2), (m.get(t.slice(i, i + 2)) ?? 0) + 1); return { m, n: Math.max(0, t.length - 1) }; };
  const x = f(a), y = f(b); let c = 0; for (const [k, v] of x.m) c += Math.min(v, y.m.get(k) ?? 0);
  return x.n + y.n ? (2 * c) / (x.n + y.n) : 0;
}

/** Whole sentences up to `max` characters; pronunciation brackets go first. */
export function shorten(s: string, lang: string, max = MAX): string {
  let t = s.replace(/\s*\([^()]*(?:\[[^\]]*\]|\/[^/()]+\/|listen)[^()]*\)/g, '').replace(/\s*\(\s*[;,]*\s*\)/g, '').replace(/\s+/g, ' ').replace(/ ([,.;])/g, '$1').trim();
  if (t.length <= max) return t;
  let end = 0;
  const seg = 'Segmenter' in Intl ? [...new Intl.Segmenter(lang, { granularity: 'sentence' }).segment(t)] : t.split(/(?<=[.!?。！？؟]) ?/).map((x) => ({ segment: x }));
  for (const x of seg) { // initials and abbreviations ("St. ", "c. ", "Dr. ") do not end a sentence
    const to = end + x.segment.length; if (to > max + 1) break;
    end = to;
  }
  while (end && /(?:^|[\s(])(?:\p{L}|St|Sts|Dr|Mt|Mr|ca|bzw|Nr|Jh|hl|vgl|San|Sta|Sto|Hz|MÖ|Av|Bd|No|vs|inc|Ltd|[IVX]+)\.\s*$/u.test(t.slice(0, end))) { const cut = t.slice(0, end).trimEnd().slice(0, -1).search(/[.!?。！？؟]\s[^.!?。！？؟]*$/); end = cut > 0 ? cut + 1 : 0; }
  t = t.slice(0, end > 40 ? end : max - 1).trim();
  return end > 40 ? t : t.replace(/[\s,;:、，]+\S*$/, '') + '…';
}
