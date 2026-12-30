/**
 * The landmark generators (src/world/landmarks: where every wall, dome and minaret stands) with the hand of a model maker: the same
 * silhouette from plain pieces. Windows are flat panes in a clean niche, mouldings keep two or three edges, round things have as many
 * sides as the eye needs, and what is thinner than a finger is left out.
 */
import { type Arch, archRise, Builder, K, type LatheOpt, offsetLine, type Op, opOutline, type P2, type P3, PI, TAU } from '../../world/landmarks/shrines/kit';

/** how much care a model gets. A builder tries the finest first and takes the first that stays inside its budget */
export interface Care { /** share of the pieces of the old near model, 0..1 */ q: number; /** panes stand in niches instead of on the wall */ niche: boolean; /** with the small parts of the generator */ near: boolean; /** a line may leave its place by so many metres */ tol: number }
export const CARE: readonly Care[] = [{ q: 0.36, niche: true, near: true, tol: 0.04 }, { q: 0.25, niche: true, near: true, tol: 0.08 }, { q: 0.2, niche: false, near: true, tol: 0.1 }, { q: 0.14, niche: false, near: true, tol: 0.16 }, { q: 0.4, niche: true, near: false, tol: 0.06 }, { q: 0.2, niche: false, near: false, tol: 0.1 }, { q: 0, niche: false, near: false, tol: 0.2 }];

/** the profile without the points nobody misses */
function plain(p: P2[], tol: number): P2[] {
  const n = p.length; if (n < 3) return p; const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1; const todo = [[0, n - 1]];
  while (todo.length) { const [a, b] = todo.pop()!, dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], l = Math.hypot(dx, dy); let far = tol, at = -1; for (let i = a + 1; i < b; i++) { const x = p[i][0] - p[a][0], y = p[i][1] - p[a][1], d = l < 1e-6 ? Math.hypot(x, y) : Math.abs(x * dy - y * dx) / l; if (d > far) { far = d; at = i; } } if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); } }
  return p.filter((_, i) => keep[i]);
}
const FILL: Record<string, [K, number]> = { glass: [K.Glass, 0xffffff], stained: [K.Stained, 0xffffff], lattice: [K.Lattice, 0xe6dfd0], door: [K.Door, 0x5b3a24], dark: [K.Dark, 0x1c130d] };

const convex = (a?: Arch) => a !== 'horse' && a !== 'trefoil' && a !== 'multi' && a !== 'ogee' && a !== 'persian';

export class Clean extends Builder {
  /** height above the foot of its building and height of that building, for every vertex */ readonly heights: number[] = [];
  constructor(readonly care: Care) { super(care.near); }
  override finish(from: number, y0: number, h: number) { for (let i = from; i < this.pos.length / 3; i++) { this.heights[i * 2] = this.pos[i * 3 + 1] - y0; this.heights[i * 2 + 1] = h; } }
  override q(near: number, far: number) { return Math.min(Math.max(near, far), Math.max(Math.min(near, far), Math.round(far + (near - far) * this.care.q))); }
  /** sides a circle of this radius needs */
  private round(r: number, seg: number, share = 1) { return Math.min(seg, Math.max(Math.ceil(5 * share) + 1, Math.ceil((PI * share) / Math.acos(1 - Math.min(0.9, this.care.tol / Math.max(r, 1e-3)))))); }
  /** f as the far model would do it */
  private lightly(f: () => void) { const t = this as { near: boolean }, was = t.near; t.near = false; f(); t.near = was; }

  override lathe(prof: P2[], seg: number, o: LatheOpt = {}) {
    if (this.k === K.Lattice) { this.k = K.Ashlar; this.lathe(prof, seg, o); this.k = K.Lattice; return; } /* the parapet of a balcony, not a window */ if (o.mod) { super.lathe(prof, seg, o); return; } let r = 0; for (const p of prof) r = Math.max(r, p[0]); const share = o.a0 === undefined ? 1 : Math.min(1, ((o.a1 ?? o.a0 + TAU) - o.a0) / TAU);
    const s = o.flat ? (seg > 16 ? seg / 2 : seg) : this.round(r, seg, share); super.lathe(plain(prof, Math.min(this.care.tol, r * 0.14)), s, o);
  }
  override mould(path: P2[], closed: boolean, prof: P2[], o: { ao?: number[]; smooth?: boolean } = {}) { super.mould(path, closed, plain(prof, this.care.tol), { smooth: o.smooth }); }
  override prism(path: P2[], y0: number, y1: number, o: { cap?: boolean; bottom?: boolean; bevel?: number; ao0?: number } = {}) { super.prism(path, y0, y1, { ...o, bevel: 0 }); }
  override box(x: number, y: number, z: number, w: number, h: number, d: number, _bevel = 0, o: { bottom?: boolean; cap?: boolean } = {}) { if ((w < 0.09 ? 1 : 0) + (h < 0.09 ? 1 : 0) + (d < 0.09 ? 1 : 0) > 1) return; super.box(x, y, z, w, h, d, 0, o); }
  override tube(p: P3[], r: number | number[], seg = 6, caps = true) { const R = typeof r === 'number' ? r : Math.max(...r); if (R < 0.055 && this.k !== K.Gold) return; super.tube(p, r, Math.min(seg, R < 0.2 ? 4 : R < 0.6 ? 6 : 8), caps && R > 0.12); }
  /** ribbon without its flanks where they would be a few centimetres */
  override stroke(p: P2[], w: number, z0: number, z1: number, closed = false) { if (w < 0.13) return; const a = offsetLine(p, w / 2, closed), b = offsetLine(p, -w / 2, closed); this.band(b, a, z1, closed); if (z1 - z0 > 0.12) { this.reveal(a, z1, z0, true, 0.9, closed); this.reveal(b, z1, z0, false, 0.9, closed); } }

