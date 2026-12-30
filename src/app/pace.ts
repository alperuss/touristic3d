/**
 * Automatic picture quality from the time between pictures alone: no DOM, no renderer, so that it can be tested with made-up times.
 * Slow: first fewer pixels, then a lower level. Quick for a while: the pixels come back first, then a higher level is tried.
 */
import type { Quality } from '../contracts';
import type { Device } from './device';

export const ORDER: Quality[] = ['low', 'medium', 'high', 'ultra'];
/** The levels look the same; they differ in how far the city reaches, in pixels, in shadows and in the number of people. Phones start low, everybody else in the middle: it runs everywhere, and a big machine climbs by itself. */
export function guess(d: Device): Quality { return d.phone || d.lean || d.shaky ? 'low' : 'medium'; }
/** the level that is never left upwards by itself: quick pictures say nothing about the memory a phone has left */
export const ceiling = (d: Device): Quality => (d.phone || d.lean || d.shaky ? 'low' : d.touch || d.cores < 8 ? 'medium' : 'high');

/**
 * Two things keep it from swinging: a step up that had to be taken back doubles the wait before the next one, and a display that simply
 * runs at 30 pictures a second (battery saver) is noticed because fewer pixels change nothing.
 */
export class Pacer {
  scale = 1; private slow = 0; private fast = 0; private quiet = 0; private mean = 1 / 60; private before = 0; private useless = 0; private patience = 12; private raised = -1e9; private lifted = false;
  constructor(public level: Quality, readonly top: Quality = 'high') {}
  /** loading, a new city or a tab that comes back say nothing about the speed of the device */
  calm(now: number, s = 4) { this.quiet = Math.max(this.quiet, now + s); this.slow = this.fast = 0; }
  reset(level: Quality) { this.level = level; this.scale = 1; this.before = this.useless = 0; }
  /** @param dt seconds since the last picture, @param now seconds. @returns what changed */
  step(dt: number, now: number): 'level' | 'scale' | null {
    if (now < this.quiet) return null; const d = Math.min(dt, 0.12), k = ORDER.indexOf(this.level); this.mean += (d - this.mean) * Math.min(1, d / 0.8); const limit = this.useless > 1 ? 1 / 22 : 1 / 34;
    if (d > limit) { this.slow += Math.min(d, 0.06) /* one long frame is an event, not a slow device */; this.fast = 0; } else if (d < 1 / 50) { this.fast += d; this.slow = Math.max(0, this.slow - d * 2); } else { this.slow = Math.max(0, this.slow - d); this.fast = 0; }
    if (this.slow > 1.6) {
      if (this.before) { if (this.mean > this.before * 0.93) this.useless++; else this.useless = 0; } this.before = this.mean; const early = now - this.raised < 40; if (early) { this.patience = Math.min(600, this.patience * 2); this.raised = -1e9; } let r: 'level' | 'scale' | null = 'scale';
      if (early && this.lifted && k > 0) { this.level = ORDER[k - 1]; this.scale = 1; this.before = this.useless = 0; this.lifted = false; r = 'level'; } // the higher level was a mistake: straight back
      else if (this.useless > 1 && this.mean < 1 / 26) { this.scale = 1; this.before = 0; }
      else if (this.scale > 0.66 && this.useless < 2) this.scale *= 0.85;
      else if (k > 0) { this.level = ORDER[k - 1]; this.scale = 0.9; this.useless = this.before = 0; r = 'level'; }
      else if (this.scale > 0.5) this.scale *= 0.85; else r = null;
      this.calm(now, r === 'level' ? 6 : 2.5); return r;
    }
    if (this.fast > this.patience) {
      this.fast = 0; if (this.scale < 1) { this.scale = this.scale > 0.89 ? 1 : this.scale * 1.12; this.raised = now; this.lifted = false; this.before = this.useless = 0; this.calm(now, 1); return 'scale'; }
      if (k < ORDER.indexOf(this.top)) { this.level = ORDER[k + 1]; this.raised = now + 8 /* building the finer city takes a while */; this.lifted = true; this.before = this.useless = 0; this.calm(now, 8); return 'level'; }
    }
    return null;
  }
}
/** device pixels per CSS pixel: never more than `cap`, and never more pixels than the level can fill (each takes some 40 bytes of graphics memory); a phone is sharp with 1.5 */
export function pixelRatio(q: Quality, dpr: number, w: number, h: number, shaky = 0): number { if (shaky) return Math.min(dpr || 1, shaky > 1 ? 0.8 : 1); const [cap, mp] = PIXELS[q]; return Math.min(dpr || 1, cap, Math.max(1, Math.sqrt((mp * 1e6) / Math.max(1, w * h)))); }
const PIXELS: Record<Quality, [cap: number, megapixels: number]> = { low: [1.5, 1.2], medium: [1.5, 2.3], high: [2, 4.5], ultra: [2, 6] };
