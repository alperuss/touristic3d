/**
 * Passers-by: any number of different people in two draw calls (near and far body). Per frame the caller lists who is where;
 * looks and gait are tied to `phase`, the constant random number of a person, so a slot index may change hands freely.
 * Limb angles are solved here on the CPU (a few microseconds per person, feet planted by the distance really walked), the
 * vertex shader bends the shared body with them.
 */
import * as THREE from 'three';
import type { Quality } from '../contracts';
import { G, extend } from '../core/env';
import { clamp, damp, hash2, lerp, smoothstep, TAU } from '../core/math';
import type { StyleProfile } from '../core/style';
import { shadowReach, within } from '../world/detail';
import { crowdGeometry, crowdShadow, crowdTriangles, J } from './crowd-body';
import { Idle, makeLook, type Look } from './crowd-look';

const BONES = /* glsl */`
attribute vec4 aPart; attribute vec4 iPA; attribute vec4 iPB; attribute vec4 iPC; attribute vec4 iPD; attribute vec4 iPE; attribute vec4 iColA; attribute vec4 iColB; attribute vec4 iShape;
varying vec4 vRest; flat varying vec4 vColA; flat varying vec4 vColB; flat varying vec4 vMisc; vec3 cP; vec3 cN;
bool has( int m, int b ){ return ( ( m >> b ) & 1 ) == 1; }
vec3 bytes3( float h ){ int i = int( h + 0.5 ); return vec3( float( i >> 16 ), float( ( i >> 8 ) & 255 ), float( i & 255 ) ) / 255.0; }
void bendX( inout vec3 p, inout vec3 n, vec2 c, float a ){ float k = cos( a ), s = sin( a ); vec2 q = p.yz - c; p.yz = c + vec2( q.x * k - q.y * s, q.x * s + q.y * k ); n.yz = vec2( n.y * k - n.z * s, n.y * s + n.z * k ); }
void bendZ( inout vec3 p, inout vec3 n, vec2 c, float a ){ float k = cos( a ), s = sin( a ); vec2 q = p.xy - c; p.xy = c + vec2( q.x * k - q.y * s, q.x * s + q.y * k ); n.xy = vec2( n.x * k - n.y * s, n.x * s + n.y * k ); }
void bendY( inout vec3 p, inout vec3 n, vec2 c, float a ){ float k = cos( a ), s = sin( a ); vec2 q = p.xz - c; p.xz = c + vec2( q.x * k + q.y * s, - q.x * s + q.y * k ); n.xz = vec2( n.x * k + n.z * s, - n.x * s + n.z * k ); }
float bump( float x, float c, float w ){ float t = ( x - c ) / w; return exp( - t * t ); }
/** where the middle of a leg is at height y */
float legZ( float y, float hip, float knee ){ float a = - tan( clamp( hip, -1.2, 1.2 ) ), k = - tan( clamp( hip - knee, -1.2, 1.2 ) ), d = ${J.hip} - y, t = ${(J.hip - J.knee).toFixed(3)}; return d < t ? d * a : t * a + ( d - t ) * k; }
void crowdPose(){
  vec3 p = position, n = normal, B0 = bytes3( iShape.x ) * 2.0, B1 = bytes3( iShape.y ); vec4 iMisc = vec4( B1.y, iShape.z, B1.z > 0.99 ? 9.0 : B1.z, iShape.w ); int bone = int( aPart.x + 0.5 ), grp = int( aPart.z ), m = int( iColB.w + 0.5 ), pk = int( iMisc.w + 0.5 ), mat = int( aPart.y + 0.5 ); float side = aPart.w;
  vRest = vec4( p, aPart.y ); vColA = iColA; vColB = iColB; vMisc = iMisc;
  if ( grp >= 0 && ! has( m, grp ) ) { cP = vec3( 0.0, 0.9, 0.0 ); cN = vec3( 0.0, 1.0, 0.0 ); return; }
  float sh = B0.x, hp = B0.y, belly = B0.z, fem = has( m, 11 ) ? 1.0 : 0.0, loose = has( m, 19 ) ? 1.0 : 0.0, flare = float( ( pk >> 6 ) & 15 ) / 30.0, cuff = float( pk >> 10 ) / 15.0, hem = iMisc.x, bob = iPA.w;
  if ( bone == 1 ) {
    float cover = smoothstep( iMisc.z - 0.02, iMisc.z + 0.02, p.y ), th = mat == 7 ? 1.0 : mix( 0.86, 1.06 + 0.05 * fem * smoothstep( 0.55, 0.8, p.y ), cover ); if ( mat == 6 && has( m, 6 ) ) th *= mix( 1.0, 0.74, smoothstep( hem - 0.02, hem + 0.14, p.y ) ); p.xz = vec2( side * ${J.hipX}, 0.0 ) + ( p.xz - vec2( side * ${J.hipX}, 0.0 ) ) * th; p.x *= hp;
    vec4 q = side < 0.0 ? iPA : iPB;
    bendX( p, n, vec2( ${J.ankle}, 0.0 ), q.z * ( mat == 7 ? 1.0 : 1.0 - smoothstep( 0.06, 0.13, p.y ) ) );
    bendX( p, n, vec2( ${J.knee}, 0.004 ), - q.y * smoothstep( ${(J.knee + 0.06).toFixed(3)}, ${(J.knee - 0.06).toFixed(3)}, vRest.y ) );
    bendX( p, n, vec2( ${J.hip}, 0.0 ), q.x * smoothstep( 0.97, 0.84, vRest.y ) );
    bendY( p, n, vec2( 0.0 ), iPE.w * smoothstep( 0.5, 0.92, vRest.y ) ); p.y += bob; cP = p; cN = n; return;
  }
  if ( bone == 4 ) { // skirt or robe around both legs
    float u = p.y, y = mix( ${J.waist}, hem, u ), s = p.x, c = p.z, k = smoothstep( 0.0, 0.2, ( ${J.waist} - y ) ), d = max( 0.0, 0.86 - y );
    vec2 r = mix( vec2( 0.158, 0.114 ), vec2( 0.183 * hp, 0.136 ), k ) + flare * vec2( 0.85, 1.0 ) * pow( u, 0.8 ) * 0.9 - vec2( 0.03, 0.012 ) * smoothstep( 0.0, 0.6, d ) * ( 1.0 - min( flare * 8.0, 1.0 ) ) + loose * 0.008;
    float f = ( 0.006 + 0.05 * flare ) * u * u, w = cos( atan( s, - c ) * 5.0 ); r += f * w; r.y += c < 0.0 ? belly * 0.03 * ( 1.0 - k ) : 0.0;
    vec3 q = vec3( s * r.x, y, c * r.y ); float zl = legZ( max( y, 0.1 ), iPA.x, iPA.y ), zr = legZ( max( y, 0.1 ), iPB.x, iPB.y ), own = mix( zl, zr, smoothstep( -0.09, 0.09, q.x ) ), env = c < 0.0 ? min( zl, zr ) : max( zl, zr );
    if ( c < 0.0 && y < ${J.knee} ) { float kz = min( 0.0, min( legZ( ${J.knee}, iPA.x, iPA.y ), legZ( ${J.knee}, iPB.x, iPB.y ) ) ); env = min( env, kz * 0.8 ); own = mix( own, min( own, kz * 0.6 ), smoothstep( 0.0, -0.6, c ) ); } // cloth hangs down from the forward knee
    q.z += mix( own, env, 0.55 * abs( c ) + 0.25 ) * smoothstep( 0.92, 0.7, y ) * mix( 0.84, 0.95, smoothstep( 0.1, 0.5, hem ) ); q.y += 0.12 * max( abs( zl ), abs( zr ) ) * u * step( hem, 0.4 );
    n = normalize( vec3( s / max( r.x, 0.05 ), flare * 4.0 * u * 0.5 + 0.02, c / max( r.y, 0.05 ) ) * vec3( 0.13, 1.0, 0.13 ) + vec3( c, 0.0, - s ) * 5.0 * f / 0.16 * sin( atan( s, - c ) * 5.0 ) * -0.9 );
    p = q; bendY( p, n, vec2( 0.0 ), iPE.w * ( 1.0 - 0.7 * u ) ); bendX( p, n, vec2( ${J.hip}, 0.0 ), - iPB.w * 0.6 * ( 1.0 - k ) ); p.y += bob; cP = p; cN = n; return;
  }
  float lift = 0.0;
  if ( bone == 0 ) {
    float up = smoothstep( 1.0, 1.32, p.y ); p.x *= mix( hp, sh, up ) * ( 1.0 - 0.07 * fem * bump( p.y, 1.1, 0.1 ) ) * ( 1.0 + 0.06 * loose ); if ( mat == 11 ) { p.z += ( p.z > 0.12 ? 1.0 : 0.0 ) * 0.004; } else {
    float fr = p.z < 0.0 ? 1.0 : 0.15; p.z *= 1.0 + 0.05 * loose; p.z -= fr * ( belly * 0.075 * bump( p.y, 1.09, 0.13 ) + fem * 0.026 * bump( p.y, 1.285, 0.07 ) * ( 0.6 + 0.4 * bump( abs( p.x ), 0.075, 0.05 ) ) ); if ( fem > 0.5 && mat == 2 ) n = normalize( n + vec3( 0.0, ( p.y - 1.285 ) * 5.0 * bump( p.y, 1.285, 0.09 ) * fr, 0.0 ) );
    if ( has( m, 14 ) ) { p.xz *= 1.05; if ( p.y < 0.96 ) p.y -= 0.05; } if ( mat == 2 && has( m, 6 ) && ! has( m, 14 ) && p.y < 1.04 ) p.xz *= 0.93; if ( mat == 5 && has( m, 6 ) ) p.xz *= 0.9;
    if ( mat == 2 && p.y < 1.0 && ! has( m, 6 ) ) { float zl = legZ( p.y, iPA.x, iPA.y ), zr = legZ( p.y, iPB.x, iPB.y ), own = mix( zl, zr, smoothstep( -0.1, 0.1, p.x ) ); p.z += ( own + ( p.z < 0.0 ? min( zl, zr ) : max( zl, zr ) ) ) * 0.8 * smoothstep( 1.0, 0.86, p.y ); } } // the shirt tail gives way to the thigh
  }
  if ( bone == 2 ) {
    float ax = side * ${J.armX} * sh, w = smoothstep( ${(J.elbow + 0.07).toFixed(3)}, ${(J.elbow - 0.07).toFixed(3)}, p.y ); float cv = smoothstep( iMisc.y - 0.012, iMisc.y + 0.012, p.y ), r = mat == 3 ? mix( 0.88, 1.1 + 0.12 * loose, cv ) + cuff * 1.5 * cv * smoothstep( 1.2, 0.9, p.y ) : 1.0; r *= mix( 1.0, 0.87, fem );
    p.x -= side * ${J.armX}; p.z += 0.0; p.xz *= r; p.x += ax;
    vec4 q = side < 0.0 ? iPC : iPD; if ( side > 0.0 && has( m, 10 ) ) bendY( p, n, vec2( ax, 0.0 ), -1.25 * w * smoothstep( 0.9, 1.5, q.z ) ); if ( cuff > 0.0 && mat == 3 ) p.y -= cuff * 0.05 * w * cv; 
    bendX( p, n, vec2( ${J.elbow}, 0.0 ), q.z * w ); bendY( p, n, vec2( ax, 0.0 ), q.w * w * side ); float t = smoothstep( 1.47, 1.39, vRest.y ); bendX( p, n, vec2( ${J.shoulder}, 0.0 ), q.x * t ); bendZ( p, n, vec2( ax, ${J.shoulder} ), side * ( q.y + 0.035 ) * t );
  }
  if ( bone == 3 ) {
    float w = smoothstep( 1.45, 1.555, p.y ), hs = B1.x * 2.0; if ( mat != 13 || p.y > 1.59 ) p = vec3( 0.0, 1.5, 0.0 ) + ( p - vec3( 0.0, 1.5, 0.0 ) ) * mix( 1.0, hs, w ); if ( mat == 9 ) p.x *= mix( sh * 1.02, 1.0, w );
    bendX( p, n, vec2( ${J.neck}, 0.02 ), iPE.x * w ); bendY( p, n, vec2( 0.0, 0.01 ), iPE.y * w );
  }
  float hy = smoothstep( 0.95, 1.3, vRest.y ); if ( bone == 2 || mat == 11 ) hy = 1.0;
  bendY( p, n, vec2( 0.0 ), mix( iPE.w, iPE.z, hy ) ); bendX( p, n, vec2( ${J.hip}, 0.0 ), - iPB.w * smoothstep( 0.86, 1.02, bone == 2 ? 1.4 : vRest.y ) );
  p.y += bob; cP = p; cN = n;
}`;

