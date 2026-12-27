import { useEffect, useRef, type RefObject } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Crop, Frame, GroundKind, ScopeVar, Season } from "../farm/world";
import { RIPEN_TICKS } from "../farm/world";
import type { HatId } from "../farm/messages";
import { approach, clamp, easeOutBack } from "../render/anim";
import { PALETTES, sharedMaterials, type FarmMaterials, type Palette } from "../render/materials";
import { buildPlant, disposePlant, updatePlant, type PlantRig } from "../render/plants";
import { buildNature, updateGrass, type Nature, type WindUniforms } from "../render/nature";
import { buildDrone, spinRotors, updateLeds, type DroneRig } from "../render/drone";
import { DEFAULT_FLIGHT, DroneDirector, type FlightSettings } from "../render/choreo";
import { Particles, createPlusSprite, type ParticleKind } from "../render/particles";
import { buildEnvironment, exposureFor, type Environment } from "../render/environment";
import { softDotTexture } from "../render/textures";
import {
  buildFence,
  buildFurrows,
  buildMeadow,
  buildPond,
  makeTerrain,
  updateFurrows,
  type Furrows,
  type Pond,
  type Terrain,
} from "../render/ground";
import { ENTITY_COLOUR, TileMarkers, entityHex } from "../render/markers";
import { CameraRig } from "../render/cinematic";
import { buildHat, bestHat, hatTilt } from "../render/hats";
import { buildWildlife, type Wildlife } from "../render/wildlife";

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
  /** Fewer grass blades, fewer leaves and no ambient particles, for slower computers. */
  fast?: boolean;
  /** The named values the code holds at this step, shown in the tag beside the drone. */
  vars?: ScopeVar[];
  /** How the drone flies: height, tilt, response, and whether the camera follows it. */
  flight?: FlightSettings;
}

type Kind = Crop["kind"];

interface CropView {
  kind: Kind;
  /** Tips over and shrinks when harvested. */
  holder: THREE.Group;
  rig: PlantRig;
  ring: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
  /** When this crop appeared; it pops in over the first moment. */
  bornAt: number;
}

interface Board {
  group: THREE.Group;
  tiles: THREE.Mesh[];
  tileGeo: THREE.BoxGeometry;
  tileSets: { grass: THREE.Material[]; soil: THREE.Material[]; water: THREE.Material[] };
  mats: FarmMaterials;
  nature: Nature;
  terrain: Terrain;
  furrows: Furrows;
  pond: Pond;
  /** Geometry and materials this board owns (meadow, fence, pond). */
  owned: { dispose(): void }[];
  crops: (CropView | null)[];
}

interface World {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  env: Environment;
  wind: WindUniforms;
  drone: DroneRig;
  director: DroneDirector;
  particles: Particles;
  plus: ReturnType<typeof createPlusSprite>;
  markers: TileMarkers;
  rig: CameraRig;
  wildlife: Wildlife;
  shadowBlob: THREE.Mesh;
  hatGroup: THREE.Group;
  hatKey: string;
  hatOwned: { dispose(): void }[];
  board: Board | null;
  boardKey: string;
  lastFrames: Frame[] | null;
  palette: Palette;
  pixelFast: boolean;
  rotorSpeed: number;
  ambient: { t: number };
  propWashAt: number;
  harvestPulse: number;
  fov: number;
  /** Where the view looks, pushed toward the far edge on short boards so the drone stays in frame. */
  frameZ: number;
  /** When the current frame started; the glide runs from here over frameMs. */
  changedAt: number;
  dispose: () => void;
}

const TILE = 0.94;
// Reused each frame, so the loop does not allocate vectors 60 times a second.
const tmpProject = new THREE.Vector3();
const tmpDesired = new THREE.Vector3();
const TAG_OFFSET_BUBBLE = new THREE.Vector3(0, 0.9, 0);
const TAG_OFFSET_TAG = new THREE.Vector3(0, 0.6, 0);
const CRUISE = 1.05;

// Board coordinates: tile (0,0) is at the back-left. The board is centred on the origin.
const worldX = (x: number, w: number) => x - (w - 1) / 2;
const worldZ = (y: number, h: number) => y - (h - 1) / 2;

