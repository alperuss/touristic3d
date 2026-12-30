/** The train of the trip: a friendly regional train of four cars, seats two and two in groups, big windows. Own design. */
import { VEHICLES } from '../../contracts';
import { C } from '../kit';
import type { VehicleOptions } from './base';
import { ModelVehicle, type Model } from './rig';
import { Rail } from './rail';
import { cab, end, hang, pantograph, pole, portal, rail, roof, screen, topBox, V, type Form, type Hole } from './parts';

const S = VEHICLES.train, F = S.floor, f: Form = { W: S.width / 2, y0: 0.7, sill: 1.88, head: 3.08, top: 3.46, lean: 0.08, floor: F, ceil: 3.28, t: 0.07 }, NOSE = -50.7, X = [1.02, 0.55] as const;
const PLAN = [[-f.W, NOSE, 0], [-1.16, -51.5, 0.6], [-0.6, -52, 1], [0.6, -52, 1], [1.16, -51.5, 0.6], [f.W, NOSE, 0]] as const, LEV = [[f.y0, 0.32], [1.3, 0], [1.86, 0.1], [3.02, 0.88], [f.top, 1.1]] as const;
const flat = (a: number, b: number) => ([[-f.W, b], [f.W, b], [f.W, a], [-f.W, a]] as const);
/** seating bays between the doors of the front half, and seat rows in them: distance from the front end, direction */
const LONG = [[1.1, Math.PI], [2.9, 0], [3.75, Math.PI], [5.2, 0]] as const, SHORT = [[0.42, Math.PI], [1.95, 0], [2.8, Math.PI], [4.5, 0]] as const;
const BAYS: readonly (readonly [car: number, a: number, rows: typeof LONG | typeof SHORT])[] = [[0, -45.3, LONG], [0, -38.3, LONG], [0, -31.3, SHORT], [1, -25.66, SHORT], [1, -19.3, LONG], [1, -12.3, LONG], [1, -5.3, SHORT]];

export function build(): Model {
  const R = new Rail(f, [{ z0: -52, z1: -26.2, gear: 'track', a: -48, b: -29.8 }, { z0: -25.8, z1: -0.2, gear: 'track', a: -22.2, b: -3.8 }, { z0: 0.2, z1: 25.8, gear: 'track', a: 3.8, b: 22.2 }, { z0: 26.2, z1: 52, gear: 'track', a: 29.8, b: 48 }]);
  const { k, g } = R, D = (a: number, b: number) => S.doors.filter((q) => q.z > a && q.z < b), look = { stripe: 1.7, panel: [0.84, 1.58] as const, plug: 0.06, seam: 2.7 }, W = (car: number) => BAYS.filter((b) => b[0] === car).flatMap(([, a, r]): Hole[] => (r === LONG ? [{ a: a + 0.25, b: a + 3.5 }, { a: a + 3.75, b: a + 5.35 }] : [{ a: a + 0.3, b: a + 2.36 }, { a: a + 2.6, b: a + 4.62 }]));
  R.halves(() => {
    R.shell(0, NOSE, -26.22, [{ a: -50.4, b: -49.2 }, { a: -48.2, b: -46.95 }, ...W(0)], D(-52, -26), { ...look, decks: { nose: [-51.6, 0.75], ceil: [-50.9, -26.22] } });
    R.shell(1, -25.78, -0.22, W(1), D(-26, 0), look); R.joint(0, -26.22, -25.78, 0.58, 2.98);
    R.on(R.sec(0), () => {
      end(k, g, f, { plan: PLAN, levels: LEV, cell: (i, j) => (j === 2 ? 'pane' : j === 3 ? V.frame : j === 0 && i > 0 && i < 4 ? V.frame : V.body), lining: V.lining2 }); R.lamps(0.36, 1.68, -51.96, { w: 0.34, h: 0.14 }); k.pane(0.18, 0.09, 0, 3.12, -51.09, 0, -1, 0xfff4d2, { edge: false });
      roof(k, f, [...PLAN.map(([x, z, q]) => [x, z + q * 1.1] as const), [f.W, -26.22] as const, [-f.W, -26.22] as const].reverse(), 0.13); topBox(k, 3.57, -44, 2.1, 0.3, 6.5); topBox(k, 3.57, -34, 2.1, 0.22, 4.4, C.clay);
      cab(k, f, -50.7, -0.35, 2.2, { desk: 0.75 }); portal(k, f, -48.75, 0.4, 3.05, 1); g.face([[-0.4, F, -48.75], [0.4, F, -48.75], [0.4, 3.05, -48.75], [-0.4, 3.05, -48.75]], C.glass, { edge: false }); if (R.dir > 0) R.person(-0.35, -49.9, 0, true, { bone: 0, drive: true });
      R.sign({ r: 'front', at: [0, 3.24, -51.06], w: 1.15, h: 0.24, nx: 0, nz: -1, tilt: -0.46, bone: R.sec(0) });
    });
    R.on(R.sec(1), () => { roof(k, f, flat(-25.78, -0.22), 0.13); topBox(k, 3.57, -19, 2.1, 0.26, 5); topBox(k, 3.57, -9.5, 2.1, 0.22, 4.4, C.clay); if (R.dir > 0) pantograph(k, 3.58, -3.6, 0.9); });
    for (const [car, a, rows] of BAYS) for (const [d, h] of rows) R.pairs(car, a + d, h, X, { free: (s) => s > 0 && R.dir > 0 && a === -19.3 && d === 2.9 }); // our traveller's place
    for (const [car, z] of [[0, -46], [0, -39], [0, -32], [1, -20], [1, -13], [1, -6]] as const) {
      const b = R.sec(car); R.on(b, () => { k.both((s) => { for (const e of [-1, 1]) { pole(k, s * 0.8, F, f.ceil, z + e * 0.84); screen(k, g, s > 0 ? 0.82 : -1.36, s > 0 ? 1.36 : -0.82, F, z + e * 0.8, 1.3); } }); hang(k, 0, 3.05, z, 0.88, 0.16, f.ceil); }); for (const e of [-1, 1]) R.sign({ r: 'next', at: [0, 3.05, z + e * 0.028], w: 0.88, h: 0.148, nx: 0, nz: e, bone: b });
      for (const s of [1, -1]) R.sign({ r: 'front', at: [s * (f.W - 0.056), 3.27, z + 2.1], w: 1.4, h: 0.22, nx: s, nz: 0, tilt: -0.05, bone: b }); R.person(-0.45, z + 0.2, 1.2, false, { bone: b });
    }
    for (const [i, a, b] of [[0, -45.2, -26.8], [1, -25.2, -0.8]] as const) R.on(R.sec(i), () => k.both((s) => { k.box(0.34, 0.03, b - a, s * 1.17, 2.98, (a + b) / 2, V.lining2, { edge: false }); rail(k, s * 0.98, 2.96, a, b); })); // luggage racks
    for (const z of [-48, -29.8, -22.2, -3.8]) R.truck(z, 2.5, 0.46); for (const [i, z, l] of [[0, -39, 11], [1, -13, 11.5]] as const) R.on(R.sec(i), () => k.box(2.3, 0.34, l, 0, 0.36, z, V.under, { skip: 't' }));
  });
  R.joint(1, -0.22, 0.22, 0.58, 2.98); return R.model();
}
export const createTrain = (o: VehicleOptions) => new ModelVehicle('train', build, o);
