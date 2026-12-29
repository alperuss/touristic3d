/** Four-car train of rigid carriages on bogies: shared construction of the metro and the regional train. Cars 0 and 1 are modelled, 3 and 2 are the same turned round. */
import * as THREE from 'three';
import type { VehicleSpec } from '../../../contracts';
import { inside, Pat, S, surf, type PersonPlace, type Surf } from '../base';
import { Builder, rect, roundPoly, vary, type Section2, type V2, type V3 } from './geo';
import { bellows, decal, endFrame, glassSurf, leaves, lining, noseSkin, outline, portal, RUBBER, skin, type Nose, type Opening, type Row, type Win } from './shell';
import { bogie, cab, chest, M, seat, wheelset, wiper, type BogieOpt, type SeatSurf } from './parts';
import { axleBone, bogieBone, doorBone, FAR_WINDOW, sectionBone, type Bone, type RailModel } from './rig';

export interface Tools {
  b: Builder; i: Builder; g: Builder; far: Builder; F: number; ceil: number;
  /** seat facing heading h (0 = -Z); registers a place for a passenger. Coordinates of the front half; call inside car(). */
  seat(x: number, z: number, h: number, o?: { handle?: -1 | 0 | 1; leg?: 'wall' | 'ped' | 'none'; w?: number; high?: boolean }): void;
  stand(x: number, z: number, h: number): void;
  door: Opening[]; lite: boolean; seats: SeatSurf; surf: Record<'white' | 'ceil' | 'floor' | 'sill' | 'jamb' | 'panel' | 'accent' | 'metal', Surf>;
}
export interface ConsistCfg {
  spec: VehicleSpec; sec: Section2; inn: Section2; ceil: number; cars: [number, number, number, number][] /* z0, z1, pivots, front half only */; gap: number;
  doorTop: number; leaf: { depth: number; travel: number; plug: number; win: [number, number]; margin: number; thick?: number }; wins: Win[][]; cabWin: Win; split: number /* z where the cab livery ends */;
  rowsCab: Row[]; rows: Row[]; band: number; roof: Surf; rowsIn: Row[]; nose: Nose; screen: V2[]; screenR: number; sill: number /* lower body edge */;
  bogie: BogieOpt; pass: { hw: number; top: number }; cab: { z: number; back: number; desk: number; wall: number }; seats: SeatSurf; accent: Surf; leafSkin: Surf; floor: number; panel: number; wall: number;
  fit(t: Tools, car: 0 | 1): void; roofFit(t: Tools, car: 0 | 1): void; lamps(b: Builder, head: boolean): void; paintLines?(b: Builder, car: 0 | 1): void; sign: { y: number; z: number };
  /** headlight positions for the far model */
  farLamp: [number, number];
}

