/**
 * Distance LOD inside cells: cells are 300-600 m wide, but a detailed model is only worth drawing for the few dozen trees and
 * lamps around the camera. A layer registers the instances of every visible cell here; the pool redistributes them over shared
 * InstancedMeshes (one per model and level) whenever the camera has moved. Everything beyond `mid` is drawn by the cell itself.
 */
import * as THREE from 'three';
import type { Geo } from './mesh';
import type { LodCam } from './treemat';
import { forget, shadowReach, within } from '../detail';

/** instances of one cell. World coordinates. */
export interface Batch {
  n: number; key: Uint16Array /* model */; mat: Float32Array /* 16n */; col: Float32Array /* 3n linear tint */; fx: Float32Array /* 4n, x = range factor */;
  x0: number; z0: number; x1: number; z1: number; kmin: number /* smallest range factor */; owner: THREE.Object3D;
  hidden?: Uint8Array /* 1 = stands in a clearing */; cleared?: number /* version of the clearings `hidden` was made for */;
}
export interface Model { near: THREE.BufferGeometry; mid: THREE.BufferGeometry | null }
export interface PoolLevels { near: number; mid: number /* metres at quality "high" */; band: number /* width of the cross-fade as a share of the range */ }

export function toGeometry(g: Geo): THREE.BufferGeometry {
  const b = new THREE.BufferGeometry(), A = (n: string, a: Float32Array, s: number) => b.setAttribute(n, new THREE.BufferAttribute(a, s));
  A('position', g.position, 3); A('normal', g.normal, 3); A('color', g.color, 3); A('uv', g.uv, 2); A('aFx', g.fx, 4);
  b.setIndex(new THREE.BufferAttribute(g.position.length / 3 < 65535 ? new Uint16Array(g.index) : g.index, 1)); b.computeBoundingSphere(); return b;
}

/** several models in one buffer, one behind the other: userData.cuts = where the triangles of each start (detail.ts `levels`) */
export function pile(list: Geo[]): THREE.BufferGeometry {
  const cat = (k: 'position' | 'normal' | 'color' | 'uv' | 'fx') => { const o = new Float32Array(list.reduce((n, g) => n + g[k].length, 0)); let n = 0; for (const g of list) { o.set(g[k], n); n += g[k].length; } return o; }, cuts = [0], ix = new Uint32Array(list.reduce((n, g) => n + g.index.length, 0)); let v = 0;
  for (const g of list) { const a = cuts[cuts.length - 1]; for (let i = 0; i < g.index.length; i++) ix[a + i] = g.index[i] + v; v += g.position.length / 3; cuts.push(a + g.index.length); }
  const o = toGeometry({ position: cat('position'), normal: cat('normal'), color: cat('color'), uv: cat('uv'), fx: cat('fx'), index: ix } as Geo); o.userData.cuts = cuts; return o;
}

