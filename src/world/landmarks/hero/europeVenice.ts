/** Venice: the Rialto Bridge, and the canal wing of the Doge's Palace with the Bridge of Sighs. */
import { type Builder, K, type Op, type P2, type P3, PI } from '../shrines/kit';
import { cornice, row, stringc } from '../shrines/parts';
import { figure, lift } from './europe';
import { HUMPED, humpAt } from './table';

const WH = 0xe8e2d6, LEAD = 0x8f979a;
/** wall in the plane z, looking to +z (d = 1) or -z (d = -1); inside f the x axis is that of the model times d */
const facing = (b: Builder, z: number, d: number, f: () => void) => b.at(0, 0, z, d > 0 ? 0 : PI, f);

/**
 * One stone arch of 28.8 m, stairs over it in three lanes, two rows of arcaded shops between the lanes and an open portico on top.
 * x runs along the walk. The people follow the deck of the map, which src/geo/decks.ts bends to the same line (HUMPED).
 */
export function rialto(b: Builder) {
  const near = b.near, H = HUMPED[0], L = H.half + 0.6, M = H.level, W = 11.2, D = (x: number) => humpAt(H, x), top = H.top, A = 14.4, S = 0.3, C = 6.15, rise = C - S, R = (A * A + rise * rise) / (2 * rise), n = b.q(28, 12); b.flood = 0.9;
  const arc = (k = 0): P2[] => Array.from({ length: n + 1 }, (_, i) => { const x = A - (2 * A * i) / n, y = C - R + Math.sqrt(R * R - x * x), f = k / R; return [x * (1 + f), y + (y - C + R) * f] as P2; }); // from the right springing to the left one
  const curve = arc(), white = (f: () => void) => b.as(K.Marble, WH, f);
  b.mat(K.Marble, 0xddd5c7);
  for (const d of [1, -1]) facing(b, d * W, d, () => {
    b.face([[A, -3], [L, -3], [L, D(L)], [M, top], [-M, top], [-L, D(L)], [-L, -3], [-A, -3], ...curve.slice().reverse()] as P2[]);
    white(() => {
      b.stroke(arc(0.75), 1.3, 0, 0.28); b.stroke(arc(1.55), 0.24, 0, 0.42); if (near) for (let i = 1; i < 26; i++) { const x = -A + (2 * A * i) / 26, y = C - R + Math.sqrt(R * R - x * x), u = x / R, v = (y - C + R) / R; b.beam([x + u * 0.12, y + v * 0.12, 0.3], [x + u * 1.35, y + v * 1.35, 0.3], 0.07, 0.07); }
      b.box(0, C + 0.05, 0.25, 1.1, 1.5, 0.6);
      // figures in the spandrels: the angel, the Virgin, the two patrons of the city
      for (const s of [-1, 1]) { b.at(s * 11.9, 3.2, 0.35, 0, () => { b.box(0, -0.35, 0, 1.7, 0.35, 0.8); figure(b, 1.7); }); b.box(s * 18.8, 0.2, 0.06, 5.4, 0.35, 0.3); }
      // the walk hangs out on brackets, with a stone balustrade that climbs along
      for (const [x0, x1] of [[-L, -M], [-M, M], [M, L]]) {
        const y0 = D(x0), y1 = D(x1), k = (x: number) => y0 + ((x - x0) / (x1 - x0)) * (y1 - y0), len = x1 - x0; b.beam([x0, y0 - 0.12, 0.25], [x1, y1 - 0.12, 0.25], 0.9, 0.36); b.beam([x0, y0 + 0.22, 0.36], [x1, y1 + 0.22, 0.36], 0.34, 0.2); b.beam([x0, y0 + 1.12, 0.36], [x1, y1 + 1.12, 0.36], 0.42, 0.2);
        if (!near) { b.beam([x0, y0 + 0.6, 0.36], [x1, y1 + 0.6, 0.36], 0.12, 0.8); continue; }
        for (let i = 0, m = Math.round(len / 0.85); i < m; i++) { const x = x0 + ((i + 0.5) * len) / m; b.box(x, k(x) - 0.75, 0.22, 0.26, 0.5, 0.5); }
        for (let i = 0, m = Math.round(len / 0.42); i < m; i++) { const x = x0 + ((i + 0.5) * len) / m; b.at(x, k(x) + 0.22, 0.36, 0, () => b.lathe([[0.07, 0], [0.12, 0.3], [0.05, 0.62], [0.09, 0.84]], 5)); }
        for (let i = 0, m = Math.round(len / 3.2); i <= m; i++) { const x = x0 + (i * len) / m; b.box(x, k(x) - 0.1, 0.36, 0.46, 1.42, 0.5); }
      }
    });
  });
  // the vault, the foot of the abutments in the water
  for (let i = 0; i < n; i++) { const [p, q] = [curve[i + 1], curve[i]]; b.quad([p[0], p[1], -W], [q[0], q[1], -W], [q[0], q[1], W], [p[0], p[1], W], 0.75); } for (const s of [-1, 1]) { b.at(s * A, -3, 0, -s * PI / 2, () => b.wall(2 * W, 3 + S)); b.at(s * L, -3, 0, s * PI / 2, () => b.wall(2 * W, 3 + D(L))); }

  // stairs: grey treads with a white edge
  const lanes: [number, number][] = [[0, 6.3], [9.65, 3], [-9.65, 3]], N = Math.round((top - D(H.half)) / 0.16), run = (H.half - M) / N, st = (top - D(H.half)) / N; b.mat(K.Paving, 0xb3aca0);
  b.slab([[-M, W], [M, W], [M, -W], [-M, -W]], top + 0.01); for (const s of [-1, 1]) for (const [z, w] of lanes) {
    if (!near) { const q: P3[] = [[s * M, top, z + w / 2], [s * L, D(L), z + w / 2], [s * L, D(L), z - w / 2], [s * M, top, z - w / 2]]; b.fan(s > 0 ? q : q.reverse()); continue; }
    for (let k = 0; k < N; k++) { const x = s * (M + (k + 0.5) * run), y = top - (k + 0.5) * st; b.box(x, y - 0.5, z, run + 0.01, 0.5, w, 0, { bottom: false }); b.as(K.Marble, 0xf0ece2, () => b.box(x + s * (run / 2 - 0.05), y - 0.1, z, 0.13, 0.11, w, 0, { bottom: false })); } b.box(s * (H.half + 0.4), D(H.half) - 0.5, z, 0.9, 0.52, w);
  }

  // two rows of shops, six arches on each side of the portico
  const Z = 5.7, dz = 2.55, B0 = 4.5, bay = 3, wall = 4.5;
  for (const r of [-1, 1]) for (const s of [-1, 1]) {
    const T = (x: number) => D(x) + wall, x9 = B0 + 6 * bay; for (const d of [1, -1]) facing(b, Z * r + dz * d, d, () => { const m = s * d, outer = d === r; // m: side of the bridge as this wall sees it
      for (let i = 0; i < 6; i++) { const a = B0 + i * bay, e = a + bay, xm = (a + e) / 2, y0 = D(e) - 0.3, y1 = T(e), h = y1 - y0, sill = D(xm) - y0; b.mat(K.Marble, WH);
        b.at(m * xm, y0, 0, 0, () => { const op: Op = { x: 0, y: sill, w: 2, h: 3.2, arch: 'round', fill: outer && i % 2 ? 'door' : 'glass', col: outer ? 0x5a4634 : undefined, depth: 0.45, frame: 0.26, frameOut: 0.1, frameCol: 0xf2eee4, frameK: K.Marble }; b.wall(bay, h, [op]); if (near) { b.box(-bay / 2, 0, 0.06, 0.42, h, 0.16); b.box(0, sill + 3.1, 0.1, 0.3, 0.55, 0.26); if (!outer) { b.as(K.Door, 0x4a3828, () => { b.box(0, sill, -0.3, 2, 0.75, 0.12); b.box(0, sill + 2.1, -0.3, 2, 0.12, 0.1); b.box(-0.45, sill, -0.3, 0.08, 2.2, 0.1); }); } } });
        const up: P2[] = m > 0 ? [[a, y1], [e, y1], [a, T(a)]] : [[-e, y1], [-a, y1], [-a, T(a)]]; b.face(up); }
      b.as(K.Marble, 0xf2eee4, () => { b.beam([m * B0, T(B0) + 0.1, 0.16], [m * (x9 + 0.2), T(x9 + 0.2) + 0.1, 0.16], 0.55, 0.34); b.beam([m * B0, T(B0) - 0.55, 0.05], [m * x9, T(x9) - 0.55, 0.05], 0.16, 0.14); }); });
    // sloping lead roof and the front of the first shop
    b.as(K.Lead, LEAD, () => { for (const d of [1, -1]) { const o = d * (dz + 0.45), q: P3[] = [[s * B0, T(B0) + 0.26, Z * r + o], [s * (x9 + 0.3), T(x9 + 0.3) + 0.26, Z * r + o], [s * (x9 - 1.2), T(x9 - 1.2) + 1.75, Z * r], [s * B0, T(B0) + 1.75, Z * r]]; b.fan(s * d > 0 ? q : q.reverse()); } const h: P3[] = [[s * (x9 + 0.3), T(x9 + 0.3) + 0.26, Z * r + dz + 0.45], [s * (x9 + 0.3), T(x9 + 0.3) + 0.26, Z * r - dz - 0.45], [s * (x9 - 1.2), T(x9 - 1.2) + 1.75, Z * r]]; b.fan(s > 0 ? h : h.reverse()); });
    b.at(s * x9, D(x9) - 0.3, Z * r, (s * PI) / 2, () => { b.mat(K.Marble, WH); b.wall(dz * 2, wall + 0.3, [{ x: 0, y: 0.3, w: 2.4, h: 3.5, arch: 'round', fill: 'glass', depth: 0.45, frame: 0.3, frameOut: 0.12, frameCol: 0xf2eee4, frameK: K.Marble }]); b.box(0, wall + 0.22, 0.12, dz * 2 + 0.7, 0.34, 0.5); });
  }

  // the portico: one great arch in each row, open from the middle lane to the view over the canal
  for (const r of [-1, 1]) b.at(0, top, Z * r, 0, () => {
    const w = 9, d = 6.2, h = 6.2; b.mat(K.Marble, WH); for (const e of [1, -1]) facing(b, (e * d) / 2, e, () => {
      b.wall(w, h, [{ x: 0, y: 0, w: 4.2, h: 5.2, arch: 'round', fill: 'none', depth: 0.9, frame: 0.4, frameOut: 0.18, frameCol: 0xf2eee4, frameK: K.Marble }], { back: 0.9 }); b.as(K.Marble, 0xf2eee4, () => {
        for (const x of [-3.75, 3.75]) { b.box(x, 0, 0.12, 1.1, h - 0.3, 0.3); if (near) for (let k = 0; k < 7; k++) b.box(x, 0.35 + k * 0.78, 0.2, 1.25, 0.42, 0.34); } b.box(0, 5, 0.25, 0.7, 0.9, 0.5); b.box(0, h - 0.35, 0.22, w + 0.6, 0.4, 0.7);
        b.at(0, h, 0, 0, () => { b.face([[-w / 2, 0], [w / 2, 0], [0, 2]], [], 0.05); for (const s of [-1, 1]) b.beam([(s * (w + 0.9)) / 2, 0.12, 0.2], [0, 2.25, 0.2], 0.7, 0.32); }); }); });
    for (const e of [1, -1]) b.at((e * w) / 2, 0, 0, (e * PI) / 2, () => { b.wall(d, h, [], { back: 0.5 }); }); b.as(K.Plaster, 0xd8cfbf, () => b.slab([[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]], h - 0.3, true, 0.75)); b.as(K.Lead, LEAD, () => b.gable(w + 0.3, d - 0.4, h + 0.1, 2.05, 0.3, { verge: 0.2 }));
  });
}

