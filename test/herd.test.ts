import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { CELL_Z, type CellData } from '../src/contracts';
import { tileKey } from '../src/geo/frame';
import { flatFrom, Herd } from '../src/world/herd';

/** a cell with two boxes, the first one big, as whole numbers like the houses or in metres like the ground */
function make(x: number, y: number, whole: boolean) {
  const cell = { key: tileKey(CELL_Z, 32000 + x, 21000 + y), cx: x * 400, cz: y * 400 } as CellData, g = new THREE.BufferGeometry(), a = new THREE.BoxGeometry(20, 20, 20), p = a.attributes.position.array, n = p.length / 3, pos = new Float32Array(n * 2 * 3), idx = [...a.index!.array, ...[...a.index!.array].map((v) => v + n)]; for (let i = 0; i < n * 3; i++) { pos[i] = p[i]; pos[n * 3 + i] = p[i] * 0.2 + (i % 3 ? 0 : 100); }
  if (whole) { const q = new Int16Array(n * 2 * 4); for (let i = 0; i < n * 2; i++) for (let k = 0; k < 3; k++) q[i * 4 + k] = Math.round(pos[i * 3 + k] / 0.01); g.setAttribute('position', new THREE.BufferAttribute(q, 4)); } else g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const f = new THREE.InterleavedBuffer(new Uint8Array(n * 2 * 8).map((_, i) => i % 251), 8); g.setAttribute('aF', new THREE.InterleavedBufferAttribute(f, 4, 0, true)); g.setAttribute('aG', new THREE.InterleavedBufferAttribute(f, 4, 4, true)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(idx), 1)); g.computeBoundingBox(); g.computeBoundingSphere();
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial()); m.castShadow = true; if (whole) m.scale.setScalar(0.01); m.position.set(whole ? cell.cx : 0, 7, whole ? cell.cz : 0); m.updateMatrix(); const o = new THREE.Group(); if (!whole) o.position.set(cell.cx, 0, cell.cz); o.add(m); return { cell, o, m, cut: idx.length / 2, all: idx.length };
}
const camera = (x: number, y: number, z: number) => { const c = new THREE.PerspectiveCamera(); c.position.set(x, y, z); return c; };
const bodies = (root: THREE.Object3D) => root.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
/** what the renderer would draw: corners of all triangles in metres */
function drawn(root: THREE.Object3D): THREE.Vector3[] { const o: THREE.Vector3[] = []; for (const m of bodies(root)) { if (!m.visible) continue; m.updateMatrixWorld(); (m.onBeforeRender as () => void)(); const { start, count } = m.geometry.drawRange, I = m.geometry.index!; for (let i = start; i < start + count; i += 3) { const t = [0, 1, 2].map((k) => I.getX(i + k)); if (t[0] === t[1]) continue; for (const v of t) o.push(new THREE.Vector3().fromBufferAttribute(m.geometry.attributes.position, v).applyMatrix4(m.matrixWorld)); } } return o; }

