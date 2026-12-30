/**
 * Bridges and viaducts from their centreline: deck with kerbs and pavements, parapets, girders, piers that stay out of the
 * streets below, and for long spans a truss, arch, cable-stayed or suspension superstructure. The walkable surface is exactly `pts`.
 */
import { Mat, type BridgeDef } from '../../contracts';
import { rng } from '../../core/math';
import { BlockSurface, type BlockInput } from './block-surface';
import { LIFT, Sx, type GroundLook } from './look';
import { Mesh, type MeshData } from './mesh';
import { Kd, Solid, stations, type Station, type V3 } from './solid';
import type { Lines } from './details-geometry';
import { Decks, type Deck } from './bridge-family';
import { Dk } from './geometry';
import { HUMPED } from '../landmarks/hero/table';

export interface BridgeInput extends BlockInput { bridges: BridgeDef[]; roads: (Lines & { half: Float32Array }) | null }
export interface BridgeMeshes { ground: MeshData | null; solid: MeshData | null; decal: MeshData | null }
export type Super = 'none' | 'arch-stone' | 'truss' | 'tied-arch' | 'stayed' | 'suspension';

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
/** its towers, piers and chains are a landmark model (landmarks/hero/europeLondon.ts): only the deck is drawn here */
const modelled = (b: Pick<BridgeDef, 'name' | 'form'>) => b.name === 'Tower Bridge' && b.form === 'suspension';
/** @param clear height of the deck over the water, @param cut the bridge goes on in the next block */
export function superOf(b: Pick<BridgeDef, 'kind' | 'overWater' | 'span' | 'width' | 'id' | 'form' | 'name'>, length: number, old: boolean, clear = 5, cut = false): Super {
  if (b.form === 'beam' || modelled(b)) return 'none'; if (b.form === 'stayed' && b.span > 40) return 'stayed'; if (b.form === 'suspension' && b.span > 50 && length > 60) return cut ? 'stayed' : 'suspension'; if (b.form === 'truss' && b.span > 20) return 'truss';
  if (b.form === 'arch' && b.kind === 'foot' && b.overWater && b.width > 6) return 'arch-stone'; // a walk as wide as a street on arches is an old stone bridge, however high it stands
  if (b.form === 'arch') return b.overWater && b.kind !== 'rail' && clear < 11 ? 'arch-stone' : b.span > 45 ? 'tied-arch' : 'none';
  if (b.overWater && b.span > 260 && length > 300) return cut ? 'stayed' : 'suspension';
  if (b.overWater && b.span > 105) return b.kind === 'rail' && b.span < 170 ? 'truss' : 'stayed';
  if (b.kind !== 'rail' && b.overWater && b.width > 2.4 && old && clear < 11 && length < 420) return 'arch-stone'; // city bridges in old countries stand on masonry arches
  if (b.overWater && b.span > 48 && length < 260) { const h = hash(b.name ?? b.id) % 5; return b.kind === 'rail' ? (h < 3 ? 'truss' : 'none') : h === 0 ? 'tied-arch' : h === 1 ? 'truss' : 'none'; }
  if (b.kind === 'rail' && b.span > 34 && length < 160) return 'truss'; return 'none';
}
function superStyle(k: Deck, S: BlockSurface, old: boolean): Super { let clear = 0, wide = 0; for (const q of k.st) if (S.wet(q.x, q.z)) { clear = Math.max(clear, q.y - S.waterY(q.x, q.z)); wide += 6; } return superOf({ ...k.d, width: k.R * 2, overWater: k.d.overWater && wide > 0 }, k.d.main ? k.d.main[1] - k.d.main[0] + 100 : k.L, old, clear, !k.d.main && (k.cutA || k.cutB)); }
const PAINTS = [0x5f7470, 0x7d8a90, 0x4d6a74, 0x86503f, 0xb9bdb8, 0x3f5a52];

export function buildBridges(b: BridgeInput, look: GroundLook, old: boolean, S = new BlockSurface(b)): BridgeMeshes {
  const G = new Mesh(), K = new Solid(), M = new Mesh(); const D = new Decks(b); for (const d of D.list) if (!HUMPED.some((h) => h.name === d.d.name) /* the landmark model has its own stairs */) try { { bridge(d, D, S, b.roads, G, K, look, old); lanes(d, M, look); } } catch { /* one odd outline must not cost the others */ }
  return { ground: G.nx ? G.done() : null, solid: K.nx ? K.done() : null, decal: M.nx ? M.done() : null };
}

