/**
 * Straight skeleton of a polygon with holes, by simulating the shrinking wavefront. It is what a carpenter draws when every
 * eave of a house has the same roof pitch: one roof face per wall. Brute force event search, fine for the 4-60 corners of a
 * building. Numerically bad cases are detected afterwards (faces must tile the polygon) and reported as null.
 */
export interface SkeletonFace { /** ring edge index over all rings, in input order */ edge: number; /** node loop, starts with the two base nodes of the edge */ loop: number[] }
export interface Skeleton { /** x,z,t per node; t = distance to the eaves. The first nodes are the input vertices in order */ nodes: number[]; faces: SkeletonFace[]; tmax: number; /** speed of each input vertex (inward bisector) */ speed: number[] }

interface Ev { T: number; kind: 0 | 1; v: WV; e: WV }
class WV {
  prev!: WV; next!: WV; vx = 0; vz = 0; alive = true; reflex = false; anti = false;
  constructor(public x: number, public z: number, public t: number, public el: number, public er: number, public node: number) {}
}
const EPS = 1e-5;

/** @param rings x,z.. outer ring with inside on the right of each edge (clockwise from above), holes the other way round */
export function skeleton(rings: ArrayLike<number>[], maxVerts = 72): Skeleton | null {
  const ex: number[] = [], ez: number[] = [], dx: number[] = [], dz: number[] = [], nodes: number[] = [], speed: number[] = [];
  let live: WV[] = []; let total = 0;
  for (const r of rings) total += r.length / 2;
  if (total < 3 || total > maxVerts) return null;
  let area = 0;
  for (const r of rings) {
    const n = r.length / 2, base = ex.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = r[i * 2], az = r[i * 2 + 1], bx = r[j * 2], bz = r[j * 2 + 1], l = Math.hypot(bx - ax, bz - az);
      if (l < 1e-4) return null;
      ex.push(ax); ez.push(az); dx.push((bx - ax) / l); dz.push((bz - az) / l); nodes.push(ax, az, 0); area += ax * bz - bx * az;
    }
    const vs: WV[] = []; for (let i = 0; i < n; i++) vs.push(new WV(r[i * 2], r[i * 2 + 1], 0, base + ((i + n - 1) % n), base + i, base + i));
    for (let i = 0; i < n; i++) { vs[i].next = vs[(i + 1) % n]; vs[i].prev = vs[(i + n - 1) % n]; }
    live.push(...vs);
  }
  if (area <= 0) return null;
  const nE = ex.length, arcs: number[][] = Array.from({ length: nE }, () => []); let tmax = 0;
  const vel = (v: WV) => {
    // inward normal of an edge direction d is (-dz, dx)
    const ax = -dz[v.el], az = dx[v.el], bx = -dz[v.er], bz = dx[v.er], k = 1 + ax * bx + az * bz;
    v.anti = k < 2e-4; if (v.anti) { v.vx = v.vz = 0; return; }
    v.vx = (ax + bx) / k; v.vz = (az + bz) / k; v.reflex = dx[v.el] * dz[v.er] - dz[v.el] * dx[v.er] < -1e-6;
  };
  for (const v of live) { vel(v); if (v.anti) return null; speed.push(v.vx, v.vz); }
  const node = (x: number, z: number, t: number) => { nodes.push(x, z, t); if (t > tmax) tmax = t; return nodes.length / 3 - 1; };
  const arc = (a: number, b: number, l: number, r: number) => { if (a === b) return; if (l !== r) { arcs[l].push(a, b); arcs[r].push(a, b); } };
  const px = (v: WV, T: number) => v.x + v.vx * (T - v.t), pz = (v: WV, T: number) => v.z + v.vz * (T - v.t);
  const kill = (v: WV, n: number) => { arc(v.node, n, v.el, v.er); v.alive = false; };

  /** a loop of two vertices is a finished ridge */
  const finish = (v: WV, T: number): boolean => {
    const w = v.next; if (w !== v && w.next !== v) return false;
    if (w === v) { v.alive = false; return true; }
    const ax = px(v, T), az = pz(v, T), bx = px(w, T), bz = pz(w, T), a = node(ax, az, T), far = Math.hypot(ax - bx, az - bz) > 1e-3, b = far ? node(bx, bz, T) : a;
    kill(v, a); kill(w, b); if (far) arc(a, b, v.er, w.er);
    return true;
  };
  /** the two fronts beside v run against each other and vanish together: a ridge up to the nearer neighbour */
  const collapse = (v: WV, T: number): WV | null => {
    for (let guard = 0; guard < 200 && v.anti; guard++) {
      if (v.next === v || v.next.next === v) { finish(v, T); return null; }
      const p = v.prev, q = v.next, pX = px(p, T), pZ = pz(p, T), qX = px(q, T), qZ = pz(q, T), dp = Math.hypot(pX - v.x, pZ - v.z), dq = Math.hypot(qX - v.x, qZ - v.z);
      let w: WV;
      if (Math.abs(dp - dq) < 1e-3) { const n = node(pX, pZ, T); kill(v, n); kill(p, n); kill(q, n); w = new WV(pX, pZ, T, p.el, q.er, n); w.prev = p.prev; w.next = q.next; if (p.prev === q) { return null; } }
      else if (dp < dq) { const n = node(pX, pZ, T); kill(v, n); kill(p, n); w = new WV(pX, pZ, T, p.el, v.er, n); w.prev = p.prev; w.next = q; }
      else { const n = node(qX, qZ, T); kill(v, n); kill(q, n); w = new WV(qX, qZ, T, v.el, q.er, n); w.prev = p; w.next = q.next; }
      if (w.prev === w.next && !w.prev.alive) return null;
      w.prev.next = w; w.next.prev = w; vel(w); live.push(w); v = w;
    }
    return v;
  };

  let T = 0;
  for (let guard = 0; guard < total * 6 + 40; guard++) {
    live = live.filter((v) => v.alive);
    for (const v of live) if (v.alive) finish(v, T);
    live = live.filter((v) => v.alive);
    if (!live.length) break;
    let best: Ev | null = null;
    for (const a of live) {
      const b = a.next, e = a.er;
      const len = (b.x - b.vx * b.t - a.x + a.vx * a.t) * dx[e] + (b.z - b.vz * b.t - a.z + a.vz * a.t) * dz[e], rate = (b.vx - a.vx) * dx[e] + (b.vz - a.vz) * dz[e];
      if (rate < -1e-9) { const t = Math.max(T, -len / rate); if (!best || t < best.T - 1e-9) best = { T: t, kind: 0, v: a, e: a }; }
    }
    for (const r of live) {
      if (!r.reflex) continue;
      for (const a of live) {
        const b = a.next, e = a.er; if (a === r || b === r || e === r.el || e === r.er) continue;
        const nx = -dz[e], nz = dx[e], vn = r.vx * nx + r.vz * nz, den = 1 - vn; if (den < 1e-6) continue;
        const d0 = (r.x - ex[e]) * nx + (r.z - ez[e]) * nz; if (d0 - r.t < -1e-3) continue; // behind the front already
        const t = (d0 - vn * r.t) / den; if (t < T - 1e-6 || (best && t >= best.T - 1e-9)) continue;
        const hx = px(r, t), hz = pz(r, t), s = (hx - px(a, t)) * dx[e] + (hz - pz(a, t)) * dz[e], s1 = (px(b, t) - px(a, t)) * dx[e] + (pz(b, t) - pz(a, t)) * dz[e];
        if (s < -1e-3 || s > s1 + 1e-3) continue;
        best = { T: Math.max(T, t), kind: 1, v: r, e: a };
      }
    }
    if (!best) return null;
    T = best.T;
    if (best.kind === 0) {
      const a = best.v, b = a.next, x = (px(a, T) + px(b, T)) / 2, z = (pz(a, T) + pz(b, T)) / 2, n = node(x, z, T);
      kill(a, n); kill(b, n);
      if (b.next === a.prev && b.next.next === a) { kill(b.next, n); continue; }
      const v = new WV(x, z, T, a.el, b.er, n); v.prev = a.prev; v.next = b.next; v.prev.next = v; v.next.prev = v; vel(v); live.push(v);
      if (v.anti) collapse(v, T);
    } else {
      const r = best.v, a = best.e, b = a.next, e = a.er, x = px(r, T), z = pz(r, T), n = node(x, z, T);
      kill(r, n);
      const v1 = new WV(x, z, T, r.el, e, n), v2 = new WV(x, z, T, e, r.er, n), rp = r.prev, rn = r.next;
      v1.prev = rp; rp.next = v1; v1.next = b; b.prev = v1; v2.prev = a; a.next = v2; v2.next = rn; rn.prev = v2;
      vel(v1); vel(v2); live.push(v1, v2);
      if (v1.anti) collapse(v1, T); if (v2.alive && v2.anti) collapse(v2, T);
    }
  }
  if (live.some((v) => v.alive)) return null;

  // faces: walk the arcs of every edge from its end vertex back to its start vertex
  const faces: SkeletonFace[] = []; let sum = 0, base = 0;
  for (const r of rings) {
    const n = r.length / 2;
    for (let i = 0; i < n; i++) {
      const e = base + i, from = base + ((i + 1) % n), to = e, A = arcs[e], used = new Uint8Array(A.length / 2), loop = [to, from]; let cur = from, ok = false;
      for (let g = 0; g <= used.length; g++) {
        if (cur === to) { ok = true; break; }
        let f = -1; for (let k = 0; k < used.length; k++) if (!used[k] && (A[k * 2] === cur || A[k * 2 + 1] === cur)) { f = k; break; }
        if (f < 0) break; used[f] = 1; cur = A[f * 2] === cur ? A[f * 2 + 1] : A[f * 2]; if (cur !== to) loop.push(cur);
      }
      if (!ok) return null;
      // drop coincident nodes left by simultaneous events
      for (let k = loop.length - 1; k > 1; k--) { const a = loop[k] * 3, b = loop[k - 1] * 3; if (k > 2 && Math.hypot(nodes[a] - nodes[b], nodes[a + 1] - nodes[b + 1]) < 1e-3) loop.splice(k, 1); }
      if (loop.length < 3) return null;
      let s = 0; for (let k = 0, j = loop.length - 1; k < loop.length; j = k++) s += nodes[loop[j] * 3] * nodes[loop[k] * 3 + 1] - nodes[loop[k] * 3] * nodes[loop[j] * 3 + 1];
      if (s < -0.02 * area) return null; sum += s; faces.push({ edge: e, loop });
    }
    base += n;
  }
  if (Math.abs(sum - area) > 0.01 * area + 0.02) return null;
  return { nodes, faces, tmax, speed };
}
void EPS;
