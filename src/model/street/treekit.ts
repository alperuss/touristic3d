/** The trees of the model: six plain shapes with flat facets, each in two greens (Tint = lower and inner part, Tint2 = the part in the sun). */
import { Tree } from '../../contracts';
import { rng, TAU } from '../../core/math';
import { C, Kit, Part, type P3 } from '../kit';

export const enum Shape { Round, Tall, Slim, Fir, Palm, Flat, Shrub }
export const SHAPES = 7;
/** nominal height of the models */
export const TALL: readonly number[] = [10, 13, 11, 12, 10, 12, 1.6];
/** shape, greens (dark, light), width against the model */
export const KIND: Record<Tree, { shape: Shape; dark: number; light: number; wide: number }> = {
  [Tree.Broad]: { shape: Shape.Round, dark: 0x5a8757, light: 0x7ca567, wide: 1 }, [Tree.Linden]: { shape: Shape.Round, dark: 0x638f57, light: 0x8bb06b, wide: 0.92 }, [Tree.Plane]: { shape: Shape.Tall, dark: 0x648d5c, light: 0x8cae70, wide: 1 }, [Tree.Birch]: { shape: Shape.Tall, dark: 0x7c9d63, light: 0xa4bd7c, wide: 0.72 },
  [Tree.Pine]: { shape: Shape.Flat, dark: 0x3f6f51, light: 0x5d8d62, wide: 1 }, [Tree.Acacia]: { shape: Shape.Flat, dark: 0x6d8f58, light: 0x96ae6d, wide: 1.1 }, [Tree.Cypress]: { shape: Shape.Slim, dark: 0x35624a, light: 0x4c7a58, wide: 1 }, [Tree.Conifer]: { shape: Shape.Fir, dark: 0x376650, light: 0x568360, wide: 1 },
  [Tree.Palm]: { shape: Shape.Palm, dark: 0x5b8a58, light: 0x83aa69, wide: 1 }, [Tree.Blossom]: { shape: Shape.Round, dark: 0xdca9b2, light: 0xf3d3d5, wide: 1.05 }, [Tree.Olive]: { shape: Shape.Round, dark: 0x809579, light: 0xa5b394, wide: 1.05 }, [Tree.Shrub]: { shape: Shape.Shrub, dark: 0x5f8b58, light: 0x86aa6b, wide: 1 },
};

const T = (1 + Math.sqrt(5)) / 2, ICO: P3[] = ([[-1, T, 0], [1, T, 0], [-1, -T, 0], [1, -T, 0], [0, -1, T], [0, 1, T], [0, -1, -T], [0, 1, -T], [T, 0, -1], [T, 0, 1], [-T, 0, -1], [-T, 0, 1]] as P3[]).map((p) => unit(p));
const FACES = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
function unit(p: P3): P3 { const l = Math.hypot(...p); return [p[0] / l, p[1] / l, p[2] / l]; }
const grey = (v: number) => { const g = Math.max(0, Math.min(255, Math.round(v * 255))); return (g << 16) | (g << 8) | g; };
/** facet of a crown: `up` -1 (below) .. 1 (above) decides between shade and sun */
const leaf = (k: Kit, q: readonly P3[], up: number, r: () => number, cut = 0.05) => k.face(q, grey(0.9 + up * 0.08 + (r() - 0.5) * 0.09), { edge: false, part: up > cut ? Part.Tint2 : Part.Tint });
/** crown: a ball of 20 or 80 facets, a little uneven, flatter below */
function blob(k: Kit, x: number, y: number, z: number, rx: number, ry: number, fine: boolean, seed: number, wild = 0.12, cut = 0.05) {
  const r = rng(seed), V = ICO.slice(), F: number[] = []; if (fine) { const mid = new Map<number, number>(), m = (a: number, b: number) => { const id = Math.min(a, b) * 64 + Math.max(a, b); let v = mid.get(id); if (v === undefined) { mid.set(id, (v = V.length)); V.push(unit([V[a][0] + V[b][0], V[a][1] + V[b][1], V[a][2] + V[b][2]])); } return v; }; for (let i = 0; i < 60; i += 3) { const [a, b, c] = [FACES[i], FACES[i + 1], FACES[i + 2]], p = m(a, b), q = m(b, c), s = m(c, a); F.push(a, p, s, b, q, p, c, s, q, p, q, s); } } else F.push(...FACES);
  const P = V.map((v): P3 => { const j = 1 + (r() - 0.5) * 2 * wild, b = v[1] < 0 ? 0.72 : 1; return [x + v[0] * rx * j, y + v[1] * ry * j * b, z + v[2] * rx * j]; }); for (let i = 0; i < F.length; i += 3) { const [a, b, c] = [P[F[i]], P[F[i + 1]], P[F[i + 2]]]; leaf(k, [a, b, c], ((a[1] + b[1] + c[1]) / 3 - y) / ry, r, cut); }
}
/** rings of facets round the y axis: [radius, y] */
function rings(k: Kit, prof: readonly (readonly [number, number])[], seg: number, seed: number) {
  const r = rng(seed), R = prof.map(([q, y], j) => Array.from({ length: seg }, (_, i): P3 => { const a = ((i + (j % 2) * 0.5) / seg) * TAU, w = q * (1 + (r() - 0.5) * 0.14); return [Math.cos(a) * w, y, Math.sin(a) * w]; })), lo = prof[0][1], hi = prof[prof.length - 1][1];
  for (let j = 0; j + 1 < prof.length; j++) for (let i = 0; i < seg; i++) { const n = (i + 1) % seg, odd = j % 2, A = R[j][i], B = R[j][n], c = R[j + 1][i], d = R[j + 1][n], up = ((prof[j][1] + prof[j + 1][1]) / 2 - lo) / (hi - lo) * 1.6 - 0.7, one = prof[j + 1][0] < 1e-3, none = prof[j][0] < 1e-3; if (one) leaf(k, [A, c, B], up, r); else if (none) leaf(k, [A, c, d], up - 0.6, r); else if (odd) { leaf(k, [A, d, B], up, r); leaf(k, [A, c, d], up, r); } else { leaf(k, [A, c, B], up, r); leaf(k, [B, c, d], up, r); } }
}
/** one skirt of a fir: points hang from the hem, dark below */
function tier(k: Kit, r0: number, y0: number, y1: number, seg: number, far: boolean) {
  const r = rng(y0 * 10 + seg), H = Array.from({ length: seg }, (_, i): P3 => { const a = (i / seg) * TAU + y0, w = r0 * (i % 2 && !far ? 1.04 : 0.95); return [Math.cos(a) * w, y0 - (i % 2 && !far ? 0.22 : 0), Math.sin(a) * w]; });
  H.forEach((p, i) => { const q = H[(i + 1) % seg]; leaf(k, [p, [0, y1, 0], q], i % 2 ? 0.55 : 0.2, r); if (!far) leaf(k, [p, q, [0, y0 + 0.6, 0]], -0.9, r); });
}
const stem = (k: Kit, r0: number, r1: number, h: number, seg = 5) => k.cyl(r0, r1, h, 0, -0.3, 0, C.trunk, { seg, sharp: true, edge: false, caps: false });

