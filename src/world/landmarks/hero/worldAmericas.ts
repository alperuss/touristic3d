/** New York, Washington, Chichen Itza: public domain for decades at least. Local front is -z, +x is the right hand of somebody who looks that way. */
import { hash2 } from '../../../core/math';
import { type Builder, chamfer, K, type P2, type P3, PI, rect, TAU, tint } from '../shrines/kit';

/** rectangle with a square notch in every corner */
const notched = (w: number, d: number, nx: number, nz = nx): P2[] => { const a = w / 2, c = d / 2; return [[-a + nx, c], [a - nx, c], [a - nx, c - nz], [a, c - nz], [a, -c + nz], [a - nx, -c + nz], [a - nx, -c], [-a + nx, -c], [-a + nx, -c + nz], [-a, -c + nz], [-a, c - nz], [-a + nx, c - nz]]; };
/** square with rounded corners, half size r */
const rounded = (r: number, c: number, n = 3): P2[] => ([[1, 1], [1, -1], [-1, -1], [-1, 1]] as P2[]).flatMap(([x, z], q) => Array.from({ length: n + 1 }, (_, k): P2 => { const a = ((q + k / n) * PI) / 2; return [x * (r - c) + Math.sin(a) * c, z * (r - c) + Math.cos(a) * c]; }));
/** f in the wall frame of every edge of a plan outline, foot at y */
function edges(b: Builder, p: P2[], y: number, f: (len: number, i: number) => void) { p.forEach((a, i) => { const c = p[(i + 1) % p.length], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz); if (l > 0.05) b.at((a[0] + c[0]) / 2, y, (a[1] + c[1]) / 2, Math.atan2(-dz, dx), () => f(l, i)); }); }

interface Skin { stone: number; k: K; bay: number /* metres of a window strip with its pier */; glass: number /* share of glass in a bay */; floor: number; span: number /* spandrel colour */; spanK?: K; spanH?: number /* share of the storey */; steel?: number /* bright mullions */; deep?: number }
/** storeys of a tower of the twenties: stone piers run up, windows and dark spandrels lie between them. Windows are lit in groups at night. */
function storeys(b: Builder, p: P2[], y0: number, y1: number, s: Skin, o: { cap?: boolean; parapet?: number } = {}) {
  const near = b.near, H = y1 - y0, dz = s.deep ?? 0.35; b.mat(s.k, s.stone);
  edges(b, p, y0, (len) => {
    b.dv += y0; const n = Math.max(0, Math.round((len - 1.2) / s.bay)); if (!n) { b.quad([-len / 2, 0, 0], [len / 2, 0, 0], [len / 2, H, 0], [-len / 2, H, 0]); b.dv -= y0; return; }
    const end = Math.max(0.6, (len - n * s.bay) / 2 + (s.bay * (1 - s.glass)) / 2), gw = s.bay * s.glass, step = (len - 2 * end - gw) / Math.max(1, n - 1), xs = Array.from({ length: n }, (_, i) => (n === 1 ? 0 : -len / 2 + end + gw / 2 + i * step)); let x0 = -len / 2;
    for (const x of [...xs, Infinity]) { // piers with their flanks
      const x1 = x === Infinity ? len / 2 : x - gw / 2; b.quad([x0, 0, 0], [x1, 0, 0], [x1, H, 0], [x0, H, 0], [0.8, 0.8, 1, 1]); if (near && x !== Infinity) { b.quad([x1, 0, 0], [x1, 0, -dz], [x1, H, -dz], [x1, H, 0], 0.72); } if (near && x0 > -len / 2) b.quad([x0, 0, -dz], [x0, 0, 0], [x0, H, 0], [x0, H, -dz], 0.72); x0 = x + gw / 2;
    }
    const fl = Math.max(1, Math.round(H / s.floor)), fh = H / fl, sh = fh * (s.spanH ?? 0.42), group = near ? 3 : 9;
    for (const x of xs) {
      for (let f = 0; f < fl; f += group) { const a = f * fh, c = Math.min(fl, f + group) * fh; b.as(K.Glass, 0xffffff, () => b.quad([x - gw / 2, a, -dz], [x + gw / 2, a, -dz], [x + gw / 2, c, -dz], [x - gw / 2, c, -dz], 0.9), hash2(Math.round(x * 7 + y0), f)); }
      b.as(s.spanK ?? K.Iron, s.span, () => { if (near || fh > 3) for (let f = 0; f < fl; f += near ? 1 : 2) { const a = f * fh, c = a + (near ? sh : sh * 1.5); b.quad([x - gw / 2, a, -dz * 0.55], [x + gw / 2, a, -dz * 0.55], [x + gw / 2, c, -dz * 0.55], [x - gw / 2, c, -dz * 0.55], 0.88); } });
      if (s.steel && near) b.as(K.Lead, s.steel, () => { b.box(x, 0, -dz * 0.5, 0.16, H, 0.24, 0, { cap: false, bottom: false }); for (const e of [-1, 1]) b.quad([x + e * gw / 2 - 0.09, 0, -dz * 0.4], [x + e * gw / 2 + 0.09, 0, -dz * 0.4], [x + e * gw / 2 + 0.09, H, -dz * 0.4], [x + e * gw / 2 - 0.09, H, -dz * 0.4]); });
    }
    b.dv -= y0;
  });
  const q = o.parapet ?? 1.1; if (q) b.mould(p, true, [[0, y1 - 0.4], [0.18, y1 - 0.3], [0.18, y1 + q], [-0.5, y1 + q], [-0.5, y1]]); if (o.cap !== false) b.as(K.Paving, 0x8f8a80, () => b.slab(p, y1 + 0.02));
}
/** ground floor of a street block: shop fronts and entrances between stone piers, no names on them */
function streetFloor(b: Builder, p: P2[], h: number, stone: number, bay: number, doors: (edge: number, i: number, n: number) => boolean) {
  b.mat(K.Ashlar, stone); edges(b, p, 0, (len, e) => {
    const n = Math.max(1, Math.round(len / bay)), w = len / n; for (let i = 0; i <= n; i++) { const x = -len / 2 + i * w, half = i === 0 || i === n ? 0.5 : 1; b.box(i === 0 ? x + 0.45 : i === n ? x - 0.45 : x, -1.5, -0.2, 0.9 + half * 0.5, h + 1.5, 0.5, 0.02, { cap: false }); }
    for (let i = 0; i < n; i++) b.at(-len / 2 + (i + 0.5) * w, 0, -0.35, 0, () => { const g = w - 1.3, door = doors(e, i, n); b.as(K.Glass, 0xffffff, () => b.quad([-g / 2, door ? 0 : 0.6, 0], [g / 2, door ? 0 : 0.6, 0], [g / 2, h - 0.9, 0], [-g / 2, h - 0.9, 0]), 0.6); b.quad([-g / 2, h - 0.9, 0.08], [g / 2, h - 0.9, 0.08], [g / 2, h, 0.08], [-g / 2, h, 0.08]); if (!door) b.as(K.Marble, 0x3d3a38, () => b.quad([-g / 2, -1, 0.08], [g / 2, -1, 0.08], [g / 2, 0.6, 0.08], [-g / 2, 0.6, 0.08])); if (b.near) b.as(K.Lead, 0xb9b2a0, () => { b.box(0, h * 0.62, 0.05, g, 0.14, 0.12); const m = door ? 4 : 3; for (let k = 0; k <= m; k++) b.box(-g / 2 + (k * g) / m, 0, 0.05, 0.1, h - 0.9, 0.12); if (door) b.box(0, h * 0.64, 1, g + 0.4, 0.24, 2.2, 0.03); }); });
  });
}

