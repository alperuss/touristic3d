/** centreline with arc length, heading and the offset direction to the left at every station */
export interface Station { s: number; x: number; y: number; z: number; tx: number; tz: number; lx: number; lz: number }
export function stations(p: ArrayLike<number>, ox: number, oz: number, step: number, extra: number[] = []): Station[] {
  const n = p.length / 3, cum = [0]; for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(p[i * 3] - p[i * 3 - 3], p[i * 3 + 2] - p[i * 3 - 1])); const L = cum[n - 1]; if (!(L > 0.05)) return [];
  const S = new Set<number>([0, L]); for (const c of cum) S.add(c); const k = Math.max(1, Math.round(L / step)); for (let i = 1; i < k; i++) S.add((L * i) / k); for (const e of extra) if (e > 0 && e < L) S.add(e);
  const ss = [...S].sort((a, b) => a - b).filter((s, i, a) => !i || s - a[i - 1] > 0.02 || s === L), dir = (i: number): [number, number] => { const dx = p[i * 3 + 3] - p[i * 3], dz = p[i * 3 + 5] - p[i * 3 + 2], l = Math.hypot(dx, dz) || 1; return [dx / l, dz / l]; }; let i = 0; const o: Station[] = [];
  for (const s of ss) {
    while (i < n - 2 && cum[i + 1] < s - 1e-6) i++; while (i < n - 2 && cum[i + 1] - cum[i] < 1e-6) i++; const l = cum[i + 1] - cum[i] || 1e-6, t = Math.min(1, Math.max(0, (s - cum[i]) / l)), [ax, az] = dir(i); let tx = ax, tz = az, k = 1;
    if (t > 1 - 1e-6 && i < n - 2) { const [bx, bz] = dir(i + 1), m = Math.hypot(ax + bx, az + bz); if (m > 0.3) { tx = (ax + bx) / m; tz = (az + bz) / m; k = Math.min(1.6, 1 / (tx * ax + tz * az)); } }
    o.push({ s, x: p[i * 3] + (p[i * 3 + 3] - p[i * 3]) * t - ox, y: p[i * 3 + 1] + (p[i * 3 + 4] - p[i * 3 + 1]) * t, z: p[i * 3 + 2] + (p[i * 3 + 5] - p[i * 3 + 2]) * t - oz, tx, tz, lx: tz * k, lz: -tx * k });
  }
  return o;
}
/** Leaves out the stations a straight piece does without. Ends and what `keep` names stay. @param flat metres sideways, @param level metres in height that may be lost, @param reach longest piece from this station on */
export function thin(st: Station[], flat: number, level: number, reach: (i: number) => number, keep?: (i: number) => boolean, y: (i: number, side: number) => number = (i) => st[i].y): number[] {
  const n = st.length, o = [0]; let a = 0;
  for (let e = 2; e < n; e++) {
    let ok = !keep?.(e - 1) && st[e].s - st[a].s <= reach(a); const p = st[a], q = st[e], dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1e-6;
    for (let i = a + 1; ok && i < e; i++) { const m = st[i], f = ((m.x - p.x) * dx + (m.z - p.z) * dz) / (l * l); if (Math.abs((m.x - p.x) * dz - (m.z - p.z) * dx) / l > flat || f < 0 || f > 1) ok = false; else for (const side of [-1, 1]) if (Math.abs(y(a, side) + (y(e, side) - y(a, side)) * f - y(i, side)) > level) ok = false; }
    if (!ok) { a = e - 1; o.push(a); }
  }
  if (n > 1) o.push(n - 1); return o;
}
