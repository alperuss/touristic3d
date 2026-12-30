/**
 * Transit stops around the traveller: bus shelters and poles, tram and railway platforms along the real track, ferry pontoons,
 * metro entrances, taxi stands. Models come from stopgen.ts (worker), equal ones are instanced, every stop has its own sign layer.
 * Placement adapts to what is around when `connect()` got the street networks: shelters keep off walls and lanes, platforms follow
 * the curve of the track, stairs go down along the pavement.
 */
import * as THREE from 'three';
import { device } from '../../app/device';
import { MODE_VEHICLE, RailClass, VEHICLES, Walk, type StopAccess, type TransitLine, type TransitStop } from '../../contracts';
import { headingOf, hash2, Polyline3 } from '../../core/math';
import { extend } from '../../core/env';
import type { StyleProfile } from '../../core/style';
import type { Nets } from '../../geo/nets';
import { NARROW, STAIRS } from '../../geo/climb';
import type { FrameInfo, WorldPart } from '../layer';
import { LAMP_STRIDE } from './geometry';
import { linear, type V3 } from './mesh';
import { requestModel } from './models';
import { clearings, freeShared, toGeometry, type Clearing } from './pool';
import { lampLights, propDepth, propMaterial } from './propmat';
import { propStyle, type PropStyle } from './regions';
import { HOLE, type Edge, type StopColors, type StopGeo, type StopKind } from './stopgen';
import { SignPool, signMaterial, signUv, type SignInfo } from './stopsigns';
import { lodCam } from './treemat';

/** What the surroundings look like. Everything is optional; without it stops are placed in their default form. */
export interface StopsContext {
  nets?: Nets;
  /** terrain height */ ground?(x: number, z: number): number;
  /** inside a building */ blocked?(x: number, z: number): boolean;
}
/** one model standing somewhere */
interface Spot { key: string; kind: StopKind; x: number; y: number; z: number; h: number; k: number /* range factor: below 1 = visible from farther away */; stop: TransitStop; sign: string; clear: Clearing[]; hole?: Clearing /* where the ground is left out */ }
type Role = 'solid' | 'glass' | 'signs' | 'pit' | 'lid';
interface Model { parts: [Role, THREE.BufferGeometry][]; lights: number[] }
interface Slot { mesh: THREE.InstancedMesh; fx: THREE.InstancedBufferAttribute; cap: number }

const NEAR = 48, FAR = 260, SIGNS = 150, BAND = 0.12, REACH = 900, LAYERS = 24, F_NEAR = [-2, -1, NEAR * (1 - BAND), NEAR] as const, F_MID = [NEAR * (1 - BAND), NEAR, FAR * 0.93, FAR] as const;
const WHITE_LIGHT = linear(0xffe9c8);

// --- holes for the stairs in the ground ---------------------------------------------------
const MAX_HOLES = 6, holes = Array.from({ length: MAX_HOLES }, () => new THREE.Vector4(1e9, 1e9, 1, 0)), holeSize = Array.from({ length: MAX_HOLES }, () => new THREE.Vector4()); let cut = false;
/** a rectangle left open: r to the right of x, z and f ahead, looking along h */
export interface Opening { x: number; z: number; h: number; r0: number; r1: number; f0: number; f1: number }
const extra = { list: [] as Opening[], version: 0 };
/** more openings in the ground, for the underpasses on the traveller's way */
export function openGround(list: Opening[]): void { extra.list = list; extra.version++; }
/**
 * Lets the ground material leave metro stairs and ferry pontoons open. Call it once per ground material, before its first use. Without it a
 * depth-only lid hides the ground instead, which looks the same except that people on the stairs sink into the pavement.
 */
