/**
 * Global look: shared uniforms, aerial-perspective fog, sky dome, sun/moon and ambient light.
 * Import this module (it patches THREE.ShaderChunk) before creating any material.
 *
 * Every built-in three material automatically gets these uniforms (declared by the fog chunk):
 *   vec3 gSunDir      unit vector towards the sun (or moon at night)
 *   vec3 gSunCol      linear colour * intensity-ish (0..1) of the direct light
 *   vec3 gHorizon     horizon / fog colour ; vec3 gZenith
 *   vec4 gEnv         x = time (s), y = night 0..1, z = fog density, w = wind 0..1
 *   vec4 gFocus       xyz = world point that must stay visible, w = cutaway strength 0..1, -1 = camera among the passengers of a cabin
 *   vec4 gLamp[LAMPS], gLampCol[LAMPS]   nearest street lamps at night: head and reach (0 = off), colour; every lit material receives them (world/life/lamps.ts)
 * Custom ShaderMaterials add `...globalUniforms()` and `GLSL_GLOBALS` themselves.
 */
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from './math';

/** street lamps near the camera that light walls, trees and people */
export const LAMPS = 8;
export const G = {
  gLamp: new Float32Array(LAMPS * 4), gLampCol: new Float32Array(LAMPS * 4),
  gSunDir: new Float32Array([0.4, 0.8, 0.3]), gSunCol: new Float32Array([1, 0.95, 0.85]),
  gHorizon: new Float32Array([0.75, 0.83, 0.9]), gZenith: new Float32Array([0.2, 0.42, 0.75]),
  gEnv: new Float32Array([0, 0, 0.00011, 0.4]), gFocus: new Float32Array([0, -9999, 0, 0]),
};
export const globalUniforms = () => Object.fromEntries(Object.entries(G).map(([k, value]) => [k, { value }])) as Record<keyof typeof G, { value: Float32Array }>;
export const GLSL_GLOBALS = /* glsl */`
#ifndef G_DECL
#define G_DECL
uniform vec3 gSunDir; uniform vec3 gSunCol; uniform vec3 gHorizon; uniform vec3 gZenith; uniform vec4 gEnv; uniform vec4 gFocus;
#endif
`;
/** Fog colour along a view ray; the sky dome uses the same function, so far geometry melts into the sky. */
export const GLSL_ATMOS = /* glsl */`
#ifndef G_ATMOS
#define G_ATMOS
vec3 atmosColor(vec3 dir){
  float h = clamp(dir.y, 0.0, 1.0);
  vec3 c = mix(gHorizon, gZenith, 1.0 - exp(-h * 3.6));
  float s = max(dot(dir, gSunDir), 0.0);
  float low = 1.0 - smoothstep(0.02, 0.45, gSunDir.y);
  c += gSunCol * (pow(s, 6.0) * mix(0.05, 0.22, low) + pow(s, 48.0) * 0.18) * (1.0 - gEnv.y * 0.75);
  return c;
}
float fogAmount(vec3 cam, vec3 p){
  vec3 d = p - cam; float dist = length(d);
  // exponential height fog, scale height 420 m, integrated analytically along the ray
  float k = 1.0 / 420.0; float a = exp(-max(cam.y, 0.0) * k); float dy = d.y * k;
  float m = abs(dy) > 1e-3 ? (1.0 - exp(-dy)) / dy : 1.0;
  return 1.0 - exp(-gEnv.z * dist * a * m);
}
#endif
`;

