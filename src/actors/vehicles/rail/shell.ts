/** Car body parts shared by tram, metro, train and funicular: outer skin with real window and door openings, noses, linings, door leaves, bellows. */
import { surf, type Surf } from '../kit';
import { dense, rect, roundPoly, Section2, vary, type Builder, type V2, type V3 } from './geo';

export interface Row { y0: number; y1: number; s: Surf }
export interface Opening { z: number; w: number; y0: number; y1: number }
/** window in the side wall: corner points (z,y), front to back */
export interface Win { pts: V2[]; r: number; only?: 1 | -1; open?: boolean }
export const win = (z0: number, z1: number, y0: number, y1: number, r = 0.1, only?: 1 | -1): Win => ({ pts: [[z0, y0], [z1, y0], [z1, y1], [z0, y1]], r, only });

/** Which bone carries a door leaf. */
export type LeafBone = (z: number, side: 1 | -1, dir: 1 | -1) => number;

const RUBBER = surf(0x17181a, 0.8), GLOSS = surf(0x0c0d0f, 0.14);
export const glassSurf = (tint: number, a: number): Surf => surf(tint, 0.05, 0, { occ: a });

/** Monotone interpolation through key points [x, value]. */
export function curve(keys: V2[]): (x: number) => number {
  const n = keys.length, d = keys.slice(1).map((k, i) => (k[1] - keys[i][1]) / (k[0] - keys[i][0])), m = keys.map((_, i) => i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i]));
  return (x) => { if (x <= keys[0][0]) return keys[0][1] + (x - keys[0][0]) * m[0]; if (x >= keys[n - 1][0]) return keys[n - 1][1] + (x - keys[n - 1][0]) * m[n - 1]; let i = 0; while (x > keys[i + 1][0]) i++; const h = keys[i + 1][0] - keys[i][0], t = (x - keys[i][0]) / h, a = t * t, b = a * t; return keys[i][1] * (2 * b - 3 * a + 1) + h * m[i] * (b - 2 * a + t) + keys[i + 1][1] * (3 * a - 2 * b) + h * m[i + 1] * (b - a); };
}

/** Unit superellipse quarter as a function of arc length: a in -1..1 -> (s, 1-c). */
function superArc(n: number, ratio: number): (a: number) => V2 {
  const N = 64, P: V2[] = []; for (let i = 0; i <= N; i++) { const t = i / N * Math.PI / 2; P.push([Math.sin(t) ** (2 / n), Math.cos(t) ** (2 / n)]); }
  const c = [0]; for (let i = 1; i <= N; i++) c.push(c[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], (P[i][1] - P[i - 1][1]) * ratio)); const L = c[N];
  return (a) => { const q = Math.min(1, Math.abs(a)) * L; let i = 0; while (i < N - 1 && c[i + 1] < q) i++; const u = (q - c[i]) / (c[i + 1] - c[i] || 1), x = P[i][0] + (P[i + 1][0] - P[i][0]) * u, y = P[i][1] + (P[i + 1][1] - P[i][1]) * u; return [Math.sign(a) * x, 1 - y]; };
}

/**
 * Vehicle front as a surface over (a, t): a = -1 (left corner) .. 1 (right corner), t = arc length along the car body section.
 * `lean` gives the z of the centre line per height, `depth` how far the corners sweep back.
 */
export class Nose {
  private arc: (a: number) => V2; private leanT: (t: number) => number; private depthT: (t: number) => number;
  constructor(readonly sec: Section2, readonly z: number, o: { lean: V2[]; leanTop: number; depth: V2[]; depthTop: number; n: number }) {
    this.arc = superArc(o.n, o.depth[0][1] / sec.pts[8][0]);
    this.leanT = curve([...o.lean.map(([y, v]): V2 => [sec.y(y), v]), [sec.L, o.leanTop]]); this.depthT = curve([...o.depth.map(([y, v]): V2 => [sec.y(y), v]), [sec.L, o.depthTop]]);
  }
  map = (a: number, t: number): V3 => { const [x, y] = this.sec.at(t), [s, c] = this.arc(a); return [x * s, y, this.z + this.leanT(t) + this.depthT(t) * c]; };
  at(a: number, y: number): V3 { return this.map(a, this.sec.y(y)); }
  /** where the side wall starts at arc length t */
  edge(t: number) { return this.z + this.leanT(t) + this.depthT(t); }
  /** parameter a whose surface point has the given |x| at height y */
  a(x: number, y: number) { let lo = 0, hi = 1; for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (this.at(m, y)[0] < Math.abs(x)) lo = m; else hi = m; } return Math.sign(x) * lo; }
}

