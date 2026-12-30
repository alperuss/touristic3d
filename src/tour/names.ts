/**
 * Street names on the city seen from above, as on a printed map: along the street, never upside down, the same size on the screen from
 * every height, over the houses. The streets that the shown way uses come first and are written beside its line, then main roads, then
 * the small ones when the camera is low.
 *
 * How it works: `geo/named.ts` joins named edges to long lines (in the workers). A label stands at a place of such a line and stays there
 * while the camera moves. For every picture the line around it is projected, a soft curve is laid through it, and the whole word (one
 * image: Arabic letters stay joined) is bent along that curve. Which labels there are is decided five times a second, in small slices.
 * Everything is one draw call.
 */
import * as THREE from 'three';
import type { Lang, NetBlock, Quarter, StreetLines } from '../contracts';
import { globalUniforms } from '../core/env';
import { clamp } from '../core/math';
import type { Frame } from '../geo/frame';

// --- the pure part: tested in test/names.test.ts ---------------------------------------------

const READS: Partial<Record<Lang, RegExp>> = { ru: /\p{Script=Cyrillic}/u, ar: /\p{Script=Arabic}/u, ja: /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u, zh: /\p{Script=Han}/u }, OTHER = /(?!\p{Script=Latin})\p{L}/u, count = (s: string, r: RegExp) => (s.match(r) ?? []).length;
/** the same name in two spellings ("Kuramaebashi Dori", "Kuramaebashi-dori") is one name */
export const plain = (s: string) => s.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
/** What is written for this reader: the name as it stands on the sign when he can read it, else the Latin one. Of a sign in two scripts ("Rue de la Liberté شارع الحرية") his half. */
export function written(name: string, latin: string | undefined, lang: Lang): string {
  if (!OTHER.test(name)) return name; const own = READS[lang], mine = !!own?.test(name), l = count(name, /\p{Script=Latin}/gu), o = count(name, /(?!\p{Script=Latin})\p{L}/gu);
  if (l > 3 && o > 3) { const t = name.replace(mine ? /[\p{Script=Latin}\p{M}'’]+/gu : /(?!\p{Script=Latin})[\p{L}\p{M}]+/gu, ' ').replace(/[(（)）/\-–|]+\s*$|^\s*[(（)）/\-–|]+/gu, ' ').replace(/\s+/g, ' ').trim(); if (count(t, /\p{L}/gu) > 3) return t; }
  return mine ? name : latin ?? name;
}
/** The least important streets written at this scale (metres of ground per pixel). Like the sheets of an atlas: on the smallest map only the main roads. */
export const rankAt = (mpp: number): number => (mpp < 0.42 ? 7 : mpp < 0.62 ? 6 : mpp < 2.6 ? 5 : mpp < 3.2 ? 4 : mpp < 4.5 ? 3 : mpp < 10 ? 2 : 1);
/** Must a word be turned by half a turn to be read? dx: its direction to the right on the screen, -1..1. Close to upright streets keep what they have, so that nothing flips to and fro. */
export const turned = (dx: number, was: boolean | null, hold = 0.26): boolean => (was !== null && Math.abs(dx) < hold ? was : dx < 0);
/** Chinese and Japanese down a steep street: written downwards with upright letters, as their maps do */
const DOWN = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}ー々・\d]+$/u, LYING = /[ー〜～]/u, UPRIGHT = 0.6;
/** Places along a street where its name may stand, the best first: evenly spread, fixed to the ground, nearest to `mid` first. */
export function places(a: number, b: number, gap: number, mid: number): number[] {
  const L = b - a, n = Math.max(1, Math.floor(L / gap)), o: number[] = []; for (let i = 0; i < n; i++) o.push(a + ((i + 0.5) * L) / n); if (n === 1 && L > gap * 0.4) o.push(a + L * 0.25, a + L * 0.75); return o.sort((p, q) => Math.abs(p - mid) - Math.abs(q - mid));
}
/** distance between two names of one street, in steps of two, so that it stays the same while the camera rises a little */
export const spread = (mpp: number, px: number): number => 2 ** Math.ceil(Math.log2(Math.max(1, mpp * px)));
export type Box = number[]; // x0, y0, x1, y1
export const meets = (b: Box, list: Box[], pad = 0): boolean => { for (const q of list) if (q[0] < b[2] + pad && q[2] > b[0] - pad && q[1] < b[3] + pad && q[3] > b[1] - pad) return true; return false; };

/** A soft curve through the points of a street on the screen: middle, direction of the reader, bend. */
export interface Bow { x: number; y: number; /** of the middle, rad, screen (y down) */ a: number; /** turn from the middle to the end, rad */ c: number; turn: boolean }
/**
 * X, Y: n points at even distances along `width` pixels of street. null: no name can lie here (a corner, a hairpin).
 * `slack`: pixels that a point may lie off the curve; `most`: how far the word may bend at each end; `force`: a straight word in any case.
 */
export function bow(X: ArrayLike<number>, Y: ArrayLike<number>, n: number, width: number, was: boolean | null, slack: number, most: number, force = false, hold = 0.26): Bow | null {
  let dx = X[n - 1] - X[0], dy = Y[n - 1] - Y[0], L = Math.hypot(dx, dy); if (L < width * (force ? 0.2 : 0.86)) { if (!force || L < 1) return null; } dx /= L; dy /= L; const turn = turned(dx, was, hold); if (turn) { dx = -dx; dy = -dy; }
  let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += X[i] / n; my += Y[i] / n; } const m = (n - 1) / 2, h = width / 2; let b = 0, bb = 0, q = 0, qq = 0; const even = (n + 1) / (3 * (n - 1)); // mean of t squared
  for (let i = 0; i < n; i++) { const t = ((i - m) / m) * (turn ? -1 : 1), v = -(X[i] - mx) * dy + (Y[i] - my) * dx, s = t * t - even; b += t * v; bb += t * t; q += s * v; qq += s * s; } b /= bb; q /= qq || 1;
  const lim = (most * h) / 2; let c = clamp(q, -lim, lim); if (Math.abs(c) < 0.9) c = 0; // almost straight is straight
  let off = 0; for (let i = 0; i < n; i++) { const t = ((i - m) / m) * (turn ? -1 : 1), v = -(X[i] - mx) * dy + (Y[i] - my) * dx; off = Math.max(off, Math.abs(v - b * t - c * (t * t - even))); } if (off > slack && !force) return null; if (off > slack * 1.5) c = 0;
  const v0 = -c * even; return { x: mx - dy * v0, y: my + dx * v0, a: Math.atan2(dy, dx) + Math.atan(b / h), c: Math.atan((2 * c) / h), turn };
}

