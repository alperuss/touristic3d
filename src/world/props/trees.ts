/** Trees: detailed branching models around the camera, light ones further out, shaped blobs for whole cells beyond that. */
import * as THREE from 'three';
import type { CellData, Quality, Tree } from '../../contracts';
import type { FrameInfo, TileLayer } from '../layer';
import { requestLeaves, requestModel } from './models';
import { leavesReady } from './textures';
import { detail, levels } from '../detail';
import { freeShared, pile, Pool, toGeometry, type Batch, type Model } from './pool';
import { farTree, treeInstances, TREE_VARIANTS } from './treegen';
import { farTreeDepth, farTreeMaterial, treeDepth, treeMaterial, TREE_CAM } from './treemat';

const NEAR = 46, MID = 210, BAND = 0.16;
const SCALE: Record<Quality, number> = { low: 0.5, medium: 0.75, high: 1, ultra: 1.4 };
const F_NEAR = [-2, -1, NEAR * (1 - BAND), NEAR] as const, F_MID = [NEAR * (1 - BAND), NEAR, MID * 0.88, MID] as const, F_FAR = [MID * 0.88, MID, 1e8, 2e8] as const, F_ALL = [-2, -1, 1e8, 2e8] as const;

export class TreesLayer implements TileLayer {
  readonly name = 'trees';
  readonly lods = [{ radius: 340 /* must stay beyond MID */ }, { radius: 1150 }, { radius: 5200 }];
  private models = new Map<number, Model>(); private loading = new Map<number, Promise<void>>(); private batches = new WeakMap<THREE.Object3D, Batch>();
  private far?: { geo: THREE.BufferGeometry /* three crowns, finest first */; mat: THREE.Material[]; depth: THREE.Material }; private pool?: Pool; private quality: Quality = 'high'; private casts = new Set<THREE.Object3D>();

  private init() {
    if (this.pool) return;
    this.pool = new Pool({ name: 'trees-near', cam: TREE_CAM, levels: { near: NEAR, mid: MID, band: BAND }, model: (k) => this.models.get(k) ?? null, mat: [treeMaterial(F_NEAR, 'tree-near'), treeMaterial(F_MID, 'tree-mid')], depth: [treeDepth(F_NEAR), treeDepth(F_MID)] });
    this.far = { geo: pile([farTree(8, 5, true), farTree(6, 3, false), farTree(5, 2, false)]), mat: [farTreeMaterial(F_FAR, 'near'), farTreeMaterial(F_ALL, 'all')], depth: farTreeDepth(F_FAR) };
  }
  private load(key: number): Promise<void> {
    if (this.models.has(key)) return Promise.resolve();
    let p = this.loading.get(key); if (p) return p;
    const kind = Math.floor(key / TREE_VARIANTS) as Tree, variant = key % TREE_VARIANTS;
    p = Promise.all([false, true].map((mid) => requestModel({ t: 'tree', kind, variant, mid }))).then(([a, b]) => { this.models.set(key, { near: pile([a, b]), mid: toGeometry(b) }); });
    this.loading.set(key, p); return p;
  }

  async build(cell: CellData, lod: number): Promise<THREE.Object3D | null> {
    if (cell.trees.length < 6) return null; this.init();
    const low = this.quality === 'low', t = treeInstances(cell.trees, cell.cx, cell.cz, low ? 2 : this.quality === 'medium' ? 3 : 4), slim = lod === 1 && low, keep = slim ? Math.ceil(t.n * 0.7) : lod < 2 ? t.n : Math.ceil(t.n * (low ? 0.33 : 0.45)), stride = t.n / keep;
    const proto = this.far!.geo, geo = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(proto.attributes)) geo.setAttribute(k, a); geo.setIndex(proto.index);
    const far = new Float32Array(keep * 4), fx = new Float32Array(keep * 4), mesh = new THREE.InstancedMesh(geo, this.far!.mat[lod ? 1 : 0], keep); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(keep * 3), 3);
    const M = mesh.instanceMatrix.array as Float32Array; let y0 = 1e9, y1 = -1e9;
    for (let q = 0; q < keep; q++) {
      const i = Math.min(t.n - 1, Math.floor(q * stride)), j = i * 16, s = Math.hypot(t.mat[j], t.mat[j + 2]), h = t.far[i * 4 + 1], grow = slim ? 1.14 : lod < 2 ? 1 : low ? 1.45 : 1.28;
      M.set([t.mat[j] / s, 0, t.mat[j + 2] / s, 0, 0, 1, 0, 0, t.mat[j + 8] / s, 0, t.mat[j + 10] / s, 0, t.mat[j + 12] - cell.cx, t.mat[j + 13], t.mat[j + 14] - cell.cz, 1], q * 16);
      far.set([t.far[i * 4] * grow, h, t.far[i * 4 + 2], t.far[i * 4 + 3]], q * 4); fx.set(t.fx.subarray(i * 4, i * 4 + 4), q * 4); mesh.instanceColor.array.set(t.farCol.subarray(i * 3, i * 3 + 3), q * 3); y0 = Math.min(y0, t.mat[j + 13]); y1 = Math.max(y1, t.mat[j + 13] + h);
    }
    geo.setAttribute('iFar', new THREE.InstancedBufferAttribute(far, 4)); geo.setAttribute('iFx', new THREE.InstancedBufferAttribute(fx, 4));
    geo.boundingBox = new THREE.Box3(new THREE.Vector3(-cell.w / 2, y0, -cell.d / 2), new THREE.Vector3(cell.w / 2, y1, cell.d / 2)); mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (y0 + y1) / 2, 0), Math.hypot(cell.w / 2 + 8, cell.d / 2 + 8, (y1 - y0) / 2)); mesh.name = `trees:${lod}`;
    mesh.position.set(cell.cx, 0, cell.cz); mesh.receiveShadow = lod === 0; mesh.customDepthMaterial = this.far!.depth;
    // crowns get simpler with the distance; in the shadow only when the picture is so wide that it reaches past the detailed trees
    const cuts = proto.userData.cuts as number[], from = Math.min(this.quality === 'low' ? lod + 1 : lod, 2); levels(mesh, cuts, [from > 0 ? -Infinity : 300, from > 1 ? -Infinity : 520], []); mesh.onBeforeShadow = () => geo.setDrawRange(cuts[2], cuts[3] - cuts[2]); if (lod === 0) this.casts.add(mesh);
    if (lod === 0) {
      await Promise.all([leavesReady(requestLeaves), ...[...new Set(t.key)].map((k) => this.load(k))]);
      const b: Batch = { n: t.n, key: t.key, mat: t.mat, col: t.col, fx: t.fx, x0: cell.cx - cell.w / 2, x1: cell.cx + cell.w / 2, z0: cell.cz - cell.d / 2, z1: cell.cz + cell.d / 2, kmin: 1 / 1.5, owner: mesh };
      this.batches.set(mesh, b); this.pool!.batches.add(b);
    }
    return mesh;
  }
  release(obj: THREE.Object3D) {
    this.casts.delete(obj); const b = this.batches.get(obj); if (b) this.pool?.batches.delete(b);
    const m = obj as THREE.InstancedMesh; freeShared(m.geometry, ['iFar', 'iFx']); m.dispose();
  }
  update(f: FrameInfo) { this.quality = f.quality; if (!this.pool) return; const wide = detail.r > MID * 0.8 * SCALE[f.quality]; for (const m of this.casts) m.castShadow = wide; this.pool.object.visible = !f.underground; if (!f.underground) this.pool.update(f.camera.position, SCALE[this.quality]); }
  get stats() { return this.pool?.stats; }
}
