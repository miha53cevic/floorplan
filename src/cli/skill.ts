// The /floorplan skill on this machine: the same SKILL.md in each agent skills folder, Claude Code's
// (~/.claude/skills) and the shared one other agents read (~/.agents/skills), as lens puts its own.
// install.sh (through `floorplan setup`), `floorplan update` and ⋯ → Integrations… write it; only
// `floorplan uninstall` removes it. A `floorplan` folder that's a link is a checkout's (`bun run
// install-local`): it's never written, and the card offers nothing for it. Read fresh on every ask.
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import type { SkillStatus } from '../shared/types.ts';
import builtIn from '../../skills/floorplan/SKILL.md' with { type: 'text' };

/** The skill as this floorplan has it, built into the binary */
export const SKILL_TEXT: string = builtIn;

/** The home the agents' folders are in; tests point it at a temp folder */
const agentHome = (): string => process.env.FLOORPLAN_AGENT_HOME || homedir();

/** Each agent skills folder the skill goes in, in order */
export const skillsDirs = (home = agentHome()): string[] => [
  join(home, '.claude', 'skills'),
  join(home, '.agents', 'skills'),
];

const isLink = (path: string): boolean => {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
};

/** Where the skill is against `skill`: linked wins, then installed in all, missing from all, else stale */
export function skillState(skill: string, dirs = skillsDirs()): SkillStatus['state'] {
  const folders = dirs.map((dir) => join(dir, 'floorplan'));
  if (folders.some(isLink)) return 'linked';
  const current = folders.map((folder) => {
    const file = join(folder, 'SKILL.md');
    return existsSync(file) && readFileSync(file, 'utf8') === skill;
  });
  if (current.every(Boolean)) return 'installed';
  if (folders.every((folder) => !existsSync(folder))) return 'missing';
  return 'stale';
}

export type SkillResult = 'written' | 'unchanged' | 'linked';

/**
 * Writes the skill to `<dir>/floorplan/SKILL.md` in each folder. A link in any of them is a
 * checkout's and leaves them all alone: writing through it would change the checkout.
 */
export function installSkill(skill: string, dirs = skillsDirs()): SkillResult {
  if (dirs.some((dir) => isLink(join(dir, 'floorplan')))) return 'linked';
  let wrote = false;
  for (const dir of dirs) {
    const folder = join(dir, 'floorplan');
    const file = join(folder, 'SKILL.md');
    if (existsSync(file) && readFileSync(file, 'utf8') === skill) continue;
    mkdirSync(folder, { recursive: true });
    writeFileSync(`${file}.tmp`, skill);
    renameSync(`${file}.tmp`, file);
    wrote = true;
  }
  return wrote ? 'written' : 'unchanged';
}

/** The card's view of it; `fromCheckout`: no binary, so the card points at `bun run install-local` instead */
export function skillStatus(fromCheckout: boolean, home = agentHome()): SkillStatus {
  const dirs = skillsDirs(home);
  const tilde = (path: string) => (path.startsWith(home + '/') ? '~' + path.slice(home.length) : path);
  return { state: skillState(SKILL_TEXT, dirs), where: dirs.map(tilde), fromCheckout };
}