/**
 * The farm is a real 3D scene: a meadow with a pond, a fenced board of tiles,
 * crops built from plant parts, trees with branches, and a modelled drone that
 * the director flies from frame to frame. Motion comes from springs, keyframes
 * and noise, so it modulates instead of moving on one fixed beat.
 */
export function FarmCanvas({ width, height, frames, frameIndex, frameMs, bubble, hats, season = "summer", fast = false, vars = [], flight = DEFAULT_FLIGHT }: Props) {
  const mount = useRef<HTMLDivElement>(null);
  const bubbleEl = useRef<HTMLDivElement>(null);
  const tagEl = useRef<HTMLDivElement>(null);
  const latest = useRef({ width, height, frames, frameIndex, frameMs, hats, season, fast, flight });
  latest.current = { width, height, frames, frameIndex, frameMs, hats, season, fast, flight };
  const world = useRef<World | null>(null);

  // Mount the 3D world once.
  useEffect(() => {
    const el = mount.current!;
    let alive = true;
    let raf = 0;
    let ro: ResizeObserver | null = null;
    let created: World | null = null;

    const start = () => {
      if (!alive) return;
      const w = createWorld();
      created = w;
      world.current = w;
      el.appendChild(w.renderer.domElement);

      const resize = () => {
        const cw = Math.max(1, el.clientWidth);
        const ch = Math.max(1, el.clientHeight);
        w.renderer.setSize(cw, ch, false);
        w.camera.aspect = cw / ch;
        w.camera.updateProjectionMatrix();
      };
      resize();
      ro = new ResizeObserver(resize);
      ro.observe(el);

      let last = performance.now();
      const loop = (now: number) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const s = latest.current;
        if (s.fast !== w.pixelFast) {
          w.pixelFast = s.fast;
          w.renderer.setPixelRatio(s.fast ? 1 : Math.min(window.devicePixelRatio || 1, 1.5));
          resize();
        }
        syncBoard(w, s, now);
        syncHats(w, s.hats);
        updateDrone(w, s, now, dt);
        updateEffects(w, s, now, dt);

        // The camera's own motion sits on top of the orbit controls: take it off, orbit, put it back.
        w.rig.before();
        w.controls.update();
        w.rig.after(dt, now);
        w.renderer.render(w.scene, w.camera);

        // Keep the speech bubble attached to the drone's screen position.
        const bubbleNode = bubbleEl.current;
        if (bubbleNode) {
          const p = tmpProject.copy(w.drone.root.position).add(TAG_OFFSET_BUBBLE).project(w.camera);
          const sx = ((p.x + 1) / 2) * el.clientWidth;
          const sy = ((1 - p.y) / 2) * el.clientHeight;
          bubbleNode.style.transform = `translate(${sx}px, ${sy}px) translate(-50%, -100%)`;
        }
        // The variable tag sits to the right of the drone, at the height of its head.
        const tagNode = tagEl.current;
        if (tagNode) {
          const p = tmpProject.copy(w.drone.root.position).add(TAG_OFFSET_TAG).project(w.camera);
          const sx = ((p.x + 1) / 2) * el.clientWidth;
          const sy = ((1 - p.y) / 2) * el.clientHeight;
          // Beside the drone on the right; flip to its left when the right side has no room.
          // Keep the whole tag inside the frame, even when the drone is at an edge.
          const tagW = tagNode.offsetWidth;
          const tagH = tagNode.offsetHeight;
          let tx = sx + 22 + tagW > el.clientWidth ? sx - 22 - tagW : sx + 22;
          tx = Math.min(Math.max(tx, 6), el.clientWidth - tagW - 6);
          const ty = Math.min(Math.max(sy, tagH / 2 + 6), el.clientHeight - tagH / 2 - 6);
          tagNode.style.transform = `translate(${tx}px, ${ty}px) translateY(-50%)`;
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    };

    start();

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      ro?.disconnect();
      created?.dispose();
      world.current = null;
    };
  }, []);

  // Each new step restarts the glide, throws particles and nudges the camera.
  useEffect(() => {
    const w = world.current;
    if (!w) return;
    w.changedAt = performance.now();
    const s = latest.current;
    spawnEffects(w, s.width, s.height, s.frames, s.frameIndex);
  }, [frameIndex, frames]);

  return (
    <div className="farm-3d" ref={mount}>
      <div className="bubble3d" ref={bubbleEl} hidden={!bubble}>
        <span className="bubble-pop" key={bubble}>{bubble}</span>
      </div>
      <VarTag vars={vars} tagRef={tagEl} />
    </div>
  );
}

