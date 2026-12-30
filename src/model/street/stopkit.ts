/**
 * What stops look like in the model: white and clay volumes, clear acrylic sheets, a royal-blue roof edge that carries the name. Generic designs only.
 * Built facing +Z (= towards lane, track or water; the waiting passenger stands at the origin), then turned so that the front is -Z.
 * Heights and edges are those the timeline walks and boards on (geo/, journey/): change the looks, not the numbers.
 */
import { TAU } from '../../core/math';
import { C, Kit, Part, type Look, type P3, type SolidArrays } from '../kit';

/** areas of a stop in the picture with all writing, px of its slot (512 x 192) */
export const enum Sign { Name, Flag, Lines }
export const SLOT = [512, 192] as const, AREA: Record<Sign, readonly [x: number, y: number, w: number, h: number]> = { [Sign.Name]: [0, 0, 512, 64], [Sign.Flag]: [0, 64, 128, 128], [Sign.Lines]: [128, 64, 384, 128] };
export interface StopModel { solid: SolidArrays; clear: SolidArrays | null; signs: SolidArrays /* four corners per area, its number in red */ | null; lights: number[] /* x, y, z of the foot, height, radius (model space) */; tris: number }

type V3 = [number, number, number];
const add = (a: P3, b: P3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mix = (a: P3, b: P3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const BLUE = C.royal, WHITE = C.white, SHEET = 0xd6e8ee, STEEL = C.steel, WARM = 0xffe9c4;
const no = { edge: false } as const, side = { skip: 'tb' } as const;

export class StopKit {
  readonly s = new Kit(); readonly g = new Kit(); readonly t = new Kit(); readonly lights: number[] = [];
  constructor(readonly mid: boolean) {}
  at(x: number, y: number, z: number, ry: number, f: () => void, rx = 0): this { this.s.at(x, y, z, ry, () => { this.g.at(x, y, z, ry, () => { this.t.at(x, y, z, ry, f, rx); }, rx); }, rx); return this; }
  box(w: number, h: number, d: number, x: number, y: number, z: number, c: number, o?: Parameters<Kit['box']>[7]): this { this.s.box(w, h, d, x, y, z, c, o); return this; }
  /** clear sheet across x (or z with `turn`), centre and size */
  pane(w: number, h: number, x: number, y: number, z: number, turn = false): this { const u = turn ? 0 : w / 2, v = turn ? w / 2 : 0; this.g.face([[x - u, y - h / 2, z - v], [x + u, y - h / 2, z + v], [x + u, y + h / 2, z + v], [x - u, y + h / 2, z - v]], SHEET); return this; }
  /** writing that looks to +Z; two = thickness of the board, it can then be read from behind as well */
  sign(p: Sign, w: number, x: number, y: number, z: number, two = 0): this { const h = (w * AREA[p][3]) / AREA[p][2]; this.t.pane(w, h, x, y, z, 0, 1, p << 16, { part: Part.Plain, lift: 0.012 }); if (two) this.t.pane(w, h, x, y, z - two, 0, -1, p << 16, { part: Part.Plain, lift: 0.012 }); return this; }
  /** strip of light below a roof */
  strip(w: number, x: number, y: number, z: number, d = 0.08): this { this.s.face([[x - w / 2, y, z - d / 2], [x + w / 2, y, z - d / 2], [x + w / 2, y, z + d / 2], [x - w / 2, y, z + d / 2]], WARM, { part: Part.Lamp, edge: false }); return this; }
  /** light of the stop: foot, height of the lamp, radius */
  light(x: number, y: number, z: number, h: number, r: number): this { this.lights.push(...this.s.where(x, y, z), h, r); return this; }
  done(): StopModel { return { solid: this.s.arrays(), clear: this.g.triangles ? this.g.arrays() : null, signs: this.t.triangles ? this.t.arrays() : null, lights: this.lights, tris: this.s.triangles + this.g.triangles + this.t.triangles }; }
}
type K = StopKit;

/** white slab with a blue rim, open to the eye from below: w x d, underside at y */
function roof(k: K, w: number, d: number, y: number, z = 0, h = 0.2) { k.box(w, h, d, 0, y, z, BLUE, { skip: 'tb', grad: 0 }).box(w - 0.14, 0.04, d - 0.14, 0, y + h - 0.02, z, WHITE, { skip: 'b', grad: 0 }); k.s.face([[-w / 2, y + h, z + d / 2], [w / 2, y + h, z + d / 2], [w / 2, y + h, z - d / 2], [-w / 2, y + h, z - d / 2]], BLUE).face([[-w / 2, y + 0.02, z - d / 2], [w / 2, y + 0.02, z - d / 2], [w / 2, y + 0.02, z + d / 2], [-w / 2, y + 0.02, z + d / 2]], WHITE, no); }
function seat(k: K, L: number) { k.box(L, 0.06, 0.38, 0, 0.42, 0, C.timber); for (const x of [-L * 0.36, L * 0.36]) k.box(0.06, 0.42, 0.3, x, 0, 0, STEEL, side); }
/** W x D shelter centred at the origin, open to +Z */
function shelter(k: K, W: number, D: number, H = 2.5) {
  const X = W / 2 - 0.05, zb = -D / 2 + 0.05, zf = D / 2 - 0.28; for (const x of [-X, X]) for (const z of [zb, zf]) k.box(0.08, H + 0.4, 0.08, x, -0.4, z, STEEL, side);
  roof(k, W + 0.34, D + 0.34, H, 0.06); k.box(2.76, 0.36, 0.07, 0, H + 0.02, D / 2 + 0.19, BLUE, { grad: 0 }); k.sign(Sign.Name, 2.7, 0, H + 0.2, D / 2 + 0.225, 0.07); k.strip(W * 0.75, 0, H + 0.01, 0);
  const n = Math.max(2, Math.round(W / 1.4)), w = (W - 0.18) / n; for (let i = 0; i < n; i++) k.pane(w - 0.05, H - 0.32, -X + 0.04 + w * (i + 0.5), H / 2 + 0.06, zb); if (!k.mid) for (let i = 1; i < n; i++) k.box(0.04, H, 0.04, -X + 0.04 + w * i, 0, zb, STEEL, side); for (const x of [-X, X]) k.pane(D - 0.5, H - 0.32, x, H / 2 + 0.06, -0.12, true);
{ const x = -X + 0.04 + w / 2, z = zb + 0.05; k.box(0.96, 1.24, 0.05, x, 0.8, z, WHITE, { part: Part.Lamp }); k.sign(Sign.Name, 0.94, x, 1.975, z + 0.025, 0.05).sign(Sign.Lines, 0.86, x, 1.68, z + 0.025, 0.05); if (!k.mid) for (let i = 0; i < 4; i++) for (const q of [0.012, -0.062]) k.s.face([[x - 0.38, 1.3 - i * 0.12, z + 0.025 + q], [x + 0.38 - (i % 3) * 0.14, 1.3 - i * 0.12, z + 0.025 + q], [x + 0.38 - (i % 3) * 0.14, 1.34 - i * 0.12, z + 0.025 + q], [x - 0.38, 1.34 - i * 0.12, z + 0.025 + q]].slice()[q > 0 ? 'slice' : 'reverse']() as V3[], C.shade, no); } /* lines and a timetable, lit at night */
  k.light(0, 0, 0.5, 2.3, 4.2); k.at(W * 0.11, 0, -D / 2 + 0.36, 0, () => seat(k, Math.min(2.3, W * 0.55)));
}
/** post with a blue flag, the lines below it */
function pole(k: K, x: number, z: number) {
  k.box(0.07, 3.35, 0.07, x, -0.4, z, STEEL, { skip: 'b' }).box(0.54, 0.54, 0.06, x, 2.36, z, BLUE, { grad: 0 }).box(1.02, 0.36, 0.05, x, 1.92, z, WHITE, { grad: 0 }); k.sign(Sign.Flag, 0.5, x, 2.63, z + 0.03, 0.06).sign(Sign.Lines, 0.99, x, 2.1, z + 0.025, 0.05); if (!k.mid) k.box(0.3, 0.44, 0.05, x, 1.2, z, WHITE, { grad: 0 });
}
/** @param o.dir +1 when vehicles pass from the passenger's left to the right (right-hand traffic): the pole then marks the left end, in the picture with the coming bus and not in front of the camera, which looks from the right */
export interface BusOpt { shelter: boolean; bench: boolean; dir: number; variant: number; back?: number /* shelter or seat centre behind the passenger */ }
function busStop(k: K, o: BusOpt) { const B = -(o.back ?? (o.shelter ? 1.55 : 1.2)); pole(k, o.dir * 2.95, 0.32); if (o.shelter) k.at(o.dir * 0.35, 0, B, 0, () => shelter(k, 4.1, 1.4)); else if (o.bench) k.at(o.dir * 0.2, 0, B, 0, () => seat(k, 1.7)); }

/** edge curve in build space (x across, z towards the track, height against the middle) every ~3 m, from +x to -x; straight and level when unknown */
export type Edge = [number, number, number][];
const straight = (L: number, z: number): Edge => { const n = Math.max(2, Math.ceil(L / 4) + 1); return Array.from({ length: n }, (_, i): Edge[number] => [L / 2 - (L * i) / (n - 1), z, 0]); };
/** cross-section along the platform edge. rows = [offset behind the edge, height] */
function sweeper(s: Kit, e: Edge) {
  const n = e.length, N = e.map((_, i) => { const a = e[Math.max(0, i - 1)], b = e[Math.min(n - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [dz / l, -dx / l] as const; }), P = (i: number, r: readonly [number, number]): V3 => [e[i][0] - N[i][0] * r[0], r[1] + e[i][2], e[i][1] - N[i][1] * r[0]];
  return {
    /** a strip from row a to row b between the points i0 and i1 */
    row(a: readonly [number, number], b: readonly [number, number], col: number, o: Look & { i0?: number; i1?: number } = {}) { const i0 = o.i0 ?? 0, i1 = o.i1 ?? n - 1; for (let i = i0; i < i1; i++) s.face([P(i, a), P(i, b), P(i + 1, b), P(i + 1, a)], col, { ...o, lines: [i === i0, true, i === i1 - 1, true] }); },
    at(t: number, back: number): { p: V3; ry: number } { const u = Math.min(n - 1.001, Math.max(0, t * (n - 1))), i = Math.floor(u); return { p: mix(P(i, [back, 0]), P(i + 1, [back, 0]), u - i), ry: Math.atan2(N[i][0], N[i][1]) }; },
  };
}
export interface PlatformOpt { edge?: Edge; length: number; width: number; drop: number /* platform top above the ground */; canopy: number /* metres of roof */; tram: boolean; gap: number /* passenger to edge */; legs?: number /* height above the street of a platform on columns */; open?: number[] /* x of the gaps in the railing at the back, where stairs arrive */ }
function platform(k: K, o: PlatformOpt) {
  const e = o.edge ?? straight(o.length, o.gap), W = o.width, d = o.drop + 0.5, { row, at } = sweeper(k.s, e), n = e.length, T = o.tram ? 0.035 : 0.018 /* a hair above the pavement, in case the platform is level with it */; let L = 0; for (let i = 1; i < n; i++) L += Math.hypot(e[i][0] - e[i - 1][0], e[i][1] - e[i - 1][1]);
  row([0, -d], [0, T - 0.12], C.clay2); row([0, T - 0.12], [-0.03, T - 0.12], C.clay2, no); row([-0.03, T - 0.12], [-0.03, T], WHITE); row([-0.03, T], [0.14, T], WHITE); row([0.14, T], [0.56, T], C.clay); row([0.56, T], [0.92, T], C.amber); row([0.92, T], [W, T], C.clay); row([W, T], [W, -d], C.clay2);
  if (o.legs) { row([W, -d], [0, -d], C.clay2); const m = Math.max(1, Math.round(L / 14)); for (let i = 0; i <= m; i++) { const q = at(0.03 + (0.94 * i) / m, W * 0.55); k.at(q.p[0], q.p[1], q.p[2], q.ry, () => { k.box(0.8, o.legs! + 0.5 - d, 0.8, 0, -o.legs! - 0.5, 0, WHITE, side).box(0.9, 0.56, W * 0.86, 0, -d - 0.55, 0, WHITE, { grad: 0 }); }); } }
  // ends: ramps for trams, closed for trains
  for (const q of [0, 1]) { const E = at(q, W / 2), R = o.tram ? Math.max(1.6, o.drop * 9) : 0.3, w = W / 2; k.at(...E.p, E.ry + (q ? -Math.PI / 2 : Math.PI / 2), () => { k.s.face([[-w, -d + 0.5, R], [w, -d + 0.5, R], [w, T, 0], [-w, T, 0]], C.clay).face([[-w, -d, 0], [-w, -d, R], [-w, -d + 0.5, R], [-w, T, 0]], C.clay2).face([[w, -d, R], [w, -d, 0], [w, T, 0], [w, -d + 0.5, R]], C.clay2); if (!o.tram) { for (const x of [-w + 0.1, 0, w - 0.1]) k.box(0.05, 1.1, 0.05, x, 0, -0.1, STEEL, { ...side, ...no }); k.box(W - 0.1, 0.06, 0.05, 0, 1.06, -0.1, STEEL, { grad: 0 }).box(W - 0.1, 0.04, 0.04, 0, 0.55, -0.1, STEEL, { ...no, grad: 0 }); } }); }
  if (W > 1.6 && (!k.mid || o.legs)) { const m = Math.max(2, Math.round(L / (k.mid ? 8 : 3))); let last: V3 | null = null; for (let i = 0; i <= m; i++) { const q = at(i / m, W - 0.08), t: V3 = [q.p[0], q.p[1] + 1.05, q.p[2]]; if ((o.tram && Math.abs(i / m - 0.5) < 0.2) || o.open?.some((x) => Math.abs(q.p[0] - x) < 1.6 + L / m / 2)) { last = null; continue; } k.at(...q.p, q.ry, () => k.box(0.05, 1.05, 0.05, 0, 0, 0, STEEL, { ...side, ...no })); if (last) { k.s.beam(last, t, 0.06, STEEL, { skip: 'tb' } as never); if (!k.mid) k.s.beam(add(last, [0, -0.5, 0]), add(t, [0, -0.5, 0]), 0.035, STEEL, { skip: 'tb', edge: false } as never); } last = t; } }
  const put = (t: number, back: number, f: () => void) => { const q = at(t, back); k.at(q.p[0], q.p[1] + T, q.p[2], q.ry, f); };
  if (o.tram) { if (W >= 1.9) put(0.5, W - 0.75, () => shelter(k, Math.min(5.4, L * 0.3), 1.3)); }
  else if (o.canopy > 0) { // flat white roof with a blue edge on a row of posts
    const half = o.canopy / L / 2, i0 = Math.max(0, Math.round((0.5 - half) * (n - 1))), i1 = Math.min(n - 1, Math.max(i0 + 1, Math.round((0.5 + half) * (n - 1)))), y = 3.42, a = 0.3, b = W + 0.2, h = 0.26, back = Math.min(W - 0.6, 2.3), r = { i0, i1, grad: 0 };
    row([a, y + h], [b, y + h], WHITE, r); row([a, y], [a, y + h], BLUE, r); row([b, y + h], [b, y], BLUE, r); row([b, y + 0.02], [a, y + 0.02], WHITE, { ...r, ...no }); for (const [i, s] of [[i0, 1], [i1, -1]] as const) { const p = at(i / (n - 1), a).p, q = at(i / (n - 1), b).p, f: V3[] = [add(p, [0, y, 0]), add(q, [0, y, 0]), add(q, [0, y + h, 0]), add(p, [0, y + h, 0])]; k.s.face(s > 0 ? f.reverse() : f, BLUE); }
    const m = Math.max(2, Math.round(o.canopy / 9)); for (let i = 0; i <= m; i++) { const t = (i0 + 0.4 + ((i1 - i0 - 0.8) * i) / m) / (n - 1); put(t, back, () => { k.box(0.18, y + 0.02, 0.18, 0, -0.02, 0, WHITE, side); if (i < m && i % 2 === 0 && !k.mid) k.at(2.2, 0, 0, 0, () => seat(k, 2)); }); if (i < m) { const q = at(t + 0.5 / m * ((i1 - i0) / (n - 1)), 1.5); k.at(q.p[0], q.p[1] + y + 0.015, q.p[2], q.ry, () => k.strip(Math.min(6, o.canopy / m - 1), 0, 0, 0, 0.12)); k.light(q.p[0], q.p[1], q.p[2], 3.2, 6); } }
  }
  // name boards, repeated so that one is always in view from the train
  for (const t of o.tram ? [0.12, 0.88] : [0.08, 0.3, 0.5, 0.7, 0.92]) if (!o.open?.some((x) => Math.abs(at(t, W).p[0] - x) < 3.4)) put(t, W - 0.3, () => { const w = o.tram ? 2 : 3.2, h = w / 8 + 0.04; for (const x of [-w / 2 + 0.1, w / 2 - 0.1]) k.box(0.06, 2.1, 0.06, x, 0, 0, STEEL, side); k.box(w, h, 0.06, 0, 2.1, 0, BLUE, { grad: 0 }); k.sign(Sign.Name, w - 0.06, 0, 2.1 + h / 2, 0.03, 0.06); if (o.tram) { k.box(1.26, 0.44, 0.05, 0, 1.6, 0, WHITE, { grad: 0 }); k.sign(Sign.Lines, 1.23, 0, 1.82, 0.025, 0.05); } });
  const lamps = Math.min(12, Math.round(L / 15)); if (!k.mid) for (const t of o.tram ? [0.02, 0.98] : o.canopy > 0 || lamps < 4 ? [0.02, 0.18, 0.82, 0.98] : Array.from({ length: lamps }, (_, i) => (i + 0.5) / lamps) /* no roof of its own, or only that of the map: a lamp every 15 m */) put(t, W - 0.25, () => { k.box(0.08, 4.2, 0.08, 0, 0, 0, STEEL, side).box(0.18, 0.06, 1, 0, 4.17, 0.4, STEEL, { grad: 0 }); k.at(0, 4.165, 0.45, Math.PI / 2, () => k.strip(0.8, 0, 0, 0, 0.12)); k.light(0, 0, 0.45, 4.1, o.tram ? 6 : 8); });
}

/** posts with two bars from a to q */
function rail(k: K, a: V3, q: V3) { const n = Math.max(1, Math.round(Math.hypot(q[0] - a[0], q[2] - a[2]) / (k.mid ? 5 : 2))); for (let i = 0; i <= n; i++) k.box(0.05, 1.05, 0.05, ...mix(a, q, i / n), WHITE, { ...side, ...no }); k.s.beam(add(a, [0, 1.05, 0]), add(q, [0, 1.05, 0]), 0.06, WHITE); if (!k.mid) k.s.beam(add(a, [0, 0.55, 0]), add(q, [0, 0.55, 0]), 0.035, WHITE, no); }
/** floating pontoon with a small hall, gangway to `land` (build space, land end), gates behind it */
function ferryLanding(k: K, land: V3 | null, gap = 1.1) {
  const W = 17, D = 9.5, zc = gap - D / 2, zb = zc - D / 2 + 0.12, X = W / 2 - 0.12; k.box(W, 1.12, D, 0, -1.3, zc, C.dark, { grad: 0.3 }).box(W + 0.1, 0.18, D + 0.1, 0, -0.18, zc, C.clay, { grad: 0 }); k.s.face([[-W / 2, 0.006, gap - 0.24], [W / 2, 0.006, gap - 0.24], [W / 2, 0.006, gap - 0.6], [-W / 2, 0.006, gap - 0.6]], C.amber);
  if (!k.mid) for (let i = 0; i < 7; i++) k.box(0.5, 0.75, 0.16, -W / 2 + 1.3 + i * 2.4, -0.85, gap + 0.12, C.ink, { grad: 0 }); for (const x of [-W / 2 + 0.9, W / 2 - 0.9]) k.s.cyl(0.13, 0.19, 0.42, x, 0, gap - 0.5, C.ink, { seg: 8, sharp: true }); for (const x of [-W / 2 + 0.3, W / 2 - 0.3]) k.s.cyl(0.22, 0.22, 5.6, x, -3.5, zc - D / 2 + 0.4, WHITE, { seg: 8 });
  rail(k, [-X, 0, gap - 1.2], [-X, 0, zb]); rail(k, [X, 0, gap - 1.2], [X, 0, zb]); rail(k, [-X, 0, zb], [-5, 0, zb]); rail(k, [-2.4, 0, zb], [X, 0, zb]);
  k.at(2.6, 0, zc - 1.7, 0, () => { const w = 8.4, d = 4.2, h = 3; for (const x of [-w / 2, -w / 6, w / 6, w / 2]) for (const z of [-d / 2, d / 2]) k.box(0.12, h, 0.12, x, 0, z, WHITE, side); k.box(w, 0.7, 0.1, 0, 0, -d / 2, WHITE).box(0.1, 0.7, d, -w / 2, 0, 0, WHITE).box(0.1, 0.7, d, w / 2, 0, 0, WHITE); roof(k, w + 1.2, d + 1.5, h, 0.2, 0.28); k.box(5.1, 0.64, 0.1, 0, h + 0.1, d / 2 + 0.93, BLUE, { grad: 0 }); k.sign(Sign.Name, 5, 0, h + 0.42, d / 2 + 0.98, 0.1);
    for (let i = 0; i < 3; i++) { const x = -w / 3 + (i * w) / 3; k.pane(w / 3 - 0.14, h - 0.74, x, 0.7 + (h - 0.7) / 2, -d / 2); if (i !== 1) k.pane(w / 3 - 0.14, h - 0.1, x, h / 2, d / 2); } for (const x of [-w / 2, w / 2]) k.pane(d - 0.14, h - 0.74, x, 0.7 + (h - 0.7) / 2, 0, true); for (const x of [-2.6, 0, 2.6]) k.at(x, 0, -d / 2 + 0.5, 0, () => seat(k, 2.2)); k.strip(w * 0.8, 0, h + 0.01, 0, 0.12); });
  k.light(2.6, 0, zc - 1.7, 2.8, 7); k.at(-W / 2 + 2.6, 0, gap - 1.5, 0, () => { for (const x of [-0.78, 0.78]) k.box(0.06, 2.5, 0.06, x, 0, 0, STEEL, side); k.box(1.7, 0.6, 0.06, 0, 1.95, 0, WHITE, { grad: 0 }); k.sign(Sign.Lines, 1.66, 0, 2.25, 0.03, 0.06); });
  // gangway: 2.3 m wide, from the back edge of the pontoon to the land
  const L = land ?? [-3.7, 0.7, zb - 9], a: V3 = [-3.7, 0, zb], dx = L[0] - a[0], dz = L[2] - a[2], len = Math.hypot(dx, dz); if (len < 1.2 || len >= 60) return;
  const ux = dx / len, uz = dz / len, off = (p: V3, w: number): V3 => [p[0] - uz * 1.15 * w, p[1], p[2] + ux * 1.15 * w]; k.at(a[0], a[1] - 0.11, a[2], Math.atan2(ux, uz), () => k.box(2.36, 0.12, Math.hypot(len, L[1]), 0, 0, Math.hypot(len, L[1]) / 2, C.clay, { grad: 0 }), -Math.atan2(L[1], len)); for (const w of [1, -1]) rail(k, off(a, w), off(L, w));
  const G = add(L, [ux * 1.4, 0, uz * 1.4]); k.at(...G, Math.atan2(ux, uz), () => gates(k, 3)); k.light(...G, 3, 4.5);
}
/** a row of n ticket gates across x below a beam with the name */
export function gates(k: K, n: number) {
  const w = 0.92, X = (n / 2) * w + 0.35; for (let i = 0; i <= n; i++) { const x = (i - n / 2) * w; k.box(0.24, 1.28, 1.2, x, -0.3, 0, WHITE); k.s.face([[x - 0.07, 0.985, 0.5], [x + 0.07, 0.985, 0.5], [x + 0.07, 0.985, 0.22], [x - 0.07, 0.985, 0.22]], C.cyan, { part: Part.Glow, edge: false }); }
  for (const x of [-X, X]) k.box(0.12, 3, 0.12, x, -0.3, 0, WHITE, side); k.box(X * 2 + 0.2, 0.44, 0.16, 0, 2.7, 0, BLUE, { grad: 0 }); k.sign(Sign.Name, Math.min(3.2, X * 2), 0, 2.92, 0.08, 0.16);
}

/** blue square with the letter of the metro, name and lines below, on one post */
function totem(k: K) { k.box(0.1, 3.7, 0.1, 0, -0.4, -0.02, STEEL, side).box(0.86, 0.86, 0.12, 0, 2.62, 0, BLUE, { grad: 0 }).box(1.7, 0.24, 0.1, 0, 2.3, 0, BLUE, { grad: 0 }).box(1.26, 0.44, 0.08, 0, 1.82, 0, WHITE, { grad: 0 }); k.sign(Sign.Flag, 0.82, 0, 3.05, 0.06, 0.12).sign(Sign.Name, 1.66, 0, 2.42, 0.05, 0.1).sign(Sign.Lines, 1.23, 0, 2.04, 0.04, 0.08); }
export interface MetroOpt { lift: boolean; slope: [number, number]; totem?: boolean /* no room for stairs: only the sign */ }
/** opening of the stairs in the ground, model space: |x| < HOLE[0], HOLE[1] < -z < HOLE[2] */
export const HOLE: V3 = [1.35, 0.35, 6.95];
/** Street entrance to an underground station. The passenger arrives at the origin and walks down towards +Z (build space). `slope` = ground height change per metre along +Z and +X. */
function metroEntrance(k: K, o: MetroOpt) {
  const { s } = k, W = 2.6, L = 6.6, dep = 4.2, z0 = 0.35, zE = z0 + L, x1 = W / 2 + 0.11, gy = (x: number, z: number) => o.slope[0] * z + o.slope[1] * x, X = W / 2;
  if (!o.totem) {
    const n = 18, run = (L - 0.3) / n, zC = zE + 6, room = { grad: 0.35, y: [-dep, 0.3] as const }, in1 = { part: Part.Cabin, edge: false } as const;
    for (let i = 0; i < n; i++) { const y = -(i + 1) * (dep / n), z = z0 + i * run; s.face([[X, y, z], [-X, y, z], [-X, y + dep / n, z], [X, y + dep / n, z]].reverse() as V3[], C.clay2, { part: Part.Cabin }); s.face([[-X, y, z + run], [X, y, z + run], [X, y, z], [-X, y, z]], C.clay, { ...in1, edge: true, lines: [true, false, false, false] }); /* pencil line on the nosing: from above only the treads are seen */ }
    s.face([[-X, -dep, zC], [X, -dep, zC], [X, -dep, z0 + n * run], [-X, -dep, z0 + n * run]], C.clay, in1).face([[X, -dep, zC], [-X, -dep, zC], [-X, -dep + 2.6, zC], [X, -dep + 2.6, zC]], 0xf6ead2, { part: Part.Glow, edge: false }).face([[-X, -dep + 2.6, zE], [X, -dep + 2.6, zE], [X, -dep + 2.6, zC], [-X, -dep + 2.6, zC]], WHITE, in1).face([[X, -dep + 2.6, zE], [-X, -dep + 2.6, zE], [-X, 0.3, zE], [X, 0.3, zE]], WHITE, { part: Part.Cabin, ...room });
    for (const x of [-1, 1]) { const f = (c: number, y0: number, y1: number, za: number, zb: number, q: object, u = X) => { const p: V3[] = [[x * u, y0, za], [x * u, y0, zb], [x * u, y1, zb], [x * u, y1, za]]; if (x < 0) p.reverse(); s.face(p, c, { part: Part.Cabin, ...q }); }; f(WHITE, -dep, 0.3, z0 - 0.02, zE, room); f(WHITE, -dep, -dep + 2.6, zE, zC, no); s.beam([x * (X - 0.1), 0.95, z0], [x * (X - 0.1), -dep + 0.95, zE - 0.3], 0.05, STEEL, no); const q: V3[] = [[x * (X - 0.012), -0.55, z0], [x * (X - 0.012), -0.55, zE], [x * (X - 0.012), -0.3, zE], [x * (X - 0.012), -0.3, z0]]; if (x < 0) q.reverse(); s.face(q, BLUE, { part: Part.Cabin }); }
    k.box(W, 0.36, 0.3, 0, gy(0, z0 - 0.12) - 0.345, z0 - 0.12, WHITE, { grad: 0 }); // threshold: covers the cut edge of the pavement
    // white parapet on three sides with a rail, following the ground
    const wall = (xa: number, za: number, xb: number, zb: number) => { const ya = gy(xa, za), yb = gy(xb, zb), top = Math.max(ya, yb) + 1, y0 = Math.min(ya, yb) - 0.5, len = Math.hypot(xb - xa, zb - za), m = Math.max(1, Math.round(len / (k.mid ? 3.3 : 1.65))); k.at((xa + xb) / 2, 0, (za + zb) / 2, Math.atan2(xb - xa, zb - za), () => k.box(0.22, top - 0.42 - y0, len + 0.22, 0, y0, 0, WHITE)); for (let i = 0; i <= m; i++) k.box(0.05, 0.42, 0.05, xa + ((xb - xa) * i) / m, top - 0.42, za + ((zb - za) * i) / m, STEEL, { ...side, ...no }); s.beam([xa, top, za], [xb, top, zb], 0.07, STEEL); };
    wall(-x1, z0, -x1, zE); wall(x1, z0, x1, zE); wall(-x1, zE + 0.11, x1, zE + 0.11);
  }
  k.at(o.totem ? -0.9 : -x1 - 0.95, gy(-x1 - 0.95, 0.2), 0.2, Math.PI, () => totem(k)); k.light(0, 0, 0.2, 2.5, 5);
  if (o.lift && !o.totem) k.at(x1 + 1.75, gy(x1 + 1.75, 1.2), 1.3, Math.PI, () => { const w = 1.9, d = 1.9, h = 2.6; k.box(w + 0.1, 0.56, d + 0.1, 0, -0.5, 0, C.clay2); for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) k.box(0.1, h, 0.1, x, 0, z, STEEL, side); roof(k, w + 0.35, d + 0.35, h, 0, 0.2); k.pane(w - 0.1, h - 0.16, 0, h / 2 + 0.05, -d / 2); for (const x of [-w / 2, w / 2]) k.pane(d - 0.1, h - 0.16, x, h / 2 + 0.05, 0, true); k.box(w - 0.1, h - 0.06, 0.06, 0, 0.06, d / 2 - 0.02, WHITE, { grad: 0 }).box(1.1, 2.1, 0.03, 0, 0.06, d / 2 + 0.02, STEEL, { grad: 0 }).box(0.02, 2.1, 0.035, 0, 0.06, d / 2 + 0.02, C.dark, { edge: false, grad: 0 }); });
}
function taxiStand(k: K, dir: number) { k.at(-dir * 1.2, 0, 0.3, 0, () => { k.box(0.07, 3.3, 0.07, 0, -0.4, 0, STEEL, side).box(1.2, 0.42, 0.14, 0, 2.55, 0, C.amber, { grad: 0 }).box(0.44, 0.44, 0.05, 0, 2.05, 0, C.amber, { grad: 0 }); k.sign(Sign.Lines, 1.16, 0, 2.76, 0.07, 0.14).sign(Sign.Flag, 0.4, 0, 2.27, 0.025, 0.05); }); k.light(dir * -1.2, 0, 0.3, 2.6, 3); }

type XZ = [number, number];
export interface ClimbOpt {
  /** street -> platform, build space of the stop; the last stretch lies on the platform and is not drawn */ pts: V3[]; /** vertex of the ticket gate */ gate: number;
  /** full width, and width of the part behind the gate where it stands on the platform */ width: number; narrow: number; /** columns: x, z, foot, top */ posts: [number, number, number, number][];
}
/** Way up to a raised platform as planned in geo/climb.ts: flights and landings between clear sheets, gates at the top. Built along the exact line the traveller walks. */
function climb(k: K, o: ClimbOpt) {
  const { s, g, mid } = k, P = o.pts.slice(0, -1), n = P.length, over = o.pts.length - o.gate > 3, half = (i: number) => (over && i > o.gate ? o.narrow : o.width) / 2; // i = segment
  const D = P.slice(1).map((b, i): XZ => { const a = P[i], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [(b[0] - a[0]) / l, (b[2] - a[2]) / l]; });
  /** edge line on one side: neighbouring stretches meet where their edges cross */
  const edge = (sd: number, inset = 0): V3[] => P.map((p, i) => {
    const a = D[Math.max(0, i - 1)], b = D[Math.min(n - 2, i)], ha = (half(Math.max(0, i - 1)) - inset) * sd, hb = (half(Math.min(n - 2, i)) - inset) * sd, na: XZ = [-a[1], a[0]], nb: XZ = [-b[1], b[0]], det = a[0] * b[1] - a[1] * b[0]; if (Math.abs(det) < 0.05) return [p[0] + nb[0] * hb, p[1], p[2] + nb[1] * hb];
    const dx = nb[0] * hb - na[0] * ha, dz = nb[1] * hb - na[1] * ha, t = (dx * b[1] - dz * b[0]) / det; return [p[0] + na[0] * ha + a[0] * t, p[1], p[2] + na[1] * ha + a[1] * t];
  });
  const L = edge(1), R = edge(-1), at = (e: V3[], i: number, t: number, y = 0): V3 => [e[i][0] + (e[i + 1][0] - e[i][0]) * t, e[i][1] + (e[i + 1][1] - e[i][1]) * t + y, e[i][2] + (e[i + 1][2] - e[i][2]) * t], UP: V3 = [0, 1, 0], T = 0.02, flat = (i: number) => Math.abs(P[i + 1][1] - P[i][1]) < 0.06;
  /** face looking to `to` */
  const f = (q: V3[], to: V3, c: number, l: Look = {}) => { const [a, b, d] = q, u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]], w = (u[1] * v[2] - u[2] * v[1]) * to[0] + (u[2] * v[0] - u[0] * v[2]) * to[1] + (u[0] * v[1] - u[1] * v[0]) * to[2]; s.face(w < 0 ? [...q].reverse() : q, c, l); };
  for (let i = 0; i + 1 < n; i++) {
    const d = D[i], nx: V3 = [-d[1], 0, d[0]], rx: V3 = [d[1], 0, -d[0]], len = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][2] - P[i][2]), rise = P[i + 1][1] - P[i][1], thick = flat(i) ? 0.3 : 0.42, lip = flat(i) ? T : 0.16; if (len < 0.02) continue;
    if (flat(i)) f([at(L, i, 0, T), at(R, i, 0, T), at(R, i, 1, T), at(L, i, 1, T)], UP, C.clay);
    else { // the middle of every tread lies on the straight line that the traveller walks
      const m = Math.max(2, Math.round(Math.abs(rise) / 0.165)), r = rise / m; if (mid) f([at(L, i, 0), at(R, i, 0), at(R, i, 1), at(L, i, 1)], UP, C.clay);
      else for (let q = 0; q <= m; q++) { const t = q / m, y0 = P[i][1] + Math.max(0, q - 0.5) * r, y1 = P[i][1] + Math.min(m, q + 0.5) * r, a = at(L, i, t), b = at(R, i, t), lo = Math.min(y0, y1), hi = Math.max(y0, y1); f([[a[0], lo, a[2]], [b[0], lo, b[2]], [b[0], hi, b[2]], [a[0], hi, a[2]]], [-d[0] * Math.sign(rise), 0, -d[1] * Math.sign(rise)], WHITE); if (q === m) break; const A = at(L, i, (q + 1) / m), B = at(R, i, (q + 1) / m); f([[a[0], y1, a[2]], [b[0], y1, b[2]], [B[0], y1, B[2]], [A[0], y1, A[2]]], UP, C.clay, no); }
    }
    f([at(L, i, 0, -thick), at(R, i, 0, -thick), at(R, i, 1, -thick), at(L, i, 1, -thick)], [0, -1, 0], C.clay2); f([at(L, i, 0, -thick), at(L, i, 1, -thick), at(L, i, 1, lip), at(L, i, 0, lip)], nx, BLUE); f([at(R, i, 0, -thick), at(R, i, 1, -thick), at(R, i, 1, lip), at(R, i, 0, lip)], rx, BLUE);
  }
  for (const [i, t, q] of [[0, 0, -1], [n - 2, 1, 1]] as const) f([at(L, i, t, -0.3), at(R, i, t, -0.3), at(R, i, t, T), at(L, i, t, T)], [D[i][0] * q, 0, D[i][1] * q], C.clay2);
  for (const sd of [1, -1]) { const e = edge(sd, 0.07); for (let i = 0; i + 1 < n; i++) { const len = Math.hypot(e[i + 1][0] - e[i][0], e[i + 1][2] - e[i][2]), H = 1.04; if (len < 0.25) continue; const m = Math.max(1, Math.round(len / (mid ? 4 : 2))); for (let q = i ? 1 : 0; q <= m; q++) k.box(0.05, H + 0.1, 0.05, ...at(e, i, q / m, -0.1), STEEL, { ...side, ...no }); s.beam(at(e, i, 0, H), at(e, i, 1, H), 0.06, STEEL); g.face([at(e, i, 0.02, 0.12), at(e, i, 0.98, 0.12), at(e, i, 0.98, H - 0.1), at(e, i, 0.02, H - 0.1)], SHEET); } }
  for (const [x, z, y0, y1] of o.posts) k.box(0.42, y1 - y0 + 0.5, 0.42, x, y0 - 0.5, z, WHITE, side).box(0.8, 0.4, 0.8, x, y1 - 0.4, z, WHITE, { grad: 0 });
  { const G = P[o.gate], d = o.gate < n - 1 ? D[o.gate] : D[n - 2], x = G[0] + d[0] * 1.2, z = G[2] + d[1] * 1.2; k.at(x, G[1] + T, z, Math.atan2(-d[0], -d[1]), () => gates(k, 3)); k.light(x, G[1], z, 3, 4.5); }
  { const d = D[0], e = L[0]; k.at(e[0] - d[1] * 0.95 + d[0] * 0.2, P[0][1], e[2] + d[0] * 0.95 + d[1] * 0.2, Math.atan2(-d[0], -d[1]), () => totem(k)); k.light(P[0][0], P[0][1], P[0][2], 3, 4.5); }
}

export type StopKind = { kind: 'bus'; o: BusOpt } | { kind: 'platform'; o: PlatformOpt } | { kind: 'ferry'; land: V3 | null; gap: number } | { kind: 'metro'; o: MetroOpt } | { kind: 'taxi'; dir: number } | { kind: 'climb'; o: ClimbOpt };
/** `mid`: seen from more than some eighty metres, without what is thinner than a pixel */
export function stopModel(q: StopKind, mid: boolean): StopModel {
  const k = new StopKit(mid); k.at(0, 0, 0, Math.PI, () => { switch (q.kind) { case 'bus': busStop(k, q.o); break; case 'platform': platform(k, q.o); break; case 'climb': climb(k, q.o); break; case 'ferry': ferryLanding(k, q.land, q.gap); break; case 'metro': metroEntrance(k, q.o); break; case 'taxi': taxiStand(k, q.dir); break; } }); void TAU; return k.done();
}
