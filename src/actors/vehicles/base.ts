/**
 * Shared vehicle parts: interface, materials, destination displays, wheels, people, door leaves and path following.
 * Build recipe for a vehicle:
 *   const mats = new VehicleMaterials({ accent }); const g = new Geo(mirror); ...draw into g...; new THREE.Mesh(g.build(), mats.solid)
 * One Geo per moving part keeps the draw calls low. See bus.ts for a complete example.
 */
import * as THREE from 'three';
import { extend, G } from '../../core/env';
import { clamp, lerp, rng, smooth, type PathPoint, type Polyline3 } from '../../core/math';
import type { VehicleKind, VehicleSpec } from '../../contracts';
import type { StyleProfile } from '../../core/style';
import { Geo, Lamp, Pat, roundRect, surf, type Surf, type V2, type V3 } from './kit';
export * from './kit';

// ---------------------------------------------------------------------------------------
// Interface
// ---------------------------------------------------------------------------------------
export interface VehicleState { braking?: boolean; indicator?: -1 | 0 | 1; night?: number; interior?: boolean /* camera is inside */; speed?: number }
export interface VehicleOptions { style: StyleProfile; color: string; textColor: string; mirror: boolean; seed: number }
export interface Vehicle {
  readonly kind: VehicleKind; readonly spec: VehicleSpec; readonly group: THREE.Group;
  /** centre at arc length s; axles follow the path */
  place(path: Polyline3, s: number): void;
  setDoors(open: number, side: 1 | -1): void;
  setSigns(ref: string, headsign: string, color: string, textColor: string): void;
  setNextStop(name: string): void;
  setState(o: VehicleState): void;
  setPassengers(seed: number, load: number): void;
  /** local point (as in VehicleSpec, already mirrored if the vehicle is) -> world */
  toWorld(local: readonly [number, number, number], out: THREE.Vector3): THREE.Vector3;
  headingAt(localZ: number): number;
  update(dt: number, time: number): void;
  dispose(): void;
}
/** VehicleSpec with doors, reader, ride position and eye flipped to the left side. */
export function mirrorSpec(s: VehicleSpec): VehicleSpec {
  const f = (p: readonly [number, number, number]): [number, number, number] => [-p[0], p[1], p[2]];
  return { ...s, reader: s.reader && f(s.reader), ride: { ...s.ride, pos: f(s.ride.pos), heading: -s.ride.heading }, fpsEye: f(s.fpsEye) };
}

// ---------------------------------------------------------------------------------------
// Common surfaces
// ---------------------------------------------------------------------------------------
export const S = {
  rubber: surf(0x17181a, 0.85), tyre: surf(0x1c1d1f, 0.92, 0, { pat: Pat.Tread }), black: surf(0x101113, 0.35), blackMatt: surf(0x1b1c1e, 0.8), under: surf(0x141516, 0.95, 0, { occ: 0.25 }),
  gloss: surf(0x0b0c0e, 0.08), steel: surf(0xb9bdc1, 0.32, 0.85), alu: surf(0xc9ccd0, 0.42, 0.7), chrome: surf(0xdfe3e6, 0.12, 1), darkSteel: surf(0x4c5054, 0.5, 0.6), rim: surf(0xaeb3b8, 0.38, 0.75),
  head: surf(0xfff3da, 0.15, 0, { lamp: Lamp.Head }), drl: surf(0xf4f8ff, 0.2, 0, { lamp: Lamp.Drl }), tail: surf(0xb01418, 0.18, 0, { lamp: Lamp.Tail }), brake: surf(0xc0161a, 0.18, 0, { lamp: Lamp.Brake }),
  indL: surf(0xff8a10, 0.2, 0, { lamp: Lamp.IndL }), indR: surf(0xff8a10, 0.2, 0, { lamp: Lamp.IndR }), reverse: surf(0xe9edf0, 0.2, 0, { lamp: Lamp.Reverse }), marker: surf(0xffb040, 0.3, 0, { lamp: Lamp.Marker }), markerRed: surf(0xff3020, 0.3, 0, { lamp: Lamp.Marker }), markerWhite: surf(0xffffff, 0.3, 0, { lamp: Lamp.Marker }),
};
/** interior variant of a surface: dimmer sky light, lit by the cabin lamps */
export const inside = (s: Surf, occ = 0.55): Surf => ({ ...s, inside: true, occ });

