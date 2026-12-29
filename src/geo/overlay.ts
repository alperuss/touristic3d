/**
 * Planar overlay of many polygon layers in ONE pass: all rings go into a single arrangement (snap rounding after Hobby, so it
 * is exact on the integer grid), every face learns which layers cover it, a rule turns that into a label, and equal
 * neighbours are dissolved. The result is a true partition: neighbours share their vertices, nothing overlaps, nothing is
 * missing - which a chain of pairwise booleans can neither guarantee nor do in time for a whole block.
 *
 * Coordinates are integers (|v| < 2^20). x grows east, z south; a ring with positive `area2` is clockwise seen from above and has
 * its inside on the RIGHT of the walking direction.
 */
import earcut from 'earcut';

const hyp = (x: number, z: number) => Math.sqrt(x * x + z * z);
const SHIFT = 10, HALF = 0.5; // grid cells of 1024 units

class IntBuf {
  a: Int32Array; n = 0;
  constructor(cap = 1024) { this.a = new Int32Array(cap); }
  push4(p: number, q: number, r: number, s: number) { if (this.n + 4 > this.a.length) this.grow(); const a = this.a, n = this.n; a[n] = p; a[n + 1] = q; a[n + 2] = r; a[n + 3] = s; this.n = n + 4; }
  push(v: number) { if (this.n >= this.a.length) this.grow(); this.a[this.n++] = v; }
  private grow() { const b = new Int32Array(this.a.length * 2); b.set(this.a); this.a = b; }
}

/** hash of integer points -> dense ids */
class PointIds {
  x: Int32Array; z: Int32Array; n = 0; private t: Int32Array; private m: number;
  constructor(cap: number) { let s = 1024; while (s < cap * 2) s *= 2; this.t = new Int32Array(s).fill(-1); this.m = s - 1; this.x = new Int32Array(cap + 16); this.z = new Int32Array(cap + 16); }
  /** points close to each other share a stretch of the table: most lookups stay in the processor cache */
  private slot(x: number, z: number) { let h = Math.imul(x >> 8, 73856093) ^ Math.imul(z >> 8, 19349663); h ^= h >>> 15; return ((h << 5) + (Math.imul(x, 5) ^ Math.imul(z, 11)) % 32) & this.m; }
  id(x: number, z: number): number {
    let h = this.slot(x, z);
    for (;;) {
      const k = this.t[h];
      if (k < 0) break;
      if (this.x[k] === x && this.z[k] === z) return k;
      h = (h + 1) & this.m;
    }
    if (this.n >= this.x.length) { const a = new Int32Array(this.x.length * 2), b = new Int32Array(a.length); a.set(this.x); b.set(this.z); this.x = a; this.z = b; }
    this.x[this.n] = x; this.z[this.n] = z; this.t[h] = this.n; if (this.n * 1.6 > this.m) this.rehash();
    return this.n++;
  }
  private rehash() {
    const s = (this.m + 1) * 2; this.t = new Int32Array(s).fill(-1); this.m = s - 1;
    for (let i = 0; i <= this.n; i++) { let h = this.slot(this.x[i], this.z[i]); while (this.t[h] >= 0) h = (h + 1) & this.m; this.t[h] = i; }
  }
}

export interface RectI { x0: number; z0: number; x1: number; z1: number }

/** Sutherland-Hodgman against an axis-aligned rectangle; the ring may come back with edges running along the border, windings inside stay right. */
export function clipRing(r: ArrayLike<number>, q: RectI): number[] {
  let p: ArrayLike<number> = r;
  for (let side = 0; side < 4; side++) {
    const ax = side < 2 ? 0 : 1, lim = side === 0 ? q.x0 : side === 1 ? q.x1 : side === 2 ? q.z0 : q.z1, s = side % 2 ? -1 : 1, n = p.length; if (n < 6) return [];
    let all = true; for (let i = ax; i < n; i += 2) if ((p[i] - lim) * s < 0) { all = false; break; }
    if (all) continue;
    const o: number[] = [];
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const da = (p[j + ax] - lim) * s, db = (p[i + ax] - lim) * s;
      if (da < 0 !== db < 0) {
        // evaluated from the lexicographically smaller end, so neighbouring tiles round the same way
        const f = p[j] < p[i] || (p[j] === p[i] && p[j + 1] < p[i + 1]), a = f ? j : i, b = f ? i : j, t = (lim - p[a + ax]) / (p[b + ax] - p[a + ax]), v = Math.round(p[a + 1 - ax] + (p[b + 1 - ax] - p[a + 1 - ax]) * t);
        if (ax) o.push(v, lim); else o.push(lim, v);
      }
      if (db >= 0) o.push(p[i], p[i + 1]);
    }
    p = o;
  }
  return p as number[];
}

