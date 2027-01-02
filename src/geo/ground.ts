/**
 * Ground of one block: a gap-free partition of the land by material, water surfaces, kerbs, shore, paint and crossings, cut into
 * cells; bridges and rails come from `decks.ts`. All areas are layers of one planar overlay (see overlay.ts): the first
 * covering layer in the order of `enum L` wins, so the enum below is the design of the street scene.
 */
import { BLOCK_Z, CELLS, CELL_Z, Mat, type BridgeDef, type CellData, type RailDef } from '../contracts';
import { hash2 } from '../core/math';
import { styleOf } from '../core/style';
import type { BlockContext } from './context';
import { icy } from './dem';
import { Place, STREAM, decksOf, wetOf, type DeckIndex } from './decks';
import { tileKey } from './frame';
import { Overlay, dissolve, regionsOf, triangulate, type Arrangement } from './overlay';
import { paintStreets, type Paint } from './paint';
import { hyp, inRings, lengths, ribbon, Scale, strip, UNIT } from './polyops';
import type { RoadEdge } from './roads';
import { Looks, Paving, type Around, buildChains, junction, pave, pavePath, type Chain, type Node } from './streets';
import { area2, polygons, type Feat } from './tiles';

export type GroundCell = Pick<CellData, 'ground' | 'water' | 'curb' | 'shore' | 'marks' | 'markKind' | 'crossings'>;

/** layers, strongest first */
const enum L {
  Core /* land even if the water polygon says otherwise */, Bay /* parking along the kerb */, Tram, CarA, CarC, CarD, Lawn /* grass inside a paved square */, Plaza, Side, MinorA, MinorC, MinorD, PedC, PedP, PathP, PathS, Cycle, Platform, Ballast, PathD,
  Pitch, Play, Park /* car park */, Sand, GrassTop, Wood, Cemetery, Grass, Dirt, Farm, Rock, Snow, Yard /* railway land */, Quay,
  CoverWood, CoverGrass, CoverFarm, CoverSand, CoverDirt, CoverSnow, COUNT,
  Pool = 50, Sea, Flow, Lake,
}
const MAT: number[] = []; {
  const m: [L, Mat][] = [[L.Bay, Mat.Asphalt], [L.Tram, Mat.TramBed], [L.CarA, Mat.Asphalt], [L.CarC, Mat.Cobble], [L.CarD, Mat.Dirt], [L.Lawn, Mat.Grass], [L.Plaza, Mat.Plaza], [L.Side, Mat.Sidewalk], [L.MinorA, Mat.Asphalt], [L.MinorC, Mat.Cobble], [L.MinorD, Mat.Dirt], [L.PedC, Mat.Cobble], [L.PedP, Mat.Plaza], [L.PathP, Mat.Plaza], [L.PathS, Mat.Sidewalk], [L.Cycle, Mat.Asphalt], [L.Platform, Mat.Plaza], [L.Ballast, Mat.Ballast], [L.PathD, Mat.Dirt],
    [L.Pitch, Mat.Pitch], [L.Play, Mat.Playground], [L.Park, Mat.Cobble /* lighter than the road: a row of car parks would be a row of black holes */], [L.Sand, Mat.Sand], [L.GrassTop, Mat.Grass], [L.Wood, Mat.Wood], [L.Cemetery, Mat.Cemetery], [L.Grass, Mat.Grass], [L.Dirt, Mat.Dirt], [L.Farm, Mat.Farmland], [L.Rock, Mat.Rock], [L.Snow, Mat.Snow], [L.Yard, Mat.Ballast], [L.Quay, Mat.Quay],
    [L.CoverWood, Mat.Wood], [L.CoverGrass, Mat.Grass], [L.CoverFarm, Mat.Farmland], [L.CoverSand, Mat.Sand], [L.CoverDirt, Mat.Dirt], [L.CoverSnow, Mat.Snow]];
  for (const [l, v] of m) MAT[l] = v;
}
/** labels of the partition: materials, then the kinds of water */
const W = { Still: Mat.Count as number, Flow: Mat.Count + 1, Pool: Mat.Count + 2 };
const isRoad = (m: number) => m === Mat.Asphalt || m === Mat.Cobble || m === Mat.TramBed;

