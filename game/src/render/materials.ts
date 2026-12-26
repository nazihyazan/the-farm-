// Season palettes and the shared materials for the farm. Each season gets its
// own colours and textures; only the look changes, not the rules.
import * as THREE from "three";
import type { Season } from "../farm/world";
import { barkTexture, grassTexture, leafTexture, soilTexture } from "./textures";
import type { LeafOptions } from "./geometry";

export interface Palette {
  grassTop: number;
  grassDark: number;
  dirt: number;
  dirtDark: number;
  soilTop: number;
  soilDark: number;
  hedgeLeaf: number;
  hedgeShade: number;
  skyTop: number;
  skyHorizon: number;
  hemiSky: number;
  hemiGround: number;
  sun: number;
  sunPower: number;
  /** Which ambient particles drift through the scene. */
  ambient: "petal" | "leaf" | "snow" | "mote";
  /** How much the clouds show, 0..1. */
  cloud: number;
  /** Wind strength multiplier for trees and grass. */
  wind: number;
}

export const PALETTES: Record<Season, Palette> = {
  spring: {
    grassTop: 0x9ede6e, grassDark: 0x6bb14a, dirt: 0x6b4a2c, dirtDark: 0x3f2a18, soilTop: 0x8a5a33, soilDark: 0x55351d,
    hedgeLeaf: 0x6fd06a, hedgeShade: 0x3a8a3e, skyTop: 0x8fd3ff, skyHorizon: 0xeef9ff, hemiSky: 0xe8fbff, hemiGround: 0x4a3a20,
    sun: 0xfff4d6, sunPower: 2.1, ambient: "petal", cloud: 0.8, wind: 1.1,
  },
  summer: {
    grassTop: 0x5aa64c, grassDark: 0x2f6a2a, dirt: 0x5c3d22, dirtDark: 0x33200f, soilTop: 0x7a4f2c, soilDark: 0x4a2e18,
    hedgeLeaf: 0x2f7d32, hedgeShade: 0x1b4d1f, skyTop: 0x3f8fe0, skyHorizon: 0xdfeeff, hemiSky: 0xdfeeff, hemiGround: 0x3a2a18,
    sun: 0xfff1d6, sunPower: 2.3, ambient: "mote", cloud: 0.9, wind: 0.8,
  },
  autumn: {
    grassTop: 0xb99a3e, grassDark: 0x7d6523, dirt: 0x5a3a1c, dirtDark: 0x30200d, soilTop: 0x6e4424, soilDark: 0x432813,
    hedgeLeaf: 0xc4592c, hedgeShade: 0x7a2e16, skyTop: 0x6d8fc4, skyHorizon: 0xffe2bd, hemiSky: 0xffe2bd, hemiGround: 0x3d2a14,
    sun: 0xffd08a, sunPower: 2.0, ambient: "leaf", cloud: 0.6, wind: 1.3,
  },
  winter: {
    grassTop: 0xe9f3f8, grassDark: 0xb7c9d6, dirt: 0x6a5e55, dirtDark: 0x3d3530, soilTop: 0x6b5a4c, soilDark: 0x40352b,
    hedgeLeaf: 0xf6fcff, hedgeShade: 0x2f5f4a, skyTop: 0x9ab9d6, skyHorizon: 0xdfeeff, hemiSky: 0xcfe6ff, hemiGround: 0x6d7d8c,
    sun: 0xdfeeff, sunPower: 1.7, ambient: "snow", cloud: 1.0, wind: 0.6,
  },
};

/** Textures and materials for one season. `dispose` frees all of them. */
export interface FarmMaterials {
  palette: Palette;
  grassTop: THREE.MeshStandardMaterial;
  soilTop: THREE.MeshStandardMaterial;
  dirt: THREE.MeshStandardMaterial;
  hedge: THREE.MeshStandardMaterial;
  bark: THREE.MeshStandardMaterial;
  stake: THREE.MeshStandardMaterial;
  /** Leaf materials, several shades, used by trees, bushes and plants. */
  leaves: THREE.MeshStandardMaterial[];
  leafPlant: THREE.MeshStandardMaterial;
  leafSoft: THREE.MeshStandardMaterial;
  blade: THREE.MeshStandardMaterial;
  stem: THREE.MeshStandardMaterial;
  carrot: THREE.MeshStandardMaterial;
  carrotTip: THREE.MeshStandardMaterial;
  tomatoRipe: THREE.MeshStandardMaterial;
  tomatoGreen: THREE.MeshStandardMaterial;
  sunPetal: THREE.MeshStandardMaterial;
  sunSeed: THREE.MeshStandardMaterial;
  pumpkin: THREE.MeshStandardMaterial;
  pumpkinGreen: THREE.MeshStandardMaterial;
  pumpkinStem: THREE.MeshStandardMaterial;
  rock: THREE.MeshStandardMaterial;
  dispose(): void;
}

