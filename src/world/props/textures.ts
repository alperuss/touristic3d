/** Leaf atlas, painted once on a canvas, in the props worker where it can (half a second of work). 4 x 4 tiles of 256 px, order = treegen `Leaf`. */
import * as THREE from 'three';
import { clamp, lerp, rng, TAU } from '../../core/math';
import { Leaf } from './treegen';

const S = 256, N = 4;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
/** neutral leaf paint: the hue comes from the vertex colours, l = lightness 0..1, h = yellow(+) / blue(-) drift */
const paint = (l: number, h = 0) => `rgb(${Math.round(clamp(l * (1 + h * 0.14), 0, 1) * 255)},${Math.round(clamp(l, 0, 1) * 255)},${Math.round(clamp(l * (1 - h * 0.3), 0, 1) * 255)})`;

type Shape = 'ovate' | 'heart' | 'lobed' | 'narrow' | 'round' | 'petal';
function outline(c: Ctx, s: Shape, L: number, W: number) {
  c.beginPath(); c.moveTo(0, 0);
  if (s === 'heart') { c.bezierCurveTo(-W * 0.35, -L * -0.12, -W * 0.72, L * 0.18, -W * 0.5, L * 0.48); c.quadraticCurveTo(-W * 0.25, L * 0.8, 0, L); c.quadraticCurveTo(W * 0.25, L * 0.8, W * 0.5, L * 0.48); c.bezierCurveTo(W * 0.72, L * 0.18, W * 0.35, L * -0.12, 0, 0); }
  else if (s === 'lobed') { // five pointed lobes, plane / maple like
    const p = [[-0.3, 0.08], [-0.62, 0.02], [-0.44, 0.28], [-0.78, 0.46], [-0.4, 0.5], [-0.34, 0.72], [-0.16, 0.68], [0, 1], [0.16, 0.68], [0.34, 0.72], [0.4, 0.5], [0.78, 0.46], [0.44, 0.28], [0.62, 0.02], [0.3, 0.08]];
    for (const [x, y] of p) c.lineTo(x * W, y * L);
  } else if (s === 'narrow') { c.quadraticCurveTo(-W * 0.5, L * 0.35, 0, L); c.quadraticCurveTo(W * 0.5, L * 0.35, 0, 0); }
  else if (s === 'round') { c.ellipse(0, L * 0.5, W * 0.5, L * 0.5, 0, 0, TAU); }
  else if (s === 'petal') { c.bezierCurveTo(-W * 0.7, L * 0.5, -W * 0.4, L * 1.05, 0, L * 0.9); c.bezierCurveTo(W * 0.4, L * 1.05, W * 0.7, L * 0.5, 0, 0); }
  else { c.bezierCurveTo(-W * 0.62, L * 0.2, -W * 0.5, L * 0.66, 0, L); c.bezierCurveTo(W * 0.5, L * 0.66, W * 0.62, L * 0.2, 0, 0); }
  c.closePath();
}
/** a = direction the leaf points to (canvas radians, 0 = down) */
function leaf(c: Ctx, x: number, y: number, a: number, L: number, W: number, s: Shape, l: number, h: number) {
  c.save(); c.translate(x, y); c.rotate(a); outline(c, s, L, W); c.fillStyle = paint(l * 0.93, h); c.fill(); c.save(); c.clip();
  c.fillStyle = paint(l * 1.1, h + 0.25); c.fillRect(0, -L * 0.2, W, L * 1.4); c.restore();           // lit half
  c.strokeStyle = paint(l * 1.22, h + 0.3); c.lineWidth = Math.max(0.7, L * 0.035); c.beginPath(); c.moveTo(0, 0); c.lineTo(0, L * 0.92); c.stroke();
  if (L > 24) { c.lineWidth = 0.6; c.beginPath(); for (let i = 1; i < 4; i++) for (const q of [-1, 1]) { c.moveTo(0, L * i * 0.2); c.lineTo(q * W * 0.36, L * (i * 0.2 + 0.16)); } c.stroke(); }
  c.restore();
}
const twig = (c: Ctx, pts: number[], w: number, l = 0.36) => { c.strokeStyle = paint(l, 0.6); c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(pts[0], pts[1]); for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i], pts[i + 1]); c.stroke(); };

