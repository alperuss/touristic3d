/** Things drawn into the 3D view that are not part of the city: route ribbons, pins and name plates. */
import * as THREE from 'three';
import { GLSL_GLOBALS, globalUniforms } from '../core/env';

/** a way on foot with its corners cut round, so that the dots stay round there too */
export function rounded(p: ArrayLike<number>, r = 1.3): number[] {
  const out: number[] = [], n = p.length / 3;
  for (let i = 0; i < n; i++) {
    const c = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]], to = (j: number) => { const d = [p[j * 3] - c[0], p[j * 3 + 1] - c[1], p[j * 3 + 2] - c[2]], l = Math.hypot(d[0], d[1], d[2]); return { d, l }; }; if (!i || i === n - 1) { out.push(...c); continue; }
    const a = to(i - 1), b = to(i + 1); if (Math.min(a.l, b.l) < 0.4 || (a.d[0] * b.d[0] + a.d[1] * b.d[1] + a.d[2] * b.d[2]) / (a.l * b.l) < -0.97) { out.push(...c); continue; }
    const f = Math.min(r, a.l * 0.45), g = Math.min(r, b.l * 0.45), P = c.map((v, k) => v + (a.d[k] / a.l) * f), Q = c.map((v, k) => v + (b.d[k] / b.l) * g); out.push(...P, ...c.map((v, k) => v / 2 + (P[k] + Q[k]) / 4), ...Q);
  } return out;
}
/** the colour of the way; the colours of the lines stay in the chips and badges */
export const WAY = '#39ced4';
/** The way as a cyan band: flat on the street near the camera, constant screen width farther away. Light runs along it towards the goal. Dots on foot, solid by vehicle. Behind houses it is hidden, except on maps. */
export class Ribbons {
  readonly object = new THREE.Group(); private mats: THREE.ShaderMaterial[] = []; private res = { value: new THREE.Vector2(1, 1) }; private progress = { value: -1 }; private bold = { value: 1 }; private drop = { value: 0 };
  constructor() {
    const mk = (ghost: boolean) => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: !ghost, side: THREE.DoubleSide, uniforms: { ...globalUniforms(), uRes: this.res, uDone: this.progress, uBold: this.bold, uDrop: this.drop, uGhost: { value: ghost ? 0.22 : 1 } } as never,
      vertexShader: /* glsl */`attribute vec3 prev; attribute vec3 next; attribute vec4 info; attribute vec3 tint; uniform vec2 uRes; uniform float uBold; uniform float uDrop; varying vec4 vI; varying vec3 vT; varying float vW; varying float vK; varying float vM;
        void main(){ vec4 c = projectionMatrix * viewMatrix * vec4( position, 1.0 ), a = projectionMatrix * viewMatrix * vec4( prev, 1.0 ), b = projectionMatrix * viewMatrix * vec4( next, 1.0 );
          float near = 0.05; vec2 s = c.xy / max( c.w, near ) * uRes, sa = a.w > near ? a.xy / a.w * uRes : s, sb = b.w > near ? b.xy / b.w * uRes : s; vec2 d = sb - sa; if( dot( d, d ) < 1e-4 ) d = vec2( 1.0, 0.0 ); d = normalize( d ); vec2 n = vec2( -d.y, d.x );
          float px = info.z * uBold * mix( 1.0, 1.9, clamp( 1.0 - c.w / 60.0, 0.0, 1.0 ) ); vW = px; vM = px * c.w / ( projectionMatrix[ 1 ][ 1 ] * uRes.y ); /* half the width in metres */ vec4 o = c; o.xy += n * info.x * px / uRes * c.w; vec2 h = next.xz - prev.xz; h = dot( h, h ) > 1e-6 ? normalize( h ) : vec2( 1.0, 0.0 ); vK = 1.0 - smoothstep( 12.0, 32.0, c.w );
          float near1 = 1.0 - min( 0.1, max( mix( 0.15, 1.2, smoothstep( 6.0, 30.0, c.w ) ) / max( c.w, 0.1 ), 0.012 ) ); /* a step nearer to the eye, at the same place of the picture: a kerb or a hump of the street does not cut the dots, and a house still hides them */
          vec4 q = viewMatrix * vec4( position, 1.0 ); q = projectionMatrix * vec4( q.xyz * near1, 1.0 ); o = vec4( o.xy * near1, q.zw ); q = viewMatrix * vec4( position - vec3( 0.0, uDrop * vK, 0.0 ) + vec3( h.y, 0.0, -h.x ) * info.x * ( info.w > 0.5 ? 0.27 : 0.24 ), 1.0 ); gl_Position = mix( o, projectionMatrix * vec4( q.xyz * near1, 1.0 ), vK ); vI = info; vT = tint; }`,
      fragmentShader: /* glsl */`${GLSL_GLOBALS} uniform float uDone; uniform float uGhost; varying vec4 vI; varying vec3 vT; varying float vW; varying float vK; varying float vM;
        void main(){ float e = abs( vI.x ), aa = clamp( mix( 1.5 / vW, fwidth( vI.x ) * 1.5, vK ), 0.0, 0.6 ), al = 1.0 - smoothstep( 1.0 - aa, 1.0, e ), far = 1.0 - step( 0.999, vK ); vec3 deep = vT * vec3( 0.32, 0.5, 0.55 ), c = mix( vT, deep, smoothstep( 0.45, 0.95, e ) * 0.75 );
          float L = 22.0 * exp2( ceil( max( 0.0, log2( vM * 2.2 ) ) ) * far ), u = fract( vI.y / L - gEnv.x * 0.34 ), beat = smoothstep( 0.45, 0.86, u ) * ( 1.0 - smoothstep( 0.9, 0.99, u ) ); /* a comet of light, its head towards the goal */
          if( vI.w > 0.5 ){ /* round dots, farther apart in steps as the map gets smaller */ float P = 2.6 * exp2( ceil( max( 0.0, log2( vM * 3.0 / 2.6 ) ) ) * far ), q = fract( vI.y / P ) - 0.5, r = length( vec2( q * P / mix( max( vM, 0.3 ), 0.3, vK ), vI.x ) ), R = 0.8 + 0.18 * beat; al = 1.0 - smoothstep( R - clamp( fwidth( r ) * 1.5, 0.04, 0.5 ), R, r ); c = mix( vT * vec3( 0.55, 0.8, 0.85 ), deep, smoothstep( R - 0.34, R - 0.1, r ) ); if( fwidth( vI.y ) > P * 0.4 ){ al = ( 1.0 - smoothstep( 1.0 - aa, 1.0, e ) ) * 0.9; c = vT; } }
          c = mix( c, vec3( 0.8, 1.0, 1.0 ), beat * 0.8 * ( 1.0 - smoothstep( 0.5, 1.0, e ) ) );
          al *= max( 0.22 * ( 1.0 - vK ), 1.0 - clamp( ( uDone - vI.y ) / 6.0, 0.0, 1.0 ) ); /* walked: fades behind the traveller, stays faint on the map */ al *= mix( 1.0, smoothstep( 0.3, 1.2, vI.y - uDone ), vK ); /* near the camera it begins in front of his feet */ if( uGhost < 1.0 ) al *= 1.0 - vK; /* not over the traveller himself */ gl_FragColor = vec4( c, al * uGhost ); if( gl_FragColor.a < 0.01 ) discard;
          #include <colorspace_fragment>
        }`,
    });
    this.mats = [mk(true), mk(false)];
  }
  /** arc length at which each of the lines given to set() begins */ starts: number[] = [];
  /** the faint line behind walls: for maps only. On the street it would run across the fronts */
  ghost(on: boolean, plan = false /* choosing a route: a metro line under the houses is shown like any other */) { const g = this.object.children[0]; if (g) g.visible = on; this.mats[0].uniforms.uGhost.value = plan ? 0.8 : 0.22; }
  clear() { for (const c of [...this.object.children]) { (c as THREE.Mesh).geometry.dispose(); } this.object.clear(); this.progress.value = -1; }
  /** lines: xyz.. ; dotted for walking. Arc length counts on over all lines. */
  set(lines: { pts: ArrayLike<number>; color: string; dotted: boolean; width?: number }[], lift = 0.5) {
    this.clear(); this.drop.value = Math.max(0, lift - 0.1) /* near the camera it lies on the street */; const P: number[] = [], A: number[] = [], B: number[] = [], I: number[] = [], C: number[] = [], X: number[] = []; let s = 0; const col = new THREE.Color(); this.starts = []; this.way = [];
    for (const m of lines) {
      const l = m.dotted ? { ...m, pts: rounded(m.pts) } : m, n = l.pts.length / 3; this.starts.push(s); if (n < 2) continue; col.set(l.color); const w = l.width ?? (l.dotted ? 5.5 : 6.5);
      for (let i = 0; i < n; i++) { const g = (k: number) => { k = Math.max(0, Math.min(n - 1, k)) * 3; return [l.pts[k], l.pts[k + 1] + lift, l.pts[k + 2]]; }, c = g(i), a = g(i - 1), b = g(i + 1); if (i) s += Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]); this.way.push(c[0], c[2], s, i ? 1 : 0); for (const sd of [-1, 1]) { P.push(...c); A.push(...a); B.push(...b); I.push(sd, s, w, l.dotted ? 1 : 0); C.push(col.r, col.g, col.b); } if (i) { const v = P.length / 3 - 4; X.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); } }
    }
    if (!X.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('prev', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('next', new THREE.Float32BufferAttribute(B, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(I, 4)); g.setAttribute('tint', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(X);
    this.mats.forEach((m, i) => { const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 50 + i; this.object.add(o); });
  }
  /** x, z, arc length, 1 = joined to the point before */ private way: number[] = [];
  /** arc length of the point of the lines closest to x, z, looked for within `span` metres of the guess s */
  closest(x: number, z: number, s: number, span = 30): number {
    const w = this.way; let best = 64, out = s; for (let i = 4; i < w.length; i += 4) { if (!w[i + 3] || w[i + 2] < s - span || w[i - 2] > s + span) continue; const dx = w[i] - w[i - 4], dz = w[i + 1] - w[i - 3], L = dx * dx + dz * dz || 1e-6, u = Math.min(1, Math.max(0, ((x - w[i - 4]) * dx + (z - w[i - 3]) * dz) / L)), d = (w[i - 4] + dx * u - x) ** 2 + (w[i - 3] + dz * u - z) ** 2; if (d < best - 1e-3) { best = d; out = w[i - 2] + (w[i + 2] - w[i - 2]) * u; } } return out;
  }
  /** everything before this arc length is faded out */
  setDone(s: number) { this.progress.value = s; }
  update(w: number, h: number, map = false) { this.res.value.set(w, h); this.bold.value = map ? 1.6 : 1; }
}

export interface Plate { id: string; text: string; sub?: string; x: number; y: number; z: number; prio: number; kind: 'sight' | 'stop' | 'from' | 'to' | 'street'; color?: string; /** number of the line, written on its colour */ chip?: string; /** metres beyond which it disappears */ far?: number; /** foot of a tall thing: the plate slides down it rather than leave the picture at the top */ foot?: number }
/**
 * A name on one line, or on two of about the same length when it is long; only what does not fit there either is cut. East Asian letters count twice.
 */
export function wrap(t: string, max = 24): string[] {
  const wide = (c: string) => c > '\u2e80', len = (s: string) => { let n = 0; for (const c of s) n += wide(c) ? 2 : 1; return n; }, cut = (s: string) => { if (len(s) <= max + 6) return s; let o = ''; for (const c of s) { if (len(o + c) > max + 5) break; o += c; } return `${o.trimEnd()}…`; };
  if (len(t) <= max) return [t]; let at = 0, best = 1e9;
  for (let k = 1; k < t.length; k++) { if (!/[\s\-–,/]/.test(t[k - 1]) && !(wide(t[k - 1]) && wide(t[k]))) continue; const l = Math.max(len(t.slice(0, k).trimEnd()), len(t.slice(k))); if (l < best) { best = l; at = k; } }
  return at ? [cut(t.slice(0, at).trimEnd()), cut(t.slice(at))] : [cut(t)];
}
interface Item { p: Plate; /** the card stands to the right (1) or left (-1) of its line, where the middle would leave the picture */ lean: number; /** height used now */ y: number; sprite: THREE.Sprite; /** of the card with its leader line; the picture is a little larger, for the shadow */ w: number; h: number; tw: number; th: number; a: number; sx: number; sy: number; on: boolean }
const FONT = '"T3D Text", "Noto Sans", system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans CJK SC", sans-serif';

/** The traveller on the map: a dot with a nose, always on top. */
export class Puck {
  readonly object: THREE.Sprite; private a = new THREE.Vector3(); private b = new THREE.Vector3();
  constructor() {
    const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = c.height = 128; x.translate(64, 64); x.fillStyle = 'rgba(57,206,212,.34)'; x.beginPath(); x.arc(0, 0, 60, 0, 7); x.fill(); x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(-17, -24); x.lineTo(0, -52); x.lineTo(17, -24); x.fill(); x.beginPath(); x.arc(0, 0, 33, 0, 7); x.fill(); x.fillStyle = '#f37a2c'; x.beginPath(); x.arc(0, 0, 25, 0, 7); x.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.object = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true, sizeAttenuation: false, fog: false, toneMapped: false })); this.object.renderOrder = 58; this.object.visible = false;
  }
  /** what it covers of the picture */
  box(cam: THREE.PerspectiveCamera, W: number, H: number): number[][] { if (!this.object.visible) return []; const p = this.a.copy(this.object.position).project(cam), x = (p.x * 0.5 + 0.5) * W, y = (0.5 - p.y * 0.5) * H; return [[x - 24, y - 24, x + 24, y + 24]]; }
  update(at: THREE.Vector3 | null, heading: number, cam: THREE.PerspectiveCamera, H: number) {
    this.object.visible = !!at; if (!at) return; const o = this.object, k = (46 * 2 * Math.tan((cam.fov * Math.PI) / 360)) / H; o.position.copy(at); o.scale.set(k, k, 1);
    this.a.copy(at).project(cam); this.b.set(at.x + Math.sin(heading) * 3, at.y, at.z - Math.cos(heading) * 3).project(cam); o.material.rotation = Math.atan2(this.b.y - this.a.y, (this.b.x - this.a.x) * cam.aspect) - Math.PI / 2;
  }
}

