/** Renderer, main loop, light, and automatic picture quality. */
import * as THREE from 'three';
import type { Quality } from '../contracts';
import { G, Env } from '../core/env';
import { clamp } from '../core/math';
import { clockOffset } from '../core/zone';
import { detail } from '../world/detail';
import { device } from './device';
import { listen, noteLost, noteWorks, strikes } from './gpu';
import { ceiling, guess, Guard, LIMIT, Pacer, pixelRatio } from './pace';
import { Sheet } from './sheet';
import { Warmup } from './warmup';

/** for tests: what a browser without EXT_clip_control sees */
const FLAT = /[?&]flat\b/.test(location.search);
const SHADOW: Record<Quality, number> = { low: 1024, medium: 2048, high: 2048, ultra: 2048 };
/** how far fine geometry reaches, see world/detail.ts */
const DETAIL: Record<Quality, number> = { low: 0.5, medium: 0.75, high: 1, ultra: 1.6 };

export class Engine {
  readonly renderer: THREE.WebGLRenderer; readonly scene = new THREE.Scene(); readonly camera = new THREE.PerspectiveCamera(45, 1, 0.3, 60000); env: Env; /** everything that is written lies on it */ readonly sheet: Sheet; quality: Quality; auto = true;
  time = 0; private last = 0; private pace: Pacer; /** keeps every picture within its budget */ readonly guard = new Guard(); private warmup: Warmup; private w = 0; private h = 0; private insets = { top: 0, right: 0, bottom: 0, left: 0 }; private off = new THREE.Vector2(); private shift = new THREE.Vector2(); onQuality?: (q: Quality) => void; /** the graphics card gave up: let go of everything that was drawn */ onGone?: () => void; /** the context is back, but empty */ onRestored?: () => void; /** it did not come back at once */ onLate?: () => void; /** nor later */ onLost?: () => void;
  constructor(readonly canvas: HTMLCanvasElement, private frame: (dt: number) => void, quality?: Quality) {
    this.quality = quality ?? guess(device); this.auto = !quality; this.pace = new Pacer(this.quality, ceiling(device));
    const make = (antialias: boolean) => new THREE.WebGLRenderer({ canvas, antialias, reversedDepthBuffer: !FLAT, powerPreference: 'high-performance', preserveDrawingBuffer: new URLSearchParams(location.search).has('shot') });
    listen(canvas); if (device.shaky > 1) this.renderer = make(false); else try { this.renderer = make(true); } catch { this.renderer = make(false); /* smooth edges take four times the memory: rather without them than no picture. When this fails too, main.ts says so */ }
    this.flat = FLAT || !this.renderer.capabilities.reversedDepthBuffer; this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap; this.renderer.toneMapping = THREE.NoToneMapping; this.renderer.info.autoReset = false; this.renderer.debug.checkShaderErrors = /shot=1(?!.*fast)/.test(location.search); // reading the log of every program costs a round trip to the graphics process
    this.warmup = new Warmup(this.renderer, this.scene, this.camera); this.sheet = new Sheet(canvas);
    this.env = new Env(this.scene, { lat: 41, lon: 29, tz: 2, shadowMap: SHADOW[this.quality] }); this.resize(); new ResizeObserver(() => { this.resize(); if (this.last) { this.renderer.info.reset(); /* or the guard would take two pictures for one */ this.draw(0); } }).observe(canvas.parentElement!);
    // a card with too much to do, a driver that starts anew, a phone that takes the memory from pages in the background. It comes back empty, and then gets less to do
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (this.gone) return; this.gone = true; canvas.style.visibility = 'hidden'; /* the browser draws a sad face on it */ if (!document.hidden) noteLost(); /* in the background it was not our fault */ device.shaky = strikes(); this.warmup.reset(); this.sheet.clear(); this.onGone?.(); this.late = window.setTimeout(() => this.onLate?.(), 700); this.lost = window.setTimeout(() => this.onLost?.(), 8000); });
    canvas.addEventListener('webglcontextrestored', () => { clearTimeout(this.late); clearTimeout(this.lost); this.gone = false; canvas.style.visibility = ''; this.warmup.reset(); this.sheet.renew(); this.ease(); this.onRestored?.(); this.calm(8000); this.resize(); });
    this.ease();
    document.addEventListener('visibilitychange', () => this.calm());
  }
  private late = 0; private lost = 0; private proven = 0; /** no graphics card at the moment: nothing is drawn or built */ gone = false;
  /** after a failure: the lightest level, no shadows, and it never climbs by itself */
  private ease() { if (!device.shaky) return; const l = this.env.sun; this.renderer.shadowMap.enabled = l.castShadow = false; l.shadow.map?.dispose(); l.shadow.map = null as never; if (this.auto || device.shaky > 1) this.level('low'); this.pace = new Pacer(this.quality, 'low'); }
  /** shaders on their way; what needs them is not in the picture yet */
  get compiling() { return this.warmup.pending; }
  /** resolves when everything new can be drawn, or after `ms`: vehicle and traveller should not pop up after the start */
  async compiled(ms: number) { const t = performance.now(); do await new Promise((r) => setTimeout(r, 60)); while (this.compiling && performance.now() - t < ms); }
  /** new place on Earth: same clock, other sun */
  relocate(lat: number, lon: number, country?: string) { const h = this.env.hour; this.env.dispose(); this.scene.remove(this.env.group); this.env = new Env(this.scene, { lat, lon, tz: clockOffset(country, lat, lon), day: lat < -36 ? 322 : undefined /* late spring there as well: in May the morning is still dark in Ushuaia */, shadowMap: SHADOW[this.quality] }); this.env.setHour(h); this.guard.reset(); this.ease(); }
  start() { this.renderer.setAnimationLoop((t) => this.tick(t)); }
  setQuality(q: Quality | 'auto') { this.auto = q === 'auto'; this.level(q === 'auto' || device.shaky > 1 ? guess(device) : q); this.pace.reset(this.quality); this.resize(); }
  private level(n: Quality) { if (n === this.quality) return; this.quality = n; const s = this.env.sun.shadow; if (s.mapSize.x !== SHADOW[n]) { s.mapSize.set(SHADOW[n], SHADOW[n]); s.map?.dispose(); s.map = null as never; } this.onQuality?.(n); }
  setInsets(i: { top: number; right: number; bottom: number; left: number }) { this.insets = i; }
  /** what the panels leave free, in units of the canvas height */
  get view() { const i = this.insets, H = this.h || 1; return { w: Math.max(0.3, (this.w - i.left - i.right) / H), h: Math.max(0.3, (H - i.top - i.bottom) / H) }; }
  get size() { return { w: this.w, h: this.h }; }
  /** another picture instead of the city: the little scene of the start page. The city goes on being built meanwhile */ stage: { scene: THREE.Scene; camera: THREE.PerspectiveCamera; update(dt: number, w: number, h: number): void; /** its names */ write(s: Sheet): void } | null = null;
  private draw(dt: number) { const v = this.stage; if (v) { v.update(dt, this.w, this.h); this.sheet.begin(); v.write(this.sheet); } this.renderer.render(v?.scene ?? this.scene, v?.camera ?? this.camera); this.sheet.flush(); }
  private ratio = 0;
  resize() { const p = this.canvas.parentElement!; this.w = Math.max(1, p.clientWidth); this.h = Math.max(1, p.clientHeight); this.ratio = window.devicePixelRatio; this.renderer.setPixelRatio(pixelRatio(this.quality, window.devicePixelRatio, this.w, this.h, device.shaky) * this.pace.scale); this.renderer.setSize(this.w, this.h, false); this.camera.aspect = this.w / this.h; this.camera.updateProjectionMatrix(); this.sheet.resize(this.w, this.h, window.devicePixelRatio); }

  private tick(now: number) {
    if (this.gone) { this.last = now; return; } if (this.proven < 60 && ++this.proven === 60) noteWorks();
    const raw = (now - this.last) / 1000, dt = clamp(raw, 0, 0.1); this.last = now; this.time += dt; { const r = this.renderer.info.render; if (!this.stage && r.calls) this.guard.step(r.triangles, r.calls, now / 1000, dt, LIMIT[this.quality]); detail.reach = this.guard.reach; } this.renderer.info.reset();
    // keep the subject in the middle of what the panels leave free; before anything is placed, because names and pins have to lie where this very picture shows their streets
    const i = this.insets, tx = (i.right - i.left) / 2, ty = (i.bottom - i.top) / 2; this.off.lerp(this.shift.set(tx, ty), Math.min(1, dt * 5)); if (this.off.lengthSq() > 1) this.camera.setViewOffset(this.w, this.h, this.off.x, this.off.y, this.w, this.h); else if (this.camera.view?.enabled) this.camera.clearViewOffset();
    this.sheet.begin(); this.frame(dt); if (this.flat) this.shallow();
    if (window.devicePixelRatio !== this.ratio) { this.resize(); this.calm(); } // another screen or browser zoom: the element can keep its size, so the observer stays silent
    if (raw > 0.001 && raw < 0.5 && !document.hidden) this.adapt(raw, now / 1000); // before the picture: a new size empties the canvas
    this.warmup.update(); { const s = this.env.sun, p = s.target.position; detail.k = DETAIL[this.quality] * detail.reach; detail.shadow = s.shadow.mapSize.x; detail.x = p.x; detail.y = p.y; detail.z = p.z; detail.r = s.shadow.camera.right; if (detail.reach < 0.7) s.shadow.intensity = 0; /* the last way to halve a picture */ this.renderer.shadowMap.autoUpdate = !!this.stage || !s.shadow.map || (s.shadow.intensity > 0 && (detail.r < 240 || (this.odd = !this.odd))); /* from high up nobody sees that shadows are one picture old, and half of all triangles of the city are drawn for them */ } this.draw(dt);
  }
  private odd = false;
  /** without the reversed depth buffer (Safari) far things would flicker through each other: the near plane keeps a little more distance */
  private flat = false;
  private shallow() { const c = this.camera; c.near = c.near < 0.1 ? 0.15 : Math.max(0.35, c.near * 2.5); c.updateProjectionMatrix(); }
  /** loading, a new city or a tab that comes back say nothing about the speed of the device */
  calm(ms = 4000) { this.pace.calm(performance.now() / 1000, ms / 1000); }
  private adapt(dt: number, now: number) { if (!this.auto) return; const c = this.pace.step(dt, now); if (!c) return; this.level(this.pace.level); this.resize(); }
  /** @param k half width of the opening in metres */
  setCutaway(p: THREE.Vector3 | null, k = 0.62, cabin = false /* the camera stands among passengers */) { if (p) G.gFocus.set([p.x, p.y, p.z, k]); else G.gFocus[3] = cabin ? -1 : 0; }
}