/**
 * The drone's tag: the named values in the code, one row each. A row is keyed
 * by its name and value, so it re-mounts (and flashes) only when the value changes.
 */
function VarTag({ vars, tagRef }: { vars: ScopeVar[]; tagRef: RefObject<HTMLDivElement | null> }) {
  const shown = vars.slice(0, 6);
  return (
    <div className="var-tag" ref={tagRef}>
      <div className="var-title">drone</div>
      {shown.length === 0 ? (
        <div className="var-empty">no names yet: try let</div>
      ) : (
        shown.map((v) => (
          <div
            key={`${v.name}=${v.text}`}
            className={`var-row var-${v.tone}`}
            style={v.tone === "entity" && v.entity ? { ["--tone" as string]: entityHex(v.entity) } : undefined}
          >
            <span className="var-name">
              {v.mut ? "mut " : ""}
              {v.name}
            </span>
            <span className="var-type">{v.type}</span>
            <span className="var-val">{v.text}</span>
          </div>
        ))
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Scene construction
// ---------------------------------------------------------------------------

function createWorld(): World {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 160);
  camera.position.set(0, 7.5, 7);

  const env = buildEnvironment(scene, renderer, PALETTES.summer);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 3.5;
  controls.maxDistance = 18;
  controls.maxPolarAngle = Math.PI * 0.46;
  controls.target.set(0, 0, 0);

  const wind: WindUniforms = { uTime: { value: 0 }, uWind: { value: 1 } };
  const drone = buildDrone();
  scene.add(drone.root);

  const shadowBlob = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0x000000, map: softDotTexture(0.3), transparent: true, opacity: 0.4, depthWrite: false }),
  );
  shadowBlob.rotation.x = -Math.PI / 2;
  shadowBlob.position.y = 0.02;
  scene.add(shadowBlob);

  const hatGroup = new THREE.Group();
  drone.hatAnchor.add(hatGroup);

  const particles = new Particles(scene, 900);
  const plus = createPlusSprite(scene);
  const markers = new TileMarkers(scene);
  const wildlife = buildWildlife(5);
  scene.add(wildlife.group);

  const w: World = {
    renderer,
    scene,
    camera,
    controls,
    env,
    wind,
    drone,
    director: new DroneDirector(),
    particles,
    plus,
    markers,
    rig: new CameraRig(camera),
    wildlife,
    shadowBlob,
    hatGroup,
    hatKey: "",
    hatOwned: [],
    board: null,
    boardKey: "",
    lastFrames: null,
    palette: PALETTES.summer,
    pixelFast: false,
    rotorSpeed: 14,
    ambient: { t: 0 },
    propWashAt: 0,
    harvestPulse: 0,
    fov: 34,
    frameZ: 0,
    changedAt: performance.now(),
    dispose: () => {},
  };

  w.dispose = () => {
    controls.dispose();
    disposeBoard(w);
    drone.owned.forEach((o) => o.dispose());
    w.hatOwned.forEach((o) => o.dispose());
    particles.dispose();
    plus.dispose();
    markers.dispose();
    wildlife.owned.forEach((o) => o.dispose());
    env.dispose();
    shadowBlob.geometry.dispose();
    const blobMat = shadowBlob.material as THREE.MeshBasicMaterial;
    blobMat.map?.dispose();
    blobMat.dispose();
    renderer.dispose();
    renderer.domElement.remove();
  };
  return w;
}

function disposeBoard(w: World) {
  const board = w.board;
  if (!board) return;
  w.scene.remove(board.group);
  board.tileGeo.dispose();
  board.nature.owned.forEach((o) => o.dispose());
  board.nature.leaves.forEach((m) => m.dispose());
  if (board.nature.grass) board.nature.grass.mesh.geometry.dispose();
  board.furrows.owned.forEach((o) => o.dispose());
  board.furrows.mesh.dispose();
  board.pond.owned.forEach((o) => o.dispose());
  board.owned.forEach((o) => o.dispose());
  board.crops.forEach((c) => {
    if (!c) return;
    disposePlant(c.rig);
    c.ring.geometry.dispose();
    c.ringMat.dispose();
  });
  w.board = null;
}

