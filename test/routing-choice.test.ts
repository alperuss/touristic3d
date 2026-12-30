/** What is offered, and what is kept to ourselves: the judgement of a local, on made-up trips and on the synthetic city. */
import { describe, expect, it } from 'vitest';
import type { Leg, Mode, RouteOption, TransitData, TransitLine, TransitStop } from '../src/contracts';
import { romanize } from '../src/core/romanize';
import { alike, choose, felt, goesOn } from '../src/routing/choose';
import { Router, type Kerb, type RouterDeps } from '../src/routing/router';
import { fakeTransit, gridWalk } from './fake-city';

// --- trips by hand: [mode, line, from, to, minutes with waiting, waiting minutes, metres]; stops are named by their place on a line, 1 km apart
type Ride = [Mode, string, number, number, number, number, number];
const lines = new Map<string, TransitLine>(), stop = (i: number) => ({ name: `S${i}`, x: i * 1000, z: 0, mode: 'metro' }) as unknown as TransitStop, K = { line: (id: string) => lines.get(id), stop };
const trip = (walk: number, ...rides: Ride[]): RouteOption => {
  const legs: Leg[] = [{ kind: 'walk', from: { name: '' }, to: { name: '' }, duration: walk / 1.3, distance: walk, t0: 0 }];
  for (const [mode, line, a, b, min, wait, m] of rides) { lines.set(line, { id: line, ref: line, name: line, mode } as TransitLine); legs.push({ kind: 'ride', mode, line, from: { name: `S${a}`, stop: a }, to: { name: `S${b}`, stop: b }, duration: min * 60, wait: wait * 60, distance: m, t0: 0 }); }
  return { id: rides.map((r) => r.join()).join('|') || 'walk', legs, walk, duration: legs.reduce((s, l) => s + l.duration, 0), transfers: Math.max(0, rides.length - 1), climb: 0, tags: [], modes: rides.map((r) => r[0]) };
};
const taxi = (min: number, km: number): RouteOption => ({ ...trip(0), id: 'taxi', modes: ['taxi'], duration: min * 60, legs: [{ kind: 'ride', mode: 'taxi', from: { name: '' }, to: { name: '' }, duration: min * 60, distance: km * 1000, t0: 0 }] });
const pick = (...o: RouteOption[]) => choose(o.map((option) => ({ option })), K).map((r) => r.option);

