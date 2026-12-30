/** Tokyo, Beijing, Himeji: timber halls, towers and a castle. Built with the roofs and frames of shrines/asia.ts. Local front is -z. */
import { eaveRing, frame, hallRoof, PAL, pagoda, podium, slope, stoneLantern, type Wood } from '../shrines/asia';
import { type Builder, K, type P2, PI, rect, TAU } from '../shrines/kit';
import { DEFAULT_STYLE } from '../../../core/style';

const RED: Wood = { ...PAL.JP[1], post: 0xb8402a, beam: 0xb2402b, tile: 0x7a7f82, tileK: K.GTile, ridge: 0x666b6f, rafter: 0xb8492f }, IMPERIAL: Wood = { ...PAL.CN[0], tile: 0xd79a2e }, WHITE_KEEP: Wood = { ...PAL.JP[0], wall: 0xf4f1e9, beam: 0xe9e5da, post: 0xf1eee6, rafter: 0xefebe1, tile: 0x8d9294, tileK: K.GTile, ridge: 0xdcdad3, lift: 0.55, curve: 0.4 };

/** paper lantern hanging from (0, y, 0): plain red with dark rings, nothing written on it */
function lantern(b: Builder, y: number, r: number, h: number, col = 0xc22a1c) {
  const n = b.q(28, 12), m = b.q(18, 6); b.as(K.Plaster, col, () => b.lathe(Array.from({ length: m * 2 + 1 }, (_, i) => { const t = i / (m * 2), e = Math.pow(Math.sin(PI * (0.12 + 0.76 * t)), 0.55); return [r * e * (i % 2 ? 1 : 0.972), y - h + h * t] as P2; }), n, { crease: 0.3 }));
  b.as(K.Copper, 0x2a2523, () => { for (const t of [0, 1]) b.lathe([[r * 0.35, y - h * (1 - t) - h * 0.05], [r * 0.66, y - h * (1 - t) - h * 0.05], [r * 0.7, y - h * (1 - t) + h * 0.05], [r * 0.35, y - h * (1 - t) + h * 0.05]], n); b.beam([0, y, 0], [0, y + 1.2, 0], 0.1); }); b.as(K.Gold, 0xc99a3c, () => { for (const t of [0.035, 0.965]) b.lathe([[r * 0.66, y - h + h * t - h * 0.012], [r * 0.73, y - h + h * t], [r * 0.66, y - h + h * t + h * 0.012]], n); });
}

