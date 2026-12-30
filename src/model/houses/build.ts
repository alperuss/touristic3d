/** Houses of one cell -> arrays. Pure: runs in a worker, on the main thread and in tests. */
import { BFlag, BType, Edge, GRID, Roof, type CellData } from '../../contracts';
import { clamp, rng } from '../../core/math';
import type { StyleProfile } from '../../core/style';
import { BAND, bays, Bit, dim, front, Ground, mix, Win, words, type Front } from './facade';
import { FAR, Shell, V0, type MeshData } from './mesh';
import { boxed, ringArea, RoofPlan, tidy, type Ring } from './roofs';

export interface CellIn { w: number; d: number; height: Float32Array; b: Omit<CellData['buildings'], 'id'> }
export interface BuildOpts { near: boolean; style: StyleProfile; country: string }
export interface CellOut { mesh: MeshData | null; houses: number; ms: number }

const GABLE_FRONT = new Set(['NL', 'BE', 'DE', 'DK', 'PL', 'CZ', 'EE', 'LV', 'LT', 'LU', 'NO', 'SE', 'CH', 'AT']);
const LIVING = new Set<BType>([BType.Residential, BType.Generic, BType.Hotel, BType.Commercial, BType.Office, BType.Civic]);

export function sampler(c: Pick<CellIn, 'w' | 'd' | 'height'>) {
  const n = GRID + 1, h = c.height;
  return (x: number, z: number) => { const fx = clamp((x / c.w + 0.5) * GRID, 0, GRID - 1e-4), fz = clamp((z / c.d + 0.5) * GRID, 0, GRID - 1e-4), ix = fx | 0, iz = fz | 0, u = fx - ix, v = fz - iz, i = iz * n + ix, a = h[i], d = h[i + n + 1]; return u >= v ? a + (h[i + 1] - a) * u + (d - h[i + 1]) * v : a + (d - h[i + n]) * u + (h[i + n] - a) * v; };
}
const hexAt = (a: Uint8Array, i: number) => (a[i * 3] << 16) | (a[i * 3 + 1] << 8) | a[i * 3 + 2];

/** Party walls by place: a wall nobody can see, because the neighbour is at least as high, is not built. Chains of entries in a small hash table, no garbage. */
class Party {
  private head = new Int32Array(4096); private next = new Int32Array(8192); private of = new Int32Array(8192); private q = new Float32Array(7 * 4096); private nq = 0; private ne = 0; private gap = 0.16;
  /** gap: how far a neighbour may stand off, m */
  reset(gap: number) { this.gap = gap * gap; this.head.fill(-1); this.nq = this.ne = 0; return this; }
  private k(x: number, z: number) { return (Math.imul(Math.floor(x / 6) + 512, 73856093) ^ Math.imul(Math.floor(z / 6) + 512, 19349663)) & 4095; }
  add(own: number, ax: number, az: number, bx: number, bz: number, foot: number, top: number) {
    const id = this.nq++ * 7; if (id + 7 > this.q.length) { const q = new Float32Array(this.q.length * 2); q.set(this.q); this.q = q; } const q = this.q; q[id] = own; q[id + 1] = ax; q[id + 2] = az; q[id + 3] = bx; q[id + 4] = bz; q[id + 5] = foot; q[id + 6] = top;
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 5)); let last = -1;
    for (let i = 0; i <= n; i++) { const k = this.k(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n); if (k === last) continue; last = k; const e = this.ne++; if (e >= this.next.length) { const a = new Int32Array(e * 2), b = new Int32Array(e * 2); a.set(this.next); b.set(this.of); this.next = a; this.of = b; } this.of[e] = id; this.next[e] = this.head[k]; this.head[k] = e; }
  }
  /** how high the neighbours cover the whole edge */
  covered(own: number, ax: number, az: number, bx: number, bz: number, foot: number): number {
    let low = Infinity; const q = this.q, D = Math.sqrt(this.gap) + 0.05;
    for (let s = 0; s < 3; s++) { const t = 0.12 + 0.38 * s, x = ax + (bx - ax) * t, z = az + (bz - az) * t; let top = -Infinity, seen = -1;
      for (let c = 0; c < 4; c++) { const k = this.k(x + (c & 1 ? D : -D), z + (c & 2 ? D : -D)); if (k === seen) continue; seen = k;
        for (let e = this.head[k]; e >= 0; e = this.next[e]) { const id = this.of[e]; if (q[id] === own || q[id + 5] > foot + 1.5 || q[id + 6] <= top) continue; const px = q[id + 1], pz = q[id + 2], dx = q[id + 3] - px, dz = q[id + 4] - pz, u = ((x - px) * dx + (z - pz) * dz) / (dx * dx + dz * dz); if (u < -0.02 || u > 1.02) continue; const ox = x - px - dx * u, oz = z - pz - dz * u; if (ox * ox + oz * oz < this.gap) top = q[id + 6]; } }
      if (top < low) low = top; if (low === -Infinity) break; }
    return low;
  }
}

