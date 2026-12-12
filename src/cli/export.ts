// A plan as one file to send: `floorplan export` and ⋯ → Export plan. planner.css and what the plan loads from
// a `<name>.assets/` folder go inline (stylesheets as <style>, scripts as inline <script>, the rest as data:
// URLs), the reader's answers are checked in its decisions, and a plan on planner.css wears the reader's theme.
// CDN links stay links: the server never fetches the web. The SDK isn't in it: it's a document, not a planner.
// Read fresh on every call.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative } from 'node:path';
import type { Answer } from '../shared/types.ts';
import { themeAttrs, themeNamed } from '../shared/theme.ts';
import { inside, planFile, plansDir, TYPES } from './paths.ts';
import { readSettings } from './settings.ts';
import { readState, requirePlan } from './store.ts';
import { plannerCss } from './theme.ts';

export const inlineScript = (code: string): string => code.replace(/<\/script/gi, '<\\/script');
export const inlineStyle = (css: string): string => css.replace(/<\/style/gi, '<\\/style');
const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A reference from the plan: a file in a `<name>.assets/` folder, as the server would serve it; null otherwise */
function assetFile(dir: string, ref: string | null): string | null {
  if (!ref || /^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith('//') || ref.startsWith('/')) return null;
  const path = decodeURIComponent(ref.split(/[?#]/)[0]!.replace(/^\.\//, ''));
  const [top = '', ...under] = path.split('/');
  if (!top.endsWith('.assets') || !under.length) return null;
  const file = inside(join(dir, top), under.join('/'));
  return file && existsSync(file) && statSync(file).isFile() ? file : null;
}

const typeOf = (file: string): string => TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';
const dataUrl = (file: string): string =>
  `data:${typeOf(file).split(';')[0]};base64,${readFileSync(file).toString('base64')}`;

/** A stylesheet's own url()s into its assets folder, as data: URLs; the rest left as written */
function inlineUrls(css: string, cssFile: string, dir: string): string {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (whole, _quote: string, ref: string) => {
    if (/^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith('#')) return whole;
    const file = assetFile(dir, relative(dir, join(dirname(cssFile), ref.split(/[?#]/)[0]!)));
    return file ? `url("${dataUrl(file)}")` : whole;
  });
}

const asList = (answer: Answer): string[] => (Array.isArray(answer) ? answer : [String(answer)]);

/** The plan as one self-contained HTML file. Throws for a plan that doesn't exist. */
export function exportPlan(root: string, name: string): string {
  requirePlan(root, name);
  const dir = plansDir(root);
  const html = readFileSync(planFile(root, name), 'utf8');
  const { answers } = readState(root, name);
  const onPlannerCss = /<link\b[^>]*href=["']?(\.\/)?planner\.css["'\s>]/i.test(html);
  const theme = themeAttrs(themeNamed(readSettings().theme));
  let decision: string | null = null;

  const rewriter = new HTMLRewriter()
    .on('html', {
      element(element) {
        if (!onPlannerCss) return;
        // as the SDK's paintTheme does in the planner: it wins over planner.css's system light/dark
        const own = element.getAttribute('style');
        const vars = theme.properties.flatMap(([prop, value]) => (value ? [`${prop}:${value}`] : [])).join(';');
        element.setAttribute('style', own ? `${vars};${own}` : vars);
        element.setAttribute('data-appearance', theme.appearance);
      },
    })
    .on('link', {
      element(element) {
        const rel = (element.getAttribute('rel') ?? '').toLowerCase().split(/\s+/);
        const href = element.getAttribute('href');
        if (rel.includes('stylesheet') && href?.replace(/^\.\//, '') === 'planner.css') {
          element.replace(`<style>${inlineStyle(plannerCss)}</style>`, { html: true });
          return;
        }
        const file = assetFile(dir, href);
        if (!file) return;
        if (rel.includes('stylesheet')) {
          const css = inlineUrls(readFileSync(file, 'utf8'), file, dir);
          const media = element.getAttribute('media');
          element.replace(`<style${media ? ` media="${escapeHtml(media)}"` : ''}>${inlineStyle(css)}</style>`, {
            html: true,
          });
        } else element.setAttribute('href', dataUrl(file));
      },
    })
    .on('script[src]', {
      element(element) {
        const file = assetFile(dir, element.getAttribute('src'));
        if (!file) return;
        element.removeAttribute('src');
        element.setInnerContent(inlineScript(readFileSync(file, 'utf8')), { html: true });
      },
    })
    .on('img, video, audio, source, track, input[type=image], a[href], image, use', {
      element(element) {
        for (const attr of ['src', 'poster', 'href', 'xlink:href']) {
          const file = assetFile(dir, element.getAttribute(attr));
          if (file) element.setAttribute(attr, dataUrl(file));
        }
      },
    })
    .on('fieldset[data-decision]', {
      element(element) {
        decision = element.getAttribute('data-decision');
        element.onEndTag(() => {
          decision = null;
        });
      },
    })
    .on('fieldset[data-decision] input', {
      element(element) {
        const answer = decision === null ? undefined : answers[decision];
        if (answer === undefined) return;
        const type = (element.getAttribute('type') ?? 'text').toLowerCase();
        if (type === 'radio' || type === 'checkbox') {
          if (asList(answer).includes(element.getAttribute('value') ?? 'on')) element.setAttribute('checked', '');
          else element.removeAttribute('checked');
        } else if (typeof answer === 'string') element.setAttribute('value', answer);
      },
    })
    .on('fieldset[data-decision] textarea', {
      element(element) {
        const answer = decision === null ? undefined : answers[decision];
        if (typeof answer === 'string') element.setInnerContent(escapeHtml(answer), { html: true });
      },
    });
  return rewriter.transform(html);
}
