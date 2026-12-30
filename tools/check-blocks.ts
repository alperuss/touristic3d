/**
 * Builds complete blocks in Node and checks them: `npx tsx tools/check-blocks.ts [place ...] [--runs 2] [--around] [--detail] [--json]`.
 * A place is a name from PLACES or lon,lat,CC. `--around` adds the eastern and the southern neighbour of each block and compares both sides of the border.
 * Fails (exit code 1) on exceptions, NaN, a broken ground partition, wrong sides of kerbs and shores or impossible bridges.
 */
import { BLOCK_Z, Mat, type BlockData, type BridgeDef, type CellData } from '../src/contracts';
import { buildBlockFrom, buildNets } from '../src/geo/block';
import { loadContext, type BlockContext } from '../src/geo/context';
import { Frame, makeArea } from '../src/geo/frame';
import { DiskSource } from './disk-source';

export const PLACES: Record<string, [number, number, string]> = {
  istanbul: [28.977, 41.006, 'TR'], galata: [28.973, 41.0205, 'TR'], bosphorus: [29.034, 41.0455, 'TR'], paris: [2.295, 48.858, 'FR'], rome: [12.492, 41.89, 'IT'], london: [-0.1246, 51.5007, 'GB'], barcelona: [2.174, 41.403, 'ES'],
  tokyo: [139.796, 35.711, 'JP'], newyork: [-73.985, 40.758, 'US'], brooklyn: [-73.9969, 40.7061, 'US'], cairo: [31.262, 30.046, 'EG'], bangkok: [100.491, 13.75, 'TH'], rio: [-43.18, -22.97, 'BR'], amsterdam: [4.891, 52.373, 'NL'],
  venice: [12.336, 45.437, 'IT'], santorini: [25.431, 36.418, 'GR'], rothenburg: [10.179, 49.377, 'DE'], prague: [14.411, 50.0865, 'CZ'], sanfrancisco: [-122.4783, 37.8199, 'US'], sydney: [151.2108, -33.8523, 'AU'],
};
const EIGHT = ['istanbul', 'paris', 'newyork', 'tokyo', 'amsterdam', 'venice', 'santorini', 'rothenburg'];

/** first few paths of numbers that are not finite, anywhere in the data */
export function badNumbers(o: unknown, path = '', out: string[] = []): string[] {
  if (out.length > 5) return out;
  if (typeof o === 'number') { if (!Number.isFinite(o)) out.push(path); } else if (o instanceof Float32Array || o instanceof Float64Array) { for (let i = 0; i < o.length; i++) if (!Number.isFinite(o[i])) { out.push(`${path}[${i}/${o.length}]`); break; } }
  else if (Array.isArray(o)) o.forEach((v, i) => badNumbers(v, `${path}[${i}]`, out)); else if (o && typeof o === 'object' && !ArrayBuffer.isView(o)) for (const [k, v] of Object.entries(o)) badNumbers(v, `${path}.${k}`, out);
  return out;
}

