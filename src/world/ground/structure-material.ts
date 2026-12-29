/** One material for everything steel, concrete or timber in the block: bridges, railings, rails, cables. Kind and colour come per vertex, see `solid.ts`. */
import * as THREE from 'three';
import { extend } from '../../core/env';
import { lean } from './material';
import { noiseTex } from './noise';
import { Kd } from './solid';

const PARS = /* glsl */`
flat varying vec4 vS; varying vec2 vT; uniform sampler2D uNoise;
float sBar( float x, float w, float fw ){ x = abs( fract( x ) - 0.5 ); fw = max( fw, 1e-4 ); return clamp( ( w * 0.5 - x ) / fw + 0.5, 0.0, 1.0 ) * ( fw > 1.0 ? 1.0 : 1.0 ); }
/** share of the panel that is metal at this pixel; settles at the true mean once bars are thinner than pixels */
float sPanel( vec2 t, vec2 fw, float kind ){
  float P = kind == ${Kd.Mesh}.0 ? 0.05 : 0.11, w = kind == ${Kd.Mesh}.0 ? 0.1 : 0.17; vec2 f = fw / P;
  float a = mix( sBar( t.x / P, w, f.x ), w, smoothstep( 0.35, 0.9, f.x ) ); if ( kind == ${Kd.Mesh}.0 ) a = max( a, mix( sBar( t.y / P, w, f.y ), w, smoothstep( 0.35, 0.9, f.y ) ) ); return a;
}
float sDither( vec2 p ){ return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) ); }
`;
let mat: THREE.MeshStandardMaterial | null = null, depth: THREE.MeshDepthMaterial | null = null;
export function structureMaterial(): THREE.MeshStandardMaterial {
  if (mat) return mat; mat = extend(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
    key: 'ground-structure', uniforms: { uNoise: { value: noiseTex() } }, vertexPars: 'attribute vec4 aInfo; attribute vec2 aUv; flat varying vec4 vS; varying vec2 vT;', vertex: 'vS = aInfo; vT = aUv;', fragmentPars: PARS,
    color: /* glsl */`
      float sk = floor( vS.x + 0.5 ), sr = 0.6, sm = 0.0; vec3 sc = pow( vS.yzw / 255.0, vec3( 2.2 ) ); vec2 sf = fwidth( vT ); vec4 sn = texture2D( uNoise, vT / 1.7 + vFogW.xz * 0.013 ), sg = texture2D( uNoise, vT / vec2( 0.31, 0.27 ) );
      if ( sk == ${Kd.Baluster}.0 || sk == ${Kd.Mesh}.0 ) { float sp = sPanel( vT, sf, sk ); if ( sp < mix( 0.5, 0.06 + 0.88 * sDither( gl_FragCoord.xy ), smoothstep( 0.12, 0.3, sf.x / 0.11 ) ) ) discard; sr = 0.45; sm = 0.3; }
      else if ( sk == ${Kd.Paint}.0 ) { sc *= 0.92 + 0.22 * ( sn.r - 0.5 ) + 0.05 * ( sg.g - 0.5 ); sr = 0.42 + 0.2 * sn.g; sm = 0.15; }
      else if ( sk == ${Kd.Concrete}.0 ) { // shuttering joints, rain streaks, grain
        float j = sBar( vT.x / 2.5 + 0.5, 0.01, sf.x / 2.5 ) * ( 1.0 - smoothstep( 0.2, 1.0, sf.x / 0.05 ) ); float run = texture2D( uNoise, vec2( vT.x / 1.9, vT.y / 14.0 ) ).r;
        sc *= ( 0.96 + 0.2 * ( sn.r - 0.5 ) + 0.13 * ( sg.g - 0.5 ) ) * ( 1.0 - 0.35 * j ) * mix( 1.0, 0.78, smoothstep( 0.56, 0.8, run ) * ( 1.0 - abs( normalize( vNormal ).y ) * 0.4 ) ); sr = 0.9; }
      else if ( sk == ${Kd.Cable}.0 ) { sr = 0.5; sm = 0.35; }
      else if ( sk == ${Kd.Steel}.0 ) { // running surface polished by wheels, flanks rusty
        float t = step( 0.999, vT.y ); sc = mix( sc * ( 0.8 + 0.6 * sn.r ), vec3( 0.5, 0.5, 0.49 ), t * ( 0.75 + 0.25 * sn.g ) ); sr = mix( 0.85, 0.24, t ); sm = mix( 0.1, 0.85, t ); }
      else if ( sk == ${Kd.Rail}.0 ) { // grooved rail: v < 0 is the inner side
        float v = vT.y, f = max( sf.y, 1e-4 ), hw = max( 0.03, f * 0.6 ); float head = clamp( ( hw - abs( v - 0.026 ) ) / f + 0.5, 0.0, 1.0 ), gro = clamp( ( v + 0.046 ) / f + 0.5, 0.0, 1.0 ) * clamp( ( -0.004 - v ) / f + 0.5, 0.0, 1.0 ) * ( 1.0 - head ), lip = clamp( ( v + 0.066 ) / f + 0.5, 0.0, 1.0 ) * clamp( ( -0.046 - v ) / f + 0.5, 0.0, 1.0 );
        float al = clamp( head + gro + lip, 0.0, 1.0 ); if ( al < 0.5 ) discard; head *= mix( 1.0, 0.6, smoothstep( 0.05, 0.15, f ) );
        sc = ( vec3( 0.46, 0.46, 0.45 ) * ( 0.85 + 0.3 * sn.g ) * head + vec3( 0.012 ) * gro + vec3( 0.16, 0.14, 0.12 ) * lip ) / max( al, 0.01 ); sr = mix( 0.8, 0.26, head ); sm = 0.75 * head; }
      else if ( sk == ${Kd.Timber}.0 ) { float P = 0.145, id = floor( vT.x / P ); float gap = sBar( vT.x / P + 0.5, 0.06, sf.x / P ) * ( 1.0 - smoothstep( 0.4, 1.0, sf.x / P ) ); float gr = texture2D( uNoise, vec2( vT.x / 0.12, vT.y / 2.3 + id * 0.37 ) ).g; sc *= ( 0.8 + 0.5 * fract( sin( id * 12.99 ) * 437.5 ) * 0.5 + 0.35 * ( gr - 0.5 ) ) * ( 1.0 - 0.8 * gap ); sr = 0.85; }
      else if ( sk == ${Kd.Joint}.0 ) { float c = sBar( vT.x / 0.06, 0.55, sf.x / 0.06 ); sc = mix( vec3( 0.02 ), vec3( 0.2 ), c ); sr = 0.5; sm = 0.4; }
      diffuseColor.rgb = sc;`,
    rough: 'roughnessFactor = sr; metalnessFactor = sm;',
  });
  return lean(mat, `aInfo.x == ${Kd.Rail}.0 || aInfo.x == ${Kd.Joint}.0`);
}
/** shadows of railings are as see-through as the railings */
export function structureDepth(): THREE.MeshDepthMaterial {
  if (depth) return depth; depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  depth.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aInfo; attribute vec2 aUv; flat varying float vK; varying vec2 vT;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvK = aInfo.x; vT = aUv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nflat varying float vK; varying vec2 vT;').replace('#include <map_fragment>', `#include <map_fragment>\nif ( vK == ${Kd.Rail}.0 ) discard; if ( vK == ${Kd.Baluster}.0 || vK == ${Kd.Mesh}.0 ) { if ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) > 0.22 ) discard; }`);
  };
  return depth;
}
