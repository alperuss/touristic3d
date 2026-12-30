/** Look of the far land and its coarse houses. Colours come from the same palette as the near ground, water from the same function as the near water. */
import * as THREE from 'three';
import { extend, GLSL_ATMOS } from '../../core/env';
import { Mat } from '../../contracts';
import type { StyleProfile } from '../../core/style';
import { palette, type GroundLook } from './look';
import { GLSL_WATER, waterUniforms } from './water-material';

const mean = (l: { hex: number; w: number }[] | undefined, skip: number) => { const s = [...(l ?? [])].sort((a, b) => b.w - a.w); return new THREE.Color(s.length ? s[skip % s.length].hex : 0x9a948b); };
/** Three roof colours for a town whose shader gives them 42, 24 and 34 % of all roofs: the two commonest ones, and a third that brings the mean to that of the detailed houses, so that the loaded part of a town does not stand out */
export function townRoofs(s: Pick<StyleProfile, 'pitched' | 'roofs' | 'flatRoofs'>): [THREE.Color, THREE.Color, THREE.Color] {
  const flat = s.flatRoofs ?? s.roofs, part = (l: { hex: number; w: number }[], k: number) => { const t = l.reduce((a, q) => a + q.w, 0) || 1; return l.map((q) => ({ c: new THREE.Color(q.hex), w: (k * q.w) / t })); }, all = [...part(s.roofs, s.pitched), ...part(flat, 1 - s.pitched)].sort((a, b) => b.w - a.w);
  const A = all[0]?.c ?? new THREE.Color(0x9a948b), B = all[1]?.c ?? A, m = all.reduce((o, q) => [o[0] + q.c.r * q.w, o[1] + q.c.g * q.w, o[2] + q.c.b * q.w], [0, 0, 0]), rest = (v: number, a: number, b: number) => Math.min(0.9, Math.max(0.03, (v - a * 0.42 - b * 0.24) / 0.34));
  // between the real roofs there are walls, yards and shade: without them a far town looks painted (the green roofs of Seoul)
  const dull = (c: THREE.Color) => { const l = c.r * 0.3 + c.g * 0.55 + c.b * 0.15; return c.lerp(new THREE.Color(l, l, l), 0.35); };
  return [dull(A.clone()), dull(B.clone()), dull(new THREE.Color().setRGB(rest(m[0], A.r, B.r), rest(m[1], A.g, B.g), rest(m[2], A.b, B.b)))];
}
export function backdropUniforms(look: GroundLook, style: StyleProfile, lat: number) {
  const P = palette(look), c = (m: number) => new THREE.Color(P[m]), [roofA, roofB, roofC] = townRoofs(style), snow = 5200 - Math.max(0, Math.abs(lat) - 25) * 105;
  return {
    ...waterUniforms(lat), uCover: { value: null as THREE.Texture | null }, uReach: { value: 24000 },
    uGrass: { value: c(Mat.Grass) }, uWood2: { value: c(Mat.Wood) }, uField: { value: c(Mat.Farmland) }, uBare: { value: c(Mat.Dirt).lerp(c(Mat.Rock), 0.5) }, uBase: { value: c(Mat.Base) }, uRoad: { value: c(Mat.Asphalt) },
    uRoofA: { value: roofA }, uRoofB: { value: roofB }, uRoofC: { value: roofC }, uWallA: { value: mean(style.walls, 0) }, uWallB: { value: mean(style.walls, 1) }, uWallC: { value: mean(style.walls, 2) }, uSnow: { value: Math.max(500, snow) },
  };
}
export type BackdropUniforms = ReturnType<typeof backdropUniforms>;

const COVER_V = /* glsl */`
uniform sampler2D uCover; uniform vec2 uCell;
float covered( ivec2 c ){ return texelFetch( uCover, ivec2( ( c.x % 256 + 256 ) % 256, ( c.y % 256 + 256 ) % 256 ), 0 ).r; }
`;
/** colour goes straight to the horizon at the rim, so the end of the world never shows */
const RIM = /* glsl */`#include <fog_fragment>
  { float rim = smoothstep( uReach * 0.72, uReach, length( vFogW.xz - cameraPosition.xz ) ); if ( rim > 0.0 ) { vec3 rd = normalize( vFogW - cameraPosition ); rd.y = max( rd.y, 0.0 ); vec3 rc = atmosColor( rd );
    #ifdef TONE_MAPPING
      rc = toneMapping( rc );
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, linearToOutputTexel( vec4( rc, 1.0 ) ).rgb, rim ); } }`;
function patch<T extends THREE.Material>(m: T, f: (s: { fragmentShader: string; vertexShader: string }) => void): T { const g = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { g.call(m, s, r); f(s); }; return m; }

