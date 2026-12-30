/** A tiny synthetic city: a pavement grid with a hill, one bus line, one metro line and one ferry. */
import { Walk, type TransitData, type TransitStop } from '../src/contracts';
import type { WalkView } from '../src/routing/walk';

export const height = (x: number, z: number) => 6 * Math.exp(-((x - 900) ** 2 + z ** 2) / 90000);
export function gridWalk(nx = 61, nz = 21, d = 50): WalkView & { id(i: number, j: number): number; nearest(x: number, z: number, max: number): number } {
  const pos: number[] = [], adj: { e: number; v: number; f: boolean }[][] = [], E: [number, number, Walk][] = [], id = (i: number, j: number) => j * nx + i;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = i * d, z = (j - (nz >> 1)) * d; pos.push(x, height(x, z), z); adj.push([]); }
  const link = (a: number, b: number, k: Walk) => { const e = E.length; E.push([a, b, k]); adj[a].push({ e, v: b, f: true }); adj[b].push({ e, v: a, f: false }); };
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { if (i + 1 < nx) link(id(i, j), id(i + 1, j), i % 7 === 3 ? Walk.Signal : Walk.Sidewalk); if (j + 1 < nz) link(id(i, j), id(i, j + 1), i === 5 ? Walk.Steps : Walk.Sidewalk); }
  return {
    nodes: pos.length / 3, pos, id, each: (u, f) => { for (const a of adj[u]) f(a.e, a.v, a.f); }, len: () => d, kind: (e) => E[e][2], name: (e) => (Math.abs(pos[E[e][0] * 3 + 2] - pos[E[e][1] * 3 + 2]) < 1 ? `Row ${Math.round(pos[E[e][0] * 3 + 2] / d)}` : `Col ${Math.round(pos[E[e][0] * 3] / d)}`),
    geometry: (e) => { const [a, b] = E[e]; return [pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2], pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]]; },
    nearest: (x, z, max) => { const i = Math.round(x / d), j = Math.round(z / d) + (nz >> 1); if (i < 0 || j < 0 || i >= nx || j >= nz) return -1; const n = id(i, j); return Math.hypot(pos[n * 3] - x, pos[n * 3 + 2] - z) <= max ? n : -1; },
  };
}
export function fakeTransit(): TransitData {
  const stops: TransitStop[] = [], add = (name: string, mode: TransitStop['mode'], x: number, z: number, under = false) => stops.push({ id: `s${stops.length}`, name, mode, x, y: height(x, z) - (under ? 18 : 0), z, heading: 0, shelter: true, bench: true, underground: under, access: [], lines: [] }) - 1;
  const bus = [150, 500, 850, 1200, 1600, 2000, 2400, 2800].map((x, i) => add(`Bus ${i}`, 'bus', x, 5.2)), metro = [200, 1000, 1900, 2850].map((x, i) => add(`Metro ${i}`, 'metro', x, 103, true)), ferry = [100, 2900].map((x, i) => add(`Pier ${i}`, 'ferry', x, 420));
  const shape = (z: number, dy: number) => { const p: number[] = []; for (let x = -200; x <= 3200; x += 20) p.push(x, height(x, z) + dy, z); return p; };
  const line = (id: string, mode: TransitStop['mode'], st: number[], z: number, dy: number, speed: number, dwell: number, headway: number) => { stops.forEach((s, i) => { if (st.includes(i)) s.lines.push(id); }); const xs = st.map((i) => stops[i].x), run = [0]; for (let i = 1; i < xs.length; i++) run.push(run[i - 1] + (xs[i] - xs[i - 1]) / speed + dwell); return { id, ref: id, name: id, mode, color: '#1f4e9e', textColor: '#ffffff', headway, headwayKnown: false, patterns: [{ id: `${id}:0`, headsign: stops[st[st.length - 1]].name, stops: st, shape: shape(z, dy), dist: xs.map((x) => x + 200), under: mode === 'metro' ? [0, 3400] : [], run, circular: false }] }; };
  return { stops, lines: [line('B1', 'bus', bus, 3, 0, 6.5, 12, 480), line('M1', 'metro', metro, 100, -19, 14, 25, 240), line('F1', 'ferry', ferry, 428, -1, 6, 60, 1200)] };
}
