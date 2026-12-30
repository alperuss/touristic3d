/** A made-up cell with every material, for shader work without map data. */
import { GRID, Mark, Mat, type CellData } from '../src/contracts';

export function synthCell(hill = 1): CellData {
  const w = 400, d = 400, n = GRID + 1, height = new Float32Array(n * n); for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) height[j * n + i] = 3 + hill * (Math.sin(i * 0.5) * 1.2 + Math.cos(j * 0.4) * 1.5 + i * 0.12);
  const tris: number[][][] = Array.from({ length: Mat.Count }, () => []), quad = (m: number, x0: number, z0: number, x1: number, z1: number) => { tris[m].push([x0, z0, x1, z1, x1, z0], [x0, z0, x0, z1, x1, z1]); };
  const curb: number[] = [], S = 3, R = 5, sea = 150;
  quad(Mat.Asphalt, -R, -200, R, 200); quad(Mat.Asphalt, -200, -R, -R, R); quad(Mat.Asphalt, R, -R, 200, R);
  const mats = [Mat.Grass, Mat.Plaza, Mat.Cobble, Mat.Base, Mat.Wood, Mat.Cemetery, Mat.Sand, Mat.TramBed, Mat.Ballast, Mat.Pitch, Mat.Quay, Mat.Playground, Mat.Dirt, Mat.Rock, Mat.Farmland, Mat.Snow]; let k = 0;
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const a = (x: number) => (sx > 0 ? x : -x), b = (z: number) => (sz > 0 ? z : -z), q = (m: number, x0: number, z0: number, x1: number, z1: number) => quad(m, Math.min(a(x0), a(x1)), Math.min(b(z0), b(z1)), Math.max(a(x0), a(x1)), Math.max(b(z0), b(z1)));
    const zEnd = sz > 0 ? sea : 200; q(Mat.Sidewalk, R, R, 200, R + S); q(Mat.Sidewalk, R, R + S, R + S, zEnd);
    for (let i = 0; i < 4; i++) q(mats[k++ % mats.length], R + S + i * 18, R + S, R + S + (i + 1) * 18, R + S + 18); q(Mat.Grass, R + S, R + S + 18, 200, zEnd); q(Mat.Base, R + S + 72, R + S, 200, R + S + 18);
    // road on the left of every kerb segment
    const c = (x0: number, z0: number, x1: number, z1: number) => (sx * sz > 0 ? curb.push(a(x0), b(z0), a(x1), b(z1)) : curb.push(a(x1), b(z1), a(x0), b(z0))); c(R, zEnd, R, R); c(R, R, 200, R);
  }
  const v: number[] = [], index: number[] = [], range = [0]; for (let m = 0; m < Mat.Count; m++) { for (const t of tris[m]) { const o = v.length / 2; v.push(...t); index.push(o, o + 1, o + 2); } range.push(index.length); }
  // the sea starts at z = 150 (road ends there too)
  const clipZ = (z: number) => Math.min(z, sea); for (let i = 1; i < v.length; i += 2) v[i] = clipZ(v[i]);
  const shore = [200, sea, -200, sea], y = 0; // land on the right (north)
  const marks: number[] = [], kind: number[] = [], mk = (x0: number, z0: number, x1: number, z1: number, t: number) => { marks.push(x0, z0, x1, z1); kind.push(t); };
  mk(0, 12, 0, sea, Mark.Dashed); mk(0, -200, 0, -12, Mark.DoubleSolid); mk(12, 0, 200, 0, Mark.Dashed); mk(-200, 0, -12, 0, Mark.Solid); mk(0, 9.5, 5, 9.5, Mark.StopLine); mk(3.4, 30, 3.4, 46, Mark.BusBox);
  const bx = [20, 40, 40, 20], bz = [-60, -60, -46, -46], bv: number[] = []; bx.forEach((x, i) => bv.push(x, bz[i]));
  return { key: 1, cx: 0, cz: 0, w, d, height, ground: { v: Float32Array.from(v), index: Uint32Array.from(index), range: Uint32Array.from(range) }, water: { v: Float32Array.from([-200, y, sea, 200, y, sea, 200, y, 200, -200, y, 200]), index: Uint32Array.from([0, 2, 1, 0, 3, 2]), kind: new Uint8Array(4) }, curb: Float32Array.from(curb), shore: Float32Array.from(shore), marks: Float32Array.from(marks), markKind: Uint8Array.from(kind),
    crossings: Float32Array.from([0, 7, Math.PI / 2, 10, 3.4, 0, 0, -7, Math.PI / 2, 10, 3.4, 1, 8, 0, 0, 10, 3.4, 1]), trees: new Float32Array(), props: new Float32Array(),
    buildings: { n: 1, ring: Uint32Array.from([0, 1]), ringV: Uint32Array.from([0, 4]), v: Float32Array.from(bv), edge: new Uint8Array(4), groundMin: Float32Array.from([3]), groundMax: Float32Array.from([4]), height: Float32Array.from([14]), minHeight: new Float32Array(1), roofHeight: new Float32Array(1), type: new Uint8Array(1), roof: new Uint8Array(1), flags: new Uint8Array(1), floors: Uint8Array.from([4]), axis: new Float32Array(1), color: Uint8Array.from([220, 200, 170]), roofColor: Uint8Array.from([170, 90, 60]), seed: new Uint16Array(1), id: ['x'] } };
}
