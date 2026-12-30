/** Things that follow lines through a block: tram and railway tracks, outdoor stairs, lane wear and manholes. */
import { type BridgeDef, Mat, RoadClass, Walk, type RailDef } from '../../contracts';
import { rng } from '../../core/math';
import { BlockSurface, type BlockInput } from './block-surface';
import { decal, Dk } from './geometry';
import { isRaised, LIFT, Sx, type GroundLook } from './look';
import { Mesh, type MeshData } from './mesh';
import { Kd, Solid, stations, type V3 } from './solid';
import { HUMPED } from '../landmarks/hero/table';

export interface Lines { a: Uint32Array; kind: Uint8Array; geo: Uint32Array; v: Float32Array }
export interface DetailInput extends BlockInput { rails: RailDef[]; bridges?: BridgeDef[]; walk: Lines | null; drive: (Lines & { half: Float32Array; lanes: Uint8Array; oneway: Uint8Array }) | null }
export interface Details { ground: MeshData | null; solid: MeshData | null; decal: MeshData | null }
/** height of the rail head over the track line (tracks on ballast; street rails are flush) */
export const RAIL_TOP = 0.15;
const GAUGE = 1.435;

const onLine = (p: ArrayLike<number>, x: number, z: number): number => { let m = Infinity; for (let i = 3; i < p.length; i += 3) { const ax = p[i - 3], az = p[i - 1], dx = p[i] - ax, dz = p[i + 2] - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))); m = Math.min(m, Math.hypot(ax + dx * t - x, az + dz * t - z)); } return m; };
export function buildDetails(b: DetailInput, look: GroundLook, S = new BlockSurface(b)): Details {
  const G = new Mesh(), K = new Solid(), D = new Mesh();
  for (const r of b.rails) if (r.kind !== 'subway' || !r.bridge || r.pts.length > 5) track(r, S, G, K);
  const own = (b.bridges ?? []).filter((d) => HUMPED.some((h) => h.name === d.name)); // a landmark model brings the stairs over these
  if (b.walk) for (let e = 0; e < b.walk.kind.length; e++) if (b.walk.kind[e] === Walk.Steps) { const v = b.walk.v.subarray(b.walk.geo[e] * 3, b.walk.geo[e + 1] * 3), n = v.length - 3; if (!own.length || !own.some((d) => onLine(d.pts, (v[0] + v[n]) / 2, (v[2] + v[n + 2]) / 2) < d.width / 2 + 0.5)) stairs(v, S, G, K); }
  if (b.drive) wear(b.drive, S, D, look);
  const f = (m: Mesh) => (m.nx ? m.done() : null); return { ground: f(G), solid: f(K), decal: f(D) };
}

