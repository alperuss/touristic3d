/** Buildings of one cell -> typed arrays. Pure: runs in a worker, on the main thread and in tests. */
import { BFlag, BType, Edge, GRID, Roof, type CellData } from '../../contracts';
import { clamp, rng } from '../../core/math';
import { pick, type StyleProfile } from '../../core/style';
import { roofDetails, wallDetails, type Frame3 } from './details';
import { design, layout, palette, mixHex, RMat, Wall, Win, type Layout } from './facade';
import { bakeBox, K, Kit, Shell, type KitData, type ShellData } from './mesh';
import { RoofPlan, ringArea } from './roofs';

export interface CellIn { w: number; d: number; height: Float32Array; b: Omit<CellData['buildings'], 'id'> }
export interface BuildOpts { lod: number; style: StyleProfile; country: string; words: number }
export interface CellOut { shell: ShellData; kit: KitData | null; cyl: KitData | null; minY: number; maxY: number; stats: { buildings: number; walls: number; ms: number } }

const GABLE_FRONT = new Set(['NL', 'BE', 'DE', 'DK', 'PL', 'CZ', 'EE', 'LV', 'LT', 'LU', 'NO', 'SE', 'CH', 'AT']);
const KAWARA = new Set(['JP', 'KR', 'CN', 'TW', 'VN']);

export function sampler(c: Pick<CellIn, 'w' | 'd' | 'height'>) {
  const n = GRID + 1, h = c.height;
  return (x: number, z: number) => { const fx = clamp((x / c.w + 0.5) * GRID, 0, GRID - 1e-4), fz = clamp((z / c.d + 0.5) * GRID, 0, GRID - 1e-4), ix = fx | 0, iz = fz | 0, u = fx - ix, v = fz - iz, i = iz * n + ix, a = h[i], d = h[i + n + 1]; return u >= v ? a + (h[i + 1] - a) * u + (d - h[i + 1]) * v : a + (d - h[i + n]) * u + (h[i + n] - a) * v; };
}
const hexAt = (a: Uint8Array, i: number) => (a[i * 3] << 16) | (a[i * 3 + 1] << 8) | a[i * 3 + 2];
const lum = (c: number) => (0.3 * (c >> 16) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255)) / 255;

function roofMaterial(rgb: number, flat: boolean, o: { style: StyleProfile; country: string; type: BType; part: boolean; blind: boolean; known: boolean; fine: boolean /* monument or public building: no roof garden */; r: () => number; nf: number; roof: Roof; area: number }): { mat: RMat; rgb: number } {
  const r = rgb >> 16, g = (rgb >> 8) & 255, b = rgb & 255, red = r > g * 1.22 && r > b * 1.35, green = g > r * 1.02 && g > b * 1.02, L = lum(rgb);
  if (flat) {
    if (o.part && o.blind) return { mat: L > 0.75 ? RMat.Concrete : RMat.Seam, rgb };
    if (o.type === BType.Industrial) return { mat: o.r() < 0.6 ? RMat.Seam : RMat.Membrane, rgb: mixHex(rgb, 0x9a9c9a, 0.6) };
    const warm = red || o.style.roofTanks > 0.35, q = o.r(); // hot countries live on their roofs
    if (warm && q < 0.45) return { mat: RMat.Terrace, rgb: red ? mixHex(rgb, 0xb08a70, 0.5) : mixHex(rgb, 0xc2b39c, 0.5) };
    if (warm || q < 0.18) return { mat: RMat.Concrete, rgb: mixHex(rgb, 0xaba59a, 0.65) };
    if (q < 0.34) return { mat: RMat.Gravel, rgb: mixHex(rgb, 0xa39d92, 0.6) }; if (q < 0.4 && o.area > 200 && !o.fine) return { mat: RMat.Garden, rgb: 0x5d7040 }; if (q < 0.5) return { mat: RMat.Terrace, rgb: mixHex(rgb, 0xa79f92, 0.6) };
    return { mat: RMat.Membrane, rgb: mixHex(rgb, L > 0.6 ? 0xb9b7b0 : 0x7a7b7a, 0.55) };
  }
  if (o.roof === Roof.Dome || o.roof === Roof.Onion) return { mat: red ? RMat.Clay : L > 0.78 ? RMat.Concrete : RMat.Seam, rgb };
  if (red) return { mat: RMat.Clay, rgb }; if (green) return { mat: RMat.Seam, rgb };
  if (o.type === BType.Industrial || o.part) return { mat: RMat.Seam, rgb };
  if (KAWARA.has(o.country)) return { mat: RMat.Kawara, rgb: L > 0.5 ? mixHex(rgb, 0x5a6066, 0.5) : rgb };
  if (o.country === 'US' || o.country === 'CA') return { mat: RMat.Shingle, rgb };
  if (o.style.acUnits > 0.55 && o.r() < 0.5) return { mat: RMat.Corrugated, rgb: mixHex(rgb, 0x9a9a94, 0.4) };
  return { mat: o.roof === Roof.Mansard || o.r() < 0.35 ? RMat.Seam : RMat.Slate, rgb };
}

