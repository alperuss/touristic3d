import { describe, expect, it, vi } from 'vitest';
import type * as THREE from 'three';
import { Diorama } from '../src/model/diorama';

vi.stubGlobal('matchMedia', () => ({ matches: false }));
type Inside = { man: THREE.Group; tram: THREE.Object3D[]; plates: { enabled: boolean } };
/** the labels need a canvas; everything else runs without a page */
async function table() { const d = await Diorama.make({ stop: 'Stop', goal: 'There', line: 'T1' }), i = d as unknown as Inside; i.plates.enabled = false; return { d, i }; }

describe('the little scene of the start page', () => {
  it('is light and is built in short slices', async () => {
    const d = new Diorama(); let worst = 0; (d as unknown as Inside).plates.enabled = false; for (const g = d.build({ stop: 'a', goal: 'b', line: 'c' }); ;) { const t = performance.now(), e = g.next().done; worst = Math.max(worst, performance.now() - t); if (e) break; }
    expect(d.triangles).toBeGreaterThan(10000); expect(d.triangles).toBeLessThan(40000); expect(worst).toBeLessThan(400); /* a crowded test machine; about 15 ms alone */ d.dispose();
  });
  it('tells the five steps in order and begins again without a jump', async () => {
    const { d, i } = await table(), seen: number[] = []; let last = -1, x = NaN, z = NaN, was = false, tram = NaN;
    for (let k = 0; k < 1500; k++) {
      d.update(0.05, 1280, 720); if (d.step !== seen[seen.length - 1]) seen.push(d.step); expect(d.part).toBeGreaterThanOrEqual(0); expect(d.part).toBeLessThanOrEqual(1);
      if (d.time > last && was && i.man.visible) expect(Math.hypot(i.man.position.x - x, i.man.position.z - z)).toBeLessThan(0.45); // nobody runs faster than 9 m/s
      const q = i.tram[1].position.x - i.tram[1].position.z; if (d.time > last && k) expect(Math.abs(q - tram)).toBeLessThan(2.4); tram = q; last = d.time; x = i.man.position.x; z = i.man.position.z; was = i.man.visible;
    }
    expect(seen.slice(0, 7)).toEqual([0, 1, 2, 3, 4, 0, 1]); d.dispose();
  });
  it('stands still for visitors who want no motion', async () => { const { d, i } = await table(); d.still = true; d.update(0.05, 390, 844); const a = i.man.position.clone(), t = d.time; d.update(5, 390, 844); expect(d.time).toBe(t); expect(i.man.position.distanceTo(a)).toBe(0); expect(d.step).toBe(2); d.dispose(); });
});
