/** Tower Bridge and the Palace of Westminster. The deck of the bridge belongs to world/ground/Bridges, the clock tower of the palace to classics.ts. */
import { type Builder, K, type Op, type P2, PI, rect, tint } from '../shrines/kit';
import { cornice, row, stringc } from '../shrines/parts';
import { pinnacle } from '../shrines/church';
import { edges, lift, mullions } from './europe';

const BLUE = 0x5d9cc4, STEEL = 0xe6ebec;
/** octagonal corner turret with a stone or slate cone */
function corner(b: Builder, r: number, y0: number, y1: number, cap: number, o: { k?: K; col?: number; gold?: boolean; bands?: number[] } = {}) {
  b.lathe([[r, y0], [r, y1]], 8, { flat: true }); for (const y of o.bands ?? []) b.lathe(lift(stringc(0.6, 0.28), y, r), 8, { flat: true }); b.lathe([[r, y1 - 0.8], [r * 1.22, y1 - 0.3], [r * 1.22, y1 + 0.5], [r * 0.95, y1 + 0.5]], 8, { flat: true }); if (b.near) for (let i = 0; i < 8; i++) { const a = (i / 8) * PI * 2; b.at(Math.sin(a) * r, y1 - 6.2, Math.cos(a) * r, a, () => b.applied({ x: 0, y: 0, w: r * 0.4, h: 4.6, arch: 'pointed', fill: 'dark' }, 0.01)); }
  b.as(o.k ?? b.cur.k, o.col ?? b.cur.hex, () => b.lathe([[r * 0.98, y1 + 0.4], [0.08, y1 + cap]], 8, { flat: true })); if (o.gold) b.at(0, y1 + cap - 0.3, 0, 0, () => b.finial('cross', 2.4, 0xd2a13c));
}