export interface ShellOpt { sec: Section2; rows: Row[]; roof: Surf; z0: number; z1: number; doors?: Opening[]; wins?: Win[]; nose?: Nose /* at z0 */; tail?: Nose /* at z1, built turned round */; glass?: Surf; reveal?: number; frame?: Surf; db?: number; roofDb?: number; only?: 1 | -1 }
/** Outer skin of one section, both sides and the roof. Solid parts go to b, panes to g. */
export function skin(b: Builder, g: Builder, o: ShellOpt) {
  const S = o.sec, map = (z: number, t: number): V3 => { const q = S.at(t); return [q[0], q[1], z]; }, db = o.db ?? 0.16, eps = 0.012;
  const left = (t: number) => o.nose ? o.nose.edge(t) : o.z0, right = (t: number) => o.tail ? -o.tail.edge(t) : o.z1;
  b.sides((side) => {
    for (const r of o.rows) {
      const t0 = S.y(r.y0), t1 = S.y(r.y1), cuts = (o.doors ?? []).filter((d) => d.y0 < r.y1 - eps && d.y1 > r.y0 + eps).sort((p, q) => p.z - q.z), n = Math.max(1, Math.ceil((t1 - t0) / db - 1e-6)), ts = Array.from({ length: n + 1 }, (_, i) => t0 + (t1 - t0) * i / n);
      const edges: [((t: number) => number), ((t: number) => number)][] = []; let from = left; for (const d of cuts) { edges.push([from, () => d.z - d.w / 2]); from = () => d.z + d.w / 2; } edges.push([from, right]);
      for (const [l, q] of edges) {
        if (q(t0) - l(t0) < 0.002 && q(t1) - l(t1) < 0.002) continue;
        const W = (o.wins ?? []).filter((w) => (!w.only || w.only === side) && w.pts.every((p) => p[1] > r.y0 && p[1] < r.y1 && p[0] > l(t0) - 0.5 && p[0] < q(t0) + 0.5) && w.pts.some((p) => p[0] > l(t0) && p[0] < q(t0)));
        const holes = W.map((w) => roundPoly(w.pts, w.r, 5).map(([z, y]): V2 => [z, S.y(y)]));
        b.patch([...ts.map((t): V2 => [q(t), t]), ...ts.slice().reverse().map((t): V2 => [l(t), t])], holes, map, [1, 0, 0], r.s, { db });
        W.forEach((w, i) => pane(b, g, holes[i], map, [1, 0, 0], o.reveal ?? 0.05, o.frame ?? RUBBER, w.open ? null : o.glass ?? glassSurf(0x20282a, 0.4), db));
      }
    }
    const t0 = S.y(o.rows[o.rows.length - 1].y1), rb = o.roofDb ?? 0.14, n = Math.ceil((S.L - t0) / rb), ts = Array.from({ length: n + 1 }, (_, i) => t0 + (S.L - t0) * i / n);
    b.patch([...ts.map((t): V2 => [right(t), t]), ...ts.slice().reverse().map((t): V2 => [left(t), t])], [], map, [0.4, 1, 0], o.roof, { db: rb });
  }, o.only);
}
/** Rubber reveal around an opening and the pane in it, slightly behind the skin. */
export function pane(b: Builder, g: Builder, hole: V2[], map: (a: number, t: number) => V3, face: V3, depth: number, frame: Surf, glass: Surf | null, db = 0.2, da = 1e9) {
  const nrm = (p: V2): V3 => { const e = 1e-3, A = map(p[0] + e, p[1]), B = map(p[0] - e, p[1]), C = map(p[0], p[1] + e), D = map(p[0], p[1] - e), u = [A[0] - B[0], A[1] - B[1], A[2] - B[2]], v = [C[0] - D[0], C[1] - D[1], C[2] - D[2]], q: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...q) || 1, s = q[0] * face[0] + q[1] * face[1] + q[2] * face[2] < 0 ? -1 / l : 1 / l; return [q[0] * s, q[1] * s, q[2] * s]; };
  const A = hole.map((p) => map(p[0], p[1])), I = hole.map((p, i) => { const n = nrm(p); return [A[i][0] - n[0] * depth, A[i][1] - n[1] * depth, A[i][2] - n[2] * depth] as V3; }), c: V3 = [0, 0, 0]; for (const p of A) for (let k = 0; k < 3; k++) c[k] += p[k] / A.length;
  b.ribbon(A, I, frame, { closed: true, to: c });
  if (glass) { g.m.copy(b.m); g.upd(); g.bone = b.bone; g.blend = b.blend; g.patch(hole, [], map, face, glass, { db, da, lift: -0.008 }); }
}

