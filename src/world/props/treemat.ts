/** Foliage + bark material (one draw call per tree model) and its shadow twin. */
import * as THREE from 'three';
import { extend, G } from '../../core/env';
import { LEAF_CUT, leafAtlas } from './textures';

/** camera position used for level of detail (not `cameraPosition`: the shadow pass has its own), w = range scale. One per pool. */
export type LodCam = { value: THREE.Vector4 };
export const lodCam = (): LodCam => ({ value: new THREE.Vector4(0, -1e5, 0, 1) });
export const TREE_CAM = lodCam();
/**
 * Dithered cross-fade shared by all instanced models. Instances carry iFx.x = range factor (big things stay detailed longer).
 * uFade = [in0, in1, out0, out1] metres: the model appears between in0..in1 and disappears between out0..out1.
 */
export const FADE_VERT = /* glsl */`
  attribute vec4 iFx; uniform vec4 uLodCam; uniform vec4 uFade; varying float vFade;
  float lodFade( vec3 o ){ float d = distance( o, uLodCam.xyz ) * iFx.x / uLodCam.w; float a = smoothstep( uFade.x, uFade.y, d ), b = smoothstep( uFade.z, uFade.w, d ); return b > 0.0 ? 2.0 + b : a; }`;
export const FADE_FRAG = /* glsl */`
  varying float vFade;
  void lodDither(){ float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); if ( vFade > 1.5 ? n < vFade - 2.0 : n >= vFade ) discard; }`;
export const fadeUniforms = (cam: LodCam, f: readonly [number, number, number, number]) => ({ uLodCam: cam, uFade: { value: new THREE.Vector4(...f) } });

const SWAY = /* glsl */`
  { mat4 im = mat4( 1.0 );
    #ifdef USE_INSTANCING
      im = instanceMatrix;
    #endif
    vec3 o = ( modelMatrix * vec4( im[3].xyz, 1.0 ) ).xyz; vFade = lodFade( o );
    vec3 wd = normalize( vec3( 0.86, 0.0, 0.5 ) * mat3( im ) ); float t = gEnv.x, w = gEnv.w, h = transformed.y * 0.085, ph = dot( o.xz, vec2( 0.11, 0.17 ) );
    float gust = 0.55 + 0.45 * sin( t * 0.31 - dot( o.xz, vec2( 0.012, 0.007 ) ) );
    float bend = ( 0.35 + 0.5 * sin( t * 0.95 + ph ) + 0.2 * sin( t * 2.3 + ph * 1.7 ) ) * gust;
    transformed += wd * bend * w * h * h * 0.11;
    if ( aFx.x > 0.0 ){ float p = aFx.y * 6.2831; vec3 q = vec3( sin( t * 2.6 + p ), 0.6 * sin( t * 3.3 + p * 2.0 + ph ), cos( t * 2.1 + p * 1.3 ) ); transformed += q * aFx.x * w * gust * 0.075; }
    vFx = aFx; vLocalY = transformed.y; }`;
const VPARS = `attribute vec4 aFx; uniform vec4 gEnv; varying vec4 vFx; varying float vLocalY; ${FADE_VERT}`;