/** main hall of Senso-ji: a very steep roof over a red frame, broad stairs under a porch */
export function sensoji(b: Builder) {
  const W = 34.6, D = 32.4, ph = 2.7, wh = 7.6, p = RED; b.flood = 0.85; podium(b, 44, 41, ph, 0xb9b3a7, { rail: true, railCol: p.post, stair: 21 }); frame(b, W, D, ph, wh, p, { bays: 7, doorAll: true });
  hallRoof(b, W, D, ph + wh + 0.6, 29.4 - ph - wh - 1.6, 5.2, 'irimoya', p);
  // porch over the stairs, on four tall posts
  b.at(0, 0, -D / 2 - 5, 0, () => { b.as(K.Timber, p.post, () => { for (const x of [-7.4, -2.6, 2.6, 7.4]) { b.at(x, 0, -1.6, 0, () => { b.box(0, 0, 0, 0.62, ph + wh - 1.6, 0.62, 0.06); b.as(K.Copper, 0x57685c, () => b.box(0, 0, 0, 0.8, 0.7, 0.8, 0.05)); }); } b.box(0, ph + wh - 2.6, -1.6, 17, 0.8, 0.5, 0.03); b.box(0, ph + wh - 1.6, -1.6, 18, 0.45, 0.7, 0.03); });
    slope(b, { E: 11.4, T: 11.4, D0: 4.4, D1: -5.4, y: ph + wh - 1.4, rise: 4.6, lift: 0.5, curve: 0.45, half: PI / 4, flare: 0, under: 1.8, p }); b.at(0, 0, 0, PI, () => slope(b, { E: 11.4, T: 11.4, D0: 4.4, D1: -5.4, y: ph + wh - 1.4, rise: 4.6, lift: 0.5, curve: 0.45, half: PI / 4, flare: 0, under: 1.8, p })); });
  b.at(0, 0, -D / 2 - 3.4, 0, () => lantern(b, ph + wh - 1.9, 1.75, 4.2)); if (b.near) for (const e of [-1, 1]) for (const z of [0, 5]) b.at(e * 15.5, 0, -D / 2 - 12.5 - z, 0, () => b.at(0, 0, 0, 0, () => stoneLantern(b), 1.5));
}
/** Thunder gate: eight posts, guardians' cages at the sides, the big lantern in the passage */
export function kaminarimon(b: Builder) {
  const near = b.near, p = RED, W = 11.4, D = 5.6, h = 6.1; b.flood = 1; b.as(K.Paving, 0xaaa69c, () => b.box(0, -1.5, 0, W + 2.4, 1.62, D + 2.6, 0.03)); b.mat(K.Timber, p.post);
  for (const x of [-5.7, -2.5, 2.5, 5.7]) for (const z of [-D / 2, 0, D / 2]) b.at(x, 0.1, z, 0, () => { b.as(K.Ashlar, 0x9d9a90, () => b.box(0, 0, 0, 1.1, 0.35, 1.1, 0.06)); b.lathe([[0.4, 0.35], [0.38, h]], b.q(16, 6)); b.as(K.Copper, 0x3b3f3c, () => b.lathe([[0.43, 0.36], [0.43, 0.8]], b.q(16, 6))); });
  for (const z of [-D / 2, D / 2]) { b.box(0, 4.75, z, W + 0.6, 0.5, 0.34, 0.03); b.box(0, 5.65, z, W + 1.2, 0.42, 0.42, 0.03); b.box(0, 6.4, z, W + 1.8, 0.4, 0.55, 0.03); b.as(K.Plaster, p.wall, () => b.box(0, 5.25, z, W, 0.42, 0.12)); }
  for (const x of [-5.7, -2.5, 2.5, 5.7]) { b.box(x, 5.65, 0, 0.42, 0.42, D + 1.6, 0.03); if (near) for (const z of [-D / 2, D / 2]) for (let k = 0; k < 3; k++) { b.box(x, 6 + k * 0.24, z, 0.9 + k * 0.7, 0.18, 0.26, 0.02); b.box(x, 6 + k * 0.24, z, 0.26, 0.18, 0.9 + k * 0.7, 0.02); } }
  // cages: plaster back walls, a dark figure behind a green lattice, front and back
  for (const e of [-1, 1]) { b.as(K.Plaster, p.wall, () => { b.box(e * 5.6, 0.4, 0, 0.12, 4.4, D - 0.3); b.box(e * 2.55, 0.4, 0, 0.12, 4.4, D - 0.3); b.box(e * 4.1, 0.4, 0, 2.9, 4.4, 0.12); }); for (const f of [0, 1]) b.at(0, 0, 0, f * PI, () => b.at(e * 4.1, 0.4, D / 2, 0, () => { b.as(K.Timber, p.post, () => { b.box(0, 0, -0.1, 3.2, 1, 0.2, 0.03); b.box(0, 3.95, -0.1, 3.2, 0.4, 0.2, 0.03); }); b.as(K.Copper, 0x3f7a5e, () => { for (let i = 0; i <= b.q(11, 4); i++) b.box(-1.3 + (i * 2.6) / b.q(11, 4), 1, -0.1, 0.055, 2.95, 0.055); if (near) for (let i = 0; i < 4; i++) b.box(0, 1.3 + i * 0.75, -0.1, 2.7, 0.05, 0.05); });
      if (near) b.as(K.Carved, f ? 0x5e4030 : 0x4c332a, () => { b.box(0, 0.2, -1.3, 1.9, 0.9, 1.2, 0.15); b.at(0, 1, -1.3, 0, () => { b.lathe([[0.75, 0], [0.62, 0.7], [0.5, 1.1], [0.66, 1.7], [0.6, 2], [0.2, 2.15]], 12, { mod: (a) => 1 + 0.16 * Math.abs(Math.sin(a)) }); for (const q of [-1, 1]) b.tube([[q * 0.62, 1.8, 0], [q * 0.98, 1.25, 0.15], [q * 0.72, 0.9, 0.5]], [0.24, 0.2, 0.15], 6); }); b.at(0, 3.45, -1.3, 0, () => b.lathe([[0.1, -0.3], [0.3, -0.05], [0.26, 0.25], [0, 0.42]], 10)); }); })); }
  hallRoof(b, W, D, 7, 11.4 - 7.4, 2.9, 'gable', p); lantern(b, 5.5, 1.65, 3.6); for (const e of [-1, 1]) b.at(e * 4.1, 0, -D / 2 - 0.9, 0, () => { b.as(K.Copper, 0x2f2b29, () => { b.lathe([[0.2, 3], [0.42, 3.15], [0.42, 4.3], [0.62, 4.45], [0.1, 4.75]], 6, { flat: true }); b.beam([0, 4.7, 0], [0, 6.3, 0], 0.05); }); });
  for (const f of [0, 1]) b.at(0, 5.5, 0, f * PI, () => { b.as(K.Timber, 0x2c2a2c, () => b.box(0, -0.15, D / 2 + 0.42, 3.4, 1.25, 0.16, 0.04)); b.as(K.Gold, 0xc99a3c, () => { for (const y of [-0.16, 1.02]) b.box(0, y, D / 2 + 0.46, 3.5, 0.09, 0.2); for (const x of [-1.7, 1.7]) b.box(x, -0.15, D / 2 + 0.46, 0.09, 1.25, 0.2); }); });
}
/** inner gate: two storeys, five bays, three of them open */
export function hozomon(b: Builder) {
  const p = RED, W = 21.4, D = 8.4, h = 7.6; b.flood = 1; b.as(K.Paving, 0xaaa69c, () => b.box(0, -1.5, 0, W + 3, 1.75, D + 3, 0.03)); b.mat(K.Timber, p.post);
  for (const x of [-10.7, -6.9, -2.7, 2.7, 6.9, 10.7]) for (const z of [-D / 2, 0, D / 2]) b.at(x, 0.2, z, 0, () => { b.as(K.Ashlar, 0x9d9a90, () => b.box(0, 0, 0, 1.3, 0.3, 1.3, 0.06)); b.lathe([[0.48, 0.3], [0.46, h]], b.q(16, 6)); if (b.near) for (let k = 0; k < 3; k++) { b.box(0, h - 0.5 + k * 0.28, 0, 1 + k * 0.8, 0.2, 0.3, 0.02); b.box(0, h - 0.5 + k * 0.28, 0, 0.3, 0.2, 1 + k * 0.8, 0.02); } });
  for (const z of [-D / 2, 0, D / 2]) { b.box(0, h - 1.9, z, W + 0.8, 0.55, 0.36, 0.03); b.box(0, h - 0.7, z, W + 1.2, 0.5, 0.46, 0.03); b.as(K.Plaster, p.wall, () => b.box(0, h - 1.4, z, W, 0.72, 0.12)); }
  for (const e of [-1, 1]) { b.as(K.Plaster, p.wall, () => { b.box(e * 8.8, 0.3, 0, 3.6, h - 2, 0.14); b.box(e * 6.95, 0.3, 0, 0.14, h - 2, D); b.box(e * 10.65, 0.3, 0, 0.14, h - 2, D); }); for (const z of [-D / 2, D / 2]) b.as(K.Copper, 0x3f7a5e, () => { for (let i = 0; i <= b.q(12, 4); i++) b.box(e * 8.8 - 1.5 + (i * 3) / b.q(12, 4), 0.3, z, 0.06, h - 2, 0.06); }); for (const z of [-D / 2, D / 2]) b.box(e * 8.8, 0.2, z, 3.4, 1.2, 0.24, 0.03); }
  const y1 = h + 0.7; eaveRing(b, W / 2 + 4.2, D / 2 + 4, W / 2 - 0.9, D / 2 - 0.7, y1, 2.3, p, W / 2, D / 2); const w2 = W - 2.2, d2 = D - 1.6, y2 = y1 + 2.5; b.box(0, y2 - 0.3, 0, w2 + 2.4, 0.35, d2 + 2.4, 0.03, { bottom: true });
  b.sides(w2 + 2.2, d2 + 2.2, (_s, l) => { for (const y of [0.45, 0.95]) b.box(0, y2 + y, 0, l + 0.3, 0.12, 0.13); const n = Math.round(l / 1.6); for (let i = 0; i <= n; i++) b.box(-l / 2 + (i * l) / n, y2, 0, 0.13, 1.05, 0.13); }); frame(b, w2, d2, y2, 3.2, p, { bays: 5 }); hallRoof(b, w2, d2, y2 + 3.8, 21.7 - y2 - 4.5, 4.6, 'irimoya', p);
  lantern(b, h - 1.6, 1.45, 3.5); for (const e of [-1, 1]) b.at(e * 4.8, 0, 0, 0, () => { b.as(K.Copper, 0x35302d, () => { b.lathe([[0.3, h - 5], [0.75, h - 4.7], [0.75, h - 2.7], [1.05, h - 2.45], [0.2, h - 1.9]], 8, { flat: true }); b.beam([0, h - 2, 0], [0, h - 0.7, 0], 0.08); }); });
}
/** five storeys on the low hall that carries them, rings on the mast */
export function sensoPagoda(b: Builder) {
  const p = RED, h = 5.2; b.flood = 1; b.as(K.Ashlar, 0xb9b3a7, () => b.box(0, -1.5, 0, 18.4, 2.1, 18.4, 0.05)); frame(b, 16.6, 16.6, 0.6, h - 1.2, p, { bays: 5, brackets: false }); b.as(K.Paving, 0xb0aa9e, () => b.box(0, h - 0.5, 0, 18.4, 0.55, 18.4, 0.04, { bottom: true })); b.as(K.Timber, p.post, () => b.sides(17.8, 17.8, (_s, l) => { for (const y of [0.5, 0.95]) b.box(0, h + y, 0, l, 0.12, 0.13); for (let i = 0; i <= 10; i++) b.box(-l / 2 + (i * l) / 10, h, 0, 0.14, 1.1, 0.14); }));
  b.at(0, h, 0, 0, () => pagoda({ b, near: b.near, w: 15, d: 15, h: 53.3 - h, r: () => 0.99, cc: 'JP', style: DEFAULT_STYLE, towers: [], name: '', kind: 'pagoda' })); b.flood = 1;
}

