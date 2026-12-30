/** Transit stops around the traveller. plan.ts says where, stopkit.ts what they look like; here everything near is written into three draw calls: volumes, clear sheets, signs. */
import * as THREE from 'three';
import type { TransitLine, TransitStop } from '../../contracts';
import type { StyleProfile } from '../../core/style';
import type { FrameInfo, WorldPart } from '../../world/layer';
import { addLamps, dropLamps, LAMP_FLOATS } from '../../world/life/lamps';
import { propStyle, type PropStyle } from '../../world/props/regions';
import { solid } from '../kit';
import { HIDDEN } from './glow';
import { clearings, openings, setHoles, type Opening } from './ground';
import { Merged, streetMaterial } from './merge';
import { StopPlanner, type Spot, type StopsContext } from './plan';
import { metroLetter, SignBoard, type SignInfo } from './signs';
import { stopModel, type StopModel } from './stopkit';

export { cutGround } from './ground';
export { entranceHeading, streetStairs, type StopsContext } from './plan';

const NEAR = 62, FAR = 300, SIGNS = 120, BAND = 0.12, KEEP = 70 /* models kept */, SCALE = { low: 0.55, medium: 0.8, high: 1, ultra: 1.35 } as const;
let sheet: THREE.Material | null = null;
/** clear acrylic, seen from both sides */
const sheetMaterial = () => { if (sheet) return sheet; const m = solid({ transparent: true, opacity: 0.3, side: THREE.DoubleSide, cutaway: true }); m.depthWrite = false; m.forceSinglePass = true; m.name = 'sheet'; return (sheet = m); };

export class Stops implements WorldPart {
  readonly object = new THREE.Group(); readonly look: PropStyle; private planner: StopPlanner; private solids = new Merged(streetMaterial(), 'stops'); private sheets = new Merged(sheetMaterial(), 'stop-sheets', { cast: false, receive: false }); private signs: SignBoard | null = null;
  private models = new Map<string, { m: StopModel; used: number }>(); private at = new THREE.Vector4(1e9, 0, 0, 0); private checked = -1e9; private dirty = false; private opened = -1; private shown = ''; private round = 0; private mids = new Set<Spot>(); private lampKey = '';
  constructor(readonly style: StyleProfile, country = '', context: StopsContext = {}) { this.object.name = 'stops'; this.look = propStyle(country || (/^[A-Z]{2}$/.test(style.id) ? style.id : '')); this.planner = new StopPlanner(style, this.look, context); this.sheets.mesh.renderOrder = 2; this.object.add(this.solids.mesh, this.sheets.mesh); }
  connect(c: StopsContext) { this.planner.connect(c); this.checked = -1e9; }
  setStops(stops: TransitStop[], lines: TransitLine[], near: THREE.Vector3): void { this.planner.setStops(stops, lines, near); this.checked = -1e9; }
  /** Free part 0..1 of the way a -> b before it meets a waiting shelter: the camera keeps roofs and boards out of the picture. */
  clear(a: THREE.Vector3, b: THREE.Vector3): number { return this.planner.clear(a, b); }
  get stats() { return { spots: this.planner.spots.length, drawn: this.solids.copies, tris: this.solids.triangles + this.sheets.triangles, models: this.models.size }; }

