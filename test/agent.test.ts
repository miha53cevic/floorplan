import { describe, expect, test } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeKinds } from '../src/cli/clear.ts';
import { send, takeOutbox } from '../src/cli/store.ts';
import { agentState, formatSeconds, onIt, workingFor } from '../src/shared/agent.ts';
import { tempRoot } from './helpers.ts';

const MIN = 60_000;
const now = Date.parse('2026-12-13T12:00:00Z');
const takenAgo = (ms: number) => ({ listening: false, state: { taken: new Date(now - ms).toISOString() } });

describe('agent state', () => {
  test('working for 15 minutes, then quiet; none only with nothing taken', () => {
    expect(agentState(null, now)).toBe('none');
    expect(agentState({ listening: false, state: { taken: null } }, now)).toBe('none');
    expect(agentState(takenAgo(14 * MIN), now)).toBe('working');
    expect(agentState(takenAgo(16 * MIN), now)).toBe('quiet');
    expect(agentState(takenAgo(5 * 60 * MIN), now)).toBe('quiet');
    expect(agentState({ ...takenAgo(16 * MIN), listening: true }, now)).toBe('listening');
    // a plan's line in the list carries taken itself
    expect(agentState({ listening: false, taken: new Date(now - 16 * MIN).toISOString() }, now)).toBe('quiet');
  });

  test('a quiet agent still has a send in hand, and its clock runs on', () => {
    expect(onIt('working')).toBe(true);
    expect(onIt('quiet')).toBe(true);
    expect(onIt('listening')).toBe(false);
    expect(onIt('none')).toBe(false);
    expect(workingFor(takenAgo(16 * MIN + 30_000), now)).toBe(990);
  });

  test('seconds read as seconds, minutes, then hours', () => {
    expect(formatSeconds(14)).toBe('14s');
    expect(formatSeconds(990)).toBe('16m 30s');
    expect(formatSeconds(3 * 3600 + 10 * 60 + 7)).toBe('3h 10m');
    expect(formatSeconds(3600 + 5 * 60)).toBe('1h 05m');
  });
});

describe('clearing a plan whose agent is on it', () => {
  /** sample, built and taken by a listen `ago` ms back */
  function builtTaken(ago: number): string {
    const root = tempRoot();
    send(root, 'sample', 'build', '');
    takeOutbox(root, 'sample');
    const file = join(root, '.floorplan', 'sample', 'state.json');
    const state = JSON.parse(readFileSync(file, 'utf8'));
    state.taken = new Date(Date.now() - ago).toISOString();
    writeFileSync(file, JSON.stringify(state));
    return root;
  }
  const warning = (root: string) => describeKinds({ root, plan: null }).find((kind) => kind.id === 'plans')?.warning;

  test('working: still building', () => {
    expect(warning(builtTaken(MIN))).toBe('An agent is still building sample: its reply will find no plan.');
  });

  test('quiet: no word for how long, and it may still be at it', () => {
    expect(warning(builtTaken(16 * MIN + 30_000))).toMatch(
      /^No word for 16m 3\ds from the agent building sample: if it's still at it, its reply will find no plan\.$/,
    );
  });
});
