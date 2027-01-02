/**
 * Street names on the city seen from above, as on a printed map: along the street, never upside down, the same size on the screen from
 * every height, over the houses. The streets that the shown way uses come first and are written beside its line, then main roads, then
 * the small ones when the camera is low.
 *
 * How it works: `geo/named.ts` joins named edges to long lines (in the workers). A label stands at a place of such a line and stays there
 * while the camera moves. For every picture the line around it is projected and a soft curve is laid through it. The word is painted once with
 * the bend of that curve (Arabic letters stay joined) and then only turned and moved, on the sheet over the 3D picture (app/sheet.ts), so that
 * it is as sharp as the screen can be. It is painted again when the street has bent by more than a pixel, on another screen and at nightfall.
 * Which labels there are is decided five times a second, in small slices.
 */
import * as THREE from 'three';
import type { Lang, NetBlock, Quarter, StreetLines } from '../contracts';
import { RTL } from '../app/overlay';
import { Album, type Sheet, type Stamp } from '../app/sheet';
import { G } from '../core/env';
import { reading } from '../core/names';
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
  let off = 0; for (let i = 0; i < n; i++) { const t = ((i - m) / m) * (turn ? -1 : 1), v = -(X[i] - mx) * dy + (Y[i] - my) * dx; off = Math.max(off, Math.abs(v - b * t - c * (t * t - even))); } if (off > slack && !force) return null; c *= clamp((slack * 2 - off) / (slack * 0.6), 0, 1); // no curve fits: straight, but not at one stroke
  const v0 = -c * even; return { x: mx - dy * v0, y: my + dx * v0, a: Math.atan2(dy, dx) + Math.atan(b / h), c: Math.atan((2 * c) / h), turn };
}

/** How far the ends of a word lie below its middle, in whole pixels: the street has to bend by nearly one more before the word is painted again. */
export const bent = (was: number, px: number): number => (Math.abs(px - was) <= 0.85 ? was : Math.round(px));
/** letters with the marks that belong to them */
export const letters = (t: string): string[] => t.match(/\P{M}\p{M}*/gu) ?? [];
/** scripts whose letters stand alone: they can be set one by one along a curve */
const LOOSE = /^[\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\p{Script=Armenian}\p{Script=Georgian}\p{Script=Hangul}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Common}\p{Script=Inherited}]*$/u;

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

/** the metre of a line that is nearest to a point, and how far that is */
export function nearest(l: Pick<Line, 'p' | 'n' | 'cum'>, x: number, z: number): [s: number, d: number] { let s = 0, d = Infinity; for (let i = 1; i < l.n; i++) { const ax = l.p[i * 2 - 2], az = l.p[i * 2 - 1], dx = l.p[i * 2] - ax, dz = l.p[i * 2 + 1] - az, u = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-6), 0, 1), e = Math.hypot(ax + dx * u - x, az + dz * u - z); if (e < d) { d = e; s = l.cum[i - 1] + (l.cum[i] - l.cum[i - 1]) * u; } } return [s, d]; }

/**
 * Does a name read as that of `l`? Not when another street runs alongside it as near: beside the wrong street it would lead people there.
 * `at`: the middle of the word and its two ends on the ground. Lanes that it only crosses do no harm. `k`: how near the other one may come, as a part of its own distance.
 */
export function reads(l: Line, others: Line[], at: [number, number][], k = 0.95): boolean {
  const mean = (q: Line) => at.reduce((a, [x, z]) => a + nearest(q, x, z)[1], 0) / at.length, [x, z] = at[0], own = nearest(l, x, z)[1]; if (own < 4) return true; const d = mean(l) * k, far = Math.max(own, d + Math.max(...at.map((p) => Math.hypot(p[0] - x, p[1] - z))));
  for (const q of others) if (x > q.x0 - far && x < q.x1 + far && z > q.z0 - far && z < q.z1 + far) { const m = nearest(q, x, z)[1]; if (m < own * 0.5 || (m < far && mean(q) < d)) return false; } return true;
}
/** the other streets that come within `r` metres of a stretch of this one */
export const beside = (l: Line, all: Iterable<Line[]>, [a, b]: [number, number], r = 45): Line[] => {
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const at = (s: number) => { let i = 1; while (i < l.n - 1 && l.cum[i] < s) i++; const t = clamp((s - l.cum[i - 1]) / (l.cum[i] - l.cum[i - 1] || 1), 0, 1), o = i * 2 - 2, x = l.p[o] + (l.p[o + 2] - l.p[o]) * t, z = l.p[o + 1] + (l.p[o + 3] - l.p[o + 1]) * t; x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); };
  at(a); at(b); for (let i = 0; i < l.n; i++) if (l.cum[i] > a && l.cum[i] < b) at(l.cum[i]); const o: Line[] = []; for (const list of all) for (const q of list) if (q !== l && q.name !== l.name && q.x1 > x0 - r && q.x0 < x1 + r && q.z1 > z0 - r && q.z0 < z1 + r) o.push(q); return o;
};

/** names that have come to lie across each other: which of them go, the lesser ones. `v`: what it is worth */
export function crowded(l: { boxes: Box[]; v: number }[]): number[] {
  const kept: Box[] = [], out: number[] = []; for (const i of l.map((_, i) => i).sort((a, b) => l[b].v - l[a].v)) { if (l[i].boxes.some((q) => meets(q, kept, -OVER))) out.push(i); else kept.push(...l[i].boxes); } return out;
}

