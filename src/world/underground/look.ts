/**
 * Light and surfaces below ground. Daylight, sun shadows and the sky map mean nothing here, so halls and tunnels carry their own light:
 * exact irradiance of the light rows (finite line sources) per pixel, analytic contact shadows, and mirrored rows on polished floors.
 * The result is independent of the hour (the exposure of the outside world is divided out) and costs no light slots.
 */
import * as THREE from 'three';
import { extend, G, type Env } from '../../core/env';
import { surf, type Pat, type Surf } from '../../actors/vehicles/kit';

/** surface codes of this shader (the vehicle shader has its own) */
export const enum U { Plain, Lamp, Tile, Terrazzo, Tactile, Concrete, Bed, Panel, Mosaic, Steel, Day, Accent, Rubber, Screen, AccentLamp }
export const usurf = (color: number, code: U = U.Plain, rough = 0.6, occ = 1, metal = 0): Surf => surf(color, rough, metal, { pat: code as unknown as Pat, occ });

const VERT_PARS = /* glsl */`attribute vec4 aSurf; varying vec3 vP; varying vec3 vN; varying vec3 vS; varying vec3 vE; flat varying int vC;`;
const COMMON = /* glsl */`
varying vec3 vP; varying vec3 vN; varying vec3 vS; varying vec3 vE; flat varying int vC; uniform vec3 uAccent;
float h21( vec2 p ){ p = fract( p * vec2( 127.34, 311.7 ) ); p += dot( p, p + 34.5 ); return fract( p.x * p.y ); }
float vn( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h21( i ), h21( i + vec2( 1, 0 ) ), f.x ), mix( h21( i + vec2( 0, 1 ) ), h21( i + vec2( 1, 1 ) ), f.x ), f.y ); }
// 1 in the joints of width j (metres), period p; fades to its mean when it gets thinner than a pixel
float joint( float x, float p, float j ){ float w = fwidth( x ) + 1e-5, f = abs( fract( x / p + 0.5 ) - 0.5 ) * p; return mix( 1.0 - smoothstep( j * 0.5, j * 0.5 + w, f ), j / p, smoothstep( p * 0.12, p * 0.5, w ) ); }
float cell( float x, float p ){ return floor( x / p + 0.5 ); }
// diffuse light from a line source parallel to x, reaching from x0 to x1 at (y, z) = l
float row( vec3 p, vec3 n, vec2 l, float x0, float x1 ){ vec2 d = l - p.yz; float r2 = dot( d, d ) + 0.02, a = x0 - p.x, b = x1 - p.x, ra = sqrt( a * a + r2 ), rb = sqrt( b * b + r2 ); return max( 0.0, n.x * ( 1.0 / ra - 1.0 / rb ) + dot( n.yz, d ) / r2 * ( b / rb - a / ra ) ); }
vec3 paint( int c, vec3 col, vec3 p, vec3 n, inout float gloss, inout float bump ){
  vec3 a = abs( n ); vec2 q = a.y > max( a.x, a.z ) ? p.xz : a.z >= a.x ? p.xy : p.zy; float px = fwidth( q.x ) + fwidth( q.y );
  if ( c == 2 ) { // glazed tiles, 30 x 15 cm in stack bond
    float g = max( joint( q.x, 0.3, 0.004 ), joint( q.y, 0.15, 0.004 ) ), r = h21( vec2( cell( q.x + 0.15, 0.3 ), cell( q.y + 0.075, 0.15 ) ) );
    col *= 0.955 + 0.09 * r * ( 1.0 - smoothstep( 0.05, 0.3, px ) ); col = mix( col, vec3( 0.42, 0.41, 0.39 ), g * 0.75 ); gloss = mix( 0.75 + 0.5 * r, 0.1, g ); bump = r - 0.5;
  } else if ( c == 3 ) { // terrazzo in slabs of 60 cm
    vec2 s = q * 46.0; float r = h21( floor( s ) ), r2 = h21( floor( s * 0.53 ) + 9.0 ), f = 1.0 - smoothstep( 0.02, 0.05, px );
    col *= 1.0 + f * ( step( 0.86, r ) * 0.16 - step( r, 0.12 ) * 0.3 ); col = mix( col, vec3( 0.36, 0.24, 0.18 ), f * step( 0.93, r2 ) * 0.5 ); col *= 0.96 + 0.07 * vn( q * 0.35 );
    float g = max( joint( q.x, 0.6, 0.004 ), joint( q.y, 0.6, 0.004 ) ); col *= 1.0 - 0.35 * g; gloss = 0.9 - 0.7 * g;
  } else if ( c == 4 ) { // tactile paving: truncated domes
    vec2 f = fract( q / 0.066 ) - 0.5; float d = length( f ), k = 1.0 - smoothstep( 0.012, 0.05, px ), w = fwidth( q.x ) / 0.066 + 0.02; float dome = 1.0 - smoothstep( 0.27, 0.27 + w, d );
    col *= mix( 0.95, ( 0.8 + 0.32 * dome ) * ( 1.0 - 0.35 * smoothstep( 0.1, 0.34, dot( f, vec2( 0.4, 0.9 ) ) ) * dome ), k ); col *= 1.0 - 0.4 * max( joint( q.x, 0.4, 0.005 ), joint( q.y, 0.4, 0.005 ) ); gloss = 0.25;
  } else if ( c == 5 ) { col *= 0.86 + 0.2 * vn( q * 1.3 ) + 0.1 * ( vn( q * 9.0 ) - 0.5 ); col *= 1.0 - 0.3 * max( joint( q.x, 2.4, 0.012 ), joint( q.y, 1.2, 0.01 ) ); gloss = 0.08;
  } else if ( c == 6 ) { float s = joint( q.x, 0.65, 0.24 ); col *= 0.75 + 0.35 * vn( q * 6.0 ); col = mix( col, col * 1.55 + 0.012, s ); gloss = 0.05;
  } else if ( c == 7 ) { // perforated acoustic panels
    vec2 f = fract( q / 0.03 ) - 0.5; float k = 1.0 - smoothstep( 0.006, 0.02, px ); col *= mix( 0.9, 0.55 + 0.45 * smoothstep( 0.22, 0.3, length( f ) ), k ); col *= 1.0 - 0.2 * joint( q.x, 1.0, 0.012 ); gloss = 0.05;
  } else if ( c == 8 ) { // glass mosaic, 25 mm: waves in the colour of the line
    vec2 i = floor( q / 0.025 ); float r = h21( i ), g = max( joint( q.x + 0.0125, 0.025, 0.003 ), joint( q.y + 0.0125, 0.025, 0.003 ) ); vec2 c0 = ( i + 0.5 ) * 0.025; float wv = sin( c0.x * 2.1 + sin( c0.x * 0.63 ) * 1.4 ) * 0.12 + sin( c0.x * 0.9 + 1.0 ) * 0.1, t = ( c0.y - vS.x * 8.0 ) + wv, f = 1.0 - smoothstep( 0.012, 0.05, px );
    vec3 lo = uAccent * 0.62, hi = mix( uAccent, vec3( 1.0 ), 0.45 ); col = mix( lo, uAccent * 1.12, smoothstep( -0.22, -0.02, t + ( r - 0.5 ) * 0.16 ) ); col = mix( col, hi, smoothstep( 0.04, 0.24, t + ( r - 0.5 ) * 0.22 ) ); col = mix( col, vec3( 0.93, 0.74, 0.36 ), step( 0.955, r ) * 0.8 * f );
    col *= 1.0 + ( h21( i + 5.0 ) - 0.5 ) * 0.4 * f; col = mix( col, vec3( 0.5 ), g * 0.35 ); gloss = 0.9; bump = ( r - 0.5 ) * 2.0 * f;
  } else if ( c == 9 ) { col *= 0.94 + 0.1 * h21( vec2( floor( q.y * 300.0 ), 3.0 ) ); gloss = 0.7;
  } else if ( c == 11 ) { col = uAccent * col; gloss = 0.4;
  } else if ( c == 12 ) { float k = fract( q.x / 0.018 ), f = 1.0 - smoothstep( 0.004, 0.016, px ); col *= mix( 0.8, 0.5 + 0.7 * step( 0.45, k ), f ); gloss = 0.15; }
  else if ( c == 0 ) gloss = ( 1.0 - vS.x ) * 0.8;
  return col;
}`;
const VERT = /* glsl */`vP = position; vN = normal;
#ifdef USE_INSTANCING
  vP = ( instanceMatrix * vec4( position, 1.0 ) ).xyz;
#endif
  vS = aSurf.xyz; vC = int( aSurf.w * 255.0 + 0.5 ) & 31; vE = transpose( mat3( modelMatrix ) ) * ( cameraPosition - modelMatrix[ 3 ].xyz );`;
