import { beforeAll, describe, expect, it } from 'vitest';
import { calm, quarterName, reading, sameName, spelled } from '../src/core/names';
import { I18n, haltOf, loadLang } from '../src/ui/i18n';
import { dative, getOffTr, locative, walkToTr } from '../src/ui/i18n/suffix';

describe('names in capitals', () => {
  it('become ordinary ones, with the right i of the country', () => {
    for (const [n, c, w] of [['KONYAALTI BELEDİYESİ-2', 'TR', 'Konyaaltı Belediyesi-2'], ['YAŞAR SOBUTAY BLV-34', 'TR', 'Yaşar Sobutay Blv-34'], ['LARA CD-12', 'TR', 'Lara Cd-12'], ['IŞIKLAR CD-1', 'TR', 'Işıklar Cd-1'], ['19 MAYIS CD-3', 'TR', '19 Mayıs Cd-3'], ['İL SAĞLIK MÜDÜRLÜĞÜ', 'TR', 'İl Sağlık Müdürlüğü'], ['ATATÜRK VE CUMHURİYET ANITI', 'TR', 'Atatürk ve Cumhuriyet Anıtı'], ['SEAVIEW AV / PENNSYLVANIA AV', 'US', 'Seaview Av / Pennsylvania Av'], ['PLACE DE LA CONCORDE', 'FR', 'Place de la Concorde']]) expect(calm(n, c)).toBe(w);
  });
  it('stay when they are abbreviations, mixed or of another script', () => { for (const n of ['İSKİ', 'NATO 1', 'MAXXI', 'KOSKİ (32)', 'EN 1 (EPAL)', 'TRT', 'BTS Nana', 'Kabataş', 'ΠΛΑΤΕΙΑ ΠΛΑΤΑΝΟΥ', 'HARUMI FLAG(晴海五丁目ターミナル)', '']) expect(calm(n, 'TR')).toBe(n); expect(calm('ANTALYA AVM ÖNÜ', 'TR')).toBe('Antalya AVM Önü'); });
});
describe('quarters as people call them', () => {
  it('lose what an office wrote before or behind them', () => {
    for (const [n, w] of [['London Borough of Southwark', 'Southwark'], ['City of Westminster', 'Westminster'], ['Quartier de la Monnaie', 'La Monnaie'], ['Quartier des Halles', 'Les Halles'], ['Quartier de l’Odéon', 'L’Odéon'], ['Quartier du Marais', 'Le Marais'], ['Quartier d’Auteuil', 'Auteuil'], ['Quartier Saint-Merri', 'Saint-Merri'], ['Kemankeş Karamustafa Paşa Mahallesi', 'Kemankeş Karamustafa Paşa'], ['Barrio de La Latina', 'La Latina'], ['Rione IV Campo Marzio', 'Campo Marzio'], ['Colonia Roma Norte', 'Roma Norte'], ['район Арбат', 'Арбат'], ['حي الزمالك', 'الزمالك'], ['Shibuya-ku', 'Shibuya']]) expect(quarterName(n)).toBe(w);
  });
  it('keep names that only look like it', () => { for (const n of ['Quartier Latin', 'City of London', 'Bairro Alto', 'Barri Gòtic', 'Financial District', 'Insa-dong', 'Fatih', 'Beyoğlu', 'Monti']) expect(quarterName(n)).toBe(n); });
});
describe('two spellings of one name', () => {
  it('are known as one', () => { for (const [a, b] of [['Kabatas', 'Kabataş'], ['Karaköy Pier', 'Karaköy İskelesi'], ['Taksim Square', 'Taksim Meydanı'], ['Istiklal Street', 'İstiklal Caddesi'], ['Köln Hbf', 'Köln Station']]) expect([a, b, sameName(a, b)]).toEqual([a, b, true]); for (const [a, b] of [['Blue Mosque', 'Sultanahmet Camii'], ['Station', 'Gare'], ['Asakusa', '浅草'], ['Galata Bridge', 'Galata Tower']]) expect([a, b, sameName(a, b)]).toEqual([a, b, false]); });
  it('and of several readings of a street the same one is taken everywhere', () => { for (const l of [['Sakurada Street', 'Sakurada-dori'], ['Sakurada-dori', 'Sakurada Street']]) expect(l.reduce((a: string | undefined, b) => reading(a, b), undefined)).toBe('Sakurada-dori'); });
  it('and the one with its accents is written', () => { expect(spelled('Kapali Carsi', 'Kapalı Çarşı')).toBe('Kapalı Çarşı'); expect(spelled('Grand Bazaar', 'Kapalı Çarşı')).toBe('Grand Bazaar'); expect(spelled('Ermou', 'Ερμού')).toBe('Ermou'); });
});
describe('stops, stations and piers', () => {
  beforeAll(async () => { await Promise.all((['en', 'tr', 'de', 'fr'] as const).map(loadLang)); });
  it('have their own word', () => {
    expect((['bus', 'tram', 'metro', 'rail', 'ferry'] as const).map(haltOf)).toEqual(['stop', 'stop', 'station', 'rail', 'pier']); const en = new I18n('en'), de = new I18n('de'), fr = new I18n('fr');
    expect(en.walkFor('300 m', 'Karaköy', 'pier', true)).toBe('Walk 300 m to Karaköy pier'); expect(en.walkFor('300 m', 'Euston', 'station', false)).toBe('Walk 300 m to Euston station'); expect(en.walkFor('300 m', 'Paddington Station', 'rail', false)).toBe('Walk 300 m to Paddington Station'); expect(en.walkFor('300 m', '', 'stop', false)).toBe('To the stop, 300 m');
    expect(de.walkFor('300 m', 'Zoo', 'station', false)).toBe('Geh 300 m zur Station Zoo'); expect(de.walkFor('300 m', 'Köln Hauptbahnhof', 'rail', false)).toBe('Geh 300 m bis Köln Hauptbahnhof'); expect(fr.walkFor('300 m', 'Saint-Lazare', 'rail', false)).toBe('Marchez 300 m jusqu’à la gare Saint-Lazare');
  });
  it('have it in Turkish with its endings', () => {
    expect(walkToTr('Karaköy', 'pier', true, '300 m')).toBe('Karaköy iskelesine 300 m yürü'); expect(walkToTr('Taksim (M2)', 'station', true, '300 m')).toBe('Taksim (M2) istasyonuna 300 m yürü'); expect(walkToTr('Menekşe Cd-1', 'stop', true, '300 m')).toBe('Menekşe Cd-1 durağına 300 m yürü'); expect(walkToTr('Alsancak Gar', 'rail', true, '300 m')).toBe('Alsancak Gar’a 300 m yürü'); expect(walkToTr('Louvre', null, false, '300 m')).toBe('300 m yürü: Louvre');
    expect(getOffTr('Karaköy', 'stop')).toBe('Karaköy durağında in'); expect(getOffTr('Levent', 'station')).toBe('Levent istasyonunda in'); expect(getOffTr('Kabataş İskelesi', 'pier')).toBe('Kabataş İskelesi’nde in'); expect(getOffTr('Üsküdar', 'pier')).toBe('Üsküdar iskelesinde in');
  });
  it('and numbers, brackets and abbreviations are read aloud before the ending', () => {
    for (const [n, e] of [['Terminal 1', 'e'], ['Terminal 2', 'ye'], ['Kapı 6', 'ya'], ['Park 9', 'a'], ['Tower 10', 'a'], ['Kule 20', 'ye'], ['Oda 100', 'e'], ['Ofis 2000', 'e'], ['Forum AVM', 'ye'], ['TBMM', 'ye'], ['TÜYAP', 'a'], ['İTÜ', 'ye'], ['Ayasofya (müze)', 'ya'], ['“Cihannüma”', 'ya']]) expect([n, dative(n)]).toEqual([n, e]);
    for (const [n, e] of [['Karaköy', 'de'], ['Beşiktaş', 'ta'], ['Galata Kulesi', 'nde'], ['Sirkeci', 'de'], ['Terminal 3', 'te']]) expect([n, locative(n)]).toEqual([n, e]);
  });
});
