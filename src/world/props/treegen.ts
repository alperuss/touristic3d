/**
 * Procedural trees: a crown is a set of leaf clusters placed inside a species envelope, every cluster hangs on a real branch.
 * near ~ 1.2-3k triangles, mid ~ 150-300. Runs in a worker (no three.js, no DOM).
 * fx per vertex = flutter 0..1 | phase 0..1 | surface (0 leaf card, >0 bark pattern, see BARK) | openness 0 (deep inside) .. 1 (outer leaf)
 */
import { Tree } from '../../contracts';
import { clamp, lerp, rng, smoothstep, TAU } from '../../core/math';
import { add, bezier, cross, linear, Mesh, mix, norm, sub, type Geo, type V3 } from './mesh';

/** tiles of the leaf atlas (4 x 4), see textures.ts */
export const enum Leaf { Broad, Dense, Lobed, Heart, Olive, Birch, Acacia, Blossom, Pine, Spruce, Cypress, Frond, Fan, Box, Flowers, Dry }
/** bark patterns of the tree shader */
export const enum Bark { Leaf, Furrow, Plane, Birch, Plates, Rings, Gnarled, Core }
export const TREE_KINDS = 12, TREE_VARIANTS = 4;

interface Spec {
  h: number; r: number;                 // nominal height and crown radius
  base: number;                         // crown base as a fraction of the height
  env: (t: number) => number;           // crown radius profile, t = 0 base .. 1 top
  n: number; rc: number; flat: number;  // clusters, their radius, vertical squash
  cards: number; card: number;          // cards per cluster (near), card size relative to rc
  leaf: Leaf; col: number; tip: number; // shade and light leaf colour
  bark: Bark; wood: number; tr: number; // bark pattern, colour, trunk radius
  fork: number;                         // height fraction where the trunk ends and limbs take over (1 = leader to the top)
  limbs: number; stems?: number; lean?: number; up?: number; // how much cards look up (needle pads)
}
const round = (t: number) => Math.sqrt(Math.max(0, 1 - (2 * t - 0.86) ** 2 / 1.32)), egg = (t: number) => Math.sin(Math.PI * clamp(0.1 + t * 0.9, 0, 1) ** 0.72) ** 0.7, disc = (t: number) => Math.sqrt(Math.max(0, 1 - (t - 0.35) ** 2 * 2.2));

