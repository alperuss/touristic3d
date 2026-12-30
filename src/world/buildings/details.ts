/** Relief that sticks out of a facade and everything that stands on a roof, as oriented boxes and cylinders. */
import { BType, Edge, Roof } from '../../contracts';
import { clamp, rng } from '../../core/math';
import type { StyleProfile } from '../../core/style';
import { AWNING, type Palette, Balc, bayRect, bays, byteOf, colU, doorRect, floorV, Ground, groundAt, hasBalcony, ih, layout, mixHex, RMat, TRIM, Wall, Win, windowRect, type Layout, type Spec } from './facade';
import { bakeBox, K, type Kit, type Shell } from './mesh';
import type { RoofPlan } from './roofs';

/** local frame of a wall: centre, right vector seen from outside; outward = (-tz, tx) */
export interface Frame3 { x: number; z: number; tx: number; tz: number; y0: number }
export const signRgb = (h: number, p: Palette) => ((h & 7) < 2 ? p.trim[12] : (h & 7) === 2 ? p.trim[1] : mixHex(p.awn[(h >>> 3) & 7], 0, 0.1));

export function wallDetails(kit: Kit, cyl: Kit, l: Layout, q: Spec, f: Frame3, o: { endL: number; endR: number /* how far mouldings run past the corner, in units of their depth */; words: number; type: BType; pitched: boolean; party: boolean; wordsVertical: number /* share of bays with an upright sign */; r: () => number; pal: Palette }) {
  const nx = -f.tz, nz = f.tx, L = l.L, r = o.r;
  const box = (rank: 0 | 1, u: number, v: number, d: number, w: number, h: number, dp: number, k: K, rgb: number, param = 0, pitch = 0) => kit.add(rank, f.x + f.tx * u + nx * d, f.y0 + v, f.z + f.tz * u + nz * d, f.tx, f.tz, w, h, dp, k, rgb, param, pitch);
  const tube = (rank: 0 | 1, u: number, v: number, d: number, w: number, h: number, k: K, rgb: number) => cyl.add(rank, f.x + f.tx * u + nx * d, f.y0 + v, f.z + f.tz * u + nz * d, f.tx, f.tz, w, h, w, k, rgb);
  /** moulding over the whole wall, wrapped around free corners */
  const run = (rank: 0 | 1, v: number, h: number, d: number, k: K, rgb: number) => { const a = o.endL * d, b = o.endR * d; box(rank, (b - a) / 2, v, 0, L + a + b, h, d, k, rgb); };
  const trim = TRIM[q.trim], stone = q.mat === Wall.Brick || q.mat === Wall.Ashlar ? K.Stone : K.Paint, metal = 0x2a2e30, lowG = Math.min(l.gA, l.gB);
  if (o.party) return;
  // --- crown
  if (q.cornice && L > 1 && !o.pitched) {
    if (!l.street || q.cornice === 1) run(0, l.H - 0.14, 0.18, 0.1, stone, trim);
    else { run(1, l.H - 0.66, 0.09, 0.07, stone, trim); run(1, l.H - 0.36, 0.14, 0.18, stone, trim); run(0, l.H - 0.22, 0.24, 0.4, stone, trim);
      if (q.cornice === 3 && L < 60) { const m = Math.max(2, Math.round(L / 0.95)); for (let i = 0; i < m; i++) box(1, (i + 0.5) * (L / m) - L / 2, l.H - 0.57, 0, 0.15, 0.35, 0.32, stone, trim); } }
  } else if (q.cornice && o.pitched && l.street && q.old) { run(1, l.H - 0.3, 0.16, 0.14, stone, trim); }
  if (!l.n || q.blind) return;
  const old = q.old, shops = l.ground === Ground.Shops, salt = l.w[5] & 1023, maxF = Math.min(l.nf, 14);
  if (l.street && l.nf > 1 && (shops || (old && q.surround > 0)) && L > 2) run(shops ? 0 : 1, l.gh - 0.16, 0.16, shops ? 0.16 : 0.09, stone, shops && !old ? TRIM[5] : trim);
  // --- windows
  const plainWin = l.win !== Win.Curtain && l.win !== Win.Ribbon;
  let fMin = 0; while (fMin > -6 && floorV(l, fMin - 1) + l.sill > lowG) fMin--;
  for (let fl = fMin; fl < maxF; fl++) for (let c = 0; c < l.n; c++) {
    if (!plainWin) break; const w = windowRect(l, c, fl); if (!w) continue; const h = ih(l.seed + 256 * salt, c + 17, fl + 9), bal = hasBalcony(l, c, fl), door = bal;
    const shut = q.shutters && l.w[3] >>> 8 & 4 ? byteOf(ih(h, 9, 2), 0) >= 0.2 : false;
    if (l.street && !door && l.win !== Win.Small) box(1, w.u, w.v0 - 0.07, 0, w.w + (q.surround ? 0.34 : 0.14), 0.075, q.surround ? 0.13 : 0.09, old ? stone : K.Zinc, old ? trim : 0x9a9d9c);
    if (l.street && q.surround === 3 && fl >= 1 && l.win !== Win.Arched) { box(1, w.u, w.v0 + w.h + 0.2, 0, w.w + 0.5, 0.1, 0.2, stone, trim); if (fl === 1) { box(1, w.u - w.w / 2 - 0.12, w.v0 + w.h - 0.05, 0, 0.12, 0.26, 0.14, stone, trim); box(1, w.u + w.w / 2 + 0.12, w.v0 + w.h - 0.05, 0, 0.12, 0.26, 0.14, stone, trim); } }
    if (shut && l.street) for (const s of [-1, 1]) box(0, w.u + s * (w.w * 0.75 + 0.02), w.v0, 0.015, w.w / 2 - 0.01, w.h, 0.04, K.Louvre, o.pal.shut[q.shutCol]);
    if (q.ac && l.street && fl > 0 && !bal && byteOf(ih(h, 21, 4), 0) < 0.34) { const u = w.u + (h & 256 ? 0.5 : -0.5) * (l.pitch - 0.9) * 0.6; box(0, u, w.v0 - 0.69, 0.08, 0.8, 0.54, 0.29, K.AcFront, 0xdcdad3); box(1, u - 0.3, w.v0 - 0.73, 0, 0.04, 0.04, 0.36, K.Iron, 0x6b6f70); box(1, u + 0.3, w.v0 - 0.73, 0, 0.04, 0.04, 0.36, K.Iron, 0x6b6f70); }
    if (l.street && old && fl > 0 && !bal && (h >>> 20 & 15) === 1) { box(1, w.u, w.v0, 0.02, w.w - 0.1, 0.16, 0.2, K.Paint, 0x9a5236); box(1, w.u, w.v0 + 0.14, 0.02, w.w - 0.16, 0.2, 0.22, K.Plant, (h >>> 24 & 1) ? 0x5d7f3f : 0xa8483a, h & 255); }
  }
  // --- balconies: neighbours on one floor join when the pattern is continuous
  if (l.balc !== Balc.None) {
    const D = q.balcD, cont = l.balc === Balc.Slab || l.balc === Balc.Noble, solid = !old && !q.glassRail, rk = solid ? K.Paint : q.glassRail ? K.GlassRail : K.Rail, rc = solid ? mixHex(q.rgb, 0xffffff, 0.12) : q.glassRail ? 0x9fb8bb : metal, slabC = old ? trim : mixHex(q.rgb, 0xd8d5cd, 0.5), rh = solid ? 0.95 : 0.98;
    for (let fl = 1; fl < l.nf; fl++) { if (l.nf > 40 && fl > 26) break;
      for (let c = 0; c < l.n; c++) {
        if (!hasBalcony(l, c, fl)) continue; let c1 = c; if (cont) c1 = l.n - 1;
        const v = floorV(l, fl); if (v < groundAt(l, colU(l, c)) + 2.3 || v + 1 > l.H) { c = c1; continue; } const u0 = colU(l, c), u1 = colU(l, c1), u = (u0 + u1) / 2, w = cont ? Math.min(L - 0.1, u1 - u0 + l.pitch) : Math.min(l.pitch, l.ww + 0.7), top = v + 0.03;
        box(0, u, v - 0.13, 0, w, 0.16, D, old ? stone : K.Concrete, slabC); const th = solid ? 0.1 : 0.025;
        if (!solid) box(0, u, top, 0, w - 0.06, rh, D - 0.03, rk, rc); // front and both sides in one, the shader drops the rest
        else { box(0, u, top, D - 0.03 - th, w - 0.06, rh, th, rk, rc); for (const s of [-1, 1]) box(0, u + s * (w / 2 - 0.03 - th / 2), top, 0, th, rh, D - 0.03 - th, rk, rc); }
        if (!solid) { box(0, u, top + rh, D - 0.07, w - 0.03, 0.045, 0.055, K.Iron, q.glassRail ? 0x8d9295 : metal); for (const s of [-1, 1]) box(1, u + s * (w / 2 - 0.045), top + rh, 0, 0.055, 0.045, D - 0.06, K.Iron, q.glassRail ? 0x8d9295 : metal); }
        if (old) for (const s of cont ? Array.from({ length: c1 - c + 2 }, (_, i) => (i * l.pitch - w / 2 + 0.05) / (w / 2)) : [-0.72, 0.72]) box(1, u + (s * w) / 2, v - 0.4, 0, 0.12, 0.28, D * 0.62, stone, trim);
        else if (cont) for (let k = c + 2; k <= c1; k += 2) box(0, colU(l, k) - l.pitch / 2, top, 0, 0.12, l.fh - 0.2, D - 0.12, K.Paint, mixHex(q.rgb, 0xffffff, 0.05));
        for (let k = c; k <= c1; k++) { const h = ih(l.seed + 7, k, fl), cu = colU(l, k), half = Math.min(l.pitch, w) / 2 - 0.25; if ((h & 7) === 0) { box(1, cu + half * 0.6, top, D - 0.5, 0.32, 0.3, 0.3, K.Paint, 0x9a5236); box(1, cu + half * 0.6, top + 0.28, D - 0.56, 0.5, 0.55, 0.42, K.Plant, 0x55783c, h >>> 8 & 255); } else if ((h & 7) === 1 && old) box(1, cu, top + 0.62, D - 0.04, Math.min(1, half * 1.4), 0.24, 0.2, K.Plant, 0xb5503f, h >>> 8 & 255); else if ((h & 15) === 2 && q.ac) for (let m = 0; m < 3; m++) box(1, cu - half * 0.6 + m * 0.42, top + 0.42, D - 0.005, 0.36, 0.56, 0.02, K.Cloth, AWNING[(h >>> (8 + m * 3)) & 7], h >>> 4 & 255); }
        c = c1;
      } }
  }
  // --- shops
  if (shops) {
    bays(l).forEach((b, i) => {
      const R = bayRect(l, b); if (!R) return; const h = ih(l.seed, i + 40, 3), bg = signRgb(h, o.pal), word = (h >>> 12) % Math.max(1, o.words); box(0, R.u, l.gh - 0.8, 0, R.w + 0.06, 0.58, 0.1, K.Sign, bg, word);
      box(1, R.u, l.gh - 0.22, 0, R.w + 0.14, 0.05, 0.15, K.Paint, mixHex(bg, 0, 0.3)); for (const s of [-1, 1]) box(1, R.u + s * (R.w / 2 + 0.08), groundAt(l, R.u + s * R.w / 2) - 0.2, 0, 0.17, l.gh - 0.8 - groundAt(l, R.u + s * R.w / 2) + 0.2, 0.06, K.Paint, mixHex(bg, 0xffffff, 0.06));
      if (q.awn && (h >>> 9 & 3) !== 3 && l.gh > 3.2) { const p = 0.52, len = 1.35, w = R.w + 0.1, v = l.gh - 0.83, d = 0.1, c = o.pal.awn[q.awnCol], stripes = l.seed & 1 ? K.FabricPlain : K.Fabric; box(0, R.u, v, d, w, 0.03, len, stripes, c, 0, p); const vx = v - Math.sin(p) * len, dx = d + Math.cos(p) * len; box(0, R.u, vx - 0.2, dx - 0.02, w, 0.23, 0.02, stripes, c, 1); for (const s of [-1, 1]) box(1, R.u + s * (w / 2 - 0.05), vx, 0.05, 0.03, 0.03, dx - 0.08, K.Iron, 0x4a4d4e); }
      if ((h >>> 16 & 15) < 2 + o.wordsVertical * 11 && l.nf > 1) { const hh = o.wordsVertical > 0.5 ? Math.min(3.4, (l.nf - 1) * l.fh * 0.7) : Math.min(2.4, l.fh * 0.8), u = R.u + (h & 64 ? 1 : -1) * (R.w / 2 + 0.02), c = signRgb(h >>> 7, o.pal); kit.add(0, f.x + f.tx * u + nx * 0.62, f.y0 + l.gh + 0.35, f.z + f.tz * u + nz * 0.62 - 0, nx, nz, 0.72, hh, 0.16, K.Sign, c, 16 + ((h >>> 20) % 16)); box(1, u, l.gh + 0.6, 0, 0.05, 0.05, 0.3, K.Iron, metal); box(1, u, l.gh + 0.2 + hh, 0, 0.05, 0.05, 0.3, K.Iron, metal); }
      box(1, R.u + R.w * 0.28, l.gh - 0.16, 0.1, 0.12, 0.05, 0.3, K.Lamp, 0xffe2b0);
    });
  }
  // --- entrance
  const d = doorRect(l);
  if (d) {
    const w = d.w, h = d.h, g = groundAt(l, d.u);
    if (old || l.nf < 4) { for (const s of [-1, 1]) box(1, d.u + s * (w / 2 + 0.09), 0, 0, 0.19, h + 0.02, 0.09, stone, trim); box(0, d.u, h, 0, w + 0.46, 0.2, 0.13, stone, trim); if (q.surround > 1) box(0, d.u, h + 0.2, 0, w + 0.66, 0.09, 0.26, stone, trim); }
    else { box(0, d.u, h + 0.06, 0, w + 0.9, 0.12, 1.15, K.Concrete, TRIM[5]); for (const s of [-1, 1]) box(1, d.u + s * (w / 2 + 0.05), 0, 0, 0.1, h + 0.06, 0.06, K.Iron, TRIM[7]); }
    const rise = -g, m = Math.max(0, Math.ceil((rise - 0.02) / 0.175)); for (let i = 0; i < Math.min(m, 9); i++) { const t = i * (rise / m), dd = 0.32 * (i + 1) + 0.12; box(0, d.u, -t - rise / m - (i === m - 1 ? 0.3 : 0), 0, w + 0.5 + i * 0.12, rise / m + (i === m - 1 ? 0.3 : 0), dd, K.Stone, mixHex(trim, 0xa39d92, 0.6)); }
    box(1, d.u + w / 2 + 0.36, h - 0.55, 0.02, 0.13, 0.26, 0.16, K.Lamp, 0xffd9a0); box(1, d.u - w / 2 - 0.32, 1.25, 0, 0.14, 0.24, 0.025, K.Iron, 0xb9bcbc);
  }
  if (l.win === Win.Curtain && l.street && L < 90 && l.nf < 60) for (let c = 0; c <= l.n; c++) box(1, (c - l.n / 2) * l.pitch, l.gh, 0, 0.05, l.H - l.gh - 0.2, 0.13, K.Iron, TRIM[q.frame]);
  if (l.street && l.nf > 1 && l.nf < 9 && L > 3 && (l.seed & 3) < 3 && l.win !== Win.Curtain) { const u = L / 2 - 0.14, g = groundAt(l, u); tube(1, u, g, 0.03, 0.1, l.H - g - (o.pitched ? 0.1 : 0.5), K.Zinc, old ? mixHex(q.rgb, 0x6b6f70, 0.5) : 0x8b8f90); for (let v = g + 1.5; v < l.H - 1; v += 3) box(1, u, v, 0, 0.13, 0.05, 0.14, K.Zinc, 0x6f7374); }
}

