/** Street surfaces per country: how pavements are laid, what kerbs look like, how the road is painted. Pure data, usable in workers. */
import { Mat } from '../../contracts';
import { yellowCentre } from '../../core/region';
import { styleFor } from '../../core/style';

/** Pavement construction, evaluated procedurally in the ground shader. */
export const enum Paving { Score /* poured concrete, scored into big squares */, Slabs /* concrete slabs, half bond */, Granite /* sawn granite flags of mixed length */, Mosaic /* hand-set small stones */, Asphalt, Interlock /* zig-zag concrete pavers */, Brick /* clay bricks, herringbone */, Tile /* small square tiles */ }
export const enum Setts { Arc /* segmental arcs */, Row, Diagonal /* small cubes laid on the diagonal */ }
export const enum CrossStyle { Zebra, Ladder, Lines, Broken /* two dashed lines */, Studs /* rows of small squares */ }

/** Extra surface ids behind the shared `Mat` values; the ground mesh carries both. */
export const enum Sx { Kerb = Mat.Count, Wall, Bank, Skirt, Under, Stair, Ballast2 }

export interface GroundLook {
  paving: Paving; slab: [number, number]; pavement: number; border: boolean /* row of larger stones along the kerb */;
  asphalt: number; setts: Setts; cobble: number;
  kerb: number; kerbW: number; kerbPaint: [number, number] | null;
  zebra: CrossStyle; signal: CrossStyle; dash: [number, number]; yellow: boolean; markW: number;
  tactile: number | null /* colour of the blister slabs at dropped kerbs */;
  soil: number; grass: number; dry: number /* 0 lush .. 1 arid */;
}
const P: Record<string, Partial<GroundLook>> = {
  FR: { paving: Paving.Asphalt, pavement: 0x8d8a86, border: true, kerbW: 0.3, tactile: 0xd8d5cc, setts: Setts.Arc },
  BE: { paving: Paving.Slabs, slab: [0.3, 0.3] }, LU: { paving: Paving.Slabs },
  NL: { paving: Paving.Slabs, slab: [0.3, 0.3], pavement: 0xa39c93, setts: Setts.Row, kerbW: 0.2, tactile: 0xd9d6cd },
  DE: { paving: Paving.Slabs, slab: [0.35, 0.35], signal: CrossStyle.Broken }, AT: { paving: Paving.Asphalt, pavement: 0x85827e, border: true }, CH: { paving: Paving.Asphalt, pavement: 0x868482, border: true, zebra: CrossStyle.Zebra },
  GB: { paving: Paving.Slabs, slab: [0.9, 0.6], pavement: 0xaaa59b, signal: CrossStyle.Studs, tactile: 0xc9a27a, kerbW: 0.15 }, IE: { paving: Paving.Slabs, slab: [0.9, 0.6], signal: CrossStyle.Studs, tactile: 0xc9a27a },
  IT: { paving: Paving.Granite, slab: [0.8, 0.45], pavement: 0x9a948b, setts: Setts.Diagonal, cobble: 0x57565a, border: true, kerbW: 0.3 },
  ES: { paving: Paving.Tile, slab: [0.2, 0.2], pavement: 0xa9a399, kerbW: 0.25, tactile: 0xb7a48f }, PT: { paving: Paving.Mosaic, slab: [0.055, 0.055], pavement: 0xcfcabd, setts: Setts.Row },
  GR: { paving: Paving.Slabs, slab: [0.4, 0.4], pavement: 0xb7b2a8, setts: Setts.Row, cobble: 0x8c877d, dry: 0.6 },
  CZ: { paving: Paving.Mosaic, slab: [0.06, 0.06], pavement: 0xa9a6a0, setts: Setts.Arc }, HU: { paving: Paving.Asphalt, pavement: 0x868380, border: true }, PL: { paving: Paving.Slabs, slab: [0.5, 0.5] },
  TR: { paving: Paving.Interlock, slab: [0.2, 0.1], pavement: 0xa39d94, border: true, tactile: 0xd9b43a, setts: Setts.Row, kerbW: 0.2, dash: [3, 4.5], dry: 0.35 },
  RU: { paving: Paving.Asphalt, pavement: 0x83817f, border: true }, UA: { paving: Paving.Tile, slab: [0.3, 0.3] },
  US: { paving: Paving.Score, slab: [1.52, 1.52], pavement: 0xb1aca2, border: false, kerbW: 0.15, zebra: CrossStyle.Ladder, signal: CrossStyle.Ladder, dash: [3.05, 9.14], markW: 0.11, tactile: 0xcfa53a }, CA: { paving: Paving.Score, slab: [1.5, 1.5], border: false, kerbW: 0.15, signal: CrossStyle.Lines, dash: [3, 6] },
  MX: { paving: Paving.Score, slab: [1.2, 1.2], border: false, dry: 0.4, tactile: 0xcfa53a }, BR: { paving: Paving.Mosaic, slab: [0.06, 0.06], pavement: 0xbdb8ac, kerbW: 0.15, dash: [3, 6] }, AR: { paving: Paving.Tile, slab: [0.2, 0.2] },
  JP: { paving: Paving.Tile, slab: [0.3, 0.3], pavement: 0xa6a29c, kerbW: 0.18, tactile: 0xe0b72c, dash: [5, 5], markW: 0.15 }, KR: { paving: Paving.Interlock, slab: [0.2, 0.1], tactile: 0xe0b72c }, CN: { paving: Paving.Tile, slab: [0.3, 0.3], tactile: 0xd9b43a, dash: [4, 6] }, TW: { paving: Paving.Tile, slab: [0.2, 0.2], tactile: 0xe0b72c },
  TH: { paving: Paving.Tile, slab: [0.3, 0.3], pavement: 0xa8a196, kerbPaint: [0xe9e6df, 0xc2473a], tactile: 0xd9b43a, dash: [3, 6] }, VN: { paving: Paving.Tile, slab: [0.3, 0.3] }, ID: { paving: Paving.Tile, slab: [0.3, 0.3], kerbPaint: [0xe9e6df, 0x2c2c2c], tactile: 0xd9b43a }, MY: { paving: Paving.Interlock, kerbPaint: null }, SG: { paving: Paving.Score, slab: [1.2, 1.2], border: false, tactile: 0xb9b4a8 },
  IN: { paving: Paving.Interlock, slab: [0.2, 0.1], pavement: 0xa79a8a, kerbPaint: [0xe6d9a8, 0x2c2c2c], tactile: 0xd9b43a, dry: 0.45 },
  EG: { paving: Paving.Tile, slab: [0.3, 0.3], pavement: 0xb0a48f, kerbPaint: [0xe6e2d8, 0x2b2b2b], dry: 0.9 }, MA: { paving: Paving.Tile, slab: [0.2, 0.2], pavement: 0xb5a48e, kerbPaint: [0xe9e6df, 0xc2473a], dry: 0.75 }, AE: { paving: Paving.Interlock, pavement: 0xb7ad9c, kerbPaint: [0xe9e6df, 0x2b2b2b], dry: 1 }, SA: { paving: Paving.Interlock, pavement: 0xb7ad9c, kerbPaint: [0xe6d27a, 0x2b2b2b], dry: 1 }, IL: { paving: Paving.Interlock, pavement: 0xb8ae9c, dry: 0.7 }, JO: { paving: Paving.Tile, pavement: 0xb8ae9c, dry: 0.9 },
  AU: { paving: Paving.Score, slab: [1.5, 1.5], border: false, signal: CrossStyle.Lines, dash: [3, 9], kerbW: 0.15, dry: 0.4 }, NZ: { paving: Paving.Score, slab: [1.5, 1.5], border: false, signal: CrossStyle.Lines, dash: [3, 7] }, ZA: { paving: Paving.Interlock, border: false, dry: 0.4 },
  NO: { paving: Paving.Asphalt, pavement: 0x858381, border: true }, SE: { paving: Paving.Slabs, slab: [0.35, 0.35] }, DK: { paving: Paving.Slabs, slab: [0.8, 0.62], pavement: 0xa8a59f }, FI: { paving: Paving.Asphalt, pavement: 0x858381, border: true },
};
export function lookFor(country: string, lat = 45, lon = NaN): GroundLook {
  const s = styleFor(country, lat, lon), dry = Math.abs(lat) > 18 && Math.abs(lat) < 34 ? 0.35 : 0;
  const base: GroundLook = {
    paving: Paving.Slabs, slab: [0.5, 0.5], pavement: s.pavement, border: true, asphalt: s.asphalt, setts: Setts.Arc, cobble: 0x6f6d6b, kerb: 0xb3aea5, kerbW: 0.22, kerbPaint: null,
    zebra: s.crossing === 'ladder' ? CrossStyle.Ladder : s.crossing === 'lines' ? CrossStyle.Lines : CrossStyle.Zebra, signal: s.crossing === 'lines' ? CrossStyle.Lines : CrossStyle.Zebra,
    dash: [3, 6], yellow: yellowCentre(country), markW: 0.13, tactile: null, soil: 0x8a7358, grass: 0x6d8547, dry,
  };
  const o = { ...base, ...P[country] }; // eslint-disable-line
  if (P[country]?.pavement !== undefined && s.pavement !== 0xa7a29a) o.pavement = s.pavement; // the shared style table wins once it is filled
  return o;
}
/** ground materials that lie a kerb height above the carriageway */
export const LIFT = 0.14;
const LOW = new Set<number>([Mat.Asphalt, Mat.Cobble, Mat.TramBed, Mat.Ballast]), PAVED = new Set<number>([Mat.Sidewalk, Mat.Plaza, Mat.Quay, Mat.Base, Mat.Playground]);
/** carriageway level: +0 */
export const isLow = (m: number) => LOW.has(m);
/** always a full kerb height up; the rest (grass, soil...) is flush with pavements and slopes down to roads without a kerb */
export const isPaved = (m: number) => PAVED.has(m);
export const isRaised = (m: number) => !LOW.has(m);