/** four shapes per species: two typical ones, a slim or young one, an odd one */
function spec(kind: Tree, v: number): Spec {
  const V = <T>(...a: T[]) => a[v % a.length];
  switch (kind) {
    case Tree.Plane: return { h: V(16, 17, 14, 15), r: V(5.6, 6.2, 4.4, 5.8), base: V(0.3, 0.27, 0.32, 0.36), env: V(round, round, egg, round), n: V(30, 34, 26, 28), rc: V(1.75, 1.8, 1.55, 1.8), flat: 0.82, cards: 15, card: 1.12, leaf: Leaf.Lobed, col: 0x4f7a30, tip: 0x8fb552, bark: Bark.Plane, wood: 0xb9b196, tr: V(0.34, 0.38, 0.26, 0.33), fork: V(0.5, 0.42, 0.62, 0.45), limbs: V(6, 7, 6, 5) };
    case Tree.Pine: return v < 2 // stone pine: umbrella on a bare trunk; the others are irregular Scots / Aleppo pines
      ? { h: V(14, 12.5), r: V(4.9, 4.4), base: V(0.68, 0.64), env: disc, n: V(27, 24), rc: 1.45, flat: 0.55, cards: 17, card: 1.0, leaf: Leaf.Pine, col: 0x3d5c2c, tip: 0x7f9a4e, bark: Bark.Plates, wood: 0x87695a, tr: 0.27, fork: 0.7, limbs: 7, lean: V(0.5, 0.9), up: 0.5 }
      : { h: V(0, 0, 15, 11), r: V(0, 0, 3.6, 3.8), base: V(0, 0, 0.42, 0.34), env: (t) => (1 - t) ** 0.55 * (0.75 + 0.25 * Math.sin(t * 17)) + 0.12, n: V(0, 0, 24, 22), rc: 1.3, flat: 0.5, cards: 16, card: 1.0, leaf: Leaf.Pine, col: 0x3b5a33, tip: 0x7b9654, bark: Bark.Plates, wood: 0x8c6a56, tr: 0.24, fork: 0.93, limbs: 13, lean: V(0, 0, 0.5, 1.1), up: 0.5 };
    case Tree.Linden: return { h: V(12, 13, 9.5, 11), r: V(3.9, 4.0, 2.9, 4.2), base: V(0.24, 0.26, 0.25, 0.22), env: egg, n: V(27, 29, 22, 27), rc: V(1.4, 1.45, 1.2, 1.5), flat: 0.95, cards: 16, card: 1.08, leaf: Leaf.Heart, col: 0x44702c, tip: 0x84b04a, bark: Bark.Furrow, wood: 0x7f7569, tr: V(0.22, 0.24, 0.15, 0.22), fork: 0.86, limbs: V(9, 10, 8, 9) };
    case Tree.Birch: return { h: V(14, 12, 13, 15), r: V(2.9, 2.5, 2.2, 3.1), base: V(0.26, 0.22, 0.3, 0.3), env: (t) => egg(t) * (1 - t * 0.25), n: V(26, 23, 20, 28), rc: 1.05, flat: 1.25, cards: 11, card: 1.35, leaf: Leaf.Birch, col: 0x5c8236, tip: 0xabc060, bark: Bark.Birch, wood: 0xe8e4da, tr: 0.15, fork: 0.96, limbs: 14, lean: 0.35, stems: V(1, 2, 1, 1) };
    case Tree.Acacia: return { h: V(8.5, 7.5, 9.5, 7), r: V(5, 4.6, 4.7, 4.2), base: V(0.66, 0.62, 0.7, 0.6), env: disc, n: V(28, 25, 26, 22), rc: 1.25, flat: 0.42, cards: 13, card: 1.12, leaf: Leaf.Acacia, col: 0x64813a, tip: 0xaebf62, bark: Bark.Furrow, wood: 0x7a6556, tr: V(0.2, 0.18, 0.22, 0.17), fork: V(0.36, 0.3, 0.45, 0.28), limbs: V(6, 6, 5, 5), stems: V(1, 2, 1, 2), up: 0.6 };
    case Tree.Olive: return { h: V(5.2, 4.8, 4.2, 5.6), r: V(2.6, 2.7, 2.1, 2.6), base: V(0.3, 0.28, 0.3, 0.33), env: round, n: V(20, 21, 16, 19), rc: V(0.86, 0.9, 0.76, 0.88), flat: 0.85, cards: 15, card: 1.1, leaf: Leaf.Olive, col: 0x6b7d56, tip: 0xb3bf98, bark: Bark.Gnarled, wood: 0x857a68, tr: V(0.28, 0.33, 0.2, 0.26), fork: V(0.32, 0.27, 0.34, 0.36), limbs: 5, lean: 0.5, stems: V(1, 2, 1, 1) };
    case Tree.Blossom: return { h: V(6, 5.4, 4.6, 6.4), r: V(3.0, 3.1, 2.0, 2.9), base: V(0.32, 0.3, 0.3, 0.34), env: (t) => (t < 0.55 ? 0.55 + t * 0.85 : Math.sqrt(Math.max(0, 1 - ((t - 0.55) / 0.5) ** 2))), n: V(23, 24, 17, 22), rc: V(0.92, 0.95, 0.75, 0.9), flat: 0.8, cards: 15, card: 1.08, leaf: Leaf.Blossom, col: V(0xd98fa6, 0xe3a9ba, 0xe9c9cf, 0xcf7f9b), tip: V(0xffdfe7, 0xffeef1, 0xffffff, 0xffd3df), bark: Bark.Furrow, wood: 0x6b5850, tr: V(0.16, 0.17, 0.11, 0.17), fork: V(0.34, 0.3, 0.36, 0.38), limbs: 6 };
    case Tree.Shrub: return { h: V(1.7, 1.4, 1.9, 1.3), r: V(1.15, 1.2, 0.85, 1.0), base: 0.02, env: (t) => Math.sqrt(Math.max(0, 1 - (t * 0.96) ** 2.4)), n: V(13, 13, 11, 11), rc: V(0.5, 0.5, 0.44, 0.46), flat: 0.9, cards: 14, card: 1.12, leaf: V(Leaf.Box, Leaf.Flowers, Leaf.Dense, Leaf.Flowers), col: V(0x46692c, 0x4f7434, 0x54762f, 0x55773a), tip: V(0x8caa48, 0xffffff, 0x9fb556, 0xffffff), bark: Bark.Furrow, wood: 0x57483a, tr: 0.04, fork: 0.2, limbs: 6 };
    default: return { h: V(12, 12.5, 9, 11), r: V(4.5, 4.9, 3.1, 4.6), base: V(0.26, 0.24, 0.3, 0.28), env: V(round, round, egg, disc), n: V(28, 31, 21, 28), rc: V(1.5, 1.55, 1.2, 1.5), flat: 0.86, cards: 16, card: 1.1, leaf: V(Leaf.Broad, Leaf.Dense, Leaf.Broad, Leaf.Dense), col: V(0x4a7030, 0x456a2e, 0x55793a, 0x4d6b2c), tip: V(0x86ab4a, 0x7ca346, 0x93b655, 0x8ba84c), bark: Bark.Furrow, wood: V(0x83766a, 0x7b7066, 0x8a7f73, 0x7f7265), tr: V(0.26, 0.29, 0.15, 0.27), fork: V(0.5, 0.45, 0.8, 0.42), limbs: V(6, 7, 8, 6) };
  }
}

const tileUv = (l: number, u: number, v: number): [number, number] => { const m = 0.004; return [((l & 3) + m + u * (1 - 2 * m)) / 4, 1 - ((l >> 2) + 1 - m - v * (1 - 2 * m)) / 4]; };
const C = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];

const NOLEAF = typeof location !== 'undefined' && location.search.includes('noleaf');
class Builder {
  readonly g = new Mesh(); readonly r: () => number;
  constructor(seed: number, readonly mid: boolean) { this.r = rng(seed); }
  j(a: number) { return (this.r() * 2 - 1) * a; }
  dir(): V3 { const z = this.j(1), a = this.r() * TAU, s = Math.sqrt(1 - z * z); return [s * Math.cos(a), z, s * Math.sin(a)]; }

