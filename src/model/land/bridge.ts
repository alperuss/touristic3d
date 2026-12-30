/**
 * Bridges and viaducts from their centreline as a model maker cuts them: clean decks with a railing, piers that stay out of the streets
 * below, and for long spans stone arches, a truss, an arch, stay cables or a suspension bridge. The walkable surface is exactly `pts`.
 * A city like Tokyo or Hong Kong has twenty kilometres of them per block: the body is a slab with four sides and long straight pieces, one
 * drawing for every distance and for the shadow; railings, kerbs and lane lines are drawn only around the camera.
 */
import { Mat, type BridgeDef } from '../../contracts';
import { HUMPED } from '../../world/landmarks/hero/table';
import { Decks, type Deck } from './family';
import type { LandLook } from './palette';
import { mix, type Pen, type Sheets, type LandMesh, type V3 } from './pen';
import { thin, type Station } from './stations';
import { isLow, isPaved, LIFT, NONE, type BlockInput, type BlockSurface } from './surface';
import type { Lines } from './tracks';

export interface BridgeInput extends BlockInput { bridges: BridgeDef[]; roads: (Lines & { half: Float32Array }) | null }
export type Super = 'none' | 'arch-stone' | 'truss' | 'tied-arch' | 'stayed' | 'suspension';
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
/** its towers, piers and chains are a landmark model: only the deck is drawn here */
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

/** @param K the bodies, @param F railings, kerbs and paint, which nobody sees from afar */
export function buildBridges(b: BridgeInput, S: BlockSurface, K: Pen, F: Sheets, look: LandLook): void {
  const D = new Decks(b); for (const d of D.list) if (!HUMPED.some((h) => h.name === d.d.name) /* the landmark model has its own stairs */) try { if (!crossing(d, D, F, look)) bridge(d, D, S, b.roads, K, F, look); } catch { /* one odd outline must not cost the others */ }
}
export type { LandMesh };
/** A mapped footbridge that lies across a road deck at its height is the crossing on that bridge: stripes, no second deck. */
function crossing(me: Deck, D: Decks, F: Sheets, look: LandLook): boolean {
  if (me.d.kind !== 'foot') return false; const at = along(me.st), on = (s: number) => { const q = at(s), h = D.hit(q.x, q.z, null, me, q.y, 0.6); return h && h.deck.d.kind === 'road' && Math.abs(h.tx * q.tx + h.tz * q.tz) < 0.7 && Math.abs(h.o) < h.deck.W + 0.5 ? { ...q, y: h.y + 0.02, out: Math.abs(h.o) > h.deck.W - h.deck.d.sidewalk - 0.2 } : null; };
  const n = Math.max(3, Math.round(me.L)), hits = Array.from({ length: n }, (_, i) => on(((i + 0.5) / n) * me.L)); if (hits.filter((h) => h).length < n * 0.7) return false;
  for (const q of hits) if (q && !q.out) { const K = F.at(q.x, q.z).ink(look.mark); const e = (d: number): Station => ({ ...q, x: q.x + q.tx * d, z: q.z + q.tz * d }); K.face([P(e(-0.25), -me.W, 0), P(e(0.25), -me.W, 0), P(e(0.25), me.W, 0), P(e(-0.25), me.W, 0)], 0); } return true;
}

const along = (st: Station[]) => (s: number): Station => { let i = 1; while (i < st.length - 1 && st[i].s < s) i++; const a = st[i - 1], e = st[i], f = Math.min(1, Math.max(0, (s - a.s) / (e.s - a.s || 1))), l = Math.hypot(e.x - a.x, e.z - a.z) || 1, tx = (e.x - a.x) / l, tz = (e.z - a.z) / l; return { s, x: a.x + (e.x - a.x) * f, y: a.y + (e.y - a.y) * f, z: a.z + (e.z - a.z) * f, tx, tz, lx: tz, lz: -tx }; };
const P = (q: Station, o: number, y: number): V3 => [q.x + q.lx * o, q.y + y, q.z + q.lz * o];