/** 102 storeys of limestone with steel ribs, five steps back, and the mast that was meant for airships */
export function empireState(b: Builder) {
  const near = b.near, st = 0xcabfaa, S: Skin = { stone: st, k: K.Ashlar, bay: 5.05, glass: 0.62, floor: 3.72, span: 0x6e6f6d, steel: 0xd4d6d6 }; b.flood = 0.55;
  const lot = notched(129.4, 59, 0.4, 0.4); streetFloor(b, lot, 7, st, 7.6, (e, i, n) => (e === 3 ? i === (n >> 1) : i % 5 === 2));
  b.mat(K.Ashlar, st); b.mould(lot, true, [[0, 6.9], [0.35, 7.1], [0.35, 7.6], [0, 7.8]]); storeys(b, lot, 7, 18.5, { ...S, bay: 4.7, glass: 0.66, floor: 3.83 });
  // the avenue front: two pylons frame a window three storeys high
  for (const f of [PI / 2, -PI / 2]) b.at(0, 0, 0, f, () => b.at(0, 0, 64.7, 0, () => { for (const e of [-1, 1]) { b.box(e * 6.3, -1, 0.2, 3, 25.5, 2, 0.12); b.box(e * 6.3, 24.5, 0.2, 2.2, 2.6, 1.5, 0.3); b.as(K.Carved, tint(st, 0.96), () => b.box(e * 6.3, 21.3, 0.35, 2.4, 2, 1.9)); } b.box(0, 19.5, 0, 9.8, 4, 1.4, 0.1); b.as(K.Glass, 0xffffff, () => b.quad([-4.8, 5.6, 0.3], [4.8, 5.6, 0.3], [4.8, 19.5, 0.3], [-4.8, 19.5, 0.3]), 0.7); b.as(K.Lead, 0xd4d6d6, () => { for (let i = 0; i <= 6; i++) b.box(-4.8 + i * 1.6, 5.6, 0.38, 0.22, 13.9, 0.24); for (const y of [9.2, 13, 16.4]) b.box(0, y, 0.4, 9.6, 0.3, 0.2); }); }));
  storeys(b, notched(94.2, 50.4, 8.5, 5), 18.5, 75, S); storeys(b, notched(71.3, 50.4, 6, 4.5), 75, 90, S); storeys(b, notched(68, 41.5, 6, 4), 90, 115, S);
  storeys(b, notched(55.9, 41.5, 5.2, 4.2), 115, 255, S); storeys(b, notched(51.9, 37.5, 5.2, 4.2), 255, 290, S); storeys(b, notched(45.4, 29.1, 4, 3), 290, 309, S); storeys(b, notched(43.4, 26.9, 4, 3), 309, 319, S); b.flood = 0.95;
  storeys(b, rect(37.4, 20.8), 319, 330, { ...S, bay: 3.4, glass: 0.7 }, { parapet: 2.4 });
  // mast: four fins of steel wings around a glass shaft, stepped drum, cone
  b.mat(K.Lead, 0xc9cdcf); b.prism(chamfer(15.5, 15.5, 3), 330, 338, { bevel: 0.2 }); b.prism(chamfer(12.4, 12.4, 3), 338, 343); b.as(K.Glass, 0xffffff, () => b.lathe([[4.6, 343], [4.6, 369]], b.q(24, 12)), 0.9); b.around(b.q(16, 8), 4.7, () => b.box(0, 343, 0, 0.45, 26, 0.5, 0, { cap: false }));
  for (let i = 0; i < 4; i++) b.at(0, 343, 0, i * PI / 2 + PI / 4, () => { for (const e of [-1, 1]) b.at(e * 0.8, 0, 0, PI / 2, () => b.plate([[-7.6, 0], [-4.4, 0], [-4.4, 25.5], [-5, 25.5], [-5.6, 20], [-6.4, 8]], 0.4)); b.quad([-0.6, 0, 6.8], [0.6, 0, 6.8], [0.6, 25, 4.7], [-0.6, 25, 4.7]); });
  b.lathe([[5.4, 369], [5.7, 369.6], [5.7, 372.4], [5, 372.8], [5, 375.2], [4.2, 375.6], [3.9, 378], [2.6, 380.6], [1.5, 381.6]], b.q(28, 12)); b.as(K.Glass, 0xffffff, () => b.lathe([[5.74, 370.2], [5.74, 371.9]], b.q(28, 12)), 0.95);
  b.as(K.Iron, 0x9a9da0, () => { if (near) { for (const [r, y0, y1] of [[1.1, 381, 405], [0.65, 405, 424]] as const) { for (let i = 0; i < 4; i++) { const a = i * PI / 2, c: P3 = [Math.cos(a) * r, 0, Math.sin(a) * r], d: P3 = [Math.cos(a + PI / 2) * r, 0, Math.sin(a + PI / 2) * r]; b.beam([c[0], y0, c[2]], [c[0], y1, c[2]], 0.18); for (let y = y0; y < y1 - 1; y += 2.4) b.beam([c[0], y, c[2]], [d[0], y + 2.4, d[2]], 0.1); } } for (let i = 0; i < 6; i++) b.lathe([[1.3, 386 + i * 3], [1.3, 387.6 + i * 3]], 8); } else b.beam([0, 381, 0], [0, 424, 0], 1.2); b.tube([[0, 423, 0], [0, 443, 0]], [0.32, 0.12], 6); });
}

