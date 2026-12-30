/**
 * Shapes shared by the trip vehicles. Everything is drawn once for the right-hand side (+x); `Kit.both` and a negative scale give the other one.
 * Walls are thin shells with real openings: coloured skin outside, light lining inside, a dark frame in between, a faint pane.
 */
import { lerp } from '../../core/math';
import { C, Kit, Part, type Look, type P3 } from '../kit';
import type { V2 } from './base';

/** colours of the visitor's own vehicle */
export const V = { body: C.royal, light: C.blue, frame: C.navy, roof: C.white, box: C.clay2, under: 0x3b4557, lining: 0xe9ebec, lining2: 0xc3ccd6, floor: 0x8e9aa8, seat: C.blue, seat2: C.royal, pole: C.amber, dash: 0x4a566a, cloth: 0x7f8da0, plate: 0xf3f4f3 } as const;
export const IN: Look = { part: Part.Cabin, grad: 0 };

/** draws something in both kits on the right-hand side and mirrored on the left */
export const sides = (k: Kit, gl: Kit, f: (s: 1 | -1) => void) => { for (const s of [1, -1] as const) k.at(0, 0, 0, 0, () => (gl === k ? f(s) : gl.at(0, 0, 0, 0, () => f(s), 0, 0, s, 1, 1)), 0, 0, s, 1, 1); };

/** cross-section of a body: half width, heights of lower edge, window sill, head of windows and doors, cornice; the wall leans in by `lean` above the sill */
export interface Form { W: number; y0: number; sill: number; head: number; top: number; lean: number; floor: number; ceil: number; t: number }
export const wallX = (f: Form, y: number) => f.W - (y <= f.sill ? 0 : (f.lean * (y - f.sill)) / (f.top - f.sill));
export interface Hole { a: number; b: number; door?: boolean }
/** rectangle of the right-hand wall looking out (+x) or, with `into`, inside */
export function onWall(k: Kit, f: Form, a: number, b: number, y0: number, y1: number, col: number, o: Look & { d?: number; into?: boolean; lines?: readonly boolean[] } = {}) {
  const X0 = wallX(f, y0) + (o.d ?? 0), X1 = wallX(f, y1) + (o.d ?? 0); if (b - a < 1e-4 || y1 - y0 < 1e-4) return;
  k.face(o.into ? [[X0, y0, a], [X0, y0, b], [X1, y1, b], [X1, y1, a]] : [[X0, y0, b], [X0, y0, a], [X1, y1, a], [X1, y1, b]], col, { grad: 0, y: [f.y0, f.sill], ...o });
}
/** one side wall from z0 to z1. `holes` in order from front to back; doors go down to the sill of the body */
export function wall(k: Kit, gl: Kit, f: Form, z0: number, z1: number, holes: readonly Hole[], o: { arches?: readonly (readonly [z: number, r: number])[]; seam?: number; skin?: number; low?: number; frame?: number; lining?: boolean; stripe?: number /* height of the line in the colour of the route */; panel?: readonly [y0: number, y1: number] /* lighter fields below it */ } = {}) {
  const skin = o.skin ?? V.body, low = o.low ?? skin, fr = o.frame ?? V.frame, d = -f.t, doors = holes.filter((h) => h.door), arch = o.arches ?? [], inn = o.lining !== false;
  // below the windows: panels between doors and wheels
  let z = z0; for (const h of [...doors, { a: z1, b: z1 }]) {
    let u = z; for (const [c, r] of [...arch.filter(([c]) => c > z && c < h.a), [h.a, 0] as const]) { const e = c - r, n = Math.max(1, Math.round((e - u) / (o.seam ?? 2.1))); for (let i = 0; i < n; i++) { const a = lerp(u, e, i / n), b = lerp(u, e, (i + 1) / n); onWall(k, f, a, b, f.y0, f.sill, low, { grad: 0.16 }); if (o.panel && b - a > 0.9) onWall(k, f, a + 0.1, b - 0.1, o.panel[0], o.panel[1], V.light, { d: 0.006 }); } u = c + r; if (r) arches(k, f, c, r, low); }
    if (inn) onWall(k, f, z, h.a, f.floor, f.sill, V.lining2, { ...IN, d, into: true, edge: false }); z = h.b;
  }
  // between them, and the band above
  z = z0; for (const h of [...holes, { a: z1, b: z1 }]) { onWall(k, f, z, h.a, f.sill, f.head, skin); if (inn) onWall(k, f, z, h.a, f.sill, f.head, V.lining, { ...IN, d, into: true }); z = h.b; }
  onWall(k, f, z0, z1, f.head, f.top, skin); if (inn) onWall(k, f, z0, z1, f.head, Math.min(f.ceil, f.top), V.lining, { ...IN, d, into: true, edge: false });
  if (o.stripe) { z = z0; for (const h of [...doors, { a: z1, b: z1 }]) { onWall(k, f, z, h.a, o.stripe, o.stripe + 0.07, 0xffffff, { part: Part.Tint, d: 0.004, edge: false }); z = h.b; } }
  for (const h of holes) {
    const y = h.door ? f.y0 : f.sill, x0 = wallX(f, y), x1 = wallX(f, f.head), q: Look = { edge: false, grad: 0 };
    k.face([[x0, y, h.a], [x0 + d, y, h.a], [x1 + d, f.head, h.a], [x1, f.head, h.a]], fr, q).face([[x0 + d, y, h.b], [x0, y, h.b], [x1, f.head, h.b], [x1 + d, f.head, h.b]], fr, q).face([[x1 + d, f.head, h.a], [x1 + d, f.head, h.b], [x1, f.head, h.b], [x1, f.head, h.a]], fr, q);
    if (!h.door) { k.face([[x0 + d, y, h.b], [x0 + d, y, h.a], [x0, y, h.a], [x0, y, h.b]], fr, q); onWall(gl, f, h.a, h.b, f.sill, f.head, C.glass, { d: d * 0.4, edge: false }); }
  }
}
/** wheel arch cut into the panel below the windows, with a dark box behind it */
export function arches(k: Kit, f: Form, c: number, r: number, col: number, look: Look = {}) {
  const N = 6, yc = f.y0 + 0.16, P = (i: number): V2 => { const a = Math.PI * (1 - i / N); return [c + Math.cos(a) * r, i === 0 || i === N ? f.y0 : yc + Math.sin(a) * (r - 0.1)]; }, X = f.W, D = X - 0.42;
  for (let i = 0; i < N; i++) { const [a, ya] = P(i), [b, yb] = P(i + 1); if (b - a > 1e-3) k.face([[X, yb, b], [X, ya, a], [X, f.sill, a], [X, f.sill, b]], col, { grad: 0.16, y: [f.y0, f.sill], lines: [true, i === 0, true, i === N - 1], ...look }); k.face([[X, ya, a], [X, yb, b], [D, yb, b], [D, ya, a]], V.under, { edge: false }); }
  k.face([[D, f.y0, c + r], [D, f.y0, c - r], [D, yc + r - 0.1, c - r], [D, yc + r - 0.1, c + r]], V.under, { edge: false });
}

