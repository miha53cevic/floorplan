import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { join } from 'node:path';
import type { Decision } from '../src/shared/types.ts';
import {
  $,
  $$,
  click,
  fromSdk,
  must,
  openPage,
  startPlanner,
  state,
  stopPlanner,
  text,
  type,
  until,
  type Planner,
} from './fixtures/page.ts';

const STORAGE: Decision = {
  id: 'storage',
  title: 'Where do plans live?',
  kind: 'choice',
  options: [
    { value: 'local', label: '.floorplan/' },
    { value: 'docs', label: 'docs/plans/' },
  ],
};

let planner: Planner;
beforeAll(async () => {
  planner = await startPlanner();
  await openPage(planner, '?plan=sample');
});
afterAll(() => stopPlanner(planner));

describe('the planner page', () => {
  test('frames the plan at its revision, names it in the top bar and the tab', async () => {
    const frame = await until(() => $('[data-part=frame]'));
    expect(frame.getAttribute('src')).toBe('/plan/sample.html?rev=1');
    expect(frame.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(text('#plan-menu')).toContain('sample');
    expect(document.title).toBe('sample · floorplan');
    expect(must('[data-part=status]').dataset.agent).toBe('none');
  });

  test('the first plan shows as a skeleton until its SDK has painted, then the frame takes its place', async () => {
    // nothing behind it: the plan's shape stands in, not a loading line over an empty pane
    expect($('[data-part=plan-skeleton]')).not.toBeNull();
    expect($('[data-part=loading]')).toBeNull();
    expect(must('[data-part=frame]').className).toContain('opacity-0');
    // ready is not enough: the frame hasn't had init yet (theme, picks, marks, scroll)
    await fromSdk({ type: 'ready', decisions: [], answers: {} });
    expect($('[data-part=plan-skeleton]')).not.toBeNull();
    expect(must('[data-part=frame]').className).toContain('opacity-0');
    await fromSdk({ type: 'painted' });
    await until(() => !$('[data-part=plan-skeleton]'), 'the skeleton gone');
    expect(must('[data-part=frame]').className).not.toContain('opacity-0');
  });

  test('lists the plan’s decisions once its SDK is ready', async () => {
    await fromSdk({ type: 'ready', decisions: [STORAGE], answers: { storage: 'local' } });
    await click('#rail-tab-decisions');
    await until(() => $$('[data-part=decision]').length === 1, 'the decision');
    expect(text('[data-part=decision]')).toContain('Where do plans live?');
  });

  test('an answer picked in the plan shows in the rail and is saved', async () => {
    await fromSdk({ type: 'answers', answers: { storage: 'docs' }, changed: ['storage'] });
    await until(() => text('[data-part=decision]').includes('docs/plans/'), 'the answer');
    await until(() => state(planner).answers.storage === 'docs', 'the answer saved');
  });

  test('a pick opens the comment box; a comment is queued and can be removed', async () => {
    await fromSdk({ type: 'pick', target: { selector: '#goal > p', label: 'Goal › Make it faster.', quote: null } });
    expect(text('[data-part=composer]')).toContain('Goal › Make it faster.');
    await type('[name=pick-text]', 'By how much?');
    await click('[data-part=add-comment]');
    await until(() => $$('[data-part=queued-comment]').length === 1, 'the queued comment');
    expect(state(planner).queue.map((comment) => comment.text)).toEqual(['By how much?']);

    await click(must('[data-part=queued-comment] [data-part=remove-comment]'));
    await until(() => $$('[data-part=queued-comment]').length === 0, 'the comment removed');
    expect(state(planner).queue).toEqual([]);
    // the removed one drops away as a ghost: a copy, never counted as a draft
    const ghosts = must('[data-part=comment-ghosts]');
    expect(ghosts.getAttribute('aria-hidden')).toBe('true');
    expect(ghosts.querySelector('[data-part]')).toBeNull();
  });

  test('Send feedback sends the message and shows it in the conversation', async () => {
    await type('[name=message]', 'Looks close.');
    await click('[data-part=send]');
    await until(() => state(planner).outbox.length === 1, 'the send');
    expect(state(planner).outbox[0]).toMatchObject({ kind: 'feedback', message: 'Looks close.' });
    // after a send, the rail shows the chat
    await until(() => $$('[data-part=user-send]').length === 1, 'the conversation');
    expect((must('[name=message]') as HTMLTextAreaElement).value).toBe('');
  });

  test('the agent’s reply shows without a reload', async () => {
    // as the agent does: through the server, which tells the page at once (happy-dom owns fetch here)
    const cli = join(import.meta.dir, '..', 'src', 'cli', 'cli.ts');
    const env = { ...process.env, FLOORPLAN_HOME: planner.home };
    expect(Bun.spawnSync(['bun', cli, 'reply', 'sample', 'Added numbers.'], { cwd: planner.root, env }).exitCode).toBe(
      0,
    );
    await until(() => text('[data-part=agent-reply]').includes('Added numbers.'), 'the reply');
  });
});
