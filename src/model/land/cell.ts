/**
 * Streets and open land of one cell as an architect's model: every material one plain colour laid on the terrain, pavements a crisp step
 * above the road with a pencil line, quay walls and banks, road marks as thin slips of paper. Coordinates are relative to the cell centre.
 */
import { GRID, Mark, Mat } from '../../contracts';
import { chains, mitres } from './lattice';
import type { LandLook } from './palette';
import { drape, partition, type Partition, type Region } from './partition';
import { Pen, type LandMesh } from './pen';
import { isLow, isPaved, isRaised, LIFT, NONE, shoreRuns, Surface, type CellInput } from './surface';

export interface CellGround { ground: LandMesh; marks: LandMesh | null }
/** Farther off a cell is a sheet of paper in its main colour with the streets, parks and squares glued on. Tolerance of outlines and of the land in metres, how high the pieces lie, smallest piece in square metres. */
const PAPER = [{ line: 0, land: 0, lift: 0, least: 0 }, { line: 0.45, land: 0.12, lift: 0.26, least: 14 }, { line: 1.4, land: 0.5, lift: 0.9, least: 120 }];
/** what looks the same from there */
const LIKE: Record<number, number>[] = [{}, { [Mat.Sidewalk]: Mat.Base, [Mat.Quay]: Mat.Base, [Mat.Playground]: Mat.Base, [Mat.TramBed]: Mat.Asphalt, [Mat.Ballast]: Mat.TramBed, [Mat.Pitch]: Mat.Grass, [Mat.Cemetery]: Mat.Grass }, { [Mat.Sidewalk]: Mat.Base, [Mat.Quay]: Mat.Base, [Mat.Playground]: Mat.Base, [Mat.Plaza]: Mat.Base, [Mat.Cobble]: Mat.Base, [Mat.TramBed]: Mat.Asphalt, [Mat.Ballast]: Mat.Asphalt, [Mat.Pitch]: Mat.Grass, [Mat.Cemetery]: Mat.Grass }];

