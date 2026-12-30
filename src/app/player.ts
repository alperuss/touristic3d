/** Plays a Timeline: moves the traveller, the vehicle and the station halls, and describes the moment for camera, sound and UI. */
import * as THREE from 'three';
import { MODE_VEHICLE, mirrored, type JourneyFrame, type Mode, type RouteOption, type StopPose, type TransitData, type TransitStop, type Vec3, type VehicleKind } from '../contracts';
import type { VehicleOptions } from '../model/vehicles/base';
import type { Polyline3 } from '../core/math';
import { clamp, damp, lerp } from '../core/math';
import type { StyleProfile } from '../core/style';
import { OUT, type RigSubject } from '../camera/rig';
import { Timeline, type JourneyEvent, type StreetStairs } from '../journey/timeline';
import { VEHICLES } from '../contracts';
import { Passages } from '../model/street/passage';
import { clearings, clearWays } from '../model/street/ground';
import { makeStation, makeTunnel, makeTraveller, makeVehicle, stationAnchors, type StationModel, type TravellerModel, type VehicleModel } from './actors';

export interface PlayerDeps { scene: THREE.Scene; transit: TransitData; style: StyleProfile; driveLeft: boolean; ground(x: number, z: number): number; target?: Vec3; sight?: { tall?: number; size?: number } /* metres of what stands at target */; /** the station entrance at x, z */ stairs?(stop: StopPose, x: number, z: number): StreetStairs | null; onEvent(e: JourneyEvent): void; onEnd(): void }
const UP = new THREE.Vector3(0, 1, 0);

/** how the vehicle of a leg looks; the route preview builds it ahead with the same answer */
export function vehicleOf(l: { mode?: string; line?: string }, leg: number, d: { transit: TransitData; style: StyleProfile; driveLeft: boolean }): [VehicleKind, Mode, VehicleOptions] {
  const line = d.transit.lines.find((x) => x.id === l.line), kind = MODE_VEHICLE[l.mode as Mode]; return [kind, l.mode as Mode, { style: d.style, color: line?.color ?? '#f2b91d', textColor: line?.textColor ?? '#14202e', mirror: mirrored(kind, d.driveLeft), seed: 1 + leg * 7 }];
}

export class JourneyPlayer {
  readonly timeline: Timeline; readonly group = new THREE.Group(); t = 0; playing = false; speed = 1; pace = 1; frame: JourneyFrame; ended = false;
  /** since the doors of the current vehicle opened at the stop where we board or leave; null = closed */
  door: { x: number; z: number; since: number } | null = null;
  private ways: unknown; private who: TravellerModel | null = null; private vehicles = new Map<string, VehicleModel>(); private cur: VehicleModel | null = null; private curKey = ''; private stations = new Map<number, StationModel>(); private tunnels = new Map<string, THREE.Object3D>(); private pending = new Set<string>(); private ev = 0; private head = new THREE.Vector3(); private v = new THREE.Vector3(); private w = new THREE.Vector3(); private eye = new THREE.Vector3(); private nextName = ''; private dead = false; private fps = false; private subject: RigSubject; private yaw = 0; private passages: Passages;

