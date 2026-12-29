import { driveLeft } from '../../core/region';

/** Street furniture habits per country. Shapes and colours are generic: no operator, brand or city marks. */
export type Family = 'eu' | 'uk' | 'us' | 'jp' | 'asia' | 'mideast' | 'latin';
const F: [Family, string][] = [
  ['us', 'US CA PR AU NZ'], ['uk', 'GB IE MT CY HK'], ['jp', 'JP KR TW'], ['asia', 'CN TH VN ID MY PH SG IN LK NP BD KH LA MM MO MN'], ['mideast', 'TR EG MA TN DZ LY JO LB SY IQ IR SA AE QA KW OM BH YE IL PS AZ GE AM UZ KZ TM KG TJ PK AF SD'], ['latin', 'MX BR AR CL PE CO UY PY BO EC VE CR PA GT CU DO HN NI SV'],
];
export const family = (c: string): Family => F.find((f) => f[1].split(' ').includes(c))?.[0] ?? 'eu';

export interface PropStyle {
  fam: Family; country: string; left: boolean /* traffic keeps left */; redAmber: boolean /* red + amber before green */;
  iron: number; lampPole: number; signal: { body: number; pole: number; arm: boolean; flat: boolean }; hydrant: number; hydrantKind: 0 | 1 | 2; post: number; postKind: 0 | 1 | 2; // pillar, box on legs, wall-type box on a post
  flag: { v: boolean; c: number[] }; cart: 0 | 1 | 2 | 3; pole: 0 | 1; phone: number;
}
const POST: Record<string, number> = { DE: 0xf2c31a, AT: 0xf2c31a, CH: 0xf2c31a, FR: 0xf2c81e, ES: 0xf2c81e, TR: 0xf2c81e, SE: 0xf0c020, GR: 0xf0c020, FI: 0xe87722, NL: 0xe8702a, IT: 0xc4262e, PT: 0xc4262e, BE: 0xc4262e, DK: 0xc4262e, PL: 0xc4262e, NO: 0xc4262e, US: 0x24458a, CA: 0xc4262e, IE: 0x1f7a45, CN: 0x1f7a45, CZ: 0xe89a20, HU: 0xc4262e, BR: 0xf0c020, RU: 0x24559a };
/** only flags that are plain stripes; everybody else flies neutral house colours */
const TRI: Record<string, [boolean, number[]]> = {
  FR: [true, [0x24418e, 0xf4f4f0, 0xd23a3e]], IT: [true, [0x1f8a4c, 0xf4f4f0, 0xc8343c]], IE: [true, [0x1f8f5a, 0xf4f4f0, 0xf08c3a]], BE: [true, [0x1c1c1c, 0xf2cc3a, 0xd8303c]], RO: [true, [0x1f3f94, 0xf2cc30, 0xc8283c]], DE: [false, [0x1c1c1c, 0xcc2a24, 0xf0c22e]], NL: [false, [0xa8242e, 0xf4f4f0, 0x26448c]], LU: [false, [0xd8343e, 0xf4f4f0, 0x3aa4d8]],
  AT: [false, [0xc8303a, 0xf4f4f0, 0xc8303a]], HU: [false, [0xc03a44, 0xf4f4f0, 0x3f7050]], BG: [false, [0xf4f4f0, 0x1f9070, 0xcc2c24]], EE: [false, [0x3a78c0, 0x1c1c1c, 0xf4f4f0]], LT: [false, [0xf0b92e, 0x24704a, 0xb8303a]], RU: [false, [0xf4f4f0, 0x24489c, 0xc83028]], UA: [false, [0x2a62b8, 0xf4d030]], PL: [false, [0xf4f4f0, 0xcc2c40]], ID: [false, [0xcc2430, 0xf4f4f0]], MC: [false, [0xcc2430, 0xf4f4f0]], TH: [false, [0xa8283a, 0xf4f4f0, 0x2e2c4e, 0x2e2c4e, 0xf4f4f0, 0xa8283a]], CO: [false, [0xf4cc28, 0xf4cc28, 0x24408c, 0xc8283a]], PE: [true, [0xcc2430, 0xf4f4f0, 0xcc2430]],
};
export function propStyle(country: string): PropStyle {
  const fam = family(country), t = TRI[country];
  return {
    fam, country, left: driveLeft(country), redAmber: 'GB IE DE AT CH PL CZ SK HU SE NO DK FI TR RU UA RS HR SI RO EE LV LT IS IL PK HK'.split(' ').includes(country), iron: ['FR', 'TR', 'IT', 'PT', 'ES'].includes(country) ? 0x24463f : fam === 'uk' ? 0x1b1d20 : 0x26292b, lampPole: fam === 'us' ? 0x9aa0a4 : fam === 'jp' ? 0x8d9294 : country === 'NL' || fam === 'uk' ? 0x3a3f43 : 0x7f868a,
    signal: { body: fam === 'us' && country !== 'AU' && country !== 'NZ' ? 0xd9a21c : 0x1a1c1e, pole: fam === 'us' ? 0x9aa0a4 : fam === 'uk' ? 0x55595c : fam === 'jp' ? 0xb4b8b8 : 0x4a5054, arm: ['us', 'jp', 'latin', 'asia'].includes(fam) && country !== 'AU' && country !== 'NZ', flat: fam === 'jp' || country === 'CN' },
    hydrant: fam === 'us' ? (country === 'CA' || country === 'AU' ? 0xd8a81c : 0xc23a2c) : country === 'ES' || country === 'IT' || country === 'TR' ? 0xb8322a : 0xc4382c, hydrantKind: fam === 'us' || fam === 'latin' ? 0 : fam === 'uk' ? 2 : 1,
    post: POST[country] ?? (fam === 'uk' || fam === 'jp' ? 0xc4262e : fam === 'us' ? 0x24458a : 0xe8b820), postKind: fam === 'uk' || ['PT', 'JP', 'IN', 'LK'].includes(country) ? 0 : fam === 'us' ? 1 : 2,
    flag: { v: t?.[0] ?? true, c: t?.[1] ?? [0x1f9e9a, 0xf4f4f0, 0x1f4e9e] }, cart: fam === 'mideast' ? 0 : fam === 'us' || fam === 'latin' ? 1 : fam === 'jp' || fam === 'asia' ? 2 : 3, pole: fam === 'us' || fam === 'latin' || ['GB', 'IE', 'SE', 'NO', 'FI'].includes(country) ? 0 : 1, phone: 0xc2c7c9,
  };
}
