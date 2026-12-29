/** Ambient traffic: cars that keep their lane, follow each other, obey signals, make room for the bus, plus parked cars. */
import { signalAt } from '../props/signals';
import type * as THREE from 'three';
import { RoadClass, type NetBlock, type DriveNet } from '../../contracts';
import { Polyline3, angleDelta, clamp, damp, rng } from '../../core/math';
import { LifeGraph, type GEdge } from './graph';

/** what the instanced car renderer offers (src/actors/vehicles/cars.ts) */
export interface CarSink { set(i: number, x: number, y: number, z: number, heading: number, pitch: number, kind: number, colorIndex: number, braking: boolean, wheelSpin: number, indicator?: number, steer?: number): void; count: number; commit(): void }
export interface CarMix { kinds: { kind: number; w: number; len: number }[]; parked: { kind: number; w: number }[]; colors: number }
interface Car { on: boolean; kind: number; len: number; color: number; e: GEdge; fwd: boolean; lane: number; path: Polyline3; s: number; v: number; vmax: number; nextE: GEdge | null; nextF: boolean; link: boolean; spin: number; h: number; brake: boolean; x: number; z: number; far: number }

const DENS: Record<number, number> = { [RoadClass.Motorway]: 1 / 26, [RoadClass.Trunk]: 1 / 28, [RoadClass.Primary]: 1 / 32, [RoadClass.Secondary]: 1 / 42, [RoadClass.Tertiary]: 1 / 65, [RoadClass.Residential]: 1 / 190, [RoadClass.Service]: 1 / 700 };
/** true = traffic arriving with this heading may go. Same clock as the lamps drawn by the props. */
export const signalGo = (x: number, z: number, heading: number, time: number) => signalAt(x, z, heading, time) === 'green';

export class Traffic {
  private g = new LifeGraph(); private cars: Car[] = []; private r = rng(99); private lanes = new Map<string, Polyline3>(); private signals: Float32Array = new Float32Array(0); private sigNear = new Set<string>(); private parkedAt = { x: 1e9, z: 1e9 }; private parked: number[] = []; private on = true; private boss: { x: number; z: number; h: number; len: number; v: number } | null = null;
  constructor(private sink: CarSink, private mix: CarMix, private max: number, private maxParked: number, private left: boolean) {}
  addBlock(b: NetBlock) { const d = b.drive; this.g.add(b.key, d, (i) => d.len[i] > 1.5 && d.bus[i] === 0); this.parkedAt.x = 1e9; }
  removeBlock(key: number) { this.g.remove(key); for (const c of this.cars) if (c.e.block === key || c.nextE?.block === key) c.on = false; for (const k of [...this.lanes.keys()]) if (!this.g.edges.has(Number(k.split('|')[0]))) this.lanes.delete(k); this.parkedAt.x = 1e9; }
  /** positions of signalised crossings and junctions: x,z,... */
  setSignals(xz: Float32Array) { this.signals = xz; this.sigNear.clear(); for (let i = 0; i < xz.length; i += 2) this.sigNear.add(`${Math.round(xz[i] / 16)},${Math.round(xz[i + 1] / 16)}`); }
  setEnabled(v: boolean) { this.on = v; }
  /** the vehicle of the journey; others keep clear of it */
  setBoss(b: { x: number; z: number; h: number; len: number; v: number } | null) { this.boss = b; }

