/** Eiffel Tower, 1889. Leg lines follow the real taper; every member is a beam, lit plainly and warmly at night. */
import { type Builder, K, type P2, type P3, PI, rect, tint } from '../shrines/kit';

const IRON = 0xa08a6c, Y1 = 57.6, Y2 = 115.7, Y3 = 276.1;
/** outer and inner edge of a leg at height y, measured from the axis */
const O = (y: number) => (y < Y1 ? 62.45 - (62.45 - 33.4) * (y / Y1) : y < Y2 ? 33.4 * Math.exp(-(y - Y1) * 0.0097) : 19 * Math.exp(-(y - Y2) * 0.00838));
const I = (y: number) => (y < Y1 ? 37.2 - (37.2 - 18.4) * (y / Y1) : y < Y2 ? 18.4 - (18.4 - 8.6) * ((y - Y1) / (Y2 - Y1)) ** 0.9 : Math.max(0, 8.6 * (1 - (y - Y2) / 66)));

export function eiffel(b: Builder) {
  const near = b.near, mix = (a: P3, c: P3, t: number): P3 => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t];
  b.flood = 1; b.mat(K.Iron, IRON);
  /** lattice girder: two flanges and lacing in the plane given by the side vector s */
  const truss = (p: P3, q: P3, s: P3, w: number, t: number, lace = true) => {
    if (!near) { b.beam(p, q, w * 0.62, w * 0.62); return; } const L = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]), off = (r: P3, k: number): P3 => [r[0] + s[0] * k, r[1] + s[1] * k, r[2] + s[2] * k];
    b.beam(off(p, w / 2), off(q, w / 2), t, t * 1.6); b.beam(off(p, -w / 2), off(q, -w / 2), t, t * 1.6); if (!lace) return; const n = Math.max(2, Math.round(L / (w * 1.75))); for (let i = 0; i < n; i++) b.beam(off(mix(p, q, i / n), i % 2 ? w / 2 : -w / 2), off(mix(p, q, (i + 1) / n), i % 2 ? -w / 2 : w / 2), t * 0.7, t * 0.7);
  };
  /** panel between two horizontal lines: both diagonals and the upper chord */
  const panel = (a: P3, c: P3, d: P3, e: P3, w: number, t: number, lace: boolean) => { // a,c bottom left/right; d,e top right/left
    const side = (p: P3, q: P3): P3 => { const u: P3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v: P3 = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], n: P3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], g: P3 = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], s: P3 = [g[1] * n[2] - g[2] * n[1], g[2] * n[0] - g[0] * n[2], g[0] * n[1] - g[1] * n[0]], l = Math.hypot(...s) || 1; return [s[0] / l, s[1] / l, s[2] / l]; };
    truss(a, d, side(a, d), w, t, lace); truss(c, e, side(c, e), w, t, lace); truss(e, d, side(e, d), w, t, lace);
  };
  // ---- legs up to the second floor: four box girders of four chords
  const low = near ? [5, 15.5, 26, 36.5, 47, Y1] : [5, 22, 40, Y1], mid = near ? [Y1, 70, 82, 93.5, 104.5, Y2] : [Y1, 77, 97, Y2];
  for (let q = 0; q < 4; q++) b.at(0, 0, 0, (q * PI) / 2, () => {
    const C = (y: number): P3[] => { const o = O(y) - 0.5, i = I(y) + 0.5; return [[i, y, o], [o, y, o], [o, y, i], [i, y, i]]; };
    for (const ys of [low, mid]) for (let k = 0; k < ys.length - 1; k++) {
      const A = C(ys[k]), B = C(ys[k + 1]), cw = ys === low ? 1.5 - k * 0.09 : 1.05 - k * 0.05, dw = ys === low ? 1.25 : 0.95;
      for (let f = 0; f < 4; f++) { const g = (f + 1) % 4; b.beam(A[f], B[f], cw, cw); panel(A[f], A[g], B[g], B[f], dw, 0.17, true); if (near) { const m0 = mix(A[f], A[g], 0.5), m1 = mix(B[f], B[g], 0.5), l0 = mix(A[f], B[f], 0.5), l1 = mix(A[g], B[g], 0.5); b.beam(m0, m1, 0.22, 0.3); b.beam(l0, l1, 0.24, 0.34); } }
      if (near) { b.beam(mix(A[0], A[2], 0.4), mix(B[0], B[2], 0.4), 0.5, 0.7); b.beam(mix(A[0], A[2], 0.6), mix(B[0], B[2], 0.6), 0.5, 0.7); b.beam(B[0], B[2], 0.35); b.beam(B[1], B[3], 0.35); }
    }
    // masonry feet, one under each chord, square to the slope
    b.as(K.Ashlar, 0xcfc4ae, () => { const p = C(5); for (const [x, , z] of p) { const kx = x > 50 ? 1 : -1, kz = z > 50 ? 1 : -1; b.loft([{ p: rect(7.2, 7.2, x + 0.8, z + 0.8), y: -3 }, { p: rect(7.2, 7.2, x + 0.8, z + 0.8), y: 1.6 }, { p: rect(3.6, 3.6, x, z), y: 5.2 }]); b.slab(rect(3.6, 3.6, x, z), 5.2); void kx; void kz; } if (near) { const o = 65.5, i = 34.2; b.mould([[i, o], [o, o], [o, i], [i, i]], true, [[0, -2], [0, 1.1], [-0.4, 1.25], [-0.4, 1.25]]); } });
  });
  // the esplanade: the map only knows the lawn of the Champ de Mars here
  b.as(K.Paving, 0xb9b0a0, () => { b.box(0, -1.4, 0, 138, 1.57, 138, 0); });
  // ---- arches under the first floor, following the slope of the faces
  const nA = near ? 40 : 10, Ri = 37.2, Ro = 40.6, cy = 1.5, zAt = (y: number) => O(y) - 0.3;
  for (let q = 0; q < 4; q++) b.at(0, 0, 0, (q * PI) / 2, () => {
    const P = (R: number, a: number, dz = 0): P3 => { const y = cy + Math.sin(a) * R; return [Math.cos(a) * R, y, zAt(y) - dz]; };
    const a0 = 0.13, st = (PI - 2 * a0) / nA;
    for (let i = 0; i < nA; i++) {
      const a = a0 + i * st, c = a + st; for (const [R, w] of [[Ri, 0.5], [Ro, 0.42]] as const) b.beam(P(R, a), P(R, c), near ? 1.3 : 2, w); if (!near) continue;
      b.beam(P(Ri, a), P(Ro, a), 0.22); b.beam(P(Ri, a), P(Ro, c), 0.16); b.beam(P(Ri, c), P(Ro, a), 0.16); b.beam(P(Ri + 1.7, a), P(Ri + 1.7, c), 0.2);
      for (const dz of [1.6]) { b.beam(P(Ri, a, dz), P(Ri, c, dz), 0.3); b.beam(P(Ro, a, dz), P(Ro, c, dz), 0.3); b.beam(P(Ri, a, 0), P(Ri, c, dz), 0.14); }
    }
    if (near) for (let x = -26; x <= 26.01; x += 2.0) { const y = cy + Math.sqrt(Ro * Ro - x * x), t = 50.4; if (y > t - 0.6) continue; if (Math.abs(x) > I(y) + 0.6) continue; b.beam([x, y, zAt(y)], [x, t, zAt(t)], 0.17); for (let k = y + 1.6; k < t; k += 2.4) b.beam([x - 1, k, zAt(k)], [x + 1, k, zAt(k)], 0.12); }
  });
  // ---- floors
  const ring = (y0: number, y1: number, half: number, n: number) => { // lattice belt between two heights
    for (let q = 0; q < 4; q++) b.at(0, 0, 0, (q * PI) / 2, () => { const z0 = O(y0), z1 = O(y1); b.beam([-z0, y0, z0], [z0, y0, z0], 0.5, 0.7); b.beam([-z1, y1, z1], [z1, y1, z1], 0.5, 0.7); for (let i = 0; i < n; i++) { const a = -1 + (2 * i) / n, c = a + 2 / n; b.beam([a * z0, y0, z0], [c * z1, y1, z1], near ? 0.24 : 0.7); b.beam([c * z0, y0, z0], [a * z1, y1, z1], near ? 0.24 : 0.7); if (near) b.beam([a * z0, y0, z0], [a * z1, y1, z1], 0.3); } }); void half;
  };
  const deck = (y: number, half: number, hole: number, frieze: number, bays: number, roof: number) => {
    const sq = rect(half * 2, half * 2), holes = hole ? [rect(hole * 2, hole * 2)] : [];
    b.slab(sq, y, false, 1, holes); b.slab(sq, y - 0.5, true, 0.6, holes); if (hole) b.inside(() => b.mould(rect(hole * 2, hole * 2), true, [[0, y - 0.5], [0, y + (near ? 1.1 : 0)]]));
    b.mould(sq, true, [[-1.9, y - frieze - 1.3], [-0.2, y - frieze], [0, y - frieze], [0, y - 0.7], [0.35, y - 0.55], [0.35, y - 0.1], [0, y]]);
    b.sides(half * 2, half * 2, (_s, len) => { // gallery of slender posts and little arches
      if (!near) { if (roof) b.box(0, y + roof - 0.4, -1.6, len, 0.4, 3.2, 0, { bottom: true }); return; }
      b.at(0, y - frieze + 0.25, 0.05, 0, () => { for (let i = 0; i < bays; i++) b.box(-len / 2 + ((i + 0.5) * len) / bays, 0, 0, (len / bays) * 0.8, frieze - 1.2, 0.08, 0, { bottom: true }); });
      const n = bays * (len > 50 ? 2 : 1), w = len / n; for (let i = 0; i <= n; i++) b.box(-len / 2 + i * w, y, -0.12, 0.13, roof || 2.4, 0.13);
      b.beam([-len / 2, y + 1.15, -0.1], [len / 2, y + 1.15, -0.1], 0.1); for (let i = 0; i < n * 3; i++) b.beam([-len / 2 + (i * w) / 3, y, -0.1], [-len / 2 + ((i + 1) * w) / 3, y + 1.15, -0.1], 0.045);
      if (roof) { for (let i = 0; i < n; i++) { const c = -len / 2 + (i + 0.5) * w, p: P2[] = []; for (let k = 0; k <= 6; k++) p.push([c + Math.cos((k / 6) * PI) * (w / 2 - 0.06), y + roof - 0.75 + Math.sin((k / 6) * PI) * 0.6]); b.stroke(p, 0.09, -0.16, -0.06); } b.box(0, y + roof - 0.12, -1.7, len, 0.3, 3.5, 0, { bottom: true }); }
    });
  };
  ring(50.4, 55.6, 0, near ? 22 : 7); deck(Y1, 35.3, 13.5, 3.2, 18, 4.6);
  // glazed pavilions on the first floor, deep red
  for (let q = 0; q < 4; q++) b.at(0, Y1, 0, (q * PI) / 2, () => { b.mat(K.Glass, 0x9a8478); if (q % 2) { b.box(0, 0, 25, 26, 4.6, 8, 0.1); b.mat(K.Iron, 0x7d3b2e); b.box(0, 4.6, 25, 27, 0.5, 9, 0.1); } else { b.box(0, 0, 25.5, 20, 4.2, 7, 0.1); b.mat(K.Iron, tint(IRON, 0.8)); b.box(0, 4.2, 25.5, 21, 0.4, 8, 0.1); } b.mat(K.Iron, IRON); });
  ring(107.5, 113, 0, near ? 14 : 5); deck(Y2, 20.4, 0, 2.6, 12, 3.6);
  b.prism(rect(27, 27), Y2, Y2 + 4.4, { cap: false }); b.slab(rect(28.4, 28.4), Y2 + 4.6); b.slab(rect(28.4, 28.4), Y2 + 4.3, true, 0.6); b.mould(rect(28.4, 28.4), true, [[0, Y2 + 4.3], [0, Y2 + 5.7]]); if (near) b.sides(27, 27, (_s, len) => { for (let i = 0; i < 9; i++) b.as(K.Glass, 0xffffff, () => b.box(-len / 2 + ((i + 0.5) * len) / 9, Y2 + 0.9, 0.02, len / 9 - 0.5, 2.5, 0.1)); });
  // ---- the shaft: one box of four chords, X panels, twin legs still visible below 180 m
  const ys: number[] = [Y2 + 0.01]; { let y = Y2; const n = near ? 26 : 9; for (let i = 0; i < n; i++) { const w = O(y); y += w * (near ? 0.78 : 2.1); if (y > 268) break; ys.push(y); } ys.push(270.5); }
  for (let k = 0; k < ys.length - 1; k++) {
    const y0 = ys[k], y1 = ys[k + 1], o0 = O(y0) - 0.35, o1 = O(y1) - 0.35, i0 = I(y0), i1 = I(y1), t = (y0 - Y2) / (Y3 - Y2), cw = 0.95 - 0.45 * t, dw = 0.7 - 0.35 * t;
    for (let q = 0; q < 4; q++) b.at(0, 0, 0, (q * PI) / 2, () => {
      b.beam([o0, y0, o0], [o1, y1, o1], near ? cw : cw * 1.3); if (i0 > 0.8) { for (const e of [-1, 1]) { b.beam([e * i0, y0, o0], [e * i1, y1, o1], cw * 0.8); panel([Math.min(e * i0, e * o0), y0, o0], [Math.max(e * i0, e * o0), y0, o0], [Math.max(e * i1, e * o1), y1, o1], [Math.min(e * i1, e * o1), y1, o1], dw, 0.12, k < 10); if (near) { b.beam([e * i0, y0, i0], [e * i1, y1, i1], cw * 0.6); b.beam([e * i0, y0, i0], [e * i1, y1, o1], 0.2); b.beam([e * i0, y0, o0], [e * i1, y1, i1], 0.2); } } b.beam([-i1, y1, o1], [i1, y1, o1], 0.4, 0.6); if (near) { b.beam([-i0, y0, o0], [i1, y1, o1], 0.2); b.beam([i0, y0, o0], [-i1, y1, o1], 0.2); } }
      else { panel([-o0, y0, o0], [o0, y0, o0], [o1, y1, o1], [-o1, y1, o1], dw, 0.12, near && k < 20); if (near) { b.beam([0, y0, o0], [0, y1, o1], 0.24); const m: P3 = [0, (y0 + y1) / 2, (o0 + o1) / 2], w = (o0 + o1) / 2; b.beam([-w, m[1], m[2]], [w, m[1], m[2]], 0.18); } }
    });
    if (near && k % 2) { b.beam([-o1, y1, -o1], [o1, y1, o1], 0.2); b.beam([o1, y1, -o1], [-o1, y1, o1], 0.2); }
  }
  if (near) { for (const e of [-1, 1]) for (const f of [-1, 1]) b.beam([e * 1.7, Y2, f * 1.7], [e * 1.5, Y3 - 4, f * 1.5], 0.3); for (let y = Y2 + 8; y < 268; y += 6) { b.beam([-1.7, y, -1.7], [1.7, y + 3, -1.7], 0.14); b.beam([1.7, y, 1.7], [-1.7, y + 3, 1.7], 0.14); } }
  b.mould(rect(17.6, 17.6), true, [[-1, 195.5], [0, 196], [0, 197.4]]); b.slab(rect(17.6, 17.6), 196.3); b.slab(rect(15.6, 15.6), 195.6, true, 0.6);
  // ---- top: corbelled cabin, open deck, campanile and mast
  b.loft([{ p: rect(10.2, 10.2), y: 268 }, { p: rect(11.4, 11.4), y: 271 }, { p: rect(16.4, 16.4), y: 275.2 }, { p: rect(16.8, 16.8), y: Y3 }]); if (near) for (let q = 0; q < 4; q++) b.at(0, 0, 0, (q * PI) / 2, () => { for (let i = -3; i <= 3; i++) b.beam([i * 1.55, 269, 5.4], [i * 2.4, 275.6, 8.35], 0.26, 0.5); });
  b.prism(rect(16.6, 16.6), Y3, Y3 + 1.1, { cap: false }); b.as(K.Glass, 0xffffff, () => b.prism(rect(16.2, 16.2), Y3 + 1.1, Y3 + 2.9, { cap: false })); b.mould(rect(16.6, 16.6), true, [[0, Y3 + 2.9], [0.3, Y3 + 3.1], [0.3, Y3 + 3.6], [0, Y3 + 3.7]]); b.slab(rect(16.6, 16.6), Y3 + 3.7); if (near) b.sides(16.5, 16.5, (_s, len) => { for (let i = 0; i <= 12; i++) { const x = -len / 2 + (i * len) / 12; b.box(x, Y3 + 1.1, 0, 0.16, 1.8, 0.16, 0, { bottom: false }); b.beam([x, Y3 + 3.7, 0], [x, Y3 + 6.6, -0.5], 0.07); } for (const u of [4.8, 5.8, 6.6]) b.beam([-len / 2, Y3 + u, -0.2], [len / 2, Y3 + u, -0.2], 0.07); });
  b.prism(rect(8.4, 8.4), Y3 + 3.7, Y3 + 7.4); b.mould(rect(8.4, 8.4), true, [[0, Y3 + 7], [0.8, Y3 + 7.4], [0.8, Y3 + 7.9], [0, Y3 + 8]]); b.slab(rect(9.4, 9.4), Y3 + 7.95);
  const top = Y3 + 8; for (let q = 0; q < 4; q++) b.at(0, 0, 0, (q * PI) / 2 + PI / 4, () => { const n = b.q(8, 3); for (let i = 0; i < n; i++) { const g = (t: number): P3 => [0, top + Math.sin((t * PI) / 2) * 9.4, 5.2 - (1 - Math.cos((t * PI) / 2)) * 3.7]; b.beam(g(i / n), g((i + 1) / n), 0.42, 0.55); } });
  b.lathe([[1.9, top + 8.6], [2.3, top + 9.2], [2.3, top + 9.7], [1.5, top + 9.8], [1.5, top + 13], [1.9, top + 13.2], [1.2, top + 15]], b.q(12, 6)); b.as(K.Glass, 0xffffff, () => b.lathe([[1.54, top + 10.2], [1.54, top + 12.6]], b.q(12, 6)));
  b.mat(K.Iron, 0xb9b3a6); b.lathe([[1.0, top + 15], [0.95, 312], [0.6, 312.2], [0.55, 322], [0.22, 322.2], [0.12, 330]], b.q(10, 5)); if (near) for (let y = 301; y < 312; y += 2.2) for (let q = 0; q < 4; q++) b.at(0, y, 0, (q * PI) / 2, () => b.box(0, 0, 1.35, 0.5, 1.7, 0.35, 0.04));
}
