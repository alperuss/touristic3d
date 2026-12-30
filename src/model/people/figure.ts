/**
 * The people of the model: one simple body for passers-by, passengers and drivers. It stands upright in its geometry; the vertex shader bends
 * hips, knees, elbows, neck and trunk of every instance with the angles in iPA..iPC and dresses it with the colours in iCol. Things only some
 * people have (hat, headscarf, skirt, bags) are groups of faces that fold to nothing on everybody else, so all of them are one draw call.
 */
import * as THREE from 'three';
import { GLSL_GLOBALS } from '../../core/env';
import { C, Kit, shadowOf, solid, type Look as Face, Part, type P3, type Solid, type SolidOptions } from '../kit';

/** joints of the upright body in metres */
export const J = { ankle: 0.085, knee: 0.485, hip: 0.915, hipX: 0.092, waist: 1.05, shoulder: 1.43, armX: 0.196, elbow: 1.15, neck: 1.5, height: 1.76 } as const;
/** which limb a face hangs on (low half of aBone) */
const enum Limb { Trunk, LegL, LegR, ArmL, ArmR, Head, Skirt }
/** things only some people wear (high half of aBone); the bit in `flags` is 1 << (group - 1) */
export const enum Has { Long = 1, Bun, Scarf, Visor, Brim, Skirt, Pack, Bag, Phone, Carrier, /** no faces of their own: */ HatTop, ShortSleeve, BareLegs }
export const has = (...g: Has[]) => g.reduce((m, k) => m | (1 << (k - 1)), 0);
/** colours that come from the person, continued after `Part` */
const enum Dye { Skin = 8, Top, Bottom, HairTop, HairBack, Accent, Sleeve, Shin, Bag }
const dye = (d: Dye) => d as unknown as Part;

