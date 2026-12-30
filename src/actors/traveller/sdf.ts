/**
 * Tiny implicit-surface toolkit. The body, the clothes and the hair are defined as signed distance-like fields
 * (negative inside) that melt into each other; `mesh.ts` wraps structured loft rings around them.
 */
import { clamp } from '../../core/math';

export type V3 = readonly [number, number, number];
export type SDF = (x: number, y: number, z: number) => number;

export const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a: number, b: number, k: number) => -smin(-a, -b, k);
export const add = (a: V3, b: V3, k = 1): [number, number, number] => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): [number, number, number] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): [number, number, number] => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mixV = (a: V3, b: V3, t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** axis-aligned ellipsoid, optionally turned by `rx` around X and `rz` around Z */
export function ell(c: V3, r: V3, rx = 0, rz = 0): SDF {
  const [cx, cy, cz] = c, [a, b, d] = r, cX = Math.cos(rx), sX = Math.sin(rx), cZ = Math.cos(rz), sZ = Math.sin(rz), turned = rx !== 0 || rz !== 0;
  return (x, y, z) => {
    x -= cx; y -= cy; z -= cz;
    if (turned) { const x1 = x * cZ + y * sZ, y1 = -x * sZ + y * cZ; x = x1; y = y1 * cX + z * sX; z = -y1 * sX + z * cX; }
    const k0 = Math.hypot(x / a, y / b, z / d), k1 = Math.hypot(x / (a * a), y / (b * b), z / (d * d));
    return k1 < 1e-9 ? -Math.min(a, b, d) : k0 * (k0 - 1) / k1;
  };
}
/** capsule with a radius that changes linearly from a to b */
export function cone(a: V3, ra: number, b: V3, rb: number): SDF {
  const ax = a[0], ay = a[1], az = a[2], dx = b[0] - ax, dy = b[1] - ay, dz = b[2] - az, l2 = dx * dx + dy * dy + dz * dz || 1e-9;
  return (x, y, z) => { x -= ax; y -= ay; z -= az; const t = clamp((x * dx + y * dy + z * dz) / l2, 0, 1); return Math.hypot(x - dx * t, y - dy * t, z - dz * t) - ra - (rb - ra) * t; };
}
export function box(c: V3, h: V3, r: number): SDF {
  return (x, y, z) => { const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r; };
}
export const union = (k: number, ...f: SDF[]): SDF => (x, y, z) => { let d = f[0](x, y, z); for (let i = 1; i < f.length; i++) d = smin(d, f[i](x, y, z), k); return d; };
/** the field and its mirror image in x */
export const mirrored = (f: SDF): SDF => (x, y, z) => f(Math.abs(x), y, z);

/** One key of a `solid`: s = metres along the axis; centre offset (cu, cv); half sizes along u, +v and -v. */
export type Key = readonly [s: number, cu: number, cv: number, ru: number, rvp: number, rvn: number];
/** A crease in the unrolled cloth: from (angle, s) to (angle, s), ridge height and half width in metres. */
export interface Fold { a0: number; s0: number; a1: number; s1: number; h: number; w: number }

/** Smooth interpolation (monotone cubic) of keyed columns, tabulated. */
export function table(keys: readonly (readonly number[])[], n = 128) {
  const m = keys[0].length - 1, k = keys.length, s0 = keys[0][0], s1 = keys[k - 1][0], out = new Float32Array((n + 1) * m);
  for (let c = 1; c <= m; c++) {
    const d: number[] = [], t: number[] = [];
    for (let i = 0; i < k - 1; i++) d.push((keys[i + 1][c] - keys[i][c]) / (keys[i + 1][0] - keys[i][0]));
    for (let i = 0; i < k; i++) t.push(i === 0 ? d[0] : i === k - 1 ? d[k - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
    for (let j = 0, i = 0; j <= n; j++) {
      const s = s0 + (s1 - s0) * j / n; while (i < k - 2 && s > keys[i + 1][0]) i++;
      const h = keys[i + 1][0] - keys[i][0], u = (s - keys[i][0]) / h, u2 = u * u, u3 = u2 * u;
      out[j * m + c - 1] = keys[i][c] * (2 * u3 - 3 * u2 + 1) + t[i] * h * (u3 - 2 * u2 + u) + keys[i + 1][c] * (3 * u2 - 2 * u3) + t[i + 1] * h * (u3 - u2);
    }
  }
  return (s: number, c: number) => { const x = clamp((s - s0) / (s1 - s0), 0, 1) * n, i = Math.min(n - 1, x | 0), f = x - i; return out[i * m + c] * (1 - f) + out[(i + 1) * m + c] * f; };
}

export interface Solid extends SDF { axis(s: number): [number, number, number]; s0: number; s1: number }
/**
 * A lofted solid: cross-sections (superellipses with different front and back depth) along a straight axis `n` from `o`.
 * Outside the keyed range it ends with a flat cut, wraps stop before that.
 */
export function solid(o: V3, n: V3, u: V3, v: V3, keys: readonly Key[], e = 2, folds: readonly Fold[] = []): Solid {
  const T = table(keys), s0 = keys[0][0], s1 = keys[keys.length - 1][0], lo = Math.min(s0, s1), hi = Math.max(s0, s1);
  const f = ((x: number, y: number, z: number) => {
    x -= o[0]; y -= o[1]; z -= o[2];
    const s = x * n[0] + y * n[1] + z * n[2], a = x * u[0] + y * u[1] + z * u[2] - T(s, 0), b = x * v[0] + y * v[1] + z * v[2] - T(s, 1);
    const ru = T(s, 2), rv = b > 0 ? T(s, 3) : T(s, 4), rad = Math.hypot(a, b);
    let d: number;
    if (rad < 1e-4) d = -Math.min(ru, rv);
    else {
      const p = Math.abs(a) / ru, q = Math.abs(b) / rv; d = rad - rad / (e === 2 ? Math.hypot(p, q) : Math.pow(Math.pow(p, e) + Math.pow(q, e), 1 / e));
      if (folds.length && d > -0.03) {
        const th = Math.atan2(b, a), R = (ru + rv) * 0.5; let h = 0;
        for (const fo of folds) {
          const ex = (fo.a1 - fo.a0) * R, ey = fo.s1 - fo.s0; let da = th - (fo.a0 + fo.a1) * 0.5; da -= Math.round(da / 6.283185) * 6.283185; da += (fo.a1 - fo.a0) * 0.5;
          const px = da * R, py = s - fo.s0, t = clamp((px * ex + py * ey) / (ex * ex + ey * ey), 0, 1), q2 = ((px - ex * t) ** 2 + (py - ey * t) ** 2) / (fo.w * fo.w);
          if (q2 < 7) h += fo.h * (1 - 0.7 * q2) * Math.exp(-q2 * 0.8) * (0.25 + 0.75 * Math.sin(Math.PI * clamp(t, 0.02, 0.98)));
        }
        d -= h;
      }
    }
    return s < lo ? Math.max(d, lo - s) : s > hi ? Math.max(d, s - hi) : d;
  }) as Solid;
  f.axis = (s) => add(add(add(o, n, s), u, T(s, 0)), v, T(s, 1)); f.s0 = s0; f.s1 = s1;
  return f;
}
