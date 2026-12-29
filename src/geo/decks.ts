/**
 * Everything that is not simply lying on the land: which edges are on a deck, which are underground, the shape of every bridge,
 * viaduct, ramp and pier, and the rail tracks. Needs only the street edges, water and terrain, so the networks can use it
 * before (and without) the ground being built.
 */
import type { BlockContext } from './context';
import { SegGrid, isFootClass, type RoadEdge } from './roads';

/** where an edge runs */
export const enum Place { Land, Deck, Under /* not visible from the street */ }

/** Sorts the edges into land, decks and underground; the raw tags (bridge, tunnel, level) are too patchy to be used one by one. */
export function placeEdges(ctx: BlockContext): Map<string, Place> {
  const out = new Map<string, Place>(), at = new Map<string, RoadEdge[]>(), link = (k: string, e: RoadEdge) => { const l = at.get(k); if (l) l.push(e); else at.set(k, [e]); };
  const odd: RoadEdge[] = [];
  for (const e of ctx.edges) {
    if (e.kind === 'water') { out.set(e.id, Place.Under); continue; }
    link(e.a, e); link(e.b, e);
    // a "tunnel" at level 0 is a passage through a building; real tunnels carry a level below zero
    if (e.tunnel) { out.set(e.id, e.kind === 'road' && e.level === 0 ? Place.Land : Place.Under); continue; }
    if (e.bridge) { out.set(e.id, Place.Deck); continue; }
    if (e.kind === 'rail') { out.set(e.id, e.level > 0 ? Place.Deck : e.cls === 'subway' && e.level < 0 ? Place.Under : Place.Land); continue; }
    if (e.level === 0 || (e.level < 0 && e.car)) { out.set(e.id, Place.Land); continue; }
    if (e.level < -1) { out.set(e.id, Place.Under); continue; }
    odd.push(e);
  }
  // Paths at level -1: an underpass when it slips below a street, otherwise just a path under a bridge. Level > 0: part of a deck when joined to one, a corridor inside a building when not.
  let cars: SegGrid | null = null; const seen = new Set<string>();
  const under = (e: RoadEdge) => {
    if (!cars) { cars = new SegGrid(24); ctx.edges.forEach((c, i) => { if (c.car && c.level === 0 && !c.bridge && !c.tunnel) for (let k = 2; k < c.pts.length; k += 2) cars!.add(c.pts[k - 2], c.pts[k - 1], c.pts[k], c.pts[k + 1], i); }); }
    for (let k = 2; k < e.pts.length; k += 2) { const x = e.pts[k - 2], z = e.pts[k - 1], dx = e.pts[k] - x, dz = e.pts[k + 1] - z, l = Math.hypot(dx, dz); if (l > 1 && cars.ray(x + (dx / l) * 0.4, z + (dz / l) * 0.4, dx / l, dz / l, l - 0.8) < l - 0.81) return true; }
    return false;
  };
  for (const e0 of odd) {
    if (seen.has(e0.id)) continue; const sg = Math.sign(e0.level), part = [e0]; seen.add(e0.id); let deck = false, land = 0, inside = 0, len = 0;
    for (let i = 0; i < part.length; i++) for (const k of [part[i].a, part[i].b]) for (const o of at.get(k)!) {
      if (o.bridge) deck = true; else if (!o.tunnel && o.level === 0 && o.cls !== 'steps') land++;
      if (!seen.has(o.id) && !o.bridge && !o.tunnel && Math.sign(o.level) === sg && o.kind === 'road' && (sg > 0 || !o.car)) { seen.add(o.id); part.push(o); }
    }
    let p: Place;
    if (sg < 0) p = part.some(under) ? Place.Under : Place.Land;
    else {
      for (const e of part) { len += e.len; if (isFootClass(e.cls)) inside += e.freeL < 2 && e.freeR < 2 ? e.len : 0; }
      const car = part.some((e) => e.car), high = Math.max(...part.map((e) => e.level)) > 1;
      p = deck ? Place.Deck : car ? (high && !land ? Place.Under : Place.Land) : high || !land || inside > len * 0.5 ? Place.Under : Place.Land;
    }
    for (const e of part) out.set(e.id, p);
  }
  return out;
}
