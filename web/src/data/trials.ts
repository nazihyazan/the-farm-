/**
 * Harvest Trials — the public campaign API.
 *
 * 32 single-shift trials across 4 leagues, from a first 2×2 harvest to the
 * 16×16 drone armada. Trials unlock strictly in order and grade each clear
 * with a Bronze, Silver or Gold medal based on `meta.actions`. Progress is
 * stored under its own localStorage key (`rewritten-trials-progress-v1`) and
 * never touches the main farm save or the Rust Trail Academy progress.
 */

import type { GameState } from '../types';
import {
  RUN_CHECK_LABEL,
  type LessonRunContext,
  type LessonRunResult,
  type TrainingSpec,
} from './academyShared';
import {
  MEDAL_POINTS,
  TRIALS_PROGRESS_KEY,
  isBetterMedal,
  medalForActions,
  medalRank,
  seedToTrial,
  type LeagueId,
  type MedalTier,
  type Trial,
  type TrialLeague,
  type TrialLeagueDef,
  type TrialMedals,
  type TrialSeed,
} from './trialsShared';
import { TRIALS_MARKET_LEAGUE, TRIALS_SPROUT_CIRCUIT } from './trialsLeagues1';
import { TRIALS_ENGINEER_LEAGUE, TRIALS_MASTERY_LEAGUE } from './trialsLeagues2';

export * from './trialsShared';

export { RUN_CHECK_LABEL };
export type { GameState, LessonRunContext, LessonRunResult, TrainingSpec };

export const TRIAL_TOTAL = 32;
export const TOTAL_TRIAL_POINTS = TRIAL_TOTAL * MEDAL_POINTS.gold;

// ---------------------------------------------------------------------------
// Leagues & trials
// ---------------------------------------------------------------------------

const LEAGUE_DEFS: TrialLeagueDef[] = [
  {
    id: 1,
    title: 'Sprout Circuit',
    tagline: 'First harvests',
    description: 'Movement, loops, sensing and your first crops — one clear idea per trial.',
  },
  {
    id: 2,
    title: 'Market League',
    tagline: 'Crops & tools',
    description: 'Bushes, watering, fertilizer, pumpkins, sunflowers, companions and your first expansion.',
  },
  {
    id: 3,
    title: 'Engineer League',
    tagline: 'Machines & tactics',
    description: 'Cactus chains, drone squads, hedge mazes, crop rotation and the 8×8 frontier.',
  },
  {
    id: 4,
    title: 'Mastery League',
    tagline: 'Grand harvests',
    description: 'Full-field guilds, 16×16 fleets, giant pumpkins and the Solar Guild finale.',
  },
];

const SEEDS: TrialSeed[] = [
  ...TRIALS_SPROUT_CIRCUIT,
  ...TRIALS_MARKET_LEAGUE,
  ...TRIALS_ENGINEER_LEAGUE,
  ...TRIALS_MASTERY_LEAGUE,
];

export const TRIALS: Trial[] = SEEDS.map((seed, i) => seedToTrial(seed, i));
export const TRIALS_TOTAL = TRIALS.length;

export const TRIAL_LEAGUES: TrialLeague[] = LEAGUE_DEFS.map((league) => ({
  ...league,
  trialIds: TRIALS.filter((trial) => trial.league === league.id).map((trial) => trial.id),
}));

export function getTrial(id: string): Trial | undefined {
  return TRIALS.find((trial) => trial.id === id);
}

export function getLeague(id: LeagueId): TrialLeague | undefined {
  return TRIAL_LEAGUES.find((league) => league.id === id);
}

export function trialNumberOf(id: string): number {
  return getTrial(id)?.index ?? 0;
}

export function nextTrial(id: string): Trial | null {
  const current = getTrial(id);
  if (!current) return null;
  return TRIALS[current.index] ?? null; // index is 1-based, so this is the next one
}

export function previousTrial(id: string): Trial | null {
  const current = getTrial(id);
  if (!current || current.index <= 1) return null;
  return TRIALS[current.index - 2] ?? null;
}

/** Strict sequential gating: trial N opens once trial N-1 has any medal. */
export function isTrialUnlocked(trialId: string, medals: TrialMedals): boolean {
  const trial = getTrial(trialId);
  if (!trial) return false;
  if (trial.index === 1) return true;
  return medalRank(medals[TRIALS[trial.index - 2].id]) > 0;
}

/** Grades a finished run against a trial's checklist. */
export function validateTrial(trial: Trial, ctx: LessonRunContext): LessonRunResult {
  return trial.validate(ctx);
}

/** Medal a passing run earns for its action count (call only when passed). */
export function trialMedal(trial: Trial, actions: number): MedalTier {
  return medalForActions(trial, actions);
}

// ---------------------------------------------------------------------------
// Ranks
// ---------------------------------------------------------------------------

export interface TrialRankDef {
  title: string;
  /** Cumulative circuit points needed to reach this rank. */
  threshold: number;
  blurb: string;
}

export const TRIAL_RANKS: TrialRankDef[] = [
  { title: 'Rookie', threshold: 0, blurb: 'A fresh face on the Sprout Circuit.' },
  { title: 'Trial Hand', threshold: 12, blurb: 'You finished the basics and kept going.' },
  { title: 'Circuit Ace', threshold: 30, blurb: 'Tools, crops and companions are yours.' },
  { title: 'League Contender', threshold: 52, blurb: 'Machines obey and the frontier keeps growing.' },
  { title: 'Harvest Master', threshold: 72, blurb: 'Big fields, big fleets, golden medals.' },
  { title: 'Harvest Legend', threshold: 96, blurb: 'Every trial cleared at Gold — a perfect 96.' },
];