interface House { i: number; dense: boolean; part: boolean; type: BType; f: Front; plan: RoofPlan; rings: Ring[]; y0: number; base: number; bottom: number; floating: boolean; main: number; door: number; seed: number; r: () => number; area: number; /** cubic metres above the ground */ size: number; fl: number; mansard: boolean }

const S = new Shell(), PARTY = new Party();
/** cubic metres: a house of two floors stays below, a block of flats above. At least half of all triangles count as big: a quarter of small houses does not vanish */
const BIG = 900, q0 = (bottom: number, y0: number) => (Number.isNaN(bottom) ? y0 : bottom);
export function buildCell(c: CellIn, o: BuildOpts): CellOut {
  const t0 = performance.now(), b = c.b, s = S.reset(), near = o.near, gy = sampler(c), st = o.style, list: House[] = [], party = PARTY.reset(near ? 0.4 : 1.3), dense = b.v.length > 9000; // a packed quarter goes without the small things
  const bulk = new Map<number, number>(); for (let i = 0; i < b.n; i++) if (b.flags[i] & BFlag.Part) bulk.set(b.seed[i], Math.max(bulk.get(b.seed[i]) ?? 0, b.height[i])); // parts share the seed of their building
  for (let i = 0; i < b.n; i++) {
    const fl = b.flags[i]; if (fl & BFlag.Hidden) continue; const r0 = b.ring[i], r1 = b.ring[i + 1]; if (r1 <= r0) continue;
    const V0 = b.ringV[r0], V1 = b.ringV[r0 + 1], type = b.type[i] as BType, part = (fl & BFlag.Part) !== 0; if (V1 - V0 < 3) continue; const raw = b.v.subarray(V0 * 2, V1 * 2), area = ringArea(raw), H0 = b.height[i];
    const top = b.groundMin[i] + H0, bottom = b.minHeight[i] > 0.3 ? b.groundMin[i] + b.minHeight[i] : NaN, floating = !Number.isNaN(bottom); if (!(area > 0.5) || !(H0 > 0.3) || (floating && top - bottom < 0.1)) continue;
    if (!near && (part ? area * H0 < 120 : area < (dense ? 64 : 46) && H0 < 10)) continue; // nothing one would miss from afar
    const roof = b.roof[i] as Roof, round = roof === Roof.Dome || roof === Roof.Onion || roof === Roof.Cone, tol = near ? (dense ? 0.22 : 0.12) : round ? 0.35 : 0.7, min = near ? 0.3 : 1.2, rings = [tidy(raw, b.edge.subarray(V0, V1), tol, min, near)];
    const box = !near && !round && !part && rings[0].fl.length > 4 ? boxed(rings[0], dense ? 0.8 : 0.86) : null; if (box) rings[0] = box;
    if (!near && !round) for (const t of [1.4, 2.4]) { if (rings[0].fl.length < 7) break; const g = tidy(raw, b.edge.subarray(V0, V1), t, t * 1.4, false), k = ringArea(g.p) / area; if (k > 0.86 && k < 1.12) rings[0] = g; }
    for (let k = r0 + 1; k < r1; k++) { const a = b.ringV[k], e = b.ringV[k + 1]; if (e - a < 3) continue; const q = b.v.subarray(a * 2, e * 2); if (!near && (box || ringArea(q) > (dense ? -260 : -160))) continue; const g = tidy(q, b.edge.subarray(a, e), tol, min, near); if (ringArea(g.p) < -2) rings.push(g); }
    const out = rings[0].p, ofl = rings[0].fl, n = ofl.length, seed = b.seed[i], r = rng(seed * 2654435 + 77); if (ringArea(out) < 0.5) continue;

    // the entrance fixes the level of the ground floor
    let main = -1, mainL = 0, maxEdge = 0; const EL = (k: number) => { const j = (k + 1) % n; return Math.hypot(out[j * 2] - out[k * 2], out[j * 2 + 1] - out[k * 2 + 1]); };
    for (let k = 0; k < n; k++) { const L = EL(k); if (L > maxEdge) maxEdge = L; if (ofl[k] & Edge.Main && L > mainL) { main = k; mainL = L; } }
    if (main < 0) for (let k = 0; k < n; k++) if (!(ofl[k] & Edge.Party) && EL(k) > mainL) { main = k; mainL = EL(k); }
    const door = [0.5, 0.5, 0.2, 0.8][(seed >> 3) & 3]; let y0 = b.groundMax[i]; if (main >= 0) { const j = (main + 1) % n, t = 1 - door; y0 = gy(out[main * 2] + (out[j * 2] - out[main * 2]) * t, out[main * 2 + 1] + (out[j * 2 + 1] - out[main * 2 + 1]) * t); }
    if (!part) y0 += fl & BFlag.HasShops ? 0.08 : 0.2; if (y0 > top - 1.8) y0 = b.groundMin[i]; if (floating) y0 = bottom;
    let rise = clamp(b.roofHeight[i], 0, (top - y0) * (part ? 1 : 0.75)), pitched = roof !== Roof.Flat && rise > 0.25, band = 0, floors = b.floors[i];
    // deep blocks around courtyards get a steep zinc attic all around instead of a plain flat top
    if (!pitched && !part && !(fl & BFlag.Plain) && st.mansard && area > 60 && top - y0 > 11 && top - y0 < 34 && floors >= 4 && LIVING.has(type) && r() < st.mansard * 1.15) { band = 0.95; rise = 2.7; floors--; pitched = true; }
    const f = front({ type, flags: fl, H: top - (pitched ? rise : 0) - y0, floors, area, color: hexAt(b.color, i), roofColor: hexAt(b.roofColor, i), seed, style: st, pitched, maxEdge, bulk: Math.max(top - y0, part ? bulk.get(seed)! : 0), floating, spire: roof === Roof.Dome || roof === Roof.Onion || (part && b.roofHeight[i] > Math.sqrt(area) * 1.2) });
    if (!part && type === BType.Small && (fl & (BFlag.Historic | BFlag.Monument)) === BFlag.Historic) { f.blind = true; f.parapet = 0; f.roof = dim(f.wall, 1.03); } // foundations and free-standing old walls: solid masonry
    const plan = new RoofPlan({ rings, roof, top, rise, axis: b.axis[i], near, trim: near && !part && !(dense && area < 70), part, canopy: type === BType.Roof, band, overhang: part ? 0.12 : type === BType.House ? 0.5 : 0.38, parapet: Math.min(f.parapet, (top - y0) * 0.2), roofRgb: f.roof, trimRgb: f.trim, wallRgb: f.wall, capRgb: f.lid ? f.roof : mix(f.roof, 0xd9dcdc, 0.5), roofPart: f.lid, wallPart: f.skin, gableFront: GABLE_FRONT.has(o.country) && (!!(fl & BFlag.Historic) || (o.country !== 'DE' && area < 180)) });
    const q: House = { i, dense, part, type, f, plan, rings, y0, base: floating ? bottom : b.groundMin[i] - 0.6, bottom, floating, main, door, seed, r, area, size: area * (top - q0(bottom, y0)), fl, mansard: band > 0 && plan.kind === 'band' }; list.push(q);
    if (type !== BType.Roof && plan.kind !== 'skillion') for (const g of rings) { const p = g.p, m = g.fl.length; for (let k = 0; k < m; k++) if (g.fl[k] & Edge.Party) { const j = (k + 1) % m; party.add(i, p[k * 2], p[k * 2 + 1], p[j * 2], p[j * 2 + 1], q.base, plan.eave); } }
  }
  let cut = -1; if (!near) list.sort((p, q) => q.size - p.size); // the big ones first: from very far they are enough (world/herd.ts)
  for (const q of list) { if (q.size < BIG && cut < 0) cut = s.ni; if (q.type === BType.Roof && !q.part) canopy(s, q, gy, near); else house(s, q, gy, near, party, st); }
  const mesh = s.done(); if (mesh) mesh.cut = near || cut < 0 ? s.ni : Math.max(cut, Math.floor(s.ni / 6) * 3); return { mesh, houses: list.length, ms: performance.now() - t0 };
}