  constructor(readonly route: RouteOption, private d: PlayerDeps, atLeg = 0) {
    this.timeline = new Timeline(route, { transit: d.transit, driveLeft: d.driveLeft, target: d.target, stairs: d.stairs, ground: d.ground, anchors: stationAnchors() }); this.t = this.timeline.legs[atLeg]?.t0 ?? 0; this.frame = this.timeline.sample(this.t); this.group.name = 'journey'; d.scene.add(this.group); this.passages = new Passages(route.legs.map((l) => (l.kind === 'walk' ? l.path : undefined)), d.ground); this.group.add(this.passages.object); this.ways = clearWays(route.legs.map((l) => (l.kind === 'walk' ? l.path : undefined)));
    this.subject = { frame: this.frame, head: this.head, heading: 0, vehicle: null, pace: 1, target: d.target ? new THREE.Vector3(...d.target) : null, sight: d.sight }; this.seekEvents();
  }
  /** loads the models needed for this trip; call before the first frame */
  async prepare(): Promise<void> {
    const kinds = [...new Set(this.timeline.legs.filter((l) => l.kind === 'ride').map((l) => l.mode!))];
    [this.who] = await Promise.all([makeTraveller(), ...this.timeline.legs.map((l, i) => (l.kind === 'ride' ? this.vehicleFor(i) : null))]); if (this.dead) { this.who?.dispose?.(); return; } this.group.add(this.who!.group); void kinds; this.update(0);
  }
  private line(leg: number) { const l = this.timeline.legs[leg]; return this.d.transit.lines.find((x) => x.id === l.line); }
  private async vehicleFor(leg: number): Promise<VehicleModel | null> {
    const [kind, mode, look] = vehicleOf(this.timeline.legs[leg], leg, this.d), key = `${kind}|${look.color}`; const hit = this.vehicles.get(key); if (hit) return hit;
    const v = await makeVehicle(kind, mode, look); const again = this.vehicles.get(key); if (again || this.dead) { v.dispose(); return again ?? null; } v.group.visible = false; this.vehicles.set(key, v); this.group.add(v.group); return v;
  }
  play() { if (this.t >= this.timeline.duration - 0.01) this.seek(0); this.playing = true; } pause() { this.playing = false; }
  private settle = true;
  seek(t: number) { this.settle = true; this.t = clamp(t, 0, this.timeline.duration); this.ended = false; this.seekEvents(); this.pace = Math.min(this.timeline.pace(this.t), 6); }
  private seekEvents() { const e = this.timeline.events; this.ev = 0; while (this.ev < e.length && e[this.ev].t < this.t) this.ev++; }
  setFirstPerson(on: boolean) { this.fps = on; }

  update(dt: number): RigSubject {
    const T = this.timeline; if (this.playing) {
      const want = T.pace(this.t); this.pace = want < this.pace ? lerp(this.pace, want, damp(7, dt)) : lerp(this.pace, want, damp(1.6, dt)); this.t += dt * this.pace * this.speed;
      // a time-lapse must not overshoot into the slow part that follows
      const ph = T.phases(); void ph; if (this.t >= T.duration) { this.t = T.duration; this.playing = false; if (!this.ended) { this.ended = true; this.d.onEnd(); } }
      while (this.ev < T.events.length && T.events[this.ev].t <= this.t) { const e = T.events[this.ev++]; if (this.t - e.t < 3 * Math.max(1, this.pace * this.speed) * 0.2 + 0.5) this.d.onEvent(e); }
    }
    const f = (this.frame = T.sample(this.t)), a = f.avatar, rate = this.playing ? this.pace * this.speed : 0; this.vehicle(f, dt, rate); this.halls(f); const cur = this.cur;
    // --- traveller ---
    let x = a.x, y = a.y, z = a.z, h = a.heading; if (a.inVehicle && cur && a.local) { cur.toWorld(a.local, this.v); x = this.v.x; y = this.v.y; z = this.v.z; h = cur.headingAt(a.local[2]) + (a.localHeading ?? 0); }
    const goal = this.subject.target, tall = Math.max(this.d.sight?.tall ?? 12, 8), off = goal ? Math.hypot(goal.x - x, goal.z - z) : 0; this.subject.steep = f.phase === 'arrive' && !!goal && (off < clamp(this.d.sight?.size ?? 40, 12, 420) * (innerWidth < innerHeight * 0.8 ? 1.1 /* a phone held upright sees a quarter as wide */ : 0.42) || Math.atan2(this.d.ground(goal.x, goal.z) + tall - y - 1.6, Math.max(off, 1)) > 0.85); const eyes = this.fps && !(this.subject.steep && f.phaseT > OUT); // the last picture shows him in front of the sight, whichever camera was on
    const low = f.underground || a.inVehicle || this.nearStation(f) ? null : this.passages.where(x, y, z, h, this.fps ? 0 : 2.9, this.low); this.subject.low = low && low.depth > 0.5 ? this.low : null; if (!low && !a.inVehicle && !f.underground && !this.nearStation(f)) { const g = this.d.ground(x, z); if (y < g && g - y < 1.2 && f.phase !== 'descend' && f.phase !== 'ascend') y = g; }
    if (f.phase === 'stairs' && !low) y += 0.09 * Math.min(1, f.phaseT * 9, (1 - f.phaseT) * 9); // on the treads, not on the slope below them
    if (this.who) {
      const w = this.who; w.group.position.set(x, y, z); w.group.rotation.y = -h; w.group.visible = a.visible && !(eyes && !(a.anim === 'tap' || a.anim === 'phone')) /* taking the picture, his hands would cover the sight */; w.setFirstPerson(eyes); if (!a.inVehicle && a.speed > 0 && !f.underground) { const dx = Math.sin(h) * 0.4, dz = -Math.cos(h) * 0.4; w.slope = a.anim === 'walk' ? clamp(Math.atan((this.d.ground(x + dx, z + dz) - this.d.ground(x - dx, z - dz)) / 0.8), -0.3, 0.3) : 0; } else w.slope = 0; w.setAnim(a.anim, Math.min(a.speed * (rate || (a.speed ? 1 : 0)), 2.8)); /* fast forward: the legs stay human */ if (this.settle) { this.settle = false; w.update(0.5); w.update(0.5); } /* after a jump: into the new pose at once, also while stopped */ w.update(this.playing ? dt : 0); w.headWorld(this.head); if (this.fps) this.head.set(x, y + (a.anim === 'sit' ? 1.2 : 1.6), z);
      const look = f.phase === 'arrive' ? this.subject.target ?? null : f.phase === 'wait' && cur?.group.visible ? this.w.copy(cur.group.position).setY(y + 1.6) : null; w.lookAt(look);
    } else this.head.set(x, y + 1.6, z);
    this.yaw = h; const s = this.subject; s.frame = f; s.heading = h; s.pace = this.pace * this.speed; s.comes = this.origin(f); s.still = !this.playing; return s;
  }
  private low = new THREE.Vector3();
  private nearStation(f: JourneyFrame) { return f.phase === 'descend' || f.phase === 'ascend'; }