/** seven nested sunbursts of steel over a brick tower, needle on top */
export function chrysler(b: Builder) {
  const near = b.near, br = 0xd9d6ce, S: Skin = { stone: br, k: K.Plaster, bay: 3.35, glass: 0.52, floor: 3.55, span: 0x77787a, spanK: K.Plaster }; b.flood = 0.55;
  // two wings along the side streets, the entrance court between them
  const lot: P2[] = [[-32, 32], [31.5, 32], [31.5, -32], [-32, -32]]; streetFloor(b, lot, 7, 0x4a4643, 6.4, (e, i, n) => (e === 2 ? Math.abs(i - (n - 1) / 2) < 1 : i % 4 === 2));
  b.at(0, 0, -32.2, PI, () => b.as(K.Marble, 0x2c2a2b, () => { b.wall(17, 15.5, [{ x: 0, y: 0, w: 9, h: 12.4, rise: 5.4, arch: 'flat', fill: 'glass', depth: 1.4, frame: 0.8, frameK: K.Lead, frameCol: 0xc9cdcf }], { back: 0.6 }); }));
  storeys(b, lot, 7, 15, { ...S, floor: 4, glass: 0.6 }, { parapet: 0.8 });
  for (const e of [-1, 1]) { const at = (w: number, l: number, x: number): P2[] => rect(w, l, e * x, 1); storeys(b, at(18.8, 62, 22.2), 15, 50, S); storeys(b, at(12.9, 52, 19.4), 50, 70, S); storeys(b, at(10.3, 46.5, 18.6), 70, 80, S); }
  storeys(b, rect(27, 44, 0, 4), 15, 62, S); const shaft = notched(35, 29.4, 4.2, 4.2); storeys(b, shaft, 62, 112, S);
  // frieze of the 31st floor: grey band with wheels, a winged steel cap on every corner
  b.as(K.Plaster, 0x8a8a8c, () => b.mould(shaft, true, [[0, 108], [0.12, 108.1], [0.12, 111.6], [0, 111.8]])); if (near) b.as(K.Lead, 0xcfd3d6, () => edges(b, shaft, 109.8, (l) => { for (let i = 0, n = Math.floor(l / 3); i < n; i++) b.at((i - (n - 1) / 2) * 3, 0, 0.16, 0, () => { const c: P2[] = Array.from({ length: 12 }, (_, k) => [Math.cos((k / 12) * TAU) * 0.9, Math.sin((k / 12) * TAU) * 0.9]); b.stroke(c, 0.26, 0, 0.14, true); }); }));
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.at(x * 14.6, 112.8, z * 11.8, Math.atan2(x, z), () => b.as(K.Lead, 0xd8dcde, () => { b.lathe([[1.1, 0], [1.3, 1], [0.7, 1.7], [0.95, 2.6], [0.6, 3.3], [0, 3.7]], b.q(12, 6)); for (const e of [-1, 1]) b.at(0, 0.8, 0, e * 0.9, () => b.plate([[0, 0], [e * 3.2, 1], [e * 3.4, 1.9], [0, 1.5]], 0.25)); }));
  storeys(b, notched(31.5, 27.6, 4.6, 4.2), 112, 196, S); storeys(b, notched(26.4, 25, 2.2, 2.2), 196, 205, S);
  // eagles look out over the corners of the 61st floor
  for (const x of [-1, 1]) for (const z of [-1, 1]) for (const s of [0, 1]) b.at(s ? x * 13.2 : x * 11.3, 196.6, s ? z * 9.4 : z * 12.5, s ? (x * PI) / 2 : z > 0 ? 0 : PI, () => b.as(K.Lead, 0xd8dcde, () => { b.tube([[0, 0.2, -1.4], [0, 0.7, 0.6], [0, 0.9, 2.2]], [0.75, 0.85, 0.6], near ? 8 : 4); b.lathe([[0.6, 0]], 3); b.at(0, 0.7, 2.4, 0, () => b.box(0, 0, 0.2, 0.9, 0.7, 1.4, 0.2)); b.tube([[0, 1, 3.2], [0, 0.75, 3.9], [0, 0.3, 4]], [0.34, 0.24, 0.05], 5); }));
  b.flood = 0.9; const steel = 0xd2d7da, arc: [w: number, foot: number, top: number, half: number, n: number][] = [[21.6, 205, 226, 11.3, 9], [19, 208, 234.5, 10.1, 9], [16.2, 214, 242.5, 8.7, 7], [13.4, 221, 250.5, 7.3, 7], [10.6, 229, 258.5, 5.9, 5], [7.8, 238, 266.5, 4.5, 5], [5.2, 247, 274.5, 3.2, 3]];
  b.mat(K.Lead, steel);
  for (const [w, y0, y1, L, tri] of arc) {
    const m = b.q(20, 8), h = y1 - y0, c = (k: number): P2[] => Array.from({ length: m + 1 }, (_, i) => { const a = (i / m) * PI; return [Math.cos(a) * (w / 2) * k, Math.pow(Math.sin(a), 0.88) * h * k]; }), o = c(1);
    b.at(0, y0, 0, 0, () => { for (let s = 0; s < 4; s++) b.at(0, 0, 0, s * PI / 2, () => {
      if (s < 2) b.surface(m, 1, (i, j) => [o[i][0], o[i][1], L - 2 * L * j, (i / m) * h * 2, j * 2 * L]); b.at(0, 0, L, 0, () => { b.face(o, [], 0); if (near) b.stroke(o.map(([x, y]) => [x * 0.985, y * 0.985] as P2), w * 0.035, 0, 0.35);
        for (let i = 0; i < tri; i++) { const a = PI * (0.13 + 0.74 * ((i + 0.5) / tri)), d = (PI * 0.74) / tri * 0.36, P = (q: number, k: number): P2 => [Math.cos(q) * (w / 2) * k, Math.pow(Math.sin(q), 0.88) * h * k], t = [P(a - d, 0.74), P(a, 0.94), P(a + d, 0.74)]; b.as(K.Glass, 0xffffff, () => b.face(t, [], 0.06), 0.9); if (near) b.as(K.Lead, tint(steel, 0.8), () => b.stroke(t, 0.16, 0.04, 0.2, true)); }
        if (near) for (let i = 0; i <= tri; i++) { const a = PI * (0.13 + 0.74 * (i / tri)); b.beam([Math.cos(a) * w * 0.36, Math.sin(a) * h * 0.72, 0.08], [Math.cos(a) * w * 0.48, Math.pow(Math.sin(a), 0.88) * h * 0.96, 0.08], 0.14, 0.14); } }); }); });
  }
  b.loft([[2.6, 268], [1.7, 275], [1.15, 282], [0.6, 296], [0.28, 310], [0.05, 319]].map(([r, y]) => ({ p: chamfer(r * 2, r * 2, r * 0.5), y })));
}

