/** Stops of the model look, one of each kind. ?only=bus,tram,ferry,metro,taxi,rail,high (or &pass=1: an underpass) &country=TR &person=1; x of the n-th = n * 24 */
import * as THREE from 'three';
import type { Mode, TransitLine, TransitStop } from '../src/contracts';
import { styleFor } from '../src/core/style';
import { C, Kit, solid } from '../src/model/kit';
import { cutGround, Stops } from '../src/model/street/stops';
import { Glow } from '../src/model/street/glow';
import { updateLamps } from '../src/world/life/lamps';
import { createStage } from './stage';
import { Passages } from '../src/model/street/passage';

const s = createStage({ cam: [6, 3, 12], look: [0, 1.2, 0], ground: false }), q = s.q, country = q.get('country') ?? 'TR', stops: TransitStop[] = [], lines: TransitLine[] = [];
const names: Record<string, [string, string?]> = { TR: ['Çemberlitaş'], JP: ['浅草雷門', 'Asakusa-Kaminarimon'], EG: ['ميدان التحرير', 'Tahrir Square'], GB: ['Westminster Bridge'], FR: ['Pont de l’Alma – Rive Gauche'], TH: ['ท่าช้าง', 'Tha Chang'] }, [name, en] = names[country] ?? ['Marktplatz'];
const kinds = q.has('pass') ? [] : (q.get('only') ?? 'bus,tram,metro,taxi').split(','), count: Record<string, number> = { bus: 5, tram: 2, metro: 3, taxi: 0, ferry: 3, rail: 1, high: 2, pole: 9 };
kinds.forEach((k, n) => { const mode = (k === 'high' ? 'metro' : k === 'pole' ? 'bus' : k) as Mode, under = k === 'metro', x = n * 24, y = k === 'rail' ? 1.1 : k === 'high' ? 7 : k === 'ferry' ? 0.9 : 0;
  const t: TransitStop = { id: `s${n}`, name, names: en ? { en } : undefined, mode, x, y: under ? -14 : y, z: under ? 60 : 0, heading: Math.PI, shelter: k !== 'pole', bench: k !== 'pole', underground: under, access: under ? [{ x, y: 0, z: 0, node: -1 }] : [], lines: [] };
  for (let i = 0; i < count[k]; i++) { const id = `${k}${n}-${i}`; t.lines.push(id); lines.push({ id, ref: mode === 'metro' ? `M${i + 1}` : String([28, 5, 'T1', 36, '99A', 44, 145, 'N7', 61][i]), name: '', mode, color: ['#c8303a', '#1f4e9e', '#2f8a4c', '#d9822b', '#7a3f9e'][i % 5], textColor: '#ffffff', headway: 600, headwayKnown: true, patterns: [{ id: `${id}p`, headsign: ['Kabataş', 'Bağcılar', 'Sultanahmet'][i % 3], stops: [n, 99], shape: null, dist: [0, 500], under: [], run: [0, 60], circular: false }] }); } stops.push(t); });
const g = new Kit(); g.box(400, 0.02, 400, 0, -0.03, 0, C.pave, { edge: false, grad: 0 }); const gm = solid(); cutGround(gm); const gr = g.mesh(gm); gr.castShadow = false; s.scene.add(gr);
if (q.has('pass')) s.scene.add(new Passages([[0, 0, 6, 0, 0, 0, 0, -3.8, -8, 0, -3.8, -18, 8, -3.8, -22, 16, 0, -22, 22, 0, -22]], () => 0).object);
const part = new Stops(styleFor(country), country, { ground: () => 0 }), glow = new Glow(); s.scene.add(part.object, glow.mesh); part.setStops(stops, lines, new THREE.Vector3());
if (q.has('person')) { const p = new Kit(); kinds.forEach((_, n) => p.at(n * 24, stops[n].underground ? 0 : stops[n].y, 0, 0, () => p.box(0.15, 0.82, 0.18, 0.1, 0, 0, 0x3d4a61).box(0.15, 0.82, 0.18, -0.1, 0, 0, 0x3d4a61).box(0.44, 0.62, 0.26, 0, 0.8, 0, C.orange).box(0.34, 0.46, 0.2, 0, 0.9, -0.22, C.navy).ball(0.15, 0, 1.6, 0, C.skin))); s.scene.add(p.mesh(solid())); }
s.onTick((dt, time) => { const f = { dt, time, camera: s.camera, focus: s.controls.target, hour: s.env.hour, night: s.env.night, mode: 'free' as const, underground: false, quality: 'high' as const }; const t0 = performance.now(); for (let i = 0; i < 12; i++) part.update({ ...f, time: time + i * 2 }); const ms = performance.now() - t0; glow.update(s.camera.position, s.env.night); updateLamps(s.controls.target, s.camera, 5, true); if (ms > 1) console.log('update ms', ms.toFixed(1)); });
s.ready(); (window as never as { stat: unknown }).stat = { ...part.stats, calls: s.renderer.info.render.calls };
