// The planner's themes: lens's suggested four (themes.json, written by scripts/themes.ts from lens's
// own code). The page paints the pick on itself, and the SDK on plans that use planner.css.
// Pure: the page and the SDK bundle this file.
import themes from './themes.json' with { type: 'json' };
import { chromeColorProperties, type ChromeColors } from './themeColors.ts';

export interface ThemeSwatch {
  name: string;
  bg: string;
  fg: string;
  accent: string;
  /** The chrome's colors from the theme's workbench ones; null: lens's own mixes */
  chrome: ChromeColors | null;
}

export const THEMES = themes as ThemeSwatch[];
/** lens's own default (its config.ts) */
export const DEFAULT_THEME = 'andromeda-italic';

export const isThemeName = (name: string): boolean => THEMES.some((theme) => theme.name === name);

/** The theme a name paints; an unknown one paints the default. */
export const themeNamed = (name: string): ThemeSwatch =>
  THEMES.find((theme) => theme.name === name) ?? THEMES.find((theme) => theme.name === DEFAULT_THEME)!;

/** Copied from lens's cli-app/theme.ts: whether a theme's background is light. */
export function isLightColor(color: string): boolean {
  // longest-first: themes report #rgb, #rgba, #rrggbb, or #rrggbbaa
  const hexMatch = /^#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})$/i.exec((color || '').trim());
  if (!hexMatch) return false;
  let hex = hexMatch[1]!;
  if (hex.length <= 4) hex = [...hex].map((digit) => digit + digit).join('');
  const [red, green, blue] = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16)) as [
    number,
    number,
    number,
  ];
  return 0.299 * red + 0.587 * green + 0.114 * blue > 140;
}

/** Paints a theme on an element (the page's <html>): the tokens' inputs, as lens's viewer sets them. */
export function applyTheme(root: HTMLElement, theme: ThemeSwatch): void {
  root.style.setProperty('--code-fg', theme.fg);
  root.style.setProperty('--code-bg', theme.bg);
  root.style.setProperty('--theme-accent', theme.accent);
  root.dataset.appearance = isLightColor(theme.bg) ? 'light' : 'dark';
  for (const [name, color] of chromeColorProperties(theme.chrome)) {
    if (color) root.style.setProperty(name, color);
    else root.style.removeProperty(name);
  }
}
