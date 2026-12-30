/** All writing at the stops near the camera: name, pictogram, lines in their colours. One small shared picture, one draw call. Generic pictograms, no operator marks. */
import * as THREE from 'three';
import type { Mode } from '../../contracts';
import { extend } from '../../core/env';
import { C, type SolidArrays } from '../kit';
import { AREA, Sign, SLOT } from './stopkit';

export interface PlateInfo { ref: string; color: string; ink: string; to: string }
export interface SignInfo { mode: Mode; name: string; latin?: string /* second line where the script is not Latin */; word: string; /** on the blue square of a metro */ letter?: string; lines: PlateInfo[] }

const FONT = '"Noto Sans","Noto Sans CJK SC","Noto Sans JP","Noto Sans Arabic","Noto Sans Thai",system-ui,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
const css = (n: number) => `#${n.toString(16).padStart(6, '0')}`, WHITE = '#fbfbf8', INK = css(C.navy), BLUE = css(C.royal), AMBER = css(C.amber);
type Ctx = CanvasRenderingContext2D;

/** one line of text that shrinks, then narrows, then ends in an ellipsis */
function fit(c: Ctx, s: string, x: number, y: number, w: number, px: number, weight = 700) {
  let f = px; c.font = `${weight} ${f}px ${FONT}`; let m = c.measureText(s).width; if (m > w) { f = Math.max(px * 0.62, (px * w) / m); c.font = `${weight} ${f}px ${FONT}`; m = c.measureText(s).width; }
  if (m > w * 1.22) { while (s.length > 3 && c.measureText(s + '…').width > w * 1.22) s = s.slice(0, -1); s = s.trimEnd() + '…'; } c.fillText(s, x, y, w);
}
const rr = (c: Ctx, x: number, y: number, w: number, h: number, r: number) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
/** front view of the vehicle in a square of side s */
function picto(c: Ctx, mode: Mode, x: number, y: number, s: number, fg: string, bg: string) {
  c.save(); c.translate(x, y); c.scale(s / 100, s / 100); c.fillStyle = fg; const hole = (f: () => void) => { c.fillStyle = bg; f(); c.fillStyle = fg; };
  if (mode === 'ferry') { rr(c, 34, 14, 12, 16, 2); rr(c, 24, 30, 52, 16, 4); rr(c, 16, 44, 68, 12, 3); c.beginPath(); c.moveTo(6, 56); c.lineTo(94, 56); c.lineTo(80, 78); c.lineTo(20, 78); c.fill(); hole(() => { for (let i = 0; i < 4; i++) rr(c, 28 + i * 12, 34, 7, 8, 1.5); }); c.lineWidth = 6; c.strokeStyle = fg; c.beginPath(); for (let i = 0; i <= 32; i++) c.lineTo(4 + i * 2.9, 90 + Math.sin(i * 0.78) * 4); c.stroke(); }
  else if (mode === 'taxi') { rr(c, 38, 12, 24, 12, 3); c.beginPath(); c.moveTo(28, 28); c.lineTo(72, 28); c.lineTo(84, 52); c.lineTo(16, 52); c.fill(); rr(c, 9, 48, 82, 30, 9); rr(c, 14, 74, 15, 16, 4); rr(c, 71, 74, 15, 16, 4); hole(() => { c.beginPath(); c.moveTo(33, 33); c.lineTo(67, 33); c.lineTo(75, 50); c.lineTo(25, 50); c.fill(); rr(c, 17, 58, 13, 9, 4); rr(c, 70, 58, 13, 9, 4); }); }
  else {
    const road = mode === 'bus' || mode === 'trolleybus', round = mode === 'metro' || mode === 'monorail' ? 24 : mode === 'rail' ? 16 : 8; if (mode === 'trolleybus' || mode === 'tram') { c.lineWidth = 4; c.strokeStyle = fg; c.beginPath(); c.moveTo(34, 2); c.lineTo(66, 2); c.moveTo(50, 2); c.lineTo(40, 9); c.lineTo(50, 15); c.stroke(); }
    c.beginPath(); c.roundRect(20, 13, 60, 68, [round, round, 8, 8]); c.fill(); if (road) { rr(c, 11, 32, 7, 20, 3); rr(c, 82, 32, 7, 20, 3); rr(c, 25, 78, 12, 13, 3); rr(c, 63, 78, 12, 13, 3); } else { c.lineWidth = 6; c.strokeStyle = fg; c.beginPath(); c.moveTo(34, 82); c.lineTo(24, 96); c.moveTo(66, 82); c.lineTo(76, 96); c.moveTo(30, 90); c.lineTo(70, 90); c.stroke(); }
    hole(() => { if (road) { rr(c, 34, 18, 32, 6, 2); rr(c, 26, 29, 48, 27, 4); } else { rr(c, 28, round > 10 ? 26 : 22, 20, 28, 4); rr(c, 52, round > 10 ? 26 : 22, 20, 28, 4); } rr(c, 27, 64, 11, 8, 4); rr(c, 62, 64, 11, 8, 4); });
  }
  c.restore();
}
const plate = (c: Ctx, p: PlateInfo, x: number, y: number, w: number, h: number) => { c.fillStyle = p.color; rr(c, x, y, w, h, Math.min(8, h * 0.18)); c.strokeStyle = 'rgba(0,0,0,.18)'; c.lineWidth = 1.5; c.stroke(); c.fillStyle = p.ink; c.textAlign = 'center'; fit(c, p.ref, x + w / 2, y + h * 0.54, w - 8, h * 0.72, 800); };
/** letter of the underground: the local one where everybody knows it */
export const metroLetter = (word: string) => (/^u-?bahn/i.test(word) ? 'U' : /^t(unnel|-)?ban/i.test(word) ? 'T' : 'M');
export function drawSign(c: Ctx, s: SignInfo) {
  const area = (p: Sign, f: (w: number, h: number) => void) => { const [x, y, w, h] = AREA[p]; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); f(w, h); c.restore(); }, taxi = s.mode === 'taxi', bg = taxi ? AMBER : BLUE, fg = taxi ? INK : WHITE; c.textBaseline = 'middle'; c.lineJoin = 'round';
  area(Sign.Name, (w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); c.fillStyle = fg; c.textAlign = 'center'; const W = w - 28; if (s.latin) { fit(c, s.name, w / 2, h * 0.36, W, 35); fit(c, s.latin, w / 2, h * 0.79, W, 19, 500); } else fit(c, s.name, w / 2, h * 0.54, W, 44); });
  area(Sign.Flag, (w, h) => { c.fillStyle = bg; c.fillRect(0, 0, w, h); if (s.letter) { c.fillStyle = fg; c.textAlign = 'center'; fit(c, s.letter, w / 2, h * 0.55, w, 104, 800); } else picto(c, s.mode, 12, 12, 104, fg, bg); });
  area(Sign.Lines, (w, h) => {
    c.fillStyle = taxi ? AMBER : WHITE; c.fillRect(0, 0, w, h); const n = s.lines.length; if (taxi || !n) { c.fillStyle = INK; c.textAlign = 'center'; fit(c, s.word, w / 2, h * 0.54, w - 30, 84, 800); return; }
    if (n <= 2) { const rh = (h - 12) / n; s.lines.forEach((p, i) => { const y = 6 + i * rh; plate(c, p, 8, y + 4, 116, rh - 8); c.fillStyle = INK; c.textAlign = 'left'; if (p.to) fit(c, p.to, 138, y + rh * 0.54, w - 148, Math.min(36, rh * 0.62), 600); }); return; }
    const cols = n <= 6 ? 3 : n <= 8 ? 4 : 5, rows = n <= 3 ? 1 : n <= 8 ? 2 : 3, max = cols * rows, pw = (w - 12) / cols, ph = (h - 12) / rows, list = n > max ? [...s.lines.slice(0, max - 1), { ref: `+${n - max + 1}`, color: css(C.dark), ink: '#ffffff', to: '' }] : s.lines; list.forEach((p, i) => plate(c, p, 6 + (i % cols) * pw + 4, 6 + Math.floor(i / cols) * ph + 4, pw - 8, ph - 8));
  });
}

