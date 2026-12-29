/**
 * Shared contracts between the data pack, the world, the actors, the journey and the UI.
 * World space: metres, X = east, Y = up, Z = SOUTH (so north is -Z). Heading: radians,
 * 0 = facing north (-Z), positive clockwise seen from above (PI/2 = facing east, +X).
 *   forward(heading) = ( sin h, 0, -cos h )
 *   an Object3D whose model "front" is -Z gets rotation.y = -heading
 */

// ---------------------------------------------------------------------------------------
// City pack (written by tools/citypack, read by src/core/pack.ts)
// ---------------------------------------------------------------------------------------

export interface CityMeta {
  id: string;
  name: Record<Lang, string>;
  origin: { lon: number; lat: number; kx: number; ky: number }; // x=(lon-lon0)*kx, z=-(lat-lat0)*ky
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  tile: { size: number; nx: number; nz: number }; // tile index = iz*nx+ix, ix from minX, iz from minZ
  terrain: { step: number; nx: number; nz: number }; // nodes, row-major z then x, from (minX,minZ)
  backdrop: { step: number; nx: number; nz: number; minX: number; minZ: number };
  seaLevel: 0;
  builtAt: string;
  dataDate: { overture: string; osm: string };
  attribution: string[];
}

/** Coordinates inside `tiles.zpk` are Int16 in units of 2 cm relative to the TILE CENTRE. */
export const TILE_UNIT = 0.02;

export const enum BType { Generic, Residential, House, Commercial, Office, Hotel, Retail, Civic, Education, Religious, Mosque, Church, Medical, Industrial, Transport, Roof, Small, Entertainment, Military }
export const enum Roof { Flat, Hipped, Gabled, Pyramidal, Dome, Skillion, Mansard, Round, Onion }
/** per ring-edge flags (edge i goes from ring vertex i to i+1) */
export const enum Edge { Street = 1, Party = 2, Shop = 4, Main = 8 }
/** per building flags */
export const enum BFlag { Hidden = 1 /* replaced by a landmark/mosque model */, Part = 2, HeightKnown = 4, Historic = 8, HasShops = 16 }

export const enum Mat {
  Base, Asphalt, Sidewalk, Cobble, Plaza, Grass, Wood, Cemetery, Sand, TramBed, Ballast, Pitch, Quay, Playground, Dirt, Pond, Count,
}
export const enum Mark { Dashed, Solid, StopLine, BusBox, EdgeSolid }
export const enum Tree { Plane, Pine, Cypress, Linden, Palm, Judas, Shrub, Chestnut }
export const enum Prop {
  StreetLamp, HistoricLamp, Bench, Bin, Bollard, TrafficLight, PedestrianLight, Hydrant, Atm, Fountain, Kiosk, TicketMachine,
  Planter, CafeTable, Umbrella, Flag, Statue, Column, PhoneMast, FerryBuoy, SimitCart, ChestnutCart, IceCreamCart, InfoTotem, RoadSign, Recycling,
}

/**
 * tiles.zpk arrays. `xxxT` = Uint32 (nTiles+1) prefix offsets into the table named xxx.
 *  buildings  bT; bRing(Uint32 nB+1 -> ring table) ; ringV(Uint32 nR+1 -> vertex table); bv(Int16 x,z)*nV; bEdge(Uint8 per vertex)
 *             bGroundMin,bGroundMax(Int16 dm, terrain under the footprint), bHeight(Uint16 dm above bGroundMin), bMinH(Uint16 dm),
 *             bRoofH(Uint8 dm*2), bType,bRoof,bFlags,bFloors(Uint8), bAxis(Int16 centi-degree heading of the long OBB axis),
 *             bColor(Uint8*3, 0,0,0 = pick procedurally), bSeed(Uint16)
 *             first ring = outer (clockwise seen from above, i.e. outward normal is on the LEFT of the edge direction), rest = holes
 *  ground     gT (Uint32 (nTiles*Mat.Count+1): index ranges, tile major) ; gi(Uint32 index into gv, triangles, up-facing) ; gv(Int16 x,z)
 *             the tile square is fully PARTITIONED (no overlaps, sea excluded) by Mat
 *  curb       cT ; cv(Int16 x0,z0,x1,z1) edge between a raised (sidewalk) polygon and a road; road is on the LEFT of the direction
 *  shore      sT ; sv(Int16 x0,z0,x1,z1) land/sea edge; sea is on the LEFT of the direction
 *  marks      mT ; mv(Int16 x0,z0,x1,z1) ; mk(Uint8 Mark)
 *  crossings  xT ; xv(Int16 x,z) centre; xa(Int16 centideg heading of WALKING direction) ; xs(Uint8 length*4, width*4 metres/4), xk(Uint8 0 zebra 1 signal)
 *  trees      tT ; tv(Int16 x,z) ; ty(Int16 dm ground) ; tk(Uint8 Tree) ; ts(Uint8 height*8 m) ; tr(Uint8 rotation/255*2PI)
 *  props      pT ; pv(Int16 x,z) ; py(Int16 dm) ; pa(Int16 centideg heading the prop FACES) ; pk(Uint8 Prop)
 *
 * terrain.zpk : h(Int16, dm). Triangulation of a cell: diagonal from (ix,iz) to (ix+1,iz+1). Defined over the sea too (extended land).
 * backdrop.zpk: h(Int16, m; <=0 is sea), 100 m grid far beyond the bounds.
 * lines.zpk (bridges, rails, roads) - generic polylines: see PolyTable
 */