function bridge(me: Deck, D: Decks, S: BlockSurface, roads: BridgeInput['roads'], K: Pen, F: Sheets, look: LandLook) {
  const b = me.d, all = me.st, L = me.L, boss = me.lead, W = me.W, walk = b.kind === 'road' ? Math.min(b.sidewalk, W * 0.6) : 0, sup = superStyle(boss, S, look.old), T = Math.min(2.6, Math.max(sup === 'suspension' || sup === 'stayed' ? Math.min(2.4, 0.8 + (b.span || 0) / 400) : 0.4, b.thickness || 0.8)), at = along(all), stone = sup === 'arch-stone';
  const steel = b.paint !== undefined ? mix(b.paint, look.deck, 0.3) : look.steel, body = stone ? look.stone : look.deck, ground = (x: number, z: number) => (S.inside(x, z) ? (S.wet(x, z) ? S.waterY(x, z) - 3 : S.lat.y(x, z) - 0.4) : NaN);
  // a straight deck needs no stations between its ends, except where water, land or a neighbour begins
  const mark = all.map((q) => (S.wet(q.x, q.z) ? 1 : 0) + (D.joined(me, q, 1) ? 2 : 0) + (D.joined(me, q, -1) ? 4 : 0)), low = (q: Station) => !S.inside(q.x, q.z) || q.y - S.lat.y(q.x, q.z) < 3;
  const st = thin(all, 0.12, 0.05, (i) => (me.members.length ? 36 : low(all[i]) ? 18 : 90), (i) => mark[i] !== mark[i - 1] || (i + 1 < all.length && mark[i] !== mark[i + 1])).map((i) => all[i]);
  const free = st.map((q) => { const g = S.inside(q.x, q.z) ? (S.wet(q.x, q.z) ? S.waterY(q.x, q.z) : S.lat.y(q.x, q.z)) : q.y - 6; return q.y - g; }), wet = st.map((q) => S.wet(q.x, q.z));
  /** strip along the bridge from (offset a, height ya) to (offset e, height ye); it looks up when e lies left of a, left when it falls, right when it rises. lines: 1 = along a, 4 = along e */
  const run = (a: number, ya: number, e: number, ye: number, lines = 0, seg?: (i: number) => boolean, to?: number /* a colour: near the camera only */) => { for (let i = 0; i + 1 < st.length; i++) if (!seg || seg(i)) (to === undefined ? K : F.at(st[i].x, st[i].z).ink(to)).face([P(st[i], a, ya), P(st[i + 1], a, ya), P(st[i + 1], e, ye), P(st[i], e, ye)], lines); };

  // a short piece in the middle of a cobbled street is cobbled too
  const ends = [[all[0], -3], [all[all.length - 1], 3]].map(([q, e]) => { const v = q as Station; return S.mat(v.x + v.tx * (e as number), v.z + v.tz * (e as number)); }), surface = L < 40 && ends.includes(Mat.Cobble) && ends.every((m) => m === Mat.Cobble || !isLow(m)) ? Mat.Cobble : Mat.Asphalt;
  // --- deck ------------------------------------------------------------------------------
  const carW = W - (walk > 0.5 ? walk : 0), top = walk > 0.5 ? LIFT : 0, edgeH = stone ? 0.3 : Math.min(sup === 'suspension' ? 1.1 : 0.6, T), bb = -Math.max(T, edgeH + 0.25), O = W + 0.1;
  const shuts = [-1, 1].map((s) => st.map((q) => !D.joined(me, q, s))), wall = (s: number) => (i: number) => shuts[s > 0 ? 1 : 0][i] && shuts[s > 0 ? 1 : 0][i + 1], parapet = !stone && walk <= 0.5 && (b.kind === 'road' || (b.kind === 'rail' && sup === 'none' && L > 30)); // the viaducts of the railways have walls as well
  { const m = b.kind === 'rail' ? Mat.Ballast : b.kind === 'foot' ? Mat.Sidewalk : surface; K.ink(b.kind === 'rail' ? look.bed : look.col[m], look.print[m]); } const edge = top ? 0 : O - W; run(-carW - edge, 0, carW + edge, 0, top || parapet ? 0 : 5);
  if (top) { run(carW, 0, carW, LIFT, 0, undefined, look.kerb); run(-carW, LIFT, -carW, 0, 0, undefined, look.kerb); K.ink(look.col[2], look.print[2]); run(carW, LIFT, O, LIFT, 5); run(-O, LIFT, -carW, LIFT, 5); }
  if (b.kind === 'road') lanes(F, at, L, carW, walk <= 0.5, look);
  // the promenade of a quay often runs across the end of a bridge: the carriageway goes on over it
  if (b.kind === 'road') for (const [q, d] of [[st[0], -1], [st[st.length - 1], 1]] as const) {
    const pos = (e: number): Station => ({ ...q, x: q.x + q.tx * d * e, z: q.z + q.tz * d * e }), mat = (e: number) => { const v = pos(e); return S.mat(v.x, v.z); }; let e = 0.4; while (e < 7 && isPaved(mat(e)) && mat(e) !== NONE) e += 0.4; if (e < 0.7 || e >= 7 || !isLow(mat(e))) continue;
    const h = (k: number, up: number): Station => { const v = pos(k); return { ...v, y: S.lat.y(v.x, v.z) + up }; }, L4 = [{ ...pos(-0.5), y: q.y + 0.012 }, h(0, LIFT + 0.014), h(e, LIFT + 0.014), h(e + 0.7, 0.014)]; K.ink(look.col[1], look.print[1]); for (let i = 0; i < 3; i++) { const [a, c] = d > 0 ? [L4[i], L4[i + 1]] : [L4[i + 1], L4[i]]; K.face([P(a, -carW, 0), P(c, -carW, 0), P(c, carW, 0), P(a, carW, 0)], 0); }
  }
  // a wall without thickness on the edge of a road deck: the side of the slab goes up into it. None where another deck joins
  if (stone) { const o = W + 0.3; K.ink(look.stone); run(o, top, o, -1.2, 0, (i) => !wall(1)(i)); run(-o, -1.2, -o, top, 0, (i) => !wall(-1)(i)); } // no parapet where another deck joins, but no slit either
  if (!stone) { const H = parapet ? 0.85 : top; K.ink(body); const shut = [wall(-1), wall(1)]; run(O, H, O, bb, 5, shut[1]); run(-O, bb, -O, H, 5, shut[0]); run(O, top, O, bb, 0, (i) => !shut[1](i)); run(-O, bb, -O, top, 0, (i) => !shut[0](i)); /* what joins it may be a mere path */ if (parapet) { run(O - 0.01, 0, O - 0.01, H, 4, wall(1)); run(-O + 0.01, H, -O + 0.01, 0, 1, wall(-1)); } K.ink(look.pier); run(O, bb, -O, bb); /* its own underside always: a track may go on where its neighbours end */ }
  // --- railings ----------------------------------------------------------------------------
  for (const s of [-1, 1]) {
    const seg = wall(s); if (parapet || !shuts[s > 0 ? 1 : 0].some((v) => v)) continue;
    if (stone) { const H = 0.95 + top, a = W - 0.02, c = W + 0.3; K.ink(mix(look.stone, look.kerb, 0.5)); if (s > 0) { run(a, 0, a, H, 0, seg); run(a, H, c, H, 5, seg); run(c, H, c, -0.3, 4, seg); } else { run(-a, H, -a, 0, 0, seg); run(-c, H, -a, H, 5, seg); run(-c, -0.3, -c, H, 1, seg); } continue; }
    // two rails and thin posts
    const tone = b.kind === 'rail' || b.kind === 'road' ? look.handrail : mix(steel, look.handrail, 0.5), f = (q: Station) => F.at(q.x, q.z).ink(tone), o = s * (W + 0.02), h = top + 1.12; for (let i = 0; i + 1 < st.length; i++) if (seg(i)) { const N = f(st[i]); N.ridge(P(st[i], o, h), P(st[i + 1], o, h), 0.09, 0.07); N.ridge(P(st[i], o, h - 0.5), P(st[i + 1], o, h - 0.5), 0.06, 0.045); }
    const n = Math.max(1, Math.round(L / (L > 80 ? 6 : 4))); let i = 0; for (let k = 0; k <= n; k++) { const d = (L * k) / n; while (i < st.length - 2 && st[i + 1].s < d) i++; if (seg(i)) { const q = at(d); f(q).stick(P(q, o, top), h - top, 0.045); } }
  }
  // --- supports -----------------------------------------------------------------------------
  if (boss !== me) return; // the leader carries the whole family
  if (me.members.length) { // one slab under all carriageways: their underside, and it closes the slits between them
    const y = st.map((q) => { let v = q.y; for (const m of me.members) { const h = D.hit(q.x, q.z, m); if (h && Math.abs(h.y - q.y) < 3) v = Math.min(v, h.y); } return v - q.y - 0.12; }), ex = st.map((q) => D.extent(me, q, 3)); K.ink(look.pier);
    for (let i = 0; i + 1 < st.length; i++) { const p = st[i], q = st[i + 1], a = ex[i], e = ex[i + 1], pl = a.c - a.R, ph = a.c + a.R, ql = e.c - e.R, qh = e.c + e.R, d = bb + 0.12; if (a.R > W + 0.3 && e.R > W + 0.3) K.face([P(p, pl + 0.25, y[i]), P(q, ql + 0.25, y[i + 1]), P(q, qh - 0.25, y[i + 1]), P(p, ph - 0.25, y[i])], 0); K.face([P(p, ph, y[i] + d), P(q, qh, y[i + 1] + d), P(q, ql, y[i + 1] + d), P(p, pl, y[i] + d)], 0); }
  }
  if (stone) {
    // the walls rise to whatever deck lies at the outer edge on each side
    const rim = (s: number) => (q: Station) => { const h = D.hit(q.x + q.lx * (me.c + s * (me.R - 0.4)), q.z + q.lz * (me.c + s * (me.R - 0.4)), null, undefined, q.y, 6); return h && Math.abs(h.o) < h.deck.W + 0.5 ? h.y : q.y; }, lowest = (q: Station) => { let y = q.y; for (const m of me.members) { const h = D.hit(q.x, q.z, m); if (h && Math.abs(h.y - q.y) < 6) y = Math.min(y, h.y); } return y; };
    const piers = arches(st, at, wet, S, K, me.c, me.R, T, L, [rim(1), rim(-1)], lowest, look); if (SAINTS.test(b.name ?? '')) for (const [i, q] of piers.entries()) for (const e of [-1, 1]) saint(K, q, me.c + e * (me.R + 0.15), i * 2 + (e > 0 ? 1 : 0), look); return;
  }
  // where the main span goes: the middle of the longest stretch over water, else of the bridge
  let c0 = L / 2; if (b.overWater) { let i = 0, best = 0; while (i < st.length) { if (!wet[i]) { i++; continue; } let j = i; while (j + 1 < st.length && wet[j + 1]) j++; const l = st[j].s - st[i].s; if (l > best) { best = l; c0 = (st[i].s + st[j].s) / 2; } i = j + 1; } }
  const big = sup !== 'none', span = Math.min(b.span || 24, L), m0 = big && b.main ? b.main[0] : Math.max(0, c0 - span / 2), m1 = big && b.main ? b.main[1] : Math.min(L, c0 + span / 2), side = Math.min(Math.max(16, b.kind === 'foot' ? 14 : 24), Math.max(14, big ? 32 : span)), sites: { s: number; main: boolean }[] = [];
  if (big) { if (m0 > 3 && m0 < L - 3) sites.push({ s: m0, main: true }); if (m1 < L - 3 && m1 > 3) sites.push({ s: m1, main: true }); const hung = sup === 'suspension' ? (m1 - m0) * 0.34 : sup === 'stayed' && b.main ? (m1 - m0) * 0.48 : 0; /* side spans hang on the cables too */ for (const [a, e] of [[0, Math.min(L, m0 - hung)], [Math.max(0, m1 + hung), L]]) { const n = Math.ceil((e - a) / side); for (let k = 1; k < n; k++) sites.push({ s: a + ((e - a) * k) / n, main: false }); } }
  else if (!modelled(b)) { const n = Math.ceil(L / Math.max(9, Math.min(b.overWater ? 44 : 60, span) + 0.5)); for (let k = 1; k < n; k++) sites.push({ s: (L * k) / n, main: false }); }
  const near = (px: number, pz: number) => { let d = 1e9, y = 0; for (const q of all) { const e = (q.x + S.b.cx - px) ** 2 + (q.z + S.b.cz - pz) ** 2; if (e < d) { d = e; y = q.y; } } return y; };
  const clear = (x: number, z: number, R: number) => { if (!roads) return true; const px = x + S.b.cx, pz = z + S.b.cz, v = roads.v; for (let e = 0; e < roads.half.length; e++) { const h = roads.half[e] + R; for (let i = roads.geo[e]; i + 1 < roads.geo[e + 1]; i++) { const ax = v[i * 3], az = v[i * 3 + 2], dx = v[i * 3 + 3] - ax, dz = v[i * 3 + 5] - az; if (Math.min(ax, ax + dx) - h > px || Math.max(ax, ax + dx) + h < px || Math.min(az, az + dz) - h > pz || Math.max(az, az + dz) + h < pz) continue; const t = Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1e-9))); if (Math.hypot(ax + dx * t - px, az + dz * t - pz) < h) { const y = v[i * 3 + 1] + (v[i * 3 + 4] - v[i * 3 + 1]) * t; if (y < near(px, pz) - 2) return false; } } } return true; };
  const legsOf = (R: number, c: number) => (R > 15 ? [-0.72, -0.24, 0.24, 0.72] : R > 7 ? [-0.52, 0.52] : R > 3.6 ? [-0.42, 0.42] : [0]).map((k) => k * R + c);
  for (const site of sites) {
    let s = site.s; const ok = (d: number) => { const q = at(d), f = D.extent(me, q); return S.inside(q.x, q.z, -1) && legsOf(f.R, f.c).every((o) => clear(q.x + q.lx * o, q.z + q.lz * o, 1.1)); };
    if (!site.main && !ok(s)) { let f = -1; for (let d = 1.5; d < side * 0.45 && f < 0; d += 1.5) for (const e of [1, -1]) if (s + e * d > 2 && s + e * d < L - 2 && ok(s + e * d)) { f = s + e * d; break; } if (f < 0) continue; s = f; }
    const q = at(s), g = ground(q.x, q.z), { c, R } = D.extent(me, q); if (!Number.isFinite(g) || q.y - T - g < 1.4 || (site.main && (sup === 'suspension' || sup === 'stayed')) /* the pylon stands here */) continue; const under = q.y + bb; K.ink(look.pier);
    if (S.wet(q.x, q.z)) { const X = q.x + q.lx * c, Z = q.z + q.lz * c, w = site.main ? 1.2 : 0.8; K.post(X, g, under + 0.05, Z, q.lx, q.lz, R * 0.74, w, 1.06, 0.9, 0.92, false); K.post(X, g, S.waterY(q.x, q.z) + 0.6, Z, q.lx, q.lz, R * 0.74 + 1.2, w + 0.9); }
    else for (const o of legsOf(R, c)) { const x = q.x + q.lx * o, z = q.z + q.lz * o, y = ground(x, z), r = b.kind === 'foot' ? 0.26 : R > 7 ? 0.65 : 0.5; K.post(x, Number.isFinite(y) ? y : g, under + 0.05, z, q.lx, q.lz, r, r, 1, 1, 0.92, false); }
  }
  // closed sides where the deck comes close to the land
  K.ink(look.wall); for (let i = 0; i + 1 < st.length; i++) { const p = st[i], q = st[i + 1]; if (wet[i] || wet[i + 1] || Math.max(free[i], free[i + 1]) > 2.6 || Math.min(free[i], free[i + 1]) < 0.12) continue; for (const s of [-1, 1]) { const o = s * (W + 0.1), g = (v: Station) => S.lat.y(v.x + v.lx * o, v.z + v.lz * o) - 0.3 - v.y; if (s > 0) K.face([P(p, o, -0.1), P(q, o, -0.1), P(q, o, g(q)), P(p, o, g(p))], 0); else K.face([P(p, o, g(p)), P(q, o, g(q)), P(q, o, -0.1), P(p, o, -0.1)], 0); } }
  if (!big) return; // a span that goes on beyond this block is laid out as a whole, each block draws its own part
  const ext: At = (s) => { const q = at(s), d = s < 0 ? s : s > L ? s - L : 0; return d ? { ...q, x: q.x + q.tx * d, z: q.z + q.tz * d } : q; }, own = (s: number) => s >= -0.01 && s <= L + 0.01, high = Math.max(...st.map((_, i) => (wet[i] ? free[i] : 0)), 0), crown = D.crown(me); if (!crown) return;
  const X: Frame = { K, at: ext, P: (q, o, y) => P(q, o + crown.c, y), R: crown.R, m0, m1, L, T, own, ground, steel, look };
  if (sup === 'truss') truss(X, b.kind === 'foot'); else if (sup === 'tied-arch') tiedArch(X, high); else if (sup === 'stayed') stayed({ ...X, m0: me.cutA && !b.main ? 0 : m0, m1: me.cutB && !b.main ? L : m1 }, hash(boss.d.name ?? boss.d.id) % 2 > 0, !!b.main, b.tower?.top); else if (sup === 'suspension') suspension(X, b.paint, b.tower);
}
/** lane lines on the carriageway; the data does not say which way each lane runs, so they stay neutral dashes */
function lanes(F: Sheets, at: (s: number) => Station, L: number, carW: number, edge: boolean, look: LandLook) {
  const n = Math.round((2 * carW) / 3.3), [on, off] = look.dash; if (carW < 2.6) return; const put = (o: number, a: number, e: number) => { const p = at(a), q = at(e); F.at(p.x, p.z).ink(look.mark).face([P(p, o - 0.075, 0.018), P(q, o - 0.075, 0.018), P(q, o + 0.075, 0.018), P(p, o + 0.075, 0.018)], 0); };
  for (let k = 1; k < n; k++) for (let s = 1; s + on < L; s += on + off) put(-carW + (k * 2 * carW) / n, s, s + on); if (edge) { const m = Math.max(1, Math.round(L / 14)); for (let i = 0; i < m; i++) for (const s of [-1, 1]) put(s * (carW - 0.5), (L * i) / m, (L * (i + 1)) / m); }
}