const MATS = 'Base Asphalt Sidewalk Cobble Plaza Grass Wood Cemetery Sand TramBed Ballast Pitch Quay Playground Dirt Rock Farmland Snow'.split(' ');
const WATER = 100, isRoad = (m: number) => m === Mat.Asphalt || m === Mat.Cobble || m === Mat.TramBed;
interface CellReport { area: number; want: number; down: number; twice: number; none: number; samples: number; curbBad: number; curb: number; shoreBad: number; shore: number; range: number }
/** exact areas plus point samples through a bin grid over all triangles of the cell */
export function checkCell(c: CellData, wrong?: (what: string, left: number, right: number, x: number, z: number, length: number) => void): CellReport {
  const { v, index, range } = c.ground, w = c.water, B = 6, nx = Math.ceil(c.w / B), nz = Math.ceil(c.d / B), bins: number[][] = Array.from({ length: nx * nz }, () => []), T: number[] = [], M: number[] = [], R: CellReport = { area: 0, want: c.w * c.d, down: 0, twice: 0, none: 0, samples: 0, curbBad: 0, curb: 0, shoreBad: 0, shore: 0, range: 0 };
  const add = (ax: number, az: number, bx: number, bz: number, cx: number, cz: number, m: number) => {
    const a = (bz - az) * (cx - ax) - (bx - ax) * (cz - az); R.area += a / 2; if (a < -0.012 * Math.max(Math.abs(bx - ax) + Math.abs(bz - az), Math.abs(cx - ax) + Math.abs(cz - az))) R.down++; /* a needle may flip when its corner moves by the last half centimetre to the exact cell border */ const t = M.length; M.push(m); T.push(ax, az, bx, bz, cx, cz);
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) + c.w / 2) / B)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) + c.w / 2) / B)), j0 = Math.max(0, Math.floor((Math.min(az, bz, cz) + c.d / 2) / B)), j1 = Math.min(nz - 1, Math.floor((Math.max(az, bz, cz) + c.d / 2) / B));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) bins[j * nx + i].push(t);
  };
  let m = 0; for (let i = 0; i < index.length; i += 3) { while (i >= range[m + 1]) m++; const a = index[i] * 2, b = index[i + 1] * 2, d = index[i + 2] * 2; if (Math.max(a, b, d) >= v.length) { R.range++; continue; } add(v[a], v[a + 1], v[b], v[b + 1], v[d], v[d + 1], m); }
  for (let i = 0; i < w.index.length; i += 3) { const a = w.index[i] * 3, b = w.index[i + 1] * 3, d = w.index[i + 2] * 3; if (Math.max(a, b, d) >= w.v.length) { R.range++; continue; } add(w.v[a], w.v[a + 2], w.v[b], w.v[b + 2], w.v[d], w.v[d + 2], WATER); }
  const at = (x: number, z: number): number[] => { const i = Math.floor((x + c.w / 2) / B), j = Math.floor((z + c.d / 2) / B), o: number[] = []; if (i < 0 || j < 0 || i >= nx || j >= nz) return o; for (const t of bins[j * nx + i]) { const k = t * 6, s = (p: number, q: number) => (T[q] - T[p]) * (z - T[p + 1]) - (T[q + 1] - T[p + 1]) * (x - T[p]); const a = s(k, k + 2), b = s(k + 2, k + 4), d = s(k + 4, k); if (a < 0 && b < 0 && d < 0) o.push(M[t]); } return o; };
  for (let k = 0; k < 3000; k++) { const x = (((k + 0.5) * 0.7548776662) % 1 - 0.5) * c.w, z = (((k + 0.5) * 0.5698402909) % 1 - 0.5) * c.d, n = at(x, z).length; R.samples++; if (n > 1) R.twice++; if (!n) R.none++; }
  // left of (dx,dz) is (dz,-dx)
  const side = (what: string, l: Float32Array, ok: (left: number, right: number) => boolean): [number, number] => { let bad = 0, n = 0; for (let i = 0; i < l.length; i += 4) { const dx = l[i + 2] - l[i], dz = l[i + 3] - l[i + 1], d = Math.hypot(dx, dz); if (d < 0.5) continue; const x = (l[i] + l[i + 2]) / 2, z = (l[i + 1] + l[i + 3]) / 2, u = (dz / d) * 0.02, q = (-dx / d) * 0.02, a = at(x + u, z + q)[0], b = at(x - u, z - q)[0]; if (a === undefined || b === undefined) continue; n++; if (!ok(a, b)) { bad++; wrong?.(what, a, b, x, z, d); } } return [bad, n]; };
  [R.curbBad, R.curb] = side('curb', c.curb, (a, b) => isRoad(a) && !isRoad(b)); [R.shoreBad, R.shore] = side('shore', c.shore, (a, b) => a === WATER && b !== WATER); return R;
}

