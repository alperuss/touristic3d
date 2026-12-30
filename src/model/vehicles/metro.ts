/** The metro of the trip: four cars with open gangways, benches along the walls, six doors per half and side. Own design. */
import { VEHICLES } from '../../contracts';
import { C } from '../kit';
import type { VehicleOptions } from './base';
import { ModelVehicle, type Model } from './rig';
import { Rail } from './rail';
import { cab, end, hang, pole, portal, rail, roof, screen, topBox, V, type Form } from './parts';

const S = VEHICLES.metro, F = S.floor, f: Form = { W: S.width / 2, y0: 0.72, sill: 1.92, head: 3.03, top: 3.36, lean: 0.09, floor: F, ceil: 3.2, t: 0.07 }, NOSE = -42.55;
const PLAN = [[-f.W, NOSE, 0], [-1.12, -42.96, 1], [-0.42, -43, 1], [0.42, -43, 1], [1.12, -42.96, 1], [f.W, NOSE, 0]] as const, LEV = [[f.y0, 0.08], [1.2, 0], [1.84, 0.02], [2.86, 0.14], [f.top, 0.24]] as const;
const flat = (a: number, b: number) => ([[-f.W, b], [f.W, b], [f.W, a], [-f.W, a]] as const);

export function build(): Model {
  const R = new Rail(f, [{ z0: -43, z1: -21.7, gear: 'track', a: -39.5, b: -25.1 }, { z0: -21.5, z1: -0.1, gear: 'track', a: -18.2, b: -3.4 }, { z0: 0.1, z1: 21.5, gear: 'track', a: 3.4, b: 18.2 }, { z0: 21.7, z1: 43, gear: 'track', a: 25.1, b: 39.5 }]);
  const { k, g } = R, D = (a: number, b: number) => S.doors.filter((q) => q.z > a && q.z < b), look = { stripe: 1.76, panel: [0.86, 1.64] as const, plug: 0 };
  R.halves(() => {
    R.shell(0, NOSE, -21.72, [{ a: -42.2, b: -41.2 }, { a: -40.45, b: -39 }, { a: -36.05, b: -33.45 }, { a: -30.55, b: -28.25 }, { a: -25.35, b: -22.35 }], D(-43, -21), { ...look, decks: { nose: [-42.85, 1.05], ceil: [-42.7, -21.72] } });
    R.shell(1, -21.48, -0.12, [{ a: -20.85, b: -17.48 }, { a: -14.55, b: -12.15 }, { a: -9.25, b: -6.85 }, { a: -3.95, b: -0.75 }], D(-21, 0), look); R.joint(0, -21.72, -21.48, 0.7, 2.98);
    R.on(R.sec(0), () => {
      end(k, g, f, { plan: PLAN, levels: LEV, cell: (i, j) => (j === 2 ? 'pane' : j === 3 ? V.frame : i === 2 && j === 1 ? V.light : V.body), lining: V.lining2 }); R.lamps(0.82, 1.6, -42.985, { w: 0.34, h: 0.14 }); roof(k, f, [...PLAN.map(([x, z, q]) => [x, z + q * 0.24] as const), [f.W, -21.72] as const, [-f.W, -21.72] as const].reverse(), 0.12);
      k.box(2.2, 0.2, 0.12, 0, 0.5, -42.9, V.under); cab(k, f, -42.2, -0.5, 2.4, { desk: 0.75 }); portal(k, f, -40.8, 0.36, 3.0, 1); g.face([[-0.36, F, -40.8], [0.36, F, -40.8], [0.36, 3.0, -40.8], [-0.36, 3.0, -40.8]], C.glass, { edge: false }); if (R.dir > 0) R.person(-0.5, -41.4, 0, true, { bone: 0, drive: true });
      R.sign({ r: 'front', at: [0, 3.11, -42.83], w: 1.7, h: 0.26, nx: 0, nz: -1, tilt: -0.2, bone: R.sec(0) }); for (const z of [-37, -28]) topBox(k, 3.46, z, 1.9, 0.14, 4.2);
    });
    R.on(R.sec(1), () => { roof(k, f, flat(-21.48, -0.12), 0.12); for (const z of [-15.4, -5.6]) topBox(k, 3.46, z, 1.9, 0.14, 4.2); });
    // benches between the doors; one bay stays open for those who stand, there our traveller holds on
    for (const [i, z, n] of [[0, -39.5, 4], [0, -34.75, 7], [0, -29.4, 6], [0, -24, 7], [1, -19, 7], [1, -13.35, 6], [1, -8.05, 6], [1, -2.6, 7]] as const) for (const s of [1, -1] as const) if (!(z === -8.05 && s > 0)) R.bench(i, s, 1.16, z, n);
    for (const [i, z] of [[0, -37.5], [0, -32], [0, -26.8], [1, -16], [1, -10.7], [1, -5.4]] as const) {
      const b = R.sec(i); R.on(b, () => { k.both((s) => { for (const e of [-1, 1]) { pole(k, s * 0.86, F, f.ceil, z + e * 0.84); screen(k, g, s > 0 ? 0.88 : -1.4, s > 0 ? 1.4 : -0.88, F, z + e * 0.8, 1.3); } }); hang(k, 0, 2.98, z, 0.82, 0.15, f.ceil); }); for (const e of [-1, 1]) R.sign({ r: 'next', at: [0, 2.98, z + e * 0.028], w: 0.82, h: 0.138, nx: 0, nz: e, bone: b });
      for (const s of [1, -1]) R.sign({ r: 'front', at: [s * (f.W - 0.072), 3.2, z + 2.2], w: 1.3, h: 0.2, nx: s, nz: 0, tilt: -0.06, bone: b }); if (z !== -10.7) { R.person(0.55, z + 0.35, 2.2, false, { bone: b }); R.person(-0.5, z - 0.4, 5, false, { bone: b }); }
    }
    for (const [i, a, b] of [[0, -40.4, -22.2], [1, -21, -0.6]] as const) R.on(R.sec(i), () => k.both((s) => { rail(k, s * 0.86, 2.86, a, b); for (let z = a + 1; z < b; z += 4) k.box(0.03, 0.34, 0.03, s * 0.86, 2.86, z, V.pole, { edge: false, skip: 'tb' }); }));
    for (const z of [-39.5, -25.1, -18.2, -3.4]) R.truck(z, 2.1, 0.42); for (const [i, z, l] of [[0, -32.3, 8.6], [1, -10.8, 9]] as const) R.on(R.sec(i), () => k.box(2.3, 0.36, l, 0, 0.36, z, V.under, { taper: [1, 1], skip: 't' }));
  });
  R.joint(1, -0.12, 0.12, 0.7, 2.98); return R.model();
}
export const createMetro = (o: VehicleOptions) => new ModelVehicle('metro', build, o);
