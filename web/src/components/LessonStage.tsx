import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import {
  MonitorPlay,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  StepForward,
} from 'lucide-react';
import type { GameState, RunResponse } from '../types';
import { ReplayEngine } from '../game/replay';
import type { Season } from '../game/seasons';
import { FarmCanvas } from './FarmCanvas';

const SPEEDS = [1, 2, 4, 8] as const;

// The canvas already animates itself; memo keeps its React subtree off the
// replay readout's state updates.
const StageCanvas = memo(FarmCanvas);

interface Props {
  /** Deterministic training/trial plot the run starts from. */
  startState: GameState;
  /** Latest real Rust run for this lesson/trial, or null before the first run. */
  response: RunResponse | null;
  /** Shared engine handle so the editor can highlight the executing line. */
  engineRef: RefObject<ReplayEngine | null>;
  /** True while the server is compiling and executing the code. */
  busy?: boolean;
  /** Hint shown on the plot before the first run. */
  idleHint?: string;
  /** Cosmetic season palette; defaults to summer. */
  season?: Season;
  /** Reports replay lifecycle changes synchronously for editor highlight sync. */
  onStatusChange?: (status: StageStatus) => void;
}

type StageStatus = 'idle' | 'compiling' | 'playing' | 'paused' | 'done' | 'error';

const STATUS_LABEL: Record<StageStatus, string> = {
  idle: 'Ready for a run',
  compiling: 'Compiling & running',
  playing: 'Playing trace',
  paused: 'Paused — stepping',
  done: 'Replay complete',
  error: 'Run failed',
};