describe('choice', () => {
  it('lets the running film go on when the exact times arrive, unless another way is clearly better', () => {
    const now = trip(400, ['metro', 'Q', 0, 6, 15, 2, 6000]), a = trip(400, ['metro', 'N', 0, 6, 13, 2, 6000]), b = trip(400, ['metro', 'N', 0, 6, 8, 2, 6000]); expect(goesOn(now, now)).toBe(true); expect(goesOn(now, a)).toBe(true); expect(goesOn(now, b)).toBe(false);
  });
  it('prefers a direct train to one stop by metro and a long wait for a bus', () => {
    const silly = trip(500, ['metro', '1', 0, 1, 5, 2, 600], ['bus', '69', 1, 5, 24, 10, 3500]), direct = trip(900, ['rail', 'C', 2, 5, 14, 3, 3200]), out = pick(silly, direct);
    expect(felt(direct)).toBeLessThan(felt(silly)); expect(out[0]).toBe(direct);
  });
  it('shows two lines on the same tracks once, and so the same train taken one station earlier', () => {
    const q = trip(400, ['metro', 'Q', 0, 6, 15, 2, 6000]), n = trip(400, ['metro', 'N', 0, 6, 16, 2, 6000]), early = trip(700, ['metro', 'N', 1, 6, 14, 2, 5000]);
    expect(alike(n, q, K)).toBe(true); expect(pick(n, q, early)).toEqual([q]);
  });
  it('keeps a second trip that spares the visitor a real walk', () => {
    const change = (walk: number) => trip(walk, ['metro', '1', 0, 6, 15, 2, 6000], ['bus', '7', 6, 7, 9, 3, 1200]), far = trip(1100, ['metro', '1', 0, 6, 15, 2, 6000]), near = change(400), little = change(800);
    expect(pick(far, near)).toEqual([far, near]); expect(near.tags).toContain('lessWalking'); expect(pick(far, little)).toEqual([far]); // 300 m less are not worth another vehicle
  });
  it('shows two boats to neighbouring piers of one harbour once', () => {
    const piers = { line: K.line, stop: (i: number) => ({ name: 'Pier', x: i * 1000, z: 0, mode: 'ferry' }) as unknown as TransitStop }, a = trip(590, ['ferry', 'North', 0, 5, 34, 12, 6000]), b = trip(800, ['ferry', 'South', 0, 5.5, 31, 12, 6000]); expect(alike(b, a, piers)).toBe(true);
    const hop = trip(460, ['ferry', 'South', 0, 5, 31, 12, 6000], ['bus', '14', 5, 5, 5, 4, 500]); expect(pick(a, hop)).toEqual([a]); // nor the bus along the quay
  });
  it('lets one stay on the boat to the pier at the door, but shows the same metro once', () => {
    const early = (m: Mode) => trip(700, [m, '2', 0, 3, 25, 12, 3000]), door = (m: Mode) => trip(400, [m, '2', 0, 6, 38, 12, 6000]), a = early('ferry'), b = door('ferry');
    expect(pick(a, b)).toEqual([a, b]); expect(b.tags).toContain('lessWalking'); expect(pick(early('metro'), door('metro')).length).toBe(1);
  });
  it('does not offer half an hour of changing to save ten minutes of a long walk', () => {
    const odd = trip(2600, ['bus', '1', 0, 2, 14, 3, 2300], ['metro', '1', 2, 5, 9, 3, 2400], ['bus', '7', 5, 6, 12, 6, 1200]), walk = trip(5600); expect(pick(odd, walk, taxi(17, 6)).map((o) => o.modes[0])).toEqual(['taxi', undefined]);
    expect(pick(trip(1500), taxi(9, 2)).map((o) => o.modes[0])).toEqual([undefined, 'taxi']); // the taxi comes first only when the walk is no pleasure
  });
  it('gives tags that are true', () => {
    const metro = trip(600, ['metro', '1', 0, 6, 17, 2, 6000]), bus = trip(150, ['bus', '9', 0, 6, 30, 6, 6500]), walk = trip(3000), out = pick(metro, bus, walk, taxi(18, 7));
    expect(out[0]).toBe(metro); expect(metro.tags).toContain('fastestPublic'); expect(metro.tags).not.toContain('fastest'); expect(bus.tags).toContain('lessWalking'); expect(bus.tags).not.toContain('fastestPublic'); expect(walk.tags).toEqual(['walkOnly']); expect(out[out.length - 1].tags).toEqual(['fastest', 'taxi']);
    expect(out.filter((o) => o.tags.includes('fastest')).length).toBe(1);
  });
  it('does not suggest a ride that is slower than the walk', () => { const o = pick(trip(900), trip(600, ['bus', '3', 0, 1, 14, 9, 900])); expect(o.length).toBe(1); expect(o[0].modes).toEqual([]); });
  it('keeps the boat although the tunnel is faster', () => {
    const tunnel = trip(700, ['rail', 'B1', 0, 6, 13, 3, 6000]), boat = trip(250, ['ferry', 'F', 0, 6, 32, 10, 6500]), out = pick(tunnel, boat); expect(out).toContain(boat); expect(boat.tags).toContain('scenic');
  });
});

