import { useEffect, useMemo, useRef, useState } from 'react';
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
  X,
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
  visibleResources,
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
  onClose?: () => void;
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
  onClose,
}: Props) {
  const researchCount = earnedResearchLevels(committedState, catalog.techs);
  const researchTotal = totalResearchLevels(catalog.techs);
  const guide = guideProgress(committedState);
  const isTree = tab === 'research';

  return (
    <aside className={`panel sidebar-panel ${isTree ? 'research-tree-panel' : 'sidebar-window-panel'}`} aria-label="Almanac">
      <div className="sidebar-tabs" role="tablist" aria-label="Almanac sections">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'research'}
          className={`sidebar-tab tree-tab ${tab === 'research' ? 'is-active' : ''}`}
          onClick={() => onTabChange('research')}
          title="Research tree"
        >
          <FlaskConical size={15} />
          <span className="sr-only">Research</span>
          <span className="sr-only sidebar-tab-count">
            {researchCount}/{researchTotal}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'guide'}
          className={`sidebar-tab tree-tab ${tab === 'guide' ? 'is-active' : ''}`}
          onClick={() => onTabChange('guide')}
          title="Field Guide"
        >
          <BookOpen size={15} />
          <span className="sr-only">Field Guide</span>
          <span className="sr-only sidebar-tab-count">
            {guide.done}/{guide.total}
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'api'}
          className={`sidebar-tab tree-tab ${tab === 'api' ? 'is-active' : ''}`}
          onClick={() => onTabChange('api')}
          title="Rust API"
        >
          <Braces size={15} />
          <span className="sr-only">Rust API</span>
        </button>
        {onClose && (
          <button
            type="button"
            className="sidebar-close-btn"
            onClick={onClose}
            title="Close window"
            aria-label="Close window"
          >
            <X size={13} />
          </button>
        )}
      </div>

      {isTree ? (
        <ResearchTree
          catalog={catalog}
          shownState={shownState}
          committedState={committedState}
          active={active}
          buying={buying}
          onBuy={onBuy}
        />
      ) : (
        <div className="sidebar-scroll">
          {tab === 'guide' && (
            <GuidePanel shownState={shownState} committedState={committedState} onLoadTemplate={onLoadTemplate} />
          )}
          {tab === 'api' && <ApiPanel />}
        </div>
      )}
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Research tree
// ---------------------------------------------------------------------------

const TREE_ROW = 104;
const TREE_STEP = 142;
const TREE_NODE = 62;

function layoutTechs(techs: TechDef[]) {
  const map = new Map(techs.map((t) => [t.id, t]));
  const depthCache = new Map<UnlockId, number>();
  const depthOf = (tech: TechDef, seen: Set<UnlockId> = new Set()): number => {
    if (depthCache.has(tech.id)) return depthCache.get(tech.id)!;
    if (seen.has(tech.id)) return 0;
    seen.add(tech.id);
    let d = 0;
    for (const p of tech.prerequisites) {
      const parent = map.get(p.tech);
      if (parent) d = Math.max(d, depthOf(parent, seen) + 1);
    }
    depthCache.set(tech.id, d);
    return d;
  };
  const groups = new Map<number, TechDef[]>();
  for (const tech of techs) {
    const d = depthOf(tech);
    const list = groups.get(d) ?? [];
    list.push(tech);
    groups.set(d, list);
  }
  const maxCount = Math.max(1, ...[...groups.values()].map((g) => g.length));
  const maxDepth = Math.max(0, ...[...groups.keys()]);
  const width = Math.max(980, maxCount * TREE_STEP + 170);
  const height = 50 + (maxDepth + 1) * TREE_ROW + 170;
  const pos = new Map<UnlockId, { x: number; y: number }>();
  [...groups.entries()].forEach(([d, list]) => {
    const start = (width - Math.max(0, list.length - 1) * TREE_STEP) / 2 - TREE_NODE / 2;
    list.forEach((tech, i) => {
      pos.set(tech.id, { x: start + i * TREE_STEP, y: 34 + d * TREE_ROW });
    });
  });
  return { pos, width, height };
}

