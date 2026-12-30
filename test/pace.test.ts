import { describe, expect, it } from 'vitest';
import { judge } from '../src/app/device';
import { ceiling, Guard, guess, LIMIT, Pacer, pixelRatio } from '../src/app/pace';
import { coarse, pieces, weld } from '../src/world/coarse';

/** plays `s` seconds; `ms` = time of one picture for the state the pacer is in */
function play(p: Pacer, s: number, ms: (p: Pacer) => number, from = 0) { const log: string[] = []; let t = from; while (t < from + s) { const d = ms(p) / 1000; t += d; const c = p.step(d, t); if (c) log.push(`${p.level} ${p.scale.toFixed(2)}`); } return { log, t }; }

describe('picture quality by itself', () => {
  it('starts low on a phone, in the middle everywhere else', () => {
    expect(guess(judge(true, 390, 6))).toBe('low'); expect(guess(judge(true, 412, 8, 8))).toBe('low'); expect(guess(judge(true, 1024, 8, 8))).toBe('medium'); expect(guess(judge(false, 900, 8, 8))).toBe('medium'); expect(guess(judge(false, 1440, 16, 8))).toBe('medium'); expect(guess(judge(false, 768, 2, 2))).toBe('low');
    expect(ceiling(judge(true, 390, 6))).toBe('low'); expect(ceiling(judge(false, 900, 4, 8))).toBe('medium'); expect(ceiling(judge(false, 900, 8, 8))).toBe('high');
  });
  it('a card that gave up once gets the lightest level and stays there', () => { const d = { ...judge(false, 1440, 16, 32), shaky: 1 }; expect(guess(d)).toBe('low'); expect(ceiling(d)).toBe('low'); expect(pixelRatio('high', 2, 1440, 800, 1)).toBe(1); expect(pixelRatio('high', 2, 1440, 800, 2)).toBeLessThan(1); });
  it('gives a phone sharp letters but never more pixels than it can fill', () => {
    expect(pixelRatio('low', 3, 390, 844)).toBe(1.5); expect(pixelRatio('medium', 3, 390, 844)).toBe(1.5); expect(pixelRatio('low', 1, 1920, 950)).toBe(1); expect(pixelRatio('low', 2, 1440, 800)).toBeLessThan(1.1); expect(pixelRatio('medium', 2, 1440, 800)).toBeLessThanOrEqual(1.5); expect(pixelRatio('high', 2, 1440, 800)).toBeGreaterThan(1.9);
  });
  it('climbs step by step on a quick device and stops at the ceiling', () => { const p = new Pacer('low', 'high'), { log } = play(p, 120, () => 16.7); expect(log).toEqual(['medium 1.00', 'high 1.00']); });
  it('a phone stops at medium', () => { const p = new Pacer('low', 'medium'); play(p, 300, () => 16.7); expect(p.level).toBe('medium'); });
  it('goes down when pictures take 45 ms: pixels first, then the level, until it runs', () => {
    const cost = { low: 14, medium: 45, high: 80, ultra: 120 }, p = new Pacer('high', 'high'), { log } = play(p, 90, (q) => Math.max(16.7, cost[q.level] * (0.3 + 0.7 * q.scale * q.scale))); expect(p.level === 'medium' || p.level === 'low').toBe(true); expect(log[0]).toBe('high 0.85'); expect(log.length).toBeLessThan(12);
  });
  it('a level that proves too much is taken back at once and tried ever more rarely', () => {
    const p = new Pacer('low', 'medium'), { log } = play(p, 1200, (q) => (q.level === 'medium' ? 40 : 16.7)), ups = log.filter((l) => l.startsWith('medium 1.00')).length; expect(p.level).toBe('low'); expect(ups).toBeGreaterThan(1); expect(ups).toBeLessThan(8); expect(log[1]).toBe('low 1.00');
  });
  it('leaves a display that runs at 30 pictures a second alone', () => { const p = new Pacer('medium', 'high'), a = play(p, 60, () => 33.4); expect(p.level).toBe('medium'); const b = play(p, 200, () => 33.4, a.t); expect(p.level).toBe('medium'); expect(p.scale).toBe(1); expect(b.log.length).toBeLessThan(4); });
  it('single long pictures change nothing', () => { let i = 0; const p = new Pacer('medium', 'medium'), { log } = play(p, 120, () => (++i % 60 ? 18.5 : 300)); expect(log).toEqual([]); });
  it('says nothing while the city loads', () => { const p = new Pacer('medium'); p.calm(0, 20); expect(play(p, 19, () => 200).log).toEqual([]); });
});

