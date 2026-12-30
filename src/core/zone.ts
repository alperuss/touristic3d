/**
 * Clock offset from UTC in hours by country, for the light of the day at the hour the visitor chooses. The scene plays on a day in May
 * (Env), so summer time is included where it exists. Coarse on purpose: borders inside large countries follow meridians.
 */
const BY_OFFSET: [number, string][] = [
  [-11, 'AS NU UM'], [-10, 'CK PF'], [-6, 'GT BZ SV HN NI CR'], [-5, 'CO PE JM PA KY EC'], [-4, 'BO VE GY PR DO AG AI AW BB BL BQ CW DM GD GP KN LC MF MQ MS SX TT VC VG VI CU HT BS TC CL'],
  [-3, 'AR UY PY GF SR FK BM'], [-2, 'PM GS'], [-1, 'GL CV'], [0, 'IS GH CI SN ML BF GM GN GW SL LR TG MR ST SH'], [1, 'GB IE PT IM JE GG FO DZ TN NG BJ NE TD CM CF GQ GA CG AO MA EH CD'],
  [2, 'ES FR BE NL LU DE CH AT IT VA SM MC MT AD LI DK NO SJ SE PL CZ SK HU SI HR BA ME RS XK MK AL GI ZA LS SZ NA BW ZW ZM MW MZ BI RW SD SS LY'],
  [3, 'GR CY RO BG MD UA EE LV LT FI AX IL PS LB EG TR SA QA KW BH IQ YE JO SY BY KE UG TZ ET ER DJ SO KM MG YT'], [3.5, 'IR'], [4, 'AE OM AZ AM GE MU RE SC'], [4.5, 'AF'], [5, 'PK UZ TM TJ MV KZ TF'],
  [5.5, 'IN LK'], [5.75, 'NP'], [6, 'BD BT KG IO'], [6.5, 'MM CC'], [7, 'TH VN KH LA CX'], [8, 'CN HK MO TW SG MY PH BN MN'], [9, 'JP KR KP TL PW'], [10, 'PG GU MP FM'], [11, 'SB NC VU NF'], [12, 'NZ FJ TV NR MH WF KI'], [13, 'TO WS TK'],
];
const ZONE = new Map(BY_OFFSET.flatMap(([h, l]) => l.split(' ').map((c) => [c, h] as const)));
/** offset of the last step whose meridian lies west of `lon` */
const steps = (lon: number, first: number, ...s: [from: number, h: number][]) => s.reduce((h, [from, v]) => (lon >= from ? v : h), first);
const WIDE: Record<string, (lon: number, lat: number) => number> = {
  US: (x, y) => (x > 0 || x < -154.5 && y < 40 ? -10 : y > 51 && x < -129 ? -8 : y < 37 && x > -114.8 && x < -109.05 ? -7 /* Arizona keeps winter time */ : steps(x, -7, [y > 42 ? -117 : -114.05, -6], [y > 36 ? -102 : -103.3, -5], [y > 37 ? -87 : -85.4, -4])),
  CA: (x, y) => steps(x, -7, [-118.1, -6], [-101.4, -5], [-90, -4], [-68.5, -3], [y < 52.5 ? -59.5 : -55, -2.5]),
  MX: (x, y) => (x < -112 ? -7 : x > (y < 20 ? -89 : -87.9) ? -5 : x < -106.2 && y < 31 ? -7 : -6),
  BR: (x, y) => (x > -33 ? -2 : x < -69.5 ? -5 : y > -26.5 && x < -56.5 || x < -52.5 && y < -8 && y > -24 ? -4 : -3),
  RU: (x, y) => (x > 47.9 && x < 52 && y > 55 ? 3 : x < 0 ? 12 : steps(x, 2, [23, 3], [47.9, 4], [54, 5], [71, y > 60 ? 5 : 6], [75, 7], [98, 8], [110, 9], [131, 10], [141.5, 11], [155, 12])),
  AU: (x, y) => steps(x, 8, [129, 9.5], [y > -26 ? 138 : 141, 10]), ID: (x) => steps(x, 7, [114.45, 8], [126, 9]), CD: (x) => (x > 21.5 ? 2 : 1),
  ES: (x) => (x < -12 ? 1 : 2), PT: (x) => (x < -20 ? 0 : 1), EC: (x) => (x < -88 ? -6 : -5), CL: (x) => (x < -100 ? -6 : -4), MN: (x) => (x < 98 ? 7 : 8),
};
/** hours ahead of UTC; the mean solar time where the country is unknown */
export const clockOffset = (country: string | undefined, lat: number, lon: number): number => { const c = country?.toUpperCase() ?? ''; return WIDE[c]?.(lon, lat) ?? ZONE.get(c) ?? Math.round(lon / 15); };
