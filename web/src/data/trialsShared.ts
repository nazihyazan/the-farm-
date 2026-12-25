/**
 * Harvest Trials — shared types, medal maths and grading helpers.
 *
 * Harvest Trials is a separate campaign mode layered on top of the main farm:
 * 32 curated single-shift puzzles across 4 leagues. Every trial runs on its
 * own deterministic plot built from the catalog's initial state and never
 * touches the main farm save or the Rust Trail Academy progress.
 *
 * Trial content lives in `trialsLeagues1.ts` (Leagues 1–2) and
 * `trialsLeagues2.ts` (Leagues 3–4); `trials.ts` composes the public API.
 */

import type { GameState, ItemId, PlantState, UnlockId } from '../types';
import {
  RUN_CHECK_LABEL,
  extractLines,
  stripComments,
  trainingState,
  type LessonCheck,
  type LessonEvalContext,
  type LessonRunContext,
  type LessonRunResult,
  type TrainingSpec,
} from './academyShared';

export const TRIALS_PROGRESS_KEY = 'rewritten-trials-progress-v1';

export type LeagueId = 1 | 2 | 3 | 4;
export type MedalTier = 'bronze' | 'silver' | 'gold';
export type TrialMedals = Record<string, MedalTier>;

export interface TrialSeed {
  id: string;
  league: LeagueId;
  title: string;
  /** Short Rust / game concept chip, e.g. `swap + measure`. */
  concept: string;
  summary: string;
  objective: string;
  starter: string;
  solution: string;
  hints: string[];
  /** Trial-specific checklist labels. `RUN_CHECK_LABEL` is prepended automatically. */
  goals: string[];
  spec: TrainingSpec;
  evaluate: (e: LessonEvalContext) => boolean[];
  /** Finish at or under this many `meta.actions` to earn Gold. */
  gold: number;
  /** Finish at or under this many `meta.actions` to earn Silver (above = Bronze). */
  silver: number;
}

export interface Trial {
  id: string;
  league: LeagueId;
  /** 1-based position across all 32 trials. */
  index: number;
  title: string;
  concept: string;
  summary: string;
  objective: string;
  starter: string;
  solution: string;
  hints: string[];
  goals: string[];
  gold: number;
  silver: number;
  buildState: (base: GameState) => GameState;
  validate: (ctx: LessonRunContext) => LessonRunResult;
}

export interface TrialLeagueDef {
  id: LeagueId;
  title: string;
  tagline: string;
  description: string;
}

export interface TrialLeague extends TrialLeagueDef {
  trialIds: string[];
}

/** Builds a deterministic trial plot from the catalog base state. */
export function trialState(base: GameState, spec: TrainingSpec): GameState {
  return trainingState(base, spec);
}

function evaluateSeed(goals: string[], seed: TrialSeed, ctx: LessonRunContext): LessonRunResult {
  const res = ctx.response;
  if (!res.ok) {
    return { passed: false, checks: goals.map((label) => ({ label, passed: false })) };
  }
  let flags: boolean[] = [];
  try {
    flags = seed.evaluate({
      code: ctx.code,
      src: stripComments(ctx.code),
      stdout: res.stdout,
      lines: extractLines(res.stdout),
      res,
      state: res.result.state,
      meta: res.result.meta,
      start: ctx.start,
    });
  } catch {
    flags = [];
  }
  const checks: LessonCheck[] = goals.map((label, i) => ({
    label,
    passed: i === 0 ? true : Boolean(flags[i - 1]),
  }));
  return { passed: checks.every((c) => c.passed), checks };
}

export function seedToTrial(seed: TrialSeed, index: number): Trial {
  const goals = [RUN_CHECK_LABEL, ...seed.goals];
  return {
    id: seed.id,
    league: seed.league,
    index: index + 1,
    title: seed.title,
    concept: seed.concept,
    summary: seed.summary,
    objective: seed.objective,
    starter: seed.starter,
    solution: seed.solution,
    hints: seed.hints,
    goals,
    gold: seed.gold,
    silver: seed.silver,
    buildState: (base: GameState) => trialState(base, seed.spec),
    validate: (ctx: LessonRunContext) => evaluateSeed(goals, seed, ctx),
  };
}

// ---------------------------------------------------------------------------
// Medals
// ---------------------------------------------------------------------------

export const MEDAL_POINTS: Record<MedalTier, number> = { bronze: 1, silver: 2, gold: 3 };

/** Medal earned by a passing run with `actions` actions. */
export function medalForActions(trial: Pick<Trial, 'gold' | 'silver'>, actions: number): MedalTier {
  if (actions <= trial.gold) return 'gold';
  if (actions <= trial.silver) return 'silver';
  return 'bronze';
}

export function medalRank(tier: MedalTier | undefined): number {
  if (tier === 'gold') return 3;
  if (tier === 'silver') return 2;
  if (tier === 'bronze') return 1;
  return 0;
}

/** True when `candidate` is a better medal than `current` (or current is missing). */
export function isBetterMedal(candidate: MedalTier, current: MedalTier | undefined): boolean {
  return medalRank(candidate) > medalRank(current);
}

// ---------------------------------------------------------------------------
// Small evaluator helpers shared by trial seeds
// ---------------------------------------------------------------------------

export function harvestedOf(state: GameState, item: ItemId): number {
  return state.stats.harvested[item] ?? 0;
}

export function countPlants(state: GameState, kind: PlantState['kind']): number {
  let n = 0;
  for (const tile of state.tiles) if (tile.plant?.kind === kind) n++;
  return n;
}

export function allTiles(state: GameState, pred: (tile: GameState['tiles'][number]) => boolean): boolean {
  return state.tiles.every(pred);
}

export function nonePlanted(state: GameState): boolean {
  return state.tiles.every((tile) => !tile.plant);
}

export function allGround(state: GameState, ground: 'soil' | 'grassland'): boolean {
  return state.tiles.every((tile) => tile.ground === ground);
}

/** True when every tile carries `kind` (mature or not). */
export function plantedEverywhere(state: GameState, kind: PlantState['kind']): boolean {
  return state.tiles.every((tile) => tile.plant?.kind === kind);
}

export function hasUnlock(state: GameState, id: UnlockId, level = 1): boolean {
  return (state.unlocks[id] ?? 0) >= level;
}

/** Most common `gold` / `silver` helpers used by the level tuning script. */
export function trialRounding(actions: number, goldSlack = 0, silverExtra = 0): { gold: number; silver: number } {
  return { gold: actions + goldSlack, silver: actions + goldSlack + silverExtra };
}
