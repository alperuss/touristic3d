/** Single-track running tunnel swept along a stretch of the line: lining rings, slab track, walkway, cable trays, lamps every 12 m. */
import * as THREE from 'three';
import { VEHICLES, type VehicleKind } from '../../contracts';
import { angleDelta, type Polyline3 } from '../../core/math';
import type { V2 } from '../../actors/vehicles/rail/geo';
import { tubeMaterial, U } from './look';
import { bore, boreArc } from './space';

/** part of the cross-section; the visible side lies to the left of the direction of travel along `p` (lateral to the right, height above the rail) */
interface Strip { p: V2[]; c: number; code: number; occ?: number; round?: boolean }
const LINING = 15 as U;

const cache = new Map<VehicleKind, Strip[]>();
function section(kind: VehicleKind): Strip[] {
  const old = cache.get(kind); if (old) return old;
  const B = bore(kind), V = VEHICLES[kind], w = V.width / 2 + 0.3, chord = (y: number) => Math.sqrt(Math.max(0, B.r * B.r - (y - B.cy) * (y - B.cy))), S: Strip[] = [], side = chord(B.bed);
  S.push({ p: boreArc(B, 22), c: 0xb7b2a8, code: LINING, round: true }, { p: [[-side, B.bed], [side, B.bed]], c: 0x57534e, code: U.Bed, occ: 0.8 });
  for (const x of [-0.755, 0.755]) S.push({ p: [[x - 0.075, B.bed], [x - 0.02, B.bed + 0.03], [x - 0.02, -0.045], [x - 0.036, -0.04], [x - 0.036, -0.004]], c: 0x4c3f37, code: U.Plain }, { p: [[x - 0.036, -0.004], [x - 0.03, 0], [x + 0.03, 0], [x + 0.036, -0.004]], c: 0xc4c6c8, code: U.Steel }, { p: [[x + 0.036, -0.004], [x + 0.036, -0.04], [x + 0.02, -0.045], [x + 0.02, B.bed + 0.03], [x + 0.075, B.bed]], c: 0x4c3f37, code: U.Plain });
  const wy = Math.min(V.floor, 0.95) - 0.05, wx = chord(wy) + 0.02; // walkway for the staff on the right
  S.push({ p: [[w, B.bed], [w, wy - 0.1]], c: 0x8f8b84, code: U.Concrete, occ: 0.6 }, { p: [[w, wy - 0.1], [w - 0.03, wy - 0.1], [w - 0.03, wy]], c: 0xd9b23a, code: U.Plain }, { p: [[w - 0.03, wy], [wx, wy]], c: 0x8b8780, code: U.Concrete });
  const bar = (x: number, y: number, t = 0.022) => S.push({ p: [[x - t, y], [x, y + t], [x + t, y], [x, y - t], [x - t, y]], c: 0x9da2a6, code: U.Plain, round: true }); bar(chord(wy + 1) - 0.1, wy + 1);
  for (const y of [1.25, 1.6, 1.95]) { // cable trays on the left, three cables each
    const x = -chord(y) - 0.02, o = -chord(y) + 0.27; S.push({ p: [[x, y], [o, y], [o, y - 0.06], [x, y - 0.06]], c: 0x6e7377, code: U.Plain });
    [0, 1, 2].forEach((k) => { const q = o - 0.05 - k * 0.075, r = 0.03; S.push({ p: [[q - r, y], [q - r * 0.6, y + r * 1.5], [q + r * 0.6, y + r * 1.5], [q + r, y]], c: [0x26282b, 0x3b2f2a, 0x1f2c3a][(k + Math.round(y * 10)) % 3], code: U.Plain, round: true }); });
  }
  const lx = chord(3) - 0.14; S.push({ p: [[lx + 0.14, 2.88], [lx, 2.9], [lx, 2.94]], c: 0x3a3d40, code: U.Plain }, { p: [[lx, 2.94], [lx, 3.06]], c: 0xffffff, code: U.Lamp }, { p: [[lx, 3.06], [lx, 3.1], [lx + 0.14, 3.12]], c: 0x3a3d40, code: U.Plain });
  const ex = -chord(2.5) + 0.05; S.push({ p: [[ex, 2.6], [ex, 2.42]], c: 0xffffff, code: U.AccentLamp }); cache.set(kind, S); return S;
}

