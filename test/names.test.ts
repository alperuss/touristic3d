import { describe, expect, it } from 'vitest';
import type { RoadEdge } from '../src/geo/roads';
import { chains, namedLines, quartersOf } from '../src/geo/named';
import type { Feat } from '../src/geo/tiles';
import { along, bent, beside, bow, crowded, letters, linesOf, meets, nearest, places, plain, rankAt, reads, spread, turned, written } from '../src/tour/names';

const edge = (a: string, b: string, pts: number[], name = 'Main Street', o: Partial<RoadEdge> = {}): RoadEdge => ({ id: a + b, seg: a, a, b, pts, len: Math.hypot(pts[pts.length - 2] - pts[0], pts[pts.length - 1] - pts[1]), kind: 'road', cls: 'residential', sub: '', name, osm: [], bridge: false, tunnel: false, covered: false, level: 0, oneway: 0, car: true, foot: true, bus: false, hw: 3, sl: 1, sr: 1, freeL: 9, freeR: 9, speed: 30, lanes: 2, ...o });

describe('named streets of a block', () => {
  it('joins pieces of one street, whichever way they are drawn', () => {
    const c = chains([edge('a', 'b', [0, 0, 100, 0]), edge('c', 'b', [200, 5, 100, 0]), edge('c', 'd', [200, 5, 300, 5])]); expect(c.length).toBe(1); expect(c[0].pts.length).toBe(8); expect(Math.abs(c[0].pts[0] - c[0].pts[6])).toBe(300);
  });
  it('goes straight on at a fork and begins anew at a corner', () => {
    const fork = chains([edge('a', 'b', [0, 0, 100, 0]), edge('b', 'c', [100, 0, 200, 0]), edge('b', 'd', [100, 0, 170, 70])]); expect(fork.map((l) => l.pts.length).sort()).toEqual([4, 6]);
    expect(chains([edge('a', 'b', [0, 0, 100, 0]), edge('b', 'c', [100, 0, 100, 90])]).length).toBe(2);
  });
  it('follows a ring', () => { const c = chains([edge('a', 'b', [0, 0, 60, 20]), edge('b', 'c', [60, 20, 90, 70]), edge('c', 'a', [90, 70, 0, 0])]); expect(c.length).toBeGreaterThan(0); });
  it('leaves out tunnels, passages in halls and platforms, and keeps points close', () => {
    const s = namedLines([edge('a', 'b', [0, 0, 400, 0]), edge('c', 'd', [0, 9, 90, 9], 'Tunnel', { tunnel: true }), edge('e', 'f', [0, 9, 90, 9], 'Hall', { covered: true }), edge('g', 'h', [0, 30, 90, 30], 'Line 1;Platform 2')]); expect(s.names).toEqual(['Main Street', 'Line 1']); expect(s.at[1]).toBe(9); expect(linesOf(s)[0].len).toBeCloseTo(400);
  });
});

describe('what is written', () => {
  it('the sign for those who can read it, Latin letters for the others', () => {
    expect(written('明治通り', 'Meiji-dori', 'en')).toBe('Meiji-dori'); expect(written('明治通り', 'Meiji-dori', 'ja')).toBe('明治通り'); expect(written('明治通り', 'Meiji-dori', 'ar')).toBe('Meiji-dori'); expect(written('Ερμού', 'Ermou', 'zh')).toBe('Ermou'); expect(written('شارع المعز', undefined, 'tr')).toBe('شارع المعز'); expect(written('İstiklal Caddesi', undefined, 'ru')).toBe('İstiklal Caddesi');
  });
  it('half of a sign in two scripts', () => { expect(written('Boulevard Mohammed VI شارع محمد السادس', undefined, 'en')).toBe('Boulevard Mohammed VI'); expect(written('Boulevard Mohammed VI شارع محمد السادس', undefined, 'ar')).toBe('شارع محمد السادس'); });
});

