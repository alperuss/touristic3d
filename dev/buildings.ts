/**
 * Buildings of a real block with simple stand-ins for everything else.
 *   ?lon=&lat=&country=   place (origin of the scene)     cam=x,h,z / look=x,h,z   heights h are above the local ground
 *   lod=0|1|2             force one lod for all cells      r=<m> only cells within r   near=<m> radius of lod 0 (default 220)
 *   street=n              eye level camera in the n-th suitable street near the origin (view=fps|tps|up)
 */
import * as THREE from 'three';
import { GRID, type CellData } from '../src/contracts';
import { styleOf } from '../src/core/style';
import { buildBuildings, cellRects } from '../src/geo/buildings';
import { loadContext } from '../src/geo/context';
import { cellHeights } from '../src/geo/dem';
import { Frame, makeArea } from '../src/geo/frame';
import { FolderSource } from '../src/geo/tiles';
import { BuildingsLayer } from '../src/world/buildings';
import { buildCell } from '../src/world/buildings/geometry';
import { createStage } from './stage';

const s = createStage({ ground: false }), q = s.q, num = (k: string, d: number) => Number(q.get(k) ?? d);
const area = makeArea(num('lon', 28.977), num('lat', 41.006), 0, q.get('country') ?? 'TR', 'dev'), frame = new Frame(area), src = new FolderSource('/__tiles'), R = num('r', 400), nearR = num('near', 220);
s.scene.remove(...s.scene.children.filter((c) => (c as THREE.Mesh).isMesh));