function buildBoard(w: World, width: number, height: number, ground: GroundKind[], season: Season, fastMode: boolean) {
  disposeBoard(w);
  const p = PALETTES[season];
  w.palette = p;
  w.env.applyPalette(p);
  w.renderer.toneMappingExposure = exposureFor(p);
  w.rotorSpeed = 14;

  const tileX = (x: number) => worldX(x, width);
  const tileZ = (y: number) => worldZ(y, height);
  const terrain = makeTerrain(width, height);
  const mats = sharedMaterials(season);
  const group = new THREE.Group();
  const owned: { dispose(): void }[] = [];

  // The land: a sloping meadow, with a fence around the board.
  const meadow = buildMeadow(terrain, mats, terrain.plateau + 16);
  group.add(meadow.mesh);
  owned.push(...meadow.owned);
  const fence = buildFence(width, height, tileX, tileZ, (x, z) => terrain.height(x, z));
  group.add(fence.group);
  owned.push(...fence.owned);
  const pond = buildPond(terrain, p.skyTop, season, mats.rock);
  group.add(pond.group);

  // The tiles: grass on top, dirt on the sides, so they look like raised beds.
  const tileGeo = new THREE.BoxGeometry(TILE, 0.3, TILE);
  // BoxGeometry face order: +x, -x, +y (top), -y, +z, -z. Dirt shows on the sides, under grass and soil.
  // Water is a river: a glossy blue top over the same dirt sides.
  const waterTop = new THREE.MeshStandardMaterial({ color: 0x3d86b8, roughness: 0.12, metalness: 0.05 });
  owned.push(waterTop);
  const tileSets = {
    grass: [mats.dirt, mats.dirt, mats.grassTop, mats.dirt, mats.dirt, mats.dirt],
    soil: [mats.dirt, mats.dirt, mats.soilTop, mats.dirt, mats.dirt, mats.dirt],
    water: [mats.dirt, mats.dirt, waterTop, mats.dirt, mats.dirt, mats.dirt],
  };
  const tiles: THREE.Mesh[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const tile = new THREE.Mesh(tileGeo, tileSets.grass);
      tile.position.set(tileX(x), -0.15, tileZ(y));
      tile.receiveShadow = true;
      tile.castShadow = true;
      tile.userData.kind = "Grassland";
      group.add(tile);
      tiles.push(tile);
    }
  }
  const furrows = buildFurrows(width, height, mats, tileX, tileZ);
  group.add(furrows.mesh);

  const nature = buildNature(width, height, ground, mats, w.wind, fastMode, season, tileX, tileZ, terrain);
  group.add(nature.group);
  w.scene.add(group);
  w.board = { group, tiles, tileGeo, tileSets, mats, nature, terrain, furrows, pond, owned, crops: new Array(width * height).fill(null) };

  // Keep the sun's shadows tight around the board, so they stay sharp.
  const half = Math.max(width, height) * 0.6 + 4;
  const sc = w.env.sun.shadow.camera;
  Object.assign(sc, { left: -half, right: half, top: half, bottom: -half, near: 0.5, far: 50 });
  sc.updateProjectionMatrix();

  // Frame the whole board in view: a three-quarter view from about 38 degrees up.
  // Short boards need more room: the drone flies above the far edge, so pull back further.
  const shortBoard = Math.min(width, height) < 3;
  let dist = (Math.max(width, height) * 1.05 + 3.2) * (shortBoard ? 1.75 : 1.3);
  w.frameZ = shortBoard ? -1.1 : 0;
  // Fit the board: pull the camera back until all four corners of the board, at floor and at flight height,
  // sit inside the frame. This works for any board shape and any window size.
  const canvasEl = w.renderer.domElement;
  if (canvasEl.clientWidth && canvasEl.clientHeight) w.camera.aspect = canvasEl.clientWidth / canvasEl.clientHeight;
  w.camera.updateProjectionMatrix();
  const xs = [worldX(0, width) - TILE / 2, worldX(width - 1, width) + TILE / 2];
  const zs = [worldZ(0, height) - TILE / 2, worldZ(height - 1, height) + TILE / 2];
  const corners = xs.flatMap((x) => zs.flatMap((z) => [new THREE.Vector3(x, 0.3, z), new THREE.Vector3(x, 2.2, z)]));
  const probe = new THREE.Vector3();
  for (let i = 0; i < 80; i++) {
    w.camera.position.set(0, dist * 0.62, dist * 0.8);
    w.camera.lookAt(0, 0, w.frameZ);
    w.camera.updateMatrixWorld();
    const fits = corners.every((c) => {
      probe.copy(c).project(w.camera);
      return Math.abs(probe.x) <= 0.9 && Math.abs(probe.y) <= 0.9;
    });
    if (fits) break;
    dist *= 1.05;
  }
  // The orbit controls clamp the zoom, so allow the fitted distance (wide boards need more than the default).
  w.controls.maxDistance = Math.max(w.controls.maxDistance, dist * 1.15);
  w.controls.target.set(0, 0, w.frameZ);
  w.controls.update();
  w.rig.startIntro();
}

