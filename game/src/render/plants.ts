// Crops built from real plant parts. Each part (leaf, stem, fruit, petal)
// unfolds on its own schedule as the crop grows, so a plant looks like it is
// opening up rather than just getting bigger. Geometry is cached per shape
// variant and shared by every plant of that kind, which keeps the scene light.
import * as THREE from "three";
import type { Crop } from "../farm/world";
import type { FarmMaterials } from "./materials";
import { clamp, ease, rng, TAU, type EaseFn } from "./anim";
import { leafGeometry, lumpy, parametricGeometry, radialLeafGeometry } from "./geometry";

export type CropKind = Crop["kind"];
type Vec3 = [number, number, number];

interface Part {
  obj: THREE.Group;
  mesh: THREE.Object3D | null;
  from: number;
  to: number;
  ease: EaseFn;
  restPos: THREE.Vector3;
  restRot: THREE.Euler;
  foldPos: THREE.Vector3;
  foldRot: THREE.Vector3;
  flutter: number;
  phase: number;
}

export interface PlantRig {
  kind: CropKind;
  seed: number;
  root: THREE.Group;
  parts: Part[];
  /** Materials and instances created for this one plant, freed with it. */
  owned: { dispose(): void }[];
  /** Materials that change colour as the crop ripens. */
  colour: { mats: THREE.MeshStandardMaterial[]; green: THREE.Color; ripe: THREE.Color } | null;
  /** The sunflower head, which turns slowly toward the light. */
  head: THREE.Group | null;
}

// Shared geometry, keyed by kind, variant and part name. Never disposed: it is small and reused.
const geoCache = new Map<string, THREE.BufferGeometry>();
function cached(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

function shadowed(mesh: THREE.Mesh): THREE.Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

interface PartOpts {
  pos?: Vec3;
  rot?: Vec3;
  from?: number;
  to?: number;
  ease?: EaseFn;
  fold?: { pos?: Vec3; rot?: Vec3 };
  flutter?: number;
  phase?: number;
}

/** Adds one growing part under `parent`. `mesh` sits at the part's origin. */
function addPart(rig: PlantRig, parent: THREE.Object3D, mesh: THREE.Object3D, o: PartOpts = {}): Part {
  const obj = new THREE.Group();
  obj.rotation.order = "YXZ";
  obj.position.set(...(o.pos ?? [0, 0, 0]));
  obj.rotation.set(...(o.rot ?? [0, 0, 0]));
  obj.add(mesh);
  parent.add(obj);
  const part: Part = {
    obj,
    mesh: o.flutter ? mesh : null,
    from: o.from ?? 0,
    to: o.to ?? 1,
    ease: o.ease ?? ease.outCubic,
    restPos: obj.position.clone(),
    restRot: obj.rotation.clone(),
    foldPos: new THREE.Vector3(...(o.fold?.pos ?? [0, 0, 0])),
    foldRot: new THREE.Vector3(...(o.fold?.rot ?? [0, 0, 0])),
    flutter: o.flutter ?? 0,
    phase: o.phase ?? 0,
  };
  rig.parts.push(part);
  return part;
}

function leafMesh(geo: THREE.BufferGeometry, mat: THREE.Material): THREE.Mesh {
  return shadowed(new THREE.Mesh(geo, mat));
}

function curveOf(points: Vec3[]): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
}

function stemGeo(key: string, points: Vec3[], radius: number, segments = 24): THREE.BufferGeometry {
  return cached(key, () => new THREE.TubeGeometry(curveOf(points), segments, radius, 7, false));
}

const kindIndex: Record<CropKind, number> = { Grass: 1, Carrot: 2, Tomato: 3, Sunflower: 4, Pumpkin: 5 };

/** Builds one plant at its seed's variant. The plant is still a seed-sized shape until updatePlant grows it. */
export function buildPlant(kind: CropKind, seed: number, mats: FarmMaterials): PlantRig {
  const variant = seed % 3;
  const r = rng(seed * 7919 + kindIndex[kind] * 131 + 1);
  const root = new THREE.Group();
  root.rotation.y = r() * TAU;
  const rig: PlantRig = { kind, seed, root, parts: [], owned: [], colour: null, head: null };
  switch (kind) {
    case "Tomato":
      buildTomato(rig, variant, mats, r);
      break;
    case "Sunflower":
      buildSunflower(rig, variant, mats, r);
      break;
    case "Pumpkin":
      buildPumpkin(rig, variant, mats, r);
      break;
    case "Carrot":
      buildCarrot(rig, variant, mats, r);
      break;
    default:
      buildGrassClump(rig, variant, mats, r);
  }
  return rig;
}

