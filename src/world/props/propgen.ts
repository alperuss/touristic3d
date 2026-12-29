/**
 * Street furniture at real size. Every kind has a few variants and two levels: near (crisp bevels, small parts) and mid (~40-200 triangles).
 * Built facing +Z, turned at the end so that the front is -Z like every model. Runs in a worker (no three.js, no DOM).
 * fx per vertex = roughness | metalness | glow (emissive strength at night, codes 1-5: always when lit) | Code
 */
import { Prop } from '../../contracts';
import { clamp, lerp, rng, TAU } from '../../core/math';
import { add, arc, bezier, Mesh, mix, ngon, norm, roundRect, shade, type Geo, type V3 } from './mesh';
import { art, Art, WHITE_UV } from './propatlas-uv';
import type { PropStyle } from './regions';

/** what the shader does with a surface */
export const enum Code { None, Red, Amber, Green, PedRed, PedGreen, Cloth, Tint /* takes the instance colour */, Water, Curtain, Always /* lit day and night */, TintCloth }
export const PROP_KINDS = 27, PROP_VARIANTS = 8;
/** variants that exist per kind; `propVariant` maps the 0..1 value of the data onto them */
const COUNT: Record<number, number> = {
  [Prop.StreetLamp]: 2, [Prop.HistoricLamp]: 3, [Prop.Bench]: 3, [Prop.Bin]: 3, [Prop.Bollard]: 4, [Prop.TrafficLight]: 2, [Prop.PedestrianLight]: 1, [Prop.Hydrant]: 1, [Prop.Atm]: 1, [Prop.Fountain]: 3, [Prop.Kiosk]: 2, [Prop.TicketMachine]: 1, [Prop.Planter]: 4, [Prop.CafeTable]: 2,
  [Prop.Umbrella]: 2, [Prop.Flag]: 1, [Prop.Statue]: 3, [Prop.Column]: 3, [Prop.PhoneMast]: 2, [Prop.Buoy]: 3, [Prop.FoodCart]: 2, [Prop.InfoTotem]: 2, [Prop.RoadSign]: 7, [Prop.Recycling]: 2, [Prop.PostBox]: 1, [Prop.BikeRack]: 3, [Prop.PowerPole]: 3,
};
export const propVariant = (k: Prop, v: number) => Math.min((COUNT[k] ?? 1) - 1, Math.max(0, Math.floor(v * (COUNT[k] ?? 1))));
/** rough size in metres, drives the distance at which details drop out */
export const PROP_SIZE: Record<number, number> = {
  [Prop.StreetLamp]: 8, [Prop.HistoricLamp]: 4, [Prop.Bench]: 1.8, [Prop.Bin]: 1.1, [Prop.Bollard]: 0.9, [Prop.TrafficLight]: 5, [Prop.PedestrianLight]: 2.8, [Prop.Hydrant]: 0.9, [Prop.Atm]: 2.2, [Prop.Fountain]: 4, [Prop.Kiosk]: 3.6, [Prop.TicketMachine]: 1.8, [Prop.Planter]: 1.3, [Prop.CafeTable]: 1.4,
  [Prop.Umbrella]: 3, [Prop.Flag]: 8, [Prop.Statue]: 4.5, [Prop.Column]: 6, [Prop.PhoneMast]: 26, [Prop.Buoy]: 3, [Prop.FoodCart]: 2.8, [Prop.InfoTotem]: 2.3, [Prop.RoadSign]: 2.8, [Prop.Recycling]: 1.7, [Prop.PostBox]: 1.6, [Prop.BikeRack]: 2.2, [Prop.PowerPole]: 9,
};
/** lamps: height of the light, distance of the head in front of the pole, pool radius and colour */
export interface LampInfo { h: number; fwd: number; r: number; hex: number; twin?: boolean }
export function lampInfo(kind: Prop, v: number, st: PropStyle): LampInfo | null {
  if (kind === Prop.StreetLamp) return v === 1 ? { h: 4.45, fwd: 0, r: 7, hex: 0xffd9a0 } : st.fam === 'us' ? { h: 8.75, fwd: 2.25, r: 12, hex: 0xffd09a } : st.fam === 'jp' ? { h: 6.35, fwd: 1.0, r: 9, hex: 0xf4f0e0 } : { h: 8.2, fwd: 1.5, r: 11, hex: 0xffd8a4 };
  if (kind === Prop.HistoricLamp) return v === 1 ? { h: 3.75, fwd: 0, r: 7.5, hex: 0xffcf90, twin: true } : v === 2 ? { h: 3.75, fwd: 0.55, r: 6.5, hex: 0xffc684 } : { h: 3.7, fwd: 0, r: 6.5, hex: 0xffc684 };
  if (kind === Prop.Kiosk) return { h: 2.35, fwd: 1.25, r: 2.6, hex: 0xffd9a0 };
  if (kind === Prop.FoodCart) return { h: 2.0, fwd: 0.4, r: 2.4, hex: 0xffc684 };
  return null;
}

const STEEL = 0xb4b9bc, GALV = 0x9da3a6, DARK = 0x26292b, RUBBER = 0x1b1c1e, STONE = 0xc4b8a2, CONC = 0xb0aca4, OAK = 0xa87a50, GLASSY = 0x8fb0b8;

export class P extends Mesh {
  constructor(readonly mid: boolean, readonly st: PropStyle, readonly v: number, seed: number) { super([...WHITE_UV]); this.r = rng(seed); }
  readonly r: () => number;
  m(hex: number, rough = 0.6, metal = 0, glow = 0, code: Code = Code.None) { return this.paint(hex).fx(rough, metal, glow, code); }
  metal(hex = STEEL, rough = 0.42) { return this.m(hex, rough, 0.75); }
  /** round segments for the current level */
  s(n: number) { return this.mid ? Math.max(4, Math.round(n * 0.4)) : n; }
  /** picture on a front facing +Z */
  pic(w: number, h: number, x: number, y: number, z: number, a: readonly [number, number, number, number], hex = 0xffffff, glow = 0, rough = 0.5) { this.m(hex, rough, 0, glow).push().move(x, y, z).panel(w, h, a); return this.pop(); }
  post(r0: number, r1: number, h: number, seg = 10) { return this.mid ? this.tube([[0, 0, 0], [0, h, 0]], [r0, r1], this.s(seg), true) : this.lathe([[r0, 0], [r1, h - r1 * 0.4], [r1 * 0.6, h], [0, h]], seg); }
  rod(a: V3, b: V3, r: number, seg = 6) { return this.tube([a, b], r, this.mid ? 3 : seg, !this.mid); }
  /** leaves and blossoms as small bent quads: a real plant for pots and beds */
  plant(x: number, y: number, z: number, rx: number, ry: number, n: number, greens: number[], blooms: number[] = [], size = 0.075) {
    const N = this.mid ? Math.ceil(n / 7) : n, S = this.mid ? size * 2.4 : size;
    if (this.mid || n > 60) this.m(shade(greens[0], 0.62), 0.9).push().move(x, y, z).sphere(rx * 0.8, ry * 0.8, rx * 0.8, this.mid ? 6 : 9, this.mid ? 3 : 5, -0.2, 1).pop();
    for (let i = 0; i < N; i++) {
      const u = this.r(), a = i * 2.39996 + this.r(), e = Math.asin(lerp(-0.1, 1, u)), d: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)], q = lerp(0.82, 1.06, this.r()), p: V3 = [x + d[0] * rx * q, y + d[1] * ry * q, z + d[2] * rx * q], bloom = blooms.length && this.r() < 0.5, hex = bloom ? blooms[Math.floor(this.r() * blooms.length)] : greens[Math.floor(this.r() * greens.length)];
      const t = norm([-d[2] + (this.r() - 0.5), this.r() * 0.7 - 0.1, d[0] + (this.r() - 0.5)]), b = norm([d[1] * t[2] - d[2] * t[1], d[2] * t[0] - d[0] * t[2], d[0] * t[1] - d[1] * t[0]]), w = S * (bloom ? 0.75 : 1) * lerp(0.7, 1.3, this.r());
      this.m(shade(hex, lerp(0.75, 1.15, u)), 0.75); const id = [add(p, t, -w), add(add(p, b, w * 0.55), d, 0.02), add(p, t, w), add(add(p, b, -w * 0.55), d, 0.02)].map((k) => this.vert(k, d)); this.tri(id[0], id[1], id[2]).tri(id[0], id[2], id[3]).tri(id[0], id[2], id[1]).tri(id[0], id[3], id[2]);
    }
    return this;
  }
}

