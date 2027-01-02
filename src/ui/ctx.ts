/** What every view shares: the app's actions, the current language, the state, and naming helpers. */
import type { City, Lang, Mode, Place, PlaceCat, Quality, RouteOption, TransitLine, TransitPattern } from '../contracts';
import { sameName, spelled } from '../core/names';
import { romanize } from '../core/romanize';
import { hard, plain } from '../geo/places';
import type { AppActions, AreaInfo, Endpoint, UiInit } from './api';
import type { Demo } from './cities';
import { h, type Actions } from './dom';
import { icon, modeIcon, type IconName } from './icons';
import type { I18n, TextKey } from './i18n';

export type Screen = 'landing' | 'explore' | 'routes' | 'journey';
export interface State {
  screen: Screen; area: AreaInfo | null; from: Endpoint | null; to: Endpoint | null;
  routes: RouteOption[]; route: RouteOption | null; hour: number; quality: Quality | 'auto'; labels: boolean; muted: boolean;
  /** names given to the router for ends that have none of their own; shown in the current language instead */ said: string[];
  /** why an option has left the list */ gone: TextKey | null;
  /** the name of the town is still being looked up: no other name stands in its place meanwhile */ naming: boolean;
}
export interface Ctx {
  readonly root: HTMLElement; readonly init: UiInit; readonly act: AppActions; readonly on: Actions; i: I18n; readonly s: State;
  go(screen: Screen): void;
  /** opens the picking mode and stores the answer in that field */
  pick(field: 'from' | 'to'): void;
  locate(field: 'from' | 'to'): void;
  setEnd(field: 'from' | 'to', e: Endpoint | null): void;
  findRoutes(): void;
  openCity(target: City): void;
  openDemo(demo: Demo): void;
  start(route: RouteOption, atLeg?: number): void;
  say(text: string): void;
  toast(text: string, ico?: IconName): void;
  layout(): void;
}

export const MODE_KEY: Record<Mode | 'walk', TextKey> = { walk: 'mWalk', bus: 'mBus', trolleybus: 'mTrolleybus', tram: 'mTram', metro: 'mMetro', rail: 'mRail', funicular: 'mFunicular', monorail: 'mMonorail', ferry: 'mFerry', taxi: 'mTaxi' };
/** used when a line has no colour of its own in the data */
const MODE_COLOR: Record<Mode, string> = { bus: '#1746cc', trolleybus: '#0c717b', tram: '#00218e', metro: '#0b1b4d', rail: '#46557a', funicular: '#7d5a26', monorail: '#5d4a86', ferry: '#0c717b', taxi: '#f0ae30' };

type Named = { name: string; names?: Partial<Record<Lang, string>>; cat?: PlaceCat; country?: string };
/** scripts a reader of that language can read; everybody else gets the English name when there is one */
const READS: Partial<Record<Lang, RegExp>> = { ja: /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}/u, zh: /\p{Script=Han}/u, ru: /\p{Script=Cyrillic}/u, ar: /\p{Script=Arabic}/u }, FOREIGN = /(?!\p{Script=Latin})\p{L}/u;
export const nameOf = (c: Ctx, o: Named) => { const l = c.i.lang, t = o.names?.[l]; return t !== undefined ? ('pop' in o ? t /* a town has a name of its own abroad: Istanbul, Zurich */ : spelled(plain(t, o.name, o.names?.en), o.name)) : (o.names?.en && (FOREIGN.test(o.name) || hard(o)) && !READS[l]?.test(o.name) ? o.names.en : o.name); };
/** a region or another name from the data that has no translation: spelled in Latin letters where a rule knows how, left out where nobody could read it */
export const legible = (c: Ctx, s: string | undefined, country?: string) => (!s || !FOREIGN.test(s) || READS[c.i.lang]?.test(s) ? s : romanize(s, country) ?? undefined);
/** can this visitor read it? */
export const readable = (c: Ctx, s: string) => !FOREIGN.test(s) || !!READS[c.i.lang]?.test(s);
/** the name written on signs there, when it tells more than the one shown: not the same word in another spelling */
export const localName = (c: Ctx, o: Named) => { const n = nameOf(c, o); return o.name !== n && !sameName(o.name, n) ? o.name : ''; };
export const cityName = (c: Ctx, a: AreaInfo | null) => (a?.city ? nameOf(c, a.city) : a ? c.i.country(a.country) || c.i.t('openCountry') : '');
/** a street in letters the visitor can read, and as it stands on the street sign when that differs */
export const roadName = (c: Ctx, street: string) => { const en = street && c.act.latin(street); return en ? nameOf(c, { name: street, names: { en } }) : street; };
export const roadSign = (c: Ctx, street: string) => (roadName(c, street) !== street ? street : '');
/** the same for a stop: what is written on its sign */
export const stopSign = (c: Ctx, idx: number | undefined) => { const s = idx === undefined ? undefined : c.act.transit().stops[idx]; return s ? localName(c, s) : ''; };
export const stopName = (c: Ctx, idx: number | undefined, fallback = '') => { const s = idx === undefined ? undefined : c.act.transit().stops[idx]; return (s && nameOf(c, s)) || fallback || c.i.t('stopPlain'); };
/** what the vehicle shows as its destination, for eyes that may not read the local script */
export function headSign(c: Ctx, p: TransitPattern | undefined): string { return p?.headsign && headOf(c, p) !== p.headsign ? p.headsign : ''; }
export function headOf(c: Ctx, p: TransitPattern | undefined): string {
  const h = p?.headsign; if (!h) return ''; const S = c.act.transit().stops, i = [...p.stops].reverse().find((q) => S[q]?.name === h); const en = i === undefined && FOREIGN.test(h) ? romanize(h, c.s.area?.country) ?? S[p.stops[p.stops.length - 1]!]?.names?.en /* no rule for the script: where it ends */ : undefined;
  return nameOf(c, i !== undefined ? S[i]! : { name: h, names: { en } });
}
export function endName(c: Ctx, e: Endpoint | null): string {
  if (!e) return ''; if (e.kind === 'place') return nameOf(c, e.place); if (e.kind === 'stop') return stopName(c, e.stop, e.name);
  return e.label ? roadName(c, e.label) : c.i.t(e.from === 'gps' ? 'myLocation' : 'mapPoint');
}
export const endIcon = (e: Endpoint): IconName => (e.kind === 'place' ? e.place.cat : e.kind === 'stop' ? modeIcon(e.mode ?? 'bus') : e.from === 'gps' ? 'locate' : e.from === 'street' ? 'street' : 'arrive');
/** names of leg ends come from the router in the data language; sights and stops are shown in the visitor's language */
export function legEnd(c: Ctx, e: { name: string; stop?: number; place?: string }): string {
  if (e.stop !== undefined) return stopName(c, e.stop, e.name);
  if (e.place) { const p = c.s.area?.sights.find((x) => x.id === e.place); if (p) return nameOf(c, p); }
  for (const q of [c.s.from, c.s.to]) if (q && q.kind === 'point' && !q.label && (!e.name || c.s.said.includes(e.name))) return endName(c, q);
  for (const q of [c.s.from, c.s.to]) if (q?.kind === 'stop' && q.name === e.name) return endName(c, q);
  return roadName(c, e.name);
}

