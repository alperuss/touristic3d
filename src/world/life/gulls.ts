/**
 * Birds: one flock of seagulls (coast, ferries) or pigeons (squares), instanced, one draw call. Wings are folded and
 * flapped in the vertex shader; the steering runs on the CPU.
 *
 *   const gulls = new Birds({ kind: 'gull', count: 60, seed: 3, centre: [0, 0, 0], radius: 60 });
 *   scene.add(gulls.object);
 *   gulls.follow(ferry.toWorld([0, 6, 29], v), ferry.headingAt(0));   // every frame while the traveller sails; follow(null) = back home
 *   gulls.update(frame, [traveller.position]);                        // people nearby make sitting birds take off
 */
import * as THREE from 'three';
import '../../core/env';
import { extend } from '../../core/env';
import { TAU, angleDelta, clamp, damp, lerp, rng, smoothstep } from '../../core/math';
import type { FrameInfo, WorldPart } from '../layer';
import { Geo, type P3 } from './marine-kit';

export type BirdKind = 'gull' | 'pigeon';
export interface BirdsOptions {
  kind: BirdKind; count?: number; seed?: number; centre: readonly [number, number, number]; radius: number;
  /** height of the ground (or water) for landing; default = centre y */
  ground?: (x: number, z: number) => number;
  /** share of the flock that likes to sit, 0..1 (default gull 0.15, pigeon 0.85) */
  sitting?: number;
}
interface Look { span: number; shoulder: number; elbow: number; body: [number, number, number, number][] /* z, y, half width, half height */; chord: (s: number) => [number, number] /* leading, trailing z at span s */; speed: number; hz: number; legs: number }
const GULL: Look = { span: 0.68, shoulder: 0.05, elbow: 0.27, speed: 9, hz: 2.9, legs: 0.11, body: [[-0.235, 0.025, 0.004, 0.004], [-0.22, 0.026, 0.026, 0.026], [-0.185, 0.03, 0.042, 0.042], [-0.14, 0.022, 0.044, 0.044], [-0.09, 0.005, 0.056, 0.058], [-0.01, -0.004, 0.071, 0.07], [0.08, 0.0, 0.062, 0.056], [0.16, 0.008, 0.036, 0.03], [0.22, 0.012, 0.02, 0.013]], chord: (s) => { const u = s / 0.68; return [-0.085 - Math.sin(Math.min(1, u * 1.5) * Math.PI) * 0.055 + Math.max(0, u - 0.4) * 0.2, 0.085 - u * 0.03 + Math.max(0, u - 0.4) * 0.12 - Math.pow(u, 5) * 0.05]; } };
const PIGEON: Look = { span: 0.36, shoulder: 0.045, elbow: 0.13, speed: 11, hz: 6.4, legs: 0.075, body: [[-0.165, 0.052, 0.003, 0.003], [-0.155, 0.053, 0.018, 0.018], [-0.135, 0.056, 0.027, 0.028], [-0.105, 0.045, 0.026, 0.03], [-0.07, 0.015, 0.046, 0.05], [-0.01, -0.004, 0.062, 0.062], [0.06, 0.0, 0.05, 0.045], [0.12, 0.006, 0.026, 0.02]], chord: (s) => { const u = s / 0.36; return [-0.075 - Math.sin(Math.min(1, u * 1.4) * Math.PI) * 0.03 + Math.max(0, u - 0.45) * 0.14, 0.085 - u * 0.015 - Math.pow(u, 4) * 0.03]; } };

