/**
 * The landing illustration: a flat travel poster with a ribbon of the whole world passing behind a railway viaduct.
 * Every building is a generic type (dome, pagoda, stepped tower, gabled row...) drawn for this project, not a portrait of a protected design.
 * While a city is being built the train "runs": the two skyline layers slide past at different speeds.
 */
import { constantSvg, h } from './dom';

const D = '#12315f', K = '#0b2145', C = '#1f4e9e', B = '#2b62b8', T = '#1f9e9a', T2 = '#157673', R = '#d8452e', R2 = '#a93322', P = '#fbf8f1', P2 = '#d9d3c4', S = '#ecd9ae', S2 = '#cdb27c', O = '#e88a4a';
const G = 360; // ground line
const n = (v: number) => String(Math.round(v * 10) / 10);
const rect = (x: number, y: number, w: number, hh: number, f: string, rx = 0) => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(hh)}" fill="${f}"${rx ? ` rx="${rx}"` : ''}/>`;
const poly = (f: string, ...p: number[]) => `<path fill="${f}" d="M${p.reduce((s, v, i) => s + (i ? (i % 2 ? ' ' : 'L') : '') + n(v), '')}z"/>`;
const path = (f: string, d: string) => `<path fill="${f}" d="${d}"/>`;
const line = (c: string, w: number, d: string) => `<path fill="none" stroke="${c}" stroke-width="${w}" d="${d}"/>`;
const circle = (x: number, y: number, r: number, f: string) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${f}"/>`;
const at = (x: number, s: string, y = 0) => `<g transform="translate(${x} ${y})">${s}</g>`;
/** two-tone box: lit left, shaded right */
const box = (x: number, top: number, w: number, a: string, b: string, k = 0.68, bottom = G) => rect(x, top, w, bottom - top, a) + rect(x + w * k, top, w * (1 - k), bottom - top, b);
const arch = (x: number, y: number, w: number, hh: number, f: string) => path(f, `M${n(x)} ${n(y)}v${n(-(hh - w / 2))}a${n(w / 2)} ${n(w / 2)} 0 0 1 ${n(w)} 0v${n(hh - w / 2)}z`);
const windows = (x: number, y: number, cols: number, rows: number, dx: number, dy: number, w: number, hh: number, f: string, skip = 0) => { let d = ''; for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) if (!skip || (i * 7 + j * 5) % skip) d += `M${n(x + i * dx)} ${n(y + j * dy)}h${w}v${hh}h${-w}z`; return path(f, d); };
/** dome with lit side; q = pointedness */
const dome = (x: number, y: number, r: number, a: string, b: string, q = 1.16) => {
  const half = (s: number) => `M${n(x)} ${n(y)}h${n(s * r)}C${n(x + s * r)} ${n(y - r * 0.62)} ${n(x + s * r * 0.42)} ${n(y - r * 0.92)} ${n(x)} ${n(y - r * q)}z`;
  return path(a, half(-1)) + path(b, half(1)) + path(a, `M${n(x - 0.5)} ${n(y)}h${n(r * 0.34)}C${n(x + r * 0.36)} ${n(y - r * 0.6)} ${n(x + r * 0.16)} ${n(y - r * 0.9)} ${n(x)} ${n(y - r * q)}z`);
};
const onion = (x: number, y: number, r: number, a: string, b: string) => {
  const half = (s: number) => `M${n(x)} ${n(y)}h${n(s * r * 0.62)}c${n(s * r * 0.62)} ${n(-r * 0.55)} ${n(s * r * 0.5)} ${n(-r * 1.05)} ${n(-s * r * 0.12)} ${n(-r * 1.45)}c${n(-s * r * 0.3)} ${n(-r * 0.22)} ${n(-s * r * 0.45)} ${n(-r * 0.45)} ${n(-s * r * 0.5)} ${n(-r * 0.8)}z`;
  return path(a, half(-1)) + path(b, half(1)) + line(P, 2.5, `M${n(x)} ${n(y - r * 2.2)}v${n(-r * 0.55)}M${n(x - 5)} ${n(y - r * 2.55)}h10`);
};