  wood(pts: V3[], radii: number[], sides: number, type: Bark, hex: number, dark = 1) {
    const c = linear(hex); this.g.paintLinear(C(c, dark)).fx(0, 0, type, 1).tube(pts, radii, sides, false);
  }
  /**
   * leaf card centred at p facing n, `up` = direction of the texture's top. sn = shading normal.
   * fold > 0 bends it along the midrib (4 triangles) so it never vanishes edge-on.
   */
  card(p: V3, n: V3, up: V3, w: number, h: number, tile: Leaf, sn: V3, col: V3, open: number, fold: number, flutter = 1, centreY = 0.5) {
    const g = this.g, x = norm(cross(up, n)), y = norm(cross(n, x)), ph = this.r(), flip = this.r() < 0.5;
    const at = (u: number, v: number, d: number): V3 => add(add(add(p, x, (u - 0.5) * w), y, (v - centreY) * h), n, d);
    const put = (u: number, v: number, d: number) => { const q = at(u, v, d), k = lerp(0.86, 1.1, v); return g.vert(q, norm(add(sn, add(C(x, (u - 0.5) * 0.7), C(y, (v - 0.5) * 0.5)))), tileUv(tile, flip ? 1 - u : u, v), C(col, k), [flutter * (0.35 + 0.65 * v), ph, 0, open]); };
    if (fold > 0) { const a = [put(0, 0, -fold), put(0.5, 0, 0), put(1, 0, -fold), put(0, 1, -fold), put(0.5, 1, 0), put(1, 1, -fold)]; g.tri(a[0], a[1], a[4]).tri(a[0], a[4], a[3]).tri(a[1], a[2], a[5]).tri(a[1], a[5], a[4]); }
    else { const a = [put(0, 0, 0), put(1, 0, 0), put(1, 1, 0), put(0, 1, 0)]; g.tri(a[0], a[1], a[2]).tri(a[0], a[2], a[3]); }
  }
}

