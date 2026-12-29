/** Block data -> what the lane planner needs. Copies, so that the arrays can be handed to a worker. */
import { RailClass, type BlockData } from '../../contracts';
import type { MarineInput } from './marine-loops';

/** null when the block has no water worth a boat */
export function marineInput(b: BlockData): MarineInput | null {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; const o: MarineInput = { key: b.key, x0, z0, x1, z1, water: [], shore: [], bridges: [], ferry: [] };
  for (const c of b.cells) { x0 = Math.min(x0, c.cx - c.w / 2); x1 = Math.max(x1, c.cx + c.w / 2); z0 = Math.min(z0, c.cz - c.d / 2); z1 = Math.max(z1, c.cz + c.d / 2); if (c.water.index.length) o.water.push({ cx: c.cx, cz: c.cz, v: c.water.v.slice(), index: c.water.index.slice(), kind: c.water.kind.slice() }); if (c.shore.length) o.shore.push({ cx: c.cx, cz: c.cz, v: c.shore.slice() }); }
  if (!o.water.length) return null; Object.assign(o, { x0, z0, x1, z1 });
  for (const q of b.bridges) if (q.pts.length >= 6) o.bridges.push({ pts: Array.from(q.pts), width: q.width, thickness: q.thickness, span: q.span });
  const r = b.nets.rail; for (let i = 0; i < r.a.length; i++) if (r.kind[i] === RailClass.Ferry && r.geo[i + 1] - r.geo[i] >= 2) o.ferry.push(r.v.slice(r.geo[i] * 3, r.geo[i + 1] * 3)); return o;
}
