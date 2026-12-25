// The farm the drone works on. Every action the program calls changes this
// world and records a frame, so the dashboard can replay what the code did.

export type Direction = "North" | "East" | "South" | "West";
export type GroundKind = "Grassland" | "Soil" | "Hedge";

/** The look of a map. Changes colours only, never the rules. */
export type Season = "spring" | "summer" | "autumn" | "winter";
export type CropKind = "None" | "Grass" | "Carrot" | "Tomato" | "Sunflower" | "Pumpkin";

export interface Crop {
  kind: Exclude<CropKind, "None">;
  plantedAt: number;
}

export interface EnumValue {
  enumName: string;
  variant: string;
}

export interface Frame {
  action: string;
  line: number;
  tick: number;
  x: number;
  y: number;
  ground: GroundKind[];
  crops: (Crop | null)[];
  harvested: number;
  note?: string; // short message such as "harvested carrot"
}

export interface Scenario {
  width: number;
  height: number;
  season?: Season; // default summer
  start?: [number, number];
  ground?: GroundKind[][]; // rows of ground, default all Grassland
  crops?: { x: number; y: number; kind: Crop["kind"]; plantedAt?: number }[];
}

export interface Stats {
  moves: number;
  tills: number;
  plants: number;
  harvests: number;
  waits: number;
}

// Ticks from planting until a crop can be harvested. Slow crops pay more.
export const RIPEN_TICKS: Record<Crop["kind"], number> = {
  Grass: 2,
  Carrot: 3,
  Tomato: 3,
  Sunflower: 5,
  Pumpkin: 6,
};
export const MAX_ACTIONS = 1500;

/** A runtime error raised by the farm (shown as a panic in the output). */
export class FarmError extends Error {}

const ENUM_VARIANTS: Record<string, string[]> = {
  Direction: ["North", "East", "South", "West"],
  Entity: ["None", "Grass", "Carrot", "Tomato", "Sunflower", "Pumpkin"],
  GroundType: ["Grassland", "Soil", "Hedge"],
};

export function enumVariants(enumName: string): string[] | undefined {
  return ENUM_VARIANTS[enumName];
}

export class Farm {
  readonly width: number;
  readonly height: number;
  x: number;
  y: number;
  tick = 0;
  harvested = 0;
  stats: Stats = { moves: 0, tills: 0, plants: 0, harvests: 0, waits: 0 };
  ground: GroundKind[][];
  crops: (Crop | null)[][];
  frames: Frame[] = [];
  currentLine = 1;
  private actionCount = 0;

  constructor(scenario: Scenario) {
    this.width = scenario.width;
    this.height = scenario.height;
    [this.x, this.y] = scenario.start ?? [0, 0];
    this.ground = Array.from({ length: this.height }, (_, y) =>
      Array.from({ length: this.width }, (_, x) => scenario.ground?.[y]?.[x] ?? "Grassland"),
    );
    this.crops = Array.from({ length: this.height }, () => Array.from({ length: this.width }, () => null));
    for (const c of scenario.crops ?? []) {
      this.crops[c.y][c.x] = { kind: c.kind, plantedAt: c.plantedAt ?? 0 };
    }
    this.record("start", "start");
    this.frames[0].line = 0;
  }

  // ---- helpers ----
  private idx(): [number, number] {
    return [this.x, this.y];
  }
  private ripe(c: Crop): boolean {
    return this.tick - c.plantedAt >= RIPEN_TICKS[c.kind];
  }
  private spend(name: string, ticks = 1): void {
    this.actionCount++;
    if (this.actionCount > MAX_ACTIONS) {
      throw new FarmError(`the shift is over: the drone used more than ${MAX_ACTIONS} actions`);
    }
    this.tick += ticks;
    this.record(name, name);
  }
  private record(action: string, note?: string): void {
    this.frames.push({
      action,
      line: this.currentLine,
      tick: this.tick,
      x: this.x,
      y: this.y,
      ground: this.ground.flat(),
      crops: this.crops.flat(),
      harvested: this.harvested,
      note,
    });
  }

  // ---- actions (advance time) ----
  /** The tile one step in `dir` from the drone (the field wraps at its edges). */
  private neighbour(dir: string): [number, number] {
    if (dir === "North") return [this.x, (this.y - 1 + this.height) % this.height];
    if (dir === "South") return [this.x, (this.y + 1) % this.height];
    if (dir === "East") return [(this.x + 1) % this.width, this.y];
    return [(this.x - 1 + this.width) % this.width, this.y];
  }

  moveDir(d: EnumValue): void {
    const dir = d.variant;
    if (d.enumName !== "Direction") throw new FarmError("move_dir expects a Direction");
    const [nx, ny] = this.neighbour(dir);
    if (this.ground[ny][nx] === "Hedge") {
      throw new FarmError("a hedge is in the way: check can_move() before you move");
    }
    this.x = nx;
    this.y = ny;
    this.stats.moves++;
    this.spend(`move ${dir}`);
  }

  till(): void {
    const [x, y] = this.idx();
    if (this.crops[y][x]) throw new FarmError("cannot till a tile that has a crop on it");
    this.ground[y][x] = "Soil";
    this.stats.tills++;
    this.spend("till", 1);
  }

  plant(e: EnumValue): void {
    const [x, y] = this.idx();
    if (e.variant === "None") throw new FarmError("plant needs a crop, for example Entity::Carrot or Entity::Pumpkin");
    if (this.ground[y][x] !== "Soil") throw new FarmError("plant needs Soil: call till() on this tile first");
    if (this.crops[y][x]) throw new FarmError("this tile already has a crop");
    this.crops[y][x] = { kind: e.variant as Crop["kind"], plantedAt: this.tick };
    this.stats.plants++;
    this.spend(`plant ${e.variant}`);
  }

  harvest(): void {
    const [x, y] = this.idx();
    const c = this.crops[y][x];
    if (!c) throw new FarmError("nothing to harvest on this tile");
    if (!this.ripe(c)) throw new FarmError("the crop is not ripe yet: check can_harvest() first");
    this.crops[y][x] = null;
    this.harvested++;
    this.stats.harvests++;
    this.spend(`harvest ${c.kind}`);
  }

  wait(): void {
    this.stats.waits++;
    this.spend("wait");
  }

  // ---- sensors (free, no time) ----
  /** Sensor: true when the next tile in `d` is open (not a hedge). */
  canMove(d: EnumValue): boolean {
    if (d.enumName !== "Direction") throw new FarmError("can_move expects a Direction");
    const [nx, ny] = this.neighbour(d.variant);
    return this.ground[ny][nx] !== "Hedge";
  }
  canHarvest(): boolean {
    const [x, y] = this.idx();
    const c = this.crops[y][x];
    return !!c && this.ripe(c);
  }
  posX(): number {
    return this.x;
  }
  posY(): number {
    return this.y;
  }
  groundType(): EnumValue {
    const [x, y] = this.idx();
    return { enumName: "GroundType", variant: this.ground[y][x] };
  }
  entityType(): EnumValue {
    const [x, y] = this.idx();
    const c = this.crops[y][x];
    return { enumName: "Entity", variant: c ? c.kind : "None" };
  }
  getTick(): number {
    return this.tick;
  }
  getHarvested(): number {
    return this.harvested;
  }

  cropAt(x: number, y: number): Crop | null {
    return this.crops[y]?.[x] ?? null;
  }
  groundAt(x: number, y: number): GroundKind | undefined {
    return this.ground[y]?.[x];
  }
}
