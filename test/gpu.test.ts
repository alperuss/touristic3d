import { beforeEach, describe, expect, it } from 'vitest';
import { noteLost, noteWorks, recall, strikes, verdict } from '../src/app/gpu';

const drawer = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
describe('what the page knows about the graphics card', () => {
  let s = drawer(); beforeEach(() => { s = drawer(); s.setItem('t3d.gpu', '{"ok":false,"lost":[]}'); });
  it('a browser that never drew has no 3D', () => { expect(verdict(recall(s))).toBe('webgl'); expect(strikes(recall(s))).toBe(0); });
  it('one that drew before is only resting', () => { noteWorks(s); expect(verdict(recall(s))).toBe('gpu'); expect(strikes(recall(s))).toBe(0); });
  it('gets less to do after each loss, and is forgiven after half an hour', () => { const t = 1e12; noteLost(s, t); expect(strikes(recall(s, t + 1000))).toBe(1); noteLost(s, t + 2000); noteLost(s, t + 3000); expect(strikes(recall(s, t + 4000))).toBe(2); expect(strikes(recall(s, t + 31 * 60e3))).toBe(0); expect(verdict(recall(s, t + 31 * 60e3))).toBe('gpu'); });
  it("believes the browser's own words", () => { expect(verdict({ ok: false, lost: [] }, 'Web page caused context loss and was blocked')).toBe('gpu'); expect(verdict({ ok: false, lost: [] }, 'Could not create a WebGL context, GL_VENDOR = Disabled')).toBe('webgl'); });
  it('survives rubbish in the drawer', () => { s.setItem('t3d.gpu', '{"lost":["x",1e99]}'); expect(recall(s).lost).toEqual([]); s.setItem('t3d.gpu', 'nonsense'); expect(() => recall(s)).not.toThrow(); });
});