// --- the types, each at x = 0 on the ground line ------------------------------------------
const mosque = () => {
  const minaret = (x: number, top: number) => rect(x - 5.5, top, 11, G - top, P) + rect(x + 1.5, top, 4, G - top, P2) + rect(x - 9, top + 46, 18, 7, P) + rect(x - 8.500, top + 104, 17, 6, P) + poly(T, x - 7, top, x, top - 40, x + 7, top);
  return minaret(12, 150) + minaret(292, 150)
    + box(42, 292, 220, S, S2, 0.7) + dome(82, 292, 30, T, T2) + dome(222, 292, 30, T, T2) + box(70, 268, 164, S, S2, 0.7, 292) + dome(112, 268, 34, T, T2, 1.05) + dome(192, 268, 34, T, T2, 1.05)
    + box(94, 236, 116, S, S2, 0.68, 270) + windows(102, 246, 8, 1, 13.5, 1, 6, 14, D) + dome(152, 238, 60, T, T2, 1.14) + line(P, 3, 'M152 170v-22') + circle(152, 146, 4, P)
    + [62, 96, 184, 218].map((x) => arch(x, 330, 20, 30, D)).join('') + arch(134, G, 36, 56, D) + windows(60, 300, 10, 1, 20, 1, 7, 7, D);
};
const gables = () => {
  const house = (x: number, w: number, top: number, a: string, b: string, win: string, g: 'step' | 'bell' | 'spout' | 'tri') => {
    const y = top, m = x + w / 2;
    const cap = g === 'step' ? poly(a, x, y, x, y - 10, x + w * 0.16, y - 10, x + w * 0.16, y - 22, x + w * 0.32, y - 22, x + w * 0.32, y - 34, x + w * 0.68, y - 34, x + w * 0.68, y - 22, x + w * 0.84, y - 22, x + w * 0.84, y - 10, x + w, y - 10, x + w, y)
      : g === 'bell' ? path(a, `M${x} ${y}c2-14 ${n(w * 0.26)}-8 ${n(w * 0.28)}-30h${n(w * 0.44)}c${n(w * 0.02)} 22 ${n(w * 0.26)} 16 ${n(w * 0.28)} 30z`)
        : g === 'spout' ? poly(a, x, y, m - 7, y - 28, m - 7, y - 36, m + 7, y - 36, m + 7, y - 28, x + w, y) : poly(a, x, y, m, y - 32, x + w, y);
    return cap + box(x, y - 0.5, w, a, b, 0.8) + windows(x + w * 0.16, y + 8, 3, Math.floor((G - y - 44) / 26), w * 0.26, 26, w * 0.14, 15, win) + rect(m - 5, y - 20, 10, 13, win) + rect(x + w * 0.16, G - 26, w * 0.2, 26, D) + rect(x + w * 0.48, G - 24, w * 0.36, 16, win);
  };
  return house(0, 44, 236, R, R2, P, 'step') + house(44, 40, 220, P, P2, D, 'bell') + house(84, 46, 244, T, T2, P, 'spout') + house(130, 40, 226, S, S2, D, 'step') + house(170, 44, 238, O, R, P, 'bell') + house(214, 40, 250, P, P2, D, 'tri');
};
const mast = () => {
  let s = ''; const w = (y: number) => 5 + (G - y) * -0 + (y - 120) * 0.155;
  for (let y = 150; y < G; y += 30) { const a = w(y), b = w(y + 30); s += `M${n(50 - a)} ${y}L${n(50 + b)} ${y + 30}M${n(50 + a)} ${y}L${n(50 - b)} ${y + 30}M${n(50 - b)} ${y + 30}h${n(2 * b)}`; }
  return line(P, 2.500, s) + line(P, 5, `M${n(50 - w(120))} 120L${n(50 - w(G))} ${G}M${n(50 + w(120))} 120L${n(50 + w(G))} ${G}`) + path(P, 'M30 128h40l-6 16H36z') + rect(33, 119, 34, 9, R) + rect(43, 100, 14, 20, P) + rect(48, 44, 4, 58, P) + rect(48, 62, 4, 12, R) + rect(48, 86, 4, 8, R);
};
const pagoda = () => {
  let s = rect(74, 74, 4, 40, S) + [82, 89, 96].map((y) => rect(69, y, 14, 3, S)).join(''), y = 112;
  for (let i = 0; i < 5; i++) { const w = 26 + i * 9, bw = 17 + i * 7.5; s += path(D, `M${n(76 - w - 12)} ${n(y + 17)}c${n(w * 0.45)}-1 ${n(w * 0.8)}-8 ${n(w * 0.95)}-17h${n((12 + w * 0.05) * 2)}c${n(w * 0.15)} 9 ${n(w * 0.5)} 16 ${n(w * 0.95)} 17l-3 5H${n(76 - w - 9)}z`) + rect(76 - bw, y + 22, bw * 2, 26, R) + rect(76 + bw * 0.4, y + 22, bw * 0.6, 26, R2) + windows(76 - bw + 5, y + 28, 2 + i, 1, (bw * 2 - 12) / (1.2 + i), 1, 6, 12, P); y += 46; }
  return s + rect(8, 344, 136, 16, P) + rect(94, 344, 50, 16, P2) + rect(66, 334, 20, 26, D);
};
const bridge = () => {
  const tower = (x: number) => rect(x - 13, 120, 8, 224, P) + rect(x + 5, 120, 8, 224, P2) + [134, 180, 226].map((y) => rect(x - 13, y, 26, 7, P)).join('') + rect(x - 18, 330, 36, 30, D);
  let hang = ''; for (let i = 1; i < 20; i++) { const x = 120 + i * 14, u = (i - 10) / 10, y = 126 + (1 - u * u) * 148; hang += `M${x} ${n(y)}V286`; }
  for (let i = 1; i < 7; i++) { hang += `M${120 - i * 16} ${n(126 + i * i * 2.6 + i * 9)}V286M${400 + i * 16} ${n(126 + i * i * 2.6 + i * 9)}V286`; }
  return rect(0, 322, 520, 38, T) + windows(20, 334, 13, 1, 39, 1, 20, 2.500, P, 3) + windows(40, 346, 12, 1, 39, 1, 26, 2.500, T2) + line(P, 1.500, hang) + line(P, 5, 'M0 270Q80 220 120 126Q260 424 400 126Q440 220 520 270') + rect(0, 286, 520, 10, D) + rect(0, 296, 520, 4, B) + tower(120) + tower(400)
    + at(214, poly(P, 0, 340, 60, 340, 52, 352, 9, 352) + rect(14, 330, 32, 10, P) + rect(34, 320, 7, 10, R)) + at(312, poly(P, 8, 338, 8, 304, 30, 338) + poly(P2, 5, 338, 5, 310, -8, 338) + poly(D, -10, 341, 32, 341, 26, 349, -5, 349));
};
const towers = () => {
  const setback = (x: number, a: string, b: string, win: string) => box(x, 230, 84, a, b, 0.66) + box(x + 11, 170, 62, a, b, 0.66, 232) + box(x + 22, 122, 40, a, b, 0.66, 172) + box(x + 32, 96, 20, a, b, 0.66, 124) + rect(x + 40.500, 58, 3, 40, P) + windows(x + 8, 240, 6, 7, 12, 17, 5, 10, win, 5) + windows(x + 18, 178, 4, 3, 13, 17, 5, 10, win, 4) + windows(x + 28, 130, 3, 2, 12, 17, 5, 10, win);
  return poly(T, 92, G, 92, 150, 148, 112, 148, G) + poly(T2, 148, G, 148, 112, 166, 128, 166, G) + line(P, 1.500, 'M92 180h56M92 210h56M92 240h56M92 270h56M92 300h56M92 330h56M111 138v222M130 125v235') + setback(0, P, P2, D)
    + box(158, 200, 58, B, C, 0.6) + windows(165, 210, 4, 8, 12.500, 18, 6, 10, S, 3) + setback(204, S, S2, D) + box(288, 246, 50, R, R2, 0.7) + windows(295, 256, 4, 6, 11, 17, 5, 10, P, 6);
};
const onions = () => box(18, 278, 144, P, P2, 0.7) + poly(R, 12, 280, 90, 252, 168, 280) + [[40, 246, 14, R, R2], [140, 246, 14, R, R2]].map(([x, y, r, a, b]) => box((x as number) - 11, y as number, 22, P, P2, 0.6, 282) + onion(x as number, y as number, r as number, a as string, b as string)).join('')
  + box(72, 206, 36, P, P2, 0.62, 270) + windows(78, 216, 3, 1, 10, 1, 5, 26, D) + onion(90, 208, 25, T, T2) + arch(78, G, 24, 42, D) + arch(38, 336, 16, 34, D) + arch(126, 336, 16, 34, D);
