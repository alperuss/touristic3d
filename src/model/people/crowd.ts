/**
 * Passers-by: any number of different people in two draw calls (near and far body). Per frame the caller lists who is where;
 * looks and gait are tied to `phase`, the constant random number of a person, so a slot index may change hands freely.
 * Feet follow the distance really walked, the vertex shader bends the shared body (figure.ts).
 */
import * as THREE from 'three';
import type { Quality } from '../../contracts';
import { G } from '../../core/env';
import { clamp, damp, hash2, lerp, smoothstep } from '../../core/math';
import type { StyleProfile } from '../../core/style';
import { shadowReach, within } from '../../world/detail';
import { Figures, POSE } from './figure';
import { standPose, walkPose } from './gait';
import { makeLook, type Look } from './look';

const tmpW = new Float32Array(POSE), tmpS = new Float32Array(POSE);
interface Person { look: Look; x: number; z: number; walked: number; amp: number; seen: number; seed: number; pose: Float32Array }
interface Drawn { p: Person; x: number; y: number; z: number; h: number; d: number }
const LIMITS: Record<Quality, [near: number, metres: number]> = { low: [16, 16], medium: [40, 26], high: [70, 36], ultra: [110, 50] };

export class Crowd {
  /** add to the scene once; holds the near and the far mesh */
  readonly object = new THREE.Group();
  /** how many slots are in use; set() raises it, so assign it after a frame's set() calls to drop the rest */
  count = 0;
  /** what the last commit really drew (children included) */
  readonly stats = { near: 0, far: 0, triangles: 0 };
  private slots: Float32Array; private cap: number; private people = new Map<number, Person>(); private frame = 0; private time = -1; private near: Figures; private far: Figures; private limit: number; private radius: number;
  private cam = new THREE.Vector3(); private camSet = false; private drawn: Drawn[] = []; private pool: Drawn[] = []; private dist: number[] = [];

