/** Everything the film from above draws over the city: the way, the pins, who moves. */
import * as THREE from 'three';
import { clamp, smooth } from '../core/math';
import type { DrawnLeg } from './lines';
import { Mover } from './mover';
import { Pins, type Free, type Pin } from './pins';
import { LENS, type Tour, type TourFrame, type TourView } from './tour';
import { Way } from './way';

export class Stage {
  readonly object = new THREE.Group(); private film = new THREE.Group(); private warm = new THREE.Group(); readonly way = new Way(); readonly pins = new Pins(); private mover = new Mover(); private legs: DrawnLeg[] = []; private tour: Tour | null = null; private line: number[] = []; private v = new THREE.Vector3(); private clock = 0; /** pixels where no other name may stand */ readonly taken: number[][] = [];
  constructor() { this.film.add(this.way.object, this.pins.object, this.mover.object); this.film.visible = false; const line = new THREE.Mesh(new THREE.BufferGeometry(), this.way.object.material); line.frustumCulled = false; this.warm.add(line, ...this.mover.warm()); this.object.add(this.film, this.warm); this.object.name = 'film'; }
  set(tour: Tour, legs: DrawnLeg[], pins: Pin[], link: number[] | null) { this.tour = tour; this.legs = legs; this.way.set(legs, link); this.pins.set(pins); this.clock = 0; }
  words(pins: Pin[]) { this.pins.set(pins); }
  clear() { this.tour = null; this.way.clear(); this.pins.clear(); this.film.visible = false; this.taken.length = 0; }
  /** the mark that comes next, or where something is being done */
  static next(t: Tour, f: TourFrame): number { let n = t.marks.length - 1; for (let i = 0; i < t.marks.length; i++) { const m = t.marks[i]; if (m.f + (m.kind === 'start' ? -0.4 : m.kind === 'board' ? 2 : 1) > f.f) { n = i; break; } } return n; }
  update(dt: number, f: TourFrame | null, cam: THREE.PerspectiveCamera, W: number, H: number, dpr: number, free: Free) {
    const T = this.tour; this.film.visible = !!T && !!f; if (f && f.part !== 'open' && this.warm.children.length) this.warm.clear(); this.taken.length = 0; if (!T || !f) return; const small = Math.min(W, H) < 560, size = small ? 0.92 : 1; this.way.update(W, H, dpr, f.part === 'open' ? -1 : (this.way.starts[f.leg] ?? 0) + f.m, small ? 0.9 : 1);
    if ((this.clock -= dt) <= 0) { this.clock = 0.25; this.trace(cam, W, H); } this.mover.update(dt, T, f, this.legs, cam, W, H, size); this.pins.up = f.part === 'arrive' ? smooth(clamp(f.k * 2.2, 0, 1)) : 0; this.pins.update(dt, cam, W, H, free, Stage.next(T, f), this.line, this.mover.box, size);
    this.taken.push(...this.pins.boxes); if (this.mover.box) this.taken.push(this.mover.box); for (let i = 0; i < this.line.length; i += 2) this.taken.push([this.line[i] - 6, this.line[i + 1] - 6, this.line[i] + 6, this.line[i + 1] + 6]);
  }
  /** the way as points on the screen, some 14 pixels apart */
  private trace(cam: THREE.PerspectiveCamera, W: number, H: number) {
    const L = this.line; L.length = 0; for (const l of this.legs) { let px = NaN, py = NaN; const p = l.pts; for (let i = 0; i < p.length; i += 3) { const v = this.v.set(p[i], p[i + 1] + 2.5, p[i + 2]); if (v.applyMatrix4(cam.matrixWorldInverse).z > -1) { px = NaN; continue; } v.applyMatrix4(cam.projectionMatrix); const x = (v.x * 0.5 + 0.5) * W, y = (0.5 - v.y * 0.5) * H, d = Math.hypot(x - px, y - py); if (d < 10) continue; const near = (x > -50 && x < W + 50 && y > -50 && y < H + 50) || (px > -50 && px < W + 50 && py > -50 && py < H + 50); if (d > 0 && near) { const n = Math.min(120, Math.ceil(d / 14)); for (let k = 1; k <= n; k++) { const qx = px + ((x - px) * k) / n, qy = py + ((y - py) * k) / n; if (qx > 0 && qx < W && qy > 0 && qy < H) L.push(qx, qy); } } px = x; py = y; } }
  }
}
/** the film's camera for a lens and for panels that cover a part of the height */
export function through(v: TourView, fov: number, high: number): TourView { v.dist *= LENS / (Math.tan((fov * Math.PI) / 360) * high); return v; }
