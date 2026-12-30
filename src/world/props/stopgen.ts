/**
 * Transit stop architecture, generic designs only. Built facing +Z (= towards lane, track or water; the passenger stands at the
 * origin), then turned so that the front is -Z. No three.js, no DOM.
 */
import { TAU } from '../../core/math';
import { add, arc, Mesh, mix, roundRect, shade, type Geo, type V3 } from './mesh';
import { bin, Code, P, slat, ticketMachine } from './propgen';
import { art, Art } from './propatlas-uv';
import type { PropStyle } from './regions';
import { climb, type ClimbOpt } from './climbgen';

/** printed areas of a stop's slot in the sign atlas, px: x, y, w, h (slot 512 x 256) */
export const enum Part { Name, Flag, Lines, Word, Low }
export const PARTS: Record<Part, [number, number, number, number]> = { [Part.Name]: [0, 0, 512, 96], [Part.Flag]: [0, 96, 128, 160], [Part.Lines]: [128, 96, 384, 160], [Part.Word]: [128, 96, 384, 80], [Part.Low]: [128, 176, 384, 80] };
export interface StopGeo { solid: Geo; glass: Geo | null; signs: Geo /* uv 0..1 inside a part, fx.x = Part, fx.y = lit */; pit?: Geo; lid?: V3[]; lights: number[] /* x,y,z of ground point, height, radius (model space) */ }
export interface StopColors { main: number; accent: number }

export class Kit {
  readonly s: P; readonly g: Mesh; readonly t: Mesh; readonly lights: number[] = [];
  constructor(readonly mid: boolean, readonly st: PropStyle, readonly c: StopColors, v = 0, seed = 7) { this.s = new P(mid, st, v, seed); this.g = new Mesh(); this.t = new Mesh(); for (const m of [this.s, this.g, this.t]) m.rotY(Math.PI); this.g.paint(0xcfe6e6); }
  at(x: number, y: number, z: number, ry: number, f: () => void) { const all = [this.s, this.g, this.t]; for (const m of all) m.push().move(x, y, z).rotY(ry); f(); for (const m of all) m.pop(); return this; }
  /** sign area looking to +Z; two = also readable from behind */
  sign(part: Part, w: number, h: number, x: number, y: number, z: number, lit = 0.6, two = 0) { this.t.fx(part, lit, 0, 0).push().move(x, y, z).panel(w, h, [0, 0, 1, 1]).pop(); if (two) this.t.push().move(x, y, z - two).rotY(Math.PI).panel(w, h, [0, 0, 1, 1]).pop(); return this; }
  pane(w: number, h: number, x: number, y: number, z: number) { this.g.push().move(x, y, z).cube(w, h, 0.012).pop(); return this; }
  done(): StopGeo { return { solid: this.s.geo(), glass: this.g.verts ? this.g.geo() : null, signs: this.t.geo(), lights: this.lights }; }
}
const STEEL = 0x4a5156, INOX = 0xb4b9bc, CONC = 0xb7b2a8, YELLOW = 0xe6bd3a;