/** angles and shifts of one person, forward = + : left hip, knee, foot, lift of the body; right hip, knee, foot, lean; left arm swing, spread, elbow, inward; right arm; nod, turn of head, chest, hips */
export const POSE = 20;
export const POSE_GLSL = /* glsl */`
attribute vec4 iPA; attribute vec4 iPB; attribute vec4 iPC; attribute vec4 iCol; vec3 fP; vec3 fN;
vec2 two( float v ){ float a = floor( v / 4096.0 ); return vec2( a, v - a * 4096.0 ) / 640.0 - 3.2; }
void turnX( float y, float z, float a ){ float k = cos( a ), s = sin( a ); vec2 q = fP.yz - vec2( y, z ); fP.yz = vec2( y, z ) + vec2( q.x * k - q.y * s, q.x * s + q.y * k ); fN.yz = vec2( fN.y * k - fN.z * s, fN.y * s + fN.z * k ); }
void turnZ( float x, float y, float a ){ float k = cos( a ), s = sin( a ); vec2 q = fP.xy - vec2( x, y ); fP.xy = vec2( x, y ) + vec2( q.x * k - q.y * s, q.x * s + q.y * k ); fN.xy = vec2( fN.x * k - fN.y * s, fN.x * s + fN.y * k ); }
void turnY( float x, float a ){ float k = cos( a ), s = sin( a ); vec2 q = fP.xz - vec2( x, 0.0 ); fP.xz = vec2( x, 0.0 ) + vec2( q.x * k + q.y * s, - q.x * s + q.y * k ); fN.xz = vec2( fN.x * k + fN.z * s, - fN.x * s + fN.z * k ); }
/** where the middle of a leg is at height y */
float legZ( float y, vec2 l ){ float a = - tan( clamp( l.x, -1.2, 1.2 ) ), k = - tan( clamp( l.x - l.y, -1.2, 1.2 ) ), d = ${J.hip} - y, t = ${(J.hip - J.knee).toFixed(3)}; return d < t ? d * a : t * a + ( d - t ) * k; }
void figure(){
  int tag = int( aBone + 0.5 ), b = tag & 15, g = tag >> 4, f = int( iPC.z + 0.5 ); fP = position; fN = normal; float y = fP.y, size = length( instanceMatrix[ 1 ].xyz );
  // not worn; or a fellow passenger right in front of the lens
  if ( ( g > 0 && ( ( f >> ( g - 1 ) ) & 1 ) == 0 ) || ( gFocus.w < -0.5 && length( ( modelMatrix * instanceMatrix[ 3 ] ).xz - cameraPosition.xz ) < 0.75 ) ) { fP = vec3( 0.0, 0.9, 0.0 ); fN = vec3( 0.0, 1.0, 0.0 ); return; }
  vec2 la = two( iPA.x ), lb = two( iPA.y ), ra = two( iPA.z ), rb = two( iPA.w ), hd = two( iPC.x ), tw = two( iPC.y );
  if ( b == ${Limb.LegL} || b == ${Limb.LegR} ) {
    vec2 q = b == ${Limb.LegL} ? la : ra; turnX( ${J.ankle}, 0.0, ( b == ${Limb.LegL} ? lb.x : rb.x ) * ( 1.0 - smoothstep( 0.06, 0.13, y ) ) );
    turnX( ${J.knee}, 0.004, - q.y * ( 1.0 - smoothstep( 0.425, 0.545, y ) ) ); turnX( ${J.hip}, 0.0, q.x * ( 1.0 - smoothstep( 0.84, 0.97, y ) ) ); turnY( 0.0, tw.y * smoothstep( 0.5, 0.92, y ) ); fP.y += lb.y; return;
  }
  if ( b == ${Limb.Skirt} ) { // hangs around both legs and gives way to the forward knee
    float u = 1.0 - y / ${J.waist}, hem = float( ( f >> 16 ) & 15 ) / 15.0, wide = float( ( f >> 20 ) & 7 ) * 0.035; y = mix( ${J.waist}, hem, u ); fP.y = y; fP.xz *= 1.0 + wide * u * 2.0;
    float zl = legZ( max( y, 0.1 ), la ), zr = legZ( max( y, 0.1 ), ra ), own = mix( zl, zr, smoothstep( -0.09, 0.09, fP.x ) ), c = clamp( fP.z * 7.0, -1.0, 1.0 ), env = c < 0.0 ? min( zl, zr ) : max( zl, zr );
    fP.z += mix( own, env, 0.3 + 0.5 * abs( c ) ) * ( 1.0 - smoothstep( 0.7, 0.92, y ) ) * 0.9; fN = normalize( fN + vec3( 0.0, wide * 1.4, 0.0 ) ); turnY( 0.0, tw.y * ( 1.0 - 0.7 * u ) ); fP.y += lb.y; return;
  }
  float hy = smoothstep( 0.95, 1.3, y );
  if ( b == ${Limb.ArmL} || b == ${Limb.ArmR} ) {
    float s = b == ${Limb.ArmL} ? -1.0 : 1.0, x = s * ${J.armX}, w = 1.0 - smoothstep( 1.09, 1.21, y ); vec4 q = b == ${Limb.ArmL} ? vec4( two( iPB.x ), two( iPB.y ) ) : vec4( two( iPB.z ), two( iPB.w ) );
    turnX( ${J.elbow}, 0.0, q.z * w ); turnY( x, q.w * w * s ); turnX( ${J.shoulder - 0.03}, 0.0, q.x ); turnZ( x, ${J.shoulder - 0.03}, s * q.y ); hy = 1.0;
  } else if ( b == ${Limb.Head} ) { float k = 1.0 + 1.3 * max( 0.0, 0.92 - size ); fP = vec3( 0.0, ${J.neck}, 0.0 ) + ( fP - vec3( 0.0, ${J.neck}, 0.0 ) ) * k; /* children have big heads */ float w = smoothstep( 1.42, 1.54, y ); turnX( ${J.neck}, 0.02, hd.x * w ); turnY( 0.0, hd.y * w ); }
  turnY( 0.0, mix( tw.y, tw.x, hy ) ); turnX( ${J.hip}, 0.0, - rb.y * ( g > 0 || b > 0 ? 1.0 : smoothstep( 0.86, 1.02, y ) ) ); fP.y += lb.y;
}`;
const DYE_GLSL = /* glsl */`
  if ( vPart > 7.5 ) { int q = int( vPart + 0.5 ), f = int( iPC.z + 0.5 ); float v = iCol.y;
    bool hat = ( ( f >> ${Has.HatTop - 1} ) & 1 ) == 1, sleeve = ( ( f >> ${Has.ShortSleeve - 1} ) & 1 ) == 0, legs = ( ( f >> ${Has.BareLegs - 1} ) & 1 ) == 0;
    if ( q == ${Dye.Skin} || ( q == ${Dye.Sleeve} && ! sleeve ) || ( q == ${Dye.Shin} && ! legs ) ) v = iCol.z; else if ( q == ${Dye.Top} || q == ${Dye.Sleeve} ) v = iCol.x; else if ( q == ${Dye.HairBack} || ( q == ${Dye.HairTop} && ! hat ) ) v = iCol.w; else if ( q == ${Dye.HairTop} || q == ${Dye.Accent} || q == ${Dye.Bag} ) v = iPC.w;
    float r = floor( v / 65536.0 ), g = floor( ( v - r * 65536.0 ) / 256.0 ); vec3 c = pow( color.rgb * vec3( r, g, v - r * 65536.0 - g * 256.0 ) / 255.0, vec3( 2.2 ) ); vColor = vec4( q == ${Dye.Bag} ? mix( c, vec3( 0.03, 0.035, 0.05 ), 0.35 ) : c, 1.0 ); }
  vColor.rgb *= 1.0 + 0.5 * gEnv.y;`;

