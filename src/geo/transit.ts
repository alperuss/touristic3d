import type { AreaDef, Lang, Mode, TransitData, TransitLine, TransitPattern, TransitStop } from '../contracts';
import { calm } from '../core/names';
import { inflate } from '../core/pack';
import { pinyin, type Pinyin } from '../core/pinyin';
import { romanize } from '../core/romanize';
import type { Frame, Rect } from './frame';
import { fetchFile } from './store';

/**
 * Reader of public/world/transit: the public transport lines of the planet in quadtree shards.
 * The byte layout is documented at encode() in tools/worlddata/build_transit.py.
 * Physical stops are already merged there: street stops per kerb, stations per station and mode.
 */

/** Everything numeric is a varint; ids are larger than 32 bit, hence no bit operations. */
class Reader {
  private p = 0;
  constructor(private readonly b: Uint8Array) {}
  next(): number {
    let v = 0, m = 1;
    for (;;) {
      const c = this.b[this.p++]!;
      v += (c & 127) * m;
      if (c < 128) return v;
      m *= 128;
    }
  }
  signed(): number { const v = this.next(); return v % 2 ? -(v + 1) / 2 : v / 2; }
  get done() { return this.p >= this.b.length; }
}

/** Table of strings in order of first use: 0 = the next new one, k = the one k new strings ago, count + 1 = ''. */
class Strings {
  private n = 0;
  private readonly t: string[];
  constructor(b: Uint8Array) { this.t = b.length ? new TextDecoder().decode(b).split('\n') : []; }
  get(ref: number): string { return ref === 0 ? this.t[this.n++]! : ref > this.n ? '' : this.t[this.n - ref]!; }
}

interface ShardLine { id: number; mode: number; color: number; headway: number; known: boolean; ref: string; name: string; en?: string; operator: string; network: string; p0: number; p1: number }
interface Shard {
  lon: Int32Array; lat: Int32Array; name: string[]; names: (Partial<Record<Lang, string>> | undefined)[]; mode: Uint8Array; flags: Uint8Array;
  lines: ShardLine[]; code: Float64Array; pflags: Uint8Array; sign: string[]; start: Uint32Array; stops: Uint32Array;
}

export const enum StopFlag { Shelter = 1, Bench = 2, Underground = 4 }

export function decodeShard(buf: ArrayBuffer, langs: readonly Lang[]): Shard {
  const all = new Uint8Array(buf);
  if (all[0] !== 0x54 || all[1] !== 0x52 || all[2] !== 0x4e || all[3] !== 0x31) throw new Error('not a transit shard');
  let p = 4;
  const varint = () => { let v = 0, m = 1; for (;;) { const c = all[p++]!; v += (c & 127) * m; if (c < 128) return v; m *= 128; } };
  const cols: Uint8Array[] = [];
  for (let i = varint(); i > 0; i--) { const n = varint(); cols.push(all.subarray(p, p + n)); p += n; }
  const R = (i: number) => new Reader(cols[i]!);
  const head = R(0), ns = head.next(), nl = head.next(), np = head.next();

  const s: Shard = {
    lon: new Int32Array(ns), lat: new Int32Array(ns), name: new Array<string>(ns), names: new Array(ns).fill(undefined) as Shard['names'], mode: new Uint8Array(ns), flags: new Uint8Array(ns),
    lines: [], code: new Float64Array(np), pflags: new Uint8Array(np), sign: new Array<string>(np), start: new Uint32Array(np + 1), stops: new Uint32Array(0),
  };
  const dx = R(2), dy = R(3), nr = R(4), fl = R(7), nameTab = new Strings(cols[1]!);
  for (let i = 0, x = 0, y = 0; i < ns; i++) {
    s.lon[i] = x += dx.signed(); s.lat[i] = y += dy.signed(); s.name[i] = nameTab.get(nr.next());
    const f = fl.next(); s.mode[i] = f % 8; s.flags[i] = f >> 3;
  }
  const xr = R(6), xTab = new Strings(cols[5]!);
  for (let i = 0; !xr.done;) { i += xr.next(); const l = langs[xr.next()]!, v = xTab.get(xr.next()); (s.names[i] ??= {})[l] = v; }

  const lr = R(9), pr = R(10), rr = R(11), lt = new Strings(cols[8]!), follow = new Int32Array(ns + 1).fill(-1), refs: number[] = [];
  let q = 0, code = 0;
  for (let i = 0; i < nl; i++) {
    const id = lr.next(), mode = lr.next(), color = lr.next() - 1, hw = lr.next(), n = lr.next();
    const ref = lt.get(lr.next()), name = lt.get(lr.next()), operator = lt.get(lr.next()), network = lt.get(lr.next());
    s.lines.push({ id, mode, color, headway: (hw >> 1) * 60, known: hw % 2 === 1, ref, name, operator, network, p0: q, p1: q + n });
    for (let j = 0; j < n; j++, q++) {
      s.code[q] = code += pr.signed(); s.pflags[q] = pr.next(); const m = pr.next(); s.sign[q] = lt.get(pr.next());
      for (let k = 0, last = -1; k < m; k++) {
        const c = rr.next(), f = follow[last + 1]!;
        const at: number = c === 0 ? (f < 0 ? last + 1 : f) : last + ((c - 1) % 2 ? -c / 2 : (c - 1) / 2);
        follow[last + 1] = at; refs.push(at); last = at;
      }
      s.start[q + 1] = refs.length;
    }
  }
  s.stops = Uint32Array.from(refs);
  if (cols[13]) { const er = R(13), et = new Strings(cols[12]!); for (let i = 0; !er.done;) { i += er.next(); s.lines[i]!.en = et.get(er.next()); } }
  return s;
}

