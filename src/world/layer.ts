import type * as THREE from 'three';
import type { CameraMode, CellData, Quality } from '../contracts';

export interface FrameInfo {
  dt: number; time: number;            // seconds, wall clock
  camera: THREE.PerspectiveCamera; focus: THREE.Vector3; // focus = what the camera looks at (traveller or map centre)
  hour: number; night: number;         // night 0..1
  mode: CameraMode; underground: boolean; quality: Quality;
  /** the camera stands inside the outline of a house (a passage, an arcade): walls are open from there */ within?: boolean;
}

/** One kind of content, built cell by cell. World decides when; the layer decides how. */
export interface TileLayer {
  readonly name: string;
  /** finest first. A cell is shown at the first lod whose radius (m, focus/camera to cell edge) contains it; Infinity = always. */
  readonly lods: { radius: number }[];
  /** result is positioned at (cell.cx, 0, cell.cz) */
  build(cell: CellData, lod: number): Promise<THREE.Object3D | null>;
  /** free geometry created by build (shared materials stay) */
  release(obj: THREE.Object3D): void;
  /** comes up out of the ground when a cell is seen for the first time (the root object is moved, nothing else) */ readonly rises?: boolean;
  /** from this lod on the picture of the first look stays when the complete data arrive: nobody would see a difference from there */ readonly stays?: number;
  update?(f: FrameInfo): void;
  /** the graphics card lost everything: what is not in the hands of the world (bodies of whole blocks, herd.ts) goes as well */ empty?(): void;
  /** the city is left: free workers, materials and models */
  dispose?(): void;
}
/** Content that is not cut into cells (water, bridges, traffic...). */
export interface WorldPart { readonly object: THREE.Object3D; update?(f: FrameInfo): void }
