/** Numbered pins at the places of the trip where something is to be done, each with a card beside it: name, line and, for the next one, what to do. Constant size, on top of everything, never on the line when there is room beside it. */
import * as THREE from 'three';
import { wrap } from '../app/overlay';

export interface Pin { n: number; kind: 'start' | 'board' | 'off' | 'goal'; x: number; y: number; z: number; name: string; /** what to do there */ word?: string; /** number and colour of the line */ chip?: string; color?: string; /** metres it goes up when one arrives: before that the top of a high tower would be out of the picture */ rise?: number }
export interface Free { top: number; left: number; right: number; bottom: number; boxes?: number[][] }
interface Card { sprite: THREE.Sprite; w: number; h: number }
interface Item { p: Pin; dot: THREE.Sprite; card: Card | null; big: Card | null; side: number; ox: number; oy: number; a: number; on: boolean; sx: number; sy: number; ahead: boolean; k: number; box: number[] | null }
/** pixels from the tip of the goal's marker to the middle of its disc: who arrives stands below it */
const TALL = 37;
const INK = '#0b1b4d', ROYAL = '#00218e', M = 10 /* room for the shadow */, FONT = '"T3D Text", "Noto Sans", system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans CJK SC", sans-serif';
/** the number of a line as short as the signs in the street have it: "79 (4-42)" is the 79 */
export const brief = (ref: string | undefined) => { const t = (ref ?? '').trim(); return (t.length > 6 ? t.split(/[\s(,/]/)[0] || t : t).slice(0, 12); /* London's lines have names: Northern, Piccadilly */ };
export const light = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 168; };

/** a flat picture of w x h pixels that keeps its size on the screen */
export function badge(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void, order: number, k = 2): THREE.Sprite {
  const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = Math.ceil(w * k); c.height = Math.ceil(h * k); x.scale(k, k); draw(x); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true, sizeAttenuation: false, fog: false, toneMapped: false })); s.renderOrder = order; return s;
}
export function drop(s: THREE.Sprite | null | undefined) { if (!s) return; s.removeFromParent(); s.material.map?.dispose(); s.material.dispose(); }

