import { describe, expect, it } from 'vitest';
import type { RouteOption, TransitData } from '../src/contracts';
import { akin } from '../src/routing/choose';
import { curve, drawn, stretch, strong } from '../src/tour/lines';
import { brief } from '../src/tour/pins';

const long = (p: number[]) => { let s = 0; for (let i = 3; i < p.length; i += 3) s += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); return s; };
const stop = (x: number, z: number, underground = false) => ({ id: `${x}${z}`, name: 's', mode: 'metro', x, y: underground ? -20 : 5, z, heading: 0, shelter: false, bench: false, underground, access: [], lines: ['m'] });
const data = (shape: number[] | null, dist: number[], under: number[] = [], deep = false) => ({ stops: [stop(0, 0, deep), stop(1000, 0, deep), stop(1000, 1000, deep)], lines: [{ id: 'm', ref: 'M1', name: '', mode: 'metro', color: '#ffff00', textColor: '#000', headway: 300, headwayKnown: true, patterns: [{ id: 'p', headsign: '', stops: [0, 1, 2], shape, dist, under, run: [0, 1, 2], circular: false }] }] }) as unknown as TransitData;
const trip = { id: 'r', legs: [{ kind: 'walk', path: [0, 0, -100, 0, 9, 0], from: { name: '' }, to: { name: '' } }, { kind: 'ride', mode: 'metro', line: 'm', pattern: 'p', fromIdx: 0, toIdx: 2, from: { name: '' }, to: { name: '' } }] } as unknown as RouteOption;

describe('the way as it is drawn from above', () => {
  it('is a soft curve through the stops while nothing better is known', () => { const c = curve([0, 0, 0, 1000, 0, 0, 1000, 0, 1000]); expect(c.at.length).toBe(3); expect(c.at[2]).toBeCloseTo(long(c.pts), 3); expect(long(c.pts)).toBeGreaterThan(1999); expect(long(c.pts)).toBeLessThan(2400); for (let i = 0; i < c.pts.length; i += 3) expect(Number.isFinite(c.pts[i])).toBe(true); });
  it('survives stops at the same place', () => { const c = curve([5, 0, 5, 5, 0, 5, 50, 0, 5]); expect(c.at.length).toBe(3); expect(c.at[1]).toBe(0); });
  it('cuts out the stretch between two stops with its tunnels', () => { const q = stretch([0, 0, 0, 100, 0, 0, 200, 0, 0], 50, 150, [0, 70, 120, 400]); expect(q.pts[0]).toBe(50); expect(q.pts[q.pts.length - 3]).toBe(150); expect(q.under).toEqual([0, 20, 70, 100]); });
  it('takes the real track, on the ground, and says where it runs below it', () => { const d = drawn(trip, data([-300, -20, 0, 1000, -20, 0, 1000, -20, 1300], [300, 1300, 2300], [0, 1300]), {}, () => 7)[1]; expect(d.exact).toBe(true); expect(Array.from(d.pts).filter((_, i) => i % 3 === 1).every((y) => y === 7)).toBe(true); expect(d.under![1]).toBeCloseTo(1000, 0); expect(d.stops!.map(Math.round)).toEqual([0, 1000, 2000]); });
  it('does not use a shape that was built for another stretch', () => { const d = drawn(trip, data([0, 0, 0, 500, 0, 0], [-900, 0, 500]), {}, () => 0)[1]; expect(d.exact).toBe(false); expect(d.stops!.length).toBe(3); });
  it('draws an underground line broken before its tracks are known', () => { const d = drawn(trip, data(null, [0, 1000, 2000], [], true), {}, () => 3)[1]; expect(d.under![1]).toBeCloseTo(long(Array.from(d.pts)), 0); expect(d.pts[1]).toBe(3); });
  it('keeps every colour readable', () => { expect(strong('#ffffff')).not.toBe('#ffffff'); expect(strong('#004f7d')).toBe('#004f7d'); expect(strong(undefined)).toMatch(/^#/); expect(strong('#000000')).not.toBe('#000000'); });
});
describe('what the film does with better data', () => {
  const to = (leg: number, o: object) => ({ ...trip, legs: trip.legs.map((l, i) => (i === leg ? { ...l, ...o } : l)) }) as RouteOption;
  it('goes on when only the last stop is another one', () => { expect(akin(trip, to(1, { toIdx: 1 }), 0)).toBe(true); expect(akin(trip, to(1, { fromIdx: 1 }), 0)).toBe(true); expect(akin(trip, to(1, { fromIdx: 1 }), 1)).toBe(false); expect(akin(trip, to(1, { line: 'x' }), 0)).toBe(false); });
  it('never cuts the name of a line', () => { expect(brief('Northern')).toBe('Northern'); expect(brief('79 (4-42)')).toBe('79'); expect(brief('T1')).toBe('T1'); });
});
