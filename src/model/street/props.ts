/** Street furniture: the copies near the camera in one draw call, the light of the lamps for the whole view in another. */
import * as THREE from 'three';
import { Prop, type CellData, type Quality } from '../../contracts';
import { clamp, hash2, lerp } from '../../core/math';
import type { StyleProfile } from '../../core/style';
import type { FrameInfo, TileLayer } from '../../world/layer';
import { addLamps, dropLamps, LAMP_FLOATS } from '../../world/life/lamps';
import { propStyle, type PropStyle } from '../../world/props/regions';
import { CYCLE, dropSignals, registerSignals } from '../../world/props/signals';
import type { SolidArrays } from '../kit';
import { CLOTH, furniture, KEEP, lampInfo, RANGE, variantOf } from './furniture';
import { Glow, HIDDEN } from './glow';
import { blockedBy, clearings } from './ground';
import { Merged, redAmber, streetMaterial } from './merge';

const SCALE: Record<Quality, number> = { low: 0.55, medium: 0.8, high: 1, ultra: 1.3 }, FAR = Math.max(...Object.values(RANGE));
interface Lot { cell: CellData; n: number; /** index into cell.props */ at: Uint16Array; /** clock offset of signals */ off: Uint8Array; tint: Uint8Array; owner: THREE.Object3D; hidden: Uint8Array | null; seen: number }
/** terrain slope from the height grid */
export function slope(c: Pick<CellData, 'height' | 'w' | 'd'>, x: number, z: number, g = 24): [number, number] {
  if (!c.height?.length) return [0, 0]; const n = g + 1, u = clamp(((x + c.w / 2) / c.w) * g, 0, g - 0.001), v = clamp(((z + c.d / 2) / c.d) * g, 0, g - 0.001), i = Math.floor(u), j = Math.floor(v), h = (a: number, b: number) => c.height[b * n + a], fu = u - i, fv = v - j;
  return [lerp(h(i + 1, j) - h(i, j), h(i + 1, j + 1) - h(i, j + 1), fv) / (c.w / g), lerp(h(i, j + 1) - h(i, j), h(i + 1, j + 1) - h(i + 1, j), fu) / (c.d / g)];
}
const rgb = (hex: number) => [16, 8, 0].map((s) => (((hex >> s) & 255) / 255) ** 2.2);

export class PropsLayer implements TileLayer {
  readonly name = 'props'; readonly lods = [{ radius: 900 }]; readonly look: PropStyle; readonly object = new THREE.Group();
  private lots = new Map<THREE.Object3D, Lot>(); private models = new Map<number, SolidArrays>(); private all: Merged; private glow = new Glow(); private at = new THREE.Vector3(1e9, 0, 0); private sig = -1;
  constructor(readonly style?: StyleProfile, country = '') { this.look = propStyle(country || (/^[A-Z]{2}$/.test(style?.id ?? '') ? style!.id : '')); this.all = new Merged(streetMaterial(), 'furniture'); this.object.name = 'furniture'; this.object.add(this.all.mesh, this.glow.mesh); redAmber(this.look.redAmber); }

