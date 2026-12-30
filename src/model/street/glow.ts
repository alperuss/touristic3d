/** Night: a soft pool of light below every street lamp and a small halo around its head. One draw call for the whole view; the list is that of world/life/lamps.ts. */
import * as THREE from 'three';
import { GLSL_ATMOS, GLSL_GLOBALS, globalUniforms } from '../../core/env';
import { lampCells, LAMP_FLOATS as S } from '../../world/life/lamps';

const REACH = 760, MAX = 1400;
/** added to the phase of a light without a bare lamp (roof of a stop, kiosk): it has no halo */
export const HIDDEN = 10;
export class Glow {
  readonly mesh: THREE.Mesh; private data = new THREE.InstancedInterleavedBuffer(new Float32Array(MAX * S), S); private g = new THREE.InstancedBufferGeometry(); private at = new THREE.Vector3(1e9, 0, 0); private seen = -1; private mat: THREE.ShaderMaterial;
  constructor() {
    const g = this.g, corner = new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1]), 3); g.setAttribute('position', corner); g.setIndex([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7]); g.instanceCount = 0; this.data.setUsage(THREE.DynamicDrawUsage);
    for (const [k, s, o] of [['iPos', 3, 0], ['iHead', 3, 3], ['iR', 2, 6], ['iCol', 3, 8], ['iSlope', 2, 11]] as const) g.setAttribute(k, new THREE.InterleavedBufferAttribute(this.data, s, o));
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneMinusDstColorFactor, blendDst: THREE.OneFactor /* rows of lamps add up softly, never to a white stripe */, uniforms: { ...globalUniforms(), uPx: { value: 0.001 } },
      vertexShader: /* glsl */`attribute vec3 iPos; attribute vec3 iHead; attribute vec2 iR; attribute vec3 iCol; attribute vec2 iSlope; varying vec3 vC; varying vec3 vCol; varying vec3 vW; uniform vec4 gEnv; uniform float uPx;
        void main(){ vC = position; float ph = mod( iR.y, 10.0 ), on = smoothstep( 0.22 + 0.2 * ph, 0.32 + 0.2 * ph, gEnv.y ); vCol = mix( iCol, vec3( 1.0, 0.8, 0.54 ) * max( iCol.r, iCol.b ), 0.45 ) * on; vec4 v;
          if ( position.z < 0.5 ) { float d = distance( cameraPosition, iPos ); vec2 q = position.xy * iR.x + iHead.xz; vW = iPos + vec3( q.x, dot( q, iSlope ) + 0.05 + d * 0.0012, q.y ); v = viewMatrix * vec4( vW, 1.0 ); vCol *= 0.2 * mix( 0.22, 1.0, smoothstep( 22.0, 65.0, d ) ); /* close by the lamps are real light */ }
          else { vW = iPos + iHead; v = viewMatrix * vec4( vW, 1.0 ); float s = max( 0.6, - v.z * uPx * 2.4 ); vCol *= mix( 0.6, 0.14, smoothstep( 0.6, 3.5, s ) ); v.xy += position.xy * s; v.z += 0.35; }
          if ( on < 0.01 || ( iR.y > 5.0 && position.z > 0.5 ) ) v = vec4( 0.0, 0.0, 1.0, 1.0 ); gl_Position = projectionMatrix * v; }`,
      fragmentShader: /* glsl */`varying vec3 vC; varying vec3 vCol; varying vec3 vW; ${GLSL_GLOBALS} ${GLSL_ATMOS}
        void main(){ float r = dot( vC.xy, vC.xy ); if ( r > 1.0 ) discard; float a = vC.z < 0.5 ? ( 1.0 - r ) * ( 1.0 - r ) : exp( - r * 8.0 ) * ( 1.0 - r ); gl_FragColor = vec4( vCol * a * ( 1.0 - 0.7 * fogAmount( cameraPosition, vW ) ), 1.0 );
          #include <colorspace_fragment>
        }`,
    });
    const m = (this.mesh = new THREE.Mesh(g, this.mat)); m.renderOrder = 6; m.name = 'lamp-glow'; m.frustumCulled = false; m.visible = false;
    m.onBeforeRender = (r, _s, cam) => { this.mat.uniforms.uPx.value = (2 * Math.tan(((cam as THREE.PerspectiveCamera).fov * Math.PI) / 360)) / r.domElement.height; this.mat.uniformsNeedUpdate = true; };
  }
  update(p: THREE.Vector3, night: number) {
    if (night <= 0.2) { this.mesh.visible = false; return; } if (this.seen !== lampCells.version || p.distanceTo(this.at) > 30) { this.seen = lampCells.version; this.at.copy(p); this.fill(p); } this.mesh.visible = this.g.instanceCount > 0;
  }
  private fill(p: THREE.Vector3) {
    const o = this.data.array as Float32Array; let n = 0; for (const c of lampCells.map.values()) { const q = c.data; if (Math.abs(c.x - p.x) > REACH + 330 || Math.abs(c.z - p.z) > REACH + 330) continue; for (let i = 0; i < q.length && n < MAX; i += S) { const x = c.x + q[i], z = c.z + q[i + 2]; if (Math.hypot(x - p.x, z - p.z) > REACH) continue; o.set(q.subarray(i, i + S), n * S); o[n * S] = x; o[n * S + 2] = z; n++; } }
    this.g.instanceCount = n; this.data.clearUpdateRanges(); this.data.addUpdateRange(0, n * S); this.data.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.g.dispose(); this.mat.dispose(); }
}