/** corners of one ring: the Louvre has 720, a cave of a data error more */
const MOST = 6000, NX = new Float32Array(MOST), NZ = new Float32Array(MOST);
function house(s: Shell, q: House, gy: (x: number, z: number) => number, near: boolean, party: Party, st: StyleProfile) {
  const { f, plan, y0, base, floating } = q, H = plan.eave - y0, bit = ((q.seed & 3) * Bit.Seed) | (f.lit === 1 ? Bit.Lit : f.lit === 2 ? Bit.Dark : 0), count = new Map<number, number>();
  q.rings.forEach((g, ri) => {
    const p = g.p, m = g.fl.length; if (m > MOST) return;
    for (let k = 0; k < m; k++) { const j = (k + 1) % m, dx = p[j * 2] - p[k * 2], dz = p[j * 2 + 1] - p[k * 2 + 1], L = Math.hypot(dx, dz) || 1; NX[k] = dz / L; NZ[k] = -dx / L; }
    for (let k = 0; k < m; k++) {
      const j = (k + 1) % m, ax = p[k * 2], az = p[k * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.02) continue; const ya = plan.wallTop(ax, az), yb = plan.wallTop(bx, bz), blind = (g.fl[k] & Edge.Party) !== 0, shop = (g.fl[k] & Edge.Shop) !== 0 && !floating, street = (g.fl[k] & (Edge.Street | Edge.Main)) !== 0;
      if (blind && !floating && party.covered(q.i, ax, az, bx, bz, base) > Math.max(ya, yb) - (near ? 0.25 : 0.7)) continue;
      let n = f.blind || blind ? 0 : bays(f, L), nf = f.nf, yw = y0; const ground = shop && n ? Ground.Shop : f.ground === Ground.Shop || (f.ground === Ground.Lobby && !street) ? Ground.Same : f.ground;
      if (n && !floating) { const low = Math.min(gy(ax, az), gy(bx, bz)), k0 = Math.floor((y0 - low) / f.fh + 0.12); if (k0 > 0) { nf += k0; yw -= k0 * f.fh; } } // the street falls away: more storeys on that side
      if (n) count.set(ri * MOST + k, n); const isMain = k === q.main && ri === 0 && n > 0 && !floating && (!q.part || (g.fl[k] & Edge.Main) !== 0) && f.win !== Win.Curtain && yw === y0, door = isMain ? clamp(Math.floor(q.door * n), 0, n - 1) : -1;
      // round towers and apses: soft across the corners, without lines
      const pk = (k + m - 1) % m, softA = NX[k] * NX[pk] + NZ[k] * NZ[pk] > 0.84, softB = NX[k] * NX[j] + NZ[k] * NZ[j] > 0.84, N = (soft: boolean, i: number): [number, number] => { if (!soft) return [NX[k], NZ[k]]; const x = NX[k] + NX[i], z = NZ[k] + NZ[i], l = Math.hypot(x, z); return [x / l, z / l]; }, [nax, naz] = N(softA, pk), [nbx, nbz] = N(softB, j);
      words(s.w, f, n, nf, ground, door, bit | (softB ? Bit.NoLeft : 0) | (softA ? Bit.NoRight : 0)); s.ink(f.wall, f.skin);
      const v = base - yw + V0, kf = floating ? 1 : 0.9; s.q(s.v(bx, base, bz, nbx, 0, nbz, 0, L, yb - base, v, kf), s.v(ax, base, az, nax, 0, naz, L, 0, ya - base, v, kf), s.v(ax, ya, az, nax, 0, naz, L, 0, 0, ya - yw + V0), s.v(bx, yb, bz, nbx, 0, nbz, 0, L, 0, yb - yw + V0));
      if (near && shop && n && L > 2.6 && q.r() < 0.3 + st.awnings * 0.5 && yw === y0) awning(s, bx, bz, ax, az, L, NX[k], NZ[k], y0 + f.gh - 0.3, BAND[f.band]);
    }
  });
  if (floating && q.bottom - gyMin(q, gy) > 1.5 && near) { s.w.fill(0); s.ink(dim(f.wall, 0.9)); plan.soffit(s, q.bottom); }
  plan.emit(s, (ri, k, P) => { // gable wall: goes on where the wall ends, maybe with a window under the ridge
    const g = q.rings[ri], m = g.fl.length, j = (k + 1) % m, ax = g.p[k * 2], az = g.p[k * 2 + 1], bx = g.p[j * 2], bz = g.p[j * 2 + 1], L = Math.hypot(bx - ax, bz - az) || 1, nx = (bz - az) / L, nz = -(bx - ax) / L, n = P.length / 3, attic = !f.blind && !(g.fl[k] & Edge.Party) && !q.mansard && plan.rise > 2.5 && L > 4.5;
    words(s.w, f, attic ? 1 : 0, 2, Ground.None, -1, bit); s.w[1] = Math.round(Math.min(plan.rise * 0.72, 3.2) * 50); s.w[2] = 0; s.w[5] = 50; s.ink(f.wall, f.skin);
    const id = s.nv; for (let i = 0; i < n; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], u = clamp(-((x - bx) * (bx - ax) + (z - bz) * (bz - az)) / L, 0, L); s.v(x, y, z, nx, 0, nz, u, L - u, FAR, y - plan.eave + V0); } for (let i = 1; i + 1 < n; i++) s.t(id, id + i, id + i + 1);
  }, (ri, k, c, nx, ny, nz) => { // steep attic: a row of dormer windows over the bays of the wall
    const n = count.get(ri * MOST + k) ?? 0, L = Math.hypot(c[3] - c[0], c[5] - c[2]), sl = Math.hypot(plan.rise, 0.95), t = Math.min(0.95, L * 0.3); words(s.w, f, n, 2, Ground.None, -1, bit | Bit.NoLeft | Bit.NoRight); s.w[1] = Math.round(Math.min(5, plan.rise) * 50); s.w[2] = 0; s.ink(f.roof);
    s.q(s.v(c[0], c[1], c[2], nx, ny, nz, 0, L, sl, V0), s.v(c[3], c[4], c[5], nx, ny, nz, L, 0, sl, V0), s.v(c[6], c[7], c[8], nx, ny, nz, L - t, t, 0, V0 + plan.rise), s.v(c[9], c[10], c[11], nx, ny, nz, t, L - t, 0, V0 + plan.rise));
  });
  s.w.fill(0); if (near && !q.part && !(q.fl & BFlag.Plain)) extras(s, q, st);
}
const gyMin = (q: House, gy: (x: number, z: number) => number) => gy(q.plan.cx, q.plan.cz);

