import type { CityMeta } from '../contracts';
/** Height field with the same two-triangles-per-cell interpolation as the ground mesh and tools/citypack. */
export class Terrain {
  constructor(readonly h: Int16Array, readonly nx: number, readonly nz: number, readonly step: number, readonly x0: number, readonly z0: number) {}
  static from(h: Int16Array, m: CityMeta) { return new Terrain(h, m.terrain.nx, m.terrain.nz, m.terrain.step, m.bounds.minX, m.bounds.minZ); }
  /** metres */
  at(x: number, z: number): number {
    const fx = Math.min(Math.max((x - this.x0) / this.step, 0), this.nx - 1.000001), fz = Math.min(Math.max((z - this.z0) / this.step, 0), this.nz - 1.000001);
    const ix = fx | 0, iz = fz | 0, u = fx - ix, v = fz - iz, i = iz * this.nx + ix, h = this.h;
    const a = h[i], d = h[i + this.nx + 1];
    return 0.1 * (u >= v ? a + (h[i + 1] - a) * u + (d - h[i + 1]) * v : a + (d - h[i + this.nx]) * u + (h[i + this.nx] - a) * v);
  }
}
