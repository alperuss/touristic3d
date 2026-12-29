/**
 * Life on and over the water in one object: boats on lanes made from the water and the ferry lines of the loaded blocks,
 * boats at the quays, gulls on the coast and behind the ferry, pigeons on squares, hot-air balloons where they are at home.
 *
 *   const marine = new MarineLife({ frame, quality, seed: 7, country: 'TR' }); scene.add(marine.object);
 *   marine.add(block); marine.remove(block.key);          // BlockHooks of the World
 *   marine.setGulls(stern);                               // every frame while the traveller sails (live world position), null = no ferry
 *   marine.update(frameInfo);                             // dt may be scaled with the playback speed
 */
import * as THREE from 'three';
import { GRID, Mat, type BlockData, type CellData, type Quality } from '../../contracts';
import { Polyline3, clamp, hash2 } from '../../core/math';
import type { Frame } from '../../geo/frame';
import type { FrameInfo, WorldPart } from '../layer';
import { Boats, type BoatKind, type BoatLoop, type MooredBoat } from './boats';
import { Birds } from './gulls';
import { marineInput } from './marine-input';
import { planMarine, type Berth, type Lane, type LaneClass, type MarineInput, type MarinePlan } from './marine-loops';
import { Balloons } from './sky';

export interface MarineOptions { frame: Frame; quality: Quality; seed?: number; country?: string }
type Mix = Partial<Record<BoatKind, number>>;

const BUDGET: Record<Quality, { boats: number; density: number; gulls: number; pigeons: number; balloons: number }> = {
  low: { boats: 24, density: 0.5, gulls: 26, pigeons: 16, balloons: 8 }, medium: { boats: 44, density: 0.75, gulls: 44, pigeons: 26, balloons: 13 }, high: { boats: 72, density: 1, gulls: 60, pigeons: 36, balloons: 18 }, ultra: { boats: 110, density: 1.25, gulls: 80, pigeons: 48, balloons: 22 },
};
/** mast or roof above the water with a little to spare, half breadth */
const TALL: Record<BoatKind, number> = { fishing: 5.4, shuttle: 6.8, yacht: 5.5, sail: 15.6, tour: 2.6, longboat: 2.5, lateen: 11.6, row: 1.7, cargo: 32 }, HALF: Record<BoatKind, number> = { fishing: 1.55, shuttle: 2.5, yacht: 2.15, sail: 1.7, tour: 2.1, longboat: 1, lateen: 1.5, row: 0.75, cargo: 9.5 };
const LONG = new Set(['TH', 'VN', 'LA', 'KH', 'MM', 'ID', 'MY', 'PH', 'BD', 'IN', 'LK']), LATEEN = new Set(['EG', 'SD', 'OM', 'AE', 'QA', 'KW', 'BH', 'YE', 'SA', 'IQ', 'IR', 'KE', 'TZ', 'MZ', 'MG', 'SO', 'DJ', 'ER', 'PK', 'MV']);
/** lon, lat, height of the launch area radius in m: places whose mornings are known for balloons */
const BALLOONS: readonly [number, number, number][] = [[34.829, 38.65, 1500], [94.865, 21.17, 1600], [32.605, 25.735, 1300], [-98.844, 19.69, 1200], [102.448, 18.922, 900], [-106.597, 35.196, 1400], [35.02, -1.49, 1600], [7.147, 46.475, 900], [133.9, -23.75, 1200]];
const FERRY = -1, HOME_R = 380;

