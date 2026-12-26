// On-screen markers that show what the drone is doing and where: a focus ring
// under the working tile, and expanding ripples when a new action starts.
// Each action has its own colour, so a beginner can see at a glance whether
// the drone is planting, tilling, mowing or harvesting.
import * as THREE from "three";
import { clamp, ease } from "./anim";

export type MarkerAction = "move" | "plant" | "till" | "mow" | "harvest" | "idle";

const COLOUR: Record<MarkerAction, number> = {
  move: 0xffffff,
  plant: 0x9cf07a,
  till: 0xc9a06a,
  mow: 0x7fd44a,
  harvest: 0xffd76a,
  idle: 0x9fb4c7,
};

/** The colour of each crop, shared by the focus ring and the variable tag on the map. */
export const ENTITY_COLOUR: Record<string, number> = {
  None: 0x9fb4c7,
  Grass: 0x7bd34c,
  Carrot: 0xff9a3c,
  Tomato: 0xff4d4d,
  Sunflower: 0xffd23a,
  Pumpkin: 0xe8731e,
};

export function entityHex(variant: string): string {
  const c = ENTITY_COLOUR[variant] ?? 0xffffff;
  return `#${c.toString(16).padStart(6, "0")}`;
}

export function actionOf(action: string): MarkerAction {
  if (action.startsWith("move")) return "move";
  if (action.startsWith("plant")) return "plant";
  if (action.startsWith("till")) return "till";
  if (action.startsWith("mow")) return "mow";
  if (action.startsWith("harvest")) return "harvest";
  return "idle";
}

interface Ripple {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  alive: boolean;
}

const RIPPLES = 6;

export class TileMarkers {
  readonly group = new THREE.Group();
  private readonly focus: THREE.Mesh;
  private readonly focusMat: THREE.MeshBasicMaterial;
  private readonly ripples: Ripple[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private focusAge = 1;
  private lastAction: MarkerAction = "idle";

  constructor(scene: THREE.Scene) {
    const ringGeo = new THREE.RingGeometry(0.4, 0.5, 48);
    this.owned.push(ringGeo);
    this.focusMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false });
    this.focus = new THREE.Mesh(ringGeo, this.focusMat);
    this.focus.rotation.x = -Math.PI / 2;
    this.focus.position.y = 0.03;
    this.focus.visible = false;
    this.group.add(this.focus);
    this.owned.push(this.focusMat);

    const rippleGeo = new THREE.RingGeometry(0.46, 0.5, 40);
    this.owned.push(rippleGeo);
    for (let i = 0; i < RIPPLES; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false });
      const mesh = new THREE.Mesh(rippleGeo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = 0.04;
      mesh.visible = false;
      this.group.add(mesh);
      this.ripples.push({ mesh, mat, age: 0, life: 1, alive: false });
      this.owned.push(mat);
    }
    scene.add(this.group);
  }

  /**
   * Moves the focus ring to a tile. Its colour is the action's colour, unless
   * the code holds a crop: then it takes that crop's colour, so the player sees
   * which value the drone is working with.
   */
  point(x: number, z: number, action: string, tint?: number) {
    const kind = actionOf(action);
    this.focus.position.x = x;
    this.focus.position.z = z;
    this.focus.visible = true;
    if (kind !== this.lastAction) {
      this.lastAction = kind;
      this.focusAge = 0;
      this.spawnRipple(x, z, kind);
    }
    this.focusMat.color.set(tint ?? COLOUR[kind]);
  }

  hide() {
    this.focus.visible = false;
    this.lastAction = "idle";
  }

  private spawnRipple(x: number, z: number, kind: MarkerAction) {
    const slot = this.ripples.find((r) => !r.alive) ?? this.ripples[0];
    slot.alive = true;
    slot.age = 0;
    slot.life = kind === "mow" ? 0.9 : 0.7;
    slot.mesh.position.set(x, 0.04, z);
    slot.mesh.visible = true;
    slot.mat.color.set(COLOUR[kind]);
  }

  /** Animates the focus ring's entrance, its pulse, and every ripple. */
  update(dt: number, time: number) {
    this.focusAge = Math.min(1, this.focusAge + dt * 2.5);
    const pop = ease.outBack(this.focusAge);
    const pulse = 1 + 0.06 * Math.sin(time * 5);
    this.focus.scale.setScalar(Math.max(0.01, pop) * pulse);
    this.focusMat.opacity = 0.35 + 0.35 * clamp(this.focusAge, 0, 1);
    this.focus.rotation.z += dt * 0.6;

    for (const r of this.ripples) {
      if (!r.alive) continue;
      r.age += dt;
      const t = clamp(r.age / r.life, 0, 1);
      const grow = 0.4 + 1.6 * ease.outExpo(t);
      r.mesh.scale.setScalar(grow);
      r.mat.opacity = 0.85 * (1 - t);
      if (t >= 1) {
        r.alive = false;
        r.mesh.visible = false;
      }
    }
  }

  dispose() {
    this.owned.forEach((o) => o.dispose());
    this.group.clear();
  }
}
