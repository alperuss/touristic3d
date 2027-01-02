/** How names from the map data are written: capitals turned into ordinary writing, quarters without their office, two spellings of one name known as one. Pure. */

const FOREIGN = /(?!\p{Script=Latin})\p{L}/u;
/** short words that stand in capitals in any text, and roman numbers */
const SHORT = /^(AVM|TRT|PTT|TCDD|OSB|OGS|HGS|DSİ|SGK|MTA|İETT|İDO|İTÜ|ODTÜ|YTÜ|TBMM|TOKİ|NATO|EXPO|UNESCO|USA|UK|EU|BTS|MRT|LRT|BRT|YMCA|II|III|IV|VI|VII|VIII|IX|XI|XII|XIII|XIV|XV|XVI)$/;
/** words that stay small inside a name */
const SMALL = new Set('ve ile de la le les du des di del della da do dos das e y et und an am der die den of the and at on in van von'.split(' '));
/** words for a street, shortened: no abbreviation of a company */
const WAY = /^(CD|CAD|SK|SOK|BLV|BLVR|BULV|MH|MAH|ST|RD|AV|AVE|DR|LN|SQ|HWY|PKWY)$/;
/** "KONYAALTI BELEDİYESİ-2" -> "Konyaaltı Belediyesi-2". A name of only short words is an abbreviation (İSKİ, NATO 1) and stays. The country decides about i and ı. */
export function calm(name: string, country = ''): string {
  if (/\p{Ll}/u.test(name) || FOREIGN.test(name)) return name; const words = name.match(/\p{L}+/gu) ?? []; if (!words.length || !words.some((w) => w.length > 4 || WAY.test(w)) || (words.length === 1 && words[0].length < 7)) return name;
  const l = country === 'TR' || country === 'AZ' ? 'tr' : undefined; let first = true;
  return name.replace(/\p{L}[\p{L}\p{M}’']*/gu, (w) => { const start = first; first = false; if (SHORT.test(w) || (w.length < 4 && !WAY.test(w) && !/[AEIİOÖUÜYÀ-Ü]/.test(w))) return w; const low = w.toLocaleLowerCase(l); return !start && SMALL.has(low) ? low : low.charAt(0).toLocaleUpperCase(l) + low.slice(1); });
}

/** what stands before or behind the name of a quarter because an office wrote it */
const OFFICE_BEFORE = /^(?:(?:the )?(?:london |royal )?borough of|city of(?= westminster)|parish of|district of|stadtteil|stadtbezirk|ortsteil|bezirk|stadsdeel|wijk|dzielnica|barrio (?:del?|de los|de las)|barri (?:del?|dels)|bairro (?:da|do|de|das|dos)|distrito (?:del?)|freguesia (?:da|do|de)|colonia|rione(?: [IVXL]+)?|quartiere|sestiere (?:di|de)|kelurahan|kecamatan|barangay|phường|quận|район|муниципальный округ|микрорайон|حي|حارة|منطقة)\s+(?=\S)/iu;
const OFFICE_BEHIND = /(?:\s+(?:mahallesi|mah\.?|semti|ilçesi|rajonu|qəsəbəsi|ward|conservation area|residential district|район|микрорайон)|-ku)$/iu;
/** "Quartier des Halles" is said "Les Halles"; the Quartier Latin keeps its name */
const FRENCH: [RegExp, string][] = [[/^quartier de l[’'](?=\S)/i, 'L’'], [/^quartier de la /i, 'La '], [/^quartier du /i, 'Le '], [/^quartier des /i, 'Les '], [/^quartier (?:de |d[’'])(?=\S)/i, ''], [/^quartier (?=(?:saint|sainte|notre)[- ])/i, '']];
/** A quarter as people there call it: "London Borough of Southwark" -> "Southwark", "Quartier de la Monnaie" -> "La Monnaie", "Kemankeş Mahallesi" -> "Kemankeş" */
export function quarterName(name: string): string {
  let n = name.trim(); for (const [r, t] of FRENCH) if (r.test(n)) { n = n.replace(r, t); break; } const s = n.replace(OFFICE_BEFORE, '').replace(OFFICE_BEHIND, '').trim(); if (s.length < 2 || /^\p{N}+$/u.test(s)) return n;
  return s.charAt(0).toUpperCase() === s.charAt(0) ? s : s.charAt(0).toUpperCase() + s.slice(1);
}

const LETTER: Record<string, string> = { ı: 'i', ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', đ: 'd', ð: 'd', þ: 'th', ł: 'l', ə: 'e' };
const bare = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’‘ʻʼ`´]/g, '').replace(/[ıßæœøđðþłə]/g, (c) => LETTER[c]).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** words that only say what a thing is, in the languages of the data and of the interface */
const KIND = /(^| )(the|station|stop|pier|dock|ferry|terminal|metro|bahnhof|hbf|haltestelle|gare|arret|stazione|fermata|estacion|parada|durak|duragi|iskele|iskelesi|istasyon|istasyonu|street|road|avenue|square|bridge|cadde|caddesi|sokak|sokagi|meydan|meydani|kopru|koprusu|eki|dori)(?= |$)/g;
/** one name in two spellings, or with another word for what it is: "Kabatas" and "Kabataş", "Karaköy Pier" and "Karaköy İskelesi". To show both would tell nothing. */
export function sameName(a: string, b: string): boolean {
  const p = bare(a), q = bare(b); if (!p || !q) return false; if (p === q || p.replace(/ /g, '') === q.replace(/ /g, '')) return true; const x = p.replace(KIND, ' ').replace(/ +/g, ' ').trim(), y = q.replace(KIND, ' ').replace(/ +/g, ' ').trim(); return x.length > 2 && x === y;
}
/** a translation that is only the local name without its accents gives way to the right spelling: "Kabatas" -> "Kabataş" */
export const spelled = (t: string, name: string) => (t !== name && !FOREIGN.test(name) && bare(t) === bare(name) ? name : t);
/** Pieces of one street carry several readings ("Sakurada Street", "Sakurada-dori"). The map and the sentences both take the shortest, whichever part of the city comes first. */
export const reading = (a: string | undefined, b: string) => (a === undefined || b.length < a.length || (b.length === a.length && b < a) ? b : a);