/** pole with a square flag, line plates and a timetable case; x = position along the kerb */
function pole(k: Kit, x: number, z: number) {
  const { s, mid, c } = k; s.m(STEEL, 0.45, 0.45).push().move(x, 0, z); if (mid) s.move(0, -0.4, 0).post(0.04, 0.04, 3.3); else s.lathe([[0.045, -0.4], [0.045, 0]], 12).lathe([[0.09, 0], [0.09, 0.02], [0.045, 0.035], [0.04, 2.92], [0.025, 2.95], [0, 2.955]], 14); s.pop();
  const y = 2.6, w = 0.44, h = 0.55; s.m(c.main, 0.4, 0.1).push().move(x + (w / 2 + 0.05), y, z - 0.0175).prism(roundRect(w + 0.03, h + 0.03, 0.05, mid ? 1 : 4), 0.035, mid ? 0 : 0.006).pop(); k.sign(Part.Flag, w, h, x + (w / 2 + 0.05), y, z + 0.0185, 0.55, 0.037);
  s.m(STEEL, 0.45, 0.45).push().move(x + 0.33, 2.13, z).cube(0.62, 0.27, 0.03, mid ? 0 : 0.006).pop(); k.sign(Part.Lines, 0.6, 0.25, x + 0.33, 2.13, z + 0.0162, 0.4, 0.0324);
  // timetable case turned to the pavement and to the kerb
  s.m(STEEL, 0.45, 0.45).push().move(x, 1.42, z).cube(0.34, 0.5, 0.055, mid ? 0 : 0.012).pop(); for (const q of [0, Math.PI]) s.push().move(x, 0, z).rotY(q).pic(0.29, 0.44, 0, 1.42, 0.0285, art(Art.Timetable), 0xffffff, 0.25, 0.25).pop();
}
/** @param dir +1 when vehicles pass from the passenger's left to the right (right-hand traffic): the pole then marks the left end, in the picture with the coming bus and not in front of the camera, which looks from the right */
export function busStop(mid: boolean, st: PropStyle, c: StopColors, o: { shelter: boolean; bench: boolean; dir: number; variant: number; back?: number /* shelter or seat centre behind the passenger */ }): StopGeo {
  const k = new Kit(mid, st, c, o.variant, 21), B = -(o.back ?? (o.shelter ? 1.55 : 1.2)); pole(k, o.dir * 2.95, 0.32); if (o.shelter) k.at(o.dir * 0.35, 0, B, 0, () => shelter(k, 4.1, 1.4, o.variant)); else if (o.bench) k.at(o.dir * 0.2, 0, B, 0, () => seat(k, 1.7)); return k.done();
}
function seat(k: Kit, L: number) {
  const { s, mid } = k; s.m(STEEL, 0.45, 0.45); for (const x of [-L * 0.36, L * 0.36]) s.push().move(x, -0.2, 0).box(0.06, 0.63, 0.3, mid ? 0 : 0.01).pop(); if (mid) slat(s, L, 0.03, 0.38, 0, 0.45, 0, 0, 0xa87a50); else for (let i = 0; i < 4; i++) slat(s, L, 0.03, 0.086, 0, 0.45, 0.14 - i * 0.094, 0, 0xa87a50); if (!mid) { s.metal(INOX); for (let i = 0; i <= 2; i++) s.tube([[(-0.5 + i / 2) * (L - 0.08), 0.46, 0.16], [(-0.5 + i / 2) * (L - 0.08), 0.64, 0.17], [(-0.5 + i / 2) * (L - 0.08), 0.65, -0.12], [(-0.5 + i / 2) * (L - 0.08), 0.46, -0.16]], 0.013, 7); }
}
/** W x D shelter centred at the origin, open to +Z */
function shelter(k: Kit, W: number, D: number, variant: number, H = 2.5) {
  const { s, mid, c, st } = k, b = mid ? 0 : 0.012, bays = Math.max(2, Math.round(W / 1.35)), frame = variant ? shade(c.main, 0.62) : STEEL; s.m(frame, 0.42, 0.45);
  for (const x of [-W / 2 + 0.05, W / 2 - 0.05]) { s.push().move(x, -0.4, -D / 2 + 0.05).box(0.08, H + 0.38, 0.08, b).pop(); s.push().move(x, -0.4, D / 2 - 0.28).box(0.07, H + 0.38, 0.07, b).pop(); if (!mid) s.push().move(x, 0, -D / 2 + 0.05).box(0.16, 0.02, 0.16, 0.005).pop().push().move(x, 0, D / 2 - 0.28).box(0.15, 0.02, 0.15, 0.005).pop(); }
  if (!mid) for (let i = 1; i < bays; i++) s.push().move(-W / 2 + 0.05 + ((W - 0.1) * i) / bays, 0, -D / 2 + 0.05).box(0.045, H, 0.05, 0.008).pop(); for (const y of [0.14, H - 0.08]) s.push().move(0, y, -D / 2 + 0.05).cube(W - 0.1, 0.05, 0.05, b).pop();
  // roof: flat slab with a lit fascia, or a barrel vault
  if (!variant) { s.m(shade(frame, 0.9), 0.5, 0.3).push().move(0, H, 0.06).box(W + 0.34, 0.16, D + 0.34, mid ? 0 : 0.03).pop(); s.m(0xe9ebe9, 0.6).push().move(0, H - 0.002, 0.06).rotX(Math.PI / 2).panel(W + 0.2, D + 0.2).pop(); s.m(c.main, 0.4).push().move(0, H + 0.08, D / 2 + 0.2345).panel(W + 0.26, 0.13).pop(); s.m(frame, 0.45, 0.4).push().move(0, H + 0.16, D / 2 + 0.14).box(2.3, 0.4, 0.09, b).pop(); k.sign(Part.Name, 2.2, 0.36, 0, H + 0.36, D / 2 + 0.186, 0.8, 0.092); }
  else { const n = mid ? 4 : 10, A = arc([0, H - 0.42, 0.04], [0, 0, 1], [0, 1, 0], 0.98, 0.62, Math.PI - 0.62, n); for (const [e, inn] of [[0, false], [-0.02, true]] as const) { s.m(inn ? 0xdfe6e4 : shade(c.main, 0.95), 0.35, 0.1); for (let i = 0; i < n; i++) { const p = A[i], q = A[i + 1], X = W / 2 + 0.18, y = e * 1.6, f: V3[] = [[-X, p[1] + y, p[2]], [X, p[1] + y, p[2]], [X, q[1] + y, q[2]], [-X, q[1] + y, q[2]]]; if (inn) f.reverse(); s.face(f); } } s.m(frame, 0.42, 0.45); for (const x of mid ? [-W / 2, W / 2] : Array.from({ length: bays + 1 }, (_, i) => -W / 2 + (W * i) / bays)) s.tube(A.map((p) => [x, p[1] - 0.03, p[2]] as V3), 0.022, mid ? 3 : 6); s.push().move(0, H + 0.02, D / 2 + 0.12).cube(2.3, 0.34, 0.07, b).pop(); k.sign(Part.Name, 2.2, 0.3, 0, H + 0.02, D / 2 + 0.156, 0.8, 0.072); }
  s.m(0xfff4e0, 0.3, 0, 3).push().move(0, H - 0.006, 0).rotX(Math.PI / 2).panel(W * 0.8, 0.07).pop(); k.lights.push(0, 0, 0, 2.3, 3.4);
  // glass back wall with a privacy band, two glass ends, one lit poster case in the back wall: across the end of the shelter it filled a third of the picture for whoever looks along the pavement
  for (let i = 0; i < bays; i++) k.pane((W - 0.1) / bays - 0.06, H - 0.36, -W / 2 + 0.05 + ((W - 0.1) * (i + 0.5)) / bays, H / 2 + 0.03, -D / 2 + 0.05); for (const x of [-1, 1]) k.at(x * (W / 2 - 0.05), 0, -0.14, Math.PI / 2, () => k.pane(D - 0.5, H - 0.36, 0, H / 2 + 0.03, 0));
  if (!mid) { s.m(0xf3f6f4, 0.7); for (let i = 0; i < bays; i++) for (let q = 0; q < 9; q++) { const x = -W / 2 + 0.2 + ((W - 0.1) * i) / bays + q * 0.12; if (x < -W / 2 + ((W - 0.1) * (i + 1)) / bays - 0.05) for (const r of [0, Math.PI]) s.push().move(x, 1.42, -D / 2 + 0.05).rotY(r).move(0, 0, 0.0075).panel(0.045, 0.045).pop(); } }
  const px = -W / 2 + 0.05 + (W - 0.1) / bays / 2; s.m(STEEL, 0.45, 0.4).push().move(px, 0.22, -D / 2 + 0.05).box(D - 0.42, 1.95, 0.13, mid ? 0 : 0.02).pop(); for (const r of [1, -1]) s.push().move(px, 1.22, -D / 2 + 0.05).rotY(r > 0 ? 0 : Math.PI).pic(D - 0.54, 1.72, 0, 0, 0.067, art(r > 0 ? Art.PosterA : Art.PosterB), 0xffffff, 1.0, 0.15).pop();
  s.m(STEEL, 0.45, 0.4).push().move(W / 2 - 0.85, 1.5, -D / 2 + 0.085).cube(0.84, 0.9, 0.03, b).pop(); s.pic(0.39, 0.8, W / 2 - 1.06, 1.5, -D / 2 + 0.1015, art(Art.MapA), 0xffffff, 0.5, 0.15).pic(0.37, 0.8, W / 2 - 0.65, 1.5, -D / 2 + 0.1015, art(Art.Timetable), 0xffffff, 0.5, 0.15);
  k.at(W * 0.11, 0, -D / 2 + 0.36, 0, () => seat(k, Math.min(2.3, W * 0.55))); void st;
}