export class Pins {
  readonly object = new THREE.Group(); private items: Item[] = []; private v = new THREE.Vector3(); private clock = 0; /** which cards matter most */ private order: number[] = []; /** which one comes next */ private next = -1; /** what is covered by pins and cards, for names that must stay away */ readonly boxes: number[][] = [];
  constructor() { this.object.name = 'pins'; if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', () => { for (const i of this.items) this.wipe(i); }); }
  /** 0..1: how far the goal's pin is on its way to the top of the sight */ up = 0;
  private wipe(i: Item) { drop(i.card?.sprite); drop(i.big?.sprite); i.card = i.big = null; }
  clear() { for (const i of this.items) { drop(i.dot); this.wipe(i); } this.items = []; this.boxes.length = 0; this.next = -1; }
  set(list: Pin[]) {
    if (list.length === this.items.length && list.every((p, i) => { const q = this.items[i].p; return q.name === p.name && q.kind === p.kind && q.chip === p.chip && q.word === p.word && q.color === p.color; })) { list.forEach((p, i) => (this.items[i].p = p)); return; }
    this.clear(); for (const p of list) { const dot = p.kind === 'goal' ? badge(44, 64, (x) => disc(x, p), 57) : badge(44, 44, (x) => disc(x, p), 57); if (p.kind === 'goal') dot.center.set(0.5, 1 - (22 + TALL) / 64); this.object.add(dot); this.items.push({ p, dot, card: null, big: null, side: -1, ox: 0, oy: 0, a: 0, on: false, sx: 0, sy: 0, ahead: false, k: 1, box: null }); }
  }
  /** @param line points of the way on the screen, x, y, x, y ..: cards go where there are few of them. @param who the one who moves: x0, y0, x1, y1 */
  update(dt: number, cam: THREE.PerspectiveCamera, W: number, H: number, free: Free, next: number, line: number[], who: number[] | null, size = 1) {
    const k = (2 * Math.tan((cam.fov * Math.PI) / 360)) / H; this.clock -= dt;
    for (const i of this.items) { const y = i.p.y + (i.p.rise ?? 0) * this.up, q = this.v.set(i.p.x, y, i.p.z); i.dot.position.copy(q); i.ahead = q.applyMatrix4(cam.matrixWorldInverse).z < -1; q.copy(i.dot.position).project(cam); i.sx = (q.x * 0.5 + 0.5) * W; i.sy = (0.5 - q.y * 0.5) * H - lift(i, size); if (i.on && i.box && (i.sx + i.box[0] < free.left || i.sx + i.box[2] > W - free.right || i.sy + i.box[1] < free.top || i.sy + i.box[3] > H - free.bottom)) this.clock = -1; /* it has just run into the edge */ }
    if (this.clock <= 0 || next !== this.next) { this.clock = 0.25; this.next = next; this.arrange(W, H, free, next, line, who, size); } this.boxes.length = 0;
    let left = 2; for (const n of this.order) { const i = this.items[n], want = n === next ? 'big' : 'card'; if (i?.on && !i[want] && left-- > 0) { i[want] = paint(i.p, n === next, size); this.object.add(i[want]!.sprite); } }
    this.items.forEach((i, n) => {
      const hot = n === next, want = hot ? 'big' : 'card'; i.k += ((hot ? 1.22 : 1) - i.k) * Math.min(1, dt * 7); const r = 44 * k * i.k * size, dim = n < next && i.p.kind !== 'goal' ? 0.72 : 1;
      i.dot.visible = i.ahead; i.dot.scale.set(r, i.p.kind === 'goal' ? (r * 64) / 44 : r, 1); i.dot.material.opacity = dim * Math.min(1, Math.max(0, (i.sy - free.top + 4) / 16)); /* gone before the head of the page cuts it in two */ if (i.ahead) this.boxes.push([i.sx - 15, i.sy - 15, i.sx + 15, i.sy + 15]);
      const c = i[want] ?? (hot ? i.card : i.big), other = c === i.card ? i.big : i.card; if (other) other.sprite.visible = false; if (!c) return; i.a += ((i.on && i.ahead ? 1 : 0) - i.a) * Math.min(1, dt * 9); const s = c.sprite, [ox, oy] = this.offset(i.side, c, size), u = i.a < 0.05 ? 1 : Math.min(1, dt * 9); i.ox += (ox - i.ox) * u; i.oy += (oy - i.oy) * u;
      s.visible = i.a > 0.02; s.material.opacity = i.a * (dim < 1 ? 0.85 : 1); s.position.copy(i.dot.position); s.center.set(0.5 - i.ox / (c.w + 2 * M), 0.5 + (i.oy - lift(i, size)) / (c.h + 2 * M)); s.scale.set((c.w + 2 * M) * k, (c.h + 2 * M) * k, 1); if (i.on) this.boxes.push([i.sx + i.ox - c.w / 2 - 3, i.sy + i.oy - c.h / 2 - 3, i.sx + i.ox + c.w / 2 + 3, i.sy + i.oy + c.h / 2 + 3]);
    });
  }
  /** middle of the card from the pin: right, left, below, above */
  private offset(side: number, c: { w: number; h: number }, size: number): [number, number] { const g = 21 * size; return side === 1 ? [-g - c.w / 2, 0] : side === 2 ? [0, g + c.h / 2] : side === 3 ? [0, -g - c.h / 2] : [g + c.w / 2, 0]; }
  private arrange(W: number, H: number, free: Free, next: number, line: number[], who: number[] | null, size: number) {
    const x0 = free.left + 4, x1 = W - free.right - 4, y0 = free.top + 4, y1 = H - free.bottom - 4, taken: number[][] = [...(free.boxes ?? [])], hit = (a: number[], b: number[]) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1], dots = this.items.map((i) => [i.sx - 14, i.sy - 14, i.sx + 14, i.sy + 14]);
    const order = this.order = this.items.map((_, n) => n).sort((a, b) => rank(this.items[b], b, next) - rank(this.items[a], a, next));
    for (const n of order) {
      const i = this.items[n]; i.on = false; if (!i.ahead || i.sx < x0 - 6 || i.sx > x1 + 6 || i.sy < y0 - 6 || i.sy > y1 + 6) continue; const hot = n === next, c = (hot ? i.big : i.card) ?? measure(i.p, hot, size); let best = 60, pick = -1;
      for (let s = 0; s < 4; s++) { const [ox, oy] = this.offset(s, c, size), b = [i.sx + ox - c.w / 2 - 3, i.sy + oy - c.h / 2 - 2, i.sx + ox + c.w / 2 + 3, i.sy + oy + c.h / 2 + 2]; if (b[0] < x0 || b[2] > x1 || b[1] < y0 || b[3] > y1 || taken.some((q) => hit(q, b))) continue; let cost = [0, 0.6, 1.2, 1.6][s] - (s === i.side ? 5 : 0) + (s === 2 && i.p.kind === 'goal' ? 6 : 0) /* the sight stands there */; for (let q = 0; q < line.length; q += 2) if (line[q] > b[0] && line[q] < b[2] && line[q + 1] > b[1] && line[q + 1] < b[3]) cost = Math.min(cost + 2, 40); dots.forEach((q, m) => { if (m !== n && hit(q, b)) cost += 40; }); if (who && hit(who, b)) cost += 56; /* nobody hides who walks there: rather no card for a moment */ if (cost < best) { best = cost; pick = s; } }
      if (pick < 0) continue; i.side = pick; i.on = true; const [ox, oy] = this.offset(pick, c, size); i.box = [ox - c.w / 2, oy - c.h / 2, ox + c.w / 2, oy + c.h / 2]; taken.push([i.sx + ox - c.w / 2 - 3, i.sy + oy - c.h / 2 - 2, i.sx + ox + c.w / 2 + 3, i.sy + oy + c.h / 2 + 2]);
    }
  }
  /** the pin under a point of the screen, as its place in the list */
  hit(x: number, y: number): number { for (let n = this.items.length - 1; n >= 0; n--) { const i = this.items[n]; if (!i.ahead) continue; if (Math.hypot(x - i.sx, y - i.sy) < 20) return n; const c = (n === this.next ? i.big : i.card); if (i.on && c && Math.abs(x - i.sx - i.ox) < c.w / 2 + 3 && Math.abs(y - i.sy - i.oy) < c.h / 2 + 3) return n; } return -1; }
}
const lift = (i: Item, size: number) => (i.p.kind === 'goal' ? TALL * i.k * size : 0);
const rank = (i: Item, n: number, next: number) => (n === next ? 100 : i.p.kind === 'goal' ? 90 : n > next ? 60 - (n - next) : 20 + (n - next));

