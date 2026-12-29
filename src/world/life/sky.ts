/**
 * Things that hang in the sky and make a place feel alive: hot-air balloons (Cappadocia, Bagan, Serengeti-like landscapes)
 * and kites over beaches and parks. Plain stripes only. One draw call each (balloons + 1 for the burner glow at night).
 */
import * as THREE from 'three';
import '../../core/env';
import { G } from '../../core/env';
import { TAU, clamp, lerp, rng, smoothstep } from '../../core/math';
import type { FrameInfo, WorldPart } from '../layer';
import { extend } from '../../core/env';
import { Geo, Pat, glowMaterial, type P3 } from './marine-kit';

const PALETTE = [0xd8452e, 0x1f4e9e, 0x1f9e9a, 0xf0b23c, 0xf4efe2, 0x7a3f7a, 0xe07a3a, 0x3f7a4a, 0xb8324a, 0x2f86b8];
const HB = 20 /* envelope height */, RB = 8.6, Y0 = 3.4 /* mouth above the basket floor */;
/** profile of the envelope, v = 0 mouth .. 1 crown */
const envelope = (v: number): [number, number] => { const a = v * Math.PI * 0.94 + 0.06 * Math.PI, y = v < 0.42 ? lerp(0, 0.36, Math.pow(v / 0.42, 1.0)) : 0.36 + 0.64 * Math.sin((v - 0.42) / 0.58 * Math.PI / 2); void a; const r = v < 0.42 ? lerp(0.13, 0.86, Math.sin(v / 0.42 * Math.PI / 2 * 0.92) / Math.sin(Math.PI / 2 * 0.92)) : Math.cos(Math.pow((v - 0.42) / 0.58, 1.05) * Math.PI / 2) * lerp(0.86, 1, 1) * lerp(0.86, 1.06, smoothstep(0.42, 0.6, v)); return [Math.max(0.001, r) * RB, Y0 + y * HB]; };