/** @param level 0 = everything, 1 and 2 = plainer */
export function buildCell(c: CellInput, look: LandLook, level: number): CellGround {
  if (!c.ground.index.length) return { ground: new Pen().done(), marks: null }; if (level) return { ground: buildPaper(c, look, level), marks: null };
  const S = new Surface(c, 512), G = new Pen(), P = partition(c, 0.1, 0.5, 0.4), put = pin(G, S, 0); let mat = -1;
  const cut = rugged(c) ? facets(G, S, 0) : put; for (const r of P.list) { if (r.mat !== mat) { mat = r.mat; put.fresh(); G.ink(look.col[mat], look.print[mat]); } const f = OPEN.has(mat) ? cut : put; drape(r.rings, S.lat, f.at, f.tri, 0.02); }
  hem(G, S, P, look); steps(G, S, P, look); shores(G, S, look, 0); under(G, S, look, 0.1); const M = new Pen(); marks(M, S, look); for (const r of P.list) if (r.mat === Mat.Pitch) pitch(M, S, r, look); return { ground: G.done(), marks: M.nx ? M.done() : null };
}
/** corners on the land, each one once; `up` = metres over the ground instead of the step of the material */
function pin(G: Pen, S: Surface, up: number) {
  const hw = S.c.w / 2 + 2, hd = S.c.d / 2 + 2, n = [0, 1, 0]; let seen = new Map<number, number>();
  return { fresh() { seen = new Map(); }, at: (x: number, z: number, lift: number) => { const k = Math.round((x + hw) * 512) * 1048576 + Math.round((z + hd) * 512); let q = seen.get(k); if (q === undefined) { S.lat.normal(x, z, n); q = G.vert(x, S.lat.y(x, z) + (up || lift), z, n[0], n[1], n[2]); seen.set(k, q); } return q; }, tri: (a: number, b: number, e: number) => { if (a !== b && b !== e && a !== e) G.tri(a, b, e); } };
}
/** open land on hills is cut from cardboard like the hills beyond (far.ts): every piece is flat */
const OPEN = new Set<number>([Mat.Grass, Mat.Wood, Mat.Dirt, Mat.Rock, Mat.Farmland, Mat.Snow, Mat.Sand]), rugged = (c: CellInput) => { let lo = 1e9, hi = -1e9; for (const h of c.height) { if (h < lo) lo = h; if (h > hi) hi = h; } return hi - lo > 30; };
function facets(G: Pen, S: Surface, up: number) {
  let P: number[] = []; return { fresh() { P = []; }, at: (x: number, z: number, lift: number) => P.push(x, S.lat.y(x, z) + (up || lift), z) / 3 - 1, tri: (a: number, b: number, e: number) => {
    const [i, j, k] = [a * 3, b * 3, e * 3], ux = P[j] - P[i], uy = P[j + 1] - P[i + 1], uz = P[j + 2] - P[i + 2], vx = P[k] - P[i], vy = P[k + 1] - P[i + 1], vz = P[k + 2] - P[i + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z); if (l < 1e-4) return;
    const q = G.vert(P[i], P[i + 1], P[i + 2], x / l, y / l, z / l); G.vert(P[j], P[j + 1], P[j + 2], x / l, y / l, z / l); G.vert(P[k], P[k + 1], P[k + 2], x / l, y / l, z / l); G.tri(q, q + 1, q + 2);
  } };
}
function buildPaper(c: CellInput, look: LandLook, level: number): LandMesh {
  // the colour that covers most of the cell is the sheet
  const o = PAPER[level], { v, index, range } = c.ground, size = new Float64Array(Mat.Count), to = (m: number) => LIKE[level][m] ?? m; for (let m = 0; m < Mat.Count; m++) for (let i = range[m]; i < range[m + 1]; i += 3) { const a = index[i] * 2, b = index[i + 1] * 2, e = index[i + 2] * 2; size[to(m)] += Math.abs((v[b] - v[a]) * (v[e + 1] - v[a + 1]) - (v[b + 1] - v[a + 1]) * (v[e] - v[a])); }
  let main = Mat.Base as number; for (let m = 0; m < Mat.Count; m++) if (!isLow(m) && size[m] > size[main] * (main === Mat.Base ? 1.5 : 1)) main = m;
  const I: number[] = [], R = [0]; for (let k = 0; k < Mat.Count; k++) { for (let m = 0; m < Mat.Count; m++) if (to(m) === k) for (let i = range[m]; i < range[m + 1]; i++) I.push(index[i]); R.push(I.length); }
  const S = new Surface(c, 256), G = new Pen(), P = partition({ ...c, ground: { v, index: Uint32Array.from(I), range: Uint32Array.from(R) } }, o.line, o.least), rough = rugged(c), flat = (rough && OPEN.has(main) ? facets : pin)(G, S, LIFT), smooth = pin(G, S, o.lift), cut = rough ? facets(G, S, o.lift) : smooth, wet = sheet(G, S, look.col[main], rough && OPEN.has(main) ? o.land * 2.5 : o.land, true, LIFT, rough && OPEN.has(main), look.print[main]);
  let mat = -1; for (const r of P.list) { if (r.mat !== mat) { mat = r.mat; flat.fresh(); smooth.fresh(); cut.fresh(); G.ink(look.col[mat], look.print[mat]); } const f = OPEN.has(mat) ? cut : smooth; if (r.mat !== main) drape(r.rings, S.lat, f.at, f.tri, o.land); else if (wet.any) drape(r.rings, S.lat, flat.at, flat.tri, o.land, wet.skip); }
  if (wet.any) hem(G, S, P, look, main); shores(G, S, look, level * 0.5); return G.done();
}
/** The border of the cell hangs down a little: nothing opens to a neighbour that is cut differently, or to the sea in front of a quay. */
function hem(G: Pen, S: Surface, P: Partition, look: LandLook, only = -1) {
  const hx = S.c.w / 2 - 0.03, hz = S.c.d / 2 - 0.03; for (const r of P.list) if (only < 0 || r.mat === only) { G.ink(look.col[r.mat], look.print[r.mat]); for (const q of r.rings) for (let i = 0, j = q.length - 3; i < q.length; j = i, i += 3) {
    const x0 = q[j], z0 = q[j + 1], x1 = q[i], z1 = q[i + 1]; if (!((Math.abs(x0) > hx && Math.abs(x1) > hx && x0 * x1 > 0) || (Math.abs(z0) > hz && Math.abs(z1) > hz && z0 * z1 > 0)) || Math.hypot(x1 - x0, z1 - z0) < 0.1) continue;
    let p = -1; for (const f of S.lat.crossings(x0, z0, x1, z1, 0.05)) { const x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f, y = S.lat.y(x, z) + (only < 0 ? q[j + 2] + (q[i + 2] - q[j + 2]) * f : LIFT), v = G.vert(x, y - 3, z, 0, 1, 0); G.vert(x, y, z, 0, 1, 0); if (p >= 0) G.quad(p, p + 1, v + 1, v); p = v; }
  } }
}
/** nothing but heights yet: one plain sheet */
export function buildSheet(height: Float32Array, w: number, d: number, look: LandLook): CellGround {
  const S = new Surface({ w, d, height, ground: { v: new Float32Array(), index: new Uint32Array(), range: new Uint32Array(Mat.Count + 1) } } as unknown as CellInput, 1), G = new Pen(); S.ras.fill(0); sheet(G, S, look.col[Mat.Base], 0.12, true, LIFT, false, look.print[Mat.Base]); return { ground: G.done(), marks: null };
}
/** One colour over all squares of the terrain without water, as few triangles as the land allows, with a hem along the border of the cell. */
function sheet(G: Pen, S: Surface, color: number, tol: number, hem: boolean, up = LIFT, facet = false, print = 0) {
  const n = GRID + 1, { w, d, height: h } = S.c, sx = S.lat.sx, sz = S.lat.sz, dry = new Uint8Array(GRID * GRID), ids = new Int32Array(n * n).fill(-1), nn = [0, 1, 0]; G.ink(color, print); let any = false;
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { let ok = true; for (let b = 0; b <= 4 && ok; b++) for (let a = 0; a <= 4; a++) if (S.mat(-w / 2 + (i + a / 4) * sx * 0.9999 + 0.01, -d / 2 + (j + b / 4) * sz * 0.9999 + 0.01) === NONE) { ok = false; break; } dry[j * GRID + i] = ok ? 1 : 0; if (!ok) any = true; }
  const at = (i: number, j: number) => { const k = j * n + i; if (ids[k] < 0) { const x = -w / 2 + i * sx, z = -d / 2 + j * sz; if (hem) S.lat.normal(x, z, nn); ids[k] = G.vert(x, h[k] + up, z, nn[0], nn[1], nn[2]); } return ids[k]; }, low = (i: number, j: number) => G.vert(-w / 2 + i * sx, h[j * n + i] - 1.5, -d / 2 + j * sz, 0, 1, 0);
  const share = (i: number, j: number, s: number) => { let k = 0; for (let b = j; b < j + s; b++) for (let a = i; a < i + s; a++) k += dry[b * GRID + a]; return k / (s * s); };
  const rec = (i: number, j: number, s: number) => {
    const part = share(i, j, s); if (!part) return; let all = part === 1; if (all && s > 1) { const o = h[j * n + i], u = (h[j * n + i + s] - o) / s, v = (h[(j + s) * n + i] - o) / s; for (let b = 0; b <= s && all; b++) for (let a = 0; a <= s; a++) if (Math.abs(h[(j + b) * n + i + a] - o - u * a - v * b) > tol) { all = false; break; } }
    if (!all) { const t = s === 3 ? 1 : s / 2; for (let b = 0; b < s; b += t) for (let a = 0; a < s; a += t) rec(i + a, j + b, t); return; }
    const p = at(i, j), q = at(i + s, j), r = at(i + s, j + s), t = at(i, j + s); if (facet) { const V = (a: number, b: number): [number, number, number] => [-w / 2 + a * sx, h[b * n + a] + up, -d / 2 + b * sz]; G.face([V(i, j), V(i + s, j + s), V(i + s, j)], 0); G.face([V(i, j), V(i, j + s), V(i + s, j + s)], 0); } else { G.tri(p, r, q); G.tri(p, t, r); } if (!hem) return; const down = (a: number, b: number, i0: number, j0: number, i1: number, j1: number) => { const x = low(i0, j0), y = low(i1, j1); G.quad(a, b, y, x); };
    if (!j) down(p, q, i, j, i + s, j); if (j + s === GRID) down(r, t, i + s, j + s, i, j + s); if (!i) down(t, p, i, j + s, i, j); if (i + s === GRID) down(q, r, i + s, j, i + s, j + s);
  };
  rec(0, 0, GRID); return { any, skip: (i0: number, i1: number, j0: number, j1: number) => { let k = 0; for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) k += dry[j * GRID + i]; return k === (i1 - i0) * (j1 - j0) ? 1 : k ? 2 : 0; } };
}