export interface PolyTable { v: Uint32Array /* n+1 */; p: Float32Array /* xyz */ }

export type BridgeKind = 'road' | 'foot' | 'rail' | 'tram' | 'metro' | 'suspension' | 'galata';
export interface BridgeDef { id: string; name?: string; kind: BridgeKind; width: number; thickness: number; pts: number[]; /* xyz.. deck surface centreline */ clearance: number; landmark?: boolean }
export interface RailDef { kind: 'tram' | 'nostalgic' | 'rail' | 'metro'; pts: number[]; bridge: boolean }

// --- walking network --------------------------------------------------------------------
export const enum Walk { Sidewalk, Zebra, Signal, Unmarked, Pedestrian, Footway, Steps, Path, Link, Shared, Underpass, Bridge }
/** walk.zpk: nx(Float32 xyz per node); ea,eb(Uint32); ek(Uint8 Walk); el(Float32 metres); eg(Uint32 nE+1 -> vertex); ev(Float32 xyz a->b incl. ends); en(Uint16 index in names, 0 = none) ; meta.names:string[] */
/** roads.zpk (ambient traffic): rn(Float32 xyz nodes) ; ra,rb(Uint32) ; rk(Uint8 class 0 trunk 1 primary 2 secondary 3 tertiary 4 residential 5 service) ; ro(Uint8 1=oneway a->b) ; rw(Uint8 width*10) ; rl(Uint8 lanes total) ; rs(Uint8 km/h) ; rg(Uint32 nE+1) ; rv(Float32 xyz) */

// --- transit ----------------------------------------------------------------------------
export type Mode = 'bus' | 'tram' | 'nostalgic' | 'metro' | 'rail' | 'funicular' | 'tunel' | 'ferry';

export interface TransitStop {
  id: string; name: string; mode: Mode; code?: string;
  x: number; y: number; z: number;     // where passengers stand (sidewalk / platform / pier). Underground: y of the platform
  heading: number;                     // direction a waiting passenger faces (towards the lane/track)
  shelter: boolean; bench: boolean; lit: boolean;
  underground: boolean;
  /** street level access. For surface stops one entry equal to the stop itself. node = walk graph node */
  access: { x: number; y: number; z: number; node: number; name?: string }[];
  lines: string[];                     // line ids calling here
}
export interface TransitPattern {
  id: string; headsign: string; stops: number[]; /* index in stops[] */
  dist: number[];                      // metre along shape for each stop
  shape: number[];                     // xyz... vehicle reference path (centre of the lane it uses, rail centreline, ferry track)
  under: number[];                     // [from,to, from,to...] metre ranges that are underground
  run: number[];                       // seconds from departure of the first stop to arrival at each stop
}
export interface TransitLine {
  id: string; ref: string; name: string; mode: Mode; color: string; textColor: string;
  headway: number;                     // seconds, typical daytime
  headwayKnown: boolean; hours?: [number, number]; operator?: string;
  patterns: TransitPattern[];
}
export interface TransitData { stops: TransitStop[]; lines: TransitLine[] }

// --- places -----------------------------------------------------------------------------
export type Lang = 'tr' | 'en';
export type PlaceCat = 'mosque' | 'palace' | 'museum' | 'tower' | 'bazaar' | 'square' | 'church' | 'viewpoint' | 'park' | 'street' | 'pier' | 'station' | 'neighbourhood' | 'monument' | 'hotelarea';
export interface Place {
  id: string; cat: PlaceCat; name: Record<Lang, string>; blurb: Record<Lang, string>; tip?: Record<Lang, string>;
  x: number; y: number; z: number;     // visitor entrance, street level
  node: number;                        // walk graph node of the entrance
  look: { x: number; y: number; z: number; dist: number; heading: number }; // what to look at, and a good camera for the card / arrival shot
  rank: number; start?: boolean;       // rank 1 = must see; start = good starting point (hotel areas, stations, piers)
  landmark?: string; wikidata?: string; minutes?: number;
}
export interface LandmarkDef { id: string; model: string; x: number; y: number; z: number; heading: number; sx: number; sz: number; h: number; name: string }
export interface MosqueDef { x: number; y: number; z: number; heading: number; sx: number; sz: number; h: number; minarets: { x: number; z: number; h: number }[]; seed: number; name?: string }