const CLOTH = /* glsl */`
varying vec4 vRest; flat varying vec4 vColA; flat varying vec4 vColB; flat varying vec4 vMisc; float cRough; float cGlow;
vec3 rgb( float h ){ int i = int( h + 0.5 ); vec3 c = vec3( float( i >> 16 ), float( ( i >> 8 ) & 255 ), float( i & 255 ) ) / 255.0; return c * c * ( c * 0.31 + 0.69 ); }
bool has( int m, int b ){ return ( ( m >> b ) & 1 ) == 1; }
float h21( vec2 p ){ p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float edge( float e, float v ){ float w = fwidth( v ) + 1e-5; return smoothstep( e - w, e + w, v ); }
float oval( vec2 p, vec2 r ){ return length( p / r ); }
/** cloth pattern; q = position around the body in metres and height */
vec3 weave( int k, vec3 a, vec3 b, vec2 q, float px ){
  if ( k == 0 ) return a; float fade = clamp( 1.6 - px * 40.0, 0.0, 1.0 );
  if ( k == 1 ) return mix( a, a * 0.72, smoothstep( 0.25, 0.75, abs( fract( q.x * 26.0 ) - 0.5 ) * 2.0 ) * fade * 0.8 );
  if ( k == 2 ) { vec2 f = step( 0.5, fract( q * 17.0 ) ); return mix( a, b, mix( 0.45, ( f.x + f.y ) * 0.4, fade ) ); }
  if ( k == 3 ) { vec2 g = q * 13.0; g.x += 0.5 * mod( floor( g.y ), 2.0 ); vec2 id = floor( g ), f = fract( g ) - 0.5; float r = h21( id ), l = length( f + ( r - 0.5 ) * 0.3 ), pet = 0.24 + 0.09 * cos( atan( f.y, f.x ) * 5.0 + r * 6.0 ); return mix( a, mix( b, a * 0.55, step( 0.72, r ) * fade ), mix( 0.3, 1.0 - smoothstep( pet - 0.05, pet + 0.05, l ), fade ) ); }
  if ( k == 5 ) return mix( a, b, mix( 0.5, step( 0.5, fract( q.y * 15.0 ) ), fade ) );
  if ( k == 6 ) return a * ( 0.9 + 0.12 * fade * abs( sin( q.x * 420.0 ) ) );
  return a;
}
vec3 person(){
  int mat = int( vRest.w + 0.5 ), m = int( vColB.w + 0.5 ), pk = int( vMisc.w + 0.5 ); vec3 p = vRest.xyz, skin = rgb( vColA.x ), hair = rgb( vColA.y ), top = rgb( vColA.z ), low = rgb( vColA.w ), acc = rgb( vColB.y ), ext = rgb( vColB.z ), c; cRough = 0.88; cGlow = 0.0; float px = fwidth( p.y ) + fwidth( p.x ) + 1e-5, near = clamp( 1.5 - px * 90.0, 0.0, 1.0 );
  float ax = abs( p.x ), fold = 1.0; vec2 q = vec2( atan( p.x, - p.z ) * 0.16, p.y ); bool front = p.z < 0.0;
  if ( mat == 0 ) { // face
    c = skin; cRough = 0.62; float x = ax; bool scalp = ! has( m, 13 );
    c = mix( c, skin * vec3( 1.04, 0.86, 0.82 ), 0.5 * smoothstep( 1.0, 0.2, oval( vec2( x - 0.04, p.y - 1.603 ), vec2( 0.03, 0.022 ) ) ) );
    if ( front ) {
      float browY = 1.668 + 0.004 * sin( x * 60.0 ); c = mix( c, skin * 0.72, 0.5 * smoothstep( 1.3, 0.6, oval( vec2( x - 0.03, p.y - 1.651 ), vec2( 0.021, 0.013 ) ) ) );
      c = mix( c, hair * 0.55 + skin * 0.12, near * ( 1.0 - smoothstep( 0.6, 1.1, oval( vec2( x - 0.031, p.y - browY ), vec2( 0.019, has( m, 11 ) ? 0.0034 : 0.005 ) ) ) ) );
      float e = oval( vec2( x - 0.031, p.y - 1.65 ), vec2( 0.0135, 0.0066 ) ); c = mix( c, vec3( 0.7 ), near * ( 1.0 - smoothstep( 0.8, 1.05, e ) ) ); float ir = length( vec2( x - 0.031, p.y - 1.6505 ) ); c = mix( c, vec3( 0.035, 0.022, 0.015 ), near * ( 1.0 - smoothstep( 0.0052, 0.0068, ir ) ) * step( e, 1.05 ) ); c = mix( c, skin * 0.25, near * ( 1.0 - smoothstep( 0.0, 0.0026, abs( p.y - 1.6572 + 8.0 * ( x - 0.031 ) * ( x - 0.031 ) * 3.0 ) ) ) * step( abs( x - 0.031 ), 0.0155 ) );
      vec3 lip = has( m, 11 ) ? skin * vec3( 0.85, 0.5, 0.48 ) : skin * vec3( 0.8, 0.62, 0.58 ); c = mix( c, lip, near * ( 1.0 - smoothstep( 0.7, 1.05, oval( vec2( x, p.y - 1.572 ), vec2( 0.022, 0.0065 ) ) ) ) ); c = mix( c, skin * 0.35, near * 0.8 * ( 1.0 - smoothstep( 0.0008, 0.0022, abs( p.y - 1.5725 - x * 0.05 ) ) ) * step( x, 0.021 ) );
      c = mix( c, skin * 0.6, near * 0.7 * ( 1.0 - smoothstep( 0.6, 1.0, oval( vec2( x - 0.007, p.y - 1.596 ), vec2( 0.005, 0.003 ) ) ) ) );
      if ( has( m, 12 ) ) { float bd = smoothstep( 1.6, 1.578, p.y + 0.25 * max( 0.0, 0.04 - x ) - max( 0.0, x - 0.045 ) * 1.4 ) * smoothstep( 0.75, 1.25, oval( vec2( x, p.y - 1.572 ), vec2( 0.024, 0.0085 ) ) ); c = mix( c, hair * 0.9, 0.72 * bd ); }
    }
    float line = front ? 1.712 - 0.6 * max( 0.0, x - 0.035 ) - ( x > 0.063 ? 0.07 : 0.0 ) : mix( 1.63, 1.565, smoothstep( 0.0, 0.05, p.z ) ); if ( ! scalp ) line = front || p.z < 0.012 ? 2.0 : 1.565; float s = edge( line, p.y ); if ( ! scalp ) s *= 1.0 - edge( 1.69, p.y ); c = mix( c, has( m, 18 ) && p.y > 1.69 ? acc : hair, s ); cRough = mix( cRough, 0.6, s );
  } else if ( mat == 1 ) { // hair is a full shell; the face is cut out
    if ( has( m, 7 ) && ! has( m, 21 ) ) {} bool lng = has( m, 1 ), band = has( m, 21 ); float x = ax; if ( p.z < 0.035 ) { if ( lng ? ( p.z < 0.0 && oval( vec2( x, p.y - 1.605 ), vec2( 0.064, band ? 0.116 : 0.103 ) ) < 1.0 ) || ( p.z < -0.02 && p.y < 1.53 && x < 0.066 ) : p.y < ( front ? 1.71 - 0.55 * max( 0.0, x - 0.04 ) - ( p.z > -0.035 ? 0.055 : 0.0 ) : 1.655 ) ) discard; } else if ( ! lng && p.y < 1.572 ) discard;
    float a = atan( p.x, p.z + 0.02 ); c = hair * ( 0.86 + 0.22 * near * h21( vec2( floor( a * 46.0 ), lng ? 1.0 : floor( p.y * 40.0 ) ) ) ); cRough = 0.55; if ( band ) { c = hair; cRough = 0.9; if ( abs( p.y - 1.728 ) < 0.011 ) c = vec3( 0.012 ); } if ( has( m, 18 ) && p.y > 1.683 ) { c = acc * ( 0.94 + 0.1 * step( 0.5, fract( p.y * 60.0 ) ) ); cRough = 0.9; } if ( has( m, 13 ) ) c = skin;
  } else if ( mat == 2 || mat == 3 ) {
    bool arm = mat == 3; int k = pk & 7; if ( arm ) q = vec2( atan( p.x - sign( p.x ) * ${J.armX}, - p.z ) * 0.05, p.y ); c = weave( k, top, acc, q, px );
    if ( arm ) {
      float s = edge( vMisc.y, p.y ); vec3 b = skin; if ( has( m, 20 ) ) s *= 1.0; if ( has( m, 20 ) && p.y < 1.02 ) c = acc; if ( ( ( pk >> 3 ) & 7 ) == 4 && p.y < vMisc.y + 0.035 ) c = acc; c *= 1.0 - 0.25 * ( 1.0 - smoothstep( 0.002, 0.007, abs( p.y - vMisc.y - 0.022 ) ) ) * near; c = mix( b, c, s ); cRough = mix( 0.62, cRough, s ); fold = mix( 1.0, 1.0 - 0.13 * near * smoothstep( 0.2, 0.9, sin( p.y * 95.0 + p.z * 60.0 ) ) * smoothstep( 0.13, 0.0, abs( p.y - ${J.elbow} ) ), s );
      fold *= 1.0 - 0.3 * smoothstep( 0.0, 0.05, ${J.armX} - ax ) * smoothstep( 1.2, 1.42, p.y );
    } else {
      float seam = 1.0 - smoothstep( 0.0015, 0.004, ax );
      if ( has( m, 14 ) ) { float w = ( p.y - 1.13 ) * 0.27; if ( front && p.y > 1.13 && ax < w ) { c = acc; float tie = 0.012 + 0.012 * smoothstep( 1.42, 1.15, p.y ); if ( ! has( m, 11 ) && ( ( m >> 4 ) & 1 ) == 0 && fract( vColA.x * 0.37 + vColB.z * 0.113 ) > 0.5 && ax < tie ) c = ext * 0.8; if ( p.y > 1.452 - ax * 0.3 && has( m, 11 ) ) c = skin; } else if ( front && ax < w + 0.036 && p.y > 1.16 ) c = top * 1.35 + 0.004; else if ( front && ax < 0.003 ) c = top * 0.45; fold *= 1.0 - 0.3 * near * float( front && abs( ax - w - 0.036 ) < 0.0025 && p.y > 1.16 ); if ( front && p.y < 1.12 && length( vec2( p.x - 0.018, p.y - 1.06 ) ) < 0.0075 ) c = top * 0.4; }
      else {
        float neck = has( m, 16 ) ? 1.375 + ax * 1.45 : 1.462 - ( has( m, 11 ) ? 0.022 : 0.0 ) + ax * ax * 3.0 + ( front ? 0.0 : 0.03 ); if ( front || ! has( m, 16 ) ) { float s = edge( neck, p.y ); fold *= 1.0 - 0.3 * near * ( 1.0 - smoothstep( 0.003, 0.009, abs( p.y - neck ) ) ); c = mix( c, has( m, 20 ) ? acc : skin, s * ( has( m, 20 ) && ax < 0.012 ? 0.0 : 1.0 ) ); }
        if ( front && ( k == 2 || ( k == 0 && fract( vColA.z * 0.0137 ) > 0.45 ) ) && ! has( m, 11 ) && ! has( m, 6 ) ) { c *= 1.0 - 0.35 * near * seam; if ( ax < 0.0045 && abs( fract( p.y * 10.5 ) - 0.5 ) < 0.05 && p.y < neck ) c = mix( c, vec3( 0.75 ), near ); if ( p.y > 1.445 && ax < 0.075 && ax > ( p.y - 1.41 ) * 0.4 ) c = top * 1.12; }
      }
      if ( has( m, 17 ) ) { float t = dot( p.xy, vec2( 0.78, 0.62 ) ) - ( front ? 0.845 : 0.76 ); if ( front ? abs( t ) < 0.075 : t > 0.0 && t < 0.13 ) { c = low; if ( abs( abs( t ) - 0.066 ) < 0.009 ) c = acc; fold *= 1.0 - 0.12 * near * sin( t * 260.0 ); } }
      if ( has( m, 15 ) && p.y < 1.125 && p.y > ( has( m, 19 ) && vMisc.x < 0.2 ? 0.98 : 1.045 ) ) c = vMisc.x < 0.2 ? acc : top * 0.45;
      if ( has( m, 7 ) && ax > 0.085 && ax < 0.128 && ( front ? p.y > 1.08 : p.y > 1.36 ) ) c = mix( ext * 0.7, c, smoothstep( 0.019, 0.021, abs( ax - 0.106 ) ) ); if ( has( m, 8 ) ) { float t = p.x * 0.72 + ( p.y - 1.2 ) * -0.69 + 0.0; if ( abs( t ) < 0.0125 ) c = ext * 0.75; }
      fold *= 1.0 - 0.10 * near * smoothstep( 0.3, 1.0, sin( p.y * 52.0 + ax * 45.0 ) ) * smoothstep( 1.22, 1.0, p.y ); fold *= 0.72 + 0.28 * smoothstep( 0.26, 0.15, ax + ( 1.4 - p.y ) * 0.1 - 0.02 );
    }
  } else if ( mat == 4 || mat == 13 ) { c = skin; cRough = 0.62; if ( mat == 13 && p.y < 1.575 ) c *= 0.82 + 0.18 * smoothstep( 1.56, 1.5, p.y ); }
  else if ( mat == 5 || mat == 6 ) {
    c = low; if ( mat == 6 ) { float s = edge( vMisc.z, p.y ), denim = step( 0.02, low.b - low.r ); c *= 1.0 + 0.22 * denim * near * smoothstep( 0.05, 0.01, abs( ax - ${J.hipX} ) ) * smoothstep( 0.3, 0.1, abs( p.y - 0.62 ) ) * float( front ); fold *= 1.0 - 0.14 * near * smoothstep( 0.2, 1.0, sin( p.y * 80.0 + p.x * 40.0 ) ) * ( smoothstep( 0.12, 0.0, abs( p.y - ${J.knee} ) ) + smoothstep( 0.24, 0.08, p.y ) ); fold *= 1.0 - 0.35 * smoothstep( 0.06, 0.02, ax ) * smoothstep( 0.45, 0.8, p.y ); c = mix( skin, c, s ); cRough = mix( 0.62, cRough, s ); fold = mix( 1.0, fold, s ); }
    if ( has( m, 6 ) && vMisc.x < 0.3 ) c *= 0.6; if ( has( m, 20 ) ) c = vec3( 0.022, 0.022, 0.026 );
  } else if ( mat == 7 ) { c = rgb( vColB.x ); float sole = 1.0 - edge( 0.02, p.y ); c = mix( c, c.r > 0.35 ? vec3( 0.75 ) : vec3( 0.05 ), sole ); if ( near > 0.0 && p.z < -0.05 && p.z > -0.115 && ax > ${(J.hipX - 0.012).toFixed(3)} && ax < ${(J.hipX + 0.026).toFixed(3)} && p.y > 0.045 ) c *= 0.7 + 0.5 * step( 0.5, fract( p.z * 75.0 ) ); cRough = 0.65; if ( vMisc.z > 1.0 && p.y > 0.05 && p.z < -0.03 && p.z > -0.13 ) c = skin; }
  else if ( mat == 8 ) { float u = p.y, y = mix( ${J.waist}, vMisc.x, u ); int k = ( pk >> 3 ) & 7; vec2 g = vec2( atan( p.x, - p.z ) * 0.2, y ); c = k == 4 ? low : weave( k, low, acc, g, px * ( ${J.waist} - vMisc.x ) ); if ( k == 4 ) { float d = y - vMisc.x; if ( d < 0.05 || abs( d - 0.075 ) < 0.006 ) c = acc; } fold = 1.0 - ( 0.1 + 0.2 * near ) * u * smoothstep( 0.0, 1.0, - cos( atan( p.x, - p.z ) * 5.0 ) ) * 0.7; if ( ! has( m, 6 ) ) c = low; if ( ! gl_FrontFacing ) c *= 0.35; if ( has( m, 14 ) && u < 0.05 ) c = top; }
  else if ( mat == 9 ) { if ( front && oval( vec2( ax, p.y - 1.622 ), vec2( 0.06, 0.083 ) ) < 1.0 ) discard; c = acc; fold = 1.0 - 0.16 * near * smoothstep( 0.1, 1.0, sin( p.y * 70.0 + p.x * 34.0 + p.z * 22.0 ) ) * smoothstep( 1.62, 1.5, p.y ); fold *= 1.0 - 0.18 * near * smoothstep( 0.012, 0.0, abs( p.y - 1.525 - ax * 0.35 ) ); if ( ! gl_FrontFacing ) c *= 0.5; }
  else if ( mat == 10 ) { c = ext; cRough = 0.85; if ( has( m, 4 ) ) { c *= 0.92 + 0.12 * near * step( 0.5, fract( ( p.y + length( p.xz ) ) * 90.0 ) ); if ( p.y > 1.7 && p.y < 1.728 ) c = vec3( 0.03, 0.035, 0.05 ); } }
  else if ( mat == 11 ) { c = ext; cRough = 0.7; if ( p.z > 0.1 ) { vec2 b = vec2( ax, p.y ); if ( abs( p.y - 1.31 ) < 0.004 || ( abs( p.y - 1.19 ) < 0.004 && ax < 0.105 ) || ( abs( ax - 0.105 ) < 0.004 && p.y < 1.19 ) ) c *= 0.4; if ( length( vec2( p.x, p.y - 1.37 ) ) < 0.014 ) c = vec3( 0.7 ); } else if ( ax > 0.18 && abs( p.y - 0.98 ) < 0.004 ) c *= 0.45; if ( p.y < 0.8 ) { c = mix( ext, vec3( 0.55, 0.45, 0.33 ), 0.55 ); if ( p.y > 0.7 ) c *= 0.5; } }
  else { c = vec3( 0.012 ); cRough = 0.25; if ( p.x < ${(J.armX - 0.028).toFixed(3)} ) cGlow = 1.0; }
  return c * fold;
}`;

