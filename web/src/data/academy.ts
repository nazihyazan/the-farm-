/**
 * Rust Trail Academy — the public curriculum, rank and progress API.
 *
 * 35 graded lessons across 6 chapters, from the first `println!` to a
 * multi-drone harvesting capstone. Lessons gate strictly in order: a lesson
 * unlocks when the one before it is complete. Progress lives in its own
 * localStorage entry (`rewritten-academy-progress-v1`) and never touches the
 * main farm save (`rewritten-farm-save-v1`).
 */

import type { GameState } from '../types';
import {
  RUN_CHECK_LABEL,
  stripComments,
  extractLines,
  trainingState,
  type AcademyChapter,
  type AcademyLesson,
  type LessonCheck,
  type LessonRunContext,
  type LessonRunResult,
  type LessonSeed,
} from './academyShared';
import { LESSONS_GETTING_STARTED_AND_LOOPS } from './academyLessons1';
import { LESSONS_BRANCHING_AND_TYPES } from './academyLessons2';
import { LESSONS_COLLECTIONS_AND_AUTOMATION } from './academyLessons3';

export * from './academyShared';

export const ACADEMY_PROGRESS_KEY = 'rewritten-academy-progress-v1';

// ---------------------------------------------------------------------------
// Curriculum
// ---------------------------------------------------------------------------

const LESSON_SEEDS: LessonSeed[] = [
  ...LESSONS_GETTING_STARTED_AND_LOOPS,
  ...LESSONS_BRANCHING_AND_TYPES,
  ...LESSONS_COLLECTIONS_AND_AUTOMATION,
];