function crownTree(s: Spec, b: Builder) {
  const { r } = b, H = s.h, y0 = H * s.base, hc = H - y0, top = linear(s.tip), low = linear(s.col), centre: V3 = [0, y0 + hc * 0.42, 0];
  const lx = b.j(s.lean ?? 0.25), lz = b.j(s.lean ?? 0.25);
  const axis = (y: number): V3 => { const t = y / H; return [lx * t * t + Math.sin(t * 5 + lx * 9) * 0.05 * H * 0.12, y, lz * t * t + Math.cos(t * 4.2 + lz * 7) * 0.05 * H * 0.12 - 0.006 * H]; };
  // cluster centres: best-candidate sampling keeps them apart, so gaps and bulges look natural
  const N = b.mid ? Math.round(s.n * 0.62) : s.n, rc = b.mid ? s.rc * 1.2 : s.rc, cl: V3[] = [[...add(axis(H - rc * s.flat * 0.9), [b.j(0.15), 0, b.j(0.15)])] as unknown as V3];
  for (let guard = 0; cl.length < N && guard < 4000; guard++) {
    let best: V3 | null = null, bd = -1;
    for (let k = 0; k < 14; k++) {
      const t = r() ** 0.9, a = r() * TAU, e = Math.max(0, s.env(t) * s.r - rc * 0.55), q = e * Math.sqrt(lerp(0.12, 1, r())), y = y0 + rc * s.flat * 0.7 + t * (hc - rc * s.flat * 1.7), ax = axis(y), p: V3 = [ax[0] + Math.cos(a) * q, y, ax[2] + Math.sin(a) * q];
      let d = 1e9; for (const c of cl) d = Math.min(d, Math.hypot(c[0] - p[0], (c[1] - p[1]) / Math.max(0.6, s.flat), c[2] - p[2])); if (d > bd) { bd = d; best = p; }
    }
    if (best) cl.push(best);
  }
  // --- wood
  const stems = s.stems ?? 1, forkY = H * s.fork, sides = b.mid ? 5 : 9;
  const stemAxis = (k: number) => (y: number): V3 => { const p = axis(y); if (stems === 1) return p; const a = k * Math.PI + lx * 6, o = 0.12 + (y / H) * s.r * 0.36; return [p[0] + Math.cos(a) * o, y, p[2] + Math.sin(a) * o]; };
  const trunkR = (y: number) => s.tr * (s.fork > 0.8 ? (1 - (y / H) * 0.86) : lerp(1, 0.72, clamp(y / forkY, 0, 1))) * (stems > 1 ? 0.75 : 1);
  if (H > 2.4) for (let k = 0; k < stems; k++) {
    const ax = stemAxis(k), ys = b.mid ? [-0.4, 0.4, forkY * 0.5, forkY] : [-0.5, 0, 0.18, 0.5, 1.1, ...Array.from({ length: 6 }, (_, i) => 1.1 + ((forkY - 1.1) * (i + 1)) / 6)].filter((y, i, l) => !i || y > l[i - 1]);
    const flare = (y: number) => 1 + 0.75 * Math.exp(-Math.max(0, y) / (s.tr * 1.5)) * (s.bark === Bark.Gnarled ? 1.3 : 1);
    const pts = ys.map((y) => (y < 0 ? add(ax(0), [0, y, 0]) : ax(y))), rad = ys.map((y) => trunkR(y) * flare(y)); if (s.fork <= 0.8) { pts.push(ax(forkY + s.tr * 0.9), ax(forkY + s.tr * 1.8)); rad.push(rad[rad.length - 1] * 0.75, 0.01); }
    b.wood(pts, rad, sides, s.bark, s.wood);
  }
  const L = b.mid ? Math.min(5, s.limbs) : s.limbs, limb: { a: number; pts: V3[]; cls: number[] }[] = Array.from({ length: L }, (_, i) => ({ a: (i * 2.39996) % TAU, pts: [], cls: [] }));
  const lower = Math.max(y0 * 0.8, H * 0.12), tall = s.fork > 0.8;
  cl.forEach((p, i) => { if (!i && tall) return; const a = Math.atan2(p[2], p[0]); let bi = 0, bc = 1e9; limb.forEach((l, k) => { let d = Math.abs(((a - l.a + Math.PI * 3) % TAU) - Math.PI); if (tall) d += Math.abs((p[1] - y0) / hc - (k + 0.5) / L) * 5; d += l.cls.length * 0.12; if (d < bc) { bc = d; bi = k; } }); limb[bi].cls.push(i); });
  limb.forEach((l, k) => {
    if (!l.cls.length || H < 2.4) return;
    const m = C(l.cls.reduce<V3>((o, i) => add(o, cl[i]), [0, 0, 0]), 1 / l.cls.length), dist = Math.hypot(m[0], m[2]);
    const sy = tall ? clamp(m[1] - dist * 0.75, lower, forkY * 0.95) : lerp(Math.max(Math.min(lower, forkY * 0.88), forkY * 0.72), forkY * 0.985, k / L), S = stemAxis(k % stems)(sy), end = add(m, [0, -rc * 0.35, 0]);
    const ctrl: V3 = tall ? [lerp(S[0], end[0], 0.45), lerp(S[1], end[1], 0.35), lerp(S[2], end[2], 0.45)] : [lerp(S[0], end[0], 0.3) + b.j(0.2), lerp(S[1], end[1], 0.62), lerp(S[2], end[2], 0.3) + b.j(0.2)];
    const r0 = trunkR(sy) * (tall ? 0.42 : 0.62) * clamp(Math.sqrt(l.cls.length / 4), 0.6, 1.1), ns = b.mid ? 2 : 6, pts = bezier(S, ctrl, end, ns).map((p, i) => (i && i < ns && !b.mid ? add(p, [b.j(0.05), b.j(0.05), b.j(0.05)], H / 12) : p));
    const rad = pts.map((_, i) => lerp(r0, r0 * 0.3, i / ns)); b.wood(pts, rad, b.mid ? 3 : 6, s.bark, s.wood, 0.92);
    if (b.mid) return;
    for (const i of l.cls) {
      const p = add(cl[i], [0, -rc * s.flat * 0.3, 0]); let bi = 2, bd = 1e9; for (let q = 1; q <= ns; q++) { const d = Math.hypot(...sub(p, pts[q])) + (pts[q][1] > p[1] ? 0.8 : 0); if (d < bd) { bd = d; bi = q; } }
      const A = pts[bi]; if (bd < 0.15) continue;
      const c2 = add(mix(A, p, 0.5), [b.j(0.12), -0.08 * bd, b.j(0.12)]); b.wood(bezier(A, c2, p, 3), [rad[bi] * 0.62, rad[bi] * 0.45, rad[bi] * 0.3, 0.012], 4, s.bark, s.wood, 0.85);
      if (r() < 0.8) { const q = bezier(A, c2, p, 3)[2], d = norm(add(sub(p, A), b.dir(), bd * 0.8)); b.wood([q, add(q, d, rc * 0.5), add(q, add(d, [0, 0.2, 0]), rc * 0.95)], [0.022, 0.015, 0.006], 3, s.bark, s.wood, 0.8); }
    }
  });
  // --- leaves
  if (NOLEAF) return;
  const cards = b.mid ? 5 : s.cards, size = rc * s.card * (b.mid ? 1.62 : 1);
  cl.forEach((c, ci) => {
    const hue = 1 + b.j(0.09), warm = b.j(0.08), rot = r() * TAU, k0 = b.r() * 0.12;
    for (let i = 0; i < cards; i++) {
      // golden spiral over the cluster, from the top down; the hidden underside gets fewer cards
      const v = (i + 0.5) / cards, y = 1 - v * 1.72, a = i * 2.39996 + rot, q = Math.sqrt(Math.max(0, 1 - y * y)), d: V3 = [Math.cos(a) * q, y, Math.sin(a) * q], rr = rc * (0.62 + r() * 0.36) * (b.mid ? 0.5 : 0.78);
      const p: V3 = [c[0] + d[0] * rr, c[1] + d[1] * rr * s.flat, c[2] + d[2] * rr], out = norm([(p[0] - centre[0]) / s.r, (p[1] - centre[1]) / (hc * 0.6), (p[2] - centre[2]) / s.r]);
      const edge = Math.hypot((p[0] - centre[0]) / s.r, (p[2] - centre[2]) / s.r, (p[1] - centre[1]) / (hc * 0.58)), open = clamp(smoothstep(0.2, 1.0, edge) * 0.7 + (y * 0.5 + 0.5) * 0.36 + (p[1] - y0) / hc * 0.14 - 0.12, 0, 1);
      const sn = norm(add(add(d, out, 0.9), [0, 0.35, 0])), up: V3 = s.leaf === Leaf.Birch ? [0, 1, 0] : norm(add(add(d, [0, 0.4, 0]), b.dir(), 0.55));
      const face = s.up ? norm(add(b.dir(), [0, 1.5 * s.up + 0.6, 0])) : s.leaf === Leaf.Birch ? norm([d[0] + b.j(0.7), 0.05, d[2] + b.j(0.7)]) : norm(add(d, b.dir(), 0.75));
      const mixT = clamp(open * 0.75 + (y > 0.2 ? 0.18 : 0) + k0 - 0.12, 0, 1), base = mix(low, top, mixT * 0.8), ao = lerp(0.5, 1, open), col: V3 = [base[0] * ao * (hue + warm), base[1] * ao * hue, base[2] * ao * (hue - warm)];
      const w = size * lerp(0.82, 1.15, r()); b.card(p, face, up, w, s.leaf === Leaf.Birch ? w * 1.35 : w, s.leaf, sn, col, open, b.mid ? 0 : w * 0.13, 1, s.leaf === Leaf.Birch ? 0.7 : 0.45);
    }
  });
}