const LAND_USE: Record<string, L> = {
  pitch: L.Pitch, track: L.Pitch, playground: L.Play, dog_park: L.Dirt, construction: L.Dirt, brownfield: L.Dirt, greenfield: L.Grass, quarry: L.Rock, landfill: L.Dirt,
  grass: L.Grass, garden: L.Grass, park: L.Grass, village_green: L.Grass, recreation_ground: L.Grass, meadow: L.Grass, golf_course: L.Grass, camp_site: L.Grass, flowerbed: L.GrassTop, allotments: L.Farm, orchard: L.Grass, vineyard: L.Farm, plant_nursery: L.Farm, greenhouse_horticulture: L.Farm, farmland: L.Farm, farmyard: L.Dirt, cemetery: L.Cemetery, grave_yard: L.Cemetery, railway: L.Yard, fairway: L.Grass, green: L.GrassTop, tee: L.GrassTop, bunker: L.Sand, rough: L.Grass,
};
const LAND: Record<string, L> = { forest: L.Wood, wood: L.Wood, scrub: L.Grass, heath: L.Grass, grassland: L.Grass, grass: L.Grass, tundra: L.Grass, fell: L.Grass, bare_rock: L.Rock, scree: L.Rock, shingle: L.Rock, stone: L.Rock, beach: L.Sand, sand: L.Sand, dune: L.Sand, wetland: L.Grass, glacier: L.Snow };
const COVER: Record<string, L> = { forest: L.CoverWood, mangrove: L.CoverWood, shrub: L.CoverGrass, grass: L.CoverGrass, wetland: L.CoverGrass, moss: L.CoverGrass, crop: L.CoverFarm, barren: L.CoverDirt, snow: L.CoverSnow };
const DESERT = new Set('EG LY DZ TN MR ML NE TD SD SO DJ ER SA AE OM YE QA BH KW IQ JO SY IL PS IR TM UZ'.split(' '));
/** where the space around detached houses is lawn */
const LAWNS = new Set('DE AT CH NL BE LU GB IE FR US CA AU NZ DK SE NO FI IS PL CZ SK HU SI EE LV LT RU UA BY'.split(' '));
/** where pavements are usually set back behind a strip of grass */
const VERGE = new Set('US CA AU NZ GB IE'.split(' '));

export function strHash(s: string): number { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return hash2(h, h >>> 7); }
const tagOf = (f: Feat, k: string) => f.tags[k] as string | undefined;

export interface Streets { chains: Chain[]; nodes: Map<string, Node>; paths: Chain[]; pathNodes: Map<string, Node> }

/** chains of all surface streets and paths (also what paint and crossings are placed on) */
export function streetsOf(ctx: BlockContext, place: Map<string, Place>): Streets {
  const cobbles = styleOf(ctx.area).cobbles, loose = (e: RoadEdge) => e.surface === 'gravel' || e.surface === 'dirt' || e.surface === 'unpaved';
  const paving = (e: RoadEdge): Paving => {
    if (loose(e)) return Paving.Dirt;
    if (e.car) { if (e.surface === 'paving_stones') return Paving.Cobble; if (e.surface) return Paving.Asphalt; if (e.cls === 'track') return Paving.Dirt; return ['residential', 'living_street', 'unclassified', 'service'].includes(e.cls) && e.hw < 3 && e.freeL + e.freeR < 12 && strHash(e.name ?? e.seg) < cobbles ? Paving.Cobble : Paving.Asphalt; }
    if (e.cls === 'pedestrian') return strHash(e.name ?? e.seg) < cobbles * 1.4 ? Paving.Cobble : Paving.Plaza;
    if (e.sub === 'sidewalk' || e.sub === 'crosswalk') return Paving.Pavement; if (e.cls === 'cycleway' || e.sub === 'cycle_crossing') return Paving.Asphalt; if (e.surface === 'paving_stones' || e.cls === 'steps') return Paving.Plaza;
    return e.surface ? Paving.Pavement : e.cls === 'path' || e.cls === 'bridleway' ? Paving.Dirt : Paving.Pavement;
  };
  const cars: RoadEdge[] = [], foot: RoadEdge[] = []; for (const e of ctx.edges) if (e.kind === 'road' && place.get(e.id) === Place.Land) (e.car ? cars : foot).push(e);
  const minor = (e: RoadEdge) => (e.cls === 'service' || e.cls === 'track') && !e.name;
  const S = buildChains(cars, paving, (a, b) => paving(a) === paving(b) && minor(a) === minor(b) && (a.oneway !== 0) === (b.oneway !== 0) && a.cls === b.cls);
  const P = buildChains(foot, paving, (a, b) => paving(a) === paving(b) && a.cls === b.cls && a.sub === b.sub);
  return { chains: S.chains, nodes: S.nodes, paths: P.chains, pathNodes: P.nodes };
}