// --------------------------------------------------------------------------------------- lights
export function streetLamp(g: P) {
  const { st, mid } = g, paint = st.lampPole;
  if (g.v === 1) { // post-top lamp for paths and squares: disc roof over a glowing ring
    g.m(st.fam === 'us' ? 0x2b3a35 : 0x34393c, 0.45, 0.5); if (!mid) g.lathe([[0.11, 0], [0.11, 0.05], [0.075, 0.09], [0.065, 0.9], [0.045, 1.0], [0.04, 4.1], [0.06, 4.14], [0.06, 4.24], [0, 4.24]], 12); else g.post(0.06, 0.045, 4.2);
    g.lathe([[0.05, 4.24], [0.17, 4.3], [0.17, 4.33], [0, 4.33]], g.s(16)); g.m(0xfff0d0, 0.4, 0, 3.2).lathe([[0.145, 4.33], [0.13, 4.56], [0, 4.56]], g.s(16)); g.m(0x34393c, 0.45, 0.5).lathe([[0.13, 4.56], [0.34, 4.6], [0.35, 4.62], [0.05, 4.72], [0, 4.72]], g.s(20));
    if (!mid) for (let i = 0; i < 4; i++) { const a = i * TAU / 4; g.rod([Math.cos(a) * 0.155, 4.32, Math.sin(a) * 0.155], [Math.cos(a) * 0.155, 4.58, Math.sin(a) * 0.155], 0.009, 5); } return;
  }
  const us = st.fam === 'us', jp = st.fam === 'jp', H = us ? 8.4 : jp ? 6.0 : 7.7, arm = us ? 2.0 : jp ? 0.8 : 1.25;
  g.m(paint, 0.42, us || jp ? 0.7 : 0.35);
  if (!mid) { g.box(us ? 0.32 : 0.26, 0.025, us ? 0.32 : 0.26, 0.006); for (const x of [-1, 1]) for (const z of [-1, 1]) g.push().move(x * 0.1, 0.02, z * 0.1).cyl(0.014, 0.014, 0.045, 6).pop(); g.lathe([[0.105, 0.02], [0.095, 0.08], [0.088, 1.1], [0.075, 1.2], [0.046, H], [0.03, H + 0.03], [0, H + 0.03]], 14); g.m(shade(paint, 0.8), 0.5, 0.4).push().move(0, 0.75, 0.088).cube(0.1, 0.42, 0.02, 0.006).pop(); g.m(paint, 0.42, 0.5); }
  else g.post(0.09, 0.046, H);
  const y1 = H + (us ? 0.45 : jp ? 0.32 : 0.42), pts = us ? bezier([0, H - 0.35, 0], [0, y1 + 0.02, 0.35], [0, y1, arm], mid ? 3 : 8) : bezier([0, H - 0.05, 0], [0, y1 + 0.06, 0.1], [0, y1, arm], mid ? 3 : 8);
  g.tube(pts, us ? 0.032 : 0.028, g.s(8)); if (us && !mid) g.tube(bezier([0, H - 0.95, 0], [0, H - 0.25, 0.5], [0, y1 - 0.12, arm * 0.62], 6), 0.02, 6);
  // head: flat LED housing with fins, light panel underneath
  g.push().move(0, y1, arm + 0.27).rotX(us ? -0.03 : -0.09); g.m(us ? 0x8f9598 : 0x4b5155, 0.45, 0.5);
  if (us) { if (mid) g.cube(0.26, 0.1, 0.6); else g.push().scale(1, 0.55, 1).lathe([[0, -0.13], [0.1, -0.12], [0.16, -0.02], [0.13, 0.09], [0, 0.13]], 14).pop().push().move(0, 0.01, 0.05).cube(0.25, 0.09, 0.56, 0.035).pop(); }
  else { g.push().rotX(-Math.PI / 2).move(0, 0, -0.035).prism(roundRect(0.27, 0.62, 0.07, mid ? 1 : 3), 0.075, mid ? 0 : 0.018, undefined, true).pop(); if (!mid) for (let i = 0; i < 5; i++) g.push().move(-0.08 + i * 0.04, 0.048, -0.05).cube(0.012, 0.03, 0.26).pop(); }
  g.m(0xfff1d8, 0.35, 0, 4.2).push().move(0, us ? -0.052 : -0.037, 0.04).rotX(Math.PI / 2).panel(us ? 0.17 : 0.19, 0.42).pop(); g.pop();
}
function lantern(g: P, x: number, y: number, z: number, k = 1, hang = false) {
  const n = g.mid ? 4 : 6, iron = g.st.iron; g.push().move(x, y, z).scale(k);
  g.m(iron, 0.5, 0.45).lathe([[0.03, -0.1], [0.1, -0.02], [0.115, 0], [0.1, 0.02], [0, 0.02]], g.mid ? 5 : 10);
  g.m(0xffe2ae, 0.3, 0, 2.6).lathe([[0.095, 0.02], [0.165, 0.4]], n); // glass
  g.m(iron, 0.5, 0.45); if (!g.mid) for (let i = 0; i < n; i++) { const a = (i / n) * TAU; g.bar([Math.cos(a) * 0.1, 0.02, Math.sin(a) * 0.1], [Math.cos(a) * 0.172, 0.4, Math.sin(a) * 0.172], 0.014); }
  g.lathe(g.mid ? [[0.2, 0.4], [0.06, 0.55], [0, 0.66]] : [[0.165, 0.395], [0.2, 0.4], [0.2, 0.42], [0.1, 0.52], [0.07, 0.54], [0.07, 0.58], [0.085, 0.59], [0.03, 0.66], [0.018, 0.7], [0.028, 0.725], [0.01, 0.76], [0, 0.78]], n); if (hang) g.rod([0, 0.7, 0], [0, 0.95, 0], 0.01); g.pop();
}
function historicLamp(g: P) {
  const { mid } = g, iron = g.st.iron, H = 3.15; g.m(iron, 0.5, 0.45);
  if (mid) g.lathe([[0.17, 0], [0.13, 0.5], [0.06, 0.9], [0.045, H], [0, H]], 5);
  else { g.lathe([[0.2, 0], [0.2, 0.1], [0.17, 0.13], [0.15, 0.4], [0.165, 0.44], [0.165, 0.5], [0.12, 0.56], [0.085, 0.85], [0.1, 0.9], [0.1, 0.94], [0.065, 1.0], [0.055, 1.7], [0.07, 1.73], [0.07, 1.78], [0.05, 1.82], [0.042, H - 0.2], [0.065, H - 0.16], [0.065, H - 0.1], [0.04, H - 0.05], [0.05, H], [0, H]], 14); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; g.bar([Math.cos(a) * 0.067, 1.02, Math.sin(a) * 0.067], [Math.cos(a) * 0.054, 1.68, Math.sin(a) * 0.054], 0.016); } }
  if (g.v === 0) { if (!mid) g.rod([-0.28, H - 0.13, 0], [0.28, H - 0.13, 0], 0.014).push().move(-0.29, H - 0.13, 0).sphere(0.025, 0.025, 0.025, 8, 5).pop().push().move(0.29, H - 0.13, 0).sphere(0.025, 0.025, 0.025, 8, 5).pop(); lantern(g, 0, H + 0.12, 0, 1.12); }
  else if (g.v === 1) { // three globes
    for (const s of [-1, 1]) { g.m(iron, 0.5, 0.45).tube(bezier([0, H - 0.25, 0], [s * 0.42, H - 0.42, 0], [s * 0.45, H + 0.1, 0], mid ? 2 : 8), 0.02, g.s(7)); if (!mid) g.tube(arc([s * 0.2, H - 0.12, 0], [1, 0, 0], [0, 1, 0], 0.085, 0, TAU * 0.8, 9), 0.011, 5); g.push().move(s * 0.45, H + 0.08, 0).cyl(0.05, 0.075, 0.05, g.s(10)).pop(); g.m(0xfff0d6, 0.25, 0, 2.4).push().move(s * 0.45, H + 0.27, 0).sphere(0.16, 0.16, 0.16, g.s(16), g.s(10)).pop(); }
    g.m(iron, 0.5, 0.45).push().move(0, H, 0).cyl(0.045, 0.045, 0.34, g.s(8)).move(0, 0.34, 0).cyl(0.05, 0.08, 0.05, g.s(10)).pop(); g.m(0xfff0d6, 0.25, 0, 2.4).push().move(0, H + 0.55, 0).sphere(0.18, 0.18, 0.18, g.s(16), g.s(10)).pop();
  } else { // shepherd's crook with a hanging lantern
    g.tube(bezier([0, H - 0.05, 0], [0, H + 1.05, 0.06], [0, H + 1.02, 0.34], mid ? 3 : 8).concat(bezier([0, H + 1.02, 0.34], [0, H + 1.0, 0.56], [0, H + 0.86, 0.55], mid ? 1 : 4).slice(1)), 0.026, g.s(8)); if (!mid) g.tube(arc([0, H + 0.62, 0.17], [0, 0, 1], [0, 1, 0], 0.13, -0.4, TAU * 0.78, 12), 0.012, 5); lantern(g, 0, H + 0.1, 0.55, 1.0, false);
  }
}
/** signal head looking to +Z, origin = centre of the housing */
function head(g: P, flat: boolean, k = 1, board = false) {
  const { st, mid } = g, b = st.signal.body; g.push().scale(k); if (flat) g.rotZ(Math.PI / 2);
  g.m(b, 0.5).push().move(0, 0, -0.06).cube(0.3, 0.92, 0.2, mid ? 0 : 0.03).pop();
  if (board) { g.m(0x151617, 0.7).push().move(0, 0, -0.03).cube(0.52, 1.16, 0.02).pop(); if (!mid) { g.m(0xf0f0ea, 0.6); for (const s of [-1, 1]) g.push().move(s * 0.245, 0, -0.019).panel(0.03, 1.16).pop().push().move(0, s * 0.565, -0.019).panel(0.46, 0.03).pop(); } }
  ([[0.3, 0xff2a1a, Code.Red], [0, 0xffa814, Code.Amber], [-0.3, 0x22e88a, Code.Green]] as const).forEach(([y, hex, code]) => {
    g.m(0x101112, 0.6).push().move(0, y, 0.042); if (!mid) g.push().rotX(Math.PI / 2).lathe([[0.125, 0], [0.13, 0.015], [0.112, 0.02]], 16).pop(); g.m(hex, 0.25, 0, 3.4, code).push().move(0, 0, 0.012); if (mid) g.panel(0.21, 0.21); else g.push().rotX(Math.PI / 2).lathe([[0.112, 0], [0.09, 0.018], [0.05, 0.028], [0, 0.031]], 16).pop(); g.pop();
    if (!mid) { g.m(b, 0.5); g.push(); if (flat) g.rotZ(-Math.PI / 2); for (const sgn of [1, -1]) { const a = arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 0.128, 0.1, Math.PI - 0.1, 8), n0 = a.map((p) => g.vert(p, [p[0] * 7.8 * sgn, p[1] * 7.8 * sgn, 0])), n1 = a.map((p) => g.vert([p[0], p[1] - 0.012, 0.17 - 0.05 * (1 - p[1] / 0.128)], [p[0] * 7.8 * sgn, p[1] * 7.8 * sgn, 0])); for (let i = 0; i < 8; i++) sgn > 0 ? g.tri(n0[i], n1[i], n1[i + 1]).tri(n0[i], n1[i + 1], n0[i + 1]) : g.tri(n0[i], n1[i + 1], n1[i]).tri(n0[i], n0[i + 1], n1[i + 1]); } g.pop(); }
    g.pop();
  }); g.pop();
}
function trafficLight(g: P) {
  const { st, mid } = g, pole = st.signal.pole, uk = st.fam === 'uk';
  if (st.signal.arm && g.v === 0) { // mast arm over the road
    const L = st.signal.flat ? 3.6 : 5.6, Y = 5.7, q = st.left ? 1 : -1 /* over the driver's side of the road */; g.m(pole, 0.45, 0.6); if (!mid) g.box(0.42, 0.04, 0.42, 0.01).lathe([[0.14, 0.02], [0.125, 1], [0.095, Y + 0.5], [0, Y + 0.55]], 14); else g.post(0.13, 0.095, Y + 0.5);
    g.tube([[0, Y - 0.1, 0], [q * L * 0.5, Y + 0.12, 0], [q * L, Y + 0.16, 0]], [0.085, 0.065, 0.045], g.s(10)); for (const x of st.signal.flat ? [q * (L - 0.5)] : [q * L * 0.52, q * (L - 0.35)]) { g.push().move(x, st.signal.flat ? Y + 0.12 : Y - 0.32, 0.16); head(g, st.signal.flat, 1.05); g.pop(); if (!mid) g.metal(0x5c6164).push().move(x, Y + 0.13, 0.07).cube(0.08, 0.3, 0.08, 0.01).pop(); }
    if (!mid) { g.m(0x9aa0a4, 0.5, 0.5).push().move(0, 1.05, 0.12).cube(0.12, 0.2, 0.06, 0.012).pop(); g.m(st.signal.body, 0.5).push().move(0, 2.7, 0.13); g.pop(); }
    g.push().move(-0.02, 3.1, 0.24); head(g, false, 0.86); g.pop(); return;
  }
  g.m(pole, 0.5, 0.35); if (mid) g.post(0.06, 0.055, 3.6); else g.lathe([[0.1, 0], [0.1, 0.03], [0.064, 0.05], [0.06, 3.55], [0.045, 3.62], [0, 3.64]], 12);
  if (uk && !mid) { g.m(0xf0f0ea, 0.6); g.lathe([[0.066, 1.6], [0.066, 1.95]], 12); }
  g.push().move(0, 2.95, 0.2); head(g, false, 1, uk || st.fam === 'latin'); g.pop(); if (!mid) { g.metal(0x3a3f42).push().move(0, 3.32, 0.07).cube(0.06, 0.04, 0.16, 0.008).pop().push().move(0, 2.58, 0.07).cube(0.06, 0.04, 0.16, 0.008).pop(); g.m(0x2c3134, 0.6).push().move(0, 0.55, -0.075).cube(0.11, 0.5, 0.05, 0.01).pop(); }
  if (st.fam === 'eu' || st.fam === 'mideast') { g.push().move(0, 1.72, 0.12); head(g, false, 0.42); g.pop(); } // eye-level repeater
}
function pedLight(g: P) {
  const { st, mid } = g, us = st.fam === 'us', c = st.fam === 'us' ? 0x2a2c2e : 0x1b1d1f, one = art(Art.Glyphs, us ? 2 : 0), go = art(Art.Glyphs, 1);
  g.m(st.signal.pole, 0.5, 0.35); if (mid) g.post(0.05, 0.05, 2.75); else g.lathe([[0.09, 0], [0.09, 0.03], [0.054, 0.05], [0.05, 2.78], [0.03, 2.82], [0, 2.83]], 12);
  const lens = (y: number, uv: readonly [number, number, number, number], hex: number, code: Code) => { g.m(0x0c0d0e, 0.5).push().move(0, y, 0.158).panel(0.23, 0.23).pop(); g.m(hex, 0.3, 0, 3.2, code).push().move(0, y, 0.162).panel(0.22, 0.22, uv).pop(); if (!mid) { g.m(c, 0.5); g.push().move(0, y + 0.125, 0.22).cube(0.26, 0.012, 0.14).pop(); for (const s of [-1, 1]) g.push().move(s * 0.127, y + 0.03, 0.2).cube(0.01, 0.19, 0.1).pop(); } };
  if (us) { g.m(c, 0.5).push().move(0, 2.45, 0.1).cube(0.4, 0.36, 0.11, mid ? 0 : 0.02).pop(); g.m(0x0c0d0e, 0.5).push().move(0, 2.45, 0.157).panel(0.34, 0.3).pop(); g.m(0xff6a20, 0.3, 0, 3.2, Code.PedRed).push().move(-0.075, 2.45, 0.16).panel(0.16, 0.24, one).pop(); g.m(0xf4f8ff, 0.3, 0, 3, Code.PedGreen).push().move(0.08, 2.45, 0.16).panel(0.17, 0.25, go).pop(); }
  else { g.m(c, 0.5).push().move(0, 2.42, 0.095).cube(0.28, 0.58, 0.12, mid ? 0 : 0.025).pop(); lens(2.55, one, 0xff2f20, Code.PedRed); lens(2.28, go, 0x28f090, Code.PedGreen); }
  if (!mid) { g.m(us ? 0x9aa0a4 : st.fam === 'uk' ? 0x2a2c2e : 0xe8b51e, 0.5).push().move(0, 1.08, 0.075).cube(0.1, 0.17, 0.07, 0.018).pop(); g.m(0x2a2d30, 0.4).push().move(0, 1.06, 0.11).rotX(Math.PI / 2).cyl(0.026, 0.024, 0.012, 12).pop(); g.m(0xff3a20, 0.4, 0, 1.6).push().move(0, 1.13, 0.1115).panel(0.03, 0.012).pop(); }
}