describe.each([['houses', true], ['ground', false]] as const)('far cells of a block in one body: %s', (_n, whole) => {
  const root = new THREE.Group(), herd = new Herd('x'), cells = Array.from({ length: 6 }, (_, i) => { const c = make(i % 3, Math.floor(i / 3), whole), group = new THREE.Group(); root.add(group); group.add(c.o); herd.put(c.cell, 1, c.o, c.m, c.cut); return { ...c, group }; }), near = camera(400, 200, 200), run = (s: number, c = near) => { for (let t = 0; t < s; t += 0.1) herd.update({ dt: 0.1, camera: c }); };
  it('stands by itself at first, then nothing is lost or moved', () => {
    run(1); expect(bodies(root).length).toBe(0); expect(cells[0].m.parent).toBe(cells[0].o); run(2.5); expect(bodies(root).length).toBe(2); expect(cells[0].m.parent).toBeNull(); const v = drawn(root); expect(v.length).toBe(6 * cells[0].all);
    for (const c of cells) { const mine = v.filter((p) => Math.abs(p.x - c.cell.cx) < 10.1 && Math.abs(p.z - c.cell.cz) < 10.1); expect(mine.length).toBe(c.cut); for (const p of mine) { expect(Math.abs(Math.abs(p.x - c.cell.cx) - 10)).toBeLessThan(0.05); expect(Math.abs(Math.abs(p.y - 7) - 10)).toBeLessThan(0.05); } }
  });
  it('a cell that comes near leaves the body and gets its place back', () => {
    const c = cells[1]; c.group.remove(c.o); expect(herd.leave(c.o)).toBe(true); run(0.2); expect(drawn(root).filter((p) => Math.abs(p.x - c.cell.cx) < 10.1 && Math.abs(p.z - c.cell.cz) < 10.1).length).toBe(0);
    expect(herd.take({ ...c.cell } as CellData, 1)).toBeNull(); const h = herd.take(c.cell, 1)!; expect(h).toBeTruthy(); expect(herd.take(c.cell, 1)).toBeNull(); c.group.add(h); run(0.2); expect(drawn(root).length).toBe(6 * c.all); c.o = h as THREE.Group;
  });
  it('from very far only the big things are drawn, cells out of sight at the ends not at all', () => {
    run(0.2, camera(400, 5000, 200)); expect(drawn(root).length).toBe(6 * cells[0].cut); for (const c of cells) c.group.visible = c === cells[2]; run(0.2); expect(drawn(root).length).toBe(cells[2].all); for (const c of cells) c.group.visible = true;
  });
  it('goes when the block has gone', () => { for (const c of cells) { c.group.remove(c.o); herd.leave(c.o); } run(6); expect(bodies(root).length).toBe(0); expect(herd.counts).toEqual({ bodies: 0, poured: 0, loose: 0 }); });
});

describe('houses from very high up', () => {
  it('a heavy city lies flat from lower down than a light one, but never where houses can be told apart', () => { expect(flatFrom(100_000)).toBe(3600); expect(flatFrom(400_000)).toBe(1800); expect(flatFrom(5_000_000)).toBe(1700); });
  it('they go down into the ground, are not drawn there, and stand where they stood when the camera comes back', () => {
    const root = new THREE.Group(), herd = new Herd('x', undefined, { sinks: true }), cells = Array.from({ length: 4 }, (_, i) => { const c = make(i, 0, true), group = new THREE.Group(); root.add(group); group.add(c.o); herd.put(c.cell, 1, c.o, c.m, c.cut); return c; }), run = (s: number, y: number) => { const c = camera(400, y, 200); for (let t = 0; t < s; t += 0.05) herd.update({ dt: 0.05, camera: c }); }, top = () => Math.max(...drawn(root).map((p) => p.y));
    run(3, 1200); expect(bodies(root).length).toBe(2); expect(top()).toBeCloseTo(17, 1); run(0.1, 3400); expect(top()).toBeLessThan(16.5); expect(top()).toBeGreaterThan(-20); run(0.05, 4500); expect(drawn(root).length).toBe(0); run(0.2, 3000); expect(top()).toBeLessThan(16.9); // they come up in their own time
    run(1, 3000); expect(top()).toBeCloseTo(17, 1); run(1, 1200); expect(drawn(root).length).toBe(cells.length * cells[0].all);
  });
  it('a cell that comes from its worker while everything is down does not show either', () => {
    const root = new THREE.Group(), herd = new Herd('x', undefined, { sinks: true }), c = make(0, 0, true), group = new THREE.Group(), high = camera(0, 5000, 0); for (let i = 0; i < 40; i++) herd.update({ dt: 0.05, camera: high }); root.add(group); group.add(c.o); herd.put(c.cell, 1, c.o, c.m, c.cut); herd.update({ dt: 0.05, camera: high }); expect(c.m.visible).toBe(false); for (let i = 0; i < 40; i++) herd.update({ dt: 0.05, camera: camera(0, 900, 0) }); expect(c.m.visible).toBe(true);
  });
});