/** Result of the arrangement. Half-edge h = 2e runs eu->ev, h^1 back; `cyc[h]` is the boundary cycle on its right side. */
export interface Arrangement {
  x: Int32Array; z: Int32Array; nV: number; eu: Int32Array; ev: Int32Array; nE: number;
  next: Int32Array; cyc: Int32Array; start: Int32Array /* first half-edge of each cycle */; nC: number;
  /** cycles are grouped into faces (outer boundary + islands inside it) */
  face: Int32Array; nF: number;
  /** layers covering each face: bit l of lo for l < 31, bit l-31 of hi above; outside of the frame both are -1 */
  lo: Int32Array; hi: Int32Array; tile: Int16Array;
}

// --- the hot loops as functions of their own: a script engine compiles them once and keeps them, inside one huge function it would start over for every block
/** adds the rounded crossing points of all pairs of segments that share a grid cell */
function crossings(S: Int32Array, va: Int32Array, vb: Int32Array, count: Int32Array, items: Int32Array, P: PointIds) {
  for (let c = 0; c < count.length - 1; c++) {
    const e = count[c + 1];
    for (let ii = count[c]; ii < e; ii++) {
      const i = items[ii], i4 = i * 4, ax = S[i4], az = S[i4 + 1], bx = S[i4 + 2], bz = S[i4 + 3], dx = bx - ax, dz = bz - az, x0 = ax < bx ? ax : bx, x1 = ax < bx ? bx : ax, z0 = az < bz ? az : bz, z1 = az < bz ? bz : az, a = va[i], b = vb[i];
      for (let jj = ii + 1; jj < e; jj++) {
        const j = items[jj], j4 = j * 4, cx = S[j4], ex = S[j4 + 2]; if ((cx < x0 && ex < x0) || (cx > x1 && ex > x1)) continue;
        const cz = S[j4 + 1], ez = S[j4 + 3]; if ((cz < z0 && ez < z0) || (cz > z1 && ez > z1)) continue;
        const p = va[j], r = vb[j]; if (a === p || a === r || b === p || b === r) continue;
        const o1 = dx * (cz - az) - dz * (cx - ax), o2 = dx * (ez - az) - dz * (ex - ax); if (o1 === 0 || o2 === 0 || o1 > 0 === o2 > 0) continue;
        const fx = ex - cx, fz = ez - cz, o3 = fx * (az - cz) - fz * (ax - cx), o4 = fx * (bz - cz) - fz * (bx - cx); if (o3 === 0 || o4 === 0 || o3 > 0 === o4 > 0) continue;
        const t = o3 / (o3 - o4), px = ax + dx * t, pz = az + dz * t, rx = Math.round(px), rz = Math.round(pz); P.id(rx, rz);
        // exactly between two pixels: which one is right is decided by the exact test below, so offer both
        const fx2 = Math.abs(px - Math.floor(px) - 0.5) < 1e-5, fz2 = Math.abs(pz - Math.floor(pz) - 0.5) < 1e-5; if (fx2 || fz2) { const ux = Math.floor(px), uz = Math.floor(pz); for (let i2 = 0; i2 <= (fx2 ? 1 : 0); i2++) for (let j2 = 0; j2 <= (fz2 ? 1 : 0); j2++) P.id(fx2 ? ux + i2 : rx, fz2 ? uz + j2 : rz); }
      }
    }
  }
}
/** unique undirected edges u < v, each with a list of (layer, winding step) */
class Edges {
  u: Int32Array; v: Int32Array; first: Int32Array; n = 0; dNext: Int32Array; dLay: Int32Array; dVal: Int32Array; private nD = 0; private at: Int32Array; private next: Int32Array;
  constructor(nS: number, nP: number) { const e = Math.ceil(nS * 2.6) + 1024, d = Math.ceil(nS * 2.6) + 1024; this.u = new Int32Array(e); this.v = new Int32Array(e); this.first = new Int32Array(e); this.next = new Int32Array(e); this.dNext = new Int32Array(d); this.dLay = new Int32Array(d); this.dVal = new Int32Array(d); this.at = new Int32Array(nP).fill(-1); }
  put(a: number, b: number, layer: number) {
    const u = a < b ? a : b, v = a < b ? b : a, val = a < b ? 1 : -1; let e = this.at[u];
    while (e >= 0 && this.v[e] !== v) e = this.next[e];
    if (e < 0) { if (this.n >= this.u.length) { this.u = twice(this.u); this.v = twice(this.v); this.first = twice(this.first); this.next = twice(this.next); } e = this.n++; this.u[e] = u; this.v[e] = v; this.first[e] = -1; this.next[e] = this.at[u]; this.at[u] = e; }
    for (let d = this.first[e]; d >= 0; d = this.dNext[d]) if (this.dLay[d] === layer) { this.dVal[d] += val; return; }
    if (this.nD >= this.dLay.length) { this.dNext = twice(this.dNext); this.dLay = twice(this.dLay); this.dVal = twice(this.dVal); }
    this.dLay[this.nD] = layer; this.dVal[this.nD] = val; this.dNext[this.nD] = this.first[e]; this.first[e] = this.nD++;
  }
}
const twice = (a: Int32Array) => { const b = new Int32Array(a.length * 2); b.set(a); return b; };
/** leads every segment through the hot pixels it meets */
function route(S: Int32Array, L: Int32Array, nS: number, va: Int32Array, vb: Int32Array, X: Int32Array, Z: Int32Array, vc: Int32Array, path: Int32Array, cellN: Int32Array, E: Edges) {
  let on = new Int32Array(256), ot = new Float64Array(256); let pn = 0;
  for (let i = 0; i < nS; i++) {
    const i4 = i * 4, ax = S[i4], az = S[i4 + 1], dx = S[i4 + 2] - ax, dz = S[i4 + 3] - az, len2 = dx * dx + dz * dz, lim = HALF * (Math.abs(dx) + Math.abs(dz)), a = va[i], b = vb[i], x0 = Math.min(ax, ax + dx) - 1, x1 = Math.max(ax, ax + dx) + 1, z0 = Math.min(az, az + dz) - 1, z1 = Math.max(az, az + dz) + 1; let n = 0;
    for (const pe = pn + cellN[i]; pn < pe; pn++) {
      const c = path[pn];
      for (let k = vc[c], ke = vc[c + 1]; k < ke; k++) {
        const v = k, vx = X[v]; if (vx < x0 || vx > x1) continue; const vz = Z[v]; if (vz < z0 || vz > z1 || v === a || v === b) continue;
        const rx = vx - ax, rz = vz - az, cr = dx * rz - dz * rx; if (cr > lim || cr < -lim || ((cr === lim || cr === -lim) && cr * 2 !== dx - dz)) continue; // half-open pixels: of the corners only the north-western belongs to it
        const t = rx * dx + rz * dz; if (t <= 0 || t >= len2) continue;
        if (n >= on.length) { const p = new Int32Array(n * 2), r = new Float64Array(n * 2); p.set(on); r.set(ot); on = p; ot = r; }
        let j = n++; while (j > 0 && ot[j - 1] > t) { ot[j] = ot[j - 1]; on[j] = on[j - 1]; j--; } ot[j] = t; on[j] = v;
      }
    }
    let p = a; for (let k = 0; k < n; k++) { E.put(p, on[k], L[i]); p = on[k]; } if (p !== b) E.put(p, b, L[i]);
  }
}
/** half-edges around every vertex, sorted by angle (0..4 instead of 0..2 pi) */
function angular(nE: number, eu: Int32Array, ev: Int32Array, X: Int32Array, Z: Int32Array, deg: Int32Array, out: Int32Array, ang: Float64Array) {
  const df = deg.slice();
  for (let h = 0; h < nE * 2; h++) {
    const u = h & 1 ? ev[h >> 1] : eu[h >> 1], v = h & 1 ? eu[h >> 1] : ev[h >> 1], dx = X[v] - X[u], dz = Z[v] - Z[u], k = dz / (Math.abs(dx) + Math.abs(dz)), an = dx >= 0 ? (dz >= 0 ? k : 4 + k) : 2 - k;
    const lo = deg[u]; let j = df[u]++; while (j > lo && ang[j - 1] > an) { ang[j] = ang[j - 1]; out[j] = out[j - 1]; j--; } ang[j] = an; out[j] = h;
  }
}
/** depth-first walk over the faces from the outside in, keeping the winding number of every layer up to date */
function wind(f0: number, cols: number, first: Int32Array, dNext: Int32Array, dLay: Int32Array, dVal: Int32Array, next: Int32Array, cyc: Int32Array, start: Int32Array, face: Int32Array, fHead: Int32Array, cNext: Int32Array, lo: Int32Array, hi: Int32Array, tile: Int16Array) {
  const nF = lo.length, seen = new Uint8Array(nF), W = new Int32Array(64); let mLo = 0, mHi = 0;
  const cross = (h: number) => { // stepping from the right side of h to its left
    const e = h >> 1, sg = h & 1 ? 1 : -1;
    for (let d = first[e]; d >= 0; d = dNext[d]) { const l = dLay[d], w = (W[l] += dVal[d] * sg); if (l < 31) mLo = w > 0 ? mLo | (1 << l) : mLo & ~(1 << l); else if (l < 61) mHi = w > 0 ? mHi | (1 << (l - 31)) : mHi & ~(1 << (l - 31)); }
  };
  const sEnter = new Int32Array(nF + 2), sCyc = new Int32Array(nF + 2), sH = new Int32Array(nF + 2); let sp = 0;
  seen[f0] = 1; lo[f0] = hi[f0] = -1; sEnter[0] = -1; sCyc[0] = fHead[f0]; sH[0] = start[sCyc[0]]; sp = 1;
  while (sp) {
    const t = sp - 1; let c = sCyc[t]; if (c < 0) { if (sEnter[t] >= 0) cross(sEnter[t] ^ 1); sp--; continue; }
    const h = sH[t], n = next[h]; if (n === start[c]) { c = sCyc[t] = cNext[c]; if (c >= 0) sH[t] = start[c]; } else sH[t] = n;
    const g = face[cyc[h ^ 1]]; if (seen[g]) continue;
    seen[g] = 1; cross(h); if (W[61] > 0) { lo[g] = mLo; hi[g] = mHi; tile[g] = W[62] + cols * W[63]; } else lo[g] = hi[g] = -1;
    sEnter[sp] = h; sCyc[sp] = fHead[g]; sH[sp] = start[fHead[g]]; sp++;
  }
}

