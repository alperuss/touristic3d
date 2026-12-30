/**
 * The space people leave to the traveller: an arm's length around him, his next steps, and the line of sight of the camera behind him.
 * They swerve to the side as somebody does who comes towards you on the pavement; nobody is taken away.
 */
import { clamp } from '../../core/math';

/** nobody comes closer than this, metres between the middles of two people */
export const ARM = 1.15;
const AHEAD = 1.7, TAPER = 2.4, LENS = 1.8, SIGHT = 0.62;
interface Spot { x: number; z: number }

export class Room {
  private on = false; private x = 0; private z = 0; private s = 0; private c = -1; private ex = 0; private ez = 0; private eye = false; private L = 0;
  /** @param at the traveller on foot, @param h where he looks, @param eye the camera; one far away or high above stands in nobody's way */
  set(at: { x: number; y: number; z: number } | undefined, h = 0, eye?: { x: number; y: number; z: number } | null) {
    this.on = !!at; if (!at) return; this.x = at.x; this.z = at.z; this.s = Math.sin(h); this.c = -Math.cos(h);
    this.L = eye ? Math.hypot(eye.x - at.x, eye.z - at.z) : 0; this.eye = !!eye && this.L > 0.4 && this.L < 9 && Math.abs(eye.y - at.y) < 1.6 + this.L * 0.25; if (eye) { this.ex = eye.x; this.ez = eye.z; }
  }
  /** moves p out of the way, sideways if he is in front; `seed` decides for those who stand exactly in the middle */
  push(p: Spot, seed = 0): boolean {
    if (!this.on) return false; let dx = p.x - this.x, dz = p.z - this.z; if (Math.abs(dx) > 12 || Math.abs(dz) > 12) return false; const x0 = p.x, z0 = p.z, half = seed < 0.5 ? -1 : 1;
    const f = dx * this.s + dz * this.c, r = dz * this.s - dx * this.c /* to his right */, room = ARM * (1 - clamp((f - AHEAD) / TAPER, 0, 1)); // in front of him a wedge: who comes towards him turns aside early
    if (f > 0 && Math.abs(r) < room) { const k = (Math.abs(r) < 0.03 ? half : Math.sign(r)) * room - r; p.x -= this.c * k; p.z += this.s * k; dx = p.x - this.x; dz = p.z - this.z; }
    const d = Math.hypot(dx, dz); if (d < ARM) { const k = d > 0.01 ? ARM / d : 0; if (k) { p.x = this.x + dx * k; p.z = this.z + dz * k; } else { p.x = this.x - this.c * ARM * half; p.z = this.z + this.s * ARM * half; } }
    if (this.eye) {
      const vx = (this.x - this.ex) / this.L, vz = (this.z - this.ez) / this.L, ax = p.x - this.ex, az = p.z - this.ez, u = ax * vx + az * vz, w = az * vx - ax * vz, near = LENS + (SIGHT - LENS) * clamp(u - 1.2, 0, 1); // the lens needs more room than the line of sight
      if (u > -LENS * 0.6 && u < this.L && Math.abs(w) < near) { const k = (Math.abs(w) < 0.03 ? half : Math.sign(w)) * near - w; p.x -= vz * k; p.z += vx * k; }
    }
    return p.x !== x0 || p.z !== z0;
  }
}