const BARK = /* glsl */`
  float bh( vec2 p ){ p = fract( p * vec2( 123.34, 345.45 ) ); p += dot( p, p + 34.345 ); return fract( p.x * p.y ); }
  float bn( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( bh( i ), bh( i + vec2( 1, 0 ) ), f.x ), mix( bh( i + vec2( 0, 1 ) ), bh( i + vec2( 1, 1 ) ), f.x ), f.y ); }
  float barkH;
  vec3 bark( vec3 c, float type, vec2 uv, float seed ){
    uv.x += seed * 3.0; float n = bn( uv * vec2( 9.0, 3.0 ) ), fine = bn( uv * vec2( 60.0, 22.0 ) ); barkH = 0.0;
    if ( type < 1.5 ){ float r = abs( bn( vec2( uv.x * 26.0 + n * 2.5, uv.y * 3.6 ) ) - 0.5 ) * 2.0; barkH = r; return c * ( 0.52 + 0.62 * r ) * ( 0.86 + 0.28 * fine ); }
    if ( type < 2.5 ){ float a = bn( uv * vec2( 6.0, 3.4 ) + n * 0.8 ), b = bn( uv * vec2( 11.0, 6.0 ) + 7.7 ); vec3 k = c; k = mix( k, vec3( 0.20, 0.205, 0.12 ), smoothstep( 0.52, 0.56, a ) ); k = mix( k, vec3( 0.30, 0.25, 0.17 ), smoothstep( 0.60, 0.64, b ) ); k = mix( k, c * 1.25, smoothstep( 0.70, 0.73, bn( uv * vec2( 7.0, 4.0 ) + 31.0 ) ) ); barkH = smoothstep( 0.5, 0.56, a ) * 0.5; return k * ( 0.88 + 0.2 * fine ); }
    if ( type < 3.5 ){ float l = smoothstep( 0.70, 0.78, bn( uv * vec2( 7.0, 42.0 ) ) ) * smoothstep( 0.35, 0.6, n ); float foot = smoothstep( 1.6, 0.0, uv.y - 0.4 + n ); barkH = -l; return mix( c * ( 0.9 + 0.14 * fine ), vec3( 0.035, 0.03, 0.028 ), max( l * 0.92, foot * smoothstep( 0.4, 0.6, bn( uv * vec2( 14.0, 4.0 ) ) ) ) ); }
    if ( type < 4.5 ){ vec2 q = uv * vec2( 11.0, 4.5 ) + n; float r = min( abs( bn( q ) - 0.5 ), abs( bn( q * 1.7 + 9.0 ) - 0.5 ) ); float k = smoothstep( 0.0, 0.13, r ); barkH = k; return mix( c * 0.28, mix( c, c * vec3( 1.28, 1.05, 0.9 ), n ), k ) * ( 0.85 + 0.3 * fine ); }
    if ( type < 5.5 ){ float y = uv.y * 11.0 + 0.6 * sin( uv.x * 9.0 ) + n * 0.7, r = abs( fract( y ) - 0.5 ) * 2.0; barkH = r; return c * ( 0.55 + 0.55 * r ) * ( 0.8 + 0.4 * fine ); }
    if ( type < 6.5 ){ float w = bn( uv * vec2( 5.0, 2.0 ) ), r = abs( bn( vec2( uv.x * 17.0 + w * 6.0, uv.y * 5.0 + w * 3.0 ) ) - 0.5 ) * 2.0; barkH = r * 1.4; return c * ( 0.42 + 0.72 * r ) * ( 0.85 + 0.3 * fine ); }
    return c * ( 0.8 + 0.4 * n ); }`;

/** light through leaves: soft wrap on the sunny side, glow when looking towards the sun; respects shadows because it runs per light */
const FOLIAGE_LIGHT = /* glsl */`
  void RE_Direct_Tree( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight ){
    if ( vFx.z > 0.5 ) { RE_Direct_Physical( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight ); return; }
    float nl = dot( geometryNormal, directLight.direction ), wrap = saturate( ( nl + 0.28 ) / 1.28 ), back = pow( saturate( dot( - geometryViewDir, directLight.direction ) ), 3.0 );
    vec3 thin = mix( vec3( 1.0 ), vec3( 1.35, 1.2, 0.42 ), 0.35 + 0.65 * back );
    reflectedLight.directDiffuse += directLight.color * BRDF_Lambert( material.diffuseContribution ) * ( wrap + thin * ( 0.14 + 0.2 * saturate( - nl ) + 1.05 * back ) * vFx.w );
    vec3 h = normalize( directLight.direction + geometryViewDir ); reflectedLight.directSpecular += directLight.color * 0.018 * pow( saturate( dot( geometryNormal, h ) ), 14.0 ) * vFx.w; }
  #undef RE_Direct
  #define RE_Direct RE_Direct_Tree`;

