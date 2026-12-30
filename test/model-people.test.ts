import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { Anim } from '../src/contracts';
import { styleFor } from '../src/core/style';
import { Figures, POSE, STILL } from '../src/model/people/figure';
import { walkPose } from '../src/model/people/gait';
import { makeLook } from '../src/model/people/look';
import { Passengers, type Place } from '../src/model/people/passengers';
import { createTraveller } from '../src/model/people/traveller';

const seats: Place[] = [{ x: -0.6, y: 0.3, z: -5, heading: 0, sit: true, drive: true }, ...Array.from({ length: 40 }, (_, i): Place => ({ x: (i % 4) - 1.5, y: 0.3, z: i * 0.2, heading: 0, sit: i < 28, section: i < 20 ? 0 : 1 }))];
const matrix = (p: Passengers, i: number) => { const m = new THREE.Matrix4(); p.object.getMatrixAt(i, m); return new THREE.Vector3().setFromMatrixPosition(m); };

describe('people of the model', () => {
  it('dresses everybody the same way every time, in numbers a float can hold', () => {
    for (const [c, la, lo] of [['TR', 41, 29], ['SA', 24.6, 46.7], ['JP', 35.7, 139.8], ['NG', 6.5, 3.4]] as const) { const s = styleFor(c, la, lo); for (let i = 0; i < 300; i++) {
      const a = makeLook((i * 0.618) % 1, s.people, s.dress); expect(makeLook((i * 0.618) % 1, s.people, s.dress)).toEqual(a);
      for (const w of [a.wear, a.child?.wear]) if (w) for (const v of Object.values(w)) { expect(Number.isInteger(v)).toBe(true); expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(1 << 24); } expect(a.scale).toBeGreaterThan(0.85); expect(a.scale).toBeLessThan(1.08);
    } }
  });
  it('keeps the figures light', () => { expect(new Figures(1, 0).triangles).toBeLessThan(140); expect(new Figures(1, 1).triangles).toBeLessThan(260); expect(new Figures(1, 2).triangles).toBeLessThan(520); });
  it('fills a vehicle by its load, the driver always there', () => {
    const p = new Passengers(seats), n = (seed: number, load: number) => { p.fill(seed, load); return p.object.count; };
    expect(n(3, 0)).toBe(1); expect(matrix(p, 0).z).toBeCloseTo(-5); const half = n(3, 0.5), full = n(3, 1); expect(half).toBeGreaterThan(8); expect(full).toBeGreaterThan(half); n(3, 0.5); const a = [...p.object.instanceMatrix.array.slice(0, half * 16)]; n(9, 0.2); n(3, 0.5); expect([...p.object.instanceMatrix.array.slice(0, half * 16)]).toEqual(a);
    const at = matrix(p, 1).z; p.setSections([new THREE.Matrix4().makeTranslation(0, 0, 100), new THREE.Matrix4().makeTranslation(0, 0, 100)]); expect(matrix(p, 1).z).toBeCloseTo(at + 100); expect(matrix(p, 0).z).toBeCloseTo(-5); p.dispose();
  });
  it('walks with finite angles that fit into the packed numbers', () => { const o = new Float32Array(POSE), l = makeLook(0.4); for (let c = 0; c < 1; c += 0.05) for (const v of [0.4, 1.3, 2.2]) { walkPose(o, l, c, v, 1.3, 0); for (const x of o) expect(Math.abs(x)).toBeLessThan(3.2); } for (const p of Object.values(STILL)) for (const x of p) expect(Math.abs(x)).toBeLessThan(3.2); });
});

describe('traveller', () => {
  const t = createTraveller({ seed: 3 }), mesh = t.group.children[0] as THREE.Mesh, g = mesh.geometry, pos = g.attributes.position, bone = g.attributes.aBone, s = { uniforms: {} as Record<string, { value: Float32Array }>, vertexShader: '', fragmentShader: '' };
  mesh.customDepthMaterial!.onBeforeCompile(s as never, null as never); const uB = s.uniforms.uB.value;
  /** lowest point of the figure as the graphics card would draw it */
  const lowest = () => { let y = 9; for (let i = 0; i < pos.count; i++) { const o = bone.getX(i) * 12 + 4; y = Math.min(y, uB[o] * pos.getX(i) + uB[o + 1] * pos.getY(i) + uB[o + 2] * pos.getZ(i) + uB[o + 3]); } return y; };
  it('is light', () => { expect(t.triangles).toBeLessThan(3000); });
  it('stands and walks on the ground in every pose', () => {
    const all: [Anim, number][] = [['idle', 0], ['walk', 0.7], ['walk', 1.35], ['walk', 2.4], ['sit', 0], ['stand', 0], ['tap', 0], ['press', 0], ['phone', 0], ['photo', 0], ['lookUp', 0], ['wave', 0]];
    for (const [a, v] of all) { t.setAnim(a, v); for (let i = 0; i < 90; i++) t.update(1 / 60); for (let i = 0; i < 40; i++) { t.update(1 / 30); const y = lowest(); expect(y, a).toBeGreaterThan(-0.03); expect(y, a).toBeLessThan(0.05); } }
    for (const a of ['stairsUp', 'stairsDown'] as const) { t.setAnim(a, 0.6); for (let i = 0; i < 60; i++) t.update(1 / 60); expect(uB.every(Number.isFinite)).toBe(true); }
  });
  it('knows where the eyes are', () => { t.group.position.set(10, 5, 3); t.setAnim('idle', 0); for (let i = 0; i < 60; i++) t.update(1 / 60); const h = t.headWorld(new THREE.Vector3()); expect(h.y - 5).toBeGreaterThan(1.5); expect(h.y - 5).toBeLessThan(1.75); expect(Math.hypot(h.x - 10, h.z - 3)).toBeLessThan(0.25); });
});
