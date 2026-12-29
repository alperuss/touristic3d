/** Ambient pedestrians on the pavement graph, and the fellow passengers who wait, board and get off with the traveller. */
import type * as THREE from 'three';
import { Walk, type NetBlock, type TransitStop } from '../../contracts';
import { angleDelta, clamp, damp, rng } from '../../core/math';
import { LifeGraph, type GEdge } from './graph';

export interface CrowdSink { set(i: number, x: number, y: number, z: number, heading: number, speed: number, phase: number): void; count: number; commit(): void }
interface Ped { e: GEdge; f: boolean; s: number; off: number; v: number; x: number; y: number; z: number; h: number; ph: number; pause: number }
interface Extra { x: number; y: number; z: number; h: number; delay: number; ph: number; board: boolean }
const DENS: Record<number, number> = { [Walk.Pedestrian]: 1 / 11, [Walk.Sidewalk]: 1 / 42, [Walk.Footway]: 1 / 60, [Walk.Zebra]: 1 / 40, [Walk.Signal]: 1 / 40, [Walk.Steps]: 1 / 70, [Walk.Path]: 1 / 130, [Walk.Shared]: 1 / 80, [Walk.Bridge]: 1 / 25, [Walk.Unmarked]: 1 / 200, [Walk.Link]: 1 / 100, [Walk.Underpass]: 0 };

