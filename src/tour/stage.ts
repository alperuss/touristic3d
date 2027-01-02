/** Everything the film from above draws over the city: the way, the pins, who moves. */
import * as THREE from 'three';
import { clamp, smooth } from '../core/math';
import type { Sheet } from '../app/sheet';
import type { DrawnLeg } from './lines';
import { Mover } from './mover';
import { Pins, type Free, type Pin } from './pins';
import { LENS, type Tour, type TourFrame, type TourView } from './tour';
import { Way } from './way';

export class Stage {
  readonly object = new THREE.Group(); private film = new THREE.Group(); private warm = new THREE.Group(); readonly way = new Way(); readonly pins = new Pins(); private mover = new Mover(); private legs: DrawnLeg[] = []; private tour: Tour | null = null; private line: number[] = []; private m = new THREE.Matrix4(); private clock = 0; private at = 0; /** pixels where no other name may stand: pins, cards, who moves */ readonly taken: number[][] = []; /** and the line of the way */ readonly dots: number[][] = [];
  constructor() { this.film.add(this.way.object, this.mover.object); this.film.visible = false; const line = new THREE.Mesh(new THREE.BufferGeometry(), this.way.object.material); line.frustumCulled = false; this.warm.add(line, ...this.mover.warm()); this.object.add(this.film, this.warm); this.object.name = 'film'; }
  set(tour: Tour, legs: DrawnLeg[], pins: Pin[], link: number[] | null) { this.tour = tour; this.legs = legs; this.way.set(legs, link); this.pins.set(pins); this.clock = 0; }
  words(pins: Pin[]) { this.pins.set(pins); }
  /** what the one who moves covers on the screen */ get who() { return this.mover.box; }
  clear() { this.tour = null; this.way.clear(); this.pins.clear(); this.film.visible = false; this.taken.length = this.dots.length = 0; }
  /** the mark that comes next, or where something is being done */
  static next(t: Tour, f: TourFrame): number { let n = t.marks.length - 1; for (let i = 0; i < t.marks.length; i++) { const m = t.marks[i]; if (m.f + (m.kind === 'start' ? -0.4 : m.kind === 'board' ? 2 : 1) > f.f) { n = i; break; } } return n; }
  update(dt: number, f: TourFrame | null, cam: THREE.PerspectiveCamera, W: number, H: number, dpr: number, free: Free) {
    const T = this.tour; this.film.visible = !!T && !!f; if (f && f.part !== 'open' && this.warm.children.length) this.warm.clear(); this.taken.length = 0; if (!T || !f) { this.dots.length = 0; return; } const small = Math.min(W, H) < 560, size = small ? 0.92 : 1; if (Math.abs(f.f - this.at) > 0.6) { this.clock = 0; this.pins.hurry(); /* someone has moved the film */ } this.at = f.f; this.way.update(W, H, dpr, f.part === 'open' ? -1 : (this.way.starts[f.leg] ?? 0) + f.m, small ? 0.9 : 1);
    if ((this.clock -= dt) <= 0) { this.clock = 0.25; this.trace(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements, W, H, this.line); this.dots.length = 0; spots(this.line, this.dots); } this.mover.update(dt, T, f, this.legs, cam, W, H, size); this.pins.up = f.part === 'arrive' ? smooth(clamp(f.k * 2.2, 0, 1)) : 0; this.pins.update(dt, cam, W, H, free, Stage.next(T, f), this.line, this.mover.box, size);
    this.taken.push(...this.pins.boxes); if (this.mover.box) this.taken.push(this.mover.box);
  }
  /** what lies below the names */
  glow(ink: Sheet) { if (this.film.visible) this.mover.glow(ink); }
  /** pins, cards and who moves, on the sheet over the picture */
  draw(ink: Sheet) { if (!this.film.visible) return; this.pins.draw(ink, () => this.mover.draw(ink)); this.mover.label(ink); }
  /** what will be covered at another moment `f` of the film, in the picture with the projection `m`: [pins, cards, who moves; the line] */
  foresee(f: TourFrame, m: ArrayLike<number>, W: number, H: number): [number[][], number[][]] { const a: number[][] = [], b: number[][] = [], l: number[] = []; this.pins.foresee(m, W, H, f.part === 'arrive' ? smooth(clamp(f.k * 2.2, 0, 1)) : 0, a); this.mover.foresee(f, m, W, H, a); this.trace(m, W, H, l); spots(l, b); return [a, b]; }
  /** the way as points on the screen, some 14 pixels apart */
  private trace(m: ArrayLike<number>, W: number, H: number, L: number[]) {
    L.length = 0; for (const l of this.legs) { let px = NaN, py = NaN; const p = l.pts; for (let i = 0; i < p.length; i += 3) { const X = p[i], Y = p[i + 1] + 2.5, Z = p[i + 2], w = m[3] * X + m[7] * Y + m[11] * Z + m[15]; if (w < 1) { px = NaN; continue; } const x = ((m[0] * X + m[4] * Y + m[8] * Z + m[12]) / w * 0.5 + 0.5) * W, y = (0.5 - ((m[1] * X + m[5] * Y + m[9] * Z + m[13]) / w) * 0.5) * H, d = Math.hypot(x - px, y - py); if (d < 10) continue; const near = (x > -50 && x < W + 50 && y > -50 && y < H + 50) || (px > -50 && px < W + 50 && py > -50 && py < H + 50); if (d > 0 && near) { const n = Math.min(120, Math.ceil(d / 14)); for (let k = 1; k <= n; k++) { const qx = px + ((x - px) * k) / n, qy = py + ((y - py) * k) / n; if (qx > 0 && qx < W && qy > 0 && qy < H) L.push(qx, qy); } } px = x; py = y; } }
  }
}
const spots = (l: number[], out: number[][]) => { for (let i = 0; i < l.length; i += 2) out.push([l[i] - 6, l[i + 1] - 6, l[i] + 6, l[i + 1] + 6]); };
/** the film's camera for a lens and for panels that cover a part of the height */
export function through(v: TourView, fov: number, high: number): TourView { v.dist *= LENS / (Math.tan((fov * Math.PI) / 360) * high); return v; }