/** aW.x: -1 / 1 wing side, 0 body, 2 leg; aW.y: metres along the wing, or head weight on the body. aF: folded position */
function birdGeometry(kind: BirdKind): THREE.BufferGeometry {
  const g = new Geo(), K = kind === 'gull' ? GULL : PIGEON, w: number[] = [], f: number[] = [], gull = kind === 'gull';
  const mark = (from: number, fn: (x: number, y: number, z: number) => [number, number, P3?]) => { for (let i = from; i < g.pos.length / 3; i++) { const x = g.pos[i * 3], y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2], r = fn(x, y, z); w.push(r[0], r[1]); f.push(...(r[2] ?? [x, y, z])); } };
  const neck = K.body[3][0], head = (z: number) => smoothstep(neck + 0.06, neck - 0.01, z);
  // body in bands of colour
  const seg = 10, ring = ([z, y, a, b]: [number, number, number, number]): P3[] => Array.from({ length: seg }, (_, j) => { const t = j / seg * TAU; return [Math.cos(t) * a, y + Math.sin(t) * b, z]; });
  let n0 = 0; const cols = gull ? [0xf5f4ef, 0xf5f4ef, 0xf5f4ef, 0xf3f3ef, 0xe7e9e8, 0xe3e6e6, 0xf2f2ee, 0xf7f6f2] : [0x5c6672, 0x59636f, 0x4c7a6c, 0x6b5a80, 0x838b95, 0x8b939d, 0x7d8690];
  const rings = K.body.map(ring), all = new Geo(); all.paint({ hex: 0xffffff, rough: 0.75 }); all.loft(rings, { closed: true, flip: true });
  // colour per ring, blended by the vertex colours
  { const c = new THREE.Color(), per = seg + 1; for (let i = 0; i < all.pos.length / 3; i++) { const row = Math.min(cols.length - 1, Math.floor(i / per)); c.set(cols[row]); all.col[i * 3] = c.r; all.col[i * 3 + 1] = c.g; all.col[i * 3 + 2] = c.b; } } g.append(all);
  mark(n0, (_x, _y, z) => [0, head(z)]); n0 = g.pos.length / 3;
  // beak, eyes, tail fan
  const hz = K.body[0][0], hy = K.body[1][1]; g.paint({ hex: gull ? 0xf0b429 : 0x3b3a3c, rough: 0.5 }); g.cyl([0, hy - 0.004, hz + 0.02], [0, hy - 0.014, hz - (gull ? 0.05 : 0.025)], gull ? 0.013 : 0.009, 0.003, 5, false); g.paint({ hex: 0x15120f, rough: 0.2 }); for (const s of [-1, 1]) g.sphere(s * K.body[2][2] * 0.86, hy + 0.012, K.body[1][0] + 0.012, gull ? 0.0075 : 0.006, 4); if (!gull) { g.paint({ hex: 0xe9e6df }); g.sphere(0, hy + 0.004, hz + 0.004, 0.008, 4); }
  mark(n0, () => [0, 1]); n0 = g.pos.length / 3;
  const tz = K.body[K.body.length - 2][0], T: P3[] = [[-0.02, 0.012, tz], [0.02, 0.012, tz], [gull ? 0.075 : 0.05, 0.012, tz + (gull ? 0.15 : 0.12)], [0, 0.016, tz + (gull ? 0.165 : 0.135)], [gull ? -0.075 : -0.05, 0.012, tz + (gull ? 0.15 : 0.12)]]; g.paint({ hex: gull ? 0xf7f6f2 : 0x5b636d, rough: 0.8 }); g.quad(T[0], T[4], T[3], T[1], true); g.quad(T[1], T[3], T[2], T[2], true);
  mark(n0, () => [0, 0]); n0 = g.pos.length / 3;
  // wings: top and underside skins with separate colours; dark tips on the gull, two bars on the pigeon
  const S = [0, 0.1, 0.22, 0.36, 0.5, 0.64, 0.78, 0.9, 1], C = [0, 0.3, 0.72, 1];
  for (const sd of [-1, 1]) for (const up of [1, -1]) for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < C.length - 1; j++) {
    const u = (S[i] + S[i + 1]) / 2, tip = gull && u > 0.8, bar = !gull && j === 1 && u < 0.62; g.paint({ hex: gull ? (tip ? (j === 2 && i === S.length - 2 ? 0xf2f2ee : 0x24272b) : up > 0 ? (j === 2 ? 0xe9ebea : 0x9aa5ab) : 0xeeefec) : up > 0 ? (bar ? 0x3c434d : j === 2 && u > 0.5 ? 0x5d6570 : 0x98a0aa) : 0xb9bec4, rough: 0.8 });
    const P = (si: number, cj: number) => { const s = S[si] * K.span, [a, b] = K.chord(s), q = C[cj], z = lerp(a, b, q), th = 0.011 * (1 - S[si] * 0.8) * (q < 0.5 ? 1 : 0.35); return { p: [sd * s, th * up + Math.sin(q * Math.PI) * 0.012 * (1 - S[si] * 0.6), z] as P3, s, q }; };
    const Q = [P(i, j), P(i, j + 1), P(i + 1, j + 1), P(i + 1, j)], sh = K.shoulder; g.quad(Q[0].p, Q[1].p, Q[2].p, Q[3].p); if (up * sd < 0) { const k = g.idx.length - 6; for (const o of [0, 3]) { const t = g.idx[k + o + 1]; g.idx[k + o + 1] = g.idx[k + o + 2]; g.idx[k + o + 2] = t; } } for (let v = 0; v < 4; v++) { const o = (g.pos.length / 3 - 4 + v) * 3; g.nor[o] = 0; g.nor[o + 1] = up; g.nor[o + 2] = 0; }
    for (const { s, q } of Q) { w.push(sd, s); const wz = K.body[4][0] + 0.01, bw = K.body[5][2]; f.push(sd * (bw * 0.72 + 0.012 + (1 - q) * 0.02 - (s / K.span) * bw * 0.55), 0.045 - q * 0.055 * (1 - s / K.span) + (up > 0 ? 0.004 : 0) - (s / K.span) * 0.028, wz + (s / K.span) * K.span * (gull ? 0.44 : 0.52) + q * 0.075); }
  }
  n0 = g.pos.length / 3; g.paint({ hex: gull ? 0xe8a24a : 0xc05a4a, rough: 0.6 }); for (const s of [-1, 1]) { g.cyl([s * 0.025, -0.04, 0.0], [s * 0.03, -0.05 - K.legs, 0.0], 0.006, 0.005, 4, false); g.box(s * 0.03, -0.052 - K.legs, -0.018, 0.03, 0.006, 0.05); }
  mark(n0, () => [2, 0]);
  const b = g.build(); b.setAttribute('aW', new THREE.Float32BufferAttribute(w, 2)); b.setAttribute('aF', new THREE.Float32BufferAttribute(f, 3)); b.deleteAttribute('aM'); b.deleteAttribute('aT'); return b;
}
const PARS = 'attribute vec2 aW; attribute vec3 aF; attribute vec4 iB; uniform vec2 uWing;';
/** iB = inner wing angle, outer wing angle, folded 0..1, head down 0..1 */
const MOVE = /* glsl */`{ float side = aW.x, s = aW.y; if ( abs( side ) == 1.0 ) { float si = min( s, uWing.y ), so = max( s - uWing.y, 0.0 ), a = iB.x, b = iB.x + iB.y; vec3 w = vec3( side * ( uWing.x + si * cos( a ) + so * cos( b ) ), position.y + si * sin( a ) + so * sin( b ), position.z + so * 0.25 * abs( iB.y ) ); transformed = mix( w, aF, iB.z ); } else if ( side > 1.5 ) { transformed.y = mix( -0.045, position.y, iB.z ); transformed.z += ( 1.0 - iB.z ) * 0.05; } else { transformed.y -= s * iB.w * 0.13; transformed.z -= s * iB.w * 0.03; } }`;
const MOVE_N = /* glsl */`if ( abs( aW.x ) == 1.0 ) { float a = aW.y > uWing.y ? iB.x + iB.y : iB.x; objectNormal = normalize( mix( vec3( -sin( a ) * aW.x, cos( a ), 0.0 ) * normal.y, vec3( aW.x * 0.75, 0.65, 0.0 ), iB.z ) ); }`;

