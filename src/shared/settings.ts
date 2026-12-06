// The page's settings, per machine (~/.lens-plan/settings.json): the theme, and the rail's state
// and width. Pure: the page bundles this file for the limits and defaults.
import { DEFAULT_THEME, isThemeName } from './theme.ts';

export type Settings = {
  theme: string;
  railOpen: boolean;
  railWidth: number;
};

// lens's Ask rail's limits
export const RAIL_WIDTH = { min: 280, max: 720 };

export const DEFAULT_SETTINGS: Settings = {
  theme: DEFAULT_THEME,
  railOpen: true,
  railWidth: 340,
};

const within = (value: unknown, { min, max }: { min: number; max: number }): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) ? Math.round(Math.min(max, Math.max(min, value))) : undefined;

/**
 * The fields of `input` that are valid settings, an out-of-range width clamped. Anything else is
 * dropped (a theme lens doesn't have, a field from an older planner), so a hand-edited file or a bad
 * request never breaks the page.
 */
export function parseSettings(input: unknown): Partial<Settings> {
  const raw = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const out: Partial<Settings> = {};
  if (typeof raw.theme === 'string' && isThemeName(raw.theme)) out.theme = raw.theme;
  if (typeof raw.railOpen === 'boolean') out.railOpen = raw.railOpen;
  const railWidth = within(raw.railWidth, RAIL_WIDTH);
  if (railWidth !== undefined) out.railWidth = railWidth;
  return out;
}
