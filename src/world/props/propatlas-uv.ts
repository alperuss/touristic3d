/** Layout of the prop atlas (see propatlas.ts); no DOM, so the geometry worker can use it. */
export const enum Art { White, MapA, MapB, Timetable, PosterA, PosterB, Covers, Atm, Ticket, Menu, Food, SignsA, SignsB, Goods, Wood, Glyphs }
export const S = 256; // tile size in px, 4 x 4 tiles
/** [u0,v0,u1,v1] of a tile, or of one quarter of it (0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right) */
export function art(a: Art, quarter = -1): [number, number, number, number] {
  let x = (a & 3) / 4, y = 1 - ((a >> 2) + 1) / 4, s = 1 / 4; if (quarter >= 0) { s /= 2; x += (quarter & 1) * s; y += (1 - (quarter >> 1)) * s; } const m = 0.0025; return [x + m, y + m, x + s - m, y + s - m];
}
/** a point inside the plain white tile, default for everything that is only painted */
export const WHITE_UV: [number, number] = [0.06, 0.94];