/** coarse "are there houses around" test */
class Built {
  private n: number; private m: number; private g: Uint8Array; readonly area: Float32Array;
  constructor(private ctx: BlockContext, readonly px = 24) {
    const r = ctx.rect; this.n = Math.ceil((r.x1 - r.x0 + 200) / px); this.m = Math.ceil((r.z1 - r.z0 + 200) / px); const c = (this.area = new Float32Array(this.n * this.m)), g = (this.g = new Uint8Array(this.n * this.m));
    for (const b of ctx.buildings) { const i = this.i(b.rings[0][0], b.rings[0][1]); if (i >= 0) c[i] += area2(b.rings[0]) / 2; }
    for (let z = 2; z < this.m - 2; z++) for (let x = 2; x < this.n - 2; x++) { let s = 0; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) s += c[(z + v) * this.n + x + u]; g[z * this.n + x] = s > 700 ? 1 : 0; }
  }
  private i(x: number, z: number) { const a = Math.floor((x - this.ctx.rect.x0 + 100) / this.px), b = Math.floor((z - this.ctx.rect.z0 + 100) / this.px); return a < 0 || b < 0 || a >= this.n || b >= this.m ? -1 : b * this.n + a; }
  at(x: number, z: number) { const i = this.i(x, z); return i >= 0 && this.g[i] === 1; }
}

export interface GroundDebug { t: [string, number][] }

export function buildGround(ctx: BlockContext, dbg?: GroundDebug): { cells: Map<number, GroundCell>; bridges: BridgeDef[]; rails: RailDef[]; decks: DeckIndex } {
  let t0 = performance.now(); const lap = (n: string) => { const t = performance.now(); dbg?.t.push([n, t - t0]); t0 = t; };
  // --- integer frame: block centre as origin, exact cell borders --------------------------
  const { rect } = ctx, S = new Scale(Math.round((rect.x0 + rect.x1) / 2), Math.round((rect.z0 + rect.z1) / 2)), cell = (i: number, j: number) => ctx.frame.rect(CELL_Z, ctx.bx * CELLS + i, ctx.by * CELLS + j);
  const cutX: number[] = [], cutZ: number[] = [], bx: number[] = [], bz: number[] = []; for (let i = 0; i <= CELLS; i++) { bx.push(ctx.frame.rect(CELL_Z, ctx.bx * CELLS + i, 0).x0); bz.push(ctx.frame.rect(CELL_Z, 0, ctx.by * CELLS + i).z0); if (i && i < CELLS) { cutX.push(Math.round((bx[i] - S.ox) * UNIT)); cutZ.push(Math.round((bz[i] - S.oz) * UNIT)); } }
  const q = { x0: Math.round((bx[0] - S.ox) * UNIT), x1: Math.round((bx[CELLS] - S.ox) * UNIT), z0: Math.round((bz[0] - S.oz) * UNIT), z1: Math.round((bz[CELLS] - S.oz) * UNIT) }, O = new Overlay(q, cutX, cutZ);
  /** metres in, orientation fixed for simple outlines */
  const put = (l: L, ring: ArrayLike<number>) => O.add(l, S.ring(ring)), putCw = (l: L, ring: number[]) => { const r = S.ring(ring); if (area2(r) < 0) { const o: number[] = []; for (let i = r.length - 2; i >= 0; i -= 2) o.push(r[i], r[i + 1]); O.add(l, o); } else O.add(l, r); };
  const putPoly = (l: L, f: Feat) => { for (const r of f.parts) put(l, r); };

  const decks = decksOf(ctx), place = decks.place; lap('decks'); const built = new Built(ctx), st = streetsOf(ctx, place), F: Around = { walls: Looks.walls(ctx), walks: Looks.lines(rect, st.paths.filter((c) => c.runs[0].e.sub === 'sidewalk').map((c) => c.pts)), verge: VERGE.has(ctx.area.country) }; lap('prepare');
  carriageways(st, F, putCw); for (const q of decks.low) ribbon(q.p, q.h, (r) => putCw(q.car ? L.CarA : L.PathS, r)); paths(st, F, putCw); lap('streets');
  tracks(ctx, place, st, putCw);
  water(ctx, st, built, put, putCw, putPoly); lap('water');
  areas(ctx, put, putPoly); lap('areas');

  const A = O.run(); lap('overlay');
  const label = labels(A); shave(A, label); const isl = merge(A, label, ctx); lap('regions');
  const D = dissolve(A, label, 2.2); lap('dissolve');
  const kerb: number[][] = []; for (const a of D.arcs) if (isRoad(a.left) !== isRoad(a.right)) { const p = new Array<number>(a.v.length * 2); a.v.forEach((v, i) => { p[i * 2] = S.x(A.x[v]); p[i * 2 + 1] = S.z(A.z[v]); }); kerb.push(p); }
  const paint = paintStreets(ctx, st, kerb); lap('paint');
  const cells = new Map<number, GroundCell>();
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) cells.set(tileKey(CELL_Z, ctx.bx * CELLS + i, ctx.by * CELLS + j), pack(A, D, j * CELLS + i, cell(i, j), S, ctx, isl));
  lap('triangles'); spread(paint, cells, bx, bz, ctx);
  return { cells, bridges: decks.bridges, rails: decks.rails, decks };
}

