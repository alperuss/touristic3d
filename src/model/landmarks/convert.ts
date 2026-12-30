/**
 * Turns the output of a landmark generator into geometry for the one material of the model (kit.ts): a small muted palette instead of
 * surfaces, crumbs dropped, a pencil line wherever two faces meet at an edge, light from below at night baked as part numbers.
 * No three.js: runs in the worker.
 */
import { K } from '../../world/landmarks/shrines/kinds';
import type { SolidArrays } from '../kit';
import type { Clean } from './clean';

const PLAIN = 0, GLASS = 2, FLOOD = 32, SPAN = 32; // Part of kit.ts, whose module needs the renderer
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
/** half floats; the distances are never tiny */
const half = (v: number) => { f32[0] = v; const x = u32[0], e = ((x >> 23) & 255) - 112; return e <= 0 ? 0 : e > 30 ? 0x7bff : (e << 10) | ((x >> 13) & 1023); };
export const NONE = half(99);

const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255), enc = (c: number) => (c < 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
const mix = (a: number, b: number, t: number) => { const f = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t); return (f(16) << 16) | (f(8) << 8) | f(0); };
/** the same hue, paler and quieter: `s` = share of the saturation, `lo`..`hi` = where dark and light go */
function calm(hex: number, s: number, lo: number, hi: number, max = 0.42): number {
  const r = (hex >> 16) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255, M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m, S = d < 1e-4 ? 0 : d / (1 - Math.abs(2 * l - 1)), h = d < 1e-4 ? 0 : M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const L = lo + (hi - lo) * l, c = Math.min(max, S * s) * (1 - Math.abs(2 * L - 1)), x = c * (1 - Math.abs((h % 2) - 1)), q = L - c / 2, [R, G, B] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
  return (byte(R + q) << 16) | (byte(G + q) << 8) | byte(B + q);
}
export const GOLD = 0xe2b75c, LEAD = 0x919ca6, PANE = 0x7fa3b8;
/** colour of a kind of surface in the model */
export function paint(k: K, hex: number): number {
  switch (k) {
    case K.Glass: case K.Lattice: case K.Stained: return PANE;
    case K.Gold: case K.Mosaic: return GOLD;
    case K.Lead: return mix(LEAD, calm(hex, 0.6, 0.42, 0.85), 0.25);
    case K.Slate: case K.Scale: return mix(0x8f9ca8, calm(hex, 0.7, 0.4, 0.9), 0.35);
    case K.Copper: return calm(hex, 0.6, 0.45, 0.88, 0.24);
    case K.Pantile: case K.Shingle: return calm(hex, 0.75, 0.42, 0.88, 0.42);
    case K.GTile: { const r = hex >> 16, b = hex & 255; return b > r + 30 ? mix(calm(hex, 0.5, 0.42, 0.9, 0.26), 0x7f97b4, 0.5) /* royal blue belongs to the trip */ : calm(hex, 0.72, 0.42, 0.9, 0.5); }
    case K.Dark: return 0x7d8089;
    case K.Door: return 0x9a7a5a;
    case K.Timber: case K.Rafters: return calm(hex, 0.8, 0.36, 0.92, 0.5);
    case K.Iron: return calm(hex, 0.75, 0.34, 0.92, 0.3);
    case K.Glazed: return calm(hex, 0.75, 0.4, 0.9, 0.42);
    case K.Rock: return calm(hex, 0.6, 0.5, 0.86, 0.12);
    case K.Paving: return calm(hex, 0.6, 0.5, 0.96, 0.14);
    default: return mix(calm(hex, 0.8, 0.56, 1, 0.42), 0xf6ead2, 0.22); // cream in every stone
  }
}

export interface Trim { /** loose parts smaller than this go */ crumb: number; /** and those thinner than this */ thin: number; /** parts smaller than this get no lines */ line: number; /** about so many triangles for each range: the parts that show most stay */ most?: number }
/** ranges: first index and number of indices of every piece of the input ranges */
export interface Converted { a: SolidArrays; ranges: number[] }