/** lane lines on the carriageway; the data does not say which way each lane runs, so they stay neutral dashes */
function lanes(me: Deck, M: Mesh, look: GroundLook) {
  if (me.d.kind !== 'road') return; const W = me.W, walk = Math.min(me.d.sidewalk, W * 0.6), carW = W - (walk > 0.5 ? walk : 0.45), n = Math.round((2 * carW) / 3.3);
  const line = (o: number, k: Dk) => { let p = -1; for (const q of me.st) { const put = (e: number) => M.vert(q.x + q.lx * (o + e), q.y + 0.01, q.z + q.lz * (o + e), 0, 1, 0, k, 0, 0, 0, q.s, e), a = put(-0.3); put(0.3); if (p >= 0) M.quad(p, a, a + 1, p + 1); p = a; } };
  for (let k = 1; k < n; k++) line(-carW + (k * 2 * carW) / n, Dk.Dash); if (walk <= 0.5 && W > 3) for (const s of [-1, 1]) line(s * (carW - 0.3), Dk.Line); void look;
}
function bridge(me: Deck, D: Decks, S: BlockSurface, roads: BridgeInput['roads'], G: Mesh, K: Solid, look: GroundLook, old: boolean) {
  const b = me.d, st = me.st, L = me.L, boss = me.lead, r = rng(hash(boss.d.name ?? boss.d.id)) /* all stretches of one bridge look alike */, W = me.W, walk = b.kind === 'road' ? Math.min(b.sidewalk, W * 0.6) : 0, sup = superStyle(boss, S, old), T = Math.min(2.6, Math.max(0.35, b.thickness || 0.8));
  const paint = b.paint ?? PAINTS[Math.floor(r() * PAINTS.length)], P = (q: Station, o: number, y: number): V3 => [q.x + q.lx * o, q.y + y, q.z + q.lz * o], ground = (x: number, z: number) => (S.inside(x, z) ? (S.wet(x, z) ? S.waterY(x, z) - 3 : S.lat.y(x, z) - 0.4) : NaN);
  const at = (s: number): Station => { let i = 1; while (i < st.length - 1 && st[i].s < s) i++; const a = st[i - 1], e = st[i], f = Math.min(1, Math.max(0, (s - a.s) / (e.s - a.s || 1))), l = Math.hypot(e.x - a.x, e.z - a.z) || 1, tx = (e.x - a.x) / l, tz = (e.z - a.z) / l; return { s, x: a.x + (e.x - a.x) * f, y: a.y + (e.y - a.y) * f, z: a.z + (e.z - a.z) * f, tx, tz, lx: tz, lz: -tx }; };
  // clearance under the deck, sampled along the bridge
  const free = st.map((q) => { const g = S.inside(q.x, q.z) ? (S.wet(q.x, q.z) ? S.waterY(q.x, q.z) : S.lat.y(q.x, q.z)) : q.y - 6; return q.y - g; }), wet = st.map((q) => S.wet(q.x, q.z));

  // --- surface ---------------------------------------------------------------------------
  const strip = (o0: number, y0: number, o1: number, y1: number, ny: number, nl: number, info: (q: Station) => [number, number, number, number], uv: (q: Station, o: number, k: number) => [number, number], flat = false) => {
    let p = -1; for (let i = 0; i < st.length; i++) {
      const q = st[i], put = (o: number, y: number, k: number, d = q) => { const v = P(q, o, y); return G.vert(...v, q.lx * nl, ny, q.lz * nl, ...info(d), ...uv(d, o, k)); };
      const a = put(o0, y0, 0), c = put(o1, y1, 1); void c; if (p >= 0) G.quad(p, a, a + 1, p + 1); p = a; if (flat && i + 1 < st.length) { p = put(o0, y0, 0); put(o1, y1, 1); }
    }
  };
  const F = (q: Station, o: number, y: number): V3 => P(q, o + me.c, y), R = me.R;
  const carW = W - walk, deckMat = b.kind === 'rail' ? Mat.Ballast : b.kind === 'foot' ? (old || W > 2.6 ? Mat.Plaza : -1) : Mat.Asphalt, headed = (m: number) => { const ang = Math.atan2(at(L / 2).tz, at(L / 2).tx); return { i: (): [number, number, number, number] => [m, 0, 255, 0], u: (): [number, number] => [ang, 99] }; };
  if (deckMat >= 0) { const h = headed(deckMat); strip(-carW, 0, carW, 0, 1, 0, h.i, h.u); }
  else { K.pen(Kd.Timber, 0x8a6f55); for (let i = 0; i + 1 < st.length; i++) K.q(P(st[i], -carW, 0), P(st[i + 1], -carW, 0), P(st[i + 1], carW, 0), P(st[i], carW, 0), [st[i].s, -carW, st[i + 1].s, -carW, st[i + 1].s, carW, st[i].s, carW]); }
  if (walk > 0.5) for (const s of [-1, 1]) {
    const h = headed(Mat.Sidewalk), kw = look.kerbW, a = s * carW, kb = (part: number) => (): [number, number, number, number] => [Sx.Kerb, 0, part, 0], ku = (v0: number, v1: number) => (q: Station, _: number, k: number): [number, number] => [q.s, k ? v1 : v0], bev = 0.025;
    const flip = (o0: number, y0: number, o1: number, y1: number, ny: number, nl: number, inf: Parameters<typeof strip>[6], uv: Parameters<typeof strip>[7]) => (s > 0 ? strip(o0, y0, o1, y1, ny, nl, inf, uv) : strip(o1, y1, o0, y0, ny, nl, inf, (q, o, k) => uv(q, o, 1 - k)));
    flip(a, 0, a, LIFT - bev, 0, -s, kb(0), ku(0, LIFT - bev)); flip(a, LIFT - bev, a + s * bev, LIFT, 0.8, -s * 0.6, kb(1), ku(LIFT - bev, LIFT)); flip(a + s * bev, LIFT, a + s * kw, LIFT, 1, 0, kb(2), ku(LIFT, LIFT + kw)); flip(a + s * kw, LIFT, s * W, LIFT, 1, 0, h.i, h.u);
  }
  const top = walk > 0.5 ? LIFT : 0;

  // --- edge, soffit, girders ---------------------------------------------------------------
  const stone = sup === 'arch-stone', edgeH = stone ? 0.3 : Math.min(0.55, T), concrete = b.kind === 'foot' && !stone ? paint : 0xc4c0b6;
  const lim = (o: number) => Math.max(-W - 0.35, Math.min(W + 0.35, o));
  if (!stone) {
    K.pen(b.kind === 'foot' ? Kd.Paint : Kd.Concrete, concrete);
    for (let i = 0; i + 1 < st.length; i++) {
      const p = st[i], q = st[i + 1], u = [p.s, 0, q.s, 0, q.s, edgeH, p.s, edgeH]; const O = W + 0.12, bot = -T, in1 = b.kind === 'road' && W > 5 ? W * 0.62 : W * 0.8;
      K.q(P(q, O, -edgeH), P(p, O, -edgeH), P(p, O, top + 0.06), P(q, O, top + 0.06), u); K.q(P(p, -O, -edgeH), P(q, -O, -edgeH), P(q, -O, top + 0.06), P(p, -O, top + 0.06), u);
      for (const s of [1, -1]) { const a = P(p, s * (W - 0.16), top + 0.06), c = P(q, s * (W - 0.16), top + 0.06), e = P(q, s * O, top + 0.06), f = P(p, s * O, top + 0.06), a1 = P(p, s * (W - 0.16), top - 0.02), c1 = P(q, s * (W - 0.16), top - 0.02); if (s > 0) { K.q(a, c, e, f); K.q(a1, c1, c, a); } else { K.q(f, e, c, a); K.q(c1, a1, a, c); } }
      // cantilever slab, then a trough girder
      K.q(P(p, O, -edgeH), P(q, O, -edgeH), P(q, in1, -edgeH - 0.12), P(p, in1, -edgeH - 0.12)); K.q(P(q, -O, -edgeH), P(p, -O, -edgeH), P(p, -in1, -edgeH - 0.12), P(q, -in1, -edgeH - 0.12));
      const bb = Math.min(bot, -edgeH - 0.2), in2 = in1 * 0.86; K.q(P(q, in2, bb), P(p, in2, bb), P(p, in1, -edgeH - 0.12), P(q, in1, -edgeH - 0.12)); K.q(P(p, -in2, bb), P(q, -in2, bb), P(q, -in1, -edgeH - 0.12), P(p, -in1, -edgeH - 0.12)); K.q(P(p, in2, bb), P(q, in2, bb), P(q, -in2, bb), P(p, -in2, bb));
    }
  }
  // --- parapets ------------------------------------------------------------------------------
  for (const s of [-1, 1]) {
    const shut = st.map((q) => !D.joined(me, q, s)), seg = (i: number) => shut[i] && shut[i + 1]; if (!shut.some((v) => v)) continue;
    if (stone) {
      const H = 0.95 + top; for (let i = 0; i + 1 < st.length; i++) { if (!seg(i)) continue; const p = st[i], q = st[i + 1], a = W - 0.02, c = W + 0.3, I = [Sx.Wall, 0, 0, 0], C = [Sx.Wall, 1, 0, 0], uv = (y0: number, y1: number) => [p.s, y0 + 3, q.s, y0 + 3, q.s, y1 + 3, p.s, y1 + 3], f = (x: V3, y: V3, z: V3, w: V3, inf: number[], t: number[]) => (s > 0 ? G.face([...x, ...y, ...z, ...w], inf, t) : G.face([...y, ...x, ...w, ...z], inf, [t[2], t[3], t[0], t[1], t[6], t[7], t[4], t[5]]));
        f(P(p, s * a, top - 0.05), P(q, s * a, top - 0.05), P(q, s * a, H - 0.14), P(p, s * a, H - 0.14), I, uv(0, H)); f(P(q, s * c, -0.3), P(p, s * c, -0.3), P(p, s * c, H - 0.14), P(q, s * c, H - 0.14), I, [q.s, 2.7, p.s, 2.7, p.s, 3 + H, q.s, 3 + H]);
        const a2 = a - 0.05, c2 = c + 0.05; f(P(p, s * a2, H - 0.14), P(q, s * a2, H - 0.14), P(q, s * a2, H), P(p, s * a2, H), C, uv(0, 0.14)); f(P(p, s * a2, H), P(q, s * a2, H), P(q, s * c2, H), P(p, s * c2, H), C, uv(0, 0.4)); f(P(q, s * c2, H - 0.14), P(p, s * c2, H - 0.14), P(p, s * c2, H), P(q, s * c2, H), C, uv(0, 0.14)); }
      continue;
    }
    if (b.kind === 'rail') { K.pen(Kd.Paint, 0x6b7478); fence(K, st, s * (W - 0.02), top + 0.06, 1.1, L, false, seg); continue; }
    if (b.kind === 'road' && walk <= 0.5) { K.pen(Kd.Concrete, 0xc9c5ba); for (let i = 0; i + 1 < st.length; i++) { if (!seg(i)) continue; const a = P(st[i], s * (W - 0.05), 0), c = P(st[i + 1], s * (W - 0.05), 0); K.beam([a[0], a[1] + 0.4, a[2]], [c[0], c[1] + 0.4, c[2]], 0.24, 0.84, [0, 1, 0], i === 0 || i + 2 === st.length || !seg(i + 1) || !seg(i - 1)); } K.pen(Kd.Paint, 0x8c9598); for (let i = 0; i + 1 < st.length; i++) if (seg(i)) { let j = i; while (j + 1 < st.length && seg(j)) j++; K.tube(st.slice(i, j + 1).map((q) => P(q, s * (W - 0.05), 1.08)), 0.04, 6); i = j; } for (let d = 1, i = 0; d < L; d += 2.5) { while (i < st.length - 2 && st[i + 1].s < d) i++; if (!seg(i)) continue; const q = at(d); K.beam(P(q, s * (W - 0.05), 0.8), P(q, s * (W - 0.05), 1.07), 0.05, 0.05, [1, 0, 0], false); } continue; }
    K.pen(Kd.Paint, b.kind === 'foot' ? paint : 0x3c4a4a); fence(K, st, s * (W - 0.02), top + 0.06, 1.12, L, true, seg);
  }

  // --- supports ---------------------------------------------------------------------------
  if (boss !== me) return; // the leader carries the whole family
  if (me.members.length) { // slab that closes the slits between carriageways
    const y = st.map((q) => { let v = q.y; for (const m of me.members) { const h = D.hit(q.x, q.z, m); if (h && Math.abs(h.y - q.y) < 3) v = Math.min(v, h.y); } return v - q.y - 0.12; }), ex = st.map((q) => D.extent(me, q, 3)); K.pen(Kd.Concrete, 0xaaa69c);
    for (let i = 0; i + 1 < st.length; i++) { const p = st[i], q = st[i + 1], a = ex[i], e = ex[i + 1]; if (a.R < W + 0.3 || e.R < W + 0.3) continue; const pl = a.c - a.R + 0.25, ph = a.c + a.R - 0.25, ql = e.c - e.R + 0.25, qh = e.c + e.R - 0.25; K.q(P(p, pl, y[i]), P(q, ql, y[i + 1]), P(q, qh, y[i + 1]), P(p, ph, y[i])); K.q(P(p, ph, y[i] - 0.4), P(q, qh, y[i + 1] - 0.4), P(q, ql, y[i + 1] - 0.4), P(p, pl, y[i] - 0.4)); }
  }
  if (stone) {
    // the walls rise to whatever deck lies at the outer edge on each side
    const rim = (s: number) => (q: Station) => { const h = D.hit(q.x + q.lx * (me.c + s * (R - 0.4)), q.z + q.lz * (me.c + s * (R - 0.4)), null, undefined, q.y, 6); return h && Math.abs(h.o) < h.deck.W + 0.5 ? h.y : q.y; }, under = (q: Station) => { let y = q.y; for (const m of me.members) { const h = D.hit(q.x, q.z, m); if (h && Math.abs(h.y - q.y) < 6) y = Math.min(y, h.y); } return y; };
    const piers = arches(st, wet, S, G, me.c, R, T, L, [rim(1), rim(-1)], under); if (SAINTS.test(b.name ?? '')) for (const [i, q] of piers.entries()) for (const e of [-1, 1]) saint(K, q, me.c + e * (R + 0.15), i * 2 + (e > 0 ? 1 : 0)); return;
  }
  // where the main span goes: the middle of the longest stretch over water, else of the bridge
  let c0 = L / 2; if (b.overWater) { let i = 0, best = 0; while (i < st.length) { if (!wet[i]) { i++; continue; } let j = i; while (j + 1 < st.length && wet[j + 1]) j++; const l = st[j].s - st[i].s; if (l > best) { best = l; c0 = (st[i].s + st[j].s) / 2; } i = j + 1; } }
  const big = sup === 'suspension' || sup === 'stayed' || sup === 'truss' || sup === 'tied-arch', span = Math.min(b.span || 24, L), m0 = big && b.main ? b.main[0] : Math.max(0, c0 - span / 2), m1 = big && b.main ? b.main[1] : Math.min(L, c0 + span / 2), side = Math.min(Math.max(16, b.kind === 'foot' ? 14 : 24), Math.max(14, big ? 32 : span)), sites: { s: number; main: boolean }[] = [];
  if (big) { if (m0 > 3 && m0 < L - 3) sites.push({ s: m0, main: true }); if (m1 < L - 3 && m1 > 3) sites.push({ s: m1, main: true }); const hung = sup === 'suspension' ? (m1 - m0) * 0.34 : sup === 'stayed' && b.main ? (m1 - m0) * 0.48 : 0; /* side spans hang on the cables too */ for (const [a, e] of [[0, Math.min(L, m0 - hung)], [Math.max(0, m1 + hung), L]]) { const n = Math.ceil((e - a) / side); for (let k = 1; k < n; k++) sites.push({ s: a + ((e - a) * k) / n, main: false }); } }
  else if (!modelled(b)) { const n = Math.ceil(L / Math.max(9, Math.min(b.overWater ? 44 : 60, span) + 0.5)); for (let k = 1; k < n; k++) sites.push({ s: (L * k) / n, main: false }); }
  const clear = (x: number, z: number, R: number) => { if (!roads) return true; const px = x + S.b.cx, pz = z + S.b.cz, v = roads.v; for (let e = 0; e < roads.half.length; e++) { const h = roads.half[e] + R; for (let i = roads.geo[e]; i + 1 < roads.geo[e + 1]; i++) { const ax = v[i * 3], az = v[i * 3 + 2], dx = v[i * 3 + 3] - ax, dz = v[i * 3 + 5] - az; if (Math.min(ax, ax + dx) - h > px || Math.max(ax, ax + dx) + h < px || Math.min(az, az + dz) - h > pz || Math.max(az, az + dz) + h < pz) continue; const t = Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1e-9))); if (Math.hypot(ax + dx * t - px, az + dz * t - pz) < h) { const y = v[i * 3 + 1] + (v[i * 3 + 4] - v[i * 3 + 1]) * t; if (y < at0(px, pz) - 2) return false; } } } return true; };
  const at0 = (px: number, pz: number) => { let d = 1e9, y = 0; for (const q of st) { const e = (q.x + S.b.cx - px) ** 2 + (q.z + S.b.cz - pz) ** 2; if (e < d) { d = e; y = q.y; } } return y; };
  const legsOf = (R: number, c: number) => (R > 15 ? [-0.72, -0.24, 0.24, 0.72] : R > 7 ? [-0.52, 0.52] : R > 3.6 ? [-0.42, 0.42] : [0]).map((k) => k * R + c);
  for (const site of sites) {
    let s = site.s; const ok = (d: number) => { const q = at(d), f = D.extent(me, q), legs = legsOf(f.R, f.c); return S.inside(q.x, q.z, -1) && legs.every((o) => clear(q.x + q.lx * o, q.z + q.lz * o, 1.1)); };
    if (!site.main && !ok(s)) { let f = -1; for (let d = 1.5; d < side * 0.45 && f < 0; d += 1.5) for (const e of [1, -1]) if (s + e * d > 2 && s + e * d < L - 2 && ok(s + e * d)) { f = s + e * d; break; } if (f < 0) continue; s = f; }
    const q = at(s), g = ground(q.x, q.z), { c, R } = D.extent(me, q), legs = legsOf(R, c), F = (q: Station, o: number, y: number): V3 => P(q, o + c, y); if (!Number.isFinite(g) || q.y - T - g < 1.4) continue; const inWater = S.wet(q.x, q.z), under = q.y - Math.max(T, edgeH + 0.35);
    if (site.main && (sup === 'suspension' || sup === 'stayed')) continue; // the pylon stands here
    K.pen(Kd.Concrete, 0xbdb8ad); const cap = R > 3.6 || R > 2.2;
    if (inWater) { const l = R * 0.72, X = q.x + q.lx * c, Z = q.z + q.lz * c; K.post(X, g, under - 0.02, Z, q.lx, q.lz, l, site.main ? 1.1 : 0.7); for (const e of [-1, 1]) K.tube([[X + q.lx * l * e, g, Z + q.lz * l * e], [X + q.lx * l * e, under - 0.02, Z + q.lz * l * e]], site.main ? 1.1 : 0.7, 12); K.post(X, g, S.waterY(q.x, q.z) + 0.5, Z, q.lx, q.lz, l + 1.1, 1.5); }
    else { for (const o of legs) { const x = q.x + q.lx * o, z = q.z + q.lz * o, y = ground(x, z), rad = b.kind === 'foot' ? 0.28 : R > 7 ? 0.65 : 0.5; K.tube([[x, Number.isFinite(y) ? y : g, z], [x, under - (cap ? 0.7 : 0), z]], rad, 14); } if (cap) { K.beam(F({ ...q, y: under - 0.4 }, -R * 0.8, 0), F({ ...q, y: under - 0.4 }, R * 0.8, 0), 1.1, 0.8); } }
  }
  // abutments: closed sides where the deck comes close to the land
  for (let i = 0; i + 1 < st.length; i++) { const p = st[i], q = st[i + 1]; if (wet[i] || wet[i + 1] || Math.max(free[i], free[i + 1]) > 2.6 || Math.min(free[i], free[i + 1]) < 0.12) continue; for (const s of [-1, 1]) { const I = [Sx.Wall, 0, 0, 0], ga = S.lat.y(p.x + p.lx * W * s, p.z + p.lz * W * s) - 0.3 - p.y, gb = S.lat.y(q.x + q.lx * W * s, q.z + q.lz * W * s) - 0.3 - q.y, a = P(p, s * (W + 0.1), ga), c = P(q, s * (W + 0.1), gb), e = P(q, s * (W + 0.1), -0.1), f = P(p, s * (W + 0.1), -0.1); if (s < 0) G.face([...a, ...c, ...e, ...f], I, [p.s, 2, q.s, 2, q.s, 4, p.s, 4]); else G.face([...c, ...a, ...f, ...e], I, [q.s, 2, p.s, 2, p.s, 4, q.s, 4]); } }
  // --- expansion joints ----------------------------------------------------------------------
  if (b.kind === 'road') { K.pen(Kd.Joint, 0x2b2b2b); for (const s of [1.2, L - 1.2, ...(big ? [m0, m1] : [])]) { if (s < 1 || s > L - 1) continue; const a = at(s - 0.09), e = at(s + 0.09); K.q(P(a, -carW, 0.012), P(e, -carW, 0.012), P(e, carW, 0.012), P(a, carW, 0.012), [0, 0, 0.18, 0, 0.18, 2 * carW, 0, 2 * carW]); } }
  // a span that goes on beyond this block is laid out as a whole, each block draws its own part
  const ext: At = (s) => { const q = at(s), d = s < 0 ? s : s > L ? s - L : 0; return d ? { ...q, x: q.x + q.tx * d, z: q.z + q.tz * d } : q; }, own = (s: number) => s >= -0.01 && s <= L + 0.01, high = Math.max(...st.map((q, i) => (wet[i] ? free[i] : 0)), 0);
  const crown = big ? D.crown(me) : null; if (!crown) return; { const R = crown.R, F = (q: Station, o: number, y: number): V3 => P(q, o + crown.c, y);
  if (sup === 'truss') truss(K, ext, F, m0, m1, R, paint, b.kind, own); else if (sup === 'tied-arch') tiedArch(K, ext, F, m0, m1, R, paint, own, high, ground); else if (sup === 'stayed') stayed(K, ext, F, me.cutA && !b.main ? 0 : m0, me.cutB && !b.main ? L : m1, L, R, T, ground, r() > 0.5, own, !!b.main, b.tower?.top); else if (sup === 'suspension') suspension(K, ext, F, m0, m1, L, R, T, ground, b.paint === undefined && r() > 0.5 ? 0xc9ccca : paint, own, b.tower); }
}