type Put = (l: L, ring: number[]) => void;
const CAR_L = [L.CarA, L.CarC, L.CarD], MINOR_L = [L.MinorA, L.MinorC, L.MinorD];
const roadLayer = (c: Chain): L => (c.minor ? MINOR_L : CAR_L)[Math.min(2, c.paving)];

function carriageways(st: Streets, F: Around, put: Put) {
  for (const n of st.nodes.values()) junction(n, (ring, a, b) => put(Math.min(roadLayer(a.c), roadLayer(b.c)), ring), (ring) => put(L.Side, ring));
  for (const c of st.chains) { const l = roadLayer(c); pave(c, F, (r) => put(l, r), (r) => put(L.Side, r), (r) => put(L.GrassTop, r)); }
}

const PATH_L: Record<Paving, L> = { [Paving.Asphalt]: L.Cycle, [Paving.Cobble]: L.PedC, [Paving.Plaza]: L.PathP, [Paving.Pavement]: L.PathS, [Paving.Dirt]: L.PathD };
function paths(st: Streets, F: Around, put: Put) {
  const layer = (c: Chain): L => { const e = c.runs[0].e; return e.sub === 'sidewalk' ? L.Side : e.cls === 'pedestrian' ? (c.paving === Paving.Cobble ? L.PedC : c.paving === Paving.Dirt ? L.PathD : L.PedP) : PATH_L[c.paving]; };
  for (const c of st.paths) { const l = layer(c); pavePath(c, l === L.PathD || c.runs[0].e.sub === 'crosswalk' ? null : F, (r) => put(l, r)); }
  for (const n of st.pathNodes.values()) if (n.arms.length > 1) junction(n, (ring, a, b) => put(Math.min(layer(a.c), layer(b.c)), ring), null);
}

/** railway ballast and tram beds. Trams in a pedestrian street run in its paving. */
function tracks(ctx: BlockContext, place: Map<string, Place>, st: Streets, put: Put) {
  void st;
  for (const e of ctx.edges) { if (e.kind !== 'rail' || place.get(e.id) !== Place.Land) continue; const tram = e.cls === 'tram' || e.cls === 'light_rail'; ribbon(e.pts, tram ? 1.25 : e.cls === 'monorail' ? 0.8 : 1.9, (r) => put(tram ? L.Tram : L.Ballast, r)); }
}

