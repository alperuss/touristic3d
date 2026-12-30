/**
 * Pedestrian graph of one block. People walk on pavements: every street gets a left and a right pavement line at its real offset,
 * joined by corner nodes and crossings; footpaths mapped in the data (Paris, Tokyo, New York have most pavements mapped) are used
 * as they are and suppress the generated line next to them.
 *
 * Vocabulary: a Street is a chain of car edges between two real junctions; its two Sides carry offset samples with a state
 * (generated / mapped pavement nearby / none); a Run is a stretch of generated pavement; a Path is any walkable line that later
 * gets cut at nodes. Everything is built with the 35 m overhang of the tile and clipped at the very end, so neighbours agree.
 */
import { Walk, type NetPart } from '../contracts';
import type { BlockContext } from './context';
import { cross, drape, Heights, HitGrid, isUnder, Line, PartBuilder, Walls, type DeckLike } from './netpart';
import { isFootClass, type RoadEdge } from './roads';
import { Weaver } from './weave';

export type { DeckLike } from './netpart';

const BIG = new Set(['trunk', 'primary', 'secondary']), SHARED = new Set(['living_street', 'service', 'track', 'unknown']);
const RAISED = 0.14, FLAT = 0.02, DEPTH = 3.5;
const enum St { Gen, Mapped, None, Median }
type Cross = Walk.Zebra | Walk.Signal | Walk.Unmarked;

interface Side { off: number[]; st: Uint8Array; x: number[]; z: number[]; runs: Run[]; partner: Int32Array /* car edge across the median */ }
interface Station { s: number; conn: string; type?: Cross; real: boolean /* a crossing is mapped here */; done?: boolean }
interface Street { id: number; edges: { e: RoadEdge; rev: boolean; s0: number; s1: number }[]; line: Line; ends: [string, string]; loop: boolean; stations: Station[]; s: number[]; px: number[]; pz: number[]; ei: number[]; nx: number[]; nz: number[]; side: [Side, Side] }
interface Run { t: Street; side: 0 | 1; i0: number; i1: number; trim: [number, number]; k: [number, number]; path?: Path; stat?: number[] /* street station of every path vertex */ }
/** a walkable line; `cuts` are the nodes along it */
interface Path { line: Line; kind: (s: number) => Walk; name: string; y: (x: number, z: number, s: number) => number; a: number; b: number; from: number; to: number; cuts: { s: number; n: number }[]; e?: RoadEdge; pre?: number[]; post?: number[]; road?: [number, number] /* metres at each end that lie on a carriageway */; roadKind?: Walk }

const isStreet = (e: RoadEdge) => e.kind === 'road' && e.car && !SHARED.has(e.cls) && !isFootClass(e.cls) && (e.hw >= 2 || !e.foot || BIG.has(e.cls));
const footKind = (e: RoadEdge): Walk => e.cls === 'steps' ? Walk.Steps : e.sub === 'crosswalk' ? Walk.Zebra : e.sub === 'sidewalk' ? Walk.Sidewalk : e.cls === 'pedestrian' ? Walk.Pedestrian : e.cls === 'footway' ? Walk.Footway : e.cls === 'path' || e.cls === 'bridleway' || e.cls === 'track' ? Walk.Path : Walk.Shared;
const hypot = Math.hypot;