export interface BalloonsOptions { centre: readonly [number, number, number]; radius: number; count?: number; seed?: number; ground?: (x: number, z: number) => number }
/** 12-20 balloons drifting slowly with the morning wind; those that leave the area fade in again on the other side */
export class Balloons implements WorldPart {
  readonly object = new THREE.Group(); private mesh: THREE.InstancedMesh; private glow: THREE.Points; private list: { x: number; z: number; y: number; ph: number; yaw: number; size: number; vy: number }[] = []; private burn: THREE.InstancedBufferAttribute; private m = new THREE.Matrix4();
  constructor(private o: BalloonsOptions) {
    const n = o.count ?? 16, r = rng((o.seed ?? 1) * 911 + 3), g = new Geo(), GORES = 24, ROWS = 15, uv: number[] = [];
    // envelope: gores bulge between the load tapes
    const rows: P3[][] = Array.from({ length: ROWS + 1 }, (_, i) => { const [R, y] = envelope(i / ROWS); return Array.from({ length: GORES * 2 }, (_, j): P3 => { const a = j / (GORES * 2) * TAU, k = j % 2 ? 1.0 : 0.982; return [Math.cos(a) * R * k, y, Math.sin(a) * R * k]; }); });
    g.paint({ hex: 0xffffff, rough: 0.62 }); g.loft(rows, { closed: true, flip: true }); g.loft(rows.slice(0, 5), { closed: true }); // and its inside near the mouth
    for (let i = 0; i < g.pos.length / 3; i++) uv.push(1);
    // skirt, burner, basket with leather rim, ropes, people
    g.paint({ hex: 0x2b2f33, rough: 0.9 }); g.loft([0, 1].map((k) => Array.from({ length: 16 }, (_, j): P3 => { const a = j / 16 * TAU, R = lerp(0.95, 1.1, k); return [Math.cos(a) * R, Y0 - 0.55 + k * 0.6, Math.sin(a) * R]; })), { closed: true, flip: true });
    g.paint({ hex: 0xb9bec0, rough: 0.3, metal: 0.8 }); for (const s of [-1, 1]) g.cyl([s * 0.24, 2.25, 0], [s * 0.24, 2.62, 0], 0.13, 0.16, 10); g.box(0, 2.22, 0, 1.3, 0.05, 0.9, 0.02);
    g.paint({ hex: 0xb07f45, rough: 0.9, pat: Pat.Canvas }); g.box(0, 0.6, 0, 1.9, 1.15, 1.35, 0.12); g.paint({ hex: 0x6b4226, rough: 0.7 }); g.box(0, 1.2, 0, 2.02, 0.13, 1.47, 0.06); g.box(0, 0.07, 0, 1.98, 0.12, 1.43, 0.05); g.paint({ hex: 0x3a2a1c, rough: 0.9 }); g.box(0, 1.262, 0, 1.6, 0.01, 1.05);
    for (const x of [-0.85, 0.85]) for (const z of [-0.58, 0.58]) { g.paint({ hex: 0x6b4226, rough: 0.7 }); g.cyl([x, 1.2, z], [x * 0.7, 2.22, z * 0.7], 0.03, 0.03, 6); g.paint({ hex: 0x4a4a48, rough: 0.8 }); g.cyl([x * 0.7, 2.22, z * 0.7], [x * 1.05, Y0 + 0.02, z * 1.4], 0.012, 0.012, 3, false); }
    for (const [x, z, c, k] of [[-0.5, -0.2, 0xb8432f, 0], [0.1, 0.25, 0x2f5f86, 1], [0.55, -0.15, 0xe3d9c4, 2]] as const) { g.paint({ hex: c, rough: 0.85 }); g.box(x, 1.42, z, 0.42, 0.45, 0.25, 0.09); g.paint({ hex: [0xe0b490, 0xb98055, 0x8a5a3a][k], rough: 0.7 }); g.sphere(x, 1.79, z, 0.115, 8, 0.14); g.paint({ hex: 0x2a1d16, rough: 0.8 }); g.sphere(x, 1.83, z + 0.02, 0.12, 8, 0.12); }
    while (uv.length < g.pos.length / 3) uv.push(0);
    const b = g.build(); b.setAttribute('aE', new THREE.Float32BufferAttribute(uv, 1)); b.deleteAttribute('aM'); b.deleteAttribute('aT'); const A = new Float32Array(n * 3), B = new Float32Array(n * 3), P = new Float32Array(n * 3), c = new THREE.Color();
    for (let i = 0; i < n; i++) { const p = Math.floor(r() * PALETTE.length), q = (p + 1 + Math.floor(r() * (PALETTE.length - 1))) % PALETTE.length; c.set(PALETTE[p]).toArray(A, i * 3); c.set(r() < 0.45 ? 0xf4efe2 : PALETTE[q]).toArray(B, i * 3); P[i * 3] = Math.floor(r() * 6); P[i * 3 + 1] = 2 + Math.floor(r() * 3); P[i * 3 + 2] = r(); const a = r() * TAU, d = Math.sqrt(r()) * o.radius; this.list.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, y: 12 + Math.pow(r(), 1.4) * 260, ph: r() * 100, yaw: r() * TAU, size: lerp(0.86, 1.12, r()), vy: r() }); }
    this.burn = new THREE.InstancedBufferAttribute(new Float32Array(n), 1); b.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 3)); b.setAttribute('iC', new THREE.InstancedBufferAttribute(B, 3)); b.setAttribute('iP', new THREE.InstancedBufferAttribute(P, 3)); b.setAttribute('iBurn', this.burn);
    const mat = extend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 }), {
      key: 'balloon', vertexPars: 'attribute float aE; attribute vec3 iA; attribute vec3 iC; attribute vec3 iP; attribute float iBurn; varying vec3 vE; varying vec3 vA; varying vec3 vC2; varying vec3 vP; varying float vB;',
      vertex: 'vE = vec3( aE, atan( position.z, position.x ) / 6.2831853, position.y ); vA = iA; vC2 = iC; vP = iP; vB = iBurn; if( aE > 0.5 ) vE.y = 0.0;', fragmentPars: 'varying vec3 vE; varying vec3 vA; varying vec3 vC2; varying vec3 vP; varying float vB; varying vec3 vQ;',
      color: /* glsl */`if( vE.x > 0.5 ){ float u = ( atan( vQ.z, vQ.x ) / 6.2831853 + 0.5 ) * 24.0, h = ( vE.z - ${Y0.toFixed(2)} ) / ${HB.toFixed(1)}; int p = int( vP.x + 0.5 ); float k;
        if( p == 0 ) k = step( 0.5, fract( u / ( 2.0 * floor( vP.y ) ) ) ); else if( p == 1 ) k = step( 0.5, fract( h * 5.0 ) ); else if( p == 2 ) k = step( 0.5, fract( u / 8.0 + h * 1.5 ) ); else if( p == 3 ) k = step( 0.44, h ) * step( h, 0.7 ); else if( p == 4 ) k = abs( step( 0.5, fract( u / 6.0 ) ) - step( 0.62, h ) ); else k = step( 0.5, fract( abs( fract( u / 6.0 ) - 0.5 ) + h * 4.0 ) );
        vec3 c = mix( vA, vC2, k ); c = mix( c, vC2, step( 0.955, h ) ); c = mix( c, vA * 0.8, step( h, 0.045 ) ); float w = fwidth( u ), seam = 1.0 - smoothstep( 0.03, 0.03 + w, abs( fract( u + 0.5 ) - 0.5 ) ); c *= 1.0 - 0.28 * seam * clamp( 1.4 - w * 3.0, 0.0, 1.0 ); float hh = h * 26.0, w2 = fwidth( hh ); c *= 1.0 - 0.1 * ( 1.0 - smoothstep( 0.03, 0.03 + w2, abs( fract( hh ) - 0.5 ) ) ) * clamp( 1.4 - w2 * 3.0, 0.0, 1.0 ); diffuseColor.rgb = c; }`,
      // the cloth is translucent: a little daylight from behind, and the burner lights it from inside
      emissive: `if( vE.x > 0.5 ){ float h = ( vE.z - ${Y0.toFixed(2)} ) / ${HB.toFixed(1)}; totalEmissiveRadiance += diffuseColor.rgb * ( gSunCol * 0.1 * ( 1.0 - gEnv.y ) + vec3( 1.0, 0.62, 0.28 ) * vB * mix( 0.05, 2.1, smoothstep( 0.0, 0.5, gEnv.y ) ) * exp( - h * 2.6 ) ); }`,
    });
    const base = mat.onBeforeCompile; mat.onBeforeCompile = (s, x) => { base.call(mat, s, x); s.vertexShader = s.vertexShader.replace('varying float vB;', 'varying float vB; varying vec3 vQ;').replace('vB = iBurn;', 'vB = iBurn; vQ = position;'); };
    this.mesh = new THREE.InstancedMesh(b, mat, n); this.mesh.frustumCulled = false; this.mesh.castShadow = true; this.mesh.receiveShadow = false; this.object.add(this.mesh); this.object.name = 'balloons';
    const gl = new THREE.BufferGeometry(); gl.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); gl.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); gl.setAttribute('aSize', new THREE.BufferAttribute(new Float32Array(n).fill(3.2), 1)); this.glow = new THREE.Points(gl, glowMaterial()); this.glow.frustumCulled = false; this.glow.renderOrder = 5; this.object.add(this.glow);
  }
  update(f: Pick<FrameInfo, 'time'>) {
    const { centre: C, radius: R } = this.o, t = f.time, q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), P = this.glow.geometry.attributes, D = R * 2;
    this.list.forEach((b, i) => {
      const alt = b.y + Math.sin(t * 0.021 + b.ph) * 9 + Math.sin(t * 0.007 + b.ph * 2) * 16, v = 0.8 + alt * 0.006; // higher balloons catch more wind
      const x = (((b.x + R + t * v * 0.92) % D) + D) % D - R, z = (((b.z + R + t * v * 0.38) % D) + D) % D - R, edge = smoothstep(0, R * 0.12, R - Math.max(Math.abs(x), Math.abs(z))), gx = C[0] + x, gz = C[2] + z, y = Math.max((this.o.ground?.(gx, gz) ?? C[1]) + 6, C[1] + alt);
      this.m.compose(p.set(gx, y, gz), q.setFromAxisAngle(Y, b.yaw + t * 0.012 * (b.vy - 0.5)), s.setScalar(Math.max(0.001, b.size * edge))); this.mesh.setMatrixAt(i, this.m);
      const on = smoothstep(0.35, 0.5, Math.sin(t * 0.55 + b.ph) + 0.3 * Math.sin(t * 0.23 + b.ph * 3)), k = on * (0.85 + 0.15 * Math.sin(t * 31 + i)) + 0.12; this.burn.setX(i, k); P.position.setXYZ(i, gx, y + 3 * b.size, gz); P.color.setXYZ(i, on * 1.1, on * 0.66, on * 0.26);
    });
    this.mesh.instanceMatrix.needsUpdate = true; this.burn.needsUpdate = true; P.position.needsUpdate = P.color.needsUpdate = true; this.glow.visible = G.gEnv[1] > 0.05;
  }
  dispose() { this.object.removeFromParent(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); this.glow.geometry.dispose(); }
}

