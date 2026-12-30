/** What stops, stairs and the traveller's own way do to the street: places kept free of trees and furniture, openings in the ground. */
import * as THREE from 'three';

/** Oriented rectangles kept free of scattered furniture and trees (stops, stairs, platforms): r = metres to the right, f = metres ahead of heading h. */
export interface Clearing { x: number; z: number; h: number; r0: number; r1: number; f0: number; f1: number }
export const clearings = { version: 0, list: [] as Clearing[], /** the traveller's own ways: nothing may stand in them */ way: [] as Clearing[] };
/** Keeps the lines a traveller walks free: trunks a metre off, thinner furniture (posts, signals at the crossing) half of that. */
export function clearWays(ways: (ArrayLike<number> | undefined)[]): readonly Clearing[] {
  const o: Clearing[] = []; for (const p of ways) for (let i = 3; p && i < p.length; i += 3) { const dx = p[i] - p[i - 3], dz = p[i + 2] - p[i - 1], l = Math.hypot(dx, dz); if (l > 0.05) o.push({ x: p[i - 3], z: p[i - 1], h: Math.atan2(dx, -dz), r0: -1, r1: 1, f0: -0.4, f1: l + 0.4 }); }
  clearings.way = o; clearings.version++; return o;
}
export function inClearing(q: Clearing, x: number, z: number): boolean { const dx = x - q.x, dz = z - q.z, c = Math.cos(q.h), s = Math.sin(q.h), r = dx * c + dz * s, f = dx * s - dz * c; return r > q.r0 && r < q.r1 && f > q.f0 && f < q.f1; }
/** Which of the n things at xz(i) stand in a clearing, null = none. `slim`: share of the width that counts on the traveller's ways. */
export function blockedBy(n: number, x: (i: number) => number, z: (i: number) => number, box: readonly [x0: number, x1: number, z0: number, z1: number], slim: number): Uint8Array | null {
  const m = 70, by = (q: Clearing) => q.x > box[0] - m && q.x < box[1] + m && q.z > box[2] - m && q.z < box[3] + m, near = [...clearings.list.filter(by), ...clearings.way.filter(by).map((q) => ({ ...q, r0: q.r0 * slim, r1: q.r1 * slim }))]; if (!near.length) return null; let o: Uint8Array | null = null;
  for (let i = 0; i < n; i++) { const a = x(i), b = z(i); for (const q of near) if (Math.abs(q.x - a) < m && Math.abs(q.z - b) < m && inClearing(q, a, b)) { (o ??= new Uint8Array(n))[i] = 1; break; } } return o;
}

// --- holes for stairs and pontoons -----------------------------------------------------------
const MAX_HOLES = 6, holes = Array.from({ length: MAX_HOLES }, () => new THREE.Vector4(1e9, 1e9, 1, 0)), holeSize = Array.from({ length: MAX_HOLES }, () => new THREE.Vector4());
/** a rectangle left open: r to the right of x, z and f ahead, looking along h */
export type Opening = Clearing;
export const openings = { list: [] as Opening[], version: 0 };
/** more openings in the ground, for the underpasses on the traveller's way */
export function openGround(list: Opening[]): void { openings.list = list; openings.version++; }
/** the nearest openings go to the shader: those of the ways and `more` (stops near the camera) */
export function setHoles(x: number, z: number, more: Opening[]): void {
  const cuts = [...openings.list, ...more].map((q) => ({ q, d: Math.hypot(q.x - x, q.z - z) })).sort((a, b) => a.d - b.d);
  holes.forEach((h, i) => { const q = cuts[i]?.q; if (q) { h.set(q.x, q.z, Math.cos(q.h), Math.sin(q.h)); holeSize[i].set(q.r0, q.r1, q.f0, q.f1); } else h.set(1e9, 1e9, 1, 0); });
}
/** Lets a ground material leave metro stairs, underpasses and ferry pontoons open. Call it once per material, before its first use; every ground, paving and paint material needs it. */
export function cutGround(mat: THREE.Material): void {
  const prev = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  mat.onBeforeCompile = (s, r) => {
    prev.call(mat, s, r); s.uniforms.uHole = { value: holes }; s.uniforms.uHoleSize = { value: holeSize };
    s.fragmentShader = s.fragmentShader.replace('void main() {', `uniform vec4 uHole[ ${MAX_HOLES} ]; uniform vec4 uHoleSize[ ${MAX_HOLES} ];\nvoid main() {\n for ( int i = 0; i < ${MAX_HOLES}; i ++ ) { vec2 q = vFogW.xz - uHole[ i ].xy; q = vec2( q.x * uHole[ i ].z + q.y * uHole[ i ].w, q.x * uHole[ i ].w - q.y * uHole[ i ].z ); if ( q.x > uHoleSize[ i ].x && q.x < uHoleSize[ i ].y && q.y > uHoleSize[ i ].z && q.y < uHoleSize[ i ].w ) discard; }`);
  };
  mat.customProgramCacheKey = () => `${key}-holes`; mat.needsUpdate = true;
}
