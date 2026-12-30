/** Ruins of Mesoamerica: stepped temple mounds, dance platforms, palaces with rows of doorways and ball court walls. The front with the stair looks to -z. */
import { type Builder, chamfer, K, PI, rect, tint, type P2 } from './kit';
import { clamp, type Ctx } from './parts';

const FLAT = /plataf|platform|tzompan|cr[aá]neo|calavera|venus|[aá]guila|altar|adoratorio/i, PALACE = /palac|casa|edificio|conjunto|cuadr|convento|monjas|residenc|gobernador|house|palace/i, COLUMNS = /guerrer|warrior|column|mercado/i;

/** straight flight up the side of a mound in the wall frame of that side: foot at z0, head at z1 */
function flight(b: Builder, w: number, z0: number, z1: number, H: number, st: number) {
  const n = b.near ? clamp(Math.round(H / 0.3), 3, 80) : clamp(Math.round(H / 2), 2, 9), dz = (z0 - z1) / n, dy = H / n; b.mat(K.Ashlar, tint(st, 1.04));
  for (let i = 0; i < n; i++) { const z = z0 - i * dz, y = i * dy; b.quad([-w, y, z], [w, y, z], [w, y + dy, z], [-w, y + dy, z], [0.7, 0.7, 1, 1]); b.quad([-w, y + dy, z], [w, y + dy, z], [w, y + dy, z - dz], [-w, y + dy, z - dz], [1, 1, 0.75, 0.75]); }
  const t = clamp(w * 0.2, 0.35, 1), up = Math.min(0.35, H * 0.12); b.quad([-w, -2, z0], [w, -2, z0], [w, 0, z0], [-w, 0, z0]);
  for (const e of [-1, 1]) b.at(e * (w + t / 2), 0, 0, -PI / 2, () => b.plate(([[z1 - 0.4, 0], [z1 - 0.4, H + up], [z1, H + up], [z0 + 0.35, Math.min(0.8, H * 0.3)], [z0 + 0.35, -2], [z1, -2]] as P2[]).reverse(), t));
}
/** a vaulted range: doorways in a plain wall, a deep frieze above them; the roof comb of the Peten on request */
function range(b: Builder, w: number, d: number, h: number, st: number, comb: number, carved: boolean) {
  const n = w < 6 ? 1 : Math.max(3, Math.round(w / 5) | 1), hw = h * 0.56, dh = Math.min(hw * 0.86, 2.7), dw = Math.min(1.7, (w / n) * 0.45);
  b.mat(K.Ashlar, st); b.sides(w, d, (s, l) => b.wall(l, hw, s === 0 || (s === 2 && n > 3) ? Array.from({ length: n }, (_, i) => ({ x: ((i + 0.5) / n - 0.5) * (l - 0.8), y: 0, w: dw, h: dh, fill: 'dark' as const, depth: 0.9 })) : s === 2 ? [] : d > 6 ? [{ x: 0, y: 0, w: dw, h: dh, fill: 'dark' as const, depth: 0.9 }] : []));
  b.mould(rect(w, d), true, [[0, hw], [0.28, hw + h * 0.04], [0.28, hw + h * 0.09], [0.05, hw + h * 0.11], [0.05, h * 0.88], [0.32, h * 0.92], [0.36, h], [-0.5, h]]); b.slab(rect(w - 0.8, d - 0.8), h - 0.01);
  if (b.near && carved) b.sides(w, d, (_s, l) => b.as(K.Carved, tint(st, 0.93), () => { const m = Math.max(2, Math.round(l / 2.6)), y = hw + h * 0.13, fh = h * 0.73 - hw; for (let i = 0; i < m; i++) b.box(((i + 0.5) / m - 0.5) * (l - 0.4), y, 0, ((l - 0.4) / m) * (i & 1 ? 0.45 : 0.8), fh, 0.3, 0.04); }));
  if (comb) b.as(K.Carved, tint(st, 0.9), () => { let y = h; for (const [k, f] of [[1, 0.42], [0.86, 0.36], [0.6, 0.22]]) { b.box(0, y, d * 0.12, w * 0.72 * k, comb * f, d * 0.26 * k, 0.12); y += comb * f; } });
}
/** a wall that stands to half its height, with gaps where doors were */
function stubs(b: Builder, w: number, d: number, h: number, st: number, r: () => number) {
  b.mat(K.Rubble, tint(st, 0.96)); b.sides(w, d, (_s, l) => { const n = Math.max(2, Math.round(l / 2.4)); for (let i = 0; i < n; i++) if (r() < 0.78) b.box(((i + 0.5) / n - 0.5) * l, -0.1, -0.4, l / n + 0.02, h * (0.25 + 0.75 * r()), 0.8, 0.07); });
}

