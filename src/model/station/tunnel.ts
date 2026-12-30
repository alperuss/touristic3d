/** Single-track running tunnel along a stretch of the line: a plain dark tube that brightens at every lamp, a ring joint every 6 m, two rails, a path for the staff. */
import * as THREE from 'three';
import { VEHICLES, type VehicleKind } from '../../contracts';
import { angleDelta, type Polyline3 } from '../../core/math';
import { C, Part, solid, toGeometry, type Solid } from '../kit';
import { bore, boreArc, type V2 } from './space';

/** part of the cross-section; the visible side lies to the left of the direction of travel along `p` (lateral to the right, height above the rail) */
interface Strip { p: V2[]; c: number; part?: Part; round?: boolean; /** joints every 6 m */ ring?: boolean; /** pencil lines along both sides */ edge?: boolean; /** only next to the lamps */ lamp?: boolean }
/** metres between two lamps, and between two rows of corners */
const LAMP = 12, STEP = 3;
const cache = new Map<VehicleKind, Strip[]>(); let mat: Solid | null = null;
function section(kind: VehicleKind): Strip[] {
  const old = cache.get(kind); if (old) return old;
  const B = bore(kind), V = VEHICLES[kind], w = V.width / 2 + 0.3, chord = (y: number) => Math.sqrt(Math.max(0, B.r * B.r - (y - B.cy) * (y - B.cy))), side = chord(B.bed), wy = Math.min(V.floor, 0.95) - 0.05, wx = chord(wy) + 0.02, lx = chord(3) - 0.1, S: Strip[] = [];
  S.push({ p: boreArc(B, 14), c: 0x76818e, round: true, ring: true }, { p: [[-side, B.bed], [w, B.bed]], c: 0x4a525d, ring: true });
  for (const x of [-0.755, 0.755]) S.push({ p: [[x - 0.05, B.bed], [x - 0.036, 0]], c: 0x3d444e }, { p: [[x - 0.036, 0], [x + 0.036, 0]], c: C.steel, edge: true }, { p: [[x + 0.036, 0], [x + 0.05, B.bed]], c: 0x3d444e });
  S.push({ p: [[w, B.bed], [w, wy]], c: 0x6a7480 }, { p: [[w, wy], [w + 0.12, wy]], c: C.amber }, { p: [[w + 0.12, wy], [wx, wy]], c: 0x89939e, edge: true });
  S.push({ p: [[lx + 0.1, 2.86], [lx, 2.9], [lx, 3.1], [lx + 0.1, 3.14]], c: 0xfff1d6, part: Part.Glow, lamp: true }); cache.set(kind, S); return S;
}

/** Tube from metre `from` to `to` of the path; the path is the rail level. Dispose the geometry, not the material. */
export function createTunnel(path: Polyline3, from: number, to: number, o: { kind: VehicleKind }): THREE.Object3D {
  const strips = section(o.kind), cuts: number[] = [from], h = (s: number) => path.smoothAt(s, 3).heading, half = THREE.DataUtils.toHalfFloat, none = half(99);
  for (let s = from; s < to - 0.01;) { let d = Math.min((Math.floor(s / STEP + 1e-3) + 1) * STEP, to) - s; while (d > 0.8 && Math.abs(angleDelta(h(s), h(s + d))) > 0.045) d /= 2; s += d; cuts.push(s); }
  const pos: number[] = [], nor: number[] = [], col: number[] = [], ae: number[] = [], idx: number[] = [], O = path.at((from + to) / 2);
  const F = cuts.map((s) => { const q = path.smoothAt(s, 3), sh = Math.sin(q.heading), ch = Math.cos(q.heading), sp = Math.sin(q.pitch), cp = Math.cos(q.pitch), k = Math.abs(s / LAMP - Math.round(s / LAMP)) * LAMP; return { s, x: q.x - O.x, y: q.y - O.y, z: q.z - O.z, r: [ch, 0, sh], u: [-sh * sp, cp, ch * sp], light: 0.5 + 0.75 * Math.exp(-k * k / 9), joint: Math.abs(s / 6 - Math.round(s / 6)) * 6, k }; });
  for (const S of strips) {
    const m = S.p.length, en = S.p.slice(1).map((q, i): V2 => { const dx = q[0] - S.p[i][0], dy = q[1] - S.p[i][1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; }), rows: [p: V2, n: V2, a: number, b: number][] = [];
    // one corner per point on round strips, two (one per flank) on sharp ones
    if (S.round) for (let i = 0; i < m; i++) { const a = en[Math.max(0, i - 1)], b = en[Math.min(m - 2, i)], x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1; rows.push([S.p[i], [x / l, y / l], 99, 99]); } else for (let i = 0; i < m - 1; i++) { const w = S.edge ? Math.hypot(S.p[i + 1][0] - S.p[i][0], S.p[i + 1][1] - S.p[i][1]) : 99; rows.push([S.p[i], en[i], S.edge ? 0 : 99, w], [S.p[i + 1], en[i], w, S.edge ? 0 : 99]); }
    const base = pos.length / 3, w = rows.length, r = (S.c >> 16) & 255, g = (S.c >> 8) & 255, b = S.c & 255, glow = S.part === Part.Glow;
    for (const f of F) for (const [p, n, a, c] of rows) { const k = glow ? 1 : f.light; pos.push(f.x + f.r[0] * p[0] + f.u[0] * p[1], f.y + f.u[1] * p[1], f.z + f.r[2] * p[0] + f.u[2] * p[1]); nor.push(f.r[0] * n[0] + f.u[0] * n[1], f.u[1] * n[1], f.r[2] * n[0] + f.u[2] * n[1]); col.push(Math.min(255, r * k), Math.min(255, g * k), Math.min(255, b * k), S.part ?? Part.Plain); ae.push(S.ring ? half(f.joint) : none, half(a), half(c), none); }
    for (let i = 0; i < F.length - 1; i++) { if (S.lamp && Math.min(F[i].k, F[i + 1].k) > 0.01) continue; for (let j = 0; j < w - 1; j += S.round ? 1 : 2) { const a = base + i * w + j, q = a + 1, d = a + w; idx.push(a, q, d + 1, a, d + 1, d); } }
  }
  const mesh = new THREE.Mesh(toGeometry({ position: Float32Array.from(pos), normal: Int8Array.from(nor, (v) => Math.round(v * 127)), color: Uint8Array.from(col, (v) => Math.round(v)), aE: Uint16Array.from(ae), index: pos.length / 3 > 65535 ? Uint32Array.from(idx) : Uint16Array.from(idx) }), (mat ??= solid()));
  mesh.position.set(O.x, O.y, O.z); mesh.name = 'tunnel'; mesh.updateMatrix(); return mesh;
}