/** Front or rear end: a sheet over the outline (x, z, share of the rake) and the levels (y, how far it falls back). `cell` names what fills a field */
export interface EndDef { plan: readonly (readonly [x: number, z: number, k: number])[]; levels: readonly (readonly [y: number, dz: number])[]; cell(i: number, j: number): number | 'pane' | null; lining?: number; /** paint for the white fields */ part?: Part }
export function end(k: Kit, gl: Kit, f: Form, e: EndDef) {
  const P = (i: number, j: number, t: number): P3 => { const [x, z, q] = e.plan[i], [y, dz] = e.levels[j]; return [(x * wallX(f, y)) / f.W * (1 - t / f.W), y, z + dz * q + t]; };
  for (let j = 0; j < e.levels.length - 1; j++) for (let i = 0; i < e.plan.length - 1; i++) {
    const c = e.cell(i, j); if (c === null) continue; const q = [P(i + 1, j, 0), P(i, j, 0), P(i, j + 1, 0), P(i + 1, j + 1, 0)] as const;
    if (c === 'pane') { gl.face([P(i + 1, j, 0.02), P(i, j, 0.02), P(i, j + 1, 0.02), P(i + 1, j + 1, 0.02)], C.glass, { edge: false }); // thin dark posts and rails around it
      k.beam(P(i, j, 0.025), P(i, j + 1, 0.025), 0.05, V.frame, { edge: false }).beam(q[1], q[0], 0.05, V.frame, { edge: false }); if (i === e.plan.length - 2) k.beam(P(i + 1, j, 0.025), P(i + 1, j + 1, 0.025), 0.05, V.frame, { edge: false }); continue; }
    k.face(q, c, { part: c === 0xffffff ? e.part : undefined, grad: j ? 0 : 0.16, y: [e.levels[j][0], e.levels[j + 1][0]] }); if (e.lining !== undefined && e.levels[j + 1][0] > f.floor) k.face([P(i, j, f.t), P(i + 1, j, f.t), P(i + 1, j + 1, f.t), P(i, j + 1, f.t)], e.lining, { ...IN, edge: false });
  }
}
/** white slab on top; outline = plan of the front and of the rear end, drawn in a little */
export function roof(k: Kit, f: Form, plan: readonly V2[], h = 0.14, col: number = V.roof) {
  const s = wallX(f, f.top) / f.W; k.prism(plan.map(([x, z]) => [x * s * 0.985, z] as const).reverse(), f.top - 0.02, h, col, { grad: 0.08 });
}
/** floor with a dark underside, and the ceiling with its two light lines */
export function decks(k: Kit, f: Form, z0: number, z1: number, o: { lamps?: boolean; ceil?: readonly [number, number]; w?: number; /** narrower floor under a rounded nose, to z with half width w */ nose?: readonly [z: number, w: number] } = {}) {
  const X = (o.w ?? f.W) - f.t, U = wallX(f, f.ceil) - f.t, [c0, c1] = o.ceil ?? [z0, z1];
  k.face([[-X, f.floor, z1], [X, f.floor, z1], [X, f.floor, z0], [-X, f.floor, z0]], V.floor, { ...IN, edge: false }).face([[-X, f.y0 + 0.02, z0], [X, f.y0 + 0.02, z0], [X, f.y0 + 0.02, z1], [-X, f.y0 + 0.02, z1]], V.under, { edge: false });
  if (o.nose) { const [z, w] = o.nose; k.face([[-X, f.floor, z0], [X, f.floor, z0], [w, f.floor, z], [-w, f.floor, z]], V.floor, { ...IN, edge: false }).face([[-w, f.y0 + 0.02, z], [w, f.y0 + 0.02, z], [X, f.y0 + 0.02, z0], [-X, f.y0 + 0.02, z0]], V.under, { edge: false }); }
  k.face([[-U, f.ceil, c0], [U, f.ceil, c0], [U, f.ceil, c1], [-U, f.ceil, c1]], V.lining, { ...IN, edge: false });
  if (o.lamps !== false) k.both((s) => k.face([[s * U * 0.62 - 0.07, f.ceil - 0.012, c0 + 0.5], [s * U * 0.62 + 0.07, f.ceil - 0.012, c0 + 0.5], [s * U * 0.62 + 0.07, f.ceil - 0.012, c1 - 0.5], [s * U * 0.62 - 0.07, f.ceil - 0.012, c1 - 0.5]], 0xffffff, { part: Part.Glow, edge: false }));
}

