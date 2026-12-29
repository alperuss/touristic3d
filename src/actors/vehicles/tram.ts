/** Modern five-section low-floor street tram, bidirectional, our own neutral design. 30 m, doors on both sides. */
import * as THREE from 'three';
import { VEHICLES } from '../../contracts';
import { inside, Pat, S, surf, type PersonPlace, type Surf, type Vehicle, type VehicleOptions } from './base';
import { bodySection, Builder, rect, roundPoly, vary, type V2, type V3 } from './rail/geo';
import { bellows, curve, decal, endFrame, glassSurf, leaves, lining, Nose, noseSkin, outline, portal, RUBBER, skin, win, type Opening, type Row, type Win } from './rail/shell';
import { bar, cab, duct, hvac, M, pantograph, rail, screen, seat, stopButton, straps, wheelset, wiper } from './rail/parts';
import { axleBone, bogieBone, cached, doorBone, FAR_WINDOW, RailVehicle, sectionBone, signPlan, type Bone, type RailModel, type SectionDef } from './rail/rig';
void curve;

const V = VEHICLES.tram, F = V.floor, GAP = 0.26, D0 = F - 0.015, D1 = 2.5, CEIL = 2.66;
const SEC = bodySection([[1.2, 0.1], [1.288, 0.3], [1.322, 0.62], [1.325, 0.98], [1.322, 1.7], [1.306, 2.5], [1.29, 2.72]], 3.14, 2.6), INN = bodySection([[1.215, F], [1.232, 0.6], [1.235, 1.0], [1.222, 2.5], [1.19, 2.545]], CEIL, 3.2, 10);
const JOINTS = [-9.6, -3.2, 3.2, 9.6], DOORS: Opening[] = V.doors.map((d) => ({ z: d.z, w: d.w, y0: D0, y1: D1 }));
const SECTIONS: SectionDef[] = [{ z0: -15, z1: -9.6, gear: 'path', a: -14.2 }, { z0: -9.6, z1: -3.2, gear: 'path' }, { z0: -3.2, z1: 3.2, gear: 'path' }, { z0: 3.2, z1: 9.6, gear: 'path' }, { z0: 9.6, z1: 15, gear: 'path', b: 14.2 }];
const BOGIES = [-13.15, 0, 13.15], WB = 1.7, WR = 0.165;
const BONES: Bone[] = [0, 1, 2, 3, 4].map(sectionBone); const B_BOGIE = BONES.length; for (const z of BOGIES) BONES.push(bogieBone(z, WB)); const B_AXLE = BONES.length; for (const z of BOGIES) for (const s of [-1, 1]) BONES.push(axleBone(z, WB, z + s * WB / 2, WR));
const B_DOOR = BONES.length; for (let i = 0; i < 5; i++) for (const side of [1, -1] as const) for (const dir of [-1, 1] as const) BONES.push(doorBone(sectionBone(i), side, dir, 0.655, 0.062));
const secOf = (z: number) => { let i = 0; while (i < 4 && z > JOINTS[i]) i++; return i; }, leafBone = (z: number, side: 1 | -1, dir: 1 | -1) => B_DOOR + secOf(z) * 4 + (side > 0 ? 0 : 2) + (dir > 0 ? 1 : 0);