const palm = (x: number, top: number, s = 1) => line(D, 5 * s, `M${x} ${G}Q${x + 7 * s} ${(top + G) / 2} ${x} ${top}`) + path(T2, `M${x} ${top}c${-8 * s} ${-14 * s} ${-24 * s} ${-14 * s} ${-32 * s} ${2 * s} ${12 * s} ${-6 * s} ${20 * s} ${-4 * s} ${32 * s} ${-2 * s}zM${x} ${top}c${8 * s} ${-14 * s} ${24 * s} ${-14 * s} ${32 * s} ${2 * s} ${-12 * s} ${-6 * s} ${-20 * s} ${-4 * s} ${-32 * s} ${-2 * s}z`)
  + path(T, `M${x} ${top}c${-14 * s} ${-6 * s} ${-28 * s} ${4 * s} ${-26 * s} ${20 * s} ${6 * s} ${-12 * s} ${14 * s} ${-16 * s} ${26 * s} ${-20 * s}zM${x} ${top}c${14 * s} ${-6 * s} ${28 * s} ${4 * s} ${26 * s} ${20 * s} ${-6 * s} ${-12 * s} ${-14 * s} ${-16 * s} ${-26 * s} ${-20 * s}zM${x} ${top}c${-4 * s} ${-16 * s} ${2 * s} ${-22 * s} ${10 * s} ${-26 * s} ${0 * s} ${10 * s} ${-2 * s} ${18 * s} ${-10 * s} ${26 * s}z`);
