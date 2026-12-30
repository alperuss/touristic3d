/** One material for all street furniture (surface numbers live in the vertices), night lights and overhead wires. */
import * as THREE from 'three';
import { extend, G, GLSL_ATMOS, GLSL_GLOBALS, globalUniforms } from '../../core/env';
import { LAMP_STRIDE } from './geometry';
import type { Geo } from './mesh';
import { propAtlas } from './propatlas';
import { Code } from './propgen';
import { AMBER, CYCLE, GREEN, RED_AMBER } from './signals';
import { FADE_FRAG, FADE_VERT, fadeUniforms, lodCam } from './treemat';

export const PROP_CAM = lodCam();
const f = (n: number) => n.toFixed(2);
const VPARS = `attribute vec4 aFx; uniform vec4 gEnv; varying vec4 vFx; varying float vOn; varying float vLow; ${FADE_VERT}`;
/** cloth moves, signals switch */
const MOVE = /* glsl */`
  { mat4 im = mat4( 1.0 );
    #ifdef USE_INSTANCING
      im = instanceMatrix;
    #endif
    vec3 o = ( modelMatrix * vec4( im[3].xyz, 1.0 ) ).xyz; vFade = lodFade( o ); vFx = aFx; vLow = transformed.y; float code = floor( aFx.w + 0.5 ), t = gEnv.x, w = gEnv.w; vOn = 1.0;
    if ( code == ${f(Code.Cloth)} ) { vFx.y = 0.0; float u = aFx.y, p = u * 7.5 - t * ( 3.2 + 2.5 * w ) + iFx.y * 40.0, amp = u * ( 0.10 + 0.22 * w ); transformed.z += sin( p + position.y * 0.9 ) * amp; transformed.y -= u * u * 0.55 * ( 1.0 - w ) + 0.04 * sin( p * 0.7 ) * u; transformed.x *= 1.0 - 0.06 * u; }
    else if ( code == ${f(Code.Curtain)} || code == ${f(Code.TintCloth)} ) transformed += vec3( 0.0, 0.012, 0.018 ) * w * sin( t * 2.4 + position.x * 5.0 + position.z * 4.0 + iFx.y * 30.0 );
    else if ( code > 0.5 && code < 5.5 ) { float c = mod( t + iFx.z, ${f(CYCLE)} ), g = step( c, ${f(GREEN)} );
      if ( code < 1.5 ) vOn = step( ${f(GREEN + AMBER)}, c ); else if ( code < 2.5 ) vOn = max( ( 1.0 - g ) * step( c, ${f(GREEN + AMBER)} ), iFx.w * step( ${f(CYCLE - RED_AMBER)}, c ) ); else if ( code < 3.5 ) vOn = g;
      else { float walk = step( c, ${f(GREEN - 5)} ), blink = g * ( 1.0 - walk ) * step( 0.5, fract( c * 1.2 ) ); vOn = code < 4.5 ? 1.0 - g : max( walk, blink ); } }
  }`;