/** Oriented rectangles kept free of scattered furniture and trees (stops, stairs, platforms): r = metres to the right, f = metres ahead of heading h. */
export interface Clearing { x: number; z: number; h: number; r0: number; r1: number; f0: number; f1: number }
export const clearings = { version: 0, list: [] as Clearing[], /** the traveller's own ways: nothing may stand in them */ way: [] as Clearing[] };
/** Keeps the lines a traveller walks free: trunks a metre off, thinner furniture (posts, signals at the crossing) half of that. */
export function clearWays(ways: (ArrayLike<number> | undefined)[]): readonly Clearing[] {
  const o: Clearing[] = []; for (const p of ways) for (let i = 3; p && i < p.length; i += 3) { const dx = p[i] - p[i - 3], dz = p[i + 2] - p[i - 1], l = Math.hypot(dx, dz); if (l > 0.05) o.push({ x: p[i - 3], z: p[i - 1], h: Math.atan2(dx, -dz), r0: -1, r1: 1, f0: -0.4, f1: l + 0.4 }); }
  clearings.way = o; clearings.version++; return o;
}
export function inClearing(q: Clearing, x: number, z: number): boolean { const dx = x - q.x, dz = z - q.z, c = Math.cos(q.h), s = Math.sin(q.h), r = dx * c + dz * s, f = dx * s - dz * c; return r > q.r0 && r < q.r1 && f > q.f0 && f < q.f1; }
function hide(b: Batch, slim: number) {
  b.cleared = clearings.version; b.hidden = undefined; const m = 70, by = (q: Clearing) => q.x > b.x0 - m && q.x < b.x1 + m && q.z > b.z0 - m && q.z < b.z1 + m, near = [...clearings.list.filter(by), ...clearings.way.filter(by).map((q) => ({ ...q, r0: q.r0 * slim, r1: q.r1 * slim }))]; if (!near.length) return;
  for (let i = 0; i < b.n; i++) { const x = b.mat[i * 16 + 12], z = b.mat[i * 16 + 14]; for (const q of near) if (Math.abs(q.x - x) < m && Math.abs(q.z - z) < m && inClearing(q, x, z)) { (b.hidden ??= new Uint8Array(b.n))[i] = 1; break; } }
}

/** frees a geometry that borrows its vertices from a model: only its own attributes go, the model stays on the graphics card */
export function freeShared(g: THREE.BufferGeometry, own: string[]) { for (const k of Object.keys(g.attributes)) if (!own.includes(k)) g.deleteAttribute(k); g.setIndex(null); g.dispose(); }
interface Slot { mesh: THREE.InstancedMesh; fx: THREE.InstancedBufferAttribute; cap: number; n: number; away: Float32Array /* metres to the eye, ascending */; cast: boolean }

export class Pool {
  readonly object = new THREE.Group();
  readonly batches = new Set<Batch>(); private slots = new Map<number, Slot>(); private last = new THREE.Vector4(1e9, 0, 0, 0); private sig = -1;
  stats = { near: 0, mid: 0, tris: 0 };
  constructor(private o: { name: string; cam: LodCam; levels: PoolLevels; model(key: number): Model | null; mat: [THREE.Material, THREE.Material]; depth: [THREE.Material | undefined, THREE.Material | undefined]; cast?(key: number, lod: 0 | 1): boolean }) { this.object.name = o.name; }