/** fabric over a shop window */
function awning(s: Shell, ax: number, az: number, bx: number, bz: number, L: number, nx: number, nz: number, y: number, rgb: number) {
  const e = 0.3 / L, X = (t: number, d: number) => ax + (bx - ax) * t + nx * d, Z = (t: number, d: number) => az + (bz - az) * t + nz * d, D = 1.15, y1 = y - 0.55, y2 = y1 - 0.2, l = Math.hypot(D, 0.55), W = L - 0.6, ny = D / l, no = 0.55 / l; s.w.fill(0); s.ink(rgb);
  s.q(s.v(X(e, D), y1, Z(e, D), nx * no, ny, nz * no, 0, W, l, 0), s.v(X(1 - e, D), y1, Z(1 - e, D), nx * no, ny, nz * no, W, 0, l, 0), s.v(X(1 - e, 0), y, Z(1 - e, 0), nx * no, ny, nz * no, W, 0, 0, l), s.v(X(e, 0), y, Z(e, 0), nx * no, ny, nz * no, 0, W, 0, l));
  s.ink(dim(rgb, 0.92)); s.q(s.v(X(e, D), y2, Z(e, D), nx, 0, nz, 0, W, 0.2, 0), s.v(X(1 - e, D), y2, Z(1 - e, D), nx, 0, nz, W, 0, 0.2, 0), s.v(X(1 - e, D), y1, Z(1 - e, D), nx, 0, nz, W, 0, 0, 0.2), s.v(X(e, D), y1, Z(e, D), nx, 0, nz, 0, W, 0, 0.2));
  s.ink(dim(rgb, 0.8)); s.q(s.v(X(e, 0), y - 0.12, Z(e, 0), 0, -1, 0, FAR, FAR, FAR, FAR), s.v(X(1 - e, 0), y - 0.12, Z(1 - e, 0), 0, -1, 0, FAR, FAR, FAR, FAR), s.v(X(1 - e, D), y1 - 0.02, Z(1 - e, D), 0, -1, 0, FAR, FAR, FAR, FAR), s.v(X(e, D), y1 - 0.02, Z(e, D), 0, -1, 0, FAR, FAR, FAR, FAR));
}
/** one or two plain things on a roof: stair head, plant, chimney */
function extras(s: Shell, q: House, st: StyleProfile) {
  const { plan, f, r } = q;
  if (plan.ridge && st.pitched > 0.2 && q.type !== BType.Industrial && !(q.fl & BFlag.Monument)) { if (r() < Math.max(0.35, st.chimneys ?? 0.5) * (q.dense ? 0.4 : 1)) { const g = plan.ridge, t = g[5] * (r() < 0.5 ? 0.22 : 0.78), side = r() < 0.5 ? -0.9 : 0.9; s.ink(mix(f.wall, 0xc9a08d, 0.4)); s.box(g[0] + g[3] * t - g[4] * side, g[1] - 1.1, g[2] + g[4] * t + g[3] * side, g[3], g[4], 0.75, 2.1, 0.55); } return; }
  if (Number.isNaN(plan.deck) || q.area < 110 || plan.eave - q.y0 < 8) return; const h = plan.o.axis, tx = Math.sin(h), tz = -Math.cos(h), y = plan.deck, in_ = (x: number, z: number, m: number) => [[-m, -m], [m, -m], [m, m], [-m, m]].every(([u, v]) => inside(q.rings, x + tx * u - tz * v, z + tz * u + tx * v));
  s.ink(mix(f.wall, 0xe4e4e0, 0.4)); const k = Math.min(6, 1 + Math.floor(q.area / 420)), w = Math.sqrt(q.area); let made = 0;
  for (let i = 0; i < k * 3 && made < k; i++) { const u = (r() - 0.5) * w * 0.8, v = (r() - 0.5) * w * 0.55, x = plan.cx + tx * u - tz * v, z = plan.cz + tz * u + tx * v, big = made === 0; if (!in_(x, z, big ? 3.1 : 2.4)) continue; s.box(x, y, z, tx, tz, big ? 4.4 : 3, big ? 2.5 : 1.3, big ? 3 : 2); made++; }
}
function inside(rings: Ring[], x: number, z: number): boolean { let c = false; for (const g of rings) { const p = g.p; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; } return c; }

