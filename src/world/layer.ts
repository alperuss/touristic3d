import type * as THREE from 'three';
import type { CameraMode, Quality } from '../contracts';

export interface FrameInfo {
  dt: number; time: number;            // seconds, wall clock
  camera: THREE.PerspectiveCamera; focus: THREE.Vector3; // focus = what the camera looks at (traveller or map centre)
  hour: number; night: number;         // night 0..1
  mode: CameraMode; underground: boolean; quality: Quality;
}

/** One kind of content, built tile by tile. World decides when; the layer decides how. */
export interface TileLayer {
  readonly name: string;
  /** finest first. A tile is shown at the first lod whose radius (m, focus/camera to tile edge) contains it; Infinity = always. */
  readonly lods: { radius: number }[];
  build(tile: number, lod: number): Promise<THREE.Object3D | null>;
  /** free geometry created by build (shared materials stay) */
  release(obj: THREE.Object3D): void;
  update?(f: FrameInfo): void;
}
/** Content that is not tiled (water, bridges, traffic...). */
export interface WorldPart { readonly object: THREE.Object3D; update?(f: FrameInfo): void }
