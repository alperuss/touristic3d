/** All sound is synthesised here: no samples, nothing to license. */
import type { JourneyFrame, VehicleKind } from '../contracts';
import { clamp, lerp, rng } from '../core/math';
import type { JourneyEvent } from '../journey/timeline';

interface Voice { set(speed: number, load: number, level: number): void; stop(): void }
export interface AudioScene { frame: JourneyFrame | null; pace: number; height: number /* camera above ground */; night: number; coast: number /* 0..1 */; green: number /* 0..1 trees nearby */; busy: number /* 0..1 traffic */; gulls?: number /* 0..1 share of the gulls around that are in the air */; inside: boolean /* camera is in the vehicle */; vehicleDist: number; playing: boolean }

export class CityAudio {
  private ac: AudioContext | null = null; private out!: GainNode; private bus!: GainNode; private lp!: BiquadFilterNode; private noise!: AudioBuffer; private brown!: AudioBuffer; private rnd = rng(7);
  private beds: Record<'city' | 'wind' | 'sea' | 'hall', GainNode> = {} as never; private voice: { kind: VehicleKind; v: Voice } | null = null; private stride = 0; private bird = 2; private gull = 5; private car = 3; private tail = 0; private silent = 0; private loud = false; on = true; volume = 0.8;

  /** must be called from a user gesture */
  async start() {
    if (!this.ac) {
      const C = window.AudioContext; if (!C) return; const a = (this.ac = new C()); this.out = a.createGain(); this.out.gain.value = 0; const comp = a.createDynamicsCompressor(); comp.threshold.value = -16; this.out.connect(comp).connect(a.destination);
      this.lp = a.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 16000; this.bus = a.createGain(); this.bus.connect(this.lp).connect(this.out);
      const len = a.sampleRate * 3; this.noise = a.createBuffer(1, len, a.sampleRate); this.brown = a.createBuffer(1, len, a.sampleRate); const n = this.noise.getChannelData(0), b = this.brown.getChannelData(0); let l = 0;
      for (let i = 0; i < len; i++) { n[i] = this.rnd() * 2 - 1; l = (l + 0.02 * n[i]) / 1.02; b[i] = l * 3.4; } for (let i = 0; i < 2000; i++) { const k = i / 2000; b[i] = b[i] * k + b[len - 2000 + i] * (1 - k); }
      const bed = (buf: AudioBuffer, type: BiquadFilterType, f: number, q: number, wob = 0) => { const s = a.createBufferSource(), g = a.createGain(), h = a.createBiquadFilter(); s.buffer = buf; s.loop = true; s.loopStart = 0.05; h.type = type; h.frequency.value = f; h.Q.value = q; g.gain.value = 0; s.connect(h).connect(g).connect(this.bus); s.start(); if (wob) { const o = a.createOscillator(), og = a.createGain(); o.frequency.value = wob; og.gain.value = f * 0.45; o.connect(og).connect(h.frequency); o.start(); } return g; };
      // no frames are drawn in a hidden tab, so the sound has to stop by itself
      document.addEventListener('visibilitychange', () => { if (document.hidden) void a.suspend(); else if (this.on && this.loud) void a.resume(); });
      this.beds = { city: bed(this.brown, 'lowpass', 420, 0.3), wind: bed(this.noise, 'bandpass', 420, 0.6, 0.13), sea: bed(this.noise, 'lowpass', 620, 0.2, 0.09), hall: bed(this.brown, 'bandpass', 180, 0.8) };
    }
    if (this.ac.state === 'suspended' && this.on) { this.silent = 0; await this.ac.resume(); }
  }
  setOn(v: boolean) { this.on = v; if (v && (navigator.userActivation?.hasBeenActive ?? true) /* before the first click no browser plays a sound, and making the orchestra costs a tenth of a second */) void this.start(); }

