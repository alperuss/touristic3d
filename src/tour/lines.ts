/** The legs of a route as they are drawn from above: on the ground, along the real street or track as soon as that is known. Pure, no three.js. */
import type { Leg, RouteOption, TransitData, TransitPattern } from '../contracts';
import { simplify3 } from '../geo/lane';
import type { TourLine } from './tour';

export interface DrawnLeg extends TourLine { /** of the line; walks have the colour of the way */ color: string; /** number of the line */ ref?: string; /** follows the street or the track, no curve through the stops */ exact: boolean }
type Ground = (x: number, z: number, y?: number) => number; interface Spot { x: number; y: number; z: number }
export const WALK = '#2bc4cb', CAB = '#f2a900';

/** a colour that is readable between two white edges, on roofs, water and at night */
export function strong(hex: string | undefined): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? ''); if (!m) return '#1746cc'; const n = parseInt(m[1], 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255], L = (c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114) / 255, k = L > 0.74 ? 0.74 / L : 1, v = L < 0.12 ? 34 : 0;
  return `#${c.map((q) => Math.min(255, Math.round(q * k + v)).toString(16).padStart(2, '0')).join('')}`;
}
/** A soft curve through a few points (centripetal, so that it never loops). `at` = metre of every point on it. */
export function curve(p: ArrayLike<number>, step = 40): { pts: number[]; at: number[] } {
  const P: number[][] = []; const back: number[] = []; for (let i = 0; i < p.length; i += 3) { const q = [p[i], p[i + 1], p[i + 2]], l = P[P.length - 1]; if (!l || Math.hypot(q[0] - l[0], q[2] - l[2]) > 1) P.push(q); back.push(P.length - 1); }
  const n = P.length, pts: number[] = [], own: number[] = [0]; let s = 0; const put = (q: number[]) => { const k = pts.length; if (k) s += Math.hypot(q[0] - pts[k - 3], q[1] - pts[k - 2], q[2] - pts[k - 1]); pts.push(...q); }; if (!n) return { pts, at: [] }; put(P[0]);
  for (let i = 0; i < n - 1; i++) {
    const b = P[i], c = P[i + 1], a = P[i - 1] ?? b.map((v, k) => 2 * v - c[k]), d = P[i + 2] ?? c.map((v, k) => 2 * v - b[k]), t = (u: number[], v: number[]) => Math.sqrt(Math.hypot(u[0] - v[0], u[2] - v[2])) || 1e-3, t1 = t(a, b), t2 = t1 + t(b, c), t3 = t2 + t(c, d), N = Math.min(24, Math.max(1, Math.ceil(Math.hypot(b[0] - c[0], b[2] - c[2]) / step)));
    for (let k = 1; k <= N; k++) { const u = t1 + ((t2 - t1) * k) / N, mix = (x: number[], y: number[], f: number, g: number) => x.map((v, j) => (v * (g - u) + y[j] * (u - f)) / (g - f)), A1 = mix(a, b, 0, t1), A2 = mix(b, c, t1, t2), A3 = mix(c, d, t2, t3), B1 = mix(A1, A2, 0, t2), B2 = mix(A2, A3, t1, t3); put(k === N ? c : mix(B1, B2, t1, t2)); } own.push(s);
  } return { pts, at: back.map((i) => own[i]) };
}
/** the stretch of a line between two metres, and what of its ranges lies on it */
export function stretch(S: ArrayLike<number>, a: number, b: number, ranges: number[] = []): { pts: number[]; under: number[]; length: number } {
  const pts: number[] = []; let s = 0; for (let i = 3; i < S.length; i += 3) { const l = Math.hypot(S[i] - S[i - 3], S[i + 1] - S[i - 2], S[i + 2] - S[i - 1]), at = (m: number) => { const k = (m - s) / (l || 1); pts.push(S[i - 3] + (S[i] - S[i - 3]) * k, S[i - 2] + (S[i + 1] - S[i - 2]) * k, S[i - 1] + (S[i + 2] - S[i - 1]) * k); }; if (s + l > a && s < b && l > 0) { if (!pts.length) at(Math.max(a, s)); at(Math.min(b, s + l)); } s += l; }
  const under: number[] = []; for (let i = 0; i < ranges.length; i += 2) { const u = Math.max(0, ranges[i] - a), v = Math.min(b - a, ranges[i + 1] - a); if (v > u + 1) under.push(u, v); } return { pts, under, length: Math.max(0, Math.min(b, s) - Math.max(0, a)) };
}
const long = (p: ArrayLike<number>) => { let s = 0; for (let i = 3; i < p.length; i += 3) s += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); return s; };

