/**
 * Where the loaded city ends, for the view from above. Blocks are squares, and houses that stop along a line look like a mistake. So towards
 * the border they stand lower and lower in the ground, low ones disappear first, along a ragged edge, and the printed map goes on alone.
 * In the streets nothing of it is seen (`uMap`).
 */
import * as THREE from 'three';
import { clamp } from '../../core/math';
import { CELL_Z } from '../../contracts';
import { coverage } from '../land/coverage';

const N = 64 /* cells per side of the picture that the shader reads */, FAR = 2.5, LOW = -0.5;
/** cells from the middle of a loaded cell to the nearest one that is not there, at most FAR */
export function inland(has: (x: number, y: number) => boolean, x: number, y: number): number {
  let d = FAR; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if ((i || j) && !has(x + i, y + j)) d = Math.min(d, Math.hypot(Math.max(Math.abs(i) - 0.5, 0), Math.max(Math.abs(j) - 0.5, 0))); return d;
}
/** seconds a cell may be missing before its houses go down */
const PAUSE = 0.6;
/** The cells that count as there. When the ground of one is exchanged for a finer one, nothing is there for a picture or two: its houses must not go down and come up again for that. `away`: seconds since a cell was seen last */
export function there(keys: number[], known: Iterable<number>, away: Map<number, number>, dt: number): Set<number> {
  const has = new Set(keys); for (const k of [...known]) { if (has.has(k)) { away.delete(k); continue; } const t = away.has(k) ? away.get(k)! + dt : 0; if (t > PAUSE) away.delete(k); else { away.set(k, t); has.add(k); } } return has;
}
const data = new Uint8Array(N * N).fill(255), picture = new THREE.DataTexture(data, N, N, THREE.RedFormat); picture.minFilter = picture.magFilter = THREE.LinearFilter; picture.needsUpdate = true;
export const EDGE: Record<string, THREE.IUniform> = { uEdge: { value: picture }, uEdgeAt: { value: new THREE.Vector4(0, 0, 0, 0) } };
export const EDGE_PARS = /* glsl */`uniform sampler2D uEdge; uniform vec4 uEdgeAt;`;
/** `transformed` counts in steps of the mesh, a house goes down by metres */
export const EDGE_VERTEX = /* glsl */`
  if ( uMap > 0.01 ) { vec3 w = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz; float k = texture2D( uEdge, ( w.xz - uEdgeAt.xy ) * uEdgeAt.zw ).r * ${(FAR - LOW).toFixed(1)} + ${LOW.toFixed(1)};
    k = smoothstep( 0.0, 1.0, k + 0.3 * sin( w.x * 0.019 + 2.0 * sin( w.z * 0.013 ) ) * sin( w.z * 0.023 + 1.7 * sin( w.x * 0.011 ) ) ); transformed.y -= 30.0 * uMap * ( 1.0 - k ) * ( 1.0 - k ) / length( modelMatrix[ 1 ].xyz ); }`;

/** keeps the picture up to date; a border that moves on lets its houses rise */
export class CityEdge {
  private seen = -1; private aim = new Map<number, number>(); private now = new Map<number, number>(); private away = new Map<number, number>(); private ox = 0; private oy = 0; private at: { x: number; y: number; cx: number; cz: number; w: number; d: number } | null = null;
  /** any cell tells where the others are */
  place(c: { key: number; cx: number; cz: number; w: number; d: number }) { if (!this.at) { this.at = { x: c.key % 2 ** CELL_Z, y: Math.floor(c.key / 2 ** CELL_Z), cx: c.cx, cz: c.cz, w: c.w, d: c.d }; this.seen = -1; } }
  update(dt: number): void {
    const a = this.at; if (!a) return; let moved = false;
    if (coverage.version !== this.seen || this.away.size) {
      this.seen = coverage.version; const has = there(coverage.keys(), this.now.keys(), this.away, dt), keys = [...has], W = 2 ** CELL_Z; if (!keys.length) return; moved = true; this.aim.clear(); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const k of keys) { const x = k % W, y = Math.floor(k / W); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); this.aim.set(k, inland((i, j) => has.has(j * W + i), x, y)); }
      this.ox = Math.round((x0 + x1 - N) / 2); this.oy = Math.round((y0 + y1 - N) / 2); for (const k of this.now.keys()) if (!has.has(k)) this.now.delete(k);
      (EDGE.uEdgeAt.value as THREE.Vector4).set(a.cx + (this.ox - a.x - 0.5) * a.w, a.cz + (this.oy - a.y - 0.5) * a.d, 1 / (N * a.w), 1 / (N * a.d));
    }
    for (const [k, v] of this.aim) { const o = this.now.get(k) ?? LOW; if (o === v) continue; moved = true; this.now.set(k, v > o ? Math.min(v, o + dt * 2.5) : Math.max(v, o - dt * 2.5)); } if (!moved) return;
    data.fill(0); for (const [k, v] of this.now) { const x = (k % 2 ** CELL_Z) - this.ox, y = Math.floor(k / 2 ** CELL_Z) - this.oy; if (x >= 0 && y >= 0 && x < N && y < N) data[y * N + x] = Math.round((clamp(v, LOW, FAR) - LOW) / (FAR - LOW) * 255); } picture.needsUpdate = true;
  }
}