let nearGeo: THREE.BufferGeometry | null = null, farGeo: THREE.BufferGeometry | null = null, users = 0, material: THREE.MeshStandardMaterial | null = null, depth: THREE.MeshDepthMaterial | null = null;
function shared() {
  nearGeo ??= crowdShadow(crowdGeometry(1)); farGeo ??= crowdGeometry(0);
  material ??= extend(new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), {
    key: 'crowd', vertexPars: BONES, normal: 'crowdPose(); objectNormal = cN;', vertex: 'transformed = cP;', fragmentPars: CLOTH, color: 'diffuseColor.rgb = person();', rough: 'roughnessFactor = cRough; metalnessFactor = 0.0;',
    emissive: 'totalEmissiveRadiance += vec3( 0.35, 0.5, 0.7 ) * cGlow * mix( 0.1, 0.3, gEnv.y );',
  });
  depth ??= extend(new THREE.MeshDepthMaterial(), { key: 'crowd-depth', vertexPars: BONES, vertex: 'crowdPose(); transformed = cP;' });
  return { near: nearGeo, far: farGeo, material, depth };
}

/** limb angles of one person: legs, arms, head and trunk, laid out like the attributes iPA..iPE */
const POSE = 20, STATIC = ['iColA', 'iColB', 'iShape'] as const, MOVING = ['iPA', 'iPB', 'iPC', 'iPD', 'iPE'] as const;
interface Person { look: Look; x: number; z: number; walked: number; amp: number; seen: number; seed: number; pose: Float32Array }
const LIMITS: Record<Quality, [near: number, metres: number]> = { low: [10, 14], medium: [28, 24], high: [60, 36], ultra: [110, 52] };
const L1 = J.hip - J.knee, L2 = J.knee - J.ankle;

