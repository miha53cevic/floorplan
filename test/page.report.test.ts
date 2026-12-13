import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { $, click, must, openPage, startPlanner, stopPlanner, type, until, type Planner } from './fixtures/page.ts';

let planner: Planner;
const opened: string[] = [];

beforeAll(async () => {
  planner = await startPlanner();
  mkdirSync(join(planner.root, '.floorplan'), { recursive: true });
  appendFileSync(join(planner.root, '.floorplan', 'server.log'), 'a line of the log\n');
  await openPage(planner, '?plan=sample');
  window.open = ((url?: string | URL) => {
    opened.push(String(url));
    return null;
  }) as typeof window.open;
});
afterAll(() => stopPlanner(planner));

describe('report an issue', () => {
  test('the ⋯ menu opens it; Open on GitHub waits for words, then opens a filled-in issue', async () => {
    await click('#report-issue');
    await until(() => $('[data-part=report] [name=report-text]'), 'the dialog');
    // no error yet: no row for it
    expect($('#report-error')).toBeNull();
    expect(must('[data-part=report-open]').hasAttribute('disabled')).toBe(true);
    await until(() => !must('#report-log').hasAttribute('disabled'), 'the server log known');
    await type('[name=report-text]', 'The send hung');
    await click('#report-log');
    const preview = must('[data-part=report-preview]').textContent ?? '';
    expect(preview).toContain('The send hung');
    expect(preview).toContain('### Environment');
    expect(preview).toContain('a line of the log');
    await click('[data-part=report-open]');
    await until(() => opened.length > 0, 'the issue opened');
    const url = new URL(opened[0]!);
    expect(url.hostname).toBe('github.com');
    expect(url.searchParams.get('title')).toBe('The send hung');
    expect(url.searchParams.get('body')).toContain('a line of the log');
  });
});
