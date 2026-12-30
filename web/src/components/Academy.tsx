import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  ChevronDown,
  CircleCheck,
  Clock,
  Code2,
  Eye,
  EyeOff,
  FileCode2,
  Lightbulb,
  ListChecks,
  Lock,
  Map as MapIcon,
  MapPin,
  Play,
  RotateCcw,
  Sparkles,
  Target,
  TriangleAlert,
  X,
} from 'lucide-react';
import type { Catalog, RunResponse } from '../types';
import { runProgram } from '../api';
import { BrandMark } from '../icons';
import { CodeEditor, type CodeEditorHandle } from './CodeEditor';
import { LessonStage } from './LessonStage';
import { PlotChips, RunOutput, inlineCode } from './LessonBits';
import type { ReplayEngine } from '../game/replay';
import type { Season } from '../game/seasons';
import {
  ACADEMY_CHAPTERS,
  ACADEMY_LESSONS,
  ACADEMY_TOTAL_LESSONS,
  TOTAL_XP,
  academyProgress,
  getChapter,
  getLesson,
  isLessonUnlocked,
  nextLesson,
  rankForXp,
  validateLesson,
  type AcademyLesson,
  type LessonRunResult,
} from '../data/academy';

interface AcademyProps {
  catalog: Catalog;
  completedIds: string[];
  onComplete: (lessonId: string) => void;
  onResetProgress: () => void;
  onClose: () => void;
  season?: Season;
}

interface Attempt {
  response: RunResponse;
  validation: LessonRunResult;
  firstClear: boolean;
}

// ---------------------------------------------------------------------------
// Academy shell
// ---------------------------------------------------------------------------

