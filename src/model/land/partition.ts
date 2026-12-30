/**
 * Areas of one material as polygons with holes, and their exact subdivision along the terrain. Working on outlines instead of on
 * the incoming sliver triangles gives a third of the triangles for the same surface; every border between two areas is first drawn with
 * as few corners as the distance allows, the same ones for both neighbours, so that nothing opens between them.
 */
import earcut from 'earcut';
import { Mat } from '../../contracts';
import { isLow, isPaved, LIFT, type CellInput } from './surface';
import type { Lattice } from './lattice';

/** closed ring, 3 numbers per point: x, z, lift; clockwise from above around the area, counter-clockwise around its holes */
export type Ring = Float64Array;
export interface Region { mat: number; area: number; rings: Ring[]; /** corners of every ring, numbers for `Partition.x` */ ids: number[][] }
export interface Partition { list: Region[]; x: number[]; z: number[]; lift: Float32Array /* per vertex, for unpaved ground */ }

/** @param tol metres a border may move, @param least areas smaller than this many square metres are left out, @param soft the same for borders where only the colour changes and nobody sees a step */
export function partition(c: CellInput, tol: number, least = 0, soft = tol): Partition {
  const { v, index, range } = c.ground, nV = v.length / 2, weld = new Uint32Array(nV), map = new Map<number, number>(), X: number[] = [], Z: number[] = [];
  for (let i = 0; i < nV; i++) { const k = Math.round(v[i * 2] * 100) * 8388608 + Math.round(v[i * 2 + 1] * 100); let q = map.get(k); if (q === undefined) { q = X.length; map.set(k, q); X.push(v[i * 2]); Z.push(v[i * 2 + 1]); } weld[i] = q; }
  const nW = X.length, list: (Region & { edges: number[] })[] = [], par = new Int32Array(nW), touch = new Uint8Array(nW) /* 1 paved, 2 road */;
  const find = (a: number): number => { while (par[a] !== a) a = par[a] = par[par[a]]; return a; };
  for (let m = 0; m < Mat.Count; m++) {
    const a = range[m], b = range[m + 1]; if (a >= b) continue; const bit = isPaved(m) ? 1 : isLow(m) ? 2 : 0; for (let i = 0; i < nW; i++) par[i] = i; const ed = new Set<number>(), area = new Map<number, number>();
    for (let t = a; t < b; t += 3) {
      const p = weld[index[t]]; let q = weld[index[t + 1]], r = weld[index[t + 2]]; if (p === q || q === r || p === r) continue; const s = (X[q] - X[p]) * (Z[r] - Z[p]) - (Z[q] - Z[p]) * (X[r] - X[p]); if (s < 0) [q, r] = [r, q];
      touch[p] |= bit; touch[q] |= bit; touch[r] |= bit; par[find(q)] = find(p); par[find(r)] = find(p); const e = (i: number, j: number) => { if (!ed.delete(j * nW + i)) ed.add(i * nW + j); }; e(p, q); e(q, r); e(r, p); area.set(p, (area.get(p) ?? 0) + Math.abs(s) / 2);
    }
    const id = new Map<number, Region & { edges: number[] }>(); for (const k of ed) { const e = Math.floor(k / nW), root = find(e); let R = id.get(root); if (!R) { R = { mat: m, area: 0, edges: [], rings: [], ids: [] }; id.set(root, R); list.push(R); } R.edges.push(e, k % nW); }
    for (const [p, s] of area) { const R = id.get(find(p)); if (R) R.area += s; }
  }
  const lift = new Float32Array(nW); for (let i = 0; i < nW; i++) lift[i] = touch[i] & 1 || !(touch[i] & 2) ? LIFT : 0.03;
  const keep = corners(list, X, Z, nW, (i) => (touch[i] & 2 ? tol : soft));
  for (const R of list) {
    if (R.area < least) continue; const flat = isLow(R.mat) ? 0 : isPaved(R.mat) ? LIFT : -1, E = R.edges, from = new Map<number, number[]>(); for (let i = 0; i < E.length; i += 2) { const o = from.get(E[i]); if (o) o.push(E[i + 1]); else from.set(E[i], [E[i + 1]]); }
    // rings: at a pinch point take the sharpest turn towards the inside (right), so the ring stays simple
    for (let i = 0; i < E.length; i += 2) {
      let a = E[i]; const l0 = from.get(a); if (!l0?.length) continue; const ids = [a]; let b = l0.pop()!;
      for (let g = 0; g < E.length && b !== ids[0]; g++) {
        const l = from.get(b); if (!l?.length) break; let k = l.length - 1; if (k > 0) { const dx = X[b] - X[a], dz = Z[b] - Z[a]; let m = -9; l.forEach((q, j) => { const ex = X[q] - X[b], ez = Z[q] - Z[b], w = Math.atan2(dx * ez - dz * ex, dx * ex + dz * ez); if (w > m) { m = w; k = j; } }); }
        ids.push(b); a = b; b = l[k]; l[k] = l[l.length - 1]; l.pop();
      }
      const own = ids.filter((q) => keep[q]); if (own.length < 3) continue; const r = new Float64Array(own.length * 3); own.forEach((q, j) => { r[j * 3] = X[q]; r[j * 3 + 1] = Z[q]; r[j * 3 + 2] = flat < 0 ? lift[q] : flat; }); R.rings.push(r); R.ids.push(own);
    }
  }
  return { list: list.filter((r) => r.rings.length), x: X, z: Z, lift };
}
/** which vertices stay when every border is straightened within `tol` metres; decided per border, so both sides agree */
function corners(list: { edges: number[] }[], X: number[], Z: number[], n: number, tolAt: (i: number) => number): Uint8Array {
  const keep = new Uint8Array(n), deg = new Uint8Array(n), a = new Int32Array(n).fill(-1), b = new Int32Array(n).fill(-1), link = (i: number, j: number) => { if (a[i] === j || b[i] === j) return; if (deg[i] === 0) a[i] = j; else if (deg[i] === 1) b[i] = j; else keep[i] = 1; if (deg[i] < 9) deg[i]++; };
  for (const { edges: E } of list) for (let i = 0; i < E.length; i += 2) { link(E[i], E[i + 1]); link(E[i + 1], E[i]); } for (let i = 0; i < n; i++) if (deg[i] === 1) keep[i] = 1;
  const seen = new Uint8Array(n), far = (l: number[], i: number, j: number): [number, number] => { const x = X[l[i]], z = Z[l[i]], dx = X[l[j]] - x, dz = Z[l[j]] - z, L = Math.hypot(dx, dz); let m = 0, k = -1; for (let q = i + 1; q < j; q++) { const px = X[l[q]] - x, pz = Z[l[q]] - z, d = L > 1e-6 ? Math.abs(px * dz - pz * dx) / L : Math.hypot(px, pz); if (d > m) { m = d; k = q; } } return [m, k]; };
  const line = (l: number[]) => { const tol = tolAt(l[l.length >> 1]), S: [number, number][] = [[0, l.length - 1]]; while (S.length) { const [i, j] = S.pop()!; if (j - i < 2) continue; const [m, k] = far(l, i, j); if (m > tol) { keep[l[k]] = 1; S.push([i, k], [k, j]); } } };
  const walk = (s: number, t: number) => { const l = [s]; let p = s, q = t; while (!keep[q] && !seen[q]) { seen[q] = 1; l.push(q); const o = a[q] === p ? b[q] : a[q]; p = q; q = o; if (q < 0) break; } if (q >= 0) l.push(q); return l; };
  for (const { edges: E } of list) for (let i = 0; i < E.length; i += 2) for (const [s, t] of [[E[i], E[i + 1]], [E[i + 1], E[i]]]) if (keep[s] && deg[s] !== 2 && !keep[t] && !seen[t]) line(walk(s, t));
  // borders that close without meeting a third area: start at any corner and at the one farthest from it
  for (let i = 0; i < n; i++) if (deg[i] === 2 && !seen[i] && !keep[i]) { keep[i] = 1; const l = walk(i, a[i]), [, k] = far(l, 0, l.length - 1); if (k > 0) { keep[l[k]] = 1; line(l.slice(0, k + 1)); line(l.slice(k)); } }
  return keep;
}

