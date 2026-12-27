/**
 * Trophies — long-term goals computed from the three independent progress
 * stores (farm save, Rust Trail Academy, Harvest Trials). Nothing extra is
 * persisted: every trophy is derived, so it can never drift out of sync.
 */

import type { Catalog, GameState } from '../types';
import type { AcademyProgressSummary } from './academy';
import type { TrialsProgressSummary } from './trials';

export type AchievementGroup = 'farm' | 'academy' | 'trials';

export interface AchievementContext {
  state: GameState;
  catalog: Catalog;
  academy: AcademyProgressSummary;
  trials: TrialsProgressSummary;
}

export interface AchievementDef {
  id: string;
  group: AchievementGroup;
  title: string;
  description: string;
  /** Returns `{ current, target }`; unlocked when `current >= target`. */
  measure: (ctx: AchievementContext) => { current: number; target: number };
}

export interface AchievementState {
  id: string;
  group: AchievementGroup;
  title: string;
  description: string;
  current: number;
  target: number;
  unlocked: boolean;
}

export const ACHIEVEMENT_GROUPS: Array<{ id: AchievementGroup; title: string; blurb: string }> = [
  { id: 'farm', title: 'Farm milestones', blurb: 'Earned on your main farm and its research tree.' },
  { id: 'academy', title: 'Rust Trail Academy', blurb: 'Earned by clearing real-Rust lessons.' },
  { id: 'trials', title: 'Harvest Trials', blurb: 'Earned in the 32-trial league campaign.' },
];

const count = (current: number, target: number) => ({ current: Math.min(current, target), target });

function researchLevels(state: GameState, catalog: Catalog): { earned: number; total: number } {
  let earned = 0;
  let total = 0;
  for (const tech of catalog.techs) {
    total += tech.max_level;
    earned += Math.min(tech.max_level, state.unlocks[tech.id] ?? 0);
  }
  return { earned, total };
}