function ResearchTree({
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
  const [selectedId, setSelectedId] = useState<UnlockId>(() =>
    catalog.techs.some((t) => t.id === 'plant') ? 'plant' : catalog.techs[0]?.id ?? 'plant',
  );
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const layout = useMemo(() => layoutTechs(catalog.techs), [catalog.techs]);
  const resources = visibleResources(committedState);

  // Center the selected node (Planting by default) when the tree opens so
  // the buy card is immediately reachable on narrow screens too.
  useEffect(() => {
    const viewport = viewportRef.current;
    const spot = layout.pos.get(selectedId);
    if (!viewport || !spot) return;
    const frame = window.requestAnimationFrame(() => {
      const target = spot.x + TREE_NODE / 2 - viewport.clientWidth / 2;
      if (viewport.scrollWidth > viewport.clientWidth) {
        viewport.scrollLeft = Math.max(0, Math.min(target, viewport.scrollWidth - viewport.clientWidth));
      }
    });
    return () => window.cancelAnimationFrame(frame);
    // Only recenter when the tree first mounts, not on every selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="research-tree">
      <div className="tree-resources" aria-label="Farm resources">
        {resources.map((id) => (
          <span key={id} className={`tree-resource res-${id} ${amountOf(shownState, id) === 0 ? 'is-empty' : ''}`} title={ITEM_NAMES[id]}>
            <ItemGlyph id={id} size={18} />
            <span>{formatNumber(amountOf(shownState, id))}</span>
          </span>
        ))}
      </div>

      <div className="tree-viewport" ref={viewportRef}>
        <div className="tree-canvas" style={{ width: layout.width, height: layout.height }}>
          <svg className="tree-links" width={layout.width} height={layout.height} aria-hidden="true">
            {catalog.techs.flatMap((tech) => {
              const child = layout.pos.get(tech.id);
              if (!child) return [];
              return tech.prerequisites.flatMap((pre) => {
                const parent = layout.pos.get(pre.tech);
                if (!parent) return [];
                const x1 = parent.x + TREE_NODE / 2;
                const y1 = parent.y + TREE_NODE;
                const x2 = child.x + TREE_NODE / 2;
                const y2 = child.y;
                const midY = (y1 + y2) / 2;
                return [
                  <path
                    key={`${pre.tech}-${tech.id}`}
                    d={`M ${x1} ${y1} L ${x1} ${midY} L ${x2} ${midY} L ${x2} ${y2}`}
                    fill="none"
                    stroke="rgba(190, 206, 210, 0.62)"
                    strokeWidth="2"
                  />,
                ];
              });
            })}
          </svg>

          {catalog.techs.map((tech) => {
            const spot = layout.pos.get(tech.id);
            if (!spot) return null;
            return (
              <TreeTechCard
                key={tech.id}
                tech={tech}
                x={spot.x}
                y={spot.y}
                selected={selectedId === tech.id}
                onSelect={() => setSelectedId(tech.id)}
                liveState={shownState}
                buyState={committedState}
                active={active}
                buying={buying}
                onBuy={onBuy}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}

function TreeTechCard({
  tech,
  x,
  y,
  selected,
  onSelect,
  liveState,
  buyState,
  active,
  buying,
  onBuy,
}: {
  tech: TechDef;
  x: number;
  y: number;
  selected: boolean;
  onSelect: () => void;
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
  const popUp = y > 330;

  return (
    <article
      className={`tech-card tree-node ${stateClass} ${selected ? 'is-selected' : ''} cat-${categoryClass}`}
      style={{ left: x, top: y }}
      title={`${tech.name} — ${tech.tagline}`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
    >
      <h4 className="sr-only">{tech.name}</h4>
      <div className={`tree-node-box cat-${categoryClass}`}>
        <TechGlyph icon={tech.icon} size={25} />
        <span className="tree-node-level">
          {buyLevel}/{tech.max_level}
        </span>
        {liveLevel !== buyLevel && <span className="tree-node-live" />}
      </div>

      {selected && (
        <div className={`tree-pop ${popUp ? 'is-up' : ''}`} onClick={(e) => e.stopPropagation()}>
          <div className="tree-pop-head">
            <strong>{tech.name}</strong>
            <span>{buyLevel}/{tech.max_level}</span>
          </div>
          <p className="tree-pop-tag">{tech.tagline}</p>
          <p className="tree-pop-note">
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
                onClick={(e) => {
                  e.stopPropagation();
                  onBuy(tech.id);
                }}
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
  onClose?: () => void;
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
