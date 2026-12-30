/** People who fill the open squares: some stroll across, some stand together and talk. Paths of the map only cross a square, real life does not keep to them. */
import { Mat, type CellData } from '../../contracts';
import { damp, angleDelta, rng } from '../../core/math';

interface Folk { x: number; y: number; z: number; h: number; tx: number; tz: number; v: number; ph: number; pause: number }
export interface SquareGround { ground(x: number, z: number): number; blocked(x: number, z: number): boolean }
const G = 2, key = (x: number, z: number) => (Math.floor(x / G) + 50000) * 100003 + Math.floor(z / G) + 50000;

export class Squares {
  private paved = new Set<number>(); private blocks = new Map<number, { keys: number[]; open: Float32Array }>(); private list: Folk[] = []; private r = rng(97); private here = 0; private seen = { x: 1e9, z: 0, n: -1 };
  constructor(private world: SquareGround) {}
  addBlock(id: number, cells: readonly CellData[]) { for (const _ of this.fill(id, cells)) void _; }
  /** the same cell by cell: large squares are thousands of lattice points */
  *fill(id: number, cells: readonly CellData[]): Generator<void> {
    if (this.blocks.has(id)) return; const keys: number[] = [], pts: number[] = [], open: number[] = [], mine = { keys, open: new Float32Array(0) }; this.blocks.set(id, mine);
    for (const c of cells) {
      if (c !== cells[0]) { yield; if (this.blocks.get(id) !== mine) return; } const g = c.ground, v = g.v; if (!g.index.length) continue;
      for (let i = g.range[Mat.Plaza]; i + 2 < g.range[Mat.Plaza + 1]; i += 3) { // lattice points inside each paved triangle
        const [a, b, d] = [g.index[i] * 2, g.index[i + 1] * 2, g.index[i + 2] * 2], ax = v[a] + c.cx, az = v[a + 1] + c.cz, bx = v[b] + c.cx, bz = v[b + 1] + c.cz, dx = v[d] + c.cx, dz = v[d + 1] + c.cz, D = (bx - ax) * (dz - az) - (dx - ax) * (bz - az); if (Math.abs(D) < 0.05) continue;
        for (let x = Math.ceil(Math.min(ax, bx, dx) / G - 0.5) * G + G / 2; x <= Math.max(ax, bx, dx); x += G) for (let z = Math.ceil(Math.min(az, bz, dz) / G - 0.5) * G + G / 2; z <= Math.max(az, bz, dz); z += G) { const u = ((x - ax) * (dz - az) - (dx - ax) * (z - az)) / D, w = ((bx - ax) * (z - az) - (x - ax) * (bz - az)) / D; if (u < 0 || w < 0 || u + w > 1) continue; const k = key(x, z); if (!this.paved.has(k)) { this.paved.add(k); keys.push(k); pts.push(x, z); } }
      }
    }
    // only the wide parts: a walking street has its own people
    for (let i = 0; i < pts.length; i += 2) { const x = pts[i], z = pts[i + 1]; if (this.on(x - 7, z) && this.on(x + 7, z) && this.on(x, z - 7) && this.on(x, z + 7)) open.push(x, z); }
    mine.open = new Float32Array(open); this.seen.n = -1;
  }
  removeBlock(id: number) { const b = this.blocks.get(id); if (!b) return; for (const k of b.keys) this.paved.delete(k); this.blocks.delete(id); this.seen.n = -1; }
  private on(x: number, z: number) { return this.paved.has(key(x, z)); }
  private free(x: number, z: number) { return this.on(x, z) && !this.world.blocked(x, z); }
  /** square metres of open square within R */
  private area(x: number, z: number, R: number) {
    if (this.seen.n === this.blocks.size && Math.hypot(this.seen.x - x, this.seen.z - z) < 15) return this.here; this.seen = { x, z, n: this.blocks.size }; let n = 0; for (const b of this.blocks.values()) for (let i = 0; i < b.open.length; i += 2) if (Math.abs(b.open[i] - x) < R && Math.abs(b.open[i + 1] - z) < R) n++; return (this.here = n * G * G);
  }
  /** a clear straight way over the square, ahead of h */
  private aim(p: Folk, any: boolean): boolean {
    for (let k = 0; k < 7; k++) { const a = any ? this.r() * Math.PI * 2 : p.h + (this.r() - 0.5) * (0.9 + k * 0.7), L = 9 + this.r() * 30, s = Math.sin(a), c = -Math.cos(a); let d = 1; while (d < L && this.free(p.x + s * d, p.z + c * d)) d += 1; if (d < 6) continue; d -= 1.6; p.tx = p.x + s * d; p.tz = p.z + c * d; return true; }
    return false;
  }
  private spawn(x: number, z: number, R: number, min: number) {
    let n = 0; for (const b of this.blocks.values()) n += b.open.length / 2; if (!n) return; let q = Math.floor(this.r() * n), px = 0, pz = 0; for (const b of this.blocks.values()) { if (q < b.open.length / 2) { px = b.open[q * 2]; pz = b.open[q * 2 + 1]; break; } q -= b.open.length / 2; }
    const d = Math.hypot(px - x, pz - z); if (d > R || d < min || !this.free(px, pz)) return; const y = this.world.ground(px, pz), folk = (qx: number, qz: number, h: number, pause: number): Folk => ({ x: qx, y, z: qz, h, tx: qx, tz: qz, v: 0.75 + this.r() * 0.6, ph: this.r(), pause });
    if (this.r() < 0.3) { const m = this.r() < 0.6 ? 2 : 3, a0 = this.r() * 6.28, stay = 25 + this.r() * 60; for (let i = 0; i < m; i++) { const a = a0 + (i / m) * Math.PI * 2; this.list.push(folk(px + Math.sin(a) * 0.5, pz - Math.cos(a) * 0.5, a + Math.PI, stay + i * 0.4)); } return; } // two or three in a ring, facing each other
    const p = folk(px, pz, this.r() * 6.28, this.r() < 0.15 ? 4 + this.r() * 12 : 0); if (this.aim(p, true)) { p.h = Math.atan2(p.tx - p.x, -(p.tz - p.z)); this.list.push(p); if (this.r() < 0.35) { const c = Math.cos(p.h) * 0.75, s = Math.sin(p.h) * 0.75; this.list.push({ ...p, x: p.x + c, z: p.z + s, tx: p.tx + c, tz: p.tz + s, ph: this.r() }); } }
  }
  /** moves everybody and hands them to `put`; returns how many there are. `busy` 0..3 near sights */
  update(dt: number, x: number, z: number, R: number, max: number, busy: number, avoid: { x: number; z: number } | undefined, put: (x: number, y: number, z: number, h: number, v: number, ph: number) => void): number {
    const want = Math.min(max, Math.round((this.area(x, z, R) / 150) * Math.min(1.6, 0.5 + busy * 0.45))), fill = this.list.length < want * 0.5; for (let k = 0; k < (fill ? 60 : 3) && this.list.length < want; k++) this.spawn(x, z, R, fill ? 4 : R * 0.4);
    const keep: Folk[] = [];
    for (const p of this.list) {
      if (Math.hypot(p.x - x, p.z - z) > R * 1.2 || (keep.length >= max)) continue; let v = 0;
      if (p.pause > 0) p.pause -= dt;
      else { const dx = p.tx - p.x, dz = p.tz - p.z, d = Math.hypot(dx, dz); if (d < 0.4) { if (this.r() < 0.2) p.pause = 3 + this.r() * 9; else if (!this.aim(p, false) && !this.aim(p, true)) continue; } else { const s = Math.min(d, p.v * dt); p.x += (dx / d) * s; p.z += (dz / d) * s; v = p.v; p.h += angleDelta(p.h, Math.atan2(dx, -dz)) * damp(5, dt); p.y += (this.world.ground(p.x, p.z) - p.y) * damp(9, dt); } }
      if (avoid) { const dx = p.x - avoid.x, dz = p.z - avoid.z, d = Math.hypot(dx, dz); if (d < 0.8 && d > 0.01) { p.x += (dx / d) * (0.8 - d); p.z += (dz / d) * (0.8 - d); } }
      put(p.x, p.y, p.z, p.h, v, p.ph); keep.push(p);
    }
    this.list = keep; return keep.length;
  }
}
