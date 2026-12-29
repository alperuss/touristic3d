/** GLSL of the facade and roof shader. Mirrors the integer layout formulas of facade.ts. */
import { AWNING, SHUTTER } from './facade';

const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const arr = (n: string, l: number[]) => `const vec3 ${n}[${l.length}] = vec3[](${l.map((c) => `vec3(${[c >> 16, (c >> 8) & 255, c & 255].map((v) => lin(v).toFixed(4)).join(',')})`).join(',')});`;

/** SHUT and AWN colour things inside rooms; what stands on the street uses the regional uniforms */
export const PALETTES = `${arr('SHUT', SHUTTER)}\n${arr('AWN', AWNING)}\nuniform vec3 uTrim[16]; uniform vec3 uShut[8]; uniform vec3 uDoor[8]; uniform vec3 uAwn[8]; uniform vec4 uKit;`;

export const NOISE = /* glsl */`
uint ih( uint a, uint b, uint c ){ uint h = a * 374761393u + b * 668265263u + c * 974634777u; h = ( h ^ ( h >> 13 ) ) * 1274126177u; h ^= h >> 16; h *= 1597334677u; return h ^ ( h >> 15 ); }
float hb( uint h, int k ){ return float( ( h >> uint( k * 8 ) ) & 255u ) / 255.0; }
float hf( vec2 p ){ ivec2 i = ivec2( p ); return float( ih( uint( i.x ), uint( i.y ), 7u ) & 65535u ) / 65535.0; }
float vnoise( vec2 p ){ vec2 i = floor( p ), f = p - i; f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hf( i ), hf( i + vec2( 1, 0 ) ), f.x ), mix( hf( i + vec2( 0, 1 ) ), hf( i + vec2( 1, 1 ) ), f.x ), f.y ); }
vec3 srgb( uint c ){ vec3 v = vec3( float( c & 255u ), float( ( c >> 8 ) & 255u ), float( ( c >> 16 ) & 255u ) ) / 255.0; return v * v * ( v * 0.305306 + 0.682171 ) + v * 0.012523; }
/** box filtered pulse train: share of [x-w/2, x+w/2] covered by [0,b] repeated every p */
float pint( float x, float p, float b ){ float k = floor( x / p ); return k * b + min( x - k * p, b ); }
float pulse( float x, float p, float b, float w ){ return clamp( ( pint( x + w * 0.5, p, b ) - pint( x - w * 0.5, p, b ) ) / w, 0.0, 1.0 ); }
float bcov( vec2 q, vec2 hs, vec2 w ){ vec2 c = clamp( ( hs - abs( q ) ) / w + 0.5, 0.0, 1.0 ); return c.x * c.y; }
float luma( vec3 c ){ return dot( c, vec3( 0.3, 0.59, 0.11 ) ); }
`;

