// The stylesheet plans may link, `planner.css`: lens's tokens and plain element styles. The SDK
// paints the reader's theme on the plan's <html> as lens's page does (data-appearance and the theme's
// colors); a plan shown before that, or outside the planner, follows the system: lens's light block
// is repeated under `prefers-color-scheme` with github-light's colors as its inputs.
import base from '../page/plan-base.css' with { type: 'text' };
import tokens from '../ui/styles/tokens.css' with { type: 'text' };
import { PlannerError } from './paths.ts';

const LIGHT_BLOCK = ":root[data-appearance='light'] {";
const LIGHT_INPUTS = '  --code-bg: #ffffff;\n  --code-fg: #24292e;\n  --theme-accent: #6f42c1;\n';

export function systemTokens(css: string): string {
  const at = css.indexOf(LIGHT_BLOCK);
  const end = css.indexOf('}', at);
  // tokens.css is copied from lens; a changed shape must fail loudly, not ship a page without light colors
  if (at < 0 || end < 0) throw new PlannerError('tokens.css has no light block to adapt');
  const body = css.slice(at + LIGHT_BLOCK.length, end);
  // the SDK paints the reader's theme (data-appearance and the inputs); until it has, or in a plan
  // opened on its own, the system decides
  return `${css}\n@media (prefers-color-scheme: light) {\n  :root:not([data-appearance]) {\n${LIGHT_INPUTS}${body}}\n}\n`;
}

const tokensCss = systemTokens(tokens);

/** What a plan may link as `planner.css`: the tokens and plain element styles. */
export const plannerCss = `${tokensCss}\n${base}`;