describe('which and where', () => {
  it('small streets only from near', () => { const l = [0.2, 0.5, 0.9, 1.4, 3, 4, 12].map(rankAt); expect(l).toEqual([...l].sort((a, b) => b - a)); expect(l[0]).toBe(7); expect(l[6]).toBe(1); });
  it('never upside down, and calm where a street stands upright', () => { expect(turned(0.5, null)).toBe(false); expect(turned(-0.5, null)).toBe(true); expect(turned(-0.1, false)).toBe(false); expect(turned(0.1, true)).toBe(true); expect(turned(-0.4, false)).toBe(true); });
  it('repeats at even distances, the one in the middle of the picture first', () => { const p = places(0, 3000, 700, 1400); expect(p.length).toBe(4); expect(Math.abs(p[0] - 1400)).toBeLessThan(400); const s = [...p].sort((a, b) => a - b); expect(s[1] - s[0]).toBeCloseTo(750); expect(places(0, 100, 700, 0)).toEqual([50]); });
  it('keeps its places while the camera rises a little', () => { expect(spread(1.1, 500)).toBe(spread(1.3, 500)); expect(spread(1.1, 500)).toBeLessThan(spread(2.4, 500)); });
  it('knows what is taken', () => { expect(meets([0, 0, 10, 10], [[9, 9, 20, 20]])).toBe(true); expect(meets([0, 0, 10, 10], [[12, 0, 20, 20]])).toBe(false); expect(meets([0, 0, 10, 10], [[12, 0, 20, 20]], 3)).toBe(true); });
});

describe('the curve of a word', () => {
  const line = (f: (t: number) => [number, number], n = 13) => { const x: number[] = [], y: number[] = []; for (let i = 0; i < n; i++) { const [a, b] = f(i / (n - 1)); x.push(a); y.push(b); } return [x, y] as const; };
  it('is straight on a straight street', () => { const [x, y] = line((t) => [t * 80, t * 60]), b = bow(x, y, 13, 100, null, 4, 0.4)!; expect(b.c).toBe(0); expect(b.a).toBeCloseTo(Math.atan2(60, 80)); expect(b.x).toBeCloseTo(40); expect(b.y).toBeCloseTo(30); });
  it('reads from left to right on a street that is drawn the other way', () => { const [x, y] = line((t) => [100 - t * 100, 10]), b = bow(x, y, 13, 100, null, 4, 0.4)!; expect(b.turn).toBe(true); expect(b.a).toBeCloseTo(0); });
  it('bends with the street, both ways of drawing alike', () => {
    const R = 200, arc = (t: number): [number, number] => { const a = -0.25 + t * 0.5; return [Math.sin(a) * R, R - Math.cos(a) * R]; }, [x, y] = line(arc), [p, q] = line((t) => arc(1 - t)), b = bow(x, y, 13, 100, null, 4, 0.5)!, d = bow(p, q, 13, 100, null, 4, 0.5)!; expect(b.c).toBeGreaterThan(0.2); expect(b.c).toBeLessThan(0.3); expect(b.y).toBeCloseTo(0, 0); expect(d.c).toBeCloseTo(b.c); expect(d.x).toBeCloseTo(b.x); expect(d.y).toBeCloseTo(b.y);
  });
  it('refuses a corner, unless it has to stand there', () => { const [x, y] = line((t) => (t < 0.5 ? [t * 100, 0] : [50, (t - 0.5) * 100])); expect(bow(x, y, 13, 100, null, 4, 0.4)).toBeNull(); expect(bow(x, y, 13, 100, null, 4, 0.4, true)).not.toBeNull(); });
});

describe('the way', () => {
  it('finds the streets it runs along, not the ones it crosses', () => {
    const s = namedLines([edge('a', 'b', [0, 0, 400, 0], 'Along'), edge('c', 'd', [100, -90, 100, 90], 'Across'), edge('e', 'f', [0, 60, 400, 60], 'Next')]), l = linesOf(s), m = along([50, 0, 6, 250, 0, 7], l); expect([...m.keys()].map((q) => q.name)).toEqual(['Along']); const [a, b] = [...m.values()][0]; expect(a).toBeGreaterThan(35); expect(a).toBeLessThan(60); expect(b).toBeGreaterThan(240); expect(b).toBeLessThan(260);
  });
});

describe('the picture of a word', () => {
  it('is painted again only when the street has bent by about a pixel', () => { expect(bent(0, 0.8)).toBe(0); expect(bent(0, 1.2)).toBe(1); expect(bent(1, 0.4)).toBe(1); expect(bent(1, 0.1)).toBe(0); expect(bent(-3, -4.4)).toBe(-4); });
  it('keeps marks on their letters', () => { expect(letters('Çağ')).toEqual(['Ç', 'a', 'ğ']); expect(letters('C\u0327a\u0306')).toEqual(['C\u0327', 'a\u0306']); expect(letters('明治通り').length).toBe(4); });
});