export const SURFACES = /* glsl */`
struct Surf { vec3 alb; vec2 bump; vec3 n; float rough; float metal; vec3 emit; float sun; float ao; float env; };

void wallSurface( uint mat, vec2 p, vec2 fw, vec3 base, float age, float g, float H, vec2 grid, inout Surf s ){
  float f = max( fw.x, fw.y ), near = 1.0 - smoothstep( 0.006, 0.03, f );
  float big = vnoise( p * 0.31 + 3.0 ), mid = f < 0.6 ? vnoise( p * vec2( 1.7, 1.1 ) ) : 0.5;
  s.alb = base; s.bump = vec2( 0.0 ); s.rough = 0.92; s.metal = 0.0;
  if( mat == 0u || mat == 10u ){ // plaster, bare party wall
    float streak = f < 0.5 ? vnoise( vec2( p.x * 2.6, p.y * 0.16 + 9.0 ) ) : 0.5;
    if( mat == 10u ) s.alb = mix( base, vec3( luma( base ) ) * vec3( 1.02, 1.0, 0.95 ), 0.55 ) * 0.84;
    s.alb *= 0.955 + 0.1 * big - 0.05 * mid;
    float top = smoothstep( 2.6, 0.0, H - p.y );
    s.alb *= 1.0 - age * ( mat == 10u ? 0.34 : 0.2 ) * smoothstep( 0.45, 0.9, streak ) * ( 0.35 + 0.65 * top );
    if( near > 0.0 ){ vec2 q = p * 26.0; float a = vnoise( q ); s.bump = near * 0.05 * vec2( vnoise( q + vec2( 0.4, 0.0 ) ) - a, vnoise( q + vec2( 0.0, 0.4 ) ) - a ) * 2.5; s.alb *= 1.0 + near * 0.05 * ( a - 0.5 ); }
  } else if( mat == 1u ){ // brick, running bond
    const vec2 B = vec2( 0.235, 0.0763 ); float row = floor( p.y / B.y ), x = p.x + 0.5 * B.x * mod( row, 2.0 ), k = 1.0 - smoothstep( 0.02, 0.075, f );
    float joint = 1.0 - ( 1.0 - pulse( x, B.x, 0.011, max( fw.x, 0.002 ) ) ) * ( 1.0 - pulse( p.y, B.y, 0.011, max( fw.y, 0.002 ) ) );
    vec2 id = vec2( floor( x / B.x ), row ); float h = hf( id ), h2 = hf( id + 77.0 );
    vec3 br = base * mix( 1.0, 0.76 + 0.44 * h, k ) * mix( vec3( 1.0 ), h2 > 0.86 ? vec3( 0.7, 0.72, 0.8 ) : h2 < 0.16 ? vec3( 1.14, 1.02, 0.9 ) : vec3( 1.0 ), k );
    s.alb = mix( br, mix( base, vec3( 0.55, 0.52, 0.47 ), 0.72 ), joint * 0.62 ) * ( 0.92 + 0.14 * big );
    vec2 fr = vec2( mod( x, B.x ), mod( p.y, B.y ) ); s.bump = near * vec2( smoothstep( 0.022, 0.011, fr.x ) - smoothstep( B.x - 0.010, B.x, fr.x ), smoothstep( 0.022, 0.011, fr.y ) - smoothstep( B.y - 0.010, B.y, fr.y ) ) * -0.5 + near * ( h - 0.5 ) * 0.06; s.rough = 0.9;
  } else if( mat == 2u || mat == 8u ){ // ashlar, rubble
    float bh = mat == 2u ? 0.44 : 0.27, bl = mat == 2u ? 0.92 : 0.46; vec2 w = p; if( mat == 8u && f < 0.12 ) w += 0.05 * ( vec2( vnoise( p * 3.1 ), vnoise( p * 3.1 + 40.0 ) ) - 0.5 );
    float row = floor( w.y / bh ), x = w.x + bl * hf( vec2( row, 3.0 ) ), k = 1.0 - smoothstep( 0.1, 0.4, f ), jw = mat == 2u ? 0.012 : 0.028;
    float joint = 1.0 - ( 1.0 - pulse( x, bl, jw, max( fw.x, 0.003 ) ) ) * ( 1.0 - pulse( w.y, bh, jw, max( fw.y, 0.003 ) ) ); float h = hf( vec2( floor( x / bl ), row ) );
    s.alb = base * ( 1.0 + k * ( h - 0.5 ) * ( mat == 2u ? 0.16 : 0.42 ) ) * ( 0.93 + 0.13 * big - 0.04 * mid ) * ( 1.0 - 0.42 * joint * ( 1.0 - 0.4 * smoothstep( 0.02, 0.2, f ) ) );
    s.alb *= 1.0 - age * 0.16 * smoothstep( 0.5, 0.95, f < 0.5 ? vnoise( vec2( p.x * 1.9, p.y * 0.2 ) ) : 0.5 );
    vec2 fr = vec2( mod( x, bl ), mod( w.y, bh ) ); float bv = mat == 2u ? 0.02 : 0.05; s.bump = near * ( vec2( smoothstep( bv + jw, jw, fr.x ) - smoothstep( bl - bv, bl, fr.x ), smoothstep( bv + jw, jw, fr.y ) - smoothstep( bh - bv, bh, fr.y ) ) * -0.45 + ( mat == 8u ? 0.3 : 0.08 ) * ( vnoise( p * 14.0 ) - 0.5 ) ); s.rough = 0.88;
  } else if( mat == 3u ){ // concrete panels, joints on the window grid
    vec2 fr = vec2( mod( p.x + grid.x * 512.0, grid.x ), mod( p.y - grid.y + 512.0 * grid.y, grid.y ) ); float joint = max( pulse( fr.x + 0.01, grid.x, 0.018, max( fw.x, 0.003 ) ), pulse( fr.y + 0.01, grid.y, 0.018, max( fw.y, 0.003 ) ) );
    float pn = hf( floor( vec2( p.x / grid.x, ( p.y ) / grid.y ) + 300.0 ) );
    s.alb = base * ( 0.94 + 0.1 * big - 0.04 * mid + 0.05 * pn ) * ( 1.0 - 0.45 * joint ); s.alb *= 1.0 - age * 0.24 * smoothstep( 0.52, 0.95, f < 0.5 ? vnoise( vec2( p.x * 2.1, p.y * 0.14 + 4.0 ) ) : 0.5 );
    s.bump = near * 0.1 * vec2( vnoise( p * 11.0 ) - 0.5, vnoise( p * 11.0 + 9.0 ) - 0.5 ); s.rough = 0.85;
  } else if( mat == 5u ){ // weatherboard
    const float ph = 0.165; float row = floor( p.y / ph ), y = p.y / ph - row, k = 1.0 - smoothstep( 0.03, 0.12, f ); float h = hf( vec2( row, floor( ( p.x + hf( vec2( row, 5.0 ) ) * 3.6 ) / 3.6 ) ) );
    float grain = f < 0.03 ? vnoise( vec2( p.x * 3.0, p.y * 90.0 ) + row * 13.0 ) : 0.5;
    s.alb = base * ( 1.0 + k * ( ( h - 0.5 ) * 0.14 - 0.42 * smoothstep( 0.1, 0.0, y ) ) - 0.04 * ( 1.0 - k ) ) * ( 0.95 + 0.08 * big + 0.1 * ( grain - 0.5 ) ); s.bump = vec2( 0.0, k * -0.16 ); s.rough = 0.8;
  } else if( mat == 6u ){ // glazed tile cladding
    const vec2 B = vec2( 0.1, 0.05 ); float joint = 1.0 - ( 1.0 - pulse( p.x, B.x, 0.006, max( fw.x, 0.0015 ) ) ) * ( 1.0 - pulse( p.y, B.y, 0.006, max( fw.y, 0.0015 ) ) ), k = 1.0 - smoothstep( 0.015, 0.06, f ), h = hf( floor( p / B ) + 500.0 );
    s.alb = mix( base * ( 1.0 + k * ( h - 0.5 ) * 0.2 ), base * 0.62, joint * 0.8 ) * ( 0.95 + 0.08 * big ); s.bump = near * ( h - 0.5 ) * vec2( 0.03, 0.05 ); s.rough = 0.42;
  } else if( mat == 7u ){ // profiled sheet metal
    float k = 1.0 - smoothstep( 0.05, 0.16, f ), a = p.x * 6.2831 / 0.25; s.bump = vec2( clamp( sin( a ) * 2.2, -1.0, 1.0 ) * 0.4 * k, 0.0 ); s.alb = base * ( 0.96 + 0.06 * big ) * ( 1.0 - 0.1 * k * smoothstep( 0.2, 1.0, cos( a ) ) ); s.rough = 0.5; s.metal = 0.25;
  } else if( mat == 4u ){ s.alb = base * 0.55; s.rough = 0.3; s.metal = 0.3; }
  else { s.alb = base * ( 0.97 + 0.06 * big ); s.rough = 0.8; }
  // splash zone and grime at the foot of the wall
  float foot = p.y - g; s.alb *= 1.0 - ( 0.08 + 0.16 * age ) * exp( -max( foot, 0.0 ) * 2.6 ) * ( 0.6 + 0.8 * mid );
}

void roofSurface( uint mat, vec2 p, vec2 fw, vec3 base, float age, inout Surf s ){
  float f = max( fw.x, fw.y ), near = 1.0 - smoothstep( 0.01, 0.06, f ), big = vnoise( p * 0.23 + 11.0 ), mid = f < 0.8 ? vnoise( p * 1.3 + 5.0 ) : 0.5;
  s.alb = base; s.bump = vec2( 0.0 ); s.rough = 0.88; s.metal = 0.0;
  if( mat == 16u || mat == 25u ){ // clay pantiles / glazed kawara
    base = mix( base, vec3( luma( base ) ), 0.16 ) * 0.94;
    float tw = mat == 16u ? 0.22 : 0.27, th = mat == 16u ? 0.34 : 0.26; float row = floor( p.y / th ), y = p.y / th - row, x = p.x / tw; vec2 id = vec2( floor( x ), row ); float h = hf( id ), kx = 1.0 - smoothstep( 0.05, 0.16, fw.x ), ky = 1.0 - smoothstep( 0.08, 0.26, fw.y ), k = min( kx, ky );
    float a = fract( x ) * 6.2831; s.bump = vec2( -cos( a ) * 0.62 * kx, ky * ( -0.12 - 0.5 * smoothstep( 0.12, 0.0, y ) ) );
    float valley = smoothstep( -0.2, -1.0, sin( a ) );
    s.alb = base * ( 1.0 + k * ( h - 0.5 ) * 0.42 ) * ( 1.0 - 0.45 * kx * valley - 0.16 * ( 1.0 - kx ) ) * ( 1.0 - 0.5 * ky * smoothstep( 0.1, 0.0, y ) - 0.06 * ( 1.0 - ky ) );
    s.alb = mix( s.alb, s.alb * vec3( 0.62, 0.66, 0.52 ), age * 0.6 * smoothstep( 0.55, 0.85, big * 0.6 + mid * 0.4 ) ); s.alb *= 0.92 + 0.16 * mid; if( mat == 25u ) s.rough = 0.48;
  } else if( mat == 17u || mat == 23u ){ // slate, asphalt shingle
    float tw = mat == 17u ? 0.26 : 0.33, th = mat == 17u ? 0.19 : 0.145; float row = floor( p.y / th ), y = p.y / th - row, x = p.x / tw + 0.5 * mod( row, 2.0 ) + 0.12 * hf( vec2( row, 1.0 ) ); float h = hf( vec2( floor( x ), row ) ), k = 1.0 - smoothstep( 0.06, 0.2, f );
    s.alb = base * ( 1.0 + k * ( h - 0.5 ) * 0.4 ) * ( 1.0 - k * 0.4 * max( smoothstep( 0.09, 0.0, y ), smoothstep( 0.05, 0.0, fract( x ) ) ) ) * ( 0.9 + 0.16 * mid + 0.06 * big ); s.bump = vec2( ( h - 0.5 ) * 0.1, -0.1 ) * k; s.rough = mat == 17u ? 0.58 : 0.95;
  } else if( mat == 18u ){ // standing seam zinc, lead
    const float sw = 0.52; float x = fract( p.x / sw ) * sw, k = 1.0 - smoothstep( 0.03, 0.16, fw.x ), id = floor( p.x / sw ), cross_ = pulse( p.y + 1.7 * hf( vec2( id, 2.0 ) ), 2.4, 0.02, max( fw.y, 0.004 ) );
    float seam = pulse( p.x, sw, 0.03, max( fw.x, 0.004 ) ); s.bump.x = k * ( smoothstep( 0.03, 0.0, abs( x - 0.03 ) ) - smoothstep( 0.03, 0.0, x ) ) * 0.8; s.alb = base * ( 0.9 + 0.12 * hf( vec2( id, 9.0 ) ) + 0.14 * ( mid - 0.5 ) ) * ( 1.0 - 0.25 * max( seam, cross_ ) ); s.rough = 0.46; s.metal = 0.32;
  } else if( mat == 19u ){ // bitumen or membrane in strips
    float seam = pulse( p.x, 1.05, 0.05, max( fw.x, 0.01 ) ), h = hf( vec2( floor( p.x / 1.05 ), floor( ( p.y + 7.0 * hf( vec2( floor( p.x / 1.05 ), 4.0 ) ) ) / 8.0 ) ) ); s.alb = base * ( 0.9 + 0.12 * h + 0.2 * ( big - 0.5 ) - 0.1 * smoothstep( 0.6, 0.8, mid ) ) * ( 1.0 - 0.18 * seam ); s.rough = 0.86 - 0.2 * smoothstep( 0.6, 0.75, big );
  } else if( mat == 20u ){ // paved roof terrace
    const float tw = 0.33; float j = 1.0 - ( 1.0 - pulse( p.x, tw, 0.012, max( fw.x, 0.003 ) ) ) * ( 1.0 - pulse( p.y, tw, 0.012, max( fw.y, 0.003 ) ) ), k = 1.0 - smoothstep( 0.08, 0.25, f ); s.alb = base * ( 1.0 + k * 0.14 * ( hf( floor( p / tw ) + 900.0 ) - 0.5 ) ) * ( 1.0 - 0.3 * j ) * ( 0.88 + 0.2 * big ) * ( 0.94 + 0.12 * mid ); s.rough = 0.8;
  } else if( mat == 21u ){ s.alb = base * ( 0.86 + 0.2 * big ) * ( 1.0 + near * 0.5 * ( vnoise( p * 24.0 ) - 0.5 ) ); s.bump = near * 0.5 * vec2( vnoise( p * 24.0 ) - 0.5, vnoise( p * 24.0 + 8.0 ) - 0.5 ); s.rough = 1.0; }
  else if( mat == 22u ){ float j = max( pulse( p.x, 3.4, 0.03, max( fw.x, 0.01 ) ), pulse( p.y, 3.4, 0.03, max( fw.y, 0.01 ) ) ); s.alb = base * ( 0.8 + 0.3 * big ) * ( 0.9 + 0.2 * mid ) * ( 1.0 - 0.2 * j ); s.rough = 0.92; }
  else if( mat == 24u ){ // corrugated iron with rust
    float k = 1.0 - smoothstep( 0.02, 0.06, fw.x ), a = p.x * 6.2831 / 0.076; s.bump.x = cos( a ) * 0.5 * k; float sheet = hf( vec2( floor( p.x / 0.85 ), floor( p.y / 2.3 ) ) ); s.alb = mix( base * ( 0.8 + 0.4 * sheet ), vec3( 0.19, 0.085, 0.04 ), 0.75 * smoothstep( 0.5, 0.8, mid * 0.5 + big * 0.3 + sheet * 0.3 ) ); s.rough = 0.6; s.metal = 0.2;
  } else if( mat == 26u ){ s.alb = mix( vec3( 0.09, 0.15, 0.045 ), vec3( 0.2, 0.22, 0.08 ), mid ) * ( 0.75 + 0.5 * vnoise( p * 5.0 ) ); s.rough = 1.0; }
}
`;

