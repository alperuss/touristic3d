/** Things drawn into the 3D view that are not part of the city: route ribbons, pins and name plates. */
import * as THREE from 'three';
import { GLSL_GLOBALS, globalUniforms } from '../core/env';

/** Lines with a casing: flat paint on the street near the camera, constant screen width farther away. Hidden parts stay faintly visible through buildings. */
export class Ribbons {
  readonly object = new THREE.Group(); private mats: THREE.ShaderMaterial[] = []; private res = { value: new THREE.Vector2(1, 1) }; private progress = { value: -1 }; private bold = { value: 1 };
  constructor() {
    const mk = (ghost: boolean) => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: !ghost, side: THREE.DoubleSide, uniforms: { ...globalUniforms(), uRes: this.res, uDone: this.progress, uBold: this.bold, uGhost: { value: ghost ? 0.22 : 1 } } as never,
      vertexShader: /* glsl */`attribute vec3 prev; attribute vec3 next; attribute vec4 info; attribute vec3 tint; uniform vec2 uRes; uniform float uBold; varying vec4 vI; varying vec3 vT; varying float vW; varying float vK; varying float vM;
        void main(){ vec4 c = projectionMatrix * viewMatrix * vec4( position, 1.0 ), a = projectionMatrix * viewMatrix * vec4( prev, 1.0 ), b = projectionMatrix * viewMatrix * vec4( next, 1.0 );
          float near = 0.05; vec2 s = c.xy / max( c.w, near ) * uRes, sa = a.w > near ? a.xy / a.w * uRes : s, sb = b.w > near ? b.xy / b.w * uRes : s; vec2 d = sb - sa; if( dot( d, d ) < 1e-4 ) d = vec2( 1.0, 0.0 ); d = normalize( d ); vec2 n = vec2( -d.y, d.x );
          float px = info.z * uBold * mix( 1.0, 1.9, clamp( 1.0 - c.w / 60.0, 0.0, 1.0 ) ); vW = px; vM = px * c.w / ( projectionMatrix[ 1 ][ 1 ] * uRes.y ); /* half the width in metres */ vec4 o = c; o.xy += n * info.x * px / uRes * c.w; vec2 h = next.xz - prev.xz; h = dot( h, h ) > 1e-6 ? normalize( h ) : vec2( 1.0, 0.0 ); vK = 1.0 - smoothstep( 12.0, 32.0, c.w );
          gl_Position = mix( o, projectionMatrix * viewMatrix * vec4( position + vec3( h.y, 0.0, -h.x ) * info.x * ( info.w > 0.5 ? 0.27 : 0.24 ), 1.0 ), vK ); vI = info; vT = tint; }`,
      fragmentShader: /* glsl */`${GLSL_GLOBALS} uniform float uDone; uniform float uGhost; varying vec4 vI; varying vec3 vT; varying float vW; varying float vK; varying float vM;
        void main(){ float e = abs( vI.x ), aa = clamp( mix( 1.5 / vW, fwidth( vI.x ) * 1.5, vK ), 0.0, 0.6 ), al = 1.0 - smoothstep( 1.0 - aa, 1.0, e ); vec3 c = vT;
          if( vI.w > 0.5 ){ /* round dots, farther apart in steps as the map gets smaller */ float P = 3.2 * exp2( ceil( max( 0.0, log2( vM * 3.0 / 3.2 ) ) ) * ( 1.0 - step( 0.999, vK ) ) ), q = fract( vI.y / P ) - 0.5, r = length( vec2( q * P / mix( max( vM, 0.3 ), 0.3, vK ), vI.x ) ); al = 1.0 - smoothstep( 0.98 - clamp( fwidth( r ) * 1.5, 0.04, 0.5 ), 0.98, r ); c = mix( c, vec3( 1.0 ), smoothstep( 0.62, 0.72, r ) * 0.9 ); if( fwidth( vI.y ) > P * 0.4 ){ al = ( 1.0 - smoothstep( 1.0 - aa, 1.0, e ) ) * 0.9; c = vT; } }
          else c = mix( c, vec3( 1.0 ), smoothstep( 0.62, 0.74, e ) * 0.92 );
          if( vI.y < uDone ) al *= 0.14 * ( 1.0 - vK ); /* walked: gone near the traveller, faint on the map */ if( uGhost < 1.0 ) al *= 1.0 - vK; /* not over the traveller himself */ gl_FragColor = vec4( c, al * uGhost ); if( gl_FragColor.a < 0.01 ) discard;
          #include <colorspace_fragment>
        }`,
    });
    this.mats = [mk(true), mk(false)];
  }
  /** arc length at which each of the lines given to set() begins */ starts: number[] = [];
  /** the faint line behind walls; only useful for finding the way on foot and on the map */
  ghost(on: boolean, plan = false /* choosing a route: a metro line under the houses is shown like any other */) { const g = this.object.children[0]; if (g) g.visible = on; this.mats[0].uniforms.uGhost.value = plan ? 0.8 : 0.22; }
  clear() { for (const c of [...this.object.children]) { (c as THREE.Mesh).geometry.dispose(); } this.object.clear(); this.progress.value = -1; }
  /** lines: xyz.. ; dotted for walking. Arc length counts on over all lines. */
  set(lines: { pts: ArrayLike<number>; color: string; dotted: boolean; width?: number }[], lift = 0.5) {
    this.clear(); const P: number[] = [], A: number[] = [], B: number[] = [], I: number[] = [], C: number[] = [], X: number[] = []; let s = 0; const col = new THREE.Color(); this.starts = []; this.way = [];
    for (const l of lines) {
      const n = l.pts.length / 3; this.starts.push(s); if (n < 2) continue; col.set(l.color); const w = l.width ?? (l.dotted ? 5.5 : 6.5);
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

export interface Plate { id: string; text: string; sub?: string; x: number; y: number; z: number; prio: number; kind: 'sight' | 'stop' | 'from' | 'to' | 'street'; color?: string; /** metres beyond which it disappears */ far?: number; /** foot of a tall thing: the plate slides down it rather than leave the picture at the top */ foot?: number }
interface Item { p: Plate; /** height used now */ y: number; sprite: THREE.Sprite; w: number; h: number; a: number; sx: number; sy: number; on: boolean }
const FONT = '"T3D Sans", "Noto Sans", system-ui, -apple-system, "Segoe UI", "Hiragino Sans", "Noto Sans CJK SC", sans-serif';

/** The traveller on the map: a dot with a nose, always on top. */
export class Puck {
  readonly object: THREE.Sprite; private a = new THREE.Vector3(); private b = new THREE.Vector3();
  constructor() {
    const c = document.createElement('canvas'), x = c.getContext('2d')!; c.width = c.height = 128; x.translate(64, 64); x.fillStyle = 'rgba(216,69,46,.22)'; x.beginPath(); x.arc(0, 0, 60, 0, 7); x.fill(); x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(-17, -24); x.lineTo(0, -52); x.lineTo(17, -24); x.fill(); x.beginPath(); x.arc(0, 0, 33, 0, 7); x.fill(); x.fillStyle = '#d8452e'; x.beginPath(); x.arc(0, 0, 25, 0, 7); x.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.object = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, depthWrite: false, transparent: true, sizeAttenuation: false, fog: false, toneMapped: false })); this.object.renderOrder = 58; this.object.visible = false;
  }
  update(at: THREE.Vector3 | null, heading: number, cam: THREE.PerspectiveCamera, H: number) {
    this.object.visible = !!at; if (!at) return; const o = this.object, k = (46 * 2 * Math.tan((cam.fov * Math.PI) / 360)) / H; o.position.copy(at); o.scale.set(k, k, 1);
    this.a.copy(at).project(cam); this.b.set(at.x + Math.sin(heading) * 3, at.y, at.z - Math.cos(heading) * 3).project(cam); o.material.rotation = Math.atan2(this.b.y - this.a.y, (this.b.x - this.a.x) * cam.aspect) - Math.PI / 2;
  }
}