/** ragged round sprig: twigs from the middle, leaves in back-to-front layers getting lighter */
function sprig(c: Ctx, r: () => number, o: { n: number; L: number; W: number; s: Shape; R?: number; h?: number }) {
  const R = o.R ?? 104, m = S / 2;
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + r() * 0.8; twig(c, [m, m, m + Math.cos(a) * R * 0.3, m + Math.sin(a) * R * 0.3, m + Math.cos(a + 0.3) * R * 0.62, m + Math.sin(a + 0.3) * R * 0.62], 1.8, 0.45); }
  for (let i = 0; i < o.n; i++) {
    const k = i / o.n, a = r() * TAU, wob = 0.78 + 0.22 * Math.sin(a * 5 + 1.3) * Math.sin(a * 3 + 0.4), q = R * wob * Math.sqrt(lerp(1, r(), lerp(0.5, 1, k))), L = o.L * lerp(0.75, 1.15, r());
    leaf(c, m + Math.cos(a) * (q - L * 0.6), m + Math.sin(a) * (q - L * 0.6), a - Math.PI / 2 + (r() - 0.5) * 1.7, L, o.W * (L / o.L) * lerp(0.7, 1.05, r()), o.s, lerp(0.42, 0.88, k) * lerp(0.88, 1.12, r()), (r() - 0.35) * 1.1 + (o.h ?? 0));
  }
}

