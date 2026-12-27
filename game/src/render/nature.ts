// Nature around the farm: branching trees, hedges, grass, flowers and rocks.
// Leaves and grass share a few instanced meshes, so the whole scene draws in
// a handful of calls. Wind is applied in the vertex shader, not on the CPU.
import * as THREE from "three";
import type { GroundKind } from "../farm/world";
import type { FarmMaterials } from "./materials";
import { rng, TAU } from "./anim";
import type { Terrain } from "./ground";
import { leafGeometry, lumpy, matrixOf, mergeInto } from "./geometry";

export interface WindUniforms {
  uTime: { value: number };
  uWind: { value: number };
}

/**
 * Adds a gentle wind to a material in the vertex shader. "grass" bends each
 * blade more the higher it is; "leaf" nudges each leaf from its own position.
 */
export function addWind(mat: THREE.Material, wind: WindUniforms, mode: "grass" | "leaf", amount: number) {
  const key = `wind-${mode}-${amount}`;
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = wind.uTime;
    shader.uniforms.uWind = wind.uWind;
    shader.uniforms.uAmount = { value: amount };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\nuniform float uTime;\nuniform float uWind;\nuniform float uAmount;`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vec3 instOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #endif
        float gust = sin(uTime * 1.4 + instOrigin.x * 0.8 + instOrigin.z * 0.6) * 0.6
          + sin(uTime * 3.1 + instOrigin.z * 1.9 + instOrigin.x) * 0.25 + 0.15;
        ${
          mode === "grass"
            ? "float bend = position.y * position.y * uAmount * uWind * gust;\n transformed.x += bend;\n transformed.z += bend * 0.6;"
            : "float sway = uAmount * uWind * gust;\n transformed.x += sway * 0.5;\n transformed.y += sway * 0.25;"
        }`,
      );
  };
}

