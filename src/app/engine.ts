/** Renderer, main loop, light, and automatic picture quality. */
import * as THREE from 'three';
import type { Quality } from '../contracts';
import { G, Env } from '../core/env';
import { clamp } from '../core/math';
import { clockOffset } from '../core/zone';
import { detail } from '../world/detail';
import { device } from './device';
import { ceiling, guess, Pacer, pixelRatio } from './pace';
import { Warmup } from './warmup';

/** for tests: what a browser without EXT_clip_control sees */
const FLAT = /[?&]flat\b/.test(location.search);
const SHADOW: Record<Quality, number> = { low: 1024, medium: 2048, high: 2048, ultra: 4096 };
/** how far fine geometry reaches, see world/detail.ts */
const DETAIL: Record<Quality, number> = { low: 0.5, medium: 0.75, high: 1, ultra: 1.6 };

export class Engine {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(45, 1, 0.3, 60000); env: Env; quality: Quality; auto = true;
  time = 0; private last = 0; private pace: Pacer; private warmup: Warmup; private w = 0; private h = 0; private insets = { top: 0, right: 0, bottom: 0, left: 0 }; private off = new THREE.Vector2(); private shift = new THREE.Vector2(); onQuality?: (q: Quality) => void; /** a lost context is back, but empty */ onRestored?: () => void; /** it did not come back */ onLost?: () => void;
  constructor(readonly canvas: HTMLCanvasElement, private frame: (dt: number) => void, quality?: Quality) {
    this.quality = quality ?? guess(device); this.auto = !quality; this.pace = new Pacer(this.quality, ceiling(device));
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, reversedDepthBuffer: !FLAT, powerPreference: 'high-performance', preserveDrawingBuffer: new URLSearchParams(location.search).has('shot') });
    this.flat = FLAT || !this.renderer.capabilities.reversedDepthBuffer; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.toneMapping = THREE.NeutralToneMapping; this.renderer.info.autoReset = false; this.renderer.debug.checkShaderErrors = /shot=1(?!.*fast)/.test(location.search); // reading the log of every program costs a round trip to the graphics process
    this.warmup = new Warmup(this.renderer, this.scene, this.camera);
    this.env = new Env(this.scene, { lat: 41, lon: 29, tz: 2, shadowMap: SHADOW[this.quality] }); this.resize(); new ResizeObserver(() => { this.resize(); if (this.last) this.renderer.render(this.scene, this.camera); }).observe(canvas.parentElement!);
    // phones take the graphics memory away from pages in the background; three.js uploads everything again when it comes back
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = window.setTimeout(() => this.onLost?.(), 6000); });
    canvas.addEventListener('webglcontextrestored', () => { clearTimeout(this.lost); this.warmup.reset(); this.onRestored?.(); this.calm(); this.resize(); });
    document.addEventListener('visibilitychange', () => this.calm());
  }
  private lost = 0;
  /** shaders on their way; what needs them is not in the picture yet */
  get compiling() { return this.warmup.pending; }
  /** resolves when everything new can be drawn, or after `ms`: vehicle and traveller should not pop up after the start */
  async compiled(ms: number) { const t = performance.now(); do await new Promise((r) => setTimeout(r, 60)); while (this.compiling && performance.now() - t < ms); }
  /** new place on Earth: same clock, other sun */
  relocate(lat: number, lon: number, country?: string) { const h = this.env.hour; this.env.dispose(); this.scene.remove(this.env.group); this.env = new Env(this.scene, { lat, lon, tz: clockOffset(country, lat, lon), day: lat < -36 ? 322 : undefined /* late spring there as well: in May the morning is still dark in Ushuaia */, shadowMap: SHADOW[this.quality] }); this.env.setHour(h); }
  start() { this.renderer.setAnimationLoop((t) => this.tick(t)); }
  setQuality(q: Quality | 'auto') { this.auto = q === 'auto'; this.level(q === 'auto' ? guess(device) : q); this.pace.reset(this.quality); this.resize(); }
  private level(n: Quality) { if (n === this.quality) return; this.quality = n; const s = this.env.sun.shadow; if (s.mapSize.x !== SHADOW[n]) { s.mapSize.set(SHADOW[n], SHADOW[n]); s.map?.dispose(); s.map = null as never; } this.onQuality?.(n); }
  setInsets(i: { top: number; right: number; bottom: number; left: number }) { this.insets = i; }
  /** what the panels leave free, in units of the canvas height */
  get view() { const i = this.insets, H = this.h || 1; return { w: Math.max(0.3, (this.w - i.left - i.right) / H), h: Math.max(0.3, (H - i.top - i.bottom) / H) }; }
  get size() { return { w: this.w, h: this.h }; }
  private ratio = 0;
  resize() { const p = this.canvas.parentElement!; this.w = Math.max(1, p.clientWidth); this.h = Math.max(1, p.clientHeight); this.ratio = window.devicePixelRatio; this.renderer.setPixelRatio(pixelRatio(this.quality, window.devicePixelRatio, this.w, this.h) * this.pace.scale); this.renderer.setSize(this.w, this.h, false); this.camera.aspect = this.w / this.h; this.camera.updateProjectionMatrix(); }

  private tick(now: number) {
    const raw = (now - this.last) / 1000, dt = clamp(raw, 0, 0.1); this.last = now; this.time += dt; this.renderer.info.reset(); this.frame(dt); if (this.flat) this.shallow();
    // keep the subject in the middle of what the panels leave free
    const i = this.insets, tx = (i.right - i.left) / 2, ty = (i.bottom - i.top) / 2; this.off.lerp(this.shift.set(tx, ty), Math.min(1, dt * 5)); if (this.off.lengthSq() > 1) this.camera.setViewOffset(this.w, this.h, this.off.x, this.off.y, this.w, this.h); else if (this.camera.view?.enabled) this.camera.clearViewOffset();
    if (window.devicePixelRatio !== this.ratio) { this.resize(); this.calm(); } // another screen or browser zoom: the element can keep its size, so the observer stays silent
    if (raw > 0.001 && raw < 0.5 && !document.hidden) this.adapt(raw, now / 1000); // before the picture: a new size empties the canvas
    this.warmup.update(); { const s = this.env.sun, p = s.target.position; detail.k = DETAIL[this.quality]; detail.shadow = s.shadow.mapSize.x; detail.x = p.x; detail.y = p.y; detail.z = p.z; detail.r = s.shadow.camera.right; } this.renderer.render(this.scene, this.camera);
  }
  /** without the reversed depth buffer (Safari) far things would flicker through each other: the near plane keeps a little more distance */
  private flat = false;
  private shallow() { const c = this.camera; c.near = c.near < 0.1 ? 0.15 : Math.max(0.35, c.near * 2.5); c.updateProjectionMatrix(); }
  /** loading, a new city or a tab that comes back say nothing about the speed of the device */
  calm(ms = 4000) { this.pace.calm(performance.now() / 1000, ms / 1000); }
  private adapt(dt: number, now: number) { if (!this.auto) return; const c = this.pace.step(dt, now); if (!c) return; this.level(this.pace.level); this.resize(); }
  setCutaway(p: THREE.Vector3 | null, k = 1, cabin = false /* the camera stands among passengers */) { if (p) G.gFocus.set([p.x, p.y, p.z, k]); else G.gFocus[3] = cabin ? -1 : 0; }
}