const WY: V2 = [1.06, 2.42], cabWin: Win = { pts: [[-13.92, 1.08], [-12.5, 1.08], [-12.5, 2.4], [-13.28, 2.4]], r: 0.1 };
/** one entry per section in its own half: section 0/1 also serve 4/3 turned round */
const PARTS: { z0: number; z1: number; wins: Win[] }[] = [
  { z0: -15, z1: -9.6 - GAP, wins: [cabWin, win(-10.78, -10.0, WY[0], WY[1])] },
  { z0: -9.6 + GAP, z1: -3.2 - GAP, wins: [win(-9.18, -7.27, WY[0], WY[1]), win(-5.53, -3.62, WY[0], WY[1])] },
  { z0: -3.2 + GAP, z1: 3.2 - GAP, wins: [win(-2.78, -0.87, WY[0], WY[1]), win(0.87, 2.78, WY[0], WY[1])] },
];
const WINFAR = surf(0x302b24, 0.1, 0, { lamp: FAR_WINDOW });
const NOSE = new Nose(SEC, -15, { lean: [[0.1, 0.26], [0.34, 0.07], [0.66, 0], [0.98, 0.06], [1.6, 0.34], [2.5, 0.9], [2.72, 1.1]], leanTop: 2.05, depth: [[0.1, 0.72], [0.98, 0.76], [2.5, 0.72]], depthTop: 0.8, n: 2.5 });

