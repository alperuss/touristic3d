/**
 * Streets and tracks are built with cuttings and banks; an elevation model with 25-30 m pixels knows nothing of them, and a tram
 * would climb 20 %. The terrain nodes under every street and surface track are moved, as little as possible, until the slope along
 * the way (and across it) is one that vehicles can take. A hill that asks for more keeps its height: every node moves by a few metres at most.
 * Between towers the model is mostly roofs (dem.doubt): there the street is trusted, not the model, and nodes may move much further.
 * Nodes on the block border stay as they are, so both neighbours agree.
 */
import type { BlockContext } from './context';
import { Place, placeEdges } from './decks';

/** steepest wanted slope and greatest change of the land in metres per class of way */
const WAY: Record<string, [number, number]> = { motorway: [0.05, 3.5], trunk: [0.06, 3.5], primary: [0.075, 3.2], secondary: [0.09, 3], tertiary: [0.1, 2.8], residential: [0.12, 2.5], unclassified: [0.12, 2.5], living_street: [0.12, 2.2], pedestrian: [0.1, 2], service: [0.14, 1.8] };
const RAIL: Record<string, [number, number]> = { tram: [0.05, 4.5], light_rail: [0.04, 4.5], funicular: [1, 0] /* and cable cars take the hill as it is */ }, TRACK: [number, number] = [0.025, 5];
const STEP = 9;

export function gradeTerrain(ctx: BlockContext): void {
  const { rect, dem } = ctx, n = dem.n, H = dem.land, N = n * n, place = placeEdges(ctx), sx = (rect.x1 - rect.x0) / (n - 1), sz = (rect.z1 - rect.z0) / (n - 1), cap = new Float32Array(N);
  // constraints: two points of a way, each hangs on the three nodes of its triangle
  const id: number[] = [], wt: number[] = [], lim: number[] = [], P = [0, 0, 0], Q = [0, 0, 0];
  const node = (x: number, z: number, o: number[]) => { const fx = Math.min(Math.max((x - rect.x0) / sx, 0), n - 1.0001), fz = Math.min(Math.max((z - rect.z0) / sz, 0), n - 1.0001), ix = fx | 0, iz = fz | 0, u = fx - ix, v = fz - iz, i = iz * n + ix; o[0] = i; o[1] = u >= v ? i + 1 : i + n; o[2] = i + n + 1; const a = 1 - Math.max(u, v), c = Math.min(u, v); return [a, 1 - a - c, c]; };
  const inside = (x: number, z: number) => x > rect.x0 && x < rect.x1 && z > rect.z0 && z < rect.z1;
  const tie = (ax: number, az: number, bx: number, bz: number, g: number, c: number) => {
    if (!inside(ax, az) || !inside(bx, bz)) return; const a = node(ax, az, P), b = node(bx, bz, Q), l = Math.hypot(bx - ax, bz - az); if (l < 1) return;
    for (let k = 0; k < 3; k++) { id.push(P[k]); wt.push(-a[k]); } for (let k = 0; k < 3; k++) { id.push(Q[k]); wt.push(b[k]); } lim.push(g * l); for (let k = 0; k < 3; k++) { if (a[k] > 0.02) cap[P[k]] = Math.max(cap[P[k]], c); if (b[k] > 0.02) cap[Q[k]] = Math.max(cap[Q[k]], c); }
  };
  for (const e of ctx.edges) {
    if (e.kind === 'water' || place.get(e.id) !== Place.Land) continue; const w = e.kind === 'rail' ? RAIL[e.cls] ?? TRACK : e.car || e.cls === 'pedestrian' ? WAY[e.cls] ?? WAY.service : undefined; if (!w || !w[1]) continue;
    const p = e.pts, hw = Math.max(3, e.hw); let px = p[0], pz = p[1], left = STEP; // even steps along the whole edge, corners are cut
    const go = (x: number, z: number) => { const l = Math.hypot(x - px, z - pz); if (l < 2) return; tie(px, pz, x, z, w[0], w[1]); const nx = (-(z - pz) / l) * hw, nz = ((x - px) / l) * hw, mx = (x + px) / 2, mz = (z + pz) / 2; tie(mx - nx, mz - nz, mx + nx, mz + nz, 0.06, w[1]); px = x; pz = z; };
    for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], l = Math.hypot(dx, dz); let s = 0; while (l - s > left) { s += left; left = STEP; go(p[i - 2] + (dx * s) / l, p[i - 1] + (dz * s) / l); } left -= l - s; } go(p[p.length - 2], p[p.length - 1]);
  }
  const m = lim.length; if (!m) return;
  const I = Int32Array.from(id), W = Float32Array.from(wt), D = new Float32Array(N), lo = new Float32Array(N), hi = new Float32Array(N), way = new Uint8Array(N);
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) { // the correction fades out towards the border and never drowns a quay
    const i = z * n + x, k = Math.min(1, Math.min(x, z, n - 1 - x, n - 1 - z) / 3) * (dem.pin[i] ? 0 : 1); way[i] = cap[i] > 0 ? 1 : 0; hi[i] = cap[i] > 0 ? Math.min(16, cap[i] + 1.1 * dem.doubt[i]) * k : 0; lo[i] = Math.max(-hi[i], Math.min(0, dem.water[i] + 0.6 - H[i]));
  }
  const moved = new Int16Array(N); // round in which a node last moved: a way whose nodes have come to rest need not be looked at again
  for (let round = 0; round < 140; round++) {
    let worst = 0; const back = round & 1;
    for (let c = 0; c < m; c++) {
      const o = (back ? m - 1 - c : c) * 6; if (round > 1 && moved[I[o]] < round - 1 && moved[I[o + 1]] < round - 1 && moved[I[o + 2]] < round - 1 && moved[I[o + 3]] < round - 1 && moved[I[o + 4]] < round - 1 && moved[I[o + 5]] < round - 1) continue; let s = 0, q = 0; for (let k = o; k < o + 6; k++) { const i = I[k]; s += W[k] * (H[i] + D[i]); }
      const over = s > 0 ? s - lim[o / 6] : s + lim[o / 6]; if (s > 0 ? over <= 0.01 : over >= -0.01) continue;
      for (let k = o; k < o + 6; k++) { const i = I[k]; if (hi[i] > 0) q += W[k] * W[k]; } if (q < 1e-4) continue; const f = (over / Math.max(q, 0.25)) * 0.7;
      for (let k = o; k < o + 6; k++) { const i = I[k]; if (!(hi[i] > 0)) continue; const d = Math.min(hi[i], Math.max(lo[i], D[i] - f * W[k])); if (d === D[i]) continue; worst = Math.max(worst, Math.abs(d - D[i])); D[i] = d; moved[i] = round; }
    }
    if (worst < 0.02) break;
  }
  // the lots beside the street follow, less and less
  for (let round = 0; round < 14; round++) for (let z = 1; z < n - 1; z++) for (let x = 1; x < n - 1; x++) { const i = z * n + x; if (way[i] || dem.pin[i]) continue; const v = 0.225 * (D[i - 1] + D[i + 1] + D[i - n] + D[i + n]); D[i] = Math.min(Math.max(v, Math.min(0, dem.water[i] + 0.6 - H[i])), 5 + dem.doubt[i]); }
  for (let i = 0; i < N; i++) H[i] += D[i];
}
