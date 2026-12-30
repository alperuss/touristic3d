import * as THREE from 'three';
import type { CellData } from '../../contracts';
import type { TileLayer } from '../layer';
import { forgetPixels, levels } from '../detail';
import { geometryOf, run } from './client';
import { coverage } from './coverage';
import { cellInput } from './geometry';
import { COARSE } from './jobs';
import { lookFor, type GroundLook } from './look';
import { decalMaterial, farMaterial, groundMaterial, lookUniforms, type LookUniforms } from './material';

/** Streets, pavements, squares, parks, quays: 2 draw calls per near cell, 1 per far cell. */
export class GroundLayer implements TileLayer {
  readonly name = 'ground';
  readonly lods = [{ radius: 520 }, { radius: 1500 }, { radius: Infinity }];
  readonly look: GroundLook; readonly uniforms: LookUniforms;
  readonly material: THREE.MeshStandardMaterial; readonly decals: THREE.MeshStandardMaterial;
  /** @param country ISO code of the area, @param lat latitude (some countries span climates) */
  constructor(country: string, lat = 45, scale = 1, lon = NaN) {
    this.look = lookFor(country, lat, lon); this.uniforms = lookUniforms(this.look); this.material = groundMaterial(this.uniforms); this.decals = decalMaterial(this.uniforms);
    if (scale !== 1) this.lods = this.lods.map((l) => ({ radius: l.radius * scale }));
  }
  async build(cell: CellData, lod: number): Promise<THREE.Object3D | null> {
    const o = cell.ground.index.length ? await this.make(cell, lod) : new THREE.Group(); // open water: nothing to draw, but the far terrain must know the cell is here
    o.userData.cell = cell.key; coverage.add(cell.key, o); return o;
  }
  private async make(cell: CellData, lod: number): Promise<THREE.Object3D> {
    if (lod === 0) {
      const d = await run('cell', cellInput(cell), this.look), o = new THREE.Group(), g = new THREE.Mesh(geometryOf(d.ground), this.material); g.receiveShadow = true; g.name = 'ground'; levels(g, d.ground.cuts!, [210, 480], COARSE.cell); o.add(g);
      if (d.decal.index.length) { const m = new THREE.Mesh(geometryOf(d.decal), this.decals); m.receiveShadow = true; m.renderOrder = -10; m.name = 'ground-decals'; o.add(m); }
      o.position.set(cell.cx, 0, cell.cz); return o;
    }
    const d = await run('far', cellInput(cell), this.look, lod === 1 ? 512 : 128), t = new THREE.DataTexture(d.tex, d.size, d.size, THREE.RGBAFormat); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; forgetPixels(t);
    const m = new THREE.Mesh(geometryOf(d.mesh), farMaterial(this.uniforms, t)); m.receiveShadow = true; m.name = 'ground-far'; m.position.set(cell.cx, 0, cell.cz); return m;
  }
  release(o: THREE.Object3D) { if (o.userData.cell !== undefined) { coverage.remove(o.userData.cell as number, o); o.userData.cell = undefined; } o.traverse((m) => { if (!(m instanceof THREE.Mesh)) return; m.geometry.dispose(); const mat = m.material as THREE.MeshStandardMaterial; if (mat !== this.material && mat !== this.decals) { mat.map?.dispose(); mat.dispose(); } }); }
  dispose() { this.material.dispose(); this.decals.dispose(); }
}