interface Cover { top: number; left: number; right: number; bottom: number; /** x0, y0, x1, y1 */ boxes?: number[][] }
/** What the plates must respect during a journey. */
export interface PlateRules { /** free line from the camera to a plate */ see?(p: THREE.Vector3): boolean; /** the traveller on screen: x0, y0, x1, y1 in pixels */ keep?: [number, number, number, number] | null; /** most sights at a time */ sights?: number; /** where no plate may stand: x0, y0, x1, y1 in pixels */ away?: number[][]; /** pixels at the top that belong to buttons: a plate with a foot stays below them */ top?: number }
/** Names as small white cards on a thin line with a dot at the thing itself. Constant size, they avoid each other. */
export class Plates {
  readonly object = new THREE.Group(); private items = new Map<string, Item>(); private v = new THREE.Vector3(); private clock = 0; enabled = true; max = 22; font = FONT; /** what the interface covers at the edges: no card looks out from under a panel */ cover: Cover = { top: 0, left: 0, right: 0, bottom: 0 };
  /** the typeface arrives after the first cards are painted: paint them again */
  constructor() { if (typeof document !== 'undefined') document.fonts?.addEventListener?.('loadingdone', this.again); }
  private again = () => { for (const i of this.items.values()) if (i.sprite) { this.kill(i); i.sprite = null as never; } };
  set(list: Plate[]) {
    const keep = new Set(list.map((p) => p.id)); for (const [k, i] of this.items) if (!keep.has(k)) { this.kill(i); this.items.delete(k); }
    for (const p of list) { const o = this.items.get(p.id); if (o && o.p.text === p.text && o.p.sub === p.sub && o.p.kind === p.kind && o.p.chip === p.chip) { o.p = p; continue; } if (o) this.kill(o); this.items.set(p.id, { p, lean: 0, y: p.y, sprite: null as never, w: 0, h: 0, tw: 0, th: 0, a: 0, sx: 0, sy: 0, on: false }); }
  }
  private kill(i: Item) { if (!i.sprite) return; this.object.remove(i.sprite); i.sprite.material.map?.dispose(); i.sprite.material.dispose(); }
  private paint(i: Item) {
    const p = i.p, k = 2, M = 11 /* room for the shadow */, c = document.createElement('canvas'), x = c.getContext('2d')!, big = p.kind === 'to' || p.kind === 'from', street = p.kind === 'street', fs = big ? 15 : p.kind === 'sight' ? 13 : 12.5, fs2 = fs * 0.82, f = `600 ${fs}px ${this.font}`, f2 = `500 ${fs2}px ${this.font}`, cut = (t: string, n: number) => (t.length > n ? `${t.slice(0, n - 1)}…` : t), t = wrap(p.text), s = p.sub && cut(p.sub, 34), ref = p.kind === 'stop' ? cut(p.chip ?? '', 6) : '';
    x.font = f; let tw = Math.max(...t.map((l) => x.measureText(l).width)); const cw = p.kind === 'stop' ? (ref ? Math.max(20, x.measureText(ref).width + 10) : 12) : p.kind === 'from' ? 9 : 0, lead = cw ? cw + 7 : 0; if (s) { x.font = f2; tw = Math.max(tw, x.measureText(s).width); } const pad = big ? 12 : 10, w = Math.ceil(tw + pad * 2 + lead), one = fs + 14, step = fs + 3.5, last = (t.length - 1) * step, h = Math.round(one + last + (s ? fs2 + 2 : 0)), tail = street ? 0 : big ? 26 : 18;
    c.width = (w + M * 2) * k; c.height = (h + tail + M * 2) * k; x.scale(k, k); x.translate(M, M); x.textBaseline = 'middle'; const ink = '#0b1b4d', goal = p.kind === 'to', foot = w * (0.5 - LEAN * i.lean) /* where the line stands */;
    if (street) { x.font = f; x.lineWidth = 4; x.lineJoin = 'round'; x.strokeStyle = 'rgba(247,249,252,.92)'; x.fillStyle = ink; t.forEach((l, k) => { x.strokeText(l, pad, one / 2 + k * step); x.fillText(l, pad, one / 2 + k * step); }); }
    else {
      const m = foot, e = h + tail; x.lineCap = 'round'; for (const [q, v] of [['rgba(255,255,255,.75)', 3.4], [goal ? '#00218e' : ink, 1.5]] as const) { x.strokeStyle = q; x.lineWidth = v; x.beginPath(); x.moveTo(m, h - 1); x.lineTo(m, e); x.stroke(); } x.fillStyle = '#fff'; x.beginPath(); x.arc(m, e, 4.6, 0, 7); x.fill(); x.fillStyle = goal ? '#00218e' : p.kind === 'from' ? '#f37a2c' : ink; x.beginPath(); x.arc(m, e, 3, 0, 7); x.fill();
      x.save(); x.shadowColor = 'rgba(11,27,77,.24)'; x.shadowBlur = 9 * k; x.shadowOffsetY = 2.5 * k; x.fillStyle = goal ? '#00218e' : '#fff'; x.beginPath(); x.roundRect(0, 0, w, h, 8); x.fill(); x.restore();
      if (p.kind === 'from') { x.fillStyle = '#f37a2c'; x.beginPath(); x.arc(pad + 4.5, one / 2, 4.5, 0, 7); x.fill(); }
      else if (cw) { const q = p.color ?? '#1746cc', y = one / 2, r = ref ? 9.5 : 6; x.fillStyle = q; x.beginPath(); x.roundRect(pad - 2, y - r, cw, r * 2, ref ? 5 : 3); x.fill(); if (ref) { x.font = `700 ${fs - 1}px ${this.font}`; x.fillStyle = bright(q) ? ink : '#fff'; x.textAlign = 'center'; x.fillText(ref, pad - 2 + cw / 2, y + 0.5); x.textAlign = 'left'; } }
      x.font = f; x.fillStyle = goal ? '#fff' : ink; t.forEach((l, k) => x.fillText(l, pad + lead, one / 2 + 0.5 + k * step)); if (s) { x.font = f2; x.fillStyle = goal ? 'rgba(255,255,255,.8)' : '#46557a'; x.fillText(s, pad + lead, one + last + fs2 / 2 - 4); }
    }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; const m = new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true, sizeAttenuation: false, fog: false, toneMapped: false }); i.sprite = new THREE.Sprite(m); i.w = w; i.h = h + tail; i.tw = w + M * 2; i.th = h + tail + M * 2; i.sprite.center.set((M + foot) / i.tw, M / i.th); i.sprite.renderOrder = 60; this.object.add(i.sprite);
  }
  update(dt: number, cam: THREE.PerspectiveCamera, W: number, H: number, hidden = false, rules: PlateRules = {}) {
    this.clock -= dt; const choose = this.clock <= 0; if (choose) this.clock = 0.2; this.object.visible = this.enabled && !hidden; if (!this.object.visible) return;
    const cov = this.cover, boxes: number[][] = [...(cov.boxes ?? []), ...(rules.keep ? [rules.keep] : []), ...(rules.away ?? [])]; let n = 0, sights = 0; const list = [...this.items.values()];
    for (const i of list) { i.y = i.p.y; if (i.p.foot !== undefined) { const top = 1 - (2 * ((i.h || 38) + (rules.top ?? 10))) / H, at = (y: number) => this.v.set(i.p.x, y, i.p.z).project(cam).y; if (this.v.set(i.p.x, i.p.foot, i.p.z).applyMatrix4(cam.matrixWorldInverse).z < -8 && at(i.p.y) > top && at(i.p.foot) < top) { let a = i.p.foot, b = i.p.y; for (let k = 0; k < 9; k++) { const m = (a + b) / 2; if (at(m) > top) b = m; else a = m; } i.y = a; } }
      const d = this.v.set(i.p.x, i.y, i.p.z).distanceTo(cam.position); this.v.project(cam); i.sx = (this.v.x * 0.5 + 0.5) * W; i.sy = (0.5 - this.v.y * 0.5) * H; const behind = this.v.set(i.p.x, i.y, i.p.z).applyMatrix4(cam.matrixWorldInverse).z > -1; if (choose) i.on = !behind && i.sx > -80 && i.sx < W + 80 && i.sy > -20 && i.sy < H + 60 && d < (i.p.far ?? 1e9) && d > 6; }
    if (choose) for (const i of list.filter((q) => q.on).sort((a, b) => b.p.prio - a.p.prio)) { const w = i.w || Math.min(24, i.p.text.length) * 8 + 30, h = i.h || 34, x0 = cov.left ? cov.left + 4 : 0, x1 = W - (cov.right ? cov.right + 4 : 0), lean = i.p.kind === 'sight' || i.p.kind === 'street' ? 0 : i.sx - w / 2 < x0 ? 1 : i.sx + w / 2 > x1 ? -1 : 0, m = i.sx + lean * LEAN * w, b = [m - w / 2 - 4, i.sy - h - 3, m + w / 2 + 4, i.sy + 3]; if (n >= this.max || b[0] < x0 - 4 || b[2] > x1 + 4 /* half a name helps nobody */ || (cov.bottom && i.sy - h * 0.4 > H - cov.bottom) || (i.p.kind === 'sight' && sights >= (rules.sights ?? 1e9)) || b[1] < (cov.top || (i.p.kind !== 'to' && i.p.kind !== 'from') ? rules.top ?? cov.top : 0) - 8 || boxes.some((q) => q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1]) || (rules.see && !rules.see(this.v.set(i.p.x, i.y, i.p.z)))) { i.on = false; continue; } if (lean !== i.lean) { this.kill(i); i.sprite = null as never; i.lean = lean; } boxes.push(b); n++; if (i.p.kind === 'sight') sights++; }
    const k = (2 * Math.tan((cam.fov * Math.PI) / 360)) / H;
    let left = 2; // writing on a small canvas takes a few milliseconds: a full map of names comes over some frames
    for (const i of list) { if (i.on && !i.sprite && left-- > 0) this.paint(i); if (!i.sprite) continue; i.a += ((i.on ? 1 : 0) - i.a) * Math.min(1, dt * 9); i.sprite.visible = i.a > 0.02; i.sprite.material.opacity = i.a; i.sprite.position.set(i.p.x, i.y, i.p.z); i.sprite.scale.set(i.tw * k, i.th * k, 1); }
  }
  /** the names on them, for those who write into the same picture */
  get said(): string[] { const o: string[] = []; for (const i of this.items.values()) if (i.on && i.w) o.push(i.p.text); return o; }
  /** what the cards cover now: x0, y0, x1, y1 */
  get taken(): number[][] { const o: number[][] = []; for (const i of this.items.values()) if (i.on && i.w) { const m = i.sx + i.lean * LEAN * i.w; o.push([m - i.w / 2 - 4, i.sy - i.h - 3, m + i.w / 2 + 4, i.sy + 5]); } return o; }
  /** plate under a screen point */
  hit(x: number, y: number): Plate | null { if (!this.object.visible) return null; for (const i of this.items.values()) if (i.on && i.a > 0.4 && Math.abs(x - i.sx - i.lean * LEAN * i.w) < i.w / 2 + 4 && y < i.sy + 6 && y > i.sy - i.h - 6) return i.p; return null; }
  clear() { this.set([]); }
  dispose() { this.clear(); if (typeof document !== 'undefined') document.fonts?.removeEventListener?.('loadingdone', this.again); }
}
/** how far a card moves aside, as a part of its width */
const LEAN = 0.36;
/** needs dark letters */
const bright = (hex: string) => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 168; };
