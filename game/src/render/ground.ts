// The land around the farm: a sloping meadow with a pond, the tilled furrows
// that appear where the soil is worked, a wooden fence with a gate, and the
// water itself, drawn with an animated shader.
import * as THREE from "three";
import type { GroundKind } from "../farm/world";
import type { FarmMaterials } from "./materials";
import { fbm, rng, smoothstep, TAU } from "./anim";
import { barkTexture } from "./textures";
import { matrixOf, parametricGeometry } from "./geometry";

/** The terrain height at any point, plus where the pond sits. */
export interface Terrain {
  /** Height at world x, z. The board sits on a flat plateau just below its tile bottoms. */
  height(x: number, z: number): number;
  /** Radius of the flat area under the board. Trees and rocks start outside it. */
  plateau: number;
  pond: { x: number; z: number; r: number };
}

export function makeTerrain(width: number, height: number): Terrain {
  const plateau = Math.hypot(width / 2, height / 2) + 0.6;
  // Put the pond out past the tree ring, on the side away from the camera.
  const ringR = Math.max(width, height) * 0.5 + 1.9;
  const pond = { x: Math.cos(2.4) * (ringR + 3.1), z: Math.sin(2.4) * (ringR + 3.1), r: 0.95 };
  const seedA = 3.7;
  const terrain: Terrain = {
    plateau,
    pond,
    height(x: number, z: number) {
      const r = Math.hypot(x, z);
      // Flat under the board; rolls gently past the trees; falls away to a lower meadow.
      const rise = smoothstep(plateau, plateau + 3.5, r) * (0.25 + 0.5 * (0.5 + 0.5 * fbm(x * 0.09 + seedA, 2)));
      const fall = smoothstep(plateau + 6, plateau + 13, r) * 1.6;
      let y = -0.34 + rise - fall;
      // A shallow bowl for the pond, so the water sits in the ground.
      const dp = Math.hypot(x - pond.x, z - pond.z);
      y -= 0.42 * Math.exp(-(dp * dp) / (2 * (pond.r * 0.8) * (pond.r * 0.8)));
      return y;
    },
  };
  return terrain;
}

export interface Meadow {
  mesh: THREE.Mesh;
  owned: { dispose(): void }[];
}

/** A round meadow sloping down from the plateau. Its grass texture is tiled so it does not stretch. */
export function buildMeadow(terrain: Terrain, mats: FarmMaterials, radius: number): Meadow {
  const owned: { dispose(): void }[] = [];
  const geo = parametricGeometry(
    (u, v, out) => {
      const a = u * TAU;
      const r = v * radius;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      out.set(x, terrain.height(x, z), z);
    },
    96,
    40,
  );
  owned.push(geo);
  const map = mats.grassTop.map?.clone() ?? null;
  if (map) {
    map.repeat.set(radius * 0.9, radius * 0.9);
    map.needsUpdate = true;
    owned.push(map);
  }
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, map, roughness: 0.95, side: THREE.DoubleSide });
  owned.push(mat);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return { mesh, owned };
}

// ---------------------------------------------------------------------------
// Furrows: ridges of tilled soil that show only on soil tiles.
// ---------------------------------------------------------------------------

const RIDGES = 4;

export interface Furrows {
  mesh: THREE.InstancedMesh;
  /** The ground key the matrices were last written for. */
  shownKey: string;
  ridges: { x: number; z: number; yaw: number; tile: number }[];
  owned: { dispose(): void }[];
}

export function buildFurrows(width: number, height: number, mats: FarmMaterials, tileX: (x: number) => number, tileZ: (y: number) => number): Furrows {
  const owned: { dispose(): void }[] = [];
  const geo = new THREE.BoxGeometry(0.84, 0.05, 0.1);
  owned.push(geo);
  const r = rng(19 + width * 3 + height);
  const ridges: Furrows["ridges"] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tile = y * width + x;
      for (let k = 0; k < RIDGES; k++) {
        ridges.push({
          x: tileX(x) + (r() - 0.5) * 0.04,
          z: tileZ(y) + (-0.3 + (k * 0.6) / (RIDGES - 1)) + (r() - 0.5) * 0.03,
          yaw: (r() - 0.5) * 0.05,
          tile,
        });
      }
    }
  }
  const mesh = new THREE.InstancedMesh(geo, mats.soilTop, ridges.length);
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  return { mesh, shownKey: "", ridges, owned };
}

