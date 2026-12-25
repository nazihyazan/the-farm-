import type { GameState, ItemId, TechDef, Tile, UnlockId } from '../types';

export const RESOURCE_ORDER: ItemId[] = [
  'hay',
  'wood',
  'carrot',
  'pumpkin',
  'power',
  'cactus',
  'gold',
  'bone',
  'weird_substance',
];

export const ITEM_NAMES: Record<ItemId, string> = {
  hay: 'Hay',
  wood: 'Wood',
  carrot: 'Carrot',
  pumpkin: 'Pumpkin',
  power: 'Power',
  cactus: 'Cactus',
  gold: 'Gold',
  bone: 'Bone',
  weird_substance: 'Weird Substance',
  water: 'Water',
  fertilizer: 'Fertilizer',
};

export const SHORT_ITEM_NAMES: Record<ItemId, string> = {
  hay: 'Hay',
  wood: 'Wood',
  carrot: 'Carrot',
  pumpkin: 'Pumpkin',
  power: 'Power',
  cactus: 'Cactus',
  gold: 'Gold',
  bone: 'Bone',
  weird_substance: 'Weird',
  water: 'Water',
  fertilizer: 'Fertilizer',
};

export const PLANT_NAMES: Record<string, string> = {
  grass: 'Grass',
  bush: 'Bush',
  tree: 'Tree',
  carrot: 'Carrot',
  pumpkin: 'Pumpkin',
  sunflower: 'Sunflower',
  cactus: 'Cactus',
  dead_pumpkin: 'Dead Pumpkin',
  hedge: 'Hedge',
  treasure: 'Treasure',
  apple: 'Apple',
  dinosaur: 'Dinosaur',
};

export function formatNumber(n: number | undefined | null): string {
  if (n == null || Number.isNaN(n)) return '0';
  return Math.round(n).toLocaleString('en-US');
}

export function formatFloat(n: number, digits = 2): string {
  return n.toFixed(digits);
}

/** Formats a number of seconds within a shift as mm:ss. */
export function formatShiftClock(elapsed: number, total = 60): string {
  const clamped = Math.max(0, Math.min(total, elapsed));
  const m = Math.floor(clamped / 60);
  const s = Math.floor(clamped % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/** Formats an absolute simulation timestamp relative to the shift start. */
export function formatEventTime(t: number, start: number): string {
  const rel = Math.max(0, t - start);
  const m = Math.floor(rel / 60);
  const s = rel - m * 60;
  return `${String(m).padStart(2, '0')}:${s.toFixed(1).padStart(4, '0')}`;
}

export function levelOf(state: GameState, tech: UnlockId): number {
  return state.unlocks[tech] ?? 0;
}

export function amountOf(state: GameState, item: ItemId): number {
  return state.resources[item] ?? 0;
}

export function canAfford(state: GameState, cost: { item: ItemId; amount: number }[]): boolean {
  return cost.every((c) => amountOf(state, c.item) >= c.amount);
}

export function missingPrereqs(state: GameState, tech: TechDef): string[] {
  return tech.prerequisites.filter((p) => levelOf(state, p.tech) < p.level).map((p) => p.label);
}

export function totalResearchLevels(techs: TechDef[]): number {
  return techs.reduce((acc, t) => acc + t.max_level, 0);
}

export function earnedResearchLevels(state: GameState, techs: TechDef[]): number {
  return techs.reduce((acc, t) => acc + Math.min(levelOf(state, t.id), t.max_level), 0);
}

/** Whether a tile's plant is mature at the given effective growth. */
export function isMatureAt(plant: NonNullable<Tile['plant']> | undefined | null, growth?: number): boolean {
  if (!plant) return false;
  if (plant.kind === 'dead_pumpkin') return true;
  if (['hedge', 'treasure', 'apple', 'dinosaur'].includes(plant.kind)) return false;
  if (growth != null) return growth + 1e-9 >= plant.needed;
  return plant.growth + 1e-9 >= plant.needed;
}

export function plantProgress(plant: NonNullable<Tile['plant']>, growth: number): number {
  if (plant.kind === 'dead_pumpkin') return 1;
  if (['hedge', 'treasure', 'apple', 'dinosaur'].includes(plant.kind)) return 1;
  if (plant.needed <= 0) return 0;
  return Math.max(0, Math.min(1, growth / plant.needed));
}

export function isSpecialKind(kind: string): boolean {
  return ['dead_pumpkin', 'hedge', 'treasure', 'apple', 'dinosaur'].includes(kind);
}

/** Resource ids that are relevant to the player's current progress. */
export function visibleResources(state: GameState): ItemId[] {
  const unlocked = state.unlocks;
  const visible: ItemId[] = [];
  const rules: Record<ItemId, boolean> = {
    hay: true,
    wood: true,
    carrot: (unlocked.carrots ?? 0) > 0 || (unlocked.plant ?? 0) > 0,
    pumpkin: (unlocked.pumpkins ?? 0) > 0 || (unlocked.expand ?? 0) >= 2,
    power: (unlocked.sunflowers ?? 0) > 0 || (unlocked.megafarm ?? 0) > 0 || (unlocked.expand ?? 0) >= 4,
    cactus: (unlocked.cactus ?? 0) > 0,
    gold: (unlocked.mazes ?? 0) > 0 || (unlocked.expand ?? 0) >= 4,
    bone: (unlocked.dinosaurs ?? 0) > 0,
    weird_substance: (unlocked.mazes ?? 0) > 0 || (unlocked.fertilizer ?? 0) > 0,
    water: false,
    fertilizer: false,
  };
  for (const id of RESOURCE_ORDER) {
    if (rules[id] || amountOf(state, id) > 0) visible.push(id);
  }
  return visible;
}

export function plantSummary(plant: NonNullable<Tile['plant']>): string {
  switch (plant.kind) {
    case 'cactus':
      return `Size ${plant.variant}`;
    case 'sunflower':
      return `${plant.variant} petals`;
    case 'pumpkin':
      return 'Fuses in ripe squares';
    case 'dead_pumpkin':
      return 'Rotten — till it away';
    case 'hedge':
      return 'Maze wall';
    case 'treasure':
      return 'Harvest to claim the gold';
    case 'apple':
      return 'Dinosaur snack';
    case 'dinosaur':
      return 'Tail segment';
    default:
      return '';
  }
}
