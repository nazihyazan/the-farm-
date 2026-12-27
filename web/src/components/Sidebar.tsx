import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Braces,
  Check,
  ChevronDown,
  Code2,
  FlaskConical,
  Lightbulb,
  Lock,
  Search,
  Star,
} from 'lucide-react';
import type { Catalog, GameState, TechDef, UnlockId } from '../types';
import {
  ITEM_NAMES,
  amountOf,
  canAfford,
  earnedResearchLevels,
  formatNumber,
  levelOf,
  missingPrereqs,
  totalResearchLevels,
} from '../game/format';
import { GUIDE_CHAPTERS, guideProgress } from '../data/guide';
import { API_GROUPS, API_TYPES, FIELD_RULES } from '../data/apiDocs';
import { templateById } from '../data/templates';
import { ItemGlyph, TechGlyph } from '../icons';

export type SidebarTab = 'research' | 'guide' | 'api';

interface Props {
  catalog: Catalog;
  shownState: GameState;
  committedState: GameState;
  active: boolean;
  buying: UnlockId | null;
  tab: SidebarTab;
  onTabChange: (tab: SidebarTab) => void;
  onBuy: (tech: UnlockId) => void;
  onLoadTemplate: (templateId: string) => void;
}

const CATEGORY_ORDER = ['Foundation', 'Crops', 'Automation', 'Frontier', 'Legacy'];

const CATEGORY_CLASS: Record<string, string> = {
  Foundation: 'foundation',
  Crops: 'crops',
  Automation: 'automation',
  Frontier: 'frontier',
  Legacy: 'legacy',
};

const COST_BADGE: Record<string, string> = {
  free: 'free',
  sensor: '0.05s sensor',
  action: '0.25s action',
};

export function Sidebar({
  catalog,
  shownState,
  committedState,
  active,
  buying,
  tab,
  onTabChange,
  onBuy,
  onLoadTemplate,
}: Props) {
  const researchCount = earnedResearchLevels(committedState, catalog.techs);
  const researchTotal = totalResearchLevels(catalog.techs);
  const guide = guideProgress(committedState);

  return (
    <aside className="panel sidebar-panel" aria-label="Almanac">
      <div className="sidebar-tabs" role="tablist" aria-label="Almanac sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'research'}
          className={`sidebar-tab ${tab === 'research' ? 'is-active' : ''}`}
          onClick={() => onTabChange('research')}
        >
          <FlaskConical size={15} />
          <span>Research</span>
          <span className="sidebar-tab-count">
            {researchCount}/{researchTotal}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'guide'}
          className={`sidebar-tab ${tab === 'guide' ? 'is-active' : ''}`}
          onClick={() => onTabChange('guide')}
        >
          <BookOpen size={15} />
          <span>Field Guide</span>
          <span className="sidebar-tab-count">
            {guide.done}/{guide.total}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'api'}
          className={`sidebar-tab ${tab === 'api' ? 'is-active' : ''}`}
          onClick={() => onTabChange('api')}
        >
          <Braces size={15} />
          <span>Rust API</span>
        </button>
      </div>

      <div className="sidebar-scroll">
        {tab === 'research' && (
          <ResearchPanel
            catalog={catalog}
            shownState={shownState}
            committedState={committedState}
            active={active}
            buying={buying}
            onBuy={onBuy}
          />
        )}
        {tab === 'guide' && (
          <GuidePanel shownState={shownState} committedState={committedState} onLoadTemplate={onLoadTemplate} />
        )}
        {tab === 'api' && <ApiPanel />}
      </div>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Research
// ---------------------------------------------------------------------------

function LevelPips({ level, max }: { level: number; max: number }) {
  return (
    <span className="level-pips" aria-label={`Level ${level} of ${max}`}>
      {Array.from({ length: max }, (_, i) => (
        <span key={i} className={`level-pip ${i < level ? 'is-filled' : ''} ${i === level && level < max ? 'is-next' : ''}`} />
      ))}
    </span>
  );
}