function build(color: string): RailModel {
  const acc = new THREE.Color(color), b = new Builder(), i = new Builder(), g = new Builder(), far = new Builder(), fg = new Builder(), places: PersonPlace[] = [];
  const white = surf(0xe9e8e3, 0.3, 0.05), grey = surf(0x33383d, 0.5, 0.05), accent = surf(acc, 0.3, 0.05), band = surf(0x0e1012, 0.12, 0), roof = surf(0xb9bdbf, 0.55, 0.05), under = surf(0x17181a, 0.95, 0, { occ: 0.25 });
  const rowsFor = (first: boolean): Row[] => [{ y0: 0.1, y1: D0, s: grey }, { y0: D0, y1: 0.47, s: accent }, { y0: 0.47, y1: 0.98, s: first ? accent : white }, { y0: 0.98, y1: D1, s: band }, { y0: D1, y1: 2.55, s: accent }, { y0: 2.55, y1: 2.72, s: white }];
  const wallIn = inside(surf(0xdfddd6, 0.55), 0.5), wallLow = inside(surf(0x9aa2a6, 0.6), 0.45), ceil = inside(surf(0xeceae5, 0.6), 0.55), wood = inside(surf(0xd8c5a4, 0.45), 0.5), floor = inside(surf(0x59616a, 0.75, 0, { pat: Pat.Vinyl }), 0.42), sill = inside(surf(0xb9bcbd, 0.35, 0.7, { pat: Pat.Tread }), 0.6), jamb = inside(surf(0x33383c, 0.6), 0.45);
  const rowsIn: Row[] = [{ y0: F, y1: 0.98, s: wallLow }, { y0: 0.98, y1: D1, s: wallIn }], fabric = inside(surf(acc.clone().multiplyScalar(0.28).lerp(new THREE.Color(0x232a36), 0.6), 0.92, 0, { pat: Pat.Fabric }), 0.5), seatS = { fabric, shell: inside(surf(0x5b636b, 0.45), 0.5) }, glass = glassSurf(0x1c2425, 0.4);

  /** shell and end fittings of a section, written in the coordinates of the front half */
  const shell = (k: number, bone: number, head: boolean) => {
    const P = PARTS[k], doors = DOORS.filter((d) => secOf(d.z) === k), first = k === 0; b.bone = i.bone = g.bone = far.bone = fg.bone = bone;
    const o = { sec: SEC, z0: P.z0, z1: P.z1, roof, doors, nose: first ? NOSE : undefined };
    // the cab part of the first section is painted in the line colour up to the door
    if (first) { skin(b, g, { ...o, rows: rowsFor(true), wins: [cabWin], doors: [], z1: doors[0].z - doors[0].w / 2, glass }); skin(b, g, { ...o, rows: rowsFor(false), nose: undefined, z0: doors[0].z - doors[0].w / 2, wins: P.wins.slice(1), glass }); }
    else skin(b, g, { ...o, rows: rowsFor(false), wins: P.wins, glass });
    lining(i, { inner: INN, outer: SEC, z0: first ? -12.4 : P.z0, z1: P.z1, rows: rowsIn, ceiling: ceil, doors, wins: P.wins.filter((w) => w !== cabWin), reveal: 0.05, jamb });
    skin(far, fg, { ...o, rows: rowsFor(false), wins: [], db: 0.5, roofDb: 0.35 }); // far version
    far.sides(() => { for (const w of P.wins) far.patch(w.pts.map(([z, y]): V2 => [z, y]), [], (z, y) => [SEC.x(y), y, z], [1, 0, 0], WINFAR, { lift: 0.012 }); for (const d of doors) for (const s of [-1, 1]) { const c = d.z + s * d.w / 4; far.patch(rect(c - d.w / 4 + 0.02, D0, c + d.w / 4 - 0.02, 0.98), [], (z, y) => [SEC.x(y), y, z], [1, 0, 0], accent, { lift: -0.03, db: 0.35 }); far.patch(rect(c - d.w / 4 + 0.09, 0.98, c + d.w / 4 - 0.09, 2.4), [], (z, y) => [SEC.x(y), y, z], [1, 0, 0], WINFAR, { lift: -0.03 }); far.patch(rect(c - d.w / 4, 0.98, c + d.w / 4, D1), [], (z, y) => [SEC.x(y), y, z], [1, 0, 0], band, { lift: -0.045 }); } });
    b.boxc(-1.16, 0.13, P.z0 + (first ? 0.9 : 0.05), 1.16, 0.3, P.z1, under); far.boxc(-1.16, 0.13, P.z0 + (first ? 0.9 : 0.05), 1.16, 0.3, P.z1, under, 0, '+y');
    // gangway frames
    const inO = outline(INN, F, 12), pass = portal(0.79, F, 2.26, 0.16), ends = first ? [P.z1] : k === 1 ? [P.z0, P.z1] : [P.z0, P.z1];
    for (const z of ends) { const d = z === P.z1 ? 1 : -1; endFrame(b, outline(SEC, 0.12, 16), portal(0.78, F - 0.01, 2.27, 0.16), z, d as 1, vary(grey, { occ: 0.4 })); endFrame(i, inO, pass, z - d * 0.03, -d as 1, wood); i.ribbon(pass.map(([x, y]): V3 => [x, y, z - d * 0.03]), pass.map(([x, y]): V3 => [x, y, z + d * 0.02]), jamb, { closed: true, to: [0, 1.3, z] }); endFrame(far, outline(SEC, 0.12, 6), [], z, d as 1, grey); }
    // floor with door sills and warning strips
    const fz0 = first ? -12.4 : P.z0; i.quad([-1.215, F, P.z1 + 0.05], [1.215, F, P.z1 + 0.05], [1.215, F, fz0 - (first ? 0 : 0.05)], [-1.215, F, fz0 - (first ? 0 : 0.05)], floor);
    for (const d of doors) i.sides(() => { const h = d.w / 2; i.quad([1.215, F + 0.001, d.z - h], [1.215, F + 0.001, d.z + h], [1.325, F - 0.004, d.z + h], [1.325, F - 0.004, d.z - h].map((v) => v) as V3, sill); i.quad([1.1, F + 0.003, d.z + h], [1.215, F + 0.003, d.z + h], [1.215, F + 0.003, d.z - h], [1.1, F + 0.003, d.z - h], inside(surf(0xe9b52e, 0.6, 0), 0.5)); i.box(1.17, D1 + 0.03, d.z, 0.05, 0.05, d.w * 0.7, vary(jamb, { k: 1.2 }), 0.01); for (const s of [-1, 1]) i.box(1.145, D1 + 0.03, d.z + s * d.w * 0.3, 0.012, 0.025, 0.09, M.doorLamp, 0.004); });
    // light strips and the maintenance flap line of the ceiling
    const lz0 = first ? -12.3 : P.z0 + 0.12, lz1 = P.z1 - 0.12; i.sides(() => { i.boxc(0.48, CEIL - 0.045, lz0, 0.66, CEIL + 0.02, lz1, vary(ceil, { k: 0.9 }), 0.012); i.boxc(0.51, CEIL - 0.049, lz0 + 0.03, 0.63, CEIL - 0.04, lz1 - 0.03, M.lampW, 0.003); }); i.boxc(-0.3, CEIL - 0.012, lz0, 0.3, CEIL + 0.01, lz1, inside(surf(0xd5d6d4, 0.6, 0, { pat: Pat.Perf }), 0.5), 0.004);
    if (first) front(head);
    // roof: side screens and equipment
    const rz0 = first ? -12.35 : P.z0 + 0.1, rz1 = P.z1 - 0.1, fair: V2[] = [[1.15, 2.93], [1.17, 2.96], [1.05, 3.33], [1.01, 3.36], [0.975, 3.34], [1.08, 2.95]];
    for (const q of [b, far]) q.sides(() => { q.prism(roundPoly(fair, q === b ? 0.02 : 0, 2), rz0, rz1, white, { bevel: q === b ? 0.02 : 0 }); });
    b.sides(() => { const n = Math.round((rz1 - rz0) / 1.25); for (let j = 0; j < n; j++) { const z = rz0 + (rz1 - rz0) * (j + 0.5) / n, h = (rz1 - rz0) / n * 0.38; if (j % 2 === 0) b.patch(rect(z - h, 3.03, z + h, 3.24, 0.03, 2), [], (u, y) => [1.17 - (y - 2.96) * 0.324, y, u], [1, 0.3, 0], vary(M.louvre, { k: 0.7 }), { lift: 0.004 }); } });
  };
  const front = (head: boolean) => {
    noseSkin(b, g, NOSE, { rows: rowsFor(true), roof, screen: [[-0.79, 1.07], [0.79, 1.07], [0.75, 2.42], [-0.75, 2.42]], screenR: [0.05, 0.05, 0.07, 0.07], bandRow: 3, glass: glassSurf(0x141c1a, 0.26) });
    // inner side of the front, seen through the windscreen
    const dark = inside(surf(0x3c4247, 0.8), 0.35), t = (y: number) => SEC.y(y); for (const [y0, y1, h] of [[0.3, 0.98, 0], [0.98, D1, 1], [D1, 2.7, 0]] as const) i.patch(rect(-0.97, t(y0), 0.97, t(y1)), h ? [roundPoly([[-0.8, 1.05], [0.8, 1.05], [0.76, 2.44], [-0.76, 2.44]], 0.06, 4).map(([a, y]): V2 => [a, t(y)])] : [], NOSE.map, [0, -0.1, 1], dark, { da: 0.13, db: 0.25, lift: 0.055 });
    i.quad([-1.0, 2.7, -12.4], [-1.0, 2.7, -13.6], [1.0, 2.7, -13.6], [1.0, 2.7, -12.4], dark); i.quad([-1.2, F, -12.4], [1.2, F, -12.4], [0.9, F, -14.6], [-0.9, F, -14.6], floor);
    i.sides(() => { const w = cabWin; i.patch([[-12.4, F], [-12.4, D1], [-13.3, D1], [-14.05, 0.98], [-14.1, F]], [roundPoly(w.pts, 0.1, 4)], (z, y) => [INN.x(y), y, z], [-1, 0, 0], dark, { db: 0.6 }); });
    for (const a of [-1, 1]) wiper(b, NOSE, a * 0.12, 1.02, a * 0.42, 1.62);
    // lamp clusters
    b.sides((s) => {
      const lens = surf(0x101316, 0.08), L = (p: V2[], r: number, q: Surf, l: number) => decal(b, NOSE, p, r, q, l);
      L([[0.36, 0.69], [0.7, 0.75], [0.73, 0.89], [0.35, 0.84]], 0.03, lens, 0.008);
      const y = (a: number) => 0.765 + (a - 0.36) * 0.17, disc = (a: number, r: number, q: Surf) => L(Array.from({ length: 10 }, (_, j): V2 => [a + Math.cos(j * Math.PI / 5) * r / 1.72, y(a) + Math.sin(j * Math.PI / 5) * r]), 0, q, 0.013);
      if (head) { disc(0.43, 0.036, S.head); disc(0.505, 0.036, S.head); disc(0.58, 0.028, S.drl); L([[0.37, 0.828], [0.715, 0.868], [0.715, 0.88], [0.37, 0.84]], 0.004, S.drl, 0.013); } else { disc(0.43, 0.036, S.tail); disc(0.505, 0.036, S.brake); disc(0.58, 0.028, S.reverse); L([[0.37, 0.828], [0.715, 0.868], [0.715, 0.88], [0.37, 0.84]], 0.004, S.tail, 0.013); }
      disc(0.655, 0.026, (s > 0) === head ? S.indR : S.indL);
      // camera pod instead of a mirror
      const q = NOSE.at(0.93, 2.3); b.tube([[q[0] - 0.02, q[1], q[2]], [q[0] + 0.12, q[1] + 0.02, q[2] - 0.05]], 0.022, 6, band); b.box(q[0] + 0.13, q[1] + 0.01, q[2] - 0.05, 0.07, 0.11, 0.15, band, 0.02);
    });
    decal(b, NOSE, [[-0.3, 0.36], [0.3, 0.36], [0.3, 0.372], [-0.3, 0.372]], 0, RUBBER, 0.002, false); for (const a of [-0.3, 0.3]) decal(b, NOSE, [[a - 0.004, 0.36], [a + 0.004, 0.36], [a + 0.004, 0.62], [a - 0.004, 0.62]], 0, RUBBER, 0.002, false); decal(b, NOSE, [[-0.3, 0.612], [0.3, 0.612], [0.3, 0.624], [-0.3, 0.624]], 0, RUBBER, 0.002, false); // coupler flap
    cab(i, NOSE, { floor: F, y: 1.02, z: -13.02, driver: head, back: -13.72, hw: 1.2 });
    i.boxc(-0.78, 2.16, -14.06, 0.78, 2.4, -13.96, M.dark, 0.02);
    // bulkhead with a window, wood towards the passengers
    const zB = -12.42, wl = inO(), hole = rect(-0.62, 1.12, 0.62, 2.12, 0.08); i.patch(wl, [hole], (x, y) => [x, y, zB + 0.02], [0, 0, 1], wood); i.patch(wl, [hole], (x, y) => [x, y, zB - 0.02], [0, 0, -1], dark); i.ribbon(hole.map(([x, y]): V3 => [x, y, zB + 0.02]), hole.map(([x, y]): V3 => [x, y, zB - 0.02]), jamb, { closed: true, to: [0, 1.6, zB] });
    g.m.copy(i.m); g.upd(); g.patch(hole, [], (x, y) => [x, y, zB], [0, 0, 1], glassSurf(0x202628, 0.45)); i.boxc(0.02, F + 0.02, zB + 0.015, 0.035, 2.12, zB + 0.03, jamb); i.box(0.12, 1.02, zB + 0.05, 0.13, 0.03, 0.03, M.pole, 0.01);
    i.sides(() => i.patch(rect(0.7, 1.35, 1.12, 1.95, 0.03), [], (x, y) => [x, y, zB + 0.024], [0, 0, 1], inside(surf(0xf2f1ec, 0.4), 0.5))); // notice boards
    noseFar();
  };
  const inO = () => outline(INN, F, 12);
  const noseFar = () => { const da = 0.34, db = 0.42; rowsFor(true).forEach((r, k) => far.patch(rect(-1, SEC.y(r.y0), 1, SEC.y(r.y1)), [], NOSE.map, [0, 0.1, -1], r.s, { da, db }), 0); far.patch(rect(-1, SEC.y(2.72), 1, SEC.L), [], NOSE.map, [0, 1, -1], roof, { da, db }); decal(far, NOSE, [[-0.79, 1.07], [0.79, 1.07], [0.75, 2.42], [-0.75, 2.42]], 0, surf(0x20262a, 0.1), 0.03, false, 0.3); };

  // --- sections 0,1,2 as modelled, 3 and 4 are 1 and 0 turned round ---
  const all = (f: () => void) => { for (const q of [b, i, g, far, fg]) q.m.identity(), q.upd(); f(); };
  const turned = (f: () => void) => { const R = new THREE.Matrix4().makeRotationY(Math.PI), run = (n: number): void => { const q = [b, i, far, fg][n]; if (!q) return f(); q.push(R, () => run(n + 1)); }; run(0); g.m.identity(); g.upd(); };
  all(() => { shell(0, 0, true); shell(1, 1, true); shell(2, 2, true); }); turned(() => shell(1, 3, false)); turned(() => shell(0, 4, false));

  // --- door leaves, running gear, bellows (true coordinates) ---
  b.sides((side) => { for (const d of DOORS) leaves(b, g, side, { sec: SEC, door: d, depth: 0.012, win: [0.72, 2.36], winMargin: 0.1, skin: accent, band: { y0: 0.98 - 0.36, s: accent }, inner: inside(surf(0xc9cbc9, 0.5), 0.5), glass, handle: M.pole }, leafBone); });
  BOGIES.forEach((z, k) => { b.bone = B_BOGIE + k; b.at(0, 0, z, () => { b.sides(() => { b.boxc(0.9, 0.12, -1.25, 1.1, 0.3, 1.25, M.frameDark, 0.03); for (const s of [-1, 1]) b.boxc(0.84, 0.09, s * WB / 2 - 0.12, 1.12, 0.28, s * WB / 2 + 0.12, M.frame, 0.03); b.boxc(0.68, 0.045, -0.5, 0.78, 0.13, 0.5, M.frame, 0.015); }); b.boxc(-0.95, 0.16, -0.2, 0.95, 0.3, 0.2, M.frameDark); }); [-1, 1].forEach((s, j) => { b.bone = B_AXLE + k * 2 + j; b.at(0, WR, z + s * WB / 2, () => wheelset(b, WR, 1.435, 16, true)); }); });
  const bo = outline(SEC.inset(0.1), 0.3, 13), bi = portal(0.8, F + 0.004, 2.25, 0.16), bl = surf(0x25272a, 0.85, 0, { occ: 0.55 }), bl2 = inside(surf(0x4b5157, 0.85), 0.45);
  JOINTS.forEach((z, k) => { bellows(b, bo, bi, z - GAP - 0.01, z + GAP + 0.01, k, k + 1, 5, 0.055, bl, bl2); i.bone = k; i.at(0, F + 0.004, z, () => i.lathe([[0.8, 0], [0.79, 0.004], [0, 0.004]], 28, sill)); far.bone = k; far.boxc(-1.18, 0.35, z - GAP, 1.18, 2.98, z + GAP, bl); for (const x of [-0.35, -0.12, 0.12, 0.35]) { b.bone = k; b.tube([[x, 3.13, z - 0.45], [x * 1.1, 3.26, z - 0.1], [x * 1.1, 3.26, z + 0.1], [x, 3.13, z + 0.45]], 0.018, 5, RUBBER, { bend: 0.14, steps: 3 }); } });

  // --- roof equipment ---
  const eq: [number, () => void][] = [[0, () => b.at(0, 3.08, -11.0, () => hvac(b, 1.55, 0.26, 1.9))], [1, () => { b.at(0, 3.1, -7.9, () => hvac(b, 1.7, 0.25, 2.2, { fans: 3 })); duct(b, -0.35, 3.1, -6.5, -3.7, 0.7, 0.2); duct(b, 0.45, 3.1, -6.5, -4.4, 0.55, 0.24, M.roofDark); }], [2, () => { b.at(0, 3.12, 0.2, () => pantograph(b, 2.25)); duct(b, -0.6, 3.05, -2.7, -1.2, 0.4, 0.2); duct(b, 0.6, 3.05, 1.2, 2.7, 0.4, 0.2, M.roofDark); }], [3, () => { b.at(0, 3.1, 7.9, () => hvac(b, 1.7, 0.25, 2.2, { fans: 3 })); duct(b, 0.2, 3.1, 3.7, 6.4, 1.1, 0.22); }], [4, () => b.at(0, 3.08, 11.0, () => hvac(b, 1.55, 0.26, 1.9))]];
  for (const [k, f] of eq) { b.bone = k; f(); } far.bone = 0; far.boxc(-0.78, 3.0, -11.95, 0.78, 3.33, -10.05, M.roofBox, 0, '-y'); far.bone = 1; far.boxc(-0.85, 3.0, -9, 0.85, 3.34, -4, M.roofBox, 0, '-y'); far.bone = 3; far.boxc(-0.85, 3.0, 4, 0.85, 3.34, 9, M.roofBox, 0, '-y'); far.bone = 4; far.boxc(-0.78, 3.0, 10.05, 0.78, 3.33, 11.95, M.roofBox, 0, '-y');
  far.bone = 2; far.at(0, 3.12, 0.2, () => { const r = surf(0xa9382c, 0.5); far.tube([[0, 0.2, 0.42], [0, 1.17, -0.92]], 0.05, 4, r, { caps: false }); far.tube([[0, 1.17, -0.92], [0, 2.1, 0.3]], 0.05, 4, r, { caps: false }); far.box(0, 2.24, 0.32, 1.3, 0.04, 0.3, M.carbon); far.box(0, 0.1, 0, 0.95, 0.2, 1.2, M.roofDark, 0, '-y'); });

  // --- interior fittings ---
  const place = (x: number, z: number, heading: number, sit: boolean) => places.push({ x, z, y: F, heading, sit, section: secOf(z) }), H = Math.PI;
  const seatAt = (x: number, z: number, h: number, handle: -1 | 0 | 1 = 0) => { i.bone = secOf(z); i.at(x, F, z, () => seat(i, 0.44, seatS, { handle, leg: 'wall' }), -h); place(x, z, h, true); };
  const pair = (z: number, h: number) => { for (const s of [-1, 1]) { seatAt(s * 0.985, z, h); seatAt(s * 0.53, z, h, (h ? s : -s) as 1); } };
  for (const s of [1, -1]) { const h0 = s > 0 ? 0 : H, h1 = s > 0 ? H : 0; pair(-10.12 * s, h0); pair(-9.02 * s, h1); pair(-7.47 * s, h0); pair(-5.28 * s, h1); pair(-3.78 * s, h0); }
  for (const z of [-2.5, -2.03, -1.56]) seatAt(-0.965, z, H / 2); for (const z of [1.56, 2.03, 2.5]) seatAt(0.965, z, -H / 2);
  // draught screens and poles beside every door
  i.sides((s) => { for (const d of DOORS) for (const e of [-1, 1]) { const z = d.z + e * (d.w / 2 + 0.1); i.bone = secOf(d.z); if (Math.abs(z) > 12.3) continue; const ride = Math.abs(d.z) < 1 && ((s > 0) === (e < 0)); if (!ride) screen(i, g, 0.76, 1.225, F, z, 1.36, glassSurf(0x2b3436, 0.22)); bar(i, [0.75, F, z], [0.75, CEIL - 0.03, z], M.yellow, 0.018); if (e < 0) stopButton(i, 0.75, 1.42, z); } });
  // standing bays: padded leaning rail and grab rail under the window (the traveller stands at the right one)
  for (const s of [1, -1]) { i.bone = 2; i.at(0, 0, 0, () => { rail(i, [[1.23, 1.0, -2.75], [1.15, 1.0, -2.75], [1.15, 1.0, -0.95], [1.23, 1.0, -0.95]]); i.boxc(1.17, 0.78, -2.6, 1.225, 0.93, -1.1, seatS.fabric, 0.02); bar(i, [0.98, F, -2.62], [0.98, CEIL - 0.03, -2.62]); }, s > 0 ? 0 : H); }
  for (const [z, x] of [[-1.35, 0.35], [-2.4, 0.1], [2.4, -0.1], [1.35, -0.35], [-6.4, 0.35], [-6.1, -0.45], [6.4, -0.35], [6.75, 0.4], [-11.6, 0.1], [11.6, -0.2], [0.25, 0.42], [-0.2, -0.45]]) place(x, z, (z * 7.3) % 6.28, false);
  for (const z of [-6.4, 0, 6.4]) { i.bone = secOf(z); const Y = 1.62; bar(i, [0, F, z], [0, Y - 0.3, z]); for (let k = 0; k < 3; k++) { const a = k * 2.094 + 0.5, x = Math.cos(a) * 0.12, q = Math.sin(a) * 0.12; rail(i, [[0, Y - 0.32, z], [x, Y - 0.2, z + q], [x, Y + 0.45, z + q], [0, Y + 0.62, z]], M.pole, 0.014, 0.09, 7); } bar(i, [0, Y + 0.6, z], [0, CEIL, z]); stopButton(i, 0, 1.24, z); }
  for (const [a, c] of [[-12.2, -9.95], [-9.2, -3.6], [-2.8, 2.8], [3.6, 9.2], [9.95, 12.2]]) { i.bone = secOf((a + c) / 2); i.sides(() => { rail(i, [[0.62, CEIL - 0.02, a], [0.62, 2.23, a], [0.62, 2.23, c], [0.62, CEIL - 0.02, c]], M.pole, 0.017, 0.12); straps(i, 0.62, 2.23, a + 0.35, c - 0.35, 0.62); }); }
  // backs of the side displays, ticket validators
  for (const z of [-8.2, 8.2]) { i.bone = secOf(z); i.sides(() => i.boxc(1.13, 2.17, z - 0.66, 1.195, 2.42, z + 0.66, M.dark, 0.012)); } for (const z of [-10.86, -5.6, 5.6, 10.86]) { i.bone = secOf(z); i.at(z < 0 ? 0.75 : -0.75, 1.24, z, () => { i.box(0, 0, z < 0 ? 0.05 : -0.05, 0.12, 0.2, 0.08, inside(accent, 0.6), 0.02); i.box(0, 0.03, z < 0 ? 0.092 : -0.092, 0.09, 0.07, 0.008, M.screen, 0.003); }); }
  const out: RailModel = { solid: b.build({ skin: true }), inside: i.build({ skin: true }), glass: g.build({ skin: true }), far: far.build({ skin: true }), sections: SECTIONS, bones: BONES, places };
  return out;
}

const PLAN = signPlan({
  front: { at: [0, 2.28, -14.09], w: 1.42, h: 0.21, curve: 0.0 }, side: { x: 1.215, y: 2.3, w: 1.2, h: 0.194, z: [-8.2, 8.2] },
  screens: [{ at: [0, 2.46, -2.87], w: 0.78, face: 'back' }, { at: [0, 2.46, 2.87], w: 0.78, face: 'front' }, { at: [0, 2.46, -9.27], w: 0.78, face: 'back' }, { at: [0, 2.46, 9.27], w: 0.78, face: 'front' }, { at: [0, 2.46, -3.53], w: 0.78, face: 'front' }, { at: [0, 2.46, 3.53], w: 0.78, face: 'back' }],
});
export function createTram(o: VehicleOptions): Vehicle { return new RailVehicle('tram', cached('tram' + o.color, () => build(o.color)), PLAN, o, { beam: 14.9 }); }
