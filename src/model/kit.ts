/**
 * The look of the whole app: a clean architect's site model. Plain colours without textures, fine pencil lines along the edges, soft light,
 * pale haze. Houses are clay and cream, roads slate, land sage green; what belongs to the visitor's own trip is royal blue, the way there cyan.
 *
 * ONE material draws nearly everything (`solid`), so a city needs a handful of shaders and opens quickly. A vertex carries
 *   position, normal, color = sRGB + part number in alpha (`Part`), aE = distance in metres to up to four edges that get a pencil line (99 = none)
 * and, where something moves, aBone. `Kit` builds such geometry from boxes, prisms, cylinders ...; one Kit = one draw call.
 */
import * as THREE from 'three';
import { extend, G, GLSL_GLOBALS } from '../core/env';

/** sRGB. Take colours from here; new ones only where a thing needs its own (flags, line colours). */
export const C = {
  white: 0xf3f4f3, clay: 0xe3e2dc, clay2: 0xc6cbcd, shade: 0x98a1a8, dark: 0x5f6975, ink: 0x2c3444, navy: 0x0b1b4d,
  royal: 0x1746cc, blue: 0x2a5ce6, sky: 0x9fb8ff, cyan: 0x39ced4, amber: 0xf0ae30, orange: 0xf37a2c, coral: 0xd8583f,
  glass: 0x7ea9bf, pave: 0xd3d1c8, kerb: 0xe4e2da, stone: 0xddd6c6, road: 0x626b76, lane: 0x727b85, mark: 0xeceee9, land: 0xb7c094, park: 0x9fb67c, wood: 0x86a56f, sand: 0xe2d3a8, soil: 0xc9b68d, rock: 0x9aa0a4, snow: 0xf4f8fb, water: 0x5aa6ba, deep: 0x3f8aa3,
  leaf: 0x4c7a52, leaf2: 0x6b955e, pine: 0x2f5a45, trunk: 0x8a7358, tile: 0xc4735a, slate: 0x8b97a3, skin: 0xd8a786, timber: 0xa98258, steel: 0xb4bdc6, black: 0x343b47,
} as const;

/** what a surface is, in the alpha of its colour */
export const enum Part {
  Plain = 0,
  Tint = 1, /** takes the colour of the object (vehicle livery, clothes): `tint` of the material or `iTint` of an instance, multiplied with the vertex colour */
  Glass = 2, /** a pane: a little sky by day, some of them lit at night */
  Lamp = 3, /** shines at night in its own colour */
  Glow = 4, /** always shines: displays, screens, the way */
  Tint2 = 5, /** second colour: `tint2` / iTint2 */
  Brake = 6, /** tail lights: `uBrake` */
  Cabin = 7, /** inside of a vehicle: lit by lamps of its own, a little by day, warm at night */
}
const NONE = 99;

export interface SolidOptions {
  tint?: number; tint2?: number;
  /** drawn many times: per-instance `iTint` (and `iTint2`), sRGB bytes 0..1, see `Pool` */ instanced?: boolean;
  /** extra vertex code for moving parts; the same code goes to the shadow (`shadowOf`). May change `transformed`; `normal` may change `objectNormal`. aBone is declared with `bones` */
  key?: string; bones?: boolean; pars?: string; vertex?: string; normal?: string; uniforms?: Record<string, THREE.IUniform>;
  /** the camera may stand behind it: dithered hole towards the traveller (houses, trees, shelters) */ cutaway?: boolean;
  side?: THREE.Side; transparent?: boolean; opacity?: number;
}
export type Solid = THREE.MeshLambertMaterial & { uniforms2: { uTint: { value: THREE.Color }; uTint2: { value: THREE.Color }; uBrake: { value: number }; uLit: { value: number } } };
const PARS = /* glsl */`varying vec4 vE; flat varying float vPart; flat varying float vRnd;`;
const TINT = /* glsl */`uniform vec3 uTint; uniform vec3 uTint2; uniform float uBrake; uniform float uLit;`;
/** strength of the pencil lines 0..1 for everybody; bird's eye turns it down */
export const LINES = { value: 1 };