const SHELL = new Shell(), BOX = new Kit(), CYL = new Kit(), KEEP = new Uint32Array(8);
export function buildCell(c: CellIn, o: BuildOpts): CellOut {
  const t0 = performance.now(), b = c.b, s = SHELL.reset(), lod = o.lod, near = lod === 0, kit = near ? BOX.reset() : null, cyl = near ? CYL.reset() : null, gy = sampler(c), st = o.style, pal = palette(st), upright = st.verticalSigns ?? 0; let count = 0, walls = 0;
  const bulk = new Map<number, number>(); for (let i = 0; i < b.n; i++) if (b.flags[i] & BFlag.Part) bulk.set(b.seed[i], Math.max(bulk.get(b.seed[i]) ?? 0, b.height[i])); // parts share the seed of their building
  for (let i = 0; i < b.n; i++) {
    const fl = b.flags[i]; if (fl & BFlag.Hidden) continue;
    const r0 = b.ring[i], r1 = b.ring[i + 1]; if (r1 <= r0) continue;
    const V0 = b.ringV[r0], V1 = b.ringV[r0 + 1], outer = b.v.subarray(V0 * 2, V1 * 2), outerFl = b.edge.subarray(V0, V1), type = b.type[i] as BType, part = (fl & BFlag.Part) !== 0; if (V1 - V0 < 3) continue;
    const holes: { p: Float32Array; fl: Uint8Array }[] = []; for (let k = r0 + 1; k < r1; k++) if (b.ringV[k + 1] - b.ringV[k] >= 3) holes.push({ p: b.v.subarray(b.ringV[k] * 2, b.ringV[k + 1] * 2), fl: b.edge.subarray(b.ringV[k], b.ringV[k + 1]) });
    const area = ringArea(outer), top = b.groundMin[i] + b.height[i], bottom = b.minHeight[i] > 0.3 ? b.groundMin[i] + b.minHeight[i] : NaN, floating = !Number.isNaN(bottom); if (!(area > 0.5) || !(top > b.groundMin[i] + 0.3) || (floating && top - bottom < 0.1)) continue;
    count++; const seed = b.seed[i], r = rng(seed * 2654435 + 77), roof = b.roof[i] as Roof;

    // the entrance fixes the ground-floor line
    let main = -1, mainL = 0, maxEdge = 0; const n = outerFl.length, EL = (k: number) => { const j = (k + 1) % n; return Math.hypot(outer[j * 2] - outer[k * 2], outer[j * 2 + 1] - outer[k * 2 + 1]); };
    for (let k = 0; k < n; k++) { const L = EL(k); maxEdge = Math.max(maxEdge, L); if (outerFl[k] & Edge.Main && L > mainL) { main = k; mainL = L; } }
    if (main < 0) for (let k = 0; k < n; k++) if (!(outerFl[k] & Edge.Party) && EL(k) > mainL) { main = k; mainL = EL(k); }
    const doorAt = [0.5, 0.5, 0.2, 0.8][(seed >> 3) & 3]; let y0 = b.groundMax[i];
    if (main >= 0) { const j = (main + 1) % n, t = 1 - doorAt; y0 = gy(outer[main * 2] + (outer[j * 2] - outer[main * 2]) * t, outer[main * 2 + 1] + (outer[j * 2 + 1] - outer[main * 2 + 1]) * t); }
    const shops = (fl & BFlag.HasShops) !== 0; if (!part) y0 += shops ? 0.1 : type === BType.House || type === BType.Residential ? 0.18 + 0.4 * r() * r() : 0.2; if (y0 > top - 1.8) y0 = b.groundMin[i]; if (floating) y0 = bottom;
    let rise = clamp(b.roofHeight[i], 0, (top - y0) * (part ? 1 : 0.75)), pitched = roof !== Roof.Flat && rise > 0.25, band = 0, floors = b.floors[i];
    // deep blocks around courtyards get a steep zinc or slate attic all around instead of a plain flat top
    if (!pitched && !part && st.mansard && area > 60 && top - y0 > 11 && top - y0 < 34 && floors >= 4 && (type === BType.Residential || type === BType.Generic || type === BType.Hotel || type === BType.Commercial || type === BType.Office || type === BType.Civic) && r() < st.mansard * 1.15) { band = 0.95; rise = 2.7; floors--; pitched = true; }
    const wallC = hexAt(b.color, i) || pick(st.walls, r()).hex, spire = part && b.roofHeight[i] > Math.sqrt(area) * 1.2, roofC = hexAt(b.roofColor, i) || (spire ? (type === BType.Mosque ? 0x8f9aa3 : mixHex(wallC, 0xa89a83, 0.7)) /* lead or stone, not house tiles */ : 0) || (roof === Roof.Dome || roof === Roof.Onion ? 0x8f9aa3 : 0) || pick(pitched ? st.roofs : st.flatRoofs ?? st.roofs, r()).hex;
    const q = design({ type, flags: fl, H: top - (pitched ? rise : 0) - y0, floors, area, color: wallC, seed, style: st, pitched, maxEdge, edges: n, country: o.country, pal, bulk: part ? bulk.get(seed) : undefined, floating }), relic = !part && type === BType.Small && (fl & (BFlag.Historic | BFlag.Monument)) === BFlag.Historic;
    if (relic) { q.mat = Wall.Rubble; q.rgb = hexAt(b.color, i) || mixHex(o.style.walls[0].hex, [0xb8a27c, 0xa8967a, 0xc2ae88][seed % 3], 0.85); q.blind = true; q.win = Win.None; q.parapet = 0.12; q.quoins = false; q.cornice = 0; q.trim = 1; } // mastabas, foundations, free-standing old walls: solid masonry
    const rm = relic ? { mat: RMat.Gravel, rgb: mixHex(q.rgb, 0xffffff, 0.06) } : roofMaterial(roofC, !pitched, { style: st, country: o.country, type, part, known: (fl & BFlag.ColorKnown) !== 0, fine: (fl & (BFlag.Monument | BFlag.Historic)) !== 0 || type === BType.Civic || type === BType.Religious || type === BType.Entertainment, blind: q.blind, r, nf: q.nf, roof, area });
    const plan = new RoofPlan({ band, capRgb: pick(st.flatRoofs ?? st.roofs, 0.5).hex, outer, outerFl, holes, roof, top, rise, axis: b.axis[i], rgb: rm.rgb, mat: rm.mat, age: q.age, lod, part, parapet: Math.min(q.parapet, (top - y0) * 0.2), trim: q.trim, wallRgb: q.rgb, seed, gableFront: GABLE_FRONT.has(o.country) && !!(fl & BFlag.Historic) || GABLE_FRONT.has(o.country) && o.country !== 'DE' && area < 180, overhang: type === BType.House ? 0.45 : q.old ? 0.38 : 0.3, canopy: type === BType.Roof });
    const base = floating ? bottom : b.groundMin[i] - 0.6, H = plan.eave - y0, layouts = new Map<number, Layout>();

    if (type === BType.Roof && !part) { canopy(s, kit, cyl, plan, outer, y0, top, rm.rgb, gy); continue; }
    const side = (p: ArrayLike<number>, f: ArrayLike<number>, ring: number) => {
      const m = p.length / 2, frames: { l: Layout; f: Frame3; fl: number; src: number }[] = [];
      for (let k = 0; k < m; k++) {
        const j = (k + 1) % m, ax = p[k * 2], az = p[k * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.02) continue; walls++;
        const nx = (bz - az) / L, nz = -(bx - ax) / L, ya = plan.wallTop(ax, az), yb = plan.wallTop(bx, bz), gA = floating ? -50 : gy(bx, bz) - y0, gB = floating ? -50 : gy(ax, az) - y0, party = (f[k] & Edge.Party) !== 0, street = (f[k] & (Edge.Street | Edge.Main)) !== 0;
        const l = layout(q, L, Math.min(H, Math.max(ya, yb) - y0 - (plan.kind === 'flat' ? 0 : 0)), gA, gB, { street, party, shop: (f[k] & Edge.Shop) !== 0 && !floating, main: !relic && k === main && ring === 0 && (!part || (!floating && (f[k] & Edge.Main) !== 0)), seed: (seed * 37 + k * 11) & 255, doorAt });
        layouts.set(ring * 65536 + k, l); s.set(l.w); const h = L / 2, v = [s.v(bx, base, bz, nx, 0, nz, -h, base - y0), s.v(ax, base, az, nx, 0, nz, h, base - y0), s.v(ax, ya, az, nx, 0, nz, h, ya - y0), s.v(bx, yb, bz, nx, 0, nz, -h, yb - y0)]; s.q(v[0], v[1], v[2], v[3]);
        if (near) frames.push({ l, f: { x: (ax + bx) / 2, z: (az + bz) / 2, tx: (ax - bx) / L, tz: (az - bz) / L, y0 }, fl: f[k], src: k });
      }
      if (near && !(part && q.blind) && !relic) for (let k = 0; k < frames.length; k++) { const g = frames[k], N = frames.length, prev = frames[(k + N - 1) % N], next = frames[(k + 1) % N], wrap = (a: typeof g, e: typeof g) => { const cr = a.f.tx * e.f.tz - a.f.tz * e.f.tx, dt = a.f.tx * e.f.tx + a.f.tz * e.f.tz; return cr <= 0 ? 0 : Math.min(1.2, cr / (1 + dt + 1e-3)); };
        // edges run right to left, so the next edge continues at the left end
        wallDetails(kit!, cyl!, g.l, q, g.f, { endL: next.fl & Edge.Party ? 0 : wrap(g, next), endR: prev.fl & Edge.Party ? 0 : wrap(prev, g), words: o.words, type, pitched: plan.kind !== 'flat', party: (g.fl & Edge.Party) !== 0, wordsVertical: upright, r, pal }); }
    };
    side(outer, outerFl, 0); holes.forEach((h, k) => side(h.p, h.fl, k + 1));
    if (floating && b.minHeight[i] > 1.5 && lod < 2) { s.plain(mixHex(q.rgb, 0, 0.1), Wall.Paint); plan.soffit(s, bottom); }
    plan.emit(s, kit, (ring, src, pts) => {
      KEEP.set(s.w); const l = layouts.get(ring * 65536 + src); const m = pts.length / 3, bx = pts[0], bz = pts[2], ax = pts[3], az = pts[5], L = Math.hypot(bx - ax, bz - az) || 1, nx = (bz - az) / L, nz = -(bx - ax) / L; if (l) s.set(l.w); else s.plain(q.rgb, q.mat);
      const id: number[] = []; for (let k = 0; k < m; k++) { const x = pts[k * 3], z = pts[k * 3 + 2]; id.push(s.v(x, pts[k * 3 + 1], z, nx, 0, nz, -((x - (ax + bx) / 2) * (bx - ax) + (z - (az + bz) / 2) * (bz - az)) / L, pts[k * 3 + 1] - y0)); }
      for (let k = 1; k + 1 < m; k++) s.t(id[0], id[k], id[k + 1]); s.set(KEEP); // the roof goes on in its own material
    });
    if (lod < 2 && !relic) roofDetails(s, kit, cyl, plan, q, { pal, style: st, country: o.country, type, nf: q.nf, H, lod, seed, part, historic: (fl & BFlag.Historic) !== 0, layouts, groundY: y0 });
  }
  return { shell: s.done(), kit: kit ? kit.done() : null, cyl: cyl ? cyl.done() : null, minY: s.nv ? s.minY : 0, maxY: s.nv ? s.maxY : 0, stats: { buildings: count, walls, ms: performance.now() - t0 } };
}