// ---------------------------------------------------------------------------------------
// Vehicles. Single source of truth for dimensions, doors and seats. Local space: origin on the
// ground under the vehicle CENTRE, front = -Z, right = +X, Y up.
// ---------------------------------------------------------------------------------------
export type VehicleKind = 'bus' | 'tram' | 'nostalgic' | 'metro' | 'funicular' | 'tunel' | 'ferry';
export interface VehicleSpec {
  length: number; width: number; height: number; floor: number; // floor height over the ground / water
  /** articulated sections, front to back, each [zFront, zBack] in local metres when straight */
  sections: [number, number][];
  /** doors on the right (+X) side (also mirrored on the left when bothSides). z of centre, clear width */
  doors: { z: number; w: number; board: boolean; alight: boolean }[];
  bothSides: boolean;
  reader: [number, number, number] | null;   // card reader position (null = card is tapped at a gate before boarding)
  ride: { pos: [number, number, number]; heading: number; sit: boolean }; // where the traveller spends the ride (floor position, local heading)
  fpsEye: [number, number, number];           // first person eye during the ride, local
  maxSpeed: number; accel: number;            // m/s, m/s2
  cap: number;
}
export const VEHICLES: Record<VehicleKind, VehicleSpec> = {
  bus:       { length: 12.0, width: 2.55, height: 3.1, floor: 0.34, sections: [[-6, 6]], doors: [{ z: -4.75, w: 1.2, board: true, alight: false }, { z: 0.25, w: 1.25, board: false, alight: true }, { z: 4.0, w: 1.2, board: false, alight: true }], bothSides: false, reader: [0.62, 1.15, -4.35], ride: { pos: [0.85, 0.34, 1.75], heading: 0, sit: true }, fpsEye: [0.8, 1.62, 1.6], maxSpeed: 12.5, accel: 0.95, cap: 28 },
  tram:      { length: 30.0, width: 2.65, height: 3.4, floor: 0.35, sections: [[-15, -9.6], [-9.6, -3.2], [-3.2, 3.2], [3.2, 9.6], [9.6, 15]], doors: [{ z: -11.6, w: 1.3, board: true, alight: true }, { z: -6.4, w: 1.4, board: true, alight: true }, { z: 0, w: 1.4, board: true, alight: true }, { z: 6.4, w: 1.4, board: true, alight: true }, { z: 11.6, w: 1.3, board: true, alight: true }], bothSides: true, reader: null, ride: { pos: [0.85, 0.35, -1.9], heading: Math.PI / 2, sit: false }, fpsEye: [0.75, 1.95, -1.9], maxSpeed: 13, accel: 0.9, cap: 60 },
  nostalgic: { length: 8.4, width: 2.1, height: 3.2, floor: 0.62, sections: [[-4.2, 4.2]], doors: [{ z: -3.45, w: 0.9, board: true, alight: true }, { z: 3.45, w: 0.9, board: true, alight: true }], bothSides: true, reader: [0.35, 1.5, -2.9], ride: { pos: [0.55, 0.62, 0.4], heading: 0, sit: true }, fpsEye: [0.5, 1.85, 0.3], maxSpeed: 4.5, accel: 0.5, cap: 16 },
  metro:     { length: 86.0, width: 3.0, height: 3.6, floor: 1.05, sections: [[-43, -21.7], [-21.5, -0.1], [0.1, 21.5], [21.7, 43]], doors: [-37.5, -32, -26.8, -16, -10.7, -5.4, 5.4, 10.7, 16, 26.8, 32, 37.5].map((z) => ({ z, w: 1.4, board: true, alight: true })), bothSides: true, reader: null, ride: { pos: [0.95, 1.05, -8], heading: Math.PI / 2, sit: false }, fpsEye: [0.8, 2.65, -8], maxSpeed: 20, accel: 1.0, cap: 80 },
  funicular: { length: 32.0, width: 2.9, height: 3.5, floor: 1.0, sections: [[-16, 0], [0, 16]], doors: [-12, -4.2, 4.2, 12].map((z) => ({ z, w: 1.5, board: true, alight: true })), bothSides: true, reader: null, ride: { pos: [0.8, 1.0, -8], heading: 0, sit: false }, fpsEye: [0.4, 2.6, -14.4], maxSpeed: 9, accel: 0.8, cap: 40 },
  tunel:     { length: 16.0, width: 2.7, height: 3.4, floor: 0.95, sections: [[-8, 8]], doors: [-5, 0, 5].map((z) => ({ z, w: 1.4, board: true, alight: true })), bothSides: true, reader: null, ride: { pos: [0.7, 0.95, -2.4], heading: 0, sit: false }, fpsEye: [0.3, 2.55, -6.6], maxSpeed: 6.5, accel: 0.6, cap: 24 },
  ferry:     { length: 58.0, width: 11.5, height: 12.5, floor: 1.6, sections: [[-29, 29]], doors: [{ z: -2, w: 3.2, board: true, alight: true }], bothSides: true, reader: null, ride: { pos: [4.35, 4.7, 9], heading: Math.PI / 2, sit: true }, fpsEye: [4.3, 5.95, 9], maxSpeed: 6.6, accel: 0.12, cap: 70 },
};
export const MODE_VEHICLE: Record<Mode, VehicleKind> = { bus: 'bus', tram: 'tram', nostalgic: 'nostalgic', metro: 'metro', rail: 'metro', funicular: 'funicular', tunel: 'tunel', ferry: 'ferry' };

