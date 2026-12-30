/** Vehicle motion between two stops: accelerates, slows for bends, brakes to a precise halt. Pure and seekable. */
import type { Polyline3 } from '../core/math';
import { angleDelta, clamp } from '../core/math';

export interface Motion { T: number; s0: number; s1: number; at(t: number): { s: number; v: number; a: number } }

/** `v0`/`v1`: speed at the ends (limited by what the brakes allow). `cruise`: top speed on straights. */
export function motion(path: Polyline3, s0: number, s1: number, o: { v0: number; v1: number; cruise: number; accel: number; brake: number; lateral: number }): Motion {
  const L = Math.max(0, s1 - s0); if (L < 0.05) return { T: 0, s0, s1, at: () => ({ s: s1, v: 0, a: 0 }) };
  const n = clamp(Math.ceil(L / 2.5), 2, 4000), ds = L / n, v = new Float64Array(n + 1), t = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    const s = s0 + i * ds, span = 9, a = path.at(s - span), b = path.at(s + span), turn = Math.abs(angleDelta(a.heading, b.heading));
    v[i] = Math.min(o.cruise, turn > 0.02 ? Math.max(2.2, Math.sqrt((o.lateral * span * 2) / turn)) : o.cruise);
  }
  v[0] = Math.min(v[0], o.v0); v[n] = Math.min(v[n], o.v1);
  for (let i = 1; i <= n; i++) v[i] = Math.min(v[i], Math.sqrt(v[i - 1] ** 2 + 2 * o.accel * ds));
  for (let i = n - 1; i >= 0; i--) v[i] = Math.min(v[i], Math.sqrt(v[i + 1] ** 2 + 2 * o.brake * ds));
  for (let i = 1; i <= n; i++) t[i] = t[i - 1] + (2 * ds) / Math.max(v[i] + v[i - 1], 0.2);
  const T = t[n];
  return {
    T, s0, s1, at(q) {
      if (q <= 0) return { s: s0 + Math.min(0, q) * v[0], v: v[0], a: 0 }; if (q >= T) return { s: s1 + (q - T) * v[n], v: v[n], a: 0 };
      let lo = 0, hi = n - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (t[m] <= q) lo = m; else hi = m - 1; }
      const dt = t[lo + 1] - t[lo], u = q - t[lo], a = (v[lo + 1] - v[lo]) / dt, k = (v[lo] * u + (a * u * u) / 2) / Math.max((v[lo] + v[lo + 1]) * 0.5 * dt, 1e-6);
      return { s: s0 + (lo + clamp(k, 0, 1)) * ds, v: v[lo] + a * u, a };
    },
  };
}

/** Motion whose duration comes close to `target` seconds by choosing the cruising speed (never beyond `max`). */
export function scheduled(path: Polyline3, s0: number, s1: number, target: number, o: { max: number; accel: number; brake: number; lateral: number }): Motion {
  const run = (c: number) => motion(path, s0, s1, { v0: 0, v1: 0, cruise: c, accel: o.accel, brake: o.brake, lateral: o.lateral });
  const fast = run(o.max); if (fast.T >= target) return fast;
  let lo = o.max * 0.42, hi = o.max, m = run(lo); if (m.T <= target) return m;
  for (let i = 0; i < 7; i++) { const c = (lo + hi) / 2; m = run(c); if (m.T > target) lo = c; else hi = c; }
  return m;
}