/** splits an area (all rings together) along a*x + b*z + c = 0 into its positive and negative side */
export function split(rings: Ring[], a: number, b: number, c: number): [Ring[], Ring[]] {
  const pos: Ring[] = [], neg: Ring[] = []; let cut: { r: Ring; s: Float64Array }[] | null = null;
  for (const r of rings) { const n = r.length / 3, s = new Float64Array(n); let p = 0; for (let i = 0; i < n; i++) if ((s[i] = a * r[i * 3] + b * r[i * 3 + 1] + c) >= 0) p++; if (p === n) pos.push(r); else if (!p) neg.push(r); else (cut ??= []).push({ r, s }); }
  if (!cut) return [pos, neg];
  interface X { t: number; enter: boolean; p: [number, number, number]; out: number; inn: number }
  const X: X[] = [], P: number[][] = [], N: number[][] = []; // chains on both sides; a crossing ends one and starts the other
  for (const { r, s } of cut) {
    const n = s.length; let i0 = 0; while (!(s[(i0 + n - 1) % n] < 0 && s[i0] >= 0)) i0++; let cur: number[] = [], prev = -1; const first = X.length;
    for (let k = 0; k <= n; k++) {
      const i = (i0 + k) % n, h = (i + n - 1) % n;
      if (s[h] >= 0 !== s[i] >= 0) {
        const f = s[h] / (s[h] - s[i]), p: [number, number, number] = [r[h * 3] + (r[i * 3] - r[h * 3]) * f, r[h * 3 + 1] + (r[i * 3 + 1] - r[h * 3 + 1]) * f, r[h * 3 + 2] + (r[i * 3 + 2] - r[h * 3 + 2]) * f], enter = s[i] >= 0;
        if (k) { cur.push(...p); const L = enter ? N : P; L.push(cur); prev = L.length - 1; }
        if (k === n) { X[first].out = prev; break; }
        X.push({ t: -b * p[0] + a * p[1], enter, p, out: prev, inn: -1 }); cur = [...p]; X[X.length - 1].inn = enter ? P.length : N.length;
      }
      cur.push(r[i * 3], r[i * 3 + 1], r[i * 3 + 2]);
    }
  }
  // along the cut the area lies between every other pair of crossings: link each chain end to the start across that gap
  const o = X.map((_, i) => i).sort((i, j) => X[i].t - X[j].t), mate = new Int32Array(X.length).fill(-1); let ok = X.length % 2 === 0;
  for (let i = 0; i + 1 < o.length; i += 2) { if (X[o[i]].enter === X[o[i + 1]].enter) { ok = false; break; } mate[o[i]] = o[i + 1]; mate[o[i + 1]] = o[i]; }
  const join = (L: number[][], enter: boolean, out: Ring[]) => {
    if (!ok) { for (const l of L) out.push(Float64Array.from(l)); return; }
    const endsAt = new Int32Array(L.length).fill(-1), used = new Uint8Array(L.length); X.forEach((x, i) => { if (x.enter !== enter) endsAt[x.out] = i; });
    for (let i = 0; i < L.length; i++) { if (used[i]) continue; const r: number[] = []; let k = i; for (let g = 0; g <= L.length && !used[k]; g++) { used[k] = 1; for (const q of L[k]) r.push(q); k = X[mate[endsAt[k]]].inn; } if (r.length >= 9) out.push(Float64Array.from(r)); }
  };
  join(P, true, pos); join(N, false, neg); return [pos, neg];
}
const area2 = (r: Ring) => { let s = 0; for (let i = 0, j = r.length - 3; i < r.length; j = i, i += 3) s += r[j] * r[i + 1] - r[i] * r[j + 1]; return s; };
const inside = (r: Ring, x: number, z: number) => { let h = false; for (let i = 0, j = r.length - 3; i < r.length; j = i, i += 3) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) h = !h; return h; };

