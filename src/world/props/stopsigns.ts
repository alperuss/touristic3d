/** Everything written at a stop: name board, flag, line plates, station word. One layer of an array texture per stop. Generic pictograms, no operator marks. */
import * as THREE from 'three';
import type { Mode } from '../../contracts';
import { extend } from '../../core/env';
import type { Geo } from './mesh';
import { Part, PARTS } from './stopgen';

export const SIGN_W = 512, SIGN_H = 256;
export interface PlateInfo { ref: string; color: string; ink: string; to: string }
export interface SignInfo { mode: Mode; name: string; latin?: string /* second line where the script is not Latin */; word: string; lines: PlateInfo[]; main: number }

const FONT = '"Noto Sans","Noto Sans CJK SC","Noto Sans JP","Noto Sans Arabic","Noto Sans Thai",system-ui,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif';
const css = (n: number) => `#${n.toString(16).padStart(6, '0')}`, WHITE = '#f6f5ef', INK = '#16202a';
const luma = (n: number) => (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
type Ctx = CanvasRenderingContext2D;

/** one line of text that shrinks, then narrows, then ends in an ellipsis */
function fit(c: Ctx, s: string, x: number, y: number, w: number, px: number, weight = 700) {
  let f = px; c.font = `${weight} ${f}px ${FONT}`; let m = c.measureText(s).width; if (m > w) { f = Math.max(px * 0.62, (px * w) / m); c.font = `${weight} ${f}px ${FONT}`; m = c.measureText(s).width; }
  if (m > w * 1.22) { while (s.length > 3 && c.measureText(s + '…').width > w * 1.22) s = s.slice(0, -1); s = s.trimEnd() + '…'; } c.fillText(s, x, y, w);
}
/** a long name in two lines, broken at the blank nearest to the middle */
function split(s: string): [string, string] | null { let best = -1; for (let i = s.indexOf(' '); i >= 0; i = s.indexOf(' ', i + 1)) if (best < 0 || Math.abs(i - s.length / 2) < Math.abs(best - s.length / 2)) best = i; return best < 0 ? null : [s.slice(0, best), s.slice(best + 1)]; }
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

export function drawSign(c: Ctx, s: SignInfo) {
  const main = css(s.main), fg = luma(s.main) > 0.62 ? INK : WHITE, area = (p: Part, f: (w: number, h: number) => void) => { const [x, y, w, h] = PARTS[p]; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); f(w, h); c.restore(); };
  c.textBaseline = 'middle'; c.lineJoin = 'round'; c.clearRect(0, 0, SIGN_W, SIGN_H); const station = s.mode === 'metro' || s.mode === 'taxi';
  area(Part.Name, (w, h) => { c.fillStyle = main; c.fillRect(0, 0, w, h); picto(c, s.mode, 12, 12, 72, fg, main); c.fillStyle = fg; c.globalAlpha = 0.45; c.fillRect(97, 16, 2, h - 32); c.globalAlpha = 1; c.textAlign = 'left'; const x = 113, W = w - 128; if (s.latin) { fit(c, s.name, x, h * 0.36, W, 45); fit(c, s.latin, x, h * 0.77, W, 25, 500); } else { c.font = `700 36px ${FONT}`; const half = c.measureText(s.name).width > W ? split(s.name) : null; if (half) { fit(c, half[0], x, h * 0.31, W, 36); fit(c, half[1], x, h * 0.72, W, 36); } else fit(c, s.name, x, h * 0.53, W, 54); } });
  area(Part.Flag, (w, h) => { c.fillStyle = main; c.fillRect(0, 0, w, h); picto(c, s.mode, 14, 8, 100, fg, main); c.fillStyle = fg; c.fillRect(0, h - 44, w, 44); c.fillStyle = fg === WHITE ? main : WHITE; c.textAlign = 'center'; fit(c, s.word, w / 2, h - 21, w - 12, 32, 800); });
  if (!station) area(Part.Lines, (w, h) => {
    c.fillStyle = WHITE; c.fillRect(0, 0, w, h); const n = s.lines.length; if (!n) { picto(c, s.mode, w / 2 - 55, h / 2 - 55, 110, main, WHITE); return; }
    if (n <= 3) { const rh = Math.min(62, (h - 14) / n), y0 = (h - rh * n) / 2; s.lines.forEach((p, i) => { const y = y0 + i * rh; plate(c, p, 10, y + 4, 104, rh - 8); c.fillStyle = INK; c.textAlign = 'left'; if (p.to) fit(c, p.to, 126, y + rh * 0.53, w - 138, Math.min(34, rh * 0.62), 600); }); }
    else { const cols = n <= 8 ? 4 : 5, rows = n <= 8 ? 2 : 3, max = cols * rows, pw = (w - 16) / cols, ph = (h - 14) / rows, list = n > max ? [...s.lines.slice(0, max - 1), { ref: `+${n - max + 1}`, color: '#5b6168', ink: '#ffffff', to: '' }] : s.lines; list.forEach((p, i) => plate(c, p, 8 + (i % cols) * pw + 4, 7 + Math.floor(i / cols) * ph + 4, pw - 8, ph - 8)); }
  });
  else {
    area(Part.Word, (w, h) => { c.fillStyle = main; c.fillRect(0, 0, w, h); picto(c, s.mode, 14, 8, 64, fg, main); c.fillStyle = fg; c.textAlign = 'center'; fit(c, s.word, 78 + (w - 88) / 2, h * 0.54, w - 104, 56, 800); });
    area(Part.Low, (w, h) => { c.fillStyle = WHITE; c.fillRect(0, 0, w, h); const l = s.lines.slice(0, 6), pw = Math.min(110, (w - 16) / Math.max(1, l.length)); l.forEach((p, i) => plate(c, p, (w - pw * l.length) / 2 + i * pw + 4, 12, pw - 8, h - 24)); });
  }
}

