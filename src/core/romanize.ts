/**
 * Latin spelling of names in alphabetic scripts, as on the bilingual signs of the country (Greek ELOT 743, Cyrillic BGN/PCGN without
 * apostrophes, Korean Revised Romanization, Japanese kana in Hepburn, Georgian national system). Used where the map has no English
 * name. Scripts that need a dictionary (Chinese characters, Arabic, Hebrew, Thai) give null: a wrong guess is worse than the original.
 */
const table = (s: string): Record<string, string> => Object.fromEntries(s.trim().split(/\s+/).map((p) => { const i = p.indexOf('='); return [p.slice(0, i), p.slice(i + 1)]; }));

const EL = table('α=a β=v γ=g δ=d ε=e ζ=z η=i θ=th ι=i κ=k λ=l μ=m ν=n ξ=x ο=o π=p ρ=r σ=s ς=s τ=t υ=y φ=f χ=ch ψ=ps ω=o');
/** the vowels after which υ turns into v or f; f before voiceless sounds and at the end */
const greek = (w: string) => w.replace(/ου/g, 'ȣ').replace(/([αεη])υ(?=[θκξπσςτφχψ]|$)/g, '$1ƒ').replace(/([αεη])υ/g, '$1ʋ').replace(/γγ/g, 'νγ').replace(/γξ/g, 'νξ').replace(/γχ/g, 'νχ').replace(/^μπ/, 'ƀ').replace(/μπ$/, 'ƀ')
  .replace(/./gu, (c) => EL[c] ?? ({ ȣ: 'ou', ƒ: 'f', ʋ: 'v', ƀ: 'b' } as Record<string, string>)[c] ?? c);

const RU = table('а=a б=b в=v г=g д=d е=e ё=yo ж=zh з=z и=i й=y к=k л=l м=m н=n о=o п=p р=r с=s т=t у=u ф=f х=kh ц=ts ч=ch ш=sh щ=shch ъ= ы=y ь= э=e ю=yu я=ya і=i ї=yi є=ye ґ=g ў=w ј=j љ=lj њ=nj ћ=c ђ=dj џ=dz ѓ=gj ќ=kj ѕ=dz ә=a ғ=gh қ=q ң=ng ө=o ұ=u ү=u һ=h');
const LOCAL: Record<string, Record<string, string>> = {
  UA: table('г=h ґ=g и=y є=ie ї=i й=i х=kh щ=shch ю=iu я=ia'), BG: table('щ=sht ъ=a х=h ь=y ц=ts'), MN: table('х=kh ж=j ө=u ү=u'),
  RS: table('ц=c ч=č ш=š ж=ž х=h ј=j щ=šč'), MK: table('ц=c ч=ch ш=sh ж=zh х=h ј=j'),
}; LOCAL.ME = LOCAL.BA = LOCAL.RS;
const cyrillic = (w: string, cc: string) => { const own = LOCAL[cc]; let o = ''; for (let i = 0; i < w.length; i++) { const c = w[i]!, p = w[i - 1]; // Ukrainian and Russian write the glide at the start of a word and after vowels
  if (cc === 'UA' && !i && c in { є: 1, ї: 1, й: 1, ю: 1, я: 1 }) o += { є: 'ye', ї: 'yi', й: 'y', ю: 'yu', я: 'ya' }[c]; else if (c === 'е' && !own && (!p || /[аеёиоуыэюяъь]/.test(p))) o += 'ye'; else o += own?.[c] ?? RU[c] ?? c; }
  return own ? o : o.replace(/yy$/, 'y').replace(/iy$/, 'iy'); };

const KA = table('ა=a ბ=b გ=g დ=d ე=e ვ=v ზ=z თ=t ი=i კ=k ლ=l მ=m ნ=n ო=o პ=p ჟ=zh რ=r ს=s ტ=t უ=u ფ=p ქ=k ღ=gh ყ=q შ=sh ჩ=ch ც=ts ძ=dz წ=ts ჭ=ch ხ=kh ჯ=j ჰ=h');

const LEAD = 'g kk n d tt r m b pp s ss _ j jj ch k t p h'.split(' ').map((s) => (s === '_' ? '' : s)), VOWEL = 'a ae ya yae eo e yeo ye o wa wae oe yo u wo we wi yu eu ui i'.split(' '), TAIL = ' k k k n n n t l k m l l l p l m p p t t ng t t k t p t'.split(' ');
/** a final consonant moves over to a following vowel, and meets the next consonant the way it is spoken */
const NEXT: Record<string, string> = { 1: 'g', 2: 'kk', 7: 'd', 8: 'r', 17: 'b', 19: 's', 20: 'ss', 22: 'j', 23: 'ch', 24: 'k', 25: 't', 26: 'p', 4: 'n', 16: 'm', 21: 'ng' };
const korean = (s: string) => {
  let o = ''; const ch = [...s], syl = (c: string | undefined) => { const v = (c?.codePointAt(0) ?? 0) - 0xac00; return v >= 0 && v < 11172 ? [Math.floor(v / 588), Math.floor((v % 588) / 28), v % 28] as const : null; }; let lead: string | null = null;
  ch.forEach((c, i) => {
    const a = syl(c); if (!a) { o += c; lead = null; return; } const n = syl(ch[i + 1]); o += (lead ?? LEAD[a[0]]) + VOWEL[a[1]]; lead = null; let t = TAIL[a[2]] ?? '';
    if (n && a[2]) { const L = LEAD[n[0]]!; if (L === '' && NEXT[a[2]] !== undefined) { if (t === 'ng') { /* stays */ } else { t = ''; lead = NEXT[a[2]]!; } } else if (L === 'n' || L === 'm') t = ({ k: 'ng', t: 'n', p: 'm' } as Record<string, string>)[t] ?? t; else if (L === 'r') { if (t === 'n' || t === 'l') { t = 'l'; lead = 'l'; } else if (t) { t = ({ k: 'ng', t: 'n', p: 'm' } as Record<string, string>)[t] ?? t; lead = 'n'; } } if (t === 'l' && L === 'n') lead = 'l'; }
    o += t;
  }); return o;
};

