/**
 * Near ground of one cell: the material partition draped on the terrain, raised pavements with kerb stones and dropped kerbs,
 * quay walls and banks, plus one decal mesh with paint and contact shadows. Coordinates are relative to the cell centre.
 */
import { GRID, Mark, Mat, type CellData } from '../../contracts';
import { hash2 } from '../../core/math';
import { chains, fillTri, Lattice, Mesh, mitres, type Chain, type MeshData } from './mesh';
import { CrossStyle, isPaved, isRaised, LIFT, Sx, type GroundLook } from './look';
import { drape, partition, split, type Region, type Ring } from './partition';

/** What the worker needs of a cell (a structural subset of CellData, cheap to clone). */
export type CellInput = Pick<CellData, 'cx' | 'cz' | 'w' | 'd' | 'height' | 'ground' | 'water' | 'curb' | 'shore' | 'marks' | 'markKind' | 'crossings'> & { buildings: Pick<CellData['buildings'], 'n' | 'ring' | 'ringV' | 'v' | 'edge'> };
export const cellInput = (c: CellData): CellInput => ({ cx: c.cx, cz: c.cz, w: c.w, d: c.d, height: c.height, ground: c.ground, water: c.water, curb: c.curb, shore: c.shore, marks: c.marks, markKind: c.markKind, crossings: c.crossings, buildings: { n: c.buildings.n, ring: c.buildings.ring, ringV: c.buildings.ringV, v: c.buildings.v, edge: c.buildings.edge } });

/** decal kinds, first info byte */
export const enum Dk { Contact, Dash, Line, Double, Stop, Bus, Zebra, Ladder, Lines, Broken, Studs, Tactile, Pitch, Wear, Manhole }
export const NONE = 255;
export const lattice = (c: Pick<CellInput, 'height' | 'w' | 'd'>) => new Lattice(c.height, GRID + 1, GRID + 1, c.w, c.d);

