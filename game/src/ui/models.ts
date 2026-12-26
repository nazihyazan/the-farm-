/// <reference types="vite/client" />
// Loads the farm's 3D models, built in Blender (see models/build_models.py).
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";

export interface FarmModels {
  drone: THREE.Object3D;
  tree: THREE.Object3D;
  bush: THREE.Object3D;
  /** The grass tuft, used as the geometry for every instanced blade of grass. */
  tuft: THREE.BufferGeometry;
}

const load = (name: string): Promise<GLTF> =>
  new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/${name}.glb`);

export async function loadFarmModels(): Promise<FarmModels> {
  const [drone, tree, bush, tuft] = await Promise.all(["drone", "tree", "bush", "grass_tuft"].map(load));
  const tuftMesh = tuft.scene.getObjectByProperty("type", "Mesh") as THREE.Mesh | undefined;
  if (!tuftMesh) throw new Error("grass_tuft.glb has no mesh");
  return { drone: drone.scene, tree: tree.scene, bush: bush.scene, tuft: tuftMesh.geometry };
}