export function buildWalk(ctx: BlockContext, decks: DeckLike | null): NetPart {
  const walls = new Walls(ctx), H = new Heights(ctx, decks), P = new PartBuilder(ctx.rect), W = new Weaver(P, walls, ctx.y);
  const node = (x: number, z: number, y: number) => P.node(x, y, z);

  // ---- 1. sort the edges ------------------------------------------------------------------
  const streets: Street[] = [], arms = new Map<string, { street: RoadEdge[]; foot: RoadEdge[] }>();
  const at = (k: string) => { let a = arms.get(k); if (!a) arms.set(k, (a = { street: [], foot: [] })); return a; };
  const car: RoadEdge[] = [], foot: RoadEdge[] = [], under: RoadEdge[] = [];
  const spans = new Set(ctx.edges.filter((e) => e.bridge && e.name && isFootClass(e.cls)).map((e) => e.name)); // their ramps lead over vaults that are mapped as houses (Brooklyn Bridge), but not through them
  for (const e of ctx.edges) {
    if (e.kind !== 'road') continue;
    if (isStreet(e)) { if (!(e.level < 0 && e.tunnel)) { car.push(e); at(e.a).street.push(e); if (e.b !== e.a) at(e.b).street.push(e); else at(e.a).street.push(e); } continue; }
    if (!e.foot || e.sub === 'cycle_crossing') continue;
    if (e.level < 0 && (isUnder(e) || isFootClass(e.cls))) { if (isFootClass(e.cls)) under.push(e); continue; }
    if (isFootClass(e.cls) && !e.bridge && !e.tunnel && !e.covered && !(e.name && spans.has(e.name)) && (e.level > 0 ? walls.insideLength(e.pts) > 3 || e.level > 1 : walls.insideLength(e.pts) > 15)) continue; // corridors inside stations and malls
    foot.push(e);
  }
  const carGrid = new HitGrid(ctx.rect, 16), footGrid = new HitGrid(ctx.rect, 16); car.forEach((e, i) => carGrid.addLine(e.pts, i));
  // cycle tracks next to a street or a footway are not for walking; lonely ones are the only path there is
  const near = new HitGrid(ctx.rect, 24); for (const e of car) near.addLine(e.pts, 0); for (const e of foot) if (e.cls !== 'cycleway') near.addLine(e.pts, 0);
  const walk = foot.filter((e) => { if (e.cls !== 'cycleway') return true; const l = new Line(e.pts), n = Math.max(1, Math.round(l.len / 10)); let c = 0; for (let i = 0; i < n; i++) { const [x, z, ux, uz] = l.at(((i + 0.5) * l.len) / n); let h = false; const f = (_: number, _o: number, a: number) => { if (Math.abs(a) > 0.8) h = true; }; near.hits(x, z, uz, -ux, 14, f); if (!h) near.hits(x, z, -uz, ux, 14, f); if (h) c++; } return c < n / 2; });
  const tunnels = keepUnderground(under, walk, ctx, walls); walk.push(...tunnels.passage);
  for (const e of [...walk, ...tunnels.keep, ...tunnels.stairs]) { at(e.a).foot.push(e); at(e.b).foot.push(e); }

  // height offset against the land at connectors where an edge meets a deck or a cellar
  const lift = new Map<string, number>(tunnels.depth);
  for (const e of walk) if (e.bridge) for (const [k, i] of [[e.a, 0], [e.b, e.pts.length - 2]] as const) lift.set(k, H.at(e, e.pts[i], e.pts[i + 1]) - ctx.y(e.pts[i], e.pts[i + 1]));

  // ---- 2. mapped foot edges become paths --------------------------------------------------
  const cross0 = crossings(ctx), paths: Path[] = [], pathOf = new Map<RoadEdge, Path>(), centre = new Map<string, number>();
  const addFoot = (e: RoadEdge, below: boolean) => {
    const line = new Line(e.pts), up = e.sub === 'sidewalk' ? RAISED : FLAT, d0 = lift.get(e.a) ?? 0, d1 = lift.get(e.b) ?? 0, L = line.len || 1, k0 = footKind(e);
    const R = (d: number) => Math.min(L, Math.max(6, Math.abs(d) / 0.08)), deep = below && k0 !== Walk.Steps ? DEPTH : 0, sl = DEPTH / Math.min(L * 0.4, 14);
    const y = (x: number, z: number, s: number) => {
      if (deep) return ctx.y(x, z) + FLAT + Math.max(-deep, d0 - sl * s, d1 - sl * (L - s));
      if (e.bridge) return H.at(e, x, z) + up;
      const d = decks?.y(e.id, x, z); if (d !== undefined) return d + up;
      return ctx.y(x, z) + up + (d0 || d1 ? (k0 === Walk.Steps ? d0 + ((d1 - d0) * s) / L : d0 * Math.max(0, 1 - s / R(d0)) + d1 * Math.max(0, 1 - (L - s) / R(d1))) : 0);
    };
    let kind = k0; if (kind === Walk.Zebra) kind = cross0.at(e) ?? Walk.Zebra; else if (e.bridge && kind !== Walk.Steps && kind !== Walk.Shared) kind = Walk.Bridge; else if (below && kind !== Walk.Steps) kind = Walk.Underpass;
    const p: Path = { line, kind: () => kind, name: e.name ?? '', y, a: -1, b: -1, from: 0, to: line.len, cuts: [], e };
    paths.push(p); pathOf.set(e, p); return p;
  };
  const surf: Path[] = []; for (const e of walk) { const p = addFoot(e, false); footGrid.addLine(e.pts, paths.length - 1); if (e.cls !== 'steps' && !e.bridge) surf.push(p); }
  for (const e of tunnels.keep) addFoot(e, true); for (const e of tunnels.stairs) addFoot(e, true);
  /** node at arc length s of a path, reusing one that is already close */
  const cutAt = (p: Path, s: number): number => {
    if (p.a >= 0 && s < p.from + 0.7) return p.a; if (p.b >= 0 && s > p.to - 0.7) return p.b; s = Math.min(Math.max(s, p.from), p.to);
    for (const c of p.cuts) if (Math.abs(c.s - s) < 0.7) return c.n;
    const [x, z] = p.line.at(s), n = node(x, z, p.y(x, z, s)); p.cuts.push({ s, n }); return n;
  };

  // ---- 3. streets and their sides -----------------------------------------------------------
  const seen = new Set<RoadEdge>(), streetOf = new Map<RoadEdge, Street>();
  const chain = (e0: RoadEdge, rev0: boolean, start: string) => {
    const edges: Street['edges'] = [], pts: number[] = [], stations: Station[] = []; let e = e0, rev = rev0, s = 0, end = start, loop = false;
    for (;;) {
      seen.add(e); const q = e.pts, m = q.length / 2; for (let i = pts.length ? 1 : 0; i < m; i++) { const j = rev ? m - 1 - i : i; pts.push(q[j * 2], q[j * 2 + 1]); }
      edges.push({ e, rev, s0: s, s1: s + e.len }); s += e.len; end = rev ? e.a : e.b; const l = arms.get(end)!.street;
      if (l.length !== 2 || /^c:/.test(end)) break; const nx: RoadEdge = l[0] === e ? l[1] : l[0]; if (seen.has(nx)) { loop = end === start; break; }
      stations.push({ s, conn: end, real: false }); rev = nx.b === end && nx.a !== end; e = nx;
    }
    const line = new Line(pts), f = line.len / (s || 1); for (const x of edges) { x.s0 *= f; x.s1 *= f; } for (const x of stations) x.s *= f;
    const mk = (): Side => ({ off: [], st: new Uint8Array(0), x: [], z: [], runs: [], partner: new Int32Array(0) });
    const t: Street = { id: streets.length, edges, line, ends: [start, end], loop, stations, s: [], px: [], pz: [], ei: [], nx: [], nz: [], side: [mk(), mk()] };
    streets.push(t); for (const x of edges) streetOf.set(x.e, t);
  };
  for (const [k, a] of arms) if (a.street.length !== 2 || /^c:/.test(k)) for (const e of a.street) if (!seen.has(e)) chain(e, e.b === k && e.a !== k, k);
  for (const e of car) if (!seen.has(e)) chain(e, false, e.a);
  const islands = roundabouts(car, walls);
  for (const t of streets) if (t.line.len > 0.5) sampleSides(t);

  function sampleSides(t: Street) {
    const L = t.line, p = L.p, n = L.n; let ei = 0;
    let vx = 0, vz = 0;
    for (let i = 0; i < n; i++) { // vertices with mitred normals, plus points every ~5 m
      const x = p[i * 2], z = p[i * 2 + 1], l = i < n - 1 ? L.cum[i + 1] - L.cum[i] : 0, ux = l > 1e-6 ? (p[i * 2 + 2] - x) / l : vx, uz = l > 1e-6 ? (p[i * 2 + 3] - z) / l : vz;
      let mx = ux + vx, mz = uz + vz; const ml = hypot(mx, mz); if (!i || ml < 0.3) { mx = ux; mz = uz; } else { const c = Math.max(ml / 2, 0.6); mx /= ml * c; mz /= ml * c; }
      const put = (s: number, bx: number, bz: number, tx: number, tz: number) => { while (ei < t.edges.length - 1 && s > t.edges[ei].s1 - 0.01) ei++; t.s.push(s); t.px.push(bx); t.pz.push(bz); t.ei.push(ei); t.nx.push(tz); t.nz.push(-tx); };
      put(L.cum[i], x, z, mx, mz); const k = Math.ceil(l / 5); for (let j = 1; j < k; j++) put(L.cum[i] + (l * j) / k, x + (ux * l * j) / k, z + (uz * l * j) / k, ux, uz); vx = ux; vz = uz;
    }
    const m = t.s.length;
    for (const side of [0, 1] as const) {
      const S = t.side[side], sg = side ? -1 : 1; S.off = new Array<number>(m); S.st = new Uint8Array(m); S.partner = new Int32Array(m).fill(-1); S.x = new Array<number>(m); S.z = new Array<number>(m);
      const lim = new Float64Array(m).fill(1e9);
      for (let i = 0; i < m; i++) {
        const { e, rev } = t.edges[t.ei[i]], sw = (side === 0) !== rev ? e.sl : e.sr, x = t.px[i], z = t.pz[i], nl = hypot(t.nx[i], t.nz[i]), nx = (t.nx[i] / nl) * sg, nz = (t.nz[i] / nl) * sg;
        let off = sw > 0 ? e.hw + sw / 2 : Math.max(e.hw - 0.5, 0.5); S.off[i] = off;
        if (!e.foot || isUnder(e)) { S.st[i] = St.None; continue; }
        const d = e.tunnel || e.bridge || e.covered ? off + 9 : walls.grid.ray(x, z, nx, nz, off + 9); if (d < off + 0.45) lim[i] = Math.max(d - 0.45, d * 0.5);
        if (islands.get(e) === ((side === 0) !== rev ? 0 : 1)) { S.st[i] = St.None; continue; }
        // another carriageway right next to this one: the strip between them is a median
        let st = St.Gen, best = 1e9;
        carGrid.hits(x, z, nx, nz, e.oneway ? e.hw + 22 : off + 8, (h, o, a, id) => {
          const q = car[o]; if (Math.abs(a) < 0.9 || h > best || streetOf.get(q) === t || h < 0.5 || Math.abs(q.level - e.level) > 0) return;
          const g = h - e.hw - q.hw, i4 = id * 4, ux = carGrid.s[i4 + 2] - carGrid.s[i4], uz = carGrid.s[i4 + 3] - carGrid.s[i4 + 1], tx = t.nz[i] * -1, tz = t.nx[i];
          const dirE = (rev ? -1 : 1) * e.oneway, dirQ = Math.sign(ux * tx + uz * tz) * q.oneway, opposite = !!dirE && !!dirQ && dirE !== dirQ;
          if (h - q.hw < off + 0.4 || g < (opposite ? 14 : 2.6)) { best = h; S.partner[i] = o; }
        });
        if (best < 1e9 && (best < off + 9 ? d > best : walls.grid.ray(x, z, nx, nz, best) >= best)) st = St.Median; else S.partner[i] = -1;
        // a pavement drawn by the mappers
        if (st === St.Gen || best - e.hw > 5) footGrid.hits(x, z, nx, nz, e.hw + 14, (h, o, a) => {
          const q = paths[o].e!; if (Math.abs(a) < 0.85 || q.sub === 'crosswalk' || q.cls === 'cycleway' || q.cls === 'steps' || q.level !== e.level) return;
          if (h < e.hw - 1.2 || (q.sub !== 'sidewalk' && h > e.hw + Math.max(sw, 2) + 2) || (h > d && !q.covered && !q.tunnel) || (best < 1e9 && h > best)) return; st = St.Mapped; if (!paths[o].name && q.sub === 'sidewalk') paths[o].name = e.name ?? '';
        });
        S.st[i] = st;
      }
      despeckle(t.s, S.st);
      for (let pass = 0; pass < 2; pass++) { const o = S.off.slice(); for (let i = 1; i < m - 1; i++) o[i] = (S.off[i - 1] + 2 * S.off[i] + S.off[i + 1]) / 4; S.off = o; }
      for (let i = 0; i < m; i++) { const o = Math.min(S.off[i], lim[i]); S.off[i] = o; S.x[i] = t.px[i] + t.nx[i] * o * sg; S.z[i] = t.pz[i] + t.nz[i] * o * sg; }
      for (let i = 0; i < m;) { if (S.st[i] !== St.Gen) { i++; continue; } let j = i; while (j + 1 < m && S.st[j + 1] === St.Gen) j++; if (j > i) S.runs.push({ t, side, i0: i, i1: j, trim: [0, 0], k: [-1, -1] }); i = j + 1; }
    }
  }
  /** crossing points of the data, put on their street */
  for (const c of cross0.points) {
    let best = 2.5, bo = -1; for (const id of carGrid.query(c.x - 3, c.z - 3, c.x + 3, c.z + 3)) { const o = carGrid.owner[id], d = new Line(car[o].pts).project(c.x, c.z).d; if (d < best) { best = d; bo = o; } }
    if (bo < 0) continue; const t = streetOf.get(car[bo])!, s = t.line.project(c.x, c.z).s; addStation(t, s, c.type);
  }
  function addStation(t: Street, s: number, type: Cross, tol = 1.6): Station {
    let b: Station | undefined; for (const q of t.stations) if (Math.abs(q.s - s) < tol && (!b || Math.abs(q.s - s) < Math.abs(b.s - s))) b = q;
    if (!b) t.stations.push((b = { s, conn: '', real: true })); b.real = true; if (b.type === undefined || type === Walk.Signal) b.type = type; return b;
  }
  for (const t of streets) for (const q of t.stations) if (q.conn) { const w = arms.get(q.conn)!.foot.find((e) => e.sub === 'crosswalk'); if (w) { q.real = true; q.type ??= cross0.at(w) ?? Walk.Zebra; } }

  // ---- 4. corners -----------------------------------------------------------------------------
  interface Arm { t: Street; end: 0 | 1; h: number }
  const heightOn = (t: Street, s: number, x: number, z: number) => { let i = 0; while (i < t.edges.length - 1 && s > t.edges[i].s1) i++; return H.at(t.edges[i].e, x, z); };
  const edgeAt = (t: Street, s: number) => { let i = 0; while (i < t.edges.length - 1 && s > t.edges[i].s1) i++; return t.edges[i].e; };
  const raised = (t: Street, side: 0 | 1, s: number) => { let i = 0; while (i < t.edges.length - 1 && s > t.edges[i].s1) i++; const { e, rev } = t.edges[i]; return ((side === 0) !== rev ? e.sl : e.sr) > 0; };
  const headingFrom = (l: Line, end: 0 | 1) => { const d = Math.min(7, l.len), a = l.at(end ? l.len : 0), b = l.at(end ? l.len - d : d); return Math.atan2(b[0] - a[0], -(b[1] - a[1])); };
  /** run of the side seen on the right (or left) hand when leaving the junction */
  const runAt = (a: Arm, right: boolean): Run | undefined => { const S = a.t.side[(right === (a.end === 0)) ? 1 : 0], r = a.end ? S.runs[S.runs.length - 1] : S.runs[0]; return r && (a.end ? r.i1 === a.t.s.length - 1 : r.i0 === 0) ? r : undefined; };
  /** offset line leaving the junction, extended 14 m backwards: [t, x, z]..., t = metres from the junction */
  const ray = (a: Arm, right: boolean, kerb: boolean): number[] => {
    const T = a.t, m = T.s.length, si = (right === (a.end === 0)) ? 1 : 0, S = T.side[si], o: number[] = [], sg = si ? -1 : 1;
    for (let k = 0; k < m; k++) { const i = a.end ? m - 1 - k : k, t = a.end ? T.line.len - T.s[i] : T.s[i]; if (t > 70 && k > 1) break; if (kerb) { const w = T.edges[T.ei[i]].e.hw + 0.7; o.push(t, T.px[i] + T.nx[i] * w * sg, T.pz[i] + T.nz[i] * w * sg); } else o.push(t, S.x[i], S.z[i]); }
    if (o.length >= 6) { const l = hypot(o[4] - o[1], o[5] - o[2]) || 1; o.unshift(-14, o[1] - ((o[4] - o[1]) / l) * 14, o[2] - ((o[5] - o[2]) / l) * 14); } return o;
  };
  const meet = (A: number[], B: number[]): [number, number, number, number] | null => {
    let r: [number, number, number, number] | null = null, best = 1e9;
    for (let i = 3; i < A.length; i += 3) for (let j = 3; j < B.length; j += 3) { const c = cross(A[i - 2], A[i - 1], A[i + 1], A[i + 2], B[j - 2], B[j - 1], B[j + 1], B[j + 2]); if (!c) continue; const s = A[i - 3] + (A[i] - A[i - 3]) * c[0], t = B[j - 3] + (B[j] - B[j - 3]) * c[1], q = Math.abs(s) + Math.abs(t); if (q < best) { best = q; r = [s, t, A[i - 2] + (A[i + 1] - A[i - 2]) * c[0], A[i - 1] + (A[i + 2] - A[i - 1]) * c[0]]; } }
    return r;
  };
  interface Junction { conn: string; x: number; z: number; arms: Arm[]; k: number[]; runs: [Run | undefined, Run | undefined][] }
  const junctions: Junction[] = [], byConn = new Map<string, Arm[]>();
  for (const t of streets) if (t.line.len > 0.5) { if (t.loop && t.ends[0] === t.ends[1] && arms.get(t.ends[0])!.street.length === 2) continue; for (const end of [0, 1] as const) { const k = t.ends[end], a: Arm = { t, end, h: headingFrom(t.line, end) }, l = byConn.get(k); if (l) l.push(a); else byConn.set(k, [a]); } }
  for (const [conn, al] of byConn) {
    al.sort((a, b) => a.h - b.h); const n = al.length, [jx, jz] = al[0].t.line.at(al[0].end ? al[0].t.line.len : 0), J: Junction = { conn, x: jx, z: jz, arms: al, k: [], runs: [] }; junctions.push(J);
    for (let i = 0; i < n; i++) {
      const A = al[i], B = al[(i + 1) % n], ra = runAt(A, true), rb = runAt(B, false); J.runs.push([ra, rb]); if ((!ra && !rb) || n === 1) { J.k.push(-1); continue; }
      let phi = B.h - A.h; if (phi <= 0) phi += Math.PI * 2; const offA = ra ? sideOff(ra, A.end) : edgeAt(A.t, A.end ? A.t.line.len : 0).hw, offB = rb ? sideOff(rb, B.end) : edgeAt(B.t, B.end ? B.t.line.len : 0).hw, big = Math.max(offA, offB);
      const la = ray(A, true, !ra), lb = ray(B, false, !rb); let q = Math.abs(phi - Math.PI) < 0.3 ? null : meet(la, lb), x: number, z: number, ta = 0, tb = 0;
      if (q && phi > Math.PI && hypot(q[2] - jx, q[3] - jz) > big * 1.8 + 1) q = null;
      if (q) { [ta, tb, x, z] = q; }
      else if (Math.abs(phi - Math.PI) < 0.3) { const f = [la[4], la[5], lb[4], lb[5]]; [x, z] = ra && rb ? [(f[0] + f[2]) / 2, (f[1] + f[3]) / 2] : ra ? [f[0], f[1]] : [f[2], f[3]]; }
      else if (phi < Math.PI && phi > 0.5) { const h = A.h + phi / 2, d = big / Math.max(0.35, Math.sin(phi / 2)); x = jx + Math.sin(h) * d; z = jz - Math.cos(h) * d; ta = tb = big / Math.tan(phi / 2); }
      else if (phi <= 0.5) { J.k.push(-1); if (ra) ra.trim[A.end] = Math.min(A.t.line.len / 2, 12); if (rb) rb.trim[B.end] = Math.min(B.t.line.len / 2, 12); continue; } // two almost parallel branches: the wedge between them has no corner
      else { const h = A.h + phi / 2; x = jx + Math.sin(h) * big * 1.2; z = jz - Math.cos(h) * big * 1.2; }
      const d = hypot(x - jx, z - jz) || 1, hit = walls.grid.ray(jx, jz, (x - jx) / d, (z - jz) / d, d + 0.3); if (hit < d + 0.3 && hit > 1.5) { const f = (hit - 0.4) / d; x = jx + (x - jx) * f; z = jz + (z - jz) * f; }
      const own = ra ? A : B, s = own.end ? own.t.line.len - Math.max(ta, 0) : Math.max(ta, 0), k = node(x, z, heightOn(own.t, s, x, z) + (raised(own.t, (ra ?? rb)!.side, s) ? RAISED : FLAT));
      J.k.push(k); if (ra) { ra.trim[A.end] = ta; ra.k[A.end] = k; } if (rb) { rb.trim[B.end] = tb; rb.k[B.end] = k; }
    }
  }
  function sideOff(r: Run, end: 0 | 1) { const S = r.t.side[r.side]; return S.off[end ? r.i1 : r.i0]; }

  // ---- 5. runs become paths ---------------------------------------------------------------------
  const runGrid = new HitGrid(ctx.rect, 16), runs: Run[] = [];
  for (const t of streets) for (const S of t.side) for (const r of S.runs) {
    const m = t.s.length, L = t.line.len, i1 = r.i1 === m - 1, i0 = r.i0 === 0, s0 = i0 ? Math.max(0, r.trim[0]) : t.s[r.i0], s1 = i1 ? L - Math.max(0, r.trim[1]) : t.s[r.i1], p: number[] = [], st: number[] = [];
    const put = (x: number, z: number, s: number) => { const n = p.length; if (n && hypot(p[n - 2] - x, p[n - 1] - z) < 0.05) return; if (n >= 2) { const [, , ux, uz] = t.line.at((s + st[st.length - 1]) / 2); if ((x - p[n - 2]) * ux + (z - p[n - 1]) * uz < 0 && st.length > 1) return; } p.push(x, z); st.push(s); }; // inner side of a sharp bend folds back: skip
    if (r.k[0] >= 0) put(P.pos[r.k[0] * 3], P.pos[r.k[0] * 3 + 2], s0);
    for (let i = r.i0; i <= r.i1; i++) if ((t.s[i] > s0 + 0.3 || (r.k[0] < 0 && i === r.i0)) && (t.s[i] < s1 - 0.3 || (r.k[1] < 0 && i === r.i1))) put(S.x[i], S.z[i], t.s[i]);
    if (r.k[1] >= 0) { const x = P.pos[r.k[1] * 3], z = P.pos[r.k[1] * 3 + 2]; if (r.k[1] !== r.k[0]) { p.push(x, z); st.push(Math.max(s1, st[st.length - 1] ?? s0)); } }
    if (p.length < 4) continue;
    const line = new Line(p), toS = (a: number) => { const i = line.seg(a), l = line.cum[i + 1] - line.cum[i] || 1; return st[i] + ((st[i + 1] - st[i]) * (a - line.cum[i])) / l; };
    const kind = (a: number): Walk => { const s = toS(a), e = edgeAt(t, s); return e.bridge ? Walk.Bridge : raised(t, r.side, s) ? Walk.Sidewalk : Walk.Shared; };
    const path: Path = { line, kind, name: '', y: (x, z, a) => { const s = toS(a); return heightOn(t, s, x, z) + (raised(t, r.side, s) ? RAISED : FLAT); }, a: r.k[0], b: r.k[1], from: 0, to: line.len, cuts: [] };
    if (path.a < 0) path.a = node(p[0], p[1], path.y(p[0], p[1], 0)); if (path.b < 0) { const n = p.length; path.b = node(p[n - 2], p[n - 1], path.y(p[n - 2], p[n - 1], line.len)); }
    let nm = ''; for (const { e, s0: a, s1: b } of t.edges) if (e.name && b > s0 && a < s1) { nm = e.name; break; } path.name = nm;
    r.path = path; r.stat = st; paths.push(path); runGrid.addLine(p, runs.length); runs.push(r);
  }
  const arcOf = (r: Run, s: number) => { const st = r.stat!, c = r.path!.line.cum; let i = 0; while (i < st.length - 2 && st[i + 1] < s) i++; const d = st[i + 1] - st[i]; return c[i] + (d > 1e-6 ? Math.min(1, Math.max(0, (s - st[i]) / d)) : 0) * (c[i + 1] - c[i]); };
  /** generated pavement of a side at a station: its node, or -1 */
  const genAt = (t: Street, side: 0 | 1, s: number, grow = 3): number => { for (const r of t.side[side].runs) if (r.path && s > r.stat![0] - grow - Math.max(0, r.trim[0]) && s < r.stat![r.stat!.length - 1] + grow + Math.max(0, r.trim[1])) return cutAt(r.path, arcOf(r, s)); return -1; };

  // ---- 6. footpaths meet the pavements -------------------------------------------------------------
  const C = (conn: string, x: number, z: number, y: number) => { let n = centre.get(conn); if (n === undefined) centre.set(conn, (n = node(x, z, y))); return n; };
  /** joins the end of a footpath to a pavement line it crosses; false = it stays connected to the street centre */
  const attach = (p: Path, end: 0 | 1, ok: (r: Run) => boolean, reach: number): number => {
    const l = p.line, lim = Math.min(l.len, reach); let acc = 0, best: [number, number, number] | null = null;
    for (let k = 1; k < l.n && acc < lim && !best; k++) {
      const i = end ? l.n - k : k, j = end ? i - 1 : i - 1, ax = l.p[(end ? i : j) * 2], az = l.p[(end ? i : j) * 2 + 1], bx = l.p[(end ? j : i) * 2], bz = l.p[(end ? j : i) * 2 + 1], sl = hypot(bx - ax, bz - az);
      for (const id of runGrid.query(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz))) { const r = runs[runGrid.owner[id]]; if (!ok(r)) continue; const s = runGrid.s, c = cross(ax, az, bx, bz, s[id * 4], s[id * 4 + 1], s[id * 4 + 2], s[id * 4 + 3]); if (c && acc + c[0] * sl <= lim && (!best || acc + c[0] * sl < best[0])) { const [x, z] = [ax + (bx - ax) * c[0], az + (bz - az) * c[0]]; best = [acc + c[0] * sl, runGrid.owner[id], r.path!.line.project(x, z).s]; } }
      acc += sl;
    }
    if (!best) return -1; const n = cutAt(runs[best[1]].path!, best[2]);
    if (end) { p.to = Math.max(p.from, l.len - best[0]); p.b = n; } else { p.from = Math.min(p.to, best[0]); p.a = n; } return n;
  };
  const endOf = (p: Path, conn: string): 0 | 1 => (p.e!.a === conn && p.a < 0 ? 0 : p.e!.b === conn ? 1 : 0);
  const setEnd = (p: Path, end: 0 | 1, n: number) => { if (end) p.b = n; else p.a = n; };
  const footAt = (conn: string) => (arms.get(conn)?.foot ?? []).map((e) => pathOf.get(e)!);
  /** a footpath that runs to the middle of a street: its last metres are a crossing */
  const onRoad = (p: Path, end: 0 | 1, w: number, type: Walk = Walk.Unmarked) => { if (p.e!.sub === 'crosswalk' || p.to - p.from < w + 1) return; p.road ??= [0, 0]; p.road[end] = w; p.roadKind = type; cutAt(p, end ? p.to - w : p.from + w); };
  const Y0 = (x: number, z: number, t: Street, s: number) => heightOn(t, s, x, z) + FLAT;
  for (const J of junctions) {
    const n = J.arms.length, fs = footAt(J.conn); if (n === 1) {
      const A = J.arms[0], [ra, rb] = [runAt(A, true), runAt(A, false)], s = A.end ? A.t.line.len : 0; if (/^c:/.test(J.conn)) continue;
      if (!fs.length && !(ra?.path && rb?.path)) continue; const c = C(J.conn, J.x, J.z, Y0(J.x, J.z, A.t, s)); for (const f of fs) setEnd(f, endOf(f, J.conn), c);
      for (const r of [ra, rb]) if (r?.path) W.link(c, A.end ? r.path.b : r.path.a, Walk.Shared, edgeAt(A.t, s).name); continue;
    }
    const loose = new Set<number>();
    for (const f of fs) {
      const end = endOf(f, J.conn), h = headingFrom(f.line, end); let i = n - 1; for (let k = 0; k < n; k++) if (h >= J.arms[k].h) i = k; const [ra, rb] = J.runs[i], k = J.k[i];
      const m = attach(f, end, (r) => r === ra || r === rb, 45); if (m >= 0) continue;
      if (k >= 0) { const dk = hypot(P.pos[k * 3] - J.x, P.pos[k * 3 + 2] - J.z), l = f.line; if (l.len > dk * 0.8) { const d = Math.min(dk, l.len * 0.8), q = [P.pos[k * 3], P.pos[k * 3 + 2]]; if (end) { f.to = l.len - d; f.b = k; f.post = q; } else { f.from = d; f.a = k; f.pre = q; } continue; } }
      setEnd(f, end, C(J.conn, J.x, J.z, Y0(J.x, J.z, J.arms[0].t, J.arms[0].end ? J.arms[0].t.line.len : 0))); loose.add(i); onRoad(f, end, J.arms.reduce((w, A) => Math.max(w, edgeAt(A.t, A.end ? A.t.line.len : 0).hw), 0));
    }
    if (loose.size) { const c = centre.get(J.conn)!; J.k.forEach((k, i) => { if (k >= 0 && !loose.has(i)) W.link(c, k, Walk.Unmarked, ''); }); }
  }
  const sideOfArm = (t: Street, s: number, p: Path, end: 0 | 1): 0 | 1 => { const l = p.line, d = Math.min(5, l.len), a = l.at(end ? l.len : 0), b = l.at(end ? l.len - d : d), [, , ux, uz] = t.line.at(s); return (b[0] - a[0]) * uz - (b[1] - a[1]) * ux > 0 ? 0 : 1; };
  interface Meet { arms: [number, number]; mid: [boolean, boolean] } const meets = new Map<Station, Meet>();
  for (const t of streets) for (const q of t.stations) {
    if (!q.conn) continue; const M: Meet = { arms: [0, 0], mid: [false, false] }, [x, z] = t.line.at(q.s);
    for (const f of footAt(q.conn)) { const end = endOf(f, q.conn), sd = sideOfArm(t, q.s, f, end); if (f.e!.sub !== 'driveway' && f.e!.sub !== 'parking_aisle') M.arms[sd]++; if (attach(f, end, (r) => r.t === t && r.side === sd, 30) >= 0) continue; setEnd(f, end, C(q.conn, x, z, Y0(x, z, t, q.s))); M.mid[sd] = true; onRoad(f, end, edgeAt(t, q.s).hw + 0.2, q.type); }
    if (M.arms[0] || M.arms[1] || M.mid[0] || M.mid[1]) meets.set(q, M);
  }
  for (const p of paths) if (p.e) { const q = p.line.p, n = q.length; if (p.a < 0) p.a = C(p.e.a, q[0], q[1], p.y(q[0], q[1], 0)); if (p.b < 0) p.b = C(p.e.b, q[n - 2], q[n - 1], p.y(q[n - 2], q[n - 1], p.line.len)); }

  // ---- 7. crossings --------------------------------------------------------------------------------
  const signals = cross0.signals, later: { a: number; b: number; via: number[]; name: string; t: Street; s: number }[] = [];
  /** mapped pavement on a side, as a node */
  const mappedAt = (t: Street, side: 0 | 1, s: number): number => {
    const [x, z, ux, uz] = t.line.at(s), sg = side ? -1 : 1, e = edgeAt(t, s); let b = 1e9, o = -1;
    footGrid.hits(x, z, uz * sg, -ux * sg, e.hw + 12, (h, ow, a) => { const q = paths[ow].e!; if (h > e.hw - 1.2 && h < b && Math.abs(a) > 0.5 && q.sub !== 'crosswalk' && q.level === e.level) { b = h; o = ow; } });
    if (o < 0 || walls.grid.ray(x, z, uz * sg, -ux * sg, b) < b) return -1; const p = paths[o]; return cutAt(p, p.line.project(x + uz * sg * b, z - ux * sg * b).s);
  };
  const stateAt = (t: Street, side: 0 | 1, s: number): [St, number] => { let i = 0; while (i < t.s.length - 1 && t.s[i + 1] < s) i++; const S = t.side[side]; for (const k of [i, i + 1, i - 1, i + 2]) if (S.st[k] === St.Median && S.partner[k] >= 0) return [St.Median, S.partner[k]]; return [S.st[i], -1]; };
  const crossAt = (t: Street, q: Station, type: Cross, hop = 0): number => {
    q.done = true; const [x, z] = t.line.at(q.s), M = meets.get(q), e = edgeAt(t, q.s), res: number[] = []; let mid = q.conn ? centre.get(q.conn) ?? -1 : -1;
    const mk = () => (mid >= 0 ? mid : (mid = q.conn ? C(q.conn, x, z, Y0(x, z, t, q.s)) : node(x, z, Y0(x, z, t, q.s)))); if (M?.mid[0] || M?.mid[1] || hop) mk();
    for (const side of [0, 1] as const) {
      if (M?.mid[side]) { res.push(-2); continue; } const g = genAt(t, side, q.s); if (g >= 0) { res.push(g); continue; } const [st, partner] = stateAt(t, side, q.s);
      if (st === St.Median && partner >= 0 && hop < 3) { // on to the next carriageway
        const u = streetOf.get(car[partner])!, s = u.line.project(x, z).s, o = u.stations.find((w) => Math.abs(w.s - s) < 12 && (w.real || w.done)) ?? addStation(u, s, type), [ox, oz] = u.line.at(o.s); mk();
        if (!o.done) crossAt(u, o, type, hop + 1); let on = o.conn ? centre.get(o.conn) ?? -1 : -1; if (on < 0) on = midNode.get(o) ?? -1; if (on >= 0 && on !== mid && !walls.grid.blocked(x, z, ox, oz)) { W.link(mid, on, type, e.name); res.push(-2); continue; }
      }
      const m = mappedAt(t, side, q.s); res.push(m);
    }
    if (hop && mid >= 0) midNode.set(q, mid); const [l, r] = res, w = Math.max(0.3, e.hw), name = e.name;
    if (mid >= 0) { midNode.set(q, mid); for (const n of res) if (n >= 0) W.crossing(n, mid, type, name, x, z, w, H.at(e, x, z)); } else if (l >= 0 && r >= 0 && l !== r) W.crossing(l, r, type, name, x, z, w, H.at(e, x, z));
    return mid;
  };
  const midNode = new Map<Station, number>();
  for (const t of streets) for (const q of [...t.stations]) if (q.real && !q.done) crossAt(t, q, q.type ?? Walk.Zebra);
  const small = (e: RoadEdge) => !BIG.has(e.cls) && e.cls !== 'motorway' && e.lanes < 4;
  for (const t of streets) for (const q of [...t.stations]) { // footpaths that continue on the other side, and quiet streets, which people cross anywhere
    const M = meets.get(q); if (!M || q.done) continue; const e = edgeAt(t, q.s), both = M.arms[0] && M.arms[1]; if (!both && !(small(e) && e.hw < 3.6 && M.arms[0] + M.arms[1])) { if (M.arms[0] + M.arms[1] && (M.mid[0] || M.mid[1]) && e.cls !== 'motorway' && e.lanes < 3) later.push({ a: -1, b: -1, via: [], name: e.name ?? '', t, s: q.s }); continue; }
    if (t.stations.some((o) => o.real && Math.abs(o.s - q.s) < 15)) continue; if (small(e)) crossAt(t, q, Walk.Unmarked); else later.push({ a: -1, b: -1, via: [], name: e.name ?? '', t, s: q.s });
  }
  for (const J of junctions) {
    const n = J.arms.length; if (n < 2) continue; const sig = signals.blocked(J.x - 14, J.z - 14, J.x + 14, J.z + 14) || signals.query(J.x - 16, J.z - 16, J.x + 16, J.z + 16).some((i) => hypot(signals.s[i * 4] - J.x, signals.s[i * 4 + 1] - J.z) < 18);
    J.arms.forEach((A, i) => {
      const t = A.t, L = t.line.len, kl = J.k[(i + n - 1) % n], kr = J.k[i], e = edgeAt(t, A.end ? L : 0); if ((kl < 0 && kr < 0) || e.cls === 'motorway' || kl === kr) return;
      if (t.stations.some((q) => q.real && (A.end ? L - q.s : q.s) < 28)) return;
      const tr = Math.max(...[runAt(A, true), runAt(A, false)].map((r) => (r ? r.trim[A.end] : 0)), 0) + 0.2; if (tr > L * 0.9 && L > 12) return;
      const s = A.end ? L - Math.min(tr, L) : Math.min(tr, L), sideL: 0 | 1 = A.end ? 1 : 0, sideR: 0 | 1 = A.end ? 0 : 1, pick = (k: number, r: Run | undefined, sd: 0 | 1) => { if (k >= 0) { if (!r || Math.abs(r.trim[A.end] - tr) < 3.2) return k; const g = genAt(t, sd, s); return g >= 0 ? g : k; } const [st] = stateAt(t, sd, s); return st === St.Mapped ? mappedAt(t, sd, s) : -1; };
      const a = pick(kl, runAt(A, false), sideL), b = pick(kr, runAt(A, true), sideR); if (a < 0 || b < 0 || a === b) return; const c = nearestOn(t, A.end, a, b);
      if (sig && !(e.cls === 'trunk' && !e.foot)) W.crossing(a, b, Walk.Signal, e.name, c[0], c[1], e.hw, H.at(e, c[0], c[1])); else if (small(e)) W.crossing(a, b, Walk.Unmarked, e.name, c[0], c[1], e.hw, H.at(e, c[0], c[1])); else if (e.foot) later.push({ a, b, via: c, name: e.name ?? '', t, s });
    });
  }
  function nearestOn(t: Street, end: 0 | 1, a: number, b: number): [number, number] { const x = (P.pos[a * 3] + P.pos[b * 3]) / 2, z = (P.pos[a * 3 + 2] + P.pos[b * 3 + 2]) / 2, q = end ? t.line.project(x, z, Math.max(0, t.line.len - 60)) : t.line.project(x, z, 0, 60), p = t.line.at(q.s); return [p[0], p[1]]; }
  for (const t of streets) if (t.line.len > 90 && small(t.edges[0].e)) { // long quiet streets without any crossing
    const st = t.stations.filter((q) => q.done).map((q) => q.s).sort((a, b) => a - b), all = [0, ...st, t.line.len];
    for (let i = 1; i < all.length; i++) { const g = all[i] - all[i - 1], k = Math.floor(g / 70); for (let j = 1; j <= k; j++) { const s = all[i - 1] + (g * j) / (k + 1), a = genAt(t, 0, s, 0), b = genAt(t, 1, s, 0); if (a >= 0 && b >= 0) { const [x, z] = t.line.at(s), e = edgeAt(t, s); W.crossing(a, b, Walk.Unmarked, e.name, x, z, e.hw, H.at(e, x, z)); } } }
  }
  for (const c of later) if (c.a < 0) { const a0 = genAt(c.t, 0, c.s), b0 = genAt(c.t, 1, c.s), a = a0 >= 0 ? a0 : mappedAt(c.t, 0, c.s), b = b0 >= 0 ? b0 : mappedAt(c.t, 1, c.s); c.a = a; c.b = b; const [x, z] = c.t.line.at(c.s); c.via = [x, z]; }

  // ---- 8. pavement ends next to mapped pavements, and lines that cross without a common node ---------
  for (const r of runs) for (const end of [0, 1] as const) if (r.k[end] < 0) { const m = r.stat!.length, s = end ? r.stat![m - 1] : r.stat![0], g = mappedAt(r.t, r.side, Math.min(Math.max(s + (end ? 2 : -2), 0), r.t.line.len)); if (g >= 0) W.link(end ? r.path!.b : r.path!.a, g, Walk.Link, r.path!.name); }
  for (const p of surf) {
    const l = p.line; if (p.to - p.from < 1.5) continue;
    for (let i = 1; i < l.n; i++) { const ax = l.p[i * 2 - 2], az = l.p[i * 2 - 1], bx = l.p[i * 2], bz = l.p[i * 2 + 1]; for (const id of [...runGrid.query(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz))]) {
      const s = runGrid.s, c = cross(ax, az, bx, bz, s[id * 4], s[id * 4 + 1], s[id * 4 + 2], s[id * 4 + 3]); if (!c) continue; const a = l.cum[i - 1] + c[0] * (l.cum[i] - l.cum[i - 1]), r = runs[runGrid.owner[id]]; if (a < p.from + 0.5 || a > p.to - 0.5 || edgeAt(r.t, r.stat![0]).level !== p.e!.level) continue;
      const n = cutAt(r.path!, r.path!.line.project(ax + (bx - ax) * c[0], az + (bz - az) * c[0]).s); if (!p.cuts.some((q) => q.n === n) && n !== p.a && n !== p.b) p.cuts.push({ s: a, n }); } }
  }

  // ---- 9. emit --------------------------------------------------------------------------------------
  for (const p of paths) {
    if (p.to - p.from < 0.02 && p.a === p.b) continue; const nm = P.name(p.name), cs = [{ s: p.from, n: p.a }, ...p.cuts.filter((c) => c.s > p.from + 0.01 && c.s < p.to - 0.01).sort((a, b) => a.s - b.s), { s: p.to, n: p.b }];
    for (let i = 1; i < cs.length; i++) {
      const a = cs[i - 1], b = cs[i]; if (a.n === b.n) continue; let q = p.line.cut(a.s, b.s); const shift = a.s; if (i === 1 && p.pre) q = [...p.pre, ...q]; if (i === cs.length - 1 && p.post) q = [...q, ...p.post];
      const mid = (a.s + b.s) / 2, road = p.road && (mid < p.from + p.road[0] || mid > p.to - p.road[1]);
      W.emit(a.n, b.n, road ? p.roadKind! : p.kind(mid), drape(q, (x, z, s) => p.y(x, z, Math.min(shift + s, p.to))), nm);
    }
  }
  W.crossLater(later.filter((c) => c.a >= 0 && c.b >= 0 && c.a !== c.b), (c) => { const e = edgeAt(c.t, c.s); W.crossing(c.a, c.b, Walk.Unmarked, c.name, c.via[0], c.via[1], e.hw, H.at(e, c.via[0], c.via[1])); }, 230);
  W.stitch(carGrid, (o) => car[o].cls !== 'motorway' && !(car[o].cls === 'trunk' && !car[o].foot));
  return P.finish().part;
}

