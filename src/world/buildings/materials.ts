/** Shared materials: `shell` (walls and roofs, near and far variant) and `kit` (instanced relief). */
import * as THREE from 'three';
import { extend } from '../../core/env';
import type { Palette } from './facade';
import { FACADE, NOISE, OPENINGS, PALETTES, SURFACES } from './glsl';

const vecs = (n: number) => Array.from({ length: n }, () => new THREE.Vector3(0.5, 0.5, 0.5));
/** regional look (set by setLook) and uKit = centre x,z of the relief and its radius for important and for small parts */
export const looks = { uSign: { value: null as THREE.Texture | null }, uAspect: { value: new Float32Array(32) }, uTrim: { value: vecs(16) }, uShut: { value: vecs(8) }, uDoor: { value: vecs(8) }, uAwn: { value: vecs(8) }, uKit: { value: new THREE.Vector4(0, 0, 0, 0) }, /** 1 = the camera is inside a house */ uWithin: { value: 0 } };
export function setLook(p: Palette, sign: THREE.Texture, aspect: Float32Array) {
  const c = new THREE.Color(), put = (u: { value: THREE.Vector3[] }, l: number[]) => u.value.forEach((v, i) => { c.set(l[i % l.length]); v.set(c.r, c.g, c.b); }); put(looks.uTrim, p.trim); put(looks.uShut, p.shut); put(looks.uDoor, p.door); put(looks.uAwn, p.awn); looks.uSign.value = sign; looks.uAspect.value.set(aspect);
}

/** adds the light hooks extend() has no slot for: analytic self shadow, occlusion of indirect light, own reflections */
function lit<T extends THREE.Material>(m: T): T {
  const base = m.onBeforeCompile, chunk = THREE.ShaderChunk.lights_fragment_begin.replaceAll('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= bS.sun;');
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', chunk).replace('#include <lights_fragment_maps>', /* glsl */`#include <lights_fragment_maps>
      #if defined( RE_IndirectDiffuse )
        irradiance *= bS.ao;
      #endif
      #if defined( RE_IndirectSpecular )
        radiance *= bS.env * bS.ao;
      #endif`);
  };
  return m;
}
if (!THREE.ShaderChunk.lights_fragment_begin.includes('getDirectionalLightInfo( directionalLight, directLight );')) console.warn('buildings: three.js light chunk changed, self shadows are off');

const NORMAL = /* glsl */`{ vec3 n = bS.n; if( dot( bS.bump, bS.bump ) > 1e-6 ){ vec3 t = abs( n.y ) > 0.98 ? vec3( 1, 0, 0 ) : normalize( vec3( n.z, 0.0, -n.x ) ), b = cross( n, t ); n = normalize( n + t * bS.bump.x + b * bS.bump.y ); } normal = normalize( ( viewMatrix * vec4( n, 0.0 ) ).xyz ); }`;

export const shell = lit(extend(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
    key: 'bld-shell', cutaway: true, uniforms: looks as unknown as Record<string, THREE.IUniform>,
    vertexPars: `attribute uvec4 aA; attribute uvec4 aB; attribute vec2 aUv; uniform vec4 uKit; flat varying uvec4 vA; flat varying uvec4 vB; varying vec2 vP; varying vec3 vNw;`,
    vertex: `vA = aA; vB = aB; if( ( aB.w & 0x80000000u ) != 0u ){ vB.yzw = uvec3( 0u ); if( distance( vec2( aB.y & 0xffffu, aB.y >> 16 ) * 0.01 - 327.0 + modelMatrix[3].xz, uKit.xy ) <= uKit.z ) transformed = vec3( 0.0, -1000.0, 0.0 ); } vP = vec2( aUv.x / 50.0, aUv.y / 50.0 + 300.0 ); vNw = normal;`,
    fragmentPars: `flat varying uvec4 vA; flat varying uvec4 vB; varying vec2 vP; varying vec3 vNw;\n${PALETTES}\n${NOISE}\n${SURFACES}\n${OPENINGS}\n${FACADE}\nSurf bS;`,
    color: /* glsl */`{ vec2 fw = max( fwidth( vP ), vec2( 1e-4 ) ); vec3 N = normalize( vNw ); bS.sun = 1.0; bS.ao = 1.0; bS.env = 1.0; bS.emit = vec3( 0.0 ); bS.n = N;
      uint m = vA.x >> 24; if( m >= 16u ) roofSurface( m, vP, fw, srgb( vA.x ), float( vB.x >> 24 ) / 255.0, bS ); else if( abs( N.y ) > 0.9 ){ wallSurface( m, vP, fw, srgb( vA.x ), 0.3, -50.0, 0.0, vec2( 3.0 ), bS ); } else facade( bS, vP, fw, N );
      diffuseColor.rgb = bS.alb; }`,
    rough: `roughnessFactor = bS.rough; metalnessFactor = bS.metal;`, normalFrag: NORMAL, emissive: `totalEmissiveRadiance += bS.emit;`,
  }));

