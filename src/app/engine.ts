/** Renderer, main loop, light, and automatic picture quality. */
import * as THREE from 'three';
import type { Quality } from '../contracts';
import { G, Env } from '../core/env';
import { clamp } from '../core/math';

const DPR: Record<Quality, number> = { low: 1, medium: 1.25, high: 1.6, ultra: 2 };
const SHADOW: Record<Quality, number> = { low: 1024, medium: 2048, high: 2048, ultra: 4096 };

export class Engine {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(45, 1, 0.3, 60000); env: Env; quality: Quality; auto = true;
  time = 0; private last = 0; private scale = 1; private slow = 0; private fast = 0; private w = 0; private h = 0; private insets = { top: 0, right: 0, bottom: 0, left: 0 }; private off = new THREE.Vector2(); private shift = new THREE.Vector2(); onQuality?: (q: Quality) => void;
  constructor(readonly canvas: HTMLCanvasElement, private frame: (dt: number) => void, quality?: Quality) {
    this.quality = quality ?? guess(); this.auto = !quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, reversedDepthBuffer: true, powerPreference: 'high-performance', preserveDrawingBuffer: new URLSearchParams(location.search).has('shot') });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.info.autoReset = false;
    this.env = new Env(this.scene, { lat: 41, lon: 29, tz: 2, shadowMap: SHADOW[this.quality] }); this.resize(); new ResizeObserver(() => this.resize()).observe(canvas.parentElement!);
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); setTimeout(() => location.reload(), 800); });
  }
  /** new place on Earth: same clock, other sun */
  relocate(lat: number, lon: number) { const h = this.env.hour; this.scene.remove(this.env.group); this.env.sun.shadow.dispose(); this.env = new Env(this.scene, { lat, lon, tz: lon / 15, shadowMap: SHADOW[this.quality] }); this.env.setHour(h); }
  start() { this.renderer.setAnimationLoop((t) => this.tick(t)); }
  setQuality(q: Quality | 'auto') { this.auto = q === 'auto'; const n = q === 'auto' ? guess() : q; if (n !== this.quality) { this.quality = n; const s = this.env.sun.shadow; if (s.mapSize.x !== SHADOW[n]) { s.mapSize.set(SHADOW[n], SHADOW[n]); s.map?.dispose(); s.map = null as never; } this.onQuality?.(n); } this.scale = 1; this.resize(); }
  setInsets(i: { top: number; right: number; bottom: number; left: number }) { this.insets = i; }
  get size() { return { w: this.w, h: this.h }; }
  resize() { const p = this.canvas.parentElement!; this.w = Math.max(1, p.clientWidth); this.h = Math.max(1, p.clientHeight); this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR[this.quality]) * this.scale); this.renderer.setSize(this.w, this.h, false); this.camera.aspect = this.w / this.h; this.camera.updateProjectionMatrix(); }

  private tick(now: number) {
    const raw = (now - this.last) / 1000, dt = clamp(raw, 0, 0.1); this.last = now; this.time += dt; this.renderer.info.reset(); this.frame(dt);
    // keep the subject in the middle of what the panels leave free
    const i = this.insets, tx = (i.right - i.left) / 2, ty = (i.bottom - i.top) / 2; this.off.lerp(this.shift.set(tx, ty), Math.min(1, dt * 5)); if (this.off.lengthSq() > 1) this.camera.setViewOffset(this.w, this.h, this.off.x, this.off.y, this.w, this.h); else if (this.camera.view?.enabled) this.camera.clearViewOffset();
    this.renderer.render(this.scene, this.camera);
    if (raw > 0.001 && raw < 0.5 && !document.hidden) this.adapt(raw);
  }
  /** resolution first, then the quality level */
  private adapt(dt: number) {
    if (!this.auto) return; if (dt > 1 / 34) { this.slow += dt; this.fast = 0; } else if (dt < 1 / 52) { this.fast += dt; this.slow = Math.max(0, this.slow - dt * 2); } else { this.slow = Math.max(0, this.slow - dt); this.fast = 0; }
    if (this.slow > 1.6) { this.slow = 0; if (this.scale > 0.66) { this.scale *= 0.85; this.resize(); } else { const o: Quality[] = ['low', 'medium', 'high', 'ultra'], k = o.indexOf(this.quality); if (k > 0) { this.quality = o[k - 1]; this.scale = 0.9; this.resize(); this.onQuality?.(this.quality); } } }
    if (this.fast > 12 && this.scale < 1) { this.fast = 0; this.scale = Math.min(1, this.scale * 1.12); this.resize(); }
  }
  setCutaway(p: THREE.Vector3 | null, k = 1) { if (p) G.gFocus.set([p.x, p.y, p.z, k]); else G.gFocus[3] = 0; }
}
function guess(): Quality { const touch = matchMedia('(pointer: coarse)').matches, cores = navigator.hardwareConcurrency || 4, mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8; return touch ? (cores >= 8 && mem >= 6 ? 'medium' : 'low') : cores >= 8 ? 'high' : 'medium'; }
