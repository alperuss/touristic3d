/** Street furniture of the model: only what tells the street, a few boxes each. Real size, front to -Z. */
import { Prop } from '../../contracts';
import type { PropStyle } from '../../world/props/regions';
import { C, Kit, Part, type P3, type SolidArrays } from '../kit';
import { Bulb, bulb } from './merge';

/** metres from which it is left out; everything that is not listed does not exist in the model */
export const RANGE: Partial<Record<Prop, number>> = {
  [Prop.StreetLamp]: 230, [Prop.PowerPole]: 230, [Prop.HistoricLamp]: 150, [Prop.TrafficLight]: 150, [Prop.PedestrianLight]: 80, [Prop.Bench]: 75, [Prop.Bin]: 45, [Prop.Bollard]: 45, [Prop.Fountain]: 170, [Prop.Kiosk]: 170, [Prop.FoodCart]: 110,
  [Prop.Planter]: 70, [Prop.CafeTable]: 80, [Prop.Umbrella]: 130, [Prop.Flag]: 200, [Prop.Statue]: 190, [Prop.Column]: 220,
};
/** share that stays: bins and bollards say little and stand in rows */
export const KEEP: Partial<Record<Prop, number>> = { [Prop.Bin]: 0.4, [Prop.Bollard]: 0.6, [Prop.Planter]: 0.7 };
const COUNT: Partial<Record<Prop, number>> = { [Prop.StreetLamp]: 2, [Prop.HistoricLamp]: 3, [Prop.TrafficLight]: 2, [Prop.Fountain]: 3, [Prop.Kiosk]: 2, [Prop.Statue]: 3, [Prop.Column]: 3, [Prop.Bench]: 3 };
export const variantOf = (k: Prop, v: number) => { const n = COUNT[k] ?? 1; return Math.min(n - 1, Math.max(0, Math.floor(v * n))); };
/** soft cloth */
export const CLOTH = [0xf1e8d8, 0xe2ac98, 0xb4c6a8, 0xecd3a2, 0xbccbd8, 0xf4efe4, 0xd9b9b0];

/** lamps: height of the light, distance of the head in front of the pole, radius and colour of the pool */
export interface LampInfo { h: number; fwd: number; r: number; hex: number }
export function lampInfo(kind: Prop, v: number, st: PropStyle): LampInfo | null {
  if (kind === Prop.StreetLamp) return v === 1 ? { h: 4.45, fwd: 0, r: 7, hex: 0xffd9a0 } : st.fam === 'us' ? { h: 8.75, fwd: 2.25, r: 12, hex: 0xffd09a } : st.fam === 'jp' ? { h: 6.35, fwd: 1.0, r: 9, hex: 0xf8ecd0 } : { h: 8.2, fwd: 1.5, r: 11, hex: 0xffd8a4 };
  if (kind === Prop.PowerPole) return { h: 6.35, fwd: 1, r: 9, hex: 0xf8ecd0 };
  if (kind === Prop.HistoricLamp) return { h: 3.75, fwd: v === 2 ? 0.55 : 0, r: 6.8, hex: 0xffc98c };
  if (kind === Prop.Kiosk) return { h: 2.35, fwd: 1.25, r: 2.6, hex: 0xffd9a0 }; if (kind === Prop.FoodCart) return { h: 2.0, fwd: 0.4, r: 2.4, hex: 0xffc684 }; return null;
}
const WARM = 0xffe6b8, IRON = C.dark, off = { edge: false } as const;
const post = (k: Kit, r0: number, r1: number, h: number, seg = 6, x = 0, z = 0, col: number = IRON) => k.cyl(r0, r1, h + 0.3, x, -0.3, z, col, { seg, sharp: true, edge: false, caps: false });
/** closed eight-sided drum */
const drum = (k: Kit, r0: number, r1: number, h: number, y: number, col: number, seg = 8, x = 0, z = 0, part: Part = Part.Plain) => k.cyl(r0, r1, h, x, y, z, col, { seg, part, sharp: true });
function lantern(k: Kit, x: number, y: number, z: number) { k.at(x, y, z, Math.PI / 4, () => { k.cyl(0.1, 0.19, 0.42, 0, 0, 0, WARM, { seg: 4, sharp: true, part: Part.Lamp, caps: false }).cyl(0.25, 0, 0.24, 0, 0.42, 0, IRON, { seg: 4, sharp: true, edge: false }); }); }
function lampHead(k: Kit, x: number, y: number, z: number, L: number) { k.box(0.26, 0.09, L, x, y, z, IRON).face([[x - 0.1, y - 0.004, z - L * 0.42], [x + 0.1, y - 0.004, z - L * 0.42], [x + 0.1, y - 0.004, z + L * 0.42], [x - 0.1, y - 0.004, z + L * 0.42]], WARM, { part: Part.Lamp, edge: false }); }
/** three or two round lights in a dark case, looking to -Z */
function signal(k: Kit, x: number, y: number, z: number, walk = false) {
  const n = walk ? 2 : 3, h = n * 0.3 + 0.08; k.box(0.34, h, 0.2, x, y - h / 2, z, C.ink); const L: [Bulb, number][] = walk ? [[Bulb.WalkRed, 0xe4503c], [Bulb.WalkGreen, 0x43c98a]] : [[Bulb.Red, 0xe4503c], [Bulb.Amber, 0xf2b53a], [Bulb.Green, 0x43c98a]];
  L.forEach(([b, col], i) => { k.bone = bulb(b); const cy = y + h / 2 - 0.19 - i * 0.3, r = 0.11, q = (a: number): P3 => [x + Math.cos(a) * r, cy + Math.sin(a) * r, z - 0.112]; for (const [a, c] of [[0, 2], [2, 4], [4, 6]]) k.face([q(0), q((a * Math.PI) / 4), q(((a + c) * Math.PI) / 8), q((c * Math.PI) / 4)].reverse() as P3[], col, off); k.face([q(0), q(1.5 * Math.PI), q(1.75 * Math.PI)].reverse() as P3[], col, off); k.bone = 0; });
}