  constructor(readonly max: number, quality: Quality, private style: StyleProfile) {
    this.cap = Math.ceil(max * 1.12) + 4; this.slots = new Float32Array(max * 6); [this.limit, this.radius] = LIMITS[quality]; this.limit = Math.min(this.limit, this.cap); this.object.name = 'crowd';
    this.near = new Figures(this.limit, 2, { shade: true }); this.far = new Figures(this.cap, 0, { cast: quality !== 'low' }); this.near.mesh.name = 'crowd-near'; this.far.mesh.name = 'crowd-far'; this.object.add(this.near.mesh, this.far.mesh);
    // without update(): the camera of the last rendered frame picks the detail
    const seen = (_r: unknown, _s: unknown, c: THREE.Camera) => { if (!this.camSet) this.cam.setFromMatrixPosition(c.matrixWorld); }; this.near.mesh.onBeforeRender = seen; this.far.mesh.onBeforeRender = seen;
    // they come sorted by distance: only those that reach the shadow map are drawn into it
    const cut = (f: Figures, from: () => number, n: () => number) => { const before = f.mesh.onBeforeShadow, after = f.mesh.onAfterShadow; f.mesh.onBeforeShadow = (...a) => { before.apply(f.mesh, a); f.mesh.count = clamp(within(this.dist, this.drawn.length, shadowReach(this.cam)) - from(), 0, n()); }; f.mesh.onAfterShadow = (...a) => { after.apply(f.mesh, a); f.mesh.count = n(); }; };
    cut(this.near, () => 0, () => this.stats.near); cut(this.far, () => this.stats.near, () => this.stats.far);
  }
  /** Optional, before commit(): where the camera is. */
  update(camera: THREE.Vector3 | THREE.Camera) { this.camSet = true; if (camera instanceof THREE.Vector3) this.cam.copy(camera); else this.cam.setFromMatrixPosition(camera.matrixWorld); }
  /** `phase` 0..1 identifies the person for as long as he or she exists; feet follow the distance walked between commits */
  set(i: number, x: number, y: number, z: number, heading: number, speed: number, phase: number) {
    if (i < 0 || i >= this.max) return; const a = this.slots, o = i * 6; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = heading; a[o + 4] = speed; a[o + 5] = phase; if (i >= this.count) this.count = i + 1;
  }
  private person(key: number, x: number, z: number, speed: number, look?: Look): Person {
    let k = key; for (;;) {
      const p = this.people.get(k); if (!p) break; if (p.seen !== this.frame) { if (Math.hypot(p.x - x, p.z - z) > 6) { p.x = x; p.z = z; p.amp = speed > 0.05 ? 1 : 0; } return p; } k += 1.0007; // two people with the same number
    }
    const seed = hash2(Math.floor(k * 1e6), 77), p: Person = { look: look ?? makeLook(k, this.style.people, this.style.dress), x, z, walked: seed * 1.4, amp: speed > 0.05 ? 1 : 0, seen: -1, seed, pose: new Float32Array(POSE) }; this.people.set(k, p); return p;
  }
  private put(p: Person, x: number, y: number, z: number, h: number) {
    const n = this.drawn.length, e = this.pool[n] ?? (this.pool[n] = { p, x: 0, y: 0, z: 0, h: 0, d: 0 }); e.p = p; e.x = x; e.y = y; e.z = z; e.h = h; e.d = Math.hypot(x - this.cam.x, y - this.cam.y, z - this.cam.z); this.drawn.push(e);
  }
  commit() {
    const now = G.gEnv[0], dt = this.time < 0 || now < this.time ? 0 : Math.min(now - this.time, 0.5); this.time = now; this.frame++; this.drawn.length = 0; const n = Math.min(this.count, this.max), a = this.slots;
    for (let i = 0; i < n && this.drawn.length < this.cap; i++) {
      const o = i * 6, x = a[o], y = a[o + 1], z = a[o + 2], h = a[o + 3], v = a[o + 4], p = this.person(a[o + 5], x, z, v), kid = p.look.child; p.seen = this.frame; this.pose(p, x, z, v, dt, now, kid ? 1 : 0); this.put(p, x, y, z, h);
      if (kid && this.drawn.length < this.cap) { const c = Math.cos(h), s = Math.sin(h), cx = x + c * 0.44 + s * 0.06, cz = z + s * 0.44 - c * 0.06, q = this.person(a[o + 5] + 5000, cx, cz, v, kid); q.look = kid; q.seen = this.frame; this.pose(q, cx, cz, v, dt, now, -1); this.put(q, cx, y, cz, h); }
    }
    // the nearest ones get the good body
    const D = this.drawn; D.sort((p, q) => p.d - q.d); let c = 0; while (c < D.length && c < this.limit && D[c].d < this.radius) c++;
    D.forEach((e, i) => { this.dist[i] = e.d; const f = i < c ? this.near : this.far, k = i < c ? i : i - c; f.at(k, e.x, e.y, e.z, e.h, e.p.look.scale); f.pose(k, e.p.pose, e.p.look.wear); });
    const far = D.length - c; this.near.commit(c); this.far.commit(far); this.stats.near = c; this.stats.far = far; this.stats.triangles = c * this.near.triangles + far * this.far.triangles;
    if (this.people.size > D.length * 1.5 + 40) for (const [k, p] of this.people) if (this.frame - p.seen > 120) this.people.delete(k);
  }
  private pose(p: Person, x: number, z: number, v: number, dt: number, t: number, hold: number) {
    const l = p.look, k = l.scale, moved = Math.hypot(x - p.x, z - p.z); p.x = x; p.z = z; p.amp += ((v > 0.08 ? smoothstep(0.05, 0.5, v) : 0) - p.amp) * damp(6, dt); if (p.amp < 0.002) p.amp = 0; else if (p.amp > 0.998) p.amp = 1;
    const u = Math.max(v, 0.35) / k, len = clamp((0.6 + 0.62 * u) * l.stride, 0.5, 1.75); if (moved < 3) p.walked += moved / k / len; // in double steps
    if (p.amp > 0) walkPose(tmpW, l, p.walked, clamp(u, 0.4, 2.2), len, hold); if (p.amp < 1) standPose(tmpS, l, p.seed, t, hold); const o = p.pose; for (let i = 0; i < POSE; i++) o[i] = p.amp === 1 ? tmpW[i] : p.amp === 0 ? tmpS[i] : lerp(tmpS[i], tmpW[i], p.amp);
  }
  dispose() { this.object.removeFromParent(); this.near.dispose(); this.far.dispose(); }
}
