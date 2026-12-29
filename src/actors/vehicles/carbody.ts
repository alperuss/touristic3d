/**
 * Parametric car body: one description (CarShape) gives the detailed taxi, the traffic cars and their far versions.
 * Skin = side walls that bow into nose and tail, bonnet and boot lids, and a glasshouse on top. All shapes are generic.
 */
import * as THREE from 'three';
import { clamp, lerp, smooth } from '../../core/math';
import { Geo, Lamp, S, densify, inside, roundRect, surf, wheel, type Surf, type V2, type V3 } from './base';

export interface CarShape {
  /** half length, half width, height of the sill */ L: number; w: number; sill: number;
  /** height of the shoulder / window line along the car: [z, y] front to back */ belt: V2[];
  /** depth and squareness (2 = ellipse, 6 = boxy) of the bowed ends */ bowF: V2; bowR: V2;
  /** how far nose and tail lean back at relative height t (0 sill .. 1 shoulder): [t, metres] */ nose: V2[]; tail: V2[];
  /** width factor over t: tumblehome of the flanks */ flank?: V2[];
  axF: number; axR: number; R: number /* wheel radius */; tyre: number;
  /** base of windscreen and rear window on the centre line side ends: see st; crown = how much the lids bulge */ bonnet: number; boot: number;
  roof: { y: number; w: number; crown: number };
  /** side stations of the glasshouse front to back: z at the belt, z at the roof, and what follows: p paint, b black pillar, g glass, f fixed panel (paint, no window line) */
  st: [number, number, 'p' | 'b' | 'g' | 'f'][];
  rearGlass?: V2 /* v range of the rear window, default 0.1..0.88; [0,0] = none */;
  /** lamps: [u from centre (share of the half front), t0, t1 inner, t1 outer] */ lampF: [number, number, number, number]; lampR: [number, number, number, number];
  grille?: V2 /* t range */; cladding?: boolean /* black sills and arches */;
}
export interface CarSurfs { paint: Surf; glass: Surf; trim: Surf; accent?: Surf; accentBand?: V2 }
const curve = (c: readonly V2[], x: number) => { if (x <= c[0][0]) return c[0][1]; for (let i = 1; i < c.length; i++) if (x <= c[i][0]) return lerp(c[i - 1][1], c[i][1], smooth((x - c[i - 1][0]) / (c[i][0] - c[i - 1][0]))); return c[c.length - 1][1]; };
const FLANK: V2[] = [[0, 0.93], [0.16, 0.975], [0.48, 1], [0.78, 0.982], [0.93, 0.955], [1, 0.915]];

