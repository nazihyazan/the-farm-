import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  ChevronDown,
  CircleCheck,
  Code2,
  Eye,
  EyeOff,
  FileCode2,
  Lightbulb,
  ListChecks,
  Lock,
  Map as MapIcon,
  Medal,
  Play,
  RotateCcw,
  Target,
  Trophy,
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
  MEDAL_POINTS,
  TRIALS,
  TRIALS_TOTAL,
  getLeague,
  getTrial,
  isTrialUnlocked,
  nextTrial,
  trialMedal,
  trialsProgress,
  validateTrial,
  type LessonRunResult,
  type MedalTier,
  type Trial,
  type TrialMedals,
} from '../data/trials';

interface TrialsProps {
  catalog: Catalog;
  medals: TrialMedals;
  onMedal: (trialId: string, tier: MedalTier) => void;
  onResetProgress: () => void;
  onClose: () => void;
  season?: Season;
}

interface TrialAttempt {
  response: RunResponse;
  validation: LessonRunResult;
  actions: number;
  medal: MedalTier | null;
  previous: MedalTier | undefined;
  /** True when the run set a new personal best (first clear or better medal). */
  newBest: boolean;
  firstClear: boolean;
}

const MEDAL_LABEL: Record<MedalTier, string> = {
  bronze: 'Bronze',
  silver: 'Silver',
  gold: 'Gold',
};

const MEDAL_ORDER: MedalTier[] = ['bronze', 'silver', 'gold'];

function medalRankOf(tier: MedalTier | undefined): number {
  return tier ? MEDAL_ORDER.indexOf(tier) + 1 : 0;
}

// ---------------------------------------------------------------------------
// Medal ladder
// ---------------------------------------------------------------------------

