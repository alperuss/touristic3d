/**
 * The sights the app lists first in a town, as a visitor reads them: Turkish and English name, kind, fame. For reading, and with rules for what must never stand there.
 *   npx tsx tools/check-sights.mts [-q only problems] [-n 12] [-d folder of the data] [text = only towns that contain it]
 * Towns: the most visited ones of the world, then the ones of Turkey. The list is the one of the app (sightList() in src/geo/places.ts): within 14 km of the centre, no stations, airports and piers.
 */
import { readFile } from 'node:fs/promises';
import { PlacesWorld, distanceKm, fold, nameIn, sightList } from '../src/geo/places';

const WORLD = `Bangkok;Istanbul;London;Hong Kong;Mecca;Antalya;Dubai;Macau;Paris;Kuala Lumpur;Singapore;New York;Delhi;Rome;Tokyo;Seoul;Prague;Taipei;Medina;Phuket;Barcelona;Milan;Osaka;Agra;Amsterdam;Berlin;Vienna;Madrid;Lisbon;Athens;Venice;Florence;Budapest;Munich;Dublin;Brussels;Miami;Los Angeles;Las Vegas;San Francisco;Orlando;
Washington DC;Chicago;Boston;Toronto;Vancouver;Montreal;Quebec;Cancun;Mexico City;Havana;Punta Cana;Rio de Janeiro;Sao Paulo;Buenos Aires;Lima;Cusco;Santiago;Bogota;Cartagena;Sydney;Melbourne;Auckland;Queenstown;Bali;Ubud;Jakarta;Yogyakarta;Hanoi;Ho Chi Minh City;Hoi An;Da Nang;Siem Reap;Phnom Penh;Chiang Mai;Pattaya;Krabi;Kyoto;Nara;
Hiroshima;Sapporo;Fukuoka;Busan;Jeju;Beijing;Shanghai;Guangzhou;Xi'an;Chengdu;Guilin;Hangzhou;Mumbai;Jaipur;Varanasi;Goa;Kolkata;Udaipur;Kathmandu;Colombo;Kandy;Male;Cairo;Luxor;Aswan;Hurghada;Sharm El Sheikh;Alexandria;Marrakesh;Casablanca;Fes;Chefchaouen;Tunis;Cape Town;Johannesburg;Nairobi;Zanzibar;Jerusalem;Tel Aviv;Petra;Amman;Beirut;Doha;
Abu Dhabi;Riyadh;Jeddah;Muscat;Tbilisi;Batumi;Baku;Yerevan;Samarkand;Bukhara;Tashkent;Moscow;Saint Petersburg;Kazan;Kyiv;Warsaw;Krakow;Copenhagen;Stockholm;Oslo;Bergen;Helsinki;Reykjavik;Tallinn;Riga;Edinburgh;Manchester;Liverpool;Oxford;Bath;Seville;Granada;Valencia;Cordoba;Toledo;Palma;Malaga;Ibiza;Porto;Nice;Lyon;Marseille;Strasbourg;Bordeaux;
Naples;Pompeii;Pisa;Verona;Bologna;Turin;Siena;Palermo;Rimini;Como;Santorini;Mykonos;Rhodes;Crete;Heraklion;Corfu;Kos;Thessaloniki;Dubrovnik;Split;Zagreb;Ljubljana;Bled;Kotor;Budva;Sarajevo;Mostar;Belgrade;Novi Sad;Skopje;Ohrid;Tirana;Pristina;Prizren;Sofia;Plovdiv;Varna;Bucharest;Brasov;Bratislava;Salzburg;Innsbruck;Hallstatt;Zurich;Lucerne;
Geneva;Interlaken;Zermatt;Bern;Basel;Wengen;Mürren;Cologne;Hamburg;Frankfurt;Dresden;Heidelberg;Nuremberg;Rothenburg;Bruges;Antwerp;Ghent;Rotterdam;Luxembourg;Monaco;Cannes;Avignon;Valletta;Nicosia;Kyrenia;Famagusta;Larnaca;Limassol;Paphos;Ayia Napa;Machu Picchu;Honolulu;Niagara Falls;New Orleans;Seattle;San Diego;Philadelphia`;
const TURKEY = `İstanbul;Ankara;İzmir;Antalya;Göreme;Nevşehir;Ürgüp;Bodrum;Marmaris;Fethiye;Ölüdeniz;Kaş;Kalkan;Alanya;Side;Manavgat;Kemer;Selçuk;Kuşadası;Çeşme;Alaçatı;Pamukkale;Denizli;Konya;Bursa;Edirne;Çanakkale;Trabzon;Rize;Artvin;Samsun;Amasya;Safranbolu;Kastamonu;Mardin;Midyat;Şanlıurfa;Gaziantep;Diyarbakır;Hatay;Adana;
Mersin;Kayseri;Sivas;Erzurum;Kars;Van;Doğubayazıt;Adıyaman;Kahta;Eskişehir;Kütahya;Afyonkarahisar;Bolu;Abant;İznik;Balıkesir;Ayvalık;Bergama;Datça;Dalyan;Olympos;Foça;Urla;Assos;Bozcaada;Gökçeada;Büyükada;Uzungöl;Ordu;Giresun;Tarsus;Hasankeyf;Aksaray;Avanos;Isparta;Eğirdir;Burdur;Tekirdağ;Kırklareli;Sinop;Erzincan;Elazığ;Malatya`;
const args = process.argv.slice(2), opt = (o: string, d: string) => { const k = args.indexOf(o); return k < 0 ? d : args.splice(k, 2)[1]; };
const n = +opt('-n', '12'), dir = opt('-d', new URL('../public/world', import.meta.url).pathname), quiet = args.includes('-q'), only = args.find((a) => a !== '-q')?.toLowerCase();
/** list articles, companies, notes, plain words: none of them is a place to visit */
const NEVER = /list(e|esi|a|)\b.*(of|von|kilise|church)|listesi$|^list of|\b(ltd|gmbh|inc|llc|a\.ş|s\.p\.a)\b|headquarters|genel müdürlü|\d{5}|^[^\p{L}\p{N}]/iu;
const w = new PlacesWorld(dir, async (u) => { const b = await readFile(u); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer; }); let bad = 0, seen = 0;
for (const [lang, towns] of [['en', WORLD], ['tr', TURKEY]] as const) for (const q of towns.split(/;\s*/)) {
  if (only && !fold(q).includes(fold(only))) continue; const c = (await w.cities(q, lang, 1))[0]; if (!c) { bad++; console.log(`## ${q}: NOT FOUND`); continue; } seen++;
  const l = sightList(await w.near(c.lon, c.lat, 14), (p) => distanceKm(c.lon, c.lat, p.lon, p.lat)).slice(0, n), out: string[] = [], names = new Set<string>();
  l.forEach((p, k) => {
    const tr = nameIn(p, 'tr'), en = nameIn(p, 'en'), say: string[] = [], key = fold(tr); if (names.has(key)) say.push('twice'); names.add(key);
    for (const s of [tr, en]) { if (NEVER.test(s)) say.push('no sight'); if (s.length > 38) say.push('long'); if (/[^\u0000-\u024f\u1e00-\u1eff\u2000-\u206f]/.test(s)) say.push('script'); }
    if (say.length) bad++;
    if (!quiet || say.length) out.push(`${k + 1}. ${tr}${en === tr ? '' : ` = ${en}`} [${p.cat} ${p.fame}]${say.length ? ` <<< ${[...new Set(say)].join(', ')}` : ''}`);
  });
  if (!quiet || out.length || l.length < 5) console.log(`## ${q} -> ${nameIn(c, 'tr')} (${c.country} ${c.lat.toFixed(2)} ${c.lon.toFixed(2)})${l.length < 5 ? ` ONLY ${l.length}` : ''}\n  ${out.join('\n  ')}`);
}
console.log(`${seen} towns, ${bad} problems`); process.exit(bad ? 1 : 0);