/** the pin itself: a dark disc with its number; the start is an orange ring, the goal a little larger */
function disc(x: CanvasRenderingContext2D, p: Pin) {
  const R = p.kind === 'goal' ? 14.5 : p.kind === 'start' ? 9 : 12.5; x.translate(22, 22); x.shadowColor = 'rgba(11,27,77,.35)'; x.shadowBlur = 8; x.shadowOffsetY = 3; x.fillStyle = '#fff'; if (p.kind === 'goal') { x.beginPath(); x.moveTo(-10, 13); x.lineTo(0, TALL); x.lineTo(10, 13); x.fill(); } x.beginPath(); x.arc(0, 0, R + 2.6, 0, 7); x.fill(); x.shadowColor = 'transparent'; x.fillStyle = p.kind === 'start' ? '#f37a2c' : p.kind === 'goal' ? ROYAL : INK; x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill(); if (p.kind === 'goal') { x.beginPath(); x.moveTo(-7.5, 12); x.lineTo(0, TALL - 6); x.lineTo(7.5, 12); x.fill(); }
  if (p.kind === 'start') { x.fillStyle = '#fff'; x.beginPath(); x.arc(0, 0, 3.4, 0, 7); x.fill(); } else { x.fillStyle = '#fff'; x.font = `700 ${p.kind === 'goal' ? 17 : 15}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(p.n), 0, 1); }
}
let pen: CanvasRenderingContext2D | null = null;
function layout(p: Pin, hot: boolean, size: number) {
  pen ??= document.createElement('canvas').getContext('2d')!; const fs = (hot ? 15.5 : 13) * size, sub = hot && p.word ? p.word : '', lines = wrap(p.name || '•', 22), f = `650 ${fs}px ${FONT}`, f2 = `700 ${fs * 0.84}px ${FONT}`, ref = brief(p.chip); pen.font = f; const tw = Math.max(...lines.map((l) => pen!.measureText(l).width)); pen.font = f2; const cw = ref ? Math.max(fs * 1.4, pen.measureText(ref).width + 10 * size) : 0, sw = sub ? pen.measureText(sub).width : 0, pad = 9 * size, step = fs * 1.22, w = Math.ceil(Math.max(tw + (cw ? cw + 6 * size : 0), sw) + pad * 2), h = Math.ceil(step * lines.length + (sub ? fs * 1.08 : 0) + 9 * size);
  return { fs, sub, lines, f, f2, ref, cw, pad, step, w, h };
}
const measure = (p: Pin, hot: boolean, size: number) => { const { w, h } = layout(p, hot, size); return { w, h }; };
function paint(p: Pin, hot: boolean, size: number): Card {
  const l = layout(p, hot, size), dark = p.kind === 'goal' || hot, back = p.kind === 'goal' ? ROYAL : INK;
  return { w: l.w, h: l.h, sprite: badge(l.w + 2 * M, l.h + 2 * M, (x) => {
    x.translate(M, M); x.shadowColor = 'rgba(11,27,77,.28)'; x.shadowBlur = 14; x.shadowOffsetY = 4; x.fillStyle = dark ? back : '#fff'; x.beginPath(); x.roundRect(0, 0, l.w, l.h, 8 * size); x.fill(); x.shadowColor = 'transparent'; x.textBaseline = 'middle'; let y = 4.5 * size + l.step / 2;
    if (l.sub) { x.font = l.f2; x.fillStyle = '#7fe6ea'; x.fillText(l.sub, l.pad, y); y += l.fs * 1.08; } const lead = l.cw ? l.cw + 6 * size : 0;
    if (l.ref) { const q = p.color ?? '#1746cc', r = l.fs * 0.68; x.fillStyle = q; x.beginPath(); x.roundRect(l.pad - 2, y - r, l.cw, r * 2, 5 * size); x.fill(); if (dark) { x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = 1.2; x.stroke(); } x.font = l.f2; x.fillStyle = light(q) ? INK : '#fff'; x.textAlign = 'center'; x.fillText(l.ref, l.pad - 2 + l.cw / 2, y + 0.5); x.textAlign = 'left'; }
    x.font = l.f; x.fillStyle = dark ? '#fff' : INK; l.lines.forEach((t, k) => x.fillText(t, l.pad + lead, y + k * l.step + 0.5));
  }, 60) };
}
