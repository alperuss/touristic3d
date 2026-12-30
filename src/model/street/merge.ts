/**
 * Many small models in ONE draw call: the copies near the camera are written into one buffer whenever the camera has moved a few metres.
 * A few hundred posts and benches are some ten thousand corners, which takes less than a millisecond; instances would need a draw call per model.
 */
import * as THREE from 'three';
import { halves, solid, type Solid, type SolidArrays } from '../kit';
import { AMBER, CYCLE, GREEN, RED_AMBER } from '../../world/props/signals';

/** lamps of the traffic lights, in aBone of a template: 1 + code * CYCLE; the clock offset of the junction (whole seconds) is added per copy */
export const enum Bulb { Red, Amber, Green, WalkRed, WalkGreen }
export const bulb = (b: Bulb) => 1 + b * CYCLE;
const f = (n: number) => n.toFixed(2), STYLE = { uRedAmber: { value: 0 } };
export const redAmber = (on: boolean) => { STYLE.uRedAmber.value = on ? 1 : 0; };
const SIGNALS = /* glsl */`
  if ( aBone > 0.5 ) { float q = aBone - 1.0, code = floor( q / ${f(CYCLE)} + 0.001 ), c = mod( gEnv.x + q - code * ${f(CYCLE)}, ${f(CYCLE)} ), g = step( c, ${f(GREEN)} ), on;
    if ( code < 0.5 ) on = step( ${f(GREEN + AMBER)}, c ); else if ( code < 1.5 ) on = max( ( 1.0 - g ) * step( c, ${f(GREEN + AMBER)} ), uRedAmber * step( ${f(CYCLE - RED_AMBER)}, c ) ); else if ( code < 2.5 ) on = g;
    else { float walk = step( c, ${f(GREEN - 5)} ), blink = g * ( 1.0 - walk ) * step( 0.5, fract( c * 1.2 ) ); on = code < 3.5 ? 1.0 - g : max( walk, blink ); }
    vPart = on > 0.5 ? 4.0 : 0.0; if ( on < 0.5 ) vColor.rgb *= 0.13; }`;
let street: Solid | null = null;
/** the one material of furniture, stops and passages */
export const streetMaterial = (): Solid => (street ??= Object.assign(solid({ key: 'street', bones: true, cutaway: true, pars: 'uniform vec4 gEnv; uniform float uRedAmber;', vertex: SIGNALS, uniforms: STYLE }), { name: 'street' }));

export class Merged {
  readonly mesh: THREE.Mesh; v = 0; i = 0; copies = 0;
  private p!: Float32Array; private n!: Int8Array; private c!: Uint8Array; private e!: Uint16Array; private b!: Uint8Array; private ix!: Uint32Array; private g!: THREE.BufferGeometry;
  constructor(m: THREE.Material, name: string, o: { cast?: boolean; receive?: boolean } = {}) { this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), m); this.mesh.name = name; this.mesh.frustumCulled = false; this.mesh.castShadow = o.cast ?? true; this.mesh.receiveShadow = o.receive ?? true; this.mesh.visible = false; this.room(4096, 8192); }
  get triangles() { return this.i / 3; }
  private room(v: number, i: number) {
    if (this.p && v <= this.p.length / 3 && i <= this.ix.length) return; const grow = <T extends { length: number; set(a: T): void }>(old: T | undefined, a: T): T => { if (old) a.set(old); return a; }, V = Math.max(this.p ? this.p.length / 3 : 0, Math.ceil(v * 1.4)), I = Math.max(this.ix?.length ?? 0, Math.ceil(i * 1.4));
    this.p = grow(this.p, new Float32Array(V * 3)); this.n = grow(this.n, new Int8Array(V * 4)); this.c = grow(this.c, new Uint8Array(V * 4)); this.e = grow(this.e, new Uint16Array(V * 4)); this.b = grow(this.b, new Uint8Array(V)); this.ix = grow(this.ix, new Uint32Array(I)); this.g?.dispose(); const g = (this.g = new THREE.BufferGeometry()), D = THREE.DynamicDrawUsage;
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(D)); g.setAttribute('normal', new THREE.BufferAttribute(this.n, 4, true).setUsage(D)); g.setAttribute('color', new THREE.BufferAttribute(this.c, 4, true).setUsage(D)); g.setAttribute('aE', halves(this.e).setUsage(D)); g.setAttribute('aBone', new THREE.BufferAttribute(this.b, 1).setUsage(D)); g.setIndex(new THREE.BufferAttribute(this.ix, 1).setUsage(D)); this.mesh.geometry = g;
  }
  begin() { this.v = this.i = this.copies = 0; }
  /** a copy standing at x, y, z, its front turned to heading h; `s` = size (things grow out of the ground where their range ends), `tint` for the parts that take a colour, `bone` added to moving parts */
  add(a: SolidArrays, x: number, y: number, z: number, h: number, s = 1, tint = 0xffffff, bone = 0) {
    const n = a.position.length / 3, k = a.index.length, v0 = this.v, c = Math.cos(h), q = Math.sin(h); this.room(v0 + n, this.i + k); const { p, n: N, c: K, e, b, ix } = this, P = a.position, A = a.normal, C = a.color, r = (tint >> 16) & 255, g = (tint >> 8) & 255, l = tint & 255;
    for (let i = 0; i < n; i++) {
      const j = i * 3, o = (v0 + i) * 3, w = (v0 + i) * 4, m = i * 4, X = P[j] * s, Z = P[j + 2] * s, u = A[j], t = A[j + 2]; p[o] = x + X * c - Z * q; p[o + 1] = y + P[j + 1] * s; p[o + 2] = z + X * q + Z * c; N[w] = u * c - t * q; N[w + 1] = A[j + 1]; N[w + 2] = u * q + t * c;
      if (C[m + 3] === 1) { K[w] = (C[m] * r) / 255; K[w + 1] = (C[m + 1] * g) / 255; K[w + 2] = (C[m + 2] * l) / 255; K[w + 3] = 0; } else { K[w] = C[m]; K[w + 1] = C[m + 1]; K[w + 2] = C[m + 2]; K[w + 3] = C[m + 3]; }
      b[v0 + i] = a.aBone?.[i] ? a.aBone[i] + bone : 0;
    }
    e.set(a.aE, v0 * 4); const I = a.index, i0 = this.i; for (let i = 0; i < k; i++) ix[i0 + i] = I[i] + v0; this.v += n; this.i += k; this.copies++;
  }
  end() {
    this.mesh.visible = this.i > 0; this.g.setDrawRange(0, this.i); if (!this.i) return; { const f = this.g.attributes.aE.array; if (f instanceof Float32Array) for (let i = 0; i < this.v * 4; i++) f[i] = THREE.DataUtils.fromHalfFloat(this.e[i]); /* a browser without half floats: not the same memory */ } for (const [k, a] of Object.entries(this.g.attributes)) { const t = a as THREE.BufferAttribute; t.clearUpdateRanges(); t.addUpdateRange(0, this.v * (k === 'position' ? 3 : k === 'aBone' ? 1 : 4)); t.needsUpdate = true; } const t = this.g.index!; t.clearUpdateRanges(); t.addUpdateRange(0, this.i); t.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.g.dispose(); }
}
