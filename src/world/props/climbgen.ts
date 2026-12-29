/**
 * Way up to a raised platform as planned in src/geo/climb.ts: flights and landings between glass balustrades, ticket gates under a sign at the
 * top, a footbridge where tracks are in the way. Built along the exact line the traveller walks. No three.js, no DOM.
 */
import { shade, type V3 } from './mesh';
import type { StopColors, StopGeo } from './stopgen';
import { gates, Kit, Part } from './stopgen';
import type { PropStyle } from './regions';

export interface ClimbOpt {
  /** street -> platform, build space of the stop; the last stretch lies on the platform and is not drawn */ pts: V3[]; /** vertex of the ticket gate */ gate: number;
  /** full width, and width of the part behind the gate where it stands on the platform */ width: number; narrow: number; /** columns: x, z, foot, top */ posts: [number, number, number, number][];
}
type XZ = [number, number];
const CONC = 0xb7b2a8, TREAD = 0xa9a398, STEEL = 0x4a5156, YELLOW = 0xe6bd3a;

export function climb(mid: boolean, st: PropStyle, c: StopColors, o: ClimbOpt): StopGeo {
  const k = new Kit(mid, st, c, 0, 71), { s, g } = k, P = o.pts.slice(0, -1), n = P.length, over = o.pts.length - o.gate > 3, half = (i: number) => (over && i > o.gate ? o.narrow : o.width) / 2; // i = segment
  const dir = (i: number): XZ => { const a = P[i], b = P[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[2] - a[2]) / l]; }, D = P.slice(1).map((_, i) => dir(i));
  /** edge line on one side: neighbouring stretches meet where their edges cross */
  const edge = (sd: number, inset = 0): V3[] => P.map((p, i) => {
    const a = D[Math.max(0, i - 1)], b = D[Math.min(n - 2, i)], ha = (half(Math.max(0, i - 1)) - inset) * sd, hb = (half(Math.min(n - 2, i)) - inset) * sd, na: XZ = [-a[1], a[0]], nb: XZ = [-b[1], b[0]], det = a[0] * b[1] - a[1] * b[0]; if (Math.abs(det) < 0.05) return [p[0] + nb[0] * hb, p[1], p[2] + nb[1] * hb];
    const dx = nb[0] * hb - na[0] * ha, dz = nb[1] * hb - na[1] * ha, t = (dx * b[1] - dz * b[0]) / det; return [p[0] + na[0] * ha + a[0] * t, p[1], p[2] + na[1] * ha + a[1] * t];
  });
  const L = edge(1), R = edge(-1), at = (e: V3[], i: number, t: number, y = 0): V3 => [e[i][0] + (e[i + 1][0] - e[i][0]) * t, e[i][1] + (e[i + 1][1] - e[i][1]) * t + y, e[i][2] + (e[i + 1][2] - e[i][2]) * t];
  /** face looking to `to` */
  const f = (q: V3[], to: V3) => { const [a, b, d] = q, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], w = (u[1] * v[2] - u[2] * v[1]) * to[0] + (u[2] * v[0] - u[0] * v[2]) * to[1] + (u[0] * v[1] - u[1] * v[0]) * to[2]; s.face(w < 0 ? [...q].reverse() : q); };
  const UP: V3 = [0, 1, 0], DOWN: V3 = [0, -1, 0], T = 0.02, flat = (i: number) => Math.abs(P[i + 1][1] - P[i][1]) < 0.06;
  for (let i = 0; i + 1 < n; i++) {
    const d = D[i], nx: V3 = [-d[1], 0, d[0]], rx: V3 = [d[1], 0, -d[0]], len = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][2] - P[i][2]), rise = P[i + 1][1] - P[i][1], thick = flat(i) ? 0.3 : 0.42, lip = flat(i) ? T : 0.16; if (len < 0.02) continue;
    if (flat(i)) { s.m(TREAD, 0.9); f([at(L, i, 0, T), at(R, i, 0, T), at(R, i, 1, T), at(L, i, 1, T)], UP); if (!mid) { s.m(0x8f8a80, 0.9); for (let q = 1; q < len / 1.2; q++) { const t = (q * 1.2) / len, e = 0.006 / len; f([at(L, i, t - e, T + 0.002), at(R, i, t - e, T + 0.002), at(R, i, t + e, T + 0.002), at(L, i, t + e, T + 0.002)], UP); } } }
    else { // the middle of every tread lies on the straight line that the traveller walks
      const m = Math.max(2, Math.round(Math.abs(rise) / 0.165)), r = rise / m; if (mid) { s.m(TREAD, 0.9); f([at(L, i, 0), at(R, i, 0), at(R, i, 1), at(L, i, 1)], UP); }
      else for (let q = 0; q <= m; q++) {
        const t = q / m, y0 = P[i][1] + Math.max(0, q - 0.5) * r, y1 = P[i][1] + Math.min(m, q + 0.5) * r, a = at(L, i, t), b = at(R, i, t), lo = Math.min(y0, y1), hi = Math.max(y0, y1), back: V3 = [-d[0] * Math.sign(rise), 0, -d[1] * Math.sign(rise)]; s.m(0xd2cbbd, 0.9); f([[a[0], lo, a[2]], [b[0], lo, b[2]], [b[0], hi, b[2]], [a[0], hi, a[2]]], back); if (q === m) break;
        const A = at(L, i, (q + 1) / m), B = at(R, i, (q + 1) / m), y = y1; s.m(TREAD, 0.9); f([[a[0], y, a[2]], [b[0], y, b[2]], [B[0], y, B[2]], [A[0], y, A[2]]], UP); const w = 0.05 / (len / m), z = rise > 0 ? 0 : 1 - w, p0 = at(L, i, (q + z) / m), p1 = at(R, i, (q + z) / m), p2 = at(R, i, (q + z + w) / m), p3 = at(L, i, (q + z + w) / m); s.m(YELLOW, 0.8); f([p0, p1, p2, p3].map((v): V3 => [v[0], y + 0.003, v[2]]), UP);
      }
    }
    s.m(shade(CONC, 0.86), 0.9); f([at(L, i, 0, -thick), at(R, i, 0, -thick), at(R, i, 1, -thick), at(L, i, 1, -thick)], DOWN); s.m(shade(c.main, 0.8), 0.5, 0.2); f([at(L, i, 0, -thick), at(L, i, 1, -thick), at(L, i, 1, lip), at(L, i, 0, lip)], nx); f([at(R, i, 0, -thick), at(R, i, 1, -thick), at(R, i, 1, lip), at(R, i, 0, lip)], rx);
  }
  // end faces, tactile strips where the steps begin
  for (const [i, t, q] of [[0, 0, -1], [n - 2, 1, 1]] as const) { s.m(CONC, 0.9); f([at(L, i, t, -0.3), at(R, i, t, -0.3), at(R, i, t, T), at(L, i, t, T)], [D[i][0] * q, 0, D[i][1] * q]); }
  if (!mid) for (let i = 0; i + 1 < n; i++) if (flat(i)) { const len = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][2] - P[i][2]), w = 0.4 / len; if (len > 1.2) for (const [j, t] of [[i - 1, 0.08], [i + 1, 1 - 0.08 - w]] as const) if (j >= 0 && j + 1 < n && !flat(j)) { s.m(YELLOW, 0.8); f([at(L, i, t, T + 0.004), at(R, i, t, T + 0.004), at(R, i, t + w, T + 0.004), at(L, i, t + w, T + 0.004)], UP); } }
  // balustrades: posts, glass, handrail with a light line below
  for (const sd of [1, -1]) { const e = edge(sd, 0.07); for (let i = 0; i + 1 < n; i++) {
    const len = Math.hypot(e[i + 1][0] - e[i][0], e[i + 1][2] - e[i][2]); if (len < 0.25) continue; const m = Math.max(1, Math.round(len / (mid ? 4 : 1.35))), H = 1.04; s.m(STEEL, 0.45, 0.45); for (let q = 0; q <= m; q++) if (q || !i || !mid) s.push().move(...at(e, i, q / m, -0.1)).box(0.05, H + 0.1, 0.05, mid ? 0 : 0.006).pop();
    s.tube([at(e, i, 0, H), at(e, i, 1, H)], 0.03, s.s(8)); if (!mid) s.m(0xfff1d6, 0.4, 0, 1.6).bar(at(e, i, 0.02, H - 0.05), at(e, i, 0.98, H - 0.05), 0.025, 0.012);
    for (let q = 0; q < m; q++) { const a = at(e, i, q / m + 0.04 / len, 0.12), b = at(e, i, (q + 1) / m - 0.04 / len, 0.12), h: V3[] = [a, b, [b[0], b[1] + H - 0.24, b[2]], [a[0], a[1] + H - 0.24, a[2]]]; g.face(h).face([...h].reverse()); }
  } }
  // columns with a cross-head
  for (const [x, z, y0, y1] of o.posts) { s.m(CONC, 0.9).push().move(x, y0 - 0.5, z).box(0.42, y1 - y0 + 0.5, 0.42, mid ? 0 : 0.05).pop(); s.push().move(x, y1 - 0.4, z).box(0.8, 0.4, 0.8, mid ? 0 : 0.05).pop(); }
  // ticket gates one step behind the gate vertex, below a sign with the name
  { const G = P[o.gate], d = o.gate < n - 1 ? D[o.gate] : D[n - 2], x = G[0] + d[0] * 1.2, z = G[2] + d[1] * 1.2, ry = Math.atan2(-d[0], -d[1]); k.at(x, G[1] + T, z, ry, () => gates(k, 3)); k.lights.push(x, G[1], z, 3, 4.5); }
  // lit column with word, name and lines at the foot
  { const d = D[0], e = L[0], x = e[0] - d[1] * 0.75 + d[0] * 0.2, z = e[2] + d[0] * 0.75 + d[1] * 0.2; k.at(x, P[0][1], z, Math.atan2(-d[0], -d[1]), () => { s.m(shade(c.main, 0.62), 0.4, 0.3).push().move(0, -0.5, 0).box(1.02, 3.85, 0.16, mid ? 0 : 0.025).pop(); k.sign(Part.Word, 0.96, 0.2, 0, 3.12, 0.082, 1.6, 0.164).sign(Part.Name, 0.96, 0.18, 0, 2.86, 0.082, 1.0, 0.164).sign(Part.Low, 0.96, 0.2, 0, 2.6, 0.082, 1.0, 0.164); }); k.lights.push(P[0][0], P[0][1], P[0][2], 3, 4.5); }
  return k.done();
}
