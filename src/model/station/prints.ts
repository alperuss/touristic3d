/** All writing of a hall on one small canvas: station name, line diagram, way out, next trains. */
import * as THREE from 'three';
import type { StyleProfile } from '../../core/style';
import type { P3 } from '../kit';
import { printed } from '../street/signs';

export interface PrintInfo { name: string; lineRef: string; color: string; textColor: string; stops: string[]; style: StyleProfile }
const W0 = 1024, H0 = 512, R = { name: [0, 0, 1024, 132], line: [0, 134, 1024, 210], outR: [0, 346, 512, 92], outL: [512, 346, 512, 92], badge: [0, 440, 72, 72], word: [74, 440, 280, 72], next: [356, 440, 400, 72] } as const;
export type Print = keyof typeof R;
const FONT = '"Noto Sans","Noto Sans CJK SC","Noto Sans JP","Noto Sans Arabic",system-ui,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif', INK = '#0b1b4d', PAPER = '#ffffff', WAY = '#39ced4', HERE = '#f37a2c';

/** Quads with texture coordinates; `face` = direction the picture looks at. */
export class PrintQuads {
  private p: number[] = []; private u: number[] = []; private i: number[] = [];
  add(k: Print, c: P3, w: number, h: number, face: '+x' | '-x' | '+z' | '-z') {
    const [x, y, W, H] = R[k], s = face[0] === '+' ? 1 : -1, r: P3 = face[1] === 'z' ? [s, 0, 0] : [0, 0, -s], b = this.p.length / 3, e = 1;
    for (const [a, v] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) { this.p.push(c[0] + r[0] * a * w, c[1] + v * h, c[2] + r[2] * a * w); this.u.push((x + e + (a + 0.5) * (W - 2 * e)) / W0, 1 - (y + e + (0.5 - v) * (H - 2 * e)) / H0); }
    this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setIndex(this.i); g.computeBoundingSphere(); return g; }
}

type Ctx = CanvasRenderingContext2D;
/** one line of text squeezed and shrunk into `max`; returns its width */
function line(c: Ctx, t: string, x: number, y: number, px: number, max: number, o: { weight?: number; align?: CanvasTextAlign; color?: string } = {}): number {
  c.font = `${o.weight ?? 700} ${px}px ${FONT}`; let w = c.measureText(t).width; if (w > max / 0.8) { px *= Math.max(0.45, max / 0.8 / w); c.font = `${o.weight ?? 700} ${px}px ${FONT}`; w = c.measureText(t).width; } const k = Math.min(1, max / w), A = o.align ?? 'left';
  c.save(); c.fillStyle = o.color ?? PAPER; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.translate(x - (A === 'center' ? w * k / 2 : A === 'right' ? w * k : 0), y + px * 0.355); c.scale(k, 1); c.fillText(t, 0, 0); c.restore(); return w * k;
}
function pill(c: Ctx, x: number, y: number, w: number, h: number, r: number, col: string) { c.fillStyle = col; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); }
function badge(c: Ctx, i: PrintInfo, x: number, cy: number, h: number): number { c.font = `800 ${h * 0.7}px ${FONT}`; const t = i.lineRef || '●', w = Math.max(h, Math.min(h * 2.4, c.measureText(t).width + h * 0.5)); pill(c, x, cy - h / 2, w, h, h * 0.2, i.color); line(c, t, x + w / 2, cy, h * 0.7, w - h * 0.24, { weight: 800, align: 'center', color: i.textColor }); return w; }
/** person walking up steps with an arrow: needs no words */
function wayOut(c: Ctx, x: number, y: number, s: number, col: string) {
  c.save(); c.translate(x, y); c.scale(s / 64, s / 64); c.fillStyle = col; c.beginPath(); c.moveTo(4, 60); for (let k = 0; k < 5; k++) { c.lineTo(4 + k * 12, 60 - k * 9); c.lineTo(16 + k * 12, 60 - k * 9); } c.lineTo(64, 60); c.closePath(); c.fill();
  c.beginPath(); c.arc(28, 7, 5.6, 0, 7); c.fill(); c.strokeStyle = col; c.lineCap = 'round'; c.lineJoin = 'round'; const L = (w: number, ...p: number[]) => { c.lineWidth = w; c.beginPath(); c.moveTo(p[0], p[1]); for (let k = 2; k < p.length; k += 2) c.lineTo(p[k], p[k + 1]); c.stroke(); }; L(7.5, 26, 18, 23, 30); L(5, 23, 31, 31, 34, 32, 42); L(5, 22, 31, 17, 40, 9, 48); L(3.6, 27, 18, 35, 24, 40, 20); L(3.6, 25, 18, 16, 24, 15, 31); c.restore();
}
function arrow(c: Ctx, x: number, y: number, s: number, d: number, col: string) { c.save(); c.translate(x, y); c.rotate(-d * Math.PI / 2); c.scale(s, s); c.strokeStyle = col; c.lineWidth = 0.17; c.lineCap = 'square'; c.beginPath(); c.moveTo(-0.45, 0); c.lineTo(0.42, 0); c.moveTo(0.05, -0.4); c.lineTo(0.45, 0); c.lineTo(0.05, 0.4); c.stroke(); c.restore(); }