type At = (s: number) => Station;
interface Frame { K: Pen; at: At; P(q: Station, o: number, y: number): V3; R: number; m0: number; m1: number; L: number; T: number; own(s: number): boolean; ground(x: number, z: number): number; steel: number; look: LandLook }

/** masonry: smooth walls with round openings, a vault below, pointed cutwaters at the piers */
function arches(st: Station[], at: At, wet: boolean[], S: BlockSurface, K: Pen, cen: number, W: number, T: number, L: number, rim: ((q: Station) => number)[], under: (q: Station) => number, look: LandLook): Station[] {
  let i0 = 0, i1 = st.length - 1; if (wet.some((w) => w)) { while (!wet[i0]) i0++; while (!wet[i1]) i1--; i0 = Math.max(0, i0 - 1); i1 = Math.min(st.length - 1, i1 + 1); } let s0 = st[i0].s, s1 = st[i1].s; if (s1 - s0 < 3) { s0 = 0; s1 = L; }
  const n = Math.max(1, Math.round((s1 - s0) / Math.max(12, Math.min(30, (s1 - s0) / 3)))), l = (s1 - s0) / n, pier = n > 1 ? Math.min(2, l * 0.13) : 0.5, mid = at((s0 + s1) / 2), wy = S.wet(mid.x, mid.z) ? S.waterY(mid.x, mid.z) : S.lat.y(mid.x, mid.z), O = W + 0.3, Q = (q: Station, o: number, y: number): V3 => [q.x + q.lx * (cen + o), y, q.z + q.lz * (cen + o)];
  const low = (q: Station) => (S.wet(q.x, q.z) ? wy - 1.5 : (S.inside(q.x, q.z) ? S.lat.y(q.x, q.z) : q.y - 2) - 0.5), wall = (a: Station, ya: number, e: Station, ye: number, arch = false) => { const lines = arch ? 5 : 4; K.face([Q(e, O, ye), Q(a, O, ya), Q(a, O, rim[0](a) - 0.05), Q(e, O, rim[0](e) - 0.05)], lines); K.face([Q(a, -O, ya), Q(e, -O, ye), Q(e, -O, rim[1](e) - 0.05), Q(a, -O, rim[1](a) - 0.05)], lines); }; K.ink(look.stone);
  for (const [a, e] of [[0, s0], [s1, L]]) { const k = Math.max(1, Math.ceil((e - a) / 16)); if (e - a < 0.05) continue; for (let i = 0; i < k; i++) { const p = at(a + ((e - a) * i) / k), q = at(a + ((e - a) * (i + 1)) / k); wall(p, low(p), q, low(q)); } }
  const dim = mix(look.stone, look.handrail, 0.22);
  for (let k = 0; k < n; k++) {
    const a = s0 + l * k, e = a + l, u0 = a + pier / 2, u1 = e - pier / 2, crown = Math.min(under(at(u0)), under(at((u0 + u1) / 2)), under(at(u1))) - Math.max(0.4, Math.min(T, 0.7)), spring = Math.max(wy - 0.3, crown - (u1 - u0) * 0.5), yc = (t: number) => spring + (crown - spring) * Math.sqrt(Math.max(0, 1 - Math.abs(t * 2 - 1) ** 2.2)), M = u1 - u0 < 9 ? 6 : 8; K.ink(look.stone);
    wall(at(a), wy - 1.5, at(u0), wy - 1.5); wall(at(u1), wy - 1.5, at(e), wy - 1.5); let pq = at(u0), py = spring; const h = spring - wy + 1.5; K.ink(dim); if (h > 0.05) for (const [q, d] of [[at(u0), 1], [at(u1), -1]] as const) K.face(d > 0 ? [Q(q, -O, wy - 1.5), Q(q, O, wy - 1.5), Q(q, O, spring), Q(q, -O, spring)] : [Q(q, O, wy - 1.5), Q(q, -O, wy - 1.5), Q(q, -O, spring), Q(q, O, spring)], 0);
    for (let i = 1; i <= M; i++) { const t = (1 - Math.cos((i / M) * Math.PI)) / 2, q = at(u0 + (u1 - u0) * t), y = yc(t); K.ink(look.stone); wall(pq, py, q, y, true); K.ink(dim); K.face([Q(pq, O, py), Q(q, O, y), Q(q, -O, y), Q(pq, -O, py)], 0); pq = q; py = y; }
    if (k) { const q = at(a), w = pier / 2 + 0.15, y0 = wy - 1.5, y1 = spring + 0.6; K.ink(look.stone); for (const s of [1, -1]) { const B = [[-w, O * s], [0, (O + pier * 0.95) * s], [w, O * s]].map(([t, o]) => (y: number): V3 => [q.x + q.lx * (cen + o) + q.tx * t, y, q.z + q.lz * (cen + o) + q.tz * t]); for (let j = 0; j < 2; j++) { const [p, r] = s < 0 ? [B[j], B[j + 1]] : [B[j + 1], B[j]]; K.face([p(y0), r(y0), r(y1), p(y1)], 14); } const c = B.map((f) => f(y1)); K.face(s < 0 ? c : [c[2], c[1], c[0]], 7); } }
  }
  return Array.from({ length: n + 1 }, (_, k) => at(s0 + l * k));
}
/** the Charles Bridge carries a statue on both parapets over every pier */
const SAINTS = /^Karlův most$/;
function saint(K: Pen, q: Station, o: number, n: number, look: LandLook) {
  const x = q.x + q.lx * o, z = q.z + q.lz * o, put = (d: number, y0: number, y1: number, l: number, w: number, t = 1) => K.post(x + q.tx * d, q.y + y0, q.y + y1, z + q.tz * d, q.tx, q.tz, l, w, t), figure = (d: number, y: number, h: number) => { put(d, y, y + h * 0.62, h * 0.17, h * 0.14, 0.7); put(d, y + h * 0.62, y + h * 0.84, h * 0.17, h * 0.1, 0.5); put(d, y + h * 0.84, y + h, h * 0.07, h * 0.07); };
  K.ink(look.stone); put(0, -0.4, 1.5, 1.05, 0.6); put(0, 1.5, 1.72, 1.25, 0.78); K.ink(look.handrail); if (n % 5 === 2) { put(0, 1.7, 5.4, 0.13, 0.13); K.beam([x - q.tx, q.y + 4.6, z - q.tz], [x + q.tx, q.y + 4.6, z + q.tz], 0.24, 0.24); figure(-0.85, 1.72, 1.9); figure(0.85, 1.72, 1.9); } else if (n % 3 === 0) { put(0, 1.72, 2.5, 0.55, 0.45); figure(0, 2.5, 2.3); figure(-0.85, 1.72, 1.7); figure(0.85, 1.72, 1.7); } else figure(0, 1.72, 2.6);
}
function truss({ K, at, P, R, m0, m1, own, steel }: Frame, foot: boolean) {
  const l = m1 - m0, n = Math.max(4, Math.round(l / 8)), H = Math.min(9.5, Math.max(foot ? 3.2 : 6.2, l * 0.11)), O = R + 0.35, S = (i: number) => at(Math.min(m1 - 1e-3, Math.max(m0 + 1e-3, m0 + (l * i) / n))), t = foot ? 0.6 : 1, h = (i: number) => (i <= 0 || i >= n ? 0 : H * (0.86 + 0.14 * Math.sin((Math.PI * i) / n))); K.ink(steel);
  for (const s of [-1, 1]) for (let i = 0; i < n; i++) { if (!own(m0 + (l * (i + 0.5)) / n)) continue; const a = S(i), b = S(i + 1), y = 0.1; K.beam(P(a, s * O, y), P(b, s * O, y), 0.4 * t, 0.56 * t, [0, 1, 0], false); K.beam(P(a, s * O, h(i) + y), P(b, s * O, h(i + 1) + y), 0.42 * t, 0.46 * t); if (i) { K.beam(P(a, s * O, y), P(a, s * O, h(i) + y), 0.28 * t, 0.28 * t, [a.tx, 0, a.tz], false); if (i < n - 1) { if (i < n / 2) K.beam(P(a, s * O, h(i) + y), P(b, s * O, y), 0.24 * t, 0.28 * t, [0, 1, 0], false); else K.beam(P(a, s * O, y), P(b, s * O, h(i + 1) + y), 0.24 * t, 0.28 * t, [0, 1, 0], false); } } }
  if (!foot) for (let i = 1; i < n; i++) if (own(m0 + (l * (i + 0.5)) / n)) { const a = S(i), y = h(i) + 0.1; K.beam(P(a, -O, y), P(a, O, y), 0.28, 0.34, [0, 1, 0], false); }
}
/** arch above the deck with hangers; a high and wide one springs from the banks below the deck, has latticed ribs and stone towers at its ends */
function tiedArch({ K, at, P, R: W, m0, m1, own, ground, steel, look }: Frame, high: number) {
  const l = m1 - m0, big = l > 170 && high > 18, n = big ? 32 : 20, drop = big ? Math.min(high - 4, l * 0.09) : 0, R = l * 0.17 + drop, O = W + 0.45, lean = big ? 0.03 : 0.12, S = (t: number) => at(m0 + l * Math.min(1, Math.max(0, t))), y = (t: number) => 0.2 - drop + 4 * R * t * (1 - t), o = (t: number) => O - lean * Math.max(0, y(t)), w = big ? Math.min(2.6, l * 0.004) : Math.max(0.55, l * 0.01), deep = (t: number) => l * (0.02 + 0.03 * Math.abs(2 * t - 1) ** 1.5), mine = (t: number) => own(m0 + l * t), up: V3 = [0, 1, 0]; K.ink(steel);
  for (const s of [-1, 1]) {
    for (let i = 0; i < n; i++) { const a = i / n, e = (i + 1) / n; if (!mine((a + e) / 2)) continue; const p = S(a), q = S(e); K.beam(P(p, s * o(a), y(a)), P(q, s * o(e), y(e)), w, w * 1.3, up, false); if (!big) continue; const ya = y(a) + deep(a), ye = y(e) + deep(e); K.beam(P(p, s * o(a), ya), P(q, s * o(e), ye), w, w, up, false); K.beam(P(p, s * o(a), y(a)), P(p, s * o(a), ya), w * 0.5, w * 0.5, [p.tx, 0, p.tz], false); if (i < n / 2) K.beam(P(p, s * o(a), ya), P(q, s * o(e), y(e)), w * 0.45, w * 0.45, up, false); else K.beam(P(p, s * o(a), y(a)), P(q, s * o(e), ye), w * 0.45, w * 0.45, up, false); }
    const m = Math.max(4, Math.round(l / (big ? 16 : 7))); K.ink(big ? steel : look.cable); for (let i = 1; i < m; i++) { const t = i / m; if (mine(t) && Math.abs(y(t)) > 1) K.tube([P(S(t), s * O, 0.1), P(S(t), s * o(t), y(t))], big ? 0.18 : 0.07, 4); } K.ink(steel); for (let i = 0; i < n; i++) if (mine((i + 0.5) / n)) K.beam(P(S(i / n), s * O, 0), P(S((i + 1) / n), s * O, 0), 0.4, big ? 1.4 : 0.6, up, false);
  }
  const c = big ? 20 : 9; for (let i = 1; i < c; i++) { const t = i / c; if (mine(t) && y(t) > 5) K.beam(P(S(t), -o(t), y(t)), P(S(t), o(t), y(t)), big ? 0.8 : 0.34, big ? 0.9 : 0.4, up, false); }
  if (big) { K.ink(look.stone); for (const [s, d] of [[m0, -1], [m1, 1]]) { const e = s + d * 6; if (!own(e)) continue; const q = at(e), g = ground(q.x, q.z); for (const k of [-1, 1]) { const f = P(q, k * (O + 4.6), 0), y0 = Number.isFinite(g) ? g : q.y - high - 3, top = q.y + l * 0.062; K.post(f[0], y0, q.y - 0.3, f[2], q.tx, q.tz, 5.4, 4.6, 0.96); K.post(f[0], q.y - 0.3, top, f[2], q.tx, q.tz, 4.4, 3.7, 0.95); K.post(f[0], top, top + 1.6, f[2], q.tx, q.tz, 4.9, 4.2); K.post(f[0], top + 1.6, top + 4, f[2], q.tx, q.tz, 3.2, 2.6); } } }
}
/** tower of cut stone with two pointed gateways for the roads */
function masonry({ K, P, look }: Frame, q: Station, O: number, foot: number, H: number) {
  const w = Math.max(2.4, O * 0.17), t = 4.6, spring = Math.min(H * 0.5, 22), apex = Math.min(H - 5, spring + O * 0.66), legs = [-O - w * 0.4, 0, O + w * 0.4], box = (o: number, hw: number, y0: number, y1: number, ht: number, k = 1) => { const p = P(q, o, 0); K.post(p[0], q.y + y0, q.y + y1, p[2], q.tx, q.tz, ht, hw, k); }; K.ink(look.stone);
  box(0, O + w * 2.1, foot - q.y, -2.6, t * 1.5, 0.94); for (const o of legs) { box(o, w, -2.6, H - 1.5, t, 1); box(o, w * 0.5, 0, H - 3, t + 0.8); }
  // the wall between the legs from the springing up, cut out by a pointed arch: front, back and the underside
  const at = (o: number, y: number, d: number): V3 => { const p = P(q, o, y); return [p[0] + q.tx * d, p[1], p[2] + q.tz * d]; }, n = 8;
  for (const s of [-1, 1]) { const a = s * w, b = s * (O - w * 0.6), c = (a + b) / 2, r = Math.abs(b - a) / 2, f = (o: number) => { const u = Math.min(1, Math.abs(o - c) / r); return spring + (apex - spring) * Math.sqrt(Math.max(0, 1 - u * u * 0.8 - 0.2 * u)); }; for (let i = 0; i < n; i++) { const o0 = c - r + (2 * r * i) / n, o1 = c - r + (2 * r * (i + 1)) / n, y0 = f(o0), y1 = f(o1), Y = H - 1.5; K.face([at(o1, y1, t * 0.9), at(o0, y0, t * 0.9), at(o0, Y, t * 0.9), at(o1, Y, t * 0.9)], 1); K.face([at(o0, y0, -t * 0.9), at(o1, y1, -t * 0.9), at(o1, Y, -t * 0.9), at(o0, Y, -t * 0.9)], 1); K.face([at(o0, y0, t * 0.9), at(o1, y1, t * 0.9), at(o1, y1, -t * 0.9), at(o0, y0, -t * 0.9)], 0); } }
  box(0, O + w * 1.7, H - 1.5, H, t + 0.8); box(0, O + w * 1.5, H, H + 1.1, t + 0.1);
}
/** bar that gets thinner: legs of towers */
function leg(K: Pen, a: V3, b: V3, q: Station, w0: number, d0: number, w1: number, d1: number) {
  const C = [[1, 1], [1, -1], [-1, -1], [-1, 1]], f = (p: V3, w: number, d: number, [i, j]: number[]): V3 => [p[0] + (q.tx * i * d + q.lx * j * w) / 2, p[1], p[2] + (q.tz * i * d + q.lz * j * w) / 2];
  for (let i = 0; i < 4; i++) K.face([f(a, w0, d0, C[(i + 1) % 4]), f(a, w0, d0, C[i]), f(b, w1, d1, C[i]), f(b, w1, d1, C[(i + 1) % 4])], 15, 0.92); K.face([f(b, w1, d1, C[0]), f(b, w1, d1, C[3]), f(b, w1, d1, C[2]), f(b, w1, d1, C[1])]);
}
function pylon({ K, P, R, T }: Frame, q: Station, foot: number, H: number, w: number, beams: number[], lean: number) {
  const O = R + w * 0.75; for (const s of [-1, 1]) { leg(K, P(q, s * (O + 0.4), foot - q.y), P(q, s * O, -T), q, w * 1.35, w * 1.9, w * 1.15, w * 1.55); leg(K, P(q, s * O, -T), P(q, s * (O - lean), H), q, w * 1.15, w * 1.55, w * 0.8, w * 1.05); }
  for (const h of beams) { const o = O - lean * (Math.max(0, h) / H); K.beam(P(q, -o, h), P(q, o, h), w * 0.95, w * (h < 0 ? 1.3 : 1.05), [0, 1, 0], false); }
}
function stayed(X: Frame, one: boolean, whole: boolean, top?: number) {
  const { K, at, P, R, T, L, m0, m1, own, ground, look } = X, l = m1 - m0, tw = whole ? [m0, m1] : m0 > 8 && m1 < L - 8 ? (one && l < 170 ? [m0] : [m0, m1]) : m0 > 8 ? [m0] : m1 < L - 8 ? [m1] : [m0 + l * 0.35];
  for (const s of tw) {
    const q = at(s), reach = tw.length > 1 ? l / 2 : Math.max(l, 40), H = top !== undefined && top > q.y + 12 ? top - q.y : Math.min(115, reach * (tw.length > 1 ? 0.44 : 0.5) + 6), w = Math.max(1.1, H * 0.034), g = ground(q.x, q.z), O = R + 0.1, lean = R * 0.55; K.ink(look.kerb); if (own(s)) pylon(X, q, Number.isFinite(g) ? g : q.y - 12, H, w, [-T - w * 0.4, H * 0.62, H * 0.98], lean);
    K.ink(look.cable); const n = Math.max(5, Math.min(14, Math.round(reach / 12))); for (const d of [-1, 1]) for (let i = 1; i <= n; i++) { const e = s + d * (reach * 0.97 * i) / n; if (whole ? !own(e) : e < 1 || e > L - 1) continue; const b = at(e), h = H * (0.6 + (0.37 * i) / n), o = O + w * 0.65 - lean * (h / H); for (const k of [-1, 1]) K.tube([P(b, k * O, 0.2), P(q, k * o, h)], 0.09 + H * 0.0008, 4); }
  }
}
/** Two slender towers with portal beams, the main cables in one long curve, thin hangers: the landmark of its city. */
function suspension(X: Frame, paint: number | undefined, tower?: BridgeDef['tower']) {
  const { K, at, P, R, T, L, m0, m1, own, ground, look } = X, l = m1 - m0, y0 = at(Math.min(Math.max(m0, 0), L)).y, H = tower && tower.top > y0 + 14 ? tower.top - y0 : Math.max(26, l * 0.115 + 6), w = Math.max(1.6, H * 0.048), O = R + 0.2, side = Math.min(l * 0.36, Math.max(m0, L - m1)), steel = paint !== undefined ? mix(paint, look.deck, 0.25) : look.kerb;
  for (const s of [m0, m1]) { if (!own(s)) continue; const q = at(s), g = ground(q.x, q.z), foot = Number.isFinite(g) ? g : q.y - 25; if (tower?.stone) { masonry(X, q, O, foot, H + 1.5); continue; } K.ink(look.pier); for (const k of [-1, 1]) { const p = P(q, k * (R + w * 0.75), 0); K.post(p[0], foot, Math.max(foot + 2, S0(q.y, foot)), p[2], q.lx, q.lz, w * 1.7, w * 2.1, 0.94); } K.ink(steel); pylon(X, q, foot, H, w, [-T - w * 0.5, H * 0.46, H * 0.97], 0.3); for (const k of [-1, 1]) { const p = P(q, k * (R + w * 0.75 - 0.3), 0); K.post(p[0], q.y + H, q.y + H + w * 0.45, p[2], q.tx, q.tz, w * 0.75, w * 0.52, 0.8); } }
  K.ink(paint !== undefined ? steel : look.cable); const n = 36, mainY = (t: number) => 2.4 + (H - 2.4) * (2 * t - 1) ** 2, r = Math.max(0.3, l * 0.0005), hang = Math.max(0.07, l * 0.00011), back = (t: number) => 0.4 + (H - 0.4) * ((1 - t) * (1 - 0.35 * t)), hs = Math.max(9, l / 60);
  for (const k of [-1, 1]) {
    const c = Array.from({ length: n + 1 }, (_, i) => (own(m0 + (l * Math.min(n, i + 1)) / n) || own(m0 + (l * Math.max(0, i - 1)) / n) ? P(at(m0 + (l * i) / n), k * O, mainY(i / n)) : null)).filter((p): p is V3 => !!p); if (c.length > 1) K.tube(c, r, 6);
    const m = Math.floor(l / hs); for (let i = 1; i < m; i++) { const t = i / m, q = at(m0 + l * t); if (own(m0 + l * t)) K.tube([P(q, k * O, 0), P(q, k * O, mainY(t))], hang, 3); }
    for (const [s, d] of [[m0, -1], [m1, 1]]) { if (!own(s)) continue; const run = Math.min(side, d < 0 ? m0 : L - m1); if (run < 12) { const q = at(s), e = at(d < 0 ? 0 : L); K.tube([P(q, k * O, H), [e.x + e.lx * k * O + e.tx * d * side * 0.8, e.y - 4, e.z + e.lz * k * O + e.tz * d * side * 0.8]], r, 6); continue; } K.tube(Array.from({ length: 11 }, (_, i) => P(at(s + d * run * (i / 10)), k * O, back(i / 10))), r, 6); for (let i = 1; i * hs < run - 4; i++) { const t = (i * hs) / run, q = at(s + d * run * t); K.tube([P(q, k * O, 0), P(q, k * O, back(t))], hang, 3); } }
  }
}
/** top of the block a tower stands on: a little above the water */
const S0 = (deck: number, foot: number) => Math.min(deck - 4, foot + 5.5);