// ---------------------------------------------------------------------------------------
export interface RoofOpts { pal: Palette; style: StyleProfile; country: string; type: BType; nf: number; H: number; lod: number; seed: number; part: boolean; historic: boolean; layouts: Map<number, Layout> /* ring*65536+edge */; groundY: number }
type Put = (rank: 0 | 1, round: boolean, x: number, y: number, z: number, tx: number, tz: number, w: number, h: number, d: number, k: K, rgb: number, param?: number, pitch?: number) => void;

export function roofDetails(s: Shell, kit: Kit | null, cyl: Kit | null, plan: RoofPlan, q: Spec, o: RoofOpts) {
  const r = rng(o.seed * 131 + 5), st = o.style, a = plan.o.axis, tx = Math.sin(a), tz = -Math.cos(a);
  const put: Put = (rank, round, x, y, z, ux, uz, w, h, d, k, rgb, param = 0, pitch = 0) => {
    if (kit && cyl) (round ? cyl : kit).add(rank, x, y, z, ux, uz, w, h, d, k, rgb, param, pitch);
    if (rank || o.lod > 1 || pitch) return; s.plain(rgb, k === K.Brick ? Wall.Brick : k === K.Glass || k === K.Solar ? Wall.Glass : 9); if (kit) s.twin(x, z); bakeBox(s, x, y, z, ux, uz, round ? w * 0.86 : w, h, round ? d * 0.86 : d);
  };
  for (const f of plan.finials) { put(0, true, f[0], f[1], f[2] - f[3] / 2, 1, 0, f[3], f[3] * 9, f[3], K.Iron, 0xd0a040); }
  if ((o.part && q.blind) || o.lod > 1 || o.type === BType.Roof || o.type === BType.Small && plan.area < 40) return;
  if (plan.kind === 'flat') { flatRoof(put, plan, q, o, r, tx, tz); return; }
  if (plan.kind === 'band') flatRoof(put, plan, q, o, r, tx, tz);
  if (plan.kind === 'lathe') return;
  // --- pitched: dormers, chimneys, skylights, ridge tiles
  const mans = plan.o.roof === Roof.Mansard || (plan.kind === 'band' && plan.o.band > 0), brick = q.mat === Wall.Brick || ['GB', 'IE', 'NL', 'BE', 'US', 'FR', 'DK'].includes(o.country);
  if (kit && cyl && !mans) for (const g of plan.ridges) { const dx = g.b[0] - g.a[0], dy = g.b[1] - g.a[1], dz = g.b[2] - g.a[2], L = Math.hypot(dx, dy, dz), H = Math.hypot(dx, dz); if (L < 0.5 || H < 0.2 || !(plan.o.mat === RMat.Clay || plan.o.mat === RMat.Kawara || plan.o.mat === RMat.Slate)) continue; const nx = dx / H, nz = dz / H; // local z along the ridge
    kit.add(1, g.a[0], g.a[1] - 0.03, g.a[2], nz, -nx, 0.24, 0.1, L, K.Clay, mixHex(plan.o.rgb, 0, plan.o.mat === RMat.Clay ? 0.05 : 0.2), 0, -Math.asin(dy / L)); }
  const pw = (e: { x: number; z: number; tx: number; tz: number }, u: number, inset: number): [number, number] => [e.x + e.tx * u + e.tz * inset, e.z + e.tz * u - e.tx * inset]; // outward = (-tz, tx)
  if (plan.rise > 1.6 && o.nf >= 2 && q.win !== Win.Lattice /* temples have no attic windows */) {
    for (const e of plan.slopes) {
      const ang = Math.atan(e.k), l = o.layouts.get(e.ring * 65536 + e.src); if (e.fl & Edge.Party || !l || !l.n || e.L < 3) continue;
      const wantD = mans ? (l.street ? 1 : 0.35) : e.k > 0.75 && plan.rise > 2.6 ? (o.historic ? 0.6 : 0.32) : 0; if (r() < wantD) {
        const every = l.n > 7 && !mans ? 3 : l.pitch < 2.1 ? 2 : l.n > 3 && !mans ? 2 : 1, w = Math.min(1.25, l.ww + 0.32), base = mans ? 0.28 : 0.55, h = Math.min(mans ? plan.rise * (plan.kind === 'band' ? 0.92 : 0.72) - 0.35 : plan.rise * 0.55, 1.75);
        if (h > 1) for (let c = (every - 1) >> 1; c < l.n; c += every) { const u = colU(l, c) + e.L / 2; if (u < w / 2 + 0.25 || u > e.L - w / 2 - 0.25) continue; const df = -(base / e.k) + 0.06, db = -((base + h) / e.k) - 0.12; dormer(s, e, u, plan.eave + base - 0.05, df, db, w, h, q, l.seed + c, plan.o, o.lod); }
      } else if (e.k < 1.7 && !mans && e.depth > 2.2 && r() < 0.35) { const u = e.L * (0.25 + 0.5 * r()), t = e.depth * 0.55, [x, z] = pw(e, u, t); put(1, false, x, plan.eave + e.k * t + 0.02, z, e.tx, e.tz, 0.78, 0.09, 1.1, K.Glass, 0x4a5a66, 0, ang); }
    }
  }
  const e = plan.slopes.reduce<RoofPlan['slopes'][0] | null>((b, v) => (!b || v.L > b.L ? v : b), null);
  if (e && plan.area > 34 && r() < (o.country === 'JP' || o.country === 'TH' || o.type === BType.Industrial ? 0.02 : 0.72)) {
    const m = plan.area > 170 ? 2 : 1; for (let i = 0; i < m; i++) { const u = i ? e.L - 0.75 : e.L > 4 && r() < 0.7 ? 0.75 : e.L * 0.4, t = Math.min(mans ? e.depth + 0.9 : e.depth * (0.72 + 0.2 * r()), Math.sqrt(plan.area) * 0.45), [x, z] = pw(e, u, t + 0.45), yb = plan.eave + Math.min(plan.rise, e.k * t) - 0.5, yt = plan.eave + plan.rise + 0.55 + 0.6 * r(), pots = brick ? 2 + ((r() * 3) | 0) : 1, w = brick ? 0.35 + pots * 0.26 : 0.6, c = brick ? 0x9a5f48 : mixHex(q.rgb, 0xffffff, 0.2);
      put(0, false, x, yb, z, e.tx, e.tz, 0.52, yt - yb, w, brick ? K.Brick : K.Paint, c); const c2 = (k: number): [number, number] => [x - e.tz * k, z + e.tx * k]; const [bx, bz] = c2(-0.05); put(1, false, bx, yt, bz, e.tx, e.tz, 0.64, 0.09, w + 0.1, K.Stone, 0xb5ada0); if (brick) for (let k = 0; k < pots; k++) { const [px, pz] = c2(0.16 + k * 0.26); put(1, true, px, yt + 0.08, pz, e.tx, e.tz, 0.2, 0.34, 0.2, K.Clay, 0xb06a48); } else { const [px, pz] = c2(0.02); put(1, false, px, yt + 0.24, pz, e.tx, e.tz, 0.62, 0.06, w - 0.04, K.Clay, plan.o.rgb); put(1, false, px, yt + 0.08, pz, e.tx, e.tz, 0.4, 0.17, w - 0.2, K.Dark, 0x3a3634); } }
  }
  if (r() < 0.25 && e) aerial(put, ...pw(e, e.L * 0.6, e.depth * 0.9), plan.eave + plan.rise * 0.9, r);
}