// ---------------------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------------------
const SURF_VERT = /* glsl */`attribute vec4 aSurf; varying vec3 vSurf; flat varying int vCode; varying vec3 vLP; varying vec3 vLN;`;
const SURF_VERT_MAIN = /* glsl */`vSurf = aSurf.xyz; vCode = int( aSurf.w * 255.0 + 0.5 ); vLP = position; vLN = normal;`;
const SURF_FRAG = /* glsl */`
varying vec3 vSurf; flat varying int vCode; varying vec3 vLP; varying vec3 vLN; uniform vec3 uCabin; uniform vec3 uAccent; uniform vec4 uSweep; uniform vec3 uRear; float sRough = 1.0;
float sHash( vec2 p ){ p = fract( p * vec2( 127.34, 311.7 ) ); p += dot( p, p + 34.5 ); return fract( p.x * p.y ); }
// antialiased line pattern: 1 inside the first fraction k of every period
float sLine( float x, float k ){ float w = max( fwidth( x ), 1e-4 ), f = fract( x ); float a = smoothstep( 0.0, w, f ) - smoothstep( k, k + w, f ); return mix( a, k, clamp( w * 2.0 - 0.5, 0.0, 1.0 ) ); }
vec3 surfacePattern( int id, vec3 c ){
  vec3 a = abs( vLN ); vec2 q = a.y > max( a.x, a.z ) ? vLP.xz : a.x > a.z ? vLP.zy : vLP.xy;
  if ( id == 16 ) { // seat fabric: woven ground with small two-tone darts
    vec2 g = q * 13.0; g.x += 0.5 * mod( floor( g.y ), 2.0 ); vec2 i = floor( g ), f = fract( g ) - 0.5; float r = sHash( i + 3.0 ), w = max( fwidth( g.x ), fwidth( g.y ) );
    float d = abs( f.x * ( r > 0.5 ? 1.0 : -1.0 ) + f.y * 0.9 ) - 0.09, m = ( 1.0 - smoothstep( 0.0, w + 0.02, d ) ) * step( abs( f.y ), 0.34 ) * step( 0.32, r );
    c = mix( c, r > 0.72 ? uAccent : c * 1.9 + 0.05, m * 0.85 * ( 1.0 - smoothstep( 0.4, 1.2, w ) ) );
    c *= 0.93 + 0.12 * sLine( ( q.x + q.y ) * 260.0, 0.5 ) * ( 1.0 - clamp( fwidth( q.x * 260.0 ), 0.0, 1.0 ) );
  } else if ( id == 17 ) { // speckled vinyl floor
    vec2 g = q * 90.0, fw = fwidth( g ); float w = max( fw.x, fw.y ), r = sHash( floor( g ) ); c *= 1.0 + ( step( 0.88, r ) * 0.32 - step( r, 0.12 ) * 0.2 ) * ( 1.0 - smoothstep( 0.5, 1.6, w ) );
  } else if ( id == 18 ) { c *= 0.62 + 0.55 * sLine( q.x * 40.0, 0.55 ); // ribbed rubber
  } else if ( id == 19 ) { float r = sHash( vec2( floor( q.y * 420.0 ), 1.0 ) ); sRough = 0.8 + 0.5 * r; c *= 0.96 + 0.07 * r;
  } else if ( id == 20 ) { vec2 g = q * 55.0; g.x += 0.5 * mod( floor( g.y ), 2.0 ); vec2 f = fract( g ) - 0.5, fw = fwidth( q ) * 55.0; float w = max( fw.x, fw.y ); c *= mix( 0.35 + 0.65 * smoothstep( 0.26, 0.26 + w, length( f ) ), 0.78, clamp( w * 1.6 - 0.4, 0.0, 1.0 ) );
  } else if ( id == 21 ) { c *= 0.25 + 0.95 * sLine( q.y * 26.0, 0.55 );
  } else if ( id == 22 ) { c *= 0.8 + 0.2 * sLine( vLP.x * 34.0, 0.7 );
  } else if ( id == 23 ) { float n = sHash( vec2( floor( q.y * 11.0 ), 2.0 ) ); c *= 0.86 + 0.2 * n + 0.1 * sin( q.x * 30.0 + n * 40.0 + sin( q.y * 90.0 ) * 0.6 );
  } else if ( id == 24 ) { vec2 g = q * 120.0; c *= 0.78 + 0.22 * sLine( g.x + g.y, 0.5 ) + 0.1 * sLine( g.x - g.y, 0.5 );
  } else if ( id == 25 && uSweep.w > 0.5 ) { float s = vLP.z - uSweep.x - uSweep.y * vLP.y, w = max( fwidth( s ), 1e-4 ), W = uSweep.z;
    c = mix( c, uRear, smoothstep( 0.0, w, s ) ); c = mix( c, uAccent, smoothstep( 0.0, w, s ) - smoothstep( W, W + w, s ) ); c = mix( c, uAccent, 0.75 * ( smoothstep( W * 1.7, W * 1.7 + w, s ) - smoothstep( W * 2.0, W * 2.0 + w, s ) ) ); }
  return c;
}`;
/** Adds the aSurf shading (roughness, metalness, occlusion, lamps, patterns, cabin light) to a standard material. */
export function surfaceMaterial(m: THREE.MeshStandardMaterial, o: { key: string; uniforms: Record<string, THREE.IUniform>; vertexPars?: string; vertex?: string; normal?: string; fragmentPars?: string; lamps: string /* GLSL float expression for lamp `id` */ }): THREE.MeshStandardMaterial {
  extend(m, {
    key: 'veh-' + o.key, uniforms: o.uniforms, vertexPars: SURF_VERT + (o.vertexPars ?? ''), vertex: SURF_VERT_MAIN + (o.vertex ?? ''), normal: o.normal,
    fragmentPars: SURF_FRAG + (o.fragmentPars ?? ''),
    color: `int sid = vCode & 31; if ( sid > 25 && gFocus.w < -0.5 && length( vViewPosition ) < 0.85 + 0.2 * fract( 52.98 * fract( dot( gl_FragCoord.xy, vec2( 0.0671, 0.00584 ) ) ) ) ) discard; /* no head of a fellow passenger right in front of the lens */ if ( sid > 15 ) diffuseColor.rgb = surfacePattern( sid, diffuseColor.rgb );`,
    rough: `roughnessFactor = clamp( vSurf.x * sRough, 0.04, 1.0 ); metalnessFactor = vSurf.y;`,
    emissive: `if ( sid > 0 && sid < 16 ) totalEmissiveRadiance += vColor.rgb * ( ${o.lamps} ); if ( ( vCode & 32 ) != 0 ) totalEmissiveRadiance += diffuseColor.rgb * uCabin * ( 0.72 + 0.28 * vLN.y ) * ( 1.0 - metalnessFactor * 0.6 );`,
  });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => { base.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', `#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= vSurf.z; reflectedLight.indirectSpecular *= vSurf.z * vSurf.z * ( sid == 25 || ( vCode & 64 ) != 0 ? 1.3 : vSurf.x < 0.1 ? 2.2 : 1.0 ); // lacquer, dark glass`); };
  return m;
}
const GLASS_FRAG = /* glsl */`varying vec3 vSurf; flat varying int vCode; varying vec3 vLP; varying vec3 vLN; uniform vec3 uCabin;`;
/** Tinted glass: single transparent pass, reflections grow towards grazing angles. aSurf.z = opacity of the tint. */
export function glassMaterial(m: THREE.MeshStandardMaterial, uniforms: Record<string, THREE.IUniform>, key = 'glass', extra: { vertexPars?: string; vertex?: string } = {}) {
  extend(m, { key: 'veh-' + key, uniforms, vertexPars: SURF_VERT + (extra.vertexPars ?? ''), vertex: SURF_VERT_MAIN + (extra.vertex ?? ''), fragmentPars: GLASS_FRAG, rough: `roughnessFactor = vSurf.x; metalnessFactor = 0.0;` });
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    base.call(m, s, r);
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', /* glsl */`
      { float fr = pow( 1.0 - saturate( dot( normal, normalize( vViewPosition ) ) ), 4.0 ); float inn = gl_FrontFacing ? 1.0 : 0.3; // seen from inside the tint nearly disappears
        vec3 sp = totalSpecular * inn * ( 1.0 + fr * 1.5 ); float a = clamp( vSurf.z * ( gl_FrontFacing ? 1.0 : 0.38 ) + ( 0.04 + 0.6 * fr ) * inn, 0.0, 1.0 ); diffuseColor.a = a;
        outgoingLight = totalDiffuse * 0.6 + sp / max( a, 0.12 ); }
      #include <opaque_fragment>`);
  };
  m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; return m;
}

export interface LampState { night: number; braking: boolean; indicator: -1 | 0 | 1; doors: number; stop: boolean; cabin: number }
/** The materials of one vehicle. Programs are shared between vehicles, uniforms are not. */
export class VehicleMaterials {
  readonly lamp = new Float32Array(16); readonly cabin = new THREE.Color(0, 0, 0); readonly accent: THREE.Color;
  readonly solid: THREE.MeshStandardMaterial; readonly glass: THREE.MeshStandardMaterial; readonly people: THREE.MeshStandardMaterial; readonly beam: THREE.MeshBasicMaterial;
  /** night stays NaN until setState names one: the lamps then follow the sky */
  readonly lamps: LampState = { night: NaN, braking: false, indicator: 0, doors: 0, stop: false, cabin: 1 };
  /** sweep: [z at y=0, dz/dy, ribbon width]: behind that slanted line Pat.Livery surfaces turn to `rear`, the ribbon is `accent` */
  constructor(o: { accent?: number; rear?: number; sweep?: V3 } = {}) {
    this.accent = new THREE.Color(o.accent ?? 0x1f9e9a); const sw = o.sweep;
    const u = { uLamp: { value: this.lamp }, uCabin: { value: this.cabin }, uAccent: { value: this.accent }, uRear: { value: new THREE.Color(o.rear ?? 0xffffff) }, uSweep: { value: new THREE.Vector4(sw?.[0] ?? 0, sw?.[1] ?? 0, sw?.[2] ?? 0, sw ? 1 : 0) } }, pars = 'uniform float uLamp[16];';
    this.solid = surfaceMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, shadowSide: THREE.DoubleSide }), { key: 'solid', uniforms: u, fragmentPars: pars, lamps: 'uLamp[ sid ]' });
    this.people = surfaceMaterial(new THREE.MeshStandardMaterial({ vertexColors: true }), { key: 'people', uniforms: u, fragmentPars: pars, lamps: '0.0', vertexPars: PAL_PARS, vertex: PAL_MAIN });
    this.glass = glassMaterial(new THREE.MeshStandardMaterial({ vertexColors: true }), u);
    this.beam = beamMaterial(); this.updateLamps(0);
  }
  /** call every frame with the running time (indicators blink) */
  updateLamps(time: number) {
    const s = this.lamps, n = Number.isNaN(s.night) ? G.gEnv[1] : s.night, L = this.lamp, blink = time % 0.8 < 0.44 ? 1 : 0;
    L[Lamp.Head] = lerp(0.02, 5.5, n); L[Lamp.Drl] = lerp(1.1, 2.4, n); L[Lamp.Tail] = lerp(0.12, 0.95, n) + (s.braking ? 1.1 : 0); L[Lamp.Brake] = s.braking ? 2.4 : 0.06; // stronger reds would bleach in the tone curve
    L[Lamp.IndL] = s.indicator === -1 ? blink * 1.9 : 0.03; L[Lamp.IndR] = s.indicator === 1 ? blink * 1.9 : 0.03;
    L[Lamp.Cabin] = lerp(0.55, 1.7, n) * s.cabin; L[Lamp.Screen] = 1; L[Lamp.Door] = s.doors > 0.01 ? 2.2 : 0.05; L[Lamp.Reverse] = 0; L[Lamp.Marker] = lerp(0.03, 1.1, n); L[Lamp.Stop] = s.stop ? 3 : 0.1; L[Lamp.Sign] = lerp(0.25, 1.5, n); L[Lamp.Window] = 25 * n;
    // by day the cabin light is what comes in through the windows, at night the ceiling strips
    const d = lerp(0.42, 0.85, n) * s.cabin; this.cabin.setRGB(d, d * lerp(1, 0.95, n), d * lerp(1.02, 0.84, n));
  }
  dispose() { for (const m of [this.solid, this.glass, this.people, this.beam]) m.dispose(); }
}