// --- shape ---------------------------------------------------------------------------------
type Ring = readonly [y: number, halfWidth: number, halfDepth: number, z?: number, x?: number];
/** outline with n corners, counter-clockwise from above, the front (-z) first */
const OUTLINE: Record<number, readonly (readonly [number, number])[]> = {
  3: [[0.85, -0.8], [-0.85, -0.8], [0, 1]], 4: [[1, -1], [-1, -1], [-1, 1], [1, 1]], 6: [[0.6, -1], [-0.6, -1], [-1, 0], [-0.6, 1], [0.6, 1], [1, 0]],
  8: [[0.56, -1], [-0.56, -1], [-1, -0.5], [-1, 0.5], [-0.56, 1], [0.56, 1], [1, 0.5], [1, -0.5]],
};
/** a limb or trunk through rings, softly rounded; `look(i, j)` may colour side i of the piece between ring j and j + 1 differently */
export function tube(k: Kit, out: readonly (readonly [number, number])[], rings: readonly Ring[], col: (i: number, j: number) => { c?: number; part: Part } | null, o: { top?: boolean; bottom?: boolean; y?: readonly [number, number]; grad?: number; /** pencil lines along the corners */ sides?: boolean; /** rings with a pencil line, default: the two ends */ line?: (j: number) => boolean; bone?: (j: number) => number } = {}) {
  const n = out.length, ys = rings.map((r) => r[0]), y = o.y ?? [Math.min(...ys), Math.max(...ys)] as const, L = rings.length - 1, up = rings[1][0] > rings[0][0], line = o.line ?? ((j: number) => j === 0 || j === L);
  // corners and their directions once per ring: this runs while the city opens
  const P = rings.map((r) => out.map((q): P3 => [q[0] * r[1] + (r[4] ?? 0), r[0], q[1] * r[2] + (r[3] ?? 0)])), N = rings.map((r, j) => { const a = rings[Math.max(0, j - 1)], b = rings[Math.min(L, j + 1)], s = Math.max(-1.5, Math.min(1.5, (a[1] + a[2] - b[1] - b[2]) / 2 / (Math.abs(b[0] - a[0]) + 0.02) * (up ? 1 : -1))); return out.map((q): P3 => { const x = q[0] * r[2], z = q[1] * r[1], l = Math.hypot(x, z) || 1; return [x / l, s, z / l]; }); });
  const all = { grad: o.grad ?? 0.12, y, part: Part.Plain, normals: [] as P3[], lines: [] as boolean[] };
  for (let j = 0; j < L; j++) { const lo = up ? j : j + 1, hi = up ? j + 1 : j, A = P[lo], D = P[hi], An = N[lo], Dn = N[hi]; all.lines = [line(lo), !!o.sides, line(hi), !!o.sides]; for (let i = 0; i < n; i++) { const w = col(i, j), k1 = (i + 1) % n; if (!w) continue; all.part = w.part; all.normals = [An[i], An[k1], Dn[k1], Dn[i]]; k.face([A[i], A[k1], D[k1], D[i]], w.c ?? 0xffffff, all); } }
  const lid = (j: number, top: boolean, w: { c?: number; part: Part } | null) => { if (w) for (let i = 1; i < n - 1; i += 2) { const r = P[j], q = [r[0], r[i], r[i + 1], ...(i + 2 < n ? [r[i + 2]] : [])]; k.face(top ? q : q.reverse(), w.c ?? (top ? 0xffffff : 0xd0d0d0), { part: w.part, edge: false }); } };
  if (o.top) lid(up ? L : 0, true, col(0, up ? L : 0)); if (o.bottom) lid(up ? 0 : L, false, col(0, up ? 0 : L));
}
const limb = (k: Kit, n: number, rings: readonly Ring[], d: Dye | ((i: number, j: number) => Dye), o: Parameters<typeof tube>[4] = {}) => tube(k, OUTLINE[n], rings, (i, j) => ({ part: dye(typeof d === 'number' ? d : d(i, j)) }), o);
const box = (k: Kit, w: number, h: number, d: number, x: number, y: number, z: number, c: number, p: Dye | 0, skip = '', taper: readonly [number, number] = [1, 1]) => k.box(w, h, d, x, y, z, c, { part: dye(p as Dye), grad: 0.14, skip, taper, edge: false });

