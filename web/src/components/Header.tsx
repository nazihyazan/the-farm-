import {
  BookOpen,
  Braces,
  Code2,
  FlaskConical,
  HelpCircle,
  Lightbulb,
  Medal,
  RotateCcw,
  Route,
  Settings,
  Star,
  Trophy,
} from 'lucide-react';
import type { Catalog, GameState } from '../types';
import { ItemGlyph } from '../icons';
import { ITEM_NAMES, amountOf, formatNumber, visibleResources } from '../game/format';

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
  editorOpen: boolean;
  onToggleEditor: () => void;
  researchOpen: boolean;
  guideOpen: boolean;
  apiOpen: boolean;
  onOpenResearch: () => void;
  onOpenGuide: () => void;
  onOpenApi: () => void;
  hintsOpen: boolean;
  onToggleHints: () => void;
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
  editorOpen,
  onToggleEditor,
  researchOpen,
  guideOpen,
  apiOpen,
  onOpenResearch,
  onOpenGuide,
  onOpenApi,
  hintsOpen,
  onToggleHints,
}: Props) {
  const resources = visibleResources(state);
  const legendary = (state.unlocks.leaderboard ?? 0) >= 1;

  return (
    <header className="top-shell">
      <h1 className="sr-only">
        The Farmer Was Rewritten — Rust Edition{catalog.techs.length ? '' : ''}
      </h1>

      <div className="resource-bar">
        <div className="resource-list" role="list" aria-label="Farm resources">
          {resources.map((id) => {
            const amount = amountOf(state, id);
            const def = catalog.items.find((it) => it.id === id);
            return (
              <div
                key={id}
                role="listitem"
                className={`resource-chip res-${id} ${amount === 0 ? 'is-empty' : ''}`}
                title={`${formatNumber(amount)} ${ITEM_NAMES[id]} — ${def?.description ?? ''}`}
              >
                <span className="res-icon">
                  <ItemGlyph id={id} size={18} />
                </span>
                <span className="res-value">{formatNumber(amount)}</span>
                <span className="sr-only">{ITEM_NAMES[id]}</span>
              </div>
            );
          })}
        </div>
      </div>

      <div className="top-actions">
        <button
          type="button"
          className={`corner-btn road-btn ${researchOpen ? 'is-active' : ''}`}
          onClick={onOpenResearch}
          title="Research tree"
          aria-label="Open research tree"
          aria-pressed={researchOpen}
        >
          <FlaskConical size={15} />
        </button>
        <button
          type="button"
          className={`corner-btn guide-btn ${guideOpen ? 'is-active' : ''}`}
          onClick={onOpenGuide}
          title="Field guide and solutions"
          aria-label="Open field guide and solutions"
          aria-pressed={guideOpen}
        >
          <BookOpen size={15} />
        </button>
        <button
          type="button"
          className={`corner-btn hints-btn ${hintsOpen ? 'is-active' : ''}`}
          onClick={onToggleHints}
          title="Guided hints"
          aria-label="Toggle guided hints"
          aria-pressed={hintsOpen}
        >
          <Lightbulb size={15} />
        </button>
        <button
          type="button"
          className="corner-btn settings-btn"
          onClick={onOpenSettings}
          title="Settings"
          aria-label="Open settings"
        >
          <Settings size={15} />
        </button>
      </div>

      {/* Secondary actions stay available to existing automated flows without
          cluttering the main scene. They are visually hidden but focusable. */}
      <div className="qa-actions" aria-label="Game modes">
        <button
          type="button"
          className={`corner-btn compiler-btn ${editorOpen ? 'is-active' : ''}`}
          onClick={onToggleEditor}
          title={editorOpen ? 'Hide compiler window' : 'Show compiler window'}
          aria-label={editorOpen ? 'Hide compiler window' : 'Show compiler window'}
          aria-pressed={editorOpen}
        >
          <Code2 size={15} />
        </button>
        <button
          type="button"
          className={`corner-btn api-btn ${apiOpen ? 'is-active' : ''}`}
          onClick={onOpenApi}
          title="Rust API"
          aria-label="Open Rust API reference"
          aria-pressed={apiOpen}
        >
          <Braces size={15} />
        </button>
        <button
          type="button"
          className={`rust-trail-btn ${academyComplete ? 'is-complete' : ''}`}
          onClick={onOpenAcademy}
          title={`Rust Trail Academy — ${academyDone}/35 lessons, ${academyXp} XP, rank ${academyRank}`}
          aria-label={`Open Rust Trail Academy: ${academyDone} of 35 lessons complete, ${academyXp} XP, rank ${academyRank}`}
        >
          <Route size={15} />
          <span className="rust-trail-text sr-only">
            <span className="rust-trail-title">Rust Trail</span>{' '}
            <span className="rust-trail-sub">
              {academyDone}/35 · {academyRank}
            </span>
          </span>
        </button>
        <button
          type="button"
          className={`trials-btn ${trialsComplete ? 'is-complete' : ''}`}
          onClick={onOpenTrials}
          title={`Harvest Trials — ${trialsDone}/32 trials cleared, ${trialsPoints} circuit points, rank ${trialsRank}`}
          aria-label={`Open Harvest Trials: ${trialsDone} of 32 trials cleared, ${trialsPoints} circuit points, rank ${trialsRank}`}
        >
          <Trophy size={15} />
          <span className="rust-trail-text sr-only">
            <span className="rust-trail-title">Harvest Trials</span>{' '}
            <span className="rust-trail-sub">
              {trialsDone}/32 · {trialsRank}
            </span>
          </span>
        </button>
        <button
          type="button"
          className="corner-btn ghost-btn trophies-btn"
          onClick={onOpenTrophies}
          title={`Trophies — ${trophyUnlocked} of ${trophyTotal} unlocked`}
          aria-label={`Open Trophies: ${trophyUnlocked} of ${trophyTotal} unlocked`}
        >
          <Medal size={15} />
          <span className="sr-only">
            {trophyUnlocked}/{trophyTotal}
          </span>
        </button>
        {legendary && (
          <button
            type="button"
            className="corner-btn ghost-btn rewrite-btn"
            onClick={onRewrite}
            disabled={active}
            title="Start a New Game+ with a Legacy star"
            aria-label="Rewrite farm"
          >
            <Star size={15} fill="currentColor" />
            <span className="sr-only">Rewrite</span>
          </button>
        )}
        <button
          type="button"
          className="corner-btn ghost-btn help-btn"
          onClick={onHelp}
          title="How to play"
          aria-label="How to play"
        >
          <HelpCircle size={15} />
          <span className="sr-only">How to play</span>
        </button>
        <button
          type="button"
          className="corner-btn ghost-btn new-game-btn"
          onClick={onNewGame}
          disabled={active}
          title="New game"
          aria-label="New game"
        >
          <RotateCcw size={15} />
          <span className="sr-only">New game</span>
        </button>
        <span className={`sr-only save-pill ${savedAt ? 'is-saved' : ''}`} aria-live="polite">
          {savedAt ? 'Autosaved locally' : 'Local save'}
        </span>
      </div>
    </header>
  );
}