/** real street or track of a ride when its shape covers it by now */
function track(l: Leg, p: TransitPattern): { pts: number[]; under: number[]; stops: number[] } | null {
  if (!p.shape || p.shape.length < 6) return null; const a = p.dist[l.fromIdx!], b = p.dist[l.toIdx!], L = long(p.shape); if (!(a > -6 && b < L + 6 && b > a + 20)) return null; /* an earlier trip on this line built another stretch of it */
  const q = stretch(p.shape, Math.max(0, a), Math.min(L, b), p.under); return q.pts.length < 6 ? null : { ...q, stops: p.dist.slice(l.fromIdx!, l.toIdx! + 1).map((d) => d - a) };
}
export function drawn(r: RouteOption, transit: TransitData, ends: { from?: Spot; to?: Spot }, ground: Ground): DrawnLeg[] {
  const lay = (p: ArrayLike<number>, sunk: boolean): number[] => { const o: number[] = []; for (let i = 0; i < p.length; i += 3) { const g = ground(p[i], p[i + 2], p[i + 1]); o.push(p[i], sunk ? g : Math.max(p[i + 1], g), p[i + 2]); } return o; };
  return r.legs.map((l): DrawnLeg => {
    if (l.kind === 'walk') return { kind: 'walk', pts: l.path ? lay(l.path, false) : [], color: WALK, exact: !r.rough };
    if (!l.line) { const a = ends.from, b = ends.to, road = l.path && l.path.length > 6; return { kind: 'ride', mode: l.mode, pts: road ? slim(lay(l.path!, false)) : a && b ? [a.x, ground(a.x, a.z, a.y), a.z, b.x, ground(b.x, b.z, b.y), b.z] : [], color: CAB, exact: !!road }; }
    const line = transit.lines.find((x) => x.id === l.line), p = line?.patterns.find((x) => x.id === l.pattern); if (!line || !p) return { kind: 'ride', mode: l.mode, pts: [], color: strong(line?.color), exact: false };
    const t = track(l, p), color = strong(line.color), S = p.stops.slice(l.fromIdx!, l.toIdx! + 1).map((i) => transit.stops[i]), deep = l.mode === 'metro' || S.every((q) => q.underground);
    const raw = t ?? ((c) => ({ pts: c.pts, stops: c.at, under: S.length && S.every((q) => q.underground) ? [0, long(c.pts)] : [] }))(curve(S.flatMap((q) => [q.x, q.y, q.z]))), L0 = long(raw.pts), pts = slim(deep || raw.under.length ? raw.pts.map((v, i) => (i % 3 === 1 ? ground(raw.pts[i - 1], raw.pts[i + 1], v) : v)) : lay(raw.pts, false)), k = long(pts) / (L0 || 1);
    return { kind: 'ride', mode: l.mode, pts, stops: raw.stops.map((m) => m * k), under: raw.under.map((m) => m * k), color, ref: line.ref, exact: !!t };
  });
}
/** as many points as one sees from above */
const slim = (p: number[]) => { const L = long(p); return simplify3(p, Math.min(5, Math.max(0.5, L / 5000)), Math.max(60, L / 120)); };