function ResearchPanel({
  catalog,
  shownState,
  committedState,
  active,
  buying,
  onBuy,
}: {
  catalog: Catalog;
  shownState: GameState;
  committedState: GameState;
  active: boolean;
  buying: UnlockId | null;
  onBuy: (tech: UnlockId) => void;
}) {
  const earned = earnedResearchLevels(shownState, catalog.techs);
  const total = totalResearchLevels(catalog.techs);
  const grouped = CATEGORY_ORDER.map((category) => ({
    category,
    techs: catalog.techs.filter((t) => t.category === category),
  })).filter((g) => g.techs.length > 0);

  return (
    <div className="research-view">
      <div className="research-intro">
        <div className="research-intro-top">
          <div>
            <span className="eyebrow">Estate upgrades</span>
            <h2>Research</h2>
          </div>
          <span className="research-fraction">
            {earned} <small>/ {total} levels</small>
          </span>
        </div>
        <p>
          Spend what your drone harvests. Research applies immediately — and every topic is also callable from Rust with{' '}
          <code>unlock(Unlock::…)</code>.
        </p>
        <div className="progress-track">
          <span style={{ width: `${total ? (earned / total) * 100 : 0}%` }} />
        </div>
      </div>

      {active && (
        <div className="research-notice">
          <Lock size={13} /> Research is locked while a shift is playing. Pause and skip to the bell to invest.
        </div>
      )}

      {grouped.map(({ category, techs }) => (
        <div key={category} className="tech-group">
          <div className="tech-group-head">
            <span className={`group-mark group-${CATEGORY_CLASS[category] ?? 'foundation'}`} />
            <h3>{category}</h3>
            <span className="group-count">{techs.length}</span>
          </div>
          <div className="tech-list">
            {techs.map((tech) => (
              <TechCard
                key={tech.id}
                tech={tech}
                liveState={shownState}
                buyState={committedState}
                active={active}
                buying={buying}
                onBuy={onBuy}
              />
            ))}
          </div>
        </div>
      ))}

      <div className="research-footnote">
        <Star size={14} />
        <span>
          Buying The Leaderboard earns a permanent Legacy star through <strong>Rewrite</strong>. Costs and effects are validated
          by the Rust runtime.
        </span>
      </div>
    </div>
  );
}

function TechCard({
  tech,
  liveState,
  buyState,
  active,
  buying,
  onBuy,
}: {
  tech: TechDef;
  liveState: GameState;
  buyState: GameState;
  active: boolean;
  buying: UnlockId | null;
  onBuy: (tech: UnlockId) => void;
}) {
  const liveLevel = Math.min(levelOf(liveState, tech.id), tech.max_level);
  const buyLevel = Math.min(levelOf(buyState, tech.id), tech.max_level);
  const maxed = buyLevel >= tech.max_level;
  const nextDef = maxed ? null : tech.levels[buyLevel];
  const lastDef = tech.levels[tech.max_level - 1];
  const missing = missingPrereqs(buyState, tech);
  const affordable = nextDef ? canAfford(buyState, nextDef.cost) : false;
  const busyHere = buying === tech.id;
  const canBuy = !!nextDef && missing.length === 0 && affordable && !active && buying === null;
  const stateClass = maxed ? 'is-maxed' : missing.length > 0 ? 'is-locked' : affordable ? 'is-affordable' : 'is-owned';
  const categoryClass = CATEGORY_CLASS[tech.category] ?? 'foundation';

  return (
    <article className={`tech-card ${stateClass}`} title={tech.description}>
      <div className="tech-top">
        <span className={`tech-icon cat-${categoryClass}`}>
          <TechGlyph icon={tech.icon} size={20} />
        </span>
        <div className="tech-name-block">
          <div className="tech-name-row">
            <h4>{tech.name}</h4>
            <span className="tech-level">
              {buyLevel}/{tech.max_level}
            </span>
          </div>
          <p className="tech-tagline">{tech.tagline}</p>
        </div>
        <LevelPips level={liveLevel} max={tech.max_level} />
      </div>

      <p className="tech-note">
        {nextDef ? nextDef.note : lastDef.note}
        {maxed && <span className="tech-note-done"> — complete</span>}
      </p>

      {!maxed && missing.length > 0 && (
        <div className="tech-locked-row">
          <Lock size={12} />
          <span>Requires {missing.join(' · ')}</span>
        </div>
      )}

      {nextDef && missing.length === 0 && (
        <div className="tech-buy-row">
          <div className="cost-chips">
            {nextDef.cost.map((c) => {
              const have = amountOf(buyState, c.item);
              const short = have < c.amount;
              return (
                <span
                  key={c.item}
                  className={`cost-chip item-${c.item} ${short ? 'is-short' : 'is-ok'}`}
                  title={`${formatNumber(c.amount)} ${ITEM_NAMES[c.item]} needed · you have ${formatNumber(have)}`}
                >
                  <ItemGlyph id={c.item} size={13} />
                  <span>{formatNumber(c.amount)}</span>
                </span>
              );
            })}
          </div>
          <button
            type="button"
            className="buy-btn"
            disabled={!canBuy}
            onClick={() => onBuy(tech.id)}
          >
            {busyHere ? (
              <>
                <span className="spinner dark" /> Buying…
              </>
            ) : active ? (
              'Shift running'
            ) : missing.length > 0 ? (
              'Locked'
            ) : affordable ? (
              <>
                Research <ArrowRight size={13} />
              </>
            ) : (
              'Need more'
            )}
          </button>
        </div>
      )}

      {maxed && (
        <div className="tech-complete-row">
          <Check size={14} /> Researched to maximum
        </div>
      )}
    </article>
  );
}