export interface TrialRankProgress {
  rank: TrialRankDef;
  index: number;
  next: TrialRankDef | null;
  pointsIntoRank: number;
  pointsForNext: number;
  percentToNext: number;
}

export function trialRankForPoints(points: number): TrialRankProgress {
  let index = 0;
  for (let i = 0; i < TRIAL_RANKS.length; i++) {
    if (points >= TRIAL_RANKS[i].threshold) index = i;
  }
  const rank = TRIAL_RANKS[index];
  const next = TRIAL_RANKS[index + 1] ?? null;
  const pointsIntoRank = Math.max(0, points - rank.threshold);
  const pointsForNext = next ? next.threshold - rank.threshold : 0;
  const percentToNext = next
    ? Math.max(0, Math.min(100, Math.round((pointsIntoRank / pointsForNext) * 100)))
    : 100;
  return { rank, index, next, pointsIntoRank, pointsForNext, percentToNext };
}

// ---------------------------------------------------------------------------
// Progress summaries
// ---------------------------------------------------------------------------

export interface TrialLeagueSummary extends TrialLeague {
  passed: number;
  gold: number;
  silver: number;
  bronze: number;
  points: number;
  maxPoints: number;
  complete: boolean;
}

export interface TrialsProgressSummary {
  /** Medals for trials that have been cleared (validated tiers only). */
  medals: TrialMedals;
  passedIds: string[];
  passedSet: ReadonlySet<string>;
  passedCount: number;
  total: number;
  goldCount: number;
  silverCount: number;
  bronzeCount: number;
  points: number;
  totalPoints: number;
  rank: TrialRankProgress;
  /** First trial without a medal, or null when all 32 are cleared. */
  currentTrialId: string | null;
  /** 0-based index of the current trial, or -1 when everything is done. */
  currentIndex: number;
  allComplete: boolean;
  perfect: boolean;
  leagues: TrialLeagueSummary[];
}

export function trialsProgress(medals: TrialMedals): TrialsProgressSummary {
  const clean: TrialMedals = {};
  for (const trial of TRIALS) {
    const tier = medals[trial.id];
    if (tier === 'bronze' || tier === 'silver' || tier === 'gold') clean[trial.id] = tier;
  }
  const passedIds = TRIALS.filter((trial) => clean[trial.id]).map((trial) => trial.id);
  const passedSet = new Set(passedIds);
  let goldCount = 0;
  let silverCount = 0;
  let bronzeCount = 0;
  let points = 0;
  for (const id of passedIds) {
    const tier = clean[id];
    points += MEDAL_POINTS[tier];
    if (tier === 'gold') goldCount++;
    else if (tier === 'silver') silverCount++;
    else bronzeCount++;
  }
  const currentIndex = TRIALS.findIndex((trial) => !passedSet.has(trial.id));
  const leagues: TrialLeagueSummary[] = TRIAL_LEAGUES.map((league) => {
    let passed = 0;
    let gold = 0;
    let silver = 0;
    let bronze = 0;
    let leaguePoints = 0;
    for (const id of league.trialIds) {
      const tier = clean[id];
      if (!tier) continue;
      passed++;
      leaguePoints += MEDAL_POINTS[tier];
      if (tier === 'gold') gold++;
      else if (tier === 'silver') silver++;
      else bronze++;
    }
    const total = league.trialIds.length;
    return {
      ...league,
      passed,
      gold,
      silver,
      bronze,
      points: leaguePoints,
      maxPoints: total * MEDAL_POINTS.gold,
      complete: passed === total,
    };
  });
  return {
    medals: clean,
    passedIds,
    passedSet,
    passedCount: passedIds.length,
    total: TRIALS.length,
    goldCount,
    silverCount,
    bronzeCount,
    points,
    totalPoints: TRIALS.length * MEDAL_POINTS.gold,
    rank: trialRankForPoints(points),
    currentTrialId: currentIndex === -1 ? null : TRIALS[currentIndex].id,
    currentIndex,
    allComplete: currentIndex === -1,
    perfect: goldCount === TRIALS.length,
    leagues,
  };
}

/** Records a medal if it improves on the stored one; returns the new medal map. */
export function recordTrialMedal(medals: TrialMedals, trialId: string, tier: MedalTier): TrialMedals {
  if (!getTrial(trialId)) return medals;
  if (!isBetterMedal(tier, medals[trialId])) return medals;
  return { ...medals, [trialId]: tier };
}

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

/** Loads saved trial medals from localStorage, ignoring unknown ids/tiers. */
export function loadTrialsProgress(): TrialMedals {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(TRIALS_PROGRESS_KEY);
    if (!raw) return {};
    const data = JSON.parse(raw) as { medals?: unknown } | null;
    const entries = data?.medals;
    if (!entries || typeof entries !== 'object') return {};
    const validIds = new Set(TRIALS.map((trial) => trial.id));
    const out: TrialMedals = {};
    for (const [id, tier] of Object.entries(entries as Record<string, unknown>)) {
      if (validIds.has(id) && (tier === 'bronze' || tier === 'silver' || tier === 'gold')) {
        out[id] = tier;
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** Persists medals (validated, deduplicated) under the Harvest Trials key. */
export function saveTrialsProgress(medals: TrialMedals): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const { medals: clean } = trialsProgress(medals);
    localStorage.setItem(TRIALS_PROGRESS_KEY, JSON.stringify({ medals: clean }));
  } catch {
    // Storage can be unavailable (private mode); the campaign still works in memory.
  }
}

/** Clears saved trial progress. Returns an empty medal map for convenience. */
export function resetTrialsProgress(): TrialMedals {
  saveTrialsProgress({});
  return {};
}
