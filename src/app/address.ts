/** What the address of the page may ask for. Anybody can write a link to us, so everything is looked at here; what makes no sense is ignored and the page opens as usual. */
import type { Lang } from '../contracts';
import { LANGS } from '../ui/i18n';
import { parseLink } from '../ui/trail';

export interface Address { /** #41.0055,28.9769 opens a place directly */ start?: { lat: number; lon: number; country?: string; trip?: [string, string] }; lang?: Lang; /** ?tiles=/__tiles uses the development cache instead of the public bucket */ tiles?: string }
export function readAddress(href: string): Address {
  const u = new URL(href), q = u.searchParams, at = parseLink(u.hash), cc = q.get('country')?.toUpperCase() ?? '', lang = LANGS.find(([l]) => l === q.get('lang'))?.[0];
  return { start: at ? { lat: at.lat, lon: at.lon, country: /^[A-Z]{2}$/.test(cc) ? cc : undefined, trip: at.trip } : undefined, lang, tiles: own(q.get('tiles'), u) };
}
/** only from this very server: a map from elsewhere would show somebody else's words under our name */
function own(t: string | null, u: URL): string | undefined { try { const x = t ? new URL(t, u) : null; return x && x.origin === u.origin ? x.href : undefined; } catch { return undefined; } }
