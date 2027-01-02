/**
 * The material of all houses: the kit's one material plus windows. A wall is one quad; its panes, door, shop windows and sign band are drawn
 * from metres along the wall and height above the ground floor. Every pane is the exact share of the pixel it covers, so a far facade
 * settles into its mean colour instead of flickering.
 */
import type { MeshDepthMaterial } from 'three';
import { C, MAP, shadowOf, solid, type Solid } from '../kit';
import { EDGE, EDGE_PARS, EDGE_VERTEX } from './edge';
import { BAND, RIM, RIM_FULL, Win } from './facade';
import { EU, V0 } from './mesh';

const lin = (c: number) => [16, 8, 0].map((s) => Math.pow(((c >> s) & 255) / 255, 2.2).toFixed(4)).join(', ');
const PARS = /* glsl */`varying vec2 vW; flat varying vec4 vN; flat varying vec4 vM; flat varying vec4 vK; flat varying vec3 vBand;`;
const VERTEX = /* glsl */`
  vColor.rgb = mix( vColor.rgb, uPaper[ normal.y > 0.3 ? 8 : 9 ], uMap * ( normal.y > 0.3 ? 0.62 : 0.68 ) ); // seen from above a town keeps the colours of its country, but quietly
  { vec4 f = floor( aF * 255.0 + 0.5 ), g = floor( aG * 255.0 + 0.5 ); vE = aE / ${EU.toFixed(1)}; vW = vec2( 0.0 ); vN = vM = vK = vec4( 0.0 ); vBand = vec3( 0.0 );
    if ( g.w > 127.5 ) {
      const float SILL[ 8 ] = float[ 8 ]( 0.0, 0.2, 0.32, 0.29, 0.3, 0.07, 0.16, 0.6 ), HIGH[ 8 ] = float[ 8 ]( 0.0, 0.62, 0.45, 0.5, 0.46, 0.86, 0.66, 0.28 );
      const vec3 BANDS[ 8 ] = vec3[ 8 ]( ${BAND.map((c) => `vec3( ${lin(c)} )`).join(', ')} );
      float L = vE.x + vE.y, bits = g.w - 128.0; int kind = int( mod( g.x, 8.0 ) ); float full = float( kind == ${Win.Ribbon} || kind == ${Win.Curtain} ), rim = mix( ${RIM.toFixed(2)}, ${RIM_FULL.toFixed(2)}, full ), pitch = ( L - 2.0 * rim ) / max( f.x, 1.0 );
      vW = vec2( vE.x, vE.w - ${V0.toFixed(1)} ); vE.w = 1000.0; vN = vec4( f.x, pitch, f.z * 0.04, f.y * 0.02 );
      vM = vec4( kind == ${Win.Ribbon} ? 0.985 : kind == ${Win.Curtain} ? 1.0 - 0.09 / pitch : min( g.y * 0.02 / pitch, 0.86 ), SILL[ kind ], SILL[ kind ] + HIGH[ kind ], f.w );
      vBand = BANDS[ int( g.x / 32.0 ) ]; float seed = fract( L * 7.31 ) * 37.0 + mod( floor( bits / 32.0 ), 4.0 ) * 11.0; vK = vec4( mod( floor( g.x / 8.0 ), 4.0 ), g.z, seed, rim );
      if ( mod( bits, 2.0 ) > 0.5 ) vE.x = 1000.0; if ( mod( floor( bits / 2.0 ), 2.0 ) > 0.5 ) vE.y = 1000.0;
      float lit = mod( floor( bits / 8.0 ), 2.0 ) > 0.5 ? 0.62 : mod( floor( bits / 16.0 ), 2.0 ) > 0.5 ? 0.14 : 0.44; vN.x = f.x + ( f.x > 0.5 ? lit : 0.0 ); vL = L; if ( kind == ${Win.Arch} ) vL = -L;
    } else vL = 0.0; }`;
const FRAGMENT = /* glsl */`
  float hPane = 0.0, hWarm = 0.0, hShop = 0.0;
  /** share of the pixel t +- w/2 that lies in panes a..b of the bays 0..n */
  float hRun( float t, float a, float b ){ return floor( t ) * ( b - a ) + clamp( fract( t ) - a, 0.0, b - a ); }
  float hRow( float t, float w, float n, float a, float b ){ return ( hRun( clamp( t + w * 0.5, 0.0, n ), a, b ) - hRun( clamp( t - w * 0.5, 0.0, n ), a, b ) ) / w; }
  float hBox( float t, float w, float a, float b ){ return clamp( ( min( t + w * 0.5, b ) - max( t - w * 0.5, a ) ) / w, 0.0, 1.0 ); }
  float hRnd( vec3 p ){ p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yzx + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }`;
