/** Which of many possible trips are worth showing, and in what order: the judgement a local makes without thinking. Pure. */
import type { Leg, RouteOption, RouteTag, TransitLine, TransitStop } from '../contracts';

const isTaxi = (o: RouteOption) => o.modes.includes('taxi');
const SIGHTLY = new Set<string>(['ferry', 'tram', 'funicular']);
/** worth a few minutes more for what one sees */
const view = (o: RouteOption) => o.legs.some((l) => l.mode === 'ferry' || l.mode === 'funicular' || (l.mode === 'tram' && l.distance > 1200));
/** a bus or a train for a few hundred metres, only to change again */
const HOP = 750;

/**
 * Felt duration in seconds. Changing is worse than its minutes (finding the stop, the risk of a long wait), and so are waiting and walking.
 * A bus shares the street with everybody else, so its minutes are a promise that a train keeps and a bus often does not. A boat across the water is part of the trip, not a loss of time.
 */
export function felt(o: RouteOption): number {
  if (!o.modes.length) return o.duration + Math.max(0, o.walk - 1200) * 0.45;
  const rides = o.legs.filter((l) => l.kind === 'ride'), wait = rides.reduce((s, l) => s + (l.wait ?? 0), 0), bus = rides.reduce((s, l) => s + (l.mode === 'bus' || l.mode === 'trolleybus' ? l.duration - (l.wait ?? 0) : 0), 0);
  const hops = rides.length > 1 ? rides.filter((l) => l.distance < HOP && l.mode !== 'ferry' && l.mode !== 'funicular').length : 0;
  return (o.duration + o.walk * 0.25 + Math.max(0, o.walk - 1500) * 0.3 + o.transfers * 270 + Math.max(0, wait - 240) * 0.5 + hops * 240 + bus * 0.2) * (rides.some((l) => l.mode === 'ferry') ? 0.93 : 1);
}

export interface Known { line(id: string): TransitLine | undefined; stop(i: number): TransitStop }
/** "6" and "<6>" are the same train to a visitor */
const label = (l: Leg, k: Known) => { const q = l.line ? k.line(l.line) : undefined; return `${l.mode}:${(q?.ref || q?.name || l.line || '').replace(/[<>\s]/g, '')}`; };

/** would a visitor say "but that is the same trip"? `b` is the better one of the two */
export function alike(a: RouteOption, b: RouteOption, k: Known): boolean {
  const A = a.legs.filter((l) => l.kind === 'ride'), B = b.legs.filter((l) => l.kind === 'ride'); if (!A.length || !B.length) return A.length === B.length;
  const ka = A.map((l) => label(l, k)), kb = B.map((l) => label(l, k)); if (ka.join() === kb.join()) return !(A[A.length - 1].mode === 'ferry' && b.walk - a.walk > 250 && a.duration - b.duration < 900); // one may stay on board to the pier at the door and see more of the water
  const near = (i?: number, j?: number) => { if (i === undefined || j === undefined) return false; const p = k.stop(i), q = k.stop(j); return i === j || Math.hypot(p.x - q.x, p.z - q.z) < (p.mode === 'bus' ? 200 : p.mode === 'ferry' ? 700 : 350); };
  if (A.length === B.length && b.walk - a.walk < 600 && A.every((l, i) => l.mode === B[i].mode && (!i || near(l.from.stop, B[i].from.stop)) && near(l.to.stop, B[i].to.stop))) return true; // two lines on the same tracks, two companies at neighbouring piers, the same train one station earlier
  const part = (L: Leg[], k: string[], o: string[]) => L.reduce((n, l, i) => n + (o.includes(k[i]) ? l.distance : 0), 0) / (L.reduce((n, l) => n + l.distance, 0) || 1);
  if (part(A, ka, kb) < 0.7 || part(B, kb, ka) < 0.5) return false; // of both: half an hour by bus and three stops by tram are not "the tram"
  const up = (L: Leg[]) => L.some((l) => l.mode === 'funicular'); // the cable railway from the square down to the tram is what people take instead of the hill
  return a.transfers >= b.transfers ? b.walk - a.walk < (up(A) && !up(B) ? 250 : 600) : a.walk - b.walk > 700; // the same main line: a real alternative only with a lot less to walk, or with a change less for a few steps more
}