const DRAW: Record<number, (c: Ctx, r: () => number) => void> = {
  [Leaf.Broad]: (c, r) => sprig(c, r, { n: 230, L: 26, W: 16, s: 'ovate', R: 116 }),
  [Leaf.Dense]: (c, r) => sprig(c, r, { n: 340, L: 20, W: 12.5, s: 'ovate', R: 118 }),
  [Leaf.Lobed]: (c, r) => sprig(c, r, { n: 135, L: 33, W: 28, s: 'lobed', R: 116 }),
  [Leaf.Heart]: (c, r) => sprig(c, r, { n: 230, L: 22, W: 21, s: 'heart', R: 116 }),
  [Leaf.Olive]: (c, r) => sprig(c, r, { n: 330, L: 26, W: 6.5, s: 'narrow', R: 114, h: -0.5 }),
  [Leaf.Box]: (c, r) => sprig(c, r, { n: 430, L: 14, W: 10, s: 'ovate', R: 118 }),
  [Leaf.Acacia]: (c, r) => { // twice pinnate: many slim feather twigs with tiny leaflets
    for (let i = 0; i < 120; i++) { const a = r() * TAU, q = 100 * Math.sqrt(r()), x = S / 2 + Math.cos(a) * q * 0.86, y = S / 2 + Math.sin(a) * q * 0.86, d = a + (r() - 0.5) * 2.2, L = lerp(20, 34, r()), l = lerp(0.45, 0.95, i / 120), h = r() - 0.3; twig(c, [x, y, x + Math.cos(d) * L, y + Math.sin(d) * L], 1, 0.45); for (let k = 2; k < 11; k++) for (const s of [-1, 1]) leaf(c, x + Math.cos(d) * L * (k / 10.5), y + Math.sin(d) * L * (k / 10.5), d - Math.PI / 2 + s * 1.1, 6.5, 2.9, 'round', l * lerp(0.9, 1.1, r()), h); }
  },
  [Leaf.Birch]: (c, r) => { // hanging strands
    for (let i = 0; i < 17; i++) { const x0 = lerp(34, S - 34, (i + r()) / 17), y0 = lerp(6, 46, r()), len = lerp(120, 200, r()) * (1 - Math.abs(x0 - S / 2) / 420), sway = (r() - 0.5) * 34, f = (t: number) => [x0 + sway * t * t, y0 + len * t]; twig(c, [0, 0.3, 0.6, 1].flatMap(f), 1.2, 0.4); const n = Math.round(len / 5.4); for (let k = 0; k < n; k++) { const [x, y] = f((k + 0.5) / n); leaf(c, x, y, (r() - 0.5) * 2.4, lerp(13, 20, r()), lerp(9, 14, r()), 'ovate', lerp(0.5, 0.95, r()), r() - 0.2); } }
  },
  [Leaf.Blossom]: (c, r) => {
    const R = 106, m = S / 2; for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU + r(); twig(c, [m, m, m + Math.cos(a) * R * 0.9, m + Math.sin(a) * R * 0.9], 2.4, 0.3); }
    for (let i = 0; i < 230; i++) { const k = i / 230, a = r() * TAU, wob = 0.8 + 0.2 * Math.sin(a * 6), q = (R - 9) * wob * Math.sqrt(r()), x = m + Math.cos(a) * q, y = m + Math.sin(a) * q, s = lerp(8, 12.5, r()), l = lerp(0.62, 1, k) * lerp(0.92, 1.05, r()), rot = r() * TAU; for (let p = 0; p < 5; p++) leaf(c, x, y, rot + (p / 5) * TAU, s, s * 0.95, 'petal', Math.min(1, l), 0); c.fillStyle = `rgb(${Math.round(190 * l)},${Math.round(95 * l)},${Math.round(110 * l)})`; c.beginPath(); c.arc(x, y, s * 0.2, 0, TAU); c.fill(); }
  },
  [Leaf.Flowers]: (c, r) => { // true colours: green shrub with blooms (vertex tint is neutral here)
    const R = 110, m = S / 2, g = (l: number) => `rgb(${Math.round(120 * l)},${Math.round(160 * l)},${Math.round(72 * l)})`;
    for (let i = 0; i < 210; i++) { const a = r() * TAU, q = R * (0.82 + 0.18 * Math.sin(a * 5)) * Math.sqrt(r()) - 4, k = i / 210; c.save(); c.translate(m + Math.cos(a) * q * 0.94, m + Math.sin(a) * q * 0.94); c.rotate(r() * TAU); outline(c, 'ovate', 22, 13); c.fillStyle = g(lerp(0.5, 1.05, k)); c.fill(); c.restore(); }
    for (let i = 0; i < 46; i++) { const a = r() * TAU, q = 92 * Math.sqrt(r()), x = m + Math.cos(a) * q, y = m + Math.sin(a) * q, s = lerp(7, 12, r()), t = r(), rgb = t < 0.55 ? [226, 78, 128] : t < 0.85 ? [246, 214, 226] : [214, 60, 74]; for (let p = 0; p < 5; p++) { c.save(); c.translate(x, y); c.rotate((p / 5) * TAU + i); outline(c, 'petal', s, s); c.fillStyle = `rgb(${rgb.map((v) => Math.round(v * lerp(0.85, 1, r()))).join()})`; c.fill(); c.restore(); } c.fillStyle = '#e8c04a'; c.beginPath(); c.arc(x, y, s * 0.2, 0, TAU); c.fill(); }
  },
  [Leaf.Pine]: (c, r) => { // needle tufts at the ends of short twigs
    const m = S / 2; for (let i = 0; i < 25; i++) { const a = r() * TAU, q = 84 * Math.sqrt(r()), x = m + Math.cos(a) * q, y = m + Math.sin(a) * q, l = lerp(0.42, 0.92, i / 25); twig(c, [m + (x - m) * 0.4, m + (y - m) * 0.4, x, y], 3, 0.42); for (let k = 0; k < 44; k++) { const d = a + (r() - 0.5) * 4.6, L = lerp(20, 36, r()); c.strokeStyle = paint(l * lerp(0.75, 1.15, r()), r() - 0.3); c.lineWidth = lerp(1.7, 2.5, r()); c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(d) * L * 0.6, y + Math.sin(d) * L * 0.6, x + Math.cos(d + 0.12) * L, y + Math.sin(d + 0.12) * L); c.stroke(); } }
  },
  [Leaf.Spruce]: (c, r) => { // flat spray: stem from the bottom (trunk) to the top (tip)
    const m = S / 2, needles = (x0: number, y0: number, x1: number, y1: number, L: number, l: number) => { const n = Math.hypot(x1 - x0, y1 - y0) / 2.1, d = Math.atan2(y1 - y0, x1 - x0); for (let k = 0; k <= n; k++) { const t = k / n, x = lerp(x0, x1, t), y = lerp(y0, y1, t); for (const s of [-1, 1]) { const a = d + s * lerp(0.6, 1.15, r()), q = L * lerp(0.7, 1.1, r()) * (1 - t * 0.35); c.strokeStyle = paint(l * lerp(0.75, 1.2, r()), r() * 0.8 - 0.4); c.lineWidth = lerp(1.7, 2.4, r()); c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); c.stroke(); } } };
    twig(c, [m, S, m, 12], 4, 0.34);
    for (let i = 0; i < 11; i++) for (const s of [-1, 1]) { const y = lerp(S - 14, 34, (i + (s > 0 ? 0.4 : 0)) / 11), L = lerp(96, 26, i / 11) * lerp(0.85, 1.1, r()), a = -Math.PI / 2 + s * lerp(1.12, 0.75, i / 11), x1 = m + Math.cos(a) * L, y1 = y + Math.sin(a) * L; twig(c, [m, y, x1, y1], 2, 0.36); needles(m, y, x1, y1, 13, lerp(0.55, 0.86, r())); if (L > 50) for (const f of [0.45, 0.7]) for (const q of [-1, 1]) { const bx = lerp(m, x1, f), by = lerp(y, y1, f), e = a + q * 0.8; needles(bx, by, bx + Math.cos(e) * L * 0.3, by + Math.sin(e) * L * 0.3, 10, lerp(0.6, 0.95, r())); } }
    needles(m, S - 6, m, 12, 14, 0.85);
  },
  [Leaf.Cypress]: (c, r) => { // upright scaly plumes
    for (let i = 0; i < 40; i++) { const k = i / 40, x0 = S / 2 + (r() - 0.5) * 90, y0 = lerp(S - 14, 110, r()), h = lerp(70, 128, r()) * lerp(0.6, 1, y0 / S), lean = (x0 - S / 2) * 0.35 + (r() - 0.5) * 24, l = lerp(0.4, 0.95, k); for (let q = 0; q < 26; q++) { const t = q / 26, x = x0 + lean * t, y = Math.max(8, y0 - h * t); for (const s of [-1, 1]) leaf(c, x, y, Math.PI + s * lerp(0.75, 0.3, t), lerp(19, 7, t), lerp(6.5, 4, t), 'narrow', l * lerp(0.8, 1.15, r()), r() - 0.4); } }
  },
  [Leaf.Frond]: (c, r) => { // half a feather leaf: rachis on the left edge, leaflets to the right and up
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 34; i++) { const y = S - 4 - (i + (pass ? 0.5 : 0)) * (S - 26) / 34, L = lerp(200, 236, r()), a = lerp(0.18, 0.5, i / 34) + (r() - 0.5) * 0.14, l = pass ? lerp(0.72, 0.96, r()) : lerp(0.42, 0.6, r()); c.save(); c.translate(0, y); c.rotate(-Math.PI / 2 - a); outline(c, 'narrow', L, 13); c.fillStyle = paint(l, r() * 0.6 - 0.1); c.fill(); c.strokeStyle = paint(l * 1.2, 0.4); c.lineWidth = 0.8; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, L * 0.9); c.stroke(); c.restore(); }
    c.fillStyle = paint(0.85, 0.8); c.fillRect(0, 0, 5, S);
  },
  [Leaf.Fan]: (c, r) => { // round pleated blade, stalk at the bottom centre
    const x = S / 2, y = S * 0.84; for (let i = 0; i < 33; i++) { const t = i / 32, a = lerp(-2.15, 2.15, t), L = lerp(84, 196, Math.max(0, Math.cos(a * 0.62)) ** 1.6) * lerp(0.92, 1.05, r()); c.save(); c.translate(x, y); c.rotate(Math.PI + a); c.beginPath(); c.moveTo(0, 0); c.lineTo(-10.5, L * 0.56); c.lineTo(-2.5, L); c.lineTo(2.5, L * 0.97); c.lineTo(10.5, L * 0.56); c.closePath(); c.fillStyle = paint(lerp(0.62, 0.86, r()), r() * 0.5); c.fill(); c.fillStyle = paint(0.5, 0.2); c.beginPath(); c.moveTo(0, 0); c.lineTo(10.5, L * 0.56); c.lineTo(3, L * 0.95); c.closePath(); c.fill(); c.restore(); }
    c.fillStyle = paint(0.7, 0.7); c.fillRect(x - 3, y, 6, S - y);
  },
  [Leaf.Dry]: (c, r) => sprig(c, r, { n: 60, L: 30, W: 14, s: 'ovate' }),
};

