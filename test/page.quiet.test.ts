import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { $, key, must, openPage, startPlanner, stopPlanner, text, until, type Planner } from './fixtures/page.ts';

let planner: Planner;
const agent = () => $('[data-part=dock]')?.dataset.agent;

beforeAll(async () => {
  planner = await startPlanner();
  // sample built, and its build taken by a listen 16 minutes ago with no word since
  const sent = await fetch(`${planner.url}/api/plans/sample/send`, {
    method: 'POST',
    headers: { 'x-planner': '1', 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'build', message: '' }),
  });
  expect(sent.status).toBe(200);
  expect((await fetch(`${planner.url}/api/plans/sample/listen`)).status).toBe(200);
  const file = join(planner.root, '.floorplan', 'sample', 'state.json');
  const state = JSON.parse(readFileSync(file, 'utf8'));
  state.taken = new Date(Date.now() - (16 * 60 + 30) * 1000).toISOString();
  writeFileSync(file, JSON.stringify(state));
  await openPage(planner, '?plan=sample');
});
afterAll(() => stopPlanner(planner));

describe('an agent quiet past 15 minutes', () => {
  test('a built plan keeps the tab: no word from the agent, the clock still running', async () => {
    await until(() => agent() === 'quiet', 'the quiet state');
    expect(text('[data-part=status]')).toMatch(/^No word from the agent · 16m 3\ds$/);
    expect(must('[data-part=status] .agent-mark').dataset.agent).toBe('quiet');
  });

  test('the chat says it may still be building, and that a reply will show', async () => {
    if (!$('[data-part=agent]')) await key('body', '1');
    const row = await until(() => $('[data-part=agent]'), 'the chat');
    expect(row.dataset.state).toBe('quiet');
    expect(row.textContent).toMatch(/agent· building · no word for 16m 3\ds/);
    expect(row.textContent).toContain('Still building, or the agent stopped. If it replies, the reply shows up here.');
  });
});