/** material id per pixel, 255 = no land */
export function rasterCell(c: CellInput, N: number): Uint8Array {
  const o = new Uint8Array(N * N).fill(NONE), { v, index, range } = c.ground;
  for (let m = 0; m < Mat.Count; m++) for (let i = range[m]; i < range[m + 1]; i += 3) { const a = index[i] * 2, b = index[i + 1] * 2, e = index[i + 2] * 2; fillTri(o, N, c.w, c.d, -c.w / 2, -c.d / 2, v[a], v[a + 1], v[b], v[b + 1], v[e], v[e + 1], m); }
  return o;
}
export class Surface {
  readonly lat: Lattice; readonly ras: Uint8Array; readonly N: number; ramps: Ramp[] = [];
  constructor(readonly c: CellInput, N = 512) { this.lat = lattice(c); this.N = N; this.ras = rasterCell(c, N); }
  mat(x: number, z: number): number { const i = Math.floor(((x + this.c.w / 2) / this.c.w) * this.N), j = Math.floor(((z + this.c.d / 2) / this.c.d) * this.N); return i < 0 || j < 0 || i >= this.N || j >= this.N ? NONE : this.ras[j * this.N + i]; }
  /** height of the raised level above the terrain, lower at dropped kerbs */
  lift(x: number, z: number): number { let l = LIFT; for (const r of this.ramps) { const q = r.lift(x, z); if (q < l) l = q; } return l; }
}
/** A dropped kerb: the pavement falls to 2 cm over the width of a crossing. */
export class Ramp {
  readonly u0: number; readonly u1: number; readonly v1: number; readonly lines: [number, number, number][]; readonly R: number;
  /** t = kerb direction, pavement on its right side */
  constructor(readonly x: number, readonly z: number, readonly tx: number, readonly tz: number, half: number, readonly low = 0.02, flare = 0.9, depth = 1.3) {
    this.u0 = half; this.u1 = half + flare; this.v1 = depth; this.R = Math.hypot(this.u1, depth) + 0.5;
    const L = (px: number, pz: number, dx: number, dz: number): [number, number, number] => [dz, -dx, -(dz * px - dx * pz)], at = (u: number, v: number): [number, number] => [x + tx * u - tz * v, z + tz * u + tx * v], T: [number, number] = [tx, tz], N: [number, number] = [-tz, tx];
    const dg = (s: number): [number, number, number] => { const a = at(s * half, 0), b = at(s * (half + flare), depth), l = Math.hypot(b[0] - a[0], b[1] - a[1]); return L(a[0], a[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l); };
    this.lines = [L(...at(0, depth), ...T), L(...at(half, 0), ...N), L(...at(-half, 0), ...N), L(...at(half + flare, 0), ...N), L(...at(-half - flare, 0), ...N), dg(1), dg(-1)];
  }
  lift(px: number, pz: number): number {
    const dx = px - this.x, dz = pz - this.z, u = Math.abs(dx * this.tx + dz * this.tz), v = -dx * this.tz + dz * this.tx; if (u > this.u1 || v > this.v1 || v < -1.5) return LIFT;
    const k = Math.max(0, (u - this.u0) / (this.u1 - this.u0), v / this.v1); return this.low + (LIFT - this.low) * Math.min(1, k);
  }
}

// ---------------------------------------------------------------------------------------
export type ShoreKind = 'wall' | 'bank' | 'beach';
export interface ShoreRun { chain: Chain; kind: ShoreKind; mat: number; top: number[]; water: number[]; out: number[] /* metres the land reaches out over the water polygon */ }
const NATURAL = new Set<number>([Mat.Grass, Mat.Wood, Mat.Farmland, Mat.Dirt, Mat.Rock, Mat.Snow, Mat.Pitch, Mat.Cemetery]);
/** Land/water edge as runs of one construction type. Shared by the ground (walls, banks) and the water (foam line). */
export function shoreRuns(c: CellInput, s: Surface): ShoreRun[] {
  if (!c.shore.length) return [];
  let built = 0; const B = c.buildings; for (let i = 0; i < B.n; i++) { const r = B.ring[i], a = B.ringV[r], b = B.ringV[r + 1]; let q = 0; for (let k = a, p = b - 1; k < b; p = k++) q += B.v[p * 2] * B.v[k * 2 + 1] - B.v[k * 2] * B.v[p * 2 + 1]; built += Math.abs(q) / 2; }
  const urban = built / (c.w * c.d) > 0.045, W = c.water.v, near = (x: number, z: number) => { let b = 1e9, y = NaN; for (let i = 0; i < W.length; i += 3) { const d = (W[i] - x) ** 2 + (W[i + 2] - z) ** 2; if (d < b) { b = d; y = W[i + 1]; } } return b < 900 ? y : NaN; };
  const n = c.shore.length / 4, kind = new Uint8Array(n), mat = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const x0 = c.shore[i * 4], z0 = c.shore[i * 4 + 1], x1 = c.shore[i * 4 + 2], z1 = c.shore[i * 4 + 3], l = Math.hypot(x1 - x0, z1 - z0) || 1, rx = -(z1 - z0) / l, rz = (x1 - x0) / l; let m = NONE;
    for (const d of [0.9, 1.8, 3.2]) { m = s.mat((x0 + x1) / 2 + rx * d, (z0 + z1) / 2 + rz * d); if (m !== NONE) break; }
    if (m === NONE) m = Mat.Base; mat[i] = m; kind[i] = m === Mat.Sand ? 2 : NATURAL.has(m) && !(urban && m !== Mat.Rock) ? 1 : 0;
  }
  const o: ShoreRun[] = [];
  for (let k = 0; k < 3; k++) {
    const ids: number[] = []; for (let i = 0; i < n; i++) if (kind[i] === k) ids.push(i); if (!ids.length) continue;
    const seg = new Float32Array(ids.length * 4); ids.forEach((id, i) => seg.set(c.shore.subarray(id * 4, id * 4 + 4), i * 4));
    for (const ch of chains(seg)) {
      const top: number[] = [], water: number[] = [], out: number[] = [], m = mat[ids[ch.seg[0]]];
      for (let i = 0; i < ch.pts.length; i += 2) { const x = ch.pts[i], z = ch.pts[i + 1], t = s.lat.y(x, z); let w = near(x, z); if (!(w < t - 0.05)) w = t - 0.6; top.push(t); water.push(w); const dr = t - w; out.push(k === 0 ? 0 : k === 1 ? Math.min(7, dr * 1.35) : Math.min(16, dr * 7)); }
      o.push({ chain: ch, kind: (['wall', 'bank', 'beach'] as const)[k], mat: m, top, water, out });
    }
  }
  return o;
}