/** `far`: about 25 triangles, the same outline */
export function treeModel(s: Shape, far: boolean): Kit {
  const k = new Kit(), t = far ? 3 : 5;
  switch (s) {
    case Shape.Round: stem(k, 0.2, 0.13, far ? 4 : 4.6, t); if (far) rings(k, [[0, 2.9], [3.2, 5.2], [2.7, 8.2], [0, 10]], 5, 3); else { blob(k, 0, 6.5, 0, 3.35, 3.6, true, 11); } break;
    case Shape.Tall: stem(k, 0.22, 0.15, far ? 4.4 : 5.6, t); if (far) rings(k, [[0, 3.4], [3.2, 6.2], [2.9, 10], [0, 13]], 5, 5); else { blob(k, 0.3, 9.2, 0, 3, 3.9, true, 23); blob(k, -1.5, 6.2, 0.9, 2.1, 2.1, false, 5); } break;
    case Shape.Slim: stem(k, 0.16, 0.14, 1.4, t); if (far) rings(k, [[0.75, 0.7], [1.05, 3.4], [0, 11]], 4, 7); else rings(k, [[0, 0.7], [0.8, 0.9], [1.1, 3], [0.85, 6.8], [0, 11]], 6, 9); break;
    case Shape.Fir: stem(k, 0.22, 0.2, 2, t); for (const [r, y0, y1] of far ? [[2.7, 1.5, 7.6], [1.75, 5.6, 12]] : [[2.8, 1.5, 5.2], [2.25, 3.9, 7.7], [1.65, 6.4, 10], [1.05, 8.9, 12]]) tier(k, r, y0, y1, far ? 5 : 8, far); break;
    case Shape.Palm: { const r = rng(9), bend = (y: number): P3 => [0.055 * y * y * 0.12, y, 0]; if (far) k.at(0, 0, 0, 0, () => stem(k, 0.2, 0.13, 8.4, 3), 0, -0.05); else for (let i = 0; i < 3; i++) { const a = bend(i * 2.8 - (i ? 0 : 0.3)), b = bend((i + 1) * 2.8); k.beam(a, b, 0.34 - i * 0.05, C.trunk, { edge: false, skip: 'tb' } as never); } const top = bend(8.4), n = far ? 6 : 9;
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU + r() * 0.3, L = 2.7 + r() * 0.5, up = i % 2 ? 0.9 : 0.35, c = Math.cos(a), q = Math.sin(a), P = (d: number, y: number, w: number): P3 => [top[0] + c * d - q * w, top[1] + y, top[2] + q * d + c * w], A = P(0, 0.05, 0), M = P(L * 0.5, up, 0), E = P(L, up - 1.5, 0), l = P(L * 0.52, up - 0.32, 0.62), m = P(L * 0.52, up - 0.32, -0.62); if (far) { leaf(k, [A, l, m], 0.6, r); leaf(k, [l, E, m], 0.2, r); leaf(k, [A, m, E, l], -0.6, r); } else { leaf(k, [A, l, M], 0.7, r); leaf(k, [l, E, M], 0.4, r); leaf(k, [A, M, m], 0.5, r); leaf(k, [M, E, m], 0.2, r); leaf(k, [A, m, E, l], -0.7, r); } } break; }
    case Shape.Flat: stem(k, 0.22, 0.14, 9.2, t); if (far) rings(k, [[0, 8.6], [3.9, 9.6], [2.6, 11.3], [0, 12]], 5, 5); else { k.beam([0, 7.2, 0], [1.9, 9.4, 0.7], 0.14, C.trunk, { edge: false }); k.beam([0, 6.8, 0], [-1.7, 9.4, -0.8], 0.14, C.trunk, { edge: false }); blob(k, 0, 10.3, 0, 4, 1.65, true, 31, 0.1); } break;
    case Shape.Shrub: if (far) rings(k, [[1, -0.1], [0.75, 1], [0, 1.6]], 5, 5); else blob(k, 0, 0.62, 0, 1.05, 1, false, 3, 0.14); break;
  } return k;
}
