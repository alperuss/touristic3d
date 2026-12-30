/** Turns a list of half edges into the line a vehicle really drives: kerb lane offset, clean corners, a radius a 12 m bus can follow. */
import { angleDelta } from '../core/math';
import type { Graph } from './graph';
import { cross } from './netpart';

export interface Leg { h: number; s0: number; s1: number }
/** half vehicle width plus the gap to the kerb */
export const KERB_GAP = 0.5;
/** distance of the driving line from the street centre line, towards the kerb side */
export function laneOffset(hw: number, oneway: boolean, halfWidth: number): number {
  const kerb = hw - halfWidth - KERB_GAP; return oneway ? Math.max(kerb, 0) : Math.max(kerb, Math.min(1.1, hw * 0.4));
}

/** @returns xyz..., `mark` = metre on the result for each requested point (leg index, metre inside the leg) */
export function lanePath(g: Graph, legs: Leg[], o: { left: boolean; halfWidth: number; offset: boolean; radius: number; ground?: (x: number, z: number, y: number) => number }): number[] {
  const side = o.left ? -1 : 1, parts: number[][] = [];
  legs.forEach((l, i) => {
    const p = g.piece(l.h, l.s0, l.s1), n = p.length / 3; if (n < 2 || l.s1 - l.s0 < 0.05) return; if (!o.offset) { parts.push(p); return; }
    const e = l.h >> 1, base = laneOffset(g.half[e], g.oneway[e] === 1, o.halfWidth), wide = Math.max(Math.min(base, 0.6), base - 1.7); // swing out before and after a tight turn towards the kerb
    const tight = (a: number, b: number) => a >= 0 && b < legs.length && legs[a].h !== legs[b].h && angleDelta(g.heading(legs[a].h, true), g.heading(legs[b].h, false)) * side > 0.75, t0 = tight(i - 1, i), t1 = tight(i, i + 1), L = l.s1 - l.s0, q: number[] = [];
    const D = [0]; for (let k = 1; k < n; k++) D.push(D[k - 1] + Math.hypot(p[k * 3] - p[k * 3 - 3], p[k * 3 + 2] - p[k * 3 - 1])); const T = D[n - 1] || L;
    const put = (x: number, y: number, z: number, ux: number, uz: number, k: number, s: number) => { let off = base; if (t0) off = Math.min(off, wide + (base - wide) * Math.min(1, s / 16)); if (t1) off = Math.min(off, wide + (base - wide) * Math.min(1, (T - s) / 16)); q.push(x - uz * off * k * side, y, z + ux * off * k * side); };
    let vx = 0, vz = 0;
    for (let k = 0; k < n; k++) {
      const x = p[k * 3], y = p[k * 3 + 1], z = p[k * 3 + 2], d = k < n - 1 ? D[k + 1] - D[k] : 0, ux = d > 1e-6 ? (p[k * 3 + 3] - x) / d : vx, uz = d > 1e-6 ? (p[k * 3 + 5] - z) / d : vz; let mx = k ? ux + vx : ux, mz = k ? uz + vz : uz; const m = Math.hypot(mx, mz) || 1; mx /= m; mz /= m; const c = Math.max(0.6, k && d > 1e-6 ? mx * ux + mz * uz : 1);
      put(x, y, z, mx, mz, 1 / c, D[k]); const c2 = Math.ceil(d / 5); for (let j = 1; j < c2; j++) { const t = j / c2; put(x + (p[k * 3 + 3] - x) * t, y + (p[k * 3 + 4] - y) * t, z + (p[k * 3 + 5] - z) * t, ux, uz, 1, D[k] + d * t); } vx = ux; vz = uz;
    }
    parts.push(q); if (legs[i + 1]?.h === (l.h ^ 1)) parts.push(turnLoop(p, o.radius, side));
  });
  let line: number[] = []; for (const p of parts) line = line.length ? join(line, p) : p.slice(); if (line.length < 6) return line;
  return simplify3(round(resample(line, 1), o.radius, o.ground), 0.05, 15);
}
/** the way back on the same street: a turning loop behind the end of p instead of a spin on the spot */
function turnLoop(p: number[], r: number, side: number): number[] {
  const n = p.length, x = p[n - 3], y = p[n - 2], z = p[n - 1]; let i = n - 6; while (i > 0 && Math.hypot(x - p[i], z - p[i + 2]) < 3) i -= 3; const l = Math.hypot(x - p[i], z - p[i + 2]) || 1, ux = (x - p[i]) / l, uz = (z - p[i + 2]) / l, o: number[] = [];
  for (let k = 0; k <= 20; k++) { const a = (150 - k * 15) * (Math.PI / 180), f = r * (1.1 + Math.cos(a)), s = Math.sin(a) * r * side; o.push(x + ux * f - uz * s, y, z + uz * f + ux * s); } return o;
}
/** appends b to a, cutting both where the offset lines overlap on the inside of a corner */
function join(a: number[], b: number[]): number[] {
  let len = 0; const na = a.length; for (let i = na - 3; i >= 3 && len < 26; i -= 3) { let lb = 0; const ax = a[i - 3], az = a[i - 1], bx = a[i], bz = a[i + 2];
    for (let j = 3; j < b.length && lb < 26; j += 3) { const c = cross(ax, az, bx, bz, b[j - 3], b[j - 1], b[j], b[j + 2]); if (c) { const x = ax + (bx - ax) * c[0], z = az + (bz - az) * c[0], y = a[i - 2] + (a[i + 1] - a[i - 2]) * c[0]; return [...a.slice(0, i), x, y, z, ...b.slice(j)]; } lb += Math.hypot(b[j] - b[j - 3], b[j + 2] - b[j - 1]); }
    len += Math.hypot(bx - ax, bz - az); }
  const d = Math.hypot(a[na - 3] - b[0], a[na - 1] - b[2]); return [...a, ...(d < 0.3 ? b.slice(3) : b)];
}
export function resample(p: number[], step: number): number[] {
  const o = [p[0], p[1], p[2]]; let need = step, n = p.length;
  for (let i = 3; i < n; i += 3) { const ax = p[i - 3], ay = p[i - 2], az = p[i - 1], dx = p[i] - ax, dy = p[i + 1] - ay, dz = p[i + 2] - az, l = Math.hypot(dx, dz); let s = need; while (s <= l) { o.push(ax + (dx * s) / l, ay + (dy * s) / l, az + (dz * s) / l); s += step; } need = s - l; }
  const k = o.length; if (Math.hypot(o[k - 3] - p[n - 3], o[k - 1] - p[n - 1]) > step * 0.3) o.push(p[n - 3], p[n - 2], p[n - 1]); else { o[k - 3] = p[n - 3]; o[k - 2] = p[n - 2]; o[k - 1] = p[n - 1]; } return o;
}
/** Gaussian smoothing of a 1 m polyline, repeated where the curve is still tighter than the radius. Straight parts do not move. */
export function round(p: number[], radius: number, ground?: (x: number, z: number, y: number) => number): number[] {
  const n = p.length / 3; if (n < 5) return p; let x = Float64Array.from({ length: n }, (_, i) => p[i * 3]), z = Float64Array.from({ length: n }, (_, i) => p[i * 3 + 2]); const y = Float64Array.from({ length: n }, (_, i) => p[i * 3 + 1]);
  const pass = (a: Float64Array, sig: Float64Array) => { const o = a.slice(); for (let i = 1; i < n - 1; i++) { const s = sig[i]; if (s < 0.3) continue; const r = Math.min(Math.ceil(s * 2.5), i, n - 1 - i); let w = 1, v = a[i]; for (let k = 1; k <= r; k++) { const q = Math.exp((-k * k) / (2 * s * s)); w += 2 * q; v += q * (a[i - k] + a[i + k]); } o[i] = v / w; } return o; };
  const base = Math.min(radius * 0.42, 5); let sig = new Float64Array(n).fill(base); x = pass(x, sig); z = pass(z, sig);
  for (let it = 0; it < 40; it++) { // the longer a kink resists, the wider the curve is drawn
    const W = 9 + (it >> 2), S0 = 3 + it * 0.08;
    const bad = new Float64Array(n), turn = new Float64Array(n + 1); let any = false; for (let i = 3; i < n - 3; i++) { const ax = x[i] - x[i - 3], az = z[i] - z[i - 3], bx = x[i + 3] - x[i], bz = z[i + 3] - z[i], T = Math.atan2(ax * bz - az * bx, ax * bx + az * bz), t = Math.abs(T), l = (Math.hypot(ax, az) + Math.hypot(bx, bz)) / 2; turn[i] = T / 3; if (t > 1e-3 && l / t < radius) { bad[i] = 1; any = true; } } if (!any) break;
    if (it > 7) { let q = 0; for (let i = 0; i < n + 14; i++) { if (i < n) q += turn[i]; if (i >= 28) q -= turn[i - 28]; if (Math.abs(q) > 2.5 && i >= 14) bad[i - 14] = 0; } } // smoothing a turning loop further would only shrink it
    sig = new Float64Array(n); for (let i = 0; i < n; i++) if (bad[i]) for (let k = -W; k <= W; k++) if (i + k >= 0 && i + k < n) sig[i + k] = Math.max(sig[i + k], S0 * (1 - Math.abs(k) / (W + 2))); x = pass(x, sig); z = pass(z, sig);
  }
  const Y = ground ? y.map((v, i) => ground(x[i], z[i], v)) : y, ys = pass(pass(Y, new Float64Array(n).fill(3)), new Float64Array(n).fill(3)), o: number[] = []; for (let i = 0; i < n; i++) o.push(x[i], ys[i], z[i]); return o;
}
/** keeps few points on straights (at most `max` apart) and many in curves */
export function simplify3(p: number[], tol: number, max: number): number[] {
  const n = p.length / 3; if (n < 3) return p; const o = [p[0], p[1], p[2]]; let a = 0;
  while (a < n - 1) {
    let b = a + 1; for (let c = a + 2; c < n; c++) { const ax = p[a * 3], ay = p[a * 3 + 1], az = p[a * 3 + 2], dx = p[c * 3] - ax, dy = p[c * 3 + 1] - ay, dz = p[c * 3 + 2] - az, l = Math.hypot(dx, dz) || 1e-9; if (l > max) break; let ok = true; for (let i = a + 1; i < c && ok; i++) { const ex = p[i * 3] - ax, ez = p[i * 3 + 2] - az, t = (ex * dx + ez * dz) / (l * l); ok = Math.abs(ex * dz - ez * dx) / l < tol && Math.abs(p[i * 3 + 1] - ay - dy * t) < tol; } if (!ok) break; b = c; }
    o.push(p[b * 3], p[b * 3 + 1], p[b * 3 + 2]); a = b;
  }
  return o;
}
