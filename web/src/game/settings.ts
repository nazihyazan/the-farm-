/**
 * Player preferences — stored under their own localStorage key
 * (`rewritten-settings-v1`) so they never mix with the farm save or progress.
 */

export const SETTINGS_KEY = 'rewritten-settings-v1';

export type ReplaySpeed = 1 | 2 | 4 | 8;
export type EditorFontSize = 'small' | 'medium' | 'large';

export interface GameSettings {
  /** Replay speed applied when the app starts (and when the setting is changed). */
  defaultSpeed: ReplaySpeed;
  /** Disables animations and transitions across the interface. */
  reduceMotion: boolean;
  /** Code editor text size. */
  editorFont: EditorFontSize;
}

export const SPEED_OPTIONS: ReplaySpeed[] = [1, 2, 4, 8];

export const EDITOR_FONT_OPTIONS: Array<{ id: EditorFontSize; label: string; px: number }> = [
  { id: 'small', label: 'Small', px: 12 },
  { id: 'medium', label: 'Medium', px: 13 },
  { id: 'large', label: 'Large', px: 15 },
];

export const EDITOR_FONT_PX: Record<EditorFontSize, number> = {
  small: 12,
  medium: 13,
  large: 15,
};

export const DEFAULT_SETTINGS: GameSettings = {
  defaultSpeed: 4,
  reduceMotion: false,
  editorFont: 'medium',
};

function isSpeed(value: unknown): value is ReplaySpeed {
  return value === 1 || value === 2 || value === 4 || value === 8;
}

function isEditorFont(value: unknown): value is EditorFontSize {
  return value === 'small' || value === 'medium' || value === 'large';
}

/** Loads settings, falling back to defaults for missing or invalid fields. */
export function loadSettings(): GameSettings {
  try {
    if (typeof localStorage === 'undefined') return { ...DEFAULT_SETTINGS };
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const data = JSON.parse(raw) as Partial<GameSettings> | null;
    return {
      defaultSpeed: isSpeed(data?.defaultSpeed) ? data.defaultSpeed : DEFAULT_SETTINGS.defaultSpeed,
      reduceMotion: typeof data?.reduceMotion === 'boolean' ? data.reduceMotion : DEFAULT_SETTINGS.reduceMotion,
      editorFont: isEditorFont(data?.editorFont) ? data.editorFont : DEFAULT_SETTINGS.editorFont,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be unavailable (private mode); settings still apply for this session.
  }
}

/** Applies settings to the document root (CSS variables + reduced-motion flag). */
export function applySettings(settings: GameSettings): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.dataset.reduceMotion = settings.reduceMotion ? 'true' : 'false';
  root.style.setProperty('--editor-font-size', `${EDITOR_FONT_PX[settings.editorFont]}px`);
}

// ---------------------------------------------------------------------------
// Save export / import (all local progress in one JSON backup)
// ---------------------------------------------------------------------------

const EXPORT_KEYS = [
  'rewritten-farm-save-v1',
  'rewritten-academy-progress-v1',
  'rewritten-trials-progress-v1',
  SETTINGS_KEY,
  'rewritten-sound-v1',
  'rewritten-intro-seen-v1',
  'rewritten-season-v1',
  'rewritten-trophies-seen-v1',
] as const;

const EXPORT_MARK = 'farmer-rewritten-backup';

export interface SaveBackup {
  app: typeof EXPORT_MARK;
  version: 1;
  exportedAt: string;
  data: Record<string, string>;
}

/** Collects every app localStorage entry into a pretty-printed JSON backup. */
export function buildSaveBackup(): string {
  const data: Record<string, string> = {};
  try {
    if (typeof localStorage !== 'undefined') {
      for (const key of EXPORT_KEYS) {
        const value = localStorage.getItem(key);
        if (value != null) data[key] = value;
      }
    }
  } catch {
    // Storage unavailable: export an empty backup rather than throwing.
  }
  const backup: SaveBackup = {
    app: EXPORT_MARK,
    version: 1,
    exportedAt: new Date().toISOString(),
    data,
  };
  return JSON.stringify(backup, null, 2);
}

/** Parses and validates a backup file without touching storage. */
export function parseSaveBackup(raw: string): { ok: true; backup: SaveBackup } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'That file is not valid JSON.' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'That file does not look like a farm backup.' };
  }
  const candidate = parsed as Partial<SaveBackup>;
  if (candidate.app !== EXPORT_MARK || candidate.version !== 1) {
    return { ok: false, error: 'That file is not a The Farmer Was Rewritten backup.' };
  }
  if (!candidate.data || typeof candidate.data !== 'object') {
    return { ok: false, error: 'The backup has no saved data.' };
  }
  const data: Record<string, string> = {};
  for (const key of EXPORT_KEYS) {
    const value = (candidate.data as Record<string, unknown>)[key];
    if (typeof value === 'string') data[key] = value;
  }
  if (Object.keys(data).length === 0) {
    return { ok: false, error: 'The backup contains no recognized save data.' };
  }
  return {
    ok: true,
    backup: {
      app: EXPORT_MARK,
      version: 1,
      exportedAt: typeof candidate.exportedAt === 'string' ? candidate.exportedAt : '',
      data,
    },
  };
}

/**
 * Writes a validated backup into localStorage. Returns the number of keys
 * restored. The caller is responsible for reloading the app afterwards.
 */
export function restoreSaveBackup(backup: SaveBackup): number {
  let restored = 0;
  for (const [key, value] of Object.entries(backup.data)) {
    if (!(EXPORT_KEYS as readonly string[]).includes(key)) continue;
    try {
      localStorage.setItem(key, value);
      restored++;
    } catch {
      // Skip keys that cannot be written.
    }
  }
  return restored;
}