function conifer(v: number, b: Builder) {
  const { r } = b, H = [13, 15, 9, 12][v], R = [2.7, 2.8, 2.2, 2.0][v], y0 = H * [0.07, 0.12, 0.05, 0.1][v], col = linear([0x35563a, 0x31502f, 0x4a6b56, 0x34543a][v]), tip = linear([0x6d9260, 0x688a4c, 0x93b0a0, 0x6a8d5a][v]);
  b.wood([[0, -0.4, 0], [0, 0.3, 0], [0.04, H * 0.5, 0.03], [0, H * 0.97, 0]], [0.27, 0.2, 0.11, 0.015].map((k) => k * (H / 13)), b.mid ? 4 : 8, Bark.Furrow, 0x5d4a3c);
  const tiers = b.mid ? 9 : 19;
  for (let t = 0; t < tiers; t++) {
    const f = (t + b.j(0.25)) / tiers, y = lerp(y0, H * 0.955, clamp(f, 0, 1) ** 0.88), k = 1 - (y - y0) / (H - y0), len = R * k ** 0.82 * lerp(0.86, 1.12, r()) + 0.22, n = b.mid ? 4 : Math.round(lerp(5, 9, k)), rot = r() * TAU;
    for (let i = 0; i < n; i++) {
      const a = rot + ((i + b.j(0.22)) / n) * TAU, l = len * lerp(0.82, 1.12, r()), droop = lerp(0.18, 0.62, k), d: V3 = [Math.cos(a), -droop, Math.sin(a)], dn = norm(d), side: V3 = [-Math.sin(a), 0, Math.cos(a)], nrm = norm(cross(side, dn)), N: V3 = nrm[1] < 0 ? C(nrm, -1) : nrm;
      const w = Math.min(l * 0.95, 1.7) * (b.mid ? 1.75 : 1.05), base: V3 = [0, y, 0], open = clamp(0.62 + 0.4 * (1 - k) + b.j(0.12), 0, 1), h = 1 + b.j(0.12), cc = mix(col, tip, 0.3 * r() + 0.1);
      // the spray: root dark, tip light; two bent quads along the branch plus one hanging blade
      const g = b.g, segs = b.mid ? 1 : 2, rows: number[][] = [], ph = r();
      for (let q = 0; q <= segs; q++) { const u = q / segs, sag = (u * u) * -0.16 * l, c = add(add(base, dn, u * l), [0, sag + (u > 0.8 ? 0.05 * l : 0), 0]), lum = lerp(0.3, 1, u ** 0.7) * lerp(0.7, 1, open) * h; rows.push([-1, 1].map((s) => g.vert(add(add(c, side, (s * w) / 2), [0, -0.1 * w, 0]), norm(add(add(N, dn, 0.55), side, s * 0.35)), tileUv(Leaf.Spruce, s * 0.5 + 0.5, u), C(cc, lum), [u * 0.7, ph, 0, open * lerp(0.4, 1, u)]))); }
      for (let q = 0; q < segs; q++) g.tri(rows[q][0], rows[q][1], rows[q + 1][1]).tri(rows[q][0], rows[q + 1][1], rows[q + 1][0]);
      if (!b.mid) { const q = [[0.12, 0.1], [0.12, -0.42], [0.98, -0.36], [0.98, 0.12]].map(([u, e], m) => g.vert(add(add(base, dn, u * l), [0, e * w * 0.7 - u * u * 0.16 * l, 0]), norm(add(side, dn, 0.6)), tileUv(Leaf.Spruce, m === 0 || m === 3 ? 0.5 : 0.02, u), C(cc, lerp(0.32, 0.8, u) * h), [u * 0.7, ph, 0, open * 0.7])); g.tri(q[0], q[1], q[2]).tri(q[0], q[2], q[3]); }
    }
  }
  for (let i = 0; i < 3; i++) { const a = (i * Math.PI) / 3; b.card([0, H * 0.94, 0], [Math.cos(a), 0, Math.sin(a)], [0, 1, 0], 0.7, 1.5, Leaf.Spruce, [Math.cos(a) * 0.4, 0.8, Math.sin(a) * 0.4], C(tip, 0.8), 1, 0, 0.6); }
}

