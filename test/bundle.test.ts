import { afterEach, expect, test } from 'bun:test';
import { join } from 'node:path';
import { isBinary, usePrebuilt } from '../src/cli/bundle.ts';
import { startServer, type PlannerServer } from '../src/cli/server.ts';
import { tempRoot } from './helpers.ts';

process.env.LENS_PLAN_HOME = join(tempRoot(), '.home');

let server: PlannerServer | null = null;
afterEach(() => server?.stop());

test('the binary serves its prebuilt page and SDK, not bundles from the sources', async () => {
  expect(isBinary()).toBe(false);
  usePrebuilt({ pageScript: 'window.PREBUILT_PAGE = 1;', pageCss: '.prebuilt-css{}', sdk: 'window.PREBUILT_SDK = 1;' });
  expect(isBinary()).toBe(true);
  server = await startServer(tempRoot());
  const page = await (await fetch(server.url)).text();
  expect(page).toContain('window.PREBUILT_PAGE = 1;');
  expect(page).toContain('.prebuilt-css{}');
  const plan = await (await fetch(`${server.url}/plan/sample.html`)).text();
  expect(plan).toContain('window.PREBUILT_SDK = 1;');
});
