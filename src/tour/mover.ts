/** Who moves in the film from above: on foot an orange badge with a walking person, on a ride a small toy of the right vehicle in the colour of the line. Both keep their size on the screen, so they are found at once from any height. */
import * as THREE from 'three';
import type { Mode } from '../contracts';
import { settle, type Sheet, type Stamp } from '../app/sheet';
import { pathsOf, type IconName } from '../ui/icons';
import { brief, light } from './pins';
import type { Tour, TourFrame } from './tour';

type Rgb = readonly [number, number, number];
/** colours of a toy; LINE takes that of the line, TOP a little lighter */
const LINE: Rgb = [-1, 1, 0], TOP: Rgb = [-1, 1.16, 0.06], LOW: Rgb = [-1, 0.72, 0], GLASS: Rgb = [0.74, 0.9, 0.97], WHITE: Rgb = [0.97, 0.98, 1], GREY: Rgb = [0.34, 0.38, 0.46], LAMP: Rgb = [1, 0.92, 0.62];
class Toy {
  p: number[] = []; n: number[] = []; c: number[] = []; g: number[] = [];
  private tri(a: number[], b: number[], c: number[], na: number[], nb: number[], nc: number[], col: Rgb) { for (const [v, m] of [[a, na], [b, nb], [c, nc]]) { this.p.push(...v); this.n.push(...m); this.c.push(...col); } }
  /** a body of rounded outline: levels from below, each with its height, how far it stands back and the colour up to the next one */
  body(plan: number[][], cx: number, cz: number, levels: [number, number, Rgb][], roof: Rgb) {
    const N = plan.length, ring = (y: number, back: number) => plan.map(([x, z], i) => { const a = plan[(i + N - 1) % N], b = plan[(i + 1) % N], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return { v: [cx + x - (dz / l) * back, y, cz + z + (dx / l) * back], n: [dz / l, 0, -dx / l] }; });
    for (let j = 0; j < levels.length - 1; j++) { const A = ring(levels[j][0], levels[j][1]), B = ring(levels[j + 1][0], levels[j + 1][1]), lean = (levels[j + 1][1] - levels[j][1]) / Math.max(0.01, levels[j + 1][0] - levels[j][0]); for (let i = 0; i < N; i++) { const k = (i + 1) % N, m = (q: number[]) => { const l = Math.hypot(1, lean); return [q[0] / l, lean / l, q[2] / l]; }; this.tri(A[i].v, B[k].v, A[k].v, m(A[i].n), m(A[k].n), m(A[k].n), levels[j][2]); this.tri(A[i].v, B[i].v, B[k].v, m(A[i].n), m(A[i].n), m(A[k].n), levels[j][2]); } }
    const T = ring(levels[levels.length - 1][0], levels[levels.length - 1][1]), up = [0, 1, 0]; for (let i = 1; i < N - 1; i++) this.tri(T[0].v, T[i + 1].v, T[i].v, up, up, up, roof); return this;
  }
  box(w: number, h: number, l: number, x: number, y: number, z: number, c: Rgb) { return this.body(round(w, l, 0.04), x, z, [[y, 0, c], [y + h, 0, c]], c); }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('paint', new THREE.Float32BufferAttribute(this.c, 3)); return g; }
}
/** outline w wide and l long with round corners, front at -z */
function round(w: number, l: number, r: number, nose = r): number[][] { const o: number[][] = []; for (const [sx, sz, a0] of [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]] as const) { const q = sz < 0 ? nose : r; for (let i = 0; i <= 3; i++) { const a = ((a0 + i * 30) * Math.PI) / 180; o.push([sx * (w / 2 - r) + Math.cos(a) * r, sz * (l / 2 - q) + Math.sin(a) * q]); } } return o; }
/** Units: as wide as a tram is 1. Pieces follow each other on the line like coaches. */
interface Kind { parts: { g: THREE.BufferGeometry; z: number; half: number }[]; /** pixels of one unit */ px: number; long: number }
const made = new Map<string, Kind>();
function kindOf(mode: Mode | undefined): Kind {
  const key = mode === 'trolleybus' ? 'bus' : mode ?? 'bus', was = made.get(key); if (was) return was; const car = (w: number, l: number, nose = 0.34, tall = 1.2) => { const t = new Toy().body(round(w, l, 0.16, nose), 0, 0, [[0, 0.08, GREY], [0.12, 0, LINE], [0.46 * tall, 0, GLASS], [0.84 * tall, 0.03, LINE], [0.96 * tall, 0.12, TOP]], TOP), n = Math.round(l / 0.55); for (let i = 1; i < n; i++) t.box(w + 0.012, 0.39 * tall, 0.075, 0, 0.455 * tall, -l / 2 + (l * i) / n, LINE); return t; }; /* posts between the windows */
  const lamps = (t: Toy, w: number, z: number) => { for (const s of [-1, 1]) t.box(0.17, 0.11, 0.05, s * w, 0.24, z, LAMP); return t; }; let k: Kind;
  if (key === 'taxi') { const t = new Toy().body(round(1.02, 2.1, 0.22, 0.34), 0, 0, [[0.04, 0.1, GREY], [0.16, 0, LINE], [0.5, 0.05, LINE]], TOP).body(round(0.86, 1.15, 0.2), 0, 0.12, [[0.5, 0, GLASS], [0.8, 0.12, LINE], [0.84, 0.16, TOP]], TOP).box(0.44, 0.17, 0.2, 0, 0.84, 0.06, WHITE); k = { parts: [{ g: lamps(t, 0.32, -1.04).geometry(), z: 0, half: 1.05 }], px: 34, long: 2.1 }; }
  else if (key === 'bus') { const t = car(1, 2.75, 0.2, 1.24).box(0.5, 0.07, 0.62, 0, 1.18, 0.62, WHITE).box(0.42, 0.05, 0.42, 0, 1.18, -0.55, WHITE); k = { parts: [{ g: lamps(t, 0.33, -1.37).geometry(), z: 0, half: 1.37 }], px: 32, long: 2.75 }; }
  else if (key === 'ferry') { const hull = [[0, -2.1], [0.42, -1.45], [0.62, -0.7], [0.66, 0.4], [0.6, 1.35], [0.38, 1.6], [-0.38, 1.6], [-0.6, 1.35], [-0.66, 0.4], [-0.62, -0.7], [-0.42, -1.45]], t = new Toy().body(hull, 0, 0, [[0, 0.14, LINE], [0.24, 0.03, WHITE], [0.42, 0, WHITE]], [0.86, 0.8, 0.7]).body(round(0.94, 2.1, 0.2, 0.4), 0, 0.18, [[0.42, 0, WHITE], [0.52, 0, GLASS], [0.7, 0, WHITE], [0.78, 0, WHITE]], WHITE).body(round(0.7, 1.1, 0.16, 0.3), 0, -0.1, [[0.78, 0, GLASS], [0.98, 0.02, WHITE], [1.04, 0.04, WHITE]], WHITE).body(round(0.34, 0.42, 0.14), 0, 0.62, [[0.78, 0, LINE], [1.3, 0.03, LOW], [1.4, 0.03, LOW]], GREY); k = { parts: [{ g: t.geometry(), z: 0, half: 1.8 }], px: 31, long: 3.7 }; }
  else { const n = key === 'funicular' ? 1 : 2, rail = key === 'tram' || key === 'funicular', l = 1.95, parts: Kind['parts'] = []; for (let i = 0; i < n; i++) { const t = car(1, l, rail ? 0.5 : 0.3), front = i === 0; if (rail) { if (front) t.box(0.7, 0.05, 0.09, 0, 1.36, 0.3, GREY).box(0.07, 0.24, 0.07, 0, 1.13, 0.3, GREY); t.box(0.1, 0.03, l * 0.7, 0.26, 1.14, 0, WHITE).box(0.1, 0.03, l * 0.7, -0.26, 1.14, 0, WHITE); } else t.box(0.2, 0.05, l * 0.72, 0, 1.13, 0, WHITE); if (front) lamps(t, 0.3, -l / 2 - 0.0); let g = t.geometry(); if (!front) { g = t.geometry(); g.rotateY(Math.PI); } parts.push({ g, z: (i - (n - 1) / 2) * (l + 0.06), half: l / 2 }); } k = { parts, px: 31, long: n * l }; }
  made.set(key, k); return k;
}

