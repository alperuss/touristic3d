/**
 * Far cells of a block in one draw call. A cell that comes from its worker is drawn by itself at first, so a city still builds up cell by
 * cell; once it has stood for a moment it is poured into one body together with its neighbours. When it comes near, its part of the index list
 * is emptied and the near model takes its place; when it is far again, the part is filled in again without asking a worker.
 *
 * What the world gets is a handle: an empty group in the group of the cell. The body shows the parts whose handles are in sight, and leaves
 * out the small things (`cut`, see below) of far cells and of their shadows.
 */
import * as THREE from 'three';
import { clamp } from '../core/math';
import { CELL_Z, CELLS, type CellData } from '../contracts';
import { keyTile } from '../geo/frame';
import { detail, forget, shadowReach } from './detail';
import type { FrameInfo } from './layer';

type Span = [from: number, count: number];
interface Part { id: string; block: string; order: number; data: CellData; handle: THREE.Object3D | null; mesh: THREE.Mesh | null; since: number; body: Body | null; /** big things, small things */ spans: [Span, Span]; kept: [ArrayLike<number>, ArrayLike<number>] | null; c: THREE.Vector3; r: number }
interface Body { parts: Part[]; meshes: THREE.Mesh[]; /** what to draw of big and small things: in the picture, in the shadow */ draw: [Span, Span][]; idle: number; /** where it stands, and how far it is out of the ground */ y: number; up: number }
/** along this path through the 4 x 4 cells of a block, cells that are seen together lie together in the index list */
const PATH = [0, 1, 14, 15, 3, 2, 13, 12, 4, 7, 8, 11, 5, 6, 9, 10];
/** seconds a cell stands by itself, cells that are worth a body, metres from which small things are not missed */
const REST = 1.8, LEAST = 3, SMALL = 1700;
const v = new THREE.Vector3(), box = new THREE.Box3();
/** metres above the ground from which houses are only a grain on the map, and the triangles from which on that happens lower down */
const TOP = 3600, HEAVY = 200_000;
/** from which height on a city whose far bodies have `triangles` lies flat: streets and water tell more there, and the picture stays light */
export const flatFrom = (triangles: number) => Math.max(1700, TOP * Math.min(1, HEAVY / Math.max(1, triangles)));

/** a mesh by itself: the same rule for the small things */
export function sparing(m: THREE.Mesh, cut: number): void {
  const g = m.geometry, all = g.index!.count, s = g.boundingSphere!; if (cut >= all) return;
  m.onBeforeRender = (_r, _s, cam) => { g.setDrawRange(0, v.copy(s.center).applyMatrix4(m.matrixWorld).distanceTo(cam.position) > SMALL * detail.reach ? cut : all); };
  m.onBeforeShadow = () => { g.setDrawRange(0, plain() ? cut : all); };
}
/** seen from high up a texel of the shadow map is half a metre */
const plain = () => detail.r > 300;

export class Herd {
  private loose = new Map<string, Part[]>(); private poured = new Map<string, Part>(); private bodies = new Set<Body>(); private clock = 0; private now = 0;
  /** 1 = everything stands, 0 = everything is down in the ground (seen from very high) */ private up = 1;
  /** @param same are the data a cell was built from still good? */
  constructor(private name: string, private same: (a: CellData, b: CellData) => boolean = (a, b) => a === b, private o: { /** seconds a cell stands by itself */ rest?: number; /** goes down into the ground when the camera is very high */ sinks?: boolean } = {}) {}
  /** a handle for a cell that is part of a body already */
  take(cell: CellData, lod: number): THREE.Group | null { const p = this.poured.get(`${cell.key}/${lod}`); if (!p || p.handle || !this.same(p.data, cell)) return null; const h = (p.handle = new THREE.Group()); h.userData.part = p; this.fill(p, true); return h; }
  /** `mesh` hangs in `handle`; its arrays are still there. `cut` = index count of the big things, which come first */
  put(cell: CellData, lod: number, handle: THREE.Object3D, mesh: THREE.Mesh, cut = mesh.geometry.index!.count): void {
    const [x, y] = keyTile(CELL_Z, cell.key), n = mesh.geometry.index!.count, block = `${Math.floor(x / CELLS)}/${Math.floor(y / CELLS)}/${lod}`, p: Part = { id: `${cell.key}/${lod}`, block, order: PATH[(y % CELLS) * CELLS + (x % CELLS)], data: cell, handle, mesh, since: this.now + (cell.early ? 1.5 : 0) /* the streets may be on their way, then this part is thrown away */, body: null, spans: [[0, cut], [cut, n - cut]], kept: null, c: new THREE.Vector3(), r: 0 };
    handle.userData.part = p; const l = this.loose.get(block); if (l) l.push(p); else this.loose.set(block, [p]);
  }
  /** the world lets go of a handle. false = nothing is known about it or its mesh is still its own: free it as usual */
  leave(h: THREE.Object3D): boolean { const p = h.userData.part as Part | undefined; if (!p) return false; p.handle = null; h.userData.part = undefined; if (p.body) { this.fill(p, false); return true; } const l = this.loose.get(p.block)?.filter((q) => q !== p); if (l?.length) this.loose.set(p.block, l); else this.loose.delete(p.block); return false; }
  /** everything is gone from the graphics card, or the city is left */
  clear() { for (const b of this.bodies) this.free(b); this.bodies.clear(); this.poured.clear(); this.loose.clear(); }
  get counts() { return { bodies: this.bodies.size, poured: this.poured.size, loose: [...this.loose.values()].reduce((n, l) => n + l.length, 0) }; }