// ---------------------------------------------------------------------------
// Per-frame updates
// ---------------------------------------------------------------------------

interface Live {
  width: number;
  height: number;
  frames: Frame[];
  frameIndex: number;
  frameMs: number;
  season: Season;
  fast: boolean;
  flight: FlightSettings;
}

function syncBoard(w: World, s: Live, now: number) {
  // The hedge layout comes from the first frame, which holds the scenario's ground.
  const { width, height, frames, frameIndex } = s;
  const ground = frames[0]?.ground ?? [];
  const hedges = ground.map((g) => (g === "Hedge" ? "#" : ".")).join("");
  const key = `${width}x${height}:${s.season}:${hedges}:${s.fast ? "fast" : "full"}`;
  if (!w.board || w.boardKey !== key) {
    buildBoard(w, width, height, ground, s.season, s.fast);
    w.boardKey = key;
    w.lastFrames = null;
  }
  const board = w.board!;
  const frame = frames[frameIndex];
  if (!frame) return;
  const prev = frames[Math.max(0, frameIndex - 1)] ?? frame;

  // A new run brings new frames, so the blades and furrows must be rewritten once.
  if (frames !== w.lastFrames) {
    w.lastFrames = frames;
    if (board.nature.grass) board.nature.grass.shownKey = "";
    board.furrows.shownKey = "";
  }
  if (board.nature.grass) updateGrass(board.nature.grass, frame.ground, frame.grass, `${frameIndex}`);
  updateFurrows(board.furrows, frame.ground, `${frameIndex}`);

  // Ground: swap tile materials when a tile changes between grass and soil.
  for (let i = 0; i < board.tiles.length; i++) {
    const tile = board.tiles[i];
    const kind = frame.ground[i];
    if (tile.userData.kind !== kind) {
      tile.material = kind === "Water" ? board.tileSets.water : kind === "Soil" ? board.tileSets.soil : board.tileSets.grass;
      tile.userData.kind = kind;
    }
  }

  // Crops. A harvest tips the picked crop over during its step.
  const t = clamp((now - w.changedAt) / Math.max(1, s.frameMs), 0, 1);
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
      setCropView(w, board, i, shown, tick, flip, x, y, width, height, now);
    }
  }
}

function setCropView(
  w: World,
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
      removeCropView(board, current);
      board.crops[i] = null;
    }
    return;
  }
  let view = current;
  if (!view || view.kind !== crop.kind) {
    if (view) removeCropView(board, view);
    view = makeCropView(crop.kind, x, y, width, height, board, now);
    board.crops[i] = view;
  }
  const growth = clamp((tick - crop.plantedAt) / RIPEN_TICKS[crop.kind], 0, 1);
  const pop = view.bornAt ? easeOutBack(clamp((now - view.bornAt) / 450, 0, 1)) : 1;
  // Stages: a sprout that swells quickly at first, then slows as it matures.
  const size = (0.18 + 0.82 * (1 - Math.pow(1 - growth, 2))) * Math.max(0.001, pop);
  view.holder.scale.set(size, Math.max(0.02, size * flip), size);
  view.holder.rotation.set((1 - flip) * 1.2, 0, (1 - flip) * 0.2);
  updatePlant(view.rig, growth, now / 1000, w.palette.wind);
  const ripe = growth >= 1 && flip === 1;
  view.ring.visible = ripe;
  if (ripe) view.ringMat.opacity = 0.3 + 0.25 * Math.sin(now / 180);
}

