/** Pedestrian underpasses on the traveller's own way: open stairwell with a parapet, tiled passage with light strips, way up again. */
import * as THREE from 'three';
import { clamp, Polyline3 } from '../../core/math';
import { openGround, type Opening } from './stops';

const W = 1.95, HIGH = 2.55, ROOF = 2.8 /* below the street: covered from here on */, RISE = 0.165, EYE = 1.72;
/** one cross-section: metre along the way, left and right edge, floor, street level at both edges */
interface Row { s: number; l: [number, number]; r: [number, number]; y: number; gl: number; gr: number }
interface Part { line: Polyline3; s0: number; s1: number; /** length of the open stairs at both ends */ rows: Row[] }

let mat: THREE.MeshStandardMaterial | null = null, lamp: THREE.MeshBasicMaterial | null = null;
/** Tiles, slabs and plaster from the surface code in aT.z; the lamps' share of the light is built in, the sky does the rest. */
function material(): THREE.MeshStandardMaterial {
  if (mat) return mat; mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide }); mat.name = 'passage';
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aT; varying vec4 vT4;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvT4 = aT;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vT4;\nfloat pJoint( vec2 p, vec2 size, float w ){ vec2 q = p / size; q.x += 0.5 * mod( floor( q.y ), 2.0 ); vec2 f = abs( fract( q ) - 0.5 ) * size, a = fwidth( p ) + 1e-4, e = size * 0.5 - w; vec2 j = smoothstep( e - a, e + a, f ); return max( j.x, j.y ) * clamp( 1.2 - max( a.x / size.x, a.y / size.y ) * 2.0, 0.0, 1.0 ); }`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat pk = floor( vT4.z + 0.5 ); if( pk == 1.0 ) diffuseColor.rgb *= 1.0 - 0.2 * pJoint( vT4.xy, vec2( 0.3, 0.15 ), 0.004 ); else if( pk == 2.0 ) diffuseColor.rgb *= 1.0 - 0.28 * pJoint( vT4.xy, vec2( 0.6, 0.6 ), 0.004 );')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vT4.w;');
  };
  lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.42, 1.25) }); return mat;
}

class Mesher {
  p: number[] = []; c: number[] = []; t: number[] = []; i: number[] = []; private col = new THREE.Color();
  /** quad a b c d with surface coordinates; glow = own light 0..1 */
  quad(q: number[][], uv: number[][], color: number, kind: number, glow: number | number[]) { const b = this.p.length / 3; this.col.set(color); q.forEach((v, k) => { this.p.push(v[0], v[1], v[2]); this.c.push(this.col.r, this.col.g, this.col.b); this.t.push(uv[k][0], uv[k][1], kind, typeof glow === 'number' ? glow : glow[k]); }); this.i.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  mesh(m: THREE.Material): THREE.Mesh { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(this.t, 4)); g.setIndex(this.i); const flat = g.toNonIndexed(); flat.computeVertexNormals(); g.dispose(); const o = new THREE.Mesh(flat, m); o.castShadow = o.receiveShadow = true; return o; }
}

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
    const M = new Mesher(), T = new Mesher(), wall = 0xe9e4d6, band = 0x3f7f86, stone = 0xb9b2a4, floor = 0xa39c90, V = (r: Row, u: number, y: number) => [r.l[0] + (r.r[0] - r.l[0]) * u, y, r.l[1] + (r.r[1] - r.l[1]) * u], glow = (i: number) => (i >= a && i <= b ? 0.5 : Math.min(0.42, 0.42 / (1 + Math.min(Math.abs(i - a), Math.abs(i - b)) * 0.6)));
    let stepY = rows[0].y; const steep = (i: number) => { const p = rows[Math.max(0, i - 2)], q = rows[Math.min(rows.length - 1, i + 3)]; return Math.abs(q.y - p.y) / Math.max(0.1, q.s - p.s) > 0.2; };
    for (let i = 0; i + 1 < rows.length; i++) {
      const p = rows[i], q = rows[i + 1], in0 = i >= a && i < b, gp = glow(i), gq = glow(i + 1), G = [gp, gq, gq, gp];
      if (steep(i)) { // treads with a pale nosing; the riser stands at the start of the tread
        const y = Math.round((p.y + q.y) / 2 / (RISE / 1)) * RISE; if (Math.abs(y - stepY) > 0.01) M.quad([V(p, 0, stepY), V(p, 1, stepY), V(p, 1, y), V(p, 0, y)], [[0, 0], [W * 2, 0], [W * 2, 0.16], [0, 0.16]], 0x8d877c, 0, gp * 0.8); const down = q.y < p.y, m: Row = { ...p, l: [p.l[0] + (q.l[0] - p.l[0]) * (down ? 0.82 : 0.18), p.l[1] + (q.l[1] - p.l[1]) * (down ? 0.82 : 0.18)], r: [p.r[0] + (q.r[0] - p.r[0]) * (down ? 0.82 : 0.18), p.r[1] + (q.r[1] - p.r[1]) * (down ? 0.82 : 0.18)] };
        M.quad([V(p, 0, y), V(m, 0, y), V(m, 1, y), V(p, 1, y)], [[p.s, 0], [p.s, 0], [p.s, 4], [p.s, 4]], down ? floor : 0xe6d9a8, 0, gp); M.quad([V(m, 0, y), V(q, 0, y), V(q, 1, y), V(m, 1, y)], [[p.s, 0], [p.s, 0], [p.s, 4], [p.s, 4]], down ? 0xe6d9a8 : floor, 0, gp); stepY = y;
      } else { const y0 = i && steep(i - 1) ? q.y : p.y; if (i && steep(i - 1) && Math.abs(stepY - y0) > 0.01) M.quad([V(p, 0, stepY), V(p, 1, stepY), V(p, 1, y0), V(p, 0, y0)], [[0, 0], [1, 0], [1, 1], [0, 1]], 0x8d877c, 0, gp * 0.8); M.quad([V(p, 0, y0), V(q, 0, q.y), V(q, 1, q.y), V(p, 1, y0)], [[p.s, 0], [q.s, 0], [q.s, W * 2], [p.s, W * 2]], floor, 2, G); stepY = q.y; }
      for (const u of [0, 1]) { // walls: a band of colour at hand height, tiles, stone rim on top of the open part
        const gp1 = u ? p.gr : p.gl, gq1 = u ? q.gr : q.gl, t0 = in0 ? p.y + HIGH : gp1 + 0.02, t1 = in0 ? q.y + HIGH : gq1 + 0.02, lv = (c: number, h0: number, h1: number, kind: number) => { const A0 = Math.min(p.y + h0, t0), B0 = Math.min(q.y + h0, t1), A1 = Math.min(p.y + h1, t0), B1 = Math.min(q.y + h1, t1); if (A1 - A0 > 0.002 || B1 - B0 > 0.002) M.quad([V(p, u, A0), V(q, u, B0), V(q, u, B1), V(p, u, A1)], [[p.s, h0], [q.s, h0], [q.s, h0 + B1 - B0], [p.s, h0 + A1 - A0]], c, kind, G); };
        lv(0x5d6063, -0.35, 0.14, 0); lv(wall, 0.14, 1.05, 1); lv(band, 1.05, 1.2, 1); lv(wall, 1.2, 9, 1);
        const e = u ? 1 : 0, o = (r: Row, d: number, y: number) => { const v = V(r, e, y), n = [r.r[0] - r.l[0], r.r[1] - r.l[1]], L = Math.hypot(n[0], n[1]) || 1, f = (u ? 1 : -1) * d / L; return [v[0] + n[0] * f, y, v[2] + n[1] * f]; };
        if (!in0 && (i < a || i >= b)) { const h = 0.92, y0 = gp1 + h, y1 = gq1 + h, uv = [[p.s, 0], [q.s, 0], [q.s, h], [p.s, h]]; M.quad([o(p, 0, gp1), o(q, 0, gq1), o(q, 0, y1), o(p, 0, y0)], uv, stone, 0, 0); M.quad([o(p, 0.2, gp1 - 0.1), o(q, 0.2, gq1 - 0.1), o(q, 0.2, y1), o(p, 0.2, y0)], uv, stone, 0, 0); M.quad([o(p, -0.03, y0), o(q, -0.03, y1), o(q, 0.23, y1), o(p, 0.23, y0)], uv, 0xd6d0c3, 0, 0); if (i === 0 || i === rows.length - 2) { const r = i ? q : p, gy = i ? gq1 : gp1; M.quad([o(r, 0, gy - 0.1), o(r, 0.2, gy - 0.1), o(r, 0.2, gy + h), o(r, 0, gy + h)], uv, stone, 0, 0); } }
        if (!in0) M.quad([o(p, 0.18, gp1 + 0.03), o(q, 0.18, gq1 + 0.03), o(q, 0.7, gq1 + 0.03), o(p, 0.7, gp1 + 0.03)], [[p.s, 0], [q.s, 0], [q.s, 0.5], [p.s, 0.5]], 0xc4bcad, 2, 0); // a border of slabs: the hole in the ground is a rectangle, the stairwell is not quite
        const n = steep(i) || (i < a || i >= b); if (n) for (const [d, y] of [[-0.09, 0.9]]) T.quad([o(p, d - 0.022, p.y + y), o(q, d - 0.022, q.y + y), o(q, d - 0.022, q.y + y + 0.05), o(p, d - 0.022, p.y + y + 0.05)], [[0, 0], [0, 0], [0, 0], [0, 0]], 0xc7ccd0, 0, G), T.quad([o(p, d - 0.022, p.y + y + 0.05), o(q, d - 0.022, q.y + y + 0.05), o(q, d + 0.022, q.y + y + 0.05), o(p, d + 0.022, p.y + y + 0.05)], [[0, 0], [0, 0], [0, 0], [0, 0]], 0xdfe3e6, 0, G);
      }
      if (in0) M.quad([V(p, 0, p.y + HIGH), V(q, 0, q.y + HIGH), V(q, 1, q.y + HIGH), V(p, 1, p.y + HIGH)], [[p.s, 0], [q.s, 0], [q.s, 4], [p.s, 4]], 0xefece4, 0, [gp * 1.1, gq * 1.1, gq * 1.1, gp * 1.1]);
    }
    // the front above the entrance to the covered part, with a parapet across, and the end of a passage that leads on inside a station
    for (const i of [a, b]) if (i > 0 && i < rows.length - 1) { const r = rows[i], y = Math.max(r.gl, r.gr); M.quad([V(r, 0, r.y + HIGH), V(r, 1, r.y + HIGH), V(r, 1, y + 0.92), V(r, 0, y + 0.92)], [[0, 0], [W * 2, 0], [W * 2, 1], [0, 1]], stone, 0, 0.05); const s = rows[i + (i === a ? 1 : -1)]; M.quad([V(r, 0, y + 0.92), V(r, 1, y + 0.92), V(s, 1, y + 0.92), V(s, 0, y + 0.92)], [[0, 0], [1, 0], [1, 1], [0, 1]], 0xd6d0c3, 0, 0); M.quad([V(s, 0, y - 0.1), V(s, 1, y - 0.1), V(s, 1, y + 0.92), V(s, 0, y + 0.92)], [[0, 0], [1, 0], [1, 1], [0, 1]], stone, 0, 0); }
    for (const q of lids) M.quad(q, q.map((v) => [v[0], v[2]]), 0xc4bcad, 2, 0);
    for (const i of [0, rows.length - 1]) if (roofed(rows[i])) { const r = rows[i]; M.quad([V(r, 0, r.y), V(r, 1, r.y), V(r, 1, r.y + HIGH), V(r, 0, r.y + HIGH)], [[0, 0], [W * 2, 0], [W * 2, HIGH], [0, HIGH]], wall, 1, 0.42); }
    const L = new Mesher(); for (let i = a + 2; i + 5 < b; i += 9) for (const u of [0.3, 0.7]) { const p = rows[i], q = rows[i + 4], y0 = p.y + HIGH - 0.03, y1 = q.y + HIGH - 0.03; L.quad([V(p, u - 0.02, y0), V(q, u - 0.02, y1), V(q, u + 0.02, y1), V(p, u + 0.02, y0)], [[0, 0], [0, 0], [0, 0], [0, 0]], 0xffffff, 0, 0); }
    const m = material(); this.object.add(M.mesh(m), T.mesh(m)); if (L.i.length) { const o = L.mesh(lamp!); (o.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide; o.castShadow = false; this.object.add(o); }
  }
  dispose() { openGround([]); this.object.removeFromParent(); this.object.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); }
}