/** the one material. Every call gives a new one with its own tint, all of them share one program per set of options */
export function solid(o: SolidOptions = {}): Solid {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, side: o.side ?? THREE.FrontSide, transparent: !!o.transparent, opacity: o.opacity ?? 1 }) as Solid;
  m.uniforms2 = { uTint: { value: new THREE.Color(o.tint ?? 0xffffff) }, uTint2: { value: new THREE.Color(o.tint2 ?? 0xffffff) }, uBrake: { value: 0 }, uLit: { value: 0.55 } };
  extend(m, {
    key: `solid ${o.key ?? ''} ${o.instanced ? 'i' : ''}${o.bones ? 'b' : ''}${o.cutaway ? 'c' : ''}`, uniforms: { ...m.uniforms2, uLines: LINES, ...o.uniforms }, cutaway: o.cutaway,
    vertexPars: `${PARS}\nattribute vec4 aE; ${o.bones ? 'attribute float aBone;' : ''}\n${TINT}\n${o.instanced ? 'attribute vec3 iTint; attribute vec3 iTint2;' : ''}\n${o.pars ?? ''}`,
    normal: o.normal,
    vertex: /* glsl */`
      { float part = floor( color.a * 255.0 + 0.5 ); vPart = part; vE = aE; vec3 c = pow( color.rgb, vec3( 2.2 ) );
        ${o.instanced ? 'vec3 t1 = pow( iTint, vec3( 2.2 ) ), t2 = pow( iTint2, vec3( 2.2 ) );' : 'vec3 t1 = uTint, t2 = uTint2;'}
        if ( part == 1.0 ) c *= t1; else if ( part == 5.0 ) c *= t2; vColor = vec4( c, 1.0 );
        vec3 sp = position; ${o.instanced ? 'sp += instanceMatrix[ 3 ].xyz;' : ''} vRnd = fract( sin( dot( floor( sp * 0.41 ), vec3( 12.99, 78.23, 37.72 ) ) ) * 43758.5 ); }
      ${o.vertex ?? ''}`,
    fragmentPars: `${PARS}\n${TINT}\nuniform float uLines;`,
    color: SOLID_COLOR, emissive: SOLID_GLOW,
  });
  // `color` is unpacked above, three's own line would multiply it again
  const before = m.onBeforeCompile; m.onBeforeCompile = (s, r) => { before.call(m, s, r); s.vertexShader = s.vertexShader.replace('#include <color_vertex>', ''); };
  return m;
}
const SOLID_COLOR = /* glsl */`
  { vec4 w = fwidth( vE ), q = vE / max( w, vec4( 1e-5 ) ); float d = min( min( q.x, q.y ), min( q.z, q.w ) ), far = length( vFogW - cameraPosition );
    float k = ( 1.0 - smoothstep( 0.5, 1.5, d ) ) * uLines * ( 1.0 - smoothstep( 90.0, 420.0, far ) );
    float lum = dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ); diffuseColor.rgb = lum < 0.16 ? mix( diffuseColor.rgb, vec3( 0.35, 0.48, 1.0 ), k * 0.4 ) : mix( diffuseColor.rgb, vec3( 0.026, 0.035, 0.058 ), k * 0.26 ); }`;
const SOLID_GLOW = /* glsl */`
  { float n = gEnv.y; if ( vPart == 4.0 ) totalEmissiveRadiance += diffuseColor.rgb * 0.75;
    else if ( vPart == 3.0 ) totalEmissiveRadiance += diffuseColor.rgb * n * 1.6;
    else if ( vPart == 6.0 ) totalEmissiveRadiance += diffuseColor.rgb * uBrake * 1.3;
    else if ( vPart == 7.0 ) totalEmissiveRadiance += diffuseColor.rgb * mix( vec3( 0.14 ), vec3( 0.86, 0.68, 0.44 ), n );
    else if ( vPart == 2.0 ) totalEmissiveRadiance += mix( diffuseColor.rgb * 0.22 * ( 1.0 - n ), vec3( 1.0, 0.72, 0.36 ) * 0.85, n * step( vRnd, uLit ) ); }`;

