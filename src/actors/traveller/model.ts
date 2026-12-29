/** Assembles the two people. The mesh is built once per style and shared. */
import * as THREE from 'three';
import { bodyFields, buildArms, buildShirt, buildTrousers, type Look } from './body';
import { buildCamera, buildHandProps, buildPack } from './gear';
import { buildHead } from './head';
import { MeshBuilder } from './mesh';
import { travellerMaterial } from './material';
import { makeBody, restBones, weights, type Body } from './skeleton';

export type StyleId = 'a' | 'b';
const LOOKS: Record<StyleId, Look> = {
  a: { skin: 0xdba784, hair: 0x4a3020, shirt: 0x9dbdd0, shirtTrim: 0xd3e2e8, trousers: 0xb79c78, shoe: 0x4d5f70, shoeTrim: 0x8a6a4c, sole: 0xeee9de, pack: 0xc8452f, packDark: 0x2e3338, packLight: 0xe0d2b6, bottle: 0x2aa39c, hat: 0, ribbon: 0, iris: 0x4f7f86, lip: 0xb4614f, strap: 0x4a3326 },
  b: { skin: 0xc98d66, hair: 0x2b1c15, shirt: 0xf1e8d8, shirtTrim: 0xffffff, trousers: 0x8996a0, shoe: 0xf0eadf, shoeTrim: 0x9dbdb8, sole: 0xf4f0e6, pack: 0x1c827f, packDark: 0x263238, packLight: 0xe6b35a, bottle: 0xe2714d, hat: 0xdcc08c, ribbon: 0xc8452f, iris: 0x5a3a1f, lip: 0xb85a4c, strap: 0x4a3326 },
};
export interface Model { body: Body; geometry: THREE.BufferGeometry; ranges: Record<string, { start: number; count: number }>; material: THREE.MeshStandardMaterial; triangles: number; counts: Record<string, number>; bones: ReturnType<typeof restBones>; users: number }
const cache = new Map<StyleId, Model>();

export function acquireModel(style: StyleId): Model {
  let r = cache.get(style);
  if (!r) {
    const c = LOOKS[style], b = makeBody(style === 'b'), W = weights(b), F = bodyFields(b, W), m = new MeshBuilder(), counts: Record<string, number> = {}; let last = 0;
    const step = (name: string) => { counts[name] = m.triangles - last; last = m.triangles; };
    buildArms(m, b, F, W, c); step('arms'); buildShirt(m, b, F, W, c); step('shirt'); buildTrousers(m, b, F, W, c); step('legs');
    const H = buildHead(m, b, F, W, c); step('head'); const pack = buildPack(m, b, F, W, c); step('pack'); buildCamera(m, b, F, W); step('camera'); buildHandProps(m, b); step('props');
    m.bakeAO((x, y, z) => Math.min(F.all(x, y, z), H.neckHead(x, y, z), pack(x, y, z)), 0.62);
    // ranges in drawing order: what first person keeps comes first
    const g = m.build(['armsR', 'armsL', 'props', 'legs', 'pack', 'cam', 'body', 'head', 'straps']);
    g.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.95, 0), 1.6); g.geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-1, -0.1, -1), new THREE.Vector3(1, 2.4, 1));
    r = { body: b, geometry: g.geometry, ranges: g.ranges, material: travellerMaterial(b, c), triangles: g.geometry.index!.count / 3, counts, bones: restBones(b), users: 0 }; cache.set(style, r);
  }
  r.users++; return r;
}
/** true when nobody uses the model any more */
export function releaseModel(style: StyleId): boolean { const r = cache.get(style); if (!r || --r.users > 0) return false; r.geometry.dispose(); r.material.dispose(); cache.delete(style); return true; }