/** fills transparent texels with nearby colour (no dark fringes) and builds mips that keep the alpha-test coverage of every tile */
function alphaMips(img: ImageData, cut: number) {
  const W = img.width, src = img.data, tile = W / N, base = new Float32Array(W * W * 4), avg = Array.from({ length: N * N }, () => [0, 0, 0, 0]);
  const T = (x: number, y: number, t: number) => Math.floor(y / t) * N + Math.floor(x / t);
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, a = src[i + 3] / 255, q = avg[T(x, y, tile)]; q[0] += src[i] * a; q[1] += src[i + 1] * a; q[2] += src[i + 2] * a; q[3] += a; }
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, o = ((W - 1 - y) * W + x) * 4, a = src[i + 3] / 255, q = avg[T(x, y, tile)], k = Math.min(1, a * 1.6); for (let c = 0; c < 3; c++) base[o + c] = lerp((q[c] / (q[3] || 1)) * 0.82, src[i + c], k); base[o + 3] = a * 255; }
  const cover = (d: Float32Array, w: number, k: number) => { const n = new Float32Array(N * N), t = w / N; for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3] * k > cut * 255) n[T(x, y, t)]++; return n.map((v) => v / (t * t)); };
  const want = cover(base, W, 1), mips: { data: Uint8Array; width: number; height: number }[] = []; let d = base, w = W;
  for (;;) {
    const out = new Uint8Array(w * w * 4), ks = new Float32Array(N * N).fill(1);
    if (w < W && w >= N * 2) { const lo = new Float32Array(N * N).fill(0.3), hi = new Float32Array(N * N).fill(5); for (let it = 0; it < 9; it++) for (let t = 0; t < N * N; t++) { const mid = (lo[t] + hi[t]) / 2, n = tileCover(d, w, t, mid, cut); if (n > want[t]) hi[t] = mid; else lo[t] = mid; ks[t] = (lo[t] + hi[t]) / 2; } } else if (w < N * 2) ks.fill(1.4);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, k = ks[w >= N ? T(x, y, w / N) : 0]; out[i] = d[i]; out[i + 1] = d[i + 1]; out[i + 2] = d[i + 2]; out[i + 3] = Math.min(255, d[i + 3] * k); }
    mips.push({ data: out, width: w, height: w }); if (w === 1) break;
    const h = w / 2, e = new Float32Array(h * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < h; x++) for (let c = 0; c < 4; c++) { const i = (y * 2 * w + x * 2) * 4 + c; e[(y * h + x) * 4 + c] = (d[i] + d[i + 4] + d[i + w * 4] + d[i + w * 4 + 4]) / 4; } d = e; w = h;
  }
  return mips;
}
function tileCover(d: Float32Array, w: number, t: number, k: number, cut: number) { const s = w / N, x0 = (t % N) * s, y0 = Math.floor(t / N) * s; let n = 0; for (let y = y0; y < y0 + s; y++) for (let x = x0; x < x0 + s; x++) if (d[(y * w + x) * 4 + 3] * k > cut * 255) n++; return n / (s * s); }