const pyramids = () => poly(S, 150, G, 250, 214, 288, G) + poly(S2, 250, 214, 288, G, 352, G) + poly(S, 0, G, 108, 176, 152, G) + poly(S2, 108, 176, 152, G, 226, G) + line(S2, 1.500, 'M66 248h48M44 286h74M20 326h110') + palm(256, 290, 1) + palm(290, 304, 0.8) + palm(22, 306, 0.8);
const columns = () => path(S2, 'M0 360c10-20 30-22 44-26h150c22 4 34 12 42 26z') + rect(34, 328, 168, 8, P) + rect(42, 320, 152, 8, P) + rect(46, 250, 144, 72, D) + [48, 71, 94, 117, 140, 163].map((x) => rect(x, 250, 13, 70, P) + rect(x + 8.500, 250, 4.500, 70, P2) + rect(x - 2, 246, 19, 5, P)).join('') + rect(42, 234, 152, 13, P) + poly(P, 38, 234, 118, 204, 198, 234) + poly(S2, 62, 230, 118, 210, 174, 230);
const island = () => {
  const cube = (x: number, y: number, w: number) => box(x, y, w, P, P2, 0.7);
  return cube(0, 304, 62) + cube(44, 272, 66) + cube(96, 296, 74) + cube(150, 318, 60) + dome(76, 272, 24, '#5c97d2', '#3f7fc4', 1.02) + line(P, 3, 'M76 247v-12M71 239h10') + dome(136, 296, 19, '#5c97d2', '#3f7fc4', 1.02) + arch(12, 336, 12, 20, C) + arch(60, 314, 12, 22, C) + arch(120, 336, 13, 24, C) + rect(30, 318, 10, 13, C) + rect(84, 300, 9, 12, C) + rect(168, 332, 11, 12, C) + arch(80, G, 15, 28, C)
    + poly(P, 212, G, 218, 282, 254, 282, 260, G) + poly(P2, 240, 282, 254, 282, 260, G, 243, G) + poly(R, 210, 284, 236, 252, 262, 284) + line(S, 3, 'M236 272L200 236M236 272L272 308M236 272L272 236M236 272L200 308') + [[200, 236, 1, 1], [272, 236, -1, 1], [200, 308, 1, -1], [272, 308, -1, -1]].map(([x, y, a, b]) => path(P, `M${x} ${y}l${a * 25} ${b * 25} ${a * -9} ${b * 9} ${a * -25} ${b * -25}z`)).join('') + circle(236, 272, 4, D) + arch(230, G, 13, 26, C);
};
const aqueduct = () => { let s = rect(0, 214, 300, 12, S); for (let i = 0; i < 12; i++) { const x = i * 25; s += rect(x, 226, 8, 46, S) + rect(x + 5, 226, 3, 46, S2) + path(S, `M${x + 8} 226v14a8.500 8.500 0 0 1 17 0v-14z`); } s += rect(0, 270, 300, 10, S); for (let i = 0; i < 6; i++) { const x = i * 50; s += rect(x, 280, 13, 80, S) + rect(x + 9, 280, 4, 80, S2) + path(S, `M${x + 13} 280v22a18.500 18.500 0 0 1 37 0v-22z`); } return s + rect(300, 214, 13, 146, S2); };
const stepped = () => { let s = ''; for (let i = 0; i < 7; i++) { const a = i * 14; s += rect(a, 336 - i * 22, 232 - a * 2, 24, S) + rect(232 - a - 34 + i * 2, 336 - i * 22, 34 - i * 2, 24, S2) + rect(a, 336 - i * 22, 232 - a * 2, 3, P); } let st = ''; for (let y = 206; y < G; y += 7) st += `M98 ${y}h36`; return s + rect(96, 202, 40, 158, P) + line(S2, 2, st) + box(88, 170, 56, S, S2, 0.7, 206) + rect(84, 164, 64, 8, R) + rect(98, 180, 10, 26, D) + rect(122, 180, 10, 26, D); };
const campanile = () => box(12, 130, 42, R, R2, 0.66) + rect(6, 124, 54, 8, P) + box(14, 88, 38, P, P2, 0.66, 126) + arch(19, 122, 8, 24, D) + arch(29, 122, 8, 24, D) + arch(39, 122, 8, 24, D) + poly(T, 10, 90, 33, 40, 56, 90) + poly(T2, 33, 40, 56, 90, 40, 90) + line(P, 3, 'M33 42V26') + circle(33, 158, 13, P) + line(D, 2.500, 'M33 158v-8M33 158l6 4') + windows(29, 190, 1, 5, 1, 30, 8, 14, D) + rect(0, 338, 66, 22, P2);
const stupa = () => {
  const bell = (x: number, top: number, s: number) => path(S, `M${x} ${top}c${2 * s} ${30 * s} ${4 * s} ${52 * s} ${14 * s} ${62 * s} ${20 * s} ${8 * s} ${26 * s} ${22 * s} ${28 * s} ${48 * s}h${-84 * s}c${2 * s} ${-26 * s} ${8 * s} ${-40 * s} ${28 * s} ${-48 * s} ${10 * s} ${-10 * s} ${12 * s} ${-32 * s} ${14 * s} ${-62 * s}z`) + path(S2, `M${x} ${top}c${2 * s} ${30 * s} ${4 * s} ${52 * s} ${14 * s} ${62 * s} ${20 * s} ${8 * s} ${26 * s} ${22 * s} ${28 * s} ${48 * s}h${-22 * s}c0 ${-24 * s} ${-4 * s} ${-38 * s} ${-14 * s} ${-48 * s} ${-4 * s} ${-16 * s} ${-6 * s} ${-38 * s} ${-6 * s} ${-62 * s}z`);
  return bell(84, 130, 1.250) + bell(26, 236, 0.560) + bell(142, 236, 0.560) + [0, 1, 2].map((i) => box(20 - i * 10 + 8, 268 + i * 0 + 0, 0, S, S2)).join('') + box(24, 266, 120, P, P2, 0.7, 290) + box(8, 290, 152, R, R2, 0.7, 314) + box(-6, 314, 180, P, P2, 0.7) + windows(6, 324, 8, 1, 21, 1, 9, 22, D) + windows(20, 296, 7, 1, 20, 1, 8, 12, S);
};
const wheel = () => { let s = '', cab = ''; for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6, x = 90 + Math.cos(a) * 78, y = 246 + Math.sin(a) * 78; s += `M90 246L${n(x)} ${n(y)}`; cab += circle(x, y + 5, 7.500, i % 2 ? R : S); } return line(P, 4, 'M90 246L52 360M90 246L128 360') + line(P, 1.500, s) + `<circle cx="90" cy="246" r="78" fill="none" stroke="${P}" stroke-width="4"/><circle cx="90" cy="246" r="64" fill="none" stroke="${P}" stroke-width="1.500"/>` + cab + circle(90, 246, 8, R) + rect(36, 350, 108, 10, D); };
const trees = (w: number) => { let s = ''; for (let x = 8, i = 0; x < w; x += 19, i++) s += i % 3 === 1 ? path(T2, `M${x} ${G}c-9-20-3-48 0-58 3 10 9 38 0 58z`) : circle(x, G - 17 - (i % 2) * 5, 13, i % 2 ? T2 : T) + rect(x - 1.500, G - 16, 3, 16, D); return s; };
const lighthouse = () => path(S2, 'M0 360c12-26 40-30 62-28 24 2 40 12 48 28z') + poly(P, 40, 336, 46, 208, 66, 208, 72, 336) + poly(R, 44.200, 246, 43, 272, 69, 272, 67.800, 246) + poly(R, 41.500, 300, 40.500, 324, 71.500, 324, 70.500, 300) + rect(41, 202, 30, 7, D) + rect(47, 182, 18, 20, S) + poly(R, 44, 183, 56, 168, 68, 183);

