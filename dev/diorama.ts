/** The little scene of the start page alone. ?t=SECONDS freezes it, several values (t=2,9,12) draw a contact sheet; &rtl=1, &plain=1 without the labels (for public/start.jpg), &build=1 prints the time to build. */
import * as THREE from 'three';
import { Diorama } from '../src/model/diorama';

const q = new URLSearchParams(location.search), r = new THREE.WebGLRenderer({ antialias: true, reversedDepthBuffer: true, preserveDrawingBuffer: true }); r.setSize(innerWidth, innerHeight); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false; document.body.append(r.domElement);
const words = { stop: 'Durak', goal: 'Varış', line: 'T1' }; let t0 = performance.now(), d = await Diorama.make(words); const first = performance.now() - t0; d.rtl = q.has('rtl');
if (q.has('build')) { const l: number[] = []; for (let i = 0; i < 6; i++) { t0 = performance.now(); d.dispose(); d = new Diorama(); let worst = 0, all = 0; for (const g = d.build(words); ;) { t0 = performance.now(); const e = g.next().done, m = performance.now() - t0; worst = Math.max(worst, m); all += m; if (e) break; } l.push(all, worst); } console.log(l); (window as never as { ms: number[] }).ms = l; }
if (q.has('plain')) (d as unknown as { plates: { enabled: boolean } }).plates.enabled = false;
const T = q.get('t')?.split(',').map(Number), w = innerWidth, h = innerHeight; await document.fonts.ready;
if (T) { const n = Math.ceil(Math.sqrt(T.length)), m = Math.ceil(T.length / n); r.setScissorTest(true); r.info.reset(); for (const [i, t] of T.entries()) { const x = (i % n) * (w / n), y = h - (Math.floor(i / n) + 1) * (h / m), W = T.length > 1 ? Number(q.get('w') ?? w) : w, H = (W * (h / m)) / (w / n); r.setViewport(x, y, w / n, h / m); r.setScissor(x, y, w / n, h / m); d.time = t - 1.2; for (let k = 0; k < 24; k++) d.update(0.05, W, H); r.render(d.scene, d.camera); } }
else { let last = performance.now(); r.setAnimationLoop((n) => { d.update(Math.min(0.1, (n - last) / 1000), w, h); last = n; r.info.reset(); r.render(d.scene, d.camera); }); }
Object.assign(window, { d, stats: { all: d.triangles, ms: Math.round(first), ...r.info.render, programs: r.info.programs?.length }, __ready: true });
