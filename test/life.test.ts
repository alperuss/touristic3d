import { describe, expect, it } from 'vitest';
import { RoadClass, Walk, type DriveNet, type NetBlock, type NetPart } from '../src/contracts';
import { Traffic } from '../src/world/life/traffic';
import { People } from '../src/world/life/people';

/** square grid of streets n x n, spacing d */
function part(n: number, d: number, kind: (i: number) => number): NetPart {
  const node: number[] = [], a: number[] = [], b: number[] = []; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) node.push(i * d, 0, j * d);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { if (i + 1 < n) { a.push(j * n + i); b.push(j * n + i + 1); } if (j + 1 < n) { a.push(j * n + i); b.push(j * n + n + i); } }
  const v: number[] = [], geo = [0]; a.forEach((x, i) => { v.push(...node.slice(x * 3, x * 3 + 3), ...node.slice(b[i] * 3, b[i] * 3 + 3)); geo.push((i + 1) * 2); });
  return { node: Float32Array.from(node), a: Uint32Array.from(a), b: Uint32Array.from(b), kind: Uint8Array.from(a.map((_, i) => kind(i))), len: new Float32Array(a.length).fill(d), geo: Uint32Array.from(geo), v: Float32Array.from(v), name: new Uint16Array(a.length), names: [''], border: new Uint32Array(0) };
}
const base = part(6, 90, (i) => (i % 3 ? RoadClass.Tertiary : RoadClass.Primary)), n = base.a.length;
const drive: DriveNet = { ...base, oneway: new Uint8Array(n), half: new Float32Array(n).fill(4.2), lanes: new Uint8Array(n).fill(2), speed: new Uint8Array(n).fill(50), bus: new Uint8Array(n) };
const net = { key: 1, walk: part(6, 90, () => Walk.Sidewalk), drive, rail: { ...part(1, 1, () => 0), under: new Uint8Array(0) } } as NetBlock, focus = { x: 225, y: 0, z: 225 } as never;

describe('ambient life', () => {
  it('cars keep moving, keep their distance and never teleport', () => {
    const last = new Map<number, [number, number]>(); let jumps = 0, crash = 0, moved = 0, cars: number[][] = [];
    const sink = { count: 0, set: (i: number, x: number, _y: number, z: number, h: number, _p: number, k: number) => { cars[i] = [x, z, h, k]; }, commit: () => {} };
    const T = new Traffic(sink, { kinds: [{ kind: 0, w: 1, len: 4.4 }], parked: [{ kind: 1, w: 1 }], colors: 5 }, 40, 60, false); T.addBlock(net); T.setSignals(new Float32Array([180, 180]));
    for (let t = 0; t < 120; t += 1 / 30) { cars = []; T.update(1 / 30, t, focus, { night: 0, radius: 400 }); const run = cars.slice(0, sink.count).filter((c) => c[3] === 0); if (t > 5) for (let i = 0; i < run.length; i++) for (let j = i + 1; j < run.length; j++) if (Math.hypot(run[i][0] - run[j][0], run[i][1] - run[j][1]) < 1.2) crash++; run.forEach((c, i) => { const l = last.get(i); if (l) { const d = Math.hypot(c[0] - l[0], c[1] - l[1]); moved += d; if (d > 1.2 && d < 20) jumps++; } last.set(i, [c[0], c[1]]); }); }
    console.log({ count: sink.count, jumps, crash, moved: Math.round(moved) }); expect(moved).toBeGreaterThan(5000); expect(jumps).toBeLessThan(40); expect(crash / 3600).toBeLessThan(1.5);
  });
  it('cars wait for somebody on the road and pass parked cars without touching them', () => {
    let cars: number[][] = []; const sink = { count: 0, set: (i: number, x: number, _y: number, z: number, h: number, _p: number, k: number) => { cars[i] = [x, z, h, k]; }, commit: () => {} };
    const T = new Traffic(sink, { kinds: [{ kind: 0, w: 1, len: 4.4 }], parked: [{ kind: 1, w: 1 }], colors: 5 }, 40, 90, false); T.addBlock(net); T.setNoParking([225, 270, 12]);
    // on the lane of the street z = 180 between two junctions
    const man = [225, 180 + 1.1], body = (c: number[], x: number, z: number) => { const dx = x - c[0], dz = z - c[1]; return [Math.abs(dx * Math.sin(c[2]) - dz * Math.cos(c[2])), Math.abs(dx * Math.cos(c[2]) + dz * Math.sin(c[2]))]; }; let hit = 0, scrape = 0, waited = 0; T.setWalkers(man);
    for (let t = 0; t < 90; t += 1 / 30) { cars = []; T.update(1 / 30, t, focus, { night: 0, radius: 400 }); if (t < 4) continue; const all = cars.slice(0, sink.count), run = all.filter((c) => c[3] === 0), park = all.filter((c) => c[3] === 1);
      for (const c of run) { const [f, r] = body(c, man[0], man[1]); if (f < 2.2 && r < 0.9) hit++; if (f < 6 && r < 0.9) waited++; for (const p of park) { const [a, b] = body(c, p[0], p[1]); if (a < 4 && b < 1.7 && Math.abs(Math.sin(c[2] - p[2])) < 0.1) scrape++; } }
      for (const p of park) expect(Math.hypot(p[0] - 225, p[1] - 270)).toBeGreaterThanOrEqual(12); expect(park.length).toBeGreaterThan(20); }
    expect(hit).toBe(0); expect(waited).toBeGreaterThan(30); expect(scrape).toBe(0);
  });
  it('people walk at walking speed', () => {
    let sum = 0, k = 0; const sink = { count: 0, set: (_i: number, x: number, y: number, z: number, h: number, v: number) => { if (![x, y, z, h].every(Number.isFinite)) throw new Error('nan'); sum += v; k++; }, commit: () => {} }, P = new People(sink, 80); P.addBlock(net);
    for (let t = 0; t < 40; t += 1 / 30) P.update(1 / 30, focus, { night: 0, radius: 200, hide: false }); console.log('mean speed', (sum / k).toFixed(2), 'count', sink.count); expect(sink.count).toBe(80); expect(sum / k).toBeGreaterThan(0.7); expect(sum / k).toBeLessThan(1.7);
  });
});
