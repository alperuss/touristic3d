/** Road paint and crossings: placed on the street chains after the ground is known, so that every zebra spans exactly from kerb to kerb. */
import { Mark } from '../contracts';
import { headingOf } from '../core/math';
import { yellowCentre } from '../core/region';
import type { BlockContext } from './context';
import type { Streets } from './ground';
import { arc } from './polyops';
import { SegGrid } from './roads';
import { Looks, Paving, rankOf, type Chain, type Node } from './streets';
import type { Feat } from './tiles';

export interface Paint { marks: { kind: Mark; p: number[] /* x,z.. */ }[]; crossings: { x: number; z: number; heading: number; length: number; width: number; kind: 0 | 1 }[] }

interface Hit { c: Chain; s: number; x: number; z: number; dx: number; dz: number; w: number; kind: 0 | 1; len: number; soft?: boolean }

/** left offset `o` of a stretch of the chain, as a polyline */
export function offsetLine(c: Chain, s0: number, s1: number, o: number | ((s: number) => number)): number[] {
  const p = c.pts, n = p.length / 2, out: number[] = [], f = typeof o === 'number' ? () => o : o;
  const at = (s: number, i: number, x: number, z: number) => { // i = segment ending at vertex i
    const ax = p[i * 2] - p[i * 2 - 2], az = p[i * 2 + 1] - p[i * 2 - 1], la = Math.hypot(ax, az) || 1; let nx = az / la, nz = -ax / la;
    if (i < n - 1 && Math.abs(c.cum[i] - s) < 1e-6) { const bx = p[i * 2 + 2] - p[i * 2], bz = p[i * 2 + 3] - p[i * 2 + 1], lb = Math.hypot(bx, bz) || 1, mx = bz / lb, mz = -bx / lb, k = 1 / Math.max(0.4, 1 + nx * mx + nz * mz); nx = (nx + mx) * k; nz = (nz + mz) * k; }
    out.push(x + nx * f(s), z + nz * f(s));
  };
  s0 = Math.max(0, s0); s1 = Math.min(c.len, s1); if (s1 - s0 < 0.05) return out;
  let i = 1; while (i < n - 1 && c.cum[i] <= s0) i++; const [x0, z0] = arc(c.cum, p, s0); at(s0 + 2e-6, i, x0, z0);
  while (i < n - 1 && c.cum[i] < s1 - 0.02) { if (c.cum[i] > s0 + 0.02) at(c.cum[i], i, p[i * 2], p[i * 2 + 1]); i++; }
  const [x1, z1] = arc(c.cum, p, s1); at(s1 - 2e-6, i, x1, z1); return out;
}