// ---------------------------------------------------------------------------------------
// Journey
// ---------------------------------------------------------------------------------------
export type Anim = 'idle' | 'walk' | 'stairsUp' | 'stairsDown' | 'sit' | 'stand' /* holding a handrail in a vehicle */ | 'tap' /* card on reader/gate */ | 'phone' /* checks the phone */ | 'wave' | 'photo' | 'lookUp' | 'press' /* stop button */;

export type Phase =
  | 'walk' | 'crossing' | 'stairs'
  | 'gate'      // tapping the card at a turnstile (tram, metro, ferry...)
  | 'descend' | 'ascend'  // between street and underground platform
  | 'wait'      // at the stop; the vehicle shows up during the last seconds
  | 'board' | 'ride' | 'dwell' /* intermediate stop */ | 'alight'
  | 'arrive';   // final look at the sight

/** Everything the renderer needs to draw one instant of the trip. Produced by Timeline.sample(t): pure, seekable. */
export interface JourneyFrame {
  t: number;                           // journey seconds since start (real-world time scale)
  leg: number; phase: Phase; phaseT: number; // 0..1
  avatar: { x: number; y: number; z: number; heading: number; anim: Anim; speed: number; visible: boolean; inVehicle: boolean };
  vehicle: VehicleFrame | null;
  underground: boolean;
  /** remaining metres in the leg (walk) or stops left (ride) */
  remain: number;
  nextStop?: number;                   // TransitStop index while riding/waiting
}
export interface VehicleFrame {
  kind: VehicleKind; line: string; pattern: string;
  path: number;                        // index into Journey.paths (Polyline3) the vehicle runs on
  s: number;                           // metre of the vehicle CENTRE along that path
  speed: number; doors: number;        // doors 0 closed .. 1 open
  side: 1 | -1;                        // +1 doors open on the right, -1 on the left
  braking: boolean; headsign: string;
}

export type LegKind = 'walk' | 'ride';
export interface Leg {
  kind: LegKind;
  from: { name: string; stop?: number; place?: string }; to: { name: string; stop?: number; place?: string };
  duration: number; distance: number;  // seconds, metres
  t0: number;                          // journey time at which the leg starts
  // walk
  path?: number[];                     // xyz...
  steps?: WalkStep[];
  // ride
  line?: string; pattern?: string; mode?: Mode; fromIdx?: number; toIdx?: number; // stop positions inside the pattern
  wait?: number; stopsBetween?: number;
}
export type Turn = 'start' | 'straight' | 'left' | 'right' | 'slightLeft' | 'slightRight' | 'cross' | 'stairsUp' | 'stairsDown' | 'bridge' | 'underpass' | 'arrive';
export interface WalkStep { at: number /* metre in the leg */; turn: Turn; street?: string; length: number; x: number; y: number; z: number }

export type RouteTag = 'fastest' | 'lessWalking' | 'fewestTransfers' | 'scenic' | 'walkOnly' | 'rail' | 'bus' | 'ferry';
export interface RouteOption {
  id: string; legs: Leg[]; duration: number; walk: number; transfers: number; climb: number; tags: RouteTag[];
  modes: Mode[];
}

export type CameraMode = 'tps' | 'fps' | 'bird' | 'cinema' | 'free';
export type Quality = 'low' | 'medium' | 'high' | 'ultra';
