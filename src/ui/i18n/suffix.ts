import type { Halt } from './index';

/** Turkish case endings for names: "Galata Kulesi'ne", "Karaköy'e", "Ayasofya'ya". Pure. */
/** borrowed words whose last vowel is dark but which take the light ending */
const LIGHT = new Set(['terminal', 'saat', 'kemal', 'cemal', 'hilal', 'istiklal', 'mahal', 'festival', 'ideal']);
/** words that end like a possessive and are none: "Kapalı Çarşı'ya", "Yeni Cami'ye" */
const PLAIN = new Set(['çarşı', 'cami', 'yalı', 'kıyı', 'koru', 'taksi', 'kapı', 'köprü', 'vadi', 'adalı']);
/** 34 is read "otuz dört": the sound of the last word of a number */
const ONES = ['', 'e', 'ye', 'e', 'e', 'e', 'ya', 'ye', 'e', 'a'], TENS = ['', 'a', 'ye', 'a', 'a', 'ye', 'a', 'e', 'e', 'a'];
const counted = (d: string): string => { const z = /0*$/.exec(d)![0].length; if (/^0*$/.test(d)) return 'a'; return z === 0 ? ONES[+d[d.length - 1]!]! : z === 1 ? TENS[+d[d.length - 2]!]! : z > 5 ? 'a' : 'e' /* yüz, bin */; };
/** the ending of "to ..." after a Turkish name; null when the name is foreign and spelling does not tell the sound */
export function dative(name: string): string | null {
  const raw = name.replace(/\(.*?\)/g, '').replace(/["“”«»!?.]+/g, '').trim().split(/[\s\-–/]+/), last = raw[raw.length - 1]!; if (/^\p{Lu}{2,}$/u.test(last) && (!/[AEIİOÖUÜ]/.test(last) || (last.length < 4 && !/[AEIİOÖUÜ]$/.test(last)))) return 'ye'; /* AVM, TBMM: read letter by letter */
  const words = raw.map((q) => q.toLocaleLowerCase('tr')), w = words[words.length - 1]!; if (/^\d+$/.test(w)) return counted(w); if (!/^[abcçdefgğhıijklmnoöprsştuüvyzâîû'’]+$/.test(w)) return null;
  const v = [...w].reverse().find((c) => 'aıouâûeiöüî'.includes(c)); if (!v) return null; const e = LIGHT.has(w) || 'eiöüî'.includes(v) ? 'e' : 'a';
  if (!/[aıouâûeiöüî]$/.test(w)) return e; return ((words.length > 1 && /[ıiuü]$/.test(w) && !PLAIN.has(w)) || /(oğlu|önü)$/.test(w) ? 'n' : 'y') + e;
}
/** the ending of "at ...": Karaköy’de, Beşiktaş’ta, Kabataş İskelesi’nde */
export function locative(name: string): string | null {
  const d = dative(name); if (!d) return null; const v = d[d.length - 1]!; if (d[0] === 'n') return `nd${v}`; const w = name.replace(/\(.*?\)/g, '').trim().toLocaleLowerCase('tr'); return (/[fstkçşhp345]$|[467]0$/.test(w) ? 't' : 'd') + v;
}
/** names that say already what they are: "Kabataş İskelesi" needs no "stop" behind it */
const NAMED_STOP = /(^|[\s-])(iskele|istasyon|gar|durak|durağ|terminal|otogar|havaliman)[ıiuü]?(s[ıi])?$/;
/** what a place to get in is called: "Karaköy durağına", "Taksim istasyonuna", "Kadıköy iskelesine" */
const HALT: Record<Halt, [to: string, at: string]> = { stop: ['durağına', 'durağında'], station: ['istasyonuna', 'istasyonunda'], rail: ['istasyonuna', 'istasyonunda'], pier: ['iskelesine', 'iskelesinde'] };
const saysIt = (n: string) => NAMED_STOP.test(n.replace(/\s*\([^)]*\)$/, '').toLocaleLowerCase('tr')), ended = (n: string, e: string) => n.replace(/(\s*\([^)]*\))?$/, (p) => `’${e}${p}`) /* Yatan Buda Tapınağı’na (Wat Pho) */;
/** `d`: how far, "Karaköy durağına 370 m yürü" */
export function walkToTr(name: string, halt: Halt | null, turkish: boolean, d = ''): string {
  const go = d ? `${d} yürü` : 'yürü'; if (halt && !saysIt(name)) return `${name} ${HALT[halt][0]} ${go}`; const e = turkish || halt ? dative(name) : null; return e ? `${ended(name, e)} ${go}` : d ? `${go}: ${name}` : `Şuraya yürü: ${name}`;
}
export function getOffTr(name: string, halt: Halt): string { if (!saysIt(name)) return `${name} ${HALT[halt][1]} in`; const e = locative(name); return e ? `${ended(name, e)} in` : `Burada in: ${name}`; }
