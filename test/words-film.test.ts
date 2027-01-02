import { beforeAll, describe, expect, it } from 'vitest';
import { Walk, type Lang, type Leg, type RouteOption, type TransitData } from '../src/contracts';
import { walkSteps } from '../src/routing/steps';
import { Tour, type TourLine } from '../src/tour/tour';
import type { Ctx } from '../src/ui/ctx';
import { I18n, LANGS, loadLang } from '../src/ui/i18n';
import { FilmBar, filmSteps } from '../src/ui/steps';
import { plainWords, riseOf, streetsOf, wordsFor } from '../src/ui/words';

const stop = (name: string) => ({ id: name, name, mode: 'tram', x: 0, y: 0, z: 0, lines: ['T1'] }), step = (at: number, street: string, length: number) => ({ at, turn: 'straight', street, length, x: 0, y: 0, z: 0 });
const transit = { stops: ['Sultanahmet', 'Gülhane', 'Sirkeci', 'Eminönü', 'Karaköy'].map(stop), lines: [{ id: 'T1', ref: 'T1', name: 'T1', mode: 'tram', color: '#1b4f8f', headway: 420, headwayKnown: true, patterns: [{ id: 'p', headsign: 'Kabataş', stops: [0, 1, 2, 3, 4], dist: [0, 600, 1200, 1900, 2700] }] }] } as unknown as TransitData;
const walk = (d: number, dur: number, o: Partial<Leg>): Leg => ({ kind: 'walk', from: { name: 'a' }, to: { name: 'b' }, distance: d, duration: dur, t0: 0, ...o });
const legs: Leg[] = [
  walk(375, 310, { to: { name: 'Sultanahmet', stop: 0 }, steps: [step(0, 'Atmeydanı Caddesi', 70), step(70, 'Divan Yolu Caddesi', 290), step(360, 'Kısa Sokak', 15)] as Leg['steps'], path: [0, 40, 0, 0, 41, -375] }),
  { kind: 'ride', mode: 'tram', line: 'T1', pattern: 'p', from: { name: 'Sultanahmet', stop: 0 }, to: { name: 'Karaköy', stop: 4 }, fromIdx: 0, toIdx: 4, distance: 2700, duration: 900, wait: 180, t0: 310 },
  walk(500, 480, { from: { name: 'Karaköy', stop: 4 }, to: { name: 'Galata Kulesi' }, path: [0, 4, 0, 0, 42, -500], steps: [] }),
], route: RouteOption = { id: 'r', legs, duration: 1690, walk: 875, transfers: 0, climb: 38, tags: ['fastest'], modes: ['tram'] };
const ctx = (l: Lang) => ({ i: new I18n(l), s: { area: { country: 'TR', sights: [] }, said: [], from: null, to: null }, act: { transit: () => transit, latin: () => undefined } }) as unknown as Ctx, say = (l: Lang, part: Parameters<typeof wordsFor>[2], leg: number) => plainWords(ctx(l), wordsFor(ctx(l), route, part, leg)).replace(/\u00a0/g, ' ');

const line = (d: number, stops?: number[]): TourLine => ({ kind: stops ? 'ride' : 'walk', mode: stops ? 'tram' : undefined, pts: [0, 0, 0, 0, 0, -d], stops }), tour = new Tour(route, [line(375), line(2700, [0, 600, 1200, 1900, 2700]), line(500)]);

