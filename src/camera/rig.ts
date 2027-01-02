/** All cameras: third person, first person, bird's eye, an automatic film director, and free map exploration. */
import * as THREE from 'three';
import type { CameraMode, JourneyFrame, VehicleSpec } from '../contracts';
import { angleDelta, clamp, damp, hash2, lerp, lerpAngle, smooth, smoothstep } from '../core/math';

export interface RigSubject {
  frame: JourneyFrame; /** head of the traveller, world */ head: THREE.Vector3; heading: number;
  vehicle?: { spec: VehicleSpec; pos: THREE.Vector3; heading: number; speed: number; eye: THREE.Vector3; eyeHeading: number; mirror: boolean; /** vehicle space -> world */ world(l: readonly [number, number, number], out: THREE.Vector3): THREE.Vector3 } | null;
  pace: number; /** what is worth looking at on arrival */ target?: THREE.Vector3 | null; /** metres of the thing at `target` */ sight?: { tall?: number; size?: number }; /** a point of the road or track the vehicle comes along, while waiting for it */ comes?: THREE.Vector3 | null; /** the film is stopped: leave the view to the viewer */ still?: boolean; /** in an underpass: the point behind the traveller to look from */ low?: THREE.Vector3 | null; /** arrived so close that the sight does not fit into any picture from here */ steep?: boolean;
}
export interface RigWorld { ground(x: number, z: number): number; /** free part 0..1 of the way a -> b, walls and shelters */ clear(a: THREE.Vector3, b: THREE.Vector3): number; /** somebody stands between a and b */ folk?(a: THREE.Vector3, b: THREE.Vector3): boolean; /** among the leaves of a tree */ leafy?(p: THREE.Vector3): boolean }
/** what stands in the way of a view, in the space of the vehicle: half width, bottom, top, front, back */
type Box = readonly [number, number, number, number, number];
const FERRY: Box[] = [[5.75, -1, 4.7, -29, 29], [3.95, 4.7, 7.3, -19.8, 27.4]];
/** ferry promenade in ship space: along the ship over the traveller's shoulder, and back to the stern with the gulls */
const DECK = { fore: [[5.05, 6.5, 12.6], [5.25, 5.55, 7.4]], aft: [[5.15, 6.45, 5.3], [5.55, 5.7, 12.5]] } as const;
/** ways round an obstacle: turn left or right, then climb */
const DODGE: readonly (readonly [number, number])[] = [[0, 0], [0.3, 0], [-0.3, 0], [0.6, 0], [-0.6, 0], [0.95, 0], [-0.95, 0], [1.35, 0], [-1.35, 0], [1.8, 0], [-1.8, 0], [2.4, 0], [-2.4, 0], [0, 0.35], [0.5, 0.35], [-0.5, 0.35], [0, 0.75]];
/** and for a vehicle: the street behind it is always free, so straight behind, then over to its other side, and higher only when nothing else helps */
const CHASE: readonly (readonly [number, number])[] = [[0, 0], [0.22, 0], [0.42, 0], [0.62, 0], [0.84, 0], [0.42, 0.09], [0, 0.13], [0.84, 0.13], [0.42, 0.24], [0.42, 0.42]], SEHC = CHASE.map(([a, e]) => [-a, e] as const);
/** share of the last scene after which the camera leaves the traveller's side when the sight is too big from there */
export const OUT = 0.15;
interface Pose { p: THREE.Vector3; q: THREE.Quaternion; fov: number }
const UP = new THREE.Vector3(0, 1, 0), m = new THREE.Quaternion(), m4 = new THREE.Matrix4(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
/** stepping in through the door: filmed from the street until he stands in the aisle, the cabin would show only poles and the luggage shelf */
const entering = (s: RigSubject) => { const f = s.frame, L = f.avatar.local, k = f.vehicle?.kind; return f.phase === 'board' && f.avatar.inVehicle && !!L && !!s.vehicle && k !== 'ferry' && k !== 'taxi' && Math.abs(L[0]) > s.vehicle.spec.width / 2 - 0.6 && s.vehicle.spec.doors.some((d) => d.board && Math.abs(d.z - L[2]) < 0.9); };
const dir = (h: number, pitch = 0, o = new THREE.Vector3()) => o.set(Math.sin(h) * Math.cos(pitch), Math.sin(pitch), -Math.cos(h) * Math.cos(pitch));

export class CameraRig {
  mode: CameraMode = 'free'; reducedMotion = false;
  /** free/bird state: looks at `at` from distance `dist`, azimuth `yaw` (heading of the view), elevation `pitch` */
  readonly at = new THREE.Vector3(); dist = 900; yaw = 0.35; pitch = 0.62;
  private want = { x: 0, z: 0, dist: 900, yaw: 0.35, pitch: 0.62 }; private orbitYaw = 0; private orbitPitch = 0; private idle = 99; private zoom = 1; private birdH = 190;
  private yawS = 0; private distS = 5; private focus = new THREE.Vector3(); private fresh = true; private cur: Pose = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 50 }; private from: Pose | null = null; private fromRef = new THREE.Vector3(); private blend = 1; private blendT = 1.2;
  private shot = { n: -1, until: 0, kind: 0, anchor: new THREE.Vector3(), key: '' }; private filmT = 0; private bob = 0; private where = ''; private dodge = { a: 0, e: 0, wa: 0, we: 0, t: 0 }; private pull = 1; private boxes: { o: THREE.Vector3; c: number; s: number; b: Box }[] = []; private cab = { z: 0, x: 0, y: 0, side: 1 }; private trail: THREE.Vector3[] = []; private ptr = new Map<number, { x: number; y: number }>(); private pinch = 0; private twist = 0; private moved = 0; private ray = new THREE.Raycaster(); private flight = 0;
  onTap?: (x: number, y: number) => void;
  /** the picture is taken inside a cabin */ indoors = false; /** ... or from the deck of a ship */ aboard = false;

  constructor(readonly camera: THREE.PerspectiveCamera, private el: HTMLElement, private world: RigWorld) { this.bind(); }

  setMode(m: CameraMode) {
    if (m === this.mode) return; if (m === 'free') { this.at.copy(this.focus); this.want.x = this.at.x; this.want.z = this.at.z; this.want.dist = this.dist = clamp(this.camera.position.distanceTo(this.focus), 60, 900); this.want.yaw = this.yaw = Math.atan2(this.focus.x - this.camera.position.x, -(this.focus.z - this.camera.position.z)); this.want.pitch = this.pitch = 0.7; }
    this.mode = m; this.orbitYaw = this.orbitPitch = 0; this.idle = 99; this.shot.n = -1; this.shot.key = ''; this.where = ''; this.fresh = true; this.cut(1.3);
  }
  /** start a soft move from the current picture to whatever comes next */
  cut(seconds = 1.2) { if (this.reducedMotion) seconds = Math.min(seconds, 0.01); this.from = { p: this.camera.position.clone(), q: this.camera.quaternion.clone(), fov: this.camera.fov }; this.fromRef.copy(this.focus); this.blend = 0; this.blendT = seconds; }
  /** forget what the user dragged */
  recenter() { this.orbitYaw = this.orbitPitch = 0; this.zoom = 1; this.birdH = 190; if (this.mode !== 'free') this.cut(0.6); }
  hardCut() { this.from = null; this.blend = 1; this.fresh = true; this.where = ''; this.trail.length = 0; }
  /** fly the free camera to a place */
  flyTo(x: number, z: number, dist: number, o: { yaw?: number; pitch?: number; instant?: boolean } = {}) {
    const w = this.want; w.x = x; w.z = z; w.dist = dist; if (o.yaw !== undefined) w.yaw = this.yaw + angleDelta(this.yaw, o.yaw); if (o.pitch !== undefined) w.pitch = o.pitch; this.flight = 2.5;
    if (o.instant || this.reducedMotion) { this.at.set(x, this.world.ground(x, z), z); this.dist = dist; this.yaw = w.yaw; this.pitch = w.pitch; this.hardCut(); }
  }

  /** the camera of the film from above (src/tour): exactly this view, until the visitor drags the map */
  follow(v: { x: number; y: number; z: number; dist: number; yaw: number; pitch: number }) { const w = this.want; this.at.set(v.x, v.y, v.z); this.dist = v.dist; this.yaw = v.yaw; this.pitch = v.pitch; w.x = v.x; w.z = v.z; w.dist = v.dist; w.yaw = v.yaw; w.pitch = v.pitch; this.flight = 0; this.led = true; }
  private led = false;
  /** what `c` would see from there: for those who have to know the picture of a moment later */
  foresee(v: { x: number; y: number; z: number; dist: number; yaw: number; pitch: number }, c: THREE.PerspectiveCamera) { c.position.set(v.x, v.y, v.z).addScaledVector(dir(v.yaw, -Math.max(v.pitch, 0.12), v2), -v.dist); c.position.y = Math.max(c.position.y, this.world.ground(c.position.x, c.position.z) + 2); c.quaternion.setFromRotationMatrix(m4.lookAt(c.position, v1.set(v.x, v.y + 1.5, v.z), UP)); c.updateMatrixWorld(); c.projectionMatrix.copy(this.camera.projectionMatrix); }
  /** somebody took the map into the own hands */ onGrab?: () => void;

  // --- input -----------------------------------------------------------------------------
  private bind() {
    const e = this.el; e.style.touchAction = 'none';
    e.addEventListener('pointerdown', (a) => { e.setPointerCapture(a.pointerId); this.ptr.set(a.pointerId, { x: a.clientX, y: a.clientY }); this.pinch = 0; if (this.ptr.size === 1) this.moved = 0; });
    const up = (a: PointerEvent) => { if (this.ptr.size === 1 && this.moved < 6 && a.type === 'pointerup') this.onTap?.(a.clientX, a.clientY); this.ptr.delete(a.pointerId); this.pinch = 0; };
    e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up); e.addEventListener('contextmenu', (a) => a.preventDefault());
    e.addEventListener('pointermove', (a) => {
      const p = this.ptr.get(a.pointerId); if (!p) return; const dx = a.clientX - p.x, dy = a.clientY - p.y; p.x = a.clientX; p.y = a.clientY; this.moved += Math.abs(dx) + Math.abs(dy);
      if (this.ptr.size === 2) {
        const [u, v] = [...this.ptr.values()], d = Math.hypot(u.x - v.x, u.y - v.y), tw = Math.atan2(v.y - u.y, v.x - u.x);
        if (this.pinch) { this.scale(this.pinch / Math.max(d, 1)); if (this.mode === 'free') { this.want.yaw -= angleDelta(this.twist, tw); this.want.pitch = clamp(this.want.pitch + dy * 0.0025, 0.12, 1.5); this.pan(dx / 2, dy / 4); } else this.orbit(dx / 2, dy / 2); } this.pinch = d; this.twist = tw; return;
      }
      if (this.mode === 'free' && !(a.buttons & 2) && !a.ctrlKey && !a.shiftKey) this.pan(dx, dy); else this.orbit(dx, dy);
    });
    e.addEventListener('wheel', (a) => { a.preventDefault(); this.scale(Math.exp(clamp(a.deltaY, -240, 240) * 0.0013)); }, { passive: false });
  }
  private pan(dx: number, dy: number) { this.onGrab?.(); const k = (this.want.dist * 2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.el.clientHeight, f = dir(this.want.yaw), s = Math.max(0.35, Math.sin(this.want.pitch)); this.want.x += (Math.cos(this.want.yaw) * -dx * k) + (f.x * dy * k) / s; this.want.z += (Math.sin(this.want.yaw) * -dx * k) + (f.z * dy * k) / s; this.flight = 0; }
  private orbit(dx: number, dy: number) { this.idle = 0; this.onGrab?.(); if (this.mode === 'free') { this.want.yaw += dx * 0.005; this.want.pitch = clamp(this.want.pitch + dy * 0.004, 0.1, 1.5); } else { this.orbitYaw += dx * 0.0055 * (this.mode === 'fps' ? -0.6 : 1); this.orbitPitch = clamp(this.orbitPitch + dy * 0.004 * (this.mode === 'fps' ? 0.8 : 1), -0.9, 0.9); } }
  private scale(k: number) { this.onGrab?.(); if (this.mode === 'free') this.want.dist = clamp(this.want.dist * k, 14, 7000); else if (this.mode === 'bird') this.birdH = clamp(this.birdH * k, 45, 1500); else this.zoom = clamp(this.zoom * k, 0.55, 2.6); }
  key(code: string, dt: number) { const s = this.want.dist * 0.9 * dt; const f = dir(this.want.yaw); if (code === 'KeyW') { this.want.x += f.x * s; this.want.z += f.z * s; } if (code === 'KeyS') { this.want.x -= f.x * s; this.want.z -= f.z * s; } if (code === 'KeyA') { this.want.x -= -f.z * s; this.want.z -= f.x * s; } if (code === 'KeyD') { this.want.x += -f.z * s; this.want.z += f.x * s; } if (code === 'KeyQ') this.want.yaw -= dt; if (code === 'KeyE') this.want.yaw += dt; }

  // --- frame -----------------------------------------------------------------------------
  update(dt: number, s: RigSubject | null) {
    const t = this.cur, eyes = this.mode === 'fps' && !(s?.steep && s.frame.phaseT > OUT); this.idle += dt; if (this.ptr.size || s?.still) this.idle = Math.min(this.idle, 1); this.filmT += dt; this.indoors = this.aboard = false; { const p = s?.frame.avatar.inVehicle ? s.vehicle?.pos : null; this.deep = !!p && this.world.ground(p.x, p.z) - p.y > (this.deep ? 1.2 : 3); }
    if (!s || this.mode === 'free') this.free(dt, t);
    else {
      const jump = this.focus.distanceTo(s.head) > 25 + (s.vehicle?.speed ?? 2) * s.pace * dt * 2; this.focus.copy(s.head); if (jump || (s.frame.fade ?? 0) > 0.97) { this.fresh = true; this.trail.length = 0; } this.solids(s);
      if (this.idle > (this.mode === 'fps' ? 5 : 2.5)) { const k = damp(this.mode === 'fps' ? 0.9 : 1.4, dt); this.orbitYaw = lerpAngle(this.orbitYaw, 0, k); this.orbitPitch = lerp(this.orbitPitch, 0, k); }
      if (eyes) this.first(dt, s, t); else if (this.mode === 'bird' && !s.frame.underground) this.bird(dt, s, t); else if (this.mode === 'cinema' && !s.low) this.film(dt, s, t); else this.third(dt, s, t);
      if (this.fresh) this.fresh = false;
    }
    const c = this.camera, near = eyes || this.indoors || !!s?.frame.underground || !!s?.low;
    if (this.from && this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendT); const k = smooth(this.blend), off = v1.copy(this.focus).sub(this.fromRef); if (off.length() > 400) { off.set(0, 0, 0); this.blend = 1; }
      c.position.copy(this.from.p).add(off).lerp(t.p, k); c.quaternion.copy(this.from.q).slerp(t.q, k); c.fov = lerp(this.from.fov, t.fov, k); const g = this.world.ground(c.position.x, c.position.z) + 0.6; if (!near && c.position.y < g) c.position.y = g; if (this.blend >= 1) this.from = null;
    } else { c.position.copy(t.p); c.quaternion.copy(t.q); c.fov = t.fov; }
    if (c.aspect < 0.8 && !eyes) c.fov = Math.min(70, c.fov * 1.25);
    const h = c.position.y - this.world.ground(c.position.x, c.position.z); c.near = near ? 0.06 : clamp(h * 0.02, 0.15, 5); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  // --- what is in the way ------------------------------------------------------------------
  private solids(s: RigSubject) {
    this.boxes.length = 0; const v = s.vehicle, k = s.frame.vehicle?.kind; if (!v) return; const w = v.spec.width / 2, H = v.spec.height;
    for (const b of k === 'ferry' ? FERRY : v.spec.sections.map(([z0, z1]): Box => [w, 0, H, z0, z1])) { const o = v.world([0, 0, b[3]], new THREE.Vector3()), e = v.world([0, 0, b[4]], v1), L = Math.hypot(e.x - o.x, e.z - o.z) || 1; this.boxes.push({ o, c: -(o.z - e.z) / L, s: (o.x - e.x) / L, b }); }
  }
  /** free part 0..1 of the way a -> b before it enters the vehicle; a point inside counts as not free */
  private hull(a: THREE.Vector3, b: THREE.Vector3, grow = 0.25): number {
    let best = 1;
    for (const q of this.boxes) { // local frame of a section: z runs from its front end to its back end
      const [w, y0, y1, z0, z1] = q.b, L = z1 - z0, f = (p: THREE.Vector3): [number, number, number] => { const dx = p.x - q.o.x, dz = p.z - q.o.z; return [dx * q.c + dz * q.s, p.y - q.o.y, -dx * q.s + dz * q.c]; }, A = f(a), B = f(b); let t0 = 0, t1 = 1;
      for (const [i, lo, hi] of [[0, -w - grow, w + grow], [1, y0, y1 + grow], [2, -grow, L + grow]] as const) { const d = B[i] - A[i]; if (Math.abs(d) < 1e-6) { if (A[i] < lo || A[i] > hi) { t0 = 2; break; } continue; } const u = (lo - A[i]) / d, x = (hi - A[i]) / d; t0 = Math.max(t0, Math.min(u, x)); t1 = Math.min(t1, Math.max(u, x)); }
      if (t0 < t1) { if (t0 > 0 || t1 * a.distanceTo(b) > grow + 0.35) best = Math.min(best, t0); } // standing against the side or in the door: the way out is free
    }
    return best;
  }
  /** true when the traveller's vehicle hides a world point, for name plates */
  behindVehicle(p: THREE.Vector3): boolean { return this.boxes.length > 0 && this.hull(this.camera.position, p, 0) < 0.98; }
  /** Camera at distance D from `aim`, seen in direction yaw/el, led round walls, shelters and the vehicle. */
  private place(dt: number, s: RigSubject, t: Pose, aim: THREE.Vector3, yaw: number, el: number, D: number, o: { hull: boolean; see?: THREE.Vector3 | null; /** also keep shelters out of the picture beside the traveller */ wide?: boolean; /** other ways round an obstacle than DODGE */ ways?: typeof DODGE; rate?: number; pit?: number }) {
    const under = s.frame.underground /* halls are not on the map */ || this.deep, d = this.dodge, free = Math.abs(this.orbitYaw) + Math.abs(this.orbitPitch) < 0.02, at = (a: number, e: number, out: THREE.Vector3) => { out.copy(aim).addScaledVector(dir(yaw + a + this.orbitYaw, -clamp(el + e + this.orbitPitch, -0.2, 1.4), v2), -D); if (!under) out.y = Math.max(out.y, this.world.ground(out.x, out.z) + 0.45); if (pit) out.y = lerp(out.y, low(out), pit); return out; };
    // on the stairs up from a station the camera comes along through the passage below, not over the pavement
    const pit = o.pit ?? 0, low = (p: THREE.Vector3) => { const y = s.head.y - 1.65; return Math.max(this.world.ground(s.head.x, s.head.z) - 4.1, y - Math.hypot(p.x - s.head.x, p.z - s.head.z) * 0.64) + 1.95; };
    const way = (p: THREE.Vector3) => Math.min(under || pit > 0.5 ? 1 : this.world.clear(aim, p), o.hull ? this.hull(aim, p) : 1), pos = this.tmp;
    const side = (p: THREE.Vector3) => { if (!o.wide || under) return 0; const h = Math.atan2(aim.x - p.x, -(aim.z - p.z)); let c = this.world.folk?.(p, aim) ? 0.6 : 0; for (const k of [-1.7, 1.7]) { v2.set(aim.x + Math.cos(h) * k, aim.y, aim.z + Math.sin(h) * k); c += Math.min(this.world.clear(v2, p), this.world.clear(p, v2)) < 0.97 ? 0.45 : 0; if (this.world.folk?.(p, v2.lerp(aim, 0.5))) c += 0.2; } return c; };
    const lens = (p: THREE.Vector3) => { if (under || pit > 0.5) return 0; const h = Math.atan2(aim.x - p.x, -(aim.z - p.z)), r = o.ways ? 1.8 : 0.9; let c = 0; for (const k of [-r, r]) c += 1 - this.world.clear(p, v2.set(p.x + Math.cos(h) * k, p.y, p.z + Math.sin(h) * k)); return c * 0.5; }; // a wall right beside the lens fills half of the picture
    const leaf = (k: number) => (this.world.leafy!(v1.lerpVectors(aim, pos, k)) ? 0.22 : 0); // trees in the way sink (street/trees.ts), better if none has to
    if ((d.t -= dt) <= 0 || this.fresh) {
      d.t = 0.18; let best = Infinity, wa = d.wa, we = d.we; if (free) for (const [a, e] of o.ways ?? DODGE) { const c = way(at(a, e, pos)), k = Math.abs(a) * (o.ways ? 0.3 : 0.5) + Math.abs(e) * (o.ways ? 1.6 : 0.8) + (this.fresh ? 0 : Math.abs(a - d.wa) * 0.18 + Math.abs(e - d.we) * 0.2) + (c < 0.98 ? 0.7 + (1 - c) * 2.6 : 0) + (o.see && this.world.clear(pos, o.see) < 0.9 ? 0.8 : 0) + side(pos) + lens(pos) + (o.ways && this.world.leafy ? leaf(1) + leaf(0.8) + leaf(0.6) : 0); if (k < best) { best = k; wa = a; we = e; } if (best < 0.12) break; }
      d.wa = wa; d.we = we;
    }
    const k = this.fresh ? 1 : damp((o.rate ?? 2.4) * clamp(s.pace, 1, 3), dt); const da = (d.wa - d.a) * k, mx = this.fresh ? 9 : o.ways ? 1.2 * dt /* round a long vehicle, far out */ : Math.max(0.7 * dt, 2.6 * dt - this.turned) /* both turns together stay below what an eye follows */; d.a += clamp(da, -mx, mx); d.e = lerp(d.e, d.we, k); at(d.a, d.e, pos);
    const c = way(pos); this.pull = this.fresh ? c : lerp(this.pull, c, damp(c < this.pull ? 7 : 1.8, dt)); /* the hole in the wall covers the moment it takes to close up */ const f = this.pull > 0.99 ? 1 : Math.max(Math.min(1, 0.9 / D), this.pull - 0.3 / D); t.p.lerpVectors(aim, pos, f); if (!under && !pit && D < 9) t.p.y += (1 - f) * 0.5; /* close behind him: over his shoulder, not at his back */ if (!under && !pit) t.p.y = Math.max(t.p.y, this.world.ground(t.p.x, t.p.z) + 0.4);
  }
  private tmp = new THREE.Vector3(); private aim = new THREE.Vector3(); /** the vehicle is in a road tunnel: the view goes along on board, over the hill there is only grass */ private deep = false;
  /** the set changed: cut when a cabin wall would be in the way, else a soft move */
  private stage(key: string, wall: boolean) { if (key === this.where) return; const was = this.where; this.where = key; this.fresh = true; if (!was) return; if (wall) { this.from = null; this.blend = 1; } else this.cut(was === 'low' || key === 'low' ? 1.9 : 1.1); }
  private look(t: Pose, at: THREE.Vector3) { t.q.setFromRotationMatrix(m4.lookAt(t.p, at, UP)); }

  private free(dt: number, t: Pose) {
    const w = this.want, k = damp(this.flight > 0 ? 2.4 : 11, dt); this.flight -= dt; const g = this.led ? this.at.y : this.world.ground(this.at.x, this.at.z); this.led = false;
    this.at.x = lerp(this.at.x, w.x, k); this.at.z = lerp(this.at.z, w.z, k); this.at.y = lerp(this.at.y, g, damp(5, dt)); this.dist = Math.exp(lerp(Math.log(this.dist), Math.log(w.dist), k)); this.yaw = lerpAngle(this.yaw, w.yaw, k); this.pitch = lerp(this.pitch, w.pitch, k); this.focus.copy(this.at);
    const lim = Math.max(this.pitch, 0.12); t.p.copy(this.at).addScaledVector(dir(this.yaw, -lim, v2), -this.dist); t.p.y = Math.max(t.p.y, this.world.ground(t.p.x, t.p.z) + 2); t.fov = 45; this.look(t, v1.copy(this.at).setY(this.at.y + 1.5));
  }

  private third(dt: number, s: RigSubject, t: Pose) {
    const f = s.frame, v = s.vehicle, enters = entering(s), inside = f.avatar.inVehicle && !!v && !enters, kind = f.vehicle?.kind, ride = f.phase === 'ride' || f.phase === 'dwell', seated = inside && ride && f.avatar.speed === 0 && f.avatar.anim !== 'idle', aim = this.aim, pace = clamp(s.pace, 1, 3);
    if (inside && kind !== 'taxi' && (!seated || f.underground || this.deep)) { this.stage('cabin', true); return this.cabin(dt, s, t, kind === 'ferry'); }
    if (seated && kind === 'ferry' && this.zoom < 1.35) { const aft = f.phase === 'ride' && f.phaseT > 0.42 && f.phaseT < 0.74; this.stage(aft ? 'aft' : 'fore', this.where === 'cabin'); return this.deck(s, t, aft); }
    if (inside && (ride || kind === 'taxi') && f.phase !== 'board') { // chase shot of the vehicle, three-quarter from behind on the open side of the street
      this.stage('chase', this.where === 'cabin'); const L = Math.min(v.spec.length, 34), long = v.spec.length > 50; this.turn(dt, v.heading, 1.6 * pace); aim.copy(s.head).lerp(v.pos, v.spec.length > 40 ? 0.25 : 0.7); aim.y = v.pos.y + v.spec.height * 0.62;
      const slim = this.camera.aspect < 0.8 /* upright phone: more from behind and from farther away */, D = this.reach(dt, (slim ? 1.3 : 1) * (long ? 26 : 7 + L * 0.72) * (kind === 'ferry' ? this.zoom / 1.2 : this.zoom)); this.place(dt, s, t, aim, this.yawS - (v.mirror ? -1 : 1) * (slim ? 0.24 : 0.42), Math.atan2((kind === 'taxi' ? 2.1 : 3.2) + L * 0.13, 7 + L * 0.72), D, { hull: false, ways: v.mirror ? SEHC : CHASE, rate: 1.6 }); t.fov = 48; this.look(t, v2.copy(aim).setY(aim.y + t.p.distanceTo(aim) * (slim ? 0.02 : 0.115 - L * 0.0028))); return; // below the middle, but the end of a tram stays in the picture: the street ahead and the skyline above it
    }
    if (s.low) { this.stage('low', false); const k = this.fresh ? 1 : damp(5 * pace, dt); this.lowP.lerpVectors(this.fresh ? s.low : this.lowP, s.low, k); t.p.copy(this.lowP); t.fov = clamp(60 * this.zoom, 40, 76); this.gaze(t, aim.copy(s.head).setY(s.head.y - 0.2)); return; }
    if (f.phase === 'arrive') { this.stage(s.steep && f.phaseT > OUT ? 'whole' : 'arrive', !!s.steep); return this.arrive(dt, s, t); }
    const stop = !!s.comes && !inside && (f.phase === 'wait' || f.phase === 'gate' || f.phase === 'board' || (kind === 'taxi' && !!v)), run = clamp((f.avatar.speed * s.pace - 1.5) / 5, 0, 1); this.stage(f.phase === 'alight' || !stop ? 'walk' : 'stop', this.where === 'cabin'); aim.copy(s.head); aim.y -= 0.16;
    let yaw = s.heading; if (stop) { const h = Math.atan2(s.comes!.x - s.head.x, -(s.comes!.z - s.head.z)); yaw += f.underground ? clamp(angleDelta(yaw, h), -1.15, 1.15) * (f.phase === 'board' ? 0.4 : 0.82) : clamp(angleDelta(yaw, h), -1.57, 1.57) * (f.phase === 'board' && kind !== 'taxi' ? 0.55 : 1.09); } // the traveller and the road the vehicle comes along; in the street from the kerb: shelter on one side, the bus on the other, and round behind him when he gets in
    this.turn(dt, yaw, 2.6 * pace); const D = this.reach(dt, (stop ? 4.7 : 3.5 + run * 1.3) * this.zoom), lane = stop || inside || f.underground || f.phase === 'alight' ? 0 : this.lane(dt, s); aim.x += Math.cos(this.yawS) * lane; aim.z += Math.sin(this.yawS) * lane;
    this.place(dt, s, t, aim, this.yawS, stop ? 0.13 : Math.atan2(0.55 + run * 0.25, 3.5 + run * 1.3), D, { hull: !inside && f.phase !== 'board' /* he stands in the door: no way to pull the camera in and out again */, wide: stop || f.phase === 'alight', pit: f.phase === 'ascend' && !f.underground ? smoothstep(0.35, 1.7, this.world.ground(s.head.x, s.head.z) - s.head.y + 1.65) : 0 }); t.fov = 52;
    v2.copy(aim); if (!f.avatar.inVehicle) v2.addScaledVector(dir(this.yawS), (stop ? 0.9 : 1.2) * clamp(Math.cos(this.orbitYaw + (stop ? 0 : this.dodge.a)), 0, 1) * clamp(t.p.distanceTo(aim) / 3.2 - 0.2, 0, 1)); // a little ahead of the traveller, but never so that he leaves the picture
     this.look(t, v2);
  }
  private lowP = new THREE.Vector3(); private tilt = 0; private side = { v: 0, want: 0, t: 0 };
  /** metres to the right: in a narrow street the camera moves over to the free side and looks along the middle, instead of brushing along a wall */
  private lane(dt: number, s: RigSubject): number {
    const q = this.side, W = 2.4; if ((q.t -= dt) <= 0 || this.fresh) {
      q.t = 0.2; const c = Math.cos(this.yawS), n = Math.sin(this.yawS), free = (k: number) => { let m = 1; for (const b of [0, 2.6]) { v1.set(s.head.x - n * b, s.head.y, s.head.z + c * b); m = Math.min(m, this.world.clear(v1, v2.set(v1.x + c * k, v1.y, v1.z + n * k))); } return m * W; }, most = this.camera.aspect < 0.8 ? 0.28 : 0.85; q.want = clamp((free(W) - free(-W)) * 0.5, -most, most);
    } return (q.v = this.fresh ? q.want : lerp(q.v, q.want, damp(1.5, dt)));
  }
  private turned = 0; private turn(dt: number, yaw: number, rate: number) { const d = this.fresh ? 0 : clamp(angleDelta(this.yawS, yaw) * damp(rate, dt), -Math.min(rate, 2.3) * dt, Math.min(rate, 2.3) * dt); this.turned = Math.abs(d); this.yawS = this.fresh ? yaw : this.yawS + d; } // never faster than an eye can follow
  private reach(dt: number, D: number) { return (this.distS = this.fresh ? D : lerp(this.distS, D, damp(2.2, dt))); }
  /** the viewer's drag turns the head instead of moving the camera, where there is no room to move */
  private gaze(t: Pose, at: THREE.Vector3) { v2.copy(at).sub(t.p); const h = Math.atan2(v2.x, -v2.z) - this.orbitYaw, p = Math.atan2(v2.y, Math.hypot(v2.x, v2.z)) + this.orbitPitch; this.look(t, v2.copy(t.p).add(dir(h, clamp(p, -1.3, 1.3), v1))); }

  /** Inside a vehicle on the way to the seat or the door: from the middle of the aisle, a few steps away. On board a ship: on the way the traveller came. */
  private cabin(dt: number, s: RigSubject, t: Pose, ship: boolean) {
    const f = s.frame, v = s.vehicle!, L = f.avatar.local ?? [0, v.spec.floor, 0], c = this.cab, still = f.avatar.speed === 0; let k = this.fresh ? 1 : damp(2.6 * clamp(s.pace, 1, 3), dt); this.indoors = true; t.fov = clamp(62 * this.zoom, 40, 78);
    if (ship) {
      const here = this.aim.set(L[0], L[1], L[2]), T = this.trail; if (!T.length || T[T.length - 1].distanceTo(here) > 0.2) T.push(here.clone()); let need = 2.7, at = T.length - 1; const p = this.tmp.copy(here); while (at >= 0 && need > 0) { const d = p.distanceTo(T[at]); if (d >= need) { p.lerp(T[at], need / d); need = 0; } else { p.copy(T[at]); need -= d; at--; } } if (at > 1) T.splice(0, at - 1);
      if (need > 0) { const h = (f.avatar.localHeading ?? 0); p.x -= Math.sin(h) * need; p.z += Math.cos(h) * need; p.x = clamp(p.x, -5.3, 5.3); }
      c.x = lerp(c.x, p.x, k); c.y = lerp(c.y, p.y + 1.7, k); c.z = lerp(c.z, p.z, k); v.world([c.x, c.y, c.z], t.p); this.gaze(t, this.aim.copy(s.head).setY(s.head.y - 0.12)); return;
    }
    const sec = v.spec.sections.find(([a, b]) => L[2] >= a && L[2] <= b) ?? v.spec.sections[0], lo = sec[0] + 1.3, hi = sec[1] - 1.3, sits = still && f.avatar.anim === 'sit', face = sits ? Math.cos(f.avatar.localHeading ?? 0) : 0, gap = sits ? 1.55 : still ? 2.0 : 2.5; if (this.fresh) c.side = 1; const was = c.side, seat = v.spec.ride;
    if (Math.abs(face) > 0.5) c.side = face > 0 ? -1 : 1; // seated: from the front, the backs of the seats would hide him
    else if (f.phase === 'board' && seat.sit && Math.abs(Math.cos(seat.heading)) > 0.5) c.side = Math.cos(seat.heading) > 0 ? -1 : 1; // on the way there already, as soon as there is room
    if (c.side > 0 ? L[2] + gap > hi && L[2] - gap >= lo : L[2] - gap < lo) c.side = -c.side;
    if (c.side !== was && !this.fresh) { this.from = null; this.blend = k = 1; } // to his other side with a cut, not through him
    c.z = lerp(c.z, clamp(L[2] + c.side * gap, lo, hi), k); c.x = lerp(c.x, -0.3 * Math.sign(Math.abs(L[0]) > 0.5 ? L[0] : seat.pos[0] * (v.mirror ? -1 : 1)) /* past the poles in the middle of the aisle */, k); c.y = lerp(c.y, L[1] + 1.7, k); v.world([c.x, c.y, c.z], t.p); this.gaze(t, this.aim.copy(s.head).setY(s.head.y - 0.14));
  }
  private deck(s: RigSubject, t: Pose, aft: boolean) { this.aboard = true; const d = aft ? DECK.aft : DECK.fore; s.vehicle!.world(d[0], t.p); t.fov = clamp(54 * this.zoom, 34, 74); this.gaze(t, s.vehicle!.world(d[1], this.aim)); }

  /** Over the shoulder towards the sight, then back and up to where the whole of it is in the picture, the traveller small in front of it. Where he stands too close for that, a cut: on the way back there would only be bare wall and the houses behind him. */
  private arrive(dt: number, s: RigSubject, t: Pose) {
    const T = s.target, aim = this.aim.copy(s.head), g = clamp((s.frame.phaseT - (s.steep ? OUT : 0.3)) / 0.62, 0, 1), u = smooth(g), dx = T ? T.x - s.head.x : 0, dz = T ? T.z - s.head.z : 0, far = Math.hypot(dx, dz), slim = this.camera.aspect < 0.8; aim.y -= 0.16;
    const tall = Math.max(s.sight?.tall ?? 12, 8), wide = clamp(s.sight?.size ?? 40, 12, 420), base = T ? this.world.ground(T.x, T.z) : 0, close = !T || far < Math.min(12, wide * 0.2 + 3); // already in the middle of it: no direction to look in
    this.turn(dt, close ? s.heading : Math.atan2(dx, -dz), 2.6); const top = this.top.set(T?.x ?? 0, base + tall * 0.92, T?.z ?? 0); this.distS = 3.6 * this.zoom; this.place(dt, s, t, aim, this.yawS + 0.2, 0.03, this.distS, { hull: true, see: close ? null : top });
    // the head in the lower third, the top of the sight below the upper edge, as far as the lens allows
    if (close) { t.fov = 54; this.look(t, v2.copy(aim).setY(aim.y + 0.5)); }
    else {
      const low = Math.atan2(aim.y - 0.75 - t.p.y, Math.max(Math.hypot(t.p.x - aim.x, t.p.z - aim.z), 0.5)), high = Math.atan2(top.y - t.p.y, Math.max(1, Math.hypot(top.x - t.p.x, top.z - t.p.z))); t.fov = clamp(((high - low) * 180) / Math.PI + 7, 44, 66);
      const half = (t.fov * Math.PI) / 360, yaw = Math.atan2(T!.x - t.p.x, -(T!.z - t.p.z)), own = Math.atan2(aim.x - t.p.x, -(aim.z - t.p.z)); this.look(t, v2.copy(t.p).add(dir(yaw + clamp(angleDelta(yaw, own), -0.9, 0.9) * 0.45, clamp(Math.min((low + high) / 2, low + half * 0.62 /* above the player, which covers the lower edge */), -0.9, 1.1), v1)));
    }
    if (!T || g <= 0) { this.view.ok = false; return; }
    const V = this.view, lens = 46; if (!V.ok || this.fresh) { // the best place to look from: on the traveller's side, the whole sight free of walls and trees, rather from below than from above
      V.ok = true; const across = Math.tan((lens * (slim ? 1.25 : 1) * Math.PI) / 360) * Math.min(this.camera.aspect, 1.9), R = clamp(Math.max(tall * 1.65 /* room for its name above it */, (wide * 0.58) / across, far * 1.1 + 12), 34, 620), h0 = close ? s.heading + Math.PI : Math.atan2(s.head.x - T.x, -(s.head.z - T.z)), mid = this.tmp.set(T.x, base + tall * 0.5, T.z), part = (k: number) => v1.set(T.x, base + tall * k, T.z); let best = Infinity;
      for (const e of [0.04, 0.15, 0.28, 0.42, 0.6, 0.85]) for (const a of [0, 0.35, -0.35, 0.75, -0.75, 1.2, -1.2, 1.8, -1.8, 2.6, -2.6]) {
        const p = v2.copy(mid).addScaledVector(dir(h0 + a, e, v1), R); p.y = Math.max(p.y, this.world.ground(p.x, p.z) + 3); let k = Math.abs(a) * 0.45 + Math.abs(e - 0.15) * 1.1; if (k >= best) continue;
        for (const [q, w] of [[0.18, 0.55], [0.5, 0.7], [0.9, 0.9]] as const) if (this.world.clear(part(q), p) < 0.97 /* seen from the sight, whose own walls do not count */) k += w; if (this.world.clear(p, v1.set(s.head.x, s.head.y + 0.4, s.head.z)) < 0.9) k += 0.2; if (this.world.clear(v1.copy(p).setY(p.y + 60), p) < 0.99) k += 3;
        if (this.world.leafy) for (const q of [0, 0.08, 0.2, 0.35, 0.55, 0.75]) if (this.world.leafy(v1.lerpVectors(p, mid, q))) k += q ? 0.12 : 1; if (k < best) { best = k; V.p.copy(p); }
      }
    }
    const drift = this.reducedMotion ? 0 : Math.sin(this.filmT * 0.12) * 0.12, C = this.tmp.set(T.x, base + tall * 0.54, T.z), d = V.p.distanceTo(C) * clamp(this.zoom, 0.55, 1.6), h = Math.atan2(C.x - V.p.x, -(C.z - V.p.z)) + drift + this.orbitYaw, e = clamp(Math.asin(clamp((V.p.y - C.y) / Math.max(d, 1), -0.95, 0.95)) + this.orbitPitch, -0.35, 1.4), P = v1.copy(C).addScaledVector(dir(h, -e, v2), -d); P.y = Math.max(P.y, this.world.ground(P.x, P.z) + 2);
    C.lerp(v2.set(s.head.x, C.y, s.head.z), close ? 0 : 0.18); const q0 = this.q.copy(t.q); if (s.steep) { t.p.copy(P).lerp(C, this.reducedMotion ? 0 : 0.2 * (1 - u)); t.p.y = Math.max(t.p.y, this.world.ground(t.p.x, t.p.z) + 2); this.look(t, C); t.fov = lens; return; } // on with a slow step back
    t.p.lerp(P, u); t.p.y += Math.sin(u * Math.PI) * Math.min(30, d * 0.12); this.look(t, C); t.q.slerpQuaternions(q0, m.copy(t.q), smooth(clamp(u * 1.6, 0, 1))); t.fov = lerp(t.fov, lens, u);
  }
  private view = { ok: false, p: new THREE.Vector3() }; private q = new THREE.Quaternion();
  private top = new THREE.Vector3();

  private first(dt: number, s: RigSubject, t: Pose) {
    const f = s.frame, v = s.vehicle, seated = f.avatar.inVehicle && v && (f.phase === 'ride' || f.phase === 'dwell') && f.avatar.speed === 0 && f.avatar.anim !== 'idle'; let h: number, pitch = -0.03; const place = seated ? 'seat' : 'eye'; if (this.where && this.where !== place && !this.fresh && this.blend >= 1) this.cut(0.9); /* from the last step to the seat without a jump */ this.where = place; this.indoors = f.avatar.inVehicle && !(f.vehicle?.kind === 'ferry' && seated);
    if (seated) { t.p.copy(v.eye); h = v.heading + this.glance(s) * (v.mirror ? -1 : 1); }
    else { t.p.copy(s.head); h = s.heading; if (f.avatar.speed > 0 && !this.reducedMotion) { this.bob += dt * clamp(f.avatar.speed * s.pace, 0, 5) * 2.4; t.p.y += Math.sin(this.bob * 2) * 0.018; t.p.x += Math.cos(this.bob) * 0.012; } if (f.phase === 'arrive' && s.target) { h = Math.atan2(s.target.x - s.head.x, -(s.target.z - s.head.z)); pitch = Math.atan2(s.target.y - s.head.y, Math.hypot(s.target.x - s.head.x, s.target.z - s.head.z)) * 0.7; } if (f.phase === 'wait' && s.comes && !f.underground) h += clamp(angleDelta(h, Math.atan2(s.comes.x - s.head.x, -(s.comes.z - s.head.z))), -1, 1) * (f.avatar.anim === 'phone' ? (this.camera.aspect < 0.8 ? 0.08 : 0.3) : 0.75); /* up the road, where it will come from */ if (f.phase === 'wait' && v && !f.underground) h += clamp(angleDelta(h, Math.atan2(v.pos.x - t.p.x, -(v.pos.z - t.p.z))), -1.3, 1.3) * smooth(clamp(1.2 - t.p.distanceTo(v.pos) / 90, 0, 1)); }
    const tilt = f.avatar.anim === 'stairsDown' ? -0.3 : f.avatar.anim === 'stairsUp' ? 0.1 : 0; /* eyes on the steps */ this.tilt = this.fresh ? pitch + tilt : lerp(this.tilt, pitch + tilt, damp(2.2, dt)); pitch = this.tilt;
    this.yawS = this.fresh ? h : this.yawS + clamp(angleDelta(this.yawS, h) * damp(seated ? 5 : 3.4 * clamp(s.pace, 1, 3), dt), -2.3 * dt, 2.3 * dt) /* a head does not whip round */; t.fov = clamp(68 * this.zoom, 38, 80); this.look(t, v2.copy(t.p).add(dir(this.yawS + this.orbitYaw, clamp(pitch + this.orbitPitch, -1.3, 1.3), v1)));
  }

  /** where a passenger looks, to the right of straight ahead: down the car to the driver and the street in front, the window beside him at the edge of the picture */
  private glance(s: RigSubject): number {
    const k = s.frame.vehicle?.kind, r = s.vehicle!.spec.ride, slim = this.camera.aspect < 0.8, sway = this.reducedMotion ? 0 : Math.sin(this.filmT * 0.21) * 0.07;
    if (k === 'ferry') return r.heading * 0.72 * (slim ? 0.55 : 1); if (k === 'taxi') return slim ? 0.04 : 0.16; if (k === 'funicular') return 0.12;
    return (slim ? (k === 'bus' ? -0.08 /* along the aisle: the door would fill the narrow picture */ : 0.07) : 0.22) + sway * 0.6;
  }

  private bird(dt: number, s: RigSubject, t: Pose) {
    const v = s.vehicle, ride = s.frame.avatar.inVehicle && v, T = s.frame.phase === 'arrive' ? s.target : null, off = T ? Math.hypot(T.x - s.head.x, T.z - s.head.z) : 0; let H = this.birdH; if (T && off < 500) H = Math.max(H * 0.75, off * 1.5 + T.y - s.head.y); if (ride) H = Math.max(H, lerp(150, 420, clamp((v.speed * s.pace) / 140, 0, 1))); this.distS = this.fresh ? H : lerp(this.distS, H, damp(1.1, dt));
    const yaw = s.heading; this.yawS = this.fresh ? yaw : this.yawS + angleDelta(this.yawS, yaw) * damp(0.55, dt); const el = clamp(0.98 + this.orbitPitch, 0.35, 1.5); v1.copy(s.head).addScaledVector(dir(this.yawS), this.distS * 0.12); if (T && off < 500) v1.lerp(v2.set(T.x, s.head.y, T.z), 0.5);
    t.p.copy(v1).addScaledVector(dir(this.yawS + this.orbitYaw, -el, v2), -this.distS); t.p.y = Math.max(t.p.y, this.world.ground(t.p.x, t.p.z) + 20); t.fov = 42; this.look(t, v1);
  }

  /** a small repertoire of shots, changed every few seconds of film or when the action changes */
  private film(dt: number, s: RigSubject, t: Pose) {
    const f = s.frame, v = s.vehicle, kind = f.vehicle?.kind, inside = f.avatar.inVehicle && !!v && !entering(s), seated = inside && (f.phase === 'ride' || f.phase === 'dwell') && f.avatar.speed === 0 && f.avatar.anim !== 'idle', q = this.shot, pace = clamp(s.pace, 1, 3);
    const key = f.underground || this.deep || (inside && !seated && kind !== 'taxi') ? 'set' : f.phase === 'arrive' ? 'arrive' : inside ? 'ride' : f.phase === 'alight' ? 'off' : f.phase === 'wait' || f.phase === 'board' || (f.phase === 'gate' && !!s.comes) ? 'stop' : 'walk';
    if (key === 'set' || key === 'arrive') { if (q.key !== key) { q.key = key; this.where = ''; this.fresh = true; this.from = null; this.blend = 1; } return this.third(dt, s, t); }
    const c = inside ? v!.pos : s.head, hd = inside ? v!.heading : s.heading;
    if (this.fresh || this.filmT > q.until || q.key !== key || (q.kind === 2 && (q.anchor.distanceTo(c) > (inside ? (kind === 'ferry' ? 190 : 95) : 24) || this.hull(q.anchor, q.anchor, 0.3) < 1))) { q.n = q.key === key ? q.n + 1 : key === 'ride' || key === 'walk' ? Math.max(0, q.n) : 0; q.key = key; this.fresh = true; this.from = null; this.blend = 1; this.nextShot(s, key, c, hd); }
    const L = inside ? Math.min(v!.spec.length, 58) : 1, age = 1 - clamp((q.until - this.filmT) / 8, 0, 1); this.turn(dt, hd, 1.8 * pace); v1.copy(c); if (inside) v1.y += v!.spec.height * 0.5; else v1.y -= 0.35; const aim = this.aim.copy(v1); t.fov = 42;
    const put = (yaw: number, el: number, d: number) => { this.place(dt, s, t, aim, yaw, el, d * this.zoom, { hull: !inside, ways: inside && kind !== 'ferry' ? (v!.mirror ? SEHC : CHASE) : undefined }); this.look(t, aim); };
    if (q.kind === 0) put(this.yawS - 0.5 + age * 0.3, 0.2, inside ? 9 + L : 5.5);                   // drifting chase
    else if (q.kind === 1) put(this.yawS + 0.7 + age * 0.5, 0.75 - age * 0.25, inside ? 30 + L : 15);  // crane
    else if (q.kind === 3) put(this.yawS + Math.PI - 0.55, 0.12, inside ? 12 + L * 0.8 : 6);          // leading the subject
    else if (q.kind === 4) { if (kind === 'ferry') { this.deck(s, t, (q.n & 1) === 0); } else this.cabin(dt, s, t, false); } // with the traveller on board
    else if (q.kind === 5) put(this.yawS + 1.45, 0.05, 4.2);                                           // side tracking
    else { // from a fixed spot: at the kerb, or on the platform with a slow push in
      t.p.copy(q.anchor); const d = aim.distanceTo(t.p); if (inside) { const w = Math.abs(Math.sin(hd - Math.atan2(aim.x - t.p.x, -(aim.z - t.p.z)))) * v!.spec.length + v!.spec.width * 2.5; t.fov = clamp((Math.atan((w * 0.62) / Math.max(d - w * 0.2, 8) / Math.min(this.camera.aspect, 2)) * 360) / Math.PI, 16, 58); /* as long as it looks from here */ } else { t.fov = clamp((2 * Math.atan(1.95 / d) * 180) / Math.PI - age * 5, 24, 54); if (key === 'stop' && s.comes) aim.addScaledVector(v2.copy(s.comes).sub(s.head).setY(0).normalize(), 0.9); aim.addScaledVector(dir(s.heading), key === 'stop' ? 0.35 : 0); } this.gaze(t, aim);
    }
  }
  private nextShot(s: RigSubject, key: string, c: THREE.Vector3, hd: number) {
    const q = this.shot, kind = s.frame.vehicle?.kind, r = hash2(q.n, Math.round(s.frame.t / 7)), g = (p: THREE.Vector3) => this.world.ground(p.x, p.z), from = this.aim.copy(c).setY(c.y + (key === 'ride' ? 0.5 : -0.2)), ok = (p: THREE.Vector3, hull: boolean) => Math.min(this.world.clear(from, p), hull ? this.hull(from, p) : 1) > 0.97 && (key === 'ride' || !this.world.folk?.(p, from));
    if (key === 'stop' || key === 'off') { // beside the traveller on the pavement: the vehicle comes up behind, he gets in; or he steps out towards the camera
      q.until = this.filmT + (key === 'off' ? 7 : 24); q.kind = 2; const along = key === 'stop' && s.comes ? Math.atan2(c.x - s.comes.x, -(c.z - s.comes.z)) : s.vehicle ? s.vehicle.heading : hd + Math.PI / 2, back = key === 'stop' ? hd + Math.PI : hd; // `back` leads away from the road in both cases
      for (const [a, b, h] of key === 'stop' ? [[5.6, 0.5, 0.05], [6.6, -0.1, 0.05], [4.6, 1.4, 0.1], [7.5, 1.6, 0.4], [-5.2, 0.6, 0.05], [-6.5, 1.8, 0.3], [3.2, 4.6, 0.3], [-3.2, 4.6, 0.3], [2.5, 0.4, 0.2]] : [[4.2, 3.4, 0], [-4.2, 3.4, 0], [2.4, 4.8, 0], [-2.4, 4.8, 0], [5.4, 1.6, 0.1], [-5.4, 1.6, 0.1], [1.2, 3.2, 0.3], [-1.2, 3.2, 0.3]]) { q.anchor.copy(c).addScaledVector(dir(along, 0, v2), a).addScaledVector(dir(back, 0, v2), b); q.anchor.y = Math.max(g(q.anchor) + 0.6, c.y - 0.3 + h); if (ok(q.anchor, true)) return; } q.kind = 0; return;
    }
    const ride = key === 'ride', list = !ride ? [0, 2, 1, 5] : kind === 'taxi' ? [0, 2, 3, 1] : kind === 'ferry' ? [4, 2, 1, 4, 0, 3] : [0, 2, 3, 4, 1]; q.kind = list[q.n % list.length]; q.until = this.filmT + 6 + r * 4; if (q.kind !== 2) return;
    const wide = kind === 'ferry' ? 26 : ride ? 7.5 : 3, side = (r > 0.5 ? 1 : -1) * wide, fwd = ride ? clamp((s.vehicle?.speed ?? 0) * s.pace * 2.6, kind === 'ferry' ? 60 : 28, kind === 'ferry' ? 130 : 64) : 9;
    for (let k = 0; k < 6; k++) { const sd = side * (k % 2 ? -1 : 1) * (1 - (k >> 1) * 0.25); q.anchor.copy(c).addScaledVector(dir(hd, 0, v2), fwd).add(v2.set(Math.cos(hd) * sd, 0, Math.sin(hd) * sd)); q.anchor.y = Math.max(g(q.anchor), kind === 'ferry' ? c.y : -1e9) + (ride ? 1.7 : 1.1) + r; if (ok(q.anchor, false)) return; } q.kind = 0;
  }
}