function mixOf(cls: LaneClass, country: string, wide: number, inner: boolean): Mix {
  let m: Mix = cls === 'pond' ? { row: 1 } : cls === 'canal' ? (wide < 8.4 ? { row: 1 } : { tour: 3, row: 1.3 }) : cls === 'river' ? { tour: 3.4, shuttle: 0.8, yacht: 0.7, row: 0.3, fishing: 0.3 } : inner ? { sail: 3.2, yacht: 1.6, shuttle: 0.9, fishing: 0.8 } : { fishing: 2.6, yacht: 1.2, sail: 1.6, shuttle: 1, tour: 0.5 };
  if (cls !== 'pond' && LONG.has(country)) m = cls === 'canal' ? { longboat: 4, row: 0.6 } : { ...m, longboat: 4, sail: (m.sail ?? 0) * 0.25 }; if (LATEEN.has(country) && (cls === 'river' || cls === 'sea')) m = { ...m, lateen: 4, sail: 0.3 };
  return m;
}
const fit = (m: Mix, l: Lane): Mix => Object.fromEntries(Object.entries(m).filter(([k, w]) => w > 0 && TALL[k as BoatKind] < l.clear && (l.cls !== 'canal' || HALF[k as BoatKind] < l.wide * 0.27)));

// one worker for all planning; a page without module workers plans on the main thread
let worker: Worker | null | undefined; const waiting = new Map<string, (p: MarinePlan | null) => void>();
function plan(i: MarineInput): Promise<MarinePlan | null> {
  const direct = () => { try { return planMarine(i); } catch (e) { console.warn('marine', i.key, e); return null; } };
  if (worker === undefined) try { worker = new Worker(new URL('./marine.worker.ts', import.meta.url), { type: 'module' }); worker.onmessage = (e: MessageEvent<MarinePlan & { error?: string }>) => { const k = String(e.data.key), f = waiting.get(k); waiting.delete(k); if (e.data.error) console.warn('marine', k, e.data.error); f?.(e.data.error ? null : e.data); }; worker.onerror = (e) => { console.warn('marine worker', e.message); worker = null; for (const f of waiting.values()) f(null); waiting.clear(); }; } catch { worker = null; }
  if (!worker) return Promise.resolve(direct()); const w = worker; return new Promise((done) => { waiting.get(String(i.key))?.(null); waiting.set(String(i.key), done); w.postMessage(i); });
}

interface Ground { cells: CellData[]; squares: number[] /* x,z,area */; x0: number; z0: number; x1: number; z1: number }

export class MarineLife implements WorldPart {
  readonly object = new THREE.Group(); boats: Boats;
  private frame: Frame; private q: Quality; private seed: number; private country: string; private plans = new Map<number, MarinePlan>(); private ground = new Map<number, Ground>(); private jobs = new Map<number, number>(); private jobSeq = 0;
  private gulls: Birds | null = null; private pigeons: Birds | null = null; private balloons: Balloons | null = null; private site: { x: number; z: number; r: number } | null = null; private clock = 0; private scan = 0; private dead = false;
  private stern = new THREE.Vector3(); private last = new THREE.Vector3(); private sailing = false; private heading = 0; private ferryDirty = false; private people = [{ x: 0, z: 0 }]; private y = 0;

  constructor(o: MarineOptions) {
    this.frame = o.frame; this.q = o.quality; this.seed = o.seed ?? 7; this.country = o.country ?? o.frame.a.country; this.object.name = 'marine life'; this.boats = this.makeBoats();
    for (const [lon, lat, r] of BALLOONS) { const x = this.frame.x(lon), z = this.frame.z(lat); if (Math.hypot(x, z) < 26000) this.site = { x, z, r }; }
  }
  private makeBoats() { const b = new Boats({ country: this.country, seed: this.seed, max: BUDGET[this.q].boats }); this.object.add(b.object); return b; }