export class Overlay {
  private s = new IntBuf(1 << 17); private l = new IntBuf(1 << 15);
  /** @param cutsX, cutsZ inner lines at which faces are split into tiles (tile = column + row * (cutsX.length+1)) */
  constructor(readonly rect: RectI, readonly cutsX: number[] = [], readonly cutsZ: number[] = []) {}

  /** Ring x,z.. in integer units. Winding numbers add up per layer; a face is covered when the sum is positive. */
  add(layer: number, ring: ArrayLike<number>) {
    const q = this.rect, n = ring.length; if (n < 6) return;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < n; i += 2) { const x = ring[i], z = ring[i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
    if (x1 <= q.x0 || x0 >= q.x1 || z1 <= q.z0 || z0 >= q.z1) return;
    const p = x0 >= q.x0 && x1 <= q.x1 && z0 >= q.z0 && z1 <= q.z1 ? ring : clipRing(ring, q), m = p.length; if (m < 6) return;
    for (let i = 0, j = m - 2; i < m; j = i, i += 2) if (p[i] !== p[j] || p[i + 1] !== p[j + 1]) { this.s.push4(p[j], p[j + 1], p[i], p[i + 1]); this.l.push(layer); }
  }
  get segments() { return this.l.n; }

  run(): Arrangement {
    const { rect: q, cutsX, cutsZ } = this, FRAME = 61, COL = 62, ROW = 63;
    // frame and cut lines, in pieces so that they do not cross the whole grid as one segment
    const line = (x0: number, z0: number, x1: number, z1: number, layer: number) => { const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(z1 - z0)) / 8192)); let px = x0, pz = z0; for (let i = 1; i <= n; i++) { const x = Math.round(x0 + ((x1 - x0) * i) / n), z = Math.round(z0 + ((z1 - z0) * i) / n); this.s.push4(px, pz, x, z); this.l.push(layer); px = x; pz = z; } };
    const box = (x0: number, z0: number, layer: number) => { line(x0, z0, q.x1, z0, layer); line(q.x1, z0, q.x1, q.z1, layer); line(q.x1, q.z1, x0, q.z1, layer); line(x0, q.z1, x0, z0, layer); };
    box(q.x0, q.z0, FRAME); for (const x of cutsX) box(x, q.z0, COL); for (const z of cutsZ) box(q.x0, z, ROW); // closed rings, so that the counts are right wherever the walk enters
    const S = this.s.a, L = this.l.a, nS = this.l.n;
    // --- segment grid
    const gx0 = q.x0 >> SHIFT, gz0 = q.z0 >> SHIFT, gw = (q.x1 >> SHIFT) - gx0 + 1, gh = (q.z1 >> SHIFT) - gz0 + 1, count = new Int32Array(gw * gh + 1);
    /** visits the cells of segment i (with one unit of slack); cell list is left in `hit[0..n)` */
    let hit = new Int32Array(4096);
    const cells = (i: number): number => {
      let ax = S[i * 4], az = S[i * 4 + 1], bx = S[i * 4 + 2], bz = S[i * 4 + 3]; if (az > bz) { let t = ax; ax = bx; bx = t; t = az; az = bz; bz = t; }
      const xa = Math.max(0, (Math.min(ax, bx) - 1 >> SHIFT) - gx0), xb = Math.min(gw - 1, (Math.max(ax, bx) + 1 >> SHIFT) - gx0), za = Math.max(0, (az - 1 >> SHIFT) - gz0), zb = Math.min(gh - 1, (bz + 1 >> SHIFT) - gz0); let n = 0;
      if ((xb - xa + 1) * (zb - za + 1) > hit.length) hit = new Int32Array((xb - xa + 1) * (zb - za + 1) * 2);
      if (xb - xa < 1 || zb - za < 1 || az === bz) { for (let z = za; z <= zb; z++) for (let x = xa; x <= xb; x++) hit[n++] = z * gw + x; return n; }
      const k = (bx - ax) / (bz - az || 1);
      for (let z = za; z <= zb; z++) {
        const t0 = Math.max(az, ((z + gz0) << SHIFT) - 1), t1 = Math.min(bz, ((z + gz0 + 1) << SHIFT) + 1), u = ax + (t0 - az) * k, v = ax + (t1 - az) * k;
        const c0 = Math.max(xa, (Math.floor(Math.min(u, v)) - 1 >> SHIFT) - gx0), c1 = Math.min(xb, (Math.ceil(Math.max(u, v)) + 1 >> SHIFT) - gx0);
        for (let x = c0; x <= c1; x++) hit[n++] = z * gw + x;
      }
      return n;
    };
    const cellN = new Int32Array(nS);
    for (let i = 0; i < nS; i++) { const n = (cellN[i] = cells(i)); for (let k = 0; k < n; k++) count[hit[k] + 1]++; }
    for (let c = 0; c < gw * gh; c++) count[c + 1] += count[c];
    const items = new Int32Array(count[gw * gh]), fill = count.slice(), path = new Int32Array(count[gw * gh]); let pn = 0;
    for (let i = 0; i < nS; i++) { const n = cells(i); for (let k = 0; k < n; k++) { items[fill[hit[k]]++] = i; path[pn++] = hit[k]; } }
    // --- hot pixels: end points and rounded crossings
    const P = new PointIds(nS * 2), va = new Int32Array(nS), vb = new Int32Array(nS);
    for (let i = 0; i < nS; i++) { va[i] = P.id(S[i * 4], S[i * 4 + 1]); vb[i] = P.id(S[i * 4 + 2], S[i * 4 + 3]); }
    crossings(S, va, vb, count, items, P);
    // --- vertices renumbered in the order of the grid cells: vc[c]..vc[c+1] are those of cell c, and everything that follows walks through memory in small steps
    const nP = P.n, vc = new Int32Array(gw * gh + 1), cellOf = (i: number) => ((P.z[i] >> SHIFT) - gz0) * gw + (P.x[i] >> SHIFT) - gx0, X = new Int32Array(nP), Z = new Int32Array(nP);
    for (let i = 0; i < nP; i++) vc[cellOf(i) + 1]++; for (let c = 0; c < gw * gh; c++) vc[c + 1] += vc[c];
    { const rank = new Int32Array(nP), vf = vc.slice(); for (let i = 0; i < nP; i++) { const k = vf[cellOf(i)]++; rank[i] = k; X[k] = P.x[i]; Z[k] = P.z[i]; } for (let i = 0; i < nS; i++) { va[i] = rank[va[i]]; vb[i] = rank[vb[i]]; } }
    // --- route every segment through the hot pixels it meets, collecting unique edges with their winding steps
    const E = new Edges(nS, nP); route(S, L, nS, va, vb, X, Z, vc, path, cellN, E);
    // --- drop edges that change nothing
    const { u: eu, v: ev, first, dNext, dLay, dVal } = E; let nE = E.n, m = 0; for (let e = 0; e < nE; e++) { let any = false; for (let d = first[e]; d >= 0; d = dNext[d]) if (dVal[d]) { any = true; break; } if (any) { eu[m] = eu[e]; ev[m] = ev[e]; first[m++] = first[e]; } } nE = m;
    // --- half-edges around every vertex by angle
    const deg = new Int32Array(nP + 1); for (let e = 0; e < nE; e++) { deg[eu[e] + 1]++; deg[ev[e] + 1]++; } for (let i = 0; i < nP; i++) deg[i + 1] += deg[i];
    const out = new Int32Array(nE * 2), ang = new Float64Array(nE * 2); angular(nE, eu, ev, X, Z, deg, out, ang);
    // arriving by h, leave by the outgoing edge just before twin(h) in angular order: keeps the face on the right
    const next = new Int32Array(nE * 2);
    for (let v = 0; v < nP; v++) { const lo = deg[v], hi = deg[v + 1]; for (let k = lo; k < hi; k++) next[out[k] ^ 1] = out[k === lo ? hi - 1 : k - 1]; }
    // --- boundary cycles, and components of the edge graph
    const cyc = new Int32Array(nE * 2).fill(-1), startB = new IntBuf(4096); let nC = 0, outer = -1, big = 0;
    for (let h0 = 0; h0 < nE * 2; h0++) { if (cyc[h0] >= 0) continue; let h = h0, s = 0; do { cyc[h] = nC; const u = h & 1 ? ev[h >> 1] : eu[h >> 1], v = h & 1 ? eu[h >> 1] : ev[h >> 1]; s += X[u] * Z[v] - X[v] * Z[u]; h = next[h]; } while (h !== h0); if (s < big) { big = s; outer = nC; } startB.push(h0); nC++; }
    const start = startB.a.slice(0, nC), comp = new Int32Array(nP).fill(-1), left: number[] = [], st = new Int32Array(nP + 1);
    for (let v0 = 0; v0 < nP; v0++) {
      if (comp[v0] >= 0 || deg[v0 + 1] === deg[v0]) continue; const id = left.length; let best = v0, sp = 0; st[sp++] = v0; comp[v0] = id;
      while (sp) { const v = st[--sp]; if (X[v] < X[best] || (X[v] === X[best] && Z[v] < Z[best])) best = v; for (let k = deg[v]; k < deg[v + 1]; k++) { const h = out[k], w = h & 1 ? eu[h >> 1] : ev[h >> 1]; if (comp[w] < 0) { comp[w] = id; st[sp++] = w; } } }
      left.push(best);
    }
    // --- hang every island into the cycle that surrounds it: look west from its westernmost vertex
    const eg = new Int32Array(gw * gh + 1); const eHit = (e: number, f: (c: number) => void) => { // rows only matter: register by bounding boxes of short edges
      const ax = X[eu[e]], bx = X[ev[e]], az = Z[eu[e]], bz = Z[ev[e]]; if (az === bz) return;
      const xa = (Math.min(ax, bx) >> SHIFT) - gx0, xb = (Math.max(ax, bx) >> SHIFT) - gx0, za = (Math.min(az, bz) >> SHIFT) - gz0, zb = (Math.max(az, bz) >> SHIFT) - gz0; for (let z = za; z <= zb; z++) for (let x = xa; x <= xb; x++) f(z * gw + x);
    };
    const parent = new Int32Array(nC); for (let i = 0; i < nC; i++) parent[i] = i;
    const find = (i: number) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
    if (left.length > 1) {
      // most edges lie in a single cell
      const cell = (e: number) => { const u = eu[e], w = ev[e], c = ((Z[u] >> SHIFT) - gz0) * gw + (X[u] >> SHIFT) - gx0; return Z[u] === Z[w] ? -1 : c === ((Z[w] >> SHIFT) - gz0) * gw + (X[w] >> SHIFT) - gx0 ? c : -2; };
      for (let e = 0; e < nE; e++) { const c = cell(e); if (c >= 0) eg[c + 1]++; else if (c < -1) eHit(e, (k) => { eg[k + 1]++; }); } for (let c = 0; c < gw * gh; c++) eg[c + 1] += eg[c];
      const ei = new Int32Array(eg[gw * gh]), ef = eg.slice(); for (let e = 0; e < nE; e++) { const c = cell(e); if (c >= 0) ei[ef[c]++] = e; else if (c < -1) eHit(e, (k) => { ei[ef[k]++] = e; }); }
      for (let id = 0; id < left.length; id++) {
        const v = left[id], px = X[v], pz = Z[v] + 0.5, row = Math.min(gh - 1, (Z[v] >> SHIFT) - gz0); let bx = -Infinity, be = -1;
        for (let c = (px >> SHIFT) - gx0; c >= 0 && be < 0; c--) for (let k = eg[row * gw + c]; k < eg[row * gw + c + 1]; k++) {
          const e = ei[k], u = eu[e], w = ev[e]; if (comp[u] === id || Z[u] > pz === Z[w] > pz) continue;
          const x = X[u] + ((pz - Z[u]) / (Z[w] - Z[u])) * (X[w] - X[u]); if (x <= px && x > bx) { bx = x; be = e; }
        }
        // the hit may lie one grid column further west than a nearer edge starting there: look once more
        if (be >= 0) { const c1 = (px >> SHIFT) - gx0, c0 = Math.max(0, (Math.floor(bx) >> SHIFT) - gx0); for (let c = c0; c <= c1; c++) for (let k = eg[row * gw + c]; k < eg[row * gw + c + 1]; k++) { const e = ei[k], u = eu[e], w = ev[e]; if (comp[u] === id || Z[u] > pz === Z[w] > pz) continue; const x = X[u] + ((pz - Z[u]) / (Z[w] - Z[u])) * (X[w] - X[u]); if (x <= px && x > bx) { bx = x; be = e; } } }
        // all edges of `v` leave eastwards, so the wedge that contains the west is right of the last edge before angle 2
        let k = deg[v + 1] - 1; while (k >= deg[v] && ang[k] > 2) k--; const westCycle = cyc[out[k >= deg[v] ? k : deg[v + 1] - 1]];
        if (be < 0) continue; // the frame itself
        const dx = X[ev[be]] - X[eu[be]], dz = Z[ev[be]] - Z[eu[be]], right = dx * (pz - Z[eu[be]]) - dz * (px + 0.001 - X[eu[be]]) > 0;
        parent[find(westCycle)] = find(cyc[right ? be * 2 : be * 2 + 1]);
      }
    }
    const face = new Int32Array(nC).fill(-1); let nF = 0; for (let c = 0; c < nC; c++) { const r = find(c); if (face[r] < 0) face[r] = nF++; face[c] = face[r]; }
    // cycles of one face as linked lists, then walk over the faces keeping the winding numbers up to date
    const fHead = new Int32Array(nF).fill(-1), cNext = new Int32Array(nC); for (let c = 0; c < nC; c++) { cNext[c] = fHead[face[c]]; fHead[face[c]] = c; }
    const lo = new Int32Array(nF), hi = new Int32Array(nF), tile = new Int16Array(nF).fill(-1); wind(face[outer], cutsX.length + 1, first, dNext, dLay, dVal, next, cyc, start, face, fHead, cNext, lo, hi, tile);
    return { x: X, z: Z, nV: nP, eu, ev, nE, next, cyc, start, nC, face, nF, lo, hi, tile };
  }
}