const END = /* glsl */`
#ifdef TONE_MAPPING
  o /= max( toneMappingExposure, 0.05 );
#endif
  diffuseColor.rgb = o;`;

/** darkness in the street above, for the daylight at the top of the stairs */
export const street = { night: { value: 0 }, set: false };
export interface HallLight { half: number; track: number; floor: number; rows: [number, number] /* height, distance from the axis */; deckX: number; underEnd: number }
/** station hall; one material per line colour and hall shape, programs are shared */
export function hallMaterial(accent: THREE.Color, h: HallLight, end: number, zc: number): THREE.MeshBasicMaterial {
  return extend(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), {
    key: 'ug-hall', uniforms: { uAccent: { value: accent }, uNight: street.night, uA: { value: new THREE.Vector4(h.half, h.rows[0], h.rows[1], zc) }, uB: { value: new THREE.Vector4(h.deckX, h.underEnd, end, h.floor) } },
    vertexPars: VERT_PARS, vertex: VERT, fragmentPars: COMMON + /* glsl */`uniform vec4 uA; uniform vec4 uB; uniform float uNight;
      float strip( vec3 p, vec3 r, float y, float z, float x0, float x1, float blur ){ if ( r.y < 0.02 ) return 0.0; float t = ( y - p.y ) / r.y; vec2 h = p.xz + r.xz * t; float w = 0.02 + blur * t, d = abs( h.y - z ) - 0.11; return ( 1.0 - smoothstep( -w, w, d ) ) * min( 1.0, 0.16 / w ) * smoothstep( x0 - 0.3, x0 + 0.3, h.x ) * smoothstep( x1 + 0.3, x1 - 0.3, h.x ); }`,
    color: /* glsl */`{
      vec3 p = vP, n = normalize( vN ), v = normalize( vE - vP ), col = diffuseColor.rgb, o; float gloss = 0.2, bump = 0.0; col = paint( vC, col, p, n, gloss, bump ); float D = ${(5).toFixed(1)};
      // which light rows see this point: the vault rows, those under the mezzanine, daylight in the street stairs
      float below = step( p.y, D - 0.3 ), under = below * smoothstep( uB.x - 0.4, uB.x + 2.2, p.x ), shaft = smoothstep( uB.z - 0.2, uB.z + 0.8, p.x );
      float e = ( row( p, n, vec2( uA.y, uA.w - uA.z ), -uA.x, uB.z ) + row( p, n, vec2( uA.y, uA.w + uA.z ), -uA.x, uB.z ) ) * 1.18 * ( 1.0 - 0.93 * under ) * ( 1.0 - shaft );
      if ( p.y < D ) e += ( row( p, n, vec2( 4.42, 1.15 ), uB.x + 0.6, uB.y ) + row( p, n, vec2( 4.42, uA.w * 2.0 - 1.15 ), uB.x + 0.6, uB.y ) ) * 0.62;
      // light bounced around the white hall: soft, stronger from above and from the pale floor
      float up = n.y * 0.5 + 0.5; e += mix( 0.34, 0.33, up ) * ( 1.0 - 0.3 * under ) + shaft * ( 0.32 + 0.4 * up );
      float ao = vS.z; if ( n.y < 0.6 ) { float f = p.y > D - 0.1 ? D : p.y > -0.05 ? 0.0 : uB.w - 0.15; ao *= 0.66 + 0.34 * smoothstep( -0.05, 0.75, p.y - f ); } ao *= 0.35 + 0.65 * smoothstep( uB.w - 0.3, 0.1, p.y );
      vec3 warm = mix( vec3( 1.0, 0.955, 0.88 ), vec3( 0.86, 0.95, 1.08 ), shaft * ( 1.0 - uNight ) ); o = col * e * ao * warm;
      // mirrored light rows and hall
      vec3 bn = normalize( n + bump * 0.012 * vec3( n.y + abs( n.z ), 0.6, n.x ) ), r = reflect( -v, bn ); float fr = 0.035 + 0.965 * pow( 1.0 - max( dot( bn, v ), 0.0 ), 5.0 ), bl = mix( 0.14, 0.012, clamp( gloss, 0.0, 1.0 ) );
      float s = p.y < D - 0.3 && under > 0.5 ? 0.0 : strip( p, r, uA.y, uA.w - uA.z, -uA.x, uB.z, bl ) + strip( p, r, uA.y, uA.w + uA.z, -uA.x, uB.z, bl ); if ( p.y < D - 0.3 ) s += strip( p, r, 4.42, 1.15, uB.x + 0.6, uB.y, bl ) + strip( p, r, 4.42, uA.w * 2.0 - 1.15, uB.x + 0.6, uB.y, bl );
      o += warm * fr * ( s * 5.0 + 0.42 * ( 0.5 + 0.5 * r.y ) ) * clamp( gloss, 0.0, 1.0 ) * ao * ( 1.0 - shaft * 0.7 );
      if ( vS.y > 0.3 ) o = col * warm * ( 0.34 + 0.3 * smoothstep( -0.3, 0.9, r.y ) + 0.24 * smoothstep( 0.2, -0.6, r.y ) + 0.25 * e + s * 2.2 ) * ao; // metal shows the room
      if ( vC == 1 ) o = col * 1.55; else if ( vC == 13 ) o = col * 0.95; else if ( vC == 14 ) o = mix( uAccent, vec3( 1.0 ), 0.12 ) * 1.25; else if ( vC == 10 ) o = mix( vec3( 0.78, 0.9, 1.06 ) * 1.25, vec3( 0.03, 0.045, 0.09 ), uNight ) * ( 0.75 + 0.5 * vS.x );
      ${END} }`,
  });
}

