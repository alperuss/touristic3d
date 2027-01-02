import { describe, expect, it } from 'vitest';
import type { RouteOption } from '../src/contracts';
import { inPicture, LONGEST, Tour, type TourLine } from '../src/tour/tour';

const route = (d: number[]): RouteOption => ({ id: 'r', legs: d.map((x, i) => ({ kind: i % 2 ? 'ride' : 'walk', from: { name: 'a' }, to: { name: 'b' }, duration: x, distance: x, t0: 0, wait: i % 2 ? 200 : undefined })), duration: 0, walk: 0, transfers: 0, climb: 0, tags: [], modes: [] }) as unknown as RouteOption;
const legs: TourLine[] = [{ kind: 'walk', pts: [0, 5, 0, 0, 5, -300, 100, 5, -300] }, { kind: 'ride', mode: 'tram', pts: [100, 5, -300, 100, 5, -1300, 900, 5, -2300], stops: [0, 700, 1300, 2280] }, { kind: 'walk', pts: [900, 5, -2300, 1300, 20, -2300] }];

describe('the way from above', () => {
  const T = new Tour(route([320, 900, 330]), legs, { x: 1320, y: 20, z: -2310, size: 30, tall: 60 });
  it('is short, and so is a trip across the country', () => { expect(T.length).toBeGreaterThan(15); expect(T.length).toBeLessThan(35); const far = new Tour(route([900, 9000, 900, 9000, 900]), [0, 1, 2, 3, 4].map((i) => ({ kind: i % 2 ? 'ride' : 'walk', pts: [i * 9000, 0, 0, i * 9000 + 9000, 0, 0], stops: i % 2 ? [0, 3000, 9000] : undefined }) as TourLine)); expect(far.length).toBeLessThanOrEqual(LONGEST + 0.01); });
  it('goes on without a jump and never back', () => { let p = T.frame(0), trip = 0; for (let f = 0.05; f <= T.length; f += 0.05) { const q = T.frame(f); expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(60); expect(q.trip).toBeGreaterThanOrEqual(trip - 1e-6); if (q.leg === p.leg) expect(q.m).toBeGreaterThanOrEqual(p.m - 1e-6); trip = q.trip; p = q; } expect(p.part).toBe('arrive'); expect(p.x).toBeCloseTo(1300); });
  it('begins with the whole way, long enough to read it', () => { expect(T.pieces[0].part).toBe('open'); expect(T.pieces[0].f1).toBeGreaterThanOrEqual(3); const a = T.view(0, 1.5), b = T.view(1.2, 1.5); expect(Math.abs(a.dist / b.dist - 1)).toBeLessThan(0.06); });
  it('counts the places where something is to be done', () => { expect(T.marks.map((m) => `${m.n}${m.kind}`)).toEqual(['0start', '1board', '2off', '3goal']); expect(T.frame(T.marks[1].f + 0.01).part).toBe('board'); expect(T.frame(T.startOf(2) + 0.01)).toMatchObject({ part: 'walk', leg: 2 }); });
  it('names the next stop of a ride', () => { const r = T.pieces.find((p) => p.part === 'ride')!; expect(T.frame(r.f0 + 0.01).stop).toBe(1); expect(T.frame(r.f1 - 0.01).stop).toBe(3); });
  it('has a calm camera with the traveller in the picture', () => {
    for (const a of [0.5, 1, 1.8]) {
      let v = T.view(0, a), worst = 0;
      for (let f = 0.1; f <= T.length; f += 0.1) {
        const q = T.view(f, a), s = T.frame(f);
        expect(Math.abs(q.yaw - v.yaw) * 10).toBeLessThan(0.7); expect(Math.abs(Math.log(q.dist / v.dist)) * 10).toBeLessThan(1.5); worst = Math.max(worst, inPicture(q, s.x, s.y, s.z, a)); v = q;
      } expect(worst, `aspect ${a}`).toBeLessThan(0.92);
    }
  });
  it('is a row of still pictures for those who want little motion', () => {
    let last = -1, n = 0; for (let f = 0; f < T.length; f += 0.05) { const s = T.still(f); expect(s).toBeGreaterThanOrEqual(last); if (s !== last) { n++; expect(T.frame(s + 1e-6).part).toBe(T.frame(f + 1e-6).part); } last = s; } expect(n).toBeGreaterThanOrEqual(T.pieces.length); expect(n).toBeLessThan(T.length / 2);
  });
  it('survives an empty line', () => { const E = new Tour(route([10]), [{ kind: 'walk', pts: [3, 1, 4] }]); expect(E.frame(2).x).toBe(3); expect(Number.isFinite(E.view(1, 1.5).dist)).toBe(true); });
});

describe('the film on better lines, and back from the street', () => {
  const T = new Tour(route([320, 900, 330]), legs, { x: 1320, y: 20, z: -2310, size: 30, tall: 60 });
  it('keeps its seconds when the real street replaces the curve', () => { const far: TourLine[] = [legs[0], { ...legs[1], pts: [100, 5, -300, -900, 5, -1300, 900, 5, -2300], stops: [0, 1000, 2000, 3473] }, legs[2]], B = new Tour(route([320, 900, 330]), far, null, T); expect(B.length).toBe(T.length); expect(B.marks.map((m) => m.f)).toEqual(T.marks.map((m) => m.f)); });
  it('finds the second of a place and the place of a second', () => { for (const [leg, m] of [[0, 120], [1, 900], [2, 333]]) { const q = T.frame(T.secondAt(leg, m)); expect(q.leg).toBe(leg); expect(Math.abs(q.m - m)).toBeLessThan(3); expect(T.metreAt(leg, q.x, q.z)).toBeCloseTo(q.m, 0); } expect(T.frame(T.secondAt(1, 0) + 0.01).part).toBe('board'); });
  it('gives a step across the platform no scene of its own', () => { const C = new Tour(route([300, 600, 40, 600, 200]), [legs[0], legs[1], { kind: 'walk', pts: [900, 5, -2300, 930, 5, -2300] }, { kind: 'ride', mode: 'metro', pts: [930, 5, -2300, 3000, 5, -2300], stops: [0, 2070] }, { kind: 'walk', pts: [3000, 5, -2300, 3100, 5, -2300] }]), p = C.pieces.find((q) => q.part === 'walk' && q.leg === 2)!; expect(p.f1 - p.f0).toBeLessThan(1.2); expect(C.marks.length).toBe(6); });
  it('takes its time for a walk round the corner', () => { const W = new Tour(route([240]), [{ kind: 'walk', pts: [0, 0, 0, 300, 0, 0] }]); expect(W.length).toBeGreaterThan(12); expect(W.length).toBeLessThan(18); });
  it('shows the next thing to do before one gets there', () => { for (const a of [0.8, 1.2]) for (const m of T.marks.slice(1)) { const q = T.view(m.f - 1, a); expect(inPicture(q, m.x, m.y, m.z, a), `${m.kind} ${a}`).toBeLessThan(1); } });
  it('has the whole way in the first picture and the ground does not rush by', () => { const w = T.view(0.3, 1.2); for (const l of legs) for (let i = 0; i < l.pts.length; i += 3) expect(inPicture(w, l.pts[i], l.pts[i + 1], l.pts[i + 2], 1.2)).toBeLessThan(0.95); for (let f = 0; f < T.length - 0.1; f += 0.1) { const a = T.view(f, 1.2), b = T.view(f + 0.1, 1.2); expect((Math.hypot(a.x - b.x, a.z - b.z) / b.dist) * 10).toBeLessThan(0.75); } });
});