export function maya({ b, near, w, d, h, r, cc, name }: Ctx) {
  const st = tint(cc === 'MX' ? 0xbbb19d : 0xada693, 0.94 + 0.1 * r()); b.flood = 1;
  if (w / d > 4.2 && h > 4.5) { // side of a ball court: sloping bench, tall wall, ring, a small temple at one end
    const db = d * 0.36, bh = Math.min(1.7, h * 0.24), z = d / 2; b.mat(K.Ashlar, st);
    b.at(0, 0, -z, PI, () => b.quad([-w / 2, bh * 0.75, 0], [w / 2, bh * 0.75, 0], [w / 2, bh, -db], [-w / 2, bh, -db])); b.prism(rect(w, db).map(([x, q]) => [x, q - z + db / 2] as P2), -2, bh * 0.75, { cap: false });
    const back = rect(w, d - db).map(([x, q]) => [x, q + db / 2] as P2); b.mat(near ? K.Rubble : K.Ashlar, st); b.mould(back, true, [[0.1, -2], [0, h * 0.84], [0.22, h * 0.87], [0.22, h * 0.97], [0, h]]); b.slab(back, h - 0.01);
    if (near) { b.at(0, h * 0.72, -z + db, PI, () => b.at(0, 0, 0.7, PI / 2, () => { const q: [number, number, number][] = []; for (let i = 0; i <= 14; i++) q.push([Math.cos((i * PI) / 7) * 0.45, Math.sin((i * PI) / 7) * 0.45, 0]); b.as(K.Carved, st, () => b.tube(q, 0.17, 6, false)); })); b.at(0, 0, -z + db * 0.96, PI, () => b.as(K.Carved, tint(st, 0.92), () => { for (const x of [-0.32, 0, 0.32]) b.box(x * w, bh, 0, w * 0.1, 1.1, 0.24, 0.04); })); }
    b.at(w * 0.36, h, db / 2, 0, () => range(b, Math.min(12, w * 0.16), Math.min((d - db) * 0.8, 7), 4.4, st, 0, true)); return;
  }
  const flat = FLAT.test(name) || h < 3.4, palace = !flat && PALACE.test(name), four = (flat || w * d > 1100) && w / d < 1.3 && w / d > 0.77 && !palace && cc === 'MX', col = COLUMNS.test(name), tall = !flat && !palace && cc !== 'MX' && h > 18;
  const top = flat ? 0 : palace ? h * 0.55 : clamp(h * 0.24, 2.6, 5.5), comb = tall ? h * 0.2 : 0, H = Math.max(0.6, h - top - comb), n = clamp(Math.round(H / (palace ? 3.2 : 2.7)), 1, 9), ht = H / n, s = Math.min(ht * (tall ? 0.62 : 0.95), (0.29 * Math.min(w, d)) / n), e = s + 0.5;
  const bw = w - (four ? 2 * e : 0), bd = d - (four ? 2 : 1) * e, cz = four ? 0 : e / 2, sw = clamp((four ? Math.min(bw, bd) : bw) * (palace ? 0.13 : 0.17), 1, 6);
  b.at(0, 0, cz, 0, () => {
    for (let i = 0; i < n; i++) { const p = chamfer(bw - 2 * i * s, bd - 2 * i * s, Math.min(1, s * 0.6)), y = i * ht, c = Math.min(0.24, ht * 0.12); b.mat(near ? K.Rubble : K.Ashlar, tint(st, 0.95 + 0.05 * (i % 2))); b.mould(p, true, [[0.14, i ? y : -2.5], [-c, y + ht * 0.58], [0.04, y + ht * 0.62], [0.04, y + ht], [-0.3, y + ht]]); b.slab(p, y + ht - 0.01); }
    if (near) for (let i = 0; i < Math.min(n, 9); i++) b.sides(bw - 2 * i * s, bd - 2 * i * s, (side, l) => { if (!flat && n > 3 && i % 2) return; const a = side === 0 || four ? sw + 1.2 : 0, len = l / 2 - 1.2 - a, m = Math.max(1, Math.round(len / 3)); if (len < 1.4) return; b.as(flat ? K.Carved : K.Ashlar, tint(st, flat ? 0.92 : 1), () => { for (const q of [-1, 1]) for (let k = 0; k < m; k++) b.box(q * (a + ((k + 0.5) * len) / m), i * ht + ht * 0.66, 0.03, (len / m) * 0.76, ht * 0.27, 0.12, 0.03); }); });
    for (const side of four ? [0, 1, 2, 3] : [0]) { const half = (side % 2 ? bw : bd) / 2; b.at(0, 0, 0, [PI, PI / 2, 0, -PI / 2][side], () => flight(b, sw, half + s + 0.1, half - (n - 1) * s - 0.1, H, st)); }
    const tw = bw - 2 * (n - 1) * s - 1.6, td = bd - 2 * (n - 1) * s - 1.6; if (flat || tw < 3 || td < 2.4) return;
    b.at(0, H, 0, 0, () => {
      if (palace) b.at(0, 0, td * 0.1, 0, () => range(b, tw * 0.94, Math.min(td * 0.7, 12), top, st, 0, true));
      else if (!name && r() < 0.6) stubs(b, tw * 0.8, td * 0.7, top * 0.7, st, r);
      else b.at(0, 0, td * 0.14, 0, () => range(b, Math.min(tw * 0.84, tall ? 10 : 20), Math.min(td * 0.64, 13), top, tint(st, 1.03), comb, !tall));
      if (col) for (let x = sw + 0.8; x < tw / 2 - 0.5; x += 2.6) for (const e of [-1, 1]) b.box(e * x, 0, -td / 2 + 0.5, 0.75, 2.6, 0.75, 0.05);
    });
  });
}
