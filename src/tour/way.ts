/** The way in the film from above: constant width on the screen, on top of the city like the line on a good map. Round dots on foot, a band in the colour of the line on a ride, broken where it runs below the ground, a small dot at every stop on the way. */
import * as THREE from 'three';
import type { DrawnLeg } from './lines';

/** half widths in pixels */
const RIDE = 4.6, WALKS = 4.4, EDGE = 2.2;
const Kind = { Dots: 0, Band: 1, Broken: 2, Stop: 3 };
/** m between two dots of a walk seen from close by; from farther away every second one goes, then every fourth ... */
const GAP = 2;
export class Way {
  readonly object: THREE.Mesh; /** metre of the whole line at which each leg begins */ starts: number[] = []; private u = { uRes: { value: new THREE.Vector2(1, 1) }, uDpr: { value: 1 }, uDone: { value: -1 }, uSize: { value: 1 } };
  constructor() {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, side: THREE.DoubleSide, uniforms: this.u,
      vertexShader: /* glsl */`attribute vec3 prev; attribute vec3 next; attribute vec4 info; attribute vec3 tint; uniform vec2 uRes; uniform float uSize; varying vec4 vI; varying vec3 vT; varying float vM; varying vec2 vC;
        void main(){ mat4 M = projectionMatrix * viewMatrix; vec4 c = M * vec4( position, 1.0 ); float hw = ( info.z + ${(EDGE + 1.4).toFixed(1)} ) * uSize; vI = info; vT = tint; vC = vec2( info.x, 0.0 ) * hw; vM = 2.0 * c.w / ( projectionMatrix[ 1 ][ 1 ] * uRes.y ); /* metres of one pixel there */
          if( info.w < 0.5 || info.w > 2.5 ){ /* round things: a square that always faces the eye */
            if( info.w < 0.5 ){ float l = log2( max( vM, 0.02 ) * 25.0 / prev.z ), k = prev.y > floor( l ) + 0.5 ? 1.0 : prev.y > floor( l ) - 0.5 ? 1.0 - smoothstep( 0.35, 0.95, fract( l ) ) : 0.0; hw *= k; vI.z *= k; if( l < 0.0 ){ hw = ( info.z + 3.6 ) * uSize; vI.z = info.z; } }
            vec2 q = vec2( info.x, prev.x ) * hw; vC = q; c.xy += q * 2.0 / uRes * c.w; gl_Position = c; return; }
          vec4 a = M * vec4( prev, 1.0 ), b = M * vec4( next, 1.0 ); float near = 0.05; vec2 s = c.xy / max( c.w, near ) * uRes, sa = a.w > near ? a.xy / a.w * uRes : s, sb = b.w > near ? b.xy / b.w * uRes : s, d = sb - sa; if( dot( d, d ) < 1e-4 ) d = vec2( 1.0, 0.0 ); d = normalize( d ); c.xy += vec2( -d.y, d.x ) * info.x * hw * 2.0 / uRes * c.w; gl_Position = c; }`,
      fragmentShader: /* glsl */`uniform float uDone; uniform float uDpr; uniform float uSize; varying vec4 vI; varying vec3 vT; varying float vM; varying vec2 vC;
        void main(){ float aa = 0.75 / uDpr, r = vI.z * uSize, e = ${EDGE.toFixed(1)} * uSize, far = max( length( vec2( dFdx( vI.y ), dFdy( vI.y ) ) ) * uDpr, 1e-4 ) /* metres of a pixel along the way */, d = abs( vC.x ); vec3 c = vT; float past = smoothstep( 0.0, 1.0, ( uDone - vI.y ) / ( vM * 3.0 ) );
          if( vI.w < 0.5 ){ if( r < 0.4 ) discard; d = length( vC ); e *= min( 1.0, r / 3.0 ); }
          else if( vI.w > 2.5 ){ d = length( vC ); c = mix( vec3( 1.0 ), vT, smoothstep( r - e - aa, r - e + aa, d ) ); }
          else if( vI.w > 1.5 ){ float P = 4.0 * exp2( floor( log2( max( vM, 0.02 ) * 26.0 / 4.0 ) ) ), q = abs( fract( vI.y / P ) - 0.5 ) * P / far, h = P / far * 0.31; c = mix( vT, mix( vT, vec3( 1.0 ), 0.78 ), smoothstep( h - aa, h + aa, q ) ); }
          float line = smoothstep( r - aa, r + aa, d ), rim = smoothstep( r + e - aa, r + e + aa, d ); c = mix( mix( c, vec3( 1.0 ), line ), vec3( 0.04, 0.1, 0.28 ), rim ); float al = mix( 1.0, 0.28, rim ) * ( 1.0 - smoothstep( r + e + 1.0 - aa, r + e + 1.0 + aa, d ) ); al *= mix( 1.0, vI.w > 2.5 ? 0.6 : 0.5, past ); if( al < 0.01 ) discard; gl_FragColor = vec4( c, al );
          #include <colorspace_fragment>
        }`,
    });
    this.object = new THREE.Mesh(new THREE.BufferGeometry(), m); this.object.frustumCulled = false; this.object.renderOrder = 52; this.object.visible = false; this.object.name = 'way';
  }
  set(legs: DrawnLeg[], link: number[] | null = null, lift = 2.5) {
    const P: number[] = [], A: number[] = [], B: number[] = [], I: number[] = [], C: number[] = [], X: number[] = [], late: (() => void)[] = [], col = new THREE.Color(); let s = 0; this.starts = [];
    const strip = (p: ArrayLike<number>, s0: number, kind: number, hw: number) => { const n = p.length / 3; let m = s0; for (let i = 0; i < n; i++) { const g = (k: number) => { k = Math.max(0, Math.min(n - 1, k)) * 3; return [p[k], p[k + 1] + lift, p[k + 2]]; }, c = g(i), a = g(i - 1), b = g(i + 1); if (i) m += Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]); for (const sd of [-1, 1]) { P.push(...c); A.push(...a); B.push(...b); I.push(sd, m, hw, kind); C.push(col.r, col.g, col.b); } if (i) { const v = P.length / 3 - 4; X.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); } } return m; };
    const dot = (x: number, y: number, z: number, m: number, hw: number, kind: number = Kind.Stop, level = 0, gap = GAP) => { const v = P.length / 3; for (const [cx, cy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { P.push(x, y + lift, z); A.push(cy, level, gap); B.push(0, 0, 0); I.push(cx, m, hw, kind); C.push(col.r, col.g, col.b); } X.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); };
    const steps = (p: ArrayLike<number>, s0: number, L: number, hw: number) => { const gap = Math.max(GAP, L / 2500); let m = gap / 2, s = 0, i = 1; for (let k = 3; k < p.length; k += 3) { const l = Math.hypot(p[k] - p[k - 3], p[k + 1] - p[k - 2], p[k + 2] - p[k - 1]); for (; m <= s + l; m += gap, i++) { const u = (m - s) / (l || 1); dot(p[k - 3] + (p[k] - p[k - 3]) * u, p[k - 2] + (p[k + 1] - p[k - 2]) * u, p[k - 1] + (p[k + 2] - p[k - 1]) * u, s0 + m, hw, Kind.Dots, Math.log2(i & -i), gap); } s += l; } };
    for (const l of legs) {
      this.starts.push(s); if (l.pts.length < 6) continue; const s0 = s; let L = 0; const p = l.pts; for (let i = 3; i < p.length; i += 3) L += Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]); s += L;
      const draw = () => {
        col.set(l.color); if (l.kind === 'walk') return steps(p, s0, L, WALKS);
        const u = l.under ?? [], cuts = [0, ...u, L]; for (let i = 0; i < cuts.length - 1; i++) { if (cuts[i + 1] - cuts[i] < 0.5) continue; strip(piece(p, cuts[i], cuts[i + 1]), s0 + cuts[i], i % 2 ? Kind.Broken : Kind.Band, RIDE); }
        for (const m of (l.stops ?? []).slice(1, -1)) { const q = piece(p, m, m + 0.01); dot(q[0], q[1], q[2], s0 + m, RIDE + 0.6); }
      }; if (l.kind === 'ride') draw(); else late.push(draw);
    } for (const f of late) f(); if (link && link.length >= 6) { col.set('#7b8494'); let L = 0; for (let i = 3; i < link.length; i += 3) L += Math.hypot(link[i] - link[i - 3], link[i + 1] - link[i - 2], link[i + 2] - link[i - 1]); steps(link, s, L, 2.4); }
    this.object.geometry.dispose(); const g = (this.object.geometry = new THREE.BufferGeometry()); this.object.visible = X.length > 0; if (!X.length) return; for (const [k, v, n] of [['position', P, 3], ['prev', A, 3], ['next', B, 3], ['info', I, 4], ['tint', C, 3]] as const) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); g.setIndex(X);
  }
  clear() { this.object.geometry.dispose(); this.object.geometry = new THREE.BufferGeometry(); this.object.visible = false; this.starts = []; }
  update(w: number, h: number, dpr: number, done: number, size = 1) { this.u.uRes.value.set(w, h); this.u.uDpr.value = dpr; this.u.uDone.value = done; this.u.uSize.value = size; }
}
/** points between two metres of a line */
function piece(p: ArrayLike<number>, a: number, b: number): number[] {
  const o: number[] = []; let s = 0; for (let i = 3; i < p.length; i += 3) { const l = Math.hypot(p[i] - p[i - 3], p[i + 1] - p[i - 2], p[i + 2] - p[i - 1]), at = (m: number) => { const k = Math.min(1, Math.max(0, (m - s) / (l || 1))); for (let j = 0; j < 3; j++) o.push(p[i - 3 + j] + (p[i + j] - p[i - 3 + j]) * k); }; if (s + l >= a && s <= b && l > 0) { if (!o.length) at(a); at(b); } s += l; } if (!o.length) { const n = p.length; o.push(p[n - 3], p[n - 2], p[n - 1]); } return o;
}