/** two-bone leg towards an ankle position relative to the hip; writes hip and knee angles */
function leg(o: Float32Array, at: number, y: number, z: number, foot: number) {
  const d = clamp(Math.hypot(y, z), 0.3, L1 + L2 - 0.0015), dir = Math.atan2(-z, -y), a = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1)), k = Math.PI - Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
  o[at] = dir + a; o[at + 1] = k; o[at + 2] = foot - (dir + a - k);
}
const DUTY = 0.61, BALL = 0.125;
function step(o: Float32Array, at: number, ph: number, len: number, hipY: number) {
  ph -= Math.floor(ph); let z: number, y = J.ankle, foot = 0; const a = (len * DUTY) / 2;
  if (ph < DUTY) {
    const u = ph / DUTY; z = lerp(-a, a, u); foot = 0.32 * (1 - smoothstep(0, 0.16, u)) - 0.62 * smoothstep(0.62, 1, u) ** 1.4;
    if (foot > 0) y += Math.sin(foot) * 0.04; else { const s = Math.sin(-foot), c = Math.cos(foot); y += BALL * s + 0.07 * (c - 1); z += -BALL + BALL * c + 0.07 * s - 0.0; }
  } else {
    const u = (ph - DUTY) / (1 - DUTY), e = u * u * (3 - 2 * u), z0 = a - BALL + BALL * Math.cos(0.62) + 0.07 * Math.sin(0.62); z = lerp(z0, -a, e); y += 0.073 * (1 - smoothstep(0, 0.45, u)) + 0.062 * Math.sin(Math.PI * clamp(u * 1.12 + 0.02, 0, 1)); foot = lerp(-0.62, 0.32, smoothstep(0.06, 0.9, u));
  }
  leg(o, at, y - hipY, z, foot);
}
const tmpW = new Float32Array(POSE), tmpS = new Float32Array(POSE);
/** walking; `cyc` counts double steps */
function walkPose(o: Float32Array, l: Look, cyc: number, v: number, len: number, hold: number) {
  const w = TAU * cyc, reach = len / 1.4, hip = J.hip - 0.008 - reach * reach * (0.019 - 0.019 * Math.cos(2 * w - 3.8)); // highest when the legs pass each other
  o[3] = hip - J.hip;
  step(o, 0, cyc, len, hip); step(o, 4, cyc + 0.5, len, hip); o[7] = l.lean + 0.015 + 0.02 * v;
  // left leg is in front at cyc = 0, so the right arm is too; the forearm lags a little
  const s = Math.cos(w), s2 = Math.cos(w - 0.35), A = (0.16 + 0.17 * v) * l.swing;
  o[8] = -A * s + 0.03; o[9] = 0.05; o[10] = 0.2 + 0.16 * v * (1 - s2) * 0.6; o[11] = 0.25; o[12] = A * s + 0.03; o[13] = 0.05; o[14] = 0.2 + 0.16 * v * (1 + s2) * 0.6; o[15] = 0.25;
  o[16] = -0.03 + l.lean * 0.7 + 0.012 * Math.sin(2 * w); o[17] = -0.05 * s * v; o[18] = 0.075 * s * v; o[19] = -0.07 * s * v;
  if (l.phone) phoneArm(o); if (l.carrier) { o[8] *= 0.3; o[9] = 0.07; o[10] = 0.06; o[11] = 0; } hand(o, hold);
}
const phoneArm = (o: Float32Array) => { o[12] = 0.42; o[13] = 0.02; o[14] = 1.62; o[15] = 0.45; o[16] = -0.3; };
/** 1 = adult: right hand held low towards the child; -1 = child: left hand up to the adult */
const hand = (o: Float32Array, hold: number) => { if (hold > 0) { o[12] = 0.1 + o[12] * 0.2; o[13] = 0.17; o[14] = 0.12; o[15] = 0; } else if (hold < 0) { o[8] = 0.35 + o[8] * 0.15; o[9] = 0.62; o[10] = 0.5; o[11] = -0.2; } };
function standPose(o: Float32Array, l: Look, seed: number, t: number, hold: number) {
  const T = t + seed * 97, side = Math.sin(T * 0.19 + seed * 40) > 0 ? 1 : -1, sh = Math.sin(T * 0.37), breath = Math.sin(T * 1.5), lazy = 0.05 + 0.05 * (0.5 + 0.5 * Math.sin(T * 0.23)) + seed * 0.05;
  const hip = J.hip - 0.006 - 0.004 * sh; o[3] = hip - J.hip; leg(o, side > 0 ? 0 : 4, J.ankle - hip, 0.005, 0); leg(o, side > 0 ? 4 : 0, J.ankle - hip, -lazy, 0); o[7] = l.lean + 0.006 * breath;
  const g = Math.sin(T * 0.31) + Math.sin(T * 0.53 + 1.7), look = Math.sign(g) * smoothstep(0.5, 1.5, Math.abs(g)) * 0.7;
  o[8] = 0.03 + 0.03 * sh; o[9] = 0.05; o[10] = 0.16; o[11] = 0.3; o[12] = 0.05 - 0.03 * sh; o[13] = 0.05; o[14] = 0.2; o[15] = 0.3; o[16] = l.lean * 0.7 - 0.03; o[17] = look; o[18] = look * 0.18; o[19] = 0.05 * side;
  switch (l.idle) {
    case Idle.Phone: phoneArm(o); o[12] += 0.02 * sh; o[16] = -0.42 + 0.02 * breath; o[17] = look * 0.12; break;
    case Idle.Clasped: o[8] = o[12] = 0.22; o[9] = o[13] = 0.0; o[10] = 0.75; o[14] = 0.72; o[11] = o[15] = 0.95; break;
    case Idle.Crossed: o[8] = 0.16; o[12] = 0.08; o[9] = o[13] = 0.13; o[10] = 1.4; o[14] = 1.58; o[11] = 1.03; o[15] = 1.12; break;
    default:
  }
  if (l.carrier) { o[8] = 0.02; o[9] = 0.07; o[10] = 0.05; o[11] = 0; } hand(o, hold);
}