export class CarBody {
  readonly zF: number; readonly zR: number; private tab: { F: [number[], V2[]]; R: [number[], V2[]] };
  constructor(readonly c: CarShape) {
    this.zF = -c.L + c.bowF[0]; this.zR = c.L - c.bowR[0];
    const mk = ([d, n]: V2): [number[], V2[]] => { const N = 80, p: V2[] = [], cum = [0]; for (let i = 0; i <= N; i++) { const f = i / N * Math.PI / 2; p.push([Math.sin(f) ** (2 / n), Math.cos(f) ** (2 / n) * d]); if (i) cum.push(cum[i - 1] + Math.hypot((p[i][0] - p[i - 1][0]) * c.w, p[i][1] - p[i - 1][1])); } return [cum.map((v) => v / cum[N]), p]; };
    this.tab = { F: mk(c.bowF), R: mk(c.bowR) };
  }
  belt(z: number) { return curve(this.c.belt, z); }
  private plan(z: number) { const k = Math.abs(z) / this.c.L; return 1 - 0.045 * k * k * k; }
  private bow(front: boolean, u: number): V2 { const [cum, p] = front ? this.tab.F : this.tab.R, a = Math.min(1, Math.abs(u)); let i = 0; while (i < cum.length - 2 && cum[i + 1] < a) i++; const t = clamp((a - cum[i]) / (cum[i + 1] - cum[i] || 1), 0, 1); return [Math.sign(u) * lerp(p[i][0], p[i + 1][0], t), lerp(p[i][1], p[i + 1][1], t)]; }
  flank(t: number) { return curve(this.c.flank ?? FLANK, t); }
  /** flank point: z along the car, t 0 sill .. 1 shoulder */
  side(sd: number, z: number, t: number, off = 0): V3 { return [sd * (this.c.w * this.plan(z) * this.flank(t) + off), lerp(this.c.sill, this.belt(z), t), z]; }
  /** nose or tail point: u -1..1 (right = +), t as above */
  end(front: boolean, u: number, t: number, off = 0): V3 {
    const c = this.c, z0 = front ? this.zF : this.zR, [d0] = front ? c.bowF : c.bowR, [x, d] = this.bow(front, u), sg = front ? -1 : 1, lean = curve(front ? c.nose : c.tail, t);
    const zz = z0 + sg * d, z = z0 + sg * d * (1 - lean / d0), k = d / d0; return [x * c.w * this.plan(z0) * this.flank(t) + Math.sign(x) * off * (1 - k), lerp(c.sill, this.belt(zz), t), z + sg * off * k];
  }
  /** roof point: a -1..1 across, b 0 front .. 1 rear */
  roof(a: number, b: number): V3 { const c = this.c, z0 = c.st[0][1], z1 = c.st[c.st.length - 1][1], q = 1 - a * a, r = c.roof; return [a * r.w, r.y - 0.055 - r.crown * (2 * b - 1) ** 2 + 0.055 * (1 - Math.abs(a) ** 3.5), lerp(z0, z1, b) + lerp(-0.07, 0.05, b) * q]; }
  roofB(z: number) { const c = this.c, z0 = c.st[0][1], z1 = c.st[c.st.length - 1][1]; return clamp((z - z0) / (z1 - z0), 0, 1); }
  /** base of the glasshouse, on the shoulder */
  private base(sd: number, z: number): V3 { const p = this.side(sd, z, 1); return [p[0] - sd * 0.012, p[1] - 0.004, z]; }
  /** side window surface between two z stations: k interpolates base and roof stations, v 0 belt .. 1 roof */
  glassSide(sd: number, zb: number, zt: number, v: number, off = 0): V3 { const a = this.base(sd, zb), b = this.roof(sd, this.roofB(zt)), g = 0.022 * Math.sin(v * Math.PI) + off; return [lerp(a[0], b[0], v) + sd * g, lerp(a[1], b[1], v), lerp(a[2], b[2], v)]; }
  screen(front: boolean, a: number, v: number, off = 0): V3 {
    const c = this.c, zb = front ? c.st[0][0] : c.st[c.st.length - 1][0], sg = front ? -1 : 1, e = this.base(1, zb), q = 1 - a * a, bonnet = front ? c.bonnet : c.boot;
    const B: V3 = [a * e[0], e[1] + bonnet * q, zb + sg * (front ? 0.17 : 0.1) * q], T = this.roof(a, front ? 0 : 1), s = Math.sin(v * Math.PI), g = 0.03 * s * (1 - a ** 4) + off; /* the edge follows the bulge of the side windows */ return [lerp(B[0], T[0], v) + Math.sign(a) * a ** 8 * 0.022 * s, lerp(B[1], T[1], v) + g * 0.6, lerp(B[2], T[2], v) + sg * g * 0.8];
  }
  /** lid between the end's shoulder edge and the window base */
  lid(front: boolean, u: number, v: number, off = 0): V3 { const c = this.c, E = this.end(front, u, 1), a = this.bow(front, u)[0], B = this.screen(front, a, 0), k = front ? c.bonnet : c.boot, q = 1 - Math.abs(a) ** 2.6, z = lerp(E[2], B[2], v), z0 = front ? this.zF : this.zR, y = this.belt(z) + lerp(E[1] - this.belt(E[2]), B[1] - k * (1 - a * a) - this.belt(B[2]), v) + k * q * Math.sin(Math.min(1, v * 1.6) * Math.PI / 2); return [lerp(E[0], lerp(a * c.w * this.plan(front ? Math.max(z, z0) : Math.min(z, z0)) * this.flank(1), B[0], v ** 6), Math.min(1, v * 8)), y + off, z]; }
}