/** open addressing for keys of n numbers; get() returns the value stored for the key or stores the new one */
class Table {
  private t: Int32Array; private k: Int32Array; private n = 0; private mask: number;
  constructor(max: number, private w: number) { let s = 64; while (s < max * 2) s *= 2; this.mask = s - 1; this.t = new Int32Array(s).fill(-1); this.k = new Int32Array(max * w); }
  get size() { return this.n; }
  put(q: Int32Array): number { const { t, k, w, mask } = this; let h = 2166136261; for (let i = 0; i < w; i++) h = Math.imul(h ^ q[i], 16777619); h = (h ^ (h >>> 13) ^ (h >>> 21)) & mask; for (;;) { const e = t[h]; if (e < 0) { t[h] = this.n; k.set(q, this.n * w); return this.n++; } let i = 0; while (i < w && k[e * w + i] === q[i]) i++; if (i === w) return e; h = (h + 1) & mask; } }
}

export function convert(b: Clean, trim: Trim, ranges: readonly number[] = [0, b.idx.length]): Converted {
  const I = b.idx, P = b.pos, N = b.nor, nv = P.length / 3, nt = I.length / 3, q3 = new Int32Array(3), at = new Table(nv + 1, 3), pid = new Int32Array(nv); let thick = 1 / 0.004;
  for (let v = 0; v < nv; v++) { for (let k = 0; k < 3; k++) q3[k] = Math.round(P[v * 3 + k] * thick); pid[v] = at.put(q3); }
  // ---- colours: one entry per kind and colour
  const tone = new Int32Array(nv), seen = new Map<number, number>(), list: { hex: number; k: number }[] = [];
  for (let v = 0; v < nv; v++) { const k = Math.round(b.am[v * 4] * 255), h = (byte(enc(b.rgb[v * 3])) << 16) | (byte(enc(b.rgb[v * 3 + 1])) << 8) | byte(enc(b.rgb[v * 3 + 2])), key = h * 64 + k; let t = seen.get(key); if (t === undefined) { seen.set(key, (t = list.length)); list.push({ hex: paint(k, h), k }); } tone[v] = t; }
  // ---- loose parts and their size
  const np = at.size, up = new Int32Array(np).map((_, i) => i), find = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  for (let i = 0; i < I.length; i += 3) { const x = find(pid[I[i]]), y = find(pid[I[i + 1]]), z = find(pid[I[i + 2]]); if (x !== y) up[x] = y; const w = find(y); if (w !== z) up[w] = z; }
  const box = new Float32Array(np * 6); for (let i = 0; i < np; i++) for (let k = 0; k < 3; k++) { box[i * 6 + k] = 1e9; box[i * 6 + 3 + k] = -1e9; } for (let i = 0; i < I.length; i++) { const v = I[i], r = find(pid[v]) * 6; for (let k = 0; k < 3; k++) { const c = P[v * 3 + k]; if (c < box[r + k]) box[r + k] = c; if (c > box[r + 3 + k]) box[r + 3 + k] = c; } }
  const fate = new Int8Array(np).fill(-1), judge = (r: number, gold: boolean) => { if (fate[r] >= 0) return fate[r]; const e = [box[r * 6 + 3] - box[r * 6], box[r * 6 + 4] - box[r * 6 + 1], box[r * 6 + 5] - box[r * 6 + 2]].sort((x, y) => x - y); return (fate[r] = e[2] < (gold ? trim.crumb * 0.6 : trim.crumb) || (!gold && e[1] < trim.thin) ? 0 : e[2] < trim.line ? 1 : 2); };
  if (trim.most) for (let q = 0; q < ranges.length; q += 2) { // the distance: big parts stay whole, small ones go, as many as it takes
    const n = new Map<number, number>(), dark = new Set<number>(); let foot = 1e9, top = -1e9; for (let i = ranges[q], e = i + ranges[q + 1]; i < e; i += 3) { const r = find(pid[I[i]]), k = list[tone[I[i]]].k; if (!judge(r, k === K.Gold)) continue; n.set(r, (n.get(r) ?? 0) + 1); if (k === K.Glass || k === K.Stained || k === K.Dark) dark.add(r); foot = Math.min(foot, box[r * 6 + 1]); top = Math.max(top, box[r * 6 + 4]); }
    // what shows: its silhouette, more so in another colour or up against the sky, less so when it costs much
    const size = (r: number) => { const [, y, z] = [0, 1, 2].map((k) => box[r * 6 + 3 + k] - box[r * 6 + k]).sort((x, y) => x - y); return (y * z * (dark.has(r) ? 4 : 1) * (1 + 5 * ((box[r * 6 + 1] - foot) / (top - foot || 1)) ** 2)) / n.get(r)! ** 0.35; }, all = [...n.keys()].map((r) => ({ r, n: n.get(r)!, a: size(r) })).sort((x, y) => y.a - x.a || x.r - y.r), stay: typeof all = [], go: typeof all = []; let sum = 0;
    for (let i = 0, j = 0; i < all.length; i = j) { let m = 0; for (; j < all.length && all[j].a > all[i].a * 0.96; j++) m += all[j].n; /* a row of like windows stays or goes as a whole */ const ok = sum + m <= trim.most || !i; if (ok) sum += m; (ok ? stay : go).push(...all.slice(i, j)); }
    // nothing may hang in the air: what stands on a part that went brings it back
    const over = (a: number, b: number) => box[a * 6] < box[b * 6 + 3] && box[b * 6] < box[a * 6 + 3] && box[a * 6 + 2] < box[b * 6 + 5] && box[b * 6 + 2] < box[a * 6 + 5], low = Math.min(...stay.map((c) => box[c.r * 6 + 1])), tall = (Math.max(...stay.map((c) => box[c.r * 6 + 4])) - low) * 0.25; /* what reaches higher carries only what stands well inside it, not a pinnacle beside it */ const deep = (a: number, b: number) => [0, 2].every((k) => { const m = (box[a * 6 + k] + box[a * 6 + 3 + k]) / 2, w = (box[b * 6 + 3 + k] - box[b * 6 + k]) * 0.17; return m > box[b * 6 + k] + w && m < box[b * 6 + 3 + k] - w; }); const under = (c: (typeof all)[number], l: typeof all) => l.find((u) => u !== c && over(u.r, c.r) && box[u.r * 6 + 1] < box[c.r * 6 + 1] - 0.05 && box[u.r * 6 + 4] > box[c.r * 6 + 1] - 0.6 && (box[u.r * 6 + 4] < box[c.r * 6 + 1] + 3 || deep(c.r, u.r)));
    for (let i = 0; i < stay.length && stay.length < 4000; i++) { const c = stay[i]; if (box[c.r * 6 + 1] < low + 1 || under(c, stay)) continue; const u = under(c, go.filter((v) => v.n < 700 || box[v.r * 6 + 4] - box[v.r * 6 + 1] > tall)) /* a tower for its cap, never a whole balustrade for one lamp on it */; if (u) { stay.push(u); go.splice(go.indexOf(u), 1); } else if ([0, 1, 2].filter((k) => box[c.r * 6 + 3 + k] - box[c.r * 6 + k] > 3.6).length < 2) fate[c.r] = 0; /* slim: a pinnacle; what is wide hangs on a wall */ }
    for (const c of go) fate[c.r] = 0;
  }
  // ---- triangles that stay, their edges, and who lies on the other side
  const keep = new Uint8Array(nt), fn = new Float32Array(nt * 3), edges = new Table(nt * 3 + 1, 2), first = new Int32Array(nt * 3 + 1).fill(-1), twin = new Int32Array(nt * 3).fill(-1), q2 = new Int32Array(2), lined = new Uint8Array(nt);
  for (let t = 0; t < nt; t++) {
    const i = t * 3, a = I[i], c = I[i + 1], d = I[i + 2]; if (pid[a] === pid[c] || pid[c] === pid[d] || pid[a] === pid[d]) continue; const f = judge(find(pid[a]), list[tone[a]].k === K.Gold); if (!f) continue;
    const ux = P[c * 3] - P[a * 3], uy = P[c * 3 + 1] - P[a * 3 + 1], uz = P[c * 3 + 2] - P[a * 3 + 2], vx = P[d * 3] - P[a * 3], vy = P[d * 3 + 1] - P[a * 3 + 1], vz = P[d * 3 + 2] - P[a * 3 + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z); if (l < 1e-7) continue;
    fn[i] = x / l; fn[i + 1] = y / l; fn[i + 2] = z / l; keep[t] = 1; lined[t] = f === 2 ? 1 : 0;
    for (let s = 0; s < 3; s++) { const p = pid[I[i + s]], r = pid[I[i + ((s + 1) % 3)]]; q2[0] = Math.min(p, r); q2[1] = Math.max(p, r); const e = edges.put(q2), o = first[e]; if (o < 0) { first[e] = i + s; continue; }
      const u = (o / 3) | 0; if (tone[I[o]] !== tone[a]) continue; const same = pid[I[o]] === p, v0 = I[i + s], v1 = I[i + ((s + 1) % 3)], w0 = same ? I[o] : I[u * 3 + ((o + 1) % 3)], w1 = same ? I[u * 3 + ((o + 1) % 3)] : I[o], dot = (g: number, h: number) => N[g * 3] * N[h * 3] + N[g * 3 + 1] * N[h * 3 + 1] + N[g * 3 + 2] * N[h * 3 + 2]; if (Math.min(dot(v0, w0), dot(v1, w1)) > 0.8) { twin[i + s] = o; twin[o] = i + s; } }
  }
  // ---- pairs become quads, every corner carries its distance to the outer edges
  const pos: number[] = [], nor: number[] = [], col: number[] = [], ae: number[] = [], out: number[] = [], corners = new Table(nt * 3 + 1, 7), key = new Int32Array(7), done = new Uint8Array(nt), H = b.heights, dist = [0, 0, 0, 0], cut: number[] = [];
  const off = (v: number, a: number, c: number) => { const x = P[c * 3] - P[a * 3], y = P[c * 3 + 1] - P[a * 3 + 1], z = P[c * 3 + 2] - P[a * 3 + 2], l = x * x + y * y + z * z || 1, X = P[v * 3] - P[a * 3], Y = P[v * 3 + 1] - P[a * 3 + 1], Z = P[v * 3 + 2] - P[a * 3 + 2], t = (X * x + Y * y + Z * z) / l; return Math.hypot(X - x * t, Y - y * t, Z - z * t); };
  /** which way the outline turns at c */ const turn = (a: number, c: number, d: number, n: number) => { const x = P[c * 3] - P[a * 3], y = P[c * 3 + 1] - P[a * 3 + 1], z = P[c * 3 + 2] - P[a * 3 + 2], u = P[d * 3] - P[c * 3], v = P[d * 3 + 1] - P[c * 3 + 1], w = P[d * 3 + 2] - P[c * 3 + 2]; return (y * w - z * v) * fn[n] + (z * u - x * w) * fn[n + 1] + (x * v - y * u) * fn[n + 2]; };
  const emit = (v: number, e: readonly number[]) => {
    const { hex, k } = list[tone[v]], ny = N[v * 3 + 1], h0 = H[v * 2], h1 = Math.max(4, H[v * 2 + 1]), hh = Math.max(0, h0) / h1, up1 = Math.max(0, ny), s = Math.min(1, Math.max(0, (hh - 0.2) / 0.7));
    // a little darker towards the ground and in the corners the generator knows about; warm light from below at night
    const shade = (1 - 0.1 * Math.max(0, 1 - h0 / Math.min(9, h1))) * (0.72 + 0.28 * b.am[v * 4 + 3]), glow = b.am[v * 4 + 1] * (0.95 * Math.exp(-hh * 5) + 0.22 + 0.3 * s * s * (3 - 2 * s)) * (1 - 0.7 * up1) * (k === K.Dark ? 1.7 : k === K.Gold ? 1.5 : 1);
    const part = k === K.Glass || k === K.Lattice || k === K.Stained ? GLASS : k === K.Rock || k === K.Paving ? PLAIN : FLOOD + Math.min(SPAN - 1, Math.round(glow * (SPAN - 1) * 0.62)), nx = Math.round(N[v * 3] * 127), my = Math.round(ny * 127), nz = Math.round(N[v * 3 + 2] * 127), r = Math.min(255, Math.round(((hex >> 16) & 255) * shade)), g = Math.min(255, Math.round(((hex >> 8) & 255) * shade)), bl = Math.min(255, Math.round((hex & 255) * shade));
    key[0] = pid[v]; key[1] = ((nx & 255) << 16) | ((my & 255) << 8) | (nz & 255); key[2] = (part << 24) | (r << 16) | (g << 8) | bl; for (let j = 0; j < 4; j++) key[3 + j] = e[j]; const o = corners.put(key); if (o === pos.length / 3) { pos.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); nor.push(nx, my, nz); col.push(r, g, bl, part); ae.push(e[0], e[1], e[2], e[3]); } return o;
  };
  /** cosine of the turn between two sides */ const along = (a: number, c: number, d: number) => { const x = P[c * 3] - P[a * 3], y = P[c * 3 + 1] - P[a * 3 + 1], z = P[c * 3 + 2] - P[a * 3 + 2], u = P[d * 3] - P[c * 3], v = P[d * 3 + 1] - P[c * 3 + 1], w = P[d * 3 + 2] - P[c * 3 + 2]; return (x * u + y * v + z * w) / (Math.hypot(x, y, z) * Math.hypot(u, v, w) || 1); };
  const poly = (v: number[], was: boolean[]) => {
    // a line has no ends: where the next side goes on almost straight it would run on along that one like a whisker. The face behind the edge draws it alone then
    const n = v.length, open = was.map((o, s) => o && (was[(s + 1) % n] || along(v[s], v[(s + 1) % n], v[(s + 2) % n]) < 0.8) && (was[(s + n - 1) % n] || along(v[(s + n - 1) % n], v[s], v[(s + 1) % n]) < 0.8)); const ids = v.map((c) => { for (let s = 0; s < 4; s++) dist[s] = s < v.length && open[s] ? half(Math.min(99, off(c, v[s], v[(s + 1) % v.length]))) : NONE; return emit(c, dist); }); if (v.length === 3) { /* a pane is a fan: the corner all its pieces share decides whether it is lit */ let m = 0; if (list[tone[v[0]]].k === K.Glass || list[tone[v[0]]].k === K.Lattice || list[tone[v[0]]].k === K.Stained) for (let s = 1; s < 3; s++) if (v[s] < v[m]) m = s; out.push(ids[(m + 1) % 3], ids[(m + 2) % 3], ids[m]); } else out.push(ids[1], ids[2], ids[0], ids[2], ids[3], ids[0]); };
  let r = 0; for (let t = 0; t < nt; t++) {
    while (r < ranges.length && t * 3 >= ranges[r]) { cut.push(out.length); r += 2; } if (!keep[t] || done[t]) continue; done[t] = 1; const i = t * 3, L = lined[t] === 1; let best = -1, len = 0; const glass = list[tone[I[i]]].k === K.Glass || list[tone[I[i]]].k === K.Lattice || list[tone[I[i]]].k === K.Stained;
    for (let s = 0; s < 3; s++) { const w = twin[i + s]; if (w < 0) continue; const u = (w / 3) | 0; if (done[u] || !keep[u] || fn[i] * fn[u * 3] + fn[i + 1] * fn[u * 3 + 1] + fn[i + 2] * fn[u * 3 + 2] < 0.9995 || lined[u] !== lined[t]) continue; const a = I[i + s], c = I[i + ((s + 1) % 3)], d = I[i + ((s + 2) % 3)], e = I[u * 3 + (((w % 3) + 2) % 3)], l = Math.hypot(P[a * 3] - P[c * 3], P[a * 3 + 1] - P[c * 3 + 1], P[a * 3 + 2] - P[c * 3 + 2]); if (l > len && turn(d, a, e, i) > 1e-3 && turn(e, c, d, i) > 1e-3 /* only convex ones: the line along a side must not cross the face */) { len = l; best = s; } }
    if (best < 0 || glass) { poly([I[i], I[i + 1], I[i + 2]], [0, 1, 2].map((k) => L && twin[i + k] < 0)); continue; }
    const w = twin[i + best], u = (w / 3) | 0, s2 = w % 3; done[u] = 1; const A = I[i + best], B = I[i + ((best + 1) % 3)], D = I[i + ((best + 2) % 3)], E = I[u * 3 + ((s2 + 2) % 3)]; // A-B is the shared side, D and E lie across
    const open = (e: number) => L && twin[e] < 0; poly([A, E, B, D], [open(u * 3 + ((s2 + 1) % 3)), open(u * 3 + ((s2 + 2) % 3)), open(i + ((best + 1) % 3)), open(i + ((best + 2) % 3))]);
  }
  while (r < ranges.length) { cut.push(out.length); r += 2; } const res: number[] = []; for (let j = 0; j < cut.length; j++) res.push(cut[j], (cut[j + 1] ?? out.length) - cut[j]);
  return { a: { position: new Float32Array(pos), normal: new Int8Array(nor), color: new Uint8Array(col), aE: new Uint16Array(ae), index: pos.length / 3 > 65535 ? new Uint32Array(out) : new Uint16Array(out) }, ranges: res };
}