// ---------------------------------------------------------------- Beijing
/** marble balustrade along a plan outline; gaps [from, to] in x are left open where stairs arrive on edges across the axis */
function balustrade(b: Builder, p: P2[], y: number, gaps: [number, number][] = [], pitch = 2) {
  const near = b.near, seg = (x0: number, z0: number, x1: number, z1: number) => { const l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.4) return; b.at((x0 + x1) / 2, y, (z0 + z1) / 2, Math.atan2(-(z1 - z0), x1 - x0), () => { b.box(0, 0.08, 0, l, near ? 0.62 : 0.95, 0.12); if (near) b.box(0, 0.86, 0, l, 0.14, 0.17); const n = Math.max(1, Math.round(l / (near ? pitch : pitch * 4))); for (let i = 0; i <= n; i++) { const x = -l / 2 + (i * l) / n; if (near) { b.box(x, 0, 0, 0.23, 1.45, 0.23, 0, { bottom: false }); } else b.box(x, 0, 0, 0.26, 1.5, 0.26, 0, { bottom: false }); } }); };
  p.forEach((a, i) => { const c = p[(i + 1) % p.length]; if (Math.abs(a[1] - c[1]) > 0.2 || !gaps.length) { seg(a[0], a[1], c[0], c[1]); return; } const s = Math.sign(c[0] - a[0]), lo = Math.min(a[0], c[0]), hi = Math.max(a[0], c[0]); let x = lo; for (const [g0, g1] of gaps) { if (g1 < lo || g0 > hi) continue; if (s > 0) seg(x, a[1], g0, a[1]); else seg(g0, a[1], x, a[1]); x = g1; } if (s > 0) seg(x, a[1], hi, a[1]); else seg(hi, a[1], x, a[1]); });
}
/** flight in front of an edge at z = 0 of the wall frame: foot at z = run, head at height h */
function flight(b: Builder, w: number, run: number, h: number, carved = false) {
  const n = Math.max(3, Math.round(h / (b.near ? 0.19 : 0.7))), t = run / n; for (let i = 0; i < n; i++) b.box(0, -0.6, run - (i + 0.5) * t, w, 0.6 + ((i + 1) * h) / n, t + 0.01, 0, { bottom: false }); for (const e of [-1, 1]) b.at(e * (w / 2 + 0.22), 0, 0, -PI / 2, () => { b.plate(([[0, -0.6], [run + 0.5, -0.6], [run + 0.5, 0.2], [0, h + 0.15]] as P2[]), 0.44); if (b.near) b.plate(([[0, h + 0.3], [run + 0.3, 0.35], [run + 0.3, 1.05], [0, h + 1.05]] as P2[]), 0.13); });
  if (carved) b.as(K.Carved, 0xd9d4c8, () => b.quad([-w * 0.2, 0.12, run + 0.1], [w * 0.2, 0.12, run + 0.1], [w * 0.2, h + 0.12, 0], [-w * 0.2, h + 0.12, 0]));
}
/** hall with two eaves on its own low podium */
function doubleHall(b: Builder, w: number, d: number, h: number, bays: number, kind: 'hip' | 'irimoya', p: Wood) {
  const s = h / 27, wall = 8.4 * s, over = 3.3 * s, in_ = 2.4 * s, y0 = 0.9; b.as(K.Marble, 0xcfc9bb, () => { b.box(0, -0.5, 0, w + 5, 1.4, d + 5, 0.05); }); frame(b, w, d, y0, wall, p, { bays, doorAll: true }); const y1 = y0 + wall + 0.55; eaveRing(b, w / 2 + over, d / 2 + over, w / 2 - in_, d / 2 - in_, y1, 2.9 * s, p, w / 2, d / 2);
  const w2 = w - in_ * 2, d2 = d - in_ * 2, y2 = y1 + 2.7 * s, uh = 2.6 * s; b.as(K.Mosaic, 0x2a5f8a, () => b.mould(rect(w2, d2), true, [[0, y2 - 0.6], [0, y2 + uh]])); if (b.near) b.as(K.Timber, 0x2f7a63, () => b.sides(w2, d2, (_s, l) => { const n = Math.round(l / 1.5); for (let i = 0; i <= n; i++) { b.box(-l / 2 + (i * l) / n, y2 + uh * 0.5, 0.25, 0.5, uh * 0.22, 0.6); b.box(-l / 2 + (i * l) / n, y2 + uh * 0.74, 0.45, 0.85, uh * 0.22, 1); } })); hallRoof(b, w2, d2, y2 + uh, h - y2 - uh - 0.9, over * 1.05, kind, p);
}
/** The three great halls of the Forbidden City on their marble terrace; origin in the middle of the Hall of Supreme Harmony */
export function harmony(b: Builder) {
  const H3 = 2.72, lv: [X: number, W: number, F: number, zN: number, za: number, zb: number, zc: number, zf: number][] = [[66.5, 36.5, 44, 153.5, 72.5, 43.3, -40.3, -76], [59, 28, 38.5, 147, 77.8, 37.3, -35, -66.6], [53.3, 22, 32.7, 141, 82.6, 31.9, -28.2, -59]]; b.flood = 0.75;
  const gaps: [number, number][] = [[-12.6, -7.6], [-5.2, 5.2], [7.6, 12.6]]; b.mat(K.Marble, 0xcfc9bb);
  lv.forEach(([X, W, F, zN, za, zb, zc, zf], i) => { const y = i * H3, p: P2[] = [[-X, zN], [X, zN], [X, za], [W, za], [W, zb], [X, zb], [X, zc], [F, zc], [F, zf], [-F, zf], [-F, zc], [-X, zc], [-X, zb], [-W, zb], [-W, za], [-X, za]];
    b.mould(p, true, [[0.3, i ? y - 0.2 : -2.5], [0.3, y + 0.35], [0.05, y + 0.55], [0, y + 0.9], [0, y + 1.7], [0.1, y + 1.95], [0.32, y + 2.2], [0.32, y + H3], [-0.4, y + H3]]); b.as(K.Paving, 0xc4beb1, () => b.slab(p, y + H3 - 0.01)); balustrade(b, p, y + H3, gaps);
    if (b.near) p.forEach((a, k) => { const c = p[(k + 1) % p.length], l = Math.hypot(c[0] - a[0], c[1] - a[1]), n = Math.floor(l / 6); for (let j = 0; j < n; j++) { const t = (j + 0.5) / n; b.at(a[0] + (c[0] - a[0]) * t, y + 2.35, a[1] + (c[1] - a[1]) * t, Math.atan2(-(c[1] - a[1]), c[0] - a[0]), () => b.box(0, 0, 0.7, 0.3, 0.26, 0.9, 0.06)); } }); // dragon heads drain the terraces
    for (const f of [0, 1]) for (const [k, [g0, g1]] of gaps.entries()) b.at(0, y, 0, f ? 0 : PI, () => b.at((g0 + g1) / 2, 0, f ? zN + 0.3 : -zf + 0.3, 0, () => flight(b, g1 - g0 - 0.9, i ? 4.8 : 7.5, H3, k === 1))); });
  const y = H3 * 3; b.at(0, y, 0, 0, () => doubleHall(b, 60, 33.4, 28, 11, 'hip', IMPERIAL)); b.at(0, y, 123, 0, () => doubleHall(b, 46.6, 21, 23, 9, 'irimoya', IMPERIAL));
  b.at(-0.8, y, 64.4, 0, () => { b.as(K.Marble, 0xcfc9bb, () => b.box(0, -0.5, 0, 25, 1.3, 25, 0.05)); const q = 20.4; frame(b, q, q, 0.8, 6.6, IMPERIAL, { bays: 5, doorAll: true }); const e = q / 2 + 3; for (let s = 0; s < 4; s++) b.at(0, 0, 0, s * PI / 2, () => slope(b, { E: e, T: 0.5, D0: e, D1: 0.5, y: 7.9, rise: 8.6, lift: 1, curve: 0.55, half: PI / 4, flare: 0.35, hips: true, under: q / 2, p: IMPERIAL })); b.as(K.Gold, 0xe0b04a, () => b.lathe([[0.7, 16.3], [0.8, 16.7], [0.5, 17], [1.05, 17.8], [0.9, 18.6], [0, 19.1]], b.q(18, 8))); });
  // gilt vats and bronze incense burners on the upper landings
  if (b.near) for (const e of [-1, 1]) for (let k = 0; k < 4; k++) b.at(e * (16 + k * 4.6), y, -50 + (k % 2) * 5, 0, () => b.as(K.Copper, 0x4f5a50, () => { b.lathe([[0.4, 0], [0.55, 0.5], [0.85, 0.9], [0.95, 1.4], [0.8, 1.5]], 14); b.lathe([[1, 1.95], [0.5, 2.35], [0.15, 2.9], [0, 3]], 14); b.around(4, 0.75, () => b.box(0, 1.45, 0, 0.09, 0.55, 0.09)); }));
}
/** Hall of Prayer for Good Harvests: three round roofs of blue tiles over three round terraces */
export function heaven(b: Builder) {
  const near = b.near, seg = b.q(72, 28), H = 1.9, R = [45.3, 39.9, 34.6]; b.flood = 1; b.mat(K.Marble, 0xd3cdc0);
  R.forEach((r, i) => { const y = i * H; b.lathe([[r + 0.3, i ? y - 0.1 : -2.5], [r + 0.3, y + 0.3], [r, y + 0.55], [r, y + 1.2], [r + 0.3, y + 1.5], [r + 0.3, y + H], [r - 0.3, y + H]], seg); b.as(K.Paving, 0xcac4b8, () => b.lathe([[r - 0.3, y + H], [i < 2 ? R[i + 1] - 0.5 : 0, y + H]], seg));
    const n = near ? 72 - i * 8 : 24, a = TAU / n, w = 2 * r * Math.sin(a / 2); for (let k = 0; k < n; k++) { const q = (k + 0.5) * a, open = near && Math.abs(((q + PI / 2) % PI) - PI / 2) < 0.16; if (open) continue; b.at(Math.sin(q) * r * Math.cos(a / 2), y + H, Math.cos(q) * r * Math.cos(a / 2), q, () => { b.box(0, 0.06, 0, w, near ? 0.6 : 0.95, 0.12); if (near) { b.box(0, 0.84, 0, w, 0.13, 0.17); for (const e of [-1, 1]) if (e > 0 || Math.abs(((q - a + PI / 2) % PI) - PI / 2) < 0.16) b.box((e * w) / 2, 0, 0, 0.24, 1.4, 0.24, 0.03); } }); }
    for (const f of [0, PI]) for (const [x, ww] of [[0, 5.6], [-5.4, 3.6], [5.4, 3.6]] as const) b.at(0, y, 0, f, () => b.at(x, 0, Math.sqrt(r * r - x * x) - 0.1, 0, () => flight(b, ww, 4.4, H, x === 0))); });
  b.at(0, H * 3, 0, 0, () => {
    const p = IMPERIAL, rb = 12.2, n = 12, wh = 7.2, blue = 0x1f3763, pr = 0.5; b.lathe([[16.6, 0], [16.6, 0.5], [0, 0.5]], seg); b.as(K.Timber, p.post, () => b.around(n, rb, () => { b.lathe([[pr, 0.5], [pr * 0.95, wh]], b.q(16, 6)); b.as(K.Marble, 0xd3cdc0, () => b.lathe([[pr * 1.6, 0.5], [pr * 1.5, 0.75], [pr * 1.1, 0.8]], b.q(14, 6))); }, PI / n));
    b.around(n, rb * Math.cos(PI / n), (i) => { const w = 2 * rb * Math.sin(PI / n) - pr * 1.6; b.as(K.Door, 0x9a3527, () => b.quad([-w / 2, 0.5, -0.1], [w / 2, 0.5, -0.1], [w / 2, 2, -0.1], [-w / 2, 2, -0.1])); b.as(K.Lattice, 0xb0402c, () => b.quad([-w / 2, 2, -0.1], [w / 2, 2, -0.1], [w / 2, wh - 1.5, -0.1], [-w / 2, wh - 1.5, -0.1])); b.as(K.Mosaic, 0x2c5f86, () => b.box(0, wh - 1.5, 0, w + 1.2, 3.35, 0.3)); b.as(K.Gold, 0xc99a3c, () => { for (let k = -2; k <= 2; k++) b.box((k * w) / 5 + 0, 0.5, -0.04, 0.09, wh - 2, 0.1); b.box(0, 2, -0.02, w, 0.14, 0.12); b.box(0, wh - 1.6, 0.05, w + 0.3, 0.12, 0.34); }); void i; });
    // painted drums and bracket rings under each roof
    const roof = (y: number, Re: number, r1: number, rise: number, cu: number) => { const m = b.q(9, 4), P = (t: number): P2 => [Re + (r1 - Re) * t, y + rise * ((1 - cu) * t + cu * t * t)], pts = Array.from({ length: m + 1 }, (_, i) => P(i / m)); b.as(K.GTile, blue, () => b.lathe(pts, b.q(96, 32), { crease: 0.2, u: Re })); b.as(K.Timber, 0x2f7a63, () => b.lathe([[Re - 0.1, y - 0.42], [Re, y - 0.3], [Re, y + 0.02]], b.q(96, 32))); b.as(K.GTile, 0xc58a2c, () => b.lathe([[Re + 0.02, y - 0.12], [Re + 0.08, y - 0.02], [Re - 0.02, y + 0.06]], b.q(96, 32))); };
    const under = (y: number, r0: number, Re: number) => { b.as(K.Rafters, 0x3b7d66, () => b.inside(() => b.lathe([[r0, y + 0.9], [Re - 0.1, y - 0.42]].reverse() as P2[], b.q(96, 32), { u: Re * 0.7 }))); if (near) b.as(K.Timber, 0x2b6f8e, () => b.around(Math.round(r0 * 3), r0 + 0.4, (i) => { b.box(0, y - 0.55, 0, 0.5, 0.24, 0.9); b.box(0, y - 0.28, 0.35, i % 2 ? 0.8 : 0.55, 0.24, 1.3); })); };
    under(wh + 0.9, rb, 16.2); roof(wh + 0.9, 16.2, 9.6, 3.7, 0.4); b.as(K.Mosaic, 0x2c5f86, () => b.lathe([[9.9, wh + 4], [9.9, wh + 7.95]], seg)); under(wh + 7, 9.9, 13.3); roof(wh + 7, 13.3, 7.3, 3.5, 0.4); b.as(K.Mosaic, 0x2c5f86, () => b.lathe([[7.6, wh + 10], [7.6, wh + 13.75]], seg)); under(wh + 12.8, 7.6, 10.8); roof(wh + 12.8, 10.8, 0.7, 9.4, 0.5);
    b.as(K.Gold, 0xe5b54c, () => b.lathe([[0.9, wh + 21.9], [1.1, wh + 22.3], [0.75, wh + 22.8], [1.35, wh + 23.7], [1.2, wh + 24.6], [0.4, wh + 25.1], [0, wh + 25.3]], b.q(24, 10))); b.at(0, wh + 7.3, -10.6, PI, () => { b.as(K.Timber, 0x20386e, () => b.box(0, -1.9, 0.4, 1.7, 2.7, 0.2, 0.05), 0.5); b.as(K.Gold, 0xc99a3c, () => b.box(0, -2.05, 0.34, 2, 3, 0.16, 0.05)); });
  });
}