const NEAR_W = 3560;
function near(): string {
  const s = rect(0, G - 2, NEAR_W, 62, D)
    + at(20, mosque()) + at(330, trees(60)) + at(392, gables()) + at(660, campanile()) + at(742, bridge()) + at(1276, towers()) + at(1626, trees(40)) + at(1660, pagoda()) + at(1822, trees(50)) + at(1868, columns())
    + at(2120, mast()) + at(2240, onions()) + at(2430, stepped()) + at(2660, palm(10, 280) + palm(34, 304, 0.800)) + at(2720, stupa()) + at(2910, island()) + at(3196, lighthouse()) + at(3318, wheel()) + at(3500, trees(60));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${NEAR_W} 420" preserveAspectRatio="none">${s}</svg>`;
}
const FAR_W = 2800;
function far(): string {
  const f = '#3f7fc4', f2 = '#5c97d2', mount = (x: number, w: number, hh: number) => poly(f, x, G, x + w * 0.46, G - hh, x + w, G) + poly(P, x + w * 0.46, G - hh, x + w * 0.35, G - hh * 0.76, x + w * 0.42, G - hh * 0.68, x + w * 0.47, G - hh * 0.77, x + w * 0.53, G - hh * 0.66, x + w * 0.58, G - hh * 0.78) + poly(f2, x + w * 0.46, G - hh, x + w * 0.58, G - hh * 0.78, x + w * 0.53, G - hh * 0.66, x + w * 0.6, G, x + w, G);
  let city = ''; for (let x = 0, i = 0; x < FAR_W; i++) { const w = 26 + ((i * 37) % 40), hh = 26 + ((i * 53) % 62); city += rect(x, G - hh, w + 1, hh, i % 3 ? f : f2); x += w; }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${FAR_W} 420" preserveAspectRatio="none">${mount(260, 420, 190) + mount(560, 360, 140) + mount(1500, 480, 210) + mount(1860, 330, 130)}<g opacity="1">${city}</g>${at(1090, aqueduct().replaceAll(S2, f).replaceAll(S, f2))}${at(2280, pyramids())}${at(40, dome(60, 300, 56, f2, f, 1.150) + rect(4, 300, 112, 60, f2) + rect(-14, 190, 8, 170, f2) + rect(126, 190, 8, 170, f2))}</svg>`;
}
function viaduct(): string {
  // 120 units per arch, tiles horizontally
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90" preserveAspectRatio="none">${rect(0, 0, 120, 90, T) + windows(14, 70, 2, 1, 58, 1, 26, 2.500, P) + windows(40, 80, 2, 1, 60, 1, 30, 2.500, T2) + path(S, 'M0 14h120v76h-18V72a42 42 0 0 0-84 0v18H0z') + path(S2, 'M102 90V72c0-10-3.500-19-9.500-26 9 5 15.500 14 15.500 26v18z') + rect(0, 10, 120, 6, P) + rect(0, 16, 120, 4, S2) + rect(0, 4, 120, 6, D)}</svg>`;
}
const train = () => {
  const car = (x: number, w: number) => rect(x, 8, w, 34, P, 5) + rect(x, 27, w, 9, R) + windows(x + 10, 14, Math.floor((w - 14) / 19), 1, 19, 1, 13, 10, D) + rect(x + 14, 41, 22, 6, K, 3) + rect(x + w - 36, 41, 22, 6, K, 3);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 372 48">${car(0, 118)}${car(122, 118)}${path(P, 'M244 13a5 5 0 0 1 5-5h84c22 0 34 16 37 29 .6 3-1.500 5-5 5H249a5 5 0 0 1-5-5z') + path(R, 'M244 27h119.500c2.600 3.500 4.400 6.500 5.500 9H244z') + windows(254, 14, 4, 1, 19, 1, 13, 10, D) + path(D, 'M333 14h7c9 2 15 6 19 10h-26z') + rect(258, 41, 22, 6, K, 3) + rect(328, 41, 22, 6, K, 3) + rect(117, 16, 6, 22, D) + rect(239, 16, 6, 22, D)}</svg>`;
};
function sky(): string {
  let beams = ''; const cx = 1010, cy = 372, N = 26; for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, b = a + Math.PI / N; beams += `M${cx} ${cy}L${n(cx + Math.cos(a) * 2200)} ${n(cy + Math.sin(a) * 2200)}L${n(cx + Math.cos(b) * 2200)} ${n(cy + Math.sin(b) * 2200)}z`; }
  const cloud = (x: number, y: number, s: number) => `<g transform="translate(${x} ${y}) scale(${s})">${rect(0, 20, 190, 12, P, 6) + rect(34, 6, 96, 12, P, 6) + rect(-46, 34, 150, 9, P, 4.500)}</g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1440 700" preserveAspectRatio="xMidYMax slice">${rect(0, 0, 1440, 700, C) + path('#2556a9', beams)}<circle cx="${cx}" cy="${cy}" r="196" fill="${O}"/><circle cx="${cx}" cy="${cy}" r="164" fill="${R}"/><g class="clouds">${cloud(1130, 150, 1) + cloud(760, 270, 0.720)}</g></svg>`;
}

/** Builds the poster. CSS class "run" on the element starts the journey past the skyline. */
export function poster(): HTMLElement {
  const strip = (cls: string, svg: string) => { const a = constantSvg(svg); return h('div', `rib ${cls}`, a, a.cloneNode(true)); };
  const v = h('div', 'via'); v.style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(viaduct())}")`;
  return h('div', { class: 'poster', 'aria-hidden': 'true' }, h('div', 'psky', constantSvg(sky())), strip('far', far()), strip('near', near()), v, h('div', 'train', constantSvg(train())));
}
export const POSTER = { nearW: NEAR_W, farW: FAR_W };
