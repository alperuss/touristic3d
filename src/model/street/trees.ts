/**
 * Trees of the whole view in one draw call per shape and level. Cells only hand over their lists; whenever the camera has moved or turned a little
 * the visible trees are written into the shared buffers: the near ones as models with a shadow, the far ones simpler, fewer and a little bigger.
 */
import * as THREE from 'three';
import type { CellData, Quality, Tree } from '../../contracts';
import { clamp, rng, smoothstep } from '../../core/math';
import type { FrameInfo, TileLayer } from '../../world/layer';
import { detail } from '../../world/detail';
import { blend, solid } from '../kit';
import { blockedBy, clearings } from './ground';
import { KIND, Shape, SHAPES, TALL, treeModel } from './treekit';

const NEAR: Record<Quality, number> = { low: 38, medium: 60, high: 85, ultra: 130 }, MOST: Record<Quality, number> = { low: 700, medium: 1500, high: 2600, ultra: 4500 }, THIN = 9 /* metres: a square of woodland keeps two trees */;
export interface Grove { n: number; m: Float32Array /* 16n */; c: Uint8Array /* 8n: dark, light */; s: Uint8Array /* shape */; rank: Float32Array /* 0..1, the high ones go first when trees are thinned out */; box: [number, number, number, number]; owner: THREE.Object3D | null; hidden: Uint8Array | null; seen: number }

/** CellData.trees -> matrices and colours, woods thinned out. World coordinates. */
export function grove(t: ArrayLike<number>, cx: number, cz: number, w: number, d: number): Grove {
  const all = Math.floor(t.length / 6), g: Grove = { n: 0, m: new Float32Array(all * 16), c: new Uint8Array(all * 8), s: new Uint8Array(all), rank: new Float32Array(all), box: [cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2], owner: null, hidden: null, seen: -1 }, full = new Map<number, number>();
  for (let i = 0; i < all; i++) {
    const j = i * 6, x = t[j] + cx, y = t[j + 1], z = t[j + 2] + cz, k = KIND[t[j + 4] as Tree] ?? KIND[0 as Tree], r = rng((Math.imul(Math.round(x * 10), 73856093) ^ Math.imul(Math.round(z * 10), 19349663)) >>> 0), shrub = k.shape === Shape.Shrub, id = (Math.floor(x / THIN) + 32768) * 131072 + (Math.floor(z / THIN) + 32768) * 2 + (shrub ? 1 : 0), have = full.get(id) ?? 0; r();
    if (have > (shrub ? 0 : 1)) continue; full.set(id, have + 1); const n = g.n++, h = clamp(t[j + 3] || 7, 0.6, 32), sy = h / TALL[k.shape], sx = clamp(sy, 0.42, 1.7) * k.wide * (0.9 + r() * 0.24), a = t[j + 5], c = Math.cos(a), q = Math.sin(a), M = g.m, o = n * 16;
    M[o] = c * sx; M[o + 2] = -q * sx; M[o + 5] = sy; M[o + 8] = q * sx; M[o + 10] = c * sx; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1; g.s[n] = k.shape; g.rank[n] = have ? 0.5 + r() * 0.5 : r();
    const v = r(), to = v < 0.5 ? 0x9bb36a : 0x3f7a5e, f = Math.abs(v - 0.5) * 0.5, l = 0.93 + r() * 0.12; for (const [e, col] of [[0, k.dark], [4, k.light]] as const) { const b = blend(col, to, k.shape === Shape.Round && k.light === 0xf3d3d5 ? 0 : f); g.c[n * 8 + e] = Math.min(255, ((b >> 16) & 255) * l); g.c[n * 8 + e + 1] = Math.min(255, ((b >> 8) & 255) * l); g.c[n * 8 + e + 2] = Math.min(255, (b & 255) * l); g.c[n * 8 + e + 3] = 255; }
  } return g;
}
/**
 * A tree between the camera and the traveller (gFocus) or his vehicle sinks away as a whole and grows again behind it; its shadow stays.
 * uCrown: radius of the crown, its lower and its upper end in the space of the model.
 */
