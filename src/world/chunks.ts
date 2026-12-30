/** Cuts a mesh that covers a whole block into squares, so that the view and the shadow only draw the part they see. */
import * as THREE from 'three';

/** triangles of `g` sorted into squares of about `size` metres; all pieces share the vertex data. Small meshes stay whole: a draw call costs more than their triangles */
export function chunks(g: THREE.BufferGeometry, size: number, whole = 8000): THREE.BufferGeometry[] {
  const ix = g.index, p = g.attributes.position; if (!ix || ix.count < whole * 3) return [g];
  const I = ix.array, P = p.array, S = p.itemSize, n = I.length / 3; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < P.length; i += S) { const x = P[i], z = P[i + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const nx = Math.max(1, Math.round((x1 - x0) / size)), nz = Math.max(1, Math.round((z1 - z0) / size)); if (nx * nz < 2) return [g];
  const of = new Uint16Array(n), count = new Uint32Array(nx * nz + 1), kx = nx / (x1 - x0 + 1e-6), kz = nz / (z1 - z0 + 1e-6);
  for (let t = 0; t < n; t++) { const a = I[t * 3] * S, c = Math.floor((P[a + 2] - z0) * kz) * nx + Math.floor((P[a] - x0) * kx); of[t] = c; count[c + 1]++; }
  const out: THREE.BufferGeometry[] = [], sets = Array.from({ length: nx * nz }, (_, c) => new (I.constructor as Uint32ArrayConstructor)(count[c + 1] * 3)), at = new Uint32Array(nx * nz);
  for (let t = 0; t < n; t++) { const c = of[t], o = at[c]; sets[c][o] = I[t * 3]; sets[c][o + 1] = I[t * 3 + 1]; sets[c][o + 2] = I[t * 3 + 2]; at[c] = o + 3; }
  for (const s of sets) if (s.length) out.push(part(g, s)); return out;
}
/** a view on the same vertices with its own triangles and its own bounds */
export function part(g: THREE.BufferGeometry, index: Uint16Array | Uint32Array): THREE.BufferGeometry {
  const q = new THREE.BufferGeometry(), P = g.attributes.position.array, S = g.attributes.position.itemSize, b = new THREE.Box3(); for (const [k, a] of Object.entries(g.attributes)) q.setAttribute(k, a);
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < index.length; i++) { const a = index[i] * S, x = P[a], y = P[a + 1], z = P[a + 2]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  b.min.set(x0, y0, z0); b.max.set(x1, y1, z1); q.setIndex(new THREE.BufferAttribute(index, 1)); q.boundingBox = b; q.boundingSphere = b.getBoundingSphere(new THREE.Sphere()); return q;
}
