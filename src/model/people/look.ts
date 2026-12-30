/** Who somebody is: age, build and clothes in the calm colours of the model, with a hint of the country. */
import { rng } from '../../core/math';
import type { Dress, StyleProfile } from '../../core/style';
import { Has, has, hem, type Wear } from './figure';

export const enum Idle { Relaxed, Phone, Clasped, Crossed }
export interface Look { wear: Wear; scale: number; stride: number; swing: number; lean: number; idle: Idle; carrier: boolean; phone: boolean; /** a child who walks along, hand in hand */ child: Look | null }
export type PeopleStyle = StyleProfile['people'];
export const ANYONE: PeopleStyle = { skin: [0xe3b796, 0xd8a786, 0xb98260, 0x8f5f45], hair: [0x4a3a30, 0x2f2723, 0x7a5c42, 0x9a7a55], headscarf: 0, sunhat: 0.05, bright: 0.12 };

const list = (s: string) => s.split(' ').map((h) => parseInt(h, 16));
// clay, stone and slate for most of them, a few in the colours of the model; orange and royal blue stay with the traveller
const CALM = list('e6e3da d6d3c9 c3c8cb a9b2b9 8d99a4 6c7986 56637a 9aa58c b8b39c c9bba2 b7a48c a7b7c4'), STRONG = list('b98a94 5f93a8 7fa37a c76f5a d9b25c 6f86b5'), LOW = list('56627a 6b7688 454f62 8b8878 a79c86 3d4657 7b8494 5d6660'), LIGHT = list('dcd7ca c8bda6 b4bec7'),
  SUIT = list('4a5568 5a6272 3e4759 6e6a68'), BAGS = list('8a7358 5f6975 7c8f7a a35f4c 4f6b80 b59a6e'), CAPS = list('eceae3 56627a b7664e 8fa3b0'), STRAW = list('dfcfa4 e8dfc6 cbb98f'), SCARF = list('e3ddd0 c9bfae 9fb0bd 6f87a0 b98c86 8fa392 5a6170 d9c39c');
type R = () => number;
const one = <T>(r: R, l: readonly T[]) => l[Math.min(l.length - 1, Math.floor(r() * l.length))];

