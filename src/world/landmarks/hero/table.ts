/**
 * Where the hero landmarks stand. Pure data, no three.js: src/geo may import it.
 * Positions and headings were measured on Overture footprints, sizes are the published ones.
 */
import type { Frame } from '../../../geo/frame';

/** src/world/landmarks/hero/europe*.ts */
export type EuroId = 'notredame' | 'sacrecoeur' | 'towerbridge' | 'westminster' | 'stpeter' | 'stpetersq' | 'pantheon' | 'florence' | 'sanmarco' | 'doge' | 'campanile' | 'pisadom' | 'pisabap' | 'vitus' | 'bridgetower' | 'cologne' | 'rialto';
export type HeroId = EuroId | 'eiffel' | 'hagiasophia' | 'bluemosque' | 'galata' | 'maiden' | 'colosseum' | 'taj' | 'parthenon' | 'pisa' | 'suleymaniye' | 'khufu' | 'khafre' | 'menkaure' | 'arc' | 'brandenburg' | 'bigben' | 'constantine' | 'severus' | 'carrousel'
  | 'liberty' | 'empirestate' | 'chrysler' | 'washington' | 'castillo' | 'sensoji' | 'kaminarimon' | 'hozomon' | 'sensopagoda' | 'harmony' | 'heaven' | 'himeji' | 'angkor' | 'indiagate' | 'qutb' | 'gatewayindia';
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
  h('galata', 'Galata Kulesi', 'Q91274', 28.974213, 41.025634, 135, 50.9, 9, 67, [[0, 0, 19, 19]], 16, 28),
  h('maiden', 'Kız Kulesi', 'Q848397', 29.00409, 41.02109, 171, NaN, 24, 26, [[0, 0, 46, 40]], 0, 0),
  h('colosseum', 'Colosseo', 'Q10285', 12.49232, 41.890211, 285.5, 30, 96, 48.5, [[0, 0, 170, 200]], 98, 150),
  h('taj', 'Taj Mahal', 'Q9141', 78.042079, 27.175037, 180, 166, 72, 73, [[0, 0, 112, 112]], 78, 130),
  h('parthenon', 'Παρθενώνας', 'Q10288', 23.726617, 37.971502, 77, 144, 38, 15, [[0, 0, 36, 74]], 42, 60),
  h('pisa', 'Torre di Pisa', 'Q39054', 10.396633, 43.723007, 0, 7.2, 10, 57, [[0, 0, 22, 22]], 12, 20),
  h('suleymaniye', 'Süleymaniye Camii', 'Q178643', 28.964034, 41.016041, 317.7, 58.2, 80, 76, [[0, -26, 76, 122]], 85, 115),
  h('khufu', 'Great Pyramid of Giza', 'Q37200', 31.1342, 29.9792, 0, 60, 163, 138.5, [[0, 0, 232, 232]], 170, 260),
  h('khafre', 'Pyramid of Khafre', 'Q208358', 31.1308, 29.97605, 0, 70, 152, 136.4, [[0, 0, 217, 217]], 158, 240),
  h('menkaure', 'Pyramid of Menkaure', 'Q238623', 31.12826, 29.9725, 0, 72, 73, 61, [[0, 0, 106, 106]], 78, 130),
  h('arc', 'Arc de Triomphe', 'Q64436', 2.29504, 48.873777, 115.3, 63.4, 28, 50, [[0, 0, 52, 32]], 34, 60),
  h('brandenburg', 'Brandenburger Tor', 'Q82425', 13.377703, 52.516274, 83.7, 39.7, 20, 26, [[0, 0, 38, 16]], 26, 45),
  h('bigben', 'Elizabeth Tower', 'Q41225', -0.124573, 51.500703, 6.5, 2, 8, 96, [[0, 0, 14, 14]], 12, 20),
  h('constantine', 'Arco di Costantino', 'Q5786', 12.490667, 41.889762, 13.2, 30, 14, 20.6, [[0, 0, 30, 14]], 16, 26),
  h('severus', 'Arco di Settimio Severo', 'Q162353', 12.484738, 41.892834, 126.7, 28, 13, 20.4, [[0, 0, 26, 12]], 14, 22),
  h('carrousel', 'Arc de Triomphe du Carrousel', 'Q631104', 2.332909, 48.861728, 115.3, 39.3, 11, 18, [[0, 0, 24, 14]], 14, 24),
  h('notredame', 'Cathédrale Notre-Dame de Paris', 'Q2981', 2.34995, 48.852994, 295, 35.5, 72, 96, [[0, 0, 54, 142]], 74, 125),
  h('sacrecoeur', 'Basilique du Sacré-Cœur', 'Q28785', 2.343025, 48.886727, 175.4, 121.2, 56, 84, [[0, 7, 56, 100]], 60, 92),
  h('towerbridge', 'Tower Bridge', 'Q83125', -0.075366, 51.505504, 23.2, 0, 150, 66, [[0, -42.2, 32, 26], [0, 42.2, 32, 26], [0, -140, 38, 26], [0, 137.5, 38, 26]], 0, 0),
  h('westminster', 'Palace of Westminster', 'Q62408', -0.1247, 51.4995, 97, 1.9, 150, 98, [[12.5, -20, 270, 78], [66, 29, 164, 26], [-28, 45, 98, 82]], 0, 0),
  h('stpeter', 'Basilica di San Pietro', 'Q12512', 12.453417, 41.902162, 90, 36, 132, 137, [[0, -10, 160, 252]], 142, 214),
  h('stpetersq', 'Piazza San Pietro', 'Q83425', 12.457255, 41.902242, 90, 28.5, 105, 41, [[76, 0, 88, 176], [-76, 0, 88, 176], [0, 0, 14, 14]], 106, 142),
  h('pantheon', 'Pantheon', 'Q99309', 12.476834, 41.898565, 356.4, 29.2, 46, 44, [[0, -7, 60, 86]], 50, 70),
  h('florence', 'Cattedrale di Santa Maria del Fiore', 'Q191739', 11.256261, 43.773134, 271.7, 62.6, 114, 115, [[0, 51, 104, 104], [0, -28, 46, 60], [-33.1, -44, 20, 20], [-1.5, -99, 44, 46]], 118, 160),
  h('sanmarco', 'Basilica di San Marco', 'Q172988', 12.339892, 45.434558, 253.8, 3, 46, 46, [[0, -3, 66, 70]], 52, 70),
  h('doge', 'Palazzo Ducale', 'Q189883', 12.340404, 45.433955, 164.5, 2.9, 74, 31, [[5.6, -27, 80, 28], [34, 6, 20, 66], [8, 22, 20, 34], [-22, 22, 22, 84], [76.3, -55.9, 9, 9], [55.2, -54.4, 9, 9]], 58, 76),
  h('campanile', 'Campanile di San Marco', 'Q754194', 12.339046, 45.434036, 250.5, 3, 12, 99, [[0, 0, 18, 18], [0, 9, 18, 8]], 16, 26),
  h('rialto', 'Ponte di Rialto', 'Q52505', 12.33593, 45.438052, 39.5, 0, 28, 16, [[0, 0, 50, 24]], 0, 0),
  h('pisadom', 'Duomo di Pisa', 'Q1754247', 10.395746, 43.7233, 270.5, 2.4, 52, 48, [[-1.6, 0, 78, 106]], 58, 80),
  h('pisabap', 'Battistero di San Giovanni', 'Q1278477', 10.394204, 43.723273, 270.5, 2.3, 20, 55, [[0, 0, 44, 44]], 26, 40),
  h('vitus', 'Katedrála svatého Víta', 'Q5949', 14.40052, 50.090866, 249.1, 255.5, 66, 99, [[-3, 4, 60, 128]], 70, 112),
  h('bridgetower', 'Staroměstská mostecká věž', 'Q445762', 14.41361, 50.086171, 106.5, 190.5, 9, 50, [[0, 0, 13, 15]], 0, 0),
  h('cologne', 'Kölner Dom', 'Q4176', 6.958115, 50.941312, 268.9, 57, 82, 157, [[0, 0, 92, 156]], 76, 104),
  h('liberty', 'Statue of Liberty', 'Q9202', -74.044531, 40.689251, 147, 1.7, 52, 93, [[0, 0, 104, 104]], 56, 75),
  h('empirestate', 'Empire State Building', 'Q9188', -73.985673, 40.748422, 209, 12.1, 72, 443, [[0, 0, 128, 58]], 0, 0),
  h('chrysler', 'Chrysler Building', 'Q11274', -73.975333, 40.751602, 299, 10.4, 46, 319, [[0, 0, 62, 63]], 0, 0),
  h('washington', 'Washington Monument', 'Q178114', -77.035242, 38.889475, 0, 4.5, 34, 169.3, [[0, 0, 34, 34]], 36, 90),
  h('castillo', 'El Castillo', 'Q5859', -88.568641, 20.68299, 23.8, 33.4, 44, 30.5, [[0, 0, 60, 60]], 46, 80),
  h('sensoji', 'Senso-ji', 'Q615183', 139.79675, 35.714736, 185.6, 4.4, 32, 29.4, [[0, 0, 40, 40]], 36, 55),
  h('kaminarimon', 'Kaminarimon', 'Q2378708', 139.796369, 35.711132, 184.7, 4.6, 11, 11.7, [[0, 0, 12, 10]], 12, 22),
  h('hozomon', 'Hozomon', 'Q2378896', 139.796656, 35.713934, 184.4, 4.7, 18, 21.7, [[0, 0, 24, 14]], 20, 32),
  h('sensopagoda', 'Senso-ji Five-storied Pagoda', 'Q11373117', 139.796036, 35.714102, 186, 4.7, 13, 53.3, [[0, 0, 16, 16]], 15, 26),
  h('harmony', 'Hall of Supreme Harmony', 'Q3393365', 116.390812, 39.915895, 178.4, 52.7, 130, 38, [[0, 39, 138, 262]], 0, 0),
  h('heaven', 'Hall of Prayer for Good Harvests', 'Q1057179', 116.406622, 39.882249, 180, 51.6, 48, 38.5, [[0, 0, 90, 90]], 52, 85),
  h('himeji', 'Himeji Castle', 'Q188754', 134.694019, 34.83933, 185.6, 33.4, 36, 46.4, [[10, 12, 54, 52]], 40, 62),
  h('angkor', 'Angkor Wat', 'Q43473', 103.866935, 13.412451, 270, 32, 150, 65, [[0, -38, 224, 272]], 165, 235),
  h('indiagate', 'India Gate', 'Q245347', 77.229493, 28.612933, 272.2, 212.4, 20, 42, [[0, 0, 34, 24]], 24, 40),
  h('qutb', 'Qutb Minar', 'Q187635', 77.18545, 28.524418, 0, 253.2, 9, 72.5, [[0, 0, 16, 16]], 12, 22),
  h('gatewayindia', 'Gateway of India', 'Q864862', 72.83456, 18.921962, 141.5, 1.6, 26, 26, [[0, 0, 46, 24]], 28, 40),
];