export function towerbridge(b: Builder) {
  const near = b.near, st = 0xc9c0ae, tr = tint(st, 1.08), gran = 0xa8a398, sl = 0x4b535b, D = 7.2; b.flood = 1;
  // ---- the two towers on their piers; the road runs through at x = 0, footways through the small gates beside it
  const tower = () => {
    b.mat(K.Ashlar, gran); const pier: P2[] = [[-19, 10.4], [19, 10.4], [28.5, 0], [19, -10.4], [-19, -10.4], [-28.5, 0]]; b.mould(pier, true, [[1.6, -9], [0.4, 1.2], [0.4, 5.2], [0.9, 5.4], [0.9, 6], [0, 6]]); b.slab(pier, 6);
    for (const s of [-1, 1]) { b.box(s * 11.4, 5.4, 0, 5, 1.9, 19); if (near) b.as(K.Ashlar, tr, () => { b.at(s * 18, 6, 0, 0, () => { for (const z of [-9.4, 9.4]) b.box(0, 0, z, 12, 1.1, 0.4); }); }); }
    b.mat(K.Ashlar, st); const X = 10.2, Z = 7.6, top = 44, W = 2 * X - 2.4, Q = 2 * Z - 2.4;
    const win = (y: number, w: number, h: number): Omit<Op, 'x'> => ({ y, w, h, arch: 'pointed', rise: w * 0.55, fill: 'glass', depth: 0.45, frame: 0.2, frameCol: tr });
    for (const e of [1, -1]) b.at(0, D - 1.2, e * Z, e > 0 ? 0 : PI, () => { // across the road
      b.wall(W, 15.2, [{ x: 0, y: 0, w: 10.8, h: 12, arch: 'pointed', rise: 5, fill: 'none', frame: 0.7, frameOut: 0.35, frameCol: tr }, { x: -7.05, y: 0, w: 2.35, h: 4.7, arch: 'pointed', rise: 1.3, fill: 'none', frame: 0.2, frameCol: tr }, { x: 7.05, y: 0, w: 2.35, h: 4.7, arch: 'pointed', rise: 1.3, fill: 'none', frame: 0.2, frameCol: tr }], { back: 1.1 });
      b.at(0, 15.2, 0, 0, () => { b.wall(W, top - D - 14, [{ x: 0, ...win(2, 5, 6.4) }, ...[-1, 1].map((s) => ({ x: s * 5.6, ...win(2.4, 1.6, 4.4) })), { x: 0, ...win(11, 5, 6) }, ...[-1, 1].map((s) => ({ x: s * 5.6, ...win(11.4, 1.6, 4.4) }))]); if (near) b.as(K.Ashlar, tr, () => { for (const y of [2, 11]) b.at(0, y, -0.45, 0, () => mullions(b, 5, y < 5 ? 6.4 : 6, 2.75, 3)); for (const y of [0.3, 9.6, 18.4]) b.box(0, y, 0.15, W, 0.5, 0.5); for (let i = -4; i <= 4; i++) b.box(i * 1.9, 19.4, 0.1, 0.9, 1.6, 0.3); }); });
    });
    for (const s of [1, -1]) b.at(s * X, D - 1.2, 0, (s * PI) / 2, () => { b.wall(Q, 38, [{ x: 0, y: 1.2, w: 2.4, h: 4.6, arch: 'pointed', fill: 'door', depth: 0.4 }, { x: 0, ...win(8.4, 4, 5) }, ...[16.6, 25.6].flatMap((y) => row(Q, 3, win(y, 1.7, 5)))]); if (near) b.as(K.Ashlar, tr, () => { for (const y of [7, 15.4, 24.6, 33.5]) b.box(0, y, 0.15, Q, 0.5, 0.5); }); b.at(0, 0, -1.2, PI, () => b.wall(Q, 14, [])); });
    // ceiling of the gateway, cornice, turrets
    b.slab(rect(2 * X, 2 * Z), D + 13.8, true, 0.7); b.mould(rect(2 * X, 2 * Z), true, lift(cornice(1.3, 0.8), top - 1)); b.at(0, top + 0.3, 0, 0, () => b.sides(2 * X, 2 * Z, (_s, len) => b.at(0, 0, 0.3, 0, () => { b.box(0, 0, 0, len, 0.7, 0.5); b.at(0, 0.7, 0, 0, () => b.merlons(len, 1, 0.9, 0.45, 'square', 0.7)); }))); b.slab(rect(2 * X, 2 * Z), top + 0.3);
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.at(x * (X - 0.1), 0, z * (Z - 0.1), 0, () => { b.mat(K.Ashlar, st); corner(b, 1.75, 5.8, top + 5.5, 9.5, { gold: true, bands: [8, 21, 30.4, 39.4] }); });
    // gabled dormers and the steep slate roof
    b.sides(2 * X - 3.4, 2 * Z - 3.4, (s) => { const w = s % 2 ? 5.2 : 7, h = 7; b.at(0, top, 0.7, 0, () => { b.mat(K.Ashlar, st); b.wall(w, h, [{ x: 0, y: 1.4, w: w * 0.44, h: 4.6, arch: 'pointed', rise: 1.4, fill: 'glass', depth: 0.4, frame: 0.18, frameCol: tr }], { top: [[0, h + w * 0.62]] }); b.at(0, h + w * 0.6, 0, 0, () => pinnacle(b, 0.5, 2.6)); for (const e of [-1, 1]) b.at((e * w) / 2, 0, -2.4, (e * PI) / 2, () => b.wall(4.8, h)); b.as(K.Slate, sl, () => { b.quad([w / 2 + 0.2, h - 0.2, 0.1], [w / 2 + 0.2, h - 0.2, -5], [0, h + w * 0.62, -5], [0, h + w * 0.62, 0.1]); b.quad([-w / 2 - 0.2, h - 0.2, -5], [-w / 2 - 0.2, h - 0.2, 0.1], [0, h + w * 0.62, 0.1], [0, h + w * 0.62, -5]); }); }); });
    b.as(K.Slate, sl, () => b.loft([{ p: rect(2 * X - 3, 2 * Z - 3), y: top + 0.3 }, { p: rect(9, 5), y: top + 14 }, { p: rect(5.6, 2.2), y: top + 17.4 }])); b.slab(rect(5.6, 2.2), top + 17.4); b.as(K.Gold, 0xd2a13c, () => { b.box(0, top + 17.4, 0, 5.8, 0.3, 2.4); if (near) for (let i = -3; i <= 3; i++) b.box(i * 0.8, top + 17.6, 0, 0.12, 1.2, 0.12); }); b.at(0, top + 17.4, 0, 0, () => { b.as(K.Slate, sl, () => b.lathe([[0.9, 0], [0.12, 3]], 8)); b.at(0, 2.6, 0, 0, () => b.finial('cross', 3.4, 0xd2a13c)); });
  };
  for (const s of [-1, 1]) b.at(0, 0, s * 42.2, 0, tower);
  // ---- high walkways: two lattice girders painted white and blue
  const L = 34.8; b.mirror(() => { for (const x of [3.3, 6.7]) { b.as(K.Iron, BLUE, () => { for (const [y, h] of [[39.6, 0.7], [44.3, 0.6]]) b.box(x, y, 0, 0.5, h, L * 2); const n = b.q(16, 8); for (let i = 0; i <= n; i++) b.box(x, 40, -L + (i * 2 * L) / n, 0.34, 4.6, 0.3); }); b.as(K.Iron, STEEL, () => { const n = b.q(16, 8), p = (2 * L) / n; for (let i = 0; i < n; i++) { const z = -L + i * p; b.beam([x, 40.3, z], [x, 44.4, z + p], 0.2, 0.26); if (near) b.beam([x, 44.4, z], [x, 40.3, z + p], 0.2, 0.26); } }); } b.as(K.Glass, 0xffffff, () => b.box(5, 40.2, 0, 2.8, 4, L * 2)); b.as(K.Lead, 0x8d979c, () => b.box(5, 44.7, 0, 4.2, 0.35, L * 2)); b.as(K.Iron, STEEL, () => { b.box(5, 39.4, 0, 3.8, 0.3, L * 2); for (const s of [-1, 1]) for (const x of [3.3, 6.7]) b.beam([x, 34.2, s * L], [x, 39.7, s * (L - 7)], 0.4, 0.6); }); });
  // ---- bascules: arched girders below the deck
  b.mirror(() => { for (const x of b.near ? [3.2, 8.75] : [8.75]) b.at(x, 0, 0, PI / 2, () => b.as(K.Iron, x > 5 ? BLUE : tint(BLUE, 0.7), () => { const p: P2[] = [[-32.4, D - 0.5], [32.4, D - 0.5]].reverse() as P2[]; const o: P2[] = []; for (let i = 0; i <= 16; i++) { const t = -1 + i / 8; o.push([t * 32.4, D - 1.3 - 3.6 * t * t]); } b.plate([...o, ...p], 0.5); })); });
  // ---- side spans on stiffened chains
  const deck = (z: number) => D - ((z - 44) / 95) * 2.8 + 0.4;
  for (const s of [-1, 1]) b.at(0, 0, 0, s > 0 ? 0 : PI, () => b.mirror(() => {
    const x = 9.05, link = (z0: number, y0: number, z1: number, y1: number, sag: number, fat: number, n: number) => { const P = (t: number, f: number): [number, number, number] => [x, y0 + (y1 - y0) * t - 4 * t * (1 - t) * (sag + f), z0 + (z1 - z0) * t]; for (let i = 0; i < n; i++) { const a = i / n, e = (i + 1) / n; b.as(K.Iron, BLUE, () => { b.beam(P(a, 0), P(e, 0), 0.55, 0.6); b.beam(P(a, fat), P(e, fat), 0.55, 0.6); }); b.as(K.Iron, STEEL, () => { if (i) b.beam(P(a, 0), P(a, fat), 0.24, 0.24); if (near) { b.beam(P(a, 0), P(e, fat), 0.18, 0.2); b.beam(P(a, fat), P(e, 0), 0.18, 0.2); } if (i) { const q = P(a, fat); if (q[1] > deck(q[2])) b.beam(q, [x, deck(q[2]) - 0.6, q[2]], 0.16, 0.16); } }); } };
    link(50.4, 37.6, 108, 8.6, 2.2, 3.6, near ? 12 : 6); link(108, 8.6, 134, 19.4, 0.4, 1.6, near ? 5 : 3); b.as(K.Iron, BLUE, () => { b.box(x, 7.6, 108, 0.9, 1.9, 1.9); b.beam([x, 37.6, 50.6], [x, 40.4, 48.4], 0.6, 0.8); });
  }));
  // ---- gatehouses on the banks
  for (const z of [-140, 137.5]) b.at(-1.2, 0, z, 0, () => {
    b.mat(K.Ashlar, st); b.mirror(() => { b.box(12.4, -1, 0, 5.6, 20, 10.4); b.at(12.4, 0, 0, 0, () => { b.sides(5.6, 10.4, (q, len) => { for (const y of [7, 13]) b.applied({ x: 0, y, w: q % 2 ? 3 : 1.6, h: 3.6, arch: 'pointed', rise: 1.2, fill: 'glass', frame: 0.2, frameCol: tr }, 0.01); if (near) b.box(0, 11.6, 0.1, len, 0.5, 0.4); }); b.mould(rect(5.6, 10.4), true, lift(cornice(1, 0.6), 18.4)); b.at(0, 19.4, 0, 0, () => b.as(K.Slate, sl, () => b.hip(5.6, 10.4, 0, 6.4, 0.1))); for (const x of [-2.6, 2.6]) for (const q of [-5, 5]) b.at(x, 0, q, 0, () => corner(b, 0.75, -1, 20.6, 3.6, { gold: near })); }); });
    b.at(0, 5, 0, 0, () => { for (const e of [1, -1]) b.at(0, 0, e * 3.4, e > 0 ? 0 : PI, () => b.wall(19.4, 14.6, [{ x: 0, y: 0, w: 18, h: 10.6, arch: 'segment', rise: 3.6, fill: 'none', frame: 0.5, frameOut: 0.3, frameCol: tr }])); b.slab(rect(19.4, 6.8), 14.6); b.box(0, 14.4, 0, 19.4, 0.6, 7.4); b.at(0, 15, 3.4, 0, () => b.merlons(19, 1, 0.9, 0.4, 'square', 0.7)); b.at(0, 15, -3.4, 0, () => b.merlons(19, 1, 0.9, 0.4, 'square', 0.7)); });
  });
}