// ---------------------------------------------------------------- Himeji
/** white plastered storey with barred windows */
function keepStorey(b: Builder, w: number, d: number, y: number, h: number, wins = true) {
  b.as(K.Plaster, 0xf4f1e9, () => b.mould(rect(w, d), true, [[0, y], [0, y + h]])); b.as(K.Plaster, 0xe6e2d8, () => b.mould(rect(w, d), true, [[0, y + h - 0.7], [0.14, y + h - 0.66], [0.14, y + h - 0.2], [0, y + h - 0.16]]));
  if (wins) b.sides(w, d, (_s, l) => { const n = Math.max(1, Math.round(l / 4.4)); for (let i = 0; i < n; i++) b.at(-l / 2 + ((i + 0.5) * l) / n, y + h * 0.34, 0, 0, () => { b.as(K.Dark, 0x241d18, () => b.quad([-0.8, 0, 0.03], [0.8, 0, 0.03], [0.8, 1.15, 0.03], [-0.8, 1.15, 0.03])); if (b.near) b.as(K.Plaster, 0xf4f1e9, () => { for (let k = -2; k <= 2; k++) b.box(k * 0.32, 0, 0.06, 0.15, 1.15, 0.12); b.box(0, 1.15, 0.08, 1.9, 0.12, 0.22); b.box(0, -0.12, 0.08, 1.9, 0.12, 0.22); }); }); });
}
/** triangular gable riding on a skirt roof: ridge runs outwards, face at z = 0 of the wall frame */
function hafu(b: Builder, w: number, h: number, depth: number, p: Wood) {
  b.at(0, 0, -depth / 2, 0, () => { b.as(K.Pantile, p.tile, () => b.gable(w, depth, 0, h, 0.35, { verge: 0.55, t: 0.22 })); b.as(K.Plaster, p.wall, () => b.face([[-w / 2, 0], [w / 2, 0], [0, h - 0.05]], [], depth / 2)); if (b.near) { b.as(K.Plaster, 0xffffff, () => { for (const e of [-1, 1]) b.beam([(e * (w + 0.7)) / 2, -0.28, depth / 2 + 0.52], [0, h + 0.02, depth / 2 + 0.52], 0.12, 0.42); }); b.as(K.Dark, 0x3a322b, () => b.box(0, h * 0.2, depth / 2, Math.min(1.5, w * 0.16), h * 0.24, 0.08)); b.as(K.Plaster, p.ridge, () => { b.box(0, h + 0.1, 0.1, 0.4, 0.45, depth + 0.9, 0.05); b.box(0, h + 0.05, depth / 2 + 0.6, 0.6, 0.85, 0.2, 0.06); }); } });
}
/** curved gable like a bow over the middle of an eave */
function karahafu(b: Builder, w: number, h: number, depth: number, p: Wood) {
  const n = b.q(20, 6), f = (x: number) => h * Math.pow(0.5 + 0.5 * Math.cos((x / (w / 2)) * PI), 0.8); b.as(K.Pantile, p.tile, () => b.surface(n, 1, (i, j) => { const x = (i / n - 0.5) * w; return [x, f(x) + 0.2, j ? -depth : 0.5, x, j * depth]; })); b.as(K.Plaster, 0xffffff, () => { const o: P2[] = []; for (let i = 0; i <= n; i++) { const x = (0.5 - i / n) * w; o.push([x, f(x) + 0.2]); } b.face([...o, [-w / 2, -0.12], [w / 2, -0.12]], [], 0.5); });
}
/** White Heron: main keep on its stone base, three small keeps and the galleries between them */
export function himeji(b: Builder) {
  const p = WHITE_KEEP, stone = 0x9b9486; b.flood = 1;
  const base = (w: number, d: number, h: number, flare: number) => b.as(K.Rubble, stone, () => { const n = b.q(7, 3), r: { p: P2[]; y: number }[] = [{ p: rect(w + flare * 2, d + flare * 2), y: -3 }]; for (let i = 0; i <= n; i++) { const t = i / n, e = flare * Math.pow(1 - t, 1.7); r.push({ p: rect(w + e * 2, d + e * 2), y: h * t }); } b.loft(r); b.slab(rect(w, d), h); });
  /** storeys [w, d, height of the wall]; skirts between them, hip-and-gable on top; ridge along x or z */
  const keep = (st: [number, number, number][], y0: number, over: number, top: number, turn = false, between?: (i: number, y: number, w: number, d: number, rise: number) => void) => { let y = y0; st.forEach(([w, d, h], i) => { keepStorey(b, w, d, y, h); const nx = st[i + 1]; y += h; if (nx) { const rise = Math.max(1.1, ((w - nx[0]) / 2 + over) * 0.62); eaveRing(b, w / 2 + over, d / 2 + over, nx[0] / 2 - 0.05, nx[1] / 2 - 0.05, y, rise, p, w / 2, d / 2); between?.(i, y, w, d, rise); y += rise * 0.55; } else b.at(0, 0, 0, turn ? PI / 2 : 0, () => hallRoof(b, turn ? d : w, turn ? w : d, y, top, over, 'irimoya', p)); }); };
  base(25.4, 19.2, 14.9, 3);
  keep([[25, 18.8, 4.6], [24.2, 18, 3.6], [20.6, 14.8, 3.5], [17, 12, 3.1], [14, 9.8, 5.1]], 14.9, 1.75, 5.2, false, (i, y, w, d, rise) => {
    if (i === 1) for (const e of [1, 3]) b.at(0, y + 0.3, 0, e * PI / 2, () => b.at(0, 0, w / 2 + 1, 0, () => hafu(b, 13.5, 6.4, 6.5, p)));
    if (i === 2) for (const e of [0, 2]) b.at(0, y + 0.25, 0, e * PI / 2, () => { for (const x of [-4.7, 4.7]) b.at(x, 0, d / 2 + 1, 0, () => hafu(b, 7.2, 3.3, 4.4, p)); });
    if (i === 1) for (const e of [0, 2]) b.at(0, y + 0.2, 0, e * PI / 2, () => b.at(0, 0, d / 2 + 1.1, 0, () => (e ? hafu(b, 8.6, 3.6, 4.6, p) : hafu(b, 6.5, 2.7, 3.6, p))));
    if (i === 3) { for (const e of [0, 2]) b.at(0, y + 0.05, 0, e * PI / 2, () => b.at(0, 0, d / 2 + 1.25, 0, () => karahafu(b, 6.4, 1.5, 3.4, p))); for (const e of [1, 3]) b.at(0, y + 0.2, 0, e * PI / 2, () => b.at(0, 0, w / 2 + 0.9, 0, () => hafu(b, 5.4, 2.5, 3.2, p))); } void rise; });
  const small: [number, number, number, boolean, number][] = [[-5.5, 24, 11, true, 0], [31, 23.5, 12.4, false, 1], [31, 4, 10.6, true, 0]];
  b.as(K.Rubble, stone, () => { for (const [x, z, w, d] of [[13, 24, 27, 9], [31, 14, 9, 12], [19.5, 4, 14, 8.5], [-5.5, 14, 8.5, 12]] as const) b.at(x, 0, z, 0, () => base(w, d, 8.6, 1.4)); });
  for (const [x, z, s, turn, big] of small) b.at(x, 0, z, 0, () => { base(s, s * 0.92, 9.4, 2.2); keep([[s - 0.3, s * 0.92 - 0.3, 4.2], [s - 1.5, s * 0.92 - 1.5, 2.9], [s - 4, s * 0.92 - 4, 2.7 + big * 0.6]], 9.4, 1.25, 3.3 + big * 0.6, turn, (i, y, w, d) => { if (i === 1) for (const e of [0, 1, 2, 3]) b.at(0, y + 0.15, 0, e * PI / 2, () => b.at(0, 0, (e % 2 ? w : d) / 2 + 0.7, 0, () => hafu(b, 3.8, 1.9, 2.4, p))); }); });
  for (const [x, z, w, d, r] of [[13, 24, 26, 7.4, 0], [31, 13.8, 11, 7.2, 1], [19.5, 4, 13, 7, 0], [-5.5, 14, 11, 7, 1]] as const) b.at(x, 8.6, z, r * PI / 2, () => { keepStorey(b, w, d, 0, 3.6); eaveRing(b, w / 2 + 1.1, d / 2 + 1.1, w / 2 - 0.3, d / 2 - 0.3, 3.6, 0.9, p, w / 2, d / 2); keepStorey(b, w - 0.7, d - 0.7, 4.2, 2.7); hallRoof(b, w - 0.7, d - 0.7, 6.9, 2.7, 1.1, 'gable', p); });
}
