import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { $, click, fromSdk, must, openPage, startPlanner, stopPlanner, until, type Planner } from './fixtures/page.ts';

let planner: Planner;

/** A plan beside sample, built: the only kind a clear takes */
async function builtPlan(name: string): Promise<void> {
  writeFileSync(join(planner.root, '.floorplan', `${name}.html`), `<html><body><main>${name}</main></body></html>`);
  const sent = await fetch(`${planner.url}/api/plans/${name}/send`, {
    method: 'POST',
    headers: { 'x-planner': '1', 'content-type': 'application/json' },
    body: JSON.stringify({ kind: 'build', message: '' }),
  });
  expect(sent.status).toBe(200);
}

const planFile = (name: string): string => join(planner.root, '.floorplan', `${name}.html`);

beforeAll(async () => {
  planner = await startPlanner();
  await builtPlan('old');
  await openPage(planner, '?plan=sample');
});
afterAll(() => stopPlanner(planner));

describe('clear saved data', () => {
  test('the ⋯ menu opens it; Clear waits for a tick, then lists and clears what goes', async () => {
    await click('#clear-data');
    await until(() => $('[data-part=clear] [data-kind=plans]'), 'the dialog');
    expect(must('[data-part=clear-confirm]').hasAttribute('disabled')).toBe(true);
    // the open plan isn't "this plan": a clear here is of every closed one
    expect($('#clear-scope-plans')).toBeNull();
    await click('#clear-plans');
    expect(must('[data-part=clear-gone]').textContent).toContain('.floorplan/old.html');
    expect(must('[data-part=clear-gone]').textContent).not.toContain('sample');
    await click('[data-part=clear-confirm]');
    await until(() => !existsSync(planFile('old')), 'the plan cleared');
    await until(() => !$('[data-part=clear] form'), 'the dialog closed');
    await until(() => !$('#plan-old'), 'the plan menu without it');
    expect(existsSync(planFile('sample'))).toBe(true);
  });

  test('clearing the plan on screen moves the tab to the newest one left', async () => {
    await builtPlan('gone');
    await until(() => $('#plan-gone'), 'the other plan');
    await click('#plan-gone');
    await until(() => $('[data-part=frame]')?.getAttribute('src')?.startsWith('/plan/gone.html'), 'the plan shown');
    await fromSdk({ type: 'ready', decisions: [], answers: {} });
    await click('#clear-data');
    // this plan is closed: offered as "this", picked first
    await until(() => $('#clear-scope-plans'), 'the scope');
    await click('#clear-plans');
    expect(must('[data-part=clear-gone]').textContent).toContain('.floorplan/gone.html');
    await click('[data-part=clear-confirm]');
    await until(() => !existsSync(planFile('gone')), 'the plan cleared');
    await until(() => location.search === '?plan=sample', 'the tab on sample');
  });
});
