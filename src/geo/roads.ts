/**
 * Street network of one block: Overture segments split at their connectors and at attribute changes, so every edge has one
 * class, level and width. Widths come from class defaults (scaled per country) and are squeezed to the real gap between the
 * building fronts, which is what makes narrow old-town streets come out right.
 */
import { osmIds, type Feat } from './tiles';

export interface RoadEdge {
  id: string; seg: string; a: string; b: string;   // connector ids at both ends; "x:..." = attribute change, "c:..." = clipped by the tile
  pts: number[]; len: number;                       // x,z... a -> b
  kind: 'road' | 'rail' | 'water'; cls: string; sub: string; name?: string; osm: string[];
  bridge: boolean; tunnel: boolean; covered: boolean; level: number; surface?: string;
  oneway: -1 | 0 | 1; car: boolean; foot: boolean; bus: boolean;
  hw: number;                                       // half width of carriageway or footpath
  sl: number; sr: number;                           // sidewalk width left / right of a->b (0 = none)
  freeL: number; freeR: number;                     // free space to the building fronts, max 30
  speed: number; lanes: number;
}

//                        two-way, one-way, sidewalk, km/h
const CAR: Record<string, [number, number, number, number]> = {
  motorway: [15, 11, 0, 100], trunk: [14, 10, 0, 80], primary: [12.5, 7.6, 3, 50], secondary: [9.6, 6.8, 2.6, 50], tertiary: [7.4, 5.4, 2, 40],
  residential: [5.8, 4.2, 1.6, 30], living_street: [4.8, 4, 1.2, 20], unclassified: [6, 4.6, 1.2, 40], service: [4, 3.4, 0, 20], unknown: [4.6, 4, 0.8, 30], track: [3, 3, 0, 15],
};
const LINK: Record<string, number> = { motorway: 5.5, trunk: 5.5, primary: 5.2, secondary: 5, tertiary: 4.6 };
const FOOT: Record<string, number> = { pedestrian: 6, footway: 2.4, steps: 2.6, path: 1.6, cycleway: 2.2, bridleway: 2 };
export const isFootClass = (c: string) => c in FOOT;

type Rule = { between?: [number, number] | null; [k: string]: unknown };
const inside = (r: Rule, m: number) => !r.between || (r.between[0] - 1e-9 <= m && m <= r.between[1] + 1e-9);
const ruleAt = <T>(rs: Rule[] | undefined, m: number, key = 'value') => rs?.find((r) => inside(r, m))?.[key] as T | undefined;
const flagsAt = (rs: Rule[] | undefined, m: number) => new Set((rs ?? []).filter((r) => inside(r, m)).flatMap((r) => (r.values as string[]) ?? []));
const VEH = ['vehicle', 'motor_vehicle', 'car'];

function access(rs: Rule[] | undefined, m: number) {
  let fwd = true, bwd = true, car: boolean | undefined, foot: boolean | undefined, bus: boolean | undefined;
  for (const r of rs ?? []) {
    if (!inside(r, m)) continue;
    const ok = r.access_type !== 'denied', w = (r.when ?? {}) as Record<string, unknown>, mode = w.mode as string[] | null | undefined, head = w.heading;
    if (w.during || w.using || w.recognized || w.vehicle) continue;
    if (head) { if (!ok && (!mode || mode.some((k) => VEH.includes(k)))) { if (head === 'backward') bwd = false; else if (head === 'forward') fwd = false; } }
    else if (!mode) car = foot = bus = ok;
    else { if (mode.some((k) => VEH.includes(k))) { car = ok; bus = ok; } if (mode.includes('foot')) foot = ok; if (mode.includes('bus')) bus = ok; }
  }
  return { oneway: (!bwd ? 1 : !fwd ? -1 : 0) as -1 | 0 | 1, car, foot, bus };
}