/** edge curve in build space (x across, z towards the track, height against the middle) every ~3 m, from +x to -x; straight and level when unknown */
export type Edge = [number, number, number][];
const straight = (L: number, z: number): Edge => Array.from({ length: Math.max(2, Math.ceil(L / 4) + 1) }, (_, i, a = Math.max(2, Math.ceil(L / 4) + 1)) => [L / 2 - (L * i) / (a - 1), z, 0] as Edge[number]);
/** cross-section sweep along the platform edge. rows = [offset behind the edge, height] */
function sweep(s: P, e: Edge, rows: readonly (readonly [number, number])[], flip = false) {
  const n = e.length, N = e.map((_, i) => { const a = e[Math.max(0, i - 1)], b = e[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dz / l, -dx / l] as const; }); // away from the track? edge runs from +x to -x, so this points to +z
  const at = (i: number, r: readonly [number, number]): V3 => [e[i][0] - N[i][0] * r[0], r[1] + e[i][2], e[i][1] - N[i][1] * r[0]];
  for (let q = 0; q + 1 < rows.length; q++) for (let i = 0; i + 1 < n; i++) { const f = [at(i, rows[q]), at(i, rows[q + 1]), at(i + 1, rows[q + 1]), at(i + 1, rows[q])]; s.face(flip ? f.reverse() : f); }
  return { at: (t: number, back: number): { p: V3; ry: number } => { const u = Math.min(n - 1.001, Math.max(0, t * (n - 1))), i = Math.floor(u), A = at(i, [back, 0]), B = at(i + 1, [back, 0]), p = mix(A, B, u - i); return { p, ry: Math.atan2(N[i][0], N[i][1]) }; } };
}
export interface PlatformOpt { edge?: Edge; length: number; width: number; drop: number /* platform top above the ground */; canopy: number /* metres of roof */; tram: boolean; gap: number /* passenger to edge */; legs?: number /* height above the street of a platform on columns */; open?: number[] /* x of the gaps in the railing at the back, where stairs arrive */ }
export function platform(mid: boolean, st: PropStyle, c: StopColors, o: PlatformOpt): StopGeo {
  const k = new Kit(mid, st, c, 0, 33), { s } = k, e = o.edge ?? straight(o.length, o.gap), W = o.width, d = o.drop + 0.5; let L = 0; for (let i = 1; i < e.length; i++) L += Math.hypot(e[i][0] - e[i - 1][0], e[i][1] - e[i - 1][1]);
  const T = o.tram ? 0.035 : 0.018; // a hair above the pavement, in case the platform is level with it
  s.m(CONC, 0.88); const { at } = sweep(s, e, [[0.0, -d], [0.0, T - 0.1], [-0.03, T - 0.1], [-0.03, T]]); s.m(0xe9e6dc, 0.75); sweep(s, e, [[-0.03, T], [0.12, T]]); s.m(CONC, 0.88); sweep(s, e, [[0.12, T], [0.55, T]]); s.m(YELLOW, 0.8); sweep(s, e, [[0.55, T + 0.004], [0.95, T + 0.004]]); s.m(0xa9a398, 0.9); sweep(s, e, [[0.95, T], [W, T]]); s.m(CONC, 0.9); sweep(s, e, [[W, T], [W, -d]]);
  if (!mid) { s.m(shade(YELLOW, 1.12), 0.8); const n = Math.round(L / 0.4); for (let i = 0; i < n; i++) for (const b of [0.65, 0.75, 0.85]) { const q = at((i + 0.5) / n, b); s.push().move(q.p[0], q.p[1] + T + 0.004, q.p[2]).rotY(q.ry).cube(0.28, 0.012, 0.035).pop(); } s.m(0x8f8a80, 0.9); for (let i = 1; i < L / 1.5; i++) { const q = at((i * 1.5) / L, (0.95 + W) / 2); s.push().move(q.p[0], q.p[1] + T + 0.001, q.p[2]).rotY(q.ry).rotX(-Math.PI / 2).panel(0.012, W - 0.95).pop(); } }
  if (o.legs) { s.m(shade(CONC, 0.85), 0.9); sweep(s, e, [[W, -d], [0, -d]]); const n = Math.max(1, Math.round(L / 14)); for (let i = 0; i <= n; i++) { const q = at(0.03 + (0.94 * i) / n, W * 0.55); s.m(CONC, 0.9).push().move(q.p[0], q.p[1] - o.legs - 0.5, q.p[2]).rotY(q.ry).box(0.8, o.legs + 0.5 - d, 0.8, mid ? 0 : 0.06).pop().push().move(q.p[0], q.p[1] - d - 0.55, q.p[2]).rotY(q.ry).box(0.9, 0.56, W * 0.86, mid ? 0 : 0.05).pop(); } }
  // ends: ramps for trams, stairs-free blocks with a gate for trains
  for (const q of [0, 1]) { const E = at(q, W / 2), R = o.tram ? Math.max(1.6, o.drop * 9) : 0.3; s.push().move(...E.p).rotY(E.ry + (q ? -Math.PI / 2 : Math.PI / 2)); s.m(0xa9a398, 0.9).face([[-W / 2, T, 0], [-W / 2, -d + 0.5 - (o.tram ? 0 : 0.0), R], [W / 2, -d + 0.5, R], [W / 2, T, 0]]); s.m(CONC, 0.9).face([[-W / 2, T, 0], [-W / 2, -d, 0], [-W / 2, -d, R], [-W / 2, -d + 0.5, R]]).face([[W / 2, T, 0], [W / 2, -d + 0.5, R], [W / 2, -d, R], [W / 2, -d, 0]]); if (!o.tram) { s.m(STEEL, 0.45, 0.45); for (const x of [-W / 2 + 0.1, 0, W / 2 - 0.1]) s.push().move(x, 0, -0.1).box(0.05, 1.1, 0.05).pop(); for (const y of [0.55, 1.1]) s.push().move(0, y, -0.1).cube(W - 0.1, 0.045, 0.045).pop(); } s.pop(); }
  // railing along the back
  if (o.width > 1.6) { s.m(STEEL, 0.45, 0.45); const n = Math.max(2, Math.round(L / (mid ? 6 : 2))); let last: V3 | null = null; for (let i = 0; i <= n; i++) { const q = at(i / n, W - 0.08), t: V3 = [q.p[0], q.p[1] + 1.05, q.p[2]]; if ((o.tram && Math.abs(i / n - 0.5) < 0.2) || o.open?.some((x) => Math.abs(q.p[0] - x) < 1.6 + L / n / 2)) { last = null; continue; } s.push().move(...q.p).rotY(q.ry).box(0.045, 1.05, 0.045, mid ? 0 : 0.006).pop(); if (last) { s.bar(last, t, 0.05, 0.04); s.bar(add(last, [0, -0.5, 0]), add(t, [0, -0.5, 0]), 0.03, 0.03); if (!mid) s.bar(add(last, [0, -0.87, 0]), add(t, [0, -0.87, 0]), 0.03, 0.03); } last = t; } }
  const put = (t: number, back: number, ry: number, f: () => void) => { const q = at(t, back); k.at(q.p[0], q.p[1] + T, q.p[2], q.ry + ry, f); };
  if (o.tram) { if (W >= 1.9) { put(0.5, W - 0.75, 0, () => shelter(k, Math.min(5.4, L * 0.3), 1.3, 1)); put(0.72, W - 0.42, 0, () => { ticketMachine(s); }); put(0.25, W - 0.35, 0, () => { const v = new P(mid, st, 1, 5); void v; bin(s); }); } }
  else if (o.canopy > 0) { // butterfly roof on Y columns
    const n = Math.max(2, Math.round(o.canopy / 8)); const half = o.canopy / L / 2, back = Math.min(W - 0.6, 2.3), P0: { l: V3; m: V3; r: V3 }[] = []; for (let i = 0; i <= n; i++) { const t = 0.5 - half + (i / n) * half * 2, a = at(t, 0.35).p, b = at(t, back).p, d2 = at(t, W + 0.2).p; P0.push({ l: [a[0], a[1] + 3.75, a[2]], m: [b[0], b[1] + 3.35, b[2]], r: [d2[0], d2[1] + 3.65, d2[2]] }); s.m(STEEL, 0.4, 0.5).push().move(b[0], b[1] - 0.3, b[2]); if (mid) s.post(0.1, 0.08, 3.6); else s.lathe([[0.11, 0], [0.11, 0.35], [0.085, 0.37], [0.075, 3.6]], 12); s.pop(); s.tube([[b[0], b[1] + 2.7, b[2]], add(mix(b, a, 0.7), [0, 3.45, 0])], 0.05, mid ? 3 : 7).tube([[b[0], b[1] + 2.7, b[2]], add(mix(b, d2, 0.7), [0, 3.42, 0])], 0.05, mid ? 3 : 7); if (!mid && i < n && i % 2 === 0) put(t + half / n, back, 0, () => seat(k, 2.0)); }
    for (let i = 0; i < n; i++) { const A = P0[i], B = P0[i + 1]; for (const [a, b, d2, e2] of [[A.l, A.m, B.m, B.l], [A.m, A.r, B.r, B.m]] as V3[][]) { const up = [a, b, d2, e2].map((p) => [p[0], p[1] + 0.12, p[2]] as V3); s.m(shade(c.main, 0.8), 0.5, 0.2).face(up); s.m(0xe3e6e2, 0.6).face([e2, d2, b, a]); } s.m(shade(c.main, 0.62), 0.5, 0.2).bar([A.l[0], A.l[1] + 0.06, A.l[2]], [B.l[0], B.l[1] + 0.06, B.l[2]], 0.05, 0.2).bar([A.r[0], A.r[1] + 0.06, A.r[2]], [B.r[0], B.r[1] + 0.06, B.r[2]], 0.05, 0.2); s.m(0xfff4e0, 0.3, 0, 3).bar(add(mix(A.m, A.l, 0.5), [0, -0.03, 0]), add(mix(B.m, B.l, 0.5), [0, -0.03, 0]), 0.09, 0.03); const g = mix(A.m, B.m, 0.5); k.lights.push(g[0], g[1] - 3.35, g[2], 3.2, 5.5); }
  }
  // name boards on two posts, repeated so that one is always in view from the train
  const boards = o.tram ? [0.12, 0.88] : [0.08, 0.3, 0.5, 0.7, 0.92]; for (const t of boards) if (!o.open?.some((x) => Math.abs(at(t, W).p[0] - x) < 3.4)) put(t, W - 0.3, 0, () => { s.m(STEEL, 0.45, 0.45); const w = o.tram ? 1.9 : 2.6, h = w * 0.1875, y = 2.15; for (const x of [-w / 2 - 0.03, w / 2 + 0.03]) s.push().move(x, 0, 0).box(0.06, y + h / 2 + 0.04, 0.06, mid ? 0 : 0.01).pop(); s.push().move(0, y, 0).cube(w, h + 0.04, 0.05, mid ? 0 : 0.01).pop(); k.sign(Part.Name, w - 0.04, h, 0, y, 0.027, 0.8, 0.054); if (o.tram) { s.m(STEEL, 0.45, 0.45).push().move(0, y - h / 2 - 0.24, 0).cube(1.0, 0.44, 0.04, mid ? 0 : 0.01).pop(); k.sign(Part.Lines, 0.98, 0.41, 0, y - h / 2 - 0.24, 0.0215, 0.5, 0.043); } });
  if (!mid) for (const t of o.tram ? [0.02, 0.98] : [0.02, 0.18, 0.82, 0.98]) put(t, W - 0.25, 0, () => { s.m(STEEL, 0.45, 0.45).lathe([[0.07, 0], [0.055, 0.4], [0.04, 4.2], [0, 4.22]], 10).push().move(0, 4.2, 0.45).cube(0.16, 0.05, 1.0, 0.012).pop(); s.m(0xfff4e0, 0.3, 0, 4).push().move(0, 4.172, 0.6).rotX(Math.PI / 2).panel(0.12, 0.6).pop(); const q = at(t, W - 0.25).p; k.lights.push(q[0], q[1], q[2], 4.1, 6); });
  return k.done();
}