/** removes short flickers of the pavement state along a side */
function despeckle(s: number[], st: Uint8Array) {
  const runs = () => { const o: { i: number; j: number; v: number; l: number }[] = []; for (let i = 0; i < st.length;) { let j = i; while (j + 1 < st.length && st[j + 1] === st[i]) j++; o.push({ i, j, v: st[i], l: s[Math.min(j + 1, st.length - 1)] - s[i] }); i = j + 1; } return o; };
  for (let k = 0; k < 40; k++) {
    const r = runs(); if (r.length < 2) return; let b = -1;
    r.forEach((q, i) => { const lim = q.v === St.Gen ? (i === 0 || i === r.length - 1 ? 16 : 11) : 8; if (q.l < lim && (b < 0 || q.l < r[b].l)) b = i; }); if (b < 0) return;
    const L = r[b - 1], R = r[b + 1], v = !L ? R.v : !R ? L.v : L.l > R.l ? L.v : R.v; st.fill(v, r[b].i, r[b].j + 1);
  }
}

/** crossing points and signals of the block */
function crossings(ctx: BlockContext) {
  const points: { x: number; z: number; type: Cross }[] = [], g = new HitGrid(ctx.rect, 16), signals = new HitGrid(ctx.rect, 16);
  for (const f of ctx.infra) {
    if (f.type !== 1) continue; const [x, z] = f.parts[0], t = f.tags; if (f.cls === 'traffic_signals') signals.add(x, z, x + 0.01, z, 0); if (f.cls !== 'crossing') continue;
    const type = t['crossing:signals'] === 'yes' || t.crossing === 'traffic_signals' ? Walk.Signal : t.crossing === 'unmarked' || t['crossing:markings'] === 'no' ? Walk.Unmarked : Walk.Zebra; g.add(x, z, x + 0.01, z, points.length); points.push({ x, z, type });
  }
  /** what kind of crossing a mapped crosswalk edge is */
  const at = (e: RoadEdge): Cross | undefined => { const p = e.pts, n = p.length; for (const [x, z] of [[p[0], p[1]], [p[n - 2], p[n - 1]]]) for (const i of g.query(x - 1.5, z - 1.5, x + 1.5, z + 1.5)) return points[g.owner[i]].type; const mx = (p[0] + p[n - 2]) / 2, mz = (p[1] + p[n - 1]) / 2; return signals.query(mx - 12, mz - 12, mx + 12, mz + 12).length ? Walk.Signal : undefined; };
  return { points, signals, at };
}