export interface CarBuild { /** 0 far, 1 traffic, 2 close-up */ lod: 0 | 1 | 2; glassGeo?: Geo; /** cells for which this returns true go to `door` */ door?: Geo; doorGlass?: Geo; doorZ?: V2; doorSide?: number; wheels?: boolean; rim?: number; rimStyle?: 'alloy' | 'steel' }
/** Draws the painted shell with lamps, arches and windows. */
export function buildCarBody(g: Geo, c: CarShape, s: CarSurfs, o: CarBuild): CarBody {
  const B = new CarBody(c), lod = o.lod, fine = lod === 2, n = (a: number, b: number, d: number) => (fine ? a : lod ? b : d), arch = c.R + 0.045, ay = c.R + 0.01, clad = c.cladding ? surf(0x26282b, 0.75) : s.paint;
  // ---- flanks ----
  const axles = [c.axF, c.axR].filter((a) => a > B.zF && a < B.zR);
  const ts = fine ? [0, 0.08, 0.16, 0.3, 0.46, 0.56, 0.66, 0.78, 0.87, 0.94, 1] : lod ? [0, 0.16, 0.5, 0.8, 0.94, 1] : [0, 1];
  const low = (z: number) => { for (const a of axles) { const d = Math.abs(z - a); if (d < arch) return clamp((ay + Math.sqrt(arch * arch - d * d) - c.sill) / (B.belt(z) - c.sill), 0, 0.96); } return 0; };
  const zs: number[] = [B.zF]; for (const a of axles) { const na = n(14, 6, 3); for (let i = 0; i <= na; i++) zs.push(a - Math.cos(i / na * Math.PI) * arch * 0.9995); if (lod) for (const s of [-1.004, 1.004]) { const z = a + s * arch; if (z > B.zF && z < B.zR) zs.push(z); } /* below the axle the opening goes straight down */ } zs.push(B.zR); const gap = n(0.16, 0.7, 2), extra = o.doorZ ? [...o.doorZ] : []; const all = [...zs, ...extra].sort((a, b) => a - b), cols: number[] = []; all.forEach((z, i) => { if (i) { const p = all[i - 1], k = Math.max(1, Math.round((z - p) / gap)); for (let j = 1; j <= k; j++) cols.push(lerp(p, z, j / k)); } else cols.push(z); });
  const uz = cols.filter((z, i) => i === 0 || z - cols[i - 1] > 1e-3), Lz = B.zR - B.zF, us = uz.map((z) => (z - B.zF) / Lz);
  const inDoor = (z: number, t: number) => !!o.door && z > o.doorZ![0] && z < o.doorZ![1] && t > 0.12;
  for (const sd of [1, -1]) {
    const fn = (u: number, t: number): V3 => { const z = B.zF + u * Lz, l = low(z); return B.side(sd, z, Math.max(l, t)); }, tsD = o.door && sd === o.doorSide ? [...ts.filter((t) => Math.abs(t - 0.12) > 0.05), 0.12].sort((a, b) => a - b) : ts;
    const mid = (i: number, j: number): [number, number] => [(uz[i] + uz[i + 1]) / 2, (tsD[j] + tsD[j + 1]) / 2], pass = (door: boolean) => (i: number, j: number) => { const [z, t] = mid(i, j); return tsD[j + 1] <= Math.min(low(uz[i]), low(uz[i + 1])) + 1e-3 || (sd === o.doorSide && inDoor(z, t)) !== door; };
    const col = (_u: number, t: number): Surf => (c.cladding && t < 0.16 ? clad : s.accent && s.accentBand && t > s.accentBand[0] && t < s.accentBand[1] ? s.accent : s.paint), plain = !c.cladding && !s.accent;
    const tt = s.accentBand ? [...new Set([...tsD.filter((t) => Math.abs(t - s.accentBand![0]) > 0.03 && Math.abs(t - s.accentBand![1]) > 0.03), ...s.accentBand])].sort((a, b) => a - b) : tsD; if (tt !== tsD) { tsD.splice(0, tsD.length, ...tt); }
    // smooth shading needs one shared-vertex pass per surface
    const groups: Surf[] = plain ? [s.paint] : [...new Set([s.paint, clad, ...(s.accent ? [s.accent] : [])])];
    for (const door of o.door && sd === o.doorSide ? [false, true] : [false]) for (const sf of groups) (door ? o.door! : g).grid(0, 0, fn, sf, { us, vs: tsD, face: [sd, 0, 0], skip: (i, j) => { if (pass(door)(i, j)) return true; const [z, t] = mid(i, j); return !plain && col((z - B.zF) / Lz, t) !== sf; } });
    if (c.cladding && lod) for (const a of axles) g.grid(n(16, 8, 4), 1, (u, v) => { const an = lerp(-0.12, Math.PI + 0.12, u), r = arch + 0.065 * v, y = ay + Math.sin(an) * r, z = a - Math.cos(an) * r; return B.side(sd, z, clamp((y - c.sill) / (B.belt(z) - c.sill), -0.05, 1), 0.007); }, clad, { face: [sd, 0, 0] });
    // wheel wells
    if (lod) for (const a of axles) { const x0 = sd * (c.w * 0.97), x1 = sd * (c.w - 0.3), k = n(14, 6, 4); g.grid(k, 1, (u, v) => { const t = lerp(-0.2, Math.PI + 0.2, u); return [lerp(x0, x1, v), ay + Math.sin(t) * (arch - 0.002), a + Math.cos(t) * (arch - 0.002)]; }, S.under, { face: [0, -1, 0] }); g.quad(...(sd > 0 ? [[x1, c.sill, a + arch], [x1, c.sill, a - arch], [x1, ay + arch, a - arch], [x1, ay + arch, a + arch]] : [[x1, c.sill, a - arch], [x1, c.sill, a + arch], [x1, ay + arch, a + arch], [x1, ay + arch, a - arch]]) as [V3, V3, V3, V3], S.under); }
  }
  const zc = [c.axF, c.axR]; if (!lod) g.quad([-c.w * 0.9, c.sill + 0.01, c.L * 0.93], [-c.w * 0.9, c.sill + 0.01, -c.L * 0.93], [c.w * 0.9, c.sill + 0.01, -c.L * 0.93], [c.w * 0.9, c.sill + 0.01, c.L * 0.93], S.under); else if (axles.length === 2) g.box(c.w * 1.72, 0.03, zc[1] - zc[0] - arch * 2, S.under, 0, [0, c.sill + 0.02, (zc[0] + zc[1]) / 2]); if (lod) g.box(c.w * 1.3, 0.03, c.L * 2 - 0.3, S.under, 0, [0, c.sill + 0.03, 0]);
  // ---- nose and tail ----
  const nu = n(22, 8, 4), te = lod ? ts : [0, 0.3, 1];
  for (const f of [true, false]) {
    const face: V3 = [0, 0, f ? -1 : 1], low2 = surf(0x1d1f22, 0.7);
    for (const [sf, a, b] of [[low2, 0, 1], [s.paint, 1, 99]] as const) g.grid(nu, 0, (u, t) => B.end(f, u * 2 - 1, t), sf, { vs: te, face, skip: (_, j) => j < a || j >= b });
    const patch = (u0: number, u1: number, t0: (k: number) => number, t1: (k: number) => number, sf: Surf, off: number, nx = n(8, 2, 1), ny = 1) => { const m = B.end(f, (u0 + u1) / 2, 0.5); g.grid(nx, ny, (k, v) => B.end(f, lerp(u0, u1, k), lerp(t0(k), t1(k), v), off), sf, { face: [m[0] * 0.8, 0, f ? -1 : 1] }); };
    const k = (v: number) => () => v, [ui, t0, t1i, t1o] = f ? c.lampF : c.lampR;
    for (const sd of [-1, 1]) {
      const U = (a: number, b: number): V2 => (sd > 0 ? [a, b] : [-a, -b]), top = (q: number) => lerp(t1i, t1o, q), bot = (q: number) => lerp(t0 + (t1i - t0) * 0.22, t0, q), uo = f ? 0.93 : 0.95;
      const shrink = (m: number, h0: number, h1: number): [(q: number) => number, (q: number) => number] => [(q) => lerp(bot(q), top(q), h0) + m * 0, (q) => lerp(bot(q), top(q), h1)];
      if (lod) patch(...U(ui, uo), bot, top, f ? S.gloss : surf(0x4a0c0e, 0.12), 0.006, n(9, 3, 1));
      const w = uo - ui, ind = sd > 0 ? S.indR : S.indL;
      if (f) { patch(...U(ui + w * 0.16, ui + w * 0.62), ...shrink(0, 0.3, 0.86), S.head, 0.01, n(4, 1, 1)); if (lod) { patch(...U(ui + w * 0.05, uo - 0.02), ...shrink(0, 0.06, 0.2), S.drl, 0.011, n(9, 2, 1)); patch(...U(ui + w * 0.68, uo - 0.03), ...shrink(0, 0.34, 0.8), ind, 0.01, n(4, 1, 1)); } }
      else { patch(...U(ui + w * 0.3, uo - 0.02), ...shrink(0, 0.5, 0.92), S.tail, 0.011, n(6, 2, 1)); patch(...U(ui + w * 0.05, ui + w * 0.3), ...shrink(0, 0.3, 0.92), S.brake, 0.011, n(4, 1, 1)); if (lod) { patch(...U(ui + w * 0.3, uo - 0.02), ...shrink(0, 0.1, 0.42), ind, 0.011, n(6, 2, 1)); patch(...U(ui + w * 0.05, ui + w * 0.28), ...shrink(0, 0.06, 0.24), S.reverse, 0.011, n(3, 1, 1)); } }
      if (lod && !f) patch(...U(0.62, 0.8), k(0.13), k(0.18), S.markerRed, 0.008, n(6, 2, 1));
      if (fine && f) { patch(...U(0.58, 0.8), k(0.14), k(0.27), S.blackMatt, 0.004, 4); const p = B.end(true, sd * 0.68, 0.205, 0.006); g.at(p[0], p[1], p[2], () => g.at(0, 0, 0, () => g.cyl(0.035, 0.012, 12, S.reverse, 0.004), 0, -Math.PI / 2), -sd * 0.25); }
    }
    if (f) { const gr = c.grille ?? [0.16, 0.42]; if (lod) patch(-0.5, 0.5, k(gr[0]), k(gr[1]), surf(0x141619, 0.4), 0.006, n(12, 4, 1)); if (fine) for (let i = 1; i < 6; i++) { const t = lerp(gr[0], gr[1], i / 6); patch(-0.48, 0.48, k(t - 0.006), k(t + 0.006), S.darkSteel, 0.014, 10); } }
    else if (lod) patch(-0.3, 0.3, k(0.5), k(0.66), surf(0x15171a, 0.5), 0.006, n(8, 2, 1));
  }
  // ---- lids ----
  for (const f of [true, false]) g.grid(nu, n(8, 3, 1), (u, v) => B.lid(f, u * 2 - 1, v), s.paint, { face: [0, 1, 0] });
  // ---- glasshouse ----
  const st = c.st, G = o.glassGeo ?? g, bv = fine ? [0, 0.055, 0.2, 0.4, 0.6, 0.8, 0.94, 1] : lod ? [0, 0.07, 0.5, 0.93, 1] : [0, 0.02, 0.94, 1], blackP = s.trim;
  for (const sd of [1, -1]) for (let i = 0; i < st.length - 1; i++) {
    const [zb0, zt0, kind] = st[i], [zb1, zt1] = st[i + 1], fn = (off: number) => (u: number, v: number): V3 => B.glassSide(sd, lerp(zb0, zb1, u), lerp(zt0, zt1, u), v, off), m = Math.max(1, Math.round((zb1 - zb0) / n(0.22, 0.8, 9))), face: V3 = [sd, 0.2, 0], door = o.door && sd === o.doorSide && zb0 > o.doorZ![0] - 0.12 && zb1 < o.doorZ![1] + 0.05 && kind === 'g' ? o.door : null, T = door ?? g, isG = (j: number) => kind === 'g' && j > 0 && j < bv.length - 2;
    T.grid(m, 0, fn(0), kind === 'b' ? blackP : s.paint, { vs: bv, face, skip: (_, j) => isG(j) || (kind === 'g' && (fine || j === 0)) || (!lod && j === 0) });
    if (kind === 'g') { // window with a black surround
      const GG = door && o.doorGlass ? o.doorGlass : G;
      if (fine) { const e = 0.045 / Math.max(0.3, zb1 - zb0); const map = fn(0); T.plate(densify([[0, 0], [1, 0], [1, 1], [0, 1]], 0.17), [densify([[e, 0.06], [1 - e, 0.06], [1 - e, 0.93], [e, 0.93]], 0.16)], map, [sd, 0, 0], blackP, { thick: [-sd * 0.02, 0, 0], rim: false, back: inside(surf(0x202225, 0.7)) });
        GG.grid(5, 5, (u, v) => fn(-0.006)(lerp(e, 1 - e, u), lerp(0.06, 0.93, v)), s.glass, { face }); }
      else { GG.grid(m, 0, fn(0), s.glass, { vs: bv, face, skip: (_, j) => !isG(j) }); if (lod) g.grid(m, 0, fn(0), blackP, { vs: bv, face, skip: (_, j) => j !== 0 }); }
    }
  }
  const rg = c.rearGlass ?? [0.1, 0.88];
  for (const f of [true, false]) {
    const [v0, v1] = f ? [0.05, 0.93] : rg, face: V3 = [0, 0.5, f ? -1 : 1], as = fine ? [-1, -0.95, -0.7, -0.35, 0, 0.35, 0.7, 0.95, 1] : lod ? [-1, -0.92, -0.45, 0, 0.45, 0.92, 1] : [-1, -0.9, 0.9, 1], ua = as.map((a) => (a + 1) / 2), vs = v1 > v0 ? [0, v0, ...(fine ? [lerp(v0, v1, 0.33), lerp(v0, v1, 0.66)] : lod ? [lerp(v0, v1, 0.5)] : []), v1, 1] : [0, 0.5, 1], N = as.length - 1, isG = (i: number, j: number) => v1 > v0 && i > 0 && i < N - 1 && j > 0 && j < vs.length - 2, isB = (i: number, j: number) => v1 > v0 && !isG(i, j) && (j === 0 || (i > 0 && i < N - 1));
    const fn = (off: number) => (u: number, v: number) => B.screen(f, u * 2 - 1, v, off);
    g.grid(0, 0, fn(0), s.paint, { us: ua, vs, face, skip: (i, j) => isG(i, j) || isB(i, j) }); g.grid(0, 0, fn(0), blackP, { us: ua, vs, face, skip: (i, j) => !isB(i, j) }); G.grid(0, 0, fn(0), s.glass, { us: ua, vs, face, skip: (i, j) => !isG(i, j) });
  }
  g.grid(n(14, 6, 2), n(12, 4, 2), (u, v) => B.roof(Math.sin((u - 0.5) * Math.PI), v), s.paint, { face: [0, 1, 0] });
  // ---- wheels ----
  if (o.wheels !== false) for (const sd of [1, -1]) for (const [i, z] of [c.axF, c.axR].entries()) { if (!axles.includes(z)) continue; g.wheel = [c.R, z, i ? 1 : 2]; g.at(sd * (c.w * 0.955 - c.tyre / 2), c.R, z, () => trafficWheel(g, c.R, c.tyre, o.rim ?? c.R * 0.66, lod, o.rimStyle ?? 'alloy'), sd < 0 ? Math.PI : 0); g.wheel = [0, 0, 0]; }
  return B;
}
/** light wheel for traffic: outer half only */
export function trafficWheel(g: Geo, R: number, w: number, rim: number, lod: number, style: 'alloy' | 'steel' | 'bike' = 'alloy') {
  if (lod === 2) return wheel(g, { r: R, w, rim, style: style === 'bike' ? 'bike' : style, seg: 28 });
  const h = w / 2, seg = lod ? 12 : 6, cap = surf(0xa9adb1, 0.4, 0.6);
  g.with(new THREE.Matrix4().makeRotationZ(-Math.PI / 2), () => {
    if (!lod) { g.lathe([[R, -h], [R, h], [rim, h]], seg, S.tyre, { crease: 120 }); g.lathe([[rim, h], [0, h]], seg, cap); return; }
    g.lathe([[R, -h], [R, h * 0.75], [R * 0.93, h], [rim, h * 0.95]], seg, S.tyre, { crease: 60 }); g.lathe([[rim, h * 0.95], [rim * 0.9, h * 0.55]], seg, cap); g.lathe([[rim * 0.9, h * 0.55], [0, h * 0.55]], 6, S.blackMatt);
    for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), b = rim * 0.2, e = rim * 0.14, r1 = rim * 0.93, y = h * 0.72; g.quad([-s * -b, y, c * -b], [-s * b, y, c * b], [c * r1 - s * e, y, s * r1 + c * e], [c * r1 + s * e, y, s * r1 - c * e], cap); }
  });
}

