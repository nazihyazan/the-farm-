import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Crop, Frame, GroundKind, Season } from "../farm/world";
import { RIPEN_TICKS } from "../farm/world";
import type { HatId } from "../farm/messages";
import { loadFarmModels, type FarmModels } from "./models";

// Models from Blender. Set once loaded; until then, or if loading fails, the scene uses simple shapes.
let FARM_MODELS: FarmModels | null = null;

interface Props {
  width: number;
  height: number;
  frames: Frame[];
  frameIndex: number;
  /** Time the playback spends on one frame; movement is tweened over it. */
  frameMs: number;
  bubble?: string;
  hats: HatId[];
  season?: Season;
  /** Fewer grass blades and a lower pixel ratio, for slower computers. */
  fast?: boolean;
}

type Kind = Crop["kind"];

interface CropView {
  kind: Kind;
  group: THREE.Group;
  ring: THREE.Mesh;
  rootMat?: THREE.MeshStandardMaterial;
  disposables: { dispose(): void }[];
  /** When this crop appeared; it pops in over the first moment. 0 means it is already grown. */
  bornAt: number;
}

interface Board {
  w: number;
  h: number;
  tiles: THREE.Mesh[];
  crops: (CropView | null)[];
  soilMats: THREE.Material[];
  grassMats: THREE.Material[];
  hedgeMats: THREE.Material[];
  /** Extra materials owned by the board (trees, grass) that must be disposed with it. */
  extraMats: THREE.Material[];
  grass: GrassField | null;
  group: THREE.Group;
}

/** One blade of grass. Blades sway in the wind and hide under soil and hedges. */
interface Blade {
  tile: number;
  x: number;
  z: number;
  yaw: number;
  height: number;
  phase: number;
}

interface GrassField {
  mesh: THREE.InstancedMesh;
  blades: Blade[];
}

// Colours for each season. Only the look changes; the rules are the same.
interface Palette {
  grassTop: number;
  grassSide: number;
  soilTop: number;
  soilSide: number;
  hedgeTop: number;
  hedgeSide: number;
  sky: number;
  ground: number;
  sun: number;
  sunPower: number;
}

const PALETTES: Record<Season, Palette> = {
  spring: { grassTop: 0x9ede6e, grassSide: 0x5f9e3f, soilTop: 0x8a5a33, soilSide: 0x55351d, hedgeTop: 0x6fd06a, hedgeSide: 0x3a8a3e, sky: 0xe8fbff, ground: 0x4a3a20, sun: 0xfff4d6, sunPower: 1.7 },
  summer: { grassTop: 0x5aa64c, grassSide: 0x34642c, soilTop: 0x7a4f2c, soilSide: 0x4a2e18, hedgeTop: 0x2f7d32, hedgeSide: 0x1b4d1f, sky: 0xdfeeff, ground: 0x3a2a18, sun: 0xfff1d6, sunPower: 1.6 },
  autumn: { grassTop: 0xb99a3e, grassSide: 0x6e5a22, soilTop: 0x6e4424, soilSide: 0x432813, hedgeTop: 0xc4592c, hedgeSide: 0x7a2e16, sky: 0xffe2bd, ground: 0x3d2a14, sun: 0xffd08a, sunPower: 1.5 },
  winter: { grassTop: 0xeef6fa, grassSide: 0xa9bccb, soilTop: 0x6b5a4c, soilSide: 0x40352b, hedgeTop: 0xf6fcff, hedgeSide: 0x2f5f4a, sky: 0xcfe6ff, ground: 0x6d7d8c, sun: 0xdfeeff, sunPower: 1.2 },
};

const MAX_PARTICLES = 260;

interface Fx {
  points: THREE.Points;
  pos: Float32Array;
  col: Float32Array;
  vel: Float32Array;
  life: Float32Array;
  max: Float32Array;
  base: Float32Array;
  posAttr: THREE.BufferAttribute;
  colAttr: THREE.BufferAttribute;
  plus: THREE.Sprite;
  plusMat: THREE.SpriteMaterial;
  plusLife: number;
}

interface World {
  renderer: THREE.WebGLRenderer;
  hemi: THREE.HemisphereLight;
  sun: THREE.DirectionalLight;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  board: Board | null;
  boardKey: string;
  drone: THREE.Object3D;
  rotors: THREE.Object3D[];
  rotorAngle: number;
  rotorSpeed: number;
  droneYaw: number;
  /** The fast-mode setting last applied to the renderer. */
  pixelFast: boolean;
  shadow: THREE.Mesh;
  hatGroup: THREE.Group;
  hatKey: string;
  fx: Fx;
  /** When the current frame started; the glide runs from here over frameMs. */
  changedAt: number;
  dispose: () => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Overshoots a little past 1 and settles: a springy "pop". */
const easeOutBack = (t: number) => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
};
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// Board coordinates: tile (0,0) is at the back-left. The board is centred on the origin.
const worldX = (x: number, w: number) => x - (w - 1) / 2;
const worldZ = (y: number, h: number) => y - (h - 1) / 2;