const ASIDE = /* glsl */`
  if ( gFocus.w > 0.01 ) { vec3 o = instanceMatrix[ 3 ].xyz, a = cameraPosition, ab = gFocus.xyz - a; float sy = instanceMatrix[ 1 ].y, ride = step( 1.0, gFocus.w ), u = clamp( dot( o.xz - a.xz, ab.xz ) / max( dot( ab.xz, ab.xz ), 0.01 ), 0.0, 1.0 ), d = distance( o.xz, a.xz + ab.xz * u ), y = a.y + ab.y * u - o.y;
    float R = uCrown.x * length( instanceMatrix[ 0 ].xyz ) + gFocus.w * u * 0.8, crown = ( 1.0 - smoothstep( R, R + 1.0 + ride * 2.0, d ) ) * smoothstep( -1.4, -0.3, y - uCrown.y * sy ) * ( 1.0 - smoothstep( 0.0, 1.5, y - uCrown.z * sy ) ), trunk = ( 1.0 - smoothstep( 0.5, 1.0, d ) ) * ( 1.0 - smoothstep( 0.0, 1.5, y - uCrown.z * sy ) ) * ( 1.0 - ride * smoothstep( 0.2, 0.5, u ) );
    transformed *= 1.0 - max( crown, trunk ); }`;
/** radius, lower and upper end of the crown of a model */
export function crownOf(g: THREE.BufferGeometry): THREE.Vector3 { const p = g.getAttribute('position'); let r = 0, top = 0, low = 1e9; for (let i = 0; i < p.count; i++) { r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i))); top = Math.max(top, p.getY(i)); } for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getZ(i)) > r * 0.45) low = Math.min(low, p.getY(i)); return new THREE.Vector3(r, low, top); }
/** share of the trees that stay at a distance of d metres */
export const share = (d: number) => (d < 130 ? 1 : (130 / d) ** 0.85);

class Set1 { // one shape at one level
  mesh: THREE.InstancedMesh; a: THREE.InstancedBufferAttribute; b: THREE.InstancedBufferAttribute; n = 0;
  constructor(readonly geo: THREE.BufferGeometry, m: THREE.Material, readonly max: number, name: string) {
    const D = THREE.DynamicDrawUsage; this.mesh = new THREE.InstancedMesh(geo, m, max); this.mesh.instanceMatrix.setUsage(D); this.mesh.name = name; this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; geo.setAttribute('iTint', (this.a = new THREE.InstancedBufferAttribute(new Uint8Array(max * 4), 4, true).setUsage(D) as THREE.InstancedBufferAttribute)); geo.setAttribute('iTint2', (this.b = new THREE.InstancedBufferAttribute(new Uint8Array(max * 4), 4, true).setUsage(D) as THREE.InstancedBufferAttribute));
  }
  put(g: Grove, i: number, k: number) { const n = this.n; if (n >= this.max) return; this.n++; const M = this.mesh.instanceMatrix.array as Float32Array, o = n * 16; M.set(g.m.subarray(i * 16, i * 16 + 16), o); if (k !== 1) for (const e of [0, 2, 5, 8, 10]) M[o + e] *= k; (this.a.array as Uint8Array).set(g.c.subarray(i * 8, i * 8 + 4), n * 4); (this.b.array as Uint8Array).set(g.c.subarray(i * 8 + 4, i * 8 + 8), n * 4); }
  done() { this.mesh.count = this.n; this.mesh.visible = this.n > 0; if (!this.n) return; for (const [t, s] of [[this.mesh.instanceMatrix, 16], [this.a, 4], [this.b, 4]] as const) { t.clearUpdateRanges(); t.addUpdateRange(0, this.n * s); t.needsUpdate = true; } }
}

