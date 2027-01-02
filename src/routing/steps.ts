/** Turn-by-turn instructions from a walking path. */
import { Walk, type Turn, type WalkStep } from '../contracts';
import { angleDelta, headingOf } from '../core/math';
import type { WalkPath } from './walk';

const isCross = (k: Walk) => k === Walk.Zebra || k === Walk.Signal || k === Walk.Unmarked;
const special = (k: Walk): Turn | null => (k === Walk.Underpass ? 'underpass' : k === Walk.Bridge ? 'bridge' : null);

/** heading over ~`span` metres starting (dir=1) or ending (dir=-1) at vertex i */
function headingNear(p: number[], i: number, dir: 1 | -1, span: number): number {
  const n = p.length / 3; let j = i, d = 0;
  while (j + dir >= 0 && j + dir < n && d < span) { d += Math.hypot(p[(j + dir) * 3] - p[j * 3], p[(j + dir) * 3 + 2] - p[j * 3 + 2]); j += dir; }
  return dir > 0 ? headingOf(p[j * 3] - p[i * 3], p[j * 3 + 2] - p[i * 3 + 2]) : headingOf(p[i * 3] - p[j * 3], p[i * 3 + 2] - p[j * 3 + 2]);
}

export function walkSteps(w: WalkPath): WalkStep[] {
  const p = w.pts, n = p.length / 3, raw: (WalkStep & { weight: number })[] = [];
  const add = (at: number, i: number, turn: Turn, street: string | undefined, weight: number) => raw.push({ at, turn, street: street || undefined, length: 0, x: p[i * 3], y: p[i * 3 + 1], z: p[i * 3 + 2], weight });
  // names flicker on short connector edges: a name counts once it lasts 12 m
  const run: number[] = [0]; for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 1] - p[i * 3 - 2], p[i * 3 + 2] - p[i * 3 - 1]));
  const nameAhead = (i: number) => { let best = '', bl = 0; const acc = new Map<string, number>(); for (let j = i; j < n - 1 && run[j] < run[i] + 60; j++) { const nm = w.names[j]; if (!nm) continue; const l = (acc.get(nm) ?? 0) + run[j + 1] - run[j]; acc.set(nm, l); if (l > bl) { bl = l; best = nm; } if (bl > 25) break; } return best; };
  let street = nameAhead(0); add(0, 0, 'start', street, 9);
  for (let i = 1; i < n - 1; i++) {
    const a = w.kinds[i - 1], b = w.kinds[i];
    if (b === Walk.Steps && a !== Walk.Steps) { let j = i; while (j < n - 1 && w.kinds[j] === Walk.Steps) j++; add(run[i], i, p[j * 3 + 1] >= p[i * 3 + 1] ? 'stairsUp' : 'stairsDown', undefined, 5); raw[raw.length - 1].onto = nameAhead(j) || undefined; continue; }
    if (isCross(b) && !isCross(a)) { add(run[i], i, 'cross', undefined, 3); continue; }
    const sp = special(b); if (sp && special(a) !== sp) { add(run[i], i, sp, nameAhead(i), 4); continue; }
    if (isCross(a) || isCross(b)) { if (!isCross(b)) { const s = nameAhead(i), q = raw[raw.length - 1]; if (s) { street = s; if (q.turn === 'cross') q.onto = s; } } continue; }
    const d = angleDelta(headingNear(p, i, -1, 9), headingNear(p, i, 1, 9)), local = Math.abs(angleDelta(headingNear(p, i, -1, 1.5), headingNear(p, i, 1, 1.5)));
    if (Math.abs(d) < 0.45 || local < 0.15) continue;
    const s = nameAhead(i), changed = !!s && s !== street, sharp = Math.abs(d) > 0.95;
    if (!sharp && !changed) continue;
    add(run[i], i, sharp ? (d > 0 ? 'right' : 'left') : d > 0 ? 'slightRight' : 'slightLeft', s || undefined, sharp ? 4 : 2); if (s) street = s;
  }
  add(run[n - 1], n - 1, 'arrive', undefined, 9);
  // merge instructions closer than 12 m, keeping the weightier one; opposite kinks within a few metres cancel out
  const out: typeof raw = [];
  for (const s of raw) {
    const q = out[out.length - 1];
    if (q && s.at - q.at < 12 && s.turn !== 'arrive' && q.turn !== 'start') {
      const opp = (q.turn === 'left' && s.turn === 'right') || (q.turn === 'right' && s.turn === 'left') || (q.turn === 'slightLeft' && s.turn === 'slightRight') || (q.turn === 'slightRight' && s.turn === 'slightLeft');
      if (opp && s.at - q.at < 7) { out.pop(); continue; }
      if (s.weight > q.weight) out[out.length - 1] = s; else if (!q.street && s.street) q.street = s.street; out[out.length - 1].onto ??= s.onto ?? q.onto;
      continue;
    }
    out.push(s);
  }
  return out.map((s, i) => ({ at: s.at, turn: s.turn, street: s.street, ...(s.onto && { onto: s.onto }), x: s.x, y: s.y, z: s.z, length: (out[i + 1]?.at ?? run[n - 1]) - s.at }));
}
