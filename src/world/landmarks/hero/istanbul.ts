/** Istanbul: Hagia Sophia, the two great sultan mosques, Galata Tower, Maiden's Tower. Local front is -z. */
import { DEFAULT_STYLE } from '../../../core/style';
import { type Builder, chamfer, K, ngon, type Op, type P2, PI, rect, TAU, tint } from '../shrines/kit';
import { cornice, type Ctx, LEAD, MARBLE, miniDome, pencilMinaret, plinthP, row, stringc } from '../shrines/parts';
import { ottoman } from '../shrines/mosque';

const lead = (b: Builder, f: () => void) => b.as(K.Lead, LEAD, f);

export function hagiaSophia(b: Builder) {
  const rose = 0xd3a68c, near = b.near; b.mat(K.Plaster, rose); b.flood = 0.65;
  const win = (w: number, h: number, y: number): Omit<Op, 'x'> => ({ y, w, h, arch: 'round', depth: 0.45, fill: 'glass', frame: 0.12, frameCol: tint(rose, 0.86), bars: true });
  const roof = (w: number, d: number, x: number, z: number, y: number, in_ = 3, up = 1.1) => lead(b, () => { b.mould(rect(w, d, x, z), true, [[0, y - 0.1], [0.45, y], [0.45, y + 0.16], [-in_, y + up]]); b.slab(rect(w - in_ * 2, d - in_ * 2, x, z), y + up); });
  // ---- aisles and galleries, 71 x 77 m
  const W = 71, D = 77, H1 = 22.5;
  b.mould(rect(W, D), true, plinthP(1.2, 0.3));
  b.sides(W, D, (s, len) => { const n = s % 2 ? 9 : 7; if (s === 0) return; b.wall(len, H1, [...row(len, n, win(2.1, 4.2, 3), 2), ...row(len, n * 2, win(1.35, 2.9, 13.2), 2)]); b.mould([[-len / 2, 0], [len / 2, 0]], false, stringc(0.35, 0.18).map(([a, y]) => [a, y + 11])); });
  b.mould(rect(W, D), true, cornice(0.7, 0.45).map(([a, y]) => [a, y + H1 - 0.5])); roof(W, D, 0, 0, H1 + 0.2, 7, 2.2);
  // ---- the four great buttress towers left and right of the dome
  for (const x of [1, -1]) for (const z of [1, -1]) {
    b.mat(K.Plaster, tint(rose, 0.97)); b.at(x * 30.2, 0, z * 15.4, 0, () => { const w = 15.6, d = 7.2; b.sides(w, d, (s, len) => b.wall(len, 35, s % 2 ? row(len, 1, win(1.1, 2.2, 27)).concat(row(len, 1, win(1.1, 2.2, 7))) : [])); b.mould(rect(w, d), true, cornice(0.5, 0.3).map(([a, y]) => [a, y + 34.6])); lead(b, () => b.gable(d, w, 35, 1.6, 0.35)); b.mat(K.Plaster, tint(rose, 0.97)); }, 1);
    b.at(x * 40.2, 0, z * 15.4, 0, () => { b.sides(6.6, 7.2, (_s, len) => b.wall(len, 19)); lead(b, () => b.loft([{ p: rect(7, 7.6), y: 19 }, { p: rect(0.4, 7.4, -x * 3.2, 0), y: 25 }])); });
  }
  // ---- nave block carrying the half domes
  b.mat(K.Plaster, rose); b.at(0, 20, 0, 0, () => b.sides(44.8, 76, (s, len) => b.wall(len, 10.8, s % 2 ? [] : row(len, 5, win(1.9, 4.2, 4), 4)))); roof(44.8, 76, 0, 0, 30.8, 2.5, 0.8);
  // ---- central cube with the window walls under the north and south arches
  b.mat(K.Plaster, rose); const cw = 45.2, cd = 39.6; b.at(0, 24, 0, 0, () => b.sides(cw, cd, (s, len) => { const h = 16; b.wall(len, h, s % 2 ? [...row(len, 7, win(1.7, 3.6, 2.2), 6), ...row(len, 5, win(1.7, 3.6, 7.6), 10)] : []); if (s % 2) { b.stroke(Array.from({ length: b.q(25, 9) }, (_, i, A = b.q(24, 8)) => [Math.cos((i / A) * PI) * 16.4, 0.5 + Math.sin((i / A) * PI) * 14.4] as P2), 1.7, -0.3, 1.1); } }));
  b.mould(rect(cw, cd), true, cornice(0.6, 0.4).map(([a, y]) => [a, y + 39.6])); roof(cw, cd, 0, 0, 40.2, 4, 1.4);
  // ---- dome: forty windows between forty buttresses
  const n = near ? 40 : 20, R = 17.5; b.mat(K.Plaster, tint(rose, 1.02)); b.at(0, 41, 0, 0, () => { b.drum(R, n, 0, 6, () => ({ y: 1.5, w: 1.25, h: 3.4, arch: 'round', depth: 0.7, fill: 'glass' }), {}); if (near) b.around(n, R + 0.75, () => { b.box(0, 0, 0, 1.05, 4.6, 1.7, 0, { bottom: false }); lead(b, () => b.quad([-0.6, 4.6, 0.95], [0.6, 4.6, 0.95], [0.6, 5.7, -0.95], [-0.6, 5.7, -0.95])); }, PI / n); b.lathe(cornice(0.45, 0.4).map(([a, y]) => [R + 0.05 + a, y + 5.7] as P2), b.q(80, 20)); lead(b, () => { b.lathe([[R + 0.5, 6.15], [R + 0.5, 6.3], [16.4, 6.9]], b.q(80, 20)); b.dome(16.5, 9.4, b.q(80, 20), 'saucer', { y: 6.8, rows: b.q(16, 7) }); }); b.at(0, 16.1, 0, 0, () => b.finial('crescent', 4.4)); });
  // ---- half domes east and west, each with two smaller ones
  for (const e of [0, 1]) b.at(0, 0, 0, e * PI, () => {
    b.at(0, 0, 19.4, 0, () => { const r = 16.2, a = { a0: -PI / 2, a1: PI / 2 }, m = 10; b.mat(K.Plaster, rose); b.drum(r, m * 2, 28, 33.2, (i) => (i > 1 && i < m - 2 ? { y: 2.2, w: 1.6, h: 2.5, arch: 'round', depth: 0.5, fill: 'glass' } : null), { a0: -PI / 2 + PI / (m * 2), count: m }); lead(b, () => { b.lathe([[r + 0.05, 33], [r + 0.5, 33.2], [r + 0.5, 33.4], [r - 0.3, 33.7]], b.q(30, 10), a); b.dome(r - 0.2, 7, b.q(36, 12), 'saucer', { ...a, y: 33.6, rows: b.q(10, 5) }); }); });
    for (const x of [-1, 1]) b.at(x * 14.6, 0, 26.6, x * 0.75, () => { const r = 7, a = { a0: -PI * 0.75, a1: PI * 0.75 }; b.mat(K.Plaster, rose); b.lathe([[r, 24], [r, 30.4]], b.q(14, 8), { ...a, flat: true }); if (near) for (const q of [-0.9, -0.3, 0.3, 0.9]) b.at(Math.sin(q) * r * 0.985, 0, Math.cos(q) * r * 0.985, q, () => b.applied({ x: 0, y: 26.6, w: 1.3, h: 2.7, arch: 'round', fill: 'glass', frame: 0.15 }, 0.06)); lead(b, () => { b.lathe([[r + 0.05, 30.3], [r + 0.4, 30.5], [r - 0.3, 30.8]], b.q(24, 8), a); b.dome(r - 0.2, 4.6, b.q(24, 8), 'saucer', { ...a, y: 30.7, rows: b.q(7, 4) }); }); });
  });
  // ---- apse
  b.at(0, 0, 38, 0, () => { const r = 6.9; b.mat(K.Plaster, rose); b.drum(r, 8, 0, 27.6, () => null, { a0: -PI / 2, count: 5 }); if (near) for (const q of [-PI / 4, 0, PI / 4]) b.at(Math.sin(q) * r, 0, Math.cos(q) * r, q, () => { for (const y of [6.5, 12.5, 19]) b.applied({ x: 0, y, w: 1.9, h: 4, arch: 'round', fill: 'glass', frame: 0.2, bars: true }, 0.06); }); lead(b, () => { b.lathe([[r + 0.05, 27.5], [r + 0.5, 27.7], [r - 0.2, 28.1]], 8, { flat: true, a0: -PI / 2 - PI / 8, a1: PI / 2 + PI / 8 }); b.dome(r, 4.4, b.q(20, 8), 'saucer', { a0: -PI / 2, a1: PI / 2, y: 28, rows: b.q(7, 4) }); }); });
  // ---- narthex with the west gallery, outer narthex, west buttresses
  b.at(0, 0, -44.2, 0, () => { b.mat(K.Plaster, rose); b.sides(W, 11.4, (s, len) => b.wall(len, 22, s === 0 ? [{ x: 0, ...win(6.4, 7.4, 12.4), lights: 3 }, ...[-1, 1].flatMap((e) => [10, 17, 24, 31].map((x) => ({ x: x * e, ...win(2.4, 5, 13.6) })))] : s % 2 ? row(len, 2, win(1.8, 4, 13.6), 1) : [])); b.mould(rect(W, 11.4), true, cornice(0.6, 0.4).map(([a, y]) => [a, y + 21.6])); lead(b, () => { b.mould(rect(W, 11.4), true, [[0.4, 22.1], [0.4, 22.25], [-5.6, 25]]); }); });
  b.at(0, 0, -53.6, 0, () => { b.mat(K.Plaster, tint(rose, 1.03)); b.sides(65, 7.8, (s, len) => b.wall(len, 8.4, s === 0 ? [{ x: 0, y: 0, w: 3.6, h: 5.6, arch: 'round', fill: 'door', depth: 0.8, frame: 0.45, frameCol: MARBLE, frameK: K.Marble }, ...[-1, 1].flatMap((e) => [{ x: e * 11.6, y: 0, w: 2.6, h: 4.6, arch: 'round' as const, fill: 'door' as const, depth: 0.7, frame: 0.35, frameCol: MARBLE, frameK: K.Marble }, ...[17.6, 23.2, 28.8].map((x) => ({ x: e * x, ...win(1.9, 3.6, 2.4) }))])] : s % 2 ? row(len, 1, win(1.8, 3.4, 2.4)) : [])); lead(b, () => { b.mould(rect(65, 7.8), true, [[0.35, 8.3], [0.35, 8.5], [-3.7, 10.2]]); }); });
  for (const x of [-20.4, -6.6, 6.6, 20.4]) b.at(x, 0, -58.6, 0, () => { b.mat(K.Plaster, tint(rose, 0.95)); b.box(0, -2, 0, 2.6, 15.6, 3.6, 0.1); lead(b, () => b.loft([{ p: rect(3, 4), y: 13.6 }, { p: rect(3, 0.5, 0, 1.7), y: 15.4 }])); b.mat(K.Plaster, tint(rose, 0.95)); const pl: P2[] = [[-1.8, 9.6]]; for (let i = 0; i <= 8; i++) pl.push([-1.8 - 7.2 * Math.sin((i / 8) * PI / 2), 9.6 + 8 * (1 - Math.cos((i / 8) * PI / 2))]); pl.push([-9, 19.4], [-1.8, 13.4]); if (near) b.at(0, 0, 0, PI / 2, () => b.plate(pl, 1.8)); });
  // ---- low annexes and buttresses along both flanks
  for (const [x, z, w, d, h] of [[-42, -16, 13, 9, 10.5], [-41, -2.6, 11, 8, 13], [-41.4, 13.6, 12, 10, 9.5], [-41.8, 31.5, 12.6, 12, 11.5], [41.6, -14, 12.4, 14, 11], [40.4, 3.6, 10, 14, 13.5], [42.4, 17.5, 14, 11, 9.5], [38.6, 34, 6.5, 9, 14]]) b.at(x, 0, z, 0, () => { b.mat(x < 0 ? K.Ashlar : K.Plaster, x < 0 ? 0xcbb39a : tint(rose, 0.94)); b.sides(w, d, (s, len) => b.wall(len, h, (x < 0) === (s === 3) || s % 2 === 0 ? row(len, Math.max(1, Math.round(len / 5)), win(1.3, 2.4, h * 0.42)) : [])); b.mould(rect(w, d), true, cornice(0.4, 0.3).map(([a, y]) => [a, y + h - 0.2])); lead(b, () => b.hip(w, d, h + 0.2, 1.5, 0.3)); });
  // ---- minarets: slim stone one (NE), brick one (SE), the two heavy ones by Sinan (W)
  b.flood = 0.95; b.at(39.3, 0, 53.1, 0, () => pencilMinaret(b, 58, 1.75, { balconies: 1, col: 0xddd4c2, base: 24, cap: 9.5 })); b.at(-33.2, 0, 43.1, 0, () => pencilMinaret(b, 58, 2.05, { balconies: 1, k: K.Brick, col: 0xb8705a, base: 21, cap: 9.5 }));
  for (const x of [39.9, -32.4]) b.at(x, 0, -53.4, 0, () => { pencilMinaret(b, 61, 2.75, { balconies: 1, col: 0xd9cfbb, base: 21, cap: 11 }); if (near) b.at(0, 0, 0, 0, () => { b.mat(K.Ashlar, 0xd9cfbb); b.around(16, 2.78, () => b.box(0, 27, 0, 0.35, 16, 0.3)); }); });
}

