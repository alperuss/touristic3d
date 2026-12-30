/** Lazy loading of the heavy model code: a walk does not download the ferry. */
import type * as THREE from 'three';
import type { Anim, Mode, StationAnchors, VehicleKind } from '../contracts';
import type { Polyline3 } from '../core/math';
import type { Env } from '../core/env';
import type { StyleProfile } from '../core/style';
import type { Vehicle, VehicleOptions } from '../model/vehicles/base';

export type VehicleModel = Vehicle;
export interface TravellerModel { group: THREE.Group; setAnim(a: Anim, speed: number): void; update(dt: number): void; headWorld(out: THREE.Vector3): THREE.Vector3; lookAt(world: THREE.Vector3 | null): void; setFirstPerson(on: boolean): void; slope: number; height: number; dispose?(): void }
export interface StationModel { group: THREE.Group; platformY: number; anchors: StationAnchors; update?(dt: number, time: number): void; dispose?(): void }
export interface StationOptions { name: string; lineRef: string; color: string; textColor: string; stops: string[]; length: number; style: StyleProfile }

let look: 'a' | 'b' = 'a';
export const setTravellerStyle = (s: 'a' | 'b') => { look = s; };
/** the body is modelled once and stays as long as somebody uses it: this one is made while the city loads and never leaves */
let keeper: Promise<TravellerModel> | null = null;
export function prepareTraveller(): Promise<unknown> { return (keeper ??= makeTraveller()).catch(() => { keeper = null; }); }
export async function makeTraveller(): Promise<TravellerModel> { const m = await import('../model/people/traveller'); return m.loadTraveller({ style: look, seed: 3 }); }
/** vehicles built while the visitor still looks at the route, so that the start of the trip does not stop the picture */
const garage = new Map<string, Promise<Vehicle>>(), plate = (kind: VehicleKind, o: VehicleOptions) => `${kind}|${o.style.id}|${JSON.stringify({ ...o, style: 0 })}`;
export function prepareVehicle(kind: VehicleKind, mode: Mode, o: VehicleOptions): Promise<unknown> {
  const k = plate(kind, o); let p = garage.get(k); if (p) return p; p = buildVehicle(kind, mode, o); garage.set(k, p); p.catch(() => garage.delete(k)); while (garage.size > 3) { const [old, v] = garage.entries().next().value!; garage.delete(old); void v.then((x) => x.dispose(), () => {}); } return p.catch(() => {});
}
export async function makeVehicle(kind: VehicleKind, mode: Mode, o: VehicleOptions): Promise<Vehicle> { const k = plate(kind, o), p = garage.get(k); garage.delete(k); return p ?? buildVehicle(kind, mode, o); }
async function buildVehicle(kind: VehicleKind, _mode: Mode, o: VehicleOptions): Promise<Vehicle> {
  switch (kind) {
    case 'bus': return (await import('../model/vehicles/bus')).createBus(o);
    case 'taxi': return (await import('../model/vehicles/taxi')).createTaxi(o);
    case 'tram': return (await import('../model/vehicles/tram')).createTram(o);
    case 'metro': return (await import('../model/vehicles/metro')).createMetro(o);
    case 'train': return (await import('../model/vehicles/train')).createTrain(o);
    case 'funicular': return (await import('../model/vehicles/funicular')).createFunicular(o);
    case 'ferry': return (await import('../model/vehicles/ferry')).createFerry(o);
  }
}
interface Underground { createStation(o: StationOptions): StationModel; prepareStation(o: StationOptions): Promise<void>; createTunnel(path: Polyline3, from: number, to: number, o: { kind: VehicleKind }): THREE.Object3D; STATION_ANCHORS: StationAnchors; lightUnderground(env: Env, on: boolean): void }
const halls = import.meta.glob<Underground>('../model/station/index.ts');
let under: Underground | null = null;
/** station halls and tunnels are needed synchronously later on */
export async function loadUnderground() { under ??= (await Object.values(halls)[0]?.()) ?? null; }
export async function makeStation(o: StationOptions): Promise<StationModel> { await loadUnderground(); if (!under) throw new Error('no station model'); await under.prepareStation(o); return under.createStation(o); }
/** artificial light in halls and tunnels; call before env.update */
export function lightHall(env: Env, on: boolean) { under?.lightUnderground(env, on); }
export function makeTunnel(path: Polyline3, from: number, to: number, kind: VehicleKind): THREE.Object3D | null { return under ? under.createTunnel(path, from, to, { kind }) : null; }
export const stationAnchors = (): StationAnchors | undefined => under?.STATION_ANCHORS;
