import { describe, expect, it } from 'vitest';
import { ARM, Room } from '../src/world/life/room';

type P = { x: number; z: number };
const eye = { x: 0.6, y: 2.2, z: 4 }, me = { x: 0, y: 0, z: 0 };

describe('the room around the traveller', () => {
  const room = new Room(), all: { from: P; to: P }[] = []; room.set(me, 0, eye); // looks along -Z, the camera behind him
  for (let x = -6; x <= 6; x += 0.4) for (let z = -8; z <= 8; z += 0.4) { const p = { x, z }; room.push(p, x * 31 + z * 17); all.push({ from: { x, z }, to: { x: p.x, z: p.z } }); }
  it('keeps everybody at arm\'s length', () => { for (const { to } of all) expect(Math.hypot(to.x, to.z)).toBeGreaterThan(ARM - 0.02); });
  it('keeps the view from the camera to his back free', () => {
    const L = Math.hypot(eye.x, eye.z); for (const { to } of all) { const t = (to.x * eye.x + to.z * eye.z) / L; if (t < 0.4 || t > L - 0.2) continue; expect(Math.abs(to.x * eye.z - to.z * eye.x) / L).toBeGreaterThan(0.45); }
  });
  it('leaves people alone who are not in the way', () => { for (const { from, to } of all) if (Math.abs(from.x) > 5) expect(Math.hypot(to.x - from.x, to.z - from.z)).toBeLessThan(0.01); });
});
