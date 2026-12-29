/** Look of all water. `waterColor` is shared by the near surface and by the far sea in the backdrop, so there is no line between them. */
import * as THREE from 'three';
import { GLSL_ATMOS, GLSL_GLOBALS, globalUniforms } from '../../core/env';
import { noiseTex, waveTex } from './noise';
import { GLSL_DECODE } from './water-geometry';

export interface WaterTint { deep: THREE.Color; shallow: THREE.Color; river: THREE.Color }
/** sea and river colour by climate: turquoise shallows near the tropics, greener and greyer up north */
export function waterTint(lat: number): WaterTint {
  const t = Math.min(1, Math.max(0, (Math.abs(lat) - 24) / 26)), m = (a: number, b: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);
  return { deep: m(0x0f5876, 0x15495a), shallow: m(0x3fb0a8, 0x4a8b84), river: m(0x4a5f45, 0x3b5648) };
}
export const waterUniforms = (lat: number) => { const t = waterTint(lat); return { ...globalUniforms(), uWave: { value: waveTex() }, uNoise: { value: noiseTex() }, uDeep: { value: t.deep }, uShallow: { value: t.shallow }, uRiver: { value: t.river }, uLights: { value: 1 } }; };

export const GLSL_WATER = /* glsl */`
uniform sampler2D uWave; uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uRiver; uniform float uLights;
float wh12( vec2 p ){ vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
/** p world position, d distance to the waterline, river 0 sea..1 canal, beach 0..1 */
vec3 waterColor( vec3 p, float d, float river, float beach, sampler2D noise ){
  vec3 V = cameraPosition - p; float dist = length( V ); V /= dist; float t = gEnv.x, wind = 0.55 + 0.75 * gEnv.w; vec2 w = p.xz;
  // slopes at four scales, each drifting its own way
  vec2 s1 = texture2D( uWave, w / 3.7 + vec2( 0.071, 0.043 ) * t ).rg - 0.5, s2 = texture2D( uWave, vec2( w.y, -w.x ) / 9.3 + vec2( -0.031, 0.037 ) * t ).rg - 0.5; s2 = vec2( -s2.y, s2.x );
  vec2 s3 = texture2D( uWave, ( w * 0.8 + w.yx * vec2( 0.6, -0.6 ) ) / 31.0 + vec2( 0.017, -0.012 ) * t ).rg - 0.5; vec2 s4 = texture2D( uWave, w / 143.0 + vec2( -0.006, 0.008 ) * t ).rg - 0.5; vec2 s0 = texture2D( uWave, w.yx / 1.13 + vec2( 0.13, 0.09 ) * t ).rg - 0.5;
  float g1 = texture2D( noise, w / 420.0 + t * 0.0009 ).r, g2 = texture2D( noise, ( w * 0.8 + w.yx * vec2( 0.6, -0.6 ) ) / vec2( 1900.0, 1300.0 ) - t * 0.0003 ).r, g3 = texture2D( noise, w.yx / vec2( 9100.0, 5700.0 ) ).r; float gust = mix( g1, g2 * 0.6 + g3 * 0.4, smoothstep( 300.0, 1800.0, dist ) ), calm = mix( 1.0, 0.33, river ) * mix( 0.62, 1.25, smoothstep( 0.3, 0.7, gust ) ) * wind * mix( 0.55, 1.0, smoothstep( 0.0, 25.0, d ) );
  // every scale leaves before its repeat could be counted; from then on it lives on as roughness
  #define WF( T ) ( 1.0 - smoothstep( T * 7.0, T * 26.0, dist ) )
  vec2 sl = ( s0 * 0.16 * WF( 2.2 ) + s1 * 0.27 * WF( 5.0 ) + s2 * 0.3 * WF( 12.0 ) + s3 * 0.24 * ( 1.0 - river * 0.7 ) * WF( 31.0 ) + s4 * 0.12 * ( 1.0 - river ) * WF( 143.0 ) ) * calm;
  // what the mipmaps have averaged away comes back as roughness
  float lost = smoothstep( 40.0, 1400.0, dist ), sg = mix( 0.045, 0.2, lost ) * calm + 0.01 + 0.05 * lost * ( gust - 0.5 );
  vec3 N = normalize( vec3( -sl.x, 1.0, -sl.y ) ); float nv = max( dot( N, V ), 0.02 ); if ( nv < 0.05 ) N = normalize( N + V * 0.08 );
  float F = 0.02 + 0.98 * pow( 1.0 - nv, 5.0 * exp( -2.2 * sg ) ) / ( 1.0 + 14.0 * pow( sg, 1.5 ) );
  vec3 R = reflect( -V, N ); R.y = abs( R.y ) + sg * 0.35; R = normalize( R );
  vec3 sky = atmosColor( R ); float day = 1.0 - gEnv.y;
  // houses and trees around narrow water are mirrored as a dark warm band low over the horizon
  float shade = river * ( 1.0 - smoothstep( 0.12, 0.62, R.y ) ) * ( 1.0 - smoothstep( 25.0, 60.0, d ) * 0.6 ); sky = mix( sky, ( gHorizon * 0.3 + gSunCol * 0.1 ) * vec3( 0.62, 0.56, 0.47 ), shade * 0.72 );
  // body colour: light coming back out of the water
  vec3 amb = mix( gHorizon, gZenith, 0.5 ) * 0.55 + gSunCol * max( gSunDir.y, 0.0 ) * 0.75; float sh = exp( -d / mix( 3.5, 17.0, beach ) );
  vec3 body = mix( uDeep, uRiver, river ); body = mix( body, mix( uShallow, uRiver * 1.35, river ), sh * mix( 0.45, 0.95, beach ) ); body *= 0.85 + 0.3 * gust; if ( beach > 0.6 ) body = mix( body, vec3( 0.62, 0.55, 0.38 ), exp( -d / 1.6 ) * 0.65 );
  body *= amb * mix( 1.0, 0.35, gEnv.y ); body *= 1.0 + 2.2 * dot( sl, -gSunDir.xz ) * day;
  vec3 c = mix( body, sky, F );
  // sun or moon glitter
  vec3 H = normalize( V + gSunDir ); float a = 0.018 + sg * 0.55, a2 = a * a, nh = max( dot( N, H ), 0.0 ), q = nh * nh * ( a2 - 1.0 ) + 1.0; float D = a2 / ( 3.1416 * q * q ), Fs = 0.02 + 0.98 * pow( 1.0 - max( dot( V, H ), 0.0 ), 5.0 );
  c += gSunCol * min( D * Fs * 0.35, 5.0 ) * mix( 1.0, 0.5, gEnv.y ) * smoothstep( 0.0, 0.06, gSunDir.y );
  // lamps on the shore: follow the mirrored ray up to lamp height and look for a light there
  if ( gEnv.y > 0.05 && uLights > 0.0 ) {
    vec3 R2 = reflect( -V, normalize( vec3( -sl.x * 0.9, 1.0, -sl.y * 0.9 ) ) ); float up = max( abs( R2.y ), 0.004 ); vec2 h = R2.xz / up * exp( clamp( dot( s0 * 0.5 + s1 + s2 * 0.8, normalize( V.xz + 1e-5 ) ) * 4.2 * ( 0.4 + calm ), -1.6, 1.6 ) ); vec3 lc = vec3( 0.0 ); // waves smear every lamp into a long broken streak towards the eye
    for ( int i = 0; i < 2; i++ ) { float y = i == 0 ? 6.0 : 15.0, run = length( h ) * y; float ok = smoothstep( d * 0.75, d * 1.05 + 1.0, run ) * ( 1.0 - smoothstep( d * 1.2 + 60.0, d * 1.6 + 150.0, run ) ) * step( d, 59.0 ); vec2 q2 = ( w + h * y ) / 17.0, id = floor( q2 ), o = fract( q2 ) - 0.5 - ( vec2( wh12( id ), wh12( id + 9.1 ) ) - 0.5 ) * 0.5; float r = length( o ) * 17.0; float on = step( 0.45, wh12( id + 4.7 ) ); vec3 tint = mix( vec3( 1.0, 0.62, 0.28 ), vec3( 1.0, 0.86, 0.66 ), wh12( id + 2.3 ) ); lc += tint * on * ok * exp( -r * r / ( 5.0 + run * 0.16 ) ) * ( i == 0 ? 1.0 : 0.45 ); }
    c += lc * F * 2.3 * ( 1.0 - smoothstep( 180.0, 900.0, dist ) ) * smoothstep( 0.05, 0.7, gEnv.y ) * uLights; c += vec3( 1.0, 0.66, 0.36 ) * 0.05 * F * gEnv.y * ( 1.0 - smoothstep( 10.0, 60.0, d ) );
  }
  // foam: a thin lapping line at walls, slow rolling lines on beaches
  float fn = texture2D( noise, w / 4.3 + vec2( 0.02, -0.013 ) * t ).r, fg = texture2D( noise, w / 1.05 - vec2( 0.03, 0.02 ) * t ).g, lap = 0.5 + 0.5 * sin( t * 0.9 + texture2D( noise, w / 60.0 ).r * 14.0 );
  float edge = ( 1.0 - smoothstep( 0.05, 0.45 + 0.5 * lap * wind, d + ( fn - 0.5 ) * 0.9 ) ) * ( 1.0 - river * 0.85 ) * 0.55; float ph = ( d + ( fn - 0.5 ) * 5.0 ) / 7.5 + t * 0.09, roll = fract( ph ); float line = smoothstep( 0.0, 0.05, roll ) * ( 1.0 - smoothstep( 0.05, 0.3, roll ) ) * ( 1.0 - smoothstep( 6.0, 26.0, d ) ) * step( 0.6, beach );
  float foam = clamp( edge + line * 0.9 + step( 0.6, beach ) * ( 1.0 - smoothstep( 0.1, 1.6 + lap, d ) ), 0.0, 1.0 ) * smoothstep( 0.34, 0.62, fg * 0.6 + fn * 0.55 ); foam *= 1.0 - smoothstep( 500.0, 1500.0, dist );
  float cap = smoothstep( 0.9, 0.97, texture2D( noise, w / 23.0 + vec2( 0.012, 0.007 ) * t ).r ) * smoothstep( 0.55, 0.8, fg ) * ( 1.0 - river ) * smoothstep( 0.5, 1.0, gEnv.w ) * smoothstep( 30.0, 60.0, d );
  vec3 fc = ( gHorizon * 0.55 + gSunCol * ( 0.25 + 0.6 * max( gSunDir.y, 0.0 ) ) ) * mix( 1.0, 0.45, gEnv.y ); return mix( c, fc, clamp( foam * 0.85 + cap * 0.4, 0.0, 1.0 ) );
}
`;
/** one per block: only the shore map differs, the program is shared */
export function waterMaterial(uniforms: ReturnType<typeof waterUniforms>, map: THREE.Texture, w: number, d: number, cx: number, cz: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uShore: { value: map }, uBox: { value: new THREE.Vector4(cx - w / 2, cz - d / 2, 1 / w, 1 / d) } } as unknown as Record<string, THREE.IUniform>,
    vertexShader: /* glsl */`attribute vec4 aInfo; varying vec3 vFogW; varying float vK; void main(){ vec4 w = modelMatrix * vec4( position, 1.0 ); vFogW = w.xyz; vK = aInfo.x / 255.0; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */`varying vec3 vFogW; varying float vK; uniform sampler2D uNoise; uniform sampler2D uShore; uniform vec4 uBox; ${GLSL_GLOBALS} ${GLSL_ATMOS} ${GLSL_WATER} ${GLSL_DECODE}
      void main(){ vec2 q = texture2D( uShore, ( vFogW.xz - uBox.xy ) * uBox.zw ).rg; gl_FragColor = vec4( waterColor( vFogW, max( shoreDist( q.r ), 0.0 ), vK, q.g, uNoise ), 1.0 );
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      ${THREE.ShaderChunk.fog_fragment} }`,
  });
}