/** The step from everything raised down to the road, kerb stones along pavements. It stands on the borders of the areas themselves, so it always closes. */
function steps(G: Pen, S: Surface, P: Partition, look: LandLook) {
  const n = P.x.length, own = new Map<number, number>(), lat = S.lat, hx = S.c.w / 2 - 0.03, hz = S.c.d / 2 - 0.03, W = 0.2, { x: X, z: Z } = P;
  P.list.forEach((r) => { for (const q of r.ids) for (let i = 0; i < q.length; i++) own.set(q[i] * n + q[(i + 1) % q.length], r.mat); });
  for (const r of P.list) if (isRaised(r.mat)) for (const q of r.ids) {
    const m = q.length, paved = isPaved(r.mat), low = q.map((a, i) => {
      const b = q[(i + 1) % m], o = own.get(b * n + a); if (o !== undefined) return isLow(o); if ((Math.abs(X[a]) > hx && Math.abs(X[b]) > hx && X[a] * X[b] > 0) || (Math.abs(Z[a]) > hz && Math.abs(Z[b]) > hz && Z[a] * Z[b] > 0)) return false;
      const l = Math.hypot(X[b] - X[a], Z[b] - Z[a]) || 1, k = S.mat((X[a] + X[b]) / 2 + ((Z[b] - Z[a]) / l) * 0.9, (Z[a] + Z[b]) / 2 - ((X[b] - X[a]) / l) * 0.9); return k !== NONE && isLow(k);
    }); if (!low.some((v) => v)) continue;
    const nx = q.map((a, i) => { const b = q[(i + 1) % m]; return (Z[b] - Z[a]) / (Math.hypot(X[b] - X[a], Z[b] - Z[a]) || 1); }), nz = q.map((a, i) => { const b = q[(i + 1) % m]; return -(X[b] - X[a]) / (Math.hypot(X[b] - X[a], Z[b] - Z[a]) || 1); });
    const side = (i: number): [number, number] => { const h = (i + m - 1) % m; if (!low[h] || !low[i]) { const k = low[i] ? i : h; return [nx[k], nz[k]]; } const x = nx[h] + nx[i], z = nz[h] + nz[i], l = Math.hypot(x, z); if (l < 0.2) return [nx[i], nz[i]]; const k = Math.min(1.5, 1 / Math.max(0.1, (x * nx[i] + z * nz[i]) / l)) / l; return [x * k, z * k]; };
    G.ink(paved ? look.kerb : look.col[r.mat], paved ? 0 : look.print[r.mat]);
    for (let i = 0; i < m; i++) {
      if (!low[i]) continue; const a = q[i], b = q[(i + 1) % m], x0 = X[a], z0 = Z[a], x1 = X[b], z1 = Z[b]; if (Math.hypot(x1 - x0, z1 - z0) < 0.04) continue; const A = side(i), B = side((i + 1) % m); let p = -1;
      for (const f of lat.crossings(x0, z0, x1, z1, 0.025)) {
        const x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f, y = lat.y(x, z), h = paved ? LIFT : P.lift[a] + (P.lift[b] - P.lift[a]) * f, v = G.nv; G.vert(x, y - 0.03, z, nx[i], 0, nz[i], h, 99, 99, 99, 0.86); G.vert(x, y + h, z, nx[i], 0, nz[i], paved ? 0 : 99, 99, 99, 99, 0.94);
        if (paved) { const ix = x - (A[0] * (1 - f) + B[0] * f) * W, iz = z - (A[1] * (1 - f) + B[1] * f) * W; G.vert(x, y + h + 0.002, z, 0, 1, 0, 0); G.vert(ix, lat.y(ix, iz) + h + 0.004, iz, 0, 1, 0, W); }
        if (p >= 0) { G.quad(p, p + 1, v + 1, v); if (paved) G.quad(p + 2, p + 3, v + 3, v + 2); } p = v;
      }
    }
  }
}
function shores(G: Pen, S: Surface, look: LandLook, plain: number) {
  const lat = S.lat;
  for (const r of shoreRuns(S.c, S)) {
    const M = mitres(r.chain, r.kind === 'wall' ? 1.6 : 1.15), p = r.chain.pts, n = p.length / 2, lift = plain ? LIFT / 2 : isRaised(r.mat) ? LIFT : 0; const ids = plain ? thin(p, plain) : Array.from({ length: n }, (_, i) => i);
    for (let g = 0; g + 1 < ids.length; g++) {
      const i = ids[g], j = ids[g + 1], x0 = p[i * 2], z0 = p[i * 2 + 1], x1 = p[j * 2], z1 = p[j * 2 + 1], l = Math.hypot(x1 - x0, z1 - z0), lx = (z1 - z0) / l, lz = -(x1 - x0) / l; if (l < 1e-3) continue;
      let q = -1; const s0 = !plain && Math.abs(M.turn[i]) < 0.35, s1 = !plain && Math.abs(M.turn[j]) < 0.35;
      for (const f of lat.crossings(x0, z0, x1, z1, plain ? 0.2 : 0.02)) {
        const k = 1 - f, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f, ox = M.x[i] * k + M.x[j] * f, oz = M.z[i] * k + M.z[j] * f, y = lat.y(x, z) + lift, w = r.water[i] * k + r.water[j] * f, out = r.out[i] * k + r.out[j] * f, v = G.nv;
        let nx = (s0 ? M.x[i] : lx) * k + (s1 ? M.x[j] : lx) * f, nz = (s0 ? M.z[i] : lz) * k + (s1 ? M.z[j] : lz) * f; const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
        if (r.kind === 'wall') {
          G.ink(look.kerb); G.vert(x - ox * 0.42, y + 0.014, z - oz * 0.42, 0, 1, 0, 0.47); G.vert(x + ox * 0.05, y + 0.014, z + oz * 0.05, 0, 1, 0, 0); G.ink(look.wall); G.vert(x + ox * 0.05, y + 0.014, z + oz * 0.05, nx, 0, nz, 0); G.vert(x + ox * 0.1, w - 1.3, z + oz * 0.1, nx, 0.05, nz, y - w + 1.3, 99, 99, 99, 0.82);
          if (q >= 0) { G.quad(q, v, v + 1, q + 1); G.quad(q + 2, v + 2, v + 3, q + 3); }
        } else {
          const beach = r.kind === 'beach', sl = (y - w) / Math.max(0.5, out), nn = Math.hypot(1, sl), a = sl / nn, b = 1 / nn; G.ink(beach ? look.col[Mat.Sand] : look.bank);
          G.vert(x - ox * 0.3, y + 0.006, z - oz * 0.3, nx * a, b, nz * a); G.vert(x + ox * out, w, z + oz * out, nx * a, b, nz * a); G.vert(x + ox * (out + 1.6), w - 1.1, z + oz * (out + 1.6), nx * a, b, nz * a); if (q >= 0) { G.quad(q, v, v + 1, q + 1); G.quad(q + 1, v + 1, v + 2, q + 2); }
        }
        q = v;
      }
    }
  }
}
/** corners of a polyline that matter at a distance */
function thin(p: number[], tol: number): number[] {
  const n = p.length / 2, keep = new Uint8Array(n), S: [number, number][] = [[0, n - 1]]; keep[0] = keep[n - 1] = 1; if (Math.hypot(p[0] - p[n * 2 - 2], p[1] - p[n * 2 - 1]) < 0.01 && n > 4) { const h = n >> 1; keep[h] = 1; S[0] = [0, h]; S.push([h, n - 1]); }
  while (S.length) { const [i, j] = S.pop()!; let m = tol, k = -1; const x = p[i * 2], z = p[i * 2 + 1], dx = p[j * 2] - x, dz = p[j * 2 + 1] - z, L = Math.hypot(dx, dz) || 1; for (let q = i + 1; q < j; q++) { const d = Math.abs((p[q * 2] - x) * dz - (p[q * 2 + 1] - z) * dx) / L; if (d > m) { m = d; k = q; } } if (k > 0) { keep[k] = 1; S.push([i, k], [k, j]); } }
  return Array.from({ length: n }, (_, i) => i).filter((i) => keep[i]);
}
/** Coarse sheet just below the surface: hides hairline cracks between differently cut neighbours. */
const under = (G: Pen, S: Surface, look: LandLook, deep: number) => { sheet(G, S, look.under, deep * 0.6, false, -deep); };

