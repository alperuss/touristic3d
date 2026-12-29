/** Placement maths for street furniture: CellData.props -> instance arrays, lamp lights and wires. No three.js. */
import { Prop, type CellData } from '../../contracts';
import { clamp, hash2, lerp, rng } from '../../core/math';
import { linear } from './mesh';
import { lampInfo, PROP_KINDS, PROP_SIZE, PROP_VARIANTS, propVariant, WIRES } from './propgen';
import type { PropStyle } from './regions';

export interface PropInstances {
  n: number; key: Uint16Array /* kind * PROP_VARIANTS + variant */; mat: Float32Array /* world */; col: Float32Array; fx: Float32Array /* range factor, seed, signal clock offset, red-amber */; kmin: number;
  /** x,z,heading (world) and instance index of signal heads */
  signals: Float32Array; signalAt: Uint32Array;
  /** cell-relative lights: x,y,z of the ground point | dx,dy,dz to the head | radius, seed | r,g,b | ground slope x,z */
  lamps: Float32Array; wires: { position: Float32Array; dir: Float32Array; side: Float32Array; index: Uint32Array } | null;
}
export const LAMP_STRIDE = 13;
const AWNING = [0xc8302a, 0x1f6e6a, 0x24548e, 0xb8862e, 0x3f6a3a, 0x8a3a4a, 0xe9e0cc], PARASOL = [0xe9e0cc, 0xb83a2e, 0x24584a, 0x2a4a78, 0xc98a3a, 0xf2ede0, 0x7a3a3a];

/** terrain slope from the height grid */
export function slope(c: Pick<CellData, 'height' | 'w' | 'd'>, x: number, z: number, g = 24): [number, number] {
  if (!c.height?.length) return [0, 0]; const n = g + 1, u = clamp(((x + c.w / 2) / c.w) * g, 0, g - 0.001), v = clamp(((z + c.d / 2) / c.d) * g, 0, g - 0.001), i = Math.floor(u), j = Math.floor(v), h = (a: number, b: number) => c.height[b * n + a], fu = u - i, fv = v - j;
  return [lerp(h(i + 1, j) - h(i, j), h(i + 1, j + 1) - h(i, j + 1), fv) / (c.w / g), lerp(h(i, j + 1) - h(i, j), h(i + 1, j + 1) - h(i + 1, j), fu) / (c.d / g)];
}

export function propInstances(c: CellData, st: PropStyle): PropInstances {
  const P = c.props, n = Math.floor(P.length / 6), o: PropInstances = { n: 0, key: new Uint16Array(n), mat: new Float32Array(n * 16), col: new Float32Array(n * 3), fx: new Float32Array(n * 4), kmin: 9, signals: new Float32Array(0), signalAt: new Uint32Array(0), lamps: new Float32Array(0), wires: null };
  const sig: number[] = [], sigAt: number[] = [], lamps: number[] = [], poles: number[] = [];
  for (let i = 0; i < n; i++) if (P[i * 6 + 4] === Prop.PowerPole) poles.push(i);
  const line = poleLines(P, poles); let q = 0;
  for (let i = 0; i < n; i++) {
    const [x, y, z, h0, kind, va] = P.subarray(i * 6, i * 6 + 6); if (!(kind >= 0 && kind < PROP_KINDS) || !Number.isFinite(x + y + z)) continue;
    const wx = x + c.cx, wz = z + c.cz, r = rng((Math.imul(Math.round(wx * 10), 73856093) ^ Math.imul(Math.round(wz * 10), 19349663)) >>> 0), h = line.get(i)?.h ?? h0, v = propVariant(kind, clamp(va, 0, 0.9999)), cs = Math.cos(-h), sn = Math.sin(-h), j = q * 16, m = o.mat, s = kind === Prop.Planter || kind === Prop.Fountain ? lerp(0.92, 1.06, r()) : 1;
    m[j] = cs * s; m[j + 2] = -sn * s; m[j + 5] = s; m[j + 8] = sn * s; m[j + 10] = cs * s; m[j + 12] = wx; m[j + 13] = y; m[j + 14] = wz; m[j + 15] = 1;
    // furniture of one cafe or stall shares its colour: hash on a coarse grid
    const pal = kind === Prop.Umbrella || kind === Prop.CafeTable ? PARASOL : AWNING, t = linear(pal[Math.floor(hash2(Math.round(wx / 14), Math.round(wz / 14)) * pal.length)]); o.col.set(t, q * 3);
    const k = 2 / PROP_SIZE[kind] ** 0.62; o.kmin = Math.min(o.kmin, k); o.key[q] = kind * PROP_VARIANTS + v; o.fx.set([k, r(), 0, st.redAmber ? 1 : 0], q * 4);
    if (kind === Prop.TrafficLight || kind === Prop.PedestrianLight) { sig.push(wx, wz, h); sigAt.push(q); }
    const L = lampInfo(kind, v, st); if (L) { const [gx, gz] = slope(c, x, z), fx = Math.sin(h) * L.fwd, fz = -Math.cos(h) * L.fwd, rgb = linear(L.hex), b = lerp(0.85, 1.1, r()); lamps.push(x, y, z, fx, L.h, fz, L.r, r(), rgb[0] * b, rgb[1] * b, rgb[2] * b, gx, gz); }
    q++;
  }
  o.n = q; o.signals = new Float32Array(sig); o.signalAt = new Uint32Array(sigAt); o.lamps = new Float32Array(lamps); o.wires = wires(P, line, st.pole); return o;
}