/** @param cell z16 column and row of the patch corner, wrapped to 0..255; `map` see `Patch.map` */
export function landMaterial(u: BackdropUniforms, map: THREE.Texture, cell: THREE.Vector2): THREE.MeshStandardMaterial {
  return patch(extend(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
    key: 'far-land', uniforms: { ...u, uMap: { value: map }, uCell: { value: cell } } as unknown as Record<string, THREE.IUniform>,
    vertexPars: `attribute vec2 aUv; attribute float aSea; varying vec2 vT; varying float vSea; varying vec3 vUp; ${COVER_V}`,
    // under the detailed ground the far land dives, and stays joined to its visible part: no slit along the border
    vertex: /* glsl */`vT = aUv; vSea = aSea; vUp = normal; { vec2 c = aUv * 32.0 + uCell; ivec2 a = ivec2( floor( c - 0.01 ) ), b = ivec2( floor( c + 0.01 ) ); float k = min( min( covered( a ), covered( b ) ), min( covered( ivec2( a.x, b.y ) ), covered( ivec2( b.x, a.y ) ) ) ); transformed.y -= 45.0 * k; }`,
    fragmentPars: /* glsl */`${GLSL_ATMOS} ${GLSL_WATER} varying vec2 vT; varying float vSea; varying vec3 vUp; uniform sampler2D uMap; uniform sampler2D uCover; uniform sampler2D uNoise; uniform vec2 uCell; uniform float uReach; uniform float uSnow; uniform vec3 uGrass, uWood2, uField, uBare, uBase, uRoad, uRoofA, uRoofB, uRoofC;
      vec3 bWater; float bWet; vec3 bGlow;
      /** roofs and streets of a town: small grids turned per quarter; melts into its own mean where a house is less than a pixel */
      vec3 town( vec2 w, float F, float share ){
        vec2 q = floor( ( w + 60.0 * ( texture2D( uNoise, w / 2100.0 ).rg - 0.5 ) ) / 430.0 ); float a = wh12( q ) * 1.57; vec2 r = mat2( cos( a ), sin( a ), -sin( a ), cos( a ) ) * w; vec2 g = r / vec2( 21.0, 27.0 ), id = floor( g ), f = fract( g ); float h = wh12( id + q * 17.0 ), k = 1.0 - smoothstep( 0.22, 0.8, F / 21.0 ), k2 = 1.0 - smoothstep( 0.22, 0.8, F / 105.0 );
        vec3 avg = mix( uRoofA * 0.42 + uRoofB * 0.24 + uRoofC * 0.34, mix( uRoad, uBase, 0.62 ), 0.55 ); vec3 roof = h < 0.5 ? uRoofA : h < 0.77 ? uRoofB : uRoofC; roof *= 0.8 + 0.4 * fract( h * 57.0 );
        vec2 e = abs( f - 0.5 ); float gap = max( smoothstep( 0.36, 0.42, e.x ), smoothstep( 0.4, 0.45, e.y ) ); vec2 bl = abs( fract( g / vec2( 4.0, 2.0 ) ) - 0.5 ); float street = max( step( 0.455, bl.x ), step( 0.43, bl.y ) );
        roof *= 1.0 + 0.16 * sign( f.y - 0.5 ) * step( h, 0.77 ); vec3 c = mix( roof, mix( uBase * 0.72, uGrass * 0.85, step( 0.6, fract( h * 31.0 ) ) ), gap ); c = mix( c, mix( uRoad, uBase, 0.5 ) * 0.85, street );
        float b2 = wh12( floor( r / 105.0 ) + 3.0 ); return mix( avg * ( 1.0 + 0.3 * ( b2 - 0.5 ) * k2 ), c * ( 0.9 + 0.2 * b2 ), k ) * mix( 0.92, 1.0, share );
      }`,
    color: /* glsl */`
      if ( texture2D( uCover, ( vT * 32.0 + uCell ) / 256.0 ).r > 0.97 ) discard;
      vec2 bw = vFogW.xz; vec4 bm = texture2D( uMap, vT ); float bd = distance( vFogW, cameraPosition ), F = max( length( dFdx( bw ) ), length( dFdy( bw ) ) ), sd = ( bm.r * 255.0 - 128.0 ) * 2.0; vec4 n1 = texture2D( uNoise, bw / 1900.0 ), n2 = texture2D( uNoise, bw.yx / 310.0 ), n3 = texture2D( uNoise, bw / 53.0 );
      bWet = clamp( 0.5 - sd / max( F, 1.0 ), 0.0, 1.0 ); bWater = bWet > 0.0 ? waterColor( vFogW, clamp( -sd, 0.0, 60.0 ), 1.0 - smoothstep( 0.3, 0.7, vSea ), 0.0, uNoise ) : vec3( 0.0 );
      float slope = 1.0 - normalize( vUp ).y, tw = smoothstep( 0.3, 0.6, bm.g + 0.25 * ( n2.r - 0.5 ) ) * ( 1.0 - smoothstep( 0.05, 0.13, slope ) ) /* towns end where the cliff begins */, wood = smoothstep( 0.55, 0.85, bm.b + 0.22 * ( n2.r - 0.5 ) ), gras = smoothstep( 0.02, 0.4, bm.b ), field = smoothstep( 0.35, 0.65, bm.a );
      vec3 c = uBare * ( 0.86 + 0.3 * n2.r ); c = mix( c, uGrass * mix( 0.85, 1.12, n1.r ), gras * ( 0.55 + 0.45 * n2.r ) );
      { vec2 r = mat2( 0.86, 0.5, -0.5, 0.86 ) * bw / vec2( 190.0, 120.0 ); r.x += wh12( vec2( floor( r.y ), 3.0 ) ); float h = wh12( floor( r ) ), kf = 1.0 - smoothstep( 0.2, 0.8, F / 120.0 ); c = mix( c, mix( uField, h < 0.4 ? uGrass : uField * ( 0.75 + 0.6 * h ), kf * 0.8 ), field ); }
      { float cr = ( n3.b - 0.5 ) * ( 1.0 - smoothstep( 4.0, 30.0, F ) ); c = mix( c, uWood2 * ( 0.72 - 0.5 * cr + 0.4 * ( n2.r - 0.5 ) ), wood ); }
      c = mix( c, uBare * vec3( 0.86, 0.85, 0.86 ) * ( 0.8 + 0.4 * n2.r ), smoothstep( 0.16, 0.34, slope + 0.1 * ( n2.r - 0.5 ) ) * ( 1.0 - tw ) );
      c = mix( c, town( bw, F, bm.g ), tw ); if ( bWet <= 0.0 ) c = mix( c, vec3( 0.6, 0.52, 0.38 ), ( 1.0 - smoothstep( 3.0, 22.0, sd ) ) * 0.5 * ( 1.0 - tw ) * smoothstep( 0.5, 0.9, vSea ) );
      float sn = smoothstep( -0.12, 0.12, ( vFogW.y - uSnow ) / 1400.0 + 0.2 * ( n1.r - 0.5 ) + 0.12 * ( n2.r - 0.5 ) - max( slope - 0.22, 0.0 ) * 0.9 ) * step( 400.0, vFogW.y ); c = mix( c, vec3( 0.84, 0.88, 0.93 ), sn );
      diffuseColor.rgb = c;
      // lights: single lamps near by, a soft carpet far away, brighter towards busy quarters
      bGlow = vec3( 0.0 ); if ( gEnv.y > 0.02 && bWet < 1.0 ) { vec2 g = bw / 46.0, id = floor( g ); float h = wh12( id ), s = max( 2.2, F * 0.55 ); vec2 o = ( fract( g ) - 0.5 - ( vec2( fract( h * 91.0 ), fract( h * 37.0 ) ) - 0.5 ) * 0.6 ) * 46.0; float spot = exp( -dot( o, o ) / ( s * s ) ) * step( h, 0.62 ) * ( 0.5 + fract( h * 13.0 ) ), busy = 0.45 + 1.1 * smoothstep( 0.35, 0.75, n1.r ); vec3 tint = mix( vec3( 1.0, 0.56, 0.22 ), vec3( 1.0, 0.82, 0.58 ), fract( h * 7.0 ) );
        bGlow = tint * busy * ( mix( spot * 1.5 * min( 1.0, 14.0 / s ), 0.13, smoothstep( 14.0, 60.0, F ) ) + 0.03 ) * tw * gEnv.y; bGlow += vec3( 1.0, 0.7, 0.4 ) * spot * step( h, 0.03 ) * ( 1.0 - tw ) * ( 1.0 - wood ) * gEnv.y; }`,
    emissive: 'totalEmissiveRadiance += bGlow;',
  }), (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', '#include <opaque_fragment>\n gl_FragColor.rgb = mix( gl_FragColor.rgb, bWater, bWet );').replace('#include <fog_fragment>', RIM); });
}

/** instanced boxes; everything about a house is in two vec4 */
export function houseMaterial(u: BackdropUniforms): THREE.MeshStandardMaterial {
  return patch(extend(new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 }), {
    key: 'far-houses', uniforms: { ...u, uCell: { value: new THREE.Vector2() } } as unknown as Record<string, THREE.IUniform>,
    vertexPars: `attribute vec4 aAt; attribute vec4 aSize; attribute vec2 aCell; varying vec3 vL; flat varying float vSeed; flat varying float vTop; flat varying float vH; ${COVER_V} vec2 hTurn( vec2 p ){ float c = cos( aSize.z ), s = sin( aSize.z ); return vec2( c * p.x + s * p.y, -s * p.x + c * p.y ); }
      // the box has a roof and two walls; quarter turns bring the corner between the walls to the side of the eye
      vec2 hCorner( vec2 p ){ vec2 e = cameraPosition.xz - ( modelMatrix * vec4( aAt.xyz, 1.0 ) ).xz; float c = cos( aSize.z ), s = sin( aSize.z ); e = vec2( c * e.x - s * e.y, s * e.x + c * e.y ); return e.x > 0.0 ? ( e.y > 0.0 ? p : vec2( p.y, -p.x ) ) : ( e.y > 0.0 ? vec2( -p.y, p.x ) : -p ); }`,
    normal: 'objectNormal.xz = hTurn( hCorner( objectNormal.xz ) );',
    vertex: /* glsl */`{ float gone = covered( ivec2( floor( aCell ) ) ); vec3 q = position; q.xz = hCorner( q.xz ); q *= vec3( aSize.x, aAt.w, aSize.y ); vL = q; vH = aAt.w; vSeed = aSize.w; vTop = normal.y; if ( abs( hCorner( normal.xz ).x ) > 0.5 ) vL.x = vL.z; q.xz = hTurn( q.xz ); transformed = aAt.xyz + q; if ( gone > 0.5 ) transformed = vec3( 0.0, -9000.0, 0.0 ); }`,
    fragmentPars: `${GLSL_ATMOS} varying vec3 vL; flat varying float vSeed; flat varying float vTop; flat varying float vH; uniform float uReach; uniform vec3 uRoofA, uRoofB, uRoofC, uWallA, uWallB, uWallC; float hh( vec2 p ){ vec3 q = fract( vec3( p.xyx ) * 0.1031 ); q += dot( q, q.yzx + 33.33 ); return fract( ( q.x + q.y ) * q.z ); } vec3 hGlow;`,
    color: /* glsl */`
      float s2 = fract( vSeed * 47.3 ), s3 = fract( vSeed * 91.7 ); hGlow = vec3( 0.0 );
      if ( vTop > 0.5 ) diffuseColor.rgb = ( vH > 40.0 ? uRoofC : s2 < 0.5 ? uRoofA : s2 < 0.77 ? uRoofB : uRoofC ) * ( 0.8 + 0.35 * s3 );
      else { vec2 g = vec2( vL.x / 2.8, vL.y / 3.1 ), f = fwidth( g ), id = floor( g ); vec2 e = abs( fract( g ) - 0.5 ); float k = 1.0 - smoothstep( 0.3, 0.9, max( f.x, f.y ) ), win = step( e.x, 0.21 ) * step( e.y, 0.27 ); vec3 w = ( s2 < 0.45 ? uWallA : s2 < 0.75 ? uWallB : uWallC ) * ( 0.86 + 0.2 * s3 );
        diffuseColor.rgb = w * mix( 0.8, 1.0 - 0.72 * win, k ); float on = step( hh( id + vSeed * 311.0 ), 0.3 ); hGlow = ( s2 < 0.7 ? vec3( 1.0, 0.56, 0.22 ) : vec3( 1.0, 0.78, 0.5 ) ) * gEnv.y * mix( 0.025 + 0.6 * step( 0.76, s3 ) * s2, win * on * 0.95, k ); }`,
    emissive: 'totalEmissiveRadiance += hGlow;',
  }), (s) => { s.fragmentShader = s.fragmentShader.replace('#include <fog_fragment>', RIM); });
}