// --- plausible motion while no timetable is known ----------------------------------------
const DETOUR: Record<Mode, number> = { bus: 1.25, trolleybus: 1.25, tram: 1.15, metro: 1.08, rail: 1.08, funicular: 1.02, monorail: 1.08, ferry: 1.08, taxi: 1.3 };
/** cruise speed m/s at short and at long stop distances (with the two distances), seconds lost for braking and accelerating, seconds at the stop */
const PACE: Record<Mode, [slow: number, fast: number, d0: number, d1: number, lost: number, dwell: number]> = {
  bus: [7.2, 16, 800, 6000, 11, 18], trolleybus: [7.2, 14, 800, 6000, 11, 18], tram: [9, 15, 700, 4000, 12, 20], metro: [15.5, 24, 1000, 5000, 18, 25], monorail: [14, 20, 1000, 4000, 18, 25],
  rail: [19, 34, 1500, 15000, 30, 35], funicular: [4, 7, 300, 2000, 12, 60], ferry: [5.4, 13, 3000, 60000, 170, 180], taxi: [8, 20, 1000, 8000, 10, 0],
};
/** a water bus on a canal casts off in a minute and has no way to gain; a ship across a strait takes its time at both ends */
const ship = (d: number) => Math.min(1, d / 2500);
/** Seconds from departure at one stop to arrival at the next, `d` metres of track apart. */
export function legSeconds(mode: Mode, d: number): number {
  const [v0, v1, d0, d1, lost] = PACE[mode], t = Math.min(1, Math.max(0, (d - d0) / (d1 - d0)));
  return d / (v0 + (v1 - v0) * t) + (mode === 'ferry' ? lost * (0.25 + 0.75 * ship(d)) : lost);
}
/** Seconds at a stop; `d` = metres to the next one */
export const dwellSeconds = (mode: Mode, d = Infinity) => PACE[mode][5] * (mode === 'ferry' ? 0.25 + 0.75 * ship(d) : 1);

