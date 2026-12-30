/** A station hall as a site model: island platform under a wide white vault, a deck with ticket gates over one end, stairs to the street. Built once per train length. */
import * as THREE from 'three';
import { VEHICLES, type VehicleKind } from '../../contracts';
import { C, Kit, Part, type Look, type P3 } from '../kit';
import { PrintQuads } from './prints';
import { bore, boreArc, DECK, EXIT, GATE_X, PLATFORM, STAIR, Vault, ZC, type V2 } from './space';

/** colours of the hall; the line colour comes in as tint, daylight at the top of the stairs as second tint */
const H = { vault: 0xfcfcfa, rib: 0xffffff, wall: 0xe9e7e0, low: 0xcfd2d2, floor: 0xdcd9d1, stair: 0xe3e0d8, riser: 0xb9bdc0, bed: 0x59626d, sleeper: 0x7b848e, pit: 0x868f99, hole: 0x39414c, dark: C.dark, lamp: 0xfffaf0, pane: 0xb9d2de } as const;
const TINT: Look = { part: Part.Tint }, GLOW: Look = { part: Part.Glow, edge: false }, BARE: Look = { edge: false };
export interface HallGeometry { solid: THREE.BufferGeometry; glass: THREE.BufferGeometry; prints: THREE.BufferGeometry; step: THREE.BufferGeometry; half: number; benches: number[]; triangles: number }
const store = new Map<string, HallGeometry>();
const name = (kind: VehicleKind, length: number) => `${kind}|${length.toFixed(1)}`;
export function hallGeometry(kind: VehicleKind, length: number): HallGeometry { const k = name(kind, length); let g = store.get(k); if (!g) { const b = build(kind, length); let r = b.next(); while (!r.done) r = b.next(); store.set(k, (g = r.value)); } return g; }
/** the same in slices of a few milliseconds, so that the picture does not stop while a station is built ahead of the traveller */
export async function prepareHall(kind: VehicleKind, length: number): Promise<void> { const k = name(kind, length); if (store.has(k)) return; const b = build(kind, length); for (let t = performance.now(); ; ) { const r = b.next(); if (r.done) { store.set(k, r.value); return; } if (performance.now() - t > 6) { await new Promise((ok) => setTimeout(ok, 0)); t = performance.now(); } } }