export function propMaterial(fade: readonly [number, number, number, number], name: string, instanced = true, cam = PROP_CAM) {
  const m = new THREE.MeshStandardMaterial({ map: propAtlas(), vertexColors: true, roughness: 1, metalness: 1, side: THREE.FrontSide });
  extend(m, {
    key: `prop-${instanced}`, cutaway: true, uniforms: fadeUniforms(cam, fade), vertexPars: instanced ? VPARS : VPARS.replace('attribute vec4 iFx;', 'const vec4 iFx = vec4( 0.0 );'), vertex: MOVE,
    normal: `if ( abs( aFx.w - ${f(Code.Cloth)} ) < 0.5 ) { float u = aFx.y, p = u * 7.5 - gEnv.x * ( 3.2 + 2.5 * gEnv.w ) + iFx.y * 40.0 + position.y * 0.9; objectNormal = normalize( vec3( - cos( p ) * u * ( 0.34 + 0.75 * gEnv.w ) * sign( normal.z ), 0.0, sign( normal.z ) ) ); }`,
    fragmentPars: `varying vec4 vFx; varying float vOn; varying float vLow; ${FADE_FRAG}`,
    color: /* glsl */`lodDither(); float code = floor( vFx.w + 0.5 ); diffuseColor.rgb *= mix( 0.72, 1.0, smoothstep( -0.05, 0.22, vLow ) ); vec3 lampCol = diffuseColor.rgb; if ( code > 0.5 && code < 5.5 ) diffuseColor.rgb *= 0.16;`,
    rough: `roughnessFactor = clamp( vFx.x, 0.05, 1.0 ); metalnessFactor = vFx.y;`,
    normalFrag: `if ( abs( vFx.w - ${f(Code.Water)} ) < 0.5 ) normal = normalize( normal + 0.06 * vec3( sin( vFogW.x * 9.0 + gEnv.x * 3.1 ) + sin( vFogW.z * 14.0 - gEnv.x * 4.0 ), 0.0, cos( vFogW.z * 11.0 + gEnv.x * 3.6 ) ) );`,
    emissive: /* glsl */`{ float code = floor( vFx.w + 0.5 ), n = smoothstep( 0.18, 0.65, gEnv.y ); if ( code > 0.5 && code < 5.5 ) totalEmissiveRadiance += lampCol * vFx.z * vOn * mix( 0.75, 1.15, n ); else if ( abs( code - ${f(Code.Always)} ) < 0.5 ) totalEmissiveRadiance += lampCol * vFx.z; else if ( vFx.z > 0.0 ) totalEmissiveRadiance += lampCol * vFx.z * n; }`,
  });
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { prev.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <color_vertex>', `vColor = vec4( color, 1.0 );\n#ifdef USE_INSTANCING_COLOR\n if ( abs( aFx.w - ${f(Code.Tint)} ) < 0.5 || abs( aFx.w - ${f(Code.TintCloth)} ) < 0.5 ) vColor.rgb *= instanceColor.rgb;\n#endif`); };
  m.name = name; return m;
}
export function propDepth(fade: readonly [number, number, number, number], cam = PROP_CAM) {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, fadeUniforms(cam, fade), { gEnv: { value: G.gEnv } }); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VPARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${MOVE} if ( vFade < 0.5 || vFade > 2.5 ) transformed = vec3( 0.0 );`); };
  m.customProgramCacheKey = () => 'prop-depth'; return m;
}

// --------------------------------------------------------------------------------------- night
/** pool of light on the ground + halo around the head, additive, one draw call per cell */
let lampMat: THREE.ShaderMaterial | undefined, lampGeo: { corner: THREE.BufferAttribute; index: THREE.BufferAttribute } | undefined;
export function lampLights(data: Float32Array): THREE.Mesh | null {
  const n = data.length / LAMP_STRIDE; if (!n) return null;
  lampMat ??= new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...globalUniforms(), uPx: { value: 1 } }, toneMapped: true,
    vertexShader: /* glsl */`attribute vec3 corner; attribute vec3 iPos; attribute vec3 iHead; attribute vec2 iR; attribute vec3 iCol; attribute vec2 iSlope; varying vec2 vC; varying vec3 vCol; varying vec3 vW; varying float vHalo; uniform vec4 gEnv; uniform float uPx;
      void main(){ vC = corner.xy; vHalo = corner.z; float on = smoothstep( 0.22 + 0.2 * iR.y, 0.32 + 0.2 * iR.y, gEnv.y ); vCol = iCol * on; vec3 base = ( modelMatrix * vec4( iPos, 1.0 ) ).xyz; vec4 v;
        if ( corner.z < 0.5 ) { float d = distance( cameraPosition, base ); vec2 q = corner.xy * iR.x + iHead.xz; vW = base + vec3( q.x, dot( q, iSlope ) + 0.05 + d * 0.0012, q.y ); v = viewMatrix * vec4( vW, 1.0 ); vCol *= 0.3 * mix( 0.3, 1.0, smoothstep( 22.0, 65.0, d ) ); /* close by the lamps are real light, see world/life/lamps.ts */ }
        else { vW = base + iHead; v = viewMatrix * vec4( vW, 1.0 ); float px = - v.z * uPx, s = max( 0.62, px * 2.2 ); vCol *= mix( 0.75, 0.16, smoothstep( 0.62, 3.5, s ) ) ; v.xy += corner.xy * s; v.z += 0.35; }
        if ( on < 0.01 ) v = vec4( 0.0, 0.0, 1.0, 1.0 ); gl_Position = projectionMatrix * v; }`,
    fragmentShader: /* glsl */`varying vec2 vC; varying vec3 vCol; varying vec3 vW; varying float vHalo; ${GLSL_GLOBALS} ${GLSL_ATMOS}
      void main(){ float r = length( vC ); if ( r > 1.0 ) discard; float a = vHalo < 0.5 ? pow( 1.0 - r * r, 2.0 ) * ( 0.55 + 0.45 * exp( - r * r * 7.0 ) ) : exp( - r * r * 9.0 ) * 0.9 + 0.22 * pow( 1.0 - r, 2.0 ); gl_FragColor = vec4( vCol * a * ( 1.0 - 0.7 * fogAmount( cameraPosition, vW ) ), 1.0 );
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  lampGeo ??= { corner: new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0, -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1]), 3), index: new THREE.BufferAttribute(new Uint16Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7]), 1) };
  const g = new THREE.InstancedBufferGeometry(); g.setIndex(lampGeo.index); g.setAttribute('corner', lampGeo.corner); g.setAttribute('position', lampGeo.corner); g.instanceCount = n;
  // corners and index belong to all cells: disposing one cell must not take the buffers away from the lamps of the others
  g.dispose = () => { g.setIndex(null); g.deleteAttribute('corner'); g.deleteAttribute('position'); THREE.InstancedBufferGeometry.prototype.dispose.call(g); };
  const ib = new THREE.InstancedInterleavedBuffer(data, LAMP_STRIDE); for (const [k, s, o] of [['iPos', 3, 0], ['iHead', 3, 3], ['iR', 2, 6], ['iCol', 3, 8], ['iSlope', 2, 11]] as const) g.setAttribute(k, new THREE.InterleavedBufferAttribute(ib, s, o));
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < n; i++) { const o = i * LAMP_STRIDE; x0 = Math.min(x0, data[o]); x1 = Math.max(x1, data[o]); y0 = Math.min(y0, data[o + 1]); y1 = Math.max(y1, data[o + 1]); z0 = Math.min(z0, data[o + 2]); z1 = Math.max(z1, data[o + 2]); }
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2 + 4, (z0 + z1) / 2), Math.hypot(x1 - x0, y1 - y0 + 16, z1 - z0) / 2 + 14); g.boundingBox = new THREE.Box3().setFromCenterAndSize(g.boundingSphere.center, new THREE.Vector3().setScalar(g.boundingSphere.radius * 2));
  const m = new THREE.Mesh(g, lampMat); m.renderOrder = 6; m.name = 'lamp-light'; m.onBeforeRender = (r, _s, cam) => { const c = cam as THREE.PerspectiveCamera; lampMat!.uniforms.uPx.value = (2 * Math.tan((c.fov * Math.PI) / 360)) / r.domElement.height; lampMat!.uniformsNeedUpdate = true; }; return m;
}

