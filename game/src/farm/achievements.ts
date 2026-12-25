// Achievements (trophies) earned from play. Pure logic so it can be tested
// without the UI. The UI keeps a `PlayStats` record in localStorage and asks
// which achievements are unlocked.

export interface PlayStats {
  runs: number; // deliberate Run presses (live preview does not count)
  harvests: number; // crops harvested across deliberate runs
  errors: number; // deliberate runs that ended with an error
  lessonsDone: number; // lessons completed
  lessonsTotal: number; // lessons in the game
}

export const EMPTY_STATS: PlayStats = {
  runs: 0,
  harvests: 0,
  errors: 0,
  lessonsDone: 0,
  lessonsTotal: 0,
};

export interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: string;
  unlocked: boolean;
  /** Progress from 0 to 1, for the trophy bar. */
  progress: number;
}

interface Definition {
  id: string;
  name: string;
  description: string;
  icon: string;
  goal: (s: PlayStats) => { value: number; target: number };
}

const DEFINITIONS: Definition[] = [
  {
    id: "first-run",
    name: "First Steps",
    description: "Press Run for the first time.",
    icon: "👣",
    goal: (s) => ({ value: s.runs, target: 1 }),
  },
  {
    id: "first-harvest",
    name: "Green Thumb",
    description: "Harvest your first crop with a Run.",
    icon: "🌾",
    goal: (s) => ({ value: s.harvests, target: 1 }),
  },
  {
    id: "tinkerer",
    name: "Tinkerer",
    description: "Press Run ten times.",
    icon: "🔧",
    goal: (s) => ({ value: s.runs, target: 10 }),
  },
  {
    id: "bumper-crop",
    name: "Bumper Crop",
    description: "Harvest 50 crops across your runs.",
    icon: "🥕",
    goal: (s) => ({ value: s.harvests, target: 50 }),
  },
  {
    id: "bug-hunter",
    name: "Bug Hunter",
    description: "Get through ten runs that ended with an error.",
    icon: "🐛",
    goal: (s) => ({ value: s.errors, target: 10 }),
  },
  {
    id: "getting-going",
    name: "Getting Going",
    description: "Finish five lessons.",
    icon: "📚",
    goal: (s) => ({ value: s.lessonsDone, target: 5 }),
  },
  {
    id: "master-farmer",
    name: "Master Farmer",
    description: "Finish every lesson.",
    icon: "🏆",
    goal: (s) => ({ value: s.lessonsDone, target: Math.max(1, s.lessonsTotal) }),
  },
];

export function achievements(stats: PlayStats): Achievement[] {
  return DEFINITIONS.map((d) => {
    const { value, target } = d.goal(stats);
    const progress = Math.min(1, Math.max(0, value / target));
    return {
      id: d.id,
      name: d.name,
      description: d.description,
      icon: d.icon,
      unlocked: value >= target,
      progress,
    };
  });
}

/** Ids of achievements that are unlocked in `after` but not in `before`. */
export function newlyUnlocked(before: PlayStats, after: PlayStats): Achievement[] {
  const was = new Set(achievements(before).filter((a) => a.unlocked).map((a) => a.id));
  return achievements(after).filter((a) => a.unlocked && !was.has(a.id));
}