const sultan = (b: Builder, o: Partial<Ctx> & { w: number; d: number; h: number }): Ctx => ({ b, near: b.near, r: () => 0.86, cc: 'TR', style: DEFAULT_STYLE, towers: [{ x: 0, z: 0, h: 60 }], name: '', kind: 'mosque', bare: true, ...o });
export function blueMosque(b: Builder) {
  const w = 58.5, d = 112, hd = w * 0.92, zh = d / 2 - hd / 2, W = 54.8, col = 0xc9c5bb; b.at(0, 0, -zh, 0, () => ottoman(sultan(b, { w, d, h: 46.5 })));
  // galleries of two storeys along both flanks
  for (const e of [-1, 1]) b.at(e * (W / 2 + 4.4), 0, 0, (e * PI) / 2, () => { const L = hd - 6, n = 11; b.mat(K.Ashlar, 0xd6cfbf); b.box(0, -2, -2.2, L, 2.6, 5, 0.05); for (const [y, h] of [[0.6, 4.6], [5.3, 4.1]]) { b.at(0, y, 0, 0, () => b.arcade(n, L, h, { arch: 'pointed', r: 0.22, spring: h * 0.55, clear: L / n - 0.9, rise: h * 0.34, t: 0.55, cap: 'muqarnas', colCol: MARBLE, colK: K.Marble })); b.mat(K.Ashlar, 0xd6cfbf); b.slab(rect(L, 4.4, 0, -2.2), y + h - 0.02); b.slab(rect(L, 4.4, 0, -2.2), y + h - 0.3, true, 0.5); b.mould([[-L / 2, 0], [L / 2, 0]], false, stringc(0.3, 0.2).map(([a, q]) => [a, q + y + h - 0.2])); } b.as(K.Lead, LEAD, () => b.quad([-L / 2 - 0.3, 9.35, 0.6], [L / 2 + 0.3, 9.35, 0.6], [L / 2 + 0.3, 10.7, -4.4], [-L / 2 - 0.3, 10.7, -4.4])); });
  b.flood = 0.95; const m = (x: number, z: number, H: number, bal: number) => b.at(x, 0, z, 0, () => { pencilMinaret(b, H, 1.75, { balconies: bal, col: col, base: 15, cap: 10 }); }), xm = W / 2 + 1.5;
  for (const x of [-xm, xm]) { m(x, -hd / 2 - 0.5, 63, 3); m(x, hd / 2 + 0.6, 63, 3); m(x, -zh - d / 2 + 1.5, 52, 2); }
}
export function suleymaniye(b: Builder) {
  const w = 61.5, d = 113, hd = w * 0.92, zh = d / 2 - hd / 2, W = 57.8; b.at(0, 0, -zh, 0, () => ottoman(sultan(b, { w, d, h: 52, r: () => 0.05, tympana: true })));
  for (const e of [-1, 1]) b.at(e * (W / 2 + 3.6), 0, 0, (e * PI) / 2, () => { const L = hd * 0.5, n = 7, h = 7.4; b.mat(K.Ashlar, 0xd4c8b0); b.box(0, -2, -1.8, L, 2.6, 4.4, 0.05); b.at(0, 0.6, 0, 0, () => b.arcade(n, L, h, { arch: 'pointed', r: 0.26, spring: h * 0.6, clear: L / n - 1, rise: h * 0.3, t: 0.6, cap: 'muqarnas', colCol: MARBLE, colK: K.Marble })); b.as(K.Lead, LEAD, () => { b.quad([-L / 2 - 0.4, 7.9, 1.2], [L / 2 + 0.4, 7.9, 1.2], [L / 2 + 0.4, 9.7, -3.6], [-L / 2 - 0.4, 9.7, -3.6]); b.quad([-L / 2 - 0.4, 7.8, 1.2], [-L / 2 - 0.4, 9.6, -3.6], [L / 2 + 0.4, 9.6, -3.6], [L / 2 + 0.4, 7.8, 1.2], 0.6); }); });
  b.flood = 0.95; const m = (x: number, z: number, H: number, r: number, bal: number, base: number) => b.at(x, 0, z, 0, () => pencilMinaret(b, H, r, { balconies: bal, col: 0xddd2bc, base, cap: H * 0.16 })), xm = W / 2 + 1.2;
  for (const x of [-xm, xm]) { m(x, -hd / 2 - 1, 74, 2.1, 3, 17); m(x, -zh - d / 2 + 1.6, 55, 1.7, 2, 13); }
}

