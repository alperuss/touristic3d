/** Building footprints as walls for camera collision, line of sight and picking. */
import type { CellData } from '../contracts';
import { BFlag, Prop } from '../contracts';

interface Cell { x0: number; z0: number; w: number; d: number; n: number; grid: Uint32Array; list: Uint32Array; c: CellData; box: Float32Array; /** x, z, foot, top, radius of the pieces in the street that hide a person */ bulk: Float32Array }
interface Hit { cell: CellData; i: number; base: number; top: number }
const N = 16; // buckets per cell side
/** street furniture one cannot look past: radius and height */
const BULK: Partial<Record<Prop, [r: number, h: number]>> = { [Prop.Statue]: [1, 4.6], [Prop.Column]: [0.85, 7], [Prop.Kiosk]: [1.7, 3.2], [Prop.FoodCart]: [1.3, 2.6], [Prop.Fountain]: [2, 1.7] };

export class Obstacles {
  private cells = new Map<number, Cell>();
  add(c: CellData) {
    const b = c.buildings, lists: number[][] = Array.from({ length: N * N }, () => []), box = new Float32Array(b.n * 4), x0 = -c.w / 2, z0 = -c.d / 2;
    for (let i = 0; i < b.n; i++) {
      let ax = 1e9, az = 1e9, bx = -1e9, bz = -1e9; for (let v = b.ringV[b.ring[i]]; v < b.ringV[b.ring[i] + 1]; v++) { ax = Math.min(ax, b.v[v * 2]); bx = Math.max(bx, b.v[v * 2]); az = Math.min(az, b.v[v * 2 + 1]); bz = Math.max(bz, b.v[v * 2 + 1]); }
      box.set([ax, az, bx, bz], i * 4); if (b.flags[i] & BFlag.Hidden && !(b.flags[i] & BFlag.Monument)) continue;
      const q = (v: number, o: number, s: number) => Math.max(0, Math.min(N - 1, Math.floor(((v - o) / s) * N)));
      for (let k = q(az, z0, c.d); k <= q(bz, z0, c.d); k++) for (let j = q(ax, x0, c.w); j <= q(bx, x0, c.w); j++) lists[k * N + j].push(i);
    }
    const grid = new Uint32Array(N * N + 1); let s = 0; lists.forEach((l, i) => { grid[i] = s; s += l.length; }); grid[N * N] = s;
    const bulk: number[] = [], p = c.props; for (let i = 0; i < p.length; i += 6) { const q = BULK[p[i + 4] as Prop]; if (q) bulk.push(p[i] + c.cx, p[i + 2] + c.cz, p[i + 1], p[i + 1] + q[1], q[0]); }
    this.cells.set(c.key, { x0: c.cx + x0, z0: c.cz + z0, w: c.w, d: c.d, n: b.n, grid, list: Uint32Array.from(lists.flat()), c, box, bulk: Float32Array.from(bulk) });
  }
  remove(key: number) { this.cells.delete(key); }
  clear() { this.cells.clear(); }