/** @param kerb line pieces between carriageway and everything else */
export function paintStreets(ctx: BlockContext, st: Streets, kerb: ArrayLike<number>[]): Paint {
  const out: Paint = { marks: [], crossings: [] }, main = st.chains.filter((c) => !c.minor && c.paving !== Paving.Dirt), g = new SegGrid(16), at: [Chain, number][] = [];
  for (const c of main) for (let i = 1; i < c.cum.length; i++) { g.add(c.pts[i * 2 - 2], c.pts[i * 2 - 1], c.pts[i * 2], c.pts[i * 2 + 1], at.length); at.push([c, i]); }
  const near = (x: number, z: number, R: number): { c: Chain; s: number; d: number; side: number } | null => {
    let b: { c: Chain; s: number; d: number; side: number } | null = null, bd = R;
    for (const id of g.query(x - R, z - R, x + R, z + R)) { const k = id * 4, ax = g.s[k], az = g.s[k + 1], ex = g.s[k + 2] - ax, ez = g.s[k + 3] - az, l2 = ex * ex + ez * ez || 1e-9, t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / l2)), d = Math.hypot(ax + ex * t - x, az + ez * t - z); if (d < bd) { bd = d; const [c, i] = at[g.owner[id]]; b = { c, s: c.cum[i - 1] + t * Math.sqrt(l2), d, side: (x - ax) * ez - (z - az) * ex > 0 ? 1 : -1 }; } }
    return b;
  };
  // --- signals ---------------------------------------------------------------------------
  const lights = ctx.infra.filter((f) => f.cls === 'traffic_signals' && f.type === 1 && f.tags.highway !== 'traffic_sign'), marked = ctx.infra.filter((f) => f.cls === 'crossing' && f.type === 1), bucket = new Map<number, Feat[]>(), key = (x: number, z: number) => Math.floor(x / 8) * 65536 + Math.floor(z / 8);
  for (const f of marked) { const k = key(f.parts[0][0], f.parts[0][1]), l = bucket.get(k); if (l) l.push(f); else bucket.set(k, [f]); }
  const info = (x: number, z: number, R: number): Feat | null => { let b: Feat | null = null, bd = R; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const f of bucket.get(key(x + i * 8, z + j * 8)) ?? []) { const d = Math.hypot(f.parts[0][0] - x, f.parts[0][1] - z); if (d < bd) { bd = d; b = f; } } return b; };
  const isSignal = (f: Feat) => f.tags.crossing === 'traffic_signals' || f.tags['crossing:signals'] === 'yes', noPaint = (f: Feat) => f.tags.crossing === 'unmarked' || f.tags.crossing === 'no' || f.tags.crossing === 'informal' || f.tags['crossing:markings'] === 'no', painted = (f: Feat | null) => !!f && (f.tags.crossing === 'marked' || f.tags.crossing === 'zebra' || f.tags.crossing_ref === 'zebra' || (!!f.tags['crossing:markings'] && f.tags['crossing:markings'] !== 'no'));
  const nodeAt = new Map<number, Node[]>(), nk = (x: number, z: number) => Math.floor(x / 30) * 65536 + Math.floor(z / 30); for (const n of st.nodes.values()) if (n.arms.filter((a) => !a.c.minor).length > 2) { const k = nk(n.x, n.z), l = nodeAt.get(k); if (l) l.push(n); else nodeAt.set(k, [n]); }
  const flag = (x: number, z: number, R: number) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const n of nodeAt.get(nk(x + i * 30, z + j * 30)) ?? []) if (Math.hypot(n.x - x, n.z - z) < R) n.signal = true; };
  for (const f of lights) flag(f.parts[0][0], f.parts[0][1], 24); for (const f of marked) if (isSignal(f)) flag(f.parts[0][0], f.parts[0][1], 20);

  // --- crossings -------------------------------------------------------------------------
  const by = new Map<Chain, Hit[]>(), K = Looks.lines(ctx.rect, kerb), R = ctx.rect;
  const width = (c: Chain) => (rankOf(c) >= 2 ? 4 : 3);
  const add = (c: Chain, s: number, dx: number, dz: number, kind: 0 | 1, soft = false): boolean => {
    const l = by.get(c) ?? [], w = width(c); if (l.some((h) => Math.abs(h.s - s) < Math.min(w + 0.5, 4.2))) return false;
    const [x, z] = arc(c.cum, c.pts, s), hw = hwAt(c, s); let i = 1; while (i < c.cum.length - 1 && c.cum[i] < s) i++; const tx = (c.pts[i * 2] - c.pts[i * 2 - 2]) / (c.cum[i] - c.cum[i - 1] || 1), tz = (c.pts[i * 2 + 1] - c.pts[i * 2 - 1]) / (c.cum[i] - c.cum[i - 1] || 1);
    let sin = Math.abs(dx * tz - dz * tx); if (sin < 0.6) { dx = -tz; dz = tx; sin = 1; } // a line that runs along the street is not a direction to walk in
    const max = hw / sin + 2.2, a = K.ray(x, z, dx, dz, max), b = K.ray(x, z, -dx, -dz, max), L = a + b; if (L < 2.2) return false;
    const h: Hit = { c, s, x: x + (dx * (a - b)) / 2, z: z + (dz * (a - b)) / 2, dx, dz, w, kind, len: L, soft }; if (l.length) l.push(h); else by.set(c, [h]); return true;
  };
  for (const p of st.paths) {
    if (p.runs[0].e.sub !== 'crosswalk') continue;
    for (let i = 1; i < p.cum.length; i++) {
      const ax = p.pts[i * 2 - 2], az = p.pts[i * 2 - 1], dx = p.pts[i * 2] - ax, dz = p.pts[i * 2 + 1] - az, l = Math.hypot(dx, dz); if (l < 0.3) continue; const ux = dx / l, uz = dz / l, e = 0.6;
      for (const id of g.query(Math.min(ax, ax + dx) - e, Math.min(az, az + dz) - e, Math.max(ax, ax + dx) + e, Math.max(az, az + dz) + e).slice()) {
        const k = id * 4, vx = g.s[k + 2] - g.s[k], vz = g.s[k + 3] - g.s[k + 1], det = vx * uz - vz * ux, m = Math.hypot(vx, vz); if (Math.abs(det) < 0.25 * m) continue; const px = g.s[k] - ax, pz = g.s[k + 1] - az, t = (vx * pz - vz * px) / det, u = (ux * pz - uz * px) / det; if (t < -e || t > l + e || u < -0.05 || u > 1.05) continue;
        const [c, j] = at[g.owner[id]], s = Math.min(c.len, Math.max(0, c.cum[j - 1] + u * m)), f = info(ax + ux * t, az + uz * t, 4); if (f && noPaint(f)) continue; if (c.paving === Paving.Cobble && !painted(f) && !(f && isSignal(f))) continue;
        add(c, s, ux, uz, f && isSignal(f) ? 1 : 0);
      }
    }
  }
  for (const f of marked) {
    if (noPaint(f)) continue; const [x, z] = f.parts[0], q = near(x, z, 2.6); if (!q || (q.c.paving === Paving.Cobble && !painted(f) && !isSignal(f))) continue; const sig = isSignal(f);
    // stop position of a light shared by several mapped nodes: one zebra is enough
    let i = 1; while (i < q.c.cum.length - 1 && q.c.cum[i] < q.s) i++; const tx = q.c.pts[i * 2] - q.c.pts[i * 2 - 2], tz = q.c.pts[i * 2 + 1] - q.c.pts[i * 2 - 1], l = Math.hypot(tx, tz) || 1; add(q.c, q.s, -tz / l, tx / l, sig ? 1 : 0);
  }
  // big junctions in towns that have none in the data
  for (const n of st.nodes.values()) {
    const A = n.arms.filter((a) => !a.c.minor); if (A.length < 3) continue; const top = Math.max(...A.map((a) => rankOf(a.c))); if (top > 4 || (!n.signal && (top < 3 || A.filter((a) => rankOf(a.c) >= 2).length < 3))) continue;
    if (marked.length && [...by.values()].some((l) => l.some((h) => !h.soft && Math.hypot(h.x - n.x, h.z - n.z) < 40)) || marked.some((f) => Math.hypot(f.parts[0][0] - n.x, f.parts[0][1] - n.z) < 40)) continue;
    for (const a of A) { const c = a.c, r = a.end ? c.runs[c.runs.length - 1] : c.runs[0], d = c.set[a.end] + width(c) / 2 + 1.4; if (r.l < 0.5 || r.r < 0.5 || c.paving !== Paving.Asphalt || c.len < d + 14 || rankOf(c) > 4) continue; add(c, a.end ? c.len - d : d, -a.dz, a.dx, n.signal ? 1 : 0, true); }
  }
  for (const l of by.values()) for (const h of l) if (h.x >= R.x0 && h.x < R.x1 && h.z >= R.z0 && h.z < R.z1) out.crossings.push({ x: h.x, z: h.z, heading: headingOf(h.dx, h.dz), length: Math.max(1.5, h.len - 0.1), width: h.w, kind: h.kind });

  // --- lines -----------------------------------------------------------------------------
  const left = ctx.left, yellow = yellowCentre(ctx.area.country), us = ctx.area.country === 'US' || ctx.area.country === 'CA', stops = new Map<Chain, { s: number; side: number }[]>();
  for (const f of ctx.infra) { if (f.cls !== 'bus_stop' || f.type !== 1) continue; const [x, z] = f.parts[0], q = near(x, z, 14); if (!q || q.d > hwAt(q.c, q.s) + 7) continue; const l = stops.get(q.c); if (l) l.push({ s: q.s, side: q.side }); else stops.set(q.c, [{ s: q.s, side: q.side }]); }
  for (const c of main) {
    if (c.paving !== Paving.Asphalt || c.len < 3) continue;
    const rank = rankOf(c), e = c.runs[0].e, dir = e.oneway * (c.runs[0].rev ? -1 : 1), hits = (by.get(c) ?? []).sort((a, b) => a.s - b.s), no: [number, number][] = [];
    const line = (kind: Mark, s0: number, s1: number, o: number | ((s: number) => number)) => { const p = offsetLine(c, s0, s1, o); if (p.length >= 4) out.marks.push({ kind, p }); };
    // stop lines: before the crossing at a light, or before the junction itself
    const stop = (s: number, fwd: boolean) => { if (s < 1 || s > c.len - 1) return; const hw = hwAt(c, s) - 0.3, near = fwd !== left ? -1 : 1, a = dir ? -hw : near < 0 ? -hw : 0.12, b = dir ? hw : near < 0 ? -0.12 : hw; const [x, z] = arc(c.cum, c.pts, s), [x2, z2] = arc(c.cum, c.pts, Math.min(c.len, s + 0.5)), [x1, z1] = arc(c.cum, c.pts, Math.max(0, s - 0.5)), l = Math.hypot(x2 - x1, z2 - z1) || 1, nx = (z2 - z1) / l, nz = -(x2 - x1) / l; out.marks.push({ kind: Mark.StopLine, p: [x + nx * a, z + nz * a, x + nx * b, z + nz * b] }); };
    const end: [number, number] = [c.paint[0] > 0.5 ? c.paint[0] + 0.6 : 0, c.len - (c.paint[1] > 0.5 ? c.paint[1] + 0.6 : 0)];
    for (const k of [0, 1] as const) {
      if (!c.ends[k].signal || c.set[k] < 0.5) continue; const fromEnd = (s: number) => (k ? c.len - s : s), h = hits.filter((q) => fromEnd(q.s) < c.set[k] + 14).sort((a, b) => fromEnd(b.s) - fromEnd(a.s))[0], d = h ? fromEnd(h.s) + h.w / 2 + 1.1 : c.set[k] + 1; if (d > c.len * 0.6 || d > c.set[k] + 20) continue;
      if (k ? dir >= 0 : dir <= 0) stop(k ? c.len - d : d, k === 1); if (k) end[1] = c.len - d; else end[0] = d;
    }
    for (const h of hits) { const w = h.w / 2 + 0.7; if (h.kind && !((c.ends[0].signal && h.s < c.set[0] + 14) || (c.ends[1].signal && h.s > c.len - c.set[1] - 14))) { if (dir >= 0) stop(h.s - w - 0.5, true); if (dir <= 0) stop(h.s + w + 0.5, false); no.push([h.s - w - 0.5, h.s + w + 0.5]); } else no.push([h.s - w, h.s + w]); }
    const free = (a: number, b: number, f: (a: number, b: number) => void) => { let s = Math.max(a, end[0]); const t = Math.min(b, end[1]); for (const [p, q] of no) { if (q < s) continue; if (p > t) break; if (p - s > 1) f(s, p); s = q; } if (t - s > 1) f(s, t); };
    if (rank >= 2) for (const [k, r] of c.runs.entries()) {
      const w = r.hw * 2, tail = k === c.runs.length - 1 ? c.len : r.s1, hw = (s: number) => hwAt(c, s);
      if (!dir) {
        const per = Math.max(1, Math.min(4, Math.round(w / 2 / 3.3))); if (w >= 5.4) {
          if (per > 1 || us) free(r.s0, tail, (a, b) => line(Mark.DoubleSolid, a, b, 0));
          else free(r.s0, tail, (a, b) => { const z0 = c.ends[0].arms.length > 2 && c.paint[0] > 0.5 ? end[0] + 14 : -1, z1 = c.ends[1].arms.length > 2 && c.paint[1] > 0.5 ? end[1] - 14 : 1e9, m0 = Math.min(b, Math.max(a, z0)), m1 = Math.max(m0, Math.min(b, z1)); if (m0 - a > 1) line(Mark.Solid, a, m0, 0); if (m1 - m0 > 1) line(yellow && rank >= 3 ? Mark.Solid : Mark.Dashed, m0, m1, 0); if (b - m1 > 1) line(Mark.Solid, m1, b, 0); });
        }
        for (let i = 1; i < per; i++) for (const q of [1, -1]) free(r.s0, tail, (a, b) => line(Mark.Dashed, a, b, (s) => (q * i * hw(s)) / per));
      } else { const n = Math.max(1, Math.min(6, Math.round(w / 3.4))); for (let i = 1; i < n; i++) free(r.s0, tail, (a, b) => line(Mark.Dashed, a, b, (s) => hw(s) * ((2 * i) / n - 1))); }
      if (rank >= 5) for (const q of [1, -1]) free(r.s0, tail, (a, b) => line(Mark.EdgeSolid, a, b, (s) => q * (hw(s) - 0.4)));
    }
    // bus bays: the pole stands at the front door
    const done: { s: number; side: number }[] = [];
    for (const b of stops.get(c) ?? []) {
      const hw = hwAt(c, b.s), fwd = dir ? dir > 0 : (b.side < 0) !== left; if (hw < 2.6 || done.some((q) => q.side === b.side && Math.abs(q.s - b.s) < 16)) continue;
      let s0 = fwd ? b.s - 10.8 : b.s - 2.4, s1 = s0 + 13.2; const lo = c.set[0] + 1.5, hi = c.len - c.set[1] - 1.5; if (hi - lo < 13.4) continue; if (s0 < lo) { s0 = lo; s1 = lo + 13.2; } if (s1 > hi) { s1 = hi; s0 = hi - 13.2; }
      if (no.some(([p, q]) => p < s1 && q > s0)) continue; done.push(b); line(Mark.BusBox, s0, s1, b.side * (hw - 1.5));
    }
  }
  return out;
}
const hwAt = (c: Chain, s: number) => { for (const r of c.runs) if (s <= r.s1) return r.hw; return c.runs[c.runs.length - 1].hw; };
