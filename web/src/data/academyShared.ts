/**
 * Rust Trail Academy — shared types, training-plot builders and grading helpers.
 *
 * Lesson content lives in `academyLessonsA.ts` (chapters 1–3) and
 * `academyLessonsB.ts` (chapters 4–6); `academy.ts` composes them into the
 * public curriculum, rank and progress API.
 */

import type {
  Entity,
  GameState,
  Ground,
  ItemId,
  PlantState,
  RunResponse,
  RunSuccess,
  Stats,
  Tile,
  UnlockId,
} from '../types';
import { clone } from '../game/state';

// ---------------------------------------------------------------------------
// Public lesson types
// ---------------------------------------------------------------------------

export const RUN_CHECK_LABEL = 'Compiles and runs without errors';

export interface LessonCheck {
  label: string;
  passed: boolean;
}

export interface LessonRunResult {
  passed: boolean;
  checks: LessonCheck[];
}

export interface LessonRunContext {
  code: string;
  response: RunResponse;
  start: GameState;
}

export interface LessonEvalContext {
  /** Raw source written by the player. */
  code: string;
  /** Source with comments stripped, used for static concept checks. */
  src: string;
  stdout: string;
  lines: string[];
  res: RunSuccess;
  state: GameState;
  meta: RunSuccess['result']['meta'];
  start: GameState;
}

export interface AcademyLesson {
  id: string;
  /** 1-based chapter id. */
  chapter: number;
  /** 1-based position on the whole trail. */
  index: number;
  title: string;
  xp: number;
  minutes: number;
  /** Short Rust concept chip, e.g. `println!`. */
  concept: string;
  summary: string;
  objective: string;
  starter: string;
  solution: string;
  hints: string[];
  /** Full checklist labels, starting with the compile/run check. */
  goals: string[];
  buildState: (base: GameState) => GameState;
  validate: (ctx: LessonRunContext) => LessonRunResult;
}

export interface AcademyChapter {
  id: number;
  title: string;
  tagline: string;
  description: string;
  lessonIds: string[];
}
export type LessonEvaluator = (e: LessonEvalContext) => boolean[];

export interface LessonSeed {
  id: string;
  chapter: number;
  title: string;
  xp: number;
  minutes: number;
  concept: string;
  summary: string;
  objective: string;
  starter: string;
  solution: string;
  hints: string[];
  /** Lesson-specific goals. `RUN_CHECK_LABEL` is prepended automatically. */
  goals: string[];
  spec: TrainingSpec;
  evaluate: LessonEvaluator;
}

// ---------------------------------------------------------------------------
// Deterministic training plots
// ---------------------------------------------------------------------------

export type PlantKind = Entity;

export interface TrainingTileSpec {
  ground?: Ground;
  plant?: PlantKind;
  /** Mature plants start at full growth. */
  mature?: boolean;
  /** Immature growth as a fraction (0..1) of the crop's needed growth. */
  growth?: number;
  water?: number;
  bare?: number;
  variant?: number;
  /** Remembered previous harvest for Crop Rotation. */
  last_crop?: PlantKind;
}

export interface TrainingSpec {
  size: 1 | 2 | 4 | 8 | 16 | 32;
  /** Default ground for tiles without an override. */
  ground?: Ground;
  /** Default moisture for tiles without an override. */
  water?: number;
  /**
   * Default bare-ground timer for tiles without an override. Negative values
   * keep empty Grassland from sprouting wild grass for that many seconds.
   */
  bare?: number;
  resources?: Partial<Record<ItemId, number>>;
  unlocks?: Partial<Record<UnlockId, number>>;
  /** Row-major tile overrides: `[index, spec]`. */
  tiles?: Array<[number, TrainingTileSpec]>;
}

const NEIGHBORS: Partial<Record<PlantKind, number>> = {
  grass: 1,
  bush: 4,
  tree: 7,
  carrot: 6,
  pumpkin: 5,
  sunflower: 5,
  cactus: 2,
};

export function neededForPlant(kind: PlantKind): number {
  return NEIGHBORS[kind] ?? 0;
}

/** Mirrors the runtime's water growth multiplier (see `economy.rs`). */
export function waterGrowthRate(water: number): number {
  const clamped = Math.max(0, Math.min(1, water));
  return 0.6 + 1.35 * clamped;
}

export function emptyStats(): Stats {
  return {
    harvested: {},
    shift_harvests: 0,
    total_harvests: 0,
    plants_planted: 0,
    unlocks_bought: 0,
    shifts: 0,
    total_actions: 0,
    moves: 0,
    tills: 0,
    max_fusion: 0,
    best_chain: 0,
    mazes_solved: 0,
    rotated_harvests: 0,
    rewrites: 0,
  };
}