/** seams, handles, mirrors, wipers of a car body, all as slim geometry just above the skin */
export function dress(g: Geo, c: CarShape, B: CarBody, doors: number[], handles: number[], o: { mirrorZ: number; paint?: Surf; /** true = this handle is drawn elsewhere (on a moving door) */ skip?: (sd: number, z: number) => boolean }) {
  const foot = (z: number) => { let t = 0.13; for (const a of [c.axF, c.axR]) { const d = Math.abs(z - a), r = c.R + 0.05; if (d < r) t = Math.max(t, (c.R + 0.01 + Math.sqrt(r * r - d * d) - c.sill) / (B.belt(z) - c.sill)); } return t; };
  const seam = surf(0x101113, 0.8), paint = o.paint ?? surf(0xffffff, 0.3, 0, { paint: true }), black = surf(0x111214, 0.3), strip = (sd: number, z0: number, t0: number, z1: number, t1: number, w = 0.006) => { const dz = z1 - z0, dt = t1 - t0, vert = Math.abs(dt) > Math.abs(dz) * 0.3, k = vert ? 3 : 2; g.grid(k, 1, (u, v) => { const e = (v - 0.5) * 2 * w; return B.side(sd, z0 + dz * u + (vert ? e : 0), t0 + dt * u + (vert ? 0 : e / 0.7), 0.003); }, seam, { face: [sd, 0, 0] }); };
  for (const sd of [1, -1]) {
    for (const z of doors) strip(sd, z, foot(z), z, 1); if (doors.length > 1) { let z1 = doors[doors.length - 1]; while (foot(z1) > 0.13) z1 -= 0.02; strip(sd, doors[0], 0.13, z1, 0.13); }
    for (const z of handles) if (!o.skip?.(sd, z)) doorHandle(g, B, sd, z, paint);
    const m = B.side(sd, o.mirrorZ, 1); g.at(m[0] + sd * 0.1, m[1] + 0.075, m[2], () => { g.box(0.17, 0.125, 0.075, paint, 0.035); g.quad([-0.07, -0.045, 0.0385], [0.07, -0.045, 0.0385], [0.07, 0.045, 0.0385], [-0.07, 0.045, 0.0385], S.chrome); }); g.box(0.1, 0.03, 0.05, black, 0, [m[0] + sd * 0.01, m[1] + 0.03, m[2]]);
  }
  for (const [a0, a1] of [[-0.05, -0.72], [0.62, 0.02]]) { const p = B.screen(true, a0, 0.03, 0.012), q = B.screen(true, a1, 0.1, 0.012); g.tube([p, q], 0.007, 3, S.blackMatt); }
}
export const doorHandle = (g: Geo, B: CarBody, sd: number, z: number, paint: Surf) => { const p = B.side(sd, z, 0.84, 0.012); g.box(0.022, 0.022, 0.15, paint, 0.008, [p[0], p[1], p[2]]); };
export function roofSign(g: Geo, y: number, z: number) { g.at(0, y, z, () => { g.pad(roundRect(-0.27, -0.0, 0.27, 0.13, [0.01, 0.01, 0.05, 0.05], 2), -0.065, 0.065, 0.02, surf(0xfff4d8, 0.4, 0, { lamp: Lamp.Sign }), { back: true }); g.box(0.6, 0.02, 0.18, S.blackMatt, 0.005, [0, 0.0, 0]); }); }
export const ROOF_SIGN = { y: 0.066, z: 0.067, w: 0.46, h: 0.095 };
