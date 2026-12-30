/** The traveller, the hero of the film: one draw call, bones in the vertex shader, the motion of actors/traveller (rig, anims). See `Traveller`. */
import * as THREE from 'three';
import type { Anim } from '../../contracts';
import * as M from '../../actors/traveller/anims';
import { A, armAt, P, Rig } from '../../actors/traveller/rig';
import { ARM_BACK, B, makeBody, restBones, type Body } from '../../actors/traveller/skeleton';
import { GLSL_GLOBALS } from '../../core/env';
import { clamp, damp, rng, smooth, smoothstep } from '../../core/math';
import { shadowOf, solid, type SolidOptions } from '../kit';
import { BONES, buildInSteps, buildTraveller, PALETTES, STRAPS, type TravellerBody } from './traveller-body';

export type StyleId = 'a' | 'b';
export interface TravellerOptions { style?: StyleId; seed?: number }
export interface Traveller {
  /** origin at the feet, faces -Z; move it along the ground at the speed given to setAnim */
  readonly group: THREE.Group;
  readonly height: number;
  /** pitch of the ground along the walking direction in radians (up +); lets the feet meet a sloping street */
  slope: number;
  setAnim(a: Anim, speed: number): void;
  update(dt: number): void;
  /** world position between the eyes */
  headWorld(out: THREE.Vector3): THREE.Vector3;
  lookAt(world: THREE.Vector3 | null): void;
  setFirstPerson(on: boolean): void;
  readonly triangles: number;
  dispose(): void;
}
const FADE: Partial<Record<Anim, number>> = { walk: 0.24, stairsUp: 0.22, stairsDown: 0.22, sit: 0.3, tap: 0.2, press: 0.2 };
const EYES = new Set<Anim>(['idle', 'stand', 'sit', 'lookUp', 'walk']);
const v = new THREE.Vector3(), m4 = new THREE.Matrix4();

/** one body per look, it stays for the next trip: a hundred kilobytes */
const bodies = new Map<StyleId, TravellerBody & { body: Body }>();
function keep(s: StyleId, body: Body, t: TravellerBody) { const b = { ...t, body }; bodies.set(s, b); b.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.35); b.geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-1, -0.2, -1), new THREE.Vector3(1, 2.3, 1)); return b; }
function bodyOf(s: StyleId) { const b = bodies.get(s); if (b) return b; const body = makeBody(s === 'b'); return keep(s, body, buildTraveller(body, PALETTES[s])); }
/** like createTraveller, but the body is made in short steps between the pictures */
export async function loadTraveller(opts: TravellerOptions = {}): Promise<Traveller> {
  const s = opts.style ?? 'a'; if (!bodies.has(s)) { const body = makeBody(s === 'b'), g = buildInSteps(body, PALETTES[s]); for (;;) { const r = g.next(); if (r.done) { if (!bodies.has(s)) keep(s, body, r.value); break; } await new Promise((f) => setTimeout(f)); } }
  return createTraveller(opts);
}