export interface NoseOpt { rows: Row[]; roof: Surf; /** screen outline in (a, y) */ screen: V2[]; screenR: number | number[]; bandRow: number; glass?: Surf; da?: number; db?: number; frame?: Surf }
/** Front skin; the row `bandRow` contains the windscreen. */
export function noseSkin(b: Builder, g: Builder, N: Nose, o: NoseOpt) {
  const da = o.da ?? 0.085, db = o.db ?? 0.12, S = N.sec, all: Row[] = [...o.rows, { y0: o.rows[o.rows.length - 1].y1, y1: 99, s: o.roof }];
  all.forEach((r, i) => {
    const t0 = S.y(r.y0), t1 = i === all.length - 1 ? S.L : S.y(r.y1), hole = i === o.bandRow ? dense(roundPoly(o.screen, o.screenR, 6).map(([a, y]): V2 => [a, S.y(y)]), da, db) : null;
    b.patch(dense(rect(-1, t0, 1, t1), da, db), hole ? [hole] : [], N.map, [0, i === all.length - 1 ? 1 : 0.1, -1], r.s, { da, db });
    if (hole) pane(b, g, hole, N.map, [0, 0.1, -1], 0.05, o.frame ?? RUBBER, o.glass ?? glassSurf(0x1a2422, 0.24), db, da);
  });
}
/** Thin plate on the nose (lamp glass, trim), outline in (a, y). */
export function decal(b: Builder, N: Nose, pts: V2[], r: number | number[], s: Surf, lift = 0.004, thick = true, da = 0.085) {
  const db = da * 1.4, out = dense(roundPoly(pts, r, 4).map(([a, y]): V2 => [a, N.sec.y(y)]), da, db); b.patch(out, [], N.map, [0, 0.1, -1], s, { da, db, lift });
  if (thick) { const c: V3 = [0, 0, 0], A = out.map((p) => N.map(p[0], p[1])); for (const p of A) for (let k = 0; k < 3; k++) c[k] += p[k] / A.length; const B = out.map((p) => { const e = 1e-3, q = N.map(p[0] + e, p[1]), w = N.map(p[0] - e, p[1]), dx = q[0] - w[0], dz = q[2] - w[2], l = Math.hypot(dx, dz) || 1; const P0 = N.map(p[0], p[1]); return [P0[0] + dz / l * lift, P0[1], P0[2] - dx / l * lift] as V3; }); b.ribbon(A, B, s, { closed: true, to: c, away: true }); }
}