interface Pole { h: number; to: number[] }
/** each pole joins its nearest neighbour ahead and behind; the cross-arm stands square to the line */
function poleLines(P: Float32Array, poles: number[]): Map<number, Pole> {
  const out = new Map<number, Pole>(); const at = (i: number) => [P[i * 6], P[i * 6 + 2]] as const;
  for (const i of poles) {
    const [x, z] = at(i); let a = -1, ad = 62, b = -1, bd = 62, ax = 0, az = 0; for (const j of poles) { if (j === i) continue; const [u, v] = at(j), d = Math.hypot(u - x, v - z); if (d > 8 && d < ad) { ad = d; a = j; ax = (u - x) / d; az = (v - z) / d; } }
    if (a >= 0) for (const j of poles) { if (j === i || j === a) continue; const [u, v] = at(j), d = Math.hypot(u - x, v - z); if (d > 8 && d < bd && ((u - x) * ax + (v - z) * az) / d < -0.35) { bd = d; b = j; } }
    let h = P[i * 6 + 3] + Math.PI / 2; if (a >= 0) { let dx = ax, dz = az; if (b >= 0) { const [u, v] = at(b), d = Math.hypot(u - x, v - z); dx -= (u - x) / d; dz -= (v - z) / d; } h = Math.atan2(dx, -dz); } out.set(i, { h, to: [a, b].filter((k) => k >= 0) });
  }
  return out;
}
function wires(P: Float32Array, line: Map<number, Pole>, kind: 0 | 1): PropInstances['wires'] {
  const pos: number[] = [], dir: number[] = [], side: number[] = [], idx: number[] = [], done = new Set<string>(), N = 8;
  const pin = (i: number, w: readonly [number, number, number], mirror: number) => { const h = line.get(i)!.h, c = Math.cos(h), s = Math.sin(h); return [P[i * 6] + c * w[0] * mirror - s * w[2], P[i * 6 + 1] + w[1], P[i * 6 + 2] + s * w[0] * mirror + c * w[2]]; };
  for (const [i, p] of line) for (const j of p.to) {
    const id = i < j ? `${i},${j}` : `${j},${i}`; if (done.has(id)) continue; done.add(id); const flip = Math.cos(p.h - line.get(j)!.h) < 0 ? -1 : 1;
    WIRES[kind].forEach((w, wi) => {
      const a = pin(i, w, 1), b = pin(j, w, flip), L = Math.hypot(b[0] - a[0], b[2] - a[2]), sag = (L * L) / 2600 + 0.12 + (wi % 3) * 0.05, d0 = pos.length / 3;
      for (let k = 0; k <= N; k++) { const t = k / N, y = a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), dy = (b[1] - a[1] - 4 * sag * (1 - 2 * t)) / L; for (const s of [-1, 1]) { pos.push(a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t); dir.push((b[0] - a[0]) / L, dy, (b[2] - a[2]) / L); side.push(s * (w[1] < 8 ? 1.7 : 1)); } if (k) { const q = d0 + k * 2; idx.push(q - 2, q - 1, q + 1, q - 2, q + 1, q); } }
    });
  }
  return idx.length ? { position: new Float32Array(pos), dir: new Float32Array(dir), side: new Float32Array(side), index: new Uint32Array(idx) } : null;
}