// ---------------------------------------------------------------------------
// Field guide
// ---------------------------------------------------------------------------

function GuidePanel({
  shownState,
  committedState,
  onLoadTemplate,
}: {
  shownState: GameState;
  committedState: GameState;
  onLoadTemplate: (templateId: string) => void;
}) {
  const done = guideProgress(shownState);
  const currentIndex = GUIDE_CHAPTERS.findIndex((c) => !safeGoal(c, committedState));

  return (
    <div className="guide-view">
      <div className="guide-intro">
        <span className="eyebrow">From wild grass to Legacy</span>
        <h2>Field Guide</h2>
        <p>
          Fourteen chapters trace the whole farm. Follow them in order, or skip ahead — the estate is yours to program. Load a
          snippet whenever you want a working starting point.
        </p>
        <div className="guide-progress-row">
          <div className="progress-track grow">
            <span style={{ width: `${(done.done / done.total) * 100}%` }} />
          </div>
          <span className="guide-progress-label">
            {done.done} / {done.total} chapters
          </span>
        </div>
      </div>

      <ol className="chapter-list">
        {GUIDE_CHAPTERS.map((chapter, i) => {
          const complete = safeGoal(chapter, shownState);
          const isCurrent = !complete && i === currentIndex;
          return (
            <li
              key={chapter.id}
              className={`chapter-card ${complete ? 'is-done' : ''} ${isCurrent ? 'is-current' : ''}`}
            >
              <div className="chapter-mark" aria-hidden="true">
                {complete ? <Check size={14} /> : <span>{String(i + 1).padStart(2, '0')}</span>}
              </div>
              <div className="chapter-body">
                <div className="chapter-head">
                  <span className="chapter-eyebrow">{chapter.eyebrow}</span>
                  {isCurrent && <span className="chapter-now">Up next</span>}
                  {complete && <span className="chapter-done-tag">Done</span>}
                </div>
                <h3>{chapter.title}</h3>
                <p>{chapter.description}</p>
                {chapter.tip && (
                  <div className="chapter-tip">
                    <Lightbulb size={13} />
                    <span>{chapter.tip}</span>
                  </div>
                )}
                <div className="chapter-foot">
                  <span className="chapter-progress">{chapter.progress ? chapter.progress(shownState) : ''}</span>
                  {chapter.templateId && templateById(chapter.templateId) && (
                    <button
                      type="button"
                      className="load-snippet-btn"
                      onClick={() => chapter.templateId && onLoadTemplate(chapter.templateId)}
                      title="Replace the editor contents with this starter program"
                    >
                      <Code2 size={13} /> Load code
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function safeGoal(chapter: (typeof GUIDE_CHAPTERS)[number], state: GameState): boolean {
  try {
    return chapter.goal(state);
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Rust API reference
// ---------------------------------------------------------------------------

function ApiPanel() {
  const [query, setQuery] = useState('');
  const [rulesOpen, setRulesOpen] = useState(false);
  const q = query.trim().toLowerCase();

  const groups = useMemo(() => {
    if (!q) return API_GROUPS;
    return API_GROUPS.map((g) => ({
      ...g,
      entries: g.entries.filter(
        (e) =>
          e.signature.toLowerCase().includes(q) ||
          e.desc.toLowerCase().includes(q) ||
          (e.note ?? '').toLowerCase().includes(q) ||
          g.title.toLowerCase().includes(q),
      ),
    })).filter((g) => g.entries.length > 0);
  }, [q]);

  const types = useMemo(() => {
    if (!q) return API_TYPES;
    return API_TYPES.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.desc.toLowerCase().includes(q) ||
        t.variants.some((v) => v.toLowerCase().includes(q)),
    );
  }, [q]);

  const noResults = groups.length === 0 && types.length === 0;

  return (
    <div className="api-view">
      <div className="api-intro">
        <span className="eyebrow">Everything is a real function</span>
        <h2>Rust API</h2>
        <p>
          Your file is compiled as native Rust and linked against the <code>farm</code> runtime. Start every program with{' '}
          <code>use farm::*;</code>. The simulation advances whenever you call an action or sensor.
        </p>
        <div className="api-import-line">
          <code>use farm::*;</code>
          <span>Shift = 60s · action 0.25s · sensor 0.05s · ×0.88<sup>Overclock</sup></span>
        </div>
      </div>

      <div className="api-search">
        <Search size={15} />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search functions, types, items…"
          aria-label="Search Rust API reference"
        />
        {query && (
          <button type="button" className="api-search-clear" onClick={() => setQuery('')} aria-label="Clear search">
            ×
          </button>
        )}
      </div>

      {noResults && (
        <div className="api-empty">
          No API entries match “{query}”. Try <code>harvest</code>, <code>cactus</code> or <code>rotation</code>.
        </div>
      )}

      {groups.map((group) => (
        <section key={group.id} className="api-group">
          <div className="api-group-head">
            <h3>{group.title}</h3>
            <p>{group.blurb}</p>
          </div>
          <div className="api-entries">
            {group.entries.map((entry) => (
              <div key={entry.signature} className="api-entry">
                <div className="api-sig-row">
                  <code className="api-sig">{entry.signature}</code>
                  {entry.cost && <span className={`api-cost cost-${entry.cost}`}>{COST_BADGE[entry.cost]}</span>}
                </div>
                <p className="api-desc">{entry.desc}</p>
                {entry.note && <p className="api-note">{entry.note}</p>}
              </div>
            ))}
          </div>
        </section>
      ))}

      {types.length > 0 && (
        <section className="api-group">
          <div className="api-group-head">
            <h3>Enums & types</h3>
            <p>Variants are written after the enum name with two colons, e.g. <code>Entity::Carrot</code>.</p>
          </div>
          <div className="api-types">
            {types.map((t) => (
              <div key={t.name} className="api-type">
                <div className="api-type-head">
                  <code>{t.name}</code>
                  <span>{t.desc}</span>
                </div>
                <div className="api-variants">
                  {t.variants.map((v) => (
                    <code key={v}>{v}</code>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {!q && (
        <div className="api-rules">
          <button type="button" className="api-rules-toggle" onClick={() => setRulesOpen((v) => !v)} aria-expanded={rulesOpen}>
            <span>
              <ChevronDown size={15} className={rulesOpen ? 'is-open' : ''} /> Mechanics cheat sheet
            </span>
            <small>yields · water · companions · mazes · rotation</small>
          </button>
          {rulesOpen && (
            <div className="api-rule-list">
              {FIELD_RULES.map((r) => (
                <div key={r.title} className="api-rule">
                  <h4>{r.title}</h4>
                  <p>{r.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
