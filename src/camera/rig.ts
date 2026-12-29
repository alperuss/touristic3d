/** All cameras: third person, first person, bird's eye, an automatic film director, and free map exploration. */
import * as THREE from 'three';
import type { CameraMode, JourneyFrame, VehicleSpec } from '../contracts';
import { angleDelta, clamp, damp, hash2, lerp, lerpAngle, smooth } from '../core/math';

export interface RigSubject {
  frame: JourneyFrame; /** head of the traveller, world */ head: THREE.Vector3; heading: number;
  vehicle?: { spec: VehicleSpec; pos: THREE.Vector3; heading: number; speed: number; eye: THREE.Vector3; eyeHeading: number; mirror: boolean } | null;
  pace: number; /** what is worth looking at on arrival */ target?: THREE.Vector3 | null;
}
export interface RigWorld { ground(x: number, z: number): number; /** free part 0..1 of the way a -> b */ clear(a: THREE.Vector3, b: THREE.Vector3): number }
interface Pose { p: THREE.Vector3; q: THREE.Quaternion; fov: number }
const UP = new THREE.Vector3(0, 1, 0), m4 = new THREE.Matrix4(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3();
const dir = (h: number, pitch = 0, o = new THREE.Vector3()) => o.set(Math.sin(h) * Math.cos(pitch), Math.sin(pitch), -Math.cos(h) * Math.cos(pitch));

export class CameraRig {
  mode: CameraMode = 'free'; reducedMotion = false;
  /** free/bird state: looks at `at` from distance `dist`, azimuth `yaw` (heading of the view), elevation `pitch` */
  readonly at = new THREE.Vector3(); dist = 900; yaw = 0.35; pitch = 0.62;
  private want = { x: 0, z: 0, dist: 900, yaw: 0.35, pitch: 0.62 }; private orbitYaw = 0; private orbitPitch = 0; private idle = 99; private zoom = 1; private birdH = 190;
  private yawS = 0; private distS = 5; private focus = new THREE.Vector3(); private fresh = true; private cur: Pose = { p: new THREE.Vector3(), q: new THREE.Quaternion(), fov: 50 }; private from: Pose | null = null; private fromRef = new THREE.Vector3(); private blend = 1; private blendT = 1.2;
  private shot = { n: -1, until: 0, kind: 0, anchor: new THREE.Vector3(), key: '' }; private filmT = 0; private bob = 0; private ptr = new Map<number, { x: number; y: number }>(); private pinch = 0; private twist = 0; private moved = 0; private ray = new THREE.Raycaster(); private flight = 0;
  onTap?: (x: number, y: number) => void;

  constructor(readonly camera: THREE.PerspectiveCamera, private el: HTMLElement, private world: RigWorld) { this.bind(); }

  setMode(m: CameraMode) {
    if (m === this.mode) return; if (m === 'free') { this.at.copy(this.focus); this.want.x = this.at.x; this.want.z = this.at.z; this.want.dist = this.dist = clamp(this.camera.position.distanceTo(this.focus), 60, 900); this.want.yaw = this.yaw = Math.atan2(this.focus.x - this.camera.position.x, -(this.focus.z - this.camera.position.z)); this.want.pitch = this.pitch = 0.7; }
    this.mode = m; this.orbitYaw = this.orbitPitch = 0; this.idle = 99; this.shot.n = -1; this.fresh = true; this.cut(1.3);
  }
  /** start a soft move from the current picture to whatever comes next */
  cut(seconds = 1.2) { if (this.reducedMotion) seconds = Math.min(seconds, 0.01); this.from = { p: this.camera.position.clone(), q: this.camera.quaternion.clone(), fov: this.camera.fov }; this.fromRef.copy(this.focus); this.blend = 0; this.blendT = seconds; }
  /** forget what the user dragged */
  recenter() { this.orbitYaw = this.orbitPitch = 0; this.zoom = 1; this.birdH = 190; if (this.mode !== 'free') this.cut(0.6); }
  hardCut() { this.from = null; this.blend = 1; this.fresh = true; }
  /** fly the free camera to a place */
  flyTo(x: number, z: number, dist: number, o: { yaw?: number; pitch?: number; instant?: boolean } = {}) {
    const w = this.want; w.x = x; w.z = z; w.dist = dist; if (o.yaw !== undefined) w.yaw = this.yaw + angleDelta(this.yaw, o.yaw); if (o.pitch !== undefined) w.pitch = o.pitch; this.flight = 2.5;
    if (o.instant || this.reducedMotion) { this.at.set(x, this.world.ground(x, z), z); this.dist = dist; this.yaw = w.yaw; this.pitch = w.pitch; this.hardCut(); }
  }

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
  private pan(dx: number, dy: number) { const k = (this.want.dist * 2 * Math.tan((this.camera.fov * Math.PI) / 360)) / this.el.clientHeight, f = dir(this.want.yaw), s = Math.max(0.35, Math.sin(this.want.pitch)); this.want.x += (Math.cos(this.want.yaw) * -dx * k) + (f.x * dy * k) / s; this.want.z += (Math.sin(this.want.yaw) * -dx * k) + (f.z * dy * k) / s; this.flight = 0; }
  private orbit(dx: number, dy: number) { this.idle = 0; if (this.mode === 'free') { this.want.yaw += dx * 0.005; this.want.pitch = clamp(this.want.pitch + dy * 0.004, 0.1, 1.5); } else { this.orbitYaw += dx * 0.0055 * (this.mode === 'fps' ? -0.6 : 1); this.orbitPitch = clamp(this.orbitPitch + dy * 0.004 * (this.mode === 'fps' ? 0.8 : 1), -0.9, 0.9); } }
  private scale(k: number) { if (this.mode === 'free') this.want.dist = clamp(this.want.dist * k, 14, 7000); else if (this.mode === 'bird') this.birdH = clamp(this.birdH * k, 45, 1500); else this.zoom = clamp(this.zoom * k, 0.55, 2.6); }
  key(code: string, dt: number) { const s = this.want.dist * 0.9 * dt; const f = dir(this.want.yaw); if (code === 'KeyW') { this.want.x += f.x * s; this.want.z += f.z * s; } if (code === 'KeyS') { this.want.x -= f.x * s; this.want.z -= f.z * s; } if (code === 'KeyA') { this.want.x -= -f.z * s; this.want.z -= f.x * s; } if (code === 'KeyD') { this.want.x += -f.z * s; this.want.z += f.x * s; } if (code === 'KeyQ') this.want.yaw -= dt; if (code === 'KeyE') this.want.yaw += dt; }

  // --- frame -----------------------------------------------------------------------------
  update(dt: number, s: RigSubject | null) {
    const t = this.cur; this.idle += dt; this.filmT += dt;
    if (!s || this.mode === 'free') this.free(dt, t);
    else {
      const jump = this.focus.distanceTo(s.head) > 25; this.focus.copy(s.head); if (jump || (s.frame.fade ?? 0) > 0.97) this.fresh = true;
      if (this.idle > 2.5 && this.mode !== 'fps') { const k = damp(1.4, dt); this.orbitYaw = lerpAngle(this.orbitYaw, 0, k); this.orbitPitch = lerp(this.orbitPitch, 0, k); } else if (this.idle > 5 && this.mode === 'fps') { const k = damp(0.9, dt); this.orbitYaw = lerpAngle(this.orbitYaw, 0, k); this.orbitPitch = lerp(this.orbitPitch, 0, k); }
      if (this.mode === 'fps') this.first(dt, s, t); else if (this.mode === 'bird' && !s.frame.underground) this.bird(dt, s, t); else if (this.mode === 'cinema') this.film(dt, s, t); else this.third(dt, s, t);
      if (this.fresh) this.fresh = false;
    }
    const c = this.camera;
    if (this.from && this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendT); const k = smooth(this.blend), off = v1.copy(this.focus).sub(this.fromRef); if (off.length() > 400) off.set(0, 0, 0);
      c.position.copy(this.from.p).add(off).lerp(t.p, k); c.quaternion.copy(this.from.q).slerp(t.q, k); c.fov = lerp(this.from.fov, t.fov, k); const g = this.world.ground(c.position.x, c.position.z) + 0.6; if (!s?.frame.underground && this.mode !== 'fps' && c.position.y < g) c.position.y = g; if (this.blend >= 1) this.from = null;
    } else { c.position.copy(t.p); c.quaternion.copy(t.q); c.fov = t.fov; }
    if (c.aspect < 0.8 && this.mode !== 'fps') c.fov = Math.min(70, c.fov * 1.25);
    const h = c.position.y - this.world.ground(c.position.x, c.position.z); c.near = this.mode === 'fps' || s?.frame.underground ? 0.06 : clamp(h * 0.02, 0.15, 5); c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
  private look(t: Pose, at: THREE.Vector3) { t.q.setFromRotationMatrix(m4.lookAt(t.p, at, UP)); }

  private free(dt: number, t: Pose) {
    const w = this.want, k = damp(this.flight > 0 ? 2.4 : 11, dt); this.flight -= dt; const g = this.world.ground(this.at.x, this.at.z);
    this.at.x = lerp(this.at.x, w.x, k); this.at.z = lerp(this.at.z, w.z, k); this.at.y = lerp(this.at.y, g, damp(5, dt)); this.dist = Math.exp(lerp(Math.log(this.dist), Math.log(w.dist), k)); this.yaw = lerpAngle(this.yaw, w.yaw, k); this.pitch = lerp(this.pitch, w.pitch, k); this.focus.copy(this.at);
    const lim = Math.max(this.pitch, 0.12); t.p.copy(this.at).addScaledVector(dir(this.yaw, -lim, v2), -this.dist); t.p.y = Math.max(t.p.y, this.world.ground(t.p.x, t.p.z) + 2); t.fov = 45; this.look(t, v1.copy(this.at).setY(this.at.y + 1.5));
  }

  private third(dt: number, s: RigSubject, t: Pose) {
    const f = s.frame, v = s.vehicle, riding = f.avatar.inVehicle && !!v && !f.underground && (f.phase === 'ride' || f.phase === 'dwell');
    let yaw: number, D: number, H: number, aim: THREE.Vector3, side = 0;
    if (riding) { // chase shot of the vehicle, three-quarter from behind on the open side of the street
      const L = Math.min(v.spec.length, 34); yaw = v.heading; D = (7 + L * 0.72) * this.zoom; H = (3.2 + L * 0.13) * this.zoom; side = v.mirror ? -0.42 : 0.42; aim = v1.copy(s.head).lerp(v.pos, v.spec.length > 40 ? 0.25 : 0.7); aim.y = v.pos.y + v.spec.height * 0.62; if (v.spec.length > 50) D = 26 * this.zoom;
    } else { yaw = s.heading; const run = clamp((f.avatar.speed * s.pace - 1.5) / 5, 0, 1), up = f.phase === 'arrive' ? 1.6 : 0; D = (3.5 + run * 1.3 + up) * this.zoom; H = (0.55 + run * 0.25 + up * 0.25) * this.zoom; aim = v1.copy(s.head); aim.y -= 0.16; if (f.phase === 'wait' && v) { side = 0.9; D = 5.2 * this.zoom; } if (f.phase === 'arrive' && s.target) { yaw = Math.atan2(s.target.x - s.head.x, -(s.target.z - s.head.z)); } if (f.avatar.inVehicle) { D = Math.min(D, 2.1); H = 0.35; side = 0.35; } }
    const lag = riding ? 1.6 : 2.6; this.yawS = this.fresh ? yaw : this.yawS + angleDelta(this.yawS, yaw) * damp(lag * clamp(s.pace, 1, 3), dt); this.distS = this.fresh ? D : lerp(this.distS, D, damp(2.2, dt));
    const a = this.yawS + this.orbitYaw - side, el = clamp(Math.atan2(H, D) + this.orbitPitch, -0.2, 1.35), back = dir(a, -el, v2);
    t.p.copy(aim).addScaledVector(back, -this.distS); if (!f.underground) { const c = this.world.clear(aim, t.p); if (c < 1) t.p.lerpVectors(aim, t.p, Math.max(0.3, c)); const g = this.world.ground(t.p.x, t.p.z) + 0.45; if (t.p.y < g) t.p.y = g; }
    t.fov = riding ? 48 : 52; v2.copy(aim); if (!riding && f.phase !== 'arrive') v2.addScaledVector(dir(this.yawS), 1.2); if (f.phase === 'arrive' && s.target) v2.lerp(s.target, 0.12 * smooth(f.phaseT * 6)); this.look(t, v2);
  }

  private first(dt: number, s: RigSubject, t: Pose) {
    const f = s.frame, v = s.vehicle, seated = f.avatar.inVehicle && v && (f.phase === 'ride' || f.phase === 'dwell') && f.avatar.speed === 0; let h: number, pitch = -0.03;
    if (seated) { t.p.copy(v.eye); h = v.heading + (v.spec.ride.heading ? v.spec.ride.heading * (v.mirror ? -1 : 1) * 0.72 : v.mirror ? -0.5 : 0.5); }
    else { t.p.copy(s.head); h = s.heading; if (f.avatar.speed > 0 && !this.reducedMotion) { this.bob += dt * clamp(f.avatar.speed * s.pace, 0, 5) * 2.4; t.p.y += Math.sin(this.bob * 2) * 0.018; t.p.x += Math.cos(this.bob) * 0.012; } if (f.phase === 'arrive' && s.target) { h = Math.atan2(s.target.x - s.head.x, -(s.target.z - s.head.z)); pitch = Math.atan2(s.target.y - s.head.y, Math.hypot(s.target.x - s.head.x, s.target.z - s.head.z)) * 0.7; } if (f.phase === 'wait' && v && !f.underground) h += clamp(angleDelta(h, Math.atan2(v.pos.x - t.p.x, -(v.pos.z - t.p.z))), -1.3, 1.3) * smooth(clamp(1.2 - t.p.distanceTo(v.pos) / 90, 0, 1)); }
    this.yawS = this.fresh ? h : this.yawS + angleDelta(this.yawS, h) * damp(seated ? 5 : 3.4 * clamp(s.pace, 1, 3), dt); t.fov = clamp(68 * this.zoom, 38, 80); this.look(t, v2.copy(t.p).add(dir(this.yawS + this.orbitYaw, clamp(pitch - this.orbitPitch, -1.3, 1.3), v1)));
  }

  private bird(dt: number, s: RigSubject, t: Pose) {
    const v = s.vehicle, ride = s.frame.avatar.inVehicle && v; let H = this.birdH; if (ride) H = Math.max(H, lerp(150, 420, clamp((v.speed * s.pace) / 140, 0, 1))); this.distS = this.fresh ? H : lerp(this.distS, H, damp(1.1, dt));
    const yaw = s.heading; this.yawS = this.fresh ? yaw : this.yawS + angleDelta(this.yawS, yaw) * damp(0.55, dt); const el = clamp(0.98 + this.orbitPitch, 0.35, 1.5); v1.copy(s.head).addScaledVector(dir(this.yawS), this.distS * 0.12);
    t.p.copy(v1).addScaledVector(dir(this.yawS + this.orbitYaw, -el, v2), -this.distS); t.p.y = Math.max(t.p.y, this.world.ground(t.p.x, t.p.z) + 20); t.fov = 42; this.look(t, v1);
  }

  /** a small repertoire of shots, changed every few seconds of film or when the action changes */
  private film(dt: number, s: RigSubject, t: Pose) {
    const f = s.frame, v = s.vehicle, ride = f.avatar.inVehicle && !!v && (f.phase === 'ride' || f.phase === 'dwell'), key = f.underground ? 'under' : ride ? 'ride' : f.phase === 'wait' || f.phase === 'board' || f.phase === 'alight' ? 'stop' : f.phase === 'arrive' ? 'arrive' : 'walk', q = this.shot;
    if (key === 'under') return this.third(dt, s, t);
    if (this.filmT > q.until || q.key !== key || (q.kind === 2 && q.anchor.distanceTo(ride ? v!.pos : s.head) > (ride ? 95 : 26))) {
      const same = q.key === key; q.n++; q.key = key; const r = hash2(q.n, Math.round(f.t / 7)); q.kind = key === 'ride' ? [0, 2, 3, 1, 4][q.n % 5] : key === 'walk' ? [0, 2, 1, 5][q.n % 4] : key === 'stop' ? 2 : 1; q.until = this.filmT + (key === 'arrive' ? 20 : key === 'stop' ? 11 : 6 + r * 4);
      const base = ride ? v!.pos : s.head, h = ride ? v!.heading : s.heading, side = (r > 0.5 ? 1 : -1) * (ride ? 7.5 : 3), fwd = ride ? clamp(v!.speed * s.pace * 2.6, 28, 80) : 9;
      for (let k = 0; k < 6; k++) { const sd = side * (k % 2 ? -1 : 1) * (1 - (k >> 1) * 0.25); q.anchor.copy(base).addScaledVector(dir(h, 0, v2), fwd).add(v2.set(Math.cos(h) * sd, 0, Math.sin(h) * sd)); q.anchor.y = this.world.ground(q.anchor.x, q.anchor.z) + (ride ? 1.7 : 1.1) + r; if (this.world.clear(v2.copy(base).setY(base.y + 0.5), q.anchor) > 0.95) break; if (k === 5) q.kind = 0; }
      this.fresh = true; if (same || q.n > 0) { this.from = null; this.blend = 1; }
    }
    const L = ride ? Math.min(v!.spec.length, 30) : 1, c = ride ? v!.pos : s.head, hd = ride ? v!.heading : s.heading;
    this.yawS = this.fresh ? hd : this.yawS + angleDelta(this.yawS, hd) * damp(1.8, dt); const age = 1 - clamp((q.until - this.filmT) / 8, 0, 1); v1.copy(c); if (ride) v1.y += v!.spec.height * 0.5; t.fov = 42;
    const put = (yaw: number, el: number, d: number) => { t.p.copy(v1).addScaledVector(dir(yaw + this.orbitYaw, -clamp(el + this.orbitPitch, 0.02, 1.4), v2), -d * this.zoom); const k = this.world.clear(v1, t.p); if (k < 1) t.p.lerpVectors(v1, t.p, Math.max(0.35, k)); t.p.y = Math.max(t.p.y, this.world.ground(t.p.x, t.p.z) + 0.5); this.look(t, v1); };
    if (q.kind === 0) put(this.yawS - 0.5 + age * 0.3, 0.2, ride ? 9 + L : 5.5);              // drifting chase
    else if (q.kind === 1) put(this.yawS + 0.7 + age * 0.5, 0.75 - age * 0.25, ride ? 30 + L : key === 'arrive' ? 9 + age * 14 : 17); // crane
    else if (q.kind === 3) put(this.yawS + Math.PI - 0.55, 0.12, ride ? 12 + L * 0.8 : 6);        // leading the subject
    else if (q.kind === 4) { this.first(dt, s, t); t.fov = 60; }                                    // through the window
    else if (q.kind === 5) put(this.yawS + 1.45, 0.05, 4.2);                                         // side tracking
    else { t.p.copy(q.anchor); t.fov = clamp(1700 / Math.max(v1.distanceTo(t.p) + L * 0.6, 20), 26, 50); this.look(t, v1); } // standing at the kerb
  }
}
