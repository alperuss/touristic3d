/**
 * Shared contracts between the data pack, the world, the actors, the journey and the UI.
 * World space: metres, X = east, Y = up, Z = SOUTH (so north is -Z). Heading: radians,
 * 0 = facing north (-Z), positive clockwise seen from above (PI/2 = facing east, +X).
 *   forward(heading) = ( sin h, 0, -cos h )
 *   an Object3D whose model "front" is -Z gets rotation.y = -heading
 */

// ---------------------------------------------------------------------------------------
// Where on Earth. The app works anywhere: an Area is a local flat frame around the trip.
// ---------------------------------------------------------------------------------------

/** x = (lon-lon0)*kx, z = -(lat-lat0)*ky, y = elevation - y0 (y0 = 0 near coasts, so the sea is at y = 0). */
export interface AreaDef { lon0: number; lat0: number; kx: number; ky: number; y0: number; country: string /* ISO 3166-1 alpha-2, '' unknown */; name: string }

/**
 * Two tile levels, both standard Web Mercator x/y (y grows south):
 *  BLOCK = z14 tile (1.2-2.4 km): unit of download and of geometry processing, runs in a worker
 *  CELL  = z16 tile (300-610 m): unit of rendering and culling; 16 cells per block
 * key = y * 2^z + x. In the local frame both are axis-aligned rectangles.
 */
export const BLOCK_Z = 14, CELL_Z = 16, CELLS = 4 /* per block side */, GRID = 24 /* terrain cells per CELL side */;

export const enum BType { Generic, Residential, House, Commercial, Office, Hotel, Retail, Civic, Education, Religious, Mosque, Church, Temple, Medical, Industrial, Transport, Roof /* canopy without walls */, Small, Entertainment, Military, Castle, Tower }
export const enum Roof { Flat, Hipped, Gabled, Pyramidal, Dome, Skillion, Mansard, Round, Onion, Cone }
/** per ring-edge flags (edge i goes from ring vertex i to i+1) */
export const enum Edge { Street = 1, Party = 2 /* touches a neighbour: blind wall */, Shop = 4, Main = 8 }
export const enum BFlag { Hidden = 1 /* a landmark model stands here, or the outline is described by parts */, Part = 2, HeightKnown = 4, Historic = 8, HasShops = 16, Monument = 32 /* famous or worth fine detail */, ColorKnown = 64, Plain = 128 /* unusual shape (glass pyramid, stadium, tank): a calm mass without windows */ }

export const enum Mat { Base, Asphalt, Sidewalk, Cobble, Plaza, Grass, Wood, Cemetery, Sand, TramBed, Ballast, Pitch, Quay, Playground, Dirt, Rock, Farmland, Snow, Count }
export const enum Mark { Dashed, Solid, DoubleSolid, StopLine, BusBox, EdgeSolid }
export const enum Tree { Broad, Plane, Pine, Cypress, Linden, Palm, Blossom, Shrub, Conifer, Birch, Acacia, Olive }
export const enum Prop {
  StreetLamp, HistoricLamp, Bench, Bin, Bollard, TrafficLight, PedestrianLight, Hydrant, Atm, Fountain, Kiosk, TicketMachine,
  Planter, CafeTable, Umbrella, Flag, Statue, Column, PhoneMast, Buoy, FoodCart, InfoTotem, RoadSign, Recycling, PostBox, BikeRack, PowerPole,
}

