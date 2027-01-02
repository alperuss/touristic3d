/**
 * What is written on the picture: names of streets, cards, pins, the badge of the one who moves. It lies on a sheet of its own over the 3D canvas,
 * a flat one that always has every pixel of the screen, however coarse the 3D picture has become on a slow device.
 *
 * Every word and card is painted once, as a small picture (`Stamp`). For each 3D picture the stamps are laid down again where they belong now;
 * when none has moved, nothing is done at all.
 */

/** a painted word, card or pin */
export interface Stamp { c: HTMLCanvasElement; /** pixels of it per CSS pixel */ r: number; /** the point of it that is put down, in its own pixels */ ax: number; ay: number; /** `Sheet.age` when it was painted */ age: number }
interface Laid { s: Stamp; /** device pixels */ x: number; y: number; a: number; turn: number; k: number; /** what it covers: x, y, w, h */ box: [number, number, number, number] }

/** finest sheet: beyond that nobody sees a difference, but every picture costs */
const FINEST = 3, /** pixels a canvas may have; iOS leaves larger ones empty */ LARGEST = 16e6;
/** device pixels of the sheet per CSS pixel */
export const fineness = (dpr: number, w: number, h: number): number => Math.min(dpr || 1, FINEST, Math.sqrt(LARGEST / Math.max(1, w * h)));
/** Whole pixels for what has straight letters. What hardly moves stays where it is: between two pixels it would hop to and fro. */
export const settle = (was: number, v: number): number => (Math.abs(v - was) < 0.7 ? was : Math.round(v));

