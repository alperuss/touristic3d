/**
 * Bodies on rails: tram, metro, train and funicular are put together from the same few pieces. All of them are the same forwards and backwards, so
 * a half is drawn twice, the second time turned round; `Rail` keeps track of the bones, seats and displays of both.
 */
import { C, Kit, Part } from '../kit';
import type { SectionDef } from './base';
import { blinker, bogie, section, slide, type Bone, type Model, type Place, type Sign } from './rig';
import { bellows, decks, leaf, portal, seat, sides, V, wall, type Form, type Hole } from './parts';

export class Rail {
  readonly k = new Kit(); readonly g = new Kit(); readonly bones: Bone[]; readonly places: Place[] = []; readonly signs: Sign[] = [];
  /** 1 = drawing the front half, -1 = the rear one */
  dir: 1 | -1 = 1; private known = new Map<string, number>();
  constructor(readonly f: Form, readonly sections: SectionDef[]) { this.bones = sections.map((_, i) => section(i)); }
  bone(key: string, make: () => Bone): number { let b = this.known.get(key); if (b === undefined) { b = this.bones.length; this.bones.push(make()); this.known.set(key, b); } return b; }
  /** true index of section i of the half being drawn */
  sec(i: number) { return this.dir > 0 ? i : this.sections.length - 1 - i; }
  on(bone: number, f: () => void) { const a = this.k.bone, b = this.g.bone; this.k.bone = this.g.bone = bone; f(); this.k.bone = a; this.g.bone = b; }
  halves(f: () => void) { for (const d of [1, -1] as const) { this.dir = d; this.k.at(0, 0, 0, d > 0 ? 0 : Math.PI, () => this.g.at(0, 0, 0, d > 0 ? 0 : Math.PI, f)); } this.dir = 1; }
  person(x: number, z: number, h: number, sit: boolean, o: Partial<Place> & { bone: number }) { const { bone, ...p } = o, d = this.dir; this.places.push({ x: x * d, y: this.f.floor, z: z * d, heading: h + (d > 0 ? 0 : Math.PI), sit, section: bone, ...p }); }
  sign(i: Omit<Sign, 'bone'> & { bone: number }) { const d = this.dir; this.signs.push({ ...i, at: [i.at[0] * d, i.at[1], i.at[2] * d], nx: i.nx * d, nz: i.nz * d }); }
  /** walls, floor, ceiling, doors and seams of a car from z0 to z1 */
  shell(i: number, z0: number, z1: number, windows: readonly Hole[], doors: readonly { z: number; w: number }[], o: { seam?: number; stripe?: number; panel?: readonly [number, number]; plug?: number; decks?: false | Parameters<typeof decks>[4] } = {}) {
    const { k, g, f } = this, b = this.sec(i), holes = [...windows, ...doors.map((d): Hole => ({ a: d.z - d.w / 2, b: d.z + d.w / 2, door: true }))].sort((p, q) => p.a - q.a), plug = o.plug ?? 0.06;
    this.on(b, () => { sides(k, g, () => wall(k, g, f, z0, z1, holes, { seam: o.seam ?? 2.4, stripe: o.stripe, panel: o.panel })); if (o.decks !== false) decks(k, f, z0, z1, o.decks); });
    sides(k, g, (s) => { for (const d of doors) for (const e of [1, -1] as const) this.on(this.bone(`${b},${s * this.dir},${e * this.dir}`, () => slide(section(b), (s * this.dir) as 1, (e * this.dir) as 1, -d.w / 2 + 0.03, plug)), () => leaf(k, g, f, d.z - (e * d.w) / 2, d.z)); });
  }
  /** end walls of two cars and the bellows between them; `last` = the joint in the middle of the vehicle, drawn once */
  joint(i: number, z0: number, z1: number, hw: number, head: number) { const { k, f } = this; this.on(this.sec(i), () => { portal(k, f, z0, hw, head, -1, V.body); bellows(k, f, z0, z1, hw, head); }); this.on(this.sec(i + 1), () => portal(k, f, z1, hw, head, 1, V.body)); }
  /** two seats side by side on both sides, looking towards h */
  pairs(i: number, z: number, h: number, x: readonly [number, number], o: { free?: (s: 1 | -1) => boolean; w?: number; skip?: (s: 1 | -1) => boolean } = {}) {
    const b = this.sec(i); for (const s of [1, -1] as const) { if (o.skip?.((s * this.dir) as 1)) continue; this.on(b, () => seat(this.k, (s * (x[0] + x[1])) / 2, this.f.floor, z, h, o.w ?? 0.93)); if (!o.free?.((s * this.dir) as 1)) for (const q of x) this.person(s * q, z, h, true, { bone: b }); }
  }
  /** a bench along the wall for n people */
  bench(i: number, s: 1 | -1, x: number, z: number, n: number, step = 0.475) { const b = this.sec(i), h = (-s * Math.PI) / 2; this.on(b, () => seat(this.k, s * x, this.f.floor, z, h, n * step - 0.02)); for (let j = 0; j < n; j++) this.person(s * x, z + (j - (n - 1) / 2) * step, h, true, { bone: b }); }
  /** wheels and frame riding on the track; without a bone of their own where a skirt hides them */
  truck(z: number, wb: number, r: number, own = true, x = 1.0) {
    const { k } = this, draw = () => { k.both((s) => { k.box(0.12, 0.2, wb + 0.8, s * x, r - 0.02, z, V.under, { skip: 't' }); for (const e of [-1, 1]) k.cyl(r, r, 0.12, s * 0.76, r, z + (e * wb) / 2, C.shade, { axis: 'x', seg: 12, grad: 0, edge: false }); }); k.box(1.9, 0.14, 0.5, 0, r, z, V.under, { edge: false, skip: 'lr' }); };
    if (own) this.on(this.bone(`b${z * this.dir}`, () => bogie(z * this.dir, wb)), draw); else draw();
  }
  /** head and tail lights of an end at z, and the indicators where the vehicle has them */
  lamps(x: number, y: number, z: number, o: { w?: number; h?: number; blink?: boolean; tail?: number } = {}) {
    const { k } = this, d = this.dir, w = o.w ?? 0.3, h = o.h ?? 0.13; k.both((s) => { k.box(w + 0.18 + (o.blink ? 0.12 : 0), h + 0.06, 0.04, s * x, y - h / 2 - 0.03, z, V.frame, { grad: 0 }); const F = z - 0.021; // white in front, red behind
      k.pane(w * 0.62, h, s * (x - w * 0.2), y, F, 0, -1, d > 0 ? 0xfff4d2 : 0xd8402c, { part: d > 0 ? Part.Lamp : Part.Brake, edge: false, lift: 0.004 }).pane(w * 0.34, h, s * (x + w * 0.34), y, F, 0, -1, d > 0 ? 0xe9eef2 : 0xb8301f, { part: Part.Lamp, edge: false, lift: 0.004 });
      if (o.blink) { const bx = s * (x + w * 0.5 + 0.09); k.pane(0.1, h, bx, y, F, 0, -1, 0x9a6a2c, { part: Part.Plain, edge: false, lift: 0.004 }); const q = (s * d) as 1, sec = this.sec(0); this.on(this.bone(`i${q}${d}`, () => blinker(section(sec), q)), () => k.pane(0.1, h, bx, y, F, 0, -1, C.amber, { part: Part.Glow, edge: false, lift: 0.01 })); } });
  }
  model(more: Partial<Model> = {}): Model { return { body: this.k, glass: this.g, signs: this.signs, sections: this.sections, bones: this.bones, places: this.places, ...more }; }
}