// --------------------------------------------------------------------------------------- seats, bins, posts
export function slat(g: P, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, hex = OAK) { g.m(shade(hex, lerp(0.86, 1.1, g.r())), 0.72); const u = art(Art.Wood); g.push().move(x, y, z).rotX(rx); if (g.mid) g.cube(w, h, d); else { g.cube(w, h, d, 0.006); g.push().move(0, h / 2 + 0.0006, 0).rotX(-Math.PI / 2).panel(w - 0.012, d - 0.012, [u[0], u[1] + g.r() * 0.15, u[2], u[1] + 0.15 + g.r() * 0.05]).pop(); } g.pop(); }
function bench(g: P) {
  const { mid } = g, L = 1.8;
  if (g.v === 0) { // timber slats on cast iron sides
    const iron = g.st.iron; for (const x of [-0.78, 0.78]) { g.m(iron, 0.5, 0.4); g.push().move(x, 0, 0); if (mid) { g.cube(0.05, 0.05, 0.5); g.bar([0, 0, 0.2], [0, 0.42, 0.2], 0.05).bar([0, 0, -0.22], [0, 0.85, -0.3], 0.05); } else {
      g.tube(bezier([0, 0, 0.27], [0, 0.22, 0.12], [0, 0.4, 0.24], 7), 0.021, 7).tube(bezier([0, 0, -0.3], [0, 0.25, -0.12], [0, 0.42, -0.2], 7), 0.021, 7).tube([[0, 0.4, 0.26], [0, 0.415, 0], [0, 0.4, -0.2], [0, 0.6, -0.26], [0, 0.86, -0.345]], 0.02, 7).tube(bezier([0, 0.62, -0.26], [0, 0.72, 0.05], [0, 0.6, 0.2], 7).concat(bezier([0, 0.6, 0.2], [0, 0.55, 0.27], [0, 0.42, 0.24], 5).slice(1)), 0.018, 7).tube(arc([0, 0.22, 0], [0, 0, 1], [0, 1, 0], 0.09, 0, TAU * 0.85, 12), 0.013, 6); for (const z of [0.27, -0.3]) g.push().move(0, 0, z).cyl(0.045, 0.035, 0.02, 10).pop(); } g.pop(); }
    if (mid) { slat(g, L, 0.03, 0.44, 0, 0.44, 0.02); slat(g, L, 0.36, 0.025, 0, 0.7, -0.28, -0.27); return; }
    for (let i = 0; i < 6; i++) slat(g, L, 0.028, 0.062, 0, 0.445 - Math.abs(i - 2.5) * 0.002, 0.215 - i * 0.076); for (let i = 0; i < 5; i++) slat(g, L, 0.062, 0.026, 0, 0.53 + i * 0.077, -0.235 - i * 0.0245, -0.3);
  } else if (g.v === 1) { // backless stone block with a timber top
    g.m(CONC, 0.88); for (const x of [-0.62, 0.62]) g.push().move(x, 0, 0).box(0.34, 0.39, 0.44, mid ? 0 : 0.02).pop(); if (mid) slat(g, 1.9, 0.05, 0.5, 0, 0.415, 0); else for (let i = 0; i < 4; i++) slat(g, 1.9, 0.045, 0.118, 0, 0.4125, 0.186 - i * 0.124);
  } else { // powder coated steel with timber, armrest in the middle
    const c = 0x3a4145; g.m(c, 0.45, 0.5); for (const x of [-0.7, 0.7]) g.push().move(x, 0, 0).bar([0, 0, 0.16], [0, 0.42, 0.2], 0.05, 0.012).bar([0, 0, -0.2], [0, 0.84, -0.33], 0.05, 0.014).bar([0, 0.42, 0.22], [0, 0.42, -0.24], 0.05, 0.012).pop(); if (!mid) for (const x of [-0.86, 0, 0.86]) g.tube([[x, 0.42, 0.18], [x, 0.63, 0.2], [x, 0.645, 0.14], [x, 0.645, -0.2]], 0.014, 7);
    if (mid) { slat(g, L, 0.035, 0.44, 0, 0.44, 0, 0, 0x9c6b42); slat(g, L, 0.3, 0.03, 0, 0.7, -0.27, -0.27, 0x9c6b42); } else { for (let i = 0; i < 4; i++) slat(g, L, 0.032, 0.1, 0, 0.445, 0.175 - i * 0.11, 0, 0x9c6b42); for (let i = 0; i < 3; i++) slat(g, L, 0.095, 0.028, 0, 0.56 + i * 0.112, -0.245 - i * 0.034, -0.29, 0x9c6b42); }
  }
}
export function bin(g: P) {
  const { mid, st } = g, c = [0x2f3a3a, 0x3f4649, 0x2b4a3f][g.v];
  if (st.fam === 'us' && g.v !== 1) { // open wire basket
    g.m(0x2f4a3a, 0.5, 0.4); const R = 0.27, H = 0.86; if (mid) g.lathe([[R * 0.86, 0], [R, H], [R - 0.03, H], [R * 0.7, H * 0.5], [0, H * 0.5]], 8); else { for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU; g.bar([Math.cos(a) * R * 0.86, 0.03, Math.sin(a) * R * 0.86], [Math.cos(a) * R, H, Math.sin(a) * R], 0.018, 0.006); } for (const [y, r] of [[0.03, R * 0.86], [0.42, R * 0.93], [H, R]] as const) g.tube(arc([0, y, 0], [1, 0, 0], [0, 0, 1], r, 0, TAU, 20).slice(0, -1), 0.013, 6, false, true); g.m(0x20262a, 0.7).lathe([[0, 0.05], [R * 0.8, 0.05], [R * 0.92, H - 0.02], [R * 0.85, H - 0.02], [R * 0.7, 0.4], [0, 0.4]], 14); } return; }
  if (g.v === 0) { g.m(c, 0.5, 0.35); if (mid) g.lathe([[0.23, 0.05], [0.24, 0.85], [0.26, 0.98], [0.1, 1.08], [0, 1.09]], 8); else { g.lathe([[0.16, 0], [0.16, 0.05], [0.235, 0.06], [0.24, 0.78], [0.25, 0.8], [0.25, 0.83], [0.2, 0.83]], 20); for (let i = 0; i < 20; i++) { const a = (i / 20) * TAU; g.push().rotY(a).move(0, 0.42, 0.242).cube(0.045, 0.64, 0.012, 0.004).pop(); } g.m(0x0e1011, 0.9).lathe([[0, 0.84], [0.2, 0.84]], 16); g.m(c, 0.5, 0.35); for (let i = 0; i < 4; i++) { const a = (i + 0.5) * TAU / 4; g.bar([Math.cos(a) * 0.22, 0.82, Math.sin(a) * 0.22], [Math.cos(a) * 0.22, 1.0, Math.sin(a) * 0.22], 0.026); } g.lathe([[0.25, 0.99], [0.265, 1.0], [0.265, 1.02], [0.12, 1.09], [0, 1.1]], 20); } }
  else if (g.v === 1) { g.m(c, 0.5, 0.3).box(0.46, 1.05, 0.4, mid ? 0 : 0.03); g.m(0x0f1112, 0.9); for (const s of [1, -1]) g.push().rotY(s > 0 ? 0 : Math.PI).move(0, 0.86, 0.2012).panel(0.32, 0.13).pop(); if (!mid) { g.m(0x1f9e9a, 0.5).push().move(0, 0.71, 0.201).panel(0.36, 0.035).pop(); g.metal(0x8f9598).push().move(0, 0.95, 0.205).cube(0.34, 0.02, 0.02, 0.004).pop(); g.m(shade(c, 0.8), 0.5, 0.3).push().move(0, 1.05, 0).box(0.5, 0.035, 0.44, 0.012).pop(); g.m(0x8f9598, 0.4, 0.7).push().move(0.17, 0.5, 0.203).rotX(Math.PI / 2).cyl(0.014, 0.014, 0.012, 8).pop(); } }
  else { // light bag ring on a post
    g.m(c, 0.5, 0.4); g.push().move(0, 0, -0.24).post(0.035, 0.035, 1.12, 10).pop(); g.m(0xb8d2c8, 0.35).lathe([[0, 0.16], [0.17, 0.18], [0.215, 0.5], [0.205, 0.86]], g.s(16)); g.m(0x2a6a58, 0.4).push().move(0, 0, 0).lathe([[0.215, 0.84], [0.235, 0.86], [0.225, 0.89], [0.2, 0.88]], g.s(18)).pop(); g.m(c, 0.5, 0.4).push().move(0, 1.0, 0).lathe([[0.25, 0], [0.25, 0.02], [0, 0.07]], g.s(18)).pop(); if (!mid) g.bar([0, 0.87, -0.24], [0, 0.87, -0.2], 0.05, 0.03).bar([0, 1.03, -0.24], [0, 1.03, -0.1], 0.05, 0.02);
  }
}
function bollard(g: P) {
  const { mid } = g; if (g.v === 0) { g.m(0x3b4246, 0.45, 0.4).lathe([[0.075, 0], [0.075, 0.02], [0.05, 0.03], [0.05, 0.87], [0.035, 0.9], [0, 0.905]], g.s(14)); g.m(0xf0efe8, 0.4, 0, 0).lathe([[0.0515, 0.74], [0.0515, 0.8]], g.s(14)); }
  else if (g.v === 1) { g.m(g.st.iron, 0.5, 0.4); if (mid) g.lathe([[0.1, 0], [0.065, 0.2], [0.06, 0.8], [0.08, 0.95], [0, 1.02]], 6); else g.lathe([[0.12, 0], [0.12, 0.06], [0.09, 0.09], [0.075, 0.24], [0.085, 0.27], [0.085, 0.3], [0.068, 0.33], [0.058, 0.74], [0.08, 0.77], [0.08, 0.81], [0.05, 0.84], [0.05, 0.86], [0.075, 0.9], [0.08, 0.94], [0.06, 0.99], [0.025, 1.02], [0, 1.025]], 14); }
  else if (g.v === 2) g.m(CONC, 0.9).lathe([[0.2, 0], [0.21, 0.04], [0.19, 0.3], [0.13, 0.42], [0.06, 0.47], [0, 0.48]], g.s(18));
  else { g.m(0x6a3a2c, 0.6, 0.2).lathe([[0.07, 0], [0.055, 0.9], [0.075, 0.93], [0.08, 0.98], [0.05, 1.03], [0, 1.04]], g.s(14)); if (!mid) for (const y of [0.3, 0.84]) g.lathe([[0.066, y - 0.012], [0.074, y], [0.064, y + 0.012]], 14); g.m(0xf0efe8, 0.5).lathe([[0.0605, 0.7], [0.0595, 0.78]], g.s(14)); }
}
function hydrant(g: P) {
  const { mid, st } = g, c = st.hydrant, k = st.hydrantKind;
  if (k === 2) { g.m(0xc9c5bb, 0.9).push().box(0.22, 0.72, 0.1, mid ? 0 : 0.012).pop(); g.m(0xf2c51e, 0.5).push().move(0, 0.52, 0.056).cube(0.2, 0.25, 0.008, 0.002).pop(); g.m(0x161616, 0.6); if (!mid) { for (const x of [-0.045, 0.045]) g.push().move(x, 0.55, 0.0606).panel(0.022, 0.13).pop(); g.push().move(0, 0.55, 0.0606).panel(0.08, 0.02).pop().push().move(0, 0.44, 0.0606).panel(0.1, 0.018).pop(); } return; }
  if (k === 0) { g.m(c, 0.5, 0.1); if (mid) g.lathe([[0.16, 0], [0.12, 0.1], [0.11, 0.5], [0.13, 0.55], [0, 0.78]], 7); else { g.lathe([[0.17, 0], [0.17, 0.045], [0.12, 0.05], [0.12, 0.12], [0.15, 0.125], [0.15, 0.16], [0.112, 0.165], [0.105, 0.48], [0.14, 0.49], [0.14, 0.53], [0.12, 0.535], [0.1, 0.63], [0.05, 0.69], [0.03, 0.7], [0.03, 0.74], [0, 0.745]], 16); for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; g.push().move(Math.cos(a) * 0.145, 0.04, Math.sin(a) * 0.145).cyl(0.012, 0.012, 0.025, 6).pop(); } } g.m(shade(c, 0.92), 0.5); for (const [a, r] of [[0, 0.062], [Math.PI / 2, 0.045], [-Math.PI / 2, 0.045]] as const) { g.push().rotY(a).move(0, 0.38, 0.09).rotX(Math.PI / 2).lathe([[r, 0], [r, 0.06], [r * 1.25, 0.062], [r * 1.25, 0.1], [r * 0.4, 0.11], [r * 0.4, 0.135], [0, 0.135]], g.s(10)).pop(); } }
  else { g.m(c, 0.45, 0.1); if (mid) g.lathe([[0.11, 0], [0.1, 0.8], [0.12, 0.95], [0, 1.0]], 7); else { g.lathe([[0.14, 0], [0.14, 0.03], [0.1, 0.05], [0.095, 0.62], [0.12, 0.64], [0.125, 0.86], [0.1, 0.94], [0.04, 0.97], [0, 0.975]], 18); g.m(0xe9e7df, 0.5).lathe([[0.0985, 0.28], [0.0982, 0.36]], 18); g.metal(0x8f9598).push().move(0, 0.97, 0).cyl(0.022, 0.018, 0.04, 5).pop(); } g.m(shade(c, 0.85), 0.5); for (const a of [-0.8, 0.8]) g.push().rotY(a).move(0, 0.48, 0.08).rotX(Math.PI / 2).lathe([[0.045, 0], [0.045, 0.05], [0.058, 0.052], [0.058, 0.09], [0, 0.092]], g.s(10)).pop(); }
}
function postBox(g: P) {
  const { mid, st } = g, c = st.post, slot = (y: number, z: number, w = 0.24) => { g.m(0x121314, 0.8).push().move(0, y, z).panel(w, 0.035).pop(); if (!mid) g.metal(shade(c, 1.12), 0.4).push().move(0, y + 0.03, z + 0.012).cube(w + 0.04, 0.012, 0.035, 0.004).pop(); };
  if (st.postKind === 0) { g.m(0x1b1c1e, 0.5).lathe([[0.25, 0], [0.25, 0.1], [0.23, 0.12]], g.s(22)); g.m(c, 0.35).lathe(mid ? [[0.22, 0.1], [0.22, 1.42], [0.26, 1.46], [0.24, 1.55], [0, 1.62]] : [[0.23, 0.12], [0.22, 0.14], [0.22, 1.38], [0.235, 1.4], [0.235, 1.43], [0.265, 1.45], [0.265, 1.5], [0.22, 1.56], [0.1, 1.61], [0, 1.62]], g.s(24)); g.push().move(0, 1.26, 0.2).cube(0.28, 0.1, 0.06, mid ? 0 : 0.02).pop(); slot(1.265, 0.2305, 0.22); g.pic(0.15, 0.17, 0, 1.06, 0.2235, art(Art.Timetable)); if (!mid) g.m(shade(c, 0.86), 0.4).push().move(0, 0.62, 0.21).cube(0.24, 0.62, 0.03, 0.012).pop(); return; }
  if (st.postKind === 1) { g.m(c, 0.35); for (const x of [-0.2, 0.2]) for (const z of [-0.18, 0.18]) g.push().move(x, 0, z).box(0.05, 0.22, 0.05).pop(); const n = mid ? 4 : 10, o: [number, number][] = [[-0.27, 0.2], [0.27, 0.2], ...Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI; return [Math.cos(a) * 0.27, 0.95 + Math.sin(a) * 0.27] as [number, number]; })]; g.push().rotY(Math.PI / 2).move(0, 0, -0.26).prism(o, 0.52, mid ? 0 : 0.012, undefined, false).pop(); g.m(shade(c, 0.8), 0.4).push().move(0, 1.0, 0.262).cube(0.4, 0.13, 0.03, mid ? 0 : 0.01).pop(); slot(1.0, 0.279, 0.32); if (!mid) g.m(0xf0efe8, 0.5).push().move(0, 0.62, 0.262).panel(0.3, 0.05).pop(); return; }
  g.m(0x4a5054, 0.5, 0.4).post(0.045, 0.045, 0.62); g.m(0x4a5054, 0.5, 0.4).box(0.26, 0.02, 0.26); g.m(c, 0.35).push().move(0, 0.6, 0).box(0.46, 0.72, 0.34, mid ? 0 : 0.03).pop(); if (!mid) g.push().move(0, 1.32, 0.01).box(0.5, 0.035, 0.4, 0.014).pop(); slot(1.16, 0.1705, 0.32); g.pic(0.2, 0.2, 0, 0.93, 0.1712, art(Art.Timetable)); if (!mid) { g.m(shade(c, 0.88), 0.4).push().move(0, 0.75, 0.168).cube(0.38, 0.1, 0.01, 0.003).pop(); g.metal(0x8f9598).push().move(0.17, 0.75, 0.175).rotX(Math.PI / 2).cyl(0.014, 0.014, 0.01, 8).pop(); }
}
function bikeRack(g: P) {
  const { mid } = g, n = 4; g.metal(GALV, 0.38); for (let i = 0; i < n; i++) { const x = (i - 1.5) * 0.85; g.tube(mid ? [[x, 0, -0.38], [x, 0.78, -0.36], [x, 0.78, 0.36], [x, 0, 0.38]] : [[x, 0, -0.38], [x, 0.6, -0.38], ...arc([x, 0.66, -0.26], [0, 0, 1], [0, 1, 0], 0.12, Math.PI, Math.PI / 2, 4), ...arc([x, 0.66, 0.26], [0, 0, 1], [0, 1, 0], 0.12, Math.PI / 2, 0, 4), [x, 0.6, 0.38], [x, 0, 0.38]], 0.024, g.s(8)); if (!mid) for (const z of [-0.38, 0.38]) g.push().move(x, 0, z).cyl(0.05, 0.05, 0.012, 10).pop(); }
  const cols = [0x1f9e9a, 0xd8452e, 0x2a2d30, 0x1f4e9e, 0xe9e4da, 0x5b7d3a]; for (let i = 0; i < n; i++) if ([[0, 2], [0, 1, 3], [1]][g.v].includes(i)) { g.push().move((i - 1.5) * 0.85 + 0.09, 0, g.r() * 0.1 - 0.05).rotY(g.r() < 0.5 ? 0 : Math.PI).rotZ(0.05); bike(g, cols[Math.floor(g.r() * 6)]); g.pop(); }
}
/** city bike standing along Z, front wheel at +Z */
export function bike(g: Mesh & { mid: boolean }, hex: number) {
  const { mid } = g, m = (h: number, r = 0.5, k = 0) => g.paint(h).fx(r, k, 0, 0), w = 0.335, wheel = (z: number) => { m(RUBBER, 0.8); g.tube(arc([0, w, z], [0, 0, 1], [0, 1, 0], w - 0.018, 0, TAU, mid ? 8 : 20).slice(0, -1), 0.018, mid ? 3 : 6, false, true); if (mid) return; m(0xc2c7ca, 0.35, 0.7); g.tube(arc([0, w, z], [0, 0, 1], [0, 1, 0], w - 0.042, 0, TAU, 20).slice(0, -1), 0.008, 4, false, true); for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI; g.tube([[0, w + Math.sin(a) * 0.29, z + Math.cos(a) * 0.29], [0, w - Math.sin(a) * 0.29, z - Math.cos(a) * 0.29]], 0.0018, 3, false); } g.tube([[-0.05, w, z], [0.05, w, z]], 0.018, 6); };
  wheel(0.52); wheel(-0.52); const bb: V3 = [0, 0.29, -0.09], seat: V3 = [0, 0.8, -0.26], hd: V3 = [0, 0.84, 0.36], ht: V3 = [0, 0.72, 0.4], R = mid ? 3 : 7; m(hex, 0.35, 0.2);
  g.tube([bb, seat], 0.016, R).tube([mix(bb, seat, 0.86), hd], 0.016, R).tube([bb, ht], 0.018, R).tube([[0, 0.9, 0.34], ht], 0.02, R).tube([ht, [0, 0.55, 0.46], [0, w, 0.52]], 0.014, R); for (const s of mid ? [0] : [-1, 1]) g.tube([bb, [s * 0.05, w, -0.52]], 0.01, mid ? 3 : 5).tube([mix(bb, seat, 0.84), [s * 0.05, w, -0.52]], 0.009, mid ? 3 : 5);
  if (!mid) { g.tube(arc([0, w, -0.52], [0, 0, 1], [0, 1, 0], w + 0.03, 0.5, 2.6, 9), 0.014, 4); g.tube(arc([0, w, 0.52], [0, 0, 1], [0, 1, 0], w + 0.03, 0.9, 2.7, 8), 0.014, 4); }
  m(0xb9bec1, 0.35, 0.7); g.tube([seat, [0, 0.93, -0.3]], 0.012, R).tube([[0, 0.9, 0.34], [0, 1.02, 0.31]], 0.012, R).tube([[-0.29, 1.02, 0.14], [-0.2, 1.05, 0.28], [0, 1.02, 0.31], [0.2, 1.05, 0.28], [0.29, 1.02, 0.14]], 0.011, R);
  m(0x2a2320, 0.7); g.push().move(0, 0.95, -0.31).scale(1, 0.4, 1.5).sphere(0.085, 0.085, 0.085, mid ? 5 : 10, mid ? 3 : 6).pop(); if (!mid) { for (const s of [-1, 1]) g.tube([[s * 0.29, 1.02, 0.14], [s * 0.292, 1.014, 0.05]], 0.016, 6).tube([[0, 0.29, -0.09], [s * 0.07, 0.29, -0.09], [s * 0.075, 0.29 + s * 0.12, -0.02], [s * 0.15, 0.29 + s * 0.12, -0.02]], 0.01, 5); m(0x5a5f62, 0.4, 0.7); g.push().move(0.03, 0.29, -0.09).rotZ(Math.PI / 2).cyl(0.085, 0.085, 0.008, 16).pop(); m(0xff3020, 0.4); g.push().move(0, 0.66, -0.83).cube(0.05, 0.03, 0.02).pop(); }
}