/** floating pontoon with gangway to (gx,gy,gz) in build space (land end), waiting hall and gates */
export function ferryLanding(mid: boolean, st: PropStyle, c: StopColors, land: V3 | null, gap = 1.1): StopGeo {
  const k = new Kit(mid, st, c, 0, 41), { s } = k, W = 17, D = 9.5, zc = gap - D / 2, b = mid ? 0 : 0.03; s.m(0x5c666c, 0.7, 0.3).push().move(0, -1.3, zc).box(W, 1.12, D, b).pop(); s.m(0x9b8468, 0.85).push().move(0, -0.18, zc).box(W + 0.1, 0.18, D + 0.1, b).pop();
  if (!mid) { s.m(0x7d694f, 0.9); for (let i = 1; i < 56; i++) s.push().move(-W / 2 + (i * W) / 56, 0.0015, zc).rotX(-Math.PI / 2).panel(0.014, D).pop(); s.m(0x1b1c1e, 0.85); for (let i = 0; i < 8; i++) s.push().move(-W / 2 + 1 + i * 2.14, -0.42, gap + 0.14).tube(arc([0, 0, 0], [1, 0, 0], [0, 1, 0], 0.3, 0, TAU, 14).slice(0, -1), 0.11, 7, false, true).pop(); }
  s.m(YELLOW, 0.7).push().move(0, 0.003, gap - 0.42).rotX(-Math.PI / 2).panel(W, 0.36).pop(); for (const x of [-W / 2 + 0.9, W / 2 - 0.9]) s.m(0x26292b, 0.5, 0.4).push().move(x, 0, gap - 0.5).lathe([[0.17, 0], [0.15, 0.06], [0.12, 0.3], [0.2, 0.36], [0.2, 0.42], [0, 0.45]], s.s(14)).pop(); for (const x of [-W / 2 + 0.3, W / 2 - 0.3]) for (const z of [zc - D / 2 + 0.4]) s.m(0x7f868a, 0.5, 0.5).push().move(x, -3.5, z).cyl(0.22, 0.22, 5.6, s.s(14)).pop();
  const rail = (a: V3, q: V3) => { const L = Math.hypot(q[0] - a[0], q[2] - a[2]), n = Math.max(1, Math.round(L / (mid ? 4 : 1.5))); s.m(0xf0f1ee, 0.45, 0.2); for (let i = 0; i <= n; i++) { const p = mix(a, q, i / n); s.push().move(...p).box(0.05, 1.05, 0.05, mid ? 0 : 0.006).pop(); } for (const y of mid ? [1.05] : [0.2, 0.48, 0.76, 1.05]) s.tube([[a[0], a[1] + y, a[2]], [q[0], q[1] + y, q[2]]], y > 1 ? 0.028 : 0.014, s.s(6)); };
  const zb = zc - D / 2 + 0.12, X = W / 2 - 0.12; rail([-X, 0, gap - 1.2], [-X, 0, zb]); rail([X, 0, gap - 1.2], [X, 0, zb]); rail([-X, 0, zb], [-5.0, 0, zb]); rail([-2.4, 0, zb], [X, 0, zb]);
  // waiting hall
  k.at(2.6, 0, zc - 1.7, 0, () => { const w = 8.4, d = 4.2, h = 3.0; s.m(shade(c.main, 0.75), 0.45, 0.2); for (const x of [-w / 2, -w / 6, w / 6, w / 2]) for (const z of [-d / 2, d / 2]) s.push().move(x, 0, z).box(0.12, h, 0.12, mid ? 0 : 0.012).pop(); s.push().move(0, 0, -d / 2).box(w, 0.7, 0.1).pop(); for (const x of [-w / 2, w / 2]) s.push().move(x, 0, 0).box(0.1, 0.7, d).pop(); s.m(0xeceae2, 0.6).push().move(0, h, 0.2).box(w + 1.2, 0.2, d + 1.5, mid ? 0 : 0.05).pop(); s.m(c.main, 0.45).push().move(0, h + 0.1, d / 2 + 0.9565).panel(w + 1.1, 0.12).pop(); s.m(shade(c.main, 0.75), 0.45, 0.2).push().move(0, h + 0.2, d / 2 + 0.72).box(4.4, 0.86, 0.12, mid ? 0 : 0.02).pop(); k.sign(Part.Name, 4.3, 0.806, 0, h + 0.63, d / 2 + 0.782, 0.9, 0.124); for (let i = 0; i < 3; i++) { k.pane(w / 3 - 0.14, h - 0.72, -w / 3 + (i * w) / 3, 0.7 + (h - 0.7) / 2, -d / 2); if (i !== 1) k.pane(w / 3 - 0.14, h - 0.02, -w / 3 + (i * w) / 3, h / 2, d / 2); } for (const x of [-w / 2, w / 2]) k.at(x, 0, 0, Math.PI / 2, () => k.pane(d - 0.14, h - 0.72, 0, 0.7 + (h - 0.7) / 2, 0)); for (const x of [-2.6, 0, 2.6]) k.at(x, 0, -d / 2 + 0.5, 0, () => seat(k, 2.2)); s.m(0xfff4e0, 0.3, 0, 3).push().move(0, h - 0.005, 0).rotX(Math.PI / 2).panel(w * 0.8, 0.12).pop(); k.lights.push(2.6, 0, zc - 1.7, 2.8, 6); k.at(w / 2 - 0.8, 0, -d / 2 + 0.4, 0, () => { s.push(); ticketMachine(s); s.pop(); }); });
  // lines board by the water
  k.at(-W / 2 + 2.6, 0, gap - 1.5, 0, () => { s.m(STEEL, 0.45, 0.45); for (const x of [-0.78, 0.78]) s.push().move(x, 0, 0).box(0.06, 2.6, 0.06).pop(); s.push().move(0, 2.2, 0).cube(1.5, 0.66, 0.05).pop(); k.sign(Part.Lines, 1.46, 0.608, 0, 2.2, 0.027, 0.8, 0.054); });
  // gangway: 2.3 m wide, from the pontoon back edge to the land
  const L = land ?? [-3.7, 0.7, zb - 9], a: V3 = [-3.7, 0, zb], dx = L[0] - a[0], dz = L[2] - a[2], len = Math.hypot(dx, dz); if (len > 1.2 && len < 60) {
    const ux = dx / len, uz = dz / len, px = -uz * 1.15, pz = ux * 1.15, dk = (p: V3, w: number, y: number): V3 => [p[0] + px * w, p[1] + y, p[2] + pz * w]; s.m(0x8d9498, 0.6, 0.4).bar([a[0], a[1] - 0.05, a[2]], [L[0], L[1] - 0.05, L[2]], 2.36, 0.12); s.m(0x6f767a, 0.8, 0.2); if (!mid) for (let i = 1; i < len / 0.45; i++) { const p = mix(a, L, (i * 0.45) / len); s.push().move(p[0], p[1] + 0.02, p[2]).rotY(Math.atan2(ux, uz)).cube(2.2, 0.018, 0.035).pop(); } for (const w of [1, -1]) rail(dk(a, w, 0), dk(L, w, 0));
    // ticket gates on the land side
    const G = add(L, [ux * 1.4, 0, uz * 1.4]), ry = Math.atan2(ux, uz); k.at(G[0], G[1], G[2], ry, () => gates(k, 3)); k.lights.push(G[0], G[1], G[2], 3, 4.5); }
  return k.done();
}
/** row of n turnstile lanes across X */
export function gates(k: Kit, n: number) {
  const { s, mid } = k, w = 0.92; for (let i = 0; i <= n; i++) { const x = (i - n / 2) * w; s.m(0xd3d7d8, 0.35, 0.55).push().move(x, -0.3, 0).box(0.24, 1.28, 1.3, mid ? 0 : 0.05).pop(); s.m(0x14181b, 0.4).push().move(x, 0.982, 0.42).rotX(-Math.PI / 2).panel(0.17, 0.3).pop(); s.m(0x28f090, 0.4, 0, 1.6, Code.Always).push().move(x, 0.9835, 0.44).rotX(-Math.PI / 2).panel(0.09, 0.09).pop(); if (!mid && i < n) { s.metal(INOX, 0.3); for (let q = 0; q < 3; q++) { const a = -0.5 + (q * TAU) / 3; s.tube([[x + 0.12, 0.8, 0], [x + 0.12 + Math.max(0.12, Math.cos(a) * 0.5 + 0.2), 0.8 + Math.sin(a) * 0.32, Math.cos(a * 2) * 0.06]], 0.018, 6); } } }
  s.m(STEEL, 0.45, 0.45); for (const x of [-(n / 2) * w - 0.35, (n / 2) * w + 0.35]) s.push().move(x, -0.3, 0).box(0.12, 3.0, 0.12, mid ? 0 : 0.015).pop(); s.push().move(0, 2.72, 0).box(n * w + 0.9, 0.5, 0.16, mid ? 0 : 0.02).pop(); k.sign(Part.Name, 2.5, 0.469, 0, 2.97, 0.082, 0.9, 0.164);
}