export interface CellGround { ground: MeshData; decal: MeshData }

export function buildCell(c: CellInput, look: GroundLook): CellGround {
  const S = new Surface(c), lat = S.lat, G = new Mesh(), D = new Mesh(), nrm = [0, 1, 0], P = partition(c);
  const curb = chains(c.curb);
  S.ramps = findRamps(c, S);

  // --- partition ------------------------------------------------------------------------
  let seen = new Map<number, number>(), reg = P.list[0]; const hw = c.w / 2 + 2, hd = c.d / 2 + 2, tri = (a: number, b: number, e: number) => { if (a !== b && b !== e && a !== e) G.tri(a, b, e); };
  const put = (x: number, z: number, lift: number) => { const k = Math.round((x + hw) * 512) * 1048576 + Math.round((z + hd) * 512); let q = seen.get(k); if (q === undefined) { lat.normal(x, z, nrm); q = G.vert(x, lat.y(x, z) + (lift > 0 ? Math.min(lift, S.lift(x, z)) : 0), z, nrm[0], nrm[1], nrm[2], reg.mat, reg.seed, Math.min(255, Math.sqrt(reg.area) * 2), 0, reg.angle, 99); seen.set(k, q); } return q; };
  for (reg of P.list) {
    seen = new Map(); let parts: Ring[][] = [reg.rings];
    if (isRaised(reg.mat) && S.ramps.length) {
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const r of reg.rings) for (let i = 0; i < r.length; i += 3) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); }
      for (const r of S.ramps) {
        if (x0 > r.x + r.R || x1 < r.x - r.R || z0 > r.z + r.R || z1 < r.z - r.R) continue;
        // first cut the neighbourhood free, so that the crease lines do not run through the whole area
        const next: Ring[][] = []; for (const q of parts) { let inn = q; for (const [a, b, e] of [[1, 0, r.R - r.x], [-1, 0, r.R + r.x], [0, 1, r.R - r.z], [0, -1, r.R + r.z]]) { const [p, n] = split(inn, a, b, e); if (n.length) next.push(n); inn = p; if (!inn.length) break; } let L = inn.length ? [inn] : []; for (const [a, b, e] of r.lines) L = L.flatMap((g) => split(g, a, b, e).filter((h) => h.length)); next.push(...L); } parts = next;
      }
    }
    for (const q of parts) drape(q, lat, put, tri);
  }
  // --- vertical faces where a raised area meets something lower without a kerb ------------
  for (const r of P.list) {
    if (!isRaised(r.mat)) continue; const paved = isPaved(r.mat);
    for (let i = 0; i < r.edges.length; i += 2) {
      const a = r.edges[i], b = r.edges[i + 1], x0 = P.x[a], z0 = P.z[a], x1 = P.x[b], z1 = P.z[b], l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.05) continue;
      const nx = (z1 - z0) / l, nz = -(x1 - x0) / l; let low = false;
      for (const [f, s] of [[0.5, 0.9], [0.15, 0.9], [0.85, 0.9]]) { const m = S.mat(x0 + (x1 - x0) * f + nx * s, z0 + (z1 - z0) * f + nz * s); if (m !== NONE && !isRaised(m)) low = true; }
      if (!low) continue; const t = lat.crossings(x0, z0, x1, z1); let p = -1, q = -1;
      for (const f of t) { const x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f, y = lat.y(x, z), h = Math.min(S.lift(x, z), paved ? LIFT : P.lift[a] + (P.lift[b] - P.lift[a]) * f), e = G.vert(x, y + h, z, nx * 0.7, 0.7, nz * 0.7, Sx.Skirt, r.mat, 0, 0, l * f, h), g = G.vert(x, y - 0.12, z, nx, 0, nz, Sx.Skirt, r.mat, 0, 0, l * f, -0.12); if (p >= 0) G.quad(p, e, g, q); p = e; q = g; }
    }
  }
  kerbs(G, D, curb, S, look);
  shores(G, S, shoreRuns(c, S), look);
  underlay(G, c, S);
  // --- decals ---------------------------------------------------------------------------
  walls(D, c, S);
  paint(D, c, S, look);
  for (const r of P.list) if (r.mat === Mat.Pitch && !r.border) pitch(D, S, r, P.x, P.z);
  return { ground: G.done(), decal: D.done() };
}

