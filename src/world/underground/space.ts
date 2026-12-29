/** Shared measures of everything below ground. Hall space: origin on the platform edge at floor level, X along the track, -Z over our track. */
import { VEHICLES, type StationAnchors, type VehicleKind } from '../../contracts';
import type { V2 } from '../../actors/vehicles/rail/geo';

/** Island platform between two bores; the stair block stands in its middle. */
export const PLATFORM = 9.5, ZC = PLATFORM / 2;
export const DECK = { y: 5, under: 4.56, x: 30, end: 45.8 };
export const STAIR = { x0: 20, x1: 30, z0: 2.35, z1: 4.45, block0: 2.22, block1: 7.24, esc: [5.27, 6.5] as const };
export const GATE_X = 36.3;
/** opening to the street stairs in the end wall of the mezzanine */
export const EXIT = { z0: 1.7, z1: 7.8, h: 2.75, rise: 5.4 };
/** Straight lines between consecutive anchors are clear in every hall, whatever its length. */
export const STATION_ANCHORS: StationAnchors = { streetArrival: [44.4, 5, 3.4], gate: [37.4, 5, 3.4], gateOut: [35.1, 5, 3.4], stairsTop: [30, 5, 3.4], stairsBottom: [20, 0, 3.4], wait: [0, 0, 1.4] };

export interface Bore { r: number; cy: number /* centre above the rail */; bed: number /* top of the slab, below the rail */ }
/** single-track tube, wide and high enough for the car body in curves and for a raised pantograph */
export function bore(kind: VehicleKind): Bore { return kind === 'train' ? { r: 3.2, cy: 2.48, bed: -0.19 } : kind === 'tram' ? { r: 2.95, cy: 1.9, bed: -0.19 } : { r: 2.85, cy: 1.95, bed: -0.19 }; }
/** arc of the tube from one side of the slab over the crown to the other, (lateral, height above the rail) */
export function boreArc(b: Bore, n: number, grow = 0): V2[] { const r = b.r + grow, a0 = Math.asin(Math.max(-1, (b.bed - b.cy) / r)), out: V2[] = []; for (let i = 0; i <= n; i++) { const a = a0 + (Math.PI - 2 * a0) * i / n; out.push([r * Math.cos(a), b.cy + r * Math.sin(a)]); } return out; }

const RAIL: VehicleKind[] = ['tram', 'train', 'metro', 'funicular'];
/** The caller asks for vehicle length + 14 m of platform, so the length tells the vehicle. */
export const kindFor = (length: number): VehicleKind => RAIL.reduce((a, b) => Math.abs(VEHICLES[b].length + 14 - length) < Math.abs(VEHICLES[a].length + 14 - length) ? b : a);

/** Cross-section of the hall: vertical walls, then a flat superelliptic vault. */
export class Vault {
  readonly a: number; readonly z0: number; readonly z1: number; readonly spring = 2.45; readonly rise = 6.4; readonly n = 2.6;
  constructor(readonly track: number /* distance of the track centre from the platform edge */, margin: number /* from the track centre to the wall */) { this.a = ZC + track + margin; this.z0 = ZC - this.a; this.z1 = ZC + this.a; }
  /** height of the lining at z */
  y(z: number): number { return this.spring + this.rise * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(z - ZC) / this.a), this.n)), 1 / this.n); }
  /** half width at height y */
  half(y: number): number { return y <= this.spring ? this.a : this.a * Math.pow(Math.max(0, 1 - Math.pow((y - this.spring) / this.rise, this.n)), 1 / this.n); }
  /** (z, y) from the +z springing over the crown to the -z springing, `inset` towards the inside */
  arc(n: number, inset = 0, from = 0, to = 1): V2[] {
    const o: V2[] = []; for (let i = 0; i <= n; i++) { const t = Math.PI * (from + (to - from) * i / n), c = Math.cos(t), s = Math.sin(t), k = 2 / this.n, a = this.a - inset, b = this.rise - inset; o.push([ZC + a * Math.sign(c) * Math.pow(Math.abs(c), k), this.spring + b * Math.pow(Math.abs(s), k)]); } return o;
  }
}
