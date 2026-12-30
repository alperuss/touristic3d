/**
 * The street lamps around the camera as real light: walls, trees, cars and people brighten as they pass below one.
 * The cells keep their painted pools of light for the distance; this picks the nearest LAMPS heads for the light chunk in core/env.
 */
import * as THREE from 'three';
import { G, LAMPS } from '../../core/env';
import { smoothstep } from '../../core/math';

export const LAMP_FLOATS = 13;
const S = LAMP_FLOATS /* base xyz, head xyz, radius, phase, colour, slope */, REACH = 75;
const cells = new Map<object, { x: number; z: number; data: Float32Array }>();
/** the same list for the pools of light (model/street/glow.ts) */
export const lampCells = { map: cells as ReadonlyMap<object, { x: number; z: number; data: Float32Array }>, version: 0 };
/** `at` = origin of the numbers in `data`; `key` is what is handed back to dropLamps */
export function addLamps(key: object, data: Float32Array, at: { x: number; z: number }) { if (data.length) { cells.set(key, { x: at.x, z: at.z, data }); lampCells.version++; } }
export function dropLamps(key: object) { if (cells.delete(key)) lampCells.version++; }

const near: { d: number; k: number; x: number; y: number; z: number; r: number; c: [number, number, number] }[] = []; let from = { x: 1e9, z: 1e9 }, seen = -1; const p = new THREE.Vector3();
/** once per frame; `focus` = the place the camera looks at, `height` = of the camera above the ground */
export function updateLamps(focus: THREE.Vector3, camera: THREE.Camera, height: number, on: boolean) {
  const W = G.gLamp, high = 1 - smoothstep(60, 150, height); if (!on || !high || G.gEnv[1] < 0.2) { W.fill(0); return; }
  camera.getWorldDirection(p); p.y = 0; p.multiplyScalar(14).add(focus); // most of what is on screen lies ahead
  if (lampCells.version !== seen || Math.hypot(p.x - from.x, p.z - from.z) > 6) {
    seen = lampCells.version; from = { x: p.x, z: p.z }; near.length = 0;
    for (const c of cells.values()) { if (Math.abs(c.x - p.x) > 330 || Math.abs(c.z - p.z) > 330) continue; const q = c.data; for (let i = 0; i < q.length; i += S) { const x = c.x + q[i] + q[i + 3], z = c.z + q[i + 2] + q[i + 5]; if (Math.abs(x - p.x) < REACH + 8 && Math.abs(z - p.z) < REACH + 8) near.push({ d: 0, k: q[i + 7] >= 10 ? 0.5 : 1 /* the light of a stop goes first: people wait there */, x, y: q[i + 1] + q[i + 4], z, r: q[i + 6], c: [q[i + 8], q[i + 9], q[i + 10]] }); } }
  }
  for (const l of near) l.d = Math.hypot(l.x - p.x, l.z - p.z) * l.k; near.sort((a, b) => a.d - b.d);
  // a lamp fades to nothing before the next one takes its place, so nothing pops
  const edge = Math.min(REACH, near[LAMPS]?.d ?? REACH), k = high * smoothstep(0.2, 0.45, G.gEnv[1]);
  for (let i = 0; i < LAMPS; i++) { const l = near[i], o = i * 4, w = l ? k * smoothstep(edge, edge * 0.72, l.d) : 0; if (!w) { W[o + 3] = 0; continue; } W[o] = l.x; W[o + 1] = l.y; W[o + 2] = l.z; W[o + 3] = l.r * 2.1; G.gLampCol[o] = l.c[0] * w; G.gLampCol[o + 1] = l.c[1] * w; G.gLampCol[o + 2] = l.c[2] * w; }
}