const SEA_POOL = new Set(['swimming_pool', 'fountain', 'reflecting_pool', 'wastewater']);
function water(ctx: BlockContext, st: Streets, built: Built, put: (l: L, r: ArrayLike<number>) => void, putCw: Put, putPoly: (l: L, f: Feat) => void) {
  const sea = new Set<number[]>(ctx.sea.flat()), inland = new Set<number[]>(ctx.inland.flat()), shores: number[][] = [];
  for (const f of ctx.water) {
    if (f.type === 3) {
      if (sea.has(f.parts[0])) { putPoly(L.Sea, f); shores.push(...f.parts); }
      else if (inland.has(f.parts[0])) { const flow = f.sub === 'river' || f.sub === 'canal' || f.sub === 'stream'; putPoly(flow ? L.Flow : L.Lake, f); const a = f.parts.reduce((s, r) => s + area2(r) / 2, 0); if (flow || a > 3000) shores.push(...f.parts); }
      else if (SEA_POOL.has(f.cls)) putPoly(L.Pool, f);
    } else if (f.type === 2 && f.cls in STREAM && !(Number(f.p.level) < 0) && !f.tags.tunnel && f.tags.covered !== 'yes') for (const p of f.parts) ribbon(p, STREAM[f.cls] / 2, (r) => putCw(L.Flow, r));
  }
  // --- quays along the shore where people have built; the land is on the left of every ring
  for (const r of shores) {
    const n = r.length / 2; let run: number[] = []; const flush = () => { if (run.length >= 4) { const c = lengths(run); strip(run, c, [0, 8], [0, -0.6], (o) => putCw(L.Quay, o)); } run = []; };
    for (let i = 0; i <= n; i++) { const k = (i % n) * 2, j = ((i + 1) % n) * 2, mx = (r[k] + r[j]) / 2, mz = (r[k + 1] + r[j + 1]) / 2, out = mx < ctx.rect.x0 - 60 || mx > ctx.rect.x1 + 60 || mz < ctx.rect.z0 - 60 || mz > ctx.rect.z1 + 60; if (!run.length) run.push(r[k], r[k + 1]); else if (run[run.length - 2] !== r[k] || run[run.length - 1] !== r[k + 1]) run.push(r[k], r[k + 1]); if (i === n || out || !built.at(mx, mz)) flush(); }
    flush();
  }
  // --- roads on the land are never drowned by a sloppy shoreline: the full width where the line itself crosses water, a lane where it only runs close by
  if (!shores.length && !ctx.water.some((f) => f.type === 2)) return;
  const wet = wetOf(ctx);
  for (const list of [st.chains, st.paths]) for (const c of list) {
    if (!wet.near(c.pts)) continue; const cross = wet.crosses(c.pts), hw = c.runs[0].hw; ribbon(c.pts, cross ? hw + (c.car ? Math.max(c.runs[0].l, c.runs[0].r) : 0.2) : Math.min(hw, c.car ? 1.7 : 0.9), (r) => putCw(L.Core, r));
  }
}
function areas(ctx: BlockContext, put: (l: L, r: ArrayLike<number>) => void, putPoly: (l: L, f: Feat) => void) {
  const ground = (f: Feat) => f.type === 3 && !(Number(f.p.level) !== 0 && f.p.level !== undefined) && f.p.is_underground !== true, wood = ctx.land.filter((f) => f.type === 3 && LAND[f.cls] === L.Wood && ground(f)), size = (f: Feat) => f.parts.reduce((s, r) => s + area2(r) / 2, 0);
  const paved = ctx.landUse.filter((f) => f.sub === 'pedestrian' && ground(f));
  for (const f of ctx.landUse) {
    if (!ground(f)) continue; if (f.sub === 'pedestrian') { putPoly(L.Plaza, f); continue; }
    let l = LAND_USE[f.cls]; if (l === undefined) continue;
    // a clearing drawn on top of a bigger wood
    if (l === L.Grass && wood.length) { const a = size(f), [x, z] = f.parts[0]; if (wood.some((w) => size(w) > a * 1.5 && inRings(w.parts, x, z) && inRings(w.parts, f.parts[0][Math.floor(f.parts[0].length / 4) * 2], f.parts[0][Math.floor(f.parts[0].length / 4) * 2 + 1]))) l = L.GrassTop; }
    // squares are mapped over everything on them: a lawn inside a bigger one lies on top of its paving
    if (l === L.Grass && paved.length) { const a = size(f), r = f.parts[0], at = (k: number): [number, number] => { const i = Math.floor((r.length / 2) * k) * 2, j = (i + 2) % r.length; return [(r[i] + r[j]) / 2, (r[i + 1] + r[j + 1]) / 2]; }; if (paved.some((q) => size(q) > a * 1.2 && [0.1, 0.45, 0.8].filter((k) => inRings(q.parts, ...at(k))).length > 1)) l = L.Lawn; }
    putPoly(l, f);
  }
  for (const f of ctx.land) if (ground(f) && f.cls in LAND) putPoly(LAND[f.cls], f);
  const dry = DESERT.has(ctx.area.country), cold = icy(ctx.area.lat0, ctx.area.y0); for (const f of ctx.landCover) if (f.type === 3 && f.sub in COVER) putPoly(f.sub === 'barren' && dry ? L.CoverSand : f.sub === 'snow' && !cold ? L.CoverDirt : COVER[f.sub], f);
  for (const f of ctx.infra) {
    if (f.type !== 3 || !ground(f)) continue;
    if (f.cls === 'parking') { const k = tagOf(f, 'parking'); if (k === 'street_side' || k === 'lane') putPoly(L.Bay, f); else if (!k || k === 'surface') putPoly(L.Park, f); }
    else if (f.cls === 'platform' && !(Number(tagOf(f, 'level')) < 0) && !(Number(tagOf(f, 'layer')) < 0) && tagOf(f, 'indoor') !== 'yes') putPoly(L.Platform, f);
    else if (f.cls === 'bus_station' || f.cls === 'helipad' || f.cls === 'apron' || f.cls === 'runway' || f.cls === 'taxiway') putPoly(L.Park, f);
  }
  void put;
}

