/** What the film from above needs of the city, and in which order. Pure. */
import type { Focus } from '../world/world';
import { clamp } from '../core/math';

/** from farther away the printed overview tells more than houses do; up to CLOSE one looks into the streets, up to FINE at single trees */
export const HIGH = 1700, CLOSE = 620, FINE = 430;
interface View { x: number; z: number; dist: number }
/**
 * The places of the coming views, the most urgent first: where the film is now; then everything it looks at from nearby, to its very end
 * (on a slow line the goal must not be the part that is missing); then what it flies over.
 * @param view camera of a film second @param from film second of now @param length of the film
 */
export function wanted(view: (f: number) => View, from: number, length: number): Focus[] {
  const out: Focus[] = []; for (let f = from, end = false; !end; f += 0.8) {
    end = f >= length; const v = view(Math.min(f, length)), t = f - from; if (v.dist > HIGH) continue; const near = v.dist < CLOSE, r = clamp(v.dist * 0.75, 200, 850), last = out.find((q) => q.fine === v.dist < FINE && Math.hypot(q.x - v.x, q.z - v.z) < r * 0.3 && q.r >= r * 0.85); if (last) continue;
    out.push({ x: v.x, z: v.z, r, w: near ? (t < 4.5 ? -0.5 : 0.1) + t * 0.02 : (t < 4.5 ? 0.2 : 0.8) + t * 0.04, fine: v.dist < FINE });
  } return out.sort((a, b) => a.w - b.w);
}
/** a circle around some places, with a margin for the edge of the picture */
export function circle(p: { x: number; z: number }[]): { x: number; z: number; r: number } {
  const x = p.map((q) => q.x), z = p.map((q) => q.z), x0 = Math.min(...x), x1 = Math.max(...x), z0 = Math.min(...z), z1 = Math.max(...z); return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.max(2200, Math.hypot(x1 - x0, z1 - z0) * 1.15 + 600) };
}