/** Per-instance palette: iPal = skin, top, bottom, hair as 0xRRGGBB floats. Used by people inside vehicles and by riders. */
export const PAL_PARS = /* glsl */`attribute vec4 iPal; vec3 palColor( float v ){ vec3 c = vec3( floor( v / 65536.0 ), floor( mod( v, 65536.0 ) / 256.0 ), mod( v, 256.0 ) ) / 255.0; return pow( c, vec3( 2.2 ) ); }`;
export const PAL_MAIN = /* glsl */`{ int pid = vCode & 31; if ( pid > 25 && pid < 30 ) vColor.rgb *= palColor( iPal[ pid - 26 ] ); }`;

/** Soft contact shadow under a vehicle: grounds it where the sun shadow map ends. Geometry from blobGeometry(). */
export function blobMaterial(): THREE.MeshBasicMaterial {
  return extend(new THREE.MeshBasicMaterial({ color: 0x07090c, transparent: true, depthWrite: false }), { key: 'veh-blob', vertexPars: 'attribute vec2 aUv; varying vec2 vBeam;', vertex: 'vBeam = aUv;', fragmentPars: 'varying vec2 vBeam;',
    color: /* glsl */`{ vec2 q = abs( vBeam * 2.0 - 1.0 ); diffuseColor.a = 0.62 * ( 1.0 - smoothstep( 0.35, 1.0, q.x ) ) * ( 1.0 - smoothstep( 0.72, 1.0, q.y ) ) * mix( 1.0, 0.6, gEnv.y ); }` });
}
export function blobGeometry(width: number, length: number): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), w = width * 0.68, l = length * 0.55, y = 0.022; g.setAttribute('position', new THREE.Float32BufferAttribute([-w, y, l, w, y, l, w, y, -l, -w, y, -l], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3));
  g.setAttribute('aUv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2)); g.setIndex([0, 1, 2, 0, 2, 3]); return g;
}

/** Light pool of the headlights on the road: additive, only visible at night. Geometry from beamGeometry(). */
export function beamMaterial(instanced = false): THREE.MeshBasicMaterial {
  void instanced;
  const m = new THREE.MeshBasicMaterial({ color: 0xffe2b0, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: true });
  return extend(m, { key: 'veh-beam', vertexPars: 'attribute vec2 aUv; varying vec2 vBeam;', vertex: 'vBeam = aUv;', fragmentPars: 'varying vec2 vBeam;',
    color: /* glsl */`{ float y = vBeam.y, x = vBeam.x * 2.0 - 1.0, w = 0.2 + 0.25 * y, c = 0.36 * ( 1.0 - y * 0.6 ); float a = exp( - pow( ( x - c ) / w, 2.0 ) ) + exp( - pow( ( x + c ) / w, 2.0 ) ); a *= smoothstep( 0.0, 0.16, y ) * pow( 1.0 - y, 1.5 ) * smoothstep( 1.0, 0.6, abs( x ) ); diffuseColor.rgb *= 0.34 * a * gEnv.y; diffuseColor.a = 1.0; if ( gEnv.y < 0.02 ) discard; }` });
}
/** flat trapezoid on the road in front of a vehicle whose nose is at z = -front */
export function beamGeometry(front: number, width: number, length = 11): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), nx = 6, nz = 5, p: number[] = [], n: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / nz; p.push((u - 0.5) * width * lerp(1.5, 3.8, v), 0.035, -front - length * v); n.push(0, 1, 0); uv.push(u, v); if (i < nx && j < nz) { const a = j * (nx + 1) + i, b = a + 1, c = b + nx + 1, d = a + nx + 1; idx.push(a, b, c, a, c, d); } }
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); return g;
}

// ---------------------------------------------------------------------------------------
// Displays: LED matrix signs and small TFT screens on one canvas atlas per vehicle (1 texture, 1 draw call)
// ---------------------------------------------------------------------------------------
export interface SignRegion { x: number; y: number; w: number; h: number; led: boolean }
const FONT = '"Noto Sans","Noto Sans CJK SC","Noto Sans JP","Noto Sans Arabic",system-ui,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
const AMBER = '#ffa630';
interface LedRow { region: string; ref: string; text: string; refBack?: string; color: string; scroll: number; wide: number }
/**
 * Regions are given in pixels. A `led` region is one pixel per diode: 24-28 rows read well in every script, the shader draws
 * the round dots. Any other region is a normal screen: draw on `ctx` with paint().
 */
