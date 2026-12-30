/** The traveller: one skinned mesh (one draw call), procedural animation, see `Traveller`. */
import * as THREE from 'three';
import type { Anim } from '../../contracts';
import { angleDelta, clamp, damp, lerp, rng, smooth, smoothstep } from '../../core/math';
import { shadowTwin } from '../../world/detail';
import * as M from './anims';
import { acquireModel, releaseModel, type StyleId } from './model';
import { A, AN, armAt, P, Rig } from './rig';
import { ARM_BACK, B, SIDE } from './skeleton';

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
const v = new THREE.Vector3(), q = new THREE.Quaternion(), XA = new THREE.Vector3(1, 0, 0), YA = new THREE.Vector3(0, 1, 0);
let shadowOnly: THREE.MeshBasicMaterial | null = null;

export function createTraveller(opts: TravellerOptions = {}): Traveller {
  const style = opts.style ?? 'a', model = acquireModel(style), { body, ranges } = model, rand = rng((opts.seed ?? 1) * 7919 + 17), seed = rand() * 100, k = body.scale;
  const group = new THREE.Group(), root = new THREE.Group(); group.name = 'traveller'; root.scale.setScalar(k); group.add(root);
  const bones = model.bones.map((b, i) => { const o = new THREE.Bone(); const p = b.parent < 0 ? null : model.bones[b.parent].pos; o.position.set(b.pos[0] - (p?.[0] ?? 0), b.pos[1] - (p?.[1] ?? 0), b.pos[2] - (p?.[2] ?? 0)); o.name = String(i); return o; });
  model.bones.forEach((b, i) => { if (b.parent >= 0) bones[b.parent].add(bones[i]); }); root.add(bones[0]);
  const skeleton = new THREE.Skeleton(bones, model.bones.map((b) => new THREE.Matrix4().makeTranslation(-b.pos[0], -b.pos[1], -b.pos[2])));
  const share = () => { const g = new THREE.BufferGeometry(); for (const [n, a] of Object.entries(model.geometry.attributes)) g.setAttribute(n, a); g.setIndex(model.geometry.index); g.boundingSphere = model.geometry.boundingSphere; g.boundingBox = model.geometry.boundingBox; return g; };
  const make = (mat: THREE.Material) => { const m = new THREE.SkinnedMesh(share(), mat); m.bind(skeleton, new THREE.Matrix4()); m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.7); m.castShadow = m.receiveShadow = true; root.add(m); return m; };
  const mesh = make(model.material); mesh.name = 'traveller-body'; shadowTwin(mesh, 0.05, mesh.geometry.attributes.skinIndex as THREE.BufferAttribute);
  let ghost: THREE.SkinnedMesh | null = null; // in first person the body is invisible but still throws its shadow

  const rig = new Rig(body, model.bones), now = new Float32Array(P.Count), from = new Float32Array(P.Count), next = new Float32Array(P.Count), mixA = new Float32Array(P.Count);
  let anim: Anim = 'idle', time = seed, t = 0, fade = 1, fadeT = 0.25, target = 0, speed = 0, phase = rand(), first = false, lap = 0, ready = false;
  let blinkAt = time + 1 + rand() * 3, glanceAt = time + 2, gy = 0, gp = 0; const look = { on: false, p: new THREE.Vector3(), y: 0, x: 0, ey: 0, ex: 0 };

  const pose = (out: Float32Array) => {
    const c: M.Ctx = { t, time, phase, v: speed / k, body, seed, slope: api.slope };
    switch (anim) {
      case 'walk': { const w = smoothstep(0.03, 0.34, speed); if (w < 1) M.idle(out, c); if (w > 0) { M.walk(w < 1 ? mixA : out, c); if (w < 1) blend(out, mixA, w); } break; }
      case 'stairsUp': case 'stairsDown': { const w = smoothstep(0.03, 0.2, speed); if (w < 1) M.idle(out, c); if (w > 0) { M.stairs(w < 1 ? mixA : out, c, anim === 'stairsUp' ? 1 : -1); if (w < 1) blend(out, mixA, w); } break; }
      case 'sit': M.sit(out, c); break; case 'stand': M.stand(out, c, k); break; case 'tap': M.tap(out, c, k); break; case 'press': M.press(out, c, k); break; case 'phone': M.phone(out, c, k); break;
      case 'photo': M.photo(out, c); break; case 'lookUp': M.lookUp(out, c); break; case 'wave': M.wave(out, c); break; default: M.idle(out, c);
    }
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
    let ty = 0, tp = 0; const act = EYES.has(anim);
    if (look.on) {
      v.copy(look.p); group.updateWorldMatrix(true, false); group.worldToLocal(v).divideScalar(k); const hp = rig.wp[B.Head]; v.x -= hp.x; v.y -= hp.y + 0.07; v.z -= hp.z; ty = Math.atan2(-v.x, -v.z); tp = Math.atan2(v.y, Math.hypot(v.x, v.z));
      if (Math.abs(ty) > 2.3) { ty = 0; tp *= 0.3; } // behind: do not break the neck
    } else if (act) {
      if (time > glanceAt) { const big = rand() < 0.45; gy = (rand() - 0.5) * (big ? 1.3 : 0.35) * (anim === 'walk' ? 0.6 : 1); gp = (rand() - 0.42) * 0.22; glanceAt = time + 1.6 + rand() * 3.8; }
      ty = gy; tp = gp;
    }
    ty = clamp(ty, -1.22, 1.22); tp = clamp(tp, -0.6, 0.85); const f = damp(look.on ? 6 : 4.2, dt), e = damp(18, dt); look.y += (ty - look.y) * f; look.x += (tp - look.x) * f;
    look.ey += (clamp(ty - look.y, -0.45, 0.45) - look.ey) * e; look.ex += (clamp(tp - look.x, -0.3, 0.3) - look.ex) * e;
    now[P.NW] += look.y * 0.32; now[P.DW] += look.y * 0.48; now[P.SW] += look.y * 0.2; now[P.NF] -= look.x * 0.38; now[P.DF] -= look.x * 0.54; now[P.SF] -= look.x * 0.08;
    for (const s of [0, 1] as const) { const o = armAt(s); if (now[o + A.IK] > 0) continue; }
  };
  /** what is drawn is always one continuous index range */
  const range = (m: THREE.SkinnedMesh, a: string, z: string) => { const g = m.geometry; g.setDrawRange(ranges[a].start, ranges[z].start + ranges[z].count - ranges[a].start); };
  const visibility = () => {
    const seated = lap > 0.5; if (first) range(mesh, 'armsR', seated ? 'pack' : 'legs'); else range(mesh, 'armsR', seated ? 'head' : 'straps');
    if (ghost) { ghost.visible = first; range(ghost, 'armsR', seated ? 'head' : 'straps'); } mesh.castShadow = !first;
  };

  const api: Traveller = {
    group, height: 1.725 * k, slope: 0, triangles: model.triangles,
    setAnim(a, s) {
      target = Math.max(0, Number.isFinite(s) ? s : 0); if (a === anim) return;
      if (ready) { from.set(now); fade = 0; fadeT = FADE[a] ?? 0.26; }
      const walks = (x: Anim) => x === 'walk' || x === 'stairsUp' || x === 'stairsDown'; if (!walks(anim) && walks(a)) { speed = target; phase = 0.62; } // set off with a clean first step
      anim = a; t = 0;
    },
    update(dt) {
      dt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.25); time += dt; t += dt; speed += (target - speed) * (ready ? damp(9, dt) : 1);
      const stride = anim === 'walk' ? M.strideOf(speed / k) : M.STAIR_STRIDE; phase += target * dt / (k * stride); phase -= Math.floor(phase);
      pose(next); if (fade < 1) { fade = Math.min(1, fade + dt / fadeT); now.set(from); blend(now, next, smooth(fade)); } else now.set(next);
      aimHead(dt);
      if (time > blinkAt + 0.2) blinkAt = time + (rand() < 0.15 ? 0.25 : 1.8 + rand() * 3.6); const bl = time - blinkAt; now[P.LID] = Math.max(now[P.LID], 0.07 - look.ex * 0.4, bl > 0 ? (bl < 0.07 ? bl / 0.07 : 1 - (bl - 0.07) / 0.13) : 0);
      rig.solve(now);
      // the backpack goes from the shoulders to the knees: it shrinks away in one place and grows in the other
      const wasLap = lap > 0.5; lap = clamp(lap + (anim === 'sit' ? dt : -dt) / 0.3, 0, 1); if (!ready) lap = anim === 'sit' ? 1 : 0; if (lap > 0.5) rig.packOnLap(M.SEAT.lap + (now[P.HY] - M.SEAT.hip)); rig.scale[B.Pack] = Math.max(0.001, smoothstep(0, 1, Math.abs(lap * 2 - 1))); if (wasLap !== lap > 0.5 || !ready) visibility();
      q.setFromAxisAngle(YA, -0); rig.local[B.EyeR].setFromAxisAngle(YA, look.ey).multiply(q.setFromAxisAngle(XA, look.ex)); rig.local[B.EyeL].copy(rig.local[B.EyeR]);
      for (let i = 0; i < B.Count; i++) { const b = bones[i]; b.quaternion.copy(rig.local[i]); if (i === B.Hips || i === B.Pack || i === B.Cam) b.position.copy(rig.pos[i]); const s = rig.scale[i]; if (s !== b.scale.x) b.scale.setScalar(s); }
      ready = true;
    },
    headWorld(out) { bones[B.Head].updateWorldMatrix(true, false); const r = model.bones[B.Head].pos; return out.set(0 - r[0], body.eye[1] - r[1], body.eye[2] - r[2]).applyMatrix4(bones[B.Head].matrixWorld); },
    lookAt(w) { look.on = !!w; if (w) look.p.copy(w); },
    setFirstPerson(on) {
      if (on === first) return; first = on; if (on && !ghost) { shadowOnly ??= new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); ghost = make(shadowOnly); ghost.receiveShadow = false; ghost.name = 'traveller-shadow'; }
      visibility();
    },
    dispose() { group.removeFromParent(); skeleton.dispose(); if (releaseModel(style)) { mesh.geometry.dispose(); ghost?.geometry.dispose(); } }, // buffers are shared with other travellers of this style
  };
  bones[B.Phone].quaternion.setFromAxisAngle(v.set(-ARM_BACK[0], -ARM_BACK[1], -ARM_BACK[2]), -M.PHONE_TURN); rig.local[B.Phone].copy(bones[B.Phone].quaternion);
  api.update(0); visibility(); void angleDelta; void lerp; void AN; void SIDE;
  return api;
}
