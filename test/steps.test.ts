import { describe, expect, it } from 'vitest';
import type { Leg } from '../src/contracts';
import { Scale, stepsOf } from '../src/ui/steps';

const leg = (kind: 'walk' | 'ride', t0: number, duration: number, o: Partial<Leg> = {}) => ({ kind, t0, duration, distance: 100, from: { name: 'a' }, to: { name: 'b' }, ...o }) as unknown as Leg;
const trip = [leg('walk', 0, 200), leg('ride', 200, 400, { mode: 'tram', line: 'T1', wait: 90 }), leg('walk', 600, 60), leg('ride', 660, 300, { mode: 'metro', line: 'M2', wait: 3 }), leg('walk', 960, 140)];

describe('the trip as steps', () => {
  it('names them in order and covers the whole time without holes', () => {
    const s = stepsOf(trip, 1109); expect(s.map((x) => x.key)).toEqual(['sToStop', 'sWait', 'sRide', 'sChange', 'sRide', 'sWalk', 'sArrive']);
    expect(s[0].t0).toBe(0); s.slice(1).forEach((x, i) => expect(x.t0).toBe(s[i].t1)); expect(s[s.length - 1].t1).toBe(1109); expect(s[2].ride?.line).toBe('T1');
  });
  it('knows a walk only, a taxi and a change without a walk', () => {
    expect(stepsOf([leg('walk', 0, 100)], 100).map((x) => x.key)).toEqual(['sWalk', 'sArrive']); expect(stepsOf([leg('walk', 0, 20), leg('ride', 20, 100, { mode: 'taxi' })], 125).map((x) => x.key)).toEqual(['sWalk', 'sRide', 'sArrive']);
    const s = stepsOf([leg('ride', 0, 100, { mode: 'metro' }), leg('walk', 100, 4), leg('ride', 104, 100, { mode: 'bus' })], 210); expect(s.map((x) => x.key)).toEqual(['sRide', 'sRide', 'sArrive']); expect(s[1].t0).toBe(100);
  });
  it('goes from time to place and back', () => {
    for (const w of [320, 1100]) { const S = new Scale(stepsOf(trip, 1109), w), all = S.box[S.box.length - 1]; expect(all.x + all.w).toBeCloseTo(w, 3); for (const b of S.box) expect(b.w).toBeGreaterThan(20); let x = -1; for (let t = 0; t < 1109; t += 7) { const q = S.toX(t); expect(q).toBeGreaterThanOrEqual(x); x = q; expect(S.toT(q)).toBeCloseTo(t, 3); } }
  });
});