/** petrol station roofs, bus terminals, market halls: a slab on posts */
function canopy(s: Shell, q: House, gy: (x: number, z: number) => number, near: boolean) {
  const { plan, f } = q, top = plan.o.top, th = Math.min(0.5, (top - q.y0) * 0.2), lo = plan.eave - th, p = q.rings[0].p, n = p.length / 2; plan.emit(s, () => {}, () => {}); s.w.fill(0); s.ink(f.trim); plan.soffit(s, lo);
  for (let k = 0; k < n; k++) { const j = (k + 1) % n, ax = p[k * 2], az = p[k * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.02) continue; s.ink(f.trim); s.strip(ax, az, bx, bz, lo, plan.wallTop(ax, az), plan.wallTop(bx, bz), { foot: true });
    if (!near || L < 2.5 || plan.rise > 12) continue; const m = Math.max(1, Math.round(L / 7)); s.ink(0xb9bfc3); for (let i = 0; i < m; i++) { const t = (i + 0.02) / m, x = ax + (bx - ax) * t + (plan.cx - ax) * 0.06, z = az + (bz - az) * t + (plan.cz - az) * 0.06, g = gy(x, z) - 0.3; if (lo - g > 26) break; s.box(x, g, z, 1, 0, 0.26, lo - g, 0.26); } }
}