let installed = false;
export function installAtmosphere() {
  if (installed) return; installed = true;
  const C = THREE.ShaderChunk as unknown as Record<string, string>;
  C.fog_pars_vertex = `varying vec3 vFogW;`;
  C.fog_vertex = /* glsl */`
    { vec4 fw = vec4( transformed, 1.0 );
      #ifdef USE_BATCHING
        fw = batchingMatrix * fw;
      #endif
      #ifdef USE_INSTANCING
        fw = instanceMatrix * fw;
      #endif
      vFogW = ( modelMatrix * fw ).xyz; }`;
  C.fog_pars_fragment = `varying vec3 vFogW;\n${GLSL_GLOBALS}\n${GLSL_ATMOS}`;
  C.fog_fragment = /* glsl */`
    { float fa = fogAmount( cameraPosition, vFogW );
      vec3 fd = normalize( vFogW - cameraPosition ); fd.y = max( fd.y, 0.0 );
      vec3 fc = atmosColor( fd );
      #ifdef TONE_MAPPING
        fc = toneMapping( fc );
      #endif
      gl_FragColor.rgb = mix( gl_FragColor.rgb, linearToOutputTexel( vec4( fc, 1.0 ) ).rgb, fa ); }`;
  // light of the street lamps, soft around the edges like the glow between two facades
  C.lights_pars_begin += `\nuniform vec4 gLamp[${LAMPS}]; uniform vec4 gLampCol[${LAMPS}];\n`;
  C.lights_fragment_end += /* glsl */`
    if ( gEnv.y > 0.2 ) { vec3 ln = inverseTransformDirection( normal, viewMatrix ), ls = vec3( 0.0 );
      for ( int i = 0; i < ${LAMPS}; i++ ) { float R = gLamp[ i ].w; vec3 d = gLamp[ i ].xyz - vFogW; float q = dot( d, d ) / max( R * R, 1e-4 ); if ( q >= 1.0 || R < 0.1 ) continue; ls += gLampCol[ i ].rgb * ( 1.0 - q ) * ( 1.0 - q ) * ( 0.3 + 0.7 * max( dot( ln, normalize( d ) ), 0.0 ) ); }
      reflectedLight.directDiffuse += ls * material.diffuseColor * 0.75; }`;
  // sprites are labels: they have no `transformed` and must stay readable in the haze
  const sp = THREE.ShaderLib.sprite; sp.vertexShader = sp.vertexShader.replace('#include <fog_vertex>', 'vFogW = cameraPosition;'); sp.fragmentShader = sp.fragmentShader.replace('#include <fog_fragment>', '');
  for (const lib of Object.values(THREE.ShaderLib)) Object.assign((lib as { uniforms: object }).uniforms, globalUniforms());
}
installAtmosphere();