export class SignAtlas {
  readonly canvas: HTMLCanvasElement; readonly ctx: CanvasRenderingContext2D; readonly texture: THREE.CanvasTexture; readonly material: THREE.MeshStandardMaterial; readonly regions: Record<string, SignRegion> = {};
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private led: number[] = []; private idx: number[] = []; private rows: LedRow[] = []; private tick = 0;
  constructor(readonly w: number, readonly h: number, regions: Record<string, SignRegion>, readonly mirror = false) {
    this.canvas = document.createElement('canvas'); this.canvas.width = w; this.canvas.height = h; this.ctx = this.canvas.getContext('2d')!; this.ctx.fillStyle = '#000'; this.ctx.fillRect(0, 0, w, h); Object.assign(this.regions, regions);
    this.texture = new THREE.CanvasTexture(this.canvas); this.texture.colorSpace = THREE.SRGBColorSpace; this.texture.anisotropy = 4;
    this.material = extend(new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.12, metalness: 0 }), {
      key: 'veh-sign', uniforms: { uSign: { value: this.texture }, uSize: { value: new THREE.Vector2(w, h) } },
      vertexPars: 'attribute vec2 aUv; attribute float aLed; varying vec2 vSUv; varying float vLed;', vertex: 'vSUv = aUv; vLed = aLed;', fragmentPars: 'uniform sampler2D uSign; uniform vec2 uSize; varying vec2 vSUv; varying float vLed;',
      emissive: /* glsl */`{ vec3 t = texture2D( uSign, vSUv ).rgb; vec2 p = vSUv * uSize; float fw = max( length( dFdx( p ) ), length( dFdy( p ) ) );
        if ( vLed > 0.5 ) { vec2 c = floor( p ) + 0.5; float d = length( p - c ), k = 1.0 - smoothstep( 0.22, 0.62, fw ); vec3 q = textureLod( uSign, c / uSize, 0.0 ).rgb; vec3 dots = q * smoothstep( 0.5, 0.5 - max( fw, 0.12 ), d ) * 1.75 + vec3( 0.012, 0.01, 0.008 ) * smoothstep( 0.42, 0.3, d ); t = mix( t * 1.1, dots, k ); totalEmissiveRadiance += t * mix( 1.7, 1.5, gEnv.y ); }
        else totalEmissiveRadiance += t * mix( 0.95, 0.8, gEnv.y ); }`,
    });
  }
  /**
   * Adds a screen: centre, size, direction the screen looks at (horizontal) and tilt (radians, > 0 looks down).
   * `curve` = sagitta in metres for signs behind a bowed windscreen. Coordinates are those of the unmirrored model.
   */
  quad(region: string, at: V3, w: number, h: number, face: 'front' | 'back' | 'right' | 'left', o: { tilt?: number; curve?: number; scaleX?: number } = {}) {
    const m = this.mirror, r = this.regions[region]; let dir: V3 = face === 'front' ? [0, 0, -1] : face === 'back' ? [0, 0, 1] : face === 'right' ? [1, 0, 0] : [-1, 0, 0]; if (m) dir = [-dir[0], 0, dir[2]];
    const c: V3 = [m ? -at[0] : at[0], at[1], at[2]], rx = dir[2], rz = -dir[0]; // reader's right hand = up x dir
    const n = o.curve ? 8 : 1, base = this.pos.length / 3, ct = Math.cos(o.tilt ?? 0), st = Math.sin(o.tilt ?? 0);
    for (let i = 0; i <= n; i++) for (const v of [0, 1]) {
      const u = i / n, a = (u - 0.5) * w, b = (v - 0.5) * h, dep = (o.curve ?? 0) * (1 - (2 * u - 1) ** 2) + b * st;
      this.pos.push(c[0] + rx * a + dir[0] * dep, c[1] + b * ct, c[2] + rz * a + dir[2] * dep); const sl = -(o.curve ?? 0) * 4 * (2 * u - 1) / w * -1; this.nor.push(dir[0] * ct + rx * sl, -st, dir[2] * ct + rz * sl);
      this.uv.push((r.x + u * r.w) / this.w, 1 - (r.y + (1 - v) * r.h) / this.h); this.led.push(r.led ? 1 : 0);
    }
    for (let i = 0; i < n; i++) { const a = base + i * 2; this.idx.push(a, a + 2, a + 3, a, a + 3, a + 1); }
  }
  /** all quads added so far as one mesh geometry */
  build(): THREE.BufferGeometry { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3)); g.setAttribute('aUv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('aLed', new THREE.Float32BufferAttribute(this.led, 1)); g.setIndex(this.idx); this.pos = []; this.nor = []; this.uv = []; this.led = []; this.idx = []; return g; }
  /** Line number and destination in amber (or `color`) diodes; long names scroll. refBack = coloured box behind the number. */
  ledText(region: string, ref: string, text: string, o: { color?: string; refBack?: string; refColor?: string } = {}) {
    this.rows = this.rows.filter((r) => r.region !== region); const row: LedRow = { region, ref, text, color: o.color ?? AMBER, refBack: o.refBack, scroll: 0, wide: 0 }; this.rows.push(row); this.drawRow(row, o.refColor); this.texture.needsUpdate = true;
  }
  private font(px: number, weight = 700) { return `${weight} ${px}px ${FONT}`; }
  private drawRow(r: LedRow, refColor?: string) {
    const R = this.regions[r.region], c = this.ctx, h = R.h; c.save(); c.beginPath(); c.rect(R.x, R.y, R.w, h); c.clip(); c.fillStyle = '#000'; c.fillRect(R.x, R.y, R.w, h);
    c.textBaseline = 'alphabetic'; c.direction = 'ltr'; const px = Math.floor(h * 0.98), base = R.y + h - Math.round(h * 0.16); let x = R.x + 1;
    if (r.ref) {
      c.font = this.font(px, 800); let w = c.measureText(r.ref).width; const max = r.text ? R.w * 0.36 : R.w - 4, k = Math.min(1, max / w); w *= k;
      if (!r.text) x = R.x + (R.w - w) / 2;
      if (r.refBack) { c.fillStyle = r.refBack; c.fillRect(x, R.y, w + 4, h); }
      c.fillStyle = refColor ?? r.color; c.textAlign = 'left'; c.save(); c.translate(x + (r.refBack ? 2 : 0), base); c.scale(k, 1); c.fillText(r.ref, 0, 0); c.restore(); x += w + 5 + (r.refBack ? 3 : 0);
    }
    if (r.text) {
      const room = R.x + R.w - x - 1; let size = px; c.font = this.font(size, 600); let w = c.measureText(r.text).width; if (w > room) { size = Math.max(Math.floor(px * 0.74), Math.floor(px * room / w)); c.font = this.font(size, 600); w = c.measureText(r.text).width; }
      const k = Math.max(0.78, Math.min(1, room / w)), W = w * k; r.wide = W > room + 1 ? W - room : 0;
      c.beginPath(); c.rect(x, R.y, room, h); c.clip(); c.fillStyle = r.color; c.textAlign = 'left'; c.save(); c.translate(Math.round(r.wide ? x - r.scroll : x + (room - W) / 2), R.y + h / 2 + size * 0.36); c.scale(k, 1); c.fillText(r.text, 0, 0); c.restore();
    }
    c.restore();
  }
  /** free drawing in a screen region; the callback gets a context translated to its corner */
  paint(region: string, f: (c: CanvasRenderingContext2D, w: number, h: number, font: (px: number, weight?: number) => string) => void) { const R = this.regions[region], c = this.ctx; c.save(); c.beginPath(); c.rect(R.x, R.y, R.w, R.h); c.clip(); c.translate(R.x, R.y); f(c, R.w, R.h, (p, w) => this.font(p, w)); c.restore(); this.texture.needsUpdate = true; }
  /** fitted single line for paint() */
  static fit(c: CanvasRenderingContext2D, text: string, x: number, y: number, max: number) { const w = c.measureText(text).width, k = Math.min(1, max / (w || 1)); c.save(); c.translate(x, y); c.scale(Math.max(k, 0.5), 1); c.fillText(text, 0, 0, max / Math.max(k, 0.5)); c.restore(); }
  /** scrolls long texts, 12 steps per second */
  update(time: number) {
    const t = Math.floor(time * 12); if (t === this.tick) return; this.tick = t; let dirty = false;
    for (const r of this.rows) if (r.wide > 0) { const L = r.wide + 48, q = (t * 2) % L, s = clamp(q - 24, 0, r.wide); if (Math.abs(s - r.scroll) >= 1) { r.scroll = Math.round(s); this.drawRow(r); dirty = true; } }
    if (dirty) this.texture.needsUpdate = true;
  }
  dispose() { this.texture.dispose(); this.material.dispose(); }
}
/** Standard "next stop" screen: line badge, next stop, STOP lamp. `t` = generic labels are avoided, so it works in every language. */
export function paintNextStop(a: SignAtlas, region: string, o: { ref: string; headsign: string; next: string; color: string; textColor: string; stop?: boolean }) {
  a.paint(region, (c, w, h, font) => {
    const u = h / 96; c.fillStyle = '#f3f5f7'; c.fillRect(0, 0, w, h); c.fillStyle = '#15314f'; c.fillRect(0, 0, w, 34 * u);
    c.fillStyle = o.color; c.font = font(24 * u, 800); const rw = Math.min(w * 0.3, c.measureText(o.ref).width + 14 * u); if (o.ref) { c.beginPath(); c.roundRect(5 * u, 4 * u, rw, 26 * u, 5 * u); c.fill(); c.lineWidth = 1.5 * u; c.strokeStyle = 'rgba(255,255,255,.7)'; c.stroke(); }
    c.textBaseline = 'middle'; c.fillStyle = o.textColor; c.textAlign = 'center'; c.fillText(o.ref, 5 * u + rw / 2, 18 * u, rw - 6 * u);
    c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = font(19 * u, 500); SignAtlas.fit(c, '\u2192 ' + o.headsign, 14 * u + rw, 18 * u, w - rw - 22 * u);
    c.strokeStyle = o.color; c.lineWidth = 6 * u; c.beginPath(); c.moveTo(18 * u, 34 * u); c.lineTo(18 * u, h); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.arc(18 * u, 64 * u, 9 * u, 0, 7); c.fill(); c.stroke();
    c.fillStyle = '#10243c'; c.font = font(33 * u, 700); SignAtlas.fit(c, o.next, 38 * u, 66 * u, w - (o.stop ? 92 : 46) * u);
    if (o.stop) { c.fillStyle = '#d2281e'; c.beginPath(); c.roundRect(w - 48 * u, 48 * u, 42 * u, 34 * u, 5 * u); c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.font = font(13 * u, 800); c.fillText('STOP', w - 27 * u, 66 * u); }
  });
}