// ---------------------------------------------------------------- Liberty
/** cross-section of the robe by height: half width, half depth, sideways and forward shift of the middle */
const BODY: [y: number, rx: number, rz: number, cx: number, cz: number][] = [[0, 5.5, 4.9, 0, 0.1], [3, 5.25, 4.7, 0, 0.1], [8, 4.95, 4.3, 0.05, 0], [13, 4.7, 4, 0.1, -0.1], [17, 4.35, 3.7, 0.15, -0.1], [20, 4.1, 3.35, 0.1, 0], [23, 4.25, 3.35, 0, -0.05], [25.2, 4.5, 3.05, 0, 0.05], [26.7, 4.1, 2.5, 0, 0.15], [27.5, 2.5, 1.9, 0, 0.1], [28.1, 1.2, 1.3, 0, 0], [28.9, 1.1, 1.2, 0, 0], [30.4, 1.02, 1.1, 0, -0.1]];
const mixRow = (y: number) => { let i = 0; while (i < BODY.length - 2 && BODY[i + 1][0] < y) i++; const a = BODY[i], c = BODY[i + 1], t = Math.max(0, Math.min(1, (y - a[0]) / (c[0] - a[0]))), s = t * t * (3 - 2 * t); return [1, 2, 3, 4].map((k) => a[k] + (c[k] - a[k]) * s); };
const ramp = (a: number, c: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (c - a))); return t * t * (3 - 2 * t); };
/** fold with a rounded crest and a sharp valley, -1..1 */
const fold = (x: number) => 1 - 2 * Math.pow(Math.abs(Math.sin(x)), 0.75);
const soft = (x: number) => Math.cos(2 * x);
/** point on the draped figure; a = 0 looks forward (-z), growing to her right (+x) */
function robe(a: number, y: number): P3 {
  const [rx, rz, cx, cz] = mixRow(y), s = Math.sin(a), c = Math.cos(a), low = 1 - ramp(16, 24, y), up = ramp(26, 28, y);
  // under-robe: long vertical folds that spread at the foot, the left knee pushes through
  let d = (0.3 * low + 0.1) * (1 - up) * fold(a * 11 + 0.7 * Math.sin(a * 3 + 1) + 0.25 * Math.sin(y * 0.35 + a * 2)) + 0.5 * low * Math.exp(-((a + 0.42) ** 2) / 0.09 - ((y - 9.5) ** 2) / 26) + 0.35 * (1 - ramp(0, 1.6, y));
  // mantle: from the left shoulder across the breast to the right hip, its hem hangs lower at the left and at the back
  const w = Math.atan2(s, c), hem = 9.5 + 5.2 * Math.sin(w - 0.25) + (Math.abs(w) > 2 ? -3 * (Math.abs(w) - 2) : 0), neck = 25.8 + 4 * Math.min(0, Math.sin(w + 0.15)) * -1 - 7.5 * Math.exp(-((w - 0.55) ** 2) / 0.5), on = ramp(hem - 0.25, hem + 0.45, y) * (1 - ramp(neck - 0.3, neck + 0.6, y));
  d += on * (0.62 + 0.24 * soft(y * 0.62 + 2.1 * Math.sin(w * 0.5 + 0.5) * 2.2 + w * 1.1) * (1 - 0.4 * up)); if (y > 19 && y < 25.5) d += (1 - on) * 0.42 * (Math.exp(-((a - 0.5) ** 2) / 0.07) + Math.exp(-((a + 0.5) ** 2) / 0.07)) * Math.exp(-((y - 23.4) ** 2) / 1.6);
  return [cx + s * (rx + d), y, -(cz + 0) - c * (rz + d)];
}
/** Statue on the granite pedestal in the star of Fort Wood; heights from the published section */
export function liberty(b: Builder) {
  const near = b.near, gr = 0xc6bca6, star: P2[] = [[35.3, 18.9], [34.9, 35.3], [18.3, 34.3], [12.7, 47.9], [2.6, 39.4], [-9.1, 48.2], [-16.2, 35], [-32.7, 34.5], [-32.5, 18.5], [-46, 13], [-34.9, 1.3], [-46.8, -10.2], [-32.9, -16.8], [-33.3, -36.6], [-17.8, -33.4], [0.4, -52.2], [18.9, -33.2], [35.3, -36], [35.4, -17.1], [49.3, -11], [37.9, 0.7], [49.4, 13]].map((p) => p as P2).reverse(); b.flood = 0.9;
  { let s = 0; for (let i = 0; i < star.length; i++) { const p = star[i], q = star[(i + 1) % star.length]; s += p[0] * q[1] - q[0] * p[1]; } if (s > 0) star.reverse(); }
  b.mat(K.Ashlar, 0xa9a08e); b.mould(star, true, [[0.8, -2], [0.25, 8.4], [0.55, 8.6], [0.55, 9.3], [0.1, 9.4], [0.1, 10.4], [-0.7, 10.4], [-0.7, 9.2]]); b.as(K.Paving, 0xb4ab98, () => b.slab(star, 9.2)); b.as(K.Mud, 0x74845a, () => b.mould(rect(47, 47), true, [[0, 9.2], [-4, 11.9]]));
  if (near) edges(b, star, 0, (l) => { if (l > 9) b.as(K.Dark, 0x241d17, () => { for (const x of [-0.25, 0.25]) b.quad([x * l - 0.3, 5.4, 0.62], [x * l + 0.3, 5.4, 0.62], [x * l + 0.3, 6.6, 0.55], [x * l - 0.3, 6.6, 0.55]); }); });
  // stairs up from the terrace, foundation, shaft with loggias
  b.mat(K.Ashlar, gr); b.prism(rect(39.8, 39.8), 9, 14, { bevel: 0.15 }); b.mould(rect(39.8, 39.8), true, [[0, 14], [0, 15], [-0.6, 15], [-0.6, 14]]); for (const f of [0, 1, 2, 3]) b.at(0, 9.2, 0, f * PI / 2, () => { for (let i = 0; i < b.q(16, 5); i++) { const n = b.q(16, 5); b.box(0, 0, 19.9 + 0.35 * (n - i) * (16 / n), 9, ((i + 1) * 4.8) / n, 0.36 * (16 / n)); } });
  b.loft([{ p: rect(28, 28), y: 14 }, { p: rect(26.4, 26.4), y: 18 }]); b.mould(rect(26.4, 26.4), true, [[0, 18], [0.35, 18.1], [0.35, 18.8], [0, 19]]); b.slab(rect(26.4, 26.4), 19); b.loft([{ p: rect(20.6, 20.6), y: 19 }, { p: rect(19, 19), y: 26 }]);
  if (near) b.sides(20, 20, () => { for (let i = 0; i < 10; i++) b.at(-8.4 + i * 1.87, 23.4, -0.05, 0, () => { b.lathe([[0.62, 0], [0.62, 0.1]], 12); b.as(K.Carved, tint(gr, 0.97), () => b.box(0, 0, -0.1, 1.3, 1.3, 0.5, 0.2)); }); });
  b.mould(rect(19, 19), true, [[0, 26], [0.7, 26.3], [0.8, 27.2], [0, 27.4], [-1, 27.4]]); b.loft([{ p: rect(17, 17), y: 27.2 }, { p: rect(15.4, 15.4), y: 43.2 }]);
  b.sides(16.4, 16.4, () => { const y = 28.6; b.as(K.Dark, 0x2a2520, () => b.quad([-4.6, y, 0.12], [4.6, y, 0.12], [4.6, 40.6, -0.3], [-4.6, 40.6, -0.3])); for (const x of [-4.4, -1.5, 1.5, 4.4]) b.box(x, y, 0.1, 0.95, 11.2, 1, 0.05); b.box(0, 39.6, 0.05, 10.2, 1.3, 1.2, 0.05); b.box(0, y - 0.3, 0.2, 10.4, 1.3, 1.1, 0.05); for (const e of [-1, 1]) for (let k = 0; k < b.q(8, 0); k++) b.box(e * 6.6, 28.2 + k * 1.85, 0.12 - k * 0.055, 3, 1.55, 0.5, 0.12); });
  b.mould(rect(15.4, 15.4), true, [[0, 43], [0.3, 43.2], [0.35, 44.2], [1.1, 44.8], [1.3, 45.6], [1.3, 46.9], [0.7, 46.9], [0.7, 45.9], [-2, 45.9]]); if (near) b.sides(17, 17, () => { for (let i = 0; i < 14; i++) b.box(-7.6 + i * 1.17, 44.2, -0.3, 0.55, 0.6, 0.9); }); b.slab(rect(16.4, 16.4), 45.95); b.prism(chamfer(12.6, 11.8, 2), 45.9, 47.4, { bevel: 0.15 });
  const cu = 0x84b09d; b.mat(K.Iron, cu); b.flood = 1;
  b.at(0, 47.2, 0, 0, () => {
    const na = b.q(168, 44), ny = b.q(84, 22); b.surface(na, ny, (i, j) => { const a = -(i / na) * TAU, y = (j / ny) * 30, p = robe(a, y); return [p[0], p[1], p[2], (i / na) * 30, y]; }, { wrap: true, ao: (i, j) => { const a = -(i / na) * TAU, y = (j / ny) * 30, p = robe(a, y), q = mixRow(y), r = Math.hypot((p[0] - q[2]) / q[0], (p[2] + q[3]) / q[1]) - 1; return Math.max(0.52, Math.min(1, 0.68 + r * 3.2)); } });
    // sandalled feet and broken chain under the hem
    for (const e of [-1, 1]) b.tube([[e * 1.8 - 0.3, 0.3, -3.6], [e * 1.9 - 0.3, 0.45, -5], [e * 2 - 0.3, 0.2, -6]], [0.8, 0.7, 0.4], 8);
    const drape = (p: P3[], r: number[], n: number, amp: number, seg = b.q(40, 10)) => { const m = b.q((p.length - 1) * 5, p.length - 1), P = (t: number): [P3, number] => { const q = t * (p.length - 1), i = Math.min(p.length - 2, Math.floor(q)), f = q - i, g = (k: number) => p[Math.max(0, Math.min(p.length - 1, k))], cr = (k: number) => 0.5 * (2 * g(i)[k] + (g(i + 1)[k] - g(i - 1)[k]) * f + (2 * g(i - 1)[k] - 5 * g(i)[k] + 4 * g(i + 1)[k] - g(i + 2)[k]) * f * f + (3 * g(i)[k] - g(i - 1)[k] - 3 * g(i + 1)[k] + g(i + 2)[k]) * f * f * f); return [[cr(0), cr(1), cr(2)], r[i] + (r[i + 1] - r[i]) * f]; };
      b.surface(seg, m, (i, j) => { const t = j / m, [c, rr] = P(t), [d] = P(Math.min(1, t + 0.02)), [e] = P(Math.max(0, t - 0.02)), T: P3 = [d[0] - e[0], d[1] - e[1], d[2] - e[2]], l = Math.hypot(...T) || 1, u: P3 = Math.abs(T[1] / l) > 0.8 ? [1, 0, 0] : [0, 1, 0], s: P3 = [T[1] * u[2] - T[2] * u[1], T[2] * u[0] - T[0] * u[2], T[0] * u[1] - T[1] * u[0]], sl = Math.hypot(...s), v: P3 = [(s[1] * T[2] - s[2] * T[1]) / sl / l, (s[2] * T[0] - s[0] * T[2]) / sl / l, (s[0] * T[1] - s[1] * T[0]) / sl / l], a = (i / seg) * TAU, R = rr * (1 + (amp ? amp * fold(a * n / 2 + t * 3) : 0)); return [c[0] + (s[0] / sl * Math.cos(a) + v[0] * Math.sin(a)) * R, c[1] + (s[1] / sl * Math.cos(a) + v[1] * Math.sin(a)) * R, c[2] + (s[2] / sl * Math.cos(a) + v[2] * Math.sin(a)) * R, a * rr, t * 8]; }, { wrap: true, flip: true }); };
    // right arm with the torch, sleeve falling back from it
    drape([[2.6, 24.6, 0.1], [4.1, 27.6, 0], [4.9, 30.4, -0.2], [5.2, 32, -0.25]], [2.5, 2.2, 1.75, 1.45], 11, 0.1); drape([[4.6, 29.4, -0.15], [5.3, 33.2, -0.35], [5.6, 36.2, -0.6], [5.7, 38, -0.75]], [1.3, 1.14, 0.86, 0.66], 0, 0, b.q(18, 7)); drape([[3.6, 27, 0.6], [4.4, 24, 1.2], [4.5, 20.5, 1.3], [4.2, 17.2, 1]], [1.1, 1.5, 1.35, 0.5], 9, 0.16);
    b.at(5.75, 37.6, -0.8, 0, () => { b.lathe([[0.62, 0], [0.86, 0.5], [0.9, 1.1], [0.6, 1.7]], b.q(14, 7), { mod: (a) => 1 + 0.09 * Math.cos(a * 5) }); b.lathe([[0.1, -1.6], [0.4, -1.2], [0.42, 1.4], [0.55, 2.4], [1.15, 3.2], [1.95, 3.55], [2.1, 3.7], [2.1, 3.95], [1.3, 4]], b.q(20, 9)); if (near) { b.around(16, 1.98, () => b.box(0, 3.95, 0, 0.09, 0.95, 0.09)); b.lathe([[1.92, 4.86], [2.05, 4.9], [2.05, 5.02], [1.92, 5.02]], 20); } b.lathe([[1.15, 3.95], [1.2, 4.9], [1.35, 5.1], [0.9, 5.2]], b.q(16, 8)); b.as(K.Gold, 0xffc64a, () => b.lathe([[0.85, 5.1], [1.32, 5.8], [1.42, 6.6], [1.1, 7.6], [0.55, 8.6], [0.12, 9.5], [0, 9.7]], b.q(20, 8), { mod: (a, t) => 1 + 0.16 * Math.sin(a * 6 + t * 5) * (1 - t * 0.3) })); });
    // left arm carries the tablet of the law
    drape([[-3, 25.4, 0.1], [-4.9, 23, 0], [-5.6, 20.6, -0.6], [-5.2, 19.4, -2.6]], [2.2, 1.95, 1.7, 1.15], 11, 0.1); drape([[-5.1, 19.5, -2.2], [-4.6, 19.2, -3.8], [-4.2, 19.5, -4.9]], [0.92, 0.72, 0.6], 0, 0, b.q(14, 6)); drape([[-5.6, 20.8, -0.6], [-6, 17, -0.6], [-5.9, 12.6, -0.3], [-5.4, 8.6, 0]], [1.5, 1.7, 1.5, 0.6], 9, 0.17);
    b.at(-4.9, 22, -4, 0.42, () => { b.box(0, -3.55, 0, 4.1, 7.1, 0.62, 0.08); if (near) { b.box(0, -3.15, -0.36, 3.4, 6.3, 0.1); b.box(0, -2.75, -0.42, 2.6, 5.5, 0.06); } }, 1, 0.2, 0.12); for (let i = 0; i < b.q(4, 0); i++) b.tube([[-4.6 + i * 0.42, 18.5, -4.7], [-4.6 + i * 0.42, 18.45, -5.25], [-4.6 + i * 0.42, 19.1, -5.4]], 0.2, 6);
    // head: long oval face, hair drawn back, diadem with its windows and seven rays
    b.at(0, 28.7, -0.25, 0, () => {
      const n = b.q(48, 14), m = b.q(36, 10); b.surface(n, m, (i, j) => { const a = -(i / n) * TAU, t = j / m, th = t * PI, y = 2.45 - Math.cos(th) * 2.45, w = Math.atan2(Math.sin(a), Math.cos(a)), front = Math.max(0, Math.cos(a)), g = (x: number, y0: number, sx: number, sy: number) => Math.exp(-((w - x) ** 2) / sx - ((y - y0) ** 2) / sy); const r = Math.pow(Math.sin(th), 0.82); let d = 0;
        d += 0.34 * g(0, 2.05, 0.014, 0.12) + 0.2 * g(0, 2.6, 0.012, 0.25) + 0.1 * g(0, 1.22, 0.05, 0.02) + 0.09 * g(0, 1, 0.04, 0.02) + 0.16 * g(0, 0.45, 0.06, 0.08) + 0.13 * (g(0.34, 2.98, 0.05, 0.03) + g(-0.34, 2.98, 0.05, 0.03)) - 0.16 * (g(0.32, 2.62, 0.022, 0.035) + g(-0.32, 2.62, 0.022, 0.035)) - 0.05 * g(0, 1.11, 0.06, 0.004);
        if (Math.abs(w) > 1.05 && y > 0.9) d += (0.22 + 0.07 * fold(y * 3.2 + w * 3)) * ramp(1.05, 1.3, Math.abs(w)); if (y > 3.6) d += 0.1 + 0.05 * fold(w * 9); return [Math.sin(a) * (1.62 * r + d), y, -Math.cos(a) * ((1.85 - 0.12 * front) * r + d) + 0.1, a * 1.8, y]; }, { wrap: true });
      b.at(0, 2.9, 1.7, 0, () => b.lathe([[0.3, -0.9], [0.95, -0.4], [1.05, 0.2], [0.7, 0.8], [0, 1.05]], b.q(14, 6), { mod: (a) => 1 + 0.05 * Math.sin(a * 9) })); for (const e of [-1, 1]) b.tube([[e * 1.2, 1.6, 0.9], [e * 1.35, 0.3, 1], [e * 1.5, -1.2, 0.7]], [0.4, 0.34, 0.16], 6);
      b.at(0, 3.55, 0, 0, () => { b.lathe([[1.95, 0], [2.08, 0.15], [2.2, 0.95], [2.32, 1.1], [2.32, 1.3], [1.9, 1.35]], b.q(36, 14), { a0: PI * 0.42, a1: PI * 1.58 }); if (near) b.as(K.Dark, 0x1f2a26, () => { for (let i = 0; i < 25; i++) { const a = PI + (i - 12) * 0.128; b.at(Math.sin(a) * 2.17, 0.32, Math.cos(a) * 2.17, a, () => b.quad([-0.09, 0, 0.02], [0.09, 0, 0.02], [0.09, 0.5, 0.09], [-0.09, 0.5, 0.09])); } });
        for (let i = 0; i < 7; i++) { const f = (i - 3) * 0.42, u: P3 = [Math.sin(f), Math.cos(f) * 0.86, -Math.cos(f) * 0.52], p0: P3 = [Math.sin(f) * 1.9, 0.9 + Math.cos(f) * 0.35, -Math.cos(f) * 1.6]; b.tube([p0, [p0[0] + u[0] * 1.6, p0[1] + u[1] * 1.6, p0[2] + u[2] * 1.6], [p0[0] + u[0] * 3.7, p0[1] + u[1] * 3.7, p0[2] + u[2] * 3.7]], [0.3, 0.2, 0.02], 4); } });
    });
  });
}