/** Everything drawn in one cell. All coordinates Float32 metres RELATIVE TO THE CELL CENTRE (cx, cz); heights are absolute local y. */
export interface CellData {
  key: number; cx: number; cz: number; w: number; d: number;      // size in x and z
  /** first look at a new city: land, water, parks and houses only. No streets, trees, props or networks yet; the complete cell takes its place a moment later (world.ts builds every layer again and swaps it) */ early?: boolean;
  /** (GRID+1)^2 heights, row-major z (north to south) then x (west to east). Cell diagonal (ix,iz)->(ix+1,iz+1). Under water it holds the land height extended from the shore. */
  height: Float32Array;
  buildings: {
    n: number; ring: Uint32Array /* n+1 -> ringV */; ringV: Uint32Array /* -> v */; v: Float32Array /* x,z.. */; edge: Uint8Array /* per vertex */;
    groundMin: Float32Array; groundMax: Float32Array; height: Float32Array /* top above groundMin, roof included */; minHeight: Float32Array; roofHeight: Float32Array;
    type: Uint8Array; roof: Uint8Array; flags: Uint8Array; floors: Uint8Array; axis: Float32Array /* heading of the long side */; color: Uint8Array /* rgb facade */; roofColor: Uint8Array; seed: Uint16Array;
    id: string[] /* Overture id, for picking */;
  }; // first ring outer, clockwise seen from above (outward normal on the LEFT of the edge direction (dx,dz) = (dz,-dx)), then holes (counter-clockwise)
  /** full partition of the land part of the cell by material: triangles, up-facing; range[m]..range[m+1] indexes `index` */
  ground: { v: Float32Array; index: Uint32Array; range: Uint32Array /* Mat.Count+1 */ };
  /** water surface triangles with their own y (sea = 0) ; kind per vertex 0 sea/lake 1 river/canal */
  water: { v: Float32Array /* x,y,z */; index: Uint32Array; kind: Uint8Array };
  curb: Float32Array;       // x0,z0,x1,z1 between raised pavement and road, road on the LEFT
  shore: Float32Array;      // x0,z0,x1,z1 land/water edge, water on the LEFT
  marks: Float32Array; markKind: Uint8Array;                       // x0,z0,x1,z1 ; Mark
  crossings: Float32Array;  // x,z,heading(walking dir),length,width,kind(0 zebra,1 signal) *6
  trees: Float32Array;      // x,y,z,height,kind(Tree),rotation *6
  props: Float32Array;      // x,y,z,heading(faces),kind(Prop),variant 0..1 *6
}

export type BridgeKind = 'road' | 'foot' | 'rail';
export interface BridgeDef { id: string; name?: string; kind: BridgeKind; width: number; thickness: number; pts: number[] /* xyz.. deck surface centreline */; overWater: boolean; span: number /* longest free span, m */; sidewalk: number; form?: 'beam' | 'arch' | 'truss' | 'suspension' | 'stayed' /* structure, where the map knows it */; main?: [number, number] /* main span in metres along pts, may reach beyond both ends when the bridge goes on in the next block */; tower?: { top: number /* y */; stone: boolean } /* mapped pylons */; paint?: number /* colour of the steel */ }
export interface RailDef { kind: 'tram' | 'rail' | 'subway' | 'funicular' | 'monorail'; pts: number[]; bridge: boolean }
/** Worship buildings and towers that get a generated model instead of a box (mosque dome, church steeple, pagoda...). */
export interface ShrineDef { kind: 'mosque' | 'church' | 'cathedral' | 'orthodox' | 'temple' | 'pagoda' | 'hindu' | 'synagogue' | 'maya' /* ruins of Mesoamerica */; x: number; y: number; z: number; heading: number; sx: number; sz: number; h: number; towers: { x: number; z: number; h: number }[]; seed: number; name?: string; id: string }