/** Licence plate: factual shape per region, neutral text without any real registration scheme. Canvas texture on a plain material. */
export function plateText(style: StyleProfile, seed: number): string {
  const r = rng(seed * 7919 + 13), A = 'ABCDEFGHJKLMNPRSTUVXYZ', l = (n: number) => Array.from({ length: n }, () => A[Math.floor(r() * A.length)]).join(''), d = (n: number) => Array.from({ length: n }, () => Math.floor(r() * 10)).join('');
  return style.plate === 'us' ? `${l(3)} ${d(4)}` : style.plate === 'jp' ? `${d(2)}-${d(2)}` : style.plate === 'eu' ? `${l(2)} ${d(3)} ${l(2)}` : `${d(3)} ${l(1)} ${d(3)}`;
}
export function paintPlate(a: SignAtlas, region: string, style: StyleProfile, seed: number, rear = false) {
  a.paint(region, (c, w, h, font) => {
    const k = style.plate; c.fillStyle = k === 'us' ? '#e9edf2' : rear && k === 'eu' ? '#eceef0' : '#eceef0'; c.fillRect(0, 0, w, h); c.strokeStyle = '#33373b'; c.lineWidth = Math.max(1, h * 0.06); c.strokeRect(c.lineWidth, c.lineWidth, w - 2 * c.lineWidth, h - 2 * c.lineWidth);
    if (k === 'eu') { c.fillStyle = '#24489a'; c.fillRect(0, 0, w * 0.085, h); }
    c.fillStyle = k === 'us' ? '#1c2f5a' : k === 'jp' ? '#1d5a34' : '#1b1d20'; c.font = font(h * 0.74, 700); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(plateText(style, seed), w * (k === 'eu' ? 0.54 : 0.5), h * 0.54, w * 0.84);
  });
}
export const plateSize = (s: StyleProfile): V2 => s.plate === 'us' || s.plate === 'jp' ? [0.32, 0.16] : [0.5, 0.115];

// ---------------------------------------------------------------------------------------
// Wheels
// ---------------------------------------------------------------------------------------
export interface WheelDef { r: number; w: number; rim: number /* rim radius */; style: 'truck' | 'alloy' | 'steel' | 'bike'; seg?: number; cap?: number /* hub cap colour */ }
/** Wheel around the local X axis, outer face towards +X, centre at the origin. */
export function wheel(g: Geo, d: WheelDef) {
  const seg = d.seg ?? 32, { r, w, rim } = d, h = w / 2;
  g.with(new THREE.Matrix4().makeRotationZ(-Math.PI / 2), () => { // lathe axis Y -> X
    const lo = seg < 16;
    g.lathe(lo ? [[rim, -h], [r * 0.96, -h], [r, -h * 0.7], [r, h * 0.7], [r * 0.96, h], [rim, h]] : [[rim, -h * 0.9], [lerp(rim, r, 0.25), -h], [lerp(rim, r, 0.75), -h], [r - 0.012, -h * 0.86], [r, -h * 0.68], [r, h * 0.68], [r - 0.012, h * 0.86], [lerp(rim, r, 0.78), h], [lerp(rim, r, 0.72), h * 1.01], [lerp(rim, r, 0.25), h], [rim, h * 0.9]], seg, S.tyre);
    if (d.style === 'truck') { // steel disc wheel: deep rim, disc with hand holes, hub flange with nuts
      g.lathe([[rim * 1.03, h * 0.93], [rim * 0.93, h * 0.9], [rim * 0.9, h * 0.3], [rim * 0.78, h * 0.16], [rim * 0.55, h * 0.34], [rim * 0.42, h * 0.36]], seg, S.rim, { crease: 60 });
      g.lathe([[rim * 0.42, h * 0.36], [rim * 0.4, h * 0.55], [rim * 0.3, h * 0.62], [rim * 0.27, h * 0.95], [rim * 0.22, h * 1.02], [0, h * 1.03]], lo ? 8 : 20, S.darkSteel);
      if (!lo) for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; g.at(Math.cos(a) * rim * 0.67, h * 0.262, Math.sin(a) * rim * 0.67, () => g.cyl(rim * 0.082, 0.006, 8, S.blackMatt, 0), -a); g.at(Math.cos(a + 0.3) * rim * 0.48, h * 0.35, Math.sin(a + 0.3) * rim * 0.48, () => g.cyl(rim * 0.034, 0.028, 6, S.steel, 0.003)); }
    } else if (d.style === 'alloy') {
      const cap = surf(d.cap ?? 0xb4b8bc, 0.3, 0.7); g.lathe([[rim, h * 0.88], [rim * 0.93, h * 0.7], [rim * 0.98, -h * 0.5]], seg, cap); g.lathe([[rim * 0.95, h * 0.05], [0, h * 0.05]], seg, S.blackMatt); g.lathe([[rim * 0.62, h * 0.06], [rim * 0.62, h * 0.2], [0, h * 0.2]], lo ? 8 : 16, S.darkSteel);
      const n = 5; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; g.at(0, 0, 0, () => { const b = 0.16, e = 0.1; g.grid(1, 2, (u, v) => { const q = lerp(rim * 0.14, rim * 0.96, v), k = lerp(b, e, v) * rim * 1.5 * (u - 0.5) * 2; return [q, h * lerp(0.62, 0.78, v), k]; }, cap, { face: [0, 1, 0] }); for (const sd of [-1, 1]) g.grid(1, 1, (u, v) => { const q = lerp(rim * 0.14, rim * 0.96, u), k = lerp(b, e, u) * rim * 1.5 * sd; return [q, h * lerp(0.2, lerp(0.62, 0.78, u), v), k]; }, cap, { face: [0, 0, sd] }); }, a); }
      g.lathe([[rim * 0.26, h * 0.5], [rim * 0.24, h * 0.72], [rim * 0.16, h * 0.78], [0, h * 0.78]], lo ? 8 : 14, cap);
    } else if (d.style === 'steel') { g.lathe([[rim, h * 0.9], [rim * 0.93, h * 0.6], [rim * 0.75, h * 0.72], [rim * 0.55, h * 0.8], [rim * 0.3, h * 0.6], [0, h * 0.66]], seg, surf(d.cap ?? 0xa9adb1, 0.45, 0.5)); if (!lo) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.at(Math.cos(a) * rim * 0.66, h * 0.74, Math.sin(a) * rim * 0.66, () => g.cyl(rim * 0.07, 0.008, 6, S.blackMatt, 0)); } }
    else { g.lathe([[rim, h * 0.6], [rim * 0.95, 0], [rim, -h * 0.6]], seg, S.alu); g.lathe([[0.02, -h * 1.6], [0.02, h * 1.6], [0, h * 1.6]], 6, S.alu); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.quad([0, 0, 0], [0.004, 0, -0.004], [rim * Math.cos(a) + 0.004, 0, rim * Math.sin(a)], [rim * Math.cos(a), 0, rim * Math.sin(a) + 0.004], S.alu); g.quad([rim * Math.cos(a), 0, rim * Math.sin(a) + 0.004], [rim * Math.cos(a) + 0.004, 0, rim * Math.sin(a)], [0.004, 0, -0.004], [0, 0, 0], S.alu); } }
    if (d.style !== 'bike') g.lathe([[0, -h * 0.4], [rim * 0.98, -h * 0.4]], lo ? 8 : 16, S.under); // back
  });
}

// ---------------------------------------------------------------------------------------
// Path following
// ---------------------------------------------------------------------------------------
const _a: PathPoint = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 }, _b: PathPoint = { x: 0, y: 0, z: 0, heading: 0, pitch: 0 };
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
/** Frame of a rigid body whose points (0,0,zA) and (0,0,zB), zA < zB, sit at pA and pB. `z0` = local z of the origin of the result (0 = vehicle centre). */
export function frameBetween(ax: number, ay: number, az: number, bx: number, by: number, bz: number, zA: number, zB: number, roll: number, out: THREE.Matrix4): THREE.Matrix4 {
  _f.set(ax - bx, ay - by, az - bz).normalize(); _r.crossVectors(_f, UP).normalize(); _u.crossVectors(_r, _f);
  if (roll) { const c = Math.cos(roll), s = Math.sin(roll), x = _r.x, y = _r.y, z = _r.z; _r.set(x * c - _u.x * s, y * c - _u.y * s, z * c - _u.z * s); _u.crossVectors(_r, _f); }
  const k = (zA + zB) / 2, ox = (ax + bx) / 2 + _f.x * k, oy = (ay + by) / 2 + _f.y * k, oz = (az + bz) / 2 + _f.z * k;
  return out.set(_r.x, _u.x, -_f.x, ox, _r.y, _u.y, -_f.y, oy, _r.z, _u.z, -_f.z, oz, 0, 0, 0, 1);
}
/** Rigid body with its running gear (axles, bogie pivots or joints) at local zA (front) and zB (rear) on the path, vehicle centre at s. Positive roll leans right. */
export function placeRigid(path: Polyline3, s: number, zA: number, zB: number, out: THREE.Matrix4, roll = 0): THREE.Matrix4 { path.at(s - zA, _a); path.at(s - zB, _b); return frameBetween(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, zA, zB, roll, out); }
/** heading (0 = north, clockwise) of a frame */
export const frameHeading = (m: THREE.Matrix4) => Math.atan2(-m.elements[8], m.elements[10]);
/** signed curvature of the path at s (1/m), > 0 turns right */
export function curvature(path: Polyline3, s: number, span = 6): number { const a = path.smoothAt(s - span / 2, span * 0.6).heading, b = path.smoothAt(s + span / 2, span * 0.6).heading; let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d / span; }