/** depth material for the shadow of a mesh whose vertices move (`bones`, `vertex`): mesh.customDepthMaterial = shadowOf(options) */
export function shadowOf(o: SolidOptions): THREE.MeshDepthMaterial {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => { Object.assign(s.uniforms, o.uniforms); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${GLSL_GLOBALS}\n${o.bones ? 'attribute float aBone;' : ''}\n${o.pars ?? ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvec3 objectNormal = vec3( 0.0, 1.0, 0.0 );\n${o.normal ?? ''}\n${o.vertex ?? ''}`); Object.assign(s.uniforms, { gEnv: { value: G.gEnv } }); };
  m.customProgramCacheKey = () => `solid shadow ${o.key ?? ''}`; return m;
}

// --- geometry ------------------------------------------------------------------------------
export type P3 = readonly [number, number, number];
export interface Look { part?: Part; /** darker towards the foot, 0..1 (default 0.1) */ grad?: number; /** pencil lines (default true) */ edge?: boolean }
const half = THREE.DataUtils.toHalfFloat, NO = half(NONE);
const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler(), UP = new THREE.Vector3(0, 1, 0);

/** Collects faces. Coordinates in metres, Y up, a model's front is -Z. */
export class Kit {
  private p: number[] = []; private n: number[] = []; private c: number[] = []; private e: number[] = []; private b: number[] = []; private i: number[] = []; private m = new THREE.Matrix4(); private stack: THREE.Matrix4[] = []; private flip = false;
  /** moving part the next faces belong to (needs `bones`) */ bone = 0;
  get triangles() { return this.i.length / 3; }
  /** everything drawn inside `f` is moved and turned: position, then rotation about y (counter-clockwise seen from above), x, z */
  at(x: number, y: number, z: number, ry: number, f: () => void, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1): this {
    this.stack.push(this.m.clone()); this.m.multiply(_m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')), _b.set(sx, sy, sz))); const was = this.flip; if (sx * sy * sz < 0) this.flip = !this.flip; f(); this.flip = was; this.m = this.stack.pop()!; return this;
  }
  /** left and right */
  both(f: (s: 1 | -1) => void): this { f(1); f(-1); return this; }
  private v(p: P3, n: THREE.Vector3, col: number, dark: number, part: Part, e: readonly number[]) {
    _p.set(...p).applyMatrix4(this.m); this.p.push(_p.x, _p.y, _p.z); this.n.push(n.x, n.y, n.z); const k = 1 - dark;
    this.c.push(((col >> 16) & 255) * k, ((col >> 8) & 255) * k, (col & 255) * k, part); this.e.push(e[0], e[1], e[2], e[3]); this.b.push(this.bone); return this.p.length / 3 - 1;
  }
  private tri(a: number, b: number, c: number) { if (this.flip) this.i.push(a, c, b); else this.i.push(a, b, c); }
  /** flat polygon with 3 or 4 corners, counter-clockwise from outside; `lines[k]` = pencil line on the side k -> k+1 */
  face(q: readonly P3[], col: number, o: Look & { lines?: readonly boolean[]; /** y range for `grad` */ y?: readonly [number, number]; normals?: readonly P3[] } = {}): this {
    _a.set(q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]); _b.set(q[q.length - 1][0] - q[0][0], q[q.length - 1][1] - q[0][1], q[q.length - 1][2] - q[0][2]); const flat = _a.cross(_b).normalize().clone(), nm = new THREE.Matrix3().getNormalMatrix(this.m), wn = flat.clone().applyMatrix3(nm).normalize();
    const g = o.grad ?? 0, [lo, hi] = o.y ?? [0, 1], ids: number[] = [], L = q.length, dist = (k: number, p: P3) => { const a = q[k], b = q[(k + 1) % L], x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], l = Math.hypot(x, y, z) || 1, t = ((p[0] - a[0]) * x + (p[1] - a[1]) * y + (p[2] - a[2]) * z) / (l * l); return Math.hypot(p[0] - a[0] - x * t, p[1] - a[1] - y * t, p[2] - a[2] - z * t); };
    q.forEach((p, k) => { const e = [0, 1, 2, 3].map((s) => (s < L && o.edge !== false && (o.lines?.[s] ?? true) ? half(Math.min(NONE, dist(s, p))) : NO)); ids.push(this.v(p, o.normals ? _n.set(...o.normals[k]).applyMatrix3(nm).normalize() : wn, col, g ? g * (1 - Math.min(1, Math.max(0, (p[1] - lo) / (hi - lo || 1)))) : 0, o.part ?? Part.Plain, e)); });
    this.tri(ids[1], ids[2], ids[0]); if (L > 3) this.tri(ids[2], ids[3], ids[0]); /* the last corner decides for `flat` values: the same one for both halves */ return this;
  }
  /** x, z = centre, y = underside; `skip`: faces nobody sees, letters of t(op) b(ottom) l(eft) r(ight) f(ront, -z) a(ft) */
  box(w: number, h: number, d: number, x: number, y: number, z: number, col: number, o: Look & { skip?: string; /** the top is narrower: share of w and d */ taper?: readonly [number, number]; shift?: number /* z of the top */ } = {}): this {
    const [tx, tz] = o.taper ?? [1, 1], X = w / 2, Z = d / 2, U = X * tx, V = Z * tz, s = o.shift ?? 0, Y = y + h, k = { grad: 0.1, ...o, y: [y, Y] as [number, number] }, no = o.skip ?? '';
    const A: P3 = [x - X, y, z - Z], B: P3 = [x + X, y, z - Z], D: P3 = [x + X, y, z + Z], E: P3 = [x - X, y, z + Z], a: P3 = [x - U, Y, z - V + s], b: P3 = [x + U, Y, z - V + s], c: P3 = [x + U, Y, z + V + s], e: P3 = [x - U, Y, z + V + s];
    if (!no.includes('f')) this.face([B, A, a, b], col, k); if (!no.includes('a')) this.face([E, D, c, e], col, k); if (!no.includes('l')) this.face([A, E, e, a], col, k); if (!no.includes('r')) this.face([D, B, b, c], col, k); if (!no.includes('t')) this.face([e, c, b, a], col, k); if (!no.includes('b')) this.face([A, B, D, E], col, k); return this;
  }
  /** outline in the plane (x, z), counter-clockwise seen from above, pulled up from y to y + h; for convex outlines the lid is closed */
  prism(o2: readonly (readonly [number, number])[], y: number, h: number, col: number, o: Look & { lid?: boolean; floor?: boolean; smooth?: boolean } = {}): this {
    const n = o2.length, k = { grad: 0.1, ...o, y: [y, y + h] as [number, number] }; const N = o2.map((_, i) => { const a = o2[(i + n - 1) % n], b = o2[(i + 1) % n]; return [-(a[1] - b[1]), 0, a[0] - b[0]] as P3; });
    for (let i = 0; i < n; i++) { const a = o2[i], b = o2[(i + 1) % n]; this.face([[a[0], y, a[1]], [b[0], y, b[1]], [b[0], y + h, b[1]], [a[0], y + h, a[1]]].reverse() as unknown as P3[], col, { ...k, lines: o.smooth ? [true, false, true, false] : undefined, normals: o.smooth ? [N[i], N[(i + 1) % n], N[(i + 1) % n], N[i]].reverse() : undefined }); }
    if (o.lid !== false) this.fan(o2, y + h, col, o, true); if (o.floor) this.fan(o2, y, col, o, false); return this;
  }
  private fan(o2: readonly (readonly [number, number])[], y: number, col: number, o: Look, up: boolean) { const n = o2.length; for (let i = 1; i < n - 1; i++) { const t: P3[] = [[o2[0][0], y, o2[0][1]], [o2[i][0], y, o2[i][1]], [o2[i + 1][0], y, o2[i + 1][1]]], l = [i === 1, true, i === n - 2]; if (up) this.face([t[0], t[2], t[1]], col, { ...o, grad: 0, lines: [l[2], l[1], l[0]] }); else this.face(t, col, { ...o, grad: 0, lines: l }); } }
  /** round body from (r0, y0) to (r1, y1) along `axis`, centred on x, z (or the matching pair); pencil lines on the rims only */
  cyl(r0: number, r1: number, h: number, x: number, y: number, z: number, col: number, o: Look & { seg?: number; axis?: 'x' | 'y' | 'z'; caps?: boolean; /** also a line along each corner */ sharp?: boolean } = {}): this {
    const n = o.seg ?? 12, draw = () => { const P = (r: number, i: number, yy: number): P3 => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * r, yy, Math.sin(a) * r]; }, sl = (r0 - r1) / (h || 1), N = (i: number): P3 => { const a = (i / n) * Math.PI * 2; return [Math.cos(a), sl, Math.sin(a)]; }, k = { grad: 0.1, ...o, y: [0, h] as [number, number] };
      for (let i = 0; i < n; i++) { const nn = o.sharp ? undefined : ([N(i), N(i), N(i + 1), N(i + 1)] as P3[]), ln = [!!o.sharp, true, !!o.sharp, true]; if (r1 > 0.001 && r0 > 0.001) this.face([P(r0, i, 0), P(r1, i, h), P(r1, i + 1, h), P(r0, i + 1, 0)], col, { ...k, normals: nn, lines: ln }); else if (r1 <= 0.001) this.face([P(r0, i, 0), [0, h, 0], P(r0, i + 1, 0)], col, { ...k, normals: nn && [nn[0], nn[1], nn[2]], lines: [!!o.sharp, !!o.sharp, true] }); else this.face([[0, 0, 0], P(r1, i, h), P(r1, i + 1, h)], col, { ...k, normals: nn && [nn[0], nn[1], nn[2]], lines: [false, true, false] }); }
      if (o.caps !== false) for (let i = 0; i < n; i++) { if (r1 > 0.001) this.face([[0, h, 0], P(r1, i + 1, h), P(r1, i, h)], col, { part: o.part, edge: o.edge, lines: [false, true, false] }); if (r0 > 0.001) this.face([[0, 0, 0], P(r0, i, 0), P(r0, i + 1, 0)], col, { part: o.part, edge: o.edge, lines: [false, true, false] }); } };
    if (o.axis === 'x') return this.at(x - h / 2, y, z, 0, draw, 0, -Math.PI / 2); if (o.axis === 'z') return this.at(x, y, z - h / 2, 0, draw, Math.PI / 2); return this.at(x, y, z, 0, draw);
  }
  /** profile [radius, y] turned about the y axis through x, z; smooth across, `sharp` rings where the profile bends more than 40 degrees get a line */
  lathe(profile: readonly (readonly [number, number])[], x: number, y: number, z: number, col: number, o: Look & { seg?: number; from?: number; to?: number } = {}): this {
    const n = o.seg ?? 16, a0 = o.from ?? 0, a1 = o.to ?? Math.PI * 2, L = profile.length, nr = (j: number): [number, number] => { const a = profile[Math.max(0, j - 1)], b = profile[Math.min(L - 1, j + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; }, seg = (j: number) => Math.atan2(profile[j + 1][1] - profile[j][1], profile[j + 1][0] - profile[j][0]), bend = (j: number) => j > 0 && j < L - 1 && Math.abs(seg(j) - seg(j - 1)) > 0.7, ys = profile.map((p) => p[1]), lo = Math.min(...ys), hi = Math.max(...ys);
    return this.at(x, y, z, 0, () => { for (let j = 0; j < L - 1; j++) { const [r0, y0] = profile[j], [r1, y1] = profile[j + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1, f: [number, number] = [(y1 - y0) / l, -(r1 - r0) / l], n0 = bend(j) ? f : nr(j), n1 = bend(j + 1) ? f : nr(j + 1);
      for (let i = 0; i < n; i++) { const A = a0 + ((a1 - a0) * i) / n, B = a0 + ((a1 - a0) * (i + 1)) / n, P = (r: number, yy: number, t: number): P3 => [Math.cos(t) * r, yy, Math.sin(t) * r], N = (q: [number, number], t: number): P3 => [Math.cos(t) * q[0], q[1], Math.sin(t) * q[0]], ring = [j === 0 || bend(j), j === L - 2 || bend(j + 1)], k = { grad: 0.08, ...o, y: [lo, hi] as [number, number] };
        if (r0 < 1e-3) this.face([P(r0, y0, A), P(r1, y1, A), P(r1, y1, B)], col, { ...k, normals: [N(n0, A), N(n1, A), N(n1, B)], lines: [false, ring[1], false] }); else if (r1 < 1e-3) this.face([P(r0, y0, A), P(r1, y1, A), P(r0, y0, B)], col, { ...k, normals: [N(n0, A), N(n1, A), N(n0, B)], lines: [false, false, ring[0]] });
        else this.face([P(r0, y0, A), P(r1, y1, A), P(r1, y1, B), P(r0, y0, B)], col, { ...k, normals: [N(n0, A), N(n1, A), N(n1, B), N(n0, B)], lines: [false, ring[1], false, ring[0]] }); } } });
  }
  ball(r: number, x: number, y: number, z: number, col: number, o: Look & { seg?: number; squash?: number } = {}): this { const n = o.seg ?? 10, m = Math.max(3, n >> 1), k = o.squash ?? 1; return this.lathe(Array.from({ length: m + 1 }, (_, j) => { const a = -Math.PI / 2 + (Math.PI * j) / m; return [Math.max(0, Math.cos(a) * r), Math.sin(a) * r * k] as const; }), x, y, z, col, { edge: false, ...o, seg: n }); }
  /** square bar between two points */
  beam(a: P3, b: P3, t: number, col: number, o: Look & { h?: number } = {}): this { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(); if (l < 1e-6) return this; this.stack.push(this.m.clone()); _q.setFromUnitVectors(UP, d.normalize()); this.m.multiply(_m.compose(_p.set(...a), _q, _s)); this.box(t, l, o.h ?? t, 0, 0, 0, col, { grad: 0, ...o }); this.m = this.stack.pop()!; return this; }
  /** window pane, screen or lamp on a wall: centre, size, facing (nx, nz); stands 2 cm proud */
  pane(w: number, h: number, x: number, y: number, z: number, nx: number, nz: number, col: number = C.glass, o: Look & { lift?: number } = {}): this { const t = o.lift ?? 0.02, X = x + nx * t, Z = z + nz * t, u = (w / 2) * nz, v = (-w / 2) * nx; return this.face([[X - u, y - h / 2, Z - v], [X + u, y - h / 2, Z + v], [X + u, y + h / 2, Z + v], [X - u, y + h / 2, Z - v]], col, { part: Part.Glass, ...o }); }
  arrays(): SolidArrays { return { position: Float32Array.from(this.p), normal: Int8Array.from(this.n, (v) => Math.round(v * 127)), color: Uint8Array.from(this.c, (v) => Math.round(v)), aE: Uint16Array.from(this.e), aBone: this.b.some((v) => v) ? Uint8Array.from(this.b) : undefined, index: this.p.length / 3 > 65535 ? Uint32Array.from(this.i) : Uint16Array.from(this.i) }; }
  build(): THREE.BufferGeometry { return toGeometry(this.arrays()); }
  /** ready mesh that casts and receives shadows */
  mesh(m: THREE.Material): THREE.Mesh { const o = new THREE.Mesh(this.build(), m); o.castShadow = o.receiveShadow = true; return o; }
}
/** plain arrays, can be sent from a worker */
export interface SolidArrays { position: Float32Array; normal: Int8Array /* xyz */; color: Uint8Array /* rgb sRGB, part */; aE: Uint16Array /* half floats */; aBone?: Uint8Array; index: Uint16Array | Uint32Array }
export function toGeometry(a: SolidArrays): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a.position, 3)); const n = new Int8Array((a.normal.length / 3) * 4); for (let i = 0, k = 0; i < n.length; i += 4) { n[i] = a.normal[k++]; n[i + 1] = a.normal[k++]; n[i + 2] = a.normal[k++]; } g.setAttribute('normal', new THREE.BufferAttribute(n, 4, true)); // four bytes, or the driver has to unpack them
  g.setAttribute('color', new THREE.BufferAttribute(a.color, 4, true)); g.setAttribute('aE', new THREE.Float16BufferAttribute(a.aE, 4)); if (a.aBone) g.setAttribute('aBone', new THREE.BufferAttribute(a.aBone, 1)); g.setIndex(new THREE.BufferAttribute(a.index, 1)); return g;
}

/** Many copies of one geometry with colours of their own. */
export class Pool {
  readonly mesh: THREE.InstancedMesh; private a: THREE.InstancedBufferAttribute; private b: THREE.InstancedBufferAttribute; private static d = new THREE.Object3D();
  constructor(g: THREE.BufferGeometry, m: THREE.Material, readonly max: number, o: { cast?: boolean; receive?: boolean } = {}) {
    this.mesh = new THREE.InstancedMesh(g, m, max); this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = o.cast ?? true; this.mesh.receiveShadow = o.receive ?? true; g.setAttribute('iTint', (this.a = new THREE.InstancedBufferAttribute(new Uint8Array(max * 4).fill(255), 4, true))); g.setAttribute('iTint2', (this.b = new THREE.InstancedBufferAttribute(new Uint8Array(max * 4).fill(255), 4, true)));
  }
  set(i: number, x: number, y: number, z: number, heading: number, tint = 0xffffff, tint2 = 0xffffff, scale: number | P3 = 1): void {
    const d = Pool.d; d.position.set(x, y, z); d.rotation.set(0, -heading, 0); if (typeof scale === 'number') d.scale.setScalar(scale); else d.scale.set(...scale); d.updateMatrix(); this.mesh.setMatrixAt(i, d.matrix); this.a.setXYZ(i, ((tint >> 16) & 255) / 255, ((tint >> 8) & 255) / 255, (tint & 255) / 255); this.b.setXYZ(i, ((tint2 >> 16) & 255) / 255, ((tint2 >> 8) & 255) / 255, (tint2 & 255) / 255);
  }
  commit(n: number): void { this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = this.a.needsUpdate = this.b.needsUpdate = true; }
  dispose(): void { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.dispose(); }
}
/** sRGB mix, t = 0..1 */
export const blend = (a: number, b: number, t: number): number => { const f = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t); return (f(16) << 16) | (f(8) << 8) | f(0); };
