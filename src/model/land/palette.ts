/** Colours and habits of the land per country, all taken from the palette of the kit. Made on the page, sent to the worker as plain numbers. */
import { Mat } from '../../contracts';
import { yellowCentre } from '../../core/region';
import { styleFor } from '../../core/style';
import { roofTone, wallTone } from '../houses/facade';
import { blend, C, Part } from '../kit';

export interface LandLook {
  /** by Mat */ col: number[]; /** by Mat, the last one a far town: its place in `PAPER` (../kit.ts) for the view from above, 0 = none */ print: number[]; kerb: number; wall: number; bank: number; under: number; mark: number; line: number /* centre lines */;
  bed: number /* strip under tram rails */; rail: number; sleeper: number; step: number; deck: number; pier: number; stone: number; steel: number; cable: number; handrail: number;
  dash: [number, number]; lines: [boolean, boolean] /* crossings, those with a signal: two lines instead of stripes */; old: boolean /* short river bridges are mostly masonry arches */;
  far: { town: number; land: number; grass: number; wood: number; crop: number; bare: number; rock: number; snow: number; sand: number; water: number }; roofs: number[]; walls: number[]; tall: number /* metres of an ordinary house in the far town */; lat: number; country: string;
}
/** which colour of the printed map a material takes when it is seen from above (Part in ../kit.ts); 0 = it keeps its own */
const PRINT: number[] = []; PRINT[Mat.Base] = PRINT[Mat.Sidewalk] = PRINT[Mat.Quay] = PRINT[Mat.Playground] = Part.Lot; PRINT[Mat.Plaza] = Part.Square; PRINT[Mat.Asphalt] = PRINT[Mat.Cobble] = PRINT[Mat.TramBed] = Part.Street; PRINT[Mat.Grass] = PRINT[Mat.Pitch] = PRINT[Mat.Cemetery] = Part.Lawn; PRINT[Mat.Wood] = Part.Wood; PRINT[Mat.Ballast] = PRINT[Mat.Rock] /* gravel */ = Part.Track; PRINT[Mat.Farmland] = PRINT[Mat.Dirt] = Part.Field; PRINT[Mat.Sand] = PRINT[Mat.Snow] = 0; PRINT[Mat.Count] = Part.Town;
const STONE = new Set('TR FR IT ES PT GB IE DE AT CH CZ BE NL LU HU PL GR HR SI BA RS RO BG MK AL RU EE LV LT DK SE CN IR'.split(' ')), LINES = new Set('DE GB IE CA AU NZ'.split(' ')), DASH: Record<string, [number, number]> = { TR: [3, 4.5], US: [3.05, 9.14], JP: [5, 5] };
const DRY = new Set('EG LY DZ TN MR ML NE TD SD SO DJ ER SA AE OM YE QA BH KW IQ JO SY IL PS IR TM UZ MA'.split(' ')), HALF = new Set('TR GR CY IT ES PT MT HR AL LB MX AU ZA PE CL IN NA BW'.split(' '));
/** pavements are the white lines of the model, the lots behind them a shade darker */
const WALK = 0xe6e5df, YARD = 0xd5d3ca;
/** entry of a weighted list at the share k (0..1) of its total weight */
const draw = (l: readonly { hex: number; w: number }[], k: number): number => { let t = l.reduce((s, q) => s + q.w, 0) * k; for (const q of l) if ((t -= q.w) <= 0) return q.hex; return l[l.length - 1].hex; };
/** a wall seen from so far away that its windows only make it darker */
const afar = (c: number) => blend(c, 0x8397a6, 0.42);
/** n colours, a share q of them made by the first rule, each one with the weights of its own list */
const spread = (n: number, q: number, a: (k: number) => number, b: (k: number) => number): number[] => { const m = Math.round(n * q); return Array.from({ length: n }, (_, i) => (i < m ? a((i + 0.5) / m) : b((i - m + 0.5) / (n - m)))); };
export function lookOf(country: string, lat = 45, lon = NaN): LandLook {
  const s = styleFor(country, lat, lon), dry = DRY.has(country) ? 1 : HALF.has(country) ? 0.3 : 0, sun = (c: number, k = 0.6) => blend(c, C.sand, dry * k), col: number[] = [], base = sun(blend(YARD, C.land, 0.12), 0.4);
  col[Mat.Base] = base; col[Mat.Asphalt] = C.road; col[Mat.Sidewalk] = sun(WALK, 0.25); col[Mat.Cobble] = blend(C.pave, C.lane, 0.3); col[Mat.Plaza] = C.stone; col[Mat.Grass] = sun(C.park, dry < 1 ? 0.8 : 0.35 /* lawns of the desert are watered */); col[Mat.Wood] = sun(C.wood, 0.3); col[Mat.Cemetery] = sun(blend(C.park, C.pave, 0.3), 0.4); col[Mat.Sand] = C.sand; col[Mat.TramBed] = blend(C.lane, C.pave, 0.35); col[Mat.Ballast] = blend(C.pave, C.shade, 0.35);
  col[Mat.Pitch] = blend(C.park, C.leaf2, 0.3); col[Mat.Quay] = blend(C.stone, C.pave, 0.5); col[Mat.Playground] = blend(C.stone, C.amber, 0.16); col[Mat.Dirt] = sun(blend(C.soil, C.pave, 0.4), 0.3); col[Mat.Rock] = sun(blend(C.rock, C.pave, 0.25), 0.4); col[Mat.Farmland] = blend(sun(C.land, 0.5), C.soil, 0.35); col[Mat.Snow] = C.snow;
  return {
    col, print: PRINT, kerb: C.kerb, wall: blend(C.stone, C.clay2, 0.4), bank: blend(col[Mat.Grass], C.soil, 0.45), under: blend(C.pave, C.shade, 0.4), mark: C.mark, line: yellowCentre(country) ? C.amber : C.mark,
    bed: blend(C.lane, C.pave, 0.35), rail: 0x4a525e, sleeper: blend(C.trunk, C.shade, 0.45), step: C.kerb, deck: C.clay, pier: blend(C.clay, C.clay2, 0.5), stone: blend(C.stone, C.clay, 0.3), steel: C.clay2, cable: C.shade, handrail: C.dark,
    dash: DASH[country] ?? [3, 6], lines: [s.crossing === 'lines', s.crossing === 'lines' || LINES.has(country)], old: STONE.has(country),
    far: { town: base, land: sun(C.land, 0.7), grass: sun(C.park, dry < 1 ? 0.85 : 0.5), wood: sun(blend(C.wood, C.leaf2, 0.35), 0.3), crop: blend(sun(C.land, 0.6), C.soil, 0.4), bare: sun(blend(C.soil, C.land, 0.4), 0.8), rock: sun(C.rock, 0.35), snow: C.snow, sand: C.sand, water: C.water },
    roofs: spread(12, s.pitched, (k) => blend(roofTone(draw(s.roofs, k), true, C.clay), C.shade, 0.03), (k) => blend(roofTone(draw(s.flatRoofs ?? s.roofs, k), false, C.clay), C.shade, 0.16)), walls: spread(8, 0.45, (k) => afar(wallTone(draw(s.walls, k), true)), (k) => afar(wallTone(draw(s.walls, k), false))), tall: ((s.floors.house + s.floors.street * 2) / 3) * s.floorHeight, lat, country,
  };
}