/** Instanced leaves, collected from many objects and drawn as one mesh per leaf shape. */
class LeafBatch {
  private readonly items: { m: THREE.Matrix4; c: THREE.Color }[] = [];
  constructor(
    readonly geo: THREE.BufferGeometry,
    readonly mat: THREE.Material,
  ) {}
  add(m: THREE.Matrix4, c: THREE.Color) {
    this.items.push({ m: m.clone(), c: c.clone() });
  }
  build(): THREE.InstancedMesh | null {
    if (this.items.length === 0) return null;
    const mesh = new THREE.InstancedMesh(this.geo, this.mat, this.items.length);
    this.items.forEach((it, i) => {
      mesh.setMatrixAt(i, it.m);
      mesh.setColorAt(i, it.c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }
}

export interface GrassBatch {
  mesh: THREE.InstancedMesh;
  /** For each blade: its tile, its base matrix (position, lean, yaw) and its full height. */
  blades: { tile: number; pos: THREE.Vector3; quat: THREE.Quaternion; height: number }[];
  /** The frame the matrices were last written for, so they are only rewritten on change. */
  shownKey: string;
}

export interface Nature {
  group: THREE.Group;
  leaves: THREE.InstancedMesh[];
  grass: GrassBatch | null;
  /** Freed when the board is rebuilt. */
  owned: { dispose(): void }[];
}

const FLOWER_TINTS = [0xfff3c4, 0xff8fb1, 0xc8a2ff, 0xffe066];
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpP = new THREE.Vector3();
const tmpC = new THREE.Color();

/** Random unit direction, used to spread branches and leaves. */
function randomDir(r: () => number): THREE.Vector3 {
  const u = r() * 2 - 1;
  const a = r() * TAU;
  const s = Math.sqrt(1 - u * u);
  return new THREE.Vector3(Math.cos(a) * s, u, Math.sin(a) * s);
}

interface Tip {
  p: THREE.Vector3;
  size: number;
}

/**
 * Grows a branching tree: each branch splits into smaller ones, and the tips
 * get clusters of leaves. Tubes are merged into one trunk geometry.
 */
function growBranch(
  parts: { geo: THREE.BufferGeometry }[],
  tips: Tip[],
  r: () => number,
  start: THREE.Vector3,
  dir: THREE.Vector3,
  length: number,
  radius: number,
  depth: number,
) {
  const end = start.clone().addScaledVector(dir, length);
  const bend = randomDir(r).multiplyScalar(length * 0.18);
  const mid = start.clone().addScaledVector(dir, length * 0.5).add(bend);
  const curve = new THREE.CatmullRomCurve3([start.clone(), mid, end]);
  parts.push({ geo: new THREE.TubeGeometry(curve, 12, Math.max(0.006, radius), 10, false) });
  if (depth === 0 || length < 0.12) {
    tips.push({ p: end, size: 0.8 + r() * 0.4 });
    return;
  }
  // Leaves also grow partway along a branch, so the crown is not hollow.
  if (depth === 1) tips.push({ p: start.clone().lerp(end, 0.5), size: 0.6 });
  const children = 2 + (r() > 0.5 ? 1 : 0);
  for (let i = 0; i < children; i++) {
    const axis = new THREE.Vector3().crossVectors(dir, randomDir(r)).normalize();
    const angle = 0.35 + r() * 0.5;
    const childDir = dir.clone().applyAxisAngle(axis, angle).normalize();
    growBranch(parts, tips, r, end, childDir, length * (0.66 + r() * 0.12), radius * 0.62, depth - 1);
  }
}

/** One tree's trunk and the places its leaves hang from. Local to the tree, trunk at the origin. */
function growTree(r: () => number): { trunk: THREE.BufferGeometry; tips: Tip[] } {
  const parts: { geo: THREE.BufferGeometry }[] = [];
  const tips: Tip[] = [];
  growBranch(parts, tips, r, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0), 0.85, 0.085, 3);
  const trunk = mergeInto(parts.map((p) => ({ geo: p.geo })));
  parts.forEach((p) => p.geo.dispose());
  return { trunk, tips };
}

/** Builds the nature around a board: trees on the rim, hedges, grass and flowers. */
export function buildNature(
  width: number,
  height: number,
  ground: GroundKind[],
  mats: FarmMaterials,
  wind: WindUniforms,
  fast: boolean,
  season: string,
  tileX: (x: number) => number,
  tileZ: (y: number) => number,
  terrain: Terrain,
): Nature {
  const group = new THREE.Group();
  const owned: { dispose(): void }[] = [];
  const r = rng(7 + width * 31 + height * 5 + season.length);
  const p = mats.palette;

  // Leaf shapes: one geometry and material per leaf type, shared by trees and bushes.
  const leafGeos = [
    leafGeometry(0.2, 0.09, { tipPower: 0.8 }),
    leafGeometry(0.2, 0.1, { heart: true, tipPower: 0.7 }),
    leafGeometry(0.2, 0.085, { serrate: 0.12, tipPower: 0.9 }),
  ];
  leafGeos.forEach((g) => owned.push(g));
  // Each leaf batch gets its own copy of the material, so its wind never leaks into another batch.
  const leafBatches = leafGeos.map((g, i) => {
    const mat = mats.leaves[i % mats.leaves.length].clone();
    addWind(mat, wind, "leaf", 0.05 * p.wind);
    owned.push(mat);
    return new LeafBatch(g, mat);
  });
  const canopyColour = (t: number) => new THREE.Color(p.hedgeLeaf).lerp(new THREE.Color(p.hedgeShade), t);

  // Trees ring the outside of the board.
  const trunkMat = mats.bark;
  const radius = Math.max(width, height) * 0.5 + 1.9;
  const treeCount = Math.max(8, Math.round((width + height) * (fast ? 0.8 : 1.2)));
  for (let i = 0; i < treeCount; i++) {
    const angle = (i / treeCount) * TAU + r() * 0.3;
    const dist = radius + r() * 1.1;
    const x = Math.cos(angle) * dist;
    const z = Math.sin(angle) * dist;
    const scale = 0.8 + r() * 0.45;
    const tree = growTree(r);
    const trunk = new THREE.Mesh(tree.trunk, trunkMat);
    trunk.castShadow = true;
    trunk.receiveShadow = true;
    const placed = new THREE.Group();
    placed.position.set(x, terrain.height(x, z), z);
    placed.rotation.y = r() * TAU;
    placed.scale.setScalar(scale);
    placed.add(trunk);
    group.add(placed);
    owned.push(tree.trunk);
    const world = new THREE.Matrix4().compose(placed.position, placed.quaternion, placed.scale);
    for (const tip of tree.tips) {
      const count = Math.round((fast ? 6 : 11) * tip.size);
      for (let k = 0; k < count; k++) {
        const b = Math.floor(r() * leafBatches.length);
        const local = randomDir(r).multiplyScalar(0.12 + r() * 0.2).add(tip.p);
        const m = matrixOf(local.x, local.y, local.z, r() * TAU, (r() - 0.5) * 2.2, (r() - 0.5) * 2.2, 0.9 + r() * 0.6);
        tmpM.multiplyMatrices(world, m);
        leafBatches[b].add(tmpM, canopyColour(r() * 0.7));
      }
    }
  }

  // Hedges: a dark base block topped with a cluster of leaves.
  const blockGeo = new THREE.BoxGeometry(0.86, 0.3, 0.86);
  owned.push(blockGeo);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (ground[y * width + x] !== "Hedge") continue;
      const cx = tileX(x);
      const cz = tileZ(y);
      const block = new THREE.Mesh(blockGeo, mats.hedge);
      block.position.set(cx, 0.12, cz);
      block.castShadow = true;
      block.receiveShadow = true;
      group.add(block);
      for (let k = 0; k < (fast ? 18 : 42); k++) {
        const a = r() * TAU;
        const rr = Math.sqrt(r()) * 0.36;
        const m = matrixOf(cx + Math.cos(a) * rr, 0.3 + r() * 0.36, cz + Math.sin(a) * rr, r() * TAU, (r() - 0.5) * 2, (r() - 0.5) * 2, 0.8 + r() * 0.5);
        leafBatches[k % leafBatches.length].add(m, canopyColour(r() * 0.5));
      }
    }
  }

