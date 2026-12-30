import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Braces,
  Check,
  ChevronDown,
  FlaskConical,
  Lock,
  MapPin,
  Search,
  Sparkles,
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
import { API_GROUPS, API_TYPES, FIELD_RULES } from '../data/apiDocs';
import { templateById } from '../data/templates';
import { ItemGlyph, TechGlyph } from '../icons';

export type SidebarTab = 'research' | 'api';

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
          <ApiPanel />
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

interface ResearchLessonMeta {
  steps: string[];
  code: string;
}

/** Hand-written practice notes for each of the 16 research topics. */
const RESEARCH_LESSONS: Record<string, ResearchLessonMeta> = {
  plant: {
    steps: [
      'Harvest wild grass until the silo holds at least 8 Hay.',
      'Complete this lesson to unlock plant(Entity) for your Rust programs.',
      'Till a tile to Soil, then call plant(Entity::Grass) in a loop.',
    ],
    code: `if can_harvest() {
    harvest();
    till();
    if plant(Entity::Grass) {
        println!("seed sown");
    }
}`,
  },
  expand: {
    steps: [
      'Use get_world_size() so loops adapt when the field grows.',
      'Complete the level to double the field; the expansion clears every tile.',
      'Re-run your farm loop on the larger grid.',
    ],
    code: `let n = get_world_size();
for _ in 0..n {
    move_dir(Direction::East);
}`,
  },
  speed: {
    steps: [
      'Faster actions fit more harvests inside the 60-second shift.',
      'Bank the cost, then complete the level for a permanent speed boost.',
      'Keep loops tight: avoid needless sensor calls between actions.',
    ],
    code: `for _ in 0..8 {
    if can_harvest() {
        harvest();
    }
    move_dir(Direction::East);
}`,
  },
  grass: {
    steps: [
      'Till Soil and plant Grass, then harvest it every second.',
      'Complete the level to add +1 Hay to every grass harvest.',
      'Sweep the field with harvest → till → plant loops.',
    ],
    code: `if can_harvest() {
    harvest();
}
till();
plant(Entity::Grass);`,
  },
  trees: {
    steps: [
      'Sow Bush or Tree seeds on tilled Soil for a steady Wood supply.',
      'Keep Trees on a checkerboard so neighbours do not slow their growth.',
      'Complete the level to add +1 Wood to both harvests.',
    ],
    code: `till();
plant(Entity::Tree);
// Bush is faster (4s):
// till(); plant(Entity::Bush);`,
  },
  carrots: {
    steps: [
      'Till Grassland into Soil before sowing Carrot seeds.',
      'Harvest ripe Carrots for Carrot items.',
      'Complete the level to add +1 Carrot per harvest.',
    ],
    code: `till();
plant(Entity::Carrot);
if can_harvest() {
    harvest();
}`,
  },
  watering: {
    steps: [
      'Keep Soil damp with use_item(Item::Water) to speed up growth.',
      'Water evaporates over time, so water right before a growth window.',
      'Complete the level for a bigger splash per use.',
    ],
    code: `if get_water() < 0.5 {
    use_item(Item::Water);
}`,
  },
  fertilizer: {
    steps: [
      'Complete the level to unlock use_item(Item::Fertilizer).',
      'Fertilize a growing crop once for an instant growth boost.',
      'Harvest the fertilized crop later for bonus Weird Substance.',
    ],
    code: `plant(Entity::Pumpkin);
use_item(Item::Fertilizer);`,
  },
  pumpkins: {
    steps: [
      'Plant Pumpkins on tilled Soil and let them mature.',
      'Fill a k×k square with ripe Pumpkins so they fuse into one block.',
      'Harvest any tile in the square to cash out the whole fused payout.',
    ],
    code: `till();
plant(Entity::Pumpkin);
if can_harvest() {
    harvest();
}`,
  },
  sunflowers: {
    steps: [
      'Sow Sunflowers on tilled Soil to generate Power.',
      'Grow 10+ Sunflowers and harvest a highest-petal bloom for a 5× payout.',
      'Complete the level to raise base Power by +2.',
    ],
    code: `till();
plant(Entity::Sunflower);
if can_harvest() {
    harvest();
}`,
  },
  megafarm: {
    steps: [
      'Complete the level to unlock spawn_drone() and join().',
      'Write a fn task() that harvests a patch, then spawn workers.',
      'Call join() before main returns so every worker finishes.',
    ],
    code: `fn worker() {
    harvest();
}
fn main() {
    spawn_drone(worker);
    join();
}`,
  },
  cactus: {
    steps: [
      'Plant Cacti on tilled Soil and read their size with measure().',
      'Sort neighbours with swap() so sizes never decrease North or East.',
      'Harvest one Cactus to chain-harvest the whole sorted region.',
    ],
    code: `till();
plant(Entity::Cactus);
let size = measure();
println!("cactus size = {}", size);`,
  },
  polyculture: {
    steps: [
      'Complete the level to unlock get_companion().',
      'Read the companion entity and direction the crop is asking for.',
      'Plant that companion on the neighbouring tile before harvesting.',
    ],
    code: `if let Some((entity, x, y)) = get_companion() {
    println!("wants {:?} toward {},{}", entity, x, y);
}`,
  },
  mazes: {
    steps: [
      'Grow a Bush, then feed it WeirdSubstance with use_item_n().',
      'Call locate_treasure() to reveal the chest from anywhere.',
      'Harvest the Treasure for Gold to clear the maze.',
    ],
    code: `plant(Entity::Bush);
use_item_n(Item::WeirdSubstance, 1);
if let Some((x, y)) = locate_treasure() {
    println!("treasure at {},{}", x, y);
}`,
  },
  rotation: {
    steps: [
      'Track which crop grew last on every tile.',
      'Alternate two different crops on the same tile to claim the bonus.',
      'Complete the level to raise the rotation bonus by +10%.',
    ],
    code: `till();
plant(Entity::Grass);
// On the next cycle, sow a different crop on this tile.`,
  },
  leaderboard: {
    steps: [
      'Automate the whole farm: crops, drones, mazes and rotation.',
      'Bank 500 Gold, 900 Power, 1500 Pumpkin and 600 Cactus.',
      'Buy the final badge to unlock Rewrite and a permanent Legacy star.',
    ],
    code: `println!(
    "leaderboard level = {}",
    num_unlocked(Unlock::Leaderboard)
);`,
  },
};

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
  const width = Math.max(1020, maxCount * TREE_STEP + 190);
  const height = 110 + (maxDepth + 1) * TREE_ROW + 170;
  const pos = new Map<UnlockId, { x: number; y: number }>();
  [...groups.entries()].forEach(([d, list]) => {
    const start = (width - Math.max(0, list.length - 1) * TREE_STEP) / 2 - TREE_NODE / 2;
    list.forEach((tech, i) => {
      pos.set(tech.id, { x: start + i * TREE_STEP, y: 74 + d * TREE_ROW });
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
  const layout = useMemo(() => layoutTechs(catalog.techs), [catalog.techs]);
  const resources = visibleResources(committedState);

  // Next lesson on the trail: an unlocked, not-yet-maxed topic, preferring
  // one the player can already afford.
  const currentTech = useMemo(() => {
    const open = catalog.techs.filter(
      (t) => levelOf(committedState, t.id) < t.max_level && missingPrereqs(committedState, t).length === 0,
    );
    return (
      open.find((t) => {
        const lvl = Math.min(levelOf(committedState, t.id), t.max_level);
        return canAfford(committedState, t.levels[lvl]?.cost ?? []);
      }) ??
      open[0] ??
      null
    );
  }, [catalog.techs, committedState]);

  const [selectedId, setSelectedId] = useState<UnlockId>(() =>
    currentTech?.id ?? (catalog.techs.some((t) => t.id === 'plant') ? 'plant' : catalog.techs[0]?.id ?? 'plant'),
  );
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const mastered = earnedResearchLevels(committedState, catalog.techs);
  const totalLevels = totalResearchLevels(catalog.techs);
  const topicsDone = catalog.techs.filter(
    (t) => levelOf(committedState, t.id) >= t.max_level,
  ).length;

  // Center the selected lesson when the tree opens so its card is reachable.
  useEffect(() => {
    const viewport = viewportRef.current;
    const spot = layout.pos.get(selectedId);
    if (!viewport || !spot) return;
    const frame = window.requestAnimationFrame(() => {
      const targetX = spot.x + TREE_NODE / 2 - viewport.clientWidth / 2;
      const targetY = spot.y - viewport.clientHeight / 2 + 90;
      if (viewport.scrollWidth > viewport.clientWidth) {
        viewport.scrollLeft = Math.max(0, Math.min(targetX, viewport.scrollWidth - viewport.clientWidth));
      }
      if (viewport.scrollHeight > viewport.clientHeight) {
        viewport.scrollTop = Math.max(0, Math.min(targetY, viewport.scrollHeight - viewport.clientHeight));
      }
    });
    return () => window.cancelAnimationFrame(frame);
    // Only recenter when the tree first mounts, not on every selection.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Translate a node's coordinates into the trail step number (1..66).
  const lessonNumberFor = (tech: TechDef, level: number) => {
    let n = 0;
    for (const t of catalog.techs) {
      if (t.id === tech.id) return n + Math.max(1, Math.min(level, t.max_level));
      n += t.max_level;
    }
    return n + 1;
  };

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

      <div className="tree-trail-head" aria-label="Research trail progress">
        <div className="tree-trail-row">
          <strong>Research Trail</strong>
          <span>
            {mastered}/{totalLevels} lessons · {topicsDone}/{catalog.techs.length} topics
          </span>
        </div>
        <div
          className="tree-trail-bar"
          role="progressbar"
          aria-label="Research lessons mastered"
          aria-valuemin={0}
          aria-valuemax={totalLevels}
          aria-valuenow={mastered}
        >
          <span style={{ width: `${Math.min(100, (mastered / Math.max(1, totalLevels)) * 100)}%` }} />
        </div>
        {currentTech ? (
          <p className="tree-trail-next">
            <MapPin size={12} />
            <span>
              You are here: <strong>{currentTech.name}</strong> —{' '}
              {currentTech.levels[Math.min(levelOf(committedState, currentTech.id), currentTech.max_level - 1)]?.note}
            </span>
          </p>
        ) : (
          <p className="tree-trail-next is-done">
            <Sparkles size={12} /> Every research lesson is mastered.
          </p>
        )}
      </div>

      <div className="tree-viewport" ref={viewportRef}>
        <div className="tree-canvas" style={{ width: layout.width, height: layout.height }}>
          <svg className="tree-links" width={layout.width} height={layout.height} aria-hidden="true">
            {catalog.techs.flatMap((tech) => {
              const child = layout.pos.get(tech.id);
              if (!child) return [];
              const childDone = levelOf(committedState, tech.id) >= tech.max_level;
              const childOpen = missingPrereqs(committedState, tech).length === 0;
              const stroke = childDone
                ? '#f4d27a'
                : childOpen
                  ? 'rgba(255, 248, 222, 0.88)'
                  : 'rgba(18, 30, 38, 0.34)';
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
                    stroke={stroke}
                    strokeWidth={childDone ? 3.2 : childOpen ? 2.6 : 2}
                    strokeDasharray={childOpen ? undefined : '5 5'}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />,
                ];
              });
            })}
          </svg>

          {catalog.techs.map((tech) => {
            const spot = layout.pos.get(tech.id);
            if (!spot) return null;
            const align =
              spot.x < 155 ? 'start' : spot.x > layout.width - 225 ? 'end' : 'center';
            const topicIndex = catalog.techs.findIndex((t) => t.id === tech.id) + 1;
            return (
              <TreeTechCard
                key={tech.id}
                tech={tech}
                x={spot.x}
                y={spot.y}
                align={align}
                topicIndex={topicIndex}
                topicsTotal={catalog.techs.length}
                lessonNumberFor={lessonNumberFor}
                selected={selectedId === tech.id}
                current={currentTech?.id === tech.id}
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
  align,
  topicIndex,
  topicsTotal,
  lessonNumberFor,
  selected,
  current,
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
  align: 'start' | 'center' | 'end';
  topicIndex: number;
  topicsTotal: number;
  lessonNumberFor: (tech: TechDef, level: number) => number;
  selected: boolean;
  current: boolean;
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
  const popUp = y > 360;
  const lessonNo = maxed ? lessonNumberFor(tech, tech.max_level) : lessonNumberFor(tech, buyLevel + 1);
  const meta = RESEARCH_LESSONS[tech.id] ?? {
    steps: [nextDef?.note ?? lastDef.note],
    code: 'use farm::*;',
  };

  return (
    <article
      className={`tech-card tree-node ${stateClass} ${selected ? 'is-selected' : ''} ${
        current ? 'is-current-here' : ''
      } cat-${categoryClass}`}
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
        {maxed && (
          <span className="tree-node-check" aria-hidden="true">
            <Check size={10} strokeWidth={3.4} />
          </span>
        )}
        {liveLevel !== buyLevel && <span className="tree-node-live" />}
      </div>
      <span className="tree-node-name" aria-hidden="true">
        {tech.name}
      </span>
      {current && (
        <span className="tree-node-here" aria-hidden="true">
          <MapPin size={9} /> NEXT
        </span>
      )}

      {selected && (
        <div
          className={`tree-pop align-${align} ${popUp ? 'is-up' : ''}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="tree-pop-head">
            <span className="tree-pop-kicker">
              Lesson {lessonNo} · Topic {topicIndex}/{topicsTotal}
            </span>
            <span>
              {buyLevel}/{tech.max_level}
            </span>
          </div>
          <strong className="tree-pop-title">{tech.name}</strong>
          <p className="tree-pop-tag">
            {tech.tagline} · {tech.category}
          </p>

          <div className="tree-pop-overview">{tech.description}</div>

          <div className="tree-lesson-steps">
            <span className="tree-lesson-label">Your lesson</span>
            <ol>
              {meta.steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </div>

          <pre className="tree-lesson-code">
            <code>{meta.code}</code>
          </pre>

          <div className="tree-reward-row">
            <Sparkles size={13} />
            <div>
              <span>Reward</span>
              <p>{nextDef ? nextDef.note : lastDef.note}</p>
            </div>
          </div>

          {!maxed && missing.length > 0 && (
            <div className="tech-locked-row">
              <Lock size={12} />
              <span>Finish first: {missing.join(' · ')}</span>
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
                    <span className="spinner dark" /> Completing…
                  </>
                ) : active ? (
                  'Shift running'
                ) : missing.length > 0 ? (
                  'Locked'
                ) : affordable ? (
                  <>
                    Complete lesson <ArrowRight size={13} />
                  </>
                ) : (
                  'Need more'
                )}
              </button>
            </div>
          )}
          {maxed && (
            <div className="tech-complete-row">
              <Check size={14} /> Lesson mastered — reward claimed
            </div>
          )}
        </div>
      )}
    </article>
  );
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