export interface SectionDef {
  z0: number; z1: number;                    // front and back end, local metres when straight
  /** 'bogie': pivots at a and b run on the path. 'hung': hangs between the ends of its neighbours (tram suspended module). */
  gear: 'bogie' | 'hung'; a?: number; b?: number;
}
/** Articulated body: one frame per section. All frames have their origin at the VEHICLE centre when straight, so parts keep VehicleSpec coordinates. */
export class ArticulatedBody {
  readonly frames: THREE.Matrix4[]; private inv = new THREE.Matrix4(); private p = new THREE.Vector3(); private q = new THREE.Vector3();
  constructor(readonly sections: readonly SectionDef[]) { this.frames = sections.map(() => new THREE.Matrix4()); }
  place(path: Polyline3, s: number, roll = 0) {
    this.sections.forEach((d, i) => { if (d.gear === 'bogie') placeRigid(path, s, d.a ?? lerp(d.z0, d.z1, 0.2), d.b ?? lerp(d.z0, d.z1, 0.8), this.frames[i], roll); });
    this.sections.forEach((d, i) => { if (d.gear === 'bogie') return; const A = this.p, B = this.q; if (i > 0) A.set(0, 0, d.z0).applyMatrix4(this.frames[i - 1]); else { path.at(s - d.z0, _a); A.set(_a.x, _a.y, _a.z); } if (i < this.sections.length - 1) B.set(0, 0, d.z1).applyMatrix4(this.frames[i + 1]); else { path.at(s - d.z1, _a); B.set(_a.x, _a.y, _a.z); } frameBetween(A.x, A.y, A.z, B.x, B.y, B.z, d.z0, d.z1, roll, this.frames[i]); });
  }
  index(z: number): number { const S = this.sections; for (let i = 0; i < S.length - 1; i++) if (z < (S[i].z1 + S[i + 1].z0) / 2) return i; return S.length - 1; }
  toWorld(l: V3, out: THREE.Vector3): THREE.Vector3 { return out.set(l[0], l[1], l[2]).applyMatrix4(this.frames[this.index(l[2])]); }
  headingAt(z: number): number { return frameHeading(this.frames[this.index(z)]); }
  /** frames of the sections relative to section `ref`, to keep THREE.Group transforms small near the origin of the vehicle */
  relative(ref: number, i: number, out: THREE.Matrix4): THREE.Matrix4 { return out.multiplyMatrices(this.inv.copy(this.frames[ref]).invert(), this.frames[i]); }
}
/** Lets an object use a ready matrix. */
export function setFrame(o: THREE.Object3D, m: THREE.Matrix4) { o.matrixAutoUpdate = false; o.matrix.copy(m); o.matrixWorldNeedsUpdate = true; }

/** Rolling chassis of a two-axle vehicle: frame on the path, steered and spinning wheels, sprung body (kneeling, pitch, roll). */
export class RigidRig {
  /** road frame and frame of the sprung body, both vehicle -> world */
  readonly frame = new THREE.Matrix4(); readonly full = new THREE.Matrix4(); speed = 0; kneel = 0 /* metres the doors' side sinks */; side: 1 | -1 = 1;
  private tilt = new THREE.Matrix4(); private m = new THREE.Matrix4(); private e = new THREE.Euler(); private s = 0; private steer = 0; private roll = 0; private pitch = 0; private pitchV = 0; private last = 0;
  constructor(private o: { zA: number; zB: number; R: number; group: THREE.Group; body: THREE.Object3D; wheels: THREE.InstancedMesh; at: { x: number; z: number; steer: boolean }[]; softness?: number }) { o.group.matrixAutoUpdate = false; o.body.matrixAutoUpdate = false; this.poseWheels(); this.compose(); }
  place(path: Polyline3, s: number) {
    const o = this.o; placeRigid(path, s, o.zA, o.zB, this.frame); this.s = s; this.steer = clamp(Math.atan(curvature(path, s - o.zA, 5) * (o.zB - o.zA)), -0.75, 0.75);
    this.roll = clamp(-curvature(path, s, 12) * this.speed * this.speed * 0.006 * (o.softness ?? 1), -0.035, 0.035); setFrame(o.group, this.frame); this.poseWheels(); this.compose();
  }
  /** spring the body after speed changes */
  update(dt: number) { if (dt <= 0) return; const a = clamp((this.speed - this.last) / dt, -3, 3); this.last = this.speed; const h = Math.min(dt, 0.05); this.pitchV += ((a * 0.005 * (this.o.softness ?? 1) - this.pitch) * 30 - this.pitchV * 7) * h; this.pitch = clamp(this.pitch + this.pitchV * h, -0.03, 0.03); this.compose(); }
  compose() { const k = this.kneel; this.tilt.makeRotationFromEuler(this.e.set(this.pitch, 0, -(this.roll + k * 0.78 * this.side), 'XYZ')); this.tilt.elements[13] = -k; this.o.body.matrix.copy(this.tilt); this.o.body.matrixWorldNeedsUpdate = true; this.full.multiplyMatrices(this.frame, this.tilt); }
  private poseWheels() { const { at, wheels, R } = this.o, spin = -this.s / R; at.forEach((w, i) => { const f = w.x < 0; this.m.makeRotationFromEuler(this.e.set(f ? -spin : spin, (w.steer ? -this.steer : 0) + (f ? Math.PI : 0), 0, 'YXZ')).setPosition(w.x, R, w.z); wheels.setMatrixAt(i, this.m); }); wheels.instanceMatrix.needsUpdate = true; }
}

// ---------------------------------------------------------------------------------------
// Doors
// ---------------------------------------------------------------------------------------
export interface LeafDef { /** wall plane x (outer skin, right side), sill y */ x: number; y: number; /** jamb edge and direction from the jamb to the door centre */ z: number; dir: 1 | -1; w: number; section?: number }
/** Two leaves per door of clear width w, centred at z. */
export const doorLeaves = (doors: readonly { z: number; w: number }[], x: number, y: number, gap = 0.012, section?: (z: number) => number): LeafDef[] => doors.flatMap((d) => ([1, -1] as const).map((dir) => ({ x, y, z: d.z - dir * (d.w / 2), dir, w: d.w / 2 - gap / 2, section: section?.(d.z) })));
/**
 * All door leaves of a vehicle as two instanced meshes. The leaf geometry is centred on z = 0, stands on y = 0, its outer
 * skin lies at x = 0 and looks to +X; it must be symmetric in z because one shape serves both leaves of a pair.
 *  glideIn : bus door, the leaf turns 90 degrees and parks inside against the jamb
 *  plug    : tram/train door, pops out and slides along the outside
 *  pocket  : metro door, slides into the wall
 */
