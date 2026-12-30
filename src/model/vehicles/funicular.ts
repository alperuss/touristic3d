/** The funicular of the trip: two cars that lean with the slope while floors, seats and people inside stay level, in steps. Own design. */
import { VEHICLES } from '../../contracts';
import { C } from '../kit';
import type { VehicleOptions } from './base';
import { level, ModelVehicle, type Model } from './rig';
import { Rail } from './rail';
import { end, hang, IN, pole, roof, seat, topBox, V, type Form } from './parts';

const S = VEHICLES.funicular, F = S.floor, NOSE = -15.45, f: Form = { W: S.width / 2, y0: 0.5, sill: 1.8, head: 2.96, top: 3.24, lean: 0.07, floor: 0.52, ceil: 3.1, t: 0.07 };
const PLAN = [[-f.W, NOSE, 0], [-1.05, -16, 1], [1.05, -16, 1], [f.W, NOSE, 0]] as const, LEV = [[f.y0, 0.1], [1.72, 0], [2.9, 0.12], [f.top, 0.2]] as const;
/** edges of the level platforms in the front half; doors are at 12 and 4.2 */
export const STEPS = [-15.6, -14.1, -12.9, -11.1, -9.9, -8.7, -7.5, -6.3, -5.1, -3.3, -2.2, -1.1, 0] as const;
export const stepAt = (z: number) => { const a = -Math.abs(z); let i = 0; while (i < STEPS.length - 2 && a >= STEPS[i + 1]) i++; return i; };

export function build(): Model {
  const R = new Rail(f, [{ z0: -16, z1: 0, gear: 'track', a: -12.4, b: -3.6, shear: true }, { z0: 0, z1: 16, gear: 'track', a: 3.6, b: 12.4, shear: true }]), { k, g } = R, N = STEPS.length - 1, X = [1.08, 0.6] as const;
  // platforms first, so that the bone of step i of half h is 2 + h * N + i
  R.halves(() => { for (let i = 0; i < N; i++) { const c = ((STEPS[i] + STEPS[i + 1]) / 2) * R.dir, s = R.sec(0); R.bone(`l${R.dir}${i}`, () => level(s, c)); } });
  const L = (i: number) => R.bone(`l${R.dir}${i}`, () => { throw new Error('no such step'); });
  R.halves(() => {
    R.shell(0, NOSE, -0.14, [{ a: -14.95, b: -13.2 }, { a: -11, b: -8.3 }, { a: -8.05, b: -5.2 }, { a: -3.2, b: -0.4 }], S.doors.filter((q) => q.z < 0), { stripe: 1.62, panel: [0.66, 1.5], plug: 0.06, decks: { nose: [-15.85, 1.0], ceil: [-15.6, -0.14] } }); R.joint(0, -0.14, 0, 0.55, 2.9);
    R.on(R.sec(0), () => {
      end(k, g, f, { plan: PLAN, levels: LEV, cell: (_i, j) => (j === 1 ? 'pane' : j === 2 ? V.frame : V.body), lining: V.lining2 }); R.lamps(0.74, 1.36, -15.99, { w: 0.34, h: 0.14 }); roof(k, f, [...PLAN.map(([x, z, q]) => [x, z + q * 0.2] as const), [f.W, -0.14] as const, [-f.W, -0.14] as const].reverse(), 0.12); topBox(k, 3.34, -10, 1.8, 0.14, 3.4); topBox(k, 3.34, -4, 1.8, 0.14, 2.6, C.clay);
      R.sign({ r: 'front', at: [0, 3.08, -15.88], w: 1.4, h: 0.22, nx: 0, nz: -1, tilt: -0.23, bone: R.sec(0) }); for (const s of [1, -1]) R.sign({ r: 'front', at: [s * (f.W - 0.05), 3.1, -9.6], w: 1.4, h: 0.21, nx: s, nz: 0, tilt: -0.05, bone: R.sec(0) });
    });
    for (let i = 0; i < N; i++) R.on(L(i), () => { // platform with its riser
      const a = STEPS[i], b = STEPS[i + 1], c = (a + b) / 2, door = i === 2 || i === 8; k.box(2 * (f.W - f.t) - 0.02, 0.5, b - a, 0, F - 0.5, c, V.floor, { ...IN, skip: 'blr' }); k.box(2 * (f.W - f.t) - 0.04, 0.02, 0.05, 0, F, a + 0.03, V.pole, { ...IN, edge: false, skip: 'b' });
      if (i > 2 && !door) k.both((s) => { const t = s * R.dir > 0 && R.dir > 0 && i === 5; if (t) return; seat(k, (s * (X[0] + X[1])) / 2, F, c + 0.1, 0, 0.95); }); if (door) k.both((s) => { for (const e of [-1, 1]) pole(k, s * 0.8, F, F + 2.0, c + e * 0.84); });
    });
    for (let i = 3; i < N; i++) if (i !== 8) for (const s of [1, -1]) if (!(s > 0 && R.dir > 0 && i === 5)) for (const x of X) R.person(s * x, (STEPS[i] + STEPS[i + 1]) / 2 + 0.1, 0, true, { bone: L(i), y: F });
    R.person(-0.5, -11.8, 2, false, { bone: L(2), y: F }); R.person(0.5, -4, 4.4, false, { bone: L(8), y: F });
    R.on(L(0), () => { k.at(-0.75, F, -15.1, 0, () => k.box(0.9, 0.8, 0.4, 0, 0, 0, V.dash, { ...IN, taper: [1, 0.7] })); if (R.dir > 0) seat(k, -0.75, F, -14.45, 0, 0.46, { col: V.dash }); }); if (R.dir > 0) R.person(-0.75, -14.45, 0, true, { bone: L(0), y: F, drive: true });
    R.on(L(1), () => { hang(k, 0, 2.86, -12.95, 0.82, 0.15, 3.05); }); for (const e of [-1, 1]) R.sign({ r: 'next', at: [0, 2.86, -12.95 + e * 0.028], w: 0.82, h: 0.138, nx: 0, nz: e, bone: L(1) });
    for (const z of [-12.4, -3.6]) R.truck(z, 1.9, 0.37);
  });
  return R.model({ level: (z) => 2 + (z < 0 ? 0 : N) + stepAt(z) });
}
export const createFunicular = (o: VehicleOptions) => new ModelVehicle('funicular', build, o);