export class Crowd {
  /** add to the scene once; holds the near and the far mesh */
  readonly object = new THREE.Group();
  /** how many slots are in use; set() raises it, so assign it after a frame's set() calls to drop the rest */
  count = 0;
  /** what the last commit really drew (children included) */
  readonly stats = { near: 0, far: 0, triangles: 0 };
  private away: number[] = []; private slots: Float32Array; private cap: number; private people = new Map<number, Person>(); private frame = 0; private time = -1; private near: THREE.InstancedMesh; private far: THREE.InstancedMesh; private limit: number; private radius: number;
  private cam = new THREE.Vector3(); private camSet = false; private tris: [number, number]; private order: { d: number; k: number }[] = []; private drawn: { p: Person; x: number; y: number; z: number; h: number; d: number; hold: number }[] = []; private pool: Crowd['drawn'] = [];

  constructor(readonly max: number, quality: Quality, private style: StyleProfile) {
    const s = shared(); users++; this.cap = Math.ceil(max * 1.12) + 4; this.slots = new Float32Array(max * 6); [this.limit, this.radius] = LIMITS[quality]; this.limit = Math.min(this.limit, this.cap); this.object.name = 'crowd';
    const make = (g: THREE.BufferGeometry, n: number, name: string) => {
      const o = new THREE.InstancedBufferGeometry(); o.setIndex(g.index); for (const k of Object.keys(g.attributes)) o.setAttribute(k, g.attributes[k]); for (const k of [...MOVING, ...STATIC]) o.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage));
      const m = new THREE.InstancedMesh(o, s.material, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.customDepthMaterial = s.depth; m.name = name; this.object.add(m); return m;
    };
    this.near = make(s.near, this.limit, 'crowd-near'); this.far = make(s.far, this.cap, 'crowd-far'); if (quality === 'low') this.far.castShadow = false; this.tris = [crowdTriangles(s.near, 1), crowdTriangles(s.far, 1)];
    // without update(): the camera of the last rendered frame picks the detail
    const seen = (_r: unknown, _s: unknown, c: THREE.Camera) => { if (!this.camSet) this.cam.setFromMatrixPosition(c.matrixWorld); }; this.near.onBeforeRender = seen; this.far.onBeforeRender = seen;
    const body = this.near.geometry, cuts = s.near.userData.cuts as number[];
    // the far ones come sorted by distance: only those that reach the shadow map are drawn into it
    this.far.onBeforeShadow = () => { this.far.count = within(this.away, this.stats.far, shadowReach(this.cam)); }; this.far.onAfterShadow = () => { this.far.count = this.stats.far; };
    this.near.onBeforeShadow = () => { let n = 0; while (n < this.stats.near && this.drawn[n].d < shadowReach(this.cam) ** 2) n++; this.near.count = n; body.setDrawRange(cuts[1], cuts[2] - cuts[1]); }; this.near.onAfterShadow = () => { this.near.count = this.stats.near; body.setDrawRange(0, cuts[1]); }; body.setDrawRange(0, cuts[1]);
  }
  /** Optional, before commit(): where the camera is. */
  update(camera: THREE.Vector3 | THREE.Camera) { this.camSet = true; if (camera instanceof THREE.Vector3) this.cam.copy(camera); else this.cam.setFromMatrixPosition(camera.matrixWorld); }
  /** `phase` 0..1 identifies the person for as long as he or she exists; feet follow the distance walked between commits */
  set(i: number, x: number, y: number, z: number, heading: number, speed: number, phase: number) {
    if (i < 0 || i >= this.max) return; const a = this.slots, o = i * 6; a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = heading; a[o + 4] = speed; a[o + 5] = phase; if (i >= this.count) this.count = i + 1;
  }
  private person(key: number, x: number, z: number, speed: number): Person {
    let k = key; for (;;) {
      const p = this.people.get(k); if (!p) break; if (p.seen !== this.frame) { if (Math.hypot(p.x - x, p.z - z) > 6) { p.x = x; p.z = z; p.amp = speed > 0.05 ? 1 : 0; } return p; } k += 1.0007; // two people with the same number
    }
    const seed = hash2(Math.floor(k * 1e6), 77), p: Person = { look: makeLook(k, this.style), x, z, walked: seed * 1.4, amp: speed > 0.05 ? 1 : 0, seen: -1, seed, pose: new Float32Array(POSE) }; this.people.set(k, p); return p;
  }
  private put(p: Person, x: number, y: number, z: number, h: number, hold: number) {
    const n = this.drawn.length, e = this.pool[n] ?? (this.pool[n] = { p, x: 0, y: 0, z: 0, h: 0, d: 0, hold: 0 }); e.p = p; e.x = x; e.y = y; e.z = z; e.h = h; e.hold = hold; e.d = (x - this.cam.x) ** 2 + (y - this.cam.y) ** 2 + (z - this.cam.z) ** 2; this.drawn.push(e);
  }
  commit() {
    const now = G.gEnv[0], dt = this.time < 0 || now < this.time ? 0 : Math.min(now - this.time, 0.5); this.time = now; this.frame++; this.drawn.length = 0; const n = Math.min(this.count, this.max), a = this.slots;
    for (let i = 0; i < n && this.drawn.length < this.cap; i++) {
      const o = i * 6, x = a[o], y = a[o + 1], z = a[o + 2], h = a[o + 3], v = a[o + 4], p = this.person(a[o + 5], x, z, v); p.seen = this.frame; this.pose(p, x, z, v, dt, now, p.look.child ? 1 : 0); this.put(p, x, y, z, h, 0);
      if (p.look.child && this.drawn.length < this.cap) { const c = Math.cos(h), s = Math.sin(h), cx = x + c * 0.44 + s * 0.06, cz = z + s * 0.44 - c * 0.06, q = this.person(a[o + 5] + 5000, cx, cz, v); if (q.look !== p.look.child) q.look = p.look.child; q.seen = this.frame; this.pose(q, cx, cz, v, dt, now, -1); this.put(q, cx, y, cz, h, 0); }
    }
    // the nearest ones get the good body
    const R = this.radius * this.radius; this.drawn.sort((p, q) => p.d - q.d); let c = 0; while (c < this.drawn.length && c < this.limit && this.drawn[c].d < R) c++; const close = this.drawn.slice(0, c); let far = 0; close.forEach((e, i) => this.write(this.near, i, e)); for (const e of this.drawn.slice(c)) { this.away[far] = Math.sqrt(e.d); this.write(this.far, far++, e); }
    this.flush(this.near, close.length); this.flush(this.far, far); this.stats.near = close.length; this.stats.far = far; this.stats.triangles = close.length * this.tris[0] + far * this.tris[1];
    if (this.people.size > this.drawn.length * 1.5 + 40) for (const [k, p] of this.people) if (this.frame - p.seen > 120) this.people.delete(k);
  }
  private pose(p: Person, x: number, z: number, v: number, dt: number, t: number, hold: number) {
    const l = p.look, k = l.scale, moved = Math.hypot(x - p.x, z - p.z); p.x = x; p.z = z; p.amp += ((v > 0.08 ? smoothstep(0.05, 0.5, v) : 0) - p.amp) * damp(6, dt); if (p.amp < 0.002) p.amp = 0; else if (p.amp > 0.998) p.amp = 1;
    const u = Math.max(v, 0.35) / k, len = clamp((0.6 + 0.62 * u) * l.stride, 0.5, 1.75); if (moved < 3) p.walked += moved / k / len; // in double steps
    if (p.amp > 0) walkPose(tmpW, l, p.walked, clamp(u, 0.4, 2.2), len, hold); if (p.amp < 1) standPose(tmpS, l, p.seed, t, hold); const o = p.pose; for (let i = 0; i < POSE; i++) o[i] = p.amp === 1 ? tmpW[i] : p.amp === 0 ? tmpS[i] : lerp(tmpS[i], tmpW[i], p.amp);
  }
  private write(m: THREE.InstancedMesh, i: number, e: Crowd['drawn'][number]) {
    const M = m.instanceMatrix.array, o = i * 16, k = e.p.look.scale, c = Math.cos(e.h) * k, s = Math.sin(e.h) * k, g = m.geometry.attributes; M[o] = c; M[o + 1] = 0; M[o + 2] = s; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = k; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = -s; M[o + 9] = 0; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = e.x; M[o + 13] = e.y; M[o + 14] = e.z; M[o + 15] = 1;
    MOVING.forEach((n, j) => { const A = g[n].array, P = e.p.pose; for (let q = 0; q < 4; q++) A[i * 4 + q] = P[j * 4 + q]; }); STATIC.forEach((n, j) => { const A = g[n].array, P = e.p.look.fixed; for (let q = 0; q < 4; q++) A[i * 4 + q] = P[j * 4 + q]; });
  }
  private flush(m: THREE.InstancedMesh, n: number) {
    m.count = n; m.visible = n > 0; if (!n) return; const g = m.geometry.attributes; for (const k of [...MOVING, ...STATIC]) { const b = g[k] as THREE.InstancedBufferAttribute; b.clearUpdateRanges(); b.addUpdateRange(0, n * 4); b.needsUpdate = true; } m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true;
  }
  dispose() {
    this.object.removeFromParent(); const last = --users === 0;
    // the body buffers are shared with other crowds: only the last one may free them
    for (const m of [this.near, this.far]) { const g = m.geometry; if (!last) { g.setIndex(null); for (const k of ['position', 'normal', 'aPart']) g.deleteAttribute(k); } g.dispose(); m.dispose(); }
    if (last) { material?.dispose(); depth?.dispose(); nearGeo = farGeo = null; material = depth = null; }
  }
}