function labels(A: Arrangement): Int32Array {
  const o = new Int32Array(A.nF), H = 31, bit = (l: number) => 1 << (l - H), WATER = bit(L.Sea) | bit(L.Flow) | bit(L.Lake), CARS = (1 << L.Tram) | (1 << L.CarA) | (1 << L.CarC) | (1 << L.CarD) | (1 << L.Bay) | (1 << L.Side), PED = (1 << L.PedC) | (1 << L.PedP), ROAD = (1 << L.CarA) | (1 << L.CarC) | (1 << L.CarD);
  for (let f = 0; f < A.nF; f++) {
    if (A.tile[f] < 0) { o[f] = -1; continue; } let lo = A.lo[f] & 0x7fffffff; const hi = A.hi[f];
    if (hi & WATER && !(lo & 1)) { o[f] = hi & bit(L.Sea) || !(hi & bit(L.Flow)) ? W.Still : W.Flow; continue; }
    if (hi & bit(L.Pool) && !(lo & CARS)) { o[f] = W.Pool; continue; }
    lo &= ~1; if (lo & (1 << L.Tram) && lo & PED && !(lo & ROAD)) lo &= ~(1 << L.Tram);
    if (lo) o[f] = MAT[31 - Math.clz32(lo & -lo)]; else { const h = hi & ((1 << (L.COUNT - H)) - 1); o[f] = h ? MAT[31 - Math.clz32(h & -h) + H] : Mat.Base; }
  }
  return o;
}

/** Faces thinner than a hand's breadth that stick out of their area (where two outlines nearly coincide) take the material next to them; otherwise a pair of kerbs would run along nothing. */
function shave(A: Arrangement, label: Int32Array) {
  const { start, next, cyc, face, eu, ev, x, z } = A, S = new Float64Array(A.nF), P = new Float64Array(A.nF), one = new Int32Array(A.nF).fill(-1), len = new Float64Array(W.Pool + 1), thin: number[] = [];
  for (let c = 0; c < A.nC; c++) one[face[c]] = one[face[c]] === -1 ? c : -2;
  for (let e = 0; e < A.nE; e++) { const u = eu[e], v = ev[e], s = x[u] * z[v] - x[v] * z[u], l = hyp(x[v] - x[u], z[v] - z[u]), r = face[cyc[2 * e]], q = face[cyc[2 * e + 1]]; S[r] += s; S[q] -= s; P[r] += l; P[q] += l; }
  for (let f = 0; f < A.nF; f++) if (label[f] >= 0 && one[f] >= 0 && S[f] < 0.28 * UNIT * P[f]) thin.push(f); // width = 2 * area / perimeter
  for (let pass = 0; pass < 2; pass++) for (const f of thin) {
    const l = label[f], h0 = start[one[f]]; let own = 0, best = -1, h = h0;
    do { const e = h >> 1, g = label[face[cyc[h ^ 1]]], d = hyp(x[ev[e]] - x[eu[e]], z[ev[e]] - z[eu[e]]); if (g < 0 || g === l) own += d; else len[g] += d; h = next[h]; } while (h !== h0);
    if (own < P[f] * 0.45) { for (let g = 0; g <= W.Pool; g++) if (len[g] > 0 && (best < 0 || len[g] > len[best])) best = g; if (best >= 0) label[f] = best; } len.fill(0);
  }
}

