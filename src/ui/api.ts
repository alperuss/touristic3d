/** Contract between the interface (src/ui) and the application (src/app.ts). The UI never touches three.js. */
import type { CameraMode, JourneyFrame, Lang, Place, Quality, RouteOption, TransitData } from '../contracts';

export type Endpoint =
  | { kind: 'place'; place: Place }
  | { kind: 'stop'; stop: number; name: string }
  | { kind: 'point'; x: number; z: number; label?: string };

export type AppMode = 'explore' | 'routes' /* options listed, route drawn on the map */ | 'journey';

/** What the UI asks the app to do. */
export interface AppActions {
  search(from: Endpoint, to: Endpoint): Promise<RouteOption[]>;
  preview(route: RouteOption | null): void;            // draw it on the 3D map and frame it from above
  start(route: RouteOption, atLeg?: number): void; exit(): void;
  play(): void; pause(): void; seek(t: number): void; setSpeed(multiplier: number): void; // 1 = automatic pacing
  setCamera(mode: CameraMode): void; recenter(): void;
  flyTo(place: Place): void;
  pickOnMap(): Promise<Endpoint | null>;               // next tap on the map; null = cancelled
  cancelPick(): void;
  setHour(hour: number): void; setQuality(q: Quality | 'auto'): void; setMuted(m: boolean): void; setLang(l: Lang): void;
  setLabels(on: boolean): void;
}

export interface Playback {
  playing: boolean; speed: number; t: number; duration: number; // journey seconds
  frame: JourneyFrame; route: RouteOption; camera: CameraMode;
  /** next stops while riding, soonest first */
  upcoming?: { name: string; stop: number; last: boolean }[];
}

/** What the app tells the UI. */
export interface UiHandle {
  loading(fraction: number, stage: 'data' | 'world' | 'ready'): void;
  setMode(mode: AppMode): void;
  playback(p: Playback): void;                         // every frame during a journey; the UI throttles itself
  finished(route: RouteOption): void;
  placeTapped(place: Place): void;                     // a landmark or marker was tapped in the 3D view
  hint(key: string, params?: Record<string, string | number>): void; // transient message, key from i18n
  setHour(hour: number): void; setQuality(q: Quality): void;
}
export interface UiInit { root: HTMLElement; places: Place[]; transit: TransitData; actions: AppActions; lang?: Lang; hour: number; attribution: string[]; dataDate: { overture: string; osm: string } }
export type CreateUi = (init: UiInit) => UiHandle;