function track(r: RailDef, S: BlockSurface, G: Mesh, K: Solid) {
  const lat = S.lat, st = stations(r.pts, S.b.cx, S.b.cz, r.bridge ? 4 : 6); if (st.length < 2) return; const street = r.kind === 'tram', mono = r.kind === 'monorail';
  const at = (i: number) => { const q = st[i]; if (r.bridge || !S.inside(q.x, q.z, 1)) return q.y; const g = lat.y(q.x, q.z); return street || Math.abs(g - q.y) < 0.6 ? g : q.y; };
  const ys = st.map((_, i) => at(i)), P = (i: number, o: number, y: number): V3 => [st[i].x + st[i].lx * o, y, st[i].z + st[i].lz * o]; let prev: number[] | null = null;
  if (mono) { K.pen(Kd.Concrete, 0xc9c5bb); for (let i = 0; i + 1 < st.length; i++) K.beam(P(i, 0, ys[i] - 0.65), P(i + 1, 0, ys[i + 1] - 0.65), 0.85, 1.4, [0, 1, 0], i === 0 || i + 2 === st.length); return; }
  if (street) {
    // each rail: a flat strip with head and groove, following the paving across its own width
    for (const side of [-1, 1]) { let q = -1; for (let i = 0; i < st.length; i++) { const c = side * GAUGE * 0.5, y = (o: number) => (r.bridge ? ys[i] : lat.y(st[i].x + st[i].lx * o, st[i].z + st[i].lz * o)) + (r.bridge ? 0.03 : 0.012), a = P(i, c - 0.085, y(c - 0.085)), e = P(i, c + 0.085, y(c + 0.085)), k = K.vert(...a, 0, 1, 0, Kd.Rail, 0, 0, 0, st[i].s, -side * 0.085); K.vert(...e, 0, 1, 0, Kd.Rail, 0, 0, 0, st[i].s, side * 0.085); if (q >= 0) K.quad(q, k, k + 1, q + 1); q = k; } }
    return;
  }
  for (let i = 0; i < st.length; i++) {
    const y = ys[i], g = r.bridge ? y : Math.min(y, lat.y(st[i].x, st[i].z)), row: number[] = [], info = [Sx.Ballast2, 0, 0, 0] as const, bed = y + 0.03;
    const edge = (o: number, h: number, ny: number) => { const p = P(i, o, h), sl = Math.sign(o) * Math.sqrt(1 - ny * ny); return G.vert(...p, st[i].lx * sl, ny, st[i].lz * sl, ...info, st[i].s, o); }; const foot = 1.75 + Math.max(0.12, (y - g) * 1.5 + 0.12);
    row.push(edge(-foot, r.bridge ? y : g - 0.05, 0.8), edge(-1.6, bed, 0.95), edge(1.6, bed, 0.95), edge(foot, r.bridge ? y : g - 0.05, 0.8)); if (prev) for (let k = 0; k < 3; k++) G.quad(prev[k], row[k], row[k + 1], prev[k + 1]); prev = row;
  }
  K.pen(Kd.Steel, 0x6d5545); for (const side of [-1, 1]) for (let i = 0; i + 1 < st.length; i++) {
    const c = (side * GAUGE) / 2 + side * 0.035, y0 = ys[i] + 0.03, y1 = ys[i + 1] + 0.03, h = RAIL_TOP - 0.03, w = 0.036, u0 = st[i].s, u1 = st[i + 1].s, f = (o: number, a: number, e: number) => [P(i, o, y0 + a), P(i + 1, o, y1 + a), P(i, o, y0 + e), P(i + 1, o, y1 + e)] as const;
    const [la, lb, lc, ld] = f(c + w, -0.03, h), [ra, rb, rc, rd] = f(c - w, -0.03, h);
    K.q(lb, la, lc, ld, [u1, 0, u0, 0, u0, 0.12, u1, 0.12]); K.q(ra, rb, rd, rc, [u0, 0, u1, 0, u1, 0.12, u0, 0.12]); K.q(rc, rd, ld, lc, [u0, 1, u1, 1, u1, 1.07, u0, 1.07]);
  }
  if (r.kind === 'funicular') { K.pen(Kd.Cable, 0x3a3a3a); K.tube(st.map((_, i) => P(i, 0, ys[i] + 0.12)), 0.022, 5); }
}

