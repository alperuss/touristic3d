/**
 * One clock for all traffic lights. Lights register when their cell is built; lights standing together form a junction with one
 * grid orientation and one offset, so opposite approaches are green together and cross traffic is red. Cars ask the same function.
 */
import { TAU } from '../../core/math';

/** cycle: green, amber, all-red for axis A, then the same for axis B (seconds) */
export const CYCLE = 44, GREEN = 17, AMBER = 3, RED_AMBER = 1.5;
interface Light { x: number; z: number; h: number; cell: number }
interface Junction { x: number; z: number; theta: number; off: number }
const LINK = 34, grid = new Map<string, Junction[]>(), byCell = new Map<number, { k: string; j: Junction }[]>();
const gk = (x: number, z: number) => `${Math.floor(x / 48)},${Math.floor(z / 48)}`;
/** neighbouring junctions drift slowly against each other, and two halves of one junction never differ by more than a second */
const offset = (x: number, z: number) => ((((x * 0.047 + z * 0.031) % CYCLE) + CYCLE) % CYCLE);

/** @param l x,z,heading per light (world) @returns seconds to add to the time for each light: `phase(t + r)` */
export function registerSignals(cell: number, l: Float32Array): Float32Array {
  dropSignals(cell); const n = l.length / 3, root = Array.from({ length: n }, (_, i) => i), find = (i: number): number => (root[i] === i ? i : (root[i] = find(root[i]))), mine: { k: string; j: Junction }[] = [], out = new Float32Array(n);
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) if (Math.hypot(l[i * 3] - l[j * 3], l[i * 3 + 1] - l[j * 3 + 1]) < LINK) root[find(i)] = find(j);
  const groups = new Map<number, number[]>(); for (let i = 0; i < n; i++) { const r = find(i); groups.set(r, [...(groups.get(r) ?? []), i]); }
  for (const g of groups.values()) {
    let c = 0, s = 0, x = 0, z = 0; for (const i of g) { const h = l[i * 3 + 2]; c += Math.cos(4 * h); s += Math.sin(4 * h); x += l[i * 3] / g.length; z += l[i * 3 + 1] / g.length; }
    const j: Junction = { x, z, theta: Math.atan2(s, c) / 4, off: offset(x, z) }, k = gk(x, z); grid.set(k, [...(grid.get(k) ?? []), j]); mine.push({ k, j }); for (const i of g) out[i] = j.off + axis(j.theta, l[i * 3 + 2]) * (CYCLE / 2);
  }
  byCell.set(cell, mine); return out;
}
export function dropSignals(cell: number) { for (const { k, j } of byCell.get(cell) ?? []) { const l = (grid.get(k) ?? []).filter((q) => q !== j); if (l.length) grid.set(k, l); else grid.delete(k); } byCell.delete(cell); }
const axis = (theta: number, h: number) => Math.abs(Math.round((h - theta) / (TAU / 4))) % 2;

export type SignalState = 'green' | 'amber' | 'red' | 'redAmber';
export function phase(t: number): SignalState { t = ((t % CYCLE) + CYCLE) % CYCLE; return t < GREEN ? 'green' : t < GREEN + AMBER ? 'amber' : t > CYCLE - RED_AMBER ? 'redAmber' : 'red'; }
/** what a driver arriving at (x,z) with this heading sees; `heading` may also be the direction the lamp faces */
export function signalAt(x: number, z: number, heading: number, time: number): SignalState {
  let best: Junction | null = null, bd = 45; const gx = Math.floor(x / 48), gz = Math.floor(z / 48);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of grid.get(`${gx + i},${gz + j}`) ?? []) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd) { bd = d; best = q; } }
  return phase(time + (best ? best.off : offset(x, z)) + axis(best ? best.theta : 0, heading) * (CYCLE / 2));
}
/** pedestrians cross while the cars they cross (heading = walking direction) wait */
export const walkAt = (x: number, z: number, heading: number, time: number) => { const s = signalAt(x, z, heading, time); return s === 'green'; };