  add(b: BlockData) {
    if (this.dead || this.ground.has(b.key)) return; const g: Ground = { cells: b.cells, squares: squaresOf(b.cells), x0: 1e9, z0: 1e9, x1: -1e9, z1: -1e9 }; for (const c of b.cells) { g.x0 = Math.min(g.x0, c.cx - c.w / 2); g.x1 = Math.max(g.x1, c.cx + c.w / 2); g.z0 = Math.min(g.z0, c.cz - c.d / 2); g.z1 = Math.max(g.z1, c.cz + c.d / 2); } this.ground.set(b.key, g); this.scan = 0;
    const i = marineInput(b); if (!i) return; const job = ++this.jobSeq; this.jobs.set(b.key, job);
    void plan(i).then((p) => { if (!p || this.dead || this.jobs.get(b.key) !== job) return; this.plans.set(b.key, p); this.launch(p); this.ferryDirty = true; this.scan = 0; });
  }
  remove(key: number) { this.ground.delete(key); this.jobs.delete(key); if (this.plans.delete(key)) { this.boats.drop(key); this.ferryDirty = true; } this.scan = 0; }
  /** live position of the stern (or any point) of the ferry the traveller is on; null when there is none */
  setGulls(target: THREE.Vector3 | null) { if (target) this.stern.copy(target); if (!!target !== this.sailing) { this.sailing = !!target; if (target) { this.last.copy(target); this.gulls?.gather(target); } } }
  /** share of birds in the air, 0..1, for the sound; 0 when there are none near */
  get calling() { return this.gulls?.object.visible ? this.gulls.airborne : 0; }

