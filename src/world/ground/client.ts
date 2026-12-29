/** Talks to the geometry worker. Falls back to synchronous calls where workers are missing or fail to start. */
import * as THREE from 'three';
import { JOBS, type Jobs } from './jobs';
import type { MeshData } from './mesh';

let worker: Worker | null | undefined, next = 1; const open = new Map<number, { ok: (v: unknown) => void; bad: (e: Error) => void; local: () => unknown }>();
function start(): Worker | null {
  if (worker !== undefined) return worker; if (typeof Worker === 'undefined') return (worker = null);
  try {
    worker = new Worker(new URL('./ground.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; data?: unknown; error?: string }>) => { const p = open.get(e.data.id); if (!p) return; open.delete(e.data.id); if (e.data.error) p.bad(new Error(e.data.error)); else p.ok(e.data.data); };
    worker.onerror = () => { worker?.terminate(); worker = null; for (const [id, p] of open) { open.delete(id); try { p.ok(p.local()); } catch (e) { p.bad(e as Error); } } };
  } catch { worker = null; }
  return worker;
}
export function run<K extends keyof Jobs>(job: K, ...args: Parameters<Jobs[K]>): Promise<Awaited<ReturnType<Jobs[K]>>> {
  const local = () => (JOBS[job] as (...a: unknown[]) => unknown)(...args), w = start(); if (!w) return Promise.resolve().then(local) as Promise<Awaited<ReturnType<Jobs[K]>>>;
  return new Promise((ok, bad) => { const id = next++; open.set(id, { ok: ok as (v: unknown) => void, bad, local }); w.postMessage({ id, job, args }); });
}
/** MeshData -> BufferGeometry with the attribute names all ground materials expect */
export function geometryOf(m: MeshData): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(m.position, 3)); g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 4, true)); g.setAttribute('aInfo', new THREE.BufferAttribute(m.info, 4)); g.setAttribute('aUv', new THREE.BufferAttribute(m.uv, 2));
  g.setIndex(new THREE.BufferAttribute(m.position.length / 3 < 65536 ? Uint16Array.from(m.index) : m.index, 1)); g.computeBoundingSphere(); return g;
}
