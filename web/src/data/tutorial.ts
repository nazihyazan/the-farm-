import type { GameState } from '../types';
import { amountOf, levelOf } from '../game/format';

export type TutorialPhase = 'move' | 'create';

export interface TutorialStep {
  id: string;
  phase: TutorialPhase;
  title: string;
  description: string;
  /** Rust loaded into the editor. `null` marks the research step. */
  code: string | null;
  goalLabel: string;
  goal: (state: GameState) => boolean;
  progress: (state: GameState) => string;
}

const movesOf = (state: GameState) => state.stats.moves ?? 0;
const tillsOf = (state: GameState) => state.stats.tills ?? 0;
const harvestsOf = (state: GameState) => state.stats.total_harvests ?? 0;
const plantedOf = (state: GameState) => state.stats.plants_planted ?? 0;

/**
 * The guided academy: first learn to move the drone and its world, then
 * learn to create objects yourself. Every goal is checked against the
 * committed farm state, so cumulative progress is kept across shifts.
 */
export const TUTORIAL_STEPS: TutorialStep[] = [
  {
    id: 'walk-east',
    phase: 'move',
    title: 'Move the drone',
    description:
      'The farm is a board of low-poly objects, and your drone only moves when Rust says so. Call move_dir to take a single step in a direction.',
    code: `use farm::*;

fn main() {
    move_dir(Direction::East);
}
`,
    goalLabel: 'Move 1 tile',
    goal: (state) => movesOf(state) >= 1,
    progress: (state) => `${movesOf(state).toLocaleString('en-US')} / 1 moves`,
  },
  {
    id: 'walk-square',
    phase: 'move',
    title: 'Walk a square',
    description:
      'Chain moves into a path. On a 1×1 field the drone wraps back onto the same tile, but every call still counts as a real move.',
    code: `use farm::*;

fn main() {
    loop {
        move_dir(Direction::East);
        move_dir(Direction::North);
        move_dir(Direction::West);
        move_dir(Direction::South);
    }
}
`,
    goalLabel: 'Make 5 moves',
    goal: (state) => movesOf(state) >= 5,
    progress: (state) => `${movesOf(state).toLocaleString('en-US')} / 5 moves`,
  },
  {
    id: 'first-cut',
    phase: 'create',
    title: 'Harvest wild grass',
    description:
      'Grass is a low-poly object that sprouts by itself on empty grassland. Harvest it when can_harvest() is true to gather Hay for research.',
    code: `use farm::*;

fn main() {
    loop {
        if can_harvest() {
            harvest();
        }
    }
}
`,
    goalLabel: 'Harvest 1 crop',
    goal: (state) => harvestsOf(state) >= 1,
    progress: (state) => `${harvestsOf(state).toLocaleString('en-US')} / 1 harvests`,
  },
  {
    id: 'first-soil',
    phase: 'create',
    title: 'Till the ground',
    description:
      'Harvest first to clear the tile, then call till() on the empty Grassland to flip it into Soil. Soil is the bed for crops your code plants itself.',
    code: `use farm::*;

fn main() {
    for _ in 0..40 {
        if can_harvest() {
            harvest();
        }
        if get_entity_type().is_none() && get_ground_type() == Ground::Grassland {
            till();
            break;
        }
    }
}
`,
    goalLabel: 'Till 1 tile',
    goal: (state) => tillsOf(state) >= 1,
    progress: (state) => `${tillsOf(state).toLocaleString('en-US')} / 1 tilled`,
  },
  {
    id: 'unlock-planting',
    phase: 'create',
    title: 'Unlock planting',
    description:
      'Your Hay is seed capital. Open Research and buy Planting for 8 Hay — that unlocks the plant() call in Rust.',
    code: null,
    goalLabel: 'Planting research level 1',
    goal: (state) => levelOf(state, 'plant') >= 1,
    progress: (state) =>
      `${amountOf(state, 'hay').toLocaleString('en-US')} / 8 Hay · Planting Lv ${levelOf(state, 'plant')}`,
  },
  {
    id: 'plant-grass',
    phase: 'create',
    title: 'Create a plant',
    description:
      'No more waiting for wild grass. On the empty tile, call plant(Entity::Grass) and let your code create a new low-poly crop from nothing.',
    code: `use farm::*;

fn main() {
    if get_entity_type().is_none() {
        plant(Entity::Grass);
    }
}
`,
    goalLabel: 'Plant 1 crop',
    goal: (state) => plantedOf(state) >= 1 && levelOf(state, 'plant') >= 1,
    progress: (state) => `${plantedOf(state).toLocaleString('en-US')} / 1 planted`,
  },
  {
    id: 'full-cycle',
    phase: 'create',
    title: 'Close the loop',
    description:
      'Keep creating: harvest ripe grass, plant a fresh blade whenever the tile is empty, and step East to keep moving. Newly planted grass needs about a second to grow.',
    code: `use farm::*;

fn main() {
    loop {
        if can_harvest() {
            harvest();
        }
        if get_entity_type().is_none() {
            plant(Entity::Grass);
        }
        move_dir(Direction::East);
    }
}
`,
    goalLabel: 'Plant 5 crops',
    goal: (state) => plantedOf(state) >= 5,
    progress: (state) => `${plantedOf(state).toLocaleString('en-US')} / 5 planted`,
  },
];

export interface TutorialProgress {
  steps: TutorialStep[];
  completed: boolean[];
  done: number;
  total: number;
  currentIndex: number | null;
  complete: boolean;
}

export function tutorialProgress(state: GameState): TutorialProgress {
  const completed = TUTORIAL_STEPS.map((step) => {
    try {
      return step.goal(state);
    } catch {
      return false;
    }
  });
  const done = completed.filter(Boolean).length;
  const currentIndex = completed.findIndex((value) => !value);
  return {
    steps: TUTORIAL_STEPS,
    completed,
    done,
    total: TUTORIAL_STEPS.length,
    currentIndex: currentIndex === -1 ? null : currentIndex,
    complete: currentIndex === -1,
  };
}

export function tutorialPhaseLabel(step: TutorialStep): string {
  return step.phase === 'move' ? 'Learn to move' : 'Learn to create';
}