  const leaves: THREE.InstancedMesh[] = [];
  for (const batch of leafBatches) {
    const mesh = batch.build();
    if (mesh) {
      group.add(mesh);
      leaves.push(mesh);
    }
  }

  // Flowers in the grass, a few per tile.
  const flowerGeo = mergeInto(
    Array.from({ length: 5 }, (_, i) => {
      const a = (i / 5) * TAU;
      const m = matrixOf(Math.cos(a) * 0.022, 0.0, Math.sin(a) * 0.022, 0, 0, 0, 1);
      const petal = leafGeometry(0.05, 0.026, { tipPower: 0.5 });
      petal.rotateX(-Math.PI / 2 + 0.25);
      petal.rotateY(a);
      return { geo: petal, matrix: m };
    }).concat([{ geo: new THREE.SphereGeometry(0.012, 6, 4), matrix: new THREE.Matrix4() }]),
  );
  owned.push(flowerGeo);
  const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
  owned.push(flowerMat);
  const flowerMesh = new THREE.InstancedMesh(flowerGeo, flowerMat, 1400);
  let flowerCount = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (ground[y * width + x] !== "Grassland") continue;
      const n = r() < 0.4 ? (r() < 0.5 ? 1 : 2) : 0;
      for (let k = 0; k < n && flowerCount < 1400; k++) {
        const s = 0.7 + r() * 0.6;
        tmpP.set(tileX(x) + (r() - 0.5) * 0.75, 0.26 + r() * 0.12, tileZ(y) + (r() - 0.5) * 0.75);
        tmpQ.setFromEuler(new THREE.Euler(0, r() * TAU, 0));
        tmpS.set(s, s, s);
        tmpM.compose(tmpP, tmpQ, tmpS);
        flowerMesh.setMatrixAt(flowerCount, tmpM);
        tmpC.setHex(FLOWER_TINTS[Math.floor(r() * FLOWER_TINTS.length)]);
        flowerMesh.setColorAt(flowerCount, tmpC);
        flowerCount++;
      }
    }
  }
  flowerMesh.count = flowerCount;
  flowerMesh.instanceMatrix.needsUpdate = true;
  if (flowerMesh.instanceColor) flowerMesh.instanceColor.needsUpdate = true;
  group.add(flowerMesh);
  owned.push(flowerMesh);

  // Rocks on the rim, between the trees.
  const rockGeos = [lumpy(1, 3, 0.22, 1), lumpy(1, 3, 0.3, 4)];
  rockGeos.forEach((g) => owned.push(g));
  const rockCount = fast ? 4 : 9;
  for (let i = 0; i < rockCount; i++) {
    const a = (i / rockCount) * TAU + 0.2;
    const dist = radius + 0.4 + r() * 0.6;
    const s = 0.12 + r() * 0.2;
    const rock = new THREE.Mesh(rockGeos[i % rockGeos.length], mats.rock);
    const rx = Math.cos(a) * dist;
    const rz = Math.sin(a) * dist;
    rock.position.set(rx, terrain.height(rx, rz) + s * 0.3, rz);
    rock.scale.set(s * (1 + r() * 0.5), s * (0.6 + r() * 0.3), s * (1 + r() * 0.5));
    rock.rotation.set(r() * 3, r() * 3, r() * 3);
    rock.castShadow = true;
    rock.receiveShadow = true;
    group.add(rock);
  }

  // Grass blades, one instanced mesh for the whole board.
  const grass = buildGrass(width, height, mats, wind, fast, r, tileX, tileZ);
  if (grass) {
    group.add(grass.mesh);
    owned.push(grass.mesh, grass.mesh.material as THREE.Material);
  }
  return { group, leaves, grass, owned };
}

