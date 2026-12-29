import type { RefObject } from 'react';
import {
  Clock3,
  Flower2,
  Grid2x2,
  Leaf,
  Pause,
  Play,
  SkipForward,
  Snowflake,
  Sun,
} from 'lucide-react';
import type { GameState } from '../types';
import type { ReplayEngine } from '../game/replay';
import { formatShiftClock } from '../game/format';
import { SEASON_INFO, nextSeason, type Season } from '../game/seasons';
import { TutorialCoach } from './TutorialCoach';
import { FarmCanvas } from './FarmCanvas';

interface Props {
  fieldSize: number;
  phase: 'idle' | 'playing' | 'paused';
  elapsed: number;
  duration: number;
  shiftNumber: number;
  speed: number;
  onSpeedChange: (speed: number) => void;
  onPauseToggle: () => void;
  onSkip: () => void;
  ticker: string;
  lastShiftDone: boolean;
  season: Season;
  onSeasonChange: (next: Season) => void;
  /** Short speech-bubble quip for the lead drone after a failed run. */
  bubble: string | null;
  engineRef: RefObject<ReplayEngine | null>;
  committedRef: RefObject<GameState | null>;
  tutorialState: GameState;
  tutorialBusy: boolean;
  onTutorialLoad: (code: string, run: boolean) => void;
  onTutorialResearch: () => void;
  onTutorialAcademy: () => void;
  tutorialOpen?: boolean;
  onCloseTutorial?: () => void;
}

const SPEEDS = [1, 2, 4, 8];

function SeasonGlyph({ season, size = 12 }: { season: Season; size?: number }) {
  if (season === 'spring') return <Flower2 size={size} />;
  if (season === 'autumn') return <Leaf size={size} />;
  if (season === 'winter') return <Snowflake size={size} />;
  return <Sun size={size} />;
}

export function FarmPanel({
  fieldSize,
  phase,
  elapsed,
  duration,
  shiftNumber,
  speed,
  onSpeedChange,
  onPauseToggle,
  onSkip,
  ticker,
  lastShiftDone,
  season,
  onSeasonChange,
  bubble,
  engineRef,
  committedRef,
  tutorialState,
  tutorialBusy,
  onTutorialLoad,
  onTutorialResearch,
  onTutorialAcademy,
  tutorialOpen = true,
  onCloseTutorial,
}: Props) {
  const active = phase !== 'idle';
  const progress = Math.max(0, Math.min(1, elapsed / Math.max(0.001, duration)));
  const statusLabel = phase === 'playing' ? 'Running' : phase === 'paused' ? 'Paused' : lastShiftDone ? 'Complete' : 'Ready';
  const seasonInfo = SEASON_INFO[season];
  const next = nextSeason(season);
  const nextInfo = SEASON_INFO[next];

  return (
    <section className="panel farm-panel" aria-label="Farm view" data-season={season}>
      <div className="farm-head">
        <div className="farm-id">
          <span className="field-badge">
            <Grid2x2 size={14} /> Field {fieldSize}×{fieldSize}
          </span>
          <span className={`status-pill status-${phase} ${lastShiftDone && phase === 'idle' ? 'is-complete' : ''}`}>
            <span className="status-dot" />
            {statusLabel}
          </span>
          <button
            type="button"
            className={`season-btn season-${season}`}
            onClick={() => onSeasonChange(next)}
            title={`Season: ${seasonInfo.label} — ${seasonInfo.blurb} Click for ${nextInfo.label}.`}
            aria-label={`Season: ${seasonInfo.label}. Click to switch to ${nextInfo.label}.`}
          >
            <SeasonGlyph season={season} />
            <span>{seasonInfo.label}</span>
          </button>
        </div>
        <div className="farm-clock" aria-label="Shift clock">
          <Clock3 size={15} />
          <span className="clock-shift">Shift {shiftNumber}</span>
          <span className="clock-time">
            {formatShiftClock(elapsed, duration)} <span className="clock-sep">/</span>{' '}
            {formatShiftClock(duration, duration)}
          </span>
        </div>
        <div className="speed-control" role="group" aria-label="Replay speed">
          <span className="speed-label">Replay</span>
          <div className="speed-pills">
            {SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                className={`speed-pill ${speed === s ? 'is-active' : ''}`}
                onClick={() => onSpeedChange(s)}
                title={`Play the shift at ${s}× real-time speed`}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>
      </div>

      {tutorialOpen && (
        <TutorialCoach
          state={tutorialState}
          busy={tutorialBusy}
          onLoadStep={onTutorialLoad}
          onOpenResearch={onTutorialResearch}
          onOpenAcademy={onTutorialAcademy}
          onClose={onCloseTutorial}
        />
      )}

      <div className="shift-progress" aria-hidden="true">
        <div
          className={`shift-progress-fill ${phase === 'paused' ? 'is-paused' : ''} ${
            phase === 'idle' && lastShiftDone ? 'is-complete' : ''
          }`}
          style={{ width: `${progress * 100}%` }}
        />
        <div className="shift-progress-glow" style={{ left: `${progress * 100}%` }} />
      </div>

      <FarmCanvas engineRef={engineRef} committedRef={committedRef} bubble={bubble} season={season} />

      <span className="sr-only" aria-live="polite">{ticker}</span>

      {active && (
        <div className="farm-foot">
          <div className="playback-controls">
            <button
              type="button"
              className="play-btn"
              onClick={onPauseToggle}
              title={phase === 'paused' ? 'Resume replay' : 'Pause replay'}
            >
              {phase === 'paused' ? <Play size={15} fill="currentColor" /> : <Pause size={15} fill="currentColor" />}
              <span className="sr-only">{phase === 'paused' ? 'Resume' : 'Pause'}</span>
            </button>
            <button
              type="button"
              className="play-btn accent"
              onClick={onSkip}
              title="Skip ahead to the end of the shift"
            >
              <SkipForward size={15} fill="currentColor" /> <span className="sr-only">Skip</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