/** level 2 = passer-by near the camera, 1 = passenger, 0 = far away and shadows */
export function drawBody(k: Kit, level: 0 | 1 | 2) {
  const N = level === 2 ? 8 : level === 1 ? 6 : 4, on = (l: Limb, g: Has | 0, f: () => void) => { k.bone = l + g * 16; f(); k.bone = 0; };
  limb(k, N, level ? [[0.86, 0.166, 0.122], [1.24, 0.172, 0.12], [1.405, 0.176, 0.104], [1.465, 0.12, 0.08, 0.004], ...(level === 2 ? [[1.5, 0.062, 0.062, 0.008] as Ring] : [])] : [[0.86, 0.165, 0.11], [1.36, 0.185, 0.118], [1.47, 0.09, 0.07]], Dye.Top, { top: level < 2, line: (j) => j === 0 });
  for (const s of [-1, 1] as const) {
    const x = s * J.hipX, a = s * J.armX, m = level === 0 ? 3 : 4;
    on(s < 0 ? Limb.LegL : Limb.LegR, 0, () => {
      limb(k, m, level ? [[0.93, 0.07, 0.078, 0, x], [0.78, 0.074, 0.088, 0, x], [J.knee, 0.062, 0.072, 0, x], [0.07, 0.054, 0.062, 0.006, x]] : [[0.93, 0.085, 0.11, 0, x], [J.knee, 0.075, 0.09, 0, x], [0.02, 0.07, 0.1, -0.02, x]], (_i, j) => (j > (level ? 1 : 0) ? Dye.Shin : Dye.Bottom), { y: [0.05, 0.9], line: () => false });
      if (level) k.box(0.108, 0.085, 0.26, x, 0, -0.045, 0x4a5364, { grad: 0, skip: level === 2 ? '' : 'b', taper: [0.86, 0.8], shift: 0.024, edge: false });
    });
    on(s < 0 ? Limb.ArmL : Limb.ArmR, 0, () => {
      if (level === 1) limb(k, 3, [[1.42, 0.05, 0.066, 0, a], [J.elbow, 0.045, 0.054, 0, a], [0.915, 0.038, 0.046, 0, a], [0.82, 0.034, 0.05, -0.004, a]], (_i, j) => [Dye.Top, Dye.Sleeve, Dye.Skin][j], { top: true, y: [0.9, 1.4], line: () => false });
      else limb(k, m, level ? [[1.45, 0.022, 0.034, 0, a - s * 0.022], [1.405, 0.047, 0.06, 0, a], [J.elbow, 0.043, 0.052, 0, a], [0.915, 0.036, 0.043, 0, a]] : [[1.44, 0.05, 0.065, 0, a], [J.elbow, 0.05, 0.062, 0, a], [0.86, 0.042, 0.05, 0, a]], (_i, j) => (j === (level ? 2 : 1) ? Dye.Sleeve : Dye.Top), { y: [0.9, 1.4], line: (j) => level === 2 && j === 3 });
      if (level === 2) box(k, 0.05, 0.1, 0.074, a, 0.82, -0.004, 0xffffff, Dye.Skin, 't');
    });
  }
  // the head: hair is part of its shape and stands a little proud, the face stays free
  on(Limb.Head, 0, () => {
    const back = (i: number) => (N === 8 ? i >= 3 && i <= 6 : N === 6 ? i === 3 || i === 2 || i === 4 : i === 2);
    if (level === 2) limb(k, N, [[1.485, 0.046, 0.05], [1.55, 0.078, 0.092, -0.006], [1.672, 0.088, 0.102, 0.002], [1.672, 0.096, 0.112, 0.004], [1.742, 0.084, 0.098, 0.008], [1.782, 0.042, 0.05, 0.012]], (i, j) => (j >= 2 ? Dye.HairTop : j === 1 && back(i) ? Dye.HairBack : Dye.Skin), { top: true, y: [1.4, 1.52], line: () => false });
    else if (level) limb(k, N, [[1.47, 0.056, 0.06], [1.555, 0.084, 0.098, -0.004], [1.675, 0.093, 0.108, 0.004], [1.775, 0.052, 0.06, 0.012]], (i, j) => (j >= 2 ? Dye.HairTop : j === 1 && back(i) ? Dye.HairBack : Dye.Skin), { top: true, y: [1.4, 1.5], line: () => false });
    else limb(k, 4, [[1.44, 0.06, 0.07], [1.665, 0.084, 0.098], [1.775, 0.06, 0.07]], (i, j) => (j ? Dye.HairTop : i === 2 ? Dye.HairBack : Dye.Skin), { top: true, y: [1.3, 1.4], line: () => false });
  });
  on(Limb.Head, Has.Scarf, () => limb(k, N, level === 2 ? [[1.375, 0.15, 0.128, 0.004], [1.545, 0.096, 0.11, 0.008], [1.69, 0.104, 0.119, 0.01], [1.76, 0.088, 0.1, 0.014], [1.802, 0.044, 0.05, 0.018]] : level ? [[1.39, 0.125, 0.112, 0.006], [1.69, 0.104, 0.12, 0.01], [1.795, 0.056, 0.064, 0.016]] : [[1.4, 0.125, 0.115, 0.01], [1.7, 0.1, 0.112, 0.014]], (i, j) => (i === 0 && j === (level === 2 ? 1 : 0) ? Dye.Skin : Dye.Accent), { top: level > 0, y: [1.2, 1.4], line: () => false }));
  on(Limb.Head, Has.Long, () => limb(k, 4, [[1.4, 0.074, 0.03, 0.1], [1.7, 0.09, 0.034, 0.088]], Dye.HairBack, { bottom: level === 2, y: [1.2, 1.4], line: () => false }));
  if (level !== 1) on(Limb.Skirt, Has.Skirt, () => limb(k, level === 2 ? 8 : 4, [[J.waist, 0.164, 0.116], [J.waist * 0.6, 0.19, 0.138], [0, 0.19, 0.146]], Dye.Bottom, { y: [0, J.waist], line: (j) => j === 2 }));
  if (level === 0) { on(Limb.Trunk, Has.Pack, () => box(k, 0.27, 0.37, 0.14, 0, 1.06, 0.18, 0xffffff, Dye.Bag, 'fb')); return; }
  on(Limb.Head, Has.Visor, () => k.box(0.15, 0.018, 0.1, 0, 1.672, -0.135, 0xe8e8e8, { part: dye(Dye.Accent), grad: 0, taper: [0.8, 0.9], skip: 'a', edge: false }));
  on(Limb.ArmR, Has.Phone, () => k.box(0.075, 0.13, 0.012, J.armX, 0.79, -0.05, C.ink, { grad: 0, edge: false }).pane(0.062, 0.11, J.armX, 0.855, -0.036, 0, 1, C.sky, { part: 4 as Part, lift: 0.009, edge: false }));
  if (level === 1) return;
  on(Limb.Head, Has.Bun, () => box(k, 0.085, 0.085, 0.07, 0, 1.67, 0.13, 0xffffff, Dye.HairBack, 'f'));
  on(Limb.Head, Has.Brim, () => limb(k, 8, [[1.67, 0.19, 0.2, 0.006], [1.695, 0.094, 0.106, 0.006]], Dye.Accent, { bottom: true, y: [1.5, 1.6] }));
  on(Limb.Trunk, Has.Pack, () => box(k, 0.27, 0.38, 0.17, 0, 1.05, 0.165, 0xffffff, Dye.Bag, '', [0.86, 0.72]));
  on(Limb.Trunk, Has.Bag, () => { box(k, 0.07, 0.19, 0.24, -0.25, 0.8, 0.02, 0xffffff, Dye.Bag); k.beam([-0.235, 0.98, 0.02], [0.12, 1.445, -0.004], 0.016, 0xffffff, { part: dye(Dye.Bag), h: 0.25, edge: false }); });
  on(Limb.ArmL, Has.Carrier, () => box(k, 0.1, 0.27, 0.27, -J.armX, 0.5, 0, 0xf2ede2, 0));
}