/** garments one really sees in the street there: top, bottom (none = one cloth), hem height, width, headwear */
interface Garb { sex?: 'm' | 'w'; top: number[]; low?: number[]; hem: number; wide?: number; scarf?: number; hat?: number /* share with a small white cap */ ; cloth?: number /* white head cloth */ }
const G = (sex: Garb['sex'], top: string, h: number, o: Omit<Partial<Garb>, 'low'> & { low?: string } = {}): Garb => ({ sex, top: list(top), hem: h, ...o, low: o.low ? list(o.low) : undefined });
const GARB: Record<Dress, Garb[]> = {
  thobe: [G('m', 'f2f0ea f2f0ea e6e0d3 cfcabd', 0.09, { wide: 0.25, cloth: 0.6, hat: 0.2 })], abaya: [G('w', '3a3c48 454452 52474f 414f5b', 0.05, { wide: 0.4, scarf: 1 })],
  djellaba: [G('m', 'd6c9b0 9a8468 7f8990 c6c0b5', 0.1, { wide: 0.35, hat: 0.35 }), G('w', 'a3696c 6d8f98 c2966a 7f7290 cdbb9d', 0.08, { wide: 0.35, scarf: 0.8 })], galabeya: [G('m', 'c9d1d5 e6e2d7 acb6bb d5ccb8', 0.1, { wide: 0.4, hat: 0.25 })],
  kurta: [G('m', 'ece7da d5c5a3 a3b3bf 93a083', 0.52, { low: 'ece7da e0d8c8 56627a', wide: 0.15 }), G('w', 'c07a68 d3a15c 5f9a97 8f7aa3 d4b364', 0.5, { low: 'ece7da 56627a d9c39c', wide: 0.3, scarf: 0.2 })], sari: [G('w', 'c07a68 d3a15c 5f9a97 a07aa0 d4b364 7c8fb8', 0.06, { wide: 0.2 })],
  lungi: [G('m', 'e3ded2 c9d3da 9caa97', 0.16, { low: '8593a8 b0795f 7a9a86', wide: 0.1 })], sarong: [G('m', 'e8e3d8 d3c7b0 9caa97', 0.14, { low: '8a6f5f 5f7796 746a76', wide: 0.1 }), G('w', 'e8e3d8 d9bcb6 c6d1c0 d3ac68', 0.1, { low: '99667a 6f968a 93704f', wide: 0.1 })],
  gho: [G('m', '86675f 6a6d7a 9a8063 878a86', 0.55, { low: '4a4d57', wide: 0.2 })], kimono: [G('w', '6a7796 98798a 83998f c6b8a5 b7848a 9dadbd', 0.08, {}), G('m', '6c7480 7a7a7e 86817a', 0.1, {})], hanbok: [G('w', 'ede8de e2cbcf d3ddcf e8dab6', 0.06, { low: 'c07a80 6d8bb0 77a598 9f8ab4 d5a3ab', wide: 1 })],
  boubou: [G('m', 'ece7da a3bfd3 7d9cc4 c2ae85', 0.12, { wide: 0.7, hat: 0.7 }), G('w', 'd3ac68 8f7aa3 7fae95 c58561 6f93b8', 0.07, { wide: 0.7 })], wax: [G('w', 'd39a5a bd7a68 5f8fb0 77a588 9a789f', 0.2, { wide: 0.3 })], kanzu: [G('m', 'f2f0ea f2f0ea e8dfce', 0.09, { wide: 0.3, hat: 0.75 })],
  pollera: [G('w', 'e3d8c8 bd7a68 7c93b5', 0.4, { low: 'bd7a68 77a588 8f7aa3 c58561', wide: 1, hat: 0.85 })], netela: [G('w', 'f0ede4 f0ede4 e8dfce', 0.12, { wide: 0.45, scarf: 0.8 })],
};