  // --- boats ---------------------------------------------------------------------------
  private launch(p: MarinePlan) {
    const D = BUDGET[this.q].density, loops: BoatLoop[] = [], moored: MooredBoat[] = [], every: Record<LaneClass, number> = { sea: 620, river: 330, canal: 330, pond: 420 }, cap: Record<LaneClass, number> = { sea: 6, river: 5, canal: 2, pond: 3 }; let left = Math.round(16 * D);
    // long lanes first; the order does not depend on what else is loaded
    const lanes = p.lanes.map((l) => ({ l, line: new Polyline3(l.pts) })).sort((a, b) => b.line.length - a.line.length);
    for (const { l, line } of lanes) {
      if (left <= 0) break; const inner = l.cls === 'sea' && l.room > 60, mix = fit(mixOf(l.cls, this.country, l.wide, inner), l); if (!Object.keys(mix).length) continue; const count = Math.min(left, clamp(Math.floor(line.length / every[l.cls] * D + hash2(Math.round(l.pts[0]), Math.round(l.pts[2]))), l.cls === 'canal' && line.length < 300 ? 0 : 1, cap[l.cls])); if (!count) continue; left -= count;
      loops.push({ path: line, water: l.cls === 'pond' || l.cls === 'canal' ? 'canal' : l.cls, count, mix, room: l.room, speed: l.cls === 'pond' ? 0.7 : l.cls === 'canal' ? (l.wide < 8.4 ? 0.9 : 1.7) : l.cls === 'river' ? (LONG.has(this.country) ? 3.2 : 2.6) : inner ? 3.1 : 3.4 });
    }
    p.berths.slice(0, Math.round((p.berths[0]?.cls === 'pond' ? 5 : 14) * D)).forEach((b) => { const kind = this.moor(b), o = HALF[kind]; moored.push({ x: b.x + b.nx * o, y: b.y, z: b.z + b.nz * o, heading: b.heading, kind }); });
    // now and then a ship waits in the roads
    for (let i = 0; i < p.anchor.length; i += 4) if (hash2(p.key, 77) < 0.4) moored.push({ x: p.anchor[i], y: p.anchor[i + 1], z: p.anchor[i + 2], heading: 0.7 + hash2(p.key, 5) * 0.4, kind: 'cargo' });
    this.boats.set(p.key, loops, moored);
  }
  private moor(b: Berth): BoatKind {
    const h = hash2(Math.round(b.x * 7), Math.round(b.z * 7)), pick = (l: BoatKind[]) => l[Math.floor(h * l.length)]; if (b.cls === 'pond') return 'row'; if (b.cls === 'canal') return LONG.has(this.country) ? pick(['longboat', 'row']) : 'row';
    if (LONG.has(this.country)) return pick(['longboat', 'longboat', 'fishing', 'row']); if (LATEEN.has(this.country)) return pick(['lateen', 'lateen', 'fishing', 'row']); return b.cls === 'river' ? pick(['yacht', 'fishing', 'row', 'fishing']) : pick(['fishing', 'yacht', 'fishing', 'sail', 'row', 'fishing']);
  }
  /** ferry lines go on from block to block: the pieces are joined and small ferries shuttle along each line, one lane per direction */
  private weld() {
    this.ferryDirty = false; const P: Float32Array[] = []; for (const k of [...this.plans.keys()].sort((a, b) => a - b)) P.push(...this.plans.get(k)!.ferry); const ends: { x: number; z: number; i: number; tail: boolean }[] = []; P.forEach((p, i) => ends.push({ x: p[0], z: p[2], i, tail: false }, { x: p[p.length - 3], z: p[p.length - 1], i, tail: true }));
    const mate = (i: number, tail: boolean) => { const e = ends[i * 2 + (tail ? 1 : 0)], l = ends.filter((q) => q !== e && Math.hypot(q.x - e.x, q.z - e.z) < 2.5); return l.length === 1 ? l[0] : null; }, used = new Set<number>(), lines: number[][] = [];
    for (let i = 0; i < P.length; i++) { if (used.has(i)) continue; let at = { i, tail: false }; for (let k = 0; k < P.length; k++) { const m = mate(at.i, at.tail); if (!m || m.i === i || used.has(m.i)) break; at = { i: m.i, tail: !m.tail }; } // walk back to one end, then along
      const out: number[] = []; let cur: { i: number; tail: boolean } | null = { i: at.i, tail: at.tail }; while (cur && !used.has(cur.i)) { used.add(cur.i); const p = P[cur.i], n = p.length / 3; for (let k = 0; k < n; k++) { const q = (cur.tail ? n - 1 - k : k) * 3; out.push(p[q], p[q + 1], p[q + 2]); } const m: { i: number; tail: boolean } | null = mate(cur.i, !cur.tail); cur = m ? { i: m.i, tail: m.tail } : null; } lines.push(out); }
    const loops: BoatLoop[] = [], kept: number[][] = []; let left = Math.round(12 * BUDGET[this.q].density); lines.sort((a, b) => b.length - a.length);
    for (const l of lines) { if (left <= 0) break; const p = new Polyline3(l); if (p.length < 420) continue; const m = [0.25, 0.5, 0.75].map((t) => p.at(p.length * t)); if (kept.some((k) => m.every((q) => { for (let i = 0; i < k.length; i += 3) if (Math.hypot(k[i] - q.x, k[i + 2] - q.z) < 22) return true; return false; }))) continue; kept.push(l); const n = Math.min(left, clamp(Math.round(p.length / 1300), 1, 3)); left -= n; loops.push({ path: new Polyline3(twoWay(p)), water: 'sea', count: n, mix: { shuttle: 1 }, speed: 4.4, room: 9 }); }
    this.boats.set(FERRY, loops, [], true);
  }