/** which side (0 left, 1 right of a->b) of a one-way edge is the island of a small roundabout */
function roundabouts(car: RoadEdge[], walls: Walls): Map<RoadEdge, 0 | 1> {
  const from = new Map<string, { e: RoadEdge; rev: boolean }[]>(), out = new Map<RoadEdge, 0 | 1>();
  const add = (k: string, e: RoadEdge, rev: boolean) => { const l = from.get(k); if (l) l.push({ e, rev }); else from.set(k, [{ e, rev }]); };
  for (const e of car) if (e.oneway === 1) add(e.a, e, false); else if (e.oneway === -1) add(e.b, e, true);
  const dir = (e: RoadEdge, rev: boolean, end: boolean) => { const p = e.pts, n = p.length, last = end !== rev, x = last ? p[n - 2] - p[n - 4] : p[2] - p[0], z = last ? p[n - 1] - p[n - 3] : p[3] - p[1], s = rev ? -1 : 1; return Math.atan2(x * s, -z * s); };
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  for (const e0 of car) if (e0.oneway && !out.has(e0)) for (const side of [0, 1] as const) {
    let e = e0, rev = e0.oneway < 0, len = 0, turn = 0; const ring: { e: RoadEdge; rev: boolean }[] = []; let ok = false, cx = 0, cz = 0;
    for (let k = 0; k < 40; k++) {
      ring.push({ e, rev }); len += e.len; if (len > 260) break; const p = e.pts, n = p.length; cx += p[0]; cz += p[1]; for (let i = 4; i < n; i += 2) turn += wrap(Math.atan2(p[i] - p[i - 2], -(p[i + 1] - p[i - 1])) - Math.atan2(p[i - 2] - p[i - 4], -(p[i - 1] - p[i - 3]))) * (rev ? -1 : 1);
      const h = dir(e, rev, true), nx = (from.get(rev ? e.a : e.b) ?? []).map((q) => ({ ...q, d: wrap(dir(q.e, q.rev, false) - h) })).filter((q) => Math.abs(q.d) < 1.3).sort((a, b) => (side ? b.d - a.d : a.d - b.d))[0]; if (!nx) break; turn += nx.d;
      if (nx.e === e0) { ok = Math.abs(Math.abs(turn) - Math.PI * 2) < 0.6 && turn > 0 === (side === 1); break; } if (ring.some((q) => q.e === nx.e)) break; e = nx.e; rev = nx.rev;
    }
    if (!ok || walls.inside(cx / ring.length, cz / ring.length)) continue; for (const q of ring) out.set(q.e, (q.rev ? 1 - side : side) as 0 | 1); break;
  }
  return out;
}

