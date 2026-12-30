/** Metro station hall: geometry shared by all stations of a train length, writing and line colour of its own. */
import * as THREE from 'three';
import type { StationAnchors, VehicleKind } from '../../contracts';
import { clamp } from '../../core/math';
import type { StyleProfile } from '../../core/style';
import { Pool, solid } from '../kit';
import { hallGeometry, prepareHall } from './hall';
import { street } from './light';
import { makePrints } from './prints';
import { DECK, kindFor, STAIR, STATION_ANCHORS } from './space';
import { waitingPeople } from './waiting';

export interface StationOptions { name: string; lineRef: string; color: string; textColor: string; stops: string[]; /** platform length: vehicle + 14 m */ length: number; style: StyleProfile; /** default: the vehicle that fits the length */ kind?: VehicleKind }
export interface Station { group: THREE.Group; platformY: number; anchors: StationAnchors; update(dt: number, time: number): void; dispose(): void }

const hash = (t: string) => { let h = 7; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 65521; return h; };
const STEPS = 27, PITCH = 0.4, SPEED = 0.5, DAY = new THREE.Color(0xdcecf8), NIGHT = new THREE.Color(0x22306b);
let glass: THREE.Material | null = null, stepMat: THREE.Material | null = null;
/** call and await before `createStation` when a picture is running */
export const prepareStation = (o: StationOptions) => prepareHall(o.kind ?? kindFor(o.length), o.length);
export function createStation(o: StationOptions): Station {
  const H = hallGeometry(o.kind ?? kindFor(o.length), o.length), group = new THREE.Group(), mat = solid({ tint2: 0xffffff }), accent = mat.uniforms2.uTint.value.set(o.color); group.name = `station ${o.name}`;
  { const c = { h: 0, s: 0, l: 0 }; accent.getHSL(c); accent.setHSL(c.h, c.s, clamp(c.l, 0.16, 0.62)); } // white or black lines still need a visible band
  const prints = makePrints(o), add = (g: THREE.BufferGeometry, m: THREE.Material, order = 0) => { const k = new THREE.Mesh(g, m); k.renderOrder = order; k.matrixAutoUpdate = false; group.add(k); return k; };
  const hall = add(H.solid, mat); hall.receiveShadow = true; add(H.prints, prints.material); add(H.glass, (glass ??= Object.assign(solid({ transparent: true, opacity: 0.22, side: THREE.DoubleSide }), { depthWrite: false, forceSinglePass: true }) /* the program of the shelters (street/stops.ts) */), 3);
  // moving stairs: one up, one down
  const steps = new Pool(H.step.clone(), (stepMat ??= solid({ instanced: true })), STEPS * 2, { cast: false }); group.add(steps.mesh); steps.commit(STEPS * 2);
  const move = (time: number) => { const a = steps.mesh.instanceMatrix.array; STAIR.esc.forEach((z, e) => { const u = ((time * SPEED) % PITCH) * (e ? 1 : -1); for (let i = 0; i < STEPS; i++) { const x = 19.75 + ((i * PITCH + u + PITCH) % (STEPS * PITCH)), k = (e * STEPS + i) * 16; a[k + 12] = x; a[k + 13] = clamp((x - 20) * 0.5 + 0.06, -0.02, DECK.y - 0.004); a[k + 14] = z; } }); steps.mesh.instanceMatrix.needsUpdate = true; };
  for (let i = 0; i < STEPS * 2; i++) steps.set(i, 0, 0, 0, 0);
  const people = waitingPeople(hash(o.name + o.lineRef), H.half, H.benches, o.style); group.add(people.object);
  const tick = (time: number) => { move(time); mat.uniforms2.uTint2.value.copy(DAY).lerp(NIGHT, street.night); }; let driven = false; hall.onBeforeRender = () => { if (!driven) tick(performance.now() / 1000); }; tick(0); // runs by itself until somebody calls update()
  return { group, platformY: 0, anchors: STATION_ANCHORS, update(_dt, time) { driven = true; tick(time); }, dispose() { mat.dispose(); prints.dispose(); steps.dispose(); people.dispose(); } };
}