describe('the film in words', () => {
  beforeAll(async () => { await Promise.all(LANGS.map(([l]) => loadLang(l))); });
  it('says what one needs to know in reality', () => {
    expect(say('en', 'walk', 0)).toBe('Walk 380 m to the Sultanahmet stop, 5 mins, via Atmeydanı Caddesi, Divan Yolu Caddesi'); expect(say('en', 'board', 1)).toBe('Take the T1 towards Kabataş, every 7 mins, wait about 3 mins'); expect(say('en', 'ride', 1)).toBe('Ride 4 stops, 12 mins, Get off at Karaköy');
    expect(say('en', 'off', 1)).toBe('Get off at Karaköy'); expect(say('en', 'walk', 2)).toBe('Walk 500 m to Galata Kulesi, 8 mins, 38 m uphill'); expect(say('en', 'arrive', 2)).toBe('You are there: 28 mins in all, Galata Kulesi');
  });
  it('speaks proper Turkish', () => {
    expect(say('tr', 'walk', 0)).toBe('Sultanahmet durağına 380 m yürü, 5 dk, Atmeydanı Caddesi, Divan Yolu Caddesi üzerinden'); expect(say('tr', 'board', 1)).toBe('Kabataş yönündeki T1 hattına bin, 7 dk arayla, yaklaşık 3 dk bekleme'); expect(say('tr', 'off', 1)).toBe('Karaköy durağında in'); expect(say('tr', 'walk', 2)).toBe('Galata Kulesi’ne 500 m yürü, 8 dk, 38 m tırmanış');
  });
  it('marks what is only estimated', () => { const c = ctx('en'); expect(plainWords(c, wordsFor(c, { ...route, rough: true }, 'open', 0))).toContain('≈'); expect(plainWords(c, wordsFor(c, route, 'open', 0))).not.toContain('≈'); });
  it('sends one to the taxi, not on a walk to nowhere', () => {
    const r: RouteOption = { ...route, legs: [walk(510, 420, { to: { name: 'Müze Caddesi' } }), { ...legs[1], mode: 'taxi', line: undefined, to: { name: 'Uçhisar Kalesi' } } as Leg, walk(200, 240, { to: { name: 'Uçhisar Kalesi' } })] }, c = ctx('tr');
    expect(plainWords(c, wordsFor(c, r, 'walk', 0))).toContain('Taksiye kadar 510 m yürü'); expect(plainWords(c, wordsFor(c, r, 'off', 1))).not.toContain('Uçhisar'); expect(plainWords(c, wordsFor(c, { ...r, legs: r.legs.slice(0, 2) }, 'off', 1))).toContain('Uçhisar');
  });
  it('leaves no hole in any language', () => { for (const [l] of LANGS) for (const s of tour.pieces) { const t = say(l, s.part, s.leg); expect(t, l).not.toMatch(/[{}]|undefined/); expect(t.length, l).toBeGreaterThan(5); } });
  it('names the long streets in walking order, and a slope one feels', () => { expect(streetsOf(legs[0], 1)).toEqual(['Divan Yolu Caddesi']); expect(streetsOf(legs[0])).toEqual(['Atmeydanı Caddesi', 'Divan Yolu Caddesi']); expect(riseOf(legs[0])).toBe(0); expect(riseOf(legs[2])).toBe(38); });
  it('knows the street that goes on behind a crossing', () => {
    const n = 31, w = { pts: Array.from({ length: n }, (_, i) => [0, 0, -i * 10]).flat(), names: Array.from({ length: n - 1 }, (_, i) => (i < 14 ? 'Nakamise' : i < 16 ? '' : 'Namiki')), kinds: Array.from({ length: n - 1 }, (_, i) => (i === 14 || i === 15 ? Walk.Zebra : Walk.Sidewalk)), length: 300, time: 230 } as unknown as Parameters<typeof walkSteps>[0], s = walkSteps(w);
    expect(s.map((x) => x.turn)).toEqual(['start', 'cross', 'arrive']); expect(s[1].street).toBeUndefined(); expect(s[1].onto).toBe('Namiki'); expect(streetsOf(walk(300, 230, { steps: s }))).toEqual(['Nakamise', 'Namiki']);
  });
  it('shows the sign of the stop before the streets, and no letters one cannot read without their reading', () => {
    const c = ctx('en'), jp = { ...c, act: { ...c.act, latin: (x: string) => (x === '仲見世通り' ? 'Nakamise Street' : undefined), transit: () => ({ ...transit, stops: [{ ...transit.stops[0], name: '浅草', names: { en: 'Asakusa' } }] }) } } as unknown as Ctx, r = { ...route, legs: [walk(580, 540, { to: { name: '浅草', stop: 0 }, steps: [step(0, '仲見世通り', 300), step(300, '並木通り', 200)] as Leg['steps'] }), { ...legs[1], mode: 'metro' } as Leg] }, w = wordsFor(jp, r, 'walk', 0);
    expect(w).toMatchObject({ title: 'Walk 580 m to Asakusa station', loc: '浅草', first: true }); expect(w.sub).toEqual(['9 mins', 'via Nakamise Street']);
  });
});

describe('the bar of the film', () => {
  const S = filmSteps(tour);
  it('has the parts of the film without holes, with the numbers of the pins', () => {
    expect(S.map((s) => `${s.part}${s.n || ''}`)).toEqual(['walk', 'board1', 'ride', 'off2', 'walk', 'arrive3']); expect(S[0].t0).toBe(0); S.slice(1).forEach((s, i) => expect(s.t0).toBeCloseTo(S[i].t1, 6)); expect(S[S.length - 1].t1).toBeCloseTo(tour.length, 6); for (const m of tour.marks) if (m.n) expect(S.find((s) => s.n === m.n)!.t0).toBeCloseTo(m.f, 6);
  });
  it('tells a hop between two platforms with getting out and in', () => {
    const r: RouteOption = { ...route, legs: [legs[1], walk(8, 10, {}), legs[1]] }, t = new Tour(r, [line(2700, [0, 2700]), line(8), line(2700, [0, 2700])]), q = filmSteps(t); expect(q.map((s) => s.part)).toEqual(['board', 'ride', 'off', 'board', 'ride', 'off', 'arrive']); expect(q[3].t0).toBeCloseTo(q[2].t1, 6);
  });
  it('fits, and finds the second under the finger again', () => {
    for (const w of [250, 300, 800]) { const B = new FilmBar(S, w), z = B.box[B.box.length - 1]; expect(z.x + z.w).toBeCloseTo(w, 3); for (const b of B.box) expect(b.w).toBeGreaterThan(15); let x = -1; for (let f = 0; f < tour.length; f += 0.5) { const q = B.toX(f); expect(q).toBeGreaterThanOrEqual(x); x = q; expect(Math.abs(B.toT(q) - f)).toBeLessThan(0.3); } }
    const many = new FilmBar([...S, ...S.map((s) => ({ ...s, t0: s.t0 + tour.length, t1: s.t1 + tour.length })), ...S], 290), z = many.box[many.box.length - 1]; expect(z.x + z.w).toBeCloseTo(290, 3); expect(Math.min(...many.box.map((b) => b.w))).toBeGreaterThan(8);
  });
});
