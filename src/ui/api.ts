/**
 * Contract between the interface (src/ui) and the application (src/app.ts). The UI never touches three.js,
 * the app never touches the DOM above the canvas.
 *
 * Life cycle
 *   const ui = createUi({ root, actions, hour, dataDate });       // shows the landing poster
 *   user picks a city     -> actions.goTo(city); the app reports ui.loading(f, stage) and ends with ui.area(info)
 *   user picks two ends   -> actions.search(from, to), the UI lists the options and calls actions.preview(route): the film from above
 *                            plays at once and the app calls ui.tour(state) every frame
 *   "look closer"         -> actions.start(route, leg); from then on the app calls ui.playback(p) every frame
 *   "from above", or over -> actions.exit(): the film goes on at the same part of the way
 * The UI switches its own screens at once when it calls an action. `UiHandle.setMode` is only for changes that start
 * in the app (deep links, demo mode) and does nothing when that screen is already open.
 */
import type { CameraMode, City, JourneyFrame, Lang, Mode, Place, Quality, RouteOption, TransitData } from '../contracts';
import type { Tour, TourFrame } from '../tour/tour';
import type { TextKey } from './i18n';

export interface LonLat { lon: number; lat: number; name?: string }

/** One end of a trip. Coordinates are metres in the frame of the current area. */
export type Endpoint =
  | { kind: 'place'; place: Place }
  | { kind: 'stop'; stop: number; name: string; mode?: Mode; /** TransitLine ids, shown as badges */ lines?: string[] }
  | { kind: 'point'; x: number; z: number; label?: string; /** where it came from: decides icon and wording */ from?: 'street' | 'map' | 'gps' };

export type AppMode = 'landing' | 'explore' | 'routes' /* options listed, route drawn on the map */ | 'journey';

/**
 * Steps while a part of the world is built, in this order. `fraction` in loading() counts over all of them, 0..1; the stations of
 * the progress line stand at data 0, world 0.35, transit 0.75, finish 0.88, ready 1.
 */
export type LoadStage = 'data' /* tiles download */ | 'world' /* workers build streets and houses */ | 'transit' /* lines, stops, walk graph */ | 'finish' /* models, shaders */ | 'ready';

/** Canvas margins in CSS pixels that are covered by panels; frame the camera inside what is left. */
export interface Insets { top: number; right: number; bottom: number; left: number; /** cards and buttons that lie on what is left: x0, y0, x1, y1. No name goes under them */ boxes?: number[][] }

/** A short text about a sight, loaded at run time in the current language (e.g. the first sentences of a Wikipedia article). */
export interface Description { text: string; source: string /* "Wikipedia" */; url: string; licence: string /* "CC BY-SA 4.0" */; licenceUrl?: string }

/** What the UI asks the app to do. Rejected promises are shown to the user as a friendly message with a retry button. */
export interface AppActions {
  // --- where in the world
  /** Cities and towns of the whole planet, best match first. Called with q.trim().length >= 1, debounced; late answers are dropped. `soon` may get the best known ones earlier, once or twice. */
  searchCities(q: string, soon?: (l: City[]) => void): Promise<City[]>;
  /** Loads that part of the world. Report progress with UiHandle.loading, then call UiHandle.area, then resolve. */
  goTo(target: City | LonLat, trip?: [string, string] /* ids of two sights: the houses around both come first */): Promise<void>;
  /** The visitor points at this suggestion (pointer over it, arrow keys, first of the list): the app may fetch it ahead. Costs nothing when called often. */
  prime?(target: City): void;
  /**
   * Browser geolocation; the UI calls it only after an explicit tap. When no area is loaded, or the position lies outside
   * of it, the app loads that part of the world first (as goTo does). null = refused or not available.
   */
  locate(): Promise<Endpoint | null>;

  // --- places of the current area
  /** All sights of the current area, any order. */
  sights(): Place[];
  /** Sights, stops and streets near the area, best match first. The UI filters sights() itself as well and removes duplicates. */
  searchPlaces(q: string): Promise<Endpoint[]>;
  /** a street name of another script in Latin letters, when its spelling is known */
  latin(street: string): string | undefined;
  /** null = nothing known. */
  describe(place: Place): Promise<Description | null>;
  /** Lines and stops of the current area. The UI reads names, colours and stop sequences of ride legs from it. */
  transit(): TransitData;
  flyTo(place: Place): void;
  pickOnMap(): Promise<Endpoint | null>;               // next tap on the map; null = cancelled
  cancelPick(): void;

  // --- routes
  search(from: Endpoint, to: Endpoint, first?: (r: RouteOption[]) => string | void /* the same list with estimated walks, much sooner, and again when the one that is shown (its id is the answer) is exact */): Promise<RouteOption[]>;
  /**
   * Draws the way on the 3D map and plays its film from above (src/tour/tour.ts) at once: the whole trip in half a minute.
   * This is the main thing the app shows. The UI gets UiHandle.tour() every frame and shows the steps with it. null = nothing.
   */
  preview(route: RouteOption | null): void;
  tourPlay(on: boolean): void;                         // go on (follows the traveller again) / stand still; from the start when it was over
  tourTo(f: number, held?: boolean): void;             // film second, e.g. Tour.marks[i].f for a tap on a step, and goes on from there. held: a finger drags along the bar, the film stands still under it
  /** "look closer": the same trip on the street in third person, first person ..., in real streets and vehicles */
  start(route: RouteOption, atLeg?: number): void;
  /** the visitor points at the button that starts the walk: what it needs is fetched from now on */
  nearStart?(): void;
  /** one end of a trip is chosen: the streets in front of it are fetched while the visitor looks for the other one */
  chosen?(e: Endpoint): void;
  exit(): void;                                        // leaves the journey: the film from above goes on at the same place

