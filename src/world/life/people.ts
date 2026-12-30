/** Ambient pedestrians on the pavement graph, and the fellow passengers who wait, board and get off with the traveller. */
import type * as THREE from 'three';
import { Walk, type NetBlock, type TransitStop } from '../../contracts';
import { angleDelta, clamp, damp, rng } from '../../core/math';
import { walkAt } from '../props/signals';
import { LifeGraph, type GEdge } from './graph';
import { ARM, Room } from './room';
import type { Squares } from './squares';

export interface CrowdSink { set(i: number, x: number, y: number, z: number, heading: number, speed: number, phase: number): void; count: number; commit(): void }
interface Ped { e: GEdge; f: boolean; s: number; off: number; v: number; x: number; y: number; z: number; h: number; ph: number; pause: number }
interface Extra { x: number; y: number; z: number; h: number; /** along the platform */ c: number; s: number; delay: number; ph: number; board: boolean }
const DENS: Record<number, number> = { [Walk.Pedestrian]: 1 / 11, [Walk.Sidewalk]: 1 / 42, [Walk.Footway]: 1 / 60, [Walk.Zebra]: 1 / 40, [Walk.Signal]: 1 / 40, [Walk.Steps]: 1 / 70, [Walk.Path]: 1 / 130, [Walk.Shared]: 1 / 80, [Walk.Bridge]: 1 / 25, [Walk.Unmarked]: 1 / 200, [Walk.Link]: 1 / 100, [Walk.Underpass]: 0 };
/** which way they turn at a node: a crossing is where people want to go, not a rare detour */
const TURN: Record<number, number> = { ...DENS, [Walk.Zebra]: 1 / 15, [Walk.Signal]: 1 / 13 };

