/**
 * Cosmetic farm seasons — ported from the Electron edition's four seasonal
 * palettes (spring, summer, autumn, winter).
 *
 * Seasons are purely visual: rules, yields and saves never change. Summer is
 * the default identity palette, matching the original low-poly look. Pick a
 * season with the compact chip in the farm header, or force one for a
 * screenshot with `?season=spring|summer|autumn|winter`. The choice persists
 * under its own key (`rewritten-season-v1`) so it never mixes with the farm
 * save, Academy, Trials or settings.
 */

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export const SEASONS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];

export const DEFAULT_SEASON: Season = 'summer';

export const SEASON_KEY = 'rewritten-season-v1';

export interface SeasonInfo {
  id: Season;
  label: string;
  blurb: string;
}

export const SEASON_INFO: Record<Season, SeasonInfo> = {
  spring: { id: 'spring', label: 'Spring', blurb: 'Bright fresh grass and blossom petals on the breeze.' },
  summer: { id: 'summer', label: 'Summer', blurb: 'Vivid green fields and sunlit orange soil.' },
  autumn: { id: 'autumn', label: 'Autumn', blurb: 'Golden-olive grass with drifting amber leaves.' },
  winter: { id: 'winter', label: 'Winter', blurb: 'Frosted snow tiles with gentle falling flakes.' },
};

export function isSeason(value: unknown): value is Season {
  return typeof value === 'string' && (SEASONS as readonly string[]).includes(value);
}

/** Reads `?season=` from a query string, if present and valid. */
export function seasonFromQuery(search: string): Season | null {
  try {
    const value = new URLSearchParams(search).get('season');
    return isSeason(value) ? value : null;
  } catch {
    return null;
  }
}

/** URL parameter wins, then the stored preference, then summer. */
export function loadSeason(): Season {
  if (typeof window !== 'undefined') {
    const fromUrl = seasonFromQuery(window.location.search);
    if (fromUrl) return fromUrl;
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem(SEASON_KEY);
      if (isSeason(stored)) return stored;
    }
  } catch {
    // Storage can be unavailable (private mode); default to summer.
  }
  return DEFAULT_SEASON;
}

export function saveSeason(season: Season): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(SEASON_KEY, season);
  } catch {
    // Storage can be unavailable; the choice still applies for this session.
  }
}

export function nextSeason(season: Season): Season {
  const index = SEASONS.indexOf(season);
  return SEASONS[(index + 1) % SEASONS.length];
}
