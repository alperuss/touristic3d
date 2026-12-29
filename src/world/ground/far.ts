/** Far ground of one cell: the bare terrain lattice with one baked map. A fixed ~1200 triangles, no shimmer, seen from the air. */
import { GRID, Mark, Mat } from '../../contracts';
import { NONE, shoreRuns, Surface, type CellInput } from './geometry';
import { CrossStyle, isRaised, LIFT, palette, Sx, type GroundLook } from './look';
import { Mesh, type MeshData } from './mesh';

export interface FarGround { mesh: MeshData; tex: Uint8Array /* RGBA, a = land */; size: number }
const S2L = Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const L2S = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055));
/** ids 100+ are painted over the ground materials */
const PAINT = 100, SHADE = 128;
export function bakeMap(c: CellInput, s: Surface, look: GroundLook, size: number): Uint8Array {
  const N = s.N, k = N / size, ras = s.ras.slice(), kx = N / c.w, kz = N / c.d, set = (x: number, z: number, v: number, or = false) => { const i = Math.floor((x + c.w / 2) * kx), j = Math.floor((z + c.d / 2) * kz); if (i < 0 || j < 0 || i >= N || j >= N) return; const q = j * N + i; if (ras[q] === NONE) return; if (or) { if (ras[q] < PAINT) ras[q] |= SHADE; } else ras[q] = v; };
  const line = (x0: number, z0: number, x1: number, z1: number, v: number, or = false) => { const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(l * kx * 1.2)); for (let i = 0; i <= n; i++) set(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n, v, or); };
  const B = c.buildings; for (let r = 0; r < B.ringV.length - 1; r++) for (let i = B.ringV[r], e = B.ringV[r + 1]; i < e; i++) { const j = i + 1 < e ? i + 1 : B.ringV[r], x0 = B.v[i * 2], z0 = B.v[i * 2 + 1], x1 = B.v[j * 2], z1 = B.v[j * 2 + 1], l = Math.hypot(x1 - x0, z1 - z0) || 1, o = 0.4, nx = ((z1 - z0) / l) * o, nz = (-(x1 - x0) / l) * o; line(x0 + nx, z0 + nz, x1 + nx, z1 + nz, 0, true); }
  if (k >= 2 || N >= 512) {
    for (let i = 0; i < c.marks.length; i += 4) { const m = c.markKind[i / 4]; if (m === Mark.BusBox) continue; const x0 = c.marks[i], z0 = c.marks[i + 1], x1 = c.marks[i + 2], z1 = c.marks[i + 3]; if (m === Mark.Dashed) { const l = Math.hypot(x1 - x0, z1 - z0), P = look.dash[0] + look.dash[1]; for (let a = 0; a < l; a += P) { const f = a / l, g = Math.min(1, (a + look.dash[0]) / l); line(x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, x0 + (x1 - x0) * g, z0 + (z1 - z0) * g, PAINT); } } else line(x0, z0, x1, z1, look.yellow && m !== Mark.EdgeSolid && m !== Mark.StopLine ? PAINT + 1 : PAINT); }
    const X = c.crossings; for (let i = 0; i < X.length; i += 6) { const dx = Math.sin(X[i + 2]), dz = -Math.cos(X[i + 2]), L = X[i + 3], h = X[i + 4] / 2, st = X[i + 5] === 1 ? look.signal : look.zebra; if (st >= CrossStyle.Lines) for (const e of [-h, h]) line(X[i] - dx * L / 2 - dz * e, X[i + 1] - dz * L / 2 + dx * e, X[i] + dx * L / 2 - dz * e, X[i + 1] + dz * L / 2 + dx * e, PAINT); else for (let a = -L / 2 + 0.5; a < L / 2 - 0.2; a += 1) line(X[i] + dx * a - dz * h, X[i + 1] + dz * a + dx * h, X[i] + dx * a + dz * h, X[i + 1] + dz * a - dx * h, PAINT); }
  }
  const P = palette(look), col = new Float32Array(256 * 3), put = (i: number, hex: number, f = 1) => { col[i * 3] = S2L[(hex >> 16) & 255] * f; col[i * 3 + 1] = S2L[(hex >> 8) & 255] * f; col[i * 3 + 2] = S2L[hex & 255] * f; };
  // mean factors of the near shader, so that both levels meet at the same brightness
  const mean: Record<number, number> = { [Mat.Sidewalk]: 0.94, [Mat.Cobble]: 0.88, [Mat.Plaza]: 0.94, [Mat.Quay]: 0.95, [Mat.Wood]: 0.8, [Mat.Ballast]: 0.92, [Mat.Rock]: 0.8 };
  for (let m = 0; m < Mat.Count; m++) { put(m, P[m], mean[m] ?? 1); put(m | SHADE, P[m], (mean[m] ?? 1) * 0.72); } put(PAINT, 0xc9c8c2, 0.9); put(PAINT + 1, 0xd0a040, 0.85);
  const out = new Uint8Array(size * size * 4), edge: [number, number, number] = [S2L[0x8a], S2L[0x82], S2L[0x72]];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let r = 0, g = 0, b = 0, a = 0; for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) { const v = ras[(y * k + j) * N + x * k + i]; if (v === NONE) continue; r += col[v * 3]; g += col[v * 3 + 1]; b += col[v * 3 + 2]; a++; }
    const o = (y * size + x) * 4, q = a || 1; out[o] = L2S(a ? r / q : edge[0]); out[o + 1] = L2S(a ? g / q : edge[1]); out[o + 2] = L2S(a ? b / q : edge[2]); out[o + 3] = Math.round((a * 255) / (k * k));
  }
  return out;
}
export function buildFar(c: CellInput, look: GroundLook, size: number): FarGround {
  const s = new Surface(c, Math.min(1024, size >= 512 ? 1024 : size * 4)), n = GRID + 1, G = new Mesh(), nr = [0, 1, 0], id = new Int32Array(n * n).fill(-1);
  const at = (i: number, j: number) => { const k = j * n + i; if (id[k] < 0) { const x = -c.w / 2 + i * s.lat.sx, z = -c.d / 2 + j * s.lat.sz; s.lat.normal(x, z, nr); id[k] = G.vert(x, c.height[k] + LIFT * 0.5, z, nr[0], nr[1], nr[2], 0, 0, 0, 0, i / GRID, j / GRID); } return id[k]; };
  for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
    let land = false; for (let b = 0; b <= 6 && !land; b++) for (let a = 0; a <= 6; a++) if (s.mat(-c.w / 2 + (i + a / 6) * s.lat.sx * 0.9999 + 0.01, -c.d / 2 + (j + b / 6) * s.lat.sz * 0.9999 + 0.01) !== NONE) { land = true; break; }
    if (land) { const p = at(i, j), q = at(i + 1, j), r = at(i + 1, j + 1), t = at(i, j + 1); G.tri(p, r, q); G.tri(p, t, r); }
  }
  // plain walls and slopes along the water; info.x marks them
  for (const r of shoreRuns(c, s)) { const p = r.chain.pts, lift = isRaised(r.mat) ? LIFT : 0; for (let i = 0; i + 1 < p.length / 2; i++) { const x0 = p[i * 2], z0 = p[i * 2 + 1], x1 = p[i * 2 + 2], z1 = p[i * 2 + 3], l = Math.hypot(x1 - x0, z1 - z0) || 1, nx = (z1 - z0) / l, nz = -(x1 - x0) / l, o0 = r.out[i], o1 = r.out[i + 1]; G.face([x0 - nx * 0.6, r.top[i] + lift, z0 - nz * 0.6, x1 - nx * 0.6, r.top[i + 1] + lift, z1 - nz * 0.6, x1 + nx * o1, r.water[i + 1] - 1, z1 + nz * o1, x0 + nx * o0, r.water[i] - 1, z0 + nz * o0], [r.kind === 'wall' ? Sx.Wall : r.kind === 'beach' ? Mat.Sand : Sx.Bank], [0, 0, 0, 0, 0, 0, 0, 0]); } }
  return { mesh: G.done(), tex: bakeMap(c, s, look, size), size };
}
