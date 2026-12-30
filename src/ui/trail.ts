/**
 * The browser's back button walks through the screens: one history entry per level, and the address always names the city and,
 * with two sights chosen, the trip, so that it can be shared. history.go() answers later, so a wish waits until the last step is done.
 */
import type { LonLat } from './api';

/** #41.0082,28.9767 or #41.0082,28.9767/Q80541/Q91274 (start and destination by place id) */
export interface Link extends LonLat { trip?: [string, string]; /** found by the visitor's own position: a shared address names the neighbourhood, not the front door */ own?: boolean }
export function parseLink(hash: string): Link | null {
  const m = /^#(-?\d+(?:\.\d+)?)(?:,|%2c)(-?\d+(?:\.\d+)?)(?:\/([\w-]+)\/([\w-]+))?/i.exec(hash); if (!m) return null; /* messengers write %2C for the comma and take a full stop after the link along */ const lat = Number(m[1]), lon = Number(m[2]);
  return Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? { lat, lon, trip: m[3] ? [m[3], m[4]] : undefined } : null;
}
export const linkHash = (l: Link) => `#${l.lat.toFixed(l.own ? 2 : 4)},${l.lon.toFixed(l.own ? 2 : 4)}${l.trip ? `/${l.trip.join('/')}` : ''}`;

export class Trail {
  private readonly stack = [0]; private want = 0; private busy = 0; private url = '';
  constructor(private readonly on: { /** back or forward to that level */ move(level: number): void; /** somebody changed the address by hand */ link(l: Link): void }, signal: AbortSignal) {
    window.addEventListener('popstate', (e) => {
      if (this.busy) { clearTimeout(this.busy); this.busy = 0; this.sync(); return; } const level = (e.state as { t3?: number } | null)?.t3;
      if (level === undefined) { const l = parseLink(location.hash); this.stack.length = 1; this.want = 0; if (l) this.on.link(l); return; }
      while (this.stack.length > 1 && this.stack[this.stack.length - 1] > level) this.stack.pop(); if (this.stack[this.stack.length - 1] < level) this.stack.push(level); this.want = level; this.on.move(level);
    }, { signal });
  }
  /** the app is now `level` steps deep and this is its address ('' = bare) */
  go(level: number, hash: string) { this.want = level; this.url = hash; this.sync(); }
  private sync() {
    if (window.parent !== window) return; /* inside another page its own address and back button come first */ if (this.busy) return; const s = this.stack, top = () => s[s.length - 1]; let n = 0; while (s.length > 1 && top() > this.want) { s.pop(); n++; }
    try {
      if (n) { this.busy = window.setTimeout(() => { this.busy = 0; this.sync(); }, 700); history.go(-n); return; } const at = location.pathname + location.search + this.url, state = { t3: this.want };
      if (top() < this.want) { if (!s.includes(this.want)) s.push(this.want); history.pushState(state, '', at); } else history.replaceState(state, '', at);
    } catch { /* a sandboxed frame has no history: the buttons of the app still work */ }
  }
}