/** Tidies the partition by whole areas: slivers join their neighbour, leftovers between carriageways become islands. Returns the labels whose edges get a kerb although they are not pavement. */
function merge(A: Arrangement, label: Int32Array, ctx: BlockContext): Set<number> {
  void ctx; const M2 = UNIT * UNIT;
  for (let pass = 0; pass < 2; pass++) {
    const { of, list } = regionsOf(A, label), to = new Int32Array(list.length).fill(-1); let changed = 0;
    list.forEach((r, i) => {
      if (r.label < 0) return; const a = r.area / M2, w = r.perimeter > 0 ? (2 * r.area) / r.perimeter / UNIT : 99, wet = r.label >= W.Still; let road = 0, best = -1, bl = -1;
      for (const [l, d] of r.near) { if (isRoad(l)) road += d; if (l < W.Still || wet) if (d > bl && (l < W.Still || a < 40)) { bl = d; best = l; } } if (best < 0) return;
      const small = a < 2.5 || (w < 0.4 && a < 60) || (w < 0.75 && a < 14), pave = r.label === Mat.Sidewalk || r.label === Mat.Plaza, soft = r.label === Mat.Base || r.label === Mat.Wood || r.label === Mat.Grass;
      if (small || (isRoad(r.label) && r.label !== Mat.Asphalt && a < 12) || (wet && r.label !== W.Pool && a < 12)) { to[i] = best; changed++; return; }
      if (soft && road > r.perimeter * 0.86) { const l = w < 3.2 || a < 60 ? Mat.Sidewalk : a < 20000 ? Mat.Grass : -1; if (l >= 0 && l !== r.label) { to[i] = l; changed++; } return; }
      if (r.label === Mat.Base && a < 14) { to[i] = best; changed++; } void pave;
    });
    if (!changed) break; for (let f = 0; f < A.nF; f++) { const t = to[of[f]]; if (t >= 0) label[f] = t; }
  }
  return new Set();
}

