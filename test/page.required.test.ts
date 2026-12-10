import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import type { Decision } from '../src/shared/types.ts';
import {
  $,
  click,
  fromSdk,
  must,
  openPage,
  startPlanner,
  state,
  stopPlanner,
  text,
  until,
  type Planner,
} from './fixtures/page.ts';

const STORAGE: Decision = {
  id: 'storage',
  title: 'Where do plans live?',
  kind: 'choice',
  required: true,
  options: [
    { value: 'local', label: '.floorplan/' },
    { value: 'docs', label: 'docs/plans/' },
  ],
};

let planner: Planner;
beforeAll(async () => {
  planner = await startPlanner();
  await openPage(planner, '?plan=sample');
  await until(() => $('[data-part=frame]'), 'the frame');
  await fromSdk({ type: 'ready', decisions: [STORAGE], answers: { storage: 'local' } });
});
afterAll(() => stopPlanner(planner));

describe('a required decision', () => {
  test('is tagged in the Decisions drawer, with how many are left', async () => {
    await click('#drawer-decisions');
    await until(() => $('[data-decision-id=storage] [data-part=required]'), 'the tag');
    expect(text('[data-part=required-left]')).toBe('· 1 required left');
    // the server keeps it
    await until(() => state(planner).decisions[0]?.required === true, 'the decision saved');
  });

  test('holds Build it: the dialog lists it, and Answer goes to it', async () => {
    // the drawer closed: Answer opens it on the decision
    await click('#drawer-decisions');
    await click('[data-part=build]');
    await until(() => $('[data-part=confirm-required]'), 'the list');
    expect(text('[data-part=confirm-required]')).toContain('Where do plans live?');
    expect(must('[data-part=confirm-ok]').hasAttribute('disabled')).toBe(true);
    // it isn't also among the ones built on the recommendation
    expect($('[data-part=confirm-open]')).toBeNull();
    await click('[data-part=confirm-answer]');
    await until(() => !$('[data-part=confirm][data-kind]'), 'the confirm closed');
    await until(() => $('[data-decision-id=storage]'), 'the Decisions drawer');
    expect(state(planner).outbox).toEqual([]);
  });

  test('answered, Build it goes', async () => {
    await click(must('[data-decision-id=storage] [data-value=docs]'));
    await until(() => state(planner).answers.storage === 'docs', 'the answer saved');
    expect($('[data-part=required-left]')).toBeNull();
    await click('[data-part=build]');
    await until(() => $('[data-part=confirm][data-kind=build]'), 'the confirm');
    expect($('[data-part=confirm-required]')).toBeNull();
    await click('[data-part=confirm-ok]');
    await until(() => state(planner).outbox.length === 1, 'the build');
    expect(state(planner).outbox[0]!.kind).toBe('build');
  });
});
