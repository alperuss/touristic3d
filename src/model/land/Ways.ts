import * as THREE from 'three';
import type { NetBlock } from '../../contracts';
import { solid, MAP } from '../kit';
import { geometryOf, run } from './client';
import { REACH, wayInput } from './bands';

/** x: how far the bands have opened 0..1, y: size of a pixel at one metre from the camera */
const LENS = { value: new THREE.Vector2(0, 0.001) };
/** metres above the street at which the bands are drawn, seen from `d` metres: what lies on them (names) goes higher */
export const wayLift = (d: number, lay = 0) => (0.3 + lay * 0.1) * (1 + d / 220);
const VERTEX = /* glsl */`
  { vec3 wp = ( modelMatrix * vec4( position, 1.0 ) ).xyz; float wd = distance( cameraPosition, wp ), px = wd * uLens.y;
    transformed.xz += normal.xz * ${REACH.toFixed(1)} * ( max( aE.x * uLens.x, aE.y * px ) + aE.z * px ) * uLens.x; transformed.y += ( 0.3 + aE.w * 0.1 ) * ( 1.0 + wd / 220.0 ); vE = vec4( 99.0 ); }`;
/** lanes farther away than this many metres are too fine to be told apart: only the bigger streets go on */
const LANES = 1500, STREETS = 5200, MOST = 48;
interface Way { mesh: THREE.Mesh | null; cuts: number[]; x: number; z: number; r: number; fine: boolean }

/** Streets and tracks of a city seen from above. One draw call per block. */
export class Ways {
  readonly object = new THREE.Group(); private blocks = new Map<number, Way>(); private turn = new Map<number, object>(); private at = new THREE.Vector3();
  private material = solid({ key: 'way', uniforms: { uLens: LENS }, pars: 'uniform vec2 uLens;', normal: 'objectNormal = vec3( 0.0, 1.0, 0.0 );', vertex: VERTEX, glow: 'totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.8, 0.5 ) * gEnv.y * ( vPart > 0.5 ? 0.34 : 0.05 );' });
  constructor() { this.object.name = 'ways'; this.object.visible = false; }
  has(key: number) { return this.blocks.has(key); }
  /** @param fine from the complete block: takes the place of what a route search has loaded */
  async add(n: NetBlock, fine = true): Promise<void> {
    const old = this.blocks.get(n.key); if (old && (old.fine || !fine)) return; let x0 = 1e12, x1 = -1e12, z0 = 1e12, z1 = -1e12; for (const v of [n.drive.v, n.walk.v]) for (let i = 0; i < v.length; i += 3) { if (v[i] < x0) x0 = v[i]; if (v[i] > x1) x1 = v[i]; if (v[i + 2] < z0) z0 = v[i + 2]; if (v[i + 2] > z1) z1 = v[i + 2]; }
    const w: Way = { mesh: old?.mesh ?? null, cuts: old?.cuts ?? [], x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2, fine }; this.blocks.set(n.key, w); if (x1 < x0) return; const turn = {}; this.turn.set(n.key, turn);
    const d = await run('ways', wayInput(n, w.x, w.z)); if (this.turn.get(n.key) !== turn || this.blocks.get(n.key) !== w) return; if (w.mesh) this.free(w.mesh); w.mesh = null; if (!d) return;
    const g = geometryOf(d, true /* few: after a lost context they are sent again */); g.setAttribute('aE', new THREE.BufferAttribute(d.lens, 4)); const m = (w.mesh = new THREE.Mesh(g, this.material)); g.boundingSphere!.radius += 30; w.cuts = d.cuts; m.position.set(w.x, 0, w.z); m.updateMatrix(); m.matrixAutoUpdate = false; m.receiveShadow = true; m.renderOrder = 2; m.name = `ways ${n.key}`; this.object.add(m);
  }
  /** @param H height of the picture in pixels */
  update(f: { camera: THREE.Camera; focus: THREE.Vector3 }, H: number): void {
    this.object.visible = MAP.value > 0.02; if (!this.object.visible) return; const c = f.camera as THREE.PerspectiveCamera; LENS.value.set(THREE.MathUtils.smoothstep(MAP.value, 0.1, 0.6), (2 * Math.tan((c.fov * Math.PI) / 360)) / Math.max(200, H)); this.at.copy(c.position);
    for (const w of this.blocks.values()) if (w.mesh) { const d = Math.hypot(Math.max(0, Math.hypot(w.x - this.at.x, w.z - this.at.z) - w.r), this.at.y - w.mesh.geometry.boundingSphere!.center.y); w.mesh.geometry.setDrawRange(0, w.cuts[d > STREETS ? 0 : d > LANES ? 1 : 2]); }
    if (this.blocks.size > MOST) { let k = -1, far = 0; for (const [q, w] of this.blocks) { const d = Math.hypot(w.x - f.focus.x, w.z - f.focus.z); if (d > far) { far = d; k = q; } } this.remove(k); }
  }
  private free(m: THREE.Mesh) { m.geometry.dispose(); m.removeFromParent(); }
  remove(key: number) { const w = this.blocks.get(key); if (w?.mesh) this.free(w.mesh); this.blocks.delete(key); this.turn.delete(key); }
  dispose() { for (const k of [...this.blocks.keys()]) this.remove(k); this.material.dispose(); this.object.removeFromParent(); }
}