/** Obelisk of white marble; the builders changed the quarry a quarter of the way up. */
export function washington(b: Builder) {
  const W0 = 16.8, W1 = 10.5, H = 152.4, cut = 46, wc = W0 + ((W1 - W0) * cut) / H; b.flood = 1; b.as(K.Paving, 0xb9b3a6, () => { b.lathe([[33, -1.5], [33, 0.1], [0, 0.1]], b.q(48, 20)); b.lathe([[14, 0.1], [14, 0.24], [0, 0.24]], b.q(36, 16)); });
  b.mat(K.Marble, 0xe6e1d6); b.loft([{ p: rect(W0, W0), y: -1 }, { p: rect(wc, wc), y: cut }]); b.mat(K.Marble, 0xe2d9cb); b.loft([{ p: rect(wc, wc), y: cut }, { p: rect(W1, W1), y: H }]); b.loft([{ p: rect(W1, W1), y: H }, { p: rect(0.4, 0.4), y: 169 }]); b.as(K.Lead, 0xcfd2d4, () => b.loft([{ p: rect(0.4, 0.4), y: 169 }, { p: rect(0.02, 0.02), y: 169.3 }]));
  b.sides(W1, W1, (s) => { b.as(K.Dark, 0x1c1a19, () => { for (const x of [-1.9, 1.9]) b.quad([x - 0.45, 153.6, -0.35], [x + 0.45, 153.6, -0.35], [x + 0.45, 154.4, -0.61], [x - 0.45, 154.4, -0.61]); }); if (s === 1) b.at(0, 0, (W0 - W1) / 2, 0, () => { b.as(K.Marble, 0xded8cb, () => { b.box(0, 0, 0.2, 4.4, 5.4, 0.9, 0.05); b.box(0, 5.4, 0.2, 5, 0.6, 1.2, 0.05); }); b.as(K.Dark, 0x17181a, () => b.quad([-1.3, 0.2, 0.7], [1.3, 0.2, 0.7], [1.3, 4.6, 0.7], [-1.3, 4.6, 0.7])); }); });
}

