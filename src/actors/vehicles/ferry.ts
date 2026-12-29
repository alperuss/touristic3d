/**
 * Passenger ferry: a classic two-deck harbour ferry of our own design.
 * The traveller sits on the open starboard bench of the upper deck (VEHICLES.ferry.ride) and looks out over the water.
 * Not mirrored in left-driving countries; boarding ports on both sides.
 */
import * as THREE from 'three';
import '../../core/env';
import { VEHICLES } from '../../contracts';
import { clamp, damp, lerp, rng, smooth, type PathPoint, type Polyline3 } from '../../core/math';
import { glowPoints, marineGlass, marineMaterial, wakeMaterial } from '../../world/life/marine-kit';
import { Geo as BodyGeo, PAL_MAIN, PAL_PARS, SignAtlas, curvature, figure, paintNextStop, surfaceMaterial, type Vehicle, type VehicleOptions, type VehicleState } from './base';
import { DOOR, FERRY_BOARDING, MD, RD, UD, doorLeaf, ferryModel, gangway, hullAt, radarArm, type FerryModel, type Seat } from './ferry-model';

export { FERRY_BOARDING };
/** Good third-person camera during the ride, ship-local: from the open promenade, past the traveller, over the rail and along the ship. */
export const FERRY_CAMERA = { pos: [5.05, 6.55, 12.9] as [number, number, number], look: [5.0, 5.55, 7.6] as [number, number, number] };
const SPEC = VEHICLES.ferry, L = SPEC.length, HALF = L / 2;

// shared between all ferries
let shared: { ext: THREE.BufferGeometry[]; int: THREE.BufferGeometry; glass: THREE.BufferGeometry; leaf: THREE.BufferGeometry; gang: THREE.BufferGeometry; radar: THREE.BufferGeometry; people: THREE.BufferGeometry[]; model: FerryModel } | null = null;
function parts() {
  if (shared) return shared;
  const m2 = ferryModel(2), m1 = ferryModel(1), m0 = ferryModel(0), pose = (p: 'sit' | 'stand', inside: boolean) => { const g = new BodyGeo(); figure(g, p, { inside, lod: 1 }); return g.build(); };
  shared = { model: m2, ext: [m2, m1, m0].map((m) => m.ext.build()), int: m2.int.build(), glass: m2.glass.build(), leaf: doorLeaf().build(), gang: gangway().build(), radar: radarArm().build(), people: [pose('sit', false), pose('stand', false), pose('sit', true), pose('stand', true)] };
  for (const m of [m2, m1, m0]) for (const g of [m.ext, m.int, m.glass]) { g.pos = []; g.nor = []; g.col = []; g.mat = []; g.tint = []; g.idx = []; } // the typed arrays live on in the BufferGeometry
  return shared;
}

export function createFerry(o: VehicleOptions): Ferry { return new Ferry(o); }

