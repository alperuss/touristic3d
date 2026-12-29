/**
 * Funicular: one car of two halves for steep tracks. The body leans with the slope but keeps its walls upright; the floor is a staircase of
 * level platforms whose steps grow with the gradient (one bone per platform), so people stand and sit level on any hill.
 */
import * as THREE from 'three';
import { VEHICLES } from '../../contracts';
import { inside, Pat, S, surf, type PersonPlace, type Vehicle, type VehicleOptions } from './base';
import { bodySection, Builder, rect, vary, type V2, type V3 } from './rail/geo';
import { bellows, endFrame, glassSurf, leaves, lining, Nose, noseSkin, outline, portal, skin, win, type Opening, type Row, type Win } from './rail/shell';
import { bar, bogie, cab, chest, duct, hvac, M, rail, screen, seat, stopButton, straps, wheelset, wiper } from './rail/parts';
import { cluster } from './rail/consist';
import { axleBone, bogieBone, cached, doorBone, FAR_WINDOW, RailVehicle, sectionBone, signPlan, type Bone, type RailModel } from './rail/rig';

const V = VEHICLES.funicular, F = V.floor, W = V.width / 2, SILL = 0.44, TOP = 3.1, CEIL = 3.3, H = Math.PI, GAP = 0.13, CABZ = -14.05;
const SEC = bodySection([[1.35, SILL], [1.4, 0.62], [1.436, 1.1], [1.45, 1.7], [1.442, 2.4], [1.405, TOP], [1.38, 3.16]], 3.5, 2.9), INN = bodySection([[1.3, 0.5], [1.34, 1.2], [1.35, 1.8], [1.342, 2.4], [1.305, 3.06]], CEIL, 3.6, 10);
const NOSE = new Nose(SEC, -16, { lean: [[SILL, 0.2], [0.8, 0.05], [1.3, 0], [2.0, 0.05], [2.7, 0.2], [TOP, 0.36], [3.16, 0.4]], leanTop: 0.95, depth: [[SILL, 0.42], [2, 0.46], [3.1, 0.44]], depthTop: 0.5, n: 3.6 });
/** edges of the level platforms of the front half: the doors stand on wide ones */
const LV = [-15.6, -14.1, -12.9, -11.1, -9.9, -8.7, -7.5, -6.3, -5.1, -3.3, -2.2, -1.1, 0], NL = LV.length - 1, BL = 2;
const levelOf = (z: number) => { const a = -Math.abs(z); let k = 0; while (k < NL - 1 && a > LV[k + 1]) k++; return BL + (z > 0 ? NL : 0) + k; };
/** Platform around local z = zc: takes the height of the leaning body there, but stays level. */
const levelBone = (sec: number, zc: number): Bone => (c, o) => { o.copy(c.rel[sec]); const e = o.elements; e[13] += e[9] * zc; e[9] = 0; };
const w = (a: number, b: number) => win(a, b, 1.6, 3.02, 0.12), WINS: Win[] = [w(-14.95, -13.0), w(-11.0, -8.25), w(-8.0, -5.2), w(-3.2, -0.4)];

