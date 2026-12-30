/** Colours and habits of the land per country, all taken from the palette of the kit. Made on the page, sent to the worker as plain numbers. */
import { Mat } from '../../contracts';
import { yellowCentre } from '../../core/region';
import { styleFor } from '../../core/style';
import { blend, C } from '../kit';

export interface LandLook {
  /** by Mat */ col: number[]; kerb: number; wall: number; bank: number; under: number; mark: number; line: number /* centre lines */;
  bed: number /* strip under tram rails */; rail: number; sleeper: number; step: number; deck: number; pier: number; stone: number; steel: number; cable: number; handrail: number;
  dash: [number, number]; lines: [boolean, boolean] /* crossings, those with a signal: two lines instead of stripes */; old: boolean /* short river bridges are mostly masonry arches */;
  far: { town: number; land: number; grass: number; wood: number; crop: number; bare: number; rock: number; snow: number; sand: number; water: number }; roofs: number[]; walls: number[]; tall: number /* metres of an ordinary house in the far town */; lat: number; country: string;
}
const STONE = new Set('TR FR IT ES PT GB IE DE AT CH CZ BE NL LU HU PL GR HR SI BA RS RO BG MK AL RU EE LV LT DK SE CN IR'.split(' ')), LINES = new Set('DE GB IE CA AU NZ'.split(' ')), DASH: Record<string, [number, number]> = { TR: [3, 4.5], US: [3.05, 9.14], JP: [5, 5] };
const DRY = new Set('EG LY DZ TN MR ML NE TD SD SO DJ ER SA AE OM YE QA BH KW IQ JO SY IL PS IR TM UZ MA'.split(' ')), HALF = new Set('TR GR CY IT ES PT MT HR AL LB MX AU ZA PE CL IN NA BW'.split(' '));
export function lookOf(country: string, lat = 45, lon = NaN): LandLook {
  const s = styleFor(country, lat, lon), dry = DRY.has(country) ? 1 : HALF.has(country) ? 0.3 : 0, sun = (c: number, k = 0.6) => blend(c, C.sand, dry * k), col: number[] = [], base = sun(blend(C.pave, C.land, 0.62), 0.6);
  col[Mat.Base] = base; col[Mat.Asphalt] = C.road; col[Mat.Sidewalk] = sun(C.pave, 0.25); col[Mat.Cobble] = blend(C.pave, C.lane, 0.3); col[Mat.Plaza] = C.stone; col[Mat.Grass] = sun(C.park, dry < 1 ? 0.8 : 0.35 /* lawns of the desert are watered */); col[Mat.Wood] = sun(C.wood, 0.3); col[Mat.Cemetery] = sun(blend(C.park, C.pave, 0.3), 0.4); col[Mat.Sand] = C.sand; col[Mat.TramBed] = blend(C.lane, C.pave, 0.35); col[Mat.Ballast] = blend(C.pave, C.shade, 0.35);
  col[Mat.Pitch] = blend(C.park, C.leaf2, 0.3); col[Mat.Quay] = blend(C.stone, C.pave, 0.5); col[Mat.Playground] = blend(C.stone, C.amber, 0.16); col[Mat.Dirt] = sun(blend(C.soil, C.pave, 0.4), 0.3); col[Mat.Rock] = sun(blend(C.rock, C.pave, 0.25), 0.4); col[Mat.Farmland] = blend(sun(C.land, 0.5), C.soil, 0.35); col[Mat.Snow] = C.snow;
  return {
    col, kerb: C.kerb, wall: blend(C.stone, C.clay2, 0.4), bank: blend(col[Mat.Grass], C.soil, 0.45), under: blend(C.pave, C.shade, 0.4), mark: C.mark, line: yellowCentre(country) ? C.amber : C.mark,
    bed: blend(C.lane, C.pave, 0.35), rail: 0x4a525e, sleeper: blend(C.trunk, C.shade, 0.45), step: C.kerb, deck: C.clay, pier: blend(C.clay, C.clay2, 0.5), stone: blend(C.stone, C.clay, 0.3), steel: C.clay2, cable: C.shade, handrail: C.dark,
    dash: DASH[country] ?? [3, 6], lines: [s.crossing === 'lines', s.crossing === 'lines' || LINES.has(country)], old: STONE.has(country),
    far: { town: blend(base, C.clay, 0.35), land: sun(C.land, 0.7), grass: sun(C.park, dry < 1 ? 0.85 : 0.5), wood: sun(blend(C.wood, C.leaf2, 0.35), 0.3), crop: blend(sun(C.land, 0.6), C.soil, 0.4), bare: sun(blend(C.soil, C.land, 0.4), 0.8), rock: sun(C.rock, 0.35), snow: C.snow, sand: C.sand, water: C.water },
    roofs: [C.white, C.clay, blend(C.stone, C.white, 0.4), ...s.roofs.slice(0, 2).map((r) => blend(r.hex, C.clay, 0.72))], walls: [C.clay, C.white, C.stone, ...s.walls.slice(0, 3).map((w) => blend(w.hex, C.clay, 0.7))], tall: ((s.floors.house + s.floors.street * 2) / 3) * s.floorHeight, lat, country,
  };
}