export class TreesLayer implements TileLayer {
  readonly name = 'trees'; readonly lods = [{ radius: 1500 }]; readonly object = new THREE.Group();
  private groves = new Map<THREE.Object3D, Grove>(); private sets: (Set1 | null)[] = []; private at = new THREE.Vector3(1e9, 0, 0); private dir = new THREE.Vector3(); private sig = -1; private k = 1; private v = new THREE.Vector3();
  constructor() { this.object.name = 'trees'; }
  async build(cell: CellData): Promise<THREE.Object3D | null> { if (cell.trees.length < 6) return null; const o = new THREE.Object3D(), g = grove(cell.trees, cell.cx, cell.cz, cell.w, cell.d); o.name = 'trees'; g.owner = o; this.groves.set(o, g); return o; }
  release(o: THREE.Object3D) { this.groves.delete(o); this.sig = -1; }
  private set(s: number, far: boolean): Set1 {
    const i = s * 2 + (far ? 1 : 0); if (this.sets[i]) return this.sets[i]!; const geo = treeModel(s, far).build(), mat = Object.assign(solid({ instanced: true, key: 'tree', glow: 'totalEmissiveRadiance += diffuseColor.rgb * 0.13 * ( 1.0 - gEnv.y );' /* leaves let light through */, pars: 'uniform vec4 gEnv; uniform vec4 gFocus; uniform vec3 uCrown;', uniforms: { uCrown: { value: crownOf(geo) } }, vertex: '{ float w = transformed.y * transformed.y * 0.00055 * gEnv.w; transformed.xz += w * vec2( sin( gEnv.x * 1.3 + instanceMatrix[ 3 ].x * 0.21 ), cos( gEnv.x * 1.1 + instanceMatrix[ 3 ].z * 0.23 ) ); }' + ASIDE }), { name: 'tree' });
    const q = (this.sets[i] = new Set1(geo, mat, far ? 3600 : 420, `trees:${s}:${far ? 'far' : 'near'}`)); q.mesh.castShadow = !far; this.object.add(q.mesh); return q;
  }
  update(f: FrameInfo) {
    let sig = clearings.version * 31 + f.quality.length, host: THREE.Object3D | null = null; for (const o of this.groves.keys()) { const g = o.parent; if (g?.visible) { sig = (sig * 33 + o.id) | 0; host ??= g.parent; } }
    this.object.visible = !f.underground && !!host; if (f.underground || !host) return; if (this.object.parent !== host) host.add(this.object); // into the world, not into the cell: that one is hidden when it leaves the view
    for (let i = 1; i < this.sets.length; i += 2) if (this.sets[i]) this.sets[i]!.mesh.castShadow = detail.r > 70 && detail.r < 480; // from above the far ones throw shadows as well
    const p = f.camera.position, d = f.camera.getWorldDirection(this.v), high = Math.max(0, p.y - f.focus.y); if (sig === this.sig && p.distanceTo(this.at) < 2 + high * 0.04 && d.dot(this.dir) > 0.992) return;
    this.sig = sig; this.at.copy(p); this.dir.copy(d); this.fill(f, p, d);
  }
  private fill(f: FrameInfo, p: THREE.Vector3, dir: THREE.Vector3) {
    const near = NEAR[f.quality], most = MOST[f.quality], cam = f.camera, half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.hypot(1, cam.aspect)) + 0.2, cone = half > 1.45 ? -1 : Math.cos(half), reach = Math.min(1700, cam.far); for (const s of this.sets) if (s) s.n = 0; let n = 0;
    for (const [o, g] of this.groves) {
      if (!o.parent?.visible) continue; if (g.seen !== clearings.version) { g.seen = clearings.version; g.hidden = blockedBy(g.n, (i) => g.m[i * 16 + 12], (i) => g.m[i * 16 + 14], g.box, 1); }
      for (let i = 0; i < g.n; i++) {
        if (g.hidden?.[i]) continue; const j = i * 16, dx = g.m[j + 12] - p.x, dy = g.m[j + 13] + 4 - p.y, dz = g.m[j + 14] - p.z, e = Math.hypot(dx, dy, dz); if (e > reach || (e > 45 && dx * dir.x + dy * dir.y + dz * dir.z < cone * e - 12)) continue; const s = g.s[i];
        if (e < near) { if (s !== Shape.Shrub || e < near * 0.7) this.set(s, false).put(g, i, 1); else this.set(s, true).put(g, i, 1); continue; } if (s === Shape.Shrub && e > near * 2.6) continue;
        const q = share(e) * this.k, u = g.rank[i]; if (u > q) continue; const k = clamp((q - u) / (q * 0.12), 0.05, 1) * (1 + 0.42 * smoothstep(1, 0.25, q)); this.set(s, true).put(g, i, k); n++; // the last ones shrink away, the rest closes the gaps
      }
    }
    for (const s of this.sets) s?.done(); this.k = clamp(this.k * clamp(most / Math.max(n, 1), 0.7, 1.15), 0.12, 1);
  }
  get stats() { let tris = 0, calls = 0; for (const s of this.sets) if (s?.mesh.visible) { calls++; tris += (s.geo.index!.count / 3) * s.n; } return { calls, tris, shapes: SHAPES }; }
  dispose() { this.groves.clear(); this.object.removeFromParent(); this.sig = -1; }
}