  /** the building at (x,z), null in the open. Towers and landmarks are stacks of parts: with y it is the one that something from y to y + h touches, without it the lowest. */
  at(x: number, z: number, y?: number, h = 0): Hit | null {
    let low: Hit | null = null;
    for (const q of this.cells.values()) {
      if (x < q.x0 - 40 || z < q.z0 - 40 || x > q.x0 + q.w + 40 || z > q.z0 + q.d + 40) continue;
      const gx = Math.max(0, Math.min(N - 1, Math.floor(((x - q.x0) / q.w) * N))), gz = Math.max(0, Math.min(N - 1, Math.floor(((z - q.z0) / q.d) * N))), lx = x - q.c.cx, lz = z - q.c.cz, b = q.c.buildings;
      for (let k = q.grid[gz * N + gx]; k < q.grid[gz * N + gx + 1]; k++) { const i = q.list[k]; if (lx < q.box[i * 4] || lz < q.box[i * 4 + 1] || lx > q.box[i * 4 + 2] || lz > q.box[i * 4 + 3]) continue; const base = b.groundMin[i] + b.minHeight[i], top = b.groundMin[i] + b.height[i]; if (y !== undefined ? y < top && y + h > base : !low || base < low.base) { if (!inside(b, i, lx, lz)) continue; low = { cell: q.c, i, base, top }; if (y !== undefined) return low; } }
    }
    return low;
  }
  /** the highest roof over a point, -Infinity in the open */
  topAt(x: number, z: number): number { let t = -Infinity; for (let h = this.at(x, z), k = 0; h && k < 40; k++) { t = Math.max(t, h.top); h = this.at(x, z, t + 0.5, 400); } return t; }
  /** is a point among the leaves of a tree, or so close to its trunk that it fills the picture? */
  crown(x: number, y: number, z: number): boolean {
    for (const q of this.cells.values()) { if (x < q.x0 - 6 || z < q.z0 - 6 || x > q.x0 + q.w + 6 || z > q.z0 + q.d + 6) continue; const t = q.c.trees, lx = x - q.c.cx, lz = z - q.c.cz; for (let i = 0; i < t.length; i += 6) { const dx = t[i] - lx; if (dx > 6 || dx < -6) continue; const dz = t[i + 2] - lz, h = t[i + 3], r = Math.max(1.3, h * 0.34), v = y - t[i + 1]; const d2 = dx * dx + dz * dz; if (v > h * 0.26 ? d2 < r * r && v < h + 0.5 : d2 < 1.2 && v > -0.5) return true; } } return false;
  }
  /** how far (0..1) one can go from a to b before entering a building; coarse steps of ~0.6 m, meant for short camera rays */
  clear01(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    const L = Math.hypot(bx - ax, by - ay, bz - az), n = Math.max(2, Math.min(60, Math.ceil(L / 0.6))), own = this.at(ax, az), seed = own?.cell.buildings.seed[own.i]; // whoever stands in an open footprint (arcade, tower on legs) sees out of it
    for (let k = 1; k <= n; k++) { const t = k / n, y = ay + (by - ay) * t, h = this.at(ax + (bx - ax) * t, az + (bz - az) * t, y - 0.3, 0.6); if (h && !(own && h.cell.buildings.seed[h.i] === seed)) return Math.min((k - 1) / n, this.past(ax, ay, az, bx, by, bz)); }
    return this.past(ax, ay, az, bx, by, bz);
  }
  /** the same for statues, columns and kiosks; whoever stands at one sees past it */
  private past(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
    const dx = bx - ax, dz = bz - az, L2 = Math.max(dx * dx + dz * dz, 1e-6), L = Math.sqrt(L2); let best = 1;
    for (const q of this.cells.values()) for (let i = 0, s = q.bulk; i < s.length; i += 5) {
      const x = s[i] - ax, z = s[i + 1] - az, r = s[i + 4]; if (Math.abs(x) > L + r || Math.abs(z) > L + r || x * x + z * z < r * r) continue; const t = Math.max(0, Math.min(1, (x * dx + z * dz) / L2)), d2 = (x - dx * t) ** 2 + (z - dz * t) ** 2, y = ay + (by - ay) * t;
      if (d2 < r * r && y > s[i + 2] && y < s[i + 3]) best = Math.min(best, Math.max(0, t - Math.sqrt(r * r - d2) / L));
    }
    return best;
  }
}
function inside(b: CellData['buildings'], i: number, x: number, z: number): boolean {
  let c = false;
  for (let r = b.ring[i]; r < b.ring[i + 1]; r++) for (let a = b.ringV[r], e = b.ringV[r + 1], p = e - 1; a < e; p = a++) { const xa = b.v[a * 2], za = b.v[a * 2 + 1], xp = b.v[p * 2], zp = b.v[p * 2 + 1]; if (za > z !== zp > z && x < ((xp - xa) * (z - za)) / (zp - za) + xa) c = !c; }
  return c;
}