// ---------------------------------------------------------------------------------------
/** Statistics of connected areas with the same label (over tile cuts). */
export interface Region { label: number; area: number /* units^2 */; perimeter: number; /** shared boundary length per neighbour label */ near: Map<number, number>; x: number; z: number /* a vertex */ }

/** Groups faces with equal labels. `label[f] < 0` = outside. */
export function regionsOf(A: Arrangement, label: Int32Array): { of: Int32Array; list: Region[] } {
  const { nF, nE, cyc, face, eu, ev, x, z } = A, par = new Int32Array(nF); for (let i = 0; i < nF; i++) par[i] = i;
  const find = (i: number) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  for (let e = 0; e < nE; e++) { const a = face[cyc[2 * e]], b = face[cyc[2 * e + 1]]; if (a !== b && label[a] === label[b]) { const p = find(a), q = find(b); if (p !== q) par[p] = q; } }
  const of = new Int32Array(nF).fill(-1), list: Region[] = [];
  for (let f = 0; f < nF; f++) { const r = find(f); if (of[r] < 0) { of[r] = list.length; list.push({ label: label[f], area: 0, perimeter: 0, near: new Map(), x: 0, z: 0 }); } of[f] = of[r]; }
  for (let e = 0; e < nE; e++) {
    const a = of[face[cyc[2 * e]]], b = of[face[cyc[2 * e + 1]]]; if (a === b) continue;
    const u = eu[e], v = ev[e], c = (x[u] * z[v] - x[v] * z[u]) / 2, l = hyp(x[v] - x[u], z[v] - z[u]), A1 = list[a], B1 = list[b];
    A1.area += c; B1.area -= c; A1.x = B1.x = x[u]; A1.z = B1.z = z[u]; if (A1.label < 0 || B1.label < 0) continue; // the rim of the block is nobody's neighbour
    A1.perimeter += l; B1.perimeter += l; A1.near.set(B1.label, (A1.near.get(B1.label) ?? 0) + l); B1.near.set(A1.label, (B1.near.get(A1.label) ?? 0) + l);
  }
  return { of, list };
}