export class Sheet {
  readonly canvas = document.createElement('canvas'); ratio = 1; /** goes up when everything has to be painted again: another screen, the typeface has arrived, a lost picture */ age = 1; private pen: CanvasRenderingContext2D | null; private now: Laid[] = []; private was: Laid[] = []; private n = 0; private m = 0; private open = false; private w = 0; private h = 0;
  /** for tests: pictures laid down in the last frame, frames that had to be drawn, frames in which nothing had moved */ readonly count = { laid: 0, drawn: 0, still: 0 };
  /** lies exactly over `view` and below what follows it in the page */
  constructor(view: HTMLCanvasElement) {
    const c = this.canvas; c.setAttribute('aria-hidden', 'true'); c.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none'; this.pen = c.getContext('2d'); view.after(c);
    document.fonts?.addEventListener?.('loadingdone', () => this.renew()); c.addEventListener('contextrestored', () => this.renew()); document.addEventListener('visibilitychange', () => { if (!document.hidden) this.lost = true; /* some phones take the memory of pages in the background */ });
  }
  private lost = false;
  /** paint everything again */
  renew() { this.age++; this.lost = true; }
  old(s: Stamp | null | undefined): boolean { return !s || s.age !== this.age; }
  resize(w: number, h: number, dpr: number) {
    const r = fineness(dpr, w, h), cw = Math.round(w * r), ch = Math.round(h * r), c = this.canvas; if (cw === c.width && ch === c.height && r === this.ratio) return; const k = r / this.ratio, dx = ((w - this.w) / 2) * r, dy = ((h - this.h) / 2) * r;
    if (r !== this.ratio) this.age++; this.ratio = r; this.w = w; this.h = h; this.lost = true; c.width = cw; c.height = ch; c.style.width = `${cw / r}px`; c.style.height = `${ch / r}px`; // one pixel of it is one of the screen, also at 1.25
    for (let i = 0; i < this.m; i++) { const l = this.was[i]; l.x = l.x * k + dx; l.y = l.y * k + dy; this.lay(l); } // a new size empties a canvas: until the next picture everything stays about where it was
  }
  /** A picture that is painted once. w, h: its size, ax, ay: the point that is put down later, all in CSS pixels. `over`: finer than the screen, for what is turned or bent. */
  stamp(w: number, h: number, ax: number, ay: number, draw: (x: CanvasRenderingContext2D, /** pixels per CSS pixel: shadows do not follow the scale */ r: number) => void, over = 1): Stamp {
    const r = this.ratio * over, c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w * r)); c.height = Math.max(1, Math.ceil(h * r)); const x = c.getContext('2d'); if (x) { x.scale(r, r); draw(x, r); } return { c, r, ax: Math.round(ax * r), ay: Math.round(ay * r), age: this.age };
  }
  /** a new picture begins */
  begin() { this.n = 0; this.open = true; }
  /** x, y: where its point goes, CSS pixels; `turn` clockwise, rad */
  put(s: Stamp, x: number, y: number, alpha = 1, turn = 0, scale = 1) {
    const a = Math.round(alpha * 100) / 100; if (a <= 0.01 || scale < 0.02 || !this.open) return; const r = this.ratio; let l = this.now[this.n]; if (!l) this.now.push((l = { s, x: 0, y: 0, a: 0, turn: 0, k: 1, box: [0, 0, 0, 0] })); let k = (scale * r) / s.r; if (Math.abs(k - 1) < 1e-3) k = 1; const whole = !turn && k === 1, f = whole ? 1 : 8;
    l.s = s; l.x = Math.round(x * r * f) / f; l.y = Math.round(y * r * f) / f; l.a = Math.min(1, a); l.turn = Math.round(turn * 2048) / 2048; l.k = k; const { width: w, height: h } = s.c, b = l.box; if (whole) { b[0] = l.x - s.ax; b[1] = l.y - s.ay; b[2] = w; b[3] = h; }
    else { const c = Math.cos(l.turn) * k, n = Math.sin(l.turn) * k; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const u of [-s.ax, w - s.ax]) for (const v of [-s.ay, h - s.ay]) { const px = u * c - v * n, py = u * n + v * c; x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py); } b[0] = Math.floor(l.x + x0) - 1; b[1] = Math.floor(l.y + y0) - 1; b[2] = Math.ceil(x1 - x0) + 3; b[3] = Math.ceil(y1 - y0) + 3; }
    if (b[0] < this.canvas.width && b[1] < this.canvas.height && b[0] + b[2] > 0 && b[1] + b[3] > 0) this.n++;
  }
  /** the picture is complete: draws it, if it is another one than the last */
  flush() {
    if (!this.open) return; this.open = false; const { now, was, n, m, pen } = this; if (!pen) return; let same = n === m && !this.lost; for (let i = 0; same && i < n; i++) { const a = now[i], b = was[i]; same = a.s === b.s && a.x === b.x && a.y === b.y && a.a === b.a && a.turn === b.turn && a.k === b.k; } if (same) { this.count.still++; return; }
    pen.setTransform(1, 0, 0, 1, 0, 0); if (this.lost) pen.clearRect(0, 0, this.canvas.width, this.canvas.height); else for (let i = 0; i < m; i++) { const b = was[i].box; pen.clearRect(b[0], b[1], b[2], b[3]); } this.lost = false; for (let i = 0; i < n; i++) this.lay(now[i]); this.now = was; this.was = now; this.m = n; this.count.laid = n; this.count.drawn++;
  }
  private lay(l: Laid) {
    const p = this.pen; if (!p) return; p.globalAlpha = l.a; if (!l.turn && l.k === 1) { p.setTransform(1, 0, 0, 1, 0, 0); p.drawImage(l.s.c, Math.round(l.x) - l.s.ax, Math.round(l.y) - l.s.ay); return; }
    p.imageSmoothingQuality = 'low'; /* stamps are at most twice as fine as the sheet: then this is an exact mean, better ones blur */ const c = Math.cos(l.turn) * l.k, n = Math.sin(l.turn) * l.k; p.setTransform(c, n, -n, c, l.x, l.y); p.drawImage(l.s.c, -l.s.ax, -l.s.ay);
  }
  /** nothing is written: another city, or no picture to write on */
  clear() { this.n = this.m = 0; this.open = false; this.pen?.setTransform(1, 0, 0, 1, 0, 0); this.pen?.clearRect(0, 0, this.canvas.width, this.canvas.height); }
}

/** The painted pictures that are used again and again, the last used ones only. `most`: pixels of all of them */
export class Album {
  private all = new Map<string, Stamp>(); private sum = 0;
  constructor(readonly most: number) {}
  get(key: string): Stamp | undefined { const s = this.all.get(key); if (s) { this.all.delete(key); this.all.set(key, s); } return s; }
  put(key: string, s: Stamp): Stamp { this.drop(key); this.all.set(key, s); this.sum += s.c.width * s.c.height; for (const k of this.all.keys()) { if (this.sum <= this.most || k === key) break; this.drop(k); } return s; }
  private drop(key: string) { const s = this.all.get(key); if (!s) return; this.all.delete(key); this.sum -= s.c.width * s.c.height; }
  clear() { this.all.clear(); this.sum = 0; }
  get size() { return this.all.size; } get pixels() { return this.sum; }
}