/** world position of the heroes inside an area; y is the elevation above the datum of the area */
export interface Placed { hero: Hero; x: number; y: number; z: number; /** radians */ heading: number }
export function placeHeroes(f: Frame): Placed[] {
  const o: Placed[] = []; for (const hero of HEROES) { const x = f.x(hero.lon), z = f.z(hero.lat); if (Math.hypot(x, z) < 90000) o.push({ hero, x, z, y: Number.isNaN(hero.elev) ? 0 : hero.elev - f.a.y0, heading: (hero.heading * Math.PI) / 180 }); } return o;
}
/** Where a visitor stands to see the front, in the axes of the model. Without it a trip ends at the pavement nearest to the centre: behind the apse of St Peter's. */
const FRONT: Partial<Record<HeroId, [number, number]>> = { notredame: [4, -100], sacrecoeur: [0, -46], westminster: [20, 74], stpeter: [6, -190], stpetersq: [6, -34], pantheon: [8, -58], florence: [14, -66], sanmarco: [6, -72], doge: [62, -34], campanile: [-6, -32], pisadom: [8, -76], pisabap: [6, 34], vitus: [8, -76], bridgetower: [4, -34], cologne: [8, -112], colosseum: [6, -122],
  himeji: [0, -150], qutb: [22, 61], liberty: [6, -84], castillo: [6, -60], sensoji: [-3, -52], kaminarimon: [4, -12], hozomon: [5, -30], harmony: [6, -118], heaven: [2, -58], angkor: [0, -215], indiagate: [5, -56], gatewayindia: [5, 38], washington: [8, -64] };
