/** Talks to the geometry worker. Falls back to synchronous calls where workers are missing or fail to start. */
import * as THREE from 'three';
import { forget } from '../detail';
import { JOBS, type Cut, type Jobs } from './jobs';
import type { MeshData } from './mesh';

type Open = { ok: (v: unknown) => void; bad: (e: Error) => void; local: () => unknown; lane: number };
/** two workers, so that a whole block or a far tile never holds up the cells right in front of the visitor */
const workers: (Worker | null | undefined)[] = [undefined, undefined], open = new Map<number, Open>(); let next = 1;
function start(lane: number): Worker | null {
  const had = workers[lane]; if (had !== undefined) return had; if (typeof Worker === 'undefined') return (workers[lane] = null);
  try {
    const w = (workers[lane] = new Worker(new URL('./ground.worker.ts', import.meta.url), { type: 'module' }));
    w.onmessage = (e: MessageEvent<{ id: number; data?: unknown; error?: string }>) => { const p = open.get(e.data.id); if (!p) return; open.delete(e.data.id); if (e.data.error) p.bad(new Error(e.data.error)); else p.ok(e.data.data); };
    w.onerror = () => { w.terminate(); workers[lane] = null; for (const [id, p] of open) if (p.lane === lane) { open.delete(id); Promise.resolve().then(p.local).then(p.ok, p.bad); } };
  } catch { workers[lane] = null; }
  return workers[lane] ?? null;
}
export function run<K extends keyof Jobs>(job: K, ...args: Parameters<Jobs[K]>): Promise<Awaited<ReturnType<Jobs[K]>>> {
  const lane = job === 'cell' || job === 'far' ? 0 : 1, local = () => (JOBS[job] as (...a: unknown[]) => unknown)(...args), w = start(lane); if (!w) return Promise.resolve().then(local) as Promise<Awaited<ReturnType<Jobs[K]>>>;
  return new Promise((ok, bad) => { const id = next++; open.set(id, { ok: ok as (v: unknown) => void, bad, local, lane }); w.postMessage({ id, job, args }); });
}
/** MeshData -> BufferGeometry with the attribute names all ground materials expect; the arrays go as soon as the graphics card has them */
export function geometryOf(m: MeshData): THREE.BufferGeometry {
  const g = vertices(m); g.setIndex(new THREE.BufferAttribute(m.position.length / 3 < 65536 && m.index instanceof Uint32Array ? Uint16Array.from(m.index) : m.index, 1)); if (m.cuts) g.setDrawRange(0, m.cuts[1]); g.computeBoundingBox(); g.computeBoundingSphere(); return forget(g);
}
function vertices(m: MeshData) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 4, true)); g.setAttribute('aInfo', new THREE.BufferAttribute(m.info, 4)); g.setAttribute('aUv', new THREE.BufferAttribute(m.uv, 2)); return g; }
/** the squares of a block mesh: all share its vertices */
export function geometriesOf(c: Cut): { geo: THREE.BufferGeometry; cuts: number[] }[] {
  const all = vertices(c.mesh); return c.parts.map((p) => { const g = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(all.attributes)) g.setAttribute(k, a); g.setIndex(new THREE.BufferAttribute(p.index, 1)); g.setDrawRange(0, p.cuts[1]); g.boundingBox = new THREE.Box3(new THREE.Vector3(...p.box.slice(0, 3)), new THREE.Vector3(...p.box.slice(3))); g.boundingSphere = g.boundingBox.getBoundingSphere(new THREE.Sphere()); return { geo: forget(g), cuts: p.cuts }; });
}
