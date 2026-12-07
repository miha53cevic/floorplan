// The planner's page and the SDK, bundled. From source the server bundles them as it starts; the
// released binary carries them prebuilt (scripts/release.ts bundles them with these same functions
// and hands them over with `usePrebuilt`), since it has neither the sources nor Tailwind.
import { join } from 'node:path';
import { PlannerError } from './paths.ts';

export type Bundles = {
  /** The page's script (React and the planner), iife */
  pageScript: string;
  /** The page's stylesheet (Tailwind) */
  pageCss: string;
  /** The SDK injected into each plan, iife */
  sdk: string;
};

let prebuilt: Bundles | null = null;

/** Set once by the released binary's entry, before the CLI runs. */
export function usePrebuilt(bundles: Bundles): void {
  prebuilt = bundles;
}

/** Whether this is the released binary rather than a checkout's sources. */
export const isBinary = (): boolean => prebuilt !== null;

/** The SDK injected into each plan: plain script, no styles of its own beyond what it adds at run time. */
async function bundleSdk(): Promise<string> {
  const result = await Bun.build({
    entrypoints: [join(import.meta.dir, '..', 'page', 'sdk.ts')],
    target: 'browser',
    // inlined as classic <script>s: an ESM bundle's trailing `export { … }` is a syntax error there
    format: 'iife',
  });
  if (!result.success) throw new PlannerError(`could not bundle the SDK: ${result.logs.join('\n')}`);
  return await result.outputs[0]!.text();
}

/**
 * The planner's page, as lens bundles its viewer (render/web/bundle.ts): React and Tailwind, one
 * script and one stylesheet.
 */
async function bundlePage(): Promise<{ script: string; css: string }> {
  // only here: the plugin loads a native module as it's imported (and the binary has none)
  const { default: tailwind } = await import('bun-plugin-tailwind');
  const result = await Bun.build({
    entrypoints: [join(import.meta.dir, '..', 'page', 'main.tsx')],
    format: 'iife',
    target: 'browser',
    jsx: { runtime: 'automatic' },
    define: { 'process.env.NODE_ENV': '"production"' },
    minify: { whitespace: true, syntax: true },
    plugins: [tailwind],
    throw: true,
  });
  const output = (extension: string) => result.outputs.find((file) => file.path.endsWith(extension))?.text() ?? '';
  const [script, css] = await Promise.all([output('.js'), output('.css')]);
  return { script, css };
}

/** The prebuilt bundles when there are some, else bundled now from the sources. */
export async function bundles(): Promise<Bundles> {
  if (prebuilt) return prebuilt;
  const [page, sdk] = await Promise.all([bundlePage(), bundleSdk()]);
  return { pageScript: page.script, pageCss: page.css, sdk };
}