// --------------------------------------------------------------------------------------- service points
function atm(g: P) {
  const { mid } = g; g.m(0x3a4145, 0.4, 0.4).box(0.92, 2.15, 0.62, mid ? 0 : 0.035); g.pic(0.8, 0.8 * 1.0, 0, 1.32, 0.315, art(Art.Atm), 0xffffff, 0.5); g.m(0x1f4e9e, 0.4, 0, 0.9).push().move(0, 2.15, 0.04).box(0.92, 0.2, 0.74, mid ? 0 : 0.03).pop(); g.pic(0.36, 0.17, 0, 2.25, 0.4125, [art(Art.Atm)[0] + 0.05, art(Art.Atm)[3] - 0.047, art(Art.Atm)[2] - 0.05, art(Art.Atm)[3] - 0.006], 0xffffff, 1.4);
  if (mid) return; g.m(0x2c3135, 0.5).push().move(0, 0.88, 0.37).rotX(0.12).cube(0.82, 0.03, 0.16, 0.01).pop(); for (const s of [-1, 1]) g.push().move(s * 0.44, 1.35, 0.36).cube(0.025, 0.8, 0.13, 0.008).pop(); g.m(0x9aa0a4, 0.4, 0.6).push().move(0, 0.05, 0.315).cube(0.9, 0.1, 0.01).pop();
}
export function ticketMachine(g: P) {
  const { mid } = g; g.m(0x2c3338, 0.5, 0.3).box(0.74, 0.12, 0.46, 0); g.m(0xc9ced1, 0.4, 0.5).push().move(0, 0.1, 0).box(0.76, 1.68, 0.48, mid ? 0 : 0.03).pop(); g.pic(0.68, 0.9, 0, 1.24, 0.2435, art(Art.Ticket), 0xffffff, 0.55); g.m(0x1f4e9e, 0.45).push().move(0, 0.48, 0.242).panel(0.68, 0.5).pop();
  if (mid) return; g.m(0x101417, 0.6).push().move(0, 0.55, 0.25).cube(0.3, 0.16, 0.03, 0.01).pop(); g.m(0xc9ced1, 0.4, 0.5).push().move(0, 1.78, 0.06).box(0.8, 0.05, 0.66, 0.02).pop(); g.m(0xfff0d8, 0.4, 0, 2.2).push().move(0, 1.779, 0.32).rotX(Math.PI / 2).panel(0.6, 0.05).pop(); g.m(0xf2b91d, 0.4).push().move(0.24, 1.0, 0.25).cube(0.12, 0.14, 0.03, 0.012).pop();
}
function totem(g: P) {
  const { mid } = g, blue = g.v ? 0x34393c : 0x1f4e9e, H = 2.25; g.m(0x2c3135, 0.5, 0.3).box(0.86, 0.05, 0.26, mid ? 0 : 0.01); g.m(blue, 0.4, 0.25).push().move(0, 0.05, 0).box(0.78, H, 0.13, mid ? 0 : 0.018).pop();
  for (const s of [0, Math.PI]) { g.push().rotY(s); g.pic(0.66, 1.05, 0, 1.28, 0.0665, art(s ? Art.MapB : Art.MapA), 0xffffff, 0.45, 0.2); g.m(0xffffff, 0.4, 0, 1.2).push().move(-0.22, 2.03, 0.0665).panel(0.2, 0.2, art(Art.Glyphs, 3)).pop(); if (!mid) { g.m(0xf0f0ea, 0.5); for (let i = 0; i < 3; i++) g.push().move(0.09 - i * 0.03, 2.09 - i * 0.055, 0.0665).panel(0.34 - i * 0.06, 0.022).pop(); g.m(0x20262a, 0.4, 0.5); g.push().move(0, 1.82, 0.07).cube(0.7, 0.02, 0.014).pop().push().move(0, 0.745, 0.07).cube(0.7, 0.02, 0.014).pop(); g.m(0xf0f0ea, 0.5); for (let i = 0; i < 4; i++) { g.push().move(-0.12, 0.6 - i * 0.1, 0.0665).panel(0.36, 0.028).pop(); g.push().move(0.24, 0.6 - i * 0.1, 0.0665).panel(0.05, 0.05, art(Art.SignsA, 3)).pop(); } } g.pop(); }
}
function kiosk(g: P) {
  const { mid } = g, body = g.v ? 0xe9e4da : g.st.iron;
  if (g.v === 0) { // six-sided pavilion with a small dome
    const R = 1.32; g.m(shade(body, 0.8), 0.6).lathe([[R + 0.06, 0], [R + 0.06, 0.12], [R, 0.14]], 6); g.m(body, 0.5, 0.2).lathe([[R, 0.12], [R, 0.95]], 6).lathe([[R, 2.25], [R, 2.5]], 6);
    for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; g.m(body, 0.5, 0.2).push().rotY(a).move(R, 0.12, 0).box(0.1, 2.4, 0.1, mid ? 0 : 0.012).pop(); g.push().rotY(a + TAU / 12 + Math.PI / 2 + TAU / 6 * 0).move(0, 0, R * 0.866); const front = i === 4; g.pic(1.18, 1.28, 0, 1.6, -0.02, art(front ? Art.Goods : i & 1 ? Art.Covers : i === 0 ? Art.PosterA : Art.PosterB), 0xffffff, 0.55); if (!mid) { g.m(shade(body, 1.25), 0.5, 0.2).push().move(0, 0.54, 0.005).cube(1.02, 0.6, 0.03, 0.012).pop(); g.m(body, 0.5, 0.2).push().move(0, 0.96, 0.06).cube(1.24, 0.05, 0.22, 0.012).pop(); } g.pop(); }
    g.m(body, 0.5, 0.25).lathe(mid ? [[1.75, 2.42], [1.75, 2.5], [1.0, 2.75], [0.55, 3.2], [0, 3.55]] : [[1.3, 2.38], [1.75, 2.42], [1.78, 2.46], [1.78, 2.5], [1.2, 2.66], [1.12, 2.7], [1.1, 2.76], [1.02, 2.95], [0.82, 3.15], [0.5, 3.3], [0.2, 3.37], [0.12, 3.4], [0.1, 3.5], [0.13, 3.54], [0.05, 3.62], [0.02, 3.78], [0, 3.8]], mid ? 6 : 24); if (!mid) { g.m(0xe0b45a, 0.35, 0.5); for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; g.push().rotY(a).move(1.79, 2.4, 0).cube(0.02, 0.09, 0.06, 0.004).pop(); } }
    return;
  }
  const W = 2.6, D = 1.9, H = 2.5; g.m(0x6b7074, 0.6).box(W + 0.06, 0.1, D + 0.06); g.m(body, 0.5).push().move(0, 0.1, 0); for (const x of [-1, 1]) g.push().move(x * (W / 2 - 0.05), 0, 0).box(0.1, H, D, mid ? 0 : 0.012).pop(); g.push().move(0, 0, -D / 2 + 0.05).box(W, H, 0.1).pop().push().move(0, 0, D / 2 - 0.06).box(W, 0.95, 0.12, mid ? 0 : 0.012).pop(); g.pop(); g.m(0x2f3437, 0.5, 0.3).push().move(0, H + 0.1, 0.1).box(W + 0.3, 0.16, D + 0.5, mid ? 0 : 0.03).pop();
  g.pic(W - 0.2, 1.4, 0, 1.75, D / 2 - 0.6, art(Art.Goods), 0xffffff, 0.8); g.m(0x9aa0a4, 0.4, 0.5).push().move(0, 1.05, D / 2 + 0.08).cube(W, 0.05, 0.36, mid ? 0 : 0.012).pop(); g.pic(W - 0.5, 0.75, 0, 0.6, D / 2 + 0.0015, art(Art.Covers)); for (const s of [-1, 1]) g.push().rotY((s * Math.PI) / 2).pic(1.3, 1.5, 0, 1.5, W / 2 + 0.002, art(s > 0 ? Art.PosterA : Art.PosterB), 0xffffff, 0.3).pop();
  // striped awning
  const n = mid ? 4 : 12; for (let i = 0; i < n; i++) { const x0 = -W / 2 + (i / n) * W, x1 = x0 + W / n; g.m(i & 1 ? 0xf4f1e8 : 0xffffff, 0.85, 0, 0, i & 1 ? Code.None : Code.Tint); const a: V3[] = [[x0, 2.18, D / 2 + 1.05], [x1, 2.18, D / 2 + 1.05], [x1, 2.52, D / 2 + 0.02], [x0, 2.52, D / 2 + 0.02]]; g.face(a).face([...a].reverse().map((p) => [p[0], p[1] - 0.012, p[2]] as V3)); g.face([[x0, 2.0, D / 2 + 1.05], [x1, 2.0, D / 2 + 1.05], [x1, 2.18, D / 2 + 1.05], [x0, 2.18, D / 2 + 1.05]]).face([[x1, 2.0, D / 2 + 1.045], [x0, 2.0, D / 2 + 1.045], [x0, 2.18, D / 2 + 1.045], [x1, 2.18, D / 2 + 1.045]]); } if (!mid) for (const s of [-1, 1]) g.metal(STEEL).rod([s * (W / 2 - 0.02), 2.18, D / 2 + 1.0], [s * (W / 2 - 0.02), 1.9, D / 2 + 0.02], 0.012);
}
function foodCart(g: P) {
  const { mid, st } = g, k = st.cart;
  const wheel = (x: number, z: number, r: number, wood = false) => { g.m(wood ? 0x7a5138 : RUBBER, 0.7).push().move(x, r, z).rotZ(Math.PI / 2); if (mid) g.move(0, -0.02, 0).cyl(r, r, 0.04, 8); else { g.tube(arc([0, 0, 0], [1, 0, 0], [0, 0, 1], r - 0.02, 0, TAU, 20).slice(0, -1), 0.02, 6, false, true); g.m(wood ? 0x8a5f40 : 0xb9bec1, 0.5, wood ? 0 : 0.6); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI; g.bar([Math.cos(a) * r * 0.92, 0, Math.sin(a) * r * 0.92], [-Math.cos(a) * r * 0.92, 0, -Math.sin(a) * r * 0.92], wood ? 0.03 : 0.012); } g.move(0, -0.04, 0).cyl(0.045, 0.045, 0.08, 10); } g.pop(); };
  const canopy = (w: number, d: number, y: number, h: number, a: number, b: number, codeA: Code) => { const n = mid ? 4 : 8; for (let i = 0; i < n; i++) for (const s of [1, -1]) { const x0 = -w / 2 + (i / n) * w, x1 = x0 + w / n; g.m(i & 1 ? b : a, 0.85, 0, 0, i & 1 ? Code.None : codeA); const q: V3[] = s > 0 ? [[x0, y, d / 2], [x1, y, d / 2], [x1, y + h, 0], [x0, y + h, 0]] : [[x1, y, -d / 2], [x0, y, -d / 2], [x0, y + h, 0], [x1, y + h, 0]]; g.face(q).face([...q].reverse().map((p) => [p[0], p[1] - 0.012, p[2]] as V3)); const z = (s * d) / 2, v: V3[] = [[x0, y - 0.14, z], [x1, y - 0.14, z], [x1, y, z], [x0, y, z]]; if (s < 0) v.reverse(); g.face(v).face([...v].reverse()); } for (const s of [-1, 1]) { g.m(b, 0.85); const t: V3[] = [[(s * w) / 2, y, d / 2], [(s * w) / 2, y, -d / 2], [(s * w) / 2, y + h, 0]]; if (s < 0) t.reverse(); g.face(t).face([...t].reverse()); } };
  if (k === 0) { // glass box cart with rings and corn: red and white, brass rim
    g.m(0xc8302a, 0.45).push().move(0, 0.42, 0).box(1.5, 0.52, 0.72, mid ? 0 : 0.02).pop(); wheel(-0.79, -0.05, 0.33); wheel(0.79, -0.05, 0.33); g.m(0xd8b05a, 0.3, 0.7).push().move(0, 0.93, 0).box(1.56, 0.035, 0.78, mid ? 0 : 0.01).pop(); g.pic(1.3, 0.3, 0, 0.7, 0.3625, art(Art.PosterB), 0xf4e6cc); g.push().move(0, 1.12, 0.02).rotX(-Math.PI / 2 + 0.3).m(0xffffff, 0.8, 0, 0.7).panel(1.36, 0.6, art(Art.Food)).pop();
    g.metal(0xd8b05a, 0.3); for (const x of [-0.74, 0.74]) for (const z of [-0.36, 0.36]) g.rod([x, 0.95, z], [x, 2.05, z], 0.014); if (!mid) { for (const y of [1.45]) for (const z of [-0.36, 0.36]) g.rod([-0.74, y, z], [0.74, y, z], 0.01); g.m(0xc07a34, 0.8); for (let i = 0; i < 9; i++) g.push().move(-0.5 + (i % 5) * 0.24, 1.32 + Math.floor(i / 5) * 0.05, -0.12 + Math.floor(i / 5) * 0.1).rotX(0.35 + g.r() * 0.3).tube(arc([0, 0, 0], [1, 0, 0], [0, 0, 1], 0.075, 0, TAU, 12).slice(0, -1), 0.022, 6, false, true).pop(); g.m(0xe9e4da, 0.6).push().move(0.52, 1.2, -0.18).box(0.24, 0.2, 0.2, 0.01).pop(); g.rod([-0.6, 0.42, -0.36], [-0.6, 0, -0.42], 0.018).rod([0.6, 0.42, -0.36], [0.6, 0, -0.42], 0.018); g.metal(STEEL).tube([[-0.5, 0.86, -0.36], [-0.5, 0.95, -0.62], [0.5, 0.95, -0.62], [0.5, 0.86, -0.36]], 0.015, 6); }
    canopy(1.72, 1.06, 2.05, 0.22, 0xc8302a, 0xf4f1e8, Code.None);
  } else if (k === 1) { // steel cart with an umbrella
    g.metal(0xc6cbce, 0.35).push().move(0, 0.4, 0).box(1.5, 0.58, 0.74, mid ? 0 : 0.025).pop(); wheel(-0.4, 0.39, 0.26); wheel(-0.4, -0.39, 0.26); wheel(0.5, 0.39, 0.16); wheel(0.5, -0.39, 0.16); g.metal(0xaab0b4, 0.35).push().move(0, 0.98, 0).box(1.54, 0.03, 0.78, mid ? 0 : 0.01).pop(); g.pic(0.9, 0.42, -0.2, 0.7, 0.3735, art(Art.PosterB)); g.pic(0.36, 0.42, 0.48, 0.7, 0.3735, art(Art.Menu)); if (!mid) { g.metal(0xd4d8da, 0.3); for (const x of [-0.5, -0.15, 0.2]) g.push().move(x, 1.01, 0).box(0.3, 0.06, 0.5, 0.012).pop(); g.m(0xb5502e, 0.6); for (let i = 0; i < 5; i++) g.push().move(-0.15, 1.09, -0.14 + i * 0.07).rotZ(Math.PI / 2).move(0, -0.09, 0).cyl(0.018, 0.018, 0.18, 7).pop(); for (const [x, c] of [[0.48, 0xd8a81c], [0.57, 0xc8302a]] as const) g.m(c, 0.5).push().move(x, 1.01, 0.2).lathe([[0.028, 0], [0.028, 0.13], [0.012, 0.16], [0.006, 0.2], [0, 0.2]], 10).pop(); }
    parasol(g, 0.62, 0, 2.35, 1.05, 0xffffff, Code.Tint, true);
  } else if (k === 2) { // timber stall with short curtains and a paper lantern
    const W = 1.9, D = 0.95; g.m(0x7a5138, 0.75); for (const x of [-1, 1]) for (const z of [-1, 1]) g.push().move(x * (W / 2 - 0.04), 0.1, z * (D / 2 - 0.04)).box(0.07, 2.05, 0.07, mid ? 0 : 0.008).pop(); g.push().move(0, 0.38, 0).box(W, 0.5, D, mid ? 0 : 0.012).pop(); slat(g, W + 0.12, 0.05, D + 0.24, 0, 0.93, 0.04, 0, 0xa87a50); wheel(-W / 2 - 0.04, 0.05, 0.36, true); wheel(W / 2 + 0.04, 0.05, 0.36, true);
    g.m(0x5c3a28, 0.8); for (const s of [1, -1]) g.push().move(0, 2.24, (s * (D + 0.5)) / 4).rotX(s * 0.35).cube(W + 0.4, 0.05, D / 2 + 0.36, mid ? 0 : 0.012).pop(); const n = mid ? 3 : 6; for (let i = 0; i < n; i++) { const x = -W / 2 + ((i + 0.5) / n) * W; g.m(0xffffff, 0.9, 0, 0, Code.TintCloth); const w2 = (W / n) * 0.46, q: V3[] = [[x - w2, 1.66, D / 2 + 0.03], [x + w2, 1.66, D / 2 + 0.03], [x + w2, 2.08, D / 2 + 0.03], [x - w2, 2.08, D / 2 + 0.03]]; g.face(q).face([...q].reverse()); }
    for (const x of [-W / 2 - 0.02, W / 2 + 0.02]) { g.m(0xe0482e, 0.6, 0, 2.0).push().move(x, 1.62, D / 2 + 0.16).lathe([[0.07, 0], [0.12, 0.06], [0.135, 0.16], [0.12, 0.26], [0.07, 0.32]], g.s(14)).pop(); g.m(0x1b1c1e, 0.6).push().move(x, 1.92, D / 2 + 0.16).cyl(0.075, 0.075, 0.03, g.s(12)).move(0, -0.33, 0).cyl(0.075, 0.075, 0.03, g.s(12)).pop(); } if (!mid) { g.metal(0x9aa0a4, 0.35).push().move(-0.45, 0.955, 0).box(0.7, 0.12, 0.6, 0.015).pop(); g.pic(0.66, 0.56, -0.45, 1.0765, 0, art(Art.White)); g.m(0x7d451c, 0.8); for (let i = 0; i < 10; i++) g.push().move(-0.7 + (i % 5) * 0.13, 1.1, -0.12 + Math.floor(i / 5) * 0.22).sphere(0.045, 0.04, 0.045, 8, 5).pop(); for (let i = 0; i < 4; i++) g.m([0xe9e4da, 0x1f4e9e, 0xe9e4da, 0xc8302a][i], 0.4).push().move(0.3 + i * 0.16, 0.955, 0.05).lathe([[0.035, 0], [0.065, 0.06], [0.06, 0.06], [0, 0.02]], 12).pop(); }
  } else { // cream coloured coffee / ice cream tricycle
    g.m(0xefe6d0, 0.4).push().move(0, 0.42, 0).box(1.25, 0.56, 0.78, mid ? 0 : 0.04).pop(); g.m(0xffffff, 0.45, 0, 0, Code.Tint).push().move(0, 0.42, 0).box(1.27, 0.12, 0.8, mid ? 0 : 0.03).pop(); wheel(-0.68, 0, 0.32); wheel(0.68, 0, 0.32); slat(g, 1.34, 0.04, 0.86, 0, 1.0, 0, 0, 0xa87a50); g.pic(0.36, 0.34, 0.36, 0.76, 0.3925, art(Art.Menu)); g.pic(0.6, 0.34, -0.2, 0.76, 0.3925, art(Art.PosterA)); if (!mid) { g.metal(0xc6cbce, 0.25).push().move(-0.25, 1.02, -0.05).box(0.5, 0.36, 0.4, 0.05).pop().rod([-0.4, 1.2, 0.16], [-0.4, 1.14, 0.22], 0.014).rod([-0.12, 1.2, 0.16], [-0.12, 1.14, 0.22], 0.014); for (let i = 0; i < 6; i++) g.m(0xf4f1e8, 0.4).push().move(0.2 + (i % 3) * 0.1, 1.02, -0.1 + Math.floor(i / 3) * 0.11).lathe([[0.026, 0], [0.036, 0.075], [0.03, 0.075], [0, 0.03]], 10).pop(); }
    parasol(g, 0.45, -0.1, 2.4, 0.95, 0xffffff, Code.Tint, true);
  }
}
/** parasol standing at (x,z): h = rim height + , r = half width */
function parasol(g: P, x: number, z: number, h: number, r: number, hex: number, code: Code, small = false) {
  const { mid } = g, n = 8; g.m(small ? 0xd8d4c8 : 0xb08a60, 0.6).push().move(x, 0, z).rotY(Math.PI / 8); g.tube([[0, small ? 0.9 : 0, 0], [0, h + 0.05, 0]], 0.021, g.s(8)); const rise = r * 0.36;
  const P0 = Array.from({ length: n }, (_, i): V3 => { const a = (i / n) * TAU; return [Math.cos(a) * r, h - rise, Math.sin(a) * r]; }), top: V3 = [0, h, 0], alt = small || g.v === 1;
  for (let i = 0; i < n; i++) {
    const a = P0[i], b = P0[(i + 1) % n], c2 = alt && i & 1; g.m(c2 ? 0xf6f2e8 : hex, 0.88, 0, 0.04, c2 ? Code.Curtain : code === Code.Tint ? Code.TintCloth : code); const m: V3 = [(a[0] + b[0]) * 0.27, h - rise * 0.46, (a[2] + b[2]) * 0.27], q1 = mix(a, top, 0.46), q2 = mix(b, top, 0.46); void m;
    const A: V3 = [q1[0], q1[1] - 0.03, q1[2]], B: V3 = [q2[0], q2[1] - 0.03, q2[2]], dn = (p: V3): V3 => [p[0] * 1.0, p[1] - 0.17, p[2] * 1.0]; g.face([b, a, A]).face([b, A, B]).face([B, A, top]); g.face([a, b, B].map((p) => [p[0], p[1] - 0.01, p[2]] as V3)).face([a, B, A].map((p) => [p[0], p[1] - 0.01, p[2]] as V3)).face([A, B, top].map((p) => [p[0], p[1] - 0.01, p[2]] as V3)); g.face([b, dn(b), dn(a), a].reverse()).face([b, dn(b), dn(a), a]);
    if (!mid) g.m(small ? 0xd8d4c8 : 0xb08a60, 0.6).tube([[0, h - 0.06, 0], add(a, [0, -0.015, 0])], 0.008, 4);
  }
  g.m(0x8a6a48, 0.5).push().move(0, h, 0).lathe([[0.03, 0], [0.035, 0.03], [0.015, 0.07], [0, 0.08]], g.s(8)).pop(); g.pop();
}
function umbrella(g: P) { const { mid } = g; g.m(0x6b7074, 0.85).lathe([[0.29, 0], [0.3, 0.03], [0.28, 0.08], [0.05, 0.1], [0.045, 0.32], [0, 0.32]], g.s(20)); parasol(g, 0, 0, g.v ? 2.65 : 2.75, g.v ? 1.35 : 1.6, 0xffffff, Code.Tint); void mid; }
function cafe(g: P) {
  const { mid } = g, chair = (a: number, hex: number) => { g.push().rotY(a).move(0, 0, 0.66 + g.r() * 0.08).rotY(Math.PI + (g.r() - 0.5) * 0.5); if (g.v === 0) { // woven bistro chair, sitting towards +Z
      g.m(0xb98a58, 0.6); for (const x of [-0.18, 0.18]) { g.rod([x, 0, 0.17], [x * 0.95, 0.45, 0.17], 0.012); g.tube(mid ? [[x, 0, -0.2], [x, 0.9, -0.24]] : [[x * 1.08, 0, -0.22], [x, 0.45, -0.18], [x * 0.98, 0.75, -0.215], [x * 0.7, 0.87, -0.24], [0, 0.9, -0.245]], 0.0125, g.s(7)); } g.m(hex, 0.75, 0, 0, Code.Tint).push().move(0, 0.45, 0).cube(0.4, 0.025, 0.4, mid ? 0 : 0.01).pop(); g.push().move(0, 0.7, -0.215).rotX(-0.1).cube(0.32, 0.24, 0.014, mid ? 0 : 0.005).pop(); if (!mid) { g.m(0xf4f1e8, 0.75); for (let i = 0; i < 5; i++) for (let k = 0; k < 5; k++) if ((i + k) & 1) g.push().move(-0.16 + i * 0.08, 0.4632, -0.16 + k * 0.08).rotX(-Math.PI / 2).panel(0.05, 0.05).pop(); g.m(0xb98a58, 0.6).rod([-0.18, 0.2, 0.17], [0.18, 0.2, 0.17], 0.008).rod([-0.18, 0.2, -0.2], [0.18, 0.2, -0.2], 0.008); } }
    else { g.metal(0x3a4145, 0.4); for (const x of [-0.19, 0.19]) for (const z of [-0.19, 0.19]) g.rod([x * 1.1, 0, z * 1.1], [x, 0.45, z], 0.011); slat(g, 0.42, 0.022, 0.41, 0, 0.46, 0, 0, 0x9c6b42); g.metal(0x3a4145, 0.4); g.tube([[-0.19, 0.45, -0.19], [-0.19, 0.84, -0.25], [0.19, 0.84, -0.25], [0.19, 0.45, -0.19]], 0.011, g.s(6)); slat(g, 0.36, 0.1, 0.016, 0, 0.78, -0.238, -0.12, 0x9c6b42); slat(g, 0.36, 0.1, 0.016, 0, 0.64, -0.215, -0.12, 0x9c6b42); } g.pop(); };
  g.m(0x26292b, 0.5, 0.4).lathe(mid ? [[0.2, 0], [0.03, 0.05], [0.03, 0.71]] : [[0.21, 0], [0.22, 0.015], [0.2, 0.03], [0.05, 0.05], [0.026, 0.09], [0.026, 0.66], [0.06, 0.7], [0.06, 0.71]], g.s(16)); g.m(g.v ? 0x9c6b42 : 0xeae6dc, 0.35).push().move(0, 0.71, 0).cyl(0.335, 0.335, 0.026, g.s(26), mid ? 0 : 0.006).pop(); if (!mid) g.metal(0xc8a86a, 0.35).lathe([[0.337, 0.712], [0.339, 0.722], [0.337, 0.732]], 26);
  const n = g.v ? 2 : 3, tint = 0xffffff; for (let i = 0; i < n; i++) chair((i / n) * TAU + 0.4, tint);
  if (!mid) for (const a of [0.6, 3.4]) { g.push().rotY(a).move(0.17, 0.736, 0); g.m(0xf8f6f0, 0.3).lathe([[0.06, 0], [0.066, 0.008], [0.03, 0.004], [0, 0.004]], 14).lathe([[0.02, 0.004], [0.034, 0.055], [0.031, 0.055], [0.018, 0.012]], 12); g.m(0x3a2418, 0.3).push().move(0, 0.046, 0).lathe([[0, 0], [0.03, 0]], 12).pop(); g.pop(); }
}
function planter(g: P) {
  const { mid } = g, G = [0x4f7a34, 0x5f8f3e, 0x3f6a2c], B = [[0xd84a6a, 0xf2f0e6, 0xe88a2e], [0xe05a3a, 0xf2c81e], [0x9a5ac0, 0xf0e8f4, 0xd84a8a], []][g.v];
  if (g.v === 0) { g.m(CONC, 0.9).lathe(mid ? [[0.36, 0], [0.52, 0.5], [0.46, 0.5], [0.4, 0.42], [0, 0.42]] : [[0.36, 0], [0.38, 0.03], [0.5, 0.44], [0.54, 0.46], [0.54, 0.52], [0.52, 0.535], [0.46, 0.535], [0.44, 0.5], [0.42, 0.46], [0, 0.46]], g.s(24)); g.plant(0, 0.46, 0, 0.42, 0.34, 170, G, B); }
  else if (g.v === 1) { const W = 1.2, D = 0.46; for (let i = 0; i < (mid ? 1 : 4); i++) for (const s of [1, -1]) slat(g, W, mid ? 0.5 : 0.118, 0.03, 0, mid ? 0.27 : 0.08 + i * 0.125, (s * D) / 2, 0, 0x8a6040); for (const s of [1, -1]) { g.push().rotY(Math.PI / 2); slat(g, D, 0.5, 0.03, 0, 0.27, (s * W) / 2, 0, 0x80583a); g.pop(); } g.m(0x3a4145, 0.5, 0.4); if (!mid) for (const x of [-1, 1]) for (const z of [-1, 1]) g.push().move(x * (W / 2 + 0.005), 0, z * (D / 2 + 0.005)).box(0.045, 0.56, 0.045, 0.006).pop(); g.m(0x2e2219, 0.95).push().move(0, 0.47, 0).rotX(-Math.PI / 2).panel(W - 0.04, D - 0.04).pop(); for (const x of [-0.36, 0, 0.36]) g.plant(x, 0.46, 0, 0.24, 0.32, 90, G, B); }
  else if (g.v === 2) { g.m(0xb5654a, 0.85).lathe(mid ? [[0.2, 0], [0.3, 0.45], [0.27, 0.45], [0, 0.4]] : [[0.19, 0], [0.21, 0.02], [0.28, 0.36], [0.315, 0.37], [0.32, 0.44], [0.3, 0.455], [0.27, 0.455], [0.26, 0.41], [0, 0.41]], g.s(22)); g.plant(0, 0.42, 0, 0.3, 0.3, 130, G, B); }
  else { g.m(0x3f4649, 0.55, 0.2).box(0.52, 0.55, 0.52, mid ? 0 : 0.015); g.m(0x2e2219, 0.95).push().move(0, 0.552, 0).rotX(-Math.PI / 2).panel(0.46, 0.46).pop(); g.m(0x6b5640, 0.8).tube([[0, 0.5, 0], [0.01, 0.95, 0], [0, 1.2, 0]], 0.018, g.s(6)); g.plant(0, 1.32, 0, 0.3, 0.3, 200, [0x3f6a2c, 0x4c7a34, 0x365c26], [], 0.05); }
}
function recycling(g: P) {
  const { mid } = g, C = g.v ? [0x2f7a46, 0x2a5fa0, 0xe0b81e] : [0x3b6d4c, 0x46698c, 0xc9a93a]; C.forEach((c, i) => { g.push().move((i - 1) * 1.45, 0, 0); if (g.v === 0) { g.m(c, 0.55).lathe(mid ? [[0.6, 0], [0.64, 0.7], [0.45, 1.3], [0, 1.55]] : [[0.58, 0], [0.62, 0.04], [0.655, 0.45], [0.64, 0.8], [0.56, 1.12], [0.4, 1.38], [0.2, 1.52], [0.08, 1.55], [0.08, 1.6], [0, 1.6]], g.s(26)); for (const s of [0, Math.PI]) { g.push().rotY(s).move(0, 1.13, 0.53).rotX(-0.5); g.m(0x141617, 0.8).push().rotX(Math.PI / 2).cyl(0.11, 0.11, 0.035, g.s(14)).pop(); if (!mid) g.m(shade(c, 0.8), 0.5).push().rotX(Math.PI / 2).lathe([[0.11, 0], [0.145, 0.01], [0.145, 0.045], [0.11, 0.05]], 16).pop(); g.pop(); } g.m(0xf2f0e8, 0.6).push().move(0, 0.68, 0.655).rotX(-0.03).panel(0.36, 0.22).pop(); if (!mid) g.metal(GALV).tube(arc([0, 1.58, 0], [1, 0, 0], [0, 1, 0], 0.09, 0, Math.PI, 8), 0.014, 6); }
    else { g.m(0x5b6266, 0.55).box(1.2, 1.25, 1.0, mid ? 0 : 0.04); g.m(c, 0.5).push().move(0, 1.25, 0).box(1.24, 0.22, 1.06, mid ? 0 : 0.06).pop(); g.m(0x141617, 0.8).push().move(0, 1.35, 0.532).panel(0.5, 0.11).pop(); g.m(c, 0.5).push().move(0, 0.75, 0.502).panel(0.5, 0.5).pop(); if (!mid) { g.m(0xf2f0e8, 0.6).push().move(0, 0.75, 0.5035).panel(0.34, 0.06).pop(); g.metal(GALV).rod([-0.62, 1.15, 0], [-0.68, 1.15, 0], 0.03, 8).rod([0.62, 1.15, 0], [0.68, 1.15, 0], 0.03, 8); } } g.pop(); });
}