/** 3-4 trips by public transport, walking when it is sensible, the taxi last. Sets tags that are true. */
export function choose<T extends { option: RouteOption }>(all: T[], k: Known, max = 6): T[] {
  const pub = all.filter((r) => r.option.modes.length && !isTaxi(r.option)).map((r) => ({ r, o: r.option, f: felt(r.option) })).sort((a, b) => a.f - b.f), foot = all.find((r) => !r.option.modes.length), taxi = all.find((r) => isTaxi(r.option));
  const best = pub[0]?.f ?? Infinity, quick = Math.min(...pub.map((p) => p.o.duration)), few = Math.min(...pub.map((p) => p.o.transfers)), keep: typeof pub = [], judged: typeof pub = [];
  for (const p of pub) {
    const o = p.o; if (keep.length >= max - 2) break; if (judged.some((q) => q.f < p.f && alike(o, q.o, k))) continue; judged.push(p); // the better version of the same trip has been judged already, kept or not: riding one stop too far must not slip through instead
    if (p.f > best * 1.4 + 300 || o.duration > quick * 1.7 + 420) continue;
    if (p !== pub[0] && o.transfers > Math.max(1, few) && p.f > best * 1.12) continue; // three vehicles where one or two do
    const lift = !!foot && o.modes.join() === 'funicular' && o.duration < foot.option.duration * 1.6; // up the hill by cable railway: visitors come for it, however short the stairs beside it are
    if (foot && !lift && foot.option.walk < 3500 && o.duration > foot.option.duration * 0.95 && (o.walk > foot.option.walk * 0.45 || o.duration > foot.option.duration * (view(o) ? 1.5 : 1.2))) continue; // then one may as well walk; a boat or a tram is a sight of its own
    if (keep.some((q) => alike(o, q.o, k))) continue;
    if (foot && o.transfers > 0 && o.duration > foot.option.duration * 0.85 && taxi) continue; // three quarters of an hour in vehicles to save ten minutes
    const kind = o.modes.join(), like = keep.filter((q) => q.o.modes.join() === kind); if (like.length > 1 || (like.length && o.transfers > 0 && p.f > like[0].f * 1.2)) continue; // no list of ten buses
    if (keep.some((q) => q.o.modes.length && q.o.transfers < o.transfers && q.o.duration <= o.duration && q.o.walk < o.walk + 400 && !(view(o) && !view(q.o)))) continue; // another vehicle, no time won, a few steps spared, nothing to see
    if (keep.some((q) => q.o.duration <= o.duration && q.o.walk <= o.walk + 50 && q.o.transfers <= o.transfers && p.f > (q.o.modes.join() === kind ? q.f * 1.03 : q.f * 1.15 + 60) && !(view(o) && !view(q.o)))) continue; // worse in every way; a ride with a view may cost a little more
    keep.push(p);
  }
  if (foot && (!keep.length || foot.option.walk < 3600 || foot.option.duration < quick * 2.4) && (foot.option.walk < 6500 || (!keep.length && !taxi))) keep.push({ r: foot, o: foot.option, f: felt(foot.option) });
  keep.sort((a, b) => a.f - b.f); const out = keep.map((q) => q.r); if (taxi) { if (out.length === 1 && foot === out[0] && foot.option.duration > 2400) out.unshift(taxi); else out.push(taxi); } // nobody walks an hour and a half because no bus is known
  // --- tags: only what is true among the options shown
  const pubs = keep.filter((q) => q.o.modes.length), had = new Map(out.map((r) => [r, new Set(r.option.tags)])), put = (r: T | undefined, t: RouteTag) => { if (r && !r.option.tags.includes(t)) r.option.tags.push(t); };
  for (const r of out) r.option.tags = isTaxi(r.option) ? ['taxi'] : r.option.modes.length ? [] : ['walkOnly'];
  const least = (f: (o: RouteOption) => number, by: number, from = keep) => { const s = [...from].sort((a, b) => f(a.o) - f(b.o)); return s.length > 1 && f(s[1].o) - f(s[0].o) >= by ? s[0].r : undefined; };
  put(least((o) => o.walk, 80, pubs), 'lessWalking'); put(least((o) => o.transfers, 1, pubs), 'fewestTransfers');
  for (const { r, o } of pubs) if (o.modes.includes('ferry') || (o.modes.some((m) => SIGHTLY.has(m)) && had.get(r)!.has('scenic'))) put(r, 'scenic');
  for (const { r, o } of pubs) if (!o.tags.length) put(r, o.modes.every((m) => m === 'bus' || m === 'trolleybus') ? 'bus' : 'rail');
  quickest(out.map((r) => r.option)); return out;
}
/** 'fastest' belongs to the shortest time of the whole list, taxi and walk included; public transport wins a tie, and has a word of its own when it loses */
export function quickest(list: RouteOption[]): void {
  for (const o of list) o.tags = o.tags.filter((t) => t !== 'fastest' && t !== 'fastestPublic'); if (list.length < 2) return;
  const least = (l: RouteOption[]) => l.reduce<RouteOption | undefined>((a, b) => (!a || b.duration < a.duration ? b : a), undefined), pubs = list.filter((o) => o.modes.length && !isTaxi(o)), pub = least(pubs), any = least(list)!, win = pub && pub.duration < any.duration + 60 ? pub : any;
  if (win.modes.length) win.tags.unshift('fastest'); else win.tags.push('fastest'); if (pub && pub !== win && pubs.length > 1) pub.tags.unshift('fastestPublic');
}
/** A film of `now` runs when the exact times arrive. It goes on, unless the best way of the exact list is clearly the better one: a picture that begins anew by itself is worse than two minutes. */
export const goesOn = (now: RouteOption, best: RouteOption): boolean => now.duration <= best.duration * 1.2 + 120;
/** the exact version of an estimated trip that gets off a stop earlier: up to this leg nothing has changed for who is on the way */
export const akin = (a: RouteOption, b: RouteOption, leg: number) => a.legs.length === b.legs.length && a.legs.every((l, i) => { const q = b.legs[i]; return l.kind === q.kind && l.line === q.line && l.mode === q.mode && (i > leg || l.fromIdx === q.fromIdx); });