function removeCropView(board: Board, view: CropView) {
  board.group.remove(view.holder);
  disposePlant(view.rig);
  view.ring.geometry.dispose();
  view.ringMat.dispose();
}

function makeCropView(kind: Kind, x: number, y: number, width: number, height: number, board: Board, now: number): CropView {
  const seed = (x * 7919 + y * 104729 + width * 13) >>> 0;
  const rig = buildPlant(kind, seed, board.mats);
  const holder = new THREE.Group();
  holder.position.set(worldX(x, width), 0, worldZ(y, height));
  holder.add(rig.root);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffc85a, transparent: true, opacity: 0.5, depthWrite: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.5, 40), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.012;
  ring.visible = false;
  holder.add(ring);
  board.group.add(holder);
  return { kind, holder, rig, ring, ringMat, bornAt: now };
}

function syncHats(w: World, hats: HatId[]) {
  const best = bestHat(hats);
  if (best === w.hatKey) return;
  w.hatKey = best;
  w.hatOwned.forEach((o) => o.dispose());
  w.hatOwned = [];
  w.hatGroup.clear();
  const hat = buildHat(best, w.hatOwned);
  hat.rotation.z = hatTilt(best);
  w.hatGroup.add(hat);
}

function updateDrone(w: World, s: Live, now: number, dt: number) {
  const frame = s.frames[s.frameIndex];
  if (!frame || !w.board) return;
  const pose = w.director.update({
    frames: s.frames,
    frameIndex: s.frameIndex,
    changedAt: w.changedAt,
    frameMs: s.frameMs,
    now,
    dt,
    toWorld: (x, y) => ({ x: worldX(x, s.width), z: worldZ(y, s.height) }),
    cruiseHeight: CRUISE,
    flight: s.flight,
  });

  const drone = w.drone.root;
  drone.position.set(pose.x, pose.y, pose.z);
  drone.rotation.set(pose.pitch, pose.yaw, pose.roll, "YXZ");
  // The gimbal cancels the body's tilt, so the lens stays where the director aims it.
  w.drone.gimbal.rotation.x = pose.gimbal - pose.pitch;

  w.rotorSpeed = approach(w.rotorSpeed, pose.rotorSpeed, 4, dt);
  spinRotors(w.drone, w.rotorSpeed, dt);
  updateLeds(w.drone, pose.mode, now / 1000);

  // The blob shadow stays on the ground under the drone and softens as it climbs.
  const alt = clamp(pose.y - 0.4, 0, 3);
  const shrink = clamp(1 - alt * 0.22, 0.45, 1);
  w.shadowBlob.position.set(pose.x, w.board.terrain.height(pose.x, pose.z) + 0.04, pose.z);
  w.shadowBlob.scale.set(0.7 * shrink, 0.7 * shrink, 1);
  (w.shadowBlob.material as THREE.MeshBasicMaterial).opacity = 0.2 + 0.25 * shrink;

  // The focus ring marks the tile the drone is working on, in the colour of its action.
  // The ring takes the colour of the last crop the code holds, if any.
  const held = [...frame.vars].reverse().find((v) => v.tone === "entity" && v.entity);
  const tint = held?.entity ? ENTITY_COLOUR[held.entity] : undefined;
  w.markers.point(worldX(frame.x, s.width), worldZ(frame.y, s.height), frame.action, tint);
  w.markers.update(dt, now / 1000);

  // Camera: lean a little toward the drone, and narrow the view for a moment on a harvest.
  // Follow mode keeps the drone in the middle of the view; otherwise the view leans a little toward it.
  const follow = s.flight.follow;
  // The view leans only a little toward the drone, so a drone at the far edge does not push the board out of frame.
  tmpDesired.set(pose.x * (follow ? 1 : 0.12), follow ? pose.y * 0.5 : 0, pose.z * (follow ? 1 : 0.12) + (follow ? 0 : w.frameZ));
  w.controls.target.lerp(tmpDesired, 1 - Math.exp(-dt * (follow ? 4 : 2)));
  const harvesting = frame.action.startsWith("harvest") && s.frameIndex > 0;
  w.harvestPulse = approach(w.harvestPulse, harvesting ? 1 : 0, 5, dt);
  w.fov = approach(w.fov, 34 - 2.5 * w.harvestPulse, 6, dt);
  if (Math.abs(w.camera.fov - w.fov) > 0.01) {
    w.camera.fov = w.fov;
    w.camera.updateProjectionMatrix();
  }

  // Shader time for the wind, the water, and the particle scale for the current viewport.
  w.wind.uTime.value = now / 1000;
  w.wind.uWind.value = w.palette.wind;
  w.env.update(dt);
  w.board.pond.update(now / 1000);
  const fovRad = (w.camera.fov * Math.PI) / 180;
  w.particles.setScale(w.renderer.domElement.height / (2 * Math.tan(fovRad / 2)));
  w.wildlife.update(now / 1000, dt, s.season);
}