const KANA = table('ア=a イ=i ウ=u エ=e オ=o カ=ka キ=ki ク=ku ケ=ke コ=ko サ=sa シ=shi ス=su セ=se ソ=so タ=ta チ=chi ツ=tsu テ=te ト=to ナ=na ニ=ni ヌ=nu ネ=ne ノ=no ハ=ha ヒ=hi フ=fu ヘ=he ホ=ho マ=ma ミ=mi ム=mu メ=me モ=mo ヤ=ya ユ=yu ヨ=yo ラ=ra リ=ri ル=ru レ=re ロ=ro ワ=wa ヲ=o ン=n ガ=ga ギ=gi グ=gu ゲ=ge ゴ=go ザ=za ジ=ji ズ=zu ゼ=ze ゾ=zo ダ=da ヂ=ji ヅ=zu デ=de ド=do バ=ba ビ=bi ブ=bu ベ=be ボ=bo パ=pa ピ=pi プ=pu ペ=pe ポ=po ヴ=vu');
const SMALL = table('ァ=a ィ=i ゥ=u ェ=e ォ=o ャ=ya ュ=yu ョ=yo');
const kana = (s: string) => {
  let o = '', twice = false; for (const c of s.replace(/[ぁ-ゖ]/g, (k) => String.fromCharCode(k.charCodeAt(0) + 96))) {
    if (c === 'ッ') { twice = true; continue; } if (c === 'ー') continue; if (c === '・') { o += ' '; continue; }
    if (SMALL[c]) { const v = SMALL[c]!; o = v.length > 1 ? o.replace(/(sh|ch|j)i$/, `$1${v[1]}`).replace(/([^aeiou\s])i$/, `$1${v}`) : o.replace(/[aeiou]$/, '') + v; continue; }
    let k = KANA[c] ?? c; if (twice) { k = (k.startsWith('ch') ? 't' : k[0]) + k; twice = false; } o += k;
  } return o;
};

const HAN = /[\p{Script=Han}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Thai}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Khmer}\p{Script=Myanmar}\p{Script=Lao}\p{Script=Armenian}\p{Script=Ethiopic}\p{Script=Sinhala}\p{Script=Kannada}\p{Script=Gujarati}\p{Script=Malayalam}\p{Script=Gurmukhi}]/u, OTHER = /(?!\p{Script=Latin})\p{L}/u;
/** null when the name is Latin already or cannot be spelled by rule. `country` picks the national system. */
export function romanize(name: string, country = ''): string | null {
  if (!OTHER.test(name) || HAN.test(name)) return null;
  // names in capitals (Athens writes all bus stops that way) become ordinary ones
  const words = name.normalize('NFC').split(/([^\p{L}\p{M}]+)/u), loud = !/\p{Ll}/u.test(name), out = words.map((w, i) => {
    if (!OTHER.test(w)) return w; const low = w.toLowerCase(); let r: string;
    if (/\p{Script=Greek}/u.test(w)) r = greek(low.normalize('NFD').replace(/([\u0370-\u03ff])\u0308/g, (_, c: string) => (c === 'υ' ? 'y' : c === 'ι' ? 'i' : c)).replace(/[\u0300-\u036f]/g, ''));
    else if (/\p{Script=Cyrillic}/u.test(w)) r = cyrillic(low, country); else if (/\p{Script=Hangul}/u.test(w)) r = korean(low); else if (/\p{Script=Hiragana}|\p{Script=Katakana}/u.test(w)) r = kana(low); else if (/\p{Script=Georgian}/u.test(w)) r = low.replace(/./gu, (c) => KA[c] ?? c); else return w;
    if (!loud && w.length > 1 && w.length < 5 && !/\p{Ll}/u.test(w) && low !== w) return r.toUpperCase(); // an abbreviation
    const caseless = /\p{Script=Hangul}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Georgian}/u.test(w); return (caseless && !/\d$/.test(words[i - 1] ?? '')) || w[0] !== low[0] ? r.charAt(0).toUpperCase() + r.slice(1) : r;
  }).join('').replace(/\s+/g, ' ').trim();
  return OTHER.test(out) ? null : out;
}