// ---------------------------------------------------------------------------
// Tomato: a staked vine with compound leaves and three trusses of fruit.
// ---------------------------------------------------------------------------
function buildTomato(rig: PlantRig, v: number, mats: FarmMaterials, r: () => number) {
  const lean = (v - 1) * 0.05;
  const stakeGeo = cached(`tomato-stake-${v}`, () => {
    const g = new THREE.CylinderGeometry(0.018, 0.018, 0.92, 12);
    g.translate(-0.07, 0.46, 0);
    return g;
  });
  rig.root.add(shadowed(new THREE.Mesh(stakeGeo, mats.stake)));

  const points: Vec3[] = [
    [0, 0, 0],
    [lean * 0.3, 0.3, 0.02],
    [lean, 0.6, -0.01],
    [lean * 1.2, 0.9, 0],
  ];
  const stem = new THREE.Mesh(stemGeo(`tomato-stem-${v}`, points, 0.016), mats.stem);
  addPart(rig, rig.root, shadowed(stem), { from: 0, to: 0.4, ease: ease.outQuad });
  const curve = curveOf(points);

  // Compound leaves: three leaflets each, spaced up the stem.
  const leafGeo = cached("tomato-leaflet", () => leafGeometry(0.15, 0.06, { serrate: 0.1, tipPower: 0.9 }, 0.03));
  for (let i = 0; i < 9; i++) {
    const f = 0.12 + i * 0.085;
    const p = curve.getPointAt(f);
    const group = new THREE.Group();
    const a = leafMesh(leafGeo, mats.leafPlant);
    a.rotation.z = -0.9;
    group.add(a);
    const b = leafMesh(leafGeo, mats.leafPlant);
    b.rotation.set(0.4, 0.5, -0.8);
    b.scale.setScalar(0.72);
    group.add(b);
    const c = leafMesh(leafGeo, mats.leafPlant);
    c.rotation.set(-0.4, -0.5, -0.7);
    c.scale.setScalar(0.66);
    group.add(c);
    addPart(rig, rig.root, group, {
      pos: [p.x, p.y, p.z],
      rot: [0, i * 2.4 + v + r() * 0.5, 0],
      from: 0.05 + i * 0.035,
      to: 0.4 + i * 0.035,
      fold: { rot: [-1.2, 0, 0] },
      flutter: 0.05,
      phase: i + r() * 3,
    });
  }

  // Fruit: three trusses, each with three tomatoes on a short stalk.
  const fruitMat = new THREE.MeshStandardMaterial({ color: mats.tomatoGreen.color.clone(), roughness: 0.4 });
  rig.owned.push(fruitMat);
  rig.colour = { mats: [fruitMat], green: new THREE.Color(0x7fb84d), ripe: new THREE.Color(0xd8321f) };
  const fruitGeo = cached(`tomato-fruit-${v}`, () => lumpy(0.042, 2, 0.06, v + 1));
  const calyxGeo = cached("tomato-calyx", () => {
    const pts: THREE.Vector2[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      const rr = i % 2 === 0 ? 0.04 : 0.018;
      pts.push(new THREE.Vector2(Math.cos(a) * rr, Math.sin(a) * rr));
    }
    const g = new THREE.ShapeGeometry(new THREE.Shape(pts), 1);
    g.rotateX(-Math.PI / 2);
    return g;
  });
  const stalkGeo = cached("tomato-stalk", () => {
    const g = new THREE.CylinderGeometry(0.006, 0.006, 0.16, 8);
    g.translate(0, 0.08, 0);
    return g;
  });
  for (const [k, f] of [0.42, 0.6, 0.78].entries()) {
    const p = curve.getPointAt(f);
    const truss = new THREE.Group();
    const stalk = shadowed(new THREE.Mesh(stalkGeo, mats.stem));
    stalk.rotation.z = -0.9;
    truss.add(stalk);
    const offsets: Vec3[] = [
      [0, 0.15, 0],
      [0.035, 0.13, 0.03],
      [-0.03, 0.13, -0.03],
    ];
    offsets.forEach((o) => {
      const [ox, oy, oz] = o;
      const fruit = shadowed(new THREE.Mesh(fruitGeo, fruitMat));
      fruit.scale.set(1, 0.85, 1);
      fruit.position.set(ox, oy, oz);
      truss.add(fruit);
      const calyx = new THREE.Mesh(calyxGeo, mats.stem);
      calyx.position.set(ox, oy + 0.034, oz);
      truss.add(calyx);
    });
    addPart(rig, rig.root, truss, {
      pos: [p.x, p.y, p.z],
      rot: [0, k * 2.1 + v, 0],
      from: 0.45 + k * 0.08,
      to: 0.9 + k * 0.05,
      ease: ease.outBack,
    });
  }
}