function dormer(s: Shell, e: { x: number; z: number; tx: number; tz: number }, u: number, y: number, df: number, db: number, w: number, h: number, q: Spec, seed: number, ro: RoofPlan['o'], lod: number) {
  const nx = -e.tz, nz = e.tx, P = (a: number, d: number): [number, number] => [e.x + e.tx * (u + a) + nx * d, e.z + e.tz * (u + a) + nz * d], hw = w / 2, [ax, az] = P(-hw, df), [bx, bz] = P(hw, df), [cx, cz] = P(hw, db), [dx, dz] = P(-hw, db);
  const spec: Spec = { ...q, rgb: TRIM[q.trim], mat: Wall.Paint, win: q.win === Win.Sash ? Win.Sash : Win.Casement, pitch: w - 0.12, ww: w - 0.42, wh: h - 0.5, sill: 0.28, nf: 1, gh: h, fh: h, surround: 0, shutters: false, balc: Balc.None, ground: Ground.Same, quoins: false, attic: false, cornice: 0, ac: false }, L = layout(spec, w, h, -5, -5, { street: false, party: false, shop: false, main: false, seed }); L.w[1] = (L.w[1] & ~0xff00) | (1 << 8);
  s.set(L.w); s.q(s.v(ax, y, az, nx, 0, nz, -hw, 0), s.v(bx, y, bz, nx, 0, nz, hw, 0), s.v(bx, y + h, bz, nx, 0, nz, hw, h), s.v(ax, y + h, az, nx, 0, nz, -hw, h));
  s.plain(ro.rgb, ro.mat, 128); const D = df - db; s.q(s.v(bx, y, bz, e.tx, 0, e.tz, 0, 0), s.v(cx, y, cz, e.tx, 0, e.tz, D, 0), s.v(cx, y + h, cz, e.tx, 0, e.tz, D, h), s.v(bx, y + h, bz, e.tx, 0, e.tz, 0, h)); s.q(s.v(dx, y, dz, -e.tx, 0, -e.tz, 0, 0), s.v(ax, y, az, -e.tx, 0, -e.tz, D, 0), s.v(ax, y + h, az, -e.tx, 0, -e.tz, D, h), s.v(dx, y + h, dz, -e.tx, 0, -e.tz, 0, h));
  // little gabled cap, ridge running back into the roof
  const g = 0.32, ov = 0.12, [mx, mz] = P(0, df + ov), [kx, kz] = P(0, db - (g / 1.2)), [lx, lz] = P(-hw - ov, df + ov), [rx, rz] = P(hw + ov, df + ov), [l2x, l2z] = P(-hw - ov, db), [r2x, r2z] = P(hw + ov, db), n = 1 / Math.hypot(g, hw + ov), sx = g * n, sy = (hw + ov) * n, yy = y + h;
  s.q(s.v(rx, yy, rz, e.tx * sx, sy, e.tz * sx, 0, 0), s.v(r2x, yy, r2z, e.tx * sx, sy, e.tz * sx, D, 0), s.v(kx, yy + g, kz, e.tx * sx, sy, e.tz * sx, D, 0.8), s.v(mx, yy + g, mz, e.tx * sx, sy, e.tz * sx, 0, 0.8)); s.q(s.v(l2x, yy, l2z, -e.tx * sx, sy, -e.tz * sx, 0, 0), s.v(lx, yy, lz, -e.tx * sx, sy, -e.tz * sx, D, 0), s.v(mx, yy + g, mz, -e.tx * sx, sy, -e.tz * sx, D, 0.8), s.v(kx, yy + g, kz, -e.tx * sx, sy, -e.tz * sx, 0, 0.8));
  s.plain(TRIM[q.trim], Wall.Paint); s.t(s.v(lx, yy, lz, nx, 0, nz, 0, 0), s.v(rx, yy, rz, nx, 0, nz, w, 0), s.v(mx, yy + g, mz, nx, 0, nz, w / 2, g)); void lod;
}
function aerial(put: Put, x: number, z: number, y: number, r: () => number) {
  const h = 1.6 + 1.2 * r(), a = r() * 6.28, tx = Math.cos(a), tz = Math.sin(a); put(1, true, x, y, z, 1, 0, 0.045, h, 0.045, K.Iron, 0x9a9d9c); put(1, false, x + tz * 0.45, y + h - 0.12, z - tx * 0.45, tx, tz, 0.025, 0.025, 1.0, K.Iron, 0x9a9d9c); for (let i = 0; i < 5; i++) put(1, false, x + tz * (0.4 - i * 0.2), y + h - 0.11, z - tx * (0.4 - i * 0.2), tx, tz, 0.55 - i * 0.05, 0.018, 0.018, K.Iron, 0x9a9d9c);
}

