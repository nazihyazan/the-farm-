import type { GameState, UnlockId } from '../types';
import { amountOf, levelOf } from '../game/format';

export interface GuideChapter {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  goal: (state: GameState) => boolean;
  progress?: (state: GameState) => string;
  templateId?: string;
  tip?: string;
}

const lvl = (state: GameState, tech: UnlockId) => levelOf(state, tech);

export const GUIDE_CHAPTERS: GuideChapter[] = [
  {
    id: 'first-harvest',
    eyebrow: 'Chapter 01',
    title: 'First cut',
    description:
      'Wild grass sprouts by itself on bare grassland. Run the starter loop and let the drone bring in your first Hay.',
    goal: (s) => (s.stats.total_harvests ?? 0) >= 1,
    progress: (s) => `${s.stats.total_harvests ?? 0} harvests`,
    templateId: 'starter',
  },
  {
    id: 'seed-capital',
    eyebrow: 'Chapter 02',
    title: 'Seed capital',
    description:
      'Spend 8 Hay in the Research tab to unlock Planting. Automation starts with a single seed.',
    goal: (s) => lvl(s, 'plant') >= 1,
    progress: (s) => `${amountOf(s, 'hay')} Hay saved`,
  },
  {
    id: 'sown-by-hand',
    eyebrow: 'Chapter 03',
    title: 'Sown by hand',
    description:
      'Call plant(Entity::Grass) on bare tiles. This loop harvests, replants and waits for the next blade.',
    goal: (s) => (s.stats.plants_planted ?? 0) >= 1,
    progress: (s) => `${s.stats.plants_planted ?? 0} planted`,
    templateId: 'grass',
  },
  {
    id: 'room-to-grow',
    eyebrow: 'Chapter 04',
    title: 'Room to grow',
    description:
      'Buy Land Expansion and Overclock. The field doubles to 2×2, and the sweep loop below tends every tile — including wraps around the edges.',
    goal: (s) => lvl(s, 'expand') >= 1 && lvl(s, 'speed') >= 1,
    progress: (s) => `Expansion Lv ${lvl(s, 'expand')} · Overclock Lv ${lvl(s, 'speed')}`,
    templateId: 'grid',
    tip: 'Land Expansion clears the field and lays down fresh grass. Overclock makes every action and sensor cheaper on the clock.',
  },
  {
    id: 'timber-and-taters',
    eyebrow: 'Chapter 05',
    title: 'Timber & taters',
    description:
      'Unlock Trees and Carrots. Carrots need tilled Soil, so harvest any wild grass first, then till and plant.',
    goal: (s) => lvl(s, 'trees') >= 1 && lvl(s, 'carrots') >= 1,
    progress: (s) => `Trees Lv ${lvl(s, 'trees')} · Carrots Lv ${lvl(s, 'carrots')}`,
    templateId: 'carrot',
    tip: 'till() flips Grassland to Soil and back. It refuses to run while a living plant is on the tile.',
  },
  {
    id: 'damp-and-fed',
    eyebrow: 'Chapter 06',
    title: 'Damp & fed',
    description:
      'Unlock Watering and Fertilizer. Wet tiles grow up to 1.95× faster, and fertiliser instantly adds growth while turning harvests into Weird Substance.',
    goal: (s) => lvl(s, 'watering') >= 1 && lvl(s, 'fertilizer') >= 1,
    progress: (s) => `Watering Lv ${lvl(s, 'watering')} · Fertilizer Lv ${lvl(s, 'fertilizer')}`,
    templateId: 'carrot_water',
    tip: 'use_item(Item::Fertilizer) can only be applied once per crop, before it matures.',
  },
  {
    id: 'pumpkin-season',
    eyebrow: 'Chapter 07',
    title: 'Pumpkin season',
    description:
      'Unlock Pumpkins. Ripe pumpkins that fill a k×k square fuse; harvesting any of them clears the square and pays k² × min(k, 6) × level (k³ up to 6×6). About one in five pumpkins is doomed and rots — clear DeadPumpkin with till().',
    goal: (s) => lvl(s, 'pumpkins') >= 1,
    progress: (s) => `Best fusion ${s.stats.max_fusion ?? 0} · Pumpkins ${amountOf(s, 'pumpkin')}`,
    templateId: 'pumpkin',
  },
  {
    id: 'solar-power',
    eyebrow: 'Chapter 08',
    title: 'Solar power',
    description:
      'Unlock Sunflowers to generate Power. Every sunflower rolls 7–15 petals. With 10+ ripe sunflowers on the field, harvesting one with the maximum petal count pays 5×.',
    goal: (s) => lvl(s, 'sunflowers') >= 1,
    progress: (s) => `Sunflowers Lv ${lvl(s, 'sunflowers')} · Power ${amountOf(s, 'power')}`,
    templateId: 'sunflower',
    tip: 'measure() returns petals for a sunflower, size for a cactus and square area (k²) for a ripe pumpkin.',
  },
  {
    id: 'chain-gang',
    eyebrow: 'Chapter 09',
    title: 'Cactus chain',
    description:
      'Unlock Cactus and swap(). A harvested cactus continues the chain East and North into neighbours of equal or larger size, and South/West into equal or smaller ones. Each pays size² × level.',
    goal: (s) => lvl(s, 'cactus') >= 1,
    progress: (s) => `Best chain ${s.stats.best_chain ?? 0} · Cactus ${amountOf(s, 'cactus')}`,
    templateId: 'cactus',
    tip: 'Use measure() next to a cactus, then swap(Direction) to sort a row without moving off it.',
  },
  {
    id: 'companion-planting',
    eyebrow: 'Chapter 10',
    title: 'Companion planting',
    description:
      'Unlock Polyculture. get_companion() reveals the neighbour each crop wants: Grass→Carrot, Carrot→Bush, Bush→Grass, Tree→Bush, Sunflower→Carrot. Harvest beside that companion for bonus yield.',
    goal: (s) => lvl(s, 'polyculture') >= 1,
    progress: (s) => `Polyculture Lv ${lvl(s, 'polyculture')}`,
    tip: 'The companion direction is fixed per tile: (x × 3 + y × 5) mod 4 maps to North, East, South, West.',
  },
  {
    id: 'fleet-command',
    eyebrow: 'Chapter 11',
    title: 'Fleet command',
    description:
      'Unlock Megafarm and deploy a second drone with spawn_drone(task_fn). Drones act in parallel; call join() if you need to wait for them before the next step.',
    goal: (s) => lvl(s, 'megafarm') >= 1,
    progress: (s) => `Megafarm Lv ${lvl(s, 'megafarm')} · ${s.stats.shifts ?? 0} shifts worked`,
    templateId: 'drones',
    tip: 'Each drone starts where its parent was standing. Every drone sees the same world and the same shift clock.',
  },
  {
    id: 'hedge-maze',
    eyebrow: 'Chapter 12',
    title: 'Hedge maze',
    description:
      'Unlock Hedge Mazes. Stand on a Bush with enough Weird Substance and call use_item_n(Item::WeirdSubstance, dose) to grow a maze. Solve it, harvest the Treasure, and claim Gold.',
    goal: (s) => lvl(s, 'mazes') >= 1 && (s.stats.mazes_solved ?? 0) >= 1,
    progress: (s) =>
      `Mazes Lv ${lvl(s, 'mazes')} · ${s.stats.mazes_solved ?? 0} solved · ${amountOf(s, 'weird_substance')} Weird Substance`,
    tip: 'Dose = field size × 2^(maze level − 1). locate_treasure() points to the chest, can_move() tests hedges, and use_item(Item::WeirdSubstance) on the Treasure re-rolls a maze.',
  },
  {
    id: 'crop-rotation',
    eyebrow: 'Chapter 13',
    title: 'Crop rotation',
    description:
      'Unlock Crop Rotation. Every tile remembers its previous harvest; harvesting a different crop adds 10% of its base yield per level, rounded up. Replant a different crop to claim the bonus.',
    goal: (s) => lvl(s, 'rotation') >= 1 && (s.stats.rotated_harvests ?? 0) > 0,
    progress: (s) =>
      `Crop Rotation Lv ${lvl(s, 'rotation')} · ${s.stats.rotated_harvests ?? 0} rotated harvests`,
    templateId: 'rotation',
    tip: 'Tilling and clearing preserve a tile’s remembered crop, so alternating crops on the same tile claims the bonus every other harvest.',
  },
  {
    id: 'legend',
    eyebrow: 'Chapter 14',
    title: 'The Leaderboard',
    description:
      'Research every system and save up for The Leaderboard. Buying it makes the farm legendary and unlocks Rewrite: a New Game+ that keeps your Legacy stars.',
    goal: (s) => lvl(s, 'leaderboard') >= 1,
    progress: (s) =>
      `Reqs: Overclock 6/6 · Megafarm 2+ · Polyculture 1+ · Mazes 1+ · Crop Rotation 1+`,
  },
];

export function guideProgress(state: GameState): { done: number; total: number } {
  const done = GUIDE_CHAPTERS.filter((c) => {
    try {
      return c.goal(state);
    } catch {
      return false;
    }
  }).length;
  return { done, total: GUIDE_CHAPTERS.length };
}