/** Shows furrows on soil tiles and hides them on grass. Rewrites only when the ground changes. */
export function updateFurrows(f: Furrows, ground: GroundKind[], key: string) {
  if (f.shownKey === key) return;
  f.shownKey = key;
  f.ridges.forEach((rd, i) => {
    const soil = ground[rd.tile] === "Soil";
    const m = matrixOf(rd.x, 0.02, rd.z, rd.yaw, 0, 0, soil ? 1 : 0);
    f.mesh.setMatrixAt(i, m);
  });
  f.mesh.instanceMatrix.needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Fence: wooden posts and two rails around the board, with a gate on the front.
// ---------------------------------------------------------------------------

export function buildFence(width: number, height: number, tileX: (x: number) => number, tileZ: (y: number) => number, terrainY: (x: number, z: number) => number): { group: THREE.Group; owned: { dispose(): void }[] } {
  const owned: { dispose(): void }[] = [];
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xffffff, map: barkTexture(0xa87a4a, 8), roughness: 0.9 });
  owned.push(wood, ...(wood.map ? [wood.map] : []));
  const postGeo = new THREE.BoxGeometry(0.075, 0.5, 0.075);
  postGeo.translate(0, 0.25, 0);
  const railGeo = new THREE.BoxGeometry(1, 0.05, 0.03);
  owned.push(postGeo, railGeo);

  const x0 = tileX(0) - 0.72;
  const x1 = tileX(width - 1) + 0.72;
  const z0 = tileZ(0) - 0.72;
  const z1 = tileZ(height - 1) + 0.72;
  const cx = (x0 + x1) / 2;
  const gate = 0.55;
  const segments: [number, number, number, number][] = [
    [x0, z0, x1, z0],
    [x1, z0, x1, z1],
    [x1, z1, cx + gate, z1],
    [cx - gate, z1, x0, z1],
    [x0, z1, x0, z0],
  ];
  for (const [ax, az, bx, bz] of segments) {
    const dx = bx - ax;
    const dz = bz - az;
    const len = Math.hypot(dx, dz);
    const n = Math.max(1, Math.round(len / 0.9));
    const yaw = -Math.atan2(dz, dx);
    for (let i = 0; i <= n; i++) {
      const px = ax + (dx * i) / n;
      const pz = az + (dz * i) / n;
      const post = new THREE.Mesh(postGeo, wood);
      post.position.set(px, terrainY(px, pz), pz);
      post.rotation.y = (i * 0.37) % 0.2;
      post.castShadow = true;
      group.add(post);
    }
    for (const rail of [0.16, 0.34]) {
      const mesh = new THREE.Mesh(railGeo, wood);
      const mx = (ax + bx) / 2;
      const mz = (az + bz) / 2;
      mesh.scale.x = len;
      mesh.position.set(mx, terrainY(mx, mz) + rail, mz);
      mesh.rotation.y = yaw;
      mesh.castShadow = true;
      group.add(mesh);
    }
  }
  return { group, owned };
}

// ---------------------------------------------------------------------------
// Pond: animated water in a bowl, with a rim of stones.
// ---------------------------------------------------------------------------

const WATER_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  vUv = uv;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const WATER_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uShallow;
uniform vec3 uSky;
varying vec2 vUv;
varying vec3 vWorld;
float ripple(vec2 p) {
  return sin(p.x * 3.1 + uTime * 0.9) * 0.5 + sin(p.y * 2.7 - uTime * 0.7) * 0.5 + sin((p.x + p.y) * 4.3 + uTime * 1.3) * 0.25;
}
void main() {
  vec2 p = vWorld.xz * 1.6;
  float n = ripple(p) * 0.5 + ripple(p * 2.3 + 1.7) * 0.25;
  float edge = length(vUv - 0.5) * 2.0;
  vec3 base = mix(uShallow, uDeep, clamp(edge * 1.1, 0.0, 1.0));
  float sheen = smoothstep(0.55, 1.0, n + 0.5);
  vec3 col = base + uSky * sheen * 0.35;
  float rim = smoothstep(0.82, 1.0, edge);
  col = mix(col, vec3(0.78, 0.86, 0.72), rim * 0.35);
  gl_FragColor = vec4(col, 0.92 - rim * 0.5);
  #include <colorspace_fragment>
}`;

export interface Pond {
  group: THREE.Group;
  water: THREE.Mesh;
  waterMat: THREE.ShaderMaterial;
  owned: { dispose(): void }[];
  update(time: number): void;
}

export function buildPond(terrain: Terrain, sky: number, season: "spring" | "summer" | "autumn" | "winter", stone: THREE.Material): Pond {
  const owned: { dispose(): void }[] = [];
  const group = new THREE.Group();
  const { x, z, r } = terrain.pond;
  const deep = new THREE.Color(season === "winter" ? 0x3b5f74 : 0x1d4f5e);
  const shallow = new THREE.Color(season === "winter" ? 0x7ea6b8 : 0x3f8a8f);
  const waterMat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: deep },
      uShallow: { value: shallow },
      uSky: { value: new THREE.Color(sky) },
    },
    transparent: true,
    depthWrite: false,
  });
  owned.push(waterMat);
  const waterGeo = new THREE.CircleGeometry(r, 48);
  waterGeo.rotateX(-Math.PI / 2);
  owned.push(waterGeo);
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.set(x, terrain.height(x, z) + 0.13, z);
  water.renderOrder = 1;
  group.add(water);

  // Stones on the rim, placed on the bank.
  const r2 = rng(77);
  const stoneGeo = new THREE.DodecahedronGeometry(0.12, 0);
  owned.push(stoneGeo);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + r2() * 0.2;
    const d = r * (1.02 + r2() * 0.1);
    const sx = x + Math.cos(a) * d;
    const sz = z + Math.sin(a) * d;
    const s = 0.7 + r2() * 0.8;
    const stoneMesh = new THREE.Mesh(stoneGeo, stone);
    stoneMesh.position.set(sx, terrain.height(sx, sz) + 0.06 * s, sz);
    stoneMesh.scale.set(s, s * 0.6, s * (0.8 + r2() * 0.4));
    stoneMesh.rotation.set(r2() * 3, r2() * 3, r2() * 3);
    stoneMesh.castShadow = true;
    group.add(stoneMesh);
  }

  return {
    group,
    water,
    waterMat,
    owned,
    update(time: number) {
      waterMat.uniforms.uTime.value = time;
    },
  };
}