/** everything behind the wall plane: windows, shops, doors */
export const OPENINGS = /* glsl */`
struct Open { vec2 c; vec2 hs; float D; int kind; uint h; vec2 lo; vec2 hi; float dep; float arch; };
float ambientLevel(){ return luma( gHorizon ) * ( 1.0 - gEnv.y * 0.85 ); }

vec3 lamp( uint h ){ float r = hb( h, 1 ); return r < 0.62 ? vec3( 1.0, 0.66, 0.34 ) : r < 0.85 ? vec3( 1.0, 0.82, 0.58 ) : vec3( 0.72, 0.86, 1.0 ); }

/** what one sees through the pane: a box shaped room, lit by daylight from the window or by its lamps */
vec3 room( vec2 q, vec3 v, Open o, float lit, float day ){
  vec3 r = vec3( v.xy, max( -v.z, 0.03 ) ); r.xy += vec2( equal( r.xy, vec2( 0.0 ) ) ) * 1e-4;
  vec2 tw = ( mix( o.lo, o.hi, step( 0.0, r.xy ) ) - q ) / r.xy; float tz = o.dep / r.z, t = min( min( tw.x, tw.y ), tz ); vec3 p = vec3( q, 0.0 ) + r * t; vec2 sz = o.hi - o.lo;
  bool shop = o.kind == 3; vec3 wall = mix( vec3( 0.72, 0.64, 0.52 ), vec3( 0.55, 0.62, 0.64 ), hb( o.h, 2 ) ), c; float y = ( p.y - o.lo.y ) / sz.y;
  if( t == tz ){ c = wall; vec2 k = vec2( ( p.x - o.lo.x ) / sz.x, y );
    if( shop ){ float sh = abs( fract( k.y * 5.0 ) - 0.06 ); vec2 id = floor( vec2( p.x * 5.0, k.y * 5.0 ) ); float g = hf( id + float( o.h & 63u ) ); c = k.y > 0.08 && k.y < 0.82 ? mix( vec3( 0.2, 0.14, 0.09 ), mix( AWN[ int( g * 7.99 ) ], vec3( 0.5, 0.45, 0.38 ), 0.55 ) + 0.06, step( 0.06, sh ) * step( 0.18, fract( p.x * 5.0 ) ) * step( fract( k.y * 5.0 ), 0.45 + 0.45 * g ) ) : c; }
    else { vec2 pc = abs( k - vec2( 0.3 + 0.4 * hb( o.h, 3 ), 0.58 ) ); if( pc.x < 0.13 && pc.y < 0.12 ) c = pc.x < 0.115 && pc.y < 0.1 ? SHUT[ int( o.h >> 7 & 7u ) ] : vec3( 0.05 ); if( k.y < 0.3 && abs( k.x - 0.62 ) < 0.24 ) c = SHUT[ int( o.h >> 11 & 7u ) ] * 0.8; }
  } else if( t == tw.y ){ c = r.y > 0.0 ? vec3( 0.82 ) : ( shop ? vec3( 0.42, 0.38, 0.33 ) : vec3( 0.26, 0.16, 0.09 ) ); if( r.y > 0.0 && lit > 0.0 ){ vec2 l = abs( vec2( p.x - ( o.lo.x + o.hi.x ) * 0.5, p.z - o.dep * 0.45 ) ); c += lit * 3.0 * smoothstep( 0.35, 0.12, max( l.x, l.y ) ); } }
  else { c = wall * 0.86; if( shop && p.z > 0.8 && y < 0.8 ){ float g = hf( floor( vec2( p.z * 4.0, y * 5.0 ) ) + 31.0 ); c = mix( AWN[ int( g * 7.99 ) ], vec3( 0.5, 0.45, 0.38 ), 0.55 ) * step( 0.15, fract( p.z * 4.0 ) ) + 0.04; } }
  float dl = day * ( shop ? 0.34 : 0.2 ) * exp( -p.z * 0.75 ) * ( 0.65 + 0.35 * ( 1.0 - y ) ), corner = 0.7 + 0.3 * smoothstep( 0.0, 0.5, min( min( p.x - o.lo.x, o.hi.x - p.x ), min( p.y - o.lo.y, o.hi.y - p.y ) ) );
  return c * ( dl + lit * lamp( o.h ) * ( 0.42 + 0.75 * y ) * ( 1.25 / ( 1.0 + 0.05 * p.z * p.z ) ) ) * corner;
}
/** mirror image of sky and of the houses across the street */
vec3 mirrored_( vec3 R, float v, float az ){
  float el = R.y / ( length( R.xz ) + 1e-3 ), e0 = clamp( ( 12.0 - v ) / 17.0, -0.05, 0.75 ); float sil = e0 + 0.16 * ( hf( vec2( floor( az * 5.0 ), 3.0 ) ) - 0.5 );
  vec3 sky = atmosColor( normalize( vec3( R.x, max( R.y, 0.03 ), R.z ) ) ), str = ( gHorizon * 0.26 + gSunCol * 0.09 ) * mix( vec3( 0.95, 0.86, 0.74 ), vec3( 0.8, 0.66, 0.55 ), hf( vec2( floor( az * 5.0 ), 8.0 ) ) );
  str *= 0.8 + 0.2 * smoothstep( 0.3, 0.5, abs( fract( el * 9.0 ) - 0.5 ) ); if( gEnv.y > 0.05 ) str *= 1.0 - 0.6 * gEnv.y;
  return mix( str, sky, smoothstep( sil - 0.015, sil + 0.015, el ) );
}

bool inside( vec2 b, vec2 hs, float arch ){ if( abs( b.x ) > hs.x || abs( b.y ) > hs.y ) return false; if( arch > 0.0 && b.y > hs.y - arch ){ vec2 a = vec2( b.x, b.y - ( hs.y - arch ) ) / vec2( hs.x, arch ); return dot( a, a ) < 1.0; } return true; }

Surf shadeOpen( Open o, vec2 p, vec3 v, vec3 sd, vec2 fw, vec3 T, vec3 N, Surf w, uint win, vec3 frameC, vec3 shutC, uint litKind, float D0 ){
  Surf s = w; s.bump = vec2( 0.0 ); s.n = N; s.sun = 1.0; s.ao = 1.0; s.env = 1.0; s.emit = vec3( 0.0 );
  float f = max( fw.x, fw.y ), far = smoothstep( 0.05, 0.22, f ), D = o.D * ( 1.0 - far ), iz = 1.0 / max( -v.z, 0.06 ); vec2 q = p - o.c, par = v.xy * iz, b = q + par * D;
  float day = ambientLevel(), aw = max( f, 0.002 );
  if( !inside( b, o.hs, o.arch ) && far < 1.0 ){ // side of the recess
    vec2 tt = ( o.hs * sign( par ) - q ) / ( par + vec2( equal( par, vec2( 0.0 ) ) ) * 1e-5 ); float z = min( tt.x, tt.y ); bool sideX = tt.x < tt.y; if( z > D || o.arch > 0.0 && q.y + par.y * z > o.hs.y - o.arch ){ z = D * 0.5; vec2 a = q + par * z; s.n = normalize( -T * a.x - vec3( 0, 1, 0 ) * max( a.y - o.hs.y + o.arch, 0.0 ) ); }
    else s.n = sideX ? -sign( par.x ) * T : vec3( 0.0, -sign( par.y ), 0.0 );
    vec2 hb_ = q + par * z, sh = hb_ + sd.xy / max( sd.z, 0.03 ) * z; s.sun = sd.z > 0.0 && inside( sh, o.hs * 1.001, o.arch ) ? 1.0 : 0.0; s.ao = 1.0 - 0.45 * z / max( D, 0.01 ); s.alb = mix( w.alb, vec3( luma( w.alb ) ), 0.2 ) * ( !sideX && par.y < 0.0 ? 1.05 : 0.95 ); s.rough = 0.9; return s;
  }
  vec2 e = o.hs - abs( b ), sh = b + sd.xy / max( sd.z, 0.03 ) * D; vec2 se = ( o.hs - abs( sh ) ) / 0.03; float sun = sd.z > 0.0 ? clamp( min( se.x, se.y ), 0.0, 1.0 ) : 0.0; if( o.arch > 0.0 && !inside( sh, o.hs, o.arch ) ) sun = 0.0; s.sun = mix( sun, 0.8, far );
  s.ao = mix( 0.62 + 0.38 * smoothstep( 0.0, 0.35, min( e.x, e.y ) ), 0.85, far );
  if( o.kind == 7 ){ // closed louvred shutters
    float bar = max( max( bcov( vec2( abs( b.x ) - o.hs.x * 0.5, b.y ), o.hs * vec2( 0.5, 1.0 ) - 0.0, vec2( aw ) ) - bcov( vec2( abs( b.x ) - o.hs.x * 0.5, b.y ), o.hs * vec2( 0.5, 1.0 ) - 0.06, vec2( aw ) ), 0.0 ), 0.0 ); float y = fract( b.y / 0.055 ), k = 1.0 - smoothstep( 0.012, 0.04, fw.y );
    s.alb = shutC * mix( mix( 0.72, 0.62 + 0.4 * y, k ), 1.0, bar ); s.bump = vec2( 0.0, ( 1.0 - bar ) * k * 0.45 ); s.rough = 0.62; if( abs( b.x ) < 0.006 + aw * 0.5 ) s.alb *= 0.5; return s;
  }
  if( o.kind == 4 ){ // entrance door with transom light
    float tr = o.hs.y - 0.42; bool glass = b.y > tr && b.y < o.hs.y - 0.06 && e.x > 0.06; float mull = smoothstep( 0.02 + aw, 0.02, abs( abs( b.x ) - 0.0 ) );
    if( !glass ){ vec2 lf = vec2( abs( b.x ) - o.hs.x * 0.5, 0.0 ); if( o.hs.x < 0.62 ) lf.x = b.x; float hw = o.hs.x < 0.62 ? o.hs.x : o.hs.x * 0.5; float y = b.y + o.hs.y, pn = 0.0;
      vec2 a = vec2( lf.x, y < 0.95 ? y - 0.52 : y - 1.5 ), ph = vec2( hw - 0.15, y < 0.95 ? 0.32 : min( ( tr + o.hs.y - 1.12 ) * 0.5, 0.55 ) ); if( y >= 0.95 ) a.y = y - 1.02 - ph.y; vec2 d = ph - abs( a ); float m = min( d.x, d.y );
      s.bump = m > 0.0 && m < 0.035 ? ( d.x < d.y ? vec2( sign( a.x ), 0.0 ) : vec2( 0.0, sign( a.y ) ) ) * 0.6 * ( 1.0 - far ) : vec2( 0.0 ); s.alb = shutC * ( m > 0.035 ? 1.08 : 0.94 ) * ( 0.95 + 0.1 * vnoise( vec2( b.x * 40.0, y * 3.0 ) ) ); s.rough = 0.45;
      if( abs( b.x ) < 0.005 + aw * 0.4 && o.hs.x >= 0.62 ) s.alb *= 0.35; vec2 kn = vec2( abs( b.x ) - ( o.hs.x < 0.62 ? o.hs.x - 0.12 : 0.09 ), y - 1.05 ); if( length( kn * vec2( 1.0, 0.35 ) ) < 0.022 ){ s.alb = vec3( 0.75, 0.55, 0.22 ); s.metal = 0.9; s.rough = 0.3; }
      if( y < 0.03 ) s.alb *= 0.5; return s; }
  }
  if( o.kind == 5 ){ float y = fract( ( b.y + o.hs.y ) / 0.5 ), k = 1.0 - smoothstep( 0.02, 0.1, fw.y ); s.alb = frameC * ( 0.92 - 0.35 * k * smoothstep( 0.05, 0.0, y ) ); s.bump = vec2( 0.0, k * ( smoothstep( 0.1, 0.05, y ) - smoothstep( 0.9, 0.95, y ) ) * 0.4 ); s.rough = 0.55; return s; }
  if( o.kind == 3 ){ float riser = o.hs.y - 0.42; if( b.y < -riser && !( b.x * ( ( o.h & 1u ) == 0u ? 1.0 : -1.0 ) > o.hs.x - 1.08 ) ){ float m = min( b.y + o.hs.y, -riser - b.y ); s.alb = shutC * ( m < 0.05 ? 0.8 : 1.0 ); s.rough = 0.6; s.bump.y = m < 0.05 ? 0.3 : 0.0; return s; } }
  // frame and glazing bars on the glass plane
  float fr = o.kind == 3 || o.kind == 6 ? 0.045 : win == 4u ? 0.03 : win == 5u ? 0.028 : 0.058, bar = 0.0, aa = aw * 0.7 + 0.001; vec2 a = abs( b );
  #define LINE( d, w_ ) ( 1.0 - smoothstep( ( w_ ) * 0.5 - aa * 0.5, ( w_ ) * 0.5 + aa, abs( d ) ) )
  bar = 1.0 - smoothstep( fr - aa * 0.5, fr + aa, o.arch > 0.0 && b.y > o.hs.y - o.arch ? ( 1.0 - length( vec2( b.x, b.y - o.hs.y + o.arch ) / vec2( o.hs.x, o.arch ) ) ) * o.hs.x : min( e.x, e.y ) );
  float paneX = step( 0.0, b.x ), paneY = 0.0;
  if( o.kind == 3 ){ float dx = b.x * ( ( o.h & 1u ) == 0u ? 1.0 : -1.0 ) - ( o.hs.x - 1.08 ); bar = max( bar, max( LINE( dx, 0.07 ), LINE( b.y - o.hs.y + 0.55, 0.05 ) ) ); if( dx > 0.0 ){ bar = max( bar, max( LINE( b.y + o.hs.y - 0.12, 0.24 ), step( b.y, o.hs.y - 0.55 ) * max( LINE( dx - 0.05, 0.09 ), LINE( dx - 1.0, 0.09 ) ) ) ); } paneX = step( 0.0, dx ); if( o.hs.x > 1.9 ) bar = max( bar, LINE( dx + ( o.hs.x * 2.0 - 1.08 ) * 0.5, 0.045 ) ); }
  else if( o.kind == 6 ){ bar = max( bar, LINE( b.y - 0.35, 0.05 ) ); paneY = step( 0.35, b.y ); }
  else if( o.kind == 4 ){ bar = max( bar, LINE( b.y - o.hs.y + 0.42, 0.07 ) ); }
  else if( win == 1u ){ bar = max( bar, LINE( b.x, 0.085 ) ); if( o.hs.y > 0.72 ){ float ty = o.hs.y - min( 0.55, o.hs.y * 0.5 ); bar = max( bar, LINE( b.y - ty, 0.07 ) ); paneY = step( ty, b.y ); } }
  else if( win == 2u ){ bar = max( bar, max( LINE( b.y, 0.055 ), LINE( b.x, 0.022 ) ) ); bar = max( bar, LINE( a.y - o.hs.y * 0.5, 0.02 ) * float( o.h >> 30 & 1u & 0u ) ); paneY = step( 0.0, b.y ); }
  else if( win == 3u ){ bar = max( bar, LINE( b.x, 0.055 ) ); if( o.hs.x > 1.05 ) bar = max( bar, LINE( a.x - o.hs.x * 0.5, 0.03 ) * 0.0 ); }
  else if( win == 6u ){ bar = max( bar, max( LINE( b.x, 0.05 ), LINE( mod( b.y + 8.0, 0.62 ) - 0.31, 0.022 ) ) ); }
  else if( win == 7u ){ bar = max( bar, max( LINE( mod( b.x + 9.0, 0.7 ) - 0.35, 0.03 ), LINE( b.y, 0.03 ) ) ); }
  else if( win == 8u ){ bar = max( bar, max( LINE( mod( b.x + 9.0, 0.16 ) - 0.08, 0.022 ), LINE( mod( b.y + 9.0, 0.24 ) - 0.12, 0.022 ) ) ); }
  if( far > 0.0 ) bar = mix( bar, win == 4u || win == 5u ? 0.07 : 0.2, far );
  // the pane
  uint ph = ih( o.h, uint( paneX * 2.0 + paneY ), 5u ); vec3 Ng = normalize( N + ( T * ( hb( ph, 0 ) - 0.5 ) + vec3( 0, 1, 0 ) * ( hb( ph, 1 ) - 0.5 ) ) * 0.026 ), V = T * v.x + vec3( 0, 1, 0 ) * v.y + N * v.z, R = reflect( V, Ng );
  float fres = 0.17 + 0.83 * pow( 1.0 - clamp( -dot( V, Ng ), 0.0, 1.0 ), 5.0 ), night = gEnv.y; bool shop = o.kind == 3 || o.kind == 6; float r0 = hb( o.h, 0 ), dusk = smoothstep( 0.02, 0.6, night );
  float share = litKind == 1u ? 0.34 : litKind == 2u ? 0.5 : litKind == 3u ? 0.08 : 0.46, lit = shop ? mix( 0.16, r0 < 0.86 ? 1.15 : 0.05, dusk ) : r0 < share * dusk ? 0.55 + 0.5 * hb( o.h, 3 ) : 0.0;
  if( litKind == 1u && !shop && lit > 0.0 ) lit *= 0.9;
  vec2 g = b + par * 0.06; vec3 in_;
  if( far < 1.0 ){
    in_ = room( b, v, o, lit, day );
    if( !shop && o.kind != 4 && litKind != 3u ){ // curtains and blinds, 6 cm behind the glass
      float ct = hb( ih( o.h, 3u, 1u ), 0 ), cw = 0.3 + 0.35 * hb( o.h, 2 ), ax = abs( g.x ) / o.hs.x; vec3 cc = mix( vec3( 0.78, 0.74, 0.66 ), SHUT[ int( o.h >> 13 & 7u ) ] + 0.25, 0.25 ); float cv = 0.0, fold = 0.82 + 0.18 * sin( g.x * 46.0 + sin( g.x * 17.0 ) * 1.4 ) * ( 1.0 - smoothstep( 0.01, 0.04, fw.x ) );
      if( litKind == 1u ){ float by = 1.0 - 2.0 * hb( o.h, 3 ) * 0.9; if( ct < 0.45 && g.y / o.hs.y > by ) cv = 0.92; fold = 0.88 + 0.12 * step( 0.3, fract( g.y / 0.05 ) ) * ( 1.0 - smoothstep( 0.01, 0.04, fw.y ) ); }
      else if( ct < 0.4 ) cv = smoothstep( 1.0 - cw - 0.02, 1.0 - cw + 0.02, ax ) * 0.94; else if( ct < 0.62 ) cv = 0.86; else if( ct < 0.76 && g.y > o.hs.y * ( 0.9 - 1.3 * hb( o.h, 3 ) ) ) cv = 0.95;
      in_ = mix( in_, cc * fold * ( day * 0.3 + lit * lamp( o.h ) * 0.62 ), cv );
    }
  } else in_ = vec3( 0.0 );
  if( far > 0.0 ) in_ = mix( in_, vec3( 0.62, 0.57, 0.5 ) * day * 0.17 + lit * lamp( o.h ) * ( shop ? 0.75 : 0.6 ), far );
  vec3 rf = far < 0.5 ? mirrored_( R, p.y, atan( R.x, R.z ) + float( o.h & 15u ) ) : mix( gHorizon * 0.32 + gSunCol * 0.06, atmosColor( normalize( vec3( R.x, abs( R.y ) + 0.02, R.z ) ) ), smoothstep( -0.05, 0.12, R.y + ( p.y - 12.0 ) * 0.02 ) );
  vec3 tint = win == 4u ? w.alb * 1.9 + 0.1 : vec3( 0.93, 0.97, 0.95 ); if( win == 4u && !shop ){ fres = 0.3 + 0.7 * fres; rf *= mix( vec3( 1.0 ), tint * 1.25, 0.6 ); }
  Surf gl = s; gl.alb = vec3( 0.012 ); gl.rough = 0.1; gl.metal = 0.0; gl.env = 0.0; gl.n = Ng; gl.emit = in_ * tint * ( 1.0 - fres ) + rf * fres * ( 0.55 + 0.45 * s.ao );
  Surf fm = s; fm.alb = frameC; fm.rough = 0.5; fm.emit = vec3( 0.0 ); if( far < 1.0 && o.kind != 3 && win != 4u ) fm.bump = vec2( 0.0 );
  bar = clamp( bar, 0.0, 1.0 ); s.alb = mix( gl.alb, fm.alb, bar ); s.rough = mix( gl.rough, fm.rough, step( 0.5, bar ) ); s.emit = gl.emit * ( 1.0 - bar ); s.env = bar; s.n = bar > 0.5 ? N : Ng; s.metal = 0.0;
  return s;
}
`;

