import * as THREE from 'three';
import type { CellData, Quality } from '../../contracts';
import { Herd } from '../../world/herd';
import type { FrameInfo, TileLayer } from '../../world/layer';
import { solid } from '../kit';
import { geometryOf, run } from './client';
import { coverage } from './coverage';
import { lookOf, type LandLook } from './palette';
import { cellInput } from './surface';

/** reach of kerbs and paint in metres, times the general factor of the level (world.ts LODK) */
const FINE: Record<Quality, number> = { low: 210, medium: 240, high: 270, ultra: 330 };
/** Streets, pavements, squares, parks, quays: 2 draw calls per near cell, 1 for the far cells of a block. */
export class GroundLayer implements TileLayer {
  readonly name = 'ground';
  readonly lods = [{ radius: FINE.high }, { radius: 900 }, { radius: Infinity }];
  readonly look: LandLook; readonly material = solid(); readonly decals = solid(); private herd = new Herd('ground', undefined, { rest: 0.6 });
  /** @param country ISO code of the area, @param lat latitude (some countries span climates) */
  constructor(country: string, lat = 45, private scale = 1, lon = NaN) {
    this.look = lookOf(country, lat, lon); this.decals.polygonOffset = true; this.decals.polygonOffsetFactor = -1; this.decals.polygonOffsetUnits = -4; if (scale !== 1) this.lods = this.lods.map((l) => ({ radius: l.radius * scale }));
  }
  update(f: FrameInfo) { this.lods[0].radius = FINE[f.quality] * this.scale; this.herd.update(f); }
  empty() { this.herd.clear(); }
  async build(cell: CellData, lod: number): Promise<THREE.Object3D | null> {
    const own = lod ? this.herd.take(cell, lod) : null, o = own ?? new THREE.Group(); o.position.set(cell.cx, 0, cell.cz);
    if (!own && cell.ground.index.length) { // open water: nothing to draw, but the far land must know that the cell is here
      const d = await run('cell', cellInput(cell), this.look, cell.early ? Math.max(1, lod) /* no streets yet, so nothing to step up to */ : lod), put = (m: typeof d.marks, mat: THREE.Material, name: string) => { if (!m) return; const q = new THREE.Mesh(geometryOf(m, lod > 0), mat); q.receiveShadow = true; q.name = name; q.updateMatrix(); q.matrixAutoUpdate = false; o.add(q); return q; };
      const g = put(d.ground, this.material, lod ? 'ground-far' : 'ground'); if (g && lod) this.herd.put(cell, lod, o, g); const p = put(d.marks, this.decals, 'ground-decals'); if (p) p.renderOrder = 1;
    }
    o.userData.cell = cell.key; coverage.add(cell.key, o, cell.height); return o;
  }
  release(o: THREE.Object3D) { if (o.userData.cell !== undefined) { coverage.remove(o.userData.cell as number, o); o.userData.cell = undefined; } if (!this.herd.leave(o)) o.traverse((m) => { if (m instanceof THREE.Mesh) m.geometry.dispose(); }); }
  dispose() { this.herd.clear(); this.material.dispose(); this.decals.dispose(); }
}