/** wires: camera facing ribbons; below one pixel they get fainter instead of thinner, so a street of cables never clots into a black band */
let wireMat: THREE.MeshBasicMaterial | undefined; const WPX = { value: 0.001 };
export function wireMesh(w: { position: Float32Array; dir: Float32Array; side: Float32Array; index: Uint32Array }): THREE.Mesh {
  wireMat ??= extend(new THREE.MeshBasicMaterial({ color: 0x1c1e20, side: THREE.DoubleSide, transparent: true, depthWrite: false }), { key: 'wire', uniforms: { uWp: WPX }, vertexPars: 'attribute vec3 aDir; attribute float aSide; uniform float uWp; varying float vThin;', fragmentPars: 'varying float vThin;', color: 'diffuseColor.a = vThin; if ( vThin < 0.02 ) discard;', vertex: `{ vec3 wp = ( modelMatrix * vec4( position, 1.0 ) ).xyz, e = cameraPosition - wp; float d = length( e ); vec3 s = normalize( cross( aDir, e / d ) ); float w = 0.011 * abs( aSide ), px = d * uWp * 0.55; transformed += s * sign( aSide ) * max( w, px ); vThin = min( 1.0, 1.25 * w / px ) * ( 1.0 - smoothstep( 220.0, 420.0, d ) ); }` });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(w.position, 3)); g.setAttribute('aDir', new THREE.BufferAttribute(w.dir, 3)); g.setAttribute('aSide', new THREE.BufferAttribute(w.side, 1)); g.setIndex(new THREE.BufferAttribute(w.index, 1)); g.computeBoundingSphere(); g.boundingSphere!.radius += 1;
  const m = new THREE.Mesh(g, wireMat); m.name = 'wires'; m.onBeforeRender = (r, _s, cam) => { const c = cam as THREE.PerspectiveCamera; WPX.value = (2 * Math.tan((c.fov * Math.PI) / 360)) / r.domElement.height; }; return m;
}
export type { Geo };
