/** Lazy loading of the heavy model code: a walk does not download the ferry. */
import type * as THREE from 'three';
import type { Anim, Mode, StationAnchors, VehicleKind } from '../contracts';
import type { Polyline3 } from '../core/math';
import type { Env } from '../core/env';
import type { StyleProfile } from '../core/style';
import type { Vehicle, VehicleOptions } from '../actors/vehicles/base';

export type VehicleModel = Vehicle;
export interface TravellerModel { group: THREE.Group; setAnim(a: Anim, speed: number): void; update(dt: number): void; headWorld(out: THREE.Vector3): THREE.Vector3; lookAt(world: THREE.Vector3 | null): void; setFirstPerson(on: boolean): void; slope: number; height: number; dispose?(): void }
export interface StationModel { group: THREE.Group; platformY: number; anchors: StationAnchors; update?(dt: number, time: number): void; dispose?(): void }
export interface StationOptions { name: string; lineRef: string; color: string; textColor: string; stops: string[]; length: number; style: StyleProfile }

let look: 'a' | 'b' = 'a';
export const setTravellerStyle = (s: 'a' | 'b') => { look = s; };
export async function makeTraveller(): Promise<TravellerModel> { const m = await import('../actors/traveller'); return m.createTraveller({ style: look, seed: 3 }) as TravellerModel; }
export async function makeVehicle(kind: VehicleKind, _mode: Mode, o: VehicleOptions): Promise<Vehicle> {
  switch (kind) {
    case 'bus': return (await import('../actors/vehicles/bus')).createBus(o);
    case 'taxi': return (await import('../actors/vehicles/taxi')).createTaxi(o);
    case 'tram': return (await import('../actors/vehicles/tram')).createTram(o);
    case 'metro': return (await import('../actors/vehicles/metro')).createMetro(o);
    case 'train': return (await import('../actors/vehicles/train')).createTrain(o);
    case 'funicular': return (await import('../actors/vehicles/funicular')).createFunicular(o);
    case 'ferry': return (await import('../actors/vehicles/ferry')).createFerry(o);
  }
}
interface Underground { createStation(o: StationOptions): StationModel; createTunnel(path: Polyline3, from: number, to: number, o: { kind: VehicleKind }): THREE.Object3D; STATION_ANCHORS: StationAnchors; lightUnderground(env: Env, on: boolean): void }
const halls = import.meta.glob<Underground>('../world/underground/index.ts');
let under: Underground | null = null;
/** station halls and tunnels are needed synchronously later on */
export async function loadUnderground() { under ??= (await Object.values(halls)[0]?.()) ?? null; }
export async function makeStation(o: StationOptions): Promise<StationModel> { await loadUnderground(); if (!under) throw new Error('no station model'); return under.createStation(o); }
/** artificial light in halls and tunnels; call before env.update */
export function lightHall(env: Env, on: boolean) { under?.lightUnderground(env, on); }
export function makeTunnel(path: Polyline3, from: number, to: number, kind: VehicleKind): THREE.Object3D | null { return under ? under.createTunnel(path, from, to, { kind }) : null; }
export const stationAnchors = (): StationAnchors | undefined => under?.STATION_ANCHORS;