function findRamps(c: CellInput, S: Surface): Ramp[] {
  const o: Ramp[] = [], C = c.curb, X = c.crossings;
  for (let i = 0; i < X.length; i += 6) {
    const dx = Math.sin(X[i + 2]), dz = -Math.cos(X[i + 2]), L = X[i + 3];
    for (const e of [-1, 1]) {
      const px = X[i] + dx * e * L * 0.5, pz = X[i + 1] + dz * e * L * 0.5; let bd = 2.6, bx = 0, bz = 0, tx = 0, tz = 0;
      for (let k = 0; k < C.length; k += 4) {
        const ax = C[k], az = C[k + 1], ex = C[k + 2] - ax, ez = C[k + 3] - az, l = Math.hypot(ex, ez); if (l < 0.05) continue; const t = Math.min(1, Math.max(0, ((px - ax) * ex + (pz - az) * ez) / (l * l))), qx = ax + ex * t, qz = az + ez * t, d = Math.hypot(qx - px, qz - pz);
        if (d < bd && (-ez * dx + ex * dz) * e > 0.3 * l) { bd = d; bx = qx; bz = qz; tx = ex / l; tz = ez / l; }
      }
      if (bd < 2.6 && !o.some((r) => Math.hypot(r.x - bx, r.z - bz) < 1.2)) o.push(new Ramp(bx, bz, tx, tz, Math.min(3, X[i + 4] / 2)));
    }
  }
  void S; return o;
}

/** Kerb stones: front face, bevel, top. The chain has the road on its left. */
function kerbs(G: Mesh, D: Mesh, list: Chain[], S: Surface, look: GroundLook) {
  const lat = S.lat, W = look.kerbW, B = 0.025, C2 = W + 0.38, bord = look.border;
  for (const ch of list) {
    const M = mitres(ch, 1.6), p = ch.pts; let acc = 0; const n0 = p.length / 2;
    for (let i = 0; i + 1 < n0; i++) {
      const x0 = p[i * 2], z0 = p[i * 2 + 1], x1 = p[i * 2 + 2], z1 = p[i * 2 + 3], l = Math.hypot(x1 - x0, z1 - z0), lx = (z1 - z0) / l, lz = -(x1 - x0) / l; if (l < 1e-3) continue;
      let t = lat.crossings(x0, z0, x1, z1); const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
      for (const r of S.ramps) if (Math.hypot(r.x - mx, r.z - mz) < l / 2 + r.R) { const ux = (x1 - x0) / l, uz = (z1 - z0) / l, a = (r.x - x0) * ux + (r.z - z0) * uz; for (const u of [-r.u1, -r.u0, r.u0, r.u1]) { const f = (a + u) / l; if (f > 0.002 && f < 0.998) t.push(f); } for (let f = 0.7 / l; f < 1 && l < 200; f += 0.7 / l) if (Math.abs(f * l - a) < r.R) t.push(f); }
      t = t.sort((a, b) => a - b); const s0 = Math.abs(M.turn[i]) < 0.55, s1 = Math.abs(M.turn[i + 1]) < 0.55; let q = -1, dq = -1;
      for (const f of t) {
        const x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f, k = 1 - f, ox = M.x[i] * k + M.x[i + 1] * f, oz = M.z[i] * k + M.z[i + 1] * f, y = lat.y(x, z), h = S.lift(x, z) + 0.004, u = acc + l * f;
        let nx = (s0 ? M.x[i] : lx) * k + (s1 ? M.x[i + 1] : lx) * f, nz = (s0 ? M.z[i] : lz) * k + (s1 ? M.z[i + 1] : lz) * f; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl; const b = Math.min(B, h * 0.45);
        const yi = lat.y(x - ox * W, z - oz * W), r = G.vert(x, y - 0.06, z, nx, 0, nz, Sx.Kerb, 0, 0, 0, u, -0.06);
        G.vert(x, y + h - b, z, nx, 0, nz, Sx.Kerb, 0, 0, 0, u, h - b);
        G.vert(x, y + h - b, z, nx * 0.6, 0.8, nz * 0.6, Sx.Kerb, 0, 1, 0, u, h - b); G.vert(x - ox * b, y + h, z - oz * b, nx * 0.35, 0.937, nz * 0.35, Sx.Kerb, 0, 1, 0, u, h);
        G.vert(x - ox * b, y + h, z - oz * b, 0, 1, 0, Sx.Kerb, 0, 2, 0, u, h); G.vert(x - ox * W, yi + h, z - oz * W, 0, 1, 0, Sx.Kerb, 0, 2, 0, u, h + W);
        if (bord) { const cx = x - ox * C2, cz = z - oz * C2; G.vert(x - ox * W, yi + h - 0.002, z - oz * W, 0, 1, 0, Sx.Kerb, 0, 3, 0, u, 0); G.vert(cx, lat.y(cx, cz) + S.lift(cx, cz) + 0.002, cz, 0, 1, 0, Sx.Kerb, 0, 3, 0, u, C2 - W); }
        if (q >= 0) for (const j of bord ? [0, 2, 4, 6] : [0, 2, 4]) G.quad(q + j, q + j + 1, r + j + 1, r + j);
        // gutter shadow on the carriageway, faint line behind the stone
        const e = D.vert(x, y + 0.012, z, 0, 1, 0, Dk.Contact, 105, 0, 0, u, 0); D.vert(x + ox * 0.34, lat.y(x + ox * 0.34, z + oz * 0.34) + 0.012, z + oz * 0.34, 0, 1, 0, Dk.Contact, 105, 0, 0, u, 1);
        if (dq >= 0) D.quad(dq, e, e + 1, dq + 1); q = r; dq = e;
      }
      acc += l;
    }
  }
}

