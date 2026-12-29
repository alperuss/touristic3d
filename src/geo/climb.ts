/**
 * Ways from the street up to a platform that lies above it: flights with landings along the platform, a ticket gate at the top and, where
 * other tracks lie behind an island platform, a footbridge over them. Planned once, so that the walker and the drawn stairs always agree.
 * Platform space: u metres to the right and b metres behind a passenger who faces the track.
 */
import { RailClass, Walk, type StopAccess } from '../contracts';
import type { Nets } from './nets';

export interface Site {
  /** waiting point, y = platform top */ x: number; y: number; z: number; /** towards the track */ heading: number; /** platform length */ length: number;
  /** floor of the vehicle above the rail */ floor: number; /** free height a bridge over the tracks needs above the platform */ clear: number;
  nets: Nets; ground(x: number, z: number): number; /** a wall or roof within a person's height above (x, y, z), where buildings are known */ blocked?(x: number, y: number, z: number): boolean;
}
/** Width of the stairs, of the flight that stands on the platform itself, and depth of a roomy platform behind the passenger. */
export const STAIRS = 3.3, NARROW = 1.8, DEPTH = 3.78;
const RUN = 1.9 /* metres forward per metre up */, FLIGHT = 3.6, REST = 1.5, HEADROOM = 4.7;
type Pt = [u: number, b: number, y: number];

export function planClimbs(o: Site, want = 2): StopAccess[] {
  const { nets } = o, R = nets.rail, D = nets.drive, W = nets.walk, rx = Math.cos(o.heading), rz = Math.sin(o.heading), X = (u: number, b: number) => o.x + rx * u - rz * b, Z = (u: number, b: number) => o.z + rz * u + rx * b, G = (u: number, b: number) => o.ground(X(u, b), Z(u, b)), L = o.length;
  const track = (u: number, b: number, r: number) => { const q = R.nearest(X(u, b), Z(u, b), r, (e) => R.ekind[e] !== RailClass.Ferry && !R.under[e], 0); return !!q && Math.abs(q.y + o.floor - o.y) < 3.5; };
  const road = (u: number, b: number) => { const x = X(u, b), z = Z(u, b), q = D.nearest(x, z, 13, undefined, 0); return !!q && Math.abs(q.y - o.ground(x, z)) < 2 && q.d < D.half[q.edge] + 0.3; };
  let depth = DEPTH; for (const u of [-L * 0.35, 0, L * 0.35]) for (let b = 1.2; b < depth; b += 0.3) if (track(u, b, 1.75)) depth = Math.max(0.6, b - 0.25);
  /** flights from (u, b, y) down to the street; null when they do not fit */
  const down = (u: number, b: number, y: number, dir: number): Pt[] | null => {
    const p: Pt[] = [[u, b, y]]; u += dir * (STAIRS / 2 + 0.5); p.push([u, b, y]);
    for (let k = 0; k < 12; k++) {
      let e = u; for (let i = 0; i < 5; i++) e = u + dir * Math.max(0, y - G(e, b)) * RUN; const g = G(e, b); if (g > y + 0.4) return null;
      if (y - g <= FLIGHT + 0.7) { if (Math.abs(e - u) > 0.05) p.push([e, b, g]); return p; }
      u += dir * FLIGHT * RUN; y -= FLIGHT; p.push([u, b, y]); u += dir * REST; p.push([u, b, y]);
    }
    return null;
  };
  let best = Infinity; const found: { cost: number; p: Pt[]; gate: number; hit: { x: number; y: number; z: number; node: number } }[] = [];
  const rate = (head: Pt[] /* platform -> top of the flights */, dir: number, extra: number) => {
    const top = head[head.length - 1], way = down(top[0], top[1], top[2], dir); if (!way) return; let cost = extra + (top[1] - depth) * 0.45; if (cost > best + 14) return; const foot = way[way.length - 1];
    for (let i = 1; i < way.length; i++) { const a = way[i - 1], c = way[i], n = Math.max(1, Math.ceil(Math.abs(c[0] - a[0]) / 2)); for (let k = 0; k <= n; k++) { const t = k / n, u = a[0] + (c[0] - a[0]) * t, y = a[2] + (c[2] - a[2]) * t, g = G(u, a[1]), h = y - g; if (track(u, a[1], 1.75 + STAIRS / 2)) return; if (h < -0.6) cost += 4; if (h < HEADROOM && road(u, a[1])) cost += h < 1.5 ? 9 : 5; if (o.blocked && [-1, 1].some((q) => o.blocked!(X(u, a[1] + q * 1.6), y, Z(u, a[1] + q * 1.6)))) cost += 7; } if (cost > best + 14) return; }
    const x = X(foot[0], foot[1]), z = Z(foot[0], foot[1]), w = nets.nearestWalk(x, z, 34, (e) => W.ekind[e] !== Walk.Steps && W.ekind[e] !== Walk.Bridge); if (!w || Math.abs(w.y - foot[2]) > 2.2) cost += 60; else cost += w.d * 0.9; if (road(foot[0], foot[1])) cost += 25;
    best = Math.min(best, cost); const p = [...way.reverse(), ...head.slice().reverse().slice(1)]; found.push({ cost, p, gate: way.length - 1, hit: w ?? { x, y: foot[2], z, node: -1 } });
  };
  for (const B of [depth + 2.4, 8, 10, 12, 14.5, 17, 20, 24, 28]) if (B >= depth + 2.4 && (B - depth) * 0.45 < best + 2) for (const u0 of [0.3, 0.42, 0.14]) for (const s of [1, -1]) {
    const u = u0 * L * s; let free = true; for (let b = depth + 0.6; b <= B + 1.5 && free; b += 1.2) free = !track(u, b, 1.7); if (!free) continue;
    for (const dir of [s, -s]) rate([[u, 1.7, o.y], [u, depth, o.y], [u, B, o.y]], dir, (dir === s ? 0 : 1.5) + (u0 === 0.3 ? 0 : 0.8));
  }
  if (!found.length && depth >= 2.6) { // other tracks behind the platform: up over them
    const y = o.y + o.clear, b0 = depth - NARROW / 2 - 0.15, half = o.clear / 2, long = o.clear * RUN + REST; for (const s of [1, -1]) {
      const a = 0.27 * L, e = a + long; if (e + STAIRS + 0.4 > L / 2) continue; const u = s * (e + STAIRS / 2 + 0.3), up: Pt[] = [[s * (a - 1.5), b0, o.y], [s * a, b0, o.y], [s * (a + half * RUN), b0, o.y + half], [s * (a + half * RUN + REST), b0, o.y + half], [s * e, b0, y], [u, b0, y]];
      for (let B = depth + 3; B < 75; B += 3) { if (track(u, B, 3.2)) continue; for (const dir of [s, -s]) rate([...up, [u, B, y]], dir, 0); if (found.length > 6) break; }
    }
  }
  found.sort((a, b) => a.cost - b.cost); const pick: typeof found = []; for (const q of found) if (pick.length < want && (!pick.length || q.cost < pick[0].cost + 14) && pick.every((c) => Math.hypot(c.p[0][0] - q.p[0][0], c.p[0][1] - q.p[0][1]) > 24 && Math.abs(c.p[c.gate][0] - q.p[q.gate][0]) > 12)) pick.push(q);
  return pick.map((q) => ({ x: q.hit.x, y: q.hit.y, z: q.hit.z, node: q.hit.node, climb: { pts: q.p.flatMap(([u, b, y]) => [X(u, b), y, Z(u, b)]), gate: q.gate } }));
}