/** Lamp spacing in a tunnel. */
export const LAMP = 12;
let tube: THREE.MeshBasicMaterial | null = null;
/** Running tunnel: attributes `position` for the shape and `aT` = (metre, height above the rail, lateral), `aN` = (height, lateral) of the normal for the light. */
export function tubeMaterial(): THREE.MeshBasicMaterial {
  return tube ??= extend(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), {
    key: 'ug-tube', uniforms: { uAccent: { value: new THREE.Color(0x1f9e9a) } }, vertexPars: VERT_PARS + 'attribute vec3 aT; attribute vec2 aN;', vertex: 'vP = aT; vN = vec3( 0.0, aN ); vS = aSurf.xyz; vC = int( aSurf.w * 255.0 + 0.5 ) & 31; vE = vec3( length( cameraPosition - ( modelMatrix * vec4( position, 1.0 ) ).xyz ) );',
    fragmentPars: COMMON + /* glsl */`
      float ringLamp( vec3 p, vec3 n, float k, float R ){ vec3 d = vec3( k * ${LAMP}.0 - p.x, 3.0 - p.y, R - p.z ); float r2 = dot( d, d ) + 0.12; return max( dot( n, d ) + 0.12, 0.0 ) / ( r2 * sqrt( r2 ) ) * smoothstep( 0.0, 0.5, sqrt( r2 ) ); }`,
    color: /* glsl */`{
      vec3 p = vP, n = normalize( vN + vec3( 1e-5 ) ), col = diffuseColor.rgb, o; float gloss = 0.1, bump = 0.0;
      if ( vC == 15 ) { // segment lining: rings of 1.5 m, longitudinal joints turned from ring to ring, bolt pockets
        float ring = floor( p.x / 1.5 ), an = atan( p.y - vS.x * 4.0, p.z ) * 2.9 + mod( ring, 2.0 ) * 1.15, r = h21( vec2( ring, floor( an / 2.3 ) ) );
        float g = max( joint( p.x, 1.5, 0.02 ), joint( an, 2.3, 0.02 ) ); vec2 b = vec2( abs( fract( p.x / 1.5 ) - 0.5 ) * 1.5 - 0.6, abs( fract( an / 1.15 ) - 0.5 ) * 1.15 ); float pk = 1.0 - smoothstep( 0.05, 0.07 + fwidth( p.x ), length( b ) );
        col *= 0.8 + 0.22 * r + 0.16 * vn( vec2( p.x, an ) * 1.7 ) - 0.2 * smoothstep( 0.55, 0.9, vn( vec2( p.x * 0.7, an * 0.18 ) ) ); col *= 1.0 - 0.62 * g; col *= 1.0 - 0.5 * pk * ( 1.0 - smoothstep( 0.02, 0.12, fwidth( p.x ) ) );
      } else col = paint( vC, col, p, n, gloss, bump );
      float k = floor( p.x / ${LAMP}.0 + 0.5 ), R = vS.y * 4.0, e = ringLamp( p, n, k, R ) + ringLamp( p, n, k + 1.0, R ) + ringLamp( p, n, k - 1.0, R ), far = smoothstep( 40.0, 260.0, vE.x );
      float ao = vS.z * ( 0.55 + 0.45 * smoothstep( -0.2, 0.9, p.y ) ); o = col * ( e * 6.0 + 0.12 ) * ao * vec3( 1.0, 0.93, 0.8 ); if ( vC == 9 ) o += vec3( 0.03, 0.03, 0.028 ) + 0.10 * e;
      o *= 1.0 - 0.45 * far;
      if ( vC == 1 ) o = vec3( 1.0, 0.95, 0.84 ) * ( abs( fract( p.x / ${LAMP}.0 + 0.5 ) - 0.5 ) * ${LAMP}.0 < 0.62 ? 2.1 : 0.02 ); else if ( vC == 14 ) o = vec3( 0.15, 0.9, 0.4 ) * ( abs( fract( p.x / 48.0 ) - 0.5 ) * 48.0 < 0.2 ? 1.0 : 0.0 );
      ${END} }`,
  });
}

