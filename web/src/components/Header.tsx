import { HelpCircle, Medal, Route, RotateCcw, Settings, Star, Trophy } from 'lucide-react';
import type { Catalog, GameState } from '../types';
import { BrandMark, ItemGlyph } from '../icons';
import {
  ITEM_NAMES,
  amountOf,
  earnedResearchLevels,
  formatNumber,
  totalResearchLevels,
  visibleResources,
} from '../game/format';

interface Props {
  catalog: Catalog;
  state: GameState;
  active: boolean;
  savedAt: number | null;
  onHelp: () => void;
  onNewGame: () => void;
  onRewrite: () => void;
  onOpenAcademy: () => void;
  academyDone: number;
  academyXp: number;
  academyRank: string;
  academyComplete: boolean;
  onOpenTrials: () => void;
  trialsDone: number;
  trialsPoints: number;
  trialsRank: string;
  trialsComplete: boolean;
  onOpenTrophies: () => void;
  trophyUnlocked: number;
  trophyTotal: number;
  onOpenSettings: () => void;
}

export function Header({
  catalog,
  state,
  active,
  savedAt,
  onHelp,
  onNewGame,
  onRewrite,
  onOpenAcademy,
  academyDone,
  academyXp,
  academyRank,
  academyComplete,
  onOpenTrials,
  trialsDone,
  trialsPoints,
  trialsRank,
  trialsComplete,
  onOpenTrophies,
  trophyUnlocked,
  trophyTotal,
  onOpenSettings,
}: Props) {
  const resources = visibleResources(state);
  const earned = earnedResearchLevels(state, catalog.techs);
  const total = totalResearchLevels(catalog.techs);
  const legacy = state.legacy ?? 0;
  const legendary = (state.unlocks.leaderboard ?? 0) >= 1;

  return (
    <header className="top-shell">
      <div className="top-bar">
        <div className="brand">
          <BrandMark size={44} />
          <div className="brand-text">
            <div className="brand-title-row">
              <h1>
                The Farmer Was <em>Rewritten</em>
              </h1>
              <span className="edition-badge">Rust Edition</span>
            </div>
            <p className="brand-sub">
              Program a farm in real Rust. Watch it work every shift.
              {legacy > 0 && (
                <span className="legacy-inline" title={`${legacy} Legacy star${legacy === 1 ? '' : 's'} earned through Rewrite`}>
                  <Star size={12} fill="currentColor" /> Legacy ×{legacy}
                </span>
              )}
            </p>
          </div>
        </div>
        <div className="top-actions">
          <button
            type="button"
            className={`rust-trail-btn ${academyComplete ? 'is-complete' : ''}`}
            onClick={onOpenAcademy}
            title={`Open Rust Trail Academy — ${academyDone}/35 lessons, ${academyXp} XP, rank ${academyRank}`}
            aria-label={`Open Rust Trail Academy: ${academyDone} of 35 lessons complete, ${academyXp} XP, rank ${academyRank}`}
          >
            <span className="rust-trail-icon" aria-hidden="true">
              <Route size={16} />
            </span>
            <span className="rust-trail-text">
              <span className="rust-trail-title">Rust Trail</span>
              <span className="rust-trail-sub">
                {academyDone}/35 · {academyRank}
              </span>
            </span>
          </button>
          <button
            type="button"
            className={`trials-btn ${trialsComplete ? 'is-complete' : ''}`}
            onClick={onOpenTrials}
            title={`Open Harvest Trials — ${trialsDone}/32 trials cleared, ${trialsPoints} circuit points, rank ${trialsRank}`}
            aria-label={`Open Harvest Trials: ${trialsDone} of 32 trials cleared, ${trialsPoints} circuit points, rank ${trialsRank}`}
          >
            <span className="rust-trail-icon" aria-hidden="true">
              <Trophy size={16} />
            </span>
            <span className="rust-trail-text">
              <span className="rust-trail-title">Harvest Trials</span>
              <span className="rust-trail-sub">
                {trialsDone}/32 · {trialsRank}
              </span>
            </span>
          </button>
          <span className={`save-pill ${savedAt ? 'is-saved' : ''}`} aria-live="polite">
            <span className="save-dot" />
            {savedAt ? 'Autosaved locally' : 'Local save'}
          </span>
          <button
            type="button"
            className="ghost-btn trophies-btn"
            onClick={onOpenTrophies}
            title={`Open Trophies — ${trophyUnlocked} of ${trophyTotal} unlocked`}
            aria-label={`Open Trophies: ${trophyUnlocked} of ${trophyTotal} unlocked`}
          >
            <Medal size={14} /> {trophyUnlocked}/{trophyTotal}
          </button>
          {legendary && (
            <button
              type="button"
              className="ghost-btn rewrite-btn"
              onClick={onRewrite}
              disabled={active}
              title="The Leaderboard has been bought — start a New Game+ with a Legacy star"
            >
              <Star size={14} fill="currentColor" /> Rewrite
            </button>
          )}
          <button type="button" className="ghost-btn" onClick={onHelp}>
            <HelpCircle size={15} /> How to play
          </button>
          <button type="button" className="ghost-btn" onClick={onNewGame} disabled={active}>
            <RotateCcw size={14} /> New game
          </button>
          <button
            type="button"
            className="ghost-btn settings-btn"
            onClick={onOpenSettings}
            title="Settings — sound, replay speed, editor text, backup"
            aria-label="Open settings"
          >
            <Settings size={15} />
            <span className="settings-btn-label">Settings</span>
          </button>
        </div>
      </div>

      <div className="resource-bar">
        <div className="resource-bar-label">
          <span>Silo</span>
        </div>
        <div className="resource-list" role="list" aria-label="Farm resources">
          {resources.map((id) => {
            const amount = amountOf(state, id);
            const def = catalog.items.find((it) => it.id === id);
            return (
              <div
                key={id}
                role="listitem"
                className={`resource-chip res-${id} ${amount === 0 ? 'is-empty' : ''}`}
                title={def?.description ?? ITEM_NAMES[id]}
              >
                <span className="res-icon">
                  <ItemGlyph id={id} size={17} />
                </span>
                <span className="res-value">{formatNumber(amount)}</span>
                <span className="res-name">{ITEM_NAMES[id]}</span>
              </div>
            );
          })}
          {resources.length <= 1 && (
            <span className="resource-hint">
              Cut wild grass for Hay, then spend it in Research to unlock Planting.
            </span>
          )}
        </div>
        <div className="silo-meta">
          <span className="meta-pill" title="Current field dimensions">
            Field {state.size}×{state.size}
          </span>
          <span className="meta-pill" title="Research levels purchased">
            Research {earned}/{total}
          </span>
        </div>
      </div>
    </header>
  );
}