/** mean colours (sRGB) used by the baked far texture and, through uniforms, by the near shader: both levels must agree */
export function palette(l: GroundLook): number[] {
  const mix = (a: number, b: number, t: number) => { const f = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t); return (f(16) << 16) | (f(8) << 8) | f(0); };
  const d = l.dry, g = mix(l.grass, 0xa39a62, d * 0.75), o: number[] = [];
  o[Mat.Base] = mix(0xa59f94, 0xb7a88e, d); o[Mat.Asphalt] = l.asphalt; o[Mat.Sidewalk] = l.pavement; o[Mat.Cobble] = l.cobble; o[Mat.Plaza] = mix(0xb9b0a1, 0xc2b59d, d);
  o[Mat.Grass] = g; o[Mat.Wood] = mix(0x5b5f3a, 0x7d7148, d); o[Mat.Cemetery] = mix(0x7e8a5a, 0xa3976f, d); o[Mat.Sand] = 0xd9c49a; o[Mat.TramBed] = 0x7d7a76; o[Mat.Ballast] = 0x85807a;
  o[Mat.Pitch] = mix(0x5f8a45, 0x6f8a45, d); o[Mat.Quay] = 0xb0a798; o[Mat.Playground] = 0xb58a63; o[Mat.Dirt] = mix(l.soil, 0xb59a72, d); o[Mat.Rock] = mix(0x8f8a80, 0xa3917a, d); o[Mat.Farmland] = mix(0x9a9a55, 0xb3a06a, d); o[Mat.Snow] = 0xf0f4f8;
  o[Sx.Kerb] = l.kerb; o[Sx.Wall] = 0xa79c8a; o[Sx.Bank] = mix(0x7f7a5c, 0xa08c6a, d); o[Sx.Skirt] = 0x77716a; o[Sx.Under] = 0x6f6a62; o[Sx.Stair] = 0xb3aca0; o[Sx.Ballast2] = 0x85807a;
  return o;
}