// --- the synthetic city: pavements from x 0 to 3000, z -500 to 500
const walk = gridWalk(), transit = fakeTransit(), at = (x: number, z: number, name = '') => ({ x, y: 0, z, name });
/** the nearest node of the grid, from outside as well */
const snap = (x: number, z: number, max: number) => { const X = Math.min(3000, Math.max(0, x)), Z = Math.min(500, Math.max(-500, z)); return Math.hypot(X - x, Z - z) <= max ? walk.nearest(X, Z, 60) : -1; };
const make = (o: Partial<RouterDeps> = {}, t: TransitData = transit) => new Router({ walk, transit: t, nearest: snap, ...o }), kerb = (x: number, z: number): Kerb => ({ x, y: 0, z, d: 0, nodes: [walk.nearest(x, z, 60)] });
describe('streets that are not loaded', () => {
  const list = (known: (x: number) => boolean) => make({ known: (x) => known(x), nearest: (x, z, m) => (known(x) ? snap(x, z, m) : -1), kerbs: (e) => (known(e.x) ? [kerb(e.x, e.z)] : []) }).options(at(20, 40, 'Hotel'), at(2950, -60, 'Tower')), exact = make().options(at(20, 40, 'Hotel'), at(2950, -60, 'Tower')), id = (l: typeof exact) => l.map((r) => r.option.id);
  it('gives about the same answer from the distances alone', () => {
    const rough = list(() => false), a = rough.find((r) => r.option.modes.includes('metro'))!, b = exact.find((r) => r.option.id === a.option.id)!; expect(b).toBeDefined(); expect(a.option.duration / b.option.duration).toBeGreaterThan(0.75); expect(a.option.duration / b.option.duration).toBeLessThan(1.25);
    expect(rough.some((r) => r.option.modes.includes('taxi'))).toBe(true); expect(rough.every((r) => r.option.legs.every((l) => l.kind === 'ride' || l.path!.length === 6))).toBe(true);
  });
  it('measures the walks where they are known', () => { const half = list((x) => x < 1000); expect(id(half)).toContain(id(exact)[0]); const l = half.find((r) => r.option.id === id(exact)[0])!.option.legs, q = exact[0].option.legs; if (q[0].kind === 'walk') expect(l[0].duration).toBeCloseTo(q[0].duration, 0); });
  it('takes a trip over to other streets', () => { const r = make(), it0 = list(() => false)[0].itinerary; expect(it0.ends).toEqual([-1, -1]); const it1 = r.anchor(it0, at(20, 40), at(2950, -60)); expect(it1.ends.every((n) => n >= 0)).toBe(true); expect(r.realize(it1, at(20, 40), at(2950, -60), true)!.legs.length).toBeGreaterThan(0); });
  it('finds the same in pieces', async () => { expect(id(await make().calmly(at(20, 40), at(2950, -60), 6, false, async () => {}))).toEqual(id(exact)); });
});
describe('ends without a street', () => {
  it('serves an island from the nearest street and says how much is missing', () => {
    const o = make().options(at(20, 40), at(2850, -1100, 'Island'));
    expect(o.some((r) => r.option.modes.includes('metro'))).toBe(true); for (const r of o) if (!r.option.modes.includes('taxi')) { expect(r.option.gap).toBeGreaterThan(550); expect(r.option.gap).toBeLessThan(700); }
  });
  it('has no gap where the street leads to the door', () => { for (const r of make().options(at(20, 40), at(2950, -60))) expect(r.option.gap ?? 0).toBe(0); });
  it('goes to the street below when the paths around the sight lead nowhere', () => {
    const lost = walk.nodes; // a node of its own, reached by nothing
    const view = { ...walk, nodes: lost + 1, pos: [...(walk.pos as number[]), 2900, 0, -700], each: (u: number, f: (e: number, v: number, forward: boolean) => void) => { if (u !== lost) walk.each(u, f); } };
    const near = (x: number, z: number, max: number) => (z < -650 ? lost : snap(x, z, max)), blind = make({ walk: view, nearest: near }).options(at(20, 40), at(2900, -720)), told = make({ walk: view, nearest: near, mainland: snap }).options(at(20, 40), at(2900, -720));
    expect(blind.some((r) => r.option.modes.includes('metro'))).toBe(false); expect(told.some((r) => r.option.modes.includes('metro'))).toBe(true);
  });
});
describe('taxi', () => {
  const A = at(20, 40), B = at(2950, -60), has = (o: { option: RouteOption }[]) => o.some((r) => r.option.modes.includes('taxi'));
  it('is not offered to an island: a boat lands there and no bus or train comes from the other side', () => {
    const cut = (t: TransitData): TransitData => ({ ...t, lines: t.lines.filter((l) => l.mode === 'ferry') }), far = { drive: () => null };
    expect(has(make({ ...far }).options(A, B))).toBe(true); expect(has(make({ ...far, transit: cut(fakeTransit()) }).options(A, B))).toBe(false); expect(has(make({ transit: cut(fakeTransit()), drive: () => ({ pts: [20, 0, 30, 2950, 0, -50], length: 3000, time: 400 }) }).options(A, B))).toBe(true); // unless a road is known
  });
  it('is offered only where a car can stop at both ends', () => { expect(has(make({ kerbs: () => [kerb(0, 0)] }).options(A, B))).toBe(true); expect(has(make({ kerbs: (e) => (e === B ? [] : [kerb(0, 0)]) }).options(A, B))).toBe(false); });
  it('is not offered when all streets are known and none leads there', () => { const r = make({ drive: () => null }); expect(has(r.options(A, B, 6, true))).toBe(false); expect(has(r.options(A, B, 6, false))).toBe(true); });
  it('waits at the kerb with the shortest walk, not at the nearest one behind the wall', () => {
    // behind the wall: 60 m away as the crow flies, but its pavement is far down the road
    const wall: Kerb = { x: 2950, y: 0, z: -120, d: 60, nodes: [walk.nearest(1500, 0, 60)] }, gate: Kerb = { x: 2750, y: 0, z: -50, d: 200, nodes: [walk.nearest(2750, -50, 60)] };
    const t = make({ kerbs: (e) => (e === B ? [wall, gate] : [kerb(0, 0)]) }).options(A, B).find((r) => r.option.modes.includes('taxi'))!.option, last = t.legs[t.legs.length - 1]; expect(last.kind).toBe('walk'); expect(last.path![0]).toBeCloseTo(2750, -1); expect(last.distance).toBeLessThan(320);
  });
});
describe('waiting', () => {
  it('counts every line that goes the same way', () => {
    const t = fakeTransit(), bus = t.lines.find((l) => l.id === 'B1')!, twin: TransitLine = { ...bus, id: 'B2', ref: 'B2', name: 'B2', patterns: bus.patterns.map((p) => ({ ...p, id: `${p.id}-2` })) }; for (const s of t.stops) if (s.lines.includes('B1')) s.lines.push('B2');
    const wait = (d: TransitData) => make({}, d).options(at(150, 40), at(2800, 40)).flatMap((r) => r.option.legs).find((l) => l.mode === 'bus')!.wait!; const one = wait(fakeTransit()), two = wait({ ...t, lines: [...t.lines, twin] }); expect(one).toBeCloseTo(240, 0); expect(two).toBeCloseTo(120, 0);
  });
});