(async () => {
  const style = styleOf(area), layer = new BuildingsLayer({ country: area.country, style }), keys = frame.tilesAround(14, 0, 0, R).slice(0, num('blocks', 4)), info = { tri: 0, kit: 0, cells: 0, ms: 0 }; let y0 = 0; const streets: { x: number; z: number; h: number; w: number; d: number; y: number }[] = [];
  const mat = { land: new THREE.MeshStandardMaterial({ color: 0x9a968c, roughness: 0.95 }), road: new THREE.MeshStandardMaterial({ color: 0x4f5052, roughness: 0.95 }), walk: new THREE.MeshStandardMaterial({ color: 0xa7a29a, roughness: 0.95 }) };
  for (const key of keys) {
    const ctx = await loadContext(src, area, key), b = buildBuildings(ctx, style); if (key === frame.blockAt(0, 0)) y0 = ctx.y(0, 0);
    // stand-in streets
    for (const [m, up, wide] of [[mat.walk, 0.05, true], [mat.road, 0.09, false]] as [THREE.Material, number, boolean][]) {
      const p: number[] = [], ix: number[] = [];
      for (const e of ctx.edges) { if (e.kind !== 'road' || e.tunnel || e.level < 0) continue; const h = e.hw + (wide ? Math.max(e.sl, 0.4) : 0); if (!wide && !e.car) continue; for (let i = 0; i + 3 < e.pts.length; i += 2) { const ax = e.pts[i], az = e.pts[i + 1], bx = e.pts[i + 2], bz = e.pts[i + 3], L = Math.hypot(bx - ax, bz - az) || 1, nx = -(bz - az) / L * h, nz = (bx - ax) / L * h, k = Math.max(1, Math.ceil(L / 8)); for (let j = 0; j < k; j++) { const n = p.length / 3; for (const t of [j / k, (j + 1) / k]) for (const sg of [-1, 1]) { const x = ax + (bx - ax) * t + nx * sg, z = az + (bz - az) * t + nz * sg; p.push(x, ctx.y(x, z) + up, z); } ix.push(n, n + 1, n + 2, n + 1, n + 3, n + 2); }
        if (!wide && L > 45 && e.car && Math.hypot((ax + bx) / 2, (az + bz) / 2) < 330) streets.push({ x: ax + (bx - ax) * 0.2 + nx * 1.25, z: az + (bz - az) * 0.2 + nz * 1.25, h: Math.atan2(bx - ax, -(bz - az)), w: h, d: Math.hypot((ax + bx) / 2, (az + bz) / 2) - (e.freeL + e.freeR < 26 ? 200 : 0), y: ctx.y(ax, az) }); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); const mm = new THREE.Mesh(g, m); mm.receiveShadow = true; (m as THREE.MeshStandardMaterial).side = THREE.DoubleSide; s.scene.add(mm);
    }
    await Promise.all(cellRects(ctx).map(async (r, i) => {
      const w = r.r.x1 - r.r.x0, d = r.r.z1 - r.r.z0, dist = Math.hypot(Math.max(Math.abs(r.cx) - w / 2, 0), Math.max(Math.abs(r.cz) - d / 2, 0)); if (dist > R) return;
      const height = cellHeights(ctx.dem, i % 4, i >> 2), g = new THREE.PlaneGeometry(w, d, GRID, GRID).rotateX(-Math.PI / 2), pos = g.getAttribute('position') as THREE.BufferAttribute; for (let k = 0; k < height.length; k++) pos.setY(k, height[k]); g.computeVertexNormals(); const t = new THREE.Mesh(g, mat.land); t.position.set(r.cx, 0, r.cz); t.receiveShadow = true; s.scene.add(t);
      const cb = b.cells.get(r.key); if (!cb) return; const lod = q.has('lod') ? num('lod', 0) : dist < nearR ? 0 : dist < 900 ? 1 : 2, cell = { key: r.key, cx: r.cx, cz: r.cz, w, d, height, buildings: cb } as CellData;
      let o: THREE.Object3D | null; if (q.has('sync')) { const { id: _i, ...bb } = cb; void _i; o = layer.assemble(buildCell({ w, d, height, b: bb }, layer.options(lod)), cell, lod); } else o = await layer.build(cell, lod); if (!o) return; s.scene.add(o); info.cells++; info.ms += o.userData.stats.ms;
      o.traverse((c) => { const ge = (c as THREE.Mesh).geometry as THREE.InstancedBufferGeometry | undefined; if (ge?.index) { if (ge.isInstancedBufferGeometry) info.kit += ge.instanceCount; info.tri += (ge.index.count / 3) * (ge.isInstancedBufferGeometry ? ge.instanceCount : 1); } });
    }));
  }
  streets.sort((a, b) => a.d - b.d); const pick: typeof streets = []; for (const t of streets) if (pick.every((u) => Math.hypot(u.x - t.x, u.z - t.z) > 60)) pick.push(t);
  /** one more picture of the same scene: {street,view} or {cam,look}, hour, fov */
  const shoot = (o: { street?: number; view?: string; cam?: number[]; look?: number[]; hour?: number; fov?: number }, draw = true) => {
    const c = s.camera.position, l = s.controls.target;
    if (o.street !== undefined && pick.length) { const t = pick[o.street % pick.length], v = o.view ?? 'fps', fx = Math.sin(t.h), fz = -Math.cos(t.h);
      if (v === 'fps') { c.set(t.x, t.y + 1.75, t.z); l.set(t.x + fx * 20, t.y + 3.2, t.z + fz * 20); } else if (v === 'back') { c.set(t.x, t.y + 1.75, t.z); l.set(t.x - fx * 20, t.y + 3.6, t.z - fz * 20); } else if (v === 'up') { c.set(t.x, t.y + 1.7, t.z); l.set(t.x + fx * 8 - fz * 10, t.y + 7, t.z + fz * 8 + fx * 10); } else if (v === 'side') { c.set(t.x, t.y + 1.7, t.z); l.set(t.x + fx * 3 + fz * 10, t.y + 2.6, t.z + fz * 3 - fx * 10); } else if (v === 'bird') { c.set(t.x - fx * 45, t.y + 60, t.z - fz * 45); l.set(t.x + fx * 15, t.y + 4, t.z + fz * 15); } else { c.set(t.x - fx * 4, t.y + 2.6, t.z - fz * 4); l.set(t.x + fx * 6, t.y + 2, t.z + fz * 6); } }
    else if (o.cam && o.look) { c.set(o.cam[0], o.cam[1] + y0, o.cam[2]); l.set(o.look[0], o.look[1] + y0, o.look[2]); }
    s.camera.fov = o.fov ?? 50; s.camera.updateProjectionMatrix(); s.camera.lookAt(l); layer.update({ dt: 0, time: 0, camera: s.camera, focus: l, hour: 10, night: 0, mode: 'free', underground: false, quality: 'high' });
    if (draw) { s.env.setHour(o.hour ?? 10); const D = c.distanceTo(l); s.env.shadowRadius = Math.min(Math.max(45, D * 1.1), 900); s.env.update(1, l, s.renderer); s.renderer.info.reset(); s.renderer.render(s.scene, s.camera); return [s.renderer.info.render.calls, s.renderer.info.render.triangles]; } return null;
  };
  const arr = (k: string) => q.get(k)?.split(',').map(Number); shoot({ street: q.has('street') ? num('street', 0) : undefined, view: q.get('view') ?? undefined, cam: arr('cam') ?? [60, 45, 60], look: arr('look') ?? [0, 6, 0] }, false); (window as never as { __shoot: unknown }).__shoot = shoot; s.controls.update();
  (window as never as { __info: unknown }).__info = { ...info, y0 }; s.ready();
})().catch((e) => { console.error(e); });