  private arcs(op: Op) { const a = op.arch ?? 'flat'; return a === 'flat' ? 1 : a === 'circle' ? (op.w > 2 ? 9 : 5) : Math.max(4, this.round(op.w / 2, op.w > 3 ? 12 : 6, 0.5)); }
  private infill(op: Op, o: P2[], z: number) { const f = op.fill ?? 'glass'; if (f === 'none') return; const c = this.cur, [k, h] = f === 'blind' ? [c.k, op.col ?? c.hex] as const : [FILL[f][0], op.col ?? FILL[f][1]] as const; this.as(k, h, () => { if (convex(op.arch)) this.fan(o.map(([x, y]) => [x, y, z] as P3), f === 'blind' ? 0.9 : 1); else this.face(o, [], z, false, f === 'blind' ? 0.9 : 1); }, Math.abs(Math.sin(op.x * 12.9 + op.y * 78.2 + this.pos.length)) % 1); }
  private frame(op: Op, o: P2[], z: number, closed: boolean) { if (!op.frame || op.w < 1.5) return; const f = () => this.band(o, offsetLine(o, Math.min(op.frame!, op.w * 0.16), closed), z, closed), c = this.cur; if (op.frameCol !== undefined || op.frameK !== undefined) this.as(op.frameK ?? c.k, op.frameCol ?? c.hex, f); else f(); }
  protected override opening(op: Op, z = 0) {
    const fill = op.fill ?? 'glass', closed = op.arch === 'circle', o = opOutline(op, this.arcs(op)), depth = fill === 'none' ? op.depth ?? 0.28 : Math.min(1.1, Math.max(0.16, (op.depth ?? 0.28) + (op.orders ?? 0) * (op.orderD ?? 0.2)));
    this.at(op.x, op.y, z, 0, () => {
      if (fill === 'none') { if (depth) this.reveal(o, 0, -depth, false, 0.8, closed); this.frame(op, o, 0.03, closed); return; }
      if (!this.care.niche) { if (!op.noFar || this.near) { this.frame(op, o, 0.05, closed); this.infill(op, o, 0.07); } return; }
      this.frame(op, o, 0.03, closed); this.reveal(o, 0, -depth, false, 0.85, closed); if (!closed && op.y > 0.01) this.quad([o[o.length - 1][0], 0, 0], [o[0][0], 0, 0], [o[0][0], 0, -depth], [o[o.length - 1][0], 0, -depth]);
      this.infill(op, o, -depth); const n = op.lights ?? 0; if (n > 1 && op.w > 1.6) { const hs = op.h - (op.rise ?? archRise(op.arch ?? 'pointed', op.w)) * 0.35, t = Math.min(0.2, op.w * 0.06); for (let i = 1; i < n; i++) { const x = (i / n - 0.5) * op.w; this.quad([x - t / 2, 0, 0.05 - depth], [x + t / 2, 0, 0.05 - depth], [x + t / 2, hs, 0.05 - depth], [x - t / 2, hs, 0.05 - depth]); } }
    });
  }
  override wall(w: number, h: number, ops: Op[] = [], o: { top?: P2[]; back?: number; ao0?: number } = {}) {
    const real = ops.filter((p) => this.care.niche || p.fill === 'none'), foot = real.filter((p) => p.y <= 1e-3).sort((a, b) => a.x - b.x), cut = (p: Op) => opOutline(p, this.arcs(p)), holes = real.filter((p) => p.y > 1e-3).map((p) => cut(p).map(([x, y]) => [x + p.x, y + p.y] as P2));
    const out: P2[] = [[-w / 2, 0]]; for (const p of foot) { const l = cut(p); for (let i = l.length - 1; i >= 0; i--) out.push([l[i][0] + p.x, Math.max(0, l[i][1] + p.y)]); } out.push([w / 2, 0], [w / 2, h]); if (o.top) out.push(...plain(o.top, this.care.tol)); out.push([-w / 2, h]);
    const cl = out.filter((p, i) => { const q = out[(i + 1) % out.length]; return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 1e-5; }); this.face(cl, holes); if (o.back) this.face(cl, holes, -o.back, true);
    for (const p of ops) this.opening(o.back ? { ...p, depth: p.fill === 'none' ? o.back : p.depth } : p);
  }
  override applied(op: Op, z = 0) { const o = opOutline(op, this.arcs(op)); this.at(op.x, op.y, z, 0, () => { this.frame(op, o, 0.05, op.arch === 'circle'); this.infill(op, o, 0.06); }); }
  /** wheel window: a pane, a rim, a hub and the spokes */
  override rose(r: number, n: number, z: number, _depth = 0.45) {
    const c = (R: number, m: number): P2[] => Array.from({ length: m }, (_, i) => [Math.cos((i / m) * TAU) * R, Math.sin((i / m) * TAU) * R]), m = this.near ? 24 : 14, k = this.near ? Math.min(12, n) : 6; this.as(K.Stained, 0xffffff, () => this.fan(c(r, m).map(([x, y]) => [x, y, z + 0.06] as P3))); this.band(c(r * 0.96, m), c(r * 1.08, m), z + 0.14, true);
    this.band(c(r * 0.2, 10), c(r * 0.27, 10), z + 0.1, true); const t = r * 0.035; for (let i = 0; i < k; i++) { const a = (i / k) * TAU, u = Math.cos(a), v = Math.sin(a), q = (s: number, d: number): P3 => [u * r * s - v * d, v * r * s + u * d, z + 0.1]; this.quad(q(0.27, -t), q(0.96, -t), q(0.96, t), q(0.27, t)); }
  }
  override column(r: number, h: number, o: { cap?: 'cushion' | 'corinth' | 'doric' | 'muqarnas' | 'none'; seg?: number; flute?: boolean; base?: boolean; capCol?: number; capK?: K } = {}) {
    const s = r > 0.7 ? 12 : r > 0.35 ? this.q(14, 8) : 6, c = o.cap === 'none' ? 0 : r * (o.cap === 'corinth' ? 2 : 1), b = o.base === false ? 0 : r * 0.5;
    if (!this.near) { this.lathe([[r, 0], [r * 0.9, h - c], [r * 1.4, h]], Math.min(s, 6)); return; }
    super.lathe([...(b ? [[r * 1.35, 0], [r * 1.35, b]] : []), [r, b], [r * 0.87, h - c]] as P2[], s); if (c) super.lathe(o.cap === 'doric' ? [[r * 0.87, h - c], [r * 1.35, h - c * 0.5]] : [[r * 0.87, h - c], [r * 1.35, h - r * 0.35]], s); if (c) this.box(0, h - (o.cap === 'doric' ? c * 0.5 : r * 0.35), 0, r * 2.8, o.cap === 'doric' ? c * 0.5 : r * 0.35, r * 2.8, 0, { bottom: true, cap: false });
  }
  override colonnette(r: number, h: number) { if (r > 0.12) this.lathe([[r, 0], [r, h]], 5); }
  override finial(kind: Parameters<Builder['finial']>[0], h: number, hex = 0xd9a441, face = 0) { if (h < 0.75) return; this.lightly(() => super.finial(kind, h * 1.05, hex, face)); }
  override merlons(len: number, w: number, h: number, t: number, shape: 'step' | 'leaf' | 'square' | 'swallow', gap = 0.35) {
    if (!this.near) { super.merlons(len, w, h, t, shape, gap); return; } const n = Math.max(1, Math.round(len / (w * (1 + gap)))), s = len / n, o: P2[] = shape === 'square' ? [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]] : shape === 'swallow' ? [[-w / 2, 0], [w / 2, 0], [w / 2, h], [0, h * 0.7], [-w / 2, h]] : [[-w / 2, 0], [w / 2, 0], [w / 2, h * 0.5], [0, h], [-w / 2, h * 0.5]];
    for (let i = 0; i < n; i++) this.at(-len / 2 + (i + 0.5) * s, 0, 0, 0, () => { this.face(o, [], t / 2); this.face(o, [], -t / 2, true); this.reveal(o.slice(1).concat([o[0]]), t / 2, -t / 2, true, 1); });
  }
  override plate(out: P2[], t: number, holes: P2[][] = []) { if (t < 0.1 && this.k !== K.Gold) return; super.plate(plain([...out, out[0]], this.care.tol * 0.6).slice(0, -1), t, holes); }
}