// --------------------------------------------------------------------------------------- monuments and masts
function fountain(g: P) {
  const { mid } = g;
  if (g.v === 0) { // round basin with an upper bowl
    g.m(STONE, 0.8).lathe(mid ? [[2.2, 0], [2.2, 0.5], [1.95, 0.5], [1.95, 0.3]] : [[2.35, 0], [2.35, 0.1], [2.2, 0.12], [2.12, 0.2], [2.12, 0.38], [2.22, 0.44], [2.25, 0.5], [2.22, 0.55], [1.95, 0.55], [1.92, 0.5], [1.92, 0.2]], g.s(40)); g.m(0x4a9cae, 0.12, 0, 0, Code.Water).lathe([[1.93, 0.4], [0, 0.4]].reverse().map(([r, y]) => [r, y] as [number, number]).reverse(), g.s(32)); g.m(0x4a9cae, 0.12, 0, 0, Code.Water).push().move(0, 0.4, 0); disc(g, 1.93, g.s(32)); g.pop();
    g.m(STONE, 0.8).lathe(mid ? [[0.3, 0.2], [0.16, 0.9], [0.8, 1.25], [0.72, 1.25], [0.1, 1.1]] : [[0.4, 0.2], [0.4, 0.5], [0.24, 0.56], [0.16, 0.7], [0.2, 0.85], [0.15, 0.95], [0.18, 1.02], [0.55, 1.12], [0.84, 1.25], [0.86, 1.3], [0.78, 1.3], [0.5, 1.18], [0.12, 1.14], [0.1, 1.4], [0.16, 1.46], [0.09, 1.56], [0.06, 1.66], [0, 1.68]], g.s(28)); g.m(0x5aaabb, 0.12, 0, 0, Code.Water).push().move(0, 1.25, 0); disc(g, 0.76, g.s(24)); g.pop();
    g.m(0xe6f2f6, 0.15, 0, 0.25, Code.Water); const n = mid ? 6 : 12; for (let i = 0; i < n; i++) { const a = (i / n) * TAU, c = Math.cos(a), s = Math.sin(a); g.tube(bezier([c * 0.85, 1.27, s * 0.85], [c * 1.08, 1.24, s * 1.08], [c * 1.14, 0.4, s * 1.14], mid ? 2 : 6), 0.014, mid ? 3 : 5, false); } g.tube([[0, 1.66, 0], [0, 1.95, 0]], [0.03, 0.012], g.s(6)); for (let i = 0; i < (mid ? 3 : 6); i++) { const a = (i / (mid ? 3 : 6)) * TAU; g.tube(bezier([0, 1.93, 0], [Math.cos(a) * 0.2, 2.12, Math.sin(a) * 0.2], [Math.cos(a) * 0.34, 1.25, Math.sin(a) * 0.34], 5), 0.009, 4, false); }
  } else if (g.v === 1) { // stone street fountain: pillar, arch niche, trough
    g.m(0xd8cbb3, 0.85).box(1.5, 0.14, 1.1, mid ? 0 : 0.015); g.push().move(0, 0.14, -0.2).box(1.15, 2.0, 0.5, mid ? 0 : 0.02).pop(); g.push().move(0, 2.14, -0.18).box(1.35, 0.12, 0.66, mid ? 0 : 0.03).pop(); g.push().move(0, 2.26, -0.2); g.prism([[-0.62, 0], [0.62, 0], [0, 0.34]], 0.3).pop(); g.m(0xb9ab92, 0.9).push().move(0, 0.9, 0.052).prism([[-0.34, -0.2], [0.34, -0.2], ...arc([0, 0.45, 0], [1, 0, 0], [0, 1, 0], 0.34, 0, Math.PI, mid ? 4 : 10).map((p) => [p[0], p[1]] as [number, number])], 0.02).pop(); g.m(0xd8cbb3, 0.85).push().move(0, 0.14, 0.3).box(0.9, 0.42, 0.42, mid ? 0 : 0.02).pop(); g.m(0x4a9cae, 0.12, 0, 0, Code.Water).push().move(0, 0.563, 0.31).rotX(-Math.PI / 2).panel(0.74, 0.28).pop(); g.metal(0xc8a050, 0.3).tube([[0, 1.02, 0.06], [0, 1.02, 0.15], [0, 0.98, 0.17]], 0.016, g.s(7)); if (!mid) { g.push().move(0, 1.05, 0.13).rotY(0.4).cube(0.1, 0.014, 0.014, 0.004).pop(); g.m(0x1f9e9a, 0.4); for (let i = 0; i < 9; i++) g.push().move(-0.44 + i * 0.11, 1.86, 0.0515).panel(0.09, 0.09).pop(); } g.m(0xe6f2f6, 0.15, 0, 0.1, Code.Water).tube([[0, 0.98, 0.17], [0, 0.57, 0.19]], 0.008, g.s(5), false);
  } else { g.m(g.st.iron, 0.45, 0.35).lathe(mid ? [[0.2, 0], [0.12, 0.3], [0.11, 0.95], [0, 1.2]] : [[0.24, 0], [0.24, 0.08], [0.15, 0.12], [0.13, 0.3], [0.12, 0.92], [0.16, 0.96], [0.16, 1.0], [0.12, 1.06], [0.06, 1.16], [0.03, 1.2], [0, 1.21]], g.s(18)); g.push().move(0, 0.42, 0.2).lathe([[0.05, 0], [0.16, 0.08], [0.17, 0.11], [0.14, 0.11], [0, 0.05]], g.s(16)).pop(); g.m(0x4a9cae, 0.12, 0, 0, Code.Water).push().move(0, 0.515, 0.2); disc(g, 0.14, g.s(14)); g.pop(); g.metal(0xc8a050, 0.3).tube([[0, 0.82, 0.1], [0, 0.83, 0.2], [0, 0.78, 0.22]], 0.014, g.s(7)); g.m(0xe6f2f6, 0.15, 0, 0.1, Code.Water).tube([[0, 0.78, 0.22], [0, 0.52, 0.225]], 0.006, g.s(5), false); }
}
const disc = (g: Mesh, r: number, n: number) => { const c = g.vert([0, 0, 0], [0, 1, 0]), e = Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * TAU; return g.vert([Math.cos(a) * r, 0, -Math.sin(a) * r], [0, 1, 0]); }); for (let i = 0; i < n; i++) g.tri(c, e[i], e[i + 1]); };
function plinth(g: P, w: number, h: number, hex = STONE) { const b = g.mid ? 0 : 0.02; g.m(hex, 0.82).box(w * 1.5, 0.16, w * 1.5, b); g.push().move(0, 0.16, 0).box(w * 1.24, 0.14, w * 1.24, b).move(0, 0.14, 0).box(w, h - 0.48, w, b).move(0, h - 0.48, 0).box(w * 1.16, 0.12, w * 1.16, g.mid ? 0 : 0.03).move(0, 0.12, 0).box(w * 0.9, 0.06, w * 0.9, b).pop(); if (!g.mid) g.metal(0x8a6a3a, 0.4).push().move(0, h * 0.5, w / 2 + 0.006).cube(w * 0.55, 0.26, 0.012, 0.004).pop(); }
/** robed standing figure, 1.9 m x k */
function figure(g: P, k: number, hex: number, metal: number, raise: boolean) {
  const { mid } = g, n = g.s(16); g.m(hex, 0.5, metal).push().scale(k);
  const el = (rows: [number, number, number, number?][]) => { for (let i = 0; i + 1 < rows.length; i++) { const [y0, a0, b0, z0 = 0] = rows[i], [y1, a1, b1, z1 = 0] = rows[i + 1], R = (y: number, a: number, b: number, z: number, dy: number) => Array.from({ length: n + 1 }, (_, q) => { const t = (q / n) * TAU, f = 1 + (mid ? 0 : 0.05 * Math.sin(t * 7 + y * 2) * clamp((1.1 - y) * 1.6, 0, 1)); return g.vert([Math.cos(t) * a * f, y, -Math.sin(t) * b * f + z], norm([Math.cos(t) / a, dy, -Math.sin(t) / b])); }); const dy = (a0 - a1) / Math.max(0.05, y1 - y0) / 0.25, A = R(y0, a0, b0, z0, dy), B = R(y1, a1, b1, z1, dy); for (let q = 0; q < n; q++) g.tri(A[q], A[q + 1], B[q + 1]).tri(A[q], B[q + 1], B[q]); } };
  el([[0, 0.27, 0.24], [0.06, 0.29, 0.25], [0.5, 0.22, 0.19, 0.01], [0.95, 0.185, 0.145, 0.01], [1.08, 0.165, 0.125], [1.3, 0.2, 0.135], [1.44, 0.215, 0.12], [1.52, 0.13, 0.085], [1.56, 0.06, 0.06], [1.62, 0.052, 0.055]]); g.push().move(0, 1.74, 0.012).sphere(0.095, 0.125, 0.108, g.s(14), g.s(10)).pop(); if (!mid) g.push().move(0, 1.79, -0.02).sphere(0.106, 0.1, 0.112, 14, 8, -0.2, 1).pop();
  const L: V3[] = raise ? [[-0.2, 1.42, 0], [-0.36, 1.55, 0.08], [-0.42, 1.86, 0.14]] : [[-0.2, 1.42, 0], [-0.31, 1.12, 0.05], [-0.12, 0.98, 0.2]], Rr: V3[] = [[0.2, 1.42, 0], [0.3, 1.12, 0], [0.24, 0.86, 0.13]]; for (const a of [L, Rr]) g.tube(mid ? a : bezier(a[0], add(a[1], sub2(a[1], mix(a[0], a[2], 0.5)), 0.6), a[2], 7), mid ? 0.055 : [0.075, 0.074, 0.068, 0.062, 0.056, 0.05, 0.044, 0.036], g.s(8)); if (raise && !mid) { g.push().move(-0.43, 1.93, 0.15).cyl(0.022, 0.05, 0.12, 8).move(0, 0.16, 0).sphere(0.05, 0.08, 0.05, 8, 6).pop(); } if (!mid) g.push().move(0.22, 0.86, 0.16).rotX(0.25).cube(0.17, 0.23, 0.05, 0.01).pop(); // book
  if (!mid) g.tube(bezier([-0.2, 1.47, 0.04], [0.0, 1.2, 0.2], [0.21, 1.02, 0.09], 8), [0.03, 0.036, 0.04, 0.042, 0.044, 0.044, 0.042, 0.038, 0.03], 7); g.pop();
}
const sub2 = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
function statue(g: P) {
  if (g.v === 2) { plinth(g, 0.62, 1.55, 0xd8cbb3); const n = g.s(18); g.m(0x5d7a68, 0.5, 0.5).push().move(0, 1.5, 0); g.push().scale(1, 1, 0.62).lathe([[0.16, 0], [0.12, 0.08], [0.3, 0.2], [0.34, 0.34], [0.3, 0.46], [0.12, 0.54], [0.085, 0.58], [0.08, 0.68]], n).pop(); g.push().move(0, 0.83, 0.02).sphere(0.135, 0.18, 0.155, n, g.s(12)).pop(); if (!g.mid) { g.push().move(0, 0.81, 0.17).cube(0.035, 0.08, 0.05, 0.012).pop(); g.push().move(0, 0.9, -0.02).sphere(0.15, 0.14, 0.165, 16, 8, -0.1, 1).pop(); g.push().move(0, 0.7, 0.12).sphere(0.075, 0.07, 0.06, 10, 7).pop(); } g.pop(); return; }
  plinth(g, 1.0, 2.0, g.v ? 0xb9b2a4 : STONE); g.push().move(0, 2.0, 0); figure(g, 1.32, g.v ? 0x4f7f70 : 0x6a5638, 0.55, g.v === 1); g.pop();
}
function column(g: P) {
  const { mid } = g, H = [6, 6, 2.6][g.v], n = g.s(24), c = 0xe0d6c2, b = mid ? 0 : 0.02; g.m(c, 0.82).box(1.0, 0.2, 1.0, b); g.lathe(mid ? [[0.46, 0.2], [0.4, 0.45]] : [[0.47, 0.2], [0.49, 0.24], [0.49, 0.3], [0.43, 0.34], [0.42, 0.37], [0.45, 0.4], [0.45, 0.44], [0.38, 0.48]], n);
  const R = (y: number) => 0.38 - 0.055 * ((y - 0.45) / 5.5) ** 1.4; if (mid) g.lathe([[0.38, 0.45], [R(H), H]], 8); else { const F = 20, ys = [0.46, 1.6, 2.6, 3.8, 5, 6].filter((y) => y < H).concat(H), rows = ys.map((y) => Array.from({ length: F * 3 + 1 }, (_, i) => { const a = (i / (F * 3)) * TAU, f = i % 3 === 0 ? 1 : 0.93, r = R(y) * f, t = i % 3 === 1 ? -0.5 : i % 3 === 2 ? 0.5 : 0; const y2 = g.v === 2 && y === H ? y - 0.35 * Math.sin(a * 2 + 1) - 0.12 * Math.sin(a * 5) : y; return g.vert([Math.cos(a) * r, y2, -Math.sin(a) * r], [Math.cos(a + t), 0, -Math.sin(a + t)]); })); for (let q = 0; q + 1 < rows.length; q++) for (let i = 0; i < F * 3; i++) g.tri(rows[q][i], rows[q][i + 1], rows[q + 1][i + 1]).tri(rows[q][i], rows[q + 1][i + 1], rows[q + 1][i]); }
  if (g.v === 2) { g.push().move(0, H - 0.3, 0); disc(g, 0.31, n); g.pop(); g.push().move(0.95, 0.33, 0.35).rotY(0.5).rotX(Math.PI / 2 - 0.02).move(0, -0.6, 0).lathe([[0.34, 0], [0.33, 1.1], [0, 1.1]], n).pop(); return; }
  g.push().move(0, H, 0); if (g.v === 0) g.lathe([[0.33, 0], [0.35, 0.03], [0.33, 0.06], [0.34, 0.1], [0.46, 0.24], [0.47, 0.27], [0, 0.27]], n); else { g.lathe([[0.32, 0], [0.34, 0.03], [0.32, 0.06], [0.36, 0.3], [0.48, 0.52], [0, 0.52]], n); if (!mid) for (let i = 0; i < 16; i++) { const a = (i / 16) * TAU, up = i & 1; g.push().rotY(a); g.tube(bezier([0, 0.06, 0.33], [0, up ? 0.4 : 0.22, 0.36], [0, up ? 0.44 : 0.24, 0.5], 4), [0.06, 0.055, 0.045, 0.035, 0.02], 5); g.pop(); } } g.push().move(0, g.v === 0 ? 0.27 : 0.52, 0).box(1.0, 0.16, 1.0, b).pop(); g.pop();
}
function mast(g: P) {
  const { mid } = g, H = g.v ? 30 : 24, c = g.st.phone; g.m(CONC, 0.9).box(2.4, 0.3, 2.4, mid ? 0 : 0.03);
  if (g.v) { // lattice
    const W = (y: number) => lerp(1.05, 0.28, y / H), P4 = (y: number): V3[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [a * W(y), y, b * W(y)] as V3), N = mid ? 4 : 11; g.metal(c, 0.45); for (let i = 0; i < 4; i++) g.tube([P4(0.3)[i], P4(H)[i]], [0.07, 0.04], g.s(6)); for (let k = 0; k < N; k++) { const y0 = 0.3 + ((H - 0.3) * k) / N, y1 = 0.3 + ((H - 0.3) * (k + 1)) / N, A = P4(y0), B = P4(y1); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; g.tube([A[i], B[j]], mid ? 0.03 : 0.022, 3, false).tube([A[j], B[i]], mid ? 0.03 : 0.022, 3, false); if (!mid) g.tube([B[i], B[j]], 0.02, 3, false); } }
  } else { g.metal(c, 0.45).push().move(0, 0.3, 0).lathe([[0.36, 0], [0.34, 0.1], [0.14, H - 0.3], [0, H - 0.25]], g.s(14)).pop(); if (!mid) for (let i = 0; i < 40; i++) g.rod([0.3 - i * 0.004, 2.5 + i * 0.5, 0], [0.44 - i * 0.004, 2.5 + i * 0.5, 0], 0.012, 4); }
  for (const [y, n] of [[H - 1.4, 3], [H - 4, 3]] as const) for (let i = 0; i < n; i++) { g.push().rotY((i / n) * TAU + y).move(0, y, 0.62); g.m(0xe6e8e8, 0.5).cube(0.3, 1.9, 0.14, mid ? 0 : 0.03); g.metal(c, 0.5); if (!mid) g.rod([0, 0.5, -0.07], [0, 0.5, -0.5], 0.025, 5).rod([0, -0.5, -0.07], [0, -0.5, -0.5], 0.025, 5); g.pop(); } g.m(0xe6e8e8, 0.5).push().move(0.3, H - 6.5, 0.35).rotX(Math.PI / 2).cyl(0.42, 0.42, 0.18, g.s(18)).pop(); g.m(0xff2a1a, 0.3, 0, 4, Code.None).push().move(0, H + 0.05, 0).sphere(0.1, 0.12, 0.1, g.s(10), g.s(6)).pop();
}
function buoy(g: P) {
  const { mid } = g, c = [0xd0342c, 0x2f8a4a, 0xe6b81e][g.v]; g.m(c, 0.5).lathe(mid ? [[0, -0.6], [0.9, -0.4], [0.95, 0.25], [0.3, 0.45]] : [[0, -0.7], [0.6, -0.65], [0.92, -0.35], [0.98, 0], [0.96, 0.22], [0.88, 0.32], [0.3, 0.42]], g.s(24)); const R = (y: number) => lerp(0.42, 0.14, (y - 0.4) / 1.9); for (let i = 0; i < 4; i++) { const a = (i + 0.5) * TAU / 4; g.rod([Math.cos(a) * R(0.4), 0.4, Math.sin(a) * R(0.4)], [Math.cos(a) * R(2.3), 2.3, Math.sin(a) * R(2.3)], 0.026, 7); } if (!mid) for (const y of [1.0, 1.65]) g.tube(arc([0, y, 0], [1, 0, 0], [0, 0, 1], R(y), 0, TAU, 12).slice(0, -1), 0.016, 5, false, true); g.m(c, 0.5).push().move(0, 1.2, 0).lathe([[0, 0], [0.24, 0.06], [0.2, 0.62], [0, 0.68]], g.s(12)).pop(); g.push().move(0, 2.3, 0); if (g.v === 0) g.cyl(0.2, 0.2, 0.36, g.s(14)); else if (g.v === 1) g.cyl(0.24, 0.01, 0.42, g.s(14)); else for (const s of [-1, 1]) g.bar([-0.2 * s, 0.05, 0], [0.2 * s, 0.4, 0], 0.07); g.m([0xff3020, 0x30ff80, 0xffd060][g.v], 0.3, 0, 4).push().move(0, 0.46, 0).sphere(0.08, 0.1, 0.08, g.s(10), g.s(6)).pop(); g.pop();
}
function flag(g: P) {
  const { mid, st } = g, H = 8; g.m(0xd9dcdc, 0.35, 0.5); if (mid) g.post(0.05, 0.03, H); else g.lathe([[0.12, 0], [0.12, 0.05], [0.06, 0.08], [0.055, 1], [0.03, H], [0, H]], 14); g.metal(0xd8b05a, 0.3).push().move(0, H + 0.05, 0).sphere(0.075, 0.075, 0.075, g.s(12), g.s(8)).pop();
  // cloth hangs from x = 0 to the side; the shader waves it by uv.x-free weight stored in roughness-neutral glow slot
  const W = 2.25, h = 1.5, nx = mid ? 6 : 18, ny = mid ? 2 : 6, C = st.flag.c, y0 = H - 0.25 - h, vert = st.flag.v;
  for (const s of [1, -1]) C.forEach((hex, k) => { g.m(hex, 0.8, 0, 0, Code.Cloth); const u0 = vert ? k / C.length : 0, u1 = vert ? (k + 1) / C.length : 1, v0 = vert ? 0 : 1 - (k + 1) / C.length, v1 = vert ? 1 : 1 - k / C.length, X = vert ? Math.max(2, Math.round(nx / C.length)) : nx, Y = vert ? ny : Math.max(1, Math.round(ny / C.length)), id: number[][] = []; for (let j = 0; j <= Y; j++) id.push(Array.from({ length: X + 1 }, (_, i) => { const u = lerp(u0, u1, i / X), v = lerp(v0, v1, j / Y); return g.vert([0.05 + u * W, y0 + v * h, 0], [0, 0, s], undefined, undefined, [0.8, u, 0, Code.Cloth]); })); for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) { const [a, b, c, d] = [id[j][i], id[j][i + 1], id[j + 1][i + 1], id[j + 1][i]]; s > 0 ? g.tri(a, b, c).tri(a, c, d) : g.tri(a, c, b).tri(a, d, c); } });
  if (!mid) g.m(0xf0f0ea, 0.7).tube([[0.045, 1.2, 0], [0.04, H - 0.1, 0]], 0.004, 4, false);
}
function roadSign(g: P) {
  const { mid, st } = g, us = st.fam === 'us', H = 2.75; g.metal(GALV, 0.45); if (us && !mid) g.push().move(0, 0, -0.01).box(0.05, H, 0.03, 0.004).pop(); else g.post(0.03, 0.03, H, 9); if (!mid) g.m(0x3a3d3f, 0.8).cyl(0.06, 0.05, 0.03, 10);
  const plate = (y: number, out: [number, number][], uv: readonly [number, number, number, number], back = 0x9aa0a4) => { g.m(back, 0.5, 0.4).push().move(0, y, 0.034).prism(out, 0.004).pop(); g.m(0xffffff, 0.35, 0, 0.12).push().move(0, y, 0.036).prism(out, 0.004, 0, uv).pop(); if (!mid) g.metal(GALV).push().move(0, y + 0.12, 0.018).cube(0.09, 0.03, 0.04).pop().push().move(0, y - 0.12, 0.018).cube(0.09, 0.03, 0.04).pop(); }, round = ngon(mid ? 10 : 28, 0.3, Math.PI / 28), sq = roundRect(0.56, 0.56, 0.05, mid ? 1 : 4), tri = roundTri(0.36, mid), A = (q: number) => art(Art.SignsA, q), B = (q: number) => art(Art.SignsB, q), inset = (r: readonly [number, number, number, number], k = 0.002): [number, number, number, number] => [r[0] + k, r[1] + k, r[2] - k, r[3] - k];
  switch (g.v) {
    case 0: plate(2.4, round, A(0)); break; case 1: plate(2.4, sq, A(1)); break; case 2: plate(2.4, sq, A(2)); break;
    case 3: if (us) plate(2.35, ngon(8, 0.41, Math.PI / 8), inset(B(2))); else { plate(2.42, tri, B(0)); plate(1.92, roundRect(0.5, 0.24, 0.03, 1), art(Art.White)); } break;
    case 4: plate(2.4, round, B(1)); break; case 5: plate(2.4, round, B(3)); break;
    default: { // finger post: blue boards with arrows
      ([[2.55, 0.5, 0x1f55a8], [2.27, -0.35, 0x1f55a8], [1.99, 0.2, 0x6b4a2e]] as const).forEach(([y, a, c], i) => { g.push().rotY(a).move(0.42, y, 0.034); g.m(c, 0.45).prism([[-0.42, -0.1], [0.42, -0.1], [0.54, 0], [0.42, 0.1], [-0.42, 0.1]], 0.025); g.m(0xf4f4f0, 0.5).push().move(-0.06, 0.012, 0.0265).panel(0.46 - i * 0.07, 0.045).pop(); g.m(0xf4f4f0, 0.5, 0, 0).push().move(0.4, 0, 0.0265).panel(0.05, 0.05).pop(); g.pop(); });
    }
  }
}
const roundTri = (r: number, mid: boolean): [number, number][] => { const o: [number, number][] = []; for (let i = 0; i < 3; i++) { const a = Math.PI / 2 + (i * TAU) / 3, cx = Math.cos(a) * r * 0.86, cy = Math.sin(a) * r * 0.86 - 0.03; for (let k = 0; k <= (mid ? 1 : 4); k++) { const b = a - Math.PI / 3 + ((k / (mid ? 1 : 4)) * TAU) / 3; o.push([cx + Math.cos(b) * 0.05, cy + Math.sin(b) * 0.05]); } } return o; };
/** where wires hang, model space: [x, y, z] of each insulator (front = -Z, so x is across the line direction) */
export const WIRES: Record<number, V3[]> = { 0: [[-0.95, 8.62, 0], [-0.45, 8.62, 0], [0.45, 8.62, 0], [0.95, 8.62, 0], [0.12, 7.1, 0], [0.12, 6.75, 0]], 1: [[-0.85, 9.12, 0], [0, 9.12, 0], [0.85, 9.12, 0], [0.16, 7.5, 0], [0.16, 7.2, 0], [0.16, 6.5, 0], [0.16, 6.25, 0]] };
function powerPole(g: P) {
  const { mid, st } = g, conc = st.pole === 1, H = conc ? 9.3 : 9; g.m(conc ? 0xa9a59c : 0x6b5644, 0.92).lathe([[conc ? 0.17 : 0.15, -0.3], [conc ? 0.105 : 0.1, H], [0, H + (conc ? 0 : 0.03)]], g.s(12)); const y = conc ? 8.95 : 8.45, w = conc ? 1.0 : 1.1; g.m(conc ? GALV : 0x6b5644, 0.7, conc ? 0.6 : 0).push().move(0, y, 0.12).cube(w * 2, 0.1, 0.08, mid ? 0 : 0.008).pop(); if (!mid) for (const s of [-1, 1]) g.metal(GALV).bar([s * 0.55, y - 0.02, 0.12], [0, y - 0.6, 0.1], 0.035, 0.01);
  const W = WIRES[st.pole]; for (const p of W) { if (p[1] > 8) { if (mid) { g.m(0x6a4a3a, 0.4).push().move(-p[0], y + 0.05, 0.12).cyl(0.05, 0.04, p[1] - y - 0.05, 4).pop(); } else g.m(conc ? 0xe6e4dc : 0x7a4a36, 0.25).push().move(-p[0], y + 0.05, 0.12).lathe([[0.02, 0], [0.055, 0.02], [0.03, 0.045], [0.05, 0.06], [0.028, 0.085], [0.035, 0.11], [0, 0.12]], 10).pop(); } else if (!mid) g.metal(GALV).push().move(-p[0] * 0.8, p[1], 0).cube(0.1, 0.06, 0.05, 0.006).pop(); }
  if (g.v !== 1) { g.m(0xb4b8b6, 0.5, 0.3).push().move(0.42, 6.9, 0).lathe([[0, 0], [0.25, 0.02], [0.26, 0.1], [0.26, 0.85], [0.2, 0.93], [0, 0.95]], g.s(16)).pop(); if (!mid) { g.m(0x7a4a36, 0.3); for (const x of [0.32, 0.52]) g.push().move(x, 7.83, 0).lathe([[0.03, 0], [0.05, 0.03], [0.03, 0.06], [0.045, 0.09], [0.02, 0.16], [0, 0.16]], 8).pop(); g.metal(GALV).push().move(0.13, 7.35, 0).cube(0.14, 0.5, 0.08, 0.008).pop(); g.m(0x1b1c1e, 0.7).tube(bezier([0.32, 7.98, 0], [0.2, 8.5, 0.15], [0.45, 8.6, 0.14], 5), 0.01, 4, false).tube(bezier([0.52, 7.98, 0], [0.7, 8.4, 0.1], [0.95, 8.6, 0.14], 5), 0.01, 4, false); } }
  if (conc && !mid) { g.m(0xd0d2ce, 0.5).push().move(0, 5.6, 0.17).cube(0.3, 0.5, 0.18, 0.02).pop(); g.m(0x2a2c2e, 0.7).tube([[0.13, 7.4, 0.02], [0.14, 5.8, 0.04], [0.16, 0.2, 0.05]], 0.025, 5, false); for (let i = 0; i < 10; i++) g.metal(GALV).rod([i & 1 ? 0.12 : -0.12, 2.2 + i * 0.42, 0], [i & 1 ? 0.26 : -0.26, 2.2 + i * 0.42, 0], 0.009, 4); g.m(0xe0b81e, 0.6).lathe([[0.168, 0.35], [0.163, 1.1]], 12); }
}

