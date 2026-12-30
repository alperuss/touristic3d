/** Which part of the world the detailed ground covers right now. The far terrain steps back exactly there, and nowhere earlier. */
import type * as THREE from 'three';
import { CELL_Z } from '../../contracts';
import { keyTile } from '../../geo/frame';

interface Part { mesh: THREE.Object3D | null /* null = open water, nothing to draw */; on: boolean; fresh: boolean }
const cells = new Map<number, Map<THREE.Object3D, Part>>(); let version = 0;
const shown = (c: Map<THREE.Object3D, Part> | undefined) => { if (c) for (const p of c.values()) if (p.on) return true; return false; };
export const coverage = {
  /** changes whenever a cell comes or goes */
  get version() { return version; },
  add(cell: number, o: THREE.Object3D) { let mesh: THREE.Object3D | null = null; o.traverse((m) => { mesh ??= (m as THREE.Mesh).isMesh ? m : null; }); let c = cells.get(cell); if (!c) cells.set(cell, (c = new Map())); c.set(o, { mesh, on: !mesh, fresh: true }); version++; },
  remove(cell: number, o: THREE.Object3D) { const c = cells.get(cell); if (!c) return; c.delete(o); if (!c.size) cells.delete(cell); version++; },
  has: (cell: number) => shown(cells.get(cell)),
  /** once per frame: ground whose shader is still on its way (see Warmup, it empties the layer mask) is not in the picture yet, so it covers nothing */
  poll(): number { for (const c of cells.values()) for (const p of c.values()) { const on = !p.mesh || (!p.fresh && p.mesh.layers.mask !== 0); p.fresh = false; if (on !== p.on) { p.on = on; version++; } } return version; },
  /** tile column and row (z16) of every covered cell */
  each(f: (x: number, y: number) => void) { for (const [k, c] of cells) if (shown(c)) { const [x, y] = keyTile(CELL_Z, k); f(x, y); } },
};
