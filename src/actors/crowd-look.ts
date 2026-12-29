/** Who walks down a street: age, build, clothes and luggage of one passer-by, drawn from the StyleProfile of the place. */
import { rng } from '../core/math';
import type { Dress, StyleProfile } from '../core/style';
import { Bit } from './crowd-body';

export const enum Pat { Plain, Stripes, Checks, Print, Border, Tee, Knit }
export const enum Idle { Relaxed, Phone, Clasped, Bag, Crossed }
export interface Look {
  /** per-instance attributes that never change: colours (packed sRGB), build, garment lengths */
  fixed: Float32Array;
  scale: number; stride: number; swing: number; lean: number; idle: Idle; carrier: boolean; phone: boolean;
  /** a child who walks along, hand in hand */
  child: Look | null;
}
const list = (s: string) => s.split(' ').map((h) => parseInt(h, 16));
const C = {
  calm: list('f1efe9 e6dfd2 ccd2d6 8d959d 4b5662 2d3541 202429 7f8b70 aaa08d 5d718c dcd3c0 36506e'), bright: list('cf4a36 25938f d99c34 2f6fb5 bd5c79 7a55a0 4f9759 ecd07a de8a5e 6fb0cf'),
  trousers: list('3d5473 5a7596 2b3a52 b5a07e 8f7d60 24262b 6b6f75 5e6049 34373d'), light: list('e9e6de c9bda3 9fb3c4 b5a07e 6f7d8c'), suit: list('2a303b 3a3f47 4a4f58 23262c 5b5148'), shirt: list('f2f1ec dfe7ef cdd9e6 f2f1ec'),
  shoe: list('e8e6e1 2a2826 5a4030 3c4654 b9b4aa 7a3b33'), bag: list('2c3138 4a5d4e 7b5a3c 1f6f7a a8432f 5a5f66 c2a06a 20304a'), hat: list('d9c294 e6d9b8 c9b48a 3a4250 e8e6df'),
  scarf: list('e8e0d2 c9b8a2 8d9aa8 3f5a78 a85f6a 5f7a6a 2c2d33 d8b98c 7a4a5a b9c7cf'), vivid: list('b8324a d9722e 1f8a86 6a3f94 dba52f 2f5fa8 c23d7b 3f8f52'), gold: list('e0b84a e8cf86 c98f35'),
};
type R = () => number;
const one = <T>(r: R, l: readonly T[]) => l[Math.min(l.length - 1, Math.floor(r() * l.length))];
const mix = (a: number, b: number, t: number) => { let o = 0; for (const s of [16, 8, 0]) { const p = (a >> s) & 255, q = (b >> s) & 255; o |= Math.round(p + (q - p) * t) << s; } return o; };