export function lineLength(p: ArrayLike<number>) { let s = 0; for (let i = 2; i < p.length; i += 2) s += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); return s; }
/** position along the line closest to (x,z), searching from arc length `from` */
export function locate(p: ArrayLike<number>, x: number, z: number, from = 0): { s: number; d: number } {
  let acc = 0, best = { s: from, d: Infinity };
  for (let i = 2; i < p.length; i += 2) {
    const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], l = Math.hypot(dx, dz) || 1e-9;
    const t = Math.min(1, Math.max(0, ((x - p[i - 2]) * dx + (z - p[i - 1]) * dz) / (l * l))), d = Math.hypot(p[i - 2] + dx * t - x, p[i - 1] + dz * t - z), s = acc + t * l;
    if (s >= from - 0.01 && d < best.d - 1e-6) best = { s, d };
    acc += l;
  }
  return best;
}
export function subLine(p: ArrayLike<number>, s0: number, s1: number): number[] {
  const o: number[] = []; let acc = 0;
  const push = (x: number, z: number) => { const n = o.length; if (!n || Math.hypot(o[n - 2] - x, o[n - 1] - z) > 1e-3) o.push(x, z); };
  for (let i = 2; i < p.length; i += 2) {
    const l = Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]); if (l < 1e-9) continue;
    const a = Math.max(s0, acc), b = Math.min(s1, acc + l);
    if (b >= a) { const f = (s: number) => (s - acc) / l; push(p[i - 2] + (p[i] - p[i - 2]) * f(a), p[i - 1] + (p[i + 1] - p[i - 1]) * f(a)); push(p[i - 2] + (p[i] - p[i - 2]) * f(b), p[i - 1] + (p[i + 1] - p[i - 1]) * f(b)); }
    acc += l;
  }
  return o;
}
/** Douglas-Peucker on x,z pairs; keeps both ends */
export function simplify(p: number[], tol: number): number[] {
  const n = p.length / 2; if (n < 3) return p;
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const st: [number, number][] = [[0, n - 1]];
  while (st.length) {
    const [a, b] = st.pop()!; const ax = p[a * 2], az = p[a * 2 + 1], dx = p[b * 2] - ax, dz = p[b * 2 + 1] - az, l = Math.hypot(dx, dz); let m = -1, md = tol;
    for (let i = a + 1; i < b; i++) { const ex = p[i * 2] - ax, ez = p[i * 2 + 1] - az, d = l > 1e-6 ? Math.abs(ex * dz - ez * dx) / l : Math.hypot(ex, ez); if (d > md) { md = d; m = i; } }
    if (m > 0) { keep[m] = 1; st.push([a, m], [m, b]); }
  }
  const o: number[] = []; for (let i = 0; i < n; i++) if (keep[i]) o.push(p[i * 2], p[i * 2 + 1]); return o;
}