/** Half a door on the right-hand side, closed: from the jamb at `a` to the middle at `b`; frame, long pane, amber handle. `k.bone` moves it, `gl.bone` too */
export function leaf(k: Kit, gl: Kit, f: Form, a: number, b: number, col: number = V.light, o: { d?: number; y0?: number } = {}) {
  const z0 = Math.min(a, b) + 0.006, z1 = Math.max(a, b) - 0.006, d = o.d ?? -0.018, D = d - 0.036, y0 = o.y0 ?? f.y0 + 0.03, y1 = f.head - 0.012, s = 0.075, g0 = y0 + 0.24, g1 = y1 - 0.1, q = { d }, i = { ...IN, d: D, into: true, edge: false };
  for (const [u, v, p, r] of [[z0, z1, y0, g0], [z0, z1, g1, y1], [z0, z0 + s, g0, g1], [z1 - s, z1, g0, g1]]) { onWall(k, f, u, v, p, r, col, q); onWall(k, f, u, v, p, r, col, i); }
  const x0 = wallX(f, y0), x1 = wallX(f, y1); k.face([[x0 + D, y0, z0], [x0 + d, y0, z0], [x1 + d, y1, z0], [x1 + D, y1, z0]], V.frame, { edge: false }).face([[x0 + d, y0, z1], [x0 + D, y0, z1], [x1 + D, y1, z1], [x1 + d, y1, z1]], V.frame, { edge: false });
  onWall(gl, f, z0 + s, z1 - s, g0, g1, C.glass, { d: (d + D) / 2, edge: false }); const h = b > a ? z1 - 0.12 : z0 + 0.12, xm = wallX(f, f.sill) + D - 0.05; k.box(0.03, 0.7, 0.03, xm, f.sill - 0.2, h, V.pole, { ...IN, edge: false, skip: 'tb' });
}
/** a seat or a bench for people looking towards heading h, floor at y; seat top 0.46 above it */
export function seat(k: Kit, x: number, y: number, z: number, h: number, w = 0.46, o: { high?: boolean; foot?: boolean; col?: number } = {}) {
  const c = o.col ?? V.seat; k.at(x, y, z, -h, () => { k.box(w, 0.1, 0.44, 0, 0.36, -0.02, c, { ...IN, skip: 'b' }); k.at(0, 0.42, 0.2, 0, () => k.box(w, o.high ? 0.72 : 0.5, 0.07, 0, 0, 0, c, { ...IN, skip: 'b' }), 0.12); if (o.foot !== false) k.box(w * 0.7, 0.36, 0.08, 0, 0, 0.02, V.dash, { ...IN, edge: false, skip: 'tb' }); });
}
export const pole = (k: Kit, x: number, y0: number, y1: number, z: number) => k.cyl(0.018, 0.018, y1 - y0, x, y0, z, V.pole, { ...IN, seg: 6, caps: false, edge: false });
/** hand rail under the ceiling along the car */
export const rail = (k: Kit, x: number, y: number, z0: number, z1: number) => k.box(0.024, 0.024, z1 - z0, x, y, (z0 + z1) / 2, V.pole, { ...IN, edge: false, skip: 'fa' });
/** glass screen beside a door */
export function screen(k: Kit, gl: Kit, x0: number, x1: number, y: number, z: number, h = 1.25) { k.box(x1 - x0, 0.5, 0.03, (x0 + x1) / 2, y, z, V.lining2, { ...IN }); gl.face([[x0, y + 0.5, z], [x1, y + 0.5, z], [x1, y + h, z], [x0, y + h, z]], C.glass, { edge: false }); }
/** frame of an inside display hanging from the ceiling */
export const hang = (k: Kit, x: number, y: number, z: number, w: number, h: number, ceil: number) => k.box(w + 0.05, h + 0.05, 0.05, x, y - h / 2 - 0.025, z, V.frame, { ...IN, edge: false }).box(0.04, Math.max(0.01, ceil - y - h / 2), 0.04, x, y + h / 2, z, V.frame, { ...IN, edge: false, skip: 'tb' });