export function LessonStage({
  startState,
  response,
  engineRef,
  busy = false,
  idleHint = 'Run to compile Rust and watch the farm.',
  season = 'summer',
  onStatusChange,
}: Props) {
  const committedRef = useRef<GameState | null>(startState);
  const speedRef = useRef<number>(1);
  const [speed, setSpeed] = useState<number>(1);
  const [restartNonce, setRestartNonce] = useState(0);
  const [, setTick] = useState(0);

  const bump = useCallback(() => {
    setTick((t) => (t + 1) % 1_000_000);
  }, []);

  // A new response (or a restart) rebuilds the replay engine from the real
  // trace. Compile/runtime failures reset the plot to the start state.
  useEffect(() => {
    const previous = engineRef.current;
    if (previous) {
      previous.dispose();
      if (engineRef.current === previous) engineRef.current = null;
    }
    committedRef.current = startState;

    if (!response || !response.ok) {
      bump();
      return;
    }

    let cancelled = false;
    const engine = new ReplayEngine(response.result, startState, speedRef.current, {
      onTick: () => {
        if (!cancelled) bump();
      },
      onFinish: (finalState) => {
        if (cancelled) return;
        committedRef.current = finalState;
        bump();
      },
    });
    engineRef.current = engine;
    engine.start(false);
    bump();

    return () => {
      cancelled = true;
      engine.dispose();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, [response, startState, restartNonce, engineRef, bump]);

  const engine = engineRef.current;
  const hasOkResponse = Boolean(response && response.ok);
  const runActive = Boolean(engine && engine.active);
  const runDone = Boolean(engine && engine.done);

  let status: StageStatus;
  if (busy) status = 'compiling';
  else if (!response) status = 'idle';
  else if (!response.ok) status = 'error';
  else if (engine && !engine.done && engine.paused) status = 'paused';
  else if (engine && !engine.done) status = 'playing';
  else if (runDone) status = 'done';
  else status = 'playing';

  useLayoutEffect(() => {
    onStatusChange?.(status);
  }, [status, onStatusChange]);

  const duration = engine
    ? engine.shiftDuration
    : response && response.ok
      ? Math.max(0.001, response.result.meta.time_end - response.result.meta.time_start)
      : 0;
  const elapsed = engine
    ? engine.shiftElapsed
    : status === 'done'
      ? duration
      : 0;
  const progress = engine ? engine.progress : status === 'done' ? 1 : 0;
  const apiSnap = engine && engine.active ? engine.execSnapshot() : null;
  const primary = apiSnap?.primary ?? null;

  let readout: string;
  if (status === 'error') {
    readout = response && !response.ok && response.phase === 'compile' ? 'compile error — see output' : 'runtime error — see output';
  } else if (status === 'compiling') {
    readout = 'rustc + farm runtime…';
  } else if (status === 'idle') {
    readout = 'plot ready';
  } else if (primary) {
    readout = `D${primary.drone} · ${primary.api}()`;
  } else if (status === 'done' && response && response.ok) {
    readout = `${response.result.meta.actions} actions · ${response.result.meta.api_calls} API calls`;
  } else if (status === 'paused') {
    readout = 'paused between API calls';
  } else {
    readout = 'following Rust trace';
  }

  let pill: { text: string; tone: 'idle' | 'compiling' | 'error' } | null = null;
  if (status === 'idle' && !busy) pill = { text: idleHint, tone: 'idle' };
  else if (status === 'compiling') pill = { text: 'Compiling real Rust on the server…', tone: 'compiling' };
  else if (status === 'error') {
    pill = {
      text: response && !response.ok && response.phase === 'compile'
        ? 'Compile error — fix the code and run again.'
        : 'Runtime error — check the output and try again.',
      tone: 'error',
    };
  }

  const handlePlayPause = () => {
    const eng = engineRef.current;
    if (!eng) return;
    if (eng.done) {
      setRestartNonce((n) => n + 1);
      return;
    }
    if (!eng.active) return;
    eng.togglePause();
    bump();
  };

  const handleStep = () => {
    const eng = engineRef.current;
    if (!eng || !eng.active) return;
    eng.stepOnce();
    bump();
  };

  const handleSkip = () => {
    const eng = engineRef.current;
    if (!eng || !eng.active) return;
    eng.skip();
    bump();
  };

  const handleRestart = () => {
    if (!hasOkResponse) return;
    setRestartNonce((n) => n + 1);
  };

  const handleSpeed = (next: number) => {
    setSpeed(next);
    speedRef.current = next;
    engineRef.current?.setSpeed(next);
    bump();
  };

  const playLabel = status === 'playing' ? 'Pause' : status === 'done' ? 'Replay' : 'Play';

  return (
    <section
      className={`academy-card lesson-stage-card is-${status}`}
      aria-label="Farm replay"
      data-stage-status={status}
    >
      <header className="academy-card-head lesson-stage-head">
        <MonitorPlay size={14} />
        <h4>Farm replay</h4>
        <span className={`academy-card-meta lesson-stage-state is-${status}`}>{STATUS_LABEL[status]}</span>
      </header>

      <div className="lesson-stage-viewport">
        <StageCanvas engineRef={engineRef} committedRef={committedRef} season={season} />
        {pill && (
          <div className={`lesson-stage-pill is-${pill.tone}`} role="status">
            {pill.text}
          </div>
        )}
      </div>

      <div className="lesson-stage-controls">
        <div className="lesson-stage-transport" role="group" aria-label="Replay transport">
          <button
            type="button"
            className="lesson-stage-btn is-primary lesson-stage-play"
            onClick={handlePlayPause}
            disabled={!hasOkResponse || busy}
            aria-label={
              status === 'playing'
                ? 'Pause replay'
                : status === 'done'
                  ? 'Replay from the start'
                  : 'Play replay'
            }
            title={
              status === 'playing'
                ? 'Pause the trace replay'
                : status === 'done'
                  ? 'Replay this trace from the start'
                  : 'Resume the trace replay'
            }
          >
            {status === 'playing' ? (
              <Pause size={12} fill="currentColor" />
            ) : status === 'done' ? (
              <RotateCcw size={12} />
            ) : (
              <Play size={12} fill="currentColor" />
            )}
            {playLabel}
          </button>
          <button
            type="button"
            className="lesson-stage-btn lesson-stage-step"
            onClick={handleStep}
            disabled={!runActive || busy}
            aria-label="Step to the next API call"
            title="Step to the next API call and pause"
          >
            <StepForward size={12} /> Step
          </button>
          <button
            type="button"
            className="lesson-stage-btn lesson-stage-skip"
            onClick={handleSkip}
            disabled={!runActive || busy}
            aria-label="Skip to the end of the trace"
            title="Skip straight to the final state"
          >
            <SkipForward size={12} /> Skip
          </button>
          <button
            type="button"
            className="lesson-stage-btn lesson-stage-restart"
            onClick={handleRestart}
            disabled={!hasOkResponse || busy}
            aria-label="Restart replay from the beginning"
            title="Restart this trace from the beginning"
          >
            <RotateCcw size={12} /> Restart
          </button>
        </div>

        <div className="lesson-stage-speeds" role="group" aria-label="Replay speed">
          {SPEEDS.map((value) => (
            <button
              key={value}
              type="button"
              className={`lesson-stage-speed ${speed === value ? 'is-active' : ''}`}
              onClick={() => handleSpeed(value)}
              aria-pressed={speed === value}
              aria-label={`Replay speed ${value} times`}
            >
              {value}×
            </button>
          ))}
        </div>
      </div>

      <div className="lesson-stage-foot">
        <div
          className="lesson-stage-progress"
          role="progressbar"
          aria-label="Replay progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <span style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
        <div className="lesson-stage-readout">
          <span className="lesson-stage-clock">
            {duration > 0 ? `${elapsed.toFixed(1)}s / ${duration.toFixed(1)}s` : '0.0s'}
          </span>
          <span className="lesson-stage-api">{readout}</span>
        </div>
      </div>
    </section>
  );
}