/** @param segments `segment` features, @param connectors `connector` features, @param rings outer rings of buildings, @param scale width factor of the country, @param placed fractions of clipped pieces, see linref.ts */
export function buildEdges(segments: Feat[], connectors: Feat[], rings: number[][], scale = 1, placed?: Map<string, [number, number]>): RoadEdge[] {
  const at = new Map<string, [number, number]>(); for (const c of connectors) at.set(c.id, [c.parts[0][0], c.parts[0][1]]);
  const out: RoadEdge[] = [];
  for (const f of segments) {
    if (f.type !== 2) continue;
    const J = <T>(k: string) => f.json<T>(k), conns = J<{ connector_id: string; at: number }[]>('connectors') ?? [], osm = osmIds(f);
    const rules = { level: J<Rule[]>('level_rules'), road: J<Rule[]>('road_flags'), rail: J<Rule[]>('rail_flags'), width: J<Rule[]>('width_rules'), surf: J<Rule[]>('road_surface'), acc: J<Rule[]>('access_restrictions'), sub: J<Rule[]>('subclass_rules'), speed: J<Rule[]>('speed_limits') };
    f.parts.forEach((line, pi) => {
      const L = lineLength(line); if (L < 0.4) return;
      const found: { s: number; at: number; id: string }[] = []; let from = 0;
      for (const c of conns) { const p = at.get(c.connector_id); if (!p) continue; const q = locate(line, p[0], p[1], from); if (q.d < 1.3) { found.push({ s: q.s, at: c.at, id: c.connector_id }); from = q.s; } }
      // relative position m(s) on the full, unclipped segment
      const a0 = found[0], a1 = found[found.length - 1], span = a0 && a1 && a1.at - a0.at > 1e-6 ? (a1.s - a0.s) / (a1.at - a0.at) : L * (f.parts.length > 1 || (a0 && (a0.at > 0.02 || a1.at < 0.98)) ? 1.6 : 1);
      const on = placed?.get(`${f.id}#${pi}`);
      const m = (s: number) => (on ? on[0] + ((on[1] - on[0]) * s) / L : Math.min(1, Math.max(0, a0 ? a0.at + (s - a0.s) / span : s / L))), sOf = (r: number) => (on ? ((r - on[0]) / (on[1] - on[0])) * L : a0 ? a0.s + (r - a0.at) * span : r * L);
      const cuts: { s: number; id: string }[] = [];
      const add = (s: number, id: string) => { const c = cuts.find((k) => Math.abs(k.s - s) < 0.25); if (!c) cuts.push({ s, id }); else if (!id.startsWith('x:') && /^[xc]:/.test(c.id)) c.id = id; };
      for (const k of found) add(Math.min(L, Math.max(0, k.s)), k.id);
      add(0, `c:${f.id}:${pi}:0`); add(L, `c:${f.id}:${pi}:1`);
      for (const rs of Object.values(rules)) for (const r of rs ?? []) for (const b of r.between ?? []) { const s = sOf(b); if (s > 0.3 && s < L - 0.3) add(s, `x:${f.id}:${b.toFixed(5)}`); }
      cuts.sort((a, b) => a.s - b.s);
      for (let i = 0; i + 1 < cuts.length; i++) {
        const pts = simplify(subLine(line, cuts[i].s, cuts[i + 1].s), 0.3), len = lineLength(pts); if (len < 0.2) continue;
        const mm = m((cuts[i].s + cuts[i + 1].s) / 2), kind = f.sub as RoadEdge['kind'], road = kind === 'road', cls = f.cls || (kind === 'water' ? 'ferry' : 'unknown');
        const sub = String(f.p.subclass ?? ruleAt<string>(rules.sub, mm) ?? ''), fl = new Set([...flagsAt(rules.road, mm), ...flagsAt(rules.rail, mm)]), ac = access(rules.acc, mm), isFoot = cls in FOOT;
        const [two, one, side, sp] = CAR[cls] ?? [3, 3, 0, 20], link = sub === 'link' && cls in LINK;
        let w = ruleAt<number>(rules.width, mm); if (!w || w < 1 || w > 60) w = (isFoot ? FOOT[cls] : link ? LINK[cls] : ac.oneway ? one : two) * (isFoot ? 1 : scale);
        if (['parking_aisle', 'driveway', 'alley'].includes(sub)) w = Math.min(w, 3.4);
        const car = road && !isFoot && ac.car !== false, level = Number(ruleAt<number>(rules.level, mm) ?? 0), ms = ruleAt<{ value: number; unit: string }>(rules.speed, mm, 'max_speed'), sw = isFoot || !road ? 0 : link ? Math.min(side, 1.8) : side;
        out.push({
          id: `${f.id}#${pi}.${i}`, seg: f.id, a: cuts[i].id, b: cuts[i + 1].id, pts, len, kind, cls, sub, name: f.name, osm,
          bridge: fl.has('is_bridge'), tunnel: fl.has('is_tunnel'), covered: fl.has('is_covered'), level, surface: ruleAt<string>(rules.surf, mm), oneway: ac.oneway, car,
          foot: road && cls !== 'motorway' && ac.foot !== false && !(cls === 'trunk' && ac.foot !== true), bus: road && (car || ac.bus === true),
          hw: w / 2, sl: sw, sr: sw, freeL: 30, freeR: 30, speed: ms ? Math.round(ms.value * (ms.unit === 'mph' ? 1.609 : 1)) : sp, lanes: car ? Math.max(1, Math.round(w / 3.4)) : 0,
        });
      }
    });
  }
  squeeze(out, rings);
  return out;
}