function* build(kind: VehicleKind, length: number): Generator<void, HallGeometry> {
  const spec = VEHICLES[kind], B = bore(kind), t = spec.width / 2 + 0.08, V = new Vault(t, B.r + 0.25), h = length / 2, yr = -spec.floor, bed = yr + B.bed, D = DECK.y, X1 = DECK.end, xd = Math.min(h, DECK.x), short = h < DECK.x, tracks = [-t, PLATFORM + t], b = new Kit(), g = new Kit(), s = new PrintQuads(), z0 = V.z0, z1 = V.z1;
  // --- flat faces, named after the way they look ---
  type F = Look & { lines?: readonly boolean[] };
  const up = (x0: number, a0: number, x1: number, a1: number, y: number, c: number, o: F = {}) => b.face([[x0, y, a1], [x1, y, a1], [x1, y, a0], [x0, y, a0]], c, o), down = (x0: number, a0: number, x1: number, a1: number, y: number, c: number, o: F = {}) => b.face([[x0, y, a0], [x1, y, a0], [x1, y, a1], [x0, y, a1]], c, o);
  const wz = (x0: number, x1: number, y0: number, y1: number, z: number, d: number, c: number, o: F = {}) => b.face(d > 0 ? [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]] : [[x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]], c, o), wx = (a0: number, a1: number, y0: number, y1: number, x: number, d: number, c: number, o: F = {}) => b.face(d > 0 ? [[x, y0, a1], [x, y0, a0], [x, y1, a0], [x, y1, a1]] : [[x, y0, a0], [x, y0, a1], [x, y1, a1], [x, y1, a0]], c, o);
  const bar = (x0: number, y0: number, a0: number, x1: number, y1: number, a1: number, c: number, o: Look & { skip?: string } = {}) => b.box(x1 - x0, y1 - y0, a1 - a0, (x0 + x1) / 2, y0, (a0 + a1) / 2, c, { grad: 0, ...o });
  /** beam with sloping top and bottom between x0 and x1 */
  const slab = (x0: number, x1: number, lo0: number, hi0: number, lo1: number, hi1: number, a0: number, a1: number, c: number, o: Look = {}) => { const A: P3[] = [[x0, lo0, a0], [x1, lo1, a0], [x1, hi1, a0], [x0, hi0, a0]], E = A.map((q): P3 => [q[0], q[1], a1]); b.face([A[1], A[0], A[3], A[2]], c, o).face(E, c, o).face([E[3], E[2], A[2], A[3]], c, o).face([A[0], A[1], E[1], E[0]], c, o).face([A[0], E[0], E[3], A[3]], c, o).face([E[1], A[1], A[2], E[2]], c, o); };
  /** strip between two rows of points, seen from `eye` */
  const ribbon = (p: readonly P3[], q: readonly P3[], c: number, eye: P3, o: F = {}) => { for (let i = 0; i < p.length - 1; i++) { const a = p[i], e = p[i + 1], f = q[i + 1], k = q[i], u = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], v = [k[0] - a[0], k[1] - a[1], k[2] - a[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], see = n[0] * (eye[0] - a[0]) + n[1] * (eye[1] - a[1]) + n[2] * (eye[2] - a[2]) > 0; b.face(see ? [a, e, f, k] : [e, a, k, f], c, { lines: [true, false, true, false], ...o }); } };
  const pane = (q: P3[]) => g.face(q, H.pane, { lines: [true, false, true, false] }).face([...q].reverse(), H.pane, BARE);

  // --- tracks ---
  for (const z of tracks) {
    up(-h, z < 0 ? z0 : PLATFORM, h, z < 0 ? 0 : z1, bed, H.bed, BARE); for (const e of [-1, 1]) up(e < 0 ? -h - 14 : h, z - 2.4, e < 0 ? -h : h + 14, z + 2.4, bed - 0.02, H.hole, BARE);
    for (let x = -h + 0.4; x < h - 0.3; x += 0.8) up(x, z - 1.15, x + 0.24, z + 1.15, bed + 0.012, H.sleeper, BARE);
    for (const q of [-0.755, 0.755]) bar(-h, bed, z + q - 0.036, h, yr, z + q + 0.036, C.steel, { skip: 'blr' });
    // dark sleeves behind the portals: the running tunnel is drawn inside them, the other bore has nothing else
    const A = boreArc(B, 14, 0.05); for (const e of [-1, 1]) { ribbon(A.map((q): P3 => [e * h, yr + q[1], z + q[0]]), A.map((q): P3 => [e * (h + 14), yr + q[1], z + q[0]]), H.hole, [e * (h + 7), yr + B.cy, z], BARE); if (z > 0) wx(z - 3.4, z + 3.4, bed - 0.1, yr + B.cy + B.r + 0.5, e * (h + 14), -e, H.hole, BARE); }
  }
  yield;
  // --- platform: slabs of 4 m, amber line along both edges ---
  const nb = Math.round((X1 + h) / 4), L = (X1 + h) / nb, np = Math.max(2, Math.round((2 * h) / 4)), Lp = (2 * h) / np;
  for (const [z, d] of [[0, 1], [PLATFORM, -1]] as const) {
    const q = (a: number, c: number, k: number, o: F = {}) => up(-h, Math.min(z + d * a, z + d * c), h, Math.max(z + d * a, z + d * c), 0, k, o); q(0, 0.42, H.rib); q(0.42, 0.6, C.amber); q(0.6, 1.1, H.floor, BARE);
    wz(-h, h, -0.2, 0, z, -d, H.rib); if (d > 0) down(-h, 0, h, 0.42, -0.2, H.pit, BARE); else down(-h, PLATFORM - 0.42, h, PLATFORM, -0.2, H.pit, BARE); wz(-h, h, bed, -0.2, z + d * 0.42, -d, H.pit, BARE);
  }
  for (let i = 0; i < np; i++) for (const [a, c] of [[1.1, ZC], [ZC, PLATFORM - 1.1]]) up(-h + i * Lp, a, -h + (i + 1) * Lp, c, 0, H.floor);
  // --- walls across the tracks with the band of the line, vault with ribs ---
  for (const [z, d] of [[z0, 1], [z1, -1]] as const) {
    wz(-h, h, bed, 0.1, z, d, H.low, BARE); for (let i = 0; i < np; i++) wz(-h + i * Lp, -h + (i + 1) * Lp, 0.1, 1.72, z, d, H.wall); wz(-h, h, 1.72, V.spring - 0.12, z, d, 0xffffff, TINT);
    bar(-h, V.spring - 0.12, Math.min(z, z + d * 0.14), h, V.spring, Math.max(z, z + d * 0.14), H.rib, { skip: 'lr' });
  }
  if (h > X1) for (const [z, d] of [[z0, 1], [z1, -1]] as const) wz(X1 - 0.1, h, V.spring, DECK.under, z, d, H.wall, BARE); // under the ticket hall, where the vault has ended
  yield;
  const P = (a: readonly V2[], x: number) => a.map((q): P3 => [x, q[1], q[0]]), arc = V.arc(14), rib = V.arc(14, 0.13), nrm = arc.map((_, i): P3 => { const a = arc[Math.max(0, i - 1)], c = arc[Math.min(14, i + 1)], dz = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(dz, dy) || 1; return [0, dz / l, -dy / l]; });
  const vault = (p: readonly V2[], x0: number, x1: number, c: number, o: F = {}) => { const a = P(p, x0), e = P(p, x1); for (let i = 0; i < 14; i++) b.face([e[i], a[i], a[i + 1], e[i + 1]], c, { lines: [false, true, false, true], ...o, normals: [nrm[i], nrm[i], nrm[i + 1], nrm[i + 1]] }); };
  for (let i = 0; i < nb; i++) vault(arc, -h + i * L, -h + (i + 1) * L, H.vault, BARE);
  for (let i = 0; i <= nb; i++) { const x = -h + i * L, a = i ? x - 0.15 : x, c = i < nb ? x + 0.15 : x; vault(rib, a, c, H.rib); for (const [q, o] of [[a, a - 1], [c, c + 1]]) ribbon(P(rib, q), P(arc, q), H.rib, [o, 5, ZC], BARE); }
  yield;
  // two long lamps under the crown
  const lamp = (x0: number, x1: number, y: number, z: number) => { bar(x0, y, z - 0.2, x1, y + 0.12, z + 0.2, H.rib); down(x0 + 0.05, z - 0.14, x1 - 0.05, z + 0.14, y - 0.01, H.lamp, GLOW); }, rowZ = 3.4, rowY = V.y(ZC + rowZ) - 0.42;
  for (const d of [-1, 1]) { lamp(-h + 0.4, X1 - 0.4, rowY, ZC + d * rowZ); for (let i = 1; i < nb; i += 2) bar(-h + i * L - 0.02, rowY + 0.1, ZC + d * rowZ - 0.02, -h + i * L + 0.02, rowY + 0.5, ZC + d * rowZ + 0.02, H.rib, { edge: false, skip: 'tb' }); }

  yield;
  // --- end walls: outline (z, y) with holes ---
  const wall = (o: readonly V2[], holes: readonly (readonly V2[])[], x: number, d: number, c: number, k: Look = BARE) => { const v = (l: readonly V2[]) => l.map((q) => new THREE.Vector2(q[0], q[1])), O = v(o), I = holes.map(v); if (THREE.ShapeUtils.isClockWise(O)) O.reverse(); for (const q of I) if (!THREE.ShapeUtils.isClockWise(q)) q.reverse(); const all = [...O, ...I.flat()]; for (const f of THREE.ShapeUtils.triangulateShape(O, I)) { const p = f.map((j): P3 => [x, all[j].y, all[j].x]), n = (p[1][1] - p[0][1]) * (p[2][2] - p[0][2]) - (p[1][2] - p[0][2]) * (p[2][1] - p[0][1]); b.face(n * d > 0 ? p : p.reverse(), c, k); } };
  const outline = (y0: number, top: number | null): V2[] => { const A = V.arc(24); if (top === null) return [[z1, y0], ...A, [z0, y0]]; const half = V.half(top); return [[z1, y0], ...A.filter((q) => q[0] > ZC && q[1] < top - 0.01), [ZC + half, top], [ZC - half, top], ...A.filter((q) => q[0] < ZC && q[1] < top - 0.01), [z0, y0]]; };
  const hole = (z: number, grow = -0.1): V2[] => boreArc(B, 18, grow).map((q): V2 => [z + q[0], yr + q[1]]);
  const portal = (x: number, d: number) => { for (const z of tracks) { const a = boreArc(B, 18, -0.1), c = boreArc(B, 18, 0.2), m = (q: readonly V2[], o: number): P3[] => q.map((v): P3 => [x + d * o, yr + v[1], z + v[0]]); ribbon(m(a, 0.08), m(c, 0.08), 0xffffff, [x + d * 9, 1, z], TINT); ribbon(m(c, 0), m(c, 0.08), 0xffffff, [x + d * 0.04, yr + 30, z], { ...TINT, edge: false }); ribbon(m(a, -0.3), m(a, 0.08), H.pit, [x, yr + B.cy, z], BARE); } };
  wall(outline(bed - 0.25, null), tracks.map((z) => hole(z)), -h, 1, H.wall); portal(-h, 1);
  if (short) { const o = outline(bed - 0.25, DECK.under), cut = (lo: number, hi: number): V2[] => { const q = o.filter((v) => v[0] >= lo && v[0] <= hi); return lo < 0 ? [[hi, bed - 0.25], [hi, DECK.under], ...q] : [...q, [lo, DECK.under], [lo, bed - 0.25]]; }; wall(cut(-99, STAIR.block0), [hole(tracks[0])], h, -1, H.wall); wall(cut(STAIR.block1, 99), [hole(tracks[1])], h, -1, H.wall); }
  else wall(outline(bed - 0.25, DECK.under), tracks.map((z) => hole(z)), h, -1, H.wall); portal(h, -1);
  const e0 = EXIT.z0, e1 = EXIT.z1, eh = D + EXIT.h, half5 = V.half(D); wall([[ZC + half5, D], ...V.arc(24).filter((q) => q[1] > D), [ZC - half5, D], [e0, D], [e0, eh], [e1, eh], [e1, D]], [], X1, -1, H.wall);
  bar(X1 - 0.06, D, e0 - 0.18, X1 + 0.02, eh + 0.18, e0, 0xffffff, TINT); bar(X1 - 0.06, D, e1, X1 + 0.02, eh + 0.18, e1 + 0.18, 0xffffff, TINT); bar(X1 - 0.06, eh, e0, X1 + 0.02, eh + 0.18, e1, 0xffffff, TINT);

  yield;
  // --- deck ---
  const xe = Math.max(h, X1), ds = (x0: number, x1: number, a0: number, a1: number) => { if (x1 - x0 < 0.05) return; const n = Math.max(1, Math.round((x1 - x0) / 4)), l = (x1 - x0) / n; for (let i = 0; i < n; i++) up(x0 + i * l, a0, x0 + (i + 1) * l, a1, D, H.floor); down(x0, a0, x1, a1, DECK.under, H.vault); };
  ds(DECK.x, xe, z0, z1); if (short) { ds(xd, DECK.x, z0, STAIR.block0); ds(xd, DECK.x, STAIR.block1, z1); for (const [z, d] of [[STAIR.block0, 1], [STAIR.block1, -1]] as const) wz(h, DECK.x, 0, D, z, d, H.wall); }
  const fascia = (a0: number, a1: number) => { wx(a0, a1, DECK.under, D + 0.12, xd - 0.05, -1, 0xffffff, TINT); up(xd - 0.05, a0, xd + 0.12, a1, D + 0.12, H.rib); wx(a0, a1, D, D + 0.12, xd + 0.12, 1, H.rib); down(xd - 0.05, a0, xd + 0.01, a1, DECK.under, H.rib, BARE); }; fascia(z0, STAIR.block0); fascia(STAIR.block1, z1);
  if (!short) { for (const z of [1.15, PLATFORM - 1.15]) lamp(DECK.x + 0.5, h - 0.4, 4.43, z); for (let x = DECK.x + 5; x < h - 2; x += 7) for (const z of [2.9, PLATFORM - 2.9]) { b.cyl(0.25, 0.25, DECK.under, x, 0, z, H.rib, { seg: 14, caps: false }); b.cyl(0.262, 0.262, 0.3, x, 1.95, z, 0xffffff, { seg: 14, caps: false, ...TINT }); } }
  // balustrades: a pane under a rail
  const guard = (p: P3, q: P3) => { b.beam([p[0], p[1] + 1.04, p[2]], [q[0], q[1] + 1.04, q[2]], 0.05, C.shade); const n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[2] - p[2]) / 2.2)); for (let k = 0; k <= n; k++) { const f = k / n; b.box(0.04, 1.04, 0.04, p[0] + (q[0] - p[0]) * f, p[1], p[2] + (q[2] - p[2]) * f, C.shade, { edge: false, skip: 'tb' }); } pane([[p[0], p[1] + 0.12, p[2]], [q[0], q[1] + 0.12, q[2]], [q[0], q[1] + 1, q[2]], [p[0], p[1] + 1, p[2]]]); };
  const gz = V.half(6.2); guard([xd + 0.05, D, ZC - gz], [xd + 0.05, D, STAIR.block0 - 0.05]); guard([xd + 0.05, D, STAIR.block1 + 0.05], [xd + 0.05, D, ZC + gz]); if (short) for (const z of [STAIR.block0 - 0.05, STAIR.block1 + 0.05]) guard([xd + 0.05, D, z], [DECK.x, D, z]);

  yield;
  // --- stairs: the centre of every tread lies on the straight line between the anchors ---
  const N = 30, rise = D / N, run = (STAIR.x1 - STAIR.x0) / N, flight = (x: number, y: number, n: number, a0: number, a1: number) => { for (let k = 1; k <= n; k++) { const x0 = x + (k - 0.5) * run, y1 = y + k * rise; wx(a0, a1, y1 - rise, y1, x0, -1, H.riser, BARE); up(x0, a0, x0 + run, a1, y1, H.stair, { lines: [false, false, false, true] }); } };
  flight(STAIR.x0, 0, N, STAIR.z0, STAIR.z1); for (const [x, y] of [[STAIR.x0 - 0.75, 0.004], [STAIR.x1 + 0.3, D + 0.004]]) up(x, STAIR.z0, x + 0.45, STAIR.z1, y, C.amber);
  const cheek = (a0: number, a1: number, lift: number) => { slab(19.55, 20, 0, lift, 0, lift, a0, a1, H.wall); slab(20, 30.15, 0, lift, 0, D + lift + 0.075, a0, a1, H.wall); }; cheek(STAIR.block0, STAIR.z0, 0.22); cheek(STAIR.z1, STAIR.esc[0] - 0.61, 0.22); cheek(STAIR.esc[1] + 0.61, STAIR.block1, 0.3); if (!short) wx(STAIR.block0, STAIR.block1, 0, DECK.under, 30.15, 1, H.wall);
  for (const z of [STAIR.z0 + 0.07, STAIR.z1 - 0.07]) { b.beam([19.5, 0.92, z], [20, 0.92, z], 0.045, C.shade).beam([20, 0.92, z], [30, D + 0.92, z], 0.045, C.shade).beam([30, D + 0.92, z], [30.5, D + 0.92, z], 0.045, C.shade); for (let k = 0; k <= 5; k++) b.box(0.03, 0.75, 0.03, 20 + k * 2, k + 0.17, z, C.shade, { edge: false }); }
  for (const z of STAIR.esc) { // escalators
    for (const e of [-1, 1]) { const a = z + e * 0.52 - 0.08, c = a + 0.16, m = z + e * 0.52; slab(18.75, 20, 0, 0.2, 0, 0.2, a, c, C.clay2); slab(20, 30, 0, 0.2, 5, 5.2, a, c, C.clay2); slab(30, 31.25, 5, 5.2, 5, 5.2, a, c, C.clay2);
      b.beam([18.6, 0.98, m], [20, 0.98, m], 0.075, C.black, BARE).beam([20, 0.98, m], [30, 5.98, m], 0.075, C.black, BARE).beam([30, 5.98, m], [31.4, 5.98, m], 0.075, C.black, BARE); for (const [x, y] of [[18.6, 0.2], [31.4, 5.2]]) b.box(0.075, 0.82, 0.075, x, y, m, C.black, BARE);
      for (const [x0, y0, x1, y1] of [[18.64, 0, 20, 0], [20, 0, 30, 5], [30, 5, 31.36, 5]]) pane([[x0, y0 + 0.2, m], [x1, y1 + 0.2, m], [x1, y1 + 0.94, m], [x0, y0 + 0.94, m]]); }
    slab(20.1, 30.1, 0, 0.01, 0, 5.01, z - 0.44, z + 0.44, H.dark, BARE); for (const [a, c, y] of [[18.75, 20.02, 0.006], [29.95, 31.2, D + 0.006]]) up(a, z - 0.43, c, z + 0.43, y, H.dark); for (const [x, y, u] of [[18.72, 0.1, 0], [31.28, D + 0.1, 1]]) bar(x - 0.03, y - 0.06, z - 0.6, x + 0.03, y + 0.06, z - 0.44, (z === STAIR.esc[1]) === (u === 0) ? C.cyan : C.coral, GLOW);
  }

  yield;
  // --- ticket gates: the lane of the anchors stands open ---
  const lanes = [-1, 0, 1, 2, 3, 4, 5], lane = (k: number) => 3.4 + k * 0.92, cabs = [...lanes.map((k) => lane(k) - 0.46), lane(5) + 0.46], G = GATE_X;
  for (const [i, z] of cabs.entries()) {
    b.box(1.56, 0.94, 0.22, G, D, z, C.white).box(1.6, 0.06, 0.25, G, D + 0.94, z, H.dark);
    for (const d of [1, -1]) { if ((d > 0 && i === cabs.length - 1) || (d < 0 && i === 0)) continue; const lit = (d > 0 ? i : i - 1) === 1 ? C.cyan : (d > 0 ? i : i - 1) % 3 === 1 ? C.cyan : C.coral; up(G + d * 0.62 - 0.08, z - 0.08, G + d * 0.62 + 0.08, z + 0.08, D + 1.004, C.sky, GLOW); wx(z - 0.06, z + 0.06, D + 0.72, D + 0.84, G + d * 0.784, d, lit, GLOW); }
  }
  for (const k of lanes) if (k !== 0) for (const d of [-1, 1]) { const z = lane(k); pane([[G, D + 0.25, z + d * 0.34], [G, D + 0.25, z + d * 0.03], [G, D + 0.98, z + d * 0.08], [G, D + 0.98, z + d * 0.34]]); }
  for (const d of [-1, 1]) guard([G, D, d < 0 ? cabs[0] - 0.14 : cabs[cabs.length - 1] + 0.14], [G, D, ZC + d * gz]);
  // --- ticket machines, signs of the ticket hall ---
  for (const z of [9.15, 10.1, 11.05]) { bar(X1 - 0.5, D, z - 0.4, X1, D + 1.86, z + 0.4, 0xffffff, TINT); const x = X1 - 0.5; wx(z - 0.3, z + 0.3, D + 1.05, D + 1.6, x - 0.01, -1, C.navy); wx(z - 0.24, z + 0.24, D + 1.11, D + 1.54, x - 0.015, -1, C.sky, GLOW); }
  const board = (k: Parameters<PrintQuads['add']>[0], x: number, y: number, z: number, w: number, hh: number, f: '+x' | '-x' | '+z' | '-z', c: number = C.navy) => { const d = f[0] === '+' ? 1 : -1; if (f[1] === 'z') bar(x - w / 2 - 0.05, y - hh / 2 - 0.05, Math.min(z, z + d * 0.05), x + w / 2 + 0.05, y + hh / 2 + 0.05, Math.max(z, z + d * 0.05), c); else bar(Math.min(x, x + d * 0.05), y - hh / 2 - 0.05, z - w / 2 - 0.05, Math.max(x, x + d * 0.05), y + hh / 2 + 0.05, z + w / 2 + 0.05, c); s.add(k, f[1] === 'z' ? [x, y, z + d * 0.056] : [x + d * 0.056, y, z], w, hh, f); };
  board('line', X1, D + 1.75, -1.2, 3.6, 0.74, '-x', C.white); s.add('word', [X1 - 0.03, eh + 0.48, ZC + 0.35], 2.14, 0.55, '-x'); s.add('badge', [X1 - 0.03, eh + 0.48, ZC - 1.06], 0.55, 0.55, '-x');

  yield;
  // --- stairs to the street, daylight at the top ---
  const n2 = Math.round(EXIT.rise / rise), sx = X1 + 0.35, x2 = sx + (n2 + 0.5) * run, yt = D + n2 * rise, x3 = x2 + 1.2; up(X1 - 0.02, e0, sx + 0.5 * run + 0.01, e1, D, H.floor); flight(sx, D, n2, e0, e1); up(x2, e0, x3, e1, yt + 0.001, H.floor);
  for (const [z, d] of [[e0, 1], [e1, -1]] as const) { const q: P3[] = [[X1, D, z], [x3, yt - 0.4, z], [x3, yt + EXIT.h, z], [X1, eh, z]]; b.face(d > 0 ? q : [q[1], q[0], q[3], q[2]], H.wall); wz(X1, sx + 1, D, D + 0.5, z, d, H.wall, BARE); }
  b.face([[X1, eh, e0], [x3, yt + EXIT.h, e0], [x3, yt + EXIT.h, e1], [X1, eh, e1]], H.vault); wx(e0, e1, yt - 0.1, yt + EXIT.h + 0.1, x3, -1, 0xffffff, { part: Part.Tint2, edge: false });
  for (const z of [e0 + 0.08, 5.2, e1 - 0.08]) b.beam([X1 + 0.1, D + 0.95, z], [sx, D + 0.95, z], 0.045, C.shade).beam([sx, D + 0.95, z], [x2, yt + 0.95, z], 0.045, C.shade).beam([x2, yt + 0.95, z], [x3, yt + 0.95, z], 0.045, C.shade); for (let k = 0; k <= 6; k++) b.box(0.04, 0.95, 0.04, sx + (x2 - sx) * k / 6, D + (yt - D) * k / 6, 5.2, C.shade, BARE);
  for (const z of [ZC - 1.6, ZC + 1.6]) { const a = 0.06, c = 0.94, X = (f: number) => X1 + (x3 - X1) * f, Y = (f: number) => eh + (yt - D) * f - 0.03; b.face([[X(a), Y(a), z - 0.09], [X(c), Y(c), z - 0.09], [X(c), Y(c), z + 0.09], [X(a), Y(a), z + 0.09]], H.lamp, GLOW); }

  yield;
  // --- furniture: a lit beam on slim columns, boards, benches ---
  const cols: number[] = [], benches: number[] = []; for (let x = 6; x > -h + 4; x -= 12) cols.push(x); const bx0 = Math.max(-h + 2.5, cols[cols.length - 1] - 5), bx1 = Math.min(14.5, h - 4);
  bar(bx0, 3.3, ZC - 0.26, bx1, 3.6, ZC + 0.26, H.rib); down(bx0 + 0.1, ZC - 0.12, bx1 - 0.1, ZC + 0.12, 3.29, H.lamp, GLOW); for (const d of [-1, 1]) wz(bx0, bx1, 3.3, 3.38, ZC + d * 0.264, d, 0xffffff, TINT);
  for (const x of cols) {
    b.cyl(0.15, 0.13, 3.3, x, 0, ZC, H.rib, { seg: 14, caps: false }).cyl(0.23, 0.23, 0.12, x, 0, ZC, H.dark, { seg: 14 });
    const c = x + 6 > bx1 ? x : x + 6; bar(c - 1.5, 2.78, ZC - 0.05, c + 1.5, 3.26, ZC + 0.05, C.navy); s.add('name', [c, 3.02, ZC + 0.056], 2.96, 0.38, '+z'); s.add('name', [c, 3.02, ZC - 0.056], 2.96, 0.38, '-z');
    const cx = x - 3.1; if (cx > -h + 3) for (const d of [-1, 1]) { const z = ZC + d * 2.05; bar(cx - 0.05, 2.76, z - 1.19, cx + 0.05, 3.2, z + 1.19, C.navy); s.add('outL', [cx + 0.056, 2.98, z], 2.3, 0.413, '+x'); s.add('outR', [cx - 0.056, 2.98, z], 2.3, 0.413, '-x'); bar(cx - 0.05, 3.42, Math.min(ZC, ZC + d * 3.1), cx + 0.05, 3.5, Math.max(ZC, ZC + d * 3.1), H.rib); for (const o of [1.1, 3.0]) bar(cx - 0.015, 3.18, ZC + d * o - 0.015, cx + 0.015, 3.44, ZC + d * o + 0.015, C.shade, BARE); }
    const q = x - 8.6; if (q > -h + 4) { benches.push(q); for (const d of [-1, 1]) { bar(q - 1.1, 0.4, ZC + Math.min(d * 0.1, d * 0.54), q + 1.1, 0.46, ZC + Math.max(d * 0.1, d * 0.54), C.timber); bar(q - 1.1, 0.56, ZC + Math.min(d * 0.03, d * 0.07), q + 1.1, 0.84, ZC + Math.max(d * 0.03, d * 0.07), C.timber); } for (const o of [-0.95, 0.95]) bar(q + o - 0.03, 0, ZC - 0.5, q + o + 0.03, 0.4, ZC + 0.5, C.shade); b.cyl(0.2, 0.22, 0.8, q + 1.9, 0, ZC, C.clay2, { seg: 14 }); }
  }
  // --- boards across the tracks: name and line in turn ---
  for (const [z, f] of [[z0, '+z'], [z1, '-z']] as const) for (let k = -Math.floor((h - 4) / 9); k * 9 < h - 3; k++) if (k & 1) board('line', k * 9, 0.94, z, 4.7, 0.96, f, C.white); else board('name', k * 9, 1.0, z, 4.4, 0.567, f);
  s.add('badge', [-h + 0.03, 6.35, ZC], 1.7, 1.7, '+x'); s.add('name', [-h + 0.03, 4.95, ZC], 5.2, 0.67, '+x'); if (!short) s.add('name', [h - 0.03, 3.1, ZC], 5.2, 0.67, '-x'); for (const z of [ZC - 4.9, ZC + 4.9]) s.add('next', [xd - 0.056, 4.8, z], 2.0, 0.36, '-x');
  // escalator step, top at the origin
  const st = new Kit(); st.box(0.42, 0.3, 0.84, 0, -0.3, 0, C.dark, { grad: 0.3, skip: 'b' }).box(0.05, 0.012, 0.84, -0.19, 0, 0, C.amber, { skip: 'b', edge: false });
  yield; const solid = b.build(), glass = g.build(); for (const q of [solid, glass]) q.computeBoundingSphere(); return { solid, glass, prints: s.build(), step: st.build(), half: h, benches, triangles: b.triangles + g.triangles };
}