export function galata(b: Builder) {
  const seg = b.q(48, 16), st = 0xb7a88c, near = b.near, band = (r: number, y: number, h = 0.4, o = 0.22) => b.as(K.Ashlar, 0xc9bca2, () => b.lathe(stringc(h, o).map(([a, q]) => [r + a, y + q] as P2), seg)); b.flood = 1;
  const R = (y: number) => 8.35 - (y / 44) * 0.35; b.mat(K.Rubble, st); b.lathe([[8.9, -3], [8.75, 0.8], [R(1.4), 1.6], [R(12), 12], [R(24), 24], [R(36), 36], [R(44), 44]], seg); band(R(14), 14); band(R(34.4), 34.2, 0.5, 0.3);
  const win = (n: number, y: number, w: number, h: number, a0: number, every = 1) => { for (let i = 0; i < n; i++) { if (i % every) continue; const a = a0 + (i / n) * TAU, r = R(y + h / 2); b.at(Math.sin(a) * r, 0, Math.cos(a) * r, a, () => b.as(K.Brick, 0xa9715a, () => b.applied({ x: 0, y, w, h, arch: 'round', fill: 'glass', frame: 0.28, frameOut: 0.1, bars: true }, 0.03))); } };
  if (near) { win(8, 8.5, 0.7, 1.3, 0.2, 2); win(8, 15.6, 0.8, 1.6, 0.6, 2); win(8, 20.6, 0.8, 1.6, 0.2, 2); win(8, 25.8, 0.9, 1.8, 0.6); win(8, 30.6, 0.9, 1.8, 0.2, 2); }
  win(14, 36, 1.25, 2.7, 0); if (near) win(14, 40.3, 0.9, 1.7, PI / 14);
  // corbel table and arcaded storey
  b.mat(K.Ashlar, 0xbfb196); b.lathe([[8.0, 43.6], [8.45, 44.3], [8.45, 44.8]], seg); if (near) b.around(42, 8.2, () => b.box(0, 43.2, 0, 0.42, 1.15, 0.7, 0.03)); b.mat(K.Rubble, tint(st, 1.03)); const n = near ? 14 : 14, r2 = 8.05; b.drum(r2, n, 44.8, 50.4, () => ({ y: 1, w: 1.75, h: 3.5, arch: 'round', depth: 0.6, fill: 'glass', frame: 0.3, frameK: K.Brick, frameCol: 0xa9715a, bars: true }), { pil: 0.5, pilOut: 0.18 });
  // gallery
  b.mat(K.Ashlar, 0xc7bba3); b.lathe([[r2, 50.2], [r2 + 0.5, 50.7], [r2 + 1.35, 51.3], [r2 + 1.35, 51.7], [6.2, 51.7]], seg); if (near) { b.around(48, r2 + 0.75, () => b.box(0, 50.3, 0, 0.3, 1, 1.0, 0.03)); b.mat(K.Iron, 0x2c3331); b.around(96, r2 + 1.22, () => b.box(0, 51.7, 0, 0.045, 1.1, 0.045)); for (const y of [52.2, 52.8]) b.lathe([[r2 + 1.19, y], [r2 + 1.25, y], [r2 + 1.25, y + 0.07], [r2 + 1.19, y + 0.07], [r2 + 1.19, y]], seg); }
  b.mat(K.Plaster, 0xcdbfa4); b.drum(6.5, 12, 51.7, 55.6, () => ({ y: 0.25, w: 1.9, h: 2.9, arch: 'round', depth: 0.4, fill: 'glass', frame: 0.2, frameCol: 0xb9a98a, bars: true }), {}); b.lathe(cornice(0.4, 0.4).map(([a, y]) => [6.55 + a, y + 55.3] as P2), seg);
  b.as(K.Lead, 0x77838a, () => { b.lathe([[7.2, 55.5], [7.15, 55.75], [5.4, 57.6], [0.35, 64.2]], seg, { crease: 0.95 }); b.lathe([[7.2, 55.5], [6.4, 55.6]].reverse() as P2[], seg); }); b.at(0, 64, 0, 0, () => b.finial('balls', 3.2));
  // portal with a short flight of steps
  b.at(0, 0, -8.5, PI, () => { b.mat(K.Marble, 0xd9d3c4); b.box(0, -2, 0.7, 3.4, 5.9, 1.5, 0.06); b.applied({ x: 0, y: 1, w: 1.6, h: 2.7, arch: 'round', fill: 'door', frame: 0.22 }, 1.47); for (let i = 0; i < 5; i++) b.box(0, -2, 1.7 + i * 0.34, 3 + i * 0.3, 2.95 - i * 0.2, 0.36, 0.02); });
}