function build(color: string): RailModel {
  const b = new Builder(), i = new Builder(), g = new Builder(), far = new Builder(), fg = new Builder(), places: PersonPlace[] = [], acc = new THREE.Color(color);
  const white = surf(0xe2e2dd, 0.32, 0.06), accent = surf(acc, 0.3, 0.05), band = surf(0x0e1012, 0.12), roof = surf(0x858c91, 0.6, 0.1), grey = surf(0x3a3f44, 0.6, 0.05, { occ: 0.45 }), glass = glassSurf(0x1b2325, 0.36), clear = glassSurf(0x2b3436, 0.2), winF = surf(0x1c1a17, 0.1, 0, { lamp: FAR_WINDOW });
  const rows: Row[] = [{ y0: SILL, y1: F - 0.015, s: accent }, { y0: F - 0.015, y1: 1.5, s: white }, { y0: 1.5, y1: TOP, s: band }, { y0: TOP, y1: 3.16, s: white }], wall = inside(surf(0xe8e4da, 0.5), 0.5), wallLow = inside(surf(0xb9b3a6, 0.6), 0.45), ceil = inside(surf(0xeeece6, 0.6), 0.55), jamb = inside(surf(0x3a4045, 0.6), 0.45), floor = inside(surf(0x6a665f, 0.72, 0, { pat: Pat.Vinyl }), 0.42), metal = inside(surf(0xb4b9bd, 0.35, 0.7), 0.6), nosing = inside(surf(0xe9b52e, 0.6), 0.55), tread = inside(surf(0xb9bcbd, 0.35, 0.7, { pat: Pat.Tread }), 0.6), dark = inside(surf(0x3c4247, 0.8), 0.35);
  const seats = { fabric: inside(surf(acc.clone().multiplyScalar(0.3).lerp(new THREE.Color(0x3a2f2a), 0.5), 0.92, 0, { pat: Pat.Fabric }), 0.5), shell: inside(surf(0xb98a5c, 0.45), 0.5) }; // plywood shells
  const doors: Opening[] = V.doors.map((d) => ({ z: d.z, w: d.w, y0: F - 0.015, y1: TOP - 0.05 })), D = doors.filter((d) => d.z < 0), piv = [-12.4, -3.6, 3.6, 12.4], wb = 1.9, r = 0.37;

  // bones: 2 leaning halves, 24 level platforms, 4 bogies, 8 axles, 8 door leaves
  const bones: Bone[] = [sectionBone(0), sectionBone(1)]; for (const s of [0, 1]) for (let k = 0; k < NL; k++) { const c = (LV[k] + LV[k + 1]) / 2; bones.push(levelBone(s, s ? -c : c)); }
  const Bb = bones.length; for (const z of piv) bones.push(bogieBone(z, wb)); const Ba = bones.length; for (const z of piv) for (const s of [-1, 1]) bones.push(axleBone(z, wb, z + s * wb / 2, r));
  const Bd = bones.length; for (const k of [0, 1]) for (const side of [1, -1] as const) for (const dir of [-1, 1] as const) bones.push(doorBone(sectionBone(k), side, dir, 0.7, 0.06));

  const half = (sec: 0 | 1) => {
    const all = (n: number) => { for (const q of [b, i, g, far, fg]) q.bone = n; }, lite = sec === 1; all(sec); const z1 = -GAP;
    skin(b, g, { sec: SEC, rows, roof, z0: -16, z1, nose: NOSE, doors: D, wins: WINS, glass }); lining(i, { inner: INN, outer: SEC, z0: -14.95, z1, nose: NOSE, rows: [{ y0: 0.5, y1: 1.5, s: wallLow }, { y0: 1.5, y1: 3.06, s: wall }], ceiling: ceil, doors: D, wins: WINS, reveal: 0.05, jamb });
    skin(far, fg, { sec: SEC, rows, roof, z0: -16, z1, nose: NOSE, doors: D, wins: [], db: 0.6, roofDb: 0.4 });
    const at = (z: number, y: number): V3 => [SEC.x(y), y, z]; far.sides(() => { for (const q of WINS) far.patch(q.pts, [], at, [1, 0, 0], winF, { lift: 0.014 }); for (const d of D) { far.patch(rect(d.z - d.w / 2, d.y0, d.z + d.w / 2, d.y1), [], at, [1, 0, 0], accent, { lift: -0.03, db: 0.7 }); for (const e of [-1, 1]) far.patch(rect(d.z + e * d.w / 4 - 0.22, F + 0.5, d.z + e * d.w / 4 + 0.22, F + 1.9), [], at, [1, 0, 0], winF, { lift: -0.012 }); } });
    // panorama front: windscreen down to the waist
    const SC: V2[] = [[-0.86, 1.62], [0.86, 1.62], [0.82, 2.98], [-0.82, 2.98]]; noseSkin(b, g, NOSE, { rows, roof, screen: SC, screenR: 0.09, bandRow: 2, glass: glassSurf(0x141c1a, 0.24) }); noseSkin(far, fg, NOSE, { rows, roof, screen: SC, screenR: 0.09, bandRow: 2, glass: glassSurf(0x141c1a, 0.24), da: 0.34, db: 0.42 });
    i.patch(rect(-0.97, SEC.y(0.62), 0.97, SEC.y(1.56)), [], NOSE.map, [0, -0.1, 1], dark, { da: 0.13, db: 0.3, lift: 0.055 }); i.patch(rect(-0.97, SEC.y(3.02), 0.97, SEC.y(3.14)), [], NOSE.map, [0, -0.1, 1], dark, { da: 0.13, db: 0.3, lift: 0.055 });
    for (const a of [-1, 1]) { const x0 = a * 0.88, x1 = a * 0.97; i.patch(rect(Math.min(x0, x1), SEC.y(1.5), Math.max(x0, x1), SEC.y(3.06)), [], NOSE.map, [-a, 0, 1], dark, { da: 0.05, db: 0.4, lift: 0.055 }); wiper(b, NOSE, a * 0.12, 1.64, a * 0.42, 2.3); }
    b.sides(() => { const head = sec === 0; cluster(b, NOSE, [[0.5, 1.12], [0.84, 1.14], [0.86, 1.3], [0.5, 1.28]], [0, 1, 2].map((k) => ({ a: 0.56 + k * 0.1, y: 1.205, r: 0.048, s: head ? (k < 2 ? S.head : S.drl) : k < 2 ? S.tail : S.brake })), { pts: [[0.51, 1.268], [0.85, 1.286], [0.85, 1.296], [0.51, 1.278]] as V2[], s: head ? S.drl : S.tail }, 1.9); });
    b.at(0, 0.55, -15.96, () => { b.boxc(-0.5, -0.16, -0.12, 0.5, 0.1, 0.3, M.frameDark, 0.05); b.sides(() => b.cyl([0.34, -0.02, -0.12], [0.34, -0.02, -0.3], 0.075, 12, M.frame)); }); // buffers
    cab(i, NOSE, { floor: F, y: F + 0.62, z: -14.72, x: -0.72, driver: sec === 0, back: -15.12, hw: W - 0.14 }); screen(i, g, -1.32, -0.3, F, CABZ, 1.35, clear); bar(i, [-0.29, F - 0.2, CABZ], [-0.29, CEIL - 0.02, CABZ]); rail(i, [[1.31, F + 1.0, -14.9], [1.15, F + 1.0, -15.0], [0.05, F + 1.0, -15.0], [0.05, F + 0.62, -15.05]], M.pole, 0.018);

    // level platforms: thick slabs, the exposed flank is the riser of the step
    for (let k = 0; k < NL; k++) {
      const a = LV[k], c = LV[k + 1], m = (a + c) / 2, L = c - a, X = 1.31, door = D.find((d) => Math.abs(d.z - m) < 0.4); all(BL + sec * NL + k); i.boxc(-X, F - 0.56, a, X, F, c, dark, 0, '+y'); i.quad([-X, F, c], [X, F, c], [X, F, a], [-X, F, a], floor);
      for (const e of [a, c]) if (e !== 0 && e !== LV[0]) { const d = e === a ? 1 : -1; i.boxc(-X, F - 0.004, e, X, F + 0.004, e + d * 0.045, nosing, 0, '-y'); }
      const person = (x: number, h: number, sit: boolean, z = m) => places.push({ x: sec ? -x : x, z: sec ? -z : z, y: F, heading: h + (sec ? H : 0), sit, section: BL + sec * NL + k }), put = (x: number, h: number, z = m) => { i.at(x, F, z, () => seat(i, 0.47, seats, { leg: Math.abs(x) > 0.8 ? 'wall' : 'ped', far: lite, high: true, handle: Math.abs(x) < 0.8 ? ((h ? x : -x) > 0 ? -1 : 1) : 0 }), -h); person(x, h, true, z); };
      if (door) { i.sides((s) => { i.boxc(X - 0.02, F - 0.04, m - 0.74, W - 0.02, F - 0.003, m + 0.74, tread, 0, '-y-z+z'); for (const e of [-1, 1]) { bar(i, [0.86, F, m + e * 0.84], [0.86, CEIL - 0.03, m + e * 0.84], M.pole, 0.019); if (s > 0 && !lite && e < 0) stopButton(i, 0.86, F + 1.1, m + e * 0.84); } straps(i, 0.45, F + 2.02, m - 0.45, m + 0.45, 0.3); }); person(0.35, 0.6, false, m - 0.3); person(-0.4, 3.6, false, m + 0.3); person(0.15, 1.5, false, m + 0.35); continue; }
      if (k === 0) continue; if (k === 1) { rail(i, [[1.33, F + 0.95, a + 0.15], [1.24, F + 0.95, a + 0.15], [1.24, F + 0.95, c - 0.2], [1.33, F + 0.95, c - 0.2]]); person(0.95, 0, false, m + 0.2); continue; }
      const face = k > 8 ? H : 0, z = m + (face ? -0.12 : 0.12); put(-1.05, face, z); put(-0.57, face, z); if (k === 5) { rail(i, [[1.34, F + 0.98, a + 0.1], [1.26, F + 0.98, a + 0.1], [1.26, F + 0.98, c - 0.1], [1.34, F + 0.98, c - 0.1]]); i.boxc(1.25, F + 0.7, a + 0.12, 1.33, F + 0.9, c - 0.12, seats.fabric, 0.02); } else { put(1.05, face, z); if (k !== 4 && k !== 6) put(0.57, face, z); } // the open bay is the traveller's place
      void L;
    }
    all(sec);
    // ceiling: light lines, air grille, hand rails that follow the slope
    i.sides(() => { i.boxc(0.62, CEIL - 0.055, -13.9, 0.84, CEIL + 0.02, z1 - 0.1, vary(ceil, { k: 0.9 }), 0.012); i.boxc(0.65, CEIL - 0.06, -13.8, 0.81, CEIL - 0.05, z1 - 0.15, M.lampW, 0.003); for (const [a, c] of [[-10.9, -5.3], [-3.1, -0.4]]) rail(i, [[0.45, CEIL - 0.02, a], [0.45, F + 2.02, a], [0.45, F + 2.02, c], [0.45, CEIL - 0.02, c]], M.pole, 0.017, 0.12); }); i.boxc(-0.35, CEIL - 0.012, -13.9, 0.35, CEIL + 0.01, z1 - 0.1, inside(surf(0xd9dad8, 0.6, 0, { pat: Pat.Perf }), 0.5), 0.004); i.boxc(-0.76, 2.86, -15.02, 0.76, 3.14, -14.94, M.dark, 0.02);
    // open joint in the middle, underframe, roof
    const P = portal(0.72, F - 0.02, F + 2.05, 0.16); endFrame(b, outline(SEC, SILL, 14), portal(0.71, F - 0.45, F + 2.06, 0.16), z1, 1, grey); endFrame(i, outline(INN, 0.52, 12), portal(0.72, F - 0.5, F + 2.05, 0.16), z1 - 0.03, -1, wall); void P; endFrame(far, outline(SEC, SILL, 5), [], z1, 1, grey);
    for (const q of [b, far]) q.boxc(-W + 0.12, SILL - 0.04, -15.2, W - 0.12, SILL + 0.02, z1, surf(0x1b1c1e, 0.95, 0, { occ: 0.22 })); b.sides((s) => { chest(b, 0.4, W - 0.12, 0.2, SILL, -10.3, -7.4, s > 0 ? M.frame : M.frameDark); chest(b, 0.4, W - 0.12, 0.24, SILL, -7.1, -5.7, M.frameDark); });
    b.at(0, 3.43, -8.1, () => hvac(b, 1.7, 0.2, 2.6, { fans: 3 })); duct(b, 0, 3.46, -4.6, -1.6, 0.9, 0.12); duct(b, 0, 3.46, -13.4, -11.2, 0.9, 0.12); far.boxc(-0.85, 3.4, -9.4, 0.85, 3.63, -6.8, M.roofBox, 0, '-y');
  };
  half(0); { const R = new THREE.Matrix4().makeRotationY(H); b.push(R, () => i.push(R, () => far.push(R, () => fg.push(R, () => half(1))))); }

  b.sides((side) => { for (const d of doors) leaves(b, g, side, { sec: SEC, door: d, depth: 0.012, win: [F + 0.42, F + 1.92], winMargin: 0.12, skin: accent, inner: inside(surf(0xc3c6c6, 0.45, 0.2), 0.5), glass }, (z, s, dir) => Bd + (z > 0 ? 4 : 0) + (s > 0 ? 0 : 2) + (dir > 0 ? 1 : 0)); });
  piv.forEach((z, n) => { b.bone = Bb + n; b.at(0, 0, z, () => bogie(b, { r, wb, frameX: 0.98, bolster: 0.74 })); far.bone = Bb + n; far.sides(() => { for (const s of [-1, 1]) far.at(0.8, r, z + s * wb / 2, () => far.lathe([[0, 0.06], [r, 0.06], [r, -0.07]], 10, M.web), 0, 0, -H / 2); }); [-1, 1].forEach((s, h) => { b.bone = Ba + n * 2 + h; b.at(0, r, z + s * wb / 2, () => wheelset(b, r, 1.435, 22)); }); });
  const bl = surf(0x26282b, 0.85, 0, { occ: 0.5 }), bl2 = inside(surf(0x565c62, 0.85), 0.45); bellows(b, outline(SEC.inset(0.12), SILL + 0.05, 13), portal(0.73, F - 0.46, F + 2.04, 0.16), -GAP - 0.01, GAP + 0.01, 0, 1, 4, 0.05, bl, bl2);
  return { solid: b.build({ skin: true }), inside: i.build({ skin: true }), glass: g.build({ skin: true }), far: far.build({ skin: true }), sections: [{ z0: -16, z1: 0, gear: 'bogie', a: piv[0], b: piv[1], shear: true }, { z0: 0, z1: 16, gear: 'bogie', a: piv[2], b: piv[3], shear: true }], bones, places };
}
const PLAN = signPlan({ front: { at: [0, 3.0, -15.03], w: 1.3, h: 0.19, curve: 0 }, side: { x: 1.325, y: 2.9, w: 0.9, h: 0.146, z: [-9.6, 9.6] }, screens: [-13.0, -5.3, -1.2, 1.2, 5.3, 13.0].flatMap((z) => [{ at: [0, 3.16, z - 0.03] as V3, w: 0.8, face: 'front' as const }, { at: [0, 3.16, z + 0.03] as V3, w: 0.8, face: 'back' as const }]) });
export function createFunicular(o: VehicleOptions): Vehicle { return new RailVehicle('funicular', cached('funicular' + o.color, () => build(o.color)), PLAN, o, { level: levelOf }); }
