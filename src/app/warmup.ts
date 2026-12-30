/**
 * Shaders compile in the driver's own threads. Whatever needs a new one stays out of the picture until it is ready, because drawing
 * with an unfinished program stops the whole page for up to a second (Windows is the slowest). Nothing waits longer than PATIENCE.
 */
import * as THREE from 'three';

type Drawn = THREE.Object3D & Partial<Pick<THREE.InstancedMesh, 'material' | 'geometry' | 'instanceColor' | 'customDepthMaterial'>> & { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean; isInstancedMesh?: boolean; isSkinnedMesh?: boolean; count?: number };
interface Program { isReady(): boolean }
interface Variant { ready: boolean; since: number; mats: THREE.Material[]; wait: Drawn[] }
const PATIENCE = 6000, PER_FRAME = 3; // the first use of a finished program still reads its uniforms: a few per frame

export class Warmup {
  private known = new WeakMap<THREE.Material, Map<number, Variant>>(); private seen = new WeakMap<THREE.Object3D, unknown>(); private open: Variant[] = [];
  private held = new Map<Drawn, { n: number; mask: number }>(); private fresh: Drawn[] = []; private used = new WeakSet<Program>(); private target = new THREE.WebGLRenderTarget(1, 1);
  constructor(private r: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.Camera) {}
  /** programs on their way */
  get pending() { return this.open.length; }
  /** after a lost context every program is gone */
  reset() { for (const [o, h] of this.held) o.layers.mask = h.mask; this.held.clear(); this.open = []; this.known = new WeakMap(); this.seen = new WeakMap(); this.used = new WeakSet(); }

  /** once per frame, before the picture */
  update() {
    let n = 0; const now = performance.now();
    if (this.open.length) this.open = this.open.filter((v) => { if (n >= PER_FRAME || !(this.done(v) || now - v.since > PATIENCE)) return true; n++; this.go(v); return false; });
    this.fresh.length = 0; this.scene.traverseVisible(this.look); if (!this.fresh.length) return; const col: Drawn[] = [], dep: Drawn[] = [];
    for (const o of this.fresh) {
      const k = flags(o), list = Array.isArray(o.material) ? o.material : [o.material!];
      if (list.some((m) => this.needs(m, k, o, now))) col.push(o);
      if (o.castShadow && o.customDepthMaterial && this.needs(o.customDepthMaterial, k, o, now)) dep.push({ ...stub, material: o.customDepthMaterial, geometry: o.geometry, isMesh: true, isInstancedMesh: o.isInstancedMesh, instanceColor: o.instanceColor, receiveShadow: false } as unknown as Drawn);
    }
    try {
      if (col.length) this.r.compile(bag(col), this.camera, this.scene);
      if (dep.length) { const fog = this.scene.fog, t = this.r.getRenderTarget(); this.scene.fog = null; this.r.setRenderTarget(this.target); this.r.compile(bag(dep), this.camera, this.scene); this.r.setRenderTarget(t); this.scene.fog = fog; } // the shadow pass draws into a target and knows no fog
    } catch (e) { console.warn('shader warm-up', e); }
    // a new material with a program that is in use already (every far cell of the ground has its own) need not wait for its turn
    this.open = this.open.filter((v) => { if (v.since !== now) return true; const p = this.programs(v); if (!p.length || !p.every((q) => this.used.has(q))) return true; this.go(v); return false; });
  }
  private look = (q: THREE.Object3D) => { const o = q as Drawn; if (!(o.isMesh || o.isPoints || o.isLine || o.isSprite) || !o.material || this.seen.get(o) === o.material || o.count === 0) return; this.seen.set(o, o.material); this.fresh.push(o); };
  /** hides the object while this material's program is on its way; true = nobody has asked for that program yet */
  private needs(m: THREE.Material, k: number, o: Drawn, now: number): boolean {
    let q = this.known.get(m); if (!q) this.known.set(m, (q = new Map())); let v = q.get(k); const neu = !v; if (!v) { q.set(k, (v = { ready: false, since: now, mats: [m], wait: [] })); this.open.push(v); }
    if (!v.ready) { const h = this.held.get(o); if (h) h.n++; else { this.held.set(o, { n: 1, mask: o.layers.mask }); o.layers.mask = 0; } v.wait.push(o); } return neu;
  }
  private release(o: Drawn) { const h = this.held.get(o); if (h && !--h.n) { o.layers.mask = h.mask; this.held.delete(o); } }
  private go(v: Variant) { v.ready = true; for (const p of this.programs(v)) this.used.add(p); for (const o of v.wait) this.release(o); v.wait.length = 0; }
  private programs(v: Variant): Program[] { const P = (this.r as unknown as { properties: { get(o: object): { programs?: Map<string, Program> } } }).properties; return v.mats.flatMap((m) => [...(P.get(m).programs?.values() ?? [])]); }
  private done(v: Variant) { return this.programs(v).every((p) => p.isReady()); }
}
const stub = { isObject3D: true, morphTargetInfluences: undefined, morphTexture: null };
/** what `compile` needs of a scene */
const bag = (l: Drawn[]) => ({ traverse: (f: (o: THREE.Object3D) => void) => l.forEach(f), traverseVisible: () => {} }) as unknown as THREE.Object3D;
/** what else than the material decides about the program */
function flags(o: Drawn): number { const a = o.geometry!.attributes, c = a.color; return (o.isInstancedMesh ? 1 : 0) | (o.instanceColor ? 2 : 0) | (o.isSkinnedMesh ? 4 : 0) | (c ? (c.itemSize === 4 ? 8 : 16) : 0) | (a.tangent ? 32 : 0) | (a.normal ? 64 : 0) | (o.isPoints ? 128 : 0) | (o.geometry!.morphAttributes.position ? 256 : 0); }