  private vehicle(f: JourneyFrame, dt: number, rate: number) {
    const vf = f.vehicle, s = this.subject; this.door = null; if (!vf) { if (this.cur) this.cur.group.visible = false; this.cur = null; s.vehicle = null; return; }
    const leg = this.timeline.legs.findIndex((l, i) => l.kind === 'ride' && (l.line ?? '') === vf.line && this.timeline.paths.length > vf.path && this.rideIndex(i) === vf.path), key = `${vf.kind}|${this.line(leg)?.color ?? '#f2b91d'}`, v = this.vehicles.get(key); if (!v) { if (!this.pending.has(key) && leg >= 0) { this.pending.add(key); void this.vehicleFor(leg).finally(() => this.pending.delete(key)); } s.vehicle = null; return; }
    if (this.cur && this.cur !== v) this.cur.group.visible = false; this.cur = v; v.group.visible = true; const line = this.line(leg), path = this.timeline.paths[vf.path];
    if (this.curKey !== `${key}|${leg}`) { this.curKey = `${key}|${leg}`; v.setSigns(line?.ref ?? '', vf.headsign, line?.color ?? '#f2b91d', line?.textColor ?? '#14202e'); v.setPassengers(leg * 31 + 5, vf.kind === 'taxi' ? 0 : 0.45); this.nextName = ''; }
    v.place(path, vf.s); v.setDoors(vf.doors, vf.side); const inside = this.fps && f.avatar.inVehicle || (f.underground && f.avatar.inVehicle); v.setState({ braking: vf.braking, indicator: vf.doors > 0 || (vf.speed < 5 && vf.braking) ? vf.side : 0, interior: inside, speed: vf.speed * Math.max(rate, 0), night: undefined }); v.update(dt, performance.now() / 1000);
    const nx = f.nextStop !== undefined ? this.d.transit.stops[f.nextStop]?.name ?? '' : ''; if (nx && nx !== this.nextName) { this.nextName = nx; v.setNextStop(nx); }
    const spec = v.spec, p = path.smoothAt(vf.s, 3), eye = v.toWorld(spec.fpsEye, this.eye); s.vehicle = { spec, pos: (s.vehicle?.pos ?? new THREE.Vector3()).set(p.x, p.y, p.z), heading: p.heading, speed: vf.speed, eye, eyeHeading: v.headingAt(spec.fpsEye[2]), mirror: vf.mirror, world: this.toWorld };
    if (vf.doors > 0.05 && (f.phase === 'board' || f.phase === 'wait' || f.phase === 'alight' || f.phase === 'ride' || f.phase === 'walk')) { const d = spec.doors.find((q) => (f.phase === 'wait' || f.phase === 'board' ? q.board : q.alight)) ?? spec.doors[0], q = v.toWorld([vf.side * (spec.width / 2 + 0.2), 0, d.z], this.v); this.door = { x: q.x, z: q.z, since: this.sinceOpen() }; }
  }
  private toWorld = (l: readonly [number, number, number], o: THREE.Vector3) => this.cur!.toWorld(l, o);
  /** a point 45 m up the road or track from the stop where the traveller waits */
  private comes = { leg: -1, p: new THREE.Vector3() };
  private origin(f: JourneyFrame): THREE.Vector3 | null {
    const l = this.timeline.legs[f.leg], c = this.comes; if (l?.kind !== 'ride' || (f.avatar.inVehicle && f.phase !== 'board') || !(f.phase === 'wait' || f.phase === 'gate' || f.phase === 'board')) return null; if (c.leg === f.leg) return c.p;
    const path = this.timeline.paths[this.rideIndex(f.leg)]; if (!path) return null; const s0 = l.mode === 'taxi' ? 3 : this.line(f.leg)?.patterns.find((p) => p.id === l.pattern)?.dist[l.fromIdx!] ?? 0, q = path.at(s0 > 12 ? Math.max(0, s0 - 45) : s0), h = path.smoothAt(s0, 6).heading; c.leg = f.leg; return s0 > 12 ? c.p.set(q.x, q.y, q.z) : c.p.set(q.x - Math.sin(h) * 45, q.y, q.z + Math.cos(h) * 45);
  }
  private rideIndex(leg: number) { let n = -1; for (let i = 0; i <= leg; i++) if (this.timeline.legs[i].kind === 'ride') n++; return n; }
  private sinceOpen() { const e = this.timeline.events; for (let i = e.length - 1; i >= 0; i--) if (e[i].type === 'doorsOpen' && e[i].t <= this.t) return this.t - e[i].t; return 0; }