/** Stairs along a walking line. Treads sit at the upper end of each step, so the slope of the land never shows through. */
function stairs(p: Float32Array, S: BlockSurface, G: Mesh, K: Solid) {
  const n = p.length / 3; if (n < 2) return; const st = stations(p, S.b.cx, S.b.cz, 1e9); if (st.length < 2 || st.some((q) => S.inside(q.x, q.z) && S.lat.y(q.x, q.z) - q.y > 1)) return; // stairs under the pavement: built with the underpass the traveller takes
  const lift = (x: number, z: number) => (isRaised(S.mat(x, z)) ? LIFT : 0), Y = st.map((q) => (S.inside(q.x, q.z) && Math.abs(S.lat.y(q.x, q.z) - q.y) < 1.2 ? Math.max(q.y, S.lat.y(q.x, q.z) + lift(q.x, q.z)) : q.y)), C = [0]; for (let i = 1; i < st.length; i++) C.push(C[i - 1] + Math.abs(Y[i] - Y[i - 1]));
  const climb = C[C.length - 1], L = st[st.length - 1].s; if (climb < 0.25 || L < 0.6 || Math.max(...Y) - Math.min(...Y) < Math.max(0.25, L * 0.07) /* mapped steps on ground that hardly slopes: two loose slabs, no stairs */) return; const N = Math.max(2, Math.min(Math.round(climb / 0.155), Math.floor(L / 0.24))), W = 1.25, B: number[] = [0]; { let i = 1; for (let k = 1; k < N; k++) { const c = (climb * k) / N; while (C[i] < c) i++; const f = (c - C[i - 1]) / (C[i] - C[i - 1] || 1); B.push(st[i - 1].s + (st[i].s - st[i - 1].s) * f); } B.push(L); }
  const at = (s: number) => { let i = 1; while (i < st.length - 1 && st[i].s < s) i++; const a = st[i - 1], b = st[i], f = (s - a.s) / (b.s - a.s || 1), l = Math.hypot(b.x - a.x, b.z - a.z) || 1, tx = (b.x - a.x) / l, tz = (b.z - a.z) / l; return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, y: Y[i - 1] + (Y[i] - Y[i - 1]) * f, tx, tz }; };
  const info = [Sx.Stair, 0, 0, 1], seedy = rng(Math.round(st[0].x * 7 + st[0].z * 13)); let before = at(0).y;
  for (let k = 0; k < N; k++) {
    const a = at(B[k] + 1e-4), b = at(B[k + 1] - 1e-4), y = Math.max(at(B[k]).y, at(B[k + 1]).y) + 0.015, nx = a.tz, nz = -a.tx, bx = b.tz, bz = -b.tx, tone = Math.floor(seedy() * 60), I = [info[0], tone, 0, 1], up = y > before + 0.02, dn = y < before - 0.02;
    const A = [a.x + nx * W, y, a.z + nz * W], E = [a.x - nx * W, y, a.z - nz * W], F = [b.x - bx * W, y, b.z - bz * W], H = [b.x + bx * W, y, b.z + bz * W], d = B[k + 1] - B[k];
    const rise = at(B[k + 1]).y >= at(B[k]).y; G.face([...E, ...F, ...H, ...A], I, rise ? [0, 0, 0, d, 2 * W, d, 2 * W, 0] : [0, d, 0, 0, 2 * W, 0, 2 * W, d]);
    if (up) G.face([A[0], before - 0.02, A[2], E[0], before - 0.02, E[2], ...E, ...A], [Sx.Stair, tone, 90, 0], [0, 0, 2 * W, 0, 2 * W, 0.2, 0, 0.2]);
    if (dn) G.face([E[0], y - 0.02, E[2], A[0], y - 0.02, A[2], A[0], before, A[2], E[0], before, E[2]], [Sx.Stair, tone, 90, 0], [0, 0, 2 * W, 0, 2 * W, 0.2, 0, 0.2]);
    before = y;
  }
  // cheeks and handrails follow the slope
  const M = Math.max(1, Math.ceil(L / 2)), rail = climb > 0.9;
  for (const side of [-1, 1]) {
    let q: { x: number; y: number; z: number; tx: number; tz: number } | null = null; const top: V3[] = [];
    for (let i = 0; i <= M; i++) {
      const s = (L * i) / M, c = at(Math.min(L - 1e-3, Math.max(1e-3, s))), o = side * (W + 0.14), e = { x: c.x + c.tz * o, y: c.y, z: c.z - c.tx * o, tx: c.tx, tz: c.tz };
      if (q) { const h = 0.24, y0 = q.y + h, y1 = e.y + h, hw = 0.14, P = (v: typeof e, j: number, y: number): V3 => [v.x + v.tz * j * hw, y, v.z - v.tx * j * hw], iS = [Sx.Stair, 20, 0, 0], l = L / M; G.face([...P(q, -1, y0), ...P(e, -1, y1), ...P(e, 1, y1), ...P(q, 1, y0)], iS, [s, 0, s + l, 0, s + l, 0.28, s, 0.28]); G.face([...P(e, 1, y1), ...P(e, 1, e.y - 0.6), ...P(q, 1, q.y - 0.6), ...P(q, 1, y0)], iS, [s + l, 1, s + l, 0, s, 0, s, 1]); G.face([...P(q, -1, y0), ...P(q, -1, q.y - 0.6), ...P(e, -1, e.y - 0.6), ...P(e, -1, y1)], iS, [s, 1, s, 0, s + l, 0, s + l, 1]); }
      if (rail) { top.push([e.x, e.y + 1.08, e.z]); K.pen(Kd.Paint, 0x2f3a38); K.beam([e.x, e.y + 0.2, e.z], [e.x, e.y + 1.07, e.z], 0.035, 0.035, [1, 0, 0], false); } q = e;
    }
    if (rail) { K.pen(Kd.Paint, 0x2f3a38); K.tube(top, 0.024, 6); K.tube(top.map(([x, y, z]) => [x, y - 0.42, z]), 0.014, 5); }
  }
}