/** Rows of equal height in one picture; words that nobody shows make room for new ones. */
export class Shelf<T extends object> {
  private rows: { x: number; w: number; o: T; used: number }[][]; private clock = 0; private at = new Map<T, { x: number; w: number; o: T; used: number }>();
  constructor(readonly width: number, readonly height: number, readonly row: number) { this.rows = Array.from({ length: Math.floor(height / row) }, () => []); }
  /** x, y of a free place `w` wide, or null when everything is in use. `busy`: still shown; `gone` is told who had to leave */
  put(o: T, w: number, busy: (o: T) => boolean, gone: (o: T) => void): { x: number; y: number } | null {
    if (w > this.width) return null; const e = { x: 0, w, o, used: ++this.clock };
    for (let r = 0; r < this.rows.length; r++) { const l = this.rows[r]; let x = 0, i = 0; for (; i < l.length && l[i].x - x < w; i++) x = l[i].x + l[i].w; if (i === l.length && this.width - x < w) continue; e.x = x; l.splice(i, 0, e); this.at.set(o, e); return { x, y: r * this.row }; }
    // the row whose idle words have waited longest
    let best = -1, age = Infinity, from = 0, to = 0; for (let r = 0; r < this.rows.length; r++) { const l = this.rows[r]; for (let i = 0; i < l.length; i++) { let last = 0, j = i; const x = i ? l[i - 1].x + l[i - 1].w : 0; for (; j < l.length && !busy(l[j].o); j++) { last = Math.max(last, l[j].used); if ((l[j + 1]?.x ?? this.width) - x >= w) { if (last < age) { age = last; best = r; from = i; to = j; } break; } } } }
    if (best < 0) return null; const l = this.rows[best]; e.x = from ? l[from - 1].x + l[from - 1].w : 0; for (const d of l.splice(from, to - from + 1, e)) { this.at.delete(d.o); gone(d.o); } this.at.set(o, e); return { x: e.x, y: best * this.row };
  }
  touch(o: T) { const e = this.at.get(o); if (e) e.used = ++this.clock; }
  clear() { for (const r of this.rows) r.length = 0; this.at.clear(); }
}

/** the parts of streets that a way follows: for every line the stretch that lies along it */
export function along(path: ArrayLike<number>, lines: Line[], near = 17): Map<Line, [number, number]> {
  const out = new Map<Line, [number, number, number]>(), n = path.length / 3; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < n; i++) { x0 = Math.min(x0, path[i * 3]); x1 = Math.max(x1, path[i * 3]); z0 = Math.min(z0, path[i * 3 + 2]); z1 = Math.max(z1, path[i * 3 + 2]); }
  const close = lines.filter((l) => l.x1 > x0 - near && l.x0 < x1 + near && l.z1 > z0 - near && l.z0 < z1 + near), STEP = 8;
  for (let i = 1; i < n; i++) {
    const ax = path[i * 3 - 3], az = path[i * 3 - 1], dx = path[i * 3] - ax, dz = path[i * 3 + 2] - az, L = Math.hypot(dx, dz); if (L < 0.5) continue; const k = Math.max(1, Math.round(L / STEP));
    for (let j = 0; j < k; j++) {
      const x = ax + (dx * (j + 0.5)) / k, z = az + (dz * (j + 0.5)) / k; let best: Line | null = null, bd = near, bs = 0;
      for (const l of close) { if (x < l.x0 - near || x > l.x1 + near || z < l.z0 - near || z > l.z1 + near) continue; for (let q = 1; q < l.n; q++) { const px = l.p[q * 2 - 2], pz = l.p[q * 2 - 1], ex = l.p[q * 2] - px, ez = l.p[q * 2 + 1] - pz, E = Math.hypot(ex, ez) || 1, t = clamp(((x - px) * ex + (z - pz) * ez) / (E * E), 0, 1), d = Math.hypot(px + ex * t - x, pz + ez * t - z) + (l.rank > 5 ? 3 : 0); if (d < bd && Math.abs(ex * dx + ez * dz) / (E * L) > 0.8) { bd = d; best = l; bs = l.cum[q - 1] + E * t; } } }
      if (best) { const o = out.get(best); if (o) { o[0] = Math.min(o[0], bs); o[1] = Math.max(o[1], bs); o[2] += L / k; } else out.set(best, [bs, bs, L / k]); }
    }
  }
  const res = new Map<Line, [number, number]>(); for (const [l, [a, b, m]] of out) if (m >= 40 || (m >= 20 && m > l.len * 0.5)) res.set(l, [Math.max(0, a - 4), Math.min(l.len, b + 4)]); return res;
}