// --- colours -----------------------------------------------------------------------------
const PALETTE: Record<Mode, string[]> = {
  bus: ['#1f4e9e', '#c2452d', '#2a7f62', '#8a4f9e', '#b9770e', '#1f7f8c', '#a33b5e', '#5b6b2f', '#3f6fb5', '#7a5138'], trolleybus: ['#2a7f62', '#1f7f8c', '#5b6b2f', '#1f4e9e'],
  tram: ['#d8452e', '#1f9e9a', '#c98a12', '#7b4bb3', '#2f74c0', '#4f8f3a'], metro: ['#c8372d', '#1f5fbf', '#2f8f4e', '#e08a1e', '#7b3fa0', '#0f8f9c', '#b0366f', '#8a6d1d'],
  rail: ['#3d4f8f', '#2f7d5b', '#9a3f3f', '#6d5a9c', '#27788f'], funicular: ['#8a5a2b'], monorail: ['#2a6fb0', '#b0366f'], ferry: ['#1d6f8c', '#1f4e9e', '#2a8f8a'], taxi: ['#d9a514'],
};
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
/** black or white, whichever reads better on the line colour (WCAG luminance) */
export function inkOn(color: string): string {
  const c = parseInt(color.slice(1), 16), f = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(c >> 16) + 0.7152 * f((c >> 8) & 255) + 0.0722 * f(c & 255) > 0.3 ? '#14181c' : '#ffffff';
}

const GROUP: Record<Mode, string> = { bus: 's', trolleybus: 's', tram: 's', metro: 'm', rail: 'r', funicular: 'f', monorail: 'o', ferry: 'b', taxi: 't' };
/** OSM relation -> r123, further directions or branches made from the same relation -> r123.1, ferry way -> w123.0; the way back of a mirrored pattern gets a trailing ~ */
const patternId = (code: number) => {
  const variant = Math.floor(code / 2) % 16, id = Math.floor(code / 32);
  return code % 2 ? `w${Math.floor(id / 16)}.${id % 16}` : variant ? `r${id}.${variant}` : `r${id}`;
};

/** Round trips for sightseers are a product, not a way to get somewhere: day tickets, brand names, commentary. Judged by the name, not by the company, which often runs normal lines as well. */
const TOUR_BUS = /hop[\s-]?(on|off)|sight-?\s?seeing|\bbig ?bus\b|tootbus|open ?tour|city ?tour\b|stadtrundfahrt|bus tur[ií]stic|turibus|gr[ae]y ?line|觀光巴士|观光巴士/i, TOUR_BOAT = /\btours?\b|rundfahrt|cruise|croisière|crociera|круиз|экскурс|sight-?seeing|hop[\s-]?on/i;
export const isTour = (l: { mode: Mode; ref: string; name: string; operator?: string; network?: string }) => (l.mode === 'bus' ? TOUR_BUS.test(`${l.ref}|${l.name}|${l.operator ?? ''}|${l.network ?? ''}`) : l.mode === 'ferry' && TOUR_BOAT.test(`${l.ref}|${l.name}`) && !/\bferry\b/i.test(l.name)); // "Statue Cruises - New York Ferry" is the only way to the Statue of Liberty
/** lines of the small hours that the data does not mark as such */
const OWL = /\bowl\b/i;

interface Index { modes: Mode[]; langs: Lang[]; shards: [file: string, lon0: number, lat0: number, lon1: number, lat1: number][] }

const ONE_WAY = /\s*\((?:south|north|east|west|in|out)(?:bound|ward)\)$/i, FOREIGN = /(?!\p{Script=Latin})\p{L}/u;
export class TransitWorld {
  private index: Promise<Index> | null = null;
  private readonly cache = new Map<string, Promise<Shard>>();
  private readonly base: string;
  /** `read` replaces fetch, e.g. with the file system in Node. */
  constructor(base: string, private readonly read: (url: string) => Promise<ArrayBuffer> = fetchFile) { this.base = base.endsWith('/') ? base : `${base}/`; }

  private han: Promise<Pinyin | null> | null = null;
  /** half of the bus stops of China and Taiwan have no name in Latin letters on the map */
  private reader(country: string): Promise<Pinyin | null> | null {
    return country === 'CN' || country === 'TW' ? this.han ??= this.read(`${this.base}pinyin.txt`).then((b) => pinyin(new TextDecoder().decode(b))).catch(() => this.han = null) : null;
  }

  private getIndex(): Promise<Index> {
    return this.index ??= this.read(`${this.base}index.json`).then((b) => JSON.parse(new TextDecoder().decode(b)) as Index).catch((e: unknown) => { this.index = null; throw e; });
  }