/** alpha-to-coverage writes partial alpha; keeping the destination alpha stops the page from shining through the canvas */
export const COVERAGE = { alphaToCoverage: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;

export function treeMaterial(fade: readonly [number, number, number, number], name: string) {
  const m = new THREE.MeshStandardMaterial({ map: leafAtlas(), vertexColors: true, roughness: 0.82, metalness: 0, side: THREE.DoubleSide, alphaTest: LEAF_CUT, ...COVERAGE });
  extend(m, {
    key: 'tree', cutaway: true, uniforms: fadeUniforms(TREE_CAM, fade), vertexPars: VPARS, vertex: SWAY,
    fragmentPars: `varying vec4 vFx; varying float vLocalY; ${FADE_FRAG} ${BARK}`,
    color: `lodDither(); if ( vFx.z > 0.5 ) { diffuseColor.rgb = bark( diffuseColor.rgb, vFx.z, vMapUv, vFx.y ); }`,
    // leaf cards keep their hand-made normals on both sides; bark gets relief from its height field
    normalFrag: /* glsl */`normal = normalize( vNormal ); if ( vFx.z > 0.5 ) { if ( ! gl_FrontFacing ) normal = - normal; vec3 dx = dFdx( - vViewPosition ), dy = dFdy( - vViewPosition ), r1 = cross( dy, normal ), r2 = cross( normal, dx ); float det = dot( dx, r1 ); normal = normalize( abs( det ) * normal - sign( det ) * ( dFdx( barkH ) * r1 + dFdy( barkH ) * r2 ) * 0.012 ); }`,
    rough: `if ( vFx.z > 0.5 ) roughnessFactor = 0.94;`,
  });
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    prev.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `vec4 leafT = texture2D( map, vMapUv ); if ( vFx.z < 0.5 ) diffuseColor *= leafT;`)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${FOLIAGE_LIGHT}`)
      // sky light reaches the outer leaves only; without this a crown looks like a flat cut-out in the shade
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>\n if ( vFx.z < 0.5 ) { float occ = mix( 0.62, 1.05, vFx.w ); reflectedLight.indirectDiffuse *= occ; reflectedLight.indirectSpecular *= occ * 0.45; }`);
  };
  m.name = name; return m;
}
export function treeDepth(fade: readonly [number, number, number, number]) {
  const m = new THREE.MeshDepthMaterial({ map: leafAtlas(), alphaTest: LEAF_CUT, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, fadeUniforms(TREE_CAM, fade), { gEnv: { value: G.gEnv } });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VPARS}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${SWAY} if ( vFade < 0.5 || vFade > 2.5 ) transformed = vec3( 0.0 );`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vFx;').replace('#include <map_fragment>', 'if ( vFx.z < 0.5 ) diffuseColor *= texture2D( map, vMapUv );');
  };
  m.customProgramCacheKey = () => 'tree-depth'; return m;
}

/**
 * Whole-cell version for everything beyond the detailed range: one unit crown + trunk, shaped per instance in the vertex shader.
 * iFar = crown radius, height, crown base fraction, crown family (treegen Crown). position = (dir.x, t, dir.z), aFx.x = alternate vertex, aFx.z = trunk
 */
const FAR = /* glsl */`
  { vec3 o = ( modelMatrix * vec4( instanceMatrix[3].xyz, 1.0 ) ).xyz; vFade = lodFade( o ); float t = position.y, R = iFar.x, H = iFar.y, B = iFar.z, cr = iFar.w, sd = iFx.y * 6.2831, a = atan( position.z, position.x );
    float lump = 1.0 + 0.2 * sin( a * 3.0 + sd + t * 5.0 ) + 0.13 * sin( a * 2.0 - sd * 3.0 - t * 9.0 ) + 0.08 * sin( a * 5.0 + sd * 5.0 + t * 12.0 );
    vec3 p, n;
    if ( aFx.z > 0.5 ) { p = vec3( position.x * 0.022 * H, t * H * ( B + 0.12 ), position.z * 0.022 * H ); n = vec3( position.x, 0.0, position.z ); vAo = 0.75; }
    else {
      float len = length( position.xz ), r, y = t;
      if ( cr < 0.5 ) { r = pow( max( 0.0, 1.0 - pow( abs( 2.0 * t - 0.88 ) / 1.13, 2.2 ) ), 0.5 ); n = vec3( position.x * r * lump, ( t - 0.42 ) * 1.25, position.z * r * lump ); t += 0.0; y = t + ( lump - 1.0 ) * 0.25 * ( 1.0 - abs( 2.0 * t - 1.0 ) ); }
      else if ( cr < 1.5 ) { r = pow( max( 0.0, 1.0 - t ), 0.8 ) * ( 0.8 + 0.2 * smoothstep( 0.0, 0.14, t ) ) + 0.02; n = vec3( position.x, 0.42 + t * 0.4, position.z ); lump = 1.0 + ( lump - 1.0 ) * 0.5; }
      else if ( cr < 2.5 ) { r = sqrt( max( 0.0, 1.0 - pow( abs( t - 0.35 ) / 0.68, 2.0 ) ) ); n = vec3( position.x * r * 0.7, ( t - 0.3 ) * 1.6, position.z * r * 0.7 ); }
      else { r = mix( 0.42, 1.12, aFx.x ) * sin( 3.1416 * clamp( 1.0 - t * 0.85, 0.0, 1.0 ) * 0.62 ) ; n = vec3( position.x * 0.6, 0.35 + t, position.z * 0.6 ); lump = 1.0; }
      p = vec3( position.x * R * r * lump, H * mix( B, 1.0, y ), position.z * R * r * lump ); vAo = mix( 0.42, 1.08, smoothstep( -0.05, 0.8, t ) );
    }
    transformed = vFade < 0.001 ? vec3( 0.0 ) : p; objectNormal = normalize( n ); vTrunk = aFx.z; }`;
export function farTreeMaterial(fade: readonly [number, number, number, number], key: string) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.FrontSide });
  // objectNormal has to exist before the normal chunks run, so the whole shape is computed there
  extend(m, {
    key: `far-tree-${key}`, cutaway: true, uniforms: fadeUniforms(TREE_CAM, fade), vertexPars: `attribute vec4 aFx; attribute vec4 iFar; varying float vAo; varying float vTrunk; vec3 farP; ${FADE_VERT}`,
    normal: `vec3 transformed = vec3( 0.0 ); ${FAR} farP = transformed;`, vertex: 'transformed = farP;',
    fragmentPars: `varying float vAo; varying float vTrunk; ${FADE_FRAG}
      float th( vec3 p ){ p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
      float tn( vec3 x ){ vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( mix( th( i ), th( i + vec3( 1, 0, 0 ) ), f.x ), mix( th( i + vec3( 0, 1, 0 ) ), th( i + vec3( 1, 1, 0 ) ), f.x ), f.y ), mix( mix( th( i + vec3( 0, 0, 1 ) ), th( i + vec3( 1, 0, 1 ) ), f.x ), mix( th( i + vec3( 0, 1, 1 ) ), th( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z ); }`,
    color: /* glsl */`lodDither(); float mot = 0.5; if ( vTrunk < 0.5 ) { float dd = distance( cameraPosition, vFogW ); mot = mix( 0.5, tn( vFogW * 1.05 ) * 0.62 + tn( vFogW * 2.7 ) * 0.38, smoothstep( 1500.0, 250.0, dd ) ); diffuseColor.rgb *= vAo * mix( 0.4, 1.55, mot );
      float rim = abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) ); if ( rim < 0.62 * smoothstep( 900.0, 300.0, dd ) * ( tn( vFogW * 1.7 + 3.0 ) * 0.75 + tn( vFogW * 4.1 ) * 0.45 - 0.12 ) ) discard; } else diffuseColor.rgb = vec3( 0.10, 0.08, 0.065 );`,
    normalFrag: `if ( vTrunk < 0.5 ) normal = normalize( normal + vec3( mot - 0.5, mot - 0.42, 0.0 ) * 1.3 );`,
  });
  const prev = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { prev.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', ''); };
  return m;
}
export function farTreeDepth(fade: readonly [number, number, number, number]) {
  const m = new THREE.MeshDepthMaterial();
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, fadeUniforms(TREE_CAM, fade)); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aFx; attribute vec4 iFar; varying float vAo; varying float vTrunk; ${FADE_VERT}`).replace('#include <begin_vertex>', `vec3 transformed = vec3( 0.0 ), objectNormal = vec3( 0.0, 1.0, 0.0 ); ${FAR} if ( vFade < 0.5 ) transformed = vec3( 0.0 );`); };
  m.customProgramCacheKey = () => 'far-tree-depth'; return m;
}