/** Uniform hash grid over segments, for fast ray and proximity queries. */
export class SegGrid {
  private cells = new Map<number, number[]>(); readonly s: number[] = []; readonly owner: number[] = [];
  constructor(private size = 16) {}
  private key(i: number, j: number) { return (i + 40000) * 100003 + (j + 40000); }
  add(x0: number, z0: number, x1: number, z1: number, owner: number) {
    const id = this.owner.length; this.s.push(x0, z0, x1, z1); this.owner.push(owner); const c = this.size;
    for (let i = Math.floor(Math.min(x0, x1) / c); i <= Math.floor(Math.max(x0, x1) / c); i++) for (let j = Math.floor(Math.min(z0, z1) / c); j <= Math.floor(Math.max(z0, z1) / c); j++) { const k = this.key(i, j), l = this.cells.get(k); if (l) l.push(id); else this.cells.set(k, [id]); }
  }
  addRing(r: ArrayLike<number>, owner: number) { const n = r.length; for (let i = 0; i < n; i += 2) this.add(r[i], r[i + 1], r[(i + 2) % n], r[(i + 3) % n], owner); }
  private stamp = new Uint32Array(1024); private tick = 0;
  /** marks of the current query: which segments were seen already (a Set per query cost more than the search itself) */
  private marks() { if (this.stamp.length < this.owner.length) { const n = new Uint32Array(this.owner.length * 2); n.set(this.stamp); this.stamp = n; } this.tick++; return this.stamp; }
  /** segment ids whose cells touch the box */
  query(x0: number, z0: number, x1: number, z1: number, out: number[] = []): number[] {
    const c = this.size, seen = this.marks(), t = this.tick, i1 = Math.floor(x1 / c), j0 = Math.floor(z0 / c), j1 = Math.floor(z1 / c); out.length = 0;
    for (let i = Math.floor(x0 / c); i <= i1; i++) for (let j = j0; j <= j1; j++) { const l = this.cells.get(this.key(i, j)); if (l) for (let k = 0; k < l.length; k++) { const id = l[k]; if (seen[id] !== t) { seen[id] = t; out.push(id); } } }
    return out;
  }
  private hits: number[] = [];
  /** distance along the unit ray to the first hit, or max */
  ray(x: number, z: number, dx: number, dz: number, max: number): number {
    let best = max; const s = this.s, l = this.query(Math.min(x, x + dx * max), Math.min(z, z + dz * max), Math.max(x, x + dx * max), Math.max(z, z + dz * max), this.hits);
    for (let k = 0; k < l.length; k++) {
      const i = l[k] * 4, ex = s[i + 2] - s[i], ez = s[i + 3] - s[i + 1], det = ex * dz - ez * dx; if (Math.abs(det) < 1e-9) continue;
      const px = s[i] - x, pz = s[i + 1] - z, t = (ex * pz - ez * px) / det, u = (dx * pz - dz * px) / det;
      if (t >= 0 && t < best && u >= 0 && u <= 1) best = t;
    }
    return best;
  }
}

function squeeze(edges: RoadEdge[], rings: number[][]) {
  const g = new SegGrid(16), R = 30; rings.forEach((r, i) => g.addRing(r, i));
  const q25 = (v: number[]) => { if (!v.length) return R; v.sort((a, b) => a - b); return v[Math.floor((v.length - 1) * 0.25)]; };
  for (const e of edges) {
    if (e.kind !== 'road' || e.tunnel || e.bridge) continue;
    const L: number[] = [], Q: number[] = []; let acc = 0;
    for (let i = 2; i < e.pts.length; i += 2) {
      const x = e.pts[i - 2], z = e.pts[i - 1], dx = e.pts[i] - x, dz = e.pts[i + 1] - z, l = Math.hypot(dx, dz), n = Math.max(1, Math.round(l / 6)); if (l < 0.5) continue;
      const ux = dx / l, uz = dz / l;
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, px = x + dx * t, pz = z + dz * t, a = g.ray(px, pz, uz, -ux, R), b = g.ray(px, pz, -uz, ux, R); if (a > 0.7) L.push(a); if (b > 0.7) Q.push(b); }
      acc += l;
    }
    const wide = Math.min(...(L.length ? L : [R]), ...(Q.length ? Q : [R])) >= R - 0.01;
    e.freeL = q25(L); e.freeR = q25(Q); const m = Math.min(e.freeL, e.freeR);
    if (e.cls === 'pedestrian') e.hw = Math.min(Math.max(e.hw, (e.freeL + e.freeR) / 2 - 0.4), 7);
    e.hw = Math.max(e.car ? 1.5 : 0.8, Math.min(e.hw, m - (e.car ? 0.5 : 0.25)));
    const grow = e.cls === 'primary' || e.cls === 'secondary' ? 1.6 : 1.3;
    for (const [s, f] of [['sl', e.freeL], ['sr', e.freeR]] as const) if (e[s]) { const w = Math.min(e[s] * grow, f - e.hw); e[s] = w < 0.55 || (wide && !['primary', 'secondary'].includes(e.cls)) ? 0 : w; } // no pavements out in the country
  }
}
