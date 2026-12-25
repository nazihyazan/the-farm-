import type { Catalog, GameState, RunEvent, RunOutput } from '../types';

export const SAVE_KEY = 'rewritten-farm-save-v1';

export interface SaveData {
  state: GameState;
  code: string;
  shiftLogSeen: number;
  savedAt: number;
}

export function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function isValidState(state: unknown): state is GameState {
  if (!state || typeof state !== 'object') return false;
  const s = state as Partial<GameState>;
  if (typeof s.size !== 'number' || ![1, 2, 4, 8, 16, 32].includes(s.size)) return false;
  if (!Array.isArray(s.tiles) || s.tiles.length !== s.size * s.size) return false;
  if (!s.resources || typeof s.resources !== 'object') return false;
  if (!s.unlocks || typeof s.unlocks !== 'object') return false;
  if (!s.stats || typeof s.stats !== 'object') return false;
  return s.tiles.every(
    (t) =>
      t &&
      typeof t === 'object' &&
      (t.ground === 'grassland' || t.ground === 'soil') &&
      typeof t.water === 'number',
  );
}

export function makeNewGame(initial: GameState, legacy = 0): GameState {
  const state = clone(initial);
  state.legacy = legacy;
  state.stats = state.stats ?? ({} as GameState['stats']);
  state.stats.rewrites = legacy;
  return state;
}

export function normalizeState(raw: GameState, initial: GameState): GameState {
  // Merge defaults for forward compatibility with older saves.
  const base = clone(initial);
  const state: GameState = {
    ...base,
    ...raw,
    resources: { ...(raw.resources ?? {}) },
    unlocks: { ...(raw.unlocks ?? {}) },
    stats: { ...base.stats, ...(raw.stats ?? {}) },
    legacy: raw.legacy ?? 0,
  };
  return state;
}

export function loadSave(initial: GameState): { state: GameState; code: string | null } | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<SaveData>;
    if (!isValidState(data.state)) return null;
    return {
      state: normalizeState(data.state, initial),
      code: typeof data.code === 'string' ? data.code : null,
    };
  } catch {
    return null;
  }
}

export function writeSave(state: GameState, code: string): boolean {
  try {
    const payload: SaveData = { state, code, shiftLogSeen: Date.now(), savedAt: Date.now() };
    localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Storage may be unavailable (private mode); the game still works in memory.
  }
}

export interface ShiftSummary {
  finalState: GameState;
  meta: RunOutput['meta'];
  events: RunEvent[];
  stdout: string;
  stderr: string;
}

const ITEM_LABELS: Record<string, string> = {
  hay: 'Hay',
  wood: 'Wood',
  carrot: 'Carrot',
  pumpkin: 'Pumpkin',
  power: 'Power',
  cactus: 'Cactus',
  gold: 'Gold',
  bone: 'Bone',
  weird_substance: 'Weird Substance',
};

/** Turns a run event into a short, human-friendly floating label. */
export function compactPopupText(ev: RunEvent): string {
  const resEntries = Object.entries(ev.res ?? {}).filter(([, v]) => typeof v === 'number' && v !== 0) as [
    string,
    number,
  ][];
  const resText = () =>
    resEntries
      .map(([k, v]) => `${v > 0 ? '+' : ''}${Math.round(v).toLocaleString('en-US')} ${ITEM_LABELS[k] ?? k}`)
      .join('  ');

  if (ev.kind === 'unlock') {
    const text = ev.text ?? 'Research unlocked';
    return text.replace('Unlocked ', '').replace('Field expanded', 'Field →').slice(0, 46);
  }
  if (ev.kind === 'hat') {
    const positive = resEntries.filter(([, v]) => v > 0);
    if (positive.length) return resText();
    const text = ev.text ?? '';
    if (text.includes('apple placed')) return 'Dino hat on';
    if (text.includes('not enough')) return 'Dino hat — no apples';
    return text.split('—')[0].trim();
  }
  if (ev.kind === 'harvest' && ev.snapshot) {
    const afterArrow = (ev.text ?? '').split('→')[1];
    return (afterArrow ? afterArrow.trim() : ev.text ?? 'Treasure!').slice(0, 46);
  }
  if (ev.kind === 'maze') return 'Hedge maze!';
  if (ev.kind === 'spawn') return ev.text ?? 'Drone deployed';
  if (ev.kind === 'grow') return ev.text ?? 'Crop changed';
  if (resEntries.length) return resText();
  return (ev.text ?? '').slice(0, 46);
}

export function eventTone(ev: RunEvent): 'gain' | 'tech' | 'magic' | 'warn' | 'info' {
  if (ev.kind === 'unlock') return 'tech';
  if (ev.kind === 'maze') return 'magic';
  if (ev.kind === 'spawn') return 'info';
  if (ev.kind === 'grow') return 'warn';
  if (ev.text && /rotted|no apples|not enough/i.test(ev.text)) return 'warn';
  if (ev.res && Object.values(ev.res).some((v) => (v ?? 0) > 0)) return 'gain';
  if (ev.kind === 'harvest' && ev.snapshot) return 'tech';
  return 'info';
}

export function summarizeShift(meta: RunOutput['meta'], stdout: string, stderr: string): string[] {
  const lines: string[] = [];
  const elapsed = Math.max(0, meta.time_end - meta.time_start);
  lines.push(
    `Shift finished · ${meta.actions.toLocaleString('en-US')} actions · ${meta.api_calls.toLocaleString(
      'en-US',
    )} API calls · ${elapsed.toFixed(1)}s simulated`,
  );
  if (meta.budget_hit) {
    lines.push('Shift guard triggered: your program hit the action/event budget before the 60s bell.');
  }
  if (stdout.trim()) {
    for (const line of stdout.replace(/\s+$/, '').split('\n')) lines.push(line);
  }
  if (stderr.trim()) {
    lines.push(`stderr: ${stderr.trim().split('\n')[0]}`);
  }
  return lines;
}