function draw(c: Ctx, i: PrintInfo) {
  const at = (k: Print, f: (w: number, h: number) => void) => { const [x, y, w, h] = R[k]; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); f(w, h); c.restore(); }; c.direction = 'ltr'; if (i.style.lang) (c as Ctx & { lang?: string }).lang = i.style.lang;
  at('name', (w, h) => { c.fillStyle = INK; c.fillRect(0, 0, w, h); c.fillStyle = i.color; c.fillRect(0, h - 16, w, 16); const b = i.lineRef ? badge(c, i, 30, 58, 76) + 28 : 0; line(c, i.name, b ? 30 + b + (w - 60 - b) / 2 : w / 2, 58, 84, w - 66 - b, { align: 'center' }); });
  at('line', (w, h) => {
    c.fillStyle = PAPER; c.fillRect(0, 0, w, h); let s = i.stops.length ? i.stops : [i.name]; const here0 = Math.max(0, s.indexOf(i.name)), max = 22; let o = 0; if (s.length > max) { o = Math.min(Math.max(0, here0 - 11), s.length - max); s = s.slice(o, o + max); }
    const n = s.length, x0 = 78, dx = n > 1 ? (w - x0 - 128) / (n - 1) : 0, y = h - 50, here = here0 - o; c.strokeStyle = i.color; c.lineWidth = 13; c.beginPath(); c.moveTo(o ? 0 : x0, y); c.lineTo(o + n < i.stops.length ? w : x0 + dx * (n - 1), y); c.stroke();
    s.forEach((t, k) => { const x = x0 + dx * k, me = k === here; c.fillStyle = PAPER; c.strokeStyle = me ? HERE : INK; c.lineWidth = me ? 7 : 4; c.beginPath(); c.arc(x, y, me ? 13 : 8, 0, 7); c.fill(); c.stroke(); c.save(); c.translate(x + 2, y - 22); c.rotate(-0.72); const px = Math.min(25, Math.max(15, dx * 0.62)); if (me) { c.font = `800 ${px}px ${FONT}`; const W = Math.min(222, c.measureText(t).width); pill(c, -5, -px * 0.66, W + 10, px * 1.32, 5, HERE); } line(c, t, 0, 0, px, 222, { weight: me ? 800 : 600, color: me ? PAPER : INK }); c.restore(); });
    badge(c, i, 10, h - 50, 40);
  });
  at('outL', (w, h) => { c.fillStyle = INK; c.fillRect(0, 0, w, h); const b = badge(c, i, 16, h / 2, 58); line(c, i.name, 32 + b, h / 2, 40, w - 48 - b, { weight: 600 }); }); // seen by those who walk away from the stairs: an arrow would send them the wrong way
  at('outR', (w, h) => { c.fillStyle = INK; c.fillRect(0, 0, w, h); c.fillStyle = WAY; const x = w - 176; c.fillRect(x, 0, 176, h); wayOut(c, x + 18, 14, 64, INK); arrow(c, x + 126, h / 2, 50, 1, INK); const b = badge(c, i, 16, h / 2, 58); line(c, i.style.metroWord, 32 + b, h / 2, 40, 296 - b, { weight: 600 }); });
  at('badge', (w, h) => { c.fillStyle = i.color; c.fillRect(0, 0, w, h); line(c, i.lineRef || i.style.metroWord.slice(0, 1), w / 2, h / 2, 50, w * 0.8, { weight: 800, align: 'center', color: i.textColor }); });
  at('word', (w, h) => { c.fillStyle = i.color; c.fillRect(0, 0, w, h); line(c, i.style.metroWord, w / 2, h / 2, 50, w - 26, { align: 'center', weight: 800, color: i.textColor }); });
  at('next', (w, h) => { c.fillStyle = INK; c.fillRect(0, 0, w, h); const A = '#f0ae30'; let y = h * 0.3; for (const [k, t] of [i.stops[i.stops.length - 1] ?? i.name, i.stops[0] ?? ''].entries()) { if (!t) continue; const b = line(c, i.lineRef, 12, y, 26, 60, { color: A }); line(c, t, 26 + b, y, 26, w - 80 - b, { color: A, weight: 600 }); line(c, k ? '\u2190' : '\u2192', w - 12, y, 26, 40, { color: A, align: 'right' }); y += h * 0.42; } });
}

export function makePrints(i: PrintInfo): { material: THREE.MeshBasicMaterial; dispose(): void } {
  const e = document.createElement('canvas'); e.width = W0; e.height = H0; const c = e.getContext('2d')!; draw(c, i); const t = new THREE.CanvasTexture(e); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const material = printed(t);
  return { material, dispose() { t.dispose(); material.dispose(); } };
}