describe('no picture above its budget', () => {
  /** plays `s` seconds of a view that costs `full` triangles with everything, 40 % of them whatever is left out; shadows in every other picture */
  const view = (g: Guard, s: number, full: number, from = 0) => { let t = from, worst = 0, last = 0, steps = 0, i = 0; while (t < from + s) { t += 1 / 60; const n = full * (0.4 + 0.6 * g.reach ** 2) * (i++ % 2 ? 1 : 0.7); if (g.step(n, 90, t, 1 / 60, LIMIT.medium)) steps++; if (t > from + 6) worst = Math.max(worst, n); last = n; } void last; return { t, worst, steps }; };
  it('a light view stays as it is', () => { const g = new Guard(); expect(view(g, 60, 560e3).steps).toBe(0); expect(g.reach).toBe(1); });
  it('a heavy one fits within seconds, and stays there without swinging', () => { const g = new Guard(), a = view(g, 60, 1.1e6); expect(a.worst).toBeLessThan(LIMIT.medium[0] * 1.2); expect(g.reach).toBeLessThan(0.9); const b = view(g, 600, 1.1e6, a.t); expect(b.steps).toBeLessThan(30); });
  it('comes back when the view gets lighter, and stops at a floor when nothing helps', () => { const g = new Guard(), a = view(g, 20, 3e6); expect(g.reach).toBe(Guard.LEAST); view(g, 120, 300e3, a.t); expect(g.reach).toBe(1); });
  it('counts draw calls as well', () => { const g = new Guard(); for (let t = 0; t < 1; t += 0.02) g.step(1e5, 300, t, 0.02, LIMIT.medium); expect(g.reach).toBeLessThan(1); });
});

describe('coarse twins', () => {
  const box = (w: number, h: number, x = 0) => { const p: number[] = [], i: number[] = [], C = [[0, 0], [w, 0], [w, w], [0, w]]; for (let k = 0; k < 4; k++) { const [a, b] = C[k], [c, d] = C[(k + 1) % 4], v = p.length / 3; p.push(x + a, 0, b, x + c, 0, d, x + c, h, d, x + a, h, b); i.push(v, v + 1, v + 2, v, v + 2, v + 3); } return { p, i }; };
  it('a thin post vanishes, a house stays', () => {
    const a = box(0.05, 1), b = box(9, 12, 20), position = [...a.p, ...b.p], index = [...a.i, ...b.i.map((v) => v + a.p.length / 3)], tag = (v: number) => Math.floor(v / 4); expect(coarse({ position, index, tag }, 0.5).length).toBe(b.i.length); expect([...coarse({ position, index, tag }, 0.02)]).toEqual(index);
    const P = pieces({ position, index, tag }, 10, 1, [0.5]); expect(P.length).toBe(2); expect(P.reduce((n, q) => n + q.cuts[1], 0)).toBe(index.length); expect(P.find((q) => q.box[0] < 1)!.cuts).toEqual([0, a.i.length, a.i.length]);
  });
  it('equal corners become one', () => { const position = [0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 1], r = weld(6, [0, 1, 2, 3, 4, 5], 3, (v, o) => { for (let k = 0; k < 3; k++) o[k] = position[v * 3 + k]; }); expect([...r.from]).toEqual([0, 1, 2, 5]); expect([...r.index]).toEqual([0, 1, 2, 0, 2, 3]); });
});
