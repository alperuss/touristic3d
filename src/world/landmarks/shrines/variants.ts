import type { ShrineDef } from '../../../contracts';
import type { StyleProfile } from '../../../core/style';
import type { Ctx } from './parts';
import * as mosque from './mosque';
import * as church from './church';

type Gen = (c: Ctx) => void;
/** names a style profile may carry instead of an ISO code */
const NAMES: Record<string, string> = { turkey: 'TR', turkiye: 'TR', ottoman: 'TR', balkan: 'BA', maghreb: 'MA', morocco: 'MA', egypt: 'EG', levant: 'JO', gulf: 'AE', arabia: 'SA', iran: 'IR', persia: 'IR', centralasia: 'UZ', india: 'IN', southasia: 'IN', pakistan: 'PK', thailand: 'TH', indochina: 'TH', vietnam: 'VN', seasia: 'ID', indonesia: 'ID', malay: 'MY', japan: 'JP', china: 'CN', eastasia: 'CN', korea: 'KR', france: 'FR', paris: 'FR', italy: 'IT', rome: 'IT', spain: 'ES', iberia: 'ES', portugal: 'PT', greece: 'GR', aegean: 'GR', cyclades: 'GR', island: 'GR', britain: 'GB', uk: 'GB', england: 'GB', ireland: 'IE', germany: 'DE', central: 'DE', alpine: 'AT', austria: 'AT', netherlands: 'NL', dutch: 'NL', benelux: 'BE', nordic: 'SE', norway: 'NO', scandinavia: 'SE', slavic: 'RU', russia: 'RU', ukraine: 'UA', poland: 'PL', usa: 'US', america: 'US', northamerica: 'US', latin: 'MX', latam: 'MX', mexico: 'MX', brazil: 'BR', andes: 'PE', africa: 'NG', westafrica: 'ML', sahel: 'ML', australia: 'AU', oceania: 'AU' };
export function countryOf(style: StyleProfile, country?: string): string {
  if (country) return country.toUpperCase(); const t = style.id.toLowerCase().split(/[^a-z]+/).filter(Boolean); for (const k of [t.join(''), ...t]) { if (NAMES[k]) return NAMES[k]; if (k.length === 2) return k.toUpperCase(); } return '';
}
const has = (l: string) => { const s = new Set(l.split(' ')); return (cc: string) => s.has(cc); };
const LATIN = has('MX GT HN SV NI CR PA CO VE EC PE BO CL AR UY PY CU DO PR BR PH AO MZ CV GQ'), WOOD = has('NO SE FI IS FO GL'), CLAP = has('US CA NZ AU FJ WS TO'), SOUTH = has('IT ES PT MT VA SM AD HR SI MC'), BARO = has('AT CZ SK PL LT HU SI BY UA CH LI RO'), GOTH = has('FR GB IE BE NL LU DE DK EE LV CZ AT PL');
const OTTO = has('TR CY XK AL MK BG RO DE AT NL BE FR CH SE DK NO GB US CA AU'), BALK = has('BA RS ME HR SI AL XK MK BG GR HU'), MAGH = has('MA DZ TN LY MR ES PT EH'), MAML = has('EG SY LB JO PS IL SD IQ YE'), PERS = has('IR AF UZ TM TJ KZ KG AZ'), MUGH = has('IN PK BD NP LK MV MM'), GULF = has('SA AE QA KW BH OM DJ SO ER ET KE TZ'), MALA = has('ID MY BN SG PH TH KH VN TL'), SAHE = has('ML NE BF SN GM GN TD NG GH CI CM');
export function variantOf(def: ShrineDef, cc: string, r: () => number): Gen {
  const big = Math.min(def.sx, def.sz), f = def.name?.startsWith('!') ? def.name.slice(1) : ''; if (f) for (const m of [mosque, church] as unknown as Record<string, Gen>[]) if (m[f]) return m[f];
  switch (def.kind) {
    case 'mosque':
      if (BALK(cc) || (cc === 'TR' && big < 13 && r() < 0.35)) return big > 20 ? mosque.ottoman : r() < 0.65 ? mosque.hippedMosque : mosque.ottoman;
      if (MAGH(cc)) return mosque.maghreb; if (MAML(cc)) return mosque.mamluk; if (PERS(cc)) return mosque.persian; if (MUGH(cc)) return mosque.mughal; if (GULF(cc)) return mosque.gulf; if (MALA(cc)) return mosque.nusantara; if (SAHE(cc)) return r() < 0.75 ? mosque.sahel : mosque.gulf;
      return OTTO(cc) || !cc ? mosque.ottoman : mosque.gulf;
    case 'cathedral':
      if (LATIN(cc)) return church.colonial; if (SOUTH(cc)) return cc === 'ES' ? (r() < 0.6 ? church.gothic : church.domed) : r() < 0.6 ? church.domed : cc === 'IT' ? church.romanesque : church.baroque;
      if (cc === 'US' || cc === 'CA' || cc === 'AU') return r() < 0.6 ? church.gothic : church.domed; if (BARO(cc)) return r() < 0.5 ? church.gothic : r() < 0.6 ? church.baroque : church.domed; if (GOTH(cc)) return r() < 0.85 ? church.gothic : church.domed; return r() < 0.6 ? church.gothic : church.domed;
    case 'church': {
      const small = def.sx < 11 || def.sx * def.sz < 260;
      if (cc === 'GR' || cc === 'CY') return church.cycladic; if (LATIN(cc)) return church.colonial; if (WOOD(cc) && (small || r() < 0.5)) return church.timber; if (CLAP(cc) && def.sx < 16 && r() < 0.7) return church.timber;
      if (SOUTH(cc)) return small ? (r() < 0.5 ? church.romanesque : church.village) : r() < 0.45 ? church.baroque : church.romanesque; if (small) return church.village; if (BARO(cc)) return r() < 0.6 ? church.baroque : r() < 0.6 ? church.gothic : church.village;
      if (cc === 'DE') return r() < 0.35 ? church.romanesque : r() < 0.55 ? church.gothic : church.baroque; if (cc === 'FR') return r() < 0.6 ? church.gothic : church.romanesque; return r() < 0.75 ? church.gothic : church.romanesque;
    }
    default: return mosque.ottoman;
  }
}