  // --- birds ---------------------------------------------------------------------------
  /** height of the ground (pavement) or, off the shore, of the water */
  private find(x: number, z: number): number | null { for (const g of this.ground.values()) { if (x < g.x0 || z < g.z0 || x >= g.x1 || z >= g.z1) continue; for (const c of g.cells) { const u = (x - c.cx) / c.w + 0.5, v = (z - c.cz) / c.d + 0.5; if (u < 0 || v < 0 || u >= 1 || v >= 1) continue; const a = u * GRID, b = v * GRID, i = Math.floor(a), j = Math.floor(b), s = a - i, t = b - j, k = j * (GRID + 1) + i, h = c.height; return (s > t ? h[k] + (h[k + 1] - h[k]) * s + (h[k + GRID + 2] - h[k + 1]) * t : h[k] + (h[k + GRID + 1] - h[k]) * t + (h[k + GRID + 2] - h[k + GRID + 1]) * s) + 0.14; } } return null; }
  private groundY = (x: number, z: number) => this.find(x, z) ?? this.y; // outside the loaded blocks: as high as where the traveller is
  private birds(f: FrameInfo) {
    const F = f.focus; this.y = this.find(F.x, F.z) ?? this.y; let bx = 0, by = 0, bz = 0, best = HOME_R; for (const p of this.plans.values()) for (let i = 0; i < p.coast.length; i += 3) { const d = Math.hypot(p.coast[i] - F.x, p.coast[i + 2] - F.z); if (d < best) { best = d; bx = p.coast[i]; by = p.coast[i + 1]; bz = p.coast[i + 2]; } }
    const coast = best < HOME_R; if (coast && !this.gulls) { this.gulls = new Birds({ kind: 'gull', count: BUDGET[this.q].gulls, seed: this.seed, centre: [bx, by, bz], radius: 70, sitting: 0.12 }); this.object.add(this.gulls.object); }
    if (this.gulls) { const c = this.gulls.centre, away = Math.hypot(c.x - F.x, c.z - F.z); if (coast && !this.sailing && away > HOME_R + 80) this.gulls.settle(bx, by, bz); else if (coast && this.sailing) c.set(bx, by, bz); this.gulls.object.visible = this.sailing || (away < HOME_R + 300 || coast); if (this.sailing) this.gulls.gather(this.stern, 400); }
    let px = 0, pz = 0, score = 0; for (const g of this.ground.values()) for (let i = 0; i < g.squares.length; i += 3) { const d = Math.hypot(g.squares[i] - F.x, g.squares[i + 1] - F.z), s = d < 260 ? g.squares[i + 2] / (60 + d) : 0; if (s > score) { score = s; px = g.squares[i]; pz = g.squares[i + 1]; } }
    if (score && !this.pigeons) { this.pigeons = new Birds({ kind: 'pigeon', count: BUDGET[this.q].pigeons, seed: this.seed + 1, centre: [px, this.groundY(px, pz), pz], radius: 20, ground: this.groundY, sitting: 0.9 }); this.object.add(this.pigeons.object); }
    if (this.pigeons) { const c = this.pigeons.centre, away = Math.hypot(c.x - F.x, c.z - F.z); if (score && away > 270) this.pigeons.settle(px, this.groundY(px, pz), pz); this.pigeons.object.visible = away < 320 || score > 0; }
  }

  update(f: FrameInfo) {
    if (f.quality !== this.q) { this.q = f.quality; this.boats.dispose(); this.boats = this.makeBoats(); for (const p of this.plans.values()) this.launch(p); this.ferryDirty = true; for (const b of [this.gulls, this.pigeons, this.balloons]) b?.dispose(); this.gulls = this.pigeons = this.balloons = null; this.scan = 0; }
    const dt = Math.min(f.dt, 3); this.clock += dt; this.object.visible = !f.underground; if (this.ferryDirty) this.weld(); if (f.underground) return;
    if ((this.scan -= f.dt) <= 0) { this.scan = 1.2; this.birds(f); }
    if (this.sailing) { const dx = this.stern.x - this.last.x, dz = this.stern.z - this.last.z; if (dx * dx + dz * dz > 0.5) { if (Math.hypot(dx, dz) < 400) this.heading = Math.atan2(dx, -dz); this.last.copy(this.stern); } }
    const t = { dt, time: this.clock, camera: f.camera }; this.boats.avoid = this.sailing ? { x: this.stern.x + Math.sin(this.heading) * 24, z: this.stern.z - Math.cos(this.heading) * 24, r: 42 } : null; this.boats.update(t);
    if (this.gulls?.object.visible) { this.gulls.follow(this.sailing ? this.stern : null, this.heading); this.gulls.update(t); }
    if (this.pigeons?.object.visible) { const p = this.people[0]; p.x = f.focus.x; p.z = f.focus.z; this.pigeons.update(t, f.mode === 'bird' || f.mode === 'free' ? [] : this.people); }
    if (this.site) { const s = this.site, on = f.hour > 5 && f.hour < 11.5 && Math.hypot(f.camera.position.x - s.x, f.camera.position.z - s.z) < 9000; if (on && !this.balloons && this.find(f.focus.x, f.focus.z) !== null) { this.balloons = new Balloons({ centre: [s.x, this.find(f.focus.x, f.focus.z)!, s.z], radius: s.r, count: BUDGET[this.q].balloons, seed: this.seed, ground: this.groundY }); this.object.add(this.balloons.object); } if (this.balloons) { this.balloons.object.visible = on; if (on) this.balloons.update(t); } }
  }
  get counts() { return { boats: this.boats.boats.length, plans: this.plans.size, lanes: [...this.plans.values()].reduce((a, p) => a + p.lanes.length, 0), gulls: !!this.gulls?.object.visible, pigeons: !!this.pigeons?.object.visible, balloons: !!this.balloons?.object.visible }; }
  dispose() { this.dead = true; this.boats.dispose(); for (const b of [this.gulls, this.pigeons, this.balloons]) b?.dispose(); this.plans.clear(); this.ground.clear(); this.jobs.clear(); this.object.removeFromParent(); }
}