// --- line colours -------------------------------------------------------------------------
const lum = (hex: string) => { const v = [1, 3, 5].map((i) => { const x = parseInt(hex.slice(i, i + 2), 16) / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const okHex = (s: string | undefined): s is string => !!s && /^#[0-9a-f]{6}$/i.test(s);
export interface Paint { bg: string; fg: string; light: boolean /* needs a dark keyline on paper */ }
export function paint(line: Pick<TransitLine, 'color' | 'textColor'> | null | undefined, mode: Mode = 'bus'): Paint {
  const bg = okHex(line?.color) ? line!.color : MODE_COLOR[mode], L = lum(bg);
  const contrast = (f: string) => { const b = lum(f); return (Math.max(L, b) + 0.05) / (Math.min(L, b) + 0.05); };
  const own = line?.textColor, fg = okHex(own) && contrast(own) >= 3 ? own : contrast('#ffffff') >= 3 ? '#ffffff' : '#0b1b4d';
  return { bg, fg, light: L > 0.62 };
}
export const lineOf = (c: Ctx, id: string | undefined) => (id ? c.act.transit().lines.find((l) => l.id === id) ?? null : null);
/** "M2" on its colour, with the pictogram of the vehicle */
export function badge(c: Ctx, line: TransitLine | null, mode: Mode, big = false): HTMLElement {
  const p = paint(line, mode), ref = line?.ref || c.i.t(MODE_KEY[mode]);
  return h('span', { class: `badge${big ? ' big' : ''}${p.light ? ' light' : ''}`, style: `background:${p.bg};color:${p.fg}`, title: `${c.i.t(MODE_KEY[mode])} ${line?.ref ?? ''} ${line?.name ?? ''}`.trim() }, icon(modeIcon(mode), big ? 24 : 16), h('b', { dir: 'ltr' }, ref));
}

// --- kinds of sights ----------------------------------------------------------------------
export const GROUPS: { key: TextKey; icon: IconName; cats: PlaceCat[] }[] = [
  { key: 'gHistory', icon: 'castle', cats: ['palace', 'castle', 'ruins', 'monument', 'building'] },
  { key: 'gWorship', icon: 'temple', cats: ['mosque', 'church', 'temple'] },
  { key: 'gMuseum', icon: 'museum', cats: ['museum', 'theatre'] },
  { key: 'gViews', icon: 'viewpoint', cats: ['tower', 'viewpoint', 'bridge'] },
  { key: 'gCity', icon: 'market', cats: ['market', 'square', 'street', 'stadium', 'hotel'] },
  { key: 'gNature', icon: 'park', cats: ['park', 'beach', 'nature', 'zoo'] },
  { key: 'gTravel', icon: 'station', cats: ['station', 'airport', 'pier'] },
  { key: 'gOther', icon: 'other', cats: ['other'] },
];
export const groupOf = (cat: PlaceCat) => GROUPS.find((g) => g.cats.includes(cat)) ?? GROUPS[7];
export const catTile = (cat: PlaceCat, size = 40) => h('span', { class: 'tile', style: `width:${size}px;height:${size}px` }, icon(cat, Math.round(size * 0.56)));

/** start of the trip in area metres, to show distances in the list */
export function position(c: Ctx, e: Endpoint | null): { x: number; z: number } | null {
  if (!e) return null; if (e.kind === 'place') return e.place; if (e.kind === 'point') return e; const s = c.act.transit().stops[e.stop]; return s ? { x: s.x, z: s.z } : null;
}