export interface LiningOpt { inner: Section2; outer: Section2; z0: number; z1: number; rows: Row[]; ceiling: Surf; doors?: Opening[]; wins?: Win[]; reveal: number; jamb: Surf; only?: 1 | -1; grow?: number; /** the lining starts behind this nose instead of at z0 */ nose?: Nose }
/** Inside of the same walls: panels with matching openings, window sills, door jambs. */
export function lining(b: Builder, o: LiningOpt) {
  const S = o.inner, map = (z: number, t: number): V3 => { const q = S.at(t); return [q[0], q[1], z]; }, eps = 0.012, gr = o.grow ?? 0.012;
  b.sides((side) => {
    for (const r of o.rows) {
      const t0 = S.y(r.y0), t1 = S.y(r.y1), cuts = (o.doors ?? []).filter((d) => d.y0 < r.y1 - eps && d.y1 > r.y0 + eps).sort((p, q) => p.z - q.z); let from = o.z0; const seg: V2[] = []; for (const d of cuts) { seg.push([from, d.z - d.w / 2]); from = d.z + d.w / 2; } seg.push([from, o.z1]);
      for (const [z0, z1] of seg) {
        if (z1 - z0 < 0.004) continue; const W = (o.wins ?? []).filter((w) => (!w.only || w.only === side) && w.pts.every((p) => p[1] > r.y0 && p[1] < r.y1 && p[0] > z0 && p[0] < z1));
        const outl = W.map((w) => { const cz = w.pts.reduce((s, p) => s + p[0], 0) / w.pts.length, cy = w.pts.reduce((s, p) => s + p[1], 0) / w.pts.length; return { o: roundPoly(w.pts, w.r, 5), i: roundPoly(w.pts.map(([z, y]): V2 => [z + Math.sign(z - cz) * gr, y + Math.sign(y - cy) * gr]), w.r + gr * 0.5, 5) }; });
        const fr = o.nose && z0 === o.z0 ? [1, 0.75, 0.5, 0.25, 0].map((k): V2 => { const t = t0 + (t1 - t0) * k; return [o.nose!.edge(o.outer.y(S.at(t)[1])) + 0.02, t]; }) : [[z0, t1], [z0, t0]] as V2[];
        b.patch([[z1, t0], [z1, t1], ...fr], outl.map((q) => q.i.map(([z, y]): V2 => [z, S.y(y)])), map, [-1, 0, 0], r.s, { db: 0.3 });
        for (const q of outl) { const A = q.i.map(([z, y]) => map(z, S.y(y))), B = q.o.map(([z, y]): V3 => { const p = o.outer.at(o.outer.y(y)); return [p[0] - o.reveal, p[1], z]; }), c: V3 = [0, 0, 0]; for (const p of A) for (let k = 0; k < 3; k++) c[k] += p[k] / A.length; b.ribbon(A, B, o.jamb, { closed: true, to: c }); }
      }
    }
    const tc = S.y(o.rows[o.rows.length - 1].y1); const zc = o.nose ? o.nose.edge(o.outer.y(S.at(S.L)[1] - 0.02)) + 0.02 : o.z0; b.patch(rect(zc, tc, o.z1, S.L), [], map, [-0.4, -1, 0], o.ceiling, { db: 0.12 });
    for (const d of o.doors ?? []) { // jambs and header between the two skins
      const X = (y: number) => o.outer.x(y) - 0.004, I = (y: number) => S.x(Math.min(y, o.rows[o.rows.length - 1].y1)), n = 5; if (d.z < o.z0 || d.z > o.z1) continue;
      for (const s of [-1, 1]) { const z = d.z + s * d.w / 2, A: V3[] = [], B: V3[] = []; for (let k = 0; k <= n; k++) { const y = d.y0 + (d.y1 - d.y0) * k / n; A.push([X(y), y, z]); B.push([I(y), y, z]); } b.ribbon(A, B, o.jamb, { to: [X(d.y0), d.y0 + 1, d.z] }); }
      b.quad([X(d.y1), d.y1, d.z - d.w / 2], [X(d.y1), d.y1, d.z + d.w / 2], [I(d.y1), d.y1, d.z + d.w / 2], [I(d.y1), d.y1, d.z - d.w / 2], o.jamb);
    }
  }, o.only);
}