  update(f: Pick<FrameInfo, 'dt' | 'camera'>): void {
    this.now += f.dt; if ((this.clock -= f.dt) < 0) { this.clock = 0.2; for (const [k, l] of this.loose) if (this.ready(l)) { const own = l.filter((p) => this.rests(p)); this.loose.set(k, l.filter((p) => !own.includes(p))); this.pour(own); break; /* one at a time: this is work for the picture's own thread */ } }
    const cam = f.camera.position, small = !plain(); if (this.o.sinks) this.sink(f); for (const b of this.bodies) {
      let used = false; for (const d of b.draw) for (const s of d) s[1] = 0;
      for (const p of b.parts) { if (!p.handle) continue; used = true; if (!p.handle.parent?.visible) continue; const [A, B] = p.spans; add(b.draw[0][0], A); if (B[1] && p.c.distanceTo(cam) - p.r < SMALL * detail.reach) add(b.draw[1][0], B); if (shadowReach(p.c) < detail.r * 3 + p.r) { add(b.draw[0][1], A); if (small && B[1]) add(b.draw[1][1], B); } }
      b.meshes.forEach((m, i) => { const [seen, dark] = b.draw[i]; m.visible = seen[1] > 0 && this.up > 0; m.castShadow = m.userData.casts && dark[1] > 0; }); b.idle = used ? 0 : b.idle + f.dt; if (b.idle > 4) { this.free(b); this.bodies.delete(b); for (const p of b.parts) if (this.poured.get(p.id) === p) this.poured.delete(p.id); }
    }
  }
  private sink(f: Pick<FrameInfo, 'dt' | 'camera'>) {
    let n = 0, y = 0, k = 0; for (const b of this.bodies) { for (const p of b.parts) if (p.handle) n += p.spans[0][1] / 3; y += b.y; k++; } const h = f.camera.position.y - (k ? y / k : 0), top = flatFrom(n);
    const up = (this.up = Math.min(clamp((top - h) / (top * 0.12), 0, 1), this.up + Math.min(f.dt, 0.05) / 0.7)); // down at once when the view jumps up: not one picture may be too heavy
    for (const l of this.loose.values()) for (const p of l) if (p.mesh) p.mesh.visible = up > 0;
    for (const b of this.bodies) { if (up === b.up) continue; b.up = up; const g = b.meshes[0].geometry.boundingBox!, deep = (g.max.y - g.min.y) * b.meshes[0].scale.y * (1 - up) ** 3; for (const m of b.meshes) { m.position.y = b.y - deep; m.updateMatrix(); m.matrixWorldNeedsUpdate = true; } }
  }
  private rests = (p: Part) => !!p.handle?.parent?.parent && this.now - p.since > (this.o.rest ?? REST);
  private ready(l: Part[]) { let n = 0; for (const p of l) if (this.rests(p)) n++; return n >= LEAST && (n === l.length || n >= (CELLS * CELLS) / 2); }
  private free(b: Body) { for (const m of b.meshes) m.removeFromParent(); b.meshes[0].geometry.dispose(); }
  /** shows or hides the part of a cell */
  private fill(p: Part, on: boolean) { const x = p.body!.meshes[0].geometry.index!, a = x.array as Uint32Array; if (on === !p.kept) return; if (on) p.spans.forEach(([o], i) => a.set(p.kept![i], o)); else p.kept = p.spans.map(([o, n]) => { const k = a.slice(o, o + n); a.fill(0, o, o + n); return k; }) as unknown as Part['kept']; if (on) p.kept = null; for (const [o, n] of p.spans) if (n) x.addUpdateRange(o, n); x.needsUpdate = true; }

