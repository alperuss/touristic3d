/** The taxi of the trip: a plain saloon car, amber or white as is usual in the country, with a lit sign on the roof. Own design, no brand. */
import * as THREE from 'three';
import { VEHICLES } from '../../contracts';
import { C, Kit, Part, type Look, type P3 } from '../kit';
import type { V2, VehicleOptions } from './base';
import { blinker, hinge, ModelVehicle, sprung, wheel, type Bone, type Model, type Sign } from './rig';
import { arches, end, IN, onWall, sides, tyre, V, type Form } from './parts';

const S = VEHICLES.taxi, W = S.width / 2, AX = 1.41, R = 0.33, HOOD = 0.86, FL = 0.24, f: Form = { W, y0: 0.2, sill: HOOD, head: 1.36, top: 1.46, lean: 0.24, floor: FL, ceil: 1.4, t: 0.05 };
const FRONT = [[-W, -2.02, 0], [-0.72, -2.27, 1], [0.72, -2.27, 1], [W, -2.02, 0]] as const, REAR = [[-W, -2.08, 0], [-0.72, -2.28, 1], [0.72, -2.28, 1], [W, -2.08, 0]] as const;
/** side view of the glasshouse (z, y), front to back */
const A0: V2 = [-1.0, HOOD], A1: V2 = [-0.24, 1.42], B1: V2 = [0.98, 1.43], B0: V2 = [1.7, 0.92];
const X = (y: number) => W - 0.03 - Math.max(0, y - HOOD) * 0.42, P = (z: number, y: number, d = 0): P3 => [X(y) + d, y, z];
const PAINT: Look = { part: Part.Tint, grad: 0 };