  /** station halls and tunnel tubes near the traveller */
  private halls(f: JourneyFrame) {
    const T = this.timeline, a = f.avatar, near = f.underground || f.phase === 'descend' || f.phase === 'wait' || f.phase === 'ride' || f.phase === 'dwell'; if (!T.stations.length) return;
    T.stations.forEach((q, i) => {
      const d = Math.hypot(q.x - a.x, q.z - a.z), use = near && (f.station === i || (f.leg === q.leg && d < 420)), want = use || d < 170 /* built while the traveller still walks there: below ground nothing else is on the picture */; let s = this.stations.get(i);
      if (want && !s) { const line = this.d.transit.lines.find((l) => l.id === q.line)!, l = T.legs[q.leg], pat = line.patterns.find((p) => p.id === l.pattern)!, k = `s${i}`; if (this.pending.has(k)) return; this.pending.add(k); void makeStation({ name: this.d.transit.stops[q.stop].name, lineRef: line.ref, color: line.color, textColor: line.textColor, stops: pat.stops.map((x) => this.d.transit.stops[x].name), length: VEHICLES[MODE_VEHICLE[line.mode]].length + 14, style: this.d.style }).then((m) => { this.pending.delete(k); if (this.dead) return m.dispose?.(); m.group.position.set(q.x, q.y, q.z); m.group.rotation.y = -q.heading; this.stations.set(i, m); this.group.add(m.group); }); }
      else if (s) { s.group.visible = use && f.underground; if (d > 1500) { this.group.remove(s.group); s.dispose?.(); this.stations.delete(i); s = undefined; } }
    });
    const vf = f.vehicle; if (!vf || !f.underground) { for (const t of this.tunnels.values()) t.visible = false; return; }
    const leg = T.legs.findIndex((l, i) => l.kind === 'ride' && this.rideIndex(i) === vf.path), pat = this.line(leg)?.patterns.find((p) => p.id === T.legs[leg].pattern); if (!pat) return; const path = T.paths[vf.path], half = (VEHICLES[vf.kind].length + 14) / 2, stops = T.stations.filter((q) => q.path === vf.path).map((q) => q.s), S = 240, i0 = Math.floor((vf.s - 200) / S), i1 = Math.floor((vf.s + 420) / S), on = new Set<string>();
    for (let i = i0; i <= i1; i++) { // 240 m pieces, station boxes cut out
      let from = Math.max(0, i * S), to = Math.min(path.length, (i + 1) * S); const cuts: [number, number][] = [[from, to]]; for (const s of stops) for (let k = cuts.length - 1; k >= 0; k--) { const [a0, b0] = cuts[k]; if (s + half <= a0 || s - half >= b0) continue; cuts.splice(k, 1); if (s - half > a0 + 1) cuts.push([a0, s - half]); if (s + half < b0 - 1) cuts.push([s + half, b0]); }
      for (const [a0, b0] of cuts) for (let u = 0; u + 1 < pat.under.length; u += 2) { from = Math.max(a0, pat.under[u]); to = Math.min(b0, pat.under[u + 1]); if (to - from < 2) continue; const k = `${vf.path}|${from.toFixed(0)}|${to.toFixed(0)}`; on.add(k); if (!this.tunnels.has(k)) { const o = makeTunnel(path as Polyline3, from, to, vf.kind); if (o) { this.tunnels.set(k, o); this.group.add(o); } } }
    }
    for (const [k, o] of this.tunnels) { o.visible = on.has(k); if (!on.has(k) && this.tunnels.size > 14) { this.group.remove(o); o.traverse((m) => (m as THREE.Mesh).geometry?.dispose()); this.tunnels.delete(k); } }
  }
  /** the next stops while riding or waiting, soonest first */
  upcoming(max = 4): { name: string; stop: number; last: boolean }[] {
    const f = this.frame, l = this.timeline.legs[f.leg]; if (l?.kind !== 'ride' || l.mode === 'taxi' || f.nextStop === undefined) return []; const p = this.line(f.leg)?.patterns.find((q) => q.id === l.pattern); if (!p) return []; const i = Math.max(l.fromIdx!, l.toIdx! - Math.round(f.remain)), o = []; for (let k = i; k <= l.toIdx! && o.length < max; k++) o.push({ name: this.d.transit.stops[p.stops[k]].name, stop: p.stops[k], last: k === l.toIdx }); return o;
  }
  /** stop whose fellow passengers should be on stage now */
  scene(): { stop: TransitStop; arriving: boolean; /** side of the waiting traveller the vehicle comes from: the queue stands there, the camera on the other side */ side: 1 | -1 } | null { const f = this.frame, l = this.timeline.legs[f.leg]; if (!l || l.kind !== 'ride' || l.mode === 'taxi') return null; const early = f.phase === 'wait' || f.phase === 'gate' || f.phase === 'board' || (f.phase === 'ride' && f.remain >= (l.toIdx! - l.fromIdx!) && (f.vehicle?.speed ?? 0) < 3); const i = early ? l.from.stop! : l.to.stop!, q = this.d.transit.stops[i], p = early ? this.comes.leg === f.leg ? this.comes.p : this.origin(f) : null; return { stop: q, arriving: !early, side: p ? ((p.x - q.x) * Math.cos(q.heading) + (p.z - q.z) * Math.sin(q.heading) > 0 ? 1 : -1) : this.d.driveLeft ? 1 : -1 }; }
  up() { return UP; }
  dispose() { this.dead = true; this.passages.dispose(); if (clearings.way === this.ways) clearWays([]); /* a trip given up while it was being prepared must not take the next one's ways */ this.group.removeFromParent(); this.who?.dispose?.(); for (const v of this.vehicles.values()) v.dispose(); for (const s of this.stations.values()) s.dispose?.(); for (const o of this.tunnels.values()) o.traverse((m) => (m as THREE.Mesh).geometry?.dispose()); }
}