/** Nine rounded terraces, four stairs of 91 steps, the snakes at the foot of the northern one, temple on top */
export function castillo(b: Builder) {
  const near = b.near, st = 0xbfb7a4, N = 9, h = 2.66, half = (i: number) => 27.7 - i * 2.22, sw = 4.6, top = N * h; b.flood = 1;
  for (let i = 0; i < N; i++) { const r = half(i), y = i * h, c = 1.7, p = near ? rounded(r, c) : chamfer(r * 2, r * 2, c); b.mat(near ? K.Rubble : K.Ashlar, tint(st, 0.94 + 0.06 * (i % 2))); b.mould(p, true, [[0.12, i ? y : -2], [-0.25, y + h * 0.78], [0.02, y + h * 0.8], [0.02, y + h], [-0.3, y + h]]); b.slab(p, y + h - 0.01);
    if (near) b.sides(r * 2 - 0.3, r * 2 - 0.3, (_s, l) => b.as(K.Ashlar, st, () => { const a = sw + 1.4, len = l / 2 - c - a, n = Math.max(1, Math.round(len / 2.6)); for (const e of [-1, 1]) for (let k = 0; k < n; k++) b.box(e * (a + ((k + 0.5) * len) / n), y + h * 0.16, 0.05, (len / n) * 0.72, h * 0.6, 0.3, 0.03); })); }
  for (let s = 0; s < 4; s++) b.at(0, 0, 0, s * PI / 2, () => { // stair in the wall frame: foot at z = 36, head at the platform
    const z0 = 35.6, z1 = half(8) - 0.4, n = near ? 91 : 13, dz = (z0 - z1) / n, dy = top / n; b.mat(K.Ashlar, tint(st, 1.03)); for (let i = 0; i < n; i++) { const z = z0 - i * dz, y = i * dy; b.quad([-sw, y, z], [sw, y, z], [sw, y + dy, z], [-sw, y + dy, z], [0.7, 0.7, 1, 1]); b.quad([-sw, y + dy, z], [sw, y + dy, z], [sw, y + dy, z - dz], [-sw, y + dy, z - dz], [1, 1, 0.75, 0.75]); }
    for (const e of [-1, 1]) b.at(e * (sw + 0.55), 0, 0, -PI / 2, () => b.plate([[z1 - 0.6, 0], [z1 - 0.6, top + 0.35], [z1, top + 0.35], [z0 + 0.4, 0.9], [z0 + 0.4, -1], [z1, -1]].map(([z, y]) => [z, y] as P2).reverse(), 1.1));
    if (s === 2) for (const e of [-1, 1]) b.at(e * (sw + 0.55), 0, z0 + 0.4, 0, () => b.as(K.Carved, tint(st, 0.95), () => { b.box(0, -0.5, 0.9, 1.3, 1.5, 2.2, 0.25); b.box(0, 1.05, 0.7, 1.25, 0.75, 1.7, 0.3); b.box(0, 0.75, 1.9, 1.05, 0.35, 1.1, 0.1); b.box(0, 0.1, 2.1, 0.5, 0.16, 1.4, 0.05); for (const f of [-1, 1]) b.at(f * 0.62, 1.4, 1.2, 0, () => b.lathe([[0.3, -0.2], [0.3, 0.12], [0, 0.22]], 8)); }));
  });
  // temple: serpent columns in the northern door, frieze with masks
  b.at(0, top, 0, 0, () => { b.mat(K.Ashlar, st); b.box(0, 0, 0, 16.2, 0.5, 18.4, 0.05); const w = 13.4, d = 15.6; b.at(0, 0.5, 0, 0, () => { b.sides(w, d, (s, l) => b.wall(l, 3.6, [s === 2 || s === 0 ? { x: 0, y: 0, w: s === 0 ? 5.6 : 1.5, h: 2.7, fill: 'dark', depth: 0.9, frame: 0 } : { x: 0, y: 0, w: 1.5, h: 2.7, fill: 'dark', depth: 0.9 }])); for (const e of [-1, 1]) b.at(e * 0.98, 0, -d / 2 + 0.3, 0, () => b.as(K.Carved, tint(st, 0.95), () => b.box(0, 0, 0, 0.75, 2.7, 0.75, 0.12)));
    b.mould(rect(w, d), true, [[0, 3.6], [0.4, 3.75], [0.4, 4.1], [0.1, 4.2], [0.1, 5.3], [0.45, 5.45], [0.5, 5.9], [0, 6], [-0.6, 6]]); b.slab(rect(w, d), 5.99); b.sides(w + 0.2, d + 0.2, (_s, l) => b.as(K.Carved, tint(st, 0.93), () => { for (const x of [-0.3, 0, 0.3]) b.box(x * l, 4.3, 0, 1.6, 0.9, 0.3, 0.05); })); }); });
}