function cypress(v: number, b: Builder) {
  const { r } = b, H = [12, 14, 9, 11][v], R = [0.95, 1.0, 0.85, 1.25][v], y0 = [0.35, 0.8, 0.3, 0.4][v], col = linear([0x2f4a2b, 0x2c4629, 0x35502e, 0x33502f][v]), tip = linear(0x6b8748), env = (t: number) => R * (t < 0.3 ? 0.72 + t * 0.95 : (1 - ((t - 0.3) / 0.7) ** 2.1) ** 0.72);
  b.wood([[0, -0.4, 0], [0, 0.2, 0], [0, H * 0.4, 0]], [0.22, 0.17, 0.12], b.mid ? 4 : 8, Bark.Furrow, 0x6e5c4c);
  // opaque heart so that the sky never shines through a column this dense
  b.g.paintLinear(C(col, 0.75)).fx(0.15, 0, Bark.Core, 0).lathe(Array.from({ length: 7 }, (_, i) => [Math.max(0, env(i / 6) * 0.68), y0 + 0.15 + (i / 6) * (H - y0) * 0.94] as [number, number]), b.mid ? 5 : 8);
  const n = b.mid ? 46 : 330;
  for (let i = 0; i < n; i++) {
    const t = ((i + 0.5) / n) ** 0.92, y = lerp(y0, H * 0.965, t), a = i * 2.39996 + b.j(0.3), e = env(t) * (i % 3 ? lerp(0.8, 0.98, r()) : 0.7), n0: V3 = [Math.cos(a), 0.12, Math.sin(a)], w = (b.mid ? 1.4 : 0.6) * lerp(0.8, 1.25, r()) * (R / 0.95) * lerp(1, 0.6, t), h = w * 1.9, open = clamp(0.5 + r() * 0.5, 0, 1), k = lerp(0.6, 1, open) * (1 + b.j(0.12));
    b.card([n0[0] * e, y, n0[2] * e], norm([n0[0] + b.j(0.5), b.j(0.2), n0[2] + b.j(0.5)]), norm([n0[0] * 0.22 + b.j(0.1), 1, n0[2] * 0.22 + b.j(0.1)]), w, h, Leaf.Cypress, norm([n0[0], 0.3, n0[2]]), C(mix(col, tip, open * 0.45), k), open, b.mid ? 0 : w * 0.16, 0.5, 0.35);
  }
}