const LEAF_TEX_OPTS: { key: string; opts: LeafOptions; length: number; width: number }[] = [
  { key: "pointed", opts: { tipPower: 0.8 }, length: 1, width: 0.4 },
  { key: "heart", opts: { heart: true, tipPower: 0.7 }, length: 1, width: 0.45 },
  { key: "toothed", opts: { serrate: 0.12, tipPower: 0.9 }, length: 1, width: 0.36 },
];

export function makeMaterials(season: Season): FarmMaterials {
  const p = PALETTES[season];
  const owned: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(x: T): T => {
    owned.push(x);
    return x;
  };
  const std = (params: THREE.MeshStandardMaterialParameters) => track(new THREE.MeshStandardMaterial(params));

  const grassMap = track(grassTexture(p.grassTop, p.grassDark, 3) ?? new THREE.Texture());
  const soilMap = track(soilTexture(p.soilTop, p.soilDark, 5) ?? new THREE.Texture());
  const dirtMap = track(soilTexture(p.dirt, p.dirtDark, 9) ?? new THREE.Texture());
  const barkMap = track(barkTexture(0x6b4a2b, 4) ?? new THREE.Texture());

  const leafTex = LEAF_TEX_OPTS.map((e) => track(leafTexture(e.opts, e.length, e.width, 6) ?? new THREE.Texture()));
  // White: each leaf takes its colour per instance, so one material serves every shade.
  const leaves = leafTex.map((t) =>
    std({ color: 0xffffff, map: t, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7, metalness: 0 }),
  );

  return {
    palette: p,
    grassTop: std({ color: 0xffffff, map: grassMap, roughness: 0.92 }),
    soilTop: std({ color: 0xffffff, map: soilMap, roughness: 0.96, bumpMap: soilMap, bumpScale: 1.2 }),
    dirt: std({ color: 0xffffff, map: dirtMap, roughness: 0.96 }),
    hedge: std({ color: p.hedgeLeaf, roughness: 0.85 }),
    bark: std({ color: 0xffffff, map: barkMap, roughness: 0.9 }),
    stake: std({ color: 0xffffff, map: barkMap, roughness: 0.85 }),
    leaves,
    leafPlant: std({ color: 0xffffff, map: leafTex[0], alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6 }),
    leafSoft: std({ color: 0xffffff, map: leafTex[1], alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.75 }),
    blade: std({ color: p.grassTop, side: THREE.DoubleSide, roughness: 0.85 }),
    stem: std({ color: 0x4f9a3a, roughness: 0.75 }),
    carrot: std({ color: 0xe9f0c4, roughness: 0.7 }),
    carrotTip: std({ color: 0xff8c2b, roughness: 0.6 }),
    tomatoRipe: track(new THREE.MeshPhysicalMaterial({ color: 0xd8321f, roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.3 })),
    tomatoGreen: std({ color: 0x7fb84d, roughness: 0.45 }),
    sunPetal: std({ color: 0xffd23a, roughness: 0.5, side: THREE.DoubleSide }),
    sunSeed: std({ color: 0x4a2a12, roughness: 0.9 }),
    pumpkin: std({ color: 0xe8771e, roughness: 0.6 }),
    pumpkinGreen: std({ color: 0x6f9c3a, roughness: 0.7 }),
    pumpkinStem: std({ color: 0x5a7a2a, roughness: 0.8 }),
    rock: std({ color: 0x8c8b86, roughness: 0.95, flatShading: true }),
    dispose() {
      owned.forEach((m) => m.dispose());
    },
  };
}

const SEASON_MATERIALS = new Map<Season, FarmMaterials>();

/**
 * The materials for a season, built once and reused. Building them paints about
 * fifteen canvas textures, which is slow enough to stutter when a lesson starts,
 * so they are kept for the session (there are only four seasons).
 */
export function sharedMaterials(season: Season): FarmMaterials {
  let m = SEASON_MATERIALS.get(season);
  if (!m) {
    m = makeMaterials(season);
    SEASON_MATERIALS.set(season, m);
  }
  return m;
}