// --- instanced boxes and cylinders ----------------------------------------------------------
const KIT_VERT = /* glsl */`
attribute vec3 iPos; attribute vec4 iRot; attribute vec4 iSize; attribute vec4 iCol; uniform float uWithin;
vec3 kitTurn( vec3 q ){ q = vec3( q.x, q.y * iRot.z - q.z * iRot.w, q.y * iRot.w + q.z * iRot.z ); return vec3( iRot.x * q.x - iRot.y * q.z, q.y, iRot.y * q.x + iRot.x * q.z ); }
vec3 kitPos( vec3 p ){ return iPos + kitTurn( p * iSize.xyz * 0.004 ); }
`;
const KIT_FRAG = /* glsl */`
uniform sampler2D uSign; uniform float uAspect[32];
varying vec3 vL; flat varying vec3 vS; flat varying vec4 vC; flat varying int vK; varying vec3 vLn; flat varying vec4 vR; Surf bS; float bA = 1.0;
vec3 kitTurn( vec3 q ){ q = vec3( q.x, q.y * vR.z - q.z * vR.w, q.y * vR.w + q.z * vR.z ); return vec3( vR.x * q.x - vR.y * q.z, q.y, vR.y * q.x + vR.x * q.z ); }
void kitShade( bool cyl ){
  vec3 q = vL - vec3( 0.0, vS.y * 0.5, vS.z * 0.5 ), hs = vS * 0.5, ln = normalize( vLn ), an = abs( ln ), base = pow( vC.rgb / 255.0, vec3( 2.2 ) ); float par = vC.a;
  vec2 fp = max( vec2( length( fwidth( q ) ) ), 1e-4 ); float f = fp.x, k1 = 1.0 - smoothstep( 0.004, 0.02, f );
  vec2 p, ph; bool front = false; if( an.z > 0.7 ){ p = vec2( q.x * sign( ln.z ), q.y ); ph = hs.xy; front = ln.z > 0.0; } else if( an.x > 0.7 ){ p = vec2( -q.z * sign( ln.x ), q.y ); ph = hs.zy; } else { p = vec2( q.x, -q.z ); ph = hs.xz; }
  if( cyl ){ p = vec2( atan( q.x, q.z ) * hs.x, an.y > 0.7 ? length( q.xz ) : q.y ); ph = vec2( 3.2 * hs.x, hs.y ); }
  bS.alb = base; bS.rough = 0.8; bS.metal = 0.0; bS.emit = vec3( 0.0 ); bS.sun = 1.0; bS.ao = 1.0; bS.env = 1.0; bS.bump = vec2( 0.0 ); int k = vK; float night = smoothstep( 0.15, 0.7, gEnv.y );
  // softly rounded edges
  vec2 d = ph - abs( p ); if( !cyl && k != 5 && k != 17 ){ float bv = min( 0.012, min( hs.x, min( hs.y, hs.z ) ) * 0.5 ); vec2 t = smoothstep( vec2( bv ), vec2( 0.0 ), d ) * k1; bS.bump = sign( p ) * t * 0.7; bS.alb *= 1.0 + 0.06 * max( t.x, t.y ); }
  float n1 = f < 0.1 ? vnoise( ( p + vFogW.xz * 0.37 ) * 3.0 ) : 0.5; vec2 wp = p + ph;
  if( k == 0 ){ bS.alb *= 0.95 + 0.1 * n1; }
  else if( k == 1 || k == 13 ){ bS.alb *= 0.9 + 0.16 * n1; bS.rough = 0.88; if( k1 > 0.0 ) bS.alb *= 1.0 + k1 * 0.1 * ( vnoise( p * 60.0 ) - 0.5 ); if( !cyl && hs.x > 1.0 && k == 1 && ph.x == hs.x ) bS.alb *= 1.0 - 0.35 * pulse( wp.x, 1.15, 0.008, fp.x ); }
  else if( k == 2 || k == 19 ){ bS.rough = 0.42; bS.metal = 0.35; bS.alb *= 0.9 + 0.16 * n1; }
  else if( k == 3 ){ float bd = 0.055; bool in_ = d.x > bd && d.y > bd && abs( abs( p.y ) - 0.0 ) > bd * 0.5; float y = fract( p.y / 0.052 ), kk = 1.0 - smoothstep( 0.012, 0.04, f ); bS.rough = 0.6; if( in_ && an.z > 0.7 ){ bS.alb *= mix( 0.78, 0.55 + 0.55 * y, kk ); bS.bump.y += kk * 0.5; } else bS.alb *= 0.98; }
  else if( k == 4 || k == 22 ){ bS.rough = 0.95; float fold = sin( vL.x * 9.0 ) * 0.04; bS.bump.x += fold; if( k == 4 ) bS.alb = mix( bS.alb, vec3( 0.80, 0.76, 0.66 ), pulse( vL.x + hs.x, 0.44, 0.22, fp.x ) ); if( par > 0.5 && !cyl ){ float sc = 0.05 - abs( fract( ( vL.x + hs.x ) / 0.22 ) - 0.5 ) * 0.1; if( vL.y < sc && k1 > 0.2 ) discard; } if( ln.y < -0.5 ) bS.alb *= 0.75; bS.emit = base * 0.05 * ( 1.0 - night ) * step( ln.y, -0.5 ) * gSunCol; }
  else if( k == 5 ){ // wrought iron
    if( an.y > 0.7 || ln.z < -0.5 && vS.z > 0.1 ) discard;
    float px = wp.x; float bar = pulse( px + 0.007, 0.115, 0.016, max( fp.x, 0.001 ) ), y = wp.y; bar = max( bar, max( 1.0 - smoothstep( 0.012, 0.012 + f, abs( y - 0.07 ) ), 1.0 - smoothstep( 0.012, 0.012 + f, abs( y - ph.y * 2.0 + 0.16 ) ) ) );
    if( f < 0.02 ){ vec2 c = vec2( fract( px / 0.23 ) * 0.23 - 0.115, y - ph.y * 0.92 ); bar = max( bar, 1.0 - smoothstep( 0.009, 0.009 + f, abs( length( c ) - 0.055 ) ) ); }
    float dth = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
    #ifdef KIT_A2C
    bar = clamp( bar * mix( 1.0, 1.7, smoothstep( 0.01, 0.05, f ) ), 0.0, 1.0 ); if( bar < 0.1 ) discard; bA = bar;
    #else
    if( bar < mix( 0.5, dth * 0.96 + 0.02, smoothstep( 0.004, 0.012, f ) ) ) discard;
    #endif
    bS.rough = 0.45; bS.metal = 0.3; }
  else if( k == 6 ){ // shop sign
    bool vert = par > 15.5; int id = int( par + 0.5 ); float th = vert ? min( ph.x * 1.25, 0.6 ) : ph.y * 1.24, asp = uAspect[ id & 31 ], room = ( vert ? ph.y : ph.x ) * 2.0 - 0.24; th = min( th, room / asp ); float edge = min( d.x, d.y ), ink = 0.0;
    if( an.z > 0.7 && ( front || vert ) ){ vec2 t = vert ? vec2( p.x / ( th * 1.333 ) + 0.5, 0.5 - p.y / ( th * 10.667 ) ) : vec2( p.x / ( th * 10.667 ) + 0.5, 0.5 - p.y / ( th * 1.333 ) ); if( t.x > 0.0 && t.x < 1.0 && t.y > 0.0 && t.y < 1.0 ){ vec2 a = vert ? vec2( ( float( id - 16 ) + t.x ) / 16.0, 0.5 + t.y * 0.5 ) : vec2( ( float( id & 1 ) + t.x ) * 0.5, ( float( id >> 1 ) + t.y ) / 16.0 ); a.y = 1.0 - a.y; ink = texture( uSign, a ).r; } if( edge > 0.03 && edge < 0.045 && k1 > 0.0 ) ink = max( ink, 0.35 * k1 ); }
    vec3 tc = luma( base ) > 0.45 ? vec3( 0.03, 0.035, 0.04 ) : vec3( 0.9, 0.86, 0.76 ); bS.alb = mix( base, tc, ink ); bS.rough = 0.5; bS.emit = ( mix( base * 0.55, tc * 1.25, ink ) ) * night * ( an.z > 0.7 ? 1.0 : 0.1 ); }
  else if( k == 7 || k == 10 ){ bS.rough = 0.12; bS.alb = base * 0.5; if( k == 10 && ln.y > 0.5 ){ float g = max( pulse( wp.x, 0.95, 0.03, fp.x ), pulse( wp.y, 0.16, 0.012, fp.y ) ); bS.alb = mix( base, vec3( 0.35 ), g * 0.7 ); } if( min( d.x, d.y ) < 0.04 ){ bS.alb = vec3( 0.3 ); bS.rough = 0.5; } }
  else if( k == 8 ){ bS.rough = 0.55; if( front ){ vec2 c = p - vec2( -ph.x * 0.28, 0.0 ); float r = length( c ), R = ph.y * 0.78; if( r < R ){ float g = pulse( r, 0.035, 0.014, f ); bS.alb = mix( base * 0.28, base * 0.8, g ); if( r < R * 0.24 ) bS.alb = base * 0.7; } else if( p.x > ph.x * 0.42 ) bS.alb *= 1.0 - 0.35 * pulse( p.y + 9.0, 0.05, 0.02, fp.y ); } else if( an.y < 0.5 ) bS.alb *= 1.0 - 0.25 * pulse( p.y + 9.0, 0.06, 0.02, fp.y ); bS.alb *= 0.92 + 0.12 * n1; }
  else if( k == 9 ){ float g = pulse( wp.x, 0.13, 0.012, fp.x ); bS.alb *= ( 1.0 - 0.45 * g ) * ( 0.88 + 0.2 * vnoise( vec2( p.x * 30.0, p.y * 2.0 ) ) ); if( cyl ) bS.alb *= 1.0 - 0.4 * pulse( wp.y, 0.6, 0.03, fp.y ); }
  else if( k == 12 ){ vec3 w = vL * 14.0 + par; float a = vnoise( w.xy + w.z ), b = vnoise( w.zy * 1.7 + 31.0 ); float e = min( min( d.x, d.y ), 0.1 ); if( e < 0.07 * a && k1 > 0.1 ) discard; bS.alb = base * ( 0.45 + 0.95 * a * b * 1.6 ); if( base.r > base.g ) bS.alb = b > 0.52 ? base * 1.2 : vec3( 0.05, 0.11, 0.03 ) * ( 0.6 + a ); bS.bump = vec2( a - 0.5, b - 0.5 ) * 1.6; bS.rough = 0.95; }
  else if( k == 14 ){ bS.rough = 0.95; bS.alb = mix( base, vec3( 0.75 ), 0.3 + 0.4 * fract( par * 0.13 ) ); bS.bump.x = sin( p.x * 30.0 ) * 0.12; }
  else if( k == 15 ){ bS.emit = base * ( 0.05 + 2.4 * night ); bS.alb = vec3( 0.7 ); if( an.y > 0.7 || min( d.x, d.y ) < 0.012 ){ bS.emit *= 0.05; bS.alb = vec3( 0.03 ); } }
  else if( k == 16 ){ bS.alb *= ( 0.85 + 0.3 * hf( vec2( floor( vL.z / 0.38 ), 4.0 ) ) ) * ( 1.0 - 0.4 * pulse( vL.z, 0.38, 0.03, f ) ); }
  else if( k == 17 ){ if( an.y > 0.7 || ln.z < -0.5 && vS.z > 0.1 ) discard; float dth = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ); 
    #ifdef KIT_A2C
    bA = 0.5;
    #else
    if( dth > 0.42 ) discard;
    #endif
    bS.alb = base * 0.5; bS.rough = 0.12; }
  else if( k == 18 ){ vec2 B = vec2( 0.235, 0.076 ); float row = floor( wp.y / B.y ), x = wp.x + mod( row, 2.0 ) * 0.117, j = 1.0 - ( 1.0 - pulse( x, B.x, 0.011, fp.x ) ) * ( 1.0 - pulse( wp.y, B.y, 0.011, fp.y ) ); bS.alb = mix( base * ( 0.8 + 0.4 * hf( vec2( floor( x / B.x ), row ) ) ), vec3( 0.42, 0.39, 0.34 ), j * 0.6 ); }
  else if( k == 21 ){ bS.alb *= 0.85 + 0.3 * n1; }
  // sky occlusion next to the wall
  if( !cyl ) bS.ao = mix( 0.78, 1.0, smoothstep( 0.0, 0.25, vL.z ) ) * ( ln.y < -0.5 ? 0.7 : 1.0 );
  vec3 t = an.y > 0.7 ? vec3( 1, 0, 0 ) : an.x > 0.7 ? vec3( 0, 0, -sign( ln.x ) ) : vec3( sign( ln.z ), 0, 0 ), b = an.y > 0.7 ? vec3( 0, 0, -1 ) : vec3( 0, 1, 0 ); if( cyl ) t = vec3( ln.z, 0.0, -ln.x ); bS.n = normalize( kitTurn( normalize( ln + t * bS.bump.x + b * bS.bump.y ) ) ); bS.bump = vec2( 0.0 );
}
`;
function kitMaterial(cyl: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); if (!cyl) { m.alphaToCoverage = true; m.defines = { ...m.defines, KIT_A2C: '' }; }
  return lit(extend(m, {
    key: `bld-kit-${cyl ? 'cyl' : 'box'}`, cutaway: true, uniforms: looks as unknown as Record<string, THREE.IUniform>,
    vertexPars: `${KIT_VERT}\nvarying vec3 vL; flat varying vec3 vS; flat varying vec4 vC; flat varying int vK; varying vec3 vLn; flat varying vec4 vR;`,
    normal: `objectNormal = kitTurn( normal );`, vertex: `transformed = kitPos( position ); /* walls are open from inside: their sills and cornices would hang in the air */ if( uWithin > 0.5 && dot( cameraPosition - ( modelMatrix * vec4( iPos, 1.0 ) ).xyz, kitTurn( vec3( 0.0, 0.0, 1.0 ) ) ) < 0.0 ) transformed = iPos; vS = iSize.xyz * 0.004; vL = position * vS; vC = iCol; vK = int( iSize.w + 0.5 ); vLn = normal; vR = iRot;`,
    fragmentPars: `${PALETTES}\n${NOISE}\nstruct Surf { vec3 alb; vec2 bump; vec3 n; float rough; float metal; vec3 emit; float sun; float ao; float env; };\n${KIT_FRAG}`,
    color: `kitShade( ${cyl} ); diffuseColor = vec4( bS.alb, bA );`, rough: `roughnessFactor = bS.rough; metalnessFactor = bS.metal;`, normalFrag: NORMAL, emissive: `totalEmissiveRadiance += bS.emit;`,
  }));
}
export const kitBox = kitMaterial(false), kitCyl = kitMaterial(true);
/** railings use alpha to coverage, which needs a multisampled target; without one they are dithered */
export function setMsaa(on: boolean) { if (kitBox.alphaToCoverage === on) return; kitBox.alphaToCoverage = on; if (on) kitBox.defines!.KIT_A2C = ''; else delete kitBox.defines!.KIT_A2C; kitBox.needsUpdate = true; }
/** shadow pass of the relief; thin railings and glass do not cast */
export const kitDepth = (() => { const m = new THREE.MeshDepthMaterial(); m.onBeforeCompile = (s) => { s.uniforms.uWithin = looks.uWithin; s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${KIT_VERT}`).replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed = kitPos( position ); if( uWithin > 0.5 || iSize.w > 4.5 && iSize.w < 5.5 || iSize.w > 16.5 && iSize.w < 17.5 ) transformed = iPos;`); }; m.customProgramCacheKey = () => 'bld-kit-depth'; return m; })();

export const unitBox = (() => { const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0.5); g.deleteAttribute('uv'); return g; })();
export const unitCyl = (() => { const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1); g.translate(0, 0.5, 0.5); g.deleteAttribute('uv'); return g; })();
