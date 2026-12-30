/** Pedestrian underpasses on the traveller's own way: open stairwell with a white parapet, plain passage with strips of light and a blue line at hand height, way up again. */
import * as THREE from 'three';
import { clamp, Polyline3 } from '../../core/math';
import { C, Kit, Part as Kind, type Look, type P3 } from '../kit';
import { openGround, type Opening } from './ground';
import { streetMaterial } from './merge';

const W = 1.95, HIGH = 2.55, ROOF = 2.8 /* below the street: covered from here on */, RISE = 0.165, EYE = 1.72;
/** one cross-section: metre along the way, left and right edge, floor, street level at both edges */
interface Row { s: number; l: [number, number]; r: [number, number]; y: number; gl: number; gr: number }
interface Part { line: Polyline3; s0: number; s1: number; /** length of the open stairs at both ends */ rows: Row[] }

/** corners of a way without the small wiggles, as indices */
function corners(p: number[][], tol = 0.22): number[] { const keep = [0, p.length - 1], go = (a: number, b: number) => { let w = tol, k = -1; const dx = p[b][0] - p[a][0], dz = p[b][2] - p[a][2], L = Math.hypot(dx, dz) || 1e-6; for (let i = a + 1; i < b; i++) { const d = Math.abs((p[i][0] - p[a][0]) * dz - (p[i][2] - p[a][2]) * dx) / L; if (d > w) { w = d; k = i; } } if (k > 0) { keep.push(k); go(a, k); go(k, b); } }; go(0, p.length - 1); return keep.sort((a, b) => a - b); }

