/** Metro station hall: shared geometry per train length, own lettering and line colour. */
import * as THREE from 'three';
import type { StationAnchors, VehicleKind } from '../../contracts';
import { clamp } from '../../core/math';
import { G } from '../../core/env';
import type { StyleProfile } from '../../core/style';
import { hallGeometry } from './hall';
import { hallMaterial, paneMaterial, street } from './look';
import { makePrints } from './prints';
import { waitingPeople } from './waiting';
import { DECK, kindFor, PLATFORM, STAIR, STATION_ANCHORS, ZC } from './space';

export interface StationOptions { name: string; lineRef: string; color: string; textColor: string; stops: string[]; /** platform length: vehicle + 14 m */ length: number; style: StyleProfile; /** default: the vehicle that fits the length */ kind?: VehicleKind }
export interface Station { group: THREE.Group; platformY: number; anchors: StationAnchors; update(dt: number, time: number): void; dispose(): void }

const hash = (t: string) => { let h = 7; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) % 65521; return h; };
const STEPS = 27, PITCH = 0.4, SPEED = 0.5;
export function createStation(o: StationOptions): Station {
  const kind = o.kind ?? kindFor(o.length), H = hallGeometry(kind, o.length), group = new THREE.Group(), accent = new THREE.Color(o.color); group.name = `station ${o.name}`;
  { const c = { h: 0, s: 0, l: 0 }; accent.getHSL(c); accent.setHSL(c.h, c.s, clamp(c.l, 0.16, 0.62)); } // white or black lines still need a visible band
  const mat = hallMaterial(accent, { half: H.half, track: H.track, floor: H.floor, rows: H.rows, deckX: DECK.x, underEnd: Math.max(H.half, DECK.x + 1) }, DECK.end, ZC), prints = makePrints(o);
  const add = (g: THREE.BufferGeometry, m: THREE.Material, order = 0) => { const k = new THREE.Mesh(g, m); k.renderOrder = order; k.matrixAutoUpdate = false; group.add(k); return k; };
  const hall = add(H.solid, mat); add(H.prints, prints.material); add(H.glass, paneMaterial(), 3);
  // moving stairs: one up, one down
  const steps = new THREE.InstancedMesh(H.step, mat, STEPS * 2), m = new THREE.Matrix4(); steps.frustumCulled = false; group.add(steps);
  const move = (time: number) => { STAIR.esc.forEach((z, e) => { const u = ((time * SPEED) % PITCH) * (e ? 1 : -1); for (let i = 0; i < STEPS; i++) { const x = 19.75 + ((i * PITCH + u + PITCH) % (STEPS * PITCH)); m.makeTranslation(x, clamp((x - 20) * 0.5 + 0.06, -0.02, DECK.y - 0.004), z); steps.setMatrixAt(e * STEPS + i, m); } }); steps.instanceMatrix.needsUpdate = true; };
  // contact shadows of people and trains, only while the light really comes from above (lightUnderground)
  const shade = new THREE.ShadowMaterial({ opacity: 0.34, fog: false }), plate = (x0: number, x1: number, y: number, z0: number, z1: number) => { const p = add(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2), shade, 1); p.receiveShadow = true; return p; }, plates = [plate(-H.half, H.half, 0.008, 0, PLATFORM), plate(DECK.x, DECK.end, DECK.y + 0.008, -1, PLATFORM + 1)];
  const people = waitingPeople(hash(o.name + o.lineRef), H.half, H.benches, o.style.people); group.add(people.group);
  const tick = (time: number) => { move(time); if (!street.set) street.night.value = G.gEnv[1]; const k = clamp((G.gSunDir[1] - 0.6) / 0.3, 0, 1); shade.opacity = 0.34 * k; for (const p of plates) p.visible = k > 0.02; };
  let driven = false; hall.onBeforeRender = () => { if (!driven) tick(performance.now() / 1000); }; tick(0); // runs by itself until somebody calls update()
  return { group, platformY: 0, anchors: STATION_ANCHORS, update(_dt, time) { driven = true; tick(time); }, dispose() { mat.dispose(); prints.dispose(); steps.dispose(); shade.dispose(); people.dispose(); for (const p of plates) p.geometry.dispose(); } };
}
