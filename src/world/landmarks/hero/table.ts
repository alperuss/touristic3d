/**
 * Where the hero landmarks stand. Pure data, no three.js: src/geo may import it.
 * Positions and headings were measured on Overture footprints, sizes are the published ones.
 */
import type { Frame } from '../../../geo/frame';

export type HeroId = 'eiffel' | 'hagiasophia' | 'bluemosque' | 'galata' | 'maiden' | 'colosseum' | 'taj' | 'parthenon' | 'pisa' | 'suleymaniye' | 'khufu' | 'khafre' | 'menkaure' | 'arc' | 'brandenburg' | 'bigben' | 'constantine' | 'severus' | 'carrousel';
/** oriented rectangle in the local frame of the hero (x right, z backwards, metres): centre and full size */
export type HideBox = [x: number, z: number, w: number, d: number];
export interface Hero {
  id: HeroId; name: string; wikidata: string; lon: number; lat: number;
  /** degrees clockwise from north; the front (local -z) looks this way */ heading: number;
  /** ground level in metres above the sea; NaN stands in the water (y = 0 of coastal areas) */ elev: number;
  /** half extent on the ground */ radius: number;
  height: number;
  /** data buildings with their centre in here give way */ hide: HideBox[];
  /** the terrain is levelled to elev inside `flat` metres and blends into the relief until `soft` */ flat: number; soft: number;
}
const h = (id: HeroId, name: string, wikidata: string, lon: number, lat: number, heading: number, elev: number, radius: number, height: number, hide: HideBox[], flat: number, soft: number): Hero => ({ id, name, wikidata, lon, lat, heading, elev, radius, height, hide, flat, soft });

export const HEROES: readonly Hero[] = [
  h('eiffel', 'Tour Eiffel', 'Q243', 2.2945, 48.85826, 314.2, 39, 64, 330, [[0, 0, 236, 236]], 95, 150),
  h('hagiasophia', 'Ayasofya', 'Q12506', 28.980047, 41.008525, 302.6, 43, 62, 62, [[0, -4, 92, 122]], 58, 95),
  h('bluemosque', 'Sultanahmet Camii', 'Q80541', 28.97688, 41.005254, 313.2, 38.1, 80, 64, [[0, -26, 74, 122]], 85, 115),
  h('galata', 'Galata Kulesi', 'Q192150', 28.974213, 41.025634, 135, 50.9, 9, 67, [[0, 0, 19, 19]], 16, 28),
  h('maiden', 'Kız Kulesi', 'Q748327', 29.00409, 41.02109, 171, NaN, 24, 26, [[0, 0, 46, 40]], 0, 0),
  h('colosseum', 'Colosseo', 'Q10285', 12.49232, 41.890211, 285.5, 30, 96, 48.5, [[0, 0, 170, 200]], 98, 150),
  h('taj', 'Taj Mahal', 'Q9141', 78.042079, 27.175037, 180, 166, 72, 73, [[0, 0, 112, 112]], 78, 130),
  h('parthenon', 'Παρθενώνας', 'Q10288', 23.726617, 37.971502, 77, 144, 38, 15, [[0, 0, 36, 74]], 42, 60),
  h('pisa', 'Torre di Pisa', 'Q39054', 10.396633, 43.723007, 0, 7.2, 10, 57, [[0, 0, 22, 22]], 12, 20),
  h('suleymaniye', 'Süleymaniye Camii', 'Q272107', 28.964034, 41.016041, 317.7, 58.2, 80, 76, [[0, -26, 76, 122]], 85, 115),
  h('khufu', 'Great Pyramid of Giza', 'Q37200', 31.1342, 29.9792, 0, 60, 163, 138.5, [[0, 0, 232, 232]], 170, 260),
  h('khafre', 'Pyramid of Khafre', 'Q184963', 31.1308, 29.97605, 0, 70, 152, 136.4, [[0, 0, 217, 217]], 158, 240),
  h('menkaure', 'Pyramid of Menkaure', 'Q275092', 31.12826, 29.9725, 0, 72, 73, 61, [[0, 0, 106, 106]], 78, 130),
  h('arc', 'Arc de Triomphe', 'Q64436', 2.29504, 48.873777, 115.3, 63.4, 28, 50, [[0, 0, 52, 32]], 34, 60),
  h('brandenburg', 'Brandenburger Tor', 'Q82425', 13.377703, 52.516274, 83.7, 39.7, 20, 26, [[0, 0, 38, 16]], 26, 45),
  h('bigben', 'Elizabeth Tower', 'Q41225', -0.124573, 51.500703, 6.5, 5, 8, 96, [[0, 0, 14, 14]], 12, 20),
  h('constantine', 'Arco di Costantino', 'Q5786', 12.490667, 41.889762, 13.2, 30, 14, 20.6, [[0, 0, 30, 14]], 16, 26),
  h('severus', 'Arco di Settimio Severo', 'Q162353', 12.484738, 41.892834, 126.7, 28, 13, 20.4, [[0, 0, 26, 12]], 14, 22),
  h('carrousel', 'Arc de Triomphe du Carrousel', 'Q631104', 2.332909, 48.861728, 115.3, 39.3, 11, 18, [[0, 0, 24, 14]], 14, 24),
];

/** world position of the heroes inside an area; y is the elevation above the datum of the area */
export interface Placed { hero: Hero; x: number; y: number; z: number; /** radians */ heading: number }
export function placeHeroes(f: Frame): Placed[] {
  const o: Placed[] = []; for (const hero of HEROES) { const x = f.x(hero.lon), z = f.z(hero.lat); if (Math.hypot(x, z) < 90000) o.push({ hero, x, z, y: Number.isNaN(hero.elev) ? 0 : hero.elev - f.a.y0, heading: (hero.heading * Math.PI) / 180 }); } return o;
}
export function inHero(p: Placed, x: number, z: number): boolean {
  const dx = x - p.x, dz = z - p.z; if (Math.abs(dx) > 200 || Math.abs(dz) > 200) return false; const c = Math.cos(p.heading), s = Math.sin(p.heading), lx = dx * c + dz * s, lz = -dx * s + dz * c;
  return p.hero.hide.some(([bx, bz, w, d]) => Math.abs(lx - bx) < w / 2 && Math.abs(lz - bz) < d / 2);
}
/**
 * Elevation models contain the monuments as smooth bumps (Giza: 30 m of sand over the pyramids' feet). Returns the ground
 * height at x, z with the terrain levelled under the heroes; y is the height of the raw model.
 */
export function levelGround(list: readonly Placed[], x: number, z: number, y: number): number {
  for (const p of list) { const { flat, soft } = p.hero; if (!flat) continue; const d = Math.hypot(x - p.x, z - p.z); if (d >= soft) continue; const t = d <= flat ? 0 : (d - flat) / (soft - flat); y = p.y + (y - p.y) * t * t * (3 - 2 * t); } return y;
}