/** Perpendicular front of len x h: bays between slender buttresses that end in pinnacles, three rows of windows, battlements */
function perp(b: Builder, len: number, h: number, rich: boolean, tr: number, pin = 3.6) {
  const n = Math.max(1, Math.round(len / 5.3)), s = len / n, c = b.cur, k = h / 21, main: Omit<Op, 'x'> = { y: 6.8 * k, w: s * 0.6, h: 6.6 * k, arch: 'pointed', rise: s * 0.28, fill: 'glass', depth: 0.4 };
  if (b.near && !rich) { // walls of the courts: hardly ever seen, windows laid on
    b.wall(len, h); for (let i = 0; i < n; i++) for (const [y, hh] of [[1.3, 3.6], [6.8, 5.6], [15.2, 3.4]]) b.applied({ x: -len / 2 + (i + 0.5) * s, y: y * k, w: s * 0.5, h: hh * k, arch: 'flat', fill: 'glass' }, 0.01); b.box(0, h, 0, len, 1, 0.34); for (let i = 0; i <= n; i++) b.box(-len / 2 + i * s, 0, 0.2, 0.7, h + 1.6, 0.6); return;
  }
  b.wall(len, h, [...row(len, n, { y: 1.3 * k, w: s * 0.5, h: 3.6 * k, arch: 'flat', fill: 'glass', depth: 0.35 }), ...row(len, n, main), ...row(len, n, { y: 15.2 * k, w: s * 0.5, h: 3.6 * k, arch: 'flat', fill: 'glass', depth: 0.35 })]);
  if (!b.near) { for (let i = 0; i <= n; i += 2) b.box(-len / 2 + i * s, 0, 0.2, 0.9, h + pin * 0.7, 0.8); return; }
  b.as(c.k, tr, () => { for (const y of [5.6, 14.2, 19.6]) b.box(0, y * k, 0.1, len, 0.34, 0.36); if (rich) for (let i = 0; i < n; i++) { const x = -len / 2 + (i + 0.5) * s; b.at(x, main.y, -0.4, 0, () => mullions(b, main.w, main.h, main.rise!, 3)); b.box(x, main.y + main.h * 0.42, -0.34, main.w, 0.16, 0.14); for (const y of [1.3, 15.2]) b.box(x, y * k, -0.28, 0.14, 3.6 * k, 0.14); for (const q of [-0.27, 0, 0.27]) b.box(x + q * main.w, 14.3 * k - 0.95, 0.06, main.w * 0.2, 0.7, 0.14); } });
  b.at(0, h, 0, 0, () => { b.box(0, 0, 0, len, 0.6, 0.34); for (let i = 0, m = Math.round(len / 1.9); i < m; i++) b.box(-len / 2 + ((i + 0.5) * len) / m, 0.6, 0, 0.95, 0.7, 0.3, 0, { bottom: false }); }); for (let i = 0; i <= n; i++) b.at(-len / 2 + i * s, 0, 0.25, 0, () => { b.box(0, -1.5, 0, 0.8, h + 1.5, 0.9); b.at(0, h, 0, 0, () => pinnacle(b, 0.75, pin)); });
}
/** wing between x0..x1 and z0..z1 with a steep roof along its longer side; rich = sides (0 river, 1 south, 2 west, 3 north) with full ornament, none = left out */
function wing(b: Builder, st: number, x0: number, x1: number, z0: number, z1: number, h: number, ridge: number, rich: number[], none: number[] = []) {
  const w = x1 - x0, d = z1 - z0, tr = tint(st, 1.07); b.at((x0 + x1) / 2, 0, (z0 + z1) / 2, 0, () => { b.mat(K.Ashlar, st); b.sides(w, d, (s, len) => { if (!none.includes(s)) perp(b, len, h, rich.includes(s), tr); }); b.mould(rect(w, d), true, [[0.4, -2], [0.4, 0.9], [0, 1.1]]); b.slab(rect(w, d), h); b.as(K.Slate, 0x565d61, () => { if (w > d) b.at(0, 0, 0, PI / 2, () => b.hip(d - 1.6, w - 1.6, h + 0.2, ridge - h, 0)); else b.hip(w - 1.6, d - 1.6, h + 0.2, ridge - h, 0); }); });
}
/** big square tower: corner turrets, tiers of tall windows, crown */
function great(b: Builder, st: number, w: number, tiers: [number, number, number][], top: number, crown: number, r: number) {
  const tr = tint(st, 1.07); b.mat(K.Ashlar, st); b.sides(w, w, (_s, len) => { b.wall(len, top, tiers.flatMap(([y, h, n]) => row(len - 2 * r - 1, n, { y, w: ((len - 2 * r - 1) / n) * 0.6, h, arch: 'pointed', rise: ((len - 2 * r - 1) / n) * 0.42, fill: n > 1 ? 'glass' : 'dark', depth: 0.8, orders: b.near ? 1 : 0, orderW: 0.3, orderD: 0.3 }))); if (b.near) b.as(K.Ashlar, tr, () => { for (const [y, h, n] of tiers) { for (let i = 0; i < n; i++) { const s = (len - 2 * r - 1) / n; if (n > 1) b.at(-len / 2 + r + 0.5 + (i + 0.5) * s, y, -1.1, 0, () => { mullions(b, s * 0.6, h, s * 0.42, 2); b.box(0, h * 0.4, 0.05, s * 0.6, 0.3, 0.2); }); } b.box(0, y - 1.6, 0.1, len, 0.6, 0.6); for (let i = 0; i <= n * 3; i++) b.box(-len / 2 + r + (i * (len - 2 * r)) / (n * 3), y + h + 0.8, 0.06, 0.3, 1.8, 0.24); } }); });
  b.mould(rect(w, w), true, lift(cornice(1.4, 0.8), top - 1.2)); b.at(0, top, 0, 0, () => b.sides(w, w, (_s, len) => { b.box(0, 0, 0, len, 1.3, 0.5); b.at(0, 1.3, 0, 0, () => b.merlons(len, 1.2, 1.3, 0.4, 'leaf', 0.6)); })); b.slab(rect(w, w), top);
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.at((x * w) / 2, 0, (z * w) / 2, 0, () => { b.mat(K.Ashlar, st); corner(b, r, -2, top + crown * 0.45, crown * 0.55, { bands: tiers.map(([y]) => y - 1.6), gold: true }); });
}