export function makeLook(key: number, P: PeopleStyle = ANYONE, dress: StyleProfile['dress'] = undefined): Look {
  const r = rng(Math.floor(((key % 1) + 1) * 1e9) % 0x7fffffff ^ Math.floor(key * 977)); r(); r();
  let g: Garb | null = null, q = r(); for (const d of dress ?? []) if ((q -= d.w) < 0) { g = one(r, GARB[d.kind]); break; }
  const woman = g?.sex ? g.sex === 'w' : r() < 0.5, old = r() < 0.17, tourist = !g && !old && r() < 0.14 + 0.5 * P.sunhat, office = !g && !tourist && !old && r() < 0.2, sunny = Math.min(1, P.sunhat * 4);
  const w: Wear = { skin: one(r, P.skin), hair: old ? one(r, [0xb9b6b0, 0xd5d2cb, 0x9c9a97]) : one(r, P.hair), top: r() < 0.12 + P.bright * 0.35 ? one(r, STRONG) : one(r, CALM), bottom: one(r, LOW), accent: one(r, BAGS), flags: 0 };
  let covered = false;
  if (g) {
    w.top = one(r, g.top); w.bottom = g.low ? one(r, g.low) : w.top; w.flags |= hem(g.hem, g.wide ?? 0); const h = r();
    if (r() < (g.scarf ?? 0)) { w.flags |= has(Has.Scarf); w.accent = one(r, SCARF); covered = true; } else if (h < (g.cloth ?? 0)) { w.hair = 0xf2f0ea; w.flags |= has(Has.Long); covered = true; } else if (h < (g.cloth ?? 0) + (g.hat ?? 0)) { w.flags |= has(Has.HatTop); w.accent = woman ? 0x6b5a4a : 0xefece3; covered = true; }
  } else if (office) { w.top = one(r, SUIT); w.bottom = r() < 0.6 ? w.top : one(r, LOW); if (woman && r() < 0.45) w.flags |= hem(0.5) | has(Has.BareLegs); }
  else {
    const warm = r() < 0.45 + 0.5 * sunny; if (warm) w.flags |= has(Has.ShortSleeve);
    if (woman && r() < 0.3 + 0.2 * sunny) { w.flags |= hem(one(r, [0.48, 0.4, 0.28]), 0.3 + r() * 0.5) | has(Has.BareLegs); w.bottom = r() < 0.6 ? w.top : one(r, [...LIGHT, ...LOW]); } else if (warm && r() < (tourist ? 0.6 : 0.14) * (0.4 + sunny)) { w.flags |= has(Has.BareLegs); w.bottom = one(r, LIGHT); }
  }
  if (woman && !covered && !g && r() < P.headscarf) { covered = true; w.flags = (w.flags & ~has(Has.ShortSleeve, Has.BareLegs)) | has(Has.Scarf); if (w.flags & has(Has.Skirt) || r() < 0.6) { w.flags = (w.flags & 0xffff) | hem(one(r, [0.5, 0.12, 0.1]), 0.3); if (r() < 0.6) w.bottom = w.top; } w.accent = one(r, SCARF); }
  if (!covered) {
    if (woman) w.flags |= old ? 0 : r() < 0.55 ? has(Has.Long) : r() < 0.6 ? has(Has.Bun) : 0; else if (r() < (old ? 0.4 : 0.07)) w.hair = w.skin;
    if (!g && !office && r() < Math.min(0.75, P.sunhat * (tourist ? 2.4 : 0.8) + (tourist ? 0.12 : 0.05))) { const cap = r() < (woman ? 0.25 : 0.6); w.flags = (w.flags & ~has(Has.Bun)) | has(Has.HatTop, cap ? Has.Visor : Has.Brim); w.accent = one(r, cap ? CAPS : STRAW); }
  }
  const l = r(); if (tourist ? l < 0.7 : !g && !old && l < 0.18) w.flags |= has(Has.Pack); else if (!g && (woman ? l < 0.6 : l < 0.14)) w.flags |= has(Has.Bag);
  const carrier = !(w.flags & has(Has.Pack)) && r() < (old || g ? 0.2 : 0.12), phone = !old && r() < 0.1, kid = !tourist && !office && !old && !carrier && r() < 0.15; if (carrier) w.flags |= has(Has.Carrier);
  const m = r(), idle = phone || (!old && m < 0.3) ? Idle.Phone : m < 0.55 ? Idle.Relaxed : m < 0.75 && !carrier ? Idle.Clasped : m < 0.88 && !carrier ? Idle.Crossed : Idle.Relaxed; if (idle === Idle.Phone) w.flags |= has(Has.Phone);
  return { wear: w, scale: ((woman ? 1.635 : 1.75) + (r() + r() - 1) * 0.085 - (old ? 0.04 : 0)) / 1.77, stride: (old ? 0.8 : 1) * (g && g.hem < 0.25 && (g.wide ?? 0) < 0.15 ? 0.85 : 1), swing: old ? 0.65 : 0.85 + r() * 0.4, lean: old ? 0.08 + r() * 0.1 : r() * 0.03, idle, carrier, phone, child: kid ? child(r, P, w.skin) : null };
}
function child(r: R, P: PeopleStyle, skin: number): Look {
  const girl = r() < 0.5, h = 1.02 + r() * 0.4, top = one(r, STRONG), w: Wear = { skin, hair: one(r, P.hair), top, bottom: one(r, LOW), accent: one(r, STRONG), flags: has(Has.ShortSleeve) | (girl ? has(r() < 0.6 ? Has.Long : Has.Bun) : 0) };
  if (girl && r() < 0.4) { w.flags |= hem(0.5, 0.6) | has(Has.BareLegs); w.bottom = top; } else if (r() < 0.35) w.flags |= has(Has.BareLegs); if (r() < 0.3) w.flags |= has(Has.Pack); else if (r() < P.sunhat * 2 + 0.1) w.flags |= has(Has.HatTop, Has.Visor);
  return { wear: w, scale: h / 1.8, stride: 1.05, swing: 1.1, lean: 0.01, idle: Idle.Relaxed, carrier: false, phone: false, child: null };
}