export function build(m: 1 | -1): Model {
  const k = new Kit(), g = new Kit(), bones: Bone[] = [sprung], Q = 0xffffff, signs: Sign[] = [];
  /** sheet with a painted outside and a light inside */
  const sheet = (q: P3[], col = Q, o: Look = PAINT) => { k.face(q, col, o); k.face([...q].reverse().map((p): P3 => [p[0] * 0.97, p[1] - 0.012, p[2]]), V.lining, { ...IN, edge: false }); };
  const draw = () => {
    const low = (a: number, b: number) => { onWall(k, f, a, b, f.y0 + 0.1, HOOD, Q, { ...PAINT, grad: 0.12 }); onWall(k, f, a, b, f.y0, f.y0 + 0.1, V.under, { edge: false }); onWall(k, f, a, b, FL, HOOD, V.dash, { ...IN, d: -f.t, into: true, edge: false }); };
    sides(k, g, (s) => {
      for (const c of [-AX, AX]) arches(k, { ...f, W: W - 0.001 }, c, 0.4, Q, PAINT); low(-2.02, -AX - 0.4); low(-AX + 0.4, -0.94); low(-0.94, 0.14); if (s < 0) low(0.14, 1.01); low(AX + 0.4, 2.08);
      // pillars, and the glass between them
      const side = (pts: V2[], glass: boolean, d = 0) => { const q = pts.map(([z, y]) => P(z, y, d)); if (glass) g.face(q, C.glass, { edge: false }); else sheet(q, Q); };
      const Y0 = HOOD + 0.05, Y1 = 1.35, zA = (y: number) => A0[0] + ((A1[0] - A0[0]) * (y - A0[1])) / (A1[1] - A0[1]), zB = (y: number) => B0[0] + ((B1[0] - B0[0]) * (y - B0[1])) / (B1[1] - B0[1]);
      side([[zA(Y0) + 0.12, Y0], [zA(HOOD), HOOD], [zA(1.42), 1.42], [zA(Y1) + 0.12, Y1]], false); side([[0.08, Y0], [zA(Y0) + 0.12, Y0], [zA(Y1) + 0.12, Y1], [0.08, Y1]], true, -0.01); side([[0.15, HOOD], [0.08, HOOD], [0.08, Y1], [0.15, Y1]], false);
      side([[zB(HOOD), HOOD], [1.02, HOOD], [0.94, Y1], [zB(1.42), 1.42]], false); side([[zB(1.42), 1.42], [0.94, Y1], [zA(Y1) + 0.12, Y1], [zA(1.42), 1.42]], false); side([[0.08, HOOD], [zA(HOOD), HOOD], [zA(Y0) + 0.12, Y0], [0.08, Y0]], false);
      if (s < 0) { side([[1.02, HOOD], [0.15, HOOD], [0.15, Y0], [1.01, Y0]], false); side([[1.01, Y0], [0.15, Y0], [0.15, Y1], [0.94, Y1]], true, -0.01); k.box(0.02, 0.03, 0.14, W + 0.005, 0.74, 0.26, V.under, { edge: false }); }
      k.box(0.02, 0.03, 0.14, W + 0.005, 0.74, -0.8, V.under, { edge: false }).box(0.16, 0.12, 0.09, W + 0.1, HOOD + 0.02, -0.72, Q, { part: Part.Tint });
      // bonnet, boot, roof: right halves
      const lid = (z0: number, z1: number, z2: number, y: number, up: number) => { const q: P3[][] = [[[X(HOOD), HOOD, z0], [W, y, z1], [0.72, y, z2], [0.64, up, z0]], [[0.64, up, z0], [0.72, y, z2], [0, y + 0.02, z2 * 1.01], [0, up + 0.01, z0]]]; q.forEach((p, i) => k.face(z2 < 0 ? p : [...p].reverse(), Q, { ...PAINT, lines: z2 < 0 ? [i === 0, true, false, true] : [true, false, true, i === 0] })); };
      lid(A0[0] + 0.02, -2.0, -2.21, 0.74, HOOD + 0.02); lid(1.66, 2.06, 2.22, 0.84, 0.93);
      k.pane(0.3, 0.12, 0.62, 0.62, -2.262, 0, -1, 0xfff4d2, { part: Part.Lamp }).pane(0.3, 0.11, 0.64, 0.72, 2.262, 0, 1, 0xd8402c, { part: Part.Brake }).pane(0.1, 0.1, 0.42, 0.62, -2.264, 0, -1, 0x9a6a2c, { part: Part.Plain }).pane(0.1, 0.11, 0.42, 0.72, 2.264, 0, 1, 0x9a6a2c, { part: Part.Plain });
    });
    sheet([[-X(1.42), 1.42, B1[0]], [X(1.42), 1.42, B1[0]], [X(1.42), 1.42, A1[0]], [-X(1.42), 1.42, A1[0]]]); k.box(1.24, 0.05, 1.0, 0, 1.41, 0.37, Q, { ...PAINT, skip: 'b', taper: [0.92, 0.9] });
    for (const [a, b] of [[A0, A1], [B0, B1]] as const) { const x0 = X(HOOD) - 0.08, x1 = X(1.42) - 0.05, q: P3[] = [[x0, a[1], a[0]], [-x0, a[1], a[0]], [-x1, b[1], b[0]], [x1, b[1], b[0]]]; g.face(a === A0 ? q : q.reverse(), C.glass, { edge: false }); k.both((s) => k.beam([s * x0, a[1], a[0]], [s * x1, b[1], b[0]], 0.06, V.frame, { edge: false })); }
    end(k, g, f, { plan: FRONT, levels: [[f.y0, 0.06], [0.44, 0], [0.75, 0.05]], cell: (_i, j) => (j ? Q : V.under), part: Part.Tint }); k.at(0, 0, 0, Math.PI, () => end(k, g, f, { plan: REAR, levels: [[f.y0, 0.06], [0.44, 0], [0.86, 0.06]], cell: (_i, j) => (j ? Q : V.under), part: Part.Tint }));
    k.box(0.8, 0.12, 0.02, 0, 0.5, -2.262, V.under, { edge: false }).pane(0.46, 0.11, 0, 0.36, -2.262, 0, -1, V.plate, { part: Part.Plain, edge: false }).pane(0.46, 0.11, 0, 0.6, 2.262, 0, 1, V.plate, { part: Part.Plain, edge: false });
    k.box(0.5, 0.15, 0.2, 0, 1.46, 0.3, V.frame, { taper: [0.96, 0.8] });
    // inside
    k.face([[-W, FL, 1.9], [W, FL, 1.9], [W, FL, -1.0], [-W, FL, -1.0]], V.floor, { ...IN, edge: false }).face([[-W, 0.2, -2], [W, 0.2, -2], [W, 0.2, 2], [-W, 0.2, 2]], V.under, { edge: false }); k.box(1.66, 0.2, 0.42, 0, 0.72, -0.98, V.dash, { ...IN, taper: [1, 0.7], shift: -0.05 }).box(0.24, 0.24, 1.0, 0, FL, -0.3, V.dash, IN).box(1.7, 0.66, 0.04, 0, 0.2, -1.02, V.dash, IN).box(1.7, 0.42, 0.06, 0, 0.5, 1.36, V.dash, { ...IN, edge: false });
    k.both((s) => k.at(s * 0.4, FL, -0.26, 0, () => { k.box(0.5, 0.22, 0.5, 0, 0.06, 0.0, V.cloth, { ...IN, skip: 'b' }); k.at(0, 0.26, 0.24, 0, () => k.box(0.48, s < 0 ? 0.56 : 0.44, 0.1, 0, 0, 0, V.cloth, { ...IN, skip: 'b' }), 0.2); if (s < 0) k.box(0.24, 0.17, 0.08, 0, 0.86, 0.37, V.cloth, IN); })); k.at(0, FL, 1.02, 0, () => { k.box(1.44, 0.24, 0.5, 0, 0.06, 0, V.cloth, { ...IN, skip: 'b' }); k.at(0, 0.28, 0.26, 0, () => k.box(1.44, 0.56, 0.1, 0, 0, 0, V.cloth, { ...IN, skip: 'b' }), 0.24); });
    k.at(-0.38, 0.84, -0.7, 0, () => k.cyl(0.18, 0.18, 0.025, 0, 0, 0, V.frame, { ...IN, seg: 12, edge: false }), 1.1); k.box(0.34, 0.2, 0.03, 0, 0.92, -0.86, V.frame, { ...IN, edge: false });
    const part = (b: Bone, f2: () => void) => { k.bone = g.bone = bones.length; bones.push(b); f2(); k.bone = g.bone = 0; };
    // the rear door on the kerb side
    part(hinge(sprung, m, W - 0.03, 0.15, 1.1), () => { onWall(k, f, 0.15, 1.005, f.y0 + 0.1, HOOD, Q, { ...PAINT, grad: 0.12 }); onWall(k, f, 0.15, 1.005, f.y0 + 0.1, HOOD, V.dash, { ...IN, d: -0.05, into: true }); const q = (a: number, b: number, c: number, d: number, y0: number, y1: number) => sheet([P(b, y0), P(a, y0), P(c, y1), P(d, y1)]); q(0.15, 1.01, 0.15, 1.01, HOOD, HOOD + 0.06); q(0.15, 0.2, 0.15, 0.2, HOOD + 0.06, 1.35); q(0.95, 1.01, 0.88, 0.94, HOOD + 0.06, 1.35); q(0.15, 0.94, 0.15, 0.94, 1.3, 1.35); g.face([P(0.95, HOOD + 0.06, -0.01), P(0.2, HOOD + 0.06, -0.01), P(0.2, 1.3, -0.01), P(0.89, 1.3, -0.01)], C.glass, { edge: false }); k.box(0.02, 0.03, 0.14, W + 0.005, 0.74, 0.88, V.under, { edge: false }); });
    for (const s of [1, -1] as const) for (const z of [-AX, AX]) part(wheel(s * m * 0.79, z, R, z < 0), () => tyre(k, R, 0.2, s));
    for (const s of [1, -1] as const) part(blinker(sprung, (s * m) as 1), () => k.pane(0.1, 0.1, s * 0.42, 0.62, -2.272, 0, -1, C.amber, { part: Part.Glow }).pane(0.1, 0.11, s * 0.42, 0.72, 2.272, 0, 1, C.amber, { part: Part.Glow }));
  };
  k.at(0, 0, 0, 0, () => g.at(0, 0, 0, 0, draw, 0, 0, m, 1, 1), 0, 0, m, 1, 1);
  signs.push({ r: 'word', at: [0, 1.535, 0.196], w: 0.42, h: 0.1, nx: 0, nz: -1, tilt: -0.12 }, { r: 'word', at: [0, 1.535, 0.404], w: 0.42, h: 0.1, nx: 0, nz: 1, tilt: -0.12 }, { r: 'next', at: [0, 1.02, -0.842], w: 0.31, h: 0.052, nx: 0, nz: 1 });
  return { body: k, glass: g, signs, sections: [{ z0: -2.3, z1: 2.3, gear: 'track', a: -AX, b: AX }], bones, places: [{ x: -0.38 * m, y: FL - 0.12, z: -0.28, heading: 0, sit: true, drive: true, seat: 0.4, section: 0 }], road: { zA: -AX, zB: AX, soft: 0.7, kneel: 0 } };
}
/** yellow and orange fleets are amber, all others white: calm, and still clearly a taxi of the place */
export function taxiPaint(body: number): number { const h = new THREE.Color(body).getHSL({ h: 0, s: 0, l: 0 }); return h.s > 0.4 && h.h > 0.05 && h.h < 0.19 && h.l > 0.3 ? 0xf2b838 : C.white; }
class Taxi extends ModelVehicle { constructor(o: VehicleOptions) { super('taxi', () => build(o.mirror ? -1 : 1), o, taxiPaint(o.style.taxi.body)); this.board.word(o.style.taxiWord || 'TAXI'); } }
export const createTaxi = (o: VehicleOptions) => new Taxi(o);