/** one named street of a block, or a quarter (n = 1) */
export interface Line { name: string; latin?: string; rank: number; p: Float32Array; n: number; cum: Float32Array; len: number; x0: number; z0: number; x1: number; z1: number; /** a quarter: one point, written level */ spot?: boolean; /** the stretch that the shown way uses */ way?: [number, number]; /** a tram or bus drives there, nobody walks: named beside the line as well, but as quietly as any other */ soft?: boolean; y?: Float32Array; seen: number }
export function linesOf(s: StreetLines, latin?: Map<string, string>): Line[] {
  const out: Line[] = []; for (let i = 0; i < s.name.length; i++) {
    const p = s.v.slice(s.at[i] * 2, s.at[i + 1] * 2), n = p.length / 2; if (n < 2) continue; const cum = new Float32Array(n), name = s.names[s.name[i]]; let x0 = p[0], x1 = x0, z0 = p[1], z1 = z0;
    for (let k = 1; k < n; k++) { cum[k] = cum[k - 1] + Math.hypot(p[k * 2] - p[k * 2 - 2], p[k * 2 + 1] - p[k * 2 - 1]); x0 = Math.min(x0, p[k * 2]); x1 = Math.max(x1, p[k * 2]); z0 = Math.min(z0, p[k * 2 + 1]); z1 = Math.max(z1, p[k * 2 + 1]); } out.push({ name, latin: latin?.get(name), rank: s.rank[i], p, n, cum, len: cum[n - 1], x0, z0, x1, z1, seen: 0 });
  } return out;
}

// --- the picture -------------------------------------------------------------------------------

const FONT = '"T3D Text", "Noto Sans", system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans CJK SC", sans-serif', PARTS = 12 /* points of a curve */, MOST = 72 /* words at a time */, SOON = 1.3 /* seconds a name has to last before it is worth writing */, HIGH = 1.2 /* metres per pixel from which on the quarters are written */, SLICE = 0.6 /* ms per picture for choosing */, LEAP = 200 /* pixels from one picture to the next that no flight makes */;
interface Word { key: string; text: string; plain: string; size: number; weight: number; /** of the letters alone */ w: number; /** letters that belong together: it hardly bends, and as a whole */ joined: boolean; /** letters far apart */ wide: boolean; /** letters stand upright on a line that runs down */ up: boolean }
interface Label { line: Line; /** its place on the street, metres */ s: number; /** the same as drawn, and how fast it goes there: a name of the way glides along its street rather than leave */ at: number; go: number; word: Word; way: boolean; turn: boolean | null; /** beside the line of the way: pixels above the street (below: negative) */ side: number; /** the same as drawn: it glides there, at this speed */ off: number; slip: number; a: number; on: boolean; pass: number; /** seconds since it was chosen */ age: number; /** where it lies in the picture from its place on the street, and its direction: smoothed */ rx: number; ry: number; ra: number; /** its place on the street in the last picture, pixels */ px: number; py: number; /** where it lies in this picture */ b: Bow | null; /** below the traveller just now */ hid: boolean; /** it can stay for the next second and more */ sure: boolean; pic: Stamp | null; /** what is painted: the word, its bend, for the night */ of: Word | null; bend: number; dark: boolean; /** seconds since then */ dry: number }
/** a picture `t` seconds from now: its projection, and what will be covered then */
export interface Later { t: number; m: ArrayLike<number>; boxes: Box[]; line: Box[] }
export interface NameRules { /** names belong in this picture */ on: boolean; /** taken already: plates, buttons, the traveller. x0, y0, x1, y1 */ boxes: Box[]; /** of these the one who moves */ mover?: Box | null; /** the line of the way in small pieces: nothing begins on it */ line?: Box[]; /** for the film, whose next seconds are known */ later?: () => Later[]; /** a film runs: fewer names, the eye follows the traveller */ calm?: boolean; /** read already on a plate: not a second time beside it */ said?: string[]; /** covered by panels at the edges */ edge: { top: number; left: number; right: number; bottom: number } }

const T = new Float64Array(1024), X = new Float64Array(1024), Y = new Float64Array(1024), QX = new Float64Array(PARTS + 1), QY = new Float64Array(PARTS + 1), MID = 512;

export class StreetNames {
  enabled = true; private blocks = new Map<number, Line[]>(); private roman = new Map<string, string>(); private labels: Label[] = []; private words = new Map<string, Word>(); private path: ArrayLike<number>[] = []; private tracks: ArrayLike<number>[] = []; private stale = false; private wait = 0; private job: Generator<void> | null = null; private pass = 0; private lang: Lang = 'en'; private pen = document.createElement('canvas').getContext('2d')!; private album: Album; private dark = false; private pv = new THREE.Matrix4(); private back = new THREE.Matrix4(); private last = new Float64Array(16); private speed = new Float64Array(16); private soon = new Float64Array(16); private then = new Float64Array(16); private tan = 1; private W = 1; private H = 1; /** milliseconds of the last pictures, and words painted so far, for tests */ cost = 0; painted = 0;

  /** `ground`: height of the land; `lean`: a phone, half the memory */
  constructor(private ground: (x: number, z: number) => number, lean = false) { this.album = new Album(lean ? 3e6 : 6e6); document.fonts?.addEventListener?.('loadingdone', () => { for (const w of this.words.values()) this.measure(w); /* the sheet has them painted again */ }); }