export class DoorLeaves {
  readonly group = new THREE.Group(); private meshes: THREE.InstancedMesh[] = []; private local: THREE.Matrix4[]; private m = new THREE.Matrix4(); private open = [-1, -1];
  private all: (LeafDef & { side: 1 | -1 })[];
  constructor(solid: THREE.BufferGeometry, glass: THREE.BufferGeometry | null, private defs: readonly LeafDef[], private motion: 'glideIn' | 'plug' | 'pocket', mats: VehicleMaterials, o: { bothSides?: boolean; mirror?: boolean } = {}) {
    const m = o.mirror ? -1 : 1; this.all = [...defs.map((d) => ({ ...d, side: m as 1 | -1 })), ...(o.bothSides ? defs.map((d) => ({ ...d, side: -m as 1 | -1 })) : [])];
    this.local = this.all.map(() => new THREE.Matrix4());
    for (const [g, mat] of [[solid, mats.solid], [glass, mats.glass]] as const) if (g) { const im = new THREE.InstancedMesh(g, mat, this.all.length); im.frustumCulled = false; im.castShadow = mat === mats.solid; im.receiveShadow = true; if (mat === mats.glass) im.renderOrder = 2; this.meshes.push(im); this.group.add(im); }
    this.mirrored = !!o.mirror; this.set(0, 1); this.set(0, -1);
  }
  private mirrored: boolean;
  /** side +1 right, -1 left (vehicle axes); the other side stays closed */
  set(open: number, side: 1 | -1, frames?: readonly THREE.Matrix4[]) {
    open = clamp(open, 0, 1); const k = side > 0 ? 0 : 1, o = side > 0 ? 1 : 0; if (this.open[k] === open && this.open[o] <= 0 && !frames) return; this.open[k] = open; this.open[o] = 0;
    this.all.forEach((d, i) => { const q = d.side === side ? open : 0; this.pose(d, q, this.local[i]); });
    this.write(frames);
  }
  /** articulated vehicles: call after the section frames changed */
  write(frames?: readonly THREE.Matrix4[]) { this.all.forEach((d, i) => { const m = frames && d.section !== undefined ? this.m.multiplyMatrices(frames[d.section], this.local[i]) : this.local[i]; for (const im of this.meshes) im.setMatrixAt(i, m); }); for (const im of this.meshes) im.instanceMatrix.needsUpdate = true; }
  private pose(d: LeafDef & { side: 1 | -1 }, open: number, out: THREE.Matrix4) {
    const sg = d.side, half = d.w / 2; let x = d.x, z = d.z + d.dir * half, yaw = 0; // for the right side
    if (this.motion === 'glideIn') { const e = smooth(open), a = e * Math.PI * 0.495, out2 = 0.045 * Math.sin(Math.min(1, e * 2) * Math.PI) ; // leading edge runs along the wall, trailing edge swings in
      const lead = d.w * Math.cos(a), park = 0.02 * e; x = d.x + out2 * 0.3 - (d.w * Math.sin(a)) / 2 - 0.03 * e; z = d.z + d.dir * (lead / 2 + park); yaw = d.dir * a; }
    else if (this.motion === 'plug') { const e0 = smooth(Math.min(1, open / 0.22)), e1 = smooth(clamp((open - 0.12) / 0.88, 0, 1)); x += 0.075 * e0; z -= d.dir * e1 * (d.w - 0.02); }
    else z -= d.dir * smooth(open) * (d.w - 0.02);
    // the leaf geometry looks to +X (or -X when built mirrored); other sides are half-turns of it
    const turn = (this.mirrored ? -1 : 1) === sg ? 0 : Math.PI, m = sg < 0;
    out.makeRotationY((m ? -yaw : yaw) + turn).setPosition(m ? -x : x, d.y, z);
  }
  dispose() { for (const im of this.meshes) im.dispose(); }
}

// ---------------------------------------------------------------------------------------
// People inside vehicles: calm stylised figures without faces, instanced
// ---------------------------------------------------------------------------------------
export type FigurePose = 'sit' | 'sitPhone' | 'stand' | 'hold' /* hand on a rail or strap at 1.85 m */ | 'drive' | 'scooter' | 'bike';
export interface FigureColors { skin: Surf; top: Surf; bottom: Surf; hair: Surf; shoes: Surf }
const PALC: FigureColors = { skin: surf(0xffffff, 0.6, 0, { pat: Pat.Skin as Pat }), top: surf(0xffffff, 0.85, 0, { pat: Pat.Top }), bottom: surf(0xffffff, 0.85, 0, { pat: Pat.Bottom }), hair: surf(0xffffff, 0.75, 0, { pat: Pat.Hair }), shoes: surf(0x26221f, 0.6) };
export const figureColors = (o: { skin: number; top: number; bottom: number; hair: number }): FigureColors => ({ skin: surf(o.skin, 0.6), top: surf(o.top, 0.85), bottom: surf(o.bottom, 0.85), hair: surf(o.hair, 0.75), shoes: surf(0x26221f, 0.6) });
/**
 * Draws a 1.74 m person facing -Z. Origin: the floor below the hips for standing, and the floor point under the
 * seated hips for sitting (seat height `seat`, default 0.46). For 'drive' `hands` are the wheel grips.
 */
