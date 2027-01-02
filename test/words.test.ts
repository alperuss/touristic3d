import { describe, expect, it } from 'vitest';
import { quickest } from '../src/routing/choose';
import { Walk, type Mode, type RouteOption } from '../src/contracts';
import { treePath, walkTree, type WalkView } from '../src/routing/walk';
import { clockOffset } from '../src/core/zone';
import { latinNames } from '../src/geo/context';
import type { Feat } from '../src/geo/tiles';
import { dative, walkToTr } from '../src/ui/i18n/suffix';

describe('Turkish endings', () => {
  it('follow the last vowel, the possessive and the buffer letter', () => {
    for (const [n, e] of [['Karaköy', 'e'], ['Üsküdar', 'a'], ['Ayasofya', 'ya'], ['Topkapı Sarayı', 'na'], ['Galata Kulesi', 'ne'], ['Kapalı Çarşı', 'ya'], ['Yeni Cami', 'ye'], ['Sultanahmet Camii', 'ne'], ['Eminönü', 'ne'], ['Beyoğlu', 'na'], ['Mısır Çarşısı', 'na'], ['Taksim', 'e'], ['Sirkeci', 'ye'], ['Kızılay', 'a'], ['Tac Mahal', 'e'], ['Gülhane Parkı', 'na']] as const) expect([n, dative(n)]).toEqual([n, e]);
    expect(dative('Châtelet')).toBe('e'); expect(dative('Shibuya Crossing 2')).toBe('ye'); expect(dative('Louvre x')).toBeNull();
  });
  it('a stop is called a stop unless its name says what it is; foreign names keep their spelling', () => {
    expect(walkToTr('Sultanahmet', 'stop', true)).toBe('Sultanahmet durağına yürü'); expect(walkToTr('Kabataş İskelesi', 'pier', true)).toBe('Kabataş İskelesi’ne yürü');
    expect(walkToTr('Galata Kulesi', null, true)).toBe('Galata Kulesi’ne yürü'); expect(walkToTr('Louvre', null, false)).toBe('Şuraya yürü: Louvre'); expect(walkToTr('Yatan Buda Tapınağı (Wat Pho)', null, true)).toBe('Yatan Buda Tapınağı’na (Wat Pho) yürü');
  });
});
describe('clock', () => {
  it('knows the offset in May of cities on all continents', () => {
    for (const [cc, lat, lon, h] of [['TR', 41, 29, 3], ['GB', 51.5, -0.1, 1], ['ES', 40.4, -3.7, 2], ['ES', 28.1, -15.4, 1], ['US', 40.7, -74, -4], ['US', 41.9, -87.6, -5], ['US', 39.7, -105, -6], ['US', 33.4, -112, -7], ['US', 36.2, -115.1, -7], ['US', 34, -118.2, -7], ['US', 21.3, -157.8, -10], ['US', 61.2, -149.9, -8], ['US', 33.75, -84.4, -4], ['US', 36.16, -86.8, -5],
      ['CA', 43.7, -79.4, -4], ['CA', 49.3, -123.1, -7], ['CA', 51.05, -114, -6], ['MX', 19.4, -99.1, -6], ['MX', 21.2, -86.8, -5], ['BR', -22.9, -43.2, -3], ['BR', -3.1, -60, -4], ['BR', -25.5, -54.6, -3], ['RU', 55.75, 37.6, 3], ['RU', 55.8, 49.1, 3], ['RU', 43.1, 131.9, 10], ['RU', 56.8, 60.6, 5], ['AU', -33.9, 151.2, 10], ['AU', -34.9, 138.6, 9.5], ['AU', -32, 115.9, 8], ['ID', -6.2, 106.8, 7], ['ID', -8.5, 115.3, 8],
      ['IN', 28.6, 77.2, 5.5], ['NP', 27.7, 85.3, 5.75], ['JP', 35.7, 139.7, 9], ['CN', 39.9, 116.4, 8], ['EG', 30, 31.2, 3], ['ZA', -33.9, 18.4, 2], ['NZ', -36.8, 174.8, 12], ['', 0, 30, 2]] as const) expect([cc, lon, clockOffset(cc, lat, lon)]).toEqual([cc, lon, h]);
  });
});
describe('street names', () => {
  const road = (name: string, common?: Record<string, string>) => ({ name, json: () => ({ common }) }) as unknown as Feat;
  it('take the English name, a transcription, or the spelling by rule; Latin ones and unknown ones stay away', () => {
    expect(latinNames([road('雷門通り', { en: 'Kaminarimon-dori' }), road('Ερμού'), road('Rue de Rivoli'), road('西四北大街'), road('中山道', { 'ja-Latn': 'Nakasendō' }), road('京成線 (Keisei Line)')], 'JP')).toEqual([['雷門通り', 'Kaminarimon-dori'], ['Ερμού', 'Ermou'], ['中山道', 'Nakasendō'], ['京成線 (Keisei Line)', 'Keisei Line']]);
  });
});
describe('the word fastest', () => {
  const o = (duration: number, ...modes: Mode[]) => ({ duration, modes, tags: modes.includes('taxi') ? ['taxi'] : [] }) as unknown as RouteOption;
  it('goes to the shortest time of the list, a taxi too; public transport wins a tie', () => {
    const a = [o(1920, 'metro'), o(2100, 'bus'), o(1200, 'taxi')]; quickest(a); expect(a.map((x) => x.tags)).toEqual([['fastestPublic'], [], ['fastest', 'taxi']]);
    const b = [o(1220, 'metro'), o(1200, 'taxi')]; quickest(b); quickest(b); expect(b.map((x) => x.tags)).toEqual([['fastest'], ['taxi']]);
    const c = [o(900), o(1200, 'bus')]; quickest(c); expect(c.map((x) => x.tags)).toEqual([['fastest'], []]); const d = [o(900, 'bus')]; quickest(d); expect(d[0].tags).toEqual([]);
  });
});
describe('arriving in front of a monument', () => {
  // 0 --100-- 1 --100-- 2 --100-- 3: the nearest path is 3, up the back stairs; 1 lies before the front steps
  const pos = [0, 0, 0, 100, 0, 0, 200, 0, 0, 300, 0, 0], g: WalkView = { nodes: 4, pos, each: (u, f) => { if (u < 3) f(u, u + 1, true); if (u) f(u - 1, u - 1, false); }, len: () => 100, kind: () => Walk.Sidewalk, name: () => '', geometry: (e) => pos.slice(e * 3, e * 3 + 6) };
  it('ends there when that saves the way round, in both directions of the search', () => {
    const back = walkTree(g, 3, { reverse: true, also: [[1, 20]] }), way = treePath(g, back, 0)!; expect(way.length).toBeCloseTo(100); expect(back.cost[0]).toBeCloseTo(100 / 1.32 + 20, 0);
    const out = walkTree(g, 3, { also: [[1, 20]] }), from = treePath(g, out, 0)!; expect(from.pts.slice(0, 3)).toEqual([100, 0, 0]); expect(from.length).toBeCloseTo(100);
    expect(treePath(g, walkTree(g, 3, { reverse: true, also: [[1, 400]] }), 0)!.length).toBeCloseTo(300);
  });
});