/** one named street of a block, or a quarter (n = 1) */
export interface Line { name: string; latin?: string; rank: number; p: Float32Array; n: number; cum: Float32Array; len: number; x0: number; z0: number; x1: number; z1: number; /** a quarter: one point, written level */ spot?: boolean; /** the stretch that the shown way uses */ way?: [number, number]; y?: Float32Array; seen: number }
export function linesOf(s: StreetLines, latin?: Map<string, string>): Line[] {
  const out: Line[] = []; for (let i = 0; i < s.name.length; i++) {
    const p = s.v.slice(s.at[i] * 2, s.at[i + 1] * 2), n = p.length / 2; if (n < 2) continue; const cum = new Float32Array(n), name = s.names[s.name[i]]; let x0 = p[0], x1 = x0, z0 = p[1], z1 = z0;
    for (let k = 1; k < n; k++) { cum[k] = cum[k - 1] + Math.hypot(p[k * 2] - p[k * 2 - 2], p[k * 2 + 1] - p[k * 2 - 1]); x0 = Math.min(x0, p[k * 2]); x1 = Math.max(x1, p[k * 2]); z0 = Math.min(z0, p[k * 2 + 1]); z1 = Math.max(z1, p[k * 2 + 1]); } out.push({ name, latin: latin?.get(name), rank: s.rank[i], p, n, cum, len: cum[n - 1], x0, z0, x1, z1, seen: 0 });
  } return out;
}

// --- the picture -------------------------------------------------------------------------------

const FONT = '"T3D Text", "Noto Sans", system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans CJK SC", sans-serif', K = 2 /* pixels of the picture per pixel of the screen */, ROW = 58, HALO = 4, PARTS = 12 /* pieces of a bent word */, MOST = 72 /* words at a time */, SOON = 1.3 /* seconds a name has to last before it is worth writing */, HIGH = 1.2 /* metres per pixel from which on the quarters are written */, SLICE = 0.6 /* ms per picture for choosing */;
interface Word { key: string; text: string; plain: string; size: number; weight: number; /** of the letters alone */ w: number; /** place in the picture; -1 = not there */ x: number; y: number; tw: number; /** letters that belong together: it hardly bends */ joined: boolean; /** letters far apart */ wide: boolean; /** letters stand upright on a line that runs down */ up: boolean }
interface Label { line: Line; s: number; word: Word; way: boolean; turn: boolean | null; /** beside the line of the way: pixels above the street (below: negative) */ side: number; /** the same as drawn: it glides there */ off: number; a: number; on: boolean; pass: number }
export interface NameRules { /** names belong in this picture */ on: boolean; /** taken already: plates, buttons, the traveller. x0, y0, x1, y1 */ boxes: Box[]; /** a film runs: fewer names, the eye follows the traveller */ calm?: boolean; /** read already on a plate: not a second time beside it */ said?: string[]; /** covered by panels at the edges */ edge: { top: number; left: number; right: number; bottom: number } }

const T = new Float64Array(1024), X = new Float64Array(1024), Y = new Float64Array(1024), QX = new Float64Array(PARTS + 1), QY = new Float64Array(PARTS + 1), MID = 512;

export class StreetNames {
  readonly object: THREE.Mesh; enabled = true; private blocks = new Map<number, Line[]>(); private roman = new Map<string, string>(); private labels: Label[] = []; private words = new Map<string, Word>(); private path: ArrayLike<number>[] = []; private stale = false; private wait = 0; private job: Generator<void> | null = null; private pass = 0; private lang: Lang = 'en'; private pen: CanvasRenderingContext2D; private shelf: Shelf<Word>; private pixels: Uint8Array; private tex: THREE.DataTexture; private pos: THREE.BufferAttribute; private uv: THREE.BufferAttribute; private look: THREE.BufferAttribute; private pv = new THREE.Matrix4(); private last = new Float64Array(16); private speed = new Float64Array(16); private soon = new Float64Array(16); private then = new Float64Array(16); private tan = 1; private W = 1; private H = 1; /** milliseconds of the last pictures, for tests */ cost = 0;