const MAKE: Record<number, (g: P) => void> = {
  [Prop.StreetLamp]: streetLamp, [Prop.HistoricLamp]: historicLamp, [Prop.Bench]: bench, [Prop.Bin]: bin, [Prop.Bollard]: bollard, [Prop.TrafficLight]: trafficLight, [Prop.PedestrianLight]: pedLight, [Prop.Hydrant]: hydrant, [Prop.Atm]: atm, [Prop.Fountain]: fountain, [Prop.Kiosk]: kiosk, [Prop.TicketMachine]: ticketMachine, [Prop.Planter]: planter, [Prop.CafeTable]: cafe,
  [Prop.Umbrella]: umbrella, [Prop.Flag]: flag, [Prop.Statue]: statue, [Prop.Column]: column, [Prop.PhoneMast]: mast, [Prop.Buoy]: buoy, [Prop.FoodCart]: foodCart, [Prop.InfoTotem]: totem, [Prop.RoadSign]: roadSign, [Prop.Recycling]: recycling, [Prop.PostBox]: postBox, [Prop.BikeRack]: bikeRack, [Prop.PowerPole]: powerPole,
};
export function buildProp(kind: Prop, variant: number, mid: boolean, st: PropStyle): Geo {
  const g = new P(mid, st, variant, kind * 131 + variant * 17 + 3); g.rotY(Math.PI); MAKE[kind]?.(g); return g.geo();
}
void DARK; void GLASSY;