function buildGrass(
  width: number,
  height: number,
  mats: FarmMaterials,
  wind: WindUniforms,
  fast: boolean,
  r: () => number,
  tileX: (x: number) => number,
  tileZ: (y: number) => number,
): GrassBatch | null {
  const perTile = fast ? 12 : 34;
  const blades: GrassBatch["blades"] = [];
  const bladeGeo = leafGeometry(1, 0.02, { tipPower: 1.05 });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tile = y * width + x;
      for (let k = 0; k < perTile; k++) {
        const pos = new THREE.Vector3(tileX(x) + (r() - 0.5) * 0.86, 0, tileZ(y) + (r() - 0.5) * 0.86);
        const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler((r() - 0.5) * 0.35, r() * TAU, (r() - 0.5) * 0.35, "YXZ"));
        blades.push({ tile, pos, quat, height: 0.22 + r() * 0.2 });
      }
    }
  }
  if (blades.length === 0) {
    bladeGeo.dispose();
    return null;
  }
  // The blade material is cloned per batch, so the wind hook never touches the shared one.
  const bladeMat = mats.blade.clone();
  addWind(bladeMat, wind, "grass", 0.12 * mats.palette.wind);
  const mesh = new THREE.InstancedMesh(bladeGeo, bladeMat, blades.length);
  const light = new THREE.Color(mats.palette.grassTop);
  const dark = new THREE.Color(mats.palette.grassDark);
  blades.forEach((_, i) => {
    tmpC.copy(dark).lerp(light, r());
    mesh.setColorAt(i, tmpC);
  });
  mesh.receiveShadow = true;
  const grass: GrassBatch = { mesh, blades, shownKey: "" };
  return grass;
}

/**
 * Writes each blade's matrix from the frame's grass state: cut grass is
 * stubble, and blades on soil or hedges are hidden. Called only when the
 * state changes.
 */
export function updateGrass(grass: GrassBatch, ground: GroundKind[], cut: number[], key: string) {
  if (grass.shownKey === key) return;
  grass.shownKey = key;
  grass.blades.forEach((b, i) => {
    const grows = ground[b.tile] === "Grassland";
    const h = grows ? b.height * (0.2 + 0.8 * (cut[b.tile] ?? 1)) : 0;
    tmpS.set(1, Math.max(1e-4, h), 1);
    tmpM.compose(b.pos, b.quat, tmpS);
    grass.mesh.setMatrixAt(i, tmpM);
  });
  grass.mesh.instanceMatrix.needsUpdate = true;
}