function shores(G: Mesh, S: Surface, list: ShoreRun[], look: GroundLook) {
  void look; const lat = S.lat;
  for (const r of list) {
    const M = mitres(r.chain, r.kind === 'wall' ? 1.6 : 1.15), p = r.chain.pts, n = p.length / 2, lift = isRaised(r.mat) ? LIFT : 0; let acc = 0;
    for (let i = 0; i + 1 < n; i++) {
      const x0 = p[i * 2], z0 = p[i * 2 + 1], x1 = p[i * 2 + 2], z1 = p[i * 2 + 3], l = Math.hypot(x1 - x0, z1 - z0), lx = (z1 - z0) / l, lz = -(x1 - x0) / l; if (l < 1e-3) continue;
      const t = lat.crossings(x0, z0, x1, z1); let q = -1; const s0 = Math.abs(M.turn[i]) < 0.5, s1 = Math.abs(M.turn[i + 1]) < 0.5;
      for (const f of t) {
        const k = 1 - f, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f, ox = M.x[i] * k + M.x[i + 1] * f, oz = M.z[i] * k + M.z[i + 1] * f, y = lat.y(x, z) + lift, w = r.water[i] * k + r.water[i + 1] * f, u = acc + l * f, out = r.out[i] * k + r.out[i + 1] * f;
        let nx = (s0 ? M.x[i] : lx) * k + (s1 ? M.x[i + 1] : lx) * f, nz = (s0 ? M.z[i] : lz) * k + (s1 ? M.z[i + 1] : lz) * f; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl; let c0: number, rows: number;
        if (r.kind === 'wall') {
          const P = (o: number, yy: number, a: number, b: number, part: number) => G.vert(x + ox * o, yy, z + oz * o, nx * a, b, nz * a, Sx.Wall, part, 0, 0, u, yy - w), cp = Math.min(0.26, Math.max(0.05, (y - w) * 0.4));
          c0 = P(-0.42, y + 0.012, 0, 1, 1); P(0.05, y + 0.012, 0, 1, 1); P(0.05, y + 0.012, 0.6, 0.8, 1); P(0.07, y - 0.02, 0.8, 0.6, 1); P(0.07, y - 0.02, 1, 0, 1); P(0.07, y - cp, 1, 0, 1); P(0.07, y - cp, 0, -1, 1); P(0, y - cp, 0, -1, 1); P(0, y - cp, 1, 0.05, 0); P(0.14, Math.min(w, y - cp) - 1.3, 1, 0.05, 0); rows = 5;
          if (q >= 0) for (let j = 0; j < rows; j++) G.quad(q + j * 2, c0 + j * 2, c0 + j * 2 + 1, q + j * 2 + 1);
        } else {
          const beach = r.kind === 'beach', id = beach ? Mat.Sand : Sx.Bank, sl = (y - w) / Math.max(0.5, out), nn = Math.hypot(1, sl), a = sl / nn, b = 1 / nn, jag = beach ? 0 : (hash2(Math.round((x + S.c.cx) * 2), Math.round((z + S.c.cz) * 2)) - 0.5) * 0.5;
          const P = (g: number, yy: number, m = id) => G.vert(x + ox * g, yy, z + oz * g, nx * a, b, nz * a, m, 0, 0, 0, beach ? 0 : u, yy - w);
          c0 = P(-0.3, y + 0.006); P(out * 0.45 * (1 + jag * 0.3), y - (y - w) * (beach ? 0.45 : 0.38 + jag * 0.2)); P(out * 0.45 * (1 + jag * 0.3), y - (y - w) * (beach ? 0.45 : 0.38 + jag * 0.2)); P(out, w); P(out, w); P(out + 1.6, w - 1.1); rows = 3;
          if (q >= 0) for (let j = 0; j < rows; j++) G.quad(q + j * 2, c0 + j * 2, c0 + j * 2 + 1, q + j * 2 + 1);
        }
        q = c0;
      }
      acc += l;
    }
  }
}
/** Coarse terrain sheet just below the surface: hides hairline cracks between differently cut neighbours. */
function underlay(G: Mesh, c: CellInput, S: Surface) {
  const n = GRID + 1, id = new Int32Array(n * n).fill(-1), nr = [0, 1, 0];
  const at = (i: number, j: number) => { const k = j * n + i; if (id[k] < 0) { const x = -c.w / 2 + i * S.lat.sx, z = -c.d / 2 + j * S.lat.sz; S.lat.normal(x, z, nr); id[k] = G.vert(x, c.height[k] - 0.05, z, nr[0], nr[1], nr[2], Sx.Under, 0, 0, 0, 0, 0); } return id[k]; };
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    let dry = true; for (let b = 0; b <= 4 && dry; b++) for (let a = 0; a <= 4; a++) if (S.mat(-c.w / 2 + (i + a / 4) * S.lat.sx * 0.9999 + 0.01, -c.d / 2 + (j + b / 4) * S.lat.sz * 0.9999 + 0.01) === NONE) { dry = false; break; }
    if (dry) { const p = at(i, j), q = at(i + 1, j), r = at(i + 1, j + 1), s = at(i, j + 1); G.tri(p, r, q); G.tri(p, s, r); }
  }
}

