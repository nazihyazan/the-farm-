// Carry-over: when a lesson is finished, its farm is saved. A lesson marked
// `carry` starts from that saved farm, so the drone keeps its place, the ground
// keeps its tilled soil, and crops keep growing from where they were.
import type { Crop, Farm, GroundKind, Scenario } from "./world";

export const CARRY_KEY = "rustfarm-carry-v1";

export interface CarryState {
  width: number;
  height: number;
  x: number;
  y: number;
  ground: GroundKind[][];
  /** plantedAt is stored relative to the end of the lesson, so ripening carries on. */
  crops: { x: number; y: number; kind: Crop["kind"]; plantedAt: number }[];
}

/** Saves the finished farm. Crop timers are made relative to its last tick. */
export function carryFrom(farm: Farm): CarryState {
  const crops: CarryState["crops"] = [];
  for (let y = 0; y < farm.height; y++) {
    for (let x = 0; x < farm.width; x++) {
      const c = farm.crops[y][x];
      if (c) crops.push({ x, y, kind: c.kind, plantedAt: c.plantedAt - farm.tick });
    }
  }
  return {
    width: farm.width,
    height: farm.height,
    x: farm.x,
    y: farm.y,
    ground: farm.ground.map((row) => [...row]),
    crops,
  };
}

/** The scenario a carry lesson runs on: the saved farm, or the lesson's own when nothing is saved or the size differs. */
export function scenarioWithCarry(base: Scenario, saved: CarryState | null): Scenario {
  if (!saved || saved.width !== base.width || saved.height !== base.height) return base;
  return {
    ...base,
    start: [saved.x, saved.y],
    ground: saved.ground.map((row) => [...row]),
    crops: saved.crops.map((c) => ({ ...c })),
  };
}