const OPT: SolidOptions = { key: 'person', bones: true, pars: `${GLSL_GLOBALS}\n${POSE_GLSL}`, normal: 'figure(); objectNormal = fN;', vertex: 'transformed = fP;' };
let mat: Solid | null = null, depth: THREE.MeshDepthMaterial | null = null;
/** one material for all of them; never disposed, it is a few hundred bytes and the program stays warm */
export const personMaterial = () => (mat ??= solid({ ...OPT, vertex: `${OPT.vertex}${DYE_GLSL}` }));
export const personShadow = () => (depth ??= shadowOf(OPT));

const HALF = ['iPA', 'iPB', 'iPC', 'iCol'] as const;
/** many people of one level; `shade` adds the simple body for the shadow */
export class Figures {
  readonly mesh: THREE.InstancedMesh; readonly triangles: number; private a: THREE.InstancedBufferAttribute[]; private static base = new Map<string, { g: THREE.BufferGeometry; cut: number }>();
  constructor(readonly max: number, level: 1 | 2 | 0, o: { cast?: boolean; shade?: boolean } = {}) {
    const key = `${level}${o.shade ? 's' : ''}`; let b = Figures.base.get(key); if (!b) { const k = new Kit(); drawBody(k, level); const cut = k.triangles * 3; if (o.shade) drawBody(k, 0); Figures.base.set(key, (b = { g: k.build(), cut })); }
    const g = new THREE.BufferGeometry(), cut = b.cut, all = b.g.index!.count; g.setIndex(b.g.index); for (const [n, a] of Object.entries(b.g.attributes)) g.setAttribute(n, a);
    this.a = HALF.map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }); this.triangles = cut / 3; g.setDrawRange(0, cut);
    const m = (this.mesh = new THREE.InstancedMesh(g, personMaterial(), max)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = o.cast ?? true; m.receiveShadow = true; m.customDepthMaterial = personShadow();
    if (all > cut) { m.onBeforeShadow = () => g.setDrawRange(cut, all - cut); m.onAfterShadow = () => g.setDrawRange(0, cut); }
  }
  place(i: number, m: THREE.Matrix4) { this.mesh.setMatrixAt(i, m); }
  /** heading: 0 = -z (north), clockwise */
  at(i: number, x: number, y: number, z: number, h: number, k: number) { const M = this.mesh.instanceMatrix.array, o = i * 16, c = Math.cos(h) * k, s = Math.sin(h) * k; M[o] = c; M[o + 1] = 0; M[o + 2] = s; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = k; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = -s; M[o + 9] = 0; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1; }
  pose(i: number, p: ArrayLike<number>, w: Wear) {
    const [A, B, D, K] = this.a.map((a) => a.array), o = i * 4; for (let j = 0; j < 4; j++) { A[o + j] = pair(p[j * 2], p[j * 2 + 1]); B[o + j] = pair(p[8 + j * 2], p[9 + j * 2]); }
    D[o] = pair(p[16], p[17]); D[o + 1] = pair(p[18], p[19]); D[o + 2] = w.flags; D[o + 3] = w.accent; K[o] = w.top; K[o + 1] = w.bottom; K[o + 2] = w.skin; K[o + 3] = w.hair;
  }
  commit(n: number) { const m = this.mesh; m.count = n; m.visible = n > 0; if (!n) return; for (const a of this.a) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true; }
  dispose() { this.mesh.removeFromParent(); const g = this.mesh.geometry; /* the body itself is shared */ g.setIndex(null); for (const n of ['position', 'normal', 'color', 'aE', 'aBone']) g.deleteAttribute(n); g.dispose(); this.mesh.dispose(); }
}
/** colours sRGB; `flags` from `has(...)`, plus the hem of a skirt and how wide it falls: see `hem` */
export interface Wear { top: number; bottom: number; skin: number; hair: number; accent: number; flags: number }
/** height of the hem in metres 0..1, width 0..1 */
export const hem = (y: number, wide = 0) => has(Has.Skirt) | (Math.round(Math.min(1, Math.max(0, y)) * 15) << 16) | (Math.round(Math.min(1, wide) * 7) << 20);
/** two values -3.2..3.2 in one float */
const pair = (a: number, b: number) => Math.min(4095, Math.max(0, Math.round((a + 3.2) * 640))) * 4096 + Math.min(4095, Math.max(0, Math.round((b + 3.2) * 640)));