/** clear panes in halls: a light tint and reflections towards grazing angles */
let pane: THREE.MeshBasicMaterial | null = null;
export function paneMaterial(): THREE.MeshBasicMaterial {
  return pane ??= extend(new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, vertexColors: true }), { key: 'ug-pane', vertexPars: VERT_PARS, vertex: VERT, fragmentPars: 'varying vec3 vP; varying vec3 vN; varying vec3 vE; varying vec3 vS; flat varying int vC;',
    color: /* glsl */`{ float f = 1.0 - abs( dot( normalize( vN ), normalize( vE - vP ) ) ); vec3 o = diffuseColor.rgb * 0.75; diffuseColor.a = 0.13 + 0.5 * pow( f, 4.0 ); ${END} }` });
}
/** self-lit pictures and lettering */
export function printMaterial(map: THREE.Texture): THREE.MeshBasicMaterial {
  return extend(new THREE.MeshBasicMaterial({ map, fog: false }), { key: 'ug-print', color: `{ vec3 o = diffuseColor.rgb * 0.94; ${END} }` });
}

/**
 * Neutral light from above for people and trains below ground, instead of the sun, moon and sky of the street. Call every frame before `env.update`.
 * Night factor 0.75 = cabin lights and headlights on. The lights of the street come back by themselves with the first call with `on` = false.
 */
export function lightUnderground(env: Env, on: boolean) {
  if (!on) { if (street.set) { street.set = false; env.setHour(env.hour); env.scene.environmentIntensity = 0.42 + 0.13 * env.night; } return; }
  street.set = true; street.night.value = env.night; const l = Math.hypot(0.16, 1, 0.12); G.gSunDir.set([0.16 / l, 1 / l, 0.12 / l]); G.gEnv[1] = 0.75; env.exposure = 1; env.sun.color.setRGB(1, 0.95, 0.88); env.sun.intensity = 1.5; env.hemi.color.setRGB(1, 0.97, 0.92); env.hemi.groundColor.setRGB(0.62, 0.59, 0.55); env.hemi.intensity = 1.55; env.scene.environmentIntensity = 0.18;
}