/** sights that are part of a bigger model: the Bridge of Sighs is seen from the Ponte della Paglia, not from the canal below it */
const PART: Record<string, [HeroId, number, number]> = { Q52517: ['doge', -37.5, -46], Q1140023: ['florence', -20, -70], Q732511: ['florence', 6, -74],
  Q80290: ['harmony', 6, -118] /* the Forbidden City is seen from the court of its great hall */, Q1128327: ['castillo', 6, -60], '8bmsb_24jrm': ['sensoji', -3, -52], '6xhzq_2dhc1': ['heaven', 2, -58] };
export function frontOf(wikidata: string | undefined, f: Frame): { x: number; z: number } | null {
  const part = PART[wikidata ?? ''], h = wikidata && HEROES.find((q) => (part ? q.id === part[0] : q.wikidata === wikidata)), p: [number, number] | undefined | '' = part ? [part[1], part[2]] : h && FRONT[h.id]; if (!h || !p) return null; const a = (h.heading * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return { x: f.x(h.lon) + p[0] * c - p[1] * s, z: f.z(h.lat) + p[0] * s + p[1] * c };
}
/** metres across, of the building alone: a temple is mapped with its grounds, and the picture at the end of a trip would be taken from half a kilometre away */
export const widthOf = (ids: (string | undefined)[], size: number | undefined): number | undefined => { const h = HEROES.find((q) => ids.includes(q.wikidata) || ids.some((i) => PART[i ?? '']?.[0] === q.id)); return h ? Math.min(size ?? 1e3, h.radius * 2.2) : size; };
/** The open ground between that place and the front: a landmark is looked at, no kiosk, planter or tree of the map filler stands in the picture. */
export function stages(f: Frame): (x: number, z: number) => boolean {
  const H = placeHeroes(f), l = H.filter((p) => FRONT[p.hero.id]).map((p) => ({ x: p.x, z: p.z, c: Math.cos(p.heading), s: Math.sin(p.heading), v: FRONT[p.hero.id]! })); if (!H.length) return () => false;
  return (x, z) => H.some((p) => inHero(p, x, z)) /* nor does a tree grow on its terrace */ || l.some((p) => { const dx = x - p.x, dz = z - p.z, lx = dx * p.c + dz * p.s, lz = -dx * p.s + dz * p.c, k = p.v[1]; return Math.abs(lx - p.v[0]) < 26 && (k < 0 ? lz > k - 2 && lz < 0 : lz < k + 2 && lz > 0); });
}
/** Stepped bridges with the shape of a roof, which the ground does not tell: axis (heading of the front of the model, as above), half length of the stairs, half length of the level top, half width, and the height above the sea at the foot and on top. */
export interface Hump { name: string; lon: number; lat: number; heading: number; half: number; level: number; wide: number; foot: number; top: number }
export const HUMPED: readonly Hump[] = [{ name: 'Ponte di Rialto', lon: 12.33593, lat: 45.438052, heading: 39.5, half: 23.2, level: 4.2, wide: 13.5, foot: 0.9, top: 7.3 }];
/** height of the walk x metres from the middle */
export const humpAt = (h: Hump, x: number) => h.top - (h.top - h.foot) * Math.min(1, Math.max(0, (Math.abs(x) - h.level) / (h.half - h.level)));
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