export function figure(g: Geo, pose: FigurePose, o: { colors?: FigureColors; seat?: number; hands?: [V3, V3]; feet?: [V3, V3]; lean?: number; lod?: number; /** seen from close by, e.g. the driver of a taxi */ fine?: boolean; inside?: boolean; helmet?: Surf; only?: 'legs' | 'body' } = {}) {
  const base = o.colors ?? PALC, occ = o.inside === false ? 1 : 0.5, w = (s: Surf): Surf => o.inside === false ? s : inside(s, occ), C = { skin: w(base.skin), top: w(base.top), bottom: w(base.bottom), hair: w(base.hair), shoes: w(base.shoes) };
  const n = o.lod === 2 ? 3 : o.lod ? 5 : o.fine ? 14 : 8, hr = o.fine ? 10 : 5, far = o.lod === 2, sit = pose !== 'stand' && pose !== 'hold', seat = o.seat ?? 0.46, hip = sit ? seat + 0.09 : 0.93, lean = o.lean ?? (pose === 'sitPhone' ? 0.06 : pose === 'drive' ? -0.12 : sit ? -0.1 : 0.0);
  // torso: stacked ellipses along a leaning axis; z grows backwards
  const T = (h: number): V3 => [0, hip + h * Math.cos(lean), -h * Math.sin(lean)];
  const rings: [number, number, number][] = [[-0.09, 0.02, 0.02], [-0.07, 0.15, 0.11], [0.0, 0.178, 0.125], [0.1, 0.165, 0.115], [0.2, 0.155, 0.105], [0.33, 0.178, 0.115], [0.42, 0.185, 0.108], [0.475, 0.15, 0.085], [0.505, 0.075, 0.06], [0.525, 0.05, 0.05]];
  const loft = (a: number, b: number, s: Surf) => { const R = rings.slice(a, b).filter((_, i, l) => !far || i === 0 || i === l.length - 1 || i % 3 === 0); g.grid(n + 2, R.length - 1, (u, v) => { const q = R[Math.round(v * (R.length - 1))], c = T(q[0]), t = u * Math.PI * 2, ct = Math.cos(t), st = Math.sin(t), e = 0.82; return [c[0] + Math.sign(ct) * Math.abs(ct) ** e * q[1], c[1], c[2] + Math.sign(st) * Math.abs(st) ** e * q[2]]; }, s, { wrapU: true }); };
  if (o.only !== 'legs') {
  loft(0, 3, C.bottom); { const keep = rings.slice(2, 4).map((r) => [...r] as [number, number, number]); rings[2][1] += 0.012; rings[2][2] += 0.012; rings[2][0] -= 0.03; loft(2, rings.length, C.top); rings.splice(2, 2, ...keep); }
  const neck = T(0.5), hd = T(0.672); const headTilt = pose === 'sitPhone' ? 0.32 : 0; g.tube([neck, [hd[0], hd[1] - 0.05, hd[2]]], 0.052, n, C.skin);
  g.at(hd[0], hd[1], hd[2], () => {
    if (far) return g.ball([0, 0.01, 0], [0.095, 0.13, 0.11], 5, o.helmet ?? C.hair, { rows: 3 });
    g.ball([0, -0.005, -0.012], [0.076, 0.112, 0.092], n + 2, C.skin, { rows: o.lod ? 5 : o.fine ? 11 : 7 }); if (!o.lod) { g.ball([0, -0.014, -0.104], [0.012, 0.02, 0.014], 5, C.skin, { rows: 4 }); for (const s of [-1, 1]) o.fine ? g.ball([s * 0.084, -0.016, -0.002], [0.014, 0.032, 0.02], 10, C.skin, { rows: 7 }) : g.ball([s * 0.077, -0.01, 0.0], [0.012, 0.026, 0.016], 5, C.skin, { rows: 4 }); }
    if (o.helmet) g.ball([0, 0.03, 0.005], [0.115, 0.115, 0.135], n + 2, o.helmet, { v0: 0.42, rows: 5 }); else g.ball([0, 0.022, 0.008], [0.086, 0.106, 0.099], n + 2, C.hair, { v0: 0.4, rows: hr }), g.ball([0, -0.012, 0.038], [0.081, 0.088, 0.068], n + 2, C.hair, { rows: hr });
  }, 0, -headTilt);
  const sh = T(0.435), arm = (s: number, elbow: V3, hand: V3) => { const S0: V3 = [s * 0.163, sh[1] - 0.022, sh[2]]; g.tube([S0, elbow, hand], [0.056, 0.042, 0.031], far ? 3 : n - 1, C.top, { round: !far }); if (!far) g.ball([hand[0], hand[1], hand[2]], [0.036, 0.042, 0.045], n - 1, C.skin, { rows: 4 }); };
  if (pose === 'stand') { arm(-1, [-0.245, 1.12, 0.03], [-0.25, 0.88, -0.05]); arm(1, [0.245, 1.12, 0.03], [0.25, 0.88, -0.05]); }
  else if (pose === 'hold') { arm(-1, [-0.245, 1.12, 0.03], [-0.25, 0.88, -0.05]); arm(1, [0.27, 1.62, -0.06], [0.2, 1.86, -0.1]); }
  else if (pose === 'sit') { arm(-1, [-0.25, seat + 0.26, sh[2] - 0.02], [-0.11, seat + 0.17, -0.3]); arm(1, [0.25, seat + 0.26, sh[2] - 0.02], [0.1, seat + 0.17, -0.28]); }
  else if (pose === 'sitPhone') { arm(-1, [-0.23, seat + 0.26, sh[2] - 0.06], [-0.05, seat + 0.36, -0.32]); arm(1, [0.23, seat + 0.26, sh[2] - 0.06], [0.05, seat + 0.36, -0.32]); g.at(0, seat + 0.43, -0.34, () => g.box(0.075, 0.15, 0.009, w(S.black), 0.003), 0, -0.6); }
  else { const h = o.hands ?? [[-0.17, seat + 0.42, -0.48], [0.17, seat + 0.42, -0.48]]; for (const [i, s] of [[0, -1], [1, 1]] as const) arm(s, [s * 0.255, (sh[1] + h[i][1]) / 2 - 0.09, (sh[2] + h[i][2]) / 2 + 0.02], h[i]); }
  }
  if (o.only !== 'body') for (const [i, s] of [[0, -1], [1, 1]] as const) {
    const f: V3 = o.feet?.[i] ?? (sit ? [s * 0.1, 0.05, -0.5 - (i ? 0.03 : 0)] : [s * 0.095, 0.05, i ? -0.02 : 0.05]), hipP: V3 = [s * 0.085, hip - 0.02, 0], knee: V3 = o.feet ? [s * (0.13), Math.max(hip * 0.5 + f[1] * 0.5 + 0.13, f[1] + 0.34), lerp(0, f[2], 0.5) - 0.22] : sit ? [s * 0.115, seat + 0.075, -0.42] : [s * 0.095, 0.5, i ? -0.03 : 0.01];
    g.tube([hipP, knee, [f[0], f[1] + 0.06, f[2] + 0.02]], [0.08, 0.058, 0.043], n, C.bottom, { round: !far });
    if (!far) g.at(f[0], f[1] - 0.05, f[2] - 0.045, () => { g.box(0.09, 0.075, 0.25, C.shoes, 0.03, [0, 0.038, 0]); }, -s * 0.08);
  }
}

export interface PersonPlace { x: number; z: number; y: number /* floor under the person */; heading: number; sit: boolean; section?: number; seat?: number }
/** kept light and muted: the tone curve turns dark saturated colours harsh */
export const CLOTHES = [0x56606f, 0xa2584c, 0x7f8c74, 0xd0c2a9, 0x6c8ca3, 0x94788d, 0xe0dbd0, 0x55534f, 0xc49a58, 0x749694, 0xb97459, 0x858c93], TROUSERS = [0x484d55, 0x5c6b83, 0x7c7366, 0x4d4a48, 0x958d7e, 0x64727c];
/** Seated and standing passengers: up to four draw calls for a whole vehicle. `places` are in local coordinates (already mirrored). */
export class Passengers {
  readonly group = new THREE.Group(); private meshes: THREE.InstancedMesh[] = []; private lists: { p: PersonPlace; m: THREE.Matrix4 }[][] = [[], [], [], []]; private t = new THREE.Matrix4();
  private static geo: THREE.BufferGeometry[] | null = null;
  constructor(private places: readonly PersonPlace[], mats: VehicleMaterials, private style: StyleProfile['people']) {
    Passengers.geo ??= (['sit', 'sitPhone', 'stand', 'hold'] as const).map((p) => { const g = new Geo(); figure(g, p); return g.build(); });
    const cap = Math.max(1, places.length);
    for (const g of Passengers.geo) { const h = g.clone(), im = new THREE.InstancedMesh(h, mats.people, cap); h.setAttribute('iPal', new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)); im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; this.meshes.push(im); this.group.add(im); }
  }
  /** load 0..1 = share of the seats taken; people stand once most seats are gone */
  set(seed: number, load: number, frames?: readonly THREE.Matrix4[]) {
    const r = rng(seed * 2654435 + 77), sk = this.style.skin, hr = this.style.hair; this.lists = [[], [], [], []]; const pal: number[][] = [[], [], [], []];
    for (const p of this.places) {
      const roll = r(), a = r(), b = r(), c = r(), d = r(), e = r(); if (roll > (p.sit ? clamp(load * 1.25, 0, 0.96) : clamp(load * 1.5 - 0.55, 0, 0.9))) continue; const k = p.sit ? (a < 0.3 ? 1 : 0) : a < 0.75 ? 3 : 2, h = 0.93 + b * 0.12;
      const m = new THREE.Matrix4().makeRotationY(-(p.heading + (d - 0.5) * (p.sit ? 0.12 : 0.6))); m.scale(new THREE.Vector3(lerp(0.94, 1.08, c), k === 3 ? 1 : p.sit ? lerp(1, h, 0.5) : h, lerp(0.94, 1.06, c))); m.setPosition(p.x, p.y + (p.sit ? (p.seat ?? 0.46) - 0.46 : 0), p.z); this.lists[k].push({ p, m });
      const scarf = r() < this.style.headscarf && c < 0.6; pal[k].push(sk[Math.floor(b * sk.length) % sk.length], CLOTHES[Math.floor(c * CLOTHES.length)], TROUSERS[Math.floor(d * TROUSERS.length)], scarf ? CLOTHES[Math.floor(e * CLOTHES.length)] : hr[Math.floor(e * hr.length) % hr.length]);
    }
    this.meshes.forEach((im, k) => { im.count = this.lists[k].length; const at = im.geometry.getAttribute('iPal') as THREE.InstancedBufferAttribute; at.array.set(pal[k]); at.needsUpdate = true; im.visible = im.count > 0; }); this.write(frames);
  }
  write(frames?: readonly THREE.Matrix4[]) { this.meshes.forEach((im, k) => { this.lists[k].forEach(({ p, m }, i) => im.setMatrixAt(i, frames && p.section !== undefined ? this.t.multiplyMatrices(frames[p.section], m) : m)); im.instanceMatrix.needsUpdate = true; }); }
  dispose() { for (const im of this.meshes) { im.geometry.dispose(); im.dispose(); } }
}

/** Night factor shared with the shaders, for code that has no VehicleState yet. */
export const nightNow = () => G.gEnv[1];
export { roundRect as _roundRect };