/** wheel of a road vehicle standing at y = r around the origin of its bone */
export function tyre(k: Kit, r: number, w: number, side: 1 | -1, seg = 16) { k.cyl(r, r, w, 0, 0, 0, C.black, { axis: 'x', seg, grad: 0 }).cyl(r * 0.56, r * 0.56, 0.03, side * (w / 2 + 0.005), 0, 0, C.clay2, { axis: 'x', seg: 12, grad: 0 }).cyl(r * 0.24, r * 0.2, 0.05, side * (w / 2 + 0.03), 0, 0, C.shade, { axis: 'x', seg: 5, sharp: true, grad: 0 }); }
/** two axles in a frame, under a rail vehicle; coordinates of the vehicle */
export function truck(k: Kit, z: number, wb: number, r: number, x = 0.98) {
  k.both((s) => { k.box(0.14, 0.2, wb + 0.9, s * x, r - 0.02, z, V.under, { skip: 't' }); for (const e of [-1, 1]) k.cyl(r, r, 0.12, s * 0.75, r, z + (e * wb) / 2, C.shade, { axis: 'x', seg: 12, grad: 0 }); k.box(0.16, 0.12, 0.5, s * x, r + 0.17, z, C.shade, { skip: 'b' }); }); k.box(1.7, 0.16, 0.4, 0, r + 0.02, z, V.under, { edge: false, skip: 'lr' });
}
/** folding bellows between two sections: a dark tunnel, light inside, attached to the section in front */
export function bellows(k: Kit, f: Form, z0: number, z1: number, hw: number, head: number) {
  const X = f.W - 0.14, Y = f.top - 0.1, n = Math.max(2, Math.round((z1 - z0) / 0.16)); for (let i = 0; i < n; i++) { const a = lerp(z0, z1, i / n), b = lerp(z0, z1, (i + 1) / n), c = (a + b) / 2, e = i % 2 ? 0.05 : 0; k.both((s) => k.box(0.06, Y - f.y0 - 0.1, b - a, s * (X - e), f.y0 + 0.1, c, V.frame, { grad: 0, skip: 'tb' })); k.box(2 * (X - e), 0.06, b - a, 0, Y - e - 0.03, c, V.frame, { grad: 0, skip: 'lrb' }); }
  k.both((s) => k.face([[s * hw, f.floor, s > 0 ? z0 : z1], [s * hw, f.floor, s > 0 ? z1 : z0], [s * hw, head, s > 0 ? z1 : z0], [s * hw, head, s > 0 ? z0 : z1]], V.lining2, IN)); k.face([[-hw, head, z0], [hw, head, z0], [hw, head, z1], [-hw, head, z1]], V.lining2, IN).face([[-hw, f.floor + 0.004, z1], [hw, f.floor + 0.004, z1], [hw, f.floor + 0.004, z0], [-hw, f.floor + 0.004, z0]], V.seat2, IN);
}
/** wall across the car with a passage; seen from +z when dir = 1. The outside of the same wall is `out` */
export function portal(k: Kit, f: Form, z: number, hw: number, head: number, dir: 1 | -1, out?: number) {
  const X = f.W - f.t, U = wallX(f, f.ceil) - f.t, F = (x0: number, x1: number, y0: number, y1: number, u0 = x0, u1 = x1, c: number = V.lining, o: Look = IN, d = dir) => k.face(d > 0 ? [[x0, y0, z], [x1, y0, z], [u1, y1, z], [u0, y1, z]] : [[x1, y0, z], [x0, y0, z], [u0, y1, z], [u1, y1, z]], c, { ...o });
  F(-X, -hw, f.floor, f.ceil, -U, -hw); F(hw, X, f.floor, f.ceil, hw, U); F(-hw, hw, head, f.ceil);
  if (out !== undefined) { const Q = wallX(f, f.top), z1 = z - dir * 0.03, was = z; z = z1; F(-f.W, -hw, f.y0, f.top, -Q, -hw, out, { grad: 0 }, -dir as 1); F(hw, f.W, f.y0, f.top, hw, Q, out, { grad: 0 }, -dir as 1); F(-hw, hw, head, f.top, -hw, hw, out, { grad: 0 }, -dir as 1); F(-hw, hw, f.y0, f.floor, -hw, hw, out, { grad: 0 }, -dir as 1); z = was; }
}
/** flat boxes on the roof */
export const topBox = (k: Kit, y: number, z: number, w: number, h: number, l: number, col: number = V.box) => k.box(w, h, l, 0, y, z, col, { skip: 'b', taper: [0.94, 0.97] });
/** round fan in the lid of a roof box */
export const fan = (k: Kit, x: number, y: number, z: number, r = 0.34) => k.cyl(r, r, 0.05, x, y, z, V.under, { seg: 12, grad: 0 }).cyl(r * 0.3, r * 0.3, 0.07, x, y, z, C.clay2, { seg: 6, edge: false });
/** pantograph: two bent arms and the contact strip, base at y */
export function pantograph(k: Kit, y: number, z: number, h = 0.95) { k.box(0.9, 0.12, 1.0, 0, y, z, V.under, { skip: 'b' }); k.both((s) => k.beam([s * 0.3, y + 0.12, z + 0.4], [s * 0.18, y + h * 0.55, z - 0.7], 0.05, C.coral, { edge: false }).beam([s * 0.18, y + h * 0.55, z - 0.7], [s * 0.3, y + h, z + 0.2], 0.04, C.coral, { edge: false })); k.box(1.5, 0.05, 0.28, 0, y + h, z + 0.2, V.frame); }
/** driver's desk across the front and a chair; `dx` = where he sits */
export function cab(k: Kit, f: Form, z: number, dx: number, w: number, o: { desk?: number; chair?: boolean } = {}) { const h = o.desk ?? 0.72; k.box(w, h, 0.42, 0, f.floor, z, V.dash, { ...IN, taper: [1, 0.72], shift: 0.02 }); k.box(0.5, 0.05, 0.26, dx, f.floor + h, z + 0.02, C.sky, { part: Part.Glow, edge: false }); if (o.chair !== false) seat(k, dx, f.floor, z + 0.78, 0, 0.48, { high: true, col: V.dash }); }
