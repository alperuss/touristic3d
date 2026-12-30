/** Tram and railway tracks and outdoor stairs of a block. Runs in the land worker. */
import { type BridgeDef, type RailDef, Walk } from '../../contracts';
import { HUMPED } from '../../world/landmarks/hero/table';
import type { LandLook } from './palette';
import type { Pen, Sheets, V3 } from './pen';
import { stations, thin, type Station } from './stations';
import { BlockSurface, isRaised, LIFT, type BlockInput } from './surface';

export interface Lines { a: Uint32Array; kind: Uint8Array; geo: Uint32Array; v: Float32Array }
export interface TrackInput extends BlockInput { rails: RailDef[]; bridges: BridgeDef[]; walk: Lines | null }
/** height of the rail head over the track line (tracks on ballast; street rails are flush) */
export const RAIL_TOP = 0.15;
const GAUGE = 1.435, HEAD = GAUGE / 2 + 0.035;

/** @param G beds, with the rails as two fine lines: enough for every distance, @param F the rails themselves and the sleepers, around the camera only */
export function buildTracks(b: TrackInput, S: BlockSurface, G: Pen, F: Sheets, look: LandLook): void {
  for (const r of b.rails) if (r.kind !== 'subway' || !r.bridge || r.pts.length > 5) track(r, S, G, F, look);
}
function track(r: RailDef, S: BlockSurface, G: Pen, F: Sheets, look: LandLook) {
  const lat = S.lat, all = stations(r.pts, S.b.cx, S.b.cz, r.bridge ? 5 : 7), TIES = 2 /* metres between sleepers */; if (all.length < 2) return; const street = r.kind === 'tram';
  const st = thin(all, 0.05, street ? 0.012 : 0.04, () => 90, undefined, street && !r.bridge ? (i, side) => lat.y(all[i].x + all[i].lx * side, all[i].z + all[i].lz * side) : undefined).map((i) => all[i]);
  const ys = st.map((q) => { if (r.bridge || !S.inside(q.x, q.z, 1)) return q.y; const g = lat.y(q.x, q.z); return street || Math.abs(g - q.y) < 0.6 ? g : q.y; }), P = (i: number, o: number, y: number): V3 => [st[i].x + st[i].lx * o, y, st[i].z + st[i].lz * o];
  for (let i = 0; i + 1 < st.length; i++) {
    if (r.kind === 'monorail') { G.ink(look.deck); G.beam(P(i, 0, ys[i] - 0.65), P(i + 1, 0, ys[i + 1] - 0.65), 0.85, 1.4, [0, 1, 0], i === 0 || i + 2 === st.length); continue; }
    const y = (k: number, o: number, h: number) => (street && !r.bridge ? lat.y(st[k].x + st[k].lx * o, st[k].z + st[k].lz * o) : ys[k]) + h, N = F.at((st[i].x + st[i + 1].x) / 2, (st[i].z + st[i + 1].z) / 2);
    /** flat strip between two distances from the middle */
    const strip = (to: Pen, a: number, e: number, ya: number, yb: number) => to.face([P(i, a, y(i, a, ya)), P(i + 1, a, y(i + 1, a, ya)), P(i + 1, e, y(i + 1, e, yb)), P(i, e, y(i, e, yb))], 0), bed = (w: number, h: number) => G.ink(look.bed).lined(P(i, -w, y(i, -w, h)), P(i + 1, -w, y(i + 1, -w, h)), P(i + 1, w, y(i + 1, w, h)), P(i, w, y(i, w, h)), w, [-w, w, -HEAD, HEAD]);
    if (street) { bed(1.25, 0.02); N.ink(look.rail); for (const s of [-1, 1]) strip(N, s * GAUGE / 2 - 0.045, s * GAUGE / 2 + 0.045, 0.032, 0.032); continue; }
    bed(r.bridge ? 1.45 : 1.55, 0.03); if (!r.bridge) { const g = (k: number) => Math.min(ys[k], lat.y(st[k].x, st[k].z)) - 0.05 - ys[k], h = Math.max(-6, (g(i) + g(i + 1)) / 2), foot = 1.9 - (g(i) + g(i + 1)) * 0.75; strip(G, -foot, -1.55, h, 0.03); strip(G, 1.55, foot, 0.03, h); } // on a bridge the deck lies right below
    N.ink(look.sleeper); const l = st[i + 1].s - st[i].s, q = st[i]; for (let d = Math.ceil(q.s / TIES) * TIES; d < st[i + 1].s; d += TIES) { const f = (d - q.s) / l, x = q.x + (st[i + 1].x - q.x) * f, z = q.z + (st[i + 1].z - q.z) * f, h = ys[i] + (ys[i + 1] - ys[i]) * f + 0.045, a: V3 = [q.lx * 1.2, 0, q.lz * 1.2], t: V3 = [q.tx * 0.17, ((ys[i + 1] - ys[i]) / l) * 0.17, q.tz * 0.17]; N.face([[x - a[0] - t[0], h - t[1], z - a[2] - t[2]], [x - a[0] + t[0], h + t[1], z - a[2] + t[2]], [x + a[0] + t[0], h + t[1], z + a[2] + t[2]], [x + a[0] - t[0], h - t[1], z + a[2] - t[2]]], 0); }
    N.ink(look.rail); for (const s of [-1, 1]) N.ridge(P(i, s * HEAD, y(i, 0, RAIL_TOP)), P(i + 1, s * HEAD, y(i + 1, 0, RAIL_TOP)), 0.1, RAIL_TOP - 0.03);
  }
}
const onLine = (p: ArrayLike<number>, x: number, z: number): number => { let m = Infinity; for (let i = 3; i < p.length; i += 3) { const ax = p[i - 3], az = p[i - 1], dx = p[i] - ax, dz = p[i + 2] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); m = Math.min(m, Math.hypot(ax + dx * t - x, az + dz * t - z)); } return m; };
export function buildStairs(b: TrackInput, S: BlockSurface, G: Pen, F: Sheets, look: LandLook) {
  const own = b.bridges.filter((d) => HUMPED.some((h) => h.name === d.name)), w = b.walk; // a landmark model brings the stairs over these
  if (w) for (let e = 0; e < w.kind.length; e++) if (w.kind[e] === Walk.Steps) { const v = w.v.subarray(w.geo[e] * 3, w.geo[e + 1] * 3), n = v.length - 3; if (!own.some((d) => onLine(d.pts, (v[0] + v[n]) / 2, (v[2] + v[n + 2]) / 2) < d.width / 2 + 0.5)) stairs(v, S, G, F.at(v[0] - b.cx, v[2] - b.cz), look); }
}
/** Stairs along a walking line: a ramp between two thin walls for every distance (`G`), the steps on it and the handrails only around the camera (`K`). Treads sit at the upper end of each step, so the slope never shows through. */
function stairs(p: Float32Array, S: BlockSurface, G: Pen, K: Pen, look: LandLook) {
  const n = p.length / 3; if (n < 2) return; const st = stations(p, S.b.cx, S.b.cz, 1e9); if (st.length < 2 || st.some((q) => S.inside(q.x, q.z) && S.lat.y(q.x, q.z) - q.y > 1)) return; // stairs under the pavement: built with the underpass the traveller takes
  const lift = (x: number, z: number) => (isRaised(S.mat(x, z)) ? LIFT : 0), Y = st.map((q) => (S.inside(q.x, q.z) && Math.abs(S.lat.y(q.x, q.z) - q.y) < 1.2 ? Math.max(q.y, S.lat.y(q.x, q.z) + lift(q.x, q.z)) : q.y)), C = [0]; for (let i = 1; i < st.length; i++) C.push(C[i - 1] + Math.abs(Y[i] - Y[i - 1]));
  const climb = C[C.length - 1], L = st[st.length - 1].s; if (climb < 0.25 || L < 0.6 || Math.max(...Y) - Math.min(...Y) < Math.max(0.25, L * 0.07) /* mapped steps on ground that hardly slopes: two loose slabs, no stairs */) return; const N = Math.max(2, Math.min(Math.round(climb / 0.17), Math.floor(L / 0.24))), W = 1.25, B: number[] = [0]; { let i = 1; for (let k = 1; k < N; k++) { const c = (climb * k) / N; while (C[i] < c) i++; const f = (c - C[i - 1]) / (C[i] - C[i - 1] || 1); B.push(st[i - 1].s + (st[i].s - st[i - 1].s) * f); } B.push(L); }
  const at = (s: number) => { let i = 1; while (i < st.length - 1 && st[i].s < s) i++; const a = st[i - 1], b = st[i], f = (s - a.s) / (b.s - a.s || 1), l = Math.hypot(b.x - a.x, b.z - a.z) || 1, tx = (b.x - a.x) / l, tz = (b.z - a.z) / l; return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, y: Y[i - 1] + (Y[i] - Y[i - 1]) * f, tx, tz }; };
  let before = at(0).y; K.ink(look.step);
  for (let k = 0; k < N; k++) {
    const a = at(B[k] + 1e-4), b = at(B[k + 1] - 1e-4), y = Math.max(at(B[k]).y, at(B[k + 1]).y) + 0.015, A: V3 = [a.x + a.tz * W, y, a.z - a.tx * W], E: V3 = [a.x - a.tz * W, y, a.z + a.tx * W], F: V3 = [b.x - b.tz * W, y, b.z + b.tx * W], H: V3 = [b.x + b.tz * W, y, b.z - b.tx * W], at0 = (v: V3, h: number): V3 => [v[0], h, v[2]];
    K.face([E, F, H, A], 10); if (y > before + 0.02) K.face([at0(A, before - 0.02), at0(E, before - 0.02), E, A], 4, 0.9); else if (y < before - 0.02) K.face([at0(E, y - 0.02), at0(A, y - 0.02), at0(A, before), at0(E, before)], 4, 0.9); before = y;
  }
  const cuts = thin(st.map((q, i) => ({ ...q, y: Y[i] })), 0.05, 0.12, () => 40), rail = climb > 0.9, o = W + 0.1;
  for (let k = 0; k + 1 < cuts.length; k++) {
    const i = cuts[k], j = cuts[k + 1], a = st[i], b = st[j], P = (q: Station, y: number, side: number, h: number): V3 => [q.x + q.lx * side, y + h, q.z + q.lz * side], A = (s: number, h: number) => P(a, Y[i], s, h), B = (s: number, h: number) => P(b, Y[j], s, h), free = [a, b].some((q, n) => S.inside(q.x, q.z) && Y[n ? j : i] - S.lat.y(q.x, q.z) > 1.4);
    G.ink(look.step); G.face([A(-o, -0.02), B(-o, -0.02), B(o, -0.02), A(o, -0.02)], 0); G.ink(look.wall); if (free) G.face([A(o, -0.35), B(o, -0.35), B(-o, -0.35), A(-o, -0.35)], 0);
    const lo = free ? -0.35 : -0.6; G.face([A(o, 0.24), B(o, 0.24), B(o, lo), A(o, lo)], 1); G.face([A(-o, lo), B(-o, lo), B(-o, 0.24), A(-o, 0.24)], 4); G.face([A(o, -0.02), B(o, -0.02), B(o, 0.24), A(o, 0.24)], 4); G.face([A(-o, 0.24), B(-o, 0.24), B(-o, -0.02), A(-o, -0.02)], 1);
    if (rail) for (const s of [-o, o]) { K.ink(look.handrail); K.ridge(A(s, 1.08), B(s, 1.08), 0.07, 0.06); const m = Math.max(1, Math.round((b.s - a.s) / 3)); for (let n = k ? 1 : 0; n <= m; n++) { const f = n / m, u = A(s, 0), v = B(s, 0); K.stick([u[0] + (v[0] - u[0]) * f, u[1] + (v[1] - u[1]) * f, u[2] + (v[2] - u[2]) * f], 1.05, 0.035); } }
  }
}