  private pour(l: Part[]) {
    l.sort((a, b) => a.order - b.order); const M = l.map((p) => p.mesh!), G = M.map((m) => m.geometry), first = M[0], root = l[0].handle!.parent!.parent!, O = new THREE.Vector3(), all = new THREE.Box3().makeEmpty(), g = new THREE.BufferGeometry(), nv = G.reduce((n, q) => n + q.attributes.position.count, 0), ni = G.reduce((n, q) => n + q.index!.count, 0);
    M.forEach((m, i) => { m.updateWorldMatrix(true, false); if (!G[i].boundingBox) G[i].computeBoundingBox(); box.copy(G[i].boundingBox!).applyMatrix4(m.matrixWorld); all.union(box); box.getCenter(l[i].c); l[i].r = box.min.distanceTo(box.max) / 2; }); all.getCenter(O); const far = Math.max(all.max.x - O.x, all.max.y - O.y, all.max.z - O.z, 1);
    // corners: every array is copied as it is, only the positions change their origin (and the size of their steps when they are whole numbers)
    const done = new Map<unknown, THREE.InterleavedBuffer>(); let scale = 1;
    for (const [name, a] of Object.entries(first.geometry.attributes)) {
      const inter = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute) : null, src = (inter ? inter.data.array : a.array) as Float32Array, step = inter ? inter.data.stride : a.itemSize, old = inter && done.get(inter.data); if (old) { g.setAttribute(name, new THREE.InterleavedBufferAttribute(old, a.itemSize, inter!.offset, a.normalized)); continue; }
      const to = new (src.constructor as Float32ArrayConstructor)(nv * step), whole = name === 'position' && !(src instanceof Float32Array); if (whole) scale = far / 32760; let o = 0;
      M.forEach((m, i) => { const b = G[i].attributes[name], from = ((b as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (b as THREE.InterleavedBufferAttribute).data.array : b.array) as Float32Array; if (name !== 'position') { to.set(from, o); o += from.length; return; } const e = m.matrixWorld.elements, k = e[0] / scale, x = (e[12] - O.x) / scale, y = (e[13] - O.y) / scale, z = (e[14] - O.z) / scale; for (let q = 0; q < from.length; q += step, o += step) if (whole) { to[o] = Math.round(from[q] * k + x); to[o + 1] = Math.round(from[q + 1] * k + y); to[o + 2] = Math.round(from[q + 2] * k + z); } else { to[o] = from[q] * k + x; to[o + 1] = from[q + 1] * k + y; to[o + 2] = from[q + 2] * k + z; } });
      if (inter) { const d = new THREE.InterleavedBuffer(to, step); done.set(inter.data, d); g.setAttribute(name, new THREE.InterleavedBufferAttribute(d, a.itemSize, inter.offset, a.normalized)); } else g.setAttribute(name, new (a.constructor as typeof THREE.BufferAttribute)(to, a.itemSize, a.normalized));
    }
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni); let o = 0; for (const k of [0, 1] as const) { let v0 = 0; l.forEach((p, i) => { const I = G[i].index!.array, [s, n] = p.spans[k], at = o; for (let q = s; q < s + n; q++) idx[o++] = I[q] + v0; v0 += G[i].attributes.position.count; p.spans[k] = [at, n]; }); }
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.boundingBox = new THREE.Box3(all.min.clone().sub(O).divideScalar(scale), all.max.clone().sub(O).divideScalar(scale)); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere()); forget(g, true);
    const b: Body = { parts: l, meshes: [], draw: [], idle: 0, y: O.y, up: 1 }; for (const k of l.some((p) => p.spans[1][1]) ? [0, 1] : [0]) {
      const m = new THREE.Mesh(g, first.material), d: [Span, Span] = [[0, 0], [0, 0]]; m.name = `${this.name} of a block${k ? ', small' : ''}`; m.position.copy(O); m.scale.setScalar(scale); m.matrixAutoUpdate = false; m.updateMatrix(); m.receiveShadow = first.receiveShadow; m.customDepthMaterial = first.customDepthMaterial; m.renderOrder = first.renderOrder; m.castShadow = m.userData.casts = first.castShadow;
      m.onBeforeRender = () => g.setDrawRange(...d[0]); m.onBeforeShadow = () => g.setDrawRange(...d[1]); b.draw.push(d); b.meshes.push(m); root.add(m);
    }
    for (const p of l) { p.handle!.remove(p.mesh!); p.mesh!.geometry.dispose(); p.mesh = null; p.body = b; this.poured.set(p.id, p); } this.bodies.add(b);
  }
}
/** makes a span reach over another one */
function add(s: Span, [o, n]: Span) { if (!n) return; if (!s[1]) { s[0] = o; s[1] = n; return; } const e = Math.max(s[0] + s[1], o + n); s[0] = Math.min(s[0], o); s[1] = e - s[0]; }
