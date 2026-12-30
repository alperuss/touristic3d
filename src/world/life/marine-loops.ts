/**
 * Where boats can go in one block. Pure geometry (runs in a worker and in Node): the water triangles are painted into a
 * bitmap, the distance to the land gives lanes that follow every shore at a fixed offset. A lane is a contour of that
 * distance field, so it is closed by nature, never touches land, turns round at the block border, and runs down one side of
 * a river and back along the other. Three widths are treated in turn: open water, rivers, canals.
 */
import { clamp, hash2, lerp, smooth } from '../../core/math';

export type LaneClass = 'sea' | 'river' | 'canal' | 'pond';
export interface MarineInput {
  key: number; x0: number; z0: number; x1: number; z1: number;
  water: { cx: number; cz: number; v: Float32Array /* xyz */; index: Uint32Array; kind: Uint8Array }[];
  /** water on the LEFT, relative to the cell centre */
  shore: { cx: number; cz: number; v: Float32Array }[];
  bridges: { pts: number[]; width: number; thickness: number; span: number }[];
  /** ferry lines, xyz.. */
  ferry: Float32Array[];
}
export interface Lane { pts: Float32Array /* xyz.., closed */; cls: LaneClass; clear: number /* free height under the lowest bridge, m */; room: number /* sideways, m */; wide: number /* half width of the water, m */ }
export interface Berth { x: number; y: number; z: number; nx: number; nz: number /* away from the quay */; heading: number; cls: LaneClass; room: number /* free water off the quay, m */ }
export interface MarinePlan {
  key: number; lanes: Lane[]; berths: Berth[];
  /** pieces of ferry line with enough water on both sides */
  ferry: Float32Array[];
  /** deep, quiet places for a ship at anchor: x,y,z,half width */
  anchor: number[];
  /** points of open shores, xyz.., for the gulls */
  coast: Float32Array;
}

const N = 512;
/** exact squared distance transform of one line (Felzenszwalb), in place */
function edt1(f: Float32Array, n: number, at: number, step: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  for (let i = 0; i < n; i++) d[i] = f[at + i * step]; let k = 0; v[0] = 0; z[0] = -1e12; z[1] = 1e12;
  for (let q = 1; q < n; q++) { let s: number; for (;;) { const p = v[k]; s = (d[q] + q * q - d[p] - p * p) / (2 * q - 2 * p); if (s <= z[k] && k > 0) k--; else break; } if (s <= z[k]) { v[k] = q; z[k + 1] = 1e12; } else { k++; v[k] = q; z[k] = s; z[k + 1] = 1e12; } }
  k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; f[at + q * step] = (q - p) ** 2 + d[p]; }
}
/** metres to the nearest cell where land(i); half a cell on the safe side */
function toLand(land: (i: number) => boolean, s: number): Float32Array {
  const f = new Float32Array(N * N), d = new Float32Array(N), v = new Int32Array(N), z = new Float32Array(N + 1); let any = false; for (let i = 0; i < N * N; i++) { if (land(i)) any = true; else f[i] = 1e7; }
  if (!any) return f.fill(4000); for (let x = 0; x < N; x++) edt1(f, N, x, N, d, v, z); for (let y = 0; y < N; y++) edt1(f, N, y * N, 1, d, v, z);
  for (let i = 0; i < f.length; i++) f[i] = f[i] ? Math.max(0.01, Math.min(4000, Math.sqrt(f[i]) * s - s * 0.5)) : 0; return f;
}
/** closed contours of a field that is 0 along the edge of the grid, in grid units */
function contours(D: Float32Array, lv: number): number[][] {
  const next = new Map<number, number>(), id = (x: number, y: number, v: number) => (y * N + x) * 2 + v, out: number[][] = [];
  for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) {
    const i = y * N + x, a = D[i] > lv, b = D[i + 1] > lv, c = D[i + N + 1] > lv, d = D[i + N] > lv, k = +a | (+b << 1) | (+c << 2) | (+d << 3); if (!k || k === 15) continue;
    const T = id(x, y, 0), R = id(x + 1, y, 1), B = id(x, y + 1, 0), L = id(x, y, 1), go = (p: number, q: number) => next.set(p, q); // the inside stays on one hand
    if (k === 1) go(L, T); else if (k === 2) go(T, R); else if (k === 3) go(L, R); else if (k === 4) go(R, B); else if (k === 5) { go(L, T); go(R, B); } else if (k === 6) go(T, B); else if (k === 7) go(L, B); else if (k === 8) go(B, L); else if (k === 9) go(B, T); else if (k === 10) { go(T, R); go(B, L); } else if (k === 11) go(B, R); else if (k === 12) go(R, L); else if (k === 13) go(R, T); else go(T, L);
  }
  while (next.size) {
    const s = next.keys().next().value as number, r: number[] = []; let e: number | undefined = s;
    while (e !== undefined) { const q: number | undefined = next.get(e); if (q === undefined) break; next.delete(e); const i = e >> 1, x = i % N, y = (i / N) | 0, w = e & 1 ? N : 1, t = (lv - D[i]) / (D[i + w] - D[i] || 1e-6); r.push(e & 1 ? x : x + t, e & 1 ? y + t : y); e = q; }
    if (r.length > 12) out.push(r);
  }
  return out;
}

