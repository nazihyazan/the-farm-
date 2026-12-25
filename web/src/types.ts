export type ItemId =
  | 'hay'
  | 'wood'
  | 'carrot'
  | 'pumpkin'
  | 'power'
  | 'cactus'
  | 'gold'
  | 'bone'
  | 'weird_substance'
  | 'water'
  | 'fertilizer';

export type UnlockId =
  | 'plant'
  | 'expand'
  | 'speed'
  | 'grass'
  | 'trees'
  | 'carrots'
  | 'watering'
  | 'fertilizer'
  | 'pumpkins'
  | 'sunflowers'
  | 'megafarm'
  | 'cactus'
  | 'polyculture'
  | 'mazes'
  | 'dinosaurs'
  | 'leaderboard';

export type Direction = 'north' | 'east' | 'south' | 'west';
export type Ground = 'grassland' | 'soil';
export type Entity =
  | 'grass'
  | 'bush'
  | 'tree'
  | 'carrot'
  | 'pumpkin'
  | 'sunflower'
  | 'cactus'
  | 'dead_pumpkin'
  | 'hedge'
  | 'treasure'
  | 'apple'
  | 'dinosaur';
export type Hat = 'straw' | 'dinosaur';
export type PlantKind = Entity;

export interface PlantState {
  kind: PlantKind;
  growth: number;
  needed: number;
  rate: number;
  variant: number;
  doomed: boolean;
  fertilized: boolean;
}

export interface Tile {
  ground: Ground;
  plant?: PlantState | null;
  water: number;
  bare: number;
}

export interface Stats {
  harvested: Partial<Record<ItemId, number>>;
  shift_harvests: number;
  total_harvests: number;
  plants_planted: number;
  unlocks_bought: number;
  shifts: number;
  total_actions: number;
  moves: number;
  tills: number;
  max_fusion: number;
  best_chain: number;
  mazes_solved: number;
  longest_tail: number;
  bones_earned: number;
  rewrites: number;
}

export interface GameState {
  version: number;
  size: number;
  time: number;
  rng: number;
  resources: Partial<Record<ItemId, number>>;
  unlocks: Partial<Record<UnlockId, number>>;
  tiles: Tile[];
  stats: Stats;
  legacy: number;
}

export interface TilePatch {
  i: number;
  tile: Tile;
}

export interface UnlockEvent {
  tech: UnlockId;
  level: number;
}

export interface NewDrone {
  id: number;
  x: number;
  y: number;
}

export interface RunEvent {
  t: number;
  kind: string;
  drone: number;
  x: number;
  y: number;
  text?: string;
  res?: Partial<Record<ItemId, number>>;
  patches?: TilePatch[];
  unlock?: UnlockEvent;
  new_drone?: NewDrone;
  snapshot?: GameState;
}

export interface RunMeta {
  actions: number;
  api_calls: number;
  time_start: number;
  time_end: number;
  shift_seconds: number;
  budget_hit: boolean;
  unlock_count: number;
}

export interface TraceStep {
  t0: number;
  t1: number;
  drone: number;
  line: number;
  col: number;
  api: string;
  kind: string;
  from_x: number;
  from_y: number;
  to_x: number;
  to_y: number;
  spawned?: number;
}

export interface RunOutput {
  state: GameState;
  events: RunEvent[];
  meta: RunMeta;
  trace?: TraceStep[];
}

export interface CostEntry {
  item: ItemId;
  amount: number;
}

export interface LevelDef {
  cost: CostEntry[];
  note: string;
}

export interface Prereq {
  tech: UnlockId;
  level: number;
  label: string;
}

export interface TechDef {
  id: UnlockId;
  name: string;
  category: string;
  icon: string;
  tagline: string;
  description: string;
  max_level: number;
  prerequisites: Prereq[];
  levels: LevelDef[];
}

export interface ItemDef {
  id: ItemId;
  name: string;
  icon: string;
  description: string;
}

export interface Catalog {
  version: number;
  shift_seconds: number;
  techs: TechDef[];
  items: ItemDef[];
  initial_state: GameState;
}

export interface Diagnostic {
  level: 'error' | 'warning' | string;
  code?: string | null;
  message: string;
  line?: number | null;
  column?: number | null;
  end_line?: number | null;
  end_column?: number | null;
  rendered: string;
}

export interface RunSuccess {
  ok: true;
  result: RunOutput;
  stdout: string;
  stderr: string;
  compile_ms: number;
  run_ms: number;
}

export interface RunFailure {
  ok: false;
  phase: 'compile' | 'runtime';
  message: string;
  diagnostics?: Diagnostic[];
  raw?: string;
  stdout?: string;
  stderr?: string;
  exit_code?: number | null;
  run_ms?: number;
  compile_ms?: number;
}

export type RunResponse = RunSuccess | RunFailure;

export interface UnlockResponse {
  ok: boolean;
  state?: GameState;
  cost?: CostEntry[];
  error?: string;
}

export type ConsoleTone = 'info' | 'ok' | 'warn' | 'error' | 'muted';

export interface ConsoleLine {
  text: string;
  tone: ConsoleTone;
}
