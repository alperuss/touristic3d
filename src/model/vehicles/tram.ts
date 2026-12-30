/** The tram of the trip: 30 m, low floor, five sections that bend with the track, a long raked nose at both ends. Own design. */
import { VEHICLES } from '../../contracts';
import { C } from '../kit';
import type { VehicleOptions } from './base';
import { ModelVehicle, type Model } from './rig';
import { Rail } from './rail';
import { cab, end, hang, pantograph, pole, portal, rail, roof, screen, topBox, V, type Form } from './parts';

const S = VEHICLES.tram, F = S.floor, f: Form = { W: S.width / 2, y0: 0.2, sill: 1.02, head: 2.32, top: 2.76, lean: 0.06, floor: F, ceil: 2.56, t: 0.06 }, NOSE = -13.9;
const PLAN = [[-f.W, NOSE, 0], [-1.13, -14.6, 0.55], [-0.62, -15, 1], [0.62, -15, 1], [1.13, -14.6, 0.55], [f.W, NOSE, 0]] as const, LEV = [[f.y0, 0.22], [0.72, 0], [1.08, 0.04], [2.32, 0.6], [2.76, 0.78]] as const;

export function build(): Model {
  const R = new Rail(f, [{ z0: -15, z1: -9.6, gear: 'track', a: -14.2 }, { z0: -9.6, z1: -3.2, gear: 'track' }, { z0: -3.2, z1: 3.2, gear: 'track' }, { z0: 3.2, z1: 9.6, gear: 'track' }, { z0: 9.6, z1: 15, gear: 'track', b: 14.2 }]);
  const { k, g } = R, look = { stripe: 0.92, panel: [0.32, 0.82] as const }, d = (z: number) => S.doors.filter((q) => Math.abs(q.z - z) < 0.1), X = [0.985, 0.53] as const, flat = (a: number, b: number) => [[-f.W, a], [f.W, a], [f.W, b], [-f.W, b]].map(([x, z]) => [x, z] as const).reverse();
  R.halves(() => {
    R.shell(0, NOSE, -9.76, [{ a: -13.6, b: -12.62 }, { a: -10.78, b: -9.92 }], d(-11.6), { ...look, decks: { nose: [-14.74, 0.7] } });
    R.shell(1, -9.44, -3.36, [{ a: -9.28, b: -7.26 }, { a: -5.54, b: -3.52 }], d(-6.4), look); R.joint(0, -9.76, -9.44, 0.6, 2.24);
    R.on(R.sec(0), () => {
      end(k, g, f, { plan: PLAN, levels: LEV, cell: (i, j) => (j === 2 ? 'pane' : j === 3 ? V.frame : j === 0 && i > 0 && i < 4 ? V.frame : V.body), lining: V.lining2 }); R.lamps(0.36, 0.92, -15, { w: 0.26, h: 0.12, blink: true });
      roof(k, f, [...PLAN.map(([x, z, q]) => [x, z + q * 0.78] as const), [f.W, -9.76] as const, [-f.W, -9.76] as const].reverse(), 0.13); topBox(k, 2.87, -11.7, 1.9, 0.4, 2.7);
      cab(k, f, -14.12, 0, 2.0, { desk: 0.6 }); portal(k, f, -12.5, 0.38, 2.3, 1); g.face([[-0.38, F, -12.5], [0.38, F, -12.5], [0.38, 2.3, -12.5], [-0.38, 2.3, -12.5]], C.glass, { edge: false }); R.truck(-12.9, 1.6, 0.17, false, 0.9); if (R.dir > 0) R.person(0, -13.33, 0, true, { bone: 0, drive: true });
      k.both((s) => { k.beam([s * 1.2, 2.45, -13.98], [s * 1.5, 2.3, -14.25], 0.04, V.frame, { edge: false }).box(0.16, 0.36, 0.09, s * 1.5, 1.92, -14.28, V.frame); rail(k, s * 0.44, 2.2, -12.1, -9.9); });
      R.sign({ r: 'front', at: [0, 2.545, -14.33], w: 1.16, h: 0.27, nx: 0, nz: -1, tilt: -0.38, bone: R.sec(0) }); hang(k, 0, 2.36, -9.98, 0.82, 0.15, f.ceil); R.sign({ r: 'next', at: [0, 2.36, -10.008], w: 0.82, h: 0.138, nx: 0, nz: -1, bone: R.sec(0) });
    });
    R.on(R.sec(1), () => { roof(k, f, flat(-9.44, -3.36), 0.13); topBox(k, 2.87, -6.4, 1.9, 0.36, 4.4, C.clay); k.both((s) => rail(k, s * 0.44, 2.2, -9.2, -3.6)); hang(k, 0, 2.36, -6.4, 0.82, 0.15, f.ceil); for (const e of [-1, 1]) R.sign({ r: 'next', at: [0, 2.36, -6.4 + e * 0.028], w: 0.82, h: 0.138, nx: 0, nz: e, bone: R.sec(1) }); });
    R.on(R.sec(2), () => { k.both((s) => rail(k, s * 0.44, 2.2, -2.9, 0)); hang(k, 0, 2.36, -2.9, 0.82, 0.15, f.ceil); R.sign({ r: 'next', at: [0, 2.36, -2.872], w: 0.82, h: 0.138, nx: 0, nz: 1, bone: 2 }); });
    for (const s of [1, -1]) R.sign({ r: 'front', at: [s * (f.W - 0.032), 2.54, -8.3], w: 1.5, h: 0.235, nx: s, nz: 0, tilt: -0.034, bone: R.sec(1) });
    // seats: pairs face each other between the doors, benches in the middle
    R.pairs(0, -10.12, 0, X); R.pairs(1, -9.02, Math.PI, X); R.pairs(1, -7.47, 0, X); R.pairs(1, -5.28, Math.PI, X); R.pairs(1, -3.78, 0, X); R.bench(2, -1, 0.965, -2.03, 3);
    for (const [i, x, z, h] of [[0, -0.4, -11.7, 1.9], [1, 0.35, -6.75, 2.6], [1, -0.5, -6.1, 1.2], [2, -0.35, -0.35, 1.4]] as const) R.person(x, z, h, false, { bone: R.sec(i) });
    for (const [i, zs] of [[0, [-12.42, -10.8]], [1, [-7.2, -5.6]], [2, [-0.8]]] as const) R.on(R.sec(i), () => k.both((s) => zs.forEach((z) => { pole(k, s * 0.74, F, f.ceil, z); screen(k, g, s > 0 ? 0.76 : -1.24, s > 0 ? 1.24 : -0.76, F, z, 1.2); })));
  });
  R.shell(2, -3.04, 3.04, [{ a: -2.88, b: -0.86 }, { a: 0.86, b: 2.88 }], d(0), look); R.halves(() => R.joint(1, -3.36, -3.04, 0.6, 2.24));
  R.on(2, () => { roof(k, f, flat(-3.04, 3.04), 0.13); topBox(k, 2.87, 1.6, 1.8, 0.3, 1.9); pantograph(k, 2.88, -0.6, 0.72); R.truck(-1.9, 1.6, 0.17, false, 0.9); R.truck(1.9, 1.6, 0.17, false, 0.9); });
  return R.model();
}
export const createTram = (o: VehicleOptions) => new ModelVehicle('tram', build, o);
