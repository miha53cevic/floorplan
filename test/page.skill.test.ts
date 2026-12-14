// The Agent skills card in ⋯ → Integrations…, against a real server run from this checkout on a temp agent home.
// From a checkout the card never installs: it points at `bun run install-local`, and ⋯ isn't marked.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tempRoot } from './helpers.ts';
import { $, click, must, openPage, startPlanner, stopPlanner, until, type Planner } from './fixtures/page.ts';

const agentHome = join(tempRoot(), '.agent-home');
// the server's process inherits it
process.env.FLOORPLAN_AGENT_HOME = agentHome;

let planner: Planner;

beforeAll(async () => {
  planner = await startPlanner();
  await openPage(planner, '?plan=sample');
});
afterAll(() => stopPlanner(planner));

describe('agent skills card', () => {
  test('missing, from a checkout: the card says so and shows install-local; no button, no mark on ⋯', async () => {
    await click('#integrations');
    await until(() => $('[data-part=skill]'), 'the card');
    const card = must('[data-part=skill]');
    expect(card.dataset.state).toBe('missing');
    expect(must('[data-part=skill-state]').textContent).toBe('Not installed');
    expect(card.textContent).toContain('~/.claude/skills · ~/.agents/skills');
    expect(card.textContent).toContain('bun run install-local');
    expect($('[data-part=skill-install]')).toBeNull();
    expect($('#skill-dot')).toBeNull();
    await click('[data-part=integrations-done]');
  });

  test("a checkout's link: Linked from a checkout, nothing to do", async () => {
    const checkout = join(tempRoot(), 'checkout');
    mkdirSync(checkout);
    mkdirSync(join(agentHome, '.claude', 'skills'), { recursive: true });
    symlinkSync(checkout, join(agentHome, '.claude', 'skills', 'floorplan'));
    await click('#integrations');
    await until(() => $('[data-part=skill][data-state=linked]'), 'the linked state');
    expect(must('[data-part=skill]').textContent).toContain('Linked from a checkout.');
    expect(must('[data-part=skill]').textContent).not.toContain('bun run install-local');
    expect($('[data-part=skill-install]')).toBeNull();
    await click('[data-part=integrations-done]');
  });
});