/** Emits up-facing triangles of the area, cut so that each lies on the terrain within `tol`. `vert` returns the id of a surface vertex. `skip`: 1 = nothing in these squares of the terrain, 2 = look closer, 0 = all of it. */
export function drape(rings: Ring[], lat: Lattice, vert: (x: number, z: number, lift: number) => number, tri: (a: number, b: number, c: number) => void, tol: number, skip?: (i0: number, i1: number, j0: number, j1: number) => number) {
  const { h, nx, sx, sz, ox, oz } = lat;
  const one = (outer: Ring, holes: Ring[]) => {
    const data: number[] = [], hi: number[] = [], id: number[] = []; const put = (r: Ring) => { for (let i = 0; i < r.length; i += 3) { data.push(r[i], r[i + 1]); id.push(vert(r[i], r[i + 1], r[i + 2])); } };
    if (!holes.length && outer.length === 9) { const a = vert(outer[0], outer[1], outer[2]), b = vert(outer[3], outer[4], outer[5]), c = vert(outer[6], outer[7], outer[8]); tri(a, c, b); return; }
    put(outer); for (const q of holes) { hi.push(data.length / 2); put(q); } const t = earcut(data, hi.length ? hi : undefined, 2);
    for (let i = 0; i < t.length; i += 3) { const a = t[i] * 2, b = t[i + 1] * 2, c = t[i + 2] * 2, s = (data[b] - data[a]) * (data[c + 1] - data[a + 1]) - (data[b + 1] - data[a + 1]) * (data[c] - data[a]); if (Math.abs(s) < 1e-5) continue; if (s > 0) tri(id[t[i]], id[t[i + 2]], id[t[i + 1]]); else tri(id[t[i]], id[t[i + 1]], id[t[i + 2]]); }
  };
  const emit = (R: Ring[]) => {
    const out: Ring[] = [], hole: Ring[] = []; for (const r of R) { const s = area2(r); if (s > 2e-4) out.push(r); else if (s < -2e-4) hole.push(r); }
    if (out.length === 1) return one(out[0], hole); if (!out.length) return; const own: Ring[][] = out.map(() => []);
    for (const q of hole) { const x = (q[0] + q[3]) / 2, z = (q[1] + q[4]) / 2; let b = -1, ba = Infinity; out.forEach((r, i) => { const s = area2(r); if (s < ba && inside(r, x, z)) { b = i; ba = s; } }); if (b >= 0) own[b].push(q); } out.forEach((r, i) => one(r, own[i]));
  };
  const flat = (i0: number, i1: number, j0: number, j1: number) => { const a = h[j0 * nx + i0], u = (h[j0 * nx + i1] - a) / (i1 - i0), v = (h[j1 * nx + i0] - a) / (j1 - j0); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (Math.abs(h[j * nx + i] - a - u * (i - i0) - v * (j - j0)) > tol) return false; return true; };
  const rec = (R: Ring[], i0: number, i1: number, j0: number, j1: number) => {
    if (!R.length) return; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const r of R) for (let i = 0; i < r.length; i += 3) { if (r[i] < x0) x0 = r[i]; if (r[i] > x1) x1 = r[i]; if (r[i + 1] < z0) z0 = r[i + 1]; if (r[i + 1] > z1) z1 = r[i + 1]; }
    const e = 1e-5; i0 = Math.max(i0, Math.min(i1 - 1, Math.floor((x0 - ox) / sx + e))); i1 = Math.min(i1, Math.max(i0 + 1, Math.ceil((x1 - ox) / sx - e))); j0 = Math.max(j0, Math.min(j1 - 1, Math.floor((z0 - oz) / sz + e))); j1 = Math.min(j1, Math.max(j0 + 1, Math.ceil((z1 - oz) / sz - e)));
    const k = skip ? skip(i0, i1, j0, j1) : 0; if (k === 1) return; if (k === 0 && flat(i0, i1, j0, j1)) return emit(R);
    if (i1 - i0 === 1 && j1 - j0 === 1) { const [p, n] = split(R, 1 / sx, -1 / sz, -(ox + i0 * sx) / sx + (oz + j0 * sz) / sz); if (p.length) emit(p); if (n.length) emit(n); return; }
    if (i1 - i0 >= j1 - j0) { const m = (i0 + i1) >> 1, [p, n] = split(R, 1, 0, -(ox + m * sx)); rec(n, i0, m, j0, j1); rec(p, m, i1, j0, j1); } else { const m = (j0 + j1) >> 1, [p, n] = split(R, 0, 1, -(oz + m * sz)); rec(n, i0, i1, j0, m); rec(p, i0, i1, m, j1); }
  };
  rec(rings, 0, nx - 1, 0, lat.nz - 1);
}