export const FACADE = /* glsl */`
bool hasBalcony( uint pat, int c, int n, int f, int nf, uint seed ){
  if( f < 1 || f >= nf || pat == 0u ) return false; if( pat == 1u || pat == 5u ) return true;
  if( pat == 2u ) return ( ( min( c, n - 1 - c ) + int( seed & 1u ) ) & 1 ) == 0; if( pat == 3u ) return abs( 2 * c - ( n - 1 ) ) <= 1; if( pat == 4u ) return f == 2 || f == nf - 1;
  return ( ih( seed, uint( c + 91 ), uint( f ) ) & 255u ) < 90u;
}
vec3 signColor( uint h ){ return ( h & 7u ) < 2u ? uTrim[ 12 ] : ( h & 7u ) == 2u ? uTrim[ 1 ] : uAwn[ int( h >> 3 & 7u ) ] * 0.8; }

void facade( inout Surf s, vec2 p, vec2 fw, vec3 N ){
  uvec4 A = vA, B = vB; vec3 T = normalize( vec3( N.z, 0.0, -N.x ) ), V = normalize( vFogW - cameraPosition );
  float kd = distance( vFogW.xz, uKit.xy ); bool pMaj = kd > uKit.z, pMin = kd > uKit.w; // further out the shader paints what is relief nearby
  uint mat = A.x >> 24, seed = A.w >> 24, win = A.w & 15u, gt = A.w >> 4 & 15u, fl = A.w >> 8 & 255u, f2 = B.x >> 8 & 255u; float age = float( B.x >> 24 ) / 255.0;
  float pitch = float( A.y & 255u ) * 0.02, gh = float( A.y >> 16 & 255u ) * 0.04, fh = float( A.y >> 24 ) * 0.02, ww = float( A.z & 255u ) * 0.02, wh = float( A.z >> 8 & 255u ) * 0.02, sill = float( A.z >> 16 & 255u ) * 0.02; int n = int( A.y >> 8 & 255u ), nf = int( A.z >> 24 );
  float L = float( B.y & 65535u ) * 0.01, gA = float( B.y >> 16 ) * 0.01 - 300.0, gB = float( B.z & 65535u ) * 0.01 - 300.0, H = float( B.z >> 16 ) * 0.01; bool street = ( f2 & 32u ) != 0u, attic = ( f2 & 8u ) != 0u; uint bal = fl >> 3 & 7u, surr = fl & 3u, litK = B.x >> 22 & 3u; int door = int( B.x & 255u ), bk = int( f2 & 7u );
  vec3 base = srgb( A.x ), trim = uTrim[ int( A.w >> 16 & 15u ) ], frameC = uTrim[ int( A.w >> 20 & 15u ) ], shutC = uShut[ int( B.x >> 16 & 7u ) ]; float g = gA + ( gB - gA ) * clamp( p.x / max( L, 0.1 ) + 0.5, 0.0, 1.0 ), f = max( fw.x, fw.y );
  vec2 grid = n > 0 ? vec2( win == 5u || win == 4u ? pitch * 2.0 : pitch, fh ) : vec2( 3.0, 3.0 ); vec2 gp = p; if( n > 0 ){ gp.x += float( n ) * 0.5 * pitch; gp.y -= gh - fh; } wallSurface( mat, mat == 3u ? gp : p, fw, base, age, g + ( mat == 3u ? fh - gh : 0.0 ), H, grid, s );
  bool plainM = mat == 9u;
  // plinth, quoins, stone bands
  if( !plainM && mat != 4u && mat != 7u && ( n > 0 || street ) ){
    float pt = max( g + 0.42, min( 0.42, g + 1.4 ) ), pl = clamp( ( pt - p.y ) / fw.y + 0.5, 0.0, 1.0 ); vec3 pc = mix( uTrim[ 4 ], base, 0.3 ) * ( 0.94 + 0.12 * vnoise( p * 2.0 ) ) * ( 1.0 - 0.3 * exp( -max( p.y - g, 0.0 ) * 4.5 ) ); s.alb = mix( s.alb, pc, pl ); if( abs( p.y - pt + 0.025 ) < 0.025 ) s.bump.y += 0.5;
    if( gt == 2u && mat != 1u && p.y < gh - 0.12 ){ float k = 1.0 - smoothstep( 0.03, 0.14, fw.y ), y = fract( p.y / 0.4 ); s.alb = mix( s.alb, mix( trim, base, 0.45 ) * ( 0.94 + 0.08 * vnoise( p ) ), 0.75 * ( 1.0 - pl ) ); s.alb *= 1.0 - 0.4 * k * smoothstep( 0.07, 0.03, y ); s.bump.y += k * ( smoothstep( 0.12, 0.07, y ) - smoothstep( 0.0, 0.03, 0.04 - y ) ) * 0.5; }
    if( ( f2 & 16u ) != 0u ){ float row = floor( p.y / 0.36 ), qw = mod( row, 2.0 ) < 0.5 ? 0.34 : 0.56, d = L * 0.5 - abs( p.x ); float k = clamp( ( qw - d ) / fw.x + 0.5, 0.0, 1.0 ) * ( 1.0 - pl ); s.alb = mix( s.alb, trim * ( 0.94 + 0.08 * hf( vec2( row, 1.0 ) ) ), k ); s.alb *= 1.0 - 0.3 * k * pulse( p.y, 0.36, 0.02, max( fw.y, 0.003 ) ); }
  }
  s.n = N; s.sun = 1.0; s.env = 1.0; s.emit = vec3( 0.0 );
  // narrow streets are darker at the bottom
  float open_ = 0.62 + 0.38 * smoothstep( -0.5, 9.0, p.y - g ); s.ao = ( street ? mix( open_, 1.0, 0.25 ) : open_ * 0.9 ) * ( 0.72 + 0.28 * smoothstep( 0.0, 0.7, p.y - g ) );
  float aoW = s.ao;
  if( n > 0 ){
    int fi = p.y < gh ? int( floor( min( p.y, gh - 0.01 ) / max( fh, 0.1 ) ) ) : 1 + int( floor( ( p.y - gh ) / fh ) ); if( p.y >= 0.0 && p.y < gh ) fi = 0;
    int c = int( floor( p.x / pitch + float( n ) * 0.5 ) ); bool inCol = c >= 0 && c < n; float cu = ( float( c ) - float( n - 1 ) * 0.5 ) * pitch, fv = fi <= 0 ? float( fi ) * fh : gh + float( fi - 1 ) * fh, flh = fi == 0 ? gh : fh;
    Open o; o.kind = 0; o.arch = 0.0; o.D = mat == 1u ? 0.11 : mat == 2u || mat == 8u ? 0.3 : win == 5u ? 0.12 : win == 4u ? 0.03 : ( f2 & 0u ) != 0u ? 0.1 : mat == 5u ? 0.07 : 0.17; o.h = ih( seed + 256u * ( B.y & 1023u ), uint( c + 17 ), uint( fi + 9 ) ); o.dep = 4.2; float cov = 0.0;
    bool balcony = inCol && hasBalcony( bal, c, n, fi, nf, seed );
    if( fi == 0 && gt == 1u ){ // shop bays
      int a = door == 0 ? 1 : 0, b = door == n - 1 && door != 0 ? n - 1 : n, m = b - a, nb = max( 1, m / bk ), k = clamp( ( c - a ) / bk, 0, nb - 1 );
      if( c >= a && c < b && m > 0 ){ int c1 = k == nb - 1 ? b - 1 : a + ( k + 1 ) * bk - 1, c0 = a + k * bk; float u0 = ( float( c0 ) - float( n ) * 0.5 ) * pitch + 0.16, u1 = ( float( c1 + 1 ) - float( n ) * 0.5 ) * pitch - 0.16;
        float bs = max( gA + ( gB - gA ) * clamp( u0 / L + 0.5, 0.0, 1.0 ), gA + ( gB - gA ) * clamp( u1 / L + 0.5, 0.0, 1.0 ) ) + 0.03, tp = gh - 0.85; o.h = ih( seed, uint( k + 40 ), 3u );
        if( tp - bs >= 1.75 ){ o.kind = 3; o.c = vec2( ( u0 + u1 ) * 0.5, ( bs + tp ) * 0.5 ); o.hs = vec2( u1 - u0, tp - bs ) * 0.5; o.D = 0.22; o.dep = 5.5; o.lo = -o.hs - vec2( 0.15, 0.0 ); o.hi = o.hs + vec2( 0.15, 0.3 ); shutC = signColor( ih( seed, uint( k + 40 ), 3u ) ); frameC = ( o.h >> 9 & 3u ) == 0u ? uTrim[ 13 ] : ( o.h >> 9 & 3u ) == 1u ? uTrim[ 9 ] : uTrim[ 7 ]; }
        if( pMaj ){ vec3 sg = signColor( ih( seed, uint( k + 40 ), 3u ) ); float fa = bcov( p - vec2( ( u0 + u1 ) * 0.5, gh - 0.5 ), vec2( ( u1 - u0 ) * 0.5, 0.28 ), fw ); s.alb = mix( s.alb, sg, fa ); s.emit += fa * sg * 0.7 * smoothstep( 0.2, 0.7, gEnv.y ); }
      }
    } else if( fi == 0 && gt == 4u && inCol && c != door ){ int k = c / 2, c1 = min( k * 2 + 1, n - 1 ); if( door != 255 && ( c1 == door || k * 2 == door ) ){ c1 = c; } float u0 = ( float( c1 == c && c != k * 2 + 1 ? c : door != 255 && k * 2 == door ? c : k * 2 ) - float( n ) * 0.5 ) * pitch + 0.09, u1 = ( float( c1 + 1 ) - float( n ) * 0.5 ) * pitch - 0.09; o.kind = 6; float tp = gh - 0.6, bs = max( g, 0.0 ) + 0.12; o.c = vec2( ( u0 + u1 ) * 0.5, ( tp + bs ) * 0.5 ); o.hs = max( vec2( u1 - u0, tp - bs ) * 0.5, vec2( 0.05 ) ); o.D = 0.14; o.dep = 7.0; o.lo = -o.hs - vec2( 2.5, 0.12 ); o.hi = o.hs + vec2( 2.5, 0.3 ); frameC = uTrim[ 7 ]; o.h = ih( seed, 5u, 5u ); if( tp - bs < 1.6 ) o.kind = 0; }
    else if( fi == 0 && gt == 3u && inCol && c != door ){ o.kind = 5; o.c = vec2( cu, max( g, 0.0 ) + 1.12 ); o.hs = vec2( min( pitch * 0.5 - 0.15, 1.35 ), 1.1 ); o.D = 0.25; frameC = uTrim[ int( o.h >> 5 & 1u ) * 8 + 5 ]; if( o.hs.x < 0.8 ) o.kind = 0; }
    else if( inCol && c != door || fi != 0 && inCol ){
      float sl = sill, h = wh; if( fi == nf - 1 && attic ) h *= 0.72; if( fi == 0 && gt == 2u ){ sl += 0.25; h *= 0.85; } if( balcony && win != 5u ){ h += sl - 0.06; sl = 0.06; }
      float gc = gA + ( gB - gA ) * clamp( cu / L + 0.5, 0.0, 1.0 ); if( fi < nf && fv + sl >= gc + 0.22 && fv + sl + h <= H - 0.1 ){ o.kind = 1; o.c = vec2( cu, fv + sl + h * 0.5 ); o.hs = vec2( ww, h ) * 0.5; o.lo = vec2( -pitch * 0.5, fv - o.c.y + 0.02 ); o.hi = vec2( pitch * 0.5, fv + flh - 0.3 - o.c.y ); if( win == 6u ) o.arch = o.hs.x; }
      if( ( fl & 4u ) != 0u && o.kind == 1 && hb( ih( o.h, 9u, 2u ), 0 ) < 0.2 ){ o.kind = 7; o.D = 0.05; }
      if( win == 5u || win == 4u ){ o.lo.x = -pitch * 2.0; o.hi.x = pitch * 2.0; }
    }
    if( fi == 0 && c == door ){ o.kind = 4; float dw = min( 1.5, max( 0.95, pitch * 0.45 ) ), dh = min( gh - 0.45, 2.75 ); o.c = vec2( cu, dh * 0.5 ); o.hs = vec2( dw, dh ) * 0.5; o.D = 0.28; o.lo = -o.hs; o.hi = o.hs; o.dep = 3.0; shutC = uDoor[ int( seed & 7u ) ]; }
    if( o.kind > 0 ){
      vec2 q = p - o.c; cov = bcov( q, o.hs, fw ); if( o.arch > 0.0 && q.y > o.hs.y - o.arch ) cov *= clamp( ( 1.0 - length( vec2( q.x, q.y - o.hs.y + o.arch ) / vec2( o.hs.x, o.arch ) ) ) * o.hs.x / f + 0.5, 0.0, 1.0 );
      if( o.kind == 1 ){ // beyond the resolution of single windows fall back to the exact average
        vec2 per = vec2( pitch, fh ), k = smoothstep( vec2( 0.35 ), vec2( 0.8 ), fw / per ); if( k.x + k.y > 0.0 ){ vec2 a = vec2( ww / pitch, min( o.hs.y * 2.0 / fh, 1.0 ) ), d = clamp( ( o.hs - abs( q ) ) / fw + 0.5, 0.0, 1.0 ); d = mix( d, a, k ); cov = d.x * d.y; } }
    }
    // painted or raised surround
    if( surr > 0u && ( o.kind == 1 || o.kind == 7 ) && win != 4u && win != 5u && f < 0.3 ){ vec2 q = p - o.c, hs = o.hs + vec2( 0.13, surr > 1u ? 0.2 : 0.13 ); q.y -= surr > 1u ? 0.07 : 0.0; float sc = bcov( q, hs, fw ); if( o.arch > 0.0 && q.y > o.hs.y - o.arch ){ float rr = length( vec2( q.x, q.y - o.hs.y + o.arch ) ); sc = clamp( ( o.hs.x + 0.13 - rr ) / f + 0.5, 0.0, 1.0 ); } if( sc > 0.0 ){ s.alb = mix( s.alb, trim * ( 0.95 + 0.08 * vnoise( p * 3.0 ) ), sc ); vec2 d = hs - abs( q ); float k = 1.0 - smoothstep( 0.01, 0.04, f ); if( o.arch == 0.0 && min( d.x, d.y ) < 0.028 && min( d.x, d.y ) > 0.0 ) s.bump = ( d.x < d.y ? vec2( sign( q.x ), 0.0 ) : vec2( 0.0, sign( q.y ) ) ) * 0.7 * k; } 
      // soft contact shadow just outside the raised band and under the sill
      vec2 d2 = abs( p - o.c - vec2( 0.0, 0.0 ) ) - hs; float dd = max( d2.x, d2.y ); if( dd > 0.0 ) s.ao *= 1.0 - 0.3 * exp( -dd * 22.0 ); }
    if( ( pMin || !street ) && f < 1.2 && ( o.kind == 1 || o.kind == 7 ) ){
      if( win != 4u && win != 5u && !balcony ) s.alb = mix( s.alb, trim, bcov( p - o.c + vec2( 0.0, o.hs.y + 0.04 ), vec2( o.hs.x + 0.08, 0.045 ), fw ) );
      if( ( fl & 4u ) != 0u && o.kind == 1 && ( pMaj || !street ) ){ vec2 q = vec2( abs( p.x - o.c.x ) - o.hs.x * 1.5 - 0.02, p.y - o.c.y ); float y = fract( q.y / 0.052 ), sk = bcov( q, vec2( o.hs.x * 0.5, o.hs.y ), fw ); s.alb = mix( s.alb, shutC * mix( 0.8, 0.55 + 0.5 * y, ( 1.0 - smoothstep( 0.012, 0.04, fw.y ) ) * step( abs( q.x ), o.hs.x * 0.5 - 0.055 ) ), sk ); s.ao = mix( s.ao, 1.0, sk * 0.5 ); }
      if( pMaj && street && ( fl & 64u ) != 0u && fi > 0 && !balcony && hb( ih( o.h, 21u, 4u ), 0 ) < 0.34 ) { vec2 q = p - vec2( o.c.x + ( ( o.h & 256u ) != 0u ? 0.5 : -0.5 ) * ( pitch - 0.9 ) * 0.6, o.c.y - o.hs.y - 0.42 ); s.alb = mix( s.alb, vec3( 0.72, 0.71, 0.67 ), bcov( q, vec2( 0.4, 0.27 ), fw ) ); }
    }
    if( pMaj && street && ( f2 >> 6 ) > 0u && f < 1.2 ){ float d = H - p.y; s.alb = mix( s.alb, trim, clamp( ( 0.42 - d ) / fw.y + 0.5, 0.0, 1.0 ) ); s.ao *= 1.0 - 0.45 * smoothstep( 0.95, 0.42, d ) * step( 0.42, d ); s.sun *= mix( 1.0, 0.25, step( 0.42, d ) * smoothstep( 0.8, 0.7, d ) * step( 0.0, gSunDir.y ) ); }
    if( cov > 0.003 ){
      vec3 v = vec3( dot( V, T ), V.y, min( dot( V, N ), -0.001 ) ), sd = vec3( dot( gSunDir, T ), gSunDir.y, dot( gSunDir, N ) );
      Surf w = shadeOpen( o, p, v, sd, fw, T, N, s, o.kind == 3 || o.kind == 4 || o.kind == 6 ? 0u : win, frameC, shutC, litK, 0.0 ); w.ao *= mix( aoW, 1.0, 0.3 );
      s.alb = mix( s.alb, w.alb, cov ); s.rough = mix( s.rough, w.rough, step( 0.5, cov ) ); s.metal = mix( s.metal, w.metal, cov ); s.emit = mix( s.emit, w.emit, cov ); s.sun = mix( s.sun, w.sun, cov ); s.ao = mix( s.ao, w.ao, cov ); s.env = mix( s.env, w.env, cov ); if( cov > 0.5 ){ s.n = w.n; s.bump = w.bump; }
    }
    if( pMaj && balcony && f < 1.5 ){ bool cont = bal == 4u || bal == 5u; float hw = cont ? 99.0 : min( pitch * 0.5, ww * 0.5 + 0.35 ); vec2 q = vec2( p.x - cu, p.y - fv ); float inU = clamp( ( hw - abs( q.x ) ) / fw.x + 0.5, 0.0, 1.0 ), slab = inU * clamp( ( 0.1 - abs( q.y - 0.0 ) ) / fw.y + 0.5, 0.0, 1.0 ), rail = inU * bcov( vec2( 0.0, q.y - 0.55 ), vec2( 1.0, 0.45 ), fw );
      bool gr = ( B.w & 128u ) != 0u; vec3 rc = gr ? vec3( 0.2, 0.26, 0.27 ) : win == 3u ? base * 0.9 : uTrim[ 12 ]; s.alb = mix( s.alb, rc, rail * ( gr ? 0.6 : win == 3u ? 0.9 : 0.42 ) ); s.emit *= 1.0 - rail * 0.4; s.alb = mix( s.alb, mix( trim, base, 0.4 ), slab ); s.emit *= 1.0 - slab; }
    if( pMaj && f < 1.5 && hasBalcony( bal, c, n, fi + 1, nf, seed ) ){ float d = fv + flh - p.y; s.sun *= 1.0 - 0.8 * smoothstep( 1.3, 0.9, d ) * step( 0.0, gSunDir.y ); s.ao *= 0.8; }
    if( pMaj && fi == 0 && gt == 1u && ( fl & 128u ) != 0u && c != door && f < 1.2 ){ float k = bcov( vec2( 0.0, p.y - gh + 1.28 ), vec2( 1.0, 0.42 ), fw ); vec3 aw_ = uAwn[ int( B.x >> 19 & 7u ) ]; if( ( seed & 1u ) == 0u ) aw_ = mix( aw_, vec3( 0.8, 0.76, 0.66 ), pulse( p.x, 0.5, 0.25, fw.x ) ); s.alb = mix( s.alb, aw_ * 1.1, k ); s.emit *= 1.0 - k; s.sun = mix( s.sun, 1.0, k ); }
  }
}
`;