export class People {
  private g = new LifeGraph(); private list: Ped[] = []; private r = rng(41); private extras: Extra[] = []; private room = new Room(); private spot = { x: 0, z: 0 }; private busy: (x: number, z: number) => number = () => 1;
  constructor(private sink: CrowdSink, private max: number, /** those who do not keep to the paths */ private squares?: Squares) {}
  addBlock(b: NetBlock) { this.g.add(b.key, b.walk, (i) => b.walk.len[i] > 1); }
  /** the same in pieces, for a block that arrives while somebody looks */ fill(b: NetBlock) { return this.g.fill(b.key, b.walk, (i) => b.walk.len[i] > 1); }
  removeBlock(key: number) { this.g.remove(key); this.list = this.list.filter((p) => p.e.block !== key); }
  /** 0..3 how busy a spot is (near sights, shops) */
  setBusy(f: (x: number, z: number) => number) { this.busy = f; }
  /** is something driving towards this crossing that could not stop any more? */ private coming: (x: number, z: number) => boolean = () => false;
  setTraffic(f: (x: number, z: number) => boolean) { this.coming = f; }
  /** people around a stop: some wait with the traveller and get on, some get off */
  setStop(stop: TransitStop | null, seed: number, arrivals: boolean, side: 1 | -1 = -1) {
    this.extras = []; if (!stop || Number.isNaN(stop.heading)) return; const r = rng(seed), n = 3 + Math.floor(r() * 4), h = stop.heading, c = Math.cos(h), s = Math.sin(h);
    for (let i = 0; i < n; i++) { const u = side * (i * 1.05 + 2.1 + r() * 0.4), b = stop.mode === 'tram' ? 0.15 + r() * 0.45 /* an island between two tracks is narrow */ : (arrivals ? 0.2 : 0.5) + r() * 0.9; /* in a queue behind him, on the side the vehicle comes from: the other side belongs to the camera */ this.extras.push({ x: stop.x + c * u - s * b, y: stop.y, z: stop.z + s * u + Math.cos(h) * b, h: h + (r() - 0.5) * 0.9, c, s, delay: arrivals ? 3 + i * 0.8 + r() * 0.4 /* after the traveller, or he is hidden behind them on the step */ : 0.4 + r() * 2.5 + i * 0.55, ph: r(), board: !arrivals }); }
  }
  /** where people may appear, with weights: more of them close to the traveller, near sights and in walking streets */
  private map: { l: GEdge[]; w: number[]; sum: number; x: number; z: number; R: number; n: number } | null = null;
  private streets(f: THREE.Vector3, R: number) {
    const m = this.map; if (m && m.n === this.g.edges.size && Math.abs(m.R - R) < 12 && Math.hypot(m.x - f.x, m.z - f.z) < 20) return m; const l = this.g.near(f.x, f.z, R); let sum = 0;
    const w = l.map((e) => { const d = DENS[e.kind] ?? 0; if (!d) return 0; const q = Math.max(0, Math.hypot(e.mx - f.x, e.mz - f.z) - e.len / 2) / 45, v = (d * e.len * this.busy(e.mx, e.mz)) / (1 + q * q); sum += v; return v; }); return (this.map = { l, w, sum, x: f.x, z: f.z, R, n: this.g.edges.size });
  }
  private spawn(f: THREE.Vector3, R: number, min: number): Ped | null {
    const { l, w, sum } = this.streets(f, R); if (!sum) return null; let q = this.r() * sum, k = 0; while (k < l.length - 1 && (q -= w[k]) > 0) k++; const e = l[k], s = this.r() * e.len, p = e.line.at(s); if (Math.hypot(p.x - f.x, p.z - f.z) < min) return null;
    const fwd = this.r() < 0.5, wide = e.kind === Walk.Pedestrian ? 2.6 : e.kind === Walk.Sidewalk ? 0.65 : 0.45, off = (this.r() * 2 - 1) * wide; return { e, f: fwd, s, off, v: 0.95 + this.r() * 0.6, x: p.x + Math.cos(p.heading) * off, y: p.y, z: p.z + Math.sin(p.heading) * off, h: fwd ? p.heading : p.heading + Math.PI, ph: this.r(), pause: this.r() < 0.06 ? 5 + this.r() * 25 : 0 };
  }
  /** who is on the carriageway, and where in a second: x, z each */ readonly crossing: number[] = [];
  /** people within a few steps of the traveller: x, y, z each */ private near: number[] = []; private at = { x: 0, z: 0 };
  private put(...q: Parameters<CrowdSink['set']>) { if (Math.abs(q[1] - this.at.x) < 9 && Math.abs(q[3] - this.at.z) < 9) this.near.push(q[1], q[2], q[3]); this.sink.set(...q); }
  /** true when somebody stands in the line of sight a -> b */
  hides(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const dx = b.x - a.x, dz = b.z - a.z, L2 = dx * dx + dz * dz || 1e-6, N = this.near; for (let i = 0; i < N.length; i += 3) { const u = ((N[i] - a.x) * dx + (N[i + 2] - a.z) * dz) / L2; if (u < 0 || u > 0.97) continue; const x = a.x + dx * u - N[i], z = a.z + dz * u - N[i + 2]; if (x * x + z * z < 0.11 && a.y + (b.y - a.y) * u < N[i + 1] + 1.85) return true; } return false;
  }
  update(dt: number, f: THREE.Vector3, o: { night: number; radius: number; avoid?: THREE.Vector3; /** where he looks, and the camera behind him */ facing?: number; eye?: THREE.Vector3 | null; door?: { x: number; z: number; since: number /* s since the doors opened, <0 not yet */ } | null; hide: boolean; time?: number /* clock of the traffic lights */ }) {
    this.near.length = this.crossing.length = 0; this.at.x = f.x; this.at.z = f.z; this.room.set(o.avoid, o.facing, o.eye); if (o.hide) { this.sink.count = 0; this.sink.commit(); return; } dt = Math.min(dt, 0.3); let n = 0; const all = Math.round(this.max * (1 - 0.35 * o.night)), want = all - (this.squares?.update(dt, f.x, f.z, o.radius, Math.round(all * 0.42), this.busy(f.x, f.z), this.room, (x, y, z, h, v, ph) => this.put(n++, x, y, z, h, v, ph)) ?? 0), fill = this.list.length < want * 0.5;
    for (let k = 0; k < (fill ? 80 : 5) && this.list.length < want; k++) { const p = this.spawn(f, o.radius, fill ? 4 : o.radius * 0.45); if (p) this.list.push(p); }
    const keep: Ped[] = [];
    for (const p of this.list) {
      if (Math.hypot(p.x - f.x, p.z - f.z) > o.radius * 1.2) continue;
      if (p.pause > 0) { p.pause -= dt; this.room.push(p, p.ph); this.put(n++, p.x, p.y, p.z, p.h, 0, p.ph); keep.push(p); continue; }
      p.s += (p.f ? 1 : -1) * p.v * dt; let alive = true;
      while (p.s < 0 || p.s > p.e.len) {
        const node = p.f ? p.e.b : p.e.a, over = p.f ? p.s - p.e.len : -p.s, opt = this.g.around(node).filter((i) => this.g.edges.get(i) !== p.e && (DENS[this.g.edges.get(i)!.kind] ?? 0) > 0); if (!opt.length) { p.f = !p.f; p.s = clamp(p.s, 0, p.e.len); break; }
        let sum = 0; for (const i of opt) sum += TURN[this.g.edges.get(i)!.kind]; let q = this.r() * sum, id = opt[0]; for (const i of opt) if ((q -= TURN[this.g.edges.get(i)!.kind]) <= 0) { id = i; break; } const e = this.g.edges.get(id)!, f = e.a === node;
        if (e.kind === Walk.Signal || e.kind === Walk.Zebra || e.kind === Walk.Unmarked) { const m = e.line.at(e.len / 2); if ((e.kind === Walk.Signal && o.time !== undefined && !walkAt(m.x, m.z, f ? m.heading : m.heading + Math.PI, o.time)) || this.coming(m.x, m.z)) { p.s = p.f ? p.e.len + 0.01 : -0.01; p.pause = 0.5 + this.r() * 0.7; break; } }
        p.e = e; p.f = f; p.s = p.f ? over : e.len - over; if (over > e.len) { alive = false; break; } p.off = clamp(p.off, -0.65, 0.65) * (e.kind === Walk.Pedestrian ? 3 : 1);
      }
      if (!alive) continue; const q = p.e.line.smoothAt(p.s, 1.5), tx = q.x + Math.cos(q.heading) * p.off, tz = q.z + Math.sin(q.heading) * p.off, k = damp(3.5, dt), ox = p.x, oz = p.z; p.x += (tx - p.x) * k; p.z += (tz - p.z) * k; p.y += (q.y - p.y) * damp(9, dt); if (p.e.kind === Walk.Zebra || p.e.kind === Walk.Signal || p.e.kind === Walk.Unmarked) { const w = p.f ? 1.6 : -1.6; this.crossing.push(p.x, p.z, p.x + Math.sin(q.heading) * w, p.z - Math.cos(q.heading) * w); }
      this.room.push(p, p.ph);
      const vx = p.x - ox, vz = p.z - oz, sp = Math.hypot(vx, vz) / Math.max(dt, 1e-4); if (sp > 0.25) p.h += angleDelta(p.h, Math.atan2(vx, -vz)) * damp(7, dt); this.put(n++, p.x, p.y, p.z, p.h, Math.min(sp, 2), p.ph); keep.push(p);
    }
    this.list = keep;
    for (const e of this.extras) {
      const t = o.door ? o.door.since - e.delay : -1; if (!o.door || t < 0) { if (e.board) { /* they make room for the traveller, along the platform */ const { c, s } = e, q = o.avoid ?? f, dx = e.x - q.x, dz = e.z - q.z, a = dx * c + dz * s, b = dx * -s + dz * c, m = ARM * ARM - b * b, k = m > 0 && a * a < m ? (a < 0 ? -1 : 1) * Math.sqrt(m) - a : 0; this.put(n++, e.x + c * k, e.y, e.z + s * k, e.h, 0, e.ph); } continue; }
      const L = Math.hypot(o.door.x - e.x, o.door.z - e.z) || 1, u = (t * 1.05) / L, h = Math.atan2(o.door.x - e.x, -(o.door.z - e.z));
      const q = this.spot, go = (v: number, h: number) => { this.room.push(q, e.ph); this.put(n++, q.x, e.y, q.z, h, v, e.ph); };
      if (e.board) { if (u < 1) { q.x = e.x + (o.door.x - e.x) * u; q.z = e.z + (o.door.z - e.z) * u; go(1.05, h); } } else if (u < 3) { q.x = o.door.x + (e.x - o.door.x) * u; q.z = o.door.z + (e.z - o.door.z) * u; go(1.05, h + Math.PI); }
    }
    this.sink.count = n; this.sink.commit();
  }
}