/** petrol station roofs, bus terminals, market halls: a slab on posts */
function canopy(s: Shell, kit: Kit | null, cyl: Kit | null, plan: RoofPlan, p: ArrayLike<number>, y0: number, top: number, rgb: number, gy: (x: number, z: number) => number) {
  const n = p.length / 2, th = Math.min(0.55, (top - y0) * 0.2), lo = plan.eave - th; plan.emit(s, kit, () => {}); s.plain(0xd9d6cd, Wall.Paint); plan.soffit(s, lo); void cyl;
  for (let k = 0; k < n; k++) { const j = (k + 1) % n, ax = p[k * 2], az = p[k * 2 + 1], bx = p[j * 2], bz = p[j * 2 + 1], L = Math.hypot(bx - ax, bz - az); if (L < 0.02) continue; const nx = (bz - az) / L, nz = -(bx - ax) / L, h = L / 2; s.plain(mixHex(rgb, 0xe4e2da, 0.5), Wall.Paint);
    s.q(s.v(bx, lo, bz, nx, 0, nz, -h, 0), s.v(ax, lo, az, nx, 0, nz, h, 0), s.v(ax, plan.wallTop(ax, az), az, nx, 0, nz, h, th), s.v(bx, plan.wallTop(bx, bz), bz, nx, 0, nz, -h, th));
    if (L < 2.5 || plan.rise > 12) continue; const m = Math.max(1, Math.round(L / 6)); for (let i = 0; i < m; i++) { const t = (i + 0.02) / m, x = ax + (bx - ax) * t + (plan.cx - ax) * 0.06, z = az + (bz - az) * t + (plan.cz - az) * 0.06, g = gy(x, z) - 0.3; if (lo - g > 26) break /* a tier of a tower, drawn as a roof in the map */; if (kit) kit.add(0, x, g, z, 1, 0, 0.24, lo - g, 0.24, K.Paint, 0xb9b8b2); else { s.plain(0xb9b8b2, Wall.Paint); bakeBox(s, x, g, z, 1, 0, 0.24, lo - g, 0.24); } } }
}
