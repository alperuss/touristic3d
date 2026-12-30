/** Tram and railway tracks and outdoor stairs of a block. Runs in the land worker. */
import { type BridgeDef, type RailDef, Walk } from '../../contracts';
import { HUMPED } from '../../world/landmarks/hero/table';
import type { LandLook } from './palette';
import { Sheets, type Pen, type LandMesh, type V3 } from './pen';
import { stations, thin } from './stations';
import { BlockSurface, isRaised, LIFT, type BlockInput } from './surface';

export interface Lines { a: Uint32Array; kind: Uint8Array; geo: Uint32Array; v: Float32Array }
export interface TrackInput extends BlockInput { rails: RailDef[]; bridges: BridgeDef[]; walk: Lines | null }
/** height of the rail head over the track line (tracks on ballast; street rails are flush) */
export const RAIL_TOP = 0.15;
const GAUGE = 1.435, PARTS = 4;

/** @returns beds of the whole block, and what nobody sees from afar in squares: the rails of trams, sleepers, the sides of railway rails */
export function buildTracks(b: TrackInput, S: BlockSurface, look: LandLook): { beds: LandMesh[]; ties: LandMesh[] } {
  const beds = new Sheets(1, b.w, b.d), ties = new Sheets(PARTS, b.w, b.d); let all = 0; for (const r of b.rails) for (let i = 3; i < r.pts.length; i += 3) all += Math.hypot(r.pts[i] - r.pts[i - 3], r.pts[i + 2] - r.pts[i - 1]);
  for (const r of b.rails) if (r.kind !== 'subway' || !r.bridge || r.pts.length > 5) track(r, S, beds.at(0, 0), ties, look, all < 30000 ? 1 : 2); return { beds: beds.done(), ties: ties.done() };
}
function track(r: RailDef, S: BlockSurface, G: Pen, F: Sheets, look: LandLook, ties: number /* metres between sleepers */) {
  const lat = S.lat, all = stations(r.pts, S.b.cx, S.b.cz, r.bridge ? 5 : 7); if (all.length < 2) return; const street = r.kind === 'tram';
  const st = thin(all, 0.03, street ? 0.012 : 0.03, () => 60, undefined, street && !r.bridge ? (i, side) => lat.y(all[i].x + all[i].lx * side, all[i].z + all[i].lz * side) : undefined).map((i) => all[i]);
  const ys = st.map((q) => { if (r.bridge || !S.inside(q.x, q.z, 1)) return q.y; const g = lat.y(q.x, q.z); return street || Math.abs(g - q.y) < 0.6 ? g : q.y; }), P = (i: number, o: number, y: number): V3 => [st[i].x + st[i].lx * o, y, st[i].z + st[i].lz * o];
  for (let i = 0; i + 1 < st.length; i++) {
    if (r.kind === 'monorail') { G.ink(look.deck); G.beam(P(i, 0, ys[i] - 0.65), P(i + 1, 0, ys[i + 1] - 0.65), 0.85, 1.4, [0, 1, 0], i === 0 || i + 2 === st.length); continue; }
    /** flat strip between two distances from the middle */
    const strip = (a: number, e: number, ya: number, yb: number, l = 0, to = G) => { const y = (k: number, o: number, h: number) => (street && !r.bridge ? lat.y(st[k].x + st[k].lx * o, st[k].z + st[k].lz * o) : ys[k]) + h; to.face([P(i, a, y(i, a, ya)), P(i + 1, a, y(i + 1, a, ya)), P(i + 1, e, y(i + 1, e, yb)), P(i, e, y(i, e, yb))], l); };
    if (street) { const h = 0.02; G.ink(look.bed); strip(-1.25, 1.25, h, h, 5); const N = F.at((st[i].x + st[i + 1].x) / 2, (st[i].z + st[i + 1].z) / 2); N.ink(look.rail); for (const s of [-1, 1]) strip(s * GAUGE / 2 - 0.045, s * GAUGE / 2 + 0.045, h + 0.012, h + 0.012, 0, N); continue; }
    const g = (k: number) => (r.bridge ? ys[k] : Math.min(ys[k], lat.y(st[k].x, st[k].z)) - 0.05) - ys[k], foot = r.bridge ? 1.7 : 1.9 - (g(i) + g(i + 1)) * 0.75; G.ink(look.bed); strip(-foot, -1.55, Math.max(-6, (g(i) + g(i + 1)) / 2), 0.03); strip(-1.55, 1.55, 0.03, 0.03, 5); strip(1.55, foot, 0.03, Math.max(-6, (g(i) + g(i + 1)) / 2));
    const N = F.at((st[i].x + st[i + 1].x) / 2, (st[i].z + st[i + 1].z) / 2); { N.ink(look.sleeper); const l = st[i + 1].s - st[i].s; for (let d = Math.ceil(st[i].s / ties) * ties; d < st[i + 1].s; d += ties) { const f = (d - st[i].s) / l, x = st[i].x + (st[i + 1].x - st[i].x) * f, z = st[i].z + (st[i + 1].z - st[i].z) * f, y = ys[i] + (ys[i + 1] - ys[i]) * f + 0.045, q = st[i], a: V3 = [q.lx * 1.2, 0, q.lz * 1.2], t: V3 = [q.tx * 0.14, ((ys[i + 1] - ys[i]) / l) * 0.14, q.tz * 0.14]; N.face([[x - a[0] - t[0], y - t[1], z - a[2] - t[2]], [x - a[0] + t[0], y + t[1], z - a[2] + t[2]], [x + a[0] + t[0], y + t[1], z + a[2] + t[2]], [x + a[0] - t[0], y - t[1], z + a[2] - t[2]]], 0); } }
    G.ink(look.rail); N.ink(look.rail); for (const s of [-1, 1]) { const c = (s * GAUGE) / 2 + s * 0.035, w = 0.04; strip(c + w, c + w, RAIL_TOP, 0.03, 0, N); strip(c - w, c - w, 0.03, RAIL_TOP, 0, N); strip(c - w, c + w, RAIL_TOP, RAIL_TOP); }
  }
}
const onLine = (p: ArrayLike<number>, x: number, z: number): number => { let m = Infinity; for (let i = 3; i < p.length; i += 3) { const ax = p[i - 3], az = p[i - 1], dx = p[i] - ax, dz = p[i + 2] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); m = Math.min(m, Math.hypot(ax + dx * t - x, az + dz * t - z)); } return m; };
export function buildStairs(b: TrackInput, S: BlockSurface, F: Sheets, look: LandLook) {
  const own = b.bridges.filter((d) => HUMPED.some((h) => h.name === d.name)), w = b.walk; // a landmark model brings the stairs over these
  if (w) for (let e = 0; e < w.kind.length; e++) if (w.kind[e] === Walk.Steps) { const v = w.v.subarray(w.geo[e] * 3, w.geo[e + 1] * 3), n = v.length - 3; if (!own.some((d) => onLine(d.pts, (v[0] + v[n]) / 2, (v[2] + v[n + 2]) / 2) < d.width / 2 + 0.5)) stairs(v, S, F.at(v[0] - b.cx, v[2] - b.cz), look); }
}
/** Stairs along a walking line. Treads sit at the upper end of each step, so the slope of the land never shows through. */
function stairs(p: Float32Array, S: BlockSurface, K: Pen, look: LandLook) {
  const n = p.length / 3; if (n < 2) return; const st = stations(p, S.b.cx, S.b.cz, 1e9); if (st.length < 2 || st.some((q) => S.inside(q.x, q.z) && S.lat.y(q.x, q.z) - q.y > 1)) return; // stairs under the pavement: built with the underpass the traveller takes
  const lift = (x: number, z: number) => (isRaised(S.mat(x, z)) ? LIFT : 0), Y = st.map((q) => (S.inside(q.x, q.z) && Math.abs(S.lat.y(q.x, q.z) - q.y) < 1.2 ? Math.max(q.y, S.lat.y(q.x, q.z) + lift(q.x, q.z)) : q.y)), C = [0]; for (let i = 1; i < st.length; i++) C.push(C[i - 1] + Math.abs(Y[i] - Y[i - 1]));
  const climb = C[C.length - 1], L = st[st.length - 1].s; if (climb < 0.25 || L < 0.6 || Math.max(...Y) - Math.min(...Y) < Math.max(0.25, L * 0.07) /* mapped steps on ground that hardly slopes: two loose slabs, no stairs */) return; const N = Math.max(2, Math.min(Math.round(climb / 0.17), Math.floor(L / 0.24))), W = 1.25, B: number[] = [0]; { let i = 1; for (let k = 1; k < N; k++) { const c = (climb * k) / N; while (C[i] < c) i++; const f = (c - C[i - 1]) / (C[i] - C[i - 1] || 1); B.push(st[i - 1].s + (st[i].s - st[i - 1].s) * f); } B.push(L); }
  const at = (s: number) => { let i = 1; while (i < st.length - 1 && st[i].s < s) i++; const a = st[i - 1], b = st[i], f = (s - a.s) / (b.s - a.s || 1), l = Math.hypot(b.x - a.x, b.z - a.z) || 1, tx = (b.x - a.x) / l, tz = (b.z - a.z) / l; return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, y: Y[i - 1] + (Y[i] - Y[i - 1]) * f, tx, tz }; };
  let before = at(0).y; K.ink(look.step);
  for (let k = 0; k < N; k++) {
    const a = at(B[k] + 1e-4), b = at(B[k + 1] - 1e-4), y = Math.max(at(B[k]).y, at(B[k + 1]).y) + 0.015, A: V3 = [a.x + a.tz * W, y, a.z - a.tx * W], E: V3 = [a.x - a.tz * W, y, a.z + a.tx * W], F: V3 = [b.x - b.tz * W, y, b.z + b.tx * W], H: V3 = [b.x + b.tz * W, y, b.z - b.tx * W], at0 = (v: V3, h: number): V3 => [v[0], h, v[2]];
    K.face([E, F, H, A], 10); if (y > before + 0.02) K.face([at0(A, before - 0.02), at0(E, before - 0.02), E, A], 4, 0.9); else if (y < before - 0.02) K.face([at0(E, y - 0.02), at0(A, y - 0.02), at0(A, before), at0(E, before)], 4, 0.9); before = y;
  }
  const M = Math.max(1, Math.ceil(L / 3)), rail = climb > 0.9;
  for (const side of [-1, 1]) { // cheeks and handrails follow the slope
    let q: { p: V3; tx: number; tz: number } | null = null;
    for (let i = 0; i <= M; i++) {
      const c = at(Math.min(L - 1e-3, Math.max(1e-3, (L * i) / M))), o = side * (W + 0.14), e = { p: [c.x + c.tz * o, c.y, c.z - c.tx * o] as V3, tx: c.tx, tz: c.tz }, P = (v: typeof e, j: number, h: number): V3 => [v.p[0] + v.tz * j * 0.14, v.p[1] + h, v.p[2] - v.tx * j * 0.14];
      if (q) { K.ink(look.wall); K.face([P(q, -1, 0.24), P(e, -1, 0.24), P(e, 1, 0.24), P(q, 1, 0.24)], 5); K.face([P(q, 1, 0.24), P(e, 1, 0.24), P(e, 1, -0.6), P(q, 1, -0.6)], 1); K.face([P(q, -1, -0.6), P(e, -1, -0.6), P(e, -1, 0.24), P(q, -1, 0.24)], 4); if (rail) { K.ink(look.handrail); K.beam(P(q, 0, 1.05), P(e, 0, 1.05), 0.05, 0.05, [0, 1, 0], false, false); } }
      if (rail) { K.ink(look.handrail); K.beam(P(e, 0, 0.2), P(e, 0, 1.05), 0.045, 0.045, [1, 0, 0], false, false); } q = e;
    }
  }
}
