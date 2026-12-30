/** Calm flat colour with very slow broad changes and a soft lighter band along the shore; at night dark with a hint of the sky. One shader for near and far water. */
import * as THREE from 'three';
import { extend } from '../../core/env';
import { blend, C } from '../kit';

const v = (h: number) => { const c = new THREE.Color(h); return `vec3( ${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)} )`; };
const TONE = /* glsl */`
  { vec2 p = vFogW.xz; float t = gEnv.x, a = sin( p.x * 0.0061 + 1.7 * sin( p.y * 0.0043 + t * 0.021 ) + t * 0.03 ) * sin( p.y * 0.0078 + 1.3 * sin( p.x * 0.0039 - t * 0.017 ) );
    vec3 w = mix( ${v(C.deep)}, ${v(C.water)}, 0.66 + 0.34 * a ); float up = clamp( normalize( cameraPosition - vFogW ).y, 0.0, 1.0 ); w = mix( w, ${v(blend(C.water, C.glass, 0.6))}, pow( 1.0 - up, 5.0 ) * 0.5 * ( 1.0 - gEnv.y ) );
    diffuseColor.rgb = mix( w, ${v(blend(C.water, C.white, 0.42))}, vBand * vBand ) * ( 1.0 - 0.45 * gEnv.y ); vUp = up; }`;
export function waterMaterial(band: boolean): THREE.MeshLambertMaterial {
  const m = extend(new THREE.MeshLambertMaterial(), { key: 'land water', vertexPars: 'attribute vec4 aBand; varying float vBand;', normal: 'objectNormal = vec3( 0.0, 1.0, 0.0 );', vertex: 'vBand = aBand.x;', fragmentPars: 'varying float vBand; float vUp;', color: TONE, emissive: 'totalEmissiveRadiance += gHorizon * pow( 1.0 - vUp, 3.0 ) * 0.35 * gEnv.y;' });
  m.blending = THREE.CustomBlending; m.blendSrc = THREE.OneFactor; m.blendDst = THREE.ZeroFactor; // covers what is below, as usual; written like this the shore needs no program of its own
  // bands of two shores may lie over each other: the lighter one counts, whatever the order
  if (band) { m.blendEquation = THREE.MaxEquation; m.blendDst = THREE.OneFactor; m.depthWrite = false; m.polygonOffset = true; m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -2; }
  return m;
}