export function planMarine(o: MarineInput): MarinePlan {
  const plan: MarinePlan = { key: o.key, lanes: [], berths: [], ferry: [], anchor: [], coast: new Float32Array() }, sx = (o.x1 - o.x0) / N, sz = (o.z1 - o.z0) / N, s = (sx + sz) / 2, wet = new Uint8Array(N * N), lev = new Float32Array(N * N), flow = new Uint8Array(N * N);
  // --- bitmap of the water as it is drawn, with its level ---
  for (const w of o.water) for (let t = 0; t < w.index.length; t += 3) {
    const g = (k: number) => { const i = w.index[t + k] * 3; return [(w.v[i] + w.cx - o.x0) / sx - 0.5, (w.v[i + 2] + w.cz - o.z0) / sz - 0.5, w.v[i + 1]]; }, p = [g(0), g(1), g(2)], y0 = Math.max(0, Math.ceil(Math.min(p[0][1], p[1][1], p[2][1]))), y1 = Math.min(N - 1, Math.floor(Math.max(p[0][1], p[1][1], p[2][1]))), Y = (p[0][2] + p[1][2] + p[2][2]) / 3, fl = w.kind[w.index[t]];
    for (let y = y0; y <= y1; y++) { let a = 1e9, b = -1e9; for (let k = 0; k < 3; k++) { const u = p[k], v = p[(k + 1) % 3]; if (u[1] <= y === v[1] <= y) continue; const x = u[0] + ((y - u[1]) / (v[1] - u[1])) * (v[0] - u[0]); if (x < a) a = x; if (x > b) b = x; } for (let x = Math.max(0, Math.ceil(a - 1e-4)), e = Math.min(N - 1, Math.floor(b + 1e-4)); x <= e; x++) { wet[y * N + x] = 1; lev[y * N + x] = Y; flow[y * N + x] = fl; } }
  }
  // --- bodies of water ---
  const comp = new Int32Array(N * N).fill(-1), body: { n: number; edge: boolean; flow: number }[] = [], st: number[] = [];
  for (let i = 0; i < N * N; i++) { if (!wet[i] || comp[i] >= 0) continue; const q = { n: 0, edge: false, flow: 0 }, c = body.push(q) - 1; st.push(i); comp[i] = c; while (st.length) { const k = st.pop()!, x = k % N, y = (k / N) | 0; q.n++; q.flow += flow[k]; if (!x || !y || x === N - 1 || y === N - 1) q.edge = true; if (x && wet[k - 1] && comp[k - 1] < 0) { comp[k - 1] = c; st.push(k - 1); } if (x < N - 1 && wet[k + 1] && comp[k + 1] < 0) { comp[k + 1] = c; st.push(k + 1); } if (y && wet[k - N] && comp[k - N] < 0) { comp[k - N] = c; st.push(k - N); } if (y < N - 1 && wet[k + N] && comp[k + N] < 0) { comp[k + N] = c; st.push(k + N); } } }
  const area = body.map((b) => b.n * sx * sz), pond = body.map((b, i) => area[i] < 180000 && b.flow < b.n * 0.5), dead = body.map((b, i) => area[i] < (pond[i] ? 35000 : b.edge ? 2500 : 12000)); // garden pools and fountains stay empty
  for (let i = 0; i < N * N; i++) if (wet[i] && dead[comp[i]]) wet[i] = 0;
  if (!wet.some((v) => v)) return plan;
  const X = (gx: number) => o.x0 + (gx + 0.5) * sx, Z = (gy: number) => o.z0 + (gy + 0.5) * sz, cell = (x: number, z: number) => { const i = Math.floor((x - o.x0) / sx), j = Math.floor((z - o.z0) / sz); return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i; }, border = (i: number) => { const x = i % N, y = (i / N) | 0; return Math.min(x, y, N - 1 - x, N - 1 - y) * s; };
  const S = (F: Float32Array, x: number, z: number) => { const u = clamp((x - o.x0) / sx - 0.5, 0, N - 1.001), v = clamp((z - o.z0) / sz - 0.5, 0, N - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * N + i; return lerp(lerp(F[k], F[k + 1], a), lerp(F[k + N], F[k + N + 1], a), b); };
  const D0 = toLand((i) => !wet[i], s), levelAt = (x: number, z: number) => { const i = cell(x, z); return i >= 0 && wet[i] ? lev[i] : NaN; };

  // --- bridges: free height, and the opening that boats use ---
  const spans = o.bridges.map((b) => {
    const n = b.pts.length / 3, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(b.pts[i * 3] - b.pts[i * 3 - 3], b.pts[i * 3 + 2] - b.pts[i * 3 - 1])); const L = cum[n - 1], at = (q: number) => { let i = 1; while (i < n - 1 && cum[i] < q) i++; const t = clamp((q - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), 0, 1), k = i * 3; return [lerp(b.pts[k - 3], b.pts[k], t), lerp(b.pts[k - 2], b.pts[k + 1], t), lerp(b.pts[k - 1], b.pts[k + 2], t)]; };
    let clear = 1e9, a = -1, best = 0, mid = L / 2; for (let q = 0; q <= L + 3; q += 3) { const p = at(Math.min(q, L)), y = levelAt(p[0], p[2]), w = !Number.isNaN(y) && q <= L; if (w) { if (a < 0) a = q; } else if (a >= 0) { if (q - a > best) { best = q - a; mid = (a + q) / 2; } a = -1; } }
    if (best) { const p = at(mid), y = levelAt(p[0], p[2]); clear = p[1] - b.thickness - (Number.isNaN(y) ? 0 : y); }
    const bays = Math.max(1, Math.ceil(L / Math.max(9, Math.min(44, b.span || 24) + 0.5))), bay = L / bays, gate = (Math.round(mid / bay - 0.5) + 0.5) * bay; // same spacing of the piers as in the bridge model
    return { ...b, L, at, cum, clear, over: best, gate: clamp(gate, 0, L), bay, half: Math.max((b.span || 24) / 2 - 12, 0), mid };
  }).filter((b) => b.over > 4);
  const block = (land: Uint8Array, minClear: number, all: boolean) => { for (const b of spans) { if (!all && b.clear >= minClear) continue; const w = b.width / 2 + 7; for (let q = 0; q < b.L; q += s * 0.7) { if (b.clear >= minClear && Math.abs(q - b.mid) < b.half) continue; const p = b.at(q), rr = Math.ceil(w / s), i0 = Math.floor((p[0] - o.x0) / sx), j0 = Math.floor((p[2] - o.z0) / sz); for (let j = Math.max(0, j0 - rr); j <= Math.min(N - 1, j0 + rr); j++) for (let i = Math.max(0, i0 - rr); i <= Math.min(N - 1, i0 + rr); i++) if (Math.hypot(i - i0, j - j0) * s <= w) land[j * N + i] = 1; } } };

  // --- lanes ---
  const addLane = (F: Float32Array, c: number[], lv: number, cls: LaneClass, wide: number, minLen: number) => {
    let n = c.length / 2; const x: number[] = [], z: number[] = []; let len = 0; const px = c.filter((_, i) => !(i & 1)).map(X), pz = c.filter((_, i) => i & 1).map(Z); for (let i = 0; i < n; i++) len += Math.hypot(px[(i + 1) % n] - px[i], pz[(i + 1) % n] - pz[i]); if (len < minLen) return;
    const step = clamp(lv * 0.2, 2, 12), m = Math.max(12, Math.round(len / step)); let acc = 0, want = 0; for (let i = 0; i < n && x.length < m; i++) { const l = Math.hypot(px[(i + 1) % n] - px[i], pz[(i + 1) % n] - pz[i]); while (want <= acc + l && x.length < m) { const t = (want - acc) / (l || 1); x.push(lerp(px[i], px[(i + 1) % n], t)); z.push(lerp(pz[i], pz[(i + 1) % n], t)); want += len / m; } acc += l; } n = x.length; if (n < 12) return;
    const relax = (k: number) => { for (let q = 0; q < k; q++) { const u = x.slice(), v = z.slice(); for (let i = 0; i < n; i++) { const a = (i + n - 1) % n, b = (i + 1) % n; x[i] = u[i] * 0.4 + (u[a] + u[b]) * 0.3; z[i] = v[i] * 0.4 + (v[a] + v[b]) * 0.3; } } }, safe = (min: number) => { for (let i = 0; i < n; i++) for (let k = 0; k < 6; k++) { const d = S(F, x[i], z[i]); if (d >= min) break; const gx = S(F, x[i] + s * 1.5, z[i]) - S(F, x[i] - s * 1.5, z[i]), gz = S(F, x[i], z[i] + s * 1.5) - S(F, x[i], z[i] - s * 1.5), g = Math.hypot(gx, gz) || 1; x[i] += gx / g * (min - d + 0.5); z[i] += gz / g * (min - d + 0.5); } };
    relax(cls === 'canal' ? 6 : 14); safe(lv * 0.8); relax(3); safe(lv * 0.7);
    // through the bridges: both directions close up and take the middle opening
    let clear = 99; if (cls !== 'sea') for (const b of spans) for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = x[i], az = z[i], dx = x[j] - ax, dz = z[j] - az; let hit = -1; for (let k = 1; k < b.cum.length && hit < 0; k++) { const q = k * 3, ux = b.pts[q - 3], uz = b.pts[q - 1], ex = b.pts[q] - ux, ez = b.pts[q + 2] - uz, det = dx * ez - dz * ex; if (Math.abs(det) < 1e-6) continue; const t = ((ux - ax) * ez - (uz - az) * ex) / det, w = ((ux - ax) * dz - (uz - az) * dx) / det; if (t >= 0 && t < 1 && w >= 0 && w <= 1) hit = b.cum[k - 1] + w * (b.cum[k] - b.cum[k - 1]); } if (hit < 0) continue;
      clear = Math.min(clear, b.clear); const to = b.at(clamp(b.gate + Math.sign(hit - b.gate) * Math.min(3.6, b.bay * 0.2), 0, b.L)), ox = to[0] - ax, oz = to[2] - az, off = Math.hypot(ox, oz), R = clamp(off * 3, 30, 110); if (off < 1.5 || off > lv * 1.6 || b.bay < 9) continue;
      for (const dir of [1, -1]) { let q = 0; for (let k = dir > 0 ? 0 : 1; k < n / 3 && q < R; k++) { const e = (((i + dir * k) % n) + n) % n, f = (((i + dir * (k + 1)) % n) + n) % n, w = 1 - smooth(clamp((q - b.width * 0.5) / Math.max(1, R - b.width * 0.5), 0, 1)), l = Math.hypot(x[f] - x[e], z[f] - z[e]); if (w <= 0) break; const nx = x[e] + ox * w, nz = z[e] + oz * w; if (S(F, nx, nz) > Math.min(2.5, lv * 0.5)) { x[e] = nx; z[e] = nz; } q += l; } }
    }
    relax(2);
    // keep right: the shore is on the starboard side
    let side = 0; for (let i = 0; i < n; i += 3) { const j = (i + 1) % n, dx = x[j] - x[i], dz = z[j] - z[i], l = Math.hypot(dx, dz) || 1; side += S(F, x[i] - dz / l * s * 2, z[i] + dx / l * s * 2) - S(F, x[i] + dz / l * s * 2, z[i] - dx / l * s * 2); } if (side > 0) { x.reverse(); z.reverse(); }
    const y = x.map((_, i) => levelAt(x[i], z[i])); let last = y.find((v) => !Number.isNaN(v)) ?? 0; for (let i = 0; i < n; i++) if (Number.isNaN(y[i])) y[i] = last; else last = y[i]; for (let q = 0; q < 4; q++) { const u = y.slice(); for (let i = 0; i < n; i++) y[i] = (u[(i + n - 1) % n] + u[i] + u[(i + 1) % n]) / 3; }
    const p = new Float32Array((n + 1) * 3); for (let i = 0; i <= n; i++) p.set([x[i % n], y[i % n], z[i % n]], i * 3); plan.lanes.push({ pts: p, cls, clear, room: Math.max(0, lv * 0.7 - 3), wide });
  };
  /** typical half width of the water along a contour: the deepest point within reach of each sample, then the median */
  const widest = (F: Float32Array, c: number[], reach: number) => { const l: number[] = [], k = Math.max(1, Math.round(c.length / 2 / 60)) * 2; for (let i = 0; i < c.length; i += k) { let w = 0; for (const e of [0, 0.33, 0.66, 1]) for (let a = 0; a < 8; a++) { const u = Math.round(c[i] + Math.cos(a * 0.785) * reach * e / s), v = Math.round(c[i + 1] + Math.sin(a * 0.785) * reach * e / s); if (u > 0 && v > 0 && u < N - 1 && v < N - 1) w = Math.max(w, F[v * N + u]); } l.push(w); } return l.sort((p, q) => p - q)[l.length >> 1] ?? 0; };
  const run = (F: Float32Array, lv: number, cls: LaneClass, lo: number, minLen: number) => { for (const c of contours(F, lv)) { const w = widest(F, c, lv * 1.6); if (w >= lo) addLane(F, c, lv, pondAt(c) ? 'pond' : cls, w, minLen); } };
  const pondAt = (c: number[]) => { const k = Math.round(c[1]) * N + Math.round(c[0]); return comp[k] >= 0 && pond[comp[k]]; };
  /** a nook of open water, not a river or canal of its own */
  const bay = (c: number[]) => { let k = 0; for (let i = 0; i < c.length; i += 2) if (far[Math.round(c[i + 1]) * N + Math.round(c[i])] < OPEN + 50) k++; return k > c.length * 0.12; };
  const OPEN = 80, RIVER = 15, far = toLand((i) => D0[i] >= OPEN, s), openW = (i: number) => wet[i] && far[i] < OPEN;
  { // open water; low bridges close it, high ones only leave their main span
    const land = new Uint8Array(N * N); block(land, 17, true); const F0 = toLand((i) => !wet[i] || !!land[i], s), F = F0.map((d, i) => Math.min(d, border(i))); let top = 0, ti = 0; for (let i = 0; i < F.length; i++) if (F[i] > top) { top = F[i]; ti = i; }
    if (top >= 60) { run(F, Math.min(62, top * 0.6), 'sea', 60, 420); if (top > 190) run(F, 150, 'sea', 150, 700); if (top > 420) run(F, 330, 'sea', 300, 900); } if (top > 380) plan.anchor.push(X(ti % N), lev[ti], Z((ti / N) | 0), top);
    const co: number[] = []; for (const c of contours(F0.map((d, i) => Math.min(d, border(i) + 40)), 8)) { const k = Math.max(6, Math.round(90 / s)) * 2; for (let i = 0; i < c.length; i += k) { const j = Math.round(c[i + 1]) * N + Math.round(c[i]); if (openW(j) && border(j) > 12) co.push(X(c[i]), lev[j], Z(c[i + 1])); } } plan.coast = Float32Array.from(co);
  }
  { // rivers, then what is narrower
    const land = new Uint8Array(N * N); block(land, 2.9, false); const F = toLand((i) => !wet[i] || !!openW(i) || !!land[i], s).map((d, i) => Math.min(d, border(i)));
    for (const [lv, lo, hi] of [[34, 56, 1e9], [20, 34, 58], [9.5, RIVER, 36]] as const) for (const c of contours(F, lv)) { const w = widest(F, c, Math.min(40, hi - lv)), k = pondAt(c); if (w < lo || w > hi || bay(c)) continue; addLane(F, c, lv, k ? 'pond' : 'river', w, 260); }
    const near = toLand((i) => F[i] >= RIVER, s), L2 = new Uint8Array(N * N); block(L2, 2.5, false); const G = toLand((i) => !wet[i] || !!openW(i) || near[i] < RIVER || !!L2[i], s).map((d, i) => Math.min(d, border(i)));
    for (const c of contours(G, 5.6)) { const w = widest(G, c, 9); if (w >= 8.4 && !bay(c)) addLane(G, c, 5.6, pondAt(c) ? 'pond' : 'canal', w, 150); } for (const c of contours(G, 3.6)) { const w = widest(G, c, 7); if (w >= 5.4 && w < 8.4 && !bay(c)) addLane(G, c, 3.6, 'canal', w, 110); }
  }
  // --- ferry lines, as far as there is room for two ships side by side ---
  const low = new Uint8Array(N * N); block(low, 7, false); for (const f of o.ferry) {
    let cur: number[] = []; const end = () => { if (cur.length >= 6) plan.ferry.push(Float32Array.from(cur)); cur = []; }; let px = f[0], pz = f[2];
    const put = (x: number, z: number) => { const i = cell(clamp(x, o.x0 + 0.1, o.x1 - 0.1), clamp(z, o.z0 + 0.1, o.z1 - 0.1)); if (i >= 0 && wet[i] && D0[i] >= 27 && !low[i]) cur.push(x, lev[i], z); else end(); }; put(px, pz);
    for (let i = 3; i < f.length; i += 3) { const l = Math.hypot(f[i] - px, f[i + 2] - pz), n = Math.max(1, Math.ceil(l / 14)); for (let k = 1; k <= n; k++) put(lerp(px, f[i], k / n), lerp(pz, f[i + 2], k / n)); px = f[i]; pz = f[i + 2]; } end();
  }
  // --- berths: straight quays in sheltered water, away from ferry piers and bridges ---
  const piers: number[] = []; for (const f of o.ferry) piers.push(f[0], f[2], f[f.length - 3], f[f.length - 1]);
  const cand: (Berth & { h: number })[] = []; for (const c of o.shore) for (let i = 0; i < c.v.length; i += 4) {
    const ax = c.v[i] + c.cx, az = c.v[i + 1] + c.cz, dx = c.v[i + 2] - c.v[i], dz = c.v[i + 3] - c.v[i + 1], l = Math.hypot(dx, dz); if (l < 7) continue; const nx = dz / l, nz = -dx / l;
    for (let q = Math.min(l / 2, 8), k = 0; q <= l - 3.5 && k < 40; q += 17, k++) {
      const mx = ax + dx / l * q, mz = az + dz / l * q, h = hash2(Math.round(mx * 3), Math.round(mz * 3)), i6 = cell(mx + nx * 7, mz + nz * 7); if (i6 < 0 || !wet[i6] || D0[i6] < 5 || border(i6) < 16) continue; let hit = 0; for (let a = 0; a < 8; a++) for (let t = 40; t <= 240; t += 40) { const e = cell(mx + nx * 6 + Math.cos(a * 0.785) * t, mz + nz * 6 + Math.sin(a * 0.785) * t); if (e < 0) break; if (!wet[e]) { hit++; break; } } if (hit < 6) continue;
      if (spans.some((b) => { for (let e = 0; e < b.L; e += 8) { const p = b.at(e); if (Math.hypot(p[0] - mx, p[2] - mz) < b.width / 2 + 14) return true; } return false; })) continue; let ok = true; for (let e = 0; e < piers.length; e += 2) if (Math.hypot(piers[e] - mx, piers[e + 1] - mz) < 120) ok = false; if (!ok) continue;
      let room = 0; for (let t = 7; t < 40 && room < 1e3; t += s) { const e = cell(mx + nx * t, mz + nz * t); if (e < 0 || !wet[e]) break; room = t; } if (room < 13) continue;
      cand.push({ x: mx + nx * 0.9, y: lev[i6], z: mz + nz * 0.9, nx, nz, heading: Math.atan2(dx, -dz) + (h > 0.5 ? Math.PI : 0), cls: pond[comp[i6]] ? 'pond' : openW(i6) ? 'sea' : room > 28 ? 'river' : 'canal', room, h: (h * 7919) % 1 });
    }
  }
  cand.sort((a, b) => a.h - b.h); for (const c of cand) { if (plan.berths.length >= 14) break; if (plan.berths.every((b) => Math.hypot(b.x - c.x, b.z - c.z) > 16)) plan.berths.push(c); }
  return plan;
}