/** pool of sign pictures; the least recently used one is repainted when a new stop comes near */
export class SignPool {
  readonly texture: THREE.DataArrayTexture; private data: Uint8Array<ArrayBuffer>; private slot = new Map<string, { layer: number; used: number }>(); private free: number[]; private clock = 0; private ctx: Ctx;
  constructor(readonly size: number) {
    this.data = new Uint8Array(SIGN_W * SIGN_H * 4 * size); const t = (this.texture = new THREE.DataArrayTexture(this.data, SIGN_W, SIGN_H, size)); t.colorSpace = THREE.SRGBColorSpace; t.format = THREE.RGBAFormat; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    this.free = Array.from({ length: size }, (_, i) => size - 1 - i); const cv = document.createElement('canvas'); cv.width = SIGN_W; cv.height = SIGN_H; this.ctx = cv.getContext('2d', { willReadFrequently: true })!;
  }
  begin() { this.clock++; }
  /** layer holding this sign, painting it when needed; -1 when all layers are in use this round */
  layer(key: string, info: () => SignInfo): number {
    const h = this.slot.get(key); if (h) { h.used = this.clock; return h.layer; }
    let layer = this.free.pop() ?? -1; if (layer < 0) { let old: string | null = null, at = this.clock; for (const [k, v] of this.slot) if (v.used < at) { at = v.used; old = k; } if (old === null) return -1; layer = this.slot.get(old)!.layer; this.slot.delete(old); }
    this.slot.set(key, { layer, used: this.clock }); drawSign(this.ctx, info()); this.data.set(this.ctx.getImageData(0, 0, SIGN_W, SIGN_H).data, layer * SIGN_W * SIGN_H * 4); this.texture.addLayerUpdate(layer); this.texture.needsUpdate = true; return layer;
  }
  dispose() { this.texture.dispose(); this.slot.clear(); }
}
/** uv inside a part -> uv inside the slot (v grows downwards, as in the canvas) */
export function signUv(g: Geo): Float32Array {
  const o = new Float32Array(g.uv.length); for (let i = 0; i < o.length / 2; i++) { const [x, y, w, h] = PARTS[Math.round(g.fx[i * 4]) as Part], m = 0.75; o[i * 2] = (x + m + g.uv[i * 2] * (w - 2 * m)) / SIGN_W; o[i * 2 + 1] = (y + m + (1 - g.uv[i * 2 + 1]) * (h - 2 * m)) / SIGN_H; } return o;
}
export function signMaterial(tex: THREE.DataArrayTexture): THREE.MeshStandardMaterial {
  const m = extend(new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0 }), {
    key: 'stop-sign', cutaway: true, uniforms: { uSign: { value: tex } }, vertexPars: 'attribute vec4 aFx; attribute vec4 iFx; attribute vec2 aSuv; varying vec4 vSign;', vertex: 'vSign = vec4( aSuv, iFx.y, aFx.y );', fragmentPars: 'uniform highp sampler2DArray uSign; varying vec4 vSign;',
    color: 'diffuseColor.rgb = texture( uSign, vec3( vSign.xy, floor( vSign.z + 0.5 ) ) ).rgb;', emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vSign.w * smoothstep( 0.18, 0.65, gEnv.y );',
  }); m.name = 'stop-sign'; return m;
}
