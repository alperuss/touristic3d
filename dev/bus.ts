/**
 * Bus and taxi on the test stage.
 * trav=1 puts the traveller on the ride position (ry = other floor height)
 * ?v=bus|taxi|people|wheels  mirror=0|1  doors=0..1  load=0..1  ref= head= next=  liv=0..3  ind=-1|0|1  brake=1  curve=radius  slope=grade  s=metres  far=1 (coarse level)  eye=1 (first person)  yaw, pitch (deg, with eye)  plate=eu|us|jp|plain
 */
import * as THREE from 'three';
import { createStage } from './stage';
import { DEFAULT_STYLE, type StyleProfile } from '../src/core/style';
import { Polyline3 } from '../src/core/math';
import { Geo, Passengers, S, VehicleMaterials, figure, surf, wheel, type FigurePose, type Vehicle } from '../src/actors/vehicles/base';

const st = createStage({ cam: [8, 3, -10], look: [0, 1.4, 0] }), q = st.q, num = (k: string, d: number) => Number(q.get(k) ?? d);
const LIV = [{ body: 0x1f4e9e, accent: 0x1f9e9a }, { body: 0xb8342a, accent: 0xf0b21a }, { body: 0x2f7d4f, accent: 0xf2e6c8 }, { body: 0x3a3f46, accent: 0xd8452e }];
const style: StyleProfile = { ...DEFAULT_STYLE, bus: [LIV[num('liv', 0)]], plate: (q.get('plate') as StyleProfile['plate']) ?? 'eu', taxiWord: q.get('word') ?? 'TAXI' };
if (q.has('taxi')) { const [a, b] = q.get('taxi')!.split(','); style.taxi = { body: parseInt(a, 16), accent: parseInt(b, 16) }; }
const what = q.get('v') ?? 'bus';

async function main() {
  if (what === 'people' || what === 'wheels') {
    const mats = new VehicleMaterials();
    if (what === 'people') {
      (['sit', 'sitPhone', 'stand', 'hold', 'drive', 'scooter'] as FigurePose[]).forEach((p, i) => { const g = new Geo(); figure(g, p, { inside: false, colors: { skin: surf(0xd9a47c), top: surf([0x3f6a86, 0x8a3b32, 0xc7b79c, 0x5b6b52, 0xb9cbe0, 0xb8863c][i], 0.85), bottom: surf(0x2b3542, 0.85), hair: surf(0x2a1d16), shoes: surf(0x26221f) } }); const m = new THREE.Mesh(g.build(), mats.solid); m.position.x = i * 0.9 - 2.2; m.castShadow = m.receiveShadow = true; st.scene.add(m); if (!i) console.log('figure tris', g.triangles); });
    } else [['truck', 0.48, 0.27, 0.295], ['alloy', 0.33, 0.21, 0.225], ['steel', 0.31, 0.19, 0.19], ['bike', 0.34, 0.035, 0.315]].forEach(([s, r, w, rim], i) => { const g = new Geo(); g.at(0, r as number, 0, () => wheel(g, { style: s as 'truck', r: r as number, w: w as number, rim: rim as number, seg: i ? 24 : 36 })); const m = new THREE.Mesh(g.build(), mats.solid); m.position.set(0, 0, i * 1.1 - 1.6); m.castShadow = m.receiveShadow = true; st.scene.add(m); console.log(s, g.triangles); });
    void S; void Passengers; st.ready(); return;
  }
  const o = { style, color: q.get('color') ?? '#d8452e', textColor: '#ffffff', mirror: q.get('mirror') === '1', seed: num('seed', 4) };
  const v: Vehicle = what === 'taxi' ? (await import('../src/actors/vehicles/taxi')).createTaxi(o) : (await import('../src/actors/vehicles/bus')).createBus(o);
  // straight path heading north, or an arc to the right through the origin
  const R = num('curve', 0), pts: number[] = [], gr = num('slope', 0); for (let i = -60; i <= 60; i++) { const s = i; if (R) { const a = s / R; pts.push(R - R * Math.cos(a), gr * s, -R * Math.sin(a)); } else pts.push(0, gr * s, -s); }
  const path = new Polyline3(pts); st.scene.add(v.group);
  const side = o.mirror ? -1 : 1;
  v.setSigns(q.get('ref') ?? '28', q.get('head') ?? 'Museum Quarter', o.color, o.textColor); v.setNextStop(q.get('next') ?? 'Old Harbour'); v.setPassengers(o.seed, num('load', 0.6)); v.setDoors(num('doors', 0), side); if (q.get('stop') && 'setStopRequested' in v) (v as unknown as { setStopRequested(b: boolean): void }).setStopRequested(true);
  v.setState({ night: st.env.night, braking: q.get('brake') === '1', indicator: num('ind', 0) as -1, speed: 0, interior: q.get('eye') === '1' }); v.place(path, 60 + num('s', 0));
  st.scene.updateMatrixWorld(true);
  if (q.get('eye') === '1') { const e = v.toWorld(q.has('at') ? q.get('at')!.split(',').map(Number) as [number, number, number] : v.spec.fpsEye, new THREE.Vector3()), h = v.headingAt(0) + num('yaw', 0) * Math.PI / 180, p = num('pitch', 0) * Math.PI / 180; st.camera.near = 0.05; st.camera.fov = num('fov', 70); st.camera.updateProjectionMatrix(); st.camera.position.copy(e); st.controls.target.set(e.x + Math.sin(h) * Math.cos(p), e.y + Math.sin(p), e.z - Math.cos(h) * Math.cos(p)); st.controls.update(); 
    // something to look at outside
    for (let i = 0; i < 14; i++) for (const s of [-1, 1]) { const H = 7 + (i * 37 % 5) * 2, b = new THREE.Mesh(new THREE.BoxGeometry(8, H, 11), new THREE.MeshStandardMaterial({ color: [0xead9bf, 0xe6c79c, 0xcf8a6b, 0xb9c4bd][(i + (s > 0 ? 1 : 0)) % 4], roughness: 0.9 })); b.position.set(s * 16, H / 2, i * 11.6 - 76); b.castShadow = b.receiveShadow = true; st.scene.add(b); } }
  if (q.get('trav') === '1') { const { createTraveller } = await import('../src/actors/traveller'), t = createTraveller({ style: 'a', seed: 3 }), p = v.spec.ride.pos; t.setAnim(v.spec.ride.sit ? 'sit' : 'stand', 0); t.update(0.5); t.update(0.5); v.toWorld([p[0], num('ry', p[1]), p[2]], t.group.position); t.group.rotation.y = -(v.headingAt(p[2]) + v.spec.ride.heading); st.scene.add(t.group); }
  if (q.get('mark') === '1') for (const l of [v.spec.reader, v.spec.ride.pos, v.spec.fpsEye]) if (l) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.04), new THREE.MeshBasicMaterial({ color: 0xff00ff, depthTest: false })); m.position.copy(v.toWorld(l, m.position)); st.scene.add(m); }
  if (q.get("far") === "1") v.group.traverse((o) => { if ((o as THREE.LOD).isLOD) for (const l of (o as THREE.LOD).levels) l.distance = l.distance > 0 ? 0.001 : 0; });
  st.onTick((dt, t) => v.update(dt, t));
  st.ready();
  const w = window as never as { __info: unknown }; w.__info = { tris: (v as unknown as { triangles?: unknown }).triangles, calls: st.renderer.info.render };
}
void main();