  private lane(e: GEdge, fwd: boolean, k: number): Polyline3 {
    const id = `${e.id}|${fwd ? 1 : 0}|${k}`, hit = this.lanes.get(id); if (hit) return hit; const d = e.part as DriveNet, hw = d.half[e.i], one = d.oneway[e.i], n = Math.max(1, one ? d.lanes[e.i] : Math.ceil(d.lanes[e.i] / 2)), side = this.left ? -1 : 1;
    const lw = Math.min(3.4, one ? (2 * hw) / n : hw / n), off = one ? side * ((n - 1) / 2 - k) * lw : side * Math.max(0.6, hw - (k + 0.5) * lw - (n === 1 && hw > 3.2 ? 0.4 : 0)), trim = Math.min(e.len * 0.32, hw + 3.5), src = e.line.slice(trim, e.len - trim), m = src.length / 3, o: number[] = [];
    for (let j = 0; j < m; j++) { const i = fwd ? j : m - 1 - j, p = e.line.project(src[i * 3], src[i * 3 + 2]), q = e.line.smoothAt(p.s, 4), h = fwd ? q.heading : q.heading + Math.PI; o.push(src[i * 3] + Math.cos(h) * off, src[i * 3 + 1], src[i * 3 + 2] + Math.sin(h) * off); }
    const l = new Polyline3(o); this.lanes.set(id, l); return l;
  }
  private choose(c: Car) {
    const node = c.fwd ? c.e.b : c.e.a, opts: { e: GEdge; f: boolean; w: number }[] = [], h = c.path.at(c.path.length).heading;
    for (const id of this.g.around(node)) { const e = this.g.edges.get(id)!, d = e.part as DriveNet; if (e === c.e) continue; const f = e.a === node; if (d.oneway[e.i] && !f) continue; if (d.bus[e.i] && !d.lanes[e.i]) continue; const p = e.line.at(f ? 1 : e.len - 1), t = Math.abs(angleDelta(h, f ? p.heading : p.heading + Math.PI)); if (t > 2.6) continue; opts.push({ e, f, w: (DENS[e.kind] ?? 0.002) * (t < 0.5 ? 5 : t < 1.9 ? 1 : 0.2) }); }
    if (!opts.length) { c.nextE = null; return; } let s = 0; for (const o of opts) s += o.w; let q = this.r() * s, k = opts[0]; for (const o of opts) if ((q -= o.w) <= 0) { k = o; break; } c.nextE = k.e; c.nextF = k.f;
  }
  private spawn(x: number, z: number, R: number, min: number): Car | null {
    const list = this.g.near(x, z, R); if (!list.length) return null; let sum = 0; for (const e of list) sum += (DENS[e.kind] ?? 0) * e.len; let q = this.r() * sum, e = list[0]; for (const k of list) if ((q -= (DENS[k.kind] ?? 0) * k.len) <= 0) { e = k; break; }
    const d = e.part as DriveNet, one = d.oneway[e.i], fwd = one ? true : this.r() < 0.5, n = Math.max(1, one ? d.lanes[e.i] : Math.ceil(d.lanes[e.i] / 2)), lane = Math.floor(this.r() * n), path = this.lane(e, fwd, lane); if (path.length < 3) return null; const s = this.r() * path.length, p = path.at(s); if (Math.hypot(p.x - x, p.z - z) < min) return null;
    for (const c of this.cars) if (c.on && Math.hypot(c.x - p.x, c.z - p.z) < 11) return null;
    let w = 0; for (const k of this.mix.kinds) w += k.w; let u = this.r() * w, kd = this.mix.kinds[0]; for (const k of this.mix.kinds) if ((u -= k.w) <= 0) { kd = k; break; }
    const c: Car = { on: true, kind: kd.kind, len: kd.len, color: Math.floor(this.r() * this.mix.colors), e, fwd, lane, path, s, v: 5, vmax: clamp(d.speed[e.i] / 3.6, 3, 30) * (0.8 + this.r() * 0.25), nextE: null, nextF: true, link: false, spin: 0, h: p.heading, brake: false, x: p.x, z: p.z, far: 0 }; this.choose(c); return c;
  }