export function westminster(b: Builder) {
  const near = b.near, st = 0xcab588; b.flood = 0.9; const T = (x0: number, x1: number, z0: number, z1: number, h: number, ridge: number, rich: number[] = [], none: number[] = []) => wing(b, st, x0, x1, z0, z1, h, ridge, rich, none);
  // river front: long ranges, higher middle, pavilions at both ends
  T(-91, -18.6, -47.4, -34, 20.5, 25.5, [0], [1, 3]); T(44.4, 117, -47.4, -34, 20.5, 25.5, [0], [1, 3]); T(-18.6, 44.4, -48.4, -33.4, 24.6, 30.5, [0, 1, 3]); T(117, 145.6, -48.8, -30, 24, 31, [0, 1, 3]); T(-120.4, -91, -48.8, -30, 24, 31, [0, 1, 3]);
  for (const x of [-120.4, -91, -18.6, 44.4, 117, 145.6]) b.at(x, 0, -48.4, 0, () => { b.mat(K.Ashlar, st); corner(b, 1.5, -2, 30.5, 7.5, { bands: [6, 14.5, 21], gold: near }); });
  // terrace on the river
  b.mat(K.Ashlar, tint(st, 0.92)); b.box(12.5, -4, -53.4, 262, 5.4, 9.2);
  // spine with both chambers, cross wings, west range
  T(-78, -29.5, -8.8, 8.4, 23, 29, [], []); T(53.9, 130, -8, 8.2, 20.5, 25.5); T(-29.5, 1.8, -4.4, 4.6, 18, 24, [], [1, 3]); T(23.6, 53.9, -4.4, 4.6, 18, 24, [], [1, 3]);
  T(-120.4, -111, -30, 9, 20.5, 25.5, [3], [0]); T(-91, -80, -34, 12, 20, 25, [], [0]); T(-27, -17, -34, 24, 20, 25, [], [0]); T(42.4, 52.4, -34, 30, 20, 25, [], [0, 2]); T(136.4, 145.6, -30, 19, 20.5, 25.5, [1], [0]); T(118, 129, -30, 30, 20, 25, [], [0, 2]); T(-120.4, -74.8, 6, 12.8, 20.5, 25.5, [2, 3]);
  T(18.7, 124, 29.6, 39, 21, 26.5, [2], [1]); T(3.4, 20, 11, 64, 23, 32, [2, 1, 3]); T(-36, 3.4, 13.6, 22, 17, 22, [], [1]);
  // Westminster Hall: the old great hall with its huge roof and the big north window
  b.at(-34, 0, 51.8, 0, () => { const w = 75.4, d = 26.6, o = tint(st, 0.86); b.mat(K.Ashlar, o); b.sides(w, d, (s, len) => { if (s === 1) return; b.wall(len, 14.5, s === 3 ? [{ x: 0, y: 0, w: 5, h: 7.4, arch: 'pointed', fill: 'door', depth: 0.6, orders: 2, orderW: 0.4 }, { x: 0, y: 9, w: 9, h: 13, arch: 'pointed', rise: 6, fill: 'stained', depth: 0.6, lights: near ? 4 : 0 }] : row(len, 11, { y: 7.4, w: 3, h: 4.8, arch: 'pointed', rise: 1.8, fill: 'glass', depth: 0.5 }), s === 3 ? { top: [[0, 31]] } : {}); if (s !== 3 && near) for (let i = 0; i <= 11; i++) b.box(-len / 2 + (i * len) / 11, -1, 0.7, 1.2, 12.5, 1.8); }); b.as(K.Slate, 0x5a6064, () => b.at(0, 0, 0, PI / 2, () => b.gable(d, w, 14.4, 16.4, 0.4, { verge: 0 }))); for (const e of [-1, 1]) b.at(-w / 2 - 0.6, 0, e * (d / 2 - 1.5), 0, () => { b.mat(K.Ashlar, o); b.box(0, -1, 0, 5, 23, 5, 0.1); b.at(0, 22, 0, 0, () => { b.sides(5, 5, (_s, len) => b.merlons(len, 0.9, 0.9, 0.4, 'square', 0.7)); for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.at(x * 2.3, 0, z * 2.3, 0, () => pinnacle(b, 0.8, 4)); }); }); });
  // octagonal central tower and ventilation spires
  b.at(12.7, 0, 0.2, 0, () => { b.mat(K.Ashlar, st); b.prism(rect(23, 23), -2, 24); b.drum(9.6, 8, 24, 45, () => ({ y: 3, w: 4, h: 14, arch: 'pointed', rise: 2.6, fill: 'glass', depth: 0.8, lights: near ? 2 : 0 }), { pil: 1.3, pilOut: 1.1 }); b.lathe(lift(cornice(1.4, 0.9), 44, 9.6), 8, { flat: true }); b.around(8, 10.6, () => b.at(0, 40, 0, 0, () => pinnacle(b, 1.3, 11)), PI / 8); b.lathe([[9.4, 45], [5.6, 56], [5, 57]], 8, { flat: true }); b.drum(4.3, 8, 56.5, 66, () => ({ y: 1, w: 1.7, h: 7, arch: 'pointed', fill: 'dark', depth: 0.6 }), { pil: 0.7, pilOut: 0.6 }); b.around(8, 5, () => b.at(0, 64.5, 0, 0, () => pinnacle(b, 0.7, 6)), PI / 8); b.lathe([[4.4, 66], [0.12, 89]], 8, { flat: true }); b.at(0, 88.6, 0, 0, () => b.finial('cross', 2.8, 0xd2a13c)); });
  for (const [x, z, h, w] of [[-53, 0, 42, 5], [92, 0, 40, 5], [-22, -34, 44, 6.4], [47.5, -34, 44, 6.4]] as const) b.at(x, 0, z, 0, () => { b.mat(K.Ashlar, st); great(b, st, w, [[h * 0.66, h * 0.16, 1]], h * 0.86, h * 0.14, 0.7); b.as(K.Slate, 0x565d61, () => b.lathe([[w * 0.46, h * 0.86], [w * 0.2, h * 1.02], [0.1, h * 1.16]], 4, { flat: true })); });
  // Victoria Tower with the royal gate and its flag
  b.at(135.2, 0, 29.6, 0, () => { great(b, st, 19.6, [[25, 11, 3], [41, 11, 3], [57, 12, 3]], 74, 24.5, 2.1); b.sides(19.6, 19.6, (s) => { if (s === 1 || s === 2) b.applied({ x: 0, y: 0, w: 8.6, h: 17.5, arch: 'pointed', rise: 6.4, fill: 'dark', col: 0x2a231c, frame: 0.8, frameOut: 0.5, frameCol: tint(st, 1.07) }, 0.02); }); b.as(K.Lead, 0x6f787c, () => b.hip(16, 16, 74, 8, 0)); b.as(K.Iron, 0x3a4044, () => b.lathe([[0.4, 80], [0.12, 112]], 6)); });
}