function updateEffects(w: World, s: Live, now: number, dt: number) {
  if (!s.fast) {
    const kind: ParticleKind = w.palette.ambient === "petal" ? "petal" : w.palette.ambient === "leaf" ? "leaf" : w.palette.ambient === "snow" ? "snow" : "mote";
    const rate = kind === "snow" ? 5 : kind === "mote" ? 1.4 : 1.1;
    const half = Math.max(s.width, s.height) * 0.55 + 2;
    w.particles.ambient(kind, half, rate, dt, w.ambient);
  }
  w.particles.update(dt, now / 1000);
  w.plus.update(dt);

  // Dust blown down by the propellers while the drone works close to the crop.
  const pos = w.drone.root.position;
  if (now - w.propWashAt > 260 && w.rotorSpeed > 20 && pos.y < 1.0) {
    w.propWashAt = now;
    w.particles.emit("dust", new THREE.Vector3(pos.x, 0.06, pos.z), s.fast ? 2 : 4, 0.5, 1.1, 0xc9b088, 0.15);
  }
}

// ---------------------------------------------------------------------------
// Particles, the "+1", and camera nudges, on each new step
// ---------------------------------------------------------------------------

function spawnEffects(w: World, width: number, height: number, frames: Frame[], frameIndex: number) {
  const frame = frames[frameIndex];
  if (!frame || frameIndex === 0 || !w.board) return;
  const prev = frames[frameIndex - 1];
  const terrainAt = (x: number, y: number) => w.board!.terrain.height(worldX(x, width), worldZ(y, height));
  const at = (x: number, y: number, h: number) => new THREE.Vector3(worldX(x, width), terrainAt(x, y) + h, worldZ(y, height));
  const fx = w.particles;
  const act = frame.action;

  if (act.startsWith("move")) {
    fx.emit("dust", at(prev.x, prev.y, 0.08), 8, 0.7, 1.0, 0xd8c39a, 0.14);
  } else if (act.startsWith("till")) {
    fx.emit("soil", at(frame.x, frame.y, 0.14), 16, 1.5, 0.9, 0x6b4426, 0.07);
    fx.emit("dust", at(frame.x, frame.y, 0.1), 8, 0.6, 1.2, 0xb99a6a, 0.16);
    w.rig.kick(0.06);
  } else if (act.startsWith("plant")) {
    fx.emit("spark", at(frame.x, frame.y, 0.3), 12, 0.8, 0.9, 0x9cf07a, 0.05);
    w.rig.kick(0.04);
  } else if (act.startsWith("mow")) {
    fx.emit("clipping", at(frame.x, frame.y, 0.15), 24, 1.0, 1.3, 0x5fb83c, 0.05);
    fx.emit("dust", at(frame.x, frame.y, 0.08), 6, 0.5, 1.0, 0xc9b088, 0.14);
    w.rig.kick(0.05);
  } else if (act.startsWith("harvest")) {
    const kind = prev.crops[frame.y * width + frame.x]?.kind;
    if (kind === "Sunflower") fx.emit("petal", at(frame.x, frame.y, 0.7), 14, 1.1, 1.4, 0xffd23a, 0.08);
    fx.emit("spark", at(frame.x, frame.y, 0.5), 16, 1.2, 0.9, 0xffd76a, 0.05);
    if (frame.harvested > prev.harvested) {
      w.plus.show(at(frame.x, frame.y, 0.8));
      w.rig.kick(0.35);
    }
  }
}