/** still poses for passengers: seat top at 0.46 m */
const still = (o: Partial<Record<number, number>>) => { const p = new Float32Array(POSE); for (const [i, v] of Object.entries(o)) p[+i] = v!; return p; };
const SIT = { 0: 1.5, 1: 1.45, 2: -0.05, 3: -0.365, 4: 1.46, 5: 1.4, 6: -0.06, 7: -0.03 };
export const STILL = {
  sit: still({ ...SIT, 8: 0.62, 9: 0.03, 10: 0.62, 11: 0.5, 12: 0.6, 13: 0.03, 14: 0.66, 15: 0.5, 16: -0.05 }),
  read: still({ ...SIT, 8: 0.55, 9: 0.05, 10: 1.35, 11: 0.45, 12: 0.55, 13: 0.05, 14: 1.35, 15: 0.45, 16: -0.42 }),
  stand: still({ 0: 0.02, 1: 0.02, 4: -0.03, 5: 0.04, 8: 0.05, 9: 0.06, 10: 0.2, 11: 0.3, 12: 0.02, 13: 0.06, 14: 0.2, 15: 0.3 }),
  hold: still({ 0: 0.06, 1: 0.03, 4: -0.06, 5: 0.03, 8: 0.05, 9: 0.06, 10: 0.2, 11: 0.3, 12: 2.45, 13: 0.12, 14: 0.55, 16: -0.04, 17: 0.12 }),
  drive: still({ ...SIT, 0: 1.35, 1: 1.1, 4: 1.3, 5: 1.0, 7: -0.08, 8: 0.95, 9: 0.05, 10: 0.42, 11: 0.12, 12: 0.95, 13: 0.05, 14: 0.42, 15: 0.12 }),
} as const;
export type Still = keyof typeof STILL;
