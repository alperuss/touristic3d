/** Street furniture: detailed models near the camera, light ones to a few hundred metres, only lamp light beyond that. */
import * as THREE from 'three';
import type { CellData, Prop, Quality } from '../../contracts';
import type { StyleProfile } from '../../core/style';
import { detail } from '../detail';
import type { FrameInfo, TileLayer } from '../layer';
import { propInstances } from './geometry';
import { requestModel } from './models';
import { pile, Pool, toGeometry, type Batch, type Model } from './pool';
import { PROP_SIZE, PROP_VARIANTS } from './propgen';
import { addLamps, dropLamps } from '../life/lamps';
import { lampLights, PROP_CAM, propDepth, propMaterial, wireMesh } from './propmat';
import { propStyle, type PropStyle } from './regions';
import { dropSignals, registerSignals } from './signals';

const NEAR = 42, MID = 175, BAND = 0.12, SCALE: Record<Quality, number> = { low: 0.5, medium: 0.75, high: 1, ultra: 1.4 };
/** cables are thinner than a pixel beyond this */
const WIRES = 240;
const F_NEAR = [-2, -1, NEAR * (1 - BAND), NEAR] as const, F_MID = [NEAR * (1 - BAND), NEAR, MID * 0.92, MID] as const;

export class PropsLayer implements TileLayer {
  readonly name = 'props';
  readonly lods = [{ radius: 620 }, { radius: 4200 }];
  readonly look: PropStyle; private models = new Map<number, Model>(); private loading = new Map<number, Promise<void>>(); private batches = new WeakMap<THREE.Object3D, { b: Batch; key: number }>(); private pool?: Pool; private lights = new Set<THREE.Object3D>(); private wires = new Set<THREE.Object3D>();
  constructor(readonly style?: StyleProfile, country = '') { this.look = propStyle(country || (/^[A-Z]{2}$/.test(style?.id ?? '') ? style!.id : '')); }

  private init() {
    return (this.pool ??= new Pool({
      name: 'props-near', cam: PROP_CAM, levels: { near: NEAR, mid: MID, band: BAND }, model: (k) => this.models.get(k) ?? null, mat: [propMaterial(F_NEAR, 'prop-near'), propMaterial(F_MID, 'prop-mid')], depth: [propDepth(F_NEAR), propDepth(F_MID)],
      cast: (k, lod) => (lod === 0 && detail.k > 0.5) || PROP_SIZE[Math.floor(k / PROP_VARIANTS)] >= 2.5,
    }));
  }
  private load(key: number): Promise<void> {
    let p = this.loading.get(key); if (p) return p; const kind = Math.floor(key / PROP_VARIANTS) as Prop, variant = key % PROP_VARIANTS;
    p = Promise.all([false, true].map((mid) => requestModel({ t: 'prop', kind, variant, mid, style: this.look }))).then(([a, b]) => { this.models.set(key, { near: pile([a, b]), mid: toGeometry(b) }); });
    this.loading.set(key, p); return p;
  }

  async build(cell: CellData, lod: number): Promise<THREE.Object3D | null> {
    if (cell.props.length < 6) return null; const p = propInstances(cell, this.look), g = new THREE.Group(); g.name = `props:${lod}`; g.position.set(cell.cx, 0, cell.cz);
    const l = lampLights(p.lamps); if (l) { this.lights.add(l); g.add(l); addLamps(g, p.lamps, g.position); }
    if (lod > 0) return l ? g : null;
    if (p.wires) { const w = wireMesh(p.wires); w.userData.r = Math.hypot(cell.w, cell.d) / 2; this.wires.add(w); g.add(w); }
    const off = registerSignals(cell.key, p.signals); p.signalAt.forEach((i, k) => { p.fx[i * 4 + 2] = off[k]; });
    const pool = this.init(), keys = new Set<number>(); for (let i = 0; i < p.n; i++) keys.add(p.key[i]); await Promise.all([...keys].map((k) => this.load(k)));
    const b: Batch = { n: p.n, key: p.key, mat: p.mat, col: p.col, fx: p.fx, kmin: p.kmin, x0: cell.cx - cell.w / 2, x1: cell.cx + cell.w / 2, z0: cell.cz - cell.d / 2, z1: cell.cz + cell.d / 2, owner: g };
    this.batches.set(g, { b, key: cell.key }); pool.batches.add(b); return g;
  }
  release(obj: THREE.Object3D) {
    dropLamps(obj);
    const e = this.batches.get(obj); if (e) { this.pool?.batches.delete(e.b); dropSignals(e.key); }
    for (const c of obj.children) { this.lights.delete(c); this.wires.delete(c); (c as THREE.Mesh).geometry?.dispose(); } obj.clear();
  }
  update(f: FrameInfo) {
    for (const l of this.lights) l.visible = f.night > 0.2; const c = f.camera.position; for (const w of this.wires) { const p = w.parent!.position; w.visible = Math.hypot(p.x - c.x, p.z - c.z, Math.max(0, c.y - f.focus.y - 30)) - w.userData.r < WIRES * SCALE[f.quality]; } if (!this.pool) return;
    this.pool.object.visible = !f.underground; if (!f.underground) this.pool.update(f.camera.position, SCALE[f.quality]);
  }
  dispose() { this.pool?.dispose(); this.pool = undefined; for (const m of this.models.values()) { m.near.dispose(); m.mid?.dispose(); } this.models.clear(); this.loading.clear(); }
  get stats() { return this.pool?.stats; }
}