export interface Shape { label: number; tile: number; area: number; outer: number[] /* vertex ids, clockwise from above */; holes: number[][] }
export interface Dissolved { shapes: Shape[]; /** boundary pieces: vertex ids u,v with the label on the right and on the left of u->v; tile lines and the block rim are not included */ arcs: { v: number[]; right: number; left: number; tile: number /* of the right side */; tileL: number }[] }

/**
 * Removes borders between equal labels and straightens what is left (`tol` in units, done once per shared border so both
 * neighbours get the same line).
 */
export function dissolve(A: Arrangement, label: Int32Array, tol: number): Dissolved {
  const { nF, nE, nV, cyc, face, eu, ev, x, z, next, tile } = A, key = new Int32Array(nF);
  for (let f = 0; f < nF; f++) key[f] = label[f] < 0 ? -1 : label[f] * 64 + tile[f];
  const kR = (h: number) => key[face[cyc[h]]], from = (h: number) => (h & 1 ? ev[h >> 1] : eu[h >> 1]), to = (h: number) => (h & 1 ? eu[h >> 1] : ev[h >> 1]);
  const live = new Uint8Array(nE), deg = new Int32Array(nV); for (let e = 0; e < nE; e++) if (kR(2 * e) !== kR(2 * e + 1)) { live[e] = 1; deg[eu[e]]++; deg[ev[e]]++; }
  const bn = new Int32Array(nE * 2).fill(-1); // next boundary half-edge with the same area on the right
  for (let h = 0; h < nE * 2; h++) if (live[h >> 1]) { let n = next[h]; while (!live[n >> 1]) n = next[n ^ 1]; bn[h] = n; }
  // --- shared arcs between nodes, simplified once
  const drop = new Uint8Array(nV), used = new Uint8Array(nE), arcs: Dissolved['arcs'] = [];
  const isNode = (v: number) => deg[v] !== 2;
  const walk = (h0: number) => {
    const vs = [from(h0)]; let h = h0; for (;;) { used[h >> 1] = 1; const v = to(h); vs.push(v); if (isNode(v)) break; const n = bn[h]; if (used[n >> 1]) break; h = n; }
    // Douglas-Peucker; closed arcs are split at the vertex furthest from the start
    const n = vs.length, keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st: number[] = [];
    if (vs[0] === vs[n - 1]) { let b = 0, bd = -1; for (let i = 1; i < n - 1; i++) { const d = (x[vs[i]] - x[vs[0]]) ** 2 + (z[vs[i]] - z[vs[0]]) ** 2; if (d > bd) { bd = d; b = i; } } keep[b] = 1; let c = 0, cd = -1; for (let i = 1; i < n - 1; i++) { const d = Math.abs((x[vs[b]] - x[vs[0]]) * (z[vs[i]] - z[vs[0]]) - (z[vs[b]] - z[vs[0]]) * (x[vs[i]] - x[vs[0]])); if (d > cd) { cd = d; c = i; } } keep[c] = 1; const s = [0, Math.min(b, c), Math.max(b, c), n - 1]; for (let i = 0; i < 3; i++) if (s[i + 1] > s[i]) st.push(s[i], s[i + 1]); } else st.push(0, n - 1);
    while (st.length) {
      const b = st.pop()!, a = st.pop()!, ax = x[vs[a]], az = z[vs[a]], dx = x[vs[b]] - ax, dz = z[vs[b]] - az, l = hyp(dx, dz) || 1; let m = -1, md = tol;
      for (let i = a + 1; i < b; i++) { const ex = x[vs[i]] - ax, ez = z[vs[i]] - az, d = Math.abs(ex * dz - ez * dx) / l; if (d > md) { md = d; m = i; } }
      if (m > 0) { keep[m] = 1; st.push(a, m, m, b); }
    }
    const v: number[] = []; for (let i = 0; i < n; i++) if (keep[i]) v.push(vs[i]); else drop[vs[i]] = 1;
    const r = face[cyc[h0]], q = face[cyc[h0 ^ 1]]; if (label[r] >= 0 && label[q] >= 0 && label[r] !== label[q]) arcs.push({ v, right: label[r], left: label[q], tile: tile[r], tileL: tile[q] });
  };
  for (let e = 0; e < nE; e++) if (live[e] && !used[e]) { if (isNode(eu[e])) walk(2 * e); else if (isNode(ev[e])) walk(2 * e + 1); }
  for (let e = 0; e < nE; e++) if (live[e] && !used[e]) walk(2 * e);
  // --- loops; loops of one connected area belong together
  const par = new Int32Array(nF); for (let i = 0; i < nF; i++) par[i] = i; const find = (i: number) => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  for (let e = 0; e < nE; e++) if (!live[e]) { const p = find(face[cyc[2 * e]]), q = find(face[cyc[2 * e + 1]]); if (p !== q) par[p] = q; }
  const done = new Uint8Array(nE * 2), group = new Map<number, Shape>();
  for (let h0 = 0; h0 < nE * 2; h0++) {
    if (bn[h0] < 0 || done[h0]) continue; const f = face[cyc[h0]]; if (label[f] < 0) continue;
    const ring: number[] = []; let h = h0, s = 0; do { done[h] = 1; const u = from(h); if (!drop[u]) ring.push(u); h = bn[h]; } while (h !== h0);
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += x[ring[j]] * z[ring[i]] - x[ring[i]] * z[ring[j]];
    if (ring.length < 3) continue; const g = find(f); let sh = group.get(g); if (!sh) group.set(g, (sh = { label: label[f], tile: tile[f], area: 0, outer: [], holes: [] }));
    sh.area += s / 2; if (s > 0) { if (sh.outer.length) sh.holes.push(sh.outer), (sh.outer = ring); else sh.outer = ring; } else sh.holes.push(ring);
  }
  return { shapes: [...group.values()].filter((s) => s.outer.length > 2 && s.area > 0), arcs };
}

/** Ear cutting of one shape; appends up-facing triangles (vertex ids) to `out`. */
export function triangulate(A: Arrangement, s: Shape, out: number[]) {
  const ids = s.outer.slice(), holes: number[] = []; for (const h of s.holes) { holes.push(ids.length); for (const v of h) ids.push(v); }
  const c = new Array<number>(ids.length * 2), x0 = A.x[ids[0]], z0 = A.z[ids[0]]; for (let i = 0; i < ids.length; i++) { c[i * 2] = A.x[ids[i]] - x0; c[i * 2 + 1] = A.z[ids[i]] - z0; }
  const t = earcut(c, holes);
  for (let i = 0; i < t.length; i += 3) {
    const a = t[i], b = t[i + 1], d = t[i + 2], cr = (c[b * 2] - c[a * 2]) * (c[d * 2 + 1] - c[a * 2 + 1]) - (c[b * 2 + 1] - c[a * 2 + 1]) * (c[d * 2] - c[a * 2]);
    if (cr < 0) out.push(ids[a], ids[b], ids[d]); else if (cr > 0) out.push(ids[a], ids[d], ids[b]); // negative turn in (x, z south) = normal up
  }
}