// --- networks: one NetBlock per BLOCK, merged by src/geo/nets.ts into one growing graph ---
export const enum Walk { Sidewalk, Zebra, Signal, Unmarked, Pedestrian, Footway, Steps, Path, Link, Shared, Underpass, Bridge }
export const enum RoadClass { Motorway, Trunk, Primary, Secondary, Tertiary, Residential, Service }
export const enum RailClass { Tram, LightRail, Subway, Rail, Funicular, Monorail, Ferry }
/** Graph arrays: node xyz (world metres), edges with polyline geometry a->b including both ends. */
export interface NetPart {
  node: Float32Array; a: Uint32Array; b: Uint32Array; kind: Uint8Array; len: Float32Array; geo: Uint32Array /* nE+1 -> vertex */; v: Float32Array /* xyz */;
  name: Uint16Array /* index into names, 0 none */; names: string[];
  /** nodes lying on the block border, to be welded with the neighbour block */
  border: Uint32Array;
}
export interface DriveNet extends NetPart { oneway: Uint8Array /* 1 = a->b only (already oriented) */; half: Float32Array /* half carriageway width */; lanes: Uint8Array; speed: Uint8Array /* km/h */; bus: Uint8Array /* buses allowed even if cars are not */; under?: Uint8Array /* 1 = in a tunnel: nobody gets in or out of a taxi there */ }
export interface RailNet extends NetPart { under: Uint8Array }
export interface NetBlock { key: number; walk: NetPart; drive: DriveNet; rail: RailNet; lifts?: Lift[]; /** street names in other scripts -> in Latin letters */ latin?: [string, string][]; /** what a map writes along the streets */ streets?: StreetLines }
/** Named streets of a block as long lines: line i is called names[name[i]] and runs through the points at[i] .. at[i+1] of v (x,z pairs, no more than 50 m apart). rank: 0 motorway .. 7 footpath, see geo/named.ts */
/** a part of town as people call it; w: how well known */
export interface Quarter { name: string; latin?: string; x: number; z: number; w: number }
export interface StreetLines { names: string[]; name: Uint16Array; rank: Uint8Array; at: Uint32Array; v: Float32Array }
/** a cable car as far as the map tile shows it: x,z pairs */
export interface Lift { name: string; pts: number[] }

export interface BlockData { key: number; cells: CellData[]; nets: NetBlock; bridges: BridgeDef[]; rails: RailDef[]; shrines: ShrineDef[] }

// --- transit (static world dataset public/world/transit, built by tools/worlddata) --------
export type Mode = 'bus' | 'trolleybus' | 'tram' | 'metro' | 'rail' | 'funicular' | 'monorail' | 'ferry' | 'taxi';

/** A way in from the street. `climb`: stairs and footbridge from here to a raised platform; `gate` is the vertex of `pts` (xyz..) where the ticket gate stands. */
export interface StopAccess { x: number; y: number; z: number; node: number; climb?: { pts: number[]; gate: number };
  /** underground: heading in which the street stairs go down, whether there is room for them, and how far to the right (negative: left) people pass them. Fixed when a trip is planned, so that they are built where the traveller walks */
  stairs?: { heading: number; room: boolean; pass: number } }
/** A stop as one line uses it. A big station is one stop although its lines may run on a viaduct and in a tunnel. */
export interface StopPose { x: number; y: number; z: number; heading: number; underground: boolean; access: StopAccess[] }
export interface TransitStop {
  id: string; name: string; names?: Partial<Record<Lang, string>>; mode: Mode;
  x: number; y: number; z: number;     // where passengers stand (pavement / platform / pier). Underground: y of the platform. y and exact x,z are refined when the block loads
  heading: number;                     // direction a waiting passenger faces (towards the lane/track); NaN until refined
  shelter: boolean; bench: boolean; underground: boolean;
  access: StopAccess[];                // street level access points on the walk graph (filled when the block loads)
  lines: string[];
}
export interface TransitPattern {
  id: string; headsign: string; stops: number[]; /* index in stops[] */
  shape: number[] | null;              // xyz.. vehicle reference path (lane / track / ferry track centre). null until built by ShapeBuilder
  dist: number[];                      // metre along shape for each stop (estimated from straight lines while shape is null)
  under: number[];                     // [from,to, ...] metre ranges underground
  run: number[];                       // seconds from the first stop to arrival at each stop
  circular: boolean;
  poses?: (StopPose | undefined)[];    // exact place of stops[i] for this line, known once its shape is built
}
export interface TransitLine {
  id: string; ref: string; name: string; mode: Mode; color: string; textColor: string;
  headway: number; headwayKnown: boolean; operator?: string; network?: string; patterns: TransitPattern[];
  nameEn?: string;                     // only where `name` is not in Latin letters
}
export interface TransitData { stops: TransitStop[]; lines: TransitLine[] }