export class Passages {
  readonly object = new THREE.Group(); private parts: Part[] = []; private open: Opening[] = [];
  constructor(ways: (ArrayLike<number> | undefined)[], private ground: (x: number, z: number) => number) {
    this.object.name = 'passages';
    for (const w of ways) if (w && w.length >= 6) {
      const line = new Polyline3(w), N = Math.max(2, Math.ceil(line.length / 0.4)), at = (i: number) => { const q = line.at((line.length * i) / N); return ground(q.x, q.z) - q.y; }; let from = -1, deep = 0;
      for (let i = 0; i <= N + 1; i++) { const d = i <= N ? at(i) : 0; if (d > 0.06) { if (from < 0) from = Math.max(0, i - 1); deep = Math.max(deep, d); } else if (from >= 0) { if (deep > 2.2) this.add(line, (line.length * from) / N, (line.length * Math.min(i, N)) / N); from = -1; deep = 0; } }
    }
    openGround(this.open);
  }
  /** within a passage or its stairwell */
  private near(x: number, y: number, z: number): { p: Part; s: number } | null {
    for (const p of this.parts) { let best = 1.6, s = -1; for (let u = p.s0; u <= p.s1; u += 0.4) { const q = p.line.at(u), d = Math.hypot(q.x - x, q.z - z) + Math.abs(q.y - y) * 0.5; if (d < best) { best = d; s = u; } } if (s >= 0) return { p, s }; } return null;
  }
  /** where the traveller stands: is it a passage, and the point to look from, `back` metres behind on the way */
  where(x: number, y: number, z: number, heading: number, back: number, eye: THREE.Vector3): { depth: number } | null {
    const n = this.parts.length ? this.near(x, y, z) : null; if (!n) return null; const q = n.p.line.at(n.s), fwd = Math.cos(q.heading - heading) >= 0 ? 1 : -1, b = n.p.line.at(clamp(n.s - fwd * back, 0, n.p.line.length)), depth = this.ground(x, z) - y, g = this.ground(b.x, b.z);
    eye.set(b.x, Math.max(b.y, Math.min(g, b.y + 0.3)) + EYE, b.z); return { depth };
  }
  private add(line: Polyline3, s0: number, s1: number) {
    const pts: number[][] = [], at: number[] = []; for (let s = s0; ; s += 0.4) { const u = Math.min(s, s1), q = line.at(u); pts.push([q.x, q.y, q.z]); at.push(u); if (u >= s1) break; }
    const k = corners(pts), len = (a: number, b: number) => Math.hypot(pts[b][0] - pts[a][0], pts[b][2] - pts[a][2]); // a way that turns off on the last step: the stairs still end straight
    for (const end of [0, 1]) while (k.length > 2) { const n = k.length - 1, e = end ? k[n] : k[0], c = end ? k[n - 1] : k[1], o = end ? k[n - 2] : k[2], L = len(e, c), M = len(c, o) || 1; if (L > 1.7) break; pts[e] = [pts[c][0] + ((pts[c][0] - pts[o][0]) * L) / M, pts[e][1], pts[c][2] + ((pts[c][2] - pts[o][2]) * L) / M]; k.splice(end ? n - 1 : 1, 1); }
    const g = this.ground, side: [number, number][] = k.map((_, i) => { // mitred corner: how far the right edge lies from the way
      const h = (a: number, b: number) => { const dx = pts[k[b]][0] - pts[k[a]][0], dz = pts[k[b]][2] - pts[k[a]][2], L = Math.hypot(dx, dz) || 1; return [-dz / L, dx / L]; }, a = h(Math.max(0, i - 1), Math.max(1, i)), b = h(Math.min(k.length - 2, i), Math.min(k.length - 1, i + 1)), x = a[0] + b[0], z = a[1] + b[1], L2 = (x * x + z * z) / 2 || 1, m = Math.min(1 / L2, 2.2); return [x * m * W, z * m * W]; });
    const row = (i: number, u: number): Row => { const a = pts[k[i]], b = pts[k[i + 1]], x = a[0] + (b[0] - a[0]) * u, z = a[2] + (b[2] - a[2]) * u, sx = side[i][0] + (side[i + 1][0] - side[i][0]) * u, sz = side[i][1] + (side[i + 1][1] - side[i][1]) * u, s = at[k[i]] + (at[k[i + 1]] - at[k[i]]) * u; return { s, l: [x - sx, z - sz], r: [x + sx, z + sz], y: line.at(s).y, gl: g(x - sx, z - sz), gr: g(x + sx, z + sz) }; };
    const rows: Row[] = []; for (let i = 0; i + 1 < k.length; i++) { const n = Math.max(1, Math.ceil((at[k[i + 1]] - at[k[i]]) / 0.33)); for (let j = i ? 1 : 0; j <= n; j++) rows.push(row(i, j / n)); }
    const part: Part = { line, s0, s1, rows }, top = (r: Row) => Math.min(r.gl, r.gr), roofed = (r: Row) => top(r) - r.y > ROOF; this.parts.push(part); let a = rows.findIndex(roofed), b = rows.length - 1; while (b > a && !roofed(rows[b])) b--; if (a < 0) a = b = rows.length;
    // the holes in the pavement: one along each open stairwell
    const lids: number[][][] = []; for (const [i, j] of [[0, a], [b, rows.length - 1]]) if (j > i && j < rows.length) { const p = rows[i], q = rows[j], mx = (r: Row) => (r.l[0] + r.r[0]) / 2, mz = (r: Row) => (r.l[1] + r.r[1]) / 2, dx = mx(q) - mx(p), dz = mz(q) - mz(p), L = Math.hypot(dx, dz); if (L > 0.5) {
      // where the way turns at the foot of the stairs the front stands aslant: the hole reaches to its far corner, slabs close what is left behind it
      const ux = dx / L, uz = dz / L, f = (v: [number, number]) => (v[0] - mx(p)) * ux + (v[1] - mz(p)) * uz, F = i ? p : q, f0 = i ? Math.min(0, f(p.l), f(p.r)) : 0, f1 = i ? L : Math.max(L, f(q.l), f(q.r)), e = i ? f0 - 0.3 : f1 + 0.3, end = (u: number) => { const x = mx(p) + ux * e - uz * u, z = mz(p) + uz * e + ux * u; return [x, g(x, z) + 0.03, z]; };
      this.open.push({ x: mx(p), z: mz(p), h: Math.atan2(dx, -dz), r0: -W, r1: W, f0, f1 }); lids.push([[F.l[0], F.gl + 0.03, F.l[1]], [F.r[0], F.gr + 0.03, F.r[1]], end(W + 0.3), end(-W - 0.3)]);
    } }
    const M = new Kit(), V = (r: Row, u: number, y: number): P3 => [r.l[0] + (r.r[0] - r.l[0]) * u, y, r.l[1] + (r.r[1] - r.l[1]) * u], IN: Look = { part: Kind.Cabin, edge: false };
    /** face looking to where `see` lies */
    const f = (q: P3[], see: P3, col: number, o: Look & { lines?: boolean[] } = {}) => { const [a, b, d] = q, w = ((b[1] - a[1]) * (d[2] - a[2]) - (b[2] - a[2]) * (d[1] - a[1])) * (see[0] - a[0]) + ((b[2] - a[2]) * (d[0] - a[0]) - (b[0] - a[0]) * (d[2] - a[2])) * (see[1] - a[1]) + ((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0])) * (see[2] - a[2]); const L = o.lines; if (w >= 0) M.face(q, col, o); else M.face([...q].reverse(), col, { ...o, lines: L && [L[2], L[1], L[0], L[3]] }); };
    const ALONG = [true, false, true, false]; let stepY = rows[0].y; const steep = (i: number) => { const p = rows[Math.max(0, i - 2)], q = rows[Math.min(rows.length - 1, i + 3)]; return Math.abs(q.y - p.y) / Math.max(0.1, q.s - p.s) > 0.2; };
    /** height of a tread; its edge gets a pencil line, seen from above that is all there is of a step */
    const level = (i: number) => { const p = rows[Math.max(0, i)], q = rows[Math.min(rows.length - 1, i + 1)]; return i >= 0 && steep(i) ? Math.round((p.y + q.y) / 2 / RISE) * RISE : i < 0 ? p.y : q.y; };
    for (let i = 0; i + 1 < rows.length; i++) {
      const p = rows[i], q = rows[i + 1], in0 = i >= a && i < b, eye = V(p, 0.5, p.y + 1.4), up: P3 = [eye[0], 1e4, eye[2]], riser = (y0: number, y1: number) => f([V(p, 0, y0), V(p, 1, y0), V(p, 1, y1), V(p, 0, y1)], V(y1 > y0 ? rows[Math.max(0, i - 1)] : q, 0.5, (y0 + y1) / 2), C.clay2, { part: Kind.Cabin });
      if (steep(i)) { const y = Math.round((p.y + q.y) / 2 / RISE) * RISE; if (Math.abs(y - stepY) > 0.01) riser(stepY, y); f([V(p, 0, y), V(q, 0, y), V(q, 1, y), V(p, 1, y)], up, C.clay, { part: Kind.Cabin, lines: [false, y - level(i + 1) > 0.01, false, y - level(i - 1) > 0.01] }); stepY = y; }
      else { const y0 = i && steep(i - 1) ? q.y : p.y; if (i && steep(i - 1) && Math.abs(stepY - y0) > 0.01) riser(stepY, y0); f([V(p, 0, y0), V(q, 0, q.y), V(q, 1, q.y), V(p, 1, y0)], up, C.clay, { part: Kind.Cabin, lines: ALONG }); stepY = q.y; }
      for (const u of [0, 1]) {
        const g0 = u ? p.gr : p.gl, g1 = u ? q.gr : q.gl, t0 = in0 ? p.y + HIGH : g0, t1 = in0 ? q.y + HIGH : g1, lv = (c: number, h0: number, h1: number, d = 0, o: Look & { lines?: boolean[] } = IN) => { const A0 = Math.min(p.y + h0, t0), B0 = Math.min(q.y + h0, t1), A1 = Math.min(p.y + h1, t0), B1 = Math.min(q.y + h1, t1); if (A1 - A0 > 0.002 || B1 - B0 > 0.002) f([out(p, d, A0), out(q, d, B0), out(q, d, B1), out(p, d, A1)], eye, c, o); };
        /** a point d metres outside (or, negative, inside) of the wall */
        const out = (r: Row, d: number, y: number): P3 => { const v = V(r, u, y), nx = r.r[0] - r.l[0], nz = r.r[1] - r.l[1], k = ((u ? 1 : -1) * d) / (Math.hypot(nx, nz) || 1); return [v[0] + nx * k, y, v[2] + nz * k]; };
        lv(C.white, -0.35, 9); if (Math.min(t0 - p.y, t1 - q.y) > 1.25) lv(C.royal, 1.08, 1.2, -0.012, { part: Kind.Cabin, lines: ALONG }); if (in0) { const t = HIGH + 0.22, d = 0.45; f([out(p, d, p.y - 0.6), out(q, d, q.y - 0.6), out(q, d, q.y + t), out(p, d, p.y + t)], eye, C.white, IN); f([out(p, d, p.y + t), out(q, d, q.y + t), V(q, 0.5, q.y + t), V(p, 0.5, p.y + t)], eye, C.white, IN); } /* a second skin that nobody sees: the shadows are too coarse to keep the sun out of the joints of the first */
        if (i < a || i >= b) { const h = 0.92, y0 = g0 + h, y1 = g1 + h, far = out(p, 9, g0); f([out(p, 0, g0), out(q, 0, g1), out(q, 0, y1), out(p, 0, y0)], eye, C.white, { lines: ALONG }); f([out(p, 0.22, g0 - 0.1), out(q, 0.22, g1 - 0.1), out(q, 0.22, y1), out(p, 0.22, y0)], far, C.white, { lines: ALONG }); f([out(p, 0, y0), out(q, 0, y1), out(q, 0.22, y1), out(p, 0.22, y0)], up, C.white, { lines: ALONG }); if (i === 0 || i === rows.length - 2) { const r = i ? q : p, o = i ? p : q, gy = i ? g1 : g0, s = V(o, 0.5, gy), c = V(r, 0.5, gy); f([out(r, 0, gy - 0.1), out(r, 0.22, gy - 0.1), out(r, 0.22, gy + h), out(r, 0, gy + h)], [2 * c[0] - s[0], gy, 2 * c[2] - s[2]], C.white); } }
        if (!in0) f([out(p, 0.18, g0 + 0.03), out(q, 0.18, g1 + 0.03), out(q, 0.7, g1 + 0.03), out(p, 0.7, g0 + 0.03)], up, C.pave, { edge: false }); // a border of slabs: the hole in the ground is a rectangle, the stairwell is not quite
        if (steep(i) || i < a || i >= b) { const bar = (d0: number, h0: number, d1: number, h1: number, see: P3) => f([out(p, d0, p.y + h0), out(q, d0, q.y + h0), out(q, d1, q.y + h1), out(p, d1, p.y + h1)], see, C.steel, { edge: false }); bar(-0.12, 0.88, -0.12, 0.94, eye); bar(-0.12, 0.94, -0.06, 0.94, up); }
      }
      if (in0) f([V(p, 0, p.y + HIGH), V(q, 0, q.y + HIGH), V(q, 1, q.y + HIGH), V(p, 1, p.y + HIGH)], eye, C.white, IN);
    }
    // the front above the entrance to the covered part with a parapet across, and the end of a passage that leads on inside a station
    for (const i of [a, b]) if (i > 0 && i < rows.length - 1) { const r = rows[i], y = Math.max(r.gl, r.gr), s = rows[i + (i === a ? 1 : -1)], o = V(rows[i + (i === a ? -1 : 1)], 0.5, y), far = V(rows[Math.min(rows.length - 1, Math.max(0, i + (i === a ? 6 : -6)))], 0.5, y); f([V(r, 0, r.y + HIGH), V(r, 1, r.y + HIGH), V(r, 1, y + 0.92), V(r, 0, y + 0.92)], o, C.white); f([V(r, 0, y + 0.92), V(r, 1, y + 0.92), V(s, 1, y + 0.92), V(s, 0, y + 0.92)], [o[0], 1e4, o[2]], C.white); f([V(s, 0, y - 0.1), V(s, 1, y - 0.1), V(s, 1, y + 0.92), V(s, 0, y + 0.92)], far, C.white); }
    for (const q of lids) f(q as unknown as P3[], [q[0][0], 1e4, q[0][2]], C.pave, { edge: false });
    for (const i of [0, rows.length - 1]) if (roofed(rows[i])) { const r = rows[i]; f([V(r, 0, r.y), V(r, 1, r.y), V(r, 1, r.y + HIGH), V(r, 0, r.y + HIGH)], V(rows[i ? i - 1 : 1], 0.5, r.y), C.white, IN); }
    for (let i = a + 2; i + 5 < b; i += 9) for (const u of [0.3, 0.7]) { const p = rows[i], q = rows[i + 4], y0 = p.y + HIGH - 0.03, y1 = q.y + HIGH - 0.03; f([V(p, u - 0.03, y0), V(q, u - 0.03, y1), V(q, u + 0.03, y1), V(p, u + 0.03, y0)], V(p, 0.5, p.y), 0xfff3d8, { part: Kind.Glow, edge: false }); }
    this.object.add(M.mesh(streetMaterial()));
  }
  dispose() { openGround([]); this.object.removeFromParent(); for (const o of this.object.children) (o as THREE.Mesh).geometry.dispose(); }
}