/** Tube from metre `from` to `to` of the path; the path is the rail level. Dispose the geometry, not the material. */
export function createTunnel(path: Polyline3, from: number, to: number, o: { kind: VehicleKind }): THREE.Object3D {
  const B = bore(o.kind), strips = section(o.kind), cuts: number[] = [from]; const h = (s: number) => path.smoothAt(s, 3).heading;
  for (let s = from; s < to - 0.01;) { let d = Math.min(6, to - s); while (d > 0.8 && Math.abs(angleDelta(h(s), h(s + d))) > 0.045) d /= 2; if (to - s - d < 0.4) d = to - s; s += d; cuts.push(s); }
  const pos: number[] = [], nor: number[] = [], col: number[] = [], sf: number[] = [], at: number[] = [], an: number[] = [], idx: number[] = [], c = new THREE.Color(), O = path.at((from + to) / 2);
  const F = cuts.map((s) => { const q = path.smoothAt(s, 3), sh = Math.sin(q.heading), ch = Math.cos(q.heading), sp = Math.sin(q.pitch), cp = Math.cos(q.pitch); return { s, x: q.x - O.x, y: q.y - O.y, z: q.z - O.z, r: [ch, 0, sh], u: [-sh * sp, cp, ch * sp] }; });
  for (const S of strips) {
    const m = S.p.length, en = S.p.slice(1).map((q, i): V2 => { const dx = q[0] - S.p[i][0], dy = q[1] - S.p[i][1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; }), rows: [V2, V2][] = [];
    // one vertex per point on round strips, two (one per flank) on sharp ones
    if (S.round) for (let i = 0; i < m; i++) { const a = en[Math.max(0, i - 1)], b = en[Math.min(m - 2, i)], x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; rows.push([S.p[i], [x / l, y / l]]); } else for (let i = 0; i < m - 1; i++) rows.push([S.p[i], en[i]], [S.p[i + 1], en[i]]);
    c.set(S.c); const base = pos.length / 3, w = rows.length;
    for (const f of F) for (const [p, n] of rows) { pos.push(f.x + f.r[0] * p[0] + f.u[0] * p[1], f.y + f.u[1] * p[1], f.z + f.r[2] * p[0] + f.u[2] * p[1]); nor.push(f.r[0] * n[0] + f.u[0] * n[1], f.u[1] * n[1], f.r[2] * n[0] + f.u[2] * n[1]); at.push(f.s, p[1], p[0]); an.push(n[1], n[0]); col.push(c.r, c.g, c.b); sf.push(B.cy / 4 * 255, B.r / 4 * 0.97 * 255, (S.occ ?? 1) * 255, S.code); }
    for (let i = 0; i < F.length - 1; i++) for (let j = 0; j < w - 1; j += S.round ? 1 : 2) { const a = base + i * w + j, b = a + 1, d = a + w; idx.push(a, b, d + 1, a, d + 1, d); }
  }
  const g = new THREE.BufferGeometry(), f32 = (k: string, a: number[], n: number) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, n)); f32('position', pos, 3); f32('normal', nor, 3); f32('color', col, 3); f32('aT', at, 3); f32('aN', an, 2); g.setAttribute('aSurf', new THREE.BufferAttribute(new Uint8Array(sf.map(Math.round)), 4, true)); g.setIndex(idx); g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, tubeMaterial()); mesh.position.set(O.x, O.y, O.z); mesh.name = 'tunnel'; mesh.updateMatrix(); return mesh;
}
