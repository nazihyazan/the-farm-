import { Check, Lock, Route, Sprout, Trophy, X } from 'lucide-react';
import { ModalShell } from './Overlays';
import {
  ACHIEVEMENT_GROUPS,
  achievementSummary,
  type AchievementGroup,
  type AchievementState,
} from '../data/achievements';

interface AchievementsModalProps {
  items: AchievementState[];
  onClose: () => void;
}

const GROUP_ICON: Record<AchievementGroup, typeof Sprout> = {
  farm: Sprout,
  academy: Route,
  trials: Trophy,
};

export function AchievementsModal({ items, onClose }: AchievementsModalProps) {
  const summary = achievementSummary(items);
  const percent = summary.total > 0 ? Math.round((summary.unlocked / summary.total) * 100) : 0;

  return (
    <ModalShell labelledBy="trophies-title" onClose={onClose} className="trophies-card app-modal-card">
      <header className="app-modal-head">
        <span className="app-modal-icon is-gold" aria-hidden="true">
          <Trophy size={18} />
        </span>
        <div>
          <span className="eyebrow">Hall of fame</span>
          <h2 id="trophies-title">Trophies</h2>
        </div>
        <button type="button" className="modal-x" onClick={onClose} aria-label="Close trophies">
          <X size={16} />
        </button>
      </header>

      <div className="trophies-summary">
        <div className="trophies-summary-num" aria-live="polite">
          <strong>{summary.unlocked}</strong>
          <span>/ {summary.total} unlocked</span>
        </div>
        <div
          className="trophies-summary-bar"
          role="progressbar"
          aria-label="Trophies unlocked"
          aria-valuemin={0}
          aria-valuemax={summary.total}
          aria-valuenow={summary.unlocked}
        >
          <span style={{ width: `${percent}%` }} />
        </div>
        <span className="trophies-summary-pct">{percent}%</span>
      </div>

      <div className="app-modal-body trophies-body">
        {ACHIEVEMENT_GROUPS.map((group) => {
          const groupItems = items.filter((item) => item.group === group.id);
          const counts = summary.byGroup[group.id];
          const Icon = GROUP_ICON[group.id];
          return (
            <section key={group.id} className={`trophy-group is-${group.id}`} aria-labelledby={`trophy-group-${group.id}`}>
              <header className="trophy-group-head">
                <span className="trophy-group-icon" aria-hidden="true">
                  <Icon size={15} />
                </span>
                <div>
                  <h3 id={`trophy-group-${group.id}`}>{group.title}</h3>
                  <p>{group.blurb}</p>
                </div>
                <span className="trophy-group-count">
                  {counts.unlocked}/{counts.total}
                </span>
              </header>
              <ul className="trophy-grid">
                {groupItems.map((item) => {
                  const pct = item.target > 0 ? Math.min(100, Math.round((item.current / item.target) * 100)) : 0;
                  return (
                    <li
                      key={item.id}
                      className={`trophy-card ${item.unlocked ? 'is-unlocked' : ''}`}
                      data-achievement-id={item.id}
                      data-unlocked={item.unlocked ? 'true' : 'false'}
                    >
                      <span className="trophy-card-icon" aria-hidden="true">
                        {item.unlocked ? <Check size={14} strokeWidth={3} /> : <Lock size={13} />}
                      </span>
                      <div className="trophy-card-text">
                        <strong>{item.title}</strong>
                        <span>{item.description}</span>
                        <div
                          className="trophy-card-bar"
                          role="progressbar"
                          aria-label={`${item.title} progress`}
                          aria-valuemin={0}
                          aria-valuemax={item.target}
                          aria-valuenow={item.current}
                        >
                          <span style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                      <span className="trophy-card-state">
                        {item.unlocked ? 'Unlocked' : `${item.current}/${item.target}`}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <footer className="app-modal-foot">
        <span className="app-modal-foot-note">Trophies update automatically from your saves — nothing extra to claim.</span>
        <button type="button" className="primary-btn" onClick={onClose} data-autofocus>
          Done
        </button>
      </footer>
    </ModalShell>
  );
}
