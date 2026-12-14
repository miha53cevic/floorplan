// The /floorplan skill in the agents' skills folders (cli/skill.ts), and its routes, on a temp home.
import { afterAll, describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startServer } from '../src/cli/server.ts';
import { installSkill, SKILL_TEXT, skillsDirs, skillState, skillStatus } from '../src/cli/skill.ts';
import type { Integrations } from '../src/shared/types.ts';
import { tempRoot } from './helpers.ts';

const agentHome = join(tempRoot(), '.agent-home');
process.env.FLOORPLAN_AGENT_HOME = agentHome;
process.env.FLOORPLAN_HOME = join(tempRoot(), '.home');

const fresh = () => skillsDirs(join(tempRoot(), 'home'));
const write = (dir: string, text: string) => {
  mkdirSync(join(dir, 'floorplan'), { recursive: true });
  writeFileSync(join(dir, 'floorplan', 'SKILL.md'), text);
};
const read = (dir: string) => readFileSync(join(dir, 'floorplan', 'SKILL.md'), 'utf8');

describe('skillState', () => {
  test('missing from both, then installed in both', () => {
    const dirs = fresh();
    expect(skillState('one', dirs)).toBe('missing');
    expect(installSkill('one', dirs)).toBe('written');
    expect(skillState('one', dirs)).toBe('installed');
    expect(dirs.map(read)).toEqual(['one', 'one']);
  });

  test('in only one folder, or older in one, is out of date', () => {
    const dirs = fresh();
    write(dirs[0]!, 'one');
    expect(skillState('one', dirs)).toBe('stale');
    write(dirs[1]!, 'old');
    expect(skillState('one', dirs)).toBe('stale');
  });

  test("a link in either folder is a checkout's", () => {
    const dirs = fresh();
    const checkout = join(tempRoot(), 'checkout');
    mkdirSync(checkout);
    mkdirSync(dirs[1]!, { recursive: true });
    symlinkSync(checkout, join(dirs[1]!, 'floorplan'));
    expect(skillState('one', dirs)).toBe('linked');
  });
});

describe('installSkill', () => {
  test('writes what differs, then finds it current', () => {
    const dirs = fresh();
    write(dirs[0]!, 'old');
    expect(installSkill('two', dirs)).toBe('written');
    expect(dirs.map(read)).toEqual(['two', 'two']);
    expect(installSkill('two', dirs)).toBe('unchanged');
  });

  test("a link in one folder leaves both alone, and the checkout's file as it was", () => {
    const dirs = fresh();
    const checkout = join(tempRoot(), 'checkout');
    mkdirSync(checkout);
    writeFileSync(join(checkout, 'SKILL.md'), 'mine');
    mkdirSync(dirs[0]!, { recursive: true });
    symlinkSync(checkout, join(dirs[0]!, 'floorplan'));
    expect(installSkill('theirs', dirs)).toBe('linked');
    expect(readFileSync(join(checkout, 'SKILL.md'), 'utf8')).toBe('mine');
    expect(existsSync(join(dirs[1]!, 'floorplan'))).toBe(false);
  });

  test('skillStatus shows the folders as ~ paths', () => {
    expect(skillStatus(true, agentHome)).toEqual({
      state: 'missing',
      where: ['~/.claude/skills', '~/.agents/skills'],
      fromCheckout: true,
    });
  });
});

describe('routes', () => {
  const root = tempRoot();
  const serverPromise = startServer(root, { watchSources: false, latestVersion: null });
  afterAll(async () => (await serverPromise).stop());

  test('integrations carry the skill; from a checkout, POST /api/skill refuses and writes nothing', async () => {
    const { url } = await serverPromise;
    const { skill } = (await (await fetch(`${url}/api/integrations`)).json()) as Integrations;
    expect(skill).toEqual({ state: 'missing', where: ['~/.claude/skills', '~/.agents/skills'], fromCheckout: true });
    const refused = await fetch(`${url}/api/skill`, { method: 'POST', headers: { 'x-planner': '1' } });
    expect(refused.status).toBe(400);
    expect(existsSync(join(agentHome, '.claude'))).toBe(false);
  });

  test('POST /api/skill without x-planner is refused', async () => {
    const { url } = await serverPromise;
    expect((await fetch(`${url}/api/skill`, { method: 'POST' })).status).toBe(403);
  });

  test('the built-in text is the skill in the checkout', () => {
    expect(SKILL_TEXT).toBe(readFileSync(join(import.meta.dir, '..', 'skills', 'floorplan', 'SKILL.md'), 'utf8'));
  });
});
