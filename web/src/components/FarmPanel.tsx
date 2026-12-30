import { useState, type RefObject } from 'react';
import {
  Clock3,
  Flower2,
  Grid2x2,
  Leaf,
  Move3d,
  Pause,
  Play,
  RotateCw,
  SkipForward,
  Snowflake,
  Sun,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { GameState } from '../types';
import type { ReplayEngine } from '../game/replay';
import { formatShiftClock } from '../game/format';
import { SEASON_INFO, nextSeason, type Season } from '../game/seasons';
import { TutorialCoach } from './TutorialCoach';
import { FarmCanvas } from './FarmCanvas';
import { DEFAULT_MAP_VIEW, type MapView } from '../game/draw';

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
const ROTATION_KEY = 'rewritten-map-rotation-v1';
const VIEW_KEY = 'rewritten-map-view-v1';

function clampView(view: MapView): MapView {
  return {
    yaw: Number.isFinite(view.yaw) ? view.yaw : DEFAULT_MAP_VIEW.yaw,
    tilt: Number.isFinite(view.tilt) ? Math.max(0.08, Math.min(1.14, view.tilt)) : DEFAULT_MAP_VIEW.tilt,
    zoom: Number.isFinite(view.zoom) ? Math.max(0.72, Math.min(1.36, view.zoom)) : DEFAULT_MAP_VIEW.zoom,
  };
}

function loadMapView(): MapView {
  try {
    const raw = localStorage.getItem(VIEW_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<MapView>;
      if (parsed && typeof parsed === 'object') return clampView({ ...DEFAULT_MAP_VIEW, ...parsed });
    }
  } catch {
    // Storage unavailable or malformed: start with the default 3D camera.
  }
  return { ...DEFAULT_MAP_VIEW };
}

function saveMapView(view: MapView): void {
  try {
    localStorage.setItem(VIEW_KEY, JSON.stringify(view));
  } catch {
    // Storage unavailable: the camera lasts for this session.
  }
}

function loadRotation(): number {
  try {
    const raw = localStorage.getItem(ROTATION_KEY);
    const n = raw == null ? 0 : Number(raw);
    if (Number.isFinite(n)) return ((Math.round(n) % 4) + 4) % 4;
  } catch {
    // Storage unavailable: start with the default orientation.
  }
  return 0;
}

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
  const [rotation, setRotation] = useState(loadRotation);
  const [mapView, setMapView] = useState<MapView>(loadMapView);
  const rotateMap = () => {
    const nextTurn = (rotation + 1) % 4;
    setRotation(nextTurn);
    try {
      localStorage.setItem(ROTATION_KEY, String(nextTurn));
    } catch {
      // Storage unavailable: rotation lasts for this session.
    }
  };
  const commitMapView = (next: MapView) => {
    const clean = clampView(next);
    setMapView(clean);
    saveMapView(clean);
  };
  const zoomMap = (delta: number) => {
    commitMapView({ ...mapView, zoom: mapView.zoom + delta });
  };
  const resetMapView = () => {
    commitMapView({ ...DEFAULT_MAP_VIEW });
    setRotation(0);
    try {
      localStorage.setItem(ROTATION_KEY, '0');
    } catch {
      // Storage unavailable: reset still applies for this session.
    }
  };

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
          <button
            type="button"
            className="rotate-map-btn"
            onClick={rotateMap}
            title={`Rotate map 90° clockwise (now ${rotation * 90}°)`}
            aria-label={`Rotate map clockwise, currently ${rotation * 90} degrees`}
            data-rotation={rotation * 90}
          >
            <RotateCw size={13} />
            <span className="sr-only">Rotate map</span>
          </button>
          <span className="map-view-btns" role="group" aria-label="3D map camera">
            <button
              type="button"
              className="map-view-btn"
              onClick={() => zoomMap(-0.12)}
              title="Zoom out"
              aria-label="Zoom out"
            >
              <ZoomOut size={12} />
            </button>
            <button
              type="button"
              className="map-view-btn"
              onClick={() => zoomMap(0.12)}
              title="Zoom in"
              aria-label="Zoom in"
            >
              <ZoomIn size={12} />
            </button>
            <button
              type="button"
              className="map-view-btn"
              onClick={resetMapView}
              title="Reset 3D camera (drag the map to orbit)"
              aria-label="Reset 3D map camera"
            >
              <Move3d size={12} />
            </button>
          </span>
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

      <FarmCanvas
        engineRef={engineRef}
        committedRef={committedRef}
        bubble={bubble}
        season={season}
        rotation={rotation}
        view={mapView}
        onViewCommit={commitMapView}
      />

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