interface Wear {
  sex?: 'm' | 'w'; top: string | number[]; bottom?: string | number[] /* default: same cloth as the top */; accent?: number[];
  hem?: number /* height of the skirt or robe hem, 0 = trousers */; flare?: number; sleeve?: number; cuff?: number; topPat?: Pat; pat?: Pat; bits?: number; scarf?: number /* share */; scarfColor?: number[] /* else a tone near the cloth */; head?: Partial<Record<'kufi' | 'hat' | 'cloth', number>>;
}
const b = (...i: Bit[]) => i.reduce((m, k) => m | (1 << k), 0);
/** everyday and festive garments that people really wear in the street today, cut simply */
const DRESS: Record<Dress, Wear | [Wear, Wear]> = {
  thobe: { sex: 'm', top: 'f5f3ee f5f3ee ece6d9 d9d3c6 b8b9b6', hem: 0.09, flare: 0.09, sleeve: 0.9, cuff: 0.35, bits: b(Bit.Loose), head: { cloth: 0.55, kufi: 0.2 } },
  abaya: { sex: 'w', top: '18181c 1e1c21 2b2631 3a313b 232d36 4a4038', hem: 0.05, flare: 0.14, sleeve: 0.9, cuff: 0.55, bits: b(Bit.Loose), scarf: 1, scarfColor: list('17171a 1d1c20 2c2731 d8cdbd 8b8f97 6a4d57') },
  djellaba: [{ sex: 'm', top: 'd9cbb0 8a6a4c 66727a c7c0b4 4a5563', hem: 0.1, flare: 0.12, sleeve: 0.92, cuff: 0.65, pat: Pat.Stripes, topPat: Pat.Stripes, bits: b(Bit.Loose), head: { kufi: 0.35 } }, { sex: 'w', top: '8f3f4a 3f6f7a c98a5a 5f4a7a d9c3a0 4f6f58', hem: 0.08, flare: 0.12, sleeve: 0.92, cuff: 0.6, bits: b(Bit.Loose, Bit.Sash), accent: C.gold, scarf: 0.8, scarfColor: C.scarf }],
  galabeya: { sex: 'm', top: 'c9d3d8 eceae2 a8b4bb 8d8879 66727a dcd2bd', hem: 0.1, flare: 0.13, sleeve: 0.92, cuff: 0.75, bits: b(Bit.Loose, Bit.Vneck), head: { kufi: 0.25 } },
  kurta: [{ sex: 'm', top: 'f0ece0 d9c7a0 9bb0bf 7f8f6a c08a55 5f7f9a', bottom: 'f0ece0 e4dcc8 3d4654', hem: 0.52, flare: 0.05, sleeve: 0.92, cuff: 0.15, bits: b(Bit.Loose) }, { sex: 'w', top: C.vivid, bottom: 'f0ece0 2c2f36 e0c48a 7a3340', hem: 0.5, flare: 0.08, sleeve: 1.02, cuff: 0.15, pat: Pat.Border, topPat: Pat.Plain, accent: C.gold, bits: b(Bit.Sash), scarf: 0.2 }],
  sari: { sex: 'w', top: C.vivid, hem: 0.06, flare: 0.06, sleeve: 1.24, pat: Pat.Border, accent: C.gold, bits: b(Bit.Sash) },
  lungi: { sex: 'm', top: 'e9e5da c9d5dc 8f9f8a b9a58a', bottom: '6b7f9a a8653f 4c7a63 8a4a4a', accent: list('e8e0cf 2f3a4a'), hem: 0.16, flare: 0.03, sleeve: 1.2, pat: Pat.Checks },
  sarong: [{ sex: 'm', top: 'f1ede2 d8cbb0 8f9f8a 5b6f8a', bottom: '6a4a3a 2f4a7a 4a3f4a', accent: C.gold, hem: 0.14, flare: 0.03, sleeve: 1.2, pat: Pat.Checks }, { sex: 'w', top: 'f1ede2 e0b8b4 c9d8c4 d9a84a b86a7a', bottom: '7a2f4a 2f6a58 6a3b2a 3f3f7a', accent: C.gold, hem: 0.1, flare: 0.02, sleeve: 1.05, pat: Pat.Print }],
  gho: { sex: 'm', top: '5a3a34 3b3f4a 7a5a3c 5f625f 7a3a2f', bottom: '2a2a2e', accent: list('f0ece2'), hem: 0.55, flare: 0.05, sleeve: 0.9, cuff: 0.45, pat: Pat.Stripes, topPat: Pat.Stripes, bits: b(Bit.Belt, Bit.Loose, Bit.Cuffs, Bit.Vneck) },
  kimono: [{ sex: 'w', top: '2f3f63 6f4a5c 4d6b66 c9b8a2 a85a62 8fa3b8', accent: list('e0c98a b84a4a d9d2c0 3f5a4a'), hem: 0.08, flare: 0.0, sleeve: 0.94, cuff: 1, pat: Pat.Print, topPat: Pat.Print, bits: b(Bit.Belt, Bit.Vneck, Bit.Loose, Bit.Bun) }, { sex: 'm', top: '3a4350 4a4a4f 5f5a50 2f3a3a', accent: list('1f2328 7a705c'), hem: 0.1, flare: 0.0, sleeve: 0.94, cuff: 0.85, bits: b(Bit.Belt, Bit.Vneck, Bit.Loose) }],
  hanbok: { sex: 'w', top: 'f3eee4 e8c9cf d9e4d4 f0dfae', bottom: 'c0485a 2f5a8c 3f8a78 7a5aa0 d98a9a', accent: list('b8324a 2f5fa8'), hem: 0.06, flare: 0.42, sleeve: 0.92, cuff: 0.7, bits: b(Bit.Vneck, Bit.Bun) },
  boubou: [{ sex: 'm', top: 'f0ece0 8fb8d6 3f6fb0 b9a06a 6a8f7a d9d3c6', hem: 0.12, flare: 0.24, sleeve: 0.96, cuff: 1, bits: b(Bit.Loose, Bit.Vneck), head: { kufi: 0.7 } }, { sex: 'w', top: 'd9a83c 6a4f9a 3f8f6a c2542e 2f6fa8 b83a6a', accent: C.gold, hem: 0.07, flare: 0.26, sleeve: 0.98, cuff: 1, pat: Pat.Print, topPat: Pat.Print, bits: b(Bit.Loose), scarf: 0 }],
  wax: { sex: 'w', top: 'd9861e b8382e 1f6fa8 2f8f5a 7a3f8f d4a526', accent: list('f2dc8a 14304a f0ece0 7a1f2a'), hem: 0.2, flare: 0.09, sleeve: 1.22, cuff: 0.3, pat: Pat.Print, topPat: Pat.Print, bits: b(Bit.Bun) },
  kanzu: { sex: 'm', top: 'f4f2ea f4f2ea ece4d2', hem: 0.09, flare: 0.09, sleeve: 0.9, cuff: 0.35, bits: b(Bit.Loose), head: { kufi: 0.75 } },
  pollera: { sex: 'w', top: 'e8dccb b8324a 2f6fb5 6a4a7a', bottom: 'b8324a 2f8a5a 6a3f94 c9622e 2f5fa8', accent: C.gold, hem: 0.4, flare: 0.5, sleeve: 0.92, pat: Pat.Border, bits: b(Bit.Long, Bit.Sash), head: { hat: 0.85 } },
  netela: { sex: 'w', top: 'f6f3ea f6f3ea efe6d2', accent: list('3f8f52 b8324a d9a83c 2f5fa8'), hem: 0.12, flare: 0.14, sleeve: 0.94, pat: Pat.Border, scarf: 0.8, scarfColor: list('f7f4ec f3eee0') },
};
const colors = (c: string | number[]) => (typeof c === 'string' ? list(c) : c);

