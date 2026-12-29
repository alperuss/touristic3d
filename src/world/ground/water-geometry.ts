/** Water surface of one block and a small map with the distance to the waterline, which drives depth tint, foam and calm edges. */
import { shoreRuns, Surface, type CellInput } from './geometry';
import { fillTri, Mesh, mitres, type MeshData } from './mesh';

export const FAR_SHORE = 60;
export interface ShoreMap { size: number; w: number; d: number; data: Uint8Array /* RG: coded signed distance (+ water), beach share */ }
export interface WaterBlock { mesh: MeshData | null; shore: Float32Array /* waterline segments x0,z0,x1,z1 relative to the block centre */; beach: Uint8Array; map: ShoreMap }

/** 8 bits, finest near the waterline: 12 cm steps at 0, 0.5 m at 60 m */
export const encode = (d: number) => Math.round(Math.sqrt(Math.min(64, Math.max(0, d + 4)) / 64) * 255);
export const GLSL_DECODE = 'float shoreDist( float v ){ return v * v * 64.0 - 4.0; }';

/** lowers the distances in the map to those of the given segments (offset ox,oz); texels keep their side */
export function splat(m: ShoreMap, shore: Float32Array, beach: Uint8Array, ox = 0, oz = 0): boolean {
  const { size: N, w, d, data } = m, tx = w / N, tz = d / N; let hit = false;
  for (let i = 0; i < shore.length; i += 4) {
    const ax = shore[i] + ox + w / 2, az = shore[i + 1] + oz + d / 2, dx = shore[i + 2] - shore[i], dz = shore[i + 3] - shore[i + 1], l2 = dx * dx + dz * dz || 1e-9, R = FAR_SHORE, b = beach[i / 4];
    const i0 = Math.max(0, Math.floor((Math.min(ax, ax + dx) - R) / tx)), i1 = Math.min(N - 1, Math.ceil((Math.max(ax, ax + dx) + R) / tx)), j0 = Math.max(0, Math.floor((Math.min(az, az + dz) - R) / tz)), j1 = Math.min(N - 1, Math.ceil((Math.max(az, az + dz) + R) / tz));
    for (let y = j0; y <= j1; y++) for (let x = i0; x <= i1; x++) {
      const px = (x + 0.5) * tx - ax, pz = (y + 0.5) * tz - az, t = Math.min(1, Math.max(0, (px * dx + pz * dz) / l2)), ex = px - dx * t, ez = pz - dz * t, q = ex * ex + ez * ez; if (q > R * R) continue;
      const o = (y * N + x) * 2, wet = data[o] >= 64, e = encode(wet ? Math.sqrt(q) : -Math.sqrt(q)); if (wet ? e < data[o] : e > data[o]) { data[o] = wet ? Math.max(64, e) : Math.min(63, e); data[o + 1] = b; hit = true; }
    }
  }
  return hit;
}

export function buildWater(cells: CellInput[], cx: number, cz: number, w: number, d: number, size = 512): WaterBlock {
  const seg: number[] = [], bch: number[] = [], G = new Mesh(), wet = new Uint8Array(size * size);
  for (const c of cells) {
    const ox = c.cx - cx, oz = c.cz - cz, { v, index, kind } = c.water, v0 = G.nv;
    for (let i = 0; i < v.length; i += 3) G.vert(v[i] + ox, v[i + 1], v[i + 2] + oz, 0, 1, 0, kind[i / 3] ? 255 : Math.abs(v[i + 1]) < 0.06 ? 0 : 190 /* still, but not the sea */, 0, 0, 0, 0, 0);
    for (let t = 0; t < index.length; t += 3) { const a = index[t], b = index[t + 1], e = index[t + 2], X = (k: number) => v[k * 3] + ox, Z = (k: number) => v[k * 3 + 2] + oz; fillTri(wet, size, w, d, -w / 2, -d / 2, X(a), Z(a), X(b), Z(b), X(e), Z(e), 1); if ((X(b) - X(a)) * (Z(e) - Z(a)) - (Z(b) - Z(a)) * (X(e) - X(a)) > 0) G.tri(v0 + a, v0 + e, v0 + b); else G.tri(v0 + a, v0 + b, v0 + e); }
    if (!c.shore.length) continue;
    for (const r of shoreRuns(c, new Surface(c, 256))) { const M = mitres(r.chain, 1.15), p = r.chain.pts; for (let i = 0; i + 1 < p.length / 2; i++) { const a = r.out[i], b = r.out[i + 1]; seg.push(p[i * 2] + M.x[i] * a + ox, p[i * 2 + 1] + M.z[i] * a + oz, p[i * 2 + 2] + M.x[i + 1] * b + ox, p[i * 2 + 3] + M.z[i + 1] * b + oz); bch.push(r.kind === 'beach' ? 255 : r.kind === 'bank' ? 90 : 0); } }
  }
  const data = new Uint8Array(size * size * 2); for (let i = 0; i < wet.length; i++) data[i * 2] = wet[i] ? 255 : 0;
  const shore = Float32Array.from(seg), beach = Uint8Array.from(bch), map: ShoreMap = { size, w, d, data }; splat(map, shore, beach); return { mesh: G.nx ? G.done() : null, shore, beach, map };
}