type At = (s: number) => Station; type Own = (s: number) => boolean; type Pt = (q: Station, o: number, y: number) => V3;
/** posts, two rails and an infill panel whose bars are cut out by the shader */
function fence(K: Solid, st: Station[], o: number, y0: number, h: number, L: number, bars: boolean, seg: (i: number) => boolean) {
  const P = (q: Station, y: number): V3 => [q.x + q.lx * o, q.y + y, q.z + q.lz * o], keep = (K as unknown as { info: number[] }).info, col: V3 = [keep[1], keep[2], keep[3]];
  for (let i = 0; i + 1 < st.length; i++) {
    if (!seg(i)) continue; const p = st[i], q = st[i + 1]; K.beam(P(p, y0 + h), P(q, y0 + h), 0.07, 0.05, [0, 1, 0], false); K.beam(P(p, y0 + 0.12), P(q, y0 + 0.12), 0.04, 0.04, [0, 1, 0], false); if (!bars) K.beam(P(p, y0 + h * 0.55), P(q, y0 + h * 0.55), 0.035, 0.035, [0, 1, 0], false);
    else { K.pen(Kd.Baluster, col); const a = P(p, y0 + 0.13), b = P(q, y0 + 0.13), c = P(q, y0 + h - 0.02), d = P(p, y0 + h - 0.02), uv = [p.s, 0, q.s, 0, q.s, h, p.s, h]; K.q(a, b, c, d, uv); K.q(b, a, d, c, [q.s, 0, p.s, 0, p.s, h, q.s, h]); K.pen(Kd.Paint, col); }
  }
  const n = Math.max(1, Math.round(L / (L > 150 ? 3.5 : 2))); let i = 0; for (let k = 0; k <= n; k++) { const s = (L * k) / n; while (i < st.length - 2 && st[i + 1].s < s) i++; if (!seg(i)) continue; const a = st[i], b = st[i + 1], f = Math.min(1, (s - a.s) / (b.s - a.s || 1)), q = { ...a, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f }; K.beam(P(q, y0 - 0.02), P(q, y0 + h), 0.05, 0.05, [q.tx, 0, q.tz], false); }
}
/** masonry: spandrel walls with round openings, a vault below, cutwaters at the piers */
function arches(st: Station[], wet: boolean[], S: BlockSurface, G: Mesh, cen: number, W: number, T: number, L: number, rim: ((q: Station) => number)[], under: (q: Station) => number): Station[] {
  let i0 = 0, i1 = st.length - 1; if (wet.some((w) => w)) { while (!wet[i0]) i0++; while (!wet[i1]) i1--; i0 = Math.max(0, i0 - 1); i1 = Math.min(st.length - 1, i1 + 1); } let s0 = st[i0].s, s1 = st[i1].s; if (s1 - s0 < 3) { s0 = 0; s1 = L; }
  const n = Math.max(1, Math.round((s1 - s0) / Math.max(12, Math.min(30, (s1 - s0) / 3)))), l = (s1 - s0) / n, pier = n > 1 ? Math.min(1.6, l * 0.12) : 0.5, at = (s: number): Station => { let i = 1; while (i < st.length - 1 && st[i].s < s) i++; const a = st[i - 1], e = st[i], f = Math.min(1, Math.max(0, (s - a.s) / (e.s - a.s || 1))), q = Math.hypot(e.x - a.x, e.z - a.z) || 1, tx = (e.x - a.x) / q, tz = (e.z - a.z) / q; return { s, x: a.x + (e.x - a.x) * f, y: a.y + (e.y - a.y) * f, z: a.z + (e.z - a.z) * f, tx, tz, lx: tz, lz: -tx }; };
  const mid = at((s0 + s1) / 2), wy = S.wet(mid.x, mid.z) ? S.waterY(mid.x, mid.z) : S.lat.y(mid.x, mid.z), O = W + 0.3, I = [Sx.Wall, 0, 0, 0], V = [Sx.Wall, 0, 1, 0];
  const low = (q: Station) => (S.wet(q.x, q.z) ? wy - 1.5 : (S.inside(q.x, q.z) ? S.lat.y(q.x, q.z) : q.y - 2) - 0.5);
  const side = (a: Station, ya: number, e: Station, ye: number) => { for (const s of [1, -1]) { const p = (q: Station, y: number): V3 => [q.x + q.lx * (cen + O * s), y, q.z + q.lz * (cen + O * s)], top = rim[s > 0 ? 0 : 1], A = p(a, ya), B = p(e, ye), C = p(e, top(e) - 0.05), D = p(a, top(a) - 0.05), uv = [a.s, ya - wy, e.s, ye - wy, e.s, C[1] - wy, a.s, D[1] - wy]; if (s < 0) G.face([...A, ...B, ...C, ...D], I, uv); else G.face([...B, ...A, ...D, ...C], I, [uv[2], uv[3], uv[0], uv[1], uv[6], uv[7], uv[4], uv[5]]); } };
  for (const [a, e] of [[0, s0], [s1, L]]) { const k = Math.max(1, Math.ceil((e - a) / 6)); if (e - a < 0.05) continue; for (let i = 0; i < k; i++) { const p = at(a + ((e - a) * i) / k), q = at(a + ((e - a) * (i + 1)) / k); side(p, low(p), q, low(q)); } }
  for (let k = 0; k < n; k++) {
    const a = s0 + l * k, e = a + l, u0 = a + pier / 2, u1 = e - pier / 2, crown = Math.min(under(at(u0)), under(at((u0 + u1) / 2)), under(at(u1))) - Math.max(0.35, Math.min(T, 0.6)), spring = Math.max(wy - 0.3, crown - (u1 - u0) * 0.5), yc = (t: number) => spring + (crown - spring) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t * 2 - 1), 2.2)), 0.5), M = 14;
    side(at(a), wy - 1.5, at(u0), wy - 1.5); side(at(u1), wy - 1.5, at(e), wy - 1.5);
    let pq = at(u0), py = Math.min(spring, wy - 0.3); { for (const [q, dir] of [[at(u0), 1], [at(u1), -1]] as const) { const p = (o: number, y: number): V3 => [q.x + q.lx * (cen + o), y, q.z + q.lz * (cen + o)], A = p(-O, wy - 1.5), B = p(O, wy - 1.5), C = p(O, spring), D = p(-O, spring), h = spring - wy + 1.5; if (h > 0.05) G.face(dir > 0 ? [...A, ...B, ...C, ...D] : [...B, ...A, ...D, ...C], V, [0, -1.5, 2 * O, -1.5, 2 * O, h - 1.5, 0, h - 1.5]); } py = spring; }
    for (let i = 1; i <= M; i++) { const t = (1 - Math.cos((i / M) * Math.PI)) / 2, q = at(u0 + (u1 - u0) * t), y = yc(t); side(pq, py, q, y); const p = (x: Station, o: number, yy: number): V3 => [x.x + x.lx * (cen + o), yy, x.z + x.lz * (cen + o)]; G.face([...p(pq, O, py), ...p(q, O, y), ...p(q, -O, y), ...p(pq, -O, py)], V, [pq.s, 0.8, q.s, 0.8, q.s, 0.8 + 2 * O, pq.s, 0.8 + 2 * O]); pq = q; py = y; }
    if (k) { const q = at(a); for (const s of [1, -1]) { const w = pier / 2 + 0.1, o1 = cen + O * s, o2 = cen + (O + pier * 0.9) * s, base: V3[] = [[q.x + q.lx * o1 - q.tx * w, 0, q.z + q.lz * o1 - q.tz * w], [q.x + q.lx * o2, 0, q.z + q.lz * o2], [q.x + q.lx * o1 + q.tx * w, 0, q.z + q.lz * o1 + q.tz * w]], y0 = wy - 1.5, y1 = spring + 0.5; for (let j = 0; j < 2; j++) { const A = base[j], B = base[j + 1], f = s < 0 ? [A[0], y0, A[2], B[0], y0, B[2], B[0], y1, B[2], A[0], y1, A[2]] : [B[0], y0, B[2], A[0], y0, A[2], A[0], y1, A[2], B[0], y1, B[2]]; G.face(f, I, [0, -1.5, 1.4, -1.5, 1.4, y1 - wy, 0, y1 - wy]); } const cap = [base[0][0], y1, base[0][2], base[1][0], y1, base[1][2], base[2][0], y1, base[2][2]]; G.face(s < 0 ? cap : [cap[6], y1, cap[8], cap[3], y1, cap[5], cap[0], y1, cap[2]], [Sx.Wall, 1, 0, 0], [0, 0, 1, 0, 1, 1]); } }
  }
  return Array.from({ length: n + 1 }, (_, k) => at(s0 + l * k));
}
/** the Charles Bridge carries a Baroque statue on both parapets over every pier */
const SAINTS = /^Karlův most$/;
function saint(K: Solid, q: Station, o: number, n: number) {
  const P = (a: number, b: number, y: number): V3 => [q.x + q.lx * (o + a) + q.tx * b, q.y + y, q.z + q.lz * (o + a) + q.tz * b], dark = [0x6b655a, 0x5a554c, 0x78705f][n % 3];
  const body = (b: number, y: number, h: number) => { K.tube([P(0, b, y), P(0, b, y + h * 0.5)], h * 0.2, 7, h * 0.15); K.tube([P(0, b, y + h * 0.5), P(0, b, y + h * 0.8)], h * 0.15, 7, h * 0.17); K.tube([P(0, b, y + h * 0.8), P(0, b, y + h * 0.86)], h * 0.16, 7, h * 0.05); K.tube([P(0, b, y + h * 0.85), P(0, b, y + h * 0.93)], h * 0.06, 7, h * 0.085); K.tube([P(0, b, y + h * 0.93), P(0, b, y + h)], h * 0.085, 7, h * 0.05); K.beam(P(0, b - h * 0.14, y + h * 0.72), P(0.1, b - h * 0.3, y + h * (n % 4 ? 0.5 : 0.95)), h * 0.08, h * 0.08); };
  K.pen(Kd.Stone, 0xa39a87); K.post(q.x + q.lx * o, q.y - 0.4, q.y + 1.5, q.z + q.lz * o, q.tx, q.tz, 1.1, 0.62); K.post(q.x + q.lx * o, q.y + 1.5, q.y + 1.72, q.z + q.lz * o, q.tx, q.tz, 1.3, 0.8);
  K.pen(Kd.Stone, dark); const k = n % 5; if (k === 2) { K.beam(P(0, 0, 1.7), P(0, 0, 5.6), 0.24, 0.24, [q.tx, 0, q.tz]); K.beam(P(0, -1, 4.7), P(0, 1, 4.7), 0.24, 0.24); K.pen(Kd.Stone, 0x86683a); body(0, 3.1, 1.7); K.pen(Kd.Stone, dark); body(-0.9, 1.7, 1.9); body(0.9, 1.7, 1.9); } else if (k === 0 || k === 3) { K.post(q.x + q.lx * o, q.y + 1.72, q.y + 2.5, q.z + q.lz * o, q.tx, q.tz, 0.6, 0.5); body(0, 2.5, 2.4); body(-0.85, 1.7, 1.7); body(0.85, 1.7, 1.7); } else body(0, 1.72, 2.7);
}
function truss(K: Solid, at: At, P: Pt, m0: number, m1: number, W: number, paint: number, kind: BridgeDef['kind'], own: Own) {
  const l = m1 - m0, n = Math.max(4, Math.round(l / 7.5)), H = Math.min(9.5, Math.max(kind === 'foot' ? 3.2 : 6.2, l * 0.11)), O = W + 0.35, S = (i: number) => at(Math.min(m1 - 1e-3, Math.max(m0 + 1e-3, m0 + (l * i) / n))), t = kind === 'foot' ? 0.6 : 1; K.pen(Kd.Paint, paint);
  const h = (i: number) => (i <= 0 || i >= n ? 0 : H * (0.86 + 0.14 * Math.sin((Math.PI * i) / n)));
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) { if (!own(m0 + (l * (i + 0.5)) / n)) continue; const a = S(i), b = S(i + 1), y = 0.1; K.beam(P(a, s * O, y), P(b, s * O, y), 0.34 * t, 0.5 * t); K.beam(P(a, s * O, h(i) + y), P(b, s * O, h(i + 1) + y), 0.36 * t, 0.42 * t); if (i) { K.beam(P(a, s * O, y), P(a, s * O, h(i) + y), 0.24 * t, 0.24 * t, [a.tx, 0, a.tz]); if (i < n - 1) { if (i < n / 2) K.beam(P(a, s * O, h(i) + y), P(b, s * O, y), 0.2 * t, 0.24 * t); else K.beam(P(a, s * O, y), P(b, s * O, h(i + 1) + y), 0.2 * t, 0.24 * t); } } }
  if (kind !== 'foot') for (let i = 1; i < n; i++) { if (!own(m0 + (l * (i + 0.5)) / n)) continue; const a = S(i), b = S(i + 1), y = h(i) + 0.1; K.beam(P(a, -O, y), P(a, O, y), 0.24, 0.3); if (i < n - 1) { K.beam(P(a, -O, y), P(b, O, h(i + 1) + 0.1), 0.14, 0.14); K.beam(P(a, O, y), P(b, -O, h(i + 1) + 0.1), 0.14, 0.14); } if (i === 1 || i === n - 1) K.beam(P(a, -O, y - 1), P(a, O, y - 1), 0.16, 0.2); }
}
/** arch above the deck with hangers; a high and wide one springs from the banks below the deck, has latticed ribs and stone towers at its ends */
function tiedArch(K: Solid, at: At, P: Pt, m0: number, m1: number, W: number, paint: number, own: Own, high: number, ground: (x: number, z: number) => number) {
  const l = m1 - m0, big = l > 170 && high > 18, n = big ? 36 : 22, drop = big ? Math.min(high - 4, l * 0.09) : 0, R = l * 0.17 + drop, O = W + 0.45, lean = big ? 0.03 : 0.12, S = (t: number) => at(m0 + l * Math.min(1, Math.max(0, t))), y = (t: number) => 0.2 - drop + 4 * R * t * (1 - t), o = (t: number) => O - lean * Math.max(0, y(t)), w = big ? Math.min(2.6, l * 0.004) : Math.max(0.5, l * 0.009), deep = (t: number) => l * (0.02 + 0.03 * Math.abs(2 * t - 1) ** 1.5), mine = (t: number) => own(m0 + l * t); K.pen(Kd.Paint, paint);
  for (const s of [-1, 1]) {
    for (let i = 0; i < n; i++) { const a = i / n, e = (i + 1) / n; if (!mine((a + e) / 2)) continue; const p = S(a), q = S(e); K.beam(P(p, s * o(a), y(a)), P(q, s * o(e), y(e)), w, w * 1.25, [0, 1, 0], false); if (!big) continue; const ya = y(a) + deep(a), ye = y(e) + deep(e); K.beam(P(p, s * o(a), ya), P(q, s * o(e), ye), w, w, [0, 1, 0], false); K.beam(P(p, s * o(a), y(a)), P(p, s * o(a), ya), w * 0.5, w * 0.5, [p.tx, 0, p.tz]); if (i < n / 2) K.beam(P(p, s * o(a), ya), P(q, s * o(e), y(e)), w * 0.45, w * 0.45); else K.beam(P(p, s * o(a), y(a)), P(q, s * o(e), ye), w * 0.45, w * 0.45); }
    const m = Math.max(4, Math.round(l / (big ? 14 : 6))); K.pen(Kd.Cable, big ? paint : 0xb9bdba); for (let i = 1; i < m; i++) { const t = i / m; if (mine(t) && Math.abs(y(t)) > 1) K.tube([P(S(t), s * O, 0.1), P(S(t), s * o(t), y(t))], big ? 0.16 : 0.045, 5); } K.pen(Kd.Paint, paint); for (let i = 0; i < n; i++) if (mine((i + 0.5) / n)) K.beam(P(S(i / n), s * O, 0), P(S((i + 1) / n), s * O, 0), 0.36, big ? 1.4 : 0.6, [0, 1, 0], false);
  }
  const c = big ? 24 : 10; for (let i = 1; i < c; i++) { const t = i / c; if (mine(t) && y(t) > 5) { K.beam(P(S(t), -o(t), y(t)), P(S(t), o(t), y(t)), big ? 0.7 : 0.3, big ? 0.8 : 0.36); if (big && i < c - 1 && y(t + 1 / c) > 5 && mine(t + 1 / c)) for (const s of [-1, 1]) K.beam(P(S(t), s * o(t), y(t) + deep(t)), P(S(t + 1 / c), -s * o(t + 1 / c), y(t + 1 / c) + deep(t + 1 / c)), 0.4, 0.4); } }
  if (big) { K.pen(Kd.Concrete, 0xc9bda6); for (const [s, d] of [[m0, -1], [m1, 1]]) { const e = s + d * 6; if (!own(e)) continue; const q = at(e), g = ground(q.x, q.z); for (const k of [-1, 1]) { const f = P(q, k * (O + 4.6), 0), y0 = Number.isFinite(g) ? g : q.y - high - 3, top = q.y + l * 0.062; K.post(f[0], y0, q.y - 0.3, f[2], q.tx, q.tz, 5.4, 4.6); K.post(f[0], q.y - 0.3, top, f[2], q.tx, q.tz, 4.4, 3.7); K.post(f[0], top, top + 1.6, f[2], q.tx, q.tz, 4.9, 4.2); K.post(f[0], top + 1.6, top + 4, f[2], q.tx, q.tz, 3.2, 2.6); } } }
}
/** tower of cut stone with two pointed gateways for the roads */
function masonry(K: Solid, q: Station, P: Pt, O: number, foot: number, H: number) {
  K.pen(Kd.Stone, 0xb8a88f); const w = Math.max(2.2, O * 0.16), t = 4.6, spring = Math.min(H * 0.5, 22), apex = Math.min(H - 5, spring + O * 0.62), box = (o: number, hw: number, y0: number, y1: number, ht: number, k = 1) => { const p = P(q, o, 0); K.post(p[0], q.y + y0, q.y + y1, p[2], q.tx, q.tz, ht, hw, k); };
  const legs = [-O - w * 0.4, 0, O + w * 0.4]; box(0, O + w * 2.1, foot - q.y, -2.6, t * 1.5, 0.94); for (const o of legs) { box(o, w, -2.6, spring, t); box(o, w * 0.62, 0, H - 3, t + 0.9); }
  const n = 7; for (const s of [-1, 1]) { const a = s * w, b = s * (O - w * 0.6), c = (a + b) / 2, r = Math.abs(b - a) / 2; for (let i = 0; i < n; i++) { const u0 = i / n, y0 = spring + (apex - spring) * u0, y1 = spring + (apex - spring) * ((i + 1) / n), open = r * (1 - ((i + 0.5) / n) ** 2.2), side = (r - open) / 2; for (const e of [-1, 1]) box(c + e * (r - side), side + 0.05, y0, y1 + 0.02, t); } }
  box(0, O + w * 1.4, apex, H - 1.5, t); for (const o of legs) box(o, w, spring, apex + 0.1, t); box(0, O + w * 1.7, H - 1.5, H, t + 0.7); box(0, O + w * 1.5, H, H + 1, t + 0.1);
}
function pylon(K: Solid, q: Station, P: Pt, W: number, T: number, foot: number, H: number, w: number, beams: number[], lean: number) {
  const O = W + w * 0.75; for (const s of [-1, 1]) { const a = P(q, s * (O + 0.4), foot - q.y), m = P(q, s * O, -T), b = P(q, s * (O - lean), H); K.beam(a, m, w * 1.15, w * 1.5, [q.tx, 0, q.tz]); K.beam(m, b, w, w * 1.35, [q.tx, 0, q.tz]); } // sections stand across the bridge
  for (const h of beams) { const f = Math.max(0, h) / H, o = O - lean * f; K.beam(P(q, -o, h), P(q, o, h), w * 1.05, w * 1.1); }
}
function stayed(K: Solid, at: At, P: Pt, m0: number, m1: number, L: number, W: number, T: number, ground: (x: number, z: number) => number, one: boolean, own: Own, whole: boolean, top?: number) {
  const l = m1 - m0, tw = whole ? [m0, m1] : m0 > 8 && m1 < L - 8 ? (one && l < 170 ? [m0] : [m0, m1]) : m0 > 8 ? [m0] : m1 < L - 8 ? [m1] : [m0 + l * 0.35];
  for (const s of tw) {
    const q = at(s), reach = tw.length > 1 ? l / 2 : Math.max(l, 40), H = top !== undefined && top > q.y + 12 ? top - q.y : Math.min(115, reach * (tw.length > 1 ? 0.44 : 0.5) + 6), w = Math.max(1.1, H * 0.034), g = ground(q.x, q.z), O = W + 0.1, lean = W * 0.55; K.pen(Kd.Concrete, 0xd3d0c7); if (own(s)) pylon(K, q, P, W, T, Number.isFinite(g) ? g : q.y - 12, H, w, [-T - w * 0.4, H * 0.62, H * 0.98], lean);
    K.pen(Kd.Cable, 0xe4e5e2); const n = Math.max(5, Math.min(16, Math.round(reach / 10))); for (const d of [-1, 1]) for (let i = 1; i <= n; i++) { const e = s + d * (reach * 0.97 * i) / n; if (whole ? !own(e) : e < 1 || e > L - 1) continue; const b = at(e), h = H * (0.6 + (0.37 * i) / n), o = O + w * 0.65 - lean * (h / H); for (const k of [-1, 1]) K.tube([P(b, k * O, 0.2), P(q, k * o, h)], 0.07 + H * 0.0006, 5); }
  }
}
function suspension(K: Solid, at: At, P: Pt, m0: number, m1: number, L: number, W: number, T: number, ground: (x: number, z: number) => number, paint: number, own: Own, tower?: BridgeDef['tower']) {
  const l = m1 - m0, y0 = at(Math.min(Math.max(m0, 0), L)).y, H = tower && tower.top > y0 + 14 ? tower.top - y0 : Math.max(26, l * 0.115 + 6), w = Math.max(1.6, H * 0.05), O = W + 0.2, side = Math.min(l * 0.36, Math.max(m0, L - m1)); K.pen(Kd.Paint, paint);
  for (const s of [m0, m1]) { if (!own(s)) continue; const q = at(s), g = ground(q.x, q.z), foot = Number.isFinite(g) ? g : q.y - 25; if (tower?.stone) { masonry(K, q, P, O, foot, H + 1.5); continue; } pylon(K, q, P, W, T, foot, H, w, [-T - w * 0.5, H * 0.42, H * 0.72, H * 0.985], 0.3); }
  K.pen(Kd.Cable, 0xcfd2cf); const n = 40, mainY = (t: number) => 2.6 + (H - 2.6) * (2 * t - 1) ** 2, r = Math.max(0.24, l * 0.00042);
  for (const k of [-1, 1]) {
    { const T = Array.from({ length: n + 1 }, (_, i) => (own(m0 + (l * Math.min(n, i + 1)) / n) || own(m0 + (l * Math.max(0, i - 1)) / n) ? P(at(m0 + (l * i) / n), k * O, mainY(i / n)) : null)).filter((p): p is V3 => !!p); if (T.length > 1) K.tube(T, r, 8); } const hs = Math.max(8, l / 70), m = Math.floor(l / hs); for (let i = 1; i < m; i++) { const t = i / m, q = at(m0 + l * t); if (own(m0 + l * t)) K.tube([P(q, k * O, 0), P(q, k * O, mainY(t))], 0.06, 4); }
    for (const [s, d] of [[m0, -1], [m1, 1]]) { if (!own(s)) continue; const run = Math.min(side, d < 0 ? m0 : L - m1); if (run < 12) { const q = at(s), e = at(d < 0 ? 0 : L); K.tube([P(q, k * O, H), [e.x + e.lx * k * O + e.tx * d * side * 0.8, e.y - 4, e.z + e.lz * k * O + e.tz * d * side * 0.8]], r, 8); continue; } const c = 12; K.tube(Array.from({ length: c + 1 }, (_, i) => { const t = i / c; return P(at(s + d * run * t), k * O, 0.4 + (H - 0.4) * ((1 - t) * (1 - 0.35 * t))); }), r, 8); for (let i = 1; i * hs < run - 4; i++) { const t = (i * hs) / run, q = at(s + d * run * t); K.tube([P(q, k * O, 0), P(q, k * O, 0.4 + (H - 0.4) * ((1 - t) * (1 - 0.35 * t)))], 0.06, 4); } }
  }
}