export function buildConsist(c: ConsistCfg): RailModel {
  const b = new Builder(), i = new Builder(), g = new Builder(), far = new Builder(), fg = new Builder(), places: PersonPlace[] = [], F = c.spec.floor, S0 = c.sec, I0 = c.inn, W = c.spec.width / 2;
  const doors: Opening[] = c.spec.doors.map((d) => ({ z: d.z, w: d.w, y0: F - 0.015, y1: c.doorTop })), lim = c.spec.sections.map((s) => s[1]), carOf = (z: number) => { let k = 0; while (k < 3 && z > lim[k] + 0.1) k++; return k; };
  const piv = [...c.cars.map((q) => [q[2], q[3]]), ...[...c.cars].reverse().map((q) => [-q[3], -q[2]])], wb = c.bogie.wb, r = c.bogie.r;
  const bones: Bone[] = [0, 1, 2, 3].map(sectionBone), Bb = 4; for (const p of piv) for (const z of p) bones.push(bogieBone(z, wb)); const Ba = bones.length; for (const p of piv) for (const z of p) for (const s of [-1, 1]) bones.push(axleBone(z, wb, z + s * wb / 2, r));
  const Bd = bones.length; for (let k = 0; k < 4; k++) for (const side of [1, -1] as const) for (const dir of [-1, 1] as const) bones.push(doorBone(sectionBone(k), side, dir, c.leaf.travel, c.leaf.plug));
  const leafBone = (z: number, side: 1 | -1, dir: 1 | -1) => Bd + carOf(z) * 4 + (side > 0 ? 0 : 2) + (dir > 0 ? 1 : 0);
  const glass = glassSurf(0x1b2325, 0.42), under = surf(0x1b1c1e, 0.95, 0, { occ: 0.22 }), grey = surf(0x3a3f44, 0.6, 0.05, { occ: 0.45 }), winF = surf(0x1c1a17, 0.1, 0, { lamp: FAR_WINDOW });
  const sf: Tools['surf'] = { white: inside(surf(c.wall, 0.5), 0.5), ceil: inside(surf(0xeae9e5, 0.6), 0.55), floor: inside(surf(c.floor, 0.72, 0, { pat: Pat.Vinyl }), 0.42), sill: inside(surf(0xb9bcbd, 0.35, 0.7, { pat: Pat.Tread }), 0.6), jamb: inside(surf(0x3a4045, 0.6), 0.45), panel: inside(surf(c.panel, 0.45), 0.5), accent: inside(c.accent, 0.5), metal: inside(surf(0xb4b9bd, 0.35, 0.7), 0.6) };
  const dark = inside(surf(0x3c4247, 0.8), 0.35), inO = () => outline(I0, F, 12), ty = (y: number) => S0.y(y);

  const front = (head: boolean) => {
    const N = c.nose; noseSkin(b, g, N, { rows: c.rowsCab, roof: c.roof, screen: c.screen, screenR: c.screenR, bandRow: c.band, glass: glassSurf(0x141c1a, 0.26) });
    const bandR = c.rowsCab[c.band], top = c.rowsCab[c.rowsCab.length - 1].y1; for (const [y0, y1, h] of [[c.sill + 0.1, bandR.y0, 0], [bandR.y0, bandR.y1, 1], [bandR.y1, top, 0]] as const) i.patch(rect(-0.97, ty(y0), 0.97, ty(y1)), h ? [roundPoly(c.screen.map(([a, y]): V2 => [a * 1.012, y]), c.screenR, 4).map(([a, y]): V2 => [a, ty(y)])] : [], N.map, [0, -0.1, 1], dark, { da: 0.13, db: 0.25, lift: 0.055 });
    const zw = c.cab.wall, zf = N.at(0, bandR.y1)[2]; i.quad([-W + 0.2, top - 0.02, zw], [-W + 0.2, top - 0.02, zf + 0.2], [W - 0.2, top - 0.02, zf + 0.2], [W - 0.2, top - 0.02, zw], dark); i.quad([-W + 0.12, F, zw], [W - 0.12, F, zw], [W - 0.4, F, N.z + 0.3], [-W + 0.4, F, N.z + 0.3], dark);
    i.sides(() => { const e = (y: number) => N.edge(ty(y)) + 0.02; i.patch([[zw, F], [zw, bandR.y1], [e(bandR.y1), bandR.y1], [e(bandR.y0), bandR.y0], [e(F), F]], [roundPoly(c.cabWin.pts, c.cabWin.r, 4)], (z, y) => [I0.x(y), y, z], [-1, 0, 0], dark, { db: 0.6 }); });
    for (const a of [-1, 1]) wiper(b, N, a * 0.14, bandR.y0 + 0.02, a * 0.42, bandR.y0 + 0.55); c.lamps(b, head);
    cab(i, N, { floor: F, y: c.cab.desk, z: c.cab.z, driver: head, back: c.cab.back, hw: W - 0.16 }); i.boxc(-0.76, c.sign.y - 0.13, c.sign.z + 0.025, 0.76, c.sign.y + 0.13, c.sign.z + 0.1, M.dark, 0.02);
    const hole = rect(-0.42, F + 1.0, 0.42, F + 1.75, 0.08); i.patch(inO(), [hole], (x, y) => [x, y, zw + 0.03], [0, 0, 1], sf.panel); i.patch(inO(), [hole], (x, y) => [x, y, zw - 0.03], [0, 0, -1], dark); i.ribbon(hole.map(([x, y]): V3 => [x, y, zw + 0.03]), hole.map(([x, y]): V3 => [x, y, zw - 0.03]), sf.jamb, { closed: true, to: [0, F + 1.4, zw] });
    g.m.copy(i.m); g.upd(); g.patch(hole, [], (x, y) => [x, y, zw], [0, 0, 1], glassSurf(0x14181a, 0.75)); for (const x of [-0.5, 0.5]) i.boxc(x - 0.006, F + 0.02, zw + 0.026, x + 0.006, F + 2.02, zw + 0.036, sf.jamb); i.box(0.4, F + 0.98, zw + 0.06, 0.03, 0.14, 0.04, M.pole, 0.01); i.sides(() => i.patch(rect(0.72, F + 1.15, 1.18, F + 1.8, 0.02), [], (x, y) => [x, y, zw + 0.036], [0, 0, 1], inside(surf(0xf0efe9, 0.35), 0.5)));
    // coupler and underrun
    b.at(0, r + 0.22, N.z, () => { b.boxc(-0.16, -0.17, -0.2, 0.16, 0.17, 0.12, M.frame, 0.04); b.cyl([0.05, 0, -0.2], [0.05, 0, -0.27], 0.09, 12, M.steel, 0.05); b.cyl([0, 0, 0.1], [0, 0, 1.2], 0.08, 10, M.frameDark); b.tube([[-0.22, 0.05, 0.1], [-0.24, -0.1, -0.05], [-0.1, -0.2, -0.05]], 0.02, 6, RUBBER, { bend: 0.06 }); });
    b.patch(rect(-0.92, 0.22, 0.92, c.sill + 0.02, 0.06), [], (a, y) => { const p = N.at(a, Math.max(y, c.sill + 0.01)); return [p[0] * 0.94, y, p[2] + 0.12 + (c.sill - y) * 0.25]; }, [0, 0, -1], vary(grey, { occ: 0.6 }), { da: 0.12 }); // skirt under the coupler
    const da = 0.34, db = 0.42; c.rowsCab.forEach((q) => far.patch(rect(-1, ty(q.y0), 1, ty(q.y1)), [], N.map, [0, 0.1, -1], q.s, { da, db })); far.patch(rect(-1, ty(top), 1, S0.L), [], N.map, [0, 1, -1], c.roof, { da, db }); decal(far, N, c.screen, 0, surf(0x20262a, 0.1), 0.03, false, 0.3);
    for (const s of [-1, 1]) decal(far, N, [[s * c.farLamp[0] - 0.05, c.farLamp[1] - 0.05], [s * c.farLamp[0] + 0.05, c.farLamp[1] - 0.05], [s * c.farLamp[0] + 0.05, c.farLamp[1] + 0.05], [s * c.farLamp[0] - 0.05, c.farLamp[1] + 0.05]], 0, head ? S.head : S.tail, 0.04, false, 0.3);
  };

  const tools = (k: 0 | 1, true_: number, turn: boolean): Tools => ({
    b, i, g, far, F, ceil: c.ceil, door: doors.filter((d) => carOf(d.z) === k), lite: true_ !== 1, seats: c.seats, surf: sf,
    seat(x, z, h, o = {}) { i.at(x, F, z, () => seat(i, o.w ?? 0.46, c.seats, { handle: o.handle, leg: o.leg ?? 'wall', far: true_ !== 1, high: o.high }), -h); places.push({ x: turn ? -x : x, z: turn ? -z : z, y: F, heading: h + (turn ? Math.PI : 0), sit: true, section: true_ }); },
    stand(x, z, h) { places.push({ x: turn ? -x : x, z: turn ? -z : z, y: F, heading: h + (turn ? Math.PI : 0), sit: false, section: true_ }); },
  });
  const car = (k: 0 | 1, bone: number, head: boolean, turn: boolean) => {
    const [a0, a1] = c.cars[k], z0 = k ? a0 + c.gap : a0, z1 = a1 - c.gap, D = doors.filter((d) => carOf(d.z) === k), t = tools(k, bone, turn); for (const q of [b, i, g, far, fg]) q.bone = bone;
    const o = { sec: S0, roof: c.roof, glass, doors: D }; if (k === 0) { skin(b, g, { ...o, rows: c.rowsCab, z0, z1: c.split, nose: c.nose, wins: [c.cabWin], doors: [] }); skin(b, g, { ...o, rows: c.rows, z0: c.split, z1, wins: c.wins[0] }); } else skin(b, g, { ...o, rows: c.rows, z0, z1, wins: c.wins[1] });
    const iz = k ? z0 : c.cab.wall; lining(i, { inner: I0, outer: S0, z0: iz, z1, rows: c.rowsIn, ceiling: sf.ceil, doors: D, wins: c.wins[k], reveal: 0.05, jamb: sf.jamb });
    skin(far, fg, { ...o, rows: c.rows, z0, z1, wins: [], nose: k ? undefined : c.nose, db: 0.6, roofDb: 0.4 }); const at = (z: number, y: number): V3 => [S0.x(y), y, z];
    far.sides(() => { for (const w of c.wins[k]) far.patch(w.pts, [], at, [1, 0, 0], winF, { lift: 0.014 }); for (const d of D) { far.patch(rect(d.z - d.w / 2, d.y0, d.z + d.w / 2, d.y1), [], at, [1, 0, 0], c.leafSkin, { lift: -0.03, db: 0.7 }); for (const s of [-1, 1]) far.patch(rect(d.z + s * d.w / 4 - d.w * 0.15, c.leaf.win[0], d.z + s * d.w / 4 + d.w * 0.15, c.leaf.win[1]), [], at, [1, 0, 0], winF, { lift: -0.012 }); } });
    // floor slab, underframe
    for (const q of [b, far]) q.boxc(-W + 0.12, c.sill - 0.05, z0 + (k ? 0 : 0.9), W - 0.12, F - 0.02, z1, under); i.quad([-I0.x(F), F, z1], [I0.x(F), F, z1], [I0.x(F), F, iz], [-I0.x(F), F, iz], sf.floor);
    for (const d of D) i.sides((s) => { const h = d.w / 2, x0 = I0.x(F); i.quad([x0, F + 0.001, d.z + h], [W - 0.005, F - 0.003, d.z + h], [W - 0.005, F - 0.003, d.z - h], [x0, F + 0.001, d.z - h], sf.sill); i.quad([x0 - 0.1, F + 0.003, d.z + h], [x0, F + 0.003, d.z + h], [x0, F + 0.003, d.z - h], [x0 - 0.1, F + 0.003, d.z - h], inside(surf(0xe9b52e, 0.6), 0.5)); for (const e of [-1, 1]) i.box(I0.x(c.doorTop - 0.04) - 0.07, c.doorTop + 0.045, d.z + e * d.w * 0.36, 0.03, 0.035, 0.12, M.doorLamp, 0.008); void s; });
    // gangway
    for (const z of k ? [z0, z1] : [z1]) { const d = z === z1 ? 1 : -1, P = portal(c.pass.hw, F, c.pass.top, 0.16); endFrame(b, outline(S0, c.sill, 14), portal(c.pass.hw - 0.01, F - 0.01, c.pass.top + 0.01, 0.16), z, d as 1, grey); endFrame(i, inO(), P, z - d * 0.03, -d as 1, sf.panel); i.ribbon(P.map(([x, y]): V3 => [x, y, z - d * 0.03]), P.map(([x, y]): V3 => [x, y, z + d * 0.02]), sf.jamb, { closed: true, to: [0, F + 1, z] }); endFrame(far, outline(S0, c.sill, 5), [], z, d as 1, grey); }
    if (k === 0) front(head); c.paintLines?.(b, k);
    // equipment between the bogies
    const p0 = c.cars[k][2] + wb / 2 + r + 0.45, p1 = c.cars[k][3] - wb / 2 - r - 0.45, L = p1 - p0, cut = [0, 0.22, 0.25, 0.52, 0.56, 0.8, 0.83, 1]; b.sides((s) => { for (let j = 0; j < 4; j++) { const q = s > 0 ? j : 3 - j, y0 = [0.3, 0.42, 0.26, 0.38][q]; chest(b, 0.35, W - 0.14, y0, c.sill, p0 + L * cut[j * 2], p0 + L * cut[j * 2 + 1], q % 2 ? M.frame : M.frameDark); } b.tube([[W - 0.2, c.sill - 0.04, p0 - 0.3], [W - 0.2, c.sill - 0.04, p1 + 0.3]], 0.025, 5, M.frameDark); });
    b.cyl([0, 0.55, p0 + 0.6], [0, 0.55, p1 - 0.6], 0.24, 8, M.frameDark); far.boxc(-W + 0.14, 0.32, p0, W - 0.14, c.sill, p1, under, 0, '+y');
    c.fit(t, k); c.roofFit(t, k);
  };
  const turned = (f: () => void) => { const R = new THREE.Matrix4().makeRotationY(Math.PI); b.push(R, () => i.push(R, () => far.push(R, () => fg.push(R, f)))); };
  car(0, 0, true, false); car(1, 1, true, false); turned(() => { car(1, 2, false, true); car(0, 3, false, true); });

  b.sides((side) => { for (const d of doors) leaves(b, g, side, { sec: S0, door: d, depth: c.leaf.depth, win: c.leaf.win, winMargin: c.leaf.margin, skin: c.leafSkin, inner: inside(surf(0xc3c6c6, 0.45, 0.2), 0.5), glass, thick: c.leaf.thick, handle: undefined }, leafBone); });
  piv.forEach((p, k) => p.forEach((z, j) => { const n = k * 2 + j; b.bone = Bb + n; b.at(0, 0, z, () => bogie(b, c.bogie)); far.bone = Bb + n; far.sides(() => { far.boxc(c.bogie.frameX - 0.08, r - 0.05, z - wb / 2 - 0.35, c.bogie.frameX + 0.08, r + 0.28, z + wb / 2 + 0.35, M.frame, 0, '-x'); for (const s of [-1, 1]) far.at(0.8, r, z + s * wb / 2, () => far.lathe([[0, 0.06], [r, 0.06], [r, -0.07]], 10, M.web), 0, 0, -Math.PI / 2); }); [-1, 1].forEach((s, h) => { b.bone = Ba + n * 2 + h; b.at(0, r, z + s * wb / 2, () => wheelset(b, r, 1.435, 22)); }); }));
  // bellows
  const bo = outline(S0.inset(0.13), c.sill + 0.05, 13), bi = portal(c.pass.hw + 0.01, F + 0.004, c.pass.top - 0.01, 0.16), bl = surf(0x26282b, 0.85, 0, { occ: 0.5 }), bl2 = inside(surf(0x565c62, 0.85), 0.45);
  [0, 1, 2].forEach((k) => { const z = (c.spec.sections[k][1] + c.spec.sections[k + 1][0]) / 2, h = c.gap + (c.spec.sections[k + 1][0] - c.spec.sections[k][1]) / 2 + 0.01; bellows(b, bo, bi, z - h, z + h, k, k + 1, 6, 0.055, bl, bl2); i.bone = k; i.boxc(-c.pass.hw, F - 0.02, z - h - 0.06, c.pass.hw, F + 0.006, z + h * 0.55, sf.sill, 0.004); far.bone = k; far.boxc(-W + 0.14, c.sill, z - h, W - 0.14, S0.pts[S0.pts.length - 1][1] - 0.1, z + h, bl); for (const s of [-1, 1]) { b.bone = k; b.tube([[s * 0.75, c.sill - 0.06, z - h], [s * 0.78, c.sill - 0.32, z - 0.05], [s * 0.78, c.sill - 0.32, z + 0.05], [s * 0.75, c.sill - 0.06, z + h]], 0.022, 6, RUBBER, { bend: 0.14, steps: 3 }); } });
  return { solid: b.build({ skin: true }), inside: i.build({ skin: true }), glass: g.build({ skin: true }), far: far.build({ skin: true }), sections: c.spec.sections.map((s, k) => ({ z0: s[0], z1: s[1], gear: 'bogie' as const, a: piv[k][0], b: piv[k][1] })), bones, places };
}
/** Lamp cluster: dark lens plate with round lamps. `c`: [a, y] centres left to right on the right-hand side. */
export function cluster(b: Builder, N: Nose, lens: V2[], lamps: { a: number; y: number; r: number; s: Surf }[], strip: { pts: V2[]; s: Surf } | null, per: number /* metres per unit of a */) {
  decal(b, N, lens, 0.03, surf(0x101316, 0.08), 0.008); for (const l of lamps) decal(b, N, Array.from({ length: 12 }, (_, j): V2 => [l.a + Math.cos(j * Math.PI / 6) * l.r / per, l.y + Math.sin(j * Math.PI / 6) * l.r]), 0, l.s, 0.013); if (strip) decal(b, N, strip.pts, 0.004, strip.s, 0.013);
}