// --- what is painted on the road -----------------------------------------------------------
const UP = 0.016;
/** a slip of paper from (x0,z0) to (x1,z1); long ones follow the land */
export function slip(M: Pen, lat: { y(x: number, z: number): number }, x0: number, z0: number, x1: number, z1: number, half: number, up = UP) {
  const l = Math.hypot(x1 - x0, z1 - z0); if (l < 0.02) return; const ox = ((z1 - z0) / l) * half, oz = (-(x1 - x0) / l) * half, k = Math.max(1, Math.ceil(l / 7)); let p = -1;
  for (let i = 0; i <= k; i++) { const x = x0 + ((x1 - x0) * i) / k, z = z0 + ((z1 - z0) * i) / k, v = M.vert(x + ox, lat.y(x + ox, z + oz) + up, z + oz, 0, 1, 0); M.vert(x - ox, lat.y(x - ox, z - oz) + up, z - oz, 0, 1, 0); if (p >= 0) M.quad(p, p + 1, v + 1, v); p = v; }
}
function marks(M: Pen, S: Surface, look: LandLook) {
  const c = S.c, n = c.marks.length / 4, lat = S.lat, W = 0.075;
  for (const k of [Mark.Dashed, Mark.Solid, Mark.DoubleSolid, Mark.StopLine, Mark.BusBox, Mark.EdgeSolid]) {
    const ids: number[] = []; for (let i = 0; i < n; i++) if (c.markKind[i] === k) ids.push(i); if (!ids.length) continue; const seg = new Float32Array(ids.length * 4); ids.forEach((id, i) => seg.set(c.marks.subarray(id * 4, id * 4 + 4), i * 4)); M.ink(k <= Mark.DoubleSolid ? look.line : look.mark);
    for (const ch of chains(seg, 0.05)) {
      const p = ch.pts, [on, off] = look.dash; let acc = 0;
      for (let i = 2; i < p.length; i += 2) {
        const x0 = p[i - 2], z0 = p[i - 1], dx = p[i] - x0, dz = p[i + 1] - z0, l = Math.hypot(dx, dz); if (l < 1e-3) continue; const ux = dx / l, uz = dz / l;
        if (k === Mark.Dashed) for (let s = Math.floor(acc / (on + off)) * (on + off); s < acc + l; s += on + off) { const a = Math.max(0, s - acc), b = Math.min(l, s + on - acc); if (b - a > 0.05) slip(M, lat, x0 + ux * a, z0 + uz * a, x0 + ux * b, z0 + uz * b, W); }
        else if (k === Mark.DoubleSolid) for (const s of [-0.16, 0.16]) slip(M, lat, x0 + uz * s, z0 - ux * s, p[i] + uz * s, p[i + 1] - ux * s, W); else if (k === Mark.BusBox) { for (const s of [-1.3, 1.3]) slip(M, lat, x0 + uz * s, z0 - ux * s, p[i] + uz * s, p[i + 1] - ux * s, 0.06); for (const [x, z] of [[x0, z0], [p[i], p[i + 1]]]) slip(M, lat, x - uz * 1.3, z + ux * 1.3, x + uz * 1.3, z - ux * 1.3, 0.06); }
        else slip(M, lat, x0, z0, p[i], p[i + 1], k === Mark.StopLine ? 0.2 : W); acc += l;
      }
    }
  }
  M.ink(look.mark); const X = c.crossings, flat = { y: (x: number, z: number) => lat.y(x, z) + (isRaised(S.mat(x, z)) ? LIFT : 0) };
  for (const i of single(X)) {
    const dx = Math.sin(X[i + 2]), dz = -Math.cos(X[i + 2]), L = X[i + 3], h = X[i + 4] / 2, x = X[i] - dx * L * 0.5, z = X[i + 1] - dz * L * 0.5;
    if (look.lines[X[i + 5] === 1 ? 1 : 0]) for (const s of [-h, h]) slip(M, flat, x - dz * s, z + dx * s, x + dx * L - dz * s, z + dz * L + dx * s, 0.12); // two lines
    else { const m = Math.max(2, Math.round(L / 1.05)), w = L / m; for (let k = 0; k < m; k++) { const s = (k + 0.5) * w; slip(M, flat, x + dx * s + dz * h, z + dz * s - dx * h, x + dx * s - dz * h, z + dz * s + dx * h, w * 0.24); } }
  }
}
/** Crossings without their doubles: where two ways cross a street on the same few metres, one set of stripes is painted, the longer one. @returns where each starts in `x` */
export function single(x: ArrayLike<number>): number[] {
  const all: number[] = [], o: number[] = []; for (let i = 0; i < x.length; i += 6) all.push(i); all.sort((a, b) => x[b + 3] - x[a + 3]);
  for (const i of all) if (!o.some((j) => { const s = Math.sin(x[j + 2]), c = -Math.cos(x[j + 2]), dx = x[i] - x[j], dz = x[i + 1] - x[j + 1]; return Math.abs(Math.cos(x[i + 2] - x[j + 2])) > 0.75 && Math.abs(dx * c - dz * s) < (x[i + 4] + x[j + 4]) / 2 && Math.abs(dx * s + dz * c) < (x[i + 3] + x[j + 3]) / 2 - 0.5; })) o.push(i);
  return o;
}
/** lines of a playing field when the pitch is a plausible rectangle */
function pitch(M: Pen, S: Surface, r: Region, look: LandLook) {
  const q = r.rings.reduce((a, b) => (b.length > a.length ? b : a)); let len = 0, ang = 0; for (let i = 0, j = q.length - 3; i < q.length; j = i, i += 3) { const l = Math.hypot(q[i] - q[j], q[i + 1] - q[j + 1]); if (l > len) { len = l; ang = Math.atan2(q[i + 1] - q[j + 1], q[i] - q[j]); } }
  const c = Math.cos(ang), s = Math.sin(ang); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9; for (let i = 0; i < q.length; i += 3) { const u = q[i] * c + q[i + 1] * s, v = -q[i] * s + q[i + 1] * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
  let L = u1 - u0, W = v1 - v0, dx = c, dz = s; if (r.area < L * W * 0.88) return; if (W > L) { [L, W] = [W, L]; dx = -s; dz = c; } const big = L > 70 && L < 125 && W > 42 && W < 90, small = !big && L > 14 && L < 48 && W > 7 && W < 30; if (!big && !small) return; M.ink(look.mark);
  const um = (u0 + u1) / 2, vm = (v0 + v1) / 2, mx = um * c - vm * s, mz = um * s + vm * c, e = big ? 1.6 : 0.7, hl = L / 2 - e, hw = W / 2 - e, t = big ? 0.09 : 0.05, lat = { y: (x: number, z: number) => S.lat.y(x, z) + LIFT }, line = (a: number, b: number, f: number, g: number) => slip(M, lat, mx + dx * a - dz * b, mz + dz * a + dx * b, mx + dx * f - dz * g, mz + dz * f + dx * g, t);
  const box = (a: number, b: number, w: number) => { line(a, -w, b, -w); line(b, -w, b, w); line(b, w, a, w); }, ring = (R: number, n: number) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2; line(Math.cos(a) * R, Math.sin(a) * R, Math.cos(b) * R, Math.sin(b) * R); } };
  box(-hl, hl, hw); line(-hl, -hw, -hl, hw); line(0, -hw, 0, hw); if (big) { ring(9.15, 24); for (const k of [-1, 1]) { box(k * hl, k * (hl - 16.5), Math.min(20.15, hw - 3)); box(k * hl, k * (hl - 5.5), 9.16); } } else if (L > 22 && W > 12) ring(1.8, 14);
}