  update(f: FrameInfo): void {
    this.object.visible = !f.underground; if (f.underground) return;
    if (f.time - this.checked > 1 || f.time < this.checked || this.planner.pending) { this.checked = f.time; if (this.planner.plan()) this.dirty = true; }
    const p = f.camera.position, L = this.at, scale = SCALE[f.quality]; if (!this.dirty && this.opened === openings.version && L.w === scale && Math.hypot(p.x - L.x, p.y - L.y, p.z - L.z) < 2) return; L.set(p.x, p.y, p.z, scale); this.opened = openings.version; this.dirty = this.refresh(scale);
  }
  /** @returns true when models are still missing: a few are made per frame, nearest first */
  private refresh(scale: number): boolean {
    const cam = this.at, all = this.planner.spots.map((s) => { const m = Math.hypot(s.x - cam.x, s.y - cam.y, s.z - cam.z); return { s, m, d: (m * s.k) / scale }; }).filter((q) => q.d < FAR).sort((a, b) => a.d - b.d), t0 = performance.now(), draw: { s: Spot; m: StopModel; sign: boolean }[] = [], pits: Opening[] = [], lights: number[] = []; let late = false, key = '', signs = 0; this.round++;
    for (const { s, m: metres, d } of all) {
      const mid = d > NEAR * (this.mids.has(s) ? 1 - BAND : 1); if (mid) this.mids.add(s); else this.mids.delete(s); const id = s.key + (mid ? ':m' : ':n'); let q = this.models.get(id);
      if (!q) { if (performance.now() - t0 > 7) { late = true; q = this.models.get(s.key + (mid ? ':n' : ':m')); } else { try { q = { m: stopModel(s.kind, mid), used: 0 }; } catch (e) { console.warn('stop model', s.key, e); q = { m: { solid: EMPTY, clear: null, signs: null, lights: [], tris: 0 }, used: 0 }; } this.models.set(id, q); } } if (!q) continue;
      q.used = this.round; const sign = metres < SIGNS && !!q.m.signs && signs < 10; if (sign) signs++; draw.push({ s, m: q.m, sign }); key += `${id}@${s.x.toFixed(1)},${s.z.toFixed(1)},${s.y.toFixed(2)},${s.h.toFixed(3)}${sign ? s.sign : ''};`; if (s.hole && metres < 160) pits.push(s.hole);
      const c = Math.cos(s.h), n = Math.sin(s.h), l = q.m.lights; for (let i = 0; i < l.length; i += 5) lights.push(s.x + l[i] * c - l[i + 2] * n, s.y + l[i + 1], s.z + l[i] * n + l[i + 2] * c, 0, l[i + 3], 0, l[i + 4], HIDDEN + 0.3, 0.8, 0.66, 0.46, 0, 0);
    }
    setHoles(cam.x, cam.z, pits); if (key === this.shown) return late; this.shown = key; this.solids.begin(); this.sheets.begin(); const board = (this.signs ??= this.board()); board.begin();
    for (const { s, m, sign } of draw) { this.solids.add(m.solid, s.x, s.y, s.z, s.h); if (m.clear) this.sheets.add(m.clear, s.x, s.y, s.z, s.h); if (sign) board.add(s.sign, m.signs!, s.x, s.y, s.z, s.h, () => this.info(s.stop)); }
    this.solids.end(); this.sheets.end(); board.end(); const lk = lights.map((v) => v.toFixed(1)).join(); if (lk !== this.lampKey) { this.lampKey = lk; dropLamps(this); const at = { x: Math.round(cam.x), z: Math.round(cam.z) }; for (let i = 0; i < lights.length; i += LAMP_FLOATS) { lights[i] -= at.x; lights[i + 2] -= at.z; } addLamps(this, new Float32Array(lights), at); /* readers skip cells that begin far away */ }
    if (this.models.size > KEEP) for (const [k, v] of this.models) if (v.used < this.round - 40) this.models.delete(k); for (const s of this.mids) if (!this.planner.spots.includes(s)) this.mids.delete(s); return late;
  }
  private board() { const b = new SignBoard(); this.object.add(b.mesh); return b; }
  private info(s: TransitStop): SignInfo {
    const st = this.style, i = this.planner.indexOf(s), seen = new Set<string>(), latin = /^[\p{Script=Latin}\p{N}\p{P}\p{S}\s]*$/u, lines: SignInfo['lines'] = [];
    for (const id of s.lines) { const l = this.planner.line(id); if (!l) continue; const ref = (l.ref || l.name || '').trim(); if (!ref || seen.has(ref)) continue; seen.add(ref); const p = l.patterns.find((q) => q.stops.includes(i) && q.stops[q.stops.length - 1] !== i) ?? l.patterns[0]; lines.push({ ref, color: l.color || '#1746cc', ink: l.textColor || '#ffffff', to: p && p.headsign !== s.name ? p.headsign : '' }); }
    lines.sort((a, b) => a.ref.localeCompare(b.ref, 'en', { numeric: true })); const under = s.underground && s.mode !== 'tram' && s.mode !== 'rail' || s.mode === 'metro', word = s.mode === 'taxi' ? st.taxiWord : under ? st.metroWord : st.stopWord, en = s.names?.en;
    return { mode: s.mode, name: s.name || word, latin: en && !latin.test(s.name) && en !== s.name ? en : undefined, word, letter: under ? metroLetter(st.metroWord) : undefined, lines };
  }
  dispose() { this.solids.dispose(); this.sheets.dispose(); this.signs?.dispose(); this.signs = null; dropLamps(this); this.models.clear(); setHoles(1e9, 1e9, []); clearings.list = []; clearings.version++; this.object.removeFromParent(); }
}
const EMPTY = { position: new Float32Array(0), normal: new Int8Array(0), color: new Uint8Array(0), aE: new Uint16Array(0), index: new Uint16Array(0) };