// --- decals ----------------------------------------------------------------------------
/** what a decal lies on */
export interface DecalBase { readonly lat: Lattice; mat(x: number, z: number): number; lift(x: number, z: number): number }
/** drapes a triangle with linear uv onto the surface */
export function decal(D: Mesh, S: DecalBase, P: number[] /* x,z,u,v x3 */, info: [number, number, number, number], lift: boolean | 'auto', off = 0.014) {
  const [ax, az, au, av, bx, bz, bu, bv, cx, cz, cu, cv] = P, det = (bx - ax) * (cz - az) - (bz - az) * (cx - ax); if (Math.abs(det) < 1e-5) return; const nr = [0, 1, 0];
  const up = lift === 'auto' ? isRaised(S.mat((ax + bx + cx) / 3, (az + bz + cz) / 3)) : lift;
  S.lat.cut([ax, az, bx, bz, cx, cz], 3, (p, n) => {
    const v0 = D.nv; for (let i = 0; i < n; i++) { const x = p[i * 2], z = p[i * 2 + 1], s = ((x - ax) * (cz - az) - (z - az) * (cx - ax)) / det, t = ((bx - ax) * (z - az) - (bz - az) * (x - ax)) / det; S.lat.normal(x, z, nr); D.vert(x, S.lat.y(x, z) + off + (up ? S.lift(x, z) : 0), z, nr[0], nr[1], nr[2], ...info, au + (bu - au) * s + (cu - au) * t, av + (bv - av) * s + (cv - av) * t); }
    for (let i = 2; i < n; i++) if (det > 0) D.tri(v0, v0 + i, v0 + i - 1); else D.tri(v0, v0 + i - 1, v0 + i);
  });
}
function rect(D: Mesh, S: Surface, x: number, z: number, dx: number, dz: number, len: number, half: number, info: [number, number, number, number], lift: boolean | 'auto', u0 = 0, off?: number) {
  const rx = -dz * half, rz = dx * half, ex = dx * len, ez = dz * len, u1 = u0 + len;
  decal(D, S, [x + rx, z + rz, u0, half, x - rx, z - rz, u0, -half, x - rx + ex, z - rz + ez, u1, -half], info, lift, off); decal(D, S, [x + rx, z + rz, u0, half, x - rx + ex, z - rz + ez, u1, -half, x + rx + ex, z + rz + ez, u1, half], info, lift, off);
}
/** soft dark line where houses meet the ground */
function walls(D: Mesh, c: CellInput, S: Surface) {
  const B = c.buildings, W = 0.55;
  for (let b = 0; b < B.n; b++) for (let r = B.ring[b]; r < B.ring[b + 1]; r++) {
    const a = B.ringV[r], e = B.ringV[r + 1];
    for (let i = a; i < e; i++) {
      if (B.edge[i] & 2) continue; const j = i + 1 < e ? i + 1 : a, x0 = B.v[i * 2], z0 = B.v[i * 2 + 1], x1 = B.v[j * 2], z1 = B.v[j * 2 + 1], l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.3) continue;
      const nx = ((z1 - z0) / l) * W, nz = (-(x1 - x0) / l) * W, m = S.mat((x0 + x1) / 2 + nx, (z0 + z1) / 2 + nz); if (m === NONE || (m === Mat.Base && !(B.edge[i] & 1))) continue; const up = isRaised(m), q: [number, number, number, number] = [Dk.Contact, 120, 0, 0];
      decal(D, S, [x0, z0, 0, 0, x0 + nx, z0 + nz, 0, 1, x1 + nx, z1 + nz, l, 1], q, up); decal(D, S, [x0, z0, 0, 0, x1 + nx, z1 + nz, l, 1, x1, z1, l, 0], q, up);
    }
  }
}
function paint(D: Mesh, c: CellInput, S: Surface, look: GroundLook) {
  const n = c.marks.length / 4;
  for (const k of [Mark.Dashed, Mark.Solid, Mark.DoubleSolid, Mark.StopLine, Mark.BusBox, Mark.EdgeSolid]) {
    const ids: number[] = []; for (let i = 0; i < n; i++) if (c.markKind[i] === k) ids.push(i); if (!ids.length) continue;
    const seg = new Float32Array(ids.length * 4); ids.forEach((id, i) => seg.set(c.marks.subarray(id * 4, id * 4 + 4), i * 4));
    const kind = [Dk.Dash, Dk.Line, Dk.Double, Dk.Stop, Dk.Bus, Dk.Line][k], half = [look.markW / 2, look.markW / 2, look.markW * 1.5, 0.2, 1.35, look.markW / 2][k] + (k === Mark.StopLine || k === Mark.BusBox ? 0 : 0.03), yellow = look.yellow && (k === Mark.Solid || k === Mark.DoubleSolid) ? 1 : 0;
    for (const ch of chains(seg, 0.05)) {
      const M = mitres(ch, 1.5), p = ch.pts; let acc = 0, L = 0; for (let i = 2; i < p.length; i += 2) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      const info: [number, number, number, number] = [kind, yellow, Math.min(255, L * 2), k === Mark.EdgeSolid ? 1 : 0];
      for (let i = 0; i + 1 < p.length / 2; i++) {
        const x0 = p[i * 2], z0 = p[i * 2 + 1], x1 = p[i * 2 + 2], z1 = p[i * 2 + 3], l = Math.hypot(x1 - x0, z1 - z0); if (l < 1e-3) continue; const a = i, b = i + 1, h = half;
        const L0 = [x0 + M.x[a] * h, z0 + M.z[a] * h, acc, -h], R0 = [x0 - M.x[a] * h, z0 - M.z[a] * h, acc, h], L1 = [x1 + M.x[b] * h, z1 + M.z[b] * h, acc + l, -h], R1 = [x1 - M.x[b] * h, z1 - M.z[b] * h, acc + l, h];
        decal(D, S, [...L0, ...L1, ...R1], info, false); decal(D, S, [...L0, ...R1, ...R0], info, false); acc += l;
      }
    }
  }
  const X = c.crossings, style = [Dk.Zebra, Dk.Ladder, Dk.Lines, Dk.Broken, Dk.Studs];
  for (let i = 0; i < X.length; i += 6) {
    const dx = Math.sin(X[i + 2]), dz = -Math.cos(X[i + 2]), L = X[i + 3], cs = X[i + 5] === 1 ? look.signal : look.zebra, half = X[i + 4] / 2 + (cs === CrossStyle.Zebra ? 0 : 0.15);
    rect(D, S, X[i] - dx * L * 0.5, X[i + 1] - dz * L * 0.5, dx, dz, L, half, [style[cs], 0, Math.min(255, L * 8), Math.min(255, half * 40)], 'auto');
  }
  if (look.tactile !== null) for (const r of S.ramps) rect(D, S, r.x - r.tx * r.u0 - r.tz * 0.34 - r.tz * 0.3, r.z - r.tz * r.u0 + r.tx * 0.34 + r.tx * 0.3, r.tx, r.tz, r.u0 * 2, 0.3, [Dk.Tactile, 0, 0, 0], true);
}
/** playing field lines when the pitch is a plausible rectangle */
function pitch(D: Mesh, S: Surface, r: Region, X: number[], Z: number[]) {
  const c = Math.cos(r.angle), s = Math.sin(r.angle); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (const i of r.edges) { const u = X[i] * c + Z[i] * s, v = -X[i] * s + Z[i] * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  let L = u1 - u0, W = v1 - v0, dx = c, dz = s; if (r.area < L * W * 0.88) return; if (W > L) { [L, W] = [W, L]; dx = -s; dz = c; }
  const big = L > 70 && L < 125 && W > 42 && W < 90, small = !big && L > 14 && L < 48 && W > 7 && W < 30; if (!big && !small) return;
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2, mx = um * c - vm * s, mz = um * s + vm * c, inset = big ? 1.6 : 0.7, hl = L / 2 - inset, hw = W / 2 - inset, t = big ? 0.06 : 0.03, I: [number, number, number, number] = [Dk.Pitch, 0, 0, 0], px = -dz, pz = dx;
  const line = (a: number, b: number, e: number, f: number) => { const x0 = mx + dx * a + px * b, z0 = mz + dz * a + pz * b, x1 = mx + dx * e + px * f, z1 = mz + dz * e + pz * f, l = Math.hypot(x1 - x0, z1 - z0); rect(D, S, x0 - ((x1 - x0) / l) * t, z0 - ((z1 - z0) / l) * t, (x1 - x0) / l, (z1 - z0) / l, l + 2 * t, t, I, 'auto'); };
  const box = (a: number, b: number, w: number, q = false) => { line(a, -w, b, -w); line(b, -w, b, w); line(b, w, a, w); if (q) line(a, w, a, -w); }, ring = (a: number, b: number, R: number, t0 = 0, t1 = Math.PI * 2, n = 40) => { for (let i = 0; i < n; i++) { const p = t0 + ((t1 - t0) * i) / n, q = t0 + ((t1 - t0) * (i + 1)) / n; line(a + Math.cos(p) * R, b + Math.sin(p) * R, a + Math.cos(q) * R, b + Math.sin(q) * R); } };
  box(-hl, hl, hw, true); line(0, -hw, 0, hw);
  if (big) { ring(0, 0, 9.15); for (const e of [-1, 1]) { box(e * hl, e * (hl - 16.5), Math.min(20.15, hw - 3)); box(e * hl, e * (hl - 5.5), 9.16); ring(e * (hl - 11), 0, 9.15, e < 0 ? -0.92 : Math.PI - 0.92, e < 0 ? 0.92 : Math.PI + 0.92, 12); } }
  else if (L > 22 && L < 40 && W > 12) { if (L / W > 1.9) { box(-6.4, 6.4, hw * 0.75); line(-6.4, 0, 6.4, 0); } else { ring(0, 0, 1.8, 0, Math.PI * 2, 24); for (const e of [-1, 1]) { box(e * hl, e * (hl - 5.8), 2.45); ring(e * (hl - 5.8), 0, 1.8, e < 0 ? -Math.PI / 2 : Math.PI / 2, e < 0 ? Math.PI / 2 : (3 * Math.PI) / 2, 12); } } }
}