  private shard(file: string, langs: Lang[]): Promise<Shard> {
    let s = this.cache.get(file);
    if (s) this.cache.delete(file);
    else {
      s = this.read(this.base + file).then(inflate).then((b) => decodeShard(b, langs));
      s.catch(() => this.cache.delete(file));
    }
    this.cache.set(file, s);                                                                  // most recently used last
    if (this.cache.size > 12) this.cache.delete(this.cache.keys().next().value!);
    return s;
  }

  /** All lines with at least two stops inside `bbox` (local metres). Patterns are complete, so they reach beyond the box. */
  async load(area: AreaDef, frame: Frame, bbox: Rect): Promise<TransitData> {
    const ix = await this.getIndex();
    const lon0 = frame.lon(bbox.x0), lon1 = frame.lon(bbox.x1), lat0 = frame.lat(bbox.z1), lat1 = frame.lat(bbox.z0);
    const over = lon1 > 180 ? -360 : lon0 < -180 ? 360 : 0; // the part of the box beyond the date line
    const files = ix.shards.filter((s) => ((s[1] < lon1 && s[3] > lon0) || (over !== 0 && s[1] < lon1 + over && s[3] > lon0 + over)) && s[2] < lat1 && s[4] > lat0);
    const [han, ...parts] = await Promise.all([files.length ? this.reader(area.country) : null, ...files.map((f) => this.shard(f[0], ix.langs))]), spell = (n: string) => romanize(n, area.country) ?? han?.(n) ?? undefined, tidy = (n: string) => calm(n.split(';')[0]!.trim(), area.country);
    const a = lon0 * 1e5, b = lon1 * 1e5, c = lat0 * 1e5, d = lat1 * 1e5, o = over * 1e5;

    let since = performance.now(); // a big city has thousands of stops: the picture goes on meanwhile
    const stops: TransitStop[] = [], stopAt = new Map<string, number>(), lines = new Map<number, TransitLine>(), seen = new Set<string>();
    for (const s of parts) {
      const n = s.lon.length, inside = new Uint8Array(n), local = new Int32Array(n).fill(-1);
      for (let i = 0; i < n; i++) inside[i] = ((s.lon[i]! >= a && s.lon[i]! <= b) || (o !== 0 && s.lon[i]! >= a + o && s.lon[i]! <= b + o)) && s.lat[i]! >= c && s.lat[i]! <= d ? 1 : 0;
      const stop = (i: number): number => {
        if (local[i]! >= 0) return local[i]!;
        const mode = ix.modes[s.mode[i]!]!, id = `${GROUP[mode]}${(s.lon[i]! + 18000000).toString(36)}.${(s.lat[i]! + 9000000).toString(36)}`;
        let k = stopAt.get(id);
        if (k === undefined) {
          const f = s.flags[i]!, name = tidy(s.name[i]!), own = s.names[i], latin = !!name && !FOREIGN.test(name) /* the sign itself can be read: "Ponte Milvio" stands there, not "Milvian Bridge" */, en = latin || own?.en ? undefined : spell(name), names = en ? { ...own, en } : latin && own?.en ? { ...own, en: undefined } : own; // as on the signs in Latin letters
          stopAt.set(id, k = stops.length);
          stops.push({
            id, name, names, mode, x: frame.x(s.lon[i]! / 1e5), y: 0, z: frame.z(s.lat[i]! / 1e5), heading: NaN,
            shelter: (f & StopFlag.Shelter) > 0, bench: (f & StopFlag.Bench) > 0, underground: (f & StopFlag.Underground) > 0, access: [], lines: [],
          });
        }
        return local[i] = k;
      };
      for (const l of s.lines) {
        if (performance.now() - since > 10) { await new Promise((r) => setTimeout(r)); since = performance.now(); }
        const mode = ix.modes[l.mode]!; if (isTour({ ...l, mode }) || OWL.test(`${l.ref} ${l.name}`)) continue;
        for (let q = l.p0; q < l.p1; q++) {
          let hits = 0;
          for (let i = s.start[q]!; i < s.start[q + 1]! && hits < 2; i++) hits += inside[s.stops[i]!]!;
          const id = patternId(s.code[q]!);
          if (hits < 2 || seen.has(id)) continue;
          seen.add(id);
          const list = Array.from(s.stops.subarray(s.start[q], s.start[q + 1]), stop);
          let line = lines.get(l.id);
          if (!line) {
            const color = l.color >= 0 ? hex(l.color) : PALETTE[mode][hash(l.ref || l.name || String(l.id)) % PALETTE[mode].length]!;
            line = { id: `L${l.id.toString(36)}`, ref: l.ref, name: l.name.replace(ONE_WAY, ''), mode, color, textColor: inkOn(color), headway: l.headway, headwayKnown: l.known, patterns: [] };
            if (l.operator) line.operator = l.operator;
            if (l.network) line.network = l.network;
            if (l.en) line.nameEn = l.en.replace(ONE_WAY, '');
            lines.set(l.id, line);
          }
          line.patterns.push(pattern(id, tidy(s.sign[q]!), list, mode, stops));
          if (s.pflags[q]! & 1) line.patterns.push(pattern(`${id}~`, '', list.slice().reverse(), mode, stops));
        }
      }
    }
    for (const l of lines.values()) {
      const main = l.patterns.reduce((p, q) => (q.stops.length > p.stops.length ? q : p));
      const ends = [stops[main.stops[0]!]!, stops[main.stops[main.stops.length - 1]!]!].filter((x) => x.name), title = (n: string[]) => [...new Set(n)].join(' – ');
      if (!l.name) { l.name = title(ends.map((x) => x.name)); if (ends.some((x) => x.names?.en)) l.nameEn = title(ends.map((x) => x.names?.en ?? x.name)); }
      else if (!l.nameEn && FOREIGN.test(l.name)) { const m = /地铁(\d+)号线/.exec(l.name), e = m ? `Metro Line ${m[1]}` : ends.every((x) => x.names?.en || !FOREIGN.test(x.name)) ? title(ends.map((x) => x.names?.en ?? x.name)) : spell(l.name); if (e) l.nameEn = e; } // "الخط الثالث": the ends say more
      l.ref ||= [l.nameEn, l.name].find((x) => x && x.length <= 14) ?? '';
      if (l.mode === 'funicular' && !l.headwayKnown) l.headway = Math.min(900, Math.max(240, main.run[main.run.length - 1]! + 150)); // two cars on one rope: one leaves when the other arrives
      for (const i of new Set(l.patterns.flatMap((p) => p.stops))) stops[i]!.lines.push(l.id);
    }
    return { stops, lines: [...lines.values()] };
  }
}