export interface BridgeReport { n: number; steep: string[]; buried: number; loose: number }
/** decks: grade, distance to the land, and whether their ends meet the land or another deck */
export function checkBridges(B: BridgeDef[], ctx: BlockContext): BridgeReport {
  const R: BridgeReport = { n: B.length, steep: [], buried: 0, loose: 0 }, r = ctx.rect, inside = (x: number, z: number, m: number) => x > r.x0 + m && x < r.x1 - m && z > r.z0 + m && z < r.z1 - m;
  const near = (x: number, y: number, z: number, not: BridgeDef) => B.some((b) => { if (b === not) return false; const p = b.pts; for (let i = 3; i < p.length; i += 3) { const dx = p[i] - p[i - 3], dz = p[i + 2] - p[i - 1], t = Math.min(1, Math.max(0, ((x - p[i - 3]) * dx + (z - p[i - 1]) * dz) / (dx * dx + dz * dz || 1))); if (Math.hypot(p[i - 3] + dx * t - x, p[i - 1] + dz * t - z) < b.width / 2 + 2 && Math.abs(p[i - 2] + (p[i + 1] - p[i - 2]) * t - y) < 0.7) return true; } return false; });
  for (const b of B) {
    const p = b.pts, n = p.length / 3; let g = 0; for (let i = 0; i < n; i++) { const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2]; if (i) { const d = Math.hypot(x - p[i * 3 - 3], z - p[i * 3 - 1]); if (d > 0.5) g = Math.max(g, Math.abs(y - p[i * 3 - 2]) / d); } if (inside(x, z, 0) && y < ctx.y(x, z) - 0.6) R.buried++; }
    if (g > (b.kind === 'rail' ? 0.09 : b.kind === 'road' ? 0.14 : 0.65)) R.steep.push(`${b.kind} ${b.name ?? b.id.slice(0, 8)} ${(g * 100).toFixed(0)}%`);
    for (const k of [0, n - 1]) { const x = p[k * 3], y = p[k * 3 + 1], z = p[k * 3 + 2]; if (inside(x, z, 8) && Math.abs(y - ctx.y(x, z)) > 0.6 && !near(x, y, z, b)) R.loose++; }
  }
  return R;
}
/** largest height difference of decks that cross the common border of two blocks: b is the eastern (axis 0) or southern (axis 2) neighbour of a */
export function seam(a: BlockData, A: BlockContext, b: BlockData, axis: 0 | 2): string {
  const X = axis ? A.rect.z1 : A.rect.x1, o = axis, q = 2 - axis, cut = (B: BridgeDef[]) => B.flatMap((d) => { const r: { z: number; y: number; k: string; n: string }[] = [], p = d.pts, n = `${d.name ?? ''} ${d.id.slice(0, 8)}`; for (let i = 3; i < p.length; i += 3) if (p[i - 3 + o] <= X !== p[i + o] <= X) { const t = (X - p[i - 3 + o]) / (p[i + o] - p[i - 3 + o]), at = p[i - 3 + q] + (p[i + q] - p[i - 3 + q]) * t; if (axis ? at > A.rect.x0 && at < A.rect.x1 : at > A.rect.z0 && at < A.rect.z1) r.push({ z: at, y: p[i - 2] + (p[i + 1] - p[i - 2]) * t, k: d.kind, n }); } return r; });
  const P = cut(a.bridges), Q = cut(b.bridges), bad: string[] = []; let n = 0, dy = 0, alone = 0; for (const p of P) { let m = 9, y = 0, w = ''; for (const c of Q) if (c.k === p.k && Math.abs(c.z - p.z) < m) { m = Math.abs(c.z - p.z); y = c.y - p.y; w = c.n; } if (m > 8) alone++; else { n++; dy = Math.max(dy, Math.abs(y)); if (Math.abs(y) > 0.4) bad.push(`${p.k} ${p.n} ${p.y.toFixed(1)} / ${w} ${(p.y + y).toFixed(1)} at ${p.z.toFixed(0)}`); } }
  return `${n} decks cross, max step ${dy.toFixed(2)} m, ${alone} without partner${bad.length ? `: ${bad.slice(0, 5).join('; ')}` : ''}`;
}