export const LEAF_CUT = 0.42;
export interface Mip { data: Uint8Array; width: number; height: number }
/** null: this browser has no canvas here (workers of older iPhones) */
export function paintLeaves(): Mip[] | null {
  const cv = typeof document !== 'undefined' ? document.createElement('canvas') : typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(S * N, S * N) : null; if (!cv) return null; cv.width = cv.height = S * N; const c = cv.getContext('2d', { willReadFrequently: true }) as Ctx | null; if (!c) return null;
  for (let i = 0; i < N * N; i++) { c.save(); c.translate((i % N) * S, Math.floor(i / N) * S); c.beginPath(); c.rect(0, 0, S, S); c.clip(); DRAW[i](c, rng(i * 71 + 9)); c.restore(); }
  return alphaMips(c.getImageData(0, 0, S * N, S * N), LEAF_CUT);
}
let atlas: THREE.DataTexture | undefined, painted: Promise<void> | undefined;
/** no tree with leaves may be drawn before this */
export function leavesReady(paint: () => Promise<Mip[] | null>): Promise<void> {
  return (painted ??= paint().catch(() => null).then((m) => { const t = leafAtlas(), mips = (m ?? paintLeaves())!; t.image = mips[0] as never; t.mipmaps = mips as never; t.needsUpdate = true; }));
}
export function leafAtlas(): THREE.DataTexture {
  if (atlas) return atlas; atlas = new THREE.DataTexture(new Uint8Array(4), 1, 1); atlas.generateMipmaps = false; atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.magFilter = THREE.LinearFilter; atlas.anisotropy = 4; atlas.name = 'leaves';
  return atlas;
}