function MedalLadder({ trial, best, attempt }: { trial: Trial; best: MedalTier | undefined; attempt: TrialAttempt | null }) {
  const rows: Array<{ tier: MedalTier; requirement: string; detail: string }> = [
    { tier: 'bronze', requirement: 'Clear the checklist', detail: '1 pt' },
    { tier: 'silver', requirement: `≤ ${trial.silver} actions`, detail: '2 pts' },
    { tier: 'gold', requirement: `≤ ${trial.gold} actions`, detail: '3 pts' },
  ];
  return (
    <section className="academy-card trials-ladder-card" aria-label="Medal targets">
      <header className="academy-card-head">
        <Trophy size={14} />
        <h4>Medal targets</h4>
        <span className="academy-card-meta">{best ? `Best: ${MEDAL_LABEL[best]}` : 'Not cleared yet'}</span>
      </header>
      <ol className="trials-ladder">
        {rows.map((row) => {
          const earned = medalRankOf(best) >= medalRankOf(row.tier);
          const hitNow = attempt?.validation.passed && attempt.medal === row.tier;
          return (
            <li
              key={row.tier}
              className={`trials-ladder-step is-${row.tier} ${earned ? 'is-earned' : ''} ${hitNow ? 'is-hit' : ''}`}
              data-earned={earned ? 'true' : 'false'}
            >
              <span className="trials-ladder-medal" aria-hidden="true">
                <Medal size={15} />
              </span>
              <span className="trials-ladder-text">
                <strong>{MEDAL_LABEL[row.tier]}</strong>
                <span>{inlineCode(row.requirement)}</span>
              </span>
              <span className="trials-ladder-pts">{row.detail}</span>
              <span className="sr-only">
                {earned ? 'earned' : 'not earned yet'}
                {hitNow ? ', earned on this run' : ''}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Trials shell
// ---------------------------------------------------------------------------

export function Trials({ catalog, medals, onMedal, onResetProgress, onClose, season = 'summer' }: TrialsProps) {
  const initialIdRef = useRef<string>('');
  if (!initialIdRef.current) {
    const summary = trialsProgress(medals);
    initialIdRef.current = summary.currentTrialId ?? TRIALS[TRIALS.length - 1].id;
  }

  const overlayRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<CodeEditorHandle | null>(null);
  const engineRef = useRef<ReplayEngine | null>(null);
  const codeRef = useRef('');
  const medalsRef = useRef(medals);
  medalsRef.current = medals;
  const runningRef = useRef(false);
  const runTokenRef = useRef(0);
  const resetTimerRef = useRef<number | null>(null);

  const [selectedId, setSelectedId] = useState(initialIdRef.current);
  const trial = getTrial(selectedId) ?? TRIALS[0];
  const [code, setCode] = useState(trial.starter);
  codeRef.current = code;

  const [running, setRunning] = useState(false);
  const [stageStatus, setStageStatus] = useState<string>('idle');
  const [attempt, setAttempt] = useState<TrialAttempt | null>(null);
  const [justPassed, setJustPassed] = useState(false);
  const [hintsShown, setHintsShown] = useState(0);
  const [solutionOpen, setSolutionOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [resetArmed, setResetArmed] = useState(false);

  const progress = useMemo(() => trialsProgress(medals), [medals]);
  const league = getLeague(trial.league);
  const upNext = nextTrial(trial.id);
  const trialStart = useMemo(() => trial.buildState(catalog.initial_state), [trial, catalog]);
  const best = progress.medals[trial.id];
  const trialDone = Boolean(best);
  const currentBest = Math.max(medalRankOf(best), medalRankOf(attempt?.medal ?? undefined));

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

  // Escape closes the mobile league map first, then the Trials overlay itself.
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

  const selectTrial = useCallback((next: Trial) => {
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
  }, []);

  // Alt+←/→ steps through unlocked trials without leaving the editor
  // (ported from the Electron edition; plain arrows stay with the editor).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      e.stopPropagation();
      const unlocked = TRIALS.filter((item) => isTrialUnlocked(item.id, medals));
      if (!unlocked.length) return;
      const current = unlocked.findIndex((item) => item.id === trial.id);
      const targetIndex =
        e.key === 'ArrowLeft'
          ? current <= 0
            ? 0
            : current - 1
          : current < 0
            ? 0
            : Math.min(unlocked.length - 1, current + 1);
      const target = unlocked[targetIndex];
      if (target && target.id !== trial.id) selectTrial(target);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [medals, trial.id, selectTrial]);

  const handleCodeChange = useCallback((next: string) => {
    codeRef.current = next;
    setCode(next);
  }, []);

  const getExec = useCallback(() => {
    const eng = engineRef.current;
    return eng && eng.active ? eng.execSnapshot() : null;
  }, []);

  const runTrial = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    const token = ++runTokenRef.current;
    const activeTrial = trial;
    const source = codeRef.current;
    setRunning(true);
    setAttempt(null);
    setJustPassed(false);

    try {
      // Every attempt runs on a fresh, deterministic trial plot built from the
      // catalog base — never on the player's saved farm.
      const start = activeTrial.buildState(catalog.initial_state);
      const response = await runProgram(source, start);
      if (token !== runTokenRef.current) return;
      const validation = validateTrial(activeTrial, { code: source, response, start });
      const previous = medalsRef.current[activeTrial.id];
      if (response.ok && validation.passed) {
        const actions = response.result.meta.actions;
        const medal = trialMedal(activeTrial, actions);
        const newBest = medalRankOf(medal) > medalRankOf(previous);
        setAttempt({
          response,
          validation,
          actions,
          medal,
          previous,
          newBest,
          firstClear: !previous,
        });
        setJustPassed(true);
        onMedal(activeTrial.id, medal);
      } else {
        setAttempt({
          response,
          validation,
          actions: response.ok ? response.result.meta.actions : 0,
          medal: null,
          previous,
          newBest: false,
          firstClear: false,
        });
      }
    } catch (err: unknown) {
      if (token !== runTokenRef.current) return;
      const message = err instanceof Error ? err.message : 'Could not run the trial.';
      setAttempt({
        response: { ok: false, phase: 'runtime', message },
        validation: {
          passed: false,
          checks: activeTrial.goals.map((label) => ({ label, passed: false })),
        },
        actions: 0,
        medal: null,
        previous: medalsRef.current[activeTrial.id],
        newBest: false,
        firstClear: false,
      });
    } finally {
      if (token === runTokenRef.current) {
        runningRef.current = false;
        setRunning(false);
      }
    }
  }, [trial, catalog, onMedal]);

  const resetCode = useCallback(() => {
    setCode(trial.starter);
    codeRef.current = trial.starter;
    setAttempt(null);
    setJustPassed(false);
    editorRef.current?.focus();
  }, [trial]);

  const loadSolution = useCallback(() => {
    setCode(trial.solution);
    codeRef.current = trial.solution;
    setAttempt(null);
    setJustPassed(false);
    editorRef.current?.focus();
  }, [trial]);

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
    const first = TRIALS[0];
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
  const passedGoals = trial.goals.filter((label) => checkByLabel.get(label) === true).length;

  // Pass-card numbers.
  const earnedMedal = attempt?.medal ?? null;
  const pointsEarned =
    attempt?.newBest && earnedMedal
      ? MEDAL_POINTS[earnedMedal] - (attempt.previous ? MEDAL_POINTS[attempt.previous] : 0)
      : 0;
  const nextUpLocked = upNext ? !isTrialUnlocked(upNext.id, progress.medals) : false;
  const rankTitle = progress.rank.rank.title;

  const describeMedalRun = (): string => {
    if (!attempt || !earnedMedal) return '';
    const { actions } = attempt;
    if (earnedMedal === 'gold') {
      return `${actions} actions — at or under the ${trial.gold}-action Gold target.`;
    }
    if (earnedMedal === 'silver') {
      const gap = actions - trial.gold;
      return `${actions} actions — Silver. ${gap} action${gap === 1 ? '' : 's'} away from Gold (≤ ${trial.gold}).`;
    }
    return `${actions} actions — Bronze. Silver is at ≤ ${trial.silver} actions, Gold at ≤ ${trial.gold}.`;
  };

  return (
    <div
      ref={overlayRef}
      className="academy-overlay trials-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trials-title"
      tabIndex={-1}
    >
      <header className="academy-top trials-top">
        <div className="academy-brand">
          <BrandMark size={34} />
          <div className="academy-brand-text">
            <span className="academy-eyebrow">Harvest Trials · 4 leagues</span>
            <h2 id="trials-title">
              Harvest <em>Trials</em>
            </h2>
          </div>
        </div>

        <div
          className="academy-top-progress"
          aria-label={`${rankTitle} rank, ${progress.points} of ${progress.totalPoints} circuit points, ${progress.passedCount} of ${progress.total} trials cleared`}
        >
          <div className="academy-rank-line">
            <span className="academy-rank-chip">
              <Award size={13} /> {rankTitle}
            </span>
            <span className="academy-top-stat">
              {progress.points} / {progress.totalPoints} pts
            </span>
            <span className="academy-top-stat academy-top-lessons">
              {progress.passedCount} / {progress.total} trials
            </span>
          </div>
          <div
            className={`academy-rank-bar ${progress.rank.next ? '' : 'is-max'}`}
            role="progressbar"
            aria-label="Progress to next trial rank"
            aria-valuemin={0}
            aria-valuemax={progress.totalPoints}
            aria-valuenow={progress.points}
          >
            <span style={{ width: `${(progress.points / progress.totalPoints) * 100}%` }} />
          </div>
          <span className="academy-rank-next">
            {progress.rank.next
              ? `${progress.rank.next.threshold - progress.points} pts to ${progress.rank.next.title} · ${progress.goldCount} gold, ${progress.silverCount} silver, ${progress.bronzeCount} bronze`
              : 'Max rank reached — Harvest Legend'}
          </span>
        </div>

        <div className="academy-top-actions">
          <button
            type="button"
            className="academy-map-toggle"
            aria-expanded={mapOpen}
            aria-controls="trials-league-map"
            onClick={() => setMapOpen((v) => !v)}
          >
            <MapIcon size={15} /> Leagues
          </button>
          <button
            type="button"
            className="academy-close-btn"
            aria-label="Close Harvest Trials"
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
            aria-label="Close league map"
            tabIndex={-1}
            onClick={() => setMapOpen(false)}
          />
        )}

        <aside
          id="trials-league-map"
          className={`academy-map ${mapOpen ? 'is-open' : ''}`}
          aria-label="Harvest Trials league map"
        >
          <div className="academy-map-head">
            <div className="academy-map-title-row">
              <span className="eyebrow">League map</span>
              <span className="academy-map-count">
                {progress.passedCount}/{progress.total} trials
              </span>
            </div>
            <div
              className="academy-trail-bar"
              role="progressbar"
              aria-label="Trials cleared"
              aria-valuemin={0}
              aria-valuemax={progress.total}
              aria-valuenow={progress.passedCount}
            >
              <span style={{ width: `${(progress.passedCount / progress.total) * 100}%` }} />
            </div>
            <p className="academy-map-rank">
              <Trophy size={13} /> {rankTitle}
              <span> · {progress.points} circuit pts</span>
            </p>
            <p className="academy-map-blurb">{progress.rank.rank.blurb}</p>
          </div>

          <div className="academy-map-scroll">
            {progress.leagues.map((lg) => {
              const leagueTrials = lg.trialIds
                .map((id) => getTrial(id))
                .filter((item): item is Trial => Boolean(item));
              return (
                <section key={lg.id} className="academy-chapter trials-league">
                  <header className="academy-chapter-head">
                    <span className={`academy-chapter-num ${lg.complete ? 'is-done' : ''}`}>0{lg.id}</span>
                    <div className="academy-chapter-text">
                      <h4>{lg.title}</h4>
                      <p>{lg.tagline}</p>
                    </div>
                    <span className="academy-chapter-count">
                      {lg.passed}/{leagueTrials.length}
                    </span>
                  </header>
                  <ol className="academy-nodes">
                    {leagueTrials.map((item) => {
                      const tier = progress.medals[item.id];
                      const done = Boolean(tier);
                      const unlocked = isTrialUnlocked(item.id, progress.medals);
                      const current = progress.currentTrialId === item.id;
                      const selected = trial.id === item.id;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            className={[
                              'academy-node',
                              'trials-node',
                              done ? 'is-done' : '',
                              !unlocked ? 'is-locked' : '',
                              current ? 'is-current' : '',
                              selected ? 'is-selected' : '',
                            ]
                              .filter(Boolean)
                              .join(' ')}
                            data-trial-id={item.id}
                            data-medal={tier ?? 'none'}
                            disabled={!unlocked}
                            aria-current={selected ? 'step' : undefined}
                            title={
                              unlocked
                                ? done
                                  ? `${item.title} · best ${MEDAL_LABEL[tier!]} medal`
                                  : `${item.title} · Gold at ≤ ${item.gold} actions`
                                : 'Locked — clear the previous trial to unlock'
                            }
                            onClick={() => selectTrial(item)}
                          >
                            <span className="academy-node-mark" aria-hidden="true">
                              {done ? (
                                <Medal size={13} />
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
                            <span className={`academy-node-xp trials-node-medal ${tier ? `is-${tier}` : ''}`}>
                              {done ? MEDAL_LABEL[tier!] : `≤${item.gold}`}
                            </span>
                            <span className="sr-only">
                              {done
                                ? `cleared with ${MEDAL_LABEL[tier!]} medal`
                                : unlocked
                                  ? 'unlocked'
                                  : 'locked'}
                              {current ? ', next trial' : ''}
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
              <span className="academy-map-foot-note">32 trials · 4 leagues · bronze → gold</span>
              <button
                type="button"
                className={`academy-reset-btn ${resetArmed ? 'is-armed' : ''}`}
                onClick={handleResetClick}
                disabled={progress.passedCount === 0 && !resetArmed}
                title={
                  resetArmed ? 'Click again to wipe all Harvest Trials medals' : 'Clear all Harvest Trials medals'
                }
              >
                <RotateCcw size={12} />
                {resetArmed ? 'Click again to reset' : 'Reset medals'}
              </button>
            </div>
            {resetArmed && (
              <p className="academy-reset-warn" role="status">
                This clears every trial medal, circuit point and rank. Your main farm save and Rust Trail Academy
                progress are untouched. Click again to confirm.
              </p>
            )}
          </div>
        </aside>

        <main
          className="academy-main trials-main"
          aria-label={`Trial ${trial.index}: ${trial.title}`}
          data-trial-id={trial.id}
          data-passed={justPassed ? 'true' : 'false'}
        >
          <div className="academy-lesson-head">
            <div className="academy-lesson-title-wrap">
              <div className="academy-crumb">
                <span className="academy-crumb-chip">League {trial.league}</span>
                <span>{league?.title ?? 'Harvest Trials'}</span>
                <span className="academy-crumb-dot" aria-hidden="true">
                  ·
                </span>
                <span>
                  Trial {trial.index} of {TRIALS_TOTAL}
                </span>
              </div>
              <h3>{trial.title}</h3>
            </div>
            <div className="academy-lesson-tags">
              <span className="academy-tag is-xp" title="Finish at or under this many actions for Gold">
                <Trophy size={11} /> Gold ≤ {trial.gold} actions
              </span>
              <span className="academy-tag is-concept">
                <Code2 size={12} /> {trial.concept}
              </span>
              <span className="academy-tag" title="Silver medal target">
                <Medal size={12} /> Silver ≤ {trial.silver}
              </span>
              {best && (
                <span className={`academy-tag trials-tag-best is-${best}`}>
                  <CircleCheck size={12} /> Best: {MEDAL_LABEL[best]}
                </span>
              )}
            </div>
          </div>

          <div className="academy-lesson-scroll">
            <section className="academy-brief" aria-label="Objective">
              <div className="academy-brief-main">
                <span className="academy-brief-icon" aria-hidden="true">
                  <Target size={16} />
                </span>
                <div>
                  <span className="eyebrow">Your challenge</span>
                  <p>{inlineCode(trial.objective)}</p>
                </div>
              </div>
              <PlotChips start={trialStart} label="Trial plot" note="never touches your main save" />
            </section>

            <div className="academy-work">
              <section className="academy-editor-card" aria-label="Trial code editor">
                <header className="academy-editor-head">
                  <div className="academy-file">
                    <FileCode2 size={14} />
                    <span>trial_{String(trial.index).padStart(2, '0')}.rs</span>
                  </div>
                  <button
                    type="button"
                    className="academy-mini-btn"
                    onClick={resetCode}
                    disabled={running || code === trial.starter}
                    title="Restore this trial's starter code"
                  >
                    <RotateCcw size={12} /> Reset code
                  </button>
                </header>
                <div className="academy-editor-host">
                  <CodeEditor
                    ref={editorRef}
                    value={code}
                    onChange={handleCodeChange}
                    onRun={runTrial}
                    getExec={getExec}
                    execStatus={stageStatus}
                  />
                </div>
                <footer className="academy-editor-foot">
                  <span className="academy-kbd-hint">
                    <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>Enter</kbd> runs the trial
                  </span>
                  <button
                    type="button"
                    className={`run-btn academy-run-btn trials-run-btn ${running ? 'is-running' : ''}`}
                    onClick={runTrial}
                    disabled={running}
                  >
                    {running ? (
                      <>
                        <span className="spinner dark" /> Compiling &amp; running…
                      </>
                    ) : (
                      <>
                        <Play size={13} fill="currentColor" /> Run trial
                      </>
                    )}
                  </button>
                </footer>
              </section>

              <div className="academy-side">
                <LessonStage
                  key={trial.id}
                  startState={trialStart}
                  response={attempt?.response ?? null}
                  engineRef={engineRef}
                  busy={running}
                  idleHint="Run trial to compile Rust and watch the farm."
                  season={season}
                  onStatusChange={setStageStatus}
                />

                <MedalLadder trial={trial} best={best} attempt={attempt} />

                <section className="academy-card academy-goals-card" aria-label="Trial checklist">
                  <header className="academy-card-head">
                    <ListChecks size={14} />
                    <h4>Checklist</h4>
                    <span className="academy-card-meta">
                      {attempt ? `${passedGoals}/${trial.goals.length} passed` : `${trial.goals.length} goals`}
                    </span>
                  </header>
                  <ul className="academy-goals">
                    {trial.goals.map((label) => {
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
                        <CircleCheck size={13} /> Every goal checked — trial cleared.
                      </p>
                    ) : (
                      <p className="academy-goals-verdict is-fail">
                        <TriangleAlert size={13} /> Not yet — fix the red goals and run again.
                      </p>
                    ))}
                </section>

                {justPassed && attempt && attempt.medal && (
                  <section className={`academy-pass-card trials-pass-card is-${attempt.medal}`} role="status" aria-live="polite">
                    <div className="academy-pass-glow" aria-hidden="true" />
                    <div className="academy-pass-head">
                      <span className={`academy-pass-medal trials-pass-medal is-${attempt.medal}`} aria-hidden="true">
                        <Medal size={19} />
                      </span>
                      <div>
                        <span className="academy-pass-eyebrow">
                          {upNext ? 'Trial cleared' : 'Campaign complete'}
                        </span>
                        <h4>
                          {attempt.medal === 'gold'
                            ? 'Gold medal!'
                            : attempt.medal === 'silver'
                              ? 'Silver medal earned'
                              : 'Bronze medal earned'}
                        </h4>
                      </div>
                      {earnedMedal && (
                        <span className={`trials-pass-badge is-${earnedMedal}`} data-medal={earnedMedal}>
                          {attempt.newBest ? `+${pointsEarned} pt${pointsEarned === 1 ? '' : 's'}` : 'Best kept'}
                        </span>
                      )}
                    </div>
                    <p className="academy-pass-copy">
                      {describeMedalRun()}{' '}
                      {attempt.previous && !attempt.newBest
                        ? `Your best stays ${MEDAL_LABEL[attempt.previous]}. `
                        : attempt.newBest && attempt.previous
                          ? `New best — up from ${MEDAL_LABEL[attempt.previous]}. `
                          : attempt.newBest
                            ? 'First clear recorded. '
                            : ''}
                      {upNext
                        ? `Next up: ${upNext.title} (${upNext.concept}).`
                        : `You reached ${rankTitle} with ${progress.points} of ${progress.totalPoints} circuit points.`}
                    </p>
                    <div className="academy-pass-actions">
                      {upNext ? (
                        <>
                          <button
                            type="button"
                            className="primary-btn academy-next-btn trials-next-btn"
                            disabled={nextUpLocked}
                            title={
                              nextUpLocked
                                ? 'Clear this trial first to unlock the next one'
                                : `Open ${upNext.title}`
                            }
                            onClick={() => selectTrial(upNext)}
                          >
                            Next trial <ArrowRight size={15} />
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
                          <button type="button" className="primary-btn academy-next-btn" onClick={onClose}>
                            Back to the farm <ArrowRight size={15} />
                          </button>
                          <button
                            type="button"
                            className="ghost-btn academy-stay-btn"
                            onClick={() => setJustPassed(false)}
                          >
                            Stay &amp; review
                          </button>
                        </>
                      )}
                    </div>
                  </section>
                )}

                {attempt && <RunOutput response={attempt.response} context="trial" />}

                <section className="academy-card academy-hints-card" aria-label="Hints">
                  <header className="academy-card-head">
                    <Lightbulb size={14} />
                    <h4>Hints</h4>
                    <span className="academy-card-meta">
                      {hintsShown}/{trial.hints.length} revealed
                    </span>
                  </header>
                  {hintsShown > 0 && (
                    <ol className="academy-hint-list">
                      {trial.hints.slice(0, hintsShown).map((hint, i) => (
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
                    disabled={hintsShown >= trial.hints.length}
                    onClick={() => setHintsShown((n) => Math.min(trial.hints.length, n + 1))}
                  >
                    {hintsShown >= trial.hints.length
                      ? 'All hints revealed'
                      : hintsShown === 0
                        ? 'Reveal a hint'
                        : `Reveal hint ${hintsShown + 1} of ${trial.hints.length}`}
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
                        Try to clear the trial and chase Gold yourself first. Loading this solution replaces your
                        editor code — it never runs or clears the trial automatically.
                      </p>
                      <pre className="academy-solution-code">
                        <code>{trial.solution}</code>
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
                        <span className="academy-solution-note">Then press Run trial to test it.</span>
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
