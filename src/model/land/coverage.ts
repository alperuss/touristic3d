/** Which part of the world the ground of the city covers right now, and how high its edges lie. The far land steps back exactly there, and nowhere earlier. */
import type * as THREE from 'three';

interface Part { mesh: THREE.Object3D | null /* null = open water, nothing to draw */; on: boolean; fresh: boolean; h: Float32Array }
const cells = new Map<number, Map<THREE.Object3D, Part>>(); let version = 0;
const shown = (c: Map<THREE.Object3D, Part> | undefined): Part | null => { if (c) for (const p of c.values()) if (p.on) return p; return null; };
export const coverage = {
  /** cells whose water is still being made: until then the far sea stays, or there would be a hole in the harbour */ dry: new Set<number>(),
  /** changes whenever a cell comes or goes */
  get version() { return version; },
  /** @param h heights of the cell, (GRID + 1) squared */
  add(cell: number, o: THREE.Object3D, h: Float32Array) { let mesh: THREE.Object3D | null = null; o.traverse((m) => { mesh ??= (m as THREE.Mesh).isMesh ? m : null; }); let c = cells.get(cell); if (!c) cells.set(cell, (c = new Map())); c.set(o, { mesh, on: !mesh && !this.dry.has(cell), fresh: true, h }); version++; },
  remove(cell: number, o: THREE.Object3D) { const c = cells.get(cell); if (!c) return; c.delete(o); if (!c.size) cells.delete(cell); version++; },
  has: (cell: number) => !!shown(cells.get(cell)),
  heights: (cell: number) => shown(cells.get(cell))?.h ?? null,
  /** once per frame: ground whose shader is still on its way (see Warmup, it empties the layer mask) is not in the picture yet, so it covers nothing */
  poll(): number { for (const [k, c] of cells) for (const p of c.values()) { const on = !this.dry.has(k) && (!p.mesh || (!p.fresh && p.mesh.layers.mask !== 0)); p.fresh = false; if (on !== p.on) { p.on = on; version++; } } return version; },
  keys(): number[] { const o: number[] = []; for (const [k, c] of cells) if (shown(c)) o.push(k); return o; },
};