export function furniture(kind: Prop, v: number, st: PropStyle): SolidArrays {
  const k = new Kit(), B = (w: number, h: number, d: number, x: number, y: number, z: number, c: number, o?: Parameters<Kit['box']>[7]) => k.box(w, h, d, x, y, z, c, o);
  switch (kind) {
    case Prop.StreetLamp: case Prop.PowerPole: { const L = lampInfo(kind, v, st)!; if (kind === Prop.StreetLamp && v === 1) { post(k, 0.07, 0.055, 4.15); drum(k, 0.12, 0.2, 0.34, 4.15, WARM, 6, 0, 0, Part.Lamp); drum(k, 0.3, 0.16, 0.12, 4.49, IRON, 6); break; }
      post(k, 0.1, 0.055, L.h + 0.1); k.beam([0, L.h - 0.35, 0], [0, L.h + 0.06, -L.fwd + 0.3], 0.07, IRON, off); lampHead(k, 0, L.h, -L.fwd, 0.85); break; }
    case Prop.HistoricLamp: post(k, 0.075, 0.05, 3.55, 6, 0, 0, st.iron === 0x26292b ? IRON : 0x4d6a62); drum(k, 0.16, 0.11, 0.45, 0, IRON, 6); if (v === 1) { k.beam([-0.5, 3.4, 0], [0.5, 3.4, 0], 0.05, IRON, off); k.both((s) => lantern(k, s * 0.5, 3.42, 0)); } else if (v === 2) { k.beam([0, 3.5, 0], [0, 3.62, -0.6], 0.05, IRON, off); lantern(k, 0, 3.14, -0.55); } else lantern(k, 0, 3.5, 0); break;
    case Prop.TrafficLight: post(k, 0.08, 0.07, st.signal.arm && v ? 5.6 : 3.4); signal(k, 0, 2.95, -0.2); if (st.signal.arm && v) { k.beam([0, 5.4, 0], [3.6 * (st.left ? -1 : 1), 5.6, 0], 0.1, IRON, off); signal(k, 3.3 * (st.left ? -1 : 1), 5.55, -0.16); } break;
    case Prop.PedestrianLight: post(k, 0.06, 0.055, 2.6); signal(k, 0, 2.3, -0.17, true); break;
    case Prop.Bench: k.both((s) => B(0.07, 0.43, 0.4, s * 0.68, 0, 0, C.shade, { skip: 'tb' })); B(1.7, 0.06, 0.44, 0, 0.42, 0, C.timber); if (v !== 2) B(1.7, 0.34, 0.05, 0, 0.56, 0.24, C.timber); break;
    case Prop.Bin: drum(k, 0.2, 0.23, 0.78, 0, C.shade); drum(k, 0.25, 0.2, 0.1, 0.78, IRON); break;
    case Prop.Bollard: drum(k, 0.075, 0.065, 0.86, 0, IRON, 6); break;
    case Prop.Fountain: { const r = [1.9, 1.5, 2.3][v], n = v === 1 ? 6 : 10; k.lathe([[r, 0], [r, 0.42], [r + 0.08, 0.5], [r - 0.2, 0.5], [r - 0.2, 0.34]], 0, 0, 0, C.stone, { seg: n }); k.at(0, 0.38, 0, 0, () => k.cyl(r - 0.15, r - 0.15, 0.01, 0, 0, 0, C.water, { seg: n, edge: false })); k.lathe([[0.32, 0.3], [0.2, 0.5], [0.16, 1.15], [0.75, 1.35], [0.8, 1.45], [0.62, 1.45]], 0, 0, 0, C.white, { seg: 8 }); k.cyl(0.64, 0.64, 0.01, 0, 1.42, 0, C.water, { seg: 8, edge: false }); if (v !== 1) k.lathe([[0.1, 1.4], [0.08, 1.9], [0.36, 2.05], [0, 2.2]], 0, 0, 0, C.white, { seg: 8 }); break; }
    case Prop.Kiosk: if (v) { drum(k, 1.15, 1.15, 2.3, 0, C.white, 6); drum(k, 1.45, 1.4, 0.16, 2.3, C.clay2, 6); drum(k, 1.2, 0.1, 0.75, 2.46, 0xffffff, 6, 0, 0, Part.Tint); k.pane(0.9, 0.95, 0, 1.55, -1, 0, -1, WARM, { part: Part.Lamp }); B(1.05, 0.06, 0.3, 0, 1.02, -1.12, C.timber); }
      else { B(2.6, 2.5, 1.9, 0, 0, 0.1, C.white); B(2.9, 0.14, 2.2, 0, 2.5, 0.1, C.clay2); k.pane(2, 1, 0, 1.6, -0.85, 0, -1, WARM, { part: Part.Lamp }); B(2.2, 0.07, 0.35, 0, 1.03, -1, C.timber); k.face([[1.3, 2.2, -1.75], [-1.3, 2.2, -1.75], [-1.3, 2.52, -0.85], [1.3, 2.52, -0.85]], 0xffffff, { part: Part.Tint }).face([[1.3, 2.52, -0.85], [-1.3, 2.52, -0.85], [-1.3, 2.2, -1.75], [1.3, 2.2, -1.75]], 0xd8d8d8, { part: Part.Tint }); } break;
    case Prop.FoodCart: B(1.7, 0.75, 0.8, 0, 0.35, 0, C.white); B(1.8, 0.06, 0.95, 0, 1.1, 0, C.timber); k.both((s) => { k.cyl(0.26, 0.26, 0.06, s * 0.6, 0.26, -0.44, C.black, { axis: 'z', seg: 8 }); k.beam([s * 0.75, 1.1, 0.3], [s * 0.75, 2.05, 0.3], 0.04, IRON, off); }); B(2, 0.08, 1.25, 0, 2.05, -0.02, 0xffffff, { part: Part.Tint }); B(1.2, 0.36, 0.5, 0, 1.16, 0.05, WARM, { part: Part.Lamp }); break;
    case Prop.Planter: B(1.1, 0.5, 0.5, 0, 0, 0, C.clay); k.at(0, 0.5, 0, 0.5, () => { k.cyl(0.24, 0.3, 0.2, 0, -0.05, 0, C.leaf2, { seg: 6, sharp: true, edge: false, caps: false }).cyl(0.3, 0, 0.42, 0, 0.15, 0, C.leaf2, { seg: 6, sharp: true, edge: false }); }, 0, 0, 1.5, 1, 0.9); break;
    case Prop.CafeTable: drum(k, 0.36, 0.36, 0.04, 0.72, C.white); k.cyl(0.035, 0.035, 0.72, 0, 0, 0, IRON, { seg: 4, sharp: true, edge: false, caps: false }); k.both((s) => { B(0.38, 0.05, 0.38, 0, 0.43, s * 0.68, 0xffffff, { part: Part.Tint }); B(0.36, 0.42, 0.04, 0, 0.48, s * 0.86, 0xffffff, { part: Part.Tint }); for (const x of [-0.17, 0.17]) B(0.025, 0.43, 0.34, x, 0, s * 0.68, IRON, { skip: 'tb', edge: false }); }); break;
    case Prop.Umbrella: { k.cyl(0.03, 0.03, 2.5, 0, 0, 0, C.clay2, { seg: 4, sharp: true, edge: false, caps: false }); drum(k, 0.28, 0.28, 0.08, 0, C.shade, 6); for (let i = 0; i < 8; i++) { const P = (j: number): P3 => { const a = ((j + 0.5) * Math.PI) / 4; return [Math.cos(a) * 1.5, 2.2, Math.sin(a) * 1.5]; }, a = P(i), b = P(i + 1), t: P3 = [0, 2.78, 0]; k.face([a, t, b], 0xffffff, { part: Part.Tint }).face([b, t, a], 0xd6d6d6, { part: Part.Tint, edge: false }); } break; }
    case Prop.Flag: { post(k, 0.075, 0.04, 8); k.ball(0.09, 0, 8.05, 0, C.amber, { seg: 6 }); const c = st.flag.c, N = 4, W = 2.4, H = 1.5, y1 = 7.9, X = (u: number) => 0.05 + u * W, Z = (u: number) => Math.sin(u * 5.2) * 0.16 * u, Y = (u: number) => -0.22 * u * u; const cell = (u0: number, u1: number, a: number, b: number, col: number) => { const q: P3[] = [[X(u0), y1 - b * H + Y(u0), Z(u0)], [X(u1), y1 - b * H + Y(u1), Z(u1)], [X(u1), y1 - a * H + Y(u1), Z(u1)], [X(u0), y1 - a * H + Y(u0), Z(u0)]]; k.face(q, col, off).face([...q].reverse(), col, off); };
      if (st.flag.v) c.forEach((col, i) => { for (let j = 0; j < 2; j++) cell((i + j / 2) / c.length, (i + (j + 1) / 2) / c.length, 0, 1, col); }); else for (let j = 0; j < N; j++) c.forEach((col, i) => cell(j / N, (j + 1) / N, i / c.length, (i + 1) / c.length, col)); break; }
    case Prop.Statue: { const y = v === 1 ? 1.5 : 1.3; B(1.9, 0.24, 1.9, 0, 0, 0, C.stone); B(1.35, y - 0.24, 1.35, 0, 0.24, 0, C.white, { taper: [0.88, 0.88] }); B(1.35, 0.12, 1.35, 0, y, 0, C.stone); const t = y + 0.12, col = 0x9db3ab;
      if (v === 2) { k.lathe([[0.36, 0], [0.42, 0.12], [0.2, 0.42], [0.34, 0.62], [0.36, 0.9], [0.24, 1.18], [0, 1.24]], 0, t, 0, col, { seg: 8, edge: false }); break; }
      k.lathe([[0.42, 0], [0.38, 0.5], [0.26, 1.05], [0.34, 1.45], [0.28, 1.68], [0.1, 1.74]], 0, t, 0, col, { seg: 8, edge: false }); k.ball(0.16, 0, t + 1.9, 0, col, { seg: 7 }); k.beam([0.26, t + 1.55, 0], [v ? 0.62 : 0.5, t + (v ? 1.9 : 1.05), -0.3], 0.13, col, off); k.beam([-0.26, t + 1.55, 0], [-0.4, t + 0.95, -0.12], 0.13, col, off); break; }
    case Prop.Column: { B(1.7, 0.3, 1.7, 0, 0, 0, C.stone); if (v === 1) { B(1.1, 0.8, 1.1, 0, 0.3, 0, C.stone); B(0.8, 5.6, 0.8, 0, 1.1, 0, C.white, { taper: [0.66, 0.66] }); B(0.528, 0.55, 0.528, 0, 6.7, 0, C.white, { taper: [0.02, 0.02] }); break; } B(1.15, 0.75, 1.15, 0, 0.3, 0, C.white); k.cyl(0.4, 0.32, 4.2, 0, 1.05, 0, C.white, { seg: 10, caps: false }); B(0.9, 0.2, 0.9, 0, 5.25, 0, C.stone); if (v === 2) k.ball(0.34, 0, 5.75, 0, C.amber, { seg: 8 }); break; }
  } return k.arrays();
}