const enum Mode { Fly, Land, Sit }
interface Bird { x: number; y: number; z: number; vx: number; vy: number; vz: number; h: number; bank: number; pitch: number; mode: Mode; until: number; tx: number; ty: number; tz: number; amp: number; ph: number; fold: number; peck: number; r: [number, number, number, number, number]; size: number; sits: boolean; walk: number }

export class Birds implements WorldPart {
  readonly object = new THREE.Group(); private birds: Bird[] = []; private mesh: THREE.InstancedMesh; private pose: THREE.InstancedBufferAttribute; private K: Look; private t = 0; private rnd: () => number;
  private home: THREE.Vector3; private target: { p: THREE.Vector3; v: THREE.Vector3; h: number; set: boolean } | null = null; private mix = 0; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ');
  constructor(private o: BirdsOptions) {
    const n = o.count ?? 60, r = this.rnd = rng((o.seed ?? 1) * 7717 + 5); this.K = o.kind === 'gull' ? GULL : PIGEON; this.home = new THREE.Vector3(...o.centre); this.object.name = 'birds';
    const u = { uWing: { value: new THREE.Vector2(this.K.shoulder, this.K.elbow) } }, mat = extend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), { key: 'bird', uniforms: u, vertexPars: PARS, vertex: MOVE, normal: MOVE_N }), depth = extend(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), { key: 'bird-depth', uniforms: u, vertexPars: PARS, vertex: MOVE });
    const g = birdGeometry(o.kind); this.pose = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('iB', this.pose); this.mesh = new THREE.InstancedMesh(g, mat, n); this.mesh.customDepthMaterial = depth; this.mesh.receiveShadow = true; /* no shadow of its own: a whole flock drawn twice for a few specks */ this.mesh.frustumCulled = false; this.object.add(this.mesh);
    const sit = o.sitting ?? (o.kind === 'gull' ? 0.15 : 0.85), c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const b: Bird = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, h: r() * TAU, bank: 0, pitch: 0, mode: Mode.Fly, until: 0, tx: 0, ty: 0, tz: 0, amp: 0.5, ph: r() * 10, fold: 0, peck: 0, r: [r(), r(), r(), r(), r()], size: (o.kind === 'gull' ? 1.12 : 1.1) * lerp(0.92, 1.08, r()), sits: r() < sit, walk: 0 };
      if (b.sits) { this.spot(b); b.x = b.tx; b.y = b.ty; b.z = b.tz; b.mode = Mode.Sit; b.fold = 1; b.until = r() * 40; } else { const d = this.orbit(b, this.home, 0); b.x = d[0]; b.y = d[1]; b.z = d[2]; const e = this.orbit(b, this.home, 0.1); b.vx = (e[0] - d[0]) * 10; b.vz = (e[2] - d[2]) * 10; }
      this.birds.push(b); const k = o.kind === 'gull' ? lerp(0.93, 1.04, r()) : lerp(0.62, 1.2, r()); this.mesh.setColorAt(i, c.setRGB(k, k * lerp(0.97, 1.0, r()), k)); }
    this.write();
  }
  /** Birds gather behind and above this point (call every frame with the live position); null sends them home. */
  follow(p: THREE.Vector3 | null, heading = 0) {
    if (!p) { this.target = null; return; }
    if (!this.target) this.target = { p: p.clone(), v: new THREE.Vector3(), h: heading, set: false }; const T = this.target; this.next.copy(p); T.h = heading; if (!T.set) { T.p.copy(p); T.set = true; }
  }
  private next = new THREE.Vector3();
  /** Moves the whole flock to another place at once; for places the camera does not look at, or when a new district opens. */
  settle(x: number, y: number, z: number, radius = this.o.radius) {
    this.home.set(x, y, z); this.o.radius = radius; for (const b of this.birds) { b.mode = Mode.Fly; b.fold = b.peck = 0; if (b.sits) { this.spot(b); b.x = b.tx; b.y = b.ty; b.z = b.tz; b.mode = Mode.Sit; b.fold = 1; b.vx = b.vy = b.vz = 0; b.until = this.t + 5 + b.r[4] * 40; } else { const d = this.orbit(b, this.home, 0), e = this.orbit(b, this.home, 0.1); [b.x, b.y, b.z] = d; b.vx = (e[0] - d[0]) * 10; b.vz = (e[2] - d[2]) * 10; b.vy = 0; } }
  }
  /** Birds further than `far` from the point start again on a ring around it, out of sight of somebody at its centre. */
  gather(p: THREE.Vector3, far = 220) { for (const b of this.birds) if (Math.hypot(b.x - p.x, b.z - p.z) > far) { const a = b.r[2] * TAU, d = 110 + b.r[0] * 90; b.x = p.x + Math.cos(a) * d; b.z = p.z + Math.sin(a) * d; b.y = p.y + 6 + b.r[1] * 24; b.vx = -Math.cos(a) * 6; b.vz = -Math.sin(a) * 6; b.vy = 0; b.mode = Mode.Fly; b.fold = 0; } }
  get centre(): THREE.Vector3 { return this.home; }
  /** Everything sitting within `radius` of the point takes off. */
  scatter(x: number, z: number, radius = 4) { for (const b of this.birds) if (b.mode === Mode.Sit && Math.hypot(b.x - x, b.z - z) < radius) this.takeOff(b, x, z); }
  /** share of the flock in the air, for the sound */
  get airborne() { let n = 0; for (const b of this.birds) if (b.mode !== Mode.Sit) n++; return n / this.birds.length; }

  private takeOff(b: Bird, x: number, z: number) { const d = Math.hypot(b.x - x, b.z - z) || 1, r = this.rnd; b.mode = Mode.Fly; b.until = this.t + 5 + r() * 9; b.vx = (b.x - x) / d * (2.5 + r() * 2); b.vz = (b.z - z) / d * (2.5 + r() * 2); b.vy = 2.6 + r() * 1.6; b.amp = 1; b.h = Math.atan2(b.vx, -b.vz); }
  private spot(b: Bird) { const r = this.rnd, cl = Math.floor(b.r[4] * 4) * 1.9, R = this.o.radius * (this.o.kind === 'pigeon' ? 0.16 : 0.5), a = r() * TAU, d = Math.sqrt(r()) * R, cx = this.home.x + Math.cos(cl) * this.o.radius * 0.3, cz = this.home.z + Math.sin(cl) * this.o.radius * 0.3; b.tx = cx + Math.cos(a) * d; b.tz = cz + Math.sin(a) * d; b.ty = (this.o.ground?.(b.tx, b.tz) ?? this.home.y) + (this.K.legs + 0.055) * b.size; }
  /** where a circling bird wants to be */
  private orbit(b: Bird, c: THREE.Vector3, dt: number): P3 {
    const g = this.o.kind === 'gull', R = this.o.radius * lerp(0.35, 1, b.r[0]), w = (b.r[1] < 0.85 ? 1 : -1) * this.K.speed * 0.8 / R, a = b.r[2] * TAU + w * (this.t + dt), sw = Math.sin((this.t + dt) * 0.11 + b.r[3] * 9);
    return [c.x + Math.cos(a) * R + sw * R * 0.25, c.y + (g ? 9 + b.r[3] * 26 : 7 + b.r[3] * 9) + Math.sin((this.t + dt) * 0.27 + b.ph) * (g ? 4 : 2), c.z + Math.sin(a) * R * 0.8];
  }
  private step(b: Bird, dt: number, people: readonly { x: number; z: number }[]) {
    const K = this.K, gull = this.o.kind === 'gull', r = b.r, T = this.target;
    if (b.mode === Mode.Sit) {
      for (const p of people) { const d2 = (p.x - b.x) ** 2 + (p.z - b.z) ** 2, lim = 1.5 + r[0] * 1.6; if (d2 < lim * lim) { this.takeOff(b, p.x, p.z); return; } }
      if (this.t > b.until && b.r[1] < 0.7 || (T && gull && r[0] < 0.7)) { this.takeOff(b, b.x - Math.sin(b.h), b.z + Math.cos(b.h)); return; }
      const c = Math.sin(this.t * 0.35 + b.ph * 5), walking = !gull && c > 0.1; b.fold += (1 - b.fold) * damp(7, dt); b.walk = walking ? 0.28 : 0; b.h += Math.sin(this.t * 0.5 + b.ph * 3) * dt * (walking ? 0.8 : 0.1);
      const nx = b.x + Math.sin(b.h) * b.walk * dt, nz = b.z - Math.cos(b.h) * b.walk * dt; if (Math.hypot(nx - this.home.x, nz - this.home.z) > this.o.radius * 0.6) b.h += Math.PI * dt; b.x = nx; b.z = nz; b.y = (this.o.ground?.(b.x, b.z) ?? this.home.y) + (K.legs + 0.055) * b.size;
      const pk = Math.sin(this.t * 1.1 + b.ph * 11); b.peck = gull ? 0 : pk > 0.35 ? 0.65 + 0.35 * Math.sin(this.t * 13 + b.ph) : walking ? 0.12 + 0.12 * Math.sin(this.t * 15 + b.ph) : 0; b.vx = b.vy = b.vz = 0; b.pitch += (0 - b.pitch) * damp(6, dt); b.bank += (0 - b.bank) * damp(6, dt); b.amp += (0 - b.amp) * damp(6, dt); return;
    }
    let dx: number, dy: number, dz: number, bx = 0, bz = 0, by = 0;
    if (b.mode === Mode.Land) { dx = b.tx; dy = b.ty; dz = b.tz; const d = Math.hypot(b.x - dx, b.z - dz); dy += Math.min(6, d * 0.35); if (d < 0.3 && Math.abs(b.y - b.ty) < 0.25) { b.mode = Mode.Sit; b.until = this.t + 12 + this.rnd() * 45; b.y = b.ty; return; } }
    else {
      const o = this.orbit(b, this.home, 0); [dx, dy, dz] = o;
      if (T && gull && r[0] < 0.85) { // a loose, breathing cloud in the wake; the bold ones come up to the rail
        const s = this.t, lat = (Math.sin(s * 0.21 + r[2] * 40) * 0.7 + Math.sin(s * 0.47 + r[3] * 30) * 0.3) * lerp(4, 15, r[3]), up = 1.5 + r[1] * 9 + Math.sin(s * 0.33 + r[0] * 20) * 2.2, back = lerp(-26, 34, r[2]) + Math.sin(s * 0.16 + r[1] * 33) * 9, side = Math.abs(lat) < 7.5 && back < 4 ? Math.sign(lat || 1) * 8 : lat; // clear of the ship itself
        dx = T.p.x + Math.cos(T.h) * side - Math.sin(T.h) * back; dz = T.p.z + Math.sin(T.h) * side + Math.cos(T.h) * back; dy = T.p.y + up; bx = T.v.x; bz = T.v.z; by = T.v.y;
      } else if (b.sits && this.t > b.until) { this.spot(b); b.mode = Mode.Land; }
    }
    // steering: velocity towards the wish, limited turn; birds never stop in the air
    const land = b.mode === Mode.Land, dist = Math.hypot(dx - b.x, dy - b.y, dz - b.z), k = land ? 0.9 : 0.55; let wx = bx + (dx - b.x) * k, wy = by + (dy - b.y) * 0.8, wz = bz + (dz - b.z) * k; const max = land ? Math.min(K.speed, 1.4 + dist * 0.6) : K.speed * 1.35, sp = Math.hypot(wx, wz) || 1; if (sp > max) { wx *= max / sp; wz *= max / sp; } wy = clamp(wy, -3.2, 3.4);
    const a = damp(land ? 2.2 : 1.25, dt), ox = b.vx, oz = b.vz; b.vx += (wx - b.vx) * a; b.vz += (wz - b.vz) * a; b.vy += (wy - b.vy) * damp(1.5, dt);
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const v = Math.hypot(b.vx, b.vz), floor = (this.o.ground?.(b.x, b.z) ?? this.home.y) + 0.14; if (b.y < floor) { b.y = floor; b.vy = Math.max(0, b.vy); }
    if (v > 0.5) { const want = Math.atan2(b.vx, -b.vz), turn = angleDelta(b.h, want); b.h += turn * damp(5, dt); const lat = (Math.cos(b.h) * (b.vx - ox) + Math.sin(b.h) * (b.vz - oz)) / Math.max(dt, 1e-3); b.bank += (clamp(lat * 0.11, -0.85, 0.85) - b.bank) * damp(3, dt); }
    b.pitch += (clamp(b.vy * 0.09 + (land && dist < 4 ? 0.5 * (1 - dist / 4) : 0), -0.4, 0.7) - b.pitch) * damp(4, dt); b.fold += (0 - b.fold) * damp(9, dt); b.peck += (0 - b.peck) * damp(5, dt);
    const soar = gull ? smoothstep(-0.1, 0.35, Math.sin(this.t * 0.55 + b.ph * 4) + Math.sin(this.t * 0.21 + b.ph) * 0.4) : 0.12, need = clamp(0.28 + b.vy * 0.3 + (K.speed * 0.55 - v) * 0.12, 0, 1); b.amp += (clamp(need + (1 - soar) * 0.55 - soar * 0.35, 0.02, 1) - b.amp) * damp(3.5, dt); b.walk += dt * K.hz * (0.8 + 0.4 * b.amp) * TAU;
  }
  update(f: Pick<FrameInfo, 'dt' | 'time'>, people: readonly { x: number; z: number }[] = []) {
    const n = clamp(Math.ceil(f.dt / 0.04), 1, 60), dt = Math.min(f.dt, 2.4) / n, T = this.target;
    if (T) { const vx = (this.next.x - T.p.x) / Math.max(f.dt, 1e-3), vz = (this.next.z - T.p.z) / Math.max(f.dt, 1e-3), vy = (this.next.y - T.p.y) / Math.max(f.dt, 1e-3), a = damp(4, f.dt); if (Math.hypot(vx, vz) < 60) { T.v.x += (vx - T.v.x) * a; T.v.z += (vz - T.v.z) * a; T.v.y += (clamp(vy, -2, 2) - T.v.y) * a; } T.p.copy(this.next); }
    for (let i = 0; i < n; i++) { this.t += dt; for (const b of this.birds) this.step(b, dt, people); }
    this.write();
  }
  private write() {
    const s = new THREE.Vector3(), p = new THREE.Vector3(), gull = this.o.kind === 'gull';
    this.birds.forEach((b, i) => {
      this.e.set(b.pitch, -b.h, -b.bank); this.m.compose(p.set(b.x, b.y + (b.mode === Mode.Sit ? 0 : Math.sin(b.walk + 1.4) * -0.02 * b.amp), b.z), this.q.setFromEuler(this.e), s.setScalar(b.size)); this.mesh.setMatrixAt(i, this.m);
      const a = Math.sin(b.walk), c = Math.sin(b.walk - 1.0); this.pose.setXYZW(i, (gull ? 0.16 : 0.1) + a * b.amp * (gull ? 0.62 : 0.85), (gull ? -0.2 : -0.08) + c * b.amp * (gull ? 0.5 : 0.35) - b.amp * 0.08, b.fold, b.peck);
    });
    this.mesh.instanceMatrix.needsUpdate = true; this.pose.needsUpdate = true;
  }
  dispose() { this.object.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.customDepthMaterial?.dispose(); this.mesh.dispose(); }
}
