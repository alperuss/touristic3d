import { describe, expect, it } from 'vitest';
import { Album, fineness, settle, type Stamp } from '../src/app/sheet';

const pic = (w: number, h: number) => ({ c: { width: w, height: h }, r: 1, ax: 0, ay: 0, age: 1 }) as unknown as Stamp;

describe('the sheet that carries everything written', () => {
  it('has every pixel of the screen, up to three for one', () => { expect(fineness(1, 1280, 800)).toBe(1); expect(fineness(2.625, 412, 915)).toBe(2.625); expect(fineness(4, 360, 800)).toBe(3); expect(fineness(0.8, 1600, 900)).toBe(0.8); });
  it('never grows beyond what a phone can hold', () => { const r = fineness(3, 2000, 1600); expect(2000 * r * 1600 * r).toBeLessThanOrEqual(16e6 + 1); });
  it('lets a word rest that sways between two pixels', () => { let v = NaN; const seen = new Set<number>(); for (let i = 0; i < 40; i++) seen.add((v = settle(v, 10.5 + Math.sin(i) * 0.15))); expect(seen.size).toBe(1); });
  it('moves on by one pixel at a time and never lags by more', () => { let v = settle(NaN, 0), n = 0; for (let x = 0; x <= 20; x += 0.1) { const w = settle(v, x); expect(Math.abs(w - x)).toBeLessThan(0.75); expect(w - v).toBeLessThanOrEqual(1); if (w !== v) n++; v = w; } expect(n).toBe(20); });
});

describe('the painted words', () => {
  it('are kept, the last used ones, up to a number of pixels', () => {
    const a = new Album(1000), p = [0, 1, 2, 3].map(() => pic(30, 10)); a.put('a', p[0]); a.put('b', p[1]); a.put('c', p[2]); expect(a.get('a')).toBe(p[0]); a.put('d', p[3]); expect(a.get('b')).toBeUndefined(); expect(a.get('a')).toBe(p[0]); expect(a.pixels).toBe(900);
    a.put('a', pic(10, 10)); expect(a.pixels).toBe(700); const big = pic(200, 10); a.put('e', big); expect(a.get('e')).toBe(big); expect(a.size).toBe(1); a.clear(); expect(a.pixels).toBe(0);
  });
});
