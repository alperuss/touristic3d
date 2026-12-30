/** Talks to the land worker. Falls back to synchronous calls where workers are missing or fail to start. */
import * as THREE from 'three';
import { forget } from '../../world/detail';
import { halves } from '../kit';
import { JOBS, type Jobs } from './jobs';
import type { LandMesh } from './pen';

type Open = { ok: (v: unknown) => void; bad: (e: Error) => void; local: () => unknown; lane: number };
/** two workers, so that a whole block or the far hills never hold up the cells right in front of the visitor */
const workers: (Worker | null | undefined)[] = [undefined, undefined], open = new Map<number, Open>(); let next = 1;
function start(lane: number): Worker | null {
  const had = workers[lane]; if (had !== undefined) return had; if (typeof Worker === 'undefined') return (workers[lane] = null);
  try {
    const w = (workers[lane] = new Worker(new URL('./land.worker.ts', import.meta.url), { type: 'module' }));
    w.onmessage = (e: MessageEvent<{ id: number; data?: unknown; error?: string }>) => { const p = open.get(e.data.id); if (!p) return; open.delete(e.data.id); if (e.data.error) p.bad(new Error(e.data.error)); else p.ok(e.data.data); };
    w.onerror = () => { w.terminate(); workers[lane] = null; for (const [id, p] of open) if (p.lane === lane) { open.delete(id); Promise.resolve().then(p.local).then(p.ok, p.bad); } };
  } catch { workers[lane] = null; }
  return workers[lane] ?? null;
}
/** the workers are up before the first city asks for them */
export function wake(): void { start(1); start(0); }
export function run<K extends keyof Jobs>(job: K, ...args: Parameters<Jobs[K]>): Promise<Awaited<ReturnType<Jobs[K]>>> {
  const lane = job === 'cell' || job === 'water' ? 0 : 1, local = () => (JOBS[job] as (...a: unknown[]) => unknown)(...args), w = start(lane); if (!w) return Promise.resolve().then(local) as Promise<Awaited<ReturnType<Jobs[K]>>>;
  return new Promise((ok, bad) => { const id = next++; open.set(id, { ok: ok as (v: unknown) => void, bad, local, lane }); w.postMessage({ id, job, args }); });
}
/** the vertex format of the one material; the arrays go as soon as the graphics card has them */
export function geometryOf(m: LandMesh, keep = false): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(m.color, 4, true)); g.setAttribute('aE', halves(m.aE)); g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingBox(); g.boundingSphere = g.boundingBox!.getBoundingSphere(new THREE.Sphere()); return keep ? g : forget(g);
}