const COLOR = /* glsl */`
  { vec2 px = max( fwidth( vW ), vec2( 1e-4 ) );
  if ( vN.x > 0.5 ) {
    float n = floor( vN.x ), lit = fract( vN.x ), pitch = vN.y, gh = vN.z, fh = vN.w, L = abs( vL ), up = ( vW.y - gh ) / fh, s = ( vW.x - vK.w ) / pitch, wx = px.x / pitch, wy = px.y / fh, a = 0.5 - vM.x * 0.5, b = 0.5 + vM.x * 0.5, near = 1.0 - smoothstep( 0.1, 0.45, max( wx, wy ) );
    float far = smoothstep( 0.35, 0.95, max( wx, wy ) ), kind = vK.x, floorNo = floor( up ), bay = floor( s ), top = vM.z;
    float y = up; if ( vW.y < gh ) { y = vW.y / fh; if ( kind > 0.5 || y >= 1.0 ) y = -9.0; }
    if ( vL < 0.0 ) { float q = ( fract( s ) - 0.5 ) / ( vM.x * 0.5 ); top -= ( 1.0 - sqrt( max( 1.0 - q * q, 0.0 ) ) ) * vM.x * 0.5 * pitch / fh * near; } // round arch
    float cx = hRow( s, wx, n, a, b ), rows = vM.w - 1.0, cy = y > -1.0 ? hRow( up, wy, rows, vM.y, top ) : 0.0; if ( kind < 0.5 ) cy += hBox( vW.y / fh, wy, vM.y, top );
    float gx = hRow( s, wx, n, a - wx, b + wx ), ex = vW.y < gh ? hBox( vW.y / fh, wy, vM.y - wy, top + wy ) * float( kind < 0.5 ) : hRow( up, wy, rows, vM.y - wy, top + wy );
    // the front door takes the place of a window
    float door = 0.0, dx = 0.0; if ( vK.y > 0.5 ) { float c = vK.w + ( vK.y - 0.5 ) * pitch, own = float( vW.y < gh && kind < 0.5 && abs( bay + 1.0 - vK.y ) < 0.5 ); cx *= 1.0 - own; gx *= 1.0 - own; dx = hBox( vW.x, px.x, c - 0.6, c + 0.6 ); door = dx * hBox( vW.y, px.y, 0.0, min( 2.35, gh - 0.35 ) ) * float( kind < 1.5 ); }
    float pane = cx * cy, ring = max( gx * ex - pane, 0.0 ) * near, warm = lit, soft = 1.0; vec2 id = vec2( bay, vW.y < gh ? -1.0 : floorNo ); vec4 split = vec4( 0.0, 1.0, 1.0, 1.0 );
    if ( kind > 0.5 && kind < 2.5 && vW.y < gh ) { // shop windows between piers, a sign band above; or the tall glass of a lobby
      float shop = float( kind < 1.5 ), m = max( 1.0, floor( ( L - 0.5 ) / mix( 3.0, 4.2, shop ) + 0.5 ) ), p = ( L - 0.5 ) / m, t = ( vW.x - 0.25 ) / p, w = px.x / p, e = 0.2 / p; split = vec4( t, w, m, p ); float y0 = mix( 0.12, 0.42, shop ), y1 = gh - mix( 0.6, 1.0, shop );
      float gx2 = hRow( t, w, m, e, 1.0 - e ), gy2 = hBox( vW.y, px.y, y0, y1 ); pane = gx2 * gy2 * ( 1.0 - door ); ring = max( hRow( t, w, m, e - w, 1.0 - e + w ) * hBox( vW.y, px.y, y0 - px.y, y1 + px.y ) - pane - door, 0.0 ) * near; id = vec2( floor( t ), -2.0 ); warm = 0.85; hShop = shop;
      float sign = shop * hBox( vW.x, px.x, 0.2, L - 0.2 ) * hBox( vW.y, px.y, gh - 0.86, gh - 0.28 ); diffuseColor.rgb = mix( diffuseColor.rgb, vBand, sign );
      ring = max( ring, shop * near * ( hBox( vW.x, px.x, 0.2 - px.x, L - 0.2 + px.x ) * hBox( vW.y, px.y, gh - 0.86 - px.y, gh - 0.28 + px.y ) - sign ) ); }
    // what gives a plain front its scale: a pale sill under every pane, a bar in the middle, a band over the ground floor and one under the roof
    float bar = 0.0; if ( near > 0.0 ) { float old = vM.x < 0.9 ? near : 0.0, sy = 0.11 / fh, sx = 0.1 / pitch, sill = kind > 0.5 && vW.y < gh ? 0.0 : hRow( s, wx, n, a - sx, b + sx ) * ( vW.y < gh ? hBox( vW.y / fh, wy, vM.y - sy, vM.y ) : hRow( up, wy, rows, vM.y - sy, vM.y ) );
      if ( vK.y > 0.5 && vW.y < gh && abs( bay + 1.0 - vK.y ) < 0.5 ) sill = 0.0; bar = pane * ( kind > 0.5 && vW.y < gh ? near * hRow( split.x, split.y, split.z, 0.5 - 0.03 / split.w, 0.5 + 0.03 / split.w ) : old * hRow( s, wx, n, 0.5 - 0.035 / pitch, 0.5 + 0.035 / pitch ) );
      float band = rows > 1.5 && vL > 0.0 ? max( hBox( vE.z, px.y, 0.0, 0.34 ), hBox( vW.y, px.y, gh - 0.06, gh + 0.12 ) ) : 0.0; diffuseColor.rgb = mix( diffuseColor.rgb, min( diffuseColor.rgb * 1.16 + 0.03, 0.92 ), max( sill * ( 1.0 - pane ), band ) * old ); }
    pane *= ( 1.0 - bar ) * ( 1.0 - 0.6 * uMap * ( 1.0 - gEnv.y ) ); diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.80, 0.80, 0.76 ), bar );
    float r = hRnd( vec3( id * vec2( 7.0, 13.0 ) + vK.z, vK.z ) ), shade = pane * near * ( vW.y < gh && kind > 0.5 ? 0.0 : smoothstep( top - 0.16 / fh, top - 0.09 / fh, vW.y < gh ? vW.y / fh : fract( up ) ) );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( ${lin(C.glass)} ) * mix( 0.9 + 0.2 * r, 1.0, far ) * ( 1.0 - 0.3 * shade ), pane ); if ( vM.x > 0.9 ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.61, 0.645, 0.65 ), pane * 0.72 ); // whole walls of glass: paler, or they take the blue of the trip
    diffuseColor.rgb = mix( diffuseColor.rgb, mix( vBand, vec3( ${lin(C.dark)} ), 0.72 ), door );
    diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.026, 0.035, 0.058 ), min( ring + near * max( 0.0, dx * hBox( vW.y, px.y, 0.0, min( 2.35, gh - 0.35 ) + px.y ) - door ) * float( kind < 1.5 ), 1.0 ) * 0.24 * uLines );
    hPane = pane; hWarm = step( r, warm ) * ( 0.75 + 0.4 * fract( r * 91.7 ) );
    if ( far > 0.0 ) { float e = exp2( ceil( log2( max( px.x, px.y ) * 1.3 ) ) ); /* panes too small to see: their mean would be a grey wall, so a few points of light stand for them */
      hWarm = mix( hWarm, step( 0.98 - 0.3 * warm, hRnd( vec3( floor( vW / e ), vK.z ) + vK.z * 7.0 ) ) * min( 0.75 / max( pane, 0.12 ), 4.5 ) * step( 0.02, pane ), far ); }
  } else if ( vM.w > 1.5 ) { // blind wall: a fine line per storey
    float up = ( vW.y - vN.z ) / vN.w, w = px.y / vN.w; if ( up > -0.5 && up < vM.w - 1.4 ) diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.026, 0.035, 0.058 ), 0.13 * uLines * ( 1.0 - smoothstep( 0.6, 1.4, abs( fract( up + 0.5 ) - 0.5 ) / w ) ) * ( 1.0 - smoothstep( 0.02, 0.1, w ) ) ); }
  }`;
const GLOW = /* glsl */`
  totalEmissiveRadiance += hPane * mix( diffuseColor.rgb * 0.22 * ( 1.0 - gEnv.y ), mix( vec3( 1.0, 0.72, 0.36 ), vec3( 1.0, 0.8, 0.52 ), hShop ) * 0.85, gEnv.y * hWarm );`;

/** one for all houses of all cities */
export const houseMaterial = (): Solid => solid({ key: 'house', cutaway: true, uniforms: EDGE, pars: `attribute vec4 aF; attribute vec4 aG; flat varying float vL;\n${PARS}\n${EDGE_PARS}`, vertex: VERTEX + EDGE_VERTEX, fragmentPars: `flat varying float vL;\n${PARS}\n${FRAGMENT}`, color: COLOR, glow: GLOW });
/** what has gone into the ground throws no shadow */
export const houseShadow = (): MeshDepthMaterial => shadowOf({ key: 'house', uniforms: { ...EDGE, uMap: MAP }, pars: `${EDGE_PARS}\nuniform float uMap;`, vertex: EDGE_VERTEX });
