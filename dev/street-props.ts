/** Street furniture of the model look on a pavement, every kind and variant once. ?country=TR */
import * as THREE from 'three';
import { Prop, type CellData } from '../src/contracts';
import { G } from '../src/core/env';
import { updateLamps } from '../src/world/life/lamps';
import { PropsLayer } from '../src/model/street/props';
import { C, Kit, solid } from '../src/model/kit';
import { createStage } from './stage';

const s = createStage({ cam: [0, 7, 24], look: [0, 2, 0] }), q = s.q, t: number[] = [], row = (z: number, dx: number, l: [Prop, number][]) => l.forEach(([k, v], i) => t.push((i - (l.length - 1) / 2) * dx, 0.02, z, Math.PI, k, v));
row(-6, 4, [[Prop.StreetLamp, 0], [Prop.StreetLamp, 0.9], [Prop.Flag, 0], [Prop.Column, 0], [Prop.Column, 0.5], [Prop.Column, 0.9], [Prop.TrafficLight, 0.9], [Prop.TrafficLight, 0], [Prop.PedestrianLight, 0]]); row(0, 3.6, [[Prop.HistoricLamp, 0], [Prop.HistoricLamp, 0.5], [Prop.HistoricLamp, 0.9], [Prop.Kiosk, 0], [Prop.Kiosk, 0.9], [Prop.FoodCart, 0], [Prop.Statue, 0], [Prop.Statue, 0.5], [Prop.Statue, 0.9]]); row(6, 3.2, [[Prop.Bench, 0], [Prop.Bench, 0.9], [Prop.Bin, 0], [Prop.Bollard, 0], [Prop.Planter, 0], [Prop.CafeTable, 0], [Prop.Fountain, 0], [Prop.Fountain, 0.5]]); t.push(2.0, 0.02, 6, 0, Prop.Umbrella, 0);
const k = new Kit(); k.box(44, 0.02, 20, 0, 0, 0, C.pave); const g = new THREE.Group(), w = new THREE.Group(); w.add(g); s.scene.add(k.mesh(solid()), w); const layer = new PropsLayer(undefined, q.get('country') ?? 'TR'), o = await layer.build({ key: 1, cx: 0, cz: 0, w: 60, d: 60, height: new Float32Array(0), props: new Float32Array(t) } as unknown as CellData); if (o) g.add(o);
s.onTick((dt, time) => { layer.update({ dt, time, camera: s.camera, focus: s.controls.target, hour: s.env.hour, night: s.env.night, mode: 'free', underground: false, quality: 'high' }); updateLamps(s.controls.target, s.camera, 5, true); void G; }); s.ready(); (window as never as { stat: unknown }).stat = { ...layer.stats, calls: s.renderer.info.render.calls };