export function maiden(b: Builder) {
  const white = 0xe4dac6, tile = 0xa8543a, near = b.near; b.flood = 1;
  // islet: rubble apron and paved quay
  const isle = chamfer(42, 34, 7, 0, 1); b.mat(K.Rock, 0x8d877b); b.mould(isle, true, [[5, -6], [3.4, -1.4], [1.8, 0.1], [0.3, 0.9]]); b.mat(K.Ashlar, 0xb9ae98); b.mould(isle, true, [[0.3, -1], [0.25, 1.5], [0, 1.6], [0, 1.75]]); b.mat(K.Paving, 0xbdb3a0); b.slab(isle, 1.75); b.mat(K.Ashlar, 0xb9ae98); b.box(0, -4, -18.4, 7, 5.3, 5, 0.06);
  if (near) { b.mat(K.Iron, 0x2c3331); const p = chamfer(41, 33, 6.8, 0, 1); for (let i = 0; i < p.length; i++) { const a = p[i], c = p[(i + 1) % p.length], L = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.round(L / 1.6); for (let k = 0; k < n; k++) { const t = k / n, x = a[0] + (c[0] - a[0]) * t, z = a[1] + (c[1] - a[1]) * t; if (Math.abs(x) < 3 && z < -10) continue; b.box(x, 1.75, z, 0.07, 1, 0.07); if (!(Math.abs(x + (c[0] - a[0]) / n) < 3 && z < -10)) for (const y of [2.2, 2.7]) b.beam([x, y, z], [x + (c[0] - a[0]) / n, y, z + (c[1] - a[1]) / n], 0.04); } } }
  const op = (y: number, w = 1.05, h = 1.7): Omit<Op, 'x'> => ({ y, w, h, arch: 'segment', depth: 0.35, frame: 0.16, frameCol: 0xcfc2a8, bars: true });
  b.at(0, 1.75, 0, 0, () => {
    const block = (x: number, z: number, w: number, d: number, h: number, roof: number, two: boolean) => b.at(x, 0, z, 0, () => { b.mat(K.Ashlar, white); b.mould(rect(w, d), true, plinthP(0.7, 0.12)); b.sides(w, d, (s, len) => { const n = Math.max(1, Math.round(len / 3.4)); b.wall(len, h, [...row(len, n, op(1.3), 0.5), ...(two ? row(len, n, op(4.9, 0.95, 1.5), 0.5) : [])]); void s; }); b.mould(rect(w, d), true, cornice(0.4, 0.3).map(([a, y]) => [a, y + h - 0.2])); if (roof) b.as(K.Pantile, tile, () => b.hip(w, d, h + 0.15, roof, 0.45)); else { b.mat(K.Ashlar, white); b.slab(rect(w, d), h); b.sides(w, d, (_s, len) => b.at(0, h, -0.2, 0, () => b.merlons(len, 0.9, 1, 0.4, 'square', 0.6))); } });
    block(2, 4.2, 9.4, 15, 8.4, 2.3, true); block(-6.4, 2.6, 7.6, 18, 5.4, 1.8, false); block(9.4, 2.6, 5.4, 18, 4.6, 0, false);
    // tower
    b.at(0.7, 0, -4.4, 0, () => {
      b.mat(K.Ashlar, tint(white, 1.03)); const w = 6.6; b.mould(rect(w, w), true, plinthP(1, 0.2)); b.sides(w, w, (s, len) => b.wall(len, 15, [...(s === 0 ? [{ x: 0, y: 0, w: 1.5, h: 2.6, arch: 'round' as const, fill: 'door' as const, depth: 0.4, frame: 0.25, frameCol: MARBLE }] : row(len, 2, op(1.4))), ...row(len, 2, op(6.4)), ...row(len, 2, op(11))])); for (const y of [4.8, 9.8]) b.mould(rect(w, w), true, stringc(0.26, 0.12).map(([a, q]) => [a, q + y]));
      b.mould(rect(w, w), true, [[0, 14.4], [0.5, 14.8], [1.15, 15.4], [1.15, 15.75]]); b.slab(rect(w + 2.3, w + 2.3), 15.75); if (near) { b.sides(w + 1, w + 1, (_s, len) => { for (let i = 0; i < 9; i++) b.box(-len / 2 + ((i + 0.5) * len) / 9, 14.3, -0.1, 0.28, 1.1, 1, 0.03); }); b.mat(K.Iron, 0x2c3331); b.sides(w + 2.1, w + 2.1, (_s, len) => { for (let i = 0; i <= 26; i++) b.box(-len / 2 + (i * len) / 26, 15.75, 0, 0.045, 1.05, 0.045); for (const y of [16.2, 16.75]) b.beam([-len / 2, y, 0], [len / 2, y, 0], 0.06); }); }
      b.mat(K.Plaster, 0xeee7d8); b.drum(2.75, 8, 15.75, 19.4, () => ({ y: 0.5, w: 1.25, h: 2.3, arch: 'round', depth: 0.25, fill: 'glass', frame: 0.14, bars: true })); b.lathe(cornice(0.35, 0.45).map(([a, y]) => [2.75 + a, y + 19.2] as P2), 8, { flat: true });
      b.as(K.Lead, LEAD, () => { b.lathe([[3.3, 19.4], [3.25, 19.6], [2.6, 20.1]], 8, { flat: true }); b.dome(2.65, 2.7, b.q(16, 8), 'ottoman', { y: 20, rows: b.q(8, 4) }); b.lathe([[0.55, 22.3], [0.55, 23.1], [0.75, 23.15], [0.05, 24.1]], 8, { flat: true }); }); b.at(0, 24, 0, 0, () => b.finial('spike', 1.6)); b.mat(K.Plaster, 0xf4f1ea); if (near) b.lathe([[0.05, 15.75], [0.04, 24]], 6);
    });
  });
}