export interface MetroOpt { lift: boolean; slope: [number, number]; totem?: boolean /* no room for stairs: only the lit sign column */ }
/** opening of the stairs in the ground, model space: |x| < HOLE[0], HOLE[1] < -z < HOLE[2] */
export const HOLE: V3 = [1.35, 0.35, 6.95];
/**
 * Street entrance to an underground station. The passenger arrives at the origin and walks down towards +Z (build space).
 * `slope` = ground height change per metre along +Z and +X. The pit is drawn before the ground and covered by a depth-only lid.
 */
export function metroEntrance(mid: boolean, st: PropStyle, c: StopColors, o: MetroOpt): StopGeo {
  const k = new Kit(mid, st, c, 0, 51), { s } = k, W = 2.6, L = 6.6, dep = 4.2, gy = (x: number, z: number) => o.slope[0] * z + o.slope[1] * x, stone = 0xb3aca0, b = mid ? 0 : 0.02, z0 = 0.35;
  const pit = new P(mid, st, 0, 1), x1 = W / 2 + 0.11; if (!o.totem) stairs();
  function stairs() {
  pit.rotY(Math.PI); const n = 18, run = (L - 0.3) / n, wall = 0xd9d4c6;
  if (!mid) { for (let i = 0; i < n; i++) { const y = -(i + 1) * (dep / n), z = z0 + i * run, dark = 1 - 0.4 * (i / n); pit.m(shade(0xa39d92, dark), 0.85).face([[-W / 2, y + dep / n, z], [-W / 2, y, z], [W / 2, y, z], [W / 2, y + dep / n, z]]); pit.face([[-W / 2, y, z + run], [W / 2, y, z + run], [W / 2, y, z], [-W / 2, y, z]]); pit.m(YELLOW, 0.8).face([[-W / 2, y + dep / n + 0.002, z - 0.05], [-W / 2, y + dep / n + 0.002, z], [W / 2, y + dep / n + 0.002, z], [W / 2, y + dep / n + 0.002, z - 0.05]]); }
    const zE = z0 + L, zC = zE + 6; pit.m(0x9a948a, 0.8).face([[-W / 2, -dep, zC], [W / 2, -dep, zC], [W / 2, -dep, z0 + n * run], [-W / 2, -dep, z0 + n * run]]);
    for (const x of [-1, 1]) { const f = (hex: number, y0: number, y1: number, za: number, zb: number) => { const q: V3[] = [[x * W / 2, y0, za], [x * W / 2, y0, zb], [x * W / 2, y1, zb], [x * W / 2, y1, za]]; if (x < 0) q.reverse(); pit.m(hex, 0.35).face(q); }; f(wall, -dep, 0.3, z0 - 0.02, zE); f(c.main, -dep * 0.0 - 0.55, -0.3, z0 - 0.02, zE); f(shade(wall, 0.9), -dep, -dep + 2.6, zE, zC); }
    pit.m(shade(wall, 0.85), 0.5).face([[W / 2, -dep + 2.6, zE], [-W / 2, -dep + 2.6, zE], [-W / 2, 0.3, zE], [W / 2, 0.3, zE]]); pit.m(0x8f8b82, 0.8).face([[-W / 2, -dep + 2.6, zE], [W / 2, -dep + 2.6, zE], [W / 2, -dep + 2.6, zC], [-W / 2, -dep + 2.6, zC]]); pit.m(0xfff0d4, 0.4, 0, 1.4, Code.Always).face([[W / 2, -dep, zC], [-W / 2, -dep, zC], [-W / 2, -dep + 2.6, zC], [W / 2, -dep + 2.6, zC]]); pit.face([[-0.3, -dep + 2.59, zE + 0.3], [0.3, -dep + 2.59, zE + 0.3], [0.3, -dep + 2.59, zC], [-0.3, -dep + 2.59, zC]]); pit.m(0xfff0d4, 0.4, 0, 1.1, Code.Always); for (const x of [-1, 1]) pit.push().move(x * (W / 2 - 0.03), -1.3, zE - 1.6).cube(0.05, 0.1, 1.6).pop(); pit.metal(INOX, 0.3); for (const x of [-1, 0, 1]) pit.tube([[x * (W / 2 - 0.12), 0.95, z0], [x * (W / 2 - 0.12), -dep + 0.95, zE - 0.3]], 0.024, 7); }
  // parapet on three sides, following the ground
  const top = 1.0, wallAt = (xa: number, za: number, xb: number, zb: number) => { const N = 1; void N; const ya = gy(xa, za), yb = gy(xb, zb), hor = Math.max(ya, yb) + top; s.m(stone, 0.82); const len = Math.hypot(xb - xa, zb - za), y0 = Math.min(ya, yb) - 0.5; s.push().move((xa + xb) / 2, y0, (za + zb) / 2).rotY(Math.atan2(xb - xa, zb - za)).box(0.22, hor - 0.55 - y0, len + 0.22, b).pop(); s.m(shade(stone, 1.1), 0.75).push().move((xa + xb) / 2, hor - 0.55, (za + zb) / 2).rotY(Math.atan2(xb - xa, zb - za)).box(0.3, 0.06, len + 0.3, b).pop(); s.m(STEEL, 0.4, 0.5); const m = Math.max(1, Math.round(len / (mid ? 3.3 : 1.1))); for (let i = 0; i <= m; i++) s.push().move(xa + ((xb - xa) * i) / m, hor - 0.5, za + ((zb - za) * i) / m).box(0.04, 0.5, 0.04, mid ? 0 : 0.005).pop(); s.tube([[xa, hor + 0.02, za], [xb, hor + 0.02, zb]], 0.028, s.s(7)); k.at((xa + xb) / 2, 0, (za + zb) / 2, Math.atan2(xb - xa, zb - za) + Math.PI / 2, () => k.pane(len - 0.1, 0.42, 0, hor - 0.25, 0)); };
  const zE = z0 + L; wallAt(-x1, z0, -x1, zE); wallAt(x1, z0, x1, zE); wallAt(-x1, zE + 0.11, x1, zE + 0.11);
  // glass canopy on four steel frames, higher at the mouth
  s.m(shade(c.main, 0.55), 0.4, 0.5); const fz = [z0 + 0.5, z0 + 2.6, z0 + 4.6, zE], hz = fz.map((z, i) => 2.75 - i * 0.12 + Math.max(gy(0, z), 0)); fz.forEach((z, i) => { const h = hz[i]; for (const x of [-1, 1]) s.push().move(x * x1, gy(x * x1, z) + 0.3, z).box(0.08, h - gy(x * x1, z) - 0.3, 0.08, mid ? 0 : 0.01).pop(); s.tube(mid ? [[-x1, h, z], [0, h + 0.3, z], [x1, h, z]] : arc([0, h - 1.4, z], [1, 0, 0], [0, 1, 0], Math.hypot(x1, 1.4), Math.atan2(1.4, x1), Math.PI - Math.atan2(1.4, x1), 8), 0.04, s.s(7)); });
  const roof = (z: number, h: number) => arc([0, h - 1.4, z], [1, 0, 0], [0, 1, 0], Math.hypot(x1 + 0.12, 1.45), Math.atan2(1.4, x1 + 0.12), Math.PI - Math.atan2(1.4, x1 + 0.12), mid ? 3 : 8), A = roof(z0 - 0.35, hz[0] + 0.05), B = roof(zE + 0.2, hz[3] + 0.05); for (let i = 0; i + 1 < A.length; i++) k.g.face([A[i], A[i + 1], B[i + 1], B[i]]).face([B[i], B[i + 1], A[i + 1], A[i]]);
  // lit word over the mouth
  s.m(shade(c.main, 0.55), 0.4, 0.4).push().move(0, hz[0] - 0.02, z0 - 0.1).cube(W + 0.3, 0.52, 0.14, mid ? 0 : 0.02).pop(); k.at(0, hz[0] - 0.02, z0 - 0.1, Math.PI, () => { k.sign(Part.Word, 2.2, 0.458, 0, 0, 0.072, 1.6, 0.144); });
  }
  // totem: tall slim column with word, name and lines
  k.at(o.totem ? -0.9 : -x1 - 0.75, gy(-x1 - 0.75, 0.2), 0.2, Math.PI, () => { s.m(shade(c.main, 0.62), 0.4, 0.3).push().move(0, -0.4, 0).box(1.02, 3.75, 0.16, mid ? 0 : 0.025).pop(); k.sign(Part.Word, 0.96, 0.2, 0, 3.12, 0.082, 1.6, 0.164).sign(Part.Name, 0.96, 0.18, 0, 2.86, 0.082, 1.0, 0.164).sign(Part.Low, 0.96, 0.2, 0, 2.6, 0.082, 1.0, 0.164); for (const r of [0, Math.PI]) s.push().rotY(r).pic(0.86, 0.95, 0, 1.6, 0.0815, art(Art.MapB), 0xffffff, 0.7, 0.15).pop(); });
  if (o.lift && !o.totem) k.at(x1 + 1.75, gy(x1 + 1.75, 1.2), 1.3, Math.PI, () => { const w = 1.9, d = 1.9, h = 2.6; s.m(0x6f767a, 0.5, 0.4).push().move(0, -0.5, 0).box(w + 0.1, 0.56, d + 0.1, b).pop(); s.m(STEEL, 0.4, 0.5); for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) s.push().move(x, 0, z).box(0.1, h, 0.1, mid ? 0 : 0.012).pop(); s.push().move(0, h, 0).box(w + 0.35, 0.22, d + 0.35, mid ? 0 : 0.03).pop(); k.pane(w - 0.1, h - 0.1, 0, h / 2 + 0.05, -d / 2); for (const x of [-w / 2, w / 2]) k.at(x, 0, 0, Math.PI / 2, () => k.pane(d - 0.1, h - 0.1, 0, h / 2 + 0.05, 0)); s.metal(0xaeb4b7, 0.32); for (const x of [-0.28, 0.28]) s.push().move(x, 0.06, d / 2 - 0.02).box(0.54, 2.12, 0.04, mid ? 0 : 0.006).pop(); for (const x of [-0.75, 0.75]) s.push().move(x, 0.06, d / 2 - 0.01).box(0.36, 2.12, 0.06).pop(); s.push().move(0, 2.2, d / 2 - 0.01).box(w - 0.1, 0.38, 0.06).pop(); s.m(0x1f4e9e, 0.4, 0, 1.2).push().move(0, 2.38, d / 2 + 0.022).panel(0.5, 0.3).pop(); s.m(0xffffff, 0.4, 0, 1.4); s.push().move(-0.1, 2.38, d / 2 + 0.024).face([[-0.07, -0.05, 0], [0.07, -0.05, 0], [0, 0.07, 0]]).pop().push().move(0.1, 2.38, d / 2 + 0.024).face([[-0.07, 0.05, 0], [0, -0.07, 0], [0.07, 0.05, 0]]).pop(); s.m(0x28f090, 0.4, 0, 1.5, Code.Always).push().move(0.68, 1.1, d / 2 + 0.022).panel(0.05, 0.05).pop(); s.m(0xfff4e0, 0.3, 0, 2.5).push().move(0, h - 0.005, 0).rotX(Math.PI / 2).panel(1.2, 1.2).pop(); });
  k.lights.push(0, 0, 0.2, 2.5, 5); const out = k.done(), e = 0.045, q = (x: number, z: number): V3 => [-x, gy(x, z) + e, -z], zE = z0 + L; if (!mid && !o.totem) { out.pit = pit.geo(); out.lid = [q(-W / 2 - 0.05, z0), q(W / 2 + 0.05, z0), q(W / 2 + 0.05, zE), q(-W / 2 - 0.05, zE)]; } return out;
}
export function taxiStand(mid: boolean, st: PropStyle, c: StopColors, dir: number): StopGeo {
  const k = new Kit(mid, st, c, 0, 61), { s } = k; k.at(-dir * 1.2, 0, 0.3, 0, () => { s.m(STEEL, 0.45, 0.45).push().move(0, -0.4, 0); s.post(0.045, 0.045, 3.35); s.pop(); s.m(0x1b1c1e, 0.45).push().move(0, 2.75, 0).cube(1.02, 0.34, 0.16, mid ? 0 : 0.03).pop(); k.sign(Part.Word, 0.98, 0.204, 0, 2.75, 0.082, 1.4, 0.164); s.m(0x1b1c1e, 0.5).push().move(0, 2.28, 0).cube(0.4, 0.4, 0.03, mid ? 0 : 0.006).pop(); k.sign(Part.Flag, 0.31, 0.3875, 0, 2.28, 0.0162, 0.6, 0.0324); }); k.lights.push(dir * -1.2, 0, 0.3, 2.6, 2.5); return k.done();
}

export type StopKind = { kind: 'bus'; o: Parameters<typeof busStop>[3] } | { kind: 'platform'; o: PlatformOpt } | { kind: 'ferry'; land: V3 | null; gap: number } | { kind: 'metro'; o: MetroOpt } | { kind: 'taxi'; dir: number } | { kind: 'climb'; o: ClimbOpt };
export type StopRequest = StopKind & { t: 'stop'; mid: boolean; style: PropStyle; colors: StopColors };
export function buildStop(q: StopRequest): StopGeo {
  switch (q.kind) {
    case 'bus': return busStop(q.mid, q.style, q.colors, q.o);
    case 'platform': return platform(q.mid, q.style, q.colors, q.o);
    case 'climb': return climb(q.mid, q.style, q.colors, q.o);
    case 'ferry': return ferryLanding(q.mid, q.style, q.colors, q.land, q.gap);
    case 'metro': return metroEntrance(q.mid, q.style, q.colors, q.o);
    case 'taxi': return taxiStand(q.mid, q.style, q.colors, q.dir);
  }
}