/** Two dark tyre paths with an oil stripe per lane, and the odd manhole cover. */
function wear(d: NonNullable<DetailInput['drive']>, S: BlockSurface, D: Mesh, look: GroundLook) {
  void look; const sur = { lat: S.lat, lift: () => 0, mat: (x: number, z: number) => S.mat(x, z) };
  for (let e = 0; e < d.kind.length; e++) {
    const cls = d.kind[e], half = d.half[e], v = d.v.subarray(d.geo[e] * 3, d.geo[e + 1] * 3); if (half < 1.7 || v.length < 6) continue; const st = stations(v, S.b.cx, S.b.cz, 14); if (st.length < 2) continue; const n = Math.max(1, Math.round((half * 2) / 3.3)), lane = (half * 2) / n, a = cls <= RoadClass.Secondary ? 74 : cls === RoadClass.Tertiary ? 60 : 38, r = rng(Math.round(st[0].x * 31 + st[0].z * 17));
    let hole = 6 + r() * 25;
    for (let i = 0; i + 1 < st.length; i++) {
      const p = st[i], q = st[i + 1], mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2; if (!S.inside(mx, mz) || S.mat(mx, mz) !== Mat.Asphalt || Math.abs(S.lat.y(p.x, p.z) - p.y) > 0.7 || Math.abs(S.lat.y(q.x, q.z) - q.y) > 0.7) continue;
      const len = q.s - p.s, fa = Math.min(1, p.s / 6, 1), fb = 1; void fa; void fb;
      for (let k = 0; k < n; k++) {
        const o = -half + (k + 0.5) * lane, w = Math.min(1.35, lane * 0.45), L0 = [p.x + p.lx * (o + w), p.z + p.lz * (o + w), p.s, w], R0 = [p.x + p.lx * (o - w), p.z + p.lz * (o - w), p.s, -w], L1 = [q.x + q.lx * (o + w), q.z + q.lz * (o + w), q.s, w], R1 = [q.x + q.lx * (o - w), q.z + q.lz * (o - w), q.s, -w], I: [number, number, number, number] = [Dk.Wear, a, Math.min(255, (st[st.length - 1].s) * 2), 0];
        decal(D, sur, [...L0, ...L1, ...R1], I, false, 0.01); decal(D, sur, [...L0, ...R1, ...R0], I, false, 0.01);
      }
      while (hole < q.s) { if (hole >= p.s) { const f = (hole - p.s) / len, o = -half + (Math.floor(r() * n) + 0.5) * lane + (r() - 0.5) * 0.7, x = p.x + (q.x - p.x) * f + p.lx * o, z = p.z + (q.z - p.z) * f + p.lz * o, R = 0.36; if (S.mat(x, z) === Mat.Asphalt && S.mat(x + 1, z) === Mat.Asphalt && S.mat(x - 1, z) === Mat.Asphalt && S.mat(x, z + 1) === Mat.Asphalt && S.mat(x, z - 1) === Mat.Asphalt) { const I: [number, number, number, number] = [Dk.Manhole, Math.floor(r() * 255), 0, 0], c = (i: number, j: number) => [x + p.tx * i * R - p.tz * j * R, z + p.tz * i * R + p.tx * j * R, i * R, j * R]; decal(D, sur, [...c(-1, -1), ...c(1, -1), ...c(1, 1)], I, false, 0.012); decal(D, sur, [...c(-1, -1), ...c(1, 1), ...c(-1, 1)], I, false, 0.012); } } hole += 18 + r() * 45; }
    }
  }
}
