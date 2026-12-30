/** The one ground material, its decal companion and the far (baked) version. Patterns live in world space and are filtered analytically. */
import * as THREE from 'three';
import { extend } from '../../core/env';
import { Mat } from '../../contracts';
import { palette, Sx, type GroundLook } from './look';
import { noiseTex } from './noise';

const lin = (hex: number) => new THREE.Color(hex);
export function lookUniforms(l: GroundLook) {
  const P = palette(l), col = Array.from({ length: Sx.Ballast2 + 1 }, (_, i) => lin(P[i] ?? 0x888888)), kp = l.kerbPaint ?? [l.kerb, l.kerb];
  return { uNoise: { value: noiseTex() }, uPal: { value: col }, uPave: { value: new THREE.Vector4(l.paving, l.slab[0], l.slab[1], l.kerbPaint ? 1 : 0) }, uSett: { value: l.setts }, uKerbA: { value: lin(kp[0]) }, uKerbB: { value: lin(kp[1]) }, uDry: { value: l.dry }, uDash: { value: new THREE.Vector3(l.dash[0], l.dash[1], l.markW) }, uTact: { value: lin(l.tactile ?? 0xcccccc) } };
}
export type LookUniforms = ReturnType<typeof lookUniforms>;

/** moves a surface towards the eye by a depth-proportional amount: decals win at every distance and with any depth buffer */
export function lean<T extends THREE.Material>(m: T, when = 'true'): T {
  const f = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { f.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>\n if ( ${when} ) { float vd = -mvPosition.z; mvPosition.xyz *= 1.0 - min( 0.0006 + vd * 1.5e-6, 0.004 ); gl_Position = projectionMatrix * mvPosition; }`); };
  return m;
}

export const GLSL_PATTERN = /* glsl */`
uniform sampler2D uNoise; uniform vec3 uPal[ ${Sx.Ballast2 + 1} ]; uniform vec4 uPave; uniform int uSett; uniform vec3 uKerbA; uniform vec3 uKerbB; uniform float uDry; uniform vec3 uDash; uniform vec3 uTact;
float h12( vec2 p ){ vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); }
vec2 h22( vec2 p ){ vec3 q = fract( vec3( p.xyx ) * vec3( 0.1031, 0.1030, 0.0973 ) ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.xx + q.yz ) * q.zy ); }
// box-filtered pulse train of period 1: 1 inside [0,w] ; f = pixel footprint in periods
float pulse( float x, float w, float f ){ f = max( f, 1e-4 ); float a = x + 0.5 * f, b = x - 0.5 * f; return clamp( ( floor( a ) * w + min( fract( a ), w ) - floor( b ) * w - min( fract( b ), w ) ) / f, 0.0, 1.0 ); }
// joint of width w (m) centred on multiples of period p
float joint( float x, float p, float w, float f ){ return pulse( x / p + 0.5 * w / p, w / p, f / p ); }
float band( float d, float w, float f ){ return clamp( ( w - abs( d ) ) / f + 0.5, 0.0, 1.0 ) * min( 1.0, 2.0 * w / f + 0.02 ); }
vec2 rot( vec2 p, vec2 cs ){ return vec2( p.x * cs.x + p.y * cs.y, -p.x * cs.y + p.y * cs.x ); }
struct Srf { vec3 c; float r; float h; };
`;

const FRAG = /* glsl */`
flat varying vec4 vI; flat varying vec2 vR; varying vec2 vT;
Srf ground( vec2 w, float f, float dist ){
  int m = int( vI.x + 0.5 ); Srf s; s.c = uPal[ m ]; s.r = 0.93; s.h = 0.0;
  vec2 q = rot( w, vR );
  vec4 n0 = texture2D( uNoise, w / 131.0 ), n1 = texture2D( uNoise, w.yx / 17.3 ), n2 = texture2D( uNoise, q / 3.1 );
  float big = n0.r - 0.5, mid = n1.r - 0.5, sml = n2.r - 0.5; float seed = vI.y / 255.0;
  float near = 1.0 - smoothstep( 0.004, 0.02, f );
  if ( m == ${Mat.Asphalt} ) {
    vec4 g = texture2D( uNoise, w / 1.37 ), g2 = texture2D( uNoise, w.yx / 0.53 );
    float grain = g.g - 0.5, age = smoothstep( -0.25, 0.3, big + mid * 0.5 );
    s.c *= mix( 0.9, 1.13, age ) * ( 1.0 + 0.1 * sml );
    s.c = mix( s.c, s.c * vec3( 1.05, 1.02, 0.97 ), mid + 0.5 );
    s.c *= 1.0 + 0.34 * grain + 0.3 * ( g2.g - 0.5 );
    s.c += vec3( 0.07, 0.068, 0.062 ) * smoothstep( 0.8, 0.97, g2.g ) * near;                                  // light aggregate
    // repaired patches, cut square to the street
    vec2 cs = vec2( 9.0, 6.5 ), id = floor( q / cs ), r2 = h22( id ), sz = vec2( 0.7 + r2.x * 2.6, 0.5 + r2.y * 1.5 ), c0 = ( fract( q / cs ) - 0.5 ) * cs - ( h22( id + 7.7 ) - 0.5 ) * ( cs - sz * 2.0 );
    float on = step( h12( id + 3.1 ), 0.2 ); vec2 pd = abs( c0 ) - sz; float pe = max( pd.x, pd.y );
    float inside = on * clamp( 0.5 - pe / max( f, 0.004 ), 0.0, 1.0 ), rim = on * band( pe, 0.028, f );
    s.c *= mix( 1.0, 0.78 + 0.26 * r2.x, inside ); s.c *= 1.0 - 0.45 * rim;
    // cracks where the surface is old
    float cr = texture2D( uNoise, w / 33.0 + n2.rg * 0.012 ).a, cm = smoothstep( 0.05, 0.32, mid + big * 0.7 );
    float ck = clamp( ( 0.0045 - cr * 3.3 * 0.5 ) / max( f, 0.004 ) + 0.5, 0.0, 1.0 ) * cm * clamp( 0.012 / f, 0.0, 1.0 ); s.c *= 1.0 - 0.6 * ck;
    s.h = grain * 0.0035 + ( g2.g - 0.5 ) * 0.0022 - ck * 0.006 - rim * 0.003; s.r = 0.9 - 0.1 * inside - rim * 0.25;
  } else if ( m == ${Mat.Sidewalk} ) {
    int pv = int( uPave.x + 0.5 ); vec2 sl = uPave.yz; vec4 g = texture2D( uNoise, w / 0.83 ); float grain = g.g - 0.5; float j = 0.0; vec2 id = vec2( 0.0 ); float vary = 0.1, jd = 0.42;
    if ( pv == 0 ) { id = floor( q / sl ); j = max( joint( q.x, sl.x, 0.012, f ), joint( q.y, sl.y, 0.012, f ) ); float ex = joint( q.y, sl.y * 6.0, 0.03, f ); j = max( j, ex ); vary = 0.09; jd = 0.4; s.r = 0.88; }
    else if ( pv == 1 ) { float row = floor( q.y / sl.y ); float o = q.x + 0.5 * sl.x * mod( row, 2.0 ); id = vec2( floor( o / sl.x ), row ); j = max( joint( o, sl.x, 0.009, f ), joint( q.y, sl.y, 0.009, f ) ); vary = 0.13; }
    else if ( pv == 2 ) { float row = floor( q.y / sl.y ), k = h12( vec2( row, 3.0 ) ), o = q.x + k * 3.0, L = sl.x * ( 0.75 + 0.7 * h12( vec2( row, 9.0 ) ) ); id = vec2( floor( o / L ), row ); j = max( joint( o, L, 0.008, f ), joint( q.y, sl.y, 0.008, f ) ); vary = 0.16; s.c *= 1.0 + 0.16 * ( texture2D( uNoise, w / 0.31 ).g - 0.5 ); s.r = 0.8; }
    else if ( pv == 3 ) { vec2 u = q + ( n2.rg - 0.5 ) * 0.05; float row = floor( u.y / sl.y ); float o = u.x + 0.5 * sl.x * mod( row, 2.0 ) + 0.02 * h12( vec2( row ) ); id = vec2( floor( o / sl.x ), row ); j = max( joint( o, sl.x, 0.008, f ), joint( u.y, sl.y, 0.008, f ) ); vary = 0.2; jd = 0.45; s.r = 0.72; }
    else if ( pv == 4 ) { s.c *= 1.0 + 0.3 * grain + 0.1 * sml; float pj = joint( q.x, 5.2, 0.014, f ); j = pj * 0.6; vary = 0.0; }
    else if ( pv == 5 ) { vec2 u = q; u.x += 0.012 * ( abs( fract( u.y / 0.05 ) - 0.5 ) - 0.25 ) * 2.0; float col = floor( u.x / sl.x ); float o = u.y + 0.5 * sl.y * mod( col, 2.0 ); id = vec2( col, floor( o / sl.y ) ); j = max( joint( u.x, sl.x, 0.007, f ), joint( o, sl.y, 0.007, f ) ); vary = 0.16; float rowc = step( 0.72, h12( vec2( floor( q.x / 1.8 ), 4.0 ) ) ); s.c = mix( s.c, s.c * vec3( 1.02, 0.84, 0.74 ), rowc * 0.55 ); }
    else if ( pv == 6 ) { vec2 u = q / 0.1; vec2 c = floor( u ); float k = mod( c.x + c.y, 4.0 ); vec2 a = k < 1.5 ? vec2( c.x - k, c.y ) : vec2( c.x, c.y - ( k - 2.0 ) ); vec2 l = u - a, z = k < 1.5 ? vec2( 2.0, 1.0 ) : vec2( 1.0, 2.0 ); vec2 e = min( l, z - l ); j = clamp( 0.5 - ( min( e.x, e.y ) * 0.1 - 0.005 ) / f, 0.0, 1.0 ) * clamp( 0.03 / f, 0.0, 1.0 ); id = a; vary = 0.22; s.c *= vec3( 1.02, 0.72, 0.6 ); }
    else { id = floor( q / sl ); j = max( joint( q.x, sl.x, 0.008, f ), joint( q.y, sl.y, 0.008, f ) ); vary = 0.12; vec2 t = floor( q / ( sl * 6.0 ) ); s.c *= 1.0 + 0.07 * ( h12( t ) - 0.5 ); }
    float px = min( sl.x, sl.y ), keep = 1.0 - smoothstep( px * 0.35, px * 1.1, f ); float rnd = h12( id );
    s.c *= 1.0 + vary * ( rnd - 0.5 ) * 2.0 * keep; s.c = mix( s.c, s.c * vec3( 1.04, 1.0, 0.94 ), ( h12( id + 5.0 ) - 0.3 ) * keep * 0.8 );
    s.c *= 1.0 + 0.16 * grain + 0.14 * sml + 0.12 * mid; s.c *= 1.0 - jd * j;
    float stain = smoothstep( 0.72, 0.95, texture2D( uNoise, w / 5.7 ).r ); s.c *= 1.0 - 0.13 * stain;
    float gum = smoothstep( 0.86, 0.9, texture2D( uNoise, w / 2.9 ).g ) * near; s.c *= 1.0 - 0.1 * gum;
    s.h = -0.004 * j + grain * 0.0012 + 0.0016 * ( rnd - 0.5 ) * keep; s.r += 0.05 * j;
  } else if ( m == ${Mat.Cobble} ) {
    float j, rnd, keep, dome; vec4 g = texture2D( uNoise, w / 0.61 );
    if ( uSett == 0 ) { float W = 1.4, S = 0.105, R = W * 0.78, cx = floor( q.x / W ), lx = q.x - ( cx + 0.5 ) * W, y = q.y + sqrt( max( R * R - lx * lx, 0.01 ) ), row = floor( y / S ), a = asin( clamp( lx / R, -1.0, 1.0 ) ) * R + S * 0.5 * mod( row, 2.0 ) + S * 0.3 * h12( vec2( row, cx ) );
      j = max( joint( y, S, 0.014, f ), joint( a, S * 1.02, 0.014, f ) ); rnd = h12( vec2( floor( a / S ) + cx * 57.0, row ) ); keep = 1.0 - smoothstep( S * 0.3, S, f ); vec2 e = abs( fract( vec2( y / S, a / ( S * 1.02 ) ) ) - 0.5 ) * 2.0; dome = 1.0 - pow( e.x, 4.0 ) * 0.7 - pow( e.y, 4.0 ) * 0.7; }
    else if ( uSett == 1 ) { vec2 u = q + ( n2.gr - 0.5 ) * 0.03; float S = 0.115, L = 0.19, row = floor( u.y / S ), o = u.x + L * ( 0.5 * mod( row, 2.0 ) + 0.35 * h12( vec2( row, 1.0 ) ) ); j = max( joint( u.y, S, 0.014, f ), joint( o, L, 0.014, f ) ); rnd = h12( vec2( floor( o / L ), row ) ); keep = 1.0 - smoothstep( S * 0.3, S, f ); vec2 e = abs( fract( vec2( u.y / S, o / L ) ) - 0.5 ) * 2.0; dome = 1.0 - pow( e.x, 4.0 ) * 0.7 - pow( e.y, 4.0 ) * 0.7; }
    else { vec2 u = rot( q, vec2( 0.7071 ) ) + ( n2.gr - 0.5 ) * 0.02; float S = 0.12; vec2 id = floor( u / S ); j = max( joint( u.x, S, 0.013, f ), joint( u.y, S, 0.013, f ) ); rnd = h12( id ); keep = 1.0 - smoothstep( S * 0.3, S, f ); vec2 e = abs( fract( u / S ) - 0.5 ) * 2.0; dome = 1.0 - pow( e.x, 4.0 ) * 0.7 - pow( e.y, 4.0 ) * 0.7; }
    s.c *= 1.0 + ( rnd - 0.5 ) * 0.44 * keep; s.c = mix( s.c, s.c * vec3( 1.1, 1.0, 0.88 ), h12( vec2( rnd * 91.0, 2.0 ) ) * keep * 0.6 );
    s.c *= 1.0 + 0.16 * ( g.g - 0.5 ) + 0.2 * mid + 0.12 * big; s.c *= mix( 1.0, 0.5, j ); s.c *= 1.05;
    s.h = 0.0075 * dome * keep + ( g.g - 0.5 ) * 0.001; s.r = mix( 0.78, 0.98, j ) ;
  } else if ( m == ${Mat.Plaza} || m == ${Mat.Quay} ) {
    vec2 sl = m == ${Mat.Plaza} ? vec2( 0.9, 0.6 ) : vec2( 1.3, 0.8 ); float row = floor( q.y / sl.y ), o = q.x + sl.x * ( 0.5 * mod( row, 2.0 ) ); vec2 id = vec2( floor( o / sl.x ), row ); float j = max( joint( o, sl.x, 0.009, f ), joint( q.y, sl.y, 0.009, f ) );
    float bandy = m == ${Mat.Plaza} ? max( joint( q.x, 9.0, 0.6, f ), joint( q.y, 9.0, 0.6, f ) ) : 0.0; float keep = 1.0 - smoothstep( 0.25, 0.9, f ), rnd = h12( id ); vec4 g = texture2D( uNoise, w / 0.71 );
    s.c *= 1.0 + 0.17 * ( rnd - 0.5 ) * keep * ( 1.0 - bandy ); s.c = mix( s.c, s.c * vec3( 1.06, 1.0, 0.9 ), ( h12( id + 9.0 ) - 0.4 ) * keep ); s.c *= mix( vec3( 1.0 ), vec3( 0.76, 0.75, 0.76 ), bandy );
    s.c *= 1.0 + 0.13 * ( g.g - 0.5 ) + 0.12 * sml + 0.12 * mid + 0.08 * big; s.c *= 1.0 - 0.42 * j; s.h = -0.004 * j + 0.0014 * ( rnd - 0.5 ) * keep; s.r = 0.8 + 0.12 * j + 0.1 * sml;
  } else if ( m == ${Mat.Base} ) {
    vec2 sl = vec2( 2.4, 2.4 ); vec2 id = floor( q / sl ); float j = max( joint( q.x, sl.x, 0.012, f ), joint( q.y, sl.y, 0.012, f ) ); vec4 g = texture2D( uNoise, w / 1.13 ); float keep = 1.0 - smoothstep( 0.6, 2.4, f );
    s.c *= 1.0 + 0.1 * ( h12( id ) - 0.5 ) * keep + 0.16 * ( g.g - 0.5 ) + 0.2 * mid + 0.16 * big + 0.12 * sml; s.c *= 1.0 - 0.3 * j;
    float dirt = smoothstep( 0.05, 0.5, mid + sml * 0.5 + big * 0.3 ); s.c = mix( s.c, uPal[ ${Mat.Dirt} ] * ( 1.0 + 0.3 * ( g.g - 0.5 ) ), dirt * 0.3 );
    float weed = ( 0.3 + 0.7 * max( joint( q.x, sl.x, 0.16, f ), joint( q.y, sl.y, 0.16, f ) ) ) /* mostly along the joints, no camouflage */ * smoothstep( 0.62, 0.84, texture2D( uNoise, w / 6.1 ).r + 0.25 * ( g.g - 0.5 ) ) * ( 1.0 - uDry * 0.7 ); s.c = mix( s.c, uPal[ ${Mat.Grass} ] * 0.9, weed * 0.55 ); s.h = -0.003 * j + ( g.g - 0.5 ) * 0.003 * ( 1.0 + 3.0 * weed );
  } else if ( m == ${Mat.Grass} || m == ${Mat.Cemetery} || m == ${Mat.Pitch} ) {
    vec2 a = w * vec2( 1.0, 0.35 ) / 0.42, b = w.yx * vec2( 1.0, 0.4 ) / 0.47; vec4 g = texture2D( uNoise, a ), g2 = texture2D( uNoise, b ), g3 = texture2D( uNoise, w / 1.9 ); float blade = ( g.g + g2.g ) * 0.5 - 0.5, clump = g3.r - 0.5;
    float wear = smoothstep( 0.16, 0.4, mid + big * 0.8 + clump * 0.35 - 0.06 + uDry * 0.12 );
    s.c *= 1.0 + 0.24 * big + 0.26 * mid + 0.3 * clump + 0.1 * sml; s.c = mix( s.c, s.c * vec3( 1.32, 1.12, 0.72 ), clamp( 0.45 + mid * 1.6 + clump * 0.7, 0.0, 1.0 ) * 0.42 );
    s.c *= 1.0 + 1.15 * blade; s.c += vec3( 0.05, 0.062, 0.018 ) * smoothstep( 0.68, 0.95, g.g ) * near; s.h = blade * 0.028 + clump * 0.02; s.r = 0.96;
    if ( m == ${Mat.Grass} ) s.c = mix( s.c, uPal[ ${Mat.Dirt} ] * ( 0.95 + 0.5 * blade ), wear * 0.6 );
    else if ( m == ${Mat.Cemetery} ) { float gv = smoothstep( 0.0, 0.2, mid ); s.c = mix( s.c, vec3( 0.42, 0.39, 0.33 ) * ( 1.0 + 0.8 * blade ), gv * 0.6 ); }
    else if ( vI.z > 58.0 || vI.z < 14.0 ) { s.c *= 1.0 + 0.13 * ( pulse( q.x / 11.0, 0.5, f / 11.0 ) - 0.5 ) * 2.0; s.c = mix( s.c, uPal[ ${Mat.Dirt} ], wear * 0.25 ); }
    else { float k = seed * 4.0; vec3 hc = k < 1.0 ? vec3( 0.075, 0.17, 0.27 ) : k < 2.0 ? vec3( 0.1, 0.22, 0.13 ) : k < 3.0 ? vec3( 0.36, 0.15, 0.08 ) : vec3( 0.16, 0.165, 0.17 ); float gr = texture2D( uNoise, w / 0.9 ).g - 0.5; s.c = hc * ( 1.0 + 0.2 * gr + 0.18 * mid + 0.12 * sml ); s.h = gr * 0.001; s.r = 0.82; }
  } else if ( m == ${Mat.Wood} ) {
    vec4 g = texture2D( uNoise, w / 1.6 ), g2 = texture2D( uNoise, w.yx / 0.9 ); float leaf = 1.0 - g.b; vec2 lid = floor( w / 0.025 ); float lr = texture2D( uNoise, w / 4.7 ).g;
    vec3 litter = mix( vec3( 0.13, 0.085, 0.045 ), vec3( 0.29, 0.19, 0.085 ), lr ) * ( 0.62 + 0.75 * leaf ); float moss = smoothstep( -0.12, 0.2, mid + sml * 0.6 );
    s.c = mix( litter, s.c * ( 0.8 + 0.9 * ( g2.g - 0.5 ) + 0.4 * sml ), 0.35 + 0.5 * moss ); s.c *= 1.0 + 0.3 * big; s.h = leaf * 0.02 + ( g2.g - 0.5 ) * 0.012; s.r = 0.97;
  } else if ( m == ${Mat.Sand} ) {
    vec4 g = texture2D( uNoise, w / 0.57 ); float wv = dot( w, vec2( 0.8, 0.6 ) ) / 0.16 + mid * 26.0 + sml * 5.0, kf = 1.0 - smoothstep( 0.03, 0.12, f ); float rp = sin( wv * 6.2832 ) * kf * smoothstep( -0.3, 0.2, sml + big );
    s.c *= 1.0 + 0.07 * rp + 0.14 * ( g.g - 0.5 ) + 0.14 * mid + 0.1 * big; float wet = 1.0 - smoothstep( 0.05, 0.75, vT.y + 0.22 * sml + 0.12 * mid ); s.c *= mix( vec3( 1.0 ), vec3( 0.5, 0.47, 0.44 ), wet ); s.r = mix( 0.95, 0.42, wet ); s.h = rp * 0.006 * ( 1.0 - wet ) + ( n2.g - 0.5 ) * 0.012 * ( 1.0 - wet ) + ( g.g - 0.5 ) * 0.001;
  } else if ( m == ${Mat.TramBed} ) {
    vec4 g = texture2D( uNoise, w / 1.1 ); float j = max( joint( q.x, 2.0, 0.012, f ), joint( q.y, 2.0, 0.012, f ) ); s.c *= 1.0 + 0.2 * ( g.g - 0.5 ) + 0.18 * mid + 0.1 * sml; s.c *= 1.0 - 0.35 * j; s.h = -0.003 * j + ( g.g - 0.5 ) * 0.002;
  } else if ( m == ${Mat.Ballast} || m == ${Sx.Ballast2} ) {
    vec4 g = texture2D( uNoise, w / 3.2 ), g2 = texture2D( uNoise, w.yx / 1.9 ); float st = 1.0 - g.b; float k = 1.0 - smoothstep( 0.03, 0.09, f ); s.c *= 0.94 + ( st - 0.5 ) * 0.9 * k + 0.5 * ( texture2D( uNoise, w / 6.4 ).g - 0.5 ); s.c = mix( s.c, s.c * vec3( 1.12, 0.94, 0.78 ), clamp( 0.5 + mid * 2.0, 0.0, 1.0 ) ); s.c *= 1.0 + 0.3 * ( g2.g - 0.5 ); s.h = st * 0.045 * k; s.r = 0.95;
  } else if ( m == ${Mat.Playground} ) {
    vec4 g = texture2D( uNoise, w / 0.7 ); float a = smoothstep( 0.46, 0.5, texture2D( uNoise, w / 41.0 + seed ).r ), b = smoothstep( 0.6, 0.63, texture2D( uNoise, w.yx / 33.0 + seed ).r ); s.c = mix( vec3( 0.46, 0.2, 0.12 ), vec3( 0.16, 0.3, 0.22 ), a ); s.c = mix( s.c, vec3( 0.6, 0.42, 0.18 ), b ); s.c *= 1.0 + 0.5 * ( g.g - 0.5 ) + 0.15 * mid; s.h = ( g.g - 0.5 ) * 0.003; s.r = 0.9;
  } else if ( m == ${Mat.Farmland} ) {
    float fr = q.y / 0.75 + sml * 0.25; float kf = 1.0 - smoothstep( 0.2, 0.7, f ); float rw = ( 0.5 + 0.5 * cos( fr * 6.2832 ) ); vec4 g = texture2D( uNoise, w / 0.9 ); vec3 crop = seed < 0.3 ? uPal[ ${Mat.Grass} ] * vec3( 0.95, 1.05, 0.7 ) : seed < 0.6 ? s.c * vec3( 1.25, 1.12, 0.8 ) : s.c; vec3 soil = uPal[ ${Mat.Dirt} ] * 0.8; float gw = seed > 0.85 ? 0.12 : 0.75;
    s.c = mix( soil, crop, mix( gw, smoothstep( 0.25, 0.65, rw ) * ( gw + 0.25 ), kf ) ); s.c *= 1.0 + 0.55 * ( g.g - 0.5 ) + 0.2 * mid + 0.15 * big; float tr = joint( q.y, 24.0, 0.45, f ) + joint( q.y + 1.8, 24.0, 0.45, f ); s.c = mix( s.c, soil * 1.1, tr * 0.7 ); s.h = ( rw * 0.09 + ( g.g - 0.5 ) * 0.03 ) * kf; s.r = 0.97;
  } else if ( m == ${Mat.Rock} ) {
    vec4 g = texture2D( uNoise, w / 7.0 ), g2 = texture2D( uNoise, w / 1.4 ); float rg = 1.0 - abs( g.r - 0.5 ) * 2.0; float cr = texture2D( uNoise, w / 22.0 + sml * 0.03 ).a; float ck = 1.0 - smoothstep( 0.02, 0.1, cr ); s.c *= 0.72 + 0.4 * rg + 0.4 * ( g2.r - 0.5 ) + 0.3 * mid; s.c *= 1.0 - 0.4 * ck; float li = smoothstep( 0.62, 0.7, g2.g ) * smoothstep( 0.0, 0.2, mid ); s.c = mix( s.c, vec3( 0.42, 0.42, 0.26 ), li * 0.35 ); s.h = rg * 0.16 + g2.r * 0.06 - ck * 0.05; s.r = 0.9;
  } else if ( m == ${Mat.Snow} ) { s.c *= 1.0 + 0.05 * mid + 0.04 * sml; s.h = sml * 0.03 + mid * 0.05; s.r = 0.75; }
  else if ( m == ${Mat.Dirt} ) { vec4 g = texture2D( uNoise, w / 1.3 ), g2 = texture2D( uNoise, w / 2.6 ); float pb = ( 1.0 - g2.b ) * smoothstep( 0.45, 0.8, g.g ); s.c *= 1.0 + 0.3 * ( g.g - 0.5 ) + 0.26 * mid + 0.2 * big + 0.24 * sml; s.c = mix( s.c, s.c * 1.35, pb * near ); s.h = ( g.g - 0.5 ) * 0.006 + pb * 0.012 + sml * 0.02; s.r = 0.96; float gr = smoothstep( 0.12, 0.34, big + mid * 0.8 ) * ( 1.0 - uDry ); s.c = mix( s.c, uPal[ ${Mat.Grass} ] * ( 1.0 + 0.8 * ( g.g - 0.5 ) ), gr * 0.6 ); }
  else if ( m == ${Sx.Kerb} ) {
    float u = vT.x, L = 1.0, id = floor( u / L ); vec4 g = texture2D( uNoise, vec2( u, vT.y ) / 0.37 ); float j; int part = int( vI.z + 0.5 );
    if ( part == 3 ) { L = 0.6; id = floor( u / L ) + 77.0; j = joint( u, L, 0.009, f ); s.c = mix( uPal[ ${Mat.Sidewalk} ], s.c, 0.55 ) * 0.94; } else j = joint( u, L, 0.011, f );
    float keep = 1.0 - smoothstep( 0.3, 1.0, f ); s.c *= 1.0 + 0.16 * ( h12( vec2( id, 1.0 ) ) - 0.5 ) * keep + 0.26 * ( g.g - 0.5 ) + 0.1 * mid;
    if ( uPave.w > 0.5 && part < 3 ) { float a = pulse( u / 2.0, 0.5, f / 2.0 ); vec3 pc = mix( uKerbB, uKerbA, a ); float worn = smoothstep( 0.6, 0.75, texture2D( uNoise, vec2( u, vT.y * 2.0 ) / 1.9 ).r + 0.35 * ( g.g - 0.5 ) ); s.c = mix( pc * ( 1.0 + 0.12 * ( g.g - 0.5 ) ), s.c, worn * 0.75 ); }
    if ( part == 0 ) s.c *= mix( 0.66, 1.0, smoothstep( -0.02, 0.09, vT.y ) ); if ( part == 1 ) s.c *= 1.1; s.c *= 1.0 - 0.5 * j; s.h = -0.004 * j + ( g.g - 0.5 ) * 0.001; s.r = 0.8;
  } else if ( m == ${Sx.Wall} ) {
    float u = vT.x, v = vT.y; vec4 g = texture2D( uNoise, vec2( u, v ) / 1.7 ), g2 = texture2D( uNoise, vec2( u, v * 0.4 ) / 9.0 ); int part = int( vI.y + 0.5 ); float keep = 1.0 - smoothstep( 0.15, 0.5, f );
    if ( part == 1 ) { float j = joint( u, 1.4, 0.01, f ); s.c *= 1.12 * ( 1.0 + 0.14 * ( h12( vec2( floor( u / 1.4 ), 2.0 ) ) - 0.5 ) * keep + 0.2 * ( g.g - 0.5 ) ); s.c *= 1.0 - 0.45 * j; s.h = -0.004 * j; s.r = 0.82; }
    else { float H = 0.38, row = floor( v / H ), L = 0.85, o = u + L * 0.5 * mod( row, 2.0 ) + 0.2 * h12( vec2( row, 5.0 ) ), j = max( joint( v, H, 0.016, f ), joint( o, L, 0.014, f ) ); vec2 id = vec2( floor( o / L ), row ); s.c *= 1.0 + 0.26 * ( h12( id ) - 0.5 ) * keep + 0.3 * ( g.g - 0.5 ) + 0.3 * ( g2.r - 0.5 ); s.c = mix( s.c, s.c * vec3( 1.1, 1.0, 0.86 ), h12( id + 3.0 ) * keep * 0.7 ); s.c *= 1.0 - 0.4 * j; s.h = -0.012 * j + 0.006 * ( h12( id + 1.0 ) - 0.5 ) * keep + ( g.g - 0.5 ) * 0.006;
      float damp = 1.0 - smoothstep( 0.25, 0.95, v + 0.35 * ( g2.r - 0.5 ) + 0.1 * ( g.g - 0.5 ) ); s.c *= mix( vec3( 1.0 ), vec3( 0.42, 0.45, 0.38 ), damp ); s.r = mix( 0.88, 0.5, damp ); float streak = smoothstep( 0.6, 0.85, texture2D( uNoise, vec2( u / 1.9, v / 40.0 ) ).g ); s.c *= 1.0 - 0.2 * streak; }
  } else if ( m == ${Sx.Bank} ) {
    vec4 g = texture2D( uNoise, w / 1.5 ), g2 = texture2D( uNoise, w / 21.0 ); float st = 1.0 - texture2D( uNoise, w / 24.0 ).b, low = 1.0 - smoothstep( 0.35, 1.3, vT.y + sml * 0.8 ); vec3 gr = uPal[ ${Mat.Grass} ] * ( 0.82 + 0.8 * ( g.g - 0.5 ) + 0.4 * mid ), rk = uPal[ ${Mat.Rock} ] * ( 0.45 + 0.85 * st ) * ( 1.0 + 0.3 * ( g.g - 0.5 ) ); s.c = mix( mix( gr, uPal[ ${Mat.Dirt} ] * 0.8, 0.25 + 0.3 * g2.r ), rk, low ); float wet = 1.0 - smoothstep( 0.0, 0.35, vT.y + 0.2 * sml ); s.c *= mix( 1.0, 0.5, wet ); s.r = mix( 0.95, 0.5, wet ); s.h = mix( ( g.g - 0.5 ) * 0.03, st * 0.18, low );
  } else if ( m == ${Sx.Skirt} ) { int a = int( vI.y + 0.5 ); vec4 g = texture2D( uNoise, vec2( vT.x, vT.y ) / 0.9 ); s.c = a == ${Mat.Sidewalk} || a == ${Mat.Plaza} || a == ${Mat.Quay} || a == ${Mat.Base} ? uPal[ ${Sx.Kerb} ] * 0.86 : a == ${Mat.Sand} ? uPal[ ${Mat.Sand} ] * 0.9 : mix( uPal[ ${Mat.Dirt} ], uPal[ ${Mat.Grass} ], 0.5 ) * 0.8; s.c *= 1.0 + 0.3 * ( g.g - 0.5 ); }
  else if ( m == ${Sx.Stair} ) { vec4 g = texture2D( uNoise, w / 0.8 ); s.c *= 1.0 + 0.2 * ( g.g - 0.5 ) + 0.2 * mid + vI.y * 0.0007 - vI.z * 0.0014; float ns = vI.w > 0.5 ? band( vT.y, 0.03, f ) : 0.0; s.c *= 1.0 + 0.16 * ns; float j = joint( vT.x, 1.3, 0.008, f ); s.c *= 1.0 - 0.35 * j; s.h = ( g.g - 0.5 ) * 0.001 - j * 0.003; s.r = 0.86; }
  else { s.c *= 0.55; }
  s.c = max( s.c, vec3( 0.004 ) ); return s;
}
// normal from a height field in metres, by screen derivatives
vec3 bumped( vec3 P, vec3 N, float h, float k ){ vec3 dx = dFdx( P ), dy = dFdy( P ), a = cross( dy, N ), b = cross( N, dx ); float d = dot( dx, a ); vec3 g = sign( d ) * ( dFdx( h ) * a + dFdy( h ) * b ) * k; return normalize( max( abs( d ), 1e-9 ) * N - g ); }
`;

export function groundMaterial(u: LookUniforms): THREE.MeshStandardMaterial {
  const m = extend(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
    key: 'ground', uniforms: u as unknown as Record<string, THREE.IUniform>,
    vertexPars: 'attribute vec4 aInfo; attribute vec2 aUv; flat varying vec4 vI; flat varying vec2 vR; varying vec2 vT;',
    vertex: `vI = aInfo; vT = aUv; vR = vec2( 1.0, 0.0 ); if ( aInfo.x < ${Mat.Count}.0 ) { vR = vec2( cos( aUv.x ), sin( aUv.x ) ); }`,
    fragmentPars: GLSL_PATTERN + FRAG,
    color: `float gD = length( vFogW - cameraPosition ); vec2 gFw = fwidth( vFogW.xz ); vec2 gFt = fwidth( vT ); float gF = max( vI.x >= ${Sx.Kerb}.0 && vI.x != ${Sx.Bank}.0 ? min( max( gFt.x, gFt.y ), 9.0 ) : 0.7 * ( gFw.x + gFw.y ) * 0.72, 1e-5 );
      Srf gS = ground( vFogW.xz, gF, gD ); diffuseColor.rgb = gS.c;`,
    rough: 'roughnessFactor = clamp( gS.r, 0.05, 1.0 );',
    normalFrag: 'normal = bumped( -vViewPosition, normal, gS.h, 1.0 - smoothstep( 60.0, 260.0, gD ) );',
  });
  return lean(m, `aInfo.x >= ${Sx.Kerb}.0 && aInfo.x < ${Sx.Skirt}.0`);
}

const DECAL = /* glsl */`
flat varying vec4 vI; varying vec2 vT;
`;
export function decalMaterial(u: LookUniforms): THREE.MeshStandardMaterial {
  const m = extend(new THREE.MeshStandardMaterial({ roughness: 0.72, metalness: 0, transparent: true, depthWrite: false }), {
    key: 'ground-decal', uniforms: u as unknown as Record<string, THREE.IUniform>,
    vertexPars: 'attribute vec4 aInfo; attribute vec2 aUv; flat varying vec4 vI; varying vec2 vT;', vertex: 'vI = aInfo; vT = aUv;', fragmentPars: GLSL_PATTERN + DECAL,
    color: /* glsl */`
      int k = int( vI.x + 0.5 ); vec2 fw = max( fwidth( vT ), 1e-4 ); vec2 w = vFogW.xz; vec4 g = texture2D( uNoise, w / 1.13 ), g1 = texture2D( uNoise, w / 7.9 );
      float al = 0.0; vec3 c = vec3( 0.72, 0.71, 0.67 ); float mw = uDash.z * 0.5;
      if ( k == 0 ) { float t = 1.0 - clamp( vT.y, 0.0, 1.0 ); c = vec3( 0.012, 0.011, 0.01 ); al = t * t * vI.y / 255.0 * ( 0.85 + 0.5 * ( g1.r - 0.5 ) ); }
      else if ( k == 13 ) { c = vec3( 0.02, 0.019, 0.018 ); float x = vT.y; al = exp( -x * x * 3.2 ) * ( vI.y / 255.0 ) * ( 0.6 + 0.8 * g1.r ); }
      else {
        if ( k == 1 ) { float P = uDash.x + uDash.y; float on = pulse( vT.x / P, uDash.x / P, fw.x / P ); al = on * band( vT.y, mw, fw.y ); }
        else if ( k == 2 || k == 12 ) al = band( vT.y, k == 12 ? 0.06 : mw, fw.y );
        else if ( k == 3 ) al = max( band( vT.y - mw * 1.9, mw, fw.y ), band( vT.y + mw * 1.9, mw, fw.y ) );
        else if ( k == 4 ) al = band( vT.y, 0.2, fw.y );
        else if ( k == 5 ) { float L = vI.z * 0.5, ex = min( vT.x, L - vT.x ); al = max( band( abs( vT.y ) - 1.27, 0.06, fw.y ), band( ex - 0.07, 0.07, fw.x ) ); float zz = abs( abs( fract( vT.x / 4.0 ) - 0.5 ) * 4.0 - 1.0 ) * 2.2 - 1.1; if ( vI.z < 254.0 ) al = max( al, 0.0 ); al = max( al, band( vT.y - zz, 0.085, max( fw.x, fw.y ) * 1.4 ) * step( 0.2, ex ) ); c = uDash.x == 3.05 ? c : vec3( 0.78, 0.53, 0.1 ); }
        else if ( k == 6 || k == 7 ) { float P = k == 7 ? 0.9 : 1.0, L = vI.z / 8.0; float n = max( 1.0, floor( L / P ) ), x = vT.x - ( L - n * P + P * 0.5 ) * 0.5; float in1 = clamp( x / fw.x + 0.5, 0.0, 1.0 ) * clamp( ( L - 0.25 - vT.x ) / fw.x + 0.5, 0.0, 1.0 ); al = pulse( x / P, 0.5, fw.x / P ) * in1; float e = vI.w / 40.0; if ( k == 7 ) { al *= band( vT.y, e - 0.22, fw.y ); al = max( al, band( abs( vT.y ) - ( e - 0.09 ), 0.085, fw.y ) ); } else al *= band( vT.y, e, fw.y ); }
        else if ( k == 8 ) { float e = vI.w / 40.0; al = band( abs( vT.y ) - ( e - 0.15 ), 0.15, fw.y ); }
        else if ( k == 9 ) { float e = vI.w / 40.0; al = band( abs( vT.y ) - ( e - 0.07 ), 0.07, fw.y ) * pulse( vT.x / 0.7, 0.714, fw.x / 0.7 ); }
        else if ( k == 10 ) { float e = vI.w / 40.0; al = band( abs( vT.y ) - ( e - 0.06 ), 0.055, fw.y ) * pulse( vT.x / 0.42, 0.26, fw.x / 0.42 ); }
        else if ( k == 11 ) { c = uTact; vec2 q = fract( vec2( vT.x, vT.y ) / 0.06 ) - 0.5; float d = length( q ), fd = max( fw.x, fw.y ) / 0.06; float dot1 = clamp( ( 0.24 - d ) / fd + 0.5, 0.0, 1.0 ); float kk = 1.0 - smoothstep( 0.3, 1.0, fd ); c *= mix( 0.96, 0.8 + 0.4 * dot1, kk ); float jj = max( joint( vT.x, 0.3, 0.006, fw.x ), joint( vT.y + 0.3, 0.3, 0.006, fw.y ) ); c *= ( 1.0 - 0.3 * jj ) * ( 1.0 + 0.2 * ( g.g - 0.5 ) ); al = 0.96; }
        if ( k != 11 ) {
          if ( vI.y > 0.5 ) c = vec3( 0.74, 0.47, 0.07 );
          // worn paint: chipped by the grain of the asphalt, more where the noise says so
          float wn = g1.r + 0.55 * ( g.g - 0.5 ) + 0.2 * ( texture2D( uNoise, w / 0.31 ).g - 0.5 ); al *= 1.0 - 0.8 * smoothstep( 0.6, 0.86, wn ); al *= 0.93; c *= 0.94 + 0.2 * ( g.g - 0.5 ) - 0.12 * ( g1.r - 0.5 );
        }
      }
      diffuseColor = vec4( c, clamp( al, 0.0, 1.0 ) );`,
    rough: 'if ( k == 0 || k == 13 ) roughnessFactor = 0.95;',
  });
  m.shadowSide = THREE.FrontSide; return lean(m);
}

/** One material per far cell (own baked map), one shared program. */
export function farMaterial(u: LookUniforms, map: THREE.Texture): THREE.MeshStandardMaterial {
  return extend(new THREE.MeshStandardMaterial({ roughness: 0.93, metalness: 0, map }), {
    key: 'ground-far', uniforms: u as unknown as Record<string, THREE.IUniform>,
    vertexPars: 'attribute vec4 aInfo; attribute vec2 aUv; flat varying float vM; varying vec2 vT;', vertex: 'vM = aInfo.x; vT = aUv; vMapUv = aUv;', fragmentPars: `${GLSL_PATTERN} flat varying float vM; varying vec2 vT;`,
    color: /* glsl */`
      if ( vM < 0.5 ) { if ( diffuseColor.a < 0.5 ) discard; } else diffuseColor.rgb = uPal[ int( vM + 0.5 ) ] * 0.8;
      diffuseColor.a = 1.0; { vec2 w = vFogW.xz; float big = texture2D( uNoise, w / 131.0 ).r - 0.5, mid = texture2D( uNoise, w.yx / 17.3 ).r - 0.5; float gr = clamp( ( diffuseColor.g - max( diffuseColor.r, diffuseColor.b ) ) * 9.0, 0.0, 1.0 ); diffuseColor.rgb *= 1.0 + mix( 0.14, 0.26, gr ) * mid + mix( 0.1, 0.24, gr ) * big; }`,
  });
}
