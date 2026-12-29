/**
 * Traffic on the test stage.
 * ?k=0,1,2  kinds in a row (default all)   far=1 coarse   left=1   brake=1  ind=1  steer=0.3  spin=metres  gap=metres  street=1 (busy road)  taxi=body,accent  move=1
 */
import { createStage } from './stage';
import { DEFAULT_STYLE, type StyleProfile } from '../src/core/style';
import { rng } from '../src/core/math';
import { CAR_SIZE, CarKind, TrafficCars } from '../src/actors/vehicles/cars';

const st = createStage({ cam: [-7, 3.2, -9], look: [0, 0.7, 0] }), q = st.q, num = (k: string, d: number) => Number(q.get(k) ?? d);
const style: StyleProfile = { ...DEFAULT_STYLE, taxiWord: q.get('word') ?? 'TAXI', plate: (q.get('plate') as StyleProfile['plate']) ?? 'eu' }; if (q.has('taxi')) { const [a, b] = q.get('taxi')!.split(','); style.taxi = { body: parseInt(a, 16), accent: parseInt(b, 16) }; }
const cars = new TrafficCars(400, style, q.get('left') === '1'); st.scene.add(cars.object); if (q.get('far') === '1') cars.nearDistance = 0.01;
const kinds = (q.get('k')?.split(',').map(Number) ?? Array.from({ length: CarKind.Count }, (_, i) => i)) as CarKind[];
function row(spin: number) { let x = 0; const gap = num('gap', 0.9), tot = kinds.reduce((s, k) => s + CAR_SIZE[k].width + gap, -gap); kinds.forEach((k, i) => { const w = CAR_SIZE[k].width; cars.set(i, x + w / 2 - tot / 2, 0, 0, 0, 0, k, num('c', 6) + i, q.get('brake') === '1', spin, num('ind', 0), num('steer', 0)); x += w + gap; }); }
function street(t: number) { const r = rng(7); let i = 0; for (const [lane, dir] of [[-4.8, 1], [-1.6, 1], [1.6, -1], [4.8, -1]]) { let s = r() * 6; while (s < 220) { const k = (r() < 0.45 ? CarKind.Sedan + Math.floor(r() * 3) : Math.floor(r() * CarKind.Count)) as CarKind, L = CAR_SIZE[k].length; s += L / 2; const v = 9, d = (s + t * v) % 220, z = (d - 160) * dir * -1; cars.set(i++, lane * (q.get('left') === '1' ? 1 : -1), 0, z, dir > 0 ? 0 : Math.PI, 0, k, Math.floor(r() * 1000), r() < 0.2, d); s += L / 2 + 2 + r() * 9; } } }
st.onTick((_, t) => { q.get('street') === '1' ? street(q.get('move') === '1' ? t : 0) : row(num('spin', 0) + (q.get('move') === '1' ? t * 4 : 0)); cars.commit(q.get('far') === '1' || q.get('street') === '1' ? st.camera.position : undefined); });
st.ready();
(window as never as { __info: unknown }).__info = { near: kinds.map((k) => cars.triangles(k, false)), far: kinds.map((k) => cars.triangles(k, true)), calls: st.renderer.info.render };