  // --- what there is to write
  /** the streets of a block; again with more of them later is fine */
  add(n: NetBlock) { if (!n.streets) return; for (const [a, b] of n.latin ?? []) this.roman.set(a, reading(this.roman.get(a), b)); const old = this.blocks.get(n.key); if (old && old.length >= n.streets.name.length) return; const l = linesOf(n.streets, this.roman); if (old) this.labels = this.labels.filter((q) => !old.includes(q.line) || this.move(q, l)); this.blocks.set(n.key, l); this.stale = true; if (this.blocks.size > 120) this.blocks.delete(this.blocks.keys().next().value!); }
  /** a name goes over to the same street among these lines */
  private move(q: Label, to: Line[]): boolean { const [x, , z] = this.spot(q.line, q.s); let best = 12; for (const l of to) { if (l.name !== q.line.name) continue; const [s, d] = nearest(l, x, z); if (d < best) { best = d; q.line = l; q.at += s - q.s; q.s = s; } } return best < 12; }
  /** parts of town, written across the houses when the camera is high. `caps`: language of the place, for its capital letters */
  quarters(list: Quarter[], caps?: string) { const seen = new Set(this.towns.map((l) => l.name)); for (const q of list) if (!seen.has(q.name)) this.towns.push({ name: q.name, latin: q.latin, rank: 8, spot: true, p: new Float32Array([q.x, q.z]), n: 1, cum: new Float32Array(1), len: 0, x0: q.x, x1: q.x, z0: q.z, z1: q.z, w: q.w, seen: 0 }); this.caps = caps; }
  /** asks for the parts of town around some places, once per map tile (some eighty kilobytes) */
  ask(at: { x: number; z: number }[], frame: Frame, get: (block: number) => Promise<Quarter[]>) {
    const caps = ({ TR: 'tr', AZ: 'az', GR: 'el', CY: 'el', LT: 'lt' } as Record<string, string>)[frame.a.country]; for (const p of at) { const k = frame.tileAt(12, p.x, p.z).join(), mine = this.asked; if (mine.has(k)) continue; mine.add(k); get(frame.blockAt(p.x, p.z)).then((l) => { if (this.asked === mine) this.quarters(l, caps); }, () => mine.delete(k)); }
  }
  private asked = new Set<string>(); private towns: (Line & { w: number })[] = []; private caps?: string;
  /** the parts on foot of the way that is shown: xyz.. each. null: no way */
  way(walks: ArrayLike<number>[] | null) { this.path = walks ?? []; this.tracks = []; this.stale = true; }
  /** the rides on the street of the same way */
  rides(l: ArrayLike<number>[]) { if (!l.length && !this.tracks.length) return; this.tracks = l; this.stale = true; }
  setLang(l: Lang) { if (l === this.lang) return; this.lang = l; this.labels = []; this.job = null; }
  clear() { this.blocks.clear(); this.towns = []; this.asked = new Set(); this.roman.clear(); this.nearby.clear(); this.labels = []; this.words.clear(); this.album.clear(); this.path = []; this.tracks = []; this.job = null; }
  /** streets that could be taken for one of the way */ private nearby = new Map<Line, Line[]>();
  private follow() { this.stale = false; this.nearby.clear(); for (const l of this.blocks.values()) for (const q of l) { q.way = undefined; q.soft = false; } const all = [...this.blocks.values()].flat(); for (const list of [this.path, this.tracks]) for (const p of list) for (const [l, r] of along(p, all)) { if (!l.way) { l.way = r; l.soft = list === this.tracks; } else if (!l.soft || list === this.tracks) l.way = [Math.min(l.way[0], r[0]), Math.max(l.way[1], r[1])]; } }

  // --- words
  private word(l: Line, up = false): Word {
    let text = written(l.name, (l.spot ? undefined : this.roman.get(l.name)) ?? l.latin, this.lang); if (l.spot) text = text.toLocaleUpperCase(OTHER.test(text) ? undefined : this.caps); const way = !!l.way && !l.soft, joined = !LOOSE.test(text), size = (l.spot ? 12.5 : way ? 14.5 : l.rank < 2 ? 14 : l.rank < 3 ? 13.5 : l.rank < 5 ? 12.5 : 12) + (joined ? 1 : 0), weight = way || l.rank < 3 || l.spot ? 700 : 600, key = `${size}|${weight}|${l.spot ? 1 : up ? 2 : 0}|${text}`; let w = this.words.get(key); if (w) return w;
    this.words.set(key, (w = { key, text, plain: plain(text), size, weight, w: 0, joined, wide: !!l.spot, up })); this.measure(w); return w;
  }
  private measure(w: Word) { style(this.pen, w); w.w = w.up ? letters(w.text).length * w.size * 1.04 : this.pen.measureText(w.text).width; }
  /** the picture of a word whose ends lie `bend` pixels below its middle */
  private picture(ink: Sheet, l: Label, bend: number): Stamp { const tone = l.way && !l.line.soft ? 1 : l.line.spot ? 0.7 : l.line.rank < 3 ? 0.45 : 0, key = `${l.word.key}|${tone}|${this.dark ? 1 : 0}|${bend}`, was = this.album.get(key); if (was && !ink.old(was)) return was; this.painted++; return this.album.put(key, write(ink, l.word, tone, this.dark, bend)); }