function pack(A: Arrangement, D: ReturnType<typeof dissolve>, tile: number, rc: { x0: number; x1: number; z0: number; z1: number }, S: Scale, ctx: BlockContext, isl: Set<number>): GroundCell {
  void isl; const cx = (rc.x0 + rc.x1) / 2, cz = (rc.z0 + rc.z1) / 2, bx0 = Math.round((rc.x0 - S.ox) * UNIT), bx1 = Math.round((rc.x1 - S.ox) * UNIT), bz0 = Math.round((rc.z0 - S.oz) * UNIT), bz1 = Math.round((rc.z1 - S.oz) * UNIT);
  const X = (v: number) => (A.x[v] === bx0 ? rc.x0 : A.x[v] === bx1 ? rc.x1 : S.x(A.x[v])) - cx, Z = (v: number) => (A.z[v] === bz0 ? rc.z0 : A.z[v] === bz1 ? rc.z1 : S.z(A.z[v])) - cz;
  const v: number[] = [], index: number[] = [], range = new Uint32Array(Mat.Count + 1), ids = new Map<number, number>(), tri: number[] = [], by: (typeof D.shapes)[] = Array.from({ length: Mat.Count + 3 }, () => []);
  for (const s of D.shapes) if (s.tile === tile) by[s.label].push(s);
  for (let m = 0; m < Mat.Count; m++) { tri.length = 0; for (const s of by[m]) triangulate(A, s, tri); for (const k of tri) { let i = ids.get(k); if (i === undefined) { ids.set(k, (i = v.length / 2)); v.push(X(k), Z(k)); } index.push(i); } range[m + 1] = index.length; }
  // --- water ---
  const wv: number[] = [], wi: number[] = [], wk: number[] = [];
  for (const m of [W.Still, W.Flow, W.Pool]) for (const s of by[m]) {
    tri.length = 0; triangulate(A, s, tri); const id = new Map<number, number>(), base = wv.length / 3; let y = 0; if (m === W.Pool) { y = Infinity; for (const k of s.outer) y = Math.min(y, ctx.y(X(k) + cx, Z(k) + cz)); y -= 0.12; }
    for (const k of tri) { let i = id.get(k); if (i === undefined) { id.set(k, (i = base + id.size)); const x = X(k), z = Z(k); wv.push(x, m === W.Pool ? y : ctx.waterY(x + cx, z + cz), z); wk.push(m === W.Flow ? 1 : 0); } wi.push(i); }
  }
  // --- kerbs and shore ---
  const curb: number[] = [], shore: number[] = [], line = (o: number[], p: number[], rev: boolean) => { for (let i = 1; i < p.length; i++) { const a = rev ? p[p.length - i] : p[i - 1], b = rev ? p[p.length - i - 1] : p[i]; o.push(X(a), Z(a), X(b), Z(b)); } };
  const raised = (l: number) => l === Mat.Sidewalk || l === Mat.Plaza || l === Mat.Quay;
  for (const a of D.arcs) { if (a.tile !== tile || a.tileL !== tile) continue; const wr = a.right >= W.Still, wl = a.left >= W.Still; if (wr !== wl) { line(shore, a.v, wr); continue; } if (isRoad(a.left) && raised(a.right)) line(curb, a.v, false); else if (isRoad(a.right) && raised(a.left)) line(curb, a.v, true); }
  return { ground: { v: Float32Array.from(v), index: Uint32Array.from(index), range }, water: { v: Float32Array.from(wv), index: Uint32Array.from(wi), kind: Uint8Array.from(wk) }, curb: Float32Array.from(curb), shore: Float32Array.from(shore), marks: new Float32Array(0), markKind: new Uint8Array(0), crossings: new Float32Array(0) };
}
/** hands paint and crossings to the cells; lines are cut at cell borders */
function spread(P: Paint, cells: Map<number, GroundCell>, bx: number[], bz: number[], ctx: BlockContext) {
  const m: number[][] = [], k: number[][] = [], x: number[][] = []; for (let i = 0; i < CELLS * CELLS; i++) { m.push([]); k.push([]); x.push([]); }
  const find = (b: number[], v: number) => { if (v < b[0] || v >= b[CELLS]) return -1; let i = 0; while (v >= b[i + 1]) i++; return i; }, cx = (i: number) => (bx[i] + bx[i + 1]) / 2, cz = (i: number) => (bz[i] + bz[i + 1]) / 2;
  for (const l of P.marks) for (let q = 2; q < l.p.length; q += 2) {
    const ax = l.p[q - 2], az = l.p[q - 1], dx = l.p[q] - ax, dz = l.p[q + 1] - az, t = [0]; for (const b of bx) { const s = (b - ax) / dx; if (s > 1e-4 && s < 1 - 1e-4) t.push(s); } for (const b of bz) { const s = (b - az) / dz; if (s > 1e-4 && s < 1 - 1e-4) t.push(s); } t.push(1); if (t.length > 2) t.sort((a, b) => a - b);
    for (let i = 1; i < t.length; i++) { const h = (t[i - 1] + t[i]) / 2, a = find(bx, ax + dx * h), b = find(bz, az + dz * h); if (a < 0 || b < 0) continue; const c = b * CELLS + a; m[c].push(ax + dx * t[i - 1] - cx(a), az + dz * t[i - 1] - cz(b), ax + dx * t[i] - cx(a), az + dz * t[i] - cz(b)); k[c].push(l.kind); }
  }
  for (const c of P.crossings) { const a = find(bx, c.x), b = find(bz, c.z); if (a >= 0 && b >= 0) x[b * CELLS + a].push(c.x - cx(a), c.z - cz(b), c.heading, c.length, c.width, c.kind); }
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) { const g = cells.get(tileKey(CELL_Z, ctx.bx * CELLS + i, ctx.by * CELLS + j))!, c = j * CELLS + i; g.marks = Float32Array.from(m[c]); g.markKind = Uint8Array.from(k[c]); g.crossings = Float32Array.from(x[c]); }
}
void BLOCK_Z;