function flatRoof(put: Put, plan: RoofPlan, q: Spec, o: RoofOpts, r: () => number, tx: number, tz: number) {
  const st = o.style, deck = plan.kind === 'band' && plan.inner ? plan.inner : plan.rings.map((h) => h.p), p = deck[0], hs = deck.slice(1), y = plan.deck, nx = -tz, nz = tx, n = p.length / 2, used: number[][] = []; if (plan.area < 22) return;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
  const free = (x: number, z: number, m: number) => { let inn = false; for (const g of [p, ...hs]) for (let i = 0, j = g.length - 2; i < g.length; j = i, i += 2) { const ax = g[j], az = g[j + 1], bx = g[i], bz = g[i + 1]; if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) inn = !inn; const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1); if (Math.hypot(ax + dx * t - x, az + dz * t - z) < m) return false; } return inn && used.every((u) => Math.hypot(u[0] - x, u[1] - z) > m + u[2]); };
  const spot = (m: number, tries = 9): [number, number] | null => { for (let i = 0; i < tries; i++) { const x = x0 + (x1 - x0) * r(), z = z0 + (z1 - z0) * r(); if (free(x, z, m)) { used.push([x, z, m]); return [x, z]; } } return null; };
  const big = plan.area > 420, tall = o.H > 28, living = q.lit === 0 || q.lit === 2, wallC = mixHex(q.rgb, 0xcfcac0, 0.35); void n;
  // stair or lift head
  if (o.nf >= 3 && plan.area > 60) { const c = spot(plan.area > 130 ? 2.4 : 1.7); if (c) { const w = plan.area > 130 ? 3.4 : 2.3, d = w * 1.15, h = tall ? 3.4 : 2.45; put(0, false, c[0] - nx * d / 2, y - 0.05, c[1] - nz * d / 2, tx, tz, w, h, d, K.Paint, wallC); put(0, false, c[0] - nx * (d / 2 + 0.12), y + h - 0.05, c[1] - nz * (d / 2 + 0.12), tx, tz, w + 0.24, 0.12, d + 0.24, K.Concrete, 0xb0aca3); put(1, false, c[0] + nx * d / 2 + tx * 0.3, y, c[1] + nz * d / 2 + tz * 0.3, tx, tz, 0.9, 2.05, 0.03, K.Door, 0x6b7076); } }
  if (tall && plan.area > 250) { const c = spot(4, 14); if (c) put(0, false, c[0] - nx * 3, y - 0.05, c[1] - nz * 3, tx, tz, 7, 3.2, 6, K.AcFront, 0xb9bbb7); }
  const water = o.country === 'US' && o.H > 17 && o.H < 90 && plan.area > 110 ? 0.4 : 0; if (r() < water) { const c = spot(1.8); if (c) { for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) put(1, false, c[0] + tx * a + nx * (b - 0.08), y, c[1] + tz * a + nz * (b - 0.08), tx, tz, 0.16, 2.6, 0.16, K.Iron, 0x4c4a48); put(0, true, c[0] - nx * 1.45, y + 2.6, c[1] - nz * 1.45, tx, tz, 2.9, 2.9, 2.9, K.Door, 0x7a5a42); put(0, true, c[0] - nx * 1.1, y + 5.5, c[1] - nz * 1.1, tx, tz, 2.2, 0.35, 2.2, K.Slate, 0x55504b); put(1, true, c[0] - nx * 0.6, y + 5.85, c[1] - nz * 0.6, tx, tz, 1.2, 0.35, 1.2, K.Slate, 0x55504b); } }
  if (living) for (let i = 0, m = r() < st.roofTanks ? 1 + ((r() * Math.min(4, plan.area / 70)) | 0) : 0; i < m; i++) { const c = spot(0.95); if (!c) break; const solar = ['TR', 'GR', 'CY', 'IL', 'JO', 'LB', 'PT', 'ES', 'IT', 'MT', 'CN'].includes(o.country) && r() < 0.7, k = r();
    if (solar) { put(0, false, c[0] - nx * 0.7, y + 1.2, c[1] - nz * 0.7, tx, tz, 1.9, 0.06, 1.5, K.Solar, 0x1f2c40, 0, 0.72); put(0, false, c[0] - nx * 0.95, y + 1.15, c[1] - nz * 0.95, tx, tz, 1.7, 0.42, 0.42, K.Zinc, 0xc9cccc); for (const s of [-0.75, 0.75]) put(1, false, c[0] + tx * s - nx * 0.75, y, c[1] + tz * s - nz * 0.75, tx, tz, 0.05, 1.2, 0.05, K.Iron, 0x7d8183); }
    else { put(0, false, c[0] - nx * 0.6, y, c[1] - nz * 0.6, tx, tz, 1.3, 0.35, 1.2, K.Concrete, 0xa9a49a); put(0, true, c[0] - nx * 0.55, y + 0.35, c[1] - nz * 0.55, tx, tz, 1.1, 1.35, 1.1, K.Paint, k < 0.35 ? 0x2b2f33 : k < 0.65 ? 0x3c6f9e : 0xe3e2dc); put(1, true, c[0] - nx * 0.25, y + 1.7, c[1] - nz * 0.25, tx, tz, 0.5, 0.08, 0.5, K.Paint, k < 0.35 ? 0x202326 : 0xd0cfc9); } }
  const units = living ? (r() < st.acUnits ? 1 + ((r() * 3) | 0) : 0) : Math.min(8, 1 + ((plan.area / 160) | 0)); for (let i = 0; i < units; i++) { const c = spot(big ? 1.5 : 1); if (!c) break; const s = living ? 0.9 : 1.5 + 0.8 * r(); put(0, false, c[0] - nx * s * 0.4, y + 0.12, c[1] - nz * s * 0.4, tx, tz, s, s * 0.75, s * 0.8, K.AcFront, 0xc9cac6); }
  // department stores, malls, blocks: ranks of machines and long skylights instead of an empty field
  if (plan.area > 700) for (let i = 0, m = Math.min(12, Math.round(plan.area / 420)); i < m; i++) {
    const sky = r() < 0.4, c = spot(sky ? 3.4 : 3, 5); if (!c) continue;
    if (sky) for (let k = -1; k < 2; k++) { put(0, false, c[0] + tx * k * 2.1 - nx * 1.4, y - 0.02, c[1] + tz * k * 2.1 - nz * 1.4, tx, tz, 1.5, 0.34, 2.8, K.Paint, 0xc9c8c2); put(0, false, c[0] + tx * k * 2.1 - nx * 1.28, y + 0.32, c[1] + tz * k * 2.1 - nz * 1.28, tx, tz, 1.26, 0.05, 2.56, K.Glass, 0x55666f); }
    else for (let k = 0, l = 2 + ((r() * 3) | 0); k < l; k++) put(0, false, c[0] + tx * (k - (l - 1) / 2) * 1.7 - nx * 0.55, y + 0.15, c[1] + tz * (k - (l - 1) / 2) * 1.7 - nz * 0.55, tx, tz, 1.25, 1.35, 1.1, K.AcFront, 0xc4c6c3);
  }
  if (!living && plan.area > 300) { const c = spot(1.2); if (c) { const L = Math.min(7, Math.sqrt(plan.area) * 0.35); put(0, false, c[0], y + 0.25, c[1], tx, tz, L, 0.45, 0.5, K.Zinc, 0xb4b8b8); } }
  for (let i = 0, m = Math.min(7, 1 + ((plan.area / 90) | 0)); i < m; i++) { const c = spot(0.5, 3); if (c) put(1, r() < 0.6, c[0], y, c[1], tx, tz, 0.22 + 0.2 * r(), 0.5 + 0.5 * r(), 0.28, K.Zinc, 0xaaaca9); }
  if (q.old && living && ['FR', 'GB', 'IE', 'IT', 'ES', 'PT', 'US', 'BE', 'NL', 'AR'].includes(o.country)) { for (let i = 0; i < n; i++) if (plan.rings[0].fl[i] & Edge.Party && r() < 0.7) { const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1], L = Math.hypot(bx - ax, bz - az); if (L < 5) continue; const dx = (bx - ax) / L, dz = (bz - az) / L, t = L * (0.3 + 0.4 * r()), pots = 3 + ((r() * 4) | 0), w = pots * 0.3 + 0.3, x = ax + dx * t, z = az + dz * t; put(0, false, x - dz * 0.05, y, z + dx * 0.05, -dx, -dz, w, 1.7, 0.5, q.mat === Wall.Brick ? K.Brick : K.Paint, q.mat === Wall.Brick ? q.rgb : mixHex(q.rgb, 0xb7a68f, 0.4)); void nx; for (let k = 0; k < pots; k++) { const m = (k - (pots - 1) / 2) * 0.3; put(1, true, x + dx * m - dz * -0.2, y + 1.7, z + dz * m + dx * -0.2, -dx, -dz, 0.2, 0.36, 0.2, K.Clay, 0xb06a48); } } }
  if (plan.o.mat === RMat.Terrace || (living && o.nf > 2 && r() < 0.3)) { const ring = plan.rings[0]; for (let i = 0; i < n; i++) { if (ring.fl[i] & Edge.Party) continue; const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1], L = Math.hypot(bx - ax, bz - az); if (L < 1.2 || plan.o.parapet > 0.85) continue; const dx = (bx - ax) / L, dz = (bz - az) / L, mx = (ax + bx) / 2 - dz * 0.14, mz = (az + bz) / 2 + dx * 0.14, h = 1.05 - plan.o.parapet; if (h < 0.2) continue; put(1, false, mx, plan.o.top, mz, -dx, -dz, L - 0.2, h, 0.025, K.Rail, 0x3a3e40); put(1, false, mx, plan.o.top + h, mz, -dx, -dz, L - 0.16, 0.045, 0.05, K.Iron, 0x3a3e40); }
    const c = spot(1.4); if (c && living) { put(1, true, c[0] - nx * 0.45, y + 0.7, c[1] - nz * 0.45, tx, tz, 0.9, 0.04, 0.9, K.Paint, 0xe3ded2); put(1, true, c[0] - nx * 0.03, y, c[1] - nz * 0.03, tx, tz, 0.06, 0.7, 0.06, K.Iron, 0x7d8183); for (const s of [-0.75, 0.75]) put(1, false, c[0] + tx * s, y, c[1] + tz * s, tx, tz, 0.42, 0.45, 0.42, K.Door, 0x8a6547); } }
  if (r() < (living ? 0.4 : 0.2)) { const c = spot(0.8); if (c) aerial(put, c[0], c[1], y, r); }
  if (living && r() < st.laundry * 2) { const c = spot(1.6); if (c) { for (const s of [-1.5, 1.5]) put(1, true, c[0] + tx * s, y, c[1] + tz * s, tx, tz, 0.05, 1.9, 0.05, K.Iron, 0x8d9295); for (let i = 0; i < 6; i++) put(1, false, c[0] + tx * (i * 0.48 - 1.2), y + 1.05, c[1] + tz * (i * 0.48 - 1.2), tx, tz, 0.42, 0.78, 0.015, K.Cloth, AWNING[(r() * 8) | 0], 80); } }
}