  // --- journey
  play(): void; pause(): void; seek(t: number): void;
  setSpeed(multiplier: number): void;                  // 0.5 1 2 4 8 ; 1 = automatic pacing
  setCamera(mode: CameraMode): void; recenter(): void;

  // --- settings
  setHour(hour: number): void; setQuality(q: Quality | 'auto'): void; setMuted(m: boolean): void; setLang(l: Lang): void;
  setLabels(on: boolean): void;                        // names floating in the 3D view
  /** the start page is open: the little scene (src/model/diorama.ts) plays in the canvas instead of the city. Called again with the same value it does nothing */
  home?(on: boolean): void;
  /** Panels changed size. Optional; shift the projection centre (camera.setViewOffset) so the subject stays visible. */
  setInsets?(i: Insets): void;
  /** The start page: what its words cover of the little scene. */
  setWords?(i: Insets): void;
}

export interface Playback {
  playing: boolean; speed: number; t: number; duration: number; // journey seconds
  frame: JourneyFrame; camera: CameraMode;
  /** legs must carry the final t0 and duration of the timeline (Timeline.legs), the scrubber is drawn from them. Keep the same object between frames. */
  route: RouteOption;
  /** seconds until the awaited vehicle stops here (phase 'wait'); the UI falls back to the average wait of the leg */
  eta?: number;
  /** next stops while riding, soonest first; `last` = the stop where the traveller gets off */
  upcoming?: { name: string; stop: number; last: boolean }[];
}

/** The film from above of the route on the screen. One reused object. */
export interface TourState { route: RouteOption; tour: Tour; frame: TourFrame; playing: boolean; /** the visitor moved the map: the film goes on, the camera stays with the visitor until tourPlay(true) */ astray: boolean; /** false: estimated walks, the exact ones replace this film in a moment */ exact: boolean }

/** The part of the world that is loaded now. */
export interface AreaInfo {
  city: Pick<City, 'name' | 'names' | 'region'> | null;  // null = open country, the UI shows the country or the coordinates
  country: string;                                       // ISO 3166-1 alpha-2, '' unknown. Also decides left/right hand traffic in the tips
  lon: number; lat: number;
  /** around the visitor's own position: the address of the page keeps it vague */ own?: boolean;
  sights: Place[];
  /** false = no public transport data here: the UI explains why only walking and taxi are offered */
  hasTransit: boolean;
}

/** 'gpu': the graphics card stopped although it worked before (retry = start again; the UI switches to the light setting first) ; 'webgl': 3D never worked here */
export type Problem = 'offline' | 'webgl' | 'gpu' | 'load';

/** What the app tells the UI. */
export interface UiHandle {
  loading(fraction: number, stage: LoadStage, name?: string): void; // `name` of the place being built, when the app knows better than the UI
  area(info: AreaInfo): void;                          // the area is ready (or changed): leaves the landing screen
  /** more blocks are being fetched while the visitor moves around; a small line, never a blocking screen */
  /** the name of the town came after the city was opened (it is looked up in a long list) */
  town?(c: City): void;
  streaming(active: boolean, words?: TextKey /* somebody waits for it: say what for */): void;
  setMode(mode: AppMode): void;
  playback(p: Playback): void;                         // every frame during a journey; the UI throttles itself. p may be one reused object
  finished(route: RouteOption): void;
  /** every frame while a route is shown from above; null when there is none any more */
  tour?(s: TourState | null): void;
  placeTapped(place: Place): void;                     // a landmark or marker was tapped in the 3D view
  stopTapped(stop: Extract<Endpoint, { kind: 'stop' }>): void;
  /** the trip that was just started cannot be played: back to the list, without it and with a kind word why */
  unplayable(route: RouteOption): void;
  hint(key: TextKey, params?: Record<string, string | number>): void; // transient message
  problem(kind: Problem, retry?: () => void): void;    // blocking message on the start page
  pause(on: boolean): void;                            // the graphics card is away and will probably be back in a moment
  /** the little scene behind the start page: which of its five steps plays (0 walk, 1 wait, 2 board, 3 ride, 4 arrive) and how far, 0..1. Every frame while it is in the picture */
  story(step: number, k: number): void;
  setHour(hour: number): void;
  /** the app changed the level itself. While the visitor's choice is 'auto' the settings keep showing 'auto'. */
  setQuality(q: Quality | 'auto'): void;
  insets(): Insets;
  readonly lang: Lang;
  dispose(): void;
}

export interface UiInit {
  root: HTMLElement;                                   // positioned element that covers the canvas
  actions: AppActions;
  lang?: Lang;                                         // default: last choice, then navigator.languages, then English
  hour: number;
  dataDate: { overture: string; osm: string };         // ISO dates or release names, shown in "about and licences"
  packed?: { lon: number; lat: number }[];             // the only cities this build holds (a preview); without it the whole world is there
  attribution?: string[];                              // extra credit lines collected at run time (regional footprints, terrain)
}
/** The UI restores language, quality, labels and sound from the last visit and reports them through the actions during this call. */
export type CreateUi = (init: UiInit) => UiHandle;