const COLS = 2, ROWS = 5, W = SLOT[0] * COLS, H = SLOT[1] * ROWS;
/** something printed: signs of the stops, prints in the stations */
export const printed = (map: THREE.Texture) => extend(new THREE.MeshBasicMaterial({ map }), { key: 'stop-sign', color: 'diffuseColor.rgb *= mix( 0.97, 0.8, gEnv.y );' });
/** the picture with places for ten stops; the least recently used one is painted over when a new stop comes near */
export class SignBoard {
  readonly mesh: THREE.Mesh; private cv = document.createElement('canvas'); private c: Ctx; private tex: THREE.CanvasTexture; private g = new THREE.BufferGeometry(); private slot = new Map<string, { at: number; used: number }>(); private free = Array.from({ length: COLS * ROWS }, (_, i) => COLS * ROWS - 1 - i); private clock = 0; private p: number[] = []; private uv: number[] = []; private i: number[] = [];
  constructor() {
    this.cv.width = W; this.cv.height = H; this.c = this.cv.getContext('2d')!; const t = (this.tex = new THREE.CanvasTexture(this.cv)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const m = printed(t); m.name = 'stop-sign'; this.mesh = new THREE.Mesh(this.g, m); this.mesh.name = 'stop-signs'; this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  begin() { this.clock++; this.p.length = this.uv.length = this.i.length = 0; }
  /** writes the signs of a stop standing at x, y, z with heading h; false when all places are taken */
  add(key: string, a: SolidArrays, x: number, y: number, z: number, h: number, info: () => SignInfo): boolean {
    let s = this.slot.get(key); if (!s) { let at = this.free.pop() ?? -1; if (at < 0) { let old: string | null = null, u = this.clock; for (const [k, v] of this.slot) if (v.used < u) { u = v.used; old = k; } if (old === null) return false; at = this.slot.get(old)!.at; this.slot.delete(old); } this.slot.set(key, (s = { at, used: 0 })); this.c.save(); this.c.translate((at % COLS) * SLOT[0], Math.floor(at / COLS) * SLOT[1]); drawSign(this.c, info()); this.c.restore(); this.tex.needsUpdate = true; }
    s.used = this.clock; const X = (s.at % COLS) * SLOT[0], Y = Math.floor(s.at / COLS) * SLOT[1], c = Math.cos(h), q = Math.sin(h), P = a.position, n = P.length / 3, v0 = this.p.length / 3, m = 0.75;
    for (let i = 0; i < n; i++) { const [ax, ay, aw, ah] = AREA[a.color[i * 4] as Sign], k = i % 4, u = k === 1 || k === 2 ? 1 : 0, v = k > 1 ? 0 : 1; this.p.push(x + P[i * 3] * c - P[i * 3 + 2] * q, y + P[i * 3 + 1], z + P[i * 3] * q + P[i * 3 + 2] * c); this.uv.push((X + ax + m + u * (aw - 2 * m)) / W, 1 - (Y + ay + m + v * (ah - 2 * m)) / H); } for (const i of a.index) this.i.push(i + v0); return true;
  }
  end() { this.g.dispose(); this.mesh.visible = this.i.length > 0; const g = (this.g = this.mesh.geometry = new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setIndex(this.i); }
  /** a stop has changed its lines or its name */
  forget() { for (const s of this.slot.values()) this.free.push(s.at); this.slot.clear(); }
  dispose() { this.mesh.removeFromParent(); this.g.dispose(); this.tex.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