// The farm is a real 3D scene: tiles with thickness, crops that grow, a drone
// that glides and hops, particles and a "+1". The camera orbits with the mouse.
export function FarmCanvas({ width, height, frames, frameIndex, frameMs, bubble, hats, season = "summer", fast = false }: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const bubbleEl = useRef<HTMLDivElement>(null);
  const latest = useRef({ width, height, frames, frameIndex, frameMs, hats, season, fast });
  latest.current = { width, height, frames, frameIndex, frameMs, hats, season, fast };
  const world = useRef<World | null>(null);
  const [ready, setReady] = useState(FARM_MODELS !== null);

  // Load the Blender models first. A failed load leaves the simple shapes in place.
  useEffect(() => {
    if (FARM_MODELS) return;
    let alive = true;
    loadFarmModels()
      .then((m) => {
        FARM_MODELS = m;
      })
      .catch((err) => console.warn("farm models did not load, using simple shapes", err))
      .finally(() => {
        if (alive) setReady(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Mount the 3D world once the models are ready.
  useEffect(() => {
    if (!ready) return;
    const el = mount.current!;
    const w = createWorld(el);
    world.current = w;
    let raf = 0;
    let last = performance.now();

    const resize = () => {
      const cw = Math.max(1, el.clientWidth);
      const ch = Math.max(1, el.clientHeight);
      w.renderer.setSize(cw, ch, false);
      w.camera.aspect = cw / ch;
      w.camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = latest.current;
      if (s.fast !== w.pixelFast) {
        w.pixelFast = s.fast;
        w.renderer.setPixelRatio(s.fast ? 1 : Math.min(window.devicePixelRatio || 1, 2));
        resize();
      }
      syncBoard(w, s.width, s.height, s.frames, s.frameIndex, s.frameMs, now, s.season, s.fast);
      syncHats(w, s.hats);
      updateDrone(w, s, now, dt);
      updateFx(w.fx, dt);
      w.controls.update();
      w.renderer.render(w.scene, w.camera);

      // Keep the speech bubble attached to the drone's screen position.
      const bubbleNode = bubbleEl.current;
      if (bubbleNode && w.drone) {
        const p = w.drone.position.clone().add(new THREE.Vector3(0, 0.9, 0)).project(w.camera);
        const sx = (p.x + 1) / 2 * el.clientWidth;
        const sy = (1 - p.y) / 2 * el.clientHeight;
        bubbleNode.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)`;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      w.dispose();
      world.current = null;
    };
  }, [ready]);

  // Each new step restarts the glide and throws particles.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    w.changedAt = performance.now();
    spawnEffects(w, latest.current.width, latest.current.height, latest.current.frames, latest.current.frameIndex);
  }, [frameIndex, frames]);

  return (
    <div className="farm-3d" ref={mount}>
      <div className="bubble3d" ref={bubbleEl} hidden={!bubble}>
        {bubble}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Scene construction
// ---------------------------------------------------------------------------

function createWorld(el: HTMLDivElement): World {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  el.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  camera.position.set(0, 7.5, 7);

  const hemi = new THREE.HemisphereLight(0xdfeeff, 0x3a2a18, 1.0);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 1.6);
  sun.position.set(4, 9, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
  sun.shadow.bias = -0.0008;
  scene.add(sun);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 3.5;
  controls.maxDistance = 16;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.target.set(0, 0, 0);

  const drone = FARM_MODELS ? FARM_MODELS.drone.clone(true) : new THREE.Group();
  const rotors: THREE.Object3D[] = [];
  if (FARM_MODELS) {
    drone.traverse((o) => {
      if (o.name.startsWith("Prop_")) rotors.push(o);
    });
  }
  // Simple drone shapes, used only when the Blender model did not load.
  if (!FARM_MODELS) {
  // Quadcopter: carbon-fibre X frame, white shell, motors with props, a gimbal camera and skids.
  const carbon = new THREE.MeshStandardMaterial({ color: 0x1d2228, roughness: 0.35, metalness: 0.2 });
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xeef1f4, roughness: 0.4, metalness: 0.05 });
  const alu = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.3, metalness: 0.8 });
  const propMat = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.5 });
  const discMat = new THREE.MeshBasicMaterial({ color: 0xdfe8f2, transparent: true, opacity: 0.16, depthWrite: false });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b1a2a, roughness: 0.05, metalness: 0.6 });

  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.035, 0.3), carbon);
  plate.castShadow = true;
  drone.add(plate);
  const battery = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.07, 0.15), carbon);
  battery.position.y = 0.05;
  drone.add(battery);
  const shell = new THREE.Mesh(new THREE.SphereGeometry(0.17, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2), shellMat);
  shell.scale.set(1, 0.42, 1);
  shell.position.y = 0.075;
  shell.castShadow = true;
  drone.add(shell);
  // Gimbal camera hanging under the nose, with a glowing status ring.
  const gimbal = new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 12), carbon);
  gimbal.position.set(0, -0.1, 0.2);
  drone.add(gimbal);
  const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.03, 18), glass);
  lens.rotation.x = Math.PI / 2;
  lens.position.set(0, -0.1, 0.275);
  drone.add(lens);
  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(0.042, 0.008, 8, 22),
    new THREE.MeshStandardMaterial({ color: 0x7ddcff, emissive: 0x2a7fa8, emissiveIntensity: 0.9 }),
  );
  ring.position.set(0, -0.1, 0.262);
  drone.add(ring);
  // Carbon arms in an X, each ending in a motor.
  const motorPos: [number, number][] = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
  for (const angle of [Math.PI / 4, -Math.PI / 4]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.03, 1.0), carbon);
    arm.rotation.y = angle;
    arm.castShadow = true;
    drone.add(arm);
  }
  const navColours = [0x2bff6a, 0xff3b3b, 0xffffff, 0xffffff]; // front-left green, front-right red, rear white
  const navOrder: [number, number][] = [[-1, 1], [1, 1], [-1, -1], [1, -1]];
  motorPos.forEach(([sx, sz]) => {
    const px = sx * 0.354;
    const pz = sz * 0.354;
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.07, 18), alu);
    motor.position.set(px, 0.05, pz);
    motor.castShadow = true;
    drone.add(motor);
    const prop = new THREE.Group();
    prop.position.set(px, 0.11, pz);
    for (const a of [0, Math.PI / 2]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.008, 0.045), propMat);
      blade.rotation.y = a;
      prop.add(blade);
    }
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.23, 28), discMat);
    disc.rotation.x = -Math.PI / 2;
    prop.add(disc);
    drone.add(prop);
    rotors.push(prop);
    const idx = navOrder.findIndex(([ax, az]) => ax === sx && az === sz);
    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 10, 8),
      new THREE.MeshStandardMaterial({ color: navColours[idx], emissive: navColours[idx], emissiveIntensity: 1.2 }),
    );
    led.position.set(px, 0.09, pz);
    drone.add(led);
  });
  // Landing skids.
  for (const sz of [-0.2, 0.2]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 8), carbon);
    skid.rotation.z = Math.PI / 2;
    skid.position.set(0, -0.14, sz);
    drone.add(skid);
    for (const sx of [-0.2, 0.2]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.1, 6), carbon);
      leg.position.set(sx, -0.09, sz);
      drone.add(leg);
    }
  }
  }
  const hatGroup = new THREE.Group();
  hatGroup.position.set(0, 0.16, 0);
  drone.add(hatGroup);
  scene.add(drone);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.42, 28),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  scene.add(shadow);

  const fx = createFx(scene);

  const dispose = () => {
    controls.dispose();
    renderer.dispose();
    renderer.domElement.remove();
    fx.points.geometry.dispose();
    (fx.points.material as THREE.Material).dispose();
    fx.plusMat.map?.dispose();
    fx.plusMat.dispose();
  };

  return {
    renderer,
    hemi,
    sun,
    scene,
    camera,
    controls,
    board: null,
    boardKey: "",
    drone,
    rotors,
    rotorAngle: 0,
    rotorSpeed: 14,
    droneYaw: 0,
    pixelFast: false,
    shadow,
    hatGroup,
    hatKey: "",
    fx,
    changedAt: performance.now(),
    dispose,
  };
}

function createFx(scene: THREE.Scene): Fx {
  const pos = new Float32Array(MAX_PARTICLES * 3);
  const col = new Float32Array(MAX_PARTICLES * 3);
  const posAttr = new THREE.BufferAttribute(pos, 3);
  const colAttr = new THREE.BufferAttribute(col, 3);
  for (let i = 0; i < MAX_PARTICLES; i++) pos[i * 3 + 1] = -100; // hidden until spawned
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", posAttr);
  geo.setAttribute("color", colAttr);
  const points = new THREE.Points(
    geo,
    new THREE.PointsMaterial({
      size: 0.12,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  scene.add(points);

  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const g = canvas.getContext("2d")!;
  g.font = "bold 96px system-ui, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 10;
  g.strokeStyle = "#3a2600";
  g.strokeText("+1", 128, 66);
  g.fillStyle = "#ffd76a";
  g.fillText("+1", 128, 66);
  const plusMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false });
  const plus = new THREE.Sprite(plusMat);
  plus.scale.set(0.9, 0.45, 1);
  plus.visible = false;
  scene.add(plus);

  return {
    points,
    pos,
    col,
    vel: new Float32Array(MAX_PARTICLES * 3),
    life: new Float32Array(MAX_PARTICLES),
    max: new Float32Array(MAX_PARTICLES).fill(1),
    base: new Float32Array(MAX_PARTICLES * 3),
    posAttr,
    colAttr,
    plus,
    plusMat,
    plusLife: 99,
  };
}

function tileMaterials(top: number, side: number): THREE.MeshStandardMaterial[] {
  const sideMat = new THREE.MeshStandardMaterial({ color: side, roughness: 0.95 });
  const topMat = new THREE.MeshStandardMaterial({ color: top, roughness: 0.9 });
  // BoxGeometry face order: +x, -x, +y (top), -y, +z, -z.
  return [sideMat, sideMat, topMat, sideMat, sideMat, sideMat];
}

function buildBoard(w: World, width: number, height: number, ground: GroundKind[], season: Season, fast: boolean) {
  const p = PALETTES[season];
  w.hemi.color.setHex(p.sky);
  w.hemi.groundColor.setHex(p.ground);
  w.sun.color.setHex(p.sun);
  w.sun.intensity = p.sunPower;
  if (w.board) {
    w.scene.remove(w.board.group);
    w.board.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    [...w.board.soilMats, ...w.board.grassMats, ...w.board.hedgeMats, ...w.board.extraMats].forEach((m) => {
      (m as THREE.Material).dispose();
    });
    w.board.crops.forEach((c) => c && disposeCrop(c));
  }
  const group = new THREE.Group();
  const tileGeo = new THREE.BoxGeometry(0.94, 0.3, 0.94);
  const soilMats = tileMaterials(p.soilTop, p.soilSide);
  const grassMats = tileMaterials(p.grassTop, p.grassSide);
  const hedgeMats = tileMaterials(p.hedgeTop, p.hedgeSide);
  const tiles: THREE.Mesh[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tile = new THREE.Mesh(tileGeo, grassMats);
      tile.position.set(worldX(x, width), -0.15, worldZ(y, height));
      tile.receiveShadow = true;
      tile.castShadow = true;
      tile.userData.soil = false;
      group.add(tile);
      tiles.push(tile);
    }
  }
  // Hedges are leafy bushes on their tile. They never change during a run.
  const leafMats = leafPalette(p);
  const extraMats: THREE.Material[] = [...leafMats.mats, leafMats.trunk];
  const rand = rng(7 + width * 31 + height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (ground[y * width + x] !== "Hedge") continue;
      group.add(makeBush(worldX(x, width), worldZ(y, height), leafMats, rand));
    }
  }
  addTrees(group, width, height, leafMats, rand);
  const grass = buildGrass(group, width, height, p, rand, fast);
  extraMats.push(grass.mesh.material as THREE.Material);
  w.scene.add(group);
  w.board = {
    w: width,
    h: height,
    tiles,
    crops: new Array(width * height).fill(null),
    soilMats,
    grassMats,
    hedgeMats,
    extraMats,
    grass,
    group,
  };

  // Frame the whole board in view.
  // A three-quarter view from about 38 degrees up, so the field reads as 3D.
  const dist = (Math.max(width, height) * 1.05 + 3.2) * 1.12;
  w.camera.position.set(0, dist * 0.62, dist * 0.8);
  w.controls.target.set(0, 0, 0);
  w.controls.update();
}

// ---------------------------------------------------------------------------
// Nature: leafy bushes, trees and swaying grass
// ---------------------------------------------------------------------------

/** Small seeded random numbers, so every render of a map looks the same. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface LeafPalette {
  mats: THREE.MeshStandardMaterial[];
  trunk: THREE.MeshStandardMaterial;
  leafGeo: THREE.BufferGeometry;
}

function leafPalette(p: Palette): LeafPalette {
  const base = new THREE.Color(p.hedgeTop);
  const dark = new THREE.Color(p.hedgeSide);
  const mats = [0, 0.5, 1].map(
    (t) => new THREE.MeshStandardMaterial({ color: base.clone().lerp(dark, t * 0.35), roughness: 0.75, flatShading: true }),
  );
  return {
    mats,
    trunk: new THREE.MeshStandardMaterial({ color: 0x6b4a2b, roughness: 0.9 }),
    leafGeo: new THREE.IcosahedronGeometry(0.2, 1),
  };
}

/** A hedge: a dark base block topped with a cluster of leaves. */
/** A copy of a Blender model whose leaves take a colour from the season. */
function dressModel(model: THREE.Object3D, leaves: LeafPalette, rand: () => number): THREE.Object3D {
  const copy = model.clone(true);
  copy.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = true;
    if (o.material instanceof THREE.Material && o.material.name === "Leaves") {
      o.material = leaves.mats[Math.floor(rand() * leaves.mats.length)];
    } else if (o.material instanceof THREE.Material && o.material.name === "Trunk") {
      o.material = leaves.trunk;
    }
  });
  return copy;
}

function makeBush(x: number, z: number, leaves: LeafPalette, rand: () => number): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  if (FARM_MODELS) {
    g.add(dressModel(FARM_MODELS.bush, leaves, rand));
    return g;
  }
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.3, 0.86), leaves.trunk);
  base.position.y = 0.12;
  base.castShadow = true;
  g.add(base);
  for (let i = 0; i < 16; i++) {
    const leaf = new THREE.Mesh(leaves.leafGeo, leaves.mats[Math.floor(rand() * leaves.mats.length)]);
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * 0.36;
    leaf.position.set(Math.cos(a) * r, 0.38 + rand() * 0.36, Math.sin(a) * r);
    leaf.scale.setScalar(0.7 + rand() * 0.6);
    leaf.rotation.set(rand() * 3, rand() * 3, rand() * 3);
    leaf.castShadow = true;
    g.add(leaf);
  }
  return g;
}

/** Trees stand around the edge of the map, outside the tiles. */
function addTrees(group: THREE.Group, width: number, height: number, leaves: LeafPalette, rand: () => number) {
  const trunkGeo = new THREE.CylinderGeometry(0.06, 0.09, 0.8, 8);
  trunkGeo.translate(0, 0.4, 0);
  const radius = Math.max(width, height) * 0.5 + 1.5;
  const count = Math.max(8, Math.round((width + height) * 1.2));
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + rand() * 0.35;
    const r = radius + rand() * 0.9;
    const tree = new THREE.Group();
    tree.position.set(Math.cos(angle) * r, 0, Math.sin(angle) * r);
    tree.scale.setScalar(0.85 + rand() * 0.5);
    tree.rotation.y = rand() * Math.PI;
    if (FARM_MODELS) {
      tree.add(dressModel(FARM_MODELS.tree, leaves, rand));
      group.add(tree);
      continue;
    }
    const trunk = new THREE.Mesh(trunkGeo, leaves.trunk);
    trunk.castShadow = true;
    tree.add(trunk);
    for (let j = 0; j < 22; j++) {
      const leaf = new THREE.Mesh(leaves.leafGeo, leaves.mats[Math.floor(rand() * leaves.mats.length)]);
      const a = rand() * Math.PI * 2;
      const lr = Math.sqrt(rand()) * 0.55;
      leaf.position.set(Math.cos(a) * lr, 1.05 + rand() * 0.6 - lr * 0.4, Math.sin(a) * lr);
      leaf.scale.set(0.8 + rand() * 0.5, 0.7 + rand() * 0.4, 0.8 + rand() * 0.5);
      leaf.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      leaf.castShadow = true;
      tree.add(leaf);
    }
    group.add(tree);
  }
}

/** Thin blades of grass on every tile, drawn as one instanced mesh. */
function buildGrass(group: THREE.Group, width: number, height: number, p: Palette, rand: () => number, fast: boolean): GrassField {
  // A tuft model holds several blades, so fewer tufts cover a tile. Tufts are scaled up to full height.
  const perTile = FARM_MODELS ? (fast ? 6 : 14) : fast ? 14 : 40;
  const heightScale = FARM_MODELS ? 2.6 : 1;
  const blades: Blade[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tile = y * width + x;
      for (let k = 0; k < perTile; k++) {
        blades.push({
          tile,
          x: worldX(x, width) + (rand() - 0.5) * 0.86,
          z: worldZ(y, height) + (rand() - 0.5) * 0.86,
          yaw: rand() * Math.PI * 2,
          height: (0.55 + rand() * 0.9) * heightScale,
          phase: rand() * Math.PI * 2,
        });
      }
    }
  }
  let geo: THREE.BufferGeometry;
  if (FARM_MODELS) {
    geo = FARM_MODELS.tuft;
  } else {
    geo = new THREE.ConeGeometry(0.02, 0.22, 3);
    geo.translate(0, 0.11, 0);
  }
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide });
  const mesh = new THREE.InstancedMesh(geo, mat, blades.length);
  const light = new THREE.Color(p.grassTop);
  const dark = new THREE.Color(p.grassSide);
  const tint = new THREE.Color();
  blades.forEach((_, i) => {
    tint.copy(dark).lerp(light, rand());
    mesh.setColorAt(i, tint);
  });
  mesh.receiveShadow = true;
  group.add(mesh);
  return { mesh, blades };
}

const grassMatrix = new THREE.Matrix4();
const grassQuat = new THREE.Quaternion();
const grassEuler = new THREE.Euler();
const grassPos = new THREE.Vector3();
const grassScale = new THREE.Vector3();

/** Sway the blades with a slow wind wave. Hidden blades get zero scale. */
function updateGrass(field: GrassField, ground: GroundKind[], grass: number[], now: number) {
  const t = now / 1000;
  field.blades.forEach((b, i) => {
    const grows = ground[b.tile] === "Grassland";
    // Freshly cut grass is stubble; it grows back to full height over time.
    const cut = 0.2 + 0.8 * (grass[b.tile] ?? 1);
    const wind = Math.sin(t * 1.6 + b.phase + b.x * 1.3 + b.z * 0.9) * 0.22 + Math.sin(t * 0.7 + b.x * 2.1) * 0.08;
    grassEuler.set(wind * 0.8, b.yaw, wind);
    grassQuat.setFromEuler(grassEuler);
    grassPos.set(b.x, 0, b.z);
    const h = grows ? b.height * cut : 0;
    grassScale.set(1, h, 1);
    grassMatrix.compose(grassPos, grassQuat, grassScale);
    field.mesh.setMatrixAt(i, grassMatrix);
  });
  field.mesh.instanceMatrix.needsUpdate = true;
}

function makeCrop(kind: Kind, x: number, z: number): CropView {
  const group = new THREE.Group();
  group.position.set(x, 0, z);
  const disposables: { dispose(): void }[] = [];
  let rootMat: THREE.MeshStandardMaterial | undefined;
  if (kind === "Tomato") {
    // A staked vine with three red fruit.
    const stakeMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3c, roughness: 0.9 });
    const vineMat = new THREE.MeshStandardMaterial({ color: 0x3f9e43, roughness: 0.8 });
    const fruitMat = new THREE.MeshStandardMaterial({ color: 0xe0392b, roughness: 0.35 });
    const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.75, 8), stakeMat);
    stake.position.y = 0.38;
    stake.castShadow = true;
    group.add(stake);
    const bush = new THREE.Mesh(new THREE.SphereGeometry(0.2, 14, 10), vineMat);
    bush.scale.set(1, 0.8, 1);
    bush.position.y = 0.45;
    bush.castShadow = true;
    group.add(bush);
    for (const [dx, dy, dz] of [[0.14, 0.3, 0.08], [-0.12, 0.4, -0.1], [0.04, 0.62, 0.12]]) {
      const fruit = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 10), fruitMat);
      fruit.position.set(dx, dy, dz);
      fruit.userData.fruit = true;
      fruit.castShadow = true;
      group.add(fruit);
      disposables.push(fruit.geometry);
    }
    disposables.push(stake.geometry, bush.geometry, stakeMat, vineMat, fruitMat);
  } else if (kind === "Sunflower") {
    // Tall stalk with a big face of petals.
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x4f9a3a, roughness: 0.8 });
    const petalMat = new THREE.MeshStandardMaterial({ color: 0xffd23a, roughness: 0.5 });
    const seedMat = new THREE.MeshStandardMaterial({ color: 0x6b3f1d, roughness: 0.9 });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.0, 8), stemMat);
    stem.position.y = 0.5;
    stem.castShadow = true;
    group.add(stem);
    const head = new THREE.Group();
    head.position.y = 1.02;
    head.userData.fruit = true; // the flower opens last
    group.add(head);
    const petalGeo = new THREE.SphereGeometry(0.1, 10, 8);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const petal = new THREE.Mesh(petalGeo, petalMat);
      petal.scale.set(0.45, 1.6, 0.25);
      petal.position.set(Math.cos(a) * 0.19, Math.sin(a) * 0.19, 0);
      petal.rotation.z = a - Math.PI / 2;
      petal.castShadow = true;
      head.add(petal);
    }
    const center = new THREE.Mesh(new THREE.CircleGeometry(0.13, 24), seedMat);
    center.position.z = 0.02;
    head.add(center);
    disposables.push(stem.geometry, petalGeo, center.geometry, stemMat, petalMat, seedMat);
  } else if (kind === "Pumpkin") {
    // A squat orange pumpkin with ribs and a curly stem.
    const pumpMat = new THREE.MeshStandardMaterial({ color: 0xe8771e, roughness: 0.65 });
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x5a7a2a, roughness: 0.8 });
    const ribGeo = new THREE.SphereGeometry(0.2, 16, 12);
    for (const dx of [-0.1, 0, 0.1]) {
      const rib = new THREE.Mesh(ribGeo, pumpMat);
      rib.scale.set(0.55, 0.7, 0.55);
      rib.position.set(dx, 0.16, 0);
      rib.userData.fruit = true; // the pumpkin swells last
      rib.castShadow = true;
      group.add(rib);
    }
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.12, 8), stemMat);
    stem.position.set(0, 0.36, 0);
    group.add(stem);
    disposables.push(ribGeo, stem.geometry, pumpMat, stemMat);
  } else if (kind === "Carrot") {
    rootMat = new THREE.MeshStandardMaterial({ color: 0xb9d98a, roughness: 0.7 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4bb543, roughness: 0.8 });
    const root = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.42, 12), rootMat);
    root.rotation.x = Math.PI; // point the tip down into the soil
    root.position.y = 0.24;
    root.castShadow = true;
    group.add(root);
    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), leafMat);
      leaf.scale.set(0.55, 1.5, 0.45);
      leaf.position.set(side * 0.08, 0.6, 0);
      leaf.rotation.z = side * 0.35;
      leaf.castShadow = true;
      group.add(leaf);
      disposables.push(leaf.geometry);
    }
    disposables.push(root.geometry, rootMat, leafMat);
  } else {
    const grassMat = new THREE.MeshStandardMaterial({ color: 0x7fd46a, roughness: 0.8 });
    for (const dx of [-0.13, 0, 0.13]) {
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), grassMat);
      tuft.position.set(dx, 0.14, 0);
      tuft.castShadow = true;
      group.add(tuft);
    }
    disposables.push(grassMat);
  }
  // Remember each growing part's full size, so growth can scale it up from nothing.
  for (const child of group.children) {
    if (child.userData.fruit) child.userData.fullScale = child.scale.clone();
  }
  // Pulsing gold ring under a crop that can be harvested.
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffc85a, transparent: true, opacity: 0.5, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.012;
  ring.visible = false;
  group.add(ring);
  disposables.push(ring.geometry, ringMat);
  return { kind, group, ring, rootMat, disposables, bornAt: 0 };
}

function disposeCrop(c: CropView) {
  c.disposables.forEach((d) => d.dispose());
}

// ---------------------------------------------------------------------------
// Per-frame updates
// ---------------------------------------------------------------------------

function syncBoard(
  w: World,
  width: number,
  height: number,
  frames: Frame[],
  frameIndex: number,
  frameMs: number,
  now: number,
  season: Season,
  fast: boolean,
) {
  // The hedge layout comes from the first frame, which holds the scenario's ground.
  const ground = frames[0]?.ground ?? [];
  const hedges = ground.map((g) => (g === "Hedge" ? "#" : ".")).join("");
  const key = `${width}x${height}:${season}:${hedges}:${fast ? "fast" : "full"}`;
  if (!w.board || w.boardKey !== key) {
    buildBoard(w, width, height, ground, season, fast);
    w.boardKey = key;
  }
  const board = w.board!;
  const frame = frames[frameIndex];
  if (!frame) return;
  const prev = frames[Math.max(0, frameIndex - 1)] ?? frame;
  const t = clamp((now - w.changedAt) / Math.max(1, frameMs), 0, 1);

  // Grass sways every frame; blades on soil or hedges stay hidden.
  if (board.grass) updateGrass(board.grass, frame.ground, frame.grass, now);

  // Ground: swap tile materials when a tile changes between grass and soil.
  for (let i = 0; i < board.tiles.length; i++) {
    const tile = board.tiles[i];
    const soil = frame.ground[i] === "Soil";
    if (tile.userData.soil !== soil) {
      tile.material = soil ? board.soilMats : board.grassMats;
      tile.userData.soil = soil;
    }
  }

  // Crops. A harvest flips the picked crop away during its tween.
  const harvesting = frame.action.startsWith("harvest") && frameIndex > 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const isDroneTile = frame.x === x && frame.y === y;
      const curCrop = frame.crops[i];
      const prevCrop = prev.crops[i];
      let shown: Crop | null = curCrop;
      let tick = frame.tick;
      let flip = 1;
      if (harvesting && isDroneTile && prevCrop && !curCrop) {
        shown = prevCrop;
        tick = prev.tick;
        flip = Math.max(0.05, Math.cos((t * Math.PI) / 2));
      }
      setCropView(board, i, shown, tick, flip, x, y, width, height, now);
    }
  }
}

function setCropView(
  board: Board,
  i: number,
  crop: Crop | null,
  tick: number,
  flip: number,
  x: number,
  y: number,
  width: number,
  height: number,
  now: number,
) {
  const current = board.crops[i];
  if (!crop) {
    if (current) {
      board.group.remove(current.group);
      disposeCrop(current);
      board.crops[i] = null;
    }
    return;
  }
  let view = current;
  if (!view || view.kind !== crop.kind) {
    if (view) {
      board.group.remove(view.group);
      disposeCrop(view);
    }
    view = makeCrop(crop.kind, worldX(x, width), worldZ(y, height));
    view.bornAt = now; // the crop pops in when it appears
    board.group.add(view.group);
    board.crops[i] = view;
  }
  const growth = clamp((tick - crop.plantedAt) / RIPEN_TICKS[crop.kind], 0, 1);
  // Stages: a sprout that swells quickly at first, then slows as it matures.
  const pop = view.bornAt ? easeOutBack(clamp((now - view.bornAt) / 450, 0, 1)) : 1;
  const s = (0.18 + 0.82 * (1 - Math.pow(1 - growth, 2))) * Math.max(0.001, pop);
  view.group.scale.set(s, Math.max(0.05, s * flip), s);
  // Fruit, flowers and pumpkin bulk appear only in the second half of growth.
  const late = clamp((growth - 0.5) / 0.5, 0, 1);
  for (const child of view.group.children) {
    if (!child.userData.fullScale) continue;
    const full = child.userData.fullScale as THREE.Vector3;
    child.scale.set(full.x * late + 1e-4, full.y * late + 1e-4, full.z * late + 1e-4);
  }
  const ripe = growth >= 1;
  view.ring.visible = ripe && flip === 1;
  if (view.ring.visible) {
    (view.ring.material as THREE.MeshBasicMaterial).opacity = 0.3 + 0.25 * Math.sin(now / 180);
  }
  if (view.rootMat) view.rootMat.color.set(ripe ? 0xff8c2b : 0xb9d98a);
}

function syncHats(w: World, hats: HatId[]) {
  const best = (["straw", "chef", "top"] as HatId[]).find((h) => hats.includes(h)) ?? "";
  if (best === w.hatKey) return;
  w.hatKey = best;
  w.hatGroup.clear();
  const dark = new THREE.MeshStandardMaterial({ color: 0x15151a, roughness: 0.5 });
  const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6 });
  const straw = new THREE.MeshStandardMaterial({ color: 0xe8c35a, roughness: 0.9 });
  if (best === "top") {
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.28, 18), dark);
    crown.position.y = 0.14;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 18), dark);
    brim.position.y = 0.02;
    w.hatGroup.add(crown, brim);
  } else if (best === "chef") {
    for (const [dx, dy] of [[-0.09, 0.12], [0, 0.18], [0.09, 0.12]]) {
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 10), white);
      puff.position.set(dx, dy, 0);
      w.hatGroup.add(puff);
    }
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 16), white);
    band.position.y = 0.02;
    w.hatGroup.add(band);
  } else if (best === "straw") {
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.16, 0.1, 18), straw);
    crown.position.y = 0.06;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.035, 22), straw);
    brim.position.y = 0.01;
    w.hatGroup.add(crown, brim);
  }
}

function updateDrone(
  w: World,
  s: { width: number; height: number; frames: Frame[]; frameIndex: number; frameMs: number },
  now: number,
  dt: number,
) {
  const frame = s.frames[s.frameIndex];
  if (!frame || !w.board) return;
  const prev = s.frames[Math.max(0, s.frameIndex - 1)] ?? frame;
  const t = clamp((now - w.changedAt) / Math.max(1, s.frameMs), 0, 1);
  const moving = frame.action.startsWith("move") && s.frameIndex > 0;
  const jump = Math.abs(frame.x - prev.x) > 1 || Math.abs(frame.y - prev.y) > 1;
  const glide = moving && !jump;
  const e = glide ? easeInOutCubic(t) : 1;
  const gx = glide ? prev.x + (frame.x - prev.x) * e : frame.x;
  const gy = glide ? prev.y + (frame.y - prev.y) * e : frame.y;
  // `arc` rises and falls across one step: the drone lifts off, flies, and settles.
  const arc = glide ? Math.sin(Math.PI * t) : 0;
  const hop = arc * 0.3;
  const bob = Math.sin(now / 420) * 0.03;

  // Working actions: the drone drops toward the crop (or the grass when mowing).
  const mowing = frame.action.startsWith("mow") && s.frameIndex > 0;
  const working =
    s.frameIndex > 0 && (mowing || frame.action.startsWith("harvest") || frame.action.startsWith("plant") || frame.action.startsWith("till"));
  const dip = working ? Math.sin(Math.PI * t) * (mowing ? 0.42 : 0.28) : 0;
  // Mowing sweeps side to side across the tile, like a real mower pass.
  const sweep = mowing ? Math.sin(t * Math.PI * 4) * 0.12 : 0;

  // Turn to face the way the drone is flying, the short way round.
  if (glide) {
    const target = Math.atan2(frame.x - prev.x, frame.y - prev.y);
    const diff = Math.atan2(Math.sin(target - w.droneYaw), Math.cos(target - w.droneYaw));
    w.droneYaw += diff * Math.min(1, dt * 7);
  }

  w.drone.position.set(worldX(gx, s.width) + sweep, 1.05 + hop + bob - dip, worldZ(gy, s.height));
  // Pitch forward when speeding up, bank into turns, roll a little during a mow pass.
  w.drone.rotation.order = "YXZ";
  w.drone.rotation.set(arc * 0.16, w.droneYaw, sweep * 0.25);

  // Propellers spin up for flying and slow when hovering.
  const targetSpeed = glide ? 42 : working ? 24 : 14;
  w.rotorSpeed += (targetSpeed - w.rotorSpeed) * Math.min(1, dt * 4);
  w.rotorAngle += dt * w.rotorSpeed;
  for (const r of w.rotors) r.rotation.y = w.rotorAngle;

  w.shadow.position.set(w.drone.position.x, 0.02, w.drone.position.z);
  const shrink = 1 - clamp((hop + dip) / 0.9, 0, 0.5);
  w.shadow.scale.set(shrink, shrink, 1);
}

// ---------------------------------------------------------------------------
// Particles and the "+1"
// ---------------------------------------------------------------------------

function spawnEffects(w: World, width: number, height: number, frames: Frame[], frameIndex: number) {
  const frame = frames[frameIndex];
  if (!frame || frameIndex === 0) return;
  const prev = frames[frameIndex - 1];
  const fx = w.fx;
  const at = (x: number, y: number) => new THREE.Vector3(worldX(x, width), 0.3, worldZ(y, height));

  const emit = (p: THREE.Vector3, count: number, color: [number, number, number], speed: number, life: number) => {
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      if (fx.life[i] < fx.max[i]) continue; // slot is still alive
      const a = Math.random() * Math.PI * 2;
      const up = 0.4 + Math.random() * 0.8;
      fx.pos[i * 3] = p.x;
      fx.pos[i * 3 + 1] = p.y;
      fx.pos[i * 3 + 2] = p.z;
      fx.vel[i * 3] = Math.cos(a) * speed * (0.5 + Math.random() * 0.6);
      fx.vel[i * 3 + 1] = speed * up;
      fx.vel[i * 3 + 2] = Math.sin(a) * speed * (0.5 + Math.random() * 0.6);
      fx.base[i * 3] = color[0];
      fx.base[i * 3 + 1] = color[1];
      fx.base[i * 3 + 2] = color[2];
      fx.life[i] = 0;
      fx.max[i] = life * (0.8 + Math.random() * 0.4);
      spawned++;
    }
  };

  if (frame.action.startsWith("move")) emit(at(prev.x, prev.y), 12, [0.8, 0.7, 0.5], 1.1, 0.8);
  else if (frame.action.startsWith("till")) emit(at(frame.x, frame.y), 16, [0.55, 0.36, 0.2], 0.9, 0.7);
  else if (frame.action.startsWith("plant")) emit(at(frame.x, frame.y), 14, [0.55, 1.0, 0.45], 0.7, 1.0);
  else if (frame.action.startsWith("mow")) emit(at(frame.x, frame.y), 18, [0.45, 0.9, 0.3], 0.8, 0.9);
  else if (frame.action.startsWith("harvest")) {
    emit(at(frame.x, frame.y), 22, [1.0, 0.85, 0.4], 1.3, 0.9);
    if (frame.harvested > prev.harvested) {
      const p = at(frame.x, frame.y);
      fx.plus.position.set(p.x, p.y + 0.8, p.z);
      fx.plusLife = 0;
    }
  }
}

function updateFx(fx: Fx, dt: number) {
  for (let i = 0; i < MAX_PARTICLES; i++) {
    if (fx.life[i] < fx.max[i]) {
      fx.life[i] += dt;
      const f = 1 - fx.life[i] / fx.max[i];
      fx.vel[i * 3 + 1] -= 2.2 * dt;
      fx.pos[i * 3] += fx.vel[i * 3] * dt;
      fx.pos[i * 3 + 1] += fx.vel[i * 3 + 1] * dt;
      fx.pos[i * 3 + 2] += fx.vel[i * 3 + 2] * dt;
      fx.col[i * 3] = fx.base[i * 3] * f;
      fx.col[i * 3 + 1] = fx.base[i * 3 + 1] * f;
      fx.col[i * 3 + 2] = fx.base[i * 3 + 2] * f;
    } else if (fx.pos[i * 3 + 1] > -50) {
      fx.pos[i * 3 + 1] = -100;
      fx.col[i * 3] = fx.col[i * 3 + 1] = fx.col[i * 3 + 2] = 0;
    }
  }
  fx.posAttr.needsUpdate = true;
  fx.colAttr.needsUpdate = true;

  if (fx.plusLife < 1.1) {
    fx.plusLife += dt;
    fx.plus.position.y += dt * 0.6;
    fx.plusMat.opacity = 1 - fx.plusLife / 1.1;
    fx.plus.visible = true;
  } else {
    fx.plus.visible = false;
  }
}
