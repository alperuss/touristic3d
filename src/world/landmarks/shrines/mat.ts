/**
 * One material for every place of worship and every hero landmark. The kind of surface is a vertex attribute, so a whole
 * building is one draw call, and a whole block of distant ones too.
 *   uv        metres along the surface (u horizontal, v up), so courses and tiles have their true size
 *   color     linear base colour
 *   aH (u16x2) height above the ground and total height, centimetres
 *   aM (u8x4) x = kind, y = floodlight 0..1, z = free parameter / random, w = occlusion
 */
import * as THREE from 'three';
import { extend } from '../../../core/env';

export const enum K {
  Plaster, Ashlar, Brick, Rubble, Pantile, Slate, Lead, Copper, Gold, Clapboard, Timber, Glass, Stained, Dark, Glazed, Marble,
  Lattice, Door, Paving, Shingle, Carved, Ablaq, Mud, Sebka, Rock, Iron, GTile, Scale, Mosaic, Rafters, Bands, Weathered,
}

const PARS = /* glsl */`
flat varying vec4 vM; varying vec2 vS; varying vec3 vH; /* height above the ground, height of the building, up component of the normal */
float sH = 0.0, sR = 0.85, sMet = 0.0; vec3 sGlow = vec3( 0.0 );
float sh1( float n ){ return fract( sin( n * 12.9898 + 4.1 ) * 4375.545 ); }
float sh2( vec2 p ){ vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
float sn( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( sh2( i ), sh2( i + vec2( 1, 0 ) ), f.x ), mix( sh2( i + vec2( 0, 1 ) ), sh2( i + vec2( 1, 1 ) ), f.x ), f.y ); }
/* running bond: returns joint mask (1 in the joint); id of the stone in cell */
float bond( vec2 p, float ch, float bl, float jw, float px, out vec2 cell ){
  float r = floor( p.y / ch ), l = bl * ( 0.8 + 0.5 * sh1( r ) ), x = p.x / l + sh1( r + 7.0 ) * 3.0; cell = vec2( floor( x ), r );
  vec2 f = vec2( fract( x ) * l, fract( p.y / ch ) * ch ); float d = min( min( f.x, l - f.x ), min( f.y, ch - f.y ) );
  float w = max( jw, px * 0.7 ); return ( 1.0 - smoothstep( w * 0.45, w, d ) ) * min( 1.0, jw / w * 1.2 );
}
void surface( inout vec3 c ){
  vec2 p = vS, fw = fwidth( p ); float px = max( fw.x, fw.y ), night = gEnv.y; int k = int( vM.x * 255.0 + 0.5 ); vec2 id; float j, f;
  float big = sn( p * 0.35 + 3.0 ), streak = sn( vec2( p.x * 2.1, p.y * 0.16 ) );
  float wear = 0.9 + 0.13 * big + 0.07 * streak * ( 1.0 - smoothstep( 0.3, 1.2, px ) );
  if( k == ${K.Plaster} ){ c *= mix( 1.0, wear, 0.75 ); sH = sn( p * 9.0 ) * 0.004; sR = 0.92; }
  else if( k == ${K.Ashlar} || k == ${K.Weathered} || k == ${K.Ablaq} ){
    f = 1.0 - smoothstep( 0.08, 0.3, px ); j = bond( p, 0.42, 0.78, 0.014, px, id ); float t = sh2( id );
    if( k == ${K.Ablaq} && mod( id.y, 2.0 ) > 0.5 ) c = mix( c, vM.z < 0.5 ? vec3( 0.36, 0.12, 0.065 ) : vec3( 0.075, 0.075, 0.085 ), 0.82 );
    c *= wear * ( 1.0 + ( t - 0.5 ) * 0.13 * f ); c = mix( c, c * vec3( 1.06, 0.97, 0.86 ), step( 0.72, sh2( id + 9.0 ) ) * f * 0.38 );
    if( k == ${K.Weathered} ){ float s = smoothstep( 0.45, 0.85, sn( p * vec2( 0.9, 0.5 ) ) * 0.6 + sn( p * 2.7 ) * 0.4 ); c *= mix( 1.0, 0.62, s ); c *= 1.0 - 0.45 * f * smoothstep( 0.80, 0.92, sn( p * 5.0 ) ); sH += -0.03 * smoothstep( 0.75, 0.95, sn( p * 5.0 ) ); }
    c *= 1.0 - 0.42 * j * f; sH += - 0.012 * j + sn( p * 14.0 ) * 0.0025; sR = 0.88; }
  else if( k == ${K.Brick} ){
    f = 1.0 - smoothstep( 0.02, 0.09, px ); j = bond( p, 0.075, 0.23, 0.011, px, id ); c *= wear * ( 1.0 + ( sh2( id ) - 0.5 ) * 0.42 * f );
    c = mix( c, vec3( 0.52, 0.47, 0.4 ), mix( 0.24, 0.05 + j * 0.72, f ) ); sH = -0.006 * j; sR = 0.9; }
  else if( k == ${K.Rubble} ){
    // coursed rubble: beds stay level, only the edges of the stones are uneven
    vec2 q = p + ( vec2( sn( p * 5.0 ), sn( p * vec2( 3.4, 5.0 ) + 17.0 ) ) - 0.5 ) * vec2( 0.09, 0.055 ) + ( vec2( sn( p * 17.0 ), sn( p * 17.0 + 5.0 ) ) - 0.5 ) * 0.022; f = 1.0 - smoothstep( 0.05, 0.22, px ); j = bond( q, 0.25, 0.4, 0.026, px, id );
    float t = sh2( id ), gr = sn( p * 23.0 ); c *= wear * ( 1.0 + ( t - 0.5 ) * 0.34 * f ) * ( 0.94 + 0.12 * gr * f ); c = mix( c, c * vec3( 1.05, 0.95, 0.83 ), step( 0.66, sh2( id + 5.0 ) ) * f * 0.5 );
    c = mix( c, c * 0.8 + 0.035, j * f * 0.8 ); sH = -0.016 * j + gr * 0.005 + sn( p * 8.0 ) * 0.005; sR = 0.95; }
  else if( k == ${K.Pantile} || k == ${K.GTile} ){
    float w = k == ${K.GTile} ? 0.27 : 0.21, rh = k == ${K.GTile} ? 0.3 : 0.33; vec2 q = vec2( p.x / w, p.y / rh ); id = floor( q ); vec2 g = fract( q ); f = 1.0 - smoothstep( 0.05, 0.16, px );
    float wave = abs( g.x - 0.5 ) * 2.0, ro = 1.0 - wave * wave; sH = ( ro * 0.045 + ( 1.0 - g.y ) * 0.018 ) * f;
    c *= mix( 0.86, ( 0.55 + 0.55 * ro ) * ( 0.72 + 0.28 * smoothstep( 0.0, 0.16, g.y ) ), f ) * ( 1.0 + ( sh2( id ) - 0.5 ) * ( k == ${K.GTile} ? 0.14 : 0.4 ) * f ) * ( 0.84 + 0.2 * big + 0.14 * sn( p * vec2( 3.1, 0.7 ) ) );
    if( k == ${K.Pantile} ) c = mix( c, vec3( 0.30, 0.235, 0.18 ) * ( 0.8 + 0.5 * big ), 0.16 + 0.34 * smoothstep( 0.42, 0.85, sn( p * vec2( 1.3, 0.55 ) + 9.0 ) ) );
    sR = k == ${K.GTile} ? 0.32 : 0.88; }
  else if( k == ${K.Slate} || k == ${K.Shingle} || k == ${K.Scale} ){
    vec2 s = k == ${K.Slate} ? vec2( 0.24, 0.17 ) : k == ${K.Shingle} ? vec2( 0.14, 0.24 ) : vec2( 0.2, 0.2 ), q = p / s; q.x += 0.5 * mod( floor( q.y ), 2.0 ); id = floor( q ); vec2 g = fract( q ); f = 1.0 - smoothstep( 0.04, 0.16, px );
    float e = min( g.x, 1.0 - g.x ) * s.x, lap = smoothstep( 0.0, 0.14, g.y ); if( k != ${K.Slate} ) lap = smoothstep( 0.0, 0.16, g.y - ( abs( g.x - 0.5 ) * abs( g.x - 0.5 ) * 1.1 ) );
    c *= ( 1.0 + ( sh2( id ) - 0.5 ) * 0.36 * f ) * mix( 0.9, ( 0.6 + 0.4 * lap ) * ( 0.7 + 0.3 * smoothstep( 0.0, max( 0.008, px ), e ) ), f ) * ( 0.88 + 0.24 * big ); sH = ( 1.0 - g.y ) * 0.02 * f;
    sR = k == ${K.Slate} ? 0.74 : k == ${K.Scale} ? 0.3 : 0.9; }
  else if( k == ${K.Lead} || k == ${K.Copper} ){
    f = 1.0 - smoothstep( 0.06, 0.4, px ); float x = p.x / 0.66, g = abs( fract( x ) - 0.5 ) * 0.66, w = max( 0.028, px * 0.8 ); float seam = ( 1.0 - smoothstep( w * 0.5, w, g ) ) * min( 1.0, 0.036 / w );
    float ly = p.y / 1.5 + sh1( floor( x + 0.5 ) ) , lap = 1.0 - smoothstep( 0.0, max( 0.02, px ), fract( ly ) * 1.5 ); id = vec2( floor( x + 0.5 ), floor( ly ) );
    c *= ( 0.86 + 0.26 * big ) * ( 1.0 + ( sh2( id ) - 0.5 ) * 0.16 * f ) * ( 0.94 + 0.12 * streak );
    if( k == ${K.Copper} ) c = mix( c, c * vec3( 0.55, 0.5, 0.42 ), smoothstep( 0.62, 0.95, streak ) * 0.6 );
    c *= 1.0 - f * ( 0.22 * lap ) + f * 0.10 * seam; sH = seam * 0.035 * f - lap * 0.006 * f; sR = 0.52 + 0.14 * big; sMet = k == ${K.Lead} ? 0.1 : 0.06; }
  else if( k == ${K.Gold} ){ c *= 0.92 + 0.16 * sn( p * 3.0 ); sR = 0.27; sMet = 0.92; }
  else if( k == ${K.Clapboard} ){ float g = fract( p.y / 0.15 ); f = 1.0 - smoothstep( 0.02, 0.09, px ); c *= mix( 1.0, wear, 0.4 ) * mix( 0.94, 0.62 + 0.38 * smoothstep( 0.0, 0.2, 1.0 - g ) , f ); sH = ( 1.0 - g ) * 0.018 * f; sR = 0.7; }
  else if( k == ${K.Timber} ){ float g = sn( vec2( p.x * 26.0, p.y * 1.3 ) ) * 0.5 + sn( vec2( p.x * 1.3, p.y * 26.0 ) ) * 0.5; c *= 0.84 + 0.32 * g * ( 1.0 - smoothstep( 0.02, 0.1, px ) ) + 0.1 * big; sH = g * 0.002; sR = 0.72; }
  else if( k == ${K.Glass} ){
    f = 1.0 - smoothstep( 0.05, 0.25, px ); vec2 g = abs( fract( p / vec2( 0.3, 0.42 ) ) - 0.5 ); float w = max( 0.03, px / 0.35 ); j = 1.0 - ( 1.0 - smoothstep( 0.5 - w, 0.5 - w * 0.4, g.x ) ) * ( 1.0 - smoothstep( 0.5 - w, 0.5 - w * 0.4, g.y ) );
    vec3 day = vec3( 0.035, 0.045, 0.055 ) * ( 0.7 + 0.6 * sh2( floor( p / vec2( 0.3, 0.42 ) ) ) * f + 0.3 * big ); c = mix( day, vec3( 0.09, 0.085, 0.08 ), j * f * 0.8 );
    sGlow = vec3( 1.0, 0.62, 0.26 ) * ( 0.3 + 0.9 * step( 0.3, vM.z ) ) * ( 1.0 - 0.8 * j * f ) * ( 0.6 + 0.5 * sn( p * 1.4 ) ); sR = 0.16; }
  else if( k == ${K.Stained} ){
    f = 1.0 - smoothstep( 0.05, 0.2, px ); vec2 q = p / 0.19; q.x += 0.5 * mod( floor( q.y ), 2.0 ); id = floor( q ); vec2 g = abs( fract( q ) - 0.5 ); j = smoothstep( 0.36, 0.47, max( g.x, g.y ) ); float t = sh2( id + floor( vM.z * 255.0 ) );
    vec3 h = t < 0.42 ? vec3( 0.06, 0.13, 0.55 ) : t < 0.62 ? vec3( 0.62, 0.06, 0.05 ) : t < 0.8 ? vec3( 0.85, 0.52, 0.1 ) : t < 0.9 ? vec3( 0.08, 0.4, 0.2 ) : vec3( 0.8, 0.78, 0.65 ); h = mix( vec3( 0.3, 0.22, 0.3 ), h, f );
    c = mix( h * 0.10 + 0.012, vec3( 0.015 ), j * f ); sGlow = h * 1.35 * ( 1.0 - j * f ); sR = 0.22; }
  else if( k == ${K.Dark} ){ c *= 0.8 + 0.3 * big; sGlow = c * vec3( 7.0, 4.2, 1.9 ); sR = 0.9; }
  else if( k == ${K.Glazed} && vM.z < 0.25 ){ /* plain glazed brick: domes and drums */
    f = 1.0 - smoothstep( 0.04, 0.16, px ); id = floor( vec2( p.x / 0.24 + 0.5 * mod( floor( p.y / 0.12 ), 2.0 ), p.y / 0.12 ) ); float t = sh2( id ); c *= 0.84 + 0.2 * big + 0.12 * streak + ( t - 0.5 ) * 0.4 * f; c = mix( c, c * vec3( 0.45, 0.6, 1.1 ), step( 0.86, t ) * f * 0.6 );
    float dz = abs( fract( p.x / 1.7 + 0.5 * abs( fract( p.y / 1.7 ) - 0.5 ) * 2.0 ) - 0.5 ); c = mix( c, c * vec3( 0.42, 0.55, 0.95 ), smoothstep( 0.055 + px, 0.03, dz ) * 0.55 ); sR = 0.24; sH = - 0.004 * step( 0.9, fract( p.y / 0.12 ) ) * f; }
  else if( k == ${K.Glazed} ){
    f = 1.0 - smoothstep( 0.08, 0.35, px ); vec2 q = fract( p / 0.9 ) - 0.5, a = abs( q ); float star = min( max( a.x, a.y ), ( a.x + a.y ) * 0.7071 ), l = abs( star - 0.27 ), l2 = abs( star - 0.15 ), w = max( 0.022, px );
    vec3 wht = vec3( 0.78, 0.74, 0.62 ), dk = c * vec3( 0.22, 0.34, 0.62 ) + vec3( 0.0, 0.004, 0.05 ); vec3 t = star < 0.27 ? ( star < 0.15 ? mix( wht, vec3( 0.62, 0.36, 0.1 ), 0.35 ) : dk ) : c; t = mix( t, wht, ( 1.0 - smoothstep( w * 0.5, w, min( l, l2 ) ) ) * 0.85 );
    vec2 e = abs( fract( p / 0.3 ) - 0.5 ); c = mix( mix( c, dk, 0.42 ) * 1.05 + wht * 0.07, t, f ) * ( 1.0 - 0.16 * f * smoothstep( 0.46, 0.5, max( e.x, e.y ) ) ) * ( 0.92 + 0.14 * sh2( floor( p / 0.3 ) ) ); sR = 0.26; }
  else if( k == ${K.Marble} ){
    f = 1.0 - smoothstep( 0.08, 0.3, px ); j = bond( p, 0.62, 1.25, 0.008, px, id ); float v = abs( sn( p * 1.7 + 2.0 * sn( p * 0.9 ) ) - 0.5 ); c *= ( 0.94 + 0.08 * big ) * ( 1.0 + ( sh2( id ) - 0.5 ) * 0.09 * f ) * ( 1.0 - 0.13 * ( 1.0 - smoothstep( 0.0, 0.05, v ) ) * f ) * ( 1.0 - 0.3 * j * f ); sH = -0.004 * j; sR = 0.42; }
  else if( k == ${K.Lattice} ){
    f = 1.0 - smoothstep( 0.05, 0.2, px ); vec2 q = p / 0.24; q.x += 0.5 * mod( floor( q.y ), 2.0 ); float d = length( fract( q ) - 0.5 ), h = 1.0 - smoothstep( 0.36 - px * 2.0, 0.4 + px * 2.0, d ); h = mix( 0.42, h, f );
    c = mix( c * 0.85, vec3( 0.03, 0.045, 0.055 ), h ); sH = -h * 0.03 * f; sGlow = vec3( 1.0, 0.6, 0.24 ) * h * 1.1; sR = 0.6; }
  else if( k == ${K.Door} ){
    f = 1.0 - smoothstep( 0.03, 0.15, px ); vec2 s = vec2( 0.42, 0.62 ), g = abs( fract( p / s ) - 0.5 ) * s, d = s * 0.5 - g; float e = min( d.x, d.y ), pn = smoothstep( 0.05, 0.075, e ); c *= ( 0.8 + 0.25 * sn( vec2( p.x * 24.0, p.y * 1.5 ) ) ) * mix( 0.9, 0.78 + 0.22 * pn, f ); c *= 1.0 - 0.5 * f * ( smoothstep( 0.05, 0.058, e ) - smoothstep( 0.066, 0.08, e ) ); sH = smoothstep( 0.05, 0.1, e ) * 0.012 * f; sR = 0.55; }
  else if( k == ${K.Paving} ){ f = 1.0 - smoothstep( 0.1, 0.5, px ); j = bond( p, 0.8, 1.1, 0.012, px, id ); c *= wear * ( 1.0 + ( sh2( id ) - 0.5 ) * 0.16 * f ) * ( 1.0 - 0.35 * j * f ); sH = -0.006 * j; sR = 0.86; }
  else if( k == ${K.Carved} ){
    f = 1.0 - smoothstep( 0.05, 0.3, px ); vec2 q = p / vec2( 0.52, 0.46 ); float row = floor( q.y ); q.x += 0.5 * mod( row, 2.0 ); vec2 g = fract( q ) - 0.5; float r = length( g * vec2( 1.0, 1.15 ) ), a = atan( g.y, g.x );
    float pet = smoothstep( 0.46, 0.40, r ) * ( 0.65 + 0.35 * cos( a * 6.0 ) ) * smoothstep( 0.08, 0.16, r ) + smoothstep( 0.13, 0.08, r ), band = smoothstep( 0.42, 0.5, abs( g.y ) ); float h = max( pet, band );
    c *= wear * mix( 0.84, 0.58 + 0.5 * h, f ); sH = h * 0.04 * f; sR = 0.86; }
  else if( k == ${K.Mud} ){ c *= 0.86 + 0.26 * big + 0.1 * ( sn( p * 4.0 ) - 0.5 ); sH = ( sn( p * 1.6 ) + 0.4 * sn( p * 6.0 ) ) * 0.03; sR = 0.97; }
  else if( k == ${K.Sebka} ){
    f = 1.0 - smoothstep( 0.08, 0.4, px ); vec2 q = p / vec2( 0.95, 1.35 ); q.x += 0.5 * mod( floor( q.y * 2.0 ), 2.0 ) * 0.0; vec2 d = vec2( q.x + q.y, q.x - q.y ); vec2 w = abs( fract( d + 0.06 * sin( d.yx * 12.566 ) ) - 0.5 ); float l = smoothstep( 0.33, 0.40, max( w.x, w.y ) );
    c *= wear * mix( 0.8, mix( 0.56, 1.06, l ), f ); sH = l * 0.07 * f; sR = 0.86; }
  else if( k == ${K.Rock} ){ float n = sn( p * 0.8 ) * 0.6 + sn( p * 2.6 ) * 0.3 + sn( p * 8.0 ) * 0.1; c *= 0.6 + 0.75 * n; sH = n * 0.22; sR = 0.95; }
  else if( k == ${K.Iron} ){ c *= 0.92 + 0.14 * big; sR = 0.55; sMet = 0.1; }
  else if( k == ${K.Mosaic} ){ f = 1.0 - smoothstep( 0.03, 0.14, px ); id = floor( p / 0.11 ); float t = sh2( id ); c = mix( c, t < 0.2 ? vec3( 0.7, 0.42, 0.09 ) : t < 0.34 ? vec3( 0.05, 0.24, 0.2 ) : t < 0.44 ? vec3( 0.42, 0.05, 0.04 ) : c, 0.75 * f + 0.12 ); c *= 1.0 + ( sh2( id + 5.0 ) - 0.5 ) * 0.5 * f; sR = 0.2 + 0.3 * t; sMet = 0.25; sH = sh2( id + 3.0 ) * 0.012 * f; }
  else if( k == ${K.Rafters} ){ f = 1.0 - smoothstep( 0.05, 0.2, px ); float g = abs( fract( p.x / 0.34 ) - 0.5 ) * 2.0, r = smoothstep( 0.42, 0.52, g ); c *= mix( 0.6, mix( 0.32, 1.0, r ), f ); sH = r * 0.09 * f; sR = 0.8; }
  else if( k == ${K.Bands} ){ f = 1.0 - smoothstep( 0.05, 0.3, px ); float g = fract( p.y / 0.4 ), h = sin( g * 3.14159 ); c *= wear * mix( 0.8, 0.52 + 0.56 * h, f ); sH = h * 0.08 * f; sR = 0.88; }
  c *= vM.w * ( 0.68 + 0.32 * smoothstep( -0.1, 1.5, vH.x ) );
  /* warm floodlight from below; metals have no diffuse colour, so they get it as glow as well */
  vec3 warm = vec3( 1.0, 0.70, 0.40 ); float hh = vH.x / max( vH.y, 1.0 );
  float pool = 0.62 + 0.55 * sn( vec2( p.x * 0.23, 1.7 ) ), fl = vM.y * ( exp( - hh * 6.0 ) * pool * 1.0 + 0.13 + 0.34 * smoothstep( 0.25, 0.95, hh ) ) * ( 1.0 - 0.62 * max( vH.z, 0.0 ) ) * ( 1.0 + 0.35 * max( - vH.z, 0.0 ) );
  sGlow = sGlow * night + c * warm * night * fl * 0.8;
}
vec3 bumped( vec3 n, float h, float fd ){
  vec3 q = - vViewPosition, sx = dFdx( q ), sy = dFdy( q ), r1 = cross( sy, n ), r2 = cross( n, sx ); float det = dot( sx, r1 ) * fd;
  vec3 g = sign( det ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ); return normalize( abs( det ) * n - clamp( g, - 1.6 * abs( det ), 1.6 * abs( det ) ) );
}`;

let shared: THREE.MeshStandardMaterial | null = null;
export function shrineMaterial(): THREE.MeshStandardMaterial {
  if (shared) return shared;
  shared = extend(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, name: 'shrine' }), {
    key: 'shrine', vertexPars: `attribute vec4 aM; attribute vec2 aH; flat varying vec4 vM; varying vec2 vS; varying vec3 vH;`, vertex: `vM = aM; vS = uv; vH = vec3( aH * 655.35, objectNormal.y );`,
    fragmentPars: PARS, color: `surface( diffuseColor.rgb );`, rough: `roughnessFactor = sR; metalnessFactor = sMet;`,
    normalFrag: `normal = bumped( normal, sH, faceDirection );`, emissive: `totalEmissiveRadiance += sGlow;`,
  });
  return shared;
}