/** Adds code to a built-in material. Hooks run in the standard shader after the named chunk. */
export function extend<T extends THREE.Material>(mat: T, o: { key: string; uniforms?: Record<string, THREE.IUniform>; vertexPars?: string; vertex?: string /* after begin_vertex: may edit `transformed` */; normal?: string /* after beginnormal_vertex: may edit objectNormal */; fragmentPars?: string; color?: string /* after color_fragment: edit diffuseColor */; rough?: string /* after metalnessmap_fragment: edit roughnessFactor, metalnessFactor */; normalFrag?: string /* after normal_fragment_maps: edit normal */; emissive?: string /* after emissivemap_fragment: edit totalEmissiveRadiance */; cutaway?: boolean }): T {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, globalUniforms(), o.uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${o.vertexPars ?? ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${o.normal ?? ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${o.vertex ?? ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${GLSL_GLOBALS}\n${o.cutaway ? GLSL_CUTAWAY : ''}\n${o.fragmentPars ?? ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${o.cutaway ? 'cutaway( vFogW );' : ''}\n${o.color ?? ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${o.rough ?? ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${o.normalFrag ?? ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${o.emissive ?? ''}`);
    if (o.cutaway) s.fragmentShader = s.fragmentShader.replace('#include <fog_pars_fragment>', '').replace('#include <common>', '#include <common>\n#include <fog_pars_fragment>');
  };
  mat.customProgramCacheKey = () => o.key;
  return mat;
}
/** Dithered hole between the camera and gFocus, so walls and trees never hide the traveller. */
export const GLSL_CUTAWAY = /* glsl */`
void cutaway( vec3 w ){
  if ( gFocus.w < 0.01 ) return;
  vec3 a = cameraPosition, ab = gFocus.xyz - a; float L = length( ab ); vec3 d = ab / L;
  float t = dot( w - a, d ); if ( t > L - 1.2 || t < 0.0 ) return;
  float r = length( w - a - d * t ), R = mix( 0.6, 3.4, clamp( t / L, 0.0, 1.0 ) ) * ( 0.6 + L * 0.02 );
  float k = ( 1.0 - smoothstep( R * 0.55, R, r ) ) * gFocus.w * 0.97;
  float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );
  if ( n < k ) discard;
}`;

// ---------------------------------------------------------------------------------------
type RGB = [number, number, number];
interface Key { e: number; zen: RGB; hor: RGB; sun: RGB; sunI: number; amb: number; sky: RGB; gnd: RGB; night: number; fog: number; exposure: number }
const hex = (h: number): RGB => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
/** Look keyed by sun elevation in degrees. */
const KEYS: Key[] = [
  // city night: the sky keeps a warm grey haze from the lamps below, and that haze is what lights streets and facades
  { e: -14, zen: hex(0x121a30), hor: hex(0x4a4a5c), sun: hex(0xc3c8d2), sunI: 0.7, amb: 1.75, sky: hex(0x857f82), gnd: hex(0x94704a), night: 1, fog: 1.0, exposure: 1.42 },
  { e: -5, zen: hex(0x1b284e), hor: hex(0x7a6470), sun: hex(0xb4b4c4), sunI: 0.6, amb: 1.5, sky: hex(0x84829a), gnd: hex(0x7e6248), night: 0.85, fog: 1.1, exposure: 1.24 },
  { e: 1, zen: hex(0x34508c), hor: hex(0xf0a070), sun: hex(0xff8a4a), sunI: 1.9, amb: 1.12, sky: hex(0xa3a2b8), gnd: hex(0x745a48), night: 0.35, fog: 1.2, exposure: 1.06 },
  { e: 9, zen: hex(0x3f6cae), hor: hex(0xf2cfa4), sun: hex(0xffbe7e), sunI: 3.1, amb: 1.12, sky: hex(0xb9c2d4), gnd: hex(0x9c8164), night: 0.04, fog: 1.1, exposure: 1.0 },
  { e: 24, zen: hex(0x2f6fc0), hor: hex(0xcfe0ec), sun: hex(0xffe6c0), sunI: 3.5, amb: 1.08, sky: hex(0xc2d2e6), gnd: hex(0xa39279), night: 0, fog: 0.9, exposure: 0.98 },
  { e: 70, zen: hex(0x2464b8), hor: hex(0xc0d9ec), sun: hex(0xfff4e2), sunI: 3.7, amb: 1.1, sky: hex(0xc4d6ea), gnd: hex(0xaa9c88), night: 0, fog: 0.8, exposure: 0.96 },
];
const mix3 = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Solar position for a local clock hour (lat/lon in degrees, tz in hours). */
export function sunPosition(hour: number, lat: number, lon: number, tz: number, dayOfYear: number) {
  const r = Math.PI / 180, g = (2 * Math.PI / 365) * (dayOfYear - 1 + (hour - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ha = ((hour * 60 + eq + 4 * lon - 60 * tz) / 4 - 180) * r;
  const el = Math.asin(Math.sin(lat * r) * Math.sin(dec) + Math.cos(lat * r) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat * r) - Math.tan(dec) * Math.cos(lat * r)) + Math.PI; // from north, clockwise
  return { elevation: el, azimuth: az };
}

export class Env {
  readonly group = new THREE.Group();
  readonly sun = new THREE.DirectionalLight(0xffffff, 3);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x888888, 1);
  readonly dome: THREE.Mesh;
  hour = 10; night = 0; elevation = 0.6; exposure = 1;
  /** half size in metres of the area covered by sun shadows; the app adapts it to the camera */
  shadowRadius = 90;
  private pmrem?: THREE.PMREMGenerator; private envRT?: THREE.WebGLRenderTarget; private envScene = new THREE.Scene(); private lastEnvHour = -99;

  constructor(readonly scene: THREE.Scene, private o: { lat: number; lon: number; tz: number; day?: number; shadowMap?: number } = { lat: 41.02, lon: 28.98, tz: 3 }) {
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: globalUniforms() as unknown as Record<string, THREE.IUniform>, toneMapped: true,
      vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * vec4( mat3( viewMatrix ) * position * 900.0, 1.0 ); gl_Position = p; }`,
      fragmentShader: /* glsl */`
        varying vec3 vD; ${GLSL_GLOBALS} ${GLSL_ATMOS}
        float h21( vec2 p ){ p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
        float vn( vec2 p ){ vec2 i = floor( p ), f = fract( p ); f = f*f*(3.0-2.0*f); return mix( mix( h21(i), h21(i+vec2(1,0)), f.x ), mix( h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x ), f.y ); }
        float fbm( vec2 p ){ float a = 0.5, s = 0.0; for( int i = 0; i < 5; i++ ){ s += a * vn( p ); p = mat2( 1.6, 1.2, -1.2, 1.6 ) * p; a *= 0.5; } return s; }
        void main(){
          vec3 d = normalize( vD ); vec3 c = atmosColor( d ); float night = gEnv.y;
          // sun / moon disc
          float s = dot( d, gSunDir );
          c += gSunCol * smoothstep( 0.99985, 0.99995, s ) * mix( 14.0, 1.6, night );
          // stars
          if( night > 0.3 && d.y > 0.0 ){ vec2 q = d.xz / ( d.y + 0.35 ) * 160.0; vec2 id = floor( q ); float r = h21( id ); vec2 o = fract( q ) - 0.5; c += vec3( 0.9, 0.95, 1.0 ) * step( 0.985, r ) * smoothstep( 0.12, 0.0, length( o ) ) * ( night - 0.3 ) * smoothstep( 0.02, 0.3, d.y ) * ( 0.6 + 0.4 * sin( gEnv.x * 2.0 + r * 80.0 ) ); }
          // fair-weather clouds
          if( d.y > 0.015 ){ vec2 uv = d.xz / ( d.y + 0.12 ) * 0.9 + gEnv.x * 0.0016; float n = fbm( uv * 1.5 ); float cov = smoothstep( 0.53, 0.78, n ); float lit = clamp( 0.55 + ( n - fbm( uv * 1.5 + gSunDir.xz * 0.16 ) ) * 3.0, 0.0, 1.0 );
            vec3 cc = mix( mix( gHorizon, gZenith, 0.35 ) * 0.92, vec3( 1.0 ) * dot( gHorizon, vec3( 0.34 ) ) * 0.72 + gSunCol * 0.42, lit ) * mix( 1.0, 0.22, night ); c = mix( c, cc, cov * smoothstep( 0.015, 0.2, d.y ) * 0.82 ); }
          if( d.y < 0.0 ) c = mix( c, gHorizon * 0.8, clamp( -d.y * 5.0, 0.0, 1.0 ) );
          gl_FragColor = vec4( c, 1.0 );
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
    this.dome.frustumCulled = false; this.dome.renderOrder = -1000;
    const n = o.shadowMap ?? 2048;
    this.sun.castShadow = n > 0; if (n) this.sun.shadow.mapSize.set(n, n);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.06;
    this.group.add(this.dome, this.sun, this.sun.target, this.hemi);
    scene.add(this.group);
    scene.fog = new THREE.FogExp2(0xffffff, 0.0001); // only enables the fog chunks; the numbers live in gEnv
    this.setHour(10);
  }

  /** local clock hour 0..24 */
  setHour(hour: number) {
    this.hour = ((hour % 24) + 24) % 24;
    const p = sunPosition(this.hour, this.o.lat, this.o.lon, this.o.tz, this.o.day ?? 140);
    this.elevation = p.elevation;
    const e = p.elevation * 180 / Math.PI;
    let i = 0; while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
    const a = KEYS[i], b = KEYS[i + 1], t = clamp((e - a.e) / (b.e - a.e), 0, 1);
    const isMoon = e < -3.2, az = isMoon ? p.azimuth + Math.PI : p.azimuth, el = isMoon ? 0.75 : Math.max(p.elevation, 0.035);
    G.gSunDir.set([Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)]);
    const sun = mix3(a.sun, b.sun, t), hor = mix3(a.hor, b.hor, t), zen = mix3(a.zen, b.zen, t);
    const cross = isMoon ? smoothstep(-3.2, -6, e) : smoothstep(-3.2, 0.5, e); // the light fades out while sun and moon swap
    const k = lerp(a.sunI, b.sunI, t) * cross;
    G.gSunCol.set(sun.map((v) => v * clamp(k / 3, 0, 1)));
    G.gHorizon.set(hor); G.gZenith.set(zen);
    this.night = lerp(a.night, b.night, t); G.gEnv[1] = this.night; G.gEnv[2] = 0.00011 * lerp(a.fog, b.fog, t);
    this.exposure = lerp(a.exposure, b.exposure, t);
    this.sun.color.setRGB(...sun); this.sun.intensity = k;
    this.hemi.color.setRGB(...mix3(a.sky, b.sky, t)); this.hemi.groundColor.setRGB(...mix3(a.gnd, b.gnd, t)); this.hemi.intensity = lerp(a.amb, b.amb, t);
  }

  /** Call every frame. `focus` = where the camera looks; shadows are centred there and snapped to texels to avoid shimmer. */
  update(time: number, focus: THREE.Vector3, renderer?: THREE.WebGLRenderer) {
    G.gEnv[0] = time;
    const d = new THREE.Vector3().fromArray(G.gSunDir), r = this.shadowRadius, cam = this.sun.shadow.camera;
    const texel = (2 * r) / this.sun.shadow.mapSize.x;
    const right = new THREE.Vector3(0, 1, 0).cross(d).normalize(), up = d.clone().cross(right);
    const u = Math.round(focus.dot(right) / texel) * texel, v = Math.round(focus.dot(up) / texel) * texel, w = focus.dot(d);
    const c = right.multiplyScalar(u).add(up.multiplyScalar(v)).addScaledVector(d, w);
    this.sun.target.position.copy(c); this.sun.position.copy(c).addScaledVector(d, r * 2 + 150);
    if (cam.right !== r) { cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.near = 1; cam.far = r * 4 + 300; cam.updateProjectionMatrix(); this.sun.shadow.normalBias = Math.max(0.03, texel * 0.9); }
    if (renderer) { renderer.toneMappingExposure = this.exposure; if (Math.abs(this.hour - this.lastEnvHour) > 0.2) this.bakeEnvMap(renderer); }
  }

  /** the picture of the sky for reflections is gone (lost context): paint it again */
  relight() { this.lastEnvHour = -99; this.pmrem = undefined; this.envRT = undefined; }
  dispose() { this.sun.dispose(); this.dome.geometry.dispose(); (this.dome.material as THREE.Material).dispose(); this.envRT?.dispose(); this.pmrem?.dispose(); this.envRT = this.pmrem = undefined; }
  /** Image-based light for glass, metal and water, taken from the sky dome itself. */
  bakeEnvMap(renderer: THREE.WebGLRenderer) {
    this.lastEnvHour = this.hour;
    this.pmrem ??= new THREE.PMREMGenerator(renderer);
    const m = (this.dome.material as THREE.ShaderMaterial).clone(); m.uniforms = globalUniforms() as never; m.toneMapped = false;
    const mesh = new THREE.Mesh(this.dome.geometry, m); mesh.frustumCulled = false;
    this.envScene.clear(); this.envScene.add(mesh);
    const rt = this.pmrem.fromScene(this.envScene, 0, 0.1, 2000);
    this.envRT?.dispose(); this.envRT = rt; this.scene.environment = rt.texture; this.scene.environmentIntensity = lerp(0.42, 0.55, this.night); m.dispose();
  }
}