async function main() {
  const argv = process.argv.slice(2), flag = (n: string) => argv.includes(n), ri = argv.indexOf('--runs'), runs = ri >= 0 ? Number(argv[ri + 1]) : 2, names = argv.filter((a, i) => !a.startsWith('--') && (ri < 0 || i !== ri + 1)), src = new DiskSource(), rows: Record<string, string | number>[] = [], notes: string[] = []; let bad = 0;
  const warnings: string[] = [], warn = console.warn; console.warn = (...a: unknown[]) => { warnings.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack?.split('\n')[1]?.trim()}` : String(x))).join(' ')); };
  for (const name of names[0] === 'all' ? Object.keys(PLACES) : names.length ? names : EIGHT) {
    const at = PLACES[name] ?? ((q) => [Number(q[0]), Number(q[1]), q[2] ?? ''] as [number, number, string])(name.split(',')), area = makeArea(at[0], at[1], 0, at[2]), frame = new Frame(area), key = frame.blockAt(0, 0), fail = (m: string) => { bad++; notes.push(`FAIL ${name}: ${m}`); };
    try {
      let ctx!: BlockContext, data!: BlockData, laps: Record<string, number> = {}, best = Infinity, nets = Infinity, load = 0;
      for (let i = 0; i < Math.max(1, runs); i++) { let t = performance.now(); const c0 = await loadContext(src, area, key); load = performance.now() - t; t = performance.now(); buildNets(c0); nets = Math.min(nets, performance.now() - t); ctx = await loadContext(src, area, key); t = performance.now(); const l: Record<string, number> = {}, d = buildBlockFrom(ctx, l); t = performance.now() - t; data = d; if (t < best) { best = t; laps = l; } }
      for (const w of warnings.splice(0)) fail(w); const nan = badNumbers(data); if (nan.length) fail(`not finite: ${nan.join(' ')}`); if (best > 1500) notes.push(`slow ${name}: ${Object.entries(laps).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(' ')}`);
      const S = { area: 0, want: 0, down: 0, twice: 0, none: 0, samples: 0, curbBad: 0, curb: 0, shoreBad: 0, shore: 0, range: 0 }; let worst = 0; const wrongs = new Map<string, string[]>(); for (const c of data.cells) { const r = checkCell(c, flag('--detail') ? (w, a, b, x, z, d) => { const k = `${w} left ${MATS[a] ?? 'Water'} right ${MATS[b] ?? 'Water'}`, l = wrongs.get(k); if (l) l.push(`${(x + c.cx).toFixed(1)},${(z + c.cz).toFixed(1)} (${d.toFixed(1)} m)`); else wrongs.set(k, [`${(x + c.cx).toFixed(1)},${(z + c.cz).toFixed(1)} (${d.toFixed(1)} m)`]); } : undefined); worst = Math.max(worst, Math.abs(r.area / r.want - 1)); for (const k of Object.keys(S) as (keyof CellReport)[]) S[k] += r[k]; }
      for (const [k, l] of [...wrongs].sort((a, b) => b[1].length - a[1].length).slice(0, 8)) notes.push(`${name}: ${l.length} x ${k}: ${l.slice(0, 3).join(' ')}`);
      const br = checkBridges(data.bridges, ctx), sum = (f: (c: CellData) => number) => data.cells.reduce((s, c) => s + f(c), 0);
      if (worst > 0.003) fail(`cell area off by ${(worst * 100).toFixed(2)} %`); if (S.down) fail(`${S.down} triangles face down`); if (S.range) fail(`${S.range} indices out of range`); if (S.twice > S.samples * 0.0005) fail(`${S.twice} of ${S.samples} samples covered twice`); if (S.none > S.samples * 0.002) fail(`${S.none} of ${S.samples} samples uncovered`);
      if (S.curbBad > S.curb * 0.01) fail(`${S.curbBad} of ${S.curb} kerbs with the road on the wrong side`); if (S.shoreBad > S.shore * 0.01) fail(`${S.shoreBad} of ${S.shore} shore lines wrong`); if (br.steep.length) notes.push(`${name}: steep ${br.steep.slice(0, 6).join(', ')}`);
      rows.push({ place: name, load: Math.round(load), nets: Math.round(nets), block: Math.round(best), ground: Math.round(laps.decks + laps.ground), build: Math.round(laps.buildings), scen: Math.round(laps.scenery), 'area%': +(worst * 100).toFixed(4), twice: S.twice, none: S.none, tri: sum((c) => c.ground.index.length / 3), curb: S.curb, kBad: S.curbBad, shore: S.shore, sBad: S.shoreBad, marks: sum((c) => c.markKind.length), cross: sum((c) => c.crossings.length / 6), bridges: br.n, steep: br.steep.length, buried: br.buried, loose: br.loose, rails: data.rails.length, houses: sum((c) => c.buildings.n), trees: sum((c) => c.trees.length / 6), props: sum((c) => c.props.length / 6), walk: data.nets.walk.a.length, drive: data.nets.drive.a.length });
      if (flag('--around')) for (const [side, k2, axis] of [['east', key + 1, 0], ['south', key + (1 << BLOCK_Z), 2]] as const) { const c2 = await loadContext(src, area, k2), d2 = buildBlockFrom(c2); for (const w of warnings.splice(0)) fail(`${side}: ${w}`); const n2 = badNumbers(d2); if (n2.length) fail(`${side} not finite: ${n2.join(' ')}`); notes.push(`${name}: ${side} border ${seam(data, ctx, d2, axis)}`); }
    } catch (e) { fail(e instanceof Error ? `${e.message}\n${e.stack}` : String(e)); }
  }
  console.warn = warn; if (flag('--json')) console.log(JSON.stringify(rows)); else if (rows.length) { const K = Object.keys(rows[0]), W = K.map((k) => Math.max(k.length, ...rows.map((r) => String(r[k]).length))); for (const l of [K, ...rows.map((r) => K.map((k) => String(r[k])))]) console.log(l.map((v, i) => (i ? v.padStart(W[i]) : v.padEnd(W[i]))).join(' ')); }
  for (const n of notes) console.log(n); console.log(bad ? `${bad} problems` : 'all blocks fine'); process.exitCode = bad ? 1 : 0;
}
if (process.argv[1]?.endsWith('check-blocks.ts')) void main();