/** Delta and diamond kites with tails and lines, for beaches and parks. */
export class Kites implements WorldPart {
  readonly object: THREE.Mesh; private pos: THREE.BufferAttribute; private col: THREE.BufferAttribute; private list: { x: number; z: number; len: number; ph: number; c: THREE.Color[]; delta: boolean; el: number }[] = []; private V = 0;
  private static TAIL = 14; private static LINE = 10;
  constructor(private o: { centre: readonly [number, number, number]; radius: number; count?: number; seed?: number; ground?: (x: number, z: number) => number }) {
    const n = o.count ?? 6, r = rng((o.seed ?? 1) * 577 + 9), idx: number[] = []; this.V = 8 + (Kites.TAIL + 1) * 2 + (Kites.LINE + 1) * 2;
    for (let i = 0; i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * o.radius; this.list.push({ x: o.centre[0] + Math.cos(a) * d, z: o.centre[2] + Math.sin(a) * d, len: 32 + r() * 34, ph: r() * 50, c: [0, 1, 2].map(() => new THREE.Color(PALETTE[Math.floor(r() * PALETTE.length)])), delta: r() < 0.5, el: 0.62 + r() * 0.3 }); const b = i * this.V; idx.push(b, b + 1, b + 2, b + 3, b + 4, b + 5); for (const [s, k] of [[b + 8, Kites.TAIL], [b + 8 + (Kites.TAIL + 1) * 2, Kites.LINE]]) for (let j = 0; j < k; j++) idx.push(s + j * 2, s + j * 2 + 1, s + j * 2 + 3, s + j * 2, s + j * 2 + 3, s + j * 2 + 2); }
    const g = new THREE.BufferGeometry(); this.pos = new THREE.BufferAttribute(new Float32Array(n * this.V * 3), 3).setUsage(THREE.DynamicDrawUsage); this.col = new THREE.BufferAttribute(new Float32Array(n * this.V * 3), 3); const nor = new Float32Array(n * this.V * 3); for (let i = 0; i < nor.length; i += 3) { nor[i + 1] = 0.8; nor[i + 2] = 0.6; } g.setAttribute('position', this.pos); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('color', this.col); g.setIndex(idx);
    this.list.forEach((k, i) => { const b = i * this.V; for (let v = 0; v < this.V; v++) { const c = v < 3 ? k.c[0] : v < 6 ? k.c[1] : v < 8 + (Kites.TAIL + 1) * 2 ? k.c[Math.floor((v - 8) / 4) % 3] : new THREE.Color(0x55504a); this.col.setXYZ(b + v, c.r, c.g, c.b); } });
    this.object = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 })); this.object.name = 'kites'; this.object.frustumCulled = false; this.object.castShadow = false;
  }
  update(f: Pick<FrameInfo, 'time'>) {
    const t = f.time, wd = 0.7, X = new THREE.Vector3(), U = new THREE.Vector3(), R = new THREE.Vector3(), F = new THREE.Vector3(), H = new THREE.Vector3(), put = (i: number, v: THREE.Vector3) => this.pos.setXYZ(i, v.x, v.y, v.z), w = new THREE.Vector3();
    this.list.forEach((k, i) => {
      const b = i * this.V, az = wd + Math.sin(t * 0.33 + k.ph) * 0.42 + Math.sin(t * 0.81 + k.ph * 2) * 0.12, el = clamp(k.el + Math.sin(t * 0.47 + k.ph * 3) * 0.16, 0.3, 1.25), y0 = (this.o.ground?.(k.x, k.z) ?? this.o.centre[1]) + 1.2;
      H.set(k.x, y0, k.z); F.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)); X.copy(H).addScaledVector(F, k.len); const roll = Math.cos(t * 0.33 + k.ph) * 0.35 + Math.sin(t * 2.3 + k.ph) * 0.06; R.set(Math.cos(az), 0, Math.sin(az)); U.crossVectors(R, F).normalize(); w.copy(R); R.multiplyScalar(Math.cos(roll)).addScaledVector(U, Math.sin(roll)); U.multiplyScalar(Math.cos(roll)).addScaledVector(w, -Math.sin(roll));
      const S = k.delta ? [[0, 0.75], [-1.35, -0.55], [0, -0.35]] : [[0, 0.85], [-0.72, 0.15], [0, -0.95]], sag = 0.16, P = (a: number, h: number) => w.copy(X).addScaledVector(R, a).addScaledVector(U, h).addScaledVector(F, Math.abs(a) * sag); // left and right half
      put(b, P(S[0][0], S[0][1])); put(b + 1, P(S[1][0], S[1][1])); put(b + 2, P(S[2][0], S[2][1])); put(b + 3, P(S[0][0], S[0][1])); put(b + 4, P(S[2][0], S[2][1])); put(b + 5, P(-S[1][0], S[1][1])); put(b + 6, X); put(b + 7, X);
      for (let j = 0; j <= Kites.TAIL; j++) { const q = j / Kites.TAIL, a = Math.sin(t * 3.4 - q * 7 + k.ph) * 0.5 * q, h = S[2][1] - q * 4.2, d = q * q * 2.2; for (const e of [0, 1]) { P(a + (e - 0.5) * 0.11, h).addScaledVector(F, d + Math.cos(t * 2.7 - q * 6) * 0.2 * q); put(b + 8 + j * 2 + e, w); } }
      for (let j = 0; j <= Kites.LINE; j++) { const q = j / Kites.LINE; for (const e of [0, 1]) { w.lerpVectors(H, X, q); w.y -= Math.sin(q * Math.PI) * k.len * 0.05; w.x += (e - 0.5) * 0.02; put(b + 8 + (Kites.TAIL + 1) * 2 + j * 2 + e, w); } }
    });
    this.pos.needsUpdate = true;
  }
  dispose() { this.object.removeFromParent(); this.object.geometry.dispose(); (this.object.material as THREE.Material).dispose(); }
}