/** does the longer name begin with the short one: "Uruguai / Tijuca" and "Uruguai" */
function begins(long: string, short: string): boolean { const f = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim(), p = f(short), q = f(long); return !!p && q.startsWith(p) && !/^[\p{L}\p{N}]/u.test(q.slice(p.length)); }
function pattern(id: string, sign: string, list: number[], mode: Mode, stops: readonly TransitStop[]): TransitPattern {
  const dist = [0], run = [0];
  for (let i = 1; i < list.length; i++) {
    const p = stops[list[i - 1]!]!, q = stops[list[i]!]!, d = Math.max(Math.hypot(q.x - p.x, q.z - p.z) * DETOUR[mode], 1);
    dist.push(dist[i - 1]! + d); run.push(run[i - 1]! + (i > 1 ? dwellSeconds(mode, d) : 0) + legSeconds(mode, d));
  }
  const last = list[list.length - 1]!, A = stops[list[0]!]!, B = stops[last]!;
  // both directions tagged with the same end (Rio's line 1): nobody rides towards the stop where the line starts, unless it comes back there
  if (sign && begins(A.name, sign) && !begins(B.name, sign) && !begins(sign, B.name) && Math.hypot(A.x - B.x, A.z - B.z) > 700) sign = '';
  const ring = list[0] === last; // "towards Battery Park" helps nobody who boards there: a ring has no end
  return { id, headsign: ring && (!sign || sign === stops[last]!.name) ? '' : sign || stops[last]!.name, stops: list, shape: null, dist, under: [], run, circular: ring };
}