  /** `ground`: height of the land; `lean`: a phone, half the memory */
  constructor(private ground: (x: number, z: number) => number, lean = false) {
    const w = lean ? 1024 : 2048, h = ROW * (lean ? 22 : 18); this.shelf = new Shelf(w, h, ROW); this.pixels = new Uint8Array(w * h * 4); this.tex = new THREE.DataTexture(this.pixels, w, h, THREE.RGBAFormat); this.tex.minFilter = this.tex.magFilter = THREE.LinearFilter; this.tex.generateMipmaps = false; this.tex.needsUpdate = true;
    const c = document.createElement('canvas'); c.width = 1024; c.height = ROW; this.pen = c.getContext('2d', { willReadFrequently: true })!; const V = MOST * (PARTS + 1) * 2, g = new THREE.BufferGeometry(), ix: number[] = [];
    this.pos = new THREE.BufferAttribute(new Float32Array(V * 3), 3); this.uv = new THREE.BufferAttribute(new Float32Array(V * 2), 2); this.look = new THREE.BufferAttribute(new Float32Array(V * 2), 2); for (const a of [this.pos, this.uv, this.look]) a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.pos); g.setAttribute('uv', this.uv); g.setAttribute('look', this.look);
    for (let l = 0; l < MOST; l++) for (let k = 0; k < PARTS; k++) { const a = (l * (PARTS + 1) + k) * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(ix); g.setDrawRange(0, 0);
    this.object = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...globalUniforms(), map: { value: this.tex } } as never,
      vertexShader: /* glsl */`attribute vec2 look; varying vec2 vUv; varying vec2 vLook; void main(){ vUv = uv; vLook = look; gl_Position = vec4( position.xy, 0.5, 1.0 ); }`,
      // red = letters, alpha = letters and the light around them. The colours are those of the screen already
      fragmentShader: /* glsl */`uniform sampler2D map; uniform vec4 gEnv; varying vec2 vUv; varying vec2 vLook; void main(){ vec4 t = texture2D( map, vUv ); float n = smoothstep( 0.3, 0.6, gEnv.y );
        vec3 ink = mix( mix( vec3( 0.20, 0.24, 0.36 ), vec3( 0.03, 0.10, 0.36 ), vLook.y ), mix( vec3( 0.86, 0.89, 0.97 ), vec3( 1.0 ), vLook.y ), n ), halo = mix( vec3( 1.0, 0.995, 0.975 ), vec3( 0.05, 0.08, 0.19 ), n ); gl_FragColor = vec4( mix( halo, ink, clamp( t.r / max( t.a, 0.004 ), 0.0, 1.0 ) ), t.a * vLook.x ); if( gl_FragColor.a < 0.01 ) discard; }`,
    }));
    this.object.frustumCulled = false; this.object.renderOrder = 55; this.object.visible = false; this.object.name = 'street names'; document.fonts?.addEventListener?.('loadingdone', this.again);
  }
  /** the typeface arrives after the first words are painted: paint them again */
  private again = () => { this.words.clear(); this.shelf.clear(); this.labels = []; this.job = null; };

  // --- what there is to write
  /** the streets of a block; again with more of them later is fine */
  add(n: NetBlock) { if (!n.streets) return; for (const [a, b] of n.latin ?? []) this.roman.set(a, b); const old = this.blocks.get(n.key); if (old && old.length >= n.streets.name.length) return; const l = linesOf(n.streets, this.roman); if (old) this.labels = this.labels.filter((q) => !old.includes(q.line)); this.blocks.set(n.key, l); this.stale = true; if (this.blocks.size > 120) this.blocks.delete(this.blocks.keys().next().value!); }
  /** parts of town, written across the houses when the camera is high. `caps`: language of the place, for its capital letters */
  quarters(list: Quarter[], caps?: string) { const seen = new Set(this.towns.map((l) => l.name)); for (const q of list) if (!seen.has(q.name)) this.towns.push({ name: q.name, latin: q.latin, rank: 8, spot: true, p: new Float32Array([q.x, q.z]), n: 1, cum: new Float32Array(1), len: 0, x0: q.x, x1: q.x, z0: q.z, z1: q.z, w: q.w, seen: 0 }); this.caps = caps; }
  /** asks for the parts of town around some places, once per map tile (some eighty kilobytes) */
  ask(at: { x: number; z: number }[], frame: Frame, get: (block: number) => Promise<Quarter[]>) {
    const caps = ({ TR: 'tr', AZ: 'az', GR: 'el', CY: 'el', LT: 'lt' } as Record<string, string>)[frame.a.country]; for (const p of at) { const k = frame.tileAt(12, p.x, p.z).join(), mine = this.asked; if (mine.has(k)) continue; mine.add(k); get(frame.blockAt(p.x, p.z)).then((l) => { if (this.asked === mine) this.quarters(l, caps); }, () => mine.delete(k)); }
  }
  private asked = new Set<string>(); private towns: (Line & { w: number })[] = []; private caps?: string;
  /** the parts on foot of the way that is shown: xyz.. each. null: no way */
  way(walks: ArrayLike<number>[] | null) { this.path = walks ?? []; this.stale = true; }
  setLang(l: Lang) { if (l === this.lang) return; this.lang = l; this.labels = []; this.job = null; }
  clear() { this.blocks.clear(); this.towns = []; this.asked = new Set(); this.roman.clear(); this.labels = []; this.path = []; this.job = null; this.object.visible = false; }
  dispose() { document.fonts?.removeEventListener?.('loadingdone', this.again); this.clear(); this.object.geometry.dispose(); (this.object.material as THREE.Material).dispose(); this.tex.dispose(); this.object.removeFromParent(); }
  /** the graphics card lost its memory: the picture is sent again */
  renew() { this.tex.clearUpdateRanges(); this.tex.needsUpdate = true; }
  private follow() { this.stale = false; for (const l of this.blocks.values()) for (const q of l) q.way = undefined; const all = [...this.blocks.values()].flat(); for (const p of this.path) for (const [l, r] of along(p, all)) l.way = l.way ? [Math.min(l.way[0], r[0]), Math.max(l.way[1], r[1])] : r; }

  // --- words
  private word(l: Line, up = false): Word {
    let text = written(l.name, l.latin ?? this.roman.get(l.name), this.lang); if (l.spot) text = text.toLocaleUpperCase(OTHER.test(text) ? undefined : this.caps); const way = !!l.way, joined = /[\p{Script=Arabic}\p{Script=Han}\p{Script=Thai}\p{Script=Devanagari}\p{Script=Hebrew}]/u.test(text), size = (l.spot ? 12.5 : way ? 14.5 : l.rank < 2 ? 14 : l.rank < 3 ? 13.5 : l.rank < 5 ? 12.5 : 12) + (joined ? 1 : 0), weight = way || l.rank < 3 || l.spot ? 700 : 600, key = `${size}|${weight}|${l.spot ? 1 : up ? 2 : 0}|${text}`; let w = this.words.get(key); if (w) return w;
    this.words.set(key, (w = { key, text, plain: plain(text), size, weight, w: 0, x: -1, y: 0, tw: 0, joined, wide: !!l.spot, up })); this.style(w); w.w = up ? [...text].length * size * 1.04 : this.pen.measureText(text).width; return w;
  }
  private style(w: Word) { const c = this.pen; c.font = `${w.weight} ${w.size}px ${FONT}`; try { (c as unknown as { letterSpacing: string }).letterSpacing = w.joined ? '0px' : w.wide ? '2.2px' : '0.3px'; } catch { /* older browsers write it closer */ } }
  private paint(w: Word): boolean {
    const pad = HALO + 1, tw = Math.min(this.pen.canvas.width, Math.ceil((w.w + pad * 2) * K)), used = new Set(this.labels.filter((l) => l.a > 0 || l.on).map((l) => l.word)), at = this.shelf.put(w, tw, (o) => used.has(o), (o) => { o.x = -1; }); if (!at) return false;
    const c = this.pen; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, tw, ROW); c.setTransform(K, 0, 0, K, 0, 0); this.style(w); c.textBaseline = 'middle'; c.textAlign = 'left'; c.lineJoin = 'round'; c.direction = 'ltr'; const y = ROW / K / 2 + 0.6; c.strokeStyle = '#0000ff';
    const ink = (f: (t: string, x: number, y: number) => void) => { if (!w.up) { f(w.text, pad, y); return; } c.textAlign = 'center'; const e = w.w / [...w.text].length; [...w.text].forEach((t, i) => { c.setTransform(K, 0, 0, K, (pad + e * (i + 0.5)) * K, y * K); if (!LYING.test(t)) c.rotate(-Math.PI / 2); f(t, 0, 0); }); c.setTransform(K, 0, 0, K, 0, 0); c.textAlign = 'left'; };
    for (const [q, a] of [[HALO * 2, 0.28], [HALO * 1.5, 0.45], [HALO, 0.85]]) { c.lineWidth = q; c.globalAlpha = a; ink((t, x, y) => c.strokeText(t, x, y)); } c.globalAlpha = 1; c.fillStyle = '#ff0000'; ink((t, x, y) => c.fillText(t, x, y));
    const d = c.getImageData(0, 0, tw, ROW).data, P = this.pixels, W = this.tex.image.width as number; for (let r = 0; r < ROW; r++) { const o = ((at.y + r) * W + at.x) * 4; for (let i = 0; i < tw * 4; i += 4) { const s = r * tw * 4 + i, al = d[s + 3]; P[o + i] = (d[s] * al) / 255; P[o + i + 3] = al; } this.tex.addUpdateRange(o, tw * 4); } this.tex.needsUpdate = true; w.x = at.x; w.y = at.y; w.tw = tw; return true;
  }

  // --- where a street lies on the screen
  private high(l: Line) { const now = this.pass; if (!l.y || now - l.seen > 12) { const y = (l.y ??= new Float32Array(l.n)); for (let i = 0; i < l.n; i++) y[i] = this.ground(l.p[i * 2], l.p[i * 2 + 1]) + 1; l.seen = now; } return l.y; }
  /** pixels at x, y, z: X, Y, T (its distance from the eye) at index i; false behind the eye */
  private put(m: ArrayLike<number>, x: number, y: number, z: number, i: number): boolean { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w < 1) return false; X[i] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * this.W; Y[i] = (0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5) * this.H; T[i] = w; return true; }
  /** the curve of a word `width` pixels long at metre s of the line */
  private lay(m: ArrayLike<number>, l: Line, s: number, width: number, was: boolean | null, joined: boolean, keep: boolean, force: boolean, up = false): Bow | null {
    if (l.spot) { if (!this.put(m, l.p[0], this.high(l)[0], l.p[1], MID)) return null; return { x: X[MID], y: Y[MID], a: 0, c: 0, turn: false }; } const y = this.high(l), { p, cum, n } = l; let i = 0, hi = n - 2; while (i < hi) { const q = (i + hi + 1) >> 1; if (cum[q] <= s) i = q; else hi = q - 1; } const u = clamp((s - cum[i]) / Math.max(1e-3, cum[i + 1] - cum[i]), 0, 1);
    if (!this.put(m, p[i * 2] + (p[i * 2 + 2] - p[i * 2]) * u, y[i] + (y[i + 1] - y[i]) * u, p[i * 2 + 1] + (p[i * 2 + 3] - p[i * 2 + 1]) * u, MID)) return null; T[MID] = 0; let a = MID, b = MID;
    for (let k = i; k >= 0 && a > 1 && T[a] > -width; k--) { if (!this.put(m, p[k * 2], y[k], p[k * 2 + 1], a - 1)) break; T[a - 1] = T[a] - Math.hypot(X[a - 1] - X[a], Y[a - 1] - Y[a]); a--; } for (let k = i + 1; k < n && b < 1022 && T[b] < width; k++) { if (!this.put(m, p[k * 2], y[k], p[k * 2 + 1], b + 1)) break; T[b + 1] = T[b] + Math.hypot(X[b + 1] - X[b], Y[b + 1] - Y[b]); b++; }
    const room = T[b] - T[a]; if (room < 2 || (room < width * (keep ? 0.94 : 1.04) && !force)) return null; const mid = room > width ? clamp(0, T[a] + width / 2, T[b] - width / 2) : (T[a] + T[b]) / 2; // near its end the word moves inwards
    let j = a; for (let k = 0; k <= PARTS; k++) { const t = mid + (k / PARTS - 0.5) * width; while (j < b - 1 && T[j + 1] < t) j++; const f = (t - T[j]) / Math.max(1e-6, T[j + 1] - T[j]); QX[k] = X[j] + (X[j + 1] - X[j]) * f; QY[k] = Y[j] + (Y[j + 1] - Y[j]) * f; }
    return bow(QX, QY, PARTS + 1, width, was, keep ? 7.5 : 4.5, joined ? 0.16 : 0.42, force, up ? UPRIGHT : undefined);
  }
  /** where the middle of the word goes when it stands beside the street */
  private beside(b: Bow, d: number) { b.x += Math.sin(b.a) * d; b.y -= Math.cos(b.a) * d; return b; }
  /** the ground that a bent word takes, as a row of boxes */
  private boxes(b: Bow, w: Word): Box[] { const n = Math.max(2, Math.ceil(w.w / 24)), h = w.size * 0.62, o: Box[] = []; for (let i = 0; i < n; i++) { const d = ((i + 0.5) / n - 0.5) * w.w, a = b.a + (b.c * d) / w.w, x = b.x + Math.cos(a) * d, y = b.y + Math.sin(a) * d, e = w.w / n / 2, hx = Math.abs(Math.cos(a)) * e + Math.abs(Math.sin(a)) * h, hy = Math.abs(Math.sin(a)) * e + Math.abs(Math.cos(a)) * h; o.push([x - hx, y - hy, x + hx, y + hy]); } return o; }

  // --- choosing
  private *choose(R: NameRules, far: number): Generator<void> {
    const { W, H } = this, m = this.then, pass = ++this.pass, taken = [...R.boxes], E = R.edge, x0 = E.left + 6, x1 = W - E.right - 6, y0 = E.top + 6, y1 = H - E.bottom - 6, mpp = (d: number) => (2 * this.tan * d) / H, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, sx = Math.hypot(m[0], m[4], m[8]), sy = Math.hypot(m[1], m[5], m[9]), cand: { l: Line; v: number }[] = [], own = new Map<Line, Label[]>(); for (const l of this.labels) { if (!l.on) continue; const o = own.get(l.line); if (o) o.push(l); else own.set(l.line, [l]); } let n = 0;
    for (const list of this.blocks.values()) for (const l of list) {
      if (!(++n & 127)) yield; const x = (l.x0 + l.x1) / 2, z = (l.z0 + l.z1) / 2, r = Math.hypot(l.x1 - l.x0, l.z1 - l.z0) / 2 + 50, y = 0, w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w < 1 - r || w - r > far) continue; const px = m[0] * x + m[4] * y + m[8] * z + m[12], py = m[1] * x + m[5] * y + m[9] * z + m[13]; if (Math.abs(px) > w + r * (sx + 1) + 60 || Math.abs(py) > w + r * (sy + 1) + 60) continue;
      const near = mpp(Math.max(1, w - r)), had = own.has(l), lim = rankAt(near / (had ? 1.18 : 1)); if (!l.way && l.rank > lim) continue; if (!had && !l.way && l.len / near < l.name.length * 5.4) continue; const q = Math.max(1, w), dx = ((px / q) * 0.5 + 0.5) * W - cx, dy = (0.5 - (py / q) * 0.5) * H - cy;
      cand.push({ l, v: (l.way ? 2000 : 0) + (8 - l.rank) * 90 + Math.min(120, l.len / near / 8) - Math.min(260, Math.hypot(dx, dy) * 0.22) + (had ? 130 : 0) });
    }
    yield; for (const l of this.towns) { const w = m[3] * l.x0 + m[11] * l.z0 + m[15]; if (w < 10 || w > far) continue; const px = m[0] * l.x0 + m[8] * l.z0 + m[12], py = m[1] * l.x0 + m[9] * l.z0 + m[13]; if (Math.abs(px) > w * 1.1 || Math.abs(py) > w * 1.3 || mpp(w) < HIGH / (own.has(l) ? 1.2 : 1)) continue; const least = 5 + mpp(w) * 0.45; if (l.w < least) continue; cand.push({ l, v: 560 + Math.min(18, l.w) * 14 + (own.has(l) ? 60 : 0) }); }
    yield; let quarters = 0; const enough = clamp(Math.round(((x1 - x0) * (y1 - y0)) / 70000), 3, 11); cand.sort((a, b) => b.v - a.v); const most = clamp(Math.round(((x1 - x0) * (y1 - y0)) / (R.calm ? 46000 : 32000)), 6, R.calm ? 20 : 32), names = new Map<string, [number, number][]>(), said = new Set((R.said ?? []).map(plain)), fresh: Label[] = [], offs = (w: Word) => [0, ...[9, 19, 29].flatMap((d) => [d + w.size / 2, -d - w.size / 2])] /* beside the dots, wherever on the street the visitor walks */; let left = most;
    const fits = (b: Bow, w: Word, pad: number, same: number): boolean => { const o = names.get(w.plain); if (o?.some((q) => Math.hypot(q[0] - b.x, q[1] - b.y) < same)) return false; const bx = this.boxes(b, w); if (bx.some((q) => q[0] < x0 || q[2] > x1 || q[1] < y0 || q[3] > y1 || meets(q, taken, pad))) return false; taken.push(...bx); if (o) o.push([b.x, b.y]); else names.set(w.plain, [[b.x, b.y]]); return true; };
    // nothing starts that would have to go again at once: where the place is a moment later, if the camera goes on like this
    const s2 = this.soon, stays = (b: Bow, l: Line, s: number): boolean => { let i = 1; while (i < l.n - 1 && l.cum[i] < s) i++; const t = l.n > 1 ? clamp((s - l.cum[i - 1]) / (l.cum[i] - l.cum[i - 1] || 1), 0, 1) : 0, o = l.n > 1 ? i * 2 - 2 : 0, q = l.n > 1 ? o + 2 : 0, x = l.p[o] + (l.p[q] - l.p[o]) * t, z = l.p[o + 1] + (l.p[q + 1] - l.p[o + 1]) * t, y = this.high(l)[o / 2]; const w = s2[3] * x + s2[7] * y + s2[11] * z + s2[15]; if (w < 1) return false; const X1 = ((s2[0] * x + s2[4] * y + s2[8] * z + s2[12]) / w * 0.5 + 0.5) * W, Y1 = (0.5 - (s2[1] * x + s2[5] * y + s2[9] * z + s2[13]) / w * 0.5) * H; if (X1 < x0 || X1 > x1 || Y1 < y0 || Y1 > y1) return false; return (l.spot ? mpp(w) > HIGH / 1.2 : l.rank <= rankAt(mpp(w) / 1.18)) && Math.hypot(X1 - b.x, Y1 - b.y) < SOON * (l.rank < 3 || l.spot ? 420 : 260); };
    for (const { l } of cand) {
      if (!(++n & 3)) yield; if (left <= 0 && !l.way) break; const word = this.word(l), way = !!l.way; if (!way && said.has(word.plain)) continue; const same = way ? 330 : 420 + word.w * 0.5; let had = false;
      for (const q of own.get(l) ?? []) { const word = q.word.up ? this.word(l, true) : this.word(l), up = word.up; if (q.word !== word || q.way !== way || !q.on) continue; const b = this.lay(m, l, q.s, word.w, q.turn, word.joined, true, way, up); if (!b || b.turn !== q.turn || (up && Math.sin(b.a) < 0.75) || !fits(this.beside(b, q.side), word, 1, same * 0.75)) { if (!way || !b || b.turn !== q.turn || (up && Math.sin(b.a) < 0.75)) continue; const d = offs(word).sort((o, p) => Math.abs(o - q.side) - Math.abs(p - q.side)).find((o) => fits(this.beside(this.lay(m, l, q.s, word.w, q.turn, word.joined, true, true, up)!, o), word, 1, same * 0.75)); if (d === undefined) continue; q.side = d; } q.pass = pass; left--; had = true; }
      if (l.spot) { if (had) quarters++; else if (quarters < enough && left > 0) { const b = this.lay(m, l, 0, word.w, false, true, false, true); if (b && stays(b, l, 0) && fits(b, word, 18, 400)) { fresh.push({ line: l, s: 0, word, way: false, turn: false, side: 0, off: 0, a: 0, on: true, pass }); quarters++; left--; } } continue; }
      if (had && l.len < 150) continue; const [a, e] = l.way ?? [0, l.len]; // the place on the street that is nearest to the middle of the picture
      let best = Infinity, mid = -1, depth = 1, u = -1, v = -1; const y = this.high(l); for (let i = 0; i < l.n; i++) { const c = l.cum[i]; if ((!way && (c < a - 60 || c > e + 60)) || !this.put(m, l.p[i * 2], y[i], l.p[i * 2 + 1], 0)) continue; if (X[0] < x0 - 40 || X[0] > x1 + 40 || Y[0] < y0 - 40 || Y[0] > y1 + 40) continue; if (u < 0) u = c; v = c; const d = Math.hypot(X[0] - cx, Y[0] - cy) + (c < a - 60 || c > e + 60 ? 9999 : 0); if (d < best) { best = d; mid = c; depth = T[0]; } } if (mid < 0 || (depth > far && !way)) continue;
      const scale = mpp(depth); if (!way && l.rank > rankAt(scale)) continue; let tries = way ? 14 : 5; const spots = places(a, e, spread(scale, same * 1.3), mid), sure = way && (e - a) / scale > word.w * 0.6 ? spots.length : Infinity; /* a street of the way gets its name even where it is a little too short for it */ if (sure < Infinity) spots.push(...spots.slice(0, 3)); const own1 = spots.length; if (way) spots.push(...places(0, l.len, spread(scale, same * 1.3), mid)); /* no room where he walks: then farther along the same street */ let k = -1, done1 = had; for (const s of spots) {
        k++; if (k === own1 && done1) break;
        if (!tries-- || (left <= 0 && !way)) break; if (s < u - 60 || s > v + 60) continue; if (own.get(l)?.some((q) => q.pass === pass && Math.abs(q.s - s) < 5)) continue; let done = false;
        for (const side of way ? offs(word) : [0]) { let b = this.lay(m, l, clamp(s, 0, l.len), word.w, null, word.joined, false, k >= sure), put = word; if (b && Math.abs(Math.sin(b.a)) > 0.87 && DOWN.test(word.text)) { put = this.word(l, true); b = this.lay(m, l, clamp(s, 0, l.len), put.w, b.a < 0 ? !b.turn : b.turn, word.joined, false, k >= sure, true); } if (!b || (!way && !stays(b, l, s))) break; if (!fits(this.beside(b, side), put, way ? 2 : 7, same)) continue; fresh.push({ line: l, s, word: put, way, turn: b.turn, side, off: side, a: 0, on: true, pass }); left--; done = done1 = true; break; } if (done && l.len < 150) break;
      }
    }
    for (const l of this.labels) l.on = l.pass === pass; let paint = 0; for (const f of fresh) { if (f.word.x < 0) { if (paint++ >= 3) { yield; paint = 0; } if (!this.paint(f.word)) continue; } this.shelf.touch(f.word); if (this.labels.length < MOST) this.labels.push(f); }
  }

  update(dt: number, cam: THREE.PerspectiveCamera, W: number, H: number, R: NameRules) {
    const t0 = performance.now(), on = this.enabled && R.on; if (!on && !this.labels.some((l) => l.a > 0.02)) { this.object.visible = false; if (this.labels.length) { this.labels = []; this.job = null; } return; } this.W = W; this.H = H; if (this.stale && !this.job) this.follow();
    cam.updateMatrixWorld(); /* the picture that is drawn now, not the last one: letters must not swim over the streets */ this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.tan = Math.tan((cam.fov * Math.PI) / 360); this.wait -= dt; if (dt > 0) { const q = this.pv.elements, jump = Math.abs(q[12] - this.last[12]) + Math.abs(q[15] - this.last[15]) > 3000 * dt + 60, k = jump ? 1 : Math.min(1, dt * 6); for (let i = 0; i < 16; i++) { this.speed[i] += ((jump ? 0 : (q[i] - this.last[i]) / dt) - this.speed[i]) * k; this.last[i] = q[i]; } }
    if (on && !this.job && this.wait <= 0) { this.wait = 0.2; this.then.set(this.pv.elements); for (let i = 0; i < 16; i++) this.soon[i] = this.then[i] + this.speed[i] * SOON; const e = cam.matrixWorld.elements, down = e[9], h = Math.max(20, e[13] - this.ground(e[12], e[14])); this.job = this.choose(R, clamp((h / Math.max(0.12, down)) * 2.4, 500, 16000)); } // farther away than about twice the middle of the picture the letters would lie over each other
    if (this.job) do { if (this.job.next().done) { this.job = null; break; } } while (performance.now() - t0 < Math.max(SLICE, dt * 50) /* a slow device gets names as well: a twentieth of its time */);
    const P = this.pos.array as Float32Array, U = this.uv.array as Float32Array, L = this.look.array as Float32Array, tw = this.tex.image.width as number, th = this.tex.image.height as number; let n = 0;
    for (const l of this.labels) {
      const show = on && l.on; l.a = clamp(l.a + (show ? dt / 0.28 : -dt / 0.2), 0, 1); if (!l.a) continue; const w = l.word, b = w.x < 0 ? null : this.lay(this.pv.elements, l.line, l.s, w.w, l.turn, w.joined, true, true, w.up); if (!b) { l.a = 0; continue; } l.off += (l.side - l.off) * Math.min(1, dt * 6); this.beside(b, l.off);
      // the direction of the reading eye never jumps: what turns too far is taken away by the next choice
      const wide = w.tw / K, half = ROW / K / 2, sm = l.a * l.a * (3 - 2 * l.a); let x = b.x, y = b.y; const at = (k: number, px: number, py: number, a: number) => { const i = (n * (PARTS + 1) + k) * 2, nx = Math.sin(a) * half, ny = -Math.cos(a) * half; for (const [j, s] of [[i, 1], [i + 1, -1]]) { P[j * 3] = ((px + nx * s) / W) * 2 - 1; P[j * 3 + 1] = 1 - ((py + ny * s) / H) * 2; U[j * 2] = (w.x + (w.tw * k) / PARTS) / tw; U[j * 2 + 1] = (w.y + (s > 0 ? 0 : ROW)) / th; L[j * 2] = sm; L[j * 2 + 1] = l.way ? 1 : l.line.spot ? 0.7 : l.line.rank < 3 ? 0.45 : 0; } };
      const h = PARTS / 2, d = wide / PARTS; at(h, x, y, b.a); for (const q of [1, -1]) { x = b.x; y = b.y; for (let k = 1; k <= h; k++) { const a = b.a + (b.c * (k - 0.5) * q) / h; x += Math.cos(a) * d * q; y += Math.sin(a) * d * q; at(h + k * q, x, y, b.a + (b.c * k * q) / h); } } if (++n >= MOST) break;
    }
    if (this.labels.some((l) => !l.a && !l.on)) this.labels = this.labels.filter((l) => l.a || l.on); this.object.visible = n > 0; this.object.geometry.setDrawRange(0, n * PARTS * 6); if (n) for (const a of [this.pos, this.uv, this.look]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * (PARTS + 1) * 2 * a.itemSize); a.needsUpdate = true; } this.cost = this.cost * 0.95 + (performance.now() - t0) * 0.05;
  }
  /** for tests: what is written now */
  get shown() { return this.labels.filter((l) => l.on).map((l) => ({ text: l.word.text, way: l.way, rank: l.line.rank })); }
}