export interface LeafOpt { sec: Section2; door: Opening; depth: number /* outer face behind the skin */; win: [number, number]; winMargin: number; skin: Surf; band?: { y0: number; s: Surf }; inner: Surf; glass: Surf; thick?: number; handle?: Surf; r?: number }
/** The two leaves of one door on the current side. Bones decide how they move. */
export function leaves(b: Builder, g: Builder, side: 1 | -1, o: LeafOpt, bone: LeafBone) {
  const S = o.sec, d = o.door, gap = 0.006, th = o.thick ?? 0.036, keep = b.bone;
  for (const dir of [-1, 1] as const) {
    b.bone = bone(d.z, side, dir); const za = d.z + dir * gap, zb = d.z + dir * (d.w / 2 - 0.004), z0 = Math.min(za, zb), z1 = Math.max(za, zb), y0 = d.y0 + 0.012, y1 = d.y1 - 0.01, m = o.winMargin;
    const mp = (z: number, t: number): V3 => { const q = S.at(t); return [q[0] - o.depth, q[1], z]; }, mi = (z: number, t: number): V3 => { const q = S.at(t); return [q[0] - o.depth - th, q[1], z]; };
    const hole = rect(z0 + m, o.win[0], z1 - m, o.win[1], o.r ?? 0.07, 4).map(([z, y]): V2 => [z, S.y(y)]), T = (y: number) => S.y(y), rows: [number, number, Surf][] = o.band ? [[y0, o.band.y0, o.skin], [o.band.y0, y1, o.band.s]] : [[y0, y1, o.skin]];
    for (const [a, c, s] of rows) b.patch(rect(z0, T(a), z1, T(c)), a < o.win[0] && c > o.win[1] ? [hole] : [], mp, [1, 0, 0], s, { db: 0.3 });
    b.patch(rect(z0, T(y0), z1, T(y1)), [hole], mi, [-1, 0, 0], o.inner, { db: 0.4 });
    const A = hole.map((p) => mp(p[0], p[1])), B = hole.map((p) => mi(p[0], p[1])), c = mp((z0 + z1) / 2, T((o.win[0] + o.win[1]) / 2)); b.ribbon(A, B, RUBBER, { closed: true, to: c });
    const ys = [0, 0.25, 0.5, 0.75, 1].map((k) => y0 + (y1 - y0) * k), ring = (z: number, f: (z: number, t: number) => V3) => ys.map((y) => f(z, T(y)));
    // rubber at the closing edge, plain metal at the other
    b.ribbon(ring(za, mp), ring(za, mi), RUBBER, { to: [0, 1.5, za - dir * 5] }); b.ribbon(ring(zb, mp), ring(zb, mi), o.inner, { to: [0, 1.5, zb + dir * 5] });
    b.quad(mp(z0, T(y0)), mp(z1, T(y0)), mi(z1, T(y0)), mi(z0, T(y0)), o.inner); b.quad(mi(z0, T(y1)), mi(z1, T(y1)), mp(z1, T(y1)), mp(z0, T(y1)), o.inner);
    b.patch(rect(Math.min(za, za + dir * 0.022), T(y0), Math.max(za, za + dir * 0.022), T(y1)), [], mp, [1, 0, 0], RUBBER, { db: 0.3, lift: 0.004 });
    if (o.handle) b.boxc(mi(0, T(o.win[0]))[0] - 0.03, o.win[0] - 0.05, z0 + 0.1, mi(0, T(o.win[0]))[0], o.win[0] - 0.02, z1 - 0.1, o.handle, 0.01);
    g.m.copy(b.m); g.upd(); g.bone = b.bone; g.patch(hole, [], mp, [1, 0, 0], o.glass, { db: 0.4, lift: -0.008 });
  }
  b.bone = keep; g.bone = keep;
}

/** Closed outline of a body section (right side up, over the roof, down the left side), resampled to n points per half. */
export function outline(S: Section2, y0: number, n: number): V2[] { const t0 = S.y(y0), R: V2[] = []; for (let i = 0; i <= n; i++) { const k = i / n; R.push(S.at(t0 + (S.L - t0) * k)); } return [...R, ...R.slice(0, -1).reverse().map(([x, y]): V2 => [-x, y])]; }
/** Rubber bellows between two sections: folds follow the outline, bones blend from one car to the next. */
export function bellows(b: Builder, out: V2[], inn: V2[], z0: number, z1: number, boneA: number, boneB: number, folds: number, amp: number, s: Surf, sIn: Surf) {
  const keep = b.bone; b.bone = boneA; b.blend = { bone: boneB, w: (_x, _y, z) => Math.min(1, Math.max(0, (z - z0) / (z1 - z0))) };
  const ringOf = (R: V2[], k: number): V3[] => { const f = k / (folds * 2), a = k % 2 ? -amp : 0, cx = 0, cy = R.reduce((q, p) => q + p[1], 0) / R.length; return R.map(([x, y]) => { const dx = x - cx, dy = y - cy, l = Math.hypot(dx, dy) || 1; return [x + dx / l * a, y + dy / l * a, z0 + (z1 - z0) * f]; }); };
  for (const [R, q, inside] of [[out, s, false], [inn, sIn, true]] as const) for (let k = 0; k < folds * 2; k++) b.loft([ringOf(R, k), ringOf(R, k + 1)], vary(q, { k: k % 2 ? 0.8 : 1.15 }), { inside });
  b.blend = null; b.bone = keep;
}
/** End wall between the outer outline and the gangway opening. */
export function endFrame(b: Builder, out: V2[], inn: V2[], z: number, dir: 1 | -1, s: Surf) { b.patch(out, inn.length ? [inn] : [], (x, y) => [x, y, z], [0, 0, dir], s); }
/** Rounded gangway or doorway outline. */
export const portal = (hw: number, y0: number, y1: number, r: number, seg = 5): V2[] => roundPoly([[-hw, y0], [hw, y0], [hw, y1], [-hw, y1]], [0.02, 0.02, r, r], seg);
export { RUBBER, GLOSS };
