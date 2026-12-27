// The farm the drone works on. Every action the program calls changes this
// world and records a frame, so the dashboard can replay what the code did.

export type Direction = "North" | "East" | "South" | "West";
/** Water is a river: the drone can fly over it, but nothing can be tilled or grown on it. */
export type GroundKind = "Grassland" | "Soil" | "Hedge" | "Water";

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

/** One named value the code holds at a step, shown live on the map. */
export interface ScopeVar {
  name: string;
  mut: boolean;
  /** The Rust-style type, such as int, bool, Entity or &str. */
  type: string;
  /** The value as the player reads it: 3, true, Carrot, "text". */
  text: string;
  /** Picks the colour: number, flag, text, entity, enum, range or unit. */
  tone: "number" | "flag" | "text" | "entity" | "enum" | "range" | "unit";
  /** For Entity values, the variant name (Carrot, Tomato...). */
  entity?: string;
}

export interface Frame {
  action: string;
  line: number;
  tick: number;
  x: number;
  y: number;
  ground: GroundKind[];
  crops: (Crop | null)[];
  /** Grass height per tile, 0 (bare or freshly cut) to 1 (full height). */
  grass: number[];
  harvested: number;
  /** The named values the code holds at this step. */
  vars: ScopeVar[];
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
/** How much grass grows back on each tick (1 is full height). */
export const GRASS_PER_TICK = 0.03;

/** A runtime error raised by the farm (shown as a panic in the output). */
export class FarmError extends Error {}

const ENUM_VARIANTS: Record<string, string[]> = {
  Direction: ["North", "East", "South", "West"],
  Entity: ["None", "Grass", "Carrot", "Tomato", "Sunflower", "Pumpkin"],
  GroundType: ["Grassland", "Soil", "Hedge", "Water"],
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
  /** Grass height per tile, 0 to 1. Grass grows back with time and is cut by mow(). */
  grass: number[][];
  frames: Frame[] = [];
  currentLine = 1;
  /** Set by the evaluator: lists the named values in scope right now. */
  scopeSource?: () => ScopeVar[];
  private actionCount = 0;

  constructor(scenario: Scenario) {
    this.width = scenario.width;
    this.height = scenario.height;
    [this.x, this.y] = scenario.start ?? [0, 0];
    this.ground = Array.from({ length: this.height }, (_, y) =>
      Array.from({ length: this.width }, (_, x) => scenario.ground?.[y]?.[x] ?? "Grassland"),
    );
    this.crops = Array.from({ length: this.height }, () => Array.from({ length: this.width }, () => null));
    this.grass = this.ground.map((row) => row.map((g) => (g === "Grassland" ? 1 : 0)));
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
    // Grass grows back a little on every tick, up to full height.
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.ground[y][x] === "Grassland") this.grass[y][x] = Math.min(1, this.grass[y][x] + GRASS_PER_TICK * ticks);
      }
    }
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
      grass: this.grass.flat(),
      harvested: this.harvested,
      vars: this.scopeSource ? this.scopeSource() : [],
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
    if (this.ground[y][x] === "Water") throw new FarmError("water cannot be tilled: fly over it instead");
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

  /** Cut the grass on this tile. Only grassland has grass to cut. */
  mow(): void {
    const [x, y] = this.idx();
    if (this.ground[y][x] !== "Grassland") throw new FarmError("nothing to mow here: mow() cuts grass on Grassland tiles");
    this.grass[y][x] = 0.08;
    this.spend("mow");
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