/** out on one side and back on the other, both keeping right, with round turns */
function twoWay(p: Polyline3): number[] {
  const W = 9, out: number[] = [], n = Math.max(3, Math.round(p.length / 14)), o = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 }, side = (s: number, h: number, k: number) => { p.at(s, o); return [o.x + Math.cos(h) * W * k, o.y, o.z + Math.sin(h) * W * k]; }, head = (s: number) => { const a = p.at(Math.max(0, s - 14)), b = p.at(Math.min(p.length, s + 14)); return Math.atan2(b.x - a.x, -(b.z - a.z)); };
  for (let i = 0; i <= n; i++) out.push(...side(p.length * i / n, head(p.length * i / n), 1)); { const h = head(p.length); for (let k = 1; k < 6; k++) out.push(...side(p.length, h - k * Math.PI / 6, 1)); }
  for (let i = n; i >= 0; i--) out.push(...side(p.length * i / n, head(p.length * i / n), -1)); { const h = head(0) + Math.PI; for (let k = 1; k < 6; k++) out.push(...side(0, h - k * Math.PI / 6, 1)); } out.push(out[0], out[1], out[2]); return out;
}
/** middle of the larger paved squares: x, z, area */
function squaresOf(cells: CellData[]): number[] {
  const out: number[] = []; for (const c of cells) {
    const g = c.ground, S = 40, n = Math.ceil(Math.max(c.w, c.d) / S), a = new Float32Array(n * n * 3); if (!g.index.length) continue;
    for (let i = g.range[Mat.Plaza]; i + 2 < g.range[Mat.Plaza + 1]; i += 3) { const p = g.index[i] * 2, q = g.index[i + 1] * 2, r = g.index[i + 2] * 2, v = g.v, A = Math.abs((v[q] - v[p]) * (v[r + 1] - v[p + 1]) - (v[r] - v[p]) * (v[q + 1] - v[p + 1])) / 2, x = (v[p] + v[q] + v[r]) / 3, z = (v[p + 1] + v[q + 1] + v[r + 1]) / 3, k = (clamp(Math.floor((z + c.d / 2) / S), 0, n - 1) * n + clamp(Math.floor((x + c.w / 2) / S), 0, n - 1)) * 3; a[k] += x * A; a[k + 1] += z * A; a[k + 2] += A; }
    for (let k = 0; k < a.length; k += 3) if (a[k + 2] > 700) out.push(c.cx + a[k] / a[k + 2], c.cz + a[k + 1] / a[k + 2], a[k + 2]);
  }
  return out;
}
