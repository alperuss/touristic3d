/**
 * One material for the whole person: roughness and procedural detail per material id, and crisp paint (lips, iris, seams,
 * phone screen) computed from the rest position, so it never blurs however close the camera comes.
 */
import * as THREE from 'three';
import { extend } from '../../core/env';
import { ARM_BACK, ARM_DIR, ARM_THUMB, onHand, type Body } from './skeleton';
import { M, SHOE, type Look } from './body';
import { HAT } from './head';

const v3 = (a: readonly number[]) => new THREE.Vector3(a[0], a[1], a[2]);
const f = (n: number) => n.toFixed(5);

export function travellerMaterial(b: Body, c: Look): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 });
  const uniforms = {
    uSkin: { value: new THREE.Color(c.skin) }, uTrim: { value: new THREE.Color(c.shoeTrim) }, uLip: { value: new THREE.Color(c.lip) }, uIris: { value: new THREE.Color(c.iris) }, uHairC: { value: new THREE.Color(c.hair) },
    uEye: { value: v3(b.eye) }, uFem: { value: b.female ? 1 : 0 }, uSh: { value: v3(b.shoulder) }, uPhone: { value: v3(onHand(b, 0.075, -0.026, 0)) }, uHat: { value: v3(HAT.c) }, uHem: { value: b.female ? 0.135 : 0.05 },
  };
  return extend(mat, {
    key: 'traveller', uniforms,
    vertexPars: 'attribute vec4 aMat; varying vec3 vRest; flat varying float vMat;', vertex: 'vRest = position; vMat = aMat.x;',
    fragmentPars: /* glsl */`
      varying vec3 vRest; flat varying float vMat; uniform vec3 uTrim, uSkin, uLip, uIris, uHairC, uEye, uSh, uPhone, uHat; uniform float uFem, uHem;
      float tRough = 0.8, tMetal = 0.0, tBump = 0.0, tSkin = 0.0, tFuzz = 0.0; vec3 tGlow = vec3( 0.0 );
      float th1( vec3 p ){ p = fract( p * vec3( 0.1031, 0.1030, 0.0973 ) ); p += dot( p, p.yxz + 33.33 ); return fract( ( p.x + p.y ) * p.z ); }
      float tn( vec3 p ){ vec3 i = floor( p ), g = fract( p ); g = g * g * ( 3.0 - 2.0 * g );
        return mix( mix( mix( th1( i ), th1( i + vec3( 1, 0, 0 ) ), g.x ), mix( th1( i + vec3( 0, 1, 0 ) ), th1( i + vec3( 1, 1, 0 ) ), g.x ), g.y ),
                    mix( mix( th1( i + vec3( 0, 0, 1 ) ), th1( i + vec3( 1, 0, 1 ) ), g.x ), mix( th1( i + vec3( 0, 1, 1 ) ), th1( i + vec3( 1, 1, 1 ) ), g.x ), g.y ), g.z ); }
      float ln( float d, float w ){ float a = fwidth( d ) + 1e-6; return ( 1.0 - smoothstep( w, w + a * 1.2, abs( d ) ) ) * min( 1.0, w * 2.5 / a ); }
      float fill( float d ){ float a = fwidth( d ) + 1e-6; return smoothstep( -a, a, d ); }
      vec3 bumpN( vec3 N, vec3 vp, float h ){ vec3 sx = dFdx( vp ), sy = dFdy( vp ), r1 = cross( sy, N ), r2 = cross( N, sx ); float det = dot( sx, r1 ); vec3 g = sign( det ) * ( dFdx( h ) * r1 + dFdy( h ) * r2 ); return normalize( abs( det ) * N - g ); }
      void travellerPaint( inout vec3 c ){
        vec3 P = vRest; int id = int( vMat + 0.5 ); float px = length( fwidth( P ) ), fine = 1.0 - smoothstep( 0.0004, 0.0016, px ), mid = 1.0 - smoothstep( 0.002, 0.008, px ); float s = sign( P.x ), ax = abs( P.x );
        if( id == ${M.Skin} || id == ${M.Face} ){
          tRough = 0.56; tSkin = 1.0; c *= 0.965 + 0.07 * tn( P * 160.0 ); tBump = fine * 0.00004 * tn( P * 1400.0 );
          if( id == ${M.Face} && P.z < -0.03 ){
            float wl = mix( 0.0245, 0.0228, uFem ), q = clamp( 1.0 - ax * ax / ( wl * wl ), 0.0, 1.0 ), cy = 1.5402 + 0.0026 * ( 1.0 - q ) * ( 1.0 - q ), full = mix( 0.8, 1.1, uFem );
            float up = cy + full * 0.0064 * pow( q, 0.72 ) - 0.0013 * exp( -ax * ax / 0.0000085 ), lo = cy - full * 0.0082 * pow( q, 0.62 );
            float lips = fill( up - P.y ) * fill( P.y - lo ) * step( ax, wl ); c = mix( c, uLip * ( P.y > cy ? 0.86 : 1.06 ), lips * mix( 0.62, 0.86, uFem ) ); tRough = mix( tRough, 0.4, lips );
            c = mix( c, uLip * 0.22, ln( P.y - cy, 0.00055 ) * smoothstep( wl * 1.05, wl * 0.8, ax ) * 0.85 );
            float nz = exp( -pow( ( ax - 0.0056 ) / 0.0028, 2.0 ) - pow( ( P.y - 1.5642 ) / 0.0019, 2.0 ) ) * step( P.z, -0.088 ); c *= 1.0 - 0.75 * nz;
            // stubble: jaw, chin and upper lip
            float beard = ( 1.0 - uFem ) * smoothstep( 1.572, 1.55, P.y + 0.12 * max( 0.0, 0.052 - ax ) * step( 1.556, P.y ) - ax * 0.25 + 0.006 ) * ( 1.0 - lips ); c = mix( c, uHairC * 1.4 + 0.02, beard * ( 0.17 + 0.16 * fine * tn( P * 1500.0 ) ) );
            // brow strokes under the raised eyebrow
            float bx = clamp( ( ax - 0.0105 ) / 0.039, 0.0, 1.0 ), by = mix( 1.6238, 1.6242, bx ) + 0.0058 * sin( bx * 2.7 ), bw = mix( 0.0042, 0.0026, uFem ) * ( 1.0 - 0.6 * bx );
            float br = smoothstep( bw, bw * 0.2, abs( P.y - by ) ) * step( 0.0095, ax ) * smoothstep( 0.051, 0.045, ax ) * smoothstep( 0.0095, 0.013, ax ); br *= mix( 0.8, 0.45 + 0.55 * sin( ( P.x * s * 0.9 - P.y * 0.5 ) * 5200.0 ), fine * 0.6 ); c = mix( c, uHairC * 0.75, br * 0.7 );
            // soft shade in the upper eye socket
            vec2 e = ( vec2( ax, P.y ) - uEye.xy - vec2( 0.0, 0.0075 ) ) / vec2( 0.019, 0.0055 ); c *= 1.0 - 0.2 * exp( -dot( e, e ) );
          }
        } else if( id == ${M.Eye} ){
          vec3 q = normalize( P - vec3( s * uEye.x, uEye.yz ) ); float a = acos( clamp( -q.z, -1.0, 1.0 ) ), an = atan( q.y, q.x ); vec3 scl = vec3( 0.66, 0.63, 0.6 ) * mix( 1.0, 0.72, smoothstep( 0.55, 1.1, a ) );
          vec3 ir = uIris * ( 0.65 + 0.75 * smoothstep( 0.22, 0.52, a ) ) * ( 0.86 + 0.28 * tn( vec3( an * 9.0, a * 5.0, 3.0 ) ) ) * ( 1.0 + 0.5 * smoothstep( 0.2, -0.45, q.y ) );
          ir = mix( ir, uIris * 0.18, smoothstep( 0.52, 0.63, a ) ); c = mix( scl, ir, fill( 0.63 - a ) ); c = mix( c, vec3( 0.008 ), fill( 0.27 - a ) );
          c *= mix( 1.0, 0.5, smoothstep( 0.08, 0.38, q.y ) ); float hl = length( ( q.xy - vec2( -0.17, 0.2 ) ) / vec2( 1.0, 1.15 ) ); tGlow = vec3( 0.75 ) * fill( 0.062 - hl ) * ( 1.0 - gEnv.y * 0.6 ); tRough = 0.12;
        } else if( id == ${M.Linen} ){
          tRough = 0.9; tFuzz = 1.0; float u = P.x + P.z, slub = tn( vec3( u * 70.0, P.y * 1300.0, 1.0 ) ) * 0.5 + tn( vec3( u * 1300.0, P.y * 70.0, 2.0 ) ) * 0.5;
          c *= 1.0 + ( slub - 0.5 ) * 0.2 * fine; tBump = 0.0008 * tn( vec3( P.x * 46.0 + P.y * 20.0, P.y * 58.0, P.z * 46.0 ) ) + fine * 0.00012 * slub;
          float vy = mix( 1.335, 1.325, uFem ), v = ( P.y - vy ) * 0.44 - ax; if( P.z < -0.02 && P.y > vy - 0.01 && P.y < 1.52 ){ float k = fill( v ) * step( vy, P.y ); c = mix( c, uSkin * mix( 0.72, 0.95, smoothstep( 0.0, 0.012, v ) ), k ); tRough = mix( tRough, 0.55, k ); tSkin = k; tBump *= 1.0 - k; }
          float t = ( ax - uSh.x ) * ${f(ARM_DIR[0])} + ( P.y - uSh.y ) * ${f(ARM_DIR[1])}, arc = length( vec2( P.z - uSh.z, ( ax - uSh.x + P.y - uSh.y ) * 0.7071 ) ), seam = ln( t - 0.002, 0.0007 ) * step( arc, 0.076 ); float hem = ln( P.y - 0.862, 0.0006 ) * step( ax, 0.22 );
          float yoke = ln( P.y - 1.355 + P.x * P.x * 0.6, 0.0008 ) * step( 0.03, P.z ) * step( ax, uSh.x ); float k = max( max( seam, yoke ), hem * 0.7 ) * mid; c *= 1.0 - 0.34 * k;
        } else if( id == ${M.Chino} ){
          tRough = 0.86; tFuzz = 0.7; float tw = sin( ( P.y * 0.85 + ( P.x + P.z ) ) * 4200.0 ); c *= 1.0 + 0.06 * tw * fine; c *= 0.96 + 0.08 * tn( P * 34.0 ); tBump = 0.0007 * tn( vec3( P.x * 44.0, P.y * 40.0, P.z * 44.0 ) );
          float zc = mix( 0.012, 0.002, smoothstep( 0.35, 0.6, P.y ) ), outer = step( 0.09, ax ), sm = ln( P.z - zc, 0.0009 ) * step( P.y, 0.93 ); float crease = ln( P.y - uHem - 0.018, 0.0006 ) * ( 1.0 - uFem ); float pk = ln( ( P.z - zc ) + ( P.y - 0.885 ) * 0.32 + 0.018, 0.0009 ) * outer * step( 0.79, P.y );
          c *= 1.0 - 0.36 * max( max( sm, crease ), pk ) * mid;
        } else if( id == ${M.Rubber} ){ tRough = 0.62; if( P.y < 0.0024 ) c *= 0.8 + 0.2 * step( 0.4, fract( P.z * 90.0 + abs( fract( P.x * 60.0 ) - 0.5 ) * 0.8 ) );
        } else if( id == ${M.Canvas} ){
          // sneaker: heel counter, toe piece, eyelets and stitching in the frame of the foot
          vec3 q = vec3( ax, P.y, P.z ) - vec3( ${SHOE.o.map(f).join(',')} ); float s1 = dot( q, vec3( ${SHOE.n.map(f).join(',')} ) ), w = dot( q, vec3( ${SHOE.u.map(f).join(',')} ) ), hgt = P.y;
          float toe = s1 - 0.219 - 0.55 * abs( w - 0.004 ) * abs( w - 0.004 ) / 0.03 - ( hgt - 0.03 ) * 0.2, heel = 0.052 - s1 - 0.55 * ( hgt - 0.045 ), stay = min( min( s1 - 0.088, 0.172 - s1 ), 0.03 - abs( w ) ), tongue = min( min( s1 - 0.06, 0.166 - s1 ), 0.0125 + ( 0.166 - s1 ) * 0.04 - abs( w ) );
          float over = max( fill( toe ), fill( heel ) ); c = mix( c, c * 0.62, max( over, fill( stay ) * 0.8 ) ); c = mix( c, uTrim, over * uFem ); c = mix( c, c * 1.55 + 0.03, fill( tongue ) );
          c *= 1.0 - 0.4 * mid * max( max( ln( toe - 0.003, 0.0005 ), ln( heel - 0.003, 0.0005 ) ), ln( stay - 0.0025, 0.0005 ) * step( 0.0135, abs( w ) ) );
          tRough = 0.88; tFuzz = 0.5; c *= 1.0 + 0.12 * fine * ( sin( P.z * 3600.0 ) * sin( P.y * 3600.0 ) ); tBump = fine * 0.0001 * tn( P * 900.0 ) + 0.0006 * max( over, fill( stay ) ) * mid;
        } else if( id == ${M.Hair} ){
          // strands follow the comb: forward over the top, down and back at the sides
          vec3 q = P - vec3( 0.0, 1.62, 0.0 ); float an = atan( q.x, -q.z ), side = smoothstep( 0.035, 0.066, ax ) , sh = 1.0 - smoothstep( 0.0005, 0.002, px ), st;
          if( uFem > 0.5 ) st = tn( vec3( an * 46.0, P.y * 13.0, 4.0 ) ) * 0.55 + mix( 0.225, tn( vec3( an * 150.0, P.y * 20.0, 7.0 ) ) * 0.45, sh );
          else { float a1 = tn( vec3( P.x * 230.0 + P.z * 60.0, P.y * 40.0, P.z * 34.0 ) ), a2 = tn( vec3( ( P.z + P.y * 0.7 ) * 230.0, P.y * 46.0, 5.0 ) ), b1 = tn( vec3( P.x * 620.0 + P.z * 150.0, P.y * 90.0, P.z * 60.0 ) ), b2 = tn( vec3( ( P.z + P.y * 0.7 ) * 620.0, P.y * 90.0, 9.0 ) ); st = mix( a1, a2, side ) * 0.6 + mix( 0.2, mix( b1, b2, side ) * 0.4, sh ); }
          c *= 0.6 + 0.8 * st; tBump = sh * 0.0009 * st; tRough = 0.5 + 0.2 * st;
        } else if( id == ${M.Pack} ){ tRough = 0.62; tFuzz = 0.35; vec2 g = abs( fract( vec2( P.x + P.z * 0.4, P.y ) * 210.0 ) - 0.5 ); c *= 1.0 + 0.09 * fine * smoothstep( 0.42, 0.5, max( g.x, g.y ) ); tBump = 0.0011 * tn( P * vec3( 38.0, 30.0, 38.0 ) );
        } else if( id == ${M.Gloss} ){ tRough = 0.3; tMetal = smoothstep( 0.35, 0.5, min( c.r, c.b ) ) * 0.55;
        } else if( id == ${M.Leather} ){ tRough = 0.6; c *= 0.92 + 0.16 * tn( P * 420.0 ); tBump = fine * 0.0002 * tn( P * 900.0 );
        } else if( id == ${M.Straw} ){
          tRough = 0.82; vec3 q = P - uHat; q.yz = mat2( ${f(Math.cos(HAT.tilt))}, ${f(-Math.sin(HAT.tilt))}, ${f(Math.sin(HAT.tilt))}, ${f(Math.cos(HAT.tilt))} ) * q.yz; q.x /= 0.94; q.z /= 1.06; float r = length( q.xz ), a = atan( q.x, -q.z ), h = r > 0.0965 || q.y > 0.067 ? r : q.y + 0.2; float w1 = sin( h * 1900.0 ), w2 = sin( a * 190.0 + step( 0.0, w1 ) * 3.14159 ); c *= 0.95 + 0.13 * mid * w1 * 0.6 + 0.14 * fine * w2; tBump = mid * 0.00035 * w1; c *= 0.95 + 0.1 * tn( vec3( h * 260.0, a * 6.0, 1.0 ) );
        } else if( id == ${M.Screen} ){
          vec3 q = P - uPhone; vec2 uv = vec2( dot( q, vec3( ${ARM_THUMB.map(f).join(',')} ) ) / 0.0342, dot( q, vec3( ${ARM_DIR.map(f).join(',')} ) ) / 0.0735 ); // y up the screen
          vec3 m = vec3( 0.86, 0.87, 0.83 ); vec2 w = uv * vec2( 1.0, 2.15 ); float blk = step( 0.12, fract( w.x * 1.7 + w.y * 0.35 ) ) * step( 0.12, fract( w.y * 1.45 - w.x * 0.3 ) ); m = mix( vec3( 1.0 ), m, blk ); m = mix( m, vec3( 0.66, 0.82, 0.62 ), step( length( ( w - vec2( -0.65, 1.1 ) ) * vec2( 1.0, 0.8 ) ), 0.42 ) ); m = mix( m, vec3( 0.45, 0.74, 0.84 ), smoothstep( 0.0, 0.02, w.x * 0.6 + w.y * 0.35 - 0.95 ) );
          float rx = 0.34 * sin( w.y * 1.5 + 0.6 ); m = mix( m, vec3( 0.03, 0.34, 0.34 ), fill( 0.075 - abs( w.x - rx ) ) * step( -1.0, w.y ) * step( w.y, 1.25 ) ); float d0 = length( w - vec2( 0.34 * sin( 2.475 ), 1.25 ) ), d1 = length( w - vec2( 0.34 * sin( -0.9 ), -1.0 ) );
          m = mix( m, vec3( 0.72, 0.06, 0.03 ), fill( 0.17 - d0 ) ); m = mix( m, vec3( 1.0 ), fill( 0.07 - d0 ) ); m = mix( m, vec3( 1.0 ), fill( 0.17 - d1 ) ); m = mix( m, vec3( 0.02, 0.2, 0.6 ), fill( 0.12 - d1 ) );
          m = mix( m, vec3( 1.0 ), step( uv.y, -0.66 ) ); m = mix( m, vec3( 0.03, 0.34, 0.34 ), step( abs( uv.y + 0.84 ), 0.075 ) * step( abs( uv.x - 0.45 ), 0.36 ) ); m = mix( m, vec3( 0.25 ), step( abs( uv.y + 0.77 ), 0.02 ) * step( abs( uv.x + 0.45 ), 0.36 ) + step( abs( uv.y + 0.88 ), 0.012 ) * step( abs( uv.x + 0.5 ), 0.3 ) );
          c = m * 0.12; tGlow = m * mix( 0.62, 0.5, gEnv.y ); tRough = 0.15;
        }
      }`,
    color: 'travellerPaint( diffuseColor.rgb );',
    rough: 'roughnessFactor = tRough; metalnessFactor = tMetal;',
    normalFrag: 'if( tBump != 0.0 ) normal = bumpN( normal, -vViewPosition, tBump );',
    emissive: /* glsl */`
      totalEmissiveRadiance += tGlow;
      { vec3 L = normalize( ( viewMatrix * vec4( gSunDir, 0.0 ) ).xyz ), V = normalize( vViewPosition ); float nl = dot( normal, L ), nv = clamp( dot( normal, V ), 0.0, 1.0 );
        // light bleeding through skin at the edge of the shadow, and the bright fuzz of cloth against the light
        totalEmissiveRadiance += tSkin * diffuseColor.rgb * vec3( 0.55, 0.13, 0.07 ) * gSunCol * smoothstep( -0.45, 0.0, nl ) * smoothstep( 0.45, 0.0, nl ) * 0.24;
        totalEmissiveRadiance += ( tFuzz * 0.16 + tSkin * 0.1 ) * diffuseColor.rgb * gHorizon * pow( 1.0 - nv, 3.0 ) * ( 1.0 - gEnv.y * 0.7 ); }`,
  });
}
void ARM_BACK;