function makeTrainingPlant(kind: PlantKind, tile: TrainingTileSpec, water: number): PlantState {
  const needed = neededForPlant(kind);
  const fraction = tile.growth ?? 0;
  const growth = tile.mature ? needed : Math.max(0, Math.min(1, fraction)) * needed;
  return {
    kind,
    growth,
    needed,
    rate: growth >= needed ? 0 : waterGrowthRate(water),
    variant: tile.variant ?? 0,
    doomed: false,
    fertilized: false,
  };
}

/**
 * Builds a clean, deterministic training plot from the catalog's initial state.
 * Time, stats, resources and unlocks are reset so every attempt at a lesson
 * starts from the same conditions and never depends on (or mutates) the main
 * farm.
 */
export function trainingState(base: GameState, spec: TrainingSpec): GameState {
  const state = clone(base);
  const size = spec.size;
  const defaultWater = spec.water ?? 0.3;
  const defaultGround = spec.ground ?? 'grassland';
  const overrides = new Map<number, TrainingTileSpec>();
  for (const [index, tile] of spec.tiles ?? []) overrides.set(index, tile);

  state.version = base.version;
  state.size = size;
  state.time = 0;
  state.rng = base.rng;
  state.legacy = 0;
  state.resources = { ...(spec.resources ?? {}) };
  state.unlocks = { ...(spec.unlocks ?? {}) };
  state.stats = emptyStats();

  const tiles: Tile[] = [];
  for (let i = 0; i < size * size; i++) {
    const extra = overrides.get(i) ?? {};
    const water = extra.water ?? defaultWater;
    const tile: Tile = {
      ground: extra.ground ?? defaultGround,
      plant: null,
      water,
      bare: extra.bare ?? spec.bare ?? 0,
      last_crop: extra.last_crop ?? null,
    };
    if (extra.plant) tile.plant = makeTrainingPlant(extra.plant, extra, water);
    tiles.push(tile);
  }
  state.tiles = tiles;
  return state;
}

// ---------------------------------------------------------------------------
// Grading helpers
// ---------------------------------------------------------------------------

/** Removes Rust line and block comments so static checks inspect real code. */
export function stripComments(code: string): string {
  let out = '';
  let i = 0;
  const n = code.length;
  while (i < n) {
    const ch = code[i];
    const next = code[i + 1];
    if (ch === '/' && next === '/') {
      while (i < n && code[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n';
        i++;
      }
      i += 2;
      continue;
    }
    // Keep string literals intact (comments inside strings are rare here, but
    // skipping over them prevents a `"//"` from eating the rest of the line).
    if (ch === '"') {
      out += ch;
      i++;
      while (i < n) {
        out += code[i];
        if (code[i] === '\\' && i + 1 < n) {
          i++;
          out += code[i];
        } else if (code[i] === '"') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

/** Splits stdout into normalized lines (no trailing whitespace or blank tail). */
export function extractLines(stdout: string): string[] {
  const text = stdout.replace(/\r\n/g, '\n').replace(/\n+$/, '');
  if (!text.trim()) return [];
  return text.split('\n').map((line) => line.replace(/\s+$/, ''));
}

export function sameLines(actual: string[], expected: string[]): boolean {
  return actual.length === expected.length && expected.every((line, i) => actual[i] === line);
}

/** Tests a regex against comment-stripped source. */
export function srcMatches(src: string, pattern: RegExp): boolean {
  return pattern.test(src);
}

export function itemOf(state: GameState, id: ItemId): number {
  return state.resources[id] ?? 0;
}

export function hayOf(state: GameState): number {
  return itemOf(state, 'hay');
}

type NumericStat = Exclude<keyof Stats, 'harvested'>;

export function statOf(state: GameState, key: NumericStat): number {
  return state.stats[key] ?? 0;
}

export function tileAt(state: GameState, x: number, y: number): Tile {
  return state.tiles[y * state.size + x];
}

export function plantAt(state: GameState, x: number, y: number): PlantKind | null {
  return tileAt(state, x, y).plant?.kind ?? null;
}

/** Final position of the root drone (id 0), reconstructed from move events. */
export function finalPos(res: RunSuccess): { x: number; y: number } {
  let x = 0;
  let y = 0;
  for (const ev of res.result.events) {
    if (ev.kind === 'move' && ev.drone === 0) {
      x = ev.x;
      y = ev.y;
    }
  }
  return { x, y };
}

export function countMatches(src: string, pattern: RegExp): number {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  return (src.match(new RegExp(pattern.source, flags)) ?? []).length;
}