  // --- where a street lies on the screen
  /** a place on a street: x, y, z */
  private spot(l: Line, s: number): [number, number, number] { const y = this.high(l); if (l.n < 2) return [l.p[0], y[0], l.p[1]]; let i = 1; while (i < l.n - 1 && l.cum[i] < s) i++; const t = clamp((s - l.cum[i - 1]) / (l.cum[i] - l.cum[i - 1] || 1), 0, 1), o = i * 2 - 2; return [l.p[o] + (l.p[o + 2] - l.p[o]) * t, y[i - 1] + (y[i] - y[i - 1]) * t, l.p[o + 1] + (l.p[o + 3] - l.p[o + 1]) * t]; }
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
  private *choose(R: NameRules, far: number, later: Later[]): Generator<void> {
    const { W, H } = this, m = this.then, pass = ++this.pass, taken = [...R.boxes], line = R.line ?? [], E = R.edge, x0 = E.left + 6, x1 = W - E.right - 6, y0 = E.top + 6, y1 = H - E.bottom - 6, mpp = (d: number) => (2 * this.tan * d) / H, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, sx = Math.hypot(m[0], m[4], m[8]), sy = Math.hypot(m[1], m[5], m[9]), cand: { l: Line; v: number }[] = [], own = new Map<Line, Label[]>(); for (const l of this.labels) { if (!l.on) continue; const o = own.get(l.line); if (o) o.push(l); else own.set(l.line, [l]); } let n = 0;
    for (const list of this.blocks.values()) for (const l of list) {
      if (!(++n & 127)) yield; const x = (l.x0 + l.x1) / 2, z = (l.z0 + l.z1) / 2, r = Math.hypot(l.x1 - l.x0, l.z1 - l.z0) / 2 + 50, y = 0, w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w < 1 - r || w - r > far) continue; const px = m[0] * x + m[4] * y + m[8] * z + m[12], py = m[1] * x + m[5] * y + m[9] * z + m[13]; if (Math.abs(px) > w + r * (sx + 1) + 60 || Math.abs(py) > w + r * (sy + 1) + 60) continue;
      const near = mpp(Math.max(1, w - r)), had = own.has(l), lim = rankAt(near / (had ? 1.18 : 1)); if ((!l.way || l.soft) && l.rank > lim) continue; if (l.soft && !had && (l.way![1] - l.way![0]) / near < l.name.length * 4) continue; if (!had && !l.way && l.len / near < l.name.length * 5.4) continue; const q = Math.max(1, w), dx = ((px / q) * 0.5 + 0.5) * W - cx, dy = (0.5 - (py / q) * 0.5) * H - cy;
      cand.push({ l, v: (l.soft ? 300 : l.way ? 2000 : 0) + (8 - l.rank) * 90 + Math.min(120, l.len / near / 8) - Math.min(260, Math.hypot(dx, dy) * 0.22) + (had ? 130 : 0) });
    }
    yield; for (const l of this.towns) { const w = m[3] * l.x0 + m[11] * l.z0 + m[15]; if (w < 10 || w > far) continue; const px = m[0] * l.x0 + m[8] * l.z0 + m[12], py = m[1] * l.x0 + m[9] * l.z0 + m[13]; if (Math.abs(px) > w * 1.1 || Math.abs(py) > w * 1.3 || mpp(w) < HIGH / (own.has(l) ? 1.2 : 1)) continue; const least = mpp(w) < 2.6 ? 3 /* so low only a few of them are in the picture */ : 5 + mpp(w) * 0.45; if (l.w < least) continue; cand.push({ l, v: 560 + Math.min(18, l.w) * 14 + (own.has(l) ? 60 : 0) }); }
    yield; let quarters = 0; const enough = clamp(Math.round(((x1 - x0) * (y1 - y0)) / 70000), 3, 11); cand.sort((a, b) => b.v - a.v); const most = clamp(Math.round(((x1 - x0) * (y1 - y0)) / (R.calm ? 46000 : 32000)), 6, R.calm ? 20 : 32), names = new Map<string, [number, number][]>(), said = new Set((R.said ?? []).map(plain)), fresh: Label[] = [], offs = (w: Word) => [0, ...[9, 19, 29, 42 /* past the badge of the traveller */].flatMap((d) => [d + w.size / 2, -d - w.size / 2])] /* beside the dots, wherever on the street the visitor walks */; let left = most;
    const inside = (q: Box, out: number) => q[0] > x0 - out && q[2] < x1 + out && q[1] > y0 - out && q[3] < y1 + out;
    /** `stay`: it stands already. It may touch the edge and a dot or two of the way: better than to go and come again */
    const free = (b: Bow, w: Word, pad: number, same: number, stay = false): Box[] | null => { if (names.get(w.plain)?.some((q) => Math.hypot(q[0] - b.x, q[1] - b.y) < same)) return null; const bx = this.boxes(b, w); let dots = 0; for (const q of bx) { if (!inside(q, stay ? 5 : 0) || meets(q, taken, pad)) return null; if (meets(q, line, stay ? -2 : w.wide ? 3 : pad) && (!stay || w.wide || ++dots > 2)) return null; } return bx; };
    const fits = (b: Bow, w: Word, pad: number, same: number, stay = false): boolean => { const bx = free(b, w, pad, same, stay); if (!bx) return false; taken.push(...bx); const o = names.get(w.plain); if (o) o.push([b.x, b.y]); else names.set(w.plain, [[b.x, b.y]]); return true; };
    const back = this.back.fromArray(m).invert().elements, ground = (x: number, y: number, h: number): [number, number] | null => { const u = (x / W) * 2 - 1, v = 1 - (y / H) * 2, at = (d: number, i: number) => (back[i] * u + back[4 + i] * v + back[8 + i] * d + back[12 + i]) / (back[3] * u + back[7] * v + back[11] * d + back[15]), a = at(0.2, 1), b = at(0.8, 1), t = (h - a) / (b - a); if (!Number.isFinite(t)) return null; const ax = at(0.2, 0), az = at(0.2, 2); return [ax + (at(0.8, 0) - ax) * t, az + (at(0.8, 2) - az) * t]; };
    /** a word beside its street must not stand as near to another one */
    const clear = (b: Bow, l: Line, s: number, w: Word, k?: number): boolean => { const h = this.spot(l, s)[1], g = [0, -0.35, 0.35].map((t) => ground(b.x + Math.cos(b.a) * t * w.w, b.y + Math.sin(b.a) * t * w.w, h)); let o = this.nearby.get(l); if (!o) this.nearby.set(l, (o = beside(l, this.blocks.values(), l.way ?? [0, l.len]))); return g.some((q) => !q) || reads(l, o, g as [number, number][], k); };
    /** 0: no doubt whose name it is. 1.5: as good as nowhere else, but close enough to the dots of the way to be taken for it; a crooked lane often has no better place. null: no */
    const doubt = (b: Bow, l: Line, s: number, w: Word, o: number, stays = false): number | null => (!o || clear(b, l, s, w, stays ? 0.8 : undefined) ? 0 : !l.soft && Math.abs(o) < 40 && clear(b, l, s, w, 0.75) ? 1.5 : null);
    /** can it stand there in a later picture? */
    const then = (q: Later, l: Line, s: number, w: Word, turn: boolean | null, side: number, force = !!l.way): boolean => { const c = this.lay(q.m, l, s, w.w, turn, w.joined, true, force, w.up); return !!c && c.turn === turn && !(w.up && Math.sin(c.a) < 0.75) && !this.boxes(this.beside(c, side), w).some((k) => !inside(k, 3) || meets(k, q.boxes) || meets(k, q.line, -2)); };
    // Nothing begins that would have to go again before one has read it. How many of the pictures to come it lasts: clear of what is covered then, not too fast, still large enough a street
    const lasts = (b: Bow, l: Line, s: number, w: Word, side: number): number => { let n = 0; for (const q of later) { const p = this.spot(l, s); if (!this.put(q.m, p[0], p[1], p[2], MID)) break; const X1 = X[MID], Y1 = Y[MID], d = T[MID]; if (X1 < x0 || X1 > x1 || Y1 < y0 || Y1 > y1 || Math.hypot(X1 - b.x, Y1 - b.y) > 30 + q.t * (l.rank < 3 || l.spot || l.way ? 420 : 260) || !(l.way || (l.spot ? mpp(d) > HIGH / 1.2 : l.rank <= rankAt(mpp(d) / 1.18)))) break; if (R.later && !then(q, l, s, w, b.turn, side)) break; n++; } return n; }, enough2 = Math.min(2, later.length), gone = (q: Label, b: Bow | null) => !b || b.turn !== q.turn || (q.word.up && Math.sin(b.a) < 0.75);
    // A street of the way is often in the picture only in passing, and no place on it lasts. Its name then goes along with the traveller: to the nearest place on the street, beside the line or on it, where it can stay a while
    const sides = (w: Word, was: number) => offs(w).sort((o, p) => Math.abs(o - was) - Math.abs(p - was)), way1 = (l: Line, s: number) => { const p = this.spot(l, s); return this.put(m, p[0], p[1], p[2], MID) ? 26 * mpp(T[MID]) : 10; }, steps = function* (s: number, step: number, len: number): Generator<[number, boolean]> { for (const bends of [false, true] /* where the street has a corner the word lies straight, but only if it must */) for (let k = 0; k < 9; k++) for (const q of k ? [s + k * step, s - k * step] : [s]) if ((q > 0 && q < len) || !k) yield [q, bends]; };
    /** on its way there it would pass the one who moves */
    const past = (q: Label, b: Bow, w: Word): boolean => { const o = q.b, who = R.mover; if (!o || !who || q.hid) return false; const bx = this.boxes(b, w); return [0.25, 0.5, 0.75].some((t) => bx.some((k) => meets([k[0] + (o.x - b.x) * t, k[1] + (o.y - b.y) * t, k[2] + (o.x - b.x) * t, k[3] + (o.y - b.y) * t], [who], -DEEP))); };
    const unread = this.labels.filter((q) => q.on && !q.way && q.age < 1.3 && q.b).flatMap((q) => this.boxes(q.b!, q.word)); /* a name that goes along does not push away what nobody has read yet, if it can go elsewhere */
    const hold = function* (this: StreetNames, q: Label, w: Word, same: number): Generator<void, boolean> {
      const l = q.line, near = sides(w, q.side); let sure = 0, best = -3, at = q.s, side = q.side; search: for (const [s, bends] of steps(q.s, way1(l, q.s), l.len)) for (const o of near) { if (!(++n & 7)) yield; const rest = s === q.s, force = rest || bends, b = this.lay(m, l, s, w.w, q.turn, w.joined, true, force, w.up); if (gone(q, b)) break; const bx = free(this.beside(b!, o), w, rest && o === q.side ? 0 : 2, same, true); if (!bx) continue; const still = rest && o === q.side, no = doubt(b!, l, s, w, o, still); if (no === null) continue; let k = 0; while (k < later.length && then(later[k], l, s, w, q.turn, o, force)) k++; const hop = !still && (past(q, b!, w) || bx.some((k) => meets(k, unread))) ? 1 : 0, v = k - no - hop; if (v > best) { best = v; at = s; side = o; sure = k; } if (k >= enough2 && (!no || still) && !hop) break search; }
      if (best < -2.6) return false; q.s = at; q.side = side; q.sure = sure >= enough2; fits(this.beside(this.lay(m, l, at, w.w, q.turn, w.joined, true, true, w.up)!, side), w, -2, 0, true); return true;
    }.bind(this);
    /** how many of the pictures to come a name sees that may go along */
    const along1 = function* (this: StreetNames, l: Line, s: number, w: Word, turn: boolean, side: number): Generator<void, number> { const step = way1(l, s); let k = 0; for (; k < later.length; k++) { let ok = false; search: for (const [q, bends] of steps(s, step, l.len)) for (const o of sides(w, side)) { if (!(++n & 7)) yield; if (then(later[k], l, q, w, turn, o, bends)) { ok = true; s = q; side = o; break search; } } if (!ok) break; } return k; }.bind(this);
    /** what stands already: `young` ones first, they have hardly been read */
    const stand = function* (this: StreetNames, pick: (q: Label) => boolean): Generator<void> { for (const { l } of cand) for (const q of own.get(l) ?? []) { if (q.pass === pass || !pick(q)) continue; const word = q.word.up ? this.word(l, true) : this.word(l), way = !!l.way; if (q.word.plain !== word.plain || (!way && q.age > 1 && (left <= 0 || said.has(word.plain)))) continue; if (!(++n & 7)) yield; q.word = word; q.way = way; /* the exact trip has come, and this street is part of it: the same name, only stronger */ if (way) { if (!(yield* hold(q, word, 250))) continue; } else { const o = (l.spot ? LEVEL.slice().sort((a, b) => Math.abs(a - q.side) - Math.abs(b - q.side)) : [q.side]).find((o) => { const young = q.age < 1.3 /* hardly read yet: it may lie a little tighter */, b = this.lay(m, l, q.s, word.w, q.turn, word.joined, true, young, word.up); return !gone(q, b) && fits(this.beside(b!, o), word, young ? -5 : 0, (420 + word.w * 0.5) * 0.75, true); }); if (o === undefined) continue; q.side = o; } q.pass = pass; left--; if (l.spot) quarters++; } }.bind(this);
    yield* stand((q) => q.way || q.age < 1.3); let rest = false;
    for (const { l } of cand) {
      if (!(++n & 3)) yield; const word = this.word(l), way = !!l.way; if (!way && !rest) { rest = true; yield* stand(() => true); } if (left <= 0 && (!way || l.soft)) break; if (!way && said.has(word.plain)) continue; const same = way ? 330 : 420 + word.w * 0.5, had = !!own.get(l)?.some((q) => q.pass === pass);
      if (l.spot) { if (!had && quarters < enough && left > 0) for (const side of LEVEL) { const b = this.lay(m, l, 0, word.w, false, true, false, true); if (!b || lasts(b, l, 0, word, side) < enough2 || !fits(this.beside(b, side), word, 18, 400)) continue; fresh.push({ line: l, s: 0, at: 0, word, way: false, turn: false, side, off: side, ...NEW, pass }); quarters++; left--; break; } continue; }
      if (had && l.len < 150) continue; const [a, e] = l.way ?? [0, l.len]; // the place on the street that is nearest to the middle of the picture
      let best = Infinity, mid = -1, depth = 1, u = -1, v = -1; const y = this.high(l); for (let i = 0; i < l.n; i++) { const c = l.cum[i]; if ((!way && (c < a - 60 || c > e + 60)) || !this.put(m, l.p[i * 2], y[i], l.p[i * 2 + 1], 0)) continue; if (X[0] < x0 - 40 || X[0] > x1 + 40 || Y[0] < y0 - 40 || Y[0] > y1 + 40) continue; if (u < 0) u = c; v = c; const d = Math.hypot(X[0] - cx, Y[0] - cy) + (c < a - 60 || c > e + 60 ? 9999 : 0); if (d < best) { best = d; mid = c; depth = T[0]; } } if (mid < 0 || (depth > far && !way)) continue;
      const scale = mpp(depth); if (!way && l.rank > rankAt(scale)) continue; let tries = way ? 14 : 5; const spots = places(a, e, spread(scale, same * 1.3), mid), sure = way && (e - a) / scale > word.w * 0.5 ? spots.length : Infinity; /* a street of the way gets its name even where it is a little too short for it */ if (sure < Infinity) spots.push(...spots.slice(0, 3)); const own1 = spots.length; if (way) spots.push(...places(0, l.len, spread(scale, same * 1.3), mid)); /* no room where he walks: then farther along the same street */ let k = -1, done1 = had, second: { s: number; put: Word; side: number; turn: boolean; time: number; no: number } | null = null; const begin = (s: number, put: Word, side: number, turn: boolean) => { fresh.push({ line: l, s, at: s, word: put, way, turn, side, off: side, ...NEW, pass }); left--; done1 = true; };
      for (const s of spots) {
        k++; if (k === own1 && done1) break;
        if (!tries-- || (left <= 0 && !way)) break; if (s < u - 60 || s > v + 60) continue; if (own.get(l)?.some((q) => q.pass === pass && Math.abs(q.s - s) < 5)) continue; let done = false; if (way) yield;
        for (const side of way ? offs(word) : [0]) {
          let b = this.lay(m, l, clamp(s, 0, l.len), word.w, null, word.joined, false, k >= sure), put = word; if (b && Math.abs(Math.sin(b.a)) > 0.87 && DOWN.test(word.text)) { put = this.word(l, true); b = this.lay(m, l, clamp(s, 0, l.len), put.w, b.a < 0 ? !b.turn : b.turn, word.joined, false, k >= sure, true); } if (!b) break;
          const time = lasts(b, l, clamp(s, 0, l.len), put, side); if (!way && time < enough2) break; const no = way ? doubt(this.beside({ ...b }, side), l, clamp(s, 0, l.len), put, side) : 0; if (no === null) continue; /* of the places beside the way the first one that stays longest */ if (way && (no || time < later.length)) { if (time - no > (second ? second.time - second.no : -2) && free(this.beside({ ...b }, side), put, 2, same)) second = { s, put, side, turn: b.turn, time, no }; continue; }
          if (!fits(this.beside(b, side), put, way ? 2 : 7, same)) continue; begin(s, put, side, b.turn); done = true; break;
        } if (done && l.len < 150) break;
      }
      if (second && !done1 && (second.time >= enough2 || (yield* along1(l, second.s, second.put, second.turn, second.side)) >= enough2)) { const { s, put, side, turn } = second, b = this.lay(m, l, clamp(s, 0, l.len), put.w, turn, word.joined, false, true, put.up); if (b && fits(this.beside(b, side), put, 2, same)) begin(s, put, side, turn); }
    } if (!rest) yield* stand(() => true);
    for (const l of this.labels) l.on = l.pass === pass; for (const f of fresh) if (!this.follows(f) && this.labels.length < MOST) this.labels.push(f);
  }

  /** The name that leaves goes over to the other place, when that is near: on the second carriageway, past a corner. Else one would see it twice for a moment. */
  private follows(f: Label): boolean {
    const o = this.labels.find((q) => !q.on && q.a > 0.3 && !q.line.spot && q.b && q.word.plain === f.word.plain && q.word.up === f.word.up), m = this.pv.elements; if (!o) return false; const old = this.spot(o.line, clamp(o.at, 0, o.line.len)), [s, d] = nearest(f.line, old[0], old[2]), b = d < 40 ? this.lay(m, f.line, s, f.word.w, f.turn, f.word.joined, true, true, f.word.up) : null, p = this.spot(f.line, s); if (!b || Math.cos(b.a - o.b!.a) < 0.8 /* another direction: no glide, but a new name */ || !this.put(m, p[0], p[1], p[2], MID)) return false;
    const x = o.b!.x, y = o.b!.y, dx = X[MID], dy = Y[MID], q = this.spot(f.line, f.s); if (!this.put(m, q[0], q[1], q[2], MID) || Math.hypot(X[MID] - x, Y[MID] - y) > 260) return false; o.off = (x - b.x) * Math.sin(b.a) - (y - b.y) * Math.cos(b.a); o.rx = x - dx; o.ry = y - dy; o.line = f.line; o.at = s; o.s = f.s; o.side = f.side; o.word = f.word; o.way = f.way; o.turn = f.turn; o.go = o.slip = 0; o.px = dx; o.py = dy; o.pass = f.pass; o.on = true; return true;
  }

  update(dt: number, cam: THREE.PerspectiveCamera, W: number, H: number, R: NameRules) {
    const t0 = performance.now(), on = this.enabled && R.on; if (!on && !this.labels.some((l) => l.a > 0.02)) { if (this.labels.length) { this.labels = []; this.job = null; } return; } this.W = W; this.H = H; if (this.stale && !this.job) this.follow();
    cam.updateMatrixWorld(); /* the picture that is drawn now, not the last one: letters must not swim over the streets */ this.pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.tan = Math.tan((cam.fov * Math.PI) / 360); this.wait -= dt; if (dt > 0) { const q = this.pv.elements, jump = Math.abs(q[12] - this.last[12]) + Math.abs(q[15] - this.last[15]) > 3000 * dt + 60, k = jump ? 1 : Math.min(1, dt * 6); for (let i = 0; i < 16; i++) { this.speed[i] += ((jump ? 0 : (q[i] - this.last[i]) / dt) - this.speed[i]) * k; this.last[i] = q[i]; } }
    if (dt > 0 && this.leapt()) { this.labels = []; this.job = null; this.wait = 0; }
    if (on && !this.job && this.wait <= 0) { this.wait = 0.2; this.then.set(this.pv.elements); for (let i = 0; i < 16; i++) this.soon[i] = this.then[i] + this.speed[i] * SOON; const e = cam.matrixWorld.elements, down = e[9], h = Math.max(20, e[13] - this.ground(e[12], e[14])); this.job = this.choose(R, clamp((h / Math.max(0.12, down)) * 2.4, 500, 16000), R.later?.() ?? [{ t: SOON, m: this.soon, boxes: [], line: [] }]); } // farther away than about twice the middle of the picture the letters would lie over each other
    if (this.job) do { if (this.job.next().done) { this.job = null; break; } } while (performance.now() - t0 < Math.max(SLICE, dt * 50) /* a slow device gets names as well: a twentieth of its time */);
    for (const l of this.labels) {
      const show = on && l.on && !l.hid; l.a = clamp(l.a + (!show ? -dt / (l.hid ? 0.12 : 0.2) : l.pic ? dt / 0.28 : 0), 0, 1); if (!l.a && !show && !l.hid) continue; const w = l.word; if (l.at !== l.s) { l.go += ((l.s - l.at) * 14 - l.go * 7.5) * dt; l.at += l.go * dt; if (Math.abs(l.s - l.at) < 0.02 && Math.abs(l.go) < 0.05) { l.at = l.s; l.go = 0; } } l.b = this.lay(this.pv.elements, l.line, clamp(l.at, 0, l.line.len), w.w, l.turn, w.joined, true, true, w.up); if (!l.b) { l.a = 0; continue; } l.age += dt; l.dry += dt; if (l.off !== l.side) { l.slip += ((l.side - l.off) * 20 - l.slip * 9) * dt; l.off += l.slip * dt; if (Math.abs(l.side - l.off) < 0.05 && Math.abs(l.slip) < 0.2) { l.off = l.side; l.slip = 0; } } this.beside(l.b, l.off); if (l.line.spot) continue;
      // From one picture to the next a word goes with its place on the street exactly; its direction and its distance from there follow softly, because the points of the street that it follows change
      const b = l.b, p = this.spot(l.line, clamp(l.at, 0, l.line.len)); if (!this.put(this.pv.elements, p[0], p[1], p[2], MID)) continue; const k = Number.isNaN(l.rx) || !dt ? 1 : 1 - Math.exp(-dt * 9), x = b.x - X[MID], y = b.y - Y[MID]; if (Number.isNaN(l.rx)) l.rx = x; l.rx += (x - l.rx) * k; l.ry += (y - l.ry) * k; l.ra += (b.a - l.ra) * k; b.x = X[MID] + l.rx; b.y = Y[MID] + l.ry; b.a = l.ra;
    }
    // Who moves comes across a name, or the name glides past him: it goes out, never half below the badge. One of the way comes again at its new place, but only where it can be read in peace
    const who = R.mover ? [R.mover] : []; for (const l of this.labels) {
      if (!l.b) continue; const was = l.hid; l.hid = who.length > 0 && ((was && !l.sure) || this.boxes(l.b, l.word).some((o) => meets(o, who, was ? 4 : -DEEP))); if (!l.hid) continue; if (!was) l.a = Math.max(0, l.a - dt / 0.12) /* in this picture already: a slow device shows few of them */; if (!l.way) l.on = false; if (!l.a) { l.at = l.s; l.off = l.side; l.go = l.slip = 0; l.rx = NaN; }
    }
    // The camera pulls back faster than a slow device chooses, and the names of a town slide into one heap: of two that lie across each other one goes at once
    const up = this.labels.filter((l) => l.on && !l.hid && l.b && l.a > 0); for (const i of crowded(up.map((l) => ({ boxes: this.boxes(l.b!, l.word), v: (l.way && !l.line.soft ? 3000 : l.line.spot ? 700 : (8 - l.line.rank) * 90) + l.a * 60 })))) { const l = up[i]; l.on = false; l.a = Math.max(0, l.a - dt / 0.12); }
    if (this.labels.some((l) => !l.a && !l.on)) this.labels = this.labels.filter((l) => l.a || l.on); this.cost = this.cost * 0.95 + (performance.now() - t0) * 0.05;
  }
  /** Another picture altogether: someone has moved the film, or it begins. What was chosen for the old one would lie across the new one. */
  private leapt(): boolean { let far = false; for (const l of this.labels) { const p = this.spot(l.line, clamp(l.at, 0, l.line.len)), ok = this.put(this.pv.elements, p[0], p[1], p[2], MID); if (ok && l.a > 0 && Math.hypot(X[MID] - l.px, Y[MID] - l.py) > LEAP) far = true; l.px = ok ? X[MID] : NaN; l.py = Y[MID]; } return far; }
  /** Lays the words on the sheet. Painting one takes a phone a few milliseconds: one at most for one picture, and a bend that changes all the time is followed in steps. */
  draw(ink: Sheet) {
    const n = G.gEnv[1]; if (this.dark ? n < 0.42 : n > 0.48) this.dark = !this.dark; let left = 1;
    for (const l of this.labels) { const b = l.b; if (!b) continue; const bend = bent(l.pic ? l.bend : 0, (Math.tan(b.c) * l.word.w) / 4); if ((ink.old(l.pic) || (bend !== l.bend && l.dry > 0.3) || l.dark !== this.dark || l.of !== l.word) && left > 0) { const n = this.painted; l.pic = this.picture(ink, l, bend); l.bend = bend; l.dark = this.dark; l.of = l.word; l.dry = 0; left -= this.painted - n; } if (l.pic) ink.put(l.pic, b.x, b.y, l.a * l.a * (3 - 2 * l.a), b.a); }
  }
  /** where no card of a sight may begin: the names of the walked streets, which matter more, and those that nobody has read yet. x0, y0, x1, y1 */
  get kept(): Box[] { const o: Box[] = []; for (const l of this.labels) if (l.on && !l.hid && ((l.way && !l.line.soft) || l.age < 1.5) && l.b && l.pic) o.push(...this.boxes(l.b, l.word)); return o; }
  /** for tests: what is written now */
  get shown() { return this.labels.filter((l) => l.on).map((l) => ({ text: l.word.text, way: l.way, rank: l.line.rank })); }
}

