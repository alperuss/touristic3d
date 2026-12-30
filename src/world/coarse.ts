/**
 * Coarse twins of merged meshes. No three.js: runs in the geometry workers. Vertices that fall into the same small cube, carry the same
 * tag (material, colour) and look the same way become one; triangles that collapse are gone. The twin uses the vertices of the original,
 * so it costs an index list only: kerbs, rails, mouldings and posts vanish where they are thinner than a pixel, big faces stay as they are.
 */
export interface Lookup { position: ArrayLike<number>; index: ArrayLike<number>; /** things that may not melt into each other */ tag(v: number): number }

export function coarse(m: Lookup, cell: number, from = 0, to = m.index.length): Uint32Array {
  const I = m.index, P = m.position, n = to - from; let lo = Infinity, hi = -1; for (let i = from; i < to; i++) { const v = I[i]; if (v < lo) lo = v; if (v > hi) hi = v; } if (hi < 0) return new Uint32Array(0);
  let size = 64; while (size < Math.min(n, hi - lo + 1) * 2) size *= 2; const mask = size - 1, table = new Int32Array(size).fill(-1), rep = new Int32Array(hi - lo + 1).fill(-1), k = 1 / cell, K = new Int32Array(size * 4), out = new Uint32Array(n); let o = 0;
  const find = (v: number): number => {
    const r = rep[v - lo]; if (r >= 0) return r; const x = Math.floor(P[v * 3] * k), y = Math.floor(P[v * 3 + 1] * k), z = Math.floor(P[v * 3 + 2] * k), t = m.tag(v) | 0; let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791) ^ Math.imul(t, 1640531513)) >>> 0; h = (h ^ (h >>> 15)) & mask;
    for (;;) { const q = table[h], j = h * 4; if (q < 0) { table[h] = v; K[j] = x; K[j + 1] = y; K[j + 2] = z; K[j + 3] = t; return (rep[v - lo] = v); } if (K[j] === x && K[j + 1] === y && K[j + 2] === z && K[j + 3] === t) return (rep[v - lo] = q); h = (h + 1) & mask; }
  };
  for (let i = from; i < to; i += 3) { const a = find(I[i]), b = find(I[i + 1]), c = find(I[i + 2]); if (a !== b && b !== c && a !== c) { out[o++] = a; out[o++] = b; out[o++] = c; } }
  return out.slice(0, o);
}
/** one vertex for all that are the same in every respect (a millimetre, a shade): strips built piece by piece lose two thirds. `same` = numbers to compare per vertex, `keep` gets the new order */
export function weld(n: number, index: ArrayLike<number>, words: number, same: (v: number, out: Int32Array) => void): { index: Uint32Array; from: Uint32Array } {
  let size = 64; while (size < n * 2) size *= 2; const mask = size - 1, table = new Int32Array(size).fill(-1), K = new Int32Array(n * words), w = new Int32Array(words), to = new Uint32Array(n), from = new Uint32Array(n); let m = 0;
  for (let v = 0; v < n; v++) {
    same(v, w); let h = 2166136261; for (let i = 0; i < words; i++) h = Math.imul(h ^ w[i], 16777619); h = (h ^ (h >>> 13)) & mask;
    for (;;) { const q = table[h]; if (q < 0) { table[h] = m; K.set(w, m * words); from[m] = v; to[v] = m++; break; } let i = 0; while (i < words && K[q * words + i] === w[i]) i++; if (i === words) { to[v] = q; break; } h = (h + 1) & mask; }
  }
  return { index: Uint32Array.from(index as Uint32Array, (v) => to[v]), from: from.slice(0, m) };
}
/** six directions, enough to keep the two sides of a thin wall apart */
export const facing = (x: number, y: number, z: number) => { const a = Math.abs(x), b = Math.abs(y), c = Math.abs(z); return b >= a && b >= c ? (y < 0 ? 1 : 0) : a >= c ? (x < 0 ? 3 : 2) : z < 0 ? 5 : 4; };

/** index lists one behind the other, finest first: level k is index[cuts[k]..cuts[k + 1]] */
export interface Levels { index: Uint16Array | Uint32Array; cuts: number[] }
export function stack(list: ArrayLike<number>[], vertices: number): Levels {
  const cuts = [0]; for (const l of list) cuts.push(cuts[cuts.length - 1] + l.length); const index = vertices < 65536 ? new Uint16Array(cuts[cuts.length - 1]) : new Uint32Array(cuts[cuts.length - 1]); list.forEach((l, i) => index.set(l, cuts[i])); return { index, cuts };
}
export interface Piece extends Levels { box: [number, number, number, number, number, number] }
/** triangles sorted into squares of about `size` metres, each with its coarse twins; small meshes stay whole, because a draw call costs more than their triangles */
export function pieces(m: Lookup, size: number, whole: number, cells: number[]): Piece[] {
  const I = m.index, P = m.position, n = I.length / 3; if (!n) return []; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let i = 0; i < I.length; i++) { const v = I[i] * 3, x = P[v], z = P[v + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const nx = n < whole ? 1 : Math.max(1, Math.round((x1 - x0) / size)), nz = n < whole ? 1 : Math.max(1, Math.round((z1 - z0) / size)), sets: number[][] = Array.from({ length: nx * nz }, () => []), kx = nx / (x1 - x0 + 1e-3), kz = nz / (z1 - z0 + 1e-3);
  for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3; sets[Math.min(nz - 1, Math.floor((P[a + 2] - z0) * kz)) * nx + Math.min(nx - 1, Math.floor((P[a] - x0) * kx))].push(I[t], I[t + 1], I[t + 2]); }
  return sets.filter((s) => s.length).map((s) => {
    const b: Piece['box'] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (const v of s) for (let k = 0; k < 3; k++) { const q = P[v * 3 + k]; if (q < b[k]) b[k] = q; if (q > b[k + 3]) b[k + 3] = q; }
    return { ...stack([s, ...cells.map((c) => coarse({ ...m, index: s }, c))], P.length / 3), box: b };
  });
}