function palm(v: number, b: Builder) {
  const { r } = b, H = [10, 11.5, 12.5, 7.5][v], lean = [0.25, 1.5, 0.3, 0.2][v], tr = [0.26, 0.14, 0.2, 0.3][v], fan = v === 2, a0 = r() * TAU, top = H * (fan ? 0.9 : 0.82), sway = (y: number): V3 => { const t = y / top; return [Math.cos(a0) * lean * t ** 1.7, y, Math.sin(a0) * lean * t ** 1.7]; };
  const N = b.mid ? 5 : 14, ys = Array.from({ length: N + 1 }, (_, i) => -0.4 + ((top + 0.4) * i) / N), date = v === 0 || v === 3;
  b.wood(ys.map((y) => (y < 0 ? [0, y, 0] as V3 : sway(y))), ys.map((y, i) => tr * (y < 0.5 ? 1.35 - 0.5 * Math.max(0, y) : lerp(1.1, 0.88, y / top)) * (!b.mid && i % 2 ? 1.05 : 1)), b.mid ? 5 : 10, Bark.Rings, date ? 0x7d6a55 : 0x8f8474);
  const c = sway(top), g = b.g, col = linear([0x5c7a36, 0x55803a, 0x5f8040, 0x64803e][v]), tip = linear(0xa8b862), dry = linear(0xa58a5a);
  // crown shaft / cut leaf bases
  if (!fan) { b.g.paintLinear(linear(date ? 0x8a6f4a : 0x7f9a50)).fx(0, 0, date ? Bark.Rings : Bark.Core, 0.8).push().move(...c).lathe([[tr * 0.95, -0.3], [tr * (date ? 1.7 : 1.15), 0.15], [tr * 1.1, 0.55], [0.03, 0.9]], b.mid ? 5 : 9).pop(); }
  const fronds = b.mid ? (fan ? 16 : 13) : [44, 26, 34, 40][v], Lf = [3.1, 3.4, 1.5, 2.9][v];
  for (let i = 0; i < fronds; i++) {
    const t = (i + 0.5) / fronds, a = i * 2.39996 + b.j(0.15), el = lerp(1.38, fan ? -0.75 : -0.42, t ** 0.85) + b.j(0.08), l = Lf * lerp(0.75, 1.05, Math.sin(Math.PI * clamp(t * 0.8 + 0.2, 0, 1))) * lerp(0.92, 1.08, r()), old = t > 0.9 && date ? 0.35 : 0, cc = mix(mix(tip, col, clamp(t * 2.2, 0, 1)), dry, old), h = [Math.cos(a), 0, Math.sin(a)] as V3, side: V3 = [-h[2], 0, h[0]], ph = r();
    if (fan) { // costapalmate leaf: petiole and a pleated round blade
      const d = norm([h[0] * Math.cos(el), Math.sin(el), h[2] * Math.cos(el)]), root = add(c, [0, 0.25 - t * 0.5, 0]), e = add(add(root, d, l * 0.75), [0, -0.12 * l, 0]);
      if (!b.mid) b.g.paintLinear(C(cc, 0.8)).fx(0.05, ph, Bark.Core, 1).tube([root, mix(root, e, 0.55), e], [0.03, 0.02, 0.014], 3, false);
      const dd = norm(add(d, [0, -0.35, 0])), nn = norm(cross(side, dd)), nu: V3 = nn[1] < 0 ? C(nn, -1) : nn, w = 1.75 * lerp(0.85, 1.1, r()); b.card(e, nu, dd, w, w, Leaf.Fan, norm(add(nu, h, 0.3)), C(cc, lerp(1, 0.55, t)), 1 - t * 0.5, w * 0.18, 0.7, 0.16);
      continue;
    }
    // feather leaf: an arching rachis with two leaflet blades folded into a shallow V
    const S = b.mid ? 3 : 7, w = l * (v === 1 ? 0.27 : 0.2), L: number[][] = []; let p: V3 = add(c, [h[0] * tr * 0.7, 0.35 - t * 0.35, h[2] * tr * 0.7]), e = el;
    for (let q = 0; q <= S; q++) {
      const u = q / S, d: V3 = [h[0] * Math.cos(e), Math.sin(e), h[2] * Math.cos(e)], n = norm(cross(side, d)), up: V3 = n[1] < 0 && e < 1.3 ? C(n, -1) : n, ww = w * Math.sin(Math.PI * clamp(0.16 + u * 0.8, 0, 1)) ** 0.7, lum = lerp(0.55, 1, u) * lerp(1, 0.62, t);
      const V = (s: number) => g.vert(add(add(p, side, s * ww), up, -Math.abs(s) * ww * (0.25 + 0.35 * u)), norm(add(add(up, side, s * 0.5), h, 0.25)), tileUv(Leaf.Frond, Math.abs(s), u), C(cc, lum * (s ? 1.05 : 0.8)), [u * u * 1.2, ph, 0, lerp(0.5, 1, u)]);
      L.push([V(-1), V(0), V(1)]); p = add(p, d, l / S); e -= ((0.75 + 0.5 * t) * (v === 1 ? 1.25 : 1)) / S;
    }
    for (let q = 0; q < S; q++) for (const k of [0, 1]) g.tri(L[q][k], L[q][k + 1], L[q + 1][k + 1]).tri(L[q][k], L[q + 1][k + 1], L[q + 1][k]);
  }
  if (fan) for (let i = 0; i < (b.mid ? 7 : 30); i++) { const a = i * 2.39996, y = lerp(-0.1, -1.9, r()), h: V3 = [Math.cos(a), 0, Math.sin(a)]; b.card(add(c, [h[0] * (tr + 0.14), y, h[2] * (tr + 0.14)]), norm([h[0], 0.25, h[2]]), [h[0] * 0.15, -1, h[2] * 0.15], b.mid ? 1.4 : 0.9, b.mid ? 1.9 : 1.2, Leaf.Fan, norm([h[0], 0.4, h[2]]), C(dry, lerp(0.5, 1, r())), 0.4, 0, 0.25, 0.2); }
}

/** One tree model. `mid` = the ~200 triangle version used from about 60 m. Built at its nominal height, see `treeSize`. */
export function buildTree(kind: Tree, variant: number, mid: boolean): Geo {
  const b = new Builder(kind * 97 + variant * 13 + 5, mid);
  if (kind === Tree.Conifer) conifer(variant, b); else if (kind === Tree.Cypress) cypress(variant, b); else if (kind === Tree.Palm) palm(variant, b); else crownTree(spec(kind, variant), b);
  return b.g.geo();
}

export const enum Crown { Round, Cone, Flat, Palm }
/** nominal height, crown radius, crown base fraction, far-model family and mean leaf colour (sRGB) of a species variant */
export function treeSize(kind: Tree, v: number): { h: number; r: number; base: number; crown: Crown; col: number } {
  if (kind === Tree.Conifer) return { h: [13, 15, 9, 12][v], r: [2.7, 2.8, 2.2, 2.0][v], base: 0.06, crown: Crown.Cone, col: 0x3a5a3a };
  if (kind === Tree.Cypress) return { h: [12, 14, 9, 11][v], r: [1.0, 1.05, 0.9, 1.3][v], base: 0.05, crown: Crown.Cone, col: 0x33502d };
  if (kind === Tree.Palm) return { h: [10, 11.5, 12.5, 7.5][v], r: [2.9, 3.0, 1.9, 2.7][v], base: [0.68, 0.7, 0.72, 0.6][v], crown: Crown.Palm, col: 0x63803e };
  const s = spec(kind, v), a = linear(s.col), t = linear(s.tip), g = (x: number) => Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)), m = mix(a, t, 0.48);
  return { h: s.h, r: s.r, base: s.base, crown: kind === Tree.Acacia || (kind === Tree.Pine && v < 2) ? Crown.Flat : Crown.Round, col: (g(m[0] * 0.72) << 16) | (g(m[1] * 0.72) << 8) | g(m[2] * 0.72) };
}