/** What the plates must respect during a journey. */
export interface PlateRules { /** free line from the camera to a plate */ see?(p: THREE.Vector3): boolean; /** the traveller on screen: x0, y0, x1, y1 in pixels */ keep?: [number, number, number, number] | null; /** most sights at a time */ sights?: number }
/** Name plates of constant size that avoid each other. */
export class Plates {
  readonly object = new THREE.Group(); private items = new Map<string, Item>(); private v = new THREE.Vector3(); private clock = 0; enabled = true; max = 22; font = FONT;
  set(list: Plate[]) {
    const keep = new Set(list.map((p) => p.id)); for (const [k, i] of this.items) if (!keep.has(k)) { this.kill(i); this.items.delete(k); }
    for (const p of list) { const o = this.items.get(p.id); if (o && o.p.text === p.text && o.p.sub === p.sub && o.p.kind === p.kind) { o.p = p; continue; } if (o) this.kill(o); this.items.set(p.id, { p, y: p.y, sprite: null as never, w: 0, h: 0, a: 0, sx: 0, sy: 0, on: false }); }
  }
  private kill(i: Item) { if (!i.sprite) return; this.object.remove(i.sprite); i.sprite.material.map?.dispose(); i.sprite.material.dispose(); }
  private paint(i: Item) {
    const p = i.p, k = 2, c = document.createElement('canvas'), x = c.getContext('2d')!, big = p.kind === 'to' || p.kind === 'from', fs = big ? 15 : p.kind === 'sight' ? 13.5 : 12, f = `${p.kind === 'street' ? 500 : 650} ${fs}px ${this.font}`; x.font = f; let t = p.text; if (t.length > 34) t = `${t.slice(0, 32)}…`; let tw = x.measureText(t).width; const s = p.sub && p.sub.length > 26 ? `${p.sub.slice(0, 25)}…` : p.sub, fs2 = fs * 0.8, f2 = `500 ${fs2}px ${this.font}`; if (s) { x.font = f2; tw = Math.max(tw, x.measureText(s).width); } const pad = 9, dot = p.kind === 'street' ? 0 : 15, w = Math.ceil(tw + pad * 2 + dot), one = fs + 13, h = one + (s ? fs2 + 3 : 0), tail = p.kind === 'street' ? 0 : 8;
    c.width = (w + 4) * k; c.height = (h + tail + 4) * k; x.scale(k, k); x.translate(2, 2); x.font = f; x.textBaseline = 'middle'; const ink = '#14202e', bg = p.kind === 'to' ? '#d8452e' : p.kind === 'from' ? '#12315f' : '#fbf8f1', fg = big ? '#ffffff' : ink;
    if (p.kind === 'street') { x.lineWidth = 4; x.lineJoin = 'round'; x.strokeStyle = 'rgba(251,248,241,.92)'; x.strokeText(t, pad, h / 2); x.fillStyle = ink; x.fillText(t, pad, h / 2); }
    else { x.fillStyle = bg; x.beginPath(); x.roundRect(0, 0, w, h, 4); x.fill(); x.beginPath(); x.moveTo(w / 2 - 6, h - 0.5); x.lineTo(w / 2, h + tail); x.lineTo(w / 2 + 6, h - 0.5); x.fill(); x.strokeStyle = big ? 'rgba(255,255,255,.55)' : 'rgba(20,32,46,.35)'; x.lineWidth = 1; x.strokeRect(2.5, 2.5, w - 5, h - 5); x.fillStyle = big ? '#fff' : p.color ?? (p.kind === 'stop' ? '#1f4e9e' : '#d8452e'); if (p.kind === 'stop') x.fillRect(pad - 1, one / 2 - 4.5, 9, 9); else { x.beginPath(); x.arc(pad + 3.5, one / 2, 4.3, 0, 7); x.fill(); } x.fillStyle = fg; x.fillText(t, pad + dot, one / 2 + 0.5); if (s) { x.font = f2; x.globalAlpha = 0.78; x.fillText(s, pad + dot, one + fs2 / 2 - 3); x.globalAlpha = 1; } }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter; const m = new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true, sizeAttenuation: false, fog: false, toneMapped: false }); i.sprite = new THREE.Sprite(m); i.sprite.center.set(0.5, 0); i.sprite.renderOrder = 60; i.w = w + 4; i.h = h + tail + 4; this.object.add(i.sprite);
  }
  update(dt: number, cam: THREE.PerspectiveCamera, W: number, H: number, hidden = false, rules: PlateRules = {}) {
    this.clock -= dt; const choose = this.clock <= 0; if (choose) this.clock = 0.2; this.object.visible = this.enabled && !hidden; if (!this.object.visible) return;
    const boxes: number[][] = rules.keep ? [rules.keep] : []; let n = 0, sights = 0; const list = [...this.items.values()];
    for (const i of list) { i.y = i.p.y; if (i.p.foot !== undefined) { const top = 1 - (2 * ((i.h || 38) + 10)) / H, at = (y: number) => this.v.set(i.p.x, y, i.p.z).project(cam).y; if (this.v.set(i.p.x, i.p.foot, i.p.z).applyMatrix4(cam.matrixWorldInverse).z < -8 && at(i.p.y) > top && at(i.p.foot) < top) { let a = i.p.foot, b = i.p.y; for (let k = 0; k < 9; k++) { const m = (a + b) / 2; if (at(m) > top) b = m; else a = m; } i.y = a; } }
      const d = this.v.set(i.p.x, i.y, i.p.z).distanceTo(cam.position); this.v.project(cam); i.sx = (this.v.x * 0.5 + 0.5) * W; i.sy = (0.5 - this.v.y * 0.5) * H; const behind = this.v.set(i.p.x, i.y, i.p.z).applyMatrix4(cam.matrixWorldInverse).z > -1; if (choose) i.on = !behind && i.sx > -80 && i.sx < W + 80 && i.sy > -20 && i.sy < H + 60 && d < (i.p.far ?? 1e9) && d > 6; }
    if (choose) for (const i of list.filter((q) => q.on).sort((a, b) => b.p.prio - a.p.prio)) { const w = i.w || i.p.text.length * 8 + 30, h = i.h || 34, b = [i.sx - w / 2 - 4, i.sy - h - 3, i.sx + w / 2 + 4, i.sy + 3]; if (n >= this.max || (i.p.kind === 'sight' && sights >= (rules.sights ?? 1e9)) || boxes.some((q) => q[0] < b[2] && q[2] > b[0] && q[1] < b[3] && q[3] > b[1]) || (rules.see && !rules.see(this.v.set(i.p.x, i.y, i.p.z)))) { i.on = false; continue; } boxes.push(b); n++; if (i.p.kind === 'sight') sights++; }
    const k = (2 * Math.tan((cam.fov * Math.PI) / 360)) / H;
    for (const i of list) { if (i.on && !i.sprite) this.paint(i); if (!i.sprite) continue; i.a += ((i.on ? 1 : 0) - i.a) * Math.min(1, dt * 9); i.sprite.visible = i.a > 0.02; i.sprite.material.opacity = i.a; i.sprite.position.set(i.p.x, i.y, i.p.z); i.sprite.scale.set(i.w * k, i.h * k, 1); }
  }
  /** plate under a screen point */
  hit(x: number, y: number): Plate | null { if (!this.object.visible) return null; for (const i of this.items.values()) if (i.on && i.a > 0.4 && Math.abs(x - i.sx) < i.w / 2 + 4 && y < i.sy + 6 && y > i.sy - i.h - 6) return i.p; return null; }
  clear() { this.set([]); }
}