export class Ferry implements Vehicle {
  readonly kind = 'ferry' as const; readonly spec = SPEC; readonly group = new THREE.Group();
  /** everything that rolls and pitches with the ship */
  readonly ship = new THREE.Group();
  private mat = marineMaterial(false, true); private wakeMat = wakeMaterial(false); private wake: THREE.Mesh; private wakePos: THREE.BufferAttribute; private grid: { d: number; y: number; sheet: number; base: number }[] = [];
  private leaves: THREE.InstancedMesh; private gangs: THREE.InstancedMesh; private radar: THREE.Mesh; private signs: SignAtlas; private glow: THREE.Points; private lod = new THREE.LOD();
  private crew: { mesh: THREE.InstancedMesh; seats: Seat[] }[] = []; private peopleMat: THREE.MeshStandardMaterial[]; private cabin = [new THREE.Color(), new THREE.Color()];
  private heading = 0; private bend = 0; private s = 0; private speed = 0; private heel = 0; private night = 0; private open = -1; private side: 1 | -1 = 1; private info = { ref: '', headsign: '', next: '', color: '#1f4e9e', textColor: '#ffffff' };
  private m = new THREE.Matrix4(); private p: PathPoint = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 };

  constructor(private o: VehicleOptions) {
    const P = parts(), near = new THREE.Group(), mesh = (g: THREE.BufferGeometry, m: THREE.Material, cast = true) => { const x = new THREE.Mesh(g, m); x.castShadow = cast; x.receiveShadow = true; return x; };
    this.group.name = 'ferry'; this.group.add(this.ship); this.ship.add(this.lod);
    near.add(mesh(P.ext[0], this.mat), mesh(P.int, this.mat, false)); const glass = mesh(P.glass, marineGlass(), false); glass.renderOrder = 3; near.add(glass);
    this.lod.addLevel(near, 0, 0.05); this.lod.addLevel(mesh(P.ext[1], this.mat), 150, 0.05); this.lod.addLevel(mesh(P.ext[2], this.mat), 480, 0.05);

    this.leaves = new THREE.InstancedMesh(P.leaf, this.mat, 4); this.gangs = new THREE.InstancedMesh(P.gang, this.mat, 2); for (const x of [this.leaves, this.gangs]) { x.castShadow = x.receiveShadow = true; x.frustumCulled = false; near.add(x); }
    this.radar = mesh(P.radar, this.mat); this.radar.position.set(0, 10.99, -9.6); near.add(this.radar);

    // destination boards, next-stop screens, pictogram menu of the counter
    const a = this.signs = new SignAtlas(512, 256, { led: { x: 0, y: 0, w: 164, h: 26, led: true }, next: { x: 0, y: 32, w: 512, h: 96, led: false }, menu: { x: 0, y: 132, w: 384, h: 120, led: false } });
    for (const f of ['right', 'left'] as const) a.quad('led', [f === 'right' ? 5.695 : -5.695, 5.28, -2], 3.95, 0.626, f);
    a.quad('led', [0, 5.27, -19.745], 3.0, 0.476, 'front'); a.quad('led', [0, 5.27, 27.375], 3.0, 0.476, 'back');
    a.quad('next', [0, 3.98, -4.33], 1.7, 0.32, 'back', { tilt: 0.12 }); a.quad('next', [0, 3.98, -4.47], 1.7, 0.32, 'front', { tilt: 0.12 }); a.quad('next', [0, 6.5, 6.53], 1.7, 0.32, 'front', { tilt: 0.1 });
    for (const f of ['right', 'left'] as const) a.quad('next', [f === 'right' ? 3.955 : -3.955, 6.855, 9], 1.3, 0.244, f, { tilt: 0.16 });
    a.quad('menu', [-2.6, 4.03, 6.38], 1.9, 0.6, 'front', { tilt: 0.1 });
    this.paintMenu(); near.add(mesh(a.build(), a.material, false));

    // people
    this.peopleMat = this.cabin.map((c) => surfaceMaterial(new THREE.MeshStandardMaterial({ vertexColors: true }), { key: 'people', uniforms: { uLamp: { value: new Float32Array(16) }, uCabin: { value: c }, uAccent: { value: new THREE.Color(0x1f9e9a) } }, fragmentPars: 'uniform float uLamp[16];', lamps: '0.0', vertexPars: PAL_PARS, vertex: PAL_MAIN }));
    const kinds = [P.model.seats.filter((q) => q.out && q.sit), [{ x: 0, y: RD, z: -10.68, h: 0, sit: false, out: true }, ...P.model.seats.filter((q) => q.out && !q.sit)], P.model.seats.filter((q) => !q.out && q.sit), P.model.seats.filter((q) => !q.out && !q.sit)];
    kinds.forEach((seats, i) => { const n = Math.min(seats.length, [26, 11, 34, 4][i]), g = P.people[i].clone(), x = new THREE.InstancedMesh(g, this.peopleMat[i >> 1], n); g.setAttribute('iPal', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)); x.count = 0; x.frustumCulled = false; x.receiveShadow = true; x.castShadow = i < 2; near.add(x); this.crew.push({ mesh: x, seats }); });

    this.glow = glowPoints(P.model.lights); this.ship.add(this.glow);
    [this.wake, this.wakePos] = this.buildWake(); this.group.add(this.wake);
    this.setSigns('', '', o.color, o.textColor); this.setDoors(0, 1); this.setPassengers(o.seed, 0.5);
  }

  // --- wake ---------------------------------------------------------------------------------
  private buildWake(): [THREE.Mesh, THREE.BufferAttribute] {
    const g = new THREE.BufferGeometry(), aW: number[] = [], idx: number[] = [], R = 34, K = 12;
    for (let i = 0; i <= R; i++) { const d = Math.pow(i / R, 1.6) * 185; for (let j = 0; j <= K; j++) { const y = (j / K * 2 - 1) * (4.5 + d * 0.36); this.grid.push({ d, y, sheet: 0, base: 0 }); aW.push(d, y, 0, 0); if (i < R && j < K) { const a = i * (K + 1) + j, b = a + K + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); } } }
    // thrown-up bow wave: a sheet that climbs the plating behind the stem and falls outwards
    for (const sd of [1, -1]) { const s0 = this.grid.length, N = 12, M = 4;
      for (let i = 0; i <= N; i++) { const q = hullAt(0.1, i / N * 0.42), d = q[1] + HALF, h = 0.85 * Math.exp(-Math.pow((d - 4.2) / 4.6, 2)) + 0.12; for (let j = 0; j <= M; j++) { const v = j / M, y = sd * (q[0] - 0.08 + v * (0.5 + d * 0.1)); this.grid.push({ d, y, sheet: 1, base: h * Math.pow(1 - v, 1.5) }); aW.push(d, y, 1, v); if (i < N && j < M) { const a = s0 + i * (M + 1) + j, b = a + M + 1; if (sd > 0) idx.push(a, b, b + 1, a, b + 1, a + 1); else idx.push(a, b + 1, b, a, a + 1, b + 1); } } } }
    const pos = new THREE.BufferAttribute(new Float32Array(this.grid.length * 3), 3).setUsage(THREE.DynamicDrawUsage), nor = new Float32Array(this.grid.length * 3); for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
    g.setAttribute('position', pos); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(aW, 4)); g.setIndex(idx);
    const m = new THREE.Mesh(g, this.wakeMat); m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = 1; m.visible = false; return [m, pos];
  }
  /** the foam lies where the ship has been, so it bends with the course */
  private layWake(path: Polyline3) {
    const k = clamp(this.speed / SPEC.maxSpeed, 0, 1.2), a = this.wakePos.array as Float32Array, c = Math.cos(this.heading), s = Math.sin(this.heading), q: PathPoint = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 };
    this.wake.visible = k > 0.04; this.wakeMat.u.uWake.value.set(L * 0.965, 11, smooth(k * 1.15), Math.max(L, this.s + HALF)); if (!this.wake.visible) return;
    let last = -1, px = 0, pz = 0, nx = 1, nz = 0;
    this.grid.forEach((v, i) => {
      if (v.sheet || v.d < L) { a[i * 3] = v.y; a[i * 3 + 1] = v.sheet ? v.base * k : 0.05; a[i * 3 + 2] = v.d - HALF; return; }
      if (v.d !== last) { last = v.d; const ss = this.s - (v.d - HALF); path.smoothAt(ss, 14, q); const dx = q.x - this.p.x, dz = q.z - this.p.z; px = dx * c + dz * s; pz = -dx * s + dz * c; const h = q.heading - this.heading, t = clamp((v.d - L) / 25, 0, 1); nx = lerp(1, Math.cos(h), t); nz = lerp(0, Math.sin(h), t); px *= t * t * (3 - 2 * t); pz = lerp(v.d - HALF, pz, t); }
      a[i * 3] = px + nx * v.y; a[i * 3 + 1] = 0.05; a[i * 3 + 2] = pz + nz * v.y;
    });
    this.wakePos.needsUpdate = true;
  }

  // --- Vehicle ------------------------------------------------------------------------------
  place(path: Polyline3, s: number) {
    path.smoothAt(s, 34, this.p); this.heading = this.p.heading; this.s = s; this.bend = curvature(path, s, 30);
    this.group.position.set(this.p.x, this.p.y, this.p.z); this.group.rotation.y = -this.heading; this.layWake(path); this.group.updateMatrixWorld(true);
  }
  setDoors(open: number, side: 1 | -1) {
    open = clamp(open, 0, 1); if (open === this.open && side === this.side) return; this.open = open; this.side = side;
    const m = this.m, slide = smooth(clamp(open / 0.65, 0, 1)), drop = smooth(clamp((open - 0.35) / 0.65, 0, 1));
    let i = 0;
    for (const sd of [1, -1] as const) {
      const q = sd === side ? slide : 0, w = sd === side ? drop : 0;
      for (const e of [-1, 1]) { m.makeRotationY(sd > 0 ? 0 : Math.PI).setPosition(sd * (DOOR.x - 0.16), (DOOR.y0 + DOOR.y1) / 2, DOOR.z + e * (0.81 + q * 1.62)); this.leaves.setMatrixAt(i++, m); }
      m.makeRotationY(sd > 0 ? 0 : Math.PI).multiply(new THREE.Matrix4().makeRotationZ(lerp(Math.PI / 2, -0.05, w))).setPosition(sd * 5.6, MD - 0.02, DOOR.z); this.gangs.setMatrixAt(sd > 0 ? 0 : 1, m);
    }
    this.leaves.instanceMatrix.needsUpdate = this.gangs.instanceMatrix.needsUpdate = true;
  }
  setSigns(ref: string, headsign: string, color: string, textColor: string) {
    this.info = { ...this.info, ref, headsign, color: color || '#1f4e9e', textColor: textColor || '#ffffff' }; this.mat.u.uTintA.value.set(this.info.color);
    this.signs.ledText('led', ref, headsign); this.paintScreens();
  }
  setNextStop(name: string) { if (name === this.info.next) return; this.info.next = name; this.paintScreens(); }
  private paintScreens() { paintNextStop(this.signs, 'next', { ...this.info, next: this.info.next || this.info.headsign }); }
  private paintMenu() {
    this.signs.paint('menu', (c, w, h) => { // pictures instead of words: works in every language
      c.fillStyle = '#20332f'; c.fillRect(0, 0, w, h); c.strokeStyle = '#c79a45'; c.lineWidth = 4; c.strokeRect(6, 6, w - 12, h - 12); c.lineCap = 'round'; c.lineJoin = 'round';
      const cup = (x: number, f: string) => { c.fillStyle = '#f4efe2'; c.beginPath(); c.roundRect(x - 20, 52, 40, 32, [3, 3, 14, 14]); c.fill(); c.strokeStyle = '#f4efe2'; c.lineWidth = 5; c.beginPath(); c.arc(x + 24, 64, 9, -1.4, 1.4); c.stroke(); c.fillStyle = f; c.fillRect(x - 16, 52, 32, 6); c.fillRect(x - 28, 88, 56, 4); steam(x); };
      const steam = (x: number) => { c.strokeStyle = 'rgba(244,239,226,.7)'; c.lineWidth = 3; for (const k of [-8, 4]) { c.beginPath(); c.moveTo(x + k, 44); c.bezierCurveTo(x + k + 8, 36, x + k - 6, 32, x + k + 3, 22); c.stroke(); } };
      cup(60, '#5a3520'); // coffee
      c.fillStyle = '#c4501e'; c.beginPath(); c.moveTo(132, 46); c.quadraticCurveTo(142, 66, 134, 86); c.lineTo(166, 86); c.quadraticCurveTo(158, 66, 168, 46); c.fill(); c.fillStyle = '#f4efe2'; c.fillRect(122, 90, 56, 4); steam(150); // glass of tea
      c.strokeStyle = '#d99a3c'; c.lineWidth = 15; c.beginPath(); c.arc(240, 66, 20, 0, 7); c.stroke(); c.fillStyle = '#f4e3b5'; for (let i = 0; i < 12; i++) c.fillRect(240 + Math.cos(i * 2.4) * 20 + (i % 3) * 3 - 3, 66 + Math.sin(i * 2.4) * 20 - 2, 4, 3); // ring bread
      c.fillStyle = '#e9a23b'; c.fillRect(308, 48, 32, 44); c.strokeStyle = '#d8452e'; c.lineWidth = 4; c.beginPath(); c.moveTo(326, 48); c.lineTo(336, 22); c.stroke(); // juice
    });
  }
  setState(o: VehicleState) {
    if (o.speed !== undefined) this.speed = o.speed;
    if (o.night !== undefined) this.night = o.night;
    const n = this.night; this.cabin[0].setRGB(0.36, 0.27, 0.17).multiplyScalar(smooth(n)); const d = lerp(0.2, 0.7, n); this.cabin[1].setRGB(d, d * 0.88, d * lerp(0.95, 0.66, n));
  }
  setPassengers(seed: number, load: number) {
    const r = rng(seed * 7919 + 11), sty = this.o.style.people, CL = [0x2f3b4d, 0x8a3b32, 0x5b6b52, 0xc7b79c, 0x3f6a86, 0x7c5b75, 0xd9d3c6, 0x30302f, 0xb8863c, 0x4c7a78, 0xe0d8c8, 0xa4553f], TR = [0x23282f, 0x3a4a63, 0x5b5348, 0x2c2a29, 0x7b7364, 0x41505a], M = new THREE.Matrix4(), V = new THREE.Vector3();
    this.crew.forEach(({ mesh, seats }, k) => {
      const pal = mesh.geometry.getAttribute('iPal') as THREE.InstancedBufferAttribute, cap = mesh.instanceMatrix.count, want = Math.min(cap, Math.round(cap * clamp(load, 0, 1))), pool = seats.map((q, i) => ({ q, w: k === 1 && i === 0 ? -1 : r() })).sort((a, b) => a.w - b.w); let n = 0;
      for (const { q, w } of pool) {
        const a = r(), b = r(), c = r(), d = r(); if (n >= want && w >= 0) break; if (n >= cap) break;
        M.makeRotationY(-(q.h + (a - 0.5) * (q.sit ? 0.25 : 0.5))).scale(V.set(lerp(0.94, 1.07, b), q.sit ? lerp(0.97, 1.03, c) : lerp(0.92, 1.06, c), lerp(0.94, 1.06, b))).setPosition(q.x, q.y, q.z); mesh.setMatrixAt(n, M);
        const scarf = r() < sty.headscarf && c < 0.6; pal.setXYZW(n, w < 0 ? sty.skin[0] : sty.skin[Math.floor(a * sty.skin.length)], w < 0 ? 0xf2f0ea : CL[Math.floor(d * CL.length)], w < 0 ? 0x1d2a3a : TR[Math.floor(b * TR.length)], w < 0 ? 0xf2f0ea : scarf ? CL[Math.floor(b * CL.length)] : sty.hair[Math.floor(c * sty.hair.length)]); n++;
      }
      mesh.count = n; mesh.instanceMatrix.needsUpdate = true; pal.needsUpdate = true; mesh.visible = n > 0;
    });
  }
  toWorld(l: readonly [number, number, number], out: THREE.Vector3) { return out.set(l[0], l[1], l[2]).applyMatrix4(this.ship.matrixWorld); }
  headingAt() { return this.heading; }
  update(dt: number, time: number) {
    // long, slow motion of 700 tons; heels outwards in a turn
    const k = clamp(this.speed / SPEC.maxSpeed, 0, 1), a = lerp(0.45, 1, k), t = time + this.o.seed * 3.7; this.heel += (clamp(-this.bend * this.speed * this.speed * 0.35, -0.045, 0.045) - this.heel) * damp(0.6, dt);
    this.ship.rotation.set(a * (Math.sin(t * 0.61) * 0.0021 + Math.sin(t * 0.97 + 1.3) * 0.001) + k * 0.0012, 0, a * (Math.sin(t * 0.52 + 0.7) * 0.011 + Math.sin(t * 0.83) * 0.005) + this.heel); this.ship.position.y = a * (Math.sin(t * 0.7 + 2) * 0.04 + Math.sin(t * 1.13) * 0.02) - 0.03;
    this.radar.rotation.y = time * 2.4; this.signs.update(time); this.group.updateMatrixWorld(true);
  }
  dispose() {
    this.group.removeFromParent(); for (const x of [this.mat, this.wakeMat, ...this.peopleMat]) x.dispose(); this.signs.dispose(); this.wake.geometry.dispose(); this.glow.geometry.dispose(); this.leaves.dispose(); this.gangs.dispose(); for (const c of this.crew) { c.mesh.geometry.dispose(); c.mesh.dispose(); }
    this.group.traverse((x) => { if (x instanceof THREE.Mesh && x.material === this.signs.material) x.geometry.dispose(); });
  }
}
