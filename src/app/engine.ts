/** Renderer, main loop, light, and automatic picture quality. */
import * as THREE from 'three';
import type { Quality } from '../contracts';
import { G, Env } from '../core/env';
import { clamp } from '../core/math';
import { Warmup } from './warmup';

const DPR: Record<Quality, number> = { low: 1, medium: 1.25, high: 1.6, ultra: 2 };
const ORDER: Quality[] = ['low', 'medium', 'high', 'ultra'];
const SHADOW: Record<Quality, number> = { low: 1024, medium: 2048, high: 2048, ultra: 4096 };

export class Engine {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(45, 1, 0.3, 60000); env: Env; quality: Quality; auto = true;
  time = 0; private last = 0; private scale = 1; private slow = 0; private fast = 0; private warmup: Warmup; private w = 0; private h = 0; private insets = { top: 0, right: 0, bottom: 0, left: 0 }; private off = new THREE.Vector2(); private shift = new THREE.Vector2(); onQuality?: (q: Quality) => void;
  constructor(readonly canvas: HTMLCanvasElement, private frame: (dt: number) => void, quality?: Quality) {
    this.quality = quality ?? guess(); this.auto = !quality;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, reversedDepthBuffer: true, powerPreference: 'high-performance', preserveDrawingBuffer: new URLSearchParams(location.search).has('shot') });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.info.autoReset = false; this.renderer.debug.checkShaderErrors = /shot=1(?!.*fast)/.test(location.search); // reading the log of every program costs a round trip to the graphics process
    this.warmup = new Warmup(this.renderer, this.scene, this.camera);
    this.env = new Env(this.scene, { lat: 41, lon: 29, tz: 2, shadowMap: SHADOW[this.quality] }); this.resize(); new ResizeObserver(() => { this.resize(); if (this.last) this.renderer.render(this.scene, this.camera); }).observe(canvas.parentElement!);
    // phones take the graphics memory away from pages in the background; three.js uploads everything again when it comes back
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = window.setTimeout(() => location.reload(), 6000); });
    canvas.addEventListener('webglcontextrestored', () => { clearTimeout(this.lost); this.warmup.reset(); this.env.relight(); this.calm(); this.resize(); });
    document.addEventListener('visibilitychange', () => this.calm());
  }
  private lost = 0;
  /** shaders on their way; what needs them is not in the picture yet */
  get compiling() { return this.warmup.pending; }
  /** resolves when everything new can be drawn, or after `ms`: vehicle and traveller should not pop up after the start */
  async compiled(ms: number) { const t = performance.now(); do await new Promise((r) => setTimeout(r, 60)); while (this.compiling && performance.now() - t < ms); }
  /** new place on Earth: same clock, other sun */
  relocate(lat: number, lon: number) { const h = this.env.hour; this.env.dispose(); this.scene.remove(this.env.group); this.env = new Env(this.scene, { lat, lon, tz: lon / 15, shadowMap: SHADOW[this.quality] }); this.env.setHour(h); }
  start() { this.renderer.setAnimationLoop((t) => this.tick(t)); }
  setQuality(q: Quality | 'auto') { this.auto = q === 'auto'; const n = q === 'auto' ? guess() : q; if (n !== this.quality) { this.quality = n; const s = this.env.sun.shadow; if (s.mapSize.x !== SHADOW[n]) { s.mapSize.set(SHADOW[n], SHADOW[n]); s.map?.dispose(); s.map = null as never; } this.onQuality?.(n); } this.scale = 1; this.resize(); }
  setInsets(i: { top: number; right: number; bottom: number; left: number }) { this.insets = i; }
  /** what the panels leave free, in units of the canvas height */
  get view() { const i = this.insets, H = this.h || 1; return { w: Math.max(0.3, (this.w - i.left - i.right) / H), h: Math.max(0.3, (H - i.top - i.bottom) / H) }; }
  get size() { return { w: this.w, h: this.h }; }
  private ratio = 0;
  resize() { const p = this.canvas.parentElement!; this.w = Math.max(1, p.clientWidth); this.h = Math.max(1, p.clientHeight); this.ratio = window.devicePixelRatio; this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, DPR[this.quality]) * this.scale); this.renderer.setSize(this.w, this.h, false); this.camera.aspect = this.w / this.h; this.camera.updateProjectionMatrix(); }

  private tick(now: number) {
    const raw = (now - this.last) / 1000, dt = clamp(raw, 0, 0.1); this.last = now; this.time += dt; this.renderer.info.reset(); this.frame(dt);
    // keep the subject in the middle of what the panels leave free
    const i = this.insets, tx = (i.right - i.left) / 2, ty = (i.bottom - i.top) / 2; this.off.lerp(this.shift.set(tx, ty), Math.min(1, dt * 5)); if (this.off.lengthSq() > 1) this.camera.setViewOffset(this.w, this.h, this.off.x, this.off.y, this.w, this.h); else if (this.camera.view?.enabled) this.camera.clearViewOffset();
    if (window.devicePixelRatio !== this.ratio) { this.resize(); this.calm(); } // another screen or browser zoom: the element can keep its size, so the observer stays silent
    if (raw > 0.001 && raw < 0.5 && !document.hidden) this.adapt(raw); // before the picture: a new size empties the canvas
    this.warmup.update(); this.renderer.render(this.scene, this.camera);
  }
  /** loading, a new city or a tab that comes back say nothing about the speed of the device */
  calm(ms = 4000) { this.quiet = Math.max(this.quiet, performance.now() + ms); this.slow = this.fast = 0; }
  private quiet = 0; private mean = 1 / 60; private before = 0; private useless = 0; private patience = 12; private raised = -1e9;
  /**
   * Resolution first, then the quality level. Two things keep it from swinging: a step up that had to be taken back doubles the wait
   * before the next one, and a display that simply runs at 30 pictures a second (battery saver) is noticed because fewer pixels change nothing.
   */
  private adapt(dt: number) {
    if (!this.auto || performance.now() < this.quiet) return; const d = Math.min(dt, 0.12); this.mean += (d - this.mean) * Math.min(1, d / 0.8); const limit = this.useless > 1 ? 1 / 22 : 1 / 34;
    if (d > limit) { this.slow += Math.min(d, 0.06) /* one long frame is an event, not a slow device */; this.fast = 0; } else if (d < 1 / 52) { this.fast += d; this.slow = Math.max(0, this.slow - d * 2); } else { this.slow = Math.max(0, this.slow - d); this.fast = 0; }
    if (this.slow > 1.6) {
      if (this.before) { if (this.mean > this.before * 0.93) this.useless++; else this.useless = 0; } this.before = this.mean; if (this.time - this.raised < 40) { this.patience = Math.min(400, this.patience * 2); this.raised = -1e9; } const capped = this.useless > 1 && this.mean < 1 / 26;
      if (capped) { this.scale = 1; this.before = 0; } else if (this.scale > 0.66 && this.useless < 2) this.scale *= 0.85; else { const k = ORDER.indexOf(this.quality); if (k > 0) { this.quality = ORDER[k - 1]; this.scale = 0.9; this.useless = 0; this.before = 0; this.onQuality?.(this.quality); } else if (this.scale > 0.5) this.scale *= 0.85; }
      this.resize(); this.calm(2500);
    }
    if (this.fast > this.patience && this.scale < 1) { this.scale = this.scale > 0.89 ? 1 : this.scale * 1.12; this.raised = this.time; this.before = this.useless = 0; this.resize(); this.calm(1000); }
  }
  setCutaway(p: THREE.Vector3 | null, k = 1, cabin = false /* the camera stands among passengers */) { if (p) G.gFocus.set([p.x, p.y, p.z, k]); else G.gFocus[3] = cabin ? -1 : 0; }
}
function guess(): Quality { const touch = matchMedia('(pointer: coarse)').matches, cores = navigator.hardwareConcurrency || 4, mem = (navigator as { deviceMemory?: number }).deviceMemory ?? 8; return touch ? (cores >= 8 && mem >= 6 ? 'medium' : 'low') : cores >= 8 ? 'high' : 'medium'; }
