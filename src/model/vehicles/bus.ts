/** The bus of the trip: a plain royal blue 12 m city bus with a white roof, three doors that fold inwards, and a light cabin. Own design. */
import { VEHICLES } from '../../contracts';
import { C, Kit, Part } from '../kit';
import type { VehicleOptions } from './base';
import { blinker, ModelVehicle, sprung, swingIn, wheel, type Bone, type Model, type Place, type Sign } from './rig';
import { cab, decks, end, fan, hang, IN, leaf, pole, rail, roof, screen, seat, topBox, tyre, V, wall, type Form, type Hole } from './parts';

const S = VEHICLES.bus, F = S.floor, AF = -3.25, AR = 2.55, R = 0.48, ZF = -5.72, ZR = 5.86;
const f: Form = { W: S.width / 2, y0: 0.27, sill: 1.12, head: 2.36, top: 2.8, lean: 0.05, floor: F, ceil: 2.6, t: 0.06 };
const FRONT = [[-f.W, ZF, 0], [-1.0, -6.0, 1], [1.0, -6.0, 1], [f.W, ZF, 0]] as const, REAR = [[-f.W, -ZR, 0], [-1.15, -6.0, 1], [1.15, -6.0, 1], [f.W, -ZR, 0]] as const;

export function build(m: 1 | -1): Model {
  const k = new Kit(), g = new Kit(), bones: Bone[] = [sprung], places: Place[] = [], signs: Sign[] = [], D = S.doors.map((d): Hole => ({ a: d.z - d.w / 2, b: d.z + d.w / 2, door: true }));
  const draw = () => {
    // right: three doors; left: windows all along, the first one beside the driver
    wall(k, g, f, ZF, ZR, [D[0], { a: -4.0, b: -2.32 }, { a: -2.18, b: -0.5 }, D[1], { a: 1.02, b: 3.26 }, D[2], { a: 4.74, b: 5.7 }], { arches: [[AF, 0.62], [AR, 0.62]], stripe: 1.02, panel: [0.4, 0.92] });
    k.at(0, 0, 0, 0, () => g.at(0, 0, 0, 0, () => wall(k, g, f, ZF, ZR, [{ a: -5.6, b: -4.3 }, { a: -4.12, b: -2.42 }, { a: -2.28, b: -0.58 }, { a: -0.44, b: 1.26 }, { a: 1.4, b: 3.1 }, { a: 3.24, b: 4.94 }], { arches: [[AF, 0.62], [AR, 0.62]], stripe: 1.02, panel: [0.4, 0.92] }), 0, 0, -1, 1, 1), 0, 0, -1, 1, 1);
    end(k, g, f, { plan: FRONT, levels: [[f.y0, 0.05], [0.98, 0], [2.36, 0.1], [2.8, 0.17]], cell: (_i, j) => (j === 1 ? 'pane' : j === 2 ? V.frame : V.body), lining: V.lining2 });
    k.at(0, 0, 0, Math.PI, () => g.at(0, 0, 0, Math.PI, () => {
      end(k, g, f, { plan: REAR, levels: [[f.y0, 0.04], [1.5, 0], [2.3, 0.03], [2.8, 0.08]], cell: (i, j) => (j === 1 && i === 1 ? 'pane' : V.body), lining: V.lining2 });
      k.pane(1.5, 0.62, 0, 0.92, -6.02, 0, -1, V.light, { part: Part.Plain, lift: 0.015 }); for (let i = 0; i < 4; i++) k.box(1.3, 0.03, 0.03, 0, 0.72 + i * 0.13, -6.045, V.frame, { edge: false });
      k.both((s) => k.box(0.16, 0.5, 0.05, s * 1.0, 0.72, -6.02, V.frame, { grad: 0 }).pane(0.12, 0.2, s * 1.0, 1.08, -6.045, 0, -1, 0xd8402c, { part: Part.Lamp }).pane(0.12, 0.14, s * 1.0, 0.8, -6.045, 0, -1, 0xd8402c, { part: Part.Brake })).pane(0.42, 0.12, 0, 0.42, -6.0, 0, -1, V.plate, { part: Part.Plain });
    }));
    roof(k, f, [...FRONT.map(([x, z, q]) => [x, z + q * 0.17] as const), ...[...REAR].map(([x, z, q]) => [-x, -z - q * 0.08] as const)].reverse());
    topBox(k, 2.92, -2.4, 1.7, 0.17, 2.3); topBox(k, 2.92, 2.9, 1.8, 0.18, 3.2); for (const z of [-2.9, -1.9, 2.1, 3.7]) fan(k, 0, z < 0 ? 3.09 : 3.1, z);
    // face: lamps, bumper line, plate, mirrors
    k.both((s) => k.box(0.46, 0.2, 0.04, s * 0.74, 0.58, -5.99, V.frame, { grad: 0 }).pane(0.24, 0.13, s * 0.78, 0.68, -6.01, 0, -1, 0xfff4d2, { part: Part.Lamp }).beam([s * 1.2, 2.5, -5.78], [s * 1.42, 2.42, -6.06], 0.045, V.frame, { edge: false }).box(0.2, 0.42, 0.1, s * 1.42, 1.98, -6.1, V.frame)).box(2.1, 0.09, 0.04, 0, 0.36, -5.98, V.frame, { grad: 0 }).pane(0.46, 0.12, 0, 0.62, -5.985, 0, -1, V.plate, { part: Part.Plain });
    // inside
    decks(k, f, ZF, 5.84, { nose: [-5.93, 0.96], ceil: [-5.78, 5.84] }); cab(k, f, -5.62, -0.64, 2.2, { desk: 0.62 }); k.box(1.02, 0.85, 0.04, -0.7, F, -4.16, V.lining2, IN); g.face([[-1.2, F + 0.85, -4.16], [-0.19, F + 0.85, -4.16], [-0.19, 2.2, -4.16], [-1.2, 2.2, -4.16]], C.glass, { edge: false }); k.box(0.04, 0.85, 1.0, -0.19, F, -4.66, V.lining2, IN); k.at(-0.64, F + 0.86, -5.32, 0, () => k.cyl(0.21, 0.21, 0.025, 0, 0, 0, V.frame, { ...IN, seg: 14, edge: false }), 0.5);
    k.both((s) => { const o = { ...IN, skip: s > 0 ? 'r' : 'l' }; k.box(0.46, 0.52, 1.3, s * 0.98, F, AF, V.lining2, o).box(0.5, 0.3, 1.3, s * 0.96, F, AR + 0.02, V.lining2, o); rail(k, s * 0.42, 2.2, -3.8, 5.0); for (const z of [-2.6, 1.0, 4.9]) k.box(0.03, 0.4, 0.03, s * 0.42, 2.2, z, V.pole, { ...IN, edge: false, skip: 'tb' }); });
    const X = [0.94, 0.45], put = (x: number, z: number, up = 0, h = 0, sit = true) => places.push({ x: x * m, y: F + up, z, heading: h * m, sit, section: 0 });
    const pair = (s: number, z: number, up = 0) => { seat(k, s * 0.7, F + up, z, 0, 0.94, { foot: !up }); for (const x of X) if (!(s > 0 && z === S.ride.pos[2])) put(s * x, z, up); };
    for (const s of [1, -1]) { pair(s, -1.95); pair(s, -1.12); pair(s, 1.75); pair(s, 2.82, 0.3); } pair(-1, 3.78); pair(-1, 4.52); seat(k, 0, F + 0.3, 5.3, 0, 2.3, { foot: false }); k.box(2.3, 0.3, 0.7, 0, F, 5.4, V.lining2, IN); for (const x of [-0.92, -0.46, 0, 0.46, 0.92]) put(x, 5.24, 0.3); seat(k, -0.93, F + 0.52, AF + 0.2, 0, 0.44, { foot: false }); put(-0.93, AF + 0.2, 0.52);
    for (const [x, z, h] of [[-0.66, -0.2, 1.4], [-0.78, 0.3, 1.9], [-0.66, 0.78, 1.7], [-0.05, 4.4, 3.0]]) put(x, z, 0, h, false); places.push({ x: -0.64 * m, y: F, z: -4.86, heading: 0, sit: true, drive: true, section: 0 });
    for (const [x, z] of [[0.72, -4.05], [0.72, -0.48], [0.72, 3.3], [0.72, 4.7], [-0.4, -0.48], [-0.4, 1.3]]) pole(k, x, F, f.ceil, z); for (const z of [-4.05, -0.48, 3.3, 4.7]) screen(k, g, 0.72, 1.2, F, z);
    const [rx, ry, rz] = S.reader!; pole(k, rx, F, f.ceil, rz + 0.05); k.box(0.14, 0.24, 0.07, rx, ry - 0.12, rz, V.pole, IN).box(0.1, 0.08, 0.012, rx, ry + 0.0, rz + 0.04, C.cyan, { part: Part.Glow, edge: false }); for (const z of [-3.5, -0.45]) hang(k, 0, 2.38, z, 0.82, 0.16, f.ceil);
    // moving parts
    const put2 = (b: Bone, draw2: () => void) => { k.bone = g.bone = bones.length; bones.push(b); draw2(); k.bone = g.bone = 0; };
    for (const d of S.doors) for (const e of [1, -1] as const) { const jamb = d.z - (e * d.w) / 2; put2(swingIn(sprung, m, f.W - 0.03, jamb, e, d.w / 2), () => leaf(k, g, f, jamb, d.z)); }
    for (const s of [1, -1] as const) for (const [z, st] of [[AF, true], [AR, false]] as const) put2(wheel(s * m * 1.1, z, R, st), () => tyre(k, R, 0.28, s));
    for (const s of [1, -1] as const) { k.pane(0.12, 0.14, s * 0.58, 0.68, -6.01, 0, -1, 0x9a6a2c, { part: Part.Plain }).pane(0.12, 0.12, s * 1.0, 0.94, 6.045, 0, 1, 0x9a6a2c, { part: Part.Plain }); put2(blinker(sprung, (s * m) as 1), () => k.pane(0.12, 0.14, s * 0.58, 0.68, -6.02, 0, -1, C.amber, { part: Part.Glow }).pane(0.12, 0.12, s * 1.0, 0.94, 6.055, 0, 1, C.amber, { part: Part.Glow })); }
  };
  k.at(0, 0, 0, 0, () => g.at(0, 0, 0, 0, draw, 0, 0, m, 1, 1), 0, 0, m, 1, 1);
  signs.push({ r: 'front', at: [0, 2.58, -5.885], w: 1.85, h: 0.3, nx: 0, nz: -1, tilt: -0.16 }, { r: 'front', at: [f.W + 0.0, 2.58, -3.2], w: 1.6, h: 0.25, nx: 1, nz: 0, tilt: -0.03 }, { r: 'num', at: [0, 2.56, 5.985], w: 0.5, h: 0.29, nx: 0, nz: 1, tilt: -0.05 }, ...[-3.5, -0.45].map((z): Sign => ({ r: 'next', at: [0, 2.38, z + 0.028], w: 0.82, h: 0.138, nx: 0, nz: 1 })));
  return { body: k, glass: g, signs, sections: [{ z0: -6, z1: 6, gear: 'track', a: AF, b: AR }], bones, places, road: { zA: AF, zB: AR, soft: 1, kneel: 0.028 } };
}
export const createBus = (o: VehicleOptions) => new ModelVehicle('bus', () => build(o.mirror ? -1 : 1), o);