/** unit model of the far trees, see treemat.ts farTreeMaterial */
export function farTree(seg: number, rings: number, trunk: boolean): Geo {
  const g = new Mesh();
  if (trunk) { g.fx(0, 0, 1); const a = [0, 1, 2, 3].map((i) => [Math.cos(i * TAU / 4), Math.sin(i * TAU / 4)]), lo = a.map(([x, z]) => g.vert([x, -0.1, z], [x, 0, z])), hi = a.map(([x, z]) => g.vert([x * 0.7, 1, z * 0.7], [x, 0, z])); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.tri(lo[i], hi[j], lo[j]).tri(lo[i], hi[i], hi[j]); } }
  const bot = g.fx(0, 0, 0).vert([0, 0, 0], [0, -1, 0]), top = g.vert([0, 1, 0], [0, 1, 0]), R: number[][] = [];
  for (let k = 1; k <= rings; k++) { const t = k / (rings + 1) * 0.94 + 0.03; R.push(Array.from({ length: seg }, (_, i) => { const a = ((i + (k & 1) * 0.5) / seg) * TAU, c = Math.cos(a), s = Math.sin(a); return g.fx((i + k) & 1, 0, 0).vert([c, t, s], [c, 0, s]); })); }
  for (let i = 0; i < seg; i++) { const j = (i + 1) % seg; g.tri(bot, R[0][i], R[0][j]).tri(top, R[rings - 1][j], R[rings - 1][i]); for (let k = 0; k + 1 < rings; k++) { const A = R[k], B = R[k + 1]; if (k & 1) g.tri(A[i], B[i], A[j]).tri(A[j], B[i], B[j]); else g.tri(A[i], B[i], B[j]).tri(A[i], B[j], A[j]); } }
  return g.geo();
}

/** Turns CellData.trees into instance arrays (world coordinates). `far` = radius, height, base, crown for the whole-cell model. */
export interface TreeInstances { n: number; key: Uint16Array /* kind * TREE_VARIANTS + variant */; mat: Float32Array; col: Float32Array; farCol: Float32Array; fx: Float32Array; far: Float32Array }
/** @param few 2 or 3 shapes per kind instead of all: every shape is a draw call or two */
export function treeInstances(trees: Float32Array, cx: number, cz: number, few = TREE_VARIANTS): TreeInstances {
  const n = Math.floor(trees.length / 6), o: TreeInstances = { n, key: new Uint16Array(n), mat: new Float32Array(n * 16), col: new Float32Array(n * 3), farCol: new Float32Array(n * 3), fx: new Float32Array(n * 4), far: new Float32Array(n * 4) };
  for (let i = 0; i < n; i++) {
    const [x, y, z, h0, k, rot] = trees.subarray(i * 6, i * 6 + 6), kind = k >= 0 && k < TREE_KINDS ? (k as Tree) : Tree.Broad, r = rng((Math.imul(Math.round((x + cx) * 10), 73856093) ^ Math.imul(Math.round((z + cz) * 10), 19349663)) >>> 0);
    let v = Math.floor(r() * TREE_VARIANTS); const h = clamp(h0 || 6, 0.5, 45); if (h < treeSize(kind, 0).h * 0.62 && r() < 0.7) v = 2; // young street trees are slim
    if (few < 3) v = v & 2; else if (few < 4 && v === 3) v = 1;
    const s = treeSize(kind, v), sy = h / s.h, sx = clamp(sy, 0.25, 2.2) * lerp(0.9, 1.12, r()), c = Math.cos(rot), q = Math.sin(rot), m = o.mat, j = i * 16;
    m[j] = c * sx; m[j + 2] = -q * sx; m[j + 5] = sy; m[j + 8] = q * sx; m[j + 10] = c * sx; m[j + 12] = x + cx; m[j + 13] = y; m[j + 14] = z + cz; m[j + 15] = 1;
    const l = lerp(0.84, 1.14, r()), w = (r() - 0.5) * 0.2, t = [l * (1 + w), l, l * (1 - w * 0.8)], fc = linear(s.col); o.col.set(t, i * 3); o.farCol.set([fc[0] * t[0], fc[1] * t[1], fc[2] * t[2]], i * 3);
    o.key[i] = kind * TREE_VARIANTS + v; o.fx.set([1 / clamp(h / 9, kind === Tree.Shrub ? 0.4 : 0.62, 1.5), r(), 0, 0], i * 4); o.far.set([s.r * sx * 0.94, h, s.base, s.crown], i * 4);
  }
  return o;
}