/** a part of town is no point: its name makes room for the way, so many pixels up or down */
const LEVEL = [0, 18, -18, 36, -36];
/** so far may the one who moves come over the edge of a name, pixels: no letter is lost yet */
const DEEP = 6, /** and so far two names over each other */ OVER = 4;
const NEW = { go: 0, slip: 0, a: 0, on: true, age: 0, rx: NaN, ry: 0, ra: 0, px: NaN, py: 0, b: null, hid: false, sure: false, pic: null, of: null, bend: 0, dark: false, dry: 9 };
function style(c: CanvasRenderingContext2D, w: Word) { c.font = `${w.weight} ${w.size}px ${FONT}`; try { (c as unknown as { letterSpacing: string }).letterSpacing = w.joined ? '0px' : w.wide ? '2.2px' : '0.3px'; } catch { /* older browsers write it closer */ } }
const mix = (a: number[], b: number[], t: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join()})`;
/** two canvases to prepare a word on */
const desk: CanvasRenderingContext2D[] = [];
function clean(i: number, w: number, h: number) { const x = (desk[i] ??= document.createElement('canvas').getContext('2d')!), c = x.canvas; if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); } x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h); return x; }
/** Paints a word: dark letters with a light rim that ends softly, at night the other way round. `tone` 0..1: how strong. */
function write(ink: Sheet, w: Word, tone: number, dark: boolean, bend: number): Stamp {
  const over = clamp(4 / ink.ratio, 1, 2), r = ink.ratio * over, pad = 7, up = w.size * 0.62 + pad, wide = w.w + pad * 2, high = up * 2 + Math.abs(bend), mid = up - Math.min(0, bend), W = Math.ceil(wide * r), H = Math.ceil(high * r);
  const halo = dark ? '#0d1430' : '#fffef9', col = dark ? mix([219, 227, 247], [255, 255, 255], tone) : mix([51, 61, 92], [8, 26, 92], tone), x = clean(0, W, H); style(x, w); x.textBaseline = 'middle'; x.textAlign = 'left'; x.lineJoin = 'round'; x.direction = RTL.test(w.text) ? 'rtl' : 'ltr'; x.strokeStyle = halo; x.fillStyle = col; x.lineWidth = 3.6;
  const half = w.w / 2, R = bend ? (half * half) / (2 * bend) : 0, part = w.up || (bend && !w.joined); let put: ((f: (t: string, x: number, y: number) => void) => void);
  if (part) { // letter by letter, each at its place on the curve
    const l = letters(w.text), at = [0]; if (w.up) for (let i = 1; i <= l.length; i++) at.push((w.w * i) / l.length); else { let t = ''; for (const q of l) { t += q; at.push(x.measureText(t).width); } } if (w.up) x.textAlign = 'center';
    put = (f) => l.forEach((q, i) => { const m = (at[i] + at[i + 1]) / 2 - half, a = R ? m / R : 0; x.setTransform(r, 0, 0, r, (wide / 2 + (R ? Math.sin(a) * R : m)) * r, (mid + (R ? (1 - Math.cos(a)) * R : 0)) * r); x.rotate(a - (w.up && !LYING.test(q) ? Math.PI / 2 : 0)); f(q, w.up ? 0 : at[i] - half - m, 0.6); });
  } else put = (f) => { x.setTransform(r, 0, 0, r, 0, 0); f(w.text, pad, up + 0.6); };
  put((t, a, b) => x.strokeText(t, a, b)); put((t, a, b) => x.fillText(t, a, b));
  const soft = (c: CanvasRenderingContext2D, h: number) => { c.setTransform(1, 0, 0, 1, 0, 0); c.shadowColor = halo; c.shadowBlur = 3.2 * r; c.drawImage(x.canvas, 0, 0, W, h, 0, 0, W, h); c.shadowColor = 'transparent'; };
  return ink.stamp(wide, high, wide / 2, mid, (c) => {
    if (part || !bend) return soft(c, H); // joined letters: the whole word in upright slices, each a little lower than the one before it
    const h = Math.ceil(up * 2 * r), y = clean(1, W, h); soft(y, h); c.setTransform(1, 0, 0, 1, 0, 0); for (let i = 0; i < W; i += 2) { const m = (i + 1) / r - wide / 2; c.drawImage(y.canvas, i, 0, 2, h, i, (mid - up + (m * m) / (2 * R)) * r, 2, h); }
  }, over);
}