// --- places (static world dataset public/world/places) -------------------------------------
export type Lang = 'tr' | 'en' | 'de' | 'fr' | 'es' | 'it' | 'ru' | 'ar' | 'ja' | 'zh';
export type PlaceCat = 'mosque' | 'church' | 'temple' | 'palace' | 'castle' | 'museum' | 'tower' | 'monument' | 'market' | 'square' | 'bridge' | 'park' | 'viewpoint' | 'beach' | 'street' | 'stadium' | 'theatre' | 'zoo' | 'ruins' | 'station' | 'airport' | 'pier' | 'hotel' | 'building' | 'nature' | 'other';
export interface Place {
  id: string; cat: PlaceCat; name: string; names?: Partial<Record<Lang, string>>;
  lon: number; lat: number; x: number; z: number; // local frame, filled when an Area is active
  fame: number;                        // 0..100, from the number of languages the thing is named in
  wikidata?: string; country?: string; height?: number; size?: number; // metres
}
export interface City { name: string; names?: Partial<Record<Lang, string>>; country: string; region?: string; lon: number; lat: number; pop: number; /** no town: an island, region or ancient site that is a place of its own, or a famous sight in the town `region` */ sort?: 'area' | PlaceCat }

// ---------------------------------------------------------------------------------------
// Vehicles. Single source of truth for dimensions, doors and seats. Local space: origin on the
// ground under the vehicle CENTRE, front = -Z, right = +X, Y up.
// ---------------------------------------------------------------------------------------
export type VehicleKind = 'bus' | 'tram' | 'metro' | 'train' | 'funicular' | 'ferry' | 'taxi';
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
  tram:      { length: 30.0, width: 2.65, height: 3.4, floor: 0.35, sections: [[-15, -9.6], [-9.6, -3.2], [-3.2, 3.2], [3.2, 9.6], [9.6, 15]], doors: [{ z: -11.6, w: 1.3, board: true, alight: true }, { z: -6.4, w: 1.4, board: true, alight: true }, { z: 0, w: 1.4, board: true, alight: true }, { z: 6.4, w: 1.4, board: true, alight: true }, { z: 11.6, w: 1.3, board: true, alight: true }], bothSides: true, reader: null, ride: { pos: [0.85, 0.35, -1.9], heading: Math.PI / 2, sit: false }, fpsEye: [0.1, 1.95, -1.3], maxSpeed: 13, accel: 0.9, cap: 60 },
  train:     { length: 104.0, width: 2.9, height: 3.9, floor: 1.1, sections: [[-52, -26.2], [-25.8, -0.2], [0.2, 25.8], [26.2, 52]], doors: [-46, -39, -32, -20, -13, -6, 6, 13, 20, 32, 39, 46].map((z) => ({ z, w: 1.4, board: true, alight: true })), bothSides: true, reader: null, ride: { pos: [1.0, 1.1, -16.4], heading: 0, sit: true }, fpsEye: [0.95, 2.35, -16.6], maxSpeed: 30, accel: 0.7, cap: 90 },
  metro:     { length: 86.0, width: 3.0, height: 3.6, floor: 1.05, sections: [[-43, -21.7], [-21.5, -0.1], [0.1, 21.5], [21.7, 43]], doors: [-37.5, -32, -26.8, -16, -10.7, -5.4, 5.4, 10.7, 16, 26.8, 32, 37.5].map((z) => ({ z, w: 1.4, board: true, alight: true })), bothSides: true, reader: null, ride: { pos: [0.95, 1.05, -8], heading: Math.PI / 2, sit: false }, fpsEye: [0.1, 2.65, -7.4], maxSpeed: 20, accel: 1.0, cap: 80 },
  funicular: { length: 32.0, width: 2.9, height: 3.5, floor: 1.0, sections: [[-16, 0], [0, 16]], doors: [-12, -4.2, 4.2, 12].map((z) => ({ z, w: 1.5, board: true, alight: true })), bothSides: true, reader: null, ride: { pos: [0.8, 1.0, -8], heading: 0, sit: false }, fpsEye: [0.4, 2.6, -14.4], maxSpeed: 9, accel: 0.8, cap: 40 },
  taxi:      { length: 4.6, width: 1.85, height: 1.5, floor: 0.32, sections: [[-2.3, 2.3]], doors: [{ z: 0.75, w: 0.95, board: true, alight: true }], bothSides: false, reader: null, ride: { pos: [0.42, 0.14, 0.95], heading: 0, sit: true }, fpsEye: [0.42, 1.18, 0.6], maxSpeed: 15, accel: 1.4, cap: 0 },
  ferry:     { length: 58.0, width: 11.5, height: 12.5, floor: 1.6, sections: [[-29, 29]], doors: [{ z: -2, w: 3.2, board: true, alight: true }], bothSides: true, reader: null, ride: { pos: [4.35, 4.7, 9], heading: Math.PI / 2, sit: true }, fpsEye: [4.3, 5.95, 9], maxSpeed: 6.6, accel: 0.12, cap: 70 },
};
export const MODE_VEHICLE: Record<Mode, VehicleKind> = { bus: 'bus', trolleybus: 'bus', tram: 'tram', metro: 'metro', monorail: 'metro', rail: 'train', funicular: 'funicular', ferry: 'ferry', taxi: 'taxi' };
/** In left-driving countries bus and taxi are mirrored: doors and ride position flip to -X, the driver sits on the right. */
export const mirrored = (k: VehicleKind, driveLeft: boolean) => driveLeft && (k === 'bus' || k === 'taxi');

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
  avatar: { x: number; y: number; z: number; heading: number; anim: Anim; speed: number; visible: boolean; inVehicle: boolean; local?: [number, number, number]; localHeading?: number /* vehicle space, when inVehicle */ };
  vehicle: VehicleFrame | null;
  underground: boolean;
  /** remaining metres in the leg (walk) or stops left (ride) */
  remain: number;
  nextStop?: number;                   // TransitStop index while riding/waiting
  legS?: number;                       // metres walked in the current walking leg
  station?: number;                    // index into Journey.stations: the traveller is inside this underground station
  fade?: number;                       // 0..1 black, used for the cut between street and underground
}
/** Placement of an underground station hall: origin on the platform edge at floor level, local -Z faces the track. */
export interface StationPose { stop: number; line: string; x: number; y: number; z: number; heading: number; leg: number; path: number /* Journey.paths index */; s: number /* metre of the platform centre on that path */ }
/** Way through a station hall in its local space (metres). */
export interface StationAnchors { streetArrival: Vec3; gate: Vec3; gateOut: Vec3; stairsTop: Vec3; stairsBottom: Vec3; wait: Vec3 }
export type Vec3 = [number, number, number];
export interface VehicleFrame {
  kind: VehicleKind; line: string; pattern: string;
  path: number;                        // index into Journey.paths (Polyline3) the vehicle runs on
  s: number;                           // metre of the vehicle CENTRE along that path
  speed: number; doors: number;        // doors 0 closed .. 1 open
  side: 1 | -1;                        // +1 doors open on the right, -1 on the left
  mirror: boolean;                     // left-hand traffic variant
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
  kinds?: number[];                    // Walk kind of each path segment
  steps?: WalkStep[];
  // ride
  line?: string; pattern?: string; mode?: Mode; fromIdx?: number; toIdx?: number; // stop positions inside the pattern
  wait?: number; stopsBetween?: number;
}
export type Turn = 'start' | 'straight' | 'left' | 'right' | 'slightLeft' | 'slightRight' | 'cross' | 'stairsUp' | 'stairsDown' | 'bridge' | 'underpass' | 'arrive';
export interface WalkStep { at: number /* metre in the leg */; turn: Turn; street?: string; /** the street that goes on behind a crossing or stairs */ onto?: string; length: number; x: number; y: number; z: number }

export type RouteTag = 'fastest' | 'fastestPublic' /* the quickest one is a taxi or a walk */ | 'lessWalking' | 'fewestTransfers' | 'scenic' | 'walkOnly' | 'rail' | 'bus' | 'ferry' | 'taxi';
export interface RouteOption {
  id: string; legs: Leg[]; duration: number; walk: number; transfers: number; climb: number; tags: RouteTag[];
  modes: Mode[];
  gap?: number;                        // metres between the end of the last leg and the destination where no street goes any further (a summit, the middle of a lake)
  lift?: string;                       // the gap is a ride in this cable car (its name, may be empty): the trip ends at its valley station
  rough?: boolean;                     // found with estimated walks: the exact ones follow in a moment
}

export type CameraMode = 'tps' | 'fps' | 'bird' | 'cinema' | 'free';
export type Quality = 'low' | 'medium' | 'high' | 'ultra';