export class People {
  private g = new LifeGraph(); private list: Ped[] = []; private r = rng(41); private extras: Extra[] = []; private busy: (x: number, z: number) => number = () => 1;
  constructor(private sink: CrowdSink, private max: number) {}
  addBlock(b: NetBlock) { this.g.add(b.key, b.walk, (i) => b.walk.len[i] > 1); }
  removeBlock(key: number) { this.g.remove(key); this.list = this.list.filter((p) => p.e.block !== key); }
  /** 0..3 how busy a spot is (near sights, shops) */
  setBusy(f: (x: number, z: number) => number) { this.busy = f; }
  /** people around a stop: some wait with the traveller and get on, some get off */
  setStop(stop: TransitStop | null, seed: number, arrivals: boolean) {
    this.extras = []; if (!stop || Number.isNaN(stop.heading)) return; const r = rng(seed), n = 3 + Math.floor(r() * 4), h = stop.heading, c = Math.cos(h), s = Math.sin(h);
    for (let i = 0; i < n; i++) { const u = (i + 1) * 0.95 * (i % 2 ? 1 : -1) + (r() - 0.5) * 0.4, b = 0.2 + r() * 0.9; this.extras.push({ x: stop.x + c * u - s * b, y: stop.y, z: stop.z + s * u + Math.cos(h) * b, h: h + (r() - 0.5) * 0.9, delay: 0.4 + r() * 2.5 + i * 0.55, ph: r(), board: !arrivals }); }
  }
  private spawn(f: THREE.Vector3, R: number, min: number): Ped | null {
    const l = this.g.near(f.x, f.z, R); if (!l.length) return null; let sum = 0; const w = l.map((e) => { const v = (DENS[e.kind] ?? 0) * e.len * this.busy(e.mx, e.mz); sum += v; return v; }); let q = this.r() * sum, k = 0; while (k < l.length - 1 && (q -= w[k]) > 0) k++; const e = l[k], s = this.r() * e.len, p = e.line.at(s); if (Math.hypot(p.x - f.x, p.z - f.z) < min) return null;
    const fwd = this.r() < 0.5, wide = e.kind === Walk.Pedestrian ? 2.6 : e.kind === Walk.Sidewalk ? 0.65 : 0.45, off = (this.r() * 2 - 1) * wide; return { e, f: fwd, s, off, v: 0.95 + this.r() * 0.6, x: p.x + Math.cos(p.heading) * off, y: p.y, z: p.z + Math.sin(p.heading) * off, h: fwd ? p.heading : p.heading + Math.PI, ph: this.r(), pause: this.r() < 0.06 ? 5 + this.r() * 25 : 0 };
  }
  update(dt: number, f: THREE.Vector3, o: { night: number; radius: number; avoid?: THREE.Vector3; door?: { x: number; z: number; since: number /* s since the doors opened, <0 not yet */ } | null; hide: boolean }) {
    if (o.hide) { this.sink.count = 0; this.sink.commit(); return; } dt = Math.min(dt, 0.3); const want = Math.round(this.max * (1 - 0.6 * o.night)), fill = this.list.length < want * 0.5;
    for (let k = 0; k < (fill ? 80 : 5) && this.list.length < want; k++) { const p = this.spawn(f, o.radius, fill ? 4 : o.radius * 0.6); if (p) this.list.push(p); }
    let n = 0; const keep: Ped[] = [];
    for (const p of this.list) {
      if (Math.hypot(p.x - f.x, p.z - f.z) > o.radius * 1.2) continue;
      if (p.pause > 0) { p.pause -= dt; this.sink.set(n++, p.x, p.y, p.z, p.h, 0, p.ph); keep.push(p); continue; }
      p.s += (p.f ? 1 : -1) * p.v * dt; let alive = true;
      while (p.s < 0 || p.s > p.e.len) {
        const node = p.f ? p.e.b : p.e.a, over = p.f ? p.s - p.e.len : -p.s, opt = this.g.around(node).filter((i) => this.g.edges.get(i) !== p.e && (DENS[this.g.edges.get(i)!.kind] ?? 0) > 0); if (!opt.length) { p.f = !p.f; p.s = clamp(p.s, 0, p.e.len); break; }
        let sum = 0; for (const i of opt) sum += DENS[this.g.edges.get(i)!.kind]; let q = this.r() * sum, id = opt[0]; for (const i of opt) if ((q -= DENS[this.g.edges.get(i)!.kind]) <= 0) { id = i; break; } const e = this.g.edges.get(id)!; p.e = e; p.f = e.a === node; p.s = p.f ? over : e.len - over; if (over > e.len) { alive = false; break; } p.off = clamp(p.off, -0.65, 0.65) * (e.kind === Walk.Pedestrian ? 3 : 1);
      }
      if (!alive) continue; const q = p.e.line.smoothAt(p.s, 1.5), tx = q.x + Math.cos(q.heading) * p.off, tz = q.z + Math.sin(q.heading) * p.off, k = damp(3.5, dt), ox = p.x, oz = p.z; p.x += (tx - p.x) * k; p.z += (tz - p.z) * k; p.y += (q.y - p.y) * damp(9, dt);
      if (o.avoid) { const dx = p.x - o.avoid.x, dz = p.z - o.avoid.z, d = Math.hypot(dx, dz); if (d < 0.75 && d > 0.01) { p.x += (dx / d) * (0.75 - d); p.z += (dz / d) * (0.75 - d); } }
      const vx = p.x - ox, vz = p.z - oz, sp = Math.hypot(vx, vz) / Math.max(dt, 1e-4); if (sp > 0.25) p.h += angleDelta(p.h, Math.atan2(vx, -vz)) * damp(7, dt); this.sink.set(n++, p.x, p.y, p.z, p.h, Math.min(sp, 2), p.ph); keep.push(p);
    }
    this.list = keep;
    for (const e of this.extras) {
      const t = o.door ? o.door.since - e.delay : -1; if (!o.door || t < 0) { if (e.board) this.sink.set(n++, e.x, e.y, e.z, e.h, 0, e.ph); continue; }
      const L = Math.hypot(o.door.x - e.x, o.door.z - e.z) || 1, u = (t * 1.05) / L, h = Math.atan2(o.door.x - e.x, -(o.door.z - e.z));
      if (e.board) { if (u < 1) this.sink.set(n++, e.x + (o.door.x - e.x) * u, e.y, e.z + (o.door.z - e.z) * u, h, 1.05, e.ph); } else if (u < 3) this.sink.set(n++, o.door.x + (e.x - o.door.x) * u, e.y, o.door.z + (e.z - o.door.z) * u, h + Math.PI, 1.05, e.ph);
    }
    this.sink.count = n; this.sink.commit();
  }
}
