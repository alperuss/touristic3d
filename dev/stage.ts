/**
 * Test stage for a module in isolation, same light and tone mapping as the app.
 * URL params: cam=x,y,z  look=x,y,z  fov=45  hour=10  ground=0|1  dpr=1  shadow=2048
 * Call stage.ready() once everything is built; it renders a few frames and sets window.__ready (tools/shot.mjs waits for it).
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Env } from '../src/core/env';

const q = new URLSearchParams(location.search);
const vec = (k: string, d: number[]) => new THREE.Vector3(...((q.get(k)?.split(',').map(Number) ?? d) as [number, number, number]));

export function createStage(o: { cam?: number[]; look?: number[]; ground?: boolean; hour?: number } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, reversedDepthBuffer: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Number(q.get('dpr') ?? 1)); renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = q.get('shadow') !== '0'; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NeutralToneMapping;
  document.body.style.margin = '0'; document.body.append(renderer.domElement);
  const scene = new THREE.Scene(), env = new Env(scene, { lat: 41.02, lon: 28.98, tz: 3, shadowMap: Number(q.get('shadow') ?? 2048) });
  env.setHour(Number(q.get('hour') ?? o.hour ?? 10));
  const camera = new THREE.PerspectiveCamera(Number(q.get('fov') ?? 45), innerWidth / innerHeight, 0.1, 30000);
  camera.position.copy(vec('cam', o.cam ?? [10, 6, 14]));
  const controls = new OrbitControls(camera, renderer.domElement); controls.target.copy(vec('look', o.look ?? [0, 1, 0])); controls.update();
  if (q.get('ground') !== '0' && o.ground !== false) {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x8d8a83, roughness: 0.95 })); g.receiveShadow = true; scene.add(g);
  }
  const ticks: ((dt: number, t: number) => void)[] = [];
  let t = 0, last = performance.now(), manual = q.has('t');
  const frame = (dt: number) => { t += dt; for (const f of ticks) f(dt, t); env.shadowRadius = Math.max(12, camera.position.distanceTo(controls.target) * 1.1); env.update(t, controls.target, renderer); renderer.render(scene, camera); };
  addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });
  return {
    q, renderer, scene, env, camera, controls,
    onTick(f: (dt: number, t: number) => void) { ticks.push(f); },
    /** with ?t=SECONDS the stage advances to that instant and freezes (deterministic screenshots) */
    ready() {
      if (manual) { const T = Number(q.get('t')); frame(0); frame(T); frame(0); (window as never as { __ready: boolean }).__ready = true; return; }
      let n = 0;
      renderer.setAnimationLoop(() => { const now = performance.now(); frame(Math.min(0.1, (now - last) / 1000)); last = now; if (++n === 3) (window as never as { __ready: boolean }).__ready = true; });
    },
  };
}