export function Academy({ catalog, completedIds, onComplete, onResetProgress, onClose, season = 'summer' }: AcademyProps) {
  const initialIdRef = useRef<string>('');
  if (!initialIdRef.current) {
    const summary = academyProgress(completedIds);
    initialIdRef.current =
      summary.currentLessonId ?? ACADEMY_LESSONS[ACADEMY_LESSONS.length - 1].id;
  }

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const mapScrollRef = useRef<HTMLDivElement | null>(null);
  const lessonScrollRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<CodeEditorHandle | null>(null);
  const engineRef = useRef<ReplayEngine | null>(null);
  const codeRef = useRef('');
  const completedRef = useRef(completedIds);
  completedRef.current = completedIds;
  const runningRef = useRef(false);
  const runTokenRef = useRef(0);
  const resetTimerRef = useRef<number | null>(null);

  const [selectedId, setSelectedId] = useState(initialIdRef.current);
  const lesson = getLesson(selectedId) ?? ACADEMY_LESSONS[0];
  const [code, setCode] = useState(lesson.starter);
  codeRef.current = code;

  const [running, setRunning] = useState(false);
  const [stageStatus, setStageStatus] = useState<string>('idle');
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [justPassed, setJustPassed] = useState(false);
  const [hintsShown, setHintsShown] = useState(0);
  const [solutionOpen, setSolutionOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [resetArmed, setResetArmed] = useState(false);

  const progress = useMemo(() => academyProgress(completedIds), [completedIds]);
  const currentLesson = progress.currentLessonId ? getLesson(progress.currentLessonId) : undefined;
  const chapter = getChapter(lesson.chapter) ?? ACADEMY_CHAPTERS[0];
  const upNext = nextLesson(lesson.id);
  const trainingStart = useMemo(() => lesson.buildState(catalog.initial_state), [lesson, catalog]);
  const lessonDone = progress.completedSet.has(lesson.id);

  // One-shot setup: focus the overlay, lock page scroll, restore focus on close.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    overlayRef.current?.focus({ preventScroll: true });
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      previous?.focus?.({ preventScroll: true });
    };
  }, []);

  // Escape closes the mobile map drawer first, then the Academy itself.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (mapOpen) {
        setMapOpen(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [mapOpen, onClose]);

  useEffect(
    () => () => {
      if (resetTimerRef.current != null) window.clearTimeout(resetTimerRef.current);
    },
    [],
  );

  // Keep the trail map centred on the selected waypoint so the player always
  // sees where they stand on the path.
  useEffect(() => {
    const scroller = mapScrollRef.current;
    if (!scroller) return;
    const node = scroller.querySelector<HTMLElement>('.academy-node.is-selected');
    if (!node) return;
    const scrollerRect = scroller.getBoundingClientRect();
    const nodeRect = node.getBoundingClientRect();
    const top =
      scroller.scrollTop +
      nodeRect.top -
      scrollerRect.top -
      (scroller.clientHeight - nodeRect.height) / 2;
    scroller.scrollTop = Math.max(0, top);
  }, [selectedId, mapOpen]);

  const selectLesson = useCallback((next: AcademyLesson) => {
    runTokenRef.current += 1;
    runningRef.current = false;
    setRunning(false);
    setSelectedId(next.id);
    setCode(next.starter);
    codeRef.current = next.starter;
    setAttempt(null);
    setJustPassed(false);
    setHintsShown(0);
    setSolutionOpen(false);
    setMapOpen(false);
    if (lessonScrollRef.current) lessonScrollRef.current.scrollTop = 0;
  }, []);

  // Alt+←/→ steps through unlocked lessons without leaving the editor
  // (ported from the Electron edition; plain arrows stay with the editor).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      e.stopPropagation();
      const unlocked = ACADEMY_LESSONS.filter((item) => isLessonUnlocked(item.id, completedIds));
      if (!unlocked.length) return;
      const current = unlocked.findIndex((item) => item.id === lesson.id);
      const targetIndex =
        e.key === 'ArrowLeft'
          ? current <= 0
            ? 0
            : current - 1
          : current < 0
            ? 0
            : Math.min(unlocked.length - 1, current + 1);
      const target = unlocked[targetIndex];
      if (target && target.id !== lesson.id) selectLesson(target);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [completedIds, lesson.id, selectLesson]);

  const handleCodeChange = useCallback((next: string) => {
    codeRef.current = next;
    setCode(next);
  }, []);

  const getExec = useCallback(() => {
    const eng = engineRef.current;
    return eng && eng.active ? eng.execSnapshot() : null;
  }, []);

  const runLesson = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    const token = ++runTokenRef.current;
    const activeLesson = lesson;
    const source = codeRef.current;
    setRunning(true);
    setAttempt(null);
    setJustPassed(false);

    try {
      // Every attempt runs on a fresh, deterministic training plot built from
      // the catalog base — never on the player's saved farm.
      const start = activeLesson.buildState(catalog.initial_state);
      const response = await runProgram(source, start);
      if (token !== runTokenRef.current) return;
      const validation = validateLesson(activeLesson, { code: source, response, start });
      const firstClear = !completedRef.current.includes(activeLesson.id);
      setAttempt({ response, validation, firstClear });
      if (validation.passed) {
        setJustPassed(true);
        if (firstClear) onComplete(activeLesson.id);
      }
    } catch (err: unknown) {
      if (token !== runTokenRef.current) return;
      const message = err instanceof Error ? err.message : 'Could not run the lesson.';
      setAttempt({
        response: { ok: false, phase: 'runtime', message },
        validation: {
          passed: false,
          checks: activeLesson.goals.map((label) => ({ label, passed: false })),
        },
        firstClear: false,
      });
    } finally {
      if (token === runTokenRef.current) {
        runningRef.current = false;
        setRunning(false);
      }
    }
  }, [lesson, catalog, onComplete]);

  const resetCode = useCallback(() => {
    setCode(lesson.starter);
    codeRef.current = lesson.starter;
    setAttempt(null);
    setJustPassed(false);
    editorRef.current?.focus();
  }, [lesson]);

  const loadSolution = useCallback(() => {
    setCode(lesson.solution);
    codeRef.current = lesson.solution;
    setAttempt(null);
    setJustPassed(false);
    editorRef.current?.focus();
  }, [lesson]);

  const handleResetClick = useCallback(() => {
    if (!resetArmed) {
      setResetArmed(true);
      if (resetTimerRef.current != null) window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = window.setTimeout(() => {
        resetTimerRef.current = null;
        setResetArmed(false);
      }, 4500);
      return;
    }
    if (resetTimerRef.current != null) window.clearTimeout(resetTimerRef.current);
    resetTimerRef.current = null;
    setResetArmed(false);
    onResetProgress();
    runTokenRef.current += 1;
    runningRef.current = false;
    setRunning(false);
    const first = ACADEMY_LESSONS[0];
    setSelectedId(first.id);
    setCode(first.starter);
    codeRef.current = first.starter;
    setAttempt(null);
    setJustPassed(false);
    setHintsShown(0);
    setSolutionOpen(false);
  }, [resetArmed, onResetProgress]);

  // Result lookups for the checklist.
  const checkByLabel = new Map<string, boolean>();
  if (attempt) for (const check of attempt.validation.checks) checkByLabel.set(check.label, check.passed);
  const passedGoals = lesson.goals.filter((label) => checkByLabel.get(label) === true).length;

  const earnedNow = attempt?.firstClear ? lesson.xp : 0;
  const rankUp =
    justPassed && attempt?.firstClear
      ? rankForXp(Math.max(0, progress.xp - earnedNow)).index < progress.rank.index
      : false;

  const rank = progress.rank;
  const rankTitle = rank.rank.title;

  return (
    <div
      ref={overlayRef}
      className="academy-overlay academy-trail"
      role="dialog"
      aria-modal="true"
      aria-labelledby="academy-title"
      tabIndex={-1}
    >
      <header className="academy-top">
        <div className="academy-brand">
          <BrandMark size={34} />
          <div className="academy-brand-text">
            <span className="academy-eyebrow">Real Rust · 35 lessons</span>
            <h2 id="academy-title">
              Rust Trail <em>Academy</em>
            </h2>
          </div>
        </div>

        <div
          className="academy-top-progress"
          aria-label={`${rankTitle} rank, ${progress.xp} of ${TOTAL_XP} XP, ${progress.completedCount} of ${progress.total} lessons complete`}
        >
          <div className="academy-rank-line">
            <span className="academy-rank-chip">
              <Award size={13} /> {rankTitle}
            </span>
            <span className="academy-top-stat">
              {progress.xp.toLocaleString('en-US')} / {TOTAL_XP.toLocaleString('en-US')} XP
            </span>
            <span className="academy-top-stat academy-top-lessons">
              {progress.completedCount} / {progress.total} lessons
            </span>
          </div>
          <div
            className={`academy-rank-bar ${rank.next ? '' : 'is-max'}`}
            role="progressbar"
            aria-label="Progress to next rank"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={rank.percentToNext}
          >
            <span style={{ width: `${rank.percentToNext}%` }} />
          </div>
          <span className="academy-rank-next">
            {rank.next
              ? `${rank.percentToNext}% to ${rank.next.title} · ${rank.next.threshold - progress.xp} XP to go`
              : 'Max rank reached — Rust Farmer Legend'}
          </span>
        </div>

        <div className="academy-top-actions">
          <button
            type="button"
            className="academy-map-toggle"
            aria-expanded={mapOpen}
            aria-controls="academy-trail-map"
            onClick={() => setMapOpen((v) => !v)}
          >
            <MapIcon size={15} /> Trail map
          </button>
          <button
            type="button"
            className="academy-close-btn"
            aria-label="Close Rust Trail Academy"
            title="Back to the farm (Esc)"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
      </header>

      <div className="academy-body">
        {mapOpen && (
          <button
            type="button"
            className="academy-map-scrim"
            aria-label="Close trail map"
            tabIndex={-1}
            onClick={() => setMapOpen(false)}
          />
        )}

        <aside
          id="academy-trail-map"
          className={`academy-map ${mapOpen ? 'is-open' : ''}`}
          aria-label="Rust Trail lesson map"
        >
          <div className="academy-map-head">
            <div className="academy-map-title-row">
              <span className="eyebrow">Rust Trail · all stages</span>
              <span className="academy-map-count">
                {progress.completedCount}/{progress.total} lessons
              </span>
            </div>
            <div
              className="academy-trail-bar"
              role="progressbar"
              aria-label="Lessons complete"
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.completedCount}
            >
              <span style={{ width: `${(progress.completedCount / progress.total) * 100}%` }} />
            </div>
            <p className="academy-map-rank">
              <Award size={13} /> {rankTitle}
              <span> · {progress.xp.toLocaleString('en-US')} XP</span>
            </p>
            <p className="academy-map-blurb">{rank.rank.blurb}</p>
            <p className="academy-map-now">
              <MapPin size={11} aria-hidden="true" />
              <span>
                You are here:{' '}
                <strong>{currentLesson ? currentLesson.title : 'All 35 lessons complete'}</strong>
              </span>
            </p>
          </div>

          <div className="academy-map-scroll" ref={mapScrollRef}>
            {ACADEMY_CHAPTERS.map((chap) => {
              const lessons = chap.lessonIds
                .map((id) => getLesson(id))
                .filter((item): item is AcademyLesson => Boolean(item));
              const doneCount = lessons.filter((item) => progress.completedSet.has(item.id)).length;
              const chapterComplete = doneCount === lessons.length;
              const chapterCurrent = lessons.some((item) => item.id === progress.currentLessonId);
              return (
                <section
                  key={chap.id}
                  className={`academy-chapter ${chapterComplete ? 'is-done' : ''} ${
                    chapterCurrent ? 'is-current' : ''
                  }`}
                >
                  <header className="academy-chapter-head">
                    <span className={`academy-chapter-num ${chapterComplete ? 'is-done' : ''}`}>
                      0{chap.id}
                    </span>
                    <div className="academy-chapter-text">
                      <h4>{chap.title}</h4>
                      <p>{chap.tagline}</p>
                    </div>
                    <span className="academy-chapter-count">
                      {doneCount}/{lessons.length}
                    </span>
                  </header>
                  <ol className="academy-nodes">
                    {lessons.map((item) => {
                      const done = progress.completedSet.has(item.id);
                      const unlocked = isLessonUnlocked(item.id, progress.completedSet);
                      const current = progress.currentLessonId === item.id;
                      const selected = lesson.id === item.id;
                      return (
                        <li
                          key={item.id}
                          className={`academy-step ${done ? 'is-done' : ''} ${
                            !unlocked ? 'is-locked' : ''
                          } ${current ? 'is-current' : ''}`}
                        >
                          <button
                            type="button"
                            className={[
                              'academy-node',
                              done ? 'is-done' : '',
                              !unlocked ? 'is-locked' : '',
                              current ? 'is-current' : '',
                              selected ? 'is-selected' : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            disabled={!unlocked}
                            aria-current={selected ? 'step' : undefined}
                            title={
                              unlocked
                                ? `${item.title} · +${item.xp} XP`
                                : 'Locked — finish the previous lesson to unlock'
                            }
                            onClick={() => selectLesson(item)}
                          >
                            <span className="academy-node-mark" aria-hidden="true">
                              {done ? (
                                <Check size={13} strokeWidth={3} />
                              ) : unlocked ? (
                                item.index
                              ) : (
                                <Lock size={12} />
                              )}
                            </span>
                            <span className="academy-node-text">
                              <span className="academy-node-title">{item.title}</span>
                              <span className="academy-node-sub">{item.concept}</span>
                            </span>
                            <span className="academy-node-xp">
                              {done ? `+${item.xp}` : `${item.xp} XP`}
                            </span>
                            {current && !done && (
                              <span className="academy-node-here" aria-hidden="true">
                                NEXT
                              </span>
                            )}
                            <span className="sr-only">
                              {done ? 'completed' : unlocked ? 'unlocked' : 'locked'}
                              {current ? ', current lesson' : ''}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                </section>
              );
            })}
          </div>

          <div className="academy-map-foot">
            <div className="academy-map-foot-row">
              <span className="academy-map-foot-note">35 real Rust lessons · easy → hard</span>
              <button
                type="button"
                className={`academy-reset-btn ${resetArmed ? 'is-armed' : ''}`}
                onClick={handleResetClick}
                disabled={progress.completedCount === 0 && !resetArmed}
                title={
                  resetArmed
                    ? 'Click again to wipe all Academy progress'
                    : 'Clear all Rust Trail lesson results'
                }
              >
                <RotateCcw size={12} />
                {resetArmed ? 'Click again to reset' : 'Reset progress'}
              </button>
            </div>
            {resetArmed && (
              <p className="academy-reset-warn" role="status">
                This clears every lesson result, XP and rank. Your main farm save is untouched. Click again to
                confirm.
              </p>
            )}
          </div>
        </aside>

        <main
          className="academy-main"
          aria-label={`Lesson ${lesson.index}: ${lesson.title}`}
          data-lesson-id={lesson.id}
          data-passed={justPassed ? 'true' : 'false'}
        >
          <div className="academy-lesson-head">
            <div className="academy-lesson-title-wrap">
              <div className="academy-crumb">
                <span className="academy-crumb-chip">Chapter {chapter.id}</span>
                <span>{chapter.title}</span>
                <span className="academy-crumb-dot" aria-hidden="true">
                  ·
                </span>
                <span>
                  Lesson {lesson.index} of {ACADEMY_TOTAL_LESSONS}
                </span>
              </div>
              <h3>{lesson.title}</h3>
            </div>
            <div className="academy-lesson-tags">
              <span className="academy-tag is-xp">+{lesson.xp} XP</span>
              <span className="academy-tag is-concept">
                <Code2 size={12} /> {lesson.concept}
              </span>
              <span className="academy-tag">
                <Clock size={12} /> ~{lesson.minutes} min
              </span>
              {lessonDone && (
                <span className="academy-tag is-done">
                  <CircleCheck size={12} /> Completed
                </span>
              )}
            </div>
          </div>

          <div className="academy-lesson-scroll" ref={lessonScrollRef}>
            <section className="academy-brief" aria-label="Objective">
              <div className="academy-brief-main">
                <span className="academy-brief-icon" aria-hidden="true">
                  <Target size={16} />
                </span>
                <div>
                  <span className="eyebrow">Your task</span>
                  <p>{inlineCode(lesson.objective)}</p>
                </div>
              </div>
              <PlotChips start={trainingStart} />
            </section>

            <div className="academy-work">
              <section className="academy-editor-card" aria-label="Lesson code editor">
                <header className="academy-editor-head">
                  <div className="academy-file">
                    <FileCode2 size={14} />
                    <span>lesson_{String(lesson.index).padStart(2, '0')}.rs</span>
                  </div>
                  <button
                    type="button"
                    className="academy-mini-btn"
                    onClick={resetCode}
                    disabled={running || code === lesson.starter}
                    title="Restore this lesson's starter code"
                  >
                    <RotateCcw size={12} /> Reset code
                  </button>
                </header>
                <div className="academy-editor-host">
                  <CodeEditor
                    ref={editorRef}
                    value={code}
                    onChange={handleCodeChange}
                    onRun={runLesson}
                    getExec={getExec}
                    execStatus={stageStatus}
                  />
                </div>
                <footer className="academy-editor-foot">
                  <span className="academy-kbd-hint">
                    <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Enter</kbd> runs the lesson
                  </span>
                  <button
                    type="button"
                    className={`run-btn academy-run-btn ${running ? 'is-running' : ''}`}
                    onClick={runLesson}
                    disabled={running}
                  >
                    {running ? (
                      <>
                        <span className="spinner dark" /> Compiling &amp; running…
                      </>
                    ) : (
                      <>
                        <Play size={13} fill="currentColor" /> Run lesson
                      </>
                    )}
                  </button>
                </footer>
              </section>

              <div className="academy-side">
                <LessonStage
                  key={lesson.id}
                  startState={trainingStart}
                  response={attempt?.response ?? null}
                  engineRef={engineRef}
                  busy={running}
                  idleHint="Run lesson to compile Rust and watch the farm."
                  season={season}
                  onStatusChange={setStageStatus}
                />

                <section className="academy-card academy-goals-card" aria-label="Lesson checklist">
                  <header className="academy-card-head">
                    <ListChecks size={14} />
                    <h4>Checklist</h4>
                    <span className="academy-card-meta">
                      {attempt ? `${passedGoals}/${lesson.goals.length} passed` : `${lesson.goals.length} goals`}
                    </span>
                  </header>
                  <ul className="academy-goals">
                    {lesson.goals.map((label) => {
                      const hasResult = Boolean(attempt);
                      const passed = checkByLabel.get(label) === true;
                      const stateClass = !hasResult ? 'is-pending' : passed ? 'is-pass' : 'is-fail';
                      return (
                        <li key={label} className={`academy-goal ${stateClass}`}>
                          <span className="academy-goal-mark" aria-hidden="true">
                            {!hasResult ? (
                              <span className="academy-goal-dot" />
                            ) : passed ? (
                              <Check size={12} strokeWidth={3} />
                            ) : (
                              <X size={12} strokeWidth={3} />
                            )}
                          </span>
                          <span className="academy-goal-text">{inlineCode(label)}</span>
                          <span className="sr-only">
                            {!hasResult ? 'not checked yet' : passed ? 'passed' : 'not met'}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  {attempt &&
                    (attempt.validation.passed ? (
                      <p className="academy-goals-verdict is-pass">
                        <CircleCheck size={13} /> Every goal checked — lesson cleared.
                      </p>
                    ) : (
                      <p className="academy-goals-verdict is-fail">
                        <TriangleAlert size={13} /> Not yet — fix the red goals and run again.
                      </p>
                    ))}
                </section>

                {justPassed && attempt && (
                  <section className="academy-pass-card" role="status" aria-live="polite">
                    <div className="academy-pass-glow" aria-hidden="true" />
                    <div className="academy-pass-head">
                      <span className="academy-pass-medal" aria-hidden="true">
                        <Sparkles size={18} />
                      </span>
                      <div>
                        <span className="academy-pass-eyebrow">
                          {upNext ? 'Lesson cleared' : 'Trail complete'}
                        </span>
                        <h4>
                          {upNext
                            ? attempt.firstClear
                              ? `+${lesson.xp} XP earned!`
                              : 'Reviewed & verified'
                            : 'All 35 lessons cleared!'}
                        </h4>
                      </div>
                    </div>
                    <p className="academy-pass-copy">
                      {upNext ? (
                        <>
                          {attempt.firstClear
                            ? `“${lesson.title}” is complete.`
                            : `“${lesson.title}” already counted — your XP stays banked.`}{' '}
                          {rankUp
                            ? `Rank up! You are now ${rankTitle}.`
                            : `Next up: ${upNext.title} (+${upNext.xp} XP).`}
                        </>
                      ) : (
                        <>
                          You reached <strong>{rankTitle}</strong> with{' '}
                          {progress.xp.toLocaleString('en-US')} XP. Every chapter, from the first{' '}
                          <code>println!</code> to your drone fleet, is done.
                        </>
                      )}
                    </p>
                    <div className="academy-pass-actions">
                      {upNext ? (
                        <>
                          <button
                            type="button"
                            className="primary-btn academy-next-btn"
                            onClick={() => selectLesson(upNext)}
                          >
                            Next lesson <ArrowRight size={15} />
                          </button>
                          <button
                            type="button"
                            className="ghost-btn academy-stay-btn"
                            onClick={() => setJustPassed(false)}
                          >
                            Stay &amp; review
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="primary-btn academy-next-btn"
                            onClick={onClose}
                          >
                            Back to the farm <ArrowRight size={15} />
                          </button>
                          {!progress.allComplete && (
                            <button
                              type="button"
                              className="ghost-btn academy-stay-btn"
                              onClick={() => setJustPassed(false)}
                            >
                              Stay &amp; review
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </section>
                )}

                {attempt && <RunOutput response={attempt.response} />}

                <section className="academy-card academy-hints-card" aria-label="Hints">
                  <header className="academy-card-head">
                    <Lightbulb size={14} />
                    <h4>Hints</h4>
                    <span className="academy-card-meta">
                      {hintsShown}/{lesson.hints.length} revealed
                    </span>
                  </header>
                  {hintsShown > 0 && (
                    <ol className="academy-hint-list">
                      {lesson.hints.slice(0, hintsShown).map((hint, i) => (
                        <li key={i} className="academy-hint">
                          <span className="academy-hint-num">{i + 1}</span>
                          <span>{inlineCode(hint)}</span>
                        </li>
                      ))}
                    </ol>
                  )}
                  <button
                    type="button"
                    className="academy-hint-btn"
                    disabled={hintsShown >= lesson.hints.length}
                    onClick={() => setHintsShown((n) => Math.min(lesson.hints.length, n + 1))}
                  >
                    {hintsShown >= lesson.hints.length
                      ? 'All hints revealed'
                      : hintsShown === 0
                        ? 'Reveal a hint'
                        : `Reveal hint ${hintsShown + 1} of ${lesson.hints.length}`}
                  </button>
                </section>

                <section
                  className={`academy-card academy-solution-card ${solutionOpen ? 'is-open' : ''}`}
                  aria-label="Reference solution"
                >
                  <button
                    type="button"
                    className="academy-solution-toggle"
                    aria-expanded={solutionOpen}
                    onClick={() => setSolutionOpen((v) => !v)}
                  >
                    {solutionOpen ? <EyeOff size={14} /> : <Eye size={14} />}
                    <span>{solutionOpen ? 'Hide reference solution' : 'Reveal reference solution'}</span>
                    <ChevronDown size={14} className="academy-solution-chevron" />
                  </button>
                  {solutionOpen && (
                    <div className="academy-solution-body">
                      <p>
                        Try to make each goal pass yourself first. Loading this solution replaces your editor
                        code — it never runs or completes the lesson automatically.
                      </p>
                      <pre className="academy-solution-code">
                        <code>{lesson.solution}</code>
                      </pre>
                      <div className="academy-solution-actions">
                        <button
                          type="button"
                          className="academy-mini-btn"
                          onClick={loadSolution}
                          disabled={running}
                        >
                          <Code2 size={12} /> Load into editor
                        </button>
                        <span className="academy-solution-note">Then press Run lesson to test it.</span>
                      </div>
                    </div>
                  )}
                </section>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