interface Draft { skin: number; hair: number; top: number; bottom: number; shoe: number; accent: number; extra: number; bits: number; shoulders: number; hips: number; belly: number; head: number; hem: number; sleeve: number; leg: number; topPat: Pat; pat: Pat; flare: number; cuff: number }
/** three values 0..1 in one float; WebGL 2 promises only 16 vertex attributes */
const bytes = (...v: number[]) => v.reduce((o, x) => o * 256 + Math.round(Math.min(1, Math.max(0, x)) * 255), 0);
const pack = (d: Draft): Float32Array => new Float32Array([d.skin, d.hair, d.top, d.bottom, d.shoe, d.accent, d.extra, d.bits, bytes(d.shoulders / 2, d.hips / 2, d.belly / 2), bytes(d.head / 2, d.hem, d.leg), d.sleeve, d.topPat + 8 * d.pat + 64 * Math.round(d.flare * 30) + 1024 * Math.round(d.cuff * 15)]);

export function makeLook(key: number, style: StyleProfile): Look {
  const r = rng(Math.floor(((key % 1) + 1) * 1e9) % 0x7fffffff ^ Math.floor(key * 977)); r(); r();
  const P = style.people, cloth = () => (r() < P.bright * 0.75 ? one(r, C.bright) : one(r, C.calm)), sunny = Math.min(1, P.sunhat * 4);
  // --- garment
  let q = r(), wear: Wear | null = null; for (const d of style.dress ?? []) { if ((q -= d.w) < 0) { const w = DRESS[d.kind]; wear = Array.isArray(w) ? one(r, w) : w; break; } }
  const woman = wear?.sex ? wear.sex === 'w' : r() < 0.5, old = r() < 0.17, tourist = !wear && !old && r() < 0.16 + 0.5 * P.sunhat, office = !wear && !tourist && !old && r() < 0.2;
  const skin = one(r, P.skin), hair = old ? one(r, [0x9b9893, 0xc4c1bb, 0xb3afa8, 0x7d7973]) : one(r, P.hair);
  const d: Draft = {
    skin, hair, top: cloth(), bottom: one(r, C.trousers), shoe: one(r, C.shoe), accent: one(r, C.shirt), extra: one(r, C.bag), bits: woman ? b(Bit.Woman) : 0,
    shoulders: woman ? 0.88 + r() * 0.05 : 0.97 + r() * 0.08, hips: woman ? 0.99 + r() * 0.09 : 0.95 + r() * 0.05, belly: Math.max(0, r() * 1.5 - 0.75) * (old ? 1.3 : 0.9), head: woman ? 0.98 : 1, hem: 0, sleeve: 0.9, leg: 0.09, topPat: Pat.Plain, pat: Pat.Plain, flare: 0, cuff: 0,
  };
  const scarfColor = (l: number[]) => { d.bits |= b(Bit.Scarf); d.accent = one(r, l); };
  let hat = false;
  if (wear) {
    const same = wear.bottom === undefined; d.top = one(r, colors(wear.top)); d.bottom = same ? d.top : one(r, colors(wear.bottom!)); if (wear.accent) d.accent = one(r, wear.accent);
    Object.assign(d, { hem: wear.hem ?? 0, flare: wear.flare ?? 0, sleeve: wear.sleeve ?? 0.9, cuff: wear.cuff ?? 0, topPat: wear.topPat ?? Pat.Plain, pat: wear.pat ?? Pat.Plain }); d.bits |= (wear.bits ?? 0) | b(Bit.Skirt); d.shoe = one(r, [0x5a4030, 0x2a2826, 0x7b5a3c, 0xb9b4aa]);
    if (r() < (wear.scarf ?? 0)) scarfColor(wear.scarfColor ?? [mix(d.top, 0xf0ece0, 0.35), mix(d.top, 0x202024, 0.3)]);
    const h = r(), H = wear.head; if (H?.cloth && h < H.cloth) { d.bits |= b(Bit.Long, Bit.Band); hat = true; d.hair = 0xf6f4ef; } else if (H?.kufi && h < (H.cloth ?? 0) + H.kufi) { d.bits |= b(Bit.Kufi, Bit.Short); d.accent = one(r, [0xf4f1e8, 0xf4f1e8, 0x2a2c33, 0x7a4a3a]); hat = true; } else if (H?.hat && h < H.hat) { d.bits |= b(Bit.Cap); d.extra = one(r, [0x4a3626, 0x2c2622, 0x6b5138]); hat = true; }
  } else if (office) {
    d.top = one(r, C.suit); d.sleeve = 0.9; d.shoe = one(r, [0x2a2826, 0x4a3426]);
    if (woman && r() < 0.5) { d.hem = 0.5; d.flare = 0.0; d.leg = 9; d.bottom = d.top; d.bits |= b(Bit.Skirt); } else d.bottom = r() < 0.6 ? d.top : one(r, C.trousers); d.bits |= b(Bit.Jacket);
  } else {
    const warm = r() < 0.45 + 0.5 * sunny, k = r(); d.sleeve = warm ? (woman && k < 0.3 ? 1.33 : 1.2 + r() * 0.04) : r() < 0.35 ? 1.07 : 0.9; if (r() < 0.3) d.bits |= b(Bit.Vneck);
    const p = r(); if (p < 0.12) { d.topPat = Pat.Tee; d.accent = mix(d.top, 0xf3f0e8, 0.75); } else if (p < 0.24 && !woman) { d.topPat = Pat.Checks; d.accent = mix(d.top, 0x20242c, 0.45); } else if (p < 0.4 && woman) { d.topPat = Pat.Print; d.accent = mix(d.top, 0xf6f2e6, 0.7); } else if (!warm && p < 0.6) d.topPat = Pat.Knit;
    if (woman && r() < 0.3 + 0.2 * sunny) { // skirt or summer dress
      const dress = r() < 0.6; d.hem = one(r, [0.48, 0.42, 0.3, 0.2]); d.flare = 0.1 + r() * 0.16; d.bits |= b(Bit.Skirt); d.bottom = dress ? d.top : one(r, [...C.light, ...C.trousers]); d.pat = dress ? d.topPat : Pat.Plain; if (d.pat === Pat.Tee) d.pat = d.topPat = Pat.Plain; if (dress && r() < 0.6) d.bits |= b(Bit.Belt); d.leg = 9; // bare legs
    } else if (warm && r() < (tourist ? 0.6 : 0.12) * (0.4 + sunny)) { d.leg = 0.5; d.bottom = one(r, C.light); } else if (warm && woman && r() < 0.35) d.leg = 0.2;
  }
  if (woman && !(d.bits & b(Bit.Scarf)) && !wear && r() < P.headscarf) { scarfColor(C.scarf); d.topPat = d.pat = Pat.Plain; d.sleeve = 0.9; d.bits &= ~b(Bit.Vneck, Bit.Jacket, Bit.Belt); if (d.bits & b(Bit.Skirt)) d.hem = 0.1; d.leg = 0.09; if (!(d.bits & b(Bit.Skirt)) && r() < 0.7) { d.bits |= b(Bit.Skirt); d.hem = one(r, [0.55, 0.45, 0.12]); d.flare = 0.07; d.pat = Pat.Plain; if (d.hem > 0.3) { d.bottom = one(r, C.trousers); d.top = one(r, C.calm); } else d.bottom = d.top; } }
  // --- hair and hats
  if (!(d.bits & b(Bit.Scarf)) && !hat) {
    if (woman) { if (!(d.bits & b(Bit.Bun, Bit.Long))) d.bits |= old ? b(r() < 0.6 ? Bit.Short : Bit.Bun) : r() < 0.55 ? b(Bit.Long) : r() < 0.7 ? b(Bit.Bun) : b(Bit.Short); } else d.bits |= r() < (old ? 0.4 : 0.07) ? b(Bit.Bald) : b(Bit.Short);
    if (!wear && !office && r() < Math.min(0.75, P.sunhat * (tourist ? 2.4 : 0.8) + (tourist ? 0.12 : 0.03))) { const cap = r() < (woman ? 0.25 : 0.6); d.bits |= b(cap ? Bit.Cap : Bit.Sunhat); d.extra = cap ? one(r, [0x2c3a50, 0xa8432f, 0xe8e6df, 0x3a3d42, 0x4f6f58]) : one(r, C.hat); }
  } else if (hat && !woman && !(d.bits & b(Bit.Band))) d.bits |= b(Bit.Short);
  if (d.bits & b(Bit.Bun)) d.bits |= b(Bit.Short);
  if (!woman && r() < (wear ? 0.5 : 0.24)) d.bits |= b(Bit.Beard);
  // --- things people carry
  const l = r(), hatOn = d.bits & b(Bit.Sunhat, Bit.Cap); if (tourist ? l < 0.7 : !wear && !old && l < 0.18) d.bits |= b(Bit.Backpack); else if (woman ? l < 0.72 : l < 0.16) d.bits |= b(Bit.Bag); if (!hatOn && d.bits & b(Bit.Backpack, Bit.Bag)) d.extra = one(r, C.bag);
  const carrier = !(d.bits & b(Bit.Backpack)) && r() < (old || wear ? 0.22 : 0.13), phone = !old && r() < 0.1, kid = !tourist && !office && !old && !carrier && r() < 0.09;
  if (carrier) d.bits |= b(Bit.Carrier);
  const m = r(), idle = phone || (!old && m < 0.3) ? Idle.Phone : m < 0.55 ? Idle.Relaxed : m < 0.75 && !carrier ? Idle.Clasped : m < 0.88 && !carrier ? Idle.Crossed : Idle.Relaxed;
  if (idle === Idle.Phone) d.bits |= b(Bit.Phone);
  return { fixed: pack(d), scale: ((woman ? 1.635 : 1.755) + (r() + r() - 1) * 0.085 - (old ? 0.04 : 0)) / 1.755, stride: (old ? 0.8 : 1) * (d.hem > 0 && d.hem < 0.25 && d.flare < 0.05 ? 0.85 : 1), swing: old ? 0.65 : 0.85 + r() * 0.4, lean: old ? 0.1 + r() * 0.12 : r() * 0.03, idle, carrier, phone, child: kid ? makeChild(r, style, skin, one(r, P.hair)) : null };
}
function makeChild(r: R, style: StyleProfile, skin: number, hair: number): Look {
  const girl = r() < 0.5, h = 1.02 + r() * 0.42, skirt = girl && r() < 0.4, top = one(r, C.bright);
  const d: Draft = { skin, hair, top, bottom: skirt && r() < 0.5 ? top : one(r, C.trousers), shoe: one(r, C.shoe), accent: mix(top, 0xf6f2e6, 0.8), extra: one(r, [0xcf4a36, 0x25938f, 0xd99c34, 0x2f6fb5]), bits: b(girl ? (r() < 0.6 ? Bit.Long : Bit.Bun) : Bit.Short, Bit.Short), shoulders: 0.9, hips: 0.94, belly: 0.25, head: 1.42 - (h - 1) * 0.5, hem: skirt ? 0.5 : 0, sleeve: r() < 0.6 ? 1.2 : 0.9, leg: skirt ? 9 : r() < 0.35 ? 0.52 : 0.09, topPat: r() < 0.4 ? Pat.Tee : Pat.Plain, pat: Pat.Plain, flare: skirt ? 0.2 : 0, cuff: 0 };
  if (skirt) d.bits |= b(Bit.Skirt); if (r() < 0.3) d.bits |= b(Bit.Backpack); else if (r() < style.people.sunhat * 2) { d.bits |= b(Bit.Cap); }
  return { fixed: pack(d), scale: h / 1.8, stride: 1.05, swing: 1.1, lean: 0.01, idle: Idle.Relaxed, carrier: false, phone: false, child: null };
}