export class Mover {
  readonly object = new THREE.Group(); /** what it covers on the screen: x0, y0, x1, y1 */ box: number[] | null = null; private pics: Partial<Record<'walker' | 'mirror' | 'nose' | 'ring' | 'tag', Stamp>> = {}; /** what the sheet shows of it: middle, how large the walker is, where his nose points, whether something is being done there, pixels from the middle up to the tag */ private flat = { x: 0, y: 0, foot: 0, nose: NaN, busy: false, tag: 0, size: 1, px: NaN, py: NaN }; private sign = { color: '#1746cc', ref: '', mode: 'bus' as IconName }; private tagKey = ''; private toy = new THREE.Group(); private line = { value: new THREE.Color() }; private skin: THREE.ShaderMaterial; private rim: THREE.ShaderMaterial; private grow = { value: 0 }; private kind: Kind | null = null; private mirrored = false; private time = 0;
  private a = { x: 0, y: 0, z: 0 }; private b = { x: 0, y: 0, z: 0 }; private v = new THREE.Vector3(); private w = new THREE.Vector3();
  /** nothing to see: with these in the scene the shaders are ready before the first ride */
  warm(): THREE.Object3D[] { return [this.rim, this.skin].map((m) => { const o = new THREE.Mesh(new Toy().box(0, 0, 0, 0, 0, 0, WHITE).geometry(), m); o.frustumCulled = false; return o; }); }
  constructor() {
    const mat = (rim: boolean) => new THREE.ShaderMaterial({ transparent: true, depthTest: !rim, depthWrite: !rim, side: rim ? THREE.DoubleSide : THREE.FrontSide, uniforms: { uLine: this.line, uGrow: rim ? this.grow : { value: 0 }, uRim: { value: rim ? 1 : 0 } },
      vertexShader: /* glsl */`attribute vec3 paint; uniform vec3 uLine; uniform float uGrow; varying vec3 vC; void main(){ vec3 n = normalize( mat3( modelMatrix ) * normal ); vC = paint.x < 0.0 ? mix( uLine * paint.y, vec3( 1.0 ), paint.z ) : pow( paint, vec3( 2.2 ) ); vC *= 0.66 + 0.24 * max( n.y, 0.0 ) + 0.26 * max( dot( n, normalize( vec3( -0.5, 0.6, 0.45 ) ) ), 0.0 ); gl_Position = projectionMatrix * modelViewMatrix * vec4( position + vec3( normal.x, normal.y * 0.7, normal.z ) * uGrow, 1.0 ); }`,
      fragmentShader: /* glsl */`uniform float uRim; varying vec3 vC; void main(){ gl_FragColor = vec4( mix( min( vC, vec3( 1.0 ) ), vec3( 1.0 ), uRim ), 1.0 );
        #include <colorspace_fragment>
        }` });
    this.skin = mat(false); this.rim = mat(true); this.object.add(this.toy); this.object.visible = false; this.object.name = 'mover';
  }
  private build(mode: Mode | undefined, color: string, ref: string) {
    const kind = kindOf(mode), key = `${mode}|${color}|${ref}`; if (this.tagKey === key) return; this.tagKey = key; this.kind = kind; this.line.value.set(color); this.toy.clear();
    // drawn last, on a clean depth: no house cuts it, and it still hides its own far side
    kind.parts.forEach((p, i) => { const o = new THREE.Mesh(p.g, this.rim), q = new THREE.Mesh(p.g, this.skin); o.renderOrder = 55; q.renderOrder = 56; o.frustumCulled = q.frustumCulled = false; if (!i) q.onBeforeRender = (r) => r.clearDepth(); const g = new THREE.Group(); g.add(o, q); this.toy.add(g); });
    this.sign = { color, ref: brief(ref), mode: (mode ?? 'bus') as IconName }; this.pics.tag = undefined;
  }
  /** below everything else that is written: a soft pulse where something is to be done */
  glow(ink: Sheet) { const f = this.flat; if (!this.object.visible || !f.busy || f.foot < 0.02) return; if (ink.old(this.pics.ring)) this.pics.ring = ink.stamp(128, 128, 64, 64, (x) => { const g = x.createRadialGradient(64, 64, 30, 64, 64, 62); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.8, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); }); for (const o of [0, 0.5]) { const t = (this.time / 1.7 + o) % 1; ink.put(this.pics.ring!, f.x, f.y, (1 - t) * 0.85 * f.foot, 0, ((46 + t * 70) * f.size) / 128); } }
  /** the walker; the toy of a ride is drawn in the city */
  draw(ink: Sheet) {
    const f = this.flat, r = ink.ratio, z = f.size; if (!this.object.visible) { f.px = NaN; return; } f.px = settle(f.px, f.x * r); f.py = settle(f.py, f.y * r); const x = f.px / r, y = f.py / r;
    if (!Number.isNaN(f.nose)) { if (ink.old(this.pics.nose)) this.pics.nose = ink.stamp(80 * z, 80 * z, 40 * z, 40 * z, (c) => { c.scale(z, z); c.translate(40, 40); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(-15, -20); c.lineTo(0, -38); c.lineTo(15, -20); c.fill(); c.fillStyle = '#ee6a17'; c.beginPath(); c.moveTo(-10, -21); c.lineTo(0, -33); c.lineTo(10, -21); c.fill(); }, 1.5); ink.put(this.pics.nose!, x, y, 1, f.nose); }
    const who = this.mirrored ? 'mirror' : 'walker'; if (f.foot > 0.02) { if (ink.old(this.pics[who])) this.pics[who] = ink.stamp(64 * z, 64 * z, 32 * z, 32 * z, (c, q) => { c.scale(z, z); c.translate(32, 32); c.shadowColor = 'rgba(11,27,77,.4)'; c.shadowBlur = 3.4 * q; c.shadowOffsetY = q; c.fillStyle = '#fff'; c.beginPath(); c.arc(0, 0, 23.5, 0, 7); c.fill(); c.shadowColor = 'transparent'; c.fillStyle = '#ee6a17'; c.beginPath(); c.arc(0, 0, 20.5, 0, 7); c.fill(); if (this.mirrored) c.scale(-1, 1); glyph(c, 'walk', 31); }); ink.put(this.pics[who]!, x, y, 1, 0, f.foot > 0.995 ? 1 : f.foot); }
  }
  /** what it will cover in another picture: about as much as now, around the place where it is then */
  foresee(f: TourFrame, m: ArrayLike<number>, W: number, H: number, out: number[][]) { const b = this.box, y = f.y + 3, w = m[3] * f.x + m[7] * y + m[11] * f.z + m[15]; if (!b || w < 1) return; const x = ((m[0] * f.x + m[4] * y + m[8] * f.z + m[12]) / w * 0.5 + 0.5) * W - this.flat.x, z = (0.5 - ((m[1] * f.x + m[5] * y + m[9] * f.z + m[13]) / w) * 0.5) * H - this.flat.y; out.push([b[0] + x, b[1] + z, b[2] + x, b[3] + z]); }
  /** pictogram and number of the line above the toy, on top of everything */
  label(ink: Sheet) { const f = this.flat; if (!this.object.visible || !f.tag) return; if (ink.old(this.pics.tag)) this.pics.tag = this.board(ink, f.size); ink.put(this.pics.tag!, f.px / ink.ratio, f.py / ink.ratio - Math.round(f.tag * ink.ratio) / ink.ratio); }
  private board(ink: Sheet, z: number): Stamp {
    const { color, ref: text, mode } = this.sign, dark = light(color), font = '700 15px "T3D Text", "Noto Sans", system-ui, sans-serif', probe = document.createElement('canvas').getContext('2d')!; probe.font = font; const w = Math.ceil(34 + (text ? probe.measureText(text).width + 5 : 0)), h = 28;
    return ink.stamp((w + 16) * z, (h + 16) * z, (w / 2 + 8) * z, (h / 2 + 8) * z, (x, r) => { x.scale(z, z); x.translate(8, 8); x.shadowColor = 'rgba(11,27,77,.35)'; x.shadowBlur = 2.7 * r; x.shadowOffsetY = 0.7 * r; x.fillStyle = '#fff'; x.beginPath(); x.roundRect(0, 0, w, h, 14); x.fill(); x.shadowColor = 'transparent'; x.fillStyle = color; x.beginPath(); x.roundRect(2, 2, w - 4, h - 4, 12); x.fill(); x.save(); x.translate(17, h / 2); glyph(x, mode, 18, dark ? '#0b1b4d' : '#fff'); x.restore(); if (text) { x.font = font; x.fillStyle = dark ? '#0b1b4d' : '#fff'; x.textBaseline = 'middle'; x.fillText(text, 29, h / 2 + 1); } });
  }
  /** @param legs colour and number of the line of every leg */
  update(dt: number, tour: Tour | null, f: TourFrame | null, legs: { color: string; ref?: string }[], cam: THREE.PerspectiveCamera, W: number, H: number, size = 1) {
    this.object.visible = !!tour && !!f; this.box = null; if (!tour || !f) return; this.time += dt; const leg = tour.legs[f.leg], ride = leg?.kind === 'ride', k = (2 * Math.tan((cam.fov * Math.PI) / 360)) / H, lift = 3;
    // at the stop the person goes in and the vehicle comes up, or the other way round
    const ease = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); }, there = !ride ? 0 : f.part === 'board' ? ease(0.35, 0.65, f.k) : f.part === 'off' ? 1 - ease(0.1, 0.5, f.k) : f.part === 'arrive' ? 0 : 1, foot = 1 - ease(0.2, 0.7, there);
    const at = this.v.set(f.x, f.y + lift, f.z), depth = -this.w.copy(at).applyMatrix4(cam.matrixWorldInverse).z; if (depth < 1) { this.object.visible = false; return; } const m = depth * k; /* metres of a pixel there */ this.w.copy(at).project(cam); const sx = (this.w.x * 0.5 + 0.5) * W, sy = (0.5 - this.w.y * 0.5) * H;
    this.w.set(f.x + Math.sin(f.heading) * m * 20, at.y, f.z - Math.cos(f.heading) * m * 20).project(cam); const ax = (this.w.x * 0.5 + 0.5) * W - sx, ay = (0.5 - this.w.y * 0.5) * H - sy; if (Math.abs(ax) > 3) this.mirrored = ax < 0;
    const F = this.flat; F.x = sx; F.y = sy; F.size = size; F.foot = foot; F.nose = foot > 0.6 && f.part === 'walk' ? Math.atan2(ay, ax) + Math.PI / 2 : NaN; F.busy = f.part === 'board' || f.part === 'off' || f.part === 'arrive' || (f.part === 'open' && f.f < 1.7); F.tag = 0;
    this.toy.visible = there > 0.02; let reachPx = 23 * size;
    if (ride) {
      const L = legs[f.leg]; this.build(leg.mode, L?.color ?? '#1746cc', L?.ref ?? ''); const K = this.kind!, u = K.px * size * m * there; this.grow.value = 2.6 / (K.px * size); reachPx = (K.long * K.px * size) / 2;
      K.parts.forEach((p, i) => { const g = this.toy.children[i], c = f.m - p.z * u, h = p.half * u * 0.8; tour.point(f.leg, c + h, this.a); tour.point(f.leg, c - h, this.b); const dx = this.a.x - this.b.x, dz = this.a.z - this.b.z; g.position.set((this.a.x + this.b.x) / 2, Math.max(f.y, (this.a.y + this.b.y) / 2) + lift, (this.a.z + this.b.z) / 2); g.rotation.y = -(dx * dx + dz * dz > 0.01 ? Math.atan2(dx, -dz) : f.heading); g.scale.setScalar(Math.max(u, 1e-3)); });
      if (there > 0.5 && f.part !== 'board') /* the card of the stop names the line already */ F.tag = (Math.max(24, (Math.abs(ay) / Math.max(1, Math.hypot(ax, ay))) * reachPx * 0.95 + 14) + 14) * size;
    }
    const rx = there > 0.5 ? Math.max(26, (Math.abs(ax) / Math.max(1, Math.hypot(ax, ay))) * reachPx + 14) : 26 * size, ry = there > 0.5 ? Math.max(26, (Math.abs(ay) / Math.max(1, Math.hypot(ax, ay))) * reachPx + 12) : 26 * size; this.box = [sx - rx, sy - ry - (there > 0.5 ? 34 * size : 0), sx + rx, sy + ry];
  }
}
/** a pictogram of the interface, centred */
function glyph(x: CanvasRenderingContext2D, name: IconName, px: number, color = '#fff') {
  x.save(); x.scale(px / 24, px / 24); x.translate(-12, -12); x.fillStyle = x.strokeStyle = color; x.lineWidth = 2.4; x.lineCap = x.lineJoin = 'round'; for (const p of pathsOf(name) ?? []) { const d = new Path2D(p.slice(1)); if (p[0] === 'f') x.fill(d, 'evenodd'); else x.stroke(d); } x.restore();
}