// ---------------------------------------------------------------------------
// Sunflower: a tall stalk with heart-shaped leaves and a head of petals and seeds.
// ---------------------------------------------------------------------------
function buildSunflower(rig: PlantRig, v: number, mats: FarmMaterials, _r: () => number) {
  const lean = (v - 1) * 0.07;
  const points: Vec3[] = [
    [0, 0, 0],
    [lean * 0.2, 0.35, 0.02],
    [lean * 0.7, 0.7, -0.02],
    [lean, 1.0, 0],
  ];
  const stem = new THREE.Mesh(stemGeo(`sun-stem-${v}`, points, 0.024, 32), mats.stem);
  addPart(rig, rig.root, shadowed(stem), { from: 0, to: 0.7, ease: ease.outCubic });
  const curve = curveOf(points);

  const leafGeo = cached("sun-leaf", () => leafGeometry(0.26, 0.18, { heart: true }, 0.06));
  for (let i = 0; i < 6; i++) {
    const f = 0.18 + i * 0.12;
    const p = curve.getPointAt(f);
    const leaf = leafMesh(leafGeo, mats.leafSoft);
    leaf.rotation.z = -0.8;
    addPart(rig, rig.root, leaf, {
      pos: [p.x, p.y, p.z],
      rot: [0, i * 2.1 + 0.4, 0],
      from: 0.06 + i * 0.07,
      to: 0.4 + i * 0.07,
      fold: { rot: [-1.3, 0, 0] },
      flutter: 0.04,
      phase: i,
    });
  }

  // The head: a seed disc, a ring of seeds in a spiral, and two rows of petals.
  const head = new THREE.Group();
  const top = curve.getPointAt(1);
  head.position.set(top.x, top.y, top.z);
  head.rotation.x = 0.25;
  rig.root.add(head);
  rig.head = head;

  const discGeo = cached("sun-disc", () => new THREE.CircleGeometry(0.14, 32));
  const disc = new THREE.Mesh(discGeo, mats.sunSeed);
  disc.position.z = 0.02;
  head.add(disc);

  const seedGeo = cached("sun-seed", () => new THREE.SphereGeometry(0.0085, 5, 4));
  const seeds = new THREE.InstancedMesh(seedGeo, mats.sunSeed, 200);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 200; i++) {
    const rad = 0.135 * Math.sqrt((i + 0.5) / 200);
    const a = i * 2.39996; // golden angle: the seeds pack in the spiral real flowers use
    m.makeTranslation(Math.cos(a) * rad, Math.sin(a) * rad, 0.012);
    seeds.setMatrixAt(i, m);
  }
  seeds.instanceMatrix.needsUpdate = true;
  head.add(seeds);
  rig.owned.push(seeds);

  const petalGeo = cached("sun-petal", () => leafGeometry(0.2, 0.065, { tipPower: 0.6 }));
  for (let ring = 0; ring < 2; ring++) {
    const count = 14;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + ring * 0.13;
      const petal = leafMesh(petalGeo, mats.sunPetal);
      const rad = 0.13 + ring * 0.03;
      addPart(rig, head, petal, {
        pos: [Math.cos(a) * rad, Math.sin(a) * rad, ring * 0.02],
        rot: [ring * 0.25, 0, a - Math.PI / 2],
        from: 0.66 + ring * 0.1 + i * 0.008,
        to: 0.9 + ring * 0.06 + i * 0.008,
        ease: ease.outBack,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Pumpkin: a vine running along the soil, lobed leaves and a ribbed fruit.
// ---------------------------------------------------------------------------
function buildPumpkin(rig: PlantRig, v: number, mats: FarmMaterials, _r: () => number) {
  const ribs = 7 + v;
  const vinePts: Vec3[] = [];
  for (let i = 0; i <= 6; i++) {
    const a = (i / 6) * TAU * 0.8 + v;
    const rad = 0.3 + 0.08 * Math.sin(i * 1.3);
    vinePts.push([Math.cos(a) * rad, 0.02, Math.sin(a) * rad]);
  }
  const vine = new THREE.Mesh(stemGeo(`pumpkin-vine-${v}`, vinePts, 0.012, 32), mats.pumpkinStem);
  addPart(rig, rig.root, shadowed(vine), { from: 0, to: 0.45, ease: ease.outCubic });

  const leafGeo = cached("pumpkin-leaf", () => radialLeafGeometry(0.2, 5, v * 0.7));
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + v * 0.4;
    const rad = 0.42 + (i % 2) * 0.1;
    const leaf = leafMesh(leafGeo, mats.leafPlant);
    leaf.rotation.x = -Math.PI / 2;
    addPart(rig, rig.root, leaf, {
      pos: [Math.cos(a) * rad, 0.03, Math.sin(a) * rad],
      rot: [0, -a + Math.PI / 2, 0],
      from: 0.05 + i * 0.08,
      to: 0.45 + i * 0.08,
      fold: { rot: [-1.0, 0, 0] },
      flutter: 0.03,
      phase: i,
    });
  }

  const bodyMat = new THREE.MeshStandardMaterial({ color: mats.pumpkinGreen.color.clone(), roughness: 0.65 });
  rig.owned.push(bodyMat);
  rig.colour = { mats: [bodyMat], green: new THREE.Color(0x6f9c3a), ripe: new THREE.Color(0xe8771e) };
  const bodyGeo = cached(`pumpkin-body-${v}`, () =>
    parametricGeometry(
      (u, t, out) => {
        const theta = u * TAU;
        const phi = t * Math.PI;
        const ribbed = 1 + 0.08 * Math.cos(theta * ribs) * Math.sin(phi);
        const radius = Math.pow(Math.sin(phi), 0.7) * 0.2 * ribbed;
        out.set(Math.cos(theta) * radius, 0.05 + (1 - Math.cos(phi)) * 0.06, Math.sin(theta) * radius);
      },
      48,
      24,
    ),
  );
  const body = shadowed(new THREE.Mesh(bodyGeo, bodyMat));
  addPart(rig, rig.root, body, { from: 0.45, to: 1, ease: ease.outBack });

  const stemGeoP = cached("pumpkin-stem", () => {
    const pts: Vec3[] = [
      [0, 0.1, 0],
      [0.02, 0.18, 0],
      [0.0, 0.22, 0.03],
      [-0.02, 0.25, 0.05],
    ];
    return new THREE.TubeGeometry(curveOf(pts), 12, 0.014, 6, false);
  });
  addPart(rig, rig.root, shadowed(new THREE.Mesh(stemGeoP, mats.pumpkinStem)), { from: 0.4, to: 0.9, ease: ease.outBack });
}

// ---------------------------------------------------------------------------
// Carrot: a feathery rosette of fronds, and a root that rises out of the soil.
// ---------------------------------------------------------------------------
function buildCarrot(rig: PlantRig, v: number, mats: FarmMaterials, r: () => number) {
  const rootGeo = cached(`carrot-root-${v}`, () =>
    parametricGeometry(
      (u, t, out) => {
        const theta = u * TAU;
        // Rounded shoulder at the top, a long taper to the tip, and fine ridges around the root.
        const shoulder = Math.sqrt(Math.max(0, 1 - Math.pow(1 - Math.min(t / 0.14, 1), 2)));
        const taper = Math.pow(1 - t, 0.85) * 0.09 + 0.004;
        const ridge = 1 + 0.06 * Math.cos(theta * 11) + 0.02 * Math.cos(theta * 23);
        const radius = taper * (0.35 + 0.65 * shoulder) * ridge;
        const bend = 0.025 * t * t;
        // The shoulder stays just above the soil; the rest of the root sits below it.
        out.set(Math.cos(theta) * radius + bend, 0.16 - t * 0.4, Math.sin(theta) * radius);
      },
      20,
      18,
    ),
  );
  // Double-sided: the root's top is open, so without this its inside wall disappears and it reads as a hoop.
  const rootMat = new THREE.MeshStandardMaterial({ color: mats.carrot.color.clone(), roughness: 0.6, side: THREE.DoubleSide });
  rig.owned.push(rootMat);
  rig.colour = { mats: [rootMat], green: new THREE.Color(0xe9f0c4), ripe: new THREE.Color(0xff8c2b) };
  const root = shadowed(new THREE.Mesh(rootGeo, rootMat));
  // The root starts below the soil and is pulled up as it grows.
  addPart(rig, rig.root, root, { from: 0, to: 0.6, ease: ease.outBack, fold: { pos: [0, -0.32, 0] } });

  const frondGeo = cached(`carrot-frond-${v}`, () => leafGeometry(0.34, 0.025, { tipPower: 1.2 }, 0.09));
  // The fronds need their own green tint: the shared leafSoft material is plain white.
  const frondMat = new THREE.MeshStandardMaterial({
    color: 0x4f9a33,
    map: mats.leafSoft.map,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    roughness: 0.75,
  });
  rig.owned.push(frondMat);
  const count = 14 + v * 2;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * TAU + r() * 0.3;
    const frond = leafMesh(frondGeo, frondMat);
    frond.rotation.z = -0.7 - r() * 0.45;
    addPart(rig, rig.root, frond, {
      pos: [0, 0.05, 0],
      rot: [0, a, 0],
      from: 0.1 + (i / count) * 0.2,
      to: 0.55 + (i / count) * 0.25,
      fold: { rot: [-1.2, 0, 0] },
      flutter: 0.06,
      phase: i * 0.7,
    });
  }
}

// ---------------------------------------------------------------------------
// Grass: a small tuft of blades, grown from a clump.
// ---------------------------------------------------------------------------
function buildGrassClump(rig: PlantRig, v: number, mats: FarmMaterials, r: () => number) {
  const bladeGeo = cached(`grass-blade-${v}`, () => leafGeometry(0.48, 0.022, { tipPower: 1.1 }, 0.12));
  for (let i = 0; i < 9; i++) {
    const blade = leafMesh(bladeGeo, mats.blade);
    blade.rotation.z = -0.2 - r() * 0.35;
    addPart(rig, rig.root, blade, {
      rot: [0, (i / 9) * TAU + r() * 0.5, 0],
      from: i * 0.04,
      to: 0.6 + i * 0.04,
      fold: { rot: [-1.2, 0, 0] },
      flutter: 0.1,
      phase: i,
    });
  }
}

/**
 * Moves a plant to its growth stage (0 = just planted, 1 = ripe), sways it in
 * the wind, and ripens its colour. Call once per frame.
 */
export function updatePlant(rig: PlantRig, growth: number, time: number, wind: number) {
  for (const p of rig.parts) {
    const k = clamp((growth - p.from) / Math.max(0.0001, p.to - p.from), 0, 1);
    const e = p.ease(k);
    const settled = clamp(e, 0, 1);
    p.obj.visible = k > 0;
    p.obj.scale.setScalar(Math.max(0.001, e));
    p.obj.position.set(
      p.restPos.x + p.foldPos.x * (1 - settled),
      p.restPos.y + p.foldPos.y * (1 - settled),
      p.restPos.z + p.foldPos.z * (1 - settled),
    );
    p.obj.rotation.set(
      p.restRot.x + p.foldRot.x * (1 - settled),
      p.restRot.y,
      p.restRot.z + p.foldRot.z * (1 - settled),
    );
    if (p.mesh && p.flutter && k >= 1) {
      const f = Math.sin(time * 1.7 + p.phase + rig.seed) * p.flutter * wind;
      p.mesh.rotation.x = f;
      p.mesh.rotation.z = f * 0.6;
    }
  }
  // Whole-plant sway, very slight, so the field never looks frozen.
  rig.root.rotation.z = Math.sin(time * 0.9 + rig.seed) * 0.016 * wind;
  rig.root.rotation.x = Math.sin(time * 0.7 + rig.seed * 2) * 0.01 * wind;

  if (rig.colour) {
    const ripe = clamp((growth - 0.75) / 0.25, 0, 1);
    for (const m of rig.colour.mats) m.color.copy(rig.colour.green).lerp(rig.colour.ripe, ripe);
  }
  if (rig.head) {
    // The head leans toward the light and turns slowly over the day.
    rig.head.rotation.set(0.25 + Math.sin(time * 0.31 + rig.seed) * 0.05, Math.sin(time * 0.11 + rig.seed) * 0.5, 0);
  }
}

/** Frees what this plant created on its own. Shared geometry and materials stay. */
export function disposePlant(rig: PlantRig) {
  for (const o of rig.owned) o.dispose();
  rig.owned.length = 0;
  rig.root.clear();
}