describe('quarters', () => {
  const f = (name: string, sub: string, n: number, o: Partial<{ cls: string; src: string }> = {}) => ({ id: name, layer: 'division', sub, cls: o.cls ?? '', name, type: 1 as const, parts: [[1, 2]], p: { sources: o.src ?? '[{"dataset":"OpenStreetMap"}]' }, json: (k: string) => (k === 'names' ? { common: Object.fromEntries(Array.from({ length: n }, (_, i) => [`l${i}`, name])) } : undefined), tags: {} }) as unknown as Feat;
  it('takes the well-known ones, without squares, offices and foreign sources', () => {
    const l = quartersOf([f('Karaköy', 'microhood', 6), f('Hobyar Mahallesi', 'macrohood', 9), f('Taksim Meydanı', 'microhood', 20), f('İstanbul', 'locality', 60, { cls: 'city' }), f('Fatih', 'locality', 7, { cls: 'town' }), f('Place de la Concorde', 'microhood', 9), f('Bulaq', 'macrohood', 9, { src: '[{"dataset":"geoBoundaries"}]' }), f('Paris 6e Arrondissement', 'neighborhood', 12), f('Quartier latin', 'macrohood', 9)], 'TR'); expect(l.map((q) => q.name)).toEqual(['Fatih', 'Quartier latin', 'Karaköy', 'Hobyar']);
  });
});

describe('names that slide together', () => {
  const at = (x: number, v: number, w = 60) => ({ boxes: [[x, 0, x + w / 2, 14], [x + w / 2, 0, x + w, 14]] as [number, number, number, number][], v });
  it('the lesser one goes', () => expect(crowded([at(0, 90), at(40, 3000), at(200, 90)])).toEqual([0]));
  it('names that only touch may stay', () => expect(crowded([at(0, 90), at(57, 180)])).toEqual([]));
  it('one that has to go is in nobody\'s way', () => expect(crowded([at(0, 300), at(40, 200), at(80, 100)])).toEqual([1]));
});
describe('one name in two spellings', () => {
  it('counts as one', () => { expect(plain('Kuramaebashi-dori')).toBe(plain('Kuramaebashi Dori')); expect(plain("Quai de l'Horloge")).toBe(plain('Quai de l’Horloge')); expect(plain('Rue de Buci')).not.toBe(plain('Rue de Seine')); expect(plain('شارع الحرية')).toBe('شارعالحرية'); });
});

describe('downwards', () => {
  it('keeps the direction of a street that runs down the screen, both ways', () => {
    const X = [100, 101, 102, 103, 104], up = [200, 175, 150, 125, 100], b = bow(X, up, 5, 100, null, 5, 0.4)!; expect(b.a).toBeLessThan(0); // read upwards by itself
    const c = bow(X, up, 5, 100, !b.turn, 5, 0.4, false, 0.6)!; expect(Math.sin(c.a)).toBeGreaterThan(0.95); expect(c.turn).toBe(!b.turn);
  });
});

describe('beside its own street', () => {
  const two = linesOf({ names: ['Lane', 'Avenue', 'Lane East'], name: Uint16Array.of(0, 1, 2), rank: Uint8Array.of(5, 2, 5), at: Uint32Array.of(0, 2, 4, 6), v: Float32Array.of(0, 0, 0, 100, 20, 0, 20, 100, 400, 0, 400, 100) }), at = (x: number): [number, number][] => [[x, 50], [x, 20], [x, 80]];
  it('finds the nearest metre of a street, and the streets next to it', () => { expect(nearest(two[0], 6, 30)).toEqual([30, 6]); expect(nearest(two[0], 3, 104)).toEqual([100, 5]); expect(beside(two[0], [two], [0, 100])).toEqual([two[1]]); });
  it('a name stands nowhere where it would be read as that of the parallel street', () => { expect(reads(two[0], [two[1]], at(-12))).toBe(true); expect(reads(two[0], [two[1]], at(8))).toBe(true); expect(reads(two[0], [two[1]], at(12))).toBe(false); expect(reads(two[0], [two[1]], at(32))).toBe(false); });
  it('a lane that it only crosses does no harm', () => { const more = linesOf({ names: ['Alley'], name: Uint16Array.of(0), rank: Uint8Array.of(5), at: Uint32Array.of(0, 2), v: Float32Array.of(-60, 22, 60, 22) }); expect(reads(two[0], [two[1], more[0]], at(-9))).toBe(true); });
  it('on the street itself there is no doubt', () => { expect(reads(two[0], [two[1]], at(2))).toBe(true); });
});