export const ACHIEVEMENTS: AchievementDef[] = [
  // Farm --------------------------------------------------------------------
  {
    id: 'first-harvest',
    group: 'farm',
    title: 'First Harvest',
    description: 'Harvest your very first crop.',
    measure: (c) => count(c.state.stats.total_harvests ?? 0, 1),
  },
  {
    id: 'green-thumb',
    group: 'farm',
    title: 'Green Thumb',
    description: 'Plant 100 crops across your shifts.',
    measure: (c) => count(c.state.stats.plants_planted ?? 0, 100),
  },
  {
    id: 'shift-hand',
    group: 'farm',
    title: 'Shift Hand',
    description: 'Complete 10 shifts on the farm.',
    measure: (c) => {
      const s = c.state.stats.shifts ?? 0;
      return count(s >= 10 ? 10 : s, 10);
    },
  },
  {
    id: 'land-baron',
    group: 'farm',
    title: 'Land Baron',
    description: 'Expand the farm to 8×8.',
    measure: (c) => count(c.state.size, 8),
  },
  {
    id: 'wide-horizon',
    group: 'farm',
    title: 'Wide Horizon',
    description: 'Expand the farm to 16×16.',
    measure: (c) => count(c.state.size, 16),
  },
  {
    id: 'farm-empire',
    group: 'farm',
    title: 'Farm Empire',
    description: 'Expand the farm to 32×32.',
    measure: (c) => count(c.state.size, 32),
  },
  {
    id: 'research-scholar',
    group: 'farm',
    title: 'Research Scholar',
    description: 'Own every level of every research topic.',
    measure: (c) => {
      const { earned, total } = researchLevels(c.state, c.catalog);
      return count(earned, total);
    },
  },
  {
    id: 'pumpkin-architect',
    group: 'farm',
    title: 'Pumpkin Architect',
    description: 'Fuse a 3×3 Pumpkin square in one harvest.',
    measure: (c) => count(c.state.stats.max_fusion ?? 0, 9),
  },
  {
    id: 'cactus-whisperer',
    group: 'farm',
    title: 'Cactus Whisperer',
    description: 'Chain 16 Cacti in a single harvest.',
    measure: (c) => count(c.state.stats.best_chain ?? 0, 16),
  },
  {
    id: 'maze-runner',
    group: 'farm',
    title: 'Maze Runner',
    description: 'Solve a hedge maze and claim its Treasure.',
    measure: (c) => count(c.state.stats.mazes_solved ?? 0, 1),
  },
  {
    id: 'crop-rotator',
    group: 'farm',
    title: 'Crop Rotator',
    description: 'Harvest 100 crops on rotated tiles.',
    measure: (c) => count(c.state.stats.rotated_harvests ?? 0, 100),
  },
  {
    id: 'legendary-farmer',
    group: 'farm',
    title: 'Legendary Farmer',
    description: 'Research The Leaderboard.',
    measure: (c) => count(c.state.unlocks.leaderboard ?? 0, 1),
  },
  {
    id: 'rewritten',
    group: 'farm',
    title: 'Rewritten',
    description: 'Begin a New Game+ with a Legacy star.',
    measure: (c) => count(c.state.legacy ?? 0, 1),
  },

  // Academy -----------------------------------------------------------------
  {
    id: 'academy-first',
    group: 'academy',
    title: 'First Steps',
    description: 'Clear your first Rust Trail lesson.',
    measure: (c) => count(c.academy.completedCount, 1),
  },
  {
    id: 'academy-ten',
    group: 'academy',
    title: 'Trail Walker',
    description: 'Clear 10 Rust Trail lessons.',
    measure: (c) => count(c.academy.completedCount, 10),
  },
  {
    id: 'academy-twenty',
    group: 'academy',
    title: 'Trailblazer',
    description: 'Clear 20 Rust Trail lessons.',
    measure: (c) => count(c.academy.completedCount, 20),
  },
  {
    id: 'academy-legend',
    group: 'academy',
    title: 'Rust Farmer Legend',
    description: 'Clear all 35 lessons in the Rust Trail Academy.',
    measure: (c) => count(c.academy.completedCount, c.academy.total),
  },

  // Trials ------------------------------------------------------------------
  {
    id: 'trial-first',
    group: 'trials',
    title: 'Rookie Sprout',
    description: 'Clear your first Harvest Trial.',
    measure: (c) => count(c.trials.passedCount, 1),
  },
  {
    id: 'trial-gold-ten',
    group: 'trials',
    title: 'Golden Ten',
    description: 'Earn 10 Gold medals in Harvest Trials.',
    measure: (c) => count(c.trials.goldCount, 10),
  },
  {
    id: 'league-sprout',
    group: 'trials',
    title: 'Sprout Circuit Champion',
    description: 'Clear all 8 trials of the Sprout Circuit.',
    measure: (c) => count(c.trials.leagues.find((l) => l.id === 1)?.passed ?? 0, 8),
  },
  {
    id: 'league-market',
    group: 'trials',
    title: 'Market Leader',
    description: 'Clear all 8 trials of the Market League.',
    measure: (c) => count(c.trials.leagues.find((l) => l.id === 2)?.passed ?? 0, 8),
  },
  {
    id: 'league-engineer',
    group: 'trials',
    title: 'Master Engineer',
    description: 'Clear all 8 trials of the Engineer League.',
    measure: (c) => count(c.trials.leagues.find((l) => l.id === 3)?.passed ?? 0, 8),
  },
  {
    id: 'league-mastery',
    group: 'trials',
    title: 'Harvest Legend',
    description: 'Clear all 8 trials of the Mastery League.',
    measure: (c) => count(c.trials.leagues.find((l) => l.id === 4)?.passed ?? 0, 8),
  },
  {
    id: 'trial-perfect',
    group: 'trials',
    title: 'Perfect Harvest',
    description: 'Earn Gold on all 32 Harvest Trials.',
    measure: (c) => count(c.trials.goldCount, c.trials.total),
  },
];

export const ACHIEVEMENT_TOTAL = ACHIEVEMENTS.length;

export function evaluateAchievements(ctx: AchievementContext): AchievementState[] {
  return ACHIEVEMENTS.map((def) => {
    const { current, target } = def.measure(ctx);
    return {
      id: def.id,
      group: def.group,
      title: def.title,
      description: def.description,
      current,
      target,
      unlocked: current >= target,
    };
  });
}

export function achievementSummary(list: AchievementState[]): {
  unlocked: number;
  total: number;
  byGroup: Record<AchievementGroup, { unlocked: number; total: number }>;
} {
  const byGroup: Record<AchievementGroup, { unlocked: number; total: number }> = {
    farm: { unlocked: 0, total: 0 },
    academy: { unlocked: 0, total: 0 },
    trials: { unlocked: 0, total: 0 },
  };
  let unlocked = 0;
  for (const item of list) {
    byGroup[item.group].total++;
    if (item.unlocked) {
      unlocked++;
      byGroup[item.group].unlocked++;
    }
  }
  return { unlocked, total: list.length, byGroup };
}