export function createTraveller(opts: TravellerOptions = {}): Traveller {
  const style = opts.style ?? 'a', { geometry: base, hands, all, used, body } = bodyOf(style), rest = restBones(body), rand = rng((opts.seed ?? 1) * 7919 + 17), seed = rand() * 100, k = body.scale;
  // the traveller's own geometry object, because its draw range changes in first person; the buffers are shared
  const g = new THREE.BufferGeometry(); g.setIndex(base.index); for (const [n, a] of Object.entries(base.attributes)) g.setAttribute(n, a); g.boundingSphere = base.boundingSphere; g.boundingBox = base.boundingBox;
  const uB = { value: new Float32Array(used.length * 12) }, opt: SolidOptions = {
    key: `traveller${used.length}`, bones: true, uniforms: { uB }, pars: `${GLSL_GLOBALS} uniform vec4 uB[ ${used.length * 3} ];`,
    normal: 'int bI = int( aBone + 0.5 ) * 3; objectNormal = vec3( dot( uB[ bI ].xyz, objectNormal ), dot( uB[ bI + 1 ].xyz, objectNormal ), dot( uB[ bI + 2 ].xyz, objectNormal ) );',
    vertex: '{ vec4 bp = vec4( transformed, 1.0 ); transformed = vec3( dot( uB[ bI ], bp ), dot( uB[ bI + 1 ], bp ), dot( uB[ bI + 2 ], bp ) ); }',
  }, mat = solid({ ...opt, vertex: `${opt.vertex} vColor.rgb *= 1.0 + 0.85 * gEnv.y; /* stays the brightest figure at night */` }), depth = shadowOf(opt);
  const group = new THREE.Group(), mesh = new THREE.Mesh(g, mat); group.name = 'traveller'; mesh.name = 'traveller-body'; mesh.scale.setScalar(k); mesh.castShadow = mesh.receiveShadow = true; mesh.customDepthMaterial = depth; group.add(mesh);
  // in first person only the hands are drawn, the shadow stays whole
  let first = false; const range = () => g.setDrawRange(0, first ? hands : all); range(); mesh.onBeforeShadow = () => g.setDrawRange(0, all); mesh.onAfterShadow = range;

  const rig = new Rig(body, rest), now = new Float32Array(P.Count), from = new Float32Array(P.Count), next = new Float32Array(P.Count), mixA = new Float32Array(P.Count);
  let anim: Anim = 'idle', time = seed, t = 0, fade = 1, fadeT = 0.25, target = 0, speed = 0, phase = rand(), lap = 0, ready = false, glanceAt = time + 2, gy = 0, gp = 0; const look = { on: false, p: new THREE.Vector3(), y: 0, x: 0 };
  // rotation and place of every bone, parents first
  const W = Array.from({ length: BONES }, () => new THREE.Quaternion()), O = Array.from({ length: BONES }, () => new THREE.Vector3()), parent = [...rest.map((b) => b.parent), B.Spine3], origin = [...rest.map((b) => b.pos), rest[B.Spine3].pos], order: number[] = []; while (order.length < BONES) for (let i = 0; i < BONES; i++) if (!order.includes(i) && (parent[i] < 0 || order.includes(parent[i]))) order.push(i);
  rig.local[B.Phone].setFromAxisAngle(v.set(-ARM_BACK[0], -ARM_BACK[1], -ARM_BACK[2]), -M.PHONE_TURN);
  const bend = (lapped: boolean) => {
    for (const i of order) { const p = parent[i]; if (i === STRAPS) { W[i].copy(W[p]); O[i].copy(O[p]); } else if (p < 0) { W[i].copy(rig.local[i]); O[i].copy(rig.pos[i]); } else { W[i].copy(W[p]).multiply(rig.local[i]); O[i].copy(rig.pos[i]).applyQuaternion(W[p]).add(O[p]); } }
    used.forEach((b, n) => { const s = b === STRAPS ? (lapped ? 0 : 1) : b === B.Cam ? smoothstep(0.05, 0.4, now[P.CAM]) : rig.scale[b], e = m4.compose(O[b], W[b], v.set(s, s, s)).elements, r = origin[b], a = uB.value, o = n * 12; for (let y = 0; y < 3; y++) { a[o + y * 4] = e[y]; a[o + y * 4 + 1] = e[4 + y]; a[o + y * 4 + 2] = e[8 + y]; a[o + y * 4 + 3] = e[12 + y] - e[y] * r[0] - e[4 + y] * r[1] - e[8 + y] * r[2]; } });
  };

  const pose = (out: Float32Array) => {
    const c: M.Ctx = { t, time, phase, v: speed / k, body, seed, slope: api.slope }, ease = (hi: number, move: (o: Float32Array) => void) => { const w = smoothstep(0.03, hi, speed); if (w < 1) M.idle(out, c); if (w > 0) { move(w < 1 ? mixA : out); if (w < 1) blend(out, mixA, w); } };
    switch (anim) {
      case 'walk': ease(0.34, (o) => M.walk(o, c)); break; case 'stairsUp': ease(0.2, (o) => M.stairs(o, c, 1)); break; case 'stairsDown': ease(0.2, (o) => M.stairs(o, c, -1)); break;
      case 'sit': M.sit(out, c); break; case 'stand': M.stand(out, c, k); break; case 'tap': M.tap(out, c, k); break; case 'press': M.press(out, c, k); break; case 'phone': M.phone(out, c, k); break;
      case 'photo': M.photo(out, c); break; case 'lookUp': M.lookUp(out, c); break; case 'wave': M.wave(out, c); break; default: M.idle(out, c);
    }
    // the eye of the camera looks straight on, not at the hands: they come up into its picture
    if (first && (anim === 'tap' || anim === 'phone')) for (const s of [0, 1] as const) { const o = armAt(s), w = out[o + A.IK]; if (w > 0) { out[o + A.TY] += 0.15 * w; out[o + A.TZ] -= 0.075 * w; } }
  };
  /** a += (b - a) * w, with hand rotations on the short way round and IK targets kept from whoever uses them */
  const blend = (a: Float32Array, b: Float32Array, w: number) => {
    for (const s of [0, 1] as const) {
      const o = armAt(s); let d = 0; if (b[o + A.IK] <= 1e-3) for (let i = A.TX; i <= A.EZ; i++) b[o + i] = a[o + i]; else if (a[o + A.IK] <= 1e-3) for (let i = A.TX; i <= A.EZ; i++) a[o + i] = b[o + i];
      for (let i = A.QX; i <= A.QW; i++) d += a[o + i] * b[o + i]; if (d < 0) for (let i = A.QX; i <= A.QW; i++) b[o + i] = -b[o + i];
    }
    for (let i = 0; i < P.Count; i++) a[i] += (b[i] - a[i]) * w;
  };
  const aimHead = (dt: number) => {
    let ty = 0, tp = 0;
    if (look.on) {
      group.updateWorldMatrix(true, false); group.worldToLocal(v.copy(look.p)).divideScalar(k); const h = rig.wp[B.Head]; v.x -= h.x; v.y -= h.y + 0.07; v.z -= h.z; ty = Math.atan2(-v.x, -v.z); tp = Math.atan2(v.y, Math.hypot(v.x, v.z)); if (Math.abs(ty) > 2.3) { ty = 0; tp *= 0.3; } // behind: do not break the neck
    } else if (EYES.has(anim)) {
      if (time > glanceAt) { gy = (rand() - 0.5) * (rand() < 0.45 ? 1.3 : 0.35) * (anim === 'walk' ? 0.6 : 1); gp = (rand() - 0.42) * 0.22; glanceAt = time + 1.6 + rand() * 3.8; } ty = gy; tp = gp;
    }
    const f = damp(look.on ? 6 : 4.2, dt); look.y += (clamp(ty, -1.22, 1.22) - look.y) * f; look.x += (clamp(tp, -0.6, 0.85) - look.x) * f;
    now[P.NW] += look.y * 0.32; now[P.DW] += look.y * 0.48; now[P.SW] += look.y * 0.2; now[P.NF] -= look.x * 0.38; now[P.DF] -= look.x * 0.54; now[P.SF] -= look.x * 0.08;
  };

  const walks = (x: Anim) => x === 'walk' || x === 'stairsUp' || x === 'stairsDown';
  const api: Traveller = {
    group, height: 1.76 * k, slope: 0, triangles: all / 3,
    setAnim(a, s) {
      target = Math.max(0, Number.isFinite(s) ? s : 0); if (a === anim) return; if (ready) { from.set(now); fade = 0; fadeT = FADE[a] ?? 0.26; }
      if (!walks(anim) && walks(a)) { speed = target; phase = 0.62; } /* set off with a clean first step */ anim = a; t = 0;
    },
    update(dt) {
      dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.25); time += dt; t += dt; speed += (target - speed) * (ready ? damp(9, dt) : 1);
      phase += (target * dt) / (k * (anim === 'walk' ? M.strideOf(speed / k) : M.STAIR_STRIDE)); phase -= Math.floor(phase);
      pose(next); if (fade < 1) { fade = Math.min(1, fade + dt / fadeT); now.set(from); blend(now, next, smooth(fade)); } else now.set(next);
      aimHead(dt); rig.solve(now);
      // the backpack goes from the shoulders to the knees: it shrinks away in one place and grows in the other
      lap = ready ? clamp(lap + (anim === 'sit' ? dt : -dt) / 0.3, 0, 1) : anim === 'sit' ? 1 : 0; const lapped = lap > 0.5; if (lapped) rig.packOnLap(M.SEAT.lap + (now[P.HY] - M.SEAT.hip)); rig.scale[B.Pack] = Math.max(0.001, smoothstep(0, 1, Math.abs(lap * 2 - 1)));
      bend(lapped); ready = true;
    },
    headWorld(out) { const r = origin[B.Head]; group.updateWorldMatrix(true, false); return out.set(-r[0], body.eye[1] - r[1], body.eye[2] - r[2]).applyQuaternion(W[B.Head]).add(O[B.Head]).multiplyScalar(k).applyMatrix4(group.matrixWorld); },
    lookAt(w) { look.on = !!w; if (w) look.p.copy(w); },
    setFirstPerson(on) { if (on === first) return; first = on; range(); },
    dispose() { group.removeFromParent(); g.setIndex(null); for (const n of Object.keys(g.attributes)) g.deleteAttribute(n); g.dispose(); mat.dispose(); depth.dispose(); },
  };
  api.update(0); return api;
}
