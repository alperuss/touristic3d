import { describe, expect, it } from 'vitest';
import { Router } from '../src/routing/router';
import { Timeline } from '../src/journey/timeline';
import type { JourneyFrame, RouteOption } from '../src/contracts';
import { fakeTransit, gridWalk } from './fake-city';

const walk = gridWalk(), transit = fakeTransit(), at = (x: number, z: number, name: string) => ({ x, y: 0, z, name });
const router = new Router({ walk, transit, nearest: walk.nearest }), all = router.options(at(20, 40, 'Hotel'), at(2950, -60, 'Tower'));

describe('router', () => {
  it('finds bus, metro and taxi with truthful tags', () => {
    const modes = all.map((r) => r.option.modes.join('+')); console.log(all.map((r) => `${r.option.modes.join('+') || 'walk'} ${(r.option.duration / 60).toFixed(1)}min walk ${r.option.walk.toFixed(0)}m [${r.option.tags}]`).join('\n'));
    expect(modes).toContain('metro'); expect(modes).toContain('taxi'); expect(modes.some((m) => m.includes('bus'))).toBe(true);
    expect(all.filter((r) => r.option.tags.includes('fastest')).length).toBe(1);
  });
  it('gives turn instructions that add up', () => {
    for (const { option } of all) for (const l of option.legs) if (l.steps) { expect(l.steps[0].turn).toBe('start'); expect(l.steps[l.steps.length - 1].turn).toBe('arrive'); const sum = l.steps.reduce((a, s) => a + s.length, 0); expect(Math.abs(sum - l.distance)).toBeLessThan(3); }
  });
  it('only walks when that is sensible', () => { const o = router.options(at(20, 0, 'A'), at(320, 100, 'B')); expect(o[0].option.modes.length).toBe(0); });
});

const continuous = (o: RouteOption, driveLeft = false) => {
  const T = new Timeline(o, { transit, driveLeft }), dt = 0.05, bad: string[] = []; let p: JourneyFrame | null = null; const seen = new Set<string>();
  for (let t = 0; t < T.duration; t += dt) {
    const f = T.sample(t), a = f.avatar; seen.add(f.phase); if (![a.x, a.y, a.z, a.heading].every(Number.isFinite)) { bad.push(`nan ${f.phase} ${t.toFixed(1)}`); break; }
    if (p) { const d = Math.hypot(a.x - p.avatar.x, a.y - p.avatar.y, a.z - p.avatar.z), v = (f.vehicle?.speed ?? 0) + 3; if (d > v * dt * 1.6 + 0.05 && !((p.fade ?? 0) > 0.85 || (f.fade ?? 0) > 0.85)) bad.push(`jump ${d.toFixed(2)}m ${p.phase}>${f.phase} @${t.toFixed(1)}`);
      if (f.vehicle && p.vehicle && f.vehicle.path === p.vehicle.path && f.vehicle.s < p.vehicle.s - 1e-3) bad.push(`vehicle backwards @${t.toFixed(1)}`);
      if (f.vehicle && f.vehicle.doors > 0.02 && f.vehicle.speed > 0.05) bad.push(`moving with open doors @${t.toFixed(1)}`); }
    p = f;
  }
  return { T, bad: bad.slice(0, 8), seen };
};
describe('timeline', () => {
  for (const { option } of all) it(`${option.modes.join('+') || 'walk'} is continuous`, () => {
    for (const left of [false, true]) { const { T, bad, seen } = continuous(option, left); console.log(option.modes.join('+') || 'walk', `journey ${(T.duration / 60).toFixed(1)} min, film ${(T.filmLength() / 60).toFixed(1)} min`, [...seen].join(' ')); expect(bad).toEqual([]); }
  });
  it('drives from the pavement into the seat: feet at floor height on board', () => {
    const bus = all.find((r) => r.option.modes.join() === 'bus')!.option, T = new Timeline(bus, { transit, driveLeft: false }), ph = T.phases().filter((s) => s.phase === 'ride'), f = T.sample((ph[2].t0 + ph[2].t1) / 2);
    expect(f.avatar.inVehicle).toBe(true); expect(f.avatar.anim).toBe('sit'); expect(f.vehicle!.speed).toBeGreaterThan(2);
  });
});
