/** Small, dependency-free maths shared by main thread, workers and tests. */
export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const smoothstep = (a: number, b: number, v: number) => smooth((v - a) / (b - a));
export const invLerp = (a: number, b: number, v: number) => clamp((v - a) / (b - a), 0, 1);
/** shortest signed angle from a to b */
export const angleDelta = (a: number, b: number) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
export const lerpAngle = (a: number, b: number, t: number) => a + angleDelta(a, b) * t;
/** frame-rate independent smoothing factor: value += (target-value)*damp(lambda,dt) */
export const damp = (lambda: number, dt: number) => 1 - Math.exp(-lambda * dt);
/** heading (0 = north/-Z, clockwise) of a direction */
export const headingOf = (dx: number, dz: number) => Math.atan2(dx, -dz);

/** Deterministic RNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hash2(x: number, y: number): number {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export interface PathPoint { x: number; y: number; z: number; heading: number; pitch: number }

/** Arc-length parametrised 3D polyline (length measured in 3D). `pts` = xyz... */
export class Polyline3 {
  readonly n: number; readonly cum: Float64Array; readonly length: number;
  constructor(readonly pts: ArrayLike<number>) {
    this.n = Math.floor(pts.length / 3);
    this.cum = new Float64Array(this.n);
    for (let i = 1; i < this.n; i++) {
      const a = i * 3 - 3, b = i * 3;
      this.cum[i] = this.cum[i - 1] + Math.hypot(pts[b] - pts[a], pts[b + 1] - pts[a + 1], pts[b + 2] - pts[a + 2]);
    }
    this.length = this.n ? this.cum[this.n - 1] : 0;
  }
  /** segment index containing arc length s */
  seg(s: number): number {
    let lo = 0, hi = Math.max(0, this.n - 2);
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.cum[m] <= s) lo = m; else hi = m - 1; }
    return lo;
  }
  /** Point at arc length s. Outside [0,length] the end segments are extrapolated. */
  at(s: number, out: PathPoint = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 }): PathPoint {
    const p = this.pts;
    if (this.n < 2) { out.x = p[0]; out.y = p[1]; out.z = p[2]; return out; }
    let i = this.seg(s);
    while (i < this.n - 2 && this.cum[i + 1] - this.cum[i] < 1e-6) i++;
    const a = i * 3, b = a + 3, l = this.cum[i + 1] - this.cum[i] || 1e-6, t = (s - this.cum[i]) / l;
    const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2];
    out.x = p[a] + dx * t; out.y = p[a + 1] + dy * t; out.z = p[a + 2] + dz * t;
    out.heading = headingOf(dx, dz); out.pitch = Math.atan2(dy, Math.hypot(dx, dz));
    return out;
  }
  /** Like at() but heading/pitch come from a chord of `span` metres, so corners turn smoothly. */
  smoothAt(s: number, span = 2, out?: PathPoint): PathPoint {
    const o = this.at(s, out), a = this.at(s - span / 2), b = this.at(s + span / 2);
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    if (dx * dx + dz * dz > 1e-8) { o.heading = headingOf(dx, dz); o.pitch = Math.atan2(dy, Math.hypot(dx, dz)); }
    return o;
  }
  /** arc length of the closest point to (x,z), searched from metre `from` to `to` */
  project(x: number, z: number, from = 0, to = this.length): { s: number; d: number } {
    let best = { s: from, d: Infinity };
    const p = this.pts;
    for (let i = this.seg(from); i < this.n - 1 && this.cum[i] <= to; i++) {
      const a = i * 3, b = a + 3, dx = p[b] - p[a], dz = p[b + 2] - p[a + 2], l2 = dx * dx + dz * dz || 1e-9;
      const t = clamp(((x - p[a]) * dx + (z - p[a + 2]) * dz) / l2, 0, 1);
      const d = Math.hypot(p[a] + dx * t - x, p[a + 2] + dz * t - z), s = this.cum[i] + (this.cum[i + 1] - this.cum[i]) * t;
      if (d < best.d && s >= from - 1e-6 && s <= to + 1e-6) best = { s, d };
    }
    return best;
  }
  slice(from: number, to: number): number[] {
    const o = this.at(from), out = [o.x, o.y, o.z];
    for (let i = this.seg(from) + 1; i < this.n && this.cum[i] < to; i++) if (this.cum[i] > from) out.push(this.pts[i * 3], this.pts[i * 3 + 1], this.pts[i * 3 + 2]);
    const e = this.at(to); out.push(e.x, e.y, e.z);
    return out;
  }
}