  async build(c: CellData): Promise<THREE.Object3D | null> {
    const P = c.props, all = Math.floor(P.length / 6), at: number[] = [], lamps: number[] = [], sig: number[] = [], sigAt: number[] = []; if (!all) return null; const o = new THREE.Object3D(); o.name = 'props';
    for (let i = 0; i < all; i++) {
      const [x, y, z, h, kind, v] = P.subarray(i * 6, i * 6 + 6), wx = x + c.cx, wz = z + c.cz; if (!RANGE[kind as Prop] || !Number.isFinite(x + y + z)) continue; const keep = KEEP[kind as Prop]; if (keep && hash2(Math.round(wx * 4), Math.round(wz * 4)) > keep) continue;
      if (kind === Prop.TrafficLight || kind === Prop.PedestrianLight) { sig.push(wx, wz, h); sigAt.push(at.length); } at.push(i);
      const L = lampInfo(kind, variantOf(kind, v), this.look); if (L) { const [gx, gz] = slope(c, x, z), b = 0.85 + hash2(Math.round(wx), Math.round(wz)) * 0.25; lamps.push(x, y, z, Math.sin(h) * L.fwd, L.h, -Math.cos(h) * L.fwd, L.r, (kind === Prop.Kiosk || kind === Prop.FoodCart ? HIDDEN : 0) + hash2(Math.round(wz), Math.round(wx)), ...rgb(L.hex).map((q) => q * b), gx, gz); }
    }
    if (lamps.length % LAMP_FLOATS) console.warn('lamps: wrong stride'); addLamps(o, new Float32Array(lamps), { x: c.cx, z: c.cz }); const off = new Uint8Array(at.length), tint = new Uint8Array(at.length), r = registerSignals(c.key, new Float32Array(sig)); sigAt.forEach((i, k) => { off[i] = Math.round(r[k]) % CYCLE; });
    at.forEach((i, k) => { tint[k] = Math.floor(hash2(Math.round((P[i * 6] + c.cx) / 14), Math.round((P[i * 6 + 2] + c.cz) / 14)) * CLOTH.length); }); // furniture of one cafe shares its colour
    this.lots.set(o, { cell: c, n: at.length, at: Uint16Array.from(at), off, tint, owner: o, hidden: null, seen: -1 }); return o;
  }
  release(o: THREE.Object3D) { dropLamps(o); const l = this.lots.get(o); if (l) { dropSignals(l.cell.key); this.lots.delete(o); this.sig = -1; } }
  private model(kind: Prop, v: number) { const k = kind * 8 + v; let m = this.models.get(k); if (!m) this.models.set(k, (m = furniture(kind, v, this.look))); return m; }

  update(f: FrameInfo) {
    let host: THREE.Object3D | null = null, sig = clearings.version * 31 + f.quality.length; const p = f.camera.position; for (const o of this.lots.keys()) if (o.parent) { host ??= o.parent.parent; sig = (sig * 33 + o.id) | 0; }
    this.object.visible = !f.underground && !!host; if (f.underground || !host) return; if (this.object.parent !== host) host.add(this.object); this.glow.update(p, f.night);
    if (sig === this.sig && p.distanceTo(this.at) < 3.5 + Math.max(0, p.y - f.focus.y) * 0.05) return; this.sig = sig; this.at.copy(p); const S = SCALE[f.quality], far = FAR * S, M = this.all; M.begin();
    for (const l of this.lots.values()) {
      const c = l.cell, P = c.props; if (Math.hypot(Math.max(Math.abs(p.x - c.cx) - c.w / 2, 0), Math.max(Math.abs(p.z - c.cz) - c.d / 2, 0)) > far) continue;
      if (l.seen !== clearings.version) { l.seen = clearings.version; l.hidden = blockedBy(l.n, (i) => P[l.at[i] * 6] + c.cx, (i) => P[l.at[i] * 6 + 2] + c.cz, [c.cx - c.w / 2, c.cx + c.w / 2, c.cz - c.d / 2, c.cz + c.d / 2], 0.5); }
      for (let i = 0; i < l.n; i++) {
        if (l.hidden?.[i]) continue; const j = l.at[i] * 6, x = P[j] + c.cx, y = P[j + 1], z = P[j + 2] + c.cz, kind = P[j + 4] as Prop, R = RANGE[kind]! * S, d = Math.hypot(x - p.x, y - p.y, z - p.z); if (d > R) continue;
        M.add(this.model(kind, variantOf(kind, P[j + 5])), x, y, z, P[j + 3], clamp((R - d) / (R * 0.12), 0.02, 1), CLOTH[l.tint[i]], l.off[i]);
      }
    } M.end();
  }
  dispose() { this.object.removeFromParent(); this.all.dispose(); this.glow.dispose(); this.lots.clear(); }
  get stats() { return { copies: this.all.copies, tris: this.all.triangles }; }
}