export function cutGround(mat: THREE.Material): void {
  cut = true; const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (s, r) => {
    prev.call(mat, s, r); s.uniforms.uHole = { value: holes }; s.uniforms.uHoleSize = { value: holeSize };
    s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform vec4 uHole[ ${MAX_HOLES} ]; uniform vec4 uHoleSize[ ${MAX_HOLES} ];\nvoid main() {\n for ( int i = 0; i < ${MAX_HOLES}; i ++ ) { vec2 q = vFogW.xz - uHole[ i ].xy; q = vec2( q.x * uHole[ i ].z + q.y * uHole[ i ].w, q.x * uHole[ i ].w - q.y * uHole[ i ].z ); if ( q.x > uHoleSize[ i ].x && q.x < uHoleSize[ i ].y && q.y > uHoleSize[ i ].z && q.y < uHoleSize[ i ].w ) discard; }`);
  };
  mat.customProgramCacheKey = () => `${key}-holes`; mat.needsUpdate = true;
}

/** Heading in which the stairs of a metro entrance go down, and whether there is room for stairs at all. */
export function entranceHeading(a: { x: number; z: number; node: number }, to: { x: number; z: number }, c: StopsContext): { heading: number; room: boolean } {
  const n = c.nets, aim = headingOf(to.x - a.x, to.z - a.z); if (!n) return { heading: aim, room: true };
  const W = n.walk; let steps: number | null = null; if (a.node >= 0 && a.node < W.nodes) W.each(a.node, (e, _v, fwd) => { if (steps === null && W.ekind[e] === Walk.Steps) steps = W.heading(e * 2 + (fwd ? 0 : 1), false); });
  const w = n.nearestWalk(a.x, a.z, 12), base = steps ?? (w ? W.heading(w.edge * 2, false) : aim); let best = base, cost = Infinity;
  // mapped stairs keep their direction unless they would come out in the middle of the carriageway: roads are wider here than the gap between mapped lines
  for (const [i, h] of [base, base + Math.PI, base + Math.PI / 2, base - Math.PI / 2].entries()) {
    let bad = steps !== null ? (i ? 3 : 0) : i > 1 ? 1.5 : 0; const s = Math.sin(h), q = Math.cos(h); for (const f of [0.6, 2.6, 4.8, 6.8]) for (const l of [-1.4, 0, 1.4]) if (!roomAt(c, a.x + s * f + q * l, a.z - q * f + s * l)) bad++;
    for (const f of [1.5, 3.5, 5.5]) if (n.nearestWalk(a.x + s * f, a.z - q * f, 1.7, (e) => W.ekind[e] === Walk.Steps && W.degree(W.to[e * 2]) > 1 && W.degree(W.to[e * 2 + 1]) > 1)) bad += 2; // not through other steps of the square
    bad += (1 - Math.cos(h - aim)) * 0.4; if (bad < cost) { cost = bad; best = h; }
  }
  return { heading: best, room: steps !== null || cost < 4 };
}
/** room for a lift to the left of the stairs */
const liftRoom = (a: { x: number; z: number }, h: number, c: StopsContext) => [1.6, 3.4, 5].every((l) => roomAt(c, a.x + Math.sin(h) * 1.3 - Math.cos(h) * l, a.z - Math.cos(h) * 1.3 - Math.sin(h) * l));
/** The street stairs next to (x, z) as they are built below, and the side on which people walk past them (metres to the right, negative = left). */
export function streetStairs(s: Pick<TransitStop, 'x' | 'z' | 'access'>, x: number, z: number, c: StopsContext): NonNullable<StopAccess['stairs']> | null {
  let i = 0; s.access.forEach((a, k) => { if (Math.hypot(a.x - x, a.z - z) < Math.hypot(s.access[i].x - x, s.access[i].z - z)) i = k; }); const a = s.access[i]; if (!a) return null; if (a.stairs) return a.stairs; const { heading: h, room } = entranceHeading(a, s, c);
  const left = i === 0 && liftRoom(a, h, c) ? -4.7 : -2.15, free = (l: number) => [-1, 1.5, 4, 6.5, 8].filter((f) => roomAt(c, a.x + Math.sin(h) * f + Math.cos(h) * l, a.z - Math.cos(h) * f + Math.sin(h) * l)).length; return (a.stairs = { heading: h, room, pass: free(3.2) + (left < -3 ? 1 : 0) > free(left) ? 3.2 : left });
}
/** neither wall nor carriageway */
function roomAt(c: StopsContext, x: number, z: number): boolean {
  if (c.blocked?.(x, z)) return false; const D = c.nets?.drive; if (!D) return true; const e = D.nearest(x, z, 11, undefined, 0); return !e || e.d > c.nets!.drive.half[e.edge] - 0.1;
}

export class Stops implements WorldPart {
  readonly object = new THREE.Group();
  readonly look: PropStyle; private colors: StopColors; private cam = lodCam(); private c: StopsContext;
  private stops: TransitStop[] = []; private index = new Map<TransitStop, number>(); private lines = new Map<string, TransitLine>(); private near: TransitStop[] = [];
  private plans = new Map<TransitStop, { sig: string; spots: Spot[] }>(); private spots: Spot[] = []; private polys = new WeakMap<number[], Polyline3>();
  private models = new Map<string, Model | null>(); private slots = new Map<string, Slot>(); private last = new THREE.Vector4(1e9, 0, 0, 0); private checked = -1e9; private dirty = false; private lampKey = ''; private lamps: THREE.Mesh | null = null;
  private signs: SignPool | null = null; private mats: Record<Role, THREE.Material> | null = null; private mid: THREE.Material | null = null; private depth: [THREE.Material, THREE.Material] | null = null;

  constructor(readonly style: StyleProfile, country = '', context: StopsContext = {}) {
    this.object.name = 'stops'; this.look = propStyle(country || (/^[A-Z]{2}$/.test(style.id) ? style.id : '')); this.c = context; const b = style.bus[0]; this.colors = { main: b?.body ?? 0x1f4e9e, accent: b?.accent ?? 0x1f9e9a };
    // a white or yellow fleet would make unreadable street furniture: use its second colour then
    const l = (n: number) => 0.3 * ((n >> 16) & 255) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255); if (l(this.colors.main) > 165) this.colors = { main: l(this.colors.accent) < 165 ? this.colors.accent : 0x1f4e9e, accent: this.colors.main };
  }
  connect(c: StopsContext) { this.c = c; this.plans.clear(); this.checked = -1e9; }

  setStops(stops: TransitStop[], lines: TransitLine[], near: THREE.Vector3): void {
    if (this.stops !== stops) { this.stops = stops; this.index = new Map(stops.map((s, i) => [s, i])); this.plans.clear(); }
    if (this.lines.size !== lines.length || (lines[0] && this.lines.get(lines[0].id) !== lines[0])) this.lines = new Map(lines.map((l) => [l.id, l]));
    const d = (s: TransitStop) => Math.hypot(s.x - near.x, s.z - near.z); this.near = stops.filter((s) => d(s) < REACH).sort((a, b) => d(a) - d(b)).slice(0, 90); this.checked = -1e9;
  }

  private opened = 0;
  update(f: FrameInfo): void {
    this.object.visible = !f.underground; if (f.underground) return;
    if (f.time - this.checked > 1 || f.time < this.checked) { this.checked = f.time; this.plan(); }
    const p = f.camera.position, L = this.last, scale = f.quality === 'low' ? 0.55 : f.quality === 'medium' ? 0.8 : f.quality === 'ultra' ? 1.35 : 1;
    if (this.dirty || this.opened !== extra.version || L.w !== scale || Math.hypot(p.x - L.x, p.y - L.y, p.z - L.z) > 1.5) { L.set(p.x, p.y, p.z, scale); this.dirty = false; this.opened = extra.version; this.refresh(scale); }
    if (this.lamps) this.lamps.visible = f.night > 0.2;
  }
  /** Free part 0..1 of the way a -> b before it meets a waiting shelter: the camera keeps posters, glass and roofs out of the picture. */
  clear(a: THREE.Vector3, b: THREE.Vector3): number {
    let best = 1; for (const s of this.spots) {
      if (Math.abs(s.x - a.x) > 30 || Math.abs(s.z - a.z) > 30) continue; const k = s.kind, bus = k.kind === 'bus' && k.o.shelter ? k.o : null, sea = k.kind === 'ferry', tram = k.kind === 'platform' && k.o.tram && k.o.width >= 1.9 ? k.o : null; if (!bus && !sea && !tram) continue; const mid = tram ? tram.gap - tram.width + 0.75 : 0;
      const c = Math.cos(s.h), n = Math.sin(s.h), r0 = tram ? 0 : bus ? -bus.dir * 0.35 : -2.6, w = tram ? Math.min(5.4, tram.length * 0.3) / 2 + 0.25 : bus ? 2.3 : 4.9, f0 = tram ? mid - 0.9 : bus ? -(bus.back ?? 1.55) - 0.95 : -8.1, f1 = tram ? mid + 0.7 : bus ? -(bus.back ?? 1.55) + 0.95 : -2.9, top = s.y + (tram || bus ? 2.95 : 4.1), L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), m = Math.min(60, Math.max(2, Math.ceil(L / 0.3)));
      const hit = (t: number) => { const dx = a.x + (b.x - a.x) * t - s.x, dz = a.z + (b.z - a.z) * t - s.z, y = a.y + (b.y - a.y) * t, r = dx * c + dz * n - r0, f = dx * n - dz * c; return Math.abs(r) < w && f > f0 && f < f1 && y < top; };
      if (hit(0)) continue; for (let i = 1; i <= m && i / m < best; i++) if (hit(i / m)) { best = (i - 1) / m; break; }
    }
    return best;
  }
  get stats() { let tris = 0, calls = 0; for (const s of this.slots.values()) if (s.mesh.visible) { calls++; tris += (s.mesh.geometry.index!.count / 3) * s.mesh.count; } return { spots: this.spots.length, calls, tris }; }

  // --- placement -----------------------------------------------------------------------------
  /** plans are kept until the stop itself changes (it is refined when its block loads and again when a route uses it) */
  private plan() {
    let changed = false; const keep = new Set(this.near); for (const s of this.plans.keys()) if (!keep.has(s)) { this.plans.delete(s); changed = true; }
    const done: TransitStop[] = [];
    for (const s of this.near) {
      if (!Number.isFinite(s.heading) || !Number.isFinite(s.y) || !s.lines.length && s.mode !== 'taxi') continue;
      const road = s.mode === 'bus' || s.mode === 'trolleybus', dup = done.some((o) => o.mode === s.mode && Math.hypot(o.x - s.x, o.z - s.z) < (road ? 5 : 12) && Math.cos(o.heading - s.heading) > 0.7 || road && s.mode !== o.mode && (o.mode === 'bus' || o.mode === 'trolleybus') && Math.hypot(o.x - s.x, o.z - s.z) < 5), crowd = road && done.some((o) => Math.hypot(o.x - s.x, o.z - s.z) < 10);
      const p = dup || s.underground ? null : this.track(s), sig = `${s.x.toFixed(2)},${s.y.toFixed(2)},${s.z.toFixed(2)},${s.heading.toFixed(3)},${s.underground},${s.access.map((a) => `${a.x.toFixed(1)}/${a.z.toFixed(1)}/${a.stairs?.heading.toFixed(2) ?? ''}${a.climb ? 'c' : ''}`).join()},${dup},${crowd},${p ? p.id : ''}`; if (!dup) done.push(s);
      if (this.plans.get(s)?.sig === sig) continue; changed = true; let spots: Spot[] = []; if (!dup) try { spots = this.place(s, p, crowd); } catch (e) { console.warn('stop model', s.name, e); } this.plans.set(s, { sig, spots });
    }
    if (changed) { this.spots = [...this.plans.values()].flatMap((p) => p.spots); this.dirty = true; clearings.list = this.spots.flatMap((p) => p.clear); clearings.version++; }
  }
  private place(s: TransitStop, track: { id: string; line: Polyline3; s: number } | null, crowd: boolean): Spot[] {
    const c = this.c, y0 = c.ground?.(s.x, s.z) ?? s.y - 0.14, base = { x: s.x, y: s.y, z: s.z, h: s.heading, stop: s, sign: s.id }, dir = this.look.left ? -1 : 1, H = s.heading, zone = (r0: number, r1: number, f0: number, f1: number): Clearing => ({ x: s.x, z: s.z, h: H, r0: Math.min(r0, r1), r1: Math.max(r0, r1), f0, f1 }), fx = Math.sin(H), fz = -Math.cos(H), rx = Math.cos(H), rz = Math.sin(H);
    /** point `l` metres to the right of and `b` metres behind the waiting passenger */
    const at = (l: number, b: number): [number, number] => [s.x + rx * l - fx * b, s.z + rz * l - fz * b];
    if (s.underground) return s.access.map((a, i) => {
      const e = a.stairs ?? entranceHeading(a, s, c), h = e.heading, g = (l: number, f: number) => c.ground?.(a.x + Math.sin(h) * f + Math.cos(h) * l, a.z - Math.cos(h) * f + Math.sin(h) * l) ?? a.y, q = (v: number) => Math.max(-0.12, Math.min(0.12, Math.round(v * 40) / 40));
      const slope: [number, number] = [q((g(0, 6) - g(0, 0)) / 6), q((g(-1.5, 3) - g(1.5, 3)) / 3)], lift = i === 0 && liftRoom(a, h, c);
      const here = { x: a.x, z: a.z, h }; return { ...base, x: a.x, y: a.y, z: a.z, h, k: 0.8, clear: [e.room ? { ...here, r0: lift ? -4.8 : -3.6, r1: 3.6, f0: -3, f1: 8.6 } : { ...here, r0: -0.8, r1: 1.8, f0: -0.6, f1: 0.7 }], ...(e.room ? { hole: { ...here, r0: -HOLE[0], r1: HOLE[0], f0: HOLE[1], f1: HOLE[2] } } : {}), key: `metro:${lift}:${slope}:${!e.room}`, kind: { kind: 'metro', o: { lift, slope, totem: !e.room } } };
    });
    switch (s.mode) {
      case 'bus': case 'trolleybus': {
        const v = hash2(Math.round(s.x), Math.round(s.z)), l0 = dir === 1 ? -0.35 : 0.35; let back = 0;
        if (!crowd && (s.shelter || v < 0.55)) { // room behind the passenger, and not across the path of people walking by
          let best = Infinity; for (const b of [1.55, 2.2, 2.9, 3.6]) { let ok = true; for (const l of [l0 - 2.1, l0, l0 + 2.1]) for (const d of [b - 0.65, b + 0.8]) ok &&= roomAt(c, ...at(l, d)); if (!ok) break; const [x, z] = at(l0, b), w = c.nets?.nearestWalk(x, z, 4), k = (w ? Math.max(0, 1.3 - w.d) : 0) + (b - 1.55) * 0.25; if (k < best) { best = k; back = b; } }
        }
        const shelter = back > 0, bench = !shelter && (s.bench || v > 0.8) && !crowd && [-1, 1].every((l) => roomAt(c, ...at(l, 1.6))), variant = this.style.pitched > 0.5 && hash2(this.look.country.charCodeAt(0) || 7, 3) > 0.45 ? 1 : 0;
        return [{ ...base, k: 1, clear: [zone(-3.4 * dir, shelter ? 2.6 * dir : 1.4 * dir, shelter ? -back - 0.9 : bench ? -1.6 : -0.9, 0.7)], key: `bus:${shelter}:${bench}:${variant}:${back}`, kind: { kind: 'bus', o: { shelter, bench, dir, variant, ...(shelter ? { back } : {}) } } }];
      }
      case 'taxi': return [{ ...base, k: 1, clear: [zone(0.4 * dir, 2 * dir, -0.4, 0.8)], key: 'taxi', kind: { kind: 'taxi', dir } }];
      case 'ferry': {
        // gangway: from the back of the pontoon straight to where the water ends on the way to the access point
        const a = s.access[0], gap = 0.68, gx = 3.7, gb = 9.4 - gap; let land: V3 = [-3.7, 0, -gb]; // = no gangway
        if (a) {
          const [px, pz] = at(gx, gb), L = Math.hypot(a.x - px, a.z - pz), ux = (a.x - px) / (L || 1), uz = (a.z - pz) / (L || 1); let d = L; if (c.nets) { d = 0; while (d < L && c.nets.water(px + ux * d, pz + uz * d) === 1) d += 0.5; d = Math.min(L, d + 0.6); }
          const x = px + ux * d, z = pz + uz * d, dx = x - s.x, dz = z - s.z, bz = dx * fx + dz * fz; if (bz < -gb - 0.8) land = [-(dx * rx + dz * rz), Math.max(-0.6, Math.min(4, (d > L - 1 ? a.y : (c.ground?.(x, z) ?? a.y) + 0.14) - s.y)), bz];
        }
        const deck = zone(-8.55, 8.55, -gb + 0.55, gap); return [{ ...base, k: 0.45, clear: [zone(-9.2, 9.2, -gb - 0.6, gap + 0.6), zone(Math.min(gx, -land[0]) - 1.6, Math.max(gx, -land[0]) + 1.6, land[2] - 2.6, -gb + 1)], hole: { ...deck, f0: gap - 9.5 }, key: `ferry:${s.id}:${land.map((v) => v.toFixed(1))}`, kind: { kind: 'ferry', land, gap } }];
      }
      default: {
        const tram = s.mode === 'tram', wade = (e: Edge | null) => { if (tram && e && c.ground) for (const q of e) for (const b of [0.2, 1.6]) { const [x, z] = at(-q[0], b - q[1]); q[2] = Math.max(q[2], c.ground(x, z) + 0.145 - s.y); } return e; } /* never below the pavement it stands on */, spec = VEHICLES[MODE_VEHICLE[s.mode]], half = spec.width / 2 + 0.08, gap = 0.82, e = wade(this.edge(s, track, spec.length + 3, half)), length = e ? spec.length : tram ? spec.length : Math.min(70, spec.length), up = s.y - y0, high = !tram && up > 3;
        const R = c.nets?.rail, range = tram ? [1.4, 2.7] : [2.0, 4.6], pts = e && e.length > 4 ? [e[Math.floor(e.length * 0.15)], e[e.length >> 1], e[Math.floor(e.length * 0.85)]] : [[length * 0.35, gap, 0], [0, gap, 0], [-length * 0.35, gap, 0]]; let width = range[1];
        for (const [bx, bz] of pts) for (let b = range[0]; b <= width; b += 0.3) { const [x, z] = at(-bx, b - bz), t = R?.nearest(x, z, 1.75, (q) => R.ekind[q] !== RailClass.Ferry && !R.under[q], 0); if (t || (!high && !roomAt(c, x, z))) { width = Math.max(range[0], b - 0.25); break; } }
        const E: Edge = e ?? [[length / 2, gap, 0], [-length / 2, gap, 0]], clear: Clearing[] = []; for (let i = 0; i + 1 < E.length; i += 3) { const p = E[i], q = E[Math.min(E.length - 1, i + 3)], [ax, az] = at(-p[0], -p[1]), [bx, bz] = at(-q[0], -q[1]), l = Math.hypot(bx - ax, bz - az); clear.push({ x: ax, z: az, h: headingOf(bx - ax, bz - az) - Math.PI / 2, r0: -0.3, r1: l + 0.3, f0: -width - 0.2, f1: 0.3 }); }
        const local = (x: number, y: number, z: number): V3 => [-((x - s.x) * rx + (z - s.z) * rz), y - s.y, (x - s.x) * fx + (z - s.z) * fz], ways = s.access.flatMap((a) => (a.climb ? [a.climb] : [])), climbs = ways.map(({ pts: p, gate }, i): Spot => {
          const v = Array.from({ length: p.length / 3 }, (_, j) => local(p[j * 3], p[j * 3 + 1], p[j * 3 + 2])), posts: [number, number, number, number][] = []; let run = 2.2; // columns every 6 m, not in the carriageway
          for (let j = 0; j + 3 < v.length; j++) { const l = Math.hypot(v[j + 1][0] - v[j][0], v[j + 1][2] - v[j][2]); for (; run < l; run += 6) { const t = run / l, x = p[j * 3] + (p[j * 3 + 3] - p[j * 3]) * t, z = p[j * 3 + 2] + (p[j * 3 + 5] - p[j * 3 + 2]) * t, q = local(x, p[j * 3 + 1] + (p[j * 3 + 4] - p[j * 3 + 1]) * t, z), y1 = q[1] - 0.36, y = (c.ground?.(x, z) ?? y0) - s.y; if (y1 - y > 1.1 && roomAt(c, x, z) && !R?.nearest(x, z, 2.2, (e) => R.ekind[e] !== RailClass.Ferry && !R.under[e], 0)) posts.push([q[0], q[2], y, y1]); } run -= l; }
          const m = p.length / 3, box: Clearing[] = []; for (let j = 0; j + 2 < m; j++) { const ax = p[j * 3], az = p[j * 3 + 2], bx = p[j * 3 + 3], bz = p[j * 3 + 5], l = Math.hypot(bx - ax, bz - az); if (l > 0.3 && p[j * 3 + 1] < y0 + 6) box.push({ x: ax, z: az, h: headingOf(bx - ax, bz - az), r0: -STAIRS / 2 - 0.9, r1: STAIRS / 2 + 0.4, f0: -1.2, f1: l + 0.6 }); }
          return { ...base, k: 0.42, clear: box, key: `climb:${s.id}:${i}:${p[0].toFixed(1)}:${p[2].toFixed(1)}:${s.x.toFixed(1)}:${posts.length}`, kind: { kind: 'climb', o: { pts: v, gate, width: STAIRS, narrow: NARROW, posts } } };
        }), open = climbs.flatMap((q) => { const o = (q.kind as Extract<StopKind, { kind: 'climb' }>).o; return o.pts.length - o.gate > 3 ? [] : [o.pts[o.pts.length - 2][0]]; });
        return [...climbs, { ...base, k: tram ? 0.55 : 0.42, clear, key: `platform:${s.id}:${s.x.toFixed(1)}:${s.z.toFixed(1)}:${track?.id ?? ''}:${!!c.nets}:${open.map((x) => x.toFixed(1))}`, kind: { kind: 'platform', o: { edge: e ?? undefined, length, width, drop: tram ? Math.max(0.1, Math.min(0.35, up)) : high ? 0.5 : Math.max(0.35, Math.min(2.4, up)), canopy: tram || width < 2.6 ? 0 : length * 0.5, tram, gap, open, ...(high ? { legs: up } : {}) } } }];
      }
    }
  }
  /** a computed vehicle path that really passes this stop */
  private track(s: TransitStop): { id: string; line: Polyline3; s: number } | null {
    if (s.mode === 'bus' || s.mode === 'trolleybus' || s.mode === 'taxi' || s.mode === 'ferry') return null; const i = this.index.get(s); if (i === undefined) return null;
    for (const id of s.lines) for (const p of this.lines.get(id)?.patterns ?? []) { if (!p.shape || p.shape.length < 6) continue; const k = p.stops.indexOf(i); if (k < 0) continue; let line = this.polys.get(p.shape); if (!line) this.polys.set(p.shape, (line = new Polyline3(p.shape))); const q = line.at(p.dist[k]); if (Math.hypot(q.x - s.x, q.z - s.z) < 4.5) return { id: `${id}/${p.id}`, line, s: p.dist[k] }; }
    return null;
  }
  /** platform edge in build space (see stopgen): along the computed path, else along the mapped track, else null */
  private edge(s: TransitStop, t: { line: Polyline3; s: number } | null, L: number, half: number): Edge | null {
    const fx = Math.sin(s.heading), fz = -Math.cos(s.heading), rx = Math.cos(s.heading), rz = Math.sin(s.heading), out: Edge = [], step = 3, n = Math.ceil(L / 2 / step), local = (x: number, z: number, y: number): Edge[number] => { const dx = x - s.x, dz = z - s.z; return [-(dx * rx + dz * rz), dx * fx + dz * fz, Math.max(-4, Math.min(4, y))]; };
    if (t) { const q = t.line.smoothAt(t.s, 5), sd = Math.sign((s.x - q.x) * Math.cos(q.heading) + (s.z - q.z) * Math.sin(q.heading)) || 1; for (let i = -n; i <= n; i++) { const p = t.line.smoothAt(t.s + (i * L) / 2 / n, 5); out.push(local(p.x + Math.cos(p.heading) * half * sd, p.z + Math.sin(p.heading) * half * sd, p.y - q.y)); } }
    else {
      const R = this.c.nets?.rail; if (!R) return s.mode === 'tram' ? this.level(s, L) : null; const ok = (e: number) => R.ekind[e] !== RailClass.Ferry && !R.under[e], o = R.nearest(s.x, s.z, half + 2.5, ok, 0); if (!o) return s.mode === 'tram' ? this.level(s, L) : null;
      const run = (h: number) => { const p: V3[] = [[o.x, o.y, o.z]]; let [x, y, z] = p[0]; for (let i = 0; i < n; i++) { const q = R.nearest(x + Math.sin(h) * step, z - Math.cos(h) * step, 1.6, ok, 0), nx = q?.x ?? x + Math.sin(h) * step, nz = q?.z ?? z - Math.cos(h) * step; h = headingOf(nx - x, nz - z); x = nx; y = q?.y ?? y; z = nz; p.push([x, y, z]); } return p; };
      const a = run(s.heading + Math.PI / 2), b = run(s.heading - Math.PI / 2), c = [...a.slice(1).reverse(), ...b]; // along the passenger's right first, so the passenger is on a known side
      c.forEach(([x, y, z], i) => { const u = c[Math.max(0, i - 1)], v = c[Math.min(c.length - 1, i + 1)], h = headingOf(v[0] - u[0], v[2] - u[2]), sd = Math.sign((s.x - o.x) * Math.cos(h) + (s.z - o.z) * Math.sin(h)) || 1; out.push(local(x + Math.cos(h) * half * sd, z + Math.sin(h) * half * sd, y - o.y)); });
    }
    if (out[0][0] < out[out.length - 1][0]) out.reverse(); // stopgen wants +x first
    for (let i = 1; i < out.length; i++) if (out[i][0] > out[i - 1][0] - 0.3) return null; // a hairpin or a jump between tracks
    return out;
  }

  /** straight edge that follows the terrain */
  private level(s: TransitStop, L: number): Edge | null {
    const g = this.c.ground; if (!g) return null; const y0 = g(s.x, s.z), n = Math.ceil(L / 3); return Array.from({ length: n + 1 }, (_, i) => { const x = L / 2 - (L * i) / n; return [x, 0.82, Math.max(-4, Math.min(4, g(s.x - Math.cos(s.heading) * x, s.z - Math.sin(s.heading) * x) - y0))]; });
  }

  // --- drawing -------------------------------------------------------------------------------
  private init() {
    if (this.mats) return; this.signs = new SignPool(device.lean ? LAYERS / 2 : LAYERS); /* half a megabyte each, twice */ const glass = extend(new THREE.MeshStandardMaterial({ color: 0xb9d2d0, roughness: 0.06, metalness: 0.25, transparent: true, opacity: 0.24, depthWrite: false }), { key: 'stop-glass', cutaway: true }); glass.name = 'stop-glass';
    this.mats = { solid: propMaterial(F_NEAR, 'stop-near', true, this.cam), pit: propMaterial(F_NEAR, 'stop-pit', true, this.cam), glass, signs: signMaterial(this.signs.texture), lid: new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }) };
    this.mid = propMaterial(F_MID, 'stop-mid', true, this.cam); this.depth = [propDepth(F_NEAR, this.cam), propDepth(F_MID, this.cam)];
  }
  private model(s: Spot, mid: boolean): Model | null {
    const id = s.key + (mid ? ':m' : ':n'), m = this.models.get(id); if (m !== undefined) return m; this.models.set(id, null);
    void requestModel({ t: 'stop', mid, style: this.look, colors: this.colors, ...s.kind }).then((g) => { this.models.set(id, build(g)); this.dirty = true; }).catch((e: unknown) => console.warn('stop model', s.key, e)); return null;
  }
  private refresh(scale: number) {
    this.init(); const cam = this.last, want = new Map<string, { m: Model; role: Role; geo: THREE.BufferGeometry; mid: boolean; list: { s: Spot; layer: number }[] }>(), lights: number[] = [], pits: Spot[] = [], used = new Set<string>(); let lampKey = '';
    const all = this.spots.map((s) => ({ s, d: (Math.hypot(s.x - cam.x, s.y - cam.y, s.z - cam.z) * s.k) / scale })).filter((q) => q.d < FAR).sort((a, b) => a.d - b.d); this.signs!.begin();
    const add = (s: Spot, m: Model, mid: boolean, roles: Role[], layer: number) => { for (const [role, geo] of m.parts) { if (!roles.includes(role) || (role === 'lid' && cut)) continue; const id = `${s.key}:${mid ? 'm' : 'n'}:${role}`; let w = want.get(id); if (!w) want.set(id, (w = { m, role, geo, mid, list: [] })); w.list.push({ s, layer }); } };
    for (const { s, d } of all) {
      const near = d < NEAR ? this.model(s, false) : null, needMid = d > NEAR * (1 - BAND) || !near, mid = needMid ? this.model(s, true) : null, main = near ?? mid; if (!main) continue; if (near) used.add(s.key + ':n'); if (needMid) used.add(s.key + ':m');
      const layer = d < SIGNS ? this.signs!.layer(s.sign, () => this.info(s.stop)) : -1; add(s, main, main === mid, layer < 0 ? ['glass'] : ['glass', 'signs'], layer); if (near) add(s, near, false, ['solid', 'pit', 'lid'], 0); if (mid && (d > NEAR * (1 - BAND) || !near)) add(s, mid, true, ['solid'], 0);
      if (s.hole && near) pits.push(s);
      if (main.lights.length) { lampKey += `${s.x.toFixed(1)},${s.z.toFixed(1)},${main.lights.length};`; const c = Math.cos(s.h), n = Math.sin(s.h); for (let i = 0; i < main.lights.length; i += 5) { const x = -main.lights[i], z = -main.lights[i + 2]; lights.push(s.x + x * c - z * n, s.y + main.lights[i + 1], s.z + x * n + z * c, 0, main.lights[i + 3] > 3.1 ? main.lights[i + 3] : -5 /* light strips under a roof have no halo: hide it in the ground */, 0, main.lights[i + 4], 0.3, WHITE_LIGHT[0] * 0.8, WHITE_LIGHT[1] * 0.8, WHITE_LIGHT[2] * 0.8, 0, 0); } }
    }
    const M = new THREE.Matrix4();
    for (const [id, w] of want) {
      const s = this.slot(id, w.geo, w.role, w.mid, w.list.length); w.list.forEach(({ s: p, layer }, i) => { M.makeRotationY(-p.h).setPosition(p.x, p.y, p.z); s.mesh.setMatrixAt(i, M); s.fx.setXYZW(i, w.role === 'signs' || w.role === 'glass' ? 0 : fadeFactor(w.mid, all, p), layer, 0, 0); });
      s.mesh.count = w.list.length; s.mesh.visible = true; s.mesh.instanceMatrix.needsUpdate = true; s.fx.needsUpdate = true; s.mesh.computeBoundingSphere();
    }
    for (const [id, s] of this.slots) if (!want.has(id)) { s.mesh.visible = false; const k = id.slice(0, id.lastIndexOf(':')); if (!used.has(k) && !this.models.get(k)) { this.drop(s); this.slots.delete(id); } }
    if (this.models.size > 60) for (const [k, m] of this.models) if (m && !used.has(k)) { for (const [r, g] of m.parts) { const id = `${k}:${r}`, s = this.slots.get(id); if (s) { this.drop(s); this.slots.delete(id); } g.dispose(); } this.models.delete(k); }
    const cuts = [...extra.list.map((q) => ({ q, d: Math.hypot(q.x - cam.x, q.z - cam.z) })), ...pits.map((p) => ({ q: p.hole!, d: Math.hypot(p.x - cam.x, p.z - cam.z) }))].sort((a, b) => a.d - b.d); holes.forEach((h, i) => { const q = cuts[i]?.q; if (q) { h.set(q.x, q.z, Math.cos(q.h), Math.sin(q.h)); holeSize[i].set(q.r0, q.r1, q.f0, q.f1); } else h.set(1e9, 1e9, 1, 0); });
    if (lampKey !== this.lampKey) { this.lampKey = lampKey; if (this.lamps) { this.object.remove(this.lamps); this.lamps.geometry.dispose(); } this.lamps = lights.length ? lampLights(new Float32Array(lights)) : null; if (this.lamps) this.object.add(this.lamps); }
    this.cam.value.set(cam.x, cam.y, cam.z, scale); if (lights.length % LAMP_STRIDE) console.warn('stop lights: wrong stride');
  }
  private slot(id: string, geo: THREE.BufferGeometry, role: Role, mid: boolean, need: number): Slot {
    let s = this.slots.get(id); if (s && s.cap >= need) return s; if (s) this.drop(s); const cap = Math.max(need, need > 1 ? 8 : 1), g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(geo.attributes)) g.setAttribute(k, a); g.setIndex(geo.index); g.boundingSphere = geo.boundingSphere;
    const fx = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); g.setAttribute('iFx', fx); const mesh = new THREE.InstancedMesh(g, role === 'solid' && mid ? this.mid! : this.mats![role], cap); mesh.name = `stop:${id}`;
    if (role === 'solid') { mesh.castShadow = true; mesh.customDepthMaterial = this.depth![mid ? 1 : 0]; } mesh.receiveShadow = role !== 'glass' && role !== 'lid'; mesh.renderOrder = role === 'glass' ? 2 : role === 'lid' ? -29 : role === 'pit' && !cut ? -30 : 0;
    this.object.add(mesh); s = { mesh, fx, cap }; this.slots.set(id, s); return s;
  }
  private drop(s: Slot) { this.object.remove(s.mesh); s.mesh.dispose(); freeShared(s.mesh.geometry, ['iFx']); }

  private info(s: TransitStop): SignInfo {
    const st = this.style, i = this.index.get(s) ?? -1, seen = new Set<string>(), latin = /^[\p{Script=Latin}\p{N}\p{P}\p{S}\s]*$/u, lines: SignInfo['lines'] = [];
    for (const id of s.lines) { const l = this.lines.get(id); if (!l) continue; const ref = (l.ref || l.name || '').trim(); if (!ref || seen.has(ref)) continue; seen.add(ref); const p = l.patterns.find((q) => q.stops.includes(i) && q.stops[q.stops.length - 1] !== i) ?? l.patterns[0]; lines.push({ ref, color: l.color || '#1f4e9e', ink: l.textColor || '#ffffff', to: p && p.headsign !== s.name ? p.headsign : '' }); }
    lines.sort((a, b) => a.ref.localeCompare(b.ref, 'en', { numeric: true })); const word = s.mode === 'taxi' ? st.taxiWord : s.underground || s.mode === 'metro' ? st.metroWord : st.stopWord, en = s.names?.en, mode = s.underground && s.mode !== 'tram' ? 'metro' : s.mode;
    return { mode, name: s.name || word, latin: en && !latin.test(s.name) && en !== s.name ? en : undefined, word, lines, main: this.colors.main };
  }
  dispose() {
    for (const s of this.slots.values()) this.drop(s); this.slots.clear(); for (const m of this.models.values()) m?.parts.forEach((p) => p[1].dispose()); this.models.clear(); if (this.lamps) { this.lamps.geometry.dispose(); this.object.remove(this.lamps); this.lamps = null; }
    this.signs?.dispose(); if (this.mats) for (const m of [...Object.values(this.mats), this.mid!, ...this.depth!]) m.dispose(); this.mats = null; holes.forEach((h) => h.set(1e9, 1e9, 1, 0)); this.lampKey = ''; this.last.x = 1e9; clearings.list = []; clearings.version++;
  }
}
/** range factor for the shader fade; a level that stands in for the other one while that is still loading must not fade */
function fadeFactor(mid: boolean, all: { s: Spot; d: number }[], p: Spot): number { const d = all.find((q) => q.s === p)!.d; return mid && d < NEAR * (1 - BAND) ? (p.k * NEAR * 1.05) / Math.max(1, d) : p.k; }

function build(g: StopGeo): Model {
  const parts: Model['parts'] = [['solid', toGeometry(g.solid)]]; if (g.glass) parts.push(['glass', toGeometry(g.glass)]);
  if (g.signs.index.length) { const s = toGeometry(g.signs); s.setAttribute('aSuv', new THREE.BufferAttribute(signUv(g.signs), 2)); s.deleteAttribute('uv'); s.deleteAttribute('color'); parts.push(['signs', s]); }
  if (g.pit) parts.push(['pit', toGeometry(g.pit)]);
  if (g.lid) { const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(new Float32Array(g.lid.flat()), 3)); b.setIndex([0, 1, 2, 0, 2, 3]); b.computeBoundingSphere(); parts.push(['lid', b]); }
  return { parts, lights: g.lights };
}