  private burst(o: { f: number; q?: number; type?: BiquadFilterType; a?: number; d: number; g: number; to?: number; at?: number }) {
    const a = this.ac!, t = a.currentTime + (o.at ?? 0), s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain(); s.buffer = this.noise; f.type = o.type ?? 'bandpass'; f.frequency.setValueAtTime(o.f, t); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.d); f.Q.value = o.q ?? 1; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.g, t + (o.a ?? 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.d);
    s.connect(f).connect(g).connect(this.bus); s.start(t, this.rnd() * 2, o.d + 0.1);
  }
  private tone(f: number, at: number, d: number, g: number, type: OscillatorType = 'sine', to?: number) { const a = this.ac!, t = a.currentTime + at, o = a.createOscillator(), e = a.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d); e.gain.setValueAtTime(0.0001, t); e.gain.linearRampToValueAtTime(g, t + 0.012); e.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(e).connect(this.bus); o.start(t); o.stop(t + d + 0.05); }

  private engine(kind: VehicleKind): Voice {
    const a = this.ac!, g = a.createGain(), f = a.createBiquadFilter(), oscs: { o: OscillatorNode; k: number; b: number }[] = []; g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 600; f.connect(g).connect(this.bus);
    const osc = (type: OscillatorType, base: number, k: number, lvl: number) => { const o = a.createOscillator(), l = a.createGain(); o.type = type; o.frequency.value = base; l.gain.value = lvl; o.connect(l).connect(f); o.start(); oscs.push({ o, k, b: base }); };
    const roll = a.createBufferSource(), rg = a.createGain(), rf = a.createBiquadFilter(); roll.buffer = this.brown; roll.loop = true; rf.type = 'lowpass'; rf.frequency.value = 500; rg.gain.value = 0; roll.connect(rf).connect(rg).connect(g); roll.start(); let clack = 0, last = a.currentTime;
    if (kind === 'bus' || kind === 'taxi') { osc('sawtooth', kind === 'bus' ? 41 : 62, 6.5, 0.11); osc('triangle', kind === 'bus' ? 82 : 124, 13, 0.1); osc('sine', 180, 74, 0.02); }
    else if (kind === 'ferry') { osc('sawtooth', 27, 2.2, 0.2); osc('triangle', 54, 4.4, 0.18); osc('sine', 81, 6, 0.06); }
    else { osc('sine', 120, 38, 0.05); osc('triangle', 240, 77, 0.018); osc('sine', 55, 2, 0.08); }
    return {
      set: (v, _load, level) => { const t = a.currentTime; for (const o of oscs) o.o.frequency.setTargetAtTime(o.b + o.k * v, t, 0.12); f.frequency.setTargetAtTime(320 + v * 60, t, 0.2); rg.gain.setTargetAtTime(clamp(v / 12, 0, 1) * (kind === 'ferry' ? 0.35 : 0.75), t, 0.2); g.gain.setTargetAtTime(level, t, 0.15); const dt = Math.min(t - last, 0.2); last = t; if (kind !== 'bus' && kind !== 'taxi' && kind !== 'ferry' && v > 2 && level > 0.02) { clack -= v * dt; if (clack < 0) { clack = 18; for (const d of [0, 0.09]) this.burst({ f: 240, q: 2, d: 0.07, g: 0.12 * level, at: d }); } } },
      stop: () => { const t = a.currentTime; g.gain.setTargetAtTime(0, t, 0.3); for (const o of oscs) o.o.stop(t + 1.5); roll.stop(t + 1.5); },
    };
  }

  event(e: JourneyEvent) {
    if (!this.ac || !this.on) return; if (e.type === 'arrive') this.tail = 3.5; // the trip stops here, the chime rings out
    if (e.type === 'tap' || e.type === 'gate') { this.tone(1245, 0, 0.09, 0.12); this.tone(1661, 0.1, 0.16, 0.12); if (e.type === 'gate') { this.burst({ f: 900, d: 0.05, g: 0.2, at: 0.35 }); this.burst({ f: 500, d: 0.09, g: 0.22, at: 0.5 }); } }
    else if (e.type === 'doorsOpen') { this.burst({ f: 3400, to: 900, d: 0.55, g: 0.12, a: 0.03, type: 'bandpass', q: 0.7 }); this.burst({ f: 160, d: 0.18, g: 0.3, at: 0.5 }); }
    else if (e.type === 'doorsClose') { for (const i of [0, 1, 2]) this.tone(880, i * 0.22, 0.12, 0.07); this.burst({ f: 1100, to: 3000, d: 0.5, g: 0.1, at: 0.55, a: 0.05, q: 0.7 }); this.burst({ f: 130, d: 0.2, g: 0.32, at: 1.1 }); }
    else if (e.type === 'press') { this.tone(988, 0, 0.5, 0.1); this.tone(784, 0.16, 0.7, 0.09); }
    else if (e.type === 'arriveStop') { this.tone(659, 0, 0.5, 0.05); this.tone(523, 0.2, 0.8, 0.05); }
    else if (e.type === 'signal') for (let i = 0; i < 9; i++) this.burst({ f: 2100, q: 8, d: 0.03, g: 0.12, at: i * 0.17 });
    else if (e.type === 'arrive') [392, 494, 587, 784, 988].forEach((f, i) => { this.tone(f, i * 0.13, 1.6 - i * 0.12, 0.085, 'triangle'); this.tone(f * 2, i * 0.13, 0.9, 0.02); });
  }
  click() { if (this.ac && this.on) this.tone(620, 0, 0.05, 0.05, 'triangle'); }

  update(dt: number, s: AudioScene) {
    const a = this.ac; if (!a) return; const t = a.currentTime, f = s.frame, live = this.on && (s.playing || this.tail > 0); this.tail -= dt; this.out.gain.setTargetAtTime(live ? this.volume : 0, t, live ? 0.15 : 0.06);
    // silence costs nothing: muted or paused, the whole graph sleeps
    this.silent = live ? 0 : this.silent + dt; if (live && !this.loud) void a.resume(); else if (this.silent > 0.6 && a.state === 'running') void a.suspend(); this.loud = live;
    const under = !!f?.underground, hi = clamp(s.height / 260, 0, 1), set = (g: GainNode, v: number) => g.gain.setTargetAtTime(v, t, 0.5);
    set(this.beds.city, under ? 0 : lerp(0.16, 0.42, s.busy) * (1 - hi * 0.75) * (1 - s.night * 0.45)); set(this.beds.wind, under ? 0 : 0.012 + hi * 0.09); set(this.beds.sea, under ? 0 : s.coast * 0.1 * (1 - hi * 0.8)); set(this.beds.hall, under ? 0.3 : 0);
    this.lp.frequency.setTargetAtTime(s.inside ? 2600 : 16000, t, 0.2);
    if (!live || !s.playing) { this.voice?.v.set(0, 0, 0); return; }
    // birds by day, gulls near the water, crickets at night
    if (!under && hi < 0.5) { this.bird -= dt * (0.25 + s.green); if (this.bird < 0) { this.bird = 1.5 + this.rnd() * 5; if (s.night < 0.4) { const b = 2600 + this.rnd() * 1800, n = 2 + Math.floor(this.rnd() * 4); for (let i = 0; i < n; i++) this.tone(b * (1 + this.rnd() * 0.2), i * 0.11, 0.08, 0.018, 'sine', b * (1.1 + this.rnd() * 0.4)); } else if (s.green > 0.3) for (let i = 0; i < 6; i++) this.tone(4300, i * 0.06, 0.04, 0.008); } this.gull -= dt * Math.max(s.coast, (s.gulls ?? 0) * 1.6); if (this.gull < 0 && s.night < 0.5) { this.gull = 4 + this.rnd() * 9; const b = 1050 + this.rnd() * 260, n = 2 + Math.floor(this.rnd() * 4); for (let i = 0; i < n; i++) { this.tone(b * 1.12, i * 0.31, 0.26, 0.016, 'triangle', b * 0.72); this.tone(b * 2.24, i * 0.31, 0.2, 0.007, 'triangle', b * 1.5); } }
      // a car passes now and then; close to the ground only
      this.car -= dt * s.busy * (1 - s.night * 0.5); if (this.car < 0 && !s.inside) { this.car = 2.5 + this.rnd() * 5; const d = 2.2 + this.rnd() * 1.6; this.burst({ f: 520 + this.rnd() * 260, to: 260, q: 0.5, a: d * 0.42, d, g: 0.05 * (1 - hi * 1.6) }); } }
    if (f && f.avatar.speed > 0 && !s.inside && (f.avatar.anim === 'walk' || f.avatar.anim.startsWith('stairs'))) { const v = Math.min(f.avatar.speed * s.pace, 6); this.stride += v * dt; const L = f.avatar.anim === 'walk' ? 0.72 + Math.max(0, v - 2) * 0.12 : 0.34; if (this.stride > L) { this.stride = 0; const g = (under ? 0.12 : 0.075) * (1 - hi); this.burst({ f: 180 + this.rnd() * 60, q: 1.2, d: 0.09, g: g * 1.6 }); this.burst({ f: 1500 + this.rnd() * 900, q: 0.7, d: 0.05, g: g * 0.5, at: 0.02 }); } }
    const v = f?.vehicle; if (this.voice && this.voice.kind !== v?.kind) { this.voice.v.stop(); this.voice = null; } if (v && !this.voice) this.voice = { kind: v.kind, v: this.engine(v.kind) };
    if (v && this.voice) { const near = s.inside ? 0.5 : 0.62 / (1 + (s.vehicleDist / 16) ** 1.6), eff = Math.min(v.speed * lerp(1, s.pace, 0.25), 24); this.voice.v.set(eff, 0, near); }
  }
}