/** Street underpasses stay; the corridors of metro stations go, except their stairs from the street, which mark the entrances. */
function keepUnderground(under: RoadEdge[], walk: RoadEdge[], ctx: BlockContext, walls: Walls) {
  const at = new Map<string, RoadEdge[]>(), top = new Map<string, boolean>() /* true = something flat meets here */, depth = new Map<string, number>(), keep: RoadEdge[] = [], stairs: RoadEdge[] = [], passage: RoadEdge[] = [], seen = new Set<RoadEdge>();
  for (const e of under) for (const k of [e.a, e.b]) { const l = at.get(k); if (l) l.push(e); else at.set(k, [e]); }
  for (const e of [...walk, ...ctx.edges.filter((q) => q.car && q.level >= 0)]) for (const k of [e.a, e.b]) if (at.has(k)) top.set(k, top.get(k) || e.cls !== 'steps');
  for (const e0 of under) {
    if (seen.has(e0)) continue; const g = [e0]; seen.add(e0); let len = 0, exits = 0, forks = 0; const ks = new Set<string>();
    for (let i = 0; i < g.length; i++) { len += g[i].len; for (const k of [g[i].a, g[i].b]) if (!ks.has(k)) { ks.add(k); if (top.has(k)) exits++; if (at.get(k)!.length > 2) forks++; for (const o of at.get(k)!) if (!seen.has(o)) { seen.add(o); g.push(o); } } }
    const good = exits >= 2 && (len < 320 || (forks <= 2 && len < 800)) && g.every((e) => e.level >= -2);
    // arcades and gateways are often tagged `tunnel, layer -1` although nobody goes down: no stairs, short, inside a building
    if (good && g.every((e) => e.cls !== 'steps' && e.level === -1) && g.reduce((q, e) => q + walls.insideLength(e.pts), 0) > len * 0.6) { passage.push(...g); continue; }
    for (const k of ks) if (!top.get(k)) depth.set(k, -DEPTH);
    if (good) keep.push(...g); else for (const e of g) if (e.cls === 'steps' && top.get(e.a) !== top.get(e.b) && (top.has(e.a) || top.has(e.b))) stairs.push(e);
  }
  return { keep, stairs, passage, depth };
}
