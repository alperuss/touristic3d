/** Turkish case endings for names: "Galata Kulesi'ne", "Karaköy'e", "Ayasofya'ya". Pure. */
/** borrowed words whose last vowel is dark but which take the light ending */
const LIGHT = new Set(['terminal', 'saat', 'kemal', 'cemal', 'hilal', 'istiklal', 'mahal', 'festival', 'ideal']);
/** words that end like a possessive and are none: "Kapalı Çarşı'ya", "Yeni Cami'ye" */
const PLAIN = new Set(['çarşı', 'cami', 'yalı', 'kıyı', 'koru', 'taksi', 'kapı', 'köprü', 'vadi', 'adalı']);
/** the ending of "to ..." after a Turkish name; null when the name is foreign or ends in a number, where spelling does not tell the sound */
export function dative(name: string): string | null {
  const words = name.toLocaleLowerCase('tr').replace(/\(.*?\)/g, '').trim().split(/[\s\-/]+/), w = words[words.length - 1]!; if (!/^[abcçdefgğhıijklmnoöprsştuüvyzâîû'’]+$/.test(w)) return null;
  const v = [...w].reverse().find((c) => 'aıouâûeiöüî'.includes(c)); if (!v) return null; const e = LIGHT.has(w) || 'eiöüî'.includes(v) ? 'e' : 'a';
  if (!/[aıouâûeiöüî]$/.test(w)) return e; return ((words.length > 1 && /[ıiuü]$/.test(w) && !PLAIN.has(w)) || /(oğlu|önü)$/.test(w) ? 'n' : 'y') + e;
}
/** names that say already what they are: "Kabataş İskelesi" needs no "stop" behind it */
const NAMED_STOP = /(iskele|istasyon|gar|durak|durağ|terminal|otogar|havaliman)[ıiuü]?(s[ıi])?$/;
export function walkToTr(name: string, stop: boolean, turkish: boolean): string {
  if (stop && !NAMED_STOP.test(name.toLocaleLowerCase('tr'))) return `${name} durağına yürü`; const d = turkish || stop ? dative(name) : null; return d ? `${name}’${d} yürü` : `Şuraya yürü: ${name}`;
}