describe('names in Latin letters', () => {
  it('follows the signs of the country', () => {
    const w: [string, string, string][] = [['ΠΛΑΤΕΙΑ ΣΥΝΤΑΓΜΑΤΟΣ', 'GR', 'Plateia Syntagmatos'], ['Μοναστηράκι', 'GR', 'Monastiraki'], ['Μπότσαρη', 'GR', 'Botsari'], ['Ευαγγελισμός', 'GR', 'Evangelismos'], ['Манежная площадь', 'RU', 'Manezhnaya ploshchad'], ['Хрещатик', 'UA', 'Khreshchatyk'], ['Сердика', 'BG', 'Serdika'], ['Славија', 'RS', 'Slavija'],
      ['경복궁', 'KR', 'Gyeongbokgung'], ['신라', 'KR', 'Silla'], ['종로3가', 'KR', 'Jongno3ga'], ['みなとみらい', 'JP', 'Minatomirai']]; for (const [n, c, r] of w) expect(romanize(n, c)).toBe(r);
  });
  it('does not guess where a dictionary is needed, and leaves Latin alone', () => { for (const n of ['東京駅', 'สยาม', 'التحرير', 'दिल्ली', 'Kabataş', 'Île de la Cité', '42']) expect(romanize(n)).toBeNull(); });
});
