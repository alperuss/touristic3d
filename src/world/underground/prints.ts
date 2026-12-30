/** Everything printed in a hall on one canvas: station name, line diagram, way-out boards, area map and four posters of our own. */
import * as THREE from 'three';
import { rng } from '../../core/math';
import type { StyleProfile } from '../../core/style';
import type { V3 } from '../../actors/vehicles/rail/geo';
import { printMaterial } from './look';

export interface PrintInfo { name: string; lineRef: string; color: string; textColor: string; stops: string[]; style: StyleProfile }
const R = { name: [0, 0, 1024, 150], line: [0, 152, 1024, 236], outR: [0, 392, 512, 92], outL: [512, 392, 512, 92], badge: [0, 488, 176, 176], word: [180, 488, 332, 86], next: [180, 578, 332, 86], map: [516, 488, 508, 176], p0: [0, 668, 254, 356], p1: [257, 668, 254, 356], p2: [514, 668, 254, 356], p3: [771, 668, 253, 356] } as const;
export type Print = keyof typeof R;
const FONT = '"Noto Sans","Noto Sans CJK SC","Noto Sans JP","Noto Sans Arabic",system-ui,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif', INK = '#12263f', PAPER = '#fbf8f1';

/** Quads with texture coordinates; `face` = direction the picture looks at. */
export class PrintQuads {
  private p: number[] = []; private u: number[] = []; private i: number[] = [];
  add(k: Print, c: V3, w: number, h: number, face: '+x' | '-x' | '+z' | '-z') {
    const [x, y, W, H] = R[k], s = face[0] === '+' ? 1 : -1, r: V3 = face[1] === 'z' ? [s, 0, 0] : [0, 0, -s], b = this.p.length / 3, e = 1.5;
    for (const [a, v] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) { this.p.push(c[0] + r[0] * a * w, c[1] + v * h, c[2] + r[2] * a * w); this.u.push((x + e + (a + 0.5) * (W - 2 * e)) / 1024, 1 - (y + e + (0.5 - v) * (H - 2 * e)) / 1024); }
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
function wayOut(c: Ctx, x: number, y: number, s: number) {
  c.save(); c.translate(x, y); c.scale(s / 64, s / 64); c.fillStyle = PAPER; c.beginPath(); c.moveTo(4, 60); for (let k = 0; k < 5; k++) { c.lineTo(4 + k * 12, 60 - k * 9); c.lineTo(16 + k * 12, 60 - k * 9); } c.lineTo(64, 60); c.closePath(); c.fill();
  c.beginPath(); c.arc(28, 7, 5.6, 0, 7); c.fill(); c.strokeStyle = PAPER; c.lineCap = 'round'; c.lineJoin = 'round'; const L = (w: number, ...p: number[]) => { c.lineWidth = w; c.beginPath(); c.moveTo(p[0], p[1]); for (let k = 2; k < p.length; k += 2) c.lineTo(p[k], p[k + 1]); c.stroke(); }; L(7.5, 26, 18, 23, 30); L(5, 23, 31, 31, 34, 32, 42); L(5, 22, 31, 17, 40, 9, 48); L(3.6, 27, 18, 35, 24, 40, 20); L(3.6, 25, 18, 16, 24, 15, 31); c.restore();
}
function arrow(c: Ctx, x: number, y: number, s: number, d: number) { c.save(); c.translate(x, y); c.rotate(-d * Math.PI / 2); c.scale(s, s); c.strokeStyle = PAPER; c.lineWidth = 0.17; c.lineCap = 'square'; c.beginPath(); c.moveTo(-0.45, 0); c.lineTo(0.42, 0); c.moveTo(0.05, -0.4); c.lineTo(0.45, 0); c.lineTo(0.05, 0.4); c.stroke(); c.restore(); }

/** travel posters: flat shapes, no words, no real places */
function poster(c: Ctx, k: number, w: number, h: number) {
  const r = rng(k * 977 + 5), P = [['#f4c56a', '#e8804a', '#b7452f', '#5c2a35', '#f9e8c8'], ['#9fd3cf', '#3f9aa3', '#1d6278', '#12315f', '#fbf0d8'], ['#f6e3c5', '#dd6a52', '#1f7f7a', '#12315f', '#f2b84b'], ['#1b2b55', '#3c5a94', '#8a86b5', '#0e1730', '#f6d98a']][k];
  c.fillStyle = P[0]; c.fillRect(0, 0, w, h); c.fillStyle = P[4]; c.beginPath(); c.arc(w * (k % 2 ? 0.3 : 0.68), h * 0.27, w * (k === 3 ? 0.1 : 0.17), 0, 7); c.fill();
  const hill = (y: number, a: number, f: number, col: string) => { c.fillStyle = col; c.beginPath(); c.moveTo(0, h); const o = r() * 6; for (let x = 0; x <= w; x += 4) c.lineTo(x, y + Math.sin(x / w * f + o) * a + Math.sin(x / w * f * 2.3 + o * 2) * a * 0.35); c.lineTo(w, h); c.fill(); };
  if (k === 0) { hill(h * 0.55, 18, 5, P[1]); hill(h * 0.66, 16, 7, P[2]); hill(h * 0.82, 10, 4, P[3]); c.fillStyle = P[4]; for (let i = 0; i < 9; i++) { const x = w * (0.1 + i * 0.1), b = h * 0.84 - (i % 3) * 9; c.fillRect(x, b, 17, 34); c.beginPath(); c.arc(x + 8.5, b, 8.5, Math.PI, 0); c.fill(); } }
  if (k === 1) { hill(h * 0.5, 14, 4, P[1]); c.fillStyle = P[2]; c.fillRect(0, h * 0.62, w, h); c.strokeStyle = P[0]; c.lineWidth = 3; for (let i = 0; i < 7; i++) { c.beginPath(); for (let x = 0; x <= w; x += 6) c.lineTo(x, h * 0.7 + i * 15 + Math.sin(x * 0.07 + i) * 3); c.stroke(); } c.fillStyle = P[4]; c.beginPath(); c.moveTo(w * 0.52, h * 0.3); c.lineTo(w * 0.52, h * 0.66); c.lineTo(w * 0.8, h * 0.66); c.fill(); c.beginPath(); c.moveTo(w * 0.48, h * 0.36); c.lineTo(w * 0.48, h * 0.66); c.lineTo(w * 0.3, h * 0.66); c.fill(); c.fillStyle = P[3]; c.beginPath(); c.moveTo(w * 0.24, h * 0.69); c.lineTo(w * 0.84, h * 0.69); c.lineTo(w * 0.74, h * 0.76); c.lineTo(w * 0.33, h * 0.76); c.fill(); }
  if (k === 2) { c.fillStyle = P[4]; c.fillRect(0, h * 0.7, w, h); for (let i = 0; i < 5; i++) { const x = w * (0.02 + i * 0.2), H = h * [0.3, 0.42, 0.34, 0.5, 0.28][i]; c.fillStyle = [P[1], P[2], P[3], P[1], P[2]][i]; c.fillRect(x, h * 0.86 - H, w * 0.17, H); c.beginPath(); if (i % 2) { c.moveTo(x, h * 0.86 - H); c.lineTo(x + w * 0.085, h * 0.86 - H - 34); c.lineTo(x + w * 0.17, h * 0.86 - H); } else c.arc(x + w * 0.085, h * 0.86 - H, w * 0.085, Math.PI, 0); c.fill(); c.fillStyle = P[0]; for (let q = 0; q < 4; q++) for (let j = 0; j < 2; j++) c.fillRect(x + 9 + j * 17, h * 0.86 - H + 14 + q * 24, 8, 13); } c.fillStyle = P[3]; c.fillRect(0, h * 0.86, w, 5); }
  if (k === 3) { c.fillStyle = P[4]; for (let i = 0; i < 40; i++) c.fillRect(r() * w, r() * h * 0.5, 2, 2); hill(h * 0.6, 20, 6, P[1]); hill(h * 0.74, 12, 5, P[2]); c.fillStyle = P[3]; for (let i = 0; i < 12; i++) { const x = r() * w, b = h * (0.86 + r() * 0.1), t = 30 + r() * 40; c.beginPath(); c.moveTo(x - 12, b); c.lineTo(x, b - t); c.lineTo(x + 12, b); c.fill(); } c.fillRect(0, h * 0.9, w, h); }
  c.strokeStyle = PAPER; c.lineWidth = 12; c.strokeRect(6, 6, w - 12, h - 12);
}

function draw(c: Ctx, i: PrintInfo) {
  const at = (k: Print, f: (w: number, h: number) => void) => { const [x, y, w, h] = R[k]; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); f(w, h); c.restore(); }; c.direction = 'ltr'; if (i.style.lang) (c as Ctx & { lang?: string }).lang = i.style.lang;
  at('name', (w, h) => { c.fillStyle = INK; c.fillRect(0, 0, w, h); c.fillStyle = i.color; c.fillRect(0, h - 20, w, 20); const b = i.lineRef ? badge(c, i, 34, 65, 84) + 30 : 0; line(c, i.name, b ? 34 + b + (w - 68 - b) / 2 : w / 2, 65, 92, w - 72 - b, { align: 'center' }); });
  at('line', (w, h) => {
    c.fillStyle = PAPER; c.fillRect(0, 0, w, h); let s = i.stops.length ? i.stops : [i.name]; const here0 = Math.max(0, s.indexOf(i.name)), max = 22; let o = 0; if (s.length > max) { o = Math.min(Math.max(0, here0 - 11), s.length - max); s = s.slice(o, o + max); }
    const n = s.length, x0 = 78, dx = n > 1 ? (w - x0 - 128) / (n - 1) : 0, y = h - 50, here = here0 - o; c.strokeStyle = i.color; c.lineWidth = 13; c.beginPath(); c.moveTo(o ? 0 : x0, y); c.lineTo(o + n < i.stops.length ? w : x0 + dx * (n - 1), y); c.stroke();
    s.forEach((t, k) => { const x = x0 + dx * k, me = k === here; c.fillStyle = PAPER; c.strokeStyle = me ? '#d8452e' : INK; c.lineWidth = me ? 7 : 4; c.beginPath(); c.arc(x, y, me ? 13 : 8, 0, 7); c.fill(); c.stroke(); c.save(); c.translate(x + 2, y - 22); c.rotate(-0.72); const px = Math.min(25, Math.max(15, dx * 0.62)); if (me) { c.font = `800 ${px}px ${FONT}`; const W = Math.min(222, c.measureText(t).width); pill(c, -5, -px * 0.66, W + 10, px * 1.32, 5, '#d8452e'); } line(c, t, 0, 0, px, 222, { weight: me ? 800 : 600, color: me ? PAPER : INK }); c.restore(); });
    badge(c, i, 10, h - 50, 40);
  });
  at('outL', (w, h) => { c.fillStyle = INK; c.fillRect(0, 0, w, h); const b = badge(c, i, 16, h / 2, 58); line(c, i.name, 32 + b, h / 2, 40, w - 48 - b, { weight: 600 }); }); // seen by those who walk away from the stairs: an arrow would send them the wrong way
  for (const [k, d] of [['outR', 1]] as const) at(k, (w, h) => { c.fillStyle = INK; c.fillRect(0, 0, w, h); c.fillStyle = '#1f7f5c'; const x = d > 0 ? w - 176 : 0; c.fillRect(x, 0, 176, h); wayOut(c, x + (d > 0 ? 18 : 92), 14, 64); arrow(c, x + (d > 0 ? 126 : 50), h / 2, 50, d); const b = badge(c, i, d > 0 ? 16 : 194, h / 2, 58); line(c, i.style.metroWord, (d > 0 ? 16 : 194) + b + 16, h / 2, 40, 296 - b, { weight: 600 }); });
  at('badge', (w, h) => { c.fillStyle = PAPER; c.fillRect(0, 0, w, h); badge(c, i, w / 2 - 80, h / 2, 160); c.fillStyle = PAPER; c.fillRect(0, 0, 8, h); c.fillStyle = i.color; c.fillRect(0, 0, w, h); line(c, i.lineRef || i.style.metroWord.slice(0, 1), w / 2, h / 2, 120, w * 0.8, { weight: 800, align: 'center', color: i.textColor }); });
  at('word', (w, h) => { c.fillStyle = i.color; c.fillRect(0, 0, w, h); line(c, i.style.metroWord, w / 2, h / 2, 58, w - 30, { align: 'center', weight: 800, color: i.textColor }); });
  at('next', (w, h) => { c.fillStyle = '#0a0b0c'; c.fillRect(0, 0, w, h); const A = '#ffb03a', e = i.stops[i.stops.length - 1] ?? i.name; let y = h * 0.3; for (const t of [e, i.stops[0] ?? '']) { if (!t) continue; const b = line(c, i.lineRef, 12, y, 28, 60, { color: A, weight: 700 }); line(c, t, 26 + b, y, 28, w - 80 - b, { color: A, weight: 600 }); line(c, t === e ? '→' : '←', w - 12, y, 28, 40, { color: A, align: 'right' }); y += h * 0.42; } });
  at('map', (w, h) => { // plan of the area around the station: a readable pattern, not a claim about real streets
    c.fillStyle = '#efe7d6'; c.fillRect(0, 0, w, h); const r = rng(i.name.length * 131 + 7); c.save(); c.translate(w / 2, h / 2); c.rotate(-0.2); for (let x = -9; x < 9; x++) for (let y = -5; y < 5; y++) { c.fillStyle = r() < 0.13 ? '#a9c79a' : r() < 0.5 ? '#ddcfb6' : '#e4d8c2'; c.fillRect(x * 38 + 3, y * 30 + 3, 31, 23); } c.fillStyle = '#8fc3cf'; c.beginPath(); c.moveTo(-400, 70); c.bezierCurveTo(-150, 20, 40, 130, 400, 50); c.lineTo(400, 92); c.bezierCurveTo(60, 170, -140, 70, -400, 116); c.fill(); c.strokeStyle = i.color; c.lineWidth = 7; c.beginPath(); c.moveTo(-320, -40); c.lineTo(0, 0); c.lineTo(320, -30); c.stroke(); c.restore(); c.fillStyle = '#d8452e'; c.beginPath(); c.arc(w / 2, h / 2, 12, 0, 7); c.fill(); c.strokeStyle = PAPER; c.lineWidth = 4; c.stroke(); });
  (['p0', 'p1', 'p2', 'p3'] as const).forEach((k, n) => at(k, (w, h) => poster(c, n, w, h)));
}

export function makePrints(i: PrintInfo): { material: THREE.MeshBasicMaterial; dispose(): void } {
  const e = document.createElement('canvas'); e.width = e.height = 1024; const c = e.getContext('2d')!; draw(c, i); const t = new THREE.CanvasTexture(e); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const material = printMaterial(t);
  return { material, dispose() { t.dispose(); material.dispose(); } };
}