  update(dt: number, time: number, focus: THREE.Vector3, o: { night: number; radius: number }) {
    if (!this.on) { this.sink.count = 0; this.sink.commit(); return; } dt = Math.min(dt, 0.4); const want = Math.round(this.max * (1 - o.night * 0.55)), fill = this.cars.length < want * 0.5;
    for (let k = 0; k < (fill ? 60 : 4) && this.cars.length < want; k++) { const c = this.spawn(focus.x, focus.z, o.radius, fill ? 12 : o.radius * 0.6); if (c) this.cars.push(c); }
    // leaders: bucket by lane
    const by = new Map<Polyline3, Car[]>(); for (const c of this.cars) { const l = by.get(c.path); if (l) l.push(c); else by.set(c.path, [c]); } for (const l of by.values()) l.sort((a, b) => a.s - b.s);
    for (const c of this.cars) {
      let gap = 200; const l = by.get(c.path)!, i = l.indexOf(c), n = l[i + 1]; if (n) gap = n.s - c.s - (n.len + c.len) / 2; const rest = c.path.length - c.s;
      if (!n && rest < 40 && c.nextE && !c.link) { const nl = by.get(this.lane(c.nextE, c.nextF, Math.min(c.lane, 0)))?.[0]; if (nl) gap = Math.min(gap, rest + 6 + nl.s - (nl.len + c.len) / 2); }
      let v = c.vmax; if (c.link) v = Math.min(v, 5.5); else if (rest < 26 && c.nextE) { const t = Math.abs(angleDelta(c.path.at(c.path.length).heading, this.lane(c.nextE, c.nextF, 0).at(0).heading)); if (t > 0.6) v = Math.min(v, 4 + rest * 0.25); }
      if (!c.link && rest < 34) { const e = c.path.at(c.path.length), kx = Math.round(e.x / 16), kz = Math.round(e.z / 16); let sig = false; for (let a = -1; a <= 1 && !sig; a++) for (let b = -1; b <= 1; b++) if (this.sigNear.has(`${kx + a},${kz + b}`)) { sig = true; break; } if (sig && !signalGo(e.x, e.z, e.heading, time)) gap = Math.min(gap, rest - c.len / 2 + 0.6); }
      const b = this.boss; if (b) { const dx = b.x - c.x, dz = b.z - c.z, f = dx * Math.sin(c.h) - dz * Math.cos(c.h), r = Math.abs(dx * Math.cos(c.h) + dz * Math.sin(c.h)); if (r < 2.3 && f > 0 && f < 45) gap = Math.min(gap, f - b.len / 2 - c.len / 2); if (Math.hypot(dx, dz) < b.len / 2 + 1 && r < 2) c.on = false; }
      const safe = Math.max(0, gap - 2.2), vs = Math.min(v, Math.sqrt(2 * 2.6 * safe)); c.brake = vs < c.v - 0.3 || (vs < 0.3 && c.v < 0.5); c.v = vs > c.v ? Math.min(vs, c.v + 1.9 * dt) : Math.max(vs, c.v - 6 * dt, 0); c.s += c.v * dt; c.spin += (c.v * dt) / 0.32;
      while (c.s > c.path.length) {
        c.s -= c.path.length; if (c.link) { c.link = false; c.e = c.nextE!; c.fwd = c.nextF; c.path = this.lane(c.e, c.fwd, c.lane); const d = c.e.part as DriveNet; c.vmax = clamp(d.speed[c.e.i] / 3.6, 3, 30) * 0.9; this.choose(c); continue; }
        if (!c.nextE || !this.g.edges.has(c.nextE.id)) { c.on = false; break; } const d = c.nextE.part as DriveNet, k = Math.max(1, d.oneway[c.nextE.i] ? d.lanes[c.nextE.i] : Math.ceil(d.lanes[c.nextE.i] / 2)); c.lane = Math.min(c.lane, k - 1);
        const a = c.path.at(c.path.length), q = this.lane(c.nextE, c.nextF, c.lane).at(0), L = Math.hypot(q.x - a.x, q.z - a.z) * 0.45, p: number[] = []; const ax = a.x + Math.sin(a.heading) * L, az = a.z - Math.cos(a.heading) * L, bx = q.x - Math.sin(q.heading) * L, bz = q.z + Math.cos(q.heading) * L;
        for (let j = 0; j <= 8; j++) { const t = j / 8, u = 1 - t, w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t; p.push(w0 * a.x + w1 * ax + w2 * bx + w3 * q.x, a.y + (q.y - a.y) * t, w0 * a.z + w1 * az + w2 * bz + w3 * q.z); } c.path = new Polyline3(p); c.link = true; if (c.path.length < 0.2) { c.s = 1; }
      }
    }
    this.cars = this.cars.filter((c) => c.on && Math.hypot(c.x - focus.x, c.z - focus.z) < o.radius * 1.25);
    if (Math.hypot(focus.x - this.parkedAt.x, focus.z - this.parkedAt.z) > 60) this.park(focus, Math.min(o.radius, 320));
    let n = 0; const P = this.parked; for (let i = 0; i < P.length; i += 7) this.sink.set(n++, P[i], P[i + 1], P[i + 2], P[i + 3], P[i + 4], P[i + 5], P[i + 6], false, 0);
    for (const c of this.cars) { const p = c.path.smoothAt(c.s, 3.2), turn = angleDelta(c.h, c.path.smoothAt(Math.min(c.path.length, c.s + 9), 3.2).heading); c.h += angleDelta(c.h, p.heading) * damp(9, dt); c.x = p.x; c.z = p.z; this.sink.set(n++, p.x, p.y, p.z, c.h, p.pitch, c.kind, c.color, c.brake, c.spin, Math.abs(turn) > 0.4 ? Math.sign(turn) : 0, Math.max(-0.55, Math.min(0.55, turn * 0.7))); }
    this.sink.count = n; this.sink.commit();
  }

  /** one row of parked cars along streets that are wide enough, the same every time you come by */
  private park(f: THREE.Vector3, R: number) {
    this.parkedAt = { x: f.x, z: f.z }; const out: { d: number; v: number[] }[] = [], side = this.left ? -1 : 1; let w = 0; for (const k of this.mix.parked) w += k.w;
    for (const e of this.g.near(f.x, f.z, R)) {
      const d = e.part as DriveNet, hw = d.half[e.i]; if (e.kind < RoadClass.Tertiary || e.kind > RoadClass.Residential || e.len < 34 || hw < (d.oneway[e.i] ? 2.7 : 3.3)) continue; const r = rng(Math.round(e.mx * 3) * 7919 + Math.round(e.mz * 3)); if (r() < 0.25) continue;
      for (let s = 14 + r() * 3; s < e.len - 14; s += 5.6 + r() * 0.9) { const u = r(), cr = r(); if (u > 0.62) continue; const p = e.line.smoothAt(s, 5), off = side * (hw - 1.02), h = p.heading + (r() - 0.5) * 0.03; let q = r() * w, kind = this.mix.parked[0].kind; for (const k of this.mix.parked) if ((q -= k.w) <= 0) { kind = k.kind; break; } const x = p.x + Math.cos(p.heading) * off, z = p.z + Math.sin(p.heading) * off; out.push({ d: Math.hypot(x - f.x, z - f.z), v: [x, p.y, z, h, p.pitch, kind, Math.floor(cr * this.mix.colors)] }); }
    }
    out.sort((a, b) => a.d - b.d); this.parked = out.slice(0, this.maxParked).flatMap((o) => o.v);
  }
}
