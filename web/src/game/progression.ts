import type { GameState } from '../types';
import { tutorialProgress } from '../data/tutorial';

export interface FarmStage {
  level: number;
  title: string;
  hint: string;
}

const STAGES: FarmStage[] = [
  { level: 1, title: 'Seed', hint: 'Learn move_dir, harvest, till and plant on your starter plot.' },
  { level: 2, title: 'Plot', hint: 'Expand your field and keep a clean harvest loop running.' },
  { level: 3, title: 'Grove', hint: 'Grow trees, carrots and keep soil watered for faster cycles.' },
  { level: 4, title: 'Harvest', hint: 'Fuse pumpkins, harvest sunflowers for Power and use fertilizer.' },
  { level: 5, title: 'Fleet', hint: 'Deploy helper drones, sort cacti and pair companions.' },
  { level: 6, title: 'Frontier', hint: 'Solve hedge mazes for Gold and alternate crops for Crop Rotation bonuses.' },
  { level: 7, title: 'Legend', hint: 'The Leaderboard is yours — Rewrite anytime for a Legacy star.' },
];

/** Derives a gentle progression stage from the player's committed farm state. */
export function computeFarmStage(state: GameState): FarmStage {
  const u = state.unlocks;
  const tut = tutorialProgress(state);
  if ((u.leaderboard ?? 0) >= 1) return STAGES[6];
  if ((u.mazes ?? 0) >= 1 || (u.rotation ?? 0) >= 1) return STAGES[5];
  if ((u.megafarm ?? 0) >= 1 || (u.cactus ?? 0) >= 1 || (u.polyculture ?? 0) >= 1) return STAGES[4];
  if ((u.pumpkins ?? 0) >= 1 || (u.sunflowers ?? 0) >= 1 || (u.fertilizer ?? 0) >= 1) return STAGES[3];
  if ((u.trees ?? 0) >= 1 || (u.carrots ?? 0) >= 1 || (u.watering ?? 0) >= 1) return STAGES[2];
  if (tut.complete || (u.expand ?? 0) >= 1 || (u.plant ?? 0) >= 1) return STAGES[1];
  return STAGES[0];
}