function evaluateSeed(
  goals: string[],
  seed: LessonSeed,
  ctx: LessonRunContext,
): LessonRunResult {
  const res = ctx.response;
  if (!res.ok) {
    // Compile errors and runtime panics fail the compile/run goal and every
    // goal that depends on a finished run.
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

function buildLesson(seed: LessonSeed, index: number): AcademyLesson {
  const goals = [RUN_CHECK_LABEL, ...seed.goals];
  return {
    id: seed.id,
    chapter: seed.chapter,
    index: index + 1,
    title: seed.title,
    xp: seed.xp,
    minutes: seed.minutes,
    concept: seed.concept,
    summary: seed.summary,
    objective: seed.objective,
    starter: seed.starter,
    solution: seed.solution,
    hints: seed.hints,
    goals,
    buildState: (base: GameState) => trainingState(base, seed.spec),
    validate: (ctx: LessonRunContext) => evaluateSeed(goals, seed, ctx),
  };
}

export const ACADEMY_LESSONS: AcademyLesson[] = LESSON_SEEDS.map(buildLesson);
export const ACADEMY_TOTAL_LESSONS = ACADEMY_LESSONS.length;
export const TOTAL_XP = ACADEMY_LESSONS.reduce((sum, lesson) => sum + lesson.xp, 0);

const CHAPTER_SEEDS: Array<Pick<AcademyChapter, 'id' | 'title' | 'tagline' | 'description'>> = [
  {
    id: 1,
    title: 'Getting Started',
    tagline: 'First steps on the field',
    description: 'Print, move, comment, and wrap around the edges of a real farm.',
  },
  {
    id: 2,
    title: 'Loops',
    tagline: 'Repeat, nest, and wait',
    description: 'Let Rust repeat work across rows and tiles while crops grow.',
  },
  {
    id: 3,
    title: 'Branching & Sensing',
    tagline: 'Read the field, then decide',
    description: 'Use if / else, match, boolean logic, and break to react to real tiles.',
  },
  {
    id: 4,
    title: 'Types & Functions',
    tagline: 'Shape data with signatures',
    description: 'Cast numbers, pass &str, return bool and tuples, and put logic in functions.',
  },
  {
    id: 5,
    title: 'Collections & Iterators',
    tagline: 'Store, count, and transform',
    description: 'Arrays, Vec, String building, iterator chains, HashMap, and HashSet.',
  },
  {
    id: 6,
    title: 'Advanced & Automation',
    tagline: 'Options, structs, drones',
    description: 'if let, structs with methods, Result, recursion, closures, and drone fleets.',
  },
];

export const ACADEMY_CHAPTERS: AcademyChapter[] = CHAPTER_SEEDS.map((chapter) => ({
  ...chapter,
  lessonIds: ACADEMY_LESSONS.filter((lesson) => lesson.chapter === chapter.id).map(
    (lesson) => lesson.id,
  ),
}));

export function getLesson(id: string): AcademyLesson | undefined {
  return ACADEMY_LESSONS.find((lesson) => lesson.id === id);
}

/** Grades a finished run against a lesson's checklist. */
export function validateLesson(lesson: AcademyLesson, ctx: LessonRunContext): LessonRunResult {
  return lesson.validate(ctx);
}

export function getChapter(id: number): AcademyChapter | undefined {
  return ACADEMY_CHAPTERS.find((chapter) => chapter.id === id);
}

export function lessonNumber(id: string): number {
  return getLesson(id)?.index ?? 0;
}

export function nextLesson(id: string): AcademyLesson | null {
  const current = getLesson(id);
  if (!current) return null;
  return ACADEMY_LESSONS[current.index] ?? null; // index is 1-based, so this is the next one
}

export function previousLesson(id: string): AcademyLesson | null {
  const current = getLesson(id);
  if (!current || current.index <= 1) return null;
  return ACADEMY_LESSONS[current.index - 2] ?? null;
}

/** Strict sequential gating: lesson N is open once lesson N-1 is complete. */
export function isLessonUnlocked(lessonId: string, completedIds: Iterable<string>): boolean {
  const lesson = getLesson(lessonId);
  if (!lesson) return false;
  if (lesson.index === 1) return true;
  const done = completedIds instanceof Set ? completedIds : new Set(completedIds);
  return done.has(ACADEMY_LESSONS[lesson.index - 2].id);
}

// ---------------------------------------------------------------------------
// Ranks
// ---------------------------------------------------------------------------

export interface RankDef {
  title: string;
  /** Cumulative XP needed to reach this rank. */
  threshold: number;
  blurb: string;
}

export const RANKS: RankDef[] = [
  { title: 'Seedling', threshold: 0, blurb: 'A fresh sprout on the Rust Trail.' },
  { title: 'Sprout', threshold: 400, blurb: 'Printing and steering like a local.' },
  { title: 'Fieldhand', threshold: 900, blurb: 'Loops and branches are second nature now.' },
  { title: 'Harvester', threshold: 1500, blurb: 'Functions, tuples, and arrays are in your toolkit.' },
  { title: 'Farm Engineer', threshold: 2300, blurb: 'You compose types and iterate over data with confidence.' },
  { title: 'Rust Agronomist', threshold: 3200, blurb: 'Options, structs, and results bend to your will.' },
  { title: 'Harvest Legend', threshold: 4300, blurb: 'Recursion, closures, and drone fleets answer your call.' },
  { title: 'Rust Farmer Legend', threshold: 5000, blurb: 'Every lesson cleared — the whole trail is yours.' },
];

export interface RankProgress {
  rank: RankDef;
  index: number;
  next: RankDef | null;
  /** XP earned since reaching the current rank. */
  xpIntoRank: number;
  /** XP span between the current rank and the next one (0 at max rank). */
  xpForNext: number;
  /** 0–100 progress toward the next rank. */
  percentToNext: number;
}

export function rankForXp(xp: number): RankProgress {
  let index = 0;
  for (let i = 0; i < RANKS.length; i++) {
    if (xp >= RANKS[i].threshold) index = i;
  }
  const rank = RANKS[index];
  const next = RANKS[index + 1] ?? null;
  const xpIntoRank = Math.max(0, xp - rank.threshold);
  const xpForNext = next ? next.threshold - rank.threshold : 0;
  const percentToNext = next
    ? Math.max(0, Math.min(100, Math.round((xpIntoRank / xpForNext) * 100)))
    : 100;
  return { rank, index, next, xpIntoRank, xpForNext, percentToNext };
}

// ---------------------------------------------------------------------------
// Progress & persistence
// ---------------------------------------------------------------------------

export interface AcademyProgressSummary {
  /** Completed lesson ids, ordered by curriculum position. */
  completedIds: string[];
  completedSet: ReadonlySet<string>;
  completedCount: number;
  total: number;
  xp: number;
  totalXp: number;
  rank: RankProgress;
  /** First incomplete lesson, or null when the trail is complete. */
  currentLessonId: string | null;
  /** 0-based index of the current lesson, or -1 when everything is done. */
  currentIndex: number;
  allComplete: boolean;
}

export function academyProgress(completedIds: Iterable<string>): AcademyProgressSummary {
  const raw = new Set(completedIds);
  const ordered = ACADEMY_LESSONS.filter((lesson) => raw.has(lesson.id)).map(
    (lesson) => lesson.id,
  );
  const completedSet = new Set(ordered);
  const xp = ACADEMY_LESSONS.reduce(
    (sum, lesson) => sum + (completedSet.has(lesson.id) ? lesson.xp : 0),
    0,
  );
  const currentIndex = ACADEMY_LESSONS.findIndex((lesson) => !completedSet.has(lesson.id));
  return {
    completedIds: ordered,
    completedSet,
    completedCount: ordered.length,
    total: ACADEMY_TOTAL_LESSONS,
    xp,
    totalXp: TOTAL_XP,
    rank: rankForXp(xp),
    currentLessonId: currentIndex === -1 ? null : ACADEMY_LESSONS[currentIndex].id,
    currentIndex,
    allComplete: currentIndex === -1,
  };
}

/** Loads saved progress from localStorage, ignoring unknown or duplicate ids. */
export function loadAcademyProgress(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(ACADEMY_PROGRESS_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw) as { completedIds?: unknown } | unknown[];
    const entries = Array.isArray(data) ? data : data?.completedIds;
    if (!Array.isArray(entries)) return [];
    const valid = new Set(ACADEMY_LESSONS.map((lesson) => lesson.id));
    const seen = new Set<string>();
    const out: string[] = [];
    for (const entry of entries) {
      if (typeof entry === 'string' && valid.has(entry) && !seen.has(entry)) {
        seen.add(entry);
        out.push(entry);
      }
    }
    return academyProgress(out).completedIds;
  } catch {
    return [];
  }
}

/** Persists progress (ordered, deduplicated, validated) under the Academy key. */
export function saveAcademyProgress(completedIds: Iterable<string>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const ordered = academyProgress(completedIds).completedIds;
    localStorage.setItem(ACADEMY_PROGRESS_KEY, JSON.stringify({ completedIds: ordered }));
  } catch {
    // Storage can be unavailable (private mode); the trail still works in memory.
  }
}

/** Clears saved progress. Returns an empty list for convenience. */
export function resetAcademyProgress(): string[] {
  saveAcademyProgress([]);
  return [];
}