  private slot(key: number, lod: 0 | 1, need: number): Slot | null {
    const id = key * 2 + lod; let s = this.slots.get(id); if (s && s.cap >= need) return s;
    const m = this.o.model(key), g = m && (lod ? m.mid : m.near); if (!g) return null;
    const cap = Math.max(16, Math.ceil(need * 1.5)), geo = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(g.attributes)) geo.setAttribute(k, a); geo.setIndex(g.index); geo.boundingSphere = g.boundingSphere;
    const fx = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); fx.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('iFx', fx);
    const mesh = new THREE.InstancedMesh(geo, this.o.mat[lod], cap); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.castShadow = this.o.cast?.(key, lod) ?? true; if (this.o.depth[lod]) mesh.customDepthMaterial = this.o.depth[lod]; mesh.count = 0; mesh.name = `${this.o.name}:${key}:${lod}`;
    if (s) this.drop(s); this.object.add(mesh); s = { mesh, fx, cap, n: 0, away: new Float32Array(cap), cast: mesh.castShadow }; this.slots.set(id, s); const S = s, cuts = g.userData.cuts as number[] | undefined;
    // the shadow map gets the light model, and only of what stands close enough to be seen in it
    mesh.onBeforeShadow = () => { mesh.count = within(S.away, S.n, shadowReach(this.last)); if (cuts) geo.setDrawRange(cuts[1], cuts[2] - cuts[1]); }; mesh.onAfterShadow = () => { mesh.count = S.n; if (cuts) geo.setDrawRange(0, cuts[1]); }; if (cuts) geo.setDrawRange(0, cuts[1]); return s;
  }
  private drop(s: Slot) { this.object.remove(s.mesh); s.mesh.dispose(); freeShared(s.mesh.geometry, ['iFx']); }
  dispose() { for (const s of this.slots.values()) this.drop(s); this.slots.clear(); this.batches.clear(); this.object.removeFromParent(); for (const m of [...this.o.mat, ...this.o.depth]) m?.dispose(); }

  /** @returns true when the instances were redistributed */
  update(cam: THREE.Vector3, scale: number, force = false): boolean {
    let sig = clearings.version; for (const b of this.batches) sig = (sig * 31 + (b.owner.parent && b.owner.visible ? b.owner.id : 0)) | 0;
    { const r = shadowReach(this.last); for (const s of this.slots.values()) s.mesh.castShadow = s.cast && s.n > 0 && s.away[0] < r; } // a model without a tree inside the shadow map need not go there at all
    const L = this.last, moved = Math.hypot(cam.x - L.x, cam.y - L.y, cam.z - L.z), step = 1.2 + Math.max(0, cam.y - 40) * 0.05;
    if (!force && moved < step && L.w === scale && sig === this.sig) return false;
    this.sig = sig; L.set(cam.x, cam.y, cam.z, scale);
    const { near, mid, band } = this.o.levels, inn = near * (1 - band), max = mid * scale; for (const s of this.slots.values()) s.n = 0;
    const count = new Map<number, number>(), hit: [Batch, number, 0 | 1, number][] = [];
    for (const b of this.batches) {
      if (!b.owner.parent || !b.owner.visible) continue; if (!this.object.parent) { let top: THREE.Object3D = b.owner.parent; while (top.parent) top = top.parent; top.add(this.object); } // not into the cell group: that one is hidden when culled
      const dx = Math.max(b.x0 - cam.x, 0, cam.x - b.x1), dz = Math.max(b.z0 - cam.z, 0, cam.z - b.z1); if (Math.hypot(dx, dz) * b.kmin > max) continue;
      if (b.cleared !== clearings.version) hide(b, this.o.name === 'trees-near' ? 1 : 0.5);
      for (let i = 0; i < b.n; i++) {
        if (b.hidden?.[i]) continue; const j = i * 16, e = Math.hypot(b.mat[j + 12] - cam.x, b.mat[j + 13] - cam.y, b.mat[j + 14] - cam.z), d = (e * b.fx[i * 4]) / scale; if (d > mid) continue;
        for (const lod of [0, 1] as const) if (lod ? d > inn : d < near) { const id = b.key[i] * 2 + lod; count.set(id, (count.get(id) ?? 0) + 1); hit.push([b, i, lod, e]); }
      }
    }
    const st = (this.stats = { near: 0, mid: 0, tris: 0 }); hit.sort((p, q) => p[3] - q[3]);
    for (const [b, i, lod, e] of hit) {
      const key = b.key[i], s = this.slot(key, lod, count.get(key * 2 + lod)!); if (!s) continue; const q = s.n++; s.away[q] = e;
      s.mesh.instanceMatrix.array.set(b.mat.subarray(i * 16, i * 16 + 16), q * 16); s.mesh.instanceColor!.array.set(b.col.subarray(i * 3, i * 3 + 3), q * 3); s.fx.array.set(b.fx.subarray(i * 4, i * 4 + 4), q * 4);
      st[lod ? 'mid' : 'near']++; st.tris += Math.min(s.mesh.geometry.index!.count, s.mesh.geometry.drawRange.count) / 3;
    }
    for (const s of this.slots.values()) { s.mesh.count = s.n; s.mesh.visible = s.n > 0; if (!s.n) continue; for (const [a, k] of [[s.mesh.instanceMatrix, 16], [s.mesh.instanceColor!, 3], [s.fx, 4]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, s.n * k); a.needsUpdate = true; } }
    this.o.cam.value.set(cam.x, cam.y, cam.z, scale); return true;
  }
}