/** East wing of the Doge's Palace along the Rio di Palazzo, and the covered bridge to the prisons; axes of `doge` */
export function sighs(b: Builder) {
  const near = b.near, X = -33.4, XE = -10.4, Z0 = -18.4, Z1 = 62, len = Z1 - Z0, zm = (Z0 + Z1) / 2, st = 0xe2dacb; b.mat(K.Marble, st);
  b.at(X, 0, zm, -PI / 2, () => { // canal front: rusticated foot with small barred windows, two storeys of round arches
    b.wall(len, 25.6, [...row(len, 17, { y: 2.8, w: 1.2, h: 1.7, arch: 'flat', fill: 'dark', depth: 0.45, frame: 0.25, frameCol: WH }), ...row(len, 17, { y: 9, w: 1.7, h: 4, arch: 'round', fill: 'glass', depth: 0.4, frame: 0.36, frameOut: 0.16, frameCol: WH, frameK: K.Marble }), ...row(len, 17, { y: 17, w: 1.7, h: 4.2, arch: 'round', fill: 'glass', depth: 0.4, frame: 0.36, frameOut: 0.16, frameCol: WH, frameK: K.Marble })]);
    b.as(K.Marble, WH, () => { for (const y of [6.9, 15.4]) b.mould([[-len / 2, 0], [len / 2, 0]], false, lift(stringc(0.6, 0.4), y)); b.mould([[-len / 2, 0], [len / 2, 0]], false, lift(cornice(1.1, 0.8), 24.6)); if (near) { for (let i = 0; i <= 17; i++) for (const [y, h] of [[7.5, 7.9], [16, 8.6]]) b.box(-len / 2 + (i * len) / 17, y, 0.05, 0.5, h, 0.26); for (let y = 0.4; y < 6.6; y += 0.78) b.box(0, y, 0.02, len, 0.56, 0.14); } }); });
  b.at((X - 31.4) / 2, 0, Z0, PI, () => b.wall(-31.4 - X, 25.6)); b.at((X + XE) / 2, 0, Z1, 0, () => b.wall(XE - X, 25.6, row(XE - X, 4, { y: 16, w: 1.8, h: 4, arch: 'round', fill: 'glass', depth: 0.4 })));
  b.at(XE, 0, zm, PI / 2, () => b.wall(len, 25.6, [...row(len, 16, { y: 0.4, w: 3.2, h: 6, arch: 'round', fill: 'dark', depth: 0.9, frame: 0.3, frameCol: WH, frameK: K.Marble }), ...row(len, 16, { y: 8.2, w: 3, h: 5, arch: 'pointed', fill: 'dark', depth: 0.9, frame: 0.3, frameCol: WH, frameK: K.Marble }), ...row(len, 16, { y: 16.8, w: 1.8, h: 4.2, arch: 'round', fill: 'glass', depth: 0.4, frame: 0.3, frameCol: WH, frameK: K.Marble })]));
  b.as(K.Lead, 0x8d8578, () => b.at((X + XE) / 2, 0, zm, 0, () => b.hip(XE - X - 1, len - 1, 25.6, 4.6, 0)));

  const w = 9.2, d = 4, xb = X - w / 2 + 0.2, y = 8.4; b.mat(K.Marble, WH); b.at(xb, y, 1.8, 0, () => {
    const up = near ? 12 : 6, low: P2[] = Array.from({ length: up + 1 }, (_, i) => { const x = w / 2 - (w * i) / up; return [x, 1.5 * (1 - (2 * x / w) ** 2)] as P2; }), hat: P2[] = Array.from({ length: up + 1 }, (_, i) => { const t = (2 * i) / up - 1; return [(-t * w) / 2, 6 + 1.9 * Math.sqrt(Math.max(0, 1 - t * t * 0.96))] as P2; });
    for (const e of [1, -1]) facing(b, (e * d) / 2, e, () => {
      b.face([...low.slice().reverse(), ...hat]); b.as(K.Marble, 0xf3efe6, () => { b.stroke(low, 0.5, 0, 0.25); b.stroke(hat, 0.45, 0, 0.35); b.box(0, 2.05, 0.12, w, 0.32, 0.4); b.box(0, 5.85, 0.12, w, 0.36, 0.45); for (const x of [-4.2, 0, 4.2]) { b.box(x, 2.4, 0.1, 0.55, 3.5, 0.26); if (near) b.box(x, 1.5, 0.12, 0.4, 0.6, 0.4); } });
      for (const x of [-2.1, 2.1]) { b.as(K.Dark, 0x201c18, () => b.face([[x - 1.05, 2.9], [x + 1.05, 2.9], [x + 1.05, 5.1], [x - 1.05, 5.1]], [], 0.03)); b.as(K.Marble, 0xf3efe6, () => { b.stroke([[x - 1.15, 2.8], [x + 1.15, 2.8], [x + 1.15, 5.2], [x - 1.15, 5.2]], 0.24, 0, 0.18, true); if (near) for (const p of [-0.7, 0, 0.7]) for (const q of [-0.72, 0, 0.72]) b.stroke(Array.from({ length: 6 }, (_, i) => [x + p + Math.cos((i * PI) / 3) * 0.36, 4 + q + Math.sin((i * PI) / 3) * 0.36] as P2), 0.09, 0, 0.1, true); }); }
      if (near) b.as(K.Marble, 0xf3efe6, () => { b.box(0, 6.3, 0.15, 1.3, 1.2, 0.3); for (const s of [-1, 1]) b.stroke(Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * PI * 1.5, r = 0.75 - i * 0.05; return [s * (2.6 + Math.cos(a) * r), 6.75 + Math.sin(a) * r * 0.7] as P2; })[s > 0 ? 'slice' : 'reverse'](), 0.16, 0, 0.16); }); });
    for (let i = 0; i < up; i++) { const [p, q] = [low[i + 1], low[i]], [g, h] = [hat[i], hat[i + 1]]; b.quad([p[0], p[1], -d / 2], [q[0], q[1], -d / 2], [q[0], q[1], d / 2], [p[0], p[1], d / 2], 0.8); b.as(K.Lead, 0xa8aaa6, () => b.quad([h[0], h[1], d / 2], [g[0], g[1], d / 2], [g[0], g[1], -d / 2], [h[0], h[1], -d / 2])); } });
}
